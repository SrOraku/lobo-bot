// 🏰 Tocas das Alcateias: a base de cada clã de jogadores, onde ficam os filhotes e os lobos adotados dos membros.
//
// Uma toca pode ser saqueada por outro clã do mesmo grupo com !guerra atacar NomeDoClã [estilo]:
//  • cada ataque custa 1 WoK coin de quem ataca;
//  • o resultado sai da força do atacante (atributos, boosts, clã e lobos da linhagem) contra a defesa da toca
//    (muralha, membros e os lobos que guardam os filhotes), com um estilo de ataque escolhido pelo jogador;
//  • o saque vai até 3.000 WoK coin, dividido entre quem atacou, o cofre do clã e o tesouro da família RP, mais
//    suprimentos para fortalecer a própria toca. Parte vem do cofre do clã atacado (é roubo), o resto é espólio de guerra;
//  • ninguém perde lobo, filhote ou dado da linhagem: o saque leva só WoK coin do cofre e danifica a muralha.
// O clã protege a toca com o Selo da Lua (12 horas a 30 dias). Só clãs de jogadores têm toca: o Clã Sanguis Noctis não.
// Tudo é síncrono e determinístico (relógio e sorteio injetados), como o resto da guerra.
import { GameError, normalizeClanName, quantity, integer } from './validation.js';
import { applyBoosts } from './battle.js';
import { credit, debit } from './wallet.js';
import { warBlock, allyOf } from './clans.js';
import { weekOf } from './war.js';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const BRT_OFFSET = -3 * HOUR;

export const DEN = Object.freeze({
  raidCost: 1, // WoK coin por ataque
  maxLoot: 3000, // saque máximo por ataque (cofre roubado + espólio)
  playerCooldown: 30 * MINUTE, // um ataque de toca por jogador a cada 30 min
  playerDaily: 6, // ataques de toca por jogador por dia
  pairCooldown: 4 * HOUR, // o mesmo clã só ataca a mesma toca a cada 4 h
  recovery: HOUR, // depois de saqueada, a toca fica 1 h em recuperação
  newClanShield: DAY, // clã novo nasce com 24 h de proteção
  clanDailyBounty: 15000, // espólio gerado (não roubado) que um clã pode ganhar por dia
  maxLevel: 10,
  wallBase: 60, wallPerLevel: 20, wallRegenPerHour: 5,
  maxShield: 30 * DAY,
  split: Object.freeze({ player: 0.4, vault: 0.35, family: 0.25 }),
  logSize: 8,
});

// Selo da Lua: tabela de proteção. Quanto mais longo, mais barato por dia.
export const SHIELDS = Object.freeze([
  { id: '12h', label: '12 horas', ms: 12 * HOUR, price: 5000 },
  { id: '1d', label: '1 dia', ms: DAY, price: 8000 },
  { id: '3d', label: '3 dias', ms: 3 * DAY, price: 20000 },
  { id: '7d', label: '7 dias', ms: 7 * DAY, price: 40000 },
  { id: '15d', label: '15 dias', ms: 15 * DAY, price: 75000 },
  { id: '30d', label: '30 dias', ms: 30 * DAY, price: 130000 },
].map(Object.freeze));

// Seleção de ataque: cada estilo muda força, saque e o que a muralha consegue segurar.
export const STYLES = Object.freeze([
  { id: 'emboscada', emoji: '🌑', name: 'Emboscada Noturna', hint: 'passa por baixo da muralha; saque menor, mais suprimentos', power: 0.95, wall: 0.5, loot: 0.8, supplies: 1, spread: 0.2, wallHit: 0.6 },
  { id: 'investida', emoji: '🔥', name: 'Investida Feroz', hint: 'força bruta; derruba a muralha, resultado mais incerto', power: 1.15, wall: 1, loot: 1, supplies: 0, spread: 0.35, wallHit: 2 },
  { id: 'uivo', emoji: '🐺', name: 'Uivo da Matilha', hint: 'chama os seus lobos da linhagem; quanto mais adultos e marcas, mais forte', power: 1, wall: 1, loot: 1, supplies: 0, spread: 0.2, wallHit: 1, wolves: 2.5 },
  { id: 'furia', emoji: '🌕', name: 'Fúria Lunar', hint: 'tudo ou nada; muito mais forte na lua cheia e à noite', power: 1.1, wall: 1, loot: 1.25, supplies: 0, spread: 0.5, wallHit: 1.2, lunar: true },
].map(Object.freeze));
const STYLE_ALIASES = { '1': 'emboscada', '2': 'investida', '3': 'uivo', '4': 'furia', 'furialunar': 'furia', 'lunar': 'furia', 'ataque': 'investida' };

// Faixas do resultado pela razão ataque ÷ defesa.
const TIERS = Object.freeze([
  { id: 'lendario', min: 1.6, label: '👑 SAQUE LENDÁRIO', bounty: [1500, 2400], steal: 0.12, supplies: 6, points: 100, wall: 30 },
  { id: 'vitoria', min: 1.15, label: '🏆 VITÓRIA', bounty: [600, 1300], steal: 0.07, supplies: 4, points: 60, wall: 20 },
  { id: 'apertada', min: 0.85, label: '⚔️ VITÓRIA APERTADA', bounty: [200, 500], steal: 0.03, supplies: 2, points: 30, wall: 12 },
  { id: 'repelido', min: 0.6, label: '🛡️ ATAQUE REPELIDO', bounty: [0, 60], steal: 0, supplies: 1, points: 8, wall: 5, defended: 15 },
  { id: 'derrota', min: 0, label: '💀 DERROTA', bounty: [0, 0], steal: 0, supplies: 0, points: 0, wall: 0, defended: 25 },
].map(Object.freeze));

const plain = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const dayOf = now => Math.floor((now + BRT_OFFSET) / DAY);
function draw(rng) {
  const value = rng();
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1) throw new GameError('Sorteio inválido. Tente novamente.');
  return value;
}
// Fase da lua (mesma referência do !lua do bot): 0 = nova, 0,5 = cheia.
export function moonFraction(now) {
  const EPOCH = 947182440000, PERIOD = 29.53058867 * DAY;
  return (((now - EPOCH) % PERIOD) + PERIOD) % PERIOD / PERIOD;
}
const isNight = now => { const hour = new Date(now + BRT_OFFSET).getUTCHours(); return hour >= 18 || hour < 6; };

export function findStyle(value) {
  const id = STYLE_ALIASES[plain(value)] || plain(value);
  return STYLES.find(style => style.id === id) || null;
}
export function findShield(value) {
  const id = plain(value).replace(/\s+/g, '').replace(/horas?$/, 'h').replace(/dias?$/, 'd');
  return SHIELDS.find(shield => shield.id === id) || null;
}

function clanOf(game, player) {
  const clan = player.clan && Object.hasOwn(game.clans, player.clan) ? game.clans[player.clan] : null;
  return clan && clan.members.includes(player.jid) ? clan : null;
}
function requireClan(game, player) {
  const clan = clanOf(game, player);
  if (!clan) throw new GameError('Você precisa de um clã para ter toca. Use !clan criar Nome ou !clan entrar Nome.', 'DEN_NO_CLAN');
  return clan;
}
export function clanByName(game, raw) {
  let key;
  try { ({ key } = normalizeClanName(raw)); } catch { return null; }
  return Object.hasOwn(game.clans, key) ? game.clans[key] : null;
}

/** Estado da toca do clã, criado na primeira consulta (clãs antigos ganham toca nível 1 e muralha cheia). */
export function denOf(clan, now) {
  if (!clan.den || typeof clan.den !== 'object') {
    const created = Number(clan.createdAt) || now;
    clan.den = { level: 1, wall: DEN.wallBase + DEN.wallPerLevel, wallAt: now, supplies: 0, shieldUntil: created + DEN.newClanShield,
      recoverUntil: 0, raids: { won: 0, lost: 0, defended: 0, looted: 0, stolen: 0 }, log: [] };
  }
  const den = clan.den;
  if (!Number.isSafeInteger(clan.vault) || clan.vault < 0) clan.vault = 0;
  den.level = clamp(Math.floor(Number(den.level) || 1), 1, DEN.maxLevel);
  const max = maxWall(den);
  // Muralha se reconstrói sozinha com o tempo.
  const regen = Math.floor(Math.max(0, now - (Number(den.wallAt) || now)) / HOUR * DEN.wallRegenPerHour);
  den.wall = clamp(Math.floor((Number(den.wall) || 0) + regen), 0, max);
  if (regen > 0 || !den.wallAt) den.wallAt = now;
  if (!Array.isArray(den.log)) den.log = [];
  if (!den.raids || typeof den.raids !== 'object') den.raids = { won: 0, lost: 0, defended: 0, looted: 0, stolen: 0 };
  return den;
}
const maxWall = den => DEN.wallBase + DEN.wallPerLevel * den.level;

// Lobos da linhagem (adotados e filhotes) que estão na toca dos membros. Vêm do SQLite pelo adaptador, só para leitura.
function wolvesOf(game, jid) {
  try {
    const value = typeof game.universalLineage === 'function' ? game.universalLineage(jid) : game.universalLineage?.[jid];
    return value && typeof value === 'object' ? value : { pups: 0, adults: 0, elders: 0, marks: 0, bonded: 0 };
  } catch { return { pups: 0, adults: 0, elders: 0, marks: 0, bonded: 0 }; }
}
function guardians(game, clan) {
  const total = { pups: 0, adults: 0, elders: 0, marks: 0, bonded: 0 };
  for (const member of clan.members) for (const [key, value] of Object.entries(wolvesOf(game, member))) total[key] = (total[key] || 0) + (Number(value) || 0);
  return total;
}
// Os adultos protegem a toca com mais fúria quando há filhotes para defender.
const guardBonus = w => Math.min(80, w.adults * 4 + w.elders * 3 + w.marks * 2 + w.bonded + Math.min(w.pups, w.adults + w.elders) * 1.5);
const packBonus = w => Math.min(40, w.adults * 3 + w.elders * 2 + w.marks * 2 + w.bonded);

function memberDefense(game, clan, now) {
  const fighters = clan.members.map(jid => game.players[jid]).filter(player => player && !player.banned);
  if (!fighters.length) return 0;
  const average = fighters.reduce((sum, player) => { const stats = applyBoosts(player, now); return sum + stats.defense + stats.counter * 0.5; }, 0) / fighters.length;
  return average * (1 + Math.min(fighters.length, 15) * 0.06);
}
export function defensePower(game, clan, now, style = null) {
  const den = denOf(clan, now);
  // Pesos calibrados para um jogador médio (ataque 15) contra uma toca nível 1 ficar perto do empate.
  return den.wall * 0.15 * (style?.wall ?? 1) + memberDefense(game, clan, now) + guardBonus(guardians(game, clan)) * 0.5 + den.level * 2;
}

function raids(game, now) {
  const week = weekOf(now);
  if (!game.raids || typeof game.raids !== 'object' || game.raids.week !== week) {
    const last = game.raids?.scores ? { week: game.raids.week, top: topScores(game, game.raids.scores)[0] || null } : null;
    game.raids = { week, scores: {}, players: {}, pairs: {}, bounty: {}, last };
  }
  for (const field of ['scores', 'players', 'pairs', 'bounty']) if (!game.raids[field] || typeof game.raids[field] !== 'object') game.raids[field] = {};
  return game.raids;
}
function topScores(game, scores) {
  return Object.entries(scores || {}).filter(([key]) => Object.hasOwn(game.clans, key))
    .map(([key, points]) => ({ key, name: game.clans[key].name, points })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, 'pt-BR'));
}
function shieldLeft(den, now) { return Math.max(0, (Number(den.shieldUntil) || 0) - now); }
function pushLog(den, entry) { den.log.unshift(entry); den.log.length = Math.min(den.log.length, DEN.logSize); }

function familyOf(game, player) {
  const families = game.rp?.families || {};
  const id = player.rp?.familyId;
  const family = id && Object.hasOwn(families, id) ? families[id] : null;
  return family && Array.isArray(family.members) && family.members.some(member => member.jid === player.jid) ? family : null;
}

/** Seleção de ataque: o cartão com os estilos e o estado do alvo, sem gastar nada. */
export function raidMenu(game, player, target, now) {
  const clan = requireClan(game, player);
  const den = denOf(target, now);
  return { type: 'den', view: 'select', target: target.name, mine: clan.key === target.key, styles: STYLES.map(style => ({ ...style })),
    defense: Math.round(defensePower(game, target, now)), attack: Math.round(attackPower(game, player, clan, STYLES[2], now)),
    shield: shieldLeft(den, now), recover: Math.max(0, den.recoverUntil - now), moon: moonFraction(now), night: isNight(now) };
}

function attackPower(game, player, clan, style, now) {
  const stats = applyBoosts(player, now);
  const own = packBonus(wolvesOf(game, player.jid));
  let power = stats.attack * 1.2 + stats.counter * 0.5 + Math.min(clan.members.length, 15) * 1.5 + own * (style.wolves || 1);
  if (style.lunar) {
    const full = 1 - Math.abs(moonFraction(now) - 0.5) * 2; // 1 na cheia, 0 na nova
    power *= 1 + full * 0.35 + (isNight(now) ? 0.15 : 0);
  }
  return power * style.power;
}

/** Ataque à toca de outro clã. */
export function raidDen(game, player, rawTarget, rawStyle, { now, rng }) {
  const clan = requireClan(game, player);
  const target = typeof rawTarget === 'object' ? rawTarget : clanByName(game, rawTarget);
  if (!target) throw new GameError('Esse clã não existe. Veja os alvos com !guerra tocas.', 'DEN_UNKNOWN');
  if (target.key === clan.key) throw new GameError('Essa é a toca do seu próprio clã. Veja com !guerra toca.', 'DEN_OWN');
  const style = findStyle(rawStyle);
  if (!style) return raidMenu(game, player, target, now);
  const block = warBlock(game, clan.key, target.key, now);
  if (block?.type === 'ally') throw new GameError(`${target.name} é aliada da sua alcateia. Aliados não saqueiam a toca um do outro.`, 'DEN_ALLY');
  if (block?.type === 'truce') throw new GameError(`Trégua com ${target.name}: ataques voltam depois que ela acabar.`, 'DEN_TRUCE');
  const mine = denOf(clan, now), theirs = denOf(target, now);
  if (shieldLeft(mine, now)) throw new GameError('Sua toca está sob o Selo da Lua: clã protegido não ataca. O líder pode encerrar o selo com !guerra escudo cancelar.', 'DEN_SHIELDED_SELF');
  if (shieldLeft(theirs, now)) throw new GameError(`A toca de ${target.name} está protegida pelo Selo da Lua por mais ${formatLeft(shieldLeft(theirs, now))}.`, 'DEN_SHIELDED');
  if (theirs.recoverUntil > now) throw new GameError(`A toca de ${target.name} acabou de ser saqueada e se recupera por mais ${formatLeft(theirs.recoverUntil - now)}.`, 'DEN_RECOVERING');
  if (!target.members.some(jid => game.players[jid] && !game.players[jid].banned)) throw new GameError(`${target.name} não tem membros ativos para defender a toca.`, 'DEN_EMPTY');
  const state = raids(game, now), today = dayOf(now);
  const mineLog = state.players[player.jid] && state.players[player.jid].day === today ? state.players[player.jid] : { day: today, count: 0, last: 0 };
  if (mineLog.last && now - mineLog.last < DEN.playerCooldown) throw new GameError(`Seus lobos ainda descansam. Próximo ataque de toca em ${formatLeft(DEN.playerCooldown - (now - mineLog.last))}.`, 'COOLDOWN');
  if (mineLog.count >= DEN.playerDaily) throw new GameError(`Você já fez ${DEN.playerDaily} ataques de toca hoje. Volte amanhã.`, 'DEN_DAILY');
  const pair = `${clan.key}>${target.key}`;
  if (state.pairs[pair] && now - state.pairs[pair] < DEN.pairCooldown) throw new GameError(`Sua alcateia atacou ${target.name} há pouco. A mesma toca só pode ser atacada de novo em ${formatLeft(DEN.pairCooldown - (now - state.pairs[pair]))}.`, 'DEN_PAIR');
  debit(player, DEN.raidCost);

  const attack = attackPower(game, player, clan, style, now) * (1 - style.spread + draw(rng) * style.spread * 2);
  const defense = Math.max(1, defensePower(game, target, now, style) * (0.9 + draw(rng) * 0.2));
  const ratio = attack / defense;
  const tier = TIERS.find(item => ratio >= item.min);

  // Saque: primeiro o que dá para roubar do cofre deles, depois o espólio de guerra até o teto do dia do clã.
  const stolen = Math.min(DEN.maxLoot, Math.floor(target.vault * tier.steal * style.loot));
  const [low, high] = tier.bounty;
  const bountyWanted = Math.round((low + (high - low) * draw(rng)) * style.loot);
  const bountyKey = `${clan.key}|${today}`, bountyUsed = Number(state.bounty[bountyKey]) || 0;
  const bounty = Math.max(0, Math.min(bountyWanted, DEN.maxLoot - stolen, DEN.clanDailyBounty - bountyUsed));
  const loot = stolen + bounty;
  target.vault -= stolen;
  state.bounty[bountyKey] = bountyUsed + bounty;
  for (const key of Object.keys(state.bounty)) if (!key.endsWith('|' + today)) delete state.bounty[key];

  const family = familyOf(game, player);
  const toVault = Math.floor(loot * DEN.split.vault);
  const toFamily = family ? Math.floor(loot * DEN.split.family) : 0;
  const toPlayer = loot - toVault - toFamily;
  if (toPlayer) credit(player, toPlayer);
  clan.vault += toVault;
  if (family) family.coins = integer((Number(family.coins) || 0) + toFamily, { label: 'Tesouro da família' });

  const supplies = tier.supplies ? tier.supplies + style.supplies : 0;
  mine.supplies = (Number(mine.supplies) || 0) + supplies;
  const wallDamage = Math.min(theirs.wall, Math.round(tier.wall * style.wallHit));
  theirs.wall -= wallDamage; theirs.wallAt = now;
  const won = ['lendario', 'vitoria', 'apertada'].includes(tier.id);
  if (won) { theirs.recoverUntil = now + DEN.recovery; mine.raids.won++; theirs.raids.lost++; mine.raids.looted += loot; theirs.raids.stolen += stolen; }
  else { theirs.raids.defended++; }
  state.scores[clan.key] = (state.scores[clan.key] || 0) + tier.points;
  if (tier.defended) state.scores[target.key] = (state.scores[target.key] || 0) + tier.defended;
  state.players[player.jid] = { day: today, count: mineLog.count + 1, last: now };
  state.pairs[pair] = now;
  for (const [key, at] of Object.entries(state.pairs)) if (now - at > DAY) delete state.pairs[key];
  pushLog(theirs, { at: now, by: clan.name, player: player.name, tier: tier.id, stolen, wall: wallDamage });
  pushLog(mine, { at: now, against: target.name, player: player.name, tier: tier.id, loot });
  clan.updatedAt = now; target.updatedAt = now; player.updatedAt = now;
  return {
    type: 'den', view: 'raid', player: player.name, clan: clan.name, target: target.name, style: { ...style }, tier: tier.id, label: tier.label, won,
    attack: Math.round(attack), defense: Math.round(defense), loot, stolen, bounty, capped: bounty < Math.min(bountyWanted, DEN.maxLoot - stolen),
    split: { player: toPlayer, vault: toVault, family: toFamily, familyName: family?.name || null }, supplies, wallDamage,
    wall: theirs.wall, maxWall: maxWall(theirs), points: tier.points, defended: tier.defended || 0, total: state.scores[clan.key],
    balance: player.coins, left: DEN.playerDaily - mineLog.count - 1, guardians: guardians(game, target),
  };
}

export function formatLeft(ms) {
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  if (minutes < 60) return `${minutes}min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h${minutes % 60 ? ' ' + (minutes % 60) + 'min' : ''}`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

export function denView(game, player, rawTarget, now) {
  const own = clanOf(game, player);
  const clan = rawTarget ? clanByName(game, rawTarget) : own;
  if (!clan) throw new GameError(rawTarget ? 'Esse clã não existe. Veja as tocas com !guerra tocas.' : 'Você precisa de um clã para ter toca. Use !clan criar Nome ou !clan entrar Nome.', 'DEN_NO_CLAN');
  const den = denOf(clan, now), mine = own?.key === clan.key;
  return { type: 'den', view: 'den', name: clan.name, mine, level: den.level, wall: den.wall, maxWall: maxWall(den), supplies: den.supplies,
    vault: mine ? clan.vault : null, shield: shieldLeft(den, now), recover: Math.max(0, den.recoverUntil - now), raids: { ...den.raids },
    guardians: guardians(game, clan), defense: Math.round(defensePower(game, clan, now)), members: clan.members.length, log: den.log.slice(0, 5),
    upgrade: den.level < DEN.maxLevel ? upgradeCost(den.level) : null, leader: clan.leader === player.jid, ally: allyOf(game, clan)?.name || null };
}

export function denList(game, player, now) {
  const own = clanOf(game, player), state = raids(game, now);
  const list = Object.values(game.clans).map(clan => {
    const den = denOf(clan, now), block = own && own.key !== clan.key ? warBlock(game, own.key, clan.key, now) : null;
    return { name: clan.name, mine: own?.key === clan.key, level: den.level, wall: den.wall, maxWall: maxWall(den), members: clan.members.length,
      shield: shieldLeft(den, now), recover: Math.max(0, den.recoverUntil - now), ally: block?.type === 'ally', defense: Math.round(defensePower(game, clan, now)) };
  }).sort((a, b) => a.defense - b.defense);
  return { type: 'den', view: 'list', list, ranking: topScores(game, state.scores).slice(0, 5), last: state.last };
}

const upgradeCost = level => ({ supplies: level * 5, coins: level * 400 });

/** O líder melhora a toca com suprimentos e WoK coin do cofre: mais muralha e mais defesa. */
export function upgradeDen(game, player, now) {
  const clan = requireClan(game, player);
  if (clan.leader !== player.jid) throw new GameError('Só o líder do clã melhora a toca.', 'DEN_LEADER');
  const den = denOf(clan, now);
  if (den.level >= DEN.maxLevel) throw new GameError('A toca já está no nível máximo.', 'DEN_MAX');
  const cost = upgradeCost(den.level);
  if (den.supplies < cost.supplies) throw new GameError(`Faltam suprimentos: precisa de ${cost.supplies} (tem ${den.supplies}). Suprimentos vêm dos ataques a outras tocas.`, 'DEN_SUPPLIES');
  if (clan.vault < cost.coins) throw new GameError(`O cofre do clã precisa de ${cost.coins} WoK coin (tem ${clan.vault}). Membros depositam com !clan depositar N.`, 'DEN_VAULT');
  den.supplies -= cost.supplies; clan.vault -= cost.coins;
  den.level += 1; den.wall = Math.min(maxWall(den), den.wall + DEN.wallPerLevel); den.wallAt = now;
  clan.updatedAt = now;
  return { type: 'den', view: 'upgrade', name: clan.name, level: den.level, wall: den.wall, maxWall: maxWall(den), cost, vault: clan.vault, supplies: den.supplies };
}

/** Selo da Lua: proteção paga pela carteira de qualquer membro ou pelo cofre (só o líder). */
export function shieldDen(game, player, args, now) {
  const clan = requireClan(game, player);
  const den = denOf(clan, now);
  const choice = plain(args[0]);
  if (!choice) return { type: 'den', view: 'shields', name: clan.name, shield: shieldLeft(den, now), table: SHIELDS.map(item => ({ ...item })), vault: clan.vault, leader: clan.leader === player.jid };
  if (['cancelar', 'encerrar', 'remover'].includes(choice)) {
    if (clan.leader !== player.jid) throw new GameError('Só o líder encerra o Selo da Lua.', 'DEN_LEADER');
    if (!shieldLeft(den, now)) throw new GameError('Sua toca não está protegida agora.', 'DEN_NO_SHIELD');
    den.shieldUntil = now; clan.updatedAt = now;
    return { type: 'den', view: 'shield-off', name: clan.name };
  }
  const item = findShield(choice);
  if (!item) throw new GameError(`Escolha uma duração da tabela: ${SHIELDS.map(shield => shield.id).join(', ')}. Ex.: !guerra escudo 3d`, 'DEN_SHIELD');
  const fromVault = ['cofre', 'clan', 'cla', 'clã'].includes(plain(args[1]));
  const until = Math.max(now, Number(den.shieldUntil) || 0) + item.ms;
  if (until - now > DEN.maxShield) throw new GameError(`O Selo da Lua vai até 30 dias seguidos. Agora restam ${formatLeft(shieldLeft(den, now))}.`, 'DEN_SHIELD_MAX');
  if (fromVault) {
    if (clan.leader !== player.jid) throw new GameError('Só o líder paga o selo com o cofre do clã. Você pode pagar com a sua carteira: !guerra escudo ' + item.id, 'DEN_LEADER');
    if (clan.vault < item.price) throw new GameError(`O cofre tem ${clan.vault} WoK coin; o selo de ${item.label} custa ${item.price}.`, 'DEN_VAULT');
    clan.vault -= item.price;
  } else debit(player, item.price);
  den.shieldUntil = until; clan.updatedAt = now;
  return { type: 'den', view: 'shield', name: clan.name, item: { ...item }, until, left: until - now, paidBy: fromVault ? 'cofre' : 'carteira', balance: player.coins, vault: clan.vault };
}

/** Cofre do clã: qualquer membro deposita; só o líder saca. */
export function clanVault(game, player, action, rawAmount, now) {
  const clan = requireClan(game, player);
  denOf(clan, now);
  const step = plain(action);
  if (!step || step === 'ver' || step === 'cofre') return { type: 'den', view: 'vault', name: clan.name, vault: clan.vault, leader: clan.leader === player.jid };
  const amount = quantity(rawAmount);
  if (step === 'depositar') {
    debit(player, amount);
    clan.vault = integer(clan.vault + amount, { label: 'Cofre do clã' });
  } else if (step === 'sacar') {
    if (clan.leader !== player.jid) throw new GameError('Só o líder saca do cofre do clã.', 'DEN_LEADER');
    if (clan.vault < amount) throw new GameError(`O cofre tem ${clan.vault} WoK coin.`, 'DEN_VAULT');
    clan.vault -= amount;
    credit(player, amount);
  } else throw new GameError('Use !clan cofre, !clan depositar N ou !clan sacar N.');
  clan.updatedAt = now;
  return { type: 'den', view: 'vault-move', name: clan.name, action: step, amount, vault: clan.vault, balance: player.coins };
}
