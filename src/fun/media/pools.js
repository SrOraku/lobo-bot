'use strict';

// Where media comes from, in one list per theme ("pool"):
//  1. the curated seed (wolf-media.json, links with license and credit),
//  2. links the owner added with !midiasocial (stored in the database),
//  3. files placed in src/assets/social/<pool>/ (your own media).
const fs = require('node:fs');
const path = require('node:path');

const SEED_FILE = path.join(__dirname, 'wolf-media.json');
const LOCAL_DIR = path.join(__dirname, '../../assets/social');
const LOCAL_KINDS = Object.freeze({ '.mp4': 'video', '.gif': 'video', '.webm': 'video', '.jpg': 'image', '.jpeg': 'image', '.png': 'image', '.webp': 'sticker' });
const POOL_NAME = /^[a-z0-9_-]{2,30}$/;
const POOL_NAMES = Object.freeze(['uivo', 'matilha', 'carinho', 'filhotes', 'dormindo', 'olhar', 'neve', 'corrida', 'retrato', 'gato', 'cachorro', 'paisagem', 'arte']);

function loadSeed(file = SEED_FILE) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data.pools === 'object' ? data.pools : {};
  } catch { return {}; }
}

function localEntries(pool, dir = LOCAL_DIR) {
  if (!POOL_NAME.test(pool)) return [];
  const folder = path.join(dir, pool);
  try {
    return fs.readdirSync(folder).filter(name => LOCAL_KINDS[path.extname(name).toLowerCase()]).sort()
      .map(name => ({ id: `local:${pool}/${name}`, pool, source: 'local', kind: LOCAL_KINDS[path.extname(name).toLowerCase()], file: path.join(folder, name), credit: null }));
  } catch { return []; }
}

function entriesFor(poolKeys, { store, seed = loadSeed(), dir = LOCAL_DIR } = {}) {
  const found = [];
  for (const pool of [...new Set(poolKeys)]) {
    for (const item of seed[pool] || []) found.push({ id: item.id || item.url, pool, source: 'seed', kind: item.kind, url: item.url, credit: item.credit || null, license: item.license || null });
    try { for (const link of store?.links(pool) || []) found.push({ id: `link:${link.id}`, pool, source: 'link', kind: link.kind, url: link.url, credit: link.credit, license: link.license }); } catch { /* the database is optional here */ }
    found.push(...localEntries(pool, dir));
  }
  return found;
}

const creditOf = entry => [entry.credit, entry.license].filter(Boolean).join(' • ') || null;

module.exports = { loadSeed, localEntries, entriesFor, creditOf, POOL_NAME, POOL_NAMES, LOCAL_KINDS, SEED_FILE, LOCAL_DIR };
