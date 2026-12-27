'use strict';
// Junção de arquivos de teste pequenos (segurança: LOBO SECURITY, auditoria, endurecimento dos auxiliares e partições do painel).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/lobo-security.test.js ──
{
const {test}=require('node:test'),assert=require('node:assert/strict'),Database=require('better-sqlite3');
const {runMigrations}=require('../src/config/migrations'),{createSecurity}=require('../src/security/groups/service'),{createSecurityCommand}=require('../src/commands/security');
const G='120000@g.us',H='120001@g.us',OWNER='5543920030769@s.whatsapp.net',CREATOR='5511991111111@s.whatsapp.net',ADMIN='5511992222222@s.whatsapp.net',TRUST='5511993333333@s.whatsapp.net',MEMBER='5511994444444@s.whatsapp.net',BOT='5511995555555@s.whatsapp.net';
function fixture(t){const db=new Database(':memory:');runMigrations(db);t.after(()=>db.close());let time=100000;const meta={id:G,owner:CREATOR,subject:'Nome autorizado',desc:'Descrição autorizada',restrict:false,announce:false,participants:[{id:CREATOR,admin:'superadmin'},{id:ADMIN,admin:'admin'},{id:TRUST,admin:'admin'},{id:MEMBER,admin:null},{id:OWNER,admin:null},{id:BOT,admin:'admin'}]},calls=[],messages=[];const sock={user:{id:BOT},groupMetadata:async group=>({...structuredClone(meta),id:group}),groupParticipantsUpdate:async(group,ids,action)=>{calls.push({action,ids,group});for(const id of ids){const member=meta.participants.find(p=>p.id===id);if(member&&action==='promote')member.admin='admin';if(member&&action==='demote')member.admin=null;}return ids.map(jid=>({jid,status:'200'}));},groupUpdateSubject:async(g,value)=>{calls.push({action:'subject',value});meta.subject=value;},groupUpdateDescription:async(g,value)=>{calls.push({action:'desc',value});meta.desc=value;},groupSettingUpdate:async(g,value)=>calls.push({action:'settings',value}),updateProfilePicture:async(g,value)=>calls.push({action:'picture',value}),sendMessage:async(g,value)=>messages.push({g,...value})};const s=createSecurity({db,owners:()=>[OWNER.split('@')[0]],botAdmin:()=>false,now:()=>time,capturePicture:async()=>Buffer.from('test-picture')});
 const ctx=(who=OWNER,args=[])=>({jid:G,isGroup:true,sender:who,args,msg:{key:{remoteJid:G,participant:who,id:'cmd-'+time},message:{extendedTextMessage:{contextInfo:{mentionedJid:[]}}}}});
 const actor=who=>({owner:who===OWNER,admin:true,phone:who,jid:who,securityLevel:who===OWNER?5:2,securityContext:{sock}});
 async function enable(ids,mode='alta'){s.store.put(G,{...s.store.get(G),mode});await s.manager.set(G,ids,true,{actor:actor(OWNER),botAdmin:true});}
 return {db,s,sock,meta,calls,messages,ctx,actor,enable,advance:n=>time+=n};}
test('security migration is additive and group configurations are independent',async t=>{const x=fixture(t);await x.enable(['antipromote']);assert.equal(x.s.manager.isEnabled(G,'antipromote'),true);assert.equal(x.s.manager.isEnabled(H,'antipromote'),false);runMigrations(x.db);assert.equal(x.db.prepare('SELECT count(*) n FROM schema_migrations WHERE version=14').get().n,1);});
test('hierarchy resolves member, admin, trusted, creator, registered owner and global owner',async t=>{const x=fixture(t);x.s.store.trust(G,TRUST,OWNER,true);x.s.store.put(G,{...x.s.store.get(G),owner:MEMBER});for(const[id,level]of [[ADMIN,1],[TRUST,2],[CREATOR,3],[MEMBER,4],[OWNER,5]])assert.equal((await x.s.permissions.context(x.sock,G,id)).actor.level,level);assert.equal((await x.s.permissions.context(x.sock,H,MEMBER)).actor.level,0);});
test('global owner and bot cannot be punished even by a global owner',async t=>{const x=fixture(t);const c=await x.s.permissions.context(x.sock,G,OWNER);for(const id of [OWNER,BOT])for(const action of ['ban','mute','warn','remove','demote','block'])assert.equal(x.s.permissions.canAct(c,action,await c.identify(id)).allowed,false);});
test('lower trust cannot punish higher trust and unknown LID is fail closed',async t=>{const x=fixture(t);x.s.store.trust(G,TRUST,OWNER,true);const c=await x.s.permissions.context(x.sock,G,ADMIN);assert.equal(x.s.permissions.canAct(c,'demote',await c.identify(TRUST)).allowed,false);assert.equal(x.s.permissions.canAct(c,'remove',await c.identify('999999@lid')).allowed,false);});
test('unauthorized promotion is reversed once; duplicate and bot echo do not loop',async t=>{const x=fixture(t);await x.enable(['antipromote']);x.meta.participants.find(p=>p.id===MEMBER).admin='admin';const update={id:G,author:ADMIN,action:'promote',participants:[{id:MEMBER}]};await x.s.engine.participants(x.sock,update);assert.equal(x.calls.length,1);assert.equal(x.calls[0].action,'demote');await x.s.engine.participants(x.sock,update);await x.s.engine.participants(x.sock,{id:G,author:BOT,action:'demote',participants:[{id:MEMBER}]});assert.equal(x.calls.length,1);assert.equal(x.s.store.latest(G).result,'REVERTED');});
test('trusted promotion is accepted and disabling the feature preserves its independence',async t=>{const x=fixture(t);await x.enable(['antipromote','antiroubo']);x.s.store.trust(G,TRUST,OWNER,true);x.meta.participants.find(p=>p.id===MEMBER).admin='admin';await x.s.engine.participants(x.sock,{id:G,author:TRUST,action:'promote',participants:[MEMBER]});assert.equal(x.calls.length,0);await x.s.manager.set(G,['antipromote'],false,{actor:x.actor(OWNER)});await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'promote',participants:[MEMBER]});assert.equal(x.calls.length,0);});
test('unknown actor only records and alerts; no rollback or punishment occurs',async t=>{const x=fixture(t);await x.enable(['antipromote']);x.meta.participants.find(p=>p.id===MEMBER).admin='admin';await x.s.engine.participants(x.sock,{id:G,author:undefined,action:'promote',participants:[MEMBER]});assert.equal(x.calls.length,0);assert.equal(x.s.store.latest(G).reason,'ACTOR_UNKNOWN');assert.equal(x.messages.length,1);});
test('bot without admin falls back to log and alert without repeated restoration',async t=>{const x=fixture(t);await x.enable(['antipromote']);x.meta.participants.find(p=>p.id===BOT).admin=null;x.meta.participants.find(p=>p.id===MEMBER).admin='admin';const event={id:G,author:ADMIN,action:'promote',participants:[MEMBER]};await x.s.engine.participants(x.sock,event);await x.s.engine.participants(x.sock,event);assert.equal(x.calls.length,0);assert.equal(x.messages.length,1);assert.equal(x.s.store.latest(G).reason,'BOT_NOT_ADMIN');});
test('unauthorized demotion restores a trusted admin if the bot remains admin',async t=>{const x=fixture(t);await x.enable(['antidemote']);x.s.store.trust(G,TRUST,OWNER,true);x.meta.participants.find(p=>p.id===TRUST).admin=null;await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'demote',participants:[TRUST]});assert.equal(x.calls[0].action,'promote');assert.deepEqual(x.calls[0].ids,[TRUST]);});
test('demoting the bot only alerts because it cannot recover its own admin role',async t=>{const x=fixture(t);await x.enable(['antidemote']);x.meta.participants.find(p=>p.id===BOT).admin=null;await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'demote',participants:[BOT]});assert.equal(x.calls.length,0);assert.equal(x.s.store.latest(G).reason,'BOT_NOT_ADMIN');});
test('mass removal pauses related automation and does not invent re-add permissions',async t=>{const x=fixture(t);await x.enable(['antimasskick']);x.s.store.put(G,{...x.s.store.get(G),masskick:{max:3,windowMs:10000}});await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'remove',participants:['5511981111111@s.whatsapp.net','5511982222222@s.whatsapp.net','5511983333333@s.whatsapp.net']});assert.equal(x.calls.length,0);assert.ok(x.s.store.get(G).pausedUntil>100000);assert.equal(x.s.store.latest(G).reason,'MASS_REMOVAL');});
test('mass promote works independently of single promote protection',async t=>{const x=fixture(t);await x.enable(['antimasspromote']);x.s.store.put(G,{...x.s.store.get(G),masspromote:{max:2,windowMs:15000}});x.meta.participants.find(p=>p.id===MEMBER).admin='admin';await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'promote',participants:[TRUST,MEMBER]});assert.equal(x.calls.length,1);assert.equal(x.calls[0].action,'demote');});
test('name and description locks restore known unauthorized changes with internal markers',async t=>{const x=fixture(t);await x.enable(['lockname','lockdesc']);x.meta.subject='Nome alterado';x.meta.desc='Descrição alterada';await x.s.engine.groups(x.sock,{id:G,author:ADMIN,subject:x.meta.subject,desc:x.meta.desc});assert.deepEqual(x.calls.map(c=>c.action),['subject','desc']);assert.equal(x.meta.subject,'Nome autorizado');await x.s.engine.groups(x.sock,{id:G,author:BOT,subject:'Nome autorizado',desc:'Descrição autorizada'});assert.equal(x.calls.length,2);});
test('unknown metadata author does not cause a guessed restoration',async t=>{const x=fixture(t);await x.enable(['lockname']);x.meta.subject='Mudou';await x.s.engine.groups(x.sock,{id:G,subject:'Mudou'});assert.equal(x.calls.length,0);assert.equal(x.s.store.latest(G).reason,'ACTOR_UNKNOWN');});
test('picture capture is saved once and untrusted picture change uses the stored bytes',async t=>{const x=fixture(t);await x.enable(['lockpic']);assert.equal(x.s.store.picture(G).image.toString(),'test-picture');await x.s.engine.picture(x.sock,{key:{remoteJid:G,participant:ADMIN,id:'picture-1'}});assert.equal(x.calls[0].action,'picture');assert.equal(x.calls[0].value.toString(),'test-picture');});
test('anti-edit deletes only an identified untrusted edited message, not owner messages',async t=>{const x=fixture(t);await x.enable(['antiedit']);const update=who=>({key:{remoteJid:G,participant:who,id:'edit-'+who},update:{message:{editedMessage:{conversation:'changed'}}}});await x.s.engine.edits(x.sock,[update(MEMBER)],async()=>null);assert.equal(x.messages.filter(m=>m.delete).length,1);await x.s.engine.edits(x.sock,[update(OWNER)],async()=>null);assert.equal(x.messages.filter(m=>m.delete).length,1);});
test('normal admin cannot change security or disable Anti-Roubo through manager',async t=>{const x=fixture(t);await assert.rejects(x.s.manager.set(G,['antipromote'],true,{actor:{admin:true,owner:false,phone:ADMIN,securityLevel:1}}),/autorizados/);await x.enable(['antiroubo']);await assert.rejects(x.s.manager.set(G,['antilink'],false,{actor:{admin:true,owner:false,phone:ADMIN,securityLevel:1}}),/Anti-Roubo/);});
test('admin commands have a dedicated rate limit and fresh metadata checks',async t=>{const x=fixture(t),ctx=x.ctx(ADMIN);ctx.msg.message.extendedTextMessage.contextInfo.mentionedJid=[MEMBER];for(let i=0;i<3;i++)await x.s.permissions.guardCommand(x.sock,{...ctx},'promote');await assert.rejects(x.s.permissions.guardCommand(x.sock,{...ctx},'promote'),/Aguarde/);x.advance(10001);x.meta.participants.find(p=>p.id===ADMIN).admin=null;await assert.rejects(x.s.permissions.guardCommand(x.sock,{...ctx},'promote'),/ADMIN_REQUIRED/);});
test('snapshot restore is group-bound and does not restore participants or grant WhatsApp admins',async t=>{const x=fixture(t);await x.enable(['lockname']);await createSecurityCommand('snapshot',{service:x.s})(x.sock,x.ctx());assert.equal(x.s.store.snapshots(G).length,1);assert.throws(()=>x.s.store.readSnapshot(H,1),/não encontrado/);x.meta.subject='Alterado';await createSecurityCommand('restaurargrupo',{service:x.s})(x.sock,x.ctx(OWNER,['1']));assert.equal(x.meta.subject,'Nome autorizado');assert.equal(x.calls.filter(c=>['promote','add','demote'].includes(c.action)).length,0);});
test('snapshot restoration compensates a failed description change and records the failure',async t=>{const x=fixture(t);await x.enable(['lockname']);await createSecurityCommand('snapshot',{service:x.s})(x.sock,x.ctx());x.meta.subject='Nome atual';x.meta.desc='Descrição atual';let first=true;x.sock.groupUpdateDescription=async(g,value)=>{if(first){first=false;throw Error('server');}x.meta.desc=value;};await createSecurityCommand('restaurargrupo',{service:x.s})(x.sock,x.ctx(OWNER,['1']));assert.equal(x.meta.subject,'Nome atual');assert.equal(x.s.store.audits(G)[0].result,'FAILED_AND_COMPENSATED');});
test('trust and protected owner commands require verified group identities and hierarchical permission',async t=>{const x=fixture(t);const call=(name,sender,target)=>{const ctx=x.ctx(sender);ctx.msg.message.extendedTextMessage.contextInfo.mentionedJid=[target];return createSecurityCommand(name,{service:x.s})(x.sock,ctx);};await call('trust',ADMIN,MEMBER);assert.equal(x.s.store.trusted(G).length,0);await call('trust',CREATOR,MEMBER);assert.equal(x.s.store.trusted(G)[0].user_jid,MEMBER);await call('setdono',OWNER,TRUST);assert.equal(x.s.store.get(G).owner,TRUST);await call('setdono',CREATOR,MEMBER);assert.equal(x.s.store.get(G).owner,TRUST);});
test('mode 3 only demotes a confirmed unprotected admin after explicit owner configuration',async t=>{const x=fixture(t);await x.enable(['antipromote']);x.s.store.put(G,{...x.s.store.get(G),featureModes:{antipromote:3}});x.meta.participants.find(p=>p.id===MEMBER).admin='admin';await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'promote',participants:[MEMBER]});assert.deepEqual(x.calls.map(c=>c.ids[0]),[MEMBER,ADMIN]);assert.ok(x.calls.every(c=>c.action==='demote'));});
test('mode 3 masskick never tries to re-add users and only demotes a verified attacker',async t=>{const x=fixture(t);await x.enable(['antimasskick']);x.s.store.put(G,{...x.s.store.get(G),masskick:{max:1,windowMs:10000},featureModes:{antimasskick:3}});await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'remove',participants:[MEMBER]});assert.equal(x.calls.length,1);assert.equal(x.calls[0].action,'demote');assert.deepEqual(x.calls[0].ids,[ADMIN]);});
test('invalid participant response is logged as a failed restoration without claiming success',async t=>{const x=fixture(t);await x.enable(['antipromote']);x.meta.participants.find(p=>p.id===MEMBER).admin='admin';x.sock.groupParticipantsUpdate=async()=>[{status:'403'}];await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'promote',participants:[MEMBER]});assert.equal(x.s.store.latest(G).result,'REVERT_FAILED');});
test('metadata updates arriving late never overwrite a newer legitimate name',async t=>{const x=fixture(t);await x.enable(['lockname']);x.meta.subject='Novo nome legítimo';await x.s.engine.groups(x.sock,{id:G,author:ADMIN,subject:'Evento antigo'});assert.equal(x.calls.length,0);assert.equal(x.s.store.latest(G).result,'STALE_EVENT');});
test('picture capture failure leaves the activation off and does not claim a working lock',async t=>{const x=fixture(t);const s=createSecurity({db:x.db,owners:()=>[OWNER.split('@')[0]],botAdmin:()=>false,capturePicture:async()=>{throw Error('no picture');}});await assert.rejects(s.manager.set(G,['lockpic'],true,{actor:x.actor(OWNER)}),/no picture/);assert.equal(s.manager.isEnabled(G,'lockpic'),false);});
test('unknown mass actions alert without attributing or punishing an imagined author',async t=>{const x=fixture(t);await x.enable(['antimasskick']);x.s.store.put(G,{...x.s.store.get(G),masskick:{max:2,windowMs:10000}});await x.s.engine.participants(x.sock,{id:G,action:'remove',participants:[MEMBER,TRUST]});assert.equal(x.calls.length,0);assert.equal(x.s.store.latest(G).reason,'ACTOR_UNKNOWN');assert.equal(x.s.store.audits(G)[0].actor_jid,null);});
test('legacy guard activation and trusted JIDs migrate without resetting existing flags',t=>{const db=new Database(':memory:');t.after(()=>db.close());db.exec('CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY,name TEXT)');for(const m of require('../src/config/migrations').migrations.filter(m=>m.version<14)){db.exec(m.up);db.prepare('INSERT INTO schema_migrations VALUES(?,?)').run(m.version,m.name);}db.prepare('INSERT INTO group_guard VALUES(?,?,?)').run(G,1,JSON.stringify({enabled:true,allowed:[TRUST],subject:'Legado',desc:'Regras',restrict:true,announce:false}));db.prepare("INSERT INTO group_activations(group_jid,policy,updated_by) VALUES(?,?,'fixture')").run(G,JSON.stringify({features:{antilink:true}}));runMigrations(db);const s=createSecurity({db,owners:()=>[],botAdmin:()=>false});assert.equal(s.manager.isEnabled(G,'antiroubo'),true);assert.equal(s.manager.isEnabled(G,'lockname'),true);assert.equal(s.manager.isEnabled(G,'antilink'),true);assert.equal(s.store.trusted(G)[0].user_jid,TRUST);assert.equal(s.store.get(G).baseline.subject,'Legado');assert.equal(s.store.get(G).baseline.restrict,true);});
test('policies distinguish log-only, alert, reversible action and unknown author',()=>{const {evaluate}=require('../src/security/groups/policy');const input={actor:{known:true,level:1},target:{protected:false},action:'PROMOTE',flags:{antipromote:true},settings:{mode:'baixa',featureModes:{}},botAdmin:true};assert.equal(evaluate(input).action,'LOG');assert.equal(evaluate({...input,settings:{...input.settings,mode:'media'}}).action,'WARN');assert.equal(evaluate({...input,settings:{...input.settings,mode:'alta'}}).action,'REVERT');assert.equal(evaluate({...input,actor:{known:false},settings:{...input.settings,mode:'alta'}}).reason,'ACTOR_UNKNOWN');});
test('trusted and global owner events never trigger automatic punishment even in mode 3',async t=>{const x=fixture(t);await x.enable(['antipromote']);x.s.store.put(G,{...x.s.store.get(G),featureModes:{antipromote:3}});x.s.store.trust(G,TRUST,OWNER,true);x.meta.participants.find(p=>p.id===MEMBER).admin='admin';for(const actor of [TRUST,OWNER])await x.s.engine.participants(x.sock,{id:G,author:actor,action:'promote',participants:[MEMBER]});assert.equal(x.calls.length,0);});
test('PN/LID identity is resolved through trusted WhatsApp metadata, never pushName',async t=>{const x=fixture(t);const lid='888888@lid';x.meta.participants.find(p=>p.id===ADMIN).id=lid;x.meta.participants.find(p=>p.id===lid).phoneNumber=ADMIN;const c=await x.s.permissions.context(x.sock,G,lid);assert.equal(c.actor.canonical,ADMIN);assert.equal(c.actor.level,1);const fake=await x.s.permissions.context(x.sock,G,'777777@lid');assert.equal(fake.actor.known,false);});
test('unchanged metadata does not become an incident with an unknown author',async t=>{const x=fixture(t);await x.enable(['lockname','lockdesc']);await x.s.engine.groups(x.sock,{id:G,subject:'Nome autorizado',desc:'Descrição autorizada'});assert.equal(x.s.store.latest(G),undefined);assert.equal(x.messages.length,0);});
// Grupo sem descrição: a listagem de grupos que o bot faz ao conectar chega com desc undefined e a cópia protegida guarda ''.
test('a group without a description: the group listing on connect is not a false description alert',async t=>{const x=fixture(t);x.meta.desc=undefined;await x.enable(['lockdesc']);assert.equal(x.s.store.get(G).baseline.desc,'');const listing={id:G,subject:x.meta.subject,desc:undefined,descOwner:undefined,restrict:false,announce:false};await x.s.engine.groups(x.sock,listing);assert.equal(x.s.store.latest(G),undefined);assert.equal(x.messages.length,0);x.meta.desc='Spam';await x.s.engine.groups(x.sock,{...listing,desc:'Spam'});assert.equal(x.s.store.latest(G).reason,'ACTOR_UNKNOWN');assert.equal(x.messages.length,1);assert.equal(x.calls.length,0);});
test('a description removed by an authorized owner stays protected as empty and the next listing is quiet',async t=>{const x=fixture(t);await x.enable(['lockdesc']);x.meta.desc=undefined;await x.s.engine.groups(x.sock,{id:G,author:OWNER,desc:undefined});assert.equal(x.s.store.get(G).baseline.desc,'');await x.s.engine.groups(x.sock,{id:G,subject:x.meta.subject,desc:undefined,restrict:false,announce:false});assert.equal(x.messages.length,0);assert.equal(x.calls.length,0);});
test('a protected description cleared by an unauthorized admin is restored',async t=>{const x=fixture(t);await x.enable(['lockdesc']);x.meta.desc=undefined;await x.s.engine.groups(x.sock,{id:G,author:ADMIN,desc:undefined});assert.deepEqual(x.calls.map(c=>[c.action,c.value]),[['desc','Descrição autorizada']]);});
test('alert throttling does not stop the detection and audit of separate incidents',async t=>{const x=fixture(t);await x.enable(['antipromote']);for(const target of [MEMBER,TRUST]){x.meta.participants.find(p=>p.id===target).admin='admin';await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'promote',participants:[target]});}assert.equal(x.calls.length,2);assert.equal(x.messages.length,1);assert.equal(x.db.prepare('SELECT count(*) n FROM security_incidents').get().n,2);});
test('events with stable IDs remain deduplicated after the fallback dedup window',async t=>{const x=fixture(t);await x.enable(['antipromote']);x.meta.participants.find(p=>p.id===MEMBER).admin='admin';const event={id:G,author:ADMIN,action:'promote',participants:[MEMBER],eventId:'stable-1'};await x.s.engine.participants(x.sock,event);x.advance(60000);x.meta.participants.find(p=>p.id===MEMBER).admin='admin';await x.s.engine.participants(x.sock,event);assert.equal(x.calls.length,1);});
test('corrupted stored picture is rejected without sending arbitrary bytes to WhatsApp',async t=>{const x=fixture(t);await x.enable(['lockpic']);x.db.prepare('UPDATE group_picture_guard SET image=? WHERE group_id=?').run(Buffer.from('corrupt'),G);await x.s.engine.picture(x.sock,{key:{remoteJid:G,participant:ADMIN,id:'bad-pic'}});assert.equal(x.calls.length,0);assert.equal(x.s.store.latest(G).result,'BASELINE_CORRUPTED');});
test('turning Anti-Demote off stops external role restoration even with Anti-Roubo on',async t=>{const x=fixture(t);await x.enable(['antiroubo','antidemote']);x.s.store.trust(G,TRUST,OWNER,true);await x.s.manager.set(G,['antidemote'],false,{actor:x.actor(OWNER)});x.meta.participants.find(p=>p.id===TRUST).admin=null;await x.s.engine.participants(x.sock,{id:G,author:ADMIN,action:'demote',participants:[TRUST]});assert.equal(x.calls.length,0);});
test('conflicting PN/LID metadata is treated as unknown instead of granting owner authority',async t=>{const x=fixture(t),lid='666666@lid';x.meta.participants.find(p=>p.id===ADMIN).id=lid;x.meta.participants.find(p=>p.id===lid).phoneNumber=ADMIN;const c=await x.s.permissions.context(x.sock,G,lid,OWNER);assert.equal(c.actor.known,false);assert.equal(c.actor.level,0);assert.equal(c.actor.globalOwner,undefined);});
test('simultaneous lock activations merge baselines without overwriting another setting',async t=>{const x=fixture(t);await Promise.all([x.s.manager.set(G,['lockname'],true,{actor:x.actor(OWNER)}),x.s.manager.set(G,['lockdesc'],true,{actor:x.actor(OWNER)})]);const policy=x.s.store.get(G);assert.equal(policy.baseline.subject,'Nome autorizado');assert.equal(policy.baseline.desc,'Descrição autorizada');});
test('trust revoked during picture capture cannot commit a delayed activation',async t=>{const x=fixture(t);let captured;const gate=new Promise(resolve=>{captured=resolve;});const s=createSecurity({db:x.db,owners:()=>[OWNER.split('@')[0]],botAdmin:()=>false,capturePicture:async()=>{await gate;return Buffer.from('photo');}});s.store.trust(G,TRUST,OWNER,true);const pending=s.manager.set(G,['lockpic'],true,{actor:x.actor(TRUST)});s.store.trust(G,TRUST,OWNER,false);captured();await assert.rejects(pending,/autorização/);assert.equal(s.manager.isEnabled(G,'lockpic'),false);});
test('legacy guard failure invalidates activation cache and rolls back trust changes',t=>{const x=fixture(t),guard=require('../src/security/group-guard').createGuard(x.s);x.db.exec("CREATE TRIGGER fail_old_audit BEFORE INSERT ON security_audit BEGIN SELECT RAISE(ABORT,'fixture failure'); END;");assert.throws(()=>guard.save(G,{enabled:true,allowed:[TRUST],subject:'x'},OWNER,'guard'),/fixture failure/);assert.equal(x.s.manager.isEnabled(G,'antiroubo'),false);assert.equal(x.s.store.trusted(G).length,0);});
test('a registered owner revoked during target resolution cannot replace the new owner',async t=>{const x=fixture(t),lid='555555@lid';x.meta.participants.find(p=>p.id===MEMBER).id=lid;x.s.store.put(G,{...x.s.store.get(G),owner:TRUST});let release,started;const waiting=new Promise(resolve=>{started=resolve;});const gate=new Promise(resolve=>{release=resolve;});x.sock.signalRepository={lidMapping:{getPNForLID:async()=>{started();await gate;return MEMBER;}}};const ctx=x.ctx(TRUST);ctx.msg.message.extendedTextMessage.contextInfo.mentionedJid=[lid];const task=createSecurityCommand('setdono',{service:x.s})(x.sock,ctx);await waiting;x.s.store.put(G,{...x.s.store.get(G),owner:OWNER});release();await task;assert.equal(x.s.store.get(G).owner,OWNER);});
test('a trusted admin cannot externally demote the higher registered owner unnoticed',async t=>{const x=fixture(t);await x.enable(['antidemote']);x.s.store.trust(G,TRUST,OWNER,true);x.s.store.put(G,{...x.s.store.get(G),owner:MEMBER});await x.s.engine.participants(x.sock,{id:G,author:TRUST,action:'demote',participants:[MEMBER]});assert.equal(x.calls.length,1);assert.equal(x.calls[0].action,'promote');assert.deepEqual(x.calls[0].ids,[MEMBER]);});
test('mass activity by a trusted admin is audited and alerted as authorized without punishment',async t=>{const x=fixture(t);await x.enable(['antimasskick']);x.s.store.trust(G,TRUST,OWNER,true);x.s.store.put(G,{...x.s.store.get(G),masskick:{max:1,windowMs:10000}});await x.s.engine.participants(x.sock,{id:G,author:TRUST,action:'remove',participants:[MEMBER]});assert.equal(x.calls.length,0);assert.equal(x.messages.length,1);assert.equal(x.s.store.audits(G)[0].authorized,1);assert.equal(x.s.store.latest(G).reason,'TRUSTED_MASS_ACTIVITY');});
}

// ── test/security-audit.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EXCEPTIONS, evaluate, main } = require('../scripts/check-audit');

const NESTED = 'node_modules/@imgly/background-removal-node/node_modules/zod';
const PARSE5 = 'node_modules/parse5';
const installed = node => ({ [NESTED]: '3.25.76', 'node_modules/zod': '4.6.7', [PARSE5]: '7.3.0' }[node]);
const advisory = (id, severity = 'high', title = 'Aviso de teste') => ({ source: 1, name: 'x', title, url: 'https://github.com/advisories/' + id, severity, range: '*' });

// Relatório como o npm devolve hoje: o aviso no zod aninhado e a entrada transitiva da biblioteca.
function report(extra = {}, zod = {}) {
  return { auditReportVersion: 2, vulnerabilities: {
    '@imgly/background-removal-node': { name: '@imgly/background-removal-node', severity: 'high', via: ['zod'], nodes: ['node_modules/@imgly/background-removal-node'] },
    zod: { name: 'zod', severity: 'high', via: [advisory('GHSA-mrhx-c7xc-m3w5')], nodes: [NESTED], ...zod },
    ...extra,
  }, metadata: { vulnerabilities: { high: 2 } } };
}

// Entradas do parse5 como o npm devolve hoje: o aviso no parse5 e as transitivas até o cheerio do yt-search.
function parse5Entries(entry = {}) {
  const transitive = name => ({ name, severity: 'high', via: ['parse5'], nodes: ['node_modules/' + name] });
  return {
    parse5: { name: 'parse5', severity: 'high', via: [advisory('GHSA-wp8c-jm64-5g84')], nodes: [PARSE5], ...entry },
    'parse5-htmlparser2-tree-adapter': transitive('parse5-htmlparser2-tree-adapter'),
    'parse5-parser-stream': transitive('parse5-parser-stream'),
    cheerio: { name: 'cheerio', severity: 'high', via: ['parse5', 'parse5-htmlparser2-tree-adapter', 'parse5-parser-stream'], nodes: ['node_modules/cheerio'] },
  };
}

test('as únicas exceções são o zod 3 do !sfundo e o parse5 7 do yt-search, com motivo e condição de remoção', () => {
  assert.equal(EXCEPTIONS.length, 2, 'novas exceções precisam ser decididas e testadas uma a uma');
  const [exception, parse5] = EXCEPTIONS;
  assert.equal(exception.advisory, 'GHSA-mrhx-c7xc-m3w5'); assert.equal(exception.package, 'zod');
  assert.equal(exception.version, '3.25.76'); assert.equal(exception.node, NESTED);
  assert.equal(parse5.advisory, 'GHSA-wp8c-jm64-5g84'); assert.equal(parse5.package, 'parse5');
  assert.equal(parse5.version, '7.3.0'); assert.equal(parse5.node, 'node_modules/parse5');
  for (const item of EXCEPTIONS) { assert.ok(item.reason.length > 40); assert.ok(item.remove.length > 10); assert.ok(Object.isFrozen(item)); }
  assert.ok(Object.isFrozen(EXCEPTIONS));
  // Cada exceção descreve exatamente o que o lockfile instala: atualizou a versão, a exceção tem de ser revista.
  const lock = require('../package-lock.json');
  assert.equal(lock.packages[NESTED].version, exception.version);
  assert.match(lock.packages['node_modules/zod'].version, /^4\./);
  assert.equal(lock.packages['node_modules/parse5'].version, parse5.version);
  assert.equal(Object.keys(lock.packages).filter(name => /(?:^|\/)node_modules\/parse5$/.test(name)).length, 1, 'um único parse5 instalado');
});

// GHSA-wp8c-jm64-5g84: o parse5 7 lança RangeError com dois "low surrogates" soltos seguidos (U+DC00 U+DC00). A exceção acima
// só vale enquanto isso não puder chegar a ele: o único caminho é o yt-search, que entrega ao cheerio as páginas baixadas pelo dasu.
test('parse5: o bot não usa cheerio/parse5 direto e o yt-search só entrega texto decodificado da rede, sem surrogate solto', async t => {
  const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
  const root = path.join(__dirname, '..');
  const direct = [];
  const uses = /(?:require\(|import\(|from\s*)\s*['"](?:cheerio|parse5|htmlparser2|parse5-[\w-]+)(?:\/[^'"]*)?['"]/;
  const isCode = name => /\.(?:c|m)?js$/.test(name);
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (isCode(entry.name) && uses.test(fs.readFileSync(file, 'utf8'))) direct.push(path.relative(root, file));
    }
  };
  // Só o código do próprio bot (plugins/ guarda os plugins pessoais do dono, que não são deste repositório).
  for (const dir of ['src', 'addons', 'scripts']) walk(path.join(root, dir));
  for (const entry of fs.readdirSync(root, { withFileTypes: true }))
    if (entry.isFile() && isCode(entry.name) && uses.test(fs.readFileSync(path.join(root, entry.name), 'utf8'))) direct.push(entry.name);
  assert.deepEqual(direct, [], 'código do bot passando texto direto ao cheerio/parse5 invalida a exceção');

  const ytSearch = path.dirname(require.resolve('yt-search'));
  const cheerio = require(require.resolve('cheerio', { paths: [ytSearch] }));
  const dasu = require(require.resolve('dasu', { paths: [ytSearch] }));
  // Controle: com o parse5 instalado, o par do aviso derruba mesmo o cheerio. É isso que não pode chegar até ele.
  assert.throws(() => cheerio.load('<p>a\udc00\udc00b</p>'), RangeError);
  assert.equal('a\udc00\udc00b'.isWellFormed(), false); assert.equal('a\ud83d\ude00b'.isWellFormed(), true);
  // Bytes que, num decodificador que aceitasse surrogates codificados, virariam U+DC00 U+DC00.
  const hostile = Buffer.concat([Buffer.from('<html><body><p>a'), Buffer.from([0xed, 0xb0, 0x80, 0xed, 0xb0, 0x80]), Buffer.from('b</p></body></html>')]);
  const server = http.createServer((req, res) => {
    const type = { '/utf8': 'text/html; charset=utf-8', '/ascii': 'text/plain; charset=us-ascii', '/binary': 'application/octet-stream' }[req.url];
    res.writeHead(200, { 'content-type': type });
    res.write(hostile.subarray(0, 18)); res.end(hostile.subarray(18)); // o par chega partido entre dois pedaços
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const { port } = server.address();
  for (const mode of ['utf8', 'ascii', 'binary']) {
    const body = await new Promise((resolve, reject) => dasu.req({ method: 'GET', protocol: 'http:', hostname: '127.0.0.1', port, path: '/' + mode }, (error, res, text) => error ? reject(error) : resolve(text)));
    assert.equal(typeof body, 'string', mode);
    assert.ok(body.includes('<p>a') && body.includes('b</p>'), `${mode}: a página chegou inteira`);
    assert.equal(body.isWellFormed(), true, `${mode}: o texto entregue ao cheerio não tem surrogate solto`);
    assert.doesNotThrow(() => cheerio.load(body), mode);
  }
});

test('o aviso aceito passa, fica visível e não libera mais nada', () => {
  const result = evaluate(report(), { installed });
  assert.deepEqual(result.blocking, []); assert.deepEqual(result.unused.map(item => item.package), ['parse5']);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.accepted[0].advisory, 'GHSA-mrhx-c7xc-m3w5'); assert.deepEqual(result.accepted[0].nodes, [NESTED]);
  assert.ok(result.accepted[0].reason);
  // Com os dois avisos do relatório de hoje, as duas exceções são usadas e nada mais passa.
  const both = evaluate(report(parse5Entries()), { installed });
  assert.deepEqual(both.blocking, []); assert.deepEqual(both.unused, []);
  assert.deepEqual(both.accepted.map(item => item.package).sort(), ['parse5', 'zod']);
  // Sem relatório de vulnerabilidade, as exceções aparecem como sem uso.
  assert.deepEqual(evaluate({ vulnerabilities: {} }, { installed }).unused, [...EXCEPTIONS]);
});

test('parse5: só o 7.3.0 em node_modules/parse5 passa; outro caminho, versão ou aviso reprova', () => {
  const blocked = (data, options = { installed }) => evaluate(report(data), options).blocking.map(item => item.package);
  assert.deepEqual(blocked(parse5Entries()), []);
  // Outro parse5 instalado em outro lugar (ex.: trazido por outra biblioteca) não é coberto.
  assert.deepEqual(blocked(parse5Entries({ nodes: ['node_modules/cheerio/node_modules/parse5'] })), ['parse5']);
  assert.deepEqual(blocked(parse5Entries({ nodes: [PARSE5, 'node_modules/jsdom/node_modules/parse5'] })), ['parse5']);
  assert.deepEqual(blocked(parse5Entries({ nodes: [] })), ['parse5']);
  // Mesmo caminho com outra versão.
  assert.deepEqual(blocked(parse5Entries(), { installed: node => node === PARSE5 ? '7.2.1' : installed(node) }), ['parse5']);
  // Aviso novo no mesmo parse5 continua reprovando, e o aceito não vale para outro pacote.
  assert.deepEqual(blocked(parse5Entries({ via: [advisory('GHSA-wp8c-jm64-5g84'), advisory('GHSA-dddd-eeee-ffff', 'critical')] })), ['parse5']);
  const other = blocked({ ...parse5Entries(), htmlparser2: { name: 'htmlparser2', severity: 'high', via: [advisory('GHSA-wp8c-jm64-5g84')], nodes: [PARSE5] } });
  assert.deepEqual(other, ['htmlparser2']);
});

test('o mesmo aviso em outro caminho, versão ou pacote continua reprovando', () => {
  const blocked = (data, options = { installed }) => evaluate(data, options).blocking;
  // zod vulnerável também no topo do projeto.
  assert.equal(blocked(report({}, { nodes: [NESTED, 'node_modules/zod'] })).length, 1);
  assert.equal(blocked(report({}, { nodes: ['node_modules/zod'] })).length, 1);
  assert.equal(blocked(report({}, { nodes: [] })).length, 1);
  // Mesmo caminho, mas o lockfile instalou outra versão.
  assert.equal(blocked(report(), { installed: () => '3.21.4' }).length, 1);
  assert.equal(blocked(report(), { installed: () => undefined }).length, 1);
  // Mesmo identificador em outro pacote.
  const other = blocked(report({ lodash: { name: 'lodash', severity: 'high', via: [advisory('GHSA-mrhx-c7xc-m3w5')], nodes: [NESTED] } }));
  assert.equal(other.length, 1); assert.equal(other[0].package, 'lodash');
});

test('qualquer outro aviso alto ou crítico reprova, inclusive no próprio zod aninhado', () => {
  const second = evaluate(report({}, { via: [advisory('GHSA-mrhx-c7xc-m3w5'), advisory('GHSA-aaaa-bbbb-cccc', 'critical', 'Outro aviso')] }), { installed });
  assert.equal(second.accepted.length, 1); assert.equal(second.blocking.length, 1);
  assert.equal(second.blocking[0].advisory, 'GHSA-aaaa-bbbb-cccc'); assert.equal(second.blocking[0].severity, 'critical');

  const extra = evaluate(report({ axios: { name: 'axios', severity: 'high', via: [advisory('GHSA-1111-2222-3333')], nodes: ['node_modules/axios'] } }), { installed });
  assert.deepEqual(extra.blocking.map(item => item.package), ['axios']);

  // Gravidades menores não reprovam, como em --audit-level=high.
  const moderate = evaluate(report({ semver: { name: 'semver', severity: 'moderate', via: [advisory('GHSA-4444-5555-6666', 'moderate')], nodes: ['node_modules/semver'] } }), { installed });
  assert.deepEqual(moderate.blocking, []);
});

test('relatórios estranhos falham fechados', () => {
  for (const bad of [null, {}, { vulnerabilities: [] }, { vulnerabilities: 'x' }]) assert.throws(() => evaluate(bad, { installed }), /formato inesperado/);
  const blocked = data => evaluate({ vulnerabilities: data }, { installed }).blocking.length;
  assert.equal(blocked({ mystery: { name: 'mystery', severity: 'high', via: [], nodes: [] } }), 1, 'alta sem detalhes');
  assert.equal(blocked({ mystery: { name: 'mystery', severity: 'high', via: ['ghost'], nodes: [] } }), 1, 'transitiva sem origem');
  assert.equal(blocked({ mystery: { name: 'mystery', via: [{ title: 'sem gravidade', url: 'https://example.com/x' }], nodes: ['node_modules/mystery'] } }), 1, 'gravidade desconhecida');
  assert.equal(blocked({ zod: { name: 'zod', severity: 'high', via: [{ title: 'sem identificador', severity: 'high' }], nodes: [NESTED] } }), 1, 'aviso sem GHSA');
});

test('a saída sempre mostra a exceção aceita e reprova quando há bloqueio', async () => {
  const lines = [];
  assert.equal(await main({ audit: async () => report(), log: line => lines.push(line), annotate: true }), true);
  const output = lines.join('\n');
  assert.match(output, /Exceções aceitas e documentadas/); assert.ok(output.includes('GHSA-mrhx-c7xc-m3w5')); assert.ok(output.includes(NESTED));
  assert.match(output, /Motivo: /); assert.match(output, /::warning title=Exceção de auditoria aceita::zod GHSA-mrhx-c7xc-m3w5/);
  assert.match(output, /✅ Nenhuma outra vulnerabilidade alta ou crítica/);

  lines.length = 0;
  const failing = report({ axios: { name: 'axios', severity: 'critical', via: [advisory('GHSA-1111-2222-3333', 'critical', 'Falha grave')], nodes: ['node_modules/axios'] } });
  assert.equal(await main({ audit: async () => failing, log: line => lines.push(line), annotate: false }), false);
  assert.match(lines.join('\n'), /❌ Vulnerabilidades altas ou críticas sem exceção \(1\)/); assert.ok(lines.join('\n').includes('GHSA-1111-2222-3333'));
  assert.ok(!lines.join('\n').includes('✅'));
  await assert.rejects(main({ audit: async () => { throw Error('rede indisponível'); }, log: () => {} }), /rede indisponível/);
});
}

// ── test/helpers-hardening.test.js ──
{

const { test } = require('node:test');
const assert = require('node:assert/strict');
const helpers = require('../src/utils/helpers');

test('JID helpers normalize device suffixes and preserve complete JIDs', () => {
  assert.equal(helpers.cleanJid('5511999999999:12@s.whatsapp.net'), '5511999999999@s.whatsapp.net');
  assert.equal(helpers.cleanJid(12), '');
  assert.equal(helpers.getNumber('5511999999999:4@s.whatsapp.net'), '5511999999999');
  assert.equal(helpers.toJid('5511999999999@s.whatsapp.net'), '5511999999999@s.whatsapp.net');
  assert.equal(helpers.toJid('5511999999999:4@s.whatsapp.net'), '5511999999999@s.whatsapp.net');
  assert.equal(helpers.toJid(''), '');
  assert.equal(helpers.getNumber('5511999999999:4@s.whatsapp.net'), '5511999999999');
  assert.equal(helpers.toJid('5511999999999'), '5511999999999@s.whatsapp.net');
});

test('formatTime, progressBar e validateStrategy lidam com entradas inválidas', () => {
  assert.equal(helpers.formatTime(3661), '1h 1m 1s');
  assert.equal(helpers.formatTime(-1), '0s');
  assert.equal(helpers.formatTime('x'), '0s');
  assert.equal(helpers.progressBar(5, 10, 10), '█████░░░░░');
  assert.equal(helpers.progressBar(10, 0, 5), '░░░░░');
  assert.equal(helpers.progressBar(99, 10, 5), '█████');
  assert.equal(helpers.validateStrategy(30, 40, 30).valid, true);
  assert.equal(helpers.validateStrategy(Infinity, 0, 0).valid, false);
  assert.equal(helpers.validateStrategy(NaN, 50, 50).valid, false);
});
}

// ── test/web-panel-partitions.test.js ──
{
// O dashboard precisa contar jogadores nas partições por grupo (como o bot grava de verdade), não na tabela "users" antiga.
// Usa o banco escopado real (isolation/sqlite) sobre o esquema das migrações.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { createStatus } = require('../src/web/status');

const G1 = '120363000000000001@g.us', G2 = '120363000000000002@g.us';
const A = '5511900000001@s.whatsapp.net', B = '5511900000002@s.whatsapp.net', C = '5511900000003@s.whatsapp.net';

function setup() {
  const raw = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  return { raw, scoped: createScopedDatabase(raw) };
}
const addUser = (scoped, group, jid) => context.run(group, () => scoped.prepare('INSERT INTO users(jid,name) VALUES (?,?) ON CONFLICT(jid) DO NOTHING').run(jid, 'x'));

test('dashboard: conta jogadores distintos nas partições por grupo e ignora a tabela antiga', async t => {
  const { raw, scoped } = setup();
  t.after(() => raw.close());
  addUser(scoped, G1, A); addUser(scoped, G1, B); addUser(scoped, G2, B); addUser(scoped, G2, C);   // B está nos dois grupos
  raw.prepare("INSERT INTO users(jid,name) VALUES ('5500000000000@s.whatsapp.net','legado')").run();  // só na tabela antiga
  const { totals } = await createStatus({ db: scoped, cacheMs: 0 }).dashboard();
  assert.equal(totals.users, 3, 'A, B e C: B conta uma vez e o registro antigo não entra');
});

test('dashboard: sem partições (instalação nova) usa a tabela antiga, e uma falha vira "indisponível" sem derrubar o painel', async t => {
  const { raw, scoped } = setup();
  t.after(() => raw.close());
  raw.prepare("INSERT INTO users(jid,name) VALUES ('5500000000001@s.whatsapp.net','a')").run();
  assert.equal((await createStatus({ db: scoped, cacheMs: 0 }).dashboard()).totals.users, 1);
  raw.prepare("INSERT INTO chat_partitions(chat_jid,table_prefix) VALUES (?,?)").run(G1, 'chat_' + 'a'.repeat(32) + '_');   // partição registrada, mas sem tabela
  assert.equal((await createStatus({ db: scoped, cacheMs: 0 }).dashboard()).totals.users, null, 'falha de leitura não inventa número');
});
}
