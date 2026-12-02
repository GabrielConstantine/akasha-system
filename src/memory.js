'use strict';
const PAIRS_PER_GAME = 10;
const DEFAULT_DIFFICULTY = 'normal';
const OUTCOMES = ['won', 'lost'];

// Fonte única das regras de dificuldade: o cliente recebe esta lista pela API e só a aplica.
//  layout: 'near' agrupa os pares em blocos de 4 cartas; 'random' embaralha o tabuleiro inteiro.
//  swapSeconds: de quantos em quantos segundos as cartas ainda fechadas trocam de lugar (null = nunca).
//  maxMistakes: ao chegar nesse número de erros a partida é encerrada à força (null = sem limite).
const DIFFICULTIES = {
  easy: {
    id: 'easy', name: 'Fácil', layout: 'near', swapSeconds: null, maxMistakes: null,
    description: 'Os pares ficam sempre perto um do outro, em blocos de 4 cartas.',
  },
  normal: {
    id: 'normal', name: 'Normal', layout: 'random', swapSeconds: 35, maxMistakes: null,
    description: 'As cartas trocam de lugar a cada 35 segundos.',
  },
  hard: {
    id: 'hard', name: 'Difícil', layout: 'random', swapSeconds: 20, maxMistakes: null,
    description: 'As cartas trocam de lugar a cada 20 segundos.',
  },
  impossible: {
    id: 'impossible', name: 'Impossível', layout: 'random', swapSeconds: 10, maxMistakes: 15,
    description: 'Troca a cada 10 segundos e 15 erros encerram a partida.',
  },
};

const THEMES = {
  jujutsu: {
    id: 'jujutsu',
    name: 'Jujutsu Kaisen',
    description: '10 feiticeiros para encontrar. Cada erro custa pontos.',
    folder: '/img/jujutsu',
    backImage: '/img/jujutsu/back.jpg',
    cards: [
      ['itadori', 'Itadori'], ['sukuna', 'Sukuna'], ['gojo', 'Gojo'], ['geto', 'Geto'], ['megumi', 'Megumi'],
      ['mahito', 'Mahito'], ['maki', 'Maki'], ['yuta', 'Yuta'], ['hajime', 'Hajime'], ['toji', 'Toji'],
    ],
  },
  ralph: {
    id: 'ralph',
    name: 'Detona Ralph',
    description: '16 personagens no baralho; a cada partida 10 são sorteados.',
    folder: '/img/ralph',
    backImage: '/img/ralph/back.png',
    cards: [
      ['ralph', 'Ralph'], ['felix', 'Conserta Felix Jr'], ['vanellope', 'Vanellope'], ['calhoun', 'Sargento Calhoun'],
      ['hologram', 'General Hologram'], ['taffyta', 'Taffyta'], ['markowski', 'Markowski'], ['tapper', 'Tapper'],
      ['roy', 'Roy'], ['wynnchel', 'Wynnchel e Duncan'], ['reicandy', 'Rei Candy'], ['candlehead', 'Candlehead'],
      ['deanna', 'Deanna'], ['satine', 'Satine'], ['gene', 'Gene'], ['surge', 'Surge Protector'],
    ],
  },
};

function getPublicThemes() {
  return Object.values(THEMES).map((theme) => ({
    id: theme.id,
    name: theme.name,
    description: theme.description,
    backImage: theme.backImage,
    pairs: PAIRS_PER_GAME,
    coverImage: `${theme.folder}/${theme.cards[0][0]}.jpg`,
    cards: theme.cards.map(([fileName, name]) => ({ id: fileName, name, image: `${theme.folder}/${fileName}.jpg` })),
  }));
}

const getPublicDifficulties = () => Object.values(DIFFICULTIES).map((difficulty) => ({ ...difficulty }));

const getGrade = (points) => (points >= 1000 ? 'S' : points >= 850 ? 'A' : points >= 650 ? 'B' : points >= 400 ? 'C' : 'D');

// O cliente envia só dados brutos; qualquer valor fora dos limites é rejeitado.
// `difficulty`, `outcome` e `moves` são opcionais para aceitar o formato antigo (dificuldade normal, partida vencida).
function validateStats(stats) {
  const isIntegerBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const difficulty = DIFFICULTIES[stats.difficulty === undefined ? DEFAULT_DIFFICULTY : stats.difficulty];
  const outcome = stats.outcome === undefined ? 'won' : stats.outcome;

  if (!THEMES[stats.theme]) return 'Tema inválido.';
  if (!difficulty) return 'Dificuldade inválida.';
  if (!OUTCOMES.includes(outcome)) return 'Resultado inválido.';
  if (!isIntegerBetween(stats.seconds, 6, 7200)) return 'Tempo inválido.';
  if (!isIntegerBetween(stats.mistakes, 0, 500)) return 'Número de erros inválido.';

  if (outcome === 'lost' && !isIntegerBetween(stats.pairsFound, 0, PAIRS_PER_GAME - 1)) return 'Pares encontrados inválidos.';
  const pairsFound = outcome === 'won' ? PAIRS_PER_GAME : stats.pairsFound;
  const moves = stats.moves === undefined ? pairsFound + stats.mistakes : stats.moves;
  // Cada par encontrado e cada erro é uma jogada; jogadas erradas "sem peso" só aumentam o total.
  if (!isIntegerBetween(moves, pairsFound + stats.mistakes, 5000)) return 'Número de jogadas inválido.';

  if (outcome === 'won') {
    if (!isIntegerBetween(stats.bestStreak, 1, PAIRS_PER_GAME)) return 'Sequência inválida.';
    if (difficulty.maxMistakes !== null && stats.mistakes >= difficulty.maxMistakes) return 'Partida com erros demais para ter sido vencida.';
    return null;
  }

  // Derrota: só existe em dificuldade com limite de erros e exatamente quando o limite é atingido.
  if (difficulty.maxMistakes === null) return 'Esta dificuldade não tem derrota por erros.';
  if (stats.mistakes !== difficulty.maxMistakes) return 'Derrota sem atingir o limite de erros.';
  if (!isIntegerBetween(stats.bestStreak, 0, stats.pairsFound)) return 'Sequência inválida.';
  return null;
}

// points = 1000 + bestStreak*20 - mistakes*15 - seconds*3 (calculado só no servidor).
// Partida perdida vale 0 pontos e nota F; ela entra no histórico, mas nunca bate recorde.
function calculateResult(stats) {
  const difficulty = stats.difficulty === undefined ? DEFAULT_DIFFICULTY : stats.difficulty;
  const outcome = stats.outcome === undefined ? 'won' : stats.outcome;
  const pairsFound = outcome === 'won' ? PAIRS_PER_GAME : stats.pairsFound;
  const moves = stats.moves === undefined ? pairsFound + stats.mistakes : stats.moves;
  const points = outcome === 'won'
    ? Math.max(0, 1000 + stats.bestStreak * 20 - stats.mistakes * 15 - stats.seconds * 3) : 0;
  return {
    theme: stats.theme,
    difficulty,
    outcome,
    pairs: PAIRS_PER_GAME,
    seconds: stats.seconds,
    moves,
    hits: pairsFound,
    mistakes: stats.mistakes,
    bestStreak: stats.bestStreak,
    accuracy: Math.round((pairsFound / moves) * 100),
    secondsPerPair: pairsFound ? Math.round((stats.seconds / pairsFound) * 10) / 10 : null,
    points,
    grade: outcome === 'won' ? getGrade(points) : 'F',
  };
}

module.exports = { PAIRS_PER_GAME, DEFAULT_DIFFICULTY, DIFFICULTIES, THEMES, getPublicThemes, getPublicDifficulties, validateStats, calculateResult };
