'use strict';

// Optional providers of anime reaction GIFs. Both are free public APIs without
// key, account or per-request charge (nekos.best first, waifu.pics as backup).
// They feed !gifanime / !memeanime and the social interactions (a kick GIF for
// !chute, a hug GIF for !abraco...). Everything stays optional:
//  • answers are kept on a "shelf" for an hour, so a popular action costs about
//    one request per hour and per category instead of one per message;
//  • a global budget caps the requests per minute (polite with the public limits);
//  • a failing category or source is paused for a while and the command simply
//    uses the wolf media or the text answer instead.
const { safeDownload } = require('./safe-download');

const CATEGORIES = Object.freeze({
  gif: ['hug', 'pat', 'wave', 'dance', 'smile', 'happy', 'highfive', 'laugh', 'wink', 'thumbsup', 'nod', 'cuddle', 'handhold', 'blush'],
  meme: ['laugh', 'facepalm', 'shrug', 'smug', 'pout', 'baka', 'bored', 'stare', 'think', 'yawn'],
});

// Generic action -> category name in each provider (null = the provider has no such category).
const ACTIONS = Object.freeze({
  kick: { nekos: 'kick', waifu: 'kick' }, slap: { nekos: 'slap', waifu: 'slap' }, bonk: { nekos: 'slap', waifu: 'bonk' },
  yeet: { nekos: 'yeet', waifu: 'yeet' }, poke: { nekos: 'poke', waifu: 'poke' }, tickle: { nekos: 'tickle', waifu: null },
  hug: { nekos: 'hug', waifu: 'hug' }, glomp: { nekos: 'hug', waifu: 'glomp' }, cuddle: { nekos: 'cuddle', waifu: 'cuddle' },
  kiss: { nekos: 'kiss', waifu: 'kiss' }, pat: { nekos: 'pat', waifu: 'pat' }, dance: { nekos: 'dance', waifu: 'dance' },
  handshake: { nekos: 'handshake', waifu: 'highfive' }, handhold: { nekos: 'handhold', waifu: 'handhold' }, highfive: { nekos: 'highfive', waifu: 'highfive' },
  wave: { nekos: 'wave', waifu: 'wave' }, happy: { nekos: 'happy', waifu: 'happy' }, smile: { nekos: 'smile', waifu: 'smile' },
  thumbsup: { nekos: 'thumbsup', waifu: 'smile' }, blush: { nekos: 'blush', waifu: 'blush' }, feed: { nekos: 'feed', waifu: 'nom' },
  wink: { nekos: 'wink', waifu: 'wink' }, sleep: { nekos: 'sleep', waifu: null }, stare: { nekos: 'stare', waifu: 'smug' },
  smug: { nekos: 'smug', waifu: 'smug' }, nod: { nekos: 'nod', waifu: null }, laugh: { nekos: 'laugh', waifu: 'happy' },
  pout: { nekos: 'pout', waifu: null }, cry: { nekos: 'cry', waifu: 'cry' }, run: { nekos: 'run', waifu: null },
});
// Every category name these modules may ever request (nothing typed by users reaches the URL).
const KNOWN = new Set([...CATEGORIES.gif, ...CATEGORIES.meme, ...Object.values(ACTIONS).flatMap(item => [item.nekos, item.waifu]).filter(Boolean)]);

const SOURCES = Object.freeze([
  { id: 'nekos', label: 'nekos.best', url: category => `https://nekos.best/api/v2/${encodeURIComponent(category)}?amount=10`,
    parse: data => (Array.isArray(data?.results) ? data.results : []).map(item => ({ url: item?.url, anime: typeof item?.anime_name === 'string' ? item.anime_name.slice(0, 60) : null })) },
  { id: 'waifu', label: 'waifu.pics', url: category => `https://api.waifu.pics/sfw/${encodeURIComponent(category)}`,
    parse: data => [{ url: data?.url, anime: null }], grows: true },
]);

async function defaultFetchJson(url) {
  const { buffer } = await safeDownload(url, { types: ['application/json'], maxBytes: 300_000, timeoutMs: 6000 });
  return JSON.parse(buffer.toString('utf8'));
}

// kind: 'gif' | 'meme' (a random category of that list), an action of ACTIONS ('kick', 'hug'...) or a known category.
function categoriesFor(kind, random) {
  if (ACTIONS[kind]) return { ...ACTIONS[kind] };
  const list = CATEGORIES[kind];
  const category = list ? list[Math.min(list.length - 1, Math.floor(random() * list.length))] : KNOWN.has(kind) ? kind : CATEGORIES.gif[Math.min(CATEGORIES.gif.length - 1, Math.floor(random() * CATEGORIES.gif.length))];
  return { nekos: category, waifu: category };
}

function createAnimeProvider({
  fetchJson = defaultFetchJson, now = Date.now, random = Math.random, ttl = 3_600_000, threshold = 3, pause = 15 * 60_000,
  sources = SOURCES, perMinute = 20, shelfSize = 12,
} = {}) {
  const shelves = new Map(), categoryFailures = new Map(), sourceState = new Map(sources.map(source => [source.id, { failures: 0, pausedUntil: 0 }]));
  let window = { start: 0, used: 0 };

  function spend() {
    const at = now();
    if (at - window.start >= 60_000) window = { start: at, used: 0 };
    if (window.used >= perMinute) return false;
    window.used += 1;
    return true;
  }
  const keyOf = (source, category) => `${source.id}:${category}`;
  function failed(source, category) {
    const key = keyOf(source, category), state = sourceState.get(source.id), count = (categoryFailures.get(key)?.count ?? 0) + 1;
    categoryFailures.set(key, { count, until: count >= 2 ? now() + pause : 0 });
    state.failures += 1;
    if (state.failures >= threshold) { state.pausedUntil = now() + pause; state.failures = 0; }
  }
  const available = (source, category) => category && KNOWN.has(category) && sourceState.get(source.id).pausedUntil <= now() && (categoryFailures.get(keyOf(source, category))?.until ?? 0) <= now();

  async function shelf(source, category) {
    const key = keyOf(source, category), cached = shelves.get(key), fresh = cached && cached.expires > now() && cached.items.length;
    // A source that answers one GIF per request fills its shelf over a few requests, then serves from it.
    if (fresh && (!source.grows || cached.items.length >= shelfSize)) return cached.items;
    if (!spend()) { if (cached?.items.length) return cached.items; throw Object.assign(new Error('Limite de requisições.'), { code: 'FUN_MEDIA_BUDGET', budget: true }); }
    const items = source.parse(await fetchJson(source.url(category))).filter(item => typeof item?.url === 'string' && /^https:\/\//.test(item.url));
    if (!items.length) throw Object.assign(new Error('Resposta sem GIFs.'), { code: 'FUN_MEDIA_PROVIDER' });
    const merged = source.grows && fresh ? [...new Map([...cached.items, ...items].map(item => [item.url, item])).values()].slice(-shelfSize) : items;
    shelves.set(key, { items: merged, expires: fresh ? cached.expires : now() + ttl });
    return merged;
  }

  // → an entry like the other pools use, or null when no provider can answer now.
  async function pick(kind = 'gif') {
    const wanted = categoriesFor(kind, random);
    for (const source of sources) {
      const category = wanted[source.id];
      if (!available(source, category)) continue;
      try {
        const items = await shelf(source, category), item = items[Math.min(items.length - 1, Math.floor(random() * items.length))];
        sourceState.get(source.id).failures = 0;
        categoryFailures.delete(keyOf(source, category));
        return { id: 'anime:' + item.url, pool: 'anime', source: 'provider', kind: 'video', url: item.url, credit: `GIF via ${source.label}${item.anime ? ' • anime: ' + item.anime : ''}`, license: null };
      } catch (error) {
        if (error?.budget) return null;
        failed(source, category);
      }
    }
    return null;
  }
  const paused = () => sources.every(source => sourceState.get(source.id).pausedUntil > now());
  return { pick, CATEGORIES, ACTIONS, get paused() { return paused(); } };
}

module.exports = { createAnimeProvider, CATEGORIES, ACTIONS, SOURCES, KNOWN };
