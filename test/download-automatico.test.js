'use strict';
// Junção de arquivos de teste pequenos (download automático e capa padrão do menu).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/auto-download.test.js ──
{
const {test}=require('node:test');const assert=require('node:assert/strict');
const {detectSocialLink,createAutoDownload}=require('../src/handlers/autoDownload');
const links=[
 ['https://www.instagram.com/reel/ABC/','instagram'],['https://www.facebook.com/watch/?v=123','face_video'],
 ['https://vm.tiktok.com/ABC/','tiktok_video'],['https://s.kwai.app/s/ABC','kwai'],
 ['https://www.threads.net/@user/post/ABC','threads'],['https://x.com/user/status/123','twitter_video'],
 ['https://youtu.be/abcd','play_video'],['https://open.spotify.com/track/123','spotify'],
 ['https://soundcloud.com/artist/song','soundcloud'],['https://ifunny.co/video/123','ifunny'],
];
test('detects supported social networks by exact hostname without pretending to support other sites',()=>{
 for(const [url,command]of links)assert.equal(detectSocialLink('Confira '+url)?.definition.name,command);
 assert.equal(detectSocialLink('www.instagram.com/reel/ABC/')?.definition.name,'instagram');
 assert.equal(detectSocialLink('kwai.com/d/abc')?.definition.name,'kwai');
 for(const url of ['https://instagram.com.evil.test/reel/ABC','https://evil.test/?url=https%3A%2F%2Finstagram.com','https://www.instagram.com/user','https://youtube.com/@channel','https://pinterest.com/pin/123','http://127.0.0.1/video','file:///etc/passwd','https://user:secret@instagram.com/reel/abc'])assert.equal(detectSocialLink(url),null,url);
});
function fixture() {
 let clock=0,on=new Set(['123@g.us','456@g.us']),active=true,configured=true;const calls=[];
 const service=createAutoDownload({now:()=>clock,enabled:jid=>on.has(jid),active:()=>active,configured:()=>configured,prefix:()=> '!',dispatch:async(sock,ctx,def)=>{calls.push({ctx,def});return {ok:true,mediaCount:1};}});
 const ctx={jid:'123@g.us',sender:'1@s.whatsapp.net',isGroup:true,body:links[0][0],user:{}};
 const msg=id=>({key:{id}});return {service,calls,ctx,msg,setClock:value=>clock=value,setOn:value=>on=value,setActive:value=>active=value,setConfigured:value=>configured=value};
}
test('automatic download needs active group setting and API key and ignores own, muted and command messages',async()=>{
 const f=fixture(),run=(id,ctx=f.ctx,msg=f.msg(id))=>f.service.handle({},msg,ctx);
 f.setOn(new Set());assert.equal(await run('off'),false);f.setOn(new Set([f.ctx.jid]));
 f.setConfigured(false);assert.equal(await run('key'),true);assert.equal(f.calls.length,0);f.setConfigured(true);
 f.setActive(false);assert.equal(await run('paused'),false);f.setActive(true);
 assert.equal(await run('muted',{...f.ctx,user:{muted:1}}),false);
 assert.equal(await run('command',{...f.ctx,body:'!play '+links[0][0]}),false);
 assert.equal(await run('own',f.ctx,{key:{id:'own',fromMe:true}}),false);
 assert.equal(await run('private',{...f.ctx,isGroup:false,jid:'1@s.whatsapp.net'}),false);
 assert.equal(await run('ok'),true);assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].ctx.args,[links[0][0]]);
});
test('dedup, limits and group isolation avoid repeated API usage',async()=>{
 const f=fixture();await f.service.handle({},f.msg('a'),f.ctx);assert.equal(await f.service.handle({},f.msg('b'),f.ctx),true);assert.equal(f.calls.length,1);
 assert.equal(await f.service.handle({},f.msg('a'),{...f.ctx,jid:'456@g.us'}),true);
 f.setClock(31000);assert.equal(await f.service.handle({},f.msg('a'),f.ctx),true);assert.equal(f.calls.length,2);
 assert.equal(await f.service.handle({},f.msg('c'),f.ctx),true);assert.equal(f.calls.length,3);
 f.setClock(16*60000);await f.service.handle({},f.msg('d'),f.ctx);assert.ok(f.service.entries.size<=3);
});
test('one message with multiple links triggers only the first supported download',async()=>{
 const f=fixture();await f.service.handle({},f.msg('a'),{...f.ctx,body:links[0][0]+' '+links[1][0]});assert.equal(f.calls.length,1);assert.equal(f.calls[0].def.name,'instagram');
});
test('activation number uses shared manager, confirms 1, cancels 2 and persists only selected group',async t=>{
 const Database=require('better-sqlite3'),{runMigrations}=require('../src/config/migrations'),{createPolicyStore}=require('../src/activations/store'),{createInteraction}=require('../src/activations/interaction');
 const db=new Database(':memory:');t.after(()=>db.close());runMigrations(db);const store=createPolicyStore(db);
 const ui=createInteraction({store,resolveActor:async()=>({admin:true,botAdmin:false,phone:'admin'})});
 const rows=require('../src/activations/registry').list().filter(f=>f.source!=='sector'),number=rows.findIndex(f=>f.id==='autodownload')+1;
 assert.equal(rows[number-1].default,false);assert.equal(rows[number-1].bulkSafe,false);
 const sent=[],sock={sendMessage:async(jid,data)=>sent.push(data.text)},ctx={jid:'123@g.us',sender:'1@s.whatsapp.net',msg:{key:{id:'open'}}};
 ui.open(ctx);ctx.msg.key.id='select';await ui.handle(sock,ctx,String(number));assert.ok(sent.at(-1).includes('`1` — *SIM*'));
 ctx.msg.key.id='cancel';await ui.handle(sock,ctx,'2');assert.equal(store.get(ctx.jid).features.autodownload,false);
 ui.open(ctx);ctx.msg.key.id='select2';await ui.handle(sock,ctx,String(number));ctx.msg.key.id='yes';await ui.handle(sock,ctx,'1');
 assert.equal(store.get(ctx.jid).features.autodownload,true);assert.equal(store.get('456@g.us').features.autodownload,false);
 assert.equal(createPolicyStore(db).get(ctx.jid).features.autodownload,true);
});
test('message pipeline applies protection before automatic downloads and keeps prefixed commands separate',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),module={exports:{}},calls=[];let blocked=true;
 const replacements={
  '../activations/policy':require('../src/activations/policy'),
  '../activations/store':{getStore:()=>({isBotEnabled:()=>true})},
  '../automation/anti-pv':{createAntiPV:()=>({handle:async()=>false})},'../games/gartic':{gartic:()=>({guess:async()=>null})},'../progression/service':{progression:()=>({touch(){},refresh:()=>[]})},
  '../economy/health':{economyHealth:()=>({snapshot(){}})},
  '../services/universal-currency':{linkMessageWallet:async()=>{}},
  dotenv:{config(){}},'../utils/helpers':{cleanJid:j=>j,getNumber:j=>j.split('@')[0],PREFIX:'!',logger:{error(){}},BOT_NAME:'Lobo'},
  '../utils/database':{upsertUser(){},getUser:()=>({}),upsertActivity(){},upsertGroup(){},getGroup:()=>({name:'Grupo de teste'})},
  '../core/eventBus':{bus:{emit(){}},EVENTS:{}},'../core/commandRegistry':{execute:async(_name,_sock,ctx)=>{calls.push('command');assert.equal(ctx.groupName,'Grupo de teste');}},
  './protection':{handleProtection:async()=>{calls.push('protection');return blocked;}},
  './autoReply':{handleAutoReply:async()=>calls.push('reply')},'./xp':{handleXP:async()=>{}},
  './autoDownload':{handleAutoDownload:async()=>{calls.push('download');return true;}},
  './sticker-automation':{handleStickerAutomation:async()=>false},
  '../isolation/context':{run:(jid,callback)=>callback()},
  // Cache de nomes vazio: o nome do grupo vem do banco ('Grupo de teste').
  '../utils/group-names':{groupNames:{nameOf:()=>null,lookup(){}}},
 };
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/handlers/message.js'),'utf8'),{module,require:name=>{if(!replacements[name])throw Error(name);return replacements[name];}});
 const msg={key:{remoteJid:'123@g.us',participant:'1@s.whatsapp.net',id:'msg'},message:{conversation:links[0][0]}};
 await module.exports.handleMessage({},msg);assert.deepEqual(calls,['protection']);
 blocked=false;calls.length=0;await module.exports.handleMessage({},msg);assert.deepEqual(calls,['protection','download']);
 calls.length=0;await module.exports.handleMessage({},{...msg,message:{conversation:'!play vídeo'}});assert.deepEqual(calls,['protection','command']);
});
test('queued download is skipped if the feature was disabled while waiting',async()=>{
 let calls=0;const handler=require('../src/integrations/bronxys/handler').queuedHandler(require('../src/integrations/bronxys/catalog').definitions.find(d=>d.name==='play'),{shouldRun:()=>false,client:{configured:()=>{calls++;return true;}}});
 await handler({sendMessage:async()=>calls++},{jid:'123@g.us',args:['música'],msg:{}});assert.equal(calls,0);
});
}

// ── test/auto-download-reliability.test.js ──
{
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {detectSocialLink,createAutoDownload}=require('../src/handlers/autoDownload');

test('shared and formatted links arrive at the provider without WhatsApp markup or invisible suffixes',()=>{
 for(const [body,url,name]of [
  ['*https://www.instagram.com/share/reel/ABC/*','https://www.instagram.com/share/reel/ABC/','instagram'],
  ['_https://www.instagram.com/share/p/ABC/_','https://www.instagram.com/share/p/ABC/','instagram'],
  ['Veja (*https://x.com/user/status/123*).','https://x.com/user/status/123','twitter_video'],
  ['https://youtu.be/jNQXAC9IVRw\u200e','https://youtu.be/jNQXAC9IVRw','play_video'],
  ['www.instagram.com/reel/ABC/\u2069','https://www.instagram.com/reel/ABC/','instagram'],
  ['https://spotify.link/ABC','https://spotify.link/ABC','spotify'],
  ['https://www.facebook.com/share/v/ABC/','https://www.facebook.com/share/v/ABC/','face_video'],
  ['https://www.tiktok.com/@user/photo/123','https://www.tiktok.com/@user/photo/123','tiktok_video'],
  ['https://www.tiktok.com/t/ABC/','https://www.tiktok.com/t/ABC/','tiktok_video'],
  ['https://open.spotify.com/intl-pt/track/ABC?si=original','https://open.spotify.com/intl-pt/track/ABC?si=original','spotify'],
  ['Link:https://youtu.be/jNQXAC9IVRw','https://youtu.be/jNQXAC9IVRw','play_video'],
 ]){const result=detectSocialLink(body);assert.equal(result?.url,url,body);assert.equal(result.definition.name,name);}
});

test('profiles, embedded URLs, unsupported schemes and disguised domains never consume a paid download',()=>{
 for(const body of [
  'https://www.tiktok.com/@profile','https://soundcloud.com/artist','https://www.facebook.com/profile.php?id=123',
  'https://instagram.com.evil.test/reel/abc','https://user:password@instagram.com/reel/abc','ftp://instagram.com/reel/abc',
  'https://evil.test/?u=instagram.com/reel/abc','https://evil.test/instagram.com/reel/abc','test@instagram.com/reel/abc',
  'https://www.youtube.com/@channel','https://www.instagram.com/profile','https://www.facebook.com/watch/','https://www.facebook.com/reel/',
 ])assert.equal(detectSocialLink(body),null,body);
});

function fixture(){
 let time=0,key=true,outcome={ok:true,mediaCount:1},calls=0;
 const sent=[],ctx={jid:'123@g.us',sender:'1@s.whatsapp.net',isGroup:true,body:'https://www.instagram.com/reel/ABC/',user:{}};
 const msg=id=>({key:{id,remoteJid:ctx.jid,participant:ctx.sender}});
 const sock={sendMessage:async(jid,payload,options)=>sent.push({jid,payload,options})};
 const service=createAutoDownload({now:()=>time,enabled:()=>true,active:()=>true,configured:()=>{if(key instanceof Error)throw key;return key;},prefix:()=> '!',dispatch:async()=>{calls++;if(outcome instanceof Error)throw outcome;return outcome;}});
 return {service,sent,ctx,msg,sock,run:id=>service.handle(sock,msg(id),ctx),setTime:value=>time=value,setKey:value=>key=value,setOutcome:value=>outcome=value,calls:()=>calls};
}

test('missing/unreadable key is explained once per minute without provider calls or secret leakage',async()=>{
 const f=fixture();f.setKey(false);
 await f.run('a');await f.run('b');
 assert.equal(f.calls(),0);assert.equal(f.sent.length,1);assert.match(f.sent[0].payload.text,/apibronxys status/);
 f.setTime(61000);f.setKey(Error('private-secret-fixture'));await f.run('c');
 assert.equal(f.sent.length,2);assert.match(f.sent[1].payload.text,/configuração privada/);
 assert.ok(!JSON.stringify(f.sent).includes('private-secret-fixture'));
 f.setKey(true);await f.run('d');assert.equal(f.calls(),1);
});

test('cooldown drops are visible, rate limited and never dispatch a second job early',async()=>{
 const f=fixture();await f.run('a');await f.run('b');await f.run('c');
 assert.equal(f.calls(),1);const notices=f.sent.filter(item=>item.payload.text);assert.equal(notices.length,1);assert.match(notices[0].payload.text,/30 segundos/);
 f.setTime(31000);await f.run('d');assert.equal(f.calls(),2);
 assert.deepEqual(f.sent.filter(item=>item.payload.react).map(item=>item.payload.react.text),['⏳','✅','⏳','✅']);
});

test('failed jobs can be retried after backoff while successful and partially delivered posts stay deduplicated',async()=>{
 for(const outcome of [{ok:false,mediaCount:0,code:'BRONXYS_QUEUE'},Error('secret-error-fixture')]){
  const f=fixture();f.setOutcome(outcome);await f.run('a');await f.run('a');assert.equal(f.calls(),1);
  assert.ok(!JSON.stringify(f.sent).includes('secret-error-fixture'));
  assert.ok(!f.sent.some(item=>item.payload.react?.text==='✅'));
  f.setTime(31000);f.setOutcome({ok:true,mediaCount:1});await f.run('a');assert.equal(f.calls(),2);
  f.setTime(62000);await f.run('a');assert.equal(f.calls(),2);
 }
 const partial=fixture();partial.setOutcome({ok:false,mediaCount:1,code:'BRONXYS_AUTH'});await partial.run('a');
 partial.setTime(31000);await partial.run('a');assert.equal(partial.calls(),1);
});

test('an empty/unknown download result never produces a success reaction',async()=>{
 for(const result of [undefined,true,{ok:true,mediaCount:0}]){
  const f=fixture();f.setOutcome(result);await f.run('a');
  assert.ok(!f.sent.some(item=>item.payload.react?.text==='✅'));
  assert.ok(f.sent.some(item=>item.payload.text?.includes('não confirmou')));
 }
});

test('unresponsive optional reactions and notices do not trap automatic processing',async()=>{
 const f=fixture();
 const handled=await f.service.handle({sendMessage:()=>new Promise(()=>{})},f.msg('a'),f.ctx);
 assert.equal(handled,true);assert.equal(f.calls(),1);
 f.setKey(false);
 assert.equal(await f.service.handle({sendMessage:()=>new Promise(()=>{})},f.msg('b'),f.ctx),true);
});
}

// ── test/default-menu-cover.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { sendMenu } = require('../src/menus/media');

test('default animation accompanies the main menu; submenus and removal remain in text', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-default-cover-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const defaultFile = path.join(directory, 'cover.mp4');
  await fs.writeFile(defaultFile, 'animation');
  const messages = [], sock = { sendMessage: async (jid, payload) => messages.push(payload) };
  const ctx = { jid: '123@g.us', args: [] };
  const options = { getMedia: () => null, useDefault: () => true, defaultFile, directory };

  await sendMenu(sock, ctx, 'main', options);
  assert.deepEqual(messages[0], { video: Buffer.from('animation'), gifPlayback: true, mimetype: 'video/mp4', caption: 'main' });
  await sendMenu(sock, { ...ctx, args: ['jogos'] }, 'games', options);
  assert.deepEqual(messages[1], { text: 'games' });
  await sendMenu(sock, ctx, 'removed', { ...options, useDefault: () => false });
  assert.deepEqual(messages[2], { text: 'removed' });
  await sendMenu(sock, ctx, 'missing', { ...options, defaultFile: path.join(directory, 'missing.mp4') });
  assert.deepEqual(messages[3], { text: 'missing' });

  await fs.writeFile(path.join(directory, 'abc.jpg'), 'custom cover');
  await sendMenu(sock, ctx, 'custom', { ...options, getMedia: () => ({ type: 'image', file: 'abc.jpg' }) });
  assert.equal(messages[4].image.toString(), 'custom cover');
  assert.equal(messages[4].caption, 'custom');
  assert.equal(messages[4].video, undefined);
});

test('animation failures preserve the full menu text and quoted message', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-cover-fallback-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const defaultFile = path.join(directory, 'cover.mp4');
  await fs.writeFile(defaultFile, 'animation');
  const calls = [], msg = { key: { id: 'original' } };
  const sock = { sendMessage: async (jid, payload, options) => {
    calls.push({ jid, payload, options });
    if (payload.video) throw new Error('WhatsApp rejected the video');
  } };
  await sendMenu(sock, { jid: '123@g.us', args: [], msg }, '!menu jogos\n!menu rp', {
    getMedia: () => null, useDefault: () => true, defaultFile
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], {
    jid: '123@g.us', payload: { text: '!menu jogos\n!menu rp' }, options: { quoted: msg }
  });

  const link = path.join(directory, 'link.mp4');
  await fs.symlink(defaultFile, link);
  await sendMenu(sock, { jid: '123@g.us', args: [] }, 'unsafe file', {
    getMedia: () => null, useDefault: () => true, defaultFile: link
  });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2].payload, { text: 'unsafe file' });
});

test('the actual menu command sends the bundled animation and retains menu categories', async t => {
  t.mock.method(require('../src/security/settings'), 'get', (key, fallback) => fallback);
  const { createMenu } = require('../src/commands/menu');
  const menu = createMenu({ catalog: () => [], prefix: () => '!!', at: () => new Date('2026-11-12T12:00:00Z') });
  const messages = [], msg = { key: { id: 'menu' } };
  const sock = { sendMessage: async (jid, payload, options) => messages.push({ jid, payload, options }) };
  const ctx = { jid: '123@g.us', args: [], msg, pushName: 'Lobo' };

  await menu(sock, ctx);
  const expectedVideo = await fs.readFile(path.join(__dirname, '../src/assets/menu-geral.mp4'));
  assert.equal(expectedVideo.subarray(4, 8).toString(), 'ftyp', 'The bundled cover must be an MP4');
  assert.deepEqual(messages[0].payload.video, expectedVideo);
  assert.equal(messages[0].payload.gifPlayback, true);
  assert.equal(messages[0].payload.mimetype, 'video/mp4');
  assert.match(messages[0].payload.caption.replace(/\*/g, '').replace(/\s+/g, ' '), /MENU PRINCIPAL DA MATILHA/);
  assert.match(messages[0].payload.caption, /\*!!menu jogos\*/);
  assert.equal(messages[0].options.quoted, msg);

  await menu(sock, { ...ctx, args: ['jogos'] });
  assert.equal(messages.length, 2);
  assert.equal(messages[1].payload.video, undefined);
  assert.equal(typeof messages[1].payload.text, 'string');
});
}
