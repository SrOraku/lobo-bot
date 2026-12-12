'use strict';
// Fase E: ferramentas. Só tabelas novas: listas e checklists do grupo (!lista).
module.exports = {
  version: 38,
  name: 'ferramentas',
  up: `
    CREATE TABLE IF NOT EXISTS tool_lists(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL, name TEXT NOT NULL, created_by TEXT, created_at INTEGER NOT NULL,
      UNIQUE(chat_jid, name)
    );
    CREATE TABLE IF NOT EXISTS tool_list_items(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL REFERENCES tool_lists(id) ON DELETE CASCADE,
      text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, added_by TEXT, at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS tool_list_items_list ON tool_list_items(list_id, id);
  `,
};
