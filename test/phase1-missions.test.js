'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { attachUniversalStore, balance } = require('../src/services/universal-currency');
const { createMissions, recordGameEvent, periods, MISSIONS, LIMITS } = require('../src/missions/service');
const { createMissionHandler, register } = require('../src/commands/missions');

const CHAT = '1207000012345@g.us', OTHER_CHAT = '1207000054321@g.us';
const USER = '5511999912345@s.whatsapp.net', OTHER = '5511888812345@s.whatsapp.net', LID = '123456789012345@lid';
const NOW = Date.parse('2026-11-18T12:00:00Z');
let modules;
async function realModules() {
  return modules ||= Promise.all(['store.js', 'game/service.js', 'game/players.js'].map(file => import('../addons/alcateia/src/' + file))).then(parts => Object.assign({}, ...parts));
}

function apiFor(raw) {
  const db = createScopedDatabase(raw);
  return {
    db,
    getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid),
    addGold: (jid, amount) => db.prepare('UPDATE users SET gold=gold+? WHERE jid=?').run(amount, jid),
    addXP: (jid, amount) => db.prepare('UPDATE users SET xp=xp+? WHERE jid=?').run(amount, jid),
    logGoldTransaction: (from, to, amount, reason) => db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES(?,?,?,?)').run(from, to, amount, reason),
  };
}

async function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-missions-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'game.sqlite');
  let raw = new Database(file); runMigrations(raw);
  let api = apiFor(raw), time = NOW;
  for (const chat of [CHAT, OTHER_CHAT]) context.run(chat, () => api.db.prepare('INSERT INTO users(jid,name,gold,xp) VALUES(?,?,?,?)').run(USER, 'Explorador', 500, 0));
  const real = await realModules(), storeFile = path.join(directory, 'game.json');
  const store = attachUniversalStore(new real.Store(storeFile), api);
  const service = () => createMissions(api, { now: () => time });
  const record = (kind, event, extra = {}) => recordGameEvent(raw, { chat: CHAT, user: USER, kind, event, at: time, ...extra });
  const user = (chat = CHAT, jid = USER) => context.run(chat, () => api.getUser(jid));
  const reopen = () => { raw.close(); raw = new Database(file); api = apiFor(raw); return service(); };
  t.after(() => raw.close());
  return { file, directory, real, store, service, record, user, reopen,
    get raw() { return raw; }, get api() { return api; }, time: () => time, setTime: value => { time = value; } };
}

test('mission periods use Brasília midnight and Monday, independently of server timezone', () => {
  assert.deepEqual(periods(Date.parse('2026-11-16T02:59:59Z')), { day: '2026-11-15', week: '2026-11-09' });
  assert.deepEqual(periods(Date.parse('2026-11-16T03:00:00Z')), { day: '2026-11-16', week: '2026-11-16' });
  assert.deepEqual(periods(Date.parse('2026-11-19T02:59:59Z')), { day: '2026-11-18', week: '2026-11-16' });
  assert.deepEqual(periods(Date.parse('2026-11-19T03:00:00Z')), { day: '2026-11-19', week: '2026-11-16' });
});

test('real completed events advance only their objectives, with permanent per-chat deduplication', async t => {
  const f = await fixture(t);
  assert.equal(f.record('arcade_complete', 'game-a').recorded, true);
  assert.equal(f.record('arcade_complete', 'game-a').duplicate, true);
  assert.equal(f.record('training', 'train-a').recorded, true);
  const missions = f.service().list(CHAT, USER);
  assert.equal(missions.find(item => item.id === 'd-jogos').progress, 1);
  assert.equal(missions.find(item => item.id === 'd-treino').complete, true);
  assert.equal(f.service().list(OTHER_CHAT, USER).find(item => item.id === 'd-treino').progress, 0);
  assert.equal(f.service().list(CHAT, OTHER).find(item => item.id === 'd-treino').progress, 0);
  assert.throws(() => f.record('message', 'message-a'), /não reconhecido/);
  assert.throws(() => f.record('arcade_complete', ''), /identificador/);
  const after = f.reopen();
  assert.equal(after.list(CHAT, USER).find(item => item.id === 'd-treino').progress, 1);
  assert.equal(f.record('training', 'train-a').duplicate, true);
});

test('claim credits the existing universal wallet and XP exactly once, including after reopen', async t => {
  const f = await fixture(t); f.record('training', 'train-a');
  const result = f.service().claim(CHAT, USER, 'd-treino', 'claim-a');
  assert.equal(result.coins, 25); assert.equal(result.xp, 15);
  assert.equal(balance(f.raw, CHAT, USER), 525);
  assert.equal(f.user().gold, 525); assert.equal(f.user().xp, 15);
  assert.equal(f.user(OTHER_CHAT).gold, 500);
  assert.equal(f.service().claim(CHAT, USER, 'd-treino', 'claim-b').duplicate, true);
  const restarted = f.reopen();
  assert.equal(restarted.claim(CHAT, USER, 'd-treino', 'claim-c').duplicate, true);
  assert.equal(f.user().gold, 525); assert.equal(f.user().xp, 15);
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM mission_claims').get().n, 1);
});

test('unmapped LID is never rewarded, while a verified alias shares one mission progress and claim', async t => {
  const f = await fixture(t);
  assert.equal(f.record('training', 'unverified', { user: LID }).reason, 'IDENTITY_UNCONFIRMED');
  assert.throws(() => f.service().claim(CHAT, LID, 'd-treino', 'claim-unverified'), /confirmar seu número/);
  f.store.linkWallet(CHAT, USER, LID);
  f.record('training', 'verified', { user: LID });
  assert.equal(f.service().list(CHAT, USER).find(item => item.id === 'd-treino').complete, true);
  f.service().claim(CHAT, LID, 'd-treino', 'claim-verified');
  assert.equal(f.user().gold, 525);
  assert.equal(f.service().claim(CHAT, USER, 'd-treino', 'claim-pn').duplicate, true);
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM mission_claims').get().n, 1);
  assert.equal(f.record('training', 'same-unknown-other', { chat: OTHER_CHAT, user: LID }).reason, 'IDENTITY_UNCONFIRMED');
});

test('incomplete, restricted and repeated action claims cannot credit coins', async t => {
  const f = await fixture(t);
  assert.throws(() => f.service().claim(CHAT, USER, 'd-treino', 'premature'), /não concluiu/);
  f.record('training', 'train-a'); f.record('rp_work', 'work-a');
  f.service().claim(CHAT, USER, 'd-treino', 'claim-once');
  assert.throws(() => f.service().claim(CHAT, USER, 'd-trabalho', 'claim-once'), /já foi processada/);
  context.run(CHAT, () => f.api.db.prepare('UPDATE users SET banned=1 WHERE jid=?').run(USER));
  assert.throws(() => f.service().claim(CHAT, USER, 'd-trabalho', 'claim-banned'), /impedido/);
  assert.equal(f.user().gold, 525);
});

test('reward transaction rolls back wallet, XP, audit and claim marker on a storage failure', async t => {
  const f = await fixture(t); f.record('training', 'train-a');
  context.run(CHAT, () => f.api.db.exec("CREATE TRIGGER mission_xp_failure BEFORE UPDATE OF xp ON users BEGIN SELECT RAISE(ABORT,'mission fixture failure'); END;"));
  assert.throws(() => f.service().claim(CHAT, USER, 'd-treino', 'claim-failed'), /fixture failure/);
  assert.equal(f.user().gold, 500); assert.equal(f.user().xp, 0);
  assert.equal(balance(f.raw, CHAT, USER), 500);
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM mission_claims').get().n, 0);
  assert.equal(context.run(CHAT, () => f.api.db.prepare('SELECT count(*) AS n FROM gold_transactions').get().n), 0);
  context.run(CHAT, () => f.api.db.exec('DROP TRIGGER mission_xp_failure'));
  assert.equal(f.service().claim(CHAT, USER, 'd-treino', 'claim-failed').coins, 25);
});

test('fixed daily and weekly catalog caps rewards and resets only matching periods', async t => {
  const f = await fixture(t);
  for (let i = 0; i < 10; i++) f.record('arcade_complete', 'arcade-' + i);
  for (let i = 0; i < 5; i++) f.record('rp_work', 'work-' + i);
  for (let i = 0; i < 3; i++) f.record('quiz_complete', 'quiz-' + i);
  for (let i = 0; i < 2; i++) f.record('adventure_complete', 'adventure-' + i);
  f.record('training', 'training');
  // Missões do ecossistema integrado: mais caminhos, os mesmos tetos.
  for (let i = 0; i < 2; i++) f.record('forest_action', 'forest-' + i);
  for (let i = 0; i < 3; i++) f.record('craft', 'craft-' + i);
  f.record('expedition_complete', 'expedition');
  // O catálogo agora soma mais que o teto: depois de atingi-lo, o resgate é recusado (MISSION_LIMIT), nunca pago a mais.
  const limited = [];
  for (const mission of MISSIONS) {
    try { f.service().claim(CHAT, USER, mission.id, 'claim-' + mission.id); } catch (error) { assert.equal(error.code, 'MISSION_LIMIT'); limited.push(mission.id); }
  }
  assert.ok(limited.length > 0);
  assert.equal(f.user().gold, 500 + LIMITS.dailyCoins + LIMITS.weeklyCoins);
  assert.equal(f.user().xp, LIMITS.dailyXP + LIMITS.weeklyXP);
  f.setTime(Date.parse('2026-11-19T12:00:00Z'));
  assert.equal(f.service().list(CHAT, USER, 'daily').every(item => !item.claimed && !item.complete), true);
  assert.equal(f.service().list(CHAT, USER, 'weekly').every(item => item.claimed || limited.includes(item.id)), true);
  f.setTime(Date.parse('2026-11-23T03:00:00Z'));
  assert.equal(f.service().list(CHAT, USER).every(item => !item.claimed && !item.complete), true);
  // Replaying an old event cannot manufacture a new day's progress.
  assert.equal(f.record('training', 'training').duplicate, true);
});

test('the period cap is exact whatever the claim order (partial payment up to the cap)', async t => {
  const totals = []; let capped = 0;
  for (const order of [MISSIONS.slice(), MISSIONS.slice().reverse()]) {
    const f = await fixture(t);
    for (let i = 0; i < 10; i++) f.record('arcade_complete', 'arcade-' + i);
    for (let i = 0; i < 5; i++) f.record('rp_work', 'work-' + i);
    for (let i = 0; i < 3; i++) f.record('quiz_complete', 'quiz-' + i);
    for (let i = 0; i < 2; i++) f.record('adventure_complete', 'adventure-' + i);
    for (let i = 0; i < 2; i++) f.record('forest_action', 'forest-' + i);
    for (let i = 0; i < 3; i++) f.record('craft', 'craft-' + i);
    f.record('training', 'training'); f.record('expedition_complete', 'expedition');
    for (const mission of order) {
      try { capped += f.service().claim(CHAT, USER, mission.id, 'claim-' + mission.id).capped ? 1 : 0; } catch (error) { assert.equal(error.code, 'MISSION_LIMIT'); }
    }
    const paid = f.raw.prepare('SELECT sum(coin_reward) AS coins, sum(xp_reward) AS xp FROM mission_claims').get();
    assert.equal(paid.coins, LIMITS.dailyCoins + LIMITS.weeklyCoins);
    totals.push([f.user().gold, f.user().xp]);
  }
  assert.ok(capped >= 1, 'na ordem inversa, alguma missão foi paga só até o teto');
  assert.deepEqual(totals[0], totals[1]);
  assert.deepEqual(totals[0], [500 + LIMITS.dailyCoins + LIMITS.weeklyCoins, LIMITS.dailyXP + LIMITS.weeklyXP]);
});

test('concurrent duplicate claim attempts settle a single virtual reward', async t => {
  const f = await fixture(t); f.record('training', 'train-a');
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => Promise.resolve().then(() => f.service().claim(CHAT, USER, 'd-treino', 'parallel-' + i))));
  assert.equal(results.filter(item => !item.duplicate).length, 1);
  assert.equal(f.user().gold, 525); assert.equal(f.user().xp, 15);
});

test('addon training and RP work feed missions inside the committed universal transaction', async t => {
  const f = await fixture(t);
  const service = new f.real.GameService({ store: f.store.scoped(CHAT), rng: () => 0.9 });
  const execute = (command, args, eventId, at = NOW) => context.run(CHAT, () => service.execute({
    command, args, argText: args.join(' '), actor: { jid: USER, name: 'Explorador' }, chatId: CHAT, eventId, now: at,
  }));
  const train = await execute('treino', [], 'actual-training');
  assert.equal(train.type, 'training'); assert.equal(train.missionEvents, undefined);
  assert.equal(f.service().list(CHAT, USER).find(item => item.id === 'd-treino').progress, 1);
  assert.equal((await execute('treino', [], 'rejected-training', NOW + 1000)).code, 'COOLDOWN');
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM mission_events WHERE kind='training'").get().n, 1);
  await execute('profissao', ['entregador'], 'choose-job', NOW + 2000);
  const work = await execute('trabalhar', [], 'actual-work', NOW + 3000);
  assert.equal(work.type, 'rp-work', work.message);
  assert.equal(f.service().list(CHAT, USER).find(item => item.id === 'd-trabalho').progress, 1);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM mission_events WHERE kind='rp_work'").get().n, 1);
});

test('failure to record an addon completion rolls its game action back as well', async t => {
  const f = await fixture(t), service = new f.real.GameService({ store: f.store.scoped(CHAT), rng: () => 0.9 });
  const before = await f.store.scoped(CHAT).transactionGame(game => structuredClone(game));
  f.raw.exec("CREATE TRIGGER mission_event_failure BEFORE INSERT ON mission_events BEGIN SELECT RAISE(ABORT,'event fixture failure'); END;");
  await assert.rejects(context.run(CHAT, () => service.execute({ command: 'treino', args: [], actor: { jid: USER, name: 'Explorador' }, chatId: CHAT, eventId: 'failed-training', now: NOW })), /event fixture failure/);
  const after = await f.store.scoped(CHAT).transactionGame(game => structuredClone(game));
  assert.deepEqual(after, before);
  assert.equal(f.raw.prepare('SELECT count(*) AS n FROM mission_events').get().n, 0);
});

test('mission command registers and displays usable claims using the configured prefix', async t => {
  const f = await fixture(t); f.record('training', 'train-a');
  let definition; register(value => { definition = value; });
  assert.equal(definition.name, 'missoes'); assert.ok(definition.aliases.includes('missões'));
  const handler = createMissionHandler({ service: f.service(), prefix: () => '$$' }), sent = [];
  const sock = { sendMessage: async (_jid, payload) => sent.push(payload.text) };
  const ctx = { jid: CHAT, sender: USER, args: ['diarias'], msg: { key: { id: 'command' } } };
  await handler(sock, ctx);
  assert.match(sent.at(-1), /\$\$missoes.*resgatar.*d-treino/);
  await handler(sock, { ...ctx, args: ['resgatar', 'd-treino'] });
  assert.equal(f.user().gold, 525); assert.match(sent.at(-1), /MISSÃO RESGATADA/);
});

// ── test/phase1-gartic.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { createGartic, CATEGORIES, progressiveHint, seasonKey } = require('../src/games/gartic');
const CHAT = '123@g.us', OTHER = '456@g.us', ARTIST = '5511999999999@s.whatsapp.net', GUESSER = '5511888888888@s.whatsapp.net';

function fixture(t) {
  const raw = new Database(':memory:'); runMigrations(raw); t.after(() => raw.close());
  const db = createScopedDatabase(raw);
  let clock = Date.parse('2026-11-18T15:00:00Z'), failure = false, serial = 0;
  const api = {
    db,
    upsertUser: (jid, name) => db.prepare('INSERT INTO users(jid,name) VALUES(?,?) ON CONFLICT(jid) DO NOTHING').run(jid, name),
    getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid),
    addGold: (jid, amount) => db.prepare('UPDATE users SET gold=gold+? WHERE jid=?').run(amount, jid),
    addXP: (jid, amount) => db.prepare('UPDATE users SET xp=xp+? WHERE jid=?').run(amount, jid),
    logGoldTransaction: (from, to, amount, reason) => {
      if (failure) throw Error('fixture transaction failure');
      db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES(?,?,?,?)').run(from, to, amount, reason);
    },
  };
  const sent = [], sock = { sendMessage: async (jid, payload) => sent.push({ jid, payload }) };
  const instances = [];
  function make() { const game = createGartic(api, { now: () => clock, pick: () => 0, schedule: () => ({ unref() {} }), cancel() {} }); instances.push(game); return game; }
  let game = make();
  t.after(() => { for (const instance of instances) instance.stop(); });
  const ctx = (sender = ARTIST, args = [], chat = CHAT, event) => ({ jid: chat, sender, args, pushName: sender === ARTIST ? 'Artist' : 'Guesser', msg: { key: { id: event || 'event-' + ++serial, participant: sender, remoteJid: chat } } });
  const run = (args, sender = ARTIST, chat = CHAT, event) => context.run(chat, () => game.command(sock, ctx(sender, args, chat, event)));
  const guess = (text, sender = GUESSER, chat = CHAT, event) => context.run(chat, () => game.guess(sock, ctx(sender, [], chat, event), text));
  const user = (sender = GUESSER, chat = CHAT) => context.run(chat, () => api.getUser(sender));
  for (const chat of [CHAT, OTHER]) context.run(chat, () => { api.upsertUser(ARTIST, 'Artist'); api.upsertUser(GUESSER, 'Guesser'); });
  return { raw, db, api, sent, sock, ctx, run, guess, user, get game() { return game; }, now: () => clock, advance: ms => clock += ms,
    restart() { game.stop(); game = make(); }, fail: () => { failure = true; }, succeed: () => { failure = false; } };
}

test('Gartic categories keep the original pool and send the chosen category only to the artist', async t => {
  const f = fixture(t);
  assert.equal(CATEGORIES.geral[0], 'floresta'); assert.equal(Object.keys(CATEGORIES).length, 5);
  assert.match(await f.run(['categorias']), /animais/);
  await assert.rejects(f.run(['iniciar', '3', 'inexistente']), /Categoria/);
  assert.equal(f.game.read(CHAT), null);
  await f.run(['iniciar', '3', 'animais']);
  assert.equal(f.game.read(CHAT).category, 'animais');
  assert.equal(f.game.read(CHAT).word, 'lobo');
  assert.equal(f.sent[0].jid, ARTIST);
  assert.match(f.sent[0].payload.text, /lobo/);
  assert.ok(f.sent.every(item => item.jid !== CHAT), 'The secret must not be delivered to the group');
});

test('prototype category names and extra arguments never start or mutate Gartic rounds', async t => {
  const f = fixture(t);
  for (const category of ['constructor', '__proto__', 'toString']) {
    await assert.rejects(f.run(['iniciar', '2', category]), /Categoria inválida/);
    await assert.rejects(f.run(['ranking', 'temporada', category]), /Categoria inválida/);
    assert.equal(f.game.read(CHAT), null);
  }
  await assert.rejects(f.run(['iniciar', '2', 'animais', 'extra']), /Use gartic iniciar/);
  assert.equal(f.sent.length, 0);
  assert.equal(f.db.prepare('SELECT count(*) n FROM phase1_gartic_actions').get().n, 0);
  await f.run(['iniciar', '2', 'animais']);
  await f.guess('lobo');
  const before = JSON.stringify(f.game.read(CHAT)), sentBefore = f.sent.length;
  await assert.rejects(f.run(['proxima', 'extra']), /Use gartic proxima/);
  assert.equal(JSON.stringify(f.game.read(CHAT)), before); assert.equal(f.sent.length, sentBefore);
  const legacy = { ...f.game.read(CHAT), category: 'constructor' };
  f.db.prepare("UPDATE expansion_rounds SET state=? WHERE chat_jid=? AND kind='gartic'").run(JSON.stringify(legacy), CHAT);
  await assert.rejects(f.run(['proxima']), /Categoria inválida/);
  assert.equal(f.sent.length, sentBefore);
  assert.equal(JSON.stringify(f.game.read(CHAT)), JSON.stringify(legacy));
});

test('Gartic hints progress with time, support legacy saved rounds and never reveal the complete word', async t => {
  const f = fixture(t); await f.run(['iniciar', '1', 'fantasia']);
  let hint = await f.run(['pista']); assert.match(hint, /40 segundos/); assert.ok(!hint.includes('dragao'));
  f.advance(40000); const early = await f.run(['pista']);
  f.advance(40000); const late = await f.run(['pista']);
  assert.ok((late.match(/＿/g) || []).length < (early.match(/＿/g) || []).length);
  assert.ok(late.includes('＿'));
  const legacy = { word: 'floresta', ends: 120000 };
  assert.equal(progressiveHint(legacy, 50000), progressiveHint({ ...legacy, startedAt: 0 }, 50000));
});

test('weekly Gartic rankings are persisted, category scoped and reset without deleting the old season', async t => {
  const f = fixture(t); await f.run(['iniciar', '1', 'animais']);
  assert.match(await f.guess('lobo'), /40 WoK coin/);
  assert.equal(f.user().gold, 540); assert.equal(f.user().xp, 20);
  assert.equal(f.db.prepare('SELECT count(*) n FROM phase1_gartic_results').get().n, 1);
  f.restart(); assert.match(await f.run(['ranking', 'temporada', 'animais']), /Guesser/);
  assert.match(await f.run(['ranking', 'temporada', 'objetos']), /Nenhum acerto/);
  assert.match(await f.run(['ranking', 'temporada'], ARTIST, OTHER), /Nenhum acerto/);
  const old = seasonKey(f.now()); f.advance(7 * 86400000);
  assert.match(await f.run(['ranking', 'temporada']), /Nenhum acerto/);
  assert.match(await f.run(['ranking', old]), /Guesser/);
});

test('duplicate winners and old replayed start events cannot generate a second reward after restart', async t => {
  const f = fixture(t); await f.run(['iniciar', '1'], ARTIST, CHAT, 'stable-start');
  const word = f.game.read(CHAT).word;
  const answers = await Promise.all([f.guess(word, GUESSER, CHAT, 'stable-answer'), f.guess(word, GUESSER, CHAT, 'stable-answer')]);
  assert.equal(answers.filter(Boolean).length, 1); assert.equal(f.user().gold, 540);
  f.restart(); assert.equal(await f.guess(word, GUESSER, CHAT, 'stable-answer'), null);
  assert.match(await f.run(['iniciar', '1'], ARTIST, CHAT, 'stable-start'), /já foi processada/);
  assert.equal(f.user().gold, 540);
});

test('Gartic rejects unconfirmed LID identities and accepts only a previously confirmed wallet alias', async t => {
  const f = fixture(t), lid = '999999999999999@lid';
  await assert.rejects(f.run(['iniciar'], lid), /confirmar/);
  await f.run(['iniciar', '1']); const word = f.game.read(CHAT).word;
  assert.equal(await f.guess(word, lid), null);
  f.db.prepare('INSERT INTO universal_wallet_aliases VALUES(?,?,?)').run(CHAT, lid, GUESSER);
  assert.match(await f.guess(word, lid), /40 WoK coin/);
  assert.equal(f.user().gold, 540);
  assert.equal(f.user(GUESSER, OTHER).gold, 500);
});

test('a failed reward transaction rolls back the winner, wallet, season result and mission event', async t => {
  const f = fixture(t); await f.run(['iniciar', '1']); const word = f.game.read(CHAT).word;
  f.fail(); await assert.rejects(f.guess(word, GUESSER, CHAT, 'retry-answer'), /transaction failure/);
  assert.equal(f.game.read(CHAT).active, true); assert.equal(f.user().gold, 500); assert.equal(f.user().xp, 0);
  assert.equal(f.db.prepare('SELECT count(*) n FROM phase1_gartic_results').get().n, 0);
  assert.equal(f.db.prepare("SELECT count(*) n FROM phase1_gartic_actions WHERE action='guess'").get().n, 0);
  f.succeed(); assert.match(await f.guess(word, GUESSER, CHAT, 'retry-answer'), /40 WoK coin/);
  assert.equal(f.db.prepare("SELECT count(*) n FROM mission_events WHERE kind='arcade_complete'").get().n, 1);
});

test('legacy rounds without category continue and only their artist can advance them', async t => {
  const f = fixture(t), legacy = { id: 'legacy-round', artist: ARTIST, word: 'floresta', round: 1, total: 2, ends: f.now() + 120000, active: true };
  f.db.prepare("INSERT INTO expansion_rounds VALUES(?,'gartic',?)").run(CHAT, JSON.stringify(legacy));
  assert.match(await f.run(['status']), /geral/);
  await f.guess('floresta');
  await assert.rejects(f.run(['proxima'], GUESSER), /Somente o desenhista/);
  await f.run(['proxima']);
  assert.equal(f.game.read(CHAT).category, 'geral'); assert.equal(f.game.read(CHAT).round, 2);
  assert.notEqual(f.game.read(CHAT).word, 'floresta');
});

test('a Gartic artist cannot claim their own drawing reward', async t => {
  const f = fixture(t); await f.run(['iniciar', '1', 'animais']);
  assert.equal(await f.guess('lobo', ARTIST), null); assert.equal(f.user(ARTIST).gold, 500);
  assert.equal(f.db.prepare('SELECT count(*) n FROM phase1_gartic_results').get().n, 0);
});

test('a Gartic round, reward and weekly result survive closing and reopening SQLite', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-gartic-reopen-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'game.sqlite');
  let raw, game;
  const at = Date.parse('2026-11-18T15:00:00Z');
  function open() {
    raw = new Database(filename); runMigrations(raw);
    const db = createScopedDatabase(raw), api = {
      db,
      upsertUser: (jid, name) => db.prepare('INSERT INTO users(jid,name) VALUES(?,?) ON CONFLICT(jid) DO NOTHING').run(jid, name),
      getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid),
      addGold: (jid, amount) => db.prepare('UPDATE users SET gold=gold+? WHERE jid=?').run(amount, jid),
      addXP: (jid, amount) => db.prepare('UPDATE users SET xp=xp+? WHERE jid=?').run(amount, jid),
      logGoldTransaction: (from, to, amount, reason) => db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES(?,?,?,?)').run(from, to, amount, reason),
    };
    game = createGartic(api, { now: () => at, pick: () => 0, schedule: () => ({ unref() {} }), cancel() {} });
    return api;
  }
  function close() { game.stop(); raw.close(); }
  t.after(() => { if (raw?.open) close(); });
  const sock = { sendMessage: async () => {} };
  open();
  await context.run(CHAT, () => game.command(sock, { jid: CHAT, sender: ARTIST, args: ['iniciar', '2', 'animais'], msg: { key: { id: 'open-round' } } }));
  const id = game.read(CHAT).id;
  close(); open();
  assert.equal(game.read(CHAT).id, id); assert.equal(game.read(CHAT).active, true);
  const winner = { jid: CHAT, sender: GUESSER, pushName: 'Guesser', msg: { key: { id: 'winner-round' } } };
  assert.match(await game.guess(sock, winner, 'lobo'), /40 WoK coin/);
  close(); const reopened = open();
  assert.equal(await game.guess(sock, winner, 'lobo'), null);
  assert.equal(context.run(CHAT, () => reopened.getUser(GUESSER).gold), 540);
  assert.equal(raw.prepare('SELECT count(*) n FROM phase1_gartic_results').get().n, 1);
  assert.match(await game.command(sock, { jid: CHAT, sender: ARTIST, args: ['ranking', 'temporada'] }), /Guesser/);
});
}

// ── test/phase1-wolf-strategies.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { createStrategies, formationName, LIMIT } = require('../src/wolves/strategies');
const { createHandlers, register } = require('../src/commands/wolf-strategies');
const { calculateBattle } = require('../src/utils/helpers');

const CHAT = '120600000001@g.us', OTHER = '120600000002@g.us';
const USER = '5511999912345@s.whatsapp.net', SECOND = '5511999954321@s.whatsapp.net';
const LID = '123456789012345@lid';

function apiFor(raw) {
  const db = createScopedDatabase(raw);
  return {
    db,
    getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid),
    getStrategy: jid => db.prepare('SELECT * FROM wolf_strategy WHERE jid=?').get(jid),
    upsertStrategy: (jid, a, d, c) => db.prepare('INSERT INTO wolf_strategy(jid,attack,defense,counter) VALUES (?,?,?,?) ON CONFLICT(jid) DO UPDATE SET attack=excluded.attack,defense=excluded.defense,counter=excluded.counter').run(jid, a, d, c),
  };
}

function fixture(t, filename = ':memory:') {
  const raw = new Database(filename);
  runMigrations(raw);
  t.after(() => { if (raw.open) raw.close(); });
  const api = apiFor(raw), service = createStrategies(api, { now: () => 1800000000000 });
  function enroll(chat = CHAT, user = USER) {
    context.run(chat, () => {
      api.db.prepare('INSERT INTO users(jid,name,gold,xp) VALUES (?,?,?,?)').run(user, 'Lobo', 1200, 100);
      api.upsertStrategy(user, 40, 35, 25);
      api.db.prepare('UPDATE wolf_strategy SET wolves_alive=70,total_attacks=5,total_victories=3 WHERE jid=?').run(user);
    });
  }
  enroll();
  return { raw, api, service, enroll, strategy: (chat = CHAT, user = USER) => context.run(chat, () => api.getStrategy(user)) };
}

test('saved formations are additive, uniquely named, persistent and scoped to player and chat', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-strategies-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'game.sqlite');
  const f = fixture(t, file);
  const before = f.strategy();
  f.service.save(CHAT, USER, 'Lua Ágil', 'save-one');
  assert.deepEqual(f.strategy(), before);
  assert.throws(() => f.service.save(CHAT, USER, 'LUA AGIL', 'same-name'), /Já existe/);
  assert.equal(f.service.list(OTHER, USER).length, 0);
  assert.equal(f.service.list(CHAT, SECOND).length, 0);
  assert.equal(f.service.list(CHAT, USER)[0].name, 'Lua Ágil');
  f.raw.close();
  const reopened = new Database(file); t.after(() => reopened.close());
  runMigrations(reopened);
  const service = createStrategies(apiFor(reopened));
  assert.equal(service.list(CHAT, USER)[0].name, 'Lua Ágil');
  assert.equal(service.list(CHAT, USER)[0].attack, 40);
});

test('using a saved formation preserves living wolves, money, XP and combat statistics', t => {
  const f = fixture(t);
  f.service.save(CHAT, USER, 'Ataque lunar', 'save');
  context.run(CHAT, () => f.api.upsertStrategy(USER, 10, 60, 30));
  const before = f.strategy(), userBefore = context.run(CHAT, () => f.api.getUser(USER));
  f.service.use(CHAT, USER, 'ataque lunar', 'use');
  const after = f.strategy();
  assert.deepEqual([after.attack, after.defense, after.counter], [40, 35, 25]);
  for (const key of ['wolves_alive', 'total_attacks', 'total_victories']) assert.equal(after[key], before[key]);
  assert.deepEqual(context.run(CHAT, () => f.api.getUser(USER)), userBefore);
});

test('save, use and delete each deduplicate message IDs without applying a changed operation', t => {
  const f = fixture(t);
  f.service.save(CHAT, USER, 'Lua', 'same-save');
  assert.equal(f.service.save(CHAT, USER, 'Lua', 'same-save').duplicate, true);
  assert.throws(() => f.service.save(CHAT, USER, 'Outra', 'same-save'), /já foi processada/);
  f.service.use(CHAT, USER, 'Lua', 'same-use');
  context.run(CHAT, () => f.api.upsertStrategy(USER, 20, 40, 40));
  assert.equal(f.service.use(CHAT, USER, 'Lua', 'same-use').duplicate, true);
  assert.equal(f.strategy().attack, 20, 'A replay must not re-equip a previous formation');
  f.service.remove(CHAT, USER, 'Lua', 'same-remove');
  assert.equal(f.service.remove(CHAT, USER, 'Lua', 'same-remove').duplicate, true);
  assert.equal(f.service.list(CHAT, USER).length, 0);
  assert.equal(f.raw.prepare('SELECT count(*) count FROM wolf_strategy_operations').get().count, 3);
});

test('formation validation, storage limit and separate owners prevent shared or invalid formations', t => {
  const f = fixture(t); f.enroll(CHAT, SECOND); f.enroll(OTHER, USER);
  for (const name of ['', '*name*', 'line\nbreak', 'x'.repeat(33), '<script>']) assert.throws(() => formationName(name));
  assert.throws(() => f.service.save(CHAT, USER, 'Valid', ''), /identificador/);
  for (let index = 0; index < LIMIT; index++) f.service.save(CHAT, USER, 'Formação ' + index, 'save-' + index);
  assert.throws(() => f.service.save(CHAT, USER, 'Excesso', 'overflow'), /até 20/);
  f.service.save(CHAT, SECOND, 'Formação 0', 'second-user');
  f.service.save(OTHER, USER, 'Formação 0', 'other-chat');
  assert.equal(f.service.list(CHAT, SECOND).length, 1);
  assert.equal(f.service.list(OTHER, USER).length, 1);
  assert.throws(() => f.service.use(CHAT, SECOND, 'Formação 1', 'cross-owner'), /não encontrada/);
  assert.equal(f.raw.prepare("SELECT count(*) count FROM wolf_strategy_operations WHERE event_id IN ('overflow','cross-owner')").get().count, 0);
});

test('unconfirmed LID cannot mutate; trusted PN/LID wallet mapping uses the same saved formations', t => {
  const f = fixture(t);
  assert.throws(() => f.service.save(CHAT, LID, 'Não confirmado', 'unconfirmed'), /confirmar seu número/);
  assert.equal(f.raw.prepare('SELECT count(*) count FROM saved_wolf_strategies').get().count, 0);
  f.raw.prepare('INSERT INTO universal_wallet_aliases VALUES (?,?,?)').run(CHAT, LID, USER);
  f.service.save(CHAT, LID, 'Confirmada', 'confirmed');
  assert.equal(f.service.list(CHAT, USER)[0].name, 'Confirmada');
  assert.equal(f.service.list(CHAT, LID)[0].name, 'Confirmada');
  assert.throws(() => f.service.save(OTHER, LID, 'Não vinculado', 'other-unconfirmed'), /confirmar seu número/);
});

test('late database failures roll back saved formation, equipment change and idempotency together', t => {
  const f = fixture(t), before = f.strategy();
  f.raw.exec("CREATE TRIGGER fail_wolf_event BEFORE INSERT ON wolf_strategy_operations BEGIN SELECT RAISE(ABORT,'offline failure'); END");
  assert.throws(() => f.service.save(CHAT, USER, 'Falha', 'failed'), /offline failure/);
  assert.equal(f.service.list(CHAT, USER).length, 0);
  assert.equal(f.raw.prepare('SELECT count(*) count FROM wolf_strategy_operations').get().count, 0);
  f.raw.exec('DROP TRIGGER fail_wolf_event');
  f.service.save(CHAT, USER, 'Lua', 'save');
  context.run(CHAT, () => f.api.upsertStrategy(USER, 20, 50, 30));
  f.raw.exec("CREATE TRIGGER fail_wolf_event BEFORE INSERT ON wolf_strategy_operations BEGIN SELECT RAISE(ABORT,'offline failure'); END");
  assert.throws(() => f.service.use(CHAT, USER, 'Lua', 'failed-use'), /offline failure/);
  assert.equal(f.strategy().attack, 20);
  assert.equal(f.strategy().wolves_alive, before.wolves_alive);
  assert.equal(f.raw.prepare("SELECT count(*) count FROM wolf_strategy_operations WHERE event_id='failed-use'").get().count, 0);
});

test('simulator calls the real formula using only synthetic or own saved targets and changes no persisted state', t => {
  const f = fixture(t); f.service.save(CHAT, USER, 'Espelho', 'save');
  const snapshot = () => JSON.stringify(f.raw.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all().map(row => [row.name, f.raw.prepare('SELECT * FROM "' + row.name + '"').all()]));
  const before = snapshot();
  t.mock.method(Math, 'random', () => 0.25);
  const value = f.service.simulate(CHAT, USER, { attack: 20, defense: 50, counter: 30 });
  assert.deepEqual(value.result, calculateBattle({ strategy: f.strategy(), wolves: 70 }, { strategy: { attack: 20, defense: 50, counter: 30 }, wolves: 100 }));
  assert.equal(value.metrics.offense, 47.5);
  assert.equal(value.metrics.resistance, 47.5);
  assert.equal(f.service.simulate(CHAT, USER, 'Espelho').target.strategy.attack, 40);
  assert.equal(f.service.simulate(CHAT, USER).target.strategy.attack, 34);
  assert.equal(snapshot(), before);
  assert.throws(() => f.service.simulate(CHAT, USER, { attack: 99, defense: 99, counter: 99 }), /soma/);
  assert.throws(() => f.service.simulate(CHAT, USER, { attack: -1, defense: 50, counter: 51 }), /negativos/);
  assert.throws(() => f.service.simulate(CHAT, USER, SECOND), /nome/);
});

test('battle history shows only the actor in the requested chat, with ordering and pagination', t => {
  const f = fixture(t);
  const add = (attacker, defender, group) => context.run(CHAT, () => f.api.db.prepare('INSERT INTO battle_log(attacker,defender,attacker_wolves_before,defender_wolves_before,attacker_wolves_after,defender_wolves_after,result,group_id) VALUES (?,?,100,100,90,80,?,?)').run(attacker, defender, 'attacker', group));
  for (let index = 0; index < 6; index++) add(USER, SECOND, CHAT);
  add(SECOND, '5511888812345@s.whatsapp.net', CHAT); add(USER, SECOND, OTHER);
  const first = f.service.history(CHAT, USER), second = f.service.history(CHAT, USER, 2);
  assert.equal(first.total, 6); assert.equal(first.rows.length, 5); assert.equal(second.rows.length, 1);
  assert.equal(first.pages, 2); assert.equal(first.rows[0].outcome, 'Vitória'); assert.equal(first.rows[0].id, 6);
  assert.equal(first.rows[0].attack, undefined); assert.equal(first.rows[0].defender, undefined);
  assert.throws(() => f.service.history(CHAT, USER, -1), /página/);
});

test('command extension keeps legacy aliases, legacy arguments and actual saved-strategy routes', async t => {
  const f = fixture(t), sent = [], ctx = { jid: CHAT, sender: USER, args: [], msg: { key: { id: 'cmd-save' } } };
  let legacy = 0;
  const handlers = createHandlers({ api: f.api, prefix: () => '$$' });
  const wrapped = handlers.strategy(async () => { legacy++; });
  const sock = { sendMessage: async (_jid, payload) => sent.push(payload.text) };
  await wrapped(sock, ctx); await wrapped(sock, { ...ctx, args: ['40', '35', '25'] });
  assert.equal(legacy, 2);
  await wrapped(sock, { ...ctx, args: ['salvar', 'Lua'] });
  assert.equal(f.service.list(CHAT, USER).length, 1);
  await wrapped(sock, { ...ctx, args: ['listar'] }); assert.match(sent.at(-1), /Lua/);
  await handlers.simulate(sock, { ...ctx, args: [SECOND] }); assert.match(sent.at(-1), /nome/);
  await handlers.simulate(sock, { ...ctx, args: ['@Outro'] }); assert.match(sent.at(-1), /não consulta adversários/);
  const registry = new Map([['estrategia', { name: 'estrategia', aliases: ['strategy'], handler: wrapped, category: 'lobo' }]]), registered = [];
  register(def => registered.push(def), registry);
  assert.deepEqual(registered[0].aliases, ['strategy']); assert.equal(registered[0].replace, true);
  assert.deepEqual(registered.slice(1).map(row => row.name), ['simularbatalha', 'taticas', 'historicolobos']);
});
}

// ── test/matilha-shop-expansion.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{

const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createEconomy, isPremium } = require('../src/services/economy');
const { SHOP_ITEMS, getShopItem, shopPage } = require('../src/economy/shop-catalog');

const JID = '5511999912345@s.whatsapp.net', CHAT = '120600000003@g.us';
const HOUR = 3_600_000, DAY = 24 * HOUR;

function fixture(t, gold = 100_000) {
  const db = new Database(':memory:');
  runMigrations(db);
  t.after(() => db.close());
  let clock = 1_800_000_000_000;
  db.prepare('INSERT INTO users(jid,gold) VALUES (?,?)').run(JID, gold);
  const api = {
    db,
    getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid),
    setPremium: (jid, active, until) => db.prepare('UPDATE users SET premium=?,premium_until=? WHERE jid=?').run(active, until, jid),
    getStrategy: jid => db.prepare('SELECT * FROM wolf_strategy WHERE jid=?').get(jid),
    upsertStrategy: (jid, attack, defense, counter) => db.prepare('INSERT INTO wolf_strategy(jid,attack,defense,counter) VALUES (?,?,?,?) ON CONFLICT(jid) DO UPDATE SET attack=excluded.attack,defense=excluded.defense,counter=excluded.counter').run(jid, attack, defense, counter),
    updateWolvesAlive: (jid, value) => db.prepare('UPDATE wolf_strategy SET wolves_alive=? WHERE jid=?').run(value, jid),
    logGoldTransaction: (from, to, amount, reason) => db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES (?,?,?,?)').run(from, to, amount, reason),
  };
  const service = () => createEconomy(api, { now: () => clock, scope: () => CHAT });
  return { db, api, service, advance: duration => { clock += duration; }, now: () => clock,
    buy: (id, event = 'buy-' + id) => service().buy(JID, getShopItem(id), event) };
}

test('catálogo amplia a loja sem trocar IDs, preços e efeitos dos seis itens originais', () => {
  assert.deepEqual(SHOP_ITEMS.map(i => i.id), Array.from({ length: 23 }, (_, i) => i + 1));
  assert.deepEqual(SHOP_ITEMS.slice(0, 6).map(item => [item.id, item.price, item.type]), [
    [1, 2000, 'premium'], [2, 200, 'heal'], [3, 100, 'strategy'],
    [4, 500, 'effect'], [5, 300, 'effect'], [6, 5000, 'title'],
  ]);
  assert.equal(getShopItem(1).duration, 7 * DAY);
  assert.equal(getShopItem(4).duration, DAY);
  assert.equal(getShopItem(4).multiplier, 3);
  assert.equal(getShopItem(5).duration, 3 * HOUR);
  assert.equal(getShopItem(6).titleId, 'alfa-lua');
  assert.equal(new Set(SHOP_ITEMS.map(item => item.id)).size, SHOP_ITEMS.length);
  assert.ok(SHOP_ITEMS.every(Object.isFrozen));
});

test('cada novo item realmente concede Premium, efeito ou título e registra o preço do catálogo', t => {
  const f = fixture(t);
  f.api.upsertStrategy(JID, 34, 33, 33);
  f.api.updateWolvesAlive(JID, 50);
  // 17 e 18 (resgate clássico) têm teste próprio porque dependem dos lobos ausentes.
  for (const item of SHOP_ITEMS.filter(item => item.id >= 7 && item.type !== 'rescue' && item.type !== 'rally')) {
    const before = f.api.getUser(JID).gold;
    const result = f.buy(item.id);
    assert.equal(f.api.getUser(JID).gold, before - item.price, item.name);
    assert.equal(typeof result.message, 'string');
    if (item.type === 'premium') assert.ok(isPremium(f.api.getUser(JID), f.now()));
    if (item.type === 'effect') assert.ok(f.service().activeEffect(JID, item.effect));
    if (item.type === 'title') assert.ok(f.service().titles(JID).some(title => title.title_id === item.titleId && title.equipped));
  }
  assert.equal(f.db.prepare('SELECT count(*) n FROM gold_transactions').get().n, 15);
});

test('vigílias acumulam duração sem reduzir XP e sobrevivem à recriação do serviço', t => {
  const f = fixture(t);
  const start = f.now();
  f.buy(9);
  f.advance(HOUR);
  f.buy(10);
  const effect = f.service().activeEffect(JID, 'xp');
  assert.equal(effect.multiplier, 3);
  assert.equal(effect.expires_at, start + 8 * HOUR);
  f.advance(7 * HOUR + 1);
  assert.equal(f.service().activeEffect(JID, 'xp'), undefined);
});

test('compra de boost menor preserva efeito mais forte ativo sem cobrar ou registrar a mensagem', t => {
  const f = fixture(t);
  f.db.prepare('INSERT INTO user_effects VALUES (?,?,?,?,?,?)').run(CHAT, JID, 'xp', 4, f.now(), f.now() + HOUR);
  const before = f.api.getUser(JID).gold;
  assert.throws(() => f.buy(9, 'weaker'), /mais forte/);
  assert.equal(f.api.getUser(JID).gold, before);
  assert.equal(f.service().activeEffect(JID, 'xp').multiplier, 4);
  assert.equal(f.db.prepare("SELECT count(*) n FROM economy_operations WHERE event_id='weaker'").get().n, 0);
  f.advance(HOUR + 1);
  f.buy(9, 'weaker');
  assert.equal(f.service().activeEffect(JID, 'xp').multiplier, 3);
});

test('novos escudos usam a proteção existente e títulos podem ser reequipados após reinício', t => {
  const f = fixture(t);
  const start = f.now();
  f.buy(11); f.buy(12);
  assert.equal(f.service().activeEffect(JID, 'shield').expires_at, start + 13 * HOUR);
  f.buy(13); f.buy(14);
  assert.deepEqual(f.service().titles(JID).filter(title => title.equipped).map(title => title.title_id), ['explorador-noturno']);
  f.service().equip(JID, 'guardiao-floresta');
  assert.deepEqual(f.service().titles(JID).filter(title => title.equipped).map(title => title.title_id), ['guardiao-floresta']);
  const before = f.api.getUser(JID).gold;
  assert.throws(() => f.buy(14, 'title-duplicate'), /já possui/);
  assert.equal(f.api.getUser(JID).gold, before);
  assert.deepEqual(f.service().titles(JID).filter(title => title.equipped).map(title => title.title_id), ['guardiao-floresta']);
});

test('passes Premium ampliam o prazo e preservam concessões permanentes existentes', t => {
  const f = fixture(t);
  f.buy(7); f.buy(8);
  assert.equal(Date.parse(f.api.getUser(JID).premium_until), f.now() + 31 * DAY);
  f.api.setPremium(JID, 1, null);
  const before = f.api.getUser(JID).gold;
  assert.throws(() => f.buy(8, 'permanent'), /permanente/);
  assert.equal(f.api.getUser(JID).gold, before);
  assert.equal(f.api.getUser(JID).premium_until, null);
  assert.ok(isPremium(f.api.getUser(JID), f.now()));
});

test('serviço resolve preço e efeito pelo catálogo, sem aceitar oferta adulterada', t => {
  const f = fixture(t);
  f.service().buy(JID, { id: 16, price: 1, type: 'premium', duration: 100 * DAY }, 'forged-price');
  assert.equal(f.api.getUser(JID).gold, 92_000);
  assert.equal(f.api.getUser(JID).premium, 0);
  assert.equal(f.service().titles(JID)[0].title_id, 'lenda-eclipse');
  for (const id of [0, 99, true, '7', NaN, Infinity, 1.5]) assert.throws(() => f.service().buy(JID, { id, price: 1 }, 'invalid-' + id), /inválido/);
  assert.equal(f.api.getUser(JID).gold, 92_000);
});

test('limites de duração, saldo insuficiente e mensagens duplicadas revertem compras por inteiro', t => {
  const f = fixture(t);
  f.buy(11, 'same-message');
  const before = f.api.getUser(JID).gold;
  assert.throws(() => f.buy(12, 'same-message'), /processada/);
  assert.equal(f.api.getUser(JID).gold, before);
  f.db.prepare("UPDATE user_effects SET expires_at=? WHERE type='shield'").run(f.now() + 90 * DAY);
  assert.throws(() => f.buy(12, 'horizon'), /90 dias/);
  assert.equal(f.api.getUser(JID).gold, before);
  assert.equal(f.db.prepare("SELECT count(*) n FROM economy_operations WHERE event_id='horizon'").get().n, 0);
  f.api.setPremium(JID, 1, new Date(f.now() + 365 * DAY).toISOString());
  assert.throws(() => f.buy(7, 'premium-horizon'), /365 dias/);
  assert.equal(f.api.getUser(JID).gold, before);
  f.db.prepare('UPDATE users SET gold=10 WHERE jid=?').run(JID);
  assert.throws(() => f.buy(16, 'poor'), /Saldo insuficiente/);
  assert.equal(f.api.getUser(JID).gold, 10);
  assert.equal(f.service().titles(JID).length, 0);
});

test('falha tardia no histórico reverte pagamento, item e idempotência nas novas modalidades', t => {
  for (const id of [8, 12, 16]) {
    const f = fixture(t);
    f.api.logGoldTransaction = () => { throw Error('histórico indisponível'); };
    assert.throws(() => f.buy(id, 'failed-purchase'), /histórico indisponível/);
    assert.equal(f.api.getUser(JID).gold, 100_000);
    assert.equal(f.api.getUser(JID).premium, 0);
    assert.equal(f.service().titles(JID).length, 0);
    assert.equal(f.db.prepare('SELECT count(*) n FROM user_effects').get().n, 0);
    assert.equal(f.db.prepare('SELECT count(*) n FROM economy_operations').get().n, 0);
  }
});

test('novos efeitos e títulos continuam isolados entre chats', t => {
  const f = fixture(t);
  const other = createEconomy(f.api, { now: f.now, scope: () => '120600000004@g.us' });
  f.buy(9); f.buy(13);
  assert.equal(other.activeEffect(JID, 'xp'), undefined);
  assert.deepEqual(other.titles(JID), []);
  other.buy(JID, getShopItem(14), 'other-title');
  assert.deepEqual(other.titles(JID).map(item => item.title_id), ['explorador-noturno']);
  assert.deepEqual(f.service().titles(JID).map(item => item.title_id), ['guardiao-floresta']);
});

test('compras originais de cura e estratégia continuam funcionais', t => {
  const f = fixture(t);
  f.api.upsertStrategy(JID, 34, 33, 33);
  f.api.updateWolvesAlive(JID, 5);
  f.buy(2);
  assert.equal(f.api.getStrategy(JID).wolves_alive, 100);
  f.buy(3);
  const strategy = f.api.getStrategy(JID);
  assert.equal(strategy.attack + strategy.defense + strategy.counter, 100);
  assert.equal(f.api.getUser(JID).gold, 99_700);
});

test('paginação e categorias tornam todos os IDs compráveis encontráveis', () => {
  const all = [1, 2, 3, 4].flatMap(page => shopPage([String(page)]).items.map(item => item.id));
  assert.deepEqual(all, SHOP_ITEMS.map(item => item.id));
  assert.deepEqual(shopPage([]).items.map(item => item.id), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(shopPage(['títulos']).items.map(item => item.id), [6, 13, 14, 15, 16, 23]);
  assert.deepEqual(shopPage(['premium']).items.map(item => item.id), [1, 7, 8]);
  for (const args of [['0'], ['5'], ['xp', '2'], ['bogus'], ['1', '2'], ['xp', 'x']]) assert.throws(() => shopPage(args));
});

test('menu usa o prefixo da instalação e indica lojas RP e Alcateia sem remover os itens antigos', async () => {
  const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
  const file = path.join(__dirname, '../src/commands/gold.js'), loaded = new Module(file, module), native = Module.createRequire(file);
  const mocks = {
    '../utils/database': {}, '../utils/helpers': { formatNumber: String },
    '../ui/text': { card: (title, lines) => [title, ...lines].join('\n'), mono: String, command: String },
    '../config': { get: () => '#' },
  };
  loaded.filename = file; loaded.paths = Module._nodeModulePaths(path.dirname(file));
  loaded.require = name => Object.hasOwn(mocks, name) ? mocks[name] : native(name);
  loaded._compile(fs.readFileSync(file, 'utf8'), file);
  const sent = [], sock = { sendMessage: async (_, content) => sent.push(content.text) };
  await loaded.exports.loja(sock, { jid: CHAT, msg: {}, args: [] });
  for (const text of ['#comprar [ID]', '#loja 2', '#loja titulos', '#lojaalcateia', '#rploja equipamentos']) assert.ok(sent.at(-1).includes(text), text);
  assert.ok(sent.at(-1).includes('#atacar'));
  assert.ok(sent.at(-1).includes('#ataque'));
  assert.ok(!sent.at(-1).includes('!atacar'));
  for (const item of SHOP_ITEMS.slice(0, 6)) assert.ok(sent.at(-1).includes(item.name), item.name);
  await loaded.exports.loja(sock, { jid: CHAT, msg: {}, args: ['titulos'] });
  assert.ok(sent.at(-1).includes('Lenda do Eclipse'));
  await loaded.exports.loja(sock, { jid: CHAT, msg: {}, args: ['99'] });
  assert.ok(sent.at(-1).includes('Página inválida'));
});

test('resgate clássico respeita sobreviventes, formação, carteira e reenvio', t => {
  const f = fixture(t, 200);
  assert.throws(() => f.buy(17), /completa/);
  assert.equal(f.api.getUser(JID).gold, 200);
  f.api.upsertStrategy(JID, 48, 32, 20);
  f.api.updateWolvesAlive(JID, 22);
  f.buy(17); f.buy(18);
  assert.equal(f.api.getStrategy(JID).wolves_alive, 69);
  assert.equal(f.api.getStrategy(JID).attack, 48);
  assert.equal(f.api.getUser(JID).gold, 60);
  assert.throws(() => f.buy(17), /processada/);
  f.api.updateWolvesAlive(JID, 98);
  f.buy(17, 'resgate-final');
  assert.equal(f.api.getStrategy(JID).wolves_alive, 100);
});
}

// ── test/alcateia-war-plugin.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createPlugin } = require('../plugins/alcateia-rp');

const OWNER = '5543996375955@s.whatsapp.net';
const MEMBER = '5511777777777@s.whatsapp.net';
const BOT = '5511999999999@s.whatsapp.net';
const GROUP = '120363000000000000@g.us';
const OTHER_GROUP = '120363000000000009@g.us';
const MINUTE = 60_000, HOUR = 60 * MINUTE;
// Sexta-feira, 15/01/2027, 05:00 em Brasília: antes do primeiro ataque do dia (09h).
const NOW = Date.parse('2027-01-15T08:00:00Z');
const NEXT_MONDAY = Date.parse('2027-01-18T03:00:00Z');
let modulePromise;

function realModules() {
  if (!modulePromise) modulePromise = Promise.all([
    'store.js', 'game/service.js', 'game/commands.js', 'identity.js', 'messages.js', 'game/backup.js',
    'game/validation.js', 'game/rate-limit.js', 'game/players.js', 'game/war.js', 'game/war-messages.js',
  ].map(file => import(pathToFileURL(path.join(__dirname, '../addons/alcateia/src', file)).href)))
    .then(modules => Object.assign({}, ...modules));
  return modulePromise;
}

async function fixture(t, { prefix = '!', licensed = () => true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-war-plugin-'));
  const modules = await realModules();
  const sent = [], logs = [];
  const clock = { now: NOW };
  let sequence = 0, allowed = true;
  const config = { get: key => ({ BOT_OWNER: OWNER.split('@')[0], PREFIX: prefix, BOT_NAME: '🐺 Lobo' }[key]) };
  const registry = new Map();
  const upstream = { registry, register: def => registry.set(def.name, def), config,
    db: { getUser: () => undefined, getGroup: () => ({}), isBotAdmin: () => false },
    logger: { warn: (...args) => logs.push(args), error: (...args) => logs.push(args) } };
  const sock = {
    user: { id: BOT }, signalRepository: { lidMapping: { async getPNForLID() { return null; } } },
    async groupMetadata(id) { return { id, subject: 'Matilha', owner: OWNER, participants: [{ id: BOT, admin: 'admin' }, { id: OWNER, admin: 'admin' }, { id: MEMBER, admin: null }] }; },
    async sendMessage(chatId, content, options) { sent.push({ chatId, content, options }); return { key: { id: `reply-${sent.length}` } }; },
  };
  const plugin = createPlugin({ root, now: () => clock.now, random: () => 0.5, warInterval: 0,
    warAllowed: () => allowed, licensed, loadModules: async () => modules, loadUpstream: () => upstream });
  t.after(async () => { await plugin.onUnload(); await plugin.drain(); fs.rmSync(root, { recursive: true, force: true }); });
  // Cada comando chega 2 s depois do anterior, como mensagens reais.
  async function say(sender, text, { chat = GROUP, wait = 2000 } = {}) {
    clock.now += wait;
    const [command, ...args] = text.split(/\s+/);
    const before = sent.length;
    await plugin.commands[command](sock, { jid: chat, sender, pushName: sender === OWNER ? 'Dono' : 'Luna', isGroup: true, PREFIX: prefix, command, args,
      body: prefix + text, msg: { key: { remoteJid: chat, participant: sender, id: `msg-${++sequence}`, fromMe: false }, pushName: sender === OWNER ? 'Dono' : 'Luna', message: { conversation: prefix + text } } });
    return sent.slice(before).map(entry => entry.content.text).join('\n');
  }
  const database = () => JSON.parse(fs.readFileSync(path.join(root, 'storage/alcateia/database.json'), 'utf8'));
  const player = (jid, chat = GROUP) => database().games[chat].players[jid];
  return { plugin, sock, sent, logs, clock, say, database, player, block: value => { allowed = !value; } };
}

// Luna entra no jogo, recebe WoK do dono, funda a alcateia e conquista o Vale da Lua.
async function conquer(f) {
  await f.say(MEMBER, 'alcateia perfil');
  await f.say(OWNER, 'admin addmoedas 5511777777777 1000');
  assert.match(await f.say(MEMBER, 'clan criar Lua'), /Lua/);
  let reply = '';
  for (let attack = 0; attack < 4; attack++) reply = await f.say(MEMBER, 'guerra atacar 1', { wait: 21 * MINUTE });
  assert.match(reply, /TERRITÓRIO CONQUISTADO/);
  assert.equal(f.database().games[GROUP].war.territories.vale.owner, 'lua');
}

test('!guerra é um comando do plugin e aparece no catálogo da alcateia', async t => {
  const f = await fixture(t);
  await f.plugin.onLoad(f.sock);
  assert.equal(typeof f.plugin.commands.guerra, 'function');
  const { ADDON, buildCatalog } = require('../src/menus/catalog');
  assert.equal(ADDON.guerra[0], 'alcateia');
  const entry = buildCatalog([], f.plugin.commands).find(command => command.name === 'guerra');
  assert.equal(entry.category, 'alcateia'); assert.ok(entry.details.includes('atacar N')); assert.ok(entry.details.includes('placar'));
  const map = await f.say(MEMBER, 'guerra');
  assert.match(map, /GUERRA DE ALCATEIAS/); assert.match(map, /Clã Sanguis Noctis/); assert.doesNotMatch(map, /Alcateia Sombria/);
  // Narrativa: Vladren Noctis lidera o clã do bot. Só texto: nenhum número das regras mudou.
  const rules = (await f.say(MEMBER, 'guerra regras')).replace(/[*`_]/g, '');
  assert.match(rules, /O Clã Sanguis Noctis, liderado por Vladren Noctis, o Soberano da Noite Eterna, é controlado pelo bot e ataca todos os dias às 9h, 12h, 15h, 18h, 21h\./);
  assert.match(rules, /O Clã Sanguis Noctis se alimenta da floresta doente: .* em 85 ou mais ele ataca 15% mais fraco; abaixo de 70, 10% mais forte; abaixo de 50, 25% mais forte\./);
  assert.doesNotMatch(rules, /Alcateia Sombria|ela ataca|A Clã/);
});

test('sem licença ativa a guerra não avança nem avisa; com a licença de volta, o ataque sai uma vez', async t => {
  let licensed = false;
  const f = await fixture(t, { licensed: () => licensed });
  await f.plugin.onLoad(f.sock);
  await conquer(f);
  f.sent.length = 0;
  f.clock.now = Date.parse('2027-01-15T12:01:00Z'); // 09:01 em Brasília
  assert.equal(await f.plugin.warTick(), 0, 'sem licença nada é enviado');
  assert.equal(f.sent.length, 0);
  licensed = true;
  assert.equal(await f.plugin.warTick(), 1);
  assert.equal(f.sent.length, 1);
});

test('o relógio faz o Clã Sanguis Noctis atacar e avisa o grupo uma vez por ataque', async t => {
  const f = await fixture(t, { prefix: '/' });
  assert.equal(await f.plugin.warTick(), 0, 'sem conexão nada é enviado');
  await f.plugin.onLoad(f.sock);
  await conquer(f);
  f.sent.length = 0;
  assert.equal(await f.plugin.warTick(), 0, 'antes das 09h não há ataque');
  f.clock.now = Date.parse('2027-01-15T12:01:00Z'); // 09:01 em Brasília
  assert.equal(await f.plugin.warTick(), 1);
  assert.equal(f.sent.length, 1);
  const notice = f.sent[0];
  assert.equal(notice.chatId, GROUP); assert.equal(notice.options, undefined, 'aviso espontâneo não responde a ninguém');
  const text = notice.content.text.replace(/[*`_]/g, '');
  assert.match(text, /AVISO DE GUERRA/); assert.match(text, /O Clã Sanguis Noctis atacou 🌕 Vale da Lua \(Lua\): defesa 35 → 26\./);
  assert.match(text, /\/guerra defender N/, 'usa o prefixo configurado');
  assert.equal(f.database().games[GROUP].war.territories.vale.defense, 26);
  assert.equal(await f.plugin.warTick(), 0, 'o mesmo ataque não é anunciado de novo');
  assert.equal(f.sent.length, 1);
  assert.deepEqual(f.logs, []);
});

test('grupo pausado não recebe aviso; ao liberar, o ataque pendente acontece', async t => {
  const f = await fixture(t);
  await f.plugin.onLoad(f.sock);
  await conquer(f);
  f.sent.length = 0;
  f.block(true);
  f.clock.now = Date.parse('2027-01-15T12:01:00Z');
  assert.equal(await f.plugin.warTick(), 0);
  assert.equal(f.sent.length, 0);
  assert.equal(f.database().games[GROUP].war.territories.vale.defense, 35, 'com o bot pausado a guerra não anda');
  f.block(false);
  assert.equal(await f.plugin.warTick(), 1);
  assert.equal(f.database().games[GROUP].war.territories.vale.defense, 26);
  // Avisos desligados pelo admin: a guerra continua, sem mensagem.
  assert.match(await f.say(OWNER, 'guerra avisos off'), /Avisos desligados/);
  f.sent.length = 0;
  f.clock.now = Date.parse('2027-01-15T15:01:00Z');
  assert.equal(await f.plugin.warTick(), 0);
  assert.equal(f.sent.length, 0);
  assert.equal(f.database().games[GROUP].war.territories.vale.defense, 17);
  assert.match(await f.say(MEMBER, 'guerra avisos on'), /Somente administradores/);
});

test('na virada da semana o relógio paga o prêmio e anuncia o resultado', async t => {
  const f = await fixture(t);
  await f.plugin.onLoad(f.sock);
  await conquer(f);
  const before = f.player(MEMBER).coins;
  f.sent.length = 0;
  f.clock.now = NEXT_MONDAY + 5 * MINUTE;
  assert.equal(await f.plugin.warTick(), 1);
  const text = f.sent.map(entry => entry.content.text).join('\n').replace(/[*`_]/g, '');
  assert.match(text, /A semana de guerra terminou/); assert.match(text, /🥇 Lua/); assert.match(text, /300 WoK coin para 1 membro/);
  assert.equal(f.player(MEMBER).coins, before + 300);
  const war = f.database().games[GROUP].war;
  assert.deepEqual(war.scores, {}); assert.equal(war.territories.vale.owner, null); assert.equal(war.history.length, 1);
  assert.equal(await f.plugin.warTick(), 0);
  assert.equal(f.player(MEMBER).coins, before + 300, 'o prêmio é pago uma única vez');
});

test('o relógio ignora grupos que nunca abriram a guerra e para ao descarregar o plugin', async t => {
  const f = await fixture(t);
  await f.plugin.onLoad(f.sock);
  await f.say(MEMBER, 'alcateia perfil', { chat: OTHER_GROUP });
  f.clock.now += 3 * 24 * HOUR;
  f.sent.length = 0;
  assert.equal(await f.plugin.warTick(), 0);
  assert.equal(f.database().games[OTHER_GROUP].war, undefined, 'nenhum estado de guerra é criado por conta própria');
  await conquer(f);
  await f.plugin.onUnload();
  f.sent.length = 0;
  f.clock.now = Date.parse('2027-01-25T12:01:00Z');
  assert.equal(await f.plugin.warTick(), 0);
  assert.equal(f.sent.length, 0);
});

// Em produção o jogo roda sobre a carteira unificada em SQLite. Este teste usa
// o banco, as migrações e o armazenamento unificado de verdade.
test('com a carteira unificada, a guerra debita o clã e paga o prêmio no saldo WoK real', async t => {
  const Database = require('better-sqlite3');
  const { runMigrations } = require('../src/config/migrations');
  const { createScopedDatabase } = require('../src/isolation/sqlite');
  const context = require('../src/isolation/context');
  const { attachUniversalStore, balance } = require('../src/services/universal-currency');
  const modules = await realModules();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-war-universal-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const raw = new Database(path.join(root, 'db.sqlite')); raw.pragma('foreign_keys=ON'); t.after(() => raw.close());
  runMigrations(raw);
  const db = createScopedDatabase(raw), api = { db, getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid) };
  const CHAT = '123@g.us', OTHER = '456@g.us';
  context.run(CHAT, () => db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(MEMBER, 'Luna', 1000));
  const file = path.join(root, 'game.json');
  fs.writeFileSync(file, JSON.stringify({ version: 1, groups: {}, game: modules.defaultGame() }));
  const store = attachUniversalStore(new modules.Store(file), api);
  let now = NOW;
  const service = new modules.GameService({ store: store.scoped(CHAT), now: () => now, rng: () => 0.5 });
  const run = (text, wait = 2000) => {
    now += wait;
    const [command, ...args] = text.split(/\s+/);
    return service.execute({ command, args, argText: args.join(' '), actor: { jid: MEMBER, name: 'Luna' }, chatId: CHAT, now });
  };

  assert.equal((await run('clan criar Lua')).type, 'clan');
  assert.equal(balance(raw, CHAT, MEMBER), 700, 'criar a alcateia custa 300 WoK da carteira real');
  let last;
  for (let attack = 0; attack < 4; attack++) last = await run('guerra atacar 1', 21 * MINUTE);
  assert.equal(last.captured, true);
  assert.equal(balance(raw, CHAT, MEMBER), 700, 'atacar não custa WoK');
  // É assim que o relógio do plugin encontra os grupos em guerra.
  const snapshot = store.snapshot().games;
  assert.equal(snapshot[CHAT].war.territories.vale.owner, 'lua');
  assert.equal(snapshot[OTHER], undefined);

  now = NEXT_MONDAY + 5 * MINUTE;
  const events = await store.scoped(CHAT).transactionGame(draft => { modules.advanceWar(draft, now, () => 0.5); return modules.drainWarOutbox(draft); });
  assert.deepEqual(events.map(event => event.type), ['week-result']);
  assert.equal(events[0].summary.podium[0].prize, 300);
  assert.equal(balance(raw, CHAT, MEMBER), 1000, 'o prêmio de 300 WoK entra na carteira unificada');
  assert.equal(context.run(CHAT, () => api.getUser(MEMBER).gold), 1000, 'e aparece no saldo usado pelo resto do bot');
  // O mesmo jogador em outro grupo não recebe nada.
  assert.equal(balance(raw, OTHER, MEMBER), undefined);
  await store.scoped(CHAT).transactionGame(draft => { modules.advanceWar(draft, now + HOUR, () => 0.5); });
  assert.equal(balance(raw, CHAT, MEMBER), 1000, 'sem pagamento em dobro');

  // 🏰 A toca do clã conta os lobos da linhagem que estão na toca do membro (adulto com marca rara e filhote).
  const plant = (name, born, mark) => raw.prepare(`INSERT INTO lineage_wolves(chat_jid,owner_jid,name,genome,mark,generation,parent_a,parent_b,born_at,fed_at,played_at,bond,bred_at,status,active)
    VALUES(?,?,?,?,?,1,NULL,NULL,?,?,?,80,NULL,'toca',0)`).run(CHAT, MEMBER, name, JSON.stringify({}), mark, born, born, born);
  plant('Brisa', Date.now() - 10 * 24 * HOUR, 'estrela'); plant('Pingo', Date.now(), null);
  const den = await run('guerra toca');
  assert.equal(den.type, 'den'); assert.deepEqual(den.guardians, { pups: 1, adults: 1, elders: 0, marks: 1, bonded: 2 });
  const saved = raw.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(CHAT).state;
  assert.ok(!saved.includes('universalLineage'), 'o leitor da linhagem nunca é salvo');
  assert.equal(raw.prepare('SELECT COUNT(*) n FROM lineage_wolves WHERE chat_jid=?').get(CHAT).n, 2, 'a linhagem não é alterada');
});
}
