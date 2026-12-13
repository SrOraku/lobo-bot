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

test('registro: sete comandos na categoria figurinhas e três recursos por grupo', () => {
  const defined = [];
  register(definition => defined.push(definition));
  assert.deepEqual(defined.map(item => item.name), ['roubar', 'legendafig', 'figsom', 'figefeito', 'figlote', 'guardarfig', 'figbib']);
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
  assert.equal(features.feature('figbibgrupo').default, true, 'membros guardam na coleção do grupo, salvo se o admin desligar');
  assert.equal(features.feature('colecaogrupo').id, 'figbibgrupo');
  assert.equal(registry.get('figbibgrupo').category, 'figurinhas', 'o liga/desliga fica no menu de figurinhas, sem crescer o !menu adm');
  for (const [alias, name] of [['efeitofig', 'figefeito'], ['lotefig', 'figlote'], ['salvarfig', 'guardarfig'], ['minhasfigs', 'figbib'], ['efeitofoto', 'fotoefeito'], ['resize', 'redimensionar'], ['thumb', 'capa'], ['togif', 'criargif'], ['comprimir', 'compactar'], ['frame', 'extrairframe']])
    assert.equal(registry.get(alias).name, name, alias);
  for (const name of ['fotoefeito', 'redimensionar', 'moldura', 'capa', 'avatar', 'criargif', 'compactar', 'extrairframe'])
    assert.equal(registry.get(name).category, 'midia', name);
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

// ── Fase G: estúdio e biblioteca de figurinhas, estúdio multimídia ──
const fx = require('../src/media/effects');
const { chain } = require('../src/media/sticker-video');
const { createLibrary, LIMITS, MAX_STICKER_BYTES: LIBRARY_MAX } = require('../src/stickers/library');
const { createMediaStudio } = require('../src/commands/media-studio');
const { createHash } = require('node:crypto');

const sha = bytes => createHash('sha256').update(bytes).digest();
const halves = (width = 320, height = 200) => sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
  .composite([{ input: { create: { width: width / 2, height, channels: 3, background: '#0000ff' } }, left: width / 2, top: 0 }]).jpeg({ quality: 95 }).toBuffer();
const cutout = () => sharp(Buffer.from('<svg width="300" height="300" xmlns="http://www.w3.org/2000/svg"><circle cx="150" cy="150" r="100" fill="#e0a030"/></svg>')).png().toBuffer();
const scenery = () => sharp({ create: { width: 640, height: 420, channels: 3, background: '#5a8fbf' } })
  .composite([{ input: Buffer.from('<svg width="640" height="420" xmlns="http://www.w3.org/2000/svg"><rect y="260" width="640" height="160" fill="#3d7a3d"/><circle cx="480" cy="110" r="60" fill="#ffd34d"/></svg>') }]).jpeg().toBuffer();
async function animation(colors, delay = 80, size = 64) {
  const frames = await Promise.all(colors.map(color => sharp({ create: { width: size, height: size, channels: 4, background: color } }).png().toBuffer()));
  return sharp(frames, { join: { animated: true } }).webp({ delay: colors.map(() => delay), loop: 0 }).toBuffer();
}
async function pixelAt(image, x, y, options = {}) {
  const { data, info } = await sharp(image, options).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * 4;
  return { r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] };
}
async function clip(directory, seconds = 2, name = 'clip.mp4') {
  const ffmpeg = require('fluent-ffmpeg');
  ffmpeg.setFfmpegPath(require('@ffmpeg-installer/ffmpeg').path);
  const file = path.join(directory, name);
  await run(ffmpeg().input('testsrc=size=320x240:rate=15').inputFormat('lavfi').inputOptions(['-t', String(seconds)]).outputOptions(['-pix_fmt', 'yuv420p']), file);
  return file;
}
// Texto sem a formatação do WhatsApp (*negrito*, `mono`, _itálico_) para comparar só o conteúdo.
const texts = sent => sent.filter(item => item.payload.text).map(item => item.payload.text.replace(/[*`_]/gu, ''));
const media = sent => sent.filter(item => !item.payload.react && !item.payload.text);

test('Fase G: efeitos validam opção, cor e apelidos antes de baixar qualquer mídia', () => {
  assert.deepEqual(fx.parseEffect(['neon']), { id: 'neon', option: fx.COLORS.ciano });
  assert.deepEqual(fx.parseEffect(['Contorno', 'preto']), { id: 'contorno', option: '#111111' });
  assert.equal(fx.parseEffect(['neon', '#F0A']).option, '#ff00aa');
  assert.equal(fx.parseEffect(['lento']).option, 0.5);
  assert.equal(fx.parseEffect(['rapido']).option, 2);
  assert.equal(fx.parseEffect(['velocidade', '1,5x']).option, 1.5);
  assert.equal(fx.parseEffect(['pixel', '12']).option, 12);
  assert.equal(fx.parseEffect(['desfocar']).id, 'blur');
  assert.equal(fx.parseEffect(['zoom']).option, 'auto');
  assert.equal(fx.parseEffect(['espelho', 'vertical']).option, 'vertical');
  assert.equal(fx.parseEffect(['colorir', 'PB']).option, 'pb');
  assert.equal(fx.parseEffect(['colorir', 'sépia']).option, 'sepia');
  assert.equal(fx.parseEffect(['qualidade']).option, 'leve');
  for (const bad of [['brilhar'], ['pixel', '99'], ['blur', 'muito'], ['velocidade', '9'], ['zoom', '1'], ['colorir'], ['colorir', 'furta-cor'], ['qualidade', 'ultra'], []])
    assert.throws(() => fx.parseEffect(bad), error => /^EFFECT_/.test(error.code), bad.join(' '));
  assert.equal(fx.describeEffect(fx.parseEffect(['velocidade', '2'])), 'velocidade 2x');
  assert.equal(fx.describeEffect(fx.parseEffect(['reverso'])), 'reverso');
});

test('Fase G: figurinha estática com efeitos de verdade (sharp), sempre 512x512 e dentro do limite', async () => {
  const shape = await cutout(), photo = await halves();
  for (const name of ['neon', 'contorno', 'pixel', 'blur 10', 'espelho', 'espelho vertical', 'zoom', 'zoom 2', 'colorir pb', 'colorir sepia', 'colorir negativo', 'colorir rosa', 'qualidade alta']) {
    for (const source of [shape, photo]) {
      const webp = await fx.staticSticker(source, fx.parseEffect(name.split(' ')));
      const meta = await sharp(webp).metadata();
      assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 512, 512], name);
      assert.ok(webp.length <= 100 * 1024, name + ': ' + webp.length);
    }
  }
  // Contorno: a primeira parte visível de cima para baixo é a borda branca; o fundo continua transparente.
  const outlined = await fx.staticSticker(shape, fx.parseEffect(['contorno']));
  const { data } = await sharp(outlined).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const top = [...Array(512).keys()].find(y => data[(y * 512 + 256) * 4 + 3] > 200);
  const edge = data.subarray((top * 512 + 256) * 4, (top * 512 + 256) * 4 + 4);
  assert.ok(edge[0] > 220 && edge[1] > 220 && edge[2] > 220, 'borda branca: ' + [...edge]);
  assert.equal((await pixelAt(outlined, 5, 5)).a, 0);
  // Espelho: o vermelho (esquerda) vai para a direita.
  const mirrored = await fx.staticSticker(photo, fx.parseEffect(['espelho']));
  const left = await pixelAt(mirrored, 40, 256), right = await pixelAt(mirrored, 470, 256);
  assert.ok(left.b > 180 && left.r < 80 && right.r > 180 && right.b < 80, JSON.stringify({ left, right }));
  // Preto e branco e negativo mexem só na cor.
  const gray = await pixelAt(await fx.staticSticker(photo, fx.parseEffect(['colorir', 'pb'])), 40, 256);
  assert.ok(Math.abs(gray.r - gray.g) < 8 && Math.abs(gray.g - gray.b) < 8, JSON.stringify(gray));
  const negative = await pixelAt(await fx.staticSticker(photo, fx.parseEffect(['colorir', 'negativo'])), 40, 256);
  assert.ok(negative.r < 80 && negative.g > 180 && negative.b > 180, JSON.stringify(negative));
  // Neon numa foto: fundo escuro com traços coloridos nas bordas.
  const neon = await fx.staticSticker(await scenery(), fx.parseEffect(['neon', 'rosa']));
  const dark = await pixelAt(neon, 100, 200);
  assert.ok(dark.r < 40 && dark.g < 40 && dark.b < 50 && dark.a > 200, 'fundo escuro: ' + JSON.stringify(dark));
  // Qualidade leve gera um arquivo menor que a alta.
  const noise = await sharp(Buffer.from(Array.from({ length: 256 * 256 * 3 }, (_, i) => (i * 2654435761) % 251)), { raw: { width: 256, height: 256, channels: 3 } }).png().toBuffer();
  const high = await fx.staticSticker(noise, fx.parseEffect(['qualidade', 'alta'])), light = await fx.staticSticker(noise, fx.parseEffect(['qualidade', 'leve']));
  assert.ok(light.length < high.length, `${light.length} < ${high.length}`);
  await assert.rejects(fx.staticSticker(shape, fx.parseEffect(['reverso'])), error => error.code === 'EFFECT_MOTION');
});

test('Fase G: figurinha animada — reverso, velocidade, cor quadro a quadro e limite de quadros', async () => {
  const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffff00'], anim = await animation(colors);
  const reversed = await fx.animatedSticker(anim, fx.parseEffect(['reverso']));
  const meta = await sharp(reversed, { animated: true }).metadata();
  assert.equal(meta.pages, 4);
  const first = await pixelAt(reversed, 256, 256, { page: 0 });
  assert.ok(first.r > 200 && first.g > 200 && first.b < 60, 'primeiro quadro agora é o amarelo: ' + JSON.stringify(first));
  assert.ok(readStickerMetadata(reversed).animated);
  assert.deepEqual((await sharp(await fx.animatedSticker(anim, fx.parseEffect(['velocidade', '2'])), { animated: true }).metadata()).delay, [40, 40, 40, 40]);
  assert.deepEqual((await sharp(await fx.animatedSticker(anim, fx.parseEffect(['lento'])), { animated: true }).metadata()).delay, [160, 160, 160, 160]);
  // Rápido demais: quadros abaixo de 20 ms são juntados, sem perder o ritmo total.
  assert.deepEqual(fx.retime(['a', 'b', 'c', 'd'], [30, 30, 30, 30], 4), { frames: ['a', 'c'], delays: [20, 20] });
  assert.deepEqual(fx.retime(['a', 'b'], [100, 100], 0.5), { frames: ['a', 'b'], delays: [200, 200] });
  const tinted = await fx.animatedSticker(anim, fx.parseEffect(['colorir', 'pb']));
  const gray = await pixelAt(tinted, 256, 256, { page: 2 });
  assert.ok(Math.abs(gray.r - gray.b) < 8, JSON.stringify(gray));
  assert.equal((await sharp(await fx.animatedSticker(anim, fx.parseEffect(['zoom'])), { animated: true }).metadata()).pages, 4);
  const long = await animation(Array.from({ length: fx.MAX_FRAMES + 1 }, (_, i) => (i % 2 ? '#000000' : '#ffffff')), 40, 16);
  await assert.rejects(fx.animatedSticker(long, fx.parseEffect(['reverso'])), error => error.code === 'EFFECT_FRAMES');
});

test('Fase G: vídeo com efeitos no FFmpeg de verdade, filtros na ordem certa e degrau inicial', async t => {
  const { directory } = bench(t);
  assert.equal(chain({ fps: 15, size: 512 }), 'fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:-1:-1:color=0x00000000');
  assert.equal(chain({ fps: 12, size: 448 }, { before: 'hflip', middle: 'boxblur=4:1', after: 'reverse' }),
    'hflip,fps=12,scale=448:448:force_original_aspect_ratio=decrease,boxblur=4:1,pad=448:448:-1:-1:color=0x00000000,reverse');
  const calls = [];
  await renderStickerVideo('in', path.join(directory, 'x.webp'), { seconds: 2, ladderStart: 4, filters: { before: 'vflip' }, encoder: async (input, output, step) => { calls.push(step); fs.writeFileSync(output, Buffer.alloc(10)); } });
  assert.deepEqual([calls[0].fps, calls[0].filters], [LADDER[4].fps, { before: 'vflip' }]);
  calls.length = 0;
  await renderStickerVideo('in', path.join(directory, 'y.webp'), { seconds: 2, encoder: async (input, output, step) => { calls.push(step); fs.writeFileSync(output, Buffer.alloc(10)); } });
  assert.ok(!('filters' in calls[0]), 'sem efeito, o !s continua igual');
  assert.equal(fx.videoFilters(fx.parseEffect(['reverso'])).maxSeconds, 10);
  assert.equal(fx.videoFilters(fx.parseEffect(['lento'])).maxSeconds, 15);
  assert.equal(fx.videoFilters(fx.parseEffect(['velocidade', '4'])).maxSeconds, 60);
  const video = await clip(directory, 2);
  const frames = {};
  for (const name of ['reverso', 'velocidade 2', 'neon rosa', 'espelho', 'blur 8', 'pixel 8', 'zoom 2', 'colorir sepia', 'colorir verde', 'contorno', 'qualidade leve']) {
    const output = path.join(directory, 'fx.webp');
    const rendered = await fx.videoSticker(video, output, fx.parseEffect(name.split(' ')), { seconds: 2 });
    const meta = readStickerMetadata(fs.readFileSync(output));
    assert.ok(meta.animated && meta.frames >= 2, name + ': ' + meta.frames);
    assert.ok(rendered.bytes <= BUDGET_BYTES, name);
    frames[name] = meta.frames;
  }
  assert.ok(frames['velocidade 2'] < frames.reverso, 'acelerado tem metade dos quadros: ' + JSON.stringify(frames));
});

test('Fase G: estúdio multimídia — redimensionar, moldura, capa, avatar e efeito na foto', async () => {
  const photo = await halves(), dims = async result => { const meta = await sharp(result.image).metadata(); return [meta.width, meta.height, result.mimetype]; };
  assert.deepEqual(await dims(await fx.resizeImage(photo, ['quadrado'])), [1080, 1080, 'image/jpeg']);
  assert.deepEqual(await dims(await fx.resizeImage(photo, ['50%'])), [160, 100, 'image/jpeg']);
  assert.deepEqual(await dims(await fx.resizeImage(photo, ['800'])), [800, 500, 'image/jpeg']);
  assert.deepEqual(await dims(await fx.resizeImage(photo, ['300x300'])), [300, 300, 'image/jpeg']);
  const story = await fx.resizeImage(photo, ['story', 'inteira']);
  assert.deepEqual(await dims(story), [1080, 1920, 'image/jpeg']);
  assert.ok((await pixelAt(story.image, 20, 960)).r > 150, 'foto inteira no meio');
  assert.equal((await fx.resizeImage(await cutout(), ['quadrado'])).mimetype, 'image/png', 'transparência mantida');
  for (const bad of [[], ['5%'], ['99999x10'], ['abc'], ['10x10']]) await assert.rejects(fx.resizeImage(photo, bad), error => error.code === 'EFFECT_OPTION', bad.join(' '));
  const plain = await dims(await fx.frameImage(photo, []));
  assert.ok(plain[0] > 320 && plain[1] > 200 && plain[0] - 320 === plain[1] - 200);
  const polaroid = await dims(await fx.frameImage(photo, ['polaroid', '<b>Férias</b>', '&', 'amigos']));
  assert.ok(polaroid[1] - 200 > polaroid[0] - 320, 'polaroid tem a borda de baixo maior');
  assert.equal((await fx.frameImage(photo, ['neon', 'roxo'])).mimetype, 'image/jpeg');
  assert.deepEqual(await dims(await fx.coverImage(photo, 'Noite de jogos | sábado <20h>')), [1280, 720, 'image/jpeg']);
  await assert.rejects(fx.coverImage(photo, ' | só subtítulo'), error => error.code === 'EFFECT_OPTION');
  assert.deepEqual(await dims(await fx.avatarImage(photo, [])), [640, 640, 'image/jpeg']);
  const round = await fx.avatarImage(photo, ['redondo', 'dourado']);
  assert.equal(round.mimetype, 'image/png');
  assert.equal((await pixelAt(round.image, 3, 3)).a, 0, 'canto transparente');
  assert.equal((await pixelAt(round.image, 320, 320)).a, 255);
  const ring = await pixelAt(round.image, 320, 12);
  assert.ok(ring.r > 200 && ring.g > 150 && ring.b < 120, 'aro dourado: ' + JSON.stringify(ring));
  const neon = await fx.photoEffect(await scenery(), fx.parseEffect(['neon']));
  assert.equal(neon.mimetype, 'image/jpeg');
  await assert.rejects(fx.photoEffect(photo, fx.parseEffect(['qualidade'])), error => error.code === 'EFFECT_OPTION');
  await assert.rejects(fx.photoEffect(photo, fx.parseEffect(['reverso'])), error => error.code === 'EFFECT_MOTION');
});

test('Fase G: GIF, vídeo compactado e quadro do vídeo com o FFmpeg de verdade', async t => {
  const { directory } = bench(t);
  const video = await clip(directory, 3);
  const isMp4 = file => fs.readFileSync(file).toString('latin1', 4, 8) === 'ftyp';
  const gif = path.join(directory, 'g.mp4');
  assert.deepEqual(await fx.videoToGif(video, gif, { seconds: 3 }), { seconds: 3, truncated: false });
  assert.ok(isMp4(gif));
  assert.equal((await fx.videoToGif(video, path.join(directory, 'g2.mp4'), { seconds: 25 })).truncated, true);
  const fromSticker = path.join(directory, 'g3.mp4');
  assert.ok(Math.abs((await fx.animatedToGif(await animation(['#ff0000', '#00ff00', '#0000ff'], 100), fromSticker)).seconds - 0.3) < 0.01);
  assert.ok(isMp4(fromSticker));
  const small = path.join(directory, 'c.mp4');
  const sizes = await fx.compressVideo(video, small, { level: 'leve', seconds: 3 });
  assert.ok(sizes.before > 0 && sizes.after > 0 && isMp4(small));
  await assert.rejects(fx.compressVideo(video, small, { level: 'ultra' }), error => error.code === 'EFFECT_OPTION');
  await assert.rejects(fx.compressVideo(video, small, { seconds: 999 }), error => error.code === 'EFFECT_LONG');
  const still = await fx.extractFrame(video, path.join(directory, 'f.jpg'), { second: 1, seconds: 3 });
  assert.deepEqual([still.second, (await sharp(still.image).metadata()).width], [1, 320]);
  assert.equal((await fx.extractFrame(video, path.join(directory, 'f2.jpg'), { seconds: 3 })).second, 1, 'sem segundo: um quadro do começo');
  await assert.rejects(fx.extractFrame(video, path.join(directory, 'f3.jpg'), { second: 9, seconds: 3 }), error => error.code === 'EFFECT_RANGE');
  await assert.rejects(fx.extractFrame(video, path.join(directory, 'f4.jpg'), { second: 9 }), error => error.code === 'EFFECT_RANGE');
  assert.deepEqual([fx.parseSecond('1:20'), fx.parseSecond('2,5'), fx.parseSecond('7s'), fx.parseSecond('')], [80, 2.5, 7, null]);
  assert.throws(() => fx.parseSecond('ontem'), error => error.code === 'EFFECT_OPTION');
});

test('Fase G: biblioteca — duplicatas, isolamento, permissões, limites, favoritos e ranking', t => {
  const { api } = database(t);
  let clock = 1000;
  const lib = createLibrary(api, { now: () => ++clock });
  const a = Buffer.from('figurinha-a'), b = Buffer.from('figurinha-b');
  const group = lib.save(GROUP, USER, { scope: 'grupo', collection: 'Memes Bons', tags: ['#Bom-Dia', 'engraçado'], data: a });
  assert.deepEqual([group.duplicate, group.sticker.scope, group.sticker.collection, group.sticker.tags], [false, 'grupo', 'memes-bons', ['bom-dia', 'engracado']]);
  assert.equal(lib.save(GROUP, FRIEND, { scope: 'grupo', data: a }).duplicate, true, 'mesmo hash na mesma coleção');
  assert.equal(lib.has(GROUP, FRIEND, 'grupo', createHash('sha256').update(a).digest('hex')).id, group.sticker.id);
  const mine = lib.save(GROUP, USER, { data: b, collection: 'minhas' });
  assert.equal(lib.save(GROUP, FRIEND, { data: b }).duplicate, false, 'coleções pessoais são separadas');
  assert.equal(mine.sticker.scope, 'pessoal');
  // Isolamento: outro grupo não vê nada; a coleção pessoal de um não aparece para o outro.
  assert.throws(() => lib.use(OTHER, USER, group.sticker.id), error => error.code === 'FIGBIB_MISSING');
  assert.throws(() => lib.use(GROUP, FRIEND, mine.sticker.id), error => error.code === 'FIGBIB_MISSING');
  assert.equal(lib.list(GROUP, FRIEND, { scope: 'pessoal' }).total, 1);
  assert.deepEqual(lib.search(GROUP, FRIEND, 'bom').map(item => item.id), [group.sticker.id]);
  assert.deepEqual(lib.search(GROUP, FRIEND, 'minhas'), []);
  assert.deepEqual(lib.search(GROUP, FRIEND, 'b%m'), [], 'curinga do LIKE não vale como busca');
  assert.throws(() => lib.search(GROUP, USER, '%%'), error => error.code === 'FIGBIB_SEARCH');
  assert.throws(() => lib.search(GROUP, USER, 'a'), error => error.code === 'FIGBIB_SEARCH');
  // Uso, ranking e favoritos.
  assert.equal(lib.use(GROUP, FRIEND, group.sticker.id).uses, 1);
  assert.ok(lib.use(GROUP, FRIEND, group.sticker.id).data.equals(a));
  assert.deepEqual(lib.ranking(GROUP).map(item => [item.id, item.uses]), [[group.sticker.id, 2]]);
  assert.deepEqual(lib.ranking(OTHER), []);
  lib.favorite(GROUP, FRIEND, group.sticker.id);
  lib.favorite(GROUP, FRIEND, group.sticker.id);
  assert.equal(lib.favorites(GROUP, FRIEND).length, 1);
  assert.equal(lib.favorites(OTHER, FRIEND).length, 0);
  // Permissões: na coleção do grupo, quem guardou ou um admin; na pessoal, só o dono.
  assert.throws(() => lib.remove(GROUP, FRIEND, group.sticker.id), error => error.code === 'FIGBIB_PERMISSION');
  assert.throws(() => lib.tag(GROUP, FRIEND, group.sticker.id, ['x']), error => error.code === 'FIGBIB_PERMISSION');
  assert.deepEqual(lib.tag(GROUP, USER, group.sticker.id, ['#festa']).tags, ['festa']);
  assert.equal(lib.move(GROUP, FRIEND, group.sticker.id, 'admins', { admin: true }).collection, 'admins');
  assert.equal(lib.remove(GROUP, FRIEND, group.sticker.id, { admin: true }).id, group.sticker.id);
  assert.equal(lib.favorites(GROUP, FRIEND).length, 0, 'favorito some junto');
  // Pacote, sorteio e apagar a própria coleção.
  assert.deepEqual(lib.pack(GROUP, USER, 'minhas').items.map(item => item.id), [mine.sticker.id]);
  assert.throws(() => lib.pack(GROUP, USER, 'nada'), error => error.code === 'FIGBIB_MISSING');
  assert.throws(() => lib.random(OTHER, USER), error => error.code === 'FIGBIB_EMPTY');
  assert.equal(lib.random(GROUP, USER, { scope: 'pessoal' }).id, mine.sticker.id);
  assert.deepEqual(lib.wipe(GROUP, USER), { removed: 1, favorites: 0 });
  assert.equal(lib.list(GROUP, FRIEND, { scope: 'pessoal' }).total, 1, 'a coleção de outra pessoa continua');
  // Validação e limites de quantidade, espaço e tamanho.
  assert.throws(() => lib.save(GROUP, USER, { data: Buffer.from('x'), collection: '!' }), error => error.code === 'FIGBIB_NAME');
  assert.throws(() => lib.save(GROUP, USER, { data: Buffer.from('x'), tags: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), error => error.code === 'FIGBIB_TAG');
  assert.throws(() => lib.save(GROUP, USER, { data: Buffer.alloc(LIBRARY_MAX + 1) }), error => error.code === 'FIGBIB_SIZE');
  for (let i = 0; i < LIMITS.pessoal.count; i++) lib.save(OTHER, USER, { data: Buffer.from('n' + i) });
  assert.throws(() => lib.save(OTHER, USER, { data: Buffer.from('demais') }), error => error.code === 'FIGBIB_FULL');
  for (let i = 0; i < 6; i++) lib.save(GROUP, USER, { data: Buffer.alloc(LIBRARY_MAX, i + 1) });
  assert.throws(() => lib.save(GROUP, USER, { data: Buffer.from('mais um') }), error => error.code === 'FIGBIB_SPACE');
  assert.equal(lib.overview(GROUP, USER).pessoal.count, 6);
});

test('Fase G: !figefeito, !guardarfig e !figbib pelo WhatsApp', async t => {
  const { api } = database(t);
  const { sent, sock, directory } = bench(t);
  const toggles = new Set(['figbibgrupo']), downloads = [];
  const handlers = createStudioHandlers({
    temporaryRoot: directory, library: () => createLibrary(api), enabled: (jid, id) => toggles.has(id),
    download: async node => { downloads.push(node); return node.bytes; },
  });
  const sticker = await webp(), image = await png();
  const stickerMsg = (bytes = sticker) => quoted({ stickerMessage: { bytes, fileSha256: sha(bytes), fileLength: bytes.length } });
  // !figefeito
  await handlers.effect(sock, context(quoted({ imageMessage: { bytes: image } }), ['contorno', 'rosa']));
  const made = sent.at(-1).payload.sticker;
  assert.equal((await sharp(made).metadata()).width, 512);
  assert.ok(readStickerMetadata(made).packname, 'assinada como o !s');
  await handlers.effect(sock, context(quoted({ conversation: 'oi' }), []));
  assert.match(texts(sent).at(-1), /neon[\s\S]*reverso/);
  await handlers.effect(sock, context(quoted({ imageMessage: { bytes: image } }), ['reverso']));
  assert.match(texts(sent).at(-1), /animadas e vídeos/);
  await handlers.effect(sock, context(quoted({ conversation: 'oi' }), ['neon']));
  assert.match(texts(sent).at(-1), /Responda a uma foto, vídeo ou figurinha/);
  await handlers.effect(sock, context(quoted({ imageMessage: { bytes: image } }), ['brilhar']));
  assert.match(texts(sent).at(-1), /Efeito desconhecido/);
  await handlers.effect(sock, context(quoted({ stickerMessage: { bytes: await animation(['#ff0000', '#00ff00']), isAnimated: true } }), ['reverso']));
  assert.ok(readStickerMetadata(sent.at(-1).payload.sticker).animated);
  // !guardarfig: pessoal por padrão; duplicata reconhecida sem baixar de novo.
  await handlers.keep(sock, context(stickerMsg(), [], { senderLevel: 0 }));
  assert.match(texts(sent).at(-1), /FIGURINHA GUARDADA[\s\S]*#1 • 👤 geral[\s\S]*1\/60/);
  const before = downloads.length;
  await handlers.keep(sock, context(stickerMsg(), [], { senderLevel: 0 }));
  assert.match(texts(sent).at(-1), /JÁ ESTAVA GUARDADA/);
  assert.equal(downloads.length, before);
  await handlers.keep(sock, context(quoted({ imageMessage: { bytes: image } }), []));
  assert.match(texts(sent).at(-1), /Responda a uma figurinha/);
  const other = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#aa3344ff' } }).webp().toBuffer();
  await handlers.keep(sock, context(stickerMsg(other), ['grupo', 'memes', '#bomdia'], { senderLevel: 0, sender: FRIEND }));
  assert.match(texts(sent).at(-1), /#2 • 👥 memes • #bomdia/);
  toggles.delete('figbibgrupo');
  const third = await sharp({ create: { width: 64, height: 64, channels: 4, background: '#1122ffff' } }).webp().toBuffer();
  await handlers.keep(sock, context(stickerMsg(third), ['grupo'], { senderLevel: 0 }));
  assert.match(texts(sent).at(-1), /só administradores guardam/);
  await handlers.keep(sock, context(stickerMsg(third), ['grupo'], { senderLevel: 1 }));
  assert.match(texts(sent).at(-1), /#3 • 👥 geral/);
  await handlers.keep(sock, context(stickerMsg(third), ['grupo'], { jid: USER, isGroup: false }));
  assert.match(texts(sent).at(-1), /dentro dos grupos/);
  // !figbib
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), [], { senderLevel: 0 }));
  assert.match(texts(sent).at(-1), /Sua coleção: 1\/60[\s\S]*Do grupo: 2\/300/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['2'], { sender: FRIEND }));
  assert.ok(sent.at(-1).payload.sticker.equals(other));
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['1'], { sender: FRIEND }));
  assert.match(texts(sent).at(-1), /Não encontrei a figurinha #1/, 'a coleção pessoal é só de quem guardou');
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['1'], { jid: OTHER }));
  assert.match(texts(sent).at(-1), /Não encontrei/, 'outro grupo não vê');
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['ver', 'grupo']));
  assert.match(texts(sent).at(-1), /#3[\s\S]*#2/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['buscar', 'bomdia']));
  assert.match(texts(sent).at(-1), /#2/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['favoritar', '2']));
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['favoritos']));
  assert.match(texts(sent).at(-1), /SEUS FAVORITOS[\s\S]*#2/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['ranking']));
  assert.match(texts(sent).at(-1), /1\. #2 • 👥 memes • #bomdia • ▶️ 1/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['pacote', 'memes']));
  assert.equal(readStickerMetadata(sent.at(-1).payload.sticker).packname, '🐺 memes');
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['remover', '2'], { senderLevel: 0 }));
  assert.match(texts(sent).at(-1), /Só quem guardou/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['remover', '2'], { senderLevel: 1 }));
  assert.match(texts(sent).at(-1), /FIGURINHA REMOVIDA/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['apagartudo']));
  assert.match(texts(sent).at(-1), /apagartudo confirmar/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['apagartudo', 'confirmar']));
  assert.match(texts(sent).at(-1), /1 figurinha\(s\) e 0 favorito/);
  await handlers.shelf(sock, context(quoted({ conversation: 'x' }), ['inventar']));
  assert.match(texts(sent).at(-1), /figbib \[N\|ver/);
});

test('Fase G: !figlote — só as fotos de quem pediu, com efeito, até o limite, também no privado', async t => {
  const { sent, sock, directory } = bench(t);
  let clock = 1_000_000;
  const jobs = [];
  const auto = createStickerAutomation({
    enabled: () => false, now: () => clock, temporaryRoot: directory, download: async node => node.bytes,
    limiter: { run: task => { jobs.push(task()); return true; } }, log: () => {},
  });
  const handlers = createStudioHandlers({ automation: () => auto });
  const image = await png();
  const photoFrom = (sender, extra = {}, caption) => ({ key: { id: nextId() }, message: { imageMessage: { bytes: image, ...(caption ? { caption } : {}) } }, ...extra, _ctx: { jid: GROUP, sender, isGroup: true, body: caption || '', ...extra } });
  const deliver = async item => { const result = await auto.handle(sock, item, item._ctx); await Promise.all(jobs.splice(0)); return result; };
  await handlers.batch(sock, context(quoted({ conversation: 'x' }), ['contorno']));
  assert.match(texts(sent).at(-1), /LOTE ABERTO[\s\S]*contorno/);
  assert.equal(await deliver(photoFrom(USER)), true);
  assert.equal((await sharp(sent.at(-1).payload.sticker).metadata()).width, 512);
  assert.equal(await deliver(photoFrom(FRIEND)), false, 'foto de outra pessoa não entra no lote');
  assert.equal(await deliver(photoFrom(USER, {}, '!s')), false, 'foto com comando fica para o comando');
  await handlers.batch(sock, context(quoted({ conversation: 'x' }), ['status']));
  assert.match(texts(sent).at(-1), /Faltam 9[\s\S]*contorno/);
  // Limite do lote: ao acabar, avisa e fecha.
  auto.startBatch(GROUP, FRIEND, { count: 2 });
  await deliver(photoFrom(FRIEND));
  await deliver(photoFrom(FRIEND));
  assert.match(texts(sent).at(-1), /Lote concluído: 2 figurinha/);
  assert.equal(auto.batchFor(GROUP, FRIEND), null);
  // No privado também funciona; e expira sozinho.
  auto.startBatch(USER, USER);
  assert.equal(await deliver({ key: { id: nextId() }, message: { imageMessage: { bytes: image } }, _ctx: { jid: USER, sender: USER, isGroup: false } }), true);
  clock += 3 * 60_000 + 1;
  assert.equal(await deliver({ key: { id: nextId() }, message: { imageMessage: { bytes: image } }, _ctx: { jid: USER, sender: USER, isGroup: false } }), false);
  await handlers.batch(sock, context(quoted({ conversation: 'x' }), ['parar']));
  assert.match(texts(sent).at(-1), /Você não tinha um lote aberto/);
  await handlers.batch(sock, context(quoted({ conversation: 'x' }), ['brilhar']));
  assert.match(texts(sent).at(-1), /Efeito desconhecido/);
});

test('Fase G: estúdio multimídia pelo WhatsApp: respostas, arquivo, GIF, compactação e erros', async t => {
  const { sent, sock, directory } = bench(t);
  const logs = [];
  const studio = createMediaStudio({ temporaryRoot: directory, download: async node => { if (node.broken) throw Error('falha interna xyz'); return node.bytes; }, log: entry => logs.push(entry) });
  const image = await halves(), video = fs.readFileSync(await clip(directory, 2));
  const ask = (content, args, extra) => context(quoted(content), args, extra);
  const last = () => media(sent).at(-1).payload;
  await studio.photoEffect(sock, ask({ conversation: 'x' }, []));
  assert.match(texts(sent).at(-1), /fotoefeito neon/);
  assert.doesNotMatch(texts(sent).at(-1), /reverso|qualidade/);
  await studio.photoEffect(sock, ask({ imageMessage: { bytes: image } }, ['neon']));
  assert.deepEqual([last().mimetype, last().caption], ['image/jpeg', '✨ neon #22e5ff']);
  await studio.photoEffect(sock, ask({ imageMessage: { bytes: image } }, ['pixel', 'arquivo']));
  assert.deepEqual([last().fileName, last().mimetype], ['efeito.jpg', 'image/jpeg']);
  assert.ok(sent.some(item => item.payload.react?.text === '✅'));
  await studio.resize(sock, ask({ imageMessage: { bytes: image } }, ['quadrado']));
  assert.equal((await sharp(last().image).metadata()).width, 1080);
  await studio.resize(sock, ask({ imageMessage: { bytes: image } }, []));
  assert.match(texts(sent).at(-1), /story 1080x1920/);
  await studio.frame(sock, ask({ imageMessage: { bytes: image } }, ['polaroid', 'Oi']));
  assert.equal(last().caption, '🖼️ Moldura pronta');
  await studio.cover(sock, ask({ imageMessage: { bytes: image } }, []));
  assert.match(texts(sent).at(-1), /capa TÍTULO \| subtítulo/);
  await studio.cover(sock, ask({ imageMessage: { bytes: image } }, ['Festa', '|', 'hoje']));
  assert.equal((await sharp(last().image).metadata()).width, 1280);
  await studio.avatar(sock, ask({ imageMessage: { bytes: image } }, ['redondo']));
  assert.equal(last().mimetype, 'image/png');
  await studio.gif(sock, ask({ videoMessage: { bytes: video, seconds: 2 } }, []));
  assert.deepEqual([last().gifPlayback, last().mimetype], [true, 'video/mp4']);
  await studio.gif(sock, ask({ stickerMessage: { bytes: await animation(['#ff0000', '#0000ff']), isAnimated: true } }, []));
  assert.equal(last().gifPlayback, true);
  await studio.gif(sock, ask({ imageMessage: { bytes: image } }, []));
  assert.match(texts(sent).at(-1), /vídeo ou a uma figurinha animada/);
  await studio.compress(sock, ask({ videoMessage: { bytes: video, seconds: 2 } }, ['ultra']));
  assert.match(texts(sent).at(-1), /leve, media ou alta/);
  await studio.compress(sock, ask({ videoMessage: { bytes: video, seconds: 400 } }, []));
  assert.match(texts(sent).at(-1), /até 3 minutos/);
  const count = media(sent).length;
  await studio.compress(sock, ask({ videoMessage: { bytes: video, seconds: 2 } }, ['leve']));
  if (media(sent).length > count) assert.match(last().caption, /→ .*nível leve/);
  else assert.match(texts(sent).at(-1), /JÁ ESTÁ COMPACTO/);
  await studio.still(sock, ask({ videoMessage: { bytes: video, seconds: 2 } }, ['1']));
  assert.deepEqual([last().mimetype, last().caption], ['image/jpeg', '🖼️ Quadro em 1s']);
  await studio.still(sock, ask({ videoMessage: { bytes: video, seconds: 2 } }, ['9']));
  assert.match(texts(sent).at(-1), /escolha um segundo menor/);
  await studio.avatar(sock, ask({ imageMessage: { broken: true } }, []));
  assert.match(texts(sent).at(-1), /Não consegui concluir agora/);
  assert.doesNotMatch(texts(sent).at(-1), /xyz/, 'erro interno não aparece para o usuário');
  assert.equal(logs.length, 1);
});
