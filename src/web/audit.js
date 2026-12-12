'use strict';
// Auditoria do painel: grava na tabela que o bot já usa (security_audit), sem criar banco ou tabela nova.
// Nunca recebe token, cookie ou chave — só o número do dono, a ação e um IP mascarado.

const PREFIX = 'panel.';
const MAX_DETAILS = 400;

function maskIp(ip) {
  const text = String(ip || '').replace(/^::ffff:/, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(text)) return text.split('.').slice(0, 3).join('.') + '.x';
  if (text.includes(':')) return text.split(':').slice(0, 3).join(':') + ':x';
  return 'desconhecido';
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 8) return '••••';
  return digits.slice(0, 4) + '••••' + digits.slice(-2);
}

function createAudit({ db, logger = null, now = () => Date.now(), failureBudget = { max: 60, windowMs: 3600_000 } } = {}) {
  let windowStart = 0;
  let failures = 0;
  const log = (code) => logger?.warn?.({ component: 'panel', code }, 'Falha ao gravar a auditoria do painel.');

  // Falhas de login de desconhecidos têm um teto por hora para ninguém encher a tabela de auditoria.
  function allowAnonymous() {
    const t = now();
    if (t - windowStart > failureBudget.windowMs) { windowStart = t; failures = 0; }
    failures += 1;
    return failures <= failureBudget.max;
  }

  function record(actor, action, details = {}) {
    try {
      const name = String(action || '');
      if (!name.startsWith(PREFIX)) throw Object.assign(Error('PANEL_AUDIT_ACTION'), { code: 'PANEL_AUDIT_ACTION' });
      const who = String(actor || '').replace(/\D/g, '') || 'anonimo';
      if (who === 'anonimo' && !allowAnonymous()) return false;
      const safe = {};
      for (const [key, value] of Object.entries(details || {})) {
        if (/token|cookie|secret|senha|password|key/i.test(key)) continue;
        safe[key] = typeof value === 'string' ? value.slice(0, 120) : value;
      }
      db.prepare('INSERT INTO security_audit(actor,action,details) VALUES (?,?,?)').run(who, name, JSON.stringify(safe).slice(0, MAX_DETAILS));
      return true;
    } catch (error) {
      log(error.code || 'PANEL_AUDIT_FAILED');
      return false;
    }
  }

  function recent(limit = 30) {
    const n = Math.max(1, Math.min(100, Number(limit) | 0 || 30));
    try {
      return db.prepare("SELECT id,actor,action,details,created_at FROM security_audit WHERE action LIKE 'panel.%' ORDER BY id DESC LIMIT ?").all(n)
        .map(row => {
          let details = {};
          try { details = JSON.parse(row.details || '{}'); } catch { /* linha antiga ou truncada */ }
          return { id: row.id, owner: row.actor === 'anonimo' ? 'anônimo' : maskPhone(row.actor), action: row.action, at: row.created_at, details };
        });
    } catch (error) { log(error.code || 'PANEL_AUDIT_READ_FAILED'); return []; }
  }

  return { record, recent };
}

module.exports = { createAudit, maskIp, maskPhone, PREFIX };
