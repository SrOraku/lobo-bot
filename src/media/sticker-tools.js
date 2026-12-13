'use strict';
// Utilidades compartilhadas por !s e !sfundo: codificação dentro do limite
// do WhatsApp e pacote/autor gravados no EXIF da figurinha.
const config = require('../config');
const { setStickerMetadata } = require('./webp-exif');
const { renderSignature } = require('../stickers/signature');

const DEFAULT_PACK = '{bot}';
const DEFAULT_AUTHOR = 'Pedido por {nome}';
const QUALITY_STEPS = Object.freeze([92, 86, 80, 72, 64, 56, 48, 40]);
const MAX_STICKER_BYTES = 100 * 1024;
const PLACEHOLDER = /\{(nome|grupo|bot|dono|data)\}/giu;

function today(now = new Date()) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(now);
}

function fillTemplate(template, values) {
  return String(template ?? '').replace(PLACEHOLDER, (_, key) => String(values[key.toLowerCase()] ?? '')).replace(/\s+/gu, ' ').trim();
}

// Modelos de grupo (!legendafig) valem antes do .env; só consulta o banco em grupos.
function groupTemplates(ctx) {
  if (!String(ctx.jid || '').endsWith('@g.us')) return null;
  return require('../stickers/settings').settingsFor(ctx.jid);
}

async function groupName(sock, ctx) {
  if (!String(ctx.jid || '').endsWith('@g.us')) return 'Chat privado';
  const known = ctx.groupName || require('../utils/group-names').groupNames.nameOf(ctx.jid);
  if (known) return known;
  try { return (await sock.groupMetadata(ctx.jid))?.subject || 'Grupo'; } catch { return 'Grupo'; }
}

// Monta pacote e autor: texto passado em `overrides`, depois o modelo do grupo,
// depois STICKER_PACK/STICKER_AUTHOR. Aceita {grupo} e #nomegp#; o nome do grupo
// só é consultado quando algum modelo o usa, para não gastar uma chamada à toa.
async function metadataFor(sock, ctx = {}, overrides = {}) {
  const group = overrides.packname && overrides.author ? null : groupTemplates(ctx);
  const pack = overrides.packname || group?.pack || config.get('STICKER_PACK') || DEFAULT_PACK;
  const author = overrides.author || group?.author || config.get('STICKER_AUTHOR') || DEFAULT_AUTHOR;
  const values = {
    nome: ctx.pushName || ctx.user?.name || 'Lobo',
    bot: config.get('BOT_NAME'),
    dono: config.get('DEVELOPER_NAME') || config.get('BOT_NAME'),
    data: today(overrides.now),
    grupo: '',
  };
  if (/\{grupo\}|#nomegp#/iu.test(pack + '\n' + author)) values.grupo = await groupName(sock, ctx);
  return { packname: renderSignature(pack, values) || values.bot, author: renderSignature(author, values), emojis: overrides.emojis || [] };
}

// "!s pacote | autor" — texto livre; marcadores também valem aqui.
function parseStickerArgs(args = []) {
  const text = args.join(' ').trim();
  if (!text) return {};
  const [packname, ...rest] = text.split('|');
  const author = rest.join('|').trim();
  return { packname: packname.trim() || undefined, author: author || undefined };
}

// Figurinhas estáticas acima de ~100 KB são recusadas ou recomprimidas pelo
// WhatsApp; a qualidade cai em degraus até caber, preservando o alpha.
// `steps` permite começar mais leve (!figefeito qualidade media/leve).
async function encodeStaticSticker(input, { raw, maxBytes = MAX_STICKER_BYTES, steps = QUALITY_STEPS } = {}) {
  const sharp = require('sharp');
  let last;
  for (const quality of steps) {
    last = await sharp(input, raw ? { raw } : { limitInputPixels: 25000000 })
      .webp({ quality, alphaQuality: quality >= 72 ? 100 : 90, effort: 4, smartSubsample: true })
      .toBuffer();
    if (last.length <= maxBytes) return last;
  }
  return last;
}

// Metadados nunca podem impedir o envio: se o WebP for incomum, a
// figurinha segue sem pacote em vez de falhar.
function withMetadata(webp, metadata) {
  try {
    return setStickerMetadata(webp, metadata);
  } catch {
    return webp;
  }
}

module.exports = { DEFAULT_PACK, DEFAULT_AUTHOR, QUALITY_STEPS, MAX_STICKER_BYTES, fillTemplate, metadataFor, parseStickerArgs, encodeStaticSticker, withMetadata, today };
