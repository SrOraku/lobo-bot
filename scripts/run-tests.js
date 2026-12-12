#!/usr/bin/env node
'use strict';
// Executor da suíte do Lobo Bot (é o que `npm test` roda).
//
//   npm test               roda todos os testes com recursos controlados e deixa um relatório
//   npm run test:staged    copia só os arquivos que o atualizador instala e roda os testes lá,
//                          exatamente como a atualização pelo WhatsApp faz (usado no CI)
//
// Por que existe, em vez de `node --test ...` direto:
//  • No servidor (Pterodactyl/Bronxys) o Node enxerga os núcleos da máquina inteira, mas o contêiner
//    tem pouca memória. Dezenas de processos de teste em paralelo podem ser mortos por falta de memória
//    sem dizer qual teste caiu. Aqui a concorrência acompanha a memória disponível.
//  • O atualizador roda isto herdando as variáveis do bot (dono, chaves, licença). Os testes recebem só
//    o necessário, com o mesmo ambiente do CI (NODE_ENV=test, sem licença), e nunca veem segredos.
//  • Quando algo reprova, grava um relatório com os testes reprovados, o código de saída, o sinal e o uso
//    de memória, e imprime um resumo legível. O atualizador usa isso para dizer EXATAMENTE o que falhou.
//
// O mesmo arquivo é o "reporter" do node:test (veja o fim): o executor o carrega em cada execução para
// receber os eventos de cada teste.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { privatePaths } = require('../src/utils/safe-os');

const ROOT = path.resolve(__dirname, '..');
const GUARD = './test/support/stdout-guard.js';
const MB = 1024 * 1024;
const MEMORY_PER_WORKER = 320 * MB;       // folga medida: cada processo de teste carrega banco, Baileys e imagens
const STAGE_DEADLINE_MS = 9 * 60_000;     // o atualizador antigo desiste aos 10 minutos sem dizer nada

// Só estas variáveis chegam aos testes. O resto (BOT_OWNER, chaves de API, licença, REDIS_URL...) fica de fora.
const KEEP_ENV = /^(?:PATH|HOME|USER|LOGNAME|SHELL|LANG|LANGUAGE|LC_[A-Z_]+|TZ|TERM|TMPDIR|TMP|TEMP|SYSTEMROOT|SYSTEMDRIVE|WINDIR|COMSPEC|PATHEXT|APPDATA|LOCALAPPDATA|USERPROFILE|HOMEDRIVE|HOMEPATH|PROGRAMDATA|PROGRAMFILES(?:\(X86\))?|NODE_PATH|NODE_OPTIONS|NODE_EXTRA_CA_CERTS|SSL_CERT_(?:FILE|DIR)|(?:HTTPS?|NO)_PROXY|FORCE_COLOR|NO_COLOR|CI|XDG_[A-Z_]+|npm_config_[a-z_]+|npm_execpath|npm_node_execpath|LOBO_TEST_[A-Z_]+|LOBO_NO_[A-Z_]+)$/i;

function testEnvironment(source = process.env) {
  if (source.LOBO_TEST_KEEP_ENV === '1') return { ...source, NODE_ENV: 'test' };
  const env = {};
  for (const [key, value] of Object.entries(source)) if (KEEP_ENV.test(key) && typeof value === 'string') env[key] = value;
  return { ...env, NODE_ENV: 'test', LOBO_API_URL: '', LOBO_LICENSE_KEY: '' }; // igual ao CI
}

// ── recursos ──
function memoryLimit(env = process.env) {
  const limits = [os.totalmem()];
  try { const constrained = process.constrainedMemory?.(); if (constrained > 0 && constrained < 2 ** 50) limits.push(constrained); } catch { /* sem cgroup */ }
  try { const available = process.availableMemory?.(); if (available > 0) limits.push(available); } catch { /* indisponível */ }
  const panel = Number(env.SERVER_MEMORY); // Pterodactyl informa a memória do servidor em MB
  if (Number.isFinite(panel) && panel > 0) limits.push(panel * MB);
  return Math.min(...limits);
}
function pickConcurrency({ env = process.env, cpus = os.availableParallelism?.() ?? os.cpus().length, memory = memoryLimit(env) } = {}) {
  const forced = Number.parseInt(env.LOBO_TEST_CONCURRENCY, 10);
  if (Number.isInteger(forced) && forced >= 1) return Math.min(forced, 32);
  const byCpu = Math.max(1, cpus - 1), byMemory = Math.max(1, Math.floor(memory / MEMORY_PER_WORKER));
  return Math.max(1, Math.min(byCpu, byMemory, 8));
}
function readCgroup() {
  const number = (file, key) => {
    try { const text = fs.readFileSync(file, 'utf8'); if (!key) return Number(text.trim()); const match = new RegExp(`^${key} (\\d+)$`, 'm').exec(text); return match ? Number(match[1]) : null; }
    catch { return null; }
  };
  return { oomKills: number('/sys/fs/cgroup/memory.events', 'oom_kill'), peakBytes: number('/sys/fs/cgroup/memory.peak') };
}

// ── mensagens seguras (sem caminhos da máquina, sem segredos) ──
// os.homedir() lança erro sem HOME e sem entrada no /etc/passwd (contêiner com uid numérico): por isso o helper seguro. Antes, isso
// derrubava o reporter antes de registrar a falha e o relatório saía sem o teste que reprovou.
function clean(text, root = process.cwd()) {
  let line = String(text ?? '').split('\n').map(item => item.trim()).filter(Boolean).slice(0, 3).join(' ⏎ ');
  for (const [from, to] of privatePaths(root)) line = line.split(from).join(to);
  return line
    .replace(/((?:key|token|secret|senha|password|authorization)\s*[=:]\s*)\S+/gi, '$1***')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, 300);
}
const relative = (file, root = process.cwd()) => String(file || '').startsWith(root) ? path.relative(root, file).split(path.sep).join('/') : String(file || '').slice(0, 120);

// ── arquivos de teste ──
function collectFiles(root = ROOT) {
  const list = directory => {
    try { return fs.readdirSync(path.join(root, directory)).filter(name => name.endsWith('.test.js')).sort().map(name => `${directory}/${name}`); }
    catch { return []; }
  };
  return [...list('test'), ...list('addons/alcateia/test')];
}
// O segundo reporter (este arquivo) não imprime nada: grava os fatos em LOBO_TEST_EVENTS, de forma síncrona,
// para que nada se perca se o executor for encerrado à força.
function buildArgs({ files, concurrency, reporter = __filename }) {
  return ['--test', `--test-concurrency=${concurrency}`, '--require', GUARD,
    '--test-reporter=tap', '--test-reporter-destination=stdout',
    `--test-reporter=${reporter}`, '--test-reporter-destination=stdout', ...files];
}

// Dentro da pasta de preparo do atualizador (updates/stage-*), o relatório vai para updates/, que sobrevive à limpeza.
function defaultReportFile(root = ROOT, env = process.env) {
  if (env.LOBO_TEST_REPORT) return path.resolve(env.LOBO_TEST_REPORT);
  const parent = path.dirname(root);
  return path.basename(parent) === 'updates' && /^stage-/.test(path.basename(root)) ? path.join(parent, 'last-test-report.json') : null;
}

// ── atualizador antigo ──
// Atualizadores anteriores a 08/12/2026 rodam este executor na pasta de preparo, mas não passam LOBO_TEST_REPORT
// nem mostram a saída dos testes: no console aparece só "testes críticos / UPDATE_FAILED". Nesse caso o executor
// registra o motivo ele mesmo, em texto, e escreve o resumo no console da hospedagem.
const legacyUpdater = (root, reportFile, env = process.env) => Boolean(reportFile) && !env.LOBO_TEST_REPORT && reportFile === defaultReportFile(root, env);
const LEGACY_TEXT = 'ERRO-DOS-TESTES.txt';
// Sobe pelos processos pais até o bot (o primeiro "node" que não é o npm): a saída dele é o console da Bronxys.
function findConsole({ proc = '/proc', pid = process.ppid, depth = 8 } = {}) {
  for (let step = 0; step < depth && pid > 1; step++) {
    let cmdline = '', stat = '';
    try { cmdline = fs.readFileSync(path.join(proc, String(pid), 'cmdline'), 'utf8').split('\0').filter(Boolean).join(' '); stat = fs.readFileSync(path.join(proc, String(pid), 'stat'), 'utf8'); } catch { return null; }
    const [program = ''] = cmdline.split(' ');
    if (/(^|\/)node(js)?$/.test(program) && !/npm(-cli)?(\.js)?\b|\/npm\b/.test(cmdline)) {
      const target = path.join(proc, String(pid), 'fd', '1');
      return fs.existsSync(target) ? target : null;
    }
    const ppid = Number(stat.slice(stat.lastIndexOf(')') + 1).trim().split(/\s+/)[1]);
    if (!Number.isInteger(ppid) || ppid === pid) return null;
    pid = ppid;
  }
  return null;
}
// Linhas no formato que os atualizadores de dezembro/2026 já sabem ler: eles põem "Testes que falharam: ..." na
// mensagem do WhatsApp, no console e em updates/last-error.json. Só caminhos de arquivo, nunca o texto do erro.
function legacyTapLines(report) {
  const files = [...new Set(report.failed.map(item => item.file).filter(file => /^(?:test|addons\/[\w-]+\/test)\/[\w./-]{1,90}\.[cm]?js$/.test(String(file))))];
  return files.slice(0, 3).map((file, index) => `not ok ${index + 1} - ${file}\n`).join('');
}
// O console da Pterodactyl é um terminal (/dev/tty) herdado por todos os processos do bot; se não for, tenta a saída
// do próprio processo do bot. Qualquer recusa do sistema só deixa de mostrar: o arquivo continua gravado.
function writeConsole(text, paths) {
  for (const target of paths) {
    if (!target) continue;
    try { const fd = fs.openSync(target, 'a'); try { fs.writeSync(fd, text); } finally { fs.closeSync(fd); } return target; } catch { /* tenta o próximo */ }
  }
  return null;
}
function announceLegacy(report, reportFile, { ttyPath = '/dev/tty', consolePath } = {}) {
  const textFile = path.join(path.dirname(reportFile), LEGACY_TEXT);
  if (report.ok) { try { fs.rmSync(textFile, { force: true }); } catch { /* nada a limpar */ } return null; }
  const body = [`Atualização recusada nos testes críticos em ${report.at || new Date().toISOString()}.`,
    'Nada foi aplicado: o bot continua na versão anterior, com dados e sessão intactos.', '', summary(report, path.join('updates', path.basename(reportFile))).replace(/\x1b\[[0-9;]*m/g, ''),
    'Envie este arquivo (ou o updates/last-test-report.json) para o suporte do Lobo Bot.'].join('\n') + '\n';
  try { fs.writeFileSync(textFile, body, { mode: 0o600 }); } catch { /* o JSON continua existindo */ }
  writeConsole('\n🧪 [atualizador] Motivo da falha nos testes críticos:\n' + body, [ttyPath, consolePath === undefined ? findConsole() : consolePath]);
  return textFile;
}

// ── relatório ──
function parseEvents(text, root = ROOT) {
  const failed = [], perFile = new Map();
  let counts = {};
  for (const line of String(text || '').split('\n')) {
    let event; try { event = JSON.parse(line); } catch { continue; }
    if (event.t === 'e') perFile.set(event.f, (perFile.get(event.f) || 0) + (event.ms || 0));
    else if (event.t === 'fail') failed.push({ file: event.file, name: String(event.name).slice(0, 160), line: event.line, kind: event.kind, code: event.code, message: event.message });
    else if (event.t === 'counts') counts = { ...counts, ...event.counts };
  }
  const slowest = [...perFile].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([file, ms]) => ({ file, ms: Math.round(ms) }));
  return { failed, unfinished: [], counts, slowest, files: perFile.size, root };
}
function buildReport({ parsed, code, signal, timedOut, startedAt, finishedAt, concurrency, cgroupBefore = {}, cgroupAfter = {}, memory, node = process.versions.node }) {
  const oomKills = Number.isFinite(cgroupAfter.oomKills) && Number.isFinite(cgroupBefore.oomKills) ? cgroupAfter.oomKills - cgroupBefore.oomKills : null;
  const killed = signal === 'SIGKILL' || code === 137 || parsed.failed.some(item => /SIGKILL|signal/i.test(`${item.message}`));
  return {
    at: new Date(finishedAt).toISOString(), ok: code === 0 && !timedOut && !signal,
    exitCode: Number.isInteger(code) ? code : null, signal: signal || null, timedOut: !!timedOut,
    suspectedMemoryKill: killed || (oomKills || 0) > 0, oomKills,
    durationMs: finishedAt - startedAt, concurrency, node, platform: `${process.platform}-${process.arch}`,
    memory: { limitMb: Math.round(memory / MB), cgroupPeakMb: Number.isFinite(cgroupAfter.peakBytes) ? Math.round(cgroupAfter.peakBytes / MB) : null },
    counts: parsed.counts, failed: parsed.failed.slice(0, 40), unfinished: parsed.unfinished.slice(0, 20), slowest: parsed.slowest,
  };
}
function summary(report, reportFile) {
  const c = report.counts || {};
  const lines = ['', '══════════ RESUMO DOS TESTES ══════════',
    `${report.ok ? '✅ APROVADO' : '❌ REPROVADO'} • saída ${report.exitCode ?? '-'}${report.signal ? ` • sinal ${report.signal}` : ''} • ${c.pass ?? '?'} ok, ${c.fail ?? 0} falhas, ${c.skipped ?? 0} ignorados • ${(report.durationMs / 1000).toFixed(0)}s • ${report.concurrency} em paralelo • Node ${report.node}`];
  if (report.timedOut) lines.push('⏱️ Tempo esgotado: o executor encerrou os testes para não ficar preso sem explicação.');
  if (report.suspectedMemoryKill) lines.push(`🧠 Suspeita de falta de memória (limite ~${report.memory.limitMb} MB${report.oomKills ? `, ${report.oomKills} encerramentos pelo sistema` : ''}). Tente LOBO_TEST_CONCURRENCY=1.`);
  for (const item of report.failed.slice(0, 15)) lines.push(`  ✖ ${item.file}${item.line ? `:${item.line}` : ''}${item.name && item.name !== item.file ? ` › ${item.name}` : ''} — ${item.message || item.kind || 'falhou'}`);
  if (report.failed.length > 15) lines.push(`  … e mais ${report.failed.length - 15}`);
  for (const item of report.unfinished.slice(0, 10)) lines.push(`  ⏳ não terminou: ${item}`);
  if (reportFile) lines.push(`📄 Relatório: ${reportFile}`);
  lines.push('═══════════════════════════════════════', '');
  return lines.join('\n');
}

// Linux: arquivos de teste em execução agora (filhos diretos do executor). O node:test só entrega os eventos de um
// arquivo quando ele termina, então, num teste travado, é o sistema que sabe quem está rodando.
function runningTestFiles(parentPid, procRoot = '/proc') {
  const found = [];
  try {
    for (const entry of fs.readdirSync(procRoot)) {
      if (!/^\d+$/.test(entry)) continue;
      try {
        const stat = fs.readFileSync(path.join(procRoot, entry, 'stat'), 'utf8');
        if (Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]) !== parentPid) continue;
        const arg = fs.readFileSync(path.join(procRoot, entry, 'cmdline'), 'utf8').split('\0').filter(Boolean).find(item => /\.test\.js$/.test(item));
        if (arg) found.push(relative(arg));
      } catch { /* o processo acabou de terminar */ }
    }
  } catch { /* sem /proc (Windows/macOS) */ }
  return found.sort();
}

// ── execução ──
function runSuite({ root = ROOT, env = process.env, files = collectFiles(root), concurrency = pickConcurrency({ env }), reportFile = defaultReportFile(root, env),
  deadlineMs = Number(env.LOBO_TEST_DEADLINE_MS) || (reportFile && path.basename(root).startsWith('stage-') ? STAGE_DEADLINE_MS : 0),
  out = process.stdout, stdio = 'inherit', spawnFn = spawn, now = Date.now, announce = announceLegacy } = {}) {
  return new Promise(resolve => {
    // Ao lado do relatório quando existe (updates/): o /tmp de hospedagens pode ser pequeno ou restrito.
    const eventsDir = reportFile ? path.dirname(reportFile) : os.tmpdir();
    try { fs.mkdirSync(eventsDir, { recursive: true }); } catch { /* a escrita dos eventos avisa sozinha */ }
    const eventsFile = path.join(eventsDir, `lobo-test-events-${process.pid}-${now()}.ndjson`);
    const startedAt = now(), cgroupBefore = readCgroup(), memory = memoryLimit(env);
    const child = spawnFn(process.execPath, buildArgs({ files, concurrency }), { cwd: root, env: { ...testEnvironment(env), LOBO_TEST_EVENTS: eventsFile }, stdio });
    let timedOut = false, finished = false, timer, killTimer, hung = [];
    if (deadlineMs > 0) {
      timer = setTimeout(() => { timedOut = true; hung = runningTestFiles(child.pid); child.kill('SIGTERM'); killTimer = setTimeout(() => child.kill('SIGKILL'), 5000); killTimer.unref?.(); }, deadlineMs);
      timer.unref?.();
    }
    const done = (code, signal) => {
      if (finished) return; finished = true; clearTimeout(timer); clearTimeout(killTimer);
      let text = ''; try { text = fs.readFileSync(eventsFile, 'utf8'); } catch { /* sem eventos */ }
      try { fs.rmSync(eventsFile, { force: true }); } catch { /* já removido */ }
      const finishedAt = now();
      const parsed = parseEvents(text, root); parsed.unfinished = hung;
      const report = buildReport({ parsed, code, signal, timedOut, startedAt, finishedAt, concurrency, cgroupBefore, cgroupAfter: readCgroup(), memory });
      if (reportFile) { try { fs.mkdirSync(path.dirname(reportFile), { recursive: true }); fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 }); } catch { /* o resumo no console ainda sai */ } }
      const legacy = legacyUpdater(root, reportFile, env);
      if (legacy) { try { announce(report, reportFile); } catch { /* só um auxílio */ } }
      try { out.write((legacy && !report.ok ? legacyTapLines(report) : '') + summary(report, reportFile)); } catch { /* console fechado */ }
      resolve({ report, exitCode: timedOut ? 124 : Number.isInteger(code) ? code : 1 });
    };
    child.once('error', error => { out.write(`Não foi possível iniciar os testes: ${clean(error.message, root)}\n`); done(1, null); });
    child.once('exit', done);
  });
}

// ── execução "como o atualizador": só os arquivos gerenciados, numa pasta nova ──
// A pasta de preparo fica onde o atualizador a cria: <instalação>/updates/stage-*. Na hospedagem a instalação costuma ser uma cópia
// git (Git Clone), então há um .git ACIMA da pasta de preparo. O modo preparado imita isso: um teste que chamava `git ls-files`
// passava no CI (sem .git acima) e reprovava na Bronxys ("testes críticos"), porque o git achava o .git da instalação e devolvia 0 arquivos.
function stageFromTree(root = ROOT) {
  const { managedPath } = require('../src/updater/source');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-staged-'));
  const stage = path.join(base, 'updates', 'stage-ci');
  fs.mkdirSync(stage, { recursive: true });
  let gitParent = false;
  try { gitParent = spawnSync('git', ['init', '-q', base], { stdio: 'ignore' }).status === 0; } catch { /* sem git: segue sem a cópia git */ }
  const skip = new Set(['node_modules', '.git', 'data', 'sessions', 'auth', 'storage', 'logs', 'backups', 'updates']);
  const copied = [];
  (function walk(directory) {
    for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const name = directory ? `${directory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(name);
      else if (entry.isFile() && managedPath(name)) {
        fs.mkdirSync(path.dirname(path.join(stage, name)), { recursive: true });
        fs.copyFileSync(path.join(root, name), path.join(stage, name)); copied.push(name);
      }
    }
  })('');
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(stage, 'node_modules'), 'dir');
  return { stage, base, copied, gitParent };
}

function stagedEnvironment(source = process.env) { const env = { ...source }; delete env.CI; return env; }

async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--staged')) {
    const { stage, base, copied, gitParent } = stageFromTree();
    console.log(`📦 Simulando o atualizador: ${copied.length} arquivos gerenciados copiados para updates/stage-ci${gitParent ? ', dentro de uma cópia git (como a instalação na hospedagem)' : ''}.`);
    // O servidor não define CI; sem isso os testes que dependem de arquivos fora do que o atualizador instala (docs/, .github/)
    // têm de se virar sozinhos, que é exatamente o que este modo existe para provar.
    try { return (await runSuite({ root: stage, env: stagedEnvironment() })).exitCode; }
    finally { fs.rmSync(base, { recursive: true, force: true }); }
  }
  return (await runSuite()).exitCode;
}

// ── reporter do node:test: uma linha JSON por fato relevante (sobrevive a um encerramento forçado) ──
// Falha de arquivo (erro ao carregar, processo morto) chega só como "test failed"; o motivo de verdade
// vem no stderr do processo, então guardamos o começo e o fim dele por arquivo.
function stderrReason(text) {
  const lines = String(text || '').split('\n').map(item => item.trim()).filter(item => item && !/^Node\.js v\d/.test(item) && !/^at /.test(item));
  const hit = lines.find(item => /(?:Error|ERR_[A-Z_]+|Cannot find module|SIGKILL|ENOMEM|heap out of memory|FATAL)/.test(item));
  return clean(hit || lines.at(-1) || 'o processo do teste terminou sem relatar nada (encerrado de repente: memória ou sinal do sistema)');
}
async function* reporter(source) {
  const sink = process.env.LOBO_TEST_EVENTS;
  const record = value => { if (sink) { try { fs.appendFileSync(sink, JSON.stringify(value) + '\n'); } catch { /* o relatório é só um auxílio */ } } };
  const noise = new Map();
  for await (const { type, data } of source) {
    if (type === 'test:stderr') {
      const file = relative(data.file), kept = noise.get(file) || { head: '', tail: '' };
      if (kept.head.length < 3000) kept.head += data.message; else kept.tail = (kept.tail + data.message).slice(-1000);
      noise.set(file, kept);
    } else if (type === 'test:pass' || type === 'test:fail') {
      const file = relative(data.file || data.name);
      if (data.name !== file) record({ t: 'e', f: file, ms: data.details?.duration_ms });
      if (type === 'test:fail') {
        const error = data.details?.error, kind = error?.failureType;
        if (kind === 'subtestsFailed') continue;
        const generic = !error?.message || error.message === 'test failed';
        const reason = generic && data.name === file ? stderrReason((noise.get(file)?.head || '') + (noise.get(file)?.tail || '')) : clean(error?.message || error?.cause?.message);
        record({ t: 'fail', file, name: data.name, line: data.line, kind, code: error?.code, message: reason });
      }
    } else if (type === 'test:diagnostic') {
      const match = /^(tests|pass|fail|cancelled|skipped|todo) (\d+)$/.exec(String(data.message || ''));
      if (match) record({ t: 'counts', counts: { [match[1]]: Number(match[2]) } });
    }
  }
}

module.exports = reporter;
Object.assign(reporter, { testEnvironment, pickConcurrency, memoryLimit, readCgroup, clean, collectFiles, buildArgs, defaultReportFile,
  parseEvents, buildReport, summary, runSuite, runningTestFiles, stageFromTree, stagedEnvironment, main, stderrReason, KEEP_ENV,
  legacyUpdater, findConsole, announceLegacy, legacyTapLines, writeConsole, LEGACY_TEXT });

if (require.main === module) main().then(code => { process.exitCode = code; }, error => { console.error(clean(error?.stack || error)); process.exitCode = 1; });
