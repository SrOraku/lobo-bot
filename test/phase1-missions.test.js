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
