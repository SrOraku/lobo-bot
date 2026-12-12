'use strict';
// Lobo Vivo: personalidade do bot. Banco em memória, relógio e sorteio controlados, WhatsApp simulado.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const migration = require('../src/config/migrations/033-lobo-vivo');
const { createStore, createLoboVivo, createCommands, LIMITS } = require('../src/persona/lobo-vivo');
const { SHARED, CONTEXT, MODES, SUGGESTIONS } = require('../src/persona/falas');

const CHAT = '120363000000000901@g.us', OTHER = '120363000000000902@g.us';
const ANA = '5511900000001@s.whatsapp.net', BETO = '5511900000002@s.whatsapp.net';
const BOT = '5543000000000:9@s.whatsapp.net', BOT_LID = '99887766554433:9@lid';
const MIN = 60_000;
const FORBIDDEN = /\b(nazist|hitler|terror|estupr|racis|negro\b|judeu|macumb|deficiente|retardad|burr[oa]\b|idiota|imbecil|gord[oa]\b|feios?\b)/i;

function fixture({ enabled = true, random = () => 0, commands = [] } = {}) {
  const db = new Database(':memory:');
  db.exec(migration.up);
  db.exec("CREATE TABLE fun_members(chat_jid TEXT, member_key TEXT, status TEXT, admin_blocked INTEGER DEFAULT 0)");
  db.exec('CREATE TABLE universal_wallet_aliases(chat_jid TEXT, user_jid TEXT, wallet_jid TEXT)');
  const clock = { at: Date.parse('2026-12-12T13:00:00Z') }; // 10h em Brasília
  const now = () => clock.at;
  const store = createStore(db, { now });
  const on = new Set(enabled ? [CHAT, OTHER] : []);
  let roll = random;
  const lobo = createLoboVivo({ store, enabled: jid => on.has(jid), now, random: () => roll(), commandExists: name => ['forca', 'quiz', 'menu'].includes(name), commands: () => commands });
  lobo.store = store;
  const sent = [];
  const sock = { user: { id: BOT, lid: BOT_LID }, sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return { key: { id: 'B' + sent.length, fromMe: true, remoteJid: jid } }; } };
  let n = 0;
  const msg = (text, extra = {}) => ({ key: { id: 'M' + ++n, remoteJid: CHAT, participant: ANA }, message: { extendedTextMessage: { text, contextInfo: extra } } });
  const say = (text, { sender = ANA, chat = CHAT, extra = {}, msgType = 'extendedTextMessage', pushName = 'Ana' } = {}) =>
    lobo.handle(sock, msg(text, extra), { jid: chat, sender, pushName, body: text, msgType, groupName: 'Alcateia' });
  return { db, store, lobo, sock, sent, say, clock, on, setRandom: fn => { roll = fn; }, last: () => sent[sent.length - 1]?.content.text || '' };
}

test('migração cria só tabelas novas; padrão é Equilibrado, intensidade 3 e tudo ligado', () => {
  const f = fixture();
  const s = f.store.get(CHAT);
  assert.deepEqual({ mode: s.mode, intensity: s.intensity, respond: s.respond, react: s.react, spontaneous: s.spontaneous, zoeira: s.zoeira }, { mode: 'equilibrado', intensity: 3, respond: true, react: true, spontaneous: true, zoeira: true });
  f.store.set(CHAT, { mode: 'zueiro', intensity: 5, react: false, inexistente: 1 }, ANA);
  assert.equal(f.store.get(CHAT).mode, 'zueiro');
  assert.equal(f.store.get(CHAT).react, false);
  assert.equal(f.store.get(OTHER).mode, 'equilibrado', 'cada grupo tem a sua configuração');
  assert.throws(() => f.store.set(CHAT, { intensity: 9 }, ANA), /CHECK/);
  f.db.prepare("UPDATE lobo_vivo_settings SET mode='apagado' WHERE chat_jid=?").run(CHAT);
  assert.equal(f.store.get(CHAT).mode, 'equilibrado', 'modo desconhecido volta para o padrão');
  assert.match(migration.up, /CREATE TABLE lobo_vivo_settings/);
  assert.doesNotMatch(migration.up, /ALTER|DROP|DELETE/i);
});

test('desligado (padrão da central de ativações) ou em silêncio, o lobo não fala nada', async () => {
  const off = fixture({ enabled: false });
  assert.equal(await off.say('lobo, tudo bem?'), false);
  assert.equal(await off.say('bom dia'), false);
  assert.equal(off.sent.length, 0);
  const f = fixture();
  f.store.set(CHAT, { quiet_until: f.clock.at + 30 * MIN }, ANA);
  assert.equal(await f.say('lobo, tudo bem?'), false);
  f.clock.at += 31 * MIN;
  assert.equal(await f.say('lobo, tudo bem?'), true);
});

test('responde quando marcam o bot (JID ou LID), respondem a mensagem dele ou começam com "lobo,"', async () => {
  const f = fixture();
  assert.equal(await f.say('@5543000000000 oi', { extra: { mentionedJid: ['5543000000000@s.whatsapp.net'] } }), true);
  assert.equal(f.sent[0].options.quoted.key.participant, ANA, 'responde citando quem chamou');
  f.clock.at += MIN;
  assert.equal(await f.say('e aí', { extra: { mentionedJid: ['99887766554433@lid'] } }), true);
  f.clock.at += MIN;
  assert.equal(await f.say('kkk verdade', { extra: { quotedMessage: { conversation: 'x' }, participant: BOT } }), true);
  f.clock.at += MIN;
  assert.equal(await f.say('Lobo, me conta uma piada'), true);
  assert.ok(SHARED.joke.some(joke => f.last().includes(joke.slice(0, 20))), 'entendeu o pedido de piada');
  f.clock.at += MIN;
  const before = f.sent.length;
  assert.equal(await f.say('lobos são lindos'), false, '"lobos" no meio da frase não é chamado');
  assert.equal(await f.say('mensagem qualquer', { extra: { mentionedJid: [BETO] } }), false, 'marcar outra pessoa não chama o lobo');
  assert.equal(f.sent.length, before);
});

test('frequência: espera entre chamados da mesma pessoa e teto por grupo conforme a intensidade', async () => {
  const f = fixture();
  assert.equal(await f.say('lobo, oi'), true);
  assert.equal(await f.say('lobo, oi de novo'), false, 'menos de 8 s depois');
  f.store.set(CHAT, { intensity: 1 }, ANA);
  const people = Array.from({ length: 8 }, (_, i) => `55119000001${String(i).padStart(2, '0')}@s.whatsapp.net`);
  let answered = 1;
  for (const person of people) { f.clock.at += 10_000; if (await f.say('lobo, fala', { sender: person })) answered++; }
  assert.equal(answered, LIMITS.addressedPer10Min[0], 'intensidade 1: no máximo 4 respostas a cada 10 min');
  f.clock.at += 10 * MIN;
  assert.equal(await f.say('lobo, voltei', { sender: people[0] }), true, 'a janela anda com o tempo');
});

test('guia de comandos: mostra comandos reais pelo nome e descrição, sem executar e sem comandos do dono', async () => {
  let ran = 0;
  const handler = () => { ran++; };
  const commands = [
    { name: 's', aliases: ['sticker', 'figurinha'], description: 'Criar figurinha de imagem ou vídeo', usage: '!s', handler },
    { name: 'sfundo', aliases: [], description: 'Remove o fundo e cria figurinha', usage: '!sfundo', handler },
    { name: 'jogar', aliases: [], description: 'Escolher um minijogo', usage: '!jogar', handler },
    { name: 'resetbanco', aliases: [], description: 'Apagar figurinha e tudo', usage: '!resetbanco', ownerOnly: true, minLevel: 3, handler },
  ];
  const f = fixture({ commands });
  await f.say('lobo, como faço uma figurinha?');
  assert.match(f.last(), /\*!s\*/);
  assert.match(f.last(), /sfundo/);
  assert.doesNotMatch(f.last(), /resetbanco/);
  assert.match(f.last(), /quem executa é você/);
  f.clock.at += MIN;
  await f.say('lobo, quais jogos posso jogar?');
  assert.match(f.last(), /\*!jogar\*/);
  f.clock.at += MIN;
  await f.say('lobo, como faço pra xyzw qwerty?');
  assert.match(f.last(), /Não achei um comando/);
  assert.equal(ran, 0, 'nunca executa o comando sugerido');
});

test('segurança: sinais de crise sempre recebem acolhimento e o CVV 188, em qualquer personalidade', async () => {
  for (const mode of Object.keys(MODES)) {
    const f = fixture();
    f.store.set(CHAT, { mode }, ANA);
    await f.say('lobo, eu quero morrer');
    assert.match(f.last(), /188/, mode);
    assert.match(f.last(), /CVV/, mode);
  }
});

test('zoeira: quem pede !zoeira off nunca é zoado; espontânea só com quem entrou nas brincadeiras', async () => {
  const f = fixture();
  f.store.set(CHAT, { mode: 'zueiro' }, ANA);
  await f.say('lobo, me zoa');
  assert.doesNotMatch(f.last(), /Zoeira desligada/);
  f.store.setOptOut(CHAT, ANA, true);
  f.clock.at += MIN;
  await f.say('lobo, me zoa');
  assert.match(f.last(), /Zoeira desligada/);
  f.store.setOptOut(CHAT, ANA, false);
  f.store.set(CHAT, { zoeira: false }, ANA);
  f.clock.at += MIN;
  await f.say('lobo, me zoa');
  assert.match(f.last(), /Zoeira desligada/, 'admin desligou a zoeira do grupo');
  f.store.set(CHAT, { zoeira: true, mode: 'formal' }, ANA);
  f.clock.at += MIN;
  await f.say('lobo, me zoa');
  assert.match(f.last(), /Zoeira desligada/, 'personalidade formal não zoa');
});

test('fala espontânea: só depois de bastante conversa, com intervalo e teto por hora; zoeira só para participantes', async () => {
  const f = fixture();
  f.store.set(CHAT, { intensity: 5 }, ANA);
  const chatter = async count => { let spoke = 0; for (let i = 0; i < count; i++) if (await f.say('conversa normal sem assunto ' + i)) spoke++; return spoke; };
  assert.equal(await chatter(30), 0, 'sem intervalo mínimo desde que o lobo começou a ouvir');
  f.clock.at += 16 * MIN;
  assert.equal(await chatter(1), 1);
  assert.equal(f.sent.at(-1).options, undefined, 'fala espontânea não cita ninguém');
  f.clock.at += 1 * MIN;
  assert.equal(await chatter(30), 0, 'intervalo entre falas espontâneas');
  // Zoeira espontânea só sai para quem participa das brincadeiras.
  const kinds = [];
  let calls = 0;
  f.setRandom(() => (calls++ % 3 === 0 ? 0 : 0.99)); // chance passa; tipo e frase: o último da lista
  for (let round = 0; round < 6; round++) { f.clock.at += 61 * MIN; await chatter(12); kinds.push(f.last()); }
  assert.ok(!kinds.some(text => SHARED.tease.some(line => text === line.replace('{nome}', 'Ana'))), 'Ana não participa: nunca é zoada sozinha');
  f.db.prepare("INSERT INTO fun_members VALUES(?,?,'participa',0)").run(CHAT, ANA);
  f.clock.at += 61 * MIN; await chatter(12);
  assert.ok(SHARED.tease.map(line => line.replace('{nome}', 'Ana')).includes(f.last()), 'com o sorteio no último item, participante recebe zoeira leve');
});

test('bom dia: uma resposta por pessoa por período e teto por hora; Lobo Silencioso não fala sozinho', async () => {
  const f = fixture();
  assert.equal(await f.say('bom dia, grupo'), true);
  assert.ok(SHARED.morning.map(line => line.replace('{nome}', 'Ana')).includes(f.last()));
  assert.equal(await f.say('bom dia de novo'), false);
  const counted = f.store.get(CHAT).greetings;
  assert.equal(counted, 1);
  f.store.set(CHAT, { mode: 'silencioso' }, ANA);
  assert.equal(await f.say('bom dia', { sender: BETO, pushName: 'Beto' }), false);
  assert.equal(await f.say('', { msgType: 'stickerMessage' }), false);
  assert.equal(await f.say('lobo, oi', { sender: BETO }), true, 'silencioso ainda responde quando chamado');
  assert.equal(f.lobo.celebration(CHAT, 'Ana'), null, 'silencioso não comemora sozinho');
});

test('figurinha: reação com emoji, com chance e espera de 3 minutos, sem mensagem nova', async () => {
  const f = fixture();
  await f.say('', { msgType: 'stickerMessage' });
  assert.equal(f.sent.length, 1);
  assert.ok(f.sent[0].content.react?.text);
  await f.say('', { msgType: 'stickerMessage' });
  assert.equal(f.sent.length, 1, 'espera entre reações');
  f.store.set(CHAT, { react: false }, ANA);
  f.clock.at += 10 * MIN;
  await f.say('', { msgType: 'stickerMessage' });
  assert.equal(f.sent.length, 1, 'reações desligadas');
});

test('aniversário dito no grupo recebe parabéns uma vez por dia; comemoração entra no aviso já existente', async () => {
  const f = fixture();
  assert.equal(await f.say('gente hoje é meu aniversário!!'), true);
  assert.match(f.last(), /Parabéns|aniversário/i);
  assert.equal(await f.say('hoje é meu aniversário sim'), false);
  assert.match(f.lobo.celebration(CHAT, 'Ana'), /^_.*_$/);
  f.on.delete(CHAT);
  assert.equal(f.lobo.celebration(CHAT, 'Ana'), null);
});

test('falas: 12 personalidades completas, sem marcadores soltos, sem termos ofensivos e sem números de telefone', () => {
  assert.equal(Object.keys(MODES).length, 12);
  for (const [id, mode] of Object.entries(MODES)) {
    assert.ok(mode.name && mode.emoji && mode.about, id);
    assert.ok(Number.isFinite(mode.spontaneity), id);
  }
  const f = fixture();
  const all = [...Object.values(SHARED).flat(), ...CONTEXT.flatMap(([, lines]) => lines), ...Object.values(MODES).flatMap(mode => Object.values(mode.lines || {}).flat())];
  for (const text of all) {
    assert.doesNotMatch(text, FORBIDDEN, text);
    assert.doesNotMatch(text, /\d{8,}/, text);
    assert.doesNotMatch(text.replace(/\{(nome|grupo|cmd|menu)\}/g, ''), /\{\w+\}/, text);
  }
  for (const mode of Object.keys(MODES)) for (const category of Object.keys(SHARED)) {
    const out = f.lobo.line({ mode }, category, { nome: 'Ana', grupo: 'G', cmd: '!forca', menu: '!menu' });
    assert.doesNotMatch(out, /\{\w+\}/, `${mode}/${category}`);
  }
  assert.ok(SUGGESTIONS.length >= 8);
});

test('comandos: membros consultam; só admins mudam personalidade, intensidade e silêncio; !zoeira off vale para si', async () => {
  const f = fixture();
  const toggled = [];
  const manager = () => ({ isEnabled: () => true, set: async (jid, names, value) => toggled.push([names[0], value]) });
  const c = createCommands({ lobo: () => f.lobo, manager, resolveActor: async () => ({ admin: true }), now: () => f.clock.at });
  const ctx = (args, level = 0, sender = ANA) => ({ jid: CHAT, sender, pushName: 'Ana', args, senderLevel: level, PREFIX: '!', command: 'loboreagir', msg: { key: { id: 'C' } } });
  await c.personalidade(f.sock, ctx([]));
  assert.match(f.last(), /Lobo Zueiro/);
  assert.match(f.last(), /Lobo Equilibrado ✅|Lobo Equilibrado\* ✅/);
  await c.personalidade(f.sock, ctx(['sarcastico']));
  assert.match(f.last(), /Só administradores/);
  assert.equal(f.store.get(CHAT).mode, 'equilibrado');
  await c.personalidade(f.sock, ctx(['sarcástico'], 1));
  assert.equal(f.store.get(CHAT).mode, 'sarcastico');
  await c.personalidade(f.sock, ctx(['2'], 1));
  assert.equal(f.store.get(CHAT).mode, 'zueiro', 'aceita o número da lista');
  await c.intensidade(f.sock, ctx(['9'], 1));
  assert.match(f.last(), /1\* a \*5/);
  await c.intensidade(f.sock, ctx(['5'], 1));
  assert.equal(f.store.get(CHAT).intensity, 5);
  await c.lobosilencio(f.sock, ctx(['30']));
  assert.match(f.last(), /Só administradores/);
  await c.lobosilencio(f.sock, ctx(['30'], 1));
  assert.equal(f.store.get(CHAT).quietUntil, f.clock.at + 30 * MIN);
  await c.lobosilencio(f.sock, ctx(['off'], 1));
  assert.equal(f.store.get(CHAT).quietUntil, 0);
  await c.zoeira(f.sock, ctx(['off']));
  assert.equal(f.store.optedOut(CHAT, ANA), true, 'qualquer membro bloqueia a zoeira para si');
  await c.zoeira(f.sock, ctx(['grupo', 'off']));
  assert.equal(f.store.get(CHAT).zoeira, true, 'membro comum não muda o grupo');
  await c.loboreagir(f.sock, ctx(['off'], 1));
  assert.equal(f.store.get(CHAT).react, false);
  await c.lobovivo(f.sock, ctx(['on']));
  assert.deepEqual(toggled, [], 'membro não liga o Lobo Vivo');
  await c.lobovivo(f.sock, ctx(['on'], 1));
  assert.deepEqual(toggled, [['lobovivo', true]], 'liga pela central de ativações');
  await c.conversar(f.sock, ctx(['me', 'conta', 'uma', 'história']));
  assert.match(f.last(), /📖/);
  await c.lobomemoria(f.sock, ctx([]));
  assert.match(f.last(), /O texto das mensagens nunca é salvo/);
  assert.match(f.last(), /assuntos: story/);
  await c.lobomemoria(f.sock, ctx(['esquecer']));
  await c.lobomemoria(f.sock, ctx([]));
  assert.match(f.last(), /Não lembro de nenhuma conversa/);
});

test('registro real: comandos sem colisão, sugestões existem e a ativação nasce desligada', () => {
  const interval = global.setInterval;
  global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  const { registry } = require('../src/core/commandRegistry');
  for (const name of ['lobovivo', 'personalidade', 'intensidade', 'humordolobo', 'conversar', 'lobofalar', 'zoeira', 'loboresponder', 'loboreagir', 'lobomemoria', 'lobosilencio'])
    assert.ok(registry.has(name), name);
  assert.notEqual(registry.get('humor')?.name, 'humordolobo', '!humor continua sendo o humorômetro');
  for (const name of SUGGESTIONS) assert.ok(registry.has(name), 'sugestão aponta para comando real: ' + name);
  const feature = require('../src/activations/registry').feature('lobovivo');
  assert.equal(feature.default, false);
  assert.equal(feature.bulkSafe, false);
});
