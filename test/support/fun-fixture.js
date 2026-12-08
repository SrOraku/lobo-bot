'use strict';

// Shared setup for the entertainment tests: an in-memory migrated database, a fake
// WhatsApp socket and a helper that runs a command exactly like the dispatcher would.
const Database = require('better-sqlite3');
const { runMigrations } = require('../../src/config/migrations');
const { createScopedDatabase } = require('../../src/isolation/sqlite');
const { createFun } = require('../../src/fun/core/runtime');
const catalog = require('../../src/fun/catalog');

const CHAT = '120363000000000041@g.us', OTHER_CHAT = '120363000000000042@g.us';
const USERS = Object.freeze({
  ana: '5511999912345@s.whatsapp.net', bia: '5511888812345@s.whatsapp.net', caio: '5511777712345@s.whatsapp.net',
  duda: '123456789012345@lid', bot: '5543000000000:7@s.whatsapp.net',
});
const START = Date.parse('2026-12-07T15:00:00Z');

function createFixture(t, options = {}) {
  const raw = new Database(':memory:');
  runMigrations(raw);
  t.after(() => raw.close());
  const api = { db: createScopedDatabase(raw) };
  let time = options.start ?? START, counter = 0;
  const off = new Set(options.off || []);
  const manager = { isEnabled: (jid, feature) => !off.has(feature) };
  const fun = createFun({ api, now: () => time, manager: () => manager, random: options.random, media: options.media });
  // Medalhas e fichas pós-comando mandam uma mensagem extra; só os testes de coleções as ligam (`rewards: true`).
  if (!options.rewards) { fun.cards.sync = () => []; fun.cards.participation = () => {}; }
  // Eventos automáticos (desafio do dia, missão, temporada) e seus anúncios só entram nos testes que pedem `events: true`.
  if (!options.events) { fun.events.touch = () => {}; fun.events.drain = () => null; }
  const sent = [];
  const sock = {
    user: { id: USERS.bot },
    groupMetadata: async () => ({ participants: [USERS.ana, USERS.bia, USERS.caio, USERS.duda, '5543000000000@s.whatsapp.net'].map(id => ({ id })) }),
    sendMessage: async (jid, payload, opts) => { sent.push({ jid, payload, options: opts }); return { key: { id: 'sent-' + sent.length } }; },
  };
  const find = name => catalog.definitions().find(def => def.name === name) || catalog.menuDefinitions().find(def => def.name === name);

  // run('beijo', 'ana', [], { mention: 'bia' }) → resolves after the command answered.
  async function run(name, who, args = [], extra = {}) {
    const def = find(name);
    if (!def) throw Error('Comando desconhecido no teste: ' + name);
    const info = {};
    if (extra.mention) info.mentionedJid = [].concat(extra.mention).map(key => USERS[key] || key);
    if (extra.reply) { info.quotedMessage = extra.quoted || { conversation: 'mensagem respondida' }; info.participant = USERS[extra.reply] || extra.reply; }
    const ctx = {
      jid: extra.chat || CHAT, sender: USERS[who] || who, isGroup: extra.isGroup ?? true, senderLevel: extra.level ?? 0, args, pushName: who, groupName: 'Lobos de Teste',
      msg: { key: { id: 'msg-' + ++counter }, message: { extendedTextMessage: { text: '!' + name + ' ' + args.join(' '), contextInfo: info } } },
    };
    const before = sent.length;
    await fun.wrap(def)(sock, ctx);
    return sent.slice(before);
  }
  const textOf = list => list.map(item => item.payload.text ?? item.payload.caption ?? JSON.stringify(item.payload)).join('\n');
  return { raw, api, fun, sock, sent, run, find, textOf, advance: ms => { time += ms; }, now: () => time, USERS, CHAT, OTHER_CHAT };
}

module.exports = { createFixture, CHAT, OTHER_CHAT, USERS, START };
