'use strict';
const $ = (id) => document.getElementById(id);
const boardElement = $('board');
const urlParams = new URLSearchParams(location.search);
const FLIP_BACK_DELAY_MS = 700;
const TICK_INTERVAL_MS = 250;
const SWAP_ANIMATION_MS = 450;
const SWAP_NOTICE_MS = 2200;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');

const game = {
  user: null, theme: null, difficulty: null,
  firstFlippedCard: null, isBoardLocked: false, isOver: false,
  startTime: 0, timerId: null, nextSwapAt: 0, swapCount: 0,
  moves: 0, mistakes: 0, matchedPairs: 0, currentStreak: 0, bestStreak: 0,
  seenCards: new MemoryRules.SeenCards(), knownPairsAtMoveStart: new Set(),
};

const getElapsedSeconds = () => Math.max(1, Math.round((performance.now() - game.startTime) / 1000));
const resetCardLabel = (card) => card.setAttribute('aria-label', 'Carta virada para baixo');

function updateScoreboard() {
  const { maxMistakes, swapSeconds } = game.difficulty;
  $('moves').textContent = game.moves;
  $('mistakes').textContent = maxMistakes ? `${game.mistakes}/${maxMistakes}` : game.mistakes;
  $('pairs').textContent = `${game.matchedPairs}/${game.theme.pairs}`;
  $('metric-swap').hidden = !swapSeconds;
}

function createCardElement(card, uid) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'card';
  button.dataset.id = card.id;   // identifica o par (as duas cartas do Gojo têm o mesmo id)
  button.dataset.uid = uid;      // identifica a carta física; não muda quando ela troca de lugar
  resetCardLabel(button);
  button.innerHTML = `<span class="inner"><span class="face back" style="background-image:url('${game.theme.backImage}')"></span>
    <span class="face front"><img src="${card.image}" alt="${card.name}"></span></span>`;
  button.addEventListener('click', () => flipCard(button));
  return button;
}

// O cronômetro (e a contagem das trocas de posição) só começa na primeira carta virada.
function startTimer() {
  game.startTime = performance.now();
  game.swapCount = 0;
  scheduleNextSwap();
  game.timerId = setInterval(tick, TICK_INTERVAL_MS);
}

// Trocas em instantes fixos (30 s, 60 s, 90 s...) contados desde o começo, sem acumular atrasos.
function scheduleNextSwap() {
  const { swapSeconds } = game.difficulty;
  if (swapSeconds) game.nextSwapAt = game.startTime + (game.swapCount + 1) * swapSeconds * 1000;
}

function tick() {
  $('timer').textContent = Akasha.formatDuration(getElapsedSeconds());
  if (!game.difficulty.swapSeconds || game.isOver) return;
  const now = performance.now();
  $('swap-timer').textContent = `${Math.max(0, Math.ceil((game.nextSwapAt - now) / 1000))}s`;
  if (now >= game.nextSwapAt) swapPositions();
}

function showSwapNotice() {
  const notice = $('swap-notice');
  notice.hidden = false;
  clearTimeout(showSwapNotice.timeoutId);
  showSwapNotice.timeoutId = setTimeout(() => { notice.hidden = true; }, SWAP_NOTICE_MS);
}

// Troca de lugar as cartas que ainda não formaram par. Se uma troca cair no meio de uma jogada de
// mostrar o erro, ela espera o próximo tick (250 ms) em vez de mexer em cartas viradas.
function swapPositions() {
  if (game.isBoardLocked) return;
  game.swapCount++;
  scheduleNextSwap();

  const cards = [...boardElement.children];
  const isMatched = (card) => card.classList.contains('matched');
  const shuffledCards = MemoryRules.shuffleUnmatched(cards, isMatched);
  if (shuffledCards.every((card, index) => card === cards[index])) return; // sobrou só 1 par: nada a trocar

  // A primeira carta de uma jogada em andamento volta a ficar fechada: o jogador perdeu a referência dela.
  if (game.firstFlippedCard) {
    game.firstFlippedCard.classList.remove('flipped');
    resetCardLabel(game.firstFlippedCard);
    game.firstFlippedCard = null;
  }
  // Depois da troca, o que o jogador já tinha visto não vale mais: erro só volta a contar quando
  // as duas cartas de um par forem reveladas de novo nas posições novas.
  game.seenCards.forgetAll();
  game.knownPairsAtMoveStart = new Set();

  animateReorder(cards, shuffledCards);
  showSwapNotice();
}

// FLIP: mede a posição antiga, aplica a ordem nova e anima cada carta do ponto antigo até o novo.
function animateReorder(previousOrder, nextOrder) {
  const oldRects = new Map(previousOrder.map((card) => [card, card.getBoundingClientRect()]));
  const focusedCard = boardElement.contains(document.activeElement) ? document.activeElement : null;
  boardElement.replaceChildren(...nextOrder);
  if (focusedCard) focusedCard.focus({ preventScroll: true }); // replaceChildren tira o foco de quem usa teclado
  if (REDUCED_MOTION.matches) return;

  game.isBoardLocked = true;
  nextOrder.forEach((card) => {
    const oldRect = oldRects.get(card);
    const newRect = card.getBoundingClientRect();
    const deltaX = oldRect.left - newRect.left;
    const deltaY = oldRect.top - newRect.top;
    if (!deltaX && !deltaY) return;
    card.animate(
      [{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: 'translate(0, 0)' }],
      { duration: SWAP_ANIMATION_MS, easing: 'ease-in-out' },
    );
  });
  setTimeout(() => { game.isBoardLocked = false; }, SWAP_ANIMATION_MS);
}

function markMoveAsSeen(firstCard, secondCard) {
  [firstCard, secondCard].forEach((card) => game.seenCards.markSeen(card.dataset.id, card.dataset.uid));
}

function flipCard(cardElement) {
  if (game.isBoardLocked || game.isOver || cardElement.classList.contains('flipped')) return;
  if (!game.timerId) startTimer();

  // Antes da primeira carta de cada jogada, guarda o que o jogador já sabia (pares com as duas cartas vistas).
  if (!game.firstFlippedCard) game.knownPairsAtMoveStart = game.seenCards.knownPairs();

  cardElement.classList.add('flipped');
  cardElement.setAttribute('aria-label', cardElement.querySelector('img').alt);

  if (!game.firstFlippedCard) { game.firstFlippedCard = cardElement; return; }

  // Segunda carta da jogada: compara com a primeira
  const firstCard = game.firstFlippedCard;
  game.firstFlippedCard = null;
  game.moves++;
  markMoveAsSeen(firstCard, cardElement);

  if (firstCard.dataset.id === cardElement.dataset.id) {
    [firstCard, cardElement].forEach((card) => card.classList.add('matched'));
    game.matchedPairs++;
    game.bestStreak = Math.max(game.bestStreak, ++game.currentStreak);
    updateScoreboard();
    if (game.matchedPairs === game.theme.pairs) finishGame('won');
    return;
  }

  // Sem par: só é erro se o jogador já tinha visto as duas cartas de algum dos pares envolvidos.
  const isMistake = MemoryRules.isMistake(game.knownPairsAtMoveStart, firstCard.dataset.id, cardElement.dataset.id);
  game.currentStreak = 0;
  if (isMistake) game.mistakes++;
  game.isBoardLocked = true; // impede novos cliques enquanto o resultado da jogada é mostrado
  updateScoreboard();
  const marker = isMistake ? 'error' : 'miss';
  [firstCard, cardElement].forEach((card) => card.classList.add(marker));

  const { maxMistakes } = game.difficulty;
  const hasReachedLimit = maxMistakes && game.mistakes >= maxMistakes;
  if (hasReachedLimit) game.isOver = true; // trava o tabuleiro e as trocas já; o resultado aparece logo depois

  setTimeout(() => {
    [firstCard, cardElement].forEach((card) => {
      card.classList.remove('flipped', 'error', 'miss');
      resetCardLabel(card);
    });
    if (hasReachedLimit) { finishGame('lost'); return; }
    game.isBoardLocked = false;
  }, FLIP_BACK_DELAY_MS);
}

const statHtml = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;

function showResult(result, history) {
  const hasWon = result.outcome === 'won';
  const { heroName, className, age } = game.user;
  $('result-grade').textContent = result.grade;
  $('result-grade').classList.toggle('lost', !hasWon);
  $('result-title').textContent = hasWon ? `Parabéns, ${heroName}!` : `Fim de jogo, ${heroName}!`;
  $('result-subtitle').textContent = hasWon
    ? `${className}, ${age} anos · ${game.theme.name} · ${game.difficulty.name} · ${result.points} pontos`
    : `Você chegou a ${result.mistakes} erros no modo ${game.difficulty.name}. Encontrou ${result.hits} de ${result.pairs} pares.`;
  $('result-stats').innerHTML = [
    statHtml('Dificuldade', game.difficulty.name), statHtml('Tempo total', Akasha.formatDuration(result.seconds)),
    statHtml('Jogadas', result.moves), statHtml(hasWon ? 'Acertos' : 'Pares encontrados', `${result.hits}/${result.pairs}`),
    statHtml('Erros', result.mistakes), statHtml('Precisão', `${result.accuracy}%`),
    statHtml('Melhor sequência', result.bestStreak),
    statHtml('Tempo por par', result.secondsPerPair === null ? '—' : `${result.secondsPerPair}s`),
    statHtml('Pontos', result.points),
  ].join('');
  $('result-history-title').textContent = `Seu histórico em ${game.theme.name} (${game.difficulty.name})`;
  $('result-history').innerHTML = [
    statHtml('Partidas', history.gamesPlayed), statHtml('Recorde', history.bestScore), statHtml('Média de pontos', history.averageScore),
  ].join('');
  const recordBanner = $('result-record');
  recordBanner.hidden = !history.isNewBest;
  recordBanner.textContent = history.previousBest
    ? `Novo recorde! Você superou ${history.previousBest} pontos.` : 'Primeira partida neste tema e dificuldade: este é o seu recorde inicial.';
  $('result-dialog').showModal();
}

// Envia só os dados brutos; o servidor valida e calcula pontos e nota.
// outcome: 'won' (todos os pares) ou 'lost' (limite de erros da dificuldade atingido).
async function finishGame(outcome) {
  game.isOver = true;
  game.isBoardLocked = true;
  clearInterval(game.timerId);
  const stats = {
    theme: game.theme.id, difficulty: game.difficulty.id, outcome,
    seconds: getElapsedSeconds(), moves: game.moves, mistakes: game.mistakes, bestStreak: game.bestStreak,
    ...(outcome === 'lost' ? { pairsFound: game.matchedPairs } : {}),
  };
  setTimeout(async () => {
    try {
      const { result, history } = await Akasha.api('/api/scores/memory', { method: 'POST', body: stats });
      Akasha.logScore('memory', game.user, result);
      showResult(result, history);
    } catch (error) {
      $('result-title').textContent = outcome === 'won' ? 'Partida concluída' : 'Fim de jogo';
      $('result-error').textContent = `Não foi possível salvar a pontuação: ${error.message}`;
      $('result-error').hidden = false;
      $('result-dialog').showModal();
    }
  }, outcome === 'won' ? 500 : 0);
}

function startNewGame() {
  clearInterval(game.timerId);
  Object.assign(game, {
    firstFlippedCard: null, isBoardLocked: false, isOver: false, timerId: null, swapCount: 0,
    moves: 0, mistakes: 0, matchedPairs: 0, currentStreak: 0, bestStreak: 0,
    seenCards: new MemoryRules.SeenCards(), knownPairsAtMoveStart: new Set(),
  });
  // Sorteia os pares da partida; o layout do baralho depende da dificuldade
  const chosenCards = MemoryRules.shuffle([...game.theme.cards]).slice(0, game.theme.pairs);
  const deck = MemoryRules.buildDeck(chosenCards, game.difficulty.layout);
  boardElement.replaceChildren(...deck.map(createCardElement));
  $('timer').textContent = '0s';
  $('swap-timer').textContent = `${game.difficulty.swapSeconds || 0}s`;
  $('swap-notice').hidden = true;
  $('result-error').hidden = true;
  updateScoreboard();
}

(async () => {
  const { user } = await Akasha.initPage();
  const { themes, difficulties } = await Akasha.api('/api/memory/themes');
  const theme = themes.find((candidate) => candidate.id === urlParams.get('theme'));
  if (!theme) { location.href = '/memory'; return; }
  // Dificuldade ausente ou inválida na URL cai em "normal".
  const difficulty = difficulties.find((candidate) => candidate.id === urlParams.get('difficulty'))
    || difficulties.find((candidate) => candidate.id === 'normal');

  Object.assign(game, { user, theme, difficulty });
  document.body.dataset.theme = theme.id; // o CSS usa este atributo para trocar o fundo
  document.body.dataset.difficulty = difficulty.id;
  document.title = `Memória · ${theme.name} · ${difficulty.name}`;
  $('player-name').textContent = user.heroName;
  $('theme-name').textContent = `${user.className} · ${theme.name} · ${difficulty.name}`;
  theme.cards.forEach((card) => { new Image().src = card.image; }); // pré-carrega as imagens
  $('btn-play-again').addEventListener('click', () => { $('result-dialog').close(); startNewGame(); });
  startNewGame();
})();
