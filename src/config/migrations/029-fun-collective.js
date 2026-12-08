'use strict';
// Brincadeiras coletivas (sessões do grupo) e eventos da alcateia (desafios, missões, temporadas, hall da fama).
module.exports = {
  version: 29,
  name: 'fun_collective',
  up: `
    CREATE TABLE fun_sessions(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      game TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('aberta','ativa','encerrada','cancelada')),
      host_key TEXT NOT NULL,
      host_jid TEXT NOT NULL,
      players TEXT NOT NULL,
      state TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deadline_at INTEGER NOT NULL,
      started_at INTEGER,
      finished_at INTEGER,
      winners TEXT,
      reason TEXT
    );
    CREATE INDEX fun_sessions_chat_status ON fun_sessions(chat_jid,status);
    CREATE INDEX fun_sessions_game ON fun_sessions(chat_jid,game,id);
    CREATE INDEX fun_sessions_deadline ON fun_sessions(status,deadline_at);
    CREATE INDEX fun_sessions_host ON fun_sessions(chat_jid,host_key,created_at);

    CREATE TABLE fun_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('agendado','ativo','encerrado','cancelado')),
      auto INTEGER NOT NULL DEFAULT 0,
      period TEXT,
      starts_at INTEGER NOT NULL,
      ends_at INTEGER NOT NULL,
      config TEXT NOT NULL,
      created_by TEXT,
      created_at INTEGER NOT NULL,
      finished_at INTEGER,
      result TEXT
    );
    CREATE INDEX fun_events_chat_status ON fun_events(chat_jid,status,ends_at);
    CREATE UNIQUE INDEX fun_events_auto_period ON fun_events(chat_jid,kind,period) WHERE period IS NOT NULL;

    CREATE TABLE fun_event_scores(
      event_id INTEGER NOT NULL REFERENCES fun_events(id) ON DELETE CASCADE,
      member_key TEXT NOT NULL,
      jid TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0 CHECK(points >= 0),
      detail TEXT NOT NULL DEFAULT '{}',
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(event_id,member_key)
    );
    CREATE INDEX fun_event_scores_rank ON fun_event_scores(event_id,points DESC);

    CREATE TABLE fun_hall(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      event_id INTEGER,
      category TEXT NOT NULL,
      place INTEGER NOT NULL DEFAULT 1,
      member_key TEXT NOT NULL,
      jid TEXT NOT NULL,
      title TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      awarded_by TEXT,
      at INTEGER NOT NULL
    );
    CREATE INDEX fun_hall_chat ON fun_hall(chat_jid,at DESC);
    CREATE INDEX fun_hall_member ON fun_hall(chat_jid,member_key);
  `,
};
