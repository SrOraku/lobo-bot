'use strict';
// Lobo Vivo: a personalidade do bot em cada grupo. Aditiva: nenhuma tabela existente muda.
//  • lobo_vivo_settings: modo, intensidade e chaves (responder, reagir, falar sozinho, zoeira), silêncio temporário
//    e contadores agregados. Nenhum texto de mensagem é guardado.
//  • lobo_vivo_optout: quem pediu para não receber zoeira do Lobo (vale só no grupo onde pediu).
module.exports = {
  version: 34,
  name: 'lobo_vivo',
  up: `
    CREATE TABLE IF NOT EXISTS lobo_vivo_settings(
      chat_jid TEXT PRIMARY KEY,
      mode TEXT NOT NULL DEFAULT 'equilibrado',
      intensity INTEGER NOT NULL DEFAULT 3 CHECK(intensity BETWEEN 1 AND 5),
      respond INTEGER NOT NULL DEFAULT 1,
      react INTEGER NOT NULL DEFAULT 1,
      spontaneous INTEGER NOT NULL DEFAULT 1,
      zoeira INTEGER NOT NULL DEFAULT 1,
      quiet_until INTEGER NOT NULL DEFAULT 0,
      talks INTEGER NOT NULL DEFAULT 0,
      greetings INTEGER NOT NULL DEFAULT 0,
      spontaneous_count INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS lobo_vivo_optout(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid, member_key)
    );
  `,
};
