'use strict';

// Downloads a public media file without trusting the URL: https only, no
// internal addresses (checked on the address actually connected, so DNS tricks
// do not help), bounded size and time, allow-listed content types.
const dns = require('node:dns');
const https = require('node:https');
const net = require('node:net');

const USER_AGENT = 'LoboBot-Entretenimento/1.0 (+https://github.com/SrOraku/lobo-bot)';
const TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm', 'video/ogg', 'application/ogg']);
const MAX_REDIRECTS = 3;

function failure(code, message) { return Object.assign(new Error(message), { code }); }

function isPublicV4(address) {
  const [a, b] = address.split('.').map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 168 || (b === 0 && address.split('.')[2] === '0'))) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  return true;
}
// Eight 16-bit groups of an IPv6 address (handles "::" and a trailing dotted IPv4).
function ipv6Groups(address) {
  let text = address.toLowerCase().split('%')[0];
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted) {
    const [a, b, c, d] = dotted[1].split('.').map(Number);
    text = text.slice(0, dotted.index) + ((a << 8) | b).toString(16) + ':' + ((c << 8) | d).toString(16);
  }
  const [head, tail] = text.split('::');
  const left = head ? head.split(':') : [], right = tail === undefined ? [] : tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  return groups.length === 8 ? groups.map(group => parseInt(group || '0', 16)) : null;
}
function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return isPublicV4(address);
  if (family !== 6) return false;
  const groups = ipv6Groups(address);
  if (!groups || groups.some(group => !Number.isInteger(group))) return false;
  const embedded = `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  if (groups.slice(0, 5).every(group => group === 0) && groups[5] === 0xffff) return isPublicV4(embedded); // ::ffff:a.b.c.d
  if (groups.slice(0, 6).every(group => group === 0)) return false; // ::, ::1 and IPv4-compatible forms
  const first = groups[0];
  if ((first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00) return false; // unique-local, link-local, multicast
  if (first === 0x2002 || first === 0x64 || (first === 0x2001 && groups[1] === 0)) return false; // 6to4, NAT64 and Teredo can hide IPv4 hosts
  return true;
}

function assertPublicUrl(value) {
  let url;
  try { url = new URL(String(value)); } catch { throw failure('FUN_MEDIA_URL', 'Link de mídia inválido.'); }
  if (url.protocol !== 'https:') throw failure('FUN_MEDIA_URL', 'Só links https são aceitos.');
  if (url.username || url.password) throw failure('FUN_MEDIA_URL', 'Links com usuário e senha não são aceitos.');
  if (url.port && url.port !== '443') throw failure('FUN_MEDIA_URL', 'Portas personalizadas não são aceitas.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || (net.isIP(host) && !isPublicAddress(host))) throw failure('FUN_MEDIA_URL', 'Este endereço não é público.');
  return url;
}

function guardedLookup(hostname, options, callback) {
  const wanted = typeof options === 'function' ? {} : options || {};
  const done = typeof options === 'function' ? options : callback;
  dns.lookup(hostname, { ...wanted, all: true }, (error, addresses) => {
    if (error) return done(error);
    const list = (Array.isArray(addresses) ? addresses : [{ address: addresses, family: net.isIP(addresses) }]).filter(item => isPublicAddress(item.address));
    if (!list.length) return done(failure('FUN_MEDIA_BLOCKED', 'Endereço não permitido.'));
    return wanted.all ? done(null, list) : done(null, list[0].address, list[0].family);
  });
}

function fetchOnce(url, { maxBytes, timeoutMs, request, lookup, signal }) {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: 'GET', headers: { 'User-Agent': USER_AGENT, Accept: 'image/*,video/*' }, lookup, timeout: timeoutMs, signal }, res => {
      const status = res.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) { res.resume(); return resolve({ redirect: new URL(res.headers.location, url).href }); }
      if (status !== 200) { res.resume(); return reject(failure('FUN_MEDIA_HTTP', `A fonte respondeu ${status}.`)); }
      const declared = Number(res.headers['content-length'] || 0);
      if (declared > maxBytes) { res.destroy(); return reject(failure('FUN_MEDIA_SIZE', 'Arquivo grande demais.')); }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { res.destroy(); reject(failure('FUN_MEDIA_SIZE', 'Arquivo grande demais.')); return; }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ buffer: Buffer.concat(chunks), type: String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase() }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(failure('FUN_MEDIA_TIMEOUT', 'A fonte demorou demais.')));
    req.on('error', reject);
    req.end();
  });
}

async function safeDownload(link, { maxBytes = 12 * 1024 * 1024, timeoutMs = 10_000, types = TYPES, request = https.request, lookup = guardedLookup } = {}) {
  let url = assertPublicUrl(link).href;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const result = await fetchOnce(url, { maxBytes, timeoutMs, request, lookup });
    if (result.redirect) { url = assertPublicUrl(result.redirect).href; continue; }
    if (!types.includes(result.type)) throw failure('FUN_MEDIA_TYPE', 'Tipo de arquivo não permitido.');
    if (!result.buffer.length) throw failure('FUN_MEDIA_EMPTY', 'Arquivo vazio.');
    return { buffer: result.buffer, type: result.type, url };
  }
  throw failure('FUN_MEDIA_REDIRECTS', 'Redirecionamentos demais.');
}

module.exports = { safeDownload, assertPublicUrl, isPublicAddress, guardedLookup, TYPES, USER_AGENT };
