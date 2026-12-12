'use strict';
// Junção de arquivos de teste pequenos (núcleo: limites de comando, contrato de plugin, fila por chave e colisão de comandos).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/command-limits.test.js ──
{
const {test}=require('node:test'),assert=require('node:assert/strict');const {createCommandLimiter}=require('../src/middlewares/command-limits');
test('command limits isolate chats and release expired entries',()=>{let now=0;const limiter=createCommandLimiter({now:()=>now});const ctx={chat:'a',user:'u',command:'play',category:'midia',cooldown:3000,cost:5};assert.ok(limiter.check(ctx).allowed);assert.equal(limiter.check(ctx).allowed,false);assert.ok(limiter.check({...ctx,chat:'b'}).allowed);now=60001;assert.ok(limiter.check(ctx).allowed);assert.equal(limiter.buckets.size,4);});
test('cost and category limits block heavy bursts without blocking lightweight work',()=>{const limiter=createCommandLimiter();const ctx={chat:'a',user:'u',command:'play',category:'midia',cost:5};for(let i=0;i<4;i++)assert.ok(limiter.check(ctx).allowed);assert.equal(limiter.check(ctx).allowed,false);assert.ok(limiter.check({...ctx,user:'other',command:'ping',category:'info',cost:1}).allowed);});
}

// ── test/plugin-contract.test.js ──
{
const {test}=require('node:test'),assert=require('node:assert/strict');const {validatePlugin,mergeCommands}=require('../src/core/plugin-contract');
test('legacy plugins remain valid; malformed permissions and hooks fail',()=>{assert.ok(validatePlugin({name:'legacy',commands:{test(){}}}).legacy);assert.throws(()=>validatePlugin({name:'bad',permissions:['secrets']}),/Permissões/);assert.throws(()=>validatePlugin({name:'bad',onLoad:true}),/Hook/);});
test('plugin collisions cannot silently replace official or other commands',()=>{const a={name:'a',commands:{test(){}}},b={name:'b',commands:{test(){}}};assert.throws(()=>mergeCommands([a,b]),/Colisão/);assert.throws(()=>mergeCommands([a],new Set(['test'])),/Colisão/);assert.equal(typeof mergeCommands([a]).test,'function');});
}

// ── test/keyed-queue.test.js ──
{
const {test}=require('node:test');const assert=require('node:assert/strict');const {KeyedQueue}=require('../src/core/keyed-queue');
test('same chat serializes while another chat runs; failure releases queue',async()=>{
 const queue=new KeyedQueue();let release;const gate=new Promise(r=>release=r),events=[];
 const a=queue.run('a',async()=>{events.push('a1');await gate;throw Error('failed');});
 const b=queue.run('a',async()=>events.push('a2'));await queue.run('b',()=>events.push('b'));
 assert.deepEqual(events,['a1','b']);release();await assert.rejects(a,/failed/);await b;assert.deepEqual(events,['a1','b','a2']);assert.equal(queue.entries.size,0);
});
}

// ── test/registry-collisions.test.js ──
{
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function registry() {
 const module={exports:{}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/core/commandRegistry.js'),'utf8'),{module,require:name=>{
  if(name==='./keyed-queue')return require('../src/core/keyed-queue');
  if(name==='../middlewares/command-limits')return require('../src/middlewares/command-limits');
  if(name==='../middlewares/permissions')return {LEVELS:{USER:0}};
  return {};
 }});return module.exports;
}
test('command and alias collisions fail without mutating the registry',()=>{
 const r=registry(),handler=()=>{};r.register({name:'hello',aliases:['hi'],handler});
 assert.throws(()=>r.register({name:'hello',handler:()=>{}}),/Colisão/);
 assert.throws(()=>r.register({name:'other',aliases:['hi'],handler}),/Colisão/);
 assert.equal(r.registry.has('other'),false);assert.equal(r.registry.get('hi').name,'hello');
});
test('explicit legacy adapter replacement preserves existing alias routing',()=>{
 const r=registry();r.register({name:'hello',aliases:['hi'],handler:()=>{}});
 const handler=()=>{};r.register({name:'hello',aliases:['hi'],replace:true,handler});assert.equal(r.registry.get('hi').handler,handler);
});
}

// ── test/supervisor.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { start } = require('../src/updater/supervisor');
test('inicializador encaminha a escolha de número e reinicia só depois de encerrar o processo anterior', async () => {
  const children = [], exits = [];
  const beforeTerm = process.listeners('SIGTERM'), beforeInt = process.listeners('SIGINT');
  const controller = start({ spawn: (_, args, options) => {
    assert.equal(options.env.LOBO_SUPERVISED, '1');
    const child = new EventEmitter(); child.connected = true; child.answers = []; child.send = message => child.answers.push(message); child.signals = []; child.kill = signal => child.signals.push(signal);
    children.push(child); return child;
  }, exit: code => exits.push(code), ask: async question => { assert.equal(question,'Digite o número'); return '5511988887777'; } });
  children[0].emit('message', {type:'lobo:prompt',id:'choice',question:'Digite o número'});
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(children[0].answers,[{type:'lobo:prompt-answer',id:'choice',answer:'5511988887777'}]);
  children[0].emit('message', { type: 'lobo:restart' });
  assert.deepEqual(children[0].signals, ['SIGTERM']);
  assert.equal(children.length, 1);
  children[0].emit('exit', 0); assert.equal(children.length, 2);
  controller.stop(); children[1].emit('exit', 0); assert.equal(children.length, 2);
  assert.deepEqual(exits, [0]);
  for (const [signal, previous] of [['SIGTERM', beforeTerm], ['SIGINT', beforeInt]])
    for (const listener of process.listeners(signal)) if (!previous.includes(listener)) process.removeListener(signal, listener);
});
test('setores lista todas as categorias como informação sem controles on/off', async () => {
  const texts = [];
  await require('../src/commands/sectors').sectors({ sendMessage: async (_, c) => texts.push(c.text) }, { jid: 'test', msg: {} });
  for (const id of Object.keys(require('../src/menus/catalog').CATEGORIES)) assert.ok(texts[0].replace(/[*_`]/g, '').includes('menu ' + id));
  assert.ok(texts[0].includes('não possuem botão de desligar'));
});
}

// ── test/license-hub-client.test.js ──
{
const test = require('node:test');
const assert = require('node:assert/strict');

const CLIENT_PATH = require.resolve('../src/licensing/licenseClient');

function loadFreshClient() {
  delete require.cache[CLIENT_PATH];
  return require('../src/licensing/licenseClient');
}

test('license client requires HTTPS when configured', () => {
  const oldUrl = process.env.LOBO_API_URL;
  const oldKey = process.env.LOBO_LICENSE_KEY;
  try {
    process.env.LOBO_API_URL = 'http://example.com/api';
    process.env.LOBO_LICENSE_KEY = 'LOBO-TEST';
    const client = loadFreshClient();
    assert.throws(() => client.validateConfig(), { code: 'LOBO_LICENSE_HTTPS_REQUIRED' });
  } finally {
    if (oldUrl === undefined) delete process.env.LOBO_API_URL; else process.env.LOBO_API_URL = oldUrl;
    if (oldKey === undefined) delete process.env.LOBO_LICENSE_KEY; else process.env.LOBO_LICENSE_KEY = oldKey;
    delete require.cache[CLIENT_PATH];
  }
});

test('licensing remains opt-in when environment variables are absent', () => {
  const oldUrl = process.env.LOBO_API_URL;
  const oldKey = process.env.LOBO_LICENSE_KEY;
  try {
    delete process.env.LOBO_API_URL;
    delete process.env.LOBO_LICENSE_KEY;
    const client = loadFreshClient();
    assert.equal(client.configured(), false);
    assert.deepEqual(client.validateConfig(), false);
  } finally {
    if (oldUrl !== undefined) process.env.LOBO_API_URL = oldUrl;
    if (oldKey !== undefined) process.env.LOBO_LICENSE_KEY = oldKey;
    delete require.cache[CLIENT_PATH];
  }
});
}

// ── test/update-start-script.test.js ──
{
const {test}=require('node:test'),assert=require('node:assert/strict');
const {boot}=require('../scripts/update-and-start');
const logger={log(){},warn(){}};
function options(extra={}) {const calls=[];return {calls,args:{recover:()=>calls.push('recover'),prepare:()=>{calls.push('prepare');return true;},check:async()=>({sha:'test'}),update:async()=>calls.push('update'),start:()=>calls.push('start'),log:logger,nodeVersion:'22.23.3',...extra}};}
test('launcher recovers, prepares, updates and starts supervisor in order',async()=>{const f=options();assert.deepEqual(await boot(f.args),{updated:true,started:true});assert.deepEqual(f.calls,['recover','prepare','update','start']);});
test('up-to-date code does not download again',async()=>{const f=options({check:async()=>null});await boot(f.args);assert.deepEqual(f.calls,['recover','prepare','start']);});
test('network failure starts preserved local version after recovery',async()=>{const f=options({check:async()=>{throw Error('network');}});assert.equal((await boot(f.args)).updated,false);assert.deepEqual(f.calls,['recover','prepare','recover','start']);});
test('unsafe updater state never starts runtime',async()=>{for(const code of ['BUSY','STALE_LOCK','ROLLBACK_FAILED','LOCK_INVALID','LOCK_UNSAFE','LOCK_LOST']){const f=options({update:async()=>{throw Object.assign(Error('failed'),{code});}});await assert.rejects(boot(f.args),error=>error.code===code);assert.ok(!f.calls.includes('start'));}});

test('launcher automatically recovers an abandoned lock even when GitHub is unavailable', async t => {
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'lobo-launch-stale-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'updates'));fs.mkdirSync(path.join(root,'sessions'));fs.mkdirSync(path.join(root,'data'));
 fs.writeFileSync(path.join(root,'sessions/creds.json'),'private-session');fs.writeFileSync(path.join(root,'data/lobo.db'),'private-db');
 const child=require('node:child_process').spawnSync(process.execPath,['-e','']);assert.equal(child.status,0);
 fs.writeFileSync(path.join(root,'updates/update.lock'),JSON.stringify({pid:child.pid,at:1}));
 const f=options({recover:()=>require('../src/updater/recovery').recover(root),check:async()=>{throw Error('offline');}});
 assert.deepEqual(await boot(f.args),{updated:false,started:true});assert.ok(f.calls.includes('start'));
 assert.equal(fs.readFileSync(path.join(root,'sessions/creds.json'),'utf8'),'private-session');
 assert.equal(fs.readFileSync(path.join(root,'data/lobo.db'),'utf8'),'private-db');
 assert.equal(fs.existsSync(path.join(root,'updates/update.lock')),false);
});
test('failed recovery, dependencies or incompatible Node prevents startup',async()=>{for(const extra of [{recover:()=>{throw Error('RECOVERY_HASH_MISMATCH');}},{prepare:()=>false},{nodeVersion:'20.0.0'}]){const f=options(extra);await assert.rejects(boot(f.args));assert.ok(!f.calls.includes('start'));}});
test('partial protected backup is reported before starting preserved session',async()=>{
 const warnings=[];const f=options({update:async()=>({protectedBackup:{complete:false,links:1}}),log:{log(){},warn:message=>warnings.push(message)}});
 assert.equal((await boot(f.args)).updated,true);assert.ok(f.calls.includes('start'));
 assert.equal(warnings.length,1);assert.match(warnings[0],/Backup parcial/);
});

for (const sameCommit of [false, true]) test(`fixed version startup ${sameCommit ? 'skips identical commit' : 'detects new commit with the same version'}`, async t => {
 const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
 const releaseRoot=await fs.mkdtemp(path.join(os.tmpdir(),'lobo-fixed-version-'));
 t.after(()=>fs.rm(releaseRoot,{recursive:true,force:true}));
 await fs.mkdir(path.join(releaseRoot,'updates'));
 const available={sha:'a'.repeat(40),version:'1.0.0',files:[]};
 await fs.writeFile(path.join(releaseRoot,'package.json'),JSON.stringify({version:'1.0.0'}));
 await fs.writeFile(path.join(releaseRoot,'updates/state.json'),JSON.stringify({version:'1.0.0',sha:sameCommit?available.sha:'b'.repeat(40)}));
 const snapshot=await require('../scripts/update-and-start').checkRelease({releaseRoot,snapshotSource:async()=>available});
 assert.equal(snapshot,sameCommit?null:available);
});

test('o aviso de atualização indisponível diz o motivo, inclusive o limite do GitHub com a hora de liberação', async () => {
  const run = async extra => { const warnings = []; const f = options({ ...extra, log: { log() {}, warn: message => warnings.push(message) } }); const result = await boot(f.args); return { warnings, calls: f.calls, result }; };
  const limited = await run({ check: async () => { throw Object.assign(new Error('Limite de consultas do GitHub atingido.'), { code: 'GITHUB_RATE_LIMIT', response: { status: 403 }, resetAt: Date.parse('2026-11-19T19:05:00Z') }); } });
  assert.equal(limited.result.started, true);
  assert.match(limited.warnings[0], /^⚠️ Atualização indisponível \(GITHUB_RATE_LIMIT\)\. O GitHub limitou as consultas deste servidor .*depois das 16:05 \(Brasília\)\. Iniciando a versão local preservada\./);
  const offline = await run({ check: async () => { throw Object.assign(new Error('getaddrinfo'), { code: 'ENOTFOUND' }); } });
  assert.match(offline.warnings[0], /\(ENOTFOUND\)\. Falha de rede/);
  assert.deepEqual(offline.calls, ['recover', 'prepare', 'recover', 'start']);
});
}

// ── test/update-recovery.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { recover, write } = require('../src/updater/recovery');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-recovery-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const old = 'old code';
  write(path.join(root, 'updates/backup-test/src/example.js'), old);
  write(path.join(root, 'src/example.js'), 'partial new code');
  write(path.join(root, '.env'), 'private');
  const journal = { backup: 'backup-test', reuseDependencies: true, previous: { version: '1.0.0' }, saved: [{ name: 'src/example.js', present: true, mode: 0o644, sha256: createHash('sha256').update(old).digest('hex') }] };
  write(path.join(root, 'updates/apply-journal.json'), JSON.stringify(journal));
  return { root, journal };
}
test('interrupted multi-file apply recovers before boot, preserves user data and is idempotent', t => {
  const { root } = fixture(t);
  assert.equal(recover(root), true);
  assert.equal(fs.readFileSync(path.join(root, 'src/example.js'), 'utf8'), 'old code');
  assert.equal(fs.readFileSync(path.join(root, '.env'), 'utf8'), 'private');
  assert.equal(recover(root), false);
});
test('corrupt backup fails closed before changing live code', t => {
  const { root } = fixture(t);
  write(path.join(root, 'updates/backup-test/src/example.js'), 'corrupt');
  assert.throws(() => recover(root), /HASH_MISMATCH/);
  assert.equal(fs.readFileSync(path.join(root, 'src/example.js'), 'utf8'), 'partial new code');
});
test('journal cannot overwrite protected data', t => {
  const { root, journal } = fixture(t);
  journal.saved[0].name = '.env';
  write(path.join(root, 'updates/apply-journal.json'), JSON.stringify(journal));
  assert.throws(() => recover(root), /PROTECTED_PATH/);
});

test('active updater prevents journal restoration and keeps live code untouched', t => {
  const { root } = fixture(t);
  const lease = require('../src/updater/lock').acquireLock(root);
  try {
    assert.throws(() => recover(root), { code: 'BUSY' });
    assert.equal(fs.readFileSync(path.join(root, 'src/example.js'), 'utf8'), 'partial new code');
    lease.assertOwned();
  } finally { lease.release(); }
});

test('orphan legacy lock with a journal restores code, clears interrupted trial, and preserves private data', t => {
  const { root } = fixture(t);
  const child = require('node:child_process').spawnSync(process.execPath, ['-e', '']);
  assert.equal(child.status, 0);
  write(path.join(root, 'updates/update.lock'), JSON.stringify({ pid: child.pid, at: 1 }));
  write(path.join(root, 'updates/pending-release.json'), JSON.stringify({ backup: 'backup-test', toVersion: 'bad' }));
  assert.equal(recover(root), true);
  assert.equal(fs.readFileSync(path.join(root, 'src/example.js'), 'utf8'), 'old code');
  assert.equal(fs.readFileSync(path.join(root, '.env'), 'utf8'), 'private');
  assert.equal(fs.existsSync(path.join(root, 'updates/pending-release.json')), false);
  assert.equal(fs.existsSync(path.join(root, 'updates/update.lock')), false);
  assert.equal(recover(root), false);
});

test('unrelated pending release or corrupt backup fails closed without changing code', t => {
  const { root } = fixture(t);
  write(path.join(root, 'updates/pending-release.json'), JSON.stringify({ backup: 'backup-other' }));
  assert.throws(() => recover(root), /RECOVERY_PENDING_MISMATCH/);
  assert.equal(fs.readFileSync(path.join(root, 'src/example.js'), 'utf8'), 'partial new code');
});
}

// ── test/local-media.test.js ──
{
const {test}=require('node:test'),assert=require('node:assert/strict');
const sharp=require('sharp'),fs=require('node:fs');
const {createLocalMedia,quoteSVG,FILTERS}=require('../src/commands/local-media');
const context=(args=[])=>({jid:'120000@g.us',args,msg:{key:{id:'local'},message:{extendedTextMessage:{contextInfo:{participant:'5511999@s.whatsapp.net',quotedMessage:{conversation:'Olá <matilha> & lua'}}}}}});
function socket(){const sent=[];return {sent,sock:{sendMessage:async(_,value)=>sent.push(value),profilePictureUrl:async()=>{throw Error('private');}}};}
test('toimg emits actual PNG from WebP and completes processing reactions',async()=>{const input=await sharp({create:{width:16,height:16,channels:4,background:'#00ff0080'}}).webp().toBuffer();const f=socket();await createLocalMedia({read:async()=>input})('toimg')(f.sock,context());const image=f.sent.find(v=>v.image);assert.equal((await sharp(image.image).metadata()).format,'png');assert.equal(f.sent.at(-1).react.text,'✅');});
test('toimg flattens sticker transparency on white instead of the black WhatsApp paints',async()=>{
 const input=await sharp({create:{width:16,height:16,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite([{input:{create:{width:4,height:4,channels:4,background:{r:255,g:0,b:0,alpha:1}}},left:6,top:6}]).webp({lossless:true}).toBuffer();
 const f=socket();await createLocalMedia({read:async()=>input})('toimg')(f.sock,context());
 const {data,info}=await sharp(f.sent.find(v=>v.image).image).raw().toBuffer({resolveWithObject:true});
 assert.deepEqual([...data.subarray(0,3)],[255,255,255]);const center=(8*info.width+8)*info.channels;assert.ok(data[center]>200&&data[center+1]<60);
});
test('sfundo validates its option before downloading the photo',async()=>{
 let downloads=0;const f=socket();
 await createLocalMedia({read:async()=>{downloads++;return Buffer.alloc(0);},remove:async()=>assert.fail('Invalid options never reach inference')})('sfundo')(f.sock,context(['arco-iris']));
 assert.equal(downloads,0);assert.ok(f.sent.some(v=>v.text?.includes('Use !sfundo')));assert.ok(!f.sent.some(v=>v.react?.text==='⏳'));
 await createLocalMedia({read:async()=>{downloads++;return Buffer.alloc(0);}})('sfundo')(f.sock,context(['png','azul']));
 assert.equal(downloads,0);
});
test('sfundo preserves transparent output and removes temporary directory after sending',async()=>{const input=await sharp({create:{width:16,height:16,channels:4,background:'#00ff0080'}}).png().toBuffer();let folder;const f=socket();await createLocalMedia({read:async()=>input,remove:async(i,o)=>{folder=require('node:path').dirname(i);fs.copyFileSync(i,o);}})('sfundo')(f.sock,context(['sticker']));const sticker=f.sent.find(v=>v.sticker);assert.equal((await sharp(sticker.sticker).metadata()).format,'webp');assert.equal((await sharp(sticker.sticker).metadata()).hasAlpha,true);assert.equal(fs.existsSync(folder),false);assert.equal(f.sent.filter(v=>v.sticker||v.document||v.image).length,1,'sticker sends only the sticker');});
test('sfundo figurinha accepts the Portuguese option and preserves transparent pixels',async()=>{
 const input=await sharp({create:{width:20,height:20,channels:4,background:'#00000000'}}).composite([{input:await sharp({create:{width:10,height:10,channels:4,background:'#e00000ff'}}).png().toBuffer(),left:5,top:5}]).png().toBuffer();
 const f=socket();await createLocalMedia({read:async()=>input,remove:async(i,o)=>fs.copyFileSync(i,o)})('sfundo')(f.sock,context(['FIGURINHA']));
 const sticker=f.sent.find(v=>v.sticker);assert.ok(sticker);const {data}=await sharp(sticker.sticker).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.equal(data[3],0);assert.ok(data[(256*512+256)*4+3]>127);
});
test('sfundo corrects phone EXIF orientation before inference',async()=>{
 const photo=await sharp({create:{width:40,height:20,channels:3,background:'red'}}).jpeg().withMetadata({orientation:6}).toBuffer();let received;
 const f=socket();await createLocalMedia({read:async()=>photo,remove:async(i,o)=>{received=await sharp(i).metadata();fs.copyFileSync(i,o);}})('sfundo')(f.sock,context());
 assert.equal(received.width,20);assert.equal(received.height,40);assert.equal(received.orientation,undefined);
 // Sem opção: figurinha + PNG transparente em documento (mensagens de imagem pintariam a transparência de preto).
 assert.ok(f.sent.find(v=>v.sticker));const document=f.sent.find(v=>v.document);assert.equal(document.mimetype,'image/png');assert.equal(document.fileName,'sem-fundo.png');
 const meta=await sharp(document.document).metadata();assert.equal(meta.format,'png');assert.ok(meta.height>meta.width,'O PNG mantém a orientação corrigida');assert.ok(!f.sent.some(v=>v.image));
});
test('failed segmentation cleans input and does not report successful media',async()=>{const input=await sharp({create:{width:8,height:8,channels:3,background:'red'}}).png().toBuffer();let folder;const f=socket();await createLocalMedia({read:async()=>input,remove:async(i)=>{folder=require('node:path').dirname(i);throw Error('failed');}})('sfundo')(f.sock,context());assert.equal(fs.existsSync(folder),false);assert.ok(!f.sent.some(v=>v.image||v.sticker));assert.ok(!f.sent.some(v=>v.react?.text==='✅'));});
test('quote escapes XML and produces a valid WebP when profile photo is unavailable',async()=>{assert.ok(quoteSVG('<nome>','a & b').toString().includes('&lt;nome&gt;'));const f=socket();await createLocalMedia()('qc')(f.sock,context());assert.equal((await sharp(f.sent.find(v=>v.sticker).sticker).metadata()).format,'webp');});
test('audio effects are fixed filters and reject arbitrary filter input',async()=>{assert.deepEqual(Object.keys(FILTERS),['estourado','esquilo','grave','lento']);const f=socket();await createLocalMedia()('efeito')(f.sock,context(['unknown;sh']));assert.ok(f.sent.some(v=>v.text?.includes('Use !efeito')));assert.ok(!f.sent.some(v=>v.audio));});
test('real FFmpeg extracts MP3 and returns Opus voice notes for every supported effect',async t=>{
 const os=require('node:os'),path=require('node:path'),exec=require('node:util').promisify(require('node:child_process').execFile);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lobo-convert-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const video=path.join(dir,'input.mp4');await exec(require('@ffmpeg-installer/ffmpeg').path,['-y','-f','lavfi','-i','color=c=black:s=32x32:d=0.3','-f','lavfi','-i','sine=frequency=440:duration=0.3','-c:v','mpeg4','-c:a','aac','-shortest',video]);
 const bytes=fs.readFileSync(video);
 const mp3=socket();await createLocalMedia({read:async()=>bytes})('tomp3')(mp3.sock,context());
 assert.ok(mp3.sent.find(v=>v.audio)?.audio.length>100);assert.equal(mp3.sent.find(v=>v.audio).mimetype,'audio/mpeg');
 for(const effect of Object.keys(FILTERS)){
  const f=socket();await createLocalMedia({read:async()=>bytes})('efeito')(f.sock,context([effect]));
  const voice=f.sent.find(v=>v.audio);assert.ok(voice,effect);assert.equal(voice.audio.subarray(0,4).toString(),'OggS');assert.equal(voice.ptt,true);
 }
});
test('hidetag is registered with group/admin requirements and existing toimg aliases survive',()=>{
 const defs=new Map([['toimg',{aliases:['stickertoimg']}]]);
 require('../src/commands/local-media').register(def=>defs.set(def.name,def),defs);
 assert.equal(defs.get('hidetag').groupOnly,true);assert.equal(defs.get('hidetag').minLevel,1);assert.equal(defs.get('hidetag').adminOnly,true);
 assert.deepEqual(defs.get('toimg').aliases,['stickertoimg']);
});

test('image captions still select the direct image when replying to plain text',()=>{const image={caption:'!sfundo',contextInfo:{quotedMessage:{conversation:'Mensagem anterior'}}};const ctx={msg:{message:{imageMessage:image}}};assert.equal(require('../src/commands/local-media').mediaNode(ctx,'image'),image);});
test('sfundo finds the quoted photo past unrelated message metadata and wrappers',()=>{
 const image={mimetype:'image/jpeg'};
 const ctx={msg:{message:{ephemeralMessage:{message:{messageContextInfo:{contextInfo:{mentionedJid:[]}},extendedTextMessage:{text:'!sfundo',contextInfo:{quotedMessage:{ephemeralMessage:{message:{imageMessage:image}}}}}}}}}};
 assert.equal(require('../src/commands/local-media').mediaNode(ctx,'image'),image);
});
test('hidetag sends hidden mentions for a real group admin and rejects forged member role flags',async()=>{
 const group='1515151515@g.us',admin='5511976543210@s.whatsapp.net',member='5511965432109@s.whatsapp.net',bot='5511900000000@s.whatsapp.net';
 const defs=new Map();require('../src/commands/local-media').register(def=>defs.set(def.name,def),defs);
 const sent=[],sock={user:{id:bot},groupMetadata:async()=>({id:group,owner:admin,participants:[{id:admin,admin:'superadmin'},{id:member},{id:bot,admin:'admin'}]}),sendMessage:async(_,payload)=>sent.push(payload)};
 const ctx={jid:group,isGroup:true,sender:admin,senderNumber:admin.split('@')[0],args:['Aviso','da','matilha'],msg:{key:{id:'hide'}}};
 await defs.get('hidetag').handler(sock,ctx);
 assert.equal(sent.at(-1).text,'Aviso da matilha');assert.deepEqual(sent.at(-1).mentions,[admin,member,bot]);
 sent.length=0;await defs.get('hidetag').handler(sock,{...ctx,sender:member,senderNumber:member.split('@')[0],senderLevel:3,isOwner:true});
 assert.ok(sent.length);assert.ok(!sent.some(payload=>payload.mentions));
});
}

// ── test/migrations-concurrency.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const Database = require('better-sqlite3');
const { migrations } = require('../src/config/migrations');

const script = `
const Database = require(${JSON.stringify(require.resolve('better-sqlite3'))});
const db = new Database(process.argv[1]);
db.pragma('journal_mode = WAL');
console.log = () => {};
require(${JSON.stringify(path.join(__dirname, '../src/config/migrations'))}).runMigrations(db);
`;

test('vários processos migrando o mesmo banco novo não colidem', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-migrations-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'fresh.db');
  // O modo WAL é definido uma vez, antes da corrida (em produção ele também é definido uma única vez, numa só
  // conexão). Trocar o modo do arquivo a partir de vários processos ao mesmo tempo pode devolver SQLITE_BUSY na
  // hora, sem esperar o timeout: é comportamento do SQLite, não das migrações. O banco continua novo (sem tabelas)
  // e o que a corrida testa é a aplicação simultânea das migrações.
  const seed = new Database(file);
  seed.pragma('journal_mode = WAL');
  seed.close();
  const runs = Array.from({ length: 6 }, () => new Promise(resolve => {
    const child = spawn(process.execPath, ['-e', script, file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', code => resolve({ code, stderr }));
  }));
  for (const result of await Promise.all(runs)) assert.equal(result.code, 0, result.stderr);
  const db = new Database(file, { readonly: true });
  t.after(() => db.close());
  assert.deepEqual(db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map(row => row.version), migrations.map(item => item.version));
});
}

// ── test/bronxys.test.js ──
{
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Readable}=require('node:stream');
const {createClient,publicURL,publicAddress}=require('../src/integrations/bronxys/client');
const {createHandler,definitions,safeText}=require('../src/integrations/bronxys/handler');
const lookup=async()=>[{address:'8.8.8.8',family:4}];
test('Bronxys encodes query and key without letting query inject API parameters',async()=>{
 let request;const client=createClient({getKey:()=> 'test-key',lookup,request:async opts=>{request=opts;return {status:200,headers:{},data:{cep:'01001000'}};}});
 await client.json('consultacep',{cep:'12&apikey=other'});const url=new URL(request.url);
 assert.equal(url.origin,'https://api.bronxyshost.com.br');assert.equal(url.searchParams.get('cep'),'12&apikey=other');assert.equal(url.searchParams.get('apikey'),'test-key');assert.equal(request.maxRedirects,0);
});
test('missing key, auth, quotas and transport errors never expose key or request URL',async()=>{
 assert.throws(()=>createClient({getKey:()=>''}).endpoint('play'),/BRONXYS_KEY/);
 for(const status of [401,429]) {const client=createClient({getKey:()=> 'private-fixture',lookup,request:async()=>({status,headers:{},data:{}})});await assert.rejects(client.json('play'),e=>e.message===(status===401?'BRONXYS_AUTH':'BRONXYS_QUOTA'));}
 const client=createClient({getKey:()=> 'private-fixture',lookup,request:async()=>{throw Error('request url contains private-fixture');}});await assert.rejects(client.json('play'),e=>e.message==='BRONXYS_SERVICE');
});
test('SSRF blocks private IPv4 and IPv6 but accepts public API addresses',async()=>{
 for(const address of ['127.0.0.1','10.1.2.3','169.254.169.254','::1','::ffff:127.0.0.1','fc00::1'])assert.equal(publicAddress(address),false,address);
 for(const address of ['172.67.220.69','104.21.67.94','2606:4700:3035::6815:435e'])assert.ok(publicAddress(address),address);
 await assert.rejects(publicURL('http://localhost',async()=>[{address:'127.0.0.1',family:4}]),/BRONXYS_URL/);
 await assert.rejects(publicURL('file:///etc/passwd'),/BRONXYS_URL/);
});
test('redirect is checked and private destination never requested',async()=>{
 let calls=0;const client=createClient({getKey:()=> 'test-key',lookup,request:async()=>{calls++;return {status:302,headers:{location:'http://127.0.0.1/secret'},data:Readable.from([])};}});
 await assert.rejects(client.json('play'),/BRONXYS_URL/);assert.equal(calls,1);
});
test('play delivers an MP3 file instead of just a link and cleans all temporary files',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'bronxys-play-test-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const sent=[];
 const client={configured:()=>true,endpoint:()=> 'https://example.org/media',download:async(url,dest)=>{await fs.writeFile(dest,'audio bytes');return 'audio/mpeg';}};
 const handler=createHandler(definitions.find(d=>d.name==='play'),{client,metadata:async()=>null,tempRoot:directory,convert:(input,out)=>fs.copyFile(input,out)});
 await handler({sendMessage:async(jid,payload)=>sent.push(payload)},{jid:'123@g.us',args:['Nome','da','música'],msg:{}});
 assert.ok(Buffer.isBuffer(sent[0].audio));assert.equal(sent[0].mimetype,'audio/mpeg');assert.ok(sent[0].fileName.endsWith('.mp3'));assert.deepEqual(await fs.readdir(directory),[]);
});
test('CEP uses actual supplied digits and JSON query does not upload WhatsApp content',async()=>{
 let params;const handler=createHandler(definitions.find(d=>d.name==='cep'),{client:{configured:()=>true,json:async(endpoint,value)=>{params=value;return {cep:value.cep};}}});
 const sent=[];await handler({sendMessage:async(jid,value)=>sent.push(value)},{jid:'123@g.us',args:['12345-678'],msg:{}});assert.equal(params.cep,'12345678');assert.ok(sent[0].text.includes('12345678'));
});
test('catalog does not repeat commands; key is redacted from responses',()=>{
 const names=definitions.map(d=>d.name);assert.equal(names.length,new Set(names).size);assert.equal(safeText('https://example.org?apikey=test-key','test-key'),'https://example.org?apikey=[protegido]');
});
test('API wrappers are unwrapped and failed downloads leave no temporary files',async t=>{
 const client=createClient({getKey:()=> 'test-key',lookup,request:async()=>({status:200,headers:{},data:{success:true,data:{cep:'12345678'}}})});
 assert.deepEqual(await client.json('consultacep'),{cep:'12345678'});
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'bronxys-fail-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const handler=createHandler(definitions.find(d=>d.name==='play'),{metadata:async()=>null,tempRoot:directory,client:{configured:()=>true,endpoint:()=> 'https://example.org',download:async(url,file)=>{await fs.writeFile(file,'partial');throw Error('private-fixture-url-and-key');}}});
 const sent=[];await handler({sendMessage:async(jid,data)=>sent.push(data)},{jid:'123@g.us',args:['teste'],msg:{}});
 assert.equal(sent[0].text.includes('private-fixture'),false);assert.deepEqual(await fs.readdir(directory),[]);
});
test('API registration keeps existing commands and groups art styles without collisions',()=>{
 const {registerBronxys}=require('../src/integrations/bronxys/register');
 const existing={name:'moeda',handler:()=>{}},registry=new Map([['moeda',existing]]);
 const register=def=>{for(const key of [def.name,...def.aliases||[]]){assert.equal(registry.has(key),false,key);registry.set(key,def);}};
 registerBronxys(register,registry);
 assert.equal(registry.get('moeda'),existing);assert.equal(registry.get('neongreen').name,'logos');assert.equal(registry.get('pergunta').category,'ia');assert.equal(registry.get('apibronxys').minLevel,3);
});
test('API configuration rejects members and group key disclosure; owner confirmation never repeats key',async()=>{
 const vm=require('node:vm'),read=require('node:fs'),module={exports:{}};let writes=0;
 vm.runInNewContext(read.readFileSync(path.join(__dirname,'../src/commands/bronxys-config.js'),'utf8'),{module,process:{env:{}},require:name=>{
  if(name==='../menus/render')return {frameNotice:(title,lines)=>title+'\n'+lines.join('\n')};
  if(name==='../ui/text')return require('../src/ui/text');
  if(name==='../config')return {get:()=> '!'};
  if(name==='../../package.json')return {version:'test-version'};
  if(name==='../integrations/bronxys/client')return {createClient:()=>({json:async()=>({cep:'01001000'})})};
  if(name==='../utils/owners')return {ownerNumbers:()=> ['owner']};
  if(name==='./update')return {verifiedOwner:async(sock,ctx)=>ctx.sender==='trusted'};
  if(name==='../integrations/bronxys/key')return {getKey:()=> 'private-fixture',setKey:()=>writes++};
  throw Error(name);
 }});
 const sent=[],sock={sendMessage:async(jid,data)=>sent.push(data.text)};
 for(const [sender,jid,args]of [['member','1@s.whatsapp.net'],['trusted','123@g.us'],['trusted','1@s.whatsapp.net'],['trusted','1@s.whatsapp.net',['status']],['trusted','1@s.whatsapp.net',['testar']]])await module.exports.apiBronxys(sock,{sender,jid,args:args||['chave','private-fixture'],msg:{}});
 assert.ok(sent.some(text=>text.includes('test-version')));
 assert.ok(sent.some(text=>text.includes('API respondeu')));
 assert.equal(writes,1);assert.ok(sent.every(text=>!text.includes('private-fixture')));
});
test('play sends actual metadata and downloads the exact selected video',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'bronxys-info-test-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const sent=[];let params;
 const info={url:'https://www.youtube.com/watch?v=abcdefghijk',title:'Quintal da Magia',timestamp:'11:25',ago:'há 4 anos',author:{name:'Canal original'},description:'Descrição exata\nSem cortes.'};
 const client={configured:()=>true,endpoint:(endpoint,value)=>{params=value;return 'https://example.org/media';},download:async(url,dest)=>{await fs.writeFile(dest,'audio bytes');return 'audio/mpeg';}};
 await createHandler(definitions.find(d=>d.name==='play'),{client,metadata:async()=>info,tempRoot:directory,convert:(input,out)=>fs.copyFile(input,out)})({sendMessage:async(jid,payload)=>sent.push(payload)},{jid:'123@g.us',args:['cantiga'],msg:{}});
 assert.equal(params.nome_url,info.url);assert.ok(Buffer.isBuffer(sent[0].audio));assert.ok(sent[1].text.includes(info.description));assert.ok(sent[1].text.includes('11:25'));assert.equal(sent[0].fileName,'Quintal da Magia.mp3');
});
}

// ── test/group-bot-switch.test.js ──
{

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');

test('boton e botoff pelo fluxo de mensagens com dois grupos e um privado', async t => {
  // A aplicação abre data/lobo.db em relação ao código. Esta instalação usa somente dados temporários.
  const project = path.resolve(__dirname, '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-switch-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(project, 'src'), path.join(root, 'src'), {
    recursive: true, filter: name => path.basename(name) !== 'assets',
  });
  for (const name of ['addons', 'node_modules', 'package.json'])
    fs.symlinkSync(path.join(project, name), path.join(root, name));
  const load = createRequire(path.join(root, 'package.json'));
  const a = '12010001@g.us', b = '12010002@g.us';
  const ownerNumber = '5511990000001', owner = ownerNumber + '@s.whatsapp.net';
  const member = '5511990000002@s.whatsapp.net', admin = '5511990000003@s.whatsapp.net';
  const bot = '5511990000004@s.whatsapp.net';
  for (const [key, value] of Object.entries({ BOT_OWNER: ownerNumber, PREFIX: '#', CMD_COOLDOWN_MS: '1' })) {
    const prior = process.env[key];
    process.env[key] = value;
    t.after(() => { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; });
  }
  const sent = [];
  const sock = {
    user: { id: bot },
    groupMetadata: async id => ({ id, subject: 'Grupo', participants: [
      { id: owner }, { id: member }, { id: admin, admin: 'admin' }, { id: bot },
    ] }),
    sendMessage: async (jid, content) => { sent.push({ jid, ...content }); },
  };
  load('./src/handlers/commands').loadAllCommands();
  const { handleMessage } = load('./src/handlers/message');
  const { getStore, createPolicyStore } = load('./src/activations/store');
  const store = getStore();
  const api = load('./src/utils/database');
  t.after(() => api.db.close());
  let id = 0;
  const send = async (chat, participant, body) => {
    // O relógio avança além do cooldown configurado também em máquinas rápidas.
    await new Promise(resolve => setTimeout(resolve, 2));
    const start = sent.length;
    await handleMessage(sock, { key: { id: 'message-' + ++id, remoteJid: chat, participant },
      message: { conversation: body }, pushName: 'Jogador' });
    await load('./src/ui/reactions').reactions.drain();
    return sent.slice(start);
  };
  const activity = () => api.db.prepare('SELECT sum(message_count) AS count FROM activity_log WHERE group_id=?').get(a).count;
  const reply = (messages, regex) => assert.ok(messages.some(m => regex.test(m.text || '')), regex.toString());

  reply(await send(a, member, '#botoff'), /acesso restrito/i);
  reply(await send(a, admin, '#botoff'), /acesso restrito/i);
  reply(await send(a, ownerNumber + '@lid', '#botoff'), /acesso restrito/i);
  assert.equal(store.isBotEnabled(a), true);
  reply(await send(a, owner, '#botoff extra'), /Use somente/);
  assert.equal(store.isBotEnabled(a), true);
  const features = store.get(a).features;
  reply(await send(a, owner, '#BotOff'), /pausado.*#boton/i);
  const count = activity();
  assert.equal(createPolicyStore(api.db).isBotEnabled(a), false);
  const manager = load('./src/activations/manager').manager;
  assert.equal(manager.isEnabled(a, 'bemvindo'), false);
  const { handleGroupParticipantsUpdate } = load('./src/handlers/groupEvents');
  const beforeJoin = sent.length;
  await handleGroupParticipantsUpdate(sock, { id: a, action: 'add', participants: [member] });
  assert.equal(sent.length, beforeJoin);
  for (const text of ['olá', '#menu', '#daily', '#comando-inexistente', '2', '#botonx', '!boton'])
    assert.deepEqual(await send(a, owner, text), [], text);
  assert.equal(activity(), count);
  reply(await send(a, member, '#boton'), /acesso restrito/i);
  assert.equal(store.isBotEnabled(a), false);
  reply(await send(a, owner, '#botoff'), /pausado/i);
  assert.equal(store.history(a).filter(row => row.feature === 'bot').length, 1);
  assert.equal(store.isBotEnabled(b), true);
  assert.ok((await send(b, member, '#uptime')).some(m => m.text));
  const broadcast = await send(b, owner, '#broadcast Boa tarde');
  assert.ok(broadcast.some(m => m.jid === b && /Boa tarde/.test(m.text)));
  assert.ok(broadcast.every(m => m.jid !== a));
  reply(await send(owner, owner, '#botoff'), /apenas em grupos/i);
  assert.equal(store.isBotEnabled(a), false);
  reply(await send(a, owner, '#boton'), /ligado neste grupo/i);
  assert.deepEqual(store.get(a).features, features);
  assert.equal(manager.isEnabled(a, 'bemvindo'), true);
  assert.ok((await send(a, member, '#uptime')).some(m => m.text));
  await send(a, owner, '#ativacoes bot off');
  assert.equal(store.isBotEnabled(a), false);
  await send(a, owner, '#ati bot on');
  assert.equal(store.isBotEnabled(a), true);
  const menu = await send(a, owner, '#menu dono');
  for (const name of ['#boton', '#botoff']) assert.ok(menu.some(m => (m.text || m.caption || '').includes(name)));
});
}

// ── test/atualizador-pequeno.test.js ──
{
// Junção de arquivos de teste pequenos (atualizador: canal de reinício, versão de release e origem das dependências).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/restart-channel.test.js ──
{
const { test } = require('node:test'), assert = require('node:assert/strict');
const { canRestart, requestRestart } = require('../src/updater/supervisor');
test('IPC backpressure is not a refusal when the send callback confirms delivery', async () => {
  const messages = [], channel = { connected: true, send(message, done) { messages.push(message); setImmediate(() => done(null)); return false; } };
  assert.equal(await requestRestart({ channel, supervised: true }), true);
  assert.deepEqual(messages, [{ type: 'lobo:restart' }]);
});
test('synchronous or asynchronous IPC errors return false without uncaught failures', async () => {
  for (const send of [() => { throw Error('closed'); }, (_message, done) => done(Error('EPIPE'))])
    assert.equal(await requestRestart({ channel: { connected: true, send }, supervised: true }), false);
});
test('unsupervised or disconnected runtime never pretends a restart was requested', async () => {
  const channel = { connected: false, send: () => assert.fail('disconnected send') };
  assert.equal(canRestart({ channel, supervised: true }), false);
  assert.equal(await requestRestart({ channel, supervised: true }), false);
  channel.connected = true;
  assert.equal(await requestRestart({ channel, supervised: false }), false);
});
test('IPC callback timeout is bounded rather than leaving an update hanging forever', async () => {
  const channel = { connected: true, send() {} };
  assert.equal(await requestRestart({ channel, supervised: true, timeoutMs: 5 }), false);
});
}

// ── test/release-version.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../scripts/build-manifest');

function fixture(t, version) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-release-version-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'lobo-bot', version }));
  return root;
}

test('official release keeps 1.0.0 consistently in package, version marker and integrity manifest', t => {
  const root = fixture(t, '1.0.0');
  const release = build(root);
  assert.equal(release.version, '1.0.0');
  assert.equal(fs.readFileSync(path.join(root, '.version'), 'utf8'), '1.0.0\n');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8')).version, '1.0.0');
});

test('release policy rejects a version increase before replacing the existing marker or manifest', t => {
  const root = fixture(t, '1.0.1');
  fs.writeFileSync(path.join(root, '.version'), '1.0.0\n');
  fs.writeFileSync(path.join(root, 'manifest.json'), 'previous-manifest');
  assert.throws(() => build(root), /deve permanecer em 1\.0\.0/);
  assert.equal(fs.readFileSync(path.join(root, '.version'), 'utf8'), '1.0.0\n');
  assert.equal(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'), 'previous-manifest');
});
}

// ── test/dependency-source.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const pkg = require('../package.json');
const lock = require('../package-lock.json');

test('instalação usa pacotes do registro em hosts com allow-git=none e allow-remote=none', () => {
  assert.equal(pkg.overrides.libsignal, '6.0.0');
  const libsignal = lock.packages['node_modules/libsignal'];
  assert.equal(libsignal.version, pkg.overrides.libsignal);
  assert.equal(libsignal.resolved, 'https://registry.npmjs.org/libsignal/-/libsignal-6.0.0.tgz');
  for (const [name, entry] of Object.entries(lock.packages)) {
    if (!name || entry.link) continue;
    assert.match(entry.resolved, /^https:\/\/registry\.npmjs\.org\//, `${name} precisa usar o registro npm`);
    assert.match(entry.integrity, /^sha512-[A-Za-z0-9+/]+=*$/, `${name} precisa ter integridade SHA-512`);
    for (const source of Object.values(entry.dependencies || {})) {
      assert.doesNotMatch(source, /^(?:git[+:]|github:|ssh:|https?:\/\/)/, `${name} não deve exigir pacotes Git ou remotos`);
    }
  }
});

test('!sfundo usa zod 3 aninhado enquanto o restante do projeto continua no zod 4', () => {
  // @imgly/background-removal-node chama z.function().args(), que só existe no zod 3.
  assert.equal(pkg.overrides['@imgly/background-removal-node'].zod, '3.25.76');
  const nested = lock.packages['node_modules/@imgly/background-removal-node/node_modules/zod'];
  assert.ok(nested, 'o lockfile precisa ter o zod aninhado da biblioteca do !sfundo');
  assert.equal(nested.version, '3.25.76');
  assert.equal(nested.resolved, 'https://registry.npmjs.org/zod/-/zod-3.25.76.tgz');
  assert.match(nested.integrity, /^sha512-/);
  const top = lock.packages['node_modules/zod'];
  assert.equal(top.version, pkg.overrides.zod);
  assert.match(top.version, /^4\./);
  assert.equal(top.resolved, `https://registry.npmjs.org/zod/-/zod-${top.version}.tgz`);
});
}
}
