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
