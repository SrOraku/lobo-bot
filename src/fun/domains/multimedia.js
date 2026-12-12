'use strict';

const { MEDIA_TEXT } = require('../texts/multimedia');
const { UTILITIES } = require('../texts/oracle');
const { fail } = require('../core/errors');
const { pick } = require('../core/random');
const { clean, fold } = require('../core/text');
const { POOL_NAMES, creditOf } = require('../media/pools');
const { assertPublicUrl } = require('../media/safe-download');
const { LEVELS } = require('../../middlewares/permissions');

const WOLF = ['uivo', 'matilha', 'neve', 'corrida', 'filhotes', 'carinho', 'retrato', 'olhar', 'dormindo'];

function textCommand({ name, title, emoji, about, aliases = [], list, pool, kinds, animeKind, fallbackKey }) {
  return {
    name, aliases, group: 'multimidia', feature: 'multimidia', emoji, description: about, usage: '!' + name, groupOnly: false,
    async run(fun, sock, ctx) {
      const line = list ? pick(list, fun.random) : pick(MEDIA_TEXT.fallbackMedia[fallbackKey || name], fun.random);
      const sections = [line];
      if (!list) sections.push('_Sem mídia disponível agora — a imaginação cobre o resto!_');
      return fun.say(sock, ctx, { title: `${emoji} ${title}`, sections, pool, kinds, animeKind });
    },
  };
}

// A picture becomes a sticker whose author line carries the credit.
async function randomSticker(fun, sock, ctx) {
  const loaded = fun.media ? await fun.media.resolve(['filhotes', 'retrato', 'gato', 'cachorro', 'uivo', 'matilha'], { kinds: ['image'] }) : null;
  if (!loaded || loaded.kind === 'video') return fun.say(sock, ctx, { title: '🏷️ FIGURINHA ALEATÓRIA', sections: ['_Nenhuma imagem disponível para virar figurinha agora._', '> 💡 Você pode criar a sua com *!s* em qualquer foto.'] });
  const sharp = require('sharp'), { encodeStaticSticker, metadataFor, withMetadata } = require('../../media/sticker-tools');
  const canvas = await sharp(loaded.buffer).rotate().resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const metadata = await metadataFor(sock, ctx, { packname: '🐺 Lobo Negro', author: clean(creditOf(loaded.entry) || 'Entretenimento do Lobo', 100) });
  await sock.sendMessage(ctx.jid, { sticker: withMetadata(await encodeStaticSticker(canvas), metadata) }, { quoted: ctx.msg });
  return true;
}

// ── owner: manage the extra media links ──
function kindFromUrl(url) {
  const ext = (/\.([a-z0-9]{2,5})(?:$|\?)/i.exec(new URL(url).pathname + new URL(url).search) || [])[1]?.toLowerCase();
  return { mp4: 'video', webm: 'video', gif: 'video', ogv: 'video', jpg: 'image', jpeg: 'image', png: 'image', webp: 'sticker' }[ext] || null;
}
// Themed pools plus one pool per social interaction (ex.: "chute"): media made for that very command.
const knownPool = name => POOL_NAMES.includes(name) || Object.hasOwn(require('../texts/interactions').INTERACTIONS, name);
async function manageLinks(fun, sock, ctx, me) {
  if ((ctx.senderLevel ?? 0) < LEVELS.OWNER) fail('FUN_OWNER', 'Só o dono do bot gerencia os links de mídia.');
  const p = fun.prefix(), args = ctx.args || [], action = fold(args[0]) || 'lista';
  if (action === 'lista') {
    const pool = args[1] ? fold(args[1]) : null;
    if (pool && !knownPool(pool)) fail('FUN_USAGE', `Grupos de mídia: ${POOL_NAMES.join(', ')} ou o nome de uma interação (ex.: chute).`);
    const links = fun.store.links(pool);
    const counts = (pool ? [pool] : POOL_NAMES).map(name => `▫️ *${name}*: ${fun.media ? fun.media.available([name]) : 0} mídias`);
    return fun.say(sock, ctx, { title: '🎞️ MÍDIAS DO LOBO', sections: [counts.join('\n'), links.length ? `🔗 *Links do dono:*\n${links.slice(0, 15).map(link => `#${link.id} • ${link.pool} • ${link.kind}`).join('\n')}` : '_Nenhum link do dono cadastrado._', `> ➕ *${p}midiasocial adicionar GRUPO URL [crédito]* • ➖ *${p}midiasocial remover ID*`] });
  }
  if (action === 'adicionar') {
    const pool = fold(args[1]), link = args[2];
    if (!knownPool(pool) || !link) fail('FUN_USAGE', `Use ${p}midiasocial adicionar GRUPO URL [crédito]. Grupos: ${POOL_NAMES.join(', ')} ou o nome de uma interação (ex.: chute).`);
    let url;
    try { url = assertPublicUrl(link).href; } catch (error) { fail('FUN_USAGE', error.message); }
    const kind = kindFromUrl(url);
    if (!kind) fail('FUN_USAGE', 'O link precisa terminar em .mp4, .webm, .gif, .jpg, .png ou .webp.');
    if (fun.media?.verify) { try { await fun.media.verify(url, kind); } catch (error) { fail('FUN_USAGE', `Não consegui baixar esse link (${error.message}). Confira se é público e leve.`); } }
    const id = fun.store.addLink({ pool, url, kind, credit: clean(args.slice(3).join(' '), 80) || null, by: me.jid });
    return fun.say(sock, ctx, { title: '✅ MÍDIA ADICIONADA', sections: [`#${id} • *${pool}* • ${kind}`, '_Use apenas mídias suas ou com licença que permita esse uso._'] });
  }
  if (action === 'remover') {
    const id = Number(args[1]);
    if (!Number.isInteger(id) || !fun.store.removeLink(id)) fail('FUN_USAGE', `Informe o número de um link existente: ${p}midiasocial lista.`);
    return fun.say(sock, ctx, { title: '🗑️ MÍDIA REMOVIDA', sections: [`O link #${id} foi removido.`] });
  }
  return fail('FUN_USAGE', `Use ${p}midiasocial [lista|adicionar|remover].`);
}

function definitions() {
  const common = { group: 'multimidia', feature: 'multimidia' };
  return [
    textCommand({ name: 'meme', title: 'MEME DO DIA', emoji: '🤣', about: 'Meme aleatório com imagem temática', list: MEDIA_TEXT.meme, pool: [...WOLF, 'gato', 'cachorro'], kinds: ['image'] }),
    textCommand({ name: 'memegato', title: 'MEME DE GATO', emoji: '🐱', about: 'Meme de gato', list: MEDIA_TEXT.memegato, pool: ['gato'], kinds: ['image'] }),
    textCommand({ name: 'memecachorro', title: 'MEME DE CACHORRO', emoji: '🐶', about: 'Meme de cachorro', list: MEDIA_TEXT.memecachorro, pool: ['cachorro'], kinds: ['image'] }),
    textCommand({ name: 'memelobo', title: 'MEME DE LOBO', emoji: '🐺', about: 'Meme de lobo', list: MEDIA_TEXT.memelobo, pool: WOLF, kinds: ['image'] }),
    textCommand({ name: 'memeanime', title: 'MEME ANIME', emoji: '🍙', about: 'Meme com reação de anime', list: MEDIA_TEXT.memeanime, pool: [], animeKind: 'meme' }),
    textCommand({ name: 'trocadilho', title: 'TROCADILHO', emoji: '🤪', about: 'Um trocadilho para rir (ou gemer)', list: UTILITIES.puns, pool: ['filhotes'] }),
    textCommand({ name: 'curiosidade', title: 'CURIOSIDADE', emoji: '🧐', about: 'Uma curiosidade sobre lobos e o mundo', list: UTILITIES.trivia, pool: ['retrato', 'neve'], aliases: ['curiosidades'] }),
    textCommand({ name: 'fatoaleatorio', title: 'FATO ALEATÓRIO', emoji: '📚', about: 'Um fato aleatório sobre qualquer assunto', list: UTILITIES.randomFacts, pool: ['paisagem'], aliases: ['fatorandom'] }),
    textCommand({ name: 'motivacao', title: 'MOTIVAÇÃO', emoji: '💪', about: 'Uma frase de motivação', list: UTILITIES.motivation, pool: ['paisagem', 'neve', 'uivo'], aliases: ['motivar'] }),
    textCommand({ name: 'giflobo', title: 'GIF DE LOBO', emoji: '🐺', about: 'Mídia animada de lobo (GIF/vídeo curto)', pool: WOLF, kinds: ['video'], aliases: ['gifdelobo'] }),
    textCommand({ name: 'gifanime', title: 'GIF DE ANIME', emoji: '🎌', about: 'GIF de anime (provedor externo opcional)', pool: [], animeKind: 'gif' }),
    textCommand({ name: 'gifengracado', title: 'GIF ENGRAÇADO', emoji: '😂', about: 'Animação engraçada de bichinhos', pool: ['filhotes', 'gato', 'cachorro'], kinds: ['video'], aliases: ['gifengraçado'] }),
    textCommand({ name: 'fofura', title: 'FOFURA', emoji: '🧸', about: 'Uma dose de fofura', pool: ['filhotes', 'gato', 'cachorro'], kinds: ['image'], aliases: ['fofo'] }),
    textCommand({ name: 'paisagem', title: 'PAISAGEM', emoji: '🏞️', about: 'Uma paisagem bonita', pool: ['paisagem'], aliases: ['paisagens'] }),
    textCommand({ name: 'artealeatoria', title: 'ARTE ALEATÓRIA', emoji: '🎨', about: 'Uma obra de arte de domínio público', pool: ['arte'], aliases: ['arte'] }),
    { ...common, name: 'figurinhaaleatoria', aliases: ['figaleatoria'], emoji: '🏷️', description: 'Uma figurinha aleatória feita de uma imagem licenciada', usage: '!figurinhaaleatoria', groupOnly: false, run: randomSticker },
    { ...common, name: 'midiasocial', aliases: ['midiasfun'], emoji: '🔗', description: 'Dono: listar, adicionar e remover links de mídia', usage: '!midiasocial [lista|adicionar|remover]', groupOnly: false, ownerOnly: true, cooldown: 0, run: manageLinks },
  ];
}

module.exports = { definitions, WOLF, kindFromUrl };
