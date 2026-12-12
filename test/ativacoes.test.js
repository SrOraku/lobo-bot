'use strict';
// Junção de arquivos de teste pequenos (ativações por grupo: diagnóstico, auditoria, números e advertências).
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
