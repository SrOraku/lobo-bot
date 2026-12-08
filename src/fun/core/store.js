'use strict';

// Persistence of the entertainment system. Every row carries the chat, so groups
// never share members, relations, stats or settings.
const context = require('../../isolation/context');
const { fail } = require('./errors');

const DEFAULT_COOLDOWN = 5;
const RELATION_KINDS = Object.freeze(['amizade', 'namoro', 'casamento', 'amizade_eterna']);
const rawDatabase = db => db?.[Symbol.for('lobo.rawDatabase')] || db;
const pair = (a, b) => (a < b ? [a, b] : [b, a]);

function createFunStore(api, { now = Date.now } = {}) {
  const db = rawDatabase(api.db);
  const chatOf = chat => context.chatId(chat);

  // ── configuration ──
  const cooldown = chat => db.prepare('SELECT cooldown_s FROM fun_settings WHERE chat_jid=?').get(chatOf(chat))?.cooldown_s ?? DEFAULT_COOLDOWN;
  function setCooldown(chat, seconds, actor) {
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > 300) fail('FUN_COOLDOWN', 'Informe um intervalo inteiro de 0 a 300 segundos.');
    db.prepare(`INSERT INTO fun_settings(chat_jid,cooldown_s,updated_by,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(chat_jid) DO UPDATE SET cooldown_s=excluded.cooldown_s,updated_by=excluded.updated_by,updated_at=excluded.updated_at`).run(chatOf(chat), seconds, String(actor || 'admin'), now());
    return seconds;
  }

  // ── members: preference and the JID last used to mention them ──
  const member = (chat, key) => db.prepare('SELECT member_key AS key,jid,status,admin_blocked AS adminBlocked FROM fun_members WHERE chat_jid=? AND member_key=?').get(chatOf(chat), key) || null;
  function remember(chat, key, jid) {
    db.prepare(`INSERT INTO fun_members(chat_jid,member_key,jid,seen_at) VALUES(?,?,?,?)
      ON CONFLICT(chat_jid,member_key) DO UPDATE SET jid=excluded.jid,seen_at=excluded.seen_at`).run(chatOf(chat), key, jid, now());
  }
  function setStatus(chat, key, jid, status) {
    if (!['padrao', 'participa', 'bloqueado'].includes(status)) fail('FUN_STATUS', 'Preferência inválida.');
    remember(chat, key, jid);
    db.prepare('UPDATE fun_members SET status=? WHERE chat_jid=? AND member_key=?').run(status, chatOf(chat), key);
  }
  function setAdminBlock(chat, key, jid, blocked) {
    remember(chat, key, jid);
    db.prepare('UPDATE fun_members SET admin_blocked=? WHERE chat_jid=? AND member_key=?').run(blocked ? 1 : 0, chatOf(chat), key);
  }
  const isBlocked = (chat, key) => { const row = member(chat, key); return Boolean(row && (row.status === 'bloqueado' || row.adminBlocked)); };
  const participants = chat => db.prepare("SELECT member_key AS key,jid FROM fun_members WHERE chat_jid=? AND status='participa' AND admin_blocked=0 ORDER BY member_key").all(chatOf(chat));

  // ── proposals (romantic or consent-based interactions) ──
  function propose(chat, { kind, from, to, ttl }) {
    const id = chatOf(chat), at = now();
    db.prepare("UPDATE fun_proposals SET status='expirado',answered_at=? WHERE chat_jid=? AND status='pendente' AND expires_at<=?").run(at, id, at);
    const same = db.prepare("SELECT id FROM fun_proposals WHERE chat_jid=? AND from_key=? AND to_key=? AND kind=? AND status='pendente'").get(id, from.key, to.key, kind);
    if (same) fail('FUN_PROPOSAL_PENDING', 'Já existe um pedido igual esperando resposta.');
    const info = db.prepare('INSERT INTO fun_proposals(chat_jid,kind,from_key,from_jid,to_key,to_jid,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(id, kind, from.key, from.jid, to.key, to.jid, at, at + ttl);
    return Number(info.lastInsertRowid);
  }
  function pendingFor(chat, key) {
    const id = chatOf(chat), at = now();
    db.prepare("UPDATE fun_proposals SET status='expirado',answered_at=? WHERE chat_jid=? AND status='pendente' AND expires_at<=?").run(at, id, at);
    return db.prepare(`SELECT id,kind,from_key AS fromKey,from_jid AS fromJid,to_key AS toKey,to_jid AS toJid,created_at AS createdAt,expires_at AS expiresAt
      FROM fun_proposals WHERE chat_jid=? AND to_key=? AND status='pendente' ORDER BY id DESC`).all(id, key);
  }
  function answer(chat, proposalId, status) {
    const changes = db.prepare("UPDATE fun_proposals SET status=?,answered_at=? WHERE chat_jid=? AND id=? AND status='pendente'").run(status, now(), chatOf(chat), proposalId).changes;
    if (!changes) fail('FUN_PROPOSAL_GONE', 'Este pedido já foi respondido ou expirou.');
  }
  // Extra data of a request (which cards, which game, ...).
  const setProposalData = (id, data) => db.prepare('INSERT OR REPLACE INTO fun_proposal_data(proposal_id,data) VALUES(?,?)').run(id, JSON.stringify(data));
  function proposalData(id) {
    const row = db.prepare('SELECT data FROM fun_proposal_data WHERE proposal_id=?').get(id);
    try { return row ? JSON.parse(row.data) : null; } catch { return null; }
  }
  const recentDeclines = (chat, fromKey, toKey, kind, since) => db.prepare("SELECT count(*) AS n FROM fun_proposals WHERE chat_jid=? AND from_key=? AND to_key=? AND kind=? AND status='recusado' AND answered_at>=?")
    .get(chatOf(chat), fromKey, toKey, kind, since).n;
  const proposalsSince = (chat, fromKey, since) => db.prepare('SELECT count(*) AS n FROM fun_proposals WHERE chat_jid=? AND from_key=? AND created_at>=?').get(chatOf(chat), fromKey, since).n;

  // ── relations ──
  function addRelation(chat, kind, a, b) {
    if (!RELATION_KINDS.includes(kind)) fail('FUN_RELATION', 'Tipo de relação inválido.');
    const [left, right] = pair(a.key, b.key), swapped = left !== a.key;
    db.prepare(`INSERT INTO fun_relations(chat_jid,kind,a_key,b_key,a_jid,b_jid,since) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(chat_jid,kind,a_key,b_key) DO UPDATE SET a_jid=excluded.a_jid,b_jid=excluded.b_jid`)
      .run(chatOf(chat), kind, left, right, swapped ? b.jid : a.jid, swapped ? a.jid : b.jid, now());
  }
  function removeRelation(chat, kind, aKey, bKey) {
    const [left, right] = pair(aKey, bKey);
    return db.prepare('DELETE FROM fun_relations WHERE chat_jid=? AND kind=? AND a_key=? AND b_key=?').run(chatOf(chat), kind, left, right).changes > 0;
  }
  const relationsOf = (chat, key, kind) => db.prepare(`SELECT kind,a_key,b_key,a_jid,b_jid,since FROM fun_relations
    WHERE chat_jid=? AND (a_key=? OR b_key=?) ${kind ? 'AND kind=?' : ''} ORDER BY since`).all(...[chatOf(chat), key, key, ...(kind ? [kind] : [])])
    .map(row => (row.a_key === key ? { kind: row.kind, key: row.b_key, jid: row.b_jid, since: row.since } : { kind: row.kind, key: row.a_key, jid: row.a_jid, since: row.since }));
  const friendCounts = chat => db.prepare(`SELECT key,sum(n) AS friends FROM (
      SELECT a_key AS key,count(*) AS n FROM fun_relations WHERE chat_jid=? AND kind IN ('amizade','amizade_eterna') GROUP BY a_key
      UNION ALL SELECT b_key,count(*) FROM fun_relations WHERE chat_jid=? AND kind IN ('amizade','amizade_eterna') GROUP BY b_key) GROUP BY key`).all(chatOf(chat), chatOf(chat));

  // ── counters ──
  // Quem precisa reagir a cada contagem (os eventos da alcateia) se registra aqui; um observador com erro nunca quebra o contador.
  const bumpListeners = new Set();
  const onBump = listener => { bumpListeners.add(listener); return () => bumpListeners.delete(listener); };
  function bump(chat, key, metric, amount = 1) {
    const id = chatOf(chat);
    db.prepare(`INSERT INTO fun_stats(chat_jid,member_key,metric,value) VALUES(?,?,?,?)
      ON CONFLICT(chat_jid,member_key,metric) DO UPDATE SET value=value+excluded.value`).run(id, key, metric, amount);
    for (const listener of bumpListeners) { try { listener(id, key, metric, amount); } catch { /* observers never break the counter */ } }
  }
  const stat = (chat, key, metric) => db.prepare('SELECT value FROM fun_stats WHERE chat_jid=? AND member_key=? AND metric=?').get(chatOf(chat), key, metric)?.value ?? 0;
  const topStats = (chat, metric, limit = 10) => db.prepare(`SELECT s.member_key AS key,s.value,m.jid FROM fun_stats s LEFT JOIN fun_members m ON m.chat_jid=s.chat_jid AND m.member_key=s.member_key
    WHERE s.chat_jid=? AND s.metric=? AND s.value>0 ORDER BY s.value DESC,s.member_key LIMIT ?`).all(chatOf(chat), metric, limit);

  // ── owner-managed media links ──
  function addLink({ pool, url, kind, credit = null, license = null, by }) {
    const info = db.prepare('INSERT OR IGNORE INTO fun_media_links(pool,url,kind,credit,license,added_by,added_at) VALUES(?,?,?,?,?,?,?)').run(pool, url, kind, credit, license, String(by), now());
    if (!info.changes) fail('FUN_LINK_EXISTS', 'Este link já está cadastrado neste grupo de mídias.');
    return Number(info.lastInsertRowid);
  }
  const removeLink = id => db.prepare('DELETE FROM fun_media_links WHERE id=?').run(id).changes > 0;
  const links = pool => db.prepare(`SELECT id,pool,url,kind,credit,license FROM fun_media_links ${pool ? 'WHERE pool=?' : ''} ORDER BY id`).all(...(pool ? [pool] : []));

  return {
    DEFAULT_COOLDOWN, cooldown, setCooldown,
    member, remember, setStatus, setAdminBlock, isBlocked, participants,
    propose, pendingFor, answer, recentDeclines, proposalsSince, setProposalData, proposalData,
    addRelation, removeRelation, relationsOf, friendCounts,
    bump, onBump, stat, topStats,
    addLink, removeLink, links,
  };
}

module.exports = { createFunStore, DEFAULT_COOLDOWN, RELATION_KINDS };
