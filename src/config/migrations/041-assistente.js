'use strict';
// Fase H: assistente (IA e voz). Só tabelas novas.
//  • assistant_groups: limite diário de IA e de voz e a voz escolhida, por chat.
//    Linha ausente = valores padrão (IA 30 e voz 40 por dia).
//  • assistant_usage: quantas vezes a IA ou a voz foram usadas no dia, por chat.
//    Só contagem: nenhuma pergunta, resposta ou texto falado é guardado.
//  • assistant_prefs: o modo de IA que cada pessoa escolheu naquele chat.
module.exports = {
  version: 41,
  name: 'assistente',
  up: `
    CREATE TABLE IF NOT EXISTS assistant_groups(
      chat_jid TEXT PRIMARY KEY, ia_limit INTEGER, voz_limit INTEGER, voice TEXT,
      updated_by TEXT, updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS assistant_usage(
      chat_jid TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(chat_jid, day, kind)
    );
    CREATE TABLE IF NOT EXISTS assistant_prefs(
      chat_jid TEXT NOT NULL, user_jid TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'geral', updated_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid, user_jid)
    );
  `,
};
