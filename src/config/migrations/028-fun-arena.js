'use strict';
module.exports = {
  version: 28,
  name: 'fun_arena',
  up: `
    CREATE TABLE fun_matches(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      game TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ativa','encerrada')),
      p0_key TEXT NOT NULL,
      p0_jid TEXT NOT NULL,
      p1_key TEXT NOT NULL,
      p1_jid TEXT NOT NULL,
      state TEXT NOT NULL,
      turns INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deadline_at INTEGER NOT NULL,
      finished_at INTEGER,
      winner INTEGER CHECK(winner IS NULL OR winner IN (0,1)),
      result TEXT CHECK(result IS NULL OR result IN ('vitoria','empate','desistencia','tempo')),
      reason TEXT,
      CHECK(p0_key <> p1_key)
    );
    CREATE INDEX fun_matches_chat_status ON fun_matches(chat_jid,status);
    CREATE INDEX fun_matches_p0 ON fun_matches(chat_jid,p0_key,status);
    CREATE INDEX fun_matches_p1 ON fun_matches(chat_jid,p1_key,status);
    CREATE INDEX fun_matches_deadline ON fun_matches(status,deadline_at);
  `,
};
