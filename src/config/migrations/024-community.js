'use strict';
module.exports = {
  version: 24,
  name: 'community',
  up: `
    CREATE TABLE community_nights(
      id INTEGER PRIMARY KEY, chat TEXT NOT NULL, starts INTEGER NOT NULL,
      reminder INTEGER NOT NULL, cron TEXT, cancelled INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX community_nights_chat ON community_nights(chat,id);
    CREATE TABLE community_signups(
      night INTEGER NOT NULL, starts INTEGER NOT NULL, player TEXT NOT NULL,
      PRIMARY KEY(night,starts,player)
    );
    CREATE TABLE community_expedition_votes(
      chat TEXT NOT NULL, week TEXT NOT NULL, player TEXT NOT NULL, route TEXT NOT NULL,
      PRIMARY KEY(chat,week,player)
    );
    CREATE TABLE community_expedition_rewards(
      chat TEXT NOT NULL, week TEXT NOT NULL, player TEXT NOT NULL,
      PRIMARY KEY(chat,week,player)
    );
    CREATE TABLE community_seasons(
      id INTEGER PRIMARY KEY, chat TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL
    );
    CREATE INDEX community_seasons_chat ON community_seasons(chat,id);
    CREATE TABLE community_market(
      id INTEGER PRIMARY KEY, chat TEXT NOT NULL, seller TEXT NOT NULL, item TEXT NOT NULL,
      quantity INTEGER NOT NULL, price INTEGER NOT NULL, seller_event TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open', buyer TEXT, UNIQUE(chat,seller,seller_event)
    );
    CREATE INDEX community_market_chat ON community_market(chat,status,id);
    CREATE TABLE community_tutorial(
      chat TEXT NOT NULL, player TEXT NOT NULL, starts INTEGER NOT NULL,
      PRIMARY KEY(chat,player)
    );
  `,
};
