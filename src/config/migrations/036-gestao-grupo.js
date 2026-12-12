'use strict';
// Fase C: gerenciamento inteligente e moderação contextual. Só tabelas novas.
//  • group_rules: regras escritas pelos admins.
//  • admin_actions: histórico de ações administrativas (comandos de moderação, promoções, rebaixamentos, remoções).
//  • group_management: modo de moderação contextual, agenda de abrir/fechar, emergência e expiração de advertências.
//  • moderation_signals: sinais da moderação contextual para revisão humana. O trecho da mensagem é apagado
//    depois de 7 dias e o sinal inteiro depois de 30.
module.exports = {
  version: 36,
  name: 'gestao_grupo',
  up: `
    CREATE TABLE IF NOT EXISTS group_rules(
      chat_jid TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      updated_by TEXT,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS admin_actions(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      actor TEXT,
      action TEXT NOT NULL,
      target TEXT,
      details TEXT,
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS admin_actions_recent ON admin_actions(chat_jid, at DESC);
    CREATE TABLE IF NOT EXISTS group_management(
      chat_jid TEXT PRIMARY KEY,
      moderation_mode INTEGER NOT NULL DEFAULT 0 CHECK(moderation_mode BETWEEN 0 AND 4),
      open_time TEXT,
      close_time TEXT,
      last_open_day TEXT,
      last_close_day TEXT,
      warn_expiry_days INTEGER NOT NULL DEFAULT 0 CHECK(warn_expiry_days BETWEEN 0 AND 365),
      emergency INTEGER NOT NULL DEFAULT 0,
      emergency_state TEXT,
      updated_by TEXT,
      updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS moderation_signals(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      sender TEXT NOT NULL,
      target TEXT,
      kind TEXT NOT NULL,
      severity INTEGER NOT NULL,
      reason TEXT NOT NULL,
      excerpt TEXT,
      status TEXT NOT NULL DEFAULT 'pendente',
      message_id TEXT,
      at INTEGER NOT NULL,
      reviewed_by TEXT,
      reviewed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS moderation_signals_chat ON moderation_signals(chat_jid, status, at DESC);
  `,
};
