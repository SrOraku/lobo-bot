'use strict';
// Garante que, nos processos de teste, o stdout leva só as molduras do executor do
// `node --test` (ver test/support/stdout-guard.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DefaultDeserializer } = require('node:v8');
const { install, isFrame } = require('./support/stdout-guard');

const GUARD = path.join(__dirname, 'support', 'stdout-guard.js');
const FIXTURE = path.join(__dirname, 'support', 'stdout-noise.fixture.js');

// Roda a fixture do jeito que o executor roda cada arquivo de teste.
function child(args) {
  const result = spawnSync(process.execPath, [...args, FIXTURE], { env: { ...process.env, NODE_TEST_CONTEXT: 'child-v8' }, maxBuffer: 32 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr.toString());
  return result;
}

// Lê o stdout como o executor deveria (tamanho sem sinal) e separa molduras de texto solto.
function split(stdout) {
  const frames = [];
  let loose = 0, offset = 0;
  while (offset < stdout.length) {
    if (stdout[offset] === 0xff && stdout[offset + 1] === 0x0f && offset + 6 <= stdout.length) {
      const end = offset + 6 + stdout.readUInt32BE(offset + 2);
      const deserializer = new DefaultDeserializer(stdout.subarray(offset + 6, end));
      deserializer.readHeader();
      frames.push(deserializer.readValue());
      offset = end;
    } else { loose++; offset++; }
  }
  return { frames, loose };
}

test('o defeito existe: texto com emoji vira tamanho negativo na conta com sinal do executor', () => {
  const text = Buffer.from('  🌹 Migration v1 aplicada');
  const signed = (text[2] << 24 | text[3] << 16 | text[4] << 8 | text[5]) + 6;
  assert.ok(signed < 0, 'é isso que faz o executor ler lixo');
  const plain = Buffer.from('Migration v1 aplicada');
  assert.ok((plain[2] << 24 | plain[3] << 16 | plain[4] << 8 | plain[5]) + 6 > 1e8, 'texto sem acento só faz o executor esperar mais dados');
});

test('sem a proteção, o texto do bot cai no meio das molduras do executor', () => {
  const { stdout } = child([]);
  const { frames, loose } = split(stdout);
  assert.ok(frames.length > 40);
  assert.ok(loose > 1000, `${loose} bytes de texto misturados no canal`);
});

test('com a proteção, o stdout tem só molduras e o texto vai inteiro para o stderr', () => {
  const { stdout, stderr } = child(['--require', GUARD]);
  const { frames, loose } = split(stdout);
  assert.equal(loose, 0, 'nenhum byte fora das molduras');
  assert.equal(frames.filter(item => item.type === 'test:pass').length, 40);
  const text = stderr.toString();
  for (const expected of ['  🌹 Migration v40 "teste" aplicada', '🌹 Verificando banco de dados...', 'ação concluída', 'não é moldura']) assert.ok(text.includes(expected), expected);
});

test('install só age dentro dos processos de teste e uma vez só', () => {
  const written = { out: [], err: [] };
  const stdout = { write(chunk) { written.out.push(chunk); return true; } };
  const stderr = { write(chunk, encoding, callback) { written.err.push([chunk, encoding, callback]); return true; } };
  assert.equal(install({ stdout, stderr, env: {} }), false, 'no processo principal não mexe em nada');
  assert.equal(install({ stdout, stderr, env: { NODE_TEST_CONTEXT: 'child-v8' } }), true);
  assert.equal(install({ stdout, stderr, env: { NODE_TEST_CONTEXT: 'child-v8' } }), false, 'não embrulha duas vezes');
  const frame = Buffer.from([0xff, 0x0f, 0, 0, 0, 0]);
  const done = () => {};
  stdout.write(frame); stdout.write('🌹 texto', 'utf8', done); stdout.write(Buffer.from('buffer de texto'));
  assert.deepEqual(written.out, [frame]);
  assert.deepEqual(written.err.map(([chunk]) => String(chunk)), ['🌹 texto', 'buffer de texto']);
  assert.equal(written.err[0][2], done, 'o callback chega ao stderr');
  assert.equal(isFrame(new Uint8Array()), false); assert.equal(isFrame('\xff'), false);
});

test('o npm test carrega a proteção em todo processo de teste', () => {
  const scripts = require('../package.json').scripts;
  const runner = require('../scripts/run-tests');
  assert.equal(scripts.test, 'node scripts/run-tests.js', 'o npm test passa pelo executor controlado');
  assert.equal(scripts['test:staged'], 'node scripts/run-tests.js --staged');
  assert.match(scripts['test:background'], /^node --test --require \.\/test\/support\/stdout-guard\.js /);
  const args = runner.buildArgs({ files: ['test/a.test.js'], concurrency: 3 });
  assert.deepEqual(args.slice(0, 4), ['--test', '--test-concurrency=3', '--require', './test/support/stdout-guard.js']);
  assert.equal(args.at(-1), 'test/a.test.js');
  // Este arquivo também roda como processo de teste: a proteção tem que estar ativa aqui.
  if (process.env.NODE_TEST_CONTEXT === 'child-v8') assert.equal(process.stdout[Symbol.for('lobo.stdoutGuard')], true, 'rode os testes com npm test');
});

// ── executor do `npm test` (scripts/run-tests.js) ──
const fs = require('node:fs');
const os = require('node:os');
const runner = require('../scripts/run-tests');

function sandbox(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-runner-'));
  process.once('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'test', 'support'), { recursive: true });
  fs.copyFileSync(GUARD, path.join(root, 'test', 'support', 'stdout-guard.js'));
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(root, 'test', name), body);
  return root;
}
// stdio 'ignore': o TAP do executor aninhado não pode cair no canal de molduras do executor que roda este teste.
const capture = () => { const chunks = []; return { stream: { write: chunk => chunks.push(String(chunk)) }, text: () => chunks.join('') }; };

test('executor: os testes recebem só o ambiente do CI, sem segredos do bot', () => {
  const env = runner.testEnvironment({ PATH: '/bin', HOME: '/home/x', LANG: 'pt_BR.UTF-8', BOT_OWNER: '5511999999999', LOBO_LICENSE_KEY: 'segredo', LOBO_API_KEY: 'x',
    GITHUB_TOKEN: 'ghp_x', REDIS_URL: 'redis://x', SERVER_MEMORY: '512', NODE_ENV: 'production', LOBO_TEST_CONCURRENCY: '2', LOBO_NO_GHOST: '1', CI: 'true' });
  assert.deepEqual(Object.keys(env).sort(), ['CI', 'HOME', 'LANG', 'LOBO_API_URL', 'LOBO_LICENSE_KEY', 'LOBO_NO_GHOST', 'LOBO_TEST_CONCURRENCY', 'NODE_ENV', 'PATH']);
  assert.equal(env.NODE_ENV, 'test'); assert.equal(env.LOBO_API_URL, ''); assert.equal(env.LOBO_LICENSE_KEY, '');
  assert.equal(runner.testEnvironment({ PATH: '/bin', BOT_OWNER: '1', LOBO_TEST_KEEP_ENV: '1' }).BOT_OWNER, '1', 'depuração: o ambiente inteiro pode ser mantido de propósito');
});

test('executor: a concorrência acompanha a memória do servidor, não só os núcleos', () => {
  const GB = 1024 ** 3;
  assert.equal(runner.pickConcurrency({ env: {}, cpus: 32, memory: 64 * GB }), 8, 'teto de 8');
  assert.equal(runner.pickConcurrency({ env: {}, cpus: 32, memory: 1 * GB }), 3, '1 GB só comporta 3 processos de teste');
  assert.equal(runner.pickConcurrency({ env: {}, cpus: 32, memory: 256 * 1024 * 1024 }), 1, 'pouca memória: um por vez');
  assert.equal(runner.pickConcurrency({ env: {}, cpus: 2, memory: 64 * GB }), 1, 'sempre deixa um núcleo livre');
  assert.equal(runner.pickConcurrency({ env: { LOBO_TEST_CONCURRENCY: '5' }, cpus: 1, memory: 1 }), 5, 'o dono pode forçar');
  assert.equal(runner.pickConcurrency({ env: { LOBO_TEST_CONCURRENCY: 'abc' }, cpus: 4, memory: 64 * GB }), 3, 'valor inválido é ignorado');
  assert.ok(runner.memoryLimit({ SERVER_MEMORY: '300' }) <= 300 * 1024 * 1024, 'o limite do painel Pterodactyl vale');
});

test('executor: o relatório vai para updates/ quando roda dentro da pasta de preparo do atualizador', () => {
  const stage = path.join(path.sep, 'srv', 'updates', 'stage-abc');
  assert.equal(runner.defaultReportFile(stage, {}), path.join(path.sep, 'srv', 'updates', 'last-test-report.json'));
  assert.equal(runner.defaultReportFile(path.join(path.sep, 'srv', 'bot'), {}), null, 'fora do atualizador não grava nada sozinho');
  assert.equal(runner.defaultReportFile(stage, { LOBO_TEST_REPORT: 'out/r.json' }), path.resolve('out/r.json'));
});

test('executor: mensagens de erro saem sem caminhos da máquina nem segredos', () => {
  const text = runner.clean(`falhou em ${process.cwd()}/src/a.js token=abc123 senha: 9999\nsegunda linha\nterceira\nquarta`);
  assert.ok(!text.includes(process.cwd())); assert.ok(text.includes('<raiz>/src/a.js'));
  assert.ok(!/abc123|9999/.test(text)); assert.ok(!text.includes('quarta'), 'só as primeiras linhas');
  assert.ok(runner.clean('x'.repeat(2000)).length <= 300);
  assert.equal(runner.clean('Expected values to be strictly equal:\n\n2 !== 3\n'), 'Expected values to be strictly equal: ⏎ 2 !== 3', 'linhas em branco não viram ruído');
  assert.match(runner.stderrReason('Error: ENOENT: no such file or directory, open \'docs/X.md\'\n    at read (node:fs:1)\nNode.js v24.0.0'), /^Error: ENOENT/);
  assert.match(runner.stderrReason(''), /encerrado de repente/);
});

test('executor: relatório e resumo dizem exatamente o que falhou', () => {
  const lines = [{ t: 'e', f: 'test/a.test.js', ms: 40 }, { t: 'fail', file: 'test/a.test.js', name: 'soma', line: 7, kind: 'testCodeFailure', message: '1 !== 2' },
    { t: 'fail', file: 'test/b.test.js', name: 'test/b.test.js', kind: 'testCodeFailure', message: 'Error: ENOENT docs/X.md' }, { t: 'counts', counts: { pass: 9, fail: 2 } }, 'lixo que não é json'];
  const parsed = runner.parseEvents(lines.map(item => typeof item === 'string' ? item : JSON.stringify(item)).join('\n'));
  assert.equal(parsed.failed.length, 2); assert.equal(parsed.counts.pass, 9);
  const report = runner.buildReport({ parsed, code: 1, signal: null, timedOut: false, startedAt: 0, finishedAt: 5000, concurrency: 2, memory: 512 * 1024 * 1024,
    cgroupBefore: { oomKills: 0 }, cgroupAfter: { oomKills: 1, peakBytes: 400 * 1024 * 1024 } });
  assert.equal(report.ok, false); assert.equal(report.exitCode, 1); assert.equal(report.suspectedMemoryKill, true); assert.equal(report.oomKills, 1); assert.equal(report.memory.cgroupPeakMb, 400);
  const text = runner.summary(report, 'updates/last-test-report.json');
  for (const expected of ['REPROVADO', 'test/a.test.js:7 › soma — 1 !== 2', 'test/b.test.js — Error: ENOENT docs/X.md', 'falta de memória', 'LOBO_TEST_CONCURRENCY=1', 'updates/last-test-report.json']) assert.ok(text.includes(expected), expected);
  const ok = runner.buildReport({ parsed: runner.parseEvents(''), code: 0, signal: null, timedOut: false, startedAt: 0, finishedAt: 1000, concurrency: 1, memory: 1 << 30 });
  assert.equal(ok.ok, true); assert.equal(ok.suspectedMemoryKill, false); assert.match(runner.summary(ok), /APROVADO/);
});

test('executor: suíte que passa gera relatório aprovado e código 0', async () => {
  const root = sandbox({ 'a.test.js': "require('node:test')('ok', () => {}); console.log('🌹 texto com emoji no meio');" });
  const out = capture(), reportFile = path.join(root, 'out', 'r.json');
  const { report, exitCode } = await runner.runSuite({ root, env: { PATH: process.env.PATH }, files: ['test/a.test.js'], concurrency: 1, reportFile, out: out.stream, stdio: 'ignore' });
  assert.equal(exitCode, 0); assert.equal(report.ok, true); assert.equal(report.counts.pass, 1);
  assert.equal(JSON.parse(fs.readFileSync(reportFile, 'utf8')).ok, true);
  assert.equal(fs.statSync(reportFile).mode & 0o077, 0, 'relatório só do dono do servidor');
  assert.match(out.text(), /APROVADO/);
});

test('executor: aponta o teste que falhou, o motivo e o arquivo que nem carregou', async () => {
  const root = sandbox({
    'a.test.js': "const t = require('node:test'); const assert = require('node:assert'); t('conta errada', () => assert.equal(1 + 1, 3)); t('conta certa', () => {});",
    'b.test.js': "require('node:fs').readFileSync('/nao/existe/docs.md');",
    'c.test.js': "require('node:test')('ok', () => {});",
    'd.test.js': "process.kill(process.pid, 'SIGKILL');",
  });
  const out = capture(), reportFile = path.join(root, 'r.json');
  const { report, exitCode } = await runner.runSuite({ root, env: { PATH: process.env.PATH }, files: ['test/a.test.js', 'test/b.test.js', 'test/c.test.js', 'test/d.test.js'], concurrency: 2, reportFile, out: out.stream, stdio: 'ignore' });
  assert.notEqual(exitCode, 0); assert.equal(report.ok, false);
  const byFile = Object.fromEntries(report.failed.map(item => [item.file, item]));
  assert.equal(byFile['test/a.test.js'].name, 'conta errada'); assert.ok(byFile['test/a.test.js'].line > 0);
  assert.match(byFile['test/b.test.js'].message, /ENOENT/, 'o motivo real, não só "test failed"');
  assert.ok(!report.failed.some(item => item.file === 'test/c.test.js'));
  assert.match(byFile['test/d.test.js'].message, /encerrado de repente/, 'processo morto pelo sistema (memória) aparece com nome');
  assert.match(out.text(), /✖ test\/a\.test\.js:\d+ › conta errada/);
  assert.ok(!out.text().split('\n').filter(line => line.includes('✖')).join('\n').includes(root), 'sem caminhos da máquina nas falhas');
  assert.equal(JSON.parse(fs.readFileSync(reportFile, 'utf8')).failed.length, report.failed.length);
});

test('executor: teste travado é encerrado no prazo e apontado pelo nome', { timeout: 60_000 }, async () => {
  const root = sandbox({
    'ok.test.js': "require('node:test')('ok', () => {});",
    'hang.test.js': "require('node:test')('trava', () => new Promise(() => {})); setInterval(() => {}, 1000);",
  });
  const out = capture();
  const { report, exitCode } = await runner.runSuite({ root, env: { PATH: process.env.PATH }, files: ['test/ok.test.js', 'test/hang.test.js'], concurrency: 2, reportFile: null, deadlineMs: 2500, out: out.stream, stdio: 'ignore' });
  assert.equal(exitCode, 124); assert.equal(report.timedOut, true); assert.equal(report.ok, false);
  if (process.platform === 'linux') assert.deepEqual(report.unfinished, ['test/hang.test.js']);
  assert.match(out.text(), /Tempo esgotado/);
});

test('executor: a pasta de preparo só tem os arquivos que o atualizador instala', () => {
  const { stage, base, copied, gitParent } = runner.stageFromTree();
  try {
    // mesmo desenho do atualizador (<instalação>/updates/stage-*), dentro de uma cópia git como na hospedagem
    assert.equal(path.relative(base, stage), path.join('updates', 'stage-ci'));
    if (gitParent) assert.ok(fs.existsSync(path.join(base, '.git')), 'a instalação na hospedagem é uma cópia git');
    assert.ok(copied.includes('package.json') && copied.includes('scripts/run-tests.js') && copied.includes('src/updater/service.js'));
    assert.ok(!fs.existsSync(path.join(stage, 'docs')), 'docs/ não é instalado pelo atualizador');
    assert.ok(!fs.existsSync(path.join(stage, '.github')));
    assert.ok(fs.lstatSync(path.join(stage, 'node_modules')).isSymbolicLink());
    const { managedPath } = require('../src/updater/source');
    assert.ok(copied.every(managedPath));
    const env = runner.stagedEnvironment({ CI: 'true', PATH: '/bin' });
    assert.deepEqual(env, { PATH: '/bin' }, 'o servidor não define CI: o modo preparado também não');
    assert.equal(runner.testEnvironment(env).CI, undefined);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

// Regressão da falha na hospedagem: em contêiner com uid numérico não há HOME nem entrada no /etc/passwd e os.homedir() LANÇA
// erro (uv_os_homedir ENOENT). O reporter chamava os.homedir() ao limpar a mensagem e morria antes de gravar a falha: o relatório
// saía sem o teste que reprovou ("Cannot read properties of undefined (reading 'name')" no teste acima, só no servidor).
const NO_HOMEDIR = "require('node:os').homedir = () => { const e = new Error('A system error occurred: uv_os_homedir returned ENOENT (no such file or directory)'); e.code = 'ERR_SYSTEM_ERROR'; throw e; };";

test('executor: sem HOME e sem usuário no passwd (os.homedir lança erro), a falha continua apontada no relatório', async () => {
  const root = sandbox({
    'a.test.js': "const t = require('node:test'); const assert = require('node:assert'); t('conta errada', () => assert.equal(1 + 1, 3)); t('conta certa', () => {});",
    'b.test.js': "require('node:fs').readFileSync('/nao/existe/docs.md');",
  });
  const preload = path.join(root, 'test', 'no-homedir.preload.js');
  fs.writeFileSync(preload, NO_HOMEDIR);
  const out = capture();
  const { report, exitCode } = await runner.runSuite({ root, env: { PATH: process.env.PATH, NODE_OPTIONS: `--require ${preload}` }, files: ['test/a.test.js', 'test/b.test.js'], concurrency: 2, reportFile: null, out: out.stream, stdio: 'ignore' });
  assert.notEqual(exitCode, 0); assert.equal(report.ok, false);
  const byFile = Object.fromEntries(report.failed.map(item => [item.file, item]));
  assert.ok(byFile['test/a.test.js'], `o teste que reprovou tem de aparecer no relatório (veio: ${Object.keys(byFile).join(', ') || 'nada'})`);
  assert.equal(byFile['test/a.test.js'].name, 'conta errada');
  assert.match(byFile['test/b.test.js'].message, /ENOENT/);
  assert.match(out.text(), /✖ test\/a\.test\.js:\d+ › conta errada/);
});

test('executor e atualizador: esconder caminhos nunca falha, nem sem diretório casa nem com "/" como diretório casa', () => {
  const os = require('node:os'), original = os.homedir;
  const { privatePaths, homeDir } = require('../src/utils/safe-os');
  const { safeText } = require('../src/updater/service');
  try {
    os.homedir = () => { throw Object.assign(new Error('uv_os_homedir returned ENOENT'), { code: 'ERR_SYSTEM_ERROR' }); };
    assert.equal(homeDir(), '');
    assert.deepEqual(privatePaths('/srv/bot').map(([from]) => from).filter(from => from === '/srv/bot'), ['/srv/bot']);
    assert.equal(runner.clean('falhou em /srv/bot/x', '/srv/bot'), 'falhou em <raiz>/x');
    assert.equal(safeText('falhou em /srv/bot/x token=abc', '/srv/bot'), 'falhou em <raiz>/x token=***');
    os.homedir = () => '/';
    assert.equal(runner.clean('a/b/c', '/srv/bot'), 'a/b/c', 'um "/" sozinho não pode virar "~" no texto inteiro');
    assert.equal(safeText('a/b/c', '/srv/bot'), 'a/b/c');
    os.homedir = () => { throw new Error('qualquer coisa'); };
    assert.ok(privatePaths('').every(([from]) => from.length > 1), 'caminho vazio é ignorado');
  } finally { os.homedir = original; }
});

test('atualizador antigo: só a pasta updates/stage-* sem LOBO_TEST_REPORT conta como atualizador antigo', () => {
  const root = path.join(os.tmpdir(), 'x', 'updates', 'stage-abc'), report = path.join(os.tmpdir(), 'x', 'updates', 'last-test-report.json');
  assert.equal(runner.legacyUpdater(root, report, {}), true);
  assert.equal(runner.legacyUpdater(root, report, { LOBO_TEST_REPORT: report }), false, 'o atualizador novo já mostra o motivo sozinho');
  assert.equal(runner.legacyUpdater(root, '/outro/r.json', {}), false, 'relatório escolhido à mão não é o atualizador');
  assert.equal(runner.legacyUpdater('/home/bot', null, {}), false, 'npm test comum');
});

test('atualizador antigo: reprovação vira texto legível em updates/ e no console do bot; aprovação limpa o aviso', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-legacy-'));
  process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  const consoleFile = path.join(dir, 'console.log'), reportFile = path.join(dir, 'last-test-report.json');
  const failed = runner.buildReport({ parsed: runner.parseEvents(JSON.stringify({ t: 'fail', file: 'test/bootstrap.test.js', name: 'index.js instala dotenv', line: 210, kind: 'testCodeFailure', message: 'null !== 1' })),
    code: 1, signal: null, timedOut: false, startedAt: 0, finishedAt: 1000, concurrency: 1, memory: 1 << 30 });
  const textFile = runner.announceLegacy(failed, reportFile, { ttyPath: path.join(dir, 'sem-terminal', 'tty'), consolePath: consoleFile });
  const text = fs.readFileSync(textFile, 'utf8');
  assert.equal(path.basename(textFile), 'ERRO-DOS-TESTES.txt');
  for (const expected of ['Nada foi aplicado', 'test/bootstrap.test.js:210 › index.js instala dotenv — null !== 1', 'updates/last-test-report.json']) assert.ok(text.includes(expected), expected);
  assert.equal(fs.statSync(textFile).mode & 0o077, 0, 'só o dono do servidor lê');
  assert.match(fs.readFileSync(consoleFile, 'utf8'), /Motivo da falha nos testes críticos[\s\S]*bootstrap\.test\.js:210/);
  assert.equal(runner.announceLegacy(failed, reportFile, { ttyPath: null, consolePath: path.join(dir, 'nao', 'existe') }), textFile, 'console indisponível não quebra nada');
  runner.announceLegacy({ ...failed, ok: true }, reportFile, { ttyPath: null, consolePath: null });
  assert.equal(fs.existsSync(textFile), false, 'atualização aprovada apaga o aviso antigo');
});

test('atualizador antigo: encontra o console subindo pelos processos até o bot, pulando o npm', () => {
  const proc = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-proc-'));
  process.once('exit', () => fs.rmSync(proc, { recursive: true, force: true }));
  const add = (pid, ppid, argv) => {
    fs.mkdirSync(path.join(proc, String(pid), 'fd'), { recursive: true });
    fs.writeFileSync(path.join(proc, String(pid), 'cmdline'), argv.join('\0') + '\0');
    fs.writeFileSync(path.join(proc, String(pid), 'stat'), `${pid} (${path.basename(argv[0])} x) S ${ppid} 1 1 0`);
    fs.writeFileSync(path.join(proc, String(pid), 'fd', '1'), '');
  };
  add(40, 1, ['/usr/local/bin/node', '/home/container/src/index.js']);
  add(50, 40, ['/usr/local/bin/node', '/usr/local/lib/node_modules/npm/bin/npm-cli.js', 'test']);
  add(60, 50, ['sh', '-c', 'node scripts/run-tests.js']);
  assert.equal(runner.findConsole({ proc, pid: 60 }), path.join(proc, '40', 'fd', '1'));
  assert.equal(runner.findConsole({ proc, pid: 999 }), null, 'processo que sumiu: sem console, sem erro');
});

test('atualizador antigo: lista os arquivos reprovados no formato que o atualizador de dezembro já lê', () => {
  const failed = [{ file: 'test/bootstrap.test.js' }, { file: 'test/bootstrap.test.js' }, { file: 'addons/alcateia/test/a.test.js' }, { file: '(executor)' }, { file: 'test/b.test.js' }, { file: 'test/c.test.js' }];
  const lines = runner.legacyTapLines({ failed });
  assert.equal(lines, 'not ok 1 - test/bootstrap.test.js\nnot ok 2 - addons/alcateia/test/a.test.js\nnot ok 3 - test/b.test.js\n');
  const legacyRegex = /^not ok \d+ - ((?:test|addons\/[\w-]+\/test)\/[\w./-]{1,90}\.[cm]?js)\s*$/;
  for (const line of lines.trim().split('\n')) assert.match(line, legacyRegex);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-tty-'));
  process.once('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(runner.writeConsole('oi', [path.join(dir, 'x', 'tty'), null, path.join(dir, 'console')]), path.join(dir, 'console'), 'pula o terminal ausente');
  assert.equal(runner.writeConsole('oi', [path.join(dir, 'x', 'tty')]), null);
});
