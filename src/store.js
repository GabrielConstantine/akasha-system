'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const rpg = require('./rpg');

const DATA_DIR = process.env.AKASHA_DATA_DIR || path.join(__dirname, '..', 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7;
const MAX_GAME_ENTRIES = 200;
const MIN_AGE = 8;
const HERO_NAME_LENGTH = { min: 4, max: 40 };
const USERNAME_LENGTH = { min: 3, max: 25 };
const USERNAME_PATTERN = /^[a-z0-9_]+$/;

function readJsonFile(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return fallback; }
}

// Grava em arquivo temporário e renomeia, para nunca deixar um JSON pela metade.
function writeJsonFile(file, data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempFile = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2));
  fs.renameSync(tempFile, file);
}

let users = readJsonFile(USERS_FILE, []);
const sessions = readJsonFile(SESSIONS_FILE, {});

const saveUsers = () => writeJsonFile(USERS_FILE, users);
const saveSessions = () => writeJsonFile(SESSIONS_FILE, sessions);

// Migração: usuários antigos ganham atributos rolados na primeira inicialização.
if (users.map(rpg.ensureAttributes).some(Boolean)) saveUsers();

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}

const normalizeUsername = (username) => String(username || '').trim().toLowerCase();

function validateRegistration(input) {
  const errors = {};
  const heroName = String(input.heroName || '').trim();
  const username = normalizeUsername(input.username);
  const age = Number(input.age);
  const password = String(input.password || '');

  if (heroName.length < HERO_NAME_LENGTH.min || heroName.length > HERO_NAME_LENGTH.max) errors.heroName = `Use de ${HERO_NAME_LENGTH.min} a ${HERO_NAME_LENGTH.max} caracteres.`;
  if (username.length < USERNAME_LENGTH.min || username.length > USERNAME_LENGTH.max || !USERNAME_PATTERN.test(username)) {
    errors.username = `Use de ${USERNAME_LENGTH.min} a ${USERNAME_LENGTH.max} letras, números ou _ (sem espaços).`;
  }
  if (!Number.isInteger(age) || age < MIN_AGE) errors.age = `A idade mínima é ${MIN_AGE} anos.`;
  if (!rpg.listClassNames().includes(input.className)) errors.className = 'Escolha uma classe da lista.';
  if (password.length < 6) errors.password = 'A senha precisa de pelo menos 6 caracteres.';

  return { errors, values: { heroName, username, age, className: input.className, password } };
}

function createUser(input) {
  const { errors, values } = validateRegistration(input);
  if (Object.keys(errors).length) return { errors };
  if (users.some((user) => user.username === values.username)) return { errors: { username: 'Este nome de usuário já está em uso.' } };

  const { salt, hash } = hashPassword(values.password);
  const user = {
    id: crypto.randomUUID(),
    username: values.username,
    heroName: values.heroName,
    age: values.age,
    className: values.className,
    salt,
    hash,
    createdAt: new Date().toISOString(),
    rpg: rpg.createRpgState(),
    games: { memory: [], ralph: [] },
  };
  users.push(user);
  saveUsers();
  return { user };
}

function authenticate(username, password) {
  const user = users.find((candidate) => candidate.username === normalizeUsername(username));
  if (!user) return null;
  const { hash } = hashPassword(String(password || ''), user.salt);
  // Comparação em tempo constante para não vazar informação pelo tempo de resposta.
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.hash, 'hex')) ? user : null;
}

function createSession(userId) {
  const sessionId = crypto.randomBytes(32).toString('hex');
  sessions[sessionId] = { userId, expiresAt: Date.now() + SESSION_DURATION_MS };
  saveSessions();
  return { sessionId, maxAgeSeconds: SESSION_DURATION_MS / 1000 };
}

function findUserBySession(sessionId) {
  const session = sessions[sessionId];
  if (!session) return null;
  if (session.expiresAt < Date.now()) { delete sessions[sessionId]; saveSessions(); return null; }
  return users.find((user) => user.id === session.userId) || null;
}

function endSession(sessionId) {
  if (sessions[sessionId]) { delete sessions[sessionId]; saveSessions(); }
}

// Dados que podem ir para o navegador (nunca salt/hash).
function toPublicUser(user) {
  return { id: user.id, username: user.username, heroName: user.heroName, age: user.age, className: user.className, createdAt: user.createdAt };
}

// `filter` limita o histórico comparado (ex.: só partidas do mesmo tema da memória).
function recordGameResult(user, gameName, result, filter = () => true) {
  const gameList = user.games[gameName];
  const previousEntries = gameList.filter(filter);
  const previousBest = previousEntries.reduce((best, entry) => Math.max(best, entry.points), 0);
  const entry = { ...result, date: new Date().toISOString() };

  gameList.push(entry);
  if (gameList.length > MAX_GAME_ENTRIES) gameList.shift();
  saveUsers();

  const allEntries = previousEntries.concat(entry);
  return {
    entry,
    history: {
      gamesPlayed: allEntries.length,
      bestScore: Math.max(...allEntries.map((item) => item.points)),
      averageScore: Math.round(allEntries.reduce((sum, item) => sum + item.points, 0) / allEntries.length),
      isNewBest: entry.points > previousBest,
      previousBest,
    },
  };
}

module.exports = { createUser, authenticate, createSession, findUserBySession, endSession, toPublicUser, recordGameResult, save: saveUsers };
