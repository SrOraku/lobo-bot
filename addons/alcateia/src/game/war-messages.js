// Textos da Guerra de Alcateias: respostas do !guerra e avisos no grupo.
import { panel, progress, mono } from '../presentation.js';
import { TERRITORIES, WAR, AI_NAME, AI_LEADER, AI_LEADER_TITLE, formatWait as rawWait } from './war.js';

// Durações sempre em monoespaçado, inteiras ("5d 13h"), como os outros números do jogo.
const formatWait = ms => mono(rawWait(ms));

function clean(value, fallback = 'Lobo') {
  return String(value ?? fallback).replace(/[\r\n*_`~]+/g, ' ').trim().slice(0, 40) || fallback;
}

const territoryOf = id => TERRITORIES.find(territory => territory.id === id);
const numberOf = territory => TERRITORIES.findIndex(item => item.id === territory.id) + 1;
const medal = position => ['🥇', '🥈', '🥉'][position - 1] || `${position}º`;
const prizeLine = () => `💰 Prêmio por membro que participou: 1º ${WAR.prizes[0]} • 2º ${WAR.prizes[1]} • 3º ${WAR.prizes[2]} WoK coin`;

function rankingLines(ranking) {
  return ranking.map(entry => `${medal(entry.position)} ${entry.ai ? '🌑' : '🐺'} ${clean(entry.name)} — ${entry.points} pts • ${entry.territories} 🏴`);
}

const FOREST_EFFECT = Object.freeze({
  enfraquecida: 'o Clã Sanguis Noctis ataca 15% mais fraco',
  normal: 'o Clã Sanguis Noctis ataca com a força normal',
  fortalecida: 'o Clã Sanguis Noctis ataca 10% mais forte',
  furiosa: 'o Clã Sanguis Noctis ataca 25% mais forte',
});
function forestLine(forest, prefix) {
  return `🌲 Floresta Viva ${forest.health}/100: ${FOREST_EFFECT[forest.level]}${forest.level === 'enfraquecida' ? '.' : ` (cuide dela: ${prefix}floresta).`}`;
}

function mapText(result, prefix) {
  return panel('GUERRA DE ALCATEIAS', [
    '🗺️ _Territórios em disputa nesta semana._',
    ...result.territories.flatMap(territory => [
      `${territory.number}. ${territory.emoji} ${territory.name}`,
      `   ${territory.ai ? '🌑 ' + AI_NAME : territory.owner ? (territory.mine ? '🐺 ' : territory.allied ? '🤝 ' : '⚔️ ') + clean(territory.owner) : '🏳️ livre'} • 🛡️ ${territory.defense}/100`,
    ]),
    '🏆 _Placar da semana_',
    ...rankingLines(result.ranking),
    `⏳ Fecha em ${formatWait(result.endsIn)} (segunda-feira, 00h).`,
    ...(result.forest ? [forestLine(result.forest, prefix)] : []),
    result.clan
      ? `🐺 Sua alcateia: ${clean(result.clan)}${result.ally ? ' • 🤝 aliada de ' + clean(result.ally) : ''} • ${result.ready ? 'próxima ação em ' + formatWait(result.ready) : 'pronta para agir'}`
      : `🐺 Você ainda não tem alcateia. Use ${prefix}clan criar Nome ou ${prefix}clan entrar Nome.`,
    `> ⚔️ ${prefix}guerra atacar N • 🛡️ ${prefix}guerra defender N • 🏆 ${prefix}guerra placar • 📜 ${prefix}guerra regras`,
  ]);
}

function attackText(result, prefix) {
  const { territory } = result;
  return panel(result.captured ? 'TERRITÓRIO CONQUISTADO' : 'ATAQUE DE GUERRA', [
    `⚔️ ${clean(result.player)} atacou ${territory.emoji} ${territory.name} (${result.previousOwner ? clean(result.previousOwner) : 'livre'}).`,
    `💥 Dano: ${result.damage} • Defesa: ${result.before} → ${result.after}`,
    result.captured
      ? `🏴 ${territory.name} agora é da alcateia ${clean(result.clan)}! Defesa inicial: ${result.defense}/100`
      : `🛡️ ${progress(result.after)} ${result.after}/100`,
    `🏆 +${result.points} pontos para ${clean(result.clan)} • Total: ${result.total}`,
    `> ⏳ Próxima ação de guerra em ${formatWait(WAR.actionCooldown)}. ${result.captured ? 'Reforce com ' + prefix + 'guerra defender ' + numberOf(territory) + '.' : ''}`.trim(),
  ]);
}

function defendText(result) {
  const { territory } = result;
  return panel('DEFESA REFORÇADA', [
    `🛡️ ${clean(result.player)} reforçou ${territory.emoji} ${territory.name}${result.ally ? ` da alcateia aliada ${clean(result.ally)} 🤝` : ''}.`,
    `🧱 Defesa: ${result.before} → ${result.after} (+${result.amount})`,
    `${progress(result.after)} ${result.after}/100`,
    `🏆 +${result.points} pontos para ${clean(result.clan)} • Total: ${result.total}`,
    `> ⏳ Próxima ação de guerra em ${formatWait(WAR.actionCooldown)}.`,
  ]);
}

function podiumLines(summary) {
  return summary.podium.map(entry =>
    `${medal(entry.position)} ${clean(entry.name)} — ${entry.points} pts • ${entry.prize} WoK coin para ${entry.awarded} membro${entry.awarded === 1 ? '' : 's'}`);
}

function rankingText(result, prefix) {
  return panel('PLACAR DA GUERRA', [
    ...rankingLines(result.ranking),
    `⏳ Fecha em ${formatWait(result.endsIn)} (segunda-feira, 00h).`,
    prizeLine(),
    ...(result.last ? ['📜 _Semana passada_', ...podiumLines(result.last), `🌑 ${AI_NAME}: ${result.last.ai.position}º lugar`] : []),
    `> 🗺️ Mapa: ${prefix}guerra`,
  ]);
}

function rulesText(prefix) {
  return panel('REGRAS DA GUERRA', [
    `🐺 As alcateias (clãs) deste grupo disputam ${TERRITORIES.length} territórios durante a semana.`,
    `🌑 O ${AI_NAME}, liderado por ${AI_LEADER}, o ${AI_LEADER_TITLE}, é controlado pelo bot e ataca todos os dias às ${WAR.aiHours.join('h, ')}h.`,
    `⚔️ ${prefix}guerra atacar N — tira defesa de um território; ao zerar, ele passa a ser da sua alcateia.`,
    `🛡️ ${prefix}guerra defender N — reforça um território da sua alcateia (ou da aliada).`,
    `🤝 Alcateias aliadas (${prefix}clan alianca) não atacam os territórios uma da outra. Ao romper, há 2 h de trégua entre elas.`,
    `🌲 O ${AI_NAME} se alimenta da floresta doente: com a Floresta Viva (${prefix}floresta) em 85 ou mais ele ataca 15% mais fraco; abaixo de 70, 10% mais forte; abaixo de 50, 25% mais forte.`,
    `⏳ Cada jogador faz uma ação de guerra a cada ${formatWait(WAR.actionCooldown)}.`,
    `🏆 Pontos: dano causado • +${WAR.capturePoints} por conquista • metade do reforço • +${WAR.holdPoints} por território mantido no fechamento.`,
    '📅 Toda segunda-feira, 00h, o placar fecha, o mapa recomeça e o prêmio é pago.',
    prizeLine(),
    `👥 Recebe o prêmio quem fez pelo menos uma ação na semana (até ${WAR.prizeMembers} membros por alcateia).`,
    '💪 Sua força vem da formação: ataque e contra-ataque para atacar, defesa para reforçar. Boosts da loja contam.',
    `> 🔔 Administradores: ${prefix}guerra avisos on/off`,
  ]);
}

export function warText(result, prefix = '!') {
  switch (result.view) {
    case 'map': return mapText(result, prefix);
    case 'attack': return attackText(result, prefix);
    case 'defend': return defendText(result);
    case 'ranking': return rankingText(result, prefix);
    case 'rules': return rulesText(prefix);
    case 'announce':
      return panel('AVISOS DA GUERRA', [result.announce
        ? `🔔 Avisos ligados: o grupo será avisado quando o ${AI_NAME} atacar e quando a semana fechar.`
        : '🔕 Avisos desligados neste grupo. A guerra continua normalmente.']);
    default: throw new Error('Resposta desconhecida da guerra.');
  }
}

/** Uma única mensagem para o grupo com tudo o que aconteceu desde o último aviso. */
export function warAnnouncement(events, prefix = '!') {
  const lines = [];
  let attacked = false, closed = false;
  for (const event of events) {
    if (event.type === 'ai-attack') {
      const territory = territoryOf(event.territory);
      if (!territory || !event.owner) continue;
      attacked = true;
      lines.push(event.captured
        ? `🌑 O ${AI_NAME} tomou ${territory.emoji} ${territory.name} da alcateia ${clean(event.owner)}!`
        : `🌑 O ${AI_NAME} atacou ${territory.emoji} ${territory.name} (${clean(event.owner)}): defesa ${event.before} → ${event.after}.`);
    } else if (event.type === 'week-result') {
      closed = true;
      lines.push('🏆 _A semana de guerra terminou!_', ...podiumLines(event.summary),
        `🌑 ${AI_NAME}: ${event.summary.ai.position}º lugar`, '🗺️ O mapa recomeçou. Boa caçada!');
    }
  }
  if (!lines.length) return null;
  const tip = attacked
    ? `🛡️ Reforcem com ${prefix}guerra defender N ou revidem com ${prefix}guerra atacar N.`
    : `🗺️ Veja o novo mapa com ${prefix}guerra.`;
  return panel(closed && !attacked ? 'RESULTADO DA GUERRA' : 'AVISO DE GUERRA', [...lines, `> ${tip}`]);
}

// ── Tocas das Alcateias (saque entre clãs, Selo da Lua e cofre) ──
const DEN_TIERS = { lendario: 'Os lobos voltaram carregados: a toca inimiga nem viu de onde veio.', vitoria: 'A muralha cedeu e o saque foi bom.',
  apertada: 'Vitória suada: entraram, pegaram o que deu e saíram correndo.', repelido: 'Os guardiões da toca seguraram o ataque. Quase.', derrota: 'Os lobos adultos protegeram os filhotes e expulsaram os invasores.' };
const TIER_NAMES = { lendario: 'saque lendário', vitoria: 'vitória', apertada: 'vitória apertada', repelido: 'repelido', derrota: 'derrota' };
const wolvesLine = g => `🐾 Guardiões: ${g.adults} adulto(s) • ${g.elders} ancião(s) • 🍼 ${g.pups} filhote(s)${g.marks ? ` • ✨ ${g.marks} marca(s) rara(s)` : ''}`;
const coins = value => `${mono(Number(value || 0).toLocaleString('pt-BR'))} WoK coin`;

export function denText(result, prefix = '!') {
  const p = prefix;
  switch (result.view) {
    case 'select': return panel(`SELEÇÃO DE ATAQUE • ${clean(result.target)}`, [
      result.shield ? `🌙 Protegida pelo Selo da Lua por mais ${formatWait(result.shield)}.` : result.recover ? `🩹 Em recuperação por mais ${formatWait(result.recover)}.` : `🏰 Defesa estimada da toca: ${mono(result.defense)} • sua força (Uivo): ${mono(result.attack)}`,
      ...result.styles.map((style, index) => `${index + 1}. ${style.emoji} *${style.name}* — _${style.hint}_\n   ${p}guerra atacar ${clean(result.target)} ${style.id}`),
      `🌕 Lua agora: ${Math.round((1 - Math.abs(result.moon - 0.5) * 2) * 100)}% cheia • ${result.night ? 'noite 🌙' : 'dia ☀️'}`,
      `> 💰 Cada ataque custa 1 WoK coin e pode render até 3.000 WoK coin, suprimentos e pontos.`,
    ]);
    case 'raid': return panel(result.label.replace(/^\S+\s/, ''), [
      `${result.style.emoji} ${clean(result.player)} (${clean(result.clan)}) lançou *${result.style.name}* contra a toca de ${clean(result.target)}.`,
      `_${DEN_TIERS[result.tier]}_`,
      `⚔️ Força ${mono(result.attack)} × 🛡️ Defesa ${mono(result.defense)} → ${result.label}`,
      ...(result.loot ? [`💰 Saque: ${coins(result.loot)}${result.stolen ? ` (${mono(result.stolen)} roubados do cofre deles)` : ''}`,
        `   👤 Você ${coins(result.split.player)} • 🏦 Cofre do clã ${coins(result.split.vault)}${result.split.family ? ` • 👨‍👩‍👧 Família ${clean(result.split.familyName)} ${coins(result.split.family)}` : ''}`] : ['💰 Sem saque desta vez.']),
      ...(result.capped ? ['⚠️ Seu clã chegou ao limite diário de espólio de guerra; só o roubo do cofre contou.'] : []),
      ...(result.supplies ? [`🦴 +${result.supplies} suprimento(s) para a sua toca`] : []),
      ...(result.wallDamage ? [`🧱 Muralha deles: −${result.wallDamage} → ${progress(result.wall, result.maxWall)} ${result.wall}/${result.maxWall}`] : []),
      `🏆 +${result.points} pontos de saque para ${clean(result.clan)} (semana: ${result.total})${result.defended ? ` • 🛡️ +${result.defended} para ${clean(result.target)} pela defesa` : ''}`,
      wolvesLine(result.guardians),
      `> 🪙 −1 WoK coin • saldo ${mono(result.balance)} • ataques de toca restantes hoje: ${result.left}`,
    ]);
    case 'den': return panel(`TOCA • ${clean(result.name)}`, [
      `🏰 Nível ${mono(result.level)} • 👥 ${result.members} membro(s)${result.ally ? ` • 🤝 aliada de ${clean(result.ally)}` : ''}`,
      `🧱 Muralha ${progress(result.wall, result.maxWall)} ${result.wall}/${result.maxWall} • 🛡️ Defesa ${mono(result.defense)}`,
      wolvesLine(result.guardians),
      result.shield ? `🌙 Selo da Lua: protegida por mais ${formatWait(result.shield)}` : result.recover ? `🩹 Em recuperação por mais ${formatWait(result.recover)}` : '⚔️ Aberta a ataques',
      ...(result.mine ? [`🏦 Cofre do clã: ${coins(result.vault)} • 🦴 Suprimentos: ${mono(result.supplies)}`,
        result.upgrade ? `⬆️ Nível ${result.level + 1}: ${result.upgrade.supplies} suprimentos + ${coins(result.upgrade.coins)} do cofre (${p}guerra melhorar, líder)` : '⬆️ Nível máximo alcançado'] : []),
      `📊 Saques: ${result.raids.won} vitória(s) • ${result.raids.lost} sofrido(s) • ${result.raids.defended} defesa(s)`,
      ...(result.log.length ? ['📜 _Últimos ataques_', ...result.log.map(entry => entry.against ? `   ⚔️ contra ${clean(entry.against)}: ${TIER_NAMES[entry.tier] || entry.tier}${entry.loot ? ` (+${entry.loot})` : ''}` : `   🛡️ de ${clean(entry.by)}: ${TIER_NAMES[entry.tier] || entry.tier}${entry.stolen ? ` (−${entry.stolen})` : ''}`)] : []),
      `> ${result.mine ? `${p}guerra escudo • ${p}clan cofre • ${p}guerra tocas` : `${p}guerra atacar ${clean(result.name)}`}`,
    ]);
    case 'list': return panel('TOCAS DAS ALCATEIAS', [
      ...(result.list.length ? result.list.map(den => `${den.mine ? '🐺' : den.ally ? '🤝' : den.shield ? '🌙' : den.recover ? '🩹' : '⚔️'} ${clean(den.name)} — nv ${den.level} • 🛡️ ${den.defense} • 👥 ${den.members}${den.shield ? ` • selo ${formatWait(den.shield)}` : den.recover ? ` • recupera ${formatWait(den.recover)}` : ''}`) : ['_Nenhum clã ainda._']),
      '🏆 _Pontos de saque da semana_',
      ...(result.ranking.length ? result.ranking.map((entry, index) => `${medal(index + 1)} ${clean(entry.name)} — ${entry.points} pts`) : ['_Ninguém pontuou ainda._']),
      ...(result.last?.top ? [`📅 Semana passada: ${clean(result.last.top.name)} (${result.last.top.points} pts)`] : []),
      `> ⚔️ ${p}guerra atacar NomeDoClã • 🏰 ${p}guerra toca NomeDoClã • 🌙 ${p}guerra escudo`,
    ]);
    case 'upgrade': return panel('TOCA MELHORADA', [`🏰 ${clean(result.name)} chegou ao nível ${mono(result.level)}!`, `🧱 Muralha ${result.wall}/${result.maxWall}`,
      `🦴 −${result.cost.supplies} suprimentos (restam ${result.supplies}) • 🏦 −${coins(result.cost.coins)} (cofre: ${coins(result.vault)})`]);
    case 'shields': return panel('SELO DA LUA', [
      result.shield ? `🌙 ${clean(result.name)} está protegida por mais ${formatWait(result.shield)}.` : `⚔️ ${clean(result.name)} está sem proteção.`,
      ...result.table.map(item => `🌙 ${item.label.padEnd(8)} — ${coins(item.price)} (${p}guerra escudo ${item.id})`),
      `🏦 Cofre do clã: ${coins(result.vault)}${result.leader ? ` • pague com o cofre: ${p}guerra escudo 3d cofre` : ''}`,
      '> Selo ativo: ninguém ataca sua toca, e seu clã também não ataca. Soma até 30 dias.',
    ]);
    case 'shield': return panel('SELO DA LUA ATIVADO', [`🌙 A toca de ${clean(result.name)} está protegida por ${formatWait(result.left)}.`,
      `💰 ${result.item.label}: ${coins(result.item.price)} pagos ${result.paidBy === 'cofre' ? `pelo cofre do clã (restam ${coins(result.vault)})` : `pela sua carteira (saldo ${mono(result.balance)})`}.`,
      '> Enquanto o selo durar, seu clã também não ataca outras tocas.']);
    case 'shield-off': return panel('SELO DA LUA ENCERRADO', [`⚔️ A toca de ${clean(result.name)} voltou a ficar aberta (sem reembolso).`]);
    case 'vault': return panel(`COFRE • ${clean(result.name)}`, [`🏦 ${coins(result.vault)}`, `> 💸 ${p}clan depositar N${result.leader ? ` • ${p}clan sacar N (líder)` : ''} • usado no Selo da Lua e para melhorar a toca`]);
    case 'vault-move': return panel('COFRE DO CLÃ', [`${result.action === 'depositar' ? '📥 Depósito' : '📤 Saque'} de ${coins(result.amount)}`, `🏦 Cofre: ${coins(result.vault)} • 👤 Seu saldo: ${mono(result.balance)}`]);
    default: return panel('TOCAS', ['Use !guerra tocas.']);
  }
}
