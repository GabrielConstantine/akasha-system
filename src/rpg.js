'use strict';
const fs = require('fs');
const path = require('path');
const ranks = require('./ranks');
const dice = require('./dice');

const CLASSES_FILE = path.join(__dirname, '..', 'data', 'classes.json');

const BASE_HEALTH = 30;
const HEALTH_PER_HERO_RANK = 15;
const D20_SIDES = 20;
const MAX_HISTORY_ENTRIES = 100;

let cachedSkillsByClass = null;

function loadSkillsByClass() {
  if (!cachedSkillsByClass) cachedSkillsByClass = JSON.parse(fs.readFileSync(CLASSES_FILE, 'utf-8')).skills;
  return cachedSkillsByClass;
}

const listClassNames = () => Object.keys(loadSkillsByClass());

// Os atributos são rolados uma única vez, na criação do personagem (ou ao reiniciar a ficha).
function createRpgState(rng = Math.random) {
  return { attributes: dice.rollAttributes(rng), rankedWins: 0, rankedLosses: 0, rankedTotal: 0, history: [] };
}

// Usado na inicialização para dar atributos a usuários criados antes deles existirem.
function ensureAttributes(user) {
  user.rpg = user.rpg || createRpgState();
  if (user.rpg.attributes) return false;
  user.rpg.attributes = dice.rollAttributes();
  return true;
}

// Vida = (30 + mod CON) + índice do rank * (15 + mod CON). Cada parcela tem mínimo de 1.
function calculateMaxHealth(constitutionModifier, heroRankIndex) {
  const startingHealth = Math.max(1, BASE_HEALTH + constitutionModifier);
  const healthPerRank = Math.max(1, HEALTH_PER_HERO_RANK + constitutionModifier);
  return startingHealth + heroRankIndex * healthPerRank;
}

// A chance base vira uma Classe de Dificuldade (CD) de d20: 40% => CD 13, 90% => CD 3.
const getDifficultyClass = (baseHitChance) => Math.round(D20_SIDES + 1 - baseHitChance * D20_SIDES);

// Chance real de d20 + modificador >= CD, limitada entre 0% e 100%.
function getEffectiveHitChance(difficultyClass, modifier) {
  const winningFaces = D20_SIDES + 1 - (difficultyClass - modifier);
  return Math.max(0, Math.min(D20_SIDES, winningFaces)) / D20_SIDES;
}

function describeSkill(skill, attributes) {
  const modifier = dice.getAttributeModifier(attributes[skill.attribute]);
  const difficultyClass = getDifficultyClass(skill.hitChance);
  return {
    name: skill.name,
    kind: skill.kind,
    attribute: skill.attribute,
    damage: skill.damage,
    baseHitChance: skill.hitChance,
    difficultyClass,
    modifier,
    hitChance: getEffectiveHitChance(difficultyClass, modifier),
  };
}

function buildSheet(user) {
  const rpgState = user.rpg;
  const attributes = Object.fromEntries(
    Object.entries(rpgState.attributes).map(([name, score]) => [name, { score, modifier: dice.getAttributeModifier(score) }]),
  );
  const rankedScore = ranks.calculateRankedScore(rpgState.rankedWins, rpgState.rankedLosses);
  const xp = ranks.calculateXp(rankedScore);
  const heroRankIndex = ranks.getHeroRankIndex(xp);
  const skills = loadSkillsByClass()[user.className] || [];

  return {
    heroName: user.heroName,
    age: user.age,
    className: user.className,
    attributes,
    maxHealth: calculateMaxHealth(attributes.constitution.modifier, heroRankIndex),
    initiativeBonus: attributes.dexterity.modifier,
    rankedWins: rpgState.rankedWins,
    rankedLosses: rpgState.rankedLosses,
    rankedTotal: rpgState.rankedTotal,
    winRate: rpgState.rankedTotal ? Math.round((rpgState.rankedWins / rpgState.rankedTotal) * 100) : 0,
    rankedScore,
    xp,
    matchRank: ranks.getMatchRank(rankedScore),
    heroRank: ranks.HERO_RANKS[heroRankIndex].name,
    heroRankIndex,
    progress: ranks.getHeroProgress(xp),
    skills: skills.map((skill) => describeSkill(skill, rpgState.attributes)),
    history: rpgState.history.slice(-10).reverse(),
  };
}

function playRankedMatch(user, rng = Math.random) {
  const skills = loadSkillsByClass()[user.className];
  if (!skills || skills.length === 0) throw new Error(`A classe '${user.className}' não possui habilidades definidas.`);
  user.rpg = user.rpg || createRpgState();
  ensureAttributes(user);

  // Etapa 1: sorteia a habilidade e calcula o bônus do atributo que ela usa
  const skill = skills[Math.floor(rng() * skills.length)];
  const modifier = dice.getAttributeModifier(user.rpg.attributes[skill.attribute]);
  const difficultyClass = getDifficultyClass(skill.hitChance);

  // Etapa 2: rolagem de ataque (d20 + modificador contra a CD) e iniciativa (d20 + mod DES)
  const attackRoll = dice.rollDie(D20_SIDES, rng);
  const attackTotal = attackRoll + modifier;
  const isVictory = attackTotal >= difficultyClass;
  const initiative = dice.rollDie(D20_SIDES, rng) + dice.getAttributeModifier(user.rpg.attributes.dexterity);

  // Etapa 3: aplica o resultado na ficha e guarda no histórico
  const previousHeroRank = buildSheet(user).heroRank;
  if (isVictory) user.rpg.rankedWins++; else user.rpg.rankedLosses++;
  user.rpg.rankedTotal++;

  const match = {
    number: user.rpg.rankedTotal,
    date: new Date().toISOString(),
    skillName: skill.name,
    attribute: skill.attribute,
    attackRoll,
    modifier,
    attackTotal,
    difficultyClass,
    damageDealt: isVictory ? skill.damage : 0,
    initiative,
    isVictory,
  };
  user.rpg.history.push(match);
  if (user.rpg.history.length > MAX_HISTORY_ENTRIES) user.rpg.history.shift();

  const sheet = buildSheet(user);
  return { match, sheet, rankedUp: sheet.heroRank !== previousHeroRank, previousHeroRank };
}

module.exports = { loadSkillsByClass, listClassNames, createRpgState, ensureAttributes, calculateMaxHealth, getDifficultyClass, getEffectiveHitChance, buildSheet, playRankedMatch };
