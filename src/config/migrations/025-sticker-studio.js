'use strict';
module.exports = {
  version: 25,
  name: 'sticker_studio',
  up: `
    CREATE TABLE sticker_settings(
      chat_jid TEXT PRIMARY KEY,
      pack TEXT,
      author TEXT,
      updated_by TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE figsom_sounds(
      chat_jid TEXT NOT NULL,
      name TEXT NOT NULL,
      audio BLOB NOT NULL,
      seconds REAL NOT NULL CHECK(seconds > 0 AND seconds <= 25),
      bytes INTEGER NOT NULL CHECK(bytes BETWEEN 1 AND 400000),
      plays INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,name)
    );
    CREATE TABLE figsom_bindings(
      chat_jid TEXT NOT NULL,
      sticker_hash TEXT NOT NULL CHECK(length(sticker_hash) = 64),
      name TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,sticker_hash),
      FOREIGN KEY(chat_jid,name) REFERENCES figsom_sounds(chat_jid,name) ON DELETE CASCADE
    );
    CREATE INDEX figsom_bindings_name ON figsom_bindings(chat_jid,name);
  `,
};
