'use strict';
const { test } = require('node:test'), assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { balance } = require('../src/services/universal-currency');
const { createSettings } = require('../src/security/settings');
const { createSecurity } = require('../src/security/groups/service');
const { createPlugin } = require('../plugins/alcateia-rp');
const { createWokIssueCommand } = require('../src/commands/wok-donation');
const G = '1200001@g.us', H = '1200002@g.us';
const OWNER = '5543920030769@s.whatsapp.net', SECOND = '5511888888888@s.whatsapp.net';
const TARGET = '5511999999999@s.whatsapp.net', BOT = '5511977777777@s.whatsapp.net', LID = '887766@lid';
let loaded;
function modules() { return loaded ||= Promise.all(['store.js', 'game/service.js', 'game/commands.js', 'identity.js', 'messages.js',
  'game/backup.js', 'game/validation.js', 'game/rate-limit.js', 'game/players.js'].map(file => import(pathToFileURL(path.join(__dirname, '../addons/alcateia/src', file)).href))).then(values => Object.assign({}, ...values)); }
async function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-wok-issue-')), file = path.join(root, 'wallet.sqlite');
  const raw = new Database(file); raw.pragma('journal_mode=WAL'); raw.pragma('foreign_keys=ON'); runMigrations(raw);
  const db = createScopedDatabase(raw), settings = createSettings(db);
  const api = { db, getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid),
    getGroup: () => ({}), isBotAdmin: () => false };
  const config = { get: key => ({ BOT_OWNER: OWNER.split('@')[0], BOT_OWNERS: settings.get('owners', []).join(','), PREFIX: '!' })[key] };
  const owners = () => [OWNER.split('@')[0], ...settings.get('owners', [])];
  context.run(G, () => db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(OWNER, 'Dono', 741));
  const registry = new Map(), logger = { warn() {}, error() {} }; let store;
  const addon = await modules();
  class CapturedStore extends addon.Store { constructor(...args) { super(...args); store = this; } }
  const plugin = createPlugin({ root, loadModules: async () => ({ ...addon, Store: CapturedStore }), loadUpstream: () => ({ db: api, config, registry, logger, register: def => registry.set(def.name, def) }) });
  t.after(async () => { await plugin.onUnload(); await plugin.drain(); raw.close(); fs.rmSync(root, { recursive: true, force: true }); });
  await plugin.onLoad();
  const metadata = { id: G, subject: 'Alcateia', owner: OWNER, participants: [
    { id: OWNER, admin: 'superadmin' }, { id: SECOND, admin: 'admin' }, { id: LID, phoneNumber: TARGET }, { id: BOT, admin: 'admin' },
  ] };
  const sent = [], sock = { user: { id: BOT }, groupMetadata: async id => ({ ...structuredClone(metadata), id }),
    signalRepository: { lidMapping: { getPNForLID: async id => id === LID ? TARGET : null } },
    sendMessage: async (_, payload) => sent.push(payload) };
  const security = createSecurity({ db, owners, botAdmin: () => false });
  const command = createWokIssueCommand('addwok', { log: logger, issue: request => plugin.donateWok(request),
    resolveActor: async (client, ctx) => { const c = await security.permissions.context(client, ctx.jid, ctx.msg.key.participant, ctx.msg.key.participantAlt); return { owner: c.actor.globalOwner === true, phone: c.actor.canonical }; } });
  let sequence = 0;
  const ctx = ({ sender = OWNER, chat = G, amount = 100, event = 'mint-' + ++sequence, target = TARGET } = {}) => ({
    jid: chat, isGroup: true, sender, senderLevel: 3, isOwner: true, args: [String(amount), '@alvo'], PREFIX: '!',
    msg: { key: { remoteJid: chat, participant: sender, id: event }, message: { extendedTextMessage: { text: '!addwok', contextInfo: { mentionedJid: [target] } } } },
  });
  const game = (chat = G) => JSON.parse(raw.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(chat).state);
  return { root, file, raw, db, api, settings, plugin, store, sock, sent, command, ctx, game,
    wallet: (id = TARGET, chat = G) => balance(raw, chat, id),
    request: (extra = {}) => ({ chat: G, actor: OWNER, target: TARGET, targetAliases: [LID], amount: 100, event: 'direct-' + ++sequence, source: 'addwok', ...extra }) };
}
test('owner mint registers a new recipient with the normal wallet, without debiting the owner or requiring start', async t => {
  const f = await fixture(t); assert.equal(f.wallet(), undefined);
  await f.command(f.sock, f.ctx());
  assert.equal(f.wallet(), 600); assert.equal(f.wallet(OWNER), 741); assert.equal(f.wallet(LID), 600);
  assert.equal(f.game().players[TARGET].coins, 600); assert.equal(f.game().players[TARGET].wolves, 20);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM security_audit WHERE action='wok.issue'").get().n, 1);
});
test('owners added and removed through persistent owner settings gain and lose mint permission', async t => {
  const f = await fixture(t);
  await f.command(f.sock, f.ctx({ sender: SECOND })); assert.equal(f.wallet(), undefined);
  f.settings.set('owners', [SECOND.split('@')[0]], OWNER, 'owners.adicionar');
  await f.command(f.sock, f.ctx({ sender: SECOND })); assert.equal(f.wallet(), 600);
  f.settings.set('owners', [], OWNER, 'owners.remover');
  await f.command(f.sock, f.ctx({ sender: SECOND })); assert.equal(f.wallet(), 600);
});
test('a removed owner cannot finish a mint that was waiting in the transaction queue', async t => {
  const f = await fixture(t); f.settings.set('owners', [SECOND.split('@')[0]], OWNER);
  let release; f.store.gameQueue = new Promise(resolve => { release = resolve; });
  const pending = f.plugin.donateWok(f.request({ actor: SECOND }));
  await new Promise(resolve => setImmediate(resolve));
  f.settings.set('owners', [], OWNER); release();
  await assert.rejects(pending, /donos cadastrados/); assert.equal(f.wallet(), undefined); assert.equal(f.game().players[TARGET], undefined);
});
test('deduplicated delivery and concurrent credits cannot mint a second starter balance', async t => {
  const f = await fixture(t), request = f.request();
  await Promise.all([f.plugin.donateWok(request), f.plugin.donateWok(request)]);
  assert.equal(f.wallet(), 600);
  await Promise.all([f.plugin.donateWok(f.request({ amount: 50 })), f.plugin.donateWok(f.request({ amount: 75 }))]);
  assert.equal(f.wallet(), 725); assert.equal(f.wallet(OWNER), 741);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM security_audit WHERE action='wok.issue'").get().n, 3);
});
test('existing PN and LID balances merge once and retain their value before minting', async t => {
  const f = await fixture(t);
  context.run(G, () => { f.db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(TARGET, 'Perfil existente', 900); f.db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(LID, 'LID', 50); });
  await f.plugin.donateWok(f.request({ amount: 25 }));
  assert.equal(f.wallet(), 975); assert.equal(f.wallet(LID), 975);
  assert.equal(context.run(G, () => f.api.getUser(TARGET).name), 'Perfil existente');
});
test('mint and its deduplication remain isolated by chat', async t => {
  const f = await fixture(t);
  await f.plugin.donateWok(f.request({ event: 'same-id' }));
  assert.equal(f.wallet(TARGET, H), undefined);
  await f.plugin.donateWok(f.request({ chat: H, event: 'same-id', amount: 30 }));
  assert.equal(f.wallet(), 600); assert.equal(f.wallet(TARGET, H), 530);
});
test('late SQL failure rolls back recipient creation, receipt and administrative audit together', async t => {
  const f = await fixture(t), request = f.request();
  f.raw.exec("CREATE TRIGGER fail_issue_audit BEFORE INSERT ON security_audit WHEN NEW.action='wok.issue' BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
  await assert.rejects(f.plugin.donateWok(request), /fixture failure/);
  assert.equal(f.wallet(), undefined); assert.equal(f.game().players[TARGET], undefined); assert.equal(Object.keys(f.game().donations || {}).length, 0);
  f.raw.exec('DROP TRIGGER fail_issue_audit'); await f.plugin.donateWok(request); assert.equal(f.wallet(), 600);
});
test('a ban in bot commands or the game cannot be bypassed by minting a fresh profile', async t => {
  const f = await fixture(t);
  context.run(G, () => f.db.prepare('INSERT INTO users(jid,name,gold,banned) VALUES(?,?,?,1)').run(TARGET, 'Bloqueado', 800));
  await assert.rejects(f.plugin.donateWok(f.request()), /banido/); assert.equal(f.wallet(), 800); assert.equal(f.game().players[TARGET], undefined);
  context.run(G, () => f.db.prepare('UPDATE users SET banned=0 WHERE jid=?').run(TARGET));
  await f.plugin.donateWok(f.request()); const state = f.game(); state.players[TARGET].banned = true;
  f.raw.prepare('UPDATE universal_game_states SET state=? WHERE chat_jid=?').run(JSON.stringify(state), G);
  await assert.rejects(f.plugin.donateWok(f.request()), /banido/); assert.equal(f.wallet(), 900);
});
test('first RP command initializes actor automatically and a later mint preserves profession and inventory', async t => {
  const f = await fixture(t), command = f.ctx({ sender: TARGET }); command.args = ['perfil']; command.body = '!rp perfil';
  command.msg.message = { conversation: command.body }; command.pushName = 'Jogador'; command.command = 'rp';
  await f.plugin.commands.rp(f.sock, command); assert.ok(f.game().players[TARGET].rp);
  const state = f.game(); state.players[TARGET].rp.inventory.agua = 2; state.players[TARGET].rp.jobId = 'cozinheiro'; state.players[TARGET].hp = 42;
  f.raw.prepare('UPDATE universal_game_states SET state=? WHERE chat_jid=?').run(JSON.stringify(state), G);
  await f.plugin.donateWok(f.request({ amount: 20 }));
  assert.equal(f.game().players[TARGET].rp.inventory.agua, 2); assert.equal(f.game().players[TARGET].rp.jobId, 'cozinheiro'); assert.equal(f.game().players[TARGET].hp, 42);
  assert.equal(f.wallet(), 520);
});
test('minted balance and receipt survive a real SQLite reopen', async t => {
  const f = await fixture(t), request = f.request({ amount: 250 }); await f.plugin.donateWok(request);
  const again = new Database(f.file); t.after(() => again.close());
  assert.equal(balance(again, G, TARGET), 750);
  const state = JSON.parse(again.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(G).state);
  assert.equal(state.players[TARGET].coins, 750); assert.equal(Object.keys(state.donations).length, 1);
});
test('addwok sem marcação credita só a carteira do dono verificado, uma vez, no chat certo e com auditoria', async t => {
  const f = await fixture(t), own = (extra = {}) => { const c = f.ctx({ target: OWNER, ...extra }); c.args = ['100']; c.msg.message.extendedTextMessage.contextInfo.mentionedJid = []; return c; };
  context.run(H, () => f.db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(OWNER, 'Dono', 55));
  await f.command(f.sock, own({ event: 'self-1' }));
  assert.equal(f.wallet(OWNER), 841, '741 + 100 na própria carteira');
  assert.equal(f.wallet(OWNER, H), 55, 'outro grupo não recebe nada');
  assert.equal(f.wallet(TARGET), undefined, 'ninguém mais é creditado');
  const audit = f.raw.prepare("SELECT actor,details FROM security_audit WHERE action='wok.issue'").all();
  assert.equal(audit.length, 1); assert.equal(audit[0].actor, OWNER);
  assert.deepEqual([JSON.parse(audit[0].details).target, JSON.parse(audit[0].details).amount, JSON.parse(audit[0].details).source], [OWNER, 100, 'addwok']);
  await f.command(f.sock, own({ event: 'self-1' })); // a mesma mensagem entregue de novo
  assert.equal(f.wallet(OWNER), 841, 'repetição não duplica');
  assert.match(f.sent.at(-1).text, /já processada/);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM security_audit WHERE action='wok.issue'").get().n, 1);
  await f.command(f.sock, own({ event: 'self-2' }));
  assert.equal(f.wallet(OWNER), 941);
});
test('quem não é dono não consegue creditar a si mesmo com addwok sem marcação', async t => {
  const f = await fixture(t), c = f.ctx({ sender: SECOND, target: SECOND }); c.args = ['100']; c.msg.message.extendedTextMessage.contextInfo.mentionedJid = [];
  await f.command(f.sock, c);
  assert.equal(f.wallet(SECOND), undefined); assert.match(f.sent.at(-1).text, /Somente donos cadastrados/);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM security_audit WHERE action='wok.issue'").get().n, 0);
});

// ── test/universal-currency.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Database=require('better-sqlite3');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {runMigrations}=require('../src/config/migrations');
const {createScopedDatabase}=require('../src/isolation/sqlite');
const context=require('../src/isolation/context');
const {attachUniversalStore,balance}=require('../src/services/universal-currency');
const A='123@g.us',B='456@g.us',P='5543999999999@s.whatsapp.net',Q='5543988888888@s.whatsapp.net';
async function fixture(t,{gold=500,coins=100}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'lobo-universal-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const raw=new Database(path.join(root,'db.sqlite'));raw.pragma('foreign_keys=ON');t.after(()=>raw.close());runMigrations(raw);
 const db=createScopedDatabase(raw),api={db,getUser:jid=>db.prepare('SELECT * FROM users WHERE jid=?').get(jid)};
 context.run(A,()=>db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(P,'Lobo',gold));
 const {Store,defaultGame}=await import('../addons/alcateia/src/store.js');
 const {createPlayer}=await import('../addons/alcateia/src/game/players.js');
 const game=defaultGame();game.players[P]=createPlayer({jid:P,number:P.split('@')[0],name:'Lobo'});game.players[P].coins=coins;
 const file=path.join(root,'game.json');fs.writeFileSync(file,JSON.stringify({version:1,groups:{},game}));
 const store=attachUniversalStore(new Store(file),api);
 return {root,raw,db,api,store,file,Store};
}
test('migration adds Gold and WOK once and preserves the legacy JSON on restart',async t=>{
 const f=await fixture(t);assert.equal(balance(f.raw,A,P),600);
 const original=fs.readFileSync(f.file,'utf8');assert.equal(fs.readFileSync(f.file+'.pre-universal','utf8'),original);
 const restored=attachUniversalStore(new f.Store(f.file),f.api);
 assert.equal((await restored.scoped(A).transactionGame(game=>game.players[P])).coins,600);
 assert.equal(balance(f.raw,A,P),600);assert.equal(fs.readFileSync(f.file,'utf8'),original);
});
test('legacy SQL, game expenses and rewards share one wallet and remain isolated by chat',async t=>{
 const f=await fixture(t);
 context.run(A,()=>f.db.prepare('UPDATE users SET gold=gold+200 WHERE jid=?').run(P));
 await f.store.scoped(A).transactionGame(game=>{assert.equal(game.players[P].coins,800);game.players[P].coins-=70;});
 assert.equal(context.run(A,()=>f.api.getUser(P).gold),730);
 assert.equal((await f.store.scoped(B).transactionGame(game=>game.players[P])).coins,100);
 assert.equal(context.run(B,()=>f.api.getUser(P).gold),100);
});
test('failed game commit rolls back both the wallet and full game state',async t=>{
 const f=await fixture(t);await assert.rejects(f.store.scoped(A).transactionGame(game=>{game.players[P].coins=-1;game.players[P].hp=1;}));
 assert.equal(balance(f.raw,A,P),600);
 assert.equal((await f.store.scoped(A).transactionGame(game=>game.players[P])).hp,100);
 f.raw.exec("CREATE TRIGGER reject_state BEFORE UPDATE ON universal_game_states BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");
 await assert.rejects(f.store.scoped(A).transactionGame(game=>{game.players[P].coins-=20;}),/fixture failure/);
 assert.equal(balance(f.raw,A,P),600);
});
test('concurrent game operations do not lose money and SQL transactions roll back mirrored balance',async t=>{
 const f=await fixture(t);
 await Promise.all(Array.from({length:10},()=>f.store.scoped(A).transactionGame(game=>{game.players[P].coins-=10;})));
 assert.equal(balance(f.raw,A,P),500);
 assert.throws(()=>context.run(A,()=>f.db.transaction(()=>{f.db.prepare('UPDATE users SET gold=gold-50 WHERE jid=?').run(P);throw Error('rollback');})()),/rollback/);
 assert.equal(balance(f.raw,A,P),500);
});
test('verified PN/LID aliases merge once and both legacy identities spend the same balance',async t=>{
 const f=await fixture(t);const lid='999999@lid';
 context.run(A,()=>f.db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(lid,'LID',50));
 f.store.linkWallet(A,P,lid);f.store.linkWallet(A,P,lid);
 assert.equal(balance(f.raw,A,P),650);assert.equal(balance(f.raw,A,lid),650);
 context.run(A,()=>f.db.prepare('UPDATE users SET gold=gold-10 WHERE jid=?').run(lid));
 assert.equal(context.run(A,()=>f.api.getUser(P).gold),640);
 await f.store.scoped(A).transactionGame(game=>{assert.equal(game.players[P].coins,640);game.players[P].coins+=5;});
 assert.equal(context.run(A,()=>f.api.getUser(lid).gold),645);
});
test('new game registration uses the existing wallet without minting another bonus',async t=>{
 const f=await fixture(t);context.run(A,()=>f.db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(Q,'Outro',900));
 const {registerPlayer}=await import('../addons/alcateia/src/game/players.js');
 const player=await f.store.scoped(A).transactionGame(game=>registerPlayer(game,{jid:Q,number:Q.split('@')[0],name:'Outro'}));
 assert.equal(player.coins,900);assert.equal(balance(f.raw,A,Q),900);
});
test('overflow migration aborts without modifying either source balance',async t=>{
 await assert.rejects(fixture(t,{gold:Number.MAX_SAFE_INTEGER,coins:1}),/limite seguro/);
});
test('normal message identity resolution links the wallet before giving another initial balance',async t=>{
 const f=await fixture(t);const lid='888888@lid';
 const {linkMessageWallet,sameWallet}=require('../src/services/universal-currency');
 await linkMessageWallet(f.api,{signalRepository:{lidMapping:{getPNForLID:async()=>P}}},{key:{participantAlt:P},message:{conversation:'!carteira'}},{jid:A,sender:lid,isGroup:true});
 context.run(A,()=>f.db.prepare('INSERT INTO users(jid,name) VALUES(?,?)').run(lid,'Lobo'));
 assert.equal(balance(f.raw,A,P),600);assert.equal(context.run(A,()=>f.api.getUser(lid).gold),600);
 assert.equal(sameWallet(f.api,A,P,lid),true);
});
test('invalid or unverified identity never merges an unrelated account',async t=>{
 const f=await fixture(t);const lid='777777@lid';
 context.run(A,()=>f.db.prepare('INSERT INTO users(jid,name,gold) VALUES(?,?,?)').run(lid,'Outro',80));
 const {linkMessageWallet}=require('../src/services/universal-currency');
 await linkMessageWallet(f.api,{}, {key:{},message:{conversation:'meu numero '+P}}, {jid:A,sender:lid,isGroup:true});
 assert.equal(balance(f.raw,A,P),600);assert.equal(balance(f.raw,A,lid),80);
});
test('snapshots contain current universal balances and preserved family treasury',async t=>{
 const f=await fixture(t);
 await f.store.scoped(A).transactionGame(game=>{game.rp.families.family={coins:77};});
 context.run(A,()=>f.db.prepare('UPDATE users SET gold=gold+5 WHERE jid=?').run(P));
 const data=f.store.snapshot();assert.equal(data.games[A].players[P].coins,605);assert.equal(data.games[A].rp.families.family.coins,77);
});
test('daily, legacy transfer and RP transfers use the same transactional wallet',async t=>{
 const f=await fixture(t);
 f.api.addXP=()=>{};f.api.logGoldTransaction=(from,to,amount,reason)=>f.db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES(?,?,?,?)').run(from,to,amount,reason);
 const economy=require('../src/services/economy').createEconomy(f.api);
 context.run(A,()=>{assert.equal(economy.daily(P,'daily-1').gold,200);economy.transfer(P,Q,100,'transfer-1');});
 const {registerPlayer}=await import('../addons/alcateia/src/game/players.js');
 const {transfer}=await import('../addons/alcateia/src/game/wallet.js');
 await f.store.scoped(A).transactionGame(game=>{const other=registerPlayer(game,{jid:Q,number:Q.split('@')[0]});assert.equal(game.players[P].coins,700);assert.equal(other.coins,600);transfer(other,game.players[P],50);});
 assert.equal(context.run(A,()=>f.api.getUser(P).gold),750);assert.equal(context.run(A,()=>f.api.getUser(Q).gold),550);
});
test('full database reopen preserves currency and game changes without importing JSON again',async t=>{
 const f=await fixture(t);
 await f.store.scoped(A).transactionGame(game=>{game.players[P].coins-=30;game.players[P].wolves=21;});
 // Use another SQLite connection, as a fresh runtime would.
 const raw=new Database(path.join(f.root,'db.sqlite'));t.after(()=>raw.close());
 const db=createScopedDatabase(raw),api={db,getUser:jid=>db.prepare('SELECT * FROM users WHERE jid=?').get(jid)};
 const store=attachUniversalStore(new f.Store(f.file),api);
 const player=await store.scoped(A).transactionGame(game=>game.players[P]);
 assert.equal(player.coins,570);assert.equal(player.wolves,21);
});
test('self transfer using a verified alias is rejected without moving money',async t=>{
 const f=await fixture(t);const lid='666666@lid';f.store.linkWallet(A,P,lid);
 const economy=require('../src/services/economy').createEconomy(f.api);
 assert.throws(()=>context.run(A,()=>economy.transfer(P,lid,20)),/si mesmo/);
 assert.equal(balance(f.raw,A,P),600);
});
test('multiple players roll back together if a late wallet update fails',async t=>{
 const f=await fixture(t);
 const {registerPlayer}=await import('../addons/alcateia/src/game/players.js');
 await f.store.scoped(A).transactionGame(game=>registerPlayer(game,{jid:Q,number:Q.split('@')[0]}));
 await assert.rejects(f.store.scoped(A).transactionGame(game=>{game.players[P].coins-=100;game.players[Q].coins=Number.MAX_SAFE_INTEGER+1;}));
 assert.equal(balance(f.raw,A,P),600);assert.equal(balance(f.raw,A,Q),100);
});
}
