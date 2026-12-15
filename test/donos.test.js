'use strict';
// Junção de arquivos de teste pequenos (donos: imunidade, número de pareamento, cadastro, recursos e acesso administrativo).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/owner-immunity.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { protectedOwner, ownerNumbers } = require('../src/utils/owners');
const CREATOR = require('../src/config/creator');

test('proteção reconhece donos configurados e LID mapeado', async () => {
  const config = { get: key => ({ BOT_OWNER: '5511999999999', BOT_OWNERS: '5511888888888' }[key] || '') };
  // Os donos configurados vêm primeiro; o criador, dono absoluto, sempre fecha a lista.
  assert.deepEqual(ownerNumbers(config), ['5511999999999', '5511888888888', CREATOR.number]);
  assert.equal(ownerNumbers(config).at(-1), CREATOR.number);
  const original = process.env.BOT_OWNER;
  const additional = process.env.BOT_OWNERS;
  process.env.BOT_OWNER = '5511999999999';
  process.env.BOT_OWNERS = '5511888888888';
  try {
    assert.equal(await protectedOwner({}, '5511999999999@s.whatsapp.net'), true);
    assert.equal(await protectedOwner({}, CREATOR.number + '@s.whatsapp.net'), true);
    assert.equal(await protectedOwner({}, '5511777777777@s.whatsapp.net'), false);
    const sock = { signalRepository: { lidMapping: {
      getPNForLID: async () => '5511999999999@s.whatsapp.net',
    } } };
    assert.equal(await protectedOwner(sock, '999999@lid'), true);
    const creator = { signalRepository: { lidMapping: {
      getPNForLID: async () => CREATOR.number + '@s.whatsapp.net',
    } } };
    assert.equal(await protectedOwner(creator, '888888@lid'), true);
    const unrelated = { signalRepository: { lidMapping: {
      getPNForLID: async () => '5511777777777@s.whatsapp.net',
    } } };
    assert.equal(await protectedOwner(unrelated, '777777@lid'), false);
  } finally {
    if (original === undefined) delete process.env.BOT_OWNER; else process.env.BOT_OWNER = original;
    if (additional === undefined) delete process.env.BOT_OWNERS; else process.env.BOT_OWNERS = additional;
  }
});

test('LID não resolvido bloqueia punição em vez de assumir que é membro comum', async () => {
  await assert.rejects(protectedOwner({}, '999999@lid'), /validar/);
});
}

// ── test/pairing-number.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { choosePairingNumber } = require('../src/utils/pairing-number');

test('pareamento pede o número e não usa configuração antiga ou dono', async () => {
  const before = process.env.PAIRING_NUMBER;
  process.env.PAIRING_NUMBER = '5543920030769';
  let calls = 0;
  try {
    assert.equal(await choosePairingNumber(async () => { calls++; return '5511987654321'; }), '5511987654321');
    assert.equal(calls, 1);
  } finally {
    if (before === undefined) delete process.env.PAIRING_NUMBER;
    else process.env.PAIRING_NUMBER = before;
  }
});

test('não gera alvo vazio ou inválido e solicita novamente', async () => {
  const replies = ['', '', 'numero5511987654321', '', '5511987654321'];
  assert.equal(await choosePairingNumber(async () => replies.shift()), '5511987654321');
  assert.equal(replies.length, 0);
});


test('painel apresenta etapas, exemplo e permissões e repete a pergunta diretamente após erro', async () => {
  const prompts = [], answers = ['texto inválido', '5511987654321'];
  const result = await choosePairingNumber(async question => { prompts.push(question); return answers.shift(); });
  assert.equal(result,'5511987654321');
  assert.equal(prompts.length,2);
  for (const value of ['CONECTAR WHATSAPP','5543999999999','55 → DDI','43 → DDD','999999999 → Número','Use somente números'])
    assert.ok(prompts[0].includes(value));
  assert.ok(prompts[1].includes('Número inválido'));
  assert.ok(prompts[1].endsWith('> 🌹 AGUARDANDO NÚMERO\n'));
  const { width } = require('../src/ui/text');
  for (const line of prompts[0].split('\n').filter(line => /^[╭╰]/u.test(line))) assert.ok(width(line) <= 26);
});


test('painel rejeita símbolos e separadores conforme instruções', async () => {
  const answers = ['+5543999999999','55 43 999999999','55-43-999999999','(55)43999999999','5543999999999'];
  let prompts = 0;
  assert.equal(await choosePairingNumber(async () => { prompts++; return answers.shift(); }), '5543999999999');
  assert.equal(prompts, 5);
});
}

// ── test/owner-setup.test.js ──
{

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ensureOwner } = require('../src/config/owner-setup');

const OWNER = '5511987654321';
const OTHER = '5543987654321';

function fixture(t, env = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-owner-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'data/bot-owner.json');
  const save = value => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  };
  return { root, file, env, save, log: { log() {}, warn() {}, error() {} } };
}

test('BOT_OWNER explícito válido prevalece e não altera o cadastro salvo', async t => {
  const f = fixture(t, { BOT_OWNER: OWNER });
  f.save('{inválido');
  await ensureOwner({ ...f, ask: () => assert.fail('não deve perguntar') });
  assert.equal(f.env.BOT_OWNER, OWNER);
  assert.equal(fs.readFileSync(f.file, 'utf8'), '{inválido');
});

test('BOT_OWNER explícito não cria diretórios ou arquivos', async t => {
  const f = fixture(t, { BOT_OWNER: OWNER });
  await ensureOwner({ ...f, ask: () => assert.fail('não deve perguntar') });
  assert.deepEqual(fs.readdirSync(f.root), []);
});

test('BOT_OWNER explícito inválido bloqueia, mesmo com dono salvo válido', async t => {
  for (const owner of ['123', '+5511987654321', '5511-987654321', '1234567890123456']) {
    const f = fixture(t, { BOT_OWNER: owner });
    f.save({ owner: OWNER });
    await assert.rejects(ensureOwner({ ...f, ask: () => assert.fail('não deve perguntar') }), { code: 'OWNER_INVALID' });
    assert.equal(f.env.BOT_OWNER, owner);
    assert.deepEqual(JSON.parse(fs.readFileSync(f.file, 'utf8')), { owner: OWNER });
  }
});

test('dono salvo é reutilizado sem perguntar ou regravar', async t => {
  const f = fixture(t);
  f.save({ owner: OWNER });
  const before = fs.readFileSync(f.file, 'utf8');
  await ensureOwner({ ...f, ask: () => assert.fail('não deve perguntar') });
  assert.equal(f.env.BOT_OWNER, OWNER);
  assert.equal(fs.readFileSync(f.file, 'utf8'), before);
});

test('cadastro corrompido ou inválido bloqueia sem perguntar ou sobrescrever', async t => {
  for (const saved of ['{inválido', 'null', '{}', JSON.stringify({ owner: '+5511987654321' })]) {
    const f = fixture(t);
    f.save(saved);
    await assert.rejects(ensureOwner({ ...f, ask: () => assert.fail('não deve perguntar') }), { code: 'OWNER_CONFIG_INVALID' });
    assert.equal(fs.readFileSync(f.file, 'utf8'), saved);
    assert.equal(f.env.BOT_OWNER, undefined);
  }
});

test('primeiro início repete entradas inválidas e salva dono privado para o próximo início', async t => {
  const f = fixture(t, { BOT_OWNERS: OTHER, DEVELOPER_CONTACT: OTHER });
  const answers = ['', 'abc', '123', OWNER];
  let prompts = 0;
  await ensureOwner({ ...f, ask: async question => {
    assert.equal(typeof question, 'string');
    assert.ok(prompts < answers.length, 'não deve perguntar após receber um dono válido');
    return answers[prompts++];
  } });
  assert.equal(prompts, 4);
  assert.equal(f.env.BOT_OWNER, OWNER);
  assert.deepEqual(JSON.parse(fs.readFileSync(f.file, 'utf8')), { owner: OWNER });
  assert.deepEqual(fs.readdirSync(path.dirname(f.file)), ['bot-owner.json']);
  if (process.platform !== 'win32') assert.equal(fs.statSync(f.file).mode & 0o777, 0o600);

  const nextEnv = {};
  await ensureOwner({ ...f, env: nextEnv, ask: () => assert.fail('não deve perguntar novamente') });
  assert.equal(nextEnv.BOT_OWNER, OWNER);
});

test('console indisponível rejeita sem salvar um dono', async t => {
  const f = fixture(t);
  await assert.rejects(ensureOwner({ ...f, ask: async () => { throw new Error('console fechado'); } }));
  assert.equal(f.env.BOT_OWNER, undefined);
  assert.equal(fs.existsSync(f.file), false);
});
}

// ── test/owner-features.test.js ──
{
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Database=require('better-sqlite3');
const {runMigrations}=require('../src/config/migrations');
const {createSettings}=require('../src/security/settings');
const {applyDonation}=require('../src/security/wok-donation');
test('cadastro de donos persiste, tem auditoria e mantém cache após falha de escrita', t=>{
  const db=new Database(':memory:');t.after(()=>db.close());runMigrations(db);
  const settings=createSettings(db);
  settings.set('owners',['5511999999999'],'owner','owners.adicionar');
  assert.deepEqual(createSettings(db).get('owners',[]),['5511999999999']);
  const clone=settings.get('owners',[]);clone.push('fake');assert.equal(settings.get('owners',[]).length,1);
  db.exec("CREATE TRIGGER fail_settings BEFORE UPDATE ON bot_settings BEGIN SELECT RAISE(ABORT,'test failure'); END");
  assert.throws(()=>settings.set('owners',[],'owner'));
  assert.deepEqual(settings.get('owners',[]),['5511999999999']);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM security_audit').get().n,1);
});
test('doação exige dono, valida limites e saldo, registra emissão e não duplica', ()=>{
  const actor='5543920030769@s.whatsapp.net',target='5511999999999@s.whatsapp.net';
  const game={players:{[target]:{coins:100,banned:false}},donations:{}};
  const request={actor,target,amount:50,event:'message-id',now:1};
  assert.throws(()=>applyDonation(game,request,[]),/donos/);
  for(const amount of [-1,0,1.2,1000001]) assert.throws(()=>applyDonation(game,{...request,amount},[actor.split('@')[0]]));
  const result=applyDonation(game,request,[actor.split('@')[0]]);
  assert.equal(result.after,150);assert.equal(game.players[target].coins,150);
  assert.ok(applyDonation(game,request,[actor.split('@')[0]]).duplicate);
  assert.equal(game.players[target].coins,150);
  assert.throws(()=>applyDonation({players:{}},request,[actor.split('@')[0]]),/perfil válido/);
  game.players[target].coins=Number.MAX_SAFE_INTEGER;
  assert.throws(()=>applyDonation(game,{...request,event:'other'},[actor.split('@')[0]]),/limite seguro/);
});
test('painel de donos recusa membros e reserva cadastro ao principal',async t=>{
  const db=new Database(':memory:');t.after(()=>db.close());runMigrations(db);
  const settings=createSettings(db),sent=[];let actor={owner:false,phone:'5511999999999@s.whatsapp.net'};
  const file=require('node:path').join(__dirname,'../src/commands/owners.js');
  const native=require('node:module').createRequire(file),loaded={exports:{}};
  const mocks={'../activations/access':{resolveActor:async()=>actor},'../security/settings':settings,'../config':{get:key=>key==='BOT_OWNER'?'5543920030769':key==='PREFIX'?'!':''}};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(file,'utf8'),{module:loaded,require:id=>mocks[id]||native(id)});
  const ctx={jid:'test',args:['adicionar','5511888888888'],msg:{}};
  const sock={sendMessage:async(_,c)=>sent.push(c.text)};
  await loaded.exports.owners(sock,ctx);assert.match(sent.at(-1),/exclusivo/);
  actor.owner=true;await loaded.exports.owners(sock,ctx);assert.match(sent.at(-1),/principal/);
  actor.phone='5543920030769@s.whatsapp.net';await loaded.exports.owners(sock,ctx);
  assert.deepEqual(settings.get('owners',[]),['5511888888888']);
});

test('antirroubo isola grupos, restaura mudança não autorizada e aceita autorizado',async t=>{
 const db=new Database(':memory:');t.after(()=>db.close());runMigrations(db);
 const service=require('../src/security/groups/service').createSecurity({db,owners:()=>['5543920030769'],botAdmin:()=>false});
 const guard=require('../src/security/group-guard').createGuard(service),A='1@g.us',B='2@g.us',bot='5511977777777@s.whatsapp.net',trusted='5511999999999@s.whatsapp.net',intruder='5511888888888@s.whatsapp.net';
 guard.save(A,{enabled:true,allowed:[trusted],subject:'Original',desc:'Regras',restrict:true,announce:false},'owner','enable');
 assert.equal(guard.get(B).enabled,false);
 const calls=[],meta={subject:'Modificado',participants:[{id:bot,admin:'admin'},{id:trusted,admin:'admin'},{id:intruder,admin:'admin'}]};
 const sock={user:{id:bot},groupMetadata:async()=>structuredClone(meta),groupUpdateSubject:async(_,value)=>{calls.push(value);meta.subject=value;},sendMessage:async()=>{}};
 await guard.enforce(sock,{id:A,author:intruder,subject:'Modificado'});
 assert.deepEqual(calls,['Original']);assert.equal(guard.get(A).subject,'Original');
 meta.subject='Novo nome';await guard.enforce(sock,{id:A,author:trusted,subject:'Novo nome'});
 assert.equal(guard.get(A).subject,'Novo nome');assert.equal(calls.length,1);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM group_audit_log').get().n,2);
});

test('menus enviam capa de foto/GIF com texto e fazem fallback sem apagar comandos',async t=>{
  const fs=require('node:fs/promises'),path=require('node:path');
  const directory=await fs.mkdtemp(path.join(require('node:os').tmpdir(),'lobo-menu-media-'));
  t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const {sendMenu}=require('../src/menus/media');const messages=[];
  const sock={sendMessage:async(_,content)=>messages.push(content)},ctx={jid:'group',msg:{}};
  await fs.writeFile(path.join(directory,'abc.jpg'),'image fixture');
  await sendMenu(sock,ctx,'!menu jogos',{directory,getMedia:()=>({type:'image',file:'abc.jpg'})});
  assert.ok(Buffer.isBuffer(messages.at(-1).image));assert.equal(messages.at(-1).caption,'!menu jogos');
  await fs.writeFile(path.join(directory,'abc.mp4'),'video fixture');
  await sendMenu(sock,ctx,'!menu jogos',{directory,getMedia:()=>({type:'video',file:'abc.mp4'})});
  assert.equal(messages.at(-1).gifPlayback,true);
  await sendMenu(sock,ctx,'!menu jogos',{directory,getMedia:()=>({type:'image',file:'../secret.jpg'})});
  assert.equal(messages.at(-1).text,'!menu jogos');
  await sendMenu(sock,ctx,'!menu jogos',{directory,getMedia:()=>({type:'image',file:'missing.jpg'})});
  assert.equal(messages.at(-1).text,'!menu jogos');
});

test('restaurar capa padrão exige dono e reativa animação após capa removida ou personalizada',async()=>{
  const settings=new Map([['menu-media',{type:'image',file:'abc.jpg'}],['menu-default-disabled',true]]);
  let owner=false;const sent=[];
  const file=require('node:path').join(__dirname,'../src/commands/menu-photo.js');
  const native=require('node:module').createRequire(file),loaded={exports:{}};
  const mocks={'../activations/access':{resolveActor:async()=>({owner,phone:'5511999999999@s.whatsapp.net'})},
    '../security/settings':{set:(key,value)=>settings.set(key,value)},'../config':{get:()=>'$'}};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(file,'utf8'),{module:loaded,require:id=>mocks[id]||native(id)});
  const sock={sendMessage:async(_,content)=>sent.push(content.text)},ctx={jid:'test',args:['padrao'],msg:{}};
  await loaded.exports.menuPhoto(sock,ctx);
  assert.equal(settings.get('menu-media').file,'abc.jpg');assert.equal(settings.get('menu-default-disabled'),true);
  owner=true;await loaded.exports.menuPhoto(sock,ctx);
  assert.equal(settings.get('menu-media'),null);assert.equal(settings.get('menu-default-disabled'),false);
  assert.match(sent.at(-1),/restaurada/);assert.match(sent.at(-1),/\$menu/);
});
}

// ── test/admin-owner-access.test.js ──
{

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const CREATOR = require('../src/config/creator');

const BUYER = '5511999912345', OUTSIDER = '5511777712345@s.whatsapp.net';
const LID = '780001234567890@lid', TARGET = '5511555512345@s.whatsapp.net';
const GROUP = '120600000005@g.us';

function isolated(relative, mocks) {
  const filename = path.join(__dirname, '..', relative);
  const loaded = new Module(filename, module), native = Module.createRequire(filename);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = name => Object.hasOwn(mocks, name) ? mocks[name] : native(name);
  loaded._compile(fs.readFileSync(filename, 'utf8'), filename);
  return loaded.exports;
}

function fixture({ sender = LID, alternative, mapping = null, registered = [], conflict = false } = {}) {
  const config = { get: key => key === 'BOT_OWNER' ? BUYER : '' };
  const replies = [], effects = [], checkedAdmins = [];
  const sock = {
    user: { id: '5511666612345@s.whatsapp.net' },
    groupMetadata: async () => { throw Error('metadata indisponível'); },
    signalRepository: { lidMapping: { getPNForLID: async () => mapping } },
    sendMessage: async (_, payload) => replies.push(payload.text),
  };
  const access = isolated('src/activations/access.js', {
    '../config': config,
    '../security/groups/service': { security: () => ({ permissions: { context: async () => ({ actor: { known: false, level: 0, conflict } }) } }) },
  });
  const admin = isolated('src/commands/admin.js', {
    '../activations/access': access,
    '../utils/owners': { ownerNumbers: () => require('../src/utils/owners').ownerNumbers(config) },
    '../utils/database': {
      isBotAdmin(jid) { checkedAdmins.push(jid); return registered.includes(jid); },
      addBotAdmin: jid => effects.push(['add', jid]),
      removeBotAdmin: jid => effects.push(['remove', jid]),
      db: { prepare(sql) { return {
        all() { assert.match(sql, /SELECT jid FROM groups/); effects.push(['broadcast']); return []; },
      }; } },
    },
    '../utils/helpers': {
      cleanJid: jid => jid.replace(/:\d+(?=@)/, ''), getNumber: jid => jid.split('@')[0],
      sleep: async () => assert.fail('nenhum grupo real deve receber broadcast'),
    },
    '../ui/text': { card: (title, lines) => [title, ...lines].join('\n'), mono: String, command: String },
    // Agendador central de verdade para interpretar o horário; só a gravação é simulada.
    '../scheduler/service': { ...require('../src/scheduler/service'), scheduler: () => ({ add(item) {
      effects.push(['schedule', item.chat, item.text, item.cron, item.kind]);
      return { id: 7, cron_expr: item.cron, payload: item.text, next: Date.now() + 60_000 };
    } }) },
    './ping': { ping() {} },
  });
  const context = args => ({
    jid: GROUP, sender, senderNumber: sender.split('@')[0], isGroup: true, args,
    msg: { key: { id: 'admin-owner-test', remoteJid: GROUP, participant: sender, participantAlt: alternative },
      message: { extendedTextMessage: { contextInfo: { mentionedJid: [TARGET] } } } },
  });
  return { sock, admin, context, replies, effects, checkedAdmins };
}

for (const [role, number] of [['comprador', BUYER], ['criador', CREATOR.number]]) {
  for (const source of ['telefone', 'alternativa', 'mapeamento']) {
    test(`${role} executa todos os comandos administrativos com identidade por ${source}`, async () => {
      const phone = number + '@s.whatsapp.net';
      const f = fixture({ sender: source === 'telefone' ? phone : LID,
        alternative: source === 'alternativa' ? phone : undefined, mapping: source === 'mapeamento' ? phone : null });
      await f.admin.addAdmin(f.sock, f.context([]));
      await f.admin.removeAdmin(f.sock, f.context([]));
      await f.admin.broadcast(f.sock, f.context(['Aviso de teste']));
      await f.admin.agendarMensagem(f.sock, f.context(['0 8 * * *', 'Bom dia']));
      assert.deepEqual(f.effects, [['add', TARGET], ['remove', TARGET], ['broadcast'],
        ['schedule', GROUP, 'Bom dia', '0 8 * * *', 'mensagem']]);
      assert.ok(f.replies.every(text => !text.includes('Apenas o dono')));
    });
  }
}

for (const registration of ['telefone', 'jid']) {
  test(`admin do bot explicitamente cadastrado por ${registration} mantém acesso ao handler`, async () => {
    const f = fixture({ mapping: OUTSIDER, registered: [registration === 'telefone' ? OUTSIDER : LID] });
    await f.admin.addAdmin(f.sock, f.context([]));
    assert.deepEqual(f.effects, [['add', TARGET]]);
  });
}

test('campos de dono e senderNumber falsificados não autorizam o handler', async () => {
  const f = fixture({ sender: OUTSIDER });
  const ctx = { ...f.context([]), senderNumber: BUYER, senderLevel: 3, owner: true, isOwner: true };
  await f.admin.addAdmin(f.sock, ctx);
  assert.deepEqual(f.effects, []);
  assert.match(f.replies.at(-1), /Apenas o dono/);
  assert.ok(!f.checkedAdmins.includes(BUYER));
});

test('conflito de identidade bloqueia até um LID cadastrado como admin do bot', async () => {
  const f = fixture({ alternative: BUYER + '@s.whatsapp.net', mapping: OUTSIDER, registered: [LID], conflict: true });
  await f.admin.addAdmin(f.sock, f.context([]));
  assert.deepEqual(f.effects, []);
  assert.match(f.replies.at(-1), /Apenas o dono/);
});

test('sem chave autenticada não há permissão por campos do contexto', async () => {
  const f = fixture();
  await f.admin.addAdmin(f.sock, { ...f.context([]), senderNumber: BUYER, msg: {} });
  assert.deepEqual(f.effects, []);
  assert.match(f.replies.at(-1), /Apenas o dono/);
});
}

// ── test/message-owner-identity.test.js ──
{

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const CREATOR = require('../src/config/creator');

const BUYER = '5511999912345', OUTSIDER = '5511777712345@s.whatsapp.net';
const LID = '780001234567890@lid', GROUP = '120600000006@g.us';

function fixture(user, mapping = null) {
  const filename = path.join(__dirname, '../src/handlers/message.js');
  const loaded = new Module(filename, module), native = Module.createRequire(filename);
  const executed = [], errors = [], interactions = [];
  const mocks = {
    dotenv: { config() {} },
    '../activations/store': { getStore: () => ({ isBotEnabled: () => true }) },
    '../utils/owners': { ownerNumbers: () => [BUYER, CREATOR.number] },
    '../utils/helpers': {
      PREFIX: '!', BOT_NAME: 'Lobo', logger: { error: (...args) => errors.push(args) },
      cleanJid: jid => jid.replace(/:\d+(?=@)/, ''), getNumber: jid => jid.split('@')[0],
    },
    '../utils/database': { upsertUser() {}, getUser: () => ({}), upsertActivity() {}, upsertGroup() {}, getGroup: () => ({}) },
    '../core/eventBus': { bus: { emit() {} }, EVENTS: {} },
    '../core/commandRegistry': { execute: async (command, _, ctx) => executed.push({ command, ctx }) },
    './protection': { handleProtection: async () => false },
    './autoReply': { handleAutoReply() {} }, './xp': { handleXP() {} },
    '../isolation/context': { run: (_, work) => work() },
    '../automation/anti-pv': { createAntiPV: () => ({ handle: async () => false }) },
    '../services/universal-currency': { linkMessageWallet() {} },
    '../progression/service': { progression: () => ({ touch() {}, refresh: () => [] }) },
    '../economy/health': { economyHealth: () => ({ snapshot() {} }) },
    '../activations/interaction': { interaction: () => ({ handle: async (_, __, text) => { interactions.push(text); return true; } }) },
  };
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = name => Object.hasOwn(mocks, name) ? mocks[name] : native(name);
  loaded._compile(fs.readFileSync(filename, 'utf8'), filename);
  const sock = { user, signalRepository: { lidMapping: { getPNForLID: async () => mapping } },
    sendMessage: async () => assert.fail('nenhuma mensagem real deve ser enviada') };
  const message = (key = {}, text = '!ping') => ({ key: { id: 'message-owner-test', remoteJid: GROUP, fromMe: true, ...key }, message: { conversation: text } });
  return { ...loaded.exports, sock, message, executed, errors, interactions };
}

for (const [role, number] of [['comprador', BUYER], ['criador', CREATOR.number]]) {
  for (const source of ['telefone', 'mapeamento', 'telefone da sessão']) {
    test(`fromMe do ${role} chega ao comando com identidade por ${source}`, async () => {
      const phone = number + '@s.whatsapp.net';
      const user = source === 'telefone' ? { id: number + ':7@s.whatsapp.net', lid: LID }
        : { id: LID, lid: LID, ...(source === 'telefone da sessão' ? { phoneNumber: phone } : {}) };
      const f = fixture(user, source === 'mapeamento' ? phone : null);
      const msg = f.message({ participant: OUTSIDER, participantAlt: OUTSIDER });
      await f.handleMessage(f.sock, msg);
      assert.equal(f.executed.length, 1);
      assert.equal(f.executed[0].command, 'ping');
      assert.equal(f.executed[0].ctx.sender, source === 'telefone' ? phone : LID);
      assert.equal(f.executed[0].ctx.msg, msg);
      assert.deepEqual(f.errors, []);
    });
  }
}

for (const id of [OUTSIDER, BUYER + '@lid', CREATOR.number + '@lid']) {
  test(`fromMe de ${id} não recebe autoridade pelos dígitos ou pelo destinatário`, async () => {
    const f = fixture({ id });
    await f.handleMessage(f.sock, f.message({ remoteJid: LID, remoteJidAlt: BUYER + '@s.whatsapp.net', participantAlt: CREATOR.number + '@s.whatsapp.net' }));
    assert.deepEqual(f.executed, []);
    assert.deepEqual(f.errors, []);
  });
}

test('falha de mapeamento não autoriza LID coincidente com o número do criador', async () => {
  const f = fixture({ id: CREATOR.number + '@lid' });
  f.sock.signalRepository.lidMapping.getPNForLID = async () => { throw Error('indisponível'); };
  await f.handleMessage(f.sock, f.message());
  assert.deepEqual(f.executed, []);
  assert.deepEqual(f.errors, []);
});

test('fromMe preserva filtro de texto e respostas numéricas do painel', async () => {
  const f = fixture({ id: BUYER + '@s.whatsapp.net', lid: LID });
  await f.handleMessage(f.sock, f.message({}, 'mensagem normal'));
  assert.deepEqual(f.executed, []);
  await f.handleMessage(f.sock, f.message({}, '1'));
  assert.deepEqual(f.interactions, ['1']);
  assert.deepEqual(f.executed, []);
  assert.deepEqual(f.errors, []);
});

test('mensagens recebidas de membros continuam no pipeline normal sem serem donos', async () => {
  const f = fixture({ id: OUTSIDER });
  await f.handleMessage(f.sock, f.message({ fromMe: false, participant: OUTSIDER }));
  assert.equal(f.executed.length, 1);
  assert.equal(f.executed[0].ctx.sender, OUTSIDER);
  assert.deepEqual(f.errors, []);
});

test('mensagem sem chave de origem é ignorada', async () => {
  const f = fixture({ id: BUYER + '@s.whatsapp.net' });
  await f.handleMessage(f.sock, { message: { conversation: '!ping' } });
  assert.deepEqual(f.executed, []);
  assert.deepEqual(f.errors, []);
});
}

// ── test/creator-owner.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createSettings } = require('../src/security/settings');
const CREATOR = require('../src/config/creator');
const { ownerNumbers, configuredOwners, primaryOwner, protectedOwner, isCreator, CREATOR: EXPORTED } = require('../src/utils/owners');

const CREATOR_JID = CREATOR.number + '@s.whatsapp.net';
const PRINCIPAL = '5511999999999', EXTRA = '5511888888888';
const GROUP = '120777@g.us', GROUP_CREATOR = '5511971111111@s.whatsapp.net', ADMIN = '5511972222222@s.whatsapp.net', MEMBER = '5511973333333@s.whatsapp.net', BOT = '5511974444444@s.whatsapp.net';

// Outra instalação: BOT_OWNER aponta para outro número.
function withOwner(t, owner = PRINCIPAL, extra = '') {
  const saved = { owner: process.env.BOT_OWNER, extra: process.env.BOT_OWNERS };
  process.env.BOT_OWNER = owner; process.env.BOT_OWNERS = extra;
  t.after(() => {
    if (saved.owner === undefined) delete process.env.BOT_OWNER; else process.env.BOT_OWNER = saved.owner;
    if (saved.extra === undefined) delete process.env.BOT_OWNERS; else process.env.BOT_OWNERS = saved.extra;
  });
}

test('o criador é dono absoluto mesmo com outro BOT_OWNER, sem virar o principal', async t => {
  assert.equal(EXPORTED, CREATOR);
  assert.ok(Object.isFrozen(CREATOR));
  assert.deepEqual(Object.keys(CREATOR).sort(), ['name', 'number', 'repository']);
  const config = { get: key => ({ BOT_OWNER: PRINCIPAL, BOT_OWNERS: EXTRA }[key] || '') };
  assert.deepEqual(configuredOwners(config), [PRINCIPAL, EXTRA]);
  assert.deepEqual(ownerNumbers(config), [PRINCIPAL, EXTRA, CREATOR.number]);
  assert.equal(primaryOwner(config), PRINCIPAL);
  // Sem nenhum dono configurado, o criador continua dono mas não vira principal.
  const empty = { get: () => '' };
  assert.deepEqual(ownerNumbers(empty), [CREATOR.number]);
  assert.equal(primaryOwner(empty), '');
  // Se o próprio criador for o BOT_OWNER, ele não é duplicado.
  assert.deepEqual(ownerNumbers({ get: key => (key === 'BOT_OWNER' ? CREATOR.number : '') }), [CREATOR.number]);

  withOwner(t);
  const { resolveLevel, LEVELS } = require('../src/middlewares/permissions');
  const sock = { user: { id: BOT } };
  assert.equal(await resolveLevel(sock, CREATOR_JID, null), LEVELS.OWNER);
  assert.equal(await resolveLevel(sock, CREATOR.number + ':7@s.whatsapp.net', null), LEVELS.OWNER);
  assert.equal(await resolveLevel(sock, PRINCIPAL + '@s.whatsapp.net', null), LEVELS.OWNER);
  assert.equal(primaryOwner(), PRINCIPAL);
  assert.ok(ownerNumbers().includes(CREATOR.number));
  const { resolveActor } = require('../src/activations/access');
  const actor = await resolveActor(sock, { msg: { key: { remoteJid: CREATOR_JID, id: 'pv' } } });
  assert.equal(actor.owner, true);
});

test('@lid nunca vale como criador pelos dígitos', async t => {
  assert.equal(isCreator(CREATOR.number), true);
  assert.equal(isCreator('+' + CREATOR.number), true);
  assert.equal(isCreator(CREATOR_JID), true);
  assert.equal(isCreator(CREATOR.number + '@c.us'), true);
  assert.equal(isCreator(CREATOR.number + ':3@s.whatsapp.net'), true);
  for (const value of [CREATOR.number + '@lid', CREATOR.number + ':3@lid', CREATOR.number + '@g.us', CREATOR.number + '0', 'x' + CREATOR.number, '', null, undefined, PRINCIPAL])
    assert.equal(isCreator(value), false, String(value));

  withOwner(t);
  const { resolveLevel, LEVELS } = require('../src/middlewares/permissions');
  // Um LID com os mesmos dígitos, sem mapeamento confiável, não é o criador.
  assert.notEqual(await resolveLevel({ user: { id: BOT } }, CREATOR.number + '@lid', null), LEVELS.OWNER);
  await assert.rejects(protectedOwner({}, CREATOR.number + '@lid'), /validar/);
  const other = { signalRepository: { lidMapping: { getPNForLID: async () => MEMBER } } };
  assert.equal(await protectedOwner(other, CREATOR.number + '@lid'), false);
  // Só o mapeamento do WhatsApp (LID → telefone do criador) identifica o criador.
  const mapped = { signalRepository: { lidMapping: { getPNForLID: async () => CREATOR_JID } } };
  assert.equal(await protectedOwner(mapped, '98765@lid'), true);
});

function groupFixture(t) {
  const db = new Database(':memory:'); runMigrations(db); t.after(() => db.close());
  const meta = { id: GROUP, owner: GROUP_CREATOR, subject: 'Matilha', participants: [
    { id: GROUP_CREATOR, admin: 'superadmin' }, { id: ADMIN, admin: 'admin' }, { id: MEMBER, admin: null },
    { id: CREATOR_JID, admin: null }, { id: BOT, admin: 'admin' },
  ] };
  const sock = { user: { id: BOT }, groupMetadata: async () => structuredClone(meta), sendMessage: async () => {} };
  // Sem `owners` injetado: usa ownerNumbers() de verdade, como em produção.
  const security = require('../src/security/groups/service').createSecurity({ db, botAdmin: () => false });
  return { db, meta, sock, security };
}

test('num grupo, como membro comum, o criador é dono global e nenhum admin consegue puni-lo', async t => {
  withOwner(t);
  const x = groupFixture(t);
  const self = await x.security.permissions.context(x.sock, GROUP, CREATOR_JID);
  assert.equal(self.actor.globalOwner, true); assert.equal(self.actor.level, 5); assert.equal(self.actor.isAdmin, false);
  for (const actor of [ADMIN, GROUP_CREATOR]) {
    const c = await x.security.permissions.context(x.sock, GROUP, actor);
    const target = await c.identify(CREATOR_JID);
    for (const action of ['ban', 'mute', 'warn', 'remove', 'demote']) {
      const decision = x.security.permissions.canAct(c, action, target);
      assert.equal(decision.allowed, false, `${actor} ${action}`); assert.equal(decision.reason, 'PROTECTED_USER');
    }
    // Um membro comum continua punível pelo mesmo admin.
    assert.equal(x.security.permissions.canAct(c, 'ban', await c.identify(MEMBER)).allowed, true);
  }
  // !ban, !mute, !kick e !advertir consultam protectedOwner.
  assert.equal(await protectedOwner(x.sock, CREATOR_JID, GROUP), true);
  assert.equal(await protectedOwner(x.sock, MEMBER, GROUP), false);
  const sent = [];
  const command = require('../src/commands/warnings').createWarningCommand('add', {
    store: { add: () => assert.fail('o criador nunca recebe advertência'), get: () => 0 },
    resolveActor: async () => ({ owner: false, admin: true, botAdmin: true, phone: ADMIN, jid: ADMIN, securityLevel: 1 }),
  });
  await command({ ...x.sock, sendMessage: async (_, value) => sent.push(value.text) }, {
    jid: GROUP, command: 'advertir', args: ['@criador'], msg: { key: { remoteJid: GROUP, participant: ADMIN, id: 'warn' }, message: { extendedTextMessage: { text: '!advertir', contextInfo: { mentionedJid: [CREATOR_JID] } } } },
  });
  assert.match(sent.at(-1), /PROTEGIDO/);
});

function loadOwnersCommand(t, { actor, owner = PRINCIPAL }) {
  const db = new Database(':memory:'); runMigrations(db); t.after(() => db.close());
  const settings = createSettings(db), sent = [];
  const file = path.join(__dirname, '../src/commands/owners.js');
  const native = require('node:module').createRequire(file), loaded = { exports: {} };
  const mocks = {
    '../activations/access': { resolveActor: async () => actor },
    '../security/settings': settings,
    '../config': { get: key => ({ BOT_OWNER: owner, PREFIX: '!' }[key] || '') },
  };
  require('node:vm').runInNewContext(fs.readFileSync(file, 'utf8'), { module: loaded, require: id => mocks[id] || native(id) });
  const run = async (...args) => { await loaded.exports.owners({ sendMessage: async (_, content) => sent.push(content.text.replace(/`/g, '')) }, { jid: 'chat', args, msg: {} }); return sent.at(-1); };
  return { settings, sent, run };
}

test('!donos lista o criador primeiro e o deixa gerenciar donos junto com o principal', async t => {
  const actor = { owner: true, phone: PRINCIPAL + '@s.whatsapp.net' };
  const panel = loadOwnersCommand(t, { actor });
  const list = await panel.run('lista');
  const creatorLine = list.indexOf('💎 Criador (dono absoluto): +' + CREATOR.number);
  assert.ok(creatorLine >= 0, list);
  assert.ok(creatorLine < list.indexOf('👑 Principal: +' + PRINCIPAL), 'a lista começa pelo criador');
  assert.equal(list.split(CREATOR.number).length - 1, 1, 'o criador não se repete entre os configurados');

  assert.match(await panel.run('adicionar', CREATOR.number), /O criador é dono absoluto em qualquer instalação; não precisa ser cadastrado e não pode ser removido\./);
  assert.match(await panel.run('remover', CREATOR.number), /não pode ser removido/);
  assert.deepEqual(panel.settings.get('owners', []), []);
  await panel.run('adicionar', EXTRA);
  assert.deepEqual(panel.settings.get('owners', []), [EXTRA]);

  // O criador gerencia mesmo sem ser o BOT_OWNER.
  actor.phone = CREATOR_JID;
  await panel.run('adicionar', '5511777777777');
  assert.deepEqual(panel.settings.get('owners', []), [EXTRA, '5511777777777']);
  await panel.run('remover', EXTRA);
  assert.deepEqual(panel.settings.get('owners', []), ['5511777777777']);
  assert.match(await panel.run('remover', PRINCIPAL), /principal não pode ser removido/);

  // Outros donos e o próprio criador por LID não gerenciam.
  for (const phone of [EXTRA + '@s.whatsapp.net', CREATOR.number + '@lid', null]) {
    actor.phone = phone;
    assert.match(await panel.run('adicionar', '5511666666666'), /Somente o dono principal ou o criador podem cadastrar ou remover donos\./);
  }
  assert.deepEqual(panel.settings.get('owners', []), ['5511777777777']);
  actor.owner = false;
  assert.match(await panel.run('lista'), /exclusivo/);
});

test('!criador mostra o cartão com contato clicável e está registrado em info', async () => {
  const { creatorCard, creator } = require('../src/commands/creator');
  const text = creatorCard('!');
  assert.ok(text.includes('CRIADOR DO BOT'));
  for (const line of [
    '🐺 Criado por ' + CREATOR.name,
    '💎 Dono absoluto do projeto em qualquer instalação',
    '📞 Contato: https://wa.me/' + CREATOR.number,
    '💻 Código: https://github.com/SrOraku/lobo-bot',
  ]) assert.ok(text.includes(line), line);
  assert.ok(!/`[^`]*wa\.me/.test(text), 'o link não pode virar texto monoespaçado');
  const sent = [];
  await creator({ sendMessage: async (jid, content, options) => sent.push({ jid, content, options }) }, { jid: 'chat', msg: { key: { id: 'c' } } });
  assert.equal(sent[0].jid, 'chat'); assert.ok(sent[0].content.text.includes('https://wa.me/' + CREATOR.number));

  require('../src/handlers/commands').loadAllCommands();
  const registry = require('../src/core/commandRegistry').registry;
  const entry = registry.get('criador');
  assert.equal(entry.category, 'info');
  for (const alias of ['desenvolvedor', 'criadorbot']) { assert.ok(entry.aliases.includes(alias)); assert.equal(registry.get(alias).name, 'criador'); }
});

test('o menu de informações aponta para !criador sem mostrar números', async t => {
  withOwner(t);
  const sent = [];
  const { createMenu } = require('../src/commands/menu');
  await createMenu({ catalog: () => [], prefix: () => '!', online: () => 1 })({ sendMessage: async (_, content) => sent.push(content) }, { jid: 'chat', args: ['info'], msg: {} });
  const text = sent.map(content => content.text || content.caption || '').join('\n');
  assert.match(text.replace(/`/g, ''), /🧑‍💻 \*Criador:\* !criador/);
  assert.ok(!text.includes(CREATOR.number)); assert.ok(!text.includes(PRINCIPAL));
});

test('o número do criador só existe em src/config/creator.js', () => {
  const root = path.join(__dirname, '../src'), found = [];
  const walk = directory => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (fs.readFileSync(file).includes(CREATOR.number)) found.push(path.relative(root, file));
    }
  };
  walk(root);
  assert.deepEqual(found, [path.join('config', 'creator.js')]);
  for (const file of ['README.md', 'DEPLOY.md', '.env.example'])
    assert.ok(!fs.readFileSync(path.join(__dirname, '..', file), 'utf8').includes(CREATOR.number), file);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../DEPLOY.md'), 'utf8'), /BOT_OWNER=\d/);
});
}
