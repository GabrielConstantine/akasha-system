'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const log = require('./src/logger');
const store = require('./src/store');
const rpg = require('./src/rpg');
const memory = require('./src/memory');
const ralph = require('./src/ralph');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_COOKIE_NAME = 'akasha_sid';
const MAX_BODY_BYTES = 20_000;
const LOGIN_WINDOW_MS = 60_000;
const MAX_LOGIN_ATTEMPTS_PER_WINDOW = 5;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mpeg': 'audio/mpeg', '.mp3': 'audio/mpeg',
};

const PAGES = {
  '/': { file: 'index.html', isPrivate: false },
  '/hub': { file: 'hub.html', isPrivate: true },
  '/memory': { file: 'memory/themes.html', isPrivate: true },
  '/memory/game': { file: 'memory/game.html', isPrivate: true },
  '/ralph': { file: 'ralph/game.html', isPrivate: true },
  '/rpg': { file: 'rpg/index.html', isPrivate: true },
};

function parseCookies(req) {
  const cookies = {};
  (req.headers.cookie || '').split(';').forEach((pair) => {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex > 0) cookies[pair.slice(0, separatorIndex).trim()] = decodeURIComponent(pair.slice(separatorIndex + 1).trim());
  });
  return cookies;
}

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let rawBody = '';
    req.on('data', (chunk) => {
      rawBody += chunk;
      if (rawBody.length > MAX_BODY_BYTES) { reject(new Error('Corpo muito grande')); req.destroy(); }
    });
    req.on('end', () => { try { resolve(rawBody ? JSON.parse(rawBody) : {}); } catch { reject(new Error('JSON inválido')); } });
    req.on('error', reject);
  });
}

const buildSessionCookie = (sessionId, maxAgeSeconds) =>
  `${SESSION_COOKIE_NAME}=${sessionId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}`;

// Limite simples por IP contra tentativa de adivinhar senhas.
const loginAttemptsByIp = new Map();
function isLoginRateLimited(ip) {
  const now = Date.now();
  const recentAttempts = (loginAttemptsByIp.get(ip) || []).filter((time) => now - time < LOGIN_WINDOW_MS);
  recentAttempts.push(now);
  loginAttemptsByIp.set(ip, recentAttempts);
  return recentAttempts.length > MAX_LOGIN_ATTEMPTS_PER_WINDOW;
}

const describeUser = (user) => `${user.heroName} @${user.username} (${user.className}, ${user.age} anos)`;
const getBestScore = (entries) => entries.reduce((best, entry) => Math.max(best, entry.points), 0);
const requireUser = (ctx, res) => {
  if (ctx.user) return true;
  sendJson(res, 401, { error: 'Não autenticado.' });
  return false;
};

const routes = {
  'POST /api/register': async (req, res) => {
    const { errors, user } = store.createUser(await readJsonBody(req));
    if (errors) return sendJson(res, 400, { errors });
    const session = store.createSession(user.id);
    log.user(`Novo cadastro: ${describeUser(user)}`);
    sendJson(res, 201, { user: store.toPublicUser(user) }, { 'Set-Cookie': buildSessionCookie(session.sessionId, session.maxAgeSeconds) });
  },

  'POST /api/login': async (req, res) => {
    if (isLoginRateLimited(req.socket.remoteAddress)) return sendJson(res, 429, { error: 'Muitas tentativas. Aguarde um minuto.' });
    const { username, password } = await readJsonBody(req);
    const user = store.authenticate(username, password);
    if (!user) {
      log.warn(`Login recusado para ${String(username).slice(0, 30)}`);
      return sendJson(res, 401, { error: 'Nome de usuário ou senha incorretos.' });
    }
    const session = store.createSession(user.id);
    log.user(`Login: ${describeUser(user)}`);
    sendJson(res, 200, { user: store.toPublicUser(user) }, { 'Set-Cookie': buildSessionCookie(session.sessionId, session.maxAgeSeconds) });
  },

  'POST /api/logout': async (req, res, ctx) => {
    store.endSession(ctx.sessionId);
    if (ctx.user) log.user(`Logout: ${ctx.user.username}`);
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildSessionCookie('', 0) });
  },

  // Mapa { classe: [nomes das habilidades] }, usado no formulário de cadastro.
  'GET /api/classes': async (req, res) => {
    const skillsByClass = rpg.loadSkillsByClass();
    sendJson(res, 200, Object.fromEntries(Object.entries(skillsByClass).map(([className, skills]) => [className, skills.map((skill) => skill.name)])));
  },

  'GET /api/me': async (req, res, ctx) => {
    if (!requireUser(ctx, res)) return;
    const { user } = ctx;
    sendJson(res, 200, {
      user: store.toPublicUser(user),
      summary: {
        memory: { gamesPlayed: user.games.memory.length, bestScore: getBestScore(user.games.memory) },
        ralph: { gamesPlayed: user.games.ralph.length, bestScore: getBestScore(user.games.ralph) },
        rpg: { rankedMatches: user.rpg.rankedTotal, heroRank: rpg.buildSheet(user).heroRank },
      },
    });
  },

  'GET /api/memory/themes': async (req, res, ctx) => {
    if (!requireUser(ctx, res)) return;
    sendJson(res, 200, { themes: memory.getPublicThemes(), difficulties: memory.getPublicDifficulties() });
  },

  'POST /api/scores/memory': async (req, res, ctx) => {
    if (!requireUser(ctx, res)) return;
    const stats = await readJsonBody(req);
    const validationError = memory.validateStats(stats);
    if (validationError) {
      log.warn(`Pontuação de memória rejeitada (${ctx.user.username}): ${validationError}`);
      return sendJson(res, 400, { error: validationError });
    }
    const result = memory.calculateResult(stats);
    // O histórico e o recorde são separados por tema e por dificuldade (partidas antigas contam como "normal").
    const isSameCategory = (past) => past.theme === result.theme && (past.difficulty || memory.DEFAULT_DIFFICULTY) === result.difficulty;
    const { entry, history } = store.recordGameResult(ctx.user, 'memory', result, isSameCategory);
    const themeName = memory.THEMES[result.theme].name;
    const difficultyName = memory.DIFFICULTIES[result.difficulty].name;
    log.score('memory',
      `${describeUser(ctx.user)} | tema=${themeName} | dificuldade=${difficultyName} | pontos=${entry.points} | nota=${entry.grade} | tempo=${entry.seconds}s | ` +
      `jogadas=${entry.moves} | erros=${entry.mistakes} | precisão=${entry.accuracy}% | sequência=${entry.bestStreak}` +
      (entry.outcome === 'lost' ? ` | DERROTA (${entry.hits}/${entry.pairs} pares)` : '') +
      (history.isNewBest ? ' | NOVO RECORDE' : ''));
    sendJson(res, 201, { result: entry, history, user: store.toPublicUser(ctx.user), themeName, difficultyName });
  },

  'POST /api/scores/ralph': async (req, res, ctx) => {
    if (!requireUser(ctx, res)) return;
    const stats = await readJsonBody(req);
    const validationError = ralph.validateStats(stats);
    if (validationError) {
      log.warn(`Pontuação do Detona Ralph rejeitada (${ctx.user.username}): ${validationError}`);
      return sendJson(res, 400, { error: validationError });
    }
    const { entry, history } = store.recordGameResult(ctx.user, 'ralph', ralph.calculateResult(stats));
    log.score('ralph',
      `${describeUser(ctx.user)} | pontos=${entry.points} | acertos=${entry.hits} | erros=${entry.mistakes} | felix=${entry.felix} | ` +
      `precisão=${entry.accuracy}% | sequência=${entry.bestStreak} | fim=${entry.endReason}` +
      (history.isNewBest ? ' | NOVO RECORDE' : ''));
    sendJson(res, 201, { result: entry, history, user: store.toPublicUser(ctx.user) });
  },

  'GET /api/rpg/sheet': async (req, res, ctx) => {
    if (!requireUser(ctx, res)) return;
    sendJson(res, 200, { sheet: rpg.buildSheet(ctx.user) });
  },

  'POST /api/rpg/ranked-match': async (req, res, ctx) => {
    if (!requireUser(ctx, res)) return;
    const outcome = rpg.playRankedMatch(ctx.user);
    store.save();
    const { match, sheet } = outcome;
    log.score('rpg',
      `${describeUser(ctx.user)} | rankeada #${match.number} | ${match.skillName} | d20=${match.attackRoll}${match.modifier >= 0 ? '+' : ''}${match.modifier}=${match.attackTotal} vs CD ${match.difficultyClass} | ` +
      `${match.isVictory ? `VITÓRIA dano=${match.damageDealt}` : 'DERROTA'} | iniciativa=${match.initiative} | xp=${sheet.xp} | vida máx=${sheet.maxHealth} | rank herói=${sheet.heroRank}` +
      (outcome.rankedUp ? ` | SUBIU DE RANK (${outcome.previousHeroRank} -> ${sheet.heroRank})` : ''));
    sendJson(res, 200, outcome);
  },

  // Reiniciar a ficha também rola atributos novos (4d6 outra vez).
  'POST /api/rpg/reset': async (req, res, ctx) => {
    if (!requireUser(ctx, res)) return;
    ctx.user.rpg = rpg.createRpgState();
    store.save();
    log.score('rpg', `${describeUser(ctx.user)} | ficha reiniciada, atributos rolados de novo`);
    sendJson(res, 200, { sheet: rpg.buildSheet(ctx.user) });
  },
};

function serveFile(req, res, filePath) {
  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Não encontrado');
    }
    const extension = path.extname(filePath).toLowerCase();
    const headers = { 'Content-Type': MIME_TYPES[extension] || 'application/octet-stream', 'Content-Length': stats.size };
    headers['Cache-Control'] = extension === '.html' ? 'no-store' : 'public, max-age=3600';
    if (extension === '.mpeg') headers['Accept-Ranges'] = 'bytes';
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const startedAt = Date.now();
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname).replace(/\/+$/, '') || '/';
  const sessionId = parseCookies(req)[SESSION_COOKIE_NAME];
  const ctx = { sessionId, user: sessionId ? store.findUserBySession(sessionId) : null };

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');

  try {
    // API: procura o handler por "MÉTODO /caminho"
    if (pathname.startsWith('/api/')) {
      const handler = routes[`${req.method} ${pathname}`];
      if (!handler) sendJson(res, 404, { error: 'Rota não encontrada.' });
      else await handler(req, res, ctx);
      log.http(`${req.method} ${pathname} ${res.statusCode} ${Date.now() - startedAt}ms`);
      return;
    }

    // Páginas: privadas exigem login; a raiz manda quem já entrou para o hub
    const page = PAGES[pathname];
    if (page) {
      if (page.isPrivate && !ctx.user) { res.writeHead(302, { Location: '/' }); return res.end(); }
      if (pathname === '/' && ctx.user) { res.writeHead(302, { Location: '/hub' }); return res.end(); }
      return serveFile(req, res, path.join(PUBLIC_DIR, page.file));
    }

    // Estáticos: bloqueia saída da pasta public e acesso direto a .html
    const targetFile = path.normalize(path.join(PUBLIC_DIR, pathname));
    if (!targetFile.startsWith(PUBLIC_DIR + path.sep) || path.extname(targetFile).toLowerCase() === '.html') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Não encontrado');
    }
    serveFile(req, res, targetFile);
  } catch (error) {
    log.error(`${req.method} ${pathname}: ${error.message}`);
    if (!res.headersSent) sendJson(res, 400, { error: error.message });
  }
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(log.paint('magenta', '\n  ✦ AKASHA SYSTEM ✦'));
    log.ok(`Servidor no ar: http://localhost:${PORT}`);
    log.info('Pontuações de todos os jogos aparecem aqui no console. Ctrl+C para encerrar.');
  });
}

module.exports = server;
