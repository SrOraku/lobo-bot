'use strict';
const { logger, isBrazilianFake } = require('../utils/helpers');
const { manager } = require('../activations/manager');
const { mono } = require('../ui/text');
const { inspect, matchingFeatures, createMessageTracker, MODE_FEATURES } = require('../activations/message-rules');
const { warnLimit } = require('../moderation/rules');
const track = createMessageTracker();
async function handleProtection(sock, msg, { jid, sender, body, isGroup }) {
  if (!isGroup) return false;
  let deleted = false;
  async function remove(user) {
    const security=require('../security/groups/service').security();
    const c=await security.permissions.context(sock,jid,sock.user?.id,sock.user?.lid,{force:true});
    const target=await c.identify(user);
    if(!target.inGroup||security.permissions.isProtectedUser(target)||security.store.get(jid).pausedUntil>security.store.now())throw Error('PROTECTED_OR_PAUSED');
    const response = await security.engine.operation(sock,jid,{action:'REMOVE',target:user,value:null},()=>sock.groupParticipantsUpdate(jid,[user],'remove'));
    security.store.audit(jid,{actor:c.bot.canonical,target:target.canonical,action:'AUTO_REMOVE',authorized:true,result:'APPLIED'});
    if (Array.isArray(response) && response.some(item => item.status && !['200', '201'].includes(String(item.status))))
      throw Error('WhatsApp recusou a remoção.');
  }
  try {
    const enabled = (id) => manager.isEnabled(jid, id),
      data = inspect(msg.message);
    const policy = require('../activations/store').getStore().get(jid);
    const options = policy.options || {};
    const candidate = matchingFeatures(data, body || data.body, enabled, {
      allow: options.link_allow, words: options.badwords,
    });
    if (!candidate.length && !['antifake', 'antispam', 'antiflood'].some(enabled)) return false;
    const actor = await require('../activations/access').resolveActor(sock, { jid, msg });
    if (msg.key.fromMe || actor.owner || actor.admin || (actor.securityLevel||0)>=2) return false;
    const counter = track(jid, actor.phone || sender, body || data.body);
    if (enabled('antiflood') && counter.flood) candidate.push('antiflood');
    if (enabled('antispam') && counter.repeated) candidate.push('antispam');
    if (enabled('antifake') && actor.phone && isBrazilianFake(actor.phone.split('@')[0]))
      candidate.push('antifake');
    if (!candidate.length) return false;
    if (!actor.botAdmin) {
      logger.warn(
        { group: jid, feature: candidate[0] },
        'Proteção exige que o bot seja administrador.',
      );
      return false;
    }
    const feature = candidate[0];
    await sock.sendMessage(jid, { delete: msg.key });
    deleted = true;
    // Links e palavrões seguem o modo do grupo (apagar, advertir ou remover).
    const modeFeatures = candidate.filter(id => MODE_FEATURES.includes(id));
    // Regras sobrepostas produzem uma única advertência por mensagem.
    const modes = modeFeatures.map(id => options[id + '_mode'] || 'delete');
    const mode = modes.includes('kick') ? 'kick' : modes.includes('warn') ? 'warn' : 'delete';
    if (feature === 'antifake' || (modeFeatures.length && mode === 'kick')) {
      await remove(actor.jid || sender);
    } else if (modeFeatures.length && mode === 'warn') {
      if (!actor.phone) {
        logger.warn({ group: jid }, 'Mensagem apagada sem advertência: número não resolvido.');
        return true;
      }
      const limit = warnLimit(policy);
      const result = require('../moderation/warnings').getWarningStore().add(
        jid, actor.phone, 'automatico', modeFeatures.join(','), msg.key.id,
      );
      if (!result.duplicate) {
        let removed = false;
        if (result.count >= limit) {
          await remove(actor.jid || sender);
          removed = true;
        }
        const title = modeFeatures.some(id => id !== 'antipalavrao')
          ? '⚠️ ADVERTÊNCIA POR LINK' : '⚠️ ADVERTÊNCIA POR PALAVRÃO';
        await sock.sendMessage(jid, { text: require('../menus/render').frameNotice(title, [
          `*Advertências:* ${mono(result.count)}/${mono(limit)}.`,
          removed ? 'Participante removido ao atingir o limite.' : `Na advertência ${mono(limit)}, o participante será removido.`,
        ]) });
      }
    } else if (!modeFeatures.length && !['antiflood', 'antispam'].includes(feature)) {
      await sock.sendMessage(jid, { text: require('../menus/render').frameNotice('🛡️ MENSAGEM BLOQUEADA', [
        require('../activations/registry').feature(feature).name,
      ]) });
    }
    return true;
  } catch (error) {
    logger.warn({ code: error.code || error.name }, 'Falha ao executar proteção do grupo.');
    return deleted;
  }
}
module.exports = { handleProtection };
