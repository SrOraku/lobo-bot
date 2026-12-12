'use strict';
// Fase B: aniversários voluntários (dia e mês, nunca o ano), parabéns automáticos uma vez por ano,
// aniversário do grupo (opcional) e apelidos divertidos escolhidos pela própria pessoa. Só tabelas novas.
module.exports = {
  version: 35,
  name: 'comemoracoes',
  up: `
    CREATE TABLE IF NOT EXISTS lobo_birthdays(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      jid TEXT NOT NULL,
      day INTEGER NOT NULL CHECK(day BETWEEN 1 AND 31),
      month INTEGER NOT NULL CHECK(month BETWEEN 1 AND 12),
      created_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid, member_key)
    );
    CREATE INDEX IF NOT EXISTS lobo_birthdays_date ON lobo_birthdays(month, day);
    CREATE TABLE IF NOT EXISTS lobo_birthday_sent(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      year INTEGER NOT NULL,
      PRIMARY KEY(chat_jid, member_key, year)
    );
    CREATE TABLE IF NOT EXISTS lobo_celebrations(
      chat_jid TEXT PRIMARY KEY,
      hour INTEGER NOT NULL DEFAULT 9 CHECK(hour BETWEEN 0 AND 23),
      group_anniversary INTEGER NOT NULL DEFAULT 0,
      group_created_at INTEGER,
      group_anniversary_year INTEGER,
      updated_by TEXT,
      updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS lobo_nicknames(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      nickname TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid, member_key)
    );
  `,
};
