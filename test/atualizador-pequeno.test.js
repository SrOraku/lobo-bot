'use strict';
// Junção de arquivos de teste pequenos (atualizador: canal de reinício, versão de release e origem das dependências).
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
