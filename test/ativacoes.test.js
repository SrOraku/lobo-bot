'use strict';
// Junção de arquivos de teste pequenos (ativações por grupo: diagnóstico, auditoria, números, advertências, painel de
// ativações e as regras de moderação da Fase 4).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/activation-diagnostics.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createManager } = require('../src/activations/manager');
function fixture() {
  let policy = { features: { xp: false, level: true, antilink: true }, options: {} };
  return createManager({ get: () => structuredClone(policy), update: (_jid, _actor, fn) => { const next = fn(structuredClone(policy)); policy = next; return next; } });
}
test('diagnostic identifies missing dependency and bot admin without altering state', () => {
  const manager = fixture();
  const rows = manager.diagnostics('123@g.us');
  assert.ok(rows.find(f => f.id === 'level').issues.includes('DEPENDENCIA:xp'));
  assert.ok(rows.find(f => f.id === 'antilink').issues.includes('BOT_NAO_ADMIN'));
  assert.equal(manager.isEnabled('123@g.us', 'level'), true);
});
test('invalid state and unknown options are refused before persistence', async () => {
  const manager = fixture();
  await assert.rejects(manager.set('123@g.us', ['xp'], 'false', { actor: { admin: true } }), /Estado/);
  await assert.rejects(manager.set('123@g.us', ['xp'], false, { actor: { admin: true }, options: { forged: true } }), /desconhecida/);
});
}

// ── test/activation-audit-repair.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createPolicyStore } = require('../src/activations/store');

test('boot recupera auditoria ausente sem repetir migração de configurações', (t) => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  runMigrations(db);
  const jid = '1200001@g.us';
  db.prepare('INSERT INTO users(jid,gold,xp) VALUES (?,?,?)').run('5511999999999', 4321, 900);
  db.prepare('INSERT INTO groups(jid,antilink) VALUES (?,?)').run(jid, 0);
  const policy = JSON.stringify({ bot: true, features: { antilink: true, bemvindo: false } });
  db.prepare('INSERT INTO group_activations(group_jid,policy,updated_by) VALUES (?,?,?)')
    .run(jid, policy, 'owner');
  db.exec('DROP TABLE activation_audit');
  // Mesmo com todas as migrações marcadas, o boot verifica a tabela real.
  assert.equal(runMigrations(db), 0);
  assert.equal(db.prepare('SELECT policy FROM group_activations WHERE group_jid=?').get(jid).policy, policy);
  assert.deepEqual(db.prepare('SELECT gold,xp FROM users').get(), { gold: 4321, xp: 900 });
  const store = createPolicyStore(db);
  store.update(jid, 'owner', (p) => { p.features.antilink = false; return p; });
  const rows = db.prepare('SELECT feature,actor FROM activation_audit').all();
  assert.deepEqual(rows, [{ feature: 'features.antilink', actor: 'owner' }]);
  runMigrations(db);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM activation_audit').get().n, 1);
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='idx_activation_audit_group'").get());
});

test('atualização de banco v6 com auditoria ausente aplica reparo v7', (t) => {
  const db = new Database(':memory:');
  t.after(() => db.close());
  runMigrations(db);
  db.exec('DROP TABLE activation_audit; DELETE FROM schema_migrations WHERE version=7');
  assert.equal(runMigrations(db), 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM activation_audit').get().n, 0);
});
}

// ── test/activation-numbers.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createPolicyStore } = require('../src/activations/store');
const { createInteraction } = require('../src/activations/interaction');
const { createActivationHandler } = require('../src/commands/activations');

test('painel numerado mantém seleção por nome e preserva 1 SIM e 2 NÃO', async t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const store = createPolicyStore(db), actor = { admin: true, botAdmin: true, phone: '5511999999999@s.whatsapp.net', groupName: 'Matilha' };
  const ui = createInteraction({ store, resolveActor: async () => actor });
  const handler = createActivationHandler({ store, interaction: ui, resolveActor: async () => actor });
  const messages = [], sock = { sendMessage: async (_, content) => messages.push(content.text) };
  const ctx = { jid: '120000@g.us', sender: actor.phone, msg: { key: { id: 'menu' } }, args: [] };
  await handler(sock, ctx);
  const panel = messages.at(-1);
  assert.ok(panel.includes('Proteção:') && panel.includes('%'));
  assert.ok(panel.includes('`〔 🔴 〕`') && panel.includes('`〔 🟢 〕`'));
  assert.ok(!/〔\s*(?:[0-9]|ON|OFF)/u.test(panel));
  const features = require('../src/activations/registry').list().filter(item => item.source !== 'sector');
  for (const [index, feature] of features.entries()) assert.ok(panel.includes('`' + (index + 1) + '` 🛡️ *' + feature.name + ':*'), feature.id);
  ctx.args = ['anti-link']; ctx.msg.key.id = 'select'; await handler(sock, ctx);
  assert.ok(messages.at(-1).includes('`1`') && messages.at(-1).includes('`2`'));
  assert.equal(store.get(ctx.jid).features.antilink, false);
  ctx.msg.key.id = 'cancel'; await ui.handle(sock, ctx, '2');
  assert.equal(store.get(ctx.jid).features.antilink, false);
  ctx.msg.key.id = 'select-again'; await handler(sock, ctx);
  ctx.msg.key.id = 'confirm'; await ui.handle(sock, ctx, '1');
  assert.equal(store.get(ctx.jid).features.antilink, true);
  ctx.msg.key.id = 'disable-proposal'; await handler(sock, ctx);
  ctx.msg.key.id = 'cancel-disable'; await ui.handle(sock, ctx, '2');
  assert.equal(store.get(ctx.jid).features.antilink, true);
  assert.equal(store.get('130000@g.us').features.antilink, false);
  store.update(ctx.jid, 'fixture', policy => { policy.features.antipromote = true; return policy; });
  actor.botAdmin = false; ctx.args = []; ctx.msg.key.id = 'limited-panel';
  const before = structuredClone(store.get(ctx.jid)); await handler(sock, ctx);
  assert.ok(messages.at(-1).includes('*Anti-Promote:* `〔 🔴 〕` ⚠️ pendente'));
  assert.deepEqual(store.get(ctx.jid), before);
});

test('atalhos explícitos aceitam 2 como NÃO sem retirar 0/off legados', async t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const store = createPolicyStore(db), actor = { admin: true, botAdmin: true, phone: 'admin' };
  const handler = createActivationHandler({ store, resolveActor: async () => actor, featureId: 'antilink' });
  const sock = { sendMessage: async () => {} }, ctx = { jid: '120000@g.us', msg: {}, args: ['1'] };
  for (const off of ['2', '0', 'off']) {
    ctx.args = ['1']; await handler(sock, ctx); assert.equal(store.get(ctx.jid).features.antilink, true);
    ctx.args = [off]; await handler(sock, ctx); assert.equal(store.get(ctx.jid).features.antilink, false);
  }
});

test('seleção numérica confirma, cancela, isola grupos e revalida permissões', async t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const store = createPolicyStore(db); let clock = 100, admin = true, botAdmin = true, event = 0;
  const ui = createInteraction({ store, now: () => clock, resolveActor: async () => ({ admin, botAdmin, phone: '5511999999999@s.whatsapp.net' }) });
  const sent = [], sock = { sendMessage: async (_, c) => sent.push(c.text) };
  const ctx = { jid: '120000@g.us', sender: '5511999999999@s.whatsapp.net', msg: { key: { id: 'open' } } };
  const reply = value => { ctx.msg = { key: { id: String(++event) } }; return ui.handle(sock, ctx, value); };
  ui.open(ctx); await reply('1'); assert.equal(store.get(ctx.jid).features.antilink, false);
  await reply('2'); assert.equal(store.get(ctx.jid).features.antilink, false);
  ui.open(ctx); await reply('1'); await reply('1'); assert.equal(store.get(ctx.jid).features.antilink, true);
  assert.equal(store.get('130000@g.us').features.antilink, false);
  ui.open(ctx); await reply('1'); admin = false; await reply('1'); assert.equal(store.get(ctx.jid).features.antilink, true);
  admin = true; ui.open(ctx); clock += 120001; await reply('1'); assert.ok(sent.at(-1).includes('expirada'));
  assert.equal(await reply('1'), false);
  ui.open(ctx); assert.equal(await ui.handle(sock, { ...ctx, sender: 'other' }, '1'), false);
  assert.equal(await ui.handle(sock, { ...ctx, jid: '130000@g.us' }, '1'), false);
});
test('número inválido, mensagem repetida e falta de admin do bot não alteram estado', async t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const store = createPolicyStore(db);
  const ui = createInteraction({ store, resolveActor: async () => ({ admin: true, botAdmin: false, phone: 'admin' }) });
  const sent = [], sock = { sendMessage: async (_, c) => sent.push(c.text) };
  const ctx = { jid: '120000@g.us', sender: 'user', msg: { key: { id: 'open' } } };
  ui.open(ctx); ctx.msg.key.id = 'bad'; await ui.handle(sock, ctx, '999');
  assert.ok(sent.at(-1).includes('inválido'));
  ctx.msg.key.id = 'choice'; await ui.handle(sock, ctx, '1');
  await ui.handle(sock, ctx, '1'); assert.equal(store.get(ctx.jid).features.antilink, false);
  ctx.msg.key.id = 'confirm'; await ui.handle(sock, ctx, '1');
  assert.equal(store.get(ctx.jid).features.antilink, false);
  assert.ok(sent.at(-1).includes('administrador'));
});

test('inatividade solicita dias após confirmar, aceita 1 e 90 e rejeita 0 e 91', async t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const store = createPolicyStore(db);
  const ui = createInteraction({ store, resolveActor: async () => ({ admin: true, botAdmin: true, phone: 'admin' }) });
  const ctx = { jid: '120000@g.us', sender: 'user', msg: { key: { id: 'open' } } };
  db.prepare('INSERT INTO groups(jid) VALUES (?)').run(ctx.jid);
  const messages = [], sock = { sendMessage: async (_, c) => messages.push(c.text) };
  let event = 0;
  const send = input => { ctx.msg = { key: { id: String(++event) } }; return ui.handle(sock, ctx, input); };
  const number = require('../src/activations/registry').list().findIndex(f => f.id === 'antiinatividade') + 1;
  ui.open(ctx); await send(String(number)); await send('1');
  assert.ok(messages.at(-1).replace(/[`*_]/g, '').includes('1 a 90'));
  assert.equal(store.get(ctx.jid).features.antiinatividade, false);
  for (const value of ['0', '91', '999999999999999999999']) {
    await send(value); assert.equal(store.get(ctx.jid).features.antiinatividade, false);
  }
  await send('1');
  assert.equal(store.get(ctx.jid).features.antiinatividade, true);
  assert.equal(store.get(ctx.jid).options.inactivity_days, 1);
  assert.equal(db.prepare('SELECT inactivity_days FROM groups WHERE jid=?').get(ctx.jid).inactivity_days, 1);
  ui.requestDays(ctx, true); await send('90');
  assert.equal(createPolicyStore(db).get(ctx.jid).options.inactivity_days, 90);
  assert.equal(store.get('130000@g.us').options.inactivity_days, 7);
  assert.ok(messages.at(-1).includes('ninguém foi removido agora'));
});

test('prazo não é salvo depois de perder permissão ou quando a seleção expira', async t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const store = createPolicyStore(db); let admin = true, clock = 0;
  const ui = createInteraction({ store, now: () => clock, resolveActor: async () => ({ admin, botAdmin: true, phone: 'admin' }) });
  const ctx = { jid: '120000@g.us', sender: 'user', msg: { key: { id: 'open' } } };
  const sock = { sendMessage: async () => {} };
  ui.requestDays(ctx); admin = false; ctx.msg.key.id = 'days'; await ui.handle(sock, ctx, '30');
  assert.equal(store.get(ctx.jid).features.antiinatividade, false);
  admin = true; ui.requestDays(ctx); clock = 120001; ctx.msg.key.id = 'expired'; await ui.handle(sock, ctx, '30');
  assert.equal(store.get(ctx.jid).options.inactivity_days, 7);
});
}

// ── test/group-warnings.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createWarningStore } = require('../src/moderation/warnings');
const { matchingFeatures, inspect } = require('../src/activations/message-rules');
test('advertências persistem, isolam grupos, deduplicam e zeram com auditoria', t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const first = createWarningStore(db), user = '5511999999999@s.whatsapp.net';
  for (let i = 1; i <= 5; i++) assert.equal(first.add('1@g.us', user, 'admin', 'link', 'm' + i).count, i);
  assert.equal(first.add('1@g.us', user, 'admin', 'link', 'm5').duplicate, true);
  const reloaded = createWarningStore(db);
  assert.equal(reloaded.get('1@g.us', user), 5);
  assert.equal(reloaded.get('2@g.us', user), 0);
  assert.equal(reloaded.add('2@g.us', user, 'admin', 'motivo', 'm1').count, 1);
  reloaded.reset('1@g.us', user, 'admin');
  assert.equal(reloaded.get('1@g.us', user), 0);
  assert.equal(reloaded.get('2@g.us', user), 1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM group_warning_events WHERE reason='RESET'").get().n, 1);
});
test('antilink geral e convites WhatsApp são independentes, inclusive links mistos', () => {
  const data = inspect({ conversation: '' });
  const matches = (body, id) => matchingFeatures(data, body, name => name === id).includes(id);
  assert.ok(matches('https://example.com', 'antilink'));
  assert.ok(matches('example.com/teste', 'antilink'));
  assert.ok(!matches('https://example.com', 'antilinkgrupo'));
  assert.ok(matches('https://chat.whatsapp.com/ABC123', 'antilinkgrupo'));
  assert.ok(!matches('https://wa.me/5511999999999', 'antilinkgrupo'));
  assert.ok(matches('https://chat.whatsapp.com/ABC123 https://example.com', 'antilinkexterno'));
});
test('ações automáticas só removem na quinta, delete não adverte e sobreposição conta uma vez', async t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const warnings = createWarningStore(db), removed = [], sent = [];
  const vm = require('node:vm'), fs = require('node:fs'), { createRequire } = require('node:module');
  const file = require('node:path').join(__dirname, '../src/handlers/protection.js');
  let mode = 'delete', admin = false, botAdmin = true;
  const modules = {
    '../utils/helpers': { logger: { warn() {} }, isBrazilianFake: () => false },
    '../activations/manager': { manager: { isEnabled: (_, id) => ['antilink', 'antilinkgrupo'].includes(id) } },
    '../activations/access': { resolveActor: async () => ({ admin, owner: false, botAdmin, phone: '5511999999999@s.whatsapp.net' }) },
    '../activations/store': { getStore: () => ({ get: () => ({ options: { antilink_mode: mode, antilinkgrupo_mode: mode } }) }) },
    '../moderation/warnings': { getWarningStore: () => warnings },
    '../security/groups/service':{security:()=>({permissions:{context:async()=>({identify:async()=>({known:true,inGroup:true}),bot:{canonical:'bot'}}),isProtectedUser:()=>false},store:{get:()=>({pausedUntil:0}),now:()=>Date.now(),audit(){}},engine:{operation:async(s,g,event,run)=>run()}})},
  };
  const loaded = { exports: {} }, native = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module: loaded, require: id => modules[id] || native(id) });
  const sock = { sendMessage: async (_, c) => sent.push(c), groupParticipantsUpdate: async (_, users) => removed.push(users) };
  const ctx = { jid: '1@g.us', sender: '5511999999999@s.whatsapp.net', body: 'https://chat.whatsapp.com/ABC', isGroup: true };
  const send = id => loaded.exports.handleProtection(sock, { key: { id }, message: { conversation: ctx.body } }, ctx);
  await send('delete'); assert.equal(warnings.get(ctx.jid, ctx.sender), 0); assert.equal(sent.length, 1);
  mode = 'warn';
  for (let i = 1; i < 5; i++) { await send('w' + i); assert.equal(removed.length, 0); }
  await send('w5'); assert.equal(removed.length, 1); assert.equal(warnings.get(ctx.jid, ctx.sender), 5);
  await send('w5'); assert.equal(removed.length, 1);
  admin = true; assert.equal(await send('admin'), false);
  admin = false; botAdmin = false; assert.equal(await send('no-permission'), false);
});
}

// ── test/activation-panel-refresh.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createPolicyStore } = require('../src/activations/store');
const { createInteraction } = require('../src/activations/interaction');
const { createActivationHandler } = require('../src/commands/activations');
const registry = require('../src/activations/registry');
const features = registry.list().filter(item => item.source !== 'sector');
const number = id => String(features.findIndex(item => item.id === id) + 1);

function fixture(t) {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  const store = createPolicyStore(db), calls = [], visible = new Map();
  const actor = { admin: true, botAdmin: true, phone: '5511999999999@s.whatsapp.net', groupName: 'Matilha' };
  const state = { clock: 100, failEdits: false, forgedKey: false };
  const ui = createInteraction({ store, now: () => state.clock, resolveActor: async () => ({ ...actor }) });
  const handler = createActivationHandler({ store, interaction: ui, resolveActor: async () => ({ ...actor }) });
  let sequence = 0, incoming = 0;
  const ctx = (id = 'incoming-' + ++incoming, overrides = {}) => ({
    jid: '123@g.us', sender: actor.phone, args: [],
    msg: { key: { id, remoteJid: '123@g.us', participant: actor.phone } }, ...overrides,
  });
  const sock = { sendMessage: async (jid, payload) => {
    calls.push({ jid, payload });
    if (payload.edit && state.failEdits) throw Error('Edit rejected');
    const key = payload.edit || { id: 'bot-' + ++sequence, remoteJid: jid, fromMe: true };
    visible.set(key.id, payload.text);
    return { key: state.forgedKey ? { id: 'incoming-forged', remoteJid: '999@g.us', fromMe: false } : key };
  } };
  return { db, store, actor, state, ui, calls, visible, sock, ctx,
    open: () => handler(sock, ctx()),
    answer: (input, id, overrides) => ui.handle(sock, ctx(id, overrides), input),
    latest: () => calls.at(-1).payload.text,
  };
}

test('confirm/cancel restores the same complete panel and accepts the next feature without reopening', async t => {
  const f = fixture(t); await f.open();
  const original = [...f.visible.keys()][0];
  await f.answer(number('antilink')); assert.match(f.latest(), /SIM/);
  assert.equal(f.calls.at(-1).payload.edit.id, original);
  await f.answer('1', 'confirm-link');
  assert.equal(f.store.get('123@g.us').features.antilink, true);
  assert.match(f.latest(), /PAINEL DE ATIVAÇÕES/);
  assert.match(f.latest(), /Ativado/);
  assert.equal(f.calls.at(-1).payload.edit.id, original);
  for (const item of features) assert.ok(f.latest().includes('*' + item.name + ':*'), item.id);
  const count = f.calls.length;
  await f.answer('1', 'confirm-link'); assert.equal(f.calls.length, count);

  await f.answer(number('antispam'), 'choose-spam');
  await f.answer('1', 'confirm-link'); // Old confirmation cannot toggle the new proposal.
  assert.equal(f.store.get('123@g.us').features.antispam, false);
  await f.answer('2', 'cancel-spam');
  assert.match(f.latest(), /Cancelado/);
  assert.match(f.latest(), /PAINEL DE ATIVAÇÕES/);
  await f.answer(number('antispam')); await f.answer('1');
  assert.equal(f.store.get('123@g.us').features.antispam, true);
  assert.equal(f.visible.size, 1, 'All interactions reuse the original bot panel');
  assert.equal(f.store.get('456@g.us').features.antispam, false);
});

test('failed edits send a replacement panel and preserve a usable session', async t => {
  const f = fixture(t); await f.open(); f.state.failEdits = true;
  await f.answer(number('antilink')); await f.answer('1');
  assert.equal(f.store.get('123@g.us').features.antilink, true);
  assert.equal(f.calls.at(-1).payload.edit, undefined);
  assert.match(f.latest(), /PAINEL DE ATIVAÇÕES/);
  const replacement = [...f.visible.keys()].at(-1);
  f.state.failEdits = false;
  await f.answer(number('antispam')); await f.answer('1');
  assert.equal(f.store.get('123@g.us').features.antispam, true);
  assert.equal(f.calls.at(-1).payload.edit.id, replacement);
});

test('permissions, actor/group binding and expiration remain enforced after refresh', async t => {
  const f = fixture(t); await f.open();
  assert.equal(await f.answer('1', undefined, { sender: 'other' }), false);
  assert.equal(await f.answer('1', undefined, { jid: '456@g.us' }), false);
  await f.answer(number('antilink')); f.actor.admin = false;
  await f.answer('1');
  assert.equal(f.store.get('123@g.us').features.antilink, false);
  assert.match(f.latest(), /Somente administradores/);
  assert.equal(await f.answer('1'), false);
  f.actor.admin = true; await f.open();
  await f.answer(number('antilink')); await f.answer('2');
  f.state.clock += 120001;
  await f.answer(number('antilink'));
  assert.match(f.latest(), /expirada/);
  assert.equal(await f.answer('1'), false);
});

test('stale proposals refresh current state and inactivity days return to the panel', async t => {
  const f = fixture(t); await f.open();
  await f.answer(number('antilink'));
  f.store.update('123@g.us', 'other-admin', policy => { policy.features.antilink = true; return policy; });
  await f.answer('1');
  assert.match(f.latest(), /Outro administrador/);
  assert.match(f.latest(), /PAINEL DE ATIVAÇÕES/);
  await f.answer(number('antiinatividade')); await f.answer('1');
  assert.match(f.latest().replace(/[`*_]/g, ''), /1 a 90/);
  await f.answer('15');
  assert.equal(f.store.get('123@g.us').features.antiinatividade, true);
  assert.equal(f.store.get('123@g.us').options.inactivity_days, 15);
  assert.match(f.latest(), /PAINEL DE ATIVAÇÕES/);
  assert.match(f.latest(), /ninguém foi removido agora/);
  await f.answer(number('antispam')); await f.answer('1');
  assert.equal(f.store.get('123@g.us').features.antispam, true);
});

test('untrusted transport keys are never used as edit targets', async t => {
  const f = fixture(t); f.state.forgedKey = true; await f.open();
  // Public attachment cannot redirect an edit to another group or user message.
  f.ui.attachPanel(f.ctx(), { id: 'other-group', fromMe: true, remoteJid: '456@g.us' });
  f.ui.attachPanel(f.ctx(), { id: 'user-message', fromMe: false, remoteJid: '123@g.us' });
  await f.answer(number('antilink')); await f.answer('2');
  assert.ok(f.calls.every(item => !item.payload.edit));
  assert.match(f.latest(), /PAINEL DE ATIVAÇÕES/);
});

test('configuration read failures remain visible as pending instead of breaking the panel', async t => {
  const f = fixture(t);
  t.mock.method(require('../src/integrations/bronxys/key'), 'getKey', () => { throw Error('BRONXYS_KEY_STORAGE'); });
  f.store.update('123@g.us', 'fixture', policy => { policy.features.autodownload = true; return policy; });
  await f.open();
  assert.match(f.latest(), /Download automático de redes sociais:\* `〔 🔴 〕` ⚠️ pendente/);
  await f.answer(number('antispam')); await f.answer('1');
  assert.equal(f.store.get('123@g.us').features.antispam, true);
  assert.match(f.latest(), /PAINEL DE ATIVAÇÕES/);
});
}

// ── test/moderation-phase4.test.js ──
{
// Fase 4 — o que ficou pendente na moderação: links liberados no AntiLink, AntiPalavrão, limite de advertências,
// desadvertir e Anti-Raid. Banco temporário, LOBO SECURITY real e o caminho real de mensagens e entradas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const { createSecurity } = require('../src/security/groups/service');
const { createPolicyStore } = require('../src/activations/store');
const { createManager } = require('../src/activations/manager');
const { createWarningStore } = require('../src/moderation/warnings');
const { createRulesCommands, warnLimit, maskWord } = require('../src/moderation/rules');
const { createAntiRaid, RAID } = require('../src/moderation/anti-raid');
const { matchingFeatures, inspect, stripAllowed, domainOf, hasBadWord } = require('../src/activations/message-rules');

const G = '120363000000000051@g.us', H = '120363000000000052@g.us';
const OWNER = '5543920030769@s.whatsapp.net', ADMIN = '5511990000051@s.whatsapp.net';
const MEMBER = '5511990000052@s.whatsapp.net', BOT = '5511990000053@s.whatsapp.net';
const flat = value => String(value || '').replace(/[`*_]/g, '');

test('links liberados: domínio e subdomínios passam, o resto continua bloqueado', () => {
  assert.equal(domainOf('https://WWW.YouTube.com/watch?v=1'), 'youtube.com');
  assert.equal(domainOf('youtu.be'), 'youtu.be');
  assert.equal(domainOf('x'), null);
  assert.equal(domainOf('nada de domínio'), null);
  const data = inspect({ conversation: '' }), on = () => true;
  const allow = ['youtube.com'];
  assert.deepEqual(matchingFeatures(data, 'olha https://youtube.com/watch?v=1', on, { allow }).filter(id => id.startsWith('antilink')), []);
  assert.deepEqual(matchingFeatures(data, 'olha m.youtube.com/x', on, { allow }).filter(id => id.startsWith('antilink')), []);
  assert.deepEqual(matchingFeatures(data, 'https://evil.com', on, { allow }).filter(id => id.startsWith('antilink')), ['antilink', 'antilinkexterno']);
  assert.ok(matchingFeatures(data, 'youtube.com.evil.com/x', on, { allow }).includes('antilink'), 'domínio que só começa igual não passa');
  assert.ok(matchingFeatures(data, 'notyoutube.com', on, { allow }).includes('antilink'), 'sufixo sem ponto não é subdomínio');
  // Endereços que o navegador abre em outro site continuam bloqueados.
  for (const trick of ['https://evil.com\\.youtube.com/x', 'https://youtube.com@evil.com/x', 'https://evil.com%2F.youtube.com'])
    assert.ok(matchingFeatures(data, trick, on, { allow }).includes('antilink'), trick);
  assert.ok(matchingFeatures(data, 'https://youtube.com https://evil.com', on, { allow }).includes('antilink'), 'um link liberado não libera os outros');
  // Convite de grupo continua com o AntiLink de grupos mesmo que alguém libere whatsapp.com.
  assert.ok(matchingFeatures(data, 'https://chat.whatsapp.com/ABC', on, { allow: ['whatsapp.com'] }).includes('antilinkgrupo'));
  assert.equal(stripAllowed('a https://youtube.com/x b', ['youtube.com']).includes('youtube'), false);
});

test('AntiPalavrão: palavra inteira, sem acento nem maiúscula, letras esticadas, números e espaços', () => {
  const list = ['porra', 'filho da puta', 'caro'];
  for (const text of ['que porra é essa', 'PÓRRA!', 'poooorra', 'P0RR4', 'que p o r r a é essa', 'seu filho   da PUTA', 'ele é caro'])
    assert.equal(hasBadWord(text, list), true, text);
  for (const text of ['carro', 'macarrão', 'pora', 'porras', 'filho da mãe', 'raro', ''])
    assert.equal(hasBadWord(text, list), false, text);
  assert.equal(hasBadWord('porra', []), false, 'lista vazia não bloqueia nada');
  const data = inspect({ conversation: '' });
  assert.deepEqual(matchingFeatures(data, 'que porra', id => id === 'antipalavrao', { words: ['porra'] }), ['antipalavrao']);
  assert.deepEqual(matchingFeatures(data, 'que porra', () => false, { words: ['porra'] }), [], 'desligado não bloqueia');
  assert.equal(maskWord('porra'), 'p•••a');
  assert.equal(maskWord('cu'), 'c•');
});

function fixture(t, { botAdmin = true } = {}) {
  let clock = 1_900_000_000_000;
  const now = () => clock;
  const raw = new Database(':memory:'); runMigrations(raw); t.after(() => raw.close());
  const db = createScopedDatabase(raw);
  const store = createPolicyStore(db);
  const service = createSecurity({ db, activationStore: store, owners: () => [OWNER.split('@')[0]], botAdmin: () => false, wait: async () => {}, now });
  const meta = group => ({ id: group, owner: OWNER, subject: 'Grupo', participants: [
    { id: OWNER, admin: 'superadmin' }, { id: ADMIN, admin: 'admin' }, { id: MEMBER, admin: null },
    { id: BOT, admin: botAdmin ? 'admin' : null },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `55119800000${String(i).padStart(2, '0')}@s.whatsapp.net`, admin: null })),
  ] });
  const sent = [], settings = [];
  const sock = { user: { id: BOT },
    groupMetadata: async group => meta(group),
    groupSettingUpdate: async (group, value) => { settings.push({ group, value }); },
    groupParticipantsUpdate: async (group, ids) => ids.map(jid => ({ jid, status: '200' })),
    sendMessage: async (group, content) => { sent.push({ group, ...content }); return { key: { id: 'r' + sent.length } }; },
  };
  let id = 0;
  const ctx = (sender, args = [], group = G) => ({ jid: group, isGroup: true, sender, args, command: 'x', msg: {
    key: { remoteJid: group, participant: sender, id: 'cmd-' + ++id }, message: { conversation: '!x ' + args.join(' ') } } });
  const rules = createRulesCommands({ service, prefix: '#' });
  const run = async (name, sender, args, group = G) => { clock += 11_000; await rules[name](sock, ctx(sender, args, group)); return flat(sent.at(-1)?.text); };
  return { raw, db, store, service, sock, sent, settings, ctx, run, now, advance: ms => { clock += ms; } };
}

test('!linkpermitido, !palavrao e !limiteadv: só administradores mudam, com validação, histórico e isolamento por grupo', async t => {
  const f = fixture(t);
  // Membro comum não muda nada.
  assert.match(await f.run('words', MEMBER, ['add', 'porra']), /Só administradores deste grupo/);
  assert.deepEqual(f.store.get(G).options.badwords, undefined);
  // Administrador configura.
  assert.match(await f.run('words', ADMIN, ['add', 'Porra']), /p•••a entrou na lista[\s\S]*filtro está desligado: #antipalavrao on/);
  assert.match(await f.run('words', ADMIN, ['add', 'PÓRRA']), /já está na lista/);
  assert.match(await f.run('words', ADMIN, ['add', 'filho', 'da', 'puta']), /entrou na lista/);
  assert.match(await f.run('words', ADMIN, ['add', 'x']), /de 2 a 40 letras/);
  assert.deepEqual(f.store.get(G).options.badwords, ['porra', 'filho da puta']);
  const list = await f.run('words', ADMIN, ['lista']);
  assert.match(list, /Desligado • 2 de 100 palavras/);
  assert.ok(!list.includes('porra'), 'a lista não repete o palavrão por inteiro no grupo');
  assert.match(await f.run('words', ADMIN, ['remover', 'filho da puta']), /saiu da lista/);
  assert.match(await f.run('words', ADMIN, ['remover', 'inexistente']), /não está na lista/);
  assert.match(await f.run('links', ADMIN, ['add', 'https://www.YouTube.com/watch']), /Links de youtube\.com \(e subdomínios\)/);
  assert.match(await f.run('links', ADMIN, ['add', 'isso não é domínio']), /Domínio inválido/);
  assert.match(await f.run('links', ADMIN, ['lista']), /1\. youtube\.com/);
  assert.match(await f.run('links', ADMIN, ['remover', 'youtube.com']), /voltam a ser apagados/);
  assert.match(await f.run('links', ADMIN, ['add', 'youtu.be']), /youtu\.be/);
  assert.match(await f.run('limit', ADMIN, []), /chega a 5 advertências/);
  for (const bad of [['1'], ['11'], ['três'], ['3', '4']]) assert.match(await f.run('limit', ADMIN, bad), /número de 2 a 10/);
  assert.match(await f.run('limit', ADMIN, ['3']), /remoção acontece na 3ª advertência/);
  assert.equal(warnLimit(f.store.get(G)), 3);
  assert.equal(warnLimit({ options: { warn_limit: 99 } }), 5, 'valor fora da faixa volta ao padrão');
  assert.deepEqual(f.store.get(G).options.link_allow, ['youtu.be']);
  // Outro grupo não herda nada.
  assert.equal(warnLimit(f.store.get(H)), 5);
  assert.equal(f.store.get(H).options.badwords, undefined);
  // Histórico das alterações no mesmo registro do !ativar.
  const audit = f.raw.prepare("SELECT feature FROM activation_audit WHERE group_jid=? AND feature LIKE 'options.%'").all(G).map(row => row.feature);
  for (const key of ['options.badwords', 'options.link_allow', 'options.warn_limit']) assert.ok(audit.includes(key), key);
  // Anti-Roubo ligado: administrador comum sem autorização da LOBO SECURITY não muda as regras.
  f.store.update(G, OWNER, current => ({ ...current, features: { ...current.features, antiroubo: true } }));
  assert.match(await f.run('limit', ADMIN, ['4']), /Só administradores deste grupo/);
  assert.equal(warnLimit(f.store.get(G)), 3);
});

function loadProtection(store, warnings, removed) {
  const file = path.join(__dirname, '../src/handlers/protection.js');
  const manager = createManager(store);
  const modules = {
    '../utils/helpers': { logger: { warn() {} }, isBrazilianFake: () => false },
    '../activations/manager': { manager },
    '../activations/access': { resolveActor: async () => ({ admin: false, owner: false, botAdmin: true, phone: MEMBER, jid: MEMBER }) },
    '../activations/store': { getStore: () => store },
    '../moderation/warnings': { getWarningStore: () => warnings },
    '../security/groups/service': { security: () => ({ permissions: { context: async () => ({ identify: async () => ({ known: true, inGroup: true }), bot: { canonical: 'bot' } }), isProtectedUser: () => false },
      store: { get: () => ({ pausedUntil: 0 }), now: () => Date.now(), audit() {} }, engine: { operation: async (s, g, event, run) => { removed.push(event.target); return run(); } } }) },
  };
  const loaded = { exports: {} }, native = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module: loaded, require: id => modules[id] || native(id) });
  return { handle: loaded.exports.handleProtection, manager };
}

test('proteção: AntiPalavrão adverte e remove no limite do grupo; link liberado passa; delete só apaga', async t => {
  const raw = new Database(':memory:'); runMigrations(raw); t.after(() => raw.close());
  const db = createScopedDatabase(raw), store = createPolicyStore(db), warnings = createWarningStore(raw), removed = [], sent = [];
  const { handle, manager } = loadProtection(store, warnings, removed);
  const actor = { admin: true, phone: ADMIN };
  await manager.set(G, ['antipalavrao', 'antilink'], true, { actor, botAdmin: true, options: { antipalavrao_mode: 'warn', antilink_mode: 'warn' } });
  store.update(G, ADMIN, current => ({ ...current, options: { ...current.options, badwords: ['porra'], link_allow: ['youtube.com'], warn_limit: 3 } }));
  const sock = { sendMessage: async (_, content) => { sent.push(content); }, groupParticipantsUpdate: async (_, ids) => ids.map(jid => ({ jid, status: '200' })) };
  const send = (body, id, group = G) => handle(sock, { key: { id, remoteJid: group, participant: MEMBER }, message: { conversation: body } }, { jid: group, sender: MEMBER, body, isGroup: true });
  const deletes = () => sent.filter(item => item.delete).length;
  assert.equal(await send('bom dia, que carro bonito', 'ok1'), false, 'mensagem limpa passa');
  assert.equal(await send('olha https://youtube.com/watch?v=1', 'ok2'), false, 'link liberado passa');
  assert.equal(deletes(), 0);
  assert.equal(await send('que P0RRA é essa', 'w1'), true);
  assert.match(flat(sent.at(-1).text), /ADVERTÊNCIA POR\s+PALAVRÃO[\s\S]*Advertências: 1\/3/);
  assert.equal(await send('https://evil.com', 'w2'), true);
  assert.match(flat(sent.at(-1).text), /ADVERTÊNCIA POR\s+LINK[\s\S]*Advertências: 2\/3/);
  assert.equal(await send('https://evil.com', 'w2'), true, 'a mesma mensagem não conta duas vezes');
  assert.equal(warnings.get(G, MEMBER), 2);
  assert.equal(removed.length, 0);
  assert.equal(await send('poooorra', 'w3'), true);
  assert.equal(removed.length, 1, 'removido na terceira, o limite do grupo');
  assert.match(flat(sent.at(-1).text), /Advertências: 3\/3[\s\S]*removido ao atingir o limite/);
  // Modo delete: só apaga, sem advertência.
  await manager.set(G, ['antipalavrao'], true, { actor, botAdmin: true, options: { antipalavrao_mode: 'delete' } });
  const before = sent.length;
  assert.equal(await send('porra', 'd1'), true);
  assert.deepEqual(sent.slice(before).map(item => Boolean(item.delete)), [true], 'apagou e não avisou');
  // Outro grupo, sem as regras: nada é apagado.
  assert.equal(await send('porra https://evil.com', 'h1', H), false);
  await assert.rejects(manager.set(G, ['antipalavrao'], true, { actor, botAdmin: true, options: { antipalavrao_mode: 'banir' } }), /Modo de moderação inválido/);
});

test('desadvertir retira uma advertência, uma vez por comando, e respeita o limite configurado', async t => {
  const raw = new Database(':memory:'); runMigrations(raw); t.after(() => raw.close());
  const warnings = createWarningStore(raw);
  assert.deepEqual(warnings.remove(G, MEMBER, ADMIN, 'e0'), { count: 0, changed: false, duplicate: false });
  warnings.add(G, MEMBER, ADMIN, 'link', 'a1'); warnings.add(G, MEMBER, ADMIN, 'link', 'a2');
  warnings.add(H, MEMBER, ADMIN, 'link', 'a1');
  assert.deepEqual(warnings.remove(G, MEMBER, ADMIN, 'e1'), { count: 1, changed: true, duplicate: false });
  assert.equal(warnings.remove(G, MEMBER, ADMIN, 'e1').duplicate, true, 'o mesmo comando não retira duas');
  assert.deepEqual(warnings.remove(G, MEMBER, ADMIN, 'e2'), { count: 0, changed: true, duplicate: false });
  assert.equal(warnings.get(H, MEMBER), 1, 'outro grupo intocado');
  assert.equal(raw.prepare("SELECT count(*) n FROM group_warning_events WHERE reason='UNWARN'").get().n, 2);
  // Comando: o limite mostrado vem do grupo.
  const project = path.resolve(__dirname, '..');
  const metadata = { id: G, participants: [{ id: ADMIN, admin: 'admin' }, { id: MEMBER, admin: null }, { id: BOT, admin: 'admin' }] };
  const sent = [];
  const sock = { user: { id: BOT }, groupMetadata: async () => metadata, sendMessage: async (_, value) => sent.push(flat(value.text)) };
  const make = action => require(path.join(project, 'src/commands/warnings')).createWarningCommand(action, {
    store: warnings, limitOf: () => 3,
    resolveActor: async () => ({ owner: false, admin: true, botAdmin: true, phone: ADMIN, jid: ADMIN, securityLevel: 1 }),
  });
  let n = 0;
  const call = action => make(action)(sock, { jid: G, command: 'x', args: ['@membro'], msg: { key: { remoteJid: G, participant: ADMIN, id: 'c' + ++n }, message: { extendedTextMessage: { text: '!x', contextInfo: { mentionedJid: [MEMBER] } } } } });
  await call('add');
  assert.match(sent.at(-1), /Total: 1\/3[\s\S]*Na advertência 3/);
  await call('add');
  await call('remove');
  assert.match(sent.at(-1), /ADVERTÊNCIA RETIRADA[\s\S]*1\/3/);
  await call('status');
  assert.match(sent.at(-1), /Advertências neste grupo: 1\/3/);
  await call('remove'); await call('remove');
  assert.match(sent.at(-1), /não tem advertências/);
});

test('Anti-Raid: muitas entradas fecham o grupo, avisam os admins e pausam as boas-vindas; adicionados por admin não contam', async t => {
  const f = fixture(t);
  const raid = createAntiRaid({ service: f.service, now: f.now, prefix: '#' });
  const join = (participants, extra = {}, group = G) => raid.observe(f.sock, { id: group, action: 'add', participants, ...extra });
  const people = Array.from({ length: 12 }, (_, i) => `55119800000${String(i).padStart(2, '0')}@s.whatsapp.net`);
  // Desligado (padrão): nada acontece.
  for (const jid of people.slice(0, 7)) assert.deepEqual(await join([jid]), { quiet: false, raid: false });
  assert.equal(f.settings.length, 0);
  await f.service.manager.set(G, ['antiraid'], true, { actor: { admin: true, phone: ADMIN }, botAdmin: true });
  f.advance(RAID.windowMs + 1);
  // Admin adicionando um monte de gente de uma vez não é raid.
  assert.deepEqual(await join(people.slice(0, 8), { author: ADMIN }), { quiet: false, raid: false });
  // Cinco entradas por link dentro de um minuto: ainda não.
  for (const jid of people.slice(0, 5)) { f.advance(5_000); assert.deepEqual(await join([jid]), { quiet: false, raid: false }); }
  f.advance(5_000);
  assert.deepEqual(await join([people[5]]), { quiet: true, raid: true });
  assert.deepEqual(f.settings, [{ group: G, value: 'announcement' }]);
  const alarm = f.sent.at(-1);
  assert.match(flat(alarm.text), /ANTI-RAID[\s\S]*6 entradas em menos de 60 s[\s\S]*Grupo fechado[\s\S]*#abrirgrupo[\s\S]*Ninguém foi removido/);
  assert.deepEqual(alarm.mentions, people.slice(0, 6));
  assert.equal(f.service.store.audits(G).find(row => row.action === 'RAID_DETECTED')?.result, 'GROUP_CLOSED');
  // Na janela de calma: sem novo alarme, sem fechar de novo.
  f.advance(1_000);
  assert.deepEqual(await join([people[6]]), { quiet: true, raid: false });
  assert.equal(f.settings.length, 1);
  assert.equal(raid.quiet(H), false, 'outro grupo não entra em calma');
  // Depois da janela, entradas espaçadas voltam ao normal.
  f.advance(RAID.quietMs);
  assert.equal(raid.quiet(G), false);
  assert.deepEqual(await join([people[7]]), { quiet: false, raid: false });
});

test('Anti-Raid sem o bot administrador: avisa que não conseguiu fechar e não quebra a entrada', async t => {
  const f = fixture(t, { botAdmin: false });
  // A ativação exige o bot administrador; o teste liga direto no registro, como se o bot tivesse perdido o cargo depois.
  f.store.update(G, ADMIN, current => ({ ...current, features: { ...current.features, antiraid: true } }));
  const raid = createAntiRaid({ service: f.service, now: f.now, prefix: '#', settings: { ...RAID, joins: 2 } });
  await raid.observe(f.sock, { id: G, action: 'add', participants: ['5511980000001@s.whatsapp.net'] });
  const result = await raid.observe(f.sock, { id: G, action: 'add', participants: ['5511980000002@s.whatsapp.net'] });
  assert.deepEqual(result, { quiet: true, raid: true });
  assert.equal(f.settings.length, 0);
  assert.match(flat(f.sent.at(-1).text), /Não consegui fechar o grupo: o bot precisa ser administrador/);
  assert.equal(f.service.store.audits(G).find(row => row.action === 'RAID_DETECTED')?.result, 'BOT_NOT_ADMIN');
  // Erro do WhatsApp ao avisar não derruba nada.
  f.sock.sendMessage = async () => { throw Error('offline'); };
  assert.deepEqual(await raid.observe(f.sock, { id: G, action: 'add', participants: ['5511980000003@s.whatsapp.net'] }), { quiet: true, raid: false });
});

test('fluxo real: comandos registrados, AntiPalavrão no grupo e raid sem boas-vindas', async t => {
  const project = path.resolve(__dirname, '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-fase4-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(project, 'src'), path.join(root, 'src'), { recursive: true, filter: name => path.basename(name) !== 'assets' });
  for (const name of ['addons', 'node_modules', 'package.json']) fs.symlinkSync(path.join(project, name), path.join(root, name));
  const load = createRequire(path.join(root, 'package.json'));
  const ownerNumber = '5511990000061', owner = ownerNumber + '@s.whatsapp.net';
  const member = '5511990000062@s.whatsapp.net', admin = '5511990000063@s.whatsapp.net', bot = '5511990000064@s.whatsapp.net';
  for (const [key, value] of Object.entries({ BOT_OWNER: ownerNumber, PREFIX: '#', CMD_COOLDOWN_MS: '1' })) {
    const prior = process.env[key];
    process.env[key] = value;
    t.after(() => { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; });
  }
  const members = { [G]: [owner, member, admin, bot] };
  const sent = [], settings = [];
  const sock = {
    user: { id: bot },
    groupMetadata: async id => ({ id, subject: 'Grupo', owner, participants: (members[id] || []).map(jid => ({ id: jid, admin: jid === bot || jid === admin ? 'admin' : jid === owner ? 'superadmin' : null })) }),
    groupParticipantsUpdate: async (id, ids) => ids.map(jid => ({ jid, status: '200' })),
    groupSettingUpdate: async (id, value) => { settings.push({ id, value }); },
    onWhatsApp: async (...numbers) => numbers.map(n => ({ jid: n + '@s.whatsapp.net', exists: true })),
    sendMessage: async (jid, content) => { sent.push({ jid, ...content }); return { key: { id: 'sent-' + sent.length } }; },
  };
  load('./src/handlers/commands').loadAllCommands();
  const commands = load('./src/core/commandRegistry').registry;
  for (const name of ['linkpermitido', 'palavrao', 'limiteadv', 'desadvertir', 'antipalavrao', 'antiraid', 'unwarn'])
    assert.ok(commands.get(name), name + ' registrado');
  const { handleMessage } = load('./src/handlers/message');
  const { handleGroupParticipantsUpdate } = load('./src/handlers/groupEvents');
  const api = load('./src/utils/database');
  t.after(() => api.db.close());
  let id = 0;
  const send = async (participant, body) => {
    await new Promise(resolve => setTimeout(resolve, 2));
    const start = sent.length;
    await handleMessage(sock, { key: { id: 'f4-' + ++id, remoteJid: G, participant }, message: { conversation: body }, pushName: 'Lobo' });
    await load('./src/ui/reactions').reactions.drain();
    return sent.slice(start);
  };
  const text = list => flat(list.map(item => item.text || item.caption || '').join('\n'));
  assert.doesNotMatch(text(await send(member, '#palavrao add porra')), /entrou na lista/);
  assert.match(text(await send(admin, '#palavrao add porra')), /entrou na lista do AntiPalavrão/);
  assert.match(text(await send(admin, '#antipalavrao on warn')), /Função ativada[\s\S]*AntiPalavrão[\s\S]*warn: 5 advertências/);
  assert.match(text(await send(admin, '#limiteadv 2')), /2ª advertência/);
  const bad = await send(member, 'que porra é essa');
  assert.ok(bad.some(item => item.delete?.id), 'mensagem apagada');
  assert.match(text(bad), /ADVERTÊNCIA POR\s+PALAVRÃO[\s\S]*1\/2/);
  // Raid: com o Anti-Raid ligado, a sexta entrada fecha o grupo e quem entra na calma não ganha boas-vindas.
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.match(text(await send(admin, '#antiraid on')), /Função ativada[\s\S]*Anti-Raid/);
  const welcomes = [];
  for (let i = 0; i < 7; i++) {
    const jid = `55119700000${i}@s.whatsapp.net`;
    members[G].push(jid);
    const start = sent.length;
    await handleGroupParticipantsUpdate(sock, { id: G, action: 'add', participants: [jid] });
    welcomes.push(/BEM-VINDO/i.test(text(sent.slice(start))));
  }
  assert.deepEqual(welcomes, [true, true, true, true, true, false, false]);
  assert.deepEqual(settings, [{ id: G, value: 'announcement' }]);
  assert.equal(text(sent).match(/ANTI-RAID/g)?.length, 1, 'um alarme só');
});
}

// ── test/activations.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { change, defaults, allowed, commandSector } = require('../src/activations/policy');
const owner = { owner: true, admin: false },
  admin = { owner: false, admin: true },
  member = { owner: false, admin: false };
test('setores iniciam liberados sem alterar permissões de moderação/dono', () => {
  const p = defaults();
  assert.ok(allowed(p, 'jogos', member));
  assert.ok(!allowed(p, 'adm', member));
  assert.ok(allowed(p, 'adm', admin));
  assert.ok(!allowed(p, 'dono', admin));
});
test('setores são informativos e ninguém pode desativá-los', () => {
  for (const actor of [owner, admin, member])
    for (const action of ['set', 'delegar'])
      assert.throws(() => change(defaults(), {action,target:'jogos',value:'off',...actor}), /informativos/);
});
test('admin não delega, não pausa o bot, não libera dono ou ADM para membros', () => {
  const p = defaults();
  for (const request of [
    { action: 'delegar', target: 'rp', value: 'on' },
    { action: 'set', target: 'bot', value: 'off' },
    { action: 'set', target: 'dono', value: 'membros' },
  ])
    assert.throws(() => change(p, { ...request, ...admin }));
  assert.throws(() => change(p, { action: 'set', target: 'adm', value: 'membros', ...owner }));
});
test('pausa e retomada do bot continuam exclusivas do dono', () => {
  const paused = change(defaults(), {action:'set',target:'bot',value:'off',...owner});
  assert.ok(!allowed(paused,'jogos',member));
  const active = change(paused, {action:'set',target:'bot',value:'on',...owner});
  assert.ok(allowed(active,'jogos',member));
});
test('setores inválidos e entradas malformadas não alteram estado', () => {
  const p = defaults();
  for (const target of ['__proto__', 'unknown', '../rp'])
    assert.throws(() => change(p, { action: 'set', target, value: 'on', ...owner }));
  assert.deepEqual(p, defaults());
});
test('aliases e namespaces não contornam restrições de setores', () => {
  assert.equal(commandSector('ytmp3', [], { name: 'ytmp3' }), 'midia');
  assert.equal(commandSector('alcateia', ['treino']), 'alcateia');
  assert.equal(commandSector('alcateia', ['rp', 'iniciar']), 'rp');
  assert.equal(commandSector('alcateia', ['admin', 'status']), 'dono');
  assert.equal(commandSector('menu', ['dono']), null);
  assert.equal(commandSector('ativacoes'), null);
});
test('persistência SQLite, isolamento entre grupos e transação sem sobrescrita', () => {
  const Database = require('better-sqlite3');
  const { runMigrations } = require('../src/config/migrations');
  const { createPolicyStore } = require('../src/activations/store');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'activation-db-')),
    file = path.join(dir, 'test.db');
  let db;
  try {
    db = new Database(file);
    runMigrations(db);
    let store = createPolicyStore(db);
    store.update('one@g.us', 'owner', (p) =>
      ({...p,features:{...p.features,antilink:true}}),
    );
    store.update('one@g.us', 'owner', (p) =>
      ({...p,features:{...p.features,bemvindo:false}}),
    );
    assert.equal(store.get('one@g.us').features.antilink, true);
    assert.deepEqual(store.get('two@g.us').sectors, defaults().sectors);
    assert.throws(() =>
      store.update('one@g.us', 'member', () => {
        throw Error('rollback');
      }),
    );
    db.close();
    db = new Database(file);
    store = createPolicyStore(db);
    assert.equal(store.get('one@g.us').features.bemvindo, false);
    assert.equal(store.get('one@g.us').features.antilink, true);
  } finally {
    db?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('pausa silencia comandos comuns de membros e donos e mantém a rota de retomada', async () => {
  const { createGate } = require('../src/activations/gate');
  const p = change(defaults(), { action: 'set', target: 'bot', value: 'off', ...owner });
  const sent = [];
  const sock = { sendMessage: async (j, c) => sent.push(c.text) };
  const gate = createGate({ store: { get: () => p }, resolveActor: async () => member });
  assert.equal(
    await gate(sock, { jid: 'group@g.us', msg: {}, args: [] }, 'ytmp3', { name: 'ytmp3' }),
    false,
  );
  assert.equal(await gate(sock, { jid: 'p@s.whatsapp.net' }, 'ytmp3', { name: 'ytmp3' }), true);
  const ownGate = createGate({ store: { get: () => p }, resolveActor: async () => owner });
  for (const name of ['ytmp3', 'menu', 'ativacoes'])
    assert.equal(await ownGate(sock, { jid: 'group@g.us', msg: {}, args: [] }, name, { name }), false);
  assert.equal(await ownGate(sock, { jid: 'group@g.us', args: [] }, 'boton'), true);
  assert.equal(await ownGate(sock, { jid: 'group@g.us', args: ['bot', 'on'] }, 'ativacoes'), true);
  assert.deepEqual(sent, []);
});
test('painel valida cargo, não aceita flags forjadas e responde no privado', async () => {
  const { createActivationHandler } = require('../src/commands/activations');
  let writes = 0;
  const sent = [];
  const sock = { sendMessage: async (j, c) => sent.push(c.text) };
  const handler = createActivationHandler({
    store: { get: defaults, update: () => writes++ },
    resolveActor: async () => member,
  });
  await handler(sock, { jid: 'g@g.us', args: ['bot', 'off'], isOwner: true, senderLevel: 3 });
  assert.equal(writes, 0);
  assert.match(sent.at(-1), /Somente/);
  await handler(sock, { jid: 'p@s.whatsapp.net', args: [] });
  assert.match(sent.at(-1), /dentro do grupo/);
});
test('dono é confirmado por identidade PN/LID e não pelo número logado', async t => {
  const previousOwner=process.env.BOT_OWNER;process.env.BOT_OWNER='5543920030769';t.after(()=>{if(previousOwner===undefined)delete process.env.BOT_OWNER;else process.env.BOT_OWNER=previousOwner;});
  const { resolveActor } = require('../src/activations/access');
  const sock = {
    user: { id: '5511888888888@s.whatsapp.net' },
    groupMetadata: async () => ({ participants: [] }),
  };
  const ctx = (sender) => ({ msg: { key: { remoteJid: '12099988@g.us', participant: sender } } });
  assert.equal((await resolveActor(sock, ctx('5543920030769@s.whatsapp.net'))).owner, true);
  assert.equal((await resolveActor(sock, ctx('5543920030769@lid'))).owner, false);
  assert.equal((await resolveActor(sock, ctx(sock.user.id))).owner, false);
});

test('donos adicionais precisam estar configurados explicitamente', () => {
  const { ownerNumbers } = require('../src/utils/owners');
  assert.deepEqual(
    ownerNumbers({
      BOT_OWNER: '5543920030769',
      BOT_OWNERS: '+5511999999999, 5511888888888; owner@lid',
    }),
    ['5543920030769', '5511999999999', '5511888888888'],
  );
});
test('conta logada só executa comandos próprios se for dona, sem loop de respostas', async () => {
  const Module = require('node:module');
  const filename = path.join(__dirname, '../src/handlers/message.js');
  const loaded = new Module(filename, module),
    commands = [];
  const helper = {
    PREFIX: '!',
    BOT_NAME: 'bot',
    cleanJid: (j) => j.replace(/:\d+@/, '@'),
    getNumber: (j) => j.split('@')[0],
    logger: { error: () => {} },
  };
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = (id) => {
      if (id === '../automation/anti-pv') return {createAntiPV:()=>({handle:async()=>false})};
      if (id === '../services/universal-currency') return {linkMessageWallet:async()=>{}};
      if (id === 'dotenv') return { config: () => {} };
      if (id === '../utils/helpers') return helper;
      if (id === '../isolation/context') return {run:(chat,fn)=>fn()};
      if (id === '../utils/owners') return { ownerNumbers: () => ['5543920030769'] };
      if (id === '../utils/database') return { upsertUser: () => {}, getUser: () => ({}) };
      if (id === '../core/eventBus') return { bus: { emit: () => {} }, EVENTS: {} };
      if (id === '../core/commandRegistry')
        return { execute: async (name, sock, ctx) => commands.push([name, ctx.sender]) };
      if (id === '../licensing/paid-access') return require('../src/licensing/paid-access'); // sem chave pública: trava desligada
      return {};
  };
  loaded._compile(fs.readFileSync(filename, 'utf8'), filename);
  const make = (body) => ({
    key: { remoteJid: '5511999999999@s.whatsapp.net', fromMe: true },
    message: { conversation: body },
  });
  await loaded.exports.handleMessage(
    { user: { id: '5543920030769:1@s.whatsapp.net' } },
    make('resposta normal'),
  );
  assert.equal(commands.length, 0);
  await loaded.exports.handleMessage(
    { user: { id: '5511888888888@s.whatsapp.net' } },
    make('!ativacoes'),
  );
  assert.equal(commands.length, 0);
  await loaded.exports.handleMessage(
    { user: { id: '5543920030769:1@s.whatsapp.net' } },
    make('!menu'),
  );
  assert.deepEqual(commands, [['menu', '5543920030769@s.whatsapp.net']]);
});
}
