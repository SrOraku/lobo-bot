'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const isolation = require('../src/isolation/context');
const { createSecurity } = require('../src/security/groups/service');
const { createRemovalCommand, createUnbanCommand } = require('../src/commands/group-removal');
const G = '12000001@g.us', H = '12000002@g.us';
const OWNER = '5543920030769@s.whatsapp.net', ADMIN = '5511991111111@s.whatsapp.net';
const MEMBER = '5511992222222@s.whatsapp.net', BOT = '5511993333333@s.whatsapp.net', LID = '778899@lid';
function fixture(t, { lid = false, status = '200', stay = false, response, botAdmin = true, now } = {}) {
  const raw = new Database(':memory:'); runMigrations(raw); t.after(() => raw.close());
  const db = createScopedDatabase(raw);
  const database = { db,
    getUser: id => db.prepare('SELECT * FROM users WHERE jid=?').get(id),
    upsertUser: (id, name) => db.prepare('INSERT INTO users(jid,name) VALUES(?,?) ON CONFLICT(jid) DO UPDATE SET name=excluded.name').run(id, name),
    setBanned: (id, state) => db.prepare('UPDATE users SET banned=? WHERE jid=?').run(state, id),
  };
  const meta = { id: G, owner: OWNER, participants: [
    { id: OWNER, admin: 'superadmin' }, { id: ADMIN, admin: 'admin' },
    { id: lid ? LID : MEMBER, phoneNumber: MEMBER, admin: null },
    { id: BOT, admin: botAdmin ? 'admin' : null },
  ] };
  const calls = [], sent = [], logs = [];
  const sock = { user: { id: BOT },
    groupMetadata: async group => ({ ...structuredClone(meta), id: group }),
    signalRepository: { lidMapping: { getPNForLID: async id => id === LID ? MEMBER : null } },
    groupParticipantsUpdate: async (group, ids, action) => {
      calls.push({ group, ids, action });
      if (status === '200' && !stay && !response) meta.participants = meta.participants.filter(p => !ids.includes(p.id));
      return response ? response(ids) : ids.map(jid => ({ jid, status }));
    },
    sendMessage: async (group, content) => { sent.push({ group, ...content }); return { key: { id: 'reply' } }; },
  };
  const service = createSecurity({ db, owners: () => [OWNER.split('@')[0]], botAdmin: () => false, wait: async () => {}, now });
  const ctx = (sender = ADMIN, target = MEMBER, group = G) => ({ jid: group, isGroup: true, sender, command: 'ban', args: [], msg: {
    key: { remoteJid: group, participant: sender, id: 'command' },
    message: { extendedTextMessage: { text: '!ban @alvo', contextInfo: { mentionedJid: target ? [target] : [] } } },
  } });
  const deps = { service, database, prefix: '!', log: { error: data => logs.push(data) } };
  return { raw, db, database, service, meta, sock, ctx, calls, sent, logs, deps,
    ban: createRemovalCommand('ban', deps), kick: createRemovalCommand('kick', deps), unban: createUnbanCommand(deps),
    user: (id, group = G) => isolation.run(group, () => database.getUser(id)),
  };
}
test('ban removes the real participant then persists a previously unseen user and confirms success', async t => {
  const f = fixture(t); assert.equal(f.user(MEMBER), undefined);
  await f.ban(f.sock, f.ctx());
  assert.deepEqual(f.calls, [{ group: G, ids: [MEMBER], action: 'remove' }]);
  assert.equal(f.meta.participants.some(p => p.id === MEMBER), false);
  assert.equal(f.user(MEMBER).banned, 1);
  assert.match(f.sent.at(-1).text, /BANIMENTO CONCLUÍDO/);
  assert.equal(f.service.store.audits(G)[0].action, 'BOT_BAN');
});
test('ban resolves phone mention to the actual LID and persists both verified aliases', async t => {
  const f = fixture(t, { lid: true }); await f.ban(f.sock, f.ctx());
  assert.deepEqual(f.calls[0].ids, [LID]);
  assert.equal(f.user(MEMBER).banned, 1); assert.equal(f.user(LID).banned, 1);
  await f.unban(f.sock, f.ctx(ADMIN, LID));
  assert.equal(f.user(MEMBER).banned, 0); assert.equal(f.user(LID).banned, 0);
  assert.equal(f.calls.length, 1); assert.match(f.sent.at(-1).text, /não readiciona/);
});
for (const [name, response] of [
  ['403', ids => ids.map(jid => ({ jid, status: '403' }))],
  ['404', ids => ids.map(jid => ({ jid, status: '404' }))],
  ['empty', () => []], ['undefined', () => undefined],
  ['missing status', ids => ids.map(jid => ({ jid }))],
  ['wrong target', () => [{ jid: OWNER, status: '200' }]],
]) test(`ban does not persist or claim success for ${name} response`, async t => {
  const f = fixture(t, { response }); await f.ban(f.sock, f.ctx());
  assert.equal(f.user(MEMBER)?.banned || 0, 0);
  assert.doesNotMatch(f.sent.at(-1).text.replace(/[`*_]/g, '').replace(/\s+/g, ' '), /BANIMENTO CONCLUÍDO/);
  assert.match(f.sent.at(-1).text.replace(/[`*_]/g, '').replace(/\s+/g, ' '), /NÃO CONFIRMADA/);
  assert.ok(f.service.store.audits(G).every(row => row.result !== 'COMMAND_APPLIED' && row.action !== 'BOT_BAN'));
});
test('server acknowledgement without actual membership removal never produces a false success', async t => {
  const f = fixture(t, { stay: true }); await f.ban(f.sock, f.ctx());
  assert.equal(f.user(MEMBER)?.banned || 0, 0);
  assert.match(f.sent.at(-1).text, /saída do participante ainda não foi confirmada/);
});
test('invalid metadata after acknowledgement cannot prove a removal', async t => {
  const f = fixture(t); const original = f.sock.groupMetadata;
  f.sock.groupMetadata = async group => f.calls.length ? { id: group, participants: [] } : original(group);
  await f.ban(f.sock, f.ctx()); assert.equal(f.user(MEMBER), undefined);
  assert.doesNotMatch(f.sent.at(-1).text.replace(/[`*_]/g, '').replace(/\s+/g, ' '), /BANIMENTO CONCLUÍDO/);
});
for (const [name, sender, target, options] of [
  ['non-admin sender', MEMBER, ADMIN, {}], ['global owner', ADMIN, OWNER, {}],
  ['bot itself', OWNER, BOT, {}], ['bot without admin', ADMIN, MEMBER, { botAdmin: false }],
  ['absent target', ADMIN, '5511888888888@s.whatsapp.net', {}],
]) test(`ban refuses ${name} before contacting participant API`, async t => {
  const f = fixture(t, options); await f.ban(f.sock, f.ctx(sender, target));
  assert.equal(f.calls.length, 0); assert.doesNotMatch(f.sent.at(-1).text.replace(/[`*_]/g, '').replace(/\s+/g, ' '), /BANIMENTO CONCLUÍDO/);
});
test('ban accepts reply targeting through a wrapped message', async t => {
  const f = fixture(t), ctx = f.ctx();
  ctx.msg.message = { ephemeralMessage: { message: { extendedTextMessage: { text: '!ban', contextInfo: { participant: MEMBER, quotedMessage: { conversation: 'alvo' } } } } } };
  await f.ban(f.sock, ctx); assert.deepEqual(f.calls[0].ids, [MEMBER]);
});
test('kick shares verified removal but never blocks commands', async t => {
  const f = fixture(t); await f.kick(f.sock, f.ctx());
  assert.equal(f.user(MEMBER), undefined); assert.match(f.sent.at(-1).text, /REMOÇÃO CONCLUÍDA/);
});
test('ban preserves profile and wallet and stays isolated from other groups', async t => {
  const f = fixture(t);
  for (const group of [G, H]) isolation.run(group, () => {
    f.database.upsertUser(MEMBER, 'Nome existente');
    f.db.prepare('UPDATE users SET gold=123,xp=456 WHERE jid=?').run(MEMBER);
  });
  await f.ban(f.sock, f.ctx());
  assert.equal(f.user(MEMBER).name, 'Nome existente'); assert.equal(f.user(MEMBER).gold, 123); assert.equal(f.user(MEMBER).xp, 456);
  assert.equal(f.user(MEMBER).banned, 1); assert.equal(f.user(MEMBER, H).banned, 0);
});
test('DB failure after removal reports partial result and rolls back internal ban', async t => {
  const f = fixture(t, { lid: true }); isolation.run(G, () => {
    f.database.upsertUser(MEMBER, 'Nome');
    f.db.exec("CREATE TRIGGER fail_saved_ban BEFORE UPDATE OF banned ON users BEGIN SELECT RAISE(ABORT,'fixture'); END");
  });
  await f.ban(f.sock, f.ctx());
  assert.equal(f.meta.participants.some(p => p.id === LID), false);
  assert.equal(f.user(MEMBER).banned, 0); assert.equal(f.user(LID), undefined);
  assert.match(f.sent.at(-1).text.replace(/[│*_`]/g, ' ').replace(/\s+/g, ' '), /REMOÇÃO CONCLUÍDA COM RESSALVA/); assert.match(f.sent.at(-1).text, /não pôde ser salvo/);
});
test('failed confirmation message cannot undo an acknowledged removal or persisted ban', async t => {
  const f = fixture(t); f.sock.sendMessage = async () => { throw Error('transport failed'); };
  await assert.rejects(f.ban(f.sock, f.ctx()), /transport failed/);
  assert.equal(f.user(MEMBER).banned, 1); assert.equal(f.calls.length, 1);
});

// ── Lista negra (!ln) ─────────────────────────────────────────────────────────────────────────────
const blacklist = require('../src/security/blacklist');
const OUTSIDER = '5511988887777@s.whatsapp.net';
let clock = 1_900_000_000_000;
function listFixture(t, options = {}) {
  clock += 86_400_000; const now = () => clock; // relógio próprio por teste: o intervalo dos avisos não vaza entre testes
  const f = fixture(t, { ...options, now });
  f.lookups = []; f.sock.onWhatsApp = async (...numbers) => { f.lookups.push(numbers); return numbers.filter(n => [OUTSIDER, OWNER, ADMIN, MEMBER, BOT].some(id => id.startsWith(n + '@'))).map(n => ({ jid: n + '@s.whatsapp.net', exists: true })); };
  f.ln = blacklist.createBlacklistCommand({ ...f.deps, now });
  f.book = blacklist.createBlacklist(f.db, { now });
  f.enforce = (update, extra = {}) => blacklist.enforce(f.sock, update, { service: f.service, database: f.database, now, ...extra });
  // Cada comando chega 11 s depois do anterior: a LOBO SECURITY limita 3 comandos de administração a cada 10 s.
  f.run = (args, { sender = ADMIN, target = null, group = G } = {}) => (clock += 11_000, f.ln(f.sock, { ...f.ctx(sender, target, group), command: 'ln', args }));
  f.text = () => f.sent.at(-1).text.replace(/[│*_`]/g, ' ').replace(/\s+/g, ' ');
  f.rejoin = (id = MEMBER) => f.meta.participants.push({ id, phoneNumber: id, admin: null });
  return f;
}

test('ln @membro bane, remove do grupo, guarda na lista e audita', async t => {
  const f = listFixture(t);
  await f.run(['@membro'], { target: MEMBER });
  assert.deepEqual(f.calls, [{ group: G, ids: [MEMBER], action: 'remove' }]);
  assert.equal(f.meta.participants.some(p => p.id === MEMBER), false);
  assert.equal(f.user(MEMBER).banned, 1);
  assert.equal(f.book.find(G, [MEMBER]).user, MEMBER);
  assert.match(f.text(), /LISTA NEGRA/); assert.match(f.text(), /Removido do grupo agora/);
  assert.deepEqual(f.sent.at(-1).mentions, [MEMBER]);
  assert.ok(f.service.store.audits(G).some(a => a.action === 'BLACKLIST_ADD'));
  await f.run(['@membro'], { target: MEMBER });
  assert.match(f.text(), /JÁ ESTAVA NA LISTA NEGRA/); assert.equal(f.book.count(G), 1);
});

test('ln responde a uma mensagem da pessoa (sem menção)', async t => {
  const f = listFixture(t), ctx = { ...f.ctx(ADMIN, null), command: 'ln', args: [] };
  ctx.msg.message.extendedTextMessage.contextInfo = { participant: MEMBER, quotedMessage: { conversation: 'oi' } };
  await f.ln(f.sock, ctx);
  assert.equal(f.book.count(G), 1); assert.equal(f.user(MEMBER).banned, 1); assert.equal(f.calls.length, 1);
});

test('ln com número de quem não está no grupo confere no WhatsApp, guarda e não tenta remover', async t => {
  const f = listFixture(t);
  await f.run(['11', '98888-7777']);
  assert.deepEqual(f.lookups[0], ['5511988887777', '551188887777']);
  assert.equal(f.calls.length, 0);
  const entry = f.book.find(G, [OUTSIDER]);
  assert.equal(entry.user, OUTSIDER); assert.ok(entry.aliases.includes('551188887777@s.whatsapp.net'));
  assert.equal(f.user(OUTSIDER).banned, 1);
  assert.match(f.text(), /Não está no grupo agora/);
  // Número de quem está no grupo: remove na hora, como pela menção.
  await f.run(['11992222222']);
  assert.deepEqual(f.calls, [{ group: G, ids: [MEMBER], action: 'remove' }]); assert.equal(f.user(MEMBER).banned, 1);
  // Quem não existe no WhatsApp é recusado sem gravar nada.
  await f.run(['11', '97777-0000']);
  assert.match(f.text(), /Não encontrei o número \+5511977770000 no WhatsApp/); assert.equal(f.book.count(G), 2);
});

test('ln com número que o WhatsApp não confirmou guarda as duas formas e avisa', async t => {
  const f = listFixture(t); f.sock.onWhatsApp = async () => { throw Error('offline'); };
  await f.run(['+55 21 96666-5555']);
  const entry = f.book.find(G, ['552166665555@s.whatsapp.net']);
  assert.equal(entry.user, '5521966665555@s.whatsapp.net');
  assert.match(f.text(), /Não consegui confirmar o número no WhatsApp agora/);
});

test('ln recusa pessoas protegidas e quem não é administrador', async t => {
  const f = listFixture(t);
  await f.run(['@dono'], { target: OWNER });
  assert.equal(f.book.count(G), 0); assert.equal(f.calls.length, 0);
  await f.run([OWNER.split('@')[0]]);
  assert.match(f.text(), /protegida/); assert.equal(f.book.count(G), 0);
  await f.run([BOT.split('@')[0]]);
  assert.match(f.text(), /protegida/); assert.equal(f.book.count(G), 0);
  await f.run(['@admin'], { sender: MEMBER, target: ADMIN });
  assert.equal(f.book.count(G), 0); assert.equal(f.calls.length, 0);
  assert.equal(f.user(ADMIN)?.banned ?? 0, 0);
});

test('ln lista mostra números parcialmente ocultos e ln remover libera os comandos', async t => {
  const f = listFixture(t);
  await f.run(['@membro'], { target: MEMBER });
  await f.run(['lista']);
  assert.match(f.sent.at(-1).text.replace(/`/g, ''), /1\. 5511•••••2222/); assert.doesNotMatch(f.sent.at(-1).text, /5511992222222/);
  await f.run(['remover', '1']);
  assert.match(f.text(), /SAIU DA LISTA NEGRA/);
  assert.equal(f.book.count(G), 0); assert.equal(f.user(MEMBER).banned, 0);
  assert.equal(f.user('551192222222@s.whatsapp.net'), undefined, 'não cria perfis vazios para a variação do número');
  assert.ok(f.service.store.audits(G).some(a => a.action === 'BLACKLIST_REMOVE'));
  await f.run(['remover', '1']);
  assert.match(f.text(), /Não encontrei essa pessoa na lista negra/);
});

test('quem está na lista negra é removido ao voltar, sem repetir o aviso em seguida', async t => {
  const f = listFixture(t);
  await f.run(['@membro'], { target: MEMBER });
  f.rejoin(); const before = f.sent.length;
  const blocked = await f.enforce({ id: G, action: 'add', participants: [MEMBER] });
  assert.ok(blocked.has(MEMBER));
  assert.deepEqual(f.calls.at(-1), { group: G, ids: [MEMBER], action: 'remove' });
  assert.equal(f.meta.participants.some(p => p.id === MEMBER), false);
  assert.match(f.sent.at(-1).text, /removido automaticamente/); assert.equal(f.sent.length, before + 1);
  assert.equal(f.service.store.audits(G).find(a => a.action === 'BLACKLIST_ENFORCE').result, 'REMOVED');
  f.rejoin(); await f.enforce({ id: G, action: 'add', participants: [MEMBER] });
  assert.equal(f.sent.length, before + 1, 'o aviso tem intervalo de 10 minutos');
  // Quem não está na lista entra normalmente.
  const other = await f.enforce({ id: G, action: 'add', participants: [OUTSIDER] });
  assert.equal(other.size, 0);
});

test('a lista negra reconhece quem volta com LID e aprende o identificador novo', async t => {
  const f = listFixture(t, { lid: true });
  await f.run(['@membro'], { target: MEMBER });
  assert.deepEqual(f.calls[0].ids, [LID]);
  f.meta.participants.push({ id: LID, phoneNumber: MEMBER, admin: null });
  const blocked = await f.enforce({ id: G, action: 'add', participants: [{ id: LID, phoneNumber: MEMBER }] });
  assert.ok(blocked.has(LID)); assert.deepEqual(f.calls.at(-1).ids, [LID]);
  assert.ok(f.book.find(G, [LID]).aliases.includes(LID));
});

test('sem bot administrador ou com o bot desligado, a lista negra não remove ninguém', async t => {
  const f = listFixture(t);
  f.book.add(G, MEMBER, [], ADMIN);
  f.meta.participants.find(p => p.id === BOT).admin = null;
  const blocked = await f.enforce({ id: G, action: 'add', participants: [MEMBER] });
  assert.ok(blocked.has(MEMBER)); assert.equal(f.calls.length, 0);
  assert.match(f.sent.at(-1).text, /bot não é administrador/);
  f.meta.participants.find(p => p.id === BOT).admin = 'admin';
  f.service.repository.update(G, 'teste', policy => ({ ...policy, bot: false }));
  assert.equal((await f.enforce({ id: G, action: 'add', participants: [MEMBER] })).size, 0);
  assert.equal(f.calls.length, 0);
});

test('a lista negra é de cada grupo e tem limite', async t => {
  const f = listFixture(t);
  await f.run(['@membro'], { target: MEMBER });
  assert.equal(f.book.count(H), 0);
  assert.equal((await f.enforce({ id: H, action: 'add', participants: [MEMBER] })).size, 0);
  assert.equal(f.user(MEMBER, H)?.banned ?? 0, 0);
  await f.run(['lista'], { group: H });
  assert.match(f.text(), /está vazia/);
  assert.equal(blacklist.isListed(f.database, G, [MEMBER]), true);
  assert.equal(blacklist.isListed(f.database, H, [MEMBER]), false);
  for (let i = 1; i < blacklist.LIMIT; i++) f.book.add(H, `55119${String(i).padStart(8, '0')}@s.whatsapp.net`);
  f.book.add(H, MEMBER);
  assert.throws(() => f.book.add(H, OUTSIDER), error => error.code === 'BLACKLIST_FULL');
});

test('ln avisa para esperar quando o limite de comandos de administração é atingido', async t => {
  const f = listFixture(t);
  for (let i = 0; i < 4; i++) await f.ln(f.sock, { ...f.ctx(ADMIN, null), command: 'ln', args: ['lista'] });
  assert.match(f.text(), /Aguarde alguns segundos/); assert.equal(f.logs.length, 0);
});

test('números digitados viram o JID certo', () => {
  assert.equal(blacklist.phoneFrom('11 99222-2222'), '5511992222222@s.whatsapp.net');
  assert.equal(blacklist.phoneFrom('+1 415 555 0100'), '14155550100@s.whatsapp.net');
  assert.equal(blacklist.phoneFrom('123'), null);
  assert.deepEqual(blacklist.variants('5511992222222@s.whatsapp.net'), ['5511992222222@s.whatsapp.net', '551192222222@s.whatsapp.net']);
  assert.equal(blacklist.mask('5511992222222@s.whatsapp.net'), '5511•••••2222');
});
