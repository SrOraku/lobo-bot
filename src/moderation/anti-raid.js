'use strict';
// Anti-Raid: muitas entradas em pouco tempo (normalmente por link de convite) fecham o grupo para só
// administradores falarem e avisam os admins, mencionando quem entrou.
//   • Ninguém é removido automaticamente: uma turma real que chega junta não pode ser expulsa por engano.
//   • Pessoas adicionadas por um administrador não contam: só entradas por link ou adicionadas por membros comuns.
//   • A contagem usa a janela persistente da LOBO SECURITY (security_action_windows); o grupo é fechado pelo
//     caminho oficial (engine.operation), que marca a mudança como do próprio bot.
//   • Durante a janela de calma (10 min) o bot não manda boas-vindas nem dá o bônus de entrada, para a
//     enxurrada não virar spam nem WoK coin de graça; quem entra de novo depois da janela recebe normalmente.
const { frameNotice } = require('../menus/render');
const { mono, command } = require('../ui/text');

const RAID = Object.freeze({ joins: 6, windowMs: 60_000, quietMs: 10 * 60_000, mention: 20 });
const idOf = value => (typeof value === 'string' ? value : value?.id || value?.phoneNumber || value?.lid || '');

function createAntiRaid({ service, now = Date.now, prefix, isEnabled, settings = RAID } = {}) {
  const security = () => service || require('../security/groups/service').security();
  const enabled = (group, id) => (isEnabled ? isEnabled(group, id) : security().manager.isEnabled(group, id));
  const p = () => prefix || require('../config').get('PREFIX');
  const quietUntil = new Map(), recent = new Map();

  /** O grupo está na janela de calma depois de um raid? */
  function quiet(group) {
    const until = quietUntil.get(group) || 0;
    if (until > now()) return true;
    if (until) { quietUntil.delete(group); recent.delete(group); }
    return false;
  }

  async function addedByAdmin(sock, update, joined) {
    const author = update.author;
    if (!author || joined.includes(author)) return false;
    try {
      const c = await security().permissions.context(sock, update.id, author, update.authorPn, { force: false });
      return (c.actor.level || 0) >= 1;
    } catch { return false; }
  }

  /** Observa uma atualização de participantes; devolve { quiet, raid }. Nunca lança. */
  async function observe(sock, update) {
    const group = update?.id;
    try {
      if (update?.action !== 'add' || !group?.endsWith('@g.us') || !enabled(group, 'antiraid')) return { quiet: false, raid: false };
      const joined = (update.participants || []).map(idOf).filter(Boolean);
      const calm = quiet(group);
      if (!joined.length || await addedByAdmin(sock, update, joined)) return { quiet: calm, raid: false };
      const list = [...(recent.get(group) || []).filter(item => item.at > now() - settings.windowMs), ...joined.map(jid => ({ jid, at: now() }))];
      recent.set(group, list.slice(-settings.mention));
      const guard = security();
      const count = guard.store.count(group, 'antiraid', 'join', settings.windowMs, joined.length);
      if (calm || count < settings.joins) return { quiet: calm, raid: false };
      quietUntil.set(group, now() + settings.quietMs);
      await alarm(sock, group, count, recent.get(group));
      return { quiet: true, raid: true };
    } catch (error) {
      require('../config/logger').logger.warn({ component: 'antiraid', code: error.code || 'ANTIRAID_FAILED' }, 'Anti-raid não conseguiu avaliar a entrada.');
      return { quiet: group ? quiet(group) : false, raid: false };
    }
  }

  async function alarm(sock, group, count, list) {
    const guard = security();
    let closed = false, reason = 'BOT_NOT_ADMIN';
    try {
      const c = await guard.permissions.context(sock, group, sock.user?.id, sock.user?.lid, { force: true });
      if (c.bot?.isAdmin) {
        await guard.engine.operation(sock, group, { action: 'SETTINGS_CHANGE', target: 'announce', value: true },
          () => sock.groupSettingUpdate(group, 'announcement'));
        closed = true; reason = 'GROUP_CLOSED';
      }
    } catch (error) { reason = 'CLOSE_FAILED'; require('../config/logger').logger.warn({ component: 'antiraid', code: error.code || 'CLOSE_FAILED' }, 'Anti-raid não conseguiu fechar o grupo.'); }
    guard.store.audit(group, { actor: 'antiraid', action: 'RAID_DETECTED', newValue: { joins: count, windowMs: settings.windowMs }, authorized: true, result: reason });
    const mentions = (list || []).map(item => item.jid).filter(Boolean);
    const seconds = Math.round(settings.windowMs / 1000), minutes = Math.round(settings.quietMs / 60_000);
    const text = frameNotice('🚨 ANTI-RAID', [
      `*${mono(count)} entradas* em menos de ${mono(seconds)} s.`,
      closed ? '🔒 Grupo fechado: só administradores enviam mensagens.' : '⚠️ Não consegui fechar o grupo: o bot precisa ser administrador.',
      ...(mentions.length ? ['*Quem entrou:* ' + mentions.map(jid => '@' + jid.split('@')[0]).join(' ')] : []),
      `Administradores: confiram os novos membros e reabram com ${command(p() + 'abrirgrupo')}.`,
      `> Ninguém foi removido automaticamente. Boas-vindas pausadas por ${mono(minutes)} min.`,
    ]);
    try { await sock.sendMessage(group, { text, mentions }); }
    catch { require('../config/logger').logger.warn({ component: 'antiraid' }, 'Aviso do anti-raid não enviado.'); }
  }

  return { observe, quiet };
}

let current;
function antiRaid() { return current || (current = createAntiRaid()); }
module.exports = { createAntiRaid, antiRaid, RAID };
