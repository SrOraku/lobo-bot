import { createHash, randomUUID } from 'node:crypto';
import { COOLDOWNS, LIMITS, OWNER_NUMBER } from './constants.js';
import { GameError, isGameOwner, assertBalance, brazilianNumber, canonicalPlayerJid,
  integer, quantity, formatRemaining, validatePlayer } from './validation.js';
import { registerPlayer, requirePlayer, ensurePlayer, addWolves, trainPlayer, setFormation, rankPlayers } from './players.js';
import { SHOP_ITEMS, buyItem } from './shop.js';
import { createClan, joinClan, clanProfile, leaveClan, kickMember, transferLeadership,
  allianceStatus, proposeAlliance, acceptAlliance, refuseAlliance, breakAlliance } from './clans.js';
import { runEvent } from './events.js';
import { resolveBattle } from './battle.js';
import { consumeCommand } from './rate-limit.js';
import { isRPCommand } from '../rp/commands.js';
import { dispatchRP } from '../rp/service.js';
import { credit, debit } from './wallet.js';
import { workshop } from '../rp/workshop.js';
import { market } from '../rp/market.js';
import { RP_ITEMS } from '../rp/shop.js';
import { ensureRP } from '../rp/state.js';
import { expedition } from './expedition.js';
import { warCommand } from './war.js';
import { raidDen, clanByName, findStyle, denView, denList, upgradeDen, shieldDen, clanVault } from './dens.js';

const RECORDED = new Set(['comprar', 'rpcomprar', 'usar', 'transferir', 'trabalhar', 'acao', 'treino', 'evento', 'ataque', 'descansar']);
const MARKET_ACTIONS = ['vender', 'comprar', 'cancelar', 'pedir', 'entregar'];
function recordsAction(command, sub) {
  return RECORDED.has(command) || (command === 'oficina' && sub === 'fabricar')
    || (command === 'expedicao' && ['criar', 'entrar', 'sair', 'iniciar', 'escolher'].includes(sub))
    || (command === 'mercado' && MARKET_ACTIONS.includes(sub));
}

// Ponte Floresta Viva → Cidade RP. O adaptador SQLite coloca em game.universalStash o armazém de materiais de cada
// jogador; numa ação da cidade bem-sucedida, o do próprio autor entra na mochila RP (limite 999 por item) e
// game.universalDelivered diz ao adaptador o que baixar do armazém, na mesma transação. Ação recusada = nada muda.
const CITY_COMMANDS = new Set(['oficina', 'expedicao', 'mercado']);
const MATERIAL_NAMES = new Map(RP_ITEMS.filter(item => item.type === 'material').map(item => [item.id, item.name]));
function deliverStash(game, jid, now) {
  const pending = game.universalStash?.[jid], player = Object.hasOwn(game.players || {}, jid) ? game.players[jid] : null;
  if (!pending || !player?.rp || game.universalDelivered) return null;
  let rp;
  try { rp = ensureRP(player, now); } catch (error) { if (error instanceof GameError) return null; throw error; }
  const arrived = [];
  for (const [id, qty] of Object.entries(pending)) {
    if (!MATERIAL_NAMES.has(id) || !Number.isSafeInteger(qty) || qty <= 0) continue;
    const current = Object.hasOwn(rp.inventory, id) ? rp.inventory[id] : 0;
    const moved = Math.min(qty, 999 - current);
    if (moved <= 0) continue;
    rp.inventory[id] = current + moved;
    arrived.push({ id, name: MATERIAL_NAMES.get(id), qty: moved });
  }
  if (!arrived.length) return null;
  rp.updatedAt = now;
  game.universalDelivered = { jid, items: Object.fromEntries(arrived.map(item => [item.id, item.qty])) };
  return arrived;
}

function exactArgs(args, count, usage) {
  if (args.length !== count) throw new GameError(`Use ${usage}.`);
}

function safeAdd(value, delta, label = 'Saldo') {
  const next = value + delta;
  return integer(next, { label });
}

function ensureBattlePlayer(player, now) {
  if (player.hp <= 0) throw new GameError('Um dos jogadores está sem HP. Consulte !loja e compre um item de recuperação; o evento lunar e a administração do jogo também podem recuperar HP.', 'HP');
  if (player.lastBattle !== null && now - player.lastBattle < COOLDOWNS.battle) {
    throw new GameError(`${player.name}: aguarde ${formatRemaining(COOLDOWNS.battle - (now - player.lastBattle))} para outra batalha.`, 'COOLDOWN');
  }
}

function completeBattle(game, attacker, defender, request, now) {
  if (attacker.jid === defender.jid) throw new GameError('Você não pode atacar a si mesmo.');
  ensureBattlePlayer(attacker, now);
  ensureBattlePlayer(defender, now);
  const battle = { id: randomUUID(), chatId: request.chatId, mode: 'pvp',
    ...resolveBattle(attacker, defender, { now }) };
  battle.date = new Date(now).toISOString().slice(0, 10);
  battle.time = new Date(now).toISOString().slice(11, 23);
  for (const [player, side] of [[attacker, battle.attacker], [defender, battle.defender]]) {
    player.hp = side.hpAfter;
    player.coins = side.coinsAfter;
    const counter = { win: 'wins', loss: 'losses', draw: 'draws' }[side.outcome];
    player[counter] = safeAdd(player[counter], 1, counter);
    player.winStreak=side.outcome==='win'?(player.winStreak||0)+1:0;
    player.bestWinStreak=Math.max(player.bestWinStreak||0,player.winStreak);
    player.lastBattle = now;
    player.updatedAt = now;
    if (player.clan) {
      const clan = game.clans[player.clan];
      if (clan && clan.members.includes(player.jid)) {
        if (side.outcome === 'win') clan.wins = safeAdd(clan.wins, 1, 'Vitórias do clã');
        if (side.outcome === 'loss') clan.losses = safeAdd(clan.losses, 1, 'Derrotas do clã');
        clan.coins = safeAdd(clan.coins, Math.max(0, side.coinChange), 'Moedas do clã');
        clan.updatedAt = now;
      }
    }
    validatePlayer(player);
  }
  game.battles.push(battle);
  return { type: 'battle', battle };
}

export class GameService {
  constructor({ store, now = () => Date.now(), rng = Math.random, isOwner = isGameOwner }) { this.store = store; this.now = now; this.rng = rng; this.isOwner = isOwner; }

  async execute(request) {
    try {
      const jid = canonicalPlayerJid(request.actor?.jid);
      const now = integer(request.now ?? this.now(), { label: 'Data' });
      return await this.store.transactionGame((game, receipts) => {
        const event = request.eventId;
        const recorded = event != null && recordsAction(request.command, String(request.args?.[0] || '').toLowerCase());
        if (recorded && (typeof event !== 'string' || !event.trim() || event.length > 240)) {
          throw new GameError('Identificador da mensagem inválido.');
        }
        // Standalone JSON has no SQLite adapter. Its receipts share the same atomic save as the action.
        const key = recorded && !receipts && createHash('sha256').update(JSON.stringify([request.chatId, jid, event])).digest('hex');
        if (recorded && (receipts ? receipts.seen(jid, event) : Object.hasOwn(game.actionReceipts || {}, key))) {
          return { type: 'error', code: 'DUPLICATE_ACTION', message: 'Esta mensagem já foi processada.' };
        }
        const allowance = consumeCommand(game, jid, now);
        if (!allowance.allowed) return { type: 'rate-limit', ...allowance };
        // Keep the accepted anti-spam timestamp even if the action is rejected,
        // while discarding every partial action mutation on validation failure.
        const action = structuredClone(game);
        // Leitor da linhagem (só leitura, não enumerável) acompanha a cópia de trabalho.
        if (typeof game.universalLineage === 'function') Object.defineProperty(action, 'universalLineage', { value: game.universalLineage, configurable: true, enumerable: false });
        try {
          const city = isRPCommand(request.command) || CITY_COMMANDS.has(request.command);
          // Antes da ação, para a oficina já enxergar os materiais; depois, para quem acabou de criar o perfil RP.
          let arrived = city ? deliverStash(action, jid, now) : null;
          const response = this.dispatch(action, { ...request, actor: { ...request.actor, jid } }, now);
          if (city && !arrived) arrived = deliverStash(action, jid, now);
          if (arrived) response.arrived = arrived;
          // Optional integration metadata is consumed by the SQLite adapter in
          // the same transaction as the successful game action. The standalone
          // JSON game remains independent of the host bot and its database.
          const missionKind = response.type === 'training' ? 'training' : response.type === 'rp-work' ? 'rp_work' : null;
          const ownEvent = typeof request.eventId === 'string' && request.eventId;
          const missionEvents = [];
          if (missionKind && ownEvent) missionEvents.push({ chat: request.chatId, user: jid, event: request.eventId, kind: missionKind, at: now });
          if (response.crafted && ownEvent) missionEvents.push({ chat: request.chatId, user: jid, event: request.eventId, kind: 'craft', at: now });
          // Expedição concluída conta para todos que jogaram pelo menos um turno (um registro por expedição e jogador).
          for (const member of response.completed?.members || []) {
            missionEvents.push({ chat: request.chatId, user: member, event: 'expedicao:' + response.completed.id, kind: 'expedition_complete', at: now });
          }
          if (missionEvents.length) response.missionEvents = missionEvents;
          if (recorded) {
            if (receipts) receipts.save(jid, event, request.command, now);
            else (action.actionReceipts ??= {})[key] = now;
          }
          for (const [key, value] of Object.entries(action)) game[key] = value;
          return response;
        } catch (error) {
          if (error instanceof GameError) return { type: 'error', message: error.message, code: error.code };
          throw error;
        }
      });
    } catch (error) {
      if (error instanceof GameError) return { type: 'error', message: error.message, code: error.code };
      throw error;
    }
  }

  dispatch(game, request, now) {
    const { command, actor } = request;
    const args = request.args || [];
    const argText = request.argText || '';
    // Old invitations have no effect after duels were removed.
    game.duels = {};
    if (command === 'admin') return this.admin(game, request, now);
    if (isRPCommand(command, args)) return dispatchRP(game, request, { now, rng: this.rng });
    if (command === 'mercado') {
      // Consultar o mercado não inscreve ninguém no jogo; anunciar, comprar e cancelar sim.
      const sub = String(args[0] || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      const browsing = ![...MARKET_ACTIONS, 'meus'].includes(sub);
      const player = browsing ? (Object.hasOwn(game.players, actor.jid) ? requirePlayer(game, actor.jid) : null) : ensurePlayer(game, actor, now);
      return market(game, player, request, now);
    }
    if (command === 'start') {
      exactArgs(args, 0, '!start');
      return { type: 'registered', player: registerPlayer(game, actor, now) };
    }
    // Browsing does not enroll an unrelated actor, but existing game bans still
    // apply to these routes. Personal commands enroll only within the action
    // draft, so rejected actions cannot leave partial profiles or rewards.
    if (command === 'rank' || command === 'loja') {
      if (Object.hasOwn(game.players, actor.jid)) requirePlayer(game, actor.jid);
      if (command === 'rank') {
        exactArgs(args, 0, '!rank');
        return { type: 'ranking', players: rankPlayers(game).slice(0, 10) };
      }
      if (args.length > 1) throw new GameError('Use !loja [página].');
      const pageSize = 8;
      const totalPages = Math.max(1, Math.ceil(SHOP_ITEMS.length / pageSize));
      const page = integer(args[0] ?? 1, { min: 1, max: totalPages, label: 'Página' });
      return { type: 'shop', items: SHOP_ITEMS.slice((page - 1) * pageSize, page * pageSize), page, totalPages };
    }
    const player = ensurePlayer(game, actor, now);
    function targetPlayer() {
      if (!request.target?.jid) throw new GameError('Mencione exatamente um jogador usando @ na mensagem.');
      return requirePlayer(game, canonicalPlayerJid(request.target.jid));
    }

    switch (command) {
      case 'perfil': {
        exactArgs(args, 0, '!perfil');
        const rank = rankPlayers(game).findIndex(entry => entry.jid === player.jid) + 1;
        return { type: 'profile', player, rank };
      }
      case 'treino':
        exactArgs(args, 0, '!treino');
        return { type: 'training', player, ...trainPlayer(player, { now, rng: this.rng, bonuses:game.universalModifiers?.[actor.jid] }) };
      case 'formacao':
        exactArgs(args, 2, '!formacao A/D/C quantidade');
        setFormation(player, args[0], args[1], now);
        return { type: 'formation', player };
      case 'ataque': {
        const defender = targetPlayer();
        return completeBattle(game, player, defender, request, now);
      }
      case 'comprar':
        exactArgs(args, 1, '!comprar ID');
        return { type: 'purchase', player, ...buyItem(player, args[0], { now, rng: this.rng }) };
      case 'clan': {
        const subcommand = args[0]?.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const name = argText.replace(/^\S+\s*/, '');
        const nameOf = jid => (Object.hasOwn(game.players, jid) ? game.players[jid].name : null);
        if (subcommand === 'sair') {
          exactArgs(args, 1, '!clan sair');
          const result = leaveClan(game, player, now);
          return { type: 'clan-update', action: 'sair', ...result, newLeaderName: result.newLeader ? nameOf(result.newLeader) : null };
        }
        if (subcommand === 'expulsar' || subcommand === 'lider') {
          if (!request.target?.jid || request.mentionCount > 1) throw new GameError(`Mencione exatamente um membro: !clan ${subcommand} @membro.`);
          // Um membro banido do jogo ainda pode ser removido pelo líder.
          const target = requirePlayer(game, canonicalPlayerJid(request.target.jid), { allowBanned: subcommand === 'expulsar' });
          const result = subcommand === 'expulsar' ? kickMember(game, player, target, now) : transferLeadership(game, player, target, now);
          return { type: 'clan-update', action: subcommand, ...result, targetName: target.name };
        }
        if (['cofre', 'depositar', 'sacar'].includes(subcommand)) {
          return clanVault(game, player, subcommand === 'cofre' ? args[1] : subcommand, subcommand === 'cofre' ? args[2] : args[1], now);
        }
        if (['alianca', 'aliancas', 'pacto'].includes(subcommand)) {
          const step = args[1]?.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') || '';
          const other = args.slice(2).join(' ');
          const result = !step || step === 'ver' ? allianceStatus(game, player, now)
            : step === 'propor' ? proposeAlliance(game, player, other, now)
              : step === 'aceitar' ? acceptAlliance(game, player, other, now)
                : step === 'recusar' ? refuseAlliance(game, player, other, now)
                  : step === 'romper' ? (exactArgs(args, 2, '!clan alianca romper'), breakAlliance(game, player, now))
                    : null;
          if (!result) throw new GameError('Use !clan alianca, !clan alianca propor Nome, !clan alianca aceitar Nome, !clan alianca recusar Nome ou !clan alianca romper.');
          return { type: 'clan-alliance', ...result };
        }
        if (subcommand === 'criar') createClan(game, player, name, now);
        else if (subcommand === 'entrar') joinClan(game, player, name, now);
        else if (subcommand === 'perfil') exactArgs(args, 1, '!clan perfil');
        else throw new GameError('Use !clan criar nome, !clan entrar nome, !clan perfil, !clan sair, !clan expulsar @membro, !clan lider @membro, !clan alianca ou !clan cofre.');
        const clan = clanProfile(game, player);
        return { type: 'clan', clan, rank: clan.ranking };
      }
      case 'oficina': return workshop(player, args, now);
      case 'expedicao': return expedition(game, player, request, now, this.rng);
      case 'guerra': {
        const action = String(args[0] || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (['toca', 'base', 'covil'].includes(action)) return denView(game, player, args.slice(1).join(' '), now);
        if (['tocas', 'bases', 'alvos'].includes(action)) return denList(game, player, now);
        if (['melhorar', 'evoluir'].includes(action)) return upgradeDen(game, player, now);
        if (['escudo', 'selo', 'protecao', 'proteger'].includes(action)) return shieldDen(game, player, args.slice(1), now);
        if (['atacar', 'ataque', 'invadir', 'saquear'].includes(action) && args.length > 1 && !/^\d+$/.test(args[1])) {
          // "!guerra atacar Nome do Clã [estilo]": se o nome é de um clã, é saque da toca; senão, segue para os territórios.
          const rest = args.slice(1), last = rest.at(-1);
          const styled = rest.length > 1 && findStyle(last) ? clanByName(game, rest.slice(0, -1).join(' ')) : null;
          const target = styled || clanByName(game, rest.join(' '));
          if (target) return raidDen(game, player, target, styled ? last : null, { now, rng: this.rng });
          if (action === 'saquear') throw new GameError('Esse clã não existe. Veja as tocas com !guerra tocas.');
        }
        return warCommand(game, player, request, { now, rng: this.rng });
      }
      case 'evento':
        exactArgs(args, 0, '!evento');
        return { type: 'event', player, reward: runEvent(player, { now, rng: this.rng, day:game.universalModifiers?.[actor.jid]?.day }) };
      default:
        throw new GameError('Comando do jogo desconhecido.');
    }
  }

  admin(game, request, now) {
    if (!this.isOwner(request.actor.jid)) throw new GameError('Esse comando é exclusivo dos donos cadastrados.', 'OWNER');
    const args = request.args || [];
    const action = args[0]?.toLowerCase();
    if (action === 'status') {
      exactArgs(args, 1, '!admin status');
      return { type: 'admin-status', stats: { players: Object.keys(game.players).length,
        battles: game.battles.length, clans: Object.keys(game.clans).length } };
    }
    if (action === 'backup') { exactArgs(args, 1, '!admin backup'); return { type: 'backup' }; }
    if (action === 'broadcast') {
      const message = (request.argText || '').replace(/^\S+\s*/, '').trim();
      if (!message || message.length > 2000) throw new GameError('Use !admin broadcast mensagem com até 2.000 caracteres.');
      return { type: 'broadcast', message, recipients: Object.values(game.players).filter(p => !p.banned).map(p => p.jid) };
    }
    const counts = { addmoedas: 3, removemoedas: 3, ban: 2, unban: 2, resetcooldown: 2, sethp: 3, addlobos: 3 };
    if (!Object.hasOwn(counts, action)) throw new GameError('Use !admin status/addmoedas/removemoedas/ban/unban/backup/broadcast/resetcooldown/sethp/addlobos.');
    exactArgs(args, counts[action], `!admin ${action} numero${counts[action] === 3 ? ' quantidade' : ''}`);
    const jid = `${brazilianNumber(args[1])}@s.whatsapp.net`;
    if (action === 'ban' && jid === `${OWNER_NUMBER}@s.whatsapp.net`)
      throw new GameError('O desenvolvedor não pode ser banido do jogo.', 'OWNER_PROTECTED');
    const player = requirePlayer(game, jid, { allowBanned: true });
    switch (action) {
      case 'addmoedas': credit(player, quantity(args[2])); break;
      case 'removemoedas': {
        const value = quantity(args[2]);
        assertBalance(player, value);
        debit(player, value);
        break;
      }
      case 'ban':
      case 'unban':
        player.banned = action === 'ban';
        if (player.banned) {
          for (const [id, invite] of Object.entries(game.rp?.invites || {})) {
            if (invite.from === jid || invite.to === jid) delete game.rp.invites[id];
          }
        }
        break;
      case 'resetcooldown':
        player.lastTraining = null; player.normalTrainingAt = null;
        player.lastBattle = null; player.lastEvent = null;
        if (player.rp) { player.rp.lastWork = null; player.rp.lastJobAction = null; player.rp.jailedUntil = null; }
        break;
      case 'sethp': player.hp = integer(args[2], { max: LIMITS.hp, label: 'HP' }); break;
      case 'addlobos': addWolves(player, quantity(args[2], LIMITS.wolves), this.rng, now); break;
    }
    player.updatedAt = now;
    validatePlayer(player);
    return { type: 'admin-updated', player, action };
  }
}
