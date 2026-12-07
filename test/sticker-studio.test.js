'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const { setStickerMetadata, readStickerMetadata } = require('../src/media/webp-exif');
const { renderStickerVideo, LADDER, BUDGET_BYTES, MAX_SECONDS } = require('../src/media/sticker-video');
const { opusSeconds, toVoiceNote } = require('../src/media/voice-note');
const signature = require('../src/stickers/signature');
const { createStickerSettings } = require('../src/stickers/settings');
const { createSounds, soundName, MAX_SOUNDS, MAX_BINDINGS } = require('../src/stickers/sounds');
const { createStickerAutomation, createLimiter, hashOf } = require('../src/handlers/sticker-automation');
const { createStudioHandlers, register } = require('../src/commands/sticker-studio');
const { createStickerHandlers } = require('../src/commands/stickers');

// Textos reais pedidos para o !roubar; precisam sobreviver byte a byte.
const AUTHOR = '🌹♆̽Ø᩺Ɍͬ₳Ꮶび᭄🐺';
const NAME = '🌹፝⃟༘♆̽ᵃˡᶜØɌ₳ԞɄ❒᭄꥓〭 🐺';
const GROUP = '120363000000000021@g.us', OTHER = '120363000000000022@g.us';
const USER = '5511999912345@s.whatsapp.net', FRIEND = '5511888812345@s.whatsapp.net';
const HASH = Buffer.alloc(32, 7), OTHER_HASH = Buffer.alloc(32, 9);
const DEVELOPER = require('../src/config').get('DEVELOPER_NAME');

let counter = 0;
const nextId = () => 'msg-' + ++counter;
const run = (job, output) => new Promise((resolve, reject) => job.on('end', resolve).on('error', reject).save(output));
const png = () => sharp({ create: { width: 64, height: 48, channels: 3, background: '#336699' } }).png().toBuffer();
const webp = async () => sharp({ create: { width: 64, height: 64, channels: 4, background: '#33aa44ff' } }).webp().toBuffer();
const quoted = (content, text = '!x') => ({ extendedTextMessage: { text, contextInfo: { quotedMessage: content } } });
const context = (message, args = [], extra = {}) => ({ jid: GROUP, sender: USER, pushName: 'Luna', isGroup: true, senderLevel: 1, groupName: 'Lobos da Lua', args, msg: { key: { id: nextId() }, message }, ...extra });

function database(t) {
  const raw = new Database(':memory:');
  runMigrations(raw);
  t.after(() => raw.close());
  return { raw, api: { db: createScopedDatabase(raw) } };
}
function bench(t) {
  const sent = [];
  const sock = { sendMessage: async (jid, payload, options) => { sent.push({ jid, payload, options }); }, groupMetadata: async () => ({ subject: 'Lobos da Lua' }) };
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-studio-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return { sent, sock, directory };
}

test('marcadores #nomegp# e {grupo}, quebra de linha e nomes de pessoas sem truques', () => {
  const values = { grupo: 'Lobos ‮da Lua', nome: 'Luna #dono#', bot: 'Bot', dono: AUTHOR, data: '25/11/2026' };
  assert.equal(signature.renderSignature(signature.DEFAULT_AUTO_PACK, values), 'Lobos da Lua\nsolicitado por Luna #dono#', 'nome de pessoa nunca é expandido de novo');
  assert.equal(signature.renderSignature(signature.DEFAULT_AUTO_AUTHOR, values), 'by: ' + AUTHOR);
  assert.equal(signature.renderSignature('{bot} • {GRUPO}\\n#NomeDele#', values), 'Bot • Lobos da Lua\nLuna #dono#');
  assert.equal(signature.renderSignature('a\n\n  b   c \n\n\n d\ne\nf', {}), 'a\nb c\nd\ne', 'no máximo 4 linhas, sem linhas vazias');
  assert.equal(signature.renderSignature('#nomedele#', { nome: 'x'.repeat(100) }).length, 30);
  assert.equal(signature.renderSignature('#nomegp#', {}), '');
  assert.equal(signature.validateTemplate('  Meu #nomegp#\r\nlinha  '), 'Meu #nomegp#\nlinha');
  for (const bad of ['', '   ', '#nomegp#'.repeat(1) + 'x'.repeat(signature.TEMPLATE_LIMIT), '\u0007\u0007']) assert.throws(() => signature.validateTemplate(bad), error => error.code === 'STICKER_TEMPLATE');
  assert.throws(() => signature.validateTemplate('{desconhecido}x'.repeat(20) + 'y'.repeat(190)), error => error.code === 'STICKER_TEMPLATE');
});

test('AUTOR|NOME mantém os caracteres especiais exatamente como digitados', () => {
  const given = signature.parseSignature(`${AUTHOR}|${NAME}`);
  assert.equal(given.author, AUTHOR);
  assert.equal(given.name, NAME);
  assert.deepEqual(signature.parseSignature(`  ${AUTHOR}  `), { author: AUTHOR, name: undefined });
  assert.deepEqual(signature.parseSignature('|só nome'), { author: undefined, name: 'só nome' });
  assert.deepEqual(signature.parseSignature('a|b|c'), { author: 'a', name: 'b|c' });
  assert.equal(signature.parseSignature('   '), null);
});

test('vídeo de até 30 s: degraus de qualidade e estimativa por trecho curto', async t => {
  const { directory } = bench(t);
  const calls = [];
  const sized = bytesFor => async (input, output, step) => { calls.push({ ...step, probe: output.endsWith('.probe.webp') }); fs.writeFileSync(output, Buffer.alloc(bytesFor(step))); };
  // Clipe leve: cabe no primeiro degrau, sem estimativa extra quando é curto.
  let result = await renderStickerVideo('in', path.join(directory, 'a.webp'), { seconds: 3, encoder: sized(() => 100_000) });
  assert.deepEqual([result.step.fps, result.seconds, result.truncated], [15, 3, false]);
  assert.equal(calls.length, 1);
  // Clipe longo e pesado: a estimativa descarta degraus caros sem codificar tudo várias vezes.
  calls.length = 0;
  result = await renderStickerVideo('in', path.join(directory, 'b.webp'), { seconds: 30, encoder: sized(step => (step.fps * step.size * 400) / (step.probe ? 1 : 1)) });
  const full = calls.filter(call => !call.probe);
  assert.equal(full.length, 1, 'uma só codificação completa');
  assert.ok(calls.filter(call => call.probe).length >= 2);
  assert.ok(result.bytes <= BUDGET_BYTES);
  assert.ok(result.step.fps < 15);
  assert.equal(fs.existsSync(path.join(directory, 'b.webp.probe.webp')), false, 'arquivo de estimativa removido');
  // Vídeo acima de 30 s usa só os 30 primeiros segundos e avisa.
  calls.length = 0;
  result = await renderStickerVideo('in', path.join(directory, 'c.webp'), { seconds: 95, encoder: sized(() => 50_000) });
  assert.deepEqual([result.seconds, result.truncated], [MAX_SECONDS, true]);
  assert.ok(calls.every(call => call.seconds <= MAX_SECONDS));
  // Duração desconhecida é tratada como o máximo.
  assert.equal((await renderStickerVideo('in', path.join(directory, 'd.webp'), { encoder: sized(() => 10) })).seconds, MAX_SECONDS);
  // Nada cabe: erro claro, sem figurinha quebrada.
  await assert.rejects(renderStickerVideo('in', path.join(directory, 'e.webp'), { seconds: 2, encoder: sized(() => BUDGET_BYTES + 1) }), error => error.code === 'STICKER_TOO_HEAVY');
  assert.ok(LADDER.every((step, index) => index === 0 || step.size <= LADDER[index - 1].size));
});

test('ffmpeg de verdade: vídeo vira WebP animado e áudio vira nota de voz Opus', async t => {
  const { directory } = bench(t);
  const ffmpeg = require('fluent-ffmpeg');
  ffmpeg.setFfmpegPath(require('@ffmpeg-installer/ffmpeg').path);
  const video = path.join(directory, 'clip.mp4'), tone = path.join(directory, 'tone.mp3');
  await run(ffmpeg().input('testsrc=size=320x240:rate=15').inputFormat('lavfi').inputOptions(['-t', '2']).outputOptions(['-pix_fmt', 'yuv420p']), video);
  await run(ffmpeg().input('sine=frequency=440:duration=3').inputFormat('lavfi').audioCodec('libmp3lame'), tone);
  const output = path.join(directory, 'sticker.webp');
  const rendered = await renderStickerVideo(video, output, { seconds: 2 });
  const meta = readStickerMetadata(fs.readFileSync(output));
  assert.equal(meta.animated, true);
  assert.ok(meta.frames > 5, 'frames: ' + meta.frames);
  assert.ok(rendered.bytes <= BUDGET_BYTES);
  const voice = await toVoiceNote(tone, path.join(directory, 'voice.ogg'));
  assert.ok(Math.abs(voice.seconds - 3) < 0.1, 'duração: ' + voice.seconds);
  assert.equal(voice.audio.toString('latin1', 0, 4), 'OggS');
  assert.ok(voice.audio.length < 60_000);
  assert.equal(opusSeconds(Buffer.from('nada aqui')), null);
  await assert.rejects(toVoiceNote(tone, path.join(directory, 'x.ogg'), { encoder: async (input, out) => fs.writeFileSync(out, Buffer.from('lixo')) }), error => error.code === 'VOICE_INVALID');
});

test('legenda por grupo: salva, valida, isola entre chats e restaura', t => {
  const { api } = database(t);
  let clock = 1_000;
  const store = createStickerSettings(api, { now: () => clock });
  assert.equal(store.get(GROUP), null);
  assert.deepEqual(store.set(GROUP, { pack: '#nomegp#\nsolicitado por #nomedele#' }, USER), { pack: '#nomegp#\nsolicitado por #nomedele#', author: null, updatedBy: USER, updatedAt: 1_000 });
  clock = 2_000;
  const both = store.set(GROUP, { author: 'by: #dono#' }, FRIEND);
  assert.deepEqual([both.pack, both.author, both.updatedBy], ['#nomegp#\nsolicitado por #nomedele#', 'by: #dono#', FRIEND], 'alterar um campo mantém o outro');
  assert.equal(store.get(OTHER), null);
  assert.throws(() => store.set(GROUP, {}, USER), error => error.code === 'STICKER_TEMPLATE');
  assert.throws(() => store.set(GROUP, { pack: '' }, USER), error => error.code === 'STICKER_TEMPLATE');
  assert.throws(() => store.get('invalido'));
  assert.equal(store.reset(GROUP), true);
  assert.equal(store.reset(GROUP), false);
});

test('biblioteca de sons: criar, vincular, tocar, listar, limites e isolamento', t => {
  const { api } = database(t);
  const sounds = createSounds(api, { now: () => 5 });
  const audio = Buffer.alloc(1000, 1);
  assert.equal(soundName('  Bom Dia_ÀÉ '), 'bom-dia-ae');
  for (const bad of ['', 'x', '-x', 'a b!', 'x'.repeat(25)]) assert.throws(() => soundName(bad), error => error.code === 'FIGSOM_NAME');
  assert.deepEqual(sounds.add(GROUP, USER, 'Bom Dia', audio, 3.5), { name: 'bom-dia', seconds: 3.5, bytes: 1000 });
  assert.throws(() => sounds.add(GROUP, USER, 'bom-dia', audio, 3), error => error.code === 'FIGSOM_EXISTS');
  assert.throws(() => sounds.add(GROUP, USER, 'grande', Buffer.alloc(400_001), 3), error => error.code === 'FIGSOM_SIZE');
  assert.throws(() => sounds.add(GROUP, USER, 'longo', audio, 26), error => error.code === 'FIGSOM_SECONDS');
  assert.throws(() => sounds.add(GROUP, USER, 'vazio', Buffer.alloc(0), 3), error => error.code === 'FIGSOM_AUDIO');
  assert.deepEqual(sounds.bind(GROUP, USER, 'bom-dia', HASH), { name: 'bom-dia', previous: null });
  assert.throws(() => sounds.bind(GROUP, USER, 'nao-existe', HASH), error => error.code === 'FIGSOM_MISSING');
  assert.throws(() => sounds.bind(GROUP, USER, 'bom-dia', 'curto'), error => error.code === 'FIGSOM_HASH');
  sounds.add(GROUP, USER, 'risada', audio, 2);
  assert.equal(sounds.bind(GROUP, USER, 'risada', HASH).previous, 'bom-dia', 'a mesma figurinha passa a tocar o novo som');
  sounds.bind(GROUP, USER, 'bom-dia', OTHER_HASH);
  assert.equal(sounds.play(GROUP, HASH.toString('hex')).name, 'risada');
  assert.equal(sounds.play(GROUP, HASH).name, 'risada', 'aceita bytes e hexadecimal');
  assert.equal(sounds.play(GROUP, Buffer.alloc(32, 1)), null);
  assert.equal(sounds.play(OTHER, HASH), null, 'outro chat não ouve');
  assert.deepEqual(sounds.list(GROUP).map(row => [row.name, row.plays, row.stickers]), [['risada', 2, 1], ['bom-dia', 0, 1]]);
  assert.deepEqual(sounds.unbind(GROUP, OTHER_HASH), { name: 'bom-dia' });
  assert.throws(() => sounds.unbind(GROUP, OTHER_HASH), error => error.code === 'FIGSOM_UNBOUND');
  assert.deepEqual(sounds.remove(GROUP, 'risada'), { name: 'risada', stickers: 1 });
  assert.equal(sounds.play(GROUP, HASH), null, 'remover o som solta as figurinhas');
  assert.throws(() => sounds.get(GROUP, 'risada'), error => error.code === 'FIGSOM_MISSING');
  assert.equal(sounds.get(GROUP, 'bom-dia').audio.equals(audio), true);
  for (let index = 0; sounds.list(GROUP).length < MAX_SOUNDS; index++) sounds.add(GROUP, USER, 'som-' + index, audio, 1);
  assert.throws(() => sounds.add(GROUP, USER, 'extra', audio, 1), error => error.code === 'FIGSOM_FULL');
  for (let index = 0; index < MAX_BINDINGS; index++) sounds.bind(GROUP, USER, 'bom-dia', Buffer.alloc(32, 0).fill(index + 1, 0, 8).fill(index >> 4, 8, 16));
  assert.throws(() => sounds.bind(GROUP, USER, 'bom-dia', Buffer.alloc(32, 255)), error => error.code === 'FIGSOM_FULL');
  assert.deepEqual(sounds.list(OTHER), []);
});

test('Auto Figurinha: foto vira figurinha assinada com o grupo, quem enviou e o autor', async t => {
  const { sent, sock, directory } = bench(t);
  const jobs = [], logs = [], image = await png(), enabled = new Set(['autofigurinha']);
  let clock = 1_000_000, downloads = 0;
  const automation = createStickerAutomation({
    enabled: (jid, id) => enabled.has(id), prefix: () => '!', now: () => clock, temporaryRoot: directory, settings: () => null,
    download: async () => { downloads++; return image; }, limiter: { run: task => { jobs.push(task()); return true; } }, log: data => logs.push(data),
  });
  const photo = (extra = {}) => ({ key: { id: nextId() }, message: { imageMessage: { mimetype: 'image/png', fileLength: 1000, ...extra } } });
  const ctx = (extra = {}) => ({ jid: GROUP, sender: USER, pushName: 'Luna', isGroup: true, body: '', user: {}, groupName: 'Lobos da Lua', ...extra });
  const settle = () => Promise.all(jobs.splice(0));

  const first = photo();
  assert.equal(await automation.handle(sock, first, ctx()), true);
  await settle();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].options.quoted, first);
  const meta = readStickerMetadata(sent[0].payload.sticker);
  assert.equal(meta.packname, 'Lobos da Lua\nsolicitado por Luna');
  assert.equal(meta.author, 'by: ' + DEVELOPER);
  assert.ok(sent[0].payload.sticker.length <= 100 * 1024);
  assert.deepEqual(fs.readdirSync(directory), [], 'sem arquivos temporários');

  // A mesma mensagem reentregue não vira duas figurinhas; cada pessoa tem um intervalo.
  assert.equal(await automation.handle(sock, first, ctx()), true);
  assert.equal(await automation.handle(sock, photo(), ctx()), false);
  clock += 6_000;
  assert.equal(await automation.handle(sock, photo(), ctx()), true);
  await settle();
  assert.equal(sent.length, 2);
  // O modelo do grupo vale no lugar do padrão.
  const custom = createStickerAutomation({
    enabled: () => true, prefix: () => '!', now: () => clock, temporaryRoot: directory, download: async () => image, limiter: { run: task => { jobs.push(task()); return true; } },
    settings: () => ({ pack: 'Grupo: #nomegp#', author: '{nome} em {data}' }),
  });
  clock += 10_000;
  await custom.handle(sock, photo(), ctx({ sender: FRIEND, pushName: 'Bia' }));
  await settle();
  const own = readStickerMetadata(sent.at(-1).payload.sticker);
  assert.equal(own.packname, 'Grupo: Lobos da Lua');
  assert.match(own.author, /^Bia em \d{2}\/\d{2}\/\d{4}$/);
  // Ignorados: comando na legenda, visualização única, privado, bot, vídeo longo, arquivo enorme, recurso desligado.
  const before = downloads;
  clock += 10_000;
  assert.equal(await automation.handle(sock, photo({ caption: '!s' }), ctx({ body: '!s' })), false);
  assert.equal(await automation.handle(sock, { key: { id: nextId() }, message: { viewOnceMessageV2: { message: { imageMessage: { mimetype: 'image/png' } } } } }, ctx()), false);
  assert.equal(await automation.handle(sock, photo(), ctx({ isGroup: false, jid: FRIEND })), false);
  assert.equal(await automation.handle(sock, { ...photo(), key: { id: nextId(), fromMe: true } }, ctx()), false);
  assert.equal(await automation.handle(sock, { key: { id: nextId() }, message: { videoMessage: { seconds: 31, fileLength: 1000 } } }, ctx()), false);
  assert.equal(await automation.handle(sock, photo({ fileLength: 9 * 1024 * 1024 }), ctx()), false);
  assert.equal(await automation.handle(sock, photo(), ctx({ user: { muted: 1 } })), false);
  enabled.clear();
  assert.equal(await automation.handle(sock, photo(), ctx()), false);
  await settle();
  assert.equal(downloads, before);
});

test('Auto Figurinha: vídeo, limite por grupo, fila cheia e falha silenciosa', async t => {
  const { sent, sock, directory } = bench(t);
  const jobs = [], logs = [], image = await webp();
  let clock = 5_000_000, seconds, fail = false, accept = true;
  const automation = createStickerAutomation({
    enabled: () => true, prefix: () => '!', now: () => clock, temporaryRoot: directory, settings: () => null,
    download: async () => { if (fail) throw Object.assign(Error('rede'), { code: 'NETWORK' }); return image; },
    renderVideo: async (input, output, info) => { seconds = info.seconds; fs.writeFileSync(output, image); },
    limiter: { run: task => { if (!accept) return false; jobs.push(task()); return true; } }, log: data => logs.push(data),
  });
  const clip = (duration = 12) => ({ key: { id: nextId() }, message: { videoMessage: { seconds: duration, fileLength: 2000, gifPlayback: true } } });
  const from = index => ({ jid: GROUP, sender: `55119999000${String(index).padStart(2, '0')}@s.whatsapp.net`, pushName: 'P' + index, isGroup: true, body: '', user: {}, groupName: 'Lobos da Lua' });
  const settle = () => Promise.all(jobs.splice(0));

  assert.equal(await automation.handle(sock, clip(30), from(0)), true);
  await settle();
  assert.equal(seconds, 30);
  assert.equal(sent.length, 1);
  for (let index = 1; index < 8; index++) assert.equal(await automation.handle(sock, clip(), from(index)), true);
  assert.equal(await automation.handle(sock, clip(), from(9)), false, '8 figurinhas por minuto em cada grupo');
  clock += 61_000;
  assert.equal(await automation.handle(sock, clip(), from(9)), true);
  await settle();
  accept = false;
  assert.equal(await automation.handle(sock, clip(), from(10)), false, 'fila cheia descarta sem erro');
  accept = true;
  fail = true;
  clock += 61_000;
  const total = sent.length;
  assert.equal(await automation.handle(sock, clip(), from(11)), true);
  await settle();
  assert.equal(sent.length, total, 'falha não envia nada');
  assert.deepEqual(logs.at(-1), { component: 'autofigurinha', code: 'NETWORK' });
  assert.deepEqual(fs.readdirSync(directory), []);
  const limiter = createLimiter({ concurrent: 1, waiting: 1 });
  const order = [];
  let release;
  assert.equal(limiter.run(() => new Promise(resolve => { release = resolve; }).then(() => order.push('a'))), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(limiter.run(async () => order.push('b')), true);
  assert.equal(limiter.run(async () => order.push('c')), false);
  release();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(order, ['a', 'b']);
  assert.equal(limiter.pending, 0);
});

test('figurinha de som toca no grupo certo, com intervalo e só para figurinhas cadastradas', async t => {
  const { api } = database(t);
  const { sent, sock } = bench(t);
  const sounds = createSounds(api), audio = Buffer.from('OggS-som'), enabled = new Set(['figurinhasom']);
  let clock = 9_000_000;
  sounds.add(GROUP, USER, 'risada', audio, 2);
  sounds.bind(GROUP, USER, 'risada', HASH);
  const automation = createStickerAutomation({ enabled: (jid, id) => enabled.has(id), now: () => clock, sounds: () => sounds, log: () => {} });
  const sticker = (hash = HASH, extra = {}) => ({ key: { id: nextId() }, message: { stickerMessage: { fileSha256: hash, ...extra } } });
  const ctx = (extra = {}) => ({ jid: GROUP, sender: USER, pushName: 'Luna', isGroup: true, body: '', user: {}, ...extra });

  const message = sticker();
  assert.equal(await automation.handle(sock, message, ctx()), true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(sent[0].payload, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true });
  assert.equal(sent[0].options.quoted, message);
  assert.equal(await automation.handle(sock, sticker(OTHER_HASH), ctx()), false, 'figurinha comum não toca nada');
  assert.equal(await automation.handle(sock, sticker(), ctx({ sender: FRIEND })), false, 'intervalo do grupo');
  clock += 4_500;
  assert.equal(await automation.handle(sock, sticker(), ctx()), false, 'intervalo da pessoa');
  assert.equal(await automation.handle(sock, sticker(), ctx({ sender: FRIEND })), true);
  clock += 20_000;
  assert.equal(await automation.handle(sock, sticker(), ctx({ jid: OTHER })), false, 'outro grupo não tem o vínculo');
  assert.equal(await automation.handle(sock, { ...sticker(), key: { id: nextId(), fromMe: true } }, ctx()), false, 'o próprio bot nunca dispara');
  enabled.clear();
  assert.equal(await automation.handle(sock, sticker(), ctx()), false);
  enabled.add('figurinhasom');
  assert.equal(await automation.handle(sock, sticker(null), ctx()), false, 'sem hash da figurinha');
  assert.equal(sounds.list(GROUP)[0].plays, 2);
  assert.equal(hashOf(HASH), HASH.toString('hex'));
  assert.equal(hashOf(HASH.toString('base64')), HASH.toString('hex'));
  assert.equal(hashOf(Buffer.alloc(5)), null);
  assert.equal(hashOf(null), null);
});

test('!roubar assina a figurinha com AUTOR|NOME sem recomprimir o conteúdo', async t => {
  const { sent, sock } = bench(t);
  const original = setStickerMetadata(await webp(), { packname: 'Pacote original', author: 'Autor original', emojis: ['🐺'] });
  const handlers = createStudioHandlers({ download: async (node, type) => { assert.equal(type, 'stickerMessage'); return original; }, settings: () => ({ get: () => null }) });
  const sticker = { stickerMessage: { fileSha256: HASH } };
  const steal = (args, extra = {}) => handlers.steal(sock, context(quoted(sticker, '!roubar'), args, extra));
  const frames = buffer => require('../src/media/webp-exif').listChunks(buffer).filter(chunk => ['VP8 ', 'VP8L', 'ALPH', 'ANMF'].includes(chunk.type)).map(chunk => chunk.data.toString('hex'));

  await steal([`${AUTHOR}|${NAME}`]);
  let meta = readStickerMetadata(sent.at(-1).payload.sticker);
  assert.equal(meta.author, AUTHOR);
  assert.equal(meta.packname, NAME);
  assert.deepEqual(meta.emojis, ['🐺']);
  assert.deepEqual(frames(sent.at(-1).payload.sticker), frames(original), 'a imagem é a mesma, só o texto mudou');
  assert.ok(sent.at(-1).options.quoted);
  // Os mesmos textos separados em palavras pelo WhatsApp continuam iguais.
  await steal(`${AUTHOR} | ${NAME}`.split(' '));
  meta = readStickerMetadata(sent.at(-1).payload.sticker);
  assert.deepEqual([meta.author, meta.packname], [AUTHOR, NAME]);
  // Só autor mantém o nome original; só nome mantém o autor original.
  await steal(['Luna']);
  meta = readStickerMetadata(sent.at(-1).payload.sticker);
  assert.deepEqual([meta.author, meta.packname], ['Luna', 'Pacote original']);
  await steal(['|Novo', 'pacote']);
  meta = readStickerMetadata(sent.at(-1).payload.sticker);
  assert.deepEqual([meta.author, meta.packname], ['Autor original', 'Novo pacote']);
  // Marcadores funcionam no texto do ladrão.
  await steal(['por', '#nomedele#|#nomegp#']);
  meta = readStickerMetadata(sent.at(-1).payload.sticker);
  assert.deepEqual([meta.author, meta.packname], ['por Luna', 'Lobos da Lua']);
  // Sem texto: legenda do grupo (ou o padrão).
  await steal([]);
  meta = readStickerMetadata(sent.at(-1).payload.sticker);
  assert.deepEqual([meta.author, meta.packname], ['by: ' + DEVELOPER, 'Lobos da Lua\nsolicitado por Luna']);
  // Sem figurinha respondida, grande demais ou inválida: aviso curto, nunca um erro cru.
  const total = sent.length;
  await handlers.steal(sock, context({ conversation: '!roubar a|b' }, ['a|b']));
  assert.match(sent.at(-1).payload.text, /Responda a uma figurinha/);
  const huge = createStudioHandlers({ download: async () => Buffer.alloc(2 * 1024 * 1024 + 1), settings: () => ({ get: () => null }) });
  await huge.steal(sock, context(quoted(sticker), ['a|b']));
  assert.match(sent.at(-1).payload.text, /grande demais/);
  const broken = createStudioHandlers({ download: async () => Buffer.from('não é webp'), settings: () => ({ get: () => null }) });
  await broken.steal(sock, context(quoted(sticker), ['a|b']));
  assert.match(sent.at(-1).payload.text, /Não consegui ler/);
  const crashed = createStudioHandlers({ download: async () => { throw Error('SQLITE_IOERR interno'); }, settings: () => ({ get: () => null }) });
  await crashed.steal(sock, context(quoted(sticker), ['a|b']));
  assert.ok(!sent.at(-1).payload.text.includes('SQLITE_IOERR'));
  assert.equal(sent.length, total + 4);
});

test('!legendafig: só administradores mudam, qualquer um vê, e o grupo volta ao padrão', async t => {
  const { sent, sock } = bench(t);
  const { api } = database(t);
  const store = createStickerSettings(api);
  const handlers = createStudioHandlers({ settings: () => store, prefix: () => '#' });
  const say = (args, extra) => handlers.caption(sock, context({ conversation: '#legendafig' }, args, extra));

  await say([]);
  assert.match(sent.at(-1).payload.text, /LEGENDA DO GRUPO/);
  assert.ok(sent.at(-1).payload.text.includes('Lobos da Lua'));
  assert.ok(sent.at(-1).payload.text.includes('*#legendafig* `nome TEXTO`') && !sent.at(-1).payload.text.includes('!legendafig'));
  await say(['nome', 'Matilha', '#nomegp#'], { senderLevel: 0 });
  assert.match(sent.at(-1).payload.text, /administradores/);
  assert.equal(store.get(GROUP), null);
  await say(['nome', 'Matilha', '#nomegp#\\nde', '#nomedele#']);
  assert.equal(store.get(GROUP).pack, 'Matilha #nomegp#\nde #nomedele#');
  assert.match(sent.at(-1).payload.text, /Matilha Lobos da Lua/);
  await say(['autor', `by:`, AUTHOR]);
  assert.equal(store.get(GROUP).author, `by: ${AUTHOR}`);
  assert.ok(sent.at(-1).payload.text.includes(AUTHOR));
  await say(['autor']);
  assert.match(sent.at(-1).payload.text, /Use #legendafig autor TEXTO/);
  await say(['nome', 'x'.repeat(300)]);
  assert.match(sent.at(-1).payload.text, /no máximo/);
  await say(['voar']);
  assert.match(sent.at(-1).payload.text, /Use #legendafig/);
  await say(['padrao']);
  assert.equal(store.get(GROUP), null);
  await handlers.caption(sock, context({ conversation: '#legendafig nome x' }, ['nome', 'x'], { isGroup: false, jid: USER }));
  assert.match(sent.at(-1).payload.text, /dentro do grupo/);
});

test('!figsom: criar a partir de áudio ou vídeo, vincular, ouvir e remover com permissões', async t => {
  const { api } = database(t);
  const { sent, sock, directory } = bench(t);
  const library = createSounds(api), audio = Buffer.from('OggS-opus');
  const downloaded = [];
  const handlers = createStudioHandlers({
    prefix: () => '#', temporaryRoot: directory, sounds: () => library,
    download: async (node, type) => { downloaded.push(type); return Buffer.from('entrada'); },
    voice: async (input, output, { seconds }) => { assert.equal(seconds, 20); assert.equal(fs.readFileSync(input, 'utf8'), 'entrada'); return { audio, seconds: 4.2 }; },
  });
  const say = (message, args, extra) => handlers.sound(sock, context(message, args, extra));
  const text = () => sent.at(-1).payload.text;

  await say({ conversation: '#figsom' }, []);
  assert.match(text(), /Nenhum som criado ainda/);
  await say(quoted({ audioMessage: { seconds: 4 } }), ['criar', 'Risada Boa'], { senderLevel: 0 });
  assert.match(text(), /Só administradores/);
  await say({ conversation: '#figsom criar x' }, ['criar', 'risada']);
  assert.match(text(), /Responda a um áudio/);
  await say(quoted({ audioMessage: { seconds: 21 } }), ['criar', 'longo']);
  assert.match(text(), /limite é `20s`/);
  await say(quoted({ audioMessage: { seconds: 4 } }), ['criar']);
  assert.match(text(), /Responda a um áudio/);
  await say(quoted({ audioMessage: { seconds: 4 } }), ['criar', 'Risada Boa']);
  assert.match(text(), /SOM CRIADO/);
  assert.match(text(), /risada-boa/);
  await say(quoted({ videoMessage: { seconds: 6 } }), ['criar', 'trilha']);
  assert.deepEqual(downloaded, ['audioMessage', 'videoMessage']);
  assert.deepEqual(fs.readdirSync(directory), [], 'sem arquivos temporários');
  await say(quoted({ audioMessage: { seconds: 4 } }), ['criar', 'trilha']);
  assert.match(text(), /Já existe/);

  const sticker = { stickerMessage: { fileSha256: HASH } };
  await say(quoted(sticker), ['vincular', 'risada-boa'], { senderLevel: 0 });
  assert.match(text(), /Só administradores/);
  await say(quoted(sticker), ['vincular', 'risada-boa']);
  assert.match(text(), /FIGURINHA COM SOM/);
  assert.equal(library.play(GROUP, HASH).name, 'risada-boa');
  await say(quoted(sticker), ['vincular', 'trilha']);
  assert.match(text(), /Antes ela tocava risada-boa/);
  await say({ conversation: '#figsom vincular x' }, ['vincular', 'trilha']);
  assert.match(text(), /Responda a uma figurinha/);
  await say(quoted(sticker), ['vincular']);
  assert.match(text(), /Use #figsom vincular NOME/);
  await say({ conversation: 'x' }, []);
  assert.match(text(), /risada-boa/);
  assert.match(text(), /trilha/);

  await say({ conversation: 'x' }, ['ouvir', 'risada-boa']);
  assert.deepEqual(sent.at(-1).payload, { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true });
  await say({ conversation: 'x' }, ['ouvir', 'fantasma']);
  assert.match(text(), /Não existe um som/);
  await say(quoted(sticker), ['desvincular']);
  assert.match(text(), /não toca mais \*trilha\*/);
  await say(quoted(sticker), ['desvincular']);
  assert.match(text(), /não está vinculada/);
  await say({ conversation: 'x' }, ['remover', 'trilha'], { senderLevel: 0 });
  assert.match(text(), /Só administradores/);
  await say({ conversation: 'x' }, ['remover', 'trilha']);
  assert.match(text(), /TRILHA|trilha/);
  await say({ conversation: 'x' }, ['dançar']);
  assert.match(text(), /Use #figsom/);
  await say({ conversation: 'x' }, [], { isGroup: false, jid: USER });
  assert.match(text(), /dentro dos grupos/);
  const broken = createStudioHandlers({ sounds: () => { throw Error('SQLITE_CORRUPT interno'); } });
  await broken.sound(sock, context({ conversation: 'x' }, []));
  assert.ok(!text().includes('SQLITE_CORRUPT'));
});

test('registro: três comandos na categoria figurinhas e dois recursos por grupo', () => {
  const defined = [];
  register(definition => defined.push(definition));
  assert.deepEqual(defined.map(item => item.name), ['roubar', 'legendafig', 'figsom']);
  assert.ok(defined.every(item => item.category === 'figurinhas' && typeof item.handler === 'function'));
  const interval = global.setInterval;
  global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  const registry = require('../src/core/commandRegistry').registry;
  assert.equal(registry.get('furtar').name, 'roubar');
  assert.equal(registry.get('somfig').name, 'figsom');
  assert.equal(require('../src/menus/catalog').categoryOf(registry.get('roubar')), 'figurinhas');
  const features = require('../src/activations/registry');
  assert.equal(features.feature('autofigurinha').default, false, 'Auto Figurinha só liga quando o admin pedir');
  assert.equal(features.feature('autofig').id, 'autofigurinha');
  assert.equal(features.feature('figurinhasom').default, true);
  assert.equal(features.feature('autofigurinha').bulkSafe, false);
});

test('!s com vídeo repassa a duração e avisa quando passa de 30 segundos', async t => {
  const { sent, sock, directory } = bench(t);
  const calls = [];
  const handlers = createStickerHandlers({
    temporaryRoot: directory, download: async () => Buffer.from('video'),
    convertVideo: async (input, output, animated, info) => { calls.push(info); fs.writeFileSync(output, await webp()); return { seconds: 30, truncated: info.seconds > 30 }; },
  });
  const clip = seconds => ({ key: { id: nextId() }, message: quoted({ videoMessage: { seconds } }, '!s'), pushName: 'Luna' });
  await handlers.criarSticker(sock, { jid: GROUP, args: [], pushName: 'Luna', msg: clip(25) });
  await handlers.criarSticker(sock, { jid: GROUP, args: [], pushName: 'Luna', msg: clip(75) });
  assert.deepEqual(calls, [{ seconds: 25 }, { seconds: 75 }]);
  assert.equal(sent.filter(item => item.payload.sticker).length, 2);
  assert.match(sent.at(-1).payload.text, /passa de 30 segundos/);
  assert.ok(!sent.some((item, index) => index < sent.length - 1 && /passa de 30/.test(item.payload.text || '')));
});
