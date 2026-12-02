'use strict';
const test = require('node:test');
const assert = require('node:assert');
const ranks = require('../src/ranks');
const rpg = require('../src/rpg');
const dice = require('../src/dice');
const memory = require('../src/memory');
const ralph = require('../src/ralph');

// Gera um rng que "sorteia" exatamente o valor desejado em cada chamada (dado de N lados => valor 1..N).
const faceToRng = (face, sides) => (face - 0.5) / sides;
const sequenceRng = (values) => { let index = 0; return () => values[index++]; };

const buildUser = (className, attributes) => ({
  heroName: 'Teste', username: 'teste', age: 20, className,
  rpg: { ...rpg.createRpgState(), attributes: { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 10, charisma: 10, ...attributes } },
});

test('modificador de atributo segue a tabela de D&D', () => {
  assert.deepStrictEqual([4, 8, 9, 10, 11, 12, 13, 18, 20, 24].map(dice.getAttributeModifier), [-3, -1, -1, 0, 0, 1, 1, 4, 5, 7]);
});

test('4d6 soma os quatro dados', () => {
  const rng = sequenceRng([faceToRng(1, 6), faceToRng(6, 6), faceToRng(5, 6), faceToRng(4, 6)]);
  assert.strictEqual(dice.rollAttributeScore(rng), 16);
});

test('rolagem de atributos devolve os 6 atributos entre 4 e 24', () => {
  for (let i = 0; i < 200; i++) {
    const attributes = dice.rollAttributes();
    assert.deepStrictEqual(Object.keys(attributes), dice.ATTRIBUTE_NAMES);
    Object.values(attributes).forEach((score) => assert.ok(score >= 4 && score <= 24));
  }
});

test('vida: 30 base, +15 por rank, e o modificador de CON entra na base e em cada rank', () => {
  assert.strictEqual(rpg.calculateMaxHealth(0, 0), 30);
  assert.strictEqual(rpg.calculateMaxHealth(0, 1), 45);
  assert.strictEqual(rpg.calculateMaxHealth(2, 0), 32);
  assert.strictEqual(rpg.calculateMaxHealth(2, 2), 32 + 2 * 17);
  assert.strictEqual(rpg.calculateMaxHealth(-2, 3), 28 + 3 * 13);
});

test('ficha: vida e iniciativa vêm dos atributos e do rank', () => {
  const user = buildUser('Guerreiro', { constitution: 14, dexterity: 16 }); // CON +2, DES +3
  let sheet = rpg.buildSheet(user);
  assert.strictEqual(sheet.heroRank, 'Ferro');
  assert.strictEqual(sheet.maxHealth, 32);
  assert.strictEqual(sheet.initiativeBonus, 3);

  user.rpg.rankedWins = 4; // 4 pontos => 800 xp => rank Bronze
  sheet = rpg.buildSheet(user);
  assert.strictEqual(sheet.heroRank, 'Bronze');
  assert.strictEqual(sheet.maxHealth, 32 + 17);
});

test('dificuldade e chance efetiva do d20', () => {
  assert.strictEqual(rpg.getDifficultyClass(0.4), 13);
  assert.strictEqual(rpg.getDifficultyClass(0.65), 8);
  assert.strictEqual(rpg.getDifficultyClass(0.9), 3);
  assert.strictEqual(rpg.getEffectiveHitChance(13, 0), 0.4);
  assert.strictEqual(rpg.getEffectiveHitChance(13, 5), 0.65);
  assert.strictEqual(rpg.getEffectiveHitChance(3, 5), 1);
});

test('habilidades: dano mínimo 10 e dano maior quanto mais difícil acertar', () => {
  const allSkills = Object.values(rpg.loadSkillsByClass()).flat();
  for (const skill of allSkills) {
    assert.ok(skill.damage >= 10, `${skill.name} com dano abaixo de 10`);
    assert.ok(dice.ATTRIBUTE_NAMES.includes(skill.attribute));
    if (skill.kind === 'physical') assert.strictEqual(skill.attribute, 'dexterity');
  }
  for (const a of allSkills) for (const b of allSkills) {
    if (a.hitChance < b.hitChance) assert.ok(a.damage >= b.damage, `${a.name} deveria causar pelo menos o dano de ${b.name}`);
  }
});

test('rankeada soma o modificador ao d20 e aplica o dano da habilidade', () => {
  const user = buildUser('Mago', { intelligence: 14 }); // INT +2; Fireball: CD 13, dano 30
  const victory = rpg.playRankedMatch(user, sequenceRng([0, faceToRng(11, 20), faceToRng(5, 20)]));
  assert.strictEqual(victory.match.skillName, 'Fireball');
  assert.strictEqual(victory.match.attackTotal, 13);
  assert.strictEqual(victory.match.isVictory, true);
  assert.strictEqual(victory.match.damageDealt, 30);
  assert.strictEqual(victory.match.initiative, 5);
  assert.strictEqual(victory.sheet.rankedWins, 1);

  const defeat = rpg.playRankedMatch(user, sequenceRng([0, faceToRng(10, 20), faceToRng(5, 20)]));
  assert.strictEqual(defeat.match.attackTotal, 12);
  assert.strictEqual(defeat.match.isVictory, false);
  assert.strictEqual(defeat.match.damageDealt, 0);
  assert.strictEqual(defeat.sheet.rankedTotal, 2);
});

test('habilidade física soma o modificador de Destreza e a iniciativa também', () => {
  const user = buildUser('Assassino', { dexterity: 16, intelligence: 18 }); // DES +3 (INT não conta)
  const outcome = rpg.playRankedMatch(user, sequenceRng([0, faceToRng(1, 20), faceToRng(10, 20)]));
  assert.strictEqual(outcome.match.attribute, 'dexterity');
  assert.strictEqual(outcome.match.modifier, 3);
  assert.strictEqual(outcome.match.initiative, 13);
});

test('xp e rankings seguem as fórmulas', () => {
  assert.strictEqual(ranks.calculateRankedScore(10, 4), 8);
  assert.strictEqual(ranks.calculateXp(8), 1600);
  assert.strictEqual(ranks.calculateXp(-3), 0);
  assert.strictEqual(ranks.getMatchRank(10), 'Ferro');
  assert.strictEqual(ranks.getMatchRank(10.5), 'Bronze');
  assert.strictEqual(ranks.getMatchRank(101), 'Imortal');
  assert.strictEqual(ranks.getHeroRank(500), 'Ferro');
  assert.strictEqual(ranks.getHeroRank(501), 'Bronze');
  assert.strictEqual(ranks.getHeroRank(10000), 'Diamante');
  assert.strictEqual(ranks.getHeroRank(12000), 'Ascendente');
  assert.strictEqual(ranks.getHeroRank(15000), 'Imortal');
  assert.strictEqual(ranks.getHeroRank(15001), 'Radiante');
  assert.strictEqual(ranks.getHeroRankIndex(1001), 2);
});

test('as faixas de rank são crescentes, senão alguma ficaria inalcançável', () => {
  for (const table of [ranks.MATCH_RANKS, ranks.HERO_RANKS]) {
    table.slice(1).forEach((rank, index) => assert.ok(rank.upTo > table[index].upTo, `${rank.name} deve ter limite maior que ${table[index].name}`));
  }
});

test('classe sem habilidades gera erro', () => {
  assert.throws(() => rpg.playRankedMatch({ className: 'Inexistente' }), /não possui habilidades/);
});

test('pontuação da memória é calculada no servidor', () => {
  const stats = { theme: 'jujutsu', seconds: 60, mistakes: 5, bestStreak: 4 };
  assert.strictEqual(memory.validateStats(stats), null);
  const result = memory.calculateResult(stats);
  assert.strictEqual(result.points, 1000 + 80 - 75 - 180);
  assert.strictEqual(result.moves, 15);
  assert.strictEqual(result.accuracy, 67);
  assert.ok(memory.validateStats({ ...stats, theme: 'x' }));
  assert.ok(memory.validateStats({ ...stats, seconds: 1 }));
});

test('Detona Ralph rejeita cliques impossíveis', () => {
  const stats = { hits: 20, mistakes: 3, felix: 1, seconds: 60, bestStreak: 8, endReason: 'time' };
  assert.strictEqual(ralph.validateStats(stats), null);
  assert.ok(ralph.validateStats({ ...stats, hits: 400, seconds: 20 }));
  assert.ok(ralph.validateStats({ ...stats, endReason: 'x' }));
  assert.strictEqual(ralph.calculateResult(stats).accuracy, 83);
});

test('dificuldades da memória: fácil sem troca; normal a cada 35 s; difícil a cada 20 s; impossível a cada 10 s com limite de 15 erros', () => {
  const { DIFFICULTIES } = memory;
  assert.deepStrictEqual(Object.keys(DIFFICULTIES), ['easy', 'normal', 'hard', 'impossible']);
  assert.deepStrictEqual(
    Object.values(DIFFICULTIES).map((d) => [d.layout, d.swapSeconds, d.maxMistakes]),
    [['near', null, null], ['random', 35, null], ['random', 20, null], ['random', 10, 15]],
  );
  assert.strictEqual(memory.getPublicDifficulties().length, 4);
});

test('memória: jogadas sem par que não são erro aumentam as jogadas mas não os erros', () => {
  const stats = { theme: 'jujutsu', difficulty: 'easy', seconds: 40, mistakes: 2, moves: 18, bestStreak: 5 };
  assert.strictEqual(memory.validateStats(stats), null);
  const result = memory.calculateResult(stats);
  assert.strictEqual(result.moves, 18);
  assert.strictEqual(result.mistakes, 2);
  assert.strictEqual(result.accuracy, Math.round((10 / 18) * 100));
  assert.strictEqual(result.points, 1000 + 100 - 30 - 120);
  assert.ok(memory.validateStats({ ...stats, moves: 11 }), 'jogadas não podem ser menos que pares + erros');
  assert.ok(memory.validateStats({ ...stats, difficulty: 'impossivel' }));
});

test('memória: derrota só existe no impossível e exatamente com 15 erros', () => {
  const lost = { theme: 'ralph', difficulty: 'impossible', outcome: 'lost', seconds: 90, mistakes: 15, moves: 38, pairsFound: 5, bestStreak: 2 };
  assert.strictEqual(memory.validateStats(lost), null);
  const result = memory.calculateResult(lost);
  assert.strictEqual(result.points, 0);
  assert.strictEqual(result.grade, 'F');
  assert.strictEqual(result.hits, 5);
  assert.strictEqual(result.outcome, 'lost');

  assert.ok(memory.validateStats({ ...lost, difficulty: 'hard' }), 'difícil não tem limite de erros');
  assert.ok(memory.validateStats({ ...lost, mistakes: 14 }), 'derrota antes dos 15 erros é inválida');
  assert.ok(memory.validateStats({ ...lost, pairsFound: 10 }), 'quem achou todos os pares venceu');
  assert.ok(memory.validateStats({ ...lost, pairsFound: undefined }));
  assert.ok(memory.validateStats({ ...lost, bestStreak: 6 }), 'sequência maior que os pares encontrados');
  // vitória no impossível precisa ter menos de 15 erros
  const won = { theme: 'ralph', difficulty: 'impossible', seconds: 90, mistakes: 15, moves: 40, bestStreak: 3 };
  assert.ok(memory.validateStats(won));
  assert.strictEqual(memory.validateStats({ ...won, mistakes: 14, moves: 40 }), null);
});
