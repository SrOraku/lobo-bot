'use strict';

// Biblioteca de figurinhas (!guardarfig, !figbib). Nada é guardado sem pedido
// explícito. Tudo fica preso ao chat: coleção do grupo (owner_jid vazio) ou
// coleção pessoal de quem guardou naquele chat. A mesma figurinha (mesmo SHA-256)
// não entra duas vezes na mesma coleção; há limite de quantidade e de espaço.
const crypto = require('node:crypto');
const context = require('../isolation/context');

const LIMITS = Object.freeze({
  pessoal: { count: 60, bytes: 6 * 1024 * 1024 },
  grupo: { count: 300, bytes: 30 * 1024 * 1024 },
});
const MAX_STICKER_BYTES = 1024 * 1024;
const MAX_TAGS = 6;
const PAGE = 12;
const PACK_SIZE = 10;
const DEFAULT_COLLECTION = 'geral';

function error(code, message, extra = {}) { return Object.assign(new Error(message), { code, ...extra }); }
function rawDatabase(db) { return db?.[Symbol.for('lobo.rawDatabase')] || db; }
const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

function collectionName(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_COLLECTION;
  const name = fold(value).replace(/[\s_]+/gu, '-');
  if (!/^[a-z0-9][a-z0-9-]{1,23}$/u.test(name)) throw error('FIGBIB_NAME', 'Nome de coleção: 2 a 24 letras, números ou hífens, como memes ou bom-dia.');
  return name;
}
function parseTags(values = []) {
  const tags = [];
  for (const raw of values) {
    const tag = fold(String(raw).replace(/^#/u, '')).replace(/[^a-z0-9-]/gu, '');
    if (!tag) continue;
    if (tag.length > 20) throw error('FIGBIB_TAG', 'Cada etiqueta pode ter até 20 letras.');
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > MAX_TAGS) throw error('FIGBIB_TAG', `Use no máximo ${MAX_TAGS} etiquetas.`);
  return tags;
}
const tagText = tags => (tags.length ? ' ' + tags.join(' ') + ' ' : '');
const tagList = text => String(text || '').trim().split(/\s+/u).filter(Boolean);
const hashOf = data => crypto.createHash('sha256').update(data).digest('hex');
const scopeOf = row => (row.owner_jid ? 'pessoal' : 'grupo');
function publicRow(row, user) {
  if (!row) return null;
  return {
    id: row.id, scope: scopeOf(row), collection: row.collection, tags: tagList(row.tags), uses: row.uses, bytes: row.bytes,
    animated: !!row.animated, addedBy: row.added_by, createdAt: row.created_at, mine: row.added_by === user,
    ...(row.data ? { data: row.data } : {}), ...(row.favorite !== undefined ? { favorite: !!row.favorite } : {}),
  };
}
// Fragmento SQL do que uma pessoa enxerga num chat: a coleção do grupo e a sua.
const VISIBLE = "chat_jid=? AND (owner_jid='' OR owner_jid=?)";
const LIGHT = 'id,chat_jid,owner_jid,collection,hash,bytes,animated,tags,uses,added_by,created_at,last_used_at';

function createLibrary(api, { now = Date.now } = {}) {
  const db = rawDatabase(api.db);
  const scoped = (chat, run) => { const id = context.chatId(chat); return db.transaction(() => run(id))(); };
  const ownerOf = (scope, user) => (scope === 'pessoal' ? String(user) : '');
  const findVisible = (chat, user, id, columns = LIGHT) => db.prepare(`SELECT ${columns} FROM sticker_library WHERE id=? AND ${VISIBLE}`).get(Number(id), chat, String(user));
  function requireVisible(chat, user, id, columns) {
    if (!Number.isInteger(Number(id)) || Number(id) <= 0) throw error('FIGBIB_ID', 'Informe o número da figurinha, como 12.');
    const row = findVisible(chat, user, id, columns);
    if (!row) throw error('FIGBIB_MISSING', `Não encontrei a figurinha #${id} neste chat.`);
    return row;
  }
  function usage(id, owner) {
    return db.prepare('SELECT count(*) AS count, COALESCE(sum(bytes),0) AS bytes FROM sticker_library WHERE chat_jid=? AND owner_jid=?').get(id, owner);
  }

  // Duplicata: devolve a já guardada em vez de gastar espaço de novo.
  function save(chat, user, { scope = 'pessoal', collection, tags = [], data, animated = false } = {}) {
    if (!['pessoal', 'grupo'].includes(scope)) throw error('FIGBIB_SCOPE', 'Coleção inválida.');
    if (!Buffer.isBuffer(data) || !data.length) throw error('FIGBIB_DATA', 'Figurinha inválida.');
    if (data.length > MAX_STICKER_BYTES) throw error('FIGBIB_SIZE', 'Esta figurinha passa de 1 MB e não cabe na biblioteca.');
    const name = collectionName(collection), labels = parseTags(tags), hash = hashOf(data);
    return scoped(chat, id => {
      const owner = ownerOf(scope, user);
      const existing = db.prepare(`SELECT ${LIGHT} FROM sticker_library WHERE chat_jid=? AND owner_jid=? AND hash=?`).get(id, owner, hash);
      if (existing) return { duplicate: true, sticker: publicRow(existing, user) };
      const used = usage(id, owner), limit = LIMITS[scope];
      if (used.count >= limit.count) throw error('FIGBIB_FULL', `A coleção ${scope === 'grupo' ? 'do grupo' : 'pessoal'} já tem ${limit.count} figurinhas. Remova alguma para guardar outra.`);
      if (used.bytes + data.length > limit.bytes) throw error('FIGBIB_SPACE', `A coleção ${scope === 'grupo' ? 'do grupo' : 'pessoal'} chegou ao limite de ${Math.round(limit.bytes / 1024 / 1024)} MB.`);
      const info = db.prepare(`INSERT INTO sticker_library(chat_jid,owner_jid,collection,hash,data,bytes,animated,tags,added_by,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?)`).run(id, owner, name, hash, data, data.length, animated ? 1 : 0, tagText(labels), String(user), now());
      return { duplicate: false, sticker: publicRow(db.prepare(`SELECT ${LIGHT} FROM sticker_library WHERE id=?`).get(info.lastInsertRowid), user) };
    });
  }

  function has(chat, user, scope, hash) {
    const id = context.chatId(chat);
    const row = db.prepare(`SELECT ${LIGHT} FROM sticker_library WHERE chat_jid=? AND owner_jid=? AND hash=?`).get(id, ownerOf(scope, user), String(hash || '').toLowerCase());
    return publicRow(row, user);
  }

  function list(chat, user, { scope = 'pessoal', collection, page = 1 } = {}) {
    const id = context.chatId(chat), owner = ownerOf(scope, user), filter = collection ? collectionName(collection) : null;
    const where = `chat_jid=? AND owner_jid=?${filter ? ' AND collection=?' : ''}`, params = [id, owner, ...(filter ? [filter] : [])];
    const total = db.prepare(`SELECT count(*) AS n FROM sticker_library WHERE ${where}`).get(...params).n;
    const pages = Math.max(1, Math.ceil(total / PAGE)), current = Math.min(Math.max(1, Math.trunc(Number(page)) || 1), pages);
    const rows = db.prepare(`SELECT ${LIGHT} FROM sticker_library WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...params, PAGE, (current - 1) * PAGE);
    return { total, page: current, pages, items: rows.map(row => publicRow(row, user)) };
  }

  function collections(chat, user) {
    const id = context.chatId(chat);
    return db.prepare(`SELECT owner_jid, collection, count(*) AS count FROM sticker_library WHERE ${VISIBLE} GROUP BY owner_jid, collection ORDER BY owner_jid='' DESC, count DESC, collection`)
      .all(id, String(user)).map(row => ({ scope: scopeOf(row), name: row.collection, count: row.count }));
  }

  function overview(chat, user) {
    const id = context.chatId(chat);
    const mine = usage(id, String(user)), group = usage(id, '');
    const favorites = db.prepare('SELECT count(*) AS n FROM sticker_favorites WHERE chat_jid=? AND user_jid=?').get(id, String(user)).n;
    return { pessoal: { ...mine, limit: LIMITS.pessoal }, grupo: { ...group, limit: LIMITS.grupo }, favorites, collections: collections(id, user) };
  }

  // Enviar conta como uso (ranking); só devolve o que a pessoa pode ver neste chat.
  function use(chat, user, stickerId) {
    return scoped(chat, id => {
      const row = requireVisible(id, user, stickerId, '*');
      db.prepare('UPDATE sticker_library SET uses=uses+1, last_used_at=? WHERE id=?').run(now(), row.id);
      return publicRow({ ...row, uses: row.uses + 1 }, user);
    });
  }

  function search(chat, user, term, { limit = 20 } = {}) {
    const id = context.chatId(chat), word = fold(term).replace(/^#/u, '').replace(/[%_]/gu, '');
    if (word.length < 2) throw error('FIGBIB_SEARCH', 'Busque com pelo menos 2 letras.');
    return db.prepare(`SELECT ${LIGHT} FROM sticker_library WHERE ${VISIBLE} AND (tags LIKE ? OR collection LIKE ?) ORDER BY uses DESC, id DESC LIMIT ?`)
      .all(id, String(user), `% ${word}%`, `%${word}%`, limit).map(row => publicRow(row, user));
  }

  // Pessoal: só o dono mexe. Grupo: quem guardou ou um administrador.
  function editable(row, user, admin) {
    if (row.owner_jid) return row.owner_jid === String(user);
    return admin || row.added_by === String(user);
  }
  function tag(chat, user, stickerId, values, { admin = false } = {}) {
    const labels = parseTags(values);
    return scoped(chat, id => {
      const row = requireVisible(id, user, stickerId);
      if (!editable(row, user, admin)) throw error('FIGBIB_PERMISSION', 'Só quem guardou esta figurinha (ou um administrador) muda as etiquetas.');
      db.prepare('UPDATE sticker_library SET tags=? WHERE id=?').run(tagText(labels), row.id);
      return publicRow({ ...row, tags: tagText(labels) }, user);
    });
  }
  function move(chat, user, stickerId, collection, { admin = false } = {}) {
    const name = collectionName(collection);
    return scoped(chat, id => {
      const row = requireVisible(id, user, stickerId);
      if (!editable(row, user, admin)) throw error('FIGBIB_PERMISSION', 'Só quem guardou esta figurinha (ou um administrador) muda a coleção.');
      db.prepare('UPDATE sticker_library SET collection=? WHERE id=?').run(name, row.id);
      return publicRow({ ...row, collection: name }, user);
    });
  }
  function remove(chat, user, stickerId, { admin = false } = {}) {
    return scoped(chat, id => {
      const row = requireVisible(id, user, stickerId);
      if (!editable(row, user, admin)) throw error('FIGBIB_PERMISSION', 'Só quem guardou esta figurinha (ou um administrador) pode removê-la.');
      db.prepare('DELETE FROM sticker_favorites WHERE chat_jid=? AND sticker_id=?').run(id, row.id);
      db.prepare('DELETE FROM sticker_library WHERE id=?').run(row.id);
      return publicRow(row, user);
    });
  }
  // A pessoa apaga tudo o que é seu neste chat (coleção pessoal e favoritos).
  function wipe(chat, user) {
    return scoped(chat, id => {
      const ids = db.prepare("SELECT id FROM sticker_library WHERE chat_jid=? AND owner_jid=?").all(id, String(user)).map(row => row.id);
      for (const stickerId of ids) db.prepare('DELETE FROM sticker_favorites WHERE chat_jid=? AND sticker_id=?').run(id, stickerId);
      const favorites = db.prepare('DELETE FROM sticker_favorites WHERE chat_jid=? AND user_jid=?').run(id, String(user)).changes;
      const removed = db.prepare('DELETE FROM sticker_library WHERE chat_jid=? AND owner_jid=?').run(id, String(user)).changes;
      return { removed, favorites };
    });
  }

  function favorite(chat, user, stickerId, on = true) {
    return scoped(chat, id => {
      const row = requireVisible(id, user, stickerId);
      if (on) db.prepare('INSERT OR IGNORE INTO sticker_favorites(chat_jid,user_jid,sticker_id,created_at) VALUES(?,?,?,?)').run(id, String(user), row.id, now());
      else db.prepare('DELETE FROM sticker_favorites WHERE chat_jid=? AND user_jid=? AND sticker_id=?').run(id, String(user), row.id);
      return publicRow(row, user);
    });
  }
  function favorites(chat, user, { limit = 30 } = {}) {
    const id = context.chatId(chat);
    return db.prepare(`SELECT ${LIGHT.split(',').map(column => 'l.' + column).join(',')} FROM sticker_favorites f JOIN sticker_library l ON l.id=f.sticker_id
      WHERE f.chat_jid=? AND f.user_jid=? AND l.chat_jid=? AND (l.owner_jid='' OR l.owner_jid=?) ORDER BY f.created_at DESC LIMIT ?`)
      .all(id, String(user), id, String(user), limit).map(row => publicRow(row, user));
  }

  function ranking(chat, { limit = 10 } = {}) {
    const id = context.chatId(chat);
    return db.prepare(`SELECT ${LIGHT} FROM sticker_library WHERE chat_jid=? AND owner_jid='' AND uses>0 ORDER BY uses DESC, last_used_at DESC LIMIT ?`)
      .all(id, limit).map(row => publicRow(row, null));
  }

  // Pacote: as figurinhas de uma coleção, com os dados, para reenviar em sequência.
  function pack(chat, user, collection, { scope, limit = PACK_SIZE } = {}) {
    const name = collectionName(collection);
    return scoped(chat, id => {
      const scopes = scope ? [scope] : ['pessoal', 'grupo'];
      for (const which of scopes) {
        const rows = db.prepare('SELECT * FROM sticker_library WHERE chat_jid=? AND owner_jid=? AND collection=? ORDER BY uses DESC, id LIMIT ?').all(id, ownerOf(which, user), name, limit);
        if (!rows.length) continue;
        const stamp = now();
        for (const row of rows) db.prepare('UPDATE sticker_library SET uses=uses+1, last_used_at=? WHERE id=?').run(stamp, row.id);
        return { scope: which, collection: name, items: rows.map(row => publicRow(row, user)) };
      }
      throw error('FIGBIB_MISSING', `A coleção ${name} está vazia ou não existe neste chat.`);
    });
  }

  function random(chat, user, { scope } = {}) {
    const id = context.chatId(chat);
    const where = scope ? 'chat_jid=? AND owner_jid=?' : VISIBLE, params = scope ? [id, ownerOf(scope, user)] : [id, String(user)];
    const total = db.prepare(`SELECT count(*) AS n FROM sticker_library WHERE ${where}`).get(...params).n;
    if (!total) throw error('FIGBIB_EMPTY', 'Ainda não há figurinhas guardadas aqui.');
    const row = db.prepare(`SELECT id FROM sticker_library WHERE ${where} ORDER BY id LIMIT 1 OFFSET ?`).get(...params, crypto.randomInt(total));
    return use(id, user, row.id);
  }

  return { save, has, list, collections, overview, use, search, tag, move, remove, wipe, favorite, favorites, ranking, pack, random };
}

module.exports = { createLibrary, collectionName, parseTags, hashOf, LIMITS, MAX_STICKER_BYTES, PAGE, PACK_SIZE, DEFAULT_COLLECTION };
