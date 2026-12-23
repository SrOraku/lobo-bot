'use strict';
require('dotenv').config();
const { cleanJid, getNumber, PREFIX, BOT_NAME, logger } = require('../utils/helpers');
const db = require('../utils/database');
const { bus, EVENTS }       = require('../core/eventBus');
const { execute }           = require('../core/commandRegistry');
const { handleProtection }  = require('./protection');
const { handleAutoReply }   = require('./autoReply');
const { handleXP }          = require('./xp');

async function processMessage(sock, msg) {
  try {
    if (!msg.message) return;
    if (msg.key.fromMe) {
      const { IdentityResolver, verifiedMember } = await import('../../addons/alcateia/src/identity.js');
      const actor = await verifiedMember(new IdentityResolver(sock, ''), sock.user?.id, sock.user?.lid);
      if (!actor?.phoneNumber || !require('../utils/owners').ownerNumbers().includes(actor.phoneNumber.split('@')[0])) return;
    }
    const jid = msg.key.remoteJid;
    if (!jid || jid === 'status@broadcast') return;

    const isGroup      = jid.endsWith('@g.us');
    const sender       = msg.key.fromMe ? cleanJid(sock.user?.id || '') : isGroup ? cleanJid(msg.key.participant || '') : cleanJid(jid);
    if (!sender) return;
    const senderNumber = getNumber(sender);
    const pushName     = msg.pushName || senderNumber;

    // Extrair texto
    const msgType = Object.keys(msg.message)[0];
    let body = '';
    if (msgType === 'conversation')             body = msg.message.conversation || '';
    else if (msgType === 'extendedTextMessage') body = msg.message.extendedTextMessage?.text || '';
    else if (msgType === 'imageMessage')        body = msg.message.imageMessage?.caption || '';
    else if (msgType === 'videoMessage')        body = msg.message.videoMessage?.caption || '';
    if(!body)body=require('../activations/message-rules').inspect(msg.message).body;
    body = body.trim();
    if (msg.key.fromMe && !body.startsWith(PREFIX) && !/^\d+$/.test(body)) return;

    const parts = body.startsWith(PREFIX) ? body.slice(PREFIX.length).trim().split(/\s+/) : [];
    const command = parts.shift()?.toLowerCase();
    // Licença do bot (Painel Lobo Bot): sem licença ativa nada roda daqui para baixo (comandos, proteções e
    // automações). Só o BOT_OWNER ou o criador, quando manda um comando, recebe o pedido de !resgatar CHAVE.
    const license = require('../licensing/paid-access');
    const licenseCtx = { jid, sender, isGroup, msg, command, args: parts, PREFIX };
    if (!license.liberado()) { await license.whileLocked(sock, licenseCtx); return; }
    const dispatch = (user) => {
      const { groupNames } = require('../utils/group-names');
      const groupName = isGroup ? groupNames.nameOf(jid) || db.getGroup(jid)?.name || null : null;
      if (isGroup && !groupName) groupNames.lookup(sock, jid);
      return execute(command, sock, { jid, sender, senderNumber, pushName, groupName, isGroup,
        args: parts, body, command, msg, msgType, user, BOT_NAME, PREFIX });
    };
    const groupSwitch = isGroup && command && require('../activations/policy').isGroupSwitch(command, parts);
    if (isGroup && !require('../activations/store').getStore().isBotEnabled(jid)) {
      if (groupSwitch) {
        const user = db.getUser(sender);
        if (!user?.banned && !user?.muted) await dispatch(user);
      }
      return;
    }

    if(await require('../automation/anti-pv').createAntiPV(db).handle(sock,msg,{jid,sender,isGroup}))return;
    await require('../services/universal-currency').linkMessageWallet(db,sock,msg,{jid,sender,isGroup});
    db.upsertUser(sender, pushName);
    const user = db.getUser(sender);

    if (user?.banned) return;
    if (user?.muted && body.startsWith(PREFIX)) return;

    if (isGroup) {
      db.upsertActivity(sender, jid);
      db.upsertGroup(jid, '');
      try { require('../wolves/ghost').watch(sock, jid); } catch { /* o fantasma nunca atrapalha a conversa */ }
    }

    bus.emit(EVENTS.MESSAGE_RECEIVED, { sender, jid, isGroup, body });

    if (isGroup) {
      // Silêncio com prazo e modo lento (Lobo Group): só atuam em grupos que têm a regra; admins e donos ficam de fora.
      if (await require('../lobo/grupo').enforce(sock, msg, { jid })) return;
      const blocked = await handleProtection(sock, msg, { jid, sender, body, isGroup });
      if (blocked) return;
      if (groupSwitch) return await dispatch(user);
      // Moderação contextual (desligada por padrão): só sinaliza; punição depende de revisão humana.
      if (body && !body.startsWith(PREFIX)) { try { require('../moderation/gestao').gestao().observe(sock, msg, { jid, sender, body }).catch(() => {}); } catch { /* moderação é auxiliar */ } }
    }

    // Auto Figurinha e figurinhas de som (grupos) e modo lote (!figlote, que também vale no
    // privado, mas só para quem abriu um lote): nunca atrasam nem derrubam o restante do fluxo.
    const stickerAutomation = require('./sticker-automation');
    if (isGroup || stickerAutomation.hasBatch?.(jid, sender)) stickerAutomation.handleStickerAutomation(sock, msg, { jid, sender, pushName, body, user, isGroup, groupName: require('../utils/group-names').groupNames.nameOf(jid) }).catch(() => {});

    if (isGroup && /^\d+$/.test(body) && await require('../activations/interaction').interaction().handle(sock,
      { jid, sender, msg, isGroup, senderNumber, pushName }, body)) return;

    if (isGroup && body) await handleXP(sock, msg, { jid, sender, body, user });
    if (isGroup && body && !body.startsWith(PREFIX) && await require('./autoDownload').handleAutoDownload(sock,msg,{jid,sender,body,isGroup,user,pushName,senderNumber})) return;
    if (isGroup && body && !body.startsWith(PREFIX)) {
      let resting = false;
      try { const routines = require('../automation/rotinas'); resting = routines.resting(jid); routines.routines().react(sock, msg, { jid, body }).catch(() => {}); } catch { /* automações são auxiliares */ }
      if (!resting) await handleAutoReply(sock, msg, { jid, sender, body });
    }
    if(isGroup&&body&&!body.startsWith(PREFIX)){
      const result=await require('../games/gartic').gartic().guess(sock,{jid,sender,pushName,msg},body);
      if(result){await sock.sendMessage(jid,{text:result},{quoted:msg});return;}
    }
    // Lobo Vivo (desligado por padrão): responde quando chamado, cumprimenta e fala sozinho com frequência limitada.
    if (isGroup && !body.startsWith(PREFIX)) {
      try { await require('../persona/lobo-vivo').loboVivo().handle(sock, msg, { jid, sender, pushName, body, msgType, groupName: require('../utils/group-names').groupNames.nameOf(jid) }); }
      catch (error) { logger.error({ component: 'lobo-vivo', code: error.code || error.name }, 'Lobo Vivo indisponível.'); }
      return;
    }
    if (!body.startsWith(PREFIX)) return;

    // !resgatar e !meuacesso são só do dono: de qualquer outra pessoa ficam sem resposta e a chave não é usada.
    if (license.handles(command)) { await license.command(sock, licenseCtx); return; }
    await dispatch(user);
    // Licença perto do fim (3 dias e 1 dia): o dono é avisado depois de um comando dele no privado.
    if (!isGroup) await license.remind(sock, licenseCtx).catch(() => {});
    try {
      const progress=require('../progression/service').progression();
      progress.touch(jid,sender);
      const unlocked=progress.refresh(jid,sender);
      if(unlocked.length){const cheer=isGroup?require('../persona/lobo-vivo').loboVivo().celebration(jid,pushName):null;await sock.sendMessage(jid,{text:require('../menus/render').frameNotice('🏆 CONQUISTA DESBLOQUEADA',[...unlocked.map(a=>`${a.emoji} ${a.name} • +${a.reward} WoK coin`),...(cheer?[cheer]:[])])},{quoted:msg});}
    } catch(error){logger.error({component:'progression',code:error.code||'PROGRESSION_FAILED'},'Falha na progressão.');}
    // Retrato diário da economia do chat (um por dia; os seguintes são ignorados). Falhar aqui nunca afeta o comando.
    try { if(isGroup)require('../economy/health').economyHealth().snapshot(jid); }
    catch(error){logger.error({component:'economy-health',code:error.code||'SNAPSHOT_FAILED'},'Falha no retrato econômico.');}

  } catch (err) {
    logger.error({ err }, 'Erro em handleMessage');
  }
}

async function handleMessage(sock,msg) {
  const chat=msg.key?.remoteJid;
  if(!chat||chat==='status@broadcast')return;
  try {return await require('../isolation/context').run(chat,()=>processMessage(sock,msg));}
  catch(error){logger.error({code:error.code||error.name},'Não foi possível processar o chat isolado.');}
}
module.exports = { handleMessage };
