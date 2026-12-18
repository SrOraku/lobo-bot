'use strict';
// Lobo Group: silêncio com prazo, modo lento, admins/membros/inativos/convite/anúncio/apagar e !baixar.
// Banco SQLite real em memória com a migração 043; WhatsApp, permissões e relógio são simulados.
// Isto NÃO prova o comportamento no WhatsApp real (por exemplo, se o servidor aceita apagar a mensagem de outra pessoa).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const G = require('../src/lobo/grupo');

const CHAT = '120363000000000001@g.us', OTHER = '120363000000000002@g.us';
const ANA = '5511900000001@s.whatsapp.net', BIA = '5511900000002@s.whatsapp.net', ADM = '5511900000099@s.whatsapp.net', BOT = '5511900000100@s.whatsapp.net';

function memoryDb() {
  const db = new Database(':memory:');
  db.exec(require('../src/config/migrations/043-moderacao-intermediaria').up);
  return db;
}
function fakeSock({ participants = [{ id: ADM, admin: 'admin' }, { id: ANA }, { id: BIA }, { id: BOT, admin: 'admin' }] } = {}) {
  const sent = [], calls = { invite: 0, revoke: 0 };
  return {
    sent, calls, user: { id: BOT + ':3' },
    sendMessage: async (jid, content) => { sent.push({ jid, ...content }); return { key: { id: 'x' } }; },
    groupMetadata: async () => ({ participants }),
    groupInviteCode: async () => { calls.invite++; return 'ABC123'; },
    groupRevokeInvite: async () => { calls.revoke++; return 'NOVO456'; },
  };
}
const text = (sock, to) => sock.sent.filter(m => !to || m.jid === to).map(m => m.text || '').join('\n');
const deletes = sock => sock.sent.filter(m => m.delete);

function setup({ botAdmin = true, denyGuard = false, on = true, inactiveRows = [], participants } = {}) {
  let clock = Date.UTC(2026, 11, 10, 15, 0, 0);
  const db = memoryDb(), store = G.createGrupoStore(db, { now: () => clock }), audits = [], runs = [];
  const level = { [ADM]: 1 }, state = { botAdmin, on };
  const sock = fakeSock({ participants });
  const deps = {
    store, now: () => clock, featureOn: () => state.on,
    guard: async () => { if (denyGuard) throw new Error('Você não tem permissão para isso.'); },
    identify: async (_s, _c, jid) => ({ jid, canonical: jid, known: !jid.includes('desconhecido'), level: level[jid] || 0, isBot: jid === BOT }),
    botAdmin: async () => state.botAdmin, meta: async (s, jid) => s.groupMetadata(jid), audit: (jid, entry) => audits.push({ jid, ...entry }),
    inactive: () => inactiveRows, detect: text => require('../src/handlers/autoDownload').detectSocialLink(text),
    run: async (name, _s, ctx) => { runs.push({ name, args: ctx.args }); },
  };
  const c = G.createGrupoCommands(deps);
  const ctxOf = (argText = '', extra = {}) => ({ jid: CHAT, sender: ADM, isGroup: true, senderLevel: 1, PREFIX: '!', msg: { key: { id: 'CMD', remoteJid: CHAT }, message: {} }, args: argText ? argText.split(/\s+/) : [], argText, ...extra });
  const mention = (jid, argText = '') => ctxOf(argText, { msg: { key: { id: 'CMD', remoteJid: CHAT }, message: { extendedTextMessage: { contextInfo: { mentionedJid: [jid] } } } } });
  const quoted = (jid, argText = '', id = 'MSG1') => ctxOf(argText, { msg: { key: { id: 'CMD', remoteJid: CHAT }, message: { extendedTextMessage: { contextInfo: { stanzaId: id, participant: jid } } } } });
  return { db, store, sock, c, audits, runs, ctxOf, mention, quoted, state, advance: ms => { clock += ms; }, now: () => clock };
}

test('prazo: aceita só com unidade, formata de volta e rejeita o que é ambíguo', () => {
  assert.equal(G.parseDuration('15m'), 15 * 60_000); assert.equal(G.parseDuration('2h'), 7_200_000); assert.equal(G.parseDuration('1d'), 86_400_000);
  assert.equal(G.parseDuration('90s'), 90_000); assert.equal(G.parseDuration('10 min'), 600_000); assert.equal(G.parseDuration('3dias'), 3 * 86_400_000);
  for (const bad of ['15', '', 'abc', 'm15', '1x', '-5m', null, '1.5h']) assert.equal(G.parseDuration(bad), null, String(bad));
  assert.equal(G.formatDuration(15 * 60_000), '15 min'); assert.equal(G.formatDuration(90 * 60_000), '1 h 30 min'); assert.equal(G.formatDuration(86_400_000 + 3_600_000), '1 d 1 h');
  assert.equal(G.masked('5511900000001@s.whatsapp.net:5'), '+5511•••0001');
});

test('banco: silêncio vence no prazo, é por grupo, renova no mesmo par e a limpeza só tira o vencido', () => {
  const t = setup(); const s = t.store, now = t.now();
  s.silence(CHAT, ANA, now + 60_000, ADM, 'spam'); s.silence(OTHER, BIA, now + 120_000, ADM, '');
  assert.equal(s.silenced(CHAT, ANA).reason, 'spam'); assert.equal(s.silenced(OTHER, ANA), null, 'outro grupo não herda'); assert.equal(s.silenced(CHAT, BIA), null);
  assert.equal(s.hasActive(CHAT), true); assert.equal(s.active(CHAT).length, 1);
  s.silence(CHAT, ANA, now + 600_000, ADM, 'de novo'); assert.equal(s.active(CHAT).length, 1, 'mesmo par: renova, não duplica'); assert.equal(s.silenced(CHAT, ANA).reason, 'de novo');
  t.advance(121_000); assert.equal(s.silenced(OTHER, BIA), null, 'o prazo do outro grupo acabou'); assert.equal(s.hasActive(CHAT), true, 'o deste grupo (renovado) segue');
  t.advance(600_000); assert.equal(s.silenced(CHAT, ANA), null, 'passou do prazo'); assert.equal(s.hasActive(CHAT), false);
  assert.equal(s.purge(), 2, 'a limpeza leva só os vencidos'); assert.equal(s.unsilence(OTHER, BIA), false);
  s.silence(OTHER, BIA, t.now() + 60_000, ADM, ''); assert.equal(s.unsilence(OTHER, BIA), true); assert.equal(s.unsilence(OTHER, BIA), false);
  assert.equal(s.slow(CHAT), 0); s.setSlow(CHAT, 10, ADM); assert.equal(s.slow(CHAT), 10); assert.equal(s.slow(OTHER), 0); assert.equal(s.clearSlow(CHAT), true);
  assert.throws(() => s.setSlow(CHAT, 1, ADM), /CHECK/, 'o banco recusa valores fora de 3–3600');
});

function enforcerSetup({ actor, on = true } = {}) {
  const t = setup(), calls = { resolve: 0 }, logs = [];
  const enforcer = G.createEnforcer({ store: t.store, now: t.now, featureOn: () => on, log: (...a) => logs.push(a),
    resolveActor: async () => { calls.resolve++; return typeof actor === 'function' ? actor() : actor; } });
  const msg = (id = 'M', fromMe = false) => ({ key: { id, remoteJid: CHAT, fromMe, participant: ANA } });
  return { ...t, enforcer, calls, logs, msg };
}
const member = { phone: ANA, jid: ANA, owner: false, admin: false, botAdmin: true, securityLevel: 0 };

test('aplicação: sem regra no grupo nada é consultado; com silêncio a mensagem some; passado o prazo volta ao normal', async () => {
  const t = enforcerSetup({ actor: member });
  assert.equal(await t.enforcer.enforce(t.sock, t.msg(), { jid: CHAT }), false); assert.equal(t.calls.resolve, 0, 'grupo sem regra: custo zero');
  t.store.silence(CHAT, ANA, t.now() + 600_000, ADM, '');
  assert.equal(await t.enforcer.enforce(t.sock, t.msg('M1'), { jid: CHAT }), true);
  assert.deepEqual(deletes(t.sock).map(m => m.delete.id), ['M1']);
  assert.equal(await t.enforcer.enforce(t.sock, t.msg('M2'), { jid: OTHER }), false, 'outro grupo sem regra'); assert.equal(deletes(t.sock).length, 1);
  t.advance(601_000); assert.equal(await t.enforcer.enforce(t.sock, t.msg('M3'), { jid: CHAT }), false, 'prazo acabou'); assert.equal(deletes(t.sock).length, 1);
});

test('aplicação: dono, admin, o próprio bot, identidade em conflito e recurso desligado nunca são apagados', async () => {
  for (const actor of [{ ...member, owner: true }, { ...member, admin: true }, { ...member, securityLevel: 2 }, { ...member, phone: null }, null]) {
    const t = enforcerSetup({ actor }); t.store.silence(CHAT, ANA, t.now() + 600_000, ADM, ''); t.store.setSlow(CHAT, 60, ADM);
    assert.equal(await t.enforcer.enforce(t.sock, t.msg(), { jid: CHAT }), false, JSON.stringify(actor)); assert.equal(deletes(t.sock).length, 0);
  }
  const t = enforcerSetup({ actor: member }); t.store.silence(CHAT, ANA, t.now() + 600_000, ADM, '');
  assert.equal(await t.enforcer.enforce(t.sock, t.msg('B', true), { jid: CHAT }), false, 'mensagem do próprio bot');
  assert.equal(await t.enforcer.enforce(t.sock, t.msg(), { jid: ANA }), false, 'privado nunca');
  const off = enforcerSetup({ actor: member, on: false }); off.store.silence(CHAT, ANA, off.now() + 600_000, ADM, '');
  assert.equal(await off.enforcer.enforce(off.sock, off.msg(), { jid: CHAT }), false, 'Lobo Moderação desligada no grupo'); assert.equal(off.calls.resolve, 0);
});

test('aplicação: sem o bot ser admin não apaga (e avisa uma vez); falha do WhatsApp ou da identidade não derruba a conversa', async () => {
  const t = enforcerSetup({ actor: { ...member, botAdmin: false } }); t.store.silence(CHAT, ANA, t.now() + 600_000, ADM, '');
  for (let i = 0; i < 3; i++) assert.equal(await t.enforcer.enforce(t.sock, t.msg('N' + i), { jid: CHAT }), false);
  assert.equal(deletes(t.sock).length, 0); assert.equal(t.logs.filter(l => l[0] === 'warn').length, 1, 'aviso uma vez por hora');
  const f = enforcerSetup({ actor: () => { throw new Error('metadata falhou'); } }); f.store.silence(CHAT, ANA, f.now() + 600_000, ADM, '');
  assert.equal(await f.enforcer.enforce(f.sock, f.msg(), { jid: CHAT }), false); assert.equal(f.logs.at(-1)[0], 'error');
  const w = enforcerSetup({ actor: member }); w.store.silence(CHAT, ANA, w.now() + 600_000, ADM, '');
  w.sock.sendMessage = async () => { throw new Error('WhatsApp recusou'); };
  assert.equal(await w.enforcer.enforce(w.sock, w.msg(), { jid: CHAT }), false, 'falha ao apagar: a mensagem segue como estava');
});

test('modo lento: a primeira passa, a rápida some (com aviso no máximo 1 por minuto), depois do intervalo passa de novo, e cada pessoa tem o seu relógio', async () => {
  const t = enforcerSetup({ actor: member }); t.store.setSlow(CHAT, 10, ADM);
  assert.equal(await t.enforcer.enforce(t.sock, t.msg('A'), { jid: CHAT }), false, 'primeira passa');
  t.advance(4_000); assert.equal(await t.enforcer.enforce(t.sock, t.msg('B'), { jid: CHAT }), true, '4 s depois: apagada');
  t.advance(3_000); assert.equal(await t.enforcer.enforce(t.sock, t.msg('C'), { jid: CHAT }), true, 'apagada não reinicia o relógio');
  assert.equal(t.sock.sent.filter(m => /modo lento/.test(m.text || '')).length, 1, 'um aviso só');
  t.advance(4_000); assert.equal(await t.enforcer.enforce(t.sock, t.msg('D'), { jid: CHAT }), false, '11 s depois da primeira: passa');
  t.advance(1_000); assert.equal(await t.enforcer.enforce(t.sock, t.msg('E'), { jid: CHAT }), true, 'o relógio recomeçou na D');
  assert.equal(await t.enforcer.enforce(t.sock, t.msg('F'), { jid: OTHER }), false, 'outro grupo sem modo lento');
});

test('!silenciar: só admin, mostra a lista sem alvo, valida prazo e alvo, recusa protegidos e exige o bot admin antes de gravar', async () => {
  const denied = setup({ denyGuard: true }); await denied.c.silenciar(denied.sock, denied.mention(ANA, '15m'));
  assert.match(text(denied.sock), /LOBO SECURITY/); assert.equal(denied.store.active(CHAT).length, 0);

  const t = setup();
  await t.c.silenciar(t.sock, t.ctxOf('')); assert.match(text(t.sock), /Ninguém está silenciado/); assert.match(text(t.sock), /silenciar\* `@pessoa 15m/);
  for (const bad of ['30s', '0m', '8d', '8000h', '15x', '5']) { t.sock.sent.length = 0; await t.c.silenciar(t.sock, t.mention(ANA, bad)); assert.match(text(t.sock), /PRAZO INVÁLIDO/, bad); }
  assert.equal(t.store.active(CHAT).length, 0, 'nada gravado com prazo inválido');
  for (const [jid, re] of [[ADM, /protegidas/], [BOT, /protegidas/], ['desconhecido@s.whatsapp.net', /NÃO IDENTIFIQUEI/]]) { t.sock.sent.length = 0; await t.c.silenciar(t.sock, t.mention(jid, '10m')); assert.match(text(t.sock), re, jid); }
  assert.equal(t.store.active(CHAT).length, 0);
  t.state.botAdmin = false; t.sock.sent.length = 0; await t.c.silenciar(t.sock, t.mention(ANA, '10m')); assert.match(text(t.sock), /precisa ser administrador/); assert.equal(t.store.active(CHAT).length, 0, 'sem bot admin a regra não nasce');
  t.state.botAdmin = true; t.sock.sent.length = 0;
  await t.c.silenciar(t.sock, t.mention(ANA, '30m spam de link'));
  assert.match(text(t.sock), /SILENCIADO/); assert.match(text(t.sock), /30 min/); assert.match(text(t.sock), /spam de link/);
  assert.deepEqual(t.sock.sent.at(-1).mentions, [ANA]); const row = t.store.silenced(CHAT, ANA); assert.equal(row.reason, 'spam de link'); assert.equal(row.until - t.now(), 30 * 60_000);
  assert.deepEqual(t.audits.map(a => [a.action, a.target]), [['SILENCE', ANA]]);
  t.sock.sent.length = 0; await t.c.silenciar(t.sock, t.quoted(BIA, '')); assert.equal(t.store.silenced(CHAT, BIA).until - t.now(), 15 * 60_000, 'sem prazo: 15 min, alvo por resposta');
  t.sock.sent.length = 0; await t.c.silenciar(t.sock, t.ctxOf('5511900000002 1h')); assert.equal(t.store.silenced(CHAT, BIA).until - t.now(), 3_600_000, 'alvo por número');
  t.sock.sent.length = 0; await t.c.silenciar(t.sock, t.ctxOf('')); assert.match(text(t.sock), /falta/); assert.match(text(t.sock), /@5511900000001/);
  t.state.on = false; t.sock.sent.length = 0; await t.c.silenciar(t.sock, t.mention(ANA, '10m')); assert.match(text(t.sock), /desligada neste grupo/);
});

test('!dessilenciar: libera, é por grupo e avisa quando a pessoa não estava silenciada', async () => {
  const t = setup(); t.store.silence(CHAT, ANA, t.now() + 600_000, ADM, ''); t.store.silence(OTHER, ANA, t.now() + 600_000, ADM, '');
  await t.c.dessilenciar(t.sock, t.ctxOf('')); assert.match(text(t.sock), /Mencione, responda ou envie o número/);
  t.sock.sent.length = 0; await t.c.dessilenciar(t.sock, t.mention(BIA)); assert.match(text(t.sock), /não estava silenciada/);
  t.sock.sent.length = 0; await t.c.dessilenciar(t.sock, t.mention(ANA)); assert.match(text(t.sock), /LIBERADO/);
  assert.equal(t.store.silenced(CHAT, ANA), null); assert.ok(t.store.silenced(OTHER, ANA), 'o silêncio do outro grupo continua');
  assert.deepEqual(t.audits.map(a => a.action), ['UNSILENCE']);
  const denied = setup({ denyGuard: true }); denied.store.silence(CHAT, ANA, denied.now() + 600_000, ADM, ''); await denied.c.dessilenciar(denied.sock, denied.mention(ANA)); assert.ok(denied.store.silenced(CHAT, ANA), 'sem permissão não libera');
});

test('!slowmode: mostra o estado, liga com segundos/minutos, valida 3–3600, exige bot admin e desliga', async () => {
  const t = setup();
  await t.c.slowmode(t.sock, t.ctxOf('')); assert.match(text(t.sock), /Desligado/);
  for (const bad of ['1', '2', '9999', 'abc', '5h']) { t.sock.sent.length = 0; await t.c.slowmode(t.sock, t.ctxOf(bad)); assert.match(text(t.sock), /VALOR INVÁLIDO/, bad); }
  assert.equal(t.store.slow(CHAT), 0);
  t.state.botAdmin = false; await t.c.slowmode(t.sock, t.ctxOf('10')); assert.equal(t.store.slow(CHAT), 0, 'sem bot admin não liga'); t.state.botAdmin = true;
  t.sock.sent.length = 0; await t.c.slowmode(t.sock, t.ctxOf('10')); assert.equal(t.store.slow(CHAT), 10); assert.match(text(t.sock), /10 s/);
  await t.c.slowmode(t.sock, t.ctxOf('2m')); assert.equal(t.store.slow(CHAT), 120);
  t.sock.sent.length = 0; await t.c.slowmode(t.sock, t.ctxOf('')); assert.match(text(t.sock), /120 s/);
  await t.c.slowmode(t.sock, t.ctxOf('off')); assert.equal(t.store.slow(CHAT), 0); assert.deepEqual(t.audits.map(a => a.result), ['ON:10', 'ON:120', 'OFF']);
});

test('!admins, !membros e !inativos: marcam só admins (sem o bot), contam sem listar números e a lista de inativos só lista', async () => {
  const t = setup({ inactiveRows: [{ jid: ANA }, { jid: ADM }, { jid: BIA }] });
  await t.c.admins(t.sock, t.ctxOf('')); assert.deepEqual(t.sock.sent.at(-1).mentions, [ADM], 'o bot não se marca'); assert.match(text(t.sock), /ADMINS \(`1`\)/);
  t.sock.sent.length = 0; t.store.silence(CHAT, ANA, t.now() + 600_000, ADM, ''); t.store.setSlow(CHAT, 30, ADM);
  await t.c.membros(t.sock, t.ctxOf('')); assert.match(text(t.sock), /Total: \*4\*/); assert.match(text(t.sock), /Admins: \*2\*/); assert.match(text(t.sock), /Silenciados agora: \*1\*/); assert.match(text(t.sock), /30 s/);
  assert.doesNotMatch(text(t.sock), /5511900000001/, 'não lista números');
  t.sock.sent.length = 0; await t.c.inativos(t.sock, t.ctxOf('30'));
  const out = text(t.sock); assert.match(out, /INATIVOS \(`2`\)/, 'admin fica de fora'); assert.match(out, /5511`•••`0001/); assert.match(out, /5511`•••`0002/); assert.doesNotMatch(out, /5511900000001|5511900000099/); assert.match(out, /ninguém foi removido/);
  t.sock.sent.length = 0; await t.c.inativos(t.sock, t.ctxOf('0')); assert.match(text(t.sock), /de `1` a `365`/);
  t.sock.sent.length = 0; await t.c.inativos(t.sock, t.ctxOf('400')); assert.match(text(t.sock), /de `1` a `365`/);
  const empty = setup(); await empty.c.inativos(empty.sock, empty.ctxOf('')); assert.match(text(empty.sock), /Ninguém sem mensagens/);
  const many = setup({ inactiveRows: Array.from({ length: 40 }, (_, i) => ({ jid: `55119000010${String(i).padStart(2, '0')}@s.whatsapp.net` })) });
  await many.c.inativos(many.sock, many.ctxOf('7')); assert.match(text(many.sock), /INATIVOS \(`40`\)/); assert.match(text(many.sock), /e mais `15`/);
  const denied = setup({ denyGuard: true, inactiveRows: [{ jid: ANA }] }); await denied.c.inativos(denied.sock, denied.ctxOf('7')); assert.doesNotMatch(text(denied.sock), /INATIVOS/, 'sem permissão não lista');
});

test('!convite: o link vai só ao privado de quem pediu; revogar troca o link; sem bot admin ou sem permissão nada acontece', async () => {
  const t = setup();
  await t.c.convite(t.sock, t.ctxOf(''));
  assert.match(text(t.sock, ADM), /https:\/\/chat\.whatsapp\.com\/ABC123/); assert.doesNotMatch(text(t.sock, CHAT), /chat\.whatsapp\.com/, 'nunca no grupo'); assert.match(text(t.sock, CHAT), /privado/);
  t.sock.sent.length = 0; await t.c.convite(t.sock, t.ctxOf('revogar')); assert.equal(t.sock.calls.revoke, 1); assert.match(text(t.sock, ADM), /NOVO456/); assert.match(text(t.sock, ADM), /o antigo deixou de valer/);
  assert.deepEqual(t.audits.map(a => a.action), ['INVITE_READ', 'INVITE_REVOKE']);
  const noBot = setup({ botAdmin: false }); await noBot.c.convite(noBot.sock, noBot.ctxOf('revogar')); assert.equal(noBot.sock.calls.revoke, 0); assert.doesNotMatch(text(noBot.sock), /chat\.whatsapp\.com/);
  const denied = setup({ denyGuard: true }); await denied.c.convite(denied.sock, denied.ctxOf('')); assert.equal(denied.sock.calls.invite, 0);
  const broken = setup(); broken.sock.groupInviteCode = async () => { throw new Error('rate-overlimit'); }; await broken.c.convite(broken.sock, broken.ctxOf('')); assert.match(text(broken.sock), /não entregou o link/);
});

test('!anuncio: moldura com título, --todos marca todo mundo de forma oculta, e sem texto mostra o uso', async () => {
  const t = setup();
  await t.c.anuncio(t.sock, t.ctxOf('')); assert.match(text(t.sock), /anuncio/);
  t.sock.sent.length = 0; await t.c.anuncio(t.sock, t.ctxOf('Reunião | Hoje às 20h na sala 2'));
  assert.match(text(t.sock), /📢 Reunião/); assert.match(text(t.sock), /Hoje às `20h`/); assert.deepEqual(t.sock.sent.at(-1).mentions, [ADM], 'sem --todos só marca quem enviou');
  t.sock.sent.length = 0; await t.c.anuncio(t.sock, t.ctxOf('Sem título aqui --todos'));
  assert.match(text(t.sock), /📢 ANÚNCIO/); assert.equal(new Set(t.sock.sent.at(-1).mentions).size, 4, 'todos os participantes');
  assert.deepEqual(t.audits.map(a => a.result), ['PLAIN', 'ALL']);
  const denied = setup({ denyGuard: true }); await denied.c.anuncio(denied.sock, denied.ctxOf('Oi | mundo')); assert.doesNotMatch(text(denied.sock), /📢/);
});

test('!apagar: apaga só a mensagem respondida (e o comando), exige o bot admin para a de outras pessoas e explica que não há lote', async () => {
  const t = setup();
  await t.c.apagar(t.sock, t.ctxOf('')); assert.match(text(t.sock), /Responda à mensagem/); assert.match(text(t.sock), /lote/); assert.equal(deletes(t.sock).length, 0);
  t.sock.sent.length = 0; await t.c.apagar(t.sock, t.quoted(ANA, '', 'ALVO1'));
  assert.deepEqual(deletes(t.sock).map(m => [m.delete.id, m.delete.fromMe, m.delete.participant]), [['ALVO1', false, ANA], ['CMD', undefined, undefined]]);
  t.sock.sent.length = 0; await t.c.apagar(t.sock, t.quoted(BOT + ':3', '', 'MINHA')); assert.equal(deletes(t.sock)[0].delete.fromMe, true, 'mensagem do próprio bot');
  const noBot = setup({ botAdmin: false }); await noBot.c.apagar(noBot.sock, noBot.quoted(ANA, '', 'X')); assert.equal(deletes(noBot.sock).length, 0); assert.match(text(noBot.sock), /precisa ser administrador/);
  const noBotMine = setup({ botAdmin: false }); await noBotMine.c.apagar(noBotMine.sock, noBotMine.quoted(BOT, '', 'Y')); assert.equal(deletes(noBotMine.sock)[0].delete.id, 'Y', 'o bot sempre pode apagar a própria');
  const denied = setup({ denyGuard: true }); await denied.c.apagar(denied.sock, denied.quoted(ANA, '', 'Z')); assert.equal(deletes(denied.sock).length, 0);
  assert.equal(t.audits[0].action, 'DELETE_MESSAGE');
});

test('!baixar: escolhe o comando certo pelo link real, áudio do YouTube vira play_audio e link inválido não chama nada', async () => {
  const t = setup(); const ask = argText => t.c.baixar(t.sock, t.ctxOf(argText));
  await ask('https://vm.tiktok.com/ZMabc123/'); assert.deepEqual(t.runs.at(-1), { name: 'tiktok_video', args: ['https://vm.tiktok.com/ZMabc123/'] });
  await ask('https://www.instagram.com/reel/Cabc123/'); assert.equal(t.runs.at(-1).name, 'instagram');
  await ask('https://youtu.be/abcdefghijk'); assert.equal(t.runs.at(-1).name, 'play_video');
  await ask('https://youtu.be/abcdefghijk audio'); assert.equal(t.runs.at(-1).name, 'play_audio'); assert.deepEqual(t.runs.at(-1).args, ['https://youtu.be/abcdefghijk']);
  await ask('https://x.com/fulano/status/1234567890'); assert.equal(t.runs.at(-1).name, 'twitter_video');
  const before = t.runs.length;
  for (const bad of ['https://exemplo.com/video', 'https://www.instagram.com/perfil/', 'https://127.0.0.1/x', 'sem link nenhum']) { t.sock.sent.length = 0; await ask(bad); assert.match(text(t.sock), /LINK NÃO SUPORTADO|Faltou um argumento|Use assim/, bad); }
  assert.equal(t.runs.length, before, 'nada foi disparado');
});

test('registro real: comandos, apelidos, ativação padrão e menu; os comandos antigos seguem iguais', () => {
  process.env.LOBO_NO_ARENA_SWEEPER = '1';
  const log = console.log; console.log = () => {}; let reg;
  try { reg = require('../src/core/commandRegistry'); require('../src/handlers/commands').loadAllCommands(); } finally { console.log = log; }
  const get = name => reg.registry.get(name);
  for (const [name, level] of [['silenciar', 1], ['dessilenciar', 1], ['slowmode', 1], ['inativos', 1], ['convite', 1], ['anuncio', 1], ['apagar', 1], ['admins', 0], ['membros', 0], ['baixar', 0]]) {
    assert.ok(get(name), name); assert.equal(get(name).minLevel || 0, level, name + ' nível');
  }
  for (const name of ['silenciar', 'dessilenciar', 'slowmode', 'inativos', 'convite', 'anuncio', 'apagar', 'admins', 'membros']) assert.equal(get(name).groupOnly, true, name + ' só em grupo');
  assert.equal(get('mutar'), get('silenciar')); assert.equal(get('desmutar'), get('dessilenciar')); assert.equal(get('modolento'), get('slowmode')); assert.equal(get('download'), get('baixar'));
  assert.equal(get('perguntar'), get('pergunta'), 'apelido novo da IA existente'); assert.equal(get('video'), get('ytmp4'));
  assert.ok(get('mute') && get('unmute') && get('limparinatividade'), 'comandos antigos intactos'); assert.notEqual(get('mute'), get('silenciar'));
  assert.ok(require('../src/activations/registry').list().some(f => f.id === 'lobomoderacao' && f.default === true), 'ativação registrada, ligada por padrão');
  const { categoryOf } = require('../src/menus/catalog');
  for (const name of ['silenciar', 'dessilenciar', 'slowmode', 'inativos', 'convite', 'anuncio', 'apagar']) assert.equal(categoryOf(get(name)), 'grupo', name + ' no menu grupo, não no adm');
  const shortcuts = require('../src/commands/shortcuts').resolveInput('limparinativos', [], name => reg.registry.has(name), [...reg.registry.values()].map(c => c.name));
  assert.equal(shortcuts.command, 'limparinatividade', '!limparinativos chama a limpeza que já existia');
});
