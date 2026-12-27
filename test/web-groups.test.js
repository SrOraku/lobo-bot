'use strict';
// Painel web (Fase 2): grupos e ativações. Usa o repositório (store) e o gerenciador REAIS do bot sobre um banco em memória
// com o esquema das migrações — provando que painel e WhatsApp compartilham a mesma configuração, auditoria e regras.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createPolicyStore } = require('../src/activations/store');
const { createManager } = require('../src/activations/manager');
const { createAuth } = require('../src/web/auth');
const { createAudit } = require('../src/web/audit');
const { createStatus } = require('../src/web/status');
const { createPanelServer } = require('../src/web/server');
const { createGroups, createBotAdminLookup, VIA } = require('../src/web/groups');

const OWNER = '5543999999999';
const OTHER = '5511988887777';
const UA = 'teste/1.0';
const G1 = '120363000000000001@g.us';
const G2 = '120363000000000002@g.us';
const UNKNOWN = '120363999999999999@g.us';

function request(port, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ agent: false, host: '127.0.0.1', port, method, path: url, headers: { host: `127.0.0.1:${port}`, 'user-agent': UA, ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }); });
    });
    req.on('error', reject); if (body !== undefined) req.write(body); req.end();
  });
}

async function setup(t, { botAdmin = true, owners = new Set([OWNER, OTHER]), licensed = () => true } = {}) {
  const db = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(db); } finally { console.log = log; }
  for (const [jid, name] of [[G1, 'Matilha Alfa'], [G2, 'Matilha Beta']]) db.prepare('INSERT INTO groups(jid,name) VALUES (?,?)').run(jid, name);
  const store = createPolicyStore(db);
  const manager = createManager(store);                 // o mesmo gerenciador que o !ativar usa
  const clock = { t: Date.now() };
  const now = () => clock.t;
  const auth = createAuth({ isOwner: p => owners.has(p), now, insecure: true });
  const audit = createAudit({ db, now });
  const status = createStatus({ db, now });
  const flags = { botAdmin };
  const groups = createGroups({ db, store, now, getBotAdmin: async () => flags.botAdmin });
  const server = createPanelServer({ auth, audit, status, groups, allowHttp: true, now, licensed });
  const { port } = await server.start({ port: 0, host: '127.0.0.1' });
  t.after(() => server.stop());
  const app = { db, store, manager, auth, audit, groups, server, port, flags, owners, clock };
  app.get = (url, cookie) => request(port, { url, headers: cookie ? { cookie } : {} });
  app.post = (url, payload, s) => request(port, { method: 'POST', url, body: JSON.stringify(payload ?? {}), headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, ...(s ? { cookie: s.cookie, 'x-csrf-token': s.csrf } : {}) } });
  app.login = async (phone = OWNER) => {
    const link = auth.issueLink(phone);
    const res = await app.post('/api/auth/exchange', { token: link.token });
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    const csrf = (await app.get('/api/session', cookie)).json().csrf;
    return { cookie, csrf };
  };
  // Fluxo completo do painel: revisar e confirmar.
  app.change = async (s, body) => {
    const preview = await app.post('/api/groups/preview', body, s);
    if (preview.status !== 200) return { preview };
    const apply = await app.post('/api/groups/apply', { token: preview.json().token }, s);
    return { preview, apply };
  };
  return app;
}
const policy = (app, jid) => app.store.get(jid);
const snapshotOtherTables = (db) => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name).filter(n => !['group_activations', 'activation_audit', 'groups', 'security_audit'].includes(n)).map(n => [n, db.prepare(`SELECT COUNT(*) n FROM "${n}"`).get().n]));

test('lista e detalhe: só grupos conhecidos, com estado real, categorias, pendências e histórico', async t => {
  const app = await setup(t, { botAdmin: false });
  const s = await app.login();
  app.db.prepare("INSERT INTO activity_log(jid,group_id,message_count) VALUES ('5511900000001@s.whatsapp.net',?,2)").run(G1);
  const list = (await app.get('/api/groups', s.cookie)).json().groups;
  assert.deepEqual(list.map(g => g.name), ['Matilha Alfa', 'Matilha Beta']);
  assert.equal(list[0].bot, true); assert.equal(list[0].active24h, 1); assert.equal(list[1].active24h, 0);
  assert.ok(list[0].total > 20 && list[0].enabled <= list[0].total);
  const detail = (await app.get('/api/groups/detail?jid=' + encodeURIComponent(G1), s.cookie)).json();
  assert.equal(detail.name, 'Matilha Alfa'); assert.equal(detail.botAdmin, false);
  const ids = detail.features.map(f => f.id);
  assert.ok(ids.includes('antilink') && ids.includes('bemvindo') && ids.includes('xp'));
  assert.ok(!ids.includes('jogos'), 'setores informativos não aparecem como interruptores');
  const welcome = detail.features.find(f => f.id === 'bemvindo'); assert.equal(welcome.enabled, true); assert.equal(welcome.default, true);
  const level = detail.features.find(f => f.id === 'level'); assert.deepEqual(level.dependencies, ['xp']);
  assert.deepEqual(detail.features.find(f => f.id === 'xp').dependents.includes('level'), true);
  assert.equal(detail.features.find(f => f.id === 'antilink').option.key, 'antilink_mode');
  assert.equal(detail.features.find(f => f.id === 'antiinatividade').option.key, 'inactivity_days');
  const locked = detail.features.filter(f => f.locked); assert.ok(locked.length >= 5 && locked.every(f => f.category === 'LOBO SECURITY'), 'LOBO SECURITY aparece, mas travado');
  assert.deepEqual(detail.history, []);
  // Grupo desconhecido, inválido ou com injeção: recusados sem criar nada.
  for (const bad of [UNKNOWN, 'abc', '', '1@g.us\' OR 1=1 --', '../../etc/passwd', '120363000000000001@s.whatsapp.net'])
    assert.ok([400, 404].includes((await app.get('/api/groups/detail?jid=' + encodeURIComponent(bad), s.cookie)).status), bad);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM group_activations WHERE group_jid=?').get(UNKNOWN).n, 0, 'nada foi criado para grupo desconhecido');
});

test('ativar pelo painel: mesma regra, mesma auditoria e mesmo estado que o WhatsApp (sincronia nos dois sentidos)', async t => {
  const app = await setup(t);
  const s = await app.login();
  assert.equal(app.manager.isEnabled(G1, 'antispam'), false);
  const { preview, apply } = await app.change(s, { jid: G1, features: [{ id: 'antispam', enabled: true }] });
  assert.equal(preview.status, 200); assert.equal(apply.status, 200, apply.text);
  assert.deepEqual(apply.json().changed, ['antispam']);
  // O que o WhatsApp enxerga agora (mesmo gerenciador e mesmo cache):
  assert.equal(app.manager.isEnabled(G1, 'antispam'), true);
  assert.equal(app.manager.isEnabled(G2, 'antispam'), false, 'outro grupo intacto');
  // Auditoria idêntica à do !ativar, com a origem marcada:
  const audit = app.db.prepare("SELECT group_jid,feature,previous_state,new_state,actor FROM activation_audit ORDER BY id").all();
  assert.deepEqual(audit, [{ group_jid: G1, feature: 'features.antispam', previous_state: 'false', new_state: 'true', actor: OWNER + VIA }]);
  assert.ok(app.db.prepare("SELECT 1 FROM security_audit WHERE action='panel.group_change' AND actor=?").get(OWNER));
  // Sentido contrário: mudança feita como o WhatsApp faz aparece no painel.
  await app.manager.set(G1, ['antiflood'], true, { actor: { owner: true, phone: OWNER }, botAdmin: true });
  const detail = (await app.get('/api/groups/detail?jid=' + encodeURIComponent(G1), s.cookie)).json();
  assert.equal(detail.features.find(f => f.id === 'antiflood').enabled, true);
  assert.deepEqual(detail.history.map(h => [h.feature, h.via]), [['features.antiflood', 'whatsapp'], ['features.antispam', 'painel']]);
  assert.ok(detail.history.every(h => h.by === '5543••••99'), 'número mascarado no histórico');
  // E o espelho nas colunas antigas continua sendo mantido pela mesma transação:
  await app.change(s, { jid: G1, features: [{ id: 'antilink', enabled: true }] });
  assert.equal(app.db.prepare('SELECT antilink FROM groups WHERE jid=?').get(G1).antilink, 1);
  assert.equal(app.db.prepare('SELECT antilink FROM groups WHERE jid=?').get(G2).antilink, 0);
});

test('sem licença ativa o painel não altera grupos (423); a leitura continua; com a licença de volta, altera', async t => {
  let active = false;
  const app = await setup(t, { licensed: () => active });
  const s = await app.login();
  assert.equal((await app.get('/api/groups', s.cookie)).status, 200, 'consultar continua liberado');
  for (const url of ['/api/groups/preview', '/api/groups/apply']) {
    const res = await app.post(url, { jid: G1, features: [{ id: 'antispam', enabled: true }] }, s);
    assert.equal(res.status, 423, url);
    assert.equal(res.json().error, 'licenca');
    assert.match(res.json().message, /sem licença ativa.*!resgatar CHAVE/);
  }
  assert.equal(app.manager.isEnabled(G1, 'antispam'), false, 'nada mudou');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM activation_audit').get().n, 0);
  active = true;
  const { apply } = await app.change(s, { jid: G1, features: [{ id: 'antispam', enabled: true }] });
  assert.equal(apply.status, 200, apply.text);
  assert.equal(app.manager.isEnabled(G1, 'antispam'), true);
});

test('isolamento entre grupos: nenhuma operação num grupo toca a política, o espelho ou a auditoria do outro', async t => {
  const app = await setup(t);
  const s = await app.login();
  const before = JSON.stringify(policy(app, G2));
  const legacy = app.db.prepare('SELECT * FROM groups WHERE jid=?').get(G2);
  await app.change(s, { jid: G1, features: [{ id: 'antilink', enabled: true }, { id: 'antispam', enabled: true }, { id: 'bemvindo', enabled: false }], options: { antilink_mode: 'kick' }, bot: false });
  assert.equal(JSON.stringify(policy(app, G2)), before);
  assert.deepEqual(app.db.prepare('SELECT * FROM groups WHERE jid=?').get(G2), legacy);
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM activation_audit WHERE group_jid=?').get(G2).n, 0);
  assert.equal(policy(app, G1).bot, false); assert.equal(policy(app, G2).bot, true);
  // Um token de revisão do grupo 1 nunca aplica no grupo 2: o grupo vem do servidor, não do pedido de confirmação.
  const preview = (await app.post('/api/groups/preview', { jid: G1, features: [{ id: 'xp', enabled: false }] }, s)).json();
  const apply = await app.post('/api/groups/apply', { token: preview.token, jid: G2, features: [{ id: 'antiflood', enabled: true }] }, s);
  assert.equal(apply.status, 200);
  assert.equal(policy(app, G2).features.antiflood, false, 'campos extras no apply são ignorados');
  assert.equal(policy(app, G1).features.xp, false);
});

test('confirmação em duas etapas: preview não grava nada, token é de uso único, expira, é da sessão e do dono que revisou', async t => {
  const app = await setup(t);
  const a = await app.login(); const b = await app.login(OTHER);
  const before = JSON.stringify(policy(app, G1)); const auditBefore = app.db.prepare('SELECT COUNT(*) n FROM activation_audit').get().n;
  const preview = await app.post('/api/groups/preview', { jid: G1, features: [{ id: 'antispam', enabled: true }] }, a);
  assert.equal(preview.status, 200);
  assert.equal(JSON.stringify(policy(app, G1)), before, 'a simulação não altera a configuração');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM activation_audit').get().n, auditBefore);
  const { token, summary } = preview.json();
  assert.deepEqual(summary.features.map(f => [f.id, f.from, f.to, f.cascade]), [['antispam', false, true, false]]);
  assert.equal((await app.post('/api/groups/apply', { token }, b)).status, 410, 'token de outra sessão/dono não serve');
  assert.equal((await app.post('/api/groups/apply', { token: 'a'.repeat(32) }, a)).status, 410);
  assert.equal((await app.post('/api/groups/apply', {}, a)).status, 410);
  // Tentativa de outra sessão não queima o token da sessão legítima, mas a legítima só o usa uma vez.
  assert.equal(policy(app, G1).features.antispam, false);
  assert.equal((await app.post('/api/groups/apply', { token }, a)).status, 200);
  assert.equal(policy(app, G1).features.antispam, true);
  assert.equal((await app.post('/api/groups/apply', { token }, a)).status, 410, 'uso único: repetir o mesmo token não reaplica');
  assert.equal(app.groups.pending(), 0);
});

test('confirmação expira em 90 s e deixa de valer se o dono perder o acesso', async t => {
  const app = await setup(t);
  const s = await app.login();
  const { token } = (await app.post('/api/groups/preview', { jid: G1, features: [{ id: 'antispam', enabled: true }] }, s)).json();
  app.clock.t += 91_000;
  assert.equal((await app.post('/api/groups/apply', { token }, s)).status, 410);
  assert.equal(policy(app, G1).features.antispam, false, 'confirmação vencida não aplica nada');
  const s2 = await app.login();
  const second = (await app.post('/api/groups/preview', { jid: G1, features: [{ id: 'antispam', enabled: true }] }, s2)).json();
  app.owners.delete(OWNER);
  const denied = await app.post('/api/groups/apply', { token: second.token }, s2);
  assert.ok([401, 403].includes(denied.status), 'status ' + denied.status);
  assert.equal(policy(app, G1).features.antispam, false);
});

test('mudança concorrente: se o WhatsApp alterou o grupo depois da revisão, o painel recusa (409) e nada é gravado', async t => {
  const app = await setup(t);
  const s = await app.login();
  const { token } = (await app.post('/api/groups/preview', { jid: G1, features: [{ id: 'antispam', enabled: true }] }, s)).json();
  await app.manager.set(G1, ['antiflood'], true, { actor: { owner: true, phone: OWNER }, botAdmin: true });
  const res = await app.post('/api/groups/apply', { token }, s);
  assert.equal(res.status, 409); assert.equal(res.json().error, 'configuracao_mudou');
  assert.equal(policy(app, G1).features.antispam, false, 'a revisão antiga não foi aplicada');
  assert.equal(policy(app, G1).features.antiflood, true, 'a mudança feita pelo WhatsApp foi preservada');
  assert.ok(app.db.prepare("SELECT 1 FROM security_audit WHERE action='panel.group_change_refused'").get(), 'recusa fica auditada');
});

test('dependências usam as regras reais (cascata visível na revisão) e pedidos fora do contrato são recusados sem gravar', async t => {
  const app = await setup(t);
  const s = await app.login();
  await app.manager.set(G1, ['xp', 'level'], true, { actor: { owner: true, phone: OWNER }, botAdmin: true });
  const preview = (await app.post('/api/groups/preview', { jid: G1, features: [{ id: 'xp', enabled: false }] }, s)).json();
  assert.deepEqual(preview.summary.features.map(f => [f.id, f.to, f.cascade]).sort(), [['level', false, true], ['xp', false, false]]);
  await app.post('/api/groups/apply', { token: preview.token }, s);
  assert.equal(policy(app, G1).features.xp, false); assert.equal(policy(app, G1).features.level, false);
  const auditRows = app.db.prepare('SELECT COUNT(*) n FROM activation_audit').get().n;
  for (const body of [
    { jid: G1, features: [{ id: 'inexistente', enabled: true }] },
    { jid: G1, features: [{ id: 'antispam', enabled: 'sim' }] },
    { jid: G1, features: [] },
    { jid: G1 },
    { jid: G1, features: new Array(21).fill({ id: 'antispam', enabled: true }) },
    { jid: G1, features: [{ id: 'antispam', enabled: true }], options: { antilink_mode: 'explodir' } },
    { jid: G1, features: [{ id: 'antispam', enabled: true }], options: { inactivity_days: 0 } },
    { jid: G1, features: [{ id: 'antispam', enabled: true }], options: { inactivity_days: 91 } },
    { jid: G1, features: [{ id: 'antispam', enabled: true }], options: { chave_solta: 1 } },
    { jid: UNKNOWN, features: [{ id: 'antispam', enabled: true }] },
  ]) {
    const res = await app.post('/api/groups/preview', body, s);
    assert.ok(res.status >= 400 && res.status < 500, JSON.stringify(body).slice(0, 90) + ' -> ' + res.status);
  }
  assert.equal(app.groups.pending(), 0, 'pedidos inválidos não deixam confirmações penduradas');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM activation_audit').get().n, auditRows);
});

test('LOBO SECURITY só pelo WhatsApp; opções e liga/desliga do bot por grupo usam os caminhos oficiais', async t => {
  const app = await setup(t);
  const s = await app.login();
  const before = JSON.stringify(policy(app, G1));
  const detail = (await app.get('/api/groups/detail?jid=' + encodeURIComponent(G1), s.cookie)).json();
  const securityId = detail.features.find(f => f.locked).id;
  const res = await app.post('/api/groups/preview', { jid: G1, features: [{ id: securityId, enabled: true }] }, s);
  assert.equal(res.status, 403); assert.equal(res.json().error, 'somente_whatsapp');
  assert.equal(JSON.stringify(policy(app, G1)), before);
  await app.change(s, { jid: G1, features: [{ id: 'antilink', enabled: true }], options: { antilink_mode: 'kick' } });
  assert.equal(policy(app, G1).options.antilink_mode, 'kick');
  const off = await app.change(s, { jid: G1, bot: false });
  assert.equal(off.apply.status, 200, off.apply.text);
  assert.equal(policy(app, G1).bot, false); assert.equal(policy(app, G2).bot, true);
  const same = await app.post('/api/groups/preview', { jid: G1, bot: false }, s);
  assert.equal(same.status, 409); assert.equal(same.json().error, 'sem_mudanca');
  const on = await app.change(s, { jid: G1, bot: true });
  assert.equal(on.apply.status, 200); assert.equal(policy(app, G1).bot, true);
});

test('rotas de escrita: login, CSRF, origem, formato, método, limite de taxa e erros internos mascarados', async t => {
  const app = await setup(t);
  const s = await app.login();
  const body = { jid: G1, features: [{ id: 'antispam', enabled: true }] };
  const json = { 'content-type': 'application/json', origin: `http://127.0.0.1:${app.port}` };
  const post = (headers) => request(app.port, { method: 'POST', url: '/api/groups/preview', body: JSON.stringify(body), headers });
  assert.equal((await post(json)).status, 401, 'sem sessão');
  assert.equal((await app.get('/api/groups')).status, 401);
  assert.equal((await app.get('/api/groups/detail?jid=' + encodeURIComponent(G1))).status, 401);
  assert.equal((await post({ ...json, cookie: s.cookie })).status, 403, 'sem CSRF');
  assert.equal((await post({ ...json, origin: 'http://evil.example', cookie: s.cookie, 'x-csrf-token': s.csrf })).status, 403, 'origem externa');
  assert.ok([400, 415].includes((await post({ ...json, 'content-type': 'text/plain', cookie: s.cookie, 'x-csrf-token': s.csrf })).status));
  assert.ok((await request(app.port, { url: '/api/groups/apply', headers: { cookie: s.cookie } })).status >= 400, 'apply não aceita GET');
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM activation_audit').get().n, 0);
  const boom = createGroups({ db: app.db, store: { get() { throw new Error('SQLITE_CORRUPT em /var/data/lobo.db'); }, update() {}, history() { return []; } }, now: () => app.clock.t, getBotAdmin: async () => true });
  await assert.rejects(boom.preview(body, { phone: OWNER, sessionId: 's' }));
  let limited = 0;
  for (let i = 0; i < 40; i++) { const r = await app.post('/api/groups/preview', body, s); if (r.status === 429) limited++; }
  assert.ok(limited > 0, 'o limite de escrita entrou em ação');
  assert.ok(app.groups.pending() <= 20, 'confirmações pendentes têm teto');
});

test('integridade: o painel só altera ativações/auditoria; economia, usuários e mensagens ficam intactos e o estado persiste no banco', async t => {
  const app = await setup(t);
  const s = await app.login();
  const before = snapshotOtherTables(app.db);
  await app.change(s, { jid: G1, features: [{ id: 'antispam', enabled: true }, { id: 'antilink', enabled: true }], options: { antilink_mode: 'warn' }, bot: false });
  await app.change(s, { jid: G1, bot: true });
  assert.deepEqual(snapshotOtherTables(app.db), before);
  assert.equal(app.db.pragma('integrity_check', { simple: true }), 'ok');
  const reloaded = createPolicyStore(app.db);
  assert.equal(reloaded.get(G1).features.antispam, true);
  assert.equal(reloaded.get(G1).options.antilink_mode, 'warn');
  assert.equal(reloaded.get(G2).features.antispam, false);
});

test('admin do bot: desconhecido nunca vira "sim", falha ou travamento não bloqueiam o painel, resultado fica 60 s em cache', async () => {
  let calls = 0; let mode = 'ok';
  const sock = { user: { id: '5500000000000:1@s.whatsapp.net' }, groupMetadata: async () => { calls++; if (mode === 'throw') throw new Error('x'); if (mode === 'hang') return new Promise(() => {}); return { participants: [{ id: '5500000000000@s.whatsapp.net', admin: 'admin' }] }; } };
  const clock = { t: 0 };
  const lookup = createBotAdminLookup({ getSocket: () => sock, now: () => clock.t, timeoutMs: 20 });
  const first = await lookup(G1); const again = await lookup(G1);
  assert.equal(calls, 1, 'cache evita consultar o WhatsApp a cada abertura');
  assert.equal(again, first); assert.ok(first === true || first === null);
  mode = 'throw'; clock.t += 61_000; assert.equal(await lookup(G2), null);
  mode = 'hang'; clock.t += 61_000; const started = Date.now(); assert.equal(await lookup(G1), null); assert.ok(Date.now() - started < 1000, 'timeout curto');
  assert.equal(await createBotAdminLookup({ getSocket: () => null, now: () => 0 })(G1), null, 'sem conexão = desconhecido');
});
