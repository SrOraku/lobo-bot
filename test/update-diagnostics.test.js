'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { describeFailure } = require('../src/updater/service');
test('diagnóstico distingue bloqueio npm, rede, disco e permissão sem vazar stderr', () => {
  for (const code of ['EALLOWREMOTE', 'EALLOWGIT', 'ENOSPC', 'EACCES', 'ENOMEM', 'ENOTFOUND']) {
    const result = describeFailure({ stderr: `secret-token npm error ${code}` }, 'instalação de dependências');
    assert.equal(result.code, code);
    assert.ok(!JSON.stringify(result).includes('secret-token'));
  }
  assert.equal(describeFailure({ response: { status: 429 } }, 'consulta ao GitHub').code, 'HTTP_429');
  assert.match(describeFailure({}, 'verificação de inicialização').reason, /não foi aplicada/);
});


test('diagnóstico preserva código SQLite e distingue a etapa real do backup', () => {
  const result = describeFailure({ code: 'SQLITE_CANTOPEN', updateStage: 'backup dos dados e sessão' }, 'backup e aplicação');
  assert.equal(result.code, 'SQLITE_CANTOPEN');
  assert.equal(result.stage, 'backup dos dados e sessão');
  assert.match(result.reason, /permissões/);
  assert.match(describeFailure({code:'BACKUP_SYMLINK'}, 'backup').reason, /link simbólico/);
  assert.match(describeFailure({code:'EXDEV'}, 'troca').reason, /volume separado/);
});

test('download diagnostics identify managed file and hash errors without leaking transport details', () => {
  const d = describeFailure({ code: 'DOWNLOAD_HASH_MISMATCH', updateFile: 'src/index.js', message: 'private URL and token' }, 'download dos arquivos');
  assert.equal(d.file, 'src/index.js'); assert.equal(d.code, 'DOWNLOAD_HASH_MISMATCH'); assert.match(d.reason, /hash/);
  assert.ok(!JSON.stringify(d).includes('private'));
  assert.equal(describeFailure({ code: 'DOWNLOAD_FAILED', updateFile: '../../.env' }, 'download').file, undefined);
  assert.match(describeFailure({ response: { status: 503 } }, 'download').reason, /temporariamente/);
  assert.equal(describeFailure({ code: 'DOWNLOAD_FAILED', response: { status: 503 } }, 'download').httpStatus, 503);
  assert.match(describeFailure({ code: 'DOWNLOAD_FAILED', response: { status: 503 } }, 'download').reason, /temporariamente/);
});

test('limite do GitHub explica o motivo e a hora de liberação no !atualizar', () => {
  const { describeFailure } = require('../src/updater/service');
  const d = describeFailure(Object.assign(new Error('Limite de consultas do GitHub atingido.'), { code: 'GITHUB_RATE_LIMIT', response: { status: 403 }, resetAt: Date.parse('2026-11-19T19:05:00Z') }), 'verificação');
  assert.equal(d.code, 'GITHUB_RATE_LIMIT'); assert.equal(d.httpStatus, 403);
  assert.match(d.reason, /limitou as consultas deste servidor.*depois das 16:05 \(Brasília\)/);
});

test('conexão recusada ou DNS temporário contam como falha de rede', () => {
  const { describeFailure } = require('../src/updater/service');
  for (const code of ['ECONNREFUSED', 'EAI_AGAIN']) {
    const d = describeFailure(Object.assign(new Error(`connect ${code} 127.0.0.1:9`), { code }), 'consulta ao GitHub');
    assert.equal(d.code, code); assert.match(d.reason, /Falha de rede/);
  }
});

test('nos testes críticos a falha diz quais testes reprovaram, sem vazar o texto bruto do erro', () => {
  const stdout = ['ok 1 - test/a.test.js', 'not ok 2 - test/fun-docs.test.js', 'not ok 3 - test/b.test.js', 'not ok 4 - test/b.test.js',
    'not ok 5 - ../../.env', 'not ok 6 - segredo-token', 'not ok 7 - test/c.test.js', 'not ok 8 - test/d.test.js'].join('\n');
  const d = describeFailure({ stdout, stderr: 'token-secreto' }, 'testes críticos');
  assert.deepEqual(d.tests, ['test/fun-docs.test.js', 'test/b.test.js', 'test/c.test.js'], 'só caminhos de teste, sem repetir, no máximo 3');
  assert.doesNotMatch(JSON.stringify(d), /token-secreto|segredo|\.env/);
  assert.equal(describeFailure({ stdout }, 'instalação de dependências').tests, undefined, 'só vale nos testes críticos');
  assert.equal(describeFailure({ stdout: 'ok 1 - test/a.test.js' }, 'testes críticos').tests, undefined);
});

test('erro sem código conhecido mostra o motivo real (primeira linha, filtrada) em vez de só "não consegui concluir"', () => {
  const os = require('node:os'), home = require('../src/utils/safe-os').homeDir(); // os.homedir() lança erro em contêiner sem HOME nem passwd
  const d = describeFailure(new Error('Manifesto de atualização inválido.'), 'consulta ao GitHub');
  assert.equal(d.code, 'UPDATE_FAILED'); assert.equal(d.reason, 'Não consegui concluir esta etapa.');
  assert.equal(d.detail, 'Manifesto de atualização inválido.');
  // Só a primeira linha, sem caminhos da máquina, sem segredos, sem controle e no máximo 200 caracteres.
  const dirty = new Error(`falhou em ${home}/lobo e ${os.tmpdir()}/stage token=abc123 senha: hunter2\nsegunda linha com segredo-privado\u0007${'x'.repeat(400)}`);
  const clean = describeFailure(dirty, 'consulta ao GitHub').detail;
  assert.ok(clean.length <= 200 && !clean.includes('\n'), 'uma linha, até 200 caracteres');
  assert.ok((home.length < 2 || !clean.includes(home + '/')) && !clean.includes('abc123') && !clean.includes('hunter2') && !clean.includes('segredo-privado'), clean);
  assert.match(clean, /token=\*\*\*/);
});

test('o detalhe nunca vem de stderr/stdout, nem dos testes críticos, nem de erros que já têm código e explicação', () => {
  const viaStderr = describeFailure({ message: 'falhou', stderr: 'stderr-secreto', stdout: 'stdout-secreto' }, 'consulta ao GitHub');
  assert.equal(viaStderr.detail, 'falhou'); assert.doesNotMatch(JSON.stringify(viaStderr), /secreto/);
  assert.equal(describeFailure(new Error('mensagem-do-teste'), 'testes críticos').detail, undefined, 'nos testes o texto do erro é do teste');
  assert.equal(describeFailure(Object.assign(new Error('private URL and token'), { code: 'DOWNLOAD_HASH_MISMATCH' }), 'download').detail, undefined);
  assert.equal(describeFailure({ response: { status: 503 }, message: 'x' }, 'download').detail, undefined, 'HTTP já tem explicação própria');
  assert.equal(describeFailure({}, 'verificação de inicialização').detail, undefined, 'sem mensagem, sem detalhe');
});

test('o atualizador não tem teto de quantidade de arquivos (o limite de 500 dos antigos não existe mais)', async () => {
  const { githubSnapshot, MAX_FILES } = require('../src/updater/source');
  assert.equal(MAX_FILES, Infinity);
  const hex = c => c.repeat(40), root = hex('b');
  const required = ['package.json', 'package-lock.json', 'src/index.js', 'src/bootstrap.js', 'scripts/check-startup.js'];
  const build = total => {
    const names = [...required]; for (let i = 0; names.length < total; i++) names.push(`test/arquivo-${i}.test.js`);
    const entries = names.map((p, i) => ({ path: p, size: 10, sha: i.toString(16).padStart(40, '0'), mode: '100644', type: 'blob' }));
    const dirs = ['src', 'scripts', 'test'].map((p, i) => ({ path: p, sha: String(i + 1).repeat(40), mode: '040000', type: 'tree' }));
    return async url => {
      if (url.endsWith('/commits/main')) return { sha: hex('a'), commit: { tree: { sha: root } } };
      if (url.endsWith('/git/trees/' + root + '?recursive=1')) return { truncated: false, tree: entries.concat(dirs) };
      throw Error('requisição inesperada: ' + url);
    };
  };
  for (const total of [500, 501, 2000, 2001, 6000]) {
    const snapshot = await githubSnapshot({ get: build(total) });
    assert.equal(snapshot.files.length, total, `${total} arquivos devem passar`);
  }
  // O que continua protegendo: duplicados e arquivos essenciais ausentes seguem recusados, não importa a quantidade.
  await assert.rejects(githubSnapshot({ get: async url => url.endsWith('/commits/main') ? { sha: hex('a'), commit: { tree: { sha: root } } } : { truncated: false, tree: [{ path: 'README.md', size: 1, sha: hex('c'), mode: '100644', type: 'blob' }] } }), /necessários/);
});

test('diagnóstico da instalação: mostra versão, causa da última falha e resíduos, sem ler segredos nem alterar nada', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
  const { diagnose } = require('../scripts/diagnostico-instalacao');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-diag-'));
  const put = (name, data) => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), data); };
  const hash = data => crypto.createHash('sha256').update(data).digest('hex');
  try {
    put('package.json', JSON.stringify({ name: 'lobo-bot', version: '1.0.0' }));
    put('node_modules/@whiskeysockets/baileys/package.json', JSON.stringify({ version: '7.0.0-rc14' }));
    put('src/updater/source.js', "// if (files.length > 500) throw\nmodule.exports = { managedPath: name => /\\.js$/.test(name) };\n");
    put('src/commands/update.js', 'module.exports = {};\n');
    put('src/index.js', 'ok'); put('src/residuo-antigo.js', 'sobrou de uma versão anterior');
    put('manifest.json', JSON.stringify({ files: { 'src/index.js': hash('ok'), 'src/updater/source.js': 'f'.repeat(64), 'src/ausente.js': 'e'.repeat(64) } }));
    fs.mkdirSync(path.join(root, '.git'));
    put('.env', 'BOT_OWNER=5543999999999\nSEGREDO_DA_LICENCA=nao-pode-aparecer\n');
    put('sessions/creds.json', '{"noiseKey":"SEGREDO_DA_SESSAO"}');
    put('data/lobo.db', 'banco de teste');
    put('data/bronxys-api-key', 'SEGREDO_DA_BRONXYS');
    put('updates/state.json', JSON.stringify({ at: '2026-12-08T21:16:36.798Z', sha: 'a'.repeat(40), integrity: 'UNSIGNED_DEVELOPMENT_MODE', files: ['src/index.js'] }));
    put('updates/apply-journal.json', '{}');
    put('updates/last-error.json', JSON.stringify({ at: '2026-12-09T02:26:00Z', stage: 'testes críticos', code: 'UPDATE_FAILED', reason: `falhou em ${root}/updates/stage-1` }));
    put('updates/last-test-report.json', JSON.stringify({ at: '2026-12-09T02:26:00Z', ok: false, exitCode: 1, signal: null, timedOut: false, suspectedMemoryKill: true, node: '24.18.0', concurrency: 2, durationMs: 41000,
      memory: { limitMb: 512 }, counts: { pass: 1500, fail: 1 }, failed: [{ file: 'test/exemplo.test.js', line: 12, name: 'teste que reprovou', message: 'a lista tem de existir (0)' }] }));
    const before = fs.readdirSync(root, { recursive: true }).sort().map(name => { const file = path.join(root, name); return fs.statSync(file).isFile() ? `${name}:${hash(fs.readFileSync(file))}` : name; });
    const { text, problems } = diagnose({ root, env: { SERVER_MEMORY: '512' }, node: '24.18.0' });
    assert.match(text, /Node\.js 24\.18\.0/); assert.match(text, /Baileys instalado: 7\.0\.0-rc14/);
    assert.match(text, /Cópia git: sim/); assert.match(text, /versão antiga \(limite de 500 arquivos\)/);
    assert.match(text, /!atualizar diagnostico: ainda não existe/);
    assert.match(text, /commit aaaaaaa/); assert.match(text, /integridade UNSIGNED_DEVELOPMENT_MODE/);
    assert.match(text, /atualização interrompida/);
    assert.match(text, /etapa "testes críticos", código UPDATE_FAILED/); assert.match(text, /<raiz>\/updates\/stage-1/); assert.doesNotMatch(text, new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(text, /chave da API Bronxys • arquivo privado data\/bronxys-api-key/);
    assert.match(text, /Teste reprovado: test\/exemplo\.test\.js:12 › teste que reprovou — a lista tem de existir \(0\)/);
    assert.match(text, /Suspeita de falta de memória/); assert.match(text, /LOBO_TEST_CONCURRENCY/);
    assert.match(text, /3 arquivos no manifesto: 1 conferem • 1 diferentes • 1 ausentes • 2 fora do manifesto/); assert.match(text, /\+ src\/residuo-antigo\.js/);
    assert.ok(problems.length >= 5, `pontos de atenção: ${problems.length}`);
    // segredos: só a existência; nada do conteúdo
    assert.doesNotMatch(text, /SEGREDO|5543999999999|nao-pode-aparecer|noiseKey/); assert.match(text, /✅ configuração \(\.env\)/);
    assert.match(diagnose({ root, env: { BRONXYS_API_KEY: 'SEGREDO_DO_AMBIENTE' }, node: '24.18.0' }).text, /variável BRONXYS_API_KEY/);
    assert.doesNotMatch(diagnose({ root, env: { BRONXYS_API_KEY: 'SEGREDO_DO_AMBIENTE' }, node: '24.18.0' }).text, /SEGREDO/);
    // somente leitura
    const after = fs.readdirSync(root, { recursive: true }).sort().map(name => { const file = path.join(root, name); return fs.statSync(file).isFile() ? `${name}:${hash(fs.readFileSync(file))}` : name; });
    assert.deepEqual(after, before, 'o diagnóstico não pode alterar a instalação');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('diagnóstico e mensagem de falha não quebram quando o sistema não informa o diretório do usuário (contêiner com uid numérico)', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), original = os.homedir;
  const { diagnose } = require('../scripts/diagnostico-instalacao');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-diag-nohome-'));
  try {
    fs.mkdirSync(path.join(root, 'updates'), { recursive: true });
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'lobo-bot', version: '1.0.0' }));
    fs.writeFileSync(path.join(root, 'updates', 'last-error.json'), JSON.stringify({ at: '2026-12-11T08:07:00Z', stage: 'testes críticos', code: 'TESTS_FAILED', reason: `falhou em ${root}/updates/stage-1` }));
    os.homedir = () => { throw Object.assign(new Error('A system error occurred: uv_os_homedir returned ENOENT (no such file or directory)'), { code: 'ERR_SYSTEM_ERROR' }); };
    const detail = describeFailure(new Error(`Manifesto inválido em ${root}/x token=abc123`), 'consulta ao GitHub').detail;
    assert.match(detail, /Manifesto inválido/); assert.doesNotMatch(detail, /abc123/);
    const { text } = diagnose({ root, env: {}, node: '24.18.0' });
    assert.match(text, /etapa "testes críticos", código TESTS_FAILED/); assert.match(text, /<raiz>\/updates\/stage-1/);
  } finally { os.homedir = original; fs.rmSync(root, { recursive: true, force: true }); }
});
