'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.AKASHA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'akasha-'));
const server = require('../server');

let baseUrl;
let cookie = '';
test.before(() => new Promise((resolve) => server.listen(0, () => { baseUrl = `http://localhost:${server.address().port}`; resolve(); })));
test.after(() => server.close());

const callApi = async (url, body, method) => {
  const response = await fetch(baseUrl + url, {
    method: method || (body ? 'POST' : 'GET'), redirect: 'manual',
    headers: { 'Content-Type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return { response, json: await response.json().catch(() => null) };
};

test('páginas privadas redirecionam sem login', async () => {
  const { response } = await callApi('/hub');
  assert.strictEqual(response.status, 302);
  assert.strictEqual((await callApi('/api/me')).response.status, 401);
});

test('cadastro valida campos', async () => {
  const { response, json } = await callApi('/api/register', { heroName: 'a', age: 2, username: 'x y', className: 'Padeiro', password: '1' });
  assert.strictEqual(response.status, 400);
  assert.deepStrictEqual(Object.keys(json.errors).sort(), ['age', 'className', 'heroName', 'password', 'username']);
});

test('limites de cadastro: idade mínima 8, nome 4 a 40, usuário 3 a 25', async () => {
  const valid = { heroName: 'Nome', age: 8, username: 'abc', className: 'Mago', password: '123456' };
  const errorsFor = async (changes) => (await callApi('/api/register', { ...valid, ...changes })).json.errors || {};
  assert.ok((await errorsFor({ age: 7 })).age);
  assert.ok((await errorsFor({ heroName: 'Abc' })).heroName);
  assert.ok((await errorsFor({ heroName: 'a'.repeat(41) })).heroName);
  assert.ok((await errorsFor({ username: 'ab' })).username);
  assert.ok((await errorsFor({ username: 'a'.repeat(26) })).username);
  assert.deepStrictEqual(await errorsFor({ age: 200, heroName: 'a'.repeat(40), username: 'a'.repeat(25) }), {}); // limites válidos, sem máximo de idade
  await callApi('/api/logout', {});
  cookie = '';
});

test('fluxo completo: cadastro, jogos e rpg', async () => {
  const newUser = { heroName: 'Gabriel', age: 25, username: 'Gabriel_01', className: 'Assassino', password: 'segredo1' };
  const registration = await callApi('/api/register', newUser);
  assert.strictEqual(registration.response.status, 201);
  assert.strictEqual(registration.json.user.username, 'gabriel_01'); // normalizado para minúsculas
  assert.strictEqual(registration.json.user.hash, undefined);
  assert.strictEqual((await callApi('/api/register', { ...newUser, username: 'GABRIEL_01' })).response.status, 400); // duplicado
  assert.strictEqual((await callApi('/hub')).response.status, 200);
  for (const page of ['/memory', '/memory/game', '/ralph', '/rpg', '/css/memory.css', '/js/entry.js']) {
    assert.strictEqual((await callApi(page)).response.status, 200, page);
  }
  assert.strictEqual((await callApi('/memoria')).response.status, 404);
  assert.strictEqual((await callApi('/memory/game.html')).response.status, 404);

  const memoryScore = await callApi('/api/scores/memory', { theme: 'ralph', seconds: 50, mistakes: 6, bestStreak: 3 });
  assert.strictEqual(memoryScore.response.status, 201);
  assert.strictEqual(memoryScore.json.result.points, 1000 + 60 - 90 - 150);
  assert.strictEqual(memoryScore.json.history.isNewBest, true);
  assert.strictEqual((await callApi('/api/scores/memory', { theme: 'ralph', seconds: 1, mistakes: 0, bestStreak: 10 })).response.status, 400);

  const ralphScore = await callApi('/api/scores/ralph', { hits: 12, mistakes: 2, felix: 0, seconds: 90, bestStreak: 5, endReason: 'time' });
  assert.strictEqual(ralphScore.json.result.points, 12);

  const sheetBefore = (await callApi('/api/rpg/sheet')).json.sheet;
  assert.strictEqual(sheetBefore.className, 'Assassino');
  Object.values(sheetBefore.attributes).forEach(({ score }) => assert.ok(score >= 4 && score <= 24));
  assert.ok(sheetBefore.maxHealth >= 1);

  const ranked = await callApi('/api/rpg/ranked-match', {});
  assert.strictEqual(ranked.json.sheet.rankedTotal, 1);
  assert.deepStrictEqual((await callApi('/api/rpg/sheet')).json.sheet.attributes, sheetBefore.attributes); // atributos persistem

  const reset = await callApi('/api/rpg/reset', {});
  assert.strictEqual(reset.json.sheet.rankedTotal, 0);

  await callApi('/api/logout', {});
  cookie = '';
  const login = await callApi('/api/login', { username: 'Gabriel_01', password: 'segredo1' });
  assert.strictEqual(login.response.status, 200);
  assert.strictEqual((await callApi('/api/login', { username: 'gabriel_01', password: 'errada' })).response.status, 401);
});

test('memória: dificuldades pela API, derrota por 15 erros e histórico separado por dificuldade', async () => {
  const catalog = await callApi('/api/memory/themes');
  assert.deepStrictEqual(catalog.json.difficulties.map((d) => d.id), ['easy', 'normal', 'hard', 'impossible']);
  assert.strictEqual(catalog.json.difficulties.find((d) => d.id === 'impossible').maxMistakes, 15);

  const win = { theme: 'jujutsu', seconds: 30, mistakes: 1, moves: 13, bestStreak: 6 };
  const easy = await callApi('/api/scores/memory', { ...win, difficulty: 'easy' });
  assert.strictEqual(easy.response.status, 201);
  assert.strictEqual(easy.json.result.difficulty, 'easy');
  assert.strictEqual(easy.json.history.gamesPlayed, 1);
  // o recorde da dificuldade difícil não é comparado com o do fácil
  const hard = await callApi('/api/scores/memory', { ...win, difficulty: 'hard', seconds: 80 });
  assert.strictEqual(hard.json.history.gamesPlayed, 1);
  assert.strictEqual(hard.json.history.isNewBest, true);

  const lost = { theme: 'jujutsu', difficulty: 'impossible', outcome: 'lost', seconds: 70, mistakes: 15, moves: 33, pairsFound: 4, bestStreak: 2 };
  const defeat = await callApi('/api/scores/memory', lost);
  assert.strictEqual(defeat.response.status, 201);
  assert.strictEqual(defeat.json.result.outcome, 'lost');
  assert.strictEqual(defeat.json.result.points, 0);
  assert.strictEqual(defeat.json.result.grade, 'F');
  assert.strictEqual(defeat.json.history.isNewBest, false);

  // derrota forjada: 3 erros no impossível, ou derrota numa dificuldade sem limite
  assert.strictEqual((await callApi('/api/scores/memory', { ...lost, mistakes: 3, moves: 20 })).response.status, 400);
  assert.strictEqual((await callApi('/api/scores/memory', { ...lost, difficulty: 'normal' })).response.status, 400);
  assert.strictEqual((await callApi('/api/scores/memory', { ...win, difficulty: 'impossivel' })).response.status, 400);
  // formato antigo (sem difficulty/moves) continua aceito e vale como "normal"
  const legacy = await callApi('/api/scores/memory', { theme: 'jujutsu', seconds: 60, mistakes: 5, bestStreak: 4 });
  assert.strictEqual(legacy.response.status, 201);
  assert.strictEqual(legacy.json.result.difficulty, 'normal');
});
