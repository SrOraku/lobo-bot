'use strict';

// Rules that keep the entertainment commands friendly: category switches per
// group, a configurable cooldown per person, a burst limit per group and a
// limit of interactions aimed at the same person. Messages about limits are
// shown once and then stay silent, so the guard itself never becomes spam.
const { fail } = require('./errors');

const MASTER = 'brincadeiras';
const BURST_LIMIT = 40, BURST_WINDOW = 60_000, BURST_PAUSE = 30_000;
const TARGET_LIMIT = 4, TARGET_WINDOW = 60_000;
const NOTICE_EVERY = 60_000;
const TABLE_LIMIT = 5000;

const LABELS = Object.freeze({
  brincadeiras: 'As brincadeiras', interacoes: 'As interações', medidores: 'Os medidores', rankings: 'Os rankings', previsoes: 'As previsões',
  minijogos: 'Os minijogos', multiplayer: 'A arena multiplayer', coletivas: 'As brincadeiras coletivas', multimidia: 'O entretenimento multimídia',
  colecoes: 'As coleções de cartas', eventosalcateia: 'Os eventos da alcateia',
});

function createGuard({ store, manager = () => require('../../activations/manager').manager, now = Date.now, prefix = () => require('../../config').get('PREFIX') }) {
  const lastUse = new Map(), burst = new Map(), aimed = new Map(), noticed = new Map(), paused = new Map();

  function sweep(table, at, windowMs) {
    if (table.size < TABLE_LIMIT) return;
    for (const [key, value] of table) {
      const newest = Array.isArray(value) ? value.at(-1) : value;
      if (!(at - (newest ?? 0) < windowMs)) table.delete(key);
    }
    if (table.size >= TABLE_LIMIT) table.clear();
  }
  // true the first time within NOTICE_EVERY: that is when a warning may be shown.
  function firstNotice(key, at) {
    if ((noticed.get(key) ?? 0) > at) return false;
    noticed.set(key, at + NOTICE_EVERY);
    sweep(noticed, at, NOTICE_EVERY);
    return true;
  }
  const silent = (code, message) => fail(code, message, { silent: true });

  function features(ctx, def) {
    if (!ctx.isGroup) return;
    const active = manager();
    for (const feature of [MASTER, def.feature]) {
      if (!feature || active.isEnabled(ctx.jid, feature)) continue;
      const text = `${LABELS[feature] || 'Esta categoria'} estão desativadas neste grupo. Um admin liga com ${prefix()}${feature} on.`;
      if (firstNotice(`off:${ctx.jid}:${feature}`, now())) fail('FUN_DISABLED', text);
      silent('FUN_DISABLED', text);
    }
  }

  // Throws a FunError when the command must not run; marks the cooldown otherwise.
  function enter(ctx, def, me) {
    const at = now();
    features(ctx, def);
    if (ctx.isGroup && store.member(ctx.jid, me.key)?.adminBlocked) {
      const text = 'Um administrador pausou as brincadeiras para você neste grupo.';
      if (firstNotice(`blocked:${ctx.jid}:${me.key}`, at)) fail('FUN_ADMIN_BLOCKED', text);
      silent('FUN_ADMIN_BLOCKED', text);
    }
    if (def.cooldown === 0 || !ctx.isGroup) return;
    const chat = ctx.jid;
    if ((paused.get(chat) ?? 0) > at) silent('FUN_BURST', 'Muitos comandos ao mesmo tempo.');
    const recent = (burst.get(chat) || []).filter(time => at - time < BURST_WINDOW);
    if (recent.length >= BURST_LIMIT) {
      paused.set(chat, at + BURST_PAUSE);
      if (firstNotice(`burst:${chat}`, at)) fail('FUN_BURST', 'A matilha está agitada demais! Respirem um instante e continuem logo depois.');
      silent('FUN_BURST', 'Muitos comandos ao mesmo tempo.');
    }
    const wait = store.cooldown(chat) * 1000, key = `${chat}:${me.key}`, ready = (lastUse.get(key) ?? 0) + wait;
    if (ready > at) {
      const seconds = Math.ceil((ready - at) / 1000), text = `Aguarde ${seconds}s para a próxima brincadeira.`;
      if (firstNotice(`cool:${key}`, at)) fail('FUN_COOLDOWN', text, { remaining: seconds });
      silent('FUN_COOLDOWN', text);
    }
    lastUse.set(key, at);
    burst.set(chat, [...recent, at]);
    sweep(lastUse, at, 300_000);
    sweep(burst, at, BURST_WINDOW);
  }

  // Called when somebody is the target of an interaction.
  function aim(chat, targetKey) {
    const at = now(), key = `${chat}:${targetKey}`;
    const recent = (aimed.get(key) || []).filter(time => at - time < TARGET_WINDOW);
    if (recent.length >= TARGET_LIMIT) {
      const text = 'Este participante já recebeu muitas brincadeiras agora. Deixe a poeira baixar um pouco!';
      if (firstNotice(`aim:${key}`, at)) fail('FUN_TARGET_FLOOD', text);
      silent('FUN_TARGET_FLOOD', text);
    }
    aimed.set(key, [...recent, at]);
    sweep(aimed, at, TARGET_WINDOW);
  }

  return { enter, aim, features };
}

module.exports = { createGuard, MASTER, LABELS, BURST_LIMIT, TARGET_LIMIT };
