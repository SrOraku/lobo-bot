'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const semver = require('semver');
const { githubSnapshot, managedPath, ROOT_FILES, ROOT_DIRS } = require('./source');
const execute = promisify(execFile);

class UpdateError extends Error {
  constructor(message, code = 'UPDATE_FAILED') { super(message); this.code = code; }
}

function describeFailure(error, stage) {
  stage = error.updateStage || stage;
  const text = String(error.stderr || '') + ' ' + String(error.message || '');
  const code = ['EALLOWREMOTE', 'EALLOWGIT', 'ENOSPC', 'EACCES', 'EPERM', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENOMEM'].find(c => text.includes(c)) ||
    (/^[A-Z][A-Z0-9_]{1,48}$/.test(String(error.code || '')) ? error.code : null);
  const status = error.response?.status;
  let reason = 'Não consegui concluir esta etapa.';
  if (code === 'BUSY') reason = 'Outra atualização está ativa ou não foi possível confirmar que terminou. Aguarde antes de reiniciar.';
  else if (code === 'LOCK_INVALID') reason = 'A trava de atualização está incompleta ou corrompida. Preserve updates/ para diagnóstico; não apague backups ou o diário de aplicação.';
  else if (code === 'LOCK_UNSAFE' || code === 'LOCK_LOST') reason = 'Não foi possível confirmar a posse segura da trava de atualização.';
  else if (code === 'EALLOWREMOTE' || code === 'EALLOWGIT') reason = 'A hospedagem bloqueou o download de uma dependência. Solicite ao suporte a liberação da dependência oficial do Baileys (libsignal).';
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
  else if (stage === 'instalação de dependências') reason = 'O npm não conseguiu instalar as dependências. Consulte o erro npm no console da hospedagem.';
  else if (stage === 'verificação de inicialização') reason = 'A versão preparada falhou na verificação de inicialização; ela não foi aplicada.';
  const tests = failedTests(stage, error);
  return { stage, code: code || (status ? 'HTTP_' + status : 'UPDATE_FAILED'), reason,
    ...(Number.isInteger(status) && status >= 100 && status <= 599 ? { httpStatus: status } : {}),
    ...(managedPath(error.updateFile) ? { file: error.updateFile } : {}),
    ...(tests.length ? { tests } : {}) };
}

// Nos testes críticos, diz quais arquivos de teste reprovaram (só caminhos de teste conhecidos, nunca o texto bruto do erro).
function failedTests(stage, error) {
  if (stage !== 'testes críticos') return [];
  const found = [];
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
  constructor({ root = path.resolve(__dirname, '../..'), snapshot = githubSnapshot, run = execute,
    nodeVersion = process.versions.node, logger = console } = {}) {
    this.root = path.resolve(root); this.snapshot = snapshot; this.run = run;
    this.nodeVersion = nodeVersion; this.logger = logger; this.running = false; this.needsRestart = false;
    this.directory = path.join(this.root, 'updates');
  }
  async status() {
    const pkg = await readJSON(path.join(this.root, 'package.json'));
    const installed = await readJSON(path.join(this.root, 'node_modules/@whiskeysockets/baileys/package.json'));
    const last = await readJSON(path.join(this.directory, 'state.json'));
    return { version: pkg.version, node: this.nodeVersion,
      baileys: installed?.version || pkg.dependencies?.['@whiskeysockets/baileys'] || 'não identificado',
      active: this.running, needsRestart: this.needsRestart, last, health:await readJSON(path.join(this.directory,'pending-release.json')) };
  }
  async update(action) {
    if (!['bot', 'baileys'].includes(action)) throw new UpdateError('Use atualizar bot ou atualizar baileys.');
    if (this.running) throw new UpdateError('Já existe uma atualização em andamento.', 'BUSY');
    if (this.needsRestart) throw new UpdateError('Os arquivos novos já foram aplicados e aguardam reinício. Use atualizar bot para concluir o reinício supervisionado.', 'RESTART_REQUIRED');
    this.running = true;
    let lock, stage, phase = 'preparação';
    try {
      if (!semver.satisfies(this.nodeVersion, '>=22.12.0')) throw new UpdateError('Configure Node.js 22.12 ou superior no painel do servidor.');
      await safeTarget(this.root, 'updates'); await fs.mkdir(this.directory, { recursive: true });
      lock = require('./lock').acquireLock(this.root, { action });
      require('./recovery').recover(this.root, { lease: lock });
      if(await readJSON(path.join(this.directory,'pending-release.json')))throw new UpdateError('A versão está no período de saúde. Aguarde três minutos de conexão estável antes de outra atualização.','RELEASE_IN_TRIAL');
      stage = await fs.mkdtemp(path.join(this.directory, 'stage-'));
      let files, sha = null, targetVersion;
      if (action === 'bot') {
        phase = 'consulta ao GitHub';
        const source = await this.snapshot(); sha = source.sha;
        const bad=await readJSON(path.join(this.directory,'bad-releases.json'),[]);
        if(bad.some(item=>item.sha===sha))throw new UpdateError('Esta versão falhou no boot e está bloqueada. Aguarde uma versão corrigida.','BAD_RELEASE');
        // Reaplicar o snapshot também repara arquivos locais alterados no mesmo commit.
        files = source.files;
        phase = 'download dos arquivos';
        let bytes = 0, cursor = 0;
        const downloads = await Promise.allSettled(Array.from({ length: 4 }, async () => {
          while (cursor < files.length) {
            const item = files[cursor++];
            if (!managedPath(item.path)) throw new UpdateError('Arquivo protegido no manifesto.');
            const data = await source.download(item); bytes += data.length;
            if (bytes > 15 * 1024 * 1024) throw new UpdateError('A atualização excede o limite de tamanho.');
            await atomicWrite(path.join(stage, item.path), data, item.mode === '100755' ? 0o755 : 0o644);
          }
        }));
        const failed = downloads.find(result => result.status === 'rejected');
        if (failed) throw failed.reason;
      } else {
        const result = await this._run('npm', ['view', 'baileys@latest', 'version', 'engines', 'repository', 'deprecated', '--json'], this.root);
        const latest = JSON.parse(result.stdout);
        if (!semver.valid(latest.version) || !githubRepository(latest.repository?.url) || latest.deprecated) throw new UpdateError('Não consegui validar a versão oficial do Baileys.');
        if (!semver.satisfies(this.nodeVersion, latest.engines?.node || '*')) throw new UpdateError('O Baileys mais recente exige outra versão do Node. Atualize o Node pelo painel primeiro.');
        const current = await this.status();
        if (semver.valid(current.baileys) && semver.gte(current.baileys, latest.version)) return { already: true, action, version: current.baileys };
        await this._copyCode(stage);
        const pkg = await readJSON(path.join(stage, 'package.json'));
        pkg.dependencies['@whiskeysockets/baileys'] = `npm:baileys@${latest.version}`;
        await atomicWrite(path.join(stage, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');
        await this._run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], stage);
        targetVersion = latest.version;
        files = [{ path: 'package.json' }, { path: 'package-lock.json' }];
      }
      phase = 'verificação de integridade';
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
        try { phase = 'verificação de inicialização'; await this._run(process.execPath, ['scripts/check-startup.js'], stage); }
        catch { await fs.unlink(path.join(stage, 'node_modules')); reuseDependencies = false; }
      }
      if (!reuseDependencies) {
        phase = 'instalação de dependências';
        await this._run('npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], stage);
        phase = 'verificação de inicialização';
        await this._run(process.execPath, ['scripts/check-startup.js'], stage);
      }
      phase = 'verificação de sintaxe';
      await this._run('npm', ['run', 'check:syntax'], stage);
      phase = 'testes críticos';
      await this._run('npm', ['test'], stage);
      phase = 'backup e aplicação';
      lock.assertOwned();
      const result = await this._apply(stage, files, { action, sha, version: targetVersion || pkg.version, reuseDependencies, integrity });
      this.needsRestart = true;
      return result;
    } catch (error) {
      const diagnostic = describeFailure(error, phase);
      this.logger.error?.(diagnostic, 'Falha na atualização do bot.');
      await atomicWrite(path.join(this.directory, 'last-error.json'), JSON.stringify({ ...diagnostic, at: new Date().toISOString() }), 0o600).catch(() => {});
      if (error instanceof UpdateError) throw error;
      throw new UpdateError(`Etapa: ${diagnostic.stage}. Código: ${diagnostic.code}.${diagnostic.file ? ` Arquivo: ${diagnostic.file}.` : ''}${diagnostic.tests ? ` Testes que falharam: ${diagnostic.tests.join(', ')}.` : ''} ${diagnostic.reason} Os arquivos anteriores foram preservados.`, diagnostic.code);
    } finally {
      if (stage) await fs.rm(stage, { recursive: true, force: true }).catch(() => {});
      if (lock) {
        try { lock.release(); }
        catch (error) { this.logger.error?.({ code: error.code || 'LOCK_RELEASE_FAILED' }, 'Não foi possível liberar a trava de atualização com segurança.'); }
      }
      this.running = false;
    }
  }
  async _run(command, args, cwd) {
    return this.run(command === 'npm' && process.platform === 'win32' ? 'npm.cmd' : command, args,
      { cwd, env: childEnvironment(), shell: false, encoding: 'utf8', timeout: 10 * 60_000, maxBuffer: 8 * 1024 * 1024 });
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
    const names = [...incoming, ...removed];
    const backup = path.join(this.directory, `backup-${Date.now()}-${randomUUID()}`);
    try {
      await fs.mkdir(backup, { mode: 0o700 });
      const report=await require('./data-backup').backupData(this.root, path.join(backup, 'protected-data'));
      result={...result,protectedBackup:{complete:report.complete,links:report.links.length}};
      if(!report.complete)this.logger.warn?.({code:'BACKUP_LINKS_RECORDED',links:report.links.length},'Atalhos externos/quebrados registrados no backup sem copiar destinos; os dados originais não são alterados.');
    } catch (error) { error.updateStage = 'backup dos dados e sessão'; throw error; }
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
      for (const file of files) {
        await atomicWrite(await safeTarget(this.root, file.path), await fs.readFile(path.join(stage, file.path)), file.mode === '100755' ? 0o755 : 0o644);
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
    return { ...result, backup: path.basename(backup), needsRestart: true };
  }
}
module.exports = { UpdateService, UpdateError, safeTarget, githubRepository, describeFailure };
