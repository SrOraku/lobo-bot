'use strict';
// Painel web (Fase 4): economia (WoK coin). Leitura sobre as tabelas reais do bot (carteiras globais + partições por grupo) e
// emissão de WoK como operação CRÍTICA: código de 6 dígitos no WhatsApp do dono, usando a regra real do !doarwok (applyDonation).
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const net = require('node:net');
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
const { createEconomy, MAX_AMOUNT } = require('../src/web/economy');
const web = require('../src/web');

const OWNER = '5543999999999';
const OTHER = '5511988887777';
const UA = 'teste/1.0';
const G1 = '120363000000000001@g.us';
const G2 = '120363000000000002@g.us';
const OUTRO = '120363000000000009@g.us';
const P1 = '5511900000001@s.whatsapp.net';
const P2 = '5511900000002@s.whatsapp.net';
const P3 = '5511900000003@s.whatsapp.net';
const L1 = '123456789012345@lid';

function request(port, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ agent: false, host: '127.0.0.1', port, method, path: url, headers: { host: `127.0.0.1:${port}`, 'user-agent': UA, ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }); });
    });
    req.on('error', reject); if (body !== undefined) req.write(body); req.end();
  });
}

function seed(raw, db) {
  for (const [jid, name] of [[G1, 'Matilha Alfa'], [G2, 'Matilha Beta']]) raw.prepare('INSERT INTO groups(jid,name) VALUES (?,?)').run(jid, name);
  const wallet = raw.prepare('INSERT INTO universal_wallets(chat_jid,wallet_jid,balance) VALUES (?,?,?)');
  const alias = raw.prepare('INSERT INTO universal_wallet_aliases(chat_jid,user_jid,wallet_jid) VALUES (?,?,?)');
  for (const [chat, jid, balance] of [[G1, P1, 1500], [G1, P2, 300], [G1, L1, 900], [G1, P3, 0], [G2, P1, 50], [OUTRO, P1, 77]]) { wallet.run(chat, jid, balance); alias.run(chat, jid, jid); }
  context.run(G1, () => {
    const user = db.prepare('INSERT INTO users(jid,name,gold,level,xp,wins,losses,banned,muted,premium) VALUES (?,?,?,?,?,?,?,?,?,?)');
    user.run(P1, 'Alfa', 1500, 7, 900, 12, 3, 0, 0, 1); user.run(P2, 'Beta\u0007 <b>x</b>', 300, 2, 100, 1, 4, 0, 1, 0); user.run(L1, 'Gama', 900, 4, 300, 5, 5, 0, 0, 0); user.run(P3, 'Banido', 0, 1, 0, 0, 0, 1, 0, 0);
    db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES (?,?,?,?)').run(P1, P2, 120, 'transferência');
  });
  raw.prepare("INSERT INTO universal_currency_audit(chat_jid,action,user_jid,amount) VALUES (?,?,?,?)").run(G1, 'movement', P1, 250);
  raw.prepare("INSERT INTO universal_currency_audit(chat_jid,action,user_jid,amount) VALUES (?,?,?,?)").run(G2, 'movement', P1, 5);
  raw.prepare("INSERT INTO security_audit(chat_jid,actor,action,details) VALUES (?,?,?,?)").run(G1, OWNER, 'wok.issue', JSON.stringify({ actor: OWNER + '@s.whatsapp.net', target: P1, amount: 500, before: 1000, after: 1500, at: 1 }));
}

async function setup(t, { sendCode, issue } = {}) {
  const raw = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  const db = createScopedDatabase(raw);
  seed(raw, db);
  const store = createPolicyStore(raw);
  const clock = { t: Date.now() }; const now = () => clock.t;
  const owners = new Set([OWNER, OTHER]);
  const auth = createAuth({ isOwner: p => owners.has(p), now, insecure: true });
  const audit = createAudit({ db: raw, now });
  const groups = createGroups({ db, store, now, getBotAdmin: async () => true });
  const sent = []; const issued = []; const games = {};
  // A emissão de verdade passa por applyDonation (dono, limites, idempotência); aqui só o jogo e a carteira são simulados.
  const realIssue = async (request) => {
    issued.push(request);
    const game = games[request.chat] ||= { players: {} };
    const result = applyDonation(game, request, [OWNER], { prepareTarget: (g, target) => g.players[target] ||= { jid: target, coins: raw.prepare('SELECT balance FROM universal_wallets WHERE chat_jid=? AND wallet_jid=?').get(request.chat, target).balance } });
    raw.prepare('UPDATE universal_wallets SET balance=? WHERE chat_jid=? AND wallet_jid=?').run(result.after, request.chat, target(request));
    return result;
  };
  const target = (request) => request.target;
  const economy = createEconomy({ db, checkGroup: groups.checkGroup, issue: issue ? async (r) => { issued.push(r); return issue(r); } : realIssue });
  const actions = createActions({ domains: economy.domains, now, sendCode: sendCode === undefined ? async (phone, code, summary) => { sent.push({ phone, code, summary }); } : sendCode });
  const server = createPanelServer({ auth, audit, status: createStatus({ db, now }), groups, economy, actions, allowHttp: true, now });
  const { port } = await server.start({ port: 0, host: '127.0.0.1' });
  t.after(() => { server.stop(); raw.close(); });
  const app = { raw, db, auth, audit, economy, actions, port, owners, clock, sent, issued, games };
  app.get = (url, cookie) => request(port, { url, headers: cookie ? { cookie } : {} });
  app.post = (url, payload, s) => request(port, { method: 'POST', url, body: JSON.stringify(payload ?? {}), headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, ...(s ? { cookie: s.cookie, 'x-csrf-token': s.csrf } : {}) } });
  app.login = async (phone = OWNER) => {
    const link = auth.issueLink(phone);
    const res = await app.post('/api/auth/exchange', { token: link.token });
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    return { cookie, csrf: (await app.get('/api/session', cookie)).json().csrf };
  };
  app.overview = async (jid, s) => (await app.get('/api/groups/economy?jid=' + encodeURIComponent(jid), s.cookie)).json();
  app.idOf = (jid, wallet) => economy.opaqueWallet(jid, wallet);
  app.balance = (jid, wallet) => raw.prepare('SELECT balance FROM universal_wallets WHERE chat_jid=? AND wallet_jid=?').get(jid, wallet).balance;
  return app;
}
const issueBody = (app, extra = {}) => ({ domain: 'wok', jid: G1, action: 'issue', user: app.idOf(G1, P2), amount: 500, ...extra });

test('leitura: ranking, estatísticas e histórico do grupo vêm das carteiras reais, sem números completos', async t => {
  const app = await setup(t); const s = await app.login();
  const view = await app.overview(G1, s);
  assert.deepEqual(view.stats, { wallets: 4, supply: 2700, richest: 1500, average: 675 });
  assert.deepEqual(view.ranking.map(r => [r.position, r.balance, r.name]), [[1, 1500, 'Alfa'], [2, 900, 'Gama'], [3, 300, 'Beta  <b>x</b>'], [4, 0, 'Banido']], 'ordenado por saldo; controle removido do nome');
  assert.equal(view.ranking[0].sharePercent, 55.6); assert.equal(view.ranking[0].level, 7); assert.deepEqual([view.ranking[0].wins, view.ranking[0].losses], [12, 3]); assert.equal(view.ranking[0].premium, true);
  assert.equal(view.ranking[2].muted, true);
  assert.deepEqual(view.ranking.map(r => r.canIssue), [true, false, true, false], 'sem número verificado (@lid) ou banido não recebem emissão pelo painel');
  assert.ok(view.ranking.every(r => /^[a-f0-9]{16}$/.test(r.id) && r.who.includes('•')));
  assert.deepEqual(view.transactions.map(x => [x.amount, x.reason]), [[120, 'transferência']]);
  assert.deepEqual(view.movements.map(m => [m.action, m.amount]), [['movement', 250]], 'só os movimentos deste grupo');
  assert.deepEqual(view.issuances.map(i => [i.amount, i.after]), [[500, 1500]]);
  assert.equal(view.maxIssue, MAX_AMOUNT);
  // Saúde da economia (Fase 2 do ecossistema): agregados do mesmo grupo, dentro da mesma resposta sem números completos.
  assert.deepEqual([view.health.supply, view.health.wallets, view.health.median, view.health.topCount, view.health.topShare], [2700, 4, 600, 1, 56]);
  assert.ok(Array.isArray(view.health.signals) && view.health.flows && view.health.market);
  const raw = JSON.stringify(view);
  assert.ok(!raw.includes('@s.whatsapp.net') && !raw.includes('@lid') && !raw.includes('5511900000001') && !raw.includes(OWNER), 'nenhum número completo na resposta');
  const g2 = await app.overview(G2, s);
  assert.deepEqual(g2.stats, { wallets: 1, supply: 50, richest: 50, average: 50 }); assert.deepEqual(g2.ranking.map(r => r.name), [null], 'o jogador do G2 não herda o perfil do G1');
  assert.deepEqual(g2.transactions, []); assert.deepEqual(g2.issuances, []);
  assert.equal(g2.health.supply, 50, 'a saúde de cada grupo usa só as carteiras dele');
});

test('resumo global: por grupo conhecido, e o resto agrupado sem expor identificadores', async t => {
  const app = await setup(t); const s = await app.login();
  const r = (await app.get('/api/economy', s.cookie)).json();
  assert.deepEqual(r.totals, { wallets: 5, supply: 2750, groups: 2 });
  assert.deepEqual(r.groups.map(g => [g.name, g.wallets, g.supply, g.richest]), [['Matilha Alfa', 4, 2700, 1500], ['Matilha Beta', 1, 50, 50]]);
  assert.deepEqual(r.others, { chats: 1, wallets: 1, supply: 77 });
  assert.ok(!JSON.stringify(r).includes(OUTRO), 'conversa fora dos grupos registrados não aparece pelo identificador');
});

test('acesso à economia: sem sessão 401, grupo desconhecido 404, dono removido perde o acesso na hora', async t => {
  const app = await setup(t); const s = await app.login();
  assert.equal((await app.get('/api/economy')).status, 401);
  assert.equal((await app.get('/api/groups/economy?jid=' + encodeURIComponent(G1))).status, 401);
  for (const bad of ['120363999999999999@g.us', 'x', '', "1@g.us' OR 1=1 --"]) assert.ok([400, 404].includes((await app.get('/api/groups/economy?jid=' + encodeURIComponent(bad), s.cookie)).status), bad);
  app.owners.delete(OWNER);
  assert.equal((await app.get('/api/economy', s.cookie)).status, 401);
});

test('emitir WoK: revisão não grava nem emite; o código chega ao WhatsApp do dono e só com ele a emissão acontece', async t => {
  const app = await setup(t); const s = await app.login();
  const preview = await app.post('/api/actions/preview', issueBody(app), s);
  assert.equal(preview.status, 200);
  const p = preview.json();
  assert.equal(p.needsCode, true); assert.equal(p.codeSent, true);
  assert.equal(p.summary.title, 'Emitir WoK coin'); assert.ok(p.summary.lines.some(l => l.includes('+500')) && p.summary.lines.some(l => l.includes('300') && l.includes('800')));
  assert.ok(p.summary.warnings.some(w => /crítica/.test(w)));
  assert.equal(app.sent.length, 1); assert.equal(app.sent[0].phone, OWNER); assert.match(app.sent[0].code, /^\d{6}$/);
  assert.ok(!JSON.stringify({ ...p, token: '' }).includes(app.sent[0].code), 'o código só vai pelo WhatsApp');
  assert.deepEqual(app.issued, [], 'revisar não emite'); assert.equal(app.balance(G1, P2), 300);
  // Sem código, com código errado ou mal formado: nada acontece.
  for (const body of [{}, { code: '' }, { code: '12345' }, { code: 'abcdef' }, { code: 123456 }, { code: app.sent[0].code === '000000' ? '111111' : '000000' }]) {
    const res = await app.post('/api/actions/apply', { token: p.token, ...body }, s);
    assert.equal(res.status, 403, JSON.stringify(body)); assert.ok(['codigo_incorreto', 'codigo_bloqueado'].includes(res.json().error));
    if (res.json().error === 'codigo_bloqueado') break;
  }
  assert.deepEqual(app.issued, []); assert.equal(app.balance(G1, P2), 300);
});

test('emitir WoK: com o código certo usa a regra real do !doarwok e fica auditado', async t => {
  const app = await setup(t); const s = await app.login();
  const p = (await app.post('/api/actions/preview', issueBody(app), s)).json();
  const res = await app.post('/api/actions/apply', { token: p.token, code: app.sent[0].code }, s);
  assert.equal(res.status, 200); assert.deepEqual(res.json().result, { amount: 500, after: 800, duplicate: false });
  assert.equal(app.issued.length, 1);
  const request = app.issued[0];
  assert.deepEqual([request.chat, request.actor, request.target, request.amount, request.source], [G1, OWNER + '@s.whatsapp.net', P2, 500, 'doarwok']);
  assert.match(request.event, /^panel:[0-9a-f-]{36}$/); assert.ok(request.targetAliases.includes(P2)); assert.equal(request.targetName, 'Beta  <b>x</b>');
  assert.equal(app.balance(G1, P2), 800); assert.equal(app.balance(G1, P1), 1500, 'só a carteira escolhida mudou'); assert.equal(app.balance(G2, P1), 50, 'nem outro grupo');
  assert.equal(Object.keys(app.games[G1].donations).length, 1); assert.ok(Object.keys(app.games[G1].donations)[0].startsWith(OWNER + '@s.whatsapp.net:panel:'));
  const audit = app.raw.prepare("SELECT details FROM security_audit WHERE action='panel.action'").all();
  assert.equal(audit.length, 1); assert.match(audit[0].details, /economia/); assert.ok(!audit[0].details.includes(OWNER) && !audit[0].details.includes('5511900000002'));
  assert.equal((await app.post('/api/actions/apply', { token: p.token, code: app.sent[0].code }, s)).status, 410, 'uso único: não emite duas vezes');
  assert.equal(app.issued.length, 1);
  assert.equal((await app.overview(G1, s)).ranking.find(r => r.name?.startsWith('Beta')).balance, 800, 'a tela passa a mostrar o saldo novo');
});

test('emitir WoK: 3 códigos errados bloqueiam a revisão, mesmo com o código certo depois', async t => {
  const app = await setup(t); const s = await app.login();
  const p = (await app.post('/api/actions/preview', issueBody(app), s)).json();
  const wrong = app.sent[0].code === '000000' ? '111111' : '000000';
  const results = []; for (let i = 0; i < 3; i++) results.push((await app.post('/api/actions/apply', { token: p.token, code: wrong }, s)).json().error);
  assert.deepEqual(results, ['codigo_incorreto', 'codigo_incorreto', 'codigo_bloqueado']);
  assert.equal((await app.post('/api/actions/apply', { token: p.token, code: app.sent[0].code }, s)).status, 410);
  assert.deepEqual(app.issued, []); assert.equal(app.balance(G1, P2), 300);
});

test('emitir WoK: outra sessão, outro dono ou código de outra revisão não confirmam', async t => {
  const app = await setup(t); const s = await app.login(); const s2 = await app.login(); const o = await app.login(OTHER);
  const a = (await app.post('/api/actions/preview', issueBody(app), s)).json(); const first = app.sent[0].code;
  assert.equal((await app.post('/api/actions/apply', { token: a.token, code: first }, s2)).status, 410, 'outra sessão do mesmo dono');
  assert.equal((await app.post('/api/actions/apply', { token: a.token, code: first }, o)).status, 410, 'outro dono');
  assert.deepEqual(app.issued, []);
  const b = (await app.post('/api/actions/preview', issueBody(app, { amount: 1 }), s)).json();
  if (app.sent[1].code !== first) assert.equal((await app.post('/api/actions/apply', { token: b.token, code: first }, s)).json().error, 'codigo_incorreto');
  assert.deepEqual(app.issued, []);
});

test('emitir WoK: pedidos inválidos são recusados antes de enviar qualquer código', async t => {
  const app = await setup(t); const s = await app.login(); const s2 = await app.login(); const s3 = await app.login();
  const cases = [
    [issueBody(app, { amount: 0 }), 400], [issueBody(app, { amount: MAX_AMOUNT + 1 }), 400], [issueBody(app, { amount: 1.5 }), 400], [issueBody(app, { amount: '10' }), 400], [issueBody(app, { amount: -5 }), 400],
    [issueBody(app, { amount: null }), 400], [issueBody(app, { amount: undefined }), 400], [issueBody(app, { amount: Number.MAX_SAFE_INTEGER }), 400],
    [issueBody(app, { action: 'remove' }), 400], [issueBody(app, { user: 'zzzz' }), 404], [issueBody(app, { user: '' }), 404], [issueBody(app, { user: null }), 404], [issueBody(app, { user: P2 }), 404],
    [issueBody(app, { jid: G2 }), 404], [issueBody(app, { jid: 'lixo' }), 400], [issueBody(app, { jid: '120363999999999999@g.us' }), 404],
    [issueBody(app, { user: app.idOf(G1, L1) }), 422], [issueBody(app, { user: app.idOf(G1, P3) }), 422],
  ];
  const sessions = [s, s2, s3]; let i = 0;
  for (const [body, status] of cases) {
    if (i && i % 25 === 0) sessions.push(await app.login());
    const res = await app.post('/api/actions/preview', body, sessions[Math.min(Math.floor(i++ / 10), sessions.length - 1)]);
    assert.equal(res.status, status, JSON.stringify(body) + ' → ' + res.text);
  }
  assert.deepEqual(app.sent, [], 'nenhum código enviado para pedido inválido');
  assert.deepEqual(app.issued, []);
  const lid = await app.post('/api/actions/preview', issueBody(app, { user: app.idOf(G1, L1) }), await app.login());
  assert.equal(lid.json().error, 'sem_numero'); assert.match(lid.json().message, /!doarwok/);
  assert.equal((await app.post('/api/actions/preview', issueBody(app, { user: app.idOf(G1, P3) }), await app.login())).json().error, 'banido');
});

test('emitir WoK: se o saldo mudou depois da revisão, nada é emitido', async t => {
  const app = await setup(t); const s = await app.login();
  const p = (await app.post('/api/actions/preview', issueBody(app), s)).json();
  app.raw.prepare('UPDATE universal_wallets SET balance=balance+10 WHERE chat_jid=? AND wallet_jid=?').run(G1, P2);   // alguém jogou nesse meio tempo
  const res = await app.post('/api/actions/apply', { token: p.token, code: app.sent[0].code }, s);
  assert.equal(res.status, 409); assert.equal(res.json().error, 'configuracao_mudou');
  assert.deepEqual(app.issued, []); assert.equal(app.balance(G1, P2), 310);
});

test('emitir WoK: a regra do jogo manda (dono, limite, saldo seguro) e falhas internas não vazam', async t => {
  // 1) O dono configurado no bot não inclui quem está no painel → applyDonation recusa com a mensagem oficial.
  const recusa = await setup(t, { issue: async () => { throw Object.assign(new Error('Somente donos cadastrados podem emitir WoK coin.'), { code: 'WOK_ISSUE_INVALID' }); } });
  const s = await recusa.login();
  const p = (await recusa.post('/api/actions/preview', issueBody(recusa), s)).json();
  const res = await recusa.post('/api/actions/apply', { token: p.token, code: recusa.sent[0].code }, s);
  assert.equal(res.status, 422); assert.equal(res.json().message, 'Somente donos cadastrados podem emitir WoK coin.');
  // 2) Erro inesperado: mensagem genérica, sem o texto original.
  const quebra = await setup(t, { issue: async () => { throw new Error('SQLITE_BUSY: database is locked em /srv/lobo/data/lobo.db token=abc'); } });
  const s2 = await quebra.login();
  const q = (await quebra.post('/api/actions/preview', issueBody(quebra), s2)).json();
  const bad = await quebra.post('/api/actions/apply', { token: q.token, code: quebra.sent[0].code }, s2);
  assert.equal(bad.status, 500); assert.equal(bad.json().error, 'falha_interna'); assert.ok(!/SQLITE|lobo\.db|token/.test(bad.text));
  // 3) Dono que não está na lista do jogo (simulado pelo applyDonation real): nenhuma emissão parcial.
  const real = await setup(t); real.owners.add('5500000000000');
  const s3 = await real.login('5500000000000');
  const r = (await real.post('/api/actions/preview', issueBody(real), s3)).json();
  const out = await real.post('/api/actions/apply', { token: r.token, code: real.sent[0].code }, s3);
  assert.equal(out.status, 422); assert.match(out.json().message, /donos cadastrados/);
  assert.equal(real.balance(G1, P2), 300, 'nada creditado');
});

test('emitir WoK: sem WhatsApp para entregar o código, a operação não começa', async t => {
  const falha = await setup(t, { sendCode: async () => { throw new Error('socket fechado com 5543999999999'); } });
  const s = await falha.login();
  const res = await falha.post('/api/actions/preview', issueBody(falha), s);
  assert.equal(res.status, 503); assert.equal(res.json().error, 'codigo_indisponivel'); assert.ok(!res.text.includes('5543999999999'));
  assert.equal(falha.actions.pending(), 0); assert.deepEqual(falha.issued, []);
  const semEnvio = await setup(t, { sendCode: null });
  assert.equal((await semEnvio.post('/api/actions/preview', issueBody(semEnvio), await semEnvio.login())).status, 503);
});

// ───────── ligação real com o WhatsApp (index.js): o código sai pelo socket do bot para o privado do dono ─────────
async function freePort() { return new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); }); }
const quiet = { info() {}, warn() {}, error() {} };

test('ligação com o bot: o código vai pelo socket para o privado do dono; sem socket, a operação é recusada', async t => {
  await web.stop();
  const raw = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  const db = createScopedDatabase(raw); seed(raw, db);
  const port = await freePort();
  const messages = [];
  const sock = { ev: { on() {}, off() {} }, sendMessage: async (jid, content) => { messages.push({ jid, text: content.text }); } };
  const issued = [];
  const deps = { env: { PANEL_PORT: String(port), PANEL_HOST: '127.0.0.1', PANEL_PUBLIC_URL: `http://127.0.0.1:${port}`, PANEL_ALLOW_HTTP: '1' }, logger: quiet, db, store: createPolicyStore(raw), isOwner: p => p === OWNER, updater: null,
    issueWok: async (r) => { issued.push(r); return { amount: r.amount, after: 800, duplicate: false }; } };
  t.after(async () => { await web.stop(); raw.close(); });
  const instance = web.attach(sock, deps); await instance.starting;
  const link = instance.auth.issueLink(OWNER);
  const login = await request(port, { method: 'POST', url: '/api/auth/exchange', body: JSON.stringify({ token: link.token }), headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` } });
  const cookie = login.headers['set-cookie'][0].split(';')[0];
  const csrf = JSON.parse((await request(port, { url: '/api/session', headers: { cookie } })).text).csrf;
  const post = (url, payload) => request(port, { method: 'POST', url, body: JSON.stringify(payload), headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, cookie, 'x-csrf-token': csrf } });
  const body = { domain: 'wok', jid: G1, action: 'issue', user: instance.economy.opaqueWallet(G1, P2), amount: 250 };
  const preview = await post('/api/actions/preview', body);
  assert.equal(preview.status, 200, preview.text);
  assert.equal(messages.length, 1); assert.equal(messages[0].jid, OWNER + '@s.whatsapp.net');
  const code = /\*(\d{6})\*/.exec(messages[0].text)?.[1]; assert.ok(code, 'o texto traz o código de 6 dígitos');
  assert.match(messages[0].text, /Emitir WoK coin/); assert.match(messages[0].text, /\+250/); assert.match(messages[0].text, /!painel sair/);
  assert.ok(!messages[0].text.includes(OWNER) && !messages[0].text.includes('5511900000002'), 'a mensagem não repete números completos');
  assert.ok(!preview.text.includes(code), 'o código não volta ao navegador');
  const apply = await post('/api/actions/apply', { token: preview.json().token, code });
  assert.equal(apply.status, 200, apply.text); assert.equal(issued.length, 1); assert.equal(issued[0].amount, 250);
  // WhatsApp que não aceita a mensagem (ou que demora demais): operação recusada, nada pendente.
  sock.sendMessage = async () => { throw new Error('Connection Closed'); };
  assert.equal((await post('/api/actions/preview', body)).status, 503);
  assert.equal(issued.length, 1);
  assert.equal(instance.actions.pending(), 0);
});

test('texto do código: traz o essencial e limita o tamanho', () => {
  const text = web.confirmationText('123456', { title: 'Emitir WoK coin', lines: ['a', 'b', 'c', 'd', 'e', 'x'.repeat(500)] });
  assert.ok(text.includes('*123456*') && text.includes('Emitir WoK coin')); assert.ok(!text.includes('• e'), 'no máximo 4 linhas do resumo');
  assert.ok(text.length < 700);
  assert.ok(web.confirmationText('000000').includes('Operação'), 'sem resumo ainda produz uma mensagem válida');
});

test('interface: cartões de resumo usam a grade e o botão desativado tem estilo', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const js = fs.readFileSync(path.join(__dirname, '../src/web/ui/app.js.txt'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../src/web/ui/app.css.txt'), 'utf8');
  // `.stats` só define colunas: sem a classe `grid` (display:grid) os cartões empilham em vez de formar linhas.
  const bare = [...js.matchAll(/class: '([^']*\bstats\b[^']*)'/g)].map(m => m[1]).filter(value => !/\bgrid\b/.test(value));
  assert.deepEqual(bare, [], 'todo bloco .stats precisa da classe grid');
  assert.match(css, /\.btn:disabled\s*\{[^}]*opacity/, 'botão bloqueado (sem número verificado/banido) não pode parecer clicável');
});
