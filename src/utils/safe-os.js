'use strict';
// Leitura dos diretórios "casa" e temporário do sistema sem nunca lançar erro.
//
// os.homedir() lança ERR_SYSTEM_ERROR (uv_os_homedir ENOENT) quando HOME não está definido e o usuário do processo
// não tem entrada no /etc/passwd, o que acontece em contêineres iniciados com um uid numérico (hospedagens como a
// Bronxys/Pterodactyl). Estas funções só servem para esconder caminhos em mensagens; uma mensagem de falha nunca
// pode virar outra falha por causa disso (foi o que escondeu o motivo dos "testes críticos" reprovados).
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

function safe(read) {
  try { const value = read(); return typeof value === 'string' ? value : ''; } catch { return ''; }
}

const homeDir = () => safe(() => os.homedir());
const tempDir = () => safe(() => os.tmpdir());

// Pares [caminho, substituto] que valem a pena esconder: vazios e "/" são ignorados (trocar "/" estragaria o texto inteiro).
function privatePaths(root) {
  return [[root, '<raiz>'], [homeDir(), '~'], [tempDir(), '<tmp>']].filter(([from]) => typeof from === 'string' && from.length > 1);
}

// ── espaço em disco, limpeza segura e logs (seção 17: nada de ENOSPC no meio de uma atualização) ──
const MiB = 1024 * 1024;

// Espaço livre (bytes) para quem não é root no volume do diretório. null = o sistema não informa (não é erro: quem chama segue).
function freeSpace(dir) {
  try { const info = fs.statfsSync(dir); const free = Number(info.bavail) * Number(info.bsize); return Number.isFinite(free) ? free : null; }
  catch { return null; }
}

// Sobras do próprio bot (caminhos completos, sem apagar nada): pastas lobo-* na pasta temporária com mais de "olderThanMs"
// (padrão 1 hora; as recentes podem estar em uso por um comando de mídia) e, com staleStages, as stage-* de atualizações
// interrompidas. Link simbólico nunca entra.
function ownTemporaries({ tmp = tempDir(), updates = null, olderThanMs = 60 * 60_000, now = Date.now(), staleStages = false } = {}) {
  const found = [];
  const sweep = (dir, pattern, ignoreAge = false) => {
    let names = [];
    try { names = fs.readdirSync(dir); } catch { return; }
    for (const name of names) {
      if (!pattern.test(name)) continue;
      const target = path.join(dir, name);
      try {
        const info = fs.lstatSync(target);
        if (info.isSymbolicLink() || !info.isDirectory()) continue;
        if (!ignoreAge && now - info.mtimeMs < olderThanMs) continue;
        found.push(target);
      } catch { /* sumiu no meio da leitura */ }
    }
  };
  if (tmp) sweep(tmp, /^lobo-[\w.-]+$/);
  // As pastas stage-* só são apagadas por quem já tem a trava de atualização (ninguém mais usa a pasta de preparo).
  if (updates && staleStages) sweep(updates, /^stage-[\w.-]+$/, true);
  return found;
}

// Remove SÓ o que o próprio bot cria e já ficou para trás (veja ownTemporaries). Nunca mexe em sessões, bancos,
// configurações, backups ou arquivos pessoais, e nunca segue link simbólico (rmSync apaga o atalho, não o destino).
function cleanOwnTemporaries(options = {}) {
  const removed = [];
  for (const target of ownTemporaries(options)) {
    try { fs.rmSync(target, { recursive: true, force: true }); removed.push(path.basename(target)); }
    catch { /* melhor esforço: o que não deu para apagar fica */ }
  }
  return removed;
}

// Tamanho (bytes, como o gerenciador de arquivos mostra) de um arquivo ou pasta. Não segue link simbólico e para quando o
// orçamento acaba (budget.partial = true): uma pasta gigante nunca prende o bot. "skip" deixa nomes de fora da conta.
async function sizeOf(target, budget = { left: 500_000, until: Date.now() + 25_000 }, skip = null) {
  let total = 0;
  const stack = [target];
  while (stack.length) {
    if (budget.left-- <= 0 || Date.now() > budget.until) { budget.partial = true; break; }
    const current = stack.pop();
    let info;
    try { info = await fs.promises.lstat(current); } catch { continue; }
    if (info.isDirectory()) {
      let names = [];
      try { names = await fs.promises.readdir(current); } catch { continue; }
      for (const name of names) if (!skip?.(name)) stack.push(path.join(current, name));
    } else if (info.isFile()) total += info.size;
  }
  return total;
}

// Logs diários do bot: lobo-AAAA-MM-DD.log e a cópia girada lobo-AAAA-MM-DD.log.1.
const DAILY_LOG = /^lobo-\d{4}-\d{2}-\d{2}\.log(?:\.1)?$/;

// Logs: apaga os diários com mais de "keepDays" dias (padrão 7), depois os mais antigos até o conjunto caber em
// "maxTotalBytes" (padrão 20 MB; "keep", o arquivo em uso, nunca sai), e gira o error.log quando passa de "maxBytes"
// (guarda 1 cópia). Só toca em arquivos de log do bot. dryRun: só diz o que faria.
function pruneLogs(dir, { keepDays = 7, maxBytes = 5 * MiB, maxTotalBytes = 20 * MiB, keep = null, now = Date.now(), dryRun = false } = {}) {
  const result = { removed: [], rotated: [], bytes: 0 };
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return result; }
  const daily = [];
  const drop = (name, size) => {
    if (!dryRun) fs.rmSync(path.join(dir, name), { force: true });
    result.removed.push(name); result.bytes += size;
  };
  for (const name of names) {
    if (!/^[\w.-]+\.(?:log|log\.1)$/.test(name)) continue;
    const target = path.join(dir, name);
    try {
      const info = fs.lstatSync(target);
      if (!info.isFile()) continue;
      if (DAILY_LOG.test(name)) {
        if (name !== keep && now - info.mtimeMs > keepDays * 86_400_000) drop(name, info.size);
        else daily.push({ name, size: info.size });
        continue;
      }
      if (name === 'error.log' && info.size > maxBytes) {
        if (!dryRun) { fs.copyFileSync(target, target + '.1'); fs.truncateSync(target, 0); }
        result.rotated.push(name);
      }
    } catch { /* arquivo em uso ou sumiu */ }
  }
  // Do mais antigo para o mais novo; no mesmo dia, a cópia .1 (mais velha) sai antes.
  const order = name => name.replace(/\.1$/, '') + (name.endsWith('.1') ? '0' : '1');
  let total = daily.reduce((sum, item) => sum + item.size, 0);
  for (const item of daily.sort((a, b) => order(a.name).localeCompare(order(b.name)))) {
    if (total <= maxTotalBytes) break;
    if (item.name === keep) continue;
    try { drop(item.name, item.size); total -= item.size; } catch { /* em uso */ }
  }
  return result;
}

// Arquivo de log que não cresce sem limite. daily (padrão): lobo-AAAA-MM-DD.log (data UTC, como sempre foi), trocado na
// virada do dia, e nessa hora os diários velhos saem (pruneLogs): um bot ligado por semanas não acumula tudo num arquivo
// só. Sem daily: <base>.log. Passou de "maxBytes", o arquivo vira .1 (a cópia anterior sai) e outro começa.
function rotatingLog(dir, { daily = true, base = 'lobo', maxBytes = 5 * MiB, keepDays = 7, maxTotalBytes = 20 * MiB, now = Date.now,
  open = file => fs.createWriteStream(file, { flags: 'a', mode: 0o600 }) } = {}) {
  let name = null, stream = null, size = 0;
  const nameAt = time => daily ? `${base}-${new Date(time).toISOString().slice(0, 10)}.log` : `${base}.log`;
  function rotate(file) {
    // Se não der para renomear, segue no mesmo arquivo e só tenta de novo depois de outros "maxBytes" (nunca a cada linha).
    try { fs.renameSync(file, file + '.1'); } catch { /* sumiu ou o sistema recusou */ }
    size = 0;
  }
  function ensure() {
    const wanted = nameAt(now());
    if (wanted === name && size < maxBytes) return;
    const file = path.join(dir, wanted);
    if (stream) stream.end();
    if (wanted !== name) {
      name = wanted;
      try { size = fs.statSync(file).size; } catch { size = 0; }
      if (daily) { try { pruneLogs(dir, { keepDays, maxBytes, maxTotalBytes, keep: wanted, now: now() }); } catch { /* o log nunca derruba o bot */ } }
    }
    if (size >= maxBytes) rotate(file);
    stream = open(file);
  }
  return {
    write(chunk) { ensure(); size += Buffer.byteLength(String(chunk)); stream.write(chunk); return true; },
    end(callback) { if (stream) stream.end(callback); else callback?.(); },
    get file() { return name && path.join(dir, name); },
  };
}

module.exports = { homeDir, tempDir, privatePaths, freeSpace, ownTemporaries, cleanOwnTemporaries, sizeOf, pruneLogs, rotatingLog, DAILY_LOG, MiB };
