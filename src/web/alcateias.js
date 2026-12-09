'use strict';
// Alcateias, clãs e territórios no painel.
//   Leitura: o estado do jogo de um grupo (clãs, jogadores, guerra e territórios, últimas batalhas), vindo do próprio módulo
//            pelo plugin (plugins/alcateia-rp.panelRead), que entrega uma CÓPIA. O painel nunca abre o JSON do jogo nem a
//            tabela universal_game_states: o estado oficial é o que o módulo devolve.
//   Escrita: apenas ban, unban e resetcooldown de um jogador, pelo MESMO GameService.admin do !admin (plugin.panelAdmin),
//            dentro da transação do grupo. Moedas e lobos não são alterados aqui (a emissão de WoK está na aba Economia).
// Não há ação sobre clãs ou territórios: o módulo só as permite ao líder/jogador dentro do jogo (não existe operação de
// administração para isso), então o painel mostra e não oferece botão que não teria serviço oficial por trás.

const crypto = require('node:crypto');
const { maskPhone } = require('./audit');
const { PanelError } = require('./errors');

const TOP = 20;            // jogadores no ranking e banidos listados
const MAX_CLANS = 30;
const BATTLES = 10;
const HISTORY = 4;
const ACTIONS = ['ban', 'unban', 'resetcooldown'];

const sha = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const opaquePlayer = (group, jid) => sha(`alcateia|${group}|${jid}`).slice(0, 16);
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, max);
const count = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const masked = (jid) => (jid ? maskPhone(String(jid)) : null);
const COOLDOWNS = (player) => [player.lastTraining ?? null, player.normalTrainingAt ?? null, player.lastBattle ?? null, player.lastEvent ?? null,
  player.rp?.lastWork ?? null, player.rp?.lastJobAction ?? null, player.rp?.jailedUntil ?? null];

function createAlcateias({ db, checkGroup, source = null } = {}) {
  if (!db || typeof checkGroup !== 'function') throw new TypeError('db e checkGroup são obrigatórios');
  const plugin = () => require('../../plugins/alcateia-rp');
  const reader = source?.read || ((chat, project) => plugin().panelRead(chat, project));
  const admin = source?.admin || ((chat, request) => plugin().panelAdmin(chat, request));

  const playerView = (group, player, game) => {
    const clan = player.clan && Object.hasOwn(game.clans || {}, player.clan) ? game.clans[player.clan] : null;
    return { id: opaquePlayer(group, player.jid), name: clean(player.name, 40) || null, who: masked(player.jid), wins: count(player.wins), losses: count(player.losses), draws: count(player.draws),
      hp: count(player.hp), wolves: count(player.wolves), coins: count(player.coins), clan: clan ? clean(clan.name, 40) : null, banned: Boolean(player.banned) };
  };

  function warView(game, modules) {
    const war = game.war;
    if (!war || war.version !== 1) return { opened: false };
    if (!war.territories || !war.scores || !war.ai) return { opened: true, incomplete: true };
    const ownerOf = (key) => {
      if (!key) return null;
      if (key === modules.AI_KEY) return { name: modules.AI_NAME, ai: true };
      return Object.hasOwn(game.clans, key) ? { name: clean(game.clans[key].name, 40), ai: false } : null;
    };
    const bounds = modules.weekBounds(war.weekId);
    let board = [];
    try { board = modules.ranking(game, war).map(e => ({ position: e.position, name: clean(e.name, 40), ai: Boolean(e.ai), points: count(e.points), conquests: count(e.conquests), damage: count(e.damage), territories: count(e.territories) })); } catch { board = []; }
    return {
      opened: true, announce: war.announce !== false, weekId: war.weekId, start: bounds.start, end: bounds.end,
      territories: modules.TERRITORIES.map(t => ({ id: t.id, name: t.name, emoji: t.emoji, defense: count(war.territories[t.id]?.defense), owner: ownerOf(war.territories[t.id]?.owner) })),
      ranking: board,
      history: (Array.isArray(war.history) ? war.history : []).slice(0, HISTORY).map(h => ({ weekId: h.weekId, closedAt: h.closedAt,
        podium: (h.podium || []).map(p => ({ position: p.position, name: clean(p.name, 40), points: count(p.points), conquests: count(p.conquests), territories: count(p.territories), prize: count(p.prize), awarded: count(p.awarded) })) })),
    };
  }

  function shape(group, game, modules) {
    if (!game) return { jid: group, hasGame: false };
    const players = Object.values(game.players || {});
    const clans = modules.rankClans(game).slice(0, MAX_CLANS).map((clan, index) => {
      const members = clan.members.map(jid => (Object.hasOwn(game.players, jid) ? game.players[jid] : { jid, name: null, banned: false }));
      return { rank: index + 1, key: clean(clan.key, 40), name: clean(clan.name, 40), wins: count(clan.wins), losses: count(clan.losses), coins: count(clan.coins), createdAt: clan.createdAt ?? null,
        titles: count(clan.warTitles), podiums: count(clan.warPodiums), members: clan.members.length,
        leader: Object.hasOwn(game.players, clan.leader) ? { name: clean(game.players[clan.leader].name, 40) || null, who: masked(clan.leader) } : { name: null, who: masked(clan.leader) },
        roster: members.map(p => ({ name: clean(p.name, 40) || null, who: masked(p.jid), leader: p.jid === clan.leader, banned: Boolean(p.banned) })) };
    });
    return {
      jid: group, hasGame: true,
      stats: { players: players.length, banned: players.filter(p => p.banned).length, clans: Object.keys(game.clans || {}).length, battles: Array.isArray(game.battles) ? game.battles.length : 0, families: Object.keys(game.rp?.families || {}).length },
      clans,
      ranking: modules.rankPlayers(game).slice(0, TOP).map((p, i) => ({ position: i + 1, ...playerView(group, p, game) })),
      banned: players.filter(p => p.banned).slice(0, TOP).map(p => playerView(group, p, game)),
      war: warView(game, modules),
      battles: (Array.isArray(game.battles) ? game.battles : []).slice(-BATTLES).reverse().map(b => ({ at: b.at ?? null, mode: clean(b.mode, 20), outcome: clean(b.outcome, 20),
        attacker: { name: clean(b.attacker?.name, 40) || null, who: masked(b.attacker?.jid), coinChange: count(b.attacker?.coinChange) },
        defender: { name: clean(b.defender?.name, 40) || null, who: masked(b.defender?.jid), coinChange: count(b.defender?.coinChange) } })),
    };
  }

  // ───────── leituras ─────────
  function overview(rawJid) {
    const jid = checkGroup(rawJid);
    return reader(jid, (game, modules) => shape(jid, game, modules));
  }

  // Todos os grupos conhecidos do painel, com o resumo do jogo de cada um (grupo sem jogo aparece com zeros).
  async function summary() {
    const groups = db.prepare('SELECT jid,name FROM groups ORDER BY name LIMIT 500').all();
    const games = await reader(null, (all) => all || {});
    const rows = groups.map(g => {
      const game = Object.hasOwn(games, g.jid) ? games[g.jid] : null;
      const war = game?.war && game.war.version === 1 ? game.war : null;
      return { jid: g.jid, name: clean(g.name, 80) || 'Grupo', hasGame: Boolean(game), players: game ? Object.keys(game.players || {}).length : 0, clans: game ? Object.keys(game.clans || {}).length : 0,
        banned: game ? Object.values(game.players || {}).filter(p => p.banned).length : 0, warOpened: Boolean(war) };
    });
    return { totals: { groups: rows.length, withGame: rows.filter(r => r.hasGame).length, players: rows.reduce((n, r) => n + r.players, 0), clans: rows.reduce((n, r) => n + r.clans, 0) }, groups: rows };
  }

  // ───────── domínio "alcateias" (jogador) ─────────
  const findPlayer = (jid, wanted) => reader(jid, (game) => {
    if (!game) return null;
    const player = Object.values(game.players || {}).find(p => opaquePlayer(jid, p.jid) === wanted);
    return player ? { jid: player.jid, name: clean(player.name, 40) || null, banned: Boolean(player.banned), cooldowns: COOLDOWNS(player) } : null;
  });

  const alcateias_domain = {
    async prepare(body) {
      const jid = checkGroup(body.jid);
      if (!ACTIONS.includes(body.action)) throw new PanelError(400, 'pedido_invalido', 'Pedido inválido.');
      const wanted = typeof body.player === 'string' && /^[a-f0-9]{16}$/.test(body.player) ? body.player : null;
      const found = wanted ? await findPlayer(jid, wanted) : null;
      if (!found) throw new PanelError(404, 'jogador_inexistente', 'Esse jogador não tem perfil na alcateia deste grupo.');
      const who = `${found.name || 'Jogador'} — ${masked(found.jid)}`;
      const lines = [`Jogador: ${who}`];
      const warnings = [];
      if (body.action === 'ban') {
        if (found.banned) throw new PanelError(422, 'ja_banido', 'Esse jogador já está banido do jogo.');
        lines.push('Depois: banido do jogo (não usa os comandos da alcateia; fora dos rankings).');
        warnings.push('Convites de RP pendentes dele são cancelados. Saldo de WoK, lobos e clã ficam como estão. Dá para reverter com “Desbanir”.');
      } else if (body.action === 'unban') {
        if (!found.banned) throw new PanelError(422, 'nao_banido', 'Esse jogador não está banido do jogo.');
        lines.push('Depois: volta a poder jogar.');
      } else {
        lines.push('Zera os tempos de espera de treino, batalha, evento e das ações de RP (trabalho e prisão).');
        warnings.push('Não muda saldo, lobos nem HP.');
      }
      const title = { ban: 'Banir jogador do jogo', unban: 'Desbanir jogador do jogo', resetcooldown: 'Zerar tempos de espera do jogador' }[body.action];
      return { plan: { jid, action: body.action, player: found.jid, name: found.name, wanted }, fingerprint: JSON.stringify([found.banned, found.cooldowns]), summary: { title, lines, warnings } };
    },
    async fingerprint(plan) {
      const found = await findPlayer(plan.jid, plan.wanted);
      return JSON.stringify(found ? [found.banned, found.cooldowns] : null);
    },
    async execute(plan, { phone }) {
      const actor = `${String(phone).split('#')[0]}@s.whatsapp.net`;
      const done = await admin(plan.jid, { actor, action: plan.action, number: plan.player.split('@')[0] });
      return { banned: Boolean(done?.banned) };
    },
    audit: (plan) => ({ area: 'alcateias', action: `player.${plan.action}`, group: plan.jid, who: masked(plan.player) }),
  };

  return { overview, summary, domains: { alcateias: alcateias_domain }, opaquePlayer };
}

module.exports = { createAlcateias, ACTIONS };
