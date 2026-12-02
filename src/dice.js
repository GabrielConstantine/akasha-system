'use strict';

const ATTRIBUTE_NAMES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];

// `rng` devolve um número em [0, 1). É injetável para que os testes sejam determinísticos.
function rollDie(sides, rng = Math.random) {
  return Math.floor(rng() * sides) + 1;
}

// Rola 4d6 e soma os quatro dados (resultado entre 4 e 24).
function rollAttributeScore(rng = Math.random) {
  const dice = Array.from({ length: 4 }, () => rollDie(6, rng));
  return dice.reduce((sum, die) => sum + die, 0);
}

function rollAttributes(rng = Math.random) {
  return Object.fromEntries(ATTRIBUTE_NAMES.map((name) => [name, rollAttributeScore(rng)]));
}

// Tabela de modificadores de D&D: 10-11 = +0, 12-13 = +1, 20 = +5, 8-9 = -1...
const getAttributeModifier = (score) => Math.floor((score - 10) / 2);

module.exports = { ATTRIBUTE_NAMES, rollDie, rollAttributeScore, rollAttributes, getAttributeModifier };
