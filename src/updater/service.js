'use strict';
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const semver = require('semver');
const { githubSnapshot, remoteHead, managedPath, ROOT_FILES, ROOT_DIRS } = require('./source');
const { privatePaths, freeSpace, cleanOwnTemporaries, ownTemporaries, tempDir, sizeOf, pruneLogs, DAILY_LOG } = require('../utils/safe-os');
const { keepBackups, backupPlan, pruneBackups } = require('./health');
const execute = promisify(execFile);
const MiB = 1024 * 1024;
const MAX_UPDATE_BYTES = 96 * MiB;      // soma dos arquivos baixados (o limite antigo, 15 MiB, travava o crescimento do projeto)
// Espaço livre mínimo antes de cada etapa pesada (seção 17). Falhar cedo, com o motivo claro, é melhor que ENOSPC no meio dos testes.
// Medido em dez/2026: o código baixado pesa ~11 MB e a suíte de testes usa no máximo ~10 MB da pasta temporária.
const SPACE = Object.freeze({
  start: 96 * MiB,    // pasta de preparo + testes, com folga para o código crescer (o backup dos dados tem conta própria)
  tmp: 48 * MiB,      // pasta temporária usada pelos testes (~10 MB medidos, com folga de quase 5 vezes)
  margin: 32 * MiB,   // o que sempre sobra além do backup dos dados: o bot continua gravando banco e logs durante a atualização
  deps: 768 * MiB,    // npm ci das dependências de produção (~540 MB instalados + cache de download)
});
const PROTECTED_DATA = ['.env', 'sessions', 'auth', 'data', 'storage'];
const modeOf = file => file.mode === '100755' ? 0o755 : 0o644;
const TEST_TIMEOUT_MS = 12 * 60_000;     // o executor de testes se encerra sozinho aos 9 min e deixa o relatório
const DEFAULT_ROOT = path.resolve(__dirname, '../..');
const TEST_FILE = /^(?:test|addons\/[\w-]+\/test)\/[\w./-]{1,90}\.[cm]?js$/;

// Commit que este processo carregou ao iniciar (o que está EM EXECUÇÃO), lido uma vez do registro da última atualização.
function readStateSha(root) {
  try { const sha = JSON.parse(fsSync.readFileSync(path.join(root, 'updates', 'state.json'), 'utf8')).sha; return /^[a-f0-9]{40}$/.test(sha || '') ? sha : null; }
  catch { return null; }
}
const BOOT_SHA = readStateSha(DEFAULT_ROOT);
const shortSha = sha => /^[a-f0-9]{40}$/.test(sha || '') ? sha.slice(0, 7) : null;

// Texto de diagnóstico seguro: uma linha, sem caminhos da máquina, sem segredos, sem controle.
function safeText(value, root = DEFAULT_ROOT) {
  let text = String(value ?? '').split('\n')[0];
  for (const [from, to] of privatePaths(root)) text = text.split(from).join(to);
  return text.replace(/((?:key|token|secret|senha|password|authorization)\s*[=:]\s*)\S+/gi, '$1***').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, 200);
}

class UpdateError extends Error {
  constructor(message, code = 'UPDATE_FAILED') { super(message); this.code = code; }
}

function describeFailure(error, stage, testReport = null) {
  stage = error.updateStage || stage;
  const inTests = stage === 'testes críticos';
  // Nos testes, o texto do erro é o do teste (pode citar ENOENT, ETIMEDOUT...): não é diagnóstico do atualizador.
  const text = inTests ? '' : String(error.stderr || '') + ' ' + String(error.message || '');
  const code = ['EALLOWREMOTE', 'EALLOWGIT', 'ENOSPC', 'EACCES', 'EPERM', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENOMEM'].find(c => text.includes(c)) ||
    (/^[A-Z][A-Z0-9_]{1,48}$/.test(String(error.code || '')) ? error.code : null);
  const status = error.response?.status;
  let reason = 'Não consegui concluir esta etapa.', testCode = null;
  if (code === 'BUSY') reason = 'Outra atualização está ativa ou não foi possível confirmar que terminou. Aguarde antes de reiniciar.';
  else if (code === 'LOCK_INVALID') reason = 'A trava de atualização está incompleta ou corrompida. Preserve updates/ para diagnóstico; não apague backups ou o diário de aplicação.';
  else if (code === 'LOCK_UNSAFE' || code === 'LOCK_LOST') reason = 'Não foi possível confirmar a posse segura da trava de atualização.';
  else if (code === 'EALLOWREMOTE' || code === 'EALLOWGIT') reason = 'A hospedagem bloqueou o download de uma dependência. Solicite ao suporte a liberação da dependência oficial do Baileys (libsignal).';
  else if (code === 'DISK_SPACE_LOW') reason = String(error.message || '').split('\n')[0].slice(0, 400);
  else if (code === 'ENOSPC') reason = 'Falta espaço em disco para preparar a atualização e o backup.';
  else if (['EACCES','EPERM'].includes(code)) reason = 'O processo não tem permissão para gravar nos arquivos da instalação.';
  else if (code === 'BACKUP_SYMLINK') reason = 'Há um link simbólico dentro da sessão ou dos dados. O backup foi interrompido para não copiar arquivos externos. Verifique os volumes e atalhos da instalação.';
  else if (code === 'SQLITE_BUSY' || code === 'SQLITE_LOCKED') reason = 'O banco de dados está ocupado. Aguarde alguns segundos e tente novamente; confira se há outra instância do bot usando o mesmo banco.';
  else if (code === 'SQLITE_CANTOPEN') reason = 'O SQLite não conseguiu abrir o banco ou criar sua cópia de segurança. Confira as permissões dos volumes.';
  else if (code === 'ENOENT') reason = 'Um arquivo necessário não foi encontrado durante a operação. Confira o console e o estado da instalação.';
  else if (code === 'EXDEV' || code === 'EBUSY') reason = 'A hospedagem não permitiu trocar o diretório de dependências. Ele pode estar em um volume separado ou em uso.';
  else if (code === 'EROFS') reason = 'A instalação ou um volume está somente para leitura.';
  else if (code === 'ENOMEM') reason = 'Memória insuficiente para instalar as dependências.';
  else if (code === 'DOWNLOAD_HASH_MISMATCH') reason = 'O arquivo recebido não corresponde ao hash do GitHub. A atualização foi cancelada antes da aplicação.';
  else if (code === 'DOWNLOAD_INVALID_BLOB') reason = 'O GitHub não devolveu um arquivo válido na tentativa alternativa de download.';
  else if (code === 'DOWNLOAD_FILE_TOO_LARGE') reason = 'Um arquivo da atualização excede o limite seguro de download.';
  else if (['RELEASE_HASH_MISMATCH','INVALID_RELEASE_MANIFEST','MANIFEST_FILE_MISSING','MANIFEST_UNEXPECTED_FILE','MANIFEST_VERSION_MISMATCH'].includes(code)) reason = 'O manifesto publicado não corresponde aos arquivos da versão. A atualização foi cancelada antes da aplicação; aguarde uma publicação corrigida.';
  else if (code === 'GITHUB_RATE_LIMIT') reason = 'O GitHub limitou as consultas deste servidor (limite por hora, dividido com outros clientes da hospedagem).' + (Number.isFinite(error.resetAt) ? ` Tente de novo depois das ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(error.resetAt)} (Brasília).` : ' Aguarde e tente novamente.');
  else if (status === 403 || status === 429) reason = 'O GitHub limitou ou recusou o acesso deste servidor. Aguarde e tente novamente.';
  else if (status === 404) reason = 'O GitHub não encontrou um arquivo ou referência necessário à atualização.';
  else if ([408,500,502,503,504].includes(status)) reason = 'O GitHub ou a conexão da hospedagem ficou temporariamente indisponível, mesmo após novas tentativas.';
  else if (code === 'DOWNLOAD_FAILED') reason = 'Não consegui baixar o arquivo pelo endereço raw nem pela API oficial do GitHub.';
  else if (['ENOTFOUND','EAI_AGAIN','ETIMEDOUT','ECONNRESET','ECONNREFUSED','ECONNABORTED','ERR_NETWORK'].includes(code)) reason = 'Falha de rede ao acessar o GitHub ou o registro npm.';
  else if (inTests && !code && !status) ({ code: testCode, reason } = testOutcome(error, testReport));
  else if (stage === 'instalação de dependências') reason = 'O npm não conseguiu instalar as dependências. Consulte o erro npm no console da hospedagem.';
  else if (stage === 'verificação de inicialização') reason = 'A versão preparada falhou na verificação de inicialização; ela não foi aplicada.';
  const tests = failedTests(stage, error, testReport);
  const finalCode = code || (status ? 'HTTP_' + status : testCode || 'UPDATE_FAILED');
  // Erro sem código conhecido: sem isto só sobra "Não consegui concluir esta etapa". Vai a primeira linha da mensagem do erro, já
  // filtrada (sem caminhos da máquina nem segredos, até 200 caracteres). Nunca stderr/stdout, e nunca nos testes críticos.
  const detail = finalCode === 'UPDATE_FAILED' && !inTests ? safeText(error.message).trim() : '';
  return { stage, code: finalCode, reason, ...(detail ? { detail } : {}),
    ...(Number.isInteger(status) && status >= 100 && status <= 599 ? { httpStatus: status } : {}),
    ...(managedPath(error.updateFile) ? { file: error.updateFile } : {}),
    ...(tests.length ? { tests } : {}),
    ...(inTests ? testDetails(testReport) : {}) };
}

function testOutcome(error, report) {
  // Teste reprovado por falta de espaço (ENOSPC) não é defeito do código: o servidor ficou sem disco na pasta temporária.
  if ((report?.failed || []).some(item => /ENOSPC/.test(String(item?.message || '')))) return { code: 'DISK_SPACE_LOW', reason: 'O servidor ficou sem espaço em disco durante os testes (pasta temporária cheia); nada foi aplicado. Libere espaço e tente de novo.' };
  if (report?.timedOut || error.killed || error.code === 124 || error.signal === 'SIGTERM') return { code: 'TESTS_TIMEOUT', reason: 'Os testes passaram do tempo limite neste servidor e foram encerrados; nada foi aplicado. Veja qual teste não terminou em !atualizar diagnostico.' };
  if (report?.suspectedMemoryKill || error.signal === 'SIGKILL' || error.code === 137) return { code: 'TESTS_KILLED', reason: 'Um processo de teste foi encerrado de repente, provavelmente por falta de memória do servidor; nada foi aplicado. Aumente a memória do painel ou use LOBO_TEST_CONCURRENCY=1.' };
  return { code: 'TESTS_FAILED', reason: 'Os testes da versão nova reprovaram neste servidor; nada foi aplicado e o bot continua na versão anterior.' };
}

// Detalhes dos testes reprovados, vindos do relatório do executor (já sem caminhos da máquina nem segredos).
function testDetails(report) {
  if (!report || typeof report !== 'object') return {};
  const failed = (Array.isArray(report.failed) ? report.failed : []).filter(item => TEST_FILE.test(String(item?.file || '')) && !String(item.file).includes('..')).slice(0, 5)
    .map(item => ({ file: item.file, ...(item.name && item.name !== item.file ? { name: safeText(item.name, '') } : {}), ...(Number.isInteger(item.line) ? { line: item.line } : {}), message: safeText(item.message, '') }));
  const unfinished = (Array.isArray(report.unfinished) ? report.unfinished : []).filter(item => TEST_FILE.test(String(item))).slice(0, 5);
  const num = value => Number.isFinite(value) ? value : null;
  return { ...(failed.length ? { testDetails: failed } : {}), ...(unfinished.length ? { testsUnfinished: unfinished } : {}),
    testRun: { exitCode: num(report.exitCode), signal: typeof report.signal === 'string' ? report.signal.slice(0, 12) : null, timedOut: !!report.timedOut, memoryKill: !!report.suspectedMemoryKill,
      concurrency: num(report.concurrency), seconds: num(Math.round((report.durationMs || 0) / 1000)), pass: num(report.counts?.pass), fail: num(report.counts?.fail), memoryLimitMb: num(report.memory?.limitMb) } };
}

// Nos testes críticos, diz quais arquivos de teste reprovaram (só caminhos de teste conhecidos, nunca o texto bruto do erro).
function failedTests(stage, error, report = null) {
  if (stage !== 'testes críticos') return [];
  const found = [];
  for (const item of [...(report?.failed || []), ...(report?.unfinished || []).map(file => ({ file }))]) {
    const file = String(item?.file || '');
    if (TEST_FILE.test(file) && !file.includes('..') && !found.includes(file)) found.push(file);
    if (found.length === 5) return found;
  }
  if (found.length) return found;
  for (const line of String(error.stdout || '').split('\n')) {
    const match = /^not ok \d+ - ((?:test|addons\/[\w-]+\/test)\/[\w./-]{1,90}\.[cm]?js)\s*$/.exec(line);
    if (match && !found.includes(match[1])) found.push(match[1]);
    if (found.length === 3) break;
  }
  return found;
}

async function exists(file) { try { await fs.lstat(file); return true; } catch (e) { if (e.code === 'ENOENT') return false; throw e; } }
async function readJSON(file, fallback = null) {
  try { return JSON.parse(await fs.readFile(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}
async function safeTarget(root, name) {
  const parts = name.split('/');
  if (path.isAbsolute(name) || parts.some(p => !p || p === '.' || p === '..' || p.includes('\\'))) throw new UpdateError('Caminho de atualização inválido.');
  let cursor = root;
  for (const part of parts) {
    cursor = path.join(cursor, part);
    try { if ((await fs.lstat(cursor)).isSymbolicLink()) throw new UpdateError('A atualização não pode substituir atalhos de pastas ou arquivos.'); }
    catch (e) { if (e.code === 'ENOENT') break; throw e; }
  }
  return path.join(root, ...parts);
}
// O arquivo instalado já é a versão nova (mesmo conteúdo e mesma permissão)? Então não precisa de backup nem de ser regravado.
async function sameFile(target, data, mode) {
  let info;
  try { info = await fs.lstat(target); } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
  if (!info.isFile() || info.size !== data.length || (info.mode & 0o777) !== mode) return false;
  return (await fs.readFile(target)).equals(data);
}

// ── bibliotecas: arquivos que o bot nunca carrega NESTA máquina ──
// • onnxruntime-node (remoção de fundo do !sfundo): traz o binário de cada sistema e processador em bin/napi-v3/<sistema>/<cpu>
//   e carrega só o desta máquina (process.platform/process.arch). Sem o binário desta máquina, nada dele é tocado.
// • fluent-ffmpeg/coverage: relatório de cobertura dos testes da própria biblioteca, publicado por engano.
// • pdf-lib/dist e youtubei.js/bundle: pacotes prontos para navegador; no Node, pdf-lib usa cjs/ e youtubei.js usa dist/.
// Uma nova instalação de dependências (npm ci) traz tudo de volta; a limpeza pode ser repetida.
const ONNX = ['node_modules/onnxruntime-node', 'node_modules/@imgly/background-removal-node/node_modules/onnxruntime-node'];
const BROWSER_ONLY = ['node_modules/fluent-ffmpeg/coverage', 'node_modules/pdf-lib/dist', 'node_modules/youtubei.js/bundle'];
// Carrega as bibliotecas afetadas depois da limpeza (a remoção de fundo carrega o binário do onnxruntime desta máquina).
const LIBRARY_CHECK = "Promise.all(['@imgly/background-removal-node','fluent-ffmpeg','pdf-lib','youtubei.js'].map(name=>import(name)))" +
  ".then(([imgly])=>{if(typeof(imgly.removeBackground||imgly.default?.removeBackground)!=='function')process.exit(3);}).catch(()=>process.exit(2));";
function libraryWaste(root, { platform = process.platform, arch = process.arch } = {}) {
  const isDir = name => { try { return fsSync.lstatSync(path.join(root, name)).isDirectory(); } catch { return false; } };
  const list = name => { try { return fsSync.readdirSync(path.join(root, name)); } catch { return []; } };
  const found = [];
  for (const base of ONNX) {
    const bin = `${base}/bin/napi-v3`;
    if (!fsSync.existsSync(path.join(root, bin, platform, arch, 'onnxruntime_binding.node'))) continue;
    for (const system of list(bin)) {
      if (!/^[\w-]+$/.test(system) || !isDir(`${bin}/${system}`)) continue;
      if (system !== platform) { found.push(`${bin}/${system}`); continue; }
      for (const cpu of list(`${bin}/${system}`)) if (cpu !== arch && /^[\w-]+$/.test(cpu) && isDir(`${bin}/${system}/${cpu}`)) found.push(`${bin}/${system}/${cpu}`);
    }
  }
  for (const name of BROWSER_ONLY) if (isDir(name)) found.push(name);
  return found;
}
// Cache do npm. Na hospedagem Pterodactyl (Bronxys) a pasta pessoal do sistema é a própria pasta do bot, então o cache do npm
// (.npm) fica dentro dela e conta no plano: um npm ci deste projeto com o cache vazio deixa ~226 MB ali (medido em 12/2026) e o
// npm nunca apaga versões antigas sozinho. Estas pastas são só cache (o npm baixa de novo quando precisa): pacotes (_cacache),
// registros do npm (_logs), binários prontos (_prebuilds) e _npx. Só dentro da pasta do bot; link simbólico nunca entra.
const NPM_CACHE = ['_cacache', '_logs', '_prebuilds', '_npx'];
function npmCache(root) {
  const isDir = name => { try { return fsSync.lstatSync(path.join(root, name)).isDirectory(); } catch { return false; } };
  return isDir('.npm') ? NPM_CACHE.map(name => `.npm/${name}`).filter(isDir) : [];
}

async function atomicWrite(file, data, mode = 0o644) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try { const handle = await fs.open(temporary, 'wx', mode); try { await handle.writeFile(data); await handle.sync(); } finally { await handle.close(); } await fs.rename(temporary, file); }
  finally { await fs.rm(temporary, { force: true }); }
}
function githubRepository(value) {
  try {
    const url = new URL(String(value || '').replace(/^git\+/, '').replace(/^git@github.com:/, 'https://github.com/'));
    return url.hostname === 'github.com' && /^\/WhiskeySockets\/Baileys(?:\.git)?$/i.test(url.pathname);
  } catch { return false; }
}
function childEnvironment() {
  const env = { ...process.env };
  const count = Number(env.GIT_CONFIG_COUNT || 0);
  if (!Number.isInteger(count) || count < 0 || count > 100) throw new UpdateError('Configuração do Git inválida no servidor.');
  for (const [i, value] of ['ssh://git@github.com/', 'git@github.com:'].entries()) {
    env[`GIT_CONFIG_KEY_${count + i}`] = 'url.https://github.com/.insteadOf';
    env[`GIT_CONFIG_VALUE_${count + i}`] = value;
  }
  env.GIT_CONFIG_COUNT = String(count + 2);
  return env;
}

class UpdateService {
  constructor({ root = DEFAULT_ROOT, snapshot = githubSnapshot, run = execute, head = remoteHead, bootSha, remoteTimeoutMs = 6000,
    nodeVersion = process.versions.node, logger = console, freeSpace: free = freeSpace, tempDir: temp = tempDir } = {}) {
    this.freeSpace = free; this.tempDir = temp;
    this.root = path.resolve(root); this.snapshot = snapshot; this.run = run; this.head = head; this.remoteTimeoutMs = remoteTimeoutMs;
    this.nodeVersion = nodeVersion; this.logger = logger; this.running = false; this.needsRestart = false;
    this.directory = path.join(this.root, 'updates');
    this.bootSha = bootSha !== undefined ? bootSha : this.root === DEFAULT_ROOT ? BOOT_SHA : readStateSha(this.root);
  }
  async status() {
    const pkg = await readJSON(path.join(this.root, 'package.json'));
    const installed = await readJSON(path.join(this.root, 'node_modules/@whiskeysockets/baileys/package.json'));
    const last = await readJSON(path.join(this.directory, 'state.json'));
    const installedSha = /^[a-f0-9]{40}$/.test(last?.sha || '') ? last.sha : null;
    return { version: pkg.version, node: this.nodeVersion,
      baileys: installed?.version || pkg.dependencies?.['@whiskeysockets/baileys'] || 'não identificado',
      active: this.running, needsRestart: this.needsRestart, last, health:await readJSON(path.join(this.directory,'pending-release.json')),
      // A versão do pacote não muda entre atualizações; o commit diz qual código está de fato nos arquivos e qual está rodando.
      installedSha, runningSha: this.bootSha || null, commitPending: !!installedSha && installedSha !== (this.bootSha || null) };
  }
  // Commit mais recente da main no GitHub (uma consulta, guardada por 1 minuto para não gastar o limite por hora).
  async remote() {
    if (this.remoteCache && Date.now() - this.remoteCache.at < 60_000) return this.remoteCache.sha;
    let sha = null;
    let timer;
    try {
      // O !atualizar status não pode ficar preso esperando o GitHub: sem resposta em poucos segundos, segue sem o commit remoto.
      sha = await Promise.race([this.head(), new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(Error('REMOTE_HEAD_TIMEOUT'), { code: 'REMOTE_HEAD_TIMEOUT' })), this.remoteTimeoutMs); })]);
    } catch (error) { this.logger.warn?.({ component: 'updater', code: error.code || 'REMOTE_HEAD_FAILED' }, 'Não foi possível consultar o commit mais recente no GitHub.'); }
    finally { clearTimeout(timer); }
    if (sha) this.remoteCache = { at: Date.now(), sha };
    return sha;
  }
  // Tudo que a hospedagem precisa para entender a última tentativa, sem abrir arquivos pelo painel.
  async diagnostic() {
    const read = async name => { try { return await readJSON(path.join(this.directory, name)); } catch { return null; } };
    return { status: await this.status().catch(() => null), report: await read('last-report.json'), tests: await read('last-test-report.json'), error: await read('last-error.json'), rollback: await read('rollback.json'),
      remote: await this.remote() };
  }
  // O processo só confirma "atualizado" depois de reiniciar: este aviso é entregue pelo processo NOVO (deliverRestartNotice).
  async noteRestart({ jid, sha, version }) {
    await atomicWrite(path.join(this.directory, 'restart-notice.json'), JSON.stringify({ jid, sha: sha || null, version: version || null, at: Date.now() }), 0o600);
  }
  async update(action) {
    if (!['bot', 'baileys'].includes(action)) throw new UpdateError('Use atualizar bot ou atualizar baileys.');
    if (this.running) throw new UpdateError('Já existe uma atualização em andamento.', 'BUSY');
    if (this.needsRestart) throw new UpdateError('Os arquivos novos já foram aplicados e aguardam reinício. Use atualizar bot para concluir o reinício supervisionado.', 'RESTART_REQUIRED');
    this.running = true;
    let lock, stage, phase = 'preparação', files, sha = null, outcome = null, installedBefore = null, totalBytes = 0, testReport = null;
    const timeline = [], startedAt = Date.now(), testReportFile = path.join(this.directory, 'last-test-report.json');
    let mark = startedAt;
    // Cada etapa vira uma linha no console da hospedagem e uma entrada do relatório (nome e duração).
    const enter = name => {
      const now = Date.now(); timeline.push({ step: phase, ms: now - mark });
      this.logger.info?.({ component: 'updater', step: phase, seconds: Math.round((now - mark) / 100) / 10 }, `Atualização: etapa "${phase}" concluída.`);
      mark = now; phase = name;
    };
    try {
      if (!semver.satisfies(this.nodeVersion, '>=22.12.0')) throw new UpdateError('Configure Node.js 22.12 ou superior no painel do servidor.');
      await safeTarget(this.root, 'updates'); await fs.mkdir(this.directory, { recursive: true });
      lock = require('./lock').acquireLock(this.root, { action });
      require('./recovery').recover(this.root, { lease: lock });
      if(await readJSON(path.join(this.directory,'pending-release.json')))throw new UpdateError('A versão está no período de saúde. Aguarde três minutos de conexão estável antes de outra atualização.','RELEASE_IN_TRIAL');
      // Preparo de espaço (seção 17): sobras de tentativas interrompidas são nossas e a trava já nos pertence.
      this._assertSpace(this.root, SPACE.start, 'para preparar a atualização', this._sweeps({ stages: true }));
      stage = await fs.mkdtemp(path.join(this.directory, 'stage-'));
      // O npm desta atualização usa um cache dentro da pasta de preparo, apagado logo depois do npm ci (e, de qualquer jeito, com
      // a pasta no fim): atualizar não faz o .npm da hospedagem crescer.
      const npmCacheDir = path.join(stage, '.npm-cache');
      let targetVersion;
      installedBefore = (await readJSON(path.join(this.directory, 'state.json')))?.sha || null;
      if (action === 'bot') {
        enter('consulta ao GitHub');
        const source = await this.snapshot(); sha = source.sha;
        const bad=await readJSON(path.join(this.directory,'bad-releases.json'),[]);
        if(bad.some(item=>item.sha===sha))throw new UpdateError('Esta versão falhou no boot e está bloqueada. Aguarde uma versão corrigida.','BAD_RELEASE');
        // Reaplicar o snapshot também repara arquivos locais alterados no mesmo commit.
        files = source.files;
        enter('download dos arquivos');
        let bytes = 0, cursor = 0;
        const downloads = await Promise.allSettled(Array.from({ length: 4 }, async () => {
          while (cursor < files.length) {
            const item = files[cursor++];
            if (!managedPath(item.path)) throw new UpdateError('Arquivo protegido no manifesto.');
            const data = await source.download(item); bytes += data.length;
            if (bytes > MAX_UPDATE_BYTES) throw new UpdateError('A atualização excede o limite de tamanho.');
            await atomicWrite(path.join(stage, item.path), data, item.mode === '100755' ? 0o755 : 0o644);
          }
        }));
        const failed = downloads.find(result => result.status === 'rejected');
        if (failed) throw failed.reason;
        totalBytes = bytes;
      } else {
        const result = await this._run('npm', ['view', 'baileys@latest', 'version', 'engines', 'repository', 'deprecated', '--json', '--cache', npmCacheDir], this.root);
        const latest = JSON.parse(result.stdout);
        if (!semver.valid(latest.version) || !githubRepository(latest.repository?.url) || latest.deprecated) throw new UpdateError('Não consegui validar a versão oficial do Baileys.');
        if (!semver.satisfies(this.nodeVersion, latest.engines?.node || '*')) throw new UpdateError('O Baileys mais recente exige outra versão do Node. Atualize o Node pelo painel primeiro.');
        const current = await this.status();
        if (semver.valid(current.baileys) && semver.gte(current.baileys, latest.version)) return { already: true, action, version: current.baileys };
        await this._copyCode(stage);
        const pkg = await readJSON(path.join(stage, 'package.json'));
        pkg.dependencies['@whiskeysockets/baileys'] = `npm:baileys@${latest.version}`;
        await atomicWrite(path.join(stage, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
        await this._run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', npmCacheDir], stage);
        targetVersion = latest.version;
        files = [{ path: 'package.json' }, { path: 'package-lock.json' }];
      }
      enter('verificação de integridade');
      const integrity=action==='bot'?(await require('./integrity').verifyStage(stage,files)).mode:'NPM_LOCKFILE';
      const pkg = await readJSON(path.join(stage, 'package.json'));
      if (pkg?.name !== 'lobo-bot' || !semver.valid(pkg.version) || !semver.satisfies(this.nodeVersion, pkg.engines?.node || '>=22.12.0')) {
        throw new UpdateError('Esta atualização do bot não é compatível com o Node do servidor.');
      }
      // Prefer HTTPS for the public libsignal repository on restricted hosting.
      const lockfile = await readJSON(path.join(stage, 'package-lock.json'));
      if (!lockfile?.packages?.['']) throw new UpdateError('A atualização não contém um lockfile válido.');
      for (const value of Object.values(lockfile.packages)) if (value.resolved?.startsWith('git+ssh://git@github.com/')) value.resolved = value.resolved.replace('git+ssh://git@github.com/', 'git+https://github.com/');
      await atomicWrite(path.join(stage, 'package-lock.json'), JSON.stringify(lockfile, null, 2) + '\n');
      // Reutilizar a instalação verificada quando só o código mudou evita downloads
      // e compilações desnecessários em hospedagens com recursos limitados.
      const graph = lock => {
        if (!lock?.packages) return null;
        const packages = structuredClone(lock.packages);
        if (packages['']) { delete packages[''].version; delete packages[''].name; }
        return JSON.stringify(packages);
      };
      const installedLock = await readJSON(path.join(this.root, 'package-lock.json'));
      let reuseDependencies = action === 'bot' && graph(installedLock) === graph(lockfile) &&
        await exists(path.join(this.root, 'node_modules'));
      if (reuseDependencies) {
        await fs.symlink(path.join(this.root, 'node_modules'), path.join(stage, 'node_modules'), 'dir');
        try { enter('verificação de inicialização'); await this._run(process.execPath, ['scripts/check-startup.js'], stage); }
        catch { await fs.unlink(path.join(stage, 'node_modules')); reuseDependencies = false; }
      }
      if (!reuseDependencies) {
        this._assertSpace(stage, SPACE.deps, 'para instalar as dependências', this._sweeps());
        enter('instalação de dependências');
        await this._run('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund', '--cache', npmCacheDir], stage);
        await fs.rm(npmCacheDir, { recursive: true, force: true }).catch(() => {});
        // Instalação nova traz de volta os arquivos de outros sistemas: saem antes da verificação e dos testes, que conferem o resultado.
        const trimmed = await this._trimLibraries(stage).catch(() => null);
        if (trimmed?.removed.length) this.logger.info?.({ component: 'updater', folders: trimmed.removed.length, mb: Math.round(trimmed.bytes / MiB) }, 'Bibliotecas: arquivos de outros sistemas removidos da instalação nova.');
        enter('verificação de inicialização');
        await this._run(process.execPath, ['scripts/check-startup.js'], stage);
      }
      enter('verificação de sintaxe');
      await this._run('npm', ['run', 'check:syntax'], stage);
      enter('testes críticos');
      await fs.rm(testReportFile, { force: true });
      // O executor de testes (npm test) grava aqui o relatório com os testes reprovados, a saída, o sinal e a memória.
      // Se a pasta temporária do sistema tem pouco espaço (comum em hospedagem), os testes usam uma pasta dentro da instalação.
      const testEnv = { LOBO_TEST_REPORT: testReportFile };
      const tmpFree = this.freeSpace(this.tempDir());
      if (tmpFree !== null && tmpFree < SPACE.tmp) {
        this._assertSpace(stage, SPACE.tmp, 'para os testes (a pasta temporária do sistema também está cheia)', this._sweeps());
        const alt = path.join(stage, '.tmp'); await fs.mkdir(alt, { recursive: true });
        Object.assign(testEnv, { TMPDIR: alt, TEMP: alt, TMP: alt });
      }
      await this._run('npm', ['test'], stage, { env: testEnv, timeout: TEST_TIMEOUT_MS, maxBuffer: 32 * MiB });
      testReport = await readJSON(testReportFile).catch(() => null);
      enter('backup e aplicação');
      lock.assertOwned();
      const result = await this._apply(stage, files, { action, sha, version: targetVersion || pkg.version, reuseDependencies, integrity });
      this.needsRestart = true;
      enter('concluída');
      outcome = { ok: true, version: result.version, backup: result.backup, reuseDependencies, integrity };
      return result;
    } catch (error) {
      if (phase === 'testes críticos') testReport = await readJSON(testReportFile).catch(() => null);
      const diagnostic = describeFailure(error, phase, testReport);
      timeline.push({ step: phase, ms: Date.now() - mark, failed: true });
      this.logger.error?.(diagnostic, 'Falha na atualização do bot.');
      for (const item of diagnostic.testDetails || []) this.logger.error?.({ component: 'updater', test: item.file, line: item.line, name: item.name }, `Teste reprovado: ${item.message}`);
      for (const file of diagnostic.testsUnfinished || []) this.logger.error?.({ component: 'updater', test: file }, 'Teste que não terminou no prazo.');
      outcome = { ok: false, ...diagnostic };
      await atomicWrite(path.join(this.directory, 'last-error.json'), JSON.stringify({ ...diagnostic, at: new Date().toISOString() }), 0o600).catch(() => {});
      if (error instanceof UpdateError) throw error;
      const first = diagnostic.testDetails?.[0];
      throw new UpdateError(`Etapa: ${diagnostic.stage}. Código: ${diagnostic.code}.${diagnostic.detail ? ` Detalhe: ${diagnostic.detail.replace(/[.\s]+$/, '')}.` : ''}${diagnostic.file ? ` Arquivo: ${diagnostic.file}.` : ''}${diagnostic.tests ? ` Testes que falharam: ${diagnostic.tests.join(', ')}.` : ''}${first ? ` Primeiro erro: ${first.file}${first.line ? ':' + first.line : ''}${first.name ? ' › ' + first.name : ''} — ${first.message}.` : ''} ${diagnostic.reason} Os arquivos anteriores foram preservados.`, diagnostic.code);
    } finally {
      if (outcome) await this._report({ action, startedAt, installedBefore, target: sha, files: files?.length ?? null, bytes: totalBytes, timeline, outcome });
      if (stage) await fs.rm(stage, { recursive: true, force: true }).catch(() => {});
      if (lock) {
        try { lock.release(); }
        catch (error) { this.logger.error?.({ code: error.code || 'LOCK_RELEASE_FAILED' }, 'Não foi possível liberar a trava de atualização com segurança.'); }
      }
      this.running = false;
    }
  }
  // Confere o espaço livre do volume de "dir". Se faltar, tenta as limpezas (cleanups) uma a uma, da mais leve para a mais
  // forte, conferindo de novo depois de cada uma e parando assim que der. Sem informação do sistema (null), segue sem bloquear.
  _assertSpace(dir, need, what, cleanups = []) {
    let free = this.freeSpace(dir);
    if (free === null) return null;
    const cleaned = [];
    for (const step of [cleanups].flat().filter(Boolean)) {
      if (free >= need) break;
      try { cleaned.push(...[step()].flat().filter(item => typeof item === 'string')); } catch { /* melhor esforço */ }
      free = this.freeSpace(dir);
      if (free === null) return null;
    }
    if (cleaned.length) this.logger.warn?.({ component: 'updater', cleaned: cleaned.length }, 'Pouco espaço: apaguei sobras, cache do npm e backups antigos do próprio atualizador.');
    if (free < need) {
      const mb = value => Math.max(0, Math.floor(value / MiB));
      const done = cleaned.length ? `Já apaguei ${cleaned.length} item(ns) que eram só sobras, cache do npm ou backups antigos do próprio atualizador, mas não bastou; sessão, banco, .env, plugins e mídias não foram tocados.`
        : 'Nada foi alterado nem apagado.';
      throw Object.assign(new UpdateError(`Falta espaço em disco ${what}: há ${mb(free)} MB livres e preciso de cerca de ${mb(need)} MB. ${done} Libere espaço e tente de novo.`, 'DISK_SPACE_LOW'), { freeMb: mb(free), needMb: mb(need), cleaned: cleaned.length });
    }
    return free;
  }
  // Limpezas para quando falta espaço, só para quem tem a trava de atualização: sobras do próprio bot (com stages, as pastas
  // stage-* de tentativas interrompidas; nunca a da atualização em curso) → cache do npm na pasta do bot (o npm desta
  // atualização usa o próprio cache) → dependências antigas guardadas em backups → backups além do mais novo. Sessão, banco,
  // .env, plugins e mídias nunca entram.
  _sweeps({ stages = false } = {}) {
    return [
      () => cleanOwnTemporaries({ tmp: this.tempDir(), updates: stages ? this.directory : null, staleStages: stages }),
      () => npmCache(this.root).filter(name => { try { fsSync.rmSync(path.join(this.root, name), { recursive: true, force: true }); return true; } catch { return false; } }),
      () => pruneBackups(this.root, { backups: false }).modules.map(name => `${name}/node_modules`),
      () => pruneBackups(this.root, { keep: 1, modules: false }).removed,
    ];
  }
  // Quanto o backup dos dados vai copiar (.env, sessão, dados e mídias; -wal/-shm ficam de fora, como no backup).
  async _protectedBytes() {
    const budget = { left: 500_000, until: Date.now() + 25_000 };
    let total = 0;
    for (const name of PROTECTED_DATA) total += await sizeOf(path.join(this.root, name), budget, item => /-(?:wal|shm)$/.test(item));
    return total;
  }
  // Tira das bibliotecas de "root" os arquivos que esta máquina nunca usa (libraryWaste). Primeiro tudo vai para uma quarentena
  // em updates/; as bibliotecas afetadas são carregadas de novo; se algo falhar, tudo volta para o lugar.
  async _trimLibraries(root) {
    const list = libraryWaste(root);
    const result = { removed: [], bytes: 0, ok: true };
    if (!list.length) return result;
    const budget = { left: 200_000, until: Date.now() + 20_000 };
    const sizes = [];
    for (const name of list) sizes.push(await sizeOf(path.join(root, name), budget));
    await fs.mkdir(this.directory, { recursive: true });
    const quarantine = path.join(this.directory, `trim-${Date.now()}-${randomUUID()}`);
    await fs.mkdir(quarantine, { mode: 0o700 });
    const moved = [];
    for (const [index, name] of list.entries()) {
      try { await fs.rename(path.join(root, name), path.join(quarantine, String(index))); moved.push({ name, index }); }
      catch { /* outro volume ou em uso: fica onde está */ }
    }
    try {
      if (moved.length) await this._run(process.execPath, ['-e', LIBRARY_CHECK], root, { timeout: 120_000 });
    } catch {
      // As bibliotecas não carregaram sem esses arquivos: tudo volta. Se a volta falhar, a quarentena fica para conserto manual.
      for (const { name, index } of moved) await fs.rename(path.join(quarantine, String(index)), path.join(root, name));
      await fs.rm(quarantine, { recursive: true, force: true });
      this.logger.warn?.({ component: 'updater', code: 'LIBRARY_TRIM_REVERTED' }, 'Bibliotecas não passaram na verificação sem os arquivos extras; tudo foi devolvido.');
      return { removed: [], bytes: 0, ok: false };
    }
    await fs.rm(quarantine, { recursive: true, force: true });
    for (const { name, index } of moved) { result.removed.push(name); result.bytes += sizes[index]; }
    return result;
  }

  // ── espaço em disco: relatório (só leitura) e limpeza segura ──
  // O que dá para apagar sem perder nada do bot, com o tamanho de cada item. Nada é apagado aqui. locked: quem chama tem a trava
  // de atualização, então pastas de preparo (stage-*) e quarentenas (trim-*) que sobraram são de tentativas interrompidas.
  async cleanupPlan({ locked = false } = {}) {
    const stale = locked || !this.running;
    const budget = { left: 600_000, until: Date.now() + 30_000 };
    const measure = target => sizeOf(target, budget);
    const backups = backupPlan(this.root, { keep: keepBackups() });
    const items = { backups: [], modules: [], temporaries: [], logs: [], libraries: [], cache: [] };
    for (const name of backups.remove) items.backups.push({ name, path: path.join(this.directory, name) });
    for (const name of backups.modules) if (!backups.remove.includes(name)) items.modules.push({ name, path: path.join(this.directory, name, 'node_modules') });
    // Sobras: lobo-* com mais de 1 hora na pasta temporária e, sem atualização em curso, stage-* e trim-* de tentativas interrompidas.
    for (const target of ownTemporaries({ tmp: this.tempDir(), updates: stale ? this.directory : null, staleStages: stale })) items.temporaries.push({ name: path.basename(target), path: target });
    if (stale) {
      for (const name of await fs.readdir(this.directory).catch(() => [])) {
        if (!/^trim-[\w-]+$/.test(name)) continue;
        const info = await fs.lstat(path.join(this.directory, name)).catch(() => null);
        if (info?.isDirectory() && Date.now() - info.mtimeMs > 60 * 60_000) items.temporaries.push({ name, path: path.join(this.directory, name) });
      }
    }
    // Logs: os diários de mais de 7 dias (ou além de 20 MB no total) e as cópias antigas já giradas (.log.1), menos as de hoje.
    const logs = path.join(this.root, 'logs'), today = `lobo-${new Date().toISOString().slice(0, 10)}.log`;
    const old = new Set(pruneLogs(logs, { keep: today, dryRun: true }).removed);
    for (const name of await fs.readdir(logs).catch(() => [])) {
      if (/^(?:bot|crash|update|error)\.log\.1$/.test(name) || (DAILY_LOG.test(name) && name.endsWith('.1') && name !== today + '.1')) old.add(name);
    }
    for (const name of old) {
      const info = await fs.lstat(path.join(logs, name)).catch(() => null);
      if (info?.isFile()) items.logs.push({ name, path: path.join(logs, name), bytes: info.size });
    }
    for (const name of libraryWaste(this.root)) items.libraries.push({ name, path: path.join(this.root, name) });
    // Cache do npm na pasta do bot (veja npmCache); com uma atualização em curso fica de fora, como as pastas de preparo.
    if (stale) for (const name of npmCache(this.root)) items.cache.push({ name, path: path.join(this.root, name) });
    let bytes = 0;
    for (const list of Object.values(items)) for (const item of list) { if (item.bytes === undefined) item.bytes = await measure(item.path); bytes += item.bytes; }
    return { keep: backups.keep, backups: backups.backups.length, newest: backups.backups[0]?.name || null, uncertain: backups.uncertain, items, bytes, partial: !!budget.partial };
  }
  // Apaga o que cleanupPlan lista, com a trava de atualização (nunca junto com uma atualização) e o plano refeito na hora.
  // Sessão, banco, carteira, .env, plugins, mídias e o backup mais recente nunca entram.
  async cleanup() {
    if (this.running) throw new UpdateError('Há uma atualização em andamento. Espere ela terminar para limpar.', 'BUSY');
    this.running = true;
    let lock;
    try {
      await safeTarget(this.root, 'updates'); await fs.mkdir(this.directory, { recursive: true });
      lock = require('./lock').acquireLock(this.root, { action: 'cleanup' });
      const plan = await this.cleanupPlan({ locked: true });
      const done = { backups: 0, modules: 0, temporaries: 0, logs: 0, libraries: 0, cache: 0, bytes: 0, librariesChecked: null };
      const size = (list, name) => list.find(item => item.name === name)?.bytes || 0;
      const pruned = pruneBackups(this.root, { keep: plan.keep });
      for (const name of pruned.removed) { done.backups++; done.bytes += size(plan.items.backups, name); }
      for (const name of pruned.modules) { done.modules++; done.bytes += size(plan.items.modules, name); }
      for (const kind of ['temporaries', 'logs', 'cache']) for (const item of plan.items[kind]) {
        try { await fs.rm(item.path, { recursive: true, force: true }); done[kind]++; done.bytes += item.bytes; }
        catch { /* em uso: fica para a próxima */ }
      }
      if (plan.items.libraries.length) {
        const trimmed = await this._trimLibraries(this.root);
        done.librariesChecked = trimmed.ok; done.libraries = trimmed.removed.length; done.bytes += trimmed.bytes;
      }
      try { require('../utils/file-log').record('update', { result: 'cleanup', message: `${Math.round(done.bytes / MiB)} MB liberados` }); } catch { /* o log não muda o resultado */ }
      return done;
    } finally {
      if (lock) { try { lock.release(); } catch (error) { this.logger.error?.({ code: error.code || 'LOCK_RELEASE_FAILED' }, 'Não foi possível liberar a trava de atualização com segurança.'); } }
      this.running = false;
    }
  }
  // O que ocupa a pasta do bot, por grupo, e quanto a limpeza segura liberaria. Só leitura.
  async spaceReport() {
    const budget = { left: 800_000, until: Date.now() + 40_000 };
    const groups = { node_modules: 0, updates: 0, session: 0, data: 0, storage: 0, logs: 0, plugins: 0, npm: 0, git: 0, other: 0 };
    for (const name of await fs.readdir(this.root).catch(() => [])) {
      const group = ['sessions', 'auth'].includes(name) ? 'session' : name === '.git' ? 'git' : name === '.npm' ? 'npm'
        : ['node_modules', 'updates', 'data', 'storage', 'logs', 'plugins'].includes(name) ? name : 'other';
      groups[group] += await sizeOf(path.join(this.root, name), budget);
    }
    const plan = await this.cleanupPlan();
    return { total: Object.values(groups).reduce((sum, value) => sum + value, 0), groups, plan, partial: !!budget.partial || plan.partial,
      free: this.freeSpace(this.root), tmpFree: this.freeSpace(this.tempDir()) };
  }
  async _run(command, args, cwd, { env = {}, timeout = 10 * 60_000, maxBuffer = 8 * MiB } = {}) {
    return this.run(command === 'npm' && process.platform === 'win32' ? 'npm.cmd' : command, args,
      { cwd, env: { ...childEnvironment(), ...env }, shell: false, encoding: 'utf8', timeout, maxBuffer });
  }
  // Relatório persistente da tentativa (última + histórico). Nada aqui contém segredos, caminhos da máquina ou texto bruto de erro
  // (o `detail` é a primeira linha da mensagem do erro, filtrada por safeText).
  async _report({ action, startedAt, installedBefore, target, files, bytes, timeline, outcome }) {
    try {
      const { ok, stage, code, reason, detail, tests, testDetails: details, testsUnfinished, testRun, file, httpStatus } = outcome;
      const constrained = (() => { try { const value = process.constrainedMemory?.(); return value > 0 && value < 2 ** 50 ? value : null; } catch { return null; } })();
      const report = { at: new Date().toISOString(), action, ok, durationMs: Date.now() - startedAt, installedBefore: shortSha(installedBefore), target: shortSha(target),
        files, bytes, timeline, node: this.nodeVersion, platform: `${process.platform}-${process.arch}`,
        memoryMb: Math.round(Math.min(os.totalmem(), constrained || Infinity) / MiB),
        ...(() => { const root = this.freeSpace(this.root), tmp = this.freeSpace(this.tempDir()); return { ...(root === null ? {} : { diskFreeMb: Math.floor(root / MiB) }), ...(tmp === null ? {} : { tmpFreeMb: Math.floor(tmp / MiB) }) }; })(),
        ...(ok ? { reuseDependencies: outcome.reuseDependencies, integrity: outcome.integrity, backup: outcome.backup }
          : { stage, code, reason, ...(detail ? { detail } : {}), ...(file ? { file } : {}), ...(httpStatus ? { httpStatus } : {}), ...(tests ? { tests } : {}), ...(details ? { testDetails: details } : {}), ...(testsUnfinished ? { testsUnfinished } : {}), ...(testRun ? { testRun } : {}) }) };
      await atomicWrite(path.join(this.directory, 'last-report.json'), JSON.stringify(report, null, 2) + '\n', 0o600);
      const history = path.join(this.directory, 'history.jsonl');
      const previous = (await fs.readFile(history, 'utf8').catch(() => '')).split('\n').filter(Boolean).slice(-49);
      const { timeline: _timeline, testDetails: _details, ...short } = report;
      await atomicWrite(history, [...previous, JSON.stringify(short)].join('\n') + '\n', 0o600);
    } catch (error) { this.logger.warn?.({ component: 'updater', code: error.code || 'REPORT_FAILED' }, 'Não foi possível gravar o relatório da atualização.'); }
  }
  async _copyCode(stage) {
    const copy = async name => {
      const from = await safeTarget(this.root, name);
      if (!await exists(from)) return;
      const info = await fs.lstat(from);
      if (info.isDirectory()) {
        for (const child of await fs.readdir(from)) if (!['node_modules', 'data', 'sessions', 'auth', 'storage', 'logs', 'backups', 'updates', '.git'].includes(child)) await copy(`${name}/${child}`);
      } else if (info.isFile() && managedPath(name)) {
        await atomicWrite(path.join(stage, name), await fs.readFile(from));
      }
    };
    for (const name of [...ROOT_FILES, ...ROOT_DIRS]) await copy(name);
  }
  async _apply(stage, files, result) {
    const previous = await readJSON(path.join(this.directory, 'state.json'));
    const incoming = new Set(files.map(f => f.path));
    const removed = result.action === 'bot' ? (previous?.files || []).filter(name => managedPath(name) && !incoming.has(name)) : [];
    // Só o que muda entra no backup e é regravado. Um arquivo igual (mesmo conteúdo e permissão) já é a versão nova e não
    // precisa voltar num rollback. Reaplicar o mesmo commit continua reparando arquivos locais alterados: eles diferem.
    const changed = [];
    let changedBytes = 0;
    for (const file of files) {
      if (!managedPath(file.path)) throw new UpdateError('Arquivo protegido na atualização.');
      const data = await fs.readFile(path.join(stage, file.path));
      if (await sameFile(await safeTarget(this.root, file.path), data, modeOf(file))) continue;
      changed.push(file); changedBytes += data.length;
    }
    const names = [...changed.map(file => file.path), ...removed];
    // O backup copia o .env, a sessão, os dados e as mídias inteiros: confere antes se cabe, com folga para o bot seguir gravando.
    try {
      const dataBytes = await this._protectedBytes();
      this._assertSpace(this.root, dataBytes + changedBytes + SPACE.margin, `para o backup dos dados e da sessão (${Math.ceil(dataBytes / MiB)} MB)`, this._sweeps());
    } catch (error) { error.updateStage = 'backup dos dados e sessão'; throw error; }
    const backup = path.join(this.directory, `backup-${Date.now()}-${randomUUID()}`);
    try {
      await fs.mkdir(backup, { mode: 0o700 });
      const report=await require('./data-backup').backupData(this.root, path.join(backup, 'protected-data'));
      result={...result,protectedBackup:{complete:report.complete,links:report.links.length}};
      if(!report.complete)this.logger.warn?.({code:'BACKUP_LINKS_RECORDED',links:report.links.length},'Atalhos externos/quebrados registrados no backup sem copiar destinos; os dados originais não são alterados.');
    } catch (error) {
      error.updateStage = 'backup dos dados e sessão';
      // Backup pela metade não serve e só ocuparia espaço. Nenhum arquivo do bot foi trocado ainda.
      await fs.rm(backup, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
    const saved = [];
    let oldModules = false, newModules = false, applyStep = 'backup dos arquivos de código';
    const modules = await safeTarget(this.root, 'node_modules');
    try {
      for (const name of names) {
        if (!managedPath(name)) throw new UpdateError('Arquivo protegido na atualização.');
        const target = await safeTarget(this.root, name);
        const present = await exists(target);
        if (present) {
          if (!(await fs.lstat(target)).isFile()) throw new UpdateError('O destino da atualização não é um arquivo.');
          await atomicWrite(path.join(backup, name), await fs.readFile(target));
        }
        saved.push({ name, present, sha256: present ? require('node:crypto').createHash('sha256').update(await fs.readFile(target)).digest('hex') : null, mode: present ? (await fs.stat(target)).mode & 0o777 : 0o644 });
      }
      await atomicWrite(path.join(this.directory, 'apply-journal.json'), JSON.stringify({ backup: path.basename(backup), saved, previous, hadModules: await exists(modules), reuseDependencies: result.reuseDependencies }), 0o600);
      if (!result.reuseDependencies) {
        applyStep = 'troca de dependências';
        if (await exists(modules)) { await fs.rename(modules, path.join(backup, 'node_modules')); oldModules = true; }
        await fs.rename(path.join(stage, 'node_modules'), modules); newModules = true;
      }
      applyStep = 'aplicação dos arquivos de código';
      for (const file of changed) {
        await atomicWrite(await safeTarget(this.root, file.path), await fs.readFile(path.join(stage, file.path)), modeOf(file));
      }
      for (const name of removed) await fs.rm(await safeTarget(this.root, name), { force: true });
      applyStep = 'registro da atualização';
      const backupRecord={backup:path.basename(backup),saved,previous,hadModules:oldModules||result.reuseDependencies,reuseDependencies:result.reuseDependencies};
      await atomicWrite(path.join(backup,'release.json'),JSON.stringify(backupRecord),0o600);
      await atomicWrite(path.join(this.directory,'pending-release.json'),JSON.stringify({fromVersion:previous?.version||'anterior',toVersion:result.version,sha:result.sha,backup:path.basename(backup),startedAt:Date.now(),crashCount:0}),0o600);
      const state = { ...result, at: new Date().toISOString(), backup: path.basename(backup),
        sha: result.sha || previous?.sha || null,
        files: result.action === 'bot' ? [...incoming] : previous?.files || [] };
      await atomicWrite(path.join(this.directory, 'state.json'), JSON.stringify(state));
      await fs.rm(path.join(this.directory, 'apply-journal.json'), { force: true });
    } catch (error) {
      error.updateStage = applyStep;
      await fs.rm(path.join(this.directory,'pending-release.json'),{force:true});
      try {
        for (const { name, present, mode } of saved) {
          const target = await safeTarget(this.root, name);
          if (present) await atomicWrite(target, await fs.readFile(path.join(backup, name)), mode);
          else await fs.rm(target, { force: true });
        }
        if (newModules) await fs.rm(modules, { recursive: true, force: true });
        if (oldModules) await fs.rename(path.join(backup, 'node_modules'), modules);
        await fs.rm(path.join(this.directory, 'apply-journal.json'), { force: true });
      } catch (rollback) {
        this.logger.error?.({ error: rollback.message, backup }, 'Restauração manual necessária.');
        throw new UpdateError('Não consegui concluir a restauração. Pare o bot e restaure o backup em updates/.', 'ROLLBACK_FAILED');
      }
      throw error;
    }
    // Code + lock remain backed up; old dependencies can be recreated with npm ci.
    // Retain the previous dependency tree until the new runtime passes its trial.
    try{require('../utils/file-log').record('update',{toVersion:result.version,result:'applied'});}catch(error){this.logger.warn?.({code:error.code||'UPDATE_LOG_FAILED'},'Código aplicado, mas o log adicional não pôde ser salvo.');}
    return { ...result, backup: path.basename(backup), needsRestart: true, changedFiles: names.length, totalFiles: files.length };
  }
}

// Chamado pelo processo NOVO quando conecta ao WhatsApp: confirma, no chat de quem pediu, qual commit está de fato rodando.
// Só ele sabe a verdade: o processo antigo termina antes e nunca pode declarar que a atualização foi concluída.
async function deliverRestartNotice(sock, { root = DEFAULT_ROOT, bootSha = root === DEFAULT_ROOT ? BOOT_SHA : readStateSha(root), now = Date.now } = {}) {
  const file = path.join(root, 'updates', 'restart-notice.json');
  let notice; try { notice = await readJSON(file); } catch { notice = null; }
  if (!notice) return false;
  await fs.rm(file, { force: true });
  if (!/^[\w.:-]{3,80}@(?:s\.whatsapp\.net|g\.us|lid)$/.test(String(notice.jid || '')) || !(now() - notice.at < 30 * 60_000)) return false;
  const { frameNotice } = require('../menus/render'), { mono } = require('../ui/text');
  const active = !notice.sha || notice.sha === bootSha;
  const lines = active
    ? ['🐺 O bot reiniciou e já está rodando o código novo.', `🔖 *Commit em execução:* ${mono(shortSha(bootSha) || 'não identificado')}`, '🛡️ Sessão, banco e configurações foram preservados.']
    : ['⚠️ O bot reiniciou, mas NÃO está rodando o commit esperado.', `🔖 *Esperado:* ${mono(shortSha(notice.sha) || '?')} • *Em execução:* ${mono(shortSha(bootSha) || 'não identificado')}`,
      '↩️ A versão nova pode ter sido revertida pela verificação de saúde. Envie !atualizar diagnostico.'];
  await sock.sendMessage(notice.jid, { text: frameNotice(active ? '✅ ATUALIZAÇÃO ATIVA' : '⚠️ NÃO ATIVADA', lines) });
  return true;
}
module.exports = { UpdateService, UpdateError, safeTarget, githubRepository, describeFailure, deliverRestartNotice, shortSha, safeText, libraryWaste, npmCache, MAX_UPDATE_BYTES, SPACE };
