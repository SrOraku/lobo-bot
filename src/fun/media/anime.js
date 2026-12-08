'use strict';

// Optional provider of anime reaction GIFs (nekos.best public API). It only
// feeds !gifanime and !memeanime; everything else uses wolf-themed pools. A
// failing provider is paused for a while and the commands answer in text.
const { safeDownload } = require('./safe-download');

const API = 'https://nekos.best/api/v2/';
const CATEGORIES = Object.freeze({
  gif: ['hug', 'pat', 'wave', 'dance', 'smile', 'happy', 'highfive', 'laugh', 'wink', 'thumbsup', 'nod', 'cuddle', 'handhold', 'blush'],
  meme: ['laugh', 'facepalm', 'shrug', 'smug', 'pout', 'baka', 'bored', 'stare', 'think', 'yawn'],
});

async function defaultFetchJson(url) {
  const { buffer } = await safeDownload(url, { types: ['application/json'], maxBytes: 300_000, timeoutMs: 6000 });
  return JSON.parse(buffer.toString('utf8'));
}

function createAnimeProvider({ fetchJson = defaultFetchJson, now = Date.now, random = Math.random, ttl = 3_600_000, threshold = 3, pause = 15 * 60_000 } = {}) {
  const shelves = new Map();
  let failures = 0, pausedUntil = 0;

  async function shelf(category) {
    const cached = shelves.get(category);
    if (cached && cached.expires > now() && cached.items.length) return cached.items;
    const data = await fetchJson(`${API}${encodeURIComponent(category)}?amount=10`);
    const items = (Array.isArray(data?.results) ? data.results : []).filter(item => typeof item?.url === 'string' && /^https:\/\//.test(item.url))
      .map(item => ({ url: item.url, anime: typeof item.anime_name === 'string' ? item.anime_name.slice(0, 60) : null }));
    if (!items.length) throw Object.assign(new Error('Resposta sem GIFs.'), { code: 'FUN_MEDIA_PROVIDER' });
    shelves.set(category, { items, expires: now() + ttl });
    return items;
  }

  // → an entry like the other pools use, or null when the provider is unavailable.
  async function pick(kind = 'gif') {
    if (pausedUntil > now()) return null;
    const list = CATEGORIES[kind] || CATEGORIES.gif, category = list[Math.min(list.length - 1, Math.floor(random() * list.length))];
    try {
      const items = await shelf(category), item = items[Math.min(items.length - 1, Math.floor(random() * items.length))];
      failures = 0;
      return { id: 'anime:' + item.url, pool: 'anime', source: 'provider', kind: 'video', url: item.url, credit: `GIF via nekos.best${item.anime ? ' • anime: ' + item.anime : ''}`, license: null };
    } catch {
      failures += 1;
      if (failures >= threshold) { pausedUntil = now() + pause; failures = 0; }
      return null;
    }
  }
  return { pick, CATEGORIES, get paused() { return pausedUntil > now(); } };
}

module.exports = { createAnimeProvider, CATEGORIES };
