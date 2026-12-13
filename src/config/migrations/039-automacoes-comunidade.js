'use strict';
// Fase F: automações (seção 11) e organização comunitária (seção 12). Só acréscimos.
//  • schedules.variant: avisos programados, contagens regressivas e lembretes de evento são itens do mesmo agendador
//    central do !lembrete e do !agendar. A coluna é nova e opcional; os itens antigos continuam com variant NULL.
//  • automation_settings: horário de silêncio e pausa geral das automações, por grupo.
//  • community_events / event_attendance: eventos do grupo e quem confirmou presença.
//  • group_suggestions / suggestion_support: caixa de sugestões. Quem sugeriu só é guardado para aplicar o limite e
//    deixar a própria pessoa retirar a sugestão; a lista mostrada ao grupo não identifica ninguém.
module.exports = {
  version: 39,
  name: 'automacoes_comunidade',
  up: `
    ALTER TABLE schedules ADD COLUMN variant TEXT;
    CREATE TABLE IF NOT EXISTS automation_settings(
      chat_jid TEXT PRIMARY KEY,
      quiet_start TEXT,
      quiet_end TEXT,
      paused_until INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS community_events(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      title TEXT NOT NULL,
      place TEXT,
      starts_at INTEGER NOT NULL,
      max_people INTEGER,
      status TEXT NOT NULL DEFAULT 'aberto' CHECK(status IN ('aberto','cancelado','concluido')),
      result TEXT,
      reminder_id INTEGER,
      created_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS community_events_chat ON community_events(chat_jid, status, starts_at);
    CREATE TABLE IF NOT EXISTS event_attendance(
      event_id INTEGER NOT NULL REFERENCES community_events(id) ON DELETE CASCADE,
      user_jid TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY(event_id, user_jid)
    );
    CREATE TABLE IF NOT EXISTS group_suggestions(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_jid TEXT NOT NULL,
      author TEXT NOT NULL,
      text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aberta' CHECK(status IN ('aberta','aceita','recusada','feita')),
      created_at INTEGER NOT NULL,
      updated_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS group_suggestions_chat ON group_suggestions(chat_jid, status, id);
    CREATE TABLE IF NOT EXISTS suggestion_support(
      suggestion_id INTEGER NOT NULL REFERENCES group_suggestions(id) ON DELETE CASCADE,
      user_jid TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY(suggestion_id, user_jid)
    );
  `,
};
