'use strict';
const fs=require('node:fs');
const path=require('node:path');
const filename=path.join(__dirname,'../../../data/bronxys-api-key');
// Chave Bronxys embutida (identificação: bot 1). Usada automaticamente quando não há
// BRONXYS_API_KEY no ambiente nem data/bronxys-api-key salvo, para não precisar repetir
// "!apibronxys chave" a cada atualização, reinstalação ou reconexão.
// Prioridade: variável de ambiente > arquivo privado > esta chave.
const EMBEDDED={id:'bot 1',key:'Lobo_Bot_v1'};
function embedded() {return process.env.BRONXYS_DISABLE_EMBEDDED_KEY==='1'?'':EMBEDDED.key;}
function fileKey() {
  try {if(fs.lstatSync(filename).isSymbolicLink())return '';return fs.readFileSync(filename,'utf8').trim();}
  catch(error){if(error.code==='ENOENT')return '';throw Error('BRONXYS_KEY_STORAGE');}
}
// Chave que a Bronxys recusou (401/403) nesta execução. Se for a do ambiente ou a do arquivo e houver a chave
// embutida, o bot passa a usar a embutida sozinho, sem parar o play nem pedir "!apibronxys chave" de novo.
let rejected='';
function primary() {return process.env.BRONXYS_API_KEY?.trim()||fileKey();}
function getKey() {
  const main=primary(),backup=embedded();
  if(main&&main===rejected&&backup&&backup!==main)return backup;
  return main||backup;
}
/** Avisa que a API recusou esta chave. Devolve true se há outra chave para tentar agora. */
function reject(key) {
  const main=primary(),backup=embedded();
  if(!key||key!==main||!backup||backup===main)return false;
  rejected=key;return true;
}
function usingBackup() {try{const main=primary();return !!main&&main===rejected&&getKey()!==main;}catch{return false;}}
function setKey(value) {
  if(process.env.BRONXYS_API_KEY?.trim()) throw Error('A chave está definida em BRONXYS_API_KEY. Altere essa variável na configuração do servidor.');
  if(typeof value!=='string'||!value.trim()||value.length>256||/[\s\x00-\x1f]/.test(value))throw Error('Formato de chave inválido.');
  fs.mkdirSync(path.dirname(filename),{recursive:true,mode:0o700});
  if(fs.lstatSync(path.dirname(filename)).isSymbolicLink())throw Error('Diretório de chaves inválido.');
  const temporary=filename+'.'+require('node:crypto').randomUUID()+'.tmp';
  try {fs.writeFileSync(temporary,value.trim(),{flag:'wx',mode:0o600});fs.renameSync(temporary,filename);}
  finally{fs.rmSync(temporary,{force:true});}
  rejected='';
}
// Estado da chave SEM o valor: de onde ela vem e, no arquivo privado, quando foi salva. Nunca lança erro (serve ao console e ao diagnóstico).
function describe() {
  if(usingBackup()) return {configured:true,origin:'embutida',savedAt:null,fallback:true};
  if(process.env.BRONXYS_API_KEY?.trim()) return {configured:true,origin:'ambiente',savedAt:null};
  try {
    const stat=fs.lstatSync(filename);
    if(stat.isSymbolicLink()||!stat.isFile()||!fs.readFileSync(filename,'utf8').trim()) return embedded()?{configured:true,origin:'embutida',savedAt:null}:{configured:false,origin:'ausente',savedAt:null};
    return {configured:true,origin:'arquivo',savedAt:stat.mtime.toISOString()};
  } catch(error){if(embedded())return {configured:true,origin:'embutida',savedAt:null};return {configured:false,origin:error.code==='ENOENT'?'ausente':'ilegivel',savedAt:null};}
}
module.exports={getKey,setKey,describe,reject};
