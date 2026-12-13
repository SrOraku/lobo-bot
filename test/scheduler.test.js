'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScheduler, parseReminder, parseRepeat, describeCron, nextCron, brt, LIMITS } = require('../src/scheduler/service');

// Quarta, 18/11/2026, 10:00 em Brasília.
const T0 = Date.parse('2026-11-18T13:00:00Z');
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const GROUP = '120363000000000001@g.us', OTHER = '120363000000000002@g.us';
const ANA = '5511999990001@s.whatsapp.net', BIA = '5511999990002@s.whatsapp.net';

// Banco real com as migrações do projeto; relógio e temporizadores controlados.
function world(t, db = (() => { const raw = new Database(':memory:'); runMigrations(raw); t.after(() => raw.close()); return raw; })()) {
  const clock = { now: T0 }, timers = new Map(), sent = [];
  let seq = 0, fail = false;
  const make = (options = {}) => createScheduler({ db, now: () => clock.now,
    setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: clock.now + ms }); return id; },
    clearTimer: id => timers.delete(id), ...options });
  const sock = { sendMessage: async (chat, message) => { if (fail) throw Error('desconectado'); sent.push({ chat, message }); } };
  // Avança o relógio disparando, em ordem, os temporizadores que vencem.
  async function advance(ms) {
    const target = clock.now + ms;
    for (;;) {
      const next = [...timers.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]); clock.now = Math.max(clock.now, next[1].at);
      await next[1].fn();
    }
    clock.now = target;
  }
  return { db, clock, timers, sent, sock, make, advance, failSending: value => { fail = value; } };
}

test('lembretes: entendem tempo relativo, horário e data de Brasília', () => {
  const at = (text) => brt(parseReminder(text, T0).at, { year: true });
  assert.equal(at('30m beber água'), '18/11/2026 10:30');
  assert.equal(at('1h30m reunião'), '18/11/2026 11:30');
  assert.equal(at('2d viagem'), '20/11/2026 10:00');
  assert.equal(at('5h acordar'), '18/11/2026 15:00', '"5h" sozinho é daqui a 5 horas, como 30m');
  assert.equal(at('às 5h acordar'), '19/11/2026 05:00', '"às 5h" é horário; já passou hoje, então amanhã');
  assert.equal(at('10:30 café'), '18/11/2026 10:30');
  assert.equal(at('08:00 bom dia'), '19/11/2026 08:00');
  assert.equal(at('25/12 08:00 Feliz Natal'), '25/12/2026 08:00');
  assert.equal(at('25/12 Natal'), '25/12/2026 09:00', 'data sem hora: 9h');
  assert.equal(at('01/01 Ano novo'), '01/01/2027 09:00', 'data que já passou neste ano vai para o próximo');
  assert.equal(at('29/02/2028 bissexto'), '29/02/2028 09:00');
  assert.equal(parseReminder('25/12 08:00 Feliz Natal', T0).text, 'Feliz Natal');
  for (const bad of ['', 'abc texto', '31/02 x', '29/02/2027 x', '25:00 x', '10:61 x', '13/13 x', '0m nada'])
    assert.throws(() => parseReminder(bad, T0), error => String(error.code).startsWith('SCHEDULE_'), bad);
});

test('mensagens repetidas: cron, dia da semana e diário, com descrição legível', () => {
  assert.deepEqual(parseRepeat('"0 8 * * *" Bom dia'), { cron: '0 8 * * *', text: 'Bom dia' });
  assert.deepEqual(parseRepeat('0 8 * * * Bom dia'), { cron: '0 8 * * *', text: 'Bom dia' }, 'sem aspas: o WhatsApp separa por espaço');
  assert.deepEqual(parseRepeat('diario 08:00 Bom dia, matilha!'), { cron: '0 8 * * *', text: 'Bom dia, matilha!' });
  assert.deepEqual(parseRepeat('Segunda-feira 20h Reunião'), { cron: '0 20 * * 1', text: 'Reunião' });
  assert.deepEqual(parseRepeat('sábado 9:30 treino'), { cron: '30 9 * * 6', text: 'treino' });
  assert.equal(describeCron('0 8 * * *'), 'todo dia 08:00');
  assert.equal(describeCron('0 20 * * 1'), 'toda segunda 20:00');
  assert.equal(describeCron('30 9 * * 6'), 'todo sábado 09:30');
  assert.equal(describeCron('*/30 * * * *'), 'cron */30 * * * *');
  assert.equal(nextCron('0 8 * * *', T0), Date.parse('2026-11-19T11:00:00Z'), 'próxima às 8h de Brasília');
  for (const bad of ['', 'qualquer coisa', 'diario 25:00 x', 'segunda x']) assert.throws(() => parseRepeat(bad), error => String(error.code).startsWith('SCHEDULE_'), bad);
});

test('o lembrete sai na hora, mencionando quem pediu, e não se repete', async t => {
  const w = world(t), scheduler = w.make();
  scheduler.attach(w.sock); scheduler.start();
  const item = scheduler.add({ chat: GROUP, kind: 'lembrete', at: T0 + 30 * MIN, text: 'beber água', createdBy: ANA });
  assert.equal(item.id, 1); assert.equal(item.next, T0 + 30 * MIN);
  await w.advance(29 * MIN); assert.equal(w.sent.length, 0);
  await w.advance(MIN);
  assert.equal(w.sent.length, 1);
  assert.equal(w.sent[0].chat, GROUP);
  assert.match(w.sent[0].message.text, /LEMBRETE/); assert.match(w.sent[0].message.text, /@5511999990001 beber água/);
  assert.deepEqual(w.sent[0].message.mentions, [ANA]);
  assert.doesNotMatch(w.sent[0].message.text, /ATRASADO/);
  await w.advance(DAY); assert.equal(w.sent.length, 1);
  assert.deepEqual(scheduler.list(GROUP), []);
  assert.equal(w.db.prepare('SELECT result FROM schedules WHERE id=1').get().result, 'enviado');
});

test('reiniciar o bot não perde nada: tudo é recarregado do banco', async t => {
  const w = world(t);
  const first = w.make(); first.attach(w.sock); first.start();
  first.add({ chat: GROUP, kind: 'lembrete', at: T0 + 2 * HOUR, text: 'remédio', createdBy: ANA });
  first.add({ chat: GROUP, kind: 'mensagem', cron: '0 8 * * *', text: 'Bom dia, matilha!', createdBy: BIA });
  // O processo morre: os temporizadores somem, o banco fica.
  first.stop(); w.timers.clear();
  await w.advance(HOUR); assert.equal(w.sent.length, 0);

  const second = w.make();
  assert.equal(second.start(), 2, 'os dois agendamentos voltam a ser armados');
  assert.equal(second.start(), 2, 'chamar de novo (reconexão) não duplica');
  second.attach(w.sock);
  await w.advance(HOUR);
  assert.deepEqual(w.sent.map(entry => entry.message.text.split('\n').find(line => /remédio|Bom dia/.test(line))?.trim()), ['@5511999990001 remédio']);
  // Mensagem diária: 08:00 de amanhã e depois todo dia, sempre pelo socket atual.
  const newer = { sendMessage: async (chat, message) => w.sent.push({ chat, message, newer: true }) };
  second.attach(newer);
  await w.advance(DAY);
  assert.equal(w.sent.length, 2); assert.equal(w.sent[1].newer, true, 'usa o socket da reconexão, não o antigo');
  assert.match(w.sent[1].message.text, /MENSAGEM AGENDADA/); assert.match(w.sent[1].message.text, /Bom dia, matilha!/);
  await w.advance(DAY); assert.equal(w.sent.length, 3);
  assert.equal(second.list(GROUP).length, 1, 'a repetição continua ativa');
});

test('sem conexão o lembrete espera e tenta de novo; atraso grande é descartado', async t => {
  const w = world(t), scheduler = w.make();
  scheduler.start();
  scheduler.add({ chat: GROUP, kind: 'lembrete', at: T0 + 10 * MIN, text: 'sem socket ainda', createdBy: ANA });
  await w.advance(10 * MIN); assert.equal(w.sent.length, 0);
  assert.equal(scheduler.list(GROUP).length, 1, 'continua ativo');
  scheduler.attach(w.sock);
  await w.advance(LIMITS.retry);
  assert.equal(w.sent.length, 1); assert.match(w.sent[0].message.text, /sem socket ainda/);

  w.failSending(true);
  scheduler.add({ chat: GROUP, kind: 'lembrete', at: w.clock.now + 5 * MIN, text: 'falha de envio', createdBy: ANA });
  await w.advance(LIMITS.lateGrace + 10 * MIN);
  assert.equal(scheduler.list(GROUP).length, 0, 'depois de 24 h tentando, desiste');
  assert.equal(w.db.prepare("SELECT result FROM schedules WHERE payload='falha de envio'").get().result, 'perdido');
});

test('lembrete vencido com o bot desligado: sai como atrasado em até 24 h, senão é descartado', async t => {
  const w = world(t);
  const before = w.make(); before.start();
  before.add({ chat: GROUP, kind: 'lembrete', at: T0 + HOUR, text: 'atrasado', createdBy: ANA });
  before.add({ chat: GROUP, kind: 'lembrete', at: T0 + 2 * HOUR, text: 'muito velho', createdBy: ANA });
  before.stop(); w.timers.clear();
  w.clock.now = T0 + 3 * HOUR; // ficou 2 h desligado: o primeiro venceu há 2 h, o segundo há 1 h
  w.db.prepare("UPDATE schedules SET run_at=? WHERE payload='muito velho'").run(w.clock.now - LIMITS.lateGrace - MIN);
  const after = w.make(); after.attach(w.sock);
  assert.equal(after.start(), 1);
  await w.advance(1);
  assert.equal(w.sent.length, 1); assert.match(w.sent[0].message.text, /LEMBRETE \(ATRASADO\)/); assert.match(w.sent[0].message.text, /atrasado/);
  assert.equal(w.db.prepare("SELECT result FROM schedules WHERE payload='muito velho'").get().result, 'perdido');
});

test('limites: tempo mínimo e máximo, texto, por pessoa, por chat e repetição frequente demais', t => {
  const w = world(t), scheduler = w.make();
  const add = (extra = {}) => scheduler.add({ chat: GROUP, kind: 'lembrete', at: T0 + HOUR, text: 'ok', createdBy: ANA, ...extra });
  const code = fn => { try { fn(); return 'ok'; } catch (error) { return error.code; } };
  assert.equal(code(() => add({ at: T0 + 30_000 })), 'SCHEDULE_TIME');
  assert.equal(code(() => add({ at: T0 + 400 * DAY })), 'SCHEDULE_TIME');
  assert.equal(code(() => add({ text: '   ' })), 'SCHEDULE_TEXT');
  assert.equal(code(() => add({ text: 'x'.repeat(LIMITS.textMax + 1) })), 'SCHEDULE_TEXT');
  assert.equal(code(() => add({ chat: 'inválido' })), 'SCHEDULE_CHAT');
  for (let i = 0; i < LIMITS.perUser; i++) assert.equal(code(() => add()), 'ok');
  assert.equal(code(() => add()), 'SCHEDULE_LIMIT', 'cada pessoa tem até 5 lembretes por chat');
  assert.equal(code(() => add({ createdBy: BIA })), 'ok');
  assert.equal(code(() => add({ chat: OTHER })), 'ok', 'o limite é por chat');
  assert.equal(code(() => scheduler.add({ chat: GROUP, kind: 'mensagem', cron: '* * * * *', text: 'spam' })), 'SCHEDULE_CRON');
  assert.equal(code(() => scheduler.add({ chat: GROUP, kind: 'mensagem', cron: '*/5 * * * *', text: 'spam' })), 'SCHEDULE_CRON');
  assert.equal(code(() => scheduler.add({ chat: GROUP, kind: 'mensagem', cron: 'não é cron', text: 'x' })), 'SCHEDULE_CRON');
  assert.equal(code(() => scheduler.add({ chat: GROUP, kind: 'mensagem', cron: '*/10 * * * *', text: 'ok' })), 'ok', '10 minutos é o mínimo');
  for (let i = scheduler.list(GROUP).length; i < LIMITS.perChat; i++) scheduler.add({ chat: GROUP, kind: 'mensagem', cron: '0 8 * * *', text: 'cheio' });
  assert.equal(code(() => add({ createdBy: '5511999990003@s.whatsapp.net' })), 'SCHEDULE_LIMIT', 'até 30 por chat');
});

test('cancelar: quem criou ou um administrador; nunca de outro chat', t => {
  const w = world(t), scheduler = w.make(); scheduler.start();
  const item = scheduler.add({ chat: GROUP, kind: 'lembrete', at: T0 + HOUR, text: 'meu', createdBy: ANA });
  assert.equal(w.timers.size, 1);
  assert.throws(() => scheduler.cancel(GROUP, item.id, { actor: BIA }), { code: 'SCHEDULE_FORBIDDEN' });
  assert.throws(() => scheduler.cancel(OTHER, item.id, { actor: ANA, canManage: true }), { code: 'SCHEDULE_NOT_FOUND' });
  assert.equal(scheduler.cancel(GROUP, item.id, { actor: ANA }).payload, 'meu');
  assert.equal(w.timers.size, 0, 'o temporizador é desarmado');
  assert.throws(() => scheduler.cancel(GROUP, item.id, { actor: ANA }), { code: 'SCHEDULE_NOT_FOUND' }, 'já cancelado');
  const other = scheduler.add({ chat: GROUP, kind: 'mensagem', cron: '0 8 * * *', text: 'do grupo', createdBy: ANA });
  assert.equal(scheduler.cancel(GROUP, other.id, { actor: BIA, canManage: true }).payload, 'do grupo');
});

test('grupo com o bot pausado: lembrete descartado, repetição pula para o próximo horário', async t => {
  let paused = true;
  const w = world(t), scheduler = w.make({ allowed: () => !paused });
  scheduler.attach(w.sock); scheduler.start();
  scheduler.add({ chat: GROUP, kind: 'lembrete', at: T0 + HOUR, text: 'pausado', createdBy: ANA });
  scheduler.add({ chat: GROUP, kind: 'mensagem', cron: '0 8 * * *', text: 'diária' });
  await w.advance(DAY);
  assert.equal(w.sent.length, 0);
  assert.equal(scheduler.list(GROUP).length, 1, 'só a repetição continua');
  paused = false;
  await w.advance(DAY);
  assert.equal(w.sent.length, 1); assert.match(w.sent[0].message.text, /diária/);
});

test('comandos !lembrete, !agendamentos e !desagendar', async t => {
  const w = world(t), scheduler = w.make(); scheduler.attach(w.sock); scheduler.start();
  const { createScheduleCommands } = require('../src/commands/schedule');
  let actor = { owner: false, admin: false, securityLevel: 0 }, who = ANA;
  const commands = createScheduleCommands({ scheduler: () => scheduler, resolve: async () => ({ id: who, actor }) });
  const replies = [];
  const sock = { sendMessage: async (_, payload) => replies.push(payload.text.replace(/[*_`]/g, '')) };
  const ctx = args => ({ jid: GROUP, sender: who, args, argText: args.join(' '), msg: {} });

  await commands.lembrete(sock, ctx([]));
  assert.match(replies.at(-1), /lembrete 30m beber água/);
  w.clock.now = Date.now(); // o comando interpreta o horário pelo relógio real
  await commands.lembrete(sock, ctx(['30m', 'beber', 'água']));
  assert.match(replies.at(-1), /LEMBRETE CRIADO/); assert.match(replies.at(-1), /beber água/); assert.match(replies.at(-1), /#1/); assert.match(replies.at(-1), /desagendar 1/);
  await commands.lembrete(sock, ctx(['ontem', 'nada']));
  assert.match(replies.at(-1), /❌ Não entendi o horário/);

  who = BIA;
  await commands.agendamentos(sock, ctx([]));
  assert.match(replies.at(-1), /#1 ⏰/); assert.match(replies.at(-1), /beber água — por ··0001/);
  await commands.desagendar(sock, ctx(['1']));
  assert.match(replies.at(-1), /Só quem criou/);
  await commands.desagendar(sock, ctx(['abc']));
  assert.match(replies.at(-1), /desagendar número/);
  actor = { owner: false, admin: true, securityLevel: 1 };
  await commands.desagendar(sock, ctx(['#1']));
  assert.match(replies.at(-1), /#1 cancelado/);
  await commands.agendamentos(sock, ctx([]));
  assert.match(replies.at(-1), /Nenhum agendamento ativo/);
});

// ══ Fase F: avisos, contagens, silêncio/pausa, autoreações e organização comunitária (no mesmo arquivo do agendador
// central, que é a base de tudo; também para caber no limite de 500 arquivos do atualizador antigo) ══
{
const { quietUntil, parseDuration, createAutomationStore, createAutomations, createAutomationCommands, FOREVER } = require('../src/automation/central');
const { createOrganizationStore, createOrganizationCommands, eventReminder } = require('../src/persona/comunidade');
const { describe: describeItem, countdownLine } = require('../src/scheduler/service');
const { createResponses } = require('../src/automation/responses');
const CAIO = '5511999990003@s.whatsapp.net', DUDA = '5511999990004@s.whatsapp.net';
const brtAt = (day, hh, mm = 0) => Date.UTC(2026, 10, day, hh + 3, mm); // dd/11/2026 hh:mm em Brasília
const plainText = payload => String(payload?.text || '').replace(/[*_`]/g, '');
const realDate = (days, hh = 19) => brt(Date.now() + days * DAY).split(' ')[0] + '/' + new Date(Date.now() + days * DAY).getUTCFullYear() + ` ${hh}:00`;

test('migração 39 só acrescenta: coluna variant opcional e tabelas novas', t => {
  const w = world(t);
  assert.ok(w.db.prepare('PRAGMA table_info(schedules)').all().some(c => c.name === 'variant' && !c.notnull));
  for (const table of ['automation_settings', 'community_events', 'event_attendance', 'group_suggestions', 'suggestion_support'])
    assert.ok(w.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table), table);
});

test('horário de silêncio atravessa a meia-noite; duração em m, h e d', () => {
  assert.equal(quietUntil('23:00', '07:00', brtAt(18, 10)), null);
  assert.equal(brt(quietUntil('23:00', '07:00', brtAt(18, 20) + 3.5 * HOUR)), '19/11 07:00', '23:30 → 07:00 do dia seguinte');
  assert.equal(brt(quietUntil('23:00', '07:00', brtAt(19, 3))), '19/11 07:00');
  assert.equal(brt(quietUntil('13:00', '14:00', brtAt(18, 13, 30))), '18/11 14:00');
  assert.equal(quietUntil('13:00', '14:00', brtAt(18, 14)), null, 'o fim não está dentro');
  assert.equal(quietUntil('08:00', '08:00', brtAt(18, 8)), null);
  assert.equal(parseDuration('1h30m'), 90 * MIN); assert.equal(parseDuration('2d'), 2 * DAY); assert.equal(parseDuration('abc'), null); assert.equal(parseDuration('0m'), null);
});

test('aviso programado e contagem regressiva: aparência própria, sem limite pessoal, contagem termina sozinha', async t => {
  const w = world(t), scheduler = w.make(); scheduler.attach(w.sock); scheduler.start();
  for (let i = 0; i < LIMITS.perUser + 1; i++) scheduler.add({ chat: GROUP, kind: 'lembrete', variant: 'aviso', at: T0 + HOUR + i * MIN, text: `aviso ${i}`, createdBy: ANA });
  assert.throws(() => scheduler.add({ chat: GROUP, kind: 'mensagem', variant: 'aviso', cron: '0 8 * * *', text: 'x' }), /Tipo/);
  const target = brtAt(21, 9);
  const countdown = scheduler.add({ chat: GROUP, kind: 'mensagem', variant: 'contagem', cron: '0 9 * * *', text: 'Festa da lua', extra: { target } });
  assert.equal(describeItem(countdown), '⏳ Festa da lua (21/11)');
  await w.advance(2 * HOUR);
  assert.equal(w.sent.length, LIMITS.perUser + 1);
  assert.match(plainText(w.sent[0].message), /📢 AVISO PROGRAMADO/); assert.ok(!w.sent[0].message.mentions, 'aviso não marca quem criou');
  w.sent.length = 0;
  await w.advance(4 * DAY);
  assert.deepEqual(w.sent.map(s => plainText(s.message).match(/(Faltam? \d+ dias?|Chegou o dia)/)[1]), ['Faltam 2 dias', 'Falta 1 dia', 'Chegou o dia']);
  assert.equal(scheduler.list(GROUP).length, 0, 'a contagem se encerra no dia');
  assert.equal(countdownLine('X', target, brtAt(18, 20)), '⏳ *Faltam 3 dias* para X.');
});

test('contagem com o bot desligado no dia: encerra sem mandar número negativo', async t => {
  const w = world(t), first = w.make();
  first.add({ chat: GROUP, kind: 'mensagem', variant: 'contagem', cron: '0 9 * * *', text: 'Prova', extra: { target: brtAt(19, 9) } });
  w.clock.now = T0 + 3 * DAY; // bot volta três dias depois
  const scheduler = w.make(); scheduler.attach(w.sock); scheduler.start();
  await w.advance(DAY);
  assert.equal(w.sent.length, 0);
  assert.equal(w.db.prepare("SELECT result FROM schedules WHERE variant='contagem'").get().result, 'concluido');
});

test('silêncio adia o aviso de uma vez e pula a repetição; pausa geral; lembrete pessoal e privado nunca param', async t => {
  const w = world(t), automations = createAutomations({ store: createAutomationStore(w.db, { now: () => w.clock.now }), now: () => w.clock.now });
  const scheduler = w.make({ gate: (chat, at) => automations.gate(chat, at) }); scheduler.attach(w.sock); scheduler.start();
  automations.store.set(GROUP, { quiet_start: '20:00', quiet_end: '22:00' }, ANA);
  scheduler.add({ chat: GROUP, kind: 'lembrete', variant: 'aviso', at: brtAt(18, 20, 30), text: 'aviso no silêncio', createdBy: ANA });
  scheduler.add({ chat: GROUP, kind: 'mensagem', cron: '0 21 * * *', text: 'repetida das 21h' });
  scheduler.add({ chat: GROUP, kind: 'lembrete', at: brtAt(18, 20, 45), text: 'lembrete pessoal', createdBy: BIA });
  scheduler.add({ chat: ANA, kind: 'lembrete', variant: 'aviso', at: brtAt(18, 20, 50), text: 'no privado' });
  await w.advance(brtAt(18, 21, 59) - w.clock.now);
  assert.deepEqual(w.sent.map(s => plainText(s.message).split('\n').find(l => /pessoal|privado/.test(l))).filter(Boolean).length, 2);
  assert.ok(!w.sent.some(s => /silêncio|21h/.test(plainText(s.message))));
  await w.advance(2 * MIN);
  assert.match(plainText(w.sent.at(-1).message), /AVISO PROGRAMADO\s+\(ADIADO\)[\s\S]*aviso no silêncio/);
  assert.equal(automations.silenced(GROUP, brtAt(18, 20, 10)), true); assert.equal(automations.silenced(ANA, brtAt(18, 20, 10)), false);

  automations.store.set(GROUP, { quiet_start: null, quiet_end: null, paused_until: FOREVER }, ANA);
  w.sent.length = 0;
  scheduler.add({ chat: GROUP, kind: 'lembrete', variant: 'aviso', at: w.clock.now + HOUR, text: 'aviso na pausa' });
  await w.advance(DAY);
  assert.equal(w.sent.length, 0, 'pausa sem prazo: nada automático sai');
  assert.ok(!scheduler.list(GROUP).some(i => i.variant === 'aviso'), 'o aviso de uma vez é descartado');
  automations.store.set(GROUP, { paused_until: 0 }, ANA);
  await w.advance(DAY);
  assert.deepEqual(w.sent.map(s => /repetida das 21h/.test(plainText(s.message))), [true]);
});

test('autoreação: emoji único, reage sem responder, uma reação por mensagem e não atrapalha a autoresposta', async t => {
  const w = world(t), service = createResponses({ db: w.db }, { root: '/nao/usado', now: () => w.clock.now });
  assert.throws(() => service.add(GROUP, { mode: 'contains', trigger: 'lua', type: 'reaction', content: 'abc', cooldown: 10_000, chance: 1 }), /emoji/);
  assert.throws(() => service.add(GROUP, { mode: 'contains', trigger: 'lua', type: 'reaction', content: '🌙🌙', cooldown: 10_000, chance: 1 }), /emoji/);
  service.add(GROUP, { mode: 'contains', trigger: 'lua', type: 'reaction', content: '🌙', cooldown: 10_000, chance: 1 });
  service.add(GROUP, { mode: 'contains', trigger: 'lua cheia', type: 'reaction', content: '🐺', cooldown: 10_000, chance: 1 });
  service.add(GROUP, { mode: 'contains', trigger: 'cheia', type: 'text', content: 'Auuu!', cooldown: 10_000, chance: 1 });
  const sent = [], sock = { sendMessage: async (jid, payload) => sent.push({ jid, payload }) };
  const msg = { key: { id: 'X1', remoteJid: GROUP, fromMe: false } };
  assert.equal(await service.run(sock, msg, { jid: GROUP, body: 'hoje é lua cheia' }), true);
  assert.deepEqual(sent.map(s => s.payload.react?.text || s.payload.text), ['🌙', 'Auuu!']);
  assert.equal(sent[0].payload.react.key, msg.key);
  sent.length = 0;
  assert.equal(await service.run(sock, { key: { id: 'X2' } }, { jid: GROUP, body: 'lua' }), false, 'cooldown de 10 s por regra');
  w.clock.now += 11_000;
  assert.equal(await service.run(sock, { key: { id: 'X3' } }, { jid: OTHER, body: 'lua cheia' }), false, 'regra de outro grupo não vale');
  assert.equal(sent.length, 0);
});

test('comandos de automação: admin cria, todos consultam; pausa, silêncio, autoreação e agenda do grupo', async t => {
  const w = world(t); w.clock.now = Date.now(); // os comandos leem datas pelo relógio real
  const scheduler = w.make(); scheduler.start();
  const automations = createAutomations({ store: createAutomationStore(w.db) });
  const orgStore = createOrganizationStore(w.db), logged = [];
  const service = createResponses({ db: w.db }, { root: '/nao/usado' });
  const c = createAutomationCommands({ automations, scheduler: () => scheduler, responses: () => service, manager: () => ({ isEnabled: (_, f) => f !== 'autoresposta' }),
    history: () => ({ log: (chat, entry) => logged.push(entry.action) }), agenda: (chat, from, to) => orgStore.upcoming(chat, from, to),
    management: () => ({ open_time: '08:00', close_time: '23:00' }), resolveActor: async () => ({ phone: ANA }) });
  const replies = [], sock = { sendMessage: async (_, payload) => replies.push(plainText(payload)) };
  let level = 0;
  const ctx = (text, jid = GROUP) => ({ jid, sender: ANA, senderLevel: level, args: text ? text.split(' ') : [], argText: text, msg: {}, PREFIX: '!' });

  await c.avisoprogramado(sock, ctx('2h Começa o torneio'));
  assert.match(replies.at(-1), /Só administradores/);
  level = 1;
  await c.avisoprogramado(sock, ctx('2h Começa o torneio'));
  assert.match(replies.at(-1), /AVISO PROGRAMADO[\s\S]*Começa o torneio[\s\S]*#1/);
  await c.avisoprogramado(sock, ctx('segunda 20:00 Reunião semanal'));
  assert.match(replies.at(-1), /Repete: toda segunda 20:00/);
  level = 0;
  await c.avisoprogramado(sock, ctx(''));
  assert.match(replies.at(-1), /#1 🗓️[\s\S]*Começa o torneio[\s\S]*#2 🔁 toda segunda 20:00/);

  level = 1;
  const in10 = realDate(10).split(' ')[0];
  await c.contagemregressiva(sock, ctx(`${in10} Acampamento`));
  assert.match(replies.at(-1), /CONTAGEM CRIADA[\s\S]*Faltam 10 dias para Acampamento/);
  await c.contagemregressiva(sock, ctx(`${brt(Date.now()).split(' ')[0]} Hoje`));
  assert.match(replies.at(-1), /a partir de amanhã/);
  await c.contagemregressiva(sock, ctx('Natal'));
  assert.match(replies.at(-1), /Comece pela data/);

  await c.horariosilencio(sock, ctx('23:00 às 07:00'));
  assert.match(replies.at(-1), /Todo dia, das 23:00 às 07:00/);
  await c.horariosilencio(sock, ctx('10:00 10:00'));
  assert.match(replies.at(-1), /início e fim diferentes/);

  await c.automacoes(sock, ctx('pausar 2h'));
  assert.match(replies.at(-1), /Automações pausadas até/);
  assert.equal(automations.silenced(GROUP), true);
  await c.automacoes(sock, ctx('pausar 40d'));
  assert.match(replies.at(-1), /até 30 dias/);
  await c.automacoes(sock, ctx('retomar'));
  assert.equal(automations.state(GROUP).paused, false);
  await c.autoreacao(sock, ctx('add bom dia | 🌞'));
  assert.match(replies.at(-1), /Autoreação #1 criada: “bom dia” → 🌞[\s\S]*AutoResposta está desligada/);
  await c.autoreacao(sock, ctx('add oi'));
  assert.match(replies.at(-1), /pelo menos 2 letras/);
  await c.autoreacao(sock, ctx('off 1'));
  await c.autoreacao(sock, ctx(''));
  assert.match(replies.at(-1), /#1 🔴 “bom dia” → 🌞/);
  await c.autoreacao(sock, ctx('del 99'));
  assert.match(replies.at(-1), /Não achei/);

  await c.automacoes(sock, ctx(''));
  assert.match(replies.at(-1), /Mensagens repetidas: 1[\s\S]*Avisos programados: 1[\s\S]*Contagens regressivas: 1[\s\S]*Autoreações: 0/);
  const startsAt = Date.now() + 3 * DAY;
  orgStore.createEvent(GROUP, { title: 'Churrasco', startsAt, by: ANA });
  scheduler.add({ chat: GROUP, kind: 'lembrete', at: Date.now() + HOUR, text: 'meu lembrete', createdBy: BIA });
  level = 0;
  await c.agendagrupo(sock, ctx(''));
  const agenda = replies.at(-1);
  assert.match(agenda, /Começa o torneio[\s\S]*Churrasco — 0 confirmado/);
  assert.match(agenda, /Acampamento/); assert.match(agenda, /Abre 08:00/); assert.match(agenda, /Silêncio das 23:00 às 07:00/);
  assert.match(agenda, /1 lembrete\(s\) pessoal/); assert.ok(!agenda.includes('meu lembrete'), 'texto de lembrete pessoal não aparece');
  await c.agendagrupo(sock, ctx('', OTHER));
  assert.match(replies.at(-1), /Nada marcado/, 'outro grupo não vê nada');
  assert.deepEqual(logged, ['AVISO_PROGRAMADO', 'AVISO_PROGRAMADO', 'CONTAGEM_CRIADA', 'SILENCIO_DEFINIDO', 'AUTOMACOES_PAUSADAS', 'AUTOMACOES_RETOMADAS', 'AUTOREACAO_CRIADA', 'AUTOREACAO_DESLIGADA']);
});

test('eventos: admin marca, presença com vagas, lembrete 1 h antes marcando confirmados, times, resultado e cancelamento', async t => {
  const w = world(t); w.clock.now = Date.now();
  const store = createOrganizationStore(w.db, { now: () => w.clock.now });
  const scheduler = w.make({ eventInfo: (chat, id) => eventReminder(chat, id, { store, now: () => w.clock.now }) }); scheduler.attach(w.sock); scheduler.start();
  const c = createOrganizationCommands({ store, scheduler: () => scheduler, history: () => ({ log() {} }), now: () => w.clock.now });
  const replies = [], sock = { sendMessage: async (_, payload) => replies.push({ text: plainText(payload), mentions: payload.mentions || [] }) };
  let level = 0, who = ANA;
  const ctx = (text, jid = GROUP) => ({ jid, sender: who, senderLevel: level, args: text ? text.split(' ') : [], argText: text, msg: {}, PREFIX: '!' });
  const when = realDate(5);

  await c.evento(sock, ctx(`criar ${when} Churrasco | Casa da Ana | 3`));
  assert.match(replies.at(-1).text, /Só administradores/);
  level = 1;
  await c.evento(sock, ctx(`criar ${when} Churrasco | Casa da Ana | 3`));
  assert.match(replies.at(-1).text, /EVENTO MARCADO[\s\S]*Churrasco[\s\S]*Casa da Ana[\s\S]*3 vagas[\s\S]*Lembrete no grupo 1 hora antes/);
  const reminder = scheduler.list(GROUP).find(i => i.variant === 'evento');
  assert.ok(reminder); assert.equal(store.event(GROUP, 1).starts_at - reminder.run_at, HOUR);
  level = 0;
  for (const person of [ANA, BIA, CAIO]) { who = person; await c.confirmarpresenca(sock, ctx('')); }
  assert.match(replies.at(-1).text, /Presença confirmada em #1[\s\S]*3\/3/);
  await c.confirmarpresenca(sock, ctx(''));
  assert.match(replies.at(-1).text, /já tinha confirmado/);
  who = DUDA; await c.confirmarpresenca(sock, ctx('1'));
  assert.match(replies.at(-1).text, /vagas acabaram/);
  await c.confirmarpresenca(sock, ctx('1', OTHER));
  assert.match(replies.at(-1).text, /não está aberto neste grupo/, 'evento de um grupo não existe no outro');
  who = CAIO; await c.desconfirmar(sock, ctx(''));
  assert.match(replies.at(-1).text, /Presença retirada/);
  who = DUDA; await c.confirmarpresenca(sock, ctx('1'));
  await c.evento(sock, ctx('1'));
  assert.match(replies.at(-1).text, /Confirmados \(3\/3\)/); assert.deepEqual(replies.at(-1).mentions, [ANA, BIA, DUDA]);

  const { createToolCommands } = require('../src/tools/ferramentas');
  const tools = createToolCommands({ lists: () => null, weather: () => null, attendance: () => store, random: () => 0 });
  const toolReplies = [];
  await tools.equipes({ sendMessage: async (_, payload) => toolReplies.push(payload) }, ctx('evento 1 2'));
  assert.match(toolReplies.at(-1).text, /Equipe 1[\s\S]*Equipe 2/); assert.deepEqual([...toolReplies.at(-1).mentions].sort(), [ANA, BIA, DUDA].sort());
  await tools.equipes({ sendMessage: async (_, payload) => toolReplies.push(payload) }, ctx('evento 1 4'));
  assert.match(toolReplies.at(-1).text, /o evento tem 3 confirmada/);
  await tools.equipes({ sendMessage: async (_, payload) => toolReplies.push(payload) }, ctx('evento 1 2', OTHER));
  assert.match(toolReplies.at(-1).text, /Não achei esse evento neste grupo/);

  await w.advance(reminder.run_at - w.clock.now + MIN);
  const note = w.sent.find(s => /LEMBRETE DE EVENTO/.test(plainText(s.message)));
  assert.ok(note, 'lembrete saiu'); assert.match(plainText(note.message), /Começa em 1 hora: Churrasco[\s\S]*3\/3 confirmado/); assert.deepEqual(note.message.mentions, [ANA, BIA, DUDA]);

  who = ANA;
  await c.resultado(sock, ctx('1 Lobos 3 x 1 Raposas'));
  assert.match(replies.at(-1).text, /Só administradores/);
  level = 1;
  await c.resultado(sock, ctx('1 Lobos 3 x 1 Raposas'));
  assert.match(replies.at(-1).text, /RESULTADO[\s\S]*Churrasco[\s\S]*Lobos 3 x 1 Raposas/);
  await c.resultado(sock, ctx(''));
  assert.match(replies.at(-1).text, /#1 Churrasco[\s\S]*Lobos 3 x 1 Raposas/);
  await c.confirmarpresenca(sock, ctx('1'));
  assert.match(replies.at(-1).text, /Nenhum evento aberto|não está aberto/);

  await c.evento(sock, ctx(`criar ${realDate(8)} Trilha`));
  assert.ok(scheduler.list(GROUP).some(i => i.variant === 'evento'));
  await c.evento(sock, ctx('cancelar 2'));
  assert.match(replies.at(-1).text, /Evento #2 cancelado: Trilha/);
  assert.ok(!scheduler.list(GROUP).some(i => i.variant === 'evento'), 'o lembrete do evento cancelado sai do agendador');
  assert.equal(eventReminder(GROUP, 2, { store }), null);
});

test('sugestões: anônimas para o grupo, um apoio por pessoa, limite, retirar só a própria e resposta dos admins', async t => {
  const w = world(t), store = createOrganizationStore(w.db);
  const c = createOrganizationCommands({ store, scheduler: () => null, history: () => ({ log() {} }) });
  const replies = [], sock = { sendMessage: async (_, payload) => replies.push(plainText(payload)) };
  let level = 0, who = ANA;
  const ctx = (text, jid = GROUP) => ({ jid, sender: who, senderLevel: level, args: text ? text.split(' ') : [], argText: text, msg: {}, PREFIX: '!' });

  await c.sugestao(sock, ctx('torneio de gartic no sábado'));
  assert.match(replies.at(-1), /Sugestão #1 registrada/);
  await c.sugestao(sock, ctx('oi'));
  assert.match(replies.at(-1), /CAIXA DE SUGESTÕES/);
  await c.sugestao(sock, ctx('https://golpe.example/x'));
  assert.match(replies.at(-1), /CAIXA DE SUGESTÕES/, 'link sozinho não vira sugestão');
  await c.ideias(sock, ctx('apoiar 1'));
  assert.match(replies.at(-1), /própria sugestão/);
  who = BIA; await c.ideias(sock, ctx('apoiar 1'));
  assert.match(replies.at(-1), /agora com 1/);
  await c.ideias(sock, ctx('apoiar 1'));
  assert.match(replies.at(-1), /já apoiou/);
  await c.ideias(sock, ctx('retirar 1'));
  assert.match(replies.at(-1), /Só dá para retirar uma sugestão sua/);
  await c.ideias(sock, ctx(''));
  assert.match(replies.at(-1), /#1 👍 1 — torneio de gartic no sábado/);
  assert.ok(!/0001|0002/.test(replies.at(-1)), 'a lista não identifica ninguém');
  for (const text of ['ideia dois', 'ideia três', 'ideia quatro', 'ideia cinco']) await c.sugestao(sock, ctx(text));
  assert.match(replies.at(-1), /já tem 3 sugestões abertas/);
  await c.ideias(sock, ctx('', OTHER));
  assert.match(replies.at(-1), /Nada por aqui/, 'outro grupo não vê as sugestões');
  await c.ideias(sock, ctx('aceitar 1'));
  assert.match(replies.at(-1), /Só administradores/);
  level = 1; await c.ideias(sock, ctx('aceitar 1'));
  assert.match(replies.at(-1), /✅ aceita — sugestão #1/);
  await c.ideias(sock, ctx('aceitas'));
  assert.match(replies.at(-1), /IDEIAS ACEITAS[\s\S]*#1/);
  await c.ideias(sock, ctx('recusar 1', OTHER));
  assert.match(replies.at(-1), /Não achei essa sugestão neste grupo/);
  who = ANA; await c.ideias(sock, ctx('retirar 1'));
  assert.match(replies.at(-1), /Só dá para retirar uma sugestão sua que ainda esteja aberta/);
});
}
