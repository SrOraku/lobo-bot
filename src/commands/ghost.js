'use strict';
// !fantasma — mostra o jogador-fantasma do bot (Grim) e deixa admins ligarem/desligarem as incursões do grupo.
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
      return sock.sendMessage(jid, { text: '❌ *Ação inválida!* _Só administradores podem ligar ou desligar as incursões do fantasma._' }, { quoted: msg });
    const enabled = ON.has(word);
    ghost.setEnabled(jid, enabled, ctx.sender);
    return sock.sendMessage(jid, {
      text: enabled
        ? `👻 *${ghost.NICK} acordou!* _Ele volta a atacar alguém ativo do grupo a cada 5 minutos._`
        : `😴 *${ghost.NICK} foi dormir.* _Sem incursões automáticas neste grupo. Ele ainda aceita duelos com_ ${command('!atacar')}.`
    }, { quoted: msg });
  }

  const strat = ghost.prepare();
  const state = ghost.status(jid);
  const alive = strat?.wolves_alive ?? 100;
  const next = state.enabled
    ? (state.lastRaidAt ? `_próxima por volta de ${new Date(state.lastRaidAt + ghost.RAID_EVERY_MS).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}_` : '_a próxima conversa do grupo o desperta_')
    : '_adormecido neste grupo_';
  const last = state.lastTarget ? `\n🎯 *Última vítima:* @${getNumber(state.lastTarget)}` : '';
  await sock.sendMessage(jid, {
    text: card('👻 O FANTASMA DO BOT', [
      `🐺 *${ghost.NICK}* — _${ghost.TITLE.replace('👻 ', '')} controlado pelo bot_`,
      `❤️ *Lobos vivos:* ${mono(alive)}/${mono(100)} ${progress(alive, 100)}`,
      `🌑 *Incursões:* ${mono(state.raids)} • ${next}${last}`,
      '├─ ✦ *COMO USAR*',
      `▸ ${command('!atacar')} — _sem marcar ninguém, você enfrenta o ${ghost.NICK}._`,
      `▸ ${command('!perfil grim')} — _ficha completa dele (fora dos rankings)._`,
      `▸ ${command('!fantasma off')} / ${command('!fantasma on')} — _admins pausam ou liberam as incursões._`,
    ], { tip: '_Ele ataca a cada 5 minutos. Fique de olho nos lobos!_' }),
    mentions: state.lastTarget ? [state.lastTarget] : [],
  }, { quoted: msg });
}

module.exports = { fantasma };
