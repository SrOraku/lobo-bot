import path from 'node:path';
import { contextOf } from '../messages.js';
import { DEV_SIGNATURE } from './constants.js';
import { generateBattleMessage } from './battle.js';
import { isRPCommand, rpMenu, handleRPResponse } from '../rp/commands.js';
import { formatMenu } from '../menu-style.js';
import { panel, mono, progress, notice } from '../presentation.js';
import { warText, denText } from './war-messages.js';

const COMMANDS = new Set([
  'start', 'perfil', 'treino', 'formacao', 'ataque', 'rank', 'loja', 'comprar',
  'clan', 'evento', 'admin', 'guerra', 'expedicao', 'oficina', 'mercado',
]);
const BOOST_NAMES = { attack: 'Ataque', defense: 'Defesa', counter: 'Contra-ataque' };
const ADMIN_ACTIONS = {
  addmoedas: 'Moedas adicionadas', removemoedas: 'Moedas removidas', ban: 'Banimento aplicado ao jogo',
  unban: 'Banimento do jogo removido', resetcooldown: 'Cooldowns do jogo reiniciados',
  sethp: 'HP atualizado', addlobos: 'Lobisomens adicionados',
};

function line(value, fallback = 'nenhum') {
  return String(value ?? fallback).replace(/[\r\n]+/g, ' ').slice(0, 100);
}

function allianceText(result, p) {
  const clan = line(result.clan.name);
  if (result.action === 'proposta') return frame('ALIANÇA PROPOSTA', [
    `📜 ${clan} propôs aliança a ${line(result.target.name)}.`,
    `👑 O líder de ${line(result.target.name)} responde com ${p}clan alianca aceitar ${line(result.clan.name)} (ou recusar).`,
    `> ⏳ A proposta vale por ${duration(result.expiresIn)}.`,
  ]);
  if (result.action === 'formada') return frame('ALIANÇA FORMADA', [
    `🤝 ${clan} e ${line(result.ally.name)} agora são aliadas.`,
    '⚔️ Na guerra, uma não ataca os territórios da outra, e as duas podem reforçar os territórios uma da outra.',
    '> 🏆 O placar e o prêmio continuam separados: cada alcateia pontua por si.',
  ]);
  if (result.action === 'recusada') return frame('ALIANÇA RECUSADA', [`🚫 ${clan} recusou a proposta de ${line(result.target.name)}.`]);
  if (result.action === 'rompida') return frame('ALIANÇA ROMPIDA', [
    `💔 A aliança entre ${clan} e ${line(result.ally.name)} acabou.`,
    `🕊️ Trégua de ${duration(result.truce)}: vocês ainda não podem se atacar.`,
    `> ⏳ As duas esperam ${duration(result.wait)} para formar uma nova aliança.`,
  ]);
  const lines = [result.ally
    ? `🤝 ${clan} é aliada de ${line(result.ally.name)}.`
    : `🌹 ${clan} não tem aliança agora.`];
  if (result.invites.length) lines.push('📨 Propostas recebidas:', ...result.invites.map(invite => `• ${line(invite.name)} — expira em ${duration(invite.expiresIn)}`));
  if (result.sent) lines.push(`📤 Proposta enviada a ${line(result.sent.name)} — expira em ${duration(result.sent.expiresIn)}`);
  if (result.truce) lines.push(`🕊️ Trégua com ${line(result.truce.name)} por mais ${duration(result.truce.remaining)}.`);
  if (result.waitFor) lines.push(`⏳ Nova aliança liberada em ${duration(result.waitFor)}.`);
  lines.push(result.leader
    ? `> 👑 ${p}clan alianca propor Nome • aceitar Nome • recusar Nome • romper`
    : '> 👑 Só o líder do clã propõe, aceita ou rompe alianças.');
  return frame('ALIANÇA DA ALCATEIA', lines);
}

function frame(title, lines) { return panel(title, title === 'BEM-VINDO À ALCATEIA' ? [...lines, DEV_SIGNATURE] : lines); }

function duration(milliseconds) {
  const seconds = Math.max(1, Math.ceil(milliseconds / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.ceil(seconds / 60)}min`;
  return `${Math.floor(seconds / 3600)}h ${Math.ceil((seconds % 3600) / 60)}min`;
}

function date(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'nunca';
  return `${new Date(value).toLocaleString('pt-BR', { timeZone: 'UTC', dateStyle: 'short', timeStyle: 'short' })} UTC`;
}

function boostLabel(boost, at) {
  return `${BOOST_NAMES[boost.type] || line(boost.type)} +${Math.round(boost.value * 100)}% (${duration(boost.expiresAt - at)})`;
}

function profileText(player, rank, at) {
  const boosts = (player.boosts || []).filter(boost => boost.activatedAt <= at && boost.expiresAt > at)
    .map(boost => boostLabel(boost, at));
  return frame('PERFIL DA ALCATEIA', [
    `🐺 Nome: ${line(player.name, 'Lobo')}`,
    `📱 Número: +${line(player.number)}`,
    `💎 HP: ${player.hp}/100 ${progress(player.hp)}`,
    `🐺 Lobisomens: ${player.wolves}/100 ${progress(player.wolves)}`,
    `🗡️ Ataque: ${player.attack}/40 • 🛡️ Defesa: ${player.defense}/40`,
    `⚡ Contra-ataque: ${player.counter}/20`,
    `💰 WoK coin: ${player.coins} • 🏆 Ranking: ${rank || 'fora do ranking'}`,
    `⚔️ Vitórias: ${player.wins} • Derrotas: ${player.losses} • Empates: ${player.draws}`,
    `🌹 Clã: ${line(player.clan || 'nenhum')}`,
    `⭐ Boosts ativos: ${boosts.length ? boosts.join(' | ') : 'nenhum'}`,
    `🐺 Treinos extras: ${player.extraTraining || 0}`,
    `⏳ Último treino: ${date(player.lastTraining)}`,
    `⚔️ Última batalha: ${date(player.lastBattle)}`,
  ]);
}

export function gameMenu(config) {
  const p = config.prefix;
  const game = formatMenu({ title: 'MENU DA ALCATEIA', botName: config.botName, botDescription: config.botDescription,
    ownerNumber: config.ownerNumber, prefix: p, subtitle: [
    '🌹100 LOBISOMENS ESTRATÉGIA🌹', '⚔️ Treine • lute • conquiste 🐺',
  ], signature: '', sections: [
    { title: '🐺 JORNADA DO LOBO', lines: [
      `🌙 ${p}start — cadastro opcional; entrada automática ao jogar`, `👤 ${p}perfil — ficha e progresso`, `💪 ${p}treino — fortalecer a matilha`,
      `🧠 ${p}formacao A/D/C qtd — estratégia`, `⚔️ ${p}ataque @user — batalha PVP`, `🏆 ${p}rank — top 10 jogadores`,
    ] },
    { title: '💰 TESOURO WOK COIN', lines: [
      `🛍️ ${p}loja [página] — curas, itens e boosts`, `💳 ${p}comprar ID — adquirir item`, `🌕 ${p}evento — recompensa lunar`,
      `🏕️ ${p}expedicao — faróis cooperativos`, `🧰 ${p}oficina — suprimentos e itens de batalha`,
      `🏪 ${p}mercado — comércio entre jogadores`,
      '💎 Uma carteira para lobisomens e RP.',
    ] },
    { title: '🏰 CLÃS E LIDERANÇA', lines: [
      `🌹 ${p}clan criar/entrar/perfil/sair`, `👑 ${p}clan expulsar/lider @membro — só o líder`, `🤝 ${p}clan alianca — pacto entre alcateias na guerra`,
      `⚔️ ${p}guerra — territórios, placar semanal e prêmio em WoK coin`,
      `🏰 ${p}guerra tocas • ${p}guerra atacar NomeDoClã — saque da toca de outro clã`, `🌙 ${p}guerra escudo — Selo da Lua • 🏦 ${p}clan cofre`,
      `👑 ${p}admin status — painel do jogo`,
      '🐾 Estratégia, honra e força da alcateia.',
    ] },
  ] });
  return `${game}\n${rpMenu(config)}`;
}

function shopText(result, config) {
  const { items } = result;
  const page = result.page || 1, totalPages = result.totalPages || 1;
  const shopDuration = milliseconds => milliseconds % 3_600_000 === 0
    ? `${milliseconds / 3_600_000} ${milliseconds === 3_600_000 ? 'hora' : 'horas'}`
    : `${Math.ceil(milliseconds / 60_000)} min`;
  return formatMenu({ title: 'LOJA DA ALCATEIA', botName: config.botName, botDescription: config.botDescription,
    ownerNumber: config.ownerNumber, prefix: config.prefix,
    subtitle: '💰 Tesouros e vantagens de batalha', signature: '',
    sections: [{ title: '🛍️ ARSENAL LUNAR', lines: items.map(item => {
    const effect = item.type === 'relic' ? 'Relíquia permanente de expedição' : item.type === 'training' ? `${item.value || 1} crédito(s) de treino extra` :
      item.type === 'healing' ? `Recupera até ${item.value} HP da Alcateia, máximo 100` :
        item.type === 'ritual' ? `Ataque +20%, defesa +20% e contra-ataque +30% por ${shopDuration(item.duration)}` :
          `${BOOST_NAMES[item.type] || line(item.type)} +${Math.round(item.value * 100)}% por ${shopDuration(item.duration || 3_600_000)}`;
    return `💎 ${mono(item.id)}. *${line(item.name)}*\n💰 ${item.price} WoK coin\n⭐ ${effect}${item.description ? '\n🌙 _' + line(item.description) + '_' : ''}`;
  }) }, { title: '💳 ORDEM DE COMPRA', lines: [
    `📖 Página ${page}/${totalPages}`,
    ...(page < totalPages ? [`🐺 Próxima: ${config.prefix}loja ${page + 1}`] : []),
    `💰 Compre com ${config.prefix}comprar ID.`,
    `🏙️ Vida na cidade: ${config.prefix}rploja.`,
  ] }] });
}

function purchaseText(result, prefix, at) {
  const boosts = result.boosts?.length ? result.boosts : result.boost ? [result.boost] : [];
  return frame('COMPRA CONCLUÍDA', [
    `⭐ ${line(result.item.name)} adquirido.`,
    result.message ? `🌙 _${line(result.message)}_` : undefined,
    `💰 Custo: ${result.item.price} WoK coin • Saldo: ${result.player.coins} WoK coin`,
    result.healthRecovered > 0 ? `💚 +${result.healthRecovered} HP da Alcateia • HP atual: ${result.player.hp}/100 ${progress(result.player.hp)}` : undefined,
    result.item.type === 'training' ? `🐺 ${result.item.value || 1} crédito(s) adicionado(s). Use *${prefix}treino* durante o cooldown. Treinos extras: ${result.extraTraining ?? result.player.extraTraining ?? 0}.` : undefined,
    ...boosts.map(boost => `⏳ ${boostLabel(boost, at)}`),
  ].filter(Boolean));
}

function rankingText(players) {
  return frame('RANKING DA ALCATEIA', players.length ? players.slice(0, 10).map((player, index) =>
    `${index + 1}. 🐺 ${line(player.name, 'Lobo')} • 🏆 ${player.wins} • 💰 ${player.coins} • 🐺 ${player.wolves} • D ${player.losses}`) :
    ['🐺 Ainda não há jogadores no ranking.']);
}

function eventText(reward) {
  const text = reward.type === 'coins' ? `💰 Recompensa: +${reward.amount} WoK coin` :
    reward.type === 'wolves' ? `🐺 Recompensa: +${reward.added ?? reward.amount} lobisomens` :
      reward.type === 'hp' ? `💎 Recompensa: +${reward.amount} HP` :
        reward.type === 'boost' ? `⭐ Recompensa: ${BOOST_NAMES[reward.boost?.type] || 'boost'} +${Math.round((reward.boost?.value || 0) * 100)}% por 1 hora` :
          '🌕 Hoje a lua não deixou uma recompensa.';
  const scenes = {
    coins: '🌕 Você encontrou um cofre antigo nas ruínas da floresta.',
    wolves: '🐾 Uma patrulha retornou com novos aliados para a matilha.',
    hp: '💎 Uma fonte lunar restaurou parte das suas forças.',
    boost: '⭐ O guardião da lua concedeu uma bênção temporária.',
    none: '🌫️ A névoa cobriu a trilha. Você voltou ao refúgio em segurança.',
  };
  return frame('EVENTO LUNAR', ['_' + (scenes[reward.type] || scenes.none) + '_', text, '🐺 A alcateia segue em frente.', '> ⏳ _Volte amanhã._']);
}

export function isGameCommand(command, args = []) {
  const name = String(command || '').toLowerCase();
  return COMMANDS.has(name) || isRPCommand(name, args);
}

async function combatTarget(ctx) {
  const mentions = contextOf(ctx.msg).mentionedJid;
  if (!Array.isArray(mentions) || mentions.length !== 1 || typeof mentions[0] !== 'string') return null;
  const member = typeof ctx.resolveMember === 'function' ? await ctx.resolveMember(mentions[0]) :
    await ctx.resolveTarget({ allowOutsideGroup: true });
  if (!member) return null;
  return { jid: member.phoneNumber || member.jid, name: member.name };
}

export function createGameCommandHandler({ service, backupManager, logger = console,
  now = () => Date.now(), sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)) }) {
  let broadcastTail = Promise.resolve();
  let pendingBroadcasts = 0;

  function reserveBroadcast(send) {
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const position = ++pendingBroadcasts;
    const job = broadcastTail.catch(() => {}).then(async () => {
      if (await gate) await send();
    }).finally(() => { pendingBroadcasts--; });
    // Keep later notices available even if one notice or its final reply fails.
    broadcastTail = job.catch(() => {});
    return { position, run: () => { release(true); return job; }, cancel: () => release(false) };
  }

  return async function handleGameCommand(ctx) {
    const command = String(ctx.command || '').toLowerCase();
    const args = ctx.args || (ctx.argText?.trim() ? ctx.argText.trim().split(/\s+/) : []);
    if (!isGameCommand(command, args)) return false;
    const started = now();
    try {
      const target = ['ataque', 'acao', 'familia', 'transferir', 'usar', 'clan'].includes(command) ? await combatTarget(ctx) : null;
      const actorJid = ctx.senderPhone || ctx.sender;
      const actor = { jid: actorJid, name: ctx.displayName,
        number: ctx.senderPhone?.endsWith('@s.whatsapp.net') ? ctx.senderPhone.split('@')[0] : null };
      const result = await service.execute({ command, args, argText: ctx.argText || '',
        actor, target, mentionCount: contextOf(ctx.msg).mentionedJid?.length || 0,
        chatId: ctx.chatId, isGroup: ctx.isGroup, isAdmin: ctx.isAdmin === true || ctx.isOwner === true, eventId: ctx.msg?.key?.id, now: started });
      const at = now();
      const prefix = ctx.config.prefix;
      // Materiais da Floresta Viva que entraram na mochila RP nesta ação: uma linha ao fim da primeira resposta.
      if (Array.isArray(result.arrived) && result.arrived.length) {
        const note = '🌲 _Chegaram da Floresta Viva para a sua mochila RP:_ ' + result.arrived.map(item => `${item.name} ×${item.qty}`).join(' • ');
        const reply = ctx.reply.bind(ctx);
        let pending = true;
        ctx = { ...ctx, reply: (text, ...rest) => { const out = pending && typeof text === 'string' ? text + '\n\n' + note : text; pending = false; return reply(out, ...rest); } };
      }

      switch (result.type) {
        case 'field-report':
          await ctx.reply(frame(result.title, result.lines));
          break;
        case 'registered':
          await ctx.reply(frame('BEM-VINDO À ALCATEIA', [
            '🐺 Registro concluído, lobo.', '💎 HP: 100', '🐺 Lobisomens: 20/100',
            '💰 WoK coin: 100', '⚔️ Prepare sua estratégia.',
          ]));
          break;
        case 'profile':
          await ctx.reply(profileText(result.player, result.rank, at));
          break;
        case 'training':
          await ctx.reply(frame('TREINO DA ALCATEIA', [
            `🐺 _A matilha retorna mais forte._`,
            `🐺 +${result.added} lobisomens • Total: ${result.player.wolves}/100`,
            `${progress(result.player.wolves)} ${mono(result.player.wolves + '/100')}`,
            `💰 Saldo: ${result.player.coins} WoK coin`,
            `🗡️ ${result.player.attack}/40 • 🛡️ ${result.player.defense}/40 • ⚡ ${result.player.counter}/20`,
            result.usedExtra ? '⭐ Treino extra utilizado.' : '⏳ Próximo treino normal em 1 hora.',
          ]));
          break;
        case 'formation': {
          const p = result.player;
          await ctx.reply(frame('FORMAÇÃO ALTERADA', [
            `🗡️ Ataque: ${p.attack}/40`, `🛡️ Defesa: ${p.defense}/40`, `⚡ Contra: ${p.counter}/20`,
            `🐺 Total usado: ${p.attack + p.defense + p.counter}/${p.wolves}`, '⚔️ Estratégia atualizada.',
          ]));
          break;
        }
        case 'battle':
          await ctx.reply(generateBattleMessage(result.battle));
          break;
        case 'ranking':
          await ctx.reply(rankingText(result.players));
          break;
        case 'shop':
          await ctx.reply(shopText(result, ctx.config));
          break;
        case 'purchase':
          await ctx.reply(purchaseText(result, prefix, at));
          break;
        case 'clan':
          await ctx.reply(frame('CLÃ DA ALCATEIA', [
            `🌹 Nome: ${line(result.clan.name)}`, `👑 Líder: +${result.clan.leader.split('@')[0]}`,
            `🐺 Membros: ${result.clan.members.length}`, `🏆 Vitórias: ${result.clan.wins} • Derrotas: ${result.clan.losses}`,
            `💰 Pontuação WoK coin: ${result.clan.coins} • ⭐ Ranking: ${result.rank ?? result.clan.ranking ?? '—'}`,
            `⚔️ Guerra: ${result.clan.warTitles || 0} título(s) • ${result.clan.warPodiums || 0} pódio(s) • ${result.clan.warConquests || 0} território(s) conquistado(s)`,
            `🤝 Aliança: ${result.clan.allyName ? line(result.clan.allyName) : `nenhuma (${prefix}clan alianca)`}`,
          ]));
          break;
        case 'clan-alliance':
          await ctx.reply(allianceText(result, prefix));
          break;
        case 'event':
          await ctx.reply(eventText(result.reward));
          break;
        case 'clan-update': {
          const clan = line(result.clan.name);
          const lines = result.action === 'sair'
            ? [result.dissolved ? `🌹 Você saiu e o clã ${clan} foi desfeito: não restou nenhum membro.` : `🌹 Você saiu do clã ${clan}.`,
              result.newLeader ? `👑 Novo líder: ${line(result.newLeaderName, 'membro mais antigo')}` : undefined,
              result.refund ? `🏦 O cofre do clã (${result.refund} WoK coin) voltou para você.` : undefined,
              '> ⏳ Você poderá criar ou entrar em outro clã em 24 h.']
            : result.action === 'expulsar'
              ? [`🚪 ${line(result.targetName, 'O membro')} foi removido do clã ${clan}.`, '> 🐺 Quem é removido pode entrar em outro clã na hora.']
              : [`👑 ${line(result.targetName, 'O membro')} agora lidera o clã ${clan}.`];
          await ctx.reply(frame('CLÃ DA ALCATEIA', lines.filter(Boolean)));
          break;
        }
        case 'den':
          await ctx.reply(denText(result, prefix));
          break;
        case 'war':
          await ctx.reply(warText(result, prefix));
          break;
        case 'admin-status': {
          const uptime = Math.max(0, at - ctx.startedAt);
          await ctx.reply(frame('STATUS DA ALCATEIA', [
            '🐺 Bot online', `⏳ Tempo ligado: ${Math.floor(uptime / 3_600_000)}h ${Math.floor((uptime % 3_600_000) / 60_000)}min`,
            `🐺 Jogadores: ${result.stats.players} • ⚔️ Batalhas: ${result.stats.battles} • 🌹 Clãs: ${result.stats.clans}`,
            `💎 Memória utilizada: ${(process.memoryUsage().rss / 1_048_576).toFixed(1)} MB`,
            `⚡ Ping interno: ${Math.max(0, at - started)} ms`,
          ]));
          break;
        }
        case 'admin-updated':
          await ctx.reply(frame('ADMINISTRAÇÃO DO JOGO', [
            `👑 ${ADMIN_ACTIONS[result.action] || 'Jogador atualizado'}.`,
            `🐺 ${line(result.player.name, 'Lobo')} • +${result.player.number}`,
            `💎 HP: ${result.player.hp}/100 • 🐺 Lobisomens: ${result.player.wolves}/100 • 💰 WoK coin: ${result.player.coins}`,
          ]));
          break;
        case 'backup':
          try {
            const file = await backupManager.create();
            await ctx.reply(frame('BACKUP DA ALCATEIA', [`💎 Backup salvo: ${mono(path.basename(file))}`]));
          } catch (error) {
            logger.warn({ error: error.message }, 'Falha ao criar backup manual do jogo.');
            await ctx.reply(frame('BACKUP DA ALCATEIA', ['🐺 Não consegui criar o backup. O bot continua online; tente novamente.']));
          }
          break;
        case 'broadcast': {
          const recipients = [...new Set(result.recipients)].filter(jid => /^55\d{10,11}@s\.whatsapp\.net$/.test(jid));
          const job = reserveBroadcast(async () => {
            let sent = 0;
            let failed = 0;
            for (let index = 0; index < recipients.length; index++) {
              if (index) await sleep(1000);
              try {
                await ctx.sock.sendMessage(recipients[index], { text: frame('AVISO DA ALCATEIA', [result.message]) });
                sent++;
              } catch (error) {
                failed++;
                logger.warn({ error: error.message }, 'Falha no envio de um aviso do jogo.');
              }
            }
            await ctx.reply(frame('AVISO CONCLUÍDO', [`💰 Enviados: ${sent} • Falhas: ${failed}`]));
          });
          try {
            if (typeof ctx.runInBackground === 'function') {
              await ctx.reply(frame('AVISO DA ALCATEIA', [`🐺 Mensagem recebida. Posição na fila: ${job.position}.`]));
              ctx.runInBackground(job.run);
            } else {
              await job.run();
            }
          } catch (error) {
            job.cancel();
            throw error;
          }
          break;
        }
        case 'rate-limit':
          await ctx.reply(notice('wait', `🛡️ ANTI-SPAM • Calma, lobo. Aguarde antes de usar outro comando. Tempo restante: ${duration(result.retryAfter || 1000)}${result.reason === 'hour' ? ' • Limite de 50 comandos por hora.' : ''}`));
          break;
        case 'error':
          await ctx.reply(notice('error', `${result.message}`, '_Confira os argumentos e tente novamente._'));
          break;
        default:
          if (await handleRPResponse(ctx, result, at)) break;
          throw new Error('Resposta desconhecida do serviço do jogo.');
      }
    } catch (error) {
      if (error?.name === 'GameError') {
        await ctx.reply(notice('error', `${error.message}`, '_Confira os argumentos e tente novamente._'));
      } else {
        logger.warn({ error: error?.message, command }, 'Falha ao executar comando do jogo.');
        await ctx.reply(notice('error', 'Não consegui concluir essa ação. Tente novamente em instantes.'));
      }
    }
    return true;
  };
}
