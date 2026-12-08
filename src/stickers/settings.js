'use strict';

// Per-group sticker signature templates. Groups that never configured one keep
// the installation defaults (STICKER_PACK / STICKER_AUTHOR).
const context = require('../isolation/context');
const { validateTemplate } = require('./signature');

function rawDatabase(db) { return db?.[Symbol.for('lobo.rawDatabase')] || db; }

function createStickerSettings(api, { now = Date.now } = {}) {
  const db = rawDatabase(api.db);
  function get(chat) {
    const row = db.prepare('SELECT pack,author,updated_by,updated_at FROM sticker_settings WHERE chat_jid=?').get(context.chatId(chat));
    return row ? { pack: row.pack, author: row.author, updatedBy: row.updated_by, updatedAt: row.updated_at } : null;
  }
  function set(chat, { pack, author }, actor) {
    const id = context.chatId(chat);
    const values = { pack: pack === undefined ? undefined : validateTemplate(pack), author: author === undefined ? undefined : validateTemplate(author) };
    if (values.pack === undefined && values.author === undefined) throw Object.assign(Error('Nada para alterar.'), { code: 'STICKER_TEMPLATE' });
    db.prepare(`INSERT INTO sticker_settings(chat_jid,pack,author,updated_by,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(chat_jid) DO UPDATE SET pack=COALESCE(?,pack),author=COALESCE(?,author),updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
      .run(id, values.pack ?? null, values.author ?? null, String(actor || 'admin'), now(), values.pack ?? null, values.author ?? null);
    return get(id);
  }
  function reset(chat) {
    return db.prepare('DELETE FROM sticker_settings WHERE chat_jid=?').run(context.chatId(chat)).changes > 0;
  }
  return { get, set, reset };
}

// Safe lookup for places that must never fail because of an optional setting.
function settingsFor(chat, api = require('../utils/database')) {
  try { return createStickerSettings(api).get(chat); } catch { return null; }
}

module.exports = { createStickerSettings, settingsFor };
