'use strict';
// Painel web (Fase 1): autenticação, sessões, servidor HTTP real em porta aleatória, auditoria, dashboard e ligação ao bot.
// Usa banco em memória com o esquema REAL das migrações — nunca toca em dados de produção.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createAuth, createLimiter, sha256 } = require('../src/web/auth');
const { createAudit, maskIp, maskPhone } = require('../src/web/audit');
const { createStatus, createSampler, licenseView, UNAVAILABLE } = require('../src/web/status');
const { createPanelServer, SECURITY_HEADERS, MAX_BODY } = require('../src/web/server');
const web = require('../src/web');

const OWNER = '5543999999999';
const OTHER_OWNER = '5511988887777';
const UA = 'teste-navegador/1.0';

function freshDb() {
  const db = new Database(':memory:');
  const log = console.log; console.log = () => {};
  try { runMigrations(db); } finally { console.log = log; }
  return db;
}
const quietLogger = () => { const calls = []; const f = level => (meta, message) => calls.push({ level, meta, message }); return { calls, info: f('info'), warn: f('warn'), error: f('error') }; };

function request(port, { method = 'GET', url = '/', headers = {}, body, host } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ agent: false, host: '127.0.0.1', port, method, path: url, headers: { host: host || `127.0.0.1:${port}`, 'user-agent': UA, ...headers } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }); });
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

async function panel(t, { owners = new Set([OWNER]), publicUrl = '', allowHttp = true, trustProxy = false, limits, sessions, statusOptions = {} } = {}) {
  const clock = { t: Date.now() };
  const now = () => clock.t;
  const db = freshDb();
  const logger = quietLogger();
  const auth = createAuth({ isOwner: p => owners.has(p), now, insecure: allowHttp && !publicUrl.startsWith('https:'), limits });
  const audit = createAudit({ db, logger, now });
  const sampler = createSampler({ now });
  const status = createStatus({ db, sampler, now, logger, pkg: { version: '1.0.0' }, botName: () => 'Lobo de Teste',
    getConnection: () => ({ state: 'conectado', since: clock.t - 60_000, reconnects: 0 }), readLicense: () => ({ configured: false }), ...statusOptions });
  const server = createPanelServer({ auth, audit, status, publicUrl, allowHttp, trustProxy, logger, now, sessions });
  const address = await server.start({ port: 0, host: '127.0.0.1' });
  t.after(() => server.stop());
  const app = { clock, db, auth, audit, status, server, owners, logger, port: address.port, address };
  app.get = (url, opts = {}) => request(app.port, { url, ...opts });
  app.post = (url, payload, opts = {}) => request(app.port, { method: 'POST', url, body: typeof payload === 'string' ? payload : JSON.stringify(payload ?? {}),
    headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${app.port}`, ...(opts.headers || {}) }, ...(opts.host ? { host: opts.host } : {}) });
  // Fluxo completo: dono pede o link, troca o token e recebe o cookie de sessão.
  app.login = async (phone = OWNER) => {
    const link = auth.issueLink(phone);
    const res = await app.post('/api/auth/exchange', { token: link.token });
    assert.equal(res.status, 200, res.text);
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    const session = (await app.get('/api/session', { headers: { cookie } })).json();
    return { cookie, csrf: session.csrf, token: link.token, setCookie: res.headers['set-cookie'][0] };
  };
  return app;
}
const tables = db => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
const snapshot = db => Object.fromEntries(tables(db).map(name => [name, db.prepare(`SELECT COUNT(*) n FROM "${name}"`).get().n]));

// ───────────────────────────── autenticação ─────────────────────────────

test('link de acesso: só dono recebe, vale uma vez e o novo pedido invalida o anterior', () => {
  let now = 1_000_000;
  const auth = createAuth({ isOwner: p => p === OWNER, now: () => now });
  assert.equal(auth.issueLink(OTHER_OWNER), null, 'quem não é dono não ganha link');
  assert.equal(auth.issueLink(''), null);
  const first = auth.issueLink(OWNER);
  const second = auth.issueLink(OWNER);
  assert.match(first.token, /^[A-Za-z0-9_-]{43}$/, '32 bytes aleatórios em base64url');
  assert.notEqual(first.token, second.token);
  assert.equal(auth.exchange(first.token), null, 'o link anterior deixou de valer');
  const entered = auth.exchange(second.token, { userAgent: UA });
  assert.ok(entered && entered.cookie.length >= 40);
  assert.equal(auth.exchange(second.token, { userAgent: UA }), null, 'uso único');
  assert.equal(auth.stats().links, 0);
});

test('link expira em 5 minutos; o motivo da falha não aparece (inexistente, usado e expirado soam iguais)', () => {
  let now = 5_000_000;
  const auth = createAuth({ isOwner: () => true, now: () => now });
  const { token, expiresAt } = auth.issueLink(OWNER);
  assert.equal(expiresAt - now, 5 * 60_000);
  now += 5 * 60_000 + 1;
  assert.equal(auth.exchange(token), null);
  assert.equal(auth.exchange('a'.repeat(43)), null);
  for (const bad of [undefined, null, 42, '', 'curto', 'x'.repeat(200), 'a b'.padEnd(43, 'c'), '../../etc/passwd'.padEnd(43, 'x'), {}, []]) assert.equal(auth.exchange(bad), null);
});

test('link deixa de valer se o dono foi removido entre o pedido e o clique', () => {
  const owners = new Set([OWNER]);
  const auth = createAuth({ isOwner: p => owners.has(p) });
  const { token } = auth.issueLink(OWNER);
  owners.delete(OWNER);
  assert.equal(auth.exchange(token), null);
});

test('sessão: expira por inatividade (30 min, deslizante) e no máximo em 8 h', () => {
  let now = 10_000_000;
  const auth = createAuth({ isOwner: () => true, now: () => now });
  const { cookie } = auth.exchange(auth.issueLink(OWNER).token, { userAgent: UA });
  now += 29 * 60_000; assert.ok(auth.authenticate(cookie, { userAgent: UA }), 'dentro da janela');
  now += 29 * 60_000; assert.ok(auth.authenticate(cookie, { userAgent: UA }), 'o uso renova a inatividade');
  now += 31 * 60_000; assert.equal(auth.authenticate(cookie, { userAgent: UA }), null, 'ficou parada por mais de 30 min');
  const again = auth.exchange(auth.issueLink(OWNER).token, { userAgent: UA }).cookie;
  for (let i = 0; i < 20; i++) { now += 29 * 60_000; if (!auth.authenticate(again, { userAgent: UA })) break; }
  assert.equal(auth.authenticate(again, { userAgent: UA }), null, 'mesmo ativa, nenhuma sessão passa de 8 horas');
});

test('sessão: removeu o dono, trocou o navegador ou cookie adulterado → cai na hora', () => {
  const owners = new Set([OWNER]);
  const auth = createAuth({ isOwner: p => owners.has(p) });
  const mk = () => auth.exchange(auth.issueLink(OWNER).token, { userAgent: UA }).cookie;
  const a = mk();
  assert.equal(auth.authenticate(a, { userAgent: 'outro-navegador' }), null, 'cookie roubado em outro navegador não serve');
  assert.equal(auth.authenticate(a, { userAgent: UA }), null, '…e a sessão foi destruída por precaução');
  const b = mk();
  assert.equal(auth.authenticate(b.slice(0, -1) + (b.endsWith('A') ? 'B' : 'A'), { userAgent: UA }), null, 'cookie adulterado');
  assert.ok(auth.authenticate(b, { userAgent: UA }));
  owners.delete(OWNER);
  assert.equal(auth.authenticate(b, { userAgent: UA }), null, 'dono removido: acesso encerrado imediatamente');
  assert.equal(auth.list(OWNER).length, 0);
});

test('revogação: por id (só do próprio dono), tudo de um dono e limite de 5 sessões por dono', () => {
  const auth = createAuth({ isOwner: () => true });
  const open = phone => auth.exchange(auth.issueLink(phone).token, { userAgent: UA });
  const mine = open(OWNER); const theirs = open(OTHER_OWNER);
  const id = auth.list(OWNER)[0].id;
  assert.equal(auth.revoke(OTHER_OWNER, id), false, 'outro dono não encerra a sessão alheia');
  assert.ok(auth.authenticate(mine.cookie, { userAgent: UA }));
  assert.equal(auth.revoke(OWNER, id), true);
  assert.equal(auth.authenticate(mine.cookie, { userAgent: UA }), null);
  assert.ok(auth.authenticate(theirs.cookie, { userAgent: UA }), 'sessão do outro dono intacta');
  const cookies = Array.from({ length: 6 }, () => open(OWNER).cookie);
  assert.equal(auth.list(OWNER).length, 5);
  assert.equal(auth.authenticate(cookies[0], { userAgent: UA }), null, 'a mais antiga cedeu lugar');
  const pending = auth.issueLink(OWNER);
  assert.ok(auth.revokeAll(OWNER) >= 6, 'sessões + link pendente');
  assert.equal(auth.exchange(pending.token), null);
  assert.ok(auth.authenticate(theirs.cookie, { userAgent: UA }), 'revokeAll(dono) não derruba os outros donos');
  auth.revokeAll();
  assert.equal(auth.authenticate(theirs.cookie, { userAgent: UA }), null);
});

test('instalações isoladas: token e cookie de uma instância não valem em outra', () => {
  const a = createAuth({ isOwner: () => true });
  const b = createAuth({ isOwner: () => true });
  const link = a.issueLink(OWNER);
  assert.equal(b.exchange(link.token), null);
  const session = a.exchange(link.token, { userAgent: UA });
  assert.equal(b.authenticate(session.cookie, { userAgent: UA }), null);
});

test('modo sem HTTPS usa prazos bem menores; CSRF compara em tempo constante e exige o valor certo', () => {
  const auth = createAuth({ isOwner: () => true, insecure: true });
  assert.deepEqual([auth.config().linkTtlMs, auth.config().idleMs, auth.config().absoluteMs], [2 * 60_000, 10 * 60_000, 30 * 60_000]);
  const s = auth.authenticate(auth.exchange(auth.issueLink(OWNER).token, { userAgent: UA }).cookie, { userAgent: UA });
  assert.equal(auth.checkCsrf(s, s.csrf), true);
  for (const bad of [undefined, '', 'x', s.csrf + 'x', s.csrf.slice(1)]) assert.equal(auth.checkCsrf(s, bad), false);
  assert.equal(auth.checkCsrf(null, s.csrf), false);
});

test('limitador: janela fixa e memória limitada mesmo com milhares de chaves', () => {
  let now = 0;
  const limiter = createLimiter({ max: 3, windowMs: 1000, now: () => now, maxKeys: 50 });
  assert.deepEqual([1, 2, 3, 4].map(() => limiter.take('ip')), [true, true, true, false]);
  assert.ok(limiter.retryAfter('ip') >= 1);
  now += 1001; assert.equal(limiter.take('ip'), true, 'janela nova');
  for (let i = 0; i < 5000; i++) limiter.take('k' + i);
  assert.ok(limiter.size() <= 50, 'nunca passa do teto de chaves');
});

// ───────────────────────────── auditoria ─────────────────────────────

test('auditoria: grava só ações panel.*, mascara IP e número, descarta segredos e limita falhas anônimas', () => {
  const db = freshDb();
  let now = 0;
  const audit = createAudit({ db, now: () => now, failureBudget: { max: 3, windowMs: 1000 } });
  assert.equal(audit.record(OWNER, 'panel.login', { ip: maskIp('203.0.113.77'), token: 'SEGREDO', cookie: 'SEGREDO', senha: 'SEGREDO', apiKey: 'SEGREDO' }), true);
  assert.equal(audit.record(OWNER, 'economia.addwok', {}), false, 'o painel não grava ações de outros módulos');
  for (let i = 0; i < 6; i++) audit.record('', 'panel.login_failed', { ip: '203.0.113.x' });
  assert.equal(db.prepare("SELECT COUNT(*) n FROM security_audit WHERE actor='anonimo'").get().n, 3, 'teto de falhas anônimas por janela');
  now += 1001; audit.record('', 'panel.login_failed', {});
  assert.equal(db.prepare("SELECT COUNT(*) n FROM security_audit WHERE actor='anonimo'").get().n, 4);
  const dump = JSON.stringify(db.prepare('SELECT * FROM security_audit').all());
  assert.ok(!dump.includes('SEGREDO') && !dump.includes('203.0.113.77'));
  const shown = audit.recent(10);
  assert.equal(shown.find(r => r.action === 'panel.login').owner, '5543••••99', 'o número completo nunca volta do banco para a tela');
  assert.equal(shown.find(r => r.action === 'panel.login_failed').owner, 'anônimo');
  assert.equal(maskIp('203.0.113.77'), '203.0.113.x');
  assert.equal(maskIp('::ffff:10.1.2.3'), '10.1.2.x');
  assert.equal(maskIp('2001:db8:1:2::1'), '2001:db8:1:x');
  assert.equal(maskPhone('5543999999999'), '5543••••99');
  const failing = createAudit({ db: { prepare() { throw Object.assign(Error('x'), { code: 'SQLITE_BUSY' }); } }, logger: quietLogger() });
  assert.equal(failing.record(OWNER, 'panel.login', {}), false, 'falha de banco nunca derruba a requisição');
  assert.deepEqual(failing.recent(), []);
});

// ───────────────────────────── servidor HTTP ─────────────────────────────

test('página e arquivos: cabeçalhos de segurança, tabela de rotas fixa e nenhum arquivo fora dela', async t => {
  const app = await panel(t);
  const index = await app.get('/');
  assert.equal(index.status, 200);
  assert.match(index.headers['content-type'], /text\/html/);
  assert.equal(index.headers['cache-control'], 'no-store');
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(index.headers[name], value, name);
  assert.match(index.headers['content-security-policy'], /default-src 'none'/);
  assert.doesNotMatch(index.headers['content-security-policy'], /unsafe-inline|unsafe-eval/);
  assert.match(index.text, /<script src="\/app\.js" defer>/);
  assert.doesNotMatch(index.text.replace(/<script src="\/app\.js" defer><\/script>/, ''), /<script|onclick=|style=/i, 'sem script nem estilo embutido (a CSP bloquearia)');
  const types = { '/app.js': /javascript/, '/app.css': /text\/css/, '/logo.svg': /image\/svg\+xml/, '/favicon.svg': /image\/svg\+xml/ };
  for (const [route, type] of Object.entries(types)) { const r = await app.get(route); assert.equal(r.status, 200, route); assert.match(r.headers['content-type'], type); assert.equal(r.headers['x-content-type-options'], 'nosniff'); }
  assert.equal((await request(app.port, { method: 'HEAD', url: '/app.css' })).text, '');
  for (const hostile of ['/package.json', '/../package.json', '/%2e%2e/package.json', '/app.js/../../.env', '/src/web/server.js', '/index.html.txt', '/.env', '/data/lobo.db', '//etc/passwd', '/api', '/api/'])
    assert.ok([404, 401].includes((await app.get(hostile)).status), hostile);
  const leaked = (await app.get('/%2e%2e/package.json')).text; assert.doesNotMatch(leaked, /dependencies/);
});

test('o navegador nunca recebe o HTML/JS com segredos: a interface é estática e não contém token, chave nem dado do banco', () => {
  for (const file of ['index.html.txt', 'app.js.txt', 'app.css.txt', 'logo.svg.txt']) {
    const text = fs.readFileSync(path.join(__dirname, '../src/web/ui', file), 'utf8');
    assert.doesNotMatch(text, /LOBO_LICENSE_KEY|x-lobo-key|BOT_OWNER|process\.env|innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/i, file);
  }
});

test('métodos e hosts: só GET/HEAD/POST; Host diferente do painel é recusado (421)', async t => {
  const app = await panel(t);
  for (const method of ['PUT', 'DELETE', 'PATCH', 'OPTIONS', 'TRACE']) assert.equal((await request(app.port, { method, url: '/api/session' })).status, 405, method);
  assert.equal((await app.get('/api/session', { host: 'atacante.example' })).status, 421);
  assert.equal((await app.get('/', { host: 'atacante.example' })).status, 421);
  assert.equal((await app.get('/api/session', { host: `localhost:${app.port}` })).status, 421, 'só o endereço configurado vale');
});

test('sem sessão: todas as rotas de dados respondem 401 e nada vaza', async t => {
  const app = await panel(t);
  for (const url of ['/api/dashboard', '/api/audit', '/api/sessions']) { const r = await app.get(url); assert.equal(r.status, 401, url); assert.deepEqual(r.json(), { error: 'sem_sessao' }); }
  assert.deepEqual((await app.get('/api/session')).json(), { authenticated: false, insecure: true });
  assert.equal((await app.post('/api/auth/logout', {})).status, 401);
  assert.equal((await app.get('/api/desconhecida', { headers: { cookie: 'lobo_panel=' + 'a'.repeat(43) } })).status, 401);
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: 'lobo_panel=' + 'a'.repeat(43) } })).status, 401, 'cookie inventado');
});

test('login: troca o link pelo cookie (HttpOnly, SameSite=Strict, Max-Age) e o mesmo link não funciona de novo', async t => {
  const app = await panel(t);
  const s = await app.login();
  assert.match(s.setCookie, /^lobo_panel=[A-Za-z0-9_-]{43};/);
  assert.match(s.setCookie, /HttpOnly/); assert.match(s.setCookie, /SameSite=Strict/); assert.match(s.setCookie, /Path=\//);
  assert.match(s.setCookie, /Max-Age=1800/, 'modo teste: 30 min');
  assert.doesNotMatch(s.setCookie, /Secure/, 'sem HTTPS não há como marcar Secure');
  assert.equal((await app.post('/api/auth/exchange', { token: s.token })).status, 401, 'uso único');
  const session = (await app.get('/api/session', { headers: { cookie: s.cookie } })).json();
  assert.equal(session.authenticated, true); assert.equal(session.owner, maskPhone(OWNER)); assert.equal(session.insecure, true);
  assert.doesNotMatch(JSON.stringify(session), new RegExp(OWNER), 'o número completo não vai ao navegador');
});

test('com HTTPS configurado: cookie __Host-, Secure e prazos normais (8 h)', async t => {
  const app = await panel(t, { publicUrl: 'https://painel.exemplo.com', allowHttp: false });
  const link = app.auth.issueLink(OWNER);
  const res = await app.post('/api/auth/exchange', { token: link.token }, { host: 'painel.exemplo.com', headers: { origin: 'https://painel.exemplo.com' } });
  assert.equal(res.status, 200, res.text);
  const cookie = res.headers['set-cookie'][0];
  assert.match(cookie, /^__Host-lobo_panel=/); assert.match(cookie, /Secure/); assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/); assert.match(cookie, /Max-Age=28800/);
  assert.equal(app.server.secure(), true);
  const wrongOrigin = await app.post('/api/auth/exchange', { token: 'x'.repeat(43) }, { host: 'painel.exemplo.com', headers: { origin: 'http://painel.exemplo.com' } });
  assert.equal(wrongOrigin.status, 403, 'http:// não é a origem do painel https://');
  assert.equal((await app.get('/api/session', { host: `127.0.0.1:${app.port}` })).status, 421, 'por IP direto não aceita quando há domínio configurado');
});

test('proxy reverso confiável: o IP real vem do cabeçalho do proxy; sem confiança ele é ignorado', async t => {
  const trusted = await panel(t, { trustProxy: true, sessions: { api: 100, exchange: 2, unauthenticated: 100 } });
  const post = (ip) => trusted.post('/api/auth/exchange', { token: 'a'.repeat(43) }, { headers: { 'x-forwarded-for': `10.9.9.9, ${ip}` } });
  assert.equal((await post('198.51.100.1')).status, 401); assert.equal((await post('198.51.100.1')).status, 401);
  assert.equal((await post('198.51.100.1')).status, 429, 'mesmo IP real estourou o limite');
  assert.equal((await post('198.51.100.2')).status, 401, 'outro IP real tem a própria cota');
  const untrusted = await panel(t, { trustProxy: false, sessions: { api: 100, exchange: 2, unauthenticated: 100 } });
  const spoof = ip => untrusted.post('/api/auth/exchange', { token: 'a'.repeat(43) }, { headers: { 'x-forwarded-for': ip } });
  await spoof('1.1.1.1'); await spoof('2.2.2.2');
  assert.equal((await spoof('3.3.3.3')).status, 429, 'cabeçalho forjado não escapa do limite');
});

test('POST: Origin obrigatório e igual ao do painel, Sec-Fetch-Site, tipo JSON, tamanho e JSON válido', async t => {
  const app = await panel(t);
  const link = app.auth.issueLink(OWNER);
  const raw = (extra, body = JSON.stringify({ token: link.token })) => request(app.port, { method: 'POST', url: '/api/auth/exchange', body, headers: { 'content-type': 'application/json', ...extra } });
  assert.equal((await raw({})).status, 403, 'sem Origin');
  assert.equal((await raw({ origin: 'https://site-malicioso.example' })).status, 403, 'Origin de outro site');
  assert.equal((await raw({ origin: 'null' })).status, 403);
  assert.equal((await raw({ origin: `http://127.0.0.1:${app.port}`, 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await raw({ origin: `http://127.0.0.1:${app.port}`, 'content-type': 'text/plain' })).status, 415);
  assert.equal((await raw({ origin: `http://127.0.0.1:${app.port}` }, '{nao e json')).status, 400);
  assert.equal((await raw({ origin: `http://127.0.0.1:${app.port}` }, 'x'.repeat(MAX_BODY + 10))).status, 413);
  assert.equal(app.auth.stats().links, 1, 'nenhuma dessas tentativas gastou o link');
  assert.equal((await raw({ origin: `http://127.0.0.1:${app.port}`, 'sec-fetch-site': 'same-origin' })).status, 200);
});

test('CSRF: ações com sessão exigem o token da sessão; logout encerra e limpa o cookie', async t => {
  const app = await panel(t);
  const a = await app.login();
  const other = await app.login();
  const noToken = await app.post('/api/auth/logout', {}, { headers: { cookie: a.cookie } });
  assert.equal(noToken.status, 403); assert.deepEqual(noToken.json(), { error: 'csrf' });
  assert.equal((await app.post('/api/auth/logout', {}, { headers: { cookie: a.cookie, 'x-csrf-token': 'errado' } })).status, 403);
  assert.equal((await app.post('/api/auth/logout', {}, { headers: { cookie: a.cookie, 'x-csrf-token': other.csrf } })).status, 403, 'token CSRF de outra sessão não serve');
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: a.cookie } })).status, 200, 'sessão continua viva após as recusas');
  const out = await app.post('/api/auth/logout', {}, { headers: { cookie: a.cookie, 'x-csrf-token': a.csrf } });
  assert.equal(out.status, 200); assert.match(out.headers['set-cookie'][0], /Max-Age=0/);
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: a.cookie } })).status, 401, 'cookie antigo não funciona mais');
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: other.cookie } })).status, 200);
});

test('sessões pela API: lista só as do próprio dono, revoga por id e a revogada cai imediatamente', async t => {
  const app = await panel(t, { owners: new Set([OWNER, OTHER_OWNER]) });
  const a = await app.login(); const b = await app.login(); const stranger = await app.login(OTHER_OWNER);
  const list = (await app.get('/api/sessions', { headers: { cookie: a.cookie } })).json().sessions;
  assert.equal(list.length, 2); assert.equal(list.filter(s => s.current).length, 1);
  assert.ok(list.every(s => !('owner' in s) && !('phone' in s) && !('csrf' in s) && !('cookie' in s)));
  const victim = list.find(s => !s.current);
  const strangerView = (await app.get('/api/sessions', { headers: { cookie: stranger.cookie } })).json().sessions;
  assert.equal(strangerView.length, 1, 'outro dono não vê as sessões deste');
  assert.equal((await app.post('/api/sessions/revoke', { id: victim.id }, { headers: { cookie: stranger.cookie, 'x-csrf-token': stranger.csrf } })).status, 404, 'não revoga sessão alheia');
  assert.equal((await app.post('/api/sessions/revoke', { id: '../..' }, { headers: { cookie: a.cookie, 'x-csrf-token': a.csrf } })).status, 404);
  assert.equal((await app.post('/api/sessions/revoke', { id: victim.id }, { headers: { cookie: a.cookie, 'x-csrf-token': a.csrf } })).status, 200);
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: b.cookie } })).status, 401, 'a outra sessão foi encerrada na hora');
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: stranger.cookie } })).status, 200);
  const self = (await app.get('/api/sessions', { headers: { cookie: a.cookie } })).json().sessions[0];
  const quit = await app.post('/api/sessions/revoke', { id: self.id }, { headers: { cookie: a.cookie, 'x-csrf-token': a.csrf } });
  assert.equal(quit.json().current, true); assert.match(quit.headers['set-cookie'][0], /Max-Age=0/);
});

test('dono removido enquanto o painel está aberto: a próxima requisição já é negada', async t => {
  const app = await panel(t);
  const s = await app.login();
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: s.cookie } })).status, 200);
  app.owners.delete(OWNER);
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: s.cookie } })).status, 401);
  assert.equal(app.auth.issueLink(OWNER), null);
});

test('navegador diferente com o mesmo cookie é recusado', async t => {
  const app = await panel(t);
  const s = await app.login();
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: s.cookie, 'user-agent': 'ladrao/9' } })).status, 401);
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: s.cookie } })).status, 401, 'e a sessão original também foi derrubada');
});

test('limite de tentativas: 10 trocas de link por minuto por IP; excesso é 429 com Retry-After e não altera nada', async t => {
  const app = await panel(t);
  const statuses = [];
  for (let i = 0; i < 12; i++) statuses.push((await app.post('/api/auth/exchange', { token: 'a'.repeat(43) })).status);
  assert.deepEqual(statuses, [...Array(10).fill(401), 429, 429]);
  const limited = await app.post('/api/auth/exchange', { token: 'a'.repeat(43) });
  assert.ok(Number(limited.headers['retry-after']) >= 1);
  const link = app.auth.issueLink(OWNER);
  assert.equal((await app.post('/api/auth/exchange', { token: link.token })).status, 429, 'bloqueado até a janela passar, mesmo com link válido');
  app.clock.t += 61_000;
  assert.equal((await app.post('/api/auth/exchange', { token: link.token })).status, 200, 'passada a janela, o link (ainda dentro do prazo) funciona');
});

test('limite por sessão: excesso de requisições é 429', async t => {
  const app = await panel(t, { sessions: { api: 5, exchange: 10, unauthenticated: 60 } });
  const s = await app.login();
  const codes = []; for (let i = 0; i < 8; i++) codes.push((await app.get('/api/audit', { headers: { cookie: s.cookie } })).status);
  assert.deepEqual(codes.slice(0, 4), [200, 200, 200, 200]);
  assert.ok(codes.includes(429));
});

test('dashboard: dados reais do banco, sem segredos e com a lista honesta do que ainda não existe', async t => {
  process.env.LOBO_LICENSE_KEY_TESTE = 'CHAVE-SECRETA-NAO-VAZAR';
  t.after(() => { delete process.env.LOBO_LICENSE_KEY_TESTE; });
  const app = await panel(t, { statusOptions: { readLicense: () => ({ configured: true, lastAuthorizedAt: Date.now() - 60_000 }), updater: { status: async () => ({ baileys: '7.0.0-rc14', installedSha: 'a'.repeat(40), runningSha: 'b'.repeat(40), commitPending: true }) } } });
  app.db.prepare("INSERT INTO groups(jid,name) VALUES ('1@g.us','Um'),('2@g.us','Dois')").run();
  app.db.prepare("INSERT INTO users(jid) VALUES ('5511900000001@s.whatsapp.net')").run();
  app.db.prepare("INSERT INTO activity_log(jid,group_id,message_count) VALUES ('5511900000001@s.whatsapp.net','1@g.us',3)").run();
  app.db.prepare("INSERT INTO activation_audit(group_jid,feature,previous_state,new_state,actor) VALUES ('1@g.us','antilink','desligado','ligado',?)").run(OWNER);
  const s = await app.login();
  const res = await app.get('/api/dashboard', { headers: { cookie: s.cookie } });
  assert.equal(res.status, 200); assert.equal(res.headers['cache-control'], 'no-store');
  const d = res.json();
  assert.equal(d.bot.name, 'Lobo de Teste'); assert.equal(d.bot.version, '1.0.0'); assert.equal(d.bot.commitPending, true);
  assert.deepEqual([d.totals.groups, d.totals.users, d.totals.active24h], [2, 1, 1]);
  assert.equal(d.connection.state, 'conectado');
  assert.equal(d.license.status, 'ativa'); assert.equal(d.license.configured, true);
  assert.equal(d.activity.activations.length, 1); assert.equal(d.activity.activations[0].group, 'Um'); assert.equal(d.activity.activations[0].by, maskPhone(OWNER));
  assert.ok(d.resources.rss > 0 && d.resources.limit > 0 && Array.isArray(d.resources.series));
  assert.deepEqual(d.unavailable.map(u => u.id), UNAVAILABLE.map(u => u.id));
  assert.ok(d.unavailable.length >= 1, 'funções inexistentes aparecem como indisponíveis, nunca como prontas');
  assert.ok(!d.unavailable.some(u => ['grupos', 'ativacoes', 'economia', 'alcateias', 'administracao'].includes(u.id)), 'grupos, ativações, economia, alcateias e administração já existem (Fases 2 a 6) e saem da lista de indisponíveis');
  assert.doesNotMatch(res.text, new RegExp(`${OWNER}|CHAVE-SECRETA|x-lobo-key|LOBO_LICENSE_KEY`), 'sem número completo, chave nem cabeçalho de licença');
});

test('integridade do banco: o painel só insere em security_audit; nenhuma outra tabela muda', async t => {
  const app = await panel(t);
  app.db.prepare("INSERT INTO groups(jid,name) VALUES ('1@g.us','Um')").run();
  app.db.prepare("INSERT INTO users(jid) VALUES ('5511900000001@s.whatsapp.net')").run();
  const before = snapshot(app.db);
  const s = await app.login();
  for (const url of ['/api/dashboard', '/api/audit', '/api/sessions', '/api/session']) await app.get(url, { headers: { cookie: s.cookie } });
  await app.post('/api/auth/logout', {}, { headers: { cookie: s.cookie, 'x-csrf-token': s.csrf } });
  const after = snapshot(app.db);
  for (const name of Object.keys(before)) if (name !== 'security_audit') assert.equal(after[name], before[name], `tabela ${name} não pode mudar`);
  assert.ok(after.security_audit > before.security_audit);
  const actions = app.db.prepare('SELECT action FROM security_audit ORDER BY id').all().map(r => r.action);
  assert.deepEqual(actions, ['panel.login', 'panel.logout']);
});

test('auditoria HTTP: login, falha, revogação e logout ficam registrados sem token, cookie ou IP completo', async t => {
  const app = await panel(t);
  await app.post('/api/auth/exchange', { token: 'z'.repeat(43) });
  const s = await app.login();
  const list = (await app.get('/api/sessions', { headers: { cookie: s.cookie } })).json().sessions;
  await app.post('/api/sessions/revoke', { id: list[0].id }, { headers: { cookie: s.cookie, 'x-csrf-token': s.csrf } });
  const rows = app.db.prepare('SELECT actor,action,details FROM security_audit ORDER BY id').all();
  assert.deepEqual(rows.map(r => r.action), ['panel.login_failed', 'panel.login', 'panel.revoke']);
  assert.equal(rows[0].actor, 'anonimo'); assert.equal(rows[1].actor, OWNER);
  const dump = JSON.stringify(rows);
  assert.ok(!dump.includes(s.token) && !dump.includes(s.cookie.split('=')[1]) && !dump.includes(s.csrf), 'nenhum segredo na auditoria');
  assert.match(rows[1].details, /127\.0\.0\.x/); assert.ok(!rows[1].details.includes('127.0.0.1'));
});

test('falhas internas: erro do banco/atualizador vira 500 genérico, sem pilha nem detalhe, e o servidor segue de pé', async t => {
  const app = await panel(t, { statusOptions: { updater: { status: async () => { throw Object.assign(new Error('SEGREDO-INTERNO /home/user/x'), { code: 'BOOM' }); } } } });
  const s = await app.login();
  assert.equal((await app.get('/api/dashboard', { headers: { cookie: s.cookie } })).status, 200, 'atualizador fora do ar não derruba o dashboard');
  app.status.dashboard = async () => { throw Object.assign(new Error('SEGREDO-INTERNO /home/user/x'), { code: 'BOOM' }); };
  const res = await app.get('/api/dashboard', { headers: { cookie: s.cookie } });
  assert.equal(res.status, 500); assert.deepEqual(res.json(), { error: 'erro_interno' }); assert.doesNotMatch(res.text, /SEGREDO|home\/user|BOOM/);
  assert.ok(app.logger.calls.some(c => c.level === 'error' && c.meta.code === 'BOOM'), 'o log recebe só o código');
  assert.doesNotMatch(JSON.stringify(app.logger.calls), /SEGREDO|home\/user/);
  assert.equal((await app.get('/api/session', { headers: { cookie: s.cookie } })).status, 200);
});

test('requisições malformadas não derrubam o servidor', async t => {
  const app = await panel(t);
  await new Promise(resolve => { const socket = net.connect(app.port, '127.0.0.1', () => { socket.write('GARBAGE\r\n\r\n\x00\x01'); }); socket.on('data', () => {}); socket.on('close', resolve); socket.on('error', resolve); setTimeout(() => { socket.destroy(); resolve(); }, 500); });
  await new Promise(resolve => { const socket = net.connect(app.port, '127.0.0.1', () => { socket.write(`GET /${'a'.repeat(20000)} HTTP/1.1\r\nHost: x\r\n\r\n`); }); socket.on('data', () => {}); socket.on('close', resolve); socket.on('error', resolve); setTimeout(() => { socket.destroy(); resolve(); }, 500); });
  assert.equal((await app.get('/api/session')).status, 200);
});

test('ciclo de vida: reinício zera as sessões (recuperação segura), parar libera a porta e iniciar duas vezes é inofensivo', async t => {
  const app = await panel(t);
  const s = await app.login();
  assert.equal((await app.server.start({ port: 0, host: '127.0.0.1' })).port, app.port, 'start idempotente');
  assert.equal(app.server.running(), true);
  await app.server.stop();
  assert.equal(app.server.running(), false);
  await assert.rejects(() => request(app.port, { url: '/' }), /ECONNREFUSED/);
  // "Reinício do bot": novo auth e novo servidor — o cookie antigo não vale e o dono simplesmente pede outro link.
  const fresh = await panel(t);
  assert.equal((await fresh.get('/api/dashboard', { headers: { cookie: s.cookie } })).status, 401);
  assert.equal((await fresh.login()).csrf.length > 10, true);
});

test('recursos: conexões limitadas, amostrador em anel, cache das consultas e limiter com teto', async t => {
  const sampler = createSampler({ size: 5, usage: (() => { let n = 0; return () => ({ user: (n += 1_000_000), system: 0 }); })(), now: (() => { let n = 0; return () => (n += 1000); })() });
  for (let i = 0; i < 40; i++) sampler.sample();
  assert.equal(sampler.series().length, 5, 'anel de tamanho fixo');
  assert.ok(sampler.series().every(p => p.cpu >= 0 && Number.isFinite(p.cpu)));
  sampler.start(); sampler.start(); assert.equal(sampler.running(), true); sampler.stop(); assert.equal(sampler.running(), false);
  const db = freshDb(); let queries = 0; const original = db.prepare.bind(db); db.prepare = sql => { if (/COUNT\(\*\)|COUNT\(DISTINCT/.test(sql)) queries++; return original(sql); };
  let now = 1000; const status = createStatus({ db, now: () => now, sampler });
  await status.dashboard(); const first = queries; await status.dashboard(); await status.dashboard();
  assert.equal(queries, first, 'consultas pesadas ficam em cache entre atualizações do painel');
  now += 21_000; await status.dashboard(); assert.ok(queries > first, 'e são refeitas depois do prazo');
  const app = await panel(t);
  assert.ok(app.server.connections() <= 100);
});

test('licença: estados honestos (nunca mostra a chave, só se há contato recente)', () => {
  const base = { graceMs: 24 * 3600_000, now: 100 * 3600_000 };
  assert.equal(licenseView({ ...base, configured: false }).status, 'não configurada');
  assert.equal(licenseView({ ...base, configured: true, lastAuthorizedAt: 0 }).status, 'sem confirmação registrada');
  assert.equal(licenseView({ ...base, configured: true, lastAuthorizedAt: base.now - 3600_000 }).status, 'ativa');
  assert.match(licenseView({ ...base, configured: true, lastAuthorizedAt: base.now - 5 * 3600_000 }).status, /tolerância/);
  assert.equal(licenseView({ ...base, configured: true, lastAuthorizedAt: base.now - 30 * 3600_000 }).status, 'sem confirmação');
});

// ───────────────────────── ligação ao bot (reconexão / configuração) ─────────────────────────

test('configuração: só liga com PANEL_PORT; HTTP exige PANEL_ALLOW_HTTP; endereço sem caminho nem credenciais', () => {
  assert.equal(web.settings({}).enabled, false);
  assert.deepEqual(web.settings({}).problems, ['PANEL_PORT não definido']);
  const ok = web.settings({ PANEL_PORT: '25565', PANEL_PUBLIC_URL: 'https://painel.exemplo.com/' });
  assert.equal(ok.enabled, true); assert.equal(ok.publicUrl, 'https://painel.exemplo.com'); assert.equal(ok.host, '0.0.0.0'); assert.equal(ok.trustProxy, false);
  assert.equal(web.settings({ PANEL_PORT: '25565' }).enabled, false, 'sem endereço público não há como montar o link');
  assert.match(web.settings({ PANEL_PORT: '25565', PANEL_PUBLIC_URL: 'http://1.2.3.4:25565' }).problems.join(), /https/);
  const test_ = web.settings({ PANEL_PORT: '25565', PANEL_PUBLIC_URL: 'http://1.2.3.4:25565', PANEL_ALLOW_HTTP: '1' });
  assert.equal(test_.enabled, true); assert.equal(test_.allowHttp, true);
  for (const bad of ['0', '65536', 'abc', '-1', '80.5', '1e3', ' ']) assert.equal(web.settings({ PANEL_PORT: bad, PANEL_PUBLIC_URL: 'https://a.com' }).enabled, false, bad);
  for (const url of ['https://u:p@a.com', 'https://a.com/painel', 'https://a.com/?x=1', 'https://a.com/#x', 'ftp://a.com', 'não é url', 'javascript:alert(1)'])
    assert.equal(web.settings({ PANEL_PORT: '25565', PANEL_PUBLIC_URL: url, PANEL_ALLOW_HTTP: '1' }).enabled, false, url);
  assert.equal(web.settings({ PANEL_PORT: '25565', PANEL_PUBLIC_URL: 'https://a.com', PANEL_TRUST_PROXY: 'true' }).trustProxy, true);
});

async function freePort() { return new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); }); }
const fakeSocket = () => { const handlers = new Map(); return { ev: { on: (n, f) => handlers.set(n, [...(handlers.get(n) || []), f]), off: (n, f) => handlers.set(n, (handlers.get(n) || []).filter(x => x !== f)), emit: (n, v) => (handlers.get(n) || []).forEach(f => f(v)), count: n => (handlers.get(n) || []).length } }; };

test('bot reconecta várias vezes: o painel sobe uma única vez, mantém as sessões e só ouve o socket atual', async t => {
  await web.stop();
  const port = await freePort();
  const logger = quietLogger();
  const owners = new Set([OWNER]);
  const env = { PANEL_PORT: String(port), PANEL_HOST: '127.0.0.1', PANEL_PUBLIC_URL: `http://127.0.0.1:${port}`, PANEL_ALLOW_HTTP: '1' };
  const deps = { env, logger, db: freshDb(), isOwner: p => owners.has(p), updater: { status: async () => ({}) } };
  t.after(() => web.stop());
  const sock1 = fakeSocket();
  const first = web.attach(sock1, deps);
  assert.ok(first); await first.starting;
  const link = first.auth.issueLink(OWNER);
  const login = await request(port, { method: 'POST', url: '/api/auth/exchange', body: JSON.stringify({ token: link.token }), headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` } });
  assert.equal(login.status, 200);
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  sock1.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
  assert.equal(web.connection.state, 'reconectando'); assert.equal(web.connection.lastCode, 428);
  const sock2 = fakeSocket();
  assert.equal(web.attach(sock2, deps), first, 'a mesma instância serve a reconexão');
  assert.equal(web.connection.state, 'conectado'); assert.ok(web.connection.reconnects >= 1);
  assert.equal(sock1.ev.count('connection.update'), 0, 'o socket antigo deixou de ser ouvido');
  assert.equal(sock2.ev.count('connection.update'), 1);
  web.attach(sock2, deps);
  assert.equal(sock2.ev.count('connection.update'), 1, 'attach repetido não duplica ouvintes');
  const dash = await request(port, { url: '/api/dashboard', headers: { cookie } });
  assert.equal(dash.status, 200, 'a sessão sobrevive à reconexão do WhatsApp');
  assert.equal(dash.json().connection.state, 'conectado');
  await web.stop();
  assert.equal(web.current(), null);
  await assert.rejects(() => request(port, { url: '/' }), /ECONNREFUSED/);
});

test('porta ocupada ou painel mal configurado nunca derruba o bot', async t => {
  await web.stop();
  const blocker = net.createServer(); await new Promise(r => blocker.listen(0, '127.0.0.1', r)); t.after(() => blocker.close());
  const { port } = blocker.address();
  const logger = quietLogger();
  const instance = web.attach(fakeSocket(), { env: { PANEL_PORT: String(port), PANEL_HOST: '127.0.0.1', PANEL_PUBLIC_URL: 'https://a.com' }, logger, db: freshDb(), isOwner: () => true, updater: null });
  assert.ok(instance);
  assert.equal(await instance.starting, null, 'EADDRINUSE vira log, não exceção');
  assert.equal(web.current(), null);
  assert.ok(logger.calls.some(c => c.meta.code === 'EADDRINUSE'));
  const invalid = quietLogger();
  assert.equal(web.attach(fakeSocket(), { env: { PANEL_PORT: '9999', PANEL_PUBLIC_URL: 'http://a.com' }, logger: invalid }), null);
  assert.ok(invalid.calls.some(c => c.meta.code === 'PANEL_CONFIG_INVALID'));
  const off = quietLogger();
  assert.equal(web.attach(fakeSocket(), { env: {}, logger: off }), null);
  assert.equal(off.calls.length, 0, 'sem PANEL_PORT o painel fica em silêncio e o bot não muda em nada');
});

test('compatibilidade com o atualizador: o painel inteiro (código e interface) é instalável e ligado ao runtime', () => {
  const { managedPath } = require('../src/updater/source');
  for (const file of ['src/web/server.js', 'src/web/auth.js', 'src/web/audit.js', 'src/web/status.js', 'src/web/index.js', 'src/commands/panel.js',
    'src/web/ui/index.html.txt', 'src/web/ui/app.js.txt', 'src/web/ui/app.css.txt', 'src/web/ui/logo.svg.txt'])
    assert.ok(managedPath(file), `${file} precisa ser instalado pelo !atualizar`);
  for (const name of ['index.html.txt', 'app.js.txt', 'app.css.txt', 'logo.svg.txt']) assert.ok(fs.existsSync(path.join(__dirname, '../src/web/ui', name)), name);
  assert.equal(managedPath('src/web/ui/index.html'), false, '.html em src não seria instalado — por isso a interface usa .txt');
  const runtime = fs.readFileSync(path.join(__dirname, '../src/runtime.js'), 'utf8');
  assert.match(runtime, /require\('\.\/web'\)\.attach\(currentSocket\)/, 'o runtime liga o painel a cada abertura de conexão');
  assert.match(runtime, /require\('\.\/web'\)\.stop\(\)/, 'e o desliga no encerramento');
});

test('o hash do token não é o token: nada em claro fica guardado para consulta', () => {
  assert.notEqual(sha256('abc'), 'abc'); assert.match(sha256('abc'), /^[a-f0-9]{64}$/);
  const source = fs.readFileSync(path.join(__dirname, '../src/web/auth.js'), 'utf8');
  assert.match(source, /links\.set\(sha256\(token\)/); assert.match(source, /sessions\.set\(sha256\(id\)/);
});

// ── test/web-panel-command.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
// !painel: só dono, só no privado, link de uso único em mensagem separada, nada em grupo, subcomandos sair/sessoes/status.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createAuth } = require('../src/web/auth');
const { createAudit } = require('../src/web/audit');
const { painel } = require('../src/commands/panel');

const OWNER = '5543999999999';
const PRIVATE = `${OWNER}@s.whatsapp.net`;
const GROUP = '120363000000000001@g.us';
const BASE = 'https://painel.exemplo.com';
const readable = text => String(text).replace(/[│*_`]/g, '');
const keepUnderscore = text => String(text).replace(/[│*`]/g, ''); // nomes de variáveis (PANEL_PORT) precisam do _

function fixture({ running = true, secure = true, configured = true } = {}) {
  const db = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(db); } finally { console.log = log; }
  const auth = createAuth({ isOwner: p => p === OWNER });
  const audit = createAudit({ db });
  const panelInstance = { auth, audit, server: { running: () => running, secure: () => secure, baseUrl: () => (secure ? BASE : 'http://1.2.3.4:25565') } };
  const web = { current: () => (configured ? panelInstance : null), settings: () => ({ enabled: false, problems: ['PANEL_PORT não definido'] }) };
  const sent = [];
  const sock = { sendMessage: async (jid, content, options) => { sent.push({ jid, text: content.text, options }); return {}; } };
  const ctx = (extra = {}) => ({ jid: PRIVATE, args: [], msg: { key: { remoteJid: PRIVATE, id: 'M1' } }, PREFIX: '!', ...extra });
  const asOwner = async () => ({ owner: true, phone: `${OWNER}@s.whatsapp.net` });
  const run = (extra, deps = {}) => painel(sock, ctx(extra), { web, resolveActor: asOwner, ...deps });
  return { db, auth, audit, web, sock, sent, ctx, run, panelInstance, asOwner };
}
const linkIn = sent => sent.map(m => /https?:\/\/\S+#t=([A-Za-z0-9_-]{43})/.exec(m.text)).find(Boolean);

test('dono no privado: recebe duas mensagens — instruções e, separado, só o link; o token funciona uma única vez', async () => {
  const f = fixture();
  await f.run();
  assert.equal(f.sent.length, 2);
  const [info, link] = f.sent;
  assert.ok(!/#t=/.test(info.text), 'o token não aparece no cartão de instruções');
  assert.match(readable(info.text), /uso único/i); assert.match(readable(info.text), /5 minutos/); assert.match(readable(info.text), /não encaminhe/i);
  assert.match(link.text, new RegExp(`^${BASE.replace(/\./g, '\\.')}/#t=[A-Za-z0-9_-]{43}$`), 'a mensagem do link é só o link, sem formatação que quebre a URL');
  assert.ok(f.sent.every(m => m.jid === PRIVATE), 'tudo vai para o privado do dono');
  const token = /#t=(\S+)$/.exec(link.text)[1];
  assert.ok(f.auth.exchange(token, { userAgent: 'x' }), 'o token entregue é válido');
  assert.equal(f.auth.exchange(token, { userAgent: 'x' }), null, 'e só vale uma vez');
  assert.deepEqual(f.db.prepare("SELECT actor,action FROM security_audit").all(), [{ actor: OWNER, action: 'panel.link_issued' }]);
  assert.ok(!JSON.stringify(f.db.prepare('SELECT * FROM security_audit').all()).includes(token), 'o token não vai para a auditoria');
});

test('um novo !painel invalida o link anterior', async () => {
  const f = fixture();
  await f.run(); const first = linkIn(f.sent)[1];
  f.sent.length = 0; await f.run(); const second = linkIn(f.sent)[1];
  assert.notEqual(first, second);
  assert.equal(f.auth.exchange(first, { userAgent: 'x' }), null);
  assert.ok(f.auth.exchange(second, { userAgent: 'x' }));
});

test('em grupo: nenhum link, nenhum token emitido, nenhum detalhe — nem para o dono', async () => {
  const f = fixture();
  await f.run({ jid: GROUP, isGroup: true, msg: { key: { remoteJid: GROUP, participant: PRIVATE, id: 'G1' } } });
  assert.equal(f.sent.length, 1);
  assert.match(readable(f.sent[0].text), /somente no privado/i);
  assert.doesNotMatch(f.sent[0].text, /https?:|#t=|painel\.exemplo|PANEL_/);
  assert.equal(f.auth.stats().links, 0, 'nenhum token foi gerado');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM security_audit').get().n, 0);
  const viaFlag = fixture(); await viaFlag.run({ isGroup: true });
  assert.equal(viaFlag.auth.stats().links, 0, 'mesmo se só a flag isGroup vier marcada');
});

test('quem não é dono (ou não foi confirmado) não recebe nada', async () => {
  for (const actor of [{ owner: false, phone: '5511900000001@s.whatsapp.net' }, { owner: true, phone: null }, { owner: false, phone: null }, {}]) {
    const f = fixture();
    await f.run({}, { resolveActor: async () => actor });
    assert.equal(f.sent.length, 1);
    assert.match(readable(f.sent[0].text), /acesso restrito/i);
    assert.equal(f.auth.stats().links, 0);
    assert.doesNotMatch(f.sent[0].text, /https?:|#t=/);
  }
  const f = fixture(); await f.run({ args: ['sair'] }, { resolveActor: async () => ({ owner: false, phone: '5511900000001@s.whatsapp.net' }) });
  assert.match(readable(f.sent[0].text), /acesso restrito/i, 'subcomandos também exigem dono');
});

test('painel não configurado: explica exatamente o que definir e não gera link', async () => {
  const f = fixture({ configured: false });
  await f.run();
  assert.equal(f.sent.length, 1);
  const text = keepUnderscore(f.sent[0].text);
  assert.match(text, /PANEL_PORT/); assert.match(text, /PANEL_PUBLIC_URL/); assert.match(text, /nenhum link foi gerado/i); assert.match(text, /PAINEL-WEB\.md/);
  assert.doesNotMatch(text, /#t=/);
  const custom = fixture({ configured: false }); custom.web.settings = () => ({ problems: ['PANEL_PUBLIC_URL usa http://. O login só é aceito em https://'] });
  await custom.run(); assert.match(readable(custom.sent[0].text), /usa http/);
});

test('servidor parado: avisa e não entrega link', async () => {
  const f = fixture({ running: false });
  await f.run();
  assert.equal(f.sent.length, 1); assert.match(readable(f.sent[0].text), /não está ligado/i); assert.equal(f.auth.stats().links, 0);
});

test('!painel sair encerra sessões e links pendentes e audita; sessoes lista; status não vaza segredos', async () => {
  const f = fixture();
  const open = () => f.auth.exchange(f.auth.issueLink(OWNER).token, { userAgent: 'x' });
  const a = open(); open(); f.auth.issueLink(OWNER);
  await f.run({ args: ['sessoes'] });
  assert.match(readable(f.sent.at(-1).text), /1\. .*\n.*2\./s);
  await f.run({ args: ['status'] });
  const status = readable(f.sent.at(-1).text);
  assert.match(status, /Servidor: ligado/); assert.match(status, /Sessões abertas: 2/); assert.match(status, /HTTPS/);
  assert.doesNotMatch(status, /#t=|cookie|csrf/i);
  await f.run({ args: ['SAIR'] });
  assert.match(readable(f.sent.at(-1).text), /3 acesso\(s\) encerrado\(s\)/);
  assert.equal(f.auth.authenticate(a.cookie, { userAgent: 'x' }), null);
  assert.deepEqual(f.auth.stats(), { links: 0, sessions: 0 });
  assert.ok(f.db.prepare("SELECT 1 FROM security_audit WHERE action='panel.revoke_all'").get());
  await f.run({ args: ['sair'] });
  assert.match(readable(f.sent.at(-1).text), /Não havia sessão/);
});

test('modo de teste sem HTTPS: o aviso aparece na mensagem e no status; subcomando desconhecido é recusado sem gerar link', async () => {
  const f = fixture({ secure: false });
  await f.run();
  assert.match(readable(f.sent[0].text), /sem HTTPS/); assert.match(f.sent[1].text, /^http:\/\/1\.2\.3\.4:25565\/#t=/);
  await f.run({ args: ['status'] }); assert.match(readable(f.sent.at(-1).text), /HTTP sem criptografia/);
  const g = fixture(); await g.run({ args: ['abrir-tudo'] });
  assert.match(readable(g.sent[0].text), /ação inválida/i); assert.equal(g.auth.stats().links, 0);
});

test('respeita o prefixo configurado e responde citando a mensagem original', async () => {
  const f = fixture({ configured: false });
  await f.run({ PREFIX: '.' });
  assert.match(readable(f.sent[0].text), /\.painel/);
  assert.equal(f.sent[0].options.quoted.key.id, 'M1');
});

test('registro do comando: categoria dono, nível dono, alias panel e presença no menu', () => {
  const registry = require('../src/core/commandRegistry');
  const interval = global.setInterval; global.setInterval = (...a) => interval(...a).unref();
  const { loadAllCommands } = require('../src/handlers/commands');
  global.setInterval = interval;
  loadAllCommands();
  const entry = registry.registry.get('painel');
  assert.ok(entry, 'comando registrado');
  assert.equal(entry.minLevel, 3, 'nível dono — quem não é dono nem executa');
  assert.equal(entry.category, 'dono');
  assert.equal(registry.registry.get('panel'), entry);
  assert.ok(!entry.groupOnly, 'funciona no privado');
  const { buildCatalog, CATEGORIES } = require('../src/menus/catalog');
  const listed = buildCatalog(registry.listAll(), {}).find(c => c.name === 'painel');
  assert.ok(listed && CATEGORIES[listed.category], 'aparece no catálogo do menu');
  require('../src/utils/database').db.close();
});
}

// ── test/web-load.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
// Painel web (Fase 6): teste de carga e de concorrência. Servidor HTTP real em porta aleatória, banco SQLite real em memória
// (com migrações) e um volume grande de dados: 200 grupos, 20 000 carteiras e 600 perfis no grupo mais cheio.
//
// O que isto prova: sob muitos pedidos simultâneos o painel não devolve 5xx, não corrompe o banco, respeita os limites de
// taxa por sessão e, principalmente, uma confirmação de uso único aplica a operação UMA vez mesmo com pedidos concorrentes.
// O que NÃO prova: desempenho na hospedagem real (os tempos medidos aqui são do contêiner de teste, vão para o diagnóstico
// do teste e não viram promessa), nem carga de muitos usuários (o painel é para donos, poucas sessões).
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { createPolicyStore } = require('../src/activations/store');
const { applyDonation } = require('../src/security/wok-donation');
const { createAuth } = require('../src/web/auth');
const { createAudit } = require('../src/web/audit');
const { createStatus } = require('../src/web/status');
const { createPanelServer } = require('../src/web/server');
const { createGroups } = require('../src/web/groups');
const { createActions } = require('../src/web/actions');
const { createEconomy } = require('../src/web/economy');

const OWNER = '5543999999999';
const UA = 'teste/1.0';
const GROUPS = 200;
const WALLETS_PER_GROUP = 100;
const PROFILES = 600;
const gid = n => `1203630000${String(n).padStart(8, '0')}@g.us`;
const pid = n => `5511${String(900000000 + n)}@s.whatsapp.net`;
const BIG = gid(0);

function request(port, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const started = process.hrtime.bigint();
    const req = http.request({ agent: false, host: '127.0.0.1', port, method, path: url, headers: { host: `127.0.0.1:${port}`, 'user-agent': UA, ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ status: res.statusCode, headers: res.headers, text, ms: Number(process.hrtime.bigint() - started) / 1e6, json: () => JSON.parse(text) });
      });
    });
    req.on('error', reject); if (body !== undefined) req.write(body); req.end();
  });
}

const percentile = (values, p) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]; };

function seed(raw, db) {
  raw.transaction(() => {
    const group = raw.prepare('INSERT INTO groups(jid,name) VALUES (?,?)');
    const wallet = raw.prepare('INSERT INTO universal_wallets(chat_jid,wallet_jid,balance) VALUES (?,?,?)');
    const alias = raw.prepare('INSERT INTO universal_wallet_aliases(chat_jid,user_jid,wallet_jid) VALUES (?,?,?)');
    for (let g = 0; g < GROUPS; g++) {
      group.run(gid(g), `Matilha ${g}`);
      for (let w = 0; w < WALLETS_PER_GROUP; w++) { wallet.run(gid(g), pid(w), 100 + ((g * 31 + w * 17) % 5000)); alias.run(gid(g), pid(w), pid(w)); }
    }
    context.run(BIG, () => {
      const user = db.prepare('INSERT INTO users(jid,name,gold,level,xp,wins,losses,banned,muted,premium) VALUES (?,?,?,?,?,?,?,?,?,?)');
      for (let p = 0; p < PROFILES; p++) user.run(pid(p), `Jogador ${p}`, 100, 1 + (p % 30), p * 10, p % 7, p % 5, 0, 0, 0);
    });
  })();
}

async function setup(t, { sendCode } = {}) {
  const raw = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  const db = createScopedDatabase(raw);
  seed(raw, db);
  const store = createPolicyStore(raw);
  const clock = { t: Date.now() }; const now = () => clock.t; // relógio parado: a janela do limitador não anda durante o teste
  const auth = createAuth({ isOwner: p => p === OWNER, now, insecure: true });
  const audit = createAudit({ db: raw, now });
  const groups = createGroups({ db, store, now, getBotAdmin: async () => true });
  const games = {}; const issued = [];
  const issue = async request => {
    issued.push(request);
    const game = games[request.chat] ||= { players: {} };
    const result = applyDonation(game, request, [OWNER], { prepareTarget: (g, target) => g.players[target] ||= { jid: target, coins: raw.prepare('SELECT balance FROM universal_wallets WHERE chat_jid=? AND wallet_jid=?').get(request.chat, target).balance } });
    raw.prepare('UPDATE universal_wallets SET balance=? WHERE chat_jid=? AND wallet_jid=?').run(result.after, request.chat, request.target);
    return result;
  };
  const economy = createEconomy({ db, checkGroup: groups.checkGroup, issue });
  const sent = [];
  const actions = createActions({ domains: economy.domains, now, sendCode: sendCode === undefined ? async (phone, code, summary) => { sent.push({ phone, code, summary }); } : sendCode });
  const server = createPanelServer({ auth, audit, status: createStatus({ db, now }), groups, economy, actions, allowHttp: true, now });
  const { port } = await server.start({ port: 0, host: '127.0.0.1' });
  t.after(() => { server.stop(); raw.close(); });
  const app = { raw, auth, port, clock, sent, issued };
  app.get = (url, cookie) => request(port, { url, headers: cookie ? { cookie } : {} });
  app.post = (url, payload, s) => request(port, { method: 'POST', url, body: JSON.stringify(payload ?? {}), headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, ...(s ? { cookie: s.cookie, 'x-csrf-token': s.csrf } : {}) } });
  app.login = async () => {
    const res = await app.post('/api/auth/exchange', { token: auth.issueLink(OWNER).token });
    assert.equal(res.status, 200);
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    return { cookie, csrf: (await app.get('/api/session', cookie)).json().csrf };
  };
  app.supply = () => raw.prepare('SELECT SUM(balance) AS total, COUNT(*) AS wallets FROM universal_wallets').get();
  return app;
}

test('carga de leitura: 5 sessões (o máximo por dono) e 120 pedidos simultâneos sobre 200 grupos e 20 000 carteiras, sem 5xx', async t => {
  const app = await setup(t);
  assert.equal(app.supply().wallets, GROUPS * WALLETS_PER_GROUP);
  const sessions = []; for (let i = 0; i < 5; i++) sessions.push(await app.login());
  const urls = ['/api/dashboard', '/api/groups', '/api/economy', `/api/groups/economy?jid=${encodeURIComponent(BIG)}`, `/api/groups/detail?jid=${encodeURIComponent(gid(7))}`];
  const jobs = [];
  for (const s of sessions) for (let i = 0; i < 24; i++) jobs.push(app.get(urls[jobs.length % urls.length], s.cookie));
  const wall = process.hrtime.bigint();
  const results = await Promise.all(jobs);
  const wallMs = Number(process.hrtime.bigint() - wall) / 1e6;
  assert.equal(results.length, 120);
  assert.deepEqual([...new Set(results.map(r => r.status))], [200], 'todos os pedidos de leitura respondem 200 sob concorrência');
  for (const r of results) assert.doesNotThrow(() => r.json(), 'toda resposta é JSON válido (nada truncado)');
  const economy = results.map(r => r.json()).find(j => j.ranking && j.stats && j.jid === BIG);
  assert.ok(economy, 'a visão do grupo mais cheio voltou completa');
  assert.equal(economy.stats.wallets, WALLETS_PER_GROUP);
  assert.ok(economy.ranking.length <= 20, 'o ranking é limitado a 20, mesmo com 100 carteiras');
  const ms = results.map(r => r.ms);
  t.diagnostic(`leitura: 120 pedidos em 5 sessões, tempo total ${wallMs.toFixed(0)} ms; por pedido p50=${percentile(ms, 0.5).toFixed(0)} ms, p95=${percentile(ms, 0.95).toFixed(0)} ms, máx=${Math.max(...ms).toFixed(0)} ms (medido neste contêiner, não na hospedagem)`);
  assert.ok(percentile(ms, 0.95) < 10_000, 'só uma rede de segurança contra travamento; não é meta de desempenho');
  assert.equal(app.raw.pragma('integrity_check', { simple: true }), 'ok');
});

test('limite de taxa por sessão: a sessão que passa de 120 pedidos/min recebe 429 e as outras continuam atendidas', async t => {
  const app = await setup(t);
  const heavy = await app.login(); const calm = await app.login();
  const usedByLogin = 1; // o GET /api/session do login já conta na janela da sessão
  const results = await Promise.all(Array.from({ length: 150 }, () => app.get('/api/audit', heavy.cookie)));
  const ok = results.filter(r => r.status === 200).length; const limited = results.filter(r => r.status === 429);
  assert.equal(results.filter(r => r.status >= 500).length, 0, 'nenhum 5xx');
  assert.equal(ok, 120 - usedByLogin, 'exatamente o limite configurado passa');
  assert.equal(limited.length, 150 - ok);
  assert.ok(limited.every(r => /^\d+$/.test(r.headers['retry-after'])), 'o 429 diz em quantos segundos tentar de novo');
  assert.equal((await app.get('/api/audit', calm.cookie)).status, 200, 'outra sessão do mesmo dono não é afetada');
  app.clock.t += 61_000;
  assert.equal((await app.get('/api/audit', heavy.cookie)).status, 200, 'passada a janela, a sessão volta a ser atendida');
});

test('tentativas de login em massa com tokens inválidos: 429 por IP, sem 5xx e sem derrubar a sessão válida', async t => {
  const app = await setup(t);
  const s = await app.login();
  const results = await Promise.all(Array.from({ length: 60 }, (_, i) => app.post('/api/auth/exchange', { token: 'invalido-' + i })));
  assert.equal(results.filter(r => r.status >= 500).length, 0);
  assert.ok(results.some(r => r.status === 429), 'o limite por IP entra em ação');
  assert.ok(results.every(r => [400, 401, 429].includes(r.status)), 'nenhum token inválido é aceito: ' + [...new Set(results.map(r => r.status))]);
  assert.equal((await app.get('/api/session', s.cookie)).status, 200, 'a sessão que já existia continua válida');
});

test('escrita sob enxurrada: no máximo 30 revisões por minuto e 20 pendentes, nenhum saldo muda sem confirmação', async t => {
  const app = await setup(t);
  const s = await app.login();
  const before = app.supply();
  const wallets = app.raw.prepare('SELECT wallet_jid FROM universal_wallets WHERE chat_jid=? LIMIT 40').all(BIG).map(w => w.wallet_jid);
  const economy = createEconomy({ db: createScopedDatabase(app.raw), checkGroup: jid => jid, issue: async () => { throw new Error('não deveria emitir'); } });
  const results = await Promise.all(wallets.map(w => app.post('/api/actions/preview', { domain: 'wok', jid: BIG, action: 'issue', user: economy.opaqueWallet(BIG, w), amount: 10 }, s)));
  assert.equal(results.filter(r => r.status >= 500).length, 0, 'nenhum 5xx: ' + [...new Set(results.map(r => r.status))]);
  const accepted = results.filter(r => r.status === 200);
  assert.ok(accepted.length <= 20, `no máximo 20 confirmações pendentes (aceitas: ${accepted.length})`);
  assert.ok(accepted.length >= 1);
  assert.ok(results.filter(r => r.status === 429).length >= 20, 'o excesso é recusado com 429');
  assert.equal(app.sent.length, accepted.length, 'um código no WhatsApp para cada revisão aceita e nenhum para as recusadas');
  assert.deepEqual(app.supply(), before, 'revisar não mexe em saldo');
  assert.equal(app.issued.length, 0);
  t.diagnostic(`revisões aceitas: ${accepted.length} de ${results.length}; recusadas com 429: ${results.filter(r => r.status === 429).length}`);
});

// Duas camadas impedem a emissão dupla: o token é consumido antes de executar e a impressão digital do saldo recusa (409) a
// aplicação que chega depois da primeira. Remover só uma delas não quebra este teste; remover as duas emite 12 vezes (conferido).
test('confirmação de uso único sob corrida: 12 aplicações simultâneas do mesmo token emitem UMA vez só', async t => {
  const app = await setup(t);
  const s = await app.login();
  const wallet = pid(5); const economy = createEconomy({ db: createScopedDatabase(app.raw), checkGroup: jid => jid, issue: async () => null });
  const start = app.raw.prepare('SELECT balance FROM universal_wallets WHERE chat_jid=? AND wallet_jid=?').get(BIG, wallet).balance;
  const preview = await app.post('/api/actions/preview', { domain: 'wok', jid: BIG, action: 'issue', user: economy.opaqueWallet(BIG, wallet), amount: 250 }, s);
  assert.equal(preview.status, 200);
  const { token } = preview.json(); const code = app.sent.at(-1).code;
  const results = await Promise.all(Array.from({ length: 12 }, () => app.post('/api/actions/apply', { token, code }, s)));
  assert.equal(results.filter(r => r.status >= 500).length, 0, 'nenhum 5xx: ' + results.map(r => r.status));
  assert.equal(results.filter(r => r.status === 200).length, 1, 'exatamente uma aplicação vence a corrida: ' + results.map(r => r.status));
  assert.equal(app.issued.length, 1, 'o serviço de emissão foi chamado uma vez');
  assert.equal(app.raw.prepare('SELECT balance FROM universal_wallets WHERE chat_jid=? AND wallet_jid=?').get(BIG, wallet).balance, start + 250, 'o saldo subiu uma única vez');
  assert.equal(app.raw.pragma('integrity_check', { simple: true }), 'ok');
});

test('limite de sessões por dono: com 8 logins só as 5 mais novas ficam válidas, e as derrubadas recebem 401 (não 5xx)', async t => {
  const app = await setup(t);
  const sessions = []; for (let i = 0; i < 8; i++) sessions.push(await app.login());
  const results = await Promise.all(sessions.map(s => app.get('/api/economy', s.cookie)));
  assert.deepEqual(results.map(r => r.status), [401, 401, 401, 200, 200, 200, 200, 200], 'as 3 mais antigas foram encerradas');
  assert.ok(results.slice(0, 3).every(r => r.json().error === 'sem_sessao'));
});
}
