'use strict';
// Moderação intermediária (silêncio com prazo e modo lento). Só tabelas novas; nada existente é alterado.
//  • lobo_silence: quem está silenciado em UM grupo, até quando, por quem e por quê. A chave é o número canônico da pessoa naquele grupo.
//  • lobo_slow: intervalo mínimo entre mensagens por pessoa em UM grupo (0 = desligado não grava linha).
module.exports = {
  version: 43,
  name: 'moderacao_intermediaria',
  up: `
    CREATE TABLE IF NOT EXISTS lobo_silence(
      chat_jid TEXT NOT NULL, user_jid TEXT NOT NULL, until INTEGER NOT NULL, by_jid TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL, PRIMARY KEY(chat_jid, user_jid)
    );
    CREATE INDEX IF NOT EXISTS lobo_silence_until ON lobo_silence(chat_jid, until);
    CREATE TABLE IF NOT EXISTS lobo_slow(
      chat_jid TEXT PRIMARY KEY, seconds INTEGER NOT NULL CHECK(seconds BETWEEN 3 AND 3600), by_jid TEXT NOT NULL, updated_at INTEGER NOT NULL
    );
  `,
};
