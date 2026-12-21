'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { UpdateService } = require('../src/updater/service');
// O !atualizarbot roda estes testes no servidor do dono, que pode ter pouco disco livre. Eles conferem a atualização, não o
// disco da máquina: por padrão o serviço vê espaço de sobra. A guarda real continua valendo fora dos testes, e os testes
// da guarda de espaço injetam o valor que querem (options.service ou service.freeSpace).
const ROOMY = Object.freeze({ freeSpace: () => 5000 * 1024 * 1024 });

async function fixture(t, options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-update-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const pkg = { name: 'lobo-bot', version: options.installedVersion || '3.3.0', engines: { node: '>=22.12.0' },
    dependencies: { '@whiskeysockets/baileys': 'npm:baileys@7.0.0-rc13' } };
  const put = async (name, data) => { const dest = path.join(root, name); await fs.mkdir(path.dirname(dest), { recursive: true }); await fs.writeFile(dest, data); };
  const lock = p => ({ name: p.name, version: p.version, lockfileVersion: 3, packages: { '': p } });
  await put('package.json', JSON.stringify(pkg)); await put('package-lock.json', JSON.stringify(lock(pkg)));
  await put('src/index.js', 'old code'); await put('src/bootstrap.js', 'bootstrap'); await put('scripts/check-startup.js', 'check');
  await put('plugins/custom.js', 'custom plugin');
  await put('node_modules/@whiskeysockets/baileys/package.json', JSON.stringify({ version: '7.0.0-rc13' }));
  await put('node_modules/old-marker', 'old dependency');
  const protectedFiles = { '.env': 'BOT_OWNER=5543920030769', 'sessions/creds.json': '{"fixture":true}',
    'data/lobo.db': 'old sqlite fixture', 'storage/alcateia/database.json': '{"coins":123}' };
  for (const [name, data] of Object.entries(protectedFiles)) await put(name, data);
  const next = { ...pkg, version: options.targetVersion || '3.4.0', dependencies: options.sameDependencies ? pkg.dependencies : { '@whiskeysockets/baileys': 'npm:baileys@7.0.0-rc14' } };
  const contents = { 'package.json': JSON.stringify(next), 'package-lock.json': JSON.stringify(lock(next)),
    'src/index.js': 'new code', 'src/bootstrap.js': 'new bootstrap', 'scripts/check-startup.js': 'new check', ...(options.contents || {}) };
  const files = Object.keys(contents).map(name => ({ path: name, mode: '100644' }));
  const calls = [], logs = [];
  let checker;
  const run = async (command, args, settings) => {
    calls.push({ command, args, settings });
    if (args[0] === 'view') return { stdout: JSON.stringify(options.latest || { version: '7.0.0-rc14', engines: { node: '>=20' }, repository: { url: 'git+ssh://git@github.com/WhiskeySockets/Baileys.git' } }) };
    if (args[0] === 'install') {
      const p = JSON.parse(await fs.readFile(path.join(settings.cwd, 'package.json')));
      await fs.writeFile(path.join(settings.cwd, 'package-lock.json'), JSON.stringify(lock(p)));
    } else if (args[0] === 'ci') {
      if (options.failInstall) throw new Error('install failed');
      const dir = path.join(settings.cwd, 'node_modules/@whiskeysockets/baileys'); await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ version: '7.0.0-rc14' }));
      await fs.writeFile(path.join(settings.cwd, 'node_modules/new-marker'), 'new dependency');
    } else {
      if (options.failSyntax && args.includes('check:syntax')) throw Error('syntax failed');
      if (options.failTests && args[0] === 'test') throw Error('tests failed');
      if (options.failCheck) throw new Error('check failed');
      if (checker) await checker(settings.cwd);
    }
    return { stdout: '' };
  };
  const source = { sha: 'a'.repeat(40), files, async download(file) { return Buffer.from(contents[file.path]); } };
  const snapshot = async () => { if (options.beforeSnapshot) await options.beforeSnapshot(); return source; };
  // Pasta temporária "do sistema" só deste teste: a limpeza de sobras (lobo-* com mais de 1 hora) nunca mexe na pasta real.
  const systemTmp = path.join(root, 'tmp-do-sistema'); await fs.mkdir(systemTmp);
  const service = new UpdateService({ ...ROOMY, tempDir: () => systemTmp, root, run, snapshot, nodeVersion: options.node || '22.23.3', logger: { error(...args) { logs.push(args); } }, ...(options.service || {}) });
  return { root, service, run, snapshot, calls, logs, source, pkg, put, setChecker(fn) { checker = fn; },
    async read(name) { return fs.readFile(path.join(root, name), 'utf8'); },
    async preserved() { for (const [name, data] of Object.entries(protectedFiles)) assert.equal(await fs.readFile(path.join(root, name), 'utf8'), data, name); assert.equal(await fs.readFile(path.join(root, 'plugins/custom.js'), 'utf8'), 'custom plugin'); } };
}

test('bot update validates staging, backs up code and preserves session, wallet, SQLite, env and custom plugin', async t => {
  const f = await fixture(t); const result = await f.service.update('bot');
  assert.equal(await f.read('src/index.js'), 'new code'); await f.preserved();
  assert.equal(await f.read(`updates/${result.backup}/src/index.js`), 'old code');
  assert.equal((await f.service.status()).needsRestart, true);
  assert.equal((await f.service.status()).version, '3.4.0');
  assert.equal(await f.read('node_modules/new-marker'), 'new dependency');
  assert.equal(f.calls[0].args[0], 'ci'); assert.ok(f.calls[0].settings.cwd.startsWith(path.join(f.root, 'updates/stage-')));
  assert.equal(f.calls[1].command, process.execPath); assert.deepEqual(f.calls[1].args, ['scripts/check-startup.js']);
  await assert.rejects(f.service.update('bot'), { code: 'RESTART_REQUIRED' });
});

for (const flag of ['failInstall', 'failCheck']) test(`${flag} never replaces active code or dependencies`, async t => {
  const f = await fixture(t, { [flag]: true }); await assert.rejects(f.service.update('bot'));
  assert.equal(await f.read('src/index.js'), 'old code'); assert.equal(await f.read('node_modules/old-marker'), 'old dependency');
  await f.preserved(); assert.equal(f.service.running, false); assert.equal(f.service.needsRestart, false);
  assert.deepEqual((await fs.readdir(path.join(f.root, 'updates'))).filter(x => x.startsWith('stage-') || x === 'update.lock'), []);
});

test('partial publication failure restores old code and dependencies atomically enough to retry', async t => {
  const f = await fixture(t, { contents: { 'src/second.js': 'second' } });
  f.setChecker(async stage => fs.unlink(path.join(stage, 'src/second.js')));
  await assert.rejects(f.service.update('bot'));
  assert.equal(await f.read('src/index.js'), 'old code'); assert.equal(await f.read('node_modules/old-marker'), 'old dependency');
  assert.equal(JSON.parse(await f.read('package.json')).version, '3.3.0');
  await assert.rejects(f.read('node_modules/new-marker'), { code: 'ENOENT' }); await f.preserved();
});

test('Baileys upgrade pins only the validated official release and checks before activation', async t => {
  const f = await fixture(t); const result = await f.service.update('baileys');
  assert.equal(result.version, '7.0.0-rc14'); assert.equal(await f.read('src/index.js'), 'old code');
  assert.equal(JSON.parse(await f.read('package.json')).dependencies['@whiskeysockets/baileys'], 'npm:baileys@7.0.0-rc14');
  assert.equal(f.calls[0].args[0], 'view'); assert.equal(f.calls[1].args[0], 'install'); assert.equal(f.calls[2].args[0], 'ci');
  assert.ok(f.calls.every(c => c.settings.shell === false)); await f.preserved();
});

test('already current Baileys is a no-op and does not require restart', async t => {
  const f = await fixture(t); await f.put('node_modules/@whiskeysockets/baileys/package.json', '{"version":"7.0.0-rc14"}');
  assert.equal((await f.service.update('baileys')).already, true); assert.equal(f.calls.length, 1); assert.equal(f.service.needsRestart, false); await f.preserved();
});

for (const [name, latest] of [
  ['incompatible Node engine', { version: '8.0.0', engines: { node: '>=24' }, repository: { url: 'https://github.com/WhiskeySockets/Baileys' } }],
  ['fake official repository', { version: '8.0.0', repository: { url: 'https://evil.test/github.com/WhiskeySockets/Baileys' } }],
  ['invalid version', { version: '7.0.0; touch something', repository: { url: 'https://github.com/WhiskeySockets/Baileys' } }],
]) test(`Baileys rejects ${name}`, async t => {
  const f = await fixture(t, { latest }); await assert.rejects(f.service.update('baileys')); assert.equal(f.calls.length, 1); await f.preserved();
});

test('unsupported Node is rejected before downloading or installing anything', async t => {
  const f = await fixture(t, { node: '20.0.0' }); await assert.rejects(f.service.update('bot'), /22.12/); assert.equal(f.calls.length, 0); await f.preserved();
});

test('filesystem lock and in-process guard reject concurrent updates across two instances', async t => {
  let release, started; const ready = new Promise(r => { started = r; }); const gate = new Promise(r => { release = r; });
  const f = await fixture(t, { beforeSnapshot: async () => { started(); await gate; } });
  const pending = f.service.update('bot'); await ready;
  await assert.rejects(f.service.update('baileys'), { code: 'BUSY' });
  const other = new UpdateService({ ...ROOMY, root: f.root, run: f.run, snapshot: f.snapshot, nodeVersion: '22.23.3' });
  await assert.rejects(other.update('bot'), { code: 'BUSY' }); release(); await pending; await f.preserved();
});

test('orphan legacy update lock is recovered automatically before staging without changing private data', async t => {
  const f = await fixture(t);
  const child = require('node:child_process').spawnSync(process.execPath, ['-e', '']);
  assert.equal(child.status, 0);
  await f.put('updates/update.lock', JSON.stringify({ pid: child.pid, at: Date.now() - 60000 }));
  await f.service.update('bot');
  assert.equal(await f.read('src/index.js'), 'new code');
  await f.preserved();
  assert.ok((await fs.readdir(path.join(f.root, 'updates'))).some(name => name.startsWith('retired-lock-')));
  await assert.rejects(fs.lstat(path.join(f.root, 'updates/update.lock')), { code: 'ENOENT' });
});

test('download error records failing file and leaves active code and private data unchanged', async t => {
  const f = await fixture(t);
  f.source.download = async file => { throw Object.assign(Error('unsafe upstream details'), { code: 'DOWNLOAD_HASH_MISMATCH', updateFile: file.path }); };
  await assert.rejects(f.service.update('bot'), error => error.code === 'DOWNLOAD_HASH_MISMATCH' && error.message.includes('Arquivo:'));
  const diagnostic = JSON.parse(await f.read('updates/last-error.json'));
  assert.ok(diagnostic.file); assert.equal(diagnostic.code, 'DOWNLOAD_HASH_MISMATCH');
  assert.ok(!JSON.stringify(diagnostic).includes('unsafe'));
  assert.equal(await f.read('src/index.js'), 'old code'); await f.preserved();
  assert.ok(!f.calls.length);
});

test('a stale published manifest reports integrity stage and exact file, never a generic download error', async t => {
  const f = await fixture(t, { contents: { 'manifest.json': JSON.stringify({ version: '3.4.0', files: { 'package.json': '0'.repeat(64) } }) } });
  await assert.rejects(f.service.update('bot'), { code: 'RELEASE_HASH_MISMATCH' });
  const diagnostic = JSON.parse(await f.read('updates/last-error.json'));
  assert.equal(diagnostic.stage, 'verificação de integridade'); assert.equal(diagnostic.file, 'package.json');
  assert.equal(f.calls.length, 0); assert.equal(await f.read('src/index.js'), 'old code'); await f.preserved();
});

test('protected files and source symlinks cannot overwrite external paths', async t => {
  const f = await fixture(t, { contents: { '.env': 'do not apply' } }); await assert.rejects(f.service.update('bot')); await f.preserved();
  const g = await fixture(t); const external = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-outside-'));
  t.after(() => fs.rm(external, { recursive: true, force: true })); await fs.writeFile(path.join(external, 'index.js'), 'outside');
  await fs.rm(path.join(g.root, 'src'), { recursive: true }); await fs.symlink(external, path.join(g.root, 'src'));
  await assert.rejects(g.service.update('bot')); assert.equal(await fs.readFile(path.join(external, 'index.js'), 'utf8'), 'outside');
});

test('only previously managed removed source files are deleted; data never is', async t => {
  const f = await fixture(t); await f.put('plugins/removed.js', 'old plugin');
  await f.put('updates/state.json', JSON.stringify({ sha: 'old', files: ['plugins/removed.js', '.env'] }));
  await f.service.update('bot'); await assert.rejects(f.read('plugins/removed.js'), { code: 'ENOENT' }); await f.preserved();
});


test('atualização só de código reutiliza dependências verificadas sem npm ci', async t => {
  const f = await fixture(t, { sameDependencies: true });
  const result = await f.service.update('bot');
  assert.equal(result.reuseDependencies, true);
  assert.ok(!f.calls.some(c => c.args[0] === 'ci'));
  assert.equal(await f.read('src/index.js'), 'new code');
  assert.equal(await f.read('node_modules/old-marker'), 'old dependency');
  await f.preserved();
});

for (const option of ['failSyntax', 'failTests']) {
  test('staging rejects ' + option + ' before applying any live file', async t => {
    const f = await fixture(t, { [option]: true });
    await assert.rejects(f.service.update('bot'));
    assert.equal(await f.read('src/index.js'), 'old code');
    assert.equal(await f.read('node_modules/old-marker'), 'old dependency');
    await f.preserved();
  });
}

for (const installedVersion of ['1.0.0', '1.8.6']) test(`commit update applies fixed 1.0.0 over ${installedVersion} without resetting protected data`, async t => {
  const f = await fixture(t, { installedVersion, targetVersion: '1.0.0', sameDependencies: true });
  await f.put('updates/state.json', JSON.stringify({ version: installedVersion, sha: 'b'.repeat(40), files: ['src/index.js'] }));
  const result = await f.service.update('bot');
  assert.equal(result.version, '1.0.0');
  assert.equal(result.sha, 'a'.repeat(40));
  assert.equal(await f.read('src/index.js'), 'new code');
  assert.equal(JSON.parse(await f.read('package.json')).version, '1.0.0');
  const state = JSON.parse(await f.read('updates/state.json'));
  assert.equal(state.sha, result.sha);
  assert.equal(state.version, '1.0.0');
  // O backup guarda só o que a atualização troca: package.json igual ao novo (1.0.0 sobre 1.0.0) não precisa voltar num rollback.
  if (installedVersion === '1.0.0') await assert.rejects(f.read(`updates/${result.backup}/package.json`), { code: 'ENOENT' });
  else assert.equal(JSON.parse(await f.read(`updates/${result.backup}/package.json`)).version, installedVersion);
  await f.preserved();
});

// ── relatório persistente, falha de testes e confirmação depois do reinício ──
const { deliverRestartNotice } = require('../src/updater/service');

// Roda a fixture com um `npm test` que grava o relatório do executor (como o scripts/run-tests.js faz) e falha.
async function failingTests(t, { report, error }) {
  const f = await fixture(t), logs = [];
  const run = async (command, args, settings) => {
    if (args[0] === 'test') {
      await fs.writeFile(settings.env.LOBO_TEST_REPORT, JSON.stringify(report));
      throw Object.assign(Error(`Command failed: npm test\n${f.root}/secret-path token=abc123`), error);
    }
    return f.run(command, args, settings);
  };
  const service = new UpdateService({ ...ROOMY, root: f.root, run, snapshot: f.snapshot, nodeVersion: '22.23.3', logger: { error: (...args) => logs.push(args), info() {}, warn() {} } });
  return { ...f, service, logs };
}
const readJson = async (f, name) => JSON.parse(await f.read(name));

test('testes reprovados: a mensagem, o relatório e o console dizem exatamente qual teste e por quê', async t => {
  const report = { ok: false, exitCode: 1, signal: null, concurrency: 2, durationMs: 4000, memory: { limitMb: 512 }, counts: { pass: 9, fail: 1 },
    failed: [{ file: 'test/fun-docs.test.js', name: 'catálogo', line: 12, message: 'ENOENT: no such file or directory, open \'docs/X.md\'' }, { file: '../../.env', name: 'x', message: 'segredo' }], unfinished: [] };
  const f = await failingTests(t, { report, error: { code: 1, stdout: 'not ok 1 - test/fun-docs.test.js', stderr: 'ENOENT' } });
  await assert.rejects(f.service.update('bot'), error => {
    assert.equal(error.code, 'TESTS_FAILED');
    assert.match(error.message, /Etapa: testes críticos\. Código: TESTS_FAILED\./);
    assert.match(error.message, /Primeiro erro: test\/fun-docs\.test\.js:12 › catálogo — ENOENT/);
    assert.match(error.message, /nada foi aplicado/);
    assert.ok(!error.message.includes('.env') && !error.message.includes('abc123') && !error.message.includes(f.root));
    return true;
  });
  const saved = await readJson(f, 'updates/last-report.json');
  assert.equal(saved.ok, false); assert.equal(saved.stage, 'testes críticos'); assert.equal(saved.code, 'TESTS_FAILED');
  assert.deepEqual(saved.tests, ['test/fun-docs.test.js']); assert.equal(saved.testRun.exitCode, 1); assert.equal(saved.testRun.pass, 9);
  assert.equal(saved.timeline.at(-1).step, 'testes críticos'); assert.equal(saved.timeline.at(-1).failed, true);
  assert.ok(saved.timeline.length >= 5 && saved.timeline.every(item => Number.isFinite(item.ms)));
  assert.equal(saved.target, 'aaaaaaa'); assert.equal(saved.installedBefore, null);
  assert.ok(!JSON.stringify(saved).includes(f.root) && !/abc123|segredo|\.env/.test(JSON.stringify(saved)), 'relatório sem caminhos da máquina nem segredos');
  assert.deepEqual((await readJson(f, 'updates/last-error.json')).tests, ['test/fun-docs.test.js']);
  const history = (await f.read('updates/history.jsonl')).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(history.length, 1); assert.equal(history[0].code, 'TESTS_FAILED'); assert.equal(history[0].timeline, undefined, 'o histórico é compacto');
  assert.ok(f.logs.some(([data, text]) => data?.test === 'test/fun-docs.test.js' && /Teste reprovado: ENOENT/.test(text)), 'o console da hospedagem lista o teste');
  assert.equal(await f.read('src/index.js'), 'old code'); await f.preserved();
  assert.equal(f.service.needsRestart, false);
});

test('testes: o executor recebe o caminho do relatório, mais tempo e mais buffer que as outras etapas', async t => {
  const f = await fixture(t); await f.service.update('bot');
  const call = f.calls.find(item => item.args[0] === 'test');
  assert.equal(call.settings.env.LOBO_TEST_REPORT, path.join(f.root, 'updates', 'last-test-report.json'));
  assert.ok(call.settings.timeout > 10 * 60_000 && call.settings.maxBuffer >= 32 * 1024 * 1024);
  assert.equal(f.calls.find(item => item.args[0] === 'ci').settings.timeout, 10 * 60_000);
});

test('testes travados e processos mortos por falta de memória têm código e orientação próprios', async t => {
  const hung = await failingTests(t, { report: { ok: false, timedOut: true, exitCode: null, failed: [], unfinished: ['test/hang.test.js'], concurrency: 4 }, error: { killed: true, signal: 'SIGTERM' } });
  await assert.rejects(hung.service.update('bot'), error => error.code === 'TESTS_TIMEOUT' && /tempo limite/.test(error.message) && /test\/hang\.test\.js/.test(error.message));
  assert.deepEqual((await readJson(hung, 'updates/last-report.json')).testsUnfinished, ['test/hang.test.js']);
  const killed = await failingTests(t, { report: { ok: false, suspectedMemoryKill: true, failed: [{ file: 'test/pesado.test.js', name: 'test/pesado.test.js', message: 'encerrado de repente' }] }, error: { code: 1, signal: null } });
  await assert.rejects(killed.service.update('bot'), error => error.code === 'TESTS_KILLED' && /falta de memória/.test(error.message) && /LOBO_TEST_CONCURRENCY=1/.test(error.message));
  const noReport = await fixture(t, { failTests: true });
  await assert.rejects(noReport.service.update('bot'), error => error.code === 'TESTS_FAILED', 'sem relatório (executor antigo) ainda diz que foram os testes');
});

test('atualização concluída grava relatório com as etapas, o commit e o estado de reinício', async t => {
  const f = await fixture(t); const result = await f.service.update('bot');
  const saved = await readJson(f, 'updates/last-report.json');
  assert.equal(saved.ok, true); assert.equal(saved.target, 'aaaaaaa'); assert.equal(saved.backup, result.backup);
  assert.deepEqual(saved.timeline.map(item => item.step).slice(0, 3), ['preparação', 'consulta ao GitHub', 'download dos arquivos']);
  assert.ok(saved.timeline.some(item => item.step === 'testes críticos') && saved.timeline.some(item => item.step === 'backup e aplicação'));
  assert.equal((await f.read('updates/history.jsonl')).trim().split('\n').length, 1);
  const status = await f.service.status();
  assert.equal(status.installedSha, 'a'.repeat(40)); assert.equal(status.runningSha, null);
  assert.equal(status.commitPending, true, 'arquivos novos no disco, processo antigo em execução');
  const restarted = new UpdateService({ root: f.root, bootSha: 'a'.repeat(40) });
  assert.equal((await restarted.status()).commitPending, false, 'depois de reiniciar, o commit em execução é o instalado');
  assert.equal(f.service.needsRestart, true);
});

test('o histórico guarda só as últimas 50 tentativas', async t => {
  const f = await fixture(t);
  await fs.mkdir(path.join(f.root, 'updates'), { recursive: true });
  await fs.writeFile(path.join(f.root, 'updates/history.jsonl'), Array.from({ length: 80 }, (_, index) => JSON.stringify({ n: index })).join('\n') + '\n');
  await f.service.update('bot');
  const lines = (await f.read('updates/history.jsonl')).trim().split('\n');
  assert.equal(lines.length, 50); assert.equal(JSON.parse(lines[0]).n, 31); assert.equal(JSON.parse(lines.at(-1)).ok, true);
});

test('diagnóstico junta relatório, testes e commits sem consultar o GitHub a cada chamada', async t => {
  const f = await fixture(t); let queries = 0;
  const service = new UpdateService({ root: f.root, head: async () => { queries++; return 'b'.repeat(40); }, bootSha: null, logger: { warn() {} } });
  await fs.mkdir(path.join(f.root, 'updates'), { recursive: true });
  await fs.writeFile(path.join(f.root, 'updates/last-report.json'), JSON.stringify({ ok: false, code: 'TESTS_FAILED' }));
  const data = await service.diagnostic(); await service.diagnostic();
  assert.equal(data.report.code, 'TESTS_FAILED'); assert.equal(data.remote, 'b'.repeat(40)); assert.equal(queries, 1, 'consulta guardada por 1 minuto');
  const broken = new UpdateService({ root: f.root, head: async () => { throw Object.assign(Error('rede'), { code: 'ECONNRESET' }); }, logger: { warn() {} } });
  assert.equal((await broken.diagnostic()).remote, null, 'sem GitHub o diagnóstico ainda sai');
});

test('só o processo novo confirma a atualização, e só uma vez, dizendo o commit que está rodando', async t => {
  const f = await fixture(t), sent = [], sock = { sendMessage: async (jid, content) => { sent.push({ jid, text: content.text }); } };
  const sha = 'a'.repeat(40), jid = '5511999999999@s.whatsapp.net';
  await f.service.noteRestart({ jid, sha, version: '1.0.0' });
  assert.equal(await deliverRestartNotice(sock, { root: f.root, bootSha: sha }), true);
  assert.equal(sent.length, 1); assert.equal(sent[0].jid, jid);
  assert.match(sent[0].text, /ATUALIZAÇÃO ATIVA/); assert.match(sent[0].text, /aaaaaaa/);
  assert.equal(await deliverRestartNotice(sock, { root: f.root, bootSha: sha }), false, 'não repete');
  // Reverteu (a verificação de saúde voltou a versão antiga): não pode dizer que ativou.
  await f.service.noteRestart({ jid, sha, version: '1.0.0' });
  await deliverRestartNotice(sock, { root: f.root, bootSha: 'c'.repeat(40) });
  assert.match(sent[1].text, /NÃO ATIVADA/); assert.match(sent[1].text, /ccccccc/); assert.ok(!/ATUALIZAÇÃO ATIVA/.test(sent[1].text));
  // Aviso velho ou destino inválido: descartado sem mandar nada.
  await f.service.noteRestart({ jid, sha });
  assert.equal(await deliverRestartNotice(sock, { root: f.root, bootSha: sha, now: () => Date.now() + 31 * 60_000 }), false);
  await f.service.noteRestart({ jid: '../../etc/passwd', sha });
  assert.equal(await deliverRestartNotice(sock, { root: f.root, bootSha: sha }), false);
  assert.equal(sent.length, 2); await assert.rejects(fs.lstat(path.join(f.root, 'updates/restart-notice.json')), { code: 'ENOENT' });
  assert.equal(await deliverRestartNotice(sock, { root: f.root, bootSha: sha }), false, 'sem aviso pendente não faz nada');
});

test('o runtime entrega a confirmação da atualização ao conectar (sem isso ninguém sabe que o código novo subiu)', async () => {
  const runtime = await fs.readFile(path.join(__dirname, '../src/runtime.js'), 'utf8');
  const hook = runtime.indexOf("deliverRestartNotice(currentSocket)");
  assert.ok(hook > 0, 'runtime.js precisa chamar deliverRestartNotice');
  assert.ok(hook > runtime.indexOf("type: 'lobo:ready'") && hook < runtime.indexOf('await announceOnline('), 'depois de pronto e antes dos avisos de entrada');
});

test('o status não fica preso quando o GitHub não responde', async t => {
  const f = await fixture(t), warnings = [];
  const service = new UpdateService({ root: f.root, head: () => new Promise(() => {}), remoteTimeoutMs: 20, logger: { warn: (...args) => warnings.push(args) } });
  const started = Date.now();
  assert.equal(await service.remote(), null);
  assert.ok(Date.now() - started < 2000);
  assert.equal(warnings[0][0].code, 'REMOTE_HEAD_TIMEOUT');
});

test('falha sem código na consulta ao GitHub: WhatsApp, relatório e diagnóstico dizem o motivo real (filtrado)', async t => {
  const f = await fixture(t, { beforeSnapshot: () => { throw new Error('Manifesto de atualização inválido.'); } });
  await assert.rejects(f.service.update('bot'), error => error.code === 'UPDATE_FAILED' &&
    /^Etapa: consulta ao GitHub\. Código: UPDATE_FAILED\. Detalhe: Manifesto de atualização inválido\. Não consegui concluir esta etapa\. Os arquivos anteriores foram preservados\.$/.test(error.message), 'a mensagem do WhatsApp traz o detalhe uma vez só, sem ponto duplicado');
  const report = JSON.parse(await f.read('updates/last-report.json'));
  assert.equal(report.detail, 'Manifesto de atualização inválido.'); assert.equal(report.stage, 'consulta ao GitHub');
  assert.equal(JSON.parse(await f.read('updates/last-error.json')).detail, 'Manifesto de atualização inválido.');
  const { report: seen } = await new UpdateService({ root: f.root, head: async () => null, bootSha: null, logger: { warn() {} } }).diagnostic();
  assert.equal(seen.detail, 'Manifesto de atualização inválido.', 'o diagnóstico (WhatsApp e painel) lê o mesmo relatório');
  const { diagnosisLines } = require('../src/commands/update');
  assert.ok(diagnosisLines({ report: seen, tests: null, status: null }).some(line => line.includes('Detalhe:') && line.includes('Manifesto de atualização inválido.')));
  assert.equal(await f.read('src/index.js'), 'old code'); await f.preserved();
});

// ── seção 17: espaço em disco (a atualização falha cedo e com o motivo, sem apagar nada que não seja do próprio bot) ──
const MB = 1024 * 1024;
test('os testes de atualização não dependem do disco livre do servidor; a atualização de verdade usa o disco real', async t => {
  const f = await fixture(t);
  assert.ok(f.service.freeSpace(f.root) >= 192 * MB, 'no teste o serviço vê espaço de sobra, mesmo numa hospedagem quase cheia');
  assert.equal(new UpdateService({ root: f.root }).freeSpace, require('../src/utils/safe-os').freeSpace, 'fora dos testes a guarda mede o disco real');
});

test('pouco espaço livre: para antes de baixar, com DISK_SPACE_LOW, sem alterar nem apagar nada do servidor', async t => {
  const f = await fixture(t, { service: { freeSpace: () => 50 * MB } });
  let downloads = 0; const original = f.service.snapshot;
  f.service.snapshot = async () => { downloads++; return original(); };
  await f.put('updates/backup-20260101-000000/release.json', '{"saved":[]}');
  await assert.rejects(f.service.update('bot'), error => {
    assert.equal(error.code, 'DISK_SPACE_LOW');
    assert.match(error.message, /50 MB livres/); assert.match(error.message, /Nada foi alterado nem apagado/);
    return true;
  });
  assert.equal(downloads, 0, 'nem consultou o GitHub');
  assert.equal(await f.read('src/index.js'), 'old code'); await f.preserved();
  assert.equal(await f.read('updates/backup-20260101-000000/release.json'), '{"saved":[]}', 'backup intacto');
  const saved = JSON.parse(await f.read('updates/last-report.json'));
  assert.equal(saved.ok, false); assert.equal(saved.code, 'DISK_SPACE_LOW'); assert.match(saved.reason, /Falta espaço em disco/);
  assert.ok(Number.isFinite(saved.diskFreeMb), 'o relatório mostra o espaço livre medido');
});

test('com pouco espaço, apaga só sobras do próprio bot (stage antigo) e segue; sessão, banco, .env e backups ficam', async t => {
  const f = await fixture(t);
  const stale = path.join(f.root, 'updates', 'stage-interrompida');
  await f.put('updates/stage-interrompida/lixo.bin', 'x'.repeat(2048));
  await f.put('updates/backup-20260101-000000/release.json', '{"saved":[]}');
  f.service.freeSpace = () => fsSync.existsSync(stale) ? 20 * MB : 5000 * MB;
  const result = await f.service.update('bot');
  assert.ok(result.backup);
  assert.equal(fsSync.existsSync(stale), false, 'a sobra de uma tentativa interrompida foi limpa');
  assert.equal(await f.read('src/index.js'), 'new code'); await f.preserved();
  assert.equal(await f.read('updates/backup-20260101-000000/release.json'), '{"saved":[]}');
});

test('pasta temporária do sistema cheia: os testes usam uma pasta dentro da instalação (e só então)', async t => {
  const f = await fixture(t, { sameDependencies: true, service: { tempDir: () => '/pasta-temporaria-pequena', freeSpace: dir => dir === '/pasta-temporaria-pequena' ? 10 * MB : 5000 * MB } });
  await f.service.update('bot');
  const testCall = f.calls.find(call => call.args[0] === 'test');
  assert.match(testCall.settings.env.TMPDIR, /updates[\\/]stage-[^\\/]+[\\/]\.tmp$/);
  assert.equal(testCall.settings.env.TMP, testCall.settings.env.TMPDIR);
  const normal = await fixture(t, { sameDependencies: true, service: { freeSpace: () => 5000 * MB } });
  await normal.service.update('bot');
  assert.doesNotMatch(String(normal.calls.find(call => call.args[0] === 'test').settings.env.TMPDIR), /stage-/, 'com espaço, a pasta temporária do sistema continua valendo');
});

test('sem espaço nem na pasta temporária nem na de preparo: falha nomeando o motivo antes de rodar os testes', async t => {
  const f = await fixture(t, { sameDependencies: true, service: { tempDir: () => '/pasta-temporaria-pequena', freeSpace: dir => /stage-/.test(dir) || dir === '/pasta-temporaria-pequena' ? 10 * MB : 5000 * MB } });
  await assert.rejects(f.service.update('bot'), error => error.code === 'DISK_SPACE_LOW' && /para os testes/.test(error.message));
  assert.equal(f.calls.some(call => call.args[0] === 'test'), false, 'não chegou a rodar a suíte');
  assert.equal(await f.read('src/index.js'), 'old code'); await f.preserved();
});

test('instalar dependências exige bastante espaço: avisa antes do npm ci, não no meio dele', async t => {
  const f = await fixture(t, { service: { freeSpace: dir => /stage-/.test(dir) ? 300 * MB : 5000 * MB } });
  await assert.rejects(f.service.update('bot'), error => error.code === 'DISK_SPACE_LOW' && /instalar as dependências/.test(error.message));
  assert.equal(f.calls.some(call => call.args[0] === 'ci'), false);
  assert.equal(await f.read('node_modules/old-marker'), 'old dependency', 'dependências instaladas intactas');
});

test('teste reprovado por ENOSPC vira DISK_SPACE_LOW (defeito do servidor, não do código) e o diagnóstico diz o espaço livre', async t => {
  const report = { ok: false, exitCode: 1, signal: null, concurrency: 2, durationMs: 4000, memory: { limitMb: 512 }, counts: { pass: 9, fail: 1 },
    failed: [{ file: 'test/ghost-player.test.js', name: 'x', line: 5, message: "ENOSPC: no space left on device, copyfile '<raiz>/src/a.js' -> '<tmp>/lobo-x/src/a.js'" }], unfinished: [] };
  const f = await failingTests(t, { report, error: { code: 1, stdout: '', stderr: '' } });
  await assert.rejects(f.service.update('bot'), error => error.code === 'DISK_SPACE_LOW' && /Libere espaço/.test(error.message));
  const saved = JSON.parse(await f.read('updates/last-report.json'));
  assert.equal(saved.code, 'DISK_SPACE_LOW'); assert.equal(saved.stage, 'testes críticos');
  const { diagnosisLines } = require('../src/commands/update');
  const text = diagnosisLines({ report: saved, tests: null, status: {}, remote: {} }).join('\n');
  assert.match(text, /DISK_SPACE_LOW/); assert.match(text, /Espaço livre/);
});

test('limpeza segura: só apaga pastas lobo-* e stage-* antigas, nunca link simbólico, sessão ou backup', async t => {
  const { cleanOwnTemporaries, pruneLogs, freeSpace } = require('../src/utils/safe-os');
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-limpeza-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const tmp = path.join(base, 'tmp'), updates = path.join(base, 'updates'), logs = path.join(base, 'logs'), outside = path.join(base, 'fora');
  for (const dir of [tmp, updates, logs, outside]) await fs.mkdir(dir, { recursive: true });
  const old = new Date(Date.now() - 3 * 3600_000);
  for (const [dir, name] of [[tmp, 'lobo-ghost-velho'], [tmp, 'lobo-ghost-novo'], [tmp, 'outro-programa'], [updates, 'stage-velho'], [updates, 'backup-20260101-000000']]) {
    await fs.mkdir(path.join(dir, name)); await fs.writeFile(path.join(dir, name, 'a.txt'), 'dado');
  }
  await fs.writeFile(path.join(outside, 'precioso.txt'), 'não apagar');
  await fs.symlink(outside, path.join(tmp, 'lobo-link'));
  for (const name of ['lobo-ghost-velho', 'outro-programa']) await fs.utimes(path.join(tmp, name), old, old);
  await fs.utimes(path.join(tmp, 'lobo-link'), old, old).catch(() => {});
  const removed = cleanOwnTemporaries({ tmp, updates, staleStages: true });
  assert.deepEqual(removed.sort(), ['lobo-ghost-velho', 'stage-velho']);
  assert.ok(fsSync.existsSync(path.join(tmp, 'lobo-ghost-novo')), 'recente: fica');
  assert.ok(fsSync.existsSync(path.join(tmp, 'outro-programa')), 'não é do bot: fica');
  assert.ok(fsSync.existsSync(path.join(updates, 'backup-20260101-000000')), 'backup: fica');
  assert.ok(fsSync.existsSync(path.join(outside, 'precioso.txt')), 'o link simbólico nunca é seguido');
  assert.deepEqual(cleanOwnTemporaries({ tmp, updates }), [], 'sem staleStages as pastas stage-* não são tocadas');

  // logs: apaga só os diários antigos e gira o error.log grande
  const oldLog = path.join(logs, 'lobo-2020-01-01.log'), freshLog = path.join(logs, 'lobo-2099-01-01.log');
  await fs.writeFile(oldLog, 'x'); await fs.writeFile(freshLog, 'y'); await fs.utimes(oldLog, old.getTime() / 1000 - 40 * 86400, old.getTime() / 1000 - 40 * 86400);
  await fs.writeFile(path.join(logs, 'error.log'), Buffer.alloc(6 * MB, 65)); await fs.writeFile(path.join(logs, 'notas.txt'), 'meu texto');
  const result = pruneLogs(logs);
  assert.deepEqual(result.removed, ['lobo-2020-01-01.log']); assert.deepEqual(result.rotated, ['error.log']);
  assert.equal((await fs.stat(path.join(logs, 'error.log'))).size, 0); assert.equal((await fs.stat(path.join(logs, 'error.log.1'))).size, 6 * MB);
  assert.ok(fsSync.existsSync(freshLog) && fsSync.existsSync(path.join(logs, 'notas.txt')), 'o que não é log do bot não é tocado');
  assert.ok(freeSpace(base) > 0); assert.equal(freeSpace(path.join(base, 'nao-existe')), null);
});

// ── espaço em disco: backup só do que muda, retenção de backups e logs, relatório e limpeza segura ──
// Nada aqui cria arquivo grande: na hospedagem estes testes rodam numa pasta temporária pequena (a da Bronxys tem ~100 MB).
const { createHealth, keepBackups, backupPlan } = require('../src/updater/health');
const { libraryWaste, SPACE } = require('../src/updater/service');
const stamp = offset => `backup-${String(1797000000000 + offset)}-${'0'.repeat(8)}-0000-4000-8000-${String(offset).padStart(12, '0')}`;

test('atualização: só o que muda entra no backup e é regravado; arquivo local alterado é reparado; o rollback volta certo', async t => {
  const f = await fixture(t, { sameDependencies: true, contents: { 'src/same.js': 'igual', 'src/mexido.js': 'oficial' } });
  await f.put('src/same.js', 'igual'); await fs.chmod(path.join(f.root, 'src/same.js'), 0o644);
  await f.put('src/mexido.js', 'alterado à mão');
  const before = await fs.stat(path.join(f.root, 'src/same.js'));
  const result = await f.service.update('bot');
  assert.equal(result.totalFiles, 7);
  assert.equal(result.changedFiles, 6, 'package.json, lockfile, index, bootstrap, check-startup e o arquivo mexido; o igual fica de fora');
  assert.equal(await f.read(`updates/${result.backup}/src/index.js`), 'old code');
  assert.equal(await f.read(`updates/${result.backup}/src/mexido.js`), 'alterado à mão', 'o arquivo alterado no servidor entra no backup');
  await assert.rejects(f.read(`updates/${result.backup}/src/same.js`), { code: 'ENOENT' }, 'arquivo igual não é copiado');
  assert.equal(await f.read('src/mexido.js'), 'oficial', 'reaplicar repara o arquivo alterado');
  const after = await fs.stat(path.join(f.root, 'src/same.js'));
  assert.equal(after.ino, before.ino, 'arquivo igual não é regravado'); assert.equal(after.mtimeMs, before.mtimeMs);
  const state = JSON.parse(await f.read('updates/state.json'));
  assert.ok(state.files.includes('src/same.js'), 'o registro da versão continua listando todos os arquivos');
  const release = JSON.parse(await f.read(`updates/${result.backup}/release.json`));
  assert.deepEqual(release.saved.map(item => item.name).sort(), ['package-lock.json', 'package.json', 'scripts/check-startup.js', 'src/bootstrap.js', 'src/index.js', 'src/mexido.js']);
  // A versão nova cai três vezes no período de saúde: volta exatamente o que foi trocado.
  const health = createHealth(f.root); health.ready();
  assert.equal(health.crash(), false); assert.equal(health.crash(), false); assert.equal(health.crash(), true);
  assert.equal(await f.read('src/index.js'), 'old code'); assert.equal(await f.read('src/mexido.js'), 'alterado à mão');
  assert.equal(await f.read('src/same.js'), 'igual'); await f.preserved();
});

test('backup dos dados: confere o espaço antes de copiar; sem espaço, para sem trocar nada e sem deixar backup', async t => {
  const f = await fixture(t, { sameDependencies: true, service: { freeSpace: () => 100 * MB } });
  f.service._protectedBytes = async () => 70 * MB; // finge sessão e dados grandes sem criar arquivo grande
  await assert.rejects(f.service.update('bot'), error => {
    assert.equal(error.code, 'DISK_SPACE_LOW');
    assert.match(error.message, /para o backup dos dados e da sessão \(70 MB\): há 100 MB livres e preciso de cerca de 102 MB/);
    assert.match(error.message, /Nada foi alterado nem apagado/);
    return true;
  });
  assert.ok(f.calls.some(call => call.args[0] === 'test'), 'a conta do backup vem depois dos testes, com o tamanho real dos dados');
  assert.deepEqual((await fs.readdir(path.join(f.root, 'updates'))).filter(name => /^(?:backup|stage)-/.test(name)), []);
  assert.equal(await f.read('src/index.js'), 'old code'); await f.preserved();
  assert.equal(JSON.parse(await f.read('updates/last-report.json')).stage, 'backup dos dados e sessão');
  assert.ok(SPACE.start < 192 * MB && SPACE.tmp < 96 * MB, 'o começo da atualização pede menos que antes; o backup tem conta própria');
});

test('backup dos dados que falha no meio não deixa pasta de backup pela metade', async t => {
  const f = await fixture(t, { sameDependencies: true });
  const dataBackup = require('../src/updater/data-backup'), original = dataBackup.backupData;
  t.after(() => { dataBackup.backupData = original; });
  dataBackup.backupData = async (root, destination) => {
    await fs.mkdir(destination, { recursive: true }); await fs.writeFile(path.join(destination, 'parcial'), 'x');
    throw Object.assign(Error('falhou no meio da cópia'), { code: 'EIO' });
  };
  await assert.rejects(f.service.update('bot'));
  assert.deepEqual((await fs.readdir(path.join(f.root, 'updates'))).filter(name => name.startsWith('backup-')), []);
  assert.equal(await f.read('src/index.js'), 'old code'); await f.preserved();
});

// O padrão (2) vale quando UPDATE_KEEP_BACKUPS não está definido: o teste não depende do ambiente de quem roda.
function defaultKeep(t) { const saved = process.env.UPDATE_KEEP_BACKUPS; delete process.env.UPDATE_KEEP_BACKUPS; t.after(() => { if (saved !== undefined) process.env.UPDATE_KEEP_BACKUPS = saved; }); }

test('retenção: ficam os 2 backups mais novos e o da versão instalada; dependências antigas saem; atalho e outras pastas ficam', async t => {
  defaultKeep(t);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-retencao-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const updates = path.join(root, 'updates'), outside = path.join(root, 'fora');
  await fs.mkdir(outside, { recursive: true }); await fs.writeFile(path.join(outside, 'precioso.txt'), 'não apagar');
  const names = [0, 1, 2, 3, 4].map(stamp);
  for (const name of names) await fs.mkdir(path.join(updates, name, 'protected-data'), { recursive: true });
  for (const name of [names[3], names[4]]) { await fs.mkdir(path.join(updates, name, 'node_modules/x'), { recursive: true }); await fs.writeFile(path.join(updates, name, 'node_modules/x/index.js'), 'antigo'); }
  // A data da pasta muda quando algo sai de dentro dela: a ordem vem do nome (hora da criação).
  const ancient = new Date('2020-01-01T00:00:00Z'); await fs.utimes(path.join(updates, names[4]), ancient, ancient);
  await fs.symlink(outside, path.join(updates, stamp(9)));
  await fs.mkdir(path.join(updates, 'meus-arquivos')); await fs.writeFile(path.join(updates, 'meus-arquivos/nota.txt'), 'meu');
  await fs.writeFile(path.join(updates, 'state.json'), JSON.stringify({ backup: names[0] }));
  await fs.writeFile(path.join(updates, 'pending-release.json'), JSON.stringify({ backup: names[4], readyAt: 1 }));
  assert.equal(backupPlan(root).modules.includes(names[4]), false, 'versão em teste: as dependências antigas dela ficam');
  const health = createHealth(root, { now: () => 10 ** 13 });
  assert.equal(health.confirm(), true);
  const left = (await fs.readdir(updates)).filter(name => name.startsWith('backup-')).sort();
  assert.deepEqual(left, [names[0], names[3], names[4], stamp(9)].sort(), 'os 2 mais novos, o da versão instalada e o atalho');
  for (const name of [names[3], names[4]]) assert.equal(fsSync.existsSync(path.join(updates, name, 'node_modules')), false);
  assert.ok(fsSync.existsSync(path.join(outside, 'precioso.txt')) && fsSync.existsSync(path.join(updates, 'meus-arquivos/nota.txt')));
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(updates, 'health.json'), 'utf8')).cleaned, { backups: 2, modules: 2 });
  assert.deepEqual([keepBackups({}), keepBackups({ UPDATE_KEEP_BACKUPS: '1' }), keepBackups({ UPDATE_KEEP_BACKUPS: '9' }), keepBackups({ UPDATE_KEEP_BACKUPS: '0' }), keepBackups({ UPDATE_KEEP_BACKUPS: 'x' })], [2, 1, 5, 1, 2]);
  // Registro ilegível de versão em teste: não dá para saber qual backup está em uso, então nada sai.
  await fs.writeFile(path.join(updates, 'pending-release.json'), '{quebrado');
  const unsure = backupPlan(root, { keep: 1 });
  assert.equal(unsure.uncertain, true); assert.deepEqual([unsure.remove, unsure.modules], [[], []]);
});

test('pouco espaço no começo: limpa por etapas (sobras → dependências antigas → backups além do mais novo) e para assim que dá', async t => {
  defaultKeep(t);
  const f = await fixture(t, { sameDependencies: true });
  const old = path.join(f.root, 'updates', stamp(1)), newest = path.join(f.root, 'updates', stamp(2));
  await f.put(`updates/${stamp(1)}/node_modules/x/index.js`, 'antigo'); await f.put(`updates/${stamp(2)}/release.json`, '{"saved":[]}');
  await f.put('updates/state.json', JSON.stringify({ version: '3.3.0', backup: stamp(2), files: ['src/index.js'] }));
  f.service.freeSpace = () => fsSync.existsSync(path.join(old, 'node_modules')) ? 50 * MB : 5000 * MB;
  await f.service.update('bot');
  assert.equal(fsSync.existsSync(path.join(old, 'node_modules')), false, 'as dependências antigas guardadas saíram');
  assert.ok(fsSync.existsSync(old) && fsSync.existsSync(newest), 'só isso bastou: os backups continuam');
  await f.preserved();

  const g = await fixture(t, { sameDependencies: true });
  await g.put(`updates/${stamp(1)}/protected-data/x`, 'velho'); await g.put(`updates/${stamp(2)}/release.json`, '{"saved":[]}');
  await g.put('updates/state.json', JSON.stringify({ version: '3.3.0', backup: stamp(2), files: ['src/index.js'] }));
  g.service.freeSpace = () => fsSync.existsSync(path.join(g.root, 'updates', stamp(1))) ? 50 * MB : 5000 * MB;
  const result = await g.service.update('bot');
  assert.equal(fsSync.existsSync(path.join(g.root, 'updates', stamp(1))), false, 'o backup antigo saiu');
  assert.ok(fsSync.existsSync(path.join(g.root, 'updates', stamp(2))), 'o mais novo (da versão instalada) fica');
  assert.ok(fsSync.existsSync(path.join(g.root, 'updates', result.backup)), 'e a atualização criou o dela');
  await g.preserved();
});

test('logs: um arquivo por dia, girado acima do limite; na virada do dia saem os velhos e o total cabe no teto', async t => {
  const { rotatingLog, pruneLogs } = require('../src/utils/safe-os');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-logs-dia-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const day = 86_400_000, start = Date.parse('2026-12-20T12:00:00Z');
  const ancient = (start - 30 * day) / 1000;
  await fs.writeFile(path.join(dir, 'lobo-2026-11-01.log'), 'velho'); await fs.utimes(path.join(dir, 'lobo-2026-11-01.log'), ancient, ancient);
  let now = start;
  const open = file => ({ write: data => fsSync.appendFileSync(file, data), end() {} });
  const log = rotatingLog(dir, { maxBytes: 50, now: () => now, open });
  log.write('a'.repeat(30) + '\n'); log.write('b'.repeat(30) + '\n'); log.write('c'.repeat(10) + '\n');
  assert.equal(await fs.readFile(path.join(dir, 'lobo-2026-12-20.log.1'), 'utf8'), 'a'.repeat(30) + '\n' + 'b'.repeat(30) + '\n', 'passou do limite: virou .1');
  assert.equal(await fs.readFile(path.join(dir, 'lobo-2026-12-20.log'), 'utf8'), 'c'.repeat(10) + '\n');
  assert.equal(fsSync.existsSync(path.join(dir, 'lobo-2026-11-01.log')), false, 'na abertura do dia, o diário de 30 dias atrás saiu');
  now += day; log.write('dia novo\n');
  assert.equal(await fs.readFile(path.join(dir, 'lobo-2026-12-21.log'), 'utf8'), 'dia novo\n');
  assert.equal(log.file, path.join(dir, 'lobo-2026-12-21.log'));
  // Teto total: saem os mais antigos (a cópia .1 do mesmo dia antes), nunca o arquivo em uso.
  const cap = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-logs-teto-'));
  t.after(() => fs.rm(cap, { recursive: true, force: true }));
  for (const [name, size] of [['lobo-2026-12-18.log', 40], ['lobo-2026-12-19.log.1', 40], ['lobo-2026-12-19.log', 40], ['lobo-2026-12-21.log', 40]]) await fs.writeFile(path.join(cap, name), 'x'.repeat(size));
  const preview = pruneLogs(cap, { maxTotalBytes: 90, keep: 'lobo-2026-12-21.log', dryRun: true });
  assert.deepEqual(preview.removed, ['lobo-2026-12-18.log', 'lobo-2026-12-19.log.1']); assert.equal(preview.bytes, 80);
  assert.equal((await fs.readdir(cap)).length, 4, 'dryRun não apaga');
  pruneLogs(cap, { maxTotalBytes: 90, keep: 'lobo-2026-12-21.log' });
  assert.deepEqual((await fs.readdir(cap)).sort(), ['lobo-2026-12-19.log', 'lobo-2026-12-21.log']);
});

// Árvore de bibliotecas de mentira: só o necessário para reconhecer o que esta máquina nunca usa.
async function fakeLibraries(root) {
  const bin = 'node_modules/@imgly/background-removal-node/node_modules/onnxruntime-node/bin/napi-v3';
  for (const name of [`${bin}/linux/x64/onnxruntime_binding.node`, `${bin}/linux/arm64/onnxruntime_binding.node`, `${bin}/darwin/arm64/onnxruntime_binding.node`,
    `${bin}/win32/x64/onnxruntime.dll`, 'node_modules/fluent-ffmpeg/coverage/lcov.info', 'node_modules/pdf-lib/dist/pdf-lib.js', 'node_modules/pdf-lib/cjs/index.js',
    'node_modules/youtubei.js/bundle/browser.js', 'node_modules/youtubei.js/dist/index.js']) {
    await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true }); await fs.writeFile(path.join(root, name), 'x'.repeat(100));
  }
  return bin;
}

test('bibliotecas: só sai o que esta máquina nunca carrega; se a verificação falhar, tudo volta para o lugar', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-bibliotecas-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const bin = await fakeLibraries(root);
  assert.deepEqual(libraryWaste(root, { platform: 'linux', arch: 'x64' }).sort(), [`${bin}/darwin`, `${bin}/linux/arm64`, `${bin}/win32`,
    'node_modules/fluent-ffmpeg/coverage', 'node_modules/pdf-lib/dist', 'node_modules/youtubei.js/bundle'].sort());
  assert.ok(libraryWaste(root, { platform: 'linux', arch: 'riscv64' }).every(name => !name.includes('onnxruntime')), 'sem o binário desta máquina, o onnxruntime não é tocado');
  if (process.platform !== 'linux' || process.arch !== 'x64') return; // o resto usa a plataforma real desta máquina
  const checks = [];
  const failing = new UpdateService({ root, run: async (command, args, settings) => { checks.push(settings.cwd); throw Error('falhou ao carregar'); }, logger: { warn() {} } });
  assert.deepEqual(await failing._trimLibraries(root), { removed: [], bytes: 0, ok: false });
  assert.deepEqual(checks, [root], 'carregou as bibliotecas na própria instalação');
  assert.equal(libraryWaste(root).length, 6, 'tudo voltou para o lugar');
  const passing = new UpdateService({ root, run: async () => ({ stdout: '' }), logger: { warn() {} } });
  const trimmed = await passing._trimLibraries(root);
  assert.equal(trimmed.ok, true); assert.equal(trimmed.removed.length, 6); assert.equal(trimmed.bytes, 6 * 100);
  assert.deepEqual(libraryWaste(root), []);
  for (const name of [`${bin}/linux/x64/onnxruntime_binding.node`, 'node_modules/pdf-lib/cjs/index.js', 'node_modules/youtubei.js/dist/index.js']) assert.ok(fsSync.existsSync(path.join(root, name)), name);
  assert.deepEqual((await fs.readdir(path.join(root, 'updates'))).filter(name => name.startsWith('trim-')), [], 'sem quarentena para trás');
});

test('limpeza segura (!atualizar limpar): prévia não apaga; confirmar apaga só backups velhos, logs velhos, sobras e arquivos de outros sistemas', async t => {
  defaultKeep(t);
  const f = await fixture(t, { sameDependencies: true });
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-limpar-tmp-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  f.service.tempDir = () => tmp;
  f.service.run = async () => ({ stdout: '' }); // verificação das bibliotecas aprovada
  const old = new Date(Date.now() - 30 * 86_400_000), today = `lobo-${new Date().toISOString().slice(0, 10)}.log`;
  for (const n of [1, 2, 3]) await f.put(`updates/${stamp(n)}/protected-data/.env`, 'cópia');
  await f.put(`updates/${stamp(2)}/node_modules/x/index.js`, 'antigo');
  await f.put('updates/state.json', JSON.stringify({ version: '3.3.0', backup: stamp(3), files: [] }));
  await f.put('updates/stage-interrompida/lixo.js', 'sobra');
  await f.put('logs/lobo-2026-01-01.log', 'velho'); await fs.utimes(path.join(f.root, 'logs/lobo-2026-01-01.log'), old, old);
  await f.put(`logs/${today}`, 'hoje'); await f.put('logs/bot.log', 'atual'); await f.put('logs/bot.log.1', 'girado');
  await fs.mkdir(path.join(tmp, 'lobo-media-velha')); await fs.utimes(path.join(tmp, 'lobo-media-velha'), old, old);
  await fs.mkdir(path.join(tmp, 'lobo-media-em-uso'));
  await f.put('storage/autorespostas/audio.opus', 'mídia do grupo');
  const bin = process.platform === 'linux' && process.arch === 'x64' ? await fakeLibraries(f.root) : null;
  const plan = await f.service.cleanupPlan();
  assert.deepEqual(plan.items.backups.map(item => item.name), [stamp(1)]);
  assert.deepEqual(plan.items.modules.map(item => item.name), [stamp(2)]);
  assert.deepEqual(plan.items.logs.map(item => item.name).sort(), ['bot.log.1', 'lobo-2026-01-01.log']);
  assert.deepEqual(plan.items.temporaries.map(item => item.name).sort(), ['lobo-media-velha', 'stage-interrompida']);
  assert.ok(plan.bytes > 0); assert.equal(fsSync.existsSync(path.join(f.root, 'updates', stamp(1))), true, 'a prévia não apaga nada');
  const done = await f.service.cleanup();
  assert.deepEqual([done.backups, done.modules, done.logs, done.temporaries, done.libraries], [1, 1, 2, 2, bin ? 6 : 0]);
  assert.equal(done.bytes, plan.bytes);
  assert.equal(fsSync.existsSync(path.join(f.root, 'updates', stamp(1))), false);
  assert.ok(fsSync.existsSync(path.join(f.root, 'updates', stamp(2), 'protected-data')) && fsSync.existsSync(path.join(f.root, 'updates', stamp(3))), 'ficam os 2 mais novos');
  assert.equal(fsSync.existsSync(path.join(f.root, 'updates', stamp(2), 'node_modules')), false);
  for (const name of [`logs/${today}`, 'logs/bot.log', 'storage/autorespostas/audio.opus', 'node_modules/old-marker']) assert.ok(fsSync.existsSync(path.join(f.root, name)), name);
  assert.ok(fsSync.existsSync(path.join(tmp, 'lobo-media-em-uso')), 'temporário recente (pode estar em uso) fica');
  if (bin) assert.ok(fsSync.existsSync(path.join(f.root, bin, 'linux/x64/onnxruntime_binding.node')));
  assert.equal(fsSync.existsSync(path.join(f.root, 'updates/update.lock')), false, 'a trava foi devolvida');
  await f.preserved();
  assert.deepEqual((await f.service.cleanupPlan()).bytes, 0, 'depois de limpar, não sobra nada para limpar');
});

test('limpeza durante uma atualização é recusada sem apagar nada', async t => {
  let release, started; const ready = new Promise(r => { started = r; }); const gate = new Promise(r => { release = r; });
  const f = await fixture(t, { sameDependencies: true, beforeSnapshot: async () => { started(); await gate; } });
  for (const n of [1, 2, 3]) await f.put(`updates/${stamp(n)}/protected-data/.env`, 'cópia');
  const pending = f.service.update('bot'); await ready;
  await assert.rejects(f.service.cleanup(), { code: 'BUSY' });
  const other = new UpdateService({ ...ROOMY, root: f.root, run: f.run, snapshot: f.snapshot, nodeVersion: '22.23.3', logger: { warn() {} } });
  await assert.rejects(other.cleanup(), { code: 'BUSY' }, 'outra instância também respeita a trava');
  assert.equal(fsSync.existsSync(path.join(f.root, 'updates', stamp(1))), true);
  release(); await pending; await f.preserved();
});

// Na Pterodactyl (Bronxys) a pasta pessoal do sistema é a pasta do bot: o cache do npm (.npm) fica dentro dela.
test('cache do npm na pasta do bot: o relatório mostra, a limpeza apaga só o cache e a atualização usa um cache próprio que não fica', async t => {
  defaultKeep(t);
  const { npmCache } = require('../src/updater/service');
  const f = await fixture(t);
  const cache = ['.npm/_cacache/index-v5/aa/pacote', '.npm/_logs/2026-12-20T00_00_00_000Z-debug-0.log', '.npm/_prebuilds/better-sqlite3.tar.gz'];
  for (const name of cache) await f.put(name, 'x'.repeat(1000));
  await f.put('.npm/_update-notifier-last-checked', '');
  await f.put(`updates/${stamp(1)}/node_modules/x/index.js`, 'antigo'); await f.put(`updates/${stamp(2)}/release.json`, '{"saved":[]}');
  assert.deepEqual(npmCache(f.root), ['.npm/_cacache', '.npm/_logs', '.npm/_prebuilds']);
  const report = await f.service.spaceReport();
  assert.equal(report.groups.npm, 3000); assert.equal(report.groups.other < report.total, true);
  assert.deepEqual(report.plan.items.cache.map(item => [item.name, item.bytes]), [['.npm/_cacache', 1000], ['.npm/_logs', 1000], ['.npm/_prebuilds', 1000]]);

  // Atualização com npm ci: cache dentro da pasta de preparo, apagado depois; o .npm da hospedagem não é tocado (havia espaço).
  let used = null;
  f.service.run = async (command, args, settings) => {
    const at = args.indexOf('--cache');
    if (args[0] === 'ci') { used = at > 0 && path.isAbsolute(String(args[at + 1])) ? args[at + 1] : null; if (used) { await fs.mkdir(path.join(used, '_cacache'), { recursive: true }); await fs.writeFile(path.join(used, '_cacache/pacote'), 'baixado'); } }
    return f.run(command, args, settings);
  };
  await f.service.update('bot');
  assert.ok(used && path.relative(path.join(f.root, 'updates'), used).startsWith('stage-'), 'cache do npm desta atualização fica na pasta de preparo');
  assert.equal(fsSync.existsSync(used), false, 'e não sobra');
  for (const name of cache) assert.ok(fsSync.existsSync(path.join(f.root, name)), name);
  await f.preserved();

  // Pouco espaço numa atualização: o cache do npm sai antes das dependências guardadas e dos backups.
  const g = await fixture(t, { sameDependencies: true });
  for (const name of cache) await g.put(name, 'x'.repeat(1000));
  await g.put(`updates/${stamp(1)}/node_modules/x/index.js`, 'antigo'); await g.put(`updates/${stamp(2)}/release.json`, '{"saved":[]}');
  g.service.freeSpace = () => fsSync.existsSync(path.join(g.root, '.npm/_cacache')) ? 50 * MB : 5000 * MB;
  await g.service.update('bot');
  assert.equal(fsSync.existsSync(path.join(g.root, '.npm/_cacache')), false, 'o cache saiu');
  assert.ok(fsSync.existsSync(path.join(g.root, 'updates', stamp(1), 'node_modules')) && fsSync.existsSync(path.join(g.root, 'updates', stamp(2))), 'e só isso bastou');
  await g.preserved();

  // !atualizar limpar confirmar: só as pastas de cache; o .npm e o resto ficam.
  const done = await f.service.cleanup();
  assert.equal(done.cache, 3);
  for (const name of ['.npm/_cacache', '.npm/_logs', '.npm/_prebuilds']) assert.equal(fsSync.existsSync(path.join(f.root, name)), false, name);
  assert.ok(fsSync.existsSync(path.join(f.root, '.npm/_update-notifier-last-checked')));
  await f.preserved();

  // Atalho (link simbólico) para fora da pasta do bot: nunca é seguido nem apagado.
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-npm-fora-'));
  t.after(() => fs.rm(outside, { recursive: true, force: true }));
  await fs.mkdir(path.join(outside, '_cacache')); await fs.writeFile(path.join(outside, '_cacache/pacote'), 'de outro lugar');
  const h = await fixture(t, { sameDependencies: true });
  await fs.symlink(outside, path.join(h.root, '.npm'), 'dir');
  assert.deepEqual(npmCache(h.root), []);
  assert.equal((await h.service.cleanupPlan()).items.cache.length, 0);
  await h.service.cleanup();
  assert.equal(await fs.readFile(path.join(outside, '_cacache/pacote'), 'utf8'), 'de outro lugar');
});

test('!atualizar espaco e !atualizar limpar: só o dono; a prévia não apaga; confirmar apaga; falta de espaço aponta os comandos', async () => {
  const { createUpdateHandler } = require('../src/commands/update');
  const OWNER = '5543920030769', calls = [], replies = [];
  const plan = { keep: 2, backups: 3, newest: stamp(3), uncertain: false, partial: false, bytes: 376 * MB,
    items: { backups: [{ name: stamp(1), bytes: 40 * MB }], modules: [], temporaries: [], logs: [{ name: 'lobo-2026-01-01.log', bytes: 2 * MB }], libraries: [{ name: 'x', bytes: 108 * MB }], cache: [{ name: '.npm/_cacache', bytes: 226 * MB }] } };
  const service = {
    async spaceReport() { calls.push('espaco'); return { total: 700 * MB, partial: false, free: 90 * MB, tmpFree: 97 * MB, plan,
      groups: { node_modules: 540 * MB, updates: 120 * MB, session: 9 * MB, data: 10 * MB, storage: 8 * MB, logs: 3 * MB, plugins: 0, npm: 226 * MB, git: 0, other: 11 * MB } }; },
    async cleanupPlan() { calls.push('plano'); return plan; },
    async cleanup() { calls.push('limpar'); return { backups: 1, modules: 0, temporaries: 0, logs: 1, libraries: 6, cache: 3, bytes: 376 * MB, librariesChecked: true }; },
    async update() { calls.push('bot'); throw Object.assign(new (require('../src/updater/service').UpdateError)('Falta espaço em disco para preparar a atualização: há 50 MB livres e preciso de cerca de 96 MB. Nada foi alterado nem apagado. Libere espaço e tente de novo.', 'DISK_SPACE_LOW'), {}); },
  };
  const handler = createUpdateHandler({ service, config: { BOT_OWNER: OWNER, PREFIX: '!' }, logger: { error() {} }, restart: { canRestart: () => false } });
  const sock = { user: { id: '5511999999999@s.whatsapp.net' }, signalRepository: { lidMapping: { async getPNForLID() { return null; } } }, async sendMessage(jid, content) { replies.push(content.text); } };
  const send = (args, sender = `${OWNER}@s.whatsapp.net`) => handler(sock, { jid: sender, args, msg: { key: { remoteJid: sender, id: 'k' } } });
  const plain = text => String(text).replace(/[│*_`]/g, '');
  await send(['espaco'], '5511777777777@s.whatsapp.net');
  assert.deepEqual(calls, []); assert.match(replies.at(-1), /exclusivo do dono/);
  await send(['espaço']);
  assert.match(plain(replies.at(-1)), /ESPAÇO EM DISCO[\s\S]*Pasta do bot: 700 MB[\s\S]*Bibliotecas \(node_?modules\): 540 MB[\s\S]*3 backup\(s\)[\s\S]*Cache do npm \(\.npm\): 226 MB[\s\S]*Dá para liberar com segurança: 376 MB → !atualizar limpar[\s\S]*90 MB na pasta do bot • 97 MB na pasta temporária/);
  await send(['limpar']);
  assert.deepEqual(calls, ['espaco', 'plano'], 'a prévia não chama a limpeza');
  assert.match(plain(replies.at(-1)), /1 backup\(s\) antigo\(s\)[\s\S]*40 MB[\s\S]*fica\(m\) o\(s\) 2 mais recente\(s\)[\s\S]*bibliotecas que este servidor nunca usa[\s\S]*108 MB[\s\S]*cache do npm[\s\S]*226 MB[\s\S]*Total: 376 MB[\s\S]*Não mexo em: sessão do WhatsApp, banco e carteira[\s\S]*!atualizar limpar confirmar/);
  await send(['limpar', 'agora']);
  assert.match(replies.at(-1), /COMANDO INVÁLIDO/); assert.equal(calls.includes('limpar'), false);
  await send(['limpar', 'confirmar']);
  assert.equal(calls.at(-1), 'limpar');
  assert.match(plain(replies.at(-1)), /LIMPEZA CONCLUÍDA[\s\S]*Liberado: 376 MB[\s\S]*1 backup\(s\) antigo\(s\) • 6 pasta\(s\)[\s\S]*3 pasta\(s\) do cache do npm[\s\S]*1 log\(s\)[\s\S]*continuam intactos/);
  await send(['bot']);
  assert.match(plain(replies.at(-1)), /Falta espaço[\s\S]*Veja o que ocupa espaço: !atualizar espaco • Para liberar: !atualizar limpar/);
  await send([]);
  assert.match(plain(replies.at(-1)), /!atualizar espaco — O que ocupa o disco[\s\S]*!atualizar limpar — Apagar backups, logs e cache antigos com segurança/);
});

// ── test/update-lock.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { acquireLock, processState } = require('../src/updater/lock');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-update-lock-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'updates'));
  const preserved = { '.env': 'BOT_NAME=fixture', 'sessions/creds.json': '{"fixture":true}', 'data/lobo.db': 'sqlite fixture bytes' };
  for (const [name, value] of Object.entries(preserved)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, value);
  }
  return {
    root, lock: path.join(root, 'updates/update.lock'),
    verifyData() { for (const [name, value] of Object.entries(preserved)) assert.equal(fs.readFileSync(path.join(root, name), 'utf8'), value, name); },
  };
}
function exitedPid() {
  const result = spawnSync(process.execPath, ['-e', ''], { timeout: 10000 });
  assert.equal(result.status, 0); assert.ok(result.pid > 0);
  return result.pid;
}
function putLegacy(file, record) { fs.writeFileSync(file, JSON.stringify(record)); }

test('update lock is atomically published with complete ownership and released', t => {
  const f = fixture(t), lease = acquireLock(f.root, { action: 'bot' });
  assert.ok(fs.statSync(f.lock).isDirectory());
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.lock, 'owner.json'), 'utf8')), lease.record);
  assert.equal(lease.record.pid, process.pid);
  lease.assertOwned();
  assert.throws(() => acquireLock(f.root), { code: 'BUSY' });
  lease.release(); assert.equal(fs.existsSync(f.lock), false); f.verifyData();
});

test('dead legacy updater lock recovers automatically without touching session or database', t => {
  const f = fixture(t); putLegacy(f.lock, { pid: exitedPid(), at: 1 });
  const lease = acquireLock(f.root, { action: 'bot' });
  assert.equal(lease.recovered, true); lease.assertOwned();
  assert.ok(fs.readdirSync(path.dirname(f.lock)).some(name => name.startsWith('retired-lock-')));
  lease.release(); f.verifyData();
});

test('a stale directory owner is recovered and the old complete record remains archived', t => {
  const f = fixture(t); fs.mkdirSync(f.lock);
  const old = { pid: exitedPid(), at: 1, token: 'old-directory-owner' };
  fs.writeFileSync(path.join(f.lock, 'owner.json'), JSON.stringify(old));
  const lease = acquireLock(f.root);
  assert.equal(lease.recovered, true); assert.notDeepEqual(lease.record, old);
  const archive = fs.readdirSync(path.dirname(f.lock)).find(name => name.startsWith('retired-lock-'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(path.dirname(f.lock), archive, 'owner.json'), 'utf8')), old);
  lease.release(); f.verifyData();
});

test('live legacy updater remains busy and its lock is not rewritten', t => {
  const f = fixture(t); putLegacy(f.lock, { pid: process.pid, at: 1 });
  const before = fs.readFileSync(f.lock);
  assert.throws(() => acquireLock(f.root), { code: 'BUSY' });
  assert.deepEqual(fs.readFileSync(f.lock), before); f.verifyData();
});

test('uncertain process permissions are never classified as a dead updater', t => {
  const f = fixture(t); putLegacy(f.lock, { pid: process.pid, at: 1 });
  assert.throws(() => acquireLock(f.root, { probe: () => 'unknown' }), { code: 'BUSY' });
  assert.equal(JSON.parse(fs.readFileSync(f.lock, 'utf8')).pid, process.pid); f.verifyData();
});

for (const [label, bytes] of [
  ['empty', ''], ['truncated', '{"pid":'], ['missing PID', '{}'], ['zero PID', '{"pid":0}'],
  ['negative PID', '{"pid":-2}'], ['string PID', '{"pid":"123"}'],
]) test(`invalid ${label} lock fails closed without removing evidence`, t => {
  const f = fixture(t); fs.writeFileSync(f.lock, bytes);
  assert.throws(() => acquireLock(f.root), { code: 'LOCK_INVALID' });
  assert.equal(fs.readFileSync(f.lock, 'utf8'), bytes); f.verifyData();
});

test('an incomplete directory lock is not silently replaced', t => {
  const f = fixture(t); fs.mkdirSync(f.lock);
  assert.throws(() => acquireLock(f.root), { code: 'LOCK_INVALID' });
  assert.deepEqual(fs.readdirSync(f.lock), []); f.verifyData();
});

test('lock file and updates directory symlinks cannot alter an outside target', t => {
  const f = fixture(t), outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-lock-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  const original = path.join(outside, 'original.json'); putLegacy(original, { pid: exitedPid(), at: 1 });
  const bytes = fs.readFileSync(original);
  fs.symlinkSync(original, f.lock);
  assert.throws(() => acquireLock(f.root), { code: 'LOCK_UNSAFE' });
  assert.deepEqual(fs.readFileSync(original), bytes);
  fs.unlinkSync(f.lock); fs.rmdirSync(path.dirname(f.lock)); fs.symlinkSync(outside, path.dirname(f.lock));
  assert.throws(() => acquireLock(f.root), { code: 'LOCK_UNSAFE' });
  assert.deepEqual(fs.readFileSync(original), bytes); f.verifyData();
});

test('a previous lease cannot remove or claim ownership of a replacement lock', t => {
  const f = fixture(t), previous = acquireLock(f.root);
  fs.renameSync(f.lock, path.join(path.dirname(f.lock), 'old-lease'));
  const replacement = acquireLock(f.root);
  assert.throws(() => previous.assertOwned());
  try { previous.release(); } catch (error) { assert.equal(error.code, 'LOCK_LOST'); }
  replacement.assertOwned();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.lock, 'owner.json'), 'utf8')), replacement.record);
  replacement.release(); f.verifyData();
});

test('process probe distinguishes a running process and a positively exited process', () => {
  assert.equal(processState({ pid: process.pid }), 'alive');
  assert.equal(processState({ pid: exitedPid() }), 'dead');
});

test('Linux process fingerprint detects reused PID and malformed PID remains unknown', t => {
  assert.equal(processState({ pid: -1 }), 'unknown');
  if (!fs.existsSync('/proc/self/stat')) return t.skip('procfs unavailable');
  assert.equal(processState({ pid: process.pid, identity: { boot: 'previous-boot', start: '0' } }), 'dead');
});

function nextMessage(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(Error('child lock contender did not respond')), 10000);
    const onMessage = message => finish(null, message);
    const onError = error => finish(error);
    const onExit = (code, signal) => finish(Error(`lock contender exited before replying (${code}, ${signal})`));
    function finish(error, message) {
      clearTimeout(timer); child.off('message', onMessage); child.off('error', onError); child.off('exit', onExit);
      if (error) reject(error); else resolve(message);
    }
    child.once('message', onMessage); child.once('error', onError); child.once('exit', onExit);
  });
}

test('a contender that sees the stale legacy file replaced by the winner\'s new lease reports BUSY, not LOCK_INVALID', t => {
  const f = fixture(t); putLegacy(f.lock, { pid: exitedPid(), at: 1 });
  const dir = path.dirname(f.lock), realLstat = fs.lstatSync;
  let reads = 0;
  // Reproduz a corrida de forma determinística: a primeira leitura do caminho vê o ARQUIVO antigo; logo depois o vencedor
  // aposenta esse arquivo e publica a trava nova (pasta com owner.json de um processo vivo, este mesmo).
  t.mock.method(fs, 'lstatSync', (target, ...rest) => {
    const info = realLstat.call(fs, target, ...rest);
    if (target === f.lock && ++reads === 1) {
      const winner = path.join(dir, '.lock-ready-winner');
      fs.mkdirSync(winner); fs.writeFileSync(path.join(winner, 'owner.json'), JSON.stringify({ pid: process.pid, at: Date.now(), token: 'winner' }));
      fs.renameSync(f.lock, path.join(dir, 'retired-lock-simulated'));
      fs.renameSync(winner, f.lock);
    }
    return info;
  });
  assert.throws(() => acquireLock(f.root), { code: 'BUSY' });
  t.mock.restoreAll();
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.lock, 'owner.json'), 'utf8')).token, 'winner', 'a trava do vencedor continua intacta');
  f.verifyData();
});

test('a lock that stays incomplete is still reported invalid (the retry only follows a replaced lock)', t => {
  const f = fixture(t); fs.mkdirSync(f.lock);                       // pasta sem owner.json, ninguém a substituindo
  assert.throws(() => acquireLock(f.root), { code: 'LOCK_INVALID' });
  assert.ok(fs.existsSync(f.lock)); f.verifyData();
});

test('two simultaneous processes recover one stale lock without deleting the winning lease', async t => {
  const f = fixture(t); putLegacy(f.lock, { pid: exitedPid(), at: 1 });
  const modulePath = path.resolve(__dirname, '../src/updater/lock');
  const source = `
    const { acquireLock } = require(process.argv[1]);
    let lease;
    process.on('message', message => {
      if (message === 'go') {
        try { lease = acquireLock(process.argv[2]); process.send({ result: 'acquired' }); }
        catch (error) { process.send({ result: error.code || error.message }); }
      } else if (message === 'verify') {
        try { lease.assertOwned(); process.send({ result: 'owned' }); }
        catch (error) { process.send({ result: error.code || error.message }); }
      } else if (message === 'release') {
        if (lease) lease.release(); process.exit(0);
      }
    });
    process.send({ result: 'ready' });
  `;
  const children = [0, 1].map(() => spawn(process.execPath, ['-e', source, modulePath, f.root], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] }));
  t.after(() => { for (const child of children) if (child.exitCode === null) child.kill('SIGKILL'); });
  assert.deepEqual(await Promise.all(children.map(nextMessage)), [{ result: 'ready' }, { result: 'ready' }]);
  const replies = children.map(nextMessage);
  for (const child of children) child.send('go');
  const results = await Promise.all(replies);
  assert.equal(results.filter(x => x.result === 'acquired').length, 1, JSON.stringify(results));
  assert.equal(results.filter(x => x.result === 'BUSY').length, 1, JSON.stringify(results));
  const winner = children[results.findIndex(x => x.result === 'acquired')], verified = nextMessage(winner);
  winner.send('verify'); assert.deepEqual(await verified, { result: 'owned' });
  const exits = children.map(child => new Promise(resolve => child.once('exit', resolve)));
  for (const child of children) child.send('release');
  await Promise.all(exits); assert.equal(fs.existsSync(f.lock), false); f.verifyData();
});
}
