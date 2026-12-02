'use strict';
const $ = (id) => document.getElementById(id);

const CHARACTER_IDS = ['ralph', 'felix', 'vanellope', 'calhoun', 'hologram', 'taffyta', 'markowski', 'tapper', 'roy', 'wynnchel', 'reicandy', 'candlehead', 'deanna', 'satine', 'gene', 'surge'];
const GAME_DURATION_SECONDS = 90;
const STARTING_LIVES = 3;
const FELIX_LIFE_PENALTY = 1.5;
const WRONG_CHARACTER_LIFE_PENALTY = 1;
const SLOW_SWAP_INTERVAL_MS = 1500;
const FAST_SWAP_INTERVAL_MS = 1000;
const FAST_PHASE_STARTS_AT_SECONDS_LEFT = 50;
const FLASH_DURATION_MS = 250;

const game = {
  user: null, isRunning: false, secondsLeft: GAME_DURATION_SECONDS, lives: STARTING_LIVES,
  hits: 0, mistakes: 0, felixHits: 0, currentStreak: 0, bestStreak: 0,
  swapTimerId: null, clockTimerId: null, startTime: 0,
};
const windowButtons = [];
const musicPlayer = $('music');

function playSound(soundName) {
  musicPlayer.src = `/sounds/${soundName}.mpeg`;
  musicPlayer.volume = 0.35;
  musicPlayer.play().catch(() => {}); // o navegador pode bloquear áudio antes de um clique
}

const formatLives = (lives) => `x${String(lives).replace('.', ',')}`;

function updateHud() {
  $('time-left').textContent = game.secondsLeft;
  $('points').textContent = game.hits;
  $('lives').textContent = formatLives(game.lives);
}

// Reembaralha quem aparece em cada janela.
function shuffleCharacters() {
  const order = [...CHARACTER_IDS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  windowButtons.forEach((button, index) => {
    button.dataset.character = order[index];
    button.querySelector('img').src = `/img/ralph/${order[index]}.jpg`;
    button.querySelector('img').alt = order[index];
  });
}

// A troca acelera nos últimos 50 segundos; o timer é reagendado a cada troca para pegar a nova velocidade.
function scheduleCharacterSwap() {
  clearTimeout(game.swapTimerId);
  const interval = game.secondsLeft <= FAST_PHASE_STARTS_AT_SECONDS_LEFT ? FAST_SWAP_INTERVAL_MS : SLOW_SWAP_INTERVAL_MS;
  game.swapTimerId = setTimeout(() => { shuffleCharacters(); scheduleCharacterSwap(); }, interval);
}

function flashButton(button, cssClass) {
  button.classList.add(cssClass);
  setTimeout(() => button.classList.remove(cssClass), FLASH_DURATION_MS);
}

function handleWindowClick(button) {
  if (!game.isRunning) return;
  const clickedCharacter = button.dataset.character;

  if (clickedCharacter === 'ralph') {
    game.hits++;
    game.bestStreak = Math.max(game.bestStreak, ++game.currentStreak);
    if (game.hits % 10 === 0 && game.lives < STARTING_LIVES) game.lives = Math.min(STARTING_LIVES, game.lives + 1);
    flashButton(button, 'correct');
  } else {
    game.currentStreak = 0;
    if (clickedCharacter === 'felix') { game.felixHits++; game.lives -= FELIX_LIFE_PENALTY; }
    else { game.mistakes++; game.lives -= WRONG_CHARACTER_LIFE_PENALTY; }
    flashButton(button, 'wrong');
  }

  updateHud();
  if (game.lives <= 0) return finishGame('lives');
  shuffleCharacters();
  scheduleCharacterSwap();
}

function startGame() {
  Object.assign(game, {
    isRunning: true, secondsLeft: GAME_DURATION_SECONDS, lives: STARTING_LIVES,
    hits: 0, mistakes: 0, felixHits: 0, currentStreak: 0, bestStreak: 0, startTime: performance.now(),
  });
  $('start-screen').classList.remove('open');
  $('end-screen').classList.remove('open');
  document.body.classList.add('playing');
  $('btn-play').disabled = true;
  windowButtons.forEach((button) => { button.disabled = false; });
  updateHud();
  shuffleCharacters();
  scheduleCharacterSwap();
  playSound('GameSound');
  game.clockTimerId = setInterval(() => {
    game.secondsLeft--;
    updateHud();
    if (game.secondsLeft <= 0) finishGame('time');
  }, 1000);
}

const statHtml = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;

// endReason: 'time' (acabou o tempo) ou 'lives' (acabaram as vidas)
async function finishGame(endReason) {
  if (!game.isRunning) return; // evita finalizar duas vezes (tempo e vidas no mesmo instante)
  game.isRunning = false;
  clearInterval(game.clockTimerId);
  clearTimeout(game.swapTimerId);
  document.body.classList.remove('playing');
  windowButtons.forEach((button) => { button.disabled = true; });
  $('btn-play').disabled = false;
  playSound('MenuGame');

  const secondsPlayed = Math.min(GAME_DURATION_SECONDS, Math.max(1, Math.round((performance.now() - game.startTime) / 1000)));
  const stats = { hits: game.hits, mistakes: game.mistakes, felix: game.felixHits, seconds: secondsPlayed, bestStreak: game.bestStreak, endReason };
  const { user } = game;
  $('end-title').textContent = endReason === 'time' ? 'Tempo encerrado!' : 'Fim de jogo!';
  $('end-subtitle').textContent = `${user.heroName} (${user.className}, ${user.age} anos) fez ${game.hits} pontos.`;
  $('end-error').hidden = true;

  try {
    const { result, history } = await Akasha.api('/api/scores/ralph', { method: 'POST', body: stats });
    Akasha.logScore('ralph', user, result);
    $('end-stats').innerHTML = [
      statHtml('Pontos', result.points), statHtml('Precisão', `${result.accuracy}%`), statHtml('Cliques', result.clicks),
      statHtml('Erros', result.mistakes), statHtml('Felix atingido', result.felix), statHtml('Melhor sequência', result.bestStreak),
      statHtml('Tempo jogado', `${result.seconds}s`), statHtml('Fim por', endReason === 'time' ? 'Tempo' : 'Vidas'),
    ].join('');
    $('end-history').innerHTML = [statHtml('Partidas', history.gamesPlayed), statHtml('Recorde', history.bestScore), statHtml('Média', history.averageScore)].join('');
    $('end-record').hidden = !history.isNewBest;
    $('end-record').textContent = history.previousBest ? `Novo recorde! Você superou ${history.previousBest} pontos.` : 'Primeira partida: este é o seu recorde inicial.';
  } catch (error) {
    $('end-error').textContent = `Não foi possível salvar a pontuação: ${error.message}`;
    $('end-error').hidden = false;
  }
  $('end-screen').classList.add('open');
}

(async () => {
  const { user } = await Akasha.initPage();
  game.user = user;
  $('start-text').textContent = `${user.heroName}, acerte o Ralph em ${GAME_DURATION_SECONDS} segundos.`;

  const gridElement = $('windows-grid');
  CHARACTER_IDS.forEach(() => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'window-cell';
    button.disabled = true;
    button.innerHTML = '<img alt="">';
    button.addEventListener('click', () => handleWindowClick(button));
    windowButtons.push(button);
    gridElement.appendChild(button);
  });
  shuffleCharacters();
  $('btn-start').addEventListener('click', startGame);
  $('btn-play').addEventListener('click', startGame);
  $('btn-play-again').addEventListener('click', startGame);
})();
