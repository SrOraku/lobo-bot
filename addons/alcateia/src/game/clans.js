import { GameError, assertBalance, normalizeClanName, integer, formatRemaining } from './validation.js';
import { assertPlayable } from './players.js';

export const CLAN_LIMITS = Object.freeze({
  maxMembers: 15, // a guerra paga até 10 membros; 15 dá folga para quem joga menos
  rejoinWait: 24 * 3_600_000, // quem sai de um clã espera 24 h para criar ou entrar em outro
});

// Quem saiu por conta própria espera antes de mudar de clã (evita pular de clã para pegar prêmio).
function assertMayJoin(player, now) {
  const left = Number(player.clanLeftAt) || 0;
  const remaining = left + CLAN_LIMITS.rejoinWait - now;
  if (left && remaining > 0) throw new GameError(`Você saiu de um clã há pouco. Aguarde ${formatRemaining(remaining)} para criar ou entrar em outro.`, 'CLAN_WAIT');
}

function currentClan(game, player) {
  const clan = player.clan && Object.hasOwn(game.clans, player.clan) ? game.clans[player.clan] : null;
  if (!clan || !clan.members.includes(player.jid)) throw new GameError('Você ainda não faz parte de um clã.', 'CLAN_NONE');
  return clan;
}

function assertLeader(clan, player) {
  if (clan.leader !== player.jid) throw new GameError('Somente o líder do clã pode fazer isso.', 'CLAN_LEADER');
}

// Clã sem membros deixa de existir; os territórios dele na guerra ficam livres e a aliança, as propostas e as
// tréguas com ele acabam.
function dissolve(game, clan) {
  delete game.clans[clan.key];
  for (const state of Object.values(game.war?.territories || {})) {
    if (state.owner === clan.key) { state.owner = null; state.defense = Math.min(state.defense, 40); }
  }
  for (const other of Object.values(game.clans)) {
    if (other.ally === clan.key) { delete other.ally; delete other.allySince; }
    if (other.truce?.with === clan.key) delete other.truce;
    if (Array.isArray(other.allianceInvites)) other.allianceInvites = other.allianceInvites.filter(invite => invite?.from !== clan.key);
  }
}

export function createClan(game, player, rawName, now = Date.now()) {
  assertPlayable(player);
  const { key, name } = normalizeClanName(rawName);
  integer(now, { min: 0, label: 'Data' });
  if (player.clan) throw new GameError('Você já participa de um clã.');
  assertMayJoin(player, now);
  if (Object.hasOwn(game.clans, key)) throw new GameError('Já existe um clã com esse nome.');
  assertBalance(player, 300);
  const clan = { key, name, leader: player.jid, members: [player.jid], wins: 0, losses: 0, coins: 0, createdAt: now, updatedAt: now };
  Object.defineProperty(game.clans, key, { value: clan, enumerable: true, writable: true, configurable: true });
  player.coins -= 300;
  player.clan = key;
  player.updatedAt = now;
  return clan;
}

export function joinClan(game, player, rawName, now = Date.now()) {
  assertPlayable(player);
  const { key } = normalizeClanName(rawName);
  integer(now, { min: 0, label: 'Data' });
  if (player.clan) throw new GameError('Você já participa de um clã.');
  const clan = Object.hasOwn(game.clans, key) ? game.clans[key] : null;
  if (!clan) throw new GameError('Esse clã não existe.');
  if (clan.members.includes(player.jid)) throw new GameError('Você já está na lista desse clã.');
  assertMayJoin(player, now);
  if (clan.members.length >= CLAN_LIMITS.maxMembers) throw new GameError(`Esse clã está cheio (${CLAN_LIMITS.maxMembers} membros).`, 'CLAN_FULL');
  clan.members.push(player.jid);
  clan.updatedAt = now;
  player.clan = key;
  player.updatedAt = now;
  return clan;
}

export function rankClans(game) {
  return Object.values(game.clans).sort((a, b) => b.wins - a.wins || b.coins - a.coins ||
    b.members.length - a.members.length || a.losses - b.losses || a.key.localeCompare(b.key));
}

export function clanProfile(game, player) {
  assertPlayable(player);
  const clan = player.clan && Object.hasOwn(game.clans, player.clan) ? game.clans[player.clan] : null;
  if (!clan || !clan.members.includes(player.jid)) throw new GameError('Você ainda não faz parte de um clã.');
  return { ...clan, members: [...clan.members], ranking: rankClans(game).findIndex(entry => entry.key === clan.key) + 1, allyName: allyOf(game, clan)?.name || null };
}

/** Sai do clã. O líder que sai passa a liderança ao membro mais antigo; sem ninguém, o clã acaba. */
export function leaveClan(game, player, now = Date.now()) {
  assertPlayable(player);
  integer(now, { min: 0, label: 'Data' });
  const clan = currentClan(game, player);
  clan.members = clan.members.filter(member => member !== player.jid);
  player.clan = null;
  player.clanLeftAt = now;
  player.updatedAt = now;
  let newLeader = null, dissolved = false;
  let refund = 0;
  if (!clan.members.length) {
    refund = Number.isSafeInteger(clan.vault) && clan.vault > 0 ? clan.vault : 0;
    if (refund) player.coins += refund; // o cofre de um clã desfeito volta para o último membro
    dissolve(game, clan); dissolved = true;
  }
  else {
    // A lista guarda a ordem de entrada: o primeiro restante é o mais antigo.
    if (clan.leader === player.jid) { clan.leader = clan.members[0]; newLeader = clan.leader; }
    clan.updatedAt = now;
  }
  return { clan: { key: clan.key, name: clan.name }, newLeader, dissolved, refund };
}

/** O líder remove um membro. Quem é expulso pode entrar em outro clã na hora. */
export function kickMember(game, leader, target, now = Date.now()) {
  assertPlayable(leader);
  integer(now, { min: 0, label: 'Data' });
  const clan = currentClan(game, leader);
  assertLeader(clan, leader);
  if (target.jid === leader.jid) throw new GameError('Para sair do clã, use !clan sair.');
  if (!clan.members.includes(target.jid)) throw new GameError('Essa pessoa não é membro do seu clã.', 'CLAN_NOT_MEMBER');
  clan.members = clan.members.filter(member => member !== target.jid);
  if (target.clan === clan.key) target.clan = null;
  target.updatedAt = now;
  clan.updatedAt = now;
  return { clan: { key: clan.key, name: clan.name }, target: target.jid };
}

/** O líder passa a liderança para outro membro. */
export function transferLeadership(game, leader, target, now = Date.now()) {
  assertPlayable(leader);
  integer(now, { min: 0, label: 'Data' });
  const clan = currentClan(game, leader);
  assertLeader(clan, leader);
  if (target.jid === leader.jid) throw new GameError('Você já é o líder do clã.');
  if (!clan.members.includes(target.jid)) throw new GameError('Só um membro do clã pode virar líder.', 'CLAN_NOT_MEMBER');
  assertPlayable(target);
  clan.leader = target.jid;
  clan.updatedAt = now;
  return { clan: { key: clan.key, name: clan.name }, leader: target.jid };
}

// ── Alianças entre alcateias ──────────────────────────────────────────────────────────────────────
// Um pacto entre dois clãs do mesmo grupo: aliados não atacam os territórios um do outro na guerra e podem reforçá-los.
// Não mexe em WoK coin nem no prêmio semanal (que continua por colocação de cada clã). Só os líderes decidem.
const HOUR = 3_600_000;
export const ALLIANCE = Object.freeze({
  proposalTtl: 24 * HOUR, // proposta sem resposta expira
  truce: 2 * HOUR, // depois de romper, os dois não se atacam por 2 h
  wait: 24 * HOUR, // e esperam 24 h para formar uma nova aliança
  maxInvites: 5, // propostas pendentes que um clã pode receber
});

function clanByName(game, rawName) {
  const { key } = normalizeClanName(rawName);
  if (!Object.hasOwn(game.clans, key)) throw new GameError('Esse clã não existe. Confira o nome exato do clã.', 'CLAN_UNKNOWN');
  return game.clans[key];
}

function invitesOf(game, clan, now) {
  const list = Array.isArray(clan.allianceInvites) ? clan.allianceInvites : [];
  return list.filter(invite => invite && Object.hasOwn(game.clans, invite.from) && invite.from !== clan.key && now - invite.at < ALLIANCE.proposalTtl);
}

/** O aliado só vale quando o pacto é recíproco (os dois clãs apontam um para o outro). */
export function allyOf(game, clan) {
  const key = clan?.ally;
  return key && Object.hasOwn(game.clans, key) && game.clans[key].ally === clan.key ? game.clans[key] : null;
}

/** O que impede o clã `from` de atacar um território do clã `to`: aliança, trégua ou nada. */
export function warBlock(game, from, to, now) {
  if (!from || !to || from === to || !Object.hasOwn(game.clans, from) || !Object.hasOwn(game.clans, to)) return null;
  const clan = game.clans[from], other = game.clans[to];
  if (allyOf(game, clan)?.key === to) return { type: 'ally', name: other.name };
  const truce = [clan.truce, other.truce].find(item => item && [from, to].includes(item.with) && item.until > now);
  return truce ? { type: 'truce', name: other.name, until: truce.until } : null;
}

function assertNoAlliance(game, clan, mine) {
  const ally = allyOf(game, clan);
  if (ally) throw new GameError(mine ? `Sua alcateia já é aliada de ${ally.name}. Para mudar, rompa antes com !clan alianca romper.` : `${clan.name} já tem uma aliança.`, 'ALLIANCE_TAKEN');
}

function assertMayAlly(clan, now, mine) {
  const wait = (Number(clan.allianceWaitUntil) || 0) - now;
  if (wait > 0) throw new GameError(`${mine ? 'Sua alcateia rompeu' : clan.name + ' rompeu'} uma aliança há pouco. Aguarde ${formatRemaining(wait)} para formar outra.`, 'ALLIANCE_WAIT');
}

function form(game, a, b, now) {
  for (const [clan, other] of [[a, b], [b, a]]) {
    clan.ally = other.key; clan.allySince = now; clan.allianceInvites = []; clan.updatedAt = now;
    if (clan.truce?.with === other.key) delete clan.truce;
  }
  // Com a aliança feita, as propostas que os dois mandaram para outros clãs deixam de valer.
  for (const other of Object.values(game.clans)) {
    if (Array.isArray(other.allianceInvites)) other.allianceInvites = other.allianceInvites.filter(invite => ![a.key, b.key].includes(invite?.from));
  }
  return { action: 'formada', clan: { key: a.key, name: a.name }, ally: { key: b.key, name: b.name } };
}

/** Situação da aliança do clã do jogador. Qualquer membro pode ver. */
export function allianceStatus(game, player, now = Date.now()) {
  assertPlayable(player);
  const clan = currentClan(game, player), ally = allyOf(game, clan);
  const sent = Object.values(game.clans).map(other => other.key !== clan.key && invitesOf(game, other, now).find(invite => invite.from === clan.key) && other).find(Boolean);
  const truce = clan.truce?.until > now && Object.hasOwn(game.clans, clan.truce.with) ? { name: game.clans[clan.truce.with].name, remaining: clan.truce.until - now } : null;
  return {
    action: 'status', clan: { key: clan.key, name: clan.name }, leader: clan.leader === player.jid,
    ally: ally ? { name: ally.name, since: clan.allySince } : null,
    invites: invitesOf(game, clan, now).map(invite => ({ name: game.clans[invite.from].name, expiresIn: invite.at + ALLIANCE.proposalTtl - now })),
    sent: sent ? { name: sent.name, expiresIn: invitesOf(game, sent, now).find(invite => invite.from === clan.key).at + ALLIANCE.proposalTtl - now } : null,
    truce, waitFor: Math.max(0, (Number(clan.allianceWaitUntil) || 0) - now),
  };
}

/** O líder propõe aliança a outro clã. Se o outro já tinha proposto, a aliança se forma na hora. */
export function proposeAlliance(game, player, rawName, now = Date.now()) {
  assertPlayable(player);
  integer(now, { min: 0, label: 'Data' });
  const clan = currentClan(game, player);
  assertLeader(clan, player);
  const target = clanByName(game, rawName);
  if (target.key === clan.key) throw new GameError('Sua alcateia não pode se aliar a ela mesma.', 'ALLIANCE_SELF');
  assertNoAlliance(game, clan, true); assertNoAlliance(game, target, false);
  assertMayAlly(clan, now, true); assertMayAlly(target, now, false);
  clan.allianceInvites = invitesOf(game, clan, now);
  if (clan.allianceInvites.some(invite => invite.from === target.key)) return form(game, clan, target, now);
  const pending = invitesOf(game, target, now).filter(invite => invite.from !== clan.key);
  if (pending.length >= ALLIANCE.maxInvites) throw new GameError(`${target.name} já tem muitas propostas de aliança esperando resposta. Tente mais tarde.`, 'ALLIANCE_INVITES');
  // Uma proposta por vez: a nova substitui a anterior.
  for (const other of Object.values(game.clans)) {
    if (other !== target && Array.isArray(other.allianceInvites)) other.allianceInvites = other.allianceInvites.filter(invite => invite?.from !== clan.key);
  }
  target.allianceInvites = [...pending, { from: clan.key, at: now }];
  target.updatedAt = now; clan.updatedAt = now;
  return { action: 'proposta', clan: { key: clan.key, name: clan.name }, target: { key: target.key, name: target.name }, expiresIn: ALLIANCE.proposalTtl };
}

/** O líder aceita a proposta de outro clã. */
export function acceptAlliance(game, player, rawName, now = Date.now()) {
  assertPlayable(player);
  integer(now, { min: 0, label: 'Data' });
  const clan = currentClan(game, player);
  assertLeader(clan, player);
  const from = clanByName(game, rawName);
  if (!invitesOf(game, clan, now).some(invite => invite.from === from.key)) throw new GameError(`Não há proposta de aliança de ${from.name} (ou ela expirou depois de 24 h).`, 'ALLIANCE_NO_INVITE');
  assertNoAlliance(game, clan, true); assertNoAlliance(game, from, false);
  assertMayAlly(clan, now, true); assertMayAlly(from, now, false);
  return form(game, clan, from, now);
}

/** O líder recusa a proposta de outro clã. */
export function refuseAlliance(game, player, rawName, now = Date.now()) {
  assertPlayable(player);
  integer(now, { min: 0, label: 'Data' });
  const clan = currentClan(game, player);
  assertLeader(clan, player);
  const from = clanByName(game, rawName), invites = invitesOf(game, clan, now);
  if (!invites.some(invite => invite.from === from.key)) throw new GameError(`Não há proposta de aliança de ${from.name}.`, 'ALLIANCE_NO_INVITE');
  clan.allianceInvites = invites.filter(invite => invite.from !== from.key);
  clan.updatedAt = now;
  return { action: 'recusada', clan: { key: clan.key, name: clan.name }, target: { key: from.key, name: from.name } };
}

/** Qualquer um dos líderes rompe a aliança: 2 h de trégua entre os dois e 24 h até a próxima aliança. */
export function breakAlliance(game, player, now = Date.now()) {
  assertPlayable(player);
  integer(now, { min: 0, label: 'Data' });
  const clan = currentClan(game, player);
  assertLeader(clan, player);
  const ally = allyOf(game, clan);
  if (!ally) throw new GameError('Sua alcateia não tem aliança agora.', 'ALLIANCE_NONE');
  for (const [one, other] of [[clan, ally], [ally, clan]]) {
    delete one.ally; delete one.allySince;
    one.truce = { with: other.key, until: now + ALLIANCE.truce };
    one.allianceWaitUntil = now + ALLIANCE.wait;
    one.updatedAt = now;
  }
  return { action: 'rompida', clan: { key: clan.key, name: clan.name }, ally: { key: ally.key, name: ally.name }, truce: ALLIANCE.truce, wait: ALLIANCE.wait };
}
