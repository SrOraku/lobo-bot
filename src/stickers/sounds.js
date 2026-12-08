'use strict';

// Sound library of a chat and the stickers bound to each sound.
// A sticker is identified by the SHA-256 of its file, so the same sticker sent
// by anyone (or forwarded) triggers the same sound.
const context = require('../isolation/context');

const MAX_SOUNDS = 25;
const MAX_BINDINGS = 100;
const MAX_BYTES = 400_000;
const MAX_SECONDS = 25;

function error(code, message, extra = {}) { return Object.assign(new Error(message), { code, ...extra }); }
function rawDatabase(db) { return db?.[Symbol.for('lobo.rawDatabase')] || db; }

function soundName(value) {
  const name = String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/[\s_]+/gu, '-');
  if (!/^[a-z0-9][a-z0-9-]{1,23}$/u.test(name)) throw error('FIGSOM_NAME', 'Use um nome de 2 a 24 letras, números ou hífens, como bom-dia.');
  return name;
}
function stickerHash(value) {
  const hash = Buffer.isBuffer(value) || value instanceof Uint8Array ? Buffer.from(value).toString('hex') : String(value ?? '').toLowerCase();
  if (!/^[0-9a-f]{64}$/u.test(hash)) throw error('FIGSOM_HASH', 'Não consegui identificar esta figurinha. Responda a uma figurinha enviada no chat.');
  return hash;
}

function createSounds(api, { now = Date.now } = {}) {
  const db = rawDatabase(api.db);
  const scoped = (chat, run) => { const id = context.chatId(chat); return db.transaction(() => run(id))(); };
  const find = (chat, name) => db.prepare('SELECT * FROM figsom_sounds WHERE chat_jid=? AND name=?').get(chat, name);

  function add(chat, user, name, audio, seconds) {
    return scoped(chat, id => {
      const label = soundName(name);
      if (!Buffer.isBuffer(audio) || !audio.length) throw error('FIGSOM_AUDIO', 'Áudio inválido.');
      if (audio.length > MAX_BYTES) throw error('FIGSOM_SIZE', 'Este áudio ficou pesado demais; use um trecho mais curto.');
      if (!(seconds > 0) || seconds > MAX_SECONDS) throw error('FIGSOM_SECONDS', `O som pode ter no máximo ${MAX_SECONDS} segundos.`);
      if (find(id, label)) throw error('FIGSOM_EXISTS', `Já existe um som chamado ${label}. Remova-o antes de criar outro.`);
      if (db.prepare('SELECT count(*) AS n FROM figsom_sounds WHERE chat_jid=?').get(id).n >= MAX_SOUNDS) throw error('FIGSOM_FULL', `Este chat já tem ${MAX_SOUNDS} sons. Remova um para criar outro.`);
      db.prepare('INSERT INTO figsom_sounds(chat_jid,name,audio,seconds,bytes,created_by,created_at) VALUES(?,?,?,?,?,?,?)').run(id, label, audio, seconds, audio.length, String(user), now());
      return { name: label, seconds, bytes: audio.length };
    });
  }

  function bind(chat, user, name, hash) {
    return scoped(chat, id => {
      const label = soundName(name), key = stickerHash(hash);
      if (!find(id, label)) throw error('FIGSOM_MISSING', `Não existe um som chamado ${label}. Veja a lista com figsom lista.`);
      const current = db.prepare('SELECT name FROM figsom_bindings WHERE chat_jid=? AND sticker_hash=?').get(id, key);
      if (!current && db.prepare('SELECT count(*) AS n FROM figsom_bindings WHERE chat_jid=?').get(id).n >= MAX_BINDINGS) throw error('FIGSOM_FULL', `Este chat já tem ${MAX_BINDINGS} figurinhas vinculadas.`);
      db.prepare(`INSERT INTO figsom_bindings(chat_jid,sticker_hash,name,created_by,created_at) VALUES(?,?,?,?,?)
        ON CONFLICT(chat_jid,sticker_hash) DO UPDATE SET name=excluded.name,created_by=excluded.created_by,created_at=excluded.created_at`).run(id, key, label, String(user), now());
      return { name: label, previous: current?.name ?? null };
    });
  }

  function unbind(chat, hash) {
    return scoped(chat, id => {
      const key = stickerHash(hash), current = db.prepare('SELECT name FROM figsom_bindings WHERE chat_jid=? AND sticker_hash=?').get(id, key);
      if (!current) throw error('FIGSOM_UNBOUND', 'Esta figurinha não está vinculada a nenhum som.');
      db.prepare('DELETE FROM figsom_bindings WHERE chat_jid=? AND sticker_hash=?').run(id, key);
      return { name: current.name };
    });
  }

  function remove(chat, name) {
    return scoped(chat, id => {
      const label = soundName(name);
      if (!find(id, label)) throw error('FIGSOM_MISSING', `Não existe um som chamado ${label}.`);
      const stickers = db.prepare('DELETE FROM figsom_bindings WHERE chat_jid=? AND name=?').run(id, label).changes;
      db.prepare('DELETE FROM figsom_sounds WHERE chat_jid=? AND name=?').run(id, label);
      return { name: label, stickers };
    });
  }

  function list(chat) {
    const id = context.chatId(chat);
    return db.prepare(`SELECT s.name,s.seconds,s.bytes,s.plays,s.created_by AS createdBy,
      (SELECT count(*) FROM figsom_bindings b WHERE b.chat_jid=s.chat_jid AND b.name=s.name) AS stickers
      FROM figsom_sounds s WHERE s.chat_jid=? ORDER BY s.plays DESC,s.name`).all(id);
  }

  function get(chat, name) {
    const id = context.chatId(chat), row = find(id, soundName(name));
    if (!row) throw error('FIGSOM_MISSING', `Não existe um som chamado ${soundName(name)}.`);
    return { name: row.name, audio: Buffer.from(row.audio), seconds: row.seconds };
  }

  // Looks the sticker up and counts the play in one step; null when it is unbound.
  function play(chat, hash) {
    return scoped(chat, id => {
      const key = stickerHash(hash);
      const row = db.prepare('SELECT s.name,s.audio,s.seconds FROM figsom_bindings b JOIN figsom_sounds s ON s.chat_jid=b.chat_jid AND s.name=b.name WHERE b.chat_jid=? AND b.sticker_hash=?').get(id, key);
      if (!row) return null;
      db.prepare('UPDATE figsom_sounds SET plays=plays+1 WHERE chat_jid=? AND name=?').run(id, row.name);
      return { name: row.name, audio: Buffer.from(row.audio), seconds: row.seconds };
    });
  }

  return { add, bind, unbind, remove, list, get, play };
}

module.exports = { createSounds, soundName, stickerHash, MAX_SOUNDS, MAX_BINDINGS, MAX_BYTES, MAX_SECONDS };
