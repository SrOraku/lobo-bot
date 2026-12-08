'use strict';
module.exports = {
  version: 26,
  name: 'fun_core',
  up: `
    CREATE TABLE fun_settings(
      chat_jid TEXT PRIMARY KEY,
      cooldown_s INTEGER NOT NULL DEFAULT 5 CHECK(cooldown_s BETWEEN 0 AND 300),
      updated_by TEXT,
      updated_at INTEGER
    );
    CREATE TABLE fun_members(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      jid TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'padrao' CHECK(status IN ('padrao','participa','bloqueado')),
      admin_blocked INTEGER NOT NULL DEFAULT 0 CHECK(admin_blocked IN (0,1)),
      seen_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,member_key)
    );
    CREATE INDEX fun_members_status ON fun_members(chat_jid,status);
    CREATE TABLE fun_proposals(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      kind TEXT NOT NULL,
      from_key TEXT NOT NULL,
      from_jid TEXT NOT NULL,
      to_key TEXT NOT NULL,
      to_jid TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente','aceito','recusado','expirado')),
      answered_at INTEGER
    );
    CREATE INDEX fun_proposals_to ON fun_proposals(chat_jid,to_key,status);
    CREATE INDEX fun_proposals_from ON fun_proposals(chat_jid,from_key,kind,created_at);
    CREATE TABLE fun_relations(
      chat_jid TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('amizade','namoro','casamento','amizade_eterna')),
      a_key TEXT NOT NULL,
      b_key TEXT NOT NULL,
      a_jid TEXT NOT NULL,
      b_jid TEXT NOT NULL,
      since INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,kind,a_key,b_key),
      CHECK(a_key < b_key)
    );
    CREATE INDEX fun_relations_b ON fun_relations(chat_jid,b_key);
    CREATE TABLE fun_stats(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      metric TEXT NOT NULL,
      value INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(chat_jid,member_key,metric)
    );
    CREATE INDEX fun_stats_metric ON fun_stats(chat_jid,metric,value);
    CREATE TABLE fun_media_links(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pool TEXT NOT NULL,
      url TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('gif','video','image','sticker')),
      credit TEXT,
      license TEXT,
      added_by TEXT NOT NULL,
      added_at INTEGER NOT NULL,
      UNIQUE(pool,url)
    );
  `,
};
