'use strict';
// Painel web (Fase 6): administração. Donos (mesmo armazenamento e regras do !donos, com código no WhatsApp), diagnóstico de
// atualização (somente leitura, UpdateService real) e backups do jogo (BackupManager real do módulo).
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const { createSettings } = require('../src/security/settings');
const ownersLib = require('../src/utils/owners');
const { UpdateService } = require('../src/updater/service');
const { createAuth } = require('../src/web/auth');
const { createAudit } = require('../src/web/audit');
const { createStatus } = require('../src/web/status');
const { createPanelServer } = require('../src/web/server');
const { createActions } = require('../src/web/actions');
const { createAdmin, MAX_REGISTERED } = require('../src/web/admin');
const { createPlugin } = require('../plugins/alcateia-rp');

const ROOT = '5511900000001';
const ENV_OWNER = '5511900000002';
const CREATOR = ownersLib.CREATOR.number;
const NEW_OWNER = '5521988887777';
const UA = 'teste/1.0';
const env = { BOT_OWNER: ROOT, BOT_OWNERS: ENV_OWNER };
const config = { get: key => env[key] };

function request(port, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ agent: false, host: '127.0.0.1', port, method, path: url, headers: { host: `127.0.0.1:${port}`, 'user-agent': UA, ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }); });
    });
    req.on('error', reject); if (body !== undefined) req.write(body); req.end();
  });
}

async function setup(t, { backups, updater, sendCode, licensed = () => true } = {}) {
  const raw = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  const db = createScopedDatabase(raw);
  const settings = createSettings(db);
  const clock = { t: Date.now() }; const now = () => clock.t;
  const owned = () => new Set([ROOT, ENV_OWNER, CREATOR, ...settings.get('owners', [])]);
  const auth = createAuth({ isOwner: p => owned().has(p), now, insecure: true });
  const audit = createAudit({ db: raw, now });
  const sent = []; const created = [];
  const fakeBackups = backups || { list: async () => ({ items: [{ name: 'lobo-game-2027.json', size: 2048, at: 1700000000000 }], total: 1, bytes: 2048, everyHours: 6 }), create: async () => { created.push(1); return { name: 'lobo-game-novo.json' }; } };
  const warnings = [];
  const admin = createAdmin({ owners: { config: () => config, settings: () => settings, lib: () => ownersLib }, updater: updater || { diagnostic: async () => ({ status: null, report: null }) }, backups: fakeBackups, now, logger: { warn: (...a) => warnings.push(a), error: (...a) => warnings.push(a) } });
  const actions = createActions({ domains: admin.domains, now, sendCode: sendCode === undefined ? async (phone, code, summary) => { sent.push({ phone, code, summary }); } : sendCode });
  const server = createPanelServer({ auth, audit, status: createStatus({ db, now }), admin, actions, allowHttp: true, now, licensed });
  const { port } = await server.start({ port: 0, host: '127.0.0.1' });
  t.after(() => { server.stop(); raw.close(); });
  const app = { raw, settings, auth, admin, actions, port, clock, sent, created, warnings };
  app.get = (url, cookie) => request(port, { url, headers: cookie ? { cookie } : {} });
  app.post = (url, payload, s) => request(port, { method: 'POST', url, body: JSON.stringify(payload ?? {}), headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, ...(s ? { cookie: s.cookie, 'x-csrf-token': s.csrf } : {}) } });
  app.login = async (phone = ROOT) => {
    const link = auth.issueLink(phone);
    const res = await app.post('/api/auth/exchange', { token: link.token });
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    return { cookie, csrf: (await app.get('/api/session', cookie)).json().csrf };
  };
  app.overview = async s => (await app.get('/api/admin', s.cookie)).json();
  // Fluxo crítico completo: revisão, código no WhatsApp, aplicação.
  app.critical = async (payload, s) => {
    const preview = await app.post('/api/actions/preview', payload, s);
    if (preview.status !== 200) return { preview };
    const code = app.sent.at(-1).code;
    return { preview, apply: await app.post('/api/actions/apply', { token: preview.json().token, code }, s) };
  };
  return app;
}

test('visão geral: donos com função e número mascarado, backups, e nenhum número completo', async t => {
  const app = await setup(t); const s = await app.login();
  const r = await app.overview(s);
  assert.equal(r.owners.canManage, true);
  assert.deepEqual(r.owners.owners.map(o => o.role), ['criador', 'principal', 'ambiente']);
  assert.ok(r.owners.owners.every(o => o.who.includes('•') && /^[a-f0-9]{16}$/.test(o.id) && o.removable === false));
  assert.deepEqual([r.backups.total, r.backups.bytes, r.backups.everyHours], [1, 2048, 6]);
  const raw = JSON.stringify(r);
  for (const n of [ROOT, ENV_OWNER, CREATOR]) assert.ok(!raw.includes(n), 'sem número completo: ' + n.slice(-4));
});

test('acesso: sem sessão 401 e dono removido perde o acesso na hora', async t => {
  const app = await setup(t);
  for (const url of ['/api/admin', '/api/admin/update']) assert.equal((await app.get(url)).status, 401, url);
  assert.equal((await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number: NEW_OWNER })).status, 401);
  app.settings.set('owners', [NEW_OWNER], ROOT, 'teste');
  const guest = await app.login(NEW_OWNER);
  assert.equal((await app.get('/api/admin', guest.cookie)).status, 200);
  app.settings.set('owners', [], ROOT, 'teste');
  assert.equal((await app.get('/api/admin', guest.cookie)).status, 401, 'removido pelo WhatsApp, perde o painel imediatamente');
});

test('sem licença ativa as ações do painel param (423): nenhum código é enviado e nada é gravado', async t => {
  let active = false;
  const app = await setup(t, { licensed: () => active });
  const s = await app.login();
  assert.equal((await app.get('/api/admin', s.cookie)).status, 200, 'a visão geral continua aberta');
  for (const url of ['/api/actions/preview', '/api/actions/apply']) {
    const res = await app.post(url, { domain: 'owners', action: 'add', number: NEW_OWNER }, s);
    assert.equal(res.status, 423, url);
    assert.equal(res.json().error, 'licenca');
  }
  assert.equal(app.sent.length, 0, 'nenhum código de confirmação sai pelo WhatsApp');
  assert.deepEqual(app.settings.get('owners', []), []);
  active = true;
  const { apply } = await app.critical({ domain: 'owners', action: 'add', number: NEW_OWNER }, s);
  assert.equal(apply.status, 200, apply.text);
});

test('cadastrar dono: revisão, código no WhatsApp, efeito no armazenamento do !donos e auditoria', async t => {
  const app = await setup(t); const s = await app.login();
  const preview = await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number: NEW_OWNER }, s);
  assert.equal(preview.status, 200, preview.text);
  const p = preview.json();
  assert.equal(p.needsCode, true); assert.equal(p.codeSent, true); assert.equal(p.summary.title, 'Cadastrar dono');
  assert.deepEqual(app.settings.get('owners', []), [], 'a revisão não grava nada: só depois do código');
  const apply = await app.post('/api/actions/apply', { token: p.token, code: app.sent.at(-1).code }, s);
  assert.equal(apply.status, 200, apply.text);
  assert.deepEqual(app.settings.get('owners', []), [NEW_OWNER]);
  assert.ok(!preview.text.includes(app.sent[0].code), 'o código não volta ao navegador');
  assert.ok(app.sent[0].summary.lines.join(' ').includes('•') && !app.sent[0].summary.lines.join(' ').includes(NEW_OWNER), 'resumo mascarado');
  assert.equal(app.auth.issueLink(NEW_OWNER) !== null, true, 'o novo dono já consegue pedir acesso');
  const rows = app.raw.prepare("SELECT action,details FROM security_audit WHERE action IN ('owners.adicionar','panel.action') ORDER BY id").all();
  assert.deepEqual(rows.map(r => r.action), ['owners.adicionar', 'panel.action'], 'o mesmo registro do !donos, mais o do painel');
  assert.ok(rows[1].details.includes('owners.add') && !rows[1].details.includes(NEW_OWNER), 'auditoria do painel sem número completo');
  const view = (await app.overview(s)).owners;
  assert.equal(view.registered, 1); assert.ok(view.owners.some(o => o.role === 'cadastrado' && o.removable));
});

test('código errado não cadastra e 3 erros bloqueiam a revisão', async t => {
  const app = await setup(t); const s = await app.login();
  const preview = await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number: NEW_OWNER }, s);
  const token = preview.json().token; const real = app.sent.at(-1).code;
  const wrong = real === '000000' ? '111111' : '000000';
  assert.equal((await app.post('/api/actions/apply', { token, code: wrong }, s)).status, 403);
  assert.equal((await app.post('/api/actions/apply', { token }, s)).status, 403, 'sem código também falha');
  const third = await app.post('/api/actions/apply', { token, code: wrong }, s);
  assert.equal(third.json().error, 'codigo_bloqueado');
  assert.equal((await app.post('/api/actions/apply', { token, code: real }, s)).status, 410, 'bloqueada: nem o código certo vale mais');
  assert.deepEqual(app.settings.get('owners', []), []);
});

test('sem WhatsApp para enviar o código, a operação não começa', async t => {
  const app = await setup(t, { sendCode: null }); const s = await app.login();
  assert.equal((await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number: NEW_OWNER }, s)).status, 503);
  const failing = await setup(t, { sendCode: async () => { throw new Error('Connection Closed'); } }); const s2 = await failing.login();
  assert.equal((await failing.post('/api/actions/preview', { domain: 'owners', action: 'add', number: NEW_OWNER }, s2)).status, 503);
  assert.deepEqual(failing.settings.get('owners', []), []);
});

test('remover dono cadastrado: a sessão dele cai na hora; donos do ambiente, principal e criador não saem', async t => {
  const app = await setup(t); const s = await app.login();
  app.settings.set('owners', [NEW_OWNER], ROOT, 'teste');
  const guest = await app.login(NEW_OWNER);
  const view = (await app.overview(s)).owners;
  const target = view.owners.find(o => o.role === 'cadastrado');
  const { apply } = await app.critical({ domain: 'owners', action: 'remove', owner: target.id }, s);
  assert.equal(apply.status, 200, apply.text);
  assert.deepEqual(app.settings.get('owners', []), []);
  assert.equal((await app.get('/api/admin', guest.cookie)).status, 401, 'a sessão do removido deixa de valer na hora');
  for (const role of ['criador', 'principal', 'ambiente']) {
    const row = view.owners.find(o => o.role === role);
    const r = await app.post('/api/actions/preview', { domain: 'owners', action: 'remove', owner: row.id }, s);
    assert.equal(r.status, 422, role); assert.equal(r.json().error, 'nao_removivel', role);
  }
  assert.equal((await app.post('/api/actions/preview', { domain: 'owners', action: 'remove', owner: 'ffffffffffffffff' }, s)).status, 404);
  assert.equal(app.sent.length, 1, 'recusas não enviam código');
});

test('quem não é dono principal nem criador não cadastra nem remove (igual ao !donos)', async t => {
  const app = await setup(t); const env = await app.login(ENV_OWNER);
  const view = (await app.overview(env)).owners;
  assert.equal(view.canManage, false); assert.ok(view.owners.every(o => o.removable === false));
  for (const body of [{ action: 'add', number: NEW_OWNER }, { action: 'remove', owner: 'ffffffffffffffff' }]) {
    const r = await app.post('/api/actions/preview', { domain: 'owners', ...body }, env);
    assert.equal(r.status, 403); assert.equal(r.json().error, 'somente_principal');
  }
  assert.equal(app.sent.length, 0);
  const creator = await app.login(CREATOR);
  assert.equal((await app.overview(creator)).owners.canManage, true, 'o criador gerencia donos');
});

test('a permissão de gerenciar donos é reconferida ao gravar, não só na revisão', async t => {
  const app = await setup(t); const s = await app.login();
  t.after(() => { env.BOT_OWNER = ROOT; });
  const preview = await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number: NEW_OWNER }, s);
  assert.equal(preview.status, 200, 'o dono principal consegue revisar');
  env.BOT_OWNER = ENV_OWNER; // a instalação passa a ter outro dono principal entre a revisão e a confirmação
  const apply = await app.post('/api/actions/apply', { token: preview.json().token, code: app.sent.at(-1).code }, s);
  assert.equal(apply.status, 403); assert.equal(apply.json().error, 'somente_principal');
  assert.deepEqual(app.settings.get('owners', []), [], 'nada foi gravado');
});

test('validação do número e dos limites', async t => {
  const app = await setup(t); const s = await app.login();
  for (const number of ['abc', '123', '5511 9999-9999x', '1'.repeat(16), '', null, 5511999999999, ['5511999999999'], { a: 1 }, '+55 11 99999-9999 99999']) {
    const r = await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number }, s);
    assert.equal(r.status, 400, JSON.stringify(number));
  }
  assert.equal((await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number: CREATOR }, s)).json().error, 'criador');
  for (const number of [ROOT, ENV_OWNER]) assert.equal((await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number }, s)).json().error, 'ja_dono');
  assert.equal((await app.post('/api/actions/preview', { domain: 'owners', action: 'sudo', number: NEW_OWNER }, s)).status, 400);
  assert.equal(app.sent.length, 0, 'pedido inválido não envia código');
  app.settings.set('owners', Array.from({ length: MAX_REGISTERED }, (_, i) => `55119100000${String(10 + i)}`), ROOT, 'teste');
  assert.equal((await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number: NEW_OWNER }, s)).json().error, 'limite');
  const crowded = (await app.overview(s)).owners;
  assert.equal(crowded.registered, MAX_REGISTERED);
});

test('número formatado é normalizado e a revisão perde a validade se a lista mudou', async t => {
  const app = await setup(t); const s = await app.login();
  const preview = await app.post('/api/actions/preview', { domain: 'owners', action: 'add', number: '+55 (21) 98888-7777' }, s);
  assert.equal(preview.status, 200, preview.text);
  const code = app.sent.at(-1).code;
  app.settings.set('owners', ['5531977776666'], ROOT, '!donos adicionar'); // mudou pelo WhatsApp depois da revisão
  const apply = await app.post('/api/actions/apply', { token: preview.json().token, code }, s);
  assert.equal(apply.status, 409); assert.equal(apply.json().error, 'configuracao_mudou');
  assert.deepEqual(app.settings.get('owners', []), ['5531977776666']);
  const again = await app.critical({ domain: 'owners', action: 'add', number: '+55 (21) 98888-7777' }, s);
  assert.equal(again.apply.status, 200); assert.deepEqual(app.settings.get('owners', []), ['5531977776666', NEW_OWNER]);
});

test('backup: revisão em duas etapas, intervalo mínimo e falha sem vazar o motivo do sistema', async t => {
  const app = await setup(t); const s = await app.login();
  const preview = await app.post('/api/actions/preview', { domain: 'backup', action: 'create' }, s);
  assert.equal(preview.status, 200, preview.text); assert.equal(preview.json().needsCode, false);
  assert.equal(app.created.length, 0, 'a simulação não cria nada');
  const apply = await app.post('/api/actions/apply', { token: preview.json().token }, s);
  assert.equal(apply.status, 200, apply.text); assert.equal(apply.json().result.name, 'lobo-game-novo.json'); assert.equal(app.created.length, 1);
  assert.equal((await app.post('/api/actions/preview', { domain: 'backup', action: 'create' }, s)).status, 429, 'cópias seguidas são recusadas');
  app.clock.t += 31_000;
  assert.equal((await app.post('/api/actions/preview', { domain: 'backup', action: 'create' }, s)).status, 200);
  assert.equal((await app.post('/api/actions/preview', { domain: 'backup', action: 'restore' }, s)).status, 400, 'não existe restauração pelo painel');
  const bad = await setup(t, { backups: { list: async () => ({ items: [], total: 0, bytes: 0 }), create: async () => { throw new Error("ENOSPC: no space left on device, open '/segredo/storage/x.json'"); } } });
  const s2 = await bad.login();
  const p2 = await bad.post('/api/actions/preview', { domain: 'backup', action: 'create' }, s2);
  const a2 = await bad.post('/api/actions/apply', { token: p2.json().token }, s2);
  assert.equal(a2.status, 500); assert.ok(!a2.text.includes('/segredo') && !a2.text.includes('ENOSPC'), 'o motivo bruto do sistema não chega à tela');
  assert.equal(bad.warnings.length, 1, 'mas fica no log do bot');
  assert.equal((await bad.post('/api/actions/preview', { domain: 'backup', action: 'create' }, s2)).status, 200, 'falhou: pode tentar de novo na hora');
});

test('atualização: só campos conhecidos, textos limitados, sem HTML executável e sem campos extras', async t => {
  const updater = { diagnostic: async () => ({
    status: { version: '1.2.3', node: '22.1.0', baileys: '7.0.0', active: false, needsRestart: false, commitPending: true, installedSha: 'a'.repeat(40), runningSha: 'b'.repeat(40), health: null, segredo: 'TOKEN-XYZ' },
    remote: 'c'.repeat(40),
    report: { at: '2027-01-15T10:00:00.000Z', action: 'bot', ok: false, durationMs: 4200, stage: 'tests', code: 'TESTS_FAILED', detail: 'd'.repeat(500), reason: 'x'.repeat(900) + '<script>alert(1)</script>', installedBefore: 'a'.repeat(40), target: 'c'.repeat(40), node: '22.1.0', platform: 'linux-x64', memoryMb: 1024,
      tests: ['a.test.js', 'b.test.js'], testDetails: [{ file: 'a.test.js', line: 10, name: 'falha', message: 'm'.repeat(500), extra: 'x' }], testsUnfinished: ['c.test.js'], token: 'TOKEN-XYZ', backup: '/home/user/backups/x' },
    error: { at: '2027-01-15', code: 'E', reason: 'ruim', stack: 'pilha com /home/user' }, rollback: { at: 1700000000000, reason: 'voltou', sha: 'd'.repeat(40) },
  }) };
  const app = await setup(t, { updater }); const s = await app.login();
  const u = (await app.get('/api/admin/update', s.cookie)).json();
  assert.equal(u.available, true); assert.deepEqual([u.status.installed, u.status.running, u.remote], ['aaaaaaa', 'bbbbbbb', 'ccccccc']);
  assert.equal(u.status.commitPending, true); assert.equal(u.last.ok, false); assert.equal(u.last.reason.length, 400);
  assert.equal(u.last.failures[0].message.length, 200); assert.deepEqual(u.last.tests, ['a.test.js', 'b.test.js']);
  assert.equal(u.last.detail.length, 200, 'o detalhe do erro sem código chega à tela, limitado a 200 caracteres');
  assert.equal(u.rollback.reason, 'voltou');
  const raw = JSON.stringify(u);
  for (const leak of ['TOKEN-XYZ', '/home/user', 'pilha', 'segredo', 'extra']) assert.ok(!raw.includes(leak), leak);
  const broken = await setup(t, { updater: { diagnostic: async () => { throw new Error('GitHub fora do ar /home/user'); } } });
  const s2 = await broken.login();
  const r = await broken.get('/api/admin/update', s2.cookie);
  assert.equal(r.status, 200); assert.deepEqual(r.json(), { available: false });
});

test('atualização com o UpdateService real: lê o relatório do disco e consulta o GitHub com limite de tempo', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-panel-update-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'updates'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '9.9.9', dependencies: {} }));
  fs.writeFileSync(path.join(root, 'updates/state.json'), JSON.stringify({ sha: 'e'.repeat(40) }));
  fs.writeFileSync(path.join(root, 'updates/last-report.json'), JSON.stringify({ at: '2027-01-15T10:00:00.000Z', action: 'bot', ok: true, durationMs: 1500, installedBefore: 'f'.repeat(40), target: 'e'.repeat(40), node: '22.0.0', platform: 'linux-x64', memoryMb: 512 }));
  const service = new UpdateService({ root, head: async () => 'e'.repeat(40), bootSha: 'e'.repeat(40), logger: { warn() {} } });
  const app = await setup(t, { updater: service }); const s = await app.login();
  const u = (await app.get('/api/admin/update', s.cookie)).json();
  assert.equal(u.available, true); assert.equal(u.status.version, '9.9.9'); assert.deepEqual([u.status.installed, u.status.running, u.remote], ['eeeeeee', 'eeeeeee', 'eeeeeee']);
  assert.equal(u.status.commitPending, false); assert.equal(u.last.ok, true); assert.equal(u.last.from, 'fffffff');
});

test('backups com o plugin real: cria pelo BackupManager do módulo e lista só os arquivos do jogo', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-panel-backup-'));
  const mods = Object.assign({}, ...await Promise.all(['store.js', 'game/service.js', 'game/commands.js', 'identity.js', 'messages.js', 'game/backup.js', 'game/validation.js', 'game/rate-limit.js', 'game/players.js', 'game/war.js', 'game/war-messages.js', 'game/clans.js']
    .map(file => import(pathToFileURL(path.join(__dirname, '../addons/alcateia/src', file)).href))));
  const plugin = createPlugin({ root, warInterval: 0, loadModules: async () => mods,
    loadUpstream: () => ({ registry: new Map(), register() {}, config, db: { getUser: () => undefined, getGroup: () => ({}), isBotAdmin: () => false }, logger: { warn() {}, error() {} } }) });
  t.after(async () => { await plugin.onUnload(); await plugin.drain(); fs.rmSync(root, { recursive: true, force: true }); });
  assert.deepEqual((await plugin.panelBackups()).items, [], 'pasta ainda inexistente: lista vazia, sem erro');
  const made = await plugin.panelBackup();
  assert.match(made.name, /^lobo-game-.*\.json$/); assert.ok(!made.name.includes(path.sep));
  fs.writeFileSync(path.join(root, 'storage/alcateia/backups/outro-arquivo.txt'), 'x');
  fs.writeFileSync(path.join(root, 'storage/alcateia/backups/lobo-game-x.json.tmp'), 'x');
  const list = await plugin.panelBackups();
  assert.equal(list.total, 1); assert.equal(list.items[0].name, made.name); assert.ok(list.items[0].size > 0 && list.everyHours === 6);
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'storage/alcateia/backups', made.name), 'utf8'));
  assert.equal(saved.version, 1); assert.ok(saved.data && !('credentials' in saved.data), 'a cópia só leva os dados do jogo');
});

test('interface: tela de administração existe, usa os domínios certos e não injeta HTML', () => {
  const js = fs.readFileSync(path.join(__dirname, '../src/web/ui/app.js.txt'), 'utf8');
  assert.match(js, /admin: \['Administração'/); assert.match(js, /\/api\/admin\/update/); assert.match(js, /domain: 'owners'/); assert.match(js, /domain: 'backup'/);
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(js));
  assert.match(js, /Restaurar não é feito pelo painel/, 'a tela diz o que não existe, em vez de um botão que finge');
});
