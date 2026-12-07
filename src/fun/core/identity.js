'use strict';

// Who is the actor and who is the target. Never depends on a phone number alone:
// mentions and replies carry the JID/LID WhatsApp actually uses in the group.
const { inspect } = require('../../activations/message-rules');
const { canonicalPlayer } = require('../../services/player-identity');
const { fail } = require('./errors');
const { secure, pick } = require('./random');

const JID = /^(\d{5,20})(?::\d+)?@(s\.whatsapp\.net|lid)$/;
const SELF_WORDS = new Set(['eu', 'me', 'mim', 'euproprio', 'self']);
const RANDOM_WORDS = new Set(['aleatorio', 'random', 'sorteio', 'sorteado', 'alguem', 'qualquer']);
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function cleanJid(value) {
  const match = JID.exec(String(value || ''));
  return match ? `${match[1]}@${match[2]}` : null;
}
const handle = jid => '@' + String(jid).split('@')[0];

function contextOf(msg) {
  const message = inspect(msg?.message).message || {};
  for (const value of Object.values(message)) if (value && typeof value === 'object' && value.contextInfo) return value.contextInfo;
  return {};
}
const mentionsOf = msg => (contextOf(msg).mentionedJid || []).map(cleanJid).filter(Boolean);
function replyOf(msg) {
  const info = contextOf(msg);
  return info.quotedMessage ? cleanJid(info.participant) : null;
}
const botJids = sock => [sock?.user?.id, sock?.user?.lid].map(cleanJid).filter(Boolean);

function createIdentity({ store, db, random = secure }) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const keyOf = (chat, jid) => canonicalPlayer(raw, chat, jid) || jid;
  const person = (chat, jid) => ({ jid, key: keyOf(chat, jid) });

  function actor(ctx) {
    const jid = cleanJid(ctx.sender);
    if (!jid) fail('FUN_IDENTITY', 'Não consegui identificar você agora. Tente de novo em instantes.');
    return person(ctx.jid, jid);
  }

  // mention > reply > number of a known member > "me" > "random" > (optional) yourself.
  function target(sock, ctx, { allowSelf = true, selfDefault = false, allowRandom = true, allowBot = false, allowBlocked = false } = {}) {
    const me = actor(ctx), chat = ctx.jid;
    const words = (ctx.args || []).map(fold);
    let found = null, source = null;
    const bots = botJids(sock);
    const mention = mentionsOf(ctx.msg).find(jid => !bots.includes(jid)) || mentionsOf(ctx.msg)[0];
    if (mention) { found = person(chat, mention); source = 'mention'; }
    else if (replyOf(ctx.msg)) { found = person(chat, replyOf(ctx.msg)); source = 'reply'; }
    else {
      const digits = words.find(word => /^\+?\d{10,15}$/.test(word));
      if (digits) {
        const known = person(chat, digits.replace('+', '') + '@s.whatsapp.net');
        if (store.member(chat, known.key)) { found = known; source = 'number'; }
      }
      if (!found && words.some(word => SELF_WORDS.has(word))) { found = me; source = 'self'; }
      if (!found && allowRandom && words.some(word => RANDOM_WORDS.has(word))) {
        const pool = store.participants(chat).filter(item => item.key !== me.key);
        if (!pool.length) fail('FUN_NO_PARTICIPANTS', 'Ninguém além de você entrou na brincadeira ainda. Peça para usarem !permitirinteracoes.');
        const chosen = pick(pool, random);
        found = { jid: chosen.jid, key: chosen.key };
        source = 'random';
      }
      if (!found && selfDefault) { found = me; source = 'self'; }
    }
    if (!found) fail('FUN_TARGET_MISSING', 'Marque alguém, responda a uma mensagem ou use "eu" ou "aleatorio".');
    const self = found.key === me.key;
    const isBot = bots.includes(found.jid);
    if (isBot && !allowBot) fail('FUN_TARGET_BOT', 'Eu sou só um lobo digital. Escolha um membro do grupo!');
    if (self && !allowSelf) fail('FUN_TARGET_SELF', 'Escolha outra pessoa para essa brincadeira.');
    if (!self && !allowBlocked && store.isBlocked(chat, found.key)) fail('FUN_TARGET_BLOCKED', 'Este participante preferiu não receber brincadeiras.');
    store.remember(chat, found.key, found.jid);
    return { ...found, source, self, bot: isBot };
  }

  return { actor, target, keyOf, person };
}

module.exports = { createIdentity, cleanJid, handle, contextOf, mentionsOf, replyOf, botJids, fold, SELF_WORDS, RANDOM_WORDS };
