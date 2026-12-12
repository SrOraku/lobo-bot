'use strict';
// Junção de arquivos de teste pequenos (atualizador: canal de reinício, versão de release, origem das dependências, supervisor e inicializador).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/restart-channel.test.js ──
{
const { test } = require('node:test'), assert = require('node:assert/strict');
const { canRestart, requestRestart } = require('../src/updater/supervisor');
test('IPC backpressure is not a refusal when the send callback confirms delivery', async () => {
  const messages = [], channel = { connected: true, send(message, done) { messages.push(message); setImmediate(() => done(null)); return false; } };
  assert.equal(await requestRestart({ channel, supervised: true }), true);
  assert.deepEqual(messages, [{ type: 'lobo:restart' }]);
});
test('synchronous or asynchronous IPC errors return false without uncaught failures', async () => {
  for (const send of [() => { throw Error('closed'); }, (_message, done) => done(Error('EPIPE'))])
    assert.equal(await requestRestart({ channel: { connected: true, send }, supervised: true }), false);
});
test('unsupervised or disconnected runtime never pretends a restart was requested', async () => {
  const channel = { connected: false, send: () => assert.fail('disconnected send') };
  assert.equal(canRestart({ channel, supervised: true }), false);
  assert.equal(await requestRestart({ channel, supervised: true }), false);
  channel.connected = true;
  assert.equal(await requestRestart({ channel, supervised: false }), false);
});
test('IPC callback timeout is bounded rather than leaving an update hanging forever', async () => {
  const channel = { connected: true, send() {} };
  assert.equal(await requestRestart({ channel, supervised: true, timeoutMs: 5 }), false);
});
}

// ── test/release-version.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/build-manifest');

function fixture(t, version) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-release-version-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'lobo-bot', version }));
  return root;
}

test('official release keeps 1.0.0 consistently in package, version marker and integrity manifest', t => {
  const root = fixture(t, '1.0.0');
  const release = build(root);
  assert.equal(release.version, '1.0.0');
  assert.equal(fs.readFileSync(path.join(root, '.version'), 'utf8'), '1.0.0\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).version, '1.0.0');
});

test('release policy rejects a version increase before replacing the existing marker or manifest', t => {
  const root = fixture(t, '1.0.1');
  fs.writeFileSync(path.join(root, '.version'), '1.0.0\n');
  fs.writeFileSync(path.join(root, 'manifest.json'), 'previous-manifest');
  assert.throws(() => build(root), /deve permanecer em 1\.0\.0/);
  assert.equal(fs.readFileSync(path.join(root, '.version'), 'utf8'), '1.0.0\n');
  assert.equal(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'), 'previous-manifest');
});
}

// ── test/dependency-source.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const pkg = require('../package.json');
const lock = require('../package-lock.json');

test('instalação usa pacotes do registro em hosts com allow-git=none e allow-remote=none', () => {
  assert.equal(pkg.overrides.libsignal, '6.0.0');
  const libsignal = lock.packages['node_modules/libsignal'];
  assert.equal(libsignal.version, pkg.overrides.libsignal);
  assert.equal(libsignal.resolved, 'https://registry.npmjs.org/libsignal/-/libsignal-6.0.0.tgz');
  for (const [name, entry] of Object.entries(lock.packages)) {
    if (!name || entry.link) continue;
    assert.match(entry.resolved, /^https:\/\/registry\.npmjs\.org\//, `${name} precisa usar o registro npm`);
    assert.match(entry.integrity, /^sha512-[A-Za-z0-9+/]+=*$/, `${name} precisa ter integridade SHA-512`);
    for (const source of Object.values(entry.dependencies || {})) {
      assert.doesNotMatch(source, /^(?:git[+:]|github:|ssh:|https?:\/\/)/, `${name} não deve exigir pacotes Git ou remotos`);
    }
  }
});

test('!sfundo usa zod 3 aninhado enquanto o restante do projeto continua no zod 4', () => {
  // @imgly/background-removal-node chama z.function().args(), que só existe no zod 3.
  assert.equal(pkg.overrides['@imgly/background-removal-node'].zod, '3.25.76');
  const nested = lock.packages['node_modules/@imgly/background-removal-node/node_modules/zod'];
  assert.ok(nested, 'o lockfile precisa ter o zod aninhado da biblioteca do !sfundo');
  assert.equal(nested.version, '3.25.76');
  assert.equal(nested.resolved, 'https://registry.npmjs.org/zod/-/zod-3.25.76.tgz');
  assert.match(nested.integrity, /^sha512-/);
  const top = lock.packages['node_modules/zod'];
  assert.equal(top.version, pkg.overrides.zod);
  assert.match(top.version, /^4\./);
  assert.equal(top.resolved, `https://registry.npmjs.org/zod/-/zod-${top.version}.tgz`);
});
}

// ── test/supervisor.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { start } = require('../src/updater/supervisor');
test('inicializador encaminha a escolha de número e reinicia só depois de encerrar o processo anterior', async () => {
  const children = [], exits = [];
  const beforeTerm = process.listeners('SIGTERM'), beforeInt = process.listeners('SIGINT');
  const controller = start({ spawn: (_, args, options) => {
    assert.equal(options.env.LOBO_SUPERVISED, '1');
    const child = new EventEmitter(); child.connected = true; child.answers = []; child.send = message => child.answers.push(message); child.signals = []; child.kill = signal => child.signals.push(signal);
    children.push(child); return child;
  }, exit: code => exits.push(code), ask: async question => { assert.equal(question,'Digite o número'); return '5511988887777'; } });
  children[0].emit('message', {type:'lobo:prompt',id:'choice',question:'Digite o número'});
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(children[0].answers,[{type:'lobo:prompt-answer',id:'choice',answer:'5511988887777'}]);
  children[0].emit('message', { type: 'lobo:restart' });
  assert.deepEqual(children[0].signals, ['SIGTERM']);
  assert.equal(children.length, 1);
  children[0].emit('exit', 0); assert.equal(children.length, 2);
  controller.stop(); children[1].emit('exit', 0); assert.equal(children.length, 2);
  assert.deepEqual(exits, [0]);
  for (const [signal, previous] of [['SIGTERM', beforeTerm], ['SIGINT', beforeInt]])
    for (const listener of process.listeners(signal)) if (!previous.includes(listener)) process.removeListener(signal, listener);
});
test('setores lista todas as categorias como informação sem controles on/off', async () => {
  const texts = [];
  await require('../src/commands/sectors').sectors({ sendMessage: async (_, c) => texts.push(c.text) }, { jid: 'test', msg: {} });
  for (const id of Object.keys(require('../src/menus/catalog').CATEGORIES)) assert.ok(texts[0].replace(/[*_`]/g, '').includes('menu ' + id));
  assert.ok(texts[0].includes('não possuem botão de desligar'));
});
}

// ── test/update-start-script.test.js ──
{
const {test}=require('node:test'),assert=require('node:assert/strict');
const {boot}=require('../scripts/update-and-start');
const logger={log(){},warn(){}};
function options(extra={}) {const calls=[];return {calls,args:{recover:()=>calls.push('recover'),prepare:()=>{calls.push('prepare');return true;},check:async()=>({sha:'test'}),update:async()=>calls.push('update'),start:()=>calls.push('start'),log:logger,nodeVersion:'22.23.3',...extra}};}
test('launcher recovers, prepares, updates and starts supervisor in order',async()=>{const f=options();assert.deepEqual(await boot(f.args),{updated:true,started:true});assert.deepEqual(f.calls,['recover','prepare','update','start']);});
test('up-to-date code does not download again',async()=>{const f=options({check:async()=>null});await boot(f.args);assert.deepEqual(f.calls,['recover','prepare','start']);});
test('network failure starts preserved local version after recovery',async()=>{const f=options({check:async()=>{throw Error('network');}});assert.equal((await boot(f.args)).updated,false);assert.deepEqual(f.calls,['recover','prepare','recover','start']);});
test('unsafe updater state never starts runtime',async()=>{for(const code of ['BUSY','STALE_LOCK','ROLLBACK_FAILED','LOCK_INVALID','LOCK_UNSAFE','LOCK_LOST']){const f=options({update:async()=>{throw Object.assign(Error('failed'),{code});}});await assert.rejects(boot(f.args),error=>error.code===code);assert.ok(!f.calls.includes('start'));}});

test('launcher automatically recovers an abandoned lock even when GitHub is unavailable', async t => {
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'lobo-launch-stale-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'updates'));fs.mkdirSync(path.join(root,'sessions'));fs.mkdirSync(path.join(root,'data'));
 fs.writeFileSync(path.join(root,'sessions/creds.json'),'private-session');fs.writeFileSync(path.join(root,'data/lobo.db'),'private-db');
 const child=require('node:child_process').spawnSync(process.execPath,['-e','']);assert.equal(child.status,0);
 fs.writeFileSync(path.join(root,'updates/update.lock'),JSON.stringify({pid:child.pid,at:1}));
 const f=options({recover:()=>require('../src/updater/recovery').recover(root),check:async()=>{throw Error('offline');}});
 assert.deepEqual(await boot(f.args),{updated:false,started:true});assert.ok(f.calls.includes('start'));
 assert.equal(fs.readFileSync(path.join(root,'sessions/creds.json'),'utf8'),'private-session');
 assert.equal(fs.readFileSync(path.join(root,'data/lobo.db'),'utf8'),'private-db');
 assert.equal(fs.existsSync(path.join(root,'updates/update.lock')),false);
});
test('failed recovery, dependencies or incompatible Node prevents startup',async()=>{for(const extra of [{recover:()=>{throw Error('RECOVERY_HASH_MISMATCH');}},{prepare:()=>false},{nodeVersion:'20.0.0'}]){const f=options(extra);await assert.rejects(boot(f.args));assert.ok(!f.calls.includes('start'));}});
test('partial protected backup is reported before starting preserved session',async()=>{
 const warnings=[];const f=options({update:async()=>({protectedBackup:{complete:false,links:1}}),log:{log(){},warn:message=>warnings.push(message)}});
 assert.equal((await boot(f.args)).updated,true);assert.ok(f.calls.includes('start'));
 assert.equal(warnings.length,1);assert.match(warnings[0],/Backup parcial/);
});

for (const sameCommit of [false, true]) test(`fixed version startup ${sameCommit ? 'skips identical commit' : 'detects new commit with the same version'}`, async t => {
 const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
 const releaseRoot=await fs.mkdtemp(path.join(os.tmpdir(),'lobo-fixed-version-'));
 t.after(()=>fs.rm(releaseRoot,{recursive:true,force:true}));
 await fs.mkdir(path.join(releaseRoot,'updates'));
 const available={sha:'a'.repeat(40),version:'1.0.0',files:[]};
 await fs.writeFile(path.join(releaseRoot,'package.json'),JSON.stringify({version:'1.0.0'}));
 await fs.writeFile(path.join(releaseRoot,'updates/state.json'),JSON.stringify({version:'1.0.0',sha:sameCommit?available.sha:'b'.repeat(40)}));
 const snapshot=await require('../scripts/update-and-start').checkRelease({releaseRoot,snapshotSource:async()=>available});
 assert.equal(snapshot,sameCommit?null:available);
});

test('o aviso de atualização indisponível diz o motivo, inclusive o limite do GitHub com a hora de liberação', async () => {
  const run = async extra => { const warnings = []; const f = options({ ...extra, log: { log() {}, warn: message => warnings.push(message) } }); const result = await boot(f.args); return { warnings, calls: f.calls, result }; };
  const limited = await run({ check: async () => { throw Object.assign(new Error('Limite de consultas do GitHub atingido.'), { code: 'GITHUB_RATE_LIMIT', response: { status: 403 }, resetAt: Date.parse('2026-11-19T19:05:00Z') }); } });
  assert.equal(limited.result.started, true);
  assert.match(limited.warnings[0], /^⚠️ Atualização indisponível \(GITHUB_RATE_LIMIT\)\. O GitHub limitou as consultas deste servidor .*depois das 16:05 \(Brasília\)\. Iniciando a versão local preservada\./);
  const offline = await run({ check: async () => { throw Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }); } });
  assert.match(offline.warnings[0], /\(ENOTFOUND\)\. Falha de rede/);
  assert.deepEqual(offline.calls, ['recover', 'prepare', 'recover', 'start']);
});
}
