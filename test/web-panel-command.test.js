'use strict';
// !painel: só dono, só no privado, link de uso único em mensagem separada, nada em grupo, subcomandos sair/sessoes/status.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createAuth } = require('../src/web/auth');
const { createAudit } = require('../src/web/audit');
const { painel } = require('../src/commands/panel');

const OWNER = '5543999999999';
const PRIVATE = `${OWNER}@s.whatsapp.net`;
const GROUP = '120363000000000001@g.us';
const BASE = 'https://painel.exemplo.com';
const readable = text => String(text).replace(/[│*_`]/g, '');
const keepUnderscore = text => String(text).replace(/[│*`]/g, ''); // nomes de variáveis (PANEL_PORT) precisam do _

function fixture({ running = true, secure = true, configured = true } = {}) {
  const db = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(db); } finally { console.log = log; }
  const auth = createAuth({ isOwner: p => p === OWNER });
  const audit = createAudit({ db });
  const panelInstance = { auth, audit, server: { running: () => running, secure: () => secure, baseUrl: () => (secure ? BASE : 'http://1.2.3.4:25565') } };
  const web = { current: () => (configured ? panelInstance : null), settings: () => ({ enabled: false, problems: ['PANEL_PORT não definido'] }) };
  const sent = [];
  const sock = { sendMessage: async (jid, content, options) => { sent.push({ jid, text: content.text, options }); return {}; } };
  const ctx = (extra = {}) => ({ jid: PRIVATE, args: [], msg: { key: { remoteJid: PRIVATE, id: 'M1' } }, PREFIX: '!', ...extra });
  const asOwner = async () => ({ owner: true, phone: `${OWNER}@s.whatsapp.net` });
  const run = (extra, deps = {}) => painel(sock, ctx(extra), { web, resolveActor: asOwner, ...deps });
  return { db, auth, audit, web, sock, sent, ctx, run, panelInstance, asOwner };
}
const linkIn = sent => sent.map(m => /https?:\/\/\S+#t=([A-Za-z0-9_-]{43})/.exec(m.text)).find(Boolean);

test('dono no privado: recebe duas mensagens — instruções e, separado, só o link; o token funciona uma única vez', async () => {
  const f = fixture();
  await f.run();
  assert.equal(f.sent.length, 2);
  const [info, link] = f.sent;
  assert.ok(!/#t=/.test(info.text), 'o token não aparece no cartão de instruções');
  assert.match(readable(info.text), /uso único/i); assert.match(readable(info.text), /5 minutos/); assert.match(readable(info.text), /não encaminhe/i);
  assert.match(link.text, new RegExp(`^${BASE.replace(/\./g, '\\.')}/#t=[A-Za-z0-9_-]{43}$`), 'a mensagem do link é só o link, sem formatação que quebre a URL');
  assert.ok(f.sent.every(m => m.jid === PRIVATE), 'tudo vai para o privado do dono');
  const token = /#t=(\S+)$/.exec(link.text)[1];
  assert.ok(f.auth.exchange(token, { userAgent: 'x' }), 'o token entregue é válido');
  assert.equal(f.auth.exchange(token, { userAgent: 'x' }), null, 'e só vale uma vez');
  assert.deepEqual(f.db.prepare("SELECT actor,action FROM security_audit").all(), [{ actor: OWNER, action: 'panel.link_issued' }]);
  assert.ok(!JSON.stringify(f.db.prepare('SELECT * FROM security_audit').all()).includes(token), 'o token não vai para a auditoria');
});

test('um novo !painel invalida o link anterior', async () => {
  const f = fixture();
  await f.run(); const first = linkIn(f.sent)[1];
  f.sent.length = 0; await f.run(); const second = linkIn(f.sent)[1];
  assert.notEqual(first, second);
  assert.equal(f.auth.exchange(first, { userAgent: 'x' }), null);
  assert.ok(f.auth.exchange(second, { userAgent: 'x' }));
});

test('em grupo: nenhum link, nenhum token emitido, nenhum detalhe — nem para o dono', async () => {
  const f = fixture();
  await f.run({ jid: GROUP, isGroup: true, msg: { key: { remoteJid: GROUP, participant: PRIVATE, id: 'G1' } } });
  assert.equal(f.sent.length, 1);
  assert.match(readable(f.sent[0].text), /somente no privado/i);
  assert.doesNotMatch(f.sent[0].text, /https?:|#t=|painel\.exemplo|PANEL_/);
  assert.equal(f.auth.stats().links, 0, 'nenhum token foi gerado');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM security_audit').get().n, 0);
  const viaFlag = fixture(); await viaFlag.run({ isGroup: true });
  assert.equal(viaFlag.auth.stats().links, 0, 'mesmo se só a flag isGroup vier marcada');
});

test('quem não é dono (ou não foi confirmado) não recebe nada', async () => {
  for (const actor of [{ owner: false, phone: '5511900000001@s.whatsapp.net' }, { owner: true, phone: null }, { owner: false, phone: null }, {}]) {
    const f = fixture();
    await f.run({}, { resolveActor: async () => actor });
    assert.equal(f.sent.length, 1);
    assert.match(readable(f.sent[0].text), /acesso restrito/i);
    assert.equal(f.auth.stats().links, 0);
    assert.doesNotMatch(f.sent[0].text, /https?:|#t=/);
  }
  const f = fixture(); await f.run({ args: ['sair'] }, { resolveActor: async () => ({ owner: false, phone: '5511900000001@s.whatsapp.net' }) });
  assert.match(readable(f.sent[0].text), /acesso restrito/i, 'subcomandos também exigem dono');
});

test('painel não configurado: explica exatamente o que definir e não gera link', async () => {
  const f = fixture({ configured: false });
  await f.run();
  assert.equal(f.sent.length, 1);
  const text = keepUnderscore(f.sent[0].text);
  assert.match(text, /PANEL_PORT/); assert.match(text, /PANEL_PUBLIC_URL/); assert.match(text, /nenhum link foi gerado/i); assert.match(text, /PAINEL-WEB\.md/);
  assert.doesNotMatch(text, /#t=/);
  const custom = fixture({ configured: false }); custom.web.settings = () => ({ problems: ['PANEL_PUBLIC_URL usa http://. O login só é aceito em https://'] });
  await custom.run(); assert.match(readable(custom.sent[0].text), /usa http/);
});

test('servidor parado: avisa e não entrega link', async () => {
  const f = fixture({ running: false });
  await f.run();
  assert.equal(f.sent.length, 1); assert.match(readable(f.sent[0].text), /não está ligado/i); assert.equal(f.auth.stats().links, 0);
});

test('!painel sair encerra sessões e links pendentes e audita; sessoes lista; status não vaza segredos', async () => {
  const f = fixture();
  const open = () => f.auth.exchange(f.auth.issueLink(OWNER).token, { userAgent: 'x' });
  const a = open(); open(); f.auth.issueLink(OWNER);
  await f.run({ args: ['sessoes'] });
  assert.match(readable(f.sent.at(-1).text), /1\. .*\n.*2\./s);
  await f.run({ args: ['status'] });
  const status = readable(f.sent.at(-1).text);
  assert.match(status, /Servidor: ligado/); assert.match(status, /Sessões abertas: 2/); assert.match(status, /HTTPS/);
  assert.doesNotMatch(status, /#t=|cookie|csrf/i);
  await f.run({ args: ['SAIR'] });
  assert.match(readable(f.sent.at(-1).text), /3 acesso\(s\) encerrado\(s\)/);
  assert.equal(f.auth.authenticate(a.cookie, { userAgent: 'x' }), null);
  assert.deepEqual(f.auth.stats(), { links: 0, sessions: 0 });
  assert.ok(f.db.prepare("SELECT 1 FROM security_audit WHERE action='panel.revoke_all'").get());
  await f.run({ args: ['sair'] });
  assert.match(readable(f.sent.at(-1).text), /Não havia sessão/);
});

test('modo de teste sem HTTPS: o aviso aparece na mensagem e no status; subcomando desconhecido é recusado sem gerar link', async () => {
  const f = fixture({ secure: false });
  await f.run();
  assert.match(readable(f.sent[0].text), /sem HTTPS/); assert.match(f.sent[1].text, /^http:\/\/1\.2\.3\.4:25565\/#t=/);
  await f.run({ args: ['status'] }); assert.match(readable(f.sent.at(-1).text), /HTTP sem criptografia/);
  const g = fixture(); await g.run({ args: ['abrir-tudo'] });
  assert.match(readable(g.sent[0].text), /ação inválida/i); assert.equal(g.auth.stats().links, 0);
});

test('respeita o prefixo configurado e responde citando a mensagem original', async () => {
  const f = fixture({ configured: false });
  await f.run({ PREFIX: '.' });
  assert.match(readable(f.sent[0].text), /\.painel/);
  assert.equal(f.sent[0].options.quoted.key.id, 'M1');
});

test('registro do comando: categoria dono, nível dono, alias panel e presença no menu', () => {
  const registry = require('../src/core/commandRegistry');
  const interval = global.setInterval; global.setInterval = (...a) => interval(...a).unref();
  const { loadAllCommands } = require('../src/handlers/commands');
  global.setInterval = interval;
  loadAllCommands();
  const entry = registry.registry.get('painel');
  assert.ok(entry, 'comando registrado');
  assert.equal(entry.minLevel, 3, 'nível dono — quem não é dono nem executa');
  assert.equal(entry.category, 'dono');
  assert.equal(registry.registry.get('panel'), entry);
  assert.ok(!entry.groupOnly, 'funciona no privado');
  const { buildCatalog, CATEGORIES } = require('../src/menus/catalog');
  const listed = buildCatalog(registry.listAll(), {}).find(c => c.name === 'painel');
  assert.ok(listed && CATEGORIES[listed.category], 'aparece no catálogo do menu');
  require('../src/utils/database').db.close();
});
