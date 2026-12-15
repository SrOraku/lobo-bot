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

// Remove SÓ o que o próprio bot cria e já ficou para trás: pastas lobo-* na pasta temporária e stage-* de atualizações
// interrompidas. Nunca mexe em sessões, bancos, configurações, backups ou arquivos pessoais. Só apaga o que tem mais de
// "olderThanMs" (padrão 1 hora) e nunca segue link simbólico.
function cleanOwnTemporaries({ tmp = tempDir(), updates = null, olderThanMs = 60 * 60_000, now = Date.now(), staleStages = false } = {}) {
  const removed = [];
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
        fs.rmSync(target, { recursive: true, force: true });
        removed.push(name);
      } catch { /* melhor esforço: o que não deu para apagar fica */ }
    }
  };
  if (tmp) sweep(tmp, /^lobo-[\w.-]+$/);
  // As pastas stage-* só são apagadas por quem já tem a trava de atualização (ninguém mais usa a pasta de preparo).
  if (updates && staleStages) sweep(updates, /^stage-[\w.-]+$/, true);
  return removed;
}

// Logs: apaga arquivos de log com mais de "keepDays" dias e gira o error.log quando passa de "maxBytes" (guarda 1 cópia).
function pruneLogs(dir, { keepDays = 14, maxBytes = 5 * MiB, now = Date.now() } = {}) {
  const result = { removed: [], rotated: [] };
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return result; }
  for (const name of names) {
    if (!/^[\w.-]+\.(?:log|log\.1)$/.test(name)) continue;
    const target = path.join(dir, name);
    try {
      const info = fs.lstatSync(target);
      if (!info.isFile()) continue;
      if (/^lobo-\d{4}-\d{2}-\d{2}\.log$/.test(name) && now - info.mtimeMs > keepDays * 86_400_000) { fs.rmSync(target, { force: true }); result.removed.push(name); continue; }
      if (name === 'error.log' && info.size > maxBytes) { fs.copyFileSync(target, target + '.1'); fs.truncateSync(target, 0); result.rotated.push(name); }
    } catch { /* arquivo em uso ou sumiu */ }
  }
  return result;
}

module.exports = { homeDir, tempDir, privatePaths, freeSpace, cleanOwnTemporaries, pruneLogs, MiB };
