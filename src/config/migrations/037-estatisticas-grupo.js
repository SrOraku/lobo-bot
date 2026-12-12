'use strict';
// Fase D: inteligência do grupo. Só tabelas novas e só contadores agregados (nenhum texto de mensagem).
//  • group_stats_hourly: mensagens e comandos por grupo, dia e hora (Brasília).
//  • group_stats_active: membros ativos por dia, guardados como hash (não dá para listar quem falou); 35 dias.
//  • group_stats_commands: uso por comando e dia.  • group_stats_flow: entradas e saídas por dia.
//  • group_goals: metas semanais definidas pelos admins.
module.exports = {
  version: 37,
  name: 'estatisticas_grupo',
  up: `
    CREATE TABLE IF NOT EXISTS group_stats_hourly(
      chat_jid TEXT NOT NULL, day TEXT NOT NULL, hour INTEGER NOT NULL CHECK(hour BETWEEN 0 AND 23),
      messages INTEGER NOT NULL DEFAULT 0, commands INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(chat_jid, day, hour)
    );
    CREATE TABLE IF NOT EXISTS group_stats_active(
      chat_jid TEXT NOT NULL, day TEXT NOT NULL, member TEXT NOT NULL, messages INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(chat_jid, day, member)
    );
    CREATE TABLE IF NOT EXISTS group_stats_commands(
      chat_jid TEXT NOT NULL, day TEXT NOT NULL, command TEXT NOT NULL, uses INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(chat_jid, day, command)
    );
    CREATE TABLE IF NOT EXISTS group_stats_flow(
      chat_jid TEXT NOT NULL, day TEXT NOT NULL, joins INTEGER NOT NULL DEFAULT 0, leaves INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(chat_jid, day)
    );
    CREATE TABLE IF NOT EXISTS group_goals(
      chat_jid TEXT NOT NULL, kind TEXT NOT NULL, target INTEGER NOT NULL CHECK(target > 0),
      created_by TEXT, created_at INTEGER NOT NULL, reached_week TEXT,
      PRIMARY KEY(chat_jid, kind)
    );
  `,
};
