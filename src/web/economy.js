'use strict';
// Economia (WoK coin) no painel.
//   Leitura: carteiras, ranking, movimentos e emissões de um grupo, direto do que o bot já guarda
//            (universal_wallets é a fonte da verdade do saldo; users/gold_transactions são partições por grupo).
//   Escrita: UMA operação, a emissão de WoK, pelo MESMO caminho do !doarwok/!addwok (plugins/alcateia-rp.donateWok →
//            security/wok-donation.applyDonation, dentro da fila de transações do jogo). É operação CRÍTICA: além da revisão,
//            exige o código de 6 dígitos enviado ao WhatsApp privado do dono (actions.js).
// O painel nunca escreve saldo por SQL: nem a tabela de carteiras, nem users.gold, nem o JSON do jogo.

const crypto = require('node:crypto');
const context = require('../isolation/context');
const { maskPhone } = require('./audit');
const { PanelError } = require('./errors');
const { createEconomyHealth } = require('../economy/health');

const MAX_AMOUNT = 1_000_000;      // o mesmo limite por operação do applyDonation
const RANK = 20;
const FEED = 20;
const WALLET_SCAN = 5000;          // carteiras percorridas para achar o destinatário escolhido
const PHONE_JID = /^\d+@s\.whatsapp\.net$/;

const sha = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const opaqueWallet = (group, wallet) => sha(`wallet|${group}|${wallet}`).slice(0, 16);
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, max);
const masked = (jid) => (jid ? maskPhone(String(jid)) : null);
const number = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

function createEconomy({ db, checkGroup, issue = null } = {}) {
  if (!db || typeof checkGroup !== 'function') throw new TypeError('db e checkGroup são obrigatórios');
  const issueWok = issue || ((request) => require('../../plugins/alcateia-rp').donateWok(request));

  const balanceOf = (jid, wallet) => db.prepare('SELECT balance FROM universal_wallets WHERE chat_jid=? AND wallet_jid=?').get(jid, wallet)?.balance ?? null;
  const aliasesOf = (jid, wallets) => {
    if (!wallets.length) return new Map();
    const rows = db.prepare(`SELECT user_jid,wallet_jid FROM universal_wallet_aliases WHERE chat_jid=? AND wallet_jid IN (${wallets.map(() => '?').join(',')})`).all(jid, ...wallets);
    const map = new Map(wallets.map(w => [w, new Set([w])]));
    for (const row of rows) map.get(row.wallet_jid)?.add(row.user_jid);
    return map;
  };
  // Perfil de jogo (partição do grupo) de cada carteira: o primeiro apelido que tiver cadastro.
  const profiles = (jid, aliases) => {
    const all = [...new Set([...aliases.values()].flatMap(set => [...set]))];
    if (!all.length) return new Map();
    const rows = context.run(jid, () => db.prepare(`SELECT jid,name,level,xp,rank,wins,losses,battles,banned,muted,premium FROM users WHERE jid IN (${all.map(() => '?').join(',')})`).all(...all));
    const byJid = new Map(rows.map(r => [r.jid, r]));
    return new Map([...aliases].map(([wallet, set]) => [wallet, [...set].map(a => byJid.get(a)).find(Boolean) || null]));
  };

  // ───────── leituras ─────────
  function summary() {
    const names = new Map(db.prepare('SELECT jid,name FROM groups').all().map(g => [g.jid, g.name]));
    const rows = db.prepare('SELECT chat_jid,COUNT(*) AS wallets,TOTAL(balance) AS total,COALESCE(MAX(balance),0) AS richest FROM universal_wallets GROUP BY chat_jid').all();
    const known = rows.filter(r => names.has(r.chat_jid));
    const others = rows.filter(r => !names.has(r.chat_jid));
    return {
      totals: { wallets: known.reduce((n, r) => n + r.wallets, 0), supply: known.reduce((n, r) => n + number(r.total), 0), groups: known.length },
      groups: known.map(r => ({ jid: r.chat_jid, name: clean(names.get(r.chat_jid), 80) || 'Grupo', wallets: r.wallets, supply: number(r.total), richest: r.richest }))
        .sort((a, b) => b.supply - a.supply),
      others: others.length ? { chats: others.length, wallets: others.reduce((n, r) => n + r.wallets, 0), supply: others.reduce((n, r) => n + number(r.total), 0) } : null,
    };
  }

  const healthOf = createEconomyHealth(db);
  function overview(rawJid) {
    const jid = checkGroup(rawJid);
    const stats = db.prepare('SELECT COUNT(*) AS wallets,TOTAL(balance) AS total,COALESCE(MAX(balance),0) AS richest FROM universal_wallets WHERE chat_jid=?').get(jid);
    const top = db.prepare('SELECT wallet_jid,balance FROM universal_wallets WHERE chat_jid=? ORDER BY balance DESC,wallet_jid LIMIT ?').all(jid, RANK);
    const aliases = aliasesOf(jid, top.map(w => w.wallet_jid));
    const profile = profiles(jid, aliases);
    const supply = number(stats.total);
    const ranking = top.map((w, i) => {
      const p = profile.get(w.wallet_jid);
      return {
        position: i + 1, id: opaqueWallet(jid, w.wallet_jid), who: masked(w.wallet_jid), name: p ? clean(p.name, 40) || null : null, balance: w.balance,
        sharePercent: supply > 0 ? Math.round((w.balance / supply) * 1000) / 10 : 0,
        level: p ? p.level : null, rank: p ? clean(p.rank, 40) : null, wins: p ? p.wins : null, losses: p ? p.losses : null,
        banned: p ? Boolean(p.banned) : false, muted: p ? Boolean(p.muted) : false, premium: p ? Boolean(p.premium) : false,
        // A emissão usa o número verificado; carteira só com identificador interno (@lid) é emitida pelo WhatsApp.
        canIssue: PHONE_JID.test(w.wallet_jid) && !(p && p.banned),
      };
    });
    const transactions = context.run(jid, () => db.prepare('SELECT from_jid,to_jid,amount,reason,created_at FROM gold_transactions ORDER BY id DESC LIMIT ?').all(FEED))
      .map(t => ({ from: masked(t.from_jid), to: masked(t.to_jid), amount: t.amount, reason: clean(t.reason, 80), at: t.created_at }));
    const movements = db.prepare('SELECT action,user_jid,amount,created_at FROM universal_currency_audit WHERE chat_jid=? ORDER BY id DESC LIMIT ?').all(jid, FEED)
      .map(m => ({ action: clean(m.action, 40), who: masked(m.user_jid), amount: m.amount, at: m.created_at }));
    const issuances = db.prepare("SELECT actor,details,created_at FROM security_audit WHERE chat_jid=? AND action='wok.issue' ORDER BY id DESC LIMIT 10").all(jid).map(row => {
      let d = {}; try { d = JSON.parse(row.details || '{}'); } catch { d = {}; }
      return { by: masked(row.actor), to: masked(d.target), amount: Number.isSafeInteger(d.amount) ? d.amount : null, after: Number.isSafeInteger(d.after) ? d.after : null, at: row.created_at };
    });
    // Saúde econômica (só agregados). Se falhar, o resto da economia continua visível.
    let health = null;
    try { health = healthOf.report(jid, { days: 7 }); } catch { health = null; }
    return { jid, stats: { wallets: stats.wallets, supply, richest: stats.richest, average: stats.wallets ? Math.round(supply / stats.wallets) : 0 }, ranking, transactions, movements, issuances, health, maxIssue: MAX_AMOUNT };
  }

  // ───────── domínio crítico "wok" ─────────
  const wok = {
    critical: true,
    async prepare(body, { phone }) {
      const jid = checkGroup(body.jid);
      if (body.action !== 'issue') throw new PanelError(400, 'pedido_invalido', 'Pedido inválido.');
      if (!Number.isSafeInteger(body.amount) || body.amount < 1 || body.amount > MAX_AMOUNT) throw new PanelError(400, 'valor_invalido', `Quantidade: informe um número inteiro de 1 a ${MAX_AMOUNT.toLocaleString('pt-BR')}.`);
      const wanted = typeof body.user === 'string' && /^[a-f0-9]{16}$/.test(body.user) ? body.user : null;
      const wallet = wanted ? db.prepare('SELECT wallet_jid,balance FROM universal_wallets WHERE chat_jid=? LIMIT ?').all(jid, WALLET_SCAN).find(w => opaqueWallet(jid, w.wallet_jid) === wanted) : null;
      if (!wallet) throw new PanelError(404, 'carteira_inexistente', 'Esse jogador não tem carteira neste grupo.');
      if (!PHONE_JID.test(wallet.wallet_jid)) throw new PanelError(422, 'sem_numero', 'Esta carteira só tem o identificador interno do WhatsApp (sem número verificado). Emita pelo WhatsApp, marcando o participante (!doarwok).');
      if (!/^\d{8,16}$/.test(String(phone))) throw new PanelError(403, 'dono_invalido', 'Dono não identificado.');
      const aliases = aliasesOf(jid, [wallet.wallet_jid]).get(wallet.wallet_jid);
      const profile = profiles(jid, new Map([[wallet.wallet_jid, aliases]])).get(wallet.wallet_jid);
      if (profile?.banned) throw new PanelError(422, 'banido', 'Esse jogador está banido dos comandos neste grupo.');
      const before = wallet.balance;
      if (!Number.isSafeInteger(before + body.amount)) throw new PanelError(422, 'limite', 'O saldo passaria do limite seguro.');
      const name = profile ? clean(profile.name, 40) : '';
      return {
        plan: { jid, wallet: wallet.wallet_jid, aliases: [...aliases], name, amount: body.amount, before, event: 'panel:' + crypto.randomUUID(), actor: String(phone) },
        fingerprint: String(before),
        summary: {
          title: 'Emitir WoK coin',
          lines: [`Destinatário: ${name ? name + ' — ' : ''}${masked(wallet.wallet_jid)}`, `Quantidade: +${body.amount.toLocaleString('pt-BR')} WoK coin`, `Saldo: ${before.toLocaleString('pt-BR')} → ${(before + body.amount).toLocaleString('pt-BR')}`],
          warnings: ['Operação crítica: cria WoK coin novo (o saldo do dono não é debitado) e o painel não tem como desfazer. O mesmo registro de emissão do !doarwok é gravado.',
            'A emissão vale para a carteira que já existe neste grupo; o painel não confirma se a pessoa ainda está no grupo.'],
        },
      };
    },
    fingerprint: (plan) => String(balanceOf(plan.jid, plan.wallet)),
    async execute(plan) {
      let result;
      try {
        result = await issueWok({ chat: plan.jid, actor: plan.actor + '@s.whatsapp.net', target: plan.wallet, targetAliases: plan.aliases, targetName: plan.name || undefined, amount: plan.amount, event: plan.event, source: 'doarwok' });
      } catch (error) {
        if (error?.code === 'WOK_ISSUE_INVALID' || error?.name === 'GameError') throw new PanelError(422, 'recusado', error.message);
        throw new PanelError(500, 'falha_interna', 'Não foi possível concluir a emissão. Nenhuma emissão parcial foi confirmada.');
      }
      return { amount: result.amount, after: result.after, duplicate: Boolean(result.duplicate) };
    },
    audit: (plan) => ({ area: 'economia', action: 'wok.issue', group: plan.jid, who: masked(plan.wallet), amount: plan.amount }),
  };

  return { summary, overview, domains: { wok }, opaqueWallet };
}

module.exports = { createEconomy, MAX_AMOUNT };
