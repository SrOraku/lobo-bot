'use strict';

// Cards, album progress, medals and trophies. Cards are earned for free: a daily
// pack, "fichas" given for taking part (capped per day), winning, events and
// medals. Nothing here costs WoK coin or real money.
const context = require('../../isolation/context');
const { fail } = require('./errors');
const { RARITIES, ALBUMS, CARDS, BY_ID, rarityIndex } = require('../texts/cards');
const MEDALS = require('../texts/medals');
const { dayOf, fold } = require('./text');
const { pick } = require('./random');

const DAILY_EARN_CAP = 5;
const PACK_SIZE = 3, PACK_COST = 2, SINGLE_COST = 1;
const PITY_LIMIT = 8;
const EPIC = rarityIndex.epico;
const TOTAL_WEIGHT = RARITIES.reduce((sum, rarity) => sum + rarity.weight, 0);

function createCards({ raw, store, now = Date.now, random }) {
  const chatOf = chat => context.chatId(chat);
  const tx = fn => raw.transaction(fn)();

  const state = (chat, key) => raw.prepare('SELECT tokens,earned_day AS earnedDay,earned_today AS earnedToday,daily_day AS dailyDay,pity,packs,shown_title AS shownTitle FROM fun_card_state WHERE chat_jid=? AND member_key=?')
    .get(chatOf(chat), key) || { tokens: 0, earnedDay: null, earnedToday: 0, dailyDay: null, pity: 0, packs: 0, shownTitle: null };
  const ensure = (chat, key) => raw.prepare('INSERT OR IGNORE INTO fun_card_state(chat_jid,member_key) VALUES(?,?)').run(chatOf(chat), key);

  // Tokens ("fichas") buy extra packs. Taking part and winning are capped per day so spamming does not pay.
  function grant(chat, key, amount, { force = false } = {}) {
    ensure(chat, key);
    const today = dayOf(now()), row = state(chat, key), used = row.earnedDay === today ? row.earnedToday : 0;
    const given = force ? amount : Math.max(0, Math.min(amount, DAILY_EARN_CAP - used));
    if (given <= 0) return 0;
    raw.prepare('UPDATE fun_card_state SET tokens=tokens+?,earned_day=?,earned_today=? WHERE chat_jid=? AND member_key=?')
      .run(given, today, force ? used : used + given, chatOf(chat), key);
    return given;
  }
  const spend = (chat, key, amount) => {
    ensure(chat, key);
    return raw.prepare('UPDATE fun_card_state SET tokens=tokens-? WHERE chat_jid=? AND member_key=? AND tokens>=?').run(amount, chatOf(chat), key, amount).changes > 0;
  };

  // ── drawing ──
  function rollRarity(rng, available, minIndex = 0) {
    const options = RARITIES.map((rarity, index) => ({ rarity, index })).filter(item => item.index >= minIndex && available.has(item.rarity.id));
    if (!options.length) return null;
    const total = options.reduce((sum, item) => sum + item.rarity.weight, 0);
    let point = rng() * total;
    for (const item of options) { point -= item.rarity.weight; if (point < 0) return item.rarity; }
    return options.at(-1).rarity;
  }
  function rollCard(rng, { album, theme, minIndex = 0 } = {}) {
    const pool = CARDS.filter(card => (!album || card.album === album) && (!theme || ALBUMS[card.album].theme === theme));
    const available = new Set(pool.map(card => card.rarity));
    const rarity = rollRarity(rng, available, minIndex) || rollRarity(rng, available, 0);
    return pick(pool.filter(card => card.rarity === rarity.id), rng);
  }
  function addCard(chat, key, cardId) {
    const info = raw.prepare(`INSERT INTO fun_cards(chat_jid,member_key,card_id,qty,first_at) VALUES(?,?,?,1,?)
      ON CONFLICT(chat_jid,member_key,card_id) DO UPDATE SET qty=qty+1`).run(chatOf(chat), key, cardId, now());
    return raw.prepare('SELECT qty FROM fun_cards WHERE chat_jid=? AND member_key=? AND card_id=?').get(chatOf(chat), key, cardId).qty === 1 && info.changes > 0;
  }

  // mode "daily" (free, once per day), "pack" (PACK_COST fichas) or "single" (SINGLE_COST ficha, one themed card).
  function open(chat, key, { mode, album, theme }) {
    return tx(() => {
      ensure(chat, key);
      const row = state(chat, key), today = dayOf(now());
      if (mode === 'daily') {
        if (row.dailyDay === today) fail('FUN_CARDS_DAILY', 'Seu pacote grátis de hoje já foi aberto. Volte amanhã ou use fichas.', { code: 'daily' });
        raw.prepare('UPDATE fun_card_state SET daily_day=? WHERE chat_jid=? AND member_key=?').run(today, chatOf(chat), key);
      } else {
        const cost = mode === 'single' ? SINGLE_COST : PACK_COST;
        if (!spend(chat, key, cost)) fail('FUN_CARDS_TOKENS', `Você precisa de ${cost} ficha${cost > 1 ? 's' : ''} (tem ${row.tokens}). Ganhe fichas participando, vencendo jogos e em eventos.`);
      }
      const count = mode === 'single' ? 1 : PACK_SIZE;
      let pity = row.pity;
      const drawn = [];
      for (let index = 0; index < count; index++) {
        const last = index === count - 1;
        const minIndex = last && pity + 1 >= PITY_LIMIT ? EPIC : last && count > 1 && !drawn.some(card => rarityIndex[card.rarity] >= 1) ? 1 : 0;
        const card = rollCard(random, { album, theme, minIndex });
        drawn.push(card);
      }
      const results = drawn.map(card => { const fresh = addCard(chat, key, card.id); return { card, isNew: fresh, qty: qtyOf(chat, key, card.id) }; });
      pity = drawn.some(card => rarityIndex[card.rarity] >= EPIC) ? 0 : pity + 1;
      raw.prepare('UPDATE fun_card_state SET pity=?,packs=packs+1 WHERE chat_jid=? AND member_key=?').run(pity, chatOf(chat), key);
      return results;
    });
  }

  // ── inventory, progress ──
  const qtyOf = (chat, key, cardId) => raw.prepare('SELECT qty FROM fun_cards WHERE chat_jid=? AND member_key=? AND card_id=?').get(chatOf(chat), key, cardId)?.qty ?? 0;
  const inventory = (chat, key) => raw.prepare('SELECT card_id AS id,qty FROM fun_cards WHERE chat_jid=? AND member_key=? AND qty>0').all(chatOf(chat), key)
    .map(row => ({ card: BY_ID[row.id], qty: row.qty })).filter(row => row.card)
    .sort((left, right) => rarityIndex[right.card.rarity] - rarityIndex[left.card.rarity] || left.card.id.localeCompare(right.card.id));

  function progress(chat, key) {
    const owned = new Set(inventory(chat, key).map(row => row.card.id));
    const byRarity = Object.fromEntries(RARITIES.map(rarity => [rarity.id, { have: 0, total: 0 }]));
    const albums = Object.entries(ALBUMS).map(([id, album]) => ({ id, album, have: 0, total: 0, done: false }));
    for (const card of CARDS) {
      byRarity[card.rarity].total++;
      const entry = albums.find(item => item.id === card.album);
      entry.total++;
      if (owned.has(card.id)) { byRarity[card.rarity].have++; entry.have++; }
    }
    for (const entry of albums) entry.done = entry.have === entry.total && entry.total > 0;
    return { distinct: owned.size, total: CARDS.length, byRarity, albums };
  }

  function resolveCard(text) {
    const wanted = fold(text);
    if (!wanted) return { error: 'Informe o código (ex.: lob-01) ou o nome da carta.' };
    const exact = CARDS.find(card => card.id === wanted || fold(card.name) === wanted);
    if (exact) return { card: exact };
    const near = CARDS.filter(card => fold(card.name).includes(wanted));
    if (near.length === 1) return { card: near[0] };
    return { error: near.length ? `Mais de uma carta combina: ${near.slice(0, 5).map(card => card.id).join(', ')}. Use o código.` : 'Não encontrei essa carta.' };
  }

  // Swap one card for one card; both sides are checked again inside the transaction.
  function trade(chat, left, right, giveId, wantId) {
    return tx(() => {
      if (qtyOf(chat, left.key, giveId) < 1) fail('FUN_TRADE_OWN', `${BY_ID[giveId].name} não está mais com quem propôs a troca.`);
      if (qtyOf(chat, right.key, wantId) < 1) fail('FUN_TRADE_OWN', `Você não tem mais ${BY_ID[wantId].name}.`);
      const take = (owner, cardId) => raw.prepare('UPDATE fun_cards SET qty=qty-1 WHERE chat_jid=? AND member_key=? AND card_id=?').run(chatOf(chat), owner.key, cardId);
      take(left, giveId); take(right, wantId);
      addCard(chat, left.key, wantId); addCard(chat, right.key, giveId);
      raw.prepare('DELETE FROM fun_cards WHERE chat_jid=? AND qty=0').run(chatOf(chat));
      return true;
    });
  }

  // ── medals and trophies ──
  const medalsOf = (chat, key, kind) => raw.prepare(`SELECT medal_id AS id,kind,earned_at AS at FROM fun_medals WHERE chat_jid=? AND member_key=? ${kind ? 'AND kind=?' : ''} ORDER BY earned_at,medal_id`)
    .all(...[chatOf(chat), key, ...(kind ? [kind] : [])]).map(row => ({ ...MEDALS.BY_ID[row.id], ...row })).filter(row => row.name);
  function award(chat, key, id) {
    const medal = MEDALS.BY_ID[id];
    if (!medal) fail('FUN_MEDAL', 'Medalha desconhecida.');
    const fresh = raw.prepare('INSERT OR IGNORE INTO fun_medals(chat_jid,member_key,medal_id,kind,earned_at) VALUES(?,?,?,?,?)').run(chatOf(chat), key, id, medal.kind, now()).changes > 0;
    if (fresh) grant(chat, key, id.startsWith('album-') ? 3 : 1, { force: true });
    return fresh ? medal : null;
  }
  function facts(chat, key) {
    const stats = new Map(raw.prepare('SELECT metric,value FROM fun_stats WHERE chat_jid=? AND member_key=?').all(chatOf(chat), key).map(row => [row.metric, row.value]));
    const sheet = progress(chat, key), inv = inventory(chat, key);
    return {
      stat: metric => stats.get(metric) ?? 0,
      cards: sheet.distinct,
      topRarity: inv.reduce((best, row) => Math.max(best, rarityIndex[row.card.rarity]), -1),
      albums: sheet.albums.filter(item => item.done).map(item => item.id),
      friends: store.relationsOf(chat, key).filter(item => item.kind === 'amizade' || item.kind === 'amizade_eterna').length,
    };
  }
  // Awards every medal whose condition is met now; returns only the new ones.
  function sync(chat, key) {
    const known = new Set(medalsOf(chat, key, 'medalha').map(item => item.id)), found = facts(chat, key), fresh = [];
    for (const medal of MEDALS.MEDALS) if (!known.has(medal.id) && medal.need(found)) { const given = award(chat, key, medal.id); if (given) fresh.push(given); }
    return fresh;
  }
  // Counts one use of the entertainment system and pays 1 ficha every 15 uses (within the daily cap).
  function participation(chat, key) {
    store.bump(chat, key, 'participacao');
    return store.stat(chat, key, 'participacao') % 15 === 0 ? grant(chat, key, 1) : 0;
  }

  // ── titles shown in the profile ──
  const titlesOf = (chat, key) => medalsOf(chat, key).filter(item => item.title);
  function setTitle(chat, key, id) {
    if (id && !titlesOf(chat, key).some(item => item.id === id)) fail('FUN_TITLE', 'Você ainda não conquistou esse título.');
    ensure(chat, key);
    raw.prepare('UPDATE fun_card_state SET shown_title=? WHERE chat_jid=? AND member_key=?').run(id || null, chatOf(chat), key);
  }
  const shownTitle = (chat, key) => { const id = state(chat, key).shownTitle; return id ? MEDALS.BY_ID[id]?.title ?? null : null; };

  return {
    PACK_SIZE, PACK_COST, SINGLE_COST, DAILY_EARN_CAP, PITY_LIMIT, TOTAL_WEIGHT,
    state, grant, open, rollRarity, rollCard, qtyOf, inventory, progress, resolveCard, trade,
    medalsOf, award, sync, facts, participation, titlesOf, setTitle, shownTitle,
    dailyReady: (chat, key) => state(chat, key).dailyDay !== dayOf(now()),
  };
}

module.exports = { createCards, DAILY_EARN_CAP, PACK_SIZE, PACK_COST, SINGLE_COST, PITY_LIMIT };
