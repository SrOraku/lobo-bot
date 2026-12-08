'use strict';

// Disk cache of prepared media, keyed by source. Old files are dropped when the
// folder passes its size limit, so the cache never fills the disk.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const EXTENSIONS = Object.freeze({ '.mp4': 'video', '.jpg': 'image', '.png': 'image', '.webp': 'image' });

function createMediaCache({ dir, maxBytes = 150 * 1024 * 1024, keepBytes = 110 * 1024 * 1024 } = {}) {
  const keyOf = source => crypto.createHash('sha1').update(String(source)).digest('hex');
  const ensure = () => fs.mkdirSync(dir, { recursive: true });

  function find(source) {
    const key = keyOf(source);
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!name.startsWith(key + '.')) continue;
        const extension = path.extname(name), kind = EXTENSIONS[extension];
        if (kind) return { path: path.join(dir, name), kind, extension };
      }
    } catch { /* an empty or missing folder is just a cache miss */ }
    return null;
  }
  function read(source) {
    const hit = find(source);
    if (!hit) return null;
    try { fs.utimesSync(hit.path, new Date(), new Date()); return { ...hit, buffer: fs.readFileSync(hit.path) }; } catch { return null; }
  }
  function write(source, extension, buffer) {
    if (!EXTENSIONS[extension]) throw Error('Extensão de cache inválida.');
    ensure();
    const file = path.join(dir, keyOf(source) + extension), temp = file + '.tmp-' + process.pid + '-' + Date.now();
    fs.writeFileSync(temp, buffer);
    fs.renameSync(temp, file);
    evict();
    return { path: file, kind: EXTENSIONS[extension], extension, buffer };
  }
  function evict() {
    let entries;
    try { entries = fs.readdirSync(dir).filter(name => !name.includes('.tmp-')).map(name => ({ name, ...fs.statSync(path.join(dir, name)) })); } catch { return; }
    let total = entries.reduce((sum, entry) => sum + entry.size, 0);
    if (total <= maxBytes) return;
    for (const entry of entries.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (total <= keepBytes) break;
      try { fs.unlinkSync(path.join(dir, entry.name)); total -= entry.size; } catch { /* another process may have removed it */ }
    }
  }
  return { read, write, find, evict, keyOf };
}

module.exports = { createMediaCache, EXTENSIONS };
