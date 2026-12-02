'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Rules = require('../public/js/memory-rules');

const PAIRS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
// rng que repete uma sequência fixa de valores em [0, 1)
const sequenceRng = (values) => { let index = 0; return () => values[index++ % values.length]; };

test('baralho aleatório tem duas cartas de cada par', () => {
  const deck = Rules.buildDeck(PAIRS, 'random');
  assert.strictEqual(deck.length, 20);
  PAIRS.forEach((pair) => assert.strictEqual(deck.filter((card) => card === pair).length, 2));
});

test('layout "near": as duas cartas de um par ficam no mesmo bloco de 4 (a no máximo 3 posições)', () => {
  for (let round = 0; round < 500; round++) {
    const deck = Rules.buildDeck(PAIRS, 'near');
    assert.strictEqual(deck.length, 20);
    for (const pair of PAIRS) {
      const [first, second] = deck.map((card, index) => (card === pair ? index : -1)).filter((index) => index >= 0);
      assert.ok(second - first <= 3, `par ${pair} longe demais: ${deck.join('')}`);
      assert.strictEqual(Math.floor(first / 4), Math.floor(second / 4), `par ${pair} em blocos diferentes`);
    }
  }
});

test('layout "near" com número ímpar de pares ainda funciona (último bloco com 2 cartas)', () => {
  const deck = Rules.buildDeck(['a', 'b', 'c'], 'near');
  assert.strictEqual(deck.length, 6);
  assert.strictEqual(deck[4], deck[5]); // o bloco final tem 1 par só, então as duas cartas ficam juntas
  ['a', 'b', 'c'].forEach((pair) => assert.strictEqual(deck.filter((card) => card === pair).length, 2));
});

test('o exemplo do Gojo: no começo do jogo, virar o Gojo e outra carta qualquer não é erro', () => {
  const seen = new Rules.SeenCards();
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'gojo', 'sukuna'), false);
});

test('só vira erro quando as DUAS cartas de um par já foram reveladas em jogadas anteriores', () => {
  const seen = new Rules.SeenCards();
  // jogada 1: Gojo#1 e Sukuna#1, ambos desconhecidos
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'gojo', 'sukuna'), false);
  seen.markSeen('gojo', 1); seen.markSeen('sukuna', 2);

  // jogada 2: Gojo#1 de novo (o outro Gojo ainda não foi visto) e Geto#1 -> ainda não é erro
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'gojo', 'geto'), false);
  seen.markSeen('gojo', 1); seen.markSeen('geto', 3);

  // jogada 3: aparece o Gojo#2 como PRIMEIRA carta, junto de Toji. Na foto do início da jogada o Gojo
  // ainda tinha só uma carta vista, então não é erro (o jogador acabou de descobrir onde ele está).
  const knownAtStart = seen.knownPairs();
  assert.strictEqual(Rules.isMistake(knownAtStart, 'gojo', 'toji'), false);
  seen.markSeen('gojo', 4); seen.markSeen('toji', 5);

  // agora as duas cartas do Gojo já foram vistas: virar um Gojo e uma carta diferente É erro
  assert.deepStrictEqual([...seen.knownPairs()], ['gojo']);
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'gojo', 'itadori'), true);
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'itadori', 'gojo'), true);
  // cartas de pares ainda não conhecidos continuam sem punição
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'sukuna', 'toji'), false);
});

test('depois de uma troca de posições, o conhecimento zera e o erro só volta com as duas cartas reveladas de novo', () => {
  const seen = new Rules.SeenCards();
  seen.markSeen('gojo', 1); seen.markSeen('gojo', 2);
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'gojo', 'geto'), true);

  seen.forgetAll(); // troca de posições
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'gojo', 'geto'), false);
  seen.markSeen('gojo', 1);
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'gojo', 'geto'), false); // só 1 Gojo revisto
  seen.markSeen('gojo', 2);
  assert.strictEqual(Rules.isMistake(seen.knownPairs(), 'gojo', 'geto'), true);  // os dois revistos
});

test('troca de posições: cartas já encontradas não saem do lugar e as demais mudam de lugar', () => {
  const cards = PAIRS.flatMap((id, i) => [{ id, uid: i * 2, matched: i < 3 }, { id, uid: i * 2 + 1, matched: i < 3 }]);
  for (let round = 0; round < 200; round++) {
    const swapped = Rules.shuffleUnmatched(cards, (card) => card.matched);
    assert.strictEqual(swapped.length, cards.length);
    assert.notStrictEqual(swapped, cards); // lista nova
    cards.forEach((card, index) => { if (card.matched) assert.strictEqual(swapped[index], card); });
    assert.deepStrictEqual([...swapped].sort((a, b) => a.uid - b.uid), cards); // mesmas cartas, nenhuma perdida
    cards.forEach((card, index) => { if (!card.matched) assert.notStrictEqual(swapped[index], card, 'toda carta fechada deve mudar de lugar'); });
  }
});

test('troca de posições não faz nada quando resta só 1 par', () => {
  const cards = [{ id: 'a', matched: false }, { id: 'a', matched: false }, { id: 'b', matched: true }, { id: 'b', matched: true }];
  const swapped = Rules.shuffleUnmatched(cards, (card) => card.matched);
  assert.deepStrictEqual(swapped, cards);
  assert.ok(swapped.every((card, index) => card === cards[index]));
});

test('shuffle é determinístico quando o rng é injetado', () => {
  const rng = () => 0; // sempre troca com o primeiro elemento
  assert.deepStrictEqual(Rules.shuffle([1, 2, 3, 4], rng), [2, 3, 4, 1]);
  assert.deepStrictEqual(Rules.shuffle([1, 2, 3, 4], sequenceRng([0.99])), [1, 2, 3, 4]);
});

test('Sattolo: nenhum item fica no lugar e todos os itens continuam presentes', () => {
  for (let round = 0; round < 500; round++) {
    const list = [0, 1, 2, 3, 4, 5, 6, 7];
    const result = Rules.shuffleAllMoving([...list]);
    result.forEach((item, index) => assert.notStrictEqual(item, index));
    assert.deepStrictEqual([...result].sort(), list);
  }
});
