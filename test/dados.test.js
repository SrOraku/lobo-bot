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
