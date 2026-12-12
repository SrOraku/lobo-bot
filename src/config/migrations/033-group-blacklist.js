'use strict';
// Lista negra por grupo (!ln). Quem está nela é removido ao entrar no grupo e tem os comandos bloqueados ali.
// Aditiva: nenhuma tabela existente é alterada. Cada grupo tem a sua própria lista.
module.exports = {
  version: 33,
  name: 'group_blacklist',
  up: `
    CREATE TABLE group_blacklist(
      group_jid TEXT NOT NULL CHECK(group_jid LIKE '%@g.us'),
      user_jid TEXT NOT NULL CHECK(user_jid LIKE '%@s.whatsapp.net'),
      aliases TEXT NOT NULL DEFAULT '[]',
      added_by TEXT,
      created_at INTEGER NOT NULL,
      PRIMARY KEY(group_jid,user_jid)
    );
  `,
};
