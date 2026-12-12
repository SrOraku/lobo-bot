'use strict';
// Materiais da Floresta Viva. Aditiva: nenhuma tabela existente é alterada.
//
// forest_harvest: o que cada ação da floresta rendeu (auditoria e teto diário por jogador).
// material_stash: o "armazém" de entrega. A floresta guarda aqui, na mesma transação da ação; o jogo da Alcateia move
// para o inventário RP na próxima ação do jogador, também numa transação só. Nada se perde se uma das partes falhar.
module.exports = {
  version: 31,
  name: 'forest_materials',
  up: `
    CREATE TABLE forest_harvest(
      chat_jid TEXT NOT NULL,
      event_id TEXT NOT NULL,
      user_jid TEXT NOT NULL,
      item TEXT NOT NULL CHECK(length(item) BETWEEN 1 AND 24),
      qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 10),
      day_key TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,event_id,item)
    );
    CREATE INDEX forest_harvest_day ON forest_harvest(chat_jid,user_jid,day_key);
    CREATE TABLE material_stash(
      chat_jid TEXT NOT NULL,
      wallet_jid TEXT NOT NULL,
      item TEXT NOT NULL CHECK(length(item) BETWEEN 1 AND 24),
      qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 999),
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,wallet_jid,item)
    );
  `,
};
