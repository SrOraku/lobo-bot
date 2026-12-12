'use strict';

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
