'use strict';
// Junção de arquivos de teste pequenos (dados: preservação da migração da fase 1, backup dos dados protegidos e transações de economia).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/phase1-migration-preservation.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { migrations, runMigrations } = require('../src/config/migrations');

test('expansion migrations preserve populated legacy tables and remain idempotent after reopening', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-phase1-preserve-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'lobo.db');
  let db = new Database(filename);
  db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT,applied_at TEXT DEFAULT(datetime(\'now\')))');
  for (const migration of migrations.filter(item => item.version <= 16)) {
    db.exec(migration.up);
    db.prepare('INSERT INTO schema_migrations(version,name) VALUES(?,?)').run(migration.version, migration.name);
  }
  const user = '5511999999999@s.whatsapp.net', chat = '123@g.us';
  db.prepare('INSERT INTO users(jid,name,gold,xp,level) VALUES(?,?,?,?,?)').run(user, 'Perfil antigo', 777, 135, 2);
  db.prepare('INSERT INTO wolf_strategy(jid,attack,defense,counter,wolves_alive) VALUES(?,?,?,?,?)').run(user, 45, 30, 25, 67);
  db.prepare('INSERT INTO groups(jid,name) VALUES(?,?)').run(chat, 'Grupo preservado');
  db.prepare('INSERT INTO universal_wallets VALUES(?,?,?)').run(chat, user, 777);
  db.prepare('INSERT INTO universal_wallet_aliases VALUES(?,?,?)').run(chat, user, user);
  db.prepare('INSERT INTO universal_game_states VALUES(?,?)').run(chat, JSON.stringify({ players: { [user]: { coins: 777, hp: 40, level: 3, clan: 'Lua', rp: { inventory: { cafe: 2 }, family: 'Familia' } } }, clans: { Lua: { members: [user] } }, war: { week: '2026-11-16' } }));
  db.prepare('INSERT INTO arcade_sessions VALUES(?,?,?,?,?,?)').run(chat, user, 'aventura', '{"node":"inicio","moves":0}', 100, 0);
  db.prepare('INSERT INTO user_titles VALUES(?,?,?,?,?,?)').run(chat, user, 'alfa', 'Título antigo', 10, 1);
  const tables = ['users', 'wolf_strategy', 'groups', 'universal_wallets', 'universal_wallet_aliases', 'universal_game_states', 'arcade_sessions', 'user_titles'];
  const snapshot = () => Object.fromEntries(tables.map(table => [table, db.prepare('SELECT * FROM ' + table).all()]));
  const before = snapshot();
  const added = runMigrations(db);
  assert.equal(added, migrations.filter(item => item.version > 16).length);
  assert.deepEqual(snapshot(), before);
  db.close(); db = new Database(filename); t.after(() => db.close());
  assert.equal(runMigrations(db), 0);
  assert.deepEqual(snapshot(), before);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
});
}

// ── test/protected-data-backup.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const Database = require('better-sqlite3');
const { backupData } = require('../src/updater/data-backup');
test('backup preserva credenciais, JSON e transações SQLite em WAL', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-data-backup-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const directory of ['data', 'sessions/bot', 'storage/alcateia'])
    await fs.mkdir(path.join(root, directory), { recursive: true });
  await fs.writeFile(path.join(root, 'sessions/bot/creds.json'), '{"test":true}');
  await fs.writeFile(path.join(root, 'storage/alcateia/database.json'), '{"coins":987}');
  const db = new Database(path.join(root, 'data/lobo.db'));
  t.after(() => db.close());
  db.pragma('journal_mode=WAL');
  db.exec('CREATE TABLE balances(coins INTEGER); INSERT INTO balances VALUES (987)');
  const destination = path.join(root, 'backup');
  await backupData(root, destination);
  const snapshot = new Database(path.join(destination, 'data/lobo.db'), { readonly: true });
  try { assert.equal(snapshot.prepare('SELECT coins FROM balances').get().coins, 987); }
  finally { snapshot.close(); }
  for (const name of ['sessions/bot/creds.json', 'storage/alcateia/database.json'])
    assert.equal(await fs.readFile(path.join(destination, name), 'utf8'), await fs.readFile(path.join(root, name), 'utf8'));
  assert.equal((await fs.stat(destination)).mode & 0o777, 0o700);
});
test('backup registra link sem copiar destino externo às pastas protegidas', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-backup-link-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'secret'), 'fixture');
  await fs.symlink(path.join(root, 'secret'), path.join(root, 'sessions'));
  const report=await backupData(root, path.join(root, 'backup'));
  assert.equal(report.complete,false);assert.equal(report.links[0].status,'unprotected-not-followed');
  await assert.rejects(fs.stat(path.join(root,'backup/sessions')),/ENOENT/);
  assert.equal(await fs.readFile(path.join(root, 'secret'), 'utf8'), 'fixture');
});


test('backup repete SQLITE_BUSY sem alterar o banco original e fecha a conexão', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-busy-backup-'));
  t.after(() => fs.rm(root, { recursive:true, force:true }));
  await fs.mkdir(path.join(root,'data'));
  await fs.writeFile(path.join(root,'data/lobo.db'), 'SQLite format 3\0');
  let tries = 0, closed = false, waits = 0;
  await backupData(root,path.join(root,'backup'), {
    openDatabase: () => ({
      backup: async target => { if (++tries < 3) throw Object.assign(Error('busy'), {code:'SQLITE_BUSY'}); await fs.writeFile(target,'snapshot'); },
      close: () => { closed = true; },
    }), wait: async () => { waits++; },
  });
  assert.equal(tries,3); assert.equal(waits,2); assert.ok(closed);
  assert.equal(await fs.readFile(path.join(root,'data/lobo.db'),'utf8'),'SQLite format 3\0');
});
test('internal session directory link is backed up and cycle is recorded without recursion',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'lobo-internal-link-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 await fs.mkdir(path.join(root,'data/auth'),{recursive:true});await fs.writeFile(path.join(root,'data/auth/creds.json'),'fixture');
 await fs.symlink('data/auth',path.join(root,'sessions'));
 await fs.symlink('..',path.join(root,'data/auth/loop'));
 const report=await backupData(root,path.join(root,'backup'));
 assert.equal(await fs.readFile(path.join(root,'backup/sessions/creds.json'),'utf8'),'fixture');
 assert.ok(report.links.some(link=>link.status==='internal-copied'));assert.ok(report.links.some(link=>link.status==='cycle-not-followed'));
 assert.equal((await fs.lstat(path.join(root,'sessions'))).isSymbolicLink(),true);
});
test('external and broken links never copy external contents or change originals',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'lobo-external-link-')),outside=await fs.mkdtemp(path.join(os.tmpdir(),'lobo-outside-'));t.after(async()=>{await fs.rm(root,{recursive:true,force:true});await fs.rm(outside,{recursive:true,force:true});});
 await fs.mkdir(path.join(root,'data'));await fs.writeFile(path.join(outside,'secret'),'external fixture');
 await fs.symlink(outside,path.join(root,'data/external'));await fs.symlink('missing',path.join(root,'data/broken'));
 const report=await backupData(root,path.join(root,'backup'));assert.equal(report.complete,false);
 assert.ok(report.links.some(link=>link.status==='external-not-followed'));assert.ok(report.links.some(link=>link.status==='broken-not-followed'));
 await assert.rejects(fs.stat(path.join(root,'backup/data/external/secret')),/ENOENT/);
 assert.equal(await fs.readFile(path.join(outside,'secret'),'utf8'),'external fixture');
});
}

// ── test/economy-transactions.test.js ──
{
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Database=require('better-sqlite3');
const {runMigrations}=require('../src/config/migrations');
const {createEconomy,isPremium}=require('../src/services/economy');
function fixture(t) {
 const db=new Database(':memory:');runMigrations(db);t.after(()=>db.close());let time=1800000000000;
 const api={db,getUser:j=>db.prepare('SELECT * FROM users WHERE jid=?').get(j),setPremium:(j,v,e)=>db.prepare('UPDATE users SET premium=?,premium_until=? WHERE jid=?').run(v,e,j),addXP:(j,a)=>db.prepare('UPDATE users SET xp=xp+? WHERE jid=?').run(a,j),logGoldTransaction:(f,to,a,r)=>db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES (?,?,?,?)').run(f,to,a,r)};
 db.prepare('INSERT INTO users(jid,gold) VALUES (?,?)').run('1@s.whatsapp.net',10000);
 return {db,api,service:createEconomy(api,{now:()=>time,scope:()=> '123@g.us'}),advance:ms=>time+=ms,now:()=>time};
}
test('transfer ensures recipient and commits both balances and ledger exactly once',t=>{
 const f=fixture(t);f.service.transfer('1@s.whatsapp.net','2@s.whatsapp.net',500,'a');
 assert.equal(f.api.getUser('1@s.whatsapp.net').gold,9500);assert.equal(f.api.getUser('2@s.whatsapp.net').gold,1000);
 assert.throws(()=>f.service.transfer('1@s.whatsapp.net','2@s.whatsapp.net',500,'a'),/processada/);
 assert.equal(f.db.prepare('SELECT count(*) n FROM gold_transactions').get().n,1);
});
test('ledger failure rolls back recipient creation and debit',t=>{
 const f=fixture(t);f.api.logGoldTransaction=()=>{throw Error('ledger unavailable');};
 assert.throws(()=>f.service.transfer('1@s.whatsapp.net','2@s.whatsapp.net',500,'b'),/unavailable/);
 assert.equal(f.api.getUser('1@s.whatsapp.net').gold,10000);assert.equal(f.api.getUser('2@s.whatsapp.net'),undefined);
});
test('two queued transfers cannot overspend the same balance',async t=>{
 const f=fixture(t);const results=await Promise.allSettled([1,2].map(n=>Promise.resolve().then(()=>f.service.transfer('1@s.whatsapp.net','2@s.whatsapp.net',7000,'t'+n))));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(f.api.getUser('1@s.whatsapp.net').gold,3000);assert.equal(f.api.getUser('2@s.whatsapp.net').gold,7500);
});
test('premium extends remaining time and expires without cron',t=>{
 const f=fixture(t);f.service.buy('1@s.whatsapp.net',{id:1,price:2000},'p1');f.advance(3*86400000);f.service.buy('1@s.whatsapp.net',{id:1,price:2000},'p2');
 assert.equal(Date.parse(f.api.getUser('1@s.whatsapp.net').premium_until)-f.now(),11*86400000);
 assert.ok(isPremium(f.api.getUser('1@s.whatsapp.net'),f.now()));f.advance(12*86400000);assert.equal(isPremium(f.api.getUser('1@s.whatsapp.net'),f.now()),false);
});
test('boost shield and daily survive service recreation and expire',t=>{
 const f=fixture(t);f.service.buy('1@s.whatsapp.net',{id:4,price:500},'x');f.service.buy('1@s.whatsapp.net',{id:5,price:300},'s');
 const reopened=createEconomy(f.api,{now:f.now,scope:()=> '123@g.us'});
 assert.equal(reopened.activeEffect('1@s.whatsapp.net','xp').multiplier,3);assert.ok(reopened.activeEffect('1@s.whatsapp.net','shield'));
 assert.ok(reopened.daily('1@s.whatsapp.net','d').success);assert.equal(reopened.daily('1@s.whatsapp.net','e').success,false);
 f.advance(86400001);assert.equal(reopened.activeEffect('1@s.whatsapp.net','xp'),undefined);assert.equal(reopened.activeEffect('1@s.whatsapp.net','shield'),undefined);assert.ok(reopened.daily('1@s.whatsapp.net','f').success);
});
test('title purchase is persisted and invalid item rolls back debit',t=>{
 const f=fixture(t);f.service.buy('1@s.whatsapp.net',{id:6,price:5000},'title');assert.equal(f.service.titles('1@s.whatsapp.net')[0].title_id,'alfa-lua');
 assert.throws(()=>f.service.buy('1@s.whatsapp.net',{id:99,price:1},'bad'),/inválido/);assert.equal(f.api.getUser('1@s.whatsapp.net').gold,5000);
});
test('effects and daily cooldown are isolated by chat and migration reruns preserve balances',t=>{
 const f=fixture(t);f.service.buy('1@s.whatsapp.net',{id:5,price:300},'shield');
 const other=createEconomy(f.api,{now:f.now,scope:()=> '456@g.us'});
 assert.equal(other.activeEffect('1@s.whatsapp.net','shield'),undefined);
 assert.ok(f.service.daily('1@s.whatsapp.net','daily-a').success);assert.ok(other.daily('1@s.whatsapp.net','daily-b').success);
 const before=f.api.getUser('1@s.whatsapp.net').gold;runMigrations(f.db);assert.equal(f.api.getUser('1@s.whatsapp.net').gold,before);
});
test('unsafe, fractional, negative and self transfers never mutate the balance',t=>{
 const f=fixture(t);for(const value of [-1,0,1.5,Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>f.service.transfer('1@s.whatsapp.net','2@s.whatsapp.net',value));
 assert.throws(()=>f.service.transfer('1@s.whatsapp.net','1@s.whatsapp.net',1));assert.equal(f.api.getUser('1@s.whatsapp.net').gold,10000);
});
function xpHandler(f) {
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),module={exports:{}};
 f.api.addGold=(jid,value)=>f.db.prepare('UPDATE users SET gold=gold+? WHERE jid=?').run(value,jid);
 f.api.addXP=(jid,value)=>{const user=f.api.getUser(jid),xp=user.xp+value,level=Math.floor(0.1*Math.sqrt(xp))+1;f.db.prepare('UPDATE users SET xp=?,level=? WHERE jid=?').run(xp,level,jid);return {oldLevel:user.level,newLevel:level,rank:'Teste'};};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/handlers/xp.js'),'utf8'),{module,Date,require:name=>{
  if(name==='../utils/database')return f.api;
  if(name==='../ui/text')return require('../src/ui/text');
  if(name==='../config')return {getNumber:key=>({XP_PER_MESSAGE:5,XP_PREMIUM_MULTIPLIER:2,XP_COOLDOWN_SEC:30})[key]};
  if(name==='../activations/manager')return {manager:{isEnabled:()=>true}};
  if(name==='../isolation/context')return {current:()=> '123@g.us'};
  if(name==='../progression/service')return {progression:()=>({multipliers:()=>({xp:1})})};
  if(name==='../services/economy')return {economy:()=>f.service,isPremium};
  if(name==='../utils/helpers')return {logger:{error(){}}};
  throw Error('Unexpected dependency: '+name);
 }});return module.exports.handleXP;
}
test('message XP applies persistent boost and commits level reward despite failed notification',async t=>{
 const f=fixture(t);f.service.buy('1@s.whatsapp.net',{id:4,price:500},'boost-xp');f.db.prepare('UPDATE users SET xp=95,level=1 WHERE jid=?').run('1@s.whatsapp.net');
 await xpHandler(f)({sendMessage:async()=>{throw Error('offline');}}, {}, {jid:'123@g.us',sender:'1@s.whatsapp.net'});
 assert.equal(f.api.getUser('1@s.whatsapp.net').xp,110);assert.equal(f.api.getUser('1@s.whatsapp.net').gold,9550);
});
test('XP ledger failure rolls back cooldown, XP and level bonus',async t=>{
 const f=fixture(t);f.db.prepare('UPDATE users SET xp=95,level=1 WHERE jid=?').run('1@s.whatsapp.net');f.api.logGoldTransaction=()=>{throw Error('ledger unavailable');};
 await xpHandler(f)({sendMessage:async()=>{}}, {}, {jid:'123@g.us',sender:'1@s.whatsapp.net'});
 assert.equal(f.api.getUser('1@s.whatsapp.net').xp,95);assert.equal(f.db.prepare("SELECT count(*) n FROM persistent_cooldowns WHERE action='xp'").get().n,0);
});
}

// ── test/chat-isolation.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { runMigrations, migrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const scopes = require('../src/isolation/context');
const A = '120001@g.us',
  B = '120002@g.us',
  C = '120003@g.us',
  U = '5511999999999@s.whatsapp.net';
function seed(db) {
  db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT)');
  for (const m of migrations.filter((m) => m.version < 6)) {
    db.exec(m.up);
    db.prepare('INSERT INTO schema_migrations VALUES (?,?)').run(m.version, m.name);
  }
  db.prepare('INSERT INTO users(jid,name,gold,xp,level,premium) VALUES (?,?,5000,200,3,1)').run(
    U,
    'Lobo',
  );
  db.prepare('INSERT INTO wolf_strategy(jid,attack) VALUES (?,40)').run(U);
  runMigrations(db);
}
function fixture(t) {
  const db = new Database(':memory:');
  seed(db);
  t.after(() => db.close());
  return { db, sql: createScopedDatabase(db) };
}
test('copia Gold/XP/lobos/premium uma vez e isola grupos, privado e cópia futura', async (t) => {
  const { db, sql } = fixture(t),
    get = sql.prepare('SELECT * FROM users WHERE jid=?'),
    add = sql.prepare('UPDATE users SET gold=gold+?,xp=xp+? WHERE jid=?');
  await Promise.all([
    scopes.run(A, async () => {
      assert.equal(get.get(U).gold, 5000);
      await Promise.resolve();
      add.run(100, 40, U);
    }),
    scopes.run(B, async () => {
      assert.equal(get.get(U).gold, 5000);
      await Promise.resolve();
      add.run(20, 5, U);
    }),
  ]);
  scopes.run(A, () => {
    assert.equal(get.get(U).gold, 5100);
    assert.equal(get.get(U).xp, 240);
    assert.equal(get.get(U).premium, 1);
    assert.equal(sql.prepare('SELECT attack FROM wolf_strategy WHERE jid=?').get(U).attack, 40);
  });
  scopes.run(B, () => {
    assert.equal(get.get(U).gold, 5020);
    assert.equal(get.get(U).xp, 205);
  });
  db.prepare('UPDATE users SET gold=1').run();
  scopes.run(C, () => assert.equal(get.get(U).gold, 5000));
  scopes.run(U, () => {
    assert.equal(get.get(U).gold, 5000);
    add.run(500, 0, U);
  });
  scopes.run(A, () => assert.equal(get.get(U).gold, 5100));
});
test('ban, mute, compras, ranking e SQL direto ficam no chat; cargos globais permanecem globais', (t) => {
  const { sql } = fixture(t);
  scopes.run(A, () => {
    sql.prepare('UPDATE users SET banned=1,muted=1,gold=10,premium=0 WHERE jid=?').run(U);
    sql
      .prepare('INSERT INTO users(jid,name,gold) VALUES (?,?,9999)')
      .run('5511888888888@s.whatsapp.net', 'Outro');
    sql.prepare('INSERT INTO admins(jid) VALUES (?)').run(U);
  });
  scopes.run(B, () => {
    const row = sql.prepare('SELECT * FROM users WHERE jid=?').get(U);
    assert.equal(row.banned, 0);
    assert.equal(row.muted, 0);
    assert.equal(row.premium, 1);
    assert.equal(sql.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
    assert.ok(sql.prepare('SELECT jid FROM admins WHERE jid=?').get(U));
  });
});
test('isolamento persiste no mesmo SQLite ao reiniciar', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-isolation-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'data.db');
  let db = new Database(file);
  seed(db);
  let sql = createScopedDatabase(db);
  scopes.run(A, () => sql.prepare('UPDATE users SET gold=123 WHERE jid=?').run(U));
  db.close();
  db = new Database(file);
  t.after(() => db.close());
  runMigrations(db);
  sql = createScopedDatabase(db);
  scopes.run(A, () =>
    assert.equal(sql.prepare('SELECT gold FROM users WHERE jid=?').get(U).gold, 123),
  );
  scopes.run(B, () =>
    assert.equal(sql.prepare('SELECT gold FROM users WHERE jid=?').get(U).gold, 5000),
  );
});
test('contexto não vaza após erro e normaliza domínio antigo/dispositivo', async () => {
  await assert.rejects(
    scopes.run(A, async () => {
      await Promise.resolve();
      throw Error('falha');
    }),
  );
  assert.equal(scopes.current(), null);
  assert.equal(
    scopes.run('5511999999999:1@c.us', () => scopes.current()),
    U,
  );
  assert.notEqual(
    scopes.run(A, () => scopes.cacheKey('daily')),
    scopes.run(B, () => scopes.cacheKey('daily')),
  );
  assert.throws(() => scopes.run('../grupo', () => {}));
});
test('RP/Alcateia copiam moedas, família, clã, ranking e cooldown sem misturar transações', async (t) => {
  const { Store } = await import(
    pathToFileURL(path.join(__dirname, '../addons/alcateia/src/store.js')).href
  );
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-json-isolation-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'state.json');
  const legacy = new Store(file);
  await legacy.transactionGame((g) => {
    g.players[U] = { coins: 1000, wins: 4, lastTraining: 123 };
    g.clans.Lua = { members: [U], coins: 300 };
    g.rp.families.Lobo = { members: [U] };
    g.rateLimits[U] = [100];
  });
  // Simula dados da versão anterior, antes da criação do modelo imutável.
  delete legacy.data.gameSeed;
  delete legacy.data.games;
  legacy.save();
  const store = new Store(file);
  await Promise.all([
    store.scoped(A).transactionGame(async (g) => {
      await Promise.resolve();
      g.players[U].coins += 10;
      g.players[U].wins++;
      g.players[U].lastTraining = 456;
      g.clans.Lua.coins++;
      g.rp.families.Lobo.name = 'A';
      g.rateLimits[U].push(200);
    }),
    store.scoped(B).transactionGame((g) => {
      g.players[U].coins -= 20;
    }),
  ]);
  assert.equal(store.data.games[A].players[U].coins, 1010);
  assert.equal(store.data.games[B].players[U].coins, 980);
  assert.equal(store.data.games[B].players[U].lastTraining, 123);
  assert.equal(store.data.games[B].rp.families.Lobo.name, undefined);
  assert.deepEqual(store.data.games[B].rateLimits[U], [100]);
  await store.scoped(C).transactionGame((g) => assert.equal(g.players[U].coins, 1000));
  const restored = new Store(file);
  assert.equal(restored.data.games[A].players[U].wins, 5);
  assert.equal(restored.data.games[B].players[U].wins, 4);
});
test('backup inclui dados de todos os grupos e a cópia inicial', async (t) => {
  const { Store } = await import(
    pathToFileURL(path.join(__dirname, '../addons/alcateia/src/store.js')).href
  );
  const { BackupManager } = await import(
    pathToFileURL(path.join(__dirname, '../addons/alcateia/src/game/backup.js')).href
  );
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-backup-scoped-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const store = new Store(path.join(directory, 'state.json'));
  await store.scoped(A).transactionGame((g) => {
    g.players[U] = { coins: 10 };
  });
  const manager = new BackupManager({ store, directory: path.join(directory, 'backups') });
  await manager.create();
  const files = await fs.readdir(path.join(directory, 'backups'));
  const snapshot = JSON.parse(await fs.readFile(path.join(directory, 'backups', files[0]), 'utf8'));
  assert.equal(snapshot.data.games[A].players[U].coins, 10);
  assert.ok(snapshot.data.gameSeed);
});

test('cache de daily/escudo e antiflood não atravessam os grupos', async () => {
  const interval = global.setInterval;
  global.setInterval = (...args) => interval(...args).unref();
  const { checkRateLimit } = require('../src/middlewares/rateLimit');
  global.setInterval = interval;
  const cache = require('../src/utils/cache');
  await scopes.run(A, () => cache.set('daily_same-player', 123));
  assert.equal(await scopes.run(A, () => cache.get('daily_same-player')), 123);
  assert.equal(await scopes.run(B, () => cache.get('daily_same-player')), null);
  const user = 'isolation-cooldown-player';
  assert.ok(scopes.run(A, () => checkRateLimit(user)).allowed);
  assert.ok(!scopes.run(A, () => checkRateLimit(user)).allowed);
  assert.ok(scopes.run(B, () => checkRateLimit(user)).allowed);
});
test('falha de gravação do JSON não publica dados incompletos em outro grupo', async (t) => {
  const { Store } = await import(
    pathToFileURL(path.join(__dirname, '../addons/alcateia/src/store.js')).href
  );
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-scope-failure-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const store = new Store(path.join(directory, 'state.json'));
  await store.scoped(A).transactionGame((g) => {
    g.players[U] = { coins: 55 };
  });
  const save = store.save;
  store.save = () => {
    throw Error('disco indisponível');
  };
  await assert.rejects(
    store.scoped(B).transactionGame((g) => {
      g.players[U] = { coins: 99 };
    }),
  );
  assert.equal(store.data.games[A].players[U].coins, 55);
  assert.equal(store.data.games[B], undefined);
  store.save = save;
  await store.scoped(B).transactionGame((g) => {
    g.players[U] = { coins: 12 };
  });
  assert.equal(store.data.games[A].players[U].coins, 55);
});
}

// ── test/message-store.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { CacheMessageStore } = require('../src/utils/message-store');

const CHAT = '120363000000000000@g.us';
const OTHER_CHAT = '5511999999999@s.whatsapp.net';
const EVENTS = ['messages.upsert', 'messages.update', 'messages.delete'];

function message(id, jid = CHAT, extra = {}) {
  return { key: { remoteJid: jid, id, fromMe: false }, message: { conversation: `Mensagem ${id}` }, ...extra };
}

function fixture(options) {
  const emitter = new EventEmitter();
  const store = new CacheMessageStore(options);
  store.bind(emitter);
  return { emitter, store, upsert: (...messages) => emitter.emit('messages.upsert', { messages }) };
}

test('upsert preserva o WAMessage inteiro e loadMessage sempre retorna uma Promise', async () => {
  const f = fixture();
  const original = message('one', CHAT, { pushName: 'Lobo', messageTimestamp: 12345, participant: 'member@s.whatsapp.net' });
  f.upsert(original);

  const result = f.store.loadMessage(CHAT, 'one');
  assert.equal(result instanceof Promise, true);
  assert.deepEqual(await result, original);
  assert.equal(await f.store.loadMessage(CHAT, 'missing'), undefined);
});

test('mensagens com o mesmo ID permanecem separadas por chat', async () => {
  const f = fixture();
  const first = message('same', CHAT);
  const second = message('same', OTHER_CHAT, { pushName: 'Outro chat' });
  f.upsert(first, second);

  assert.deepEqual(await f.store.loadMessage(CHAT, 'same'), first);
  assert.deepEqual(await f.store.loadMessage(OTHER_CHAT, 'same'), second);
});

test('update faz merge simples, preserva a chave e ignora mensagens inexistentes', async () => {
  const f = fixture();
  const original = message('one', CHAT, { pushName: 'Lobo', status: 1 });
  f.upsert(original, message('one', OTHER_CHAT));
  const update = { status: 3, message: { conversation: 'Editada' }, key: { remoteJid: OTHER_CHAT, id: 'forged' } };
  f.emitter.emit('messages.update', [
    { key: original.key, update },
    { key: { remoteJid: CHAT, id: 'missing' }, update: { status: 4 } },
  ]);

  assert.deepEqual(await f.store.loadMessage(CHAT, 'one'), {
    ...original, status: 3, message: { conversation: 'Editada' },
  });
  assert.equal((await f.store.loadMessage(OTHER_CHAT, 'one')).status, undefined);
  assert.equal(await f.store.loadMessage(CHAT, 'missing'), undefined);
  assert.equal(await f.store.loadMessage(OTHER_CHAT, 'forged'), undefined);
});

test('delete por keys remove somente o par de chat e ID informado', async () => {
  const f = fixture();
  f.upsert(message('same', CHAT), message('same', OTHER_CHAT), message('keep', CHAT));
  f.emitter.emit('messages.delete', { keys: [{ remoteJid: CHAT, id: 'same' }] });

  assert.equal(await f.store.loadMessage(CHAT, 'same'), undefined);
  assert.ok(await f.store.loadMessage(OTHER_CHAT, 'same'));
  assert.ok(await f.store.loadMessage(CHAT, 'keep'));
});

test('delete com all remove somente o chat indicado e rejeita jid inválido', async () => {
  const f = fixture();
  f.upsert(message('one'), message('two'), message('one', OTHER_CHAT));
  f.emitter.emit('messages.delete', { all: true });
  assert.ok(await f.store.loadMessage(CHAT, 'one'));

  f.emitter.emit('messages.delete', { jid: CHAT, all: true });
  assert.equal(await f.store.loadMessage(CHAT, 'one'), undefined);
  assert.equal(await f.store.loadMessage(CHAT, 'two'), undefined);
  assert.ok(await f.store.loadMessage(OTHER_CHAT, 'one'));
});

test('TTL expira no limite e updates não ressuscitam mensagens expiradas', async () => {
  let now = 1000;
  const f = fixture({ ttlMs: 100, now: () => now });
  f.upsert(message('one'));
  now = 1099;
  assert.ok(await f.store.loadMessage(CHAT, 'one'));
  now = 1100;
  f.emitter.emit('messages.update', [{ key: { remoteJid: CHAT, id: 'one' }, update: { status: 3 } }]);
  assert.equal(await f.store.loadMessage(CHAT, 'one'), undefined);
});

test('TTL de dez minutos é padrão e uma atualização renova o prazo', async () => {
  let now = 0;
  const f = fixture({ now: () => now });
  f.upsert(message('one'));
  now = 599_999;
  assert.ok(await f.store.loadMessage(CHAT, 'one'));
  f.emitter.emit('messages.update', [{ key: { remoteJid: CHAT, id: 'one' }, update: { status: 3 } }]);
  now = 600_000;
  assert.ok(await f.store.loadMessage(CHAT, 'one'));
  now = 1_199_999;
  assert.equal(await f.store.loadMessage(CHAT, 'one'), undefined);
});

test('limite global remove a entrada mais antiga e preserva chats com IDs iguais', async () => {
  const f = fixture({ maxMessages: 2 });
  f.upsert(message('same', CHAT), message('same', OTHER_CHAT), message('new', CHAT));

  assert.equal(await f.store.loadMessage(CHAT, 'same'), undefined);
  assert.ok(await f.store.loadMessage(OTHER_CHAT, 'same'));
  assert.ok(await f.store.loadMessage(CHAT, 'new'));
});

test('limite padrão guarda no máximo mil mensagens', async () => {
  const f = fixture();
  f.upsert(...Array.from({ length: 1001 }, (_, index) => message(String(index))));

  assert.equal(await f.store.loadMessage(CHAT, '0'), undefined);
  assert.ok(await f.store.loadMessage(CHAT, '1'));
  assert.ok(await f.store.loadMessage(CHAT, '1000'));
});

test('prune remove entradas expiradas antes de aplicar o limite', async () => {
  let now = 0;
  const f = fixture({ maxMessages: 2, ttlMs: 100, now: () => now });
  f.upsert(message('old', CHAT));
  now = 50;
  f.upsert(message('same', OTHER_CHAT));
  now = 100;
  f.upsert(message('same', CHAT));

  assert.equal(await f.store.loadMessage(CHAT, 'old'), undefined);
  assert.ok(await f.store.loadMessage(OTHER_CHAT, 'same'));
  assert.ok(await f.store.loadMessage(CHAT, 'same'));
});

test('novo bind desregistra os listeners anteriores e rebind não duplica listeners', async () => {
  const f = fixture();
  f.store.bind(f.emitter);
  for (const event of EVENTS) assert.equal(f.emitter.listenerCount(event), 1);

  const next = new EventEmitter();
  f.store.bind(next);
  for (const event of EVENTS) {
    assert.equal(f.emitter.listenerCount(event), 0);
    assert.equal(next.listenerCount(event), 1);
  }
  f.upsert(message('old-emitter'));
  next.emit('messages.upsert', { messages: [message('new-emitter')] });
  assert.equal(await f.store.loadMessage(CHAT, 'old-emitter'), undefined);
  assert.ok(await f.store.loadMessage(CHAT, 'new-emitter'));
});

test('unbind também aceita emitter com removeListener e destroy limpa cache e listeners', async () => {
  const emitter = new EventEmitter();
  emitter.off = undefined;
  const store = new CacheMessageStore();
  store.bind(emitter);
  emitter.emit('messages.upsert', { messages: [message('one')] });
  store.destroy();

  for (const event of EVENTS) assert.equal(emitter.listenerCount(event), 0);
  assert.equal(await store.loadMessage(CHAT, 'one'), undefined);
  store.destroy();
});

test('eventos e chaves inválidos são ignorados sem impedir entradas válidas', async () => {
  const f = fixture();
  for (const payload of [undefined, null, {}, { messages: 'invalid' }]) f.emitter.emit('messages.upsert', payload);
  f.upsert(null, {}, { key: { id: 'one' } }, { key: { remoteJid: CHAT, id: 1 } },
    { key: { remoteJid: ' ', id: 'one' } }, message('one'));
  f.emitter.emit('messages.update', [null, {}, { key: { id: 'one' }, update: { status: 5 } },
    { key: { remoteJid: CHAT, id: 'one' }, update: null }]);
  f.emitter.emit('messages.delete', { keys: [null, {}, { id: 'one' }, { remoteJid: CHAT, id: 1 }] });

  assert.ok(await f.store.loadMessage(CHAT, 'one'));
  assert.equal(await f.store.loadMessage(undefined, 'one'), undefined);
  assert.equal(await f.store.loadMessage(CHAT, ' '), undefined);
});

test('clear remove mensagens sem desconectar os listeners', async () => {
  const f = fixture();
  f.upsert(message('one'));
  f.store.clear();
  assert.equal(await f.store.loadMessage(CHAT, 'one'), undefined);
  f.upsert(message('two'));
  assert.ok(await f.store.loadMessage(CHAT, 'two'));
});
}

// ── test/blacklist-flow.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{

// Fluxo completo da lista negra pelo caminho real de mensagens e de entrada no grupo (com banco temporário).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');

test('!ln pelo fluxo real: remove, bloqueia comandos, barra a volta sem boas-vindas e libera com remover', async t => {
  const project = path.resolve(__dirname, '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-ln-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(project, 'src'), path.join(root, 'src'), { recursive: true, filter: name => path.basename(name) !== 'assets' });
  for (const name of ['addons', 'node_modules', 'package.json']) fs.symlinkSync(path.join(project, name), path.join(root, name));
  const load = createRequire(path.join(root, 'package.json'));
  const group = '12030001@g.us', other = '12030002@g.us';
  const ownerNumber = '5511990000011', owner = ownerNumber + '@s.whatsapp.net';
  const member = '5511990000012@s.whatsapp.net', admin = '5511990000013@s.whatsapp.net';
  const bot = '5511990000014@s.whatsapp.net', guest = '5511990000015@s.whatsapp.net';
  for (const [key, value] of Object.entries({ BOT_OWNER: ownerNumber, PREFIX: '#', CMD_COOLDOWN_MS: '1' })) {
    const prior = process.env[key];
    process.env[key] = value;
    t.after(() => { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; });
  }
  const members = { [group]: [owner, member, admin, bot], [other]: [owner, member, bot] };
  const sent = [], removals = [];
  const sock = {
    user: { id: bot },
    groupMetadata: async id => ({ id, subject: 'Grupo', owner, participants: (members[id] || []).map(jid => ({ id: jid, admin: jid === bot || jid === admin ? 'admin' : jid === owner ? 'superadmin' : null })) }),
    groupParticipantsUpdate: async (id, ids, action) => {
      removals.push({ id, ids, action });
      if (action === 'remove') members[id] = members[id].filter(jid => !ids.includes(jid));
      return ids.map(jid => ({ jid, status: '200' }));
    },
    onWhatsApp: async (...numbers) => numbers.filter(n => [member, guest].includes(n + '@s.whatsapp.net')).map(n => ({ jid: n + '@s.whatsapp.net', exists: true })),
    sendMessage: async (jid, content) => { sent.push({ jid, ...content }); return { key: { id: 'sent-' + sent.length } }; },
  };
  load('./src/handlers/commands').loadAllCommands();
  const { handleMessage } = load('./src/handlers/message');
  const { handleGroupParticipantsUpdate } = load('./src/handlers/groupEvents');
  const api = load('./src/utils/database');
  t.after(() => api.db.close());
  let id = 0;
  const send = async (chat, participant, body, mentions = []) => {
    // Acima do limite da LOBO SECURITY (3 comandos de administração a cada 10 s) só com espera real; o teste usa poucos.
    await new Promise(resolve => setTimeout(resolve, 2));
    const start = sent.length;
    const message = mentions.length ? { extendedTextMessage: { text: body, contextInfo: { mentionedJid: mentions } } } : { conversation: body };
    await handleMessage(sock, { key: { id: 'ln-' + ++id, remoteJid: chat, participant }, message, pushName: 'Jogador' });
    await load('./src/ui/reactions').reactions.drain();
    return sent.slice(start);
  };
  const join = async (chat, jid) => {
    members[chat].push(jid);
    const start = sent.length;
    await handleGroupParticipantsUpdate(sock, { id: chat, action: 'add', participants: [jid] });
    return sent.slice(start);
  };
  const text = messages => messages.map(m => m.text || m.caption || '').join('\n');
  const profile = (chat, jid) => load('./src/isolation/context').run(chat, () => api.getUser(jid));

  // Membro comum não pode usar.
  assert.doesNotMatch(text(await send(group, member, '#ln @adm', [admin])), /entrou na lista negra/);
  assert.ok(members[group].includes(admin));

  // Administrador coloca o membro na lista negra pela menção.
  const added = text(await send(group, admin, '#ln @membro', [member]));
  assert.match(added, /entrou na lista negra/);
  assert.deepEqual(removals.at(-1), { id: group, ids: [member], action: 'remove' });
  assert.equal(members[group].includes(member), false);
  assert.equal(profile(group, member).banned, 1);

  // A saída de quem está na lista negra não gera mensagem de despedida.
  const before = sent.length;
  await handleGroupParticipantsUpdate(sock, { id: group, action: 'remove', participants: [member] });
  assert.equal(sent.length, before);

  // Voltou pelo link: removido de novo, sem boas-vindas e sem bônus de entrada.
  const gold = profile(group, member).gold;
  const back = await join(group, member);
  assert.equal(members[group].includes(member), false);
  assert.match(text(back), /removido automaticamente/);
  assert.doesNotMatch(text(back), /bem-vind/i);
  assert.equal(profile(group, member).gold, gold);

  // Se a remoção automática falhar no meio (erro do WhatsApp), quem está na lista também não ganha boas-vindas nem bônus.
  const permissions = load('./src/security/groups/service').security().permissions, original = permissions.context;
  permissions.context = async () => { throw Error('WhatsApp indisponível'); };
  const failed = await join(group, member);
  permissions.context = original;
  assert.doesNotMatch(text(failed), /BEM-VINDO/);
  assert.equal(profile(group, member).gold, gold);
  members[group] = members[group].filter(jid => jid !== member);

  // Outra pessoa entra normalmente (controle): recebe boas-vindas.
  const welcome = await join(group, guest);
  assert.ok(members[group].includes(guest));
  assert.doesNotMatch(text(welcome), /LISTA NEGRA/);
  assert.match(text(welcome), /BEM-VINDO/, 'quem não está na lista recebe a mensagem de entrada');

  // A saída de quem não está na lista segue com a despedida (controle).
  members[group] = members[group].filter(jid => jid !== guest);
  const bye = sent.length;
  await handleGroupParticipantsUpdate(sock, { id: group, action: 'remove', participants: [guest] });
  assert.match(text(sent.slice(bye)), /SAÍDA DA ALCATEIA/, 'quem não está na lista recebe a despedida');
  members[group].push(guest);

  // Outro grupo não é afetado.
  assert.equal(profile(other, member)?.banned ?? 0, 0);
  const otherJoin = await join(other, guest);
  assert.doesNotMatch(text(otherJoin), /LISTA NEGRA/);

  // Tirar da lista libera os comandos e a volta ao grupo.
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.match(text(await send(group, owner, '#ln remover 1')), /SAIU DA LISTA NEGRA/);
  assert.equal(profile(group, member).banned, 0);
  const again = await join(group, member);
  assert.ok(members[group].includes(member));
  assert.doesNotMatch(text(again), /LISTA NEGRA/);
});
}

// ── test/scheduler.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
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

test('sem licença ativa nada agendado sai; o lembrete espera e sai quando a licença volta', async t => {
  const w = world(t);
  let licensed = false;
  const scheduler = w.make({ licensed: () => licensed });
  scheduler.attach(w.sock); scheduler.start();
  scheduler.add({ chat: GROUP, kind: 'lembrete', at: T0 + 30 * MIN, text: 'beber água', createdBy: ANA });
  scheduler.add({ chat: OTHER, kind: 'mensagem', cron: '0 11 * * *', text: 'Bom dia, matilha!', createdBy: BIA });
  await w.advance(2 * HOUR);
  assert.equal(w.sent.length, 0, 'nem o lembrete nem a mensagem repetida saem sem licença');
  assert.equal(scheduler.list(GROUP).length, 1, 'o lembrete continua ativo, como com o bot fora do ar');
  assert.equal(scheduler.list(OTHER).length, 1, 'a repetição continua ativa para o próximo horário');
  licensed = true;
  await w.advance(LIMITS.retry);
  assert.equal(w.sent.length, 1, 'com a licença de volta, o lembrete atrasado sai uma vez');
  assert.match(w.sent[0].message.text, /beber água/); assert.match(w.sent[0].message.text, /ATRASADO/);
  // Com a licença vencida por mais de 24 h, o lembrete é dado como perdido (como com o bot fora do ar).
  licensed = false;
  scheduler.add({ chat: GROUP, kind: 'lembrete', at: w.clock.now + 10 * MIN, text: 'perdido', createdBy: ANA });
  await w.advance(LIMITS.lateGrace + 20 * MIN);
  licensed = true;
  await w.advance(DAY);
  assert.ok(!w.sent.some(entry => /perdido/.test(entry.message.text)), 'atraso grande não é enviado');
  assert.ok(w.sent.some(entry => entry.chat === OTHER && /Bom dia, matilha!/.test(entry.message.text)), 'a repetição volta no horário seguinte');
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

test('automações pausadas (!automacoes pausar): repetição não sai, mas segue armada; lembrete pessoal sai', async t => {
  const w = world(t);
  let paused = true;
  const s = w.make({ paused: chat => paused && chat === GROUP }); s.attach(w.sock); s.start();
  s.add({ chat: GROUP, kind: 'mensagem', cron: '0 8 * * *', text: 'Bom dia, matilha!', createdBy: BIA });
  s.add({ chat: GROUP, kind: 'lembrete', at: T0 + HOUR, text: 'remédio', createdBy: ANA });
  await w.advance(DAY);
  assert.equal(w.sent.length, 1); assert.match(w.sent[0].message.text, /remédio/);
  assert.equal(s.list(GROUP).length, 1, 'a repetição continua ativa');
  paused = false;
  await w.advance(DAY);
  assert.equal(w.sent.length, 2); assert.match(w.sent[1].message.text, /Bom dia, matilha!/);
});
}

// ── saída do grupo: despedida x aviso de remoção ── (bloco novo; fica aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');

test('saída do grupo: removido por admin ou pelo bot recebe o aviso de remoção; quem sai sozinho (ou sem autor) recebe a despedida', async t => {
  const project = path.resolve(__dirname, '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-saida-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(project, 'src'), path.join(root, 'src'), { recursive: true, filter: name => path.basename(name) !== 'assets' });
  // Das imagens, só a da despedida: o aviso de remoção usa a mesma.
  const image = path.join(root, 'src', 'assets', 'despedida.jpg');
  fs.mkdirSync(path.dirname(image));
  fs.copyFileSync(path.join(project, 'src', 'assets', 'despedida.jpg'), image);
  for (const name of ['addons', 'node_modules', 'package.json']) fs.symlinkSync(path.join(project, name), path.join(root, name));
  const load = createRequire(path.join(root, 'package.json'));
  const group = '12030021@g.us';
  const admin = '5511990000023@s.whatsapp.net', adminLid = '77000023@lid', bot = '5511990000024@s.whatsapp.net';
  const member = '5511990000021@s.whatsapp.net', phone = '5511990000022@s.whatsapp.net', lid = '77000022@lid';
  const sent = [];
  let imageFails = false;
  const sock = {
    user: { id: bot },
    groupMetadata: async id => ({ id, subject: 'Grupo', participants: [] }),
    sendMessage: async (jid, content) => {
      if (imageFails && content.image) throw Error('imagem indisponível');
      sent.push({ jid, ...content });
      return { key: { id: 'sent-' + sent.length } };
    },
  };
  const { handleGroupParticipantsUpdate } = load('./src/handlers/groupEvents');
  const api = load('./src/utils/database');
  t.after(() => api.db.close());
  const leave = async update => {
    const start = sent.length;
    await handleGroupParticipantsUpdate(sock, { id: group, action: 'remove', ...update });
    // Uma volta no laço de eventos: o arquivo de log abre depois, e a pasta temporária some no fim do teste.
    await new Promise(resolve => setImmediate(resolve));
    return sent.slice(start);
  };
  const text = messages => messages.map(m => m.text || m.caption || '').join('\n');

  // Removido por outra pessoa (admin ou o próprio bot, por telefone ou LID): aviso de remoção e nada da despedida.
  for (const update of [
    { author: admin, participants: [member] },
    { author: bot, participants: [member] },
    { author: adminLid, authorPn: admin, participants: [{ id: lid, phoneNumber: phone }] },
  ]) {
    const messages = await leave(update);
    assert.equal(messages.length, 1, JSON.stringify(update));
    assert.match(text(messages), /REMOVIDO DA ALCATEIA/, JSON.stringify(update));
    assert.doesNotMatch(text(messages), /SAÍDA DA ALCATEIA/, JSON.stringify(update));
  }

  // Mesma imagem da despedida, com a menção de quem saiu.
  const kicked = await leave({ author: admin, participants: [member] });
  assert.ok(fs.readFileSync(image).equals(kicked[0].image), 'mesma imagem da despedida');
  assert.match(kicked[0].caption, /@5511990000021 foi removido\(a\) do grupo\./);
  assert.deepEqual(kicked[0].mentions, [member]);

  // Participante como objeto da Baileys 7 (id em LID): o texto mostra o telefone e a menção usa o id.
  const byLid = await leave({ author: bot, participants: [{ id: lid, phoneNumber: phone }] });
  assert.match(byLid[0].caption, /@5511990000022 foi removido\(a\) do grupo\./);
  assert.deepEqual(byLid[0].mentions, [lid]);

  // Se a imagem falhar, cai para texto do mesmo jeito.
  imageFails = true;
  const fallback = await leave({ author: admin, participants: [member] });
  imageFails = false;
  assert.equal(fallback.length, 1);
  assert.ok(!fallback[0].image, 'sem imagem no envio de texto');
  assert.match(fallback[0].text, /REMOVIDO DA ALCATEIA/);
  assert.deepEqual(fallback[0].mentions, [member]);

  // Saiu sozinho: algum identificador de quem fez (author ou authorPn) é da própria pessoa.
  for (const update of [
    { author: member, participants: [member] },
    { author: lid, authorPn: phone, participants: [{ id: phone }] }, // autor em LID; o authorPn é o telefone da pessoa
    { author: phone, participants: [{ id: lid, phoneNumber: phone }] }, // autor pelo telefone; participante em LID
    { author: lid, participants: [{ id: phone, lid }] }, // participante pelo telefone, com o LID junto
    { author: '5511990000021:7@s.whatsapp.net', participants: [member] }, // autor com o número do aparelho
    { participants: [member] }, // evento sem autor: despedida, como antes
  ]) {
    const messages = await leave(update);
    assert.equal(messages.length, 1, JSON.stringify(update));
    assert.match(text(messages), /SAÍDA DA ALCATEIA/, JSON.stringify(update));
    assert.doesNotMatch(text(messages), /REMOVIDO DA ALCATEIA/, JSON.stringify(update));
  }

  // Lista negra: quem está nela continua sem mensagem nenhuma, mesmo removido pelo bot.
  const listed = '5511990000029@s.whatsapp.net';
  load('./src/security/blacklist').createBlacklist(api.db).add(group, listed, [], admin);
  assert.equal((await leave({ author: bot, participants: [listed] })).length, 0, 'lista negra sem mensagem');

  // Despedida desligada: nem despedida nem aviso de remoção. (Conta as mensagens: comparar com a imagem junto pesa demais quando falha.)
  await load('./src/activations/manager').manager.disableFeature(group, 'despedida', { actor: { owner: true } });
  for (const update of [{ author: admin, participants: [member] }, { author: member, participants: [member] }, { participants: [member] }])
    assert.equal((await leave(update)).length, 0, JSON.stringify(update));
});
}
