'use strict';
// Saúde econômica de um chat (WoK coin), só leitura e só números agregados: ninguém é identificado.
//
// • Circulação e concentração: universal_wallets (a fonte da verdade do saldo).
// • Série diária: economy_daily, um retrato por dia tirado na primeira atividade do chat no dia.
// • Fluxos: gold_transactions da partição do chat. Só entram os movimentos que o bot registra ali (diária, loja,
//   batalha clássica, floresta, missões, conquistas, transferências…); ganhos e gastos internos do jogo da Alcateia
//   e da Cidade RP mudam o saldo sem passar por esse registro. Por isso o relatório diz "fluxos registrados".
// • Mercado: custódia de encomendas, anúncios e taxa queimada, do estado do jogo do chat.
// • Materiais da floresta: o que foi colhido (forest_harvest), quanto rendeu dentro e fora dos festivais (janelas da
//   crônica e do estado da floresta) e o preço médio dos materiais no mercado comparado ao período anterior.
const context = require('../isolation/context');

const PLAYER = /^\d{5,20}@(?:s\.whatsapp\.net|lid)$/;
const DAY = 86_400_000;
const BRT = 3 * 3_600_000;
const rawDatabase = db => db?.[Symbol.for('lobo.rawDatabase')] || db;
const dayOf = at => new Date(at - BRT).toISOString().slice(0, 10);
const sqlTime = at => new Date(at).toISOString().slice(0, 19).replace('T', ' ');
// Contas internas do registro de moedas, com nome legível para o dono. Desconhecidas aparecem limpas e curtas.
const NAMES = Object.freeze({ daily: 'recompensa diária', progression: 'conquistas', missions: 'missões', floresta: 'floresta', battle: 'batalhas', shop: 'loja', gartic: 'gartic', system: 'sistema', bot: 'bot' });
const label = value => NAMES[value] || String(value ?? '').replace(/[^\p{L}\p{N} _:.-]/gu, '').slice(0, 24) || 'outros';
const short = day => day.slice(8, 10) + '/' + day.slice(5, 7);

function gini(values) {
  const sorted = values.filter(value => Number.isFinite(value) && value >= 0).sort((a, b) => a - b), n = sorted.length;
  const total = sorted.reduce((sum, value) => sum + value, 0);
  if (n < 2 || !total) return 0;
  const weighted = sorted.reduce((sum, value, index) => sum + (index + 1) * value, 0);
  return Math.round(((2 * weighted) / (n * total) - (n + 1) / n) * 100) / 100;
}

function createEconomyHealth(database, { now = Date.now } = {}) {
  const raw = rawDatabase(database);
  const known = new Map();
  const has = name => {
    if (!known.has(name)) known.set(name, Boolean(raw.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name)));
    return known.get(name);
  };

  /** Retrato do dia; só o primeiro do dia vale (INSERT OR IGNORE). Barato o bastante para rodar a cada comando. */
  const taken = new Map(); // chat → último dia já retratado, para não consultar o banco a cada comando
  function snapshot(chat) {
    const id = context.chatId(chat), at = now(), day = dayOf(at);
    if (taken.get(id) === day || !has('economy_daily')) return false;
    const stats = raw.prepare('SELECT count(*) AS wallets, TOTAL(balance) AS supply FROM universal_wallets WHERE chat_jid=?').get(id);
    if (!stats.wallets) return false;
    const changed = raw.prepare('INSERT OR IGNORE INTO economy_daily(chat_jid,day,supply,wallets,at) VALUES(?,?,?,?,?)')
      .run(id, day, Math.round(stats.supply), stats.wallets, at).changes > 0;
    taken.set(id, day);
    return changed;
  }

  function flows(id, days) {
    const empty = { created: 0, destroyed: 0, moved: 0, sources: [], sinks: [] };
    let rows;
    try {
      rows = context.run(id, () => database.prepare('SELECT from_jid,to_jid,amount,reason FROM gold_transactions WHERE created_at >= ?').all(sqlTime(now() - days * DAY)));
    } catch { return empty; }
    const sources = new Map(), sinks = new Map(), result = { ...empty };
    for (const row of rows) {
      const amount = Number.isSafeInteger(row.amount) && row.amount > 0 ? row.amount : 0;
      const from = PLAYER.test(String(row.from_jid)), to = PLAYER.test(String(row.to_jid));
      if (!from && to) { result.created += amount; sources.set(label(row.from_jid), (sources.get(label(row.from_jid)) || 0) + amount); }
      else if (from && !to) { result.destroyed += amount; sinks.set(label(row.to_jid), (sinks.get(label(row.to_jid)) || 0) + amount); }
      else if (from && to) result.moved += amount;
    }
    const top = map => [...map].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, amount]) => ({ name, amount }));
    return { ...result, sources: top(sources), sinks: top(sinks) };
  }

  function market(id, days) {
    const row = has('universal_game_states') ? raw.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(id) : null;
    let book = null;
    try { book = row ? JSON.parse(row.state)?.rp?.market : null; } catch { book = null; }
    if (!book || typeof book !== 'object') return { listings: 0, orders: 0, escrow: 0, burned: 0, trades: 0, volume: 0 };
    const orders = Object.values(book.orders || {}), since = now() - days * DAY;
    const recent = (Array.isArray(book.log) ? book.log : []).filter(entry => Number(entry?.at) >= since);
    const safe = value => (Number.isSafeInteger(value) && value > 0 ? value : 0);
    return {
      listings: Object.keys(book.listings || {}).length,
      orders: orders.length,
      escrow: orders.reduce((sum, order) => sum + safe(order.unit) * safe(order.qty), 0),
      burned: safe(book.burned),
      trades: recent.length,
      volume: recent.reduce((sum, entry) => sum + safe(entry.unit) * safe(entry.qty), 0),
    };
  }

  // Janelas de festival que tocam o período: as que já acabaram estão na crônica; a atual, no estado da floresta.
  function festivalWindows(id, since) {
    const { FESTIVAL, FESTIVAL_BY_ID } = require('../forest/model');
    const windows = new Map();
    const keep = (festivalId, from, until) => {
      if (!FESTIVAL_BY_ID[festivalId] || !Number.isSafeInteger(from) || !Number.isSafeInteger(until) || until <= since) return;
      windows.set(from, { id: festivalId, from, until: Math.min(until, now()) });
    };
    if (has('forest_chronicle')) {
      for (const row of raw.prepare("SELECT detail,at FROM forest_chronicle WHERE chat_jid=? AND kind='festival' AND at >= ?").all(id, since - FESTIVAL.duration))
        keep(row.detail, row.at, row.at + FESTIVAL.duration);
    }
    if (has('forest_state')) {
      try {
        const current = JSON.parse(raw.prepare('SELECT state FROM forest_state WHERE chat_jid=?').get(id)?.state || 'null')?.festival;
        if (current) keep(current.id, current.from, current.until);
      } catch { /* estado ilegível: sem janela atual */ }
    }
    return [...windows.values()].filter(window => window.until > window.from);
  }

  function materials(id, days) {
    const { MATERIALS, FESTIVAL_BY_ID } = require('../forest/model');
    const since = now() - days * DAY, hours = days * 24;
    const rows = has('forest_harvest') ? raw.prepare('SELECT item,qty,at FROM forest_harvest WHERE chat_jid=? AND at >= ?').all(id, since) : [];
    const windows = festivalWindows(id, since);
    const inFestival = at => windows.some(window => at >= window.from && at < window.until);
    const totals = new Map();
    let festive = 0, regular = 0;
    for (const row of rows) {
      const qty = Number.isSafeInteger(row.qty) && row.qty > 0 ? row.qty : 0;
      totals.set(row.item, (totals.get(row.item) || 0) + qty);
      if (row.item === 'galhada') continue; // única por aparição do Cervo Branco, não mede ritmo de colheita
      if (inFestival(row.at)) festive += qty; else regular += qty;
    }
    const festivalHours = Math.min(hours, windows.reduce((sum, window) => sum + (Math.min(window.until, now()) - Math.max(window.from, since)) / 3_600_000, 0));
    const perDay = (qty, span) => (span > 0 ? Math.round((qty / span) * 24 * 10) / 10 : null);
    const festival = festivalHours >= 1 ? {
      names: [...new Set(windows.map(window => FESTIVAL_BY_ID[window.id].name))],
      hours: Math.round(festivalHours),
      rate: perDay(festive, festivalHours),
      normal: perDay(regular, hours - festivalHours),
    } : null;
    if (festival) festival.ratio = festival.normal ? Math.round((festival.rate / festival.normal) * 10) / 10 : null;
    // Preço médio dos materiais no mercado do chat: período atual × período anterior do mesmo tamanho.
    const row = has('universal_game_states') ? raw.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(id) : null;
    let log = [];
    try { log = row ? JSON.parse(row.state)?.rp?.market?.log : []; } catch { log = []; }
    const trades = (Array.isArray(log) ? log : []).filter(entry => MATERIALS[entry?.item] && Number.isSafeInteger(entry.qty) && entry.qty > 0 && Number.isSafeInteger(entry.unit) && entry.unit > 0);
    const average = list => (list.length ? Math.round(list.reduce((sum, entry) => sum + entry.qty * entry.unit, 0) / list.reduce((sum, entry) => sum + entry.qty, 0)) : null);
    const prices = Object.keys(MATERIALS).map(item => {
      const own = trades.filter(entry => entry.item === item);
      const current = own.filter(entry => entry.at >= since), before = own.filter(entry => entry.at >= since - days * DAY && entry.at < since);
      const price = average(current), prior = average(before);
      return price === null ? null : { item, price, before: prior, trades: current.length, earlier: before.length,
        change: prior ? Math.round(((price - prior) / prior) * 100) : null };
    }).filter(Boolean);
    const items = [...totals].filter(([item]) => MATERIALS[item]).sort((a, b) => b[1] - a[1])
      .map(([item, qty]) => ({ item, qty, name: MATERIALS[item].name, emoji: MATERIALS[item].emoji }));
    return { items, total: items.reduce((sum, entry) => sum + entry.qty, 0), festival, prices };
  }

  function issued(id, days) {
    if (!has('security_audit')) return 0;
    return raw.prepare("SELECT details FROM security_audit WHERE chat_jid=? AND action='wok.issue' AND created_at >= ?").all(id, sqlTime(now() - days * DAY))
      .reduce((sum, row) => {
        try { const amount = JSON.parse(row.details || '{}').amount; return sum + (Number.isSafeInteger(amount) && amount > 0 ? amount : 0); } catch { return sum; }
      }, 0);
  }

  /** Relatório agregado de um chat. Não expõe carteiras individuais. */
  function report(chat, { days = 7 } = {}) {
    const id = context.chatId(chat);
    snapshot(id);
    const balances = raw.prepare('SELECT balance FROM universal_wallets WHERE chat_jid=? ORDER BY balance DESC').all(id).map(row => row.balance);
    const supply = balances.reduce((sum, value) => sum + value, 0), wallets = balances.length;
    const topCount = Math.max(1, Math.ceil(wallets * 0.1));
    const topShare = supply ? Math.round((balances.slice(0, topCount).reduce((sum, value) => sum + value, 0) / supply) * 100) : 0;
    const median = wallets ? (wallets % 2 ? balances[(wallets - 1) / 2] : Math.round((balances[wallets / 2 - 1] + balances[wallets / 2]) / 2)) : 0;
    const series = has('economy_daily') ? raw.prepare('SELECT day,supply,wallets FROM economy_daily WHERE chat_jid=? ORDER BY day DESC LIMIT 14').all(id).reverse() : [];
    const base = [...series].reverse().find(point => point.day <= dayOf(now() - days * DAY)) || null;
    const change = base ? { since: base.day, amount: supply - base.supply, percent: base.supply ? Math.round(((supply - base.supply) / base.supply) * 100) : null } : null;
    const flow = flows(id, days), trade = market(id, days), issues = issued(id, days), forest = materials(id, days);
    // Sinais, não certezas: servem para o dono olhar com atenção, não para agir sozinhos.
    const signals = [];
    if (wallets >= 5 && topShare >= 60) signals.push(`concentração alta: ${topCount === 1 ? 'o maior saldo tem' : `os ${topCount} maiores saldos têm`} ${topShare}% das moedas`);
    if (change && change.percent !== null && change.percent >= 25) signals.push(`circulação subiu ${change.percent}% desde ${short(change.since)}`);
    if (flow.created >= 500 && flow.destroyed < flow.created * 0.2) signals.push('poucos gastos registrados perto do que foi criado');
    if (issues > 0) signals.push(`${issues} WoK coin emitidos pelo dono no período`);
    // Festival: a colheita sobe de propósito; o sinal aparece só quando ela passa do triplo do normal com volume real.
    if (forest.festival?.ratio >= 3 && forest.festival.rate >= 10) signals.push(`no festival a colheita foi ${String(forest.festival.ratio).replace('.', ',')}× a normal; vale olhar o preço dos materiais`);
    for (const price of forest.prices) if (price.change !== null && price.change <= -40 && price.trades >= 3 && price.earlier >= 3)
      signals.push(`preço médio de ${price.item} caiu ${-price.change}% no mercado (sobra de material?)`);
    return {
      chat: id, days, at: now(), supply, wallets, average: wallets ? Math.round(supply / wallets) : 0, median, topShare, topCount, gini: gini(balances),
      series, change, flows: flow, market: trade, issued: issues, materials: forest, signals,
    };
  }

  return { snapshot, report };
}

let shared;
const economyHealth = () => shared || (shared = createEconomyHealth(require('../utils/database').db));

module.exports = { createEconomyHealth, economyHealth, gini, dayOf };
