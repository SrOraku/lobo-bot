'use strict';
// Painel web (Fase 5): alcateias, clãs e territórios. Leitura do estado real do jogo pelo plugin e administração de jogador
// (ban, unban, zerar esperas) pelo mesmo GameService.admin do !admin, sempre com revisão e confirmação.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { createPolicyStore } = require('../src/activations/store');
const { createAuth } = require('../src/web/auth');
const { createAudit } = require('../src/web/audit');
const { createStatus } = require('../src/web/status');
const { createPanelServer } = require('../src/web/server');
const { createGroups } = require('../src/web/groups');
const { createActions } = require('../src/web/actions');
const { createAlcateias } = require('../src/web/alcateias');
const { createPlugin } = require('../plugins/alcateia-rp');
const { balance } = require('../src/services/universal-currency');
const { createSettings } = require('../src/security/settings');

const PANEL_OWNER = '5543996375955';          // o dono do painel é o mesmo dono do jogo (desenvolvedor)
const OWNER = PANEL_OWNER + '@s.whatsapp.net';
const MEMBER = '5511777777777@s.whatsapp.net';
const BOT = '5511999999999@s.whatsapp.net';
const DEV = '5543920030769@s.whatsapp.net';      // número protegido do criador (src/config/creator.js)
const G1 = '120363000000000000@g.us';
const G2 = '120363000000000001@g.us';
const G3 = '120363000000000002@g.us';       // grupo conhecido do painel em que ninguém jogou
const UA = 'teste/1.0';
const MINUTE = 60_000;
const NOW = Date.parse('2027-01-15T08:00:00Z');
let loaded;

const modules = () => loaded ||= Promise.all([
  'store.js', 'game/service.js', 'game/commands.js', 'identity.js', 'messages.js', 'game/backup.js', 'game/validation.js',
  'game/rate-limit.js', 'game/players.js', 'game/war.js', 'game/war-messages.js', 'game/clans.js',
].map(file => import(pathToFileURL(path.join(__dirname, '../addons/alcateia/src', file)).href))).then(values => Object.assign({}, ...values));

function request(port, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ agent: false, host: '127.0.0.1', port, method, path: url, headers: { host: `127.0.0.1:${port}`, 'user-agent': UA, ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }); });
    });
    req.on('error', reject); if (body !== undefined) req.write(body); req.end();
  });
}

// Plugin real (jogo em arquivo, sem SQLite) conduzido por comandos de WhatsApp.
async function gameFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-panel-alcateia-'));
  const mods = await modules();
  const clock = { now: NOW }; let sequence = 0;
  const config = { get: key => ({ BOT_OWNER: PANEL_OWNER, PREFIX: '!', BOT_NAME: '🐺 Lobo' }[key]) };
  const registry = new Map();
  const upstream = { registry, register: def => registry.set(def.name, def), config,
    db: { getUser: () => undefined, getGroup: () => ({}), isBotAdmin: () => false }, logger: { warn() {}, error() {} } };
  const sent = [];
  const sock = { user: { id: BOT }, signalRepository: { lidMapping: { async getPNForLID() { return null; } } },
    async groupMetadata(id) { return { id, subject: 'Matilha', owner: OWNER, participants: [{ id: BOT, admin: 'admin' }, { id: OWNER, admin: 'admin' }, { id: MEMBER, admin: null }] }; },
    async sendMessage(chatId, content, options) { sent.push({ chatId, content, options }); return { key: { id: `reply-${sent.length}` } }; } };
  const plugin = createPlugin({ root, now: () => clock.now, random: () => 0.5, warInterval: 0, warAllowed: () => true, loadModules: async () => mods, loadUpstream: () => upstream });
  t.after(async () => { await plugin.onUnload(); await plugin.drain(); fs.rmSync(root, { recursive: true, force: true }); });
  async function say(sender, text, { chat = G1, wait = 2000 } = {}) {
    clock.now += wait;
    const [command, ...args] = text.split(/\s+/);
    const before = sent.length;
    await plugin.commands[command](sock, { jid: chat, sender, pushName: sender === OWNER ? 'Dono' : 'Luna', isGroup: true, PREFIX: '!', command, args, body: '!' + text,
      msg: { key: { remoteJid: chat, participant: sender, id: `msg-${++sequence}`, fromMe: false }, pushName: sender === OWNER ? 'Dono' : 'Luna', message: { conversation: '!' + text } } });
    return sent.slice(before).map(entry => entry.content.text).join('\n');
  }
  const database = () => JSON.parse(fs.readFileSync(path.join(root, 'storage/alcateia/database.json'), 'utf8'));
  return { plugin, say, database, clock, player: (jid, chat = G1) => database().games[chat].players[jid] };
}

// Luna e o dono entram no jogo, Luna funda a alcateia "Lua" e conquista o Vale da Lua; o dono entra na alcateia.
async function play(f) {
  await f.say(MEMBER, 'alcateia perfil');
  await f.say(OWNER, 'admin addmoedas 5511777777777 1000');
  assert.match(await f.say(MEMBER, 'clan criar Lua'), /Lua/);
  await f.say(OWNER, 'alcateia perfil');
  await f.say(OWNER, 'clan entrar Lua');
  for (let attack = 0; attack < 4; attack++) await f.say(MEMBER, 'guerra atacar 1', { wait: 21 * MINUTE });
  assert.equal(f.database().games[G1].war.territories.vale.owner, 'lua');
}

async function setup(t, { gameState = true } = {}) {
  const f = await gameFixture(t);
  if (gameState) await play(f);
  const raw = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  const db = createScopedDatabase(raw);
  for (const [jid, name] of [[G1, 'Matilha Alfa'], [G2, 'Matilha Beta'], [G3, 'Matilha Vazia']]) raw.prepare('INSERT INTO groups(jid,name) VALUES (?,?)').run(jid, name);
  const owners = new Set([PANEL_OWNER]);
  const clock = { t: Date.now() }; const now = () => clock.t;
  const auth = createAuth({ isOwner: p => owners.has(p), now, insecure: true });
  const audit = createAudit({ db: raw, now });
  const groups = createGroups({ db, store: createPolicyStore(raw), now, getBotAdmin: async () => true });
  const alcateias = createAlcateias({ db, checkGroup: groups.checkGroup, source: { read: f.plugin.panelRead, admin: f.plugin.panelAdmin } });
  const actions = createActions({ domains: alcateias.domains, now });
  const server = createPanelServer({ auth, audit, status: createStatus({ db, now }), groups, alcateias, actions, allowHttp: true, now });
  const { port } = await server.start({ port: 0, host: '127.0.0.1' });
  t.after(() => { server.stop(); raw.close(); });
  const app = { ...f, f, raw, auth, owners, port, alcateias, actions, clock };
  app.get = (url, cookie) => request(port, { url, headers: cookie ? { cookie } : {} });
  app.post = (url, payload, s) => request(port, { method: 'POST', url, body: JSON.stringify(payload ?? {}), headers: { 'content-type': 'application/json', origin: `http://127.0.0.1:${port}`, ...(s ? { cookie: s.cookie, 'x-csrf-token': s.csrf } : {}) } });
  app.login = async () => {
    const link = auth.issueLink(PANEL_OWNER);
    const res = await app.post('/api/auth/exchange', { token: link.token });
    const cookie = res.headers['set-cookie'][0].split(';')[0];
    return { cookie, csrf: (await app.get('/api/session', cookie)).json().csrf };
  };
  app.overview = async (jid, s) => (await app.get('/api/groups/alcateia?jid=' + encodeURIComponent(jid), s.cookie)).json();
  app.idOf = (jid, player) => alcateias.opaquePlayer(jid, player);
  return app;
}
const body = (app, action, player = MEMBER, extra = {}) => ({ domain: 'alcateias', jid: G1, action, player: app.idOf(G1, player), ...extra });

test('leitura: clãs, jogadores, territórios e placar vêm do estado real do jogo, sem números completos', async t => {
  const app = await setup(t); const s = await app.login();
  const v = await app.overview(G1, s);
  assert.equal(v.hasGame, true);
  assert.deepEqual(v.stats, { players: 2, banned: 0, clans: 1, battles: 0, families: 0 });
  assert.equal(v.clans.length, 1);
  const lua = v.clans[0];
  assert.deepEqual([lua.rank, lua.name, lua.members, lua.leader.name], [1, 'Lua', 2, 'Luna']);
  assert.ok(lua.leader.who.includes('•') && lua.roster.some(m => m.leader && m.name === 'Luna'), 'o líder aparece mascarado na lista de membros');
  assert.deepEqual(v.ranking.map(p => p.position), [1, 2]);
  assert.ok(v.ranking.every(p => /^[a-f0-9]{16}$/.test(p.id) && p.who.includes('•') && p.hp >= 0 && p.wolves > 0), 'id opaco, número mascarado');
  assert.equal(v.ranking.find(p => p.name === 'Luna').clan, 'Lua');
  const war = v.war;
  assert.equal(war.opened, true); assert.equal(war.territories.length, 7);
  const vale = war.territories.find(x => x.id === 'vale');
  assert.deepEqual([vale.name, vale.owner, vale.defense], ['Vale da Lua', { name: 'Lua', ai: false }, 35], 'território conquistado');
  assert.deepEqual(war.territories.filter(x => x.owner?.ai).map(x => x.id).sort(), ['caverna', 'floresta', 'ruinas'], 'o Clã Sanguis Noctis começa com três territórios');
  assert.ok(war.end > war.start && war.ranking.some(e => e.name === 'Lua' && e.points > 0) && war.ranking.some(e => e.ai));
  assert.ok(Array.isArray(v.battles) && v.banned.length === 0);
  const raw = JSON.stringify(v);
  assert.ok(!raw.includes('5511777777777') && !raw.includes(PANEL_OWNER) && !raw.includes('@s.whatsapp.net'), 'nenhum número completo na resposta');
});

test('grupo conhecido em que ninguém jogou: sem jogo, sem erro', async t => {
  const app = await setup(t); const s = await app.login();
  const v = await app.overview(G3, s);
  assert.deepEqual(v, { jid: G3, hasGame: false });
});

test('visão geral: um resumo por grupo conhecido e totais', async t => {
  const app = await setup(t); const s = await app.login();
  await app.say(MEMBER, 'alcateia perfil', { chat: G2 });
  const r = (await app.get('/api/alcateias', s.cookie)).json();
  assert.deepEqual(r.totals, { groups: 3, withGame: 2, players: 3, clans: 1 });
  assert.deepEqual(r.groups.map(g => [g.name, g.hasGame, g.players, g.clans, g.banned, g.warOpened]),
    [['Matilha Alfa', true, 2, 1, 0, true], ['Matilha Beta', true, 1, 0, 0, false], ['Matilha Vazia', false, 0, 0, 0, false]]);
  assert.ok(!JSON.stringify(r).includes('5511777777777'));
});

test('acesso: sem sessão 401, grupo desconhecido ou malformado recusado, dono removido perde o acesso na hora', async t => {
  const app = await setup(t); const s = await app.login();
  assert.equal((await app.get('/api/alcateias')).status, 401);
  assert.equal((await app.get('/api/groups/alcateia?jid=' + encodeURIComponent(G1))).status, 401);
  for (const bad of ['120363999999999999@g.us', 'x', '', "1@g.us' OR 1=1 --"]) assert.ok([400, 404].includes((await app.get('/api/groups/alcateia?jid=' + encodeURIComponent(bad), s.cookie)).status), bad);
  assert.equal((await app.post('/api/groups/alcateia?jid=' + encodeURIComponent(G1), {}, s)).status >= 400, true, 'só leitura por GET');
  app.owners.delete(PANEL_OWNER);
  assert.equal((await app.get('/api/groups/alcateia?jid=' + encodeURIComponent(G1), s.cookie)).status, 401);
});

test('ban e desbanir: revisão, confirmação de uso único e efeito igual ao do WhatsApp', async t => {
  const app = await setup(t); const s = await app.login();
  assert.equal(app.player(MEMBER).banned, false);
  const preview = await app.post('/api/actions/preview', body(app, 'ban'), s);
  assert.equal(preview.status, 200, preview.text);
  const p = preview.json();
  assert.equal(p.needsCode, false); assert.equal(p.summary.title, 'Banir jogador do jogo');
  assert.ok(p.summary.lines[0].includes('Luna') && !p.summary.lines.join(' ').includes('5511777777777'), 'resumo com o nome e o número mascarado');
  assert.equal(app.player(MEMBER).banned, false, 'a simulação não grava nada');
  const apply = await app.post('/api/actions/apply', { token: p.token }, s);
  assert.equal(apply.status, 200, apply.text);
  assert.equal(app.player(MEMBER).banned, true);
  assert.match(await app.say(MEMBER, 'alcateia perfil'), /banido/i, 'no WhatsApp o jogador banido pelo painel já é recusado');
  assert.equal((await app.post('/api/actions/apply', { token: p.token }, s)).status, 410, 'a confirmação vale uma vez só');
  const view = await app.overview(G1, s);
  assert.deepEqual(view.banned.map(b => b.name), ['Luna']); assert.ok(!view.ranking.some(r => r.name === 'Luna'), 'fora do ranking enquanto banido'); assert.equal(view.stats.banned, 1);
  assert.equal((await app.post('/api/actions/preview', body(app, 'ban'), s)).status, 422, 'já banido');
  const unban = await app.post('/api/actions/preview', body(app, 'unban'), s);
  assert.equal(unban.status, 200, unban.text);
  assert.equal((await app.post('/api/actions/apply', { token: unban.json().token }, s)).status, 200);
  assert.equal(app.player(MEMBER).banned, false);
  assert.doesNotMatch(await app.say(MEMBER, 'alcateia perfil'), /banido do jogo/i);
  assert.equal((await app.post('/api/actions/preview', body(app, 'unban'), s)).status, 422, 'não está banido');
  const rows = app.raw.prepare("SELECT action,details FROM security_audit WHERE action LIKE 'panel.action%' ORDER BY id").all();
  // ban ok, confirmação reaproveitada (recusada), ban repetido (recusado), unban ok, unban repetido (recusado)
  assert.deepEqual(rows.map(r => r.action), ['panel.action', 'panel.action_refused', 'panel.action_refused', 'panel.action', 'panel.action_refused']);
  const done = rows.filter(r => r.action === 'panel.action');
  assert.ok(done[0].details.includes('player.ban') && done[1].details.includes('player.unban') && done.every(r => r.details.includes('alcateias')), 'auditoria com a área e a ação');
  assert.ok(rows.every(r => !r.details.includes('5511777777777') && !r.details.includes('@s.whatsapp.net')), 'sem número completo na auditoria');
});

test('a revisão perde a validade se o estado mudou depois dela (por exemplo, banido pelo WhatsApp)', async t => {
  const app = await setup(t); const s = await app.login();
  const preview = await app.post('/api/actions/preview', body(app, 'ban'), s);
  assert.equal(preview.status, 200);
  assert.match(await app.say(OWNER, 'admin ban 5511777777777'), /banido|ban/i);
  assert.equal(app.player(MEMBER).banned, true);
  const apply = await app.post('/api/actions/apply', { token: preview.json().token }, s);
  assert.equal(apply.status, 409); assert.equal(apply.json().error, 'configuracao_mudou');
});

test('zerar esperas: limpa só os tempos e não mexe em moedas, lobos nem HP', async t => {
  const app = await setup(t); const s = await app.login();
  await app.say(MEMBER, 'treino');
  const before = app.player(MEMBER);
  assert.notEqual(before.lastTraining, null, 'o treino registrou o tempo de espera');
  const preview = await app.post('/api/actions/preview', body(app, 'resetcooldown'), s);
  assert.equal(preview.status, 200, preview.text);
  assert.equal((await app.post('/api/actions/apply', { token: preview.json().token }, s)).status, 200);
  const after = app.player(MEMBER);
  assert.equal(after.lastTraining, null); assert.equal(after.lastBattle, null);
  for (const key of ['coins', 'wolves', 'hp', 'attack', 'defense', 'clan', 'wins', 'losses']) assert.deepEqual(after[key], before[key], key);
});

test('validação: ações, jogador e grupo desconhecidos são recusados; o desenvolvedor não pode ser banido', async t => {
  const app = await setup(t); const s = await app.login();
  for (const bad of [{ action: 'addmoedas' }, { action: 'removemoedas' }, { action: 'sethp' }, { action: 'addlobos' }, { action: '__proto__' }, { action: ['ban'] }, { action: 5 }, { action: undefined }]) {
    const r = await app.post('/api/actions/preview', { ...body(app, 'ban'), ...bad }, s);
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  for (const player of ['x', '', 'ffffffffffffffff', null, 5, ['a'], { $ne: 1 }]) {
    const r = await app.post('/api/actions/preview', { ...body(app, 'ban'), player }, s);
    assert.ok([400, 404].includes(r.status), JSON.stringify(player));
  }
  assert.equal((await app.post('/api/actions/preview', { ...body(app, 'ban'), jid: '120363999999999999@g.us' }, s)).status >= 400, true);
  assert.equal((await app.post('/api/actions/preview', { ...body(app, 'ban'), jid: G2 }, s)).status, 404, 'o jogador pertence ao grupo onde existe, não a outro');
  // O desenvolvedor aparece no ranking, mas o serviço oficial recusa o ban dele (mesma regra do !admin ban).
  await app.say(DEV, 'alcateia perfil');
  assert.ok(app.player(DEV), 'o desenvolvedor tem perfil no jogo');
  const preview = await app.post('/api/actions/preview', body(app, 'ban', DEV), s);
  assert.equal(preview.status, 200, preview.text);
  const apply = await app.post('/api/actions/apply', { token: preview.json().token }, s);
  assert.equal(apply.status, 422); assert.match(apply.json().message, /desenvolvedor/i);
  assert.equal(app.player(DEV).banned, false);
});

test('isolamento: banir num grupo não afeta o mesmo jogador em outro grupo', async t => {
  const app = await setup(t); const s = await app.login();
  await app.say(MEMBER, 'alcateia perfil', { chat: G2 });
  assert.equal(app.player(MEMBER, G2).banned, false);
  const preview = await app.post('/api/actions/preview', body(app, 'ban'), s);
  assert.equal((await app.post('/api/actions/apply', { token: preview.json().token }, s)).status, 200);
  assert.equal(app.player(MEMBER, G1).banned, true); assert.equal(app.player(MEMBER, G2).banned, false);
  assert.equal((await app.overview(G2, s)).stats.banned, 0);
});

test('o painel só consegue pedir ban, unban e zerar esperas; quem não é dono do jogo é recusado pelo serviço', async t => {
  const app = await setup(t);
  for (const action of ['addmoedas', 'removemoedas', 'sethp', 'addlobos', 'status', 'broadcast', 'backup']) {
    await assert.rejects(app.plugin.panelAdmin(G1, { actor: OWNER, action, number: '5511777777777' }), /não permitida/, action);
  }
  await assert.rejects(app.plugin.panelAdmin(G1, { actor: '5511888888888@s.whatsapp.net', action: 'ban', number: '5511777777777' }), /donos/, 'o serviço confere o dono por conta própria');
  assert.equal(app.player(MEMBER).banned, false);
});

test('panelRead entrega uma cópia: alterar o resultado não altera o jogo', async t => {
  const app = await setup(t);
  await app.plugin.panelRead(G1, game => { game.players = {}; game.clans = {}; return 1; });
  assert.equal(Object.keys(app.database().games[G1].players).length, 2);
  assert.equal(await app.plugin.panelRead(G3, game => game), null, 'grupo sem jogo');
  const all = await app.plugin.panelRead(null, games => Object.keys(games));
  assert.ok(all.includes(G1));
});

test('interface: aba e tela de alcateias existem e usam o domínio certo, sem HTML injetado', () => {
  const js = fs.readFileSync(path.join(__dirname, '../src/web/ui/app.js.txt'), 'utf8');
  assert.match(js, /\['alcateias', 'Alcateias'\]/); assert.match(js, /\/api\/groups\/alcateia\?jid=/); assert.match(js, /\/api\/alcateias/);
  assert.match(js, /domain: 'alcateias'/); assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(js));
});

// ── Caminho de produção: SQLite com a carteira universal (estado do jogo em universal_game_states) ──
test('com SQLite: a leitura usa o estado oficial e o ban passa pela transação do grupo sem tocar no saldo', async t => {
  const SECOND = '5511888888888@s.whatsapp.net', TARGET = '5511999999990@s.whatsapp.net';
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-panel-alcateia-sql-'));
  const raw = new Database(path.join(root, 'wallet.sqlite')); raw.pragma('journal_mode=WAL'); runMigrations(raw);
  const db = createScopedDatabase(raw), settings = createSettings(db);
  const api = { db, getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid), getGroup: () => ({}), isBotAdmin: () => false };
  const config = { get: key => ({ BOT_OWNER: PANEL_OWNER, BOT_OWNERS: settings.get('owners', []).join(','), PREFIX: '!' })[key] };
  const addon = await modules();
  const plugin = createPlugin({ root, loadModules: async () => addon, loadUpstream: () => ({ db: api, config, registry: new Map(), logger: { warn() {}, error() {} }, register() {} }) });
  t.after(async () => { await plugin.onUnload(); await plugin.drain(); raw.close(); fs.rmSync(root, { recursive: true, force: true }); });
  await plugin.onLoad();
  context.run(G1, () => db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(OWNER, 'Dono', 10));
  await plugin.donateWok({ chat: G1, actor: OWNER, target: TARGET, targetAliases: [], amount: 600, event: 'sql-1', source: 'addwok' });
  const state = () => JSON.parse(raw.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(G1).state);
  const view = await plugin.panelRead(G1, (game) => game && { jid: Object.keys(game.players), coins: game.players[TARGET].coins, banned: game.players[TARGET].banned });
  assert.deepEqual(view, { jid: [TARGET], coins: 1100, banned: false }, 'saldo da carteira universal (500 iniciais + 600 emitidos), via snapshot');
  const done = await plugin.panelAdmin(G1, { actor: OWNER, action: 'ban', number: TARGET.split('@')[0] });
  assert.deepEqual(done, { action: 'ban', jid: TARGET, banned: true });
  assert.equal(state().players[TARGET].banned, true, 'gravado no estado oficial do grupo');
  assert.equal(balance(raw, G1, TARGET), 1100, 'banir não mexe no saldo');
  assert.equal((await plugin.panelRead(G1, g => g.players[TARGET].banned)), true);
  assert.equal(await plugin.panelRead(G2, g => g), null, 'outro grupo continua sem jogo');
  await assert.rejects(plugin.panelAdmin(G1, { actor: SECOND, action: 'unban', number: TARGET.split('@')[0] }), /donos/);
  await plugin.panelAdmin(G1, { actor: OWNER, action: 'unban', number: TARGET.split('@')[0] });
  assert.equal(state().players[TARGET].banned, false); assert.equal(balance(raw, G1, TARGET), 1100);
});
