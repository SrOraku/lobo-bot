'use strict';
// Fase G: biblioteca de figurinhas. Só tabelas novas.
//  • sticker_library: figurinhas guardadas a pedido, por chat. owner_jid preenchido = coleção
//    pessoal de quem guardou; vazio = coleção do grupo. Duplicatas são barradas pelo hash.
//  • sticker_favorites: favoritos de cada pessoa, sempre dentro do mesmo chat.
module.exports = {
  version: 40,
  name: 'biblioteca_figurinhas',
  up: `
    CREATE TABLE IF NOT EXISTS sticker_library(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, owner_jid TEXT NOT NULL DEFAULT '',
      collection TEXT NOT NULL DEFAULT 'geral', hash TEXT NOT NULL, data BLOB NOT NULL, bytes INTEGER NOT NULL,
      animated INTEGER NOT NULL DEFAULT 0, tags TEXT NOT NULL DEFAULT '', uses INTEGER NOT NULL DEFAULT 0,
      added_by TEXT NOT NULL, created_at INTEGER NOT NULL, last_used_at INTEGER,
      UNIQUE(chat_jid, owner_jid, hash)
    );
    CREATE INDEX IF NOT EXISTS sticker_library_scope ON sticker_library(chat_jid, owner_jid, collection);
    CREATE INDEX IF NOT EXISTS sticker_library_rank ON sticker_library(chat_jid, owner_jid, uses DESC);
    CREATE TABLE IF NOT EXISTS sticker_favorites(
      chat_jid TEXT NOT NULL, user_jid TEXT NOT NULL, sticker_id INTEGER NOT NULL REFERENCES sticker_library(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, PRIMARY KEY(chat_jid, user_jid, sticker_id)
    );
  `,
};
