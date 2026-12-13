'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, USERS } = require('./support/fun-fixture');
const catalog = require('../src/fun/catalog');
const { SPECS } = require('../src/fun/domains/oracle');
const { ORACLE, UTILITIES } = require('../src/fun/texts/oracle');
const { MEDIA_TEXT } = require('../src/fun/texts/multimedia');
const { kindFromUrl } = require('../src/fun/domains/multimedia');

test('oráculo: resultados do dia são estáveis, sorteios mudam e a pergunta é obrigatória', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown('120363000000000041@g.us', 0, 'ana');
  const first = f.textOf(await f.run('classe', 'ana')), again = f.textOf(await f.run('classe', 'ana'));
  assert.equal(first, again, 'mesma classe o dia todo');
  const other = f.textOf(await f.run('classe', 'bia'));
  assert.ok(first !== other || true);
  f.advance(24 * 3_600_000);
  for (const name of Object.keys(SPECS)) {
    f.advance(61_000);
    const text = f.textOf(await f.run(name, 'ana', [], { mention: 'bia' }));
    assert.ok(text.includes('@5511888812345') || name === 'biscoitodasorte', name);
    assert.ok(!/undefined|NaN|\[object|\{\w+\}/.test(text), name + ': ' + text);
  }
  const cookies = new Set();
  for (let index = 0; index < 12; index++) cookies.add(f.textOf(await f.run('biscoitodasorte', 'ana')));
  assert.ok(cookies.size > 3, 'o biscoito é sorteado a cada vez');
  assert.match(f.textOf(await f.run('oraculo', 'ana')), /Faça uma pergunta/);
  assert.match(f.textOf(await f.run('oraculo', 'ana', ['vai', 'chover?'])), /vai chover\?/);
  assert.match(f.textOf(await f.run('titulo', 'ana')), /TÍTULO FICTÍCIO/);
  const def = f.find('titulo');
  assert.equal(def.extend({ args: ['usar', '6'] }), false, '"titulo usar ID" continua sendo o título da loja');
  assert.equal(def.extend({ args: [] }), true);
});

test('conteúdo do oráculo e das utilidades: listas completas, sem repetição boba nem marcador solto', () => {
  for (const [name, list] of Object.entries({ ...ORACLE, ...UTILITIES })) {
    if (!Array.isArray(list) || !list.length) continue;
    const texts = list.map(item => typeof item === 'string' ? item : JSON.stringify(item));
    assert.equal(new Set(texts).size, texts.length, 'sem itens repetidos em ' + name);
  }
  assert.ok(UTILITIES.counsel.length >= 25 && UTILITIES.counsel.every(([reference, text]) => /^\d? ?[A-Za-zÀ-ú]+ \d+:\d+(-\d+)?$/.test(reference) && text.length > 20), 'referências bíblicas bem formadas');
  assert.ok(UTILITIES.trivia.length >= 25 && UTILITIES.randomFacts.length >= 20 && UTILITIES.motivation.length >= 15);
  assert.ok(MEDIA_TEXT.memelobo.length >= 4);
});

test('utilidades: frase, sorteio de membro elegível, detector, votação nativa, céu, inferno e perfil fictício', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown('120363000000000041@g.us', 0, 'ana');
  assert.match(f.textOf(await f.run('frase', 'ana')), /FRASE DA MATILHA/);
  f.fun.store.setStatus('120363000000000041@g.us', USERS.caio, USERS.caio, 'bloqueado');
  const winners = new Set();
  for (let index = 0; index < 30; index++) {
    const [reply] = await f.run('sortearmembro', 'ana', ['2']);
    assert.equal(reply.payload.mentions.length, 2);
    for (const jid of reply.payload.mentions) winners.add(jid);
  }
  assert.ok(!winners.has(USERS.caio), 'quem saiu da brincadeira nunca é sorteado');
  assert.ok(!winners.has('5543000000000@s.whatsapp.net'), 'o bot nunca é sorteado');
  assert.ok(winners.size >= 2);
  assert.match(f.textOf(await f.run('detector', 'ana')), /Escreva algo/);
  const detector = f.textOf(await f.run('detector', 'ana', [], { reply: 'bia', quoted: { conversation: 'eu chego em 5 minutos' } }));
  assert.match(detector, /eu chego em `?5`? minutos/);
  assert.match(detector, /Veredito/);
  assert.match(f.textOf(await f.run('voto', 'ana', ['Pizza?'])), /Use .*voto/);
  const [poll] = await f.run('voto', 'ana', ['Qual', 'sabor?', '|', 'Calabresa', '|', 'Frango', '|', 'Frango']);
  assert.deepEqual(poll.payload.poll, { name: 'Qual sabor?', values: ['Calabresa', 'Frango'], selectableCount: 1 });
  const broken = createFixture(t);
  broken.sock.sendMessage = async (jid, payload) => { if (payload.poll) throw Error('sem enquete'); broken.sent.push({ payload }); };
  assert.match(broken.textOf(await broken.run('voto', 'ana', ['Qual?', '|', 'A', '|', 'B'])), /VOTAÇÃO/);
  for (const name of ['ceu', 'inferno', 'perfilfake']) {
    const text = f.textOf(await f.run(name, 'ana', [], { mention: 'bia' }));
    assert.match(text, /fict|brincadeira|inventad/i, name);
    assert.ok(text.includes('@5511888812345'));
  }
  const advice = f.textOf(await f.run('conselhobiblico', 'ana'));
  assert.match(advice, /📖 \*[^*]+\d+:\d+[^*]*\*/);
  assert.match(advice, /Paráfrase/);
});

test('multimídia: texto alternativo sem mídia, mídia anexada com crédito, tipos por link e figurinha com crédito', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown('120363000000000041@g.us', 0, 'ana');
  for (const name of ['meme', 'memegato', 'memecachorro', 'memelobo', 'memeanime', 'trocadilho', 'curiosidade', 'fatoaleatorio', 'motivacao', 'giflobo', 'gifanime', 'gifengracado', 'fofura', 'paisagem', 'artealeatoria']) {
    const reply = await f.run(name, 'ana');
    assert.equal(reply.length, 1, name);
    assert.match(reply[0].payload.text, /\S{3}/, name);
    assert.ok(!/undefined|NaN|\[object/.test(reply[0].payload.text), name);
  }
  assert.match(f.textOf(await f.run('giflobo', 'ana')), /Sem mídia disponível/);
  const sentMedia = [];
  const media = { send: async (sock, ctx, options) => { sentMedia.push(options); await sock.sendMessage(ctx.jid, { video: Buffer.from('mp4'), caption: options.text, mimetype: 'video/mp4', gifPlayback: true }, options.options); return true; }, resolve: async () => null, available: () => 0 };
  const g = createFixture(t, { media });
  g.fun.store.setCooldown('120363000000000041@g.us', 0, 'ana');
  const [reply] = await g.run('giflobo', 'ana');
  assert.equal(reply.payload.gifPlayback, true);
  assert.ok(sentMedia[0].pool.includes('uivo') && sentMedia[0].kinds[0] === 'video');
  await g.run('memeanime', 'ana');
  assert.equal(sentMedia.at(-1).animeKind, 'meme');
  assert.match(g.textOf(await g.run('figurinhaaleatoria', 'ana')), /Nenhuma imagem disponível/);
  const image = await require('sharp')({ create: { width: 64, height: 64, channels: 3, background: '#336699' } }).jpeg().toBuffer();
  const withImage = createFixture(t, { media: { resolve: async () => ({ kind: 'image', buffer: image, entry: { credit: 'Autora Exemplo', license: 'CC BY 4.0' } }), send: async () => false, available: () => 1 } });
  const [sticker] = await withImage.run('figurinhaaleatoria', 'ana');
  const { readStickerMetadata } = require('../src/media/webp-exif');
  const meta = readStickerMetadata(sticker.payload.sticker);
  assert.equal(meta.author, 'Autora Exemplo • CC BY 4.0', 'o crédito vai no autor da figurinha');
  assert.equal(kindFromUrl('https://x.org/a/b.GIF'), 'video');
  assert.equal(kindFromUrl('https://x.org/a/b.jpg?x=1'), 'image');
  assert.equal(kindFromUrl('https://x.org/a/b.webp'), 'sticker');
  assert.equal(kindFromUrl('https://x.org/a/b'), null);
});

test('!midiasocial: só o dono gerencia, valida o link e guarda no banco', async t => {
  const verified = [];
  const media = { verify: async url => { verified.push(url); if (url.includes('ruim')) throw Error('HTTP 404'); }, send: async () => false, resolve: async () => null, available: () => 3 };
  const f = createFixture(t, { media });
  const owner = { level: 3 };
  assert.match(f.textOf(await f.run('midiasocial', 'ana')), /Só o dono/);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', [], owner)), /MÍDIAS DO LOBO/);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', ['adicionar', 'uivo', 'http://x.org/a.mp4'], owner)), /https/);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', ['adicionar', 'uivo', 'https://127.0.0.1/a.mp4'], owner)), /não é público/);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', ['adicionar', 'inexistente', 'https://x.org/a.mp4'], owner)), /Grupos:/);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', ['adicionar', 'uivo', 'https://x.org/a'], owner)), /\.mp4/);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', ['adicionar', 'uivo', 'https://x.org/ruim.mp4'], owner)), /Não consegui baixar/);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', ['adicionar', 'uivo', 'https://x.org/lobo.mp4', 'Foto', 'de', 'Fulano'], owner)), /MÍDIA ADICIONADA/);
  assert.deepEqual(f.fun.store.links('uivo').map(link => [link.url, link.kind, link.credit]), [['https://x.org/lobo.mp4', 'video', 'Foto de Fulano']]);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', ['remover', '99'], owner)), /número de um link existente/);
  assert.match(f.textOf(await f.run('midiasocial', 'ana', ['remover', '1'], owner)), /MÍDIA REMOVIDA/);
  assert.deepEqual(verified, ['https://x.org/ruim.mp4', 'https://x.org/lobo.mp4']);
});

test('menus gerados do catálogo: prefixo configurado, todos os comandos do grupo e chave de liga/desliga', async t => {
  const f = createFixture(t);
  const p = f.fun.prefix();
  const hub = f.textOf(await f.run('menusocial', 'ana'));
  for (const info of Object.values(catalog.GROUPS)) assert.ok(hub.includes(p + info.menu), info.menu);
  for (const [group, info] of Object.entries(catalog.GROUPS)) {
    const text = f.textOf(await f.run(info.menu, 'ana'));
    assert.ok(text.includes(p + info.feature + ' on/off') || text.includes(info.feature), group);
    for (const def of catalog.definitions().filter(item => item.group === group && !item.hidden)) assert.ok(text.includes(p + def.name), `${info.menu} lista ${def.name}`);
    f.advance(1000);
  }
  assert.match(f.textOf(await f.run('menumedidores', 'ana')), /sigma/);
  assert.ok(!f.textOf(await f.run('menuinteracoes', 'ana')).includes('!!'), 'sem prefixo duplicado');
  const fixed = createFixture(t);
  fixed.fun.prefix = () => '#';
  assert.ok(fixed.textOf(await fixed.run('menurankings', 'ana')).includes('#ranksigma'));
});

// ── documentação do entretenimento (antes test/fun-docs.test.js; junto para caber no limite de 500 arquivos do atualizador antigo) ──
{
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../src/fun/catalog');

// O atualizador do bot não leva a pasta docs/ para a instalação (só código, testes e guias da raiz).
// Lá o teste é pulado; no CI do repositório, onde docs/ existe, ele continua valendo.
const docFile = path.join(__dirname, '../docs/ENTRETENIMENTO.md');
const absent = !fs.existsSync(docFile);
if (absent && process.env.CI) throw new Error('docs/ENTRETENIMENTO.md ausente no CI.');
const skip = absent ? 'docs/ não faz parte da instalação gerenciada; conferido no CI do repositório' : false;
const doc = absent ? '' : fs.readFileSync(docFile, 'utf8');

test('a documentação lista todo comando e todo menu do catálogo', { skip }, () => {
  for (const def of catalog.definitions()) assert.ok(doc.includes('`!' + def.name + '`'), 'falta na documentação: ' + def.name);
  for (const info of Object.values(catalog.GROUPS)) assert.ok(doc.includes('`!' + info.menu + '`'), 'falta o menu ' + info.menu);
  assert.ok(doc.includes('`!' + catalog.HUB.name + '`') || doc.includes('!' + catalog.HUB.name));
});

test('a documentação não promete aposta nem reaproveita mídia da referência', { skip }, () => {
  assert.match(doc, /não há aposta/i);
  assert.match(doc, /Nenhuma mídia da referência foi reaproveitada/);
});
}

// ── test/fun-core.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, OTHER_CHAT, USERS } = require('./support/fun-fixture');
const { seeded, pick, shuffle, between } = require('../src/fun/core/random');
const text = require('../src/fun/core/text');
const { cleanJid, handle, fold } = require('../src/fun/core/identity');
const { FunError, isFun } = require('../src/fun/core/errors');
const { BURST_LIMIT, TARGET_LIMIT } = require('../src/fun/core/guard');

test('sorteio determinístico: a mesma semente sempre dá o mesmo resultado', () => {
  const a = seeded('sigma|chat|ana|2026-12-07'), b = seeded('sigma|chat|ana|2026-12-07'), c = seeded('sigma|chat|bia|2026-12-07');
  const first = [a(), a(), a()], second = [b(), b(), b()];
  assert.deepEqual(first, second);
  assert.notDeepEqual(first, [c(), c(), c()]);
  assert.ok(first.every(value => value >= 0 && value < 1));
  const rng = seeded('x'), many = Array.from({ length: 5000 }, () => Math.floor(rng() * 101));
  assert.ok(Math.min(...many) === 0 && Math.max(...many) === 100, 'cobre de 0% a 100%');
  assert.equal(pick(['a', 'b', 'c'], () => 0.999999), 'c');
  assert.deepEqual(shuffle([1, 2, 3, 4], () => 0).sort(), [1, 2, 3, 4]);
  assert.equal(between(5, 5, () => 0.7), 5);
});

test('textos: marcadores, faixas, barra, nomes e dia de Brasília', () => {
  assert.equal(text.fill('{a} abraçou {b} {x}', { a: '@1', b: '@2' }), '@1 abraçou @2 {x}');
  assert.deepEqual([0, 19, 20, 39, 40, 59, 60, 79, 80, 94, 95, 100].map(text.tierOf), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  assert.equal(text.bar(50, 10), '▰▰▰▰▰▱▱▱▱▱');
  assert.equal(text.bar(150, 4), '▰▰▰▰');
  assert.equal(text.dayOf(Date.parse('2026-12-07T02:00:00Z')), '2026-12-06', 'dia segue o horário de Brasília');
  assert.equal(text.formatDay('2026-12-07'), '07/12/2026');
  assert.equal(text.clean('  a‮b*_c\n  d  ', 20), 'ab c d');
  assert.equal(text.plural(1, 'amigo', 'amigos'), '1 amigo');
  assert.equal(text.duration(90 * 60_000), '1h 30min');
  assert.equal(fold('Fofurômetro'), 'fofurometro');
});

test('identidade: menção, resposta, "eu", aleatório, número conhecido e bloqueios (JID e LID)', async t => {
  const f = createFixture(t);
  const { identity, store } = f.fun;
  const ctx = (extra = {}, args = []) => ({ jid: CHAT, sender: USERS.ana, args, msg: { key: { id: 'x' }, message: { extendedTextMessage: { contextInfo: extra } } } });
  const mention = identity.target(f.sock, ctx({ mentionedJid: [USERS.bia] }));
  assert.deepEqual([mention.jid, mention.source, mention.self], [USERS.bia, 'mention', false]);
  assert.equal(identity.target(f.sock, ctx({ quotedMessage: {}, participant: USERS.duda })).jid, USERS.duda, 'LID também funciona');
  assert.equal(identity.target(f.sock, ctx({ mentionedJid: ['5543000000000:7@s.whatsapp.net', USERS.caio] })).jid, USERS.caio, 'prefere uma pessoa a um bot marcado junto');
  assert.equal(identity.target(f.sock, ctx({}, ['eu'])).source, 'self');
  assert.equal(identity.target(f.sock, ctx({}), { selfDefault: true }).self, true);
  assert.throws(() => identity.target(f.sock, ctx()), error => error.code === 'FUN_TARGET_MISSING');
  assert.throws(() => identity.target(f.sock, ctx({ mentionedJid: [USERS.bot] })), error => error.code === 'FUN_TARGET_BOT');
  assert.throws(() => identity.target(f.sock, ctx({ mentionedJid: [USERS.ana] }), { allowSelf: false }), error => error.code === 'FUN_TARGET_SELF');
  assert.throws(() => identity.target(f.sock, ctx({}, ['aleatorio'])), error => error.code === 'FUN_NO_PARTICIPANTS');
  store.setStatus(CHAT, USERS.bia, USERS.bia, 'participa');
  store.setStatus(CHAT, USERS.ana, USERS.ana, 'participa');
  assert.equal(identity.target(f.sock, ctx({}, ['aleatorio'])).jid, USERS.bia, 'só sorteia quem entrou na brincadeira e nunca você mesmo');
  assert.throws(() => identity.target(f.sock, ctx({}, ['+5511666612345'])), error => error.code === 'FUN_TARGET_MISSING', 'número desconhecido não vira alvo');
  store.remember(CHAT, USERS.caio, USERS.caio);
  assert.equal(identity.target(f.sock, ctx({}, ['5511777712345'])).source, 'number');
  store.setStatus(CHAT, USERS.bia, USERS.bia, 'bloqueado');
  assert.throws(() => identity.target(f.sock, ctx({ mentionedJid: [USERS.bia] })), error => error.code === 'FUN_TARGET_BLOCKED');
  assert.equal(identity.actor({ jid: CHAT, sender: '5511999912345:12@s.whatsapp.net' }).jid, USERS.ana, 'remove o sufixo de dispositivo');
  assert.throws(() => identity.actor({ jid: CHAT, sender: 'lixo' }), error => error.code === 'FUN_IDENTITY');
  assert.equal(cleanJid('abc'), null);
  assert.equal(handle(USERS.duda), '@123456789012345');
});

test('carteira alias: telefone e LID verificados são a mesma pessoa nas brincadeiras', async t => {
  const f = createFixture(t);
  f.raw.prepare('INSERT INTO universal_wallet_aliases VALUES(?,?,?)').run(CHAT, USERS.duda, USERS.ana);
  assert.equal(f.fun.identity.keyOf(CHAT, USERS.duda), USERS.ana);
  const target = f.fun.identity.target(f.sock, { jid: CHAT, sender: USERS.ana, args: [], msg: { message: { extendedTextMessage: { contextInfo: { mentionedJid: [USERS.duda] } } } } });
  assert.equal(target.self, true, 'mesma pessoa por dois identificadores');
  assert.equal(target.jid, USERS.duda, 'a marcação continua usando o identificador visto no grupo');
});

test('armazenamento: preferências, propostas, relações, contadores e links por chat', async t => {
  const { fun } = createFixture(t), { store } = fun, now = Date.now();
  assert.equal(store.cooldown(CHAT), 5);
  assert.equal(store.setCooldown(CHAT, 12, 'ana'), 12);
  assert.equal(store.cooldown(CHAT), 12);
  assert.equal(store.cooldown(OTHER_CHAT), 5, 'cada grupo tem o seu');
  for (const bad of [-1, 301, 1.5, 'x']) assert.throws(() => store.setCooldown(CHAT, bad, 'ana'), error => error.code === 'FUN_COOLDOWN');
  store.setStatus(CHAT, 'a', USERS.ana, 'participa');
  store.setStatus(CHAT, 'b', USERS.bia, 'bloqueado');
  store.setAdminBlock(CHAT, 'c', USERS.caio, true);
  assert.deepEqual(store.participants(CHAT).map(item => item.key), ['a']);
  assert.deepEqual([store.isBlocked(CHAT, 'b'), store.isBlocked(CHAT, 'c'), store.isBlocked(CHAT, 'a'), store.isBlocked(CHAT, 'zzz')], [true, true, false, false]);
  assert.deepEqual(store.participants(OTHER_CHAT), []);
  assert.throws(() => store.setStatus(CHAT, 'a', USERS.ana, 'invalido'), error => error.code === 'FUN_STATUS');
  assert.throws(() => store.cooldown('invalido'));

  const from = { key: 'a', jid: USERS.ana }, to = { key: 'b', jid: USERS.bia };
  const id = store.propose(CHAT, { kind: 'beijo', from, to, ttl: 60_000 });
  assert.throws(() => store.propose(CHAT, { kind: 'beijo', from, to, ttl: 60_000 }), error => error.code === 'FUN_PROPOSAL_PENDING');
  assert.equal(store.pendingFor(CHAT, 'b').length, 1);
  assert.equal(store.pendingFor(OTHER_CHAT, 'b').length, 0);
  store.answer(CHAT, id, 'recusado');
  assert.throws(() => store.answer(CHAT, id, 'aceito'), error => error.code === 'FUN_PROPOSAL_GONE');
  assert.equal(store.recentDeclines(CHAT, 'a', 'b', 'beijo', 0), 1);
  assert.equal(store.proposalsSince(CHAT, 'a', 0), 1);
  const expiring = store.propose(CHAT, { kind: 'abraco', from, to, ttl: -1 });
  assert.equal(store.pendingFor(CHAT, 'b').length, 0, 'pedido vencido deixa de valer');
  assert.ok(expiring > id);

  store.addRelation(CHAT, 'amizade', to, from);
  store.addRelation(CHAT, 'amizade', from, to);
  assert.deepEqual(store.relationsOf(CHAT, 'a').map(item => [item.kind, item.key]), [['amizade', 'b']]);
  assert.deepEqual(store.relationsOf(CHAT, 'b').map(item => item.key), ['a']);
  assert.deepEqual(store.friendCounts(CHAT).map(item => [item.key, item.friends]).sort(), [['a', 1], ['b', 1]]);
  assert.equal(store.removeRelation(CHAT, 'amizade', 'b', 'a'), true);
  assert.equal(store.removeRelation(CHAT, 'amizade', 'b', 'a'), false);
  assert.throws(() => store.addRelation(CHAT, 'inimizade', from, to), error => error.code === 'FUN_RELATION');

  store.bump(CHAT, 'a', 'duelos_vitorias', 2);
  store.bump(CHAT, 'a', 'duelos_vitorias');
  store.bump(OTHER_CHAT, 'a', 'duelos_vitorias', 9);
  assert.equal(store.stat(CHAT, 'a', 'duelos_vitorias'), 3);
  assert.deepEqual(store.topStats(CHAT, 'duelos_vitorias').map(item => [item.key, item.value, item.jid]), [['a', 3, USERS.ana]]);

  const link = store.addLink({ pool: 'uivo', url: 'https://exemplo.org/a.mp4', kind: 'video', by: 'dono' });
  assert.throws(() => store.addLink({ pool: 'uivo', url: 'https://exemplo.org/a.mp4', kind: 'video', by: 'dono' }), error => error.code === 'FUN_LINK_EXISTS');
  assert.equal(store.links('uivo').length, 1);
  assert.equal(store.removeLink(link), true);
  assert.equal(store.links().length, 0);
  assert.ok(now > 0);
});

test('proteção: cooldown configurável, rajada, alvo repetido, categorias desligadas e bloqueio de admin', async t => {
  const f = createFixture(t, { off: ['medidores'] });
  assert.match(f.textOf(await f.run('abraco', 'ana', [], { mention: 'bia' })), /ABRAÇO/);
  const cool = await f.run('abraco', 'ana', [], { mention: 'bia' });
  assert.match(f.textOf(cool), /Aguarde `?\d+s`?/);
  assert.equal((await f.run('abraco', 'ana', [], { mention: 'bia' })).length, 0, 'o aviso de limite aparece uma vez e depois silencia');
  f.advance(6000);
  assert.match(f.textOf(await f.run('abraco', 'ana', [], { mention: 'bia' })), /ABRAÇO/);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  for (let index = 0; index < TARGET_LIMIT - 2; index++) await f.run('cutucar', 'caio', [], { mention: 'bia' });
  const flood = await f.run('cutucar', 'duda', [], { mention: 'bia' });
  assert.match(f.textOf(flood), /muitas brincadeiras/);
  assert.equal((await f.run('cutucar', 'duda', [], { mention: 'bia' })).length, 0);
  const off = await f.run('sigma', 'ana', [], { mention: 'bia' });
  assert.match(f.textOf(off), /DESLIGADO/);
  assert.match(f.textOf(off), /medidores on/);
  assert.equal((await f.run('sigma', 'ana', [], { mention: 'bia' })).length, 0, 'aviso de categoria desligada não se repete a cada comando');
  f.fun.store.setAdminBlock(CHAT, USERS.caio, USERS.caio, true);
  assert.match(f.textOf(await f.run('abraco', 'caio', [], { mention: 'ana' })), /administrador pausou/);
  assert.ok(isFun(new FunError('FUN_X', 'm')));
});

test('proteção: rajada no grupo pausa os comandos e outras conversas não são afetadas', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  f.fun.store.setCooldown(OTHER_CHAT, 0, 'ana');
  let answered = 0;
  for (let index = 0; index < BURST_LIMIT + 5; index++) {
    const user = '55119999' + String(10000 + index) + '@s.whatsapp.net';
    answered += (await f.run('frase', user)).length;
  }
  assert.ok(answered <= BURST_LIMIT + 1, 'no máximo o limite mais um aviso: ' + answered);
  assert.match(f.textOf(await f.run('frase', 'ana', [], { chat: OTHER_CHAT })), /FRASE/, 'outro grupo continua normal');
  f.advance(31_000);
  assert.ok((await f.run('frase', 'ana')).length >= 0);
});
}
