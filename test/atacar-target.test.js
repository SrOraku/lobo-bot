'use strict';

// !atacar aceita o oponente marcado (@), respondendo a uma mensagem dele ou pelo número digitado.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const GROUP = '120363000000000051@g.us';
const ME = '5511999912345@s.whatsapp.net', FOE = '5511888812345@s.whatsapp.net', OTHER = '5511777712345@s.whatsapp.net';
const BOT = '5543000000000@s.whatsapp.net', LID = '123456789012345@lid', STRANGER = '5511666612345';

function loadWolf(known) {
  const filename = path.join(__dirname, '..', 'src/commands/wolf.js');
  const loaded = new Module(filename, module), native = Module.createRequire(filename);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  const mocks = {
    '../utils/database': { getUser: jid => known.includes(jid) ? { jid } : undefined, db: { prepare: () => ({ get: () => undefined }) } },
    '../isolation/context': { current: () => GROUP },
  };
  loaded.require = name => Object.hasOwn(mocks, name) ? mocks[name] : native(name);
  loaded._compile(fs.readFileSync(filename, 'utf8'), filename);
  return loaded.exports;
}

const sock = { user: { id: '5543000000000:9@s.whatsapp.net' } };
function ctx(args = [], { mention, reply, wrapper = 'extendedTextMessage' } = {}) {
  const info = {};
  if (mention) info.mentionedJid = [].concat(mention);
  if (reply) { info.quotedMessage = { conversation: 'oi' }; info.participant = reply; }
  const message = wrapper === 'image' ? { imageMessage: { caption: '!atacar', contextInfo: info } } : { extendedTextMessage: { text: '!atacar', contextInfo: info } };
  return { jid: GROUP, sender: ME, args, msg: { key: { id: 'x' }, message } };
}

test('!atacar @pessoa continua funcionando com a marcação do WhatsApp', () => {
  const { resolveOpponent } = loadWolf([]);
  assert.equal(resolveOpponent(sock, ctx(['@5511888812345'], { mention: [FOE] })), FOE);
  assert.equal(resolveOpponent(sock, ctx([], { mention: [LID] })), LID, 'identificação por LID, não só telefone');
});

test('a marcação vale em qualquer tipo de mensagem e ignora o bot e o próprio atacante', () => {
  const { resolveOpponent } = loadWolf([]);
  assert.equal(resolveOpponent(sock, ctx([], { mention: [FOE], wrapper: 'image' })), FOE);
  assert.equal(resolveOpponent(sock, ctx([], { mention: ['5543000000000:9@s.whatsapp.net', FOE] })), FOE);
  assert.equal(resolveOpponent(sock, ctx([], { mention: [ME, OTHER] })), OTHER);
  assert.equal(resolveOpponent(sock, ctx([], { mention: [BOT] })), null, 'o bot não é um oponente');
});

test('!atacar respondendo à mensagem de alguém escolhe essa pessoa', () => {
  const { resolveOpponent } = loadWolf([]);
  assert.equal(resolveOpponent(sock, ctx([], { reply: FOE })), FOE);
  assert.equal(resolveOpponent(sock, ctx([], { reply: FOE, mention: [OTHER] })), OTHER, 'a marcação explícita tem prioridade');
  assert.equal(resolveOpponent(sock, ctx([], { reply: BOT })), null);
});

test('!atacar com o número digitado só aceita quem já é conhecido', () => {
  const { resolveOpponent } = loadWolf([FOE]);
  assert.equal(resolveOpponent(sock, ctx(['5511888812345'])), FOE);
  assert.equal(resolveOpponent(sock, ctx(['@+5511888812345'])), FOE);
  assert.equal(resolveOpponent(sock, ctx([STRANGER])), null, 'número desconhecido não cria adversário fantasma');
  assert.equal(resolveOpponent(sock, ctx(['oi', '123'])), null);
  assert.equal(resolveOpponent(sock, ctx([])), null);
});
