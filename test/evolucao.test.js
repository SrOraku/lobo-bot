'use strict';
// Fases C, D e E do LOBO-BOT Evolution: gestão e moderação contextual, estatísticas do grupo e ferramentas.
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

test('sem licença ativa a agenda não abre nem fecha o grupo; com a licença de volta, segue normal', async () => {
  const f = fixture(Date.UTC(2026, 11, 12, 2, 0)); // 23:00 em Brasília
  const operations = [];
  const security = () => ({ engine: { operation: async (_sock, jid, op, fn) => { operations.push(op); return fn(); } } });
  let licensed = false;
  const engine = createGestao({ store: f.store, now: f.now, security, licensed: () => licensed });
  f.store.set(CHAT, { close_time: '23:00', open_time: '08:00' }, ADMIN);
  engine.attach(f.sock);
  await engine.tick(); await engine.tick();
  assert.equal(operations.length, 0, 'sem licença o grupo não fecha');
  assert.equal(f.sent.length, 0, 'e nada é enviado');
  licensed = true;
  await engine.tick();
  assert.equal(operations.length, 1, 'licença de volta dentro da janela de 10 minutos: fecha uma vez');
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

// ── Fase D: inteligência do grupo (estatísticas agregadas) ──
{
const stats = require('../src/stats/grupo');
const statsMigration = require('../src/config/migrations/037-estatisticas-grupo');
function statsFixture(start = Date.UTC(2026, 11, 10, 15, 0)) { // quarta, 12h em Brasília
  const db = new Database(':memory:');
  db.exec(statsMigration.up); db.exec(statsMigration.up);
  const clock = { t: start }, now = () => clock.t;
  const store = stats.createStatsStore(db);
  const enabledChats = new Set([CHAT]);
  const engine = stats.createGroupStats({ store, now, enabled: chat => enabledChats.has(chat) });
  const sent = [];
  const sock = { sendMessage: async (jid, data) => { sent.push({ jid, ...data }); }, groupMetadata: async () => ({ participants: Array.from({ length: 10 }, (_, i) => ({ id: i + '@s.whatsapp.net' })) }) };
  const commands = stats.createStatsCommands({ store: () => store, engine: () => engine, now, enabled: chat => enabledChats.has(chat) });
  const ctx = (args = [], level = 0) => ({ jid: CHAT, sender: level ? ADMIN : ANA, senderLevel: level, args, PREFIX: '!', msg: { key: { id: 'k' } } });
  return { db, clock, store, engine, sent, sock, commands, ctx, enabledChats, last: () => sent.at(-1).text };
}

test('037 é aditiva e as estatísticas não guardam texto nem quem falou', () => {
  assert.equal(statsMigration.version, 37);
  assert.doesNotMatch(statsMigration.up, /DROP|ALTER|DELETE/i);
  const f = statsFixture();
  f.engine.message({ jid: CHAT, sender: ANA, isGroup: true, body: 'segredo muito pessoal' });
  f.engine.message({ jid: CHAT, sender: ANA, isGroup: true, body: 'outra' });
  f.engine.message({ jid: CHAT, sender: BIA, isGroup: true, body: 'oi' });
  f.engine.message({ jid: '999@g.us', sender: BIA, isGroup: true, body: 'grupo desligado' });
  f.engine.message({ jid: ANA, sender: ANA, isGroup: false, body: 'privado' });
  f.engine.command({ jid: CHAT, name: 'menu' });
  f.engine.flush();
  const dump = JSON.stringify(f.db.prepare("SELECT * FROM group_stats_active").all()) + JSON.stringify(f.db.prepare('SELECT * FROM group_stats_hourly').all());
  assert.doesNotMatch(dump, /segredo|5511900000002|5511900000003/);
  assert.deepEqual(f.db.prepare('SELECT hour,messages,commands FROM group_stats_hourly').all(), [{ hour: 12, messages: 3, commands: 1 }]);
  assert.equal(f.store.actives(CHAT, '2026-12-10', '2026-12-10'), 2);
  assert.equal(f.db.prepare("SELECT count(*) n FROM group_stats_hourly WHERE chat_jid<>?").get(CHAT).n, 0, 'grupo com estatística desligada não conta');
  assert.equal(f.engine.flush(), 0, 'nada pendente depois de gravar');
});

test('statsgrupo compara períodos; horários, top comandos, resumos e crescimento usam só agregados', async () => {
  const f = statsFixture(Date.UTC(2026, 11, 3, 23, 0)); // quinta anterior, 20h
  for (let i = 0; i < 4; i++) f.engine.message({ jid: CHAT, sender: ANA, isGroup: true });
  f.engine.flush();
  f.clock.t = Date.UTC(2026, 11, 10, 23, 0); // 20h
  for (let i = 0; i < 6; i++) f.engine.message({ jid: CHAT, sender: i % 2 ? ANA : BIA, isGroup: true });
  f.clock.t = Date.UTC(2026, 11, 10, 12, 0); // 09h
  f.engine.message({ jid: CHAT, sender: ANA, isGroup: true });
  for (const name of ['menu', 'menu', 'perfil']) f.engine.command({ jid: CHAT, name });
  f.engine.participants({ id: CHAT, participants: ['a', 'b'], action: 'add' });
  f.engine.participants({ id: CHAT, participants: ['c'], action: 'remove' });
  f.engine.participants({ id: CHAT, participants: ['d'], action: 'promote' });
  await f.commands.statsgrupo(f.sock, f.ctx(['7']));
  assert.match(f.last(), /Mensagens:\* 7 \(▲ 75%\)/);
  assert.match(f.last(), /Membros ativos:\* 2 de 10 \(20%\)/);
  assert.match(f.last(), /Horário mais movimentado:\* 20h/);
  assert.match(f.last(), /Entradas:\* 2 • \*Saídas:\* 1/);
  await f.commands.horariosgrupo(f.sock, f.ctx());
  assert.match(f.last(), /Pico:\* 20h/); assert.match(f.last(), /DIAS DA SEMANA/);
  await f.commands.topcomandos(f.sock, f.ctx());
  assert.match(f.last(), /🥇 .*menu.* — 2×/); assert.match(f.last(), /🥈 .*perfil.* — 1×/);
  await f.commands.resumodia(f.sock, f.ctx());
  assert.match(f.last(), /RESUMO DE HOJE/); assert.match(f.last(), /Mensagens:\* 7 \(novo\)/);
  await f.commands.resumosemana(f.sock, f.ctx());
  assert.match(f.last(), /mais animada/);
  await f.commands.crescimento(f.sock, f.ctx(['30']));
  assert.match(f.last(), /Saldo:\* \+1/); assert.match(f.last(), /\+2 \/ −1/);
  f.enabledChats.delete(CHAT);
  await f.commands.statsgrupo(f.sock, f.ctx());
  assert.match(f.last(), /estatísticas estão desligadas/);
});

test('sem licença ativa a meta batida não é anunciada; com a licença de volta, sai uma vez', async () => {
  const f = statsFixture();
  let licensed = false;
  const now = () => f.clock.t, enabled = chat => f.enabledChats.has(chat);
  const engine = stats.createGroupStats({ store: f.store, now, enabled, licensed: () => licensed });
  const commands = stats.createStatsCommands({ store: () => f.store, engine: () => engine, now, enabled });
  await commands.metasgrupo(f.sock, f.ctx(['mensagens', '3'], 1));
  const before = f.sent.length;
  engine.attach(f.sock);
  for (let i = 0; i < 3; i++) engine.message({ jid: CHAT, sender: ANA, isGroup: true });
  await engine.tick(); await engine.tick();
  assert.equal(f.sent.length, before, 'nada é enviado sem licença');
  licensed = true;
  await engine.tick(); await engine.tick();
  assert.equal(f.sent.filter(m => /META DA SEMANA BATIDA/.test(m.text)).length, 1);
});

test('metas: só admins definem; aviso uma vez por semana; a semana começa na segunda', async () => {
  assert.equal(stats.weekStart('2026-12-13'), '2026-12-07'); // domingo → segunda anterior
  assert.equal(stats.weekStart('2026-12-07'), '2026-12-07');
  const f = statsFixture();
  await f.commands.metasgrupo(f.sock, f.ctx(['mensagens', '3']));
  assert.match(f.last(), /Só administradores/);
  await f.commands.metasgrupo(f.sock, f.ctx(['mensagens', '3'], 1));
  await f.commands.metasgrupo(f.sock, f.ctx(['ativos', 'x'], 1)); assert.match(f.last(), /❌/);
  f.engine.attach(f.sock);
  for (let i = 0; i < 3; i++) f.engine.message({ jid: CHAT, sender: ANA, isGroup: true });
  await f.engine.tick(); await f.engine.tick();
  assert.equal(f.sent.filter(m => /META DA SEMANA BATIDA/.test(m.text)).length, 1);
  await f.commands.metasgrupo(f.sock, f.ctx());
  assert.match(f.last(), /✅/); assert.match(f.last(), /3\/3/);
  f.clock.t += 7 * 86_400_000; // semana seguinte: zera
  await f.engine.tick();
  assert.equal(f.sent.filter(m => /META DA SEMANA BATIDA/.test(m.text)).length, 1);
  await f.commands.metasgrupo(f.sock, f.ctx(['off'], 1)); assert.match(f.last(), /removidas/);
  assert.deepEqual(f.store.goals(CHAT), []);
});

test('limpeza respeita a retenção e os comandos registram no menu stats sem colidir', () => {
  const f = statsFixture();
  f.store.write({ hourly: [{ chat: CHAT, day: '2026-01-01', hour: 1, messages: 1, commands: 0 }], active: [{ chat: CHAT, day: '2026-11-01', member: 'x', messages: 1 }, { chat: CHAT, day: '2026-12-01', member: 'y', messages: 1 }], commands: [], flow: [] });
  f.store.purge('2026-12-10');
  assert.equal(f.db.prepare('SELECT count(*) n FROM group_stats_hourly').get().n, 0);
  assert.deepEqual(f.db.prepare('SELECT member FROM group_stats_active').all(), [{ member: 'y' }]);
  const names = [];
  stats.registerStatsCommands(def => { names.push(def.name, ...(def.aliases || [])); assert.equal(def.category, 'stats'); });
  assert.equal(new Set(names).size, names.length);
  assert.ok(require('../src/activations/registry').feature('statsgrupo'), 'liga e desliga pela central de ativações');
});
}

// ── Fase E: ferramentas ──
{
const tools = require('../src/tools/ferramentas');
const toolsMigration = require('../src/config/migrations/038-ferramentas');
function toolsFixture({ fetch } = {}) {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(toolsMigration.up); db.exec(toolsMigration.up);
  const clock = { t: Date.UTC(2026, 11, 12, 15, 0) }, now = () => clock.t;
  const store = tools.createListStore(db, { now });
  const weather = tools.createWeather({ now, fetch, dailyLimit: 3 });
  const executed = [], sent = [];
  let seq = 0;
  const commands = tools.createToolCommands({ lists: () => store, weather: () => weather, now, execute: async (name, _s, ctx) => executed.push({ name, ctx }), random: n => (seq++ * 7) % n });
  const sock = { user: { id: '5511999999999:2@s.whatsapp.net' }, sendMessage: async (jid, data) => { sent.push({ jid, ...data }); },
    groupMetadata: async () => ({ participants: [ADMIN, ANA, BIA, '5511999999999@s.whatsapp.net'].map(id => ({ id })) }) };
  const ctx = (args = [], extra = {}) => ({ jid: CHAT, sender: ANA, senderLevel: 0, isGroup: true, args, PREFIX: '!', msg: { key: { id: 'q' }, message: {} }, ...extra });
  return { db, clock, store, weather, executed, sent, sock, commands, ctx, last: () => sent.at(-1).text };
}

test('calculadora sem eval: precedência, porcentagem, funções e erros claros', () => {
  const c = tools.calculate;
  assert.equal(c('(2+3)*4'), 20); assert.equal(c('2+3*4'), 14); assert.equal(c('2^3^2'), 512); assert.equal(c('-3^2'), -9);
  assert.equal(c('15% de 230'), 34.5); assert.equal(c('1.234,5 + 0,5'), 1235); assert.equal(c('raiz(144) + 2^10'), 1036);
  assert.equal(c('sen(30)'), 0.5); assert.equal(c('7 mod 3'), 1); assert.equal(c('2x3'), 6); assert.equal(c('0.1+0.2'), 0.3);
  assert.throws(() => c('1/0'), /Divisão por zero/); assert.throws(() => c('2+'), /terminou/); assert.throws(() => c('(1+2'), /parêntese/);
  assert.throws(() => c('process.exit()'), /Não entendi/); assert.throws(() => c('constructor'), /Não entendi/); assert.throws(() => c('9'.repeat(201)), /longa/);
});

test('conversor de unidades e temperatura, sem misturar grandezas', () => {
  assert.equal(Number(tools.convert(10, 'km', 'milhas').value.toFixed(4)), 6.2137);
  assert.equal(tools.convert(30, 'C', 'F').value, 86);
  assert.equal(Number(tools.convert(0, 'k', 'c').value.toFixed(2)), -273.15);
  assert.equal(tools.convert(2, 'h', 'min').value, 120);
  assert.equal(tools.convert(1, 'GB', 'MB').value, 1024);
  assert.equal(tools.convert(1, 'm²', 'ha').value, 1e-4);
  assert.throws(() => tools.convert(1, 'kg', 'km'), /massa em comprimento/);
  assert.throws(() => tools.convert(1, 'parsec', 'km'), /desconhecida/);
  assert.throws(() => tools.convert(-300, 'c', 'f'), /zero absoluto/);
});

test('QR code, equipes, calendário e cronômetro', async () => {
  const matrix = tools.qrMatrix('https://exemplo.com/çá');
  assert.equal(matrix.length, matrix[0].length); assert.ok(matrix.length >= 21);
  assert.ok(matrix[0].slice(0, 7).every(Boolean), 'padrão de posição no canto');
  const png = await tools.qrImage('oi');
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  const teams = tools.splitTeams(['a', 'b', 'c', 'd', 'e'], 2);
  assert.deepEqual(teams.map(t => t.length).sort(), [2, 3]); assert.deepEqual(teams.flat().sort(), ['a', 'b', 'c', 'd', 'e']);
  const cal = tools.calendarMonth(2026, 12, 12);
  assert.equal(cal[0], 'Dom Seg Ter Qua Qui Sex Sáb'); assert.equal(cal[1], '          1   2   3   4   5'); assert.match(cal[2], /\*12$/);
  assert.equal(tools.calendarMonth(2028, 2).at(-1).trim().split(/\s+/).at(-1), '29', 'ano bissexto');
  const f = toolsFixture();
  await f.commands.equipes(f.sock, f.ctx(['2']));
  assert.match(f.last(), /EQUIPES SORTEADAS/);
  assert.deepEqual(f.sent.at(-1).mentions.sort(), [ADMIN, ANA, BIA].sort(), 'o bot fica de fora');
  await f.commands.equipes(f.sock, f.ctx(['3', 'Ana,', 'Bia']));
  assert.match(f.last(), /pelo menos 3/);
  await f.commands.calendario(f.sock, f.ctx(['dezembro', '2026']));
  assert.match(f.last(), /DEZEMBRO `2026`/); assert.match(f.last(), /Natal/);
  await f.commands.cronometro(f.sock, f.ctx());
  f.clock.t += 83_400;
  await f.commands.cronometro(f.sock, f.ctx()); assert.match(f.last(), /00:01:23,4/);
  await f.commands.cronometro(f.sock, f.ctx(['parar'])); assert.match(f.last(), /parado/);
  await f.commands.cronometro(f.sock, f.ctx(['parar'])); assert.match(f.last(), /Nenhum cronômetro/);
});

test('timer usa o !lembrete; listas com limites e permissão para apagar', async () => {
  const f = toolsFixture();
  await f.commands.timer(f.sock, f.ctx(['1h30m', 'tirar', 'o', 'bolo']));
  assert.equal(f.executed[0].name, 'lembrete');
  assert.equal(f.executed[0].ctx.argText, '1h30m ⏲️ Tempo esgotado (1h30m)! tirar o bolo');
  await f.commands.timer(f.sock, f.ctx(['amanhã'])); assert.match(f.last(), /Use/);
  assert.equal(f.executed.length, 1);
  await f.commands.lista(f.sock, f.ctx(['Compras', 'add', 'pão;', 'leite;', '*café*']));
  assert.match(f.last(), /COMPRAS/); assert.match(f.last(), /⬜ \*3\.\* café/);
  await f.commands.lista(f.sock, f.ctx(['compras', 'feito', '1'])); assert.match(f.last(), /✅ \*1\.\* ~pão~/);
  await f.commands.lista(f.sock, f.ctx(['compras', 'remover', '9'])); assert.match(f.last(), /inválido/);
  await f.commands.lista(f.sock, f.ctx(['compras', 'limpar'])); assert.match(f.last(), /1 item/);
  await f.commands.lista(f.sock, f.ctx()); assert.match(f.last(), /compras\* — 0\/2/);
  await f.commands.lista(f.sock, f.ctx(['compras', 'apagar'], { sender: BIA })); assert.match(f.last(), /Só quem criou/);
  for (let i = 0; i < 60; i++) f.store.add(f.store.list(CHAT, 'compras').id, 'x' + i, ANA);
  await f.commands.lista(f.sock, f.ctx(['compras', 'add', 'mais'])); assert.match(f.last(), /já tem 50/);
  await f.commands.lista(f.sock, f.ctx(['compras', 'apagar'], { sender: BIA, senderLevel: 1 })); assert.match(f.last(), /apagada/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM tool_list_items').get().n, 0);
  for (let i = 0; i < 15; i++) f.store.create(CHAT, 'l' + i, ANA);
  await f.commands.lista(f.sock, f.ctx(['nova', 'add', 'x'])); assert.match(f.last(), /Limite de 15 listas/);
});

test('clima: Open-Meteo com cache, limite diário e erros honestos', async () => {
  const calls = [];
  const fetch = async url => { calls.push(url); return { ok: true, json: async () => (url.includes('geocoding')
    ? { results: [{ name: 'Campinas', admin1: 'São Paulo', country: 'Brasil', country_code: 'BR', latitude: -22.9, longitude: -47.06 }] }
    : { current: { temperature_2m: 27.4, apparent_temperature: 29.1, relative_humidity_2m: 60, weather_code: 2, wind_speed_10m: 11, precipitation: 0 },
        daily: { time: ['2026-12-12', '2026-12-13', '2026-12-14'], weather_code: [2, 63, 0], temperature_2m_min: [18, 19, 17], temperature_2m_max: [30, 26, 31], precipitation_probability_max: [10, 80, 0] } }) }; };
  const f = toolsFixture({ fetch });
  await f.commands.clima(f.sock, f.ctx(['Campinas']));
  assert.match(f.last(), /Campinas, São Paulo, Brasil/); assert.match(f.last(), /27°C/); assert.match(f.last(), /Amanhã: 🌧️ 19° \/ 26° • 💧 80%/);
  await f.commands.clima(f.sock, f.ctx(['campinas']));
  assert.equal(calls.length, 2, 'segunda consulta vem do cache');
  assert.match(calls[0], /name=Campinas/);
  const down = toolsFixture({ fetch: async () => ({ ok: false, status: 503 }) });
  await down.commands.clima(down.sock, down.ctx(['Recife'])); assert.match(down.last(), /não respondeu/);
  const none = toolsFixture({ fetch: async () => ({ ok: true, json: async () => ({}) }) });
  await none.commands.clima(none.sock, none.ctx(['Xyzabc'])); assert.match(none.last(), /não encontrada/);
  for (const city of ['a', 'b']) await none.commands.clima(none.sock, none.ctx([city]));
  await none.commands.clima(none.sock, none.ctx(['c'])); assert.match(none.last(), /Limite de 3/);
});

test('ferramentas registram no menu ferramentas sem colidir', () => {
  const names = [];
  tools.registerToolCommands(def => { names.push(def.name, ...(def.aliases || [])); assert.equal(def.category, 'ferramentas'); });
  assert.equal(new Set(names).size, names.length);
  assert.equal(toolsMigration.version, 38); assert.doesNotMatch(toolsMigration.up, /DROP |ALTER |DELETE FROM/i);
});
}

// ── Fase F: automações e comunidade ──
{
const rot = require('../src/automation/rotinas');
const rotMigration = require('../src/config/migrations/039-automacoes-comunidade');
const { parseReminder } = require('../src/scheduler/service');
function rotFixture(start = Date.UTC(2026, 11, 12, 15, 0)) { // sábado, 12h em Brasília
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(rotMigration.up); db.exec(rotMigration.up);
  const clock = { t: start }, now = () => clock.t;
  const store = rot.createRoutineStore(db, { now });
  const engine = rot.createRoutines({ store, now });
  const sent = [];
  const sock = { sendMessage: async (jid, data) => { sent.push({ jid, ...data }); } };
  engine.attach(sock);
  const features = { lobovivo: true };
  const commands = rot.createRoutineCommands({ store: () => store, engine: () => engine, now, parseWhen: parseReminder, manager: () => ({ isEnabled: (_j, id) => !!features[id] }) });
  const ctx = (args = [], extra = {}) => ({ jid: CHAT, sender: ANA, senderLevel: 0, args, PREFIX: '!', msg: { key: { id: 'r' } }, ...extra });
  const admin = args => ctx(args, { sender: ADMIN, senderLevel: 1 });
  return { db, clock, store, engine, sent, sock, commands, ctx, admin, last: () => sent.at(-1).text };
}

test('039 é aditiva; silêncio atravessa a meia-noite; tempo restante legível', () => {
  assert.equal(rotMigration.version, 39); assert.doesNotMatch(rotMigration.up, /DROP |ALTER |DELETE FROM/i);
  assert.equal(rot.inWindow('23:30', '23:00', '07:00'), true); assert.equal(rot.inWindow('06:59', '23:00', '07:00'), true);
  assert.equal(rot.inWindow('07:00', '23:00', '07:00'), false); assert.equal(rot.inWindow('13:00', '12:00', '14:00'), true);
  assert.equal(rot.inWindow('13:00', null, null), false);
  assert.equal(rot.remaining(3 * 86_400_000 + 5 * 3_600_000), '3 dias 5h'); assert.equal(rot.remaining(25 * 60_000), '25min');
});

test('pausa geral e horário de silêncio: só admins mudam; calam reações; painel mostra tudo', async () => {
  const f = rotFixture();
  await f.commands.automacoes(f.sock, f.ctx(['pausar'])); assert.match(f.last(), /Só administradores/);
  await f.commands.autoreacao(f.sock, f.admin(['add', 'bom', 'dia', '☀️']));
  await f.commands.autoreacao(f.sock, f.admin(['add', 'sem', 'emoji']));
  assert.match(f.last(), /❌/);
  const msg = { key: { id: 'm1', remoteJid: CHAT } };
  assert.equal(await f.engine.react(f.sock, msg, { jid: CHAT, body: 'Bom dia, alcateia!' }), true);
  assert.deepEqual(f.sent.at(-1).react, { text: '☀️', key: msg.key });
  assert.equal(await f.engine.react(f.sock, msg, { jid: CHAT, body: 'bom dia de novo' }), false, 'intervalo mínimo entre reações');
  f.clock.t += 10_000;
  assert.equal(await f.engine.react(f.sock, msg, { jid: CHAT, body: 'bombom diamante' }), false, 'só palavra inteira');
  await f.commands.automacoes(f.sock, f.admin(['pausar']));
  assert.equal(f.engine.resting(CHAT), true);
  assert.equal(await f.engine.react(f.sock, msg, { jid: CHAT, body: 'bom dia' }), false);
  await f.commands.automacoes(f.sock, f.ctx());
  assert.match(f.last(), /PAUSADAS/); assert.match(f.last(), /Reações automáticas \(1\)/); assert.match(f.last(), /🟢 Lobo Vivo/);
  await f.commands.automacoes(f.sock, f.admin(['retomar']));
  assert.equal(f.engine.resting(CHAT), false);
  await f.commands.horariosilencio(f.sock, f.admin(['11:00', '13:00']));
  assert.equal(f.engine.resting(CHAT), true, '12h está dentro do silêncio');
  await f.commands.horariosilencio(f.sock, f.admin(['25:00', '7']));
  assert.match(f.last(), /❌/);
  await f.commands.horariosilencio(f.sock, f.admin(['off']));
  assert.equal(f.engine.resting(CHAT), false);
  assert.equal(rot.resting('nao-e-grupo'), false, 'nunca lança erro');
});

test('sem licença ativa a contagem regressiva não é anunciada nem dada como anunciada', async () => {
  const f = rotFixture();
  let licensed = false;
  const engine = rot.createRoutines({ store: f.store, now: () => f.clock.t, licensed: () => licensed });
  engine.attach(f.sock);
  await f.commands.contagemregressiva(f.sock, f.admin(['14/12', '10:00', 'Festa']));
  const before = f.sent.length;
  f.clock.t = Date.UTC(2026, 11, 14, 13, 1); // segunda 10:01
  await engine.tick(); await engine.tick();
  assert.equal(f.sent.length, before, 'nada sai sem licença');
  licensed = true;
  await engine.tick(); await engine.tick();
  assert.equal(f.sent.filter(m => /CHEGOU O DIA/.test(m.text || '')).length, 1, 'com a licença de volta, sai uma vez');
});

test('contagem regressiva: anuncia uma vez, espera o silêncio, aviso diário às 9h e não anuncia atrasado', async () => {
  const f = rotFixture();
  await f.commands.contagemregressiva(f.sock, f.admin(['14/12', '10:00', 'Festa', 'da', 'alcateia', 'diario']));
  assert.match(f.last(), /Contagem #1 criada:\* Festa da alcateia/); assert.match(f.last(), /Aviso todo dia/);
  await f.commands.contagemregressiva(f.sock, f.ctx(['20/12', 'Outra'])); assert.match(f.last(), /Só administradores/);
  await f.commands.contagemregressiva(f.sock, f.ctx()); assert.match(f.last(), /faltam \*1 dia 22h\*/);
  f.clock.t = Date.UTC(2026, 11, 13, 12, 5); // domingo 09:05
  await f.engine.tick(); await f.engine.tick();
  assert.equal(f.sent.filter(m => /Faltam/.test(m.text || '')).length, 1);
  f.store.setSettings(CHAT, { quiet_start: '10:00', quiet_end: '11:00' }); f.engine.invalidate(CHAT);
  f.clock.t = Date.UTC(2026, 11, 14, 13, 0); // segunda 10:00, em silêncio
  await f.engine.tick();
  assert.ok(!f.sent.some(m => /CHEGOU/.test(m.text || '')));
  f.clock.t = Date.UTC(2026, 11, 14, 14, 1); f.engine.invalidate(CHAT);
  await f.engine.tick(); await f.engine.tick();
  assert.equal(f.sent.filter(m => /CHEGOU O DIA/.test(m.text || '')).length, 1);
  await f.commands.contagemregressiva(f.sock, f.admin(['15/12', 'Velha']));
  f.clock.t = Date.UTC(2026, 11, 20, 14, 0);
  await f.engine.tick();
  assert.equal(f.sent.filter(m => /CHEGOU O DIA/.test(m.text || '')).length, 1, 'bot fora do ar por dias: não anuncia atrasado');
});

test('sugestões: voto único por pessoa, revisão só por admins e ranking por votos', async () => {
  const f = rotFixture();
  await f.commands.sugestao(f.sock, f.ctx(['curto'])); assert.match(f.last(), /pelo menos 8/);
  await f.commands.sugestao(f.sock, f.ctx(['torneio', 'de', 'gartic', 'no', 'sábado']));
  await f.commands.sugestao(f.sock, f.ctx(['noite', 'de', 'karaokê'], { sender: BIA }));
  await f.commands.sugestao(f.sock, f.ctx(['votar', '2']));
  await f.commands.sugestao(f.sock, f.ctx(['votar', '2'])); assert.match(f.last(), /já votou/);
  await f.commands.sugestao(f.sock, f.ctx(['votar', '1'])); assert.match(f.last(), /já votou/, 'o autor já conta como voto');
  await f.commands.sugestao(f.sock, f.ctx());
  assert.ok(f.last().indexOf('#2') < f.last().indexOf('#1'), 'mais votada primeiro');
  await f.commands.sugestao(f.sock, f.ctx(['aprovar', '2'])); assert.match(f.last(), /Só administradores/);
  await f.commands.sugestao(f.sock, f.admin(['aprovar', '2']));
  assert.match(f.last(), /Sugestão #2 aprovada/); assert.deepEqual(f.sent.at(-1).mentions, [BIA]);
  await f.commands.sugestao(f.sock, f.ctx(['votar', '2'])); assert.match(f.last(), /já revisada/);
  await f.commands.sugestao(f.sock, f.ctx(['aprovadas'])); assert.match(f.last(), /karaokê/);
});

test('eventos: confirmação, lembrete 1h antes marcando confirmados, equipes dos confirmados e resultado', async () => {
  const f = rotFixture();
  await f.commands.evento(f.sock, f.ctx(['criar', '13/12', '20:00', 'Noite', 'do', 'Gartic', '|', 'Call', 'do', 'Discord']));
  assert.match(f.last(), /EVENTO #1: Noite do Gartic/); assert.match(f.last(), /📍 Call do Discord/);
  await f.commands.vou(f.sock, f.ctx(['1'], { sender: BIA }));
  assert.match(f.last(), /2 confirmado/);
  await f.commands.talvez(f.sock, f.ctx(['1'], { sender: ADMIN }));
  await f.commands.naovou(f.sock, f.ctx(['9'])); assert.match(f.last(), /número do evento/);
  await f.commands.evento(f.sock, f.ctx(['1']));
  assert.match(f.last(), /Vão \(2\)/); assert.match(f.last(), /Talvez \(1\)/);
  f.clock.t = Date.UTC(2026, 11, 13, 22, 10); // 19:10, 50 min antes
  await f.engine.tick(); await f.engine.tick();
  const reminders = f.sent.filter(m => /começa em/.test(m.text || ''));
  assert.equal(reminders.length, 1); assert.deepEqual(reminders[0].mentions.sort(), [ANA, BIA].sort());
  await f.commands.resultado(f.sock, f.ctx(['1', 'Bia', 'venceu'], { sender: BIA })); assert.match(f.last(), /Só quem criou/);
  await f.commands.resultado(f.sock, f.ctx(['1', 'Bia', 'venceu']));
  assert.match(f.last(), /RESULTADO — Noite do Gartic/);
  await f.commands.resultado(f.sock, f.ctx()); assert.match(f.last(), /Bia venceu/);
  await f.commands.evento(f.sock, f.ctx(['cancelar', '1'], { sender: BIA })); assert.match(f.last(), /Só quem criou/);
  await f.commands.evento(f.sock, f.admin(['cancelar', '1'])); assert.match(f.last(), /cancelado/);
  // !equipes 2 evento N usa os confirmados.
  const tools = require('../src/tools/ferramentas');
  const sent = [];
  const t = tools.createToolCommands({ confirmedOf: (chat, id) => (id === 5 ? [ANA, BIA, ADMIN, '5511900000009@s.whatsapp.net'] : null), random: n => n - 1 });
  const s = { sendMessage: async (jid, data) => sent.push(data) };
  await t.equipes(s, { jid: CHAT, args: ['2', 'evento', '5'], isGroup: true, PREFIX: '!', msg: { message: {} } });
  assert.match(sent[0].text, /4 pessoa\(s\) em 2 equipes/); assert.equal(sent[0].mentions.length, 4);
  await t.equipes(s, { jid: CHAT, args: ['2', 'evento', '7'], isGroup: true, PREFIX: '!', msg: { message: {} } });
  assert.match(sent[1].text, /Evento não encontrado/);
});

test('automações e comunidade registram sem colidir; reaproveitam !agendar e !equipes', () => {
  const names = [];
  rot.registerRoutineCommands(def => { names.push(def.name, ...(def.aliases || [])); assert.equal(def.groupOnly, true); });
  assert.equal(new Set(names).size, names.length);
  const commands = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/handlers/commands.js'), 'utf8');
  assert.match(commands, /aliases:\['agendar','avisoprogramado'\]/);
  assert.match(require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/tools/ferramentas.js'), 'utf8'), /'organizarequipes'/);
});
}

test('Lobo Vivo: pausa/silêncio calam as falas espontâneas, mas ele ainda responde quando chamado', async () => {
  const db = new Database(':memory:');
  db.exec(require('../src/config/migrations/034-lobo-vivo').up);
  const { createStore, createLoboVivo } = require('../src/persona/lobo-vivo');
  let resting = true;
  const lobo = createLoboVivo({ store: createStore(db), enabled: () => true, random: () => 0, resting: () => resting });
  const sent = [];
  const sock = { user: { id: '5511999999999:1@s.whatsapp.net' }, sendMessage: async (_jid, data) => sent.push(data) };
  const msg = text => ({ key: { id: String(Math.random()), remoteJid: CHAT, participant: ANA }, message: { conversation: text } });
  assert.equal(await lobo.handle(sock, msg('bom dia'), { jid: CHAT, sender: ANA, pushName: 'Ana', body: 'bom dia' }), false);
  assert.equal(sent.length, 0);
  assert.equal(await lobo.handle(sock, msg('lobo, tudo bem?'), { jid: CHAT, sender: ANA, pushName: 'Ana', body: 'lobo, tudo bem?' }), true, 'chamado direto continua respondendo');
  resting = false;
  assert.equal(await lobo.handle(sock, msg('bom dia'), { jid: CHAT, sender: BIA, pushName: 'Bia', body: 'bom dia' }), true);
});

// ── Correções depois da Fase F: !agendagrupo, pausa no parabéns automático e espera entre usos ──
{
const rot = require('../src/automation/rotinas');
const rotMigration = require('../src/config/migrations/039-automacoes-comunidade');
const { cooldownMs } = require('../src/core/commandRegistry');
const CHAT2 = '120363000000000002@g.us', ANA2 = '5511900000002@s.whatsapp.net';

test('!agendagrupo junta eventos, contagens, mensagens programadas e horários; lembrete pessoal sem texto; outro grupo vazio', async () => {
  const db = new Database(':memory:'); db.exec(rotMigration.up);
  const clock = { t: Date.UTC(2026, 11, 12, 15, 0) }, now = () => clock.t, DAY = 86_400_000;
  const store = rot.createRoutineStore(db, { now });
  const items = { [CHAT]: [{ id: 7, kind: 'mensagem', cron_expr: '0 8 * * 1', payload: 'Reunião da alcateia', next: now() + 2 * DAY }, { id: 8, kind: 'lembrete', payload: 'meu remédio', next: now() + 3600_000 }] };
  const sent = [], sock = { sendMessage: async (jid, data) => { sent.push(data.text.replace(/[*_`]/g, '')); } };
  const commands = rot.createRoutineCommands({ store: () => store, engine: () => ({ quiet: () => false }), now,
    scheduler: () => ({ list: chat => items[chat] || [] }), management: chat => (chat === CHAT ? { open_time: '08:00', close_time: '23:00' } : {}) });
  const event = store.addEvent(CHAT, 'Noite do Gartic', 'Call', now() + 3 * DAY, ANA2);
  store.rsvp(event, ANA2, 'vou');
  store.addEvent(CHAT, 'Muito longe', null, now() + 60 * DAY, ANA2);
  store.addCountdown(CHAT, 'Natal', now() + 10 * DAY, true, ANA2);
  store.setSettings(CHAT, { quiet_start: '23:00', quiet_end: '07:00' }, ANA2);
  const ctx = jid => ({ jid, sender: ANA2, senderLevel: 0, args: [], PREFIX: '!', msg: {} });
  await commands.agendagrupo(sock, ctx(CHAT));
  const text = sent.at(-1);
  assert.match(text, /Reunião da alcateia[\s\S]*Noite do Gartic — ✅ 1[\s\S]*Natal/, 'em ordem de data');
  assert.ok(!text.includes('Muito longe'), 'só os próximos 30 dias');
  assert.match(text, /Abre 08:00 • fecha 23:00/); assert.match(text, /Silêncio das 23:00 às 07:00/);
  assert.match(text, /1 lembrete\(s\) pessoal/); assert.ok(!text.includes('meu remédio'), 'texto de lembrete pessoal não aparece');
  await commands.agendagrupo(sock, ctx(CHAT2));
  assert.match(sent.at(-1), /Nada marcado/); assert.ok(!sent.at(-1).includes('Silêncio'));
});

test('espera entre usos: valores abaixo de 1000 são segundos; milissegundos e zero não mudam', () => {
  assert.equal(cooldownMs(3), 3000); assert.equal(cooldownMs(20), 20_000); assert.equal(cooldownMs(1), 1000);
  assert.equal(cooldownMs(5000), 5000); assert.equal(cooldownMs(10_000), 10_000);
  assert.equal(cooldownMs(0), 0); assert.equal(cooldownMs(undefined), 0); assert.equal(cooldownMs(-5), 0);
  const registry = require('../src/core/commandRegistry');
  const { loadAllCommands } = require('../src/handlers/commands');
  const interval = global.setInterval; global.setInterval = (...a) => interval(...a).unref();
  try { loadAllCommands(); } finally { global.setInterval = interval; }
  assert.equal(registry.registry.get('narrar').cooldown, 3000, 'Fase B: !narrar espera 3 s (antes eram 3 ms)');
  assert.equal(registry.registry.get('qrcode').cooldown, 5000, 'Fase E já estava em milissegundos');
  for (const c of new Set(registry.registry.values())) assert.ok(c.cooldown === 0 || c.cooldown >= 1000, `${c.name}: ${c.cooldown}`);
});
}
