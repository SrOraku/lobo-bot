'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { Readable } = require('node:stream');
const sharp = require('sharp');
const { safeDownload, assertPublicUrl, isPublicAddress, guardedLookup } = require('../src/fun/media/safe-download');
const { createMediaCache } = require('../src/fun/media/cache');
const { prepare, normalizeImage } = require('../src/fun/media/convert');
const { entriesFor, loadSeed, localEntries, creditOf, POOL_NAMES } = require('../src/fun/media/pools');
const { createAnimeProvider } = require('../src/fun/media/anime');
const { createMedia } = require('../src/fun/media');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-fun-media-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
// A fake https.request: routes maps a URL to { status, headers, body }.
function fakeRequest(routes, calls = []) {
  return (url, options, callback) => {
    calls.push({ url, options });
    const req = new EventEmitter();
    req.end = () => {
      const route = routes[url] || { status: 404, body: Buffer.alloc(0) };
      const res = Readable.from(route.body === undefined ? [] : [route.body]);
      res.statusCode = route.status ?? 200;
      res.headers = route.headers || {};
      setImmediate(() => callback(res));
    };
    req.destroy = error => req.emit('error', error);
    return req;
  };
}
const png = () => sharp({ create: { width: 40, height: 30, channels: 3, background: '#aa3333' } }).png().toBuffer();

test('endereços: só https público; internos, localhost e portas estranhas são recusados', () => {
  for (const url of ['https://upload.wikimedia.org/x.jpg', 'https://exemplo.org:443/a.mp4']) assert.equal(assertPublicUrl(url).protocol, 'https:');
  for (const url of ['http://exemplo.org/a.jpg', 'ftp://exemplo.org/a', 'https://user:senha@exemplo.org/a', 'https://exemplo.org:8443/a', 'https://localhost/a', 'https://app.local/a', 'https://127.0.0.1/a', 'https://10.0.0.5/a', 'https://192.168.1.2/a', 'https://169.254.169.254/latest', 'https://[::1]/a', 'https://[fd00::1]/a', 'https://[::ffff:10.0.0.1]/a', 'https://[::ffff:7f00:1]/a', 'https://[2002:a00:1::1]/a', 'https://[64:ff9b::a00:1]/a', 'lixo'])
    assert.throws(() => assertPublicUrl(url), error => error.code === 'FUN_MEDIA_URL', url);
  assert.deepEqual(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8', '::ffff:808:808'].map(isPublicAddress), [true, true, true, true, true]);
  assert.deepEqual(['0.0.0.0', '172.16.0.1', '172.31.255.1', '100.64.0.1', '198.18.0.1', '224.0.0.1', 'fe80::1', 'fc00::1', 'ff02::1', '::', 'nao-ip', '::ffff:10.0.0.1', '::ffff:a00:1', '2001:0:1::1'].map(isPublicAddress), Array(14).fill(false));
});

test('resolução de nomes: só conecta em endereço público, mesmo que o DNS devolva um interno', async () => {
  const dns = require('node:dns'), original = dns.lookup;
  try {
    dns.lookup = (host, options, callback) => callback(null, host === 'bom.test' ? [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }] : [{ address: '10.0.0.9', family: 4 }]);
    await new Promise(resolve => guardedLookup('bom.test', { all: true }, (error, list) => { assert.deepEqual(list, [{ address: '8.8.8.8', family: 4 }]); resolve(); }));
    await new Promise(resolve => guardedLookup('bom.test', {}, (error, address, family) => { assert.deepEqual([address, family], ['8.8.8.8', 4]); resolve(); }));
    await new Promise(resolve => guardedLookup('ruim.test', {}, error => { assert.equal(error.code, 'FUN_MEDIA_BLOCKED'); resolve(); }));
  } finally { dns.lookup = original; }
});

test('download seguro: limite de tamanho e de tempo, tipos permitidos, redirecionamentos validados', async () => {
  const image = await png(), calls = [];
  const routes = {
    'https://exemplo.org/ok.png': { headers: { 'content-type': 'image/png; charset=x' }, body: image },
    'https://exemplo.org/grande.png': { headers: { 'content-type': 'image/png', 'content-length': '999999999' }, body: image },
    'https://exemplo.org/pdf': { headers: { 'content-type': 'application/pdf' }, body: Buffer.from('%PDF') },
    'https://exemplo.org/vazio.png': { headers: { 'content-type': 'image/png' }, body: Buffer.alloc(0) },
    'https://exemplo.org/erro': { status: 500, body: Buffer.alloc(0) },
    'https://exemplo.org/vai': { status: 302, headers: { location: '/ok.png' }, body: Buffer.alloc(0) },
    'https://exemplo.org/interno': { status: 302, headers: { location: 'https://127.0.0.1/segredo' }, body: Buffer.alloc(0) },
    'https://exemplo.org/http': { status: 301, headers: { location: 'http://exemplo.org/ok.png' }, body: Buffer.alloc(0) },
    'https://exemplo.org/laco': { status: 302, headers: { location: '/laco' }, body: Buffer.alloc(0) },
  };
  const request = fakeRequest(routes, calls), options = { request, lookup: () => {} };
  const got = await safeDownload('https://exemplo.org/ok.png', options);
  assert.deepEqual([got.type, got.buffer.equals(image)], ['image/png', true]);
  assert.match(calls[0].options.headers['User-Agent'], /LoboBot/);
  assert.equal((await safeDownload('https://exemplo.org/vai', options)).url, 'https://exemplo.org/ok.png', 'segue o redirecionamento');
  for (const [url, code] of [['grande.png', 'FUN_MEDIA_SIZE'], ['pdf', 'FUN_MEDIA_TYPE'], ['vazio.png', 'FUN_MEDIA_EMPTY'], ['erro', 'FUN_MEDIA_HTTP'], ['interno', 'FUN_MEDIA_URL'], ['http', 'FUN_MEDIA_URL'], ['laco', 'FUN_MEDIA_REDIRECTS']])
    await assert.rejects(safeDownload('https://exemplo.org/' + url, options), error => error.code === code, url);
  await assert.rejects(safeDownload('https://exemplo.org/ok.png', { ...options, maxBytes: 10 }), error => error.code === 'FUN_MEDIA_SIZE');
  await assert.rejects(safeDownload('http://exemplo.org/x', options), error => error.code === 'FUN_MEDIA_URL');
});

test('cache em disco: leitura, gravação atômica, extensões válidas e limpeza do mais antigo', t => {
  const cache = createMediaCache({ dir: path.join(temp(t), 'cache'), maxBytes: 100, keepBytes: 90 });
  assert.equal(cache.read('https://x/a'), null);
  cache.write('https://x/a', '.jpg', Buffer.alloc(40, 1));
  const hit = cache.read('https://x/a');
  assert.deepEqual([hit.kind, hit.extension, hit.buffer.length], ['image', '.jpg', 40]);
  assert.throws(() => cache.write('https://x/b', '.exe', Buffer.from('x')));
  const old = new Date(Date.now() - 60_000);
  fs.utimesSync(hit.path, old, old);
  cache.write('https://x/b', '.mp4', Buffer.alloc(40, 2));
  cache.write('https://x/c', '.png', Buffer.alloc(40, 3));
  assert.equal(cache.read('https://x/a'), null, 'o arquivo mais antigo foi descartado ao passar do limite');
  assert.ok(cache.read('https://x/c'));
  assert.equal(cache.read('https://x/b').kind, 'video');
  assert.ok(!fs.readdirSync(path.dirname(hit.path)).some(name => name.includes('.tmp-')));
});

test('conversão: foto fica foto (JPEG ou PNG com transparência) e animação vira MP4 curto', async t => {
  const big = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: '#223344' } }).png().toBuffer();
  const photo = await normalizeImage(big);
  assert.equal(photo.extension, '.jpg');
  assert.equal((await sharp(photo.buffer).metadata()).width, 960);
  const alpha = await sharp({ create: { width: 20, height: 20, channels: 4, background: '#00000000' } }).png().toBuffer();
  assert.equal((await normalizeImage(alpha)).extension, '.png');
  const kinds = [];
  const encode = async (input, output) => { kinds.push(fs.readFileSync(input).length > 0); fs.writeFileSync(output, Buffer.from('mp4-pronto')); };
  const dir = temp(t);
  for (const [type, hint] of [['image/gif', 'video'], ['video/webm', 'video'], ['image/png', 'gif']]) {
    const result = await prepare(Buffer.from('entrada'), type, hint, { encode, temporaryRoot: dir });
    assert.deepEqual([result.kind, result.extension, result.buffer.toString()], ['video', '.mp4', 'mp4-pronto']);
  }
  assert.equal((await prepare(big, 'image/png', 'image')).kind, 'image');
  assert.deepEqual(fs.readdirSync(dir), [], 'sem arquivos temporários');
  await assert.rejects(prepare(Buffer.from('x'), 'image/gif', 'video', { encode: async (input, output) => fs.writeFileSync(output, Buffer.alloc(0)), temporaryRoot: dir }), error => error.code === 'FUN_MEDIA_CONVERT');
});

test('ffmpeg de verdade: um GIF animado vira MP4 que o WhatsApp reproduz', async () => {
  const frames = await Promise.all([0, 1, 2].map(index => sharp({ create: { width: 64, height: 64, channels: 3, background: ['#ff0000', '#00ff00', '#0000ff'][index] } }).raw().toBuffer()));
  const gif = await sharp(Buffer.concat(frames), { raw: { width: 64, height: 64 * 3, channels: 3 } }).gif({ delay: [200, 200, 200], loop: 0 }).toBuffer().catch(() => null);
  if (!gif) return;
  const result = await prepare(gif, 'image/gif', 'video');
  assert.equal(result.kind, 'video');
  assert.equal(result.buffer.subarray(4, 8).toString(), 'ftyp');
});

test('pools: semente curada, links do dono e arquivos locais viram uma só lista com crédito', t => {
  const dir = temp(t);
  fs.mkdirSync(path.join(dir, 'uivo'));
  fs.writeFileSync(path.join(dir, 'uivo', 'b.mp4'), 'x');
  fs.writeFileSync(path.join(dir, 'uivo', 'a.png'), 'x');
  fs.writeFileSync(path.join(dir, 'uivo', 'nota.txt'), 'x');
  const seed = { uivo: [{ id: 's1', kind: 'video', url: 'https://upload.wikimedia.org/a.webm', credit: 'Autora', license: 'CC BY 4.0' }], gato: [{ kind: 'image', url: 'https://upload.wikimedia.org/g.jpg' }] };
  const store = { links: pool => (pool === 'uivo' ? [{ id: 7, kind: 'image', url: 'https://x.org/c.jpg', credit: null, license: null }] : []) };
  const list = entriesFor(['uivo', 'uivo', 'gato'], { store, seed, dir });
  assert.deepEqual(list.map(entry => [entry.source, entry.kind]), [['seed', 'video'], ['link', 'image'], ['local', 'image'], ['local', 'video'], ['seed', 'image']]);
  assert.equal(creditOf(list[0]), 'Autora • CC BY 4.0');
  assert.equal(creditOf(list[1]), null);
  assert.deepEqual(localEntries('../fora', dir), [], 'nome de grupo não sai da pasta');
  assert.deepEqual(entriesFor(['inexistente'], { store: null, seed: {}, dir }), []);
  assert.deepEqual(loadSeed(path.join(dir, 'nao-existe.json')), {});
  assert.ok(POOL_NAMES.includes('uivo') && POOL_NAMES.includes('paisagem'));
});

test('semente curada: todo item tem link https público, tipo, autor e licença permissiva', () => {
  const seed = loadSeed();
  const allowed = /^(CC0|Public domain|PD|CC BY(-SA)? [0-9.]+( [A-Za-z]+)?)$/i;
  for (const [pool, items] of Object.entries(seed)) {
    assert.ok(POOL_NAMES.includes(pool), 'grupo conhecido: ' + pool);
    const urls = new Set();
    for (const item of items) {
      assert.doesNotThrow(() => assertPublicUrl(item.url), item.url);
      assert.ok(['video', 'image'].includes(item.kind), item.url);
      assert.match(item.license, allowed, item.url);
      assert.ok(item.credit && item.source?.startsWith('https://commons.wikimedia.org/'), item.url);
      assert.ok(!urls.has(item.url), 'sem links repetidos');
      urls.add(item.url);
    }
  }
});

test('provedor de GIFs de anime: usa o formato da API, guarda em estante e pausa quando falha', async () => {
  let calls = 0, clock = 1000, broken = false;
  const fetchJson = async url => { calls++; if (broken) throw Error('fora do ar'); assert.match(url, /^https:\/\/nekos\.best\/api\/v2\/[a-z]+\?amount=10$/); return { results: [{ url: 'https://nekos.best/api/v2/hug/1.gif', anime_name: 'Anime Exemplo' }, { url: 'http://inseguro/x.gif' }, { nope: true }] }; };
  const provider = createAnimeProvider({ fetchJson, now: () => clock, random: () => 0, threshold: 2, pause: 60_000 });
  const entry = await provider.pick('gif');
  assert.deepEqual([entry.url, entry.kind, entry.credit], ['https://nekos.best/api/v2/hug/1.gif', 'video', 'GIF via nekos.best • anime: Anime Exemplo']);
  await provider.pick('gif');
  assert.equal(calls, 1, 'a estante evita consultar a API toda vez');
  clock += 4_000_000;
  broken = true;
  assert.equal(await provider.pick('gif'), null);
  assert.equal(await provider.pick('meme'), null);
  assert.equal(provider.paused, true);
  const before = calls;
  assert.equal(await provider.pick('gif'), null);
  assert.equal(calls, before, 'durante a pausa não consulta a API');
  clock += 61_000;
  broken = false;
  assert.ok(await provider.pick('gif'));
  const empty = createAnimeProvider({ fetchJson: async () => ({ results: [] }), random: () => 0 });
  assert.equal(await empty.pick('gif'), null);
});

test('mídia: escolhe, baixa uma vez, guarda em cache, prefere o tipo pedido e marca links ruins', async t => {
  const dir = temp(t);
  const seed = { uivo: [{ id: 'v', kind: 'video', url: 'https://upload.wikimedia.org/v.webm', credit: 'Autora', license: 'CC BY 4.0' }, { id: 'i', kind: 'image', url: 'https://upload.wikimedia.org/i.jpg', credit: 'Outro', license: 'CC0' }] };
  const downloads = [], sent = [];
  const download = async url => { downloads.push(url); if (url.includes('ruim')) throw Error('404'); return { buffer: Buffer.from('bytes'), type: url.endsWith('.webm') ? 'video/webm' : 'image/jpeg', url }; };
  const convert = async (buffer, type) => (type.startsWith('video') ? { buffer: Buffer.from('MP4'), extension: '.mp4', kind: 'video' } : { buffer: Buffer.from('JPG'), extension: '.jpg', kind: 'image' });
  const media = createMedia({ seed, cache: createMediaCache({ dir: path.join(dir, 'c') }), download, convert, localDir: dir, random: () => 0 });
  const sock = { sendMessage: async (jid, payload, options) => { sent.push({ payload, options }); } };
  const ctx = { jid: '1@g.us' };
  assert.equal(await media.send(sock, ctx, { pool: 'uivo', text: 'Olá', mentions: ['a@s.whatsapp.net'], options: { quoted: 'q' }, kinds: ['video'] }), true);
  assert.deepEqual([sent[0].payload.mimetype, sent[0].payload.gifPlayback, sent[0].payload.mentions, sent[0].options], ['video/mp4', true, ['a@s.whatsapp.net'], { quoted: 'q' }]);
  assert.match(sent[0].payload.caption, /Olá\n🎞️ _Autora • CC BY 4.0_/);
  await media.send(sock, ctx, { pool: 'uivo', text: 'Olá', kinds: ['video'] });
  assert.equal(downloads.length, 1, 'segunda vez sai do cache');
  await media.send(sock, ctx, { pool: ['uivo'], text: 'Foto', kinds: ['image'] });
  assert.equal(sent.at(-1).payload.image.toString(), 'JPG');
  assert.ok(!('mentions' in sent.at(-1).payload), 'sem menções não envia o campo');
  assert.equal(await media.send(sock, ctx, { pool: 'uivo', text: 'x'.repeat(1001) }), false, 'legenda longa vira só texto');
  assert.equal(await media.send(sock, ctx, { pool: 'vazio', text: 'Sem mídia' }), false);
  const broken = createMedia({ seed: { gato: [{ id: 'r', kind: 'image', url: 'https://upload.wikimedia.org/ruim.jpg' }] }, cache: createMediaCache({ dir: path.join(dir, 'd') }), download, convert, localDir: dir });
  assert.equal(await broken.send(sock, ctx, { pool: 'gato', text: 'x' }), false);
  assert.equal(await broken.send(sock, ctx, { pool: 'gato', text: 'x' }), false);
  assert.equal(downloads.filter(url => url.includes('ruim')).length, 1, 'link com falha é deixado de lado por um tempo');
  assert.equal(media.available(['uivo']), 2);
  assert.equal(await media.verify('https://upload.wikimedia.org/i.jpg'), 'image/jpeg');
});

test('mídia lenta: o texto sai na hora e o download termina em segundo plano para a próxima vez', async t => {
  const dir = temp(t);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const download = async () => { await gate; return { buffer: Buffer.from('b'), type: 'image/jpeg' }; };
  const convert = async () => ({ buffer: Buffer.from('JPG'), extension: '.jpg', kind: 'image' });
  const media = createMedia({ seed: { gato: [{ id: 'g', kind: 'image', url: 'https://upload.wikimedia.org/g.jpg' }] }, cache: createMediaCache({ dir }), download, convert, localDir: dir, budgetMs: 30, random: () => 0 });
  const sent = [], sock = { sendMessage: async (jid, payload) => { sent.push(payload); } };
  assert.equal(await media.send(sock, { jid: '1@g.us' }, { pool: 'gato', text: 'x' }), false, 'estourou o tempo: cai para o texto');
  release();
  await new Promise(resolve => setTimeout(resolve, 30));
  const again = createMedia({ seed: { gato: [{ id: 'g2', kind: 'image', url: 'https://upload.wikimedia.org/g.jpg' }] }, cache: createMediaCache({ dir }), download: async () => { throw Error('não deveria baixar'); }, convert, localDir: dir, random: () => 0 });
  assert.equal(await again.send(sock, { jid: '1@g.us' }, { pool: 'gato', text: 'x' }), true, 'na próxima vez já estava no cache');
});

test('mídia local: arquivo da pasta assets/social é usado e vira figurinha quando é .webp', async t => {
  const dir = temp(t);
  fs.mkdirSync(path.join(dir, 'matilha'));
  fs.writeFileSync(path.join(dir, 'matilha', 'a.webp'), 'WEBPDATA');
  const media = createMedia({ seed: {}, cache: createMediaCache({ dir: path.join(dir, 'cache') }), localDir: dir, random: () => 0 });
  const sent = [], sock = { sendMessage: async (jid, payload) => { sent.push(payload); } };
  assert.equal(await media.send(sock, { jid: '1@g.us' }, { pool: 'matilha', text: 'oi' }), true);
  assert.equal(sent[0].text, 'oi');
  assert.equal(sent[1].sticker.toString(), 'WEBPDATA');
});
