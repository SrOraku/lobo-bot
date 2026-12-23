'use strict';
// Servidor HTTP do painel (node:http, sem dependência nova). Roda dentro do processo do bot,
// porque os gerenciadores oficiais (ativações, economia, ...) mantêm cache em memória.
// Tabela de rotas fixa: nenhum caminho de arquivo vem da URL.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createLimiter } = require('./auth');
const { maskIp, maskPhone } = require('./audit');
const { PanelError } = require('./errors');
// Sem licença ativa (src/licensing/paid-access.js) as ações do painel também ficam paradas; consultar continua.
const LOCKED = 'O bot está sem licença ativa. O dono precisa mandar !resgatar CHAVE no WhatsApp para liberar.';

const UI_DIR = path.join(__dirname, 'ui');
const MAX_BODY = 4096;
const ASSETS = {
  '/': { file: 'index.html.txt', type: 'text/html; charset=utf-8' },
  '/app.css': { file: 'app.css.txt', type: 'text/css; charset=utf-8' },
  '/app.js': { file: 'app.js.txt', type: 'text/javascript; charset=utf-8' },
  '/logo.svg': { file: 'logo.svg.txt', type: 'image/svg+xml' },
  '/favicon.svg': { file: 'logo.svg.txt', type: 'image/svg+xml' },
};
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const SECURITY_HEADERS = {
  'content-security-policy': CSP,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'x-robots-tag': 'noindex, nofollow',
};

function loadAssets(dir = UI_DIR) {
  const out = new Map();
  for (const [route, { file, type }] of Object.entries(ASSETS)) out.set(route, { body: fs.readFileSync(path.join(dir, file)), type });
  return out;
}

function parseCookies(header) {
  const jar = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) jar[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return jar;
}

function createPanelServer({ auth, audit, status, groups = null, automation = null, economy = null, alcateias = null, admin = null, actions = null, publicUrl = '', allowHttp = false, trustProxy = false, logger = null, now = Date.now, assets = null,
  licensed = () => require('../licensing/paid-access').liberado(),
  sessions = { api: 120, exchange: 10, unauthenticated: 60 } } = {}) {
  if (!auth || !audit || !status) throw new TypeError('auth, audit e status são obrigatórios');
  let ui = assets;
  let server = null;
  let boundPort = null;
  const sockets = new Set();
  const exchangeLimiter = createLimiter({ max: sessions.exchange, windowMs: 60_000, now });
  const exchangeGlobal = createLimiter({ max: sessions.exchange * 6, windowMs: 60_000, now, maxKeys: 1 });
  const apiLimiter = createLimiter({ max: sessions.api, windowMs: 60_000, now });
  const writeLimiter = createLimiter({ max: sessions.write ?? 30, windowMs: 60_000, now });
  const anonLimiter = createLimiter({ max: sessions.unauthenticated, windowMs: 60_000, now });
  const log = (level, code, message) => logger?.[level]?.({ component: 'panel', code }, message);

  const baseUrl = () => (publicUrl || (allowHttp && boundPort ? `http://127.0.0.1:${boundPort}` : '')).replace(/\/+$/, '');
  const secure = () => /^https:/i.test(baseUrl());
  const cookieName = () => (secure() ? '__Host-lobo_panel' : 'lobo_panel');
  const hostOf = (url) => { try { return new URL(url).host.toLowerCase(); } catch { return ''; } };
  const originOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };

  function clientIp(req) {
    if (trustProxy) {
      const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
      if (forwarded.length) return forwarded[forwarded.length - 1];
    }
    return req.socket.remoteAddress || '';
  }

  function send(res, status_, body, headers = {}) {
    if (res.headersSent) return;
    const payload = Buffer.isBuffer(body) ? body : Buffer.from(String(body));
    res.writeHead(status_, { ...SECURITY_HEADERS, 'content-length': payload.length, ...headers });
    res.end(payload);
  }
  const json = (res, code, value, headers = {}) => send(res, code, JSON.stringify(value), { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  const fail = (res, code, error, headers = {}, message) => json(res, code, message ? { error, message } : { error }, headers);

  const cookieHeader = (value, maxAge) => [
    `${cookieName()}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAge}`, ...(secure() ? ['Secure'] : []),
  ].join('; ');

  // Host e Origin precisam ser os do painel: barra DNS rebinding e requisições de outros sites.
  function hostAllowed(req) {
    const wanted = hostOf(baseUrl());
    if (!wanted) return false;
    const host = String(req.headers.host || '').toLowerCase();
    if (host === wanted) return true;
    return trustProxy && String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase() === wanted;
  }
  function originAllowed(req) {
    const origin = req.headers.origin;
    if (!origin) return false; // todo POST legítimo do navegador traz Origin
    if (origin !== originOf(baseUrl())) return false;
    const site = req.headers['sec-fetch-site'];
    return !site || site === 'same-origin';
  }

  function readJson(req) {
    return new Promise((resolve, reject) => {
      const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (type !== 'application/json') return reject(Object.assign(Error('type'), { status: 415 }));
      const declared = Number(req.headers['content-length']);
      if (Number.isFinite(declared) && declared > MAX_BODY) return reject(Object.assign(Error('size'), { status: 413 }));
      let size = 0; const chunks = [];
      let exceeded = false;
      req.on('data', chunk => {
        if (exceeded) return;                       // o resto do corpo é descartado, sem acumular
        size += chunk.length;
        if (size > MAX_BODY) { exceeded = true; chunks.length = 0; reject(Object.assign(Error('size'), { status: 413 })); return; }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try { const value = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); resolve(value && typeof value === 'object' && !Array.isArray(value) ? value : {}); }
        catch { reject(Object.assign(Error('json'), { status: 400 })); }
      });
      req.on('error', () => reject(Object.assign(Error('read'), { status: 400 })));
    });
  }

  const sessionView = (s) => ({ authenticated: true, owner: maskPhone(s.phone), csrf: s.csrf, expiresAt: s.expiresAt, idleExpiresAt: s.idleExpiresAt, insecure: !secure() });

  async function route(req, res) {
    const url = new URL(req.url, 'http://panel.invalid');
    const pathname = url.pathname;
    const method = req.method;
    const ip = clientIp(req);

    if (!hostAllowed(req)) return fail(res, 421, 'host');
    if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') return fail(res, 405, 'metodo', { allow: 'GET, HEAD, POST' });

    if ((method === 'GET' || method === 'HEAD') && ASSETS[pathname]) {
      const asset = ui.get(pathname);
      return send(res, 200, method === 'HEAD' ? '' : asset.body, { 'content-type': asset.type, 'cache-control': pathname === '/' ? 'no-store' : 'no-cache', ...(method === 'HEAD' ? { 'content-length': asset.body.length } : {}) });
    }
    if (!pathname.startsWith('/api/')) return fail(res, 404, 'nao_encontrado');

    // ---- API ----
    const cookie = parseCookies(req.headers.cookie)[cookieName()];
    const session = auth.authenticate(cookie, { userAgent: req.headers['user-agent'] });
    const unsafe = method === 'POST';
    const limiter = session ? apiLimiter : anonLimiter;
    if (!limiter.take(session ? session.key : ip)) return fail(res, 429, 'limite', { 'retry-after': String(limiter.retryAfter(session ? session.key : ip)) });
    if (unsafe && !originAllowed(req)) return fail(res, 403, 'origem');

    if (pathname === '/api/session' && method === 'GET') {
      if (!session) return json(res, 200, { authenticated: false, insecure: !secure() });
      return json(res, 200, sessionView(session));
    }

    if (pathname === '/api/auth/exchange' && method === 'POST') {
      if (!exchangeLimiter.take(ip) || !exchangeGlobal.take('all')) {
        audit.record('', 'panel.login_limited', { ip: maskIp(ip) });
        return fail(res, 429, 'limite', { 'retry-after': String(exchangeLimiter.retryAfter(ip)) });
      }
      const body = await readJson(req);
      const result = auth.exchange(body.token, { userAgent: req.headers['user-agent'], ip: maskIp(ip) });
      if (!result) {
        audit.record('', 'panel.login_failed', { ip: maskIp(ip) });
        return fail(res, 401, 'link_invalido');
      }
      audit.record(result.session.owner, 'panel.login', { ip: maskIp(ip) });
      return json(res, 200, { ok: true }, { 'set-cookie': cookieHeader(result.cookie, result.maxAgeSeconds) });
    }

    // Daqui em diante, só com sessão válida; ações que mudam algo exigem também o token CSRF.
    if (!session) return fail(res, 401, 'sem_sessao');
    if (unsafe && !auth.checkCsrf(session, req.headers['x-csrf-token'])) return fail(res, 403, 'csrf');

    if (pathname === '/api/auth/logout' && method === 'POST') {
      auth.revokeByKey(session.key);
      audit.record(session.phone, 'panel.logout', { ip: maskIp(ip) });
      return json(res, 200, { ok: true }, { 'set-cookie': cookieHeader('', 0) });
    }
    if (pathname === '/api/dashboard' && method === 'GET') return json(res, 200, await status.dashboard());
    if (pathname === '/api/audit' && method === 'GET') return json(res, 200, { entries: audit.recent(40) });

    // ---- grupos e ativações (mesmo gerenciador do WhatsApp; toda alteração tem preview + confirmação) ----
    if (pathname.startsWith('/api/groups')) {
      if (!groups) return fail(res, 404, 'nao_disponivel');
      const actor = { phone: session.phone, sessionId: session.publicId };
      try {
        if (pathname === '/api/groups' && method === 'GET') return json(res, 200, { groups: groups.list() });
        if (pathname === '/api/groups/detail' && method === 'GET') return json(res, 200, await groups.detail(url.searchParams.get('jid')));
        if (economy && method === 'GET' && pathname === '/api/groups/economy') return json(res, 200, economy.overview(url.searchParams.get('jid')));
        if (alcateias && method === 'GET' && pathname === '/api/groups/alcateia') return json(res, 200, await alcateias.overview(url.searchParams.get('jid')));
        if (automation && method === 'GET' && pathname === '/api/groups/responses') return json(res, 200, automation.responsesOverview(url.searchParams.get('jid')));
        if (automation && method === 'GET' && pathname === '/api/groups/warnings') return json(res, 200, automation.warningsOverview(url.searchParams.get('jid')));
        if (automation && method === 'GET' && pathname === '/api/groups/security') return json(res, 200, automation.securityOverview(url.searchParams.get('jid')));
        if (automation && method === 'GET' && pathname === '/api/groups/ecosystem') return json(res, 200, automation.ecosystemOverview(url.searchParams.get('jid')));
        if ((pathname === '/api/groups/preview' || pathname === '/api/groups/apply') && method === 'POST') {
          if (!licensed()) return fail(res, 423, 'licenca', {}, LOCKED);
          if (!writeLimiter.take(session.key)) return fail(res, 429, 'limite', { 'retry-after': String(writeLimiter.retryAfter(session.key)) });
          const body = await readJson(req);
          if (pathname === '/api/groups/preview') return json(res, 200, await groups.preview(body, actor));
          const done = await groups.apply(body, actor);
          audit.record(session.phone, 'panel.group_change', { group: done.jid, features: done.request.features.map(f => `${f.id}:${f.enabled ? 'on' : 'off'}`).join(','),
            bot: done.request.bot === undefined ? undefined : done.request.bot ? 'on' : 'off', options: Object.keys(done.request.options).length ? JSON.stringify(done.request.options) : undefined, ip: maskIp(ip) });
          return json(res, 200, { ok: true, changed: done.changed, unchanged: done.unchanged, group: done.jid });
        }
      } catch (error) {
        if (error instanceof PanelError) {
          if (pathname.endsWith('/apply') || error.status === 403 || error.status === 422) audit.record(session.phone, 'panel.group_change_refused', { code: error.code, ip: maskIp(ip) });
          return fail(res, error.status, error.code, {}, error.message);
        }
        throw error;
      }
    }
    if (pathname === '/api/economy' && method === 'GET') {
      if (!economy) return fail(res, 404, 'nao_disponivel');
      return json(res, 200, economy.summary());
    }
    if (pathname === '/api/alcateias' && method === 'GET') {
      if (!alcateias) return fail(res, 404, 'nao_disponivel');
      return json(res, 200, await alcateias.summary());
    }
    if (pathname === '/api/admin' && method === 'GET') {
      if (!admin) return fail(res, 404, 'nao_disponivel');
      return json(res, 200, await admin.overview({ phone: session.phone }));
    }
    if (pathname === '/api/admin/update' && method === 'GET') {
      if (!admin) return fail(res, 404, 'nao_disponivel');
      return json(res, 200, await admin.updateOverview());
    }
    // ---- ações com revisão e confirmação (respostas automáticas, avisos, economia, ...) ----
    if (pathname === '/api/actions/preview' || pathname === '/api/actions/apply') {
      if (!actions) return fail(res, 404, 'nao_disponivel');
      if (method !== 'POST') return fail(res, 405, 'metodo', { allow: 'POST' });
      const actor = { phone: session.phone, sessionId: session.publicId };
      if (!licensed()) return fail(res, 423, 'licenca', {}, LOCKED);
      try {
        if (!writeLimiter.take(session.key)) return fail(res, 429, 'limite', { 'retry-after': String(writeLimiter.retryAfter(session.key)) });
        const body = await readJson(req);
        if (pathname === '/api/actions/preview') return json(res, 200, await actions.preview(body, actor));
        const done = await actions.apply(body, actor);
        audit.record(session.phone, 'panel.action', { ...done.audit, ip: maskIp(ip) });
        return json(res, 200, { ok: true, domain: done.domain, result: done.result });
      } catch (error) {
        if (error instanceof PanelError) {
          if (pathname.endsWith('/apply') || error.status === 403 || error.status === 422) audit.record(session.phone, 'panel.action_refused', { code: error.code, ip: maskIp(ip) });
          return fail(res, error.status, error.code, {}, error.message);
        }
        throw error;
      }
    }
    if (pathname === '/api/sessions' && method === 'GET') {
      return json(res, 200, { sessions: auth.list(session.phone).map(s => ({ id: s.id, createdAt: s.createdAt, lastSeen: s.lastSeen, expiresAt: s.expiresAt, ip: s.ip, current: s.id === session.publicId })) });
    }
    if (pathname === '/api/sessions/revoke' && method === 'POST') {
      const body = await readJson(req);
      const id = typeof body.id === 'string' && /^[A-Za-z0-9_-]{4,16}$/.test(body.id) ? body.id : null;
      if (!id || !auth.revoke(session.phone, id)) return fail(res, 404, 'sessao');
      audit.record(session.phone, 'panel.revoke', { ip: maskIp(ip) });
      return json(res, 200, { ok: true, current: id === session.publicId }, id === session.publicId ? { 'set-cookie': cookieHeader('', 0) } : {});
    }
    return fail(res, 404, 'nao_encontrado');
  }

  function handler(req, res) {
    route(req, res).catch(error => {
      const code = error?.status;
      if (code === 400 || code === 413 || code === 415) return fail(res, code, code === 413 ? 'grande_demais' : code === 415 ? 'tipo' : 'requisicao', { connection: 'close' });
      log('error', error?.code || 'PANEL_REQUEST_FAILED', 'Falha ao atender uma requisição do painel.'); // sem pilha, sem URL, sem cabeçalhos
      fail(res, 500, 'erro_interno');
    });
  }

  async function start({ port, host = '0.0.0.0' }) {
    if (server) return address();
    ui = ui || loadAssets();
    server = http.createServer({ maxHeaderSize: 8192 }, handler);
    server.requestTimeout = 15_000;
    server.headersTimeout = 10_000;
    server.keepAliveTimeout = 5_000;
    server.maxRequestsPerSocket = 200;
    server.maxConnections = 100;
    server.on('connection', socket => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
    server.on('clientError', (_error, socket) => { try { socket.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n'); } catch { /* conexão já encerrada */ } });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen({ port, host }, () => { server.off('error', reject); resolve(); });
    });
    boundPort = server.address().port;
    server.on('error', error => log('error', error.code || 'PANEL_SERVER_ERROR', 'Erro no servidor do painel.'));
    return address();
  }

  const address = () => (server ? { port: boundPort, url: baseUrl() } : null);

  async function stop() {
    if (!server) return;
    const closing = server; server = null; boundPort = null;
    await new Promise(resolve => { closing.close(() => resolve()); for (const socket of sockets) socket.destroy(); });
    sockets.clear();
  }

  return { start, stop, address, running: () => server !== null, baseUrl, secure, handler, connections: () => sockets.size };
}

module.exports = { createPanelServer, loadAssets, parseCookies, SECURITY_HEADERS, CSP, MAX_BODY, ASSETS };
