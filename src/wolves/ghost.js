'use strict';
// NPC antagonista "Vladren Noctis" (antes "Grim", o jogador-fantasma): vampiro ancestral, líder do Clã Sanguis Noctis,
// controlado só pelo bot em cada grupo. O nome do módulo e do comando (ghost / !fantasma) são identificadores internos.
//  • existe só dentro da partição do grupo (carteira, lobos e histórico isolados);
//  • é o alvo padrão do !atacar sem marcação;
//  • ataca sozinho a cada 5 minutos quem está jogando no grupo;
//  • não aparece nos rankings (ver database.js) e é visto por !perfil <nick>.
const db = require('../utils/database');
const context = require('../isolation/context');
const identity = require('./ghost-identity');
const { logger } = require('../config/logger');

const { JID, NICK, TITLE, LEGACY, STRATEGY, REBORN_WOLVES, RAID_EVERY_MS } = identity;
const ACTIVE_GROUP_MS = 30 * 60 * 1000;   // só incursiona em grupo que teve conversa nos últimos 30 min
const ACTIVE_PLAYER_MIN = 60;             // só mira em quem falou no grupo na última hora
const MIN_TARGET_WOLVES = 20;             // não "termina" quem já está caído
const GHOST_XP = 400000;                  // nível 64: respeito sem competir com ninguém
const REGEN_WOLVES = 10;

const raw = () => db.db;
const sql = text => raw().prepare(text);

// ── presença no grupo atual ──
// Cada grupo guarda a sua própria linha do fantasma. As criadas antes da reformulação vampírica ainda têm o nome
// "Grim" e o título antigo; renomeia só esses dois campos, e só se ainda tiverem exatamente o valor antigo, na primeira
// vez que o personagem é usado no grupo. XP, nível, lobos, vitórias, saldo e histórico não são tocados.
function renameLegacy(user) {
  if (user.name === LEGACY.nick) sql('UPDATE users SET name=? WHERE jid=? AND name=?').run(NICK, JID, LEGACY.nick);
  if (user.rank === LEGACY.title) sql('UPDATE users SET rank=? WHERE jid=? AND rank=?').run(TITLE, JID, LEGACY.title);
}

function ensure() {
  const existing = db.getUser(JID);
  if (existing) renameLegacy(existing);
  else {
    db.upsertUser(JID, NICK);
    const { level, rank } = db.calcLevel(GHOST_XP);
    sql('UPDATE users SET xp=?,level=?,rank=?,gold=0 WHERE jid=?').run(GHOST_XP, level, TITLE || rank, JID);
  }
  if (!db.getStrategy(JID)) db.upsertStrategy(JID, STRATEGY.attack, STRATEGY.defense, STRATEGY.counter);
  return db.getStrategy(JID);
}

// Chamado antes de qualquer luta: garante a ficha e devolve um pouco de fôlego a cada vez.
function prepare({ regen = false } = {}) {
  const strat = ensure();
  let alive = strat.wolves_alive;
  if (alive <= 0) alive = REBORN_WOLVES;
  else if (regen && alive < 100) alive = Math.min(100, alive + REGEN_WOLVES);
  if (alive !== strat.wolves_alive) db.updateWolvesAlive(JID, alive);
  return db.getStrategy(JID);
}

// ── ligar/desligar as incursões (por grupo) ──
function isEnabled(chat) {
  const row = sql('SELECT enabled FROM ghost_settings WHERE chat_jid=?').get(chat);
  return row ? row.enabled === 1 : true;
}
function setEnabled(chat, enabled, actor) {
  sql(`INSERT INTO ghost_settings(chat_jid,enabled,updated_by,updated_at) VALUES(?,?,?,?)
       ON CONFLICT(chat_jid) DO UPDATE SET enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
    .run(chat, enabled ? 1 : 0, actor || null, Date.now());
  return enabled;
}
function status(chat) {
  const row = sql('SELECT * FROM ghost_settings WHERE chat_jid=?').get(chat) || {};
  return { enabled: row.enabled !== 0, raids: row.raids || 0, lastRaidAt: row.last_raid_at || null, lastTarget: row.last_target || null };
}
function noteRaid(chat, target, at) {
  sql(`INSERT INTO ghost_settings(chat_jid,raids,last_raid_at,last_target) VALUES(?,1,?,?)
       ON CONFLICT(chat_jid) DO UPDATE SET raids=raids+1,last_raid_at=excluded.last_raid_at,last_target=excluded.last_target`)
    .run(chat, at, target);
}

// ── quem pode ser alvo de uma incursão ──
function eligibleTargets(chat) {
  const economy = require('../services/economy').economy();
  const rows = sql("SELECT jid FROM activity_log WHERE group_id=? AND last_message>=datetime('now',?)").all(chat, `-${ACTIVE_PLAYER_MIN} minutes`);
  return rows.map(row => row.jid).filter(jid => {
    if (!jid || identity.isGhost(jid)) return false;
    const strategy = db.getStrategy(jid);
    if (!strategy || strategy.wolves_alive < MIN_TARGET_WOLVES) return false; // só quem já joga
    return !economy.activeEffect(jid, 'shield');
  });
}
function pickTarget(chat, random = Math.random) {
  const options = eligibleTargets(chat);
  if (!options.length) return null;
  const last = status(chat).lastTarget, others = options.filter(jid => jid !== last);
  const pool = others.length ? others : options;
  return pool[Math.floor(random() * pool.length)];
}

// ── uma incursão: usa a mesma batalha do !atacar (mesmas regras, histórico e estatísticas) ──
async function raid(sock, chat, { now = Date.now(), random = Math.random } = {}) {
  return context.run(chat, async () => {
    if (!isEnabled(chat)) return { ok: false, reason: 'desligado' };
    const state = status(chat);
    if (state.lastRaidAt && now - state.lastRaidAt < RAID_EVERY_MS - 15_000) return { ok: false, reason: 'cedo' };
    prepare({ regen: true });
    const target = pickTarget(chat, random);
    if (!target) return { ok: false, reason: 'sem-alvo' };
    noteRaid(chat, target, now);
    const wolf = require('../commands/wolf');
    await wolf.atacar(sock, { jid: chat, sender: JID, isGroup: true, args: [], msg: undefined, ghostRaid: true, ghostRaidAt: now, ghostTarget: target });
    return { ok: true, target };
  });
}

// ── varredor: a cada 5 minutos, um olhar em cada grupo que estava ativo ──
const seen = new Map();
let timer = null;
let lastSock = null;

function watch(sock, chat, now = Date.now()) {
  if (!chat || !String(chat).endsWith('@g.us')) return;
  lastSock = sock || lastSock;
  seen.set(chat, now);
  start();
}
async function tick(now = Date.now(), licensed = () => require('../licensing/paid-access').liberado()) {
  const sock = lastSock;
  if (!sock || !licensed()) return []; // sem licença ativa o Vladren não ataca
  const done = [];
  for (const [chat, at] of [...seen]) {
    if (now - at > ACTIVE_GROUP_MS) { seen.delete(chat); continue; }
    try {
      const result = await raid(sock, chat, { now });
      if (result.ok) done.push({ chat, target: result.target });
    } catch (error) {
      logger.error({ component: 'ghost', code: error.code || error.name }, 'Falha na incursão do fantasma.');
    }
  }
  return done;
}
function start() {
  if (timer || process.env.LOBO_NO_ARENA_SWEEPER || process.env.LOBO_NO_GHOST) return;
  timer = setInterval(() => { tick().catch(() => {}); }, RAID_EVERY_MS);
  timer.unref?.();
}
function stop() { if (timer) clearInterval(timer); timer = null; seen.clear(); lastSock = null; }

// ── busca por nick (usada pelo !perfil) ──
function findByNick(text) {
  if (identity.matchNick(text)) return JID;
  const wanted = String(text || '').trim();
  if (!wanted) return null;
  const exact = sql('SELECT jid FROM users WHERE LOWER(name)=LOWER(?) AND jid<>? ORDER BY level DESC,xp DESC LIMIT 1').get(wanted, JID);
  if (exact) return exact.jid;
  if (wanted.length < 3) return null;
  const like = wanted.replace(/[\\%_]/g, char => '\\' + char);
  return sql("SELECT jid FROM users WHERE name LIKE ? ESCAPE '\\' AND jid<>? ORDER BY level DESC,xp DESC LIMIT 1").get(like + '%', JID)?.jid || null;
}

module.exports = {
  ...identity, ensure, prepare, isEnabled, setEnabled, status, eligibleTargets, pickTarget,
  raid, watch, tick, start, stop, findByNick, ACTIVE_GROUP_MS, MIN_TARGET_WOLVES,
};
