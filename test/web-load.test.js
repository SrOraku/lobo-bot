'use strict';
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
