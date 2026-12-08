'use strict';
// Autenticação do painel web: link de uso único → sessão curta, presa ao dono que pediu.
// Nada de senha: quem prova ser dono é o WhatsApp (o comando !painel no privado).
// Só o hash (SHA-256) de tokens e sessões fica na memória; o valor em claro existe apenas no link e no cookie.

const crypto = require('node:crypto');

const DEFAULTS = {
  linkTtlMs: 5 * 60_000,          // o link vale 5 minutos e funciona uma única vez
  idleMs: 30 * 60_000,            // sem uso por 30 minutos, a sessão cai
  absoluteMs: 8 * 3600_000,       // e nenhuma sessão passa de 8 horas
  maxSessionsPerOwner: 5,
  maxPendingLinks: 50,
};
// Modo de teste sem HTTPS (PANEL_ALLOW_HTTP=1): tudo vale por muito menos tempo.
const INSECURE = { linkTtlMs: 2 * 60_000, idleMs: 10 * 60_000, absoluteMs: 30 * 60_000 };

const sha256 = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const random = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const digits = value => String(value || '').replace(/\D/g, '');

function safeEqual(a, b) {
  const left = Buffer.from(String(a)); const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

// Limitador de janela fixa com memória limitada: chaves novas nunca crescem sem teto.
function createLimiter({ max, windowMs, now = Date.now, maxKeys = 5000 }) {
  const hits = new Map();
  return {
    take(key) {
      const t = now();
      const entry = hits.get(key);
      if (!entry || t - entry.start >= windowMs) {
        if (hits.size >= maxKeys) {
          for (const [k, v] of hits) if (t - v.start >= windowMs) hits.delete(k);
          if (hits.size >= maxKeys) return false; // sob ataque amplo, recusa em vez de crescer
        }
        hits.set(key, { start: t, count: 1 });
        return true;
      }
      entry.count += 1;
      return entry.count <= max;
    },
    retryAfter(key) {
      const entry = hits.get(key);
      return entry ? Math.max(1, Math.ceil((entry.start + windowMs - now()) / 1000)) : 1;
    },
    size: () => hits.size,
  };
}

function createAuth({ isOwner, now = Date.now, insecure = false, limits = {} } = {}) {
  if (typeof isOwner !== 'function') throw new TypeError('isOwner é obrigatório');
  const cfg = { ...DEFAULTS, ...(insecure ? INSECURE : {}), ...limits };
  const links = new Map();    // hash do token → { phone, expiresAt }
  const sessions = new Map(); // hash do cookie → sessão

  const prune = () => {
    const t = now();
    for (const [key, link] of links) if (link.expiresAt <= t) links.delete(key);
    for (const [key, session] of sessions) if (session.expiresAt <= t || t - session.lastSeen > cfg.idleMs) sessions.delete(key);
  };

  function issueLink(phone) {
    const owner = digits(phone);
    if (!owner || !isOwner(owner)) return null;
    prune();
    // Um link novo invalida os anteriores do mesmo dono: só o último pedido funciona.
    for (const [key, link] of links) if (link.phone === owner) links.delete(key);
    if (links.size >= cfg.maxPendingLinks) return null;
    const token = random(32);
    const expiresAt = now() + cfg.linkTtlMs;
    links.set(sha256(token), { phone: owner, expiresAt });
    return { token, expiresAt };
  }

  // Troca o token por uma sessão. Falhas não dizem o motivo (inexistente, usado ou expirado soam iguais).
  function exchange(token, { userAgent = '', ip = '' } = {}) {
    prune();
    if (typeof token !== 'string' || token.length < 40 || token.length > 64 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
    const key = sha256(token);
    const link = links.get(key);
    if (!link) return null;
    links.delete(key);                         // uso único, mesmo que algo abaixo falhe
    if (link.expiresAt <= now()) return null;
    if (!isOwner(link.phone)) return null;     // deixou de ser dono entre o pedido e o clique
    const mine = [...sessions.entries()].filter(([, s]) => s.phone === link.phone).sort((a, b) => a[1].createdAt - b[1].createdAt);
    while (mine.length >= cfg.maxSessionsPerOwner) sessions.delete(mine.shift()[0]);
    const id = random(32);
    const t = now();
    const session = {
      phone: link.phone, createdAt: t, lastSeen: t, expiresAt: t + cfg.absoluteMs,
      csrf: random(24), uaHash: sha256(userAgent), ip: String(ip || ''), publicId: random(6),
    };
    sessions.set(sha256(id), session);
    return { cookie: id, session: view(session), maxAgeSeconds: Math.floor(cfg.absoluteMs / 1000) };
  }

  const view = (s, current = false) => ({ id: s.publicId, owner: s.phone, createdAt: s.createdAt, lastSeen: s.lastSeen, expiresAt: s.expiresAt, ip: s.ip, current });

  // Valida o cookie a cada requisição: o dono é conferido de novo (remover o dono derruba a sessão na hora).
  function authenticate(cookie, { userAgent = '' } = {}) {
    if (typeof cookie !== 'string' || cookie.length < 40 || cookie.length > 64) return null;
    const key = sha256(cookie);
    const session = sessions.get(key);
    if (!session) return null;
    const t = now();
    if (session.expiresAt <= t || t - session.lastSeen > cfg.idleMs || !safeEqual(session.uaHash, sha256(userAgent)) || !isOwner(session.phone)) {
      sessions.delete(key);
      return null;
    }
    session.lastSeen = t;
    return { phone: session.phone, csrf: session.csrf, publicId: session.publicId, expiresAt: session.expiresAt, idleExpiresAt: t + cfg.idleMs, key };
  }

  const checkCsrf = (session, header) => Boolean(session && typeof header === 'string' && safeEqual(session.csrf, header));

  function list(phone) {
    prune();
    const owner = digits(phone);
    return [...sessions.values()].filter(s => s.phone === owner).sort((a, b) => b.lastSeen - a.lastSeen).map(s => view(s));
  }

  function revoke(phone, publicId) {
    const owner = digits(phone);
    for (const [key, s] of sessions) if (s.phone === owner && s.publicId === publicId) { sessions.delete(key); return true; }
    return false;
  }

  function revokeByKey(key) { return sessions.delete(key); }

  // Encerra tudo do dono (sessões e links pendentes). Sem phone: de todos os donos.
  function revokeAll(phone) {
    const owner = phone == null ? null : digits(phone);
    let count = 0;
    for (const [key, s] of sessions) if (!owner || s.phone === owner) { sessions.delete(key); count++; }
    for (const [key, l] of links) if (!owner || l.phone === owner) { links.delete(key); count++; }
    return count;
  }

  return {
    issueLink, exchange, authenticate, checkCsrf, list, revoke, revokeByKey, revokeAll,
    stats: () => { prune(); return { links: links.size, sessions: sessions.size }; },
    config: () => ({ ...cfg }),
  };
}

module.exports = { createAuth, createLimiter, sha256, DEFAULTS, INSECURE };
