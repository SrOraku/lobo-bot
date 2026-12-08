'use strict';
module.exports = {
  version: 27,
  name: 'fun_cards',
  up: `
    CREATE TABLE fun_card_state(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      tokens INTEGER NOT NULL DEFAULT 0 CHECK(tokens >= 0),
      earned_day TEXT,
      earned_today INTEGER NOT NULL DEFAULT 0,
      daily_day TEXT,
      pity INTEGER NOT NULL DEFAULT 0,
      packs INTEGER NOT NULL DEFAULT 0,
      shown_title TEXT,
      PRIMARY KEY(chat_jid,member_key)
    );
    CREATE TABLE fun_cards(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      card_id TEXT NOT NULL,
      qty INTEGER NOT NULL CHECK(qty >= 0),
      first_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,member_key,card_id)
    );
    CREATE INDEX fun_cards_card ON fun_cards(chat_jid,card_id);
    CREATE TABLE fun_medals(
      chat_jid TEXT NOT NULL,
      member_key TEXT NOT NULL,
      medal_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('medalha','trofeu')),
      earned_at INTEGER NOT NULL,
      PRIMARY KEY(chat_jid,member_key,medal_id)
    );
    CREATE INDEX fun_medals_member ON fun_medals(chat_jid,member_key,kind);
    CREATE TABLE fun_proposal_data(
      proposal_id INTEGER PRIMARY KEY REFERENCES fun_proposals(id) ON DELETE CASCADE,
      data TEXT NOT NULL
    );
  `,
};
