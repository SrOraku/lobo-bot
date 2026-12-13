'use strict';
// !fantasma — apresenta Vladren Noctis, o Soberano da Noite Eterna (NPC do bot, antes Grim), e deixa admins ligarem/desligarem as incursões do grupo.
// !vampiro (apelido do mesmo comando) mostra a ficha completa dele; !vampiro on/off liga e desliga como !fantasma on/off.
// O nome do comando e do módulo continuam "fantasma": são identificadores internos.
const { card, mono, command, progress } = require('../ui/text');
const { LEVELS } = require('../middlewares/permissions');
const { getNumber } = require('../utils/helpers');

const ON = new Set(['on', 'ligar', 'ativar', 'liga', 'acordar']);
const OFF = new Set(['off', 'desligar', 'desativar', 'desliga', 'dormir']);
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

async function fantasma(sock, ctx) {
  const { jid, msg } = ctx;
  const ghost = require('../wolves/ghost');
  const word = fold((ctx.args || [])[0]);

  if (ON.has(word) || OFF.has(word)) {
    if ((ctx.senderLevel ?? 0) < LEVELS.GROUP_ADMIN)
      return sock.sendMessage(jid, { text: '❌ *Ação inválida!* _Só administradores podem ligar ou desligar as incursões de ' + ghost.NICK + '._' }, { quoted: msg });
    const enabled = ON.has(word);
    ghost.setEnabled(jid, enabled, ctx.sender);
    return sock.sendMessage(jid, {
      text: enabled
        ? `${ghost.EMOJI} *${ghost.NICK} despertou!* _Ele volta a caçar alguém ativo do grupo a cada 5 minutos._`
        : `🌑 *${ghost.NICK} voltou ao seu descanso.* _Sem incursões automáticas neste grupo. Ele ainda aceita duelos com_ ${command('!atacar')}.`
    }, { quoted: msg });
  }

  if (ctx.command === 'vampiro') return require('./stats').vampiro(sock, ctx);

  const strat = ghost.prepare();
  const state = ghost.status(jid);
  const alive = strat?.wolves_alive ?? 100;
  const next = state.enabled
    ? (state.lastRaidAt ? `_próxima por volta de ${new Date(state.lastRaidAt + ghost.RAID_EVERY_MS).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}_` : '_a próxima conversa do grupo o desperta_')
    : '_em repouso neste grupo_';
  const last = state.lastTarget ? `\n🎯 *Última vítima:* @${getNumber(state.lastTarget)}` : '';
  await sock.sendMessage(jid, {
    text: card(`${ghost.EMOJI} VLADREN NOCTIS`, [
      `🩸 *${ghost.TITLE_TEXT}* — _vampiro ancestral e líder do ${ghost.CLAN}_`,
      `❤️ *Lobos vivos:* ${mono(alive)}/${mono(100)} ${progress(alive, 100)}`,
      `🌑 *Incursões:* ${mono(state.raids)} • ${next}${last}`,
      '├─ ✦ *COMO USAR*',
      `▸ ${command('!atacar')} — _sem marcar ninguém, você enfrenta ${ghost.NICK}._`,
      `▸ ${command('!vampiro')} — _ficha completa dele (fora dos rankings)._`,
      `▸ ${command('!fantasma off')} / ${command('!fantasma on')} — _admins pausam ou liberam as incursões._`,
    ], { tip: '_Ele caça por conta própria a cada 5 minutos. Proteja a sua matilha!_' }),
    mentions: state.lastTarget ? [state.lastTarget] : [],
  }, { quoted: msg });
}

module.exports = { fantasma };
