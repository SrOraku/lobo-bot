'use strict';
// Junção de arquivos de teste pequenos (conexão com o WhatsApp: recuperação, ciclo de vida, diagnóstico e ping legado).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/connection-recovery-timeout.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createLifecycle } = require('../src/connection/lifecycle');
const nextTick = () => new Promise(resolve => setImmediate(resolve));

for (const stage of ['credentials', 'socket', 'plugins']) test(`stalled ${stage} cannot leave reconnection pending forever`, async () => {
  const errors = [], fatal = [], disconnected = [];
  let reconnects = 0;
  const never = () => new Promise(() => {});
  let finish;
  const stopped = new Promise(resolve => { finish = resolve; });
  const lifecycle = createLifecycle({ operationTimeoutMs: 15, initializationTimeoutMs: 15,
    reconnect: () => { reconnects++; }, wait: async () => {},
    onDisconnect: state => disconnected.push(state),
    onError: error => errors.push(error.code), onFatal: code => { fatal.push(code); finish(); },
  });
  const socket = { ev: new EventEmitter(), end: stage === 'socket' ? never : async () => {} };
  const session = lifecycle.attach(socket, { saveCreds: stage === 'credentials' ? never : async () => {}, beforeReconnect: stage === 'plugins' ? never : async () => {} });
  socket.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: '428' } } } });
  assert.deepEqual(disconnected, [{ code: 428 }], 'Disconnect must be reported before waiting for plugins or disk');
  await stopped;
  assert.equal(session.isActive(), false); assert.equal(reconnects, 0);
  assert.deepEqual(fatal, ['RECONNECT_FAILED']);
  assert.ok(errors.includes({ credentials: 'SAVE_CREDS_TIMEOUT', socket: 'SOCKET_CLOSE_TIMEOUT', plugins: 'PLUGIN_INITIALIZATION_TIMEOUT' }[stage]));
});

test('normal reconnection still works when the old socket was already closed and its end throws', async () => {
  let reconnects = 0;
  const life = createLifecycle({ reconnect: async () => { reconnects++; }, wait: async () => {}, onDisconnect: () => { throw Error('console offline'); } });
  const socket = { ev: new EventEmitter(), end: () => { throw Error('already closed'); } };
  life.attach(socket, { saveCreds: async () => {} });
  socket.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { statusCode: '428' } } });
  await nextTick(); await nextTick();
  assert.equal(reconnects, 1);
});
}

// ── test/connection-lifecycle.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { hasSavedSession, resetIncompletePairing, credentialWriter, createLifecycle } = require('../src/connection/lifecycle');
const tick = () => new Promise(resolve => setImmediate(resolve));
function socket() { const ev = new EventEmitter(); return { ev, ends: 0, end() { this.ends++; ev.emit('connection.update', { connection: 'close' }); } }; }
function closed(sock, code = 515) { sock.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: code } } } }); }
test('saved account without legacy registered flag suppresses re-pairing; provisional me alone does not', () => {
  assert.equal(hasSavedSession({ registered: true }), true);
  assert.equal(hasSavedSession({ me: { id: '5511999999999@s.whatsapp.net' }, account: { details: 'signed-account-fixture' } }), true);
  assert.equal(hasSavedSession({ me: { id: '5511999999999@s.whatsapp.net', name: '~' } }), false);
  assert.equal(hasSavedSession({}), false); assert.equal(hasSavedSession(null), false);
});
test('only incomplete provisional identity is reset; signed accounts and identity keys are preserved', () => {
  const keys = { public: Buffer.from('fixture-key') };
  const incomplete = { me: { id: '5511999999999@s.whatsapp.net', name: '~' }, pairingCode: 'old-code', signedIdentityKey: keys };
  assert.equal(resetIncompletePairing(incomplete), true); assert.equal(incomplete.me, undefined); assert.equal(incomplete.pairingCode, undefined);
  assert.equal(incomplete.signedIdentityKey, keys);
  const complete = { me: { id: '5511999999999@s.whatsapp.net' }, account: { details: 'signed fixture' }, signedIdentityKey: keys };
  assert.equal(resetIncompletePairing(complete), false); assert.ok(complete.me); assert.ok(complete.account);
});
test('credential writes are serialized and flush waits for the latest save', async () => {
  let release, active = 0, max = 0, saves = 0;
  const gate = new Promise(resolve => { release = resolve; });
  const writer = credentialWriter(async () => { max = Math.max(max, ++active); if (++saves === 1) await gate; active--; });
  writer.write(); writer.write(); const flushed = writer.flush(); await tick(); assert.equal(saves, 1);
  release(); await flushed; assert.equal(saves, 3); assert.equal(max, 1);
});
test('credential failure blocks reconnect instead of silently discarding the session', async () => {
  const errors = [], fatal = []; let reconnected = 0;
  const life = createLifecycle({ reconnect: () => { reconnected++; }, wait: async () => {}, onError: (e, code) => errors.push(code), onFatal: code => fatal.push(code) });
  const sock = socket(); life.attach(sock, { saveCreds: async () => { throw Error('disk failed'); } }); closed(sock);
  await tick(); await tick(); assert.equal(reconnected, 0); assert.ok(errors.includes('SAVE_CREDS_FAILED')); assert.deepEqual(fatal, ['RECONNECT_FAILED']);
});
test('pair-success credentials arriving during pairing are saved before restart 515', async () => {
  let release, saved, restarts = 0; const gate = new Promise(resolve => { release = resolve; });
  const creds = {}, states = [];
  const life = createLifecycle({ wait: async () => {}, onState: state => states.push(state), reconnect: () => { restarts++; assert.equal(hasSavedSession(saved), true); } });
  const sock = socket(); life.attach(sock, { saveCreds: async () => { await gate; saved = structuredClone(creds); } });
  Object.assign(creds, { me: { id: '5511999999999@s.whatsapp.net' }, account: { details: 'signed fixture' } });
  sock.ev.emit('creds.update', creds); closed(sock); await tick(); assert.equal(restarts, 0);
  release(); await tick(); await tick(); assert.equal(restarts, 1); assert.equal(states[0].code, 515);
});
test('duplicate close events schedule only one reconnect and detach old application handlers', async () => {
  let restarts = 0; const life = createLifecycle({ reconnect: () => { restarts++; }, wait: async () => {} });
  const sock = socket(), session = life.attach(sock, { saveCreds: async () => {} });
  session.listen('messages.upsert', () => assert.fail('old handler'));
  closed(sock); closed(sock); await tick(); await tick();
  assert.equal(restarts, 1); assert.equal(sock.ev.listenerCount('messages.upsert'), 0); assert.equal(sock.ends, 1);
});
test('open runs readiness once only after credentials are safely saved', async () => {
  const events = [], life = createLifecycle({ reconnect: async () => {} }), sock = socket();
  life.attach(sock, { saveCreds: async () => events.push('saved'), onOpen: async () => events.push('ready') });
  assert.deepEqual(events, []); sock.ev.emit('connection.update', { connection: 'open' }); sock.ev.emit('connection.update', { connection: 'open' });
  await tick(); assert.deepEqual(events, ['saved', 'ready']);
});
test('logout never reconnects or deletes credentials', async () => {
  let saves = 0; const fatal = [], life = createLifecycle({ reconnect: () => assert.fail('logout reconnect'), onFatal: code => fatal.push(code) });
  const sock = socket(); life.attach(sock, { saveCreds: async () => { saves++; } }); closed(sock, 401); await tick();
  assert.equal(saves, 1); assert.deepEqual(fatal, ['LOGGED_OUT']);
});
test('MAX_RECONNECT=0 and repeated failures honor the configured limit', async () => {
  const fatal = [], notices = []; let life, restarts = 0;
  life = createLifecycle({ maxReconnect: 2, wait: async () => {}, onFatal: code => fatal.push(code), onState: s => notices.push(s), reconnect: async () => {
    restarts++; const next = socket(); life.attach(next, { saveCreds: async () => {} }); closed(next, 500);
  } });
  const first = socket(); life.attach(first, { saveCreds: async () => {} }); closed(first, 500);
  for (let i = 0; i < 8; i++) await tick();
  assert.equal(restarts, 2); assert.deepEqual(notices.map(n => n.delay), [3000, 6000]); assert.deepEqual(fatal, ['RECONNECT_LIMIT']);
  const off = createLifecycle({ maxReconnect: 0, reconnect: () => assert.fail('reconnect disabled'), onFatal: code => fatal.push(code) });
  const s = socket(); off.attach(s, { saveCreds: async () => {} }); closed(s); await tick(); assert.equal(fatal.length, 2);
});
test('shutdown during reconnect delay prevents a new socket and preserves the pending save', async () => {
  let resume, saves = 0; const gate = new Promise(resolve => { resume = resolve; });
  const life = createLifecycle({ reconnect: () => assert.fail('reconnect after shutdown'), wait: () => gate });
  const sock = socket(); life.attach(sock, { saveCreds: async () => { saves++; } }); closed(sock); await tick();
  await life.stop(); resume(); await tick(); assert.ok(saves >= 1); assert.equal(sock.ev.listenerCount('connection.update'), 0);
});
test('reconnect waits for previous plugin initialization to finish before loading the next socket', async () => {
  let finish, restarts = 0; const barrier = new Promise(resolve => { finish = resolve; });
  const life = createLifecycle({ wait: async () => {}, reconnect: () => { restarts++; } });
  const sock = socket(); life.attach(sock, { saveCreds: async () => {}, beforeReconnect: () => barrier });
  closed(sock); await tick(); assert.equal(restarts, 0);
  finish(); await tick(); await tick(); assert.equal(restarts, 1);
});
}

// ── test/whatsapp-diagnostics.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createActivityLogger } = require('../src/utils/activity-logger');
const { libraryDiagnostic, statusCode } = require('../src/connection/diagnostics');

test('message decryption errors are distinct from transport failure without leaking message/session data', () => {
  const lines = [], errors = [];
  const app = createActivityLogger({ file: { write: line => lines.push(line) }, stderr: { write: line => errors.push(line) } });
  app.baileysLogger().error({
    err: { message: 'Bad MAC PRIVATE-FIXTURE', stack: 'PRIVATE-FIXTURE', session: { key: 'PRIVATE-FIXTURE' } },
    sender: '5511999999999@s.whatsapp.net', key: { id: 'private-message' }, plaintext: 'PRIVATE-FIXTURE',
  }, 'failed to decrypt message');
  const record = JSON.parse(lines[0]);
  assert.equal(record.code, 'WHATSAPP_DECRYPT_FAILED');
  assert.equal(record.reason, 'BAD_MAC');
  assert.match(errors.join(''), /descriptografar/);
  assert.ok(!JSON.stringify([lines, errors]).includes('PRIVATE-FIXTURE'));
  assert.ok(!JSON.stringify([lines, errors]).includes('5511999999999'));
  assert.ok(!JSON.stringify([lines, errors]).includes('private-message'));
});

test('diagnostics distinguish synchronization, acknowledgments, connection conflicts and unknown library failures', () => {
  for (const [msg, code] of [
    ['Failed to create own LID session', 'WHATSAPP_KEY_SYNC_FAILED'],
    ['failed to ack receipt', 'WHATSAPP_ACK_FAILED'],
    ['failed to sync state', 'WHATSAPP_SYNC_FAILED'],
    ['unexpected error in messages', 'WHATSAPP_LIBRARY_ERROR'],
  ]) assert.equal(libraryDiagnostic({ msg }).code, code);
  assert.equal(libraryDiagnostic({ fullErrorNode: { attrs: { code: '515' } } }), null);
  const conflict = libraryDiagnostic({ msg: 'stream errored out', reasonNode: { tag: 'conflict', attrs: { type: 'replaced' } } });
  assert.equal(conflict.code, 'WHATSAPP_CONNECTION_REPLACED'); assert.equal(conflict.status, 440);
  assert.equal(libraryDiagnostic({ err: { output: { statusCode: 401 } } }).code, 'WHATSAPP_LOGGED_OUT');
  assert.equal(statusCode({ statusCode: '428' }), 428);
});

test('network diagnostics expose only allowlisted error identifiers and retain HTTP status on the console', () => {
  const output = [], lines = [];
  const app = createActivityLogger({ stderr: { write: text => output.push(text) }, file: { write: text => lines.push(text) } });
  app.baileysLogger().error({ err: { code: 'ETIMEDOUT', output: { statusCode: 408 }, message: 'secret-url?apikey=PRIVATE' } }, 'error in sending keep alive');
  const record = JSON.parse(lines[0]);
  assert.equal(record.network, 'ETIMEDOUT'); assert.equal(record.status, 408);
  assert.match(output.join(''), /408/); assert.match(output.join(''), /WHATSAPP_TRANSPORT/);
  assert.ok(!JSON.stringify([lines, output]).includes('PRIVATE'));
  const unknown = libraryDiagnostic({ err: { code: 'PRIVATE', message: 'PRIVATE' }, msg: 'PRIVATE' });
  assert.ok(!JSON.stringify(unknown).includes('PRIVATE'));
});

test('erro desconhecido da biblioteca: o log privado guarda qual foi, o console não muda e nada pessoal vaza', () => {
  const lines = [], errors = [];
  const app = createActivityLogger({ file: { write: line => lines.push(line) }, stderr: { write: line => errors.push(line) } });
  const failure = new TypeError('Cannot read properties of undefined (reading 5511999999999)');
  app.baileysLogger().error({ err: failure, jid: '5511999999999@s.whatsapp.net', text: 'PRIVATE-FIXTURE' }, 'error in handling message');
  const record = JSON.parse(lines[0]);
  assert.equal(record.code, 'WHATSAPP_LIBRARY_ERROR');
  assert.equal(record.source, 'error in handling message');
  assert.equal(record.errorName, 'TypeError');
  assert.doesNotMatch(errors.join(''), /error in handling message/, 'o console continua só com a frase e o código');
  assert.match(errors.join(''), /WHATSAPP_LIBRARY_ERROR/);
  for (const secret of ['5511999999999', 'PRIVATE-FIXTURE', 'Cannot read']) assert.ok(!JSON.stringify([lines, errors]).includes(secret), secret);
});

test('só frases fixas da biblioteca entram no log; qualquer outro texto é descartado', () => {
  const { libraryMessage } = require('../src/connection/diagnostics');
  assert.equal(libraryMessage('failed to ack receipt'), 'failed to ack receipt');
  assert.equal(libraryMessage('  Error In Handling Message '), 'error in handling message');
  for (const text of ['PRIVATE', 'retry 5511999999999 failed', 'falhou para 5511999999999@s.whatsapp.net', '{"key":"abc"}', undefined]) assert.equal(libraryMessage(text), undefined, String(text));
});

test('a lista de frases acompanha o Baileys instalado (avisa quando uma versão nova traz frases novas)', () => {
  const fs = require('node:fs'), path = require('node:path');
  const { LIBRARY_MESSAGES } = require('../src/connection/diagnostics');
  const lib = path.join(path.dirname(require.resolve('@whiskeysockets/baileys/package.json')), 'lib');
  const found = new Set();
  const visit = dir => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) visit(file);
    else if (entry.name.endsWith('.js')) for (const match of fs.readFileSync(file, 'utf8').matchAll(/logger\.error\(([^;]{0,240}?)['`]([^'`$]{4,90})['`]\s*\)/g)) found.add(match[2]);
  } };
  visit(lib);
  assert.ok(found.size >= 20, `frases encontradas: ${found.size}`);
  const missing = [...found].filter(text => !LIBRARY_MESSAGES.has(text.toLowerCase()));
  assert.deepEqual(missing, [], 'acrescente as frases novas em LIBRARY_MESSAGES (src/connection/diagnostics.js)');
});

test('falhas de notificação do WhatsApp contam como sincronização, não como erro desconhecido', () => {
  for (const msg of ['failed to handle devices notification', 'failed to parse mex newsletter notification', 'failed to parse mex notification JSON']) {
    assert.equal(libraryDiagnostic({ msg }).code, 'WHATSAPP_SYNC_FAILED', msg);
  }
  assert.equal(libraryDiagnostic({ msg: 'failed to ack notification' }).code, 'WHATSAPP_ACK_FAILED', 'confirmação continua confirmação');
});
}

// ── test/legacy-ping.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createPing } = require('../src/commands/ping');
const { IDENTITY } = require('../src/menus/render');
const { plain, width, BOTTOM } = require('../src/ui/text');

test('ping mostra métricas dinâmicas e identidade em uma mensagem', async () => {
  const sent = [];
  let clock = 10;
  const handler = createPing({
    prefix: () => '?', catalog: () => [{ name: 'a' }, { name: 'b' }],
    online: () => 319, now: () => { const n = clock; clock += 0.4; return n; },
  });
  const ctx = { jid: 'test@g.us', msg: { key: { id: 'ping' } } };
  await handler({ sendMessage: async (...args) => sent.push(args) }, ctx);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], ctx.jid);
  assert.equal(sent[0][2].quoted, ctx.msg);
  const text = sent[0][1].text;
  for (const value of Object.values(IDENTITY)) assert.ok(text.includes(value));
  for (const value of ['🌹 Prefixo: ?', `⭐ Versão: ${require('../package.json').version}`,
    '⏱️ Uptime: 0h 5m 19s', '🏓 Ping interno: 0.4 ms', '💚 Status: online',
    '📜 Comandos: 2 (sem aliases)']) assert.ok(plain(text).includes(value), value);
  assert.ok(text.startsWith('╭') && text.includes(BOTTOM));
  assert.ok(text.split('\n').filter(line => /^[╭╰├]/u.test(line)).every(line => width(line) <= 26));
  for (const value of ['`0.4 ms`', '`0h 5m 19s`', '`2`']) assert.ok(text.includes(value), value);
});
}

// ── test/background-worker.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const sharp = require('sharp');
const { runBackground, modelAssets, resolveModel, preferredModel, resultLine } = require('../src/media/remove-background-worker');
const { BACKGROUND_ERROR_CODES, classifyBackgroundError } = require('../src/media/background-errors');
const { workerResult } = require('../src/media/background');

// Os dois modelos apontam para o mesmo chunk, então danificá-lo invalida ambos;
// `models` permite montar instalações com apenas um modelo completo.
function fixture(t, { models = ['medium', 'small'] } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-background-worker-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const assets = path.join(directory, 'installed package #1', 'dist');
  fs.mkdirSync(assets, { recursive: true });
  const hash = 'a'.repeat(64);
  const resources = {};
  for (const model of models) resources['/models/' + model] = { chunks: [{ hash, offsets: [0, 3] }], size: 3 };
  fs.writeFileSync(path.join(assets, 'resources.json'), JSON.stringify(resources));
  fs.writeFileSync(path.join(assets, hash), 'abc');
  const input = path.join(directory, 'input.png'), output = path.join(directory, 'output.png');
  fs.writeFileSync(input, 'input fixture');
  return { directory, assets, resources, hash, input, output, env: {}, resolveModule: () => path.join(assets, 'index.cjs') };
}

// Recorte simulado: quadrado opaco de 20×20 no centro de 40×40 transparente.
async function cutoutPNG() {
  return sharp({ create: { width: 40, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: { create: { width: 20, height: 20, channels: 4, background: { r: 200, g: 40, b: 40, alpha: 1 } } }, left: 10, top: 10 }])
    .png().toBuffer();
}

test('model resources resolve beside installed package with encoded paths instead of cwd', t => {
  const f = fixture(t);
  assert.equal(modelAssets(f.resolveModule), pathToFileURL(f.assets + path.sep).href);
  assert.equal(modelAssets(f.resolveModule, 'small'), pathToFileURL(f.assets + path.sep).href);
  assert.notEqual(f.assets, process.cwd());
  assert.ok(modelAssets(f.resolveModule).includes('%23'));
});

test('worker prefers the medium model, honours SFUNDO_MODEL and falls back when files are missing', t => {
  assert.equal(preferredModel({}), 'medium');
  assert.equal(preferredModel({ SFUNDO_MODEL: 'small' }), 'small');
  assert.equal(preferredModel({ SFUNDO_MODEL: ' SMALL ' }), 'small');
  assert.equal(preferredModel({ SFUNDO_MODEL: 'large' }), 'medium');
  assert.equal(preferredModel({ SFUNDO_MODEL: '../outside' }), 'medium');
  const both = fixture(t);
  assert.equal(resolveModel(both.resolveModule, {}).model, 'medium');
  assert.equal(resolveModel(both.resolveModule, { SFUNDO_MODEL: 'small' }).model, 'small');
  assert.equal(resolveModel(both.resolveModule, { SFUNDO_MODEL: 'invalido' }).model, 'medium');
  const onlySmall = fixture(t, { models: ['small'] });
  assert.equal(resolveModel(onlySmall.resolveModule, {}).model, 'small');
  const onlyMedium = fixture(t, { models: ['medium'] });
  assert.equal(resolveModel(onlyMedium.resolveModule, { SFUNDO_MODEL: 'small' }).model, 'medium');
});

test('worker falls back to small when a medium chunk is incomplete', async t => {
  const f = fixture(t);
  const mediumHash = 'b'.repeat(64);
  f.resources['/models/medium'].chunks = [{ hash: mediumHash, offsets: [0, 10] }];
  fs.writeFileSync(path.join(f.assets, 'resources.json'), JSON.stringify(f.resources));
  fs.writeFileSync(path.join(f.assets, mediumHash), 'short');
  const png = await cutoutPNG();
  const result = await runBackground({ ...f, load: () => ({ removeBackground: async (_, config) => { assert.equal(config.model, 'small'); return new Blob([png]); } }) });
  assert.equal(result.model, 'small');
});

test('worker passes absolute local assets, medium model and PNG output, refines it and reports inference stages', async t => {
  const f = fixture(t), stages = [], png = await cutoutPNG();
  const result = await runBackground({ ...f, onStage: stage => stages.push(stage), load: () => ({
    removeBackground: async (image, config) => {
      assert.equal(await image.text(), 'input fixture');
      assert.equal(config.publicPath, pathToFileURL(f.assets + path.sep).href);
      assert.equal(config.model, 'medium');
      assert.equal(config.debug, false);
      assert.deepEqual(config.output, { format: 'image/png' });
      config.progress('fetch:/models/medium', 3, 3);
      config.progress('compute:inference', 0, 1);
      config.progress('compute:inference', 1, 1);
      return new Blob([png]);
    },
  }) });
  const written = await sharp(fs.readFileSync(f.output)).metadata();
  assert.equal(written.format, 'png'); assert.equal(written.hasAlpha, true);
  assert.equal(written.width, 40); assert.equal(written.height, 40);
  assert.deepEqual(stages, ['DEPENDENCIES', 'INPUT', 'ASSETS', 'MODEL', 'INFERENCE', 'OUTPUT']);
  assert.equal(result.model, 'medium');
  assert.deepEqual(result.bbox, { left: 10, top: 10, width: 20, height: 20 });
  assert.equal(result.width, 40); assert.equal(result.height, 40);
  assert.ok(Math.abs(result.coverage - 0.25) < 0.01);
});

test('worker result line carries only numbers and the model name, never paths', async t => {
  const f = fixture(t), png = await cutoutPNG();
  const result = await runBackground({ ...f, load: () => ({ removeBackground: async () => new Blob([png]) }) });
  const line = resultLine({ ...result, input: f.input, output: f.output, error: '/private/path' });
  assert.match(line, /^BACKGROUND_RESULT:\{[^\n]*\}$/);
  assert.ok(!line.includes(f.directory)); assert.ok(!line.includes('/private'));
  const parsed = JSON.parse(line.slice('BACKGROUND_RESULT:'.length));
  assert.deepEqual(Object.keys(parsed).sort(), ['bbox', 'coverage', 'height', 'model', 'width']);
  assert.deepEqual(Object.keys(parsed.bbox).sort(), ['height', 'left', 'top', 'width']);
  for (const value of [parsed.coverage, parsed.width, parsed.height, ...Object.values(parsed.bbox)]) assert.equal(typeof value, 'number');
  assert.deepEqual(workerResult('ruído nativo\n' + line + '\n'), parsed);
  // A leitura descarta campos estranhos e valores fora do quadro.
  assert.equal(workerResult('BACKGROUND_RESULT:{"model":"medium","bbox":{"left":0,"top":0,"width":90,"height":5},"coverage":0.1,"width":40,"height":40}'), null);
  assert.equal(workerResult('BACKGROUND_RESULT:{"model":"/private","bbox":null,"coverage":0,"width":40,"height":40}').model, 'medium');
  assert.equal(workerResult('BACKGROUND_RESULT:not json'), null);
  assert.equal(workerResult(''), null);
});

test('worker rejects missing, truncated, malformed or traversing model chunks before inference', async t => {
  for (const scenario of ['missing map', 'invalid JSON', 'missing chunk', 'truncated chunk', 'traversal']) {
    await t.test(scenario, async st => {
      const f = fixture(st);
      if (scenario === 'missing map') fs.unlinkSync(path.join(f.assets, 'resources.json'));
      if (scenario === 'invalid JSON') fs.writeFileSync(path.join(f.assets, 'resources.json'), '{');
      if (scenario === 'missing chunk') fs.unlinkSync(path.join(f.assets, f.hash));
      if (scenario === 'truncated chunk') fs.writeFileSync(path.join(f.assets, f.hash), 'a');
      if (scenario === 'traversal') {
        for (const model of Object.values(f.resources)) model.chunks[0].hash = '../outside';
        fs.writeFileSync(path.join(f.assets, 'resources.json'), JSON.stringify(f.resources));
      }
      await assert.rejects(runBackground({ ...f, load: () => ({ removeBackground: () => assert.fail('Invalid assets must not reach inference') }) }), error => {
        assert.equal(error.backgroundStage, 'ASSETS');
        assert.equal(classifyBackgroundError(error, error.backgroundStage), 'BACKGROUND_ASSET_MISSING');
        return true;
      });
      assert.equal(fs.existsSync(f.output), false);
    });
  }
});

test('worker distinguishes failures before and during inference', async t => {
  for (const stage of ['MODEL', 'INFERENCE']) {
    const f = fixture(t);
    await assert.rejects(runBackground({ ...f, load: () => ({ removeBackground: async (_, config) => {
      if (stage === 'INFERENCE') config.progress('compute:inference', 0, 1);
      throw Error('private host path and key must not become an error code');
    } }) }), error => {
      assert.equal(error.backgroundStage, stage);
      assert.equal(classifyBackgroundError(error, stage), `BACKGROUND_${stage}_FAILED`);
      return true;
    });
    assert.equal(fs.existsSync(f.output), false);
  }
});

test('worker preserves dependency and output stages when setup or writing fails', async t => {
  const f = fixture(t);
  await assert.rejects(runBackground({ ...f, load: () => { throw Object.assign(Error('module unavailable'), { code: 'MODULE_NOT_FOUND' }); } }), error => {
    assert.equal(error.backgroundStage, 'DEPENDENCIES');
    assert.equal(classifyBackgroundError(error, error.backgroundStage), 'BACKGROUND_DEPENDENCY_MISSING');
    return true;
  });
  await assert.rejects(runBackground({ ...f, output: path.join(f.directory, 'missing', 'output'), load: () => ({ removeBackground: async () => new Blob(['result']) }) }), error => {
    assert.equal(error.backgroundStage, 'OUTPUT');
    return true;
  });
});

test('worker error classification produces only safe identifiers for native, resource and input failures', () => {
  const cases = [
    ['ENOMEM', '', 'INFERENCE', 'BACKGROUND_MEMORY'],
    [undefined, 'std::bad_alloc with /private/key', 'MODEL', 'BACKGROUND_MEMORY'],
    ['ERR_DLOPEN_FAILED', 'libonnxruntime.so failed', 'DEPENDENCIES', 'BACKGROUND_NATIVE_UNAVAILABLE'],
    ['MODULE_NOT_FOUND', 'Cannot find module /private/onnxruntime_binding.node', 'DEPENDENCIES', 'BACKGROUND_NATIVE_UNAVAILABLE'],
    ['MODULE_NOT_FOUND', 'Cannot find module /private/package', 'DEPENDENCIES', 'BACKGROUND_DEPENDENCY_MISSING'],
    ['EACCES', '/private/model', 'ASSETS', 'BACKGROUND_PERMISSION'],
    ['ENOSPC', '/private/output', 'OUTPUT', 'BACKGROUND_DISK_FULL'],
    ['ENOENT', '/private/resources.json', 'ASSETS', 'BACKGROUND_ASSET_MISSING'],
    [undefined, 'Input buffer contains unsupported image format', 'MODEL', 'BACKGROUND_INVALID_IMAGE'],
    [undefined, '/private/user content', 'OUTPUT', 'BACKGROUND_FAILED'],
  ];
  for (const [code, message, stage, expected] of cases) {
    const actual = classifyBackgroundError(Object.assign(Error(message), { code }), stage);
    assert.equal(actual, expected);
    assert.ok(BACKGROUND_ERROR_CODES.includes(actual));
    assert.ok(!actual.includes('/private'));
  }
});

test('worker stderr protocol never includes raw input paths or errors', async t => {
  const f = fixture(t);
  const { promisify } = require('node:util');
  const execFile = promisify(require('node:child_process').execFile);

  await assert.rejects(
    execFile(
      process.execPath,
      [
        path.resolve(__dirname, '../src/media/remove-background-worker.js'),
        path.join(f.directory, 'PRIVATE-INPUT-NOT-EXPOSED'),
        f.output,
      ],
      { cwd: f.directory },
    ),
    error => {
      assert.ok(!error.stderr.includes('PRIVATE-INPUT-NOT-EXPOSED'));
      // Em falha, o worker não imprime linha de resultado nem saída nativa.
      assert.equal(error.stdout, '');

      const lines = error.stderr.trim().split('\n').filter(Boolean);
      const protocol = new RegExp(
        '^BACKGROUND_(?:STAGE:(?:DEPENDENCIES|INPUT|ASSETS|MODEL|INFERENCE|OUTPUT)|ERROR:(?:'
          + BACKGROUND_ERROR_CODES.join('|')
          + '))$',
      );

      assert.ok(lines.length > 0, 'worker must emit a protocol status');
      for (const line of lines) assert.match(line, protocol);
      assert.ok(lines.some(line => line.startsWith('BACKGROUND_ERROR:')));
      return true;
    },
  );
});
}
