'use strict';
// Regras puras do Jogo da Memória (sem DOM), para poderem ser testadas no Node e usadas no navegador.
// No navegador vira `MemoryRules`; no Node, `require('./memory-rules')`.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MemoryRules = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  const NEAR_BLOCK_PAIRS = 2; // no layout "near", cada bloco tem 2 pares = 4 cartas seguidas
  const MIN_CARDS_TO_SWAP = 4; // com só 1 par restante, trocar de lugar não muda nada

  // Fisher-Yates: embaralha a lista recebida e a devolve. `rng` devolve [0, 1) e é injetável nos testes.
  function shuffle(list, rng = Math.random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // `pairs` tem uma entrada por par. Devolve o baralho com as duas cartas de cada par.
  //  'random': embaralha tudo.
  //  'near':   sorteia a ordem dos pares, agrupa de 2 em 2 e embaralha só dentro de cada bloco de 4 cartas.
  //            Resultado: as duas cartas de um par nunca ficam a mais de 3 posições de distância.
  function buildDeck(pairs, layout, rng = Math.random) {
    const orderedPairs = shuffle([...pairs], rng);
    if (layout !== 'near') return shuffle(orderedPairs.flatMap((card) => [card, card]), rng);

    const deck = [];
    for (let i = 0; i < orderedPairs.length; i += NEAR_BLOCK_PAIRS) {
      const block = orderedPairs.slice(i, i + NEAR_BLOCK_PAIRS).flatMap((card) => [card, card]);
      deck.push(...shuffle(block, rng));
    }
    return deck;
  }

  // Guarda quais cartas já foram reveladas. Um par é "conhecido" quando as DUAS cartas dele já foram vistas.
  class SeenCards {
    constructor() { this.uidsByPair = new Map(); }

    markSeen(pairId, uid) {
      if (!this.uidsByPair.has(pairId)) this.uidsByPair.set(pairId, new Set());
      this.uidsByPair.get(pairId).add(uid);
    }

    // Foto dos pares conhecidos neste instante (usada no início de cada jogada).
    knownPairs() {
      const known = new Set();
      for (const [pairId, uids] of this.uidsByPair) if (uids.size >= 2) known.add(pairId);
      return known;
    }

    // Depois de uma troca de posições, o que o jogador viu deixa de valer.
    forgetAll() { this.uidsByPair.clear(); }
  }

  // Uma jogada sem par só é ERRO se o jogador já podia saber: pelo menos uma das duas cartas
  // virada pertence a um par que já tinha as duas cartas reveladas ANTES da jogada começar.
  // Ex.: virar o Gojo e depois outra carta qualquer, sem ter visto o outro Gojo, não é erro.
  const isMistake = (knownPairsAtMoveStart, firstPairId, secondPairId) =>
    knownPairsAtMoveStart.has(firstPairId) || knownPairsAtMoveStart.has(secondPairId);

  // Sattolo: embaralha de modo que NENHUM item fique no lugar onde estava (permutação em ciclo único).
  function shuffleAllMoving(list, rng = Math.random) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * i); // j < i, nunca i: o item nunca "troca com ele mesmo"
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Troca de lugar só as cartas ainda fechadas; as já encontradas (matched) ficam onde estão.
  // TODAS as cartas fechadas mudam de posição (nada fica parado), o que torna o novo tabuleiro bem mais
  // difícil de acompanhar. Devolve uma NOVA lista. Com menos de 4 cartas fechadas (1 par), não troca.
  function shuffleUnmatched(items, isMatched, rng = Math.random) {
    const openPositions = [];
    items.forEach((item, index) => { if (!isMatched(item)) openPositions.push(index); });
    if (openPositions.length < MIN_CARDS_TO_SWAP) return [...items];

    const shuffled = shuffleAllMoving(openPositions.map((index) => items[index]), rng);
    const result = [...items];
    openPositions.forEach((position, i) => { result[position] = shuffled[i]; });
    return result;
  }

  return { shuffle, shuffleAllMoving, buildDeck, SeenCards, isMistake, shuffleUnmatched, MIN_CARDS_TO_SWAP };
}));
