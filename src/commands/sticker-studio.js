'use strict';

// !roubar re-signs a sticker, !legendafig sets a group's signature, !figsom binds
// stickers to sounds. Success is silent for !roubar (the sticker is the answer);
// every failure is a short, friendly notice that never exposes internal errors.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { frameMenu, frameNotice } = require('../menus/render');
const { mono, command } = require('../ui/text');
const { inspect } = require('../activations/message-rules');
const { LEVELS } = require('../middlewares/permissions');
const { setStickerMetadata, readStickerMetadata } = require('../media/webp-exif');
const { metadataFor } = require('../media/sticker-tools');
const { MAX_SOUND_SECONDS, toVoiceNote } = require('../media/voice-note');
const { DEFAULT_AUTO_PACK, DEFAULT_AUTO_AUTHOR, PLACEHOLDERS, parseSignature } = require('../stickers/signature');
const { hashOf } = require('../handlers/sticker-automation');

const MAX_STICKER_BYTES = 2 * 1024 * 1024;
const normalize = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function quotedContent(msg) {
  const direct = inspect(msg?.message).message;
  const context = Object.values(direct).find(value => value?.contextInfo?.quotedMessage)?.contextInfo;
  return inspect(context?.quotedMessage).message;
}
function notice(code, message) { return Object.assign(new Error(message), { code }); }

function createStudioHandlers({
  prefix = () => require('../config').get('PREFIX'),
  download = (node, type) => require('./stickers').downloadMedia(node, type),
  settings = () => require('../stickers/settings').createStickerSettings(require('../utils/database')),
  sounds = () => require('../stickers/sounds').createSounds(require('../utils/database')),
  temporaryRoot = os.tmpdir(),
  voice = toVoiceNote,
} = {}) {
  const send = (sock, ctx, text) => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  async function safe(sock, ctx, title, run) {
    try { return await run(); } catch (error) {
      const known = /^(STICKER|FIGSOM|STUDIO)_/.test(error.code || '') || error.code === 'VOICE_INVALID';
      return send(sock, ctx, frameNotice(title, [known ? error.message : 'Não consegui concluir agora. Nada foi alterado.']));
    }
  }

  const steal = (sock, ctx) => safe(sock, ctx, '🏴‍☠️ ROUBAR FIGURINHA', async () => {
    const p = prefix(), node = quotedContent(ctx.msg).stickerMessage;
    if (!node) {
      throw notice('STUDIO_USAGE', `Responda a uma figurinha com ${p}roubar AUTOR|NOME.\nExemplo: ${p}roubar Luna|Minha Matilha\nSem texto, vale a legenda do grupo.`);
    }
    const original = await download(node, 'stickerMessage');
    if (original.length > MAX_STICKER_BYTES) throw notice('STICKER_SIZE', 'Esta figurinha é grande demais para ser reassinada.');
    let before;
    try { before = readStickerMetadata(original); } catch { throw notice('STICKER_INVALID', 'Não consegui ler esta figurinha.'); }
    const given = parseSignature((ctx.args || []).join(' '));
    let packname, author;
    if (given) {
      const rendered = await metadataFor(sock, ctx, { packname: given.name, author: given.author });
      packname = given.name ? rendered.packname : before.packname || rendered.packname;
      author = given.author ? rendered.author : before.author || rendered.author;
    } else {
      const own = settings().get(ctx.jid) || {};
      ({ packname, author } = await metadataFor(sock, ctx, { packname: own.pack || DEFAULT_AUTO_PACK, author: own.author || DEFAULT_AUTO_AUTHOR }));
    }
    let stamped;
    try { stamped = setStickerMetadata(original, { packname, author, emojis: before.emojis }); } catch { throw notice('STICKER_INVALID', 'Não consegui reassinar esta figurinha.'); }
    return sock.sendMessage(ctx.jid, { sticker: stamped }, { quoted: ctx.msg });
  });

  const caption = (sock, ctx) => safe(sock, ctx, '🏷️ LEGENDA', async () => {
    const p = prefix(), args = ctx.args || [], action = normalize(args[0]);
    const store = settings();
    if (['nome', 'pacote', 'autor', 'padrao', 'resetar'].includes(action)) {
      if (!ctx.isGroup) throw notice('STUDIO_GROUP', 'A legenda é configurada dentro do grupo.');
      if (!isAdmin(ctx)) throw notice('STUDIO_ADMIN', 'Só administradores do grupo mudam a legenda das figurinhas.');
      if (action === 'padrao' || action === 'resetar') {
        store.reset(ctx.jid);
        return send(sock, ctx, frameMenu('🏷️ LEGENDA RESTAURADA', ['↩️ Este grupo voltou à legenda padrão.']));
      }
      const text = args.slice(1).join(' ');
      if (!text.trim()) throw notice('STUDIO_USAGE', `Use ${p}legendafig ${action} TEXTO.`);
      store.set(ctx.jid, action === 'autor' ? { author: text } : { pack: text }, ctx.sender);
    } else if (action && action !== 'ver') {
      throw notice('STUDIO_USAGE', `Use ${p}legendafig, ${p}legendafig nome TEXTO, ${p}legendafig autor TEXTO ou ${p}legendafig padrao.`);
    }
    const own = ctx.isGroup ? store.get(ctx.jid) || {} : {};
    const pack = own.pack || DEFAULT_AUTO_PACK, author = own.author || DEFAULT_AUTO_AUTHOR;
    const preview = await metadataFor(sock, ctx, { packname: pack, author });
    return send(sock, ctx, frameMenu('🏷️ LEGENDA DO GRUPO', [
      `📛 *Nome (modelo):*\n${mono(pack)}\n👤 *Autor (modelo):*\n${mono(author)}`,
      `👁️ *Como fica agora:*\n${mono(preview.packname)}\n${mono(preview.author)}`,
      PLACEHOLDERS.map(([token, meaning]) => `▸ ${mono(token)} — ${meaning}`).join('\n'),
      `> ✏️ ${command(p + 'legendafig nome TEXTO')} • ${command(p + 'legendafig autor TEXTO')} • ${command(p + 'legendafig padrao')}\n> 🏴‍☠️ _Use_ \\n _para quebrar a linha._ ${command(p + 'roubar')} _sem texto também usa esta legenda._`,
    ]));
  });

  const sound = (sock, ctx) => safe(sock, ctx, '🔊 FIGURINHA DE SOM', async () => {
    const p = prefix(), args = ctx.args || [], action = normalize(args[0]) || 'lista', library = sounds();
    const content = quotedContent(ctx.msg);
    const needAdmin = () => {
      if (!ctx.isGroup) throw notice('STUDIO_GROUP', 'As figurinhas de som são configuradas dentro do grupo.');
      if (!isAdmin(ctx)) throw notice('FIGSOM_ADMIN', 'Só administradores do grupo criam ou vinculam sons.');
    };
    if (action === 'lista') {
      if (!ctx.isGroup) throw notice('STUDIO_GROUP', 'As figurinhas de som existem dentro dos grupos.');
      const rows = library.list(ctx.jid);
      return send(sock, ctx, frameMenu('🔊 SONS DO GRUPO', [
        rows.length ? rows.map(row => `🔉 *${row.name}* • ${mono(Math.round(row.seconds * 10) / 10 + 's')} • ▶️ ${mono(row.plays)} • 🎭 ${mono(row.stickers)}`).join('\n') : '_Nenhum som criado ainda._',
        `> 🎙️ ${command(p + 'figsom criar NOME')} _(responda a um áudio)_\n> 🎭 ${command(p + 'figsom vincular NOME')} _(responda a uma figurinha)_\n> ▶️ ${command(p + 'figsom ouvir NOME')} • 🗑️ ${command(p + 'figsom remover NOME')}`,
      ]));
    }
    if (action === 'criar') {
      needAdmin();
      const type = content.audioMessage ? 'audioMessage' : content.videoMessage ? 'videoMessage' : null;
      if (!type || !args[1]) throw notice('FIGSOM_USAGE', `Responda a um áudio (ou vídeo) com ${p}figsom criar NOME.`);
      const node = content[type];
      if (Number(node.seconds) > MAX_SOUND_SECONDS) throw notice('FIGSOM_SECONDS', `Este áudio tem ${Math.round(Number(node.seconds))}s; o limite é ${MAX_SOUND_SECONDS}s.`);
      const buffer = await download(node, type);
      const directory = fs.mkdtempSync(path.join(temporaryRoot, 'lobo-figsom-'));
      try {
        const input = path.join(directory, 'input');
        fs.writeFileSync(input, buffer);
        const made = await voice(input, path.join(directory, 'voice.ogg'), { seconds: MAX_SOUND_SECONDS });
        const saved = library.add(ctx.jid, ctx.sender, args[1], made.audio, made.seconds);
        return send(sock, ctx, frameMenu('🎙️ SOM CRIADO', [`🔉 *${saved.name}* • ${mono(Math.round(saved.seconds * 10) / 10 + 's')}`, `> 🎭 Agora responda a uma figurinha com ${command(p + 'figsom vincular ' + saved.name)}.`]));
      } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    }
    if (action === 'vincular' || action === 'desvincular') {
      needAdmin();
      const hash = hashOf(content.stickerMessage?.fileSha256);
      if (!hash) throw notice('FIGSOM_USAGE', `Responda a uma figurinha com ${p}figsom ${action}${action === 'vincular' ? ' NOME' : ''}.`);
      if (action === 'desvincular') {
        const removed = library.unbind(ctx.jid, hash);
        return send(sock, ctx, frameMenu('🔇 FIGURINHA LIBERTADA', [`A figurinha não toca mais *${removed.name}*.`]));
      }
      if (!args[1]) throw notice('FIGSOM_USAGE', `Use ${p}figsom vincular NOME.`);
      const bound = library.bind(ctx.jid, ctx.sender, args[1], hash);
      return send(sock, ctx, frameMenu('🎭 FIGURINHA COM SOM', [`🔉 Quem enviar esta figurinha vai ouvir *${bound.name}*.`, ...(bound.previous && bound.previous !== bound.name ? [`↩️ _Antes ela tocava ${bound.previous}._`] : []),
        '> ⏱️ _Há um intervalo entre os sons para ninguém inundar o grupo._']));
    }
    if (action === 'remover') {
      needAdmin();
      if (!args[1]) throw notice('FIGSOM_USAGE', `Use ${p}figsom remover NOME.`);
      const removed = library.remove(ctx.jid, args[1]);
      return send(sock, ctx, frameMenu('🗑️ SOM REMOVIDO', [`🔉 *${removed.name}* e ${mono(removed.stickers)} figurinha(s) vinculada(s) foram removidos.`]));
    }
    if (action === 'ouvir') {
      if (!args[1]) throw notice('FIGSOM_USAGE', `Use ${p}figsom ouvir NOME.`);
      const found = library.get(ctx.jid, args[1]);
      return sock.sendMessage(ctx.jid, { audio: found.audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: ctx.msg });
    }
    throw notice('FIGSOM_USAGE', `Use ${p}figsom [lista|criar|vincular|desvincular|ouvir|remover].`);
  });

  return { steal, caption, sound };
}

function register(r) {
  const handlers = createStudioHandlers();
  const common = { category: 'figurinhas', concurrency: 'chat', cooldown: 3, rateLimit: { max: 8, window: 60000 } };
  for (const [name, aliases, handler, description, usage] of [
    ['roubar', ['furtar', 'roubarfig'], handlers.steal, 'Roubar uma figurinha e assinar com seu autor e nome', 'AUTOR|NOME (responda a uma figurinha)'],
    ['legendafig', ['figlegenda'], handlers.caption, 'Legenda das figurinhas do grupo: nome, autor e marcadores', '[nome|autor TEXTO|padrao]'],
    ['figsom', ['somfig', 'stickersom'], handlers.sound, 'Figurinhas que tocam um som: criar, vincular, ouvir e remover', '[lista|criar|vincular|desvincular|ouvir|remover] [NOME]'],
  ]) r({ ...common, name, aliases, handler, description, usage: '!' + name + ' ' + usage });
}

module.exports = { createStudioHandlers, register, quotedContent };
