'use strict';

// Two group features that react to ordinary messages:
//  - autofigurinha: photos and videos become stickers signed with the group and the sender;
//  - figurinhasom: a registered sticker plays its sound as a voice note.
// Both run detached from the message pipeline, are bounded, and never throw.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { inspect } = require('../activations/message-rules');
const { renderStickerVideo, MAX_SECONDS } = require('../media/sticker-video');
const { encodeStaticSticker, metadataFor, withMetadata } = require('../media/sticker-tools');
const { DEFAULT_AUTO_PACK, DEFAULT_AUTO_AUTHOR } = require('../stickers/signature');

const MAX_AUTO_BYTES = 8 * 1024 * 1024;
const AUTO_USER_MS = 5_000;
const AUTO_CHAT_WINDOW_MS = 60_000;
const AUTO_CHAT_LIMIT = 8;
const SOUND_USER_MS = 10_000;
const SOUND_CHAT_MS = 4_000;
const SEEN_TTL_MS = 10 * 60_000;
const TABLE_LIMIT = 5000;

function createLimiter({ concurrent = 2, waiting = 6 } = {}) {
  let running = 0;
  const queue = [];
  function next() {
    while (running < concurrent && queue.length) {
      const job = queue.shift();
      running++;
      job().finally(() => { running--; next(); });
    }
  }
  return {
    run(task) {
      if (queue.length >= waiting) return false;
      queue.push(() => Promise.resolve().then(task).catch(() => {}));
      next();
      return true;
    },
    get pending() { return queue.length + running; },
  };
}

// WhatsApp identifies a sticker file by its SHA-256, delivered as bytes or base64.
function hashOf(value) {
  const bytes = typeof value === 'string' ? Buffer.from(value, 'base64') : value && typeof value.length === 'number' ? Buffer.from(value) : null;
  return bytes?.length === 32 ? bytes.toString('hex') : null;
}

function createStickerAutomation({
  enabled = (jid, id) => require('../activations/manager').manager.isEnabled(jid, id),
  prefix = () => require('../config').get('PREFIX'),
  now = Date.now,
  download = (node, type) => require('../commands/stickers').downloadMedia(node, type),
  sounds = () => require('../stickers/sounds').createSounds(require('../utils/database')),
  settings = jid => require('../stickers/settings').settingsFor(jid),
  renderVideo = renderStickerVideo,
  temporaryRoot = os.tmpdir(),
  limiter = createLimiter(),
  log = (data, message) => require('../utils/helpers').logger.warn(data, message),
} = {}) {
  let library;
  const soundLibrary = () => library ||= sounds();
  const until = new Map(), seen = new Map(), recent = new Map();

  function prune(at) {
    for (const table of [until, seen]) {
      if (table.size < TABLE_LIMIT) continue;
      for (const [key, expires] of table) if (expires <= at) table.delete(key);
      if (table.size >= TABLE_LIMIT) table.clear();
    }
    if (recent.size >= TABLE_LIMIT) recent.clear();
  }
  const cooling = (key, at) => (until.get(key) ?? 0) > at;
  const mark = (key, ms, at) => until.set(key, at + ms);

  async function playSound(sock, msg, ctx, node) {
    if (!enabled(ctx.jid, 'figurinhasom')) return false;
    const hash = hashOf(node.fileSha256);
    if (!hash) return false;
    const at = now(), chatKey = 'sound:' + ctx.jid, userKey = chatKey + ':' + ctx.sender;
    if (cooling(chatKey, at) || cooling(userKey, at)) return false;
    prune(at);
    const found = soundLibrary().play(ctx.jid, hash);
    if (!found) return false;
    mark(chatKey, SOUND_CHAT_MS, at);
    mark(userKey, SOUND_USER_MS, at);
    sock.sendMessage(ctx.jid, { audio: found.audio, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: msg })
      .catch(error => log({ component: 'figsom', code: error.code || 'FIGSOM_SEND_FAILED' }, 'Não consegui tocar a figurinha de som.'));
    return true;
  }

  async function convert(sock, msg, ctx, node, type) {
    let directory;
    try {
      const buffer = await download(node, type);
      directory = fs.mkdtempSync(path.join(temporaryRoot, 'lobo-autofig-'));
      const output = path.join(directory, 'sticker.webp');
      if (type === 'videoMessage') {
        const input = path.join(directory, 'input');
        fs.writeFileSync(input, buffer);
        await renderVideo(input, output, { seconds: Number(node.seconds) || undefined });
      } else {
        const canvas = await require('sharp')(buffer, { limitInputPixels: 25000000 }).rotate()
          .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
        fs.writeFileSync(output, await encodeStaticSticker(canvas));
      }
      const own = settings(ctx.jid) || {};
      const metadata = await metadataFor(sock, ctx, { packname: own.pack || DEFAULT_AUTO_PACK, author: own.author || DEFAULT_AUTO_AUTHOR });
      await sock.sendMessage(ctx.jid, { sticker: withMetadata(fs.readFileSync(output), metadata) }, { quoted: msg });
    } catch (error) {
      log({ component: 'autofigurinha', code: error.code || 'AUTOFIG_FAILED' }, 'Não consegui criar a figurinha automática.');
    } finally {
      if (directory) fs.rmSync(directory, { recursive: true, force: true });
    }
  }

  async function autoSticker(sock, msg, ctx, node, type) {
    if (!enabled(ctx.jid, 'autofigurinha')) return false;
    if (String(ctx.body || '').trim().startsWith(prefix())) return false;
    if (Number(node.fileLength) > MAX_AUTO_BYTES) return false;
    if (type === 'videoMessage' && Number(node.seconds) > MAX_SECONDS) return false;
    const at = now(), id = ctx.jid + ':' + msg.key.id, userKey = 'auto:' + ctx.jid + ':' + ctx.sender;
    prune(at);
    if ((seen.get(id) ?? 0) > at) return true;
    if (cooling(userKey, at)) return false;
    const window = (recent.get(ctx.jid) || []).filter(time => at - time < AUTO_CHAT_WINDOW_MS);
    if (window.length >= AUTO_CHAT_LIMIT) return false;
    if (!limiter.run(() => convert(sock, msg, ctx, node, type))) return false;
    seen.set(id, at + SEEN_TTL_MS);
    mark(userKey, AUTO_USER_MS, at);
    recent.set(ctx.jid, [...window, at]);
    return true;
  }

  async function handle(sock, msg, ctx) {
    if (!ctx?.isGroup || !ctx.jid?.endsWith('@g.us') || msg.key?.fromMe || !msg.key?.id || ctx.user?.banned || ctx.user?.muted) return false;
    const info = inspect(msg.message);
    if (info.viewOnce) return false;
    const content = info.message;
    if (content.stickerMessage) return playSound(sock, msg, ctx, content.stickerMessage);
    if (content.imageMessage) return autoSticker(sock, msg, ctx, content.imageMessage, 'imageMessage');
    if (content.videoMessage) return autoSticker(sock, msg, ctx, content.videoMessage, 'videoMessage');
    return false;
  }

  return { handle };
}

let shared;
// Used by the message pipeline and by the activation registry; failures stay silent.
async function handleStickerAutomation(sock, msg, ctx) {
  try {
    return await (shared ||= createStickerAutomation()).handle(sock, msg, ctx);
  } catch (error) {
    try { require('../utils/helpers').logger.warn({ component: 'sticker-automation', code: error.code || 'STICKER_AUTOMATION_FAILED' }, 'Falha na automação de figurinhas.'); } catch { /* logging is best effort */ }
    return false;
  }
}

module.exports = { createStickerAutomation, createLimiter, handleStickerAutomation, hashOf, MAX_AUTO_BYTES };
