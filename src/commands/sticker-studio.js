'use strict';

// !roubar re-signs a sticker, !legendafig sets a group's signature, !figsom binds
// stickers to sounds. Fase G: !figefeito (local effects), !figlote (batch mode),
// !guardarfig and !figbib (sticker library, saved only on request).
// Success is silent when the sticker is the answer; every failure is a short,
// friendly notice that never exposes internal errors.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { frameMenu, frameNotice } = require('../menus/render');
const { mono, command } = require('../ui/text');
const { inspect } = require('../activations/message-rules');
const { LEVELS } = require('../middlewares/permissions');
const { setStickerMetadata, readStickerMetadata } = require('../media/webp-exif');
const { metadataFor, withMetadata } = require('../media/sticker-tools');
const { MAX_SOUND_SECONDS, toVoiceNote } = require('../media/voice-note');
const { DEFAULT_AUTO_PACK, DEFAULT_AUTO_AUTHOR, PLACEHOLDERS, parseSignature } = require('../stickers/signature');
const { hashOf } = require('../handlers/sticker-automation');
const effects = require('../media/effects');
const { MAX_STICKER_BYTES: LIBRARY_MAX_BYTES } = require('../stickers/library');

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
  library = () => require('../stickers/library').createLibrary(require('../utils/database')),
  automation = () => require('../handlers/sticker-automation').automation(),
  enabled = (jid, id) => require('../activations/manager').manager.isEnabled(jid, id),
  select = msg => require('./stickers').selectStickerMedia(msg),
} = {}) {
  const send = (sock, ctx, text) => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  async function safe(sock, ctx, title, run) {
    try { return await run(); } catch (error) {
      const known = /^(STICKER|FIGSOM|STUDIO|EFFECT|FIGBIB)_/.test(error.code || '') || error.code === 'VOICE_INVALID';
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

  // ── Fase G: efeitos locais ──
  const effectList = p => Object.entries(effects.EFFECTS).map(([id, info]) => `${info.emoji} ${command(p + 'figefeito ' + id + (info.option ? ' ' + info.option : ''))} — ${info.about}${info.motion ? ' _(animadas e vídeos)_' : ''}`).join('\n');
  async function renderEffect(media, buffer, effect) {
    if (media.type === 'videoMessage') {
      const directory = fs.mkdtempSync(path.join(temporaryRoot, 'lobo-figefeito-'));
      try {
        const input = path.join(directory, 'input'), output = path.join(directory, 'sticker.webp');
        fs.writeFileSync(input, buffer);
        await effects.videoSticker(input, output, effect, { seconds: Number(media.node.seconds) || undefined });
        return fs.readFileSync(output);
      } finally { fs.rmSync(directory, { recursive: true, force: true }); }
    }
    if (media.type === 'stickerMessage' && media.node.isAnimated) return effects.animatedSticker(buffer, effect);
    return effects.staticSticker(buffer, effect);
  }
  const effect = (sock, ctx) => safe(sock, ctx, '✨ EFEITO NA FIGURINHA', async () => {
    const p = prefix(), args = ctx.args || [];
    if (!args.length || ['lista', 'ajuda', 'efeitos'].includes(normalize(args[0]))) {
      return send(sock, ctx, frameMenu('✨ EFEITOS DE FIGURINHA', [effectList(p),
        `> 📌 _Responda a uma foto, vídeo ou figurinha (ou mande a foto com o comando na legenda)._\n> 🎨 _Cores: ${Object.keys(effects.COLORS).join(', ')} ou #código._\n> 📦 ${command(p + 'figlote EFEITO')} _aplica em várias fotos seguidas._`]));
    }
    const chosen = effects.parseEffect(args), media = select(ctx.msg);
    if (!media) throw notice('STUDIO_USAGE', `Responda a uma foto, vídeo ou figurinha com ${p}figefeito ${effects.describeEffect(chosen)}.`);
    const moving = media.type === 'videoMessage' || (media.type === 'stickerMessage' && media.node.isAnimated);
    if (effects.EFFECTS[chosen.id].motion && !moving) throw notice('EFFECT_MOTION', `${chosen.id} é para figurinhas animadas e vídeos. Responda a um deles.`);
    if (media.type === 'videoMessage' && Number(media.node.seconds) > 60) throw notice('EFFECT_LONG', 'Use um vídeo de até 60 segundos.');
    const buffer = await download(media.node, media.type);
    const sticker = await effects.queued(() => renderEffect(media, buffer, chosen));
    const metadata = await metadataFor(sock, ctx);
    return sock.sendMessage(ctx.jid, { sticker: withMetadata(sticker, metadata) }, { quoted: ctx.msg });
  });

  const batch = (sock, ctx) => safe(sock, ctx, '📦 FIGURINHAS EM LOTE', async () => {
    const p = prefix(), args = ctx.args || [], action = normalize(args[0]), lots = automation();
    if (['parar', 'sair', 'fim', 'cancelar'].includes(action)) {
      const stopped = lots.stopBatch(ctx.jid, ctx.sender);
      return send(sock, ctx, frameMenu('📦 LOTE ENCERRADO', [stopped ? `✅ ${mono(stopped.made)} figurinha(s) feitas neste lote.` : '_Você não tinha um lote aberto aqui._']));
    }
    if (action === 'status') {
      const state = lots.batchFor(ctx.jid, ctx.sender);
      return send(sock, ctx, frameMenu('📦 SEU LOTE', [state ? `⏳ Faltam ${mono(state.left)} • fecha em ${mono(Math.ceil((state.until - Date.now()) / 60000) + ' min')}${state.effect ? '\n✨ Efeito: ' + mono(effects.describeEffect(state.effect)) : ''}` : '_Nenhum lote aberto aqui._']));
    }
    const chosen = args.length ? effects.parseEffect(args) : null;
    const { BATCH_MAX, BATCH_MS } = require('../handlers/sticker-automation');
    lots.startBatch(ctx.jid, ctx.sender, { effect: chosen });
    return send(sock, ctx, frameMenu('📦 LOTE ABERTO', [
      `📸 As próximas ${mono(BATCH_MAX)} fotos ou vídeos (até 30 s) que *você* mandar aqui viram figurinhas, por ${mono(BATCH_MS / 60000 + ' min')}.`,
      chosen ? `✨ Efeito em todas: ${mono(effects.describeEffect(chosen))}` : `> ✨ _Com efeito:_ ${command(p + 'figlote neon')} • ${command(p + 'figlote contorno')}`,
      `> ⏹️ ${command(p + 'figlote parar')} • 📊 ${command(p + 'figlote status')}`,
    ]));
  });

  // ── Fase G: biblioteca de figurinhas ──
  const kb = bytes => (bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB');
  const line = item => `#${item.id} • ${item.scope === 'grupo' ? '👥' : '👤'} ${item.collection}${item.animated ? ' • 🎞️' : ''}${item.tags.length ? ' • ' + item.tags.map(tag => '#' + tag).join(' ') : ''}${item.uses ? ' • ▶️ ' + item.uses : ''}`;
  const scopeWord = word => (['grupo', 'gp', 'grupal'].includes(normalize(word)) ? 'grupo' : ['pessoal', 'minha', 'minhas', 'eu'].includes(normalize(word)) ? 'pessoal' : null);

  const keep = (sock, ctx) => safe(sock, ctx, '💾 GUARDAR FIGURINHA', async () => {
    const p = prefix(), words = [...(ctx.args || [])], node = quotedContent(ctx.msg).stickerMessage;
    if (!node) throw notice('STUDIO_USAGE', `Responda a uma figurinha com ${p}guardarfig [grupo] [COLEÇÃO] [#etiquetas].\nSó guardo quando você pede; fica só neste chat.`);
    let scope = 'pessoal';
    if (words.length && scopeWord(words[0])) scope = scopeWord(words.shift());
    if (scope === 'grupo') {
      if (!ctx.isGroup) throw notice('STUDIO_GROUP', 'A coleção do grupo existe dentro dos grupos. No privado, use a pessoal.');
      if (!isAdmin(ctx) && !enabled(ctx.jid, 'figbibgrupo')) throw notice('FIGBIB_ADMIN', 'Neste grupo, só administradores guardam na coleção do grupo.');
    }
    const tags = words.filter(word => word.startsWith('#')), name = words.find(word => !word.startsWith('#'));
    const store = library(), hint = hashOf(node.fileSha256);
    const known = hint && store.has(ctx.jid, ctx.sender, scope, hint);
    if (known) return send(sock, ctx, frameMenu('💾 JÁ ESTAVA GUARDADA', [line(known), `> 📤 ${command(p + 'figbib ' + known.id)}`]));
    if (Number(node.fileLength) > LIBRARY_MAX_BYTES) throw notice('FIGBIB_SIZE', 'Esta figurinha passa de 1 MB e não cabe na biblioteca.');
    const data = await download(node, 'stickerMessage');
    const saved = store.save(ctx.jid, ctx.sender, { scope, collection: name, tags, data, animated: !!node.isAnimated });
    const used = store.overview(ctx.jid, ctx.sender)[scope];
    return send(sock, ctx, frameMenu(saved.duplicate ? '💾 JÁ ESTAVA GUARDADA' : '💾 FIGURINHA GUARDADA', [line(saved.sticker),
      `📦 ${scope === 'grupo' ? 'Coleção do grupo' : 'Sua coleção'}: ${mono(used.count + '/' + used.limit.count)} • ${mono(kb(used.bytes) + ' de ' + kb(used.limit.bytes))}`,
      `> 📤 ${command(p + 'figbib ' + saved.sticker.id)} • ⭐ ${command(p + 'figbib favoritar ' + saved.sticker.id)}`]));
  });

  const shelf = (sock, ctx) => safe(sock, ctx, '📚 BIBLIOTECA DE FIGURINHAS', async () => {
    const p = prefix(), args = ctx.args || [], store = library();
    const action = normalize(args[0]), rest = args.slice(1);
    const sendSticker = item => sock.sendMessage(ctx.jid, { sticker: item.data }, { quoted: ctx.msg });
    if (/^#?\d+$/u.test(action)) return sendSticker(store.use(ctx.jid, ctx.sender, Number(action.replace('#', ''))));
    if (!action) {
      const view = store.overview(ctx.jid, ctx.sender);
      return send(sock, ctx, frameMenu('📚 BIBLIOTECA DE FIGURINHAS', [
        `👤 *Sua coleção:* ${mono(view.pessoal.count + '/' + view.pessoal.limit.count)} • ${mono(kb(view.pessoal.bytes))}\n${ctx.isGroup ? `👥 *Do grupo:* ${mono(view.grupo.count + '/' + view.grupo.limit.count)} • ${mono(kb(view.grupo.bytes))}\n` : ''}⭐ *Favoritos:* ${mono(view.favorites)}`,
        view.collections.length ? view.collections.slice(0, 10).map(item => `${item.scope === 'grupo' ? '👥' : '👤'} *${item.name}* • ${mono(item.count)}`).join('\n') : '_Nada guardado ainda._',
        `> 💾 ${command(p + 'guardarfig [grupo] [COLEÇÃO] [#tag]')} _(responda a uma figurinha)_\n> 📤 ${command(p + 'figbib N')} • 📃 ${command(p + 'figbib ver [grupo] [COLEÇÃO]')}\n> 🔎 ${command(p + 'figbib buscar TERMO')} • ⭐ ${command(p + 'figbib favoritos')}\n> 🏆 ${command(p + 'figbib ranking')} • 📦 ${command(p + 'figbib pacote COLEÇÃO')} • 🎲 ${command(p + 'figbib aleatoria')}\n> 🏷️ ${command(p + 'figbib etiquetar N #tag')} • 🗂️ ${command(p + 'figbib mover N COLEÇÃO')} • 🗑️ ${command(p + 'figbib remover N')}`,
      ]));
    }
    const id = () => { const value = Number(String(rest[0] || '').replace('#', '')); if (!Number.isInteger(value) || value <= 0) throw notice('FIGBIB_ID', `Informe o número da figurinha. Veja com ${p}figbib ver.`); return value; };
    if (['enviar', 'usar', 'mandar'].includes(action)) return sendSticker(store.use(ctx.jid, ctx.sender, id()));
    if (['ver', 'lista', 'listar'].includes(action)) {
      const words = [...rest];
      const scope = (words.length && scopeWord(words[0]) && scopeWord(words.shift())) || (ctx.isGroup ? 'grupo' : 'pessoal');
      const page = /^\d+$/u.test(words.at(-1) || '') ? Number(words.pop()) : 1;
      const result = store.list(ctx.jid, ctx.sender, { scope, collection: words[0], page });
      return send(sock, ctx, frameMenu(scope === 'grupo' ? '👥 COLEÇÃO DO GRUPO' : '👤 SUA COLEÇÃO', [
        result.items.length ? result.items.map(line).join('\n') : '_Nada aqui ainda._',
        `> 📄 Página ${mono(result.page + '/' + result.pages)} • ${mono(result.total)} figurinha(s)\n> 📤 ${command(p + 'figbib N')} envia • ${command(p + 'figbib ver ' + (scope === 'grupo' ? 'pessoal' : 'grupo'))}`,
      ]));
    }
    if (['buscar', 'procurar', 'busca'].includes(action)) {
      const found = store.search(ctx.jid, ctx.sender, rest.join(' '));
      return send(sock, ctx, frameMenu('🔎 BUSCA NA BIBLIOTECA', [found.length ? found.map(line).join('\n') : '_Nada encontrado nas etiquetas e coleções._', `> 📤 ${command(p + 'figbib N')}`]));
    }
    if (['favoritar', 'favorito', 'fav'].includes(action) || ['desfavoritar', 'desfav'].includes(action)) {
      const on = !action.startsWith('des'), item = store.favorite(ctx.jid, ctx.sender, id(), on);
      return send(sock, ctx, frameMenu(on ? '⭐ FAVORITADA' : '☆ FORA DOS FAVORITOS', [line(item)]));
    }
    if (action === 'favoritos') {
      const list = store.favorites(ctx.jid, ctx.sender);
      return send(sock, ctx, frameMenu('⭐ SEUS FAVORITOS', [list.length ? list.map(line).join('\n') : `_Nenhum favorito. Use ${p}figbib favoritar N._`]));
    }
    if (['etiquetar', 'etiqueta', 'tag', 'tags'].includes(action)) {
      const item = store.tag(ctx.jid, ctx.sender, id(), rest.slice(1), { admin: isAdmin(ctx) });
      return send(sock, ctx, frameMenu('🏷️ ETIQUETAS ATUALIZADAS', [line(item)]));
    }
    if (action === 'mover') {
      const item = store.move(ctx.jid, ctx.sender, id(), rest[1], { admin: isAdmin(ctx) });
      return send(sock, ctx, frameMenu('🗂️ COLEÇÃO ALTERADA', [line(item)]));
    }
    if (['remover', 'apagar', 'excluir'].includes(action)) {
      const item = store.remove(ctx.jid, ctx.sender, id(), { admin: isAdmin(ctx) });
      return send(sock, ctx, frameMenu('🗑️ FIGURINHA REMOVIDA', [`#${item.id} saiu da ${item.scope === 'grupo' ? 'coleção do grupo' : 'sua coleção'}.`]));
    }
    if (['ranking', 'top', 'mais'].includes(action)) {
      const list = store.ranking(ctx.jid);
      return send(sock, ctx, frameMenu('🏆 FIGURINHAS MAIS USADAS', [list.length ? list.map((item, index) => `${index + 1}. ${line(item)}`).join('\n') : '_Ninguém usou figurinhas da coleção do grupo ainda._', `> 📤 ${command(p + 'figbib N')}`]));
    }
    if (action === 'pacote') {
      const words = [...rest], scope = words.length > 1 && scopeWord(words.at(-1)) ? scopeWord(words.pop()) : undefined;
      if (!words[0]) throw notice('STUDIO_USAGE', `Use ${p}figbib pacote COLEÇÃO.`);
      const pack = store.pack(ctx.jid, ctx.sender, words[0], { scope });
      const metadata = await metadataFor(sock, ctx, { packname: '🐺 ' + pack.collection });
      for (const item of pack.items) await sock.sendMessage(ctx.jid, { sticker: withMetadata(item.data, { ...metadata, emojis: [] }) }, { quoted: ctx.msg });
      return true;
    }
    if (['aleatoria', 'sortear', 'qualquer'].includes(action)) return sendSticker(store.random(ctx.jid, ctx.sender, { scope: scopeWord(rest[0]) || undefined }));
    if (action === 'apagartudo') {
      if (normalize(rest[0]) !== 'confirmar') return send(sock, ctx, frameNotice('🗑️ APAGAR SUA COLEÇÃO', [`Isto apaga todas as figurinhas da *sua* coleção neste chat e seus favoritos. A coleção do grupo não muda.\nPara confirmar: ${command(p + 'figbib apagartudo confirmar')}`]));
      const done = store.wipe(ctx.jid, ctx.sender);
      return send(sock, ctx, frameMenu('🗑️ COLEÇÃO APAGADA', [`${mono(done.removed)} figurinha(s) e ${mono(done.favorites)} favorito(s) removidos.`]));
    }
    throw notice('STUDIO_USAGE', `Use ${p}figbib [N|ver|buscar|favoritar|favoritos|etiquetar|mover|remover|ranking|pacote|aleatoria|apagartudo].`);
  });

  return { steal, caption, sound, effect, batch, keep, shelf };
}

function register(r) {
  const handlers = createStudioHandlers();
  const common = { category: 'figurinhas', concurrency: 'chat', cooldown: 3, rateLimit: { max: 8, window: 60000 } };
  for (const [name, aliases, handler, description, usage] of [
    ['roubar', ['furtar', 'roubarfig'], handlers.steal, 'Roubar uma figurinha e assinar com seu autor e nome', 'AUTOR|NOME (responda a uma figurinha)'],
    ['legendafig', ['figlegenda'], handlers.caption, 'Legenda das figurinhas do grupo: nome, autor e marcadores', '[nome|autor TEXTO|padrao]'],
    ['figsom', ['somfig', 'stickersom'], handlers.sound, 'Figurinhas que tocam um som: criar, vincular, ouvir e remover', '[lista|criar|vincular|desvincular|ouvir|remover] [NOME]'],
    ['figefeito', ['efeitofig', 'stickerfx', 'figfx'], handlers.effect, 'Efeitos locais: neon, contorno, pixel, blur, espelho, zoom, colorir, reverso, velocidade, qualidade', 'EFEITO [opção] (responda a foto, vídeo ou figurinha)'],
    ['figlote', ['lotefig', 'figurinhaslote'], handlers.batch, 'Modo lote: suas próximas fotos e vídeos viram figurinhas, com efeito opcional', '[EFEITO]|parar|status'],
    ['guardarfig', ['salvarfig', 'guardarfigurinha'], handlers.keep, 'Guardar figurinha na sua coleção ou na do grupo (só quando você pede)', '[grupo] [COLEÇÃO] [#etiquetas] (responda a uma figurinha)'],
    ['figbib', ['bibliotecafig', 'minhasfigs', 'figbiblioteca'], handlers.shelf, 'Biblioteca de figurinhas: enviar, buscar, favoritos, etiquetas, ranking e pacotes', '[N|ver|buscar|favoritar|ranking|pacote|remover]'],
  ]) r({ ...common, name, aliases, handler, description, usage: '!' + name + ' ' + usage, ...(['figefeito', 'figlote'].includes(name) ? { cost: 5 } : {}) });
}

module.exports = { createStudioHandlers, register, quotedContent };
