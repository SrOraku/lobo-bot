'use strict';
// Saúde econômica: um retrato por chat e por dia (horário de Brasília) do total de WoK coin em circulação.
// Aditiva: nenhuma tabela existente é alterada. A série começa no dia em que esta versão roda pela primeira vez.
module.exports = {
  version: 32,
  name: 'economy_daily',
  up: `
    CREATE TABLE economy_daily(
      chat_jid TEXT NOT NULL,
      day TEXT NOT NULL CHECK(length(day) = 10),
      supply INTEGER NOT NULL CHECK(supply >= 0),
      wallets INTEGER NOT NULL CHECK(wallets >= 0),
      at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,day)
    );
  `,
};
