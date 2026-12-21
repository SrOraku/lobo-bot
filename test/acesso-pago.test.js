'use strict';
// Acesso pago (Painel Lobo Bot): chave LOBO1 exatamente como o painel gera, resgate único, barreira e comandos.
// Tudo com o código real; só o WhatsApp é simulado (sock falso) e o relógio é controlado.
process.env.BOT_OWNER = '5511987650001';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const A = require('../src/licensing/paid-access');

const SECRET = 'segredo-do-painel-lobo-bot-teste-01';
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 21, 15, 0, 0);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-acesso-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let seq = 0;
const newFile = () => path.join(tmp, `caso-${++seq}`, 'access-paid.json');

// Exatamente o exemplo em Node.js da especificação do painel; só o relógio, o id e o payload são controláveis.
function panelKey(segredo, { days = 7, now = T0, id = crypto.randomBytes(9).toString('hex'), payload: forced } = {}) {
  const payload = forced || { v: 1, id, days, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 30 * 86400 };
  const segment = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const assinatura = crypto.createHmac('sha256', segredo).update('LOBO1.' + segment).digest('base64url');
  return `LOBO1.${segment}.${assinatura}`;
}

// ── 1. Especificação da chave ──────────────────────────────────────────────────────────────────────────
test('chave gerada pelo exemplo do painel é aceita e o payload volta igual', () => {
  const key = panelKey(SECRET, { id: 'abc123def456', days: 30 });
  assert.ok(!key.includes('='), 'base64url sem padding');
  const result = A.verifyKey(key, SECRET, { now: T0 });
  assert.deepEqual(result, { ok: true, payload: { v: 1, id: 'abc123def456', days: 30, iat: T0 / 1000, exp: T0 / 1000 + 30 * 86400 } });
  for (const days of A.PLANS) assert.equal(A.verifyKey(panelKey(SECRET, { days }), SECRET, { now: T0 }).ok, true, `plano ${days}`);
  assert.equal(A.verifyKey(`  ${key}  `, SECRET, { now: T0 }).ok, true, 'espaços nas pontas não atrapalham');
});

test('validação segue a ordem: formato → assinatura → payload → iat → exp', () => {
  const now = T0, sec = Math.floor(now / 1000), code = (key, secret = SECRET) => A.verifyKey(key, secret, { now }).code;
  const good = panelKey(SECRET), [, seg, sig] = good.split('.');
  // 1. formato
  for (const bad of ['', 'LOBO1', `LOBO1.${seg}`, `LOBO2.${seg}.${sig}`, `LOBO1.${seg}.${sig}.x`, `LOBO1.${seg}!.${sig}`, `LOBO1.${seg}.${sig.slice(0, 20)}`, `LOBO1..${sig}`])
    assert.equal(code(bad), 'FORMAT', bad.slice(0, 30));
  assert.equal(code(good, ''), 'NO_SECRET');
  assert.equal(code(good, 'curto-demais'), 'NO_SECRET', 'segredo com menos de 16 caracteres não confere nada');
  // 2. assinatura: outro segredo, payload trocado, assinatura trocada
  assert.equal(code(good, SECRET + 'x'), 'SIGNATURE');
  const forged = Buffer.from(JSON.stringify({ v: 1, id: 'abc123def456', days: 3650, iat: sec, exp: sec + 86400 })).toString('base64url');
  assert.equal(code(`LOBO1.${forged}.${sig}`), 'SIGNATURE', 'mudar os dias sem o segredo não funciona');
  assert.equal(code(`LOBO1.${seg}.${sig.slice(0, -1)}${sig.at(-1) === 'A' ? 'B' : 'A'}`), 'SIGNATURE');
  // vencida E com outro segredo: a assinatura vem antes do prazo
  assert.equal(code(panelKey(SECRET, { now: now - 40 * DAY }), SECRET + 'x'), 'SIGNATURE');
  // 3. payload (todos assinados corretamente)
  const signed = payload => panelKey(SECRET, { payload });
  const base = { v: 1, id: 'abcdef', days: 7, iat: sec, exp: sec + 100 };
  for (const payload of [
    { ...base, v: 2 }, { ...base, v: '1' }, { ...base, id: 'abc12' }, { ...base, id: 'a'.repeat(65) }, { ...base, id: 'abc def' }, { ...base, id: 123456 },
    { ...base, days: -1 }, { ...base, days: 3651 }, { ...base, days: 7.5 }, { ...base, days: '7' },
    { ...base, iat: String(sec) }, { ...base, iat: sec + 0.5 }, { v: 1, id: 'abcdef', days: 7, iat: sec }, [1, 2, 3],
  ]) assert.equal(code(signed(payload)), 'PAYLOAD', JSON.stringify(payload));
  assert.equal(code(`LOBO1.${Buffer.from('não é json').toString('base64url')}.${crypto.createHmac('sha256', SECRET).update('LOBO1.' + Buffer.from('não é json').toString('base64url')).digest('base64url')}`), 'PAYLOAD');
  assert.equal(A.verifyKey(signed({ ...base, days: 3650 }), SECRET, { now }).ok, true, 'até 3650 dias');
  assert.equal(A.verifyKey(signed({ ...base, id: 'a_B-9'.repeat(12) + 'abcd' }), SECRET, { now }).ok, true, 'id de 64 caracteres');
  // payload inválido E no futuro: o payload vem antes do iat
  assert.equal(code(signed({ ...base, v: 2, iat: sec + 9999 })), 'PAYLOAD');
  // 4. iat até 300 s no futuro
  assert.equal(A.verifyKey(signed({ ...base, iat: sec + 300 }), SECRET, { now }).ok, true);
  assert.equal(code(signed({ ...base, iat: sec + 301 })), 'FUTURE');
  // iat no futuro E vencida: o iat vem antes do exp
  assert.equal(code(signed({ ...base, iat: sec + 301, exp: sec - 1 })), 'FUTURE');
  // 5. prazo de resgate
  assert.equal(code(signed({ ...base, exp: sec })), 'EXPIRED');
  assert.equal(A.verifyKey(signed({ ...base, exp: sec + 1 }), SECRET, { now }).ok, true);
  const expired = A.verifyKey(panelKey(SECRET, { now: now - 31 * DAY }), SECRET, { now });
  assert.equal(expired.code, 'EXPIRED');
  assert.equal(expired.payload.exp, Math.floor((now - 31 * DAY) / 1000) + 30 * 86400, 'devolve o prazo para a mensagem');
});

test('!acessos gerar usa o mesmo algoritmo do painel (chave idêntica para o mesmo id e horário)', () => {
  const ours = A.createKey(SECRET, 30, { now: T0, id: 'fixo123abc' });
  assert.equal(ours.key, panelKey(SECRET, { id: 'fixo123abc', days: 30 }));
  assert.deepEqual(Object.keys(ours.payload), ['v', 'id', 'days', 'iat', 'exp']);
  assert.equal(ours.payload.exp - ours.payload.iat, 30 * 86400, 'prazo de resgate = geração + 30 dias');
  const random = A.createKey(SECRET, 0, { now: T0 });
  assert.match(random.payload.id, /^[0-9a-f]{18}$/);
  assert.equal(A.verifyKey(random.key, SECRET, { now: T0 }).payload.days, 0);
  assert.throws(() => A.createKey(SECRET, 15), { code: 'ACCESS_PLAN' });
  assert.throws(() => A.createKey('curto', 7), { code: 'ACCESS_SECRET' });
});

test('segredo e LOBO_ACCESS_REQUIRED: sem segredo desliga; 0 desliga; 1 obriga', () => {
  const s = env => { const r = A.settings(env); return [r.enabled, r.valid, r.required]; };
  assert.deepEqual(s({}), [false, false, null], 'sem segredo: nada muda no bot');
  assert.deepEqual(s({ LOBO_ACCESS_SECRET: '   ' }), [false, false, null]);
  assert.deepEqual(s({ LOBO_ACCESS_SECRET: '123456789012345' }), [false, false, null], '15 caracteres não valem');
  assert.deepEqual(s({ LOBO_ACCESS_SECRET: '  1234567890123456  ' }), [true, true, null], 'espaços nas pontas são ignorados');
  assert.equal(A.settings({ LOBO_ACCESS_SECRET: `  ${SECRET}  ` }).secret, SECRET);
  assert.deepEqual(s({ LOBO_ACCESS_SECRET: SECRET, LOBO_ACCESS_REQUIRED: '0' }), [false, true, false]);
  assert.deepEqual(s({ LOBO_ACCESS_REQUIRED: '1' }), [true, false, true], 'obriga mesmo sem segredo');
  assert.deepEqual(s({ LOBO_ACCESS_SECRET: SECRET, LOBO_ACCESS_REQUIRED: '1' }), [true, true, true]);
  assert.equal(A.describe({ LOBO_ACCESS_SECRET: SECRET }).secret, undefined, 'o estado nunca leva o valor do segredo');
});

test('a chave é encontrada mesmo com negrito, código, invisíveis, quebra de linha e prefixo minúsculo', () => {
  const key = panelKey(SECRET);
  assert.deepEqual(A.findKey(`*${key}*`), [key]);
  assert.deepEqual(A.findKey('```' + key + '```'), [key]);
  assert.deepEqual(A.findKey(`\u200b${key}\u2060`), [key]);
  assert.equal(A.findKey(`${key.slice(0, 40)}\n${key.slice(40)}`)[0], key, 'quebrada no payload');
  const split = A.findKey(`${key.slice(0, -10)} ${key.slice(-10)}`);
  assert.ok(split.includes(key), 'quebrada na assinatura: a versão emendada também é testada');
  assert.equal(A.verifyKey(A.findKey('lobo1' + key.slice(5))[0], SECRET, { now: T0 }).ok, true);
  assert.deepEqual(A.findKey('sem chave aqui'), []);
});

// ── 2. Armazenamento e regras de resgate ─────────────────────────────────────────────────────────────────
function makeStore({ file = newFile(), start = T0 } = {}) {
  const clock = { t: start };
  const store = A.createAccessStore({ file, now: () => clock.t });
  return { store, clock, file };
}
const payloadOf = (key, now) => A.verifyKey(key, SECRET, { now }).payload;
const P1 = '5511988880001', P2 = '5511988880002';
const person = (phone, ...more) => ({ ids: [phone, ...more], primary: phone });

test('resgate único: soma na renovação, mesma pessoa não soma de novo e outra pessoa é recusada', () => {
  const { store, clock } = makeStore();
  const k7 = payloadOf(panelKey(SECRET, { days: 7 }), T0);
  const first = store.redeem(person(P1), k7);
  assert.equal(first.status, 'OK');
  assert.equal(first.record.expiresAt, T0 + 7 * DAY, 'a validade começa no resgate');
  clock.t = T0 + 2 * DAY;
  const again = store.redeem(person(P1), k7);
  assert.equal(again.status, 'ALREADY_YOURS');
  assert.equal(again.record.expiresAt, T0 + 7 * DAY, 'resgatar de novo não soma dias');
  assert.equal(store.redeem(person(P2), k7).status, 'USED', 'outra pessoa com a mesma chave é recusada');
  assert.equal(store.find([P2]).status, 'none');
  const k30 = payloadOf(panelKey(SECRET, { days: 30, now: clock.t }), clock.t);
  const renewed = store.redeem(person(P1), k30);
  assert.equal(renewed.status, 'OK');
  assert.equal(renewed.record.expiresAt, T0 + 37 * DAY, 'renovar com chave nova soma ao saldo restante');
  assert.equal(renewed.before.active, true);
  const permanent = store.redeem(person(P1), payloadOf(panelKey(SECRET, { days: 0, now: clock.t }), clock.t));
  assert.equal(permanent.status, 'OK');
  assert.equal(permanent.record.permanent, true);
  assert.equal(permanent.record.expiresAt, null);
  const spare = payloadOf(panelKey(SECRET, { days: 90, now: clock.t }), clock.t);
  assert.equal(store.redeem(person(P1), spare).status, 'ALREADY_PERMANENT');
  assert.equal(store.redeemed(spare.id), null, 'quem já é permanente não gasta a chave');
  assert.equal(store.redeem(person(P2), spare).status, 'OK', 'a mesma chave continua valendo para outra pessoa');
  assert.equal(store.find([P2]).record.expiresAt, clock.t + 90 * DAY);
});

test('acesso vence; renovar depois de vencido conta a partir do resgate', () => {
  const { store, clock } = makeStore();
  store.redeem(person(P1), payloadOf(panelKey(SECRET, { days: 7 }), T0));
  clock.t = T0 + 7 * DAY - 1;
  assert.equal(store.find([P1]).status, 'active');
  clock.t = T0 + 7 * DAY;
  const expired = store.find([P1]);
  assert.equal(expired.status, 'expired');
  assert.equal(expired.record.expiresAt, T0 + 7 * DAY);
  clock.t = T0 + 10 * DAY;
  const renewed = store.redeem(person(P1), payloadOf(panelKey(SECRET, { days: 30, now: clock.t }), clock.t));
  assert.equal(renewed.record.expiresAt, T0 + 40 * DAY, 'não soma o tempo que já tinha vencido');
  assert.equal(renewed.before.active, false);
});

test('bloquear e desbloquear: bloqueado não usa nem gasta chave; o tempo restante volta ao desbloquear', () => {
  const { store, clock } = makeStore();
  store.redeem(person(P1), payloadOf(panelKey(SECRET, { days: 30 }), T0));
  assert.equal(store.block(person(P1)).status, 'OK');
  assert.equal(store.block(person(P1)).status, 'ALREADY');
  assert.equal(store.find([P1]).status, 'blocked');
  const key = payloadOf(panelKey(SECRET, { days: 7 }), T0);
  assert.equal(store.redeem(person(P1), key).status, 'BLOCKED');
  assert.equal(store.redeemed(key.id), null, 'bloqueado não gasta a chave');
  clock.t = T0 + DAY;
  assert.equal(store.unblock([P1]).status, 'OK');
  const back = store.find([P1]);
  assert.equal(back.status, 'active');
  assert.equal(back.record.expiresAt, T0 + 30 * DAY, 'o prazo segue o mesmo (o bloqueio não pausa a validade)');
  assert.equal(store.unblock([P1]).status, 'NOT_BLOCKED');
  // bloquear quem nunca teve acesso cria a ficha; desbloquear apaga a ficha vazia
  assert.equal(store.block(person(P2)).status, 'OK');
  assert.equal(store.find([P2]).status, 'blocked');
  assert.equal(store.unblock([P2]).status, 'OK');
  assert.equal(store.find([P2]).record, null);
  assert.equal(store.unblock(['5511988889999']).status, 'NOT_FOUND');
});

test('remover tira o acesso, mantém as chaves gastas e preserva o bloqueio', () => {
  const { store } = makeStore();
  const key = payloadOf(panelKey(SECRET, { days: 30 }), T0);
  store.redeem(person(P1), key);
  const removed = store.remove([P1]);
  assert.equal(removed.status, 'OK');
  assert.equal(removed.keptBlock, false);
  assert.equal(store.find([P1]).status, 'none');
  assert.equal(store.redeem(person(P1), key).status, 'ALREADY_YOURS', 'a chave já resgatada não volta a valer');
  assert.equal(store.redeem(person(P2), key).status, 'USED');
  store.grant(person(P2), 7); store.block(person(P2));
  assert.equal(store.remove([P2]).keptBlock, true);
  assert.equal(store.find([P2]).status, 'blocked');
  assert.equal(store.remove(['5511988889999']).status, 'NOT_FOUND');
});

test('liberar manual soma, aceita permanente e respeita o nono dígito', () => {
  const { store } = makeStore();
  assert.equal(store.grant(person('5543999990001'), 7).status, 'OK');
  assert.equal(store.find(['554399990001']).status, 'active', 'o WhatsApp pode identificar sem o nono dígito');
  assert.equal(store.grant(person('554399990001'), 3).record.expiresAt, T0 + 10 * DAY, 'mesma pessoa: soma');
  assert.equal(store.list().length, 1);
  assert.equal(store.grant(person(P1), 0).record.permanent, true);
  assert.equal(store.grant(person(P1), 30).status, 'ALREADY_PERMANENT');
  assert.equal(store.find([P1]).record.source, 'manual');
});

test('a mesma pessoa vale pelo LID e pelo telefone, em qualquer conversa (e fichas duplicadas se juntam)', () => {
  const { store, clock } = makeStore();
  const LID = '987654321012345@lid';
  // resgatou quando o WhatsApp só mostrava o LID
  assert.equal(store.redeem({ ids: [LID], primary: LID }, payloadOf(panelKey(SECRET, { days: 7 }), T0)).status, 'OK');
  assert.equal(store.find([LID]).status, 'active');
  assert.equal(store.find([P1]).status, 'none', 'ainda não há vínculo entre o LID e o telefone');
  // mensagem que traz os dois (participantAlt): a ficha passa a morar no telefone e vale pelos dois
  const linked = store.find([P1, LID], P1);
  assert.equal(linked.status, 'active');
  assert.equal(linked.key, P1);
  assert.equal(store.find([P1]).status, 'active');
  assert.equal(store.find([LID]).key, P1);
  const saved = store.version();
  assert.equal(store.find([P1, LID], P1).status, 'active');
  assert.equal(store.version(), saved, 'consulta sem novidade não copia nem grava o arquivo de novo');
  // fichas separadas da mesma pessoa (uma pelo LID, outra pelo telefone) somam o que restava nas duas
  const other = makeStore().store, LID2 = '111222333444555@lid';
  other.redeem({ ids: [LID2], primary: LID2 }, payloadOf(panelKey(SECRET, { days: 7 }), T0));
  other.grant(person(P2), 30);
  const merged = other.find([P2, LID2], P2);
  assert.equal(merged.key, P2);
  assert.equal(merged.record.expiresAt, T0 + 37 * DAY);
  assert.equal(other.list().length, 1);
  clock.t = T0 + DAY;
  const key = payloadOf(panelKey(SECRET, { days: 7 }), T0);
  store.redeem(person(P2), key);
  assert.equal(store.redeem({ ids: [LID], primary: LID }, key).status, 'USED', 'outra pessoa, mesmo pelo LID');
});

test('arquivo: gravação atômica com permissão restrita, sem a chave inteira, e recarrega igual', () => {
  const { store, file } = makeStore();
  const key = panelKey(SECRET, { days: 30, id: 'persist123' });
  store.redeem(person(P1), payloadOf(key, T0));
  store.grant(person(P2), 7); store.block(person(P2));
  const text = fs.readFileSync(file, 'utf8'), data = JSON.parse(text);
  assert.equal(data.version, 1);
  assert.deepEqual(Object.keys(data.users).sort(), [P1, P2]);
  assert.equal(data.redeemed.persist123.by, P1);
  assert.ok(!text.includes(key.split('.')[2]) && !text.includes(key.split('.')[1]), 'nem a assinatura nem o payload ficam salvos');
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter(name => name.endsWith('.tmp')), [], 'sem temporários esquecidos');
  const reloaded = A.createAccessStore({ file, now: () => T0 });
  assert.equal(reloaded.find([P1]).record.expiresAt, T0 + 30 * DAY);
  assert.equal(reloaded.find([P2]).status, 'blocked');
  assert.equal(reloaded.redeem(person(P2), payloadOf(key, T0)).status, 'USED', 'o resgate único sobrevive ao reinício');
});

test('arquivo com defeito: usa a cópia de segurança e preserva o defeituoso; falha ao gravar não muda nada', () => {
  const { store, file } = makeStore();
  store.grant(person(P1), 30);
  store.grant(person(P2), 7); // a segunda gravação deixa a primeira em .bak
  fs.writeFileSync(file, '{ quebrado');
  const recovered = A.createAccessStore({ file, now: () => T0 });
  assert.equal(recovered.find([P1]).status, 'active', 'restaurado do .bak');
  recovered.grant(person('5511988880003'), 7);
  assert.ok(fs.readdirSync(path.dirname(file)).some(name => name.startsWith('access-paid.json.corrupt-')), 'o arquivo com defeito foi guardado');
  assert.doesNotThrow(() => JSON.parse(fs.readFileSync(file, 'utf8')));
  // pasta impossível (um arquivo no lugar do diretório): a gravação falha e a memória continua igual
  const blocker = path.join(tmp, `bloqueio-${++seq}`);
  fs.writeFileSync(blocker, 'x');
  const broken = A.createAccessStore({ file: path.join(blocker, 'access-paid.json'), now: () => T0 });
  const key = payloadOf(panelKey(SECRET), T0);
  assert.throws(() => broken.redeem(person(P1), key));
  assert.equal(broken.find([P1]).status, 'none');
  assert.equal(broken.redeemed(key.id), null, 'a chave não ficou gasta');
});

test('chaves resgatadas só são esquecidas 7 dias depois do prazo de resgate (que já as recusa)', () => {
  const { store, clock } = makeStore();
  const key = payloadOf(panelKey(SECRET, { days: 7 }), T0);
  store.redeem(person(P1), key);
  clock.t = (key.exp + 7 * 86400 - 10) * 1000;
  store.grant(person(P2), 1);
  assert.ok(store.redeemed(key.id), 'ainda guardada');
  clock.t = (key.exp + 7 * 86400 + 10) * 1000;
  store.redeem(person(P2), payloadOf(panelKey(SECRET, { now: clock.t }), clock.t));
  assert.equal(store.redeemed(key.id), null);
  assert.equal(A.verifyKey(panelKey(SECRET, { id: key.id, now: T0 }), SECRET, { now: clock.t }).code, 'EXPIRED', 'e continua recusada pelo prazo');
});

// ── 3. Barreira e comandos (sock falso) ─────────────────────────────────────────────────────────────────
function fakeSock() {
  const sent = [];
  return { sent, user: { id: '5511900000999:7@s.whatsapp.net' }, sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return { key: { id: `bot-${sent.length}`, fromMe: true, remoteJid: jid } }; } };
}
const texts = sock => sock.sent.filter(m => m.content.text).map(m => m.content.text);
let msgSeq = 0;
const jidOf = value => (String(value).includes('@') ? String(value) : `${value}@s.whatsapp.net`);
function dm(phone, args = [], extra = {}) {
  const jid = jidOf(phone);
  return { jid, sender: jid, isGroup: false, args, PREFIX: '!', senderLevel: 0, msg: { key: { remoteJid: jid, id: `m${++msgSeq}`, fromMe: false } }, ...extra };
}
function inGroup(phone, args = [], extra = {}) {
  const sender = jidOf(phone);
  return { jid: '120363000000000001@g.us', sender, isGroup: true, args, PREFIX: '!', senderLevel: 0, msg: { key: { remoteJid: '120363000000000001@g.us', participant: sender, id: `g${++msgSeq}`, fromMe: false } }, ...extra };
}
const OWNER = '5511987650001';
function makeAccess({ env = { LOBO_ACCESS_SECRET: SECRET }, deep = null, lookup = null, identify = null } = {}) {
  const { store, clock, file } = makeStore();
  const access = A.createPaidAccess({
    store, env: () => env, now: () => clock.t, owners: () => [OWNER],
    identify: identify || (async (sock, ctx) => { const id = A.idOf(ctx.sender); return { conflict: false, ids: [id], primary: id, phone: /@lid$/.test(id) ? null : id }; }),
    resolve: deep || (async () => ({ owner: false, phone: null, conflict: false })),
    lookupNumber: lookup || (async (sock, jid) => ({ jid })),
  });
  return { access, store, clock, file, env };
}

test('barreira desligada (sem segredo): nada muda e o arquivo nem é lido', async () => {
  const touched = [];
  const spy = new Proxy({}, { get: (_, name) => () => { touched.push(name); throw Error('não devia consultar'); } });
  const access = A.createPaidAccess({ store: spy, env: () => ({}), identify: async () => { touched.push('identify'); return {}; } });
  const sock = fakeSock();
  for (const name of ['ping', 'play', 'ban', 'alcateia']) assert.equal(await access.gate(sock, dm(P1), name), true);
  assert.deepEqual(touched, []);
  assert.deepEqual(sock.sent, []);
  const required0 = A.createPaidAccess({ store: spy, env: () => ({ LOBO_ACCESS_SECRET: SECRET, LOBO_ACCESS_REQUIRED: '0' }) });
  assert.equal(await required0.gate(sock, dm(P1), 'ping'), true, 'LOBO_ACCESS_REQUIRED=0 desliga mesmo com segredo');
});

test('barreira: quem não pagou recebe o aviso (uma vez a cada 3 min); ajuda, contato, resgate e dono passam', async () => {
  const { access, clock } = makeAccess();
  const sock = fakeSock();
  assert.equal(await access.gate(sock, dm(P1), 'ping'), false);
  const [warning] = texts(sock);
  assert.match(warning, /ACESSO NECESSÁRIO/);
  assert.match(warning, /!resgatar\* `SUA-CHAVE`/);
  assert.match(warning, /!meuacesso/);
  assert.match(warning, /!criador/);
  assert.equal(sock.sent[0].options.quoted.key.remoteJid, `${P1}@s.whatsapp.net`);
  assert.equal(await access.gate(sock, dm(P1), 'play'), false);
  assert.equal(texts(sock).length, 1, 'sem repetir o aviso logo em seguida');
  clock.t += 3 * 60_000;
  assert.equal(await access.gate(sock, dm(P1), 'play'), false);
  assert.equal(texts(sock).length, 2);
  for (const name of ['menu', 'criador', 'resgatar', 'meuacesso']) assert.equal(await access.gate(sock, dm(P1), name), true, name);
  assert.equal(await access.gate(sock, dm(P1), 'jogos', { menuShortcut: true }), true, 'atalhos de menu são ajuda');
  assert.equal(await access.gate(sock, inGroup(P1), 'boton'), true, 'ligar/desligar o bot no grupo segue as permissões de sempre');
  assert.equal(await access.gate(sock, dm(OWNER), 'ping'), true, 'o dono sempre passa');
  assert.equal(await access.gate(sock, dm('551187650001'), 'ping'), true, 'o dono também sem o nono dígito');
  assert.equal(texts(sock).length, 2);
});

test('barreira: limite de avisos por grupo, dono reconhecido pelos dados do grupo e falha de identidade', async () => {
  const { access } = makeAccess({ deep: async (sock, ctx) => ({ owner: ctx.sender === '999000111222333@lid', phone: null, conflict: false }) });
  const sock = fakeSock();
  for (let i = 0; i < 8; i++) assert.equal(await access.gate(sock, inGroup(`55119888800${10 + i}`), 'ping'), false);
  assert.equal(texts(sock).length, 6, 'no máximo 6 avisos por minuto no mesmo grupo');
  assert.equal(await access.gate(sock, inGroup('999000111222333@lid'), 'ping'), true, 'dono só com LID, confirmado pelos dados do grupo');
  const conflict = makeAccess({ identify: async () => ({ conflict: true, ids: [], primary: null, phone: null }) }).access;
  const other = fakeSock();
  assert.equal(await conflict.gate(other, dm(P1), 'ping'), false);
  assert.match(texts(other)[0], /Não consegui confirmar sua identidade/);
  const crash = A.createPaidAccess({ store: makeStore().store, env: () => ({ LOBO_ACCESS_SECRET: SECRET }), identify: async () => { throw Error('falhou'); }, resolve: async () => ({ owner: false }) });
  assert.equal(await crash.gate(fakeSock(), dm(P1), 'ping'), false, 'erro inesperado não libera quem não pagou');
  const crashOwner = A.createPaidAccess({ store: makeStore().store, env: () => ({ LOBO_ACCESS_SECRET: SECRET }), identify: async () => { throw Error('falhou'); }, resolve: async () => ({ owner: true }) });
  assert.equal(await crashOwner.gate(fakeSock(), dm(OWNER), 'ping'), true, '...mas o dono continua passando');
});

test('fluxo completo: resgatar libera na hora, acesso vencido barra de novo e renovar volta a liberar', async () => {
  const { access, clock } = makeAccess();
  const sock = fakeSock();
  assert.equal(await access.gate(sock, dm(P1), 'ping'), false);
  const key = panelKey(SECRET, { days: 7, now: clock.t });
  await access.commands.resgatar(sock, dm(P1, [key]));
  const ok = texts(sock).at(-1);
  assert.match(ok, /ACESSO LIBERADO/);
  assert.match(ok, /7 dias/);
  assert.match(ok, /28\/12\/2026/, 'vale 7 dias a partir do resgate (horário de Brasília)');
  assert.ok(!ok.includes(key.split('.')[2]), 'a resposta não repete a chave');
  assert.equal(await access.gate(sock, dm(P1), 'ping'), true, 'liberou na hora (sem esperar o cache de recusa)');
  await access.commands.resgatar(sock, dm(P1, [key]));
  assert.match(texts(sock).at(-1), /JÁ RESGATADA/);
  await access.commands.resgatar(sock, dm(P2, [key]));
  assert.match(texts(sock).at(-1), /JÁ USADA/);
  assert.equal(await access.gate(sock, dm(P2), 'ping'), false);
  clock.t += 7 * DAY;
  assert.equal(await access.gate(sock, dm(P1), 'ping'), false);
  assert.match(texts(sock).at(-1), /ACESSO VENCIDO/);
  assert.match(texts(sock).at(-1), /28\/12\/2026/);
  await access.commands.resgatar(sock, dm(P1, [panelKey(SECRET, { days: 30, now: clock.t })]));
  assert.match(texts(sock).at(-1), /ACESSO LIBERADO/);
  assert.equal(await access.gate(sock, dm(P1), 'ping'), true);
});

test('!resgatar recusa chave vencida, inválida ou incompleta e limita tentativas', async () => {
  const { access, clock } = makeAccess();
  const sock = fakeSock();
  await access.commands.resgatar(sock, dm(P1, [panelKey(SECRET, { now: clock.t - 31 * DAY })]));
  assert.match(texts(sock).at(-1), /CHAVE VENCIDA[\s\S]*prazo para resgatar/);
  assert.match(texts(sock).at(-1), /20\/12\/2026/, 'mostra até quando valia o resgate');
  await access.commands.resgatar(sock, dm(P1, [panelKey('outro-segredo-qualquer-123')]));
  assert.match(texts(sock).at(-1), /CHAVE INVÁLIDA/);
  await access.commands.resgatar(sock, dm(P1, ['LOBO1.abc']));
  assert.match(texts(sock).at(-1), /RESGATAR CHAVE/, 'sem chave reconhecível mostra como usar');
  await access.commands.resgatar(sock, dm(P1, []));
  assert.match(texts(sock).at(-1), /RESGATAR CHAVE/);
  for (let i = 0; i < 3; i++) await access.commands.resgatar(sock, dm(P1, [panelKey('outro-segredo-qualquer-123')]));
  await access.commands.resgatar(sock, dm(P1, [panelKey(SECRET)]));
  assert.match(texts(sock).at(-1), /MUITAS TENTATIVAS/, 'depois de 5 erros em 10 min espera');
  clock.t += 10 * 60_000;
  await access.commands.resgatar(sock, dm(P1, [panelKey(SECRET, { now: clock.t })]));
  assert.match(texts(sock).at(-1), /ACESSO LIBERADO/);
});

test('!resgatar no grupo: não cita a chave, menciona a pessoa e tenta apagar a mensagem', async () => {
  const { access } = makeAccess();
  const sock = fakeSock(), ctx = inGroup(P1, [panelKey(SECRET)]);
  await access.commands.resgatar(sock, ctx);
  const [answer, removal] = sock.sent;
  assert.match(answer.content.text, /ACESSO LIBERADO/);
  assert.equal(answer.options, undefined, 'sem citar: a citação mostraria a chave');
  assert.deepEqual(answer.content.mentions, [ctx.sender]);
  assert.deepEqual(removal.content, { delete: ctx.msg.key });
  // chave que continua valendo (pessoa bloqueada): também apaga e avisa para usar o privado
  const blocked = makeAccess();
  blocked.store.block(person(P2));
  const sock2 = fakeSock();
  await blocked.access.commands.resgatar(sock2, inGroup(P2, [panelKey(SECRET)]));
  assert.match(sock2.sent[0].content.text, /BLOQUEADO[\s\S]*não\* foi usada[\s\S]*privado/);
  assert.ok(sock2.sent[1].content.delete);
});

test('com LOBO_ACCESS_REQUIRED=1 e sem segredo: quem já tem acesso continua, o resgate avisa que não está configurado', async () => {
  const { access, store } = makeAccess({ env: { LOBO_ACCESS_REQUIRED: '1' } });
  store.grant(person(P1), 30);
  const sock = fakeSock();
  assert.equal(await access.gate(sock, dm(P1), 'ping'), true);
  assert.equal(await access.gate(sock, dm(P2), 'ping'), false);
  assert.equal(await access.gate(sock, dm(P2), 'resgatar'), true);
  await access.commands.resgatar(sock, dm(P2, [panelKey(SECRET)]));
  assert.match(texts(sock).at(-1), /RESGATE INDISPONÍVEL[\s\S]*não\* foi usada/);
  assert.equal(await access.gate(sock, dm(OWNER), 'ping'), true);
});

test('!meuacesso mostra plano e validade em cada situação', async () => {
  const { access, store, clock } = makeAccess();
  const sock = fakeSock(), last = () => texts(sock).at(-1);
  await access.commands.meuacesso(sock, dm(P1));
  assert.match(last(), /ainda não tem acesso[\s\S]*!resgatar/);
  store.redeem(person(P1), payloadOf(panelKey(SECRET, { days: 30 }), T0));
  await access.commands.meuacesso(sock, dm(P1));
  assert.match(last(), /Ativo\* até \*20\/01\/2027 às 12:00\* \(faltam `30` dias\)/);
  assert.match(last(), /Último plano: \*30 dias\*/);
  clock.t = T0 + 31 * DAY;
  await access.commands.meuacesso(sock, dm(P1));
  assert.match(last(), /Vencido\* em `20\/01\/2027`[\s\S]*!resgatar/);
  store.block(person(P1));
  await access.commands.meuacesso(sock, dm(P1));
  assert.match(last(), /Bloqueado/);
  assert.ok(!last().includes('!resgatar'), 'bloqueado não recebe convite para resgatar');
  store.grant(person(P2), 0);
  await access.commands.meuacesso(sock, dm(P2));
  assert.match(last(), /permanente/);
  await access.commands.meuacesso(sock, dm(OWNER));
  assert.match(last(), /Você é \*dono\*/);
  const off = makeAccess({ env: {} });
  await off.access.commands.meuacesso(sock, dm(P1));
  assert.match(last(), /desligado\* neste bot/);
});

test('!acessos (dono): só no privado; status, gerar, testar, liberar, bloquear, desbloquear, remover e lista', async () => {
  const lookups = [];
  const { access, store } = makeAccess({ lookup: async (sock, jid) => { lookups.push(jid); return jid.startsWith('5511977770000') ? { missing: true } : { jid: jid.replace('5543999990002', '554399990002') }; } });
  const sock = fakeSock(), last = () => texts(sock).at(-1);
  const owner = (args, extra = {}) => dm(OWNER, args, { senderLevel: 3, ...extra });
  // no grupo não executa nada (e apaga a mensagem se tiver chave)
  const groupCtx = inGroup(OWNER, ['testar', panelKey(SECRET)], { senderLevel: 3 });
  await access.commands.acessos(sock, groupCtx);
  assert.match(last(), /privado/);
  assert.deepEqual(sock.sent.find(m => m.content.delete)?.content, { delete: groupCtx.msg.key });
  // quem não é dono não usa (o registro já barra; o comando confere de novo)
  await access.commands.acessos(sock, dm(P1, ['lista']));
  assert.match(last(), /Somente o dono/);
  await access.commands.acessos(sock, owner([]));
  assert.match(last(), /Barreira: ✅ \*ligada\*[\s\S]*configurado/);
  assert.ok(!last().includes(SECRET), 'o status nunca mostra o segredo');
  // gerar: duas mensagens, a segunda é só a chave (fácil de copiar), e ela vale para o resgate
  const before = sock.sent.length;
  await access.commands.acessos(sock, owner(['gerar', '30']));
  const [summary, keyMessage] = sock.sent.slice(before).map(m => m.content.text);
  assert.match(summary, /CHAVE GERADA[\s\S]*30 dias/);
  assert.match(keyMessage, /^LOBO1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/);
  assert.equal(A.verifyKey(keyMessage, SECRET, { now: T0 }).payload.days, 30);
  await access.commands.acessos(sock, owner(['gerar', '15']));
  assert.match(last(), /planos: `7`, `30`, `90` ou `0`/);
  // testar: confere sem gastar
  await access.commands.acessos(sock, owner(['testar', keyMessage]));
  assert.match(last(), /LIGAÇÃO OK[\s\S]*mesmo\* do painel[\s\S]*Ainda não resgatada/);
  await access.commands.resgatar(sock, dm(P1, [keyMessage]));
  assert.match(last(), /ACESSO LIBERADO/, 'o teste não gastou a chave');
  await access.commands.acessos(sock, owner(['testar', keyMessage]));
  assert.match(last(), new RegExp(`Já resgatada por \`${P1}\``));
  await access.commands.acessos(sock, owner(['testar', panelKey('segredo-diferente-do-bot-xyz')]));
  assert.match(last(), /não confere\*: o LOBO_ACCESS_SECRET deste bot é diferente do painel/);
  // liberar / bloquear / desbloquear / remover
  await access.commands.acessos(sock, owner(['liberar', '5543999990002', '7']));
  assert.match(last(), /ACESSO LIBERADO[\s\S]*554399990002/, 'usa o número que o WhatsApp confirmou');
  assert.equal(store.find(['5543999990002']).status, 'active');
  await access.commands.acessos(sock, owner(['liberar', '5543999990002']));
  assert.match(last(), /Informe os dias/);
  await access.commands.acessos(sock, owner(['liberar', '5511977770000', '7']));
  assert.match(last(), /não está no WhatsApp/);
  await access.commands.acessos(sock, owner(['bloquear', P1]));
  assert.match(last(), /BLOQUEADO/);
  assert.equal(await access.gate(sock, dm(P1), 'ping'), false, 'bloqueado na hora, mesmo com acesso');
  await access.commands.acessos(sock, owner(['bloquear', OWNER]));
  assert.match(last(), /Donos do bot não podem ser bloqueados/);
  await access.commands.acessos(sock, owner(['lista']));
  assert.match(last(), new RegExp(`✅ \`554399990002\` • até[\\s\\S]*⛔ \`${P1}\` • bloqueado`));
  await access.commands.acessos(sock, owner(['desbloquear', P1]));
  assert.match(last(), /DESBLOQUEADO[\s\S]*Ativo/);
  assert.equal(await access.gate(sock, dm(P1), 'ping'), true);
  await access.commands.acessos(sock, owner(['remover', P1]));
  assert.match(last(), /ACESSO REMOVIDO/);
  assert.equal(await access.gate(sock, dm(P1), 'ping'), false);
  await access.commands.acessos(sock, owner(['remover', P1]));
  assert.match(last(), /Não encontrei/);
  await access.commands.acessos(sock, owner(['bloquear', 'abc']));
  assert.match(last(), /Informe o número/);
  assert.ok(lookups.length >= 2, 'liberar e bloquear conferem o número no WhatsApp');
  const noSecret = makeAccess({ env: {} });
  await noSecret.access.commands.acessos(sock, owner(['gerar', '7']));
  assert.match(last(), /não está configurado[\s\S]*\.env/);
});

// ── 4. Integração com o registro real de comandos ───────────────────────────────────────────────────────
test('registro real: comandos, menus, atalhos antigos preservados e a barreira no caminho dos comandos', async () => {
  const log = console.log; console.log = () => {};
  let reg;
  try { reg = require('../src/core/commandRegistry'); require('../src/handlers/commands').loadAllCommands(); } finally { console.log = log; }
  const get = name => reg.registry.get(name);
  assert.equal(get('resgatar').category, 'info');
  assert.equal(get('resgate').name, 'resgatar');
  assert.equal(get('meuplano').name, 'meuacesso');
  assert.equal(get('acessos').minLevel, 3);
  assert.equal(get('acessopago').name, 'acessos');
  const { categoryOf } = require('../src/menus/catalog');
  assert.equal(categoryOf(get('resgatar')), 'info');
  assert.equal(categoryOf(get('acessos')), 'dono');
  const names = [...new Set([...reg.registry.values()].map(c => c.name))];
  const resolve = input => require('../src/commands/shortcuts').resolveInput(input, [], name => reg.registry.has(name), names).command;
  assert.equal(resolve('ace'), 'aceitar', 'atalho antigo continua');
  assert.equal(resolve('meu'), 'meusdados', 'atalho antigo continua');
  assert.equal(resolve('resg'), 'resgatar');
  assert.equal(resolve('aces'), 'acessos');

  // barreira ligada de verdade dentro do registro (com armazenamento temporário)
  const { store, clock } = makeStore({ start: Date.now() });
  const env = { LOBO_ACCESS_SECRET: SECRET };
  A.useInstance({ store, ...A.createPaidAccess({ store, env: () => env, now: () => clock.t }) });
  try {
    const sock = fakeSock(), said = () => texts(sock), user = '5511966660001', ctx = (args = []) => dm(user, args, { senderLevel: undefined });
    await reg.execute('ping', sock, { ...ctx(), command: 'ping' });
    assert.match(said().at(-1), /ACESSO NECESSÁRIO/);
    const count = said().length;
    await reg.execute('resgatar', sock, { ...ctx([panelKey(SECRET, { now: clock.t })]), command: 'resgatar' });
    assert.match(said().at(-1), /ACESSO LIBERADO/);
    await reg.execute('ping', sock, { ...ctx(), command: 'ping' }, { chained: true });
    assert.ok(said().length > count + 1 && !/ACESSO NECESSÁRIO/.test(said().at(-1)), 'o comando rodou depois do resgate');
    // comando de plugin também passa pela barreira
    const plugins = require('../src/core/pluginLoader');
    let ran = 0;
    plugins.loadedPlugins.set('teste-acesso', { name: 'teste-acesso', version: '1', commands: { pluginacesso: async () => { ran += 1; } } });
    try {
      await reg.execute('pluginacesso', sock, { ...dm('5511966660002'), command: 'pluginacesso' });
      assert.equal(ran, 0, 'quem não pagou não usa comando de plugin');
      await reg.execute('pluginacesso', sock, { ...ctx(), command: 'pluginacesso' }, { chained: true });
      assert.equal(ran, 1);
    } finally { plugins.loadedPlugins.delete('teste-acesso'); }
    // o dono passa sem chave
    const before = said().length;
    await reg.execute('ping', sock, { ...dm(OWNER), command: 'ping' });
    assert.ok(said().length > before && !/ACESSO NECESSÁRIO/.test(said().at(-1)), 'dono sem chave');
    // sem segredo a barreira some
    delete env.LOBO_ACCESS_SECRET;
    const free = said().length;
    await reg.execute('ping', sock, { ...dm('5511966660003'), command: 'ping' });
    assert.ok(said().length > free && !/ACESSO NECESSÁRIO/.test(said().at(-1)));
  } finally { A.useInstance(null); }
});

after(() => { try { require('../src/utils/database').db.close(); } catch { /* banco não aberto */ } });
