'use strict';
// Fase C: gerenciamento inteligente do grupo e moderação contextual com revisão humana.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const migration = require('../src/config/migrations/036-gestao-grupo');
const { analyze, createGestaoStore, createGestao, createGestaoCommands, MODES } = require('../src/moderation/gestao');
const { createWarningStore } = require('../src/moderation/warnings');

const CHAT = '120363000000000001@g.us', ADMIN = '5511900000001@s.whatsapp.net', ANA = '5511900000002@s.whatsapp.net', BIA = '5511900000003@s.whatsapp.net';
function fixture(start = Date.UTC(2026, 11, 12, 15, 0)) {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE group_warnings(group_jid TEXT NOT NULL,user_jid TEXT NOT NULL,total INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(group_jid,user_jid));
    CREATE TABLE group_warning_events(id INTEGER PRIMARY KEY AUTOINCREMENT,group_jid TEXT NOT NULL,user_jid TEXT NOT NULL,actor TEXT NOT NULL,reason TEXT,event_id TEXT NOT NULL,created_at TEXT DEFAULT (datetime('now')),UNIQUE(group_jid,event_id));`);
  db.exec(migration.up);
  db.exec(migration.up); // idempotente
  const clock = { t: start };
  const now = () => clock.t;
  const store = createGestaoStore(db, { now });
  const sent = [];
  const sock = {
    user: { id: '5511999999999:1@s.whatsapp.net' },
    sendMessage: async (jid, data) => { sent.push({ jid, ...data }); return { key: { id: 'x' } }; },
    groupMetadata: async () => ({ subject: 'Alcateia', announce: false, participants: [{ id: ADMIN, admin: 'admin' }, { id: ANA }, { id: BIA }, { id: '5511999999999@s.whatsapp.net', admin: 'admin' }] }),
    groupSettingUpdate: async (jid, value) => sent.push({ jid, setting: value }),
  };
  return { db, store, clock, now, sent, sock };
}
const message = (text, extra = {}) => ({ key: { id: 'm' + Math.random(), remoteJid: CHAT, participant: ANA }, message: { extendedTextMessage: { text, contextInfo: extra } } });

test('036 cria só tabelas novas e a análise distingue golpe, ameaça, agressão dirigida e zoeira', () => {
  assert.equal(migration.version, 36);
  assert.match(migration.up, /CREATE TABLE IF NOT EXISTS group_rules/);
  assert.doesNotMatch(migration.up, /DROP|ALTER|DELETE/i);
  assert.equal(analyze('me passa o código que chegou no seu whats')[0].kind, 'golpe');
  assert.equal(analyze('me passa o código que chegou no seu whats')[0].objective, true);
  assert.equal(analyze('Renda extra! Lucro garantido, acesse bit.ly/xyz')[0].severity, 3);
  assert.equal(analyze('renda extra trabalhando pouco')[0].severity, 2);
  assert.equal(analyze('vou te pegar lá fora')[0].kind, 'ameaca');
  assert.deepEqual(analyze('seu idiota', { directed: true }).map(s => [s.kind, s.severity]), [['conflito', 2]]);
  assert.deepEqual(analyze('kkkkk idiota demais'), []);
  assert.equal(analyze('idiota kkkk', { directed: true }).length, 0);
  assert.equal(analyze('manda nude', { directed: true })[0].kind, 'assedio');
  assert.equal(analyze('manda nude').length, 0);
  assert.deepEqual(analyze('bom dia alcateia, que dia lindo'), []);
  assert.equal(MODES.length, 5);
});

test('moderação: desligada não grava; modo 2 alerta admins no privado; falsos positivos param de alertar', async () => {
  const f = fixture();
  const engine = createGestao({ store: f.store, now: f.now });
  assert.equal(await engine.observe(f.sock, message('me passa o código de verificação'), { jid: CHAT, sender: ANA, body: 'me passa o código de verificação' }), null);
  f.store.set(CHAT, { moderation_mode: 2 }, ADMIN);
  const first = await engine.observe(f.sock, message('me passa o código de verificação'), { jid: CHAT, sender: ANA, body: 'me passa o código de verificação' });
  assert.equal(first.kind, 'golpe'); assert.equal(first.deleted, false);
  const alert = f.sent.find(item => item.jid === ADMIN);
  assert.match(alert.text, /Possível golpe/); assert.match(alert.text, /Nada é punido sem aprovação/);
  assert.ok(!f.sent.some(item => item.jid === CHAT), 'nada aparece no grupo');
  assert.ok(!f.sent.some(item => item.jid.startsWith('5511999999999')), 'o bot não alerta a si mesmo');
  // Dois "ignorar" para a mesma pessoa e tipo silenciam novos alertas.
  f.store.review(CHAT, first.id, 'ignorado', ADMIN);
  const second = await engine.observe(f.sock, message('passa o código'), { jid: CHAT, sender: ANA, body: 'passa o código' });
  f.store.review(CHAT, second.id, 'ignorado', ADMIN);
  const before = f.sent.length;
  f.clock.t += 11 * 60_000;
  await engine.observe(f.sock, message('manda o código'), { jid: CHAT, sender: ANA, body: 'manda o código' });
  assert.equal(f.sent.length, before);
  assert.equal(f.store.pending(CHAT).length, 1, 'o sinal fica registrado para revisão');
});

test('moderação: modo 4 apaga só golpe objetivo; repetição, insistência e escalada; nunca pune sozinho', async () => {
  const f = fixture();
  const engine = createGestao({ store: f.store, now: f.now });
  f.store.set(CHAT, { moderation_mode: 4 }, ADMIN);
  const scam = message('Parabéns, você ganhou! Resgate seu prêmio em www.premio.xyz');
  const out = await engine.observe(f.sock, scam, { jid: CHAT, sender: ANA, body: scam.message.extendedTextMessage.text });
  assert.equal(out.deleted, true);
  assert.deepEqual(f.sent.find(item => item.delete)?.delete, scam.key);
  assert.match(f.sent.find(item => item.jid === CHAT && item.text).text, /Ninguém foi punido/);
  assert.equal(f.store.signal(CHAT, out.id).status, 'auto');
  // Agressão não é apagada.
  const fight = await engine.observe(f.sock, message('seu idiota', { mentionedJid: [BIA] }), { jid: CHAT, sender: ANA, body: 'seu idiota' });
  assert.equal(fight.deleted, false); assert.equal(fight.kind, 'conflito');
  await engine.observe(f.sock, message('lixo', { mentionedJid: [BIA] }), { jid: CHAT, sender: ANA, body: 'lixo' });
  const third = await engine.observe(f.sock, message('babaca', { mentionedJid: [BIA] }), { jid: CHAT, sender: ANA, body: 'babaca' });
  assert.equal(third.severity, 3, 'escalada: terceiro em 10 minutos');
  let rep;
  for (let i = 0; i < 4; i++) rep = await engine.observe(f.sock, message('compra meu curso'), { jid: CHAT, sender: BIA, body: 'compra meu curso' });
  assert.equal(rep.kind, 'repeticao');
  let ins;
  for (let i = 0; i < 6; i++) ins = await engine.observe(f.sock, message('oi oi', { mentionedJid: [ANA] }), { jid: CHAT, sender: BIA, body: 'oi oi ' + i });
  assert.equal(ins.kind, 'insistencia');
  assert.equal(f.db.prepare('SELECT count(*) n FROM group_warnings').get().n, 0, 'nenhuma advertência automática');
});

test('agenda abre e fecha uma vez por dia pelo caminho da LOBO SECURITY e respeita a emergência', async () => {
  const f = fixture(Date.UTC(2026, 11, 12, 1, 59)); // 22:59 em Brasília
  const operations = [];
  const security = () => ({ engine: { operation: async (_sock, jid, op, fn) => { operations.push(op); return fn(); } } });
  const engine = createGestao({ store: f.store, now: f.now, security });
  f.store.set(CHAT, { close_time: '23:00', open_time: '08:00' }, ADMIN);
  engine.attach(f.sock);
  await engine.tick();
  assert.equal(operations.length, 0);
  f.clock.t += 60_000; await engine.tick(); await engine.tick();
  assert.deepEqual(operations, [{ action: 'SETTINGS_CHANGE', target: 'announce', value: true }]);
  assert.ok(f.sent.some(item => item.setting === 'announcement'));
  assert.match(f.sent.find(item => item.text)?.text, /fechado pelo horário/);
  // Bot fora do ar no horário: não abre horas depois.
  f.clock.t = Date.UTC(2026, 11, 12, 14, 0); // 11:00
  await engine.tick();
  assert.equal(operations.length, 1);
  // Emergência ativa: agenda pausada.
  f.store.set(CHAT, { emergency: 1, last_close_day: null }, ADMIN);
  f.clock.t = Date.UTC(2026, 11, 13, 2, 1);
  await engine.tick();
  assert.equal(operations.length, 1);
  assert.equal(f.store.actions(CHAT).filter(row => row.action === 'FECHAMENTO_AGENDADO').length, 1);
});

test('advertências expiram depois de N dias sem nova, com registro no histórico', () => {
  const f = fixture();
  const warnings = createWarningStore(f.db);
  warnings.add(CHAT, ANA, ADMIN, 'spam', 'e1');
  f.db.prepare("UPDATE group_warning_events SET created_at=datetime('now','-40 days')").run();
  warnings.add(CHAT, BIA, ADMIN, 'spam', 'e2');
  f.clock.t = Date.now();
  const engine = createGestao({ store: f.store, now: f.now, warnings: () => warnings });
  assert.equal(engine.expireWarnings(), 0, 'desligado por padrão');
  f.store.set(CHAT, { warn_expiry_days: 30 }, ADMIN);
  assert.equal(engine.expireWarnings(), 1);
  assert.equal(warnings.get(CHAT, ANA), 0); assert.equal(warnings.get(CHAT, BIA), 1);
  assert.equal(f.store.actions(CHAT)[0].action, 'ADVERTENCIAS_EXPIRADAS');
});

function commandsFixture() {
  const f = fixture();
  const manager = { features: { antiflood: false, antispam: true, antilink: false }, calls: [],
    isEnabled(_jid, id) { return !!this.features[id]; },
    async set(_jid, ids, value) { this.calls.push([ids, value]); for (const id of ids) this.features[id] = value; },
    diagnostics: () => [{ id: 'antilink', name: 'AntiLink', enabled: true, issues: ['BOT_NAO_ADMIN'] }] };
  const executed = [];
  const announce = [];
  const commands = createGestaoCommands({ store: () => f.store, now: f.now, manager: () => manager,
    engine: () => ({ setAnnouncement: async (_s, _j, closed) => announce.push(closed) }),
    resolveActor: async () => ({ admin: true, botAdmin: true }),
    execute: async (name, _sock, ctx) => executed.push({ name, ctx }) });
  const ctx = (args = [], level = 1, extra = {}) => ({ jid: CHAT, sender: level ? ADMIN : ANA, senderLevel: level, args, PREFIX: '!', msg: { key: { id: 'c' + Math.random(), remoteJid: CHAT }, message: {} }, ...extra });
  const last = () => f.sent.at(-1).text;
  return { f, manager, executed, announce, commands, ctx, last };
}

test('regras, moderação, agenda e expiração: membros consultam, só admins alteram', async () => {
  const { f, commands: c, ctx, last } = commandsFixture();
  await c.regras(f.sock, ctx()); assert.match(last(), /ainda não tem regras/);
  await c.setregras(f.sock, ctx(['Respeito', '|', 'Sem', 'spam'], 0)); assert.match(last(), /Só administradores/);
  await c.setregras(f.sock, ctx(['*Respeito*', '|', 'Sem', 'spam']));
  await c.regras(f.sock, ctx([], 0)); assert.match(last(), /▸ Respeito/); assert.match(last(), /▸ Sem spam/);
  await c.moderacao(f.sock, ctx(['3'], 0)); assert.match(last(), /Só administradores/);
  await c.moderacao(f.sock, ctx(['3'])); assert.equal(f.store.settings(CHAT).moderation_mode, 3);
  await c.moderacao(f.sock, ctx(['9'])); assert.equal(f.store.settings(CHAT).moderation_mode, 3);
  await c.agendargrupo(f.sock, ctx(['abrir', '8h', 'fechar', '23:30']));
  assert.deepEqual([f.store.settings(CHAT).open_time, f.store.settings(CHAT).close_time], ['08:00', '23:30']);
  await c.agendargrupo(f.sock, ctx(['abrir', '25:00'])); assert.match(last(), /❌/);
  await c.agendargrupo(f.sock, ctx(['off'])); assert.equal(f.store.settings(CHAT).open_time, null);
  await c.expiraradv(f.sock, ctx(['30'])); assert.equal(f.store.settings(CHAT).warn_expiry_days, 30);
  await c.expiraradv(f.sock, ctx(['400'])); assert.equal(f.store.settings(CHAT).warn_expiry_days, 30);
  await c.historicoadm(f.sock, ctx());
  assert.match(last(), /regras atualizadas/); assert.match(last(), /moderacao modo/);
  await c.configgrupo(f.sock, ctx([], 0)); assert.match(last(), /CONFIGURAÇÃO DO GRUPO/);
  await c.diagnosticogrupo(f.sock, ctx()); assert.match(last(), /AntiLink/);
  await c.permissoes(f.sock, ctx([], 0)); assert.match(last(), /SUAS PERMISSÕES/);
  await c.relatoriogrupo(f.sock, ctx(['7'])); assert.match(last(), /RELATÓRIO •/); assert.match(last(), /falaram no período:\* 0\b/);
});

test('revisão humana: aprovar aplica pelo !advertir; ignorar registra falso positivo; cada sinal uma vez', async () => {
  const { f, commands: c, ctx, last, executed } = commandsFixture();
  const id = f.store.addSignal(CHAT, { sender: ANA, target: BIA, kind: 'conflito', severity: 2, reason: 'Xingamento dirigido.', excerpt: 'seu idiota' });
  const other = f.store.addSignal(CHAT, { sender: BIA, kind: 'golpe', severity: 2, reason: 'Promessa.' });
  await c.revisarpunicao(f.sock, ctx([], 0)); assert.match(last(), /Só administradores/);
  await c.revisarpunicao(f.sock, ctx()); assert.match(last(), new RegExp('#' + id)); assert.match(last(), /seu idiota/);
  await c.revisarpunicao(f.sock, ctx(['aprovar', String(id), 'xingou', 'a', 'Bia']));
  assert.equal(executed.length, 1); assert.equal(executed[0].name, 'advertir');
  assert.deepEqual(executed[0].ctx.msg.message.extendedTextMessage.contextInfo.mentionedJid, [ANA]);
  assert.equal(executed[0].ctx.args.join(' '), 'xingou a Bia');
  await c.revisarpunicao(f.sock, ctx(['aprovar', String(id)])); assert.match(last(), /já revisado/);
  assert.equal(executed.length, 1);
  await c.revisarpunicao(f.sock, ctx(['ignorar', String(other)])); assert.match(last(), /falso positivo/);
  assert.equal(f.store.signal(CHAT, other).status, 'ignorado');
  await c.revisarpunicao(f.sock, ctx()); assert.match(last(), /Nada aguardando/);
});

test('emergência fecha, liga só as proteções desligadas e devolve o estado anterior', async () => {
  const { f, commands: c, ctx, manager, announce } = commandsFixture();
  await c.emergencia(f.sock, ctx(['on'], 0)); assert.equal(announce.length, 0);
  await c.emergencia(f.sock, ctx(['on', 'ataque', 'de', 'spam']));
  assert.deepEqual(announce, [true]);
  assert.deepEqual(manager.calls, [[['antiflood', 'antilink'], true]]);
  assert.equal(f.store.settings(CHAT).emergency, 1);
  assert.match(f.sent.at(-1).text, /ataque de spam/);
  await c.emergencia(f.sock, ctx(['off']));
  assert.deepEqual(announce, [true, false]);
  assert.deepEqual(manager.calls.at(-1), [['antiflood', 'antilink'], false]);
  assert.equal(manager.features.antispam, true, 'o que já estava ligado continua ligado');
  assert.equal(f.store.settings(CHAT).emergency, 0);
  assert.deepEqual(f.store.actions(CHAT).map(row => row.action), ['EMERGENCIA_ENCERRADA', 'EMERGENCIA_ATIVADA']);
});

test('comandos novos registram sem colidir e ficam no menu de grupo, sem crescer o menu adm', () => {
  const names = [];
  require('../src/moderation/gestao').registerGestaoCommands(def => { names.push(def.name, ...(def.aliases || [])); assert.equal(def.category, 'grupo'); assert.equal(def.groupOnly, true); });
  assert.equal(new Set(names).size, names.length);
  for (const name of ['regras', 'historicoadm', 'emergencia', 'agendargrupo', 'moderacao', 'revisarpunicao', 'listabranca']) assert.ok(names.includes(name));
});
