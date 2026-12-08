'use strict';

// Wires the entertainment services together and wraps every command with the
// guard, identity and uniform error handling. Domains describe commands as data
// (`definitions`); this module is the only place that talks to WhatsApp.
const { card } = require('../../ui/text');
const { frameNotice } = require('../../menus/render');
const { createFunStore } = require('./store');
const { createCards } = require('./cards');
const { createEvents } = require('../events/service');
const { createIdentity, handle } = require('./identity');
const { createGuard } = require('./guard');
const { secure } = require('./random');
const { isFun } = require('./errors');

const MAX_MENTIONS = 12;
const unique = list => [...new Set(list.filter(Boolean))];

function createFun({
  api = require('../../utils/database'), now = Date.now, random = secure,
  prefix = () => require('../../config').get('PREFIX'),
  manager, media, logger = () => require('../../utils/helpers').logger,
} = {}) {
  const store = createFunStore(api, { now });
  const identity = createIdentity({ store, db: api.db, random });
  const guard = createGuard({ store, manager, now, prefix });
  const raw = api.db?.[Symbol.for('lobo.rawDatabase')] || api.db;
  const cards = createCards({ raw, store, now, random });
  const events = createEvents({ raw, store, cards, now });
  const fun = { api, raw, store, identity, guard, now, random, prefix, media: null, handle, cards, events, services: {} };
  fun.media = typeof media === 'function' ? media({ store, api }) : media || null;
  // Consulta sem efeito colateral (não gasta o "aviso uma vez" do guard): a categoria e a chave geral estão ligadas?
  fun.enabled = (chat, feature) => {
    try { const active = manager ? manager() : require('../../activations/manager').manager; return active.isEnabled(chat, 'brincadeiras') && active.isEnabled(chat, feature); } catch { return true; }
  };

  // One reply: text with real mentions, optionally with a themed media attached.
  fun.say = async (sock, ctx, { title, sections = [], tip, mentions = [], pool, kinds, animeKind, prefer, quote = true }) => {
    const text = card(title, sections, tip ? { tip } : undefined);
    const jids = unique(mentions).slice(0, MAX_MENTIONS);
    const options = quote ? { quoted: ctx.msg } : undefined;
    if (pool && fun.media) {
      try { if (await fun.media.send(sock, ctx, { pool, text, mentions: jids, options, kinds, animeKind, prefer })) return true; } catch { /* the text answer below is always the fallback */ }
    }
    await sock.sendMessage(ctx.jid, jids.length ? { text, mentions: jids } : { text }, options);
    return true;
  };
  fun.notice = (sock, ctx, title, lines) => sock.sendMessage(ctx.jid, { text: frameNotice(title, lines) }, { quoted: ctx.msg });

  // After a successful command: count the participation (it earns cards) and announce new medals once.
  async function afterRun(sock, ctx, me, def) {
    if (!ctx.isGroup || def.group === 'menus') return;
    try {
      cards.participation(ctx.jid, me.key);
      const fresh = cards.sync(ctx.jid, me.key);
      if (fresh.length) {
        await fun.say(sock, ctx, { title: '🏅 NOVA CONQUISTA', sections: [`${handle(me.jid)} ganhou:`, ...fresh.map(item => `${item.emoji} *${item.name}* — título "${item.title}"\n_${item.about}_`)], mentions: [me.jid], quote: false });
      }
    } catch { /* rewards never block the command that was just answered */ }
    // Eventos da alcateia: mantém o calendário em dia e anuncia (uma mensagem só) o que aconteceu durante o comando.
    try { await require('../domains/events').afterRun(fun, sock, ctx); } catch { /* announcements never block the command either */ }
  }

  fun.wrap = def => async (sock, ctx) => {
    try {
      const me = identity.actor(ctx);
      if (ctx.isGroup) store.remember(ctx.jid, me.key, me.jid);
      guard.enter(ctx, def, me);
      const result = await def.run(fun, sock, ctx, me);
      await afterRun(sock, ctx, me, def);
      return result;
    } catch (error) {
      if (error?.silent) return undefined;
      if (isFun(error)) return fun.notice(sock, ctx, error.code === 'FUN_DISABLED' ? '🔕 DESLIGADO' : error.code === 'FUN_COOLDOWN' ? '⏳ CALMA, LOBO(A)' : '🐺 BRINCADEIRA', [error.message]).catch(() => {});
      try { logger().error({ component: 'fun', command: def.name, code: error?.code || 'FUN_FAILED' }, 'Falha em um comando de entretenimento.'); } catch { /* logging is best effort */ }
      return fun.notice(sock, ctx, '🐺 BRINCADEIRA', ['Não consegui concluir agora. Nada foi alterado; tente de novo em instantes.']).catch(() => {});
    }
  };
  return fun;
}

module.exports = { createFun, MAX_MENTIONS };
