'use strict';

// Estúdio multimídia (Fase G, seção 13): fotos e vídeos editados no próprio
// servidor com sharp e FFmpeg, sem API externa e sem custo. Uma tarefa pesada
// por vez (fila de src/media/effects.js); nada é guardado depois do envio.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { frameMenu, frameNotice } = require('../menus/render');
const { mono, command } = require('../ui/text');
const effects = require('../media/effects');

const normalize = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
function notice(code, message) { return Object.assign(new Error(message), { code }); }
const mb = bytes => (bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB');

function createMediaStudio({
  prefix = () => require('../config').get('PREFIX') || '!',
  download = (node, type) => require('./stickers').downloadMedia(node, type),
  select = msg => require('./stickers').selectStickerMedia(msg),
  temporaryRoot = os.tmpdir(),
  log = (data, message) => require('../utils/helpers').logger.warn(data, message),
} = {}) {
  const send = (sock, ctx, payload) => sock.sendMessage(ctx.jid, payload, { quoted: ctx.msg });
  const react = (sock, ctx, text) => { if (ctx.msg?.key?.id) sock.sendMessage(ctx.jid, { react: { text, key: ctx.msg.key } }).catch(() => {}); };

  function handler(title, run) {
    return async (sock, ctx) => {
      try { return await run(sock, ctx); } catch (error) {
        const known = /^(EFFECT|STUDIO)_/.test(error.code || '') || /^Limite de mídia/.test(error.message);
        if (!known) try { log({ component: 'media-studio', command: title, code: error.code || 'MEDIA_STUDIO_FAILED' }, 'Falha no estúdio multimídia.'); } catch { /* log é opcional */ }
        react(sock, ctx, '❌');
        return send(sock, ctx, { text: frameNotice(title, [known ? error.message : 'Não consegui concluir agora. Tente com outra mídia.']) });
      }
    };
  }
  // Mídia respondida (ou a própria mensagem, com o comando na legenda) de um dos tipos aceitos.
  function media(ctx, kinds, usage) {
    const found = select(ctx.msg);
    const kind = !found ? null : found.type === 'stickerMessage' ? (found.node.isAnimated ? 'animated' : 'sticker') : found.type === 'videoMessage' ? 'video' : 'image';
    if (!found || !kinds.includes(kind)) throw notice('STUDIO_USAGE', usage);
    return { ...found, kind };
  }
  async function withFiles(prefixName, buffer, run) {
    const directory = fs.mkdtempSync(path.join(temporaryRoot, 'lobo-' + prefixName + '-'));
    try {
      const input = path.join(directory, 'input');
      fs.writeFileSync(input, buffer);
      return await run(input, path.join(directory, 'output'));
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  }
  // "arquivo" em qualquer comando de imagem envia como documento (sem a recompressão do WhatsApp).
  function asFile(ctx) {
    const args = ctx.args || [], index = args.findIndex(word => ['arquivo', 'documento', 'doc'].includes(normalize(word)));
    return index < 0 ? { args, file: false } : { args: args.filter((_, i) => i !== index), file: true };
  }
  function deliverImage(sock, ctx, result, caption, file, name) {
    if (file) return send(sock, ctx, { document: result.image, mimetype: result.mimetype, fileName: name + (result.mimetype === 'image/png' ? '.png' : '.jpg'), caption });
    return send(sock, ctx, { image: result.image, mimetype: result.mimetype, caption });
  }
  const IMAGE = ['image', 'sticker'];

  const photoEffect = handler('✨ EFEITO NA FOTO', async (sock, ctx) => {
    const p = prefix(), { args, file } = asFile(ctx);
    if (!args.length || ['lista', 'ajuda', 'efeitos'].includes(normalize(args[0]))) {
      const list = Object.entries(effects.EFFECTS).filter(([, info]) => !info.motion && !info.sticker)
        .map(([id, info]) => `${info.emoji} ${command(p + 'fotoefeito ' + id + (info.option ? ' ' + info.option : ''))} — ${info.about}`).join('\n');
      return send(sock, ctx, { text: frameMenu('✨ EFEITOS DE FOTO', [list, `> 📌 _Responda a uma foto. Para figurinha, use_ ${command(p + 'figefeito')}.\n> 📎 _Some_ ${mono('arquivo')} _para receber sem compressão._`]) });
    }
    const effect = effects.parseEffect(args);
    const found = media(ctx, IMAGE, `Responda a uma foto com ${p}fotoefeito ${effects.describeEffect(effect)}.`);
    react(sock, ctx, '⏳');
    const buffer = await download(found.node, found.type);
    const result = await effects.queued(() => effects.photoEffect(buffer, effect));
    react(sock, ctx, '✅');
    return deliverImage(sock, ctx, result, `✨ ${effects.describeEffect(effect)}`, file, 'efeito');
  });

  const resize = handler('📐 REDIMENSIONAR', async (sock, ctx) => {
    const p = prefix(), { args, file } = asFile(ctx);
    if (!args.length) {
      return send(sock, ctx, { text: frameMenu('📐 REDIMENSIONAR', [
        `${command(p + 'redimensionar 800x600')} • ${command(p + 'redimensionar 50%')} • ${command(p + 'redimensionar 1080')}`,
        Object.entries(effects.PRESETS).map(([name, [w, h]]) => `▸ ${mono(name)} ${w}x${h}`).join('\n'),
        `> ✂️ _Corta o excesso pelo ponto de interesse._ ${mono('inteira')} _mantém a foto toda sobre fundo desfocado._\n> 📎 ${mono('arquivo')} _envia sem compressão do WhatsApp._`,
      ]) });
    }
    const found = media(ctx, IMAGE, `Responda a uma foto com ${p}redimensionar 1080x1080 (ou quadrado, story, 50%).`);
    react(sock, ctx, '⏳');
    const buffer = await download(found.node, found.type);
    const result = await effects.queued(() => effects.resizeImage(buffer, args));
    react(sock, ctx, '✅');
    return deliverImage(sock, ctx, result, `📐 ${result.width}x${result.height} (${result.label})`, file, 'redimensionada');
  });

  const frame = handler('🖼️ MOLDURA', async (sock, ctx) => {
    const p = prefix(), { args, file } = asFile(ctx);
    const found = media(ctx, IMAGE, `Responda a uma foto com ${p}moldura [${effects.FRAME_STYLES.join('|')}] [cor] [legenda].\nEx.: ${p}moldura polaroid Férias 2026`);
    react(sock, ctx, '⏳');
    const buffer = await download(found.node, found.type);
    const result = await effects.queued(() => effects.frameImage(buffer, args));
    react(sock, ctx, '✅');
    return deliverImage(sock, ctx, result, '🖼️ Moldura pronta', file, 'moldura');
  });

  const cover = handler('🎬 CAPA', async (sock, ctx) => {
    const p = prefix(), { args, file } = asFile(ctx);
    const usage = `Responda a uma foto com ${p}capa TÍTULO | subtítulo.\nEx.: ${p}capa Noite de jogos | sábado 20h`;
    if (!args.length) throw notice('STUDIO_USAGE', usage);
    const found = media(ctx, IMAGE, usage);
    react(sock, ctx, '⏳');
    const buffer = await download(found.node, found.type);
    const result = await effects.queued(() => effects.coverImage(buffer, args.join(' ')));
    react(sock, ctx, '✅');
    return deliverImage(sock, ctx, result, '🎬 Capa 1280x720', file, 'capa');
  });

  const avatar = handler('👤 AVATAR', async (sock, ctx) => {
    const p = prefix(), { args, file } = asFile(ctx);
    const found = media(ctx, IMAGE, `Responda a uma foto com ${p}avatar [redondo] [cor].\nEx.: ${p}avatar redondo dourado`);
    react(sock, ctx, '⏳');
    const buffer = await download(found.node, found.type);
    const result = await effects.queued(() => effects.avatarImage(buffer, args));
    react(sock, ctx, '✅');
    return deliverImage(sock, ctx, result, '👤 Avatar 640x640, centrado no rosto ou no ponto de interesse', file, 'avatar');
  });

  const gif = handler('🎞️ CRIAR GIF', async (sock, ctx) => {
    const p = prefix();
    const found = media(ctx, ['video', 'animated'], `Responda a um vídeo ou a uma figurinha animada com ${p}criargif.\nO GIF tem até ${effects.GIF_MAX_SECONDS} segundos, sem som.`);
    react(sock, ctx, '⏳');
    const buffer = await download(found.node, found.type);
    const done = await withFiles('gif', buffer, (input, output) => effects.queued(async () => {
      const info = found.kind === 'animated' ? await effects.animatedToGif(input, output + '.mp4') : await effects.videoToGif(input, output + '.mp4', { seconds: Number(found.node.seconds) || undefined });
      return { ...info, video: fs.readFileSync(output + '.mp4') };
    }));
    react(sock, ctx, '✅');
    await send(sock, ctx, { video: done.video, gifPlayback: true, mimetype: 'video/mp4', caption: done.truncated ? `🎞️ Usei os primeiros ${effects.GIF_MAX_SECONDS} segundos.` : '🎞️ GIF pronto' });
    return true;
  });

  const compress = handler('🗜️ COMPACTAR VÍDEO', async (sock, ctx) => {
    const p = prefix(), level = normalize((ctx.args || [])[0]) || 'media';
    if (!Object.hasOwn(effects.COMPRESSION, level)) throw notice('EFFECT_OPTION', `Use ${p}compactar leve, media ou alta (alta = mais qualidade, menos redução).`);
    const found = media(ctx, ['video'], `Responda a um vídeo de até ${effects.VIDEO_MAX_SECONDS / 60} minutos com ${p}compactar [leve|media|alta].`);
    if (Number(found.node.seconds) > effects.VIDEO_MAX_SECONDS) throw notice('EFFECT_LONG', `O vídeo pode ter até ${effects.VIDEO_MAX_SECONDS / 60} minutos.`);
    react(sock, ctx, '⏳');
    const buffer = await download(found.node, found.type);
    const done = await withFiles('compactar', buffer, (input, output) => effects.queued(async () => {
      const sizes = await effects.compressVideo(input, output + '.mp4', { level, seconds: Number(found.node.seconds) || undefined });
      return { ...sizes, video: sizes.after < sizes.before ? fs.readFileSync(output + '.mp4') : null };
    }));
    if (!done.video) {
      react(sock, ctx, '✅');
      return send(sock, ctx, { text: frameMenu('🗜️ JÁ ESTÁ COMPACTO', [`O vídeo tem ${mono(mb(done.before))} e não ficaria menor no nível ${mono(level)}.`, `> 💡 _Tente_ ${command(p + 'compactar leve')}.`]) });
    }
    react(sock, ctx, '✅');
    const saved = Math.round((1 - done.after / done.before) * 100);
    return send(sock, ctx, { video: done.video, mimetype: 'video/mp4', caption: `🗜️ ${mb(done.before)} → ${mb(done.after)} (−${saved}%) • nível ${level}` });
  });

  const still = handler('🖼️ EXTRAIR QUADRO', async (sock, ctx) => {
    const p = prefix(), { args, file } = asFile(ctx);
    const second = effects.parseSecond(args[0]);
    const found = media(ctx, ['video'], `Responda a um vídeo com ${p}extrairframe [segundo].\nEx.: ${p}extrairframe 5 ou ${p}extrairframe 1:20`);
    react(sock, ctx, '⏳');
    const buffer = await download(found.node, found.type);
    const result = await withFiles('quadro', buffer, (input, output) => effects.queued(() => effects.extractFrame(input, output + '.jpg', { second, seconds: Number(found.node.seconds) || undefined })));
    react(sock, ctx, '✅');
    return deliverImage(sock, ctx, result, `🖼️ Quadro em ${Math.round(result.second * 10) / 10}s`, file, 'quadro');
  });

  return { photoEffect, resize, frame, cover, avatar, gif, compress, still };
}

function register(r) {
  const handlers = createMediaStudio();
  const common = { category: 'midia', concurrency: 'chat', cooldown: 5, rateLimit: { max: 6, window: 60000 } };
  for (const [name, aliases, handler, description, usage] of [
    ['fotoefeito', ['efeitofoto', 'fotofx'], handlers.photoEffect, 'Efeitos na foto: neon, contorno, pixel, blur, espelho, zoom, colorir', 'EFEITO [opção] [arquivo]'],
    ['redimensionar', ['resize', 'redimensiona'], handlers.resize, 'Mudar o tamanho da foto: medidas, % ou formatos (quadrado, story…)', 'LxA|N%|quadrado|story [inteira] [arquivo]'],
    ['moldura', ['emoldurar', 'molduras'], handlers.frame, 'Moldura na foto: simples, polaroid (com legenda) ou neon', '[simples|polaroid|neon] [cor] [legenda]'],
    ['capa', ['thumbnail', 'thumb'], handlers.cover, 'Capa 1280x720 com título e subtítulo sobre a foto', 'TÍTULO | subtítulo'],
    ['avatar', ['fotoperfil', 'avatarfoto'], handlers.avatar, 'Foto de perfil 640x640 centrada no ponto de interesse; redonda opcional', '[redondo] [cor]'],
    ['criargif', ['togif', 'fazergif'], handlers.gif, 'Vídeo ou figurinha animada vira GIF (até 10 s, sem som)', '(responda a vídeo ou figurinha animada)'],
    ['compactar', ['comprimir', 'compactarvideo', 'comprimirvideo'], handlers.compress, 'Diminuir o tamanho de um vídeo de até 3 minutos', '[leve|media|alta]'],
    ['extrairframe', ['frame', 'quadro', 'capturarframe'], handlers.still, 'Tirar uma foto de um momento do vídeo', '[segundo] [arquivo]'],
  ]) r({ ...common, name, aliases, handler, description, usage: '!' + name + ' ' + usage });
}

module.exports = { createMediaStudio, register };
