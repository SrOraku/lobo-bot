'use strict';
// Comunidade (Fase B): aniversários e apelidos voluntários. Aditiva: nenhuma tabela existente muda.
//  • member_birthdays: dia e mês que a própria pessoa cadastrou no grupo (o ano nunca é guardado).
//  • birthday_greetings: quais parabéns automáticos já saíram em cada ano (evita repetir depois de reinícios).
//    member_key '__grupo__' marca o aniversário do próprio grupo.
//  • birthday_settings: chaves do grupo para os parabéns automáticos (membros: ligado; aniversário do grupo: desligado).
//  • fun_nicknames: apelido divertido que a própria pessoa escolheu para si naquele grupo.
module.exports = {
  version: 35,
  name: 'community',
  up: `
    CREATE TABLE IF NOT EXISTS member_birthdays(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      jid TEXT NOT NULL,
      day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 31),
      month INTEGER NOT NULL CHECK(month BETWEEN 1 AND 12),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid, member_key)
    );
    CREATE INDEX IF NOT EXISTS member_birthdays_date ON member_birthdays(month, day);
    CREATE TABLE IF NOT EXISTS birthday_greetings(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      year INTEGER NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid, member_key, year)
    );
    CREATE TABLE IF NOT EXISTS birthday_settings(
      chat_jid TEXT PRIMARY KEY,
      auto INTEGER NOT NULL DEFAULT 1,
      group_auto INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS fun_nicknames(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      nickname TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid, member_key)
    );
  `,
};
