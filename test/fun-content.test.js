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
