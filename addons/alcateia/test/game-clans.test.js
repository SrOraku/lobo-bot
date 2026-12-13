import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultGame, Store } from '../src/store.js';
import { createPlayer } from '../src/game/players.js';
import { CLAN_LIMITS, createClan, joinClan, leaveClan, kickMember, transferLeadership, clanProfile,
  ALLIANCE, allianceStatus, proposeAlliance, acceptAlliance, refuseAlliance, breakAlliance, allyOf } from '../src/game/clans.js';
import { normalizeClanName } from '../src/game/validation.js';
import { ensureWar, attackTerritory, reinforceTerritory, advanceWar, warCommand, AI_KEY } from '../src/game/war.js';
import { warText } from '../src/game/war-messages.js';
import { GameService } from '../src/game/service.js';
import { createGameCommandHandler } from '../src/game/commands.js';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const NOW = Date.parse('2026-11-18T13:00:00Z');
const jid = n => `55119${String(n).padStart(8, '0')}@s.whatsapp.net`;
const key = name => normalizeClanName(name).key;

function world(count = 4) {
  const game = defaultGame(), players = {};
  for (let n = 1; n <= count; n++) {
    players[n] = { ...createPlayer({ jid: jid(n), name: `Lobo ${n}` }, NOW - DAY), coins: 1000 };
    game.players[players[n].jid] = players[n];
  }
  return { game, players };
}

test('sair: o líder passa a liderança ao membro mais antigo e o último a sair desfaz o clã', () => {
  const { game, players } = world();
  createClan(game, players[1], 'Lua', NOW);
  joinClan(game, players[2], 'Lua', NOW + 1);
  joinClan(game, players[3], 'Lua', NOW + 2);
  const left = leaveClan(game, players[1], NOW + HOUR);
  assert.equal(left.newLeader, jid(2), 'o mais antigo depois do líder');
  assert.equal(left.dissolved, false);
  assert.equal(players[1].clan, null); assert.equal(players[1].clanLeftAt, NOW + HOUR);
  assert.equal(game.clans[key('Lua')].leader, jid(2));
  assert.deepEqual(game.clans[key('Lua')].members, [jid(2), jid(3)]);
  // Membro comum sai sem mudar o líder.
  assert.equal(leaveClan(game, players[3], NOW + HOUR).newLeader, null);
  assert.equal(game.clans[key('Lua')].leader, jid(2));
  const last = leaveClan(game, players[2], NOW + HOUR);
  assert.equal(last.dissolved, true); assert.equal(Object.hasOwn(game.clans, key('Lua')), false);
  assert.throws(() => leaveClan(game, players[2], NOW + HOUR), { code: 'CLAN_NONE' });
  assert.throws(() => clanProfile(game, players[2]), /não faz parte/);
});

test('o clã desfeito libera os territórios dele na guerra', () => {
  const { game, players } = world(2);
  players[1].wolves = 60; players[1].attack = 40; players[1].counter = 10;
  createClan(game, players[1], 'Lua', NOW);
  ensureWar(game, NOW);
  attackTerritory(game, players[1], 'vale', { now: NOW, rng: () => 0.5 });
  assert.equal(game.war.territories.vale.owner, key('Lua'));
  leaveClan(game, players[1], NOW + HOUR);
  assert.equal(game.war.territories.vale.owner, null);
  assert.ok(game.war.territories.vale.defense <= 40);
  assert.equal(game.war.territories.floresta.owner, AI_KEY, 'territórios do Clã Sanguis Noctis não mudam');
});

test('quem sai espera 24 h para criar ou entrar em outro clã', () => {
  const { game, players } = world();
  createClan(game, players[1], 'Lua', NOW);
  createClan(game, players[3], 'Garras', NOW);
  joinClan(game, players[2], 'Lua', NOW);
  leaveClan(game, players[2], NOW + HOUR);
  assert.throws(() => joinClan(game, players[2], 'Garras', NOW + 2 * HOUR), error => error.code === 'CLAN_WAIT' && /Aguarde 23h/.test(error.message));
  assert.throws(() => createClan(game, players[2], 'Nova', NOW + 2 * HOUR), { code: 'CLAN_WAIT' });
  assert.equal(players[2].coins, 1000, 'tentar não cobra nada');
  assert.equal(joinClan(game, players[2], 'Garras', NOW + HOUR + CLAN_LIMITS.rejoinWait).name, 'Garras');
});

test('expulsar: só o líder, nunca a si mesmo, só membros, inclusive banidos; o expulso entra em outro na hora', () => {
  const { game, players } = world();
  createClan(game, players[1], 'Lua', NOW);
  createClan(game, players[4], 'Garras', NOW);
  joinClan(game, players[2], 'Lua', NOW);
  joinClan(game, players[3], 'Lua', NOW);
  assert.throws(() => kickMember(game, players[2], players[3], NOW), { code: 'CLAN_LEADER' });
  assert.throws(() => kickMember(game, players[1], players[1], NOW), /clan sair/);
  assert.throws(() => kickMember(game, players[1], players[4], NOW), { code: 'CLAN_NOT_MEMBER' });
  players[3].banned = true;
  assert.equal(kickMember(game, players[1], players[3], NOW).target, jid(3));
  assert.deepEqual(game.clans[key('Lua')].members, [jid(1), jid(2)]); assert.equal(players[3].clan, null);
  assert.equal(players[3].clanLeftAt, undefined, 'expulsão não gera espera');
  kickMember(game, players[1], players[2], NOW);
  assert.equal(joinClan(game, players[2], 'Garras', NOW + 1).name, 'Garras');
});

test('passar a liderança: só o líder, para um membro', () => {
  const { game, players } = world();
  createClan(game, players[1], 'Lua', NOW);
  joinClan(game, players[2], 'Lua', NOW);
  assert.throws(() => transferLeadership(game, players[2], players[1], NOW), { code: 'CLAN_LEADER' });
  assert.throws(() => transferLeadership(game, players[1], players[3], NOW), { code: 'CLAN_NOT_MEMBER' });
  assert.throws(() => transferLeadership(game, players[1], players[1], NOW), /já é o líder/);
  assert.equal(transferLeadership(game, players[1], players[2], NOW).leader, jid(2));
  assert.equal(game.clans[key('Lua')].leader, jid(2));
  // Agora o antigo líder é membro comum e não expulsa ninguém.
  assert.throws(() => kickMember(game, players[1], players[2], NOW), { code: 'CLAN_LEADER' });
});

test(`limite de ${CLAN_LIMITS.maxMembers} membros por clã`, () => {
  const { game, players } = world(CLAN_LIMITS.maxMembers + 1);
  createClan(game, players[1], 'Lua', NOW);
  for (let n = 2; n <= CLAN_LIMITS.maxMembers; n++) joinClan(game, players[n], 'Lua', NOW);
  assert.equal(game.clans[key('Lua')].members.length, CLAN_LIMITS.maxMembers);
  assert.throws(() => joinClan(game, players[CLAN_LIMITS.maxMembers + 1], 'Lua', NOW), { code: 'CLAN_FULL' });
  leaveClan(game, players[2], NOW);
  assert.equal(joinClan(game, players[CLAN_LIMITS.maxMembers + 1], 'Lua', NOW).members.length, CLAN_LIMITS.maxMembers);
});

test('quem sai do clã antes do fechamento não recebe o prêmio da guerra', () => {
  const { game, players } = world(3);
  for (const n of [1, 2]) { players[n].wolves = 60; players[n].attack = 40; players[n].counter = 10; }
  createClan(game, players[1], 'Lua', NOW);
  joinClan(game, players[2], 'Lua', NOW);
  ensureWar(game, NOW);
  attackTerritory(game, players[1], 'vale', { now: NOW, rng: () => 0.5 });
  attackTerritory(game, players[2], 'pico', { now: NOW, rng: () => 0.5 });
  leaveClan(game, players[2], NOW + HOUR);
  const before = [players[1].coins, players[2].coins];
  advanceWar(game, Date.parse('2026-11-23T03:00:01Z'), () => 0.5);
  assert.deepEqual([players[1].coins - before[0], players[2].coins - before[1]], [300, 0]);
});

test('!clan sair, expulsar e lider pelo serviço e pelas mensagens do WhatsApp', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-clans-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const store = new Store(path.join(directory, 'db.json'));
  const CHAT = '120363000000000001@g.us';
  let now = NOW;
  const service = new GameService({ store: store.scoped(CHAT), now: () => now });
  const run = (n, text, target) => {
    now += 2000;
    const [command, ...args] = text.split(/\s+/);
    return service.execute({ command, args, argText: args.join(' '), actor: { jid: jid(n), name: `Lobo ${n}` }, chatId: CHAT, now,
      ...(target ? { target: { jid: jid(target) }, mentionCount: 1 } : {}) });
  };
  for (const n of [1, 2, 3]) { await run(n, 'perfil'); store.data.games[CHAT].players[jid(n)].coins = 1000; }
  assert.equal((await run(1, 'clan criar Lua')).type, 'clan');
  await run(2, 'clan entrar Lua'); await run(3, 'clan entrar Lua');
  assert.equal((await run(1, 'clan expulsar')).message, 'Mencione exatamente um membro: !clan expulsar @membro.');
  assert.equal((await run(2, 'clan expulsar @x', 3)).code, 'CLAN_LEADER');
  const kicked = await run(1, 'clan expulsar @x', 3);
  assert.deepEqual([kicked.type, kicked.action, kicked.targetName], ['clan-update', 'expulsar', 'Lobo 3']);
  const lead = await run(1, 'clan líder @x', 2);
  assert.deepEqual([lead.action, lead.targetName], ['lider', 'Lobo 2']);
  const left = await run(2, 'clan sair');
  assert.deepEqual([left.action, left.newLeader, left.newLeaderName, left.dissolved], ['sair', jid(1), 'Lobo 1', false]);
  assert.equal((await run(2, 'clan sair agora')).message, 'Use !clan sair.');
  assert.match((await run(2, 'clan dançar')).message, /!clan sair, !clan expulsar @membro, !clan lider @membro, !clan alianca ou !clan cofre/);
  assert.equal(store.data.games[CHAT].clans[key('Lua')].leader, jid(1));

  // Mensagens: o handler resolve a menção e mostra o resultado no grupo.
  const replies = [];
  const respond = response => createGameCommandHandler({ service: { execute: async request => { replies.push(request); return response; } }, backupManager: {}, now: () => NOW });
  const ctx = (input, mentions = []) => ({ command: 'clan', args: input.split(' '), argText: input, sender: jid(1), senderPhone: jid(1), displayName: 'Lobo 1', chatId: CHAT, isGroup: true,
    config: { prefix: '!' }, msg: { message: { extendedTextMessage: { text: '!clan ' + input, contextInfo: { mentionedJid: mentions } } } },
    reply: async text => replies.push(text.replace(/[*_`]/g, '')), resolveMember: async value => ({ jid: value, phoneNumber: value, inGroup: true }) });
  await respond({ type: 'clan-update', action: 'expulsar', clan: { name: 'Lua' }, targetName: 'Lobo 3' })(ctx('expulsar @x', [jid(3)]));
  assert.deepEqual(replies[0].target, { jid: jid(3), name: undefined }, 'a menção chega ao serviço');
  assert.match(replies.at(-1), /Lobo 3 foi removido do clã Lua/);
  replies.length = 0;
  await respond({ type: 'clan-update', action: 'sair', clan: { name: 'Lua' }, newLeader: jid(2), newLeaderName: 'Lobo 2', dissolved: false })(ctx('sair'));
  assert.match(replies.at(-1), /Você saiu do clã Lua/); assert.match(replies.at(-1), /Novo líder: Lobo 2/); assert.match(replies.at(-1), /24 h/);
  await respond({ type: 'clan-update', action: 'sair', clan: { name: 'Lua' }, newLeader: null, dissolved: true })(ctx('sair'));
  assert.match(replies.at(-1), /foi desfeito/);
  await respond({ type: 'clan-update', action: 'lider', clan: { name: 'Lua' }, targetName: 'Lobo 2' })(ctx('lider @x', [jid(2)]));
  assert.match(replies.at(-1), /Lobo 2 agora lidera o clã Lua/);
});

// ── Alianças ──────────────────────────────────────────────────────────────────────────────────────
function alliedWorld() {
  const { game, players } = world(6);
  createClan(game, players[1], 'Lua', NOW); joinClan(game, players[2], 'Lua', NOW);
  createClan(game, players[3], 'Sol', NOW); joinClan(game, players[4], 'Sol', NOW);
  createClan(game, players[5], 'Neve', NOW);
  return { game, players };
}
const fixed = () => 0.5;

test('aliança: só o líder propõe e aceita; o pacto é recíproco e aparece no perfil', () => {
  const { game, players } = alliedWorld();
  assert.throws(() => proposeAlliance(game, players[2], 'Sol', NOW), error => error.code === 'CLAN_LEADER');
  assert.throws(() => proposeAlliance(game, players[1], 'Lua', NOW), error => error.code === 'ALLIANCE_SELF');
  assert.throws(() => proposeAlliance(game, players[1], 'Ninguém', NOW), error => error.code === 'CLAN_UNKNOWN');
  const sent = proposeAlliance(game, players[1], 'Sol', NOW);
  assert.deepEqual([sent.action, sent.target.name, sent.expiresIn], ['proposta', 'Sol', ALLIANCE.proposalTtl]);
  assert.equal(allianceStatus(game, players[1], NOW + 1).sent.name, 'Sol');
  assert.equal(allianceStatus(game, players[3], NOW + 1).invites[0].name, 'Lua');
  assert.throws(() => acceptAlliance(game, players[4], 'Lua', NOW + 1), error => error.code === 'CLAN_LEADER');
  const formed = acceptAlliance(game, players[3], 'Lua', NOW + 2);
  assert.deepEqual([formed.action, formed.clan.name, formed.ally.name], ['formada', 'Sol', 'Lua']);
  assert.equal(allyOf(game, game.clans[key('Lua')]).name, 'Sol');
  assert.equal(allyOf(game, game.clans[key('Sol')]).name, 'Lua');
  assert.equal(clanProfile(game, players[2]).allyName, 'Sol');
  assert.equal(allianceStatus(game, players[4], NOW + 3).leader, false);
  // Uma aliança por vez, dos dois lados.
  assert.throws(() => proposeAlliance(game, players[1], 'Neve', NOW + 3), error => error.code === 'ALLIANCE_TAKEN');
  assert.throws(() => proposeAlliance(game, players[5], 'Lua', NOW + 3), /Lua já tem uma aliança/);
  // Nenhuma moeda muda com a aliança.
  assert.deepEqual([1, 3, 5].map(n => players[n].coins), [700, 700, 700]);
});

test('aliança: proposta expira em 24 h, pode ser recusada e a mútua forma o pacto na hora', () => {
  const { game, players } = alliedWorld();
  proposeAlliance(game, players[1], 'Sol', NOW);
  assert.throws(() => acceptAlliance(game, players[3], 'Lua', NOW + ALLIANCE.proposalTtl), error => error.code === 'ALLIANCE_NO_INVITE');
  proposeAlliance(game, players[1], 'Sol', NOW + DAY + 1);
  assert.equal(refuseAlliance(game, players[3], 'Lua', NOW + DAY + 2).action, 'recusada');
  assert.throws(() => acceptAlliance(game, players[3], 'Lua', NOW + DAY + 3), error => error.code === 'ALLIANCE_NO_INVITE');
  // Nova proposta substitui a anterior.
  proposeAlliance(game, players[1], 'Sol', NOW + DAY + 4);
  proposeAlliance(game, players[1], 'Neve', NOW + DAY + 5);
  assert.equal(allianceStatus(game, players[3], NOW + DAY + 6).invites.length, 0);
  // Neve também propõe a Lua: as duas quiseram, a aliança se forma.
  const mutual = proposeAlliance(game, players[5], 'Lua', NOW + DAY + 7);
  assert.equal(mutual.action, 'formada');
  assert.equal(allyOf(game, game.clans[key('Neve')]).name, 'Lua');
});

test('aliança na guerra: aliados não se atacam, reforçam um ao outro; romper dá trégua e espera', () => {
  const { game, players } = alliedWorld();
  const war = ensureWar(game, NOW);
  war.territories.vale.owner = key('Sol'); war.territories.vale.defense = 50;
  proposeAlliance(game, players[1], 'Sol', NOW); acceptAlliance(game, players[3], 'Lua', NOW);
  assert.throws(() => attackTerritory(game, players[2], 'vale', { now: NOW + 1, rng: fixed }), error => error.code === 'WAR_ALLY');
  const helped = reinforceTerritory(game, players[2], 'vale', { now: NOW + 2, rng: fixed });
  assert.equal(helped.ally, 'Sol'); assert.ok(helped.after > 50);
  assert.equal(war.scores[key('Lua')].reinforced, helped.amount, 'os pontos vão para quem reforçou');
  assert.match(warText(helped).replace(/[*_`]/g, ''), /da alcateia aliada Sol/);
  const map = warCommand(game, players[1], { args: [] }, { now: NOW + 3, rng: fixed });
  assert.equal(map.ally, 'Sol'); assert.equal(map.territories[0].allied, true);
  assert.match(warText(map).replace(/[*_`]/g, ''), /🤝 Sol/);
  assert.match(warText({ view: 'rules' }), /aliadas/);
  // Quem não é aliado continua podendo atacar.
  assert.equal(attackTerritory(game, players[5], 'vale', { now: NOW + 4, rng: fixed }).type, 'war');

  const broken = breakAlliance(game, players[3], NOW + HOUR);
  assert.deepEqual([broken.action, broken.ally.name], ['rompida', 'Lua']);
  assert.equal(allyOf(game, game.clans[key('Lua')]), null);
  assert.throws(() => attackTerritory(game, players[2], 'vale', { now: NOW + 2 * HOUR, rng: fixed }), error => error.code === 'WAR_TRUCE');
  assert.throws(() => reinforceTerritory(game, players[2], 'vale', { now: NOW + 2 * HOUR, rng: fixed }), error => error.code === 'WAR_NOT_OWN');
  assert.equal(attackTerritory(game, players[2], 'vale', { now: NOW + HOUR + ALLIANCE.truce, rng: fixed }).type, 'war', 'depois da trégua, podem se atacar');
  assert.throws(() => proposeAlliance(game, players[1], 'Neve', NOW + 3 * HOUR), error => error.code === 'ALLIANCE_WAIT');
  assert.throws(() => proposeAlliance(game, players[5], 'Sol', NOW + 3 * HOUR), /Sol rompeu/);
  assert.equal(proposeAlliance(game, players[1], 'Neve', NOW + HOUR + ALLIANCE.wait).action, 'proposta');
  assert.throws(() => breakAlliance(game, players[5], NOW + HOUR + ALLIANCE.wait), error => error.code === 'ALLIANCE_NONE');
});

test('aliança acaba quando um dos clãs é desfeito', () => {
  const { game, players } = alliedWorld();
  proposeAlliance(game, players[5], 'Lua', NOW); acceptAlliance(game, players[1], 'Neve', NOW + 1);
  assert.throws(() => proposeAlliance(game, players[3], 'Neve', NOW + 2), error => error.code === 'ALLIANCE_TAKEN');
  leaveClan(game, players[5], NOW + 4);
  assert.equal(Object.hasOwn(game.clans, key('Neve')), false);
  assert.equal(game.clans[key('Lua')].ally, undefined);
  assert.equal(allianceStatus(game, players[1], NOW + 5).ally, null);
});

test('!clan alianca pelo serviço e pelas mensagens do WhatsApp', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-alliance-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const store = new Store(path.join(directory, 'db.json'));
  const CHAT = '120363000000000002@g.us';
  let now = NOW;
  const service = new GameService({ store: store.scoped(CHAT), now: () => now });
  const run = (n, text) => {
    now += 2000;
    const [command, ...args] = text.split(/\s+/);
    return service.execute({ command, args, argText: args.join(' '), actor: { jid: jid(n), name: `Lobo ${n}` }, chatId: CHAT, now });
  };
  for (const n of [1, 2, 3]) { await run(n, 'perfil'); store.data.games[CHAT].players[jid(n)].coins = 1000; }
  await run(1, 'clan criar Lua'); await run(2, 'clan criar Sol Nascente'); await run(3, 'clan entrar Lua');
  const proposal = await run(1, 'clan aliança propor Sol Nascente');
  assert.deepEqual([proposal.type, proposal.action, proposal.target.name], ['clan-alliance', 'proposta', 'Sol Nascente']);
  assert.equal((await run(3, 'clan alianca aceitar Lua')).code, 'CLAN_LEADER', 'só o líder aceita');
  assert.equal((await run(2, 'clan alianca aceitar Lua')).action, 'formada');
  const status = await run(3, 'clan alianca');
  assert.deepEqual([status.action, status.ally.name, status.leader], ['status', 'Sol Nascente', false]);
  assert.equal((await run(1, 'clan alianca romper agora')).message, 'Use !clan alianca romper.');
  assert.match((await run(1, 'clan alianca dançar')).message, /!clan alianca propor Nome/);
  assert.equal((await run(1, 'clan alianca romper')).action, 'rompida');
  const games = store.data.games[CHAT];
  assert.equal(games.clans[key('Lua')].truce.with, key('Sol Nascente'));

  const replies = [];
  const respond = response => createGameCommandHandler({ service: { execute: async () => response }, backupManager: {}, now: () => NOW });
  const ctx = input => ({ command: 'clan', args: input.split(' '), argText: input, sender: jid(1), senderPhone: jid(1), displayName: 'Lobo 1', chatId: CHAT, isGroup: true,
    config: { prefix: '!' }, msg: { message: { conversation: '!clan ' + input } },
    reply: async text => replies.push(text.replace(/[*_`]/g, '')), resolveMember: async value => ({ jid: value, phoneNumber: value, inGroup: true }) });
  await respond(proposal)(ctx('alianca propor Sol Nascente'));
  assert.match(replies.at(-1), /Lua propôs aliança a Sol Nascente/); assert.match(replies.at(-1), /!clan alianca aceitar Lua/);
  await respond({ type: 'clan-alliance', action: 'formada', clan: { name: 'Sol Nascente' }, ally: { name: 'Lua' } })(ctx('alianca aceitar Lua'));
  assert.match(replies.at(-1), /Sol Nascente e Lua agora são aliadas/); assert.match(replies.at(-1), /cada alcateia pontua por si/);
  await respond({ type: 'clan-alliance', action: 'rompida', clan: { name: 'Lua' }, ally: { name: 'Sol Nascente' }, truce: ALLIANCE.truce, wait: ALLIANCE.wait })(ctx('alianca romper'));
  assert.match(replies.at(-1), /Trégua de/); assert.match(replies.at(-1), /nova aliança/);
  await respond(status)(ctx('alianca'));
  assert.match(replies.at(-1), /Lua é aliada de Sol Nascente/); assert.match(replies.at(-1), /Só o líder/);
  await respond({ type: 'clan', clan: { ...games.clans[key('Lua')], allyName: null, members: [jid(1)] }, rank: 1 })(ctx('perfil'));
  assert.match(replies.at(-1), /Aliança: nenhuma/);
});
