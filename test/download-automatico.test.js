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
  // Silêncio com prazo e modo lento: grupo sem regra não apaga nada nem muda a ordem dos passos.
  '../lobo/grupo':{enforce:async()=>false},
  // Licença do bot como vem no código: sem chave pública a trava fica desligada.
  '../licensing/paid-access':require('../src/licensing/paid-access'),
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

// ── test/youtube-media.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  createMediaHandler,
  limiter,
  MAX_BYTES,
} = require('../src/commands/youtube-media');
const URL = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
function fixture(kind, overrides = {}) {
  const sent = [],
    targets = [];
  const ytdl = {
    validateURL: (u) => /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(u),
    getInfo: async (url) => {
      targets.push(url);
      return { videoDetails: { title: 'Teste / mídia', lengthSeconds: 30 }, formats: [] };
    },
  };
  const handler = createMediaHandler(kind, {
    search: async () => ({ videos: [{ url: URL }] }),
    ytdl,
    download: async ({ destination }) => fs.writeFile(destination, Buffer.from('media')),
    ...overrides,
  });
  return {
    sent,
    targets,
    ytdl,
    async run(args = ['teste']) {
      await handler(
        { sendMessage: async (j, c) => sent.push(c) },
        { jid: 'x@s.whatsapp.net', msg: {}, args },
      );
      return sent;
    },
  };
}
for (const kind of ['audio', 'video']) {
  test(`${kind}: nome e URL enviam mídia com MIME, extensão e limpeza`, async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'media-test-'));
    try {
      for (const args of [['uma', 'música'], [URL]]) {
        const f = fixture(kind, { tempRoot: root });
        await f.run(args);
        assert.equal(f.targets[0], URL);
        const media = f.sent.find((c) => c[kind]);
        assert.ok(media);
        assert.equal(media.mimetype, kind === 'audio' ? 'audio/mpeg' : 'video/mp4');
        assert.ok(media.fileName.endsWith(kind === 'audio' ? '.mp3' : '.mp4'));
        assert.ok(!media.fileName.includes('/'));
        assert.deepEqual(await fs.readdir(root), []);
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
  test(`${kind}: falha de envio não deixa temporários ou detalhes internos`, async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'media-fail-'));
    const text = [];
    try {
      const handler = createMediaHandler(kind, {
        tempRoot: root,
        search: async () => ({ videos: [{ url: URL }] }),
        ytdl: fixture(kind).ytdl,
        download: async ({ destination }) => {
          await fs.writeFile(destination, 'partial');
          throw Error('/segredo/token');
        },
      });
      await handler(
        { sendMessage: async (j, c) => text.push(c.text) },
        { jid: 'x', args: ['teste'], msg: {} },
      );
      assert.deepEqual(await fs.readdir(root), []);
      assert.ok(!text.join('').includes('segredo'));
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
  test(`${kind}: valida argumentos, URL, busca vazia e duração`, async () => {
    let f = fixture(kind);
    await f.run([]);
    assert.equal(f.targets.length, 0);
    f = fixture(kind);
    await f.run(['https://youtube.com.evil.test/a']);
    assert.equal(f.targets.length, 0);
    f = fixture(kind, { search: async () => ({ videos: [] }) });
    await f.run();
    assert.match(f.sent.at(-1).text, /Nenhum resultado/);
    f = fixture(kind);
    f.ytdl.getInfo = async () => ({ videoDetails: { lengthSeconds: 9999 } });
    await f.run();
    assert.match(f.sent.at(-1).text, /Máximo/);
  });
}
test('timeout interrompe serviço externo e retorna mensagem limpa', async () => {
  const f = fixture('audio', { timeout: 10, search: () => new Promise(() => {}) });
  await f.run();
  assert.match(f.sent.at(-1).text, /demorou/);
});
test('limite de tamanho rejeita stream sem carregar tudo em memória', async () => {
  const { Readable, Writable } = require('node:stream');
  const { pipeline } = require('node:stream/promises');
  await assert.rejects(
    pipeline(
      Readable.from([Buffer.alloc(8), Buffer.alloc(8)]),
      limiter(10),
      new Writable({
        write(c, e, cb) {
          cb();
        },
      }),
    ),
    /SIZE_LIMIT/,
  );
  assert.equal(MAX_BYTES, 32 * 1024 * 1024);
});

test('pipeline real converte áudio com FFmpeg e rejeita stream quebrado', async () => {
  const { downloadMedia } = require('../src/commands/youtube-media');
  const { Readable } = require('node:stream');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'media-ffmpeg-'));
  // PCM WAV de um segundo: exercita o conversor real sem rede ou WhatsApp.
  const pcm = Buffer.alloc(16000),
    wav = Buffer.alloc(44 + pcm.length);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + pcm.length, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcm.length, 40);
  try {
    const dest = path.join(dir, 'audio.mp3');
    await downloadMedia({
      url: URL,
      info: {},
      kind: 'audio',
      destination: dest,
      ytdl: { downloadFromInfo: () => Readable.from([wav]) },
      signal: new AbortController().signal,
    });
    assert.ok((await fs.stat(dest)).size > 0);
    await assert.rejects(
      downloadMedia({
        url: URL,
        info: { formats: [{ container: 'mp4', hasAudio: true, hasVideo: true, height: 360 }] },
        kind: 'video',
        destination: path.join(dir, 'video.mp4'),
        ytdl: {
          downloadFromInfo: () =>
            new Readable({
              read() {
                this.destroy(Error('stream falhou'));
              },
            }),
        },
        signal: new AbortController().signal,
      }),
      /stream falhou/,
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('play baixa MP3 por padrão e encaminha vídeo sem modificar os argumentos originais', async () => {
  const { createPlay } = require('../src/commands/media');
  const calls = [];
  const play = createPlay({
    audio: async (s, c) => calls.push(['audio', c.args]),
    video: async (s, c) => calls.push(['video', c.args]),
  });
  const args = ['video', 'nome', 'da', 'música'];
  await play({}, { args: ['nome', 'da', 'música'] });
  await play({}, { args });
  await play({}, { args: ['MP3', URL] });
  assert.deepEqual(calls, [
    ['audio', ['nome', 'da', 'música']],
    ['video', ['nome', 'da', 'música']],
    ['audio', [URL]],
  ]);
  assert.equal(args[0], 'video');
});
test('música de 14 minutos é aceita e falha de metadados usa outro cliente', async () => {
  const primary = {
    validateURL: () => true,
    getInfo: async () => {
      throw Error('DECIPHER_FAILED');
    },
  };
  const secondary = {
    getInfo: async () => ({ videoDetails: { title: 'Música', lengthSeconds: 852 } }),
  };
  const f = fixture('audio', { ytdl: primary, fallback: async () => secondary });
  await f.run([URL]);
  assert.ok(f.sent.some((c) => c.audio));
});
test('erro no stream principal tenta outro cliente e envia o arquivo', async () => {
  let attempts = 0;
  const f = fixture('video', {
    fallback: async () => ({
      getInfo: async () => ({ videoDetails: { title: 'Vídeo', lengthSeconds: 20 }, raw: {} }),
    }),
    download: async ({ destination }) => {
      attempts++;
      if (attempts === 1) throw Error('HTTP_403');
      await fs.writeFile(destination, 'video');
    },
  });
  await f.run();
  assert.equal(attempts, 2);
  assert.ok(f.sent.some((c) => c.video));
});
test('cliente alternativo entrega stream de mídia em vez de link', async () => {
  const { createYoutubeiAdapter } = require('../src/commands/youtube-provider');
  const { Readable } = require('node:stream');
  const adapter = await createYoutubeiAdapter({
    create: async () => ({
      getBasicInfo: async () => ({
        basic_info: { title: 'Teste', duration: 20 },
        download: async () => Readable.toWeb(Readable.from([Buffer.from('media-real')])),
      }),
    }),
  });
  const info = await adapter.getInfo(URL);
  const parts = [];
  for await (const chunk of adapter.downloadFromInfo(info, { filter: 'audioonly' }))
    parts.push(chunk);
  assert.equal(Buffer.concat(parts).toString(), 'media-real');
});

test('script de assinatura usa interpretador isolado e retorna o resultado', async () => {
  const { evaluatePlayer } = require('../src/commands/youtube-script');
  const result = await evaluatePlayer({ output: '({sig: "assinatura", n: "teste"})' });
  assert.deepEqual(result, { sig: 'assinatura', n: 'teste' });
  await assert.rejects(evaluatePlayer({ output: null }), /PLAYER_SCRIPT_INVALID/);
});
test('configured API is used before the legacy YouTube client for both media types',async()=>{
 for(const kind of ['audio','video']) {
  let calls=0;
  const handler=createMediaHandler(kind,{api:{configured:()=>true,download:async(type,sock,ctx)=>{calls++;assert.equal(type,kind);assert.deepEqual(ctx.args,['Música','Nome']);}},search:async()=>{throw Error('legacy must not run');}});
  await handler({sendMessage:async()=>{throw Error('unexpected reply');}},{jid:'123@g.us',args:['Música','Nome'],msg:{}});
  assert.equal(calls,1);
 }
});
test('missing API key gives actionable setup guidance when free downloader fails',async()=>{
 const sent=[];const handler=createMediaHandler('audio',{api:{configured:()=>false},search:async()=>{throw Error('legacy search failed');}});
 await handler({sendMessage:async(jid,data)=>sent.push(data.text)},{jid:'123@g.us',args:['Nome'],msg:{}});
 assert.ok(sent.at(-1).replace(/[*`]/g,'').includes('apibronxys chave SUA_CHAVE'));assert.ok(sent.at(-1).includes('não está configurada'));
});
test('unreadable API configuration is handled without attempting free download',async()=>{
 const sent=[];const handler=createMediaHandler('audio',{api:{configured:()=>{throw Error('private-path');}},search:async()=>{throw Error('must not run');}});
 await handler({sendMessage:async(jid,data)=>sent.push(data.text)},{jid:'123@g.us',args:['Nome'],msg:{}});
 assert.ok(sent[0].replace(/[*`]/g,'').includes('apibronxys status'));assert.equal(sent[0].includes('private-path'),false);
});
}

// ── test/auto-download-pipeline.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createAutoDownload } = require('../src/handlers/autoDownload');
const rules = require('../src/activations/message-rules');

const LINK = 'https://www.instagram.com/reel/ABC/';
const CHAT = '123@g.us';
const SENDER = '5511999999999@s.whatsapp.net';

function fixture(prefix = '$$') {
  const state = { user: {}, antiLink: false, active: true, enabled: true, configured: true, batches: new Set() };
  const steps = [], downloads = [], commands = [], sent = [], errors = [], stickers = [];
  const sock = { sendMessage: async (jid, payload, options) => sent.push({ jid, payload, options }) };
  const automatic = createAutoDownload({
    prefix: () => prefix,
    enabled: () => state.enabled,
    active: () => state.active,
    configured: () => state.configured,
    dispatch: async (connection, ctx, definition) => {
      steps.push('download');
      downloads.push({ ctx, definition });
      // This is the transport boundary: the actual message pipeline and actual
      // automatic detector choose what would be sent to the provider.
      await connection.sendMessage(ctx.jid, { image: Buffer.from('downloaded image') }, { quoted: ctx.msg });
      return { ok: true, mediaCount: 1 };
    },
  });
  const mocks = {
    dotenv: { config() {} },
    '../utils/helpers': {
      cleanJid: value => value, getNumber: value => value.split('@')[0], PREFIX: prefix,
      BOT_NAME: 'Lobo', logger: { error: (...args) => errors.push(args) },
    },
    '../utils/database': {
      upsertUser() {}, getUser: () => state.user, upsertActivity() {}, upsertGroup() {},
      getGroup: () => ({ name: 'Grupo de teste' }),
    },
    '../core/eventBus': { bus: { emit() {} }, EVENTS: {} },
    '../core/commandRegistry': { execute: async (name, connection, ctx) => commands.push({ name, ctx }) },
    './protection': { handleProtection: async (connection, msg, ctx) => {
      steps.push('protection');
      // Keep the real filter decision while isolating permissions/WhatsApp
      // administration from this download integration test.
      const blocked = rules.matchingFeatures(rules.inspect(msg.message), ctx.body,
        feature => state.antiLink && feature === 'antilink');
      if (!blocked.length) return false;
      await connection.sendMessage(ctx.jid, { delete: msg.key });
      return true;
    } },
    './autoDownload': { handleAutoDownload: automatic.handle },
    // Figurinhas automáticas: só registra a chamada; a ordem dos passos acima não muda.
    './sticker-automation': {
      handleStickerAutomation: async (connection, msg, ctx) => { stickers.push({ ctx, afterProtection: steps.includes('protection') }); return false; },
      hasBatch: (chat, user) => state.batches.has(chat + ':' + user),
    },
    './autoReply': { handleAutoReply: async () => steps.push('reply') },
    './xp': { handleXP: async () => steps.push('xp') },
    '../activations/message-rules': rules,
    '../activations/policy': require('../src/activations/policy'),
    '../activations/store': { getStore: () => ({ isBotEnabled: () => state.active }) },
    '../automation/anti-pv': { createAntiPV: () => ({ handle: async () => false }) },
    '../services/universal-currency': { linkMessageWallet: async () => {} },
    '../games/gartic': { gartic: () => ({ guess: async () => null }) },
    '../progression/service': { progression: () => ({ touch() {}, refresh: () => [] }) },
    '../economy/health': { economyHealth: () => ({ snapshot() {} }) },
    '../isolation/context': { run: (chat, callback) => callback() },
    // Cache de nomes vazio: o nome do grupo vem do banco ('Grupo de teste').
    '../utils/group-names': { groupNames: { nameOf: () => null, lookup() {} } },
    // Lobo Vivo desligado: não responde e não muda a ordem dos passos acima.
    '../persona/lobo-vivo': { loboVivo: () => ({ handle: async () => false, celebration: () => null }) },
    '../moderation/gestao': { gestao: () => ({ observe: async () => null }) },
    // Silêncio com prazo e modo lento (Lobo Group): grupo sem regra não apaga nada e não muda a ordem dos passos.
    '../lobo/grupo': { enforce: async () => false },
    // Licença do bot como vem no código: sem chave pública a trava fica desligada.
    '../licensing/paid-access': require('../src/licensing/paid-access'),
  };
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/handlers/message.js'), 'utf8'), {
    module, require: name => {
      if (!Object.hasOwn(mocks, name)) throw Error('Unexpected dependency: ' + name);
      return mocks[name];
    },
  });
  const message = (body, id = 'message', key = {}) => ({
    key: { id, remoteJid: CHAT, participant: SENDER, ...key },
    pushName: 'Jogador', message: body,
  });
  const run = msg => module.exports.handleMessage(sock, msg);
  return { state, steps, downloads, commands, sent, errors, stickers, automatic, sock, message, run };
}

test('real automatic detector receives text and wrapped captions from the message pipeline', async () => {
  const bodies = [
    { conversation: 'Confira ' + LINK },
    { extendedTextMessage: { text: LINK, matchedText: LINK } },
    { imageMessage: { caption: LINK } },
    { videoMessage: { caption: LINK } },
    { ephemeralMessage: { message: { imageMessage: { caption: LINK } } } },
    { ephemeralMessage: { message: { viewOnceMessageV2: { message: { videoMessage: { caption: LINK } } } } } },
  ];
  for (const body of bodies) {
    const f = fixture(), msg = f.message(body);
    await f.run(msg);
    assert.equal(f.downloads.length, 1, JSON.stringify(body));
    const { ctx, definition } = f.downloads[0];
    assert.equal(definition.name, 'instagram');
    assert.deepEqual(ctx.args, [LINK]);
    assert.equal(ctx.command, 'instagram');
    assert.equal(ctx.autoDownload, true);
    assert.equal(ctx.sender, SENDER);
    assert.equal(ctx.jid, CHAT);
    assert.equal(ctx.msg, msg);
    assert.deepEqual(f.steps, ['protection', 'xp', 'download']);
    const media = f.sent.find(item => item.payload.image);
    assert.equal(media.options.quoted, msg);
    assert.equal(media.payload.image.toString(), 'downloaded image');
    assert.deepEqual(f.sent.filter(item => item.payload.react).map(item => item.payload.react.text), ['⏳', '✅']);
    assert.ok(f.sent.indexOf(media) > f.sent.findIndex(item => item.payload.react?.text === '⏳'));
    assert.ok(f.sent.indexOf(media) < f.sent.findIndex(item => item.payload.react?.text === '✅'));
    assert.deepEqual(f.errors, []);
  }
});

test('custom-prefix commands in plain or wrapped captions never become automatic downloads', async () => {
  for (const body of [
    { conversation: '$$instagram ' + LINK },
    { ephemeralMessage: { message: { imageMessage: { caption: '$$instagram ' + LINK } } } },
  ]) {
    const f = fixture();
    await f.run(f.message(body));
    assert.equal(f.downloads.length, 0);
    assert.equal(f.commands.length, 1);
    assert.equal(f.commands[0].name, 'instagram');
    assert.equal(f.commands[0].ctx.args.join(' '), LINK);
    assert.equal(f.automatic.entries.size, 0);
    assert.deepEqual(f.errors, []);
  }
});

test('AntiLink consumes a wrapped link before provider dispatch or automatic deduplication', async () => {
  const f = fixture();
  const msg = f.message({ ephemeralMessage: { message: { videoMessage: { caption: LINK } } } });
  f.state.antiLink = true;
  await f.run(msg);
  assert.equal(f.downloads.length, 0);
  assert.deepEqual(f.steps, ['protection']);
  assert.equal(f.sent[0].payload.delete, msg.key);
  assert.equal(f.automatic.entries.size, 0);

  // A subsequent explicit retry after the admin disables AntiLink has not been
  // poisoned by deduplication of the previously blocked message.
  f.state.antiLink = false;
  await f.run(msg);
  assert.equal(f.downloads.length, 1);
  assert.equal(f.downloads[0].ctx.args[0], LINK);
  assert.deepEqual(f.errors, []);
});

test('muted, banned and private messages never dispatch a provider download', async () => {
  for (const options of [{ user: { muted: 1 } }, { user: { banned: 1 } }, { private: true }]) {
    const f = fixture();
    if (options.user) f.state.user = options.user;
    await f.run(f.message({ imageMessage: { caption: LINK } }, 'restricted',
      options.private ? { remoteJid: SENDER } : {}));
    assert.equal(f.downloads.length, 0);
    assert.equal(f.automatic.entries.size, 0);
    assert.deepEqual(f.errors, []);
  }
});

test('paused, disabled or unconfigured automatic service stays idle through the pipeline', async () => {
  for (const flag of ['active', 'enabled', 'configured']) {
    const f = fixture(); f.state[flag] = false;
    await f.run(f.message({ conversation: LINK }));
    assert.equal(f.downloads.length, 0, flag);
    assert.equal(f.automatic.entries.size, 0, flag);
    assert.deepEqual(f.errors, []);
  }
});

test('bot-originated media cannot loop back into automatic downloads', async () => {
  const f = fixture(), msg = f.message({ imageMessage: { caption: LINK } }, 'own', { fromMe: true });
  // The message handler has an additional owner-authenticated fromMe gate.
  // Exercise the download guard directly to avoid replacing that identity gate.
  const handled = await f.automatic.handle(f.sock, msg, {
    jid: CHAT, sender: SENDER, isGroup: true, body: LINK, user: {},
  });
  assert.equal(handled, false);
  assert.equal(f.downloads.length, 0);
  assert.equal(f.automatic.entries.size, 0);
});

test('figurinhas automáticas rodam depois da proteção, só em grupos e nunca para mensagem bloqueada', async () => {
  const f = fixture();
  await f.run(f.message({ imageMessage: { mimetype: 'image/png' } }, 'photo'));
  assert.equal(f.stickers.length, 1);
  assert.equal(f.stickers[0].afterProtection, true);
  assert.equal(f.stickers[0].ctx.isGroup, true);
  assert.equal(f.stickers[0].ctx.pushName, 'Jogador');
  assert.equal(f.stickers[0].ctx.jid, CHAT);

  const blocked = fixture();
  blocked.state.antiLink = true;
  await blocked.run(blocked.message({ conversation: 'veja https://chat.whatsapp.com/ABCDEFGH' }, 'blocked'));
  assert.equal(blocked.stickers.length, 0, 'mensagem removida pela proteção não vira figurinha nem som');

  const priv = fixture();
  await priv.run(priv.message({ imageMessage: { mimetype: 'image/png' } }, 'private', { remoteJid: SENDER, participant: undefined }));
  assert.equal(priv.stickers.length, 0);
  // No privado, só quem abriu um lote (!figlote) tem as fotos encaminhadas.
  priv.state.batches.add(SENDER + ':' + SENDER);
  await priv.run(priv.message({ imageMessage: { mimetype: 'image/png' } }, 'private-batch', { remoteJid: SENDER, participant: undefined }));
  assert.equal(priv.stickers.length, 1);
  assert.equal(priv.stickers[0].ctx.isGroup, false);

  const paused = fixture();
  paused.state.active = false;
  await paused.run(paused.message({ imageMessage: { mimetype: 'image/png' } }, 'paused'));
  assert.equal(paused.stickers.length, 0, 'bot pausado no grupo não cria figurinhas');
});
}
