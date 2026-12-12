'use strict';
function createWarningStore(db) {
  const add = db.transaction((group, user, actor, reason, event) => {
    const inserted = db.prepare('INSERT OR IGNORE INTO group_warning_events(group_jid,user_jid,actor,reason,event_id) VALUES (?,?,?,?,?)')
      .run(group, user, actor, reason, event);
    if (inserted.changes) db.prepare(`INSERT INTO group_warnings(group_jid,user_jid,total) VALUES (?,?,1)
      ON CONFLICT(group_jid,user_jid) DO UPDATE SET total=total+1`).run(group, user);
    return { count: get(group, user), duplicate: !inserted.changes };
  });
  function get(group, user) {
    return db.prepare('SELECT total FROM group_warnings WHERE group_jid=? AND user_jid=?').get(group, user)?.total || 0;
  }
  return {
    add, get,
    // Retira uma advertência (unwarn). O id da mensagem evita retirar duas vezes pelo mesmo comando.
    remove: db.transaction((group, user, actor, event) => {
      const before = get(group, user);
      if (!before) return { count: 0, changed: false, duplicate: false };
      const inserted = db.prepare('INSERT OR IGNORE INTO group_warning_events(group_jid,user_jid,actor,reason,event_id) VALUES (?,?,?,?,?)')
        .run(group, user, actor, 'UNWARN', 'unwarn:' + (event || require('node:crypto').randomUUID()));
      if (!inserted.changes) return { count: before, changed: false, duplicate: true };
      if (before <= 1) db.prepare('DELETE FROM group_warnings WHERE group_jid=? AND user_jid=?').run(group, user);
      else db.prepare('UPDATE group_warnings SET total=total-1 WHERE group_jid=? AND user_jid=?').run(group, user);
      return { count: get(group, user), changed: true, duplicate: false };
    }),
    reset: db.transaction((group, user, actor) => {
      db.prepare('INSERT INTO group_warning_events(group_jid,user_jid,actor,reason,event_id) VALUES (?,?,?,?,?)')
        .run(group, user, actor, 'RESET', 'reset:' + require('node:crypto').randomUUID());
      db.prepare('DELETE FROM group_warnings WHERE group_jid=? AND user_jid=?').run(group, user);
    }),
  };
}
function getWarningStore() { return createWarningStore(require('../utils/database').db); }
module.exports = { createWarningStore, getWarningStore };
