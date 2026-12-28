'use strict';
const db = require('../utils/database');
const fs = require('node:fs');
const path = require('node:path');
const welcomeImage = path.join(__dirname, '../assets/bem-vindo.jpg');
const goodbyeImage = path.join(__dirname, '../assets/despedida.jpg');
const { welcomeCaption, removedCaption, GOODBYE } = require('../menus/group-captions');
const { cleanJid, getNumber, logger } = require('../utils/helpers');

// Licença do bot: sem licença ativa os eventos de grupo não fazem nada (proteções, lista negra, boas-vindas e bônus).
const licensed = () => require('../licensing/paid-access').liberado();

// Saiu sozinho: quem fez a ação (author ou authorPn, LID ou telefone) é a própria pessoa. Sem autor, conta como saída (como antes).
function selfLeave(update, ids) {
  const authors = [update.author, update.authorPn].filter(Boolean).map(cleanJid);
  return !authors.length || authors.some(author => ids.includes(author));
}

async function processGroupParticipantsUpdate(sock, update) {
  try {
    if (!licensed()) return;
    const { id, participants, action } = update;
    const guard = require('../security/groups/service').security();
    await guard.engine.participants(sock,update);
    try { require('../moderation/gestao').recordParticipants(update); } catch { /* histórico administrativo é auxiliar */ }
    try { require('../stats/grupo').groupStats().participants(update); } catch { /* estatística é auxiliar */ }
    // Lista negra (!ln): quem está nela é removido na entrada e não recebe boas-vindas nem bônus.
    let listed = new Set();
    if (action === 'add' && db.db) {
      try { listed = await require('../security/blacklist').enforce(sock, update, { service: guard, database: db }); }
      catch (error) { logger.error({ component: 'blacklist', code: error.code || 'ENFORCE_FAILED' }, 'Não foi possível aplicar a lista negra.'); }
    }
    // Anti-Raid: muitas entradas em pouco tempo fecham o grupo e pausam as boas-vindas (e o bônus) na janela de calma.
    const raid = action === 'add' ? await require('../moderation/anti-raid').antiRaid().observe(sock, update) : { quiet: false };

    for (const participant of participants) {
      const jid = cleanJid(typeof participant === 'string' ? participant : participant?.id || participant?.phoneNumber || '');
      if (!jid) continue;
      const number = getNumber(typeof participant === 'object' && participant.phoneNumber ? cleanJid(participant.phoneNumber) : jid);
      const ids = [jid, typeof participant === 'object' ? participant.phoneNumber : null, typeof participant === 'object' ? participant.lid : null].filter(Boolean).map(cleanJid);
      // Na entrada também consulta a lista direto: se a aplicação falhou no meio, quem está nela não ganha boas-vindas nem bônus.
      if (action === 'add' && (ids.some(item => listed.has(item)) || (db.db && require('../security/blacklist').isListed(db, id, ids)))) continue;
      if (action === 'remove' && db.db && require('../security/blacklist').isListed(db, id, ids)) continue;

      if (action === 'add') {
        // Boas-vindas
        if (!raid.quiet && require('../activations/manager').manager.isEnabled(id,'bemvindo')) {
          db.upsertUser(jid, number);

          // WoK coin de boas-vindas: uma vez por pessoa neste grupo. Quem sai e
          // volta (inclusive com outro identificador) não recebe de novo.
          const goldStart = parseInt(process.env.GOLD_START) || 500;
          const phone = typeof participant === 'object' && participant.phoneNumber ? cleanJid(participant.phoneNumber) : null;
          const lid = typeof participant === 'object' && participant.lid ? cleanJid(participant.lid) : null;
          db.grantEntryBonus(id, [jid, phone, lid], jid, goldStart);

          // Inicializar estratégia de lobos
          if (!db.getStrategy(jid)) {
            db.upsertStrategy(jid, 34, 33, 33);
          }

          let groupName = db.getGroup?.(id)?.name || 'Alcateia';
          if (typeof sock.groupMetadata === 'function') {
            try { groupName = (await sock.groupMetadata(id))?.subject || groupName; }
            catch { logger.warn('Nome do grupo indisponível; usando o nome salvo.'); }
          }
          const caption = welcomeCaption(number, groupName);

          try {
            await sock.sendMessage(id, {
              image: fs.readFileSync(welcomeImage), caption, mentions: [jid]
            });
          } catch {
            logger.warn('Não foi possível enviar a imagem de boas-vindas; enviando texto.');
            await sock.sendMessage(id, { text: caption, mentions: [jid] });
          }
        }

      } else if (action === 'remove') {
        if (require('../activations/manager').manager.isEnabled(id,'despedida')) {
          // Saiu sozinho: despedida. Removido por um admin ou pelo bot: aviso de remoção, com a mesma imagem.
          const caption = selfLeave(update, ids) ? GOODBYE : removedCaption(number);
          try {
            await sock.sendMessage(id, {image: fs.readFileSync(goodbyeImage), caption, mentions: [jid]});
          } catch {
            logger.warn('Não foi possível enviar a imagem de despedida; enviando texto.');
            await sock.sendMessage(id, {text: caption, mentions: [jid]});
          }
        }
      }
    }
  } catch (err) {
    logger.error('Erro no handleGroupParticipantsUpdate:', err);
  }
}

async function handleGroupsUpdate(sock, updates) {
  try {
    if (!licensed()) return;
    for (const update of updates) {
      if (!update.id) continue;
      await require('../security/groups/service').security().engine.groups(sock,update);
      const group = db.getGroup(update.id);
      if (!group) continue;

      if (update.subject) {
        const guard = require('../security/groups/service').security();
        const baseline=guard.store.get(update.id).baseline;
        db.updateGroup(update.id,'name',guard.manager.isEnabled(update.id,'lockname')||guard.manager.isEnabled(update.id,'antiroubo')?baseline.subject||update.subject:update.subject);
      }
    }
  } catch (err) {
    logger.error('Erro no handleGroupsUpdate:', err);
  }
}

async function handleGroupParticipantsUpdate(sock,update){return require('../isolation/context').run(update.id,()=>processGroupParticipantsUpdate(sock,update));}
module.exports = { handleGroupParticipantsUpdate, handleGroupsUpdate };
