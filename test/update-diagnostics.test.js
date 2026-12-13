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

// ── test/update-release-media.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { githubSnapshot } = require('../src/updater/source');

// Reproduce the release contract with the actual shipped files, not tiny
// image substitutes. The old 2 MiB ceiling rejected both welcome/farewell JPEGs.
// `recursive: false` makes GitHub truncate the one-request tree, forcing the per-folder mode.
function fixture(extra = [], { recursive = true } = {}) {
  const names = ['package.json', 'package-lock.json', 'src/index.js', 'src/bootstrap.js',
    'scripts/check-startup.js', 'src/assets/bem-vindo.jpg', 'src/assets/despedida.jpg', 'src/assets/menu-geral.mp4'];
  const blobs = new Map();
  const entries = names.map(name => {
    const data = fs.readFileSync(path.join(__dirname, '..', name));
    const sha = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
    blobs.set(name, data);
    return { path: name, size: data.length, sha, mode: '100644', type: 'blob' };
  }).concat(extra);
  const root = 'b'.repeat(40), src = 'c'.repeat(40), scripts = 'd'.repeat(40), assets = 'e'.repeat(40);
  const calls = [];
  async function get(url, binary) {
    calls.push({ url, binary });
    if (binary) return blobs.get(url.split('/').slice(6).join('/'));
    if (url.endsWith('/commits/main')) return { sha: 'a'.repeat(40), commit: { tree: { sha: root } } };
    if (url.endsWith('/git/trees/' + root + '?recursive=1')) {
      if (!recursive) return { truncated: true, tree: [] };
      return { truncated: false, tree: entries.concat([
        { path: 'src', sha: src, mode: '040000', type: 'tree' },
        { path: 'scripts', sha: scripts, mode: '040000', type: 'tree' },
        { path: 'src/assets', sha: assets, mode: '040000', type: 'tree' },
      ]) };
    }
    const files = prefix => entries.filter(e => e.path.startsWith(prefix) && !e.path.slice(prefix.length).includes('/')).map(e => ({ ...e, path: e.path.slice(prefix.length) }));
    if (url.endsWith('/git/trees/' + root)) return { tree: files('').concat([
      { path: 'src', sha: src, mode: '040000', type: 'tree' },
      { path: 'scripts', sha: scripts, mode: '040000', type: 'tree' },
    ]) };
    if (url.endsWith('/git/trees/' + src)) return { tree: files('src/').concat([{ path: 'assets', sha: assets, mode: '040000', type: 'tree' }]) };
    if (url.endsWith('/git/trees/' + scripts)) return { tree: files('scripts/') };
    if (url.endsWith('/git/trees/' + assets)) return { tree: files('src/assets/') };
    throw Error('Unexpected fixture request');
  }
  return { get, blobs, calls };
}

test('official welcome, farewell and menu media pass snapshot discovery and pinned hash verification', async () => {
  const split = await githubSnapshot({ get: fixture([], { recursive: false }).get });
  const f = fixture();
  assert.ok(f.blobs.get('src/assets/bem-vindo.jpg').length > 2 * 1024 * 1024);
  assert.ok(f.blobs.get('src/assets/despedida.jpg').length > 2 * 1024 * 1024);
  const source = await githubSnapshot({ get: f.get });
  assert.equal(source.files.length, f.blobs.size);
  const byPath = files => [...files].sort((a, b) => a.path.localeCompare(b.path));
  assert.deepEqual(byPath(split.files), byPath(source.files), 'one request and per-folder mode find the same files');
  for (const file of source.files.filter(file => file.path.startsWith('src/assets/'))) {
    assert.deepEqual(await source.download(file), f.blobs.get(file.path));
    assert.ok(f.calls.at(-1).url.includes('/' + source.sha + '/' + file.path));
  }
});

test('larger media allowance does not raise the limit for source code', async () => {
  for (const recursive of [true, false]) {
    const f = fixture([{ path: 'src/large.js', size: 2 * 1024 * 1024 + 1, sha: 'f'.repeat(40), mode: '100644', type: 'blob' }], { recursive });
    await assert.rejects(githubSnapshot({ get: f.get }), { code: 'DOWNLOAD_FILE_TOO_LARGE', updateFile: 'src/large.js' });
    assert.equal(f.calls.some(c => c.binary), false);
  }
});

test('approved images still have a bounded ceiling and fail before downloading or applying', async () => {
  const f = fixture([{ path: 'src/assets/bem-vindo.jpg', size: 8 * 1024 * 1024 + 1, sha: 'f'.repeat(40), mode: '100644', type: 'blob' }]);
  await assert.rejects(githubSnapshot({ get: f.get }), { code: 'DOWNLOAD_FILE_TOO_LARGE', updateFile: 'src/assets/bem-vindo.jpg' });
  assert.equal(f.calls.some(c => c.binary), false);
});

test('HTTP transport uses the same media bounds and verifies actual shipped bytes', async () => {
  const axios = require('axios');
  const original = axios.get;
  const f = fixture();
  const snapshot = await githubSnapshot({ get: f.get });
  // A second snapshot uses the real request() and download() functions while
  // replacing only the HTTP boundary. No requests leave this process.
  const limits = [];
  axios.get = async (url, options) => {
    if (options.responseType === 'arraybuffer') limits.push({ url, limit: options.maxContentLength });
    return { data: await f.get(url, options.responseType === 'arraybuffer') };
  };
  try {
    const actual = await githubSnapshot();
    for (const name of ['src/assets/bem-vindo.jpg', 'src/assets/despedida.jpg', 'src/assets/menu-geral.mp4', 'src/index.js']) {
      const file = actual.files.find(file => file.path === name);
      assert.deepEqual(await actual.download(file), f.blobs.get(name));
    }
    assert.equal(actual.sha, snapshot.sha);
    assert.deepEqual(limits.map(item => item.limit), [8, 8, 8, 2].map(n => n * 1024 * 1024));
  } finally { axios.get = original; }
});

test('a árvore pode passar de 500 arquivos gerenciados (limite antigo) sem rejeitar o manifesto', async () => {
  const extra = Array.from({ length: 600 }, (_, index) => ({ path: `src/extra/arquivo-${index}.js`, size: 10, sha: String(index).padStart(40, '0'), mode: '100644', type: 'blob' }));
  const f = fixture(extra);
  const source = await githubSnapshot({ get: f.get });
  assert.ok(source.files.length > 600, `${source.files.length} arquivos aceitos`);
  const { MAX_FILES, remoteHead } = require('../src/updater/source');
  assert.equal(MAX_FILES, Infinity, 'sem teto de quantidade de arquivos');
  assert.equal(await remoteHead({ get: async () => ({ sha: 'a'.repeat(40) }) }), 'a'.repeat(40));
  assert.equal(await remoteHead({ get: async () => ({ sha: 'inválido' }) }), null);
});
}

// ── test/update-start-entry.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const OWNER = '5511987654321';
const OTHER = '5511976543210';

// Exercise the real launcher AND entry point in a disposable installation.
// Only the network, dependency installer and WhatsApp supervisor are replaced.
function fixture(t, { owner = OWNER } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-update-entry-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of ['scripts', 'src/updater', 'src/config', 'src/utils', 'src/licensing', 'node_modules', 'data', 'sessions', 'storage']) {
    fs.mkdirSync(path.join(root, name), { recursive: true });
  }
  for (const name of ['scripts/update-and-start.js', 'src/index.js', 'src/config/owner-setup.js', 'src/utils/terminal-input.js']) {
    fs.copyFileSync(path.join(__dirname, '..', name), path.join(root, name));
  }
  fs.cpSync(path.dirname(require.resolve('dotenv/package.json')), path.join(root, 'node_modules/dotenv'), { recursive: true });
  const put = (name, contents) => fs.writeFileSync(path.join(root, name), contents);
  put('src/bootstrap.js', 'exports.ensureDependencies = () => true;');
  put('src/updater/recovery.js', 'exports.recover = () => {};');
  put('src/updater/source.js', `exports.githubSnapshot = async () => {
    if (process.env.FAKE_UPDATE_OK === '1') return { sha: 'a'.repeat(40), files: [] };
    throw Object.assign(Error('private-url?token=SECRET'), { response: { status: 403 } });
  };`);
  put('src/updater/service.js', `exports.describeFailure = require(${JSON.stringify(path.join(__dirname, '../src/updater/service'))}).describeFailure;
    exports.UpdateService = class { async update() { console.log('mock-update-applied'); return {}; } };`);
  put('src/licensing/licenseGuard.js', `exports.authorizeStartup = async () => {
    console.log('license-checked');
    if (process.env.FAKE_LICENSE_DENIED === '1') throw Object.assign(Error('denied'), { code: 'LOBO_LICENSE_DENIED' });
    return { enabled: false };
  };`);
  put('src/updater/supervisor.js', `exports.start = () => console.log('supervisor-owner:' + process.env.BOT_OWNER);`);
  const protectedFiles = { '.env': 'BOT_OWNERS=' + OTHER + '\n', 'data/game.db': 'existing-game',
    'sessions/creds.json': 'existing-session', 'storage/profile.json': 'existing-profile' };
  for (const [name, contents] of Object.entries(protectedFiles)) put(name, contents);
  const ownerFile = path.join(root, 'data/bot-owner.json');
  if (owner !== null) fs.writeFileSync(ownerFile, JSON.stringify({ owner }) + '\n', { mode: 0o600 });
  const run = (extra = {}, input = '') => spawnSync(process.execPath, ['scripts/update-and-start.js'], {
    cwd: root, env: { ...process.env, BOT_OWNER: '', PORT: '', RENDER: '', NODE_PATH: '',
      FAKE_LICENSE_DENIED: '', FAKE_UPDATE_OK: '', ...extra }, input, encoding: 'utf8', timeout: 10000,
  });
  function preserved() {
    for (const [name, contents] of Object.entries(protectedFiles)) assert.equal(fs.readFileSync(path.join(root, name), 'utf8'), contents);
  }
  return { root, run, ownerFile, preserved };
}

test('update launcher loads the saved owner even when GitHub is unavailable', t => {
  const f = fixture(t);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp('supervisor-owner:' + OWNER));
  assert.ok(result.stdout.indexOf('license-checked') < result.stdout.indexOf('supervisor-owner:'));
  assert.doesNotMatch(result.stdout, /Primeiro início|Número do dono/);
  assert.match(result.stderr, /HTTP_403/);
  assert.doesNotMatch(result.stderr, /SECRET|private-url/);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.ownerFile, 'utf8')), { owner: OWNER });
  f.preserved();
});

test('update launcher registers once via console and restores that owner on restart', t => {
  const f = fixture(t, { owner: null });
  const first = f.run({}, OWNER + '\n');
  assert.equal(first.status, 0, first.stderr);
  assert.ok(first.stdout.indexOf('license-checked') < first.stdout.indexOf('Número do dono'));
  assert.match(first.stdout, new RegExp('supervisor-owner:' + OWNER));
  assert.deepEqual(JSON.parse(fs.readFileSync(f.ownerFile, 'utf8')), { owner: OWNER });
  if (process.platform !== 'win32') assert.equal(fs.statSync(f.ownerFile).mode & 0o777, 0o600);
  const next = f.run();
  assert.equal(next.status, 0, next.stderr);
  assert.match(next.stdout, new RegExp('supervisor-owner:' + OWNER));
  assert.doesNotMatch(next.stdout, /Número do dono/);
  f.preserved();
});

test('update launcher honors an explicit owner without overwriting the stored owner', t => {
  const f = fixture(t);
  const result = f.run({ BOT_OWNER: OTHER, FAKE_UPDATE_OK: '1' });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.indexOf('mock-update-applied') < result.stdout.indexOf('license-checked'));
  assert.match(result.stdout, new RegExp('supervisor-owner:' + OTHER));
  assert.deepEqual(JSON.parse(fs.readFileSync(f.ownerFile, 'utf8')), { owner: OWNER });
  f.preserved();
});

for (const updated of [false, true]) test(`update launcher enforces licensing before owner setup (${updated ? 'updated' : 'offline'})`, t => {
  const f = fixture(t, { owner: null });
  const result = f.run({ FAKE_LICENSE_DENIED: '1', FAKE_UPDATE_OK: updated ? '1' : '' }, OWNER + '\n');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /LOBO_LICENSE_DENIED/);
  assert.doesNotMatch(result.stdout, /Número do dono|supervisor-owner:/);
  assert.equal(fs.existsSync(f.ownerFile), false);
  f.preserved();
});

test('closed console without any owner blocks once before starting a restart loop', t => {
  const f = fixture(t, { owner: null });
  const result = f.run();
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /OWNER_INPUT_CLOSED/);
  assert.doesNotMatch(result.stdout, /supervisor-owner:/);
  assert.equal(fs.existsSync(f.ownerFile), false);
  f.preserved();
});

test('an invalid owner is preserved and does not silently authorize another number', t => {
  const f = fixture(t, { owner: 'invalid' });
  const result = f.run({}, OTHER + '\n');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /OWNER_CONFIG_INVALID/);
  assert.doesNotMatch(result.stdout, /supervisor-owner:|Número do dono/);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.ownerFile, 'utf8')), { owner: 'invalid' });
  f.preserved();
});
}
