'use strict';
// Jogador-fantasma do bot: ligar/desligar as incursões automáticas por grupo.
module.exports = {
  version: 30,
  name: 'ghost_player',
  up: `
    CREATE TABLE ghost_settings(
      chat_jid TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      raids INTEGER NOT NULL DEFAULT 0,
      last_raid_at INTEGER,
      last_target TEXT,
      updated_by TEXT,
      updated_at INTEGER
    );
  `,
};
