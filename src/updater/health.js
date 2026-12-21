'use strict';
const fs=require('node:fs'),path=require('node:path');
const {write,target,recover}=require('./recovery');
function read(file,fallback=null){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(error){if(error.code==='ENOENT')return fallback;throw error;}}

// ── retenção dos backups das atualizações ──
// Cada atualização guarda em updates/backup-* o código que ela troca e uma cópia do .env, da sessão e dos dados. Ficam só os
// mais novos (UPDATE_KEEP_BACKUPS, padrão 2, de 1 a 5). Nunca saem: o da versão instalada (state.json), o da versão em
// teste (pending-release.json) e o de uma aplicação interrompida (apply-journal.json). A pasta node_modules guardada num
// backup (dependências antigas) só serve para voltar atrás durante o período de saúde ou uma aplicação interrompida; fora
// desses dois casos ela sai. Atalhos (links simbólicos) nunca são seguidos nem apagados.
const BACKUP=/^backup-[\w-]+$/;
function keepBackups(env=process.env){const value=Number.parseInt(env.UPDATE_KEEP_BACKUPS,10);return Number.isInteger(value)?Math.min(5,Math.max(1,value)):2;}
// O nome traz a hora da criação (backup-<ms>-<uuid>); a data da pasta muda quando algo sai de dentro dela, então só vale como reserva.
function backupTime(name,info){const stamp=/^backup-(\d{13})-/.exec(name);return stamp?Number(stamp[1]):info.mtimeMs;}
function listBackups(root){
 let names=[];try{names=fs.readdirSync(path.join(root,'updates'));}catch{return [];}
 return names.filter(name=>BACKUP.test(name)).map(name=>{try{const info=fs.lstatSync(path.join(root,'updates',name));return info.isDirectory()?{name,at:backupTime(name,info)}:null;}catch{return null;}}).filter(Boolean).sort((a,b)=>b.at-a.at);
}
function backupPlan(root,{keep=keepBackups()}={}){
 const plan={keep,backups:listBackups(root),remove:[],modules:[],uncertain:false};
 const used=new Set(),live=new Set();
 for(const file of ['state.json','pending-release.json','apply-journal.json']){
  let value;try{value=read(path.join(root,'updates',file));}catch{plan.uncertain=true;continue;}
  if(value&&!BACKUP.test(value.backup||'')){if(file!=='state.json')plan.uncertain=true;continue;}
  if(value){used.add(value.backup);if(file!=='state.json')live.add(value.backup);}
 }
 // Registro ilegível de versão em teste ou de aplicação: não dá para saber qual backup está em uso, então nada sai.
 if(plan.uncertain)return plan;
 plan.backups.forEach((item,index)=>{
  if(index>=keep&&!used.has(item.name))plan.remove.push(item.name);
  if(live.has(item.name))return;
  try{if(fs.lstatSync(path.join(root,'updates',item.name,'node_modules')).isDirectory())plan.modules.push(item.name);}catch{}
 });
 return plan;
}
// Aplica o plano (veja backupPlan). backups:false tira só as dependências antigas (de todos os backups fora de uso);
// keep menor aperta a retenção. Um backup apagado inteiro leva junto a node_modules dele.
function pruneBackups(root,{keep=keepBackups(),backups=true,modules=true}={}){
 const plan=backupPlan(root,{keep}),done={removed:[],modules:[],failed:[]};
 const remove=name=>{try{fs.rmSync(target(root,'updates/'+name),{recursive:true,force:true});return true;}catch{done.failed.push(name);return false;}};
 if(backups)for(const name of plan.remove)if(remove(name))done.removed.push(name);
 if(modules)for(const name of plan.modules)if(!done.removed.includes(name)&&remove(name+'/node_modules'))done.modules.push(name);
 return done;
}

function createHealth(root,{now=Date.now,period=180000,maxCrashes=3}={}){
 const pendingFile=path.join(root,'updates/pending-release.json');
 function pending(){return read(pendingFile);}
 function rollback(reason='startup_crash'){
  const state=pending();if(!state)return false;
  const lease=require('./lock').acquireLock(root,{action:'rollback'});
  try {
  if(!/^backup-[\w-]+$/.test(state.backup||''))throw Error('HEALTH_INVALID_BACKUP');
  const record=read(target(root,`updates/${state.backup}/release.json`));if(!record||!Array.isArray(record.saved))throw Error('HEALTH_INVALID_BACKUP');
  const badFile=path.join(root,'updates/bad-releases.json'),bad=read(badFile,[]);
  write(path.join(root,'updates/apply-journal.json'),JSON.stringify(record));recover(root,{lease});
  write(badFile,JSON.stringify([...bad,{sha:state.sha,version:state.toVersion,reason,at:now()}].slice(-20)));
  write(path.join(root,'updates/rollback.json'),JSON.stringify({...state,reason,at:now()}));
  fs.rmSync(pendingFile,{force:true});return true;
  } finally {lease.release();}
 }
 return {pending,rollback,
  ready(){const state=pending();if(state){state.readyAt=now();write(pendingFile,JSON.stringify(state));}return !!state;},
  confirm(){const state=pending();if(!state?.readyAt||now()-state.readyAt<period)return false;fs.rmSync(pendingFile,{force:true});
      // Versão aprovada: as dependências antigas guardadas no backup e os backups além dos mais novos saem (melhor esforço).
      let cleaned=null;try{cleaned=pruneBackups(root);}catch{/* a limpeza nunca impede a confirmação */}
      write(path.join(root,'updates/health.json'),JSON.stringify({...state,confirmed:true,confirmedAt:now(),...(cleaned?{cleaned:{backups:cleaned.removed.length,modules:cleaned.modules.length}}:{})}));return true;},
  crash(){const state=pending();if(!state)return false;state.crashCount=(state.crashCount||0)+1;delete state.readyAt;write(pendingFile,JSON.stringify(state));return state.crashCount>=maxCrashes?rollback():false;},
  period,
 };
}
module.exports={createHealth,keepBackups,listBackups,backupPlan,pruneBackups};
