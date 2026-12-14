'use strict';
// Painel web (Fase 3): respostas automáticas, avisos e proteções por grupo + a estrutura genérica de ações (actions.js).
// Usa os serviços REAIS do bot (automation/responses, moderation/warnings, security/groups/store) sobre o banco escopado real
// (isolation/sqlite), que é como o bot grava de verdade as tabelas particionadas por grupo.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { createPolicyStore } = require('../src/activations/store');
const { createManager } = require('../src/activations/manager');
const { createResponses } = require('../src/automation/responses');
const { createWarningStore } = require('../src/moderation/warnings');
const { createSecurityStore } = require('../src/security/groups/store');
const { createAuth } = require('../src/web/auth');
const { createAudit } = require('../src/web/audit');
const { createStatus } = require('../src/web/status');
const { createPanelServer } = require('../src/web/server');
const { createGroups } = require('../src/web/groups');
const { createAutomation, MAX_RULES } = require('../src/web/automation');
const { createActions } = require('../src/web/actions');
const { PanelError } = require('../src/web/errors');

const OWNER = '5543999999999';
const OTHER = '5511988887777';
const UA = 'teste/1.0';
const G1 = '120363000000000001@g.us';
const G2 = '120363000000000002@g.us';
const UNKNOWN = '120363999999999999@g.us';
const M1 = '5511900000001@s.whatsapp.net';
const M2 = '5511900000002@s.whatsapp.net';

function request(port, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ agent: false, host: '127.0.0.1', port, method, path: url, headers: { host: `127.0.0.1:${port}`, 'user-agent': UA, ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }); });
    });
    req.on('error', reject); if (body !== undefined) req.write(body); req.end();
  });
}

async function setup(t, { owners = new Set([OWNER, OTHER]) } = {}) {
  const raw = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  const db = createScopedDatabase(raw);                 // o mesmo tipo de banco que o bot entrega ao painel
  for (const [jid, name] of [[G1, 'Matilha Alfa'], [G2, 'Matilha Beta']]) raw.prepare('INSERT INTO groups(jid,name) VALUES (?,?)').run(jid, name);
  const store = createPolicyStore(raw);
  const manager = createManager(store);
  const clock = { t: Date.now() };
  const now = () => clock.t;
  const auth = createAuth({ isOwner: p => owners.has(p), now, insecure: true });
  const audit = createAudit({ db: raw, now });
  const status = createStatus({ db, now });
  const groups = createGroups({ db, store, now, getBotAdmin: async () => true });
  const automation = createAutomation({ db, checkGroup: groups.checkGroup, featureEnabled: (jid, feature) => manager.isEnabled(jid, feature) });
  const sent = [];
  const actions = createActions({ domains: automation.domains, now, sendCode: async (phone, code) => { sent.push({ phone, code }); } });
  const server = createPanelServer({ auth, audit, status, groups, automation, actions, allowHttp: true, now });
  const { port } = await server.start({ port: 0, host: '127.0.0.1' });
  t.after(() => { server.stop(); raw.close(); });
  const app = { raw, db, store, manager, auth, audit, automation, actions, server, port, owners, clock, sent };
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
  app.act = async (s, body, extra = {}) => {
    const preview = await app.post('/api/actions/preview', body, s);
    if (preview.status !== 200) return { preview };
    const apply = await app.post('/api/actions/apply', { token: preview.json().token, ...extra }, s);
    return { preview, apply };
  };
  app.responses = (jid, s) => app.get('/api/groups/responses?jid=' + encodeURIComponent(jid), s.cookie).then(r => r.json());
  // O mesmo serviço que o handler do WhatsApp (handlers/autoReply.js e commands/automation.js) usa.
  app.whatsapp = () => createResponses({ db });
  return app;
}
const smart = (jid, extra = {}) => ({ domain: 'responses', jid, kind: 'smart', action: 'add', scope: 'group', mode: 'contains', trigger: 'bom dia', content: 'Bom dia, alcateia!', cooldownSec: 30, chancePercent: 100, ...extra });
const legacyRows = (app, jid) => context.run(jid, () => app.db.prepare('SELECT id,group_id,trigger,response FROM auto_replies WHERE group_id=? OR group_id IS NULL').all(jid));
const counts = (raw, names) => Object.fromEntries(names.map(n => [n, raw.prepare(`SELECT COUNT(*) n FROM "${n}"`).get().n]));

test('respostas: mostra o que o WhatsApp cadastrou, separa grupo, global e simples, e não expõe arquivo de mídia', async t => {
  const app = await setup(t); const s = await app.login();
  const wa = app.whatsapp();
  wa.add(G1, { mode: 'exact', trigger: 'oi', type: 'text', content: 'Olá!', cooldown: 5000, chance: 0.5 });
  wa.add('*', { mode: 'contains', trigger: 'lobo', type: 'text', content: 'Auuu!', cooldown: 60000, chance: 1 });
  app.raw.prepare("INSERT INTO smart_responses(chat_jid,trigger,mode,response_type,content,cooldown,chance,enabled) VALUES (?,?,?,?,?,?,?,1)").run(G1, 'foto', 'contains', 'image', 'abcdef-0123.jpg', 30000, 1);
  context.run(G1, () => app.db.prepare('INSERT INTO auto_replies(group_id,trigger,response) VALUES (?,?,?)').run(G1, 'regra', 'simples'));
  context.run(G1, () => app.db.prepare('INSERT INTO auto_replies(group_id,trigger,response) VALUES (NULL,?,?)').run('antiga', 'global antiga'));
  const view = await app.responses(G1, s);
  assert.equal(view.jid, G1); assert.equal(view.limit, MAX_RULES); assert.equal(view.featureOn, app.manager.isEnabled(G1, 'autoresposta'), 'o estado vem do gerenciador oficial');
  assert.deepEqual(view.group.map(r => [r.trigger, r.mode, r.cooldownSec, r.chancePercent, r.enabled]), [['oi', 'exact', 5, 50, true], ['foto', 'contains', 30, 100, true]]);
  assert.equal(view.group[1].content, null, 'mídia aparece só como tipo, sem nome de arquivo');
  assert.ok(!JSON.stringify(view).includes('abcdef-0123'));
  assert.deepEqual(view.global.map(r => r.trigger), ['lobo']);
  assert.deepEqual(view.legacy.map(r => [r.trigger, r.scope]), [['regra', 'group'], ['antiga', 'global']]);
  for (const wanted of [false, true]) {
    await app.manager.set(G1, ['autoresposta'], wanted, { actor: { owner: true, phone: OWNER }, botAdmin: true });
    assert.equal((await app.responses(G1, s)).featureOn, wanted, 'segue o liga/desliga feito pelo gerenciador');
  }
  assert.equal((await app.responses(G2, s)).featureOn, app.manager.isEnabled(G2, 'autoresposta'));
  // O outro grupo não enxerga o que é do primeiro: só a regra global do motor novo (smart_responses, chat '*').
  // A resposta simples "sem grupo" gravada no G1 mora na partição do G1 (auto_replies é particionada por grupo), então o G2 não a vê.
  const other = await app.responses(G2, s);
  assert.deepEqual([other.group.length, other.global.map(r => r.trigger), other.legacy.map(r => r.trigger)], [0, ['lobo'], []]);
  for (const bad of [UNKNOWN, 'x', '', "1@g.us' OR 1=1 --"]) assert.ok([400, 404].includes((await app.get('/api/groups/responses?jid=' + encodeURIComponent(bad), s.cookie)).status), bad);
});

test('adicionar autoresposta: a revisão não grava; confirmar grava pelo serviço do WhatsApp e some em uso único', async t => {
  const app = await setup(t); const s = await app.login();
  const before = counts(app.raw, ['smart_responses', 'auto_replies']);
  const preview = await app.post('/api/actions/preview', smart(G1), s);
  assert.equal(preview.status, 200);
  const p = preview.json();
  assert.equal(p.domain, 'responses'); assert.equal(p.needsCode, false); assert.equal(p.codeSent, false);
  assert.match(p.summary.title, /Adicionar autoresposta/); assert.ok(p.summary.lines.some(l => l.includes('bom dia')));
  assert.deepEqual(counts(app.raw, ['smart_responses', 'auto_replies']), before, 'revisar não grava nada');
  const apply = await app.post('/api/actions/apply', { token: p.token }, s);
  assert.equal(apply.status, 200); assert.equal(apply.json().ok, true);
  const rules = app.whatsapp().list(G1);
  assert.equal(rules.length, 1); assert.deepEqual([rules[0].trigger, rules[0].mode, rules[0].cooldown, rules[0].chance, rules[0].enabled], ['bom dia', 'contains', 30000, 1, 1]);
  assert.equal(app.raw.prepare('SELECT content FROM smart_responses').get().content, 'Bom dia, alcateia!');
  assert.equal((await app.post('/api/actions/apply', { token: p.token }, s)).status, 410, 'o token vale uma vez só');
  assert.equal(app.raw.prepare('SELECT COUNT(*) n FROM smart_responses').get().n, 1);
  const audit = app.raw.prepare("SELECT details FROM security_audit WHERE action='panel.action'").all();
  assert.equal(audit.length, 1);
  assert.match(audit[0].details, /respostas/); assert.ok(!audit[0].details.includes(OWNER), 'telefone do dono não aparece inteiro na auditoria');
});

test('o token da revisão é preso à sessão: outra sessão, outro dono ou token inventado não aplicam', async t => {
  const app = await setup(t); const s = await app.login(); const second = await app.login(); const outro = await app.login(OTHER);
  const token = (await app.post('/api/actions/preview', smart(G1), s)).json().token;
  assert.equal((await app.post('/api/actions/apply', { token }, second)).status, 410, 'outra sessão do mesmo dono');
  assert.equal((await app.post('/api/actions/apply', { token }, outro)).status, 410, 'outro dono');
  for (const bad of ['', 'abc', 'x'.repeat(30), null, 42, { a: 1 }, token + 'x']) assert.equal((await app.post('/api/actions/apply', { token: bad }, s)).status, 410, JSON.stringify(bad));
  assert.equal(app.raw.prepare('SELECT COUNT(*) n FROM smart_responses').get().n, 0);
  assert.equal((await app.post('/api/actions/apply', { token }, s)).status, 200, 'a sessão certa ainda consegue');
});

test('alterar e apagar: liga/desliga e remove só a regra pedida, no escopo pedido', async t => {
  const app = await setup(t); const s = await app.login();
  const wa = app.whatsapp();
  const a = wa.add(G1, { mode: 'contains', trigger: 'a', type: 'text', content: 'A', cooldown: 1000, chance: 1 });
  const b = wa.add(G1, { mode: 'contains', trigger: 'b', type: 'text', content: 'B', cooldown: 1000, chance: 1 });
  const other = wa.add(G2, { mode: 'contains', trigger: 'c', type: 'text', content: 'C', cooldown: 1000, chance: 1 });
  const off = await app.act(s, { domain: 'responses', jid: G1, kind: 'smart', scope: 'group', action: 'toggle', id: Number(a), enabled: false });
  assert.equal(off.apply.status, 200);
  assert.deepEqual(wa.list(G1).map(r => [r.id, r.enabled]), [[Number(a), 0], [Number(b), 1]]);
  assert.equal(wa.list(G2)[0].enabled, 1);
  // Um id de outro grupo não é alcançável pelo escopo deste grupo.
  const crossed = await app.post('/api/actions/preview', { domain: 'responses', jid: G1, kind: 'smart', scope: 'group', action: 'delete', id: Number(other) }, s);
  assert.equal(crossed.status, 404); assert.equal(crossed.json().error, 'regra_inexistente');
  assert.equal((await app.act(s, { domain: 'responses', jid: G1, kind: 'smart', scope: 'group', action: 'delete', id: Number(b) })).apply.status, 200);
  assert.deepEqual(wa.list(G1).map(r => r.id), [Number(a)]); assert.equal(wa.list(G2).length, 1);
  assert.equal((await app.post('/api/actions/preview', { domain: 'responses', jid: G1, kind: 'smart', scope: 'group', action: 'toggle', id: Number(a), enabled: 'sim' }, s)).status, 400);
});

test('regra global avisa que vale em todos os grupos e fica visível nos outros', async t => {
  const app = await setup(t); const s = await app.login();
  const res = await app.act(s, smart(G1, { scope: 'global', trigger: 'regras' }));
  assert.ok(res.preview.json().summary.warnings.some(w => /GLOBAL/.test(w)));
  assert.equal(res.apply.status, 200);
  assert.deepEqual((await app.responses(G2, s)).global.map(r => r.trigger), ['regras']);
  assert.equal(app.whatsapp().list('*').length, 1);
  assert.equal(app.whatsapp().list(G1).length, 0, 'não foi gravada como regra do grupo');
});

test('entradas inválidas: mesma validação do !autoresposta, sem gravar nada', async t => {
  const app = await setup(t); const s = await app.login();
  const bad = [
    smart(G1, { mode: 'qualquer' }), smart(G1, { trigger: '' }), smart(G1, { trigger: '   ' }), smart(G1, { trigger: 'x'.repeat(101) }), smart(G1, { content: '' }), smart(G1, { content: 'x'.repeat(1501) }),
    smart(G1, { cooldownSec: 0 }), smart(G1, { cooldownSec: 86401 }), smart(G1, { cooldownSec: 1.5 }), smart(G1, { cooldownSec: '30' }), smart(G1, { chancePercent: 0 }), smart(G1, { chancePercent: 101 }),
    smart(G1, { trigger: 42 }), smart(G1, { content: ['a'] }), smart(G1, { mode: 'regex', trigger: '(a+)+$' }), smart(G1, { mode: 'regex', trigger: 'a|b' }), smart(G1, { mode: 'regex', trigger: '[' }),
    smart(G1, { kind: 'outro' }), smart(G1, { action: 'drop' }), { domain: 'responses', jid: G1 }, { jid: G1 }, { domain: 'inexistente', jid: G1 },
    { domain: '__proto__', jid: G1 }, { domain: 'constructor', jid: G1 }, { domain: 'toString', jid: G1 }, { domain: 'hasOwnProperty', jid: G1 },
    smart(UNKNOWN), smart('lixo'), smart("1@g.us'); DROP TABLE smart_responses;--"),
  ];
  for (const body of bad) {
    const res = await app.post('/api/actions/preview', body, s);
    assert.ok([400, 404, 422].includes(res.status), `${JSON.stringify(body).slice(0, 80)} → ${res.status}`);
    assert.ok(res.json().error);
  }
  assert.equal(app.raw.prepare('SELECT COUNT(*) n FROM smart_responses').get().n, 0);
  const s2 = await app.login();                          // o lote acima já usou o limite de escrita da primeira sessão
  const regex = await app.post('/api/actions/preview', smart(G1, { mode: 'regex', trigger: '(a+)+$' }), s2);
  assert.match(regex.json().message, /Regex/, 'a mensagem de validação do serviço chega ao dono');
  assert.equal((await app.post('/api/actions/preview', smart(G1, { mode: 'regex', trigger: 'oi+' }), s2)).status, 422);
  assert.equal((await app.post('/api/actions/preview', smart(G1, { mode: 'regex', trigger: '^oi$' }), s2)).status, 200, 'padrão simples é aceito');
});

test('texto estranho é guardado e devolvido como texto puro (sem HTML, sem SQL)', async t => {
  const app = await setup(t); const s = await app.login();
  const trigger = `<img src=x onerror=alert(1)> ' OR '1'='1`; const content = `"; DROP TABLE smart_responses; -- <script>alert(1)</script> \u{1F43A} ação`;
  assert.equal((await app.act(s, smart(G1, { trigger, content }))).apply.status, 200);
  const rule = (await app.responses(G1, s)).group[0];
  assert.equal(rule.trigger, trigger); assert.equal(rule.content, content);
  assert.equal(app.raw.prepare('SELECT COUNT(*) n FROM smart_responses').get().n, 1, 'a tabela continua inteira');
  const res = await app.get('/api/groups/responses?jid=' + encodeURIComponent(G1), s.cookie);
  assert.match(res.headers['content-type'], /application\/json/); assert.equal(res.headers['x-content-type-options'], 'nosniff');
});

test('limite do motor: com 100 regras no escopo o painel recusa a 101ª', async t => {
  const app = await setup(t); const s = await app.login();
  const insert = app.raw.prepare("INSERT INTO smart_responses(chat_jid,trigger,mode,response_type,content,cooldown,chance,enabled) VALUES (?,?,?,?,?,?,?,1)");
  for (let i = 0; i < MAX_RULES; i++) insert.run(G1, 't' + i, 'contains', 'text', 'r', 30000, 1);
  const res = await app.post('/api/actions/preview', smart(G1), s);
  assert.equal(res.status, 422); assert.equal(res.json().error, 'limite');
  assert.equal((await app.post('/api/actions/preview', smart(G2), s)).status, 200, 'o limite é por escopo');
});

test('revisão velha é recusada se as regras mudaram no WhatsApp depois (nada é aplicado)', async t => {
  const app = await setup(t); const s = await app.login();
  const wa = app.whatsapp();
  const id = wa.add(G1, { mode: 'contains', trigger: 'a', type: 'text', content: 'A', cooldown: 1000, chance: 1 });
  const token = (await app.post('/api/actions/preview', { domain: 'responses', jid: G1, kind: 'smart', scope: 'group', action: 'delete', id: Number(id) }, s)).json().token;
  wa.add(G1, { mode: 'contains', trigger: 'nova', type: 'text', content: 'N', cooldown: 1000, chance: 1 });   // alguém mexeu pelo WhatsApp
  const res = await app.post('/api/actions/apply', { token }, s);
  assert.equal(res.status, 409); assert.equal(res.json().error, 'configuracao_mudou');
  assert.equal(wa.list(G1).length, 2, 'nada foi apagado');
  assert.equal((await app.post('/api/actions/apply', { token }, s)).status, 410, 'e a revisão velha não pode ser reutilizada');
});

test('respostas simples (tabela particionada por grupo): grava e apaga só dentro do próprio grupo', async t => {
  const app = await setup(t); const s = await app.login();
  const legacy = (jid, extra = {}) => ({ domain: 'responses', jid, kind: 'legacy', action: 'add', trigger: 'pix', response: 'Chave: 123', ...extra });
  assert.equal((await app.act(s, legacy(G1))).apply.status, 200);
  assert.equal((await app.act(s, legacy(G2, { trigger: 'site', response: 'exemplo.com' }))).apply.status, 200);
  assert.deepEqual(legacyRows(app, G1).map(r => [r.group_id, r.trigger, r.response]), [[G1, 'pix', 'Chave: 123']]);
  assert.deepEqual(legacyRows(app, G2).map(r => [r.group_id, r.trigger]), [[G2, 'site']]);
  assert.equal(app.raw.prepare('SELECT COUNT(*) n FROM auto_replies').get().n, 0, 'a tabela antiga não é tocada: a gravação foi para a partição do grupo');
  const view = await app.responses(G1, s);
  assert.deepEqual(view.legacy.map(r => [r.trigger, r.response]), [['pix', 'Chave: 123']]);
  // Apagar com id do outro grupo: não existe para este grupo.
  const foreign = legacyRows(app, G2)[0].id;
  const miss = await app.post('/api/actions/preview', { domain: 'responses', jid: G1, kind: 'legacy', action: 'delete', id: foreign }, s);
  assert.ok(miss.status === 404 || legacyRows(app, G2).length === 1);
  assert.equal(legacyRows(app, G2).length, 1);
  assert.equal((await app.act(s, { domain: 'responses', jid: G1, kind: 'legacy', action: 'delete', id: view.legacy[0].id })).apply.status, 200);
  assert.equal(legacyRows(app, G1).length, 0); assert.equal(legacyRows(app, G2).length, 1);
  assert.equal((await app.post('/api/actions/preview', { ...legacy(G1), scope: 'global', kind: 'legacy' }, s)).status, 400, 'simples não têm escopo global no painel');
  assert.equal((await app.post('/api/actions/preview', { domain: 'responses', jid: G1, kind: 'legacy', action: 'toggle', id: 1, enabled: true }, s)).status, 400);
});

test('avisos: lista com números ocultos, zera só o membro pedido deste grupo e deixa registro', async t => {
  const app = await setup(t); const s = await app.login();
  const store = createWarningStore(app.db);
  store.add(G1, M1, 'bot', 'LINK', 'e1'); store.add(G1, M1, 'bot', 'LINK', 'e2'); store.add(G1, M2, 'bot', 'LINK', 'e3'); store.add(G2, M1, 'bot', 'LINK', 'e4');
  const view = (await app.get('/api/groups/warnings?jid=' + encodeURIComponent(G1), s.cookie)).json();
  assert.deepEqual(view.members.map(m => m.total), [2, 1]);
  assert.ok(view.members.every(m => /^[a-f0-9]{16}$/.test(m.id) && !m.who.includes('5511900000001') && m.who.includes('•')), 'só id opaco e número mascarado');
  assert.ok(!JSON.stringify(view).includes('@s.whatsapp.net'));
  const target = view.members[0];
  const res = await app.act(s, { domain: 'warnings', jid: G1, action: 'reset', user: target.id });
  assert.ok(res.preview.json().summary.lines[0].includes('2 aviso'));
  assert.equal(res.apply.status, 200);
  assert.equal(store.get(G1, M1), 0); assert.equal(store.get(G1, M2), 1); assert.equal(store.get(G2, M1), 1, 'o outro grupo não muda');
  assert.equal(app.raw.prepare("SELECT COUNT(*) n FROM group_warning_events WHERE reason='RESET' AND group_jid=?").get(G1).n, 1);
  assert.match(app.raw.prepare("SELECT actor FROM group_warning_events WHERE reason='RESET'").get().actor, new RegExp(`^${OWNER}#painel$`), 'o evento diz que veio do painel');
  // O id de um membro não vale em outro grupo, nem inventado.
  for (const user of [target.id, 'zzzz', '', 'a'.repeat(16), M2, null]) assert.equal((await app.post('/api/actions/preview', { domain: 'warnings', jid: G2, action: 'reset', user }, s)).status, 404, String(user));
  assert.equal((await app.post('/api/actions/preview', { domain: 'warnings', jid: G1, action: 'apagar', user: view.members[1].id }, s)).status, 400);
});

test('avisos: zerar é recusado se o total mudou depois da revisão', async t => {
  const app = await setup(t); const s = await app.login();
  const store = createWarningStore(app.db); store.add(G1, M1, 'bot', 'LINK', 'e1');
  const id = (await app.get('/api/groups/warnings?jid=' + encodeURIComponent(G1), s.cookie)).json().members[0].id;
  const token = (await app.post('/api/actions/preview', { domain: 'warnings', jid: G1, action: 'reset', user: id }, s)).json().token;
  store.add(G1, M1, 'bot', 'LINK', 'e2');
  assert.equal((await app.post('/api/actions/apply', { token }, s)).status, 409);
  assert.equal(store.get(G1, M1), 2);
});

test('proteções (LOBO SECURITY): leitura fiel da política e da auditoria, sem rota de escrita', async t => {
  const app = await setup(t); const s = await app.login();
  const sec = createSecurityStore(app.db);
  sec.put(G1, { mode: 'alta' }); sec.trust(G1, M1, M2, true); sec.incident(G1, M2, 'REMOVE', 'MASS_REMOVAL', 'REVERTED');
  sec.audit(G1, { actor: M2, target: M1, action: 'PROMOTE', authorized: false, result: 'REVERTED' });
  const view = (await app.get('/api/groups/security?jid=' + encodeURIComponent(G1), s.cookie)).json();
  assert.equal(view.level, 'alta'); assert.deepEqual(view.limits.masskick, { max: 5, windowMs: 30000 });
  assert.equal(view.trusted.length, 1); assert.ok(view.trusted[0].who.includes('•') && !view.trusted[0].who.includes('5511900000001'));
  assert.equal(view.latest.action, 'REMOVE'); assert.equal(view.audits[0].action, 'PROMOTE'); assert.equal(view.audits[0].authorized, false);
  assert.ok(!JSON.stringify(view).includes('@s.whatsapp.net'), 'números só mascarados');
  assert.equal((await app.get('/api/groups/security?jid=' + encodeURIComponent(G2), s.cookie)).json().level, 'media', 'grupo sem política usa o padrão do bot');
  for (const [method, url] of [['POST', '/api/groups/security'], ['POST', '/api/groups/security/set'], ['GET', '/api/groups/security/set']])
    assert.ok([404, 405].includes((method === 'POST' ? await app.post(url, { jid: G1, mode: 'baixa' }, s) : await app.get(url, s.cookie)).status), url);
  assert.equal(app.raw.prepare('SELECT policy FROM group_security WHERE group_id=?').get(G1).policy.includes('alta'), true, 'política intacta');
  assert.equal((await app.post('/api/actions/preview', { domain: 'security', jid: G1, mode: 'baixa' }, s)).status, 400, 'não existe domínio de escrita para a LOBO SECURITY');
});

test('ecossistema (painel): só contagens do próprio grupo, sem texto de membros, sem escrita e com o mesmo estado de ativação dos comandos', async t => {
  const app = await setup(t); const s = await app.login();
  const community = require('../src/lobo/community').createCommunityStore(app.raw), business = require('../src/lobo/business').createBusinessStore(app.raw);
  const SECRET = 'SEGREDO-DA-DENUNCIA-123';
  community.openTicket(G1, M1, 'Pedido de ajuda privado'); community.addReport(G1, M1, M2, SECRET); community.addFaq(G1, 'Como pagar?', 'Pix', M2); community.addDoc(G1, 'Regras', 'Texto longo', '', M2);
  business.addProduct(G1, 'Camiseta', 5000, 3); business.placeOrder(G1, M1, [[1, 1]]); business.joinQueue(G1, M1, 'dúvida'); community.openTicket(G2, M2, 'Chamado do outro grupo');
  app.raw.prepare("INSERT INTO lobo_persona(chat_jid,name,style,updated_by,updated_at) VALUES(?,?,?,?,?)").run(G1, 'Sábio', 'fala com calma', M2, Date.now());
  const view = (await app.get('/api/groups/ecosystem?jid=' + encodeURIComponent(G1), s.cookie)).json();
  assert.equal(view.community.ticketsOpen, 1); assert.equal(view.community.reportsNew, 1); assert.equal(view.community.faq, 1); assert.equal(view.community.docs, 1);
  assert.equal(view.business.products, 1); assert.deepEqual(view.business.orders, { novo: 1 }); assert.equal(view.business.queueWaiting, 1); assert.equal(view.intelligence.persona, 'Sábio');
  assert.equal(view.intelligence.tokensLimit, 40000); assert.equal(view.intelligence.tokensToday, 0);
  const text = JSON.stringify(view); assert.doesNotMatch(text, new RegExp(SECRET + '|Pedido de ajuda|Pix|Camiseta|5511900000001|@s.whatsapp.net|fala com calma'), 'nenhum texto de membro, pedido ou denúncia sai pelo painel');
  const other = (await app.get('/api/groups/ecosystem?jid=' + encodeURIComponent(G2), s.cookie)).json();
  assert.equal(other.community.ticketsOpen, 1); assert.equal(other.community.faq, 0); assert.equal(other.intelligence.persona, null, 'cada grupo vê só o seu');
  assert.equal(view.features.comunidade, true, 'padrão da central de ativações'); assert.equal(view.features.negocios, false);
  await app.manager.set(G1, ['lobonegocios'], true, { actor: { admin: true, id: 'teste' } });
  assert.equal((await app.get('/api/groups/ecosystem?jid=' + encodeURIComponent(G1), s.cookie)).json().features.negocios, true, 'segue o mesmo gerenciador do !ativar');
  assert.equal((await app.get('/api/groups/ecosystem?jid=' + encodeURIComponent(UNKNOWN), s.cookie)).status >= 400, true, 'grupo desconhecido é recusado');
  assert.equal((await app.get('/api/groups/ecosystem', s.cookie)).status >= 400, true);
  const before = JSON.stringify(Object.fromEntries(['lobo_tickets', 'lobo_reports', 'lobo_faq', 'lobo_catalog', 'lobo_queue'].map(n => [n, app.raw.prepare(`SELECT count(*) n FROM ${n}`).get().n])));
  for (const [method, url] of [['POST', '/api/groups/ecosystem'], ['POST', '/api/groups/ecosystem/set']]) assert.ok([404, 405].includes((await app.post(url, { jid: G1, features: { negocios: false } }, s)).status), method + url);
  assert.equal((await app.post('/api/actions/preview', { domain: 'ecosystem', jid: G1 }, s)).status, 400, 'não existe domínio de escrita para o ecossistema');
  assert.equal(JSON.stringify(Object.fromEntries(['lobo_tickets', 'lobo_reports', 'lobo_faq', 'lobo_catalog', 'lobo_queue'].map(n => [n, app.raw.prepare(`SELECT count(*) n FROM ${n}`).get().n]))), before);
});

test('acesso: sem sessão, sem CSRF, origem externa, corpo ruim e dono removido são barrados nas rotas novas', async t => {
  const app = await setup(t); const s = await app.login();
  const json = { 'content-type': 'application/json', origin: `http://127.0.0.1:${app.port}` };
  const post = (url, headers, body = JSON.stringify(smart(G1))) => request(app.port, { method: 'POST', url, headers, body });
  for (const url of ['/api/actions/preview', '/api/actions/apply']) {
    assert.equal((await post(url, json)).status, 401, url + ' sem sessão');
    assert.equal((await post(url, { ...json, cookie: s.cookie })).status, 403, url + ' sem CSRF');
    assert.equal((await post(url, { ...json, origin: 'http://evil.example', cookie: s.cookie, 'x-csrf-token': s.csrf })).status, 403, url + ' origem externa');
    assert.equal((await request(app.port, { url, headers: { cookie: s.cookie } })).status, 405, url + ' por GET');
  }
  for (const url of ['/api/groups/responses', '/api/groups/warnings', '/api/groups/security', '/api/groups/ecosystem']) assert.equal((await app.get(url + '?jid=' + encodeURIComponent(G1))).status, 401, url);
  assert.equal((await post('/api/actions/preview', { ...json, 'content-type': 'text/plain', cookie: s.cookie, 'x-csrf-token': s.csrf })).status, 415);
  assert.equal((await post('/api/actions/preview', { ...json, cookie: s.cookie, 'x-csrf-token': s.csrf }, '{nao json')).status, 400);
  const huge = await post('/api/actions/preview', { ...json, cookie: s.cookie, 'x-csrf-token': s.csrf }, JSON.stringify(smart(G1, { content: 'x'.repeat(5000) })));
  assert.equal(huge.status, 413); assert.equal(huge.json().error, 'grande_demais');
  assert.ok(require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/web/ui/app.js.txt'), 'utf8').includes('grande_demais'), 'a tela traduz esse código em vez de mostrar erro genérico');
  assert.equal(app.raw.prepare('SELECT COUNT(*) n FROM smart_responses').get().n, 0);
  app.owners.delete(OWNER);
  assert.equal((await app.post('/api/actions/preview', smart(G1), s)).status, 401, 'deixou de ser dono: acesso cai na hora');
  assert.equal((await app.get('/api/groups/responses?jid=' + encodeURIComponent(G1), s.cookie)).status, 401);
});

test('limite de escrita vale para as ações; recusas ficam na auditoria sem dados sensíveis', async t => {
  const app = await setup(t); const s = await app.login();
  let limited = 0;
  for (let i = 0; i < 40; i++) if ((await app.post('/api/actions/preview', smart(G1), s)).status === 429) limited++;
  assert.ok(limited >= 5, 'passou de 30 pedidos por minuto: ' + limited);
  const s2 = await app.login(OTHER);
  assert.equal((await app.post('/api/actions/apply', { token: 'a'.repeat(32) }, s2)).status, 410);
  const refused = app.raw.prepare("SELECT details FROM security_audit WHERE action='panel.action_refused'").all();
  assert.ok(refused.length >= 1); assert.ok(refused.every(r => !r.details.includes(OTHER) && !r.details.includes(OWNER)));
});

// ───────────────────────── actions.js sozinho (operações críticas com código no WhatsApp) ─────────────────────────
function critical({ log = [], state = { value: 1 } } = {}) {
  return {
    log, state,
    domain: {
      critical: true,
      prepare: async (body) => { if (body.value !== 2) throw new PanelError(400, 'valor_invalido', 'Valor inválido.'); return { plan: { value: body.value }, fingerprint: String(state.value), summary: { title: 'Mudar valor', lines: ['1 → 2'], warnings: [] } }; },
      fingerprint: async () => String(state.value),
      execute: async (plan, { phone }) => { log.push(['execute', plan.value, phone]); state.value = plan.value; return { value: plan.value }; },
      audit: (plan) => ({ area: 'teste', value: plan.value }),
    },
  };
}
const ACTOR = { phone: OWNER, sessionId: 'sess1' };

test('operação crítica: o código vai só para o WhatsApp, 3 erros bloqueiam e o código certo aplica', async () => {
  const sent = []; const fake = critical();
  const actions = createActions({ domains: { critico: fake.domain }, sendCode: async (phone, code, summary) => { sent.push({ phone, code, summary }); } });
  const preview = await actions.preview({ domain: 'critico', value: 2 }, ACTOR);
  assert.equal(preview.needsCode, true); assert.equal(preview.codeSent, true);
  assert.equal(sent.length, 1); assert.equal(sent[0].phone, OWNER); assert.match(sent[0].code, /^\d{6}$/); assert.equal(sent[0].summary.title, 'Mudar valor');
  assert.ok(!JSON.stringify({ ...preview, token: '' }).includes(sent[0].code), 'o código não volta na resposta do painel');
  for (const body of [{ token: preview.token }, { token: preview.token, code: '' }, { token: preview.token, code: 123456 }]) {
    if (body.code === sent[0].code) continue;
    await assert.rejects(actions.apply(body, ACTOR), e => e instanceof PanelError && ['codigo_incorreto', 'codigo_bloqueado'].includes(e.code));
  }
  assert.deepEqual(fake.log, [], 'nada executou com código errado');
  await assert.rejects(actions.apply({ token: preview.token, code: sent[0].code }, ACTOR), e => e.code === 'confirmacao_invalida', 'bloqueada depois de 3 erros, até com o código certo');
  // Nova revisão → novo código → aplica.
  const second = await actions.preview({ domain: 'critico', value: 2 }, ACTOR);
  assert.equal(sent.length, 2);
  await assert.rejects(actions.apply({ token: second.token, code: sent[0].code === sent[1].code ? '000000' : sent[0].code }, ACTOR), e => e.code === 'codigo_incorreto');
  const done = await actions.apply({ token: second.token, code: ` ${sent[1].code} ` }, ACTOR);
  assert.deepEqual(done.result, { value: 2 }); assert.deepEqual(done.audit, { area: 'teste', value: 2 });
  assert.deepEqual(fake.log, [['execute', 2, OWNER + '#painel']], 'o ator registrado é o dono via painel');
  await assert.rejects(actions.apply({ token: second.token, code: sent[1].code }, ACTOR), e => e.code === 'confirmacao_invalida', 'uso único');
});

test('operação crítica: o código de uma revisão não vale em outra, e outra sessão não confirma', async () => {
  const sent = []; const fake = critical();
  const actions = createActions({ domains: { critico: fake.domain }, sendCode: async (phone, code) => { sent.push(code); } });
  const a = await actions.preview({ domain: 'critico', value: 2 }, ACTOR); const b = await actions.preview({ domain: 'critico', value: 2 }, ACTOR);
  if (sent[0] !== sent[1]) await assert.rejects(actions.apply({ token: a.token, code: sent[1] }, ACTOR), e => e.code === 'codigo_incorreto');
  await assert.rejects(actions.apply({ token: b.token, code: sent[1] }, { ...ACTOR, sessionId: 'outra' }), e => e.code === 'confirmacao_invalida');
  await assert.rejects(actions.apply({ token: b.token, code: sent[1] }, { phone: OTHER, sessionId: 'sess1' }), e => e.code === 'confirmacao_invalida');
  assert.deepEqual(fake.log, []);
});

test('operação crítica: sem WhatsApp ou com falha no envio, nada fica pendente nem é executado', async () => {
  const fake = critical();
  const semEnvio = createActions({ domains: { critico: fake.domain } });
  await assert.rejects(semEnvio.preview({ domain: 'critico', value: 2 }, ACTOR), e => e.status === 503 && e.code === 'codigo_indisponivel');
  assert.equal(semEnvio.pending(), 0);
  const logs = [];
  const falha = createActions({ domains: { critico: fake.domain }, sendCode: async () => { throw Object.assign(new Error('socket com o número 5543999999999 e token secreto'), { code: 'X' }); }, logger: { error: (meta, text) => logs.push([meta, text]) } });
  await assert.rejects(falha.preview({ domain: 'critico', value: 2 }, ACTOR), e => e.status === 503 && !/5543999999999|secreto/.test(e.message));
  assert.equal(falha.pending(), 0); assert.deepEqual(fake.log, []);
  assert.ok(logs.length === 1 && !JSON.stringify(logs).includes('5543999999999') && !JSON.stringify(logs).includes('secreto'), 'o log não carrega o texto do erro original');
});

test('actions: expira, recusa se o estado mudou, limita pendências e não vaza erro interno', async () => {
  const clock = { t: 1_000_000 }; const state = { value: 1 }; const fake = critical({ state });
  const plain = { ...fake.domain, critical: false };
  const actions = createActions({ domains: { simples: plain }, now: () => clock.t, ttlMs: 90_000, maxPending: 3 });
  const first = await actions.preview({ domain: 'simples', value: 2 }, ACTOR);
  assert.equal(first.needsCode, false); assert.equal(first.expiresAt, clock.t + 90_000);
  clock.t += 90_001;
  await assert.rejects(actions.apply({ token: first.token }, ACTOR), e => e.status === 410, 'expirou');
  const stale = await actions.preview({ domain: 'simples', value: 2 }, ACTOR);
  state.value = 99;                                                    // mudou depois da revisão
  await assert.rejects(actions.apply({ token: stale.token }, ACTOR), e => e.status === 409 && e.code === 'configuracao_mudou');
  assert.deepEqual(fake.log, []);
  for (let i = 0; i < 3; i++) await actions.preview({ domain: 'simples', value: 2 }, ACTOR);
  await assert.rejects(actions.preview({ domain: 'simples', value: 2 }, ACTOR), e => e.status === 429);
  clock.t += 91_000; assert.equal(actions.pending(), 0, 'pendências vencidas são descartadas');
  // Falha interna (não é erro de validação): o dono não vê a mensagem original; o log guarda só o código.
  const logs = []; const boom = { ...plain, prepare: async () => { throw new Error('SQLITE_ERROR: no such table secret_table'); } };
  const broken = createActions({ domains: { boom }, logger: { error: (meta, text) => logs.push([meta, text]) } });
  await assert.rejects(broken.preview({ domain: 'boom' }, ACTOR), e => !(e instanceof PanelError));
  assert.equal(logs.length, 1); assert.ok(!JSON.stringify(logs).includes('secret_table'));
  // Erro de validação comum do serviço vira 422 com a mensagem; erro de execução também.
  const refuse = { ...plain, execute: async () => { throw Error('Saldo insuficiente.'); } };
  const r = createActions({ domains: { refuse } });
  const p = await r.preview({ domain: 'refuse', value: 2 }, ACTOR);
  await assert.rejects(r.apply({ token: p.token }, ACTOR), e => e.status === 422 && e.message === 'Saldo insuficiente.');
});

test('actions: preview e apply sem sessão do servidor não existem sem o objeto (rotas devolvem 404)', async t => {
  const raw = new Database(':memory:'); t.after(() => raw.close());
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  const auth = createAuth({ isOwner: p => p === OWNER, insecure: true });
  const server = createPanelServer({ auth, audit: createAudit({ db: raw }), status: createStatus({ db: raw }), allowHttp: true });
  const { port } = await server.start({ port: 0, host: '127.0.0.1' }); t.after(() => server.stop());
  const link = auth.issueLink(OWNER);
  const res = await request(port, { method: 'POST', url: '/api/auth/exchange', headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}` }, body: JSON.stringify({ token: link.token }) });
  const cookie = res.headers['set-cookie'][0].split(';')[0];
  const csrf = JSON.parse((await request(port, { url: '/api/session', headers: { cookie } })).text).csrf;
  const post = (url) => request(port, { method: 'POST', url, headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, cookie, 'x-csrf-token': csrf }, body: '{}' });
  assert.equal((await post('/api/actions/preview')).status, 404);
  assert.equal((await post('/api/actions/apply')).status, 404);
});
