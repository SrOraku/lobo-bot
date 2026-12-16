#!/usr/bin/env node
'use strict';
// Diagnóstico da instalação do Lobo Bot — SOMENTE LEITURA (npm run diagnostico).
//
// Feito para a hospedagem sem terminal (Bronxys/Pterodactyl): coloque `node scripts/diagnostico-instalacao.js` no campo EXTRA da
// inicialização, reinicie o servidor e leia o console. Ele nunca altera, move nem apaga nada, não lê o conteúdo do .env, das sessões
// nem do banco, e termina com código 0 para não impedir o bot de iniciar logo depois (o campo EXTRA roda antes do START).
//
// Responde: qual versão está instalada, se os arquivos conferem com o manifesto, se as dependências carregam, quanta memória/CPU o
// servidor oferece, se a instalação é uma cópia git, o que a última atualização tentou e POR QUE falhou (inclusive os testes que reprovaram).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { privatePaths } = require('../src/utils/safe-os');

const MB = 1024 * 1024;
const ROOT = path.resolve(__dirname, '..');

const readText = file => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };
const readJSON = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const exists = file => { try { fs.accessSync(file); return true; } catch { return false; } };
const stat = file => { try { return fs.statSync(file); } catch { return null; } };
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const short = sha => (typeof sha === 'string' && /^[0-9a-f]{7,40}$/.test(sha) ? sha.slice(0, 7) : '—');

// Texto de erro vindo de arquivos do servidor: sem caminhos da máquina, sem controle, curto.
function clean(text, root, max = 200) {
  let value = String(text ?? '');
  for (const [from, to] of privatePaths(root)) value = value.split(from).join(to);
  value = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function managedFiles(root) {
  let managedPath;
  try { ({ managedPath } = require(path.join(root, 'src/updater/source'))); } catch { /* instalação sem o atualizador: sem a lista de residuais */ }
  if (typeof managedPath !== 'function') return null;
  const found = [];
  const skip = new Set(['node_modules', '.git', 'data', 'sessions', 'auth', 'storage', 'logs', 'backups', 'updates']);
  (function walk(directory) {
    let entries; try { entries = fs.readdirSync(path.join(root, directory), { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (skip.has(entry.name)) continue;
      const name = directory ? `${directory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(name); else if (entry.isFile() && managedPath(name)) found.push(name);
    }
  })('');
  return found;
}

function diagnose({ root = ROOT, env = process.env, node = process.versions.node } = {}) {
  const out = [], problems = [];
  const line = (text = '') => out.push(text);
  const problem = text => { problems.push(text); line(`  ⚠️  ${text}`); };
  const heading = text => { line(); line(`── ${text} ──`); };

  line('══════════ DIAGNÓSTICO DA INSTALAÇÃO (somente leitura) ══════════');

  heading('Ambiente');
  const limits = [os.totalmem()];
  try { const constrained = process.constrainedMemory?.(); if (constrained > 0 && constrained < 2 ** 50) limits.push(constrained); } catch { /* sem cgroup */ }
  const panel = Number(env.SERVER_MEMORY); if (Number.isFinite(panel) && panel > 0) limits.push(panel * MB);
  const limit = Math.min(...limits);
  let free = null; try { free = process.availableMemory?.(); } catch { /* indisponível */ }
  line(`  Node.js ${node} • ${process.platform}-${process.arch} • ${os.availableParallelism?.() ?? os.cpus().length} CPU(s) visíveis`);
  line(`  Memória do servidor: ~${Math.round(limit / MB)} MB${free ? ` (livre agora: ~${Math.round(free / MB)} MB)` : ''}`);
  const major = Number(String(node).split('.')[0]);
  if (!(major >= 22)) problem(`Node.js ${node} é antigo: o bot exige 22.12 ou mais novo.`);
  if (limit < 700 * MB) problem(`Pouca memória (~${Math.round(limit / MB)} MB): os testes da atualização rodam um de cada vez, e a atualização pode ser encerrada pela hospedagem.`);

  heading('Instalação');
  const pkg = readJSON(path.join(root, 'package.json'));
  const baileys = readJSON(path.join(root, 'node_modules/@whiskeysockets/baileys/package.json'));
  line(`  Pacote: ${pkg?.name || '—'} ${pkg?.version || '—'} • Baileys instalado: ${baileys?.version || 'não encontrado'}`);
  if (!baileys) problem('O Baileys não está em node_modules: o bot não conecta ao WhatsApp. Reinicie com a opção de instalar módulos ligada.');
  const gitDir = stat(path.join(root, '.git'));
  if (gitDir) {
    let head = '', dirty = null;
    try {
      const rev = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 5000 }); if (rev.status === 0) head = rev.stdout.trim();
      const status = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8', timeout: 15000 }); if (status.status === 0) dirty = status.stdout.split('\n').filter(Boolean).length;
    } catch { /* sem git */ }
    line(`  Cópia git: sim (commit do git ${short(head)}${dirty === null ? '' : `, ${dirty} arquivo(s) diferentes do git`}).`);
    line('  Isso é normal: a pasta de preparo da atualização (updates/stage-*) fica DENTRO desta cópia git. Não use "git reset" nem "git clean".');
    if (dirty > 0) line('  O "Git Pull" da hospedagem pode recusar por causa dessas diferenças (a atualização pelo WhatsApp não usa o git).');
  } else line('  Cópia git: não.');
  const source = readText(path.join(root, 'src/updater/source.js'));
  if (!source) problem('src/updater/source.js não existe: o atualizador está incompleto.');
  else if (/MAX_FILES\s*=\s*Infinity/.test(source)) line('  Atualizador: versão nova (sem limite de quantidade de arquivos).');
  else if (/files\.length\s*>\s*(\d+)/.test(source)) {
    const limitFiles = Number(/files\.length\s*>\s*(\d+)/.exec(source)[1]);
    line(`  Atualizador: versão antiga (limite de ${limitFiles} arquivos${limitFiles === 500 ? '' : ', editado à mão'}).`);
    if (limitFiles <= 500) problem('O atualizador antigo recusa versões com mais de 500 arquivos, e a main pode passar disso. Siga o passo manual de docs/ATUALIZACAO-BRONXYS.md para instalar o atualizador novo (sem limite).');
  } else line('  Atualizador: versão intermediária.');
  const hasDiagnosis = /diagnostico/.test(readText(path.join(root, 'src/commands/update.js')));
  line(`  Comando !atualizar diagnostico: ${hasDiagnosis ? 'existe' : 'ainda não existe (atualizador antigo)'}.`);

  heading('Atualização');
  const updates = path.join(root, 'updates');
  const state = readJSON(path.join(updates, 'state.json'));
  if (state) line(`  Última instalada: ${state.at || '—'} • commit ${short(state.sha)} • integridade ${state.integrity || '—'} • ${Array.isArray(state.files) ? state.files.length : '?'} arquivos registrados`);
  else line('  Nenhuma atualização registrada em updates/state.json (instalação feita por ZIP ou git).');
  if (exists(path.join(updates, 'apply-journal.json'))) problem('Há uma atualização interrompida no meio (updates/apply-journal.json). O atualizador a recupera sozinho na próxima tentativa; não apague a pasta updates/.');
  if (exists(path.join(updates, 'pending-release.json'))) line('  Há uma versão em período de saúde (aguarde 3 minutos de conexão estável antes de outra atualização).');
  let stages = []; try { stages = fs.readdirSync(updates).filter(name => /^stage-/.test(name)); } catch { /* sem updates/ */ }
  if (stages.length) line(`  Pastas de preparo sobrando de tentativas anteriores: ${stages.length} (podem ser apagadas depois, com o bot parado; este script não apaga nada).`);

  const error = readJSON(path.join(updates, 'last-error.json'));
  if (error) {
    line(`  Última falha (${clean(error.at, root, 40)}): etapa "${clean(error.stage, root, 60)}", código ${clean(error.code, root, 40)}.`);
    if (error.reason) line(`    ${clean(error.reason, root)}`);
    if (error.detail) line(`    Detalhe: ${clean(error.detail, root)}`);
  } else line('  Nenhuma falha registrada em updates/last-error.json.');
  const report = readJSON(path.join(updates, 'last-test-report.json'));
  if (report) {
    const counts = report.counts || {};
    line(`  Último relatório de testes (${clean(report.at, root, 40)}): ${report.ok ? 'APROVADO' : 'REPROVADO'} • ${counts.pass ?? '?'} ok, ${counts.fail ?? 0} falhas • saída ${report.exitCode ?? '—'}${report.signal ? ` • sinal ${clean(report.signal, root, 20)}` : ''} • Node ${clean(report.node, root, 20)} • ${report.concurrency ?? '?'} em paralelo • ${Math.round((report.durationMs || 0) / 1000)}s`);
    if (report.timedOut) problem('Os testes passaram do tempo limite e foram encerrados.');
    if (report.suspectedMemoryKill) problem(`Suspeita de falta de memória durante os testes (limite ~${report.memory?.limitMb ?? '?'} MB). Crie a variável LOBO_TEST_CONCURRENCY com o valor 1 no painel.`);
    for (const item of (Array.isArray(report.failed) ? report.failed : []).slice(0, 15)) {
      problem(`Teste reprovado: ${clean(item.file, root, 90)}${item.line ? `:${Number(item.line) || ''}` : ''} › ${clean(item.name, root, 110)} — ${clean(item.message || item.kind || 'falhou', root, 160)}`);
    }
    if ((report.failed || []).length > 15) line(`  … e mais ${report.failed.length - 15} teste(s) reprovado(s).`);
  } else line('  Nenhum relatório de testes em updates/last-test-report.json.');

  heading('Arquivos (conferência com manifest.json)');
  const manifest = readJSON(path.join(root, 'manifest.json'));
  if (!manifest?.files) problem('manifest.json ausente ou ilegível: não dá para conferir a integridade dos arquivos.');
  else {
    const names = Object.keys(manifest.files);
    const missing = [], changed = [];
    for (const name of names) {
      const file = path.join(root, name);
      if (!stat(file)?.isFile()) missing.push(name);
      else { let hash = ''; try { hash = sha256(file); } catch { /* ilegível */ } if (hash !== manifest.files[name]) changed.push(name); }
    }
    const installed = managedFiles(root);
    const extra = installed ? installed.filter(name => !(name in manifest.files) && name !== 'manifest.json' && name !== 'manifest.sig') : null;
    line(`  ${names.length} arquivos no manifesto: ${names.length - missing.length - changed.length} conferem • ${changed.length} diferentes • ${missing.length} ausentes${extra ? ` • ${extra.length} fora do manifesto (resíduos de versões anteriores)` : ''}.`);
    for (const name of changed.slice(0, 10)) line(`    ≠ ${name}`);
    for (const name of missing.slice(0, 10)) line(`    − ${name}`);
    if (extra?.length) {
      for (const name of extra.slice(0, 8)) line(`    + ${name}`);
      line('    Resíduos não atrapalham a atualização (ela monta os testes numa pasta nova só com os arquivos da versão).');
    }
    if (changed.length || missing.length) problem(`${changed.length + missing.length} arquivo(s) não conferem com o manifesto desta instalação. Uma atualização (!atualizar bot) reaplica os arquivos corretos.`);
  }

  heading('Dependências');
  if (!exists(path.join(root, 'node_modules'))) problem('Pasta node_modules ausente.');
  else {
    try {
      const Database = require(path.join(root, 'node_modules/better-sqlite3'));
      const db = new Database(':memory:'); db.prepare('select 1').get(); db.close();
      line('  better-sqlite3: carrega e abre um banco em memória.');
    } catch (error) { problem(`better-sqlite3 não carrega: ${clean(error.message, root)}. Costuma ser versão do Node diferente da usada para instalar; reinicie com a opção de instalar módulos ligada.`); }
    try { const sharp = require(path.join(root, 'node_modules/sharp')); line(`  sharp: carrega (libvips ${sharp.versions?.vips || '?'}).`); }
    catch (error) { problem(`sharp não carrega: ${clean(error.message, root)}.`); }
    const lock = readJSON(path.join(root, 'package-lock.json'));
    const lockedBaileys = lock?.packages?.['node_modules/@whiskeysockets/baileys']?.version;
    if (lockedBaileys && baileys?.version && lockedBaileys !== baileys.version) problem(`Baileys instalado (${baileys.version}) difere do package-lock.json (${lockedBaileys}).`);
  }

  heading('Dados protegidos (só existência; nada é lido nem alterado)');
  for (const [name, label] of [['.env', 'configuração (.env)'], ['sessions', 'sessão do WhatsApp'], ['auth', 'credenciais (auth)'], ['data', 'banco de dados (data/)'], ['storage', 'dados dos jogos (storage/)'], ['backups', 'backups']]) {
    const info = stat(path.join(root, name));
    line(`  ${info ? '✅' : '—'} ${label}${info?.isDirectory() ? ` • ${(() => { try { return fs.readdirSync(path.join(root, name)).length; } catch { return '?'; } })()} item(ns)` : info ? ` • ${Math.round(info.size / 1024)} KB` : ' • não existe'}`);
  }
  const db = stat(path.join(root, 'data/lobo.db'));
  if (db) line(`  ✅ data/lobo.db • ${(db.size / MB).toFixed(1)} MB`);
  // Chave da API Bronxys: só se existe e de onde vem; o conteúdo nunca é lido.
  const keyFile = stat(path.join(root, 'data/bronxys-api-key'));
  line(String(env.BRONXYS_API_KEY || '').trim() ? '  ✅ chave da API Bronxys • variável BRONXYS_API_KEY (sobrevive a reinstalar a pasta)'
    : keyFile?.isFile() ? '  ✅ chave da API Bronxys • arquivo privado data/bronxys-api-key (some se a pasta do bot for recriada)'
      : '  — chave da API Bronxys • não configurada (use !apibronxys chave SUA_CHAVE ou BRONXYS_API_KEY)');

  line();
  line(problems.length ? `⚠️  ${problems.length} ponto(s) de atenção encontrado(s) acima.` : '✅ Nenhum problema encontrado.');
  line('══════════════════════════════════════════════════════════════');
  return { text: out.join('\n'), problems };
}

module.exports = { diagnose, clean };
if (require.main === module) {
  try { console.log(diagnose().text); }
  catch (error) { console.log(`Não foi possível concluir o diagnóstico: ${clean(error?.message, ROOT)}`); }
  process.exitCode = 0; // nunca impede o bot de iniciar
}
