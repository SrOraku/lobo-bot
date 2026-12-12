'use strict';

// Picks, prepares and sends themed media. It never blocks an answer: slow or
// failing media fall back to the text reply, and a slow download keeps going in
// the background so the next request finds it in the cache.
const fs = require('node:fs');
const path = require('node:path');
const { entriesFor, creditOf } = require('./pools');
const { createMediaCache } = require('./cache');
const { safeDownload } = require('./safe-download');
const { prepare } = require('./convert');
const { shuffle, secure } = require('../core/random');

const CAPTION_LIMIT = 1000;
const ATTEMPTS = 3;

function createMedia({
  store, seed, localDir, cache, download = safeDownload, convert = prepare, anime = null, random = secure, now = Date.now,
  budgetMs = 6000, badMs = 30 * 60_000, maxDownload = 20 * 1024 * 1024, providerMs = 2500,
} = {}) {
  const bad = new Map(), loading = new Map();

  const usable = entry => (bad.get(entry.id) ?? 0) <= now();
  const markBad = entry => bad.set(entry.id, now() + badMs);

  async function fetchPrepared(entry) {
    const key = entry.source === 'local' ? 'file:' + entry.file : entry.url;
    const hit = cache.read(key);
    if (hit) return { buffer: hit.buffer, kind: hit.kind, credit: creditOf(entry) };
    let buffer, type;
    if (entry.source === 'local') {
      buffer = fs.readFileSync(entry.file);
      type = entry.kind === 'video' ? 'video/mp4' : 'image/' + (path.extname(entry.file).slice(1) || 'png');
    } else {
      ({ buffer, type } = await download(entry.url, { maxBytes: entry.kind === 'image' ? 8 * 1024 * 1024 : maxDownload }));
    }
    if (entry.kind === 'sticker') { cache.write(key, '.webp', buffer); return { buffer, kind: 'sticker', credit: creditOf(entry) }; }
    const ready = await convert(buffer, type, entry.kind);
    cache.write(key, ready.extension, ready.buffer);
    return { buffer: ready.buffer, kind: ready.kind, credit: creditOf(entry) };
  }
  // One download per source at a time, shared by concurrent requests.
  function load(entry) {
    const key = entry.id;
    if (!loading.has(key)) loading.set(key, fetchPrepared(entry).finally(() => loading.delete(key)));
    return loading.get(key);
  }
  function withinBudget(promise, ms) {
    promise.catch(() => {});
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Object.assign(new Error('Mídia demorou demais.'), { code: 'FUN_MEDIA_TIMEOUT' })), ms);
      promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
    });
  }

  function candidates(poolKeys, kinds) {
    const all = entriesFor(poolKeys, { store, seed, dir: localDir }).filter(usable);
    const preferred = kinds ? all.filter(entry => kinds.includes(entry.kind)) : all;
    return shuffle(preferred.length ? preferred : all, random);
  }

  // A provider that is slow to answer never delays the reply: after providerMs the wolf media is used.
  async function providerPick(animeKind) {
    if (!animeKind || !anime) return null;
    try { const extra = await withinBudget(Promise.resolve().then(() => anime.pick(animeKind)), providerMs); return extra && usable(extra) ? extra : null; } catch { return null; }
  }

  // → { entry, ... } ready to send, or null.
  // Order: `prefer` pools (media made for this very command: local files or owner links), the provider GIF, then the themed pools.
  async function resolve(poolKeys, { kinds, animeKind, prefer } = {}) {
    const own = prefer?.length ? candidates(prefer, kinds).filter(entry => entry.source !== 'seed') : [];
    const ownIds = new Set(own.map(entry => entry.id));
    const list = [...own];
    const extra = own.length ? null : await providerPick(animeKind);
    if (extra) list.push(extra);
    list.push(...candidates(poolKeys, kinds).filter(entry => !ownIds.has(entry.id)));
    const deadline = now() + budgetMs;
    for (const entry of list.slice(0, ATTEMPTS)) {
      const left = deadline - now();
      if (left <= 0) break;
      try { return { entry, ...(await withinBudget(load(entry), left)) }; } catch { markBad(entry); }
    }
    return null;
  }

  // true when media with the text caption was sent; false means "send the text yourself".
  async function send(sock, ctx, { pool, text, mentions = [], options, kinds, animeKind, prefer }) {
    if (!text || text.length > CAPTION_LIMIT) return false;
    const poolKeys = (Array.isArray(pool) ? pool : [pool]).filter(Boolean);
    const loaded = await resolve(poolKeys, { kinds, animeKind, prefer: (Array.isArray(prefer) ? prefer : [prefer]).filter(Boolean) });
    if (!loaded) return false;
    const credit = loaded.credit ? `\n🎞️ _${loaded.credit}_` : '', caption = text + credit, extra = mentions.length ? { mentions } : {};
    if (loaded.kind === 'sticker') {
      await sock.sendMessage(ctx.jid, { text, ...extra }, options);
      await sock.sendMessage(ctx.jid, { sticker: loaded.buffer }, options);
      return true;
    }
    const payload = loaded.kind === 'video' ? { video: loaded.buffer, mimetype: 'video/mp4', gifPlayback: true, caption, ...extra } : { image: loaded.buffer, caption, ...extra };
    await sock.sendMessage(ctx.jid, payload, options);
    return true;
  }

  const available = poolKeys => entriesFor(poolKeys, { store, seed, dir: localDir }).length;
  // Confirms that a link can be downloaded before it is saved.
  const verify = async url => { const { type } = await download(url, { maxBytes: maxDownload, timeoutMs: 8000 }); return type; };
  return { send, resolve, available, candidates, verify };
}

function createDefaultMedia({ store } = {}) {
  if (String(process.env.FUN_MEDIA || '').toLowerCase() === 'off') return null;
  const anime = String(process.env.FUN_ANIME_GIFS || '').toLowerCase() === 'off' ? null : require('./anime').createAnimeProvider();
  return createMedia({ store, anime, cache: createMediaCache({ dir: path.join(__dirname, '../../../data/fun-media-cache') }) });
}

module.exports = { createMedia, createDefaultMedia, CAPTION_LIMIT };
