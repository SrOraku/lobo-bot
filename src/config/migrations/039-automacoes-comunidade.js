'use strict';
// Fase F: automações e organização comunitária. Só tabelas novas.
//  • group_automation: pausa geral das automações e horário de silêncio do grupo.
//  • auto_reactions: reações automáticas por palavra.  • countdowns: contagens regressivas.
//  • suggestions / suggestion_votes: sugestões da comunidade com voto único por pessoa.
//  • community_events / event_rsvp: eventos com confirmação de presença e resultado.
module.exports = {
  version: 39,
  name: 'automacoes_comunidade',
  up: `
    CREATE TABLE IF NOT EXISTS group_automation(
      chat_jid TEXT PRIMARY KEY, paused INTEGER NOT NULL DEFAULT 0, paused_by TEXT, paused_at INTEGER,
      quiet_start TEXT, quiet_end TEXT, updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS auto_reactions(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, keyword TEXT NOT NULL, emoji TEXT NOT NULL,
      created_by TEXT, at INTEGER NOT NULL, UNIQUE(chat_jid, keyword)
    );
    CREATE TABLE IF NOT EXISTS countdowns(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, title TEXT NOT NULL, target_at INTEGER NOT NULL,
      daily INTEGER NOT NULL DEFAULT 0, last_daily_day TEXT, announced INTEGER NOT NULL DEFAULT 0, created_by TEXT, at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS countdowns_pending ON countdowns(announced, target_at);
    CREATE TABLE IF NOT EXISTS suggestions(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, author TEXT, text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aberta' CHECK(status IN ('aberta','aprovada','recusada','feita')),
      votes INTEGER NOT NULL DEFAULT 0, reviewed_by TEXT, reviewed_at INTEGER, at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS suggestions_chat ON suggestions(chat_jid, status, votes DESC);
    CREATE TABLE IF NOT EXISTS suggestion_votes(
      suggestion_id INTEGER NOT NULL REFERENCES suggestions(id) ON DELETE CASCADE, voter TEXT NOT NULL,
      PRIMARY KEY(suggestion_id, voter)
    );
    CREATE TABLE IF NOT EXISTS community_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, title TEXT NOT NULL, place TEXT, starts_at INTEGER NOT NULL,
      created_by TEXT, reminded INTEGER NOT NULL DEFAULT 0, cancelled INTEGER NOT NULL DEFAULT 0,
      result TEXT, result_by TEXT, result_at INTEGER, at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS community_events_chat ON community_events(chat_jid, starts_at);
    CREATE TABLE IF NOT EXISTS event_rsvp(
      event_id INTEGER NOT NULL REFERENCES community_events(id) ON DELETE CASCADE, member TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('vou','talvez','naovou')), at INTEGER NOT NULL,
      PRIMARY KEY(event_id, member)
    );
  `,
};
