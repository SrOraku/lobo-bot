'use strict';
// Saúde econômica de um chat (WoK coin), só leitura e só números agregados: ninguém é identificado.
//
// • Circulação e concentração: universal_wallets (a fonte da verdade do saldo).
// • Série diária: economy_daily, um retrato por dia tirado na primeira atividade do chat no dia.
// • Fluxos: gold_transactions da partição do chat. Só entram os movimentos que o bot registra ali (diária, loja,
//   batalha clássica, floresta, missões, conquistas, transferências…); ganhos e gastos internos do jogo da Alcateia
//   e da Cidade RP mudam o saldo sem passar por esse registro. Por isso o relatório diz "fluxos registrados".
// • Mercado: custódia de encomendas, anúncios e taxa queimada, do estado do jogo do chat.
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
    const flow = flows(id, days), trade = market(id, days), issues = issued(id, days);
    // Sinais, não certezas: servem para o dono olhar com atenção, não para agir sozinhos.
    const signals = [];
    if (wallets >= 5 && topShare >= 60) signals.push(`concentração alta: ${topCount === 1 ? 'o maior saldo tem' : `os ${topCount} maiores saldos têm`} ${topShare}% das moedas`);
    if (change && change.percent !== null && change.percent >= 25) signals.push(`circulação subiu ${change.percent}% desde ${short(change.since)}`);
    if (flow.created >= 500 && flow.destroyed < flow.created * 0.2) signals.push('poucos gastos registrados perto do que foi criado');
    if (issues > 0) signals.push(`${issues} WoK coin emitidos pelo dono no período`);
    return {
      chat: id, days, at: now(), supply, wallets, average: wallets ? Math.round(supply / wallets) : 0, median, topShare, topCount, gini: gini(balances),
      series, change, flows: flow, market: trade, issued: issues, signals,
    };
  }

  return { snapshot, report };
}

let shared;
const economyHealth = () => shared || (shared = createEconomyHealth(require('../utils/database').db));

module.exports = { createEconomyHealth, economyHealth, gini, dayOf };
