'use strict';
const { frameNotice, clean } = require('../menus/render');
const { resolveActor } = require('../activations/access');
const { brt, parseReminder, nextCron, scheduler } = require('../scheduler/service');
const { dateParts } = require('../config/expansion');
const DAY = 86400000;
const PROFILES = {
  jogos: ['xp', 'level'],
  rp: ['bemvindo', 'xp', 'level'],
  moderacao: ['antispam', 'antiflood', 'antilinkgrupo'],
};
const ROUTES = ['floresta', 'montanha', 'ruinas'];

function database() {
  return require('../utils/database').db[Symbol.for('lobo.rawDatabase')];
}
function invalid(message) {
  throw Object.assign(Error(message), { code: 'COMMUNITY_INPUT' });
}
function player(ctx, actor) {
  return actor.phone ? actor.phone : ctx.sender;
}
function monday(at) {
  const { day, weekday } = dateParts(at, { timezone: 'America/Sao_Paulo' });
  return Date.parse(day + 'T00:00:00-03:00') - ((weekday + 6) % 7) * DAY;
}
function reply(sock, ctx, title, lines) {
  return sock.sendMessage(ctx.jid, { text: frameNotice(title, lines) }, { quoted: ctx.msg });
}
async function manage(sock, ctx) {
  const actor = await resolveActor(sock, ctx);
  if (!actor.owner && !actor.admin && !(actor.securityLevel >= 2)) invalid('Ação reservada à administração do grupo.');
  return actor;
}
function quantity(value, min, max) {
  const number = /^\d+$/.test(value || '') ? Number(value) : NaN;
  if (!Number.isInteger(number) || number < min || number > max) invalid(`Informe um inteiro de ${min} a ${max}.`);
  return number;
}
async function profile(sock, ctx, p) {
  const actor = await manage(sock, ctx);
  const [name, action, confirmation] = ctx.args;
  if (!Object.hasOwn(PROFILES, name)) return [
    ...Object.entries(PROFILES).map(([key, list]) => `${key} • ${list.join(', ')}`),
    `Prévia: ${p}perfilgrupo jogos`,
  ];
  const { manager } = require('../activations/manager');
  const pending = manager.getGroupFeatures(ctx.jid).filter(item => PROFILES[name].includes(item.id) && !item.enabled);
  if (!pending.length) return ['Todos os recursos deste perfil já estão ativos.'];
  const signature = require('node:crypto').createHash('sha256')
    .update(JSON.stringify([ctx.jid, player(ctx, actor), name, pending.map(item => item.id)])).digest('hex').slice(0, 12);
  if (action !== 'confirmar' || confirmation !== signature || ctx.args.length !== 3) return [
    ...pending.map(item => `${item.name} • desativado → ativado`),
    ...(pending.some(item => item.botAdminRequired) && !actor.botAdmin ? ['O bot precisa ser administrador para aplicar este perfil.'] : []),
    `Confirmar: ${p}perfilgrupo ${name} confirmar ${signature}`,
  ];
  try {
    const result = await manager.set(ctx.jid, pending.map(item => item.id), true, { actor, botAdmin: actor.botAdmin });
    return [`Perfil aplicado. Recursos ativados: ${result.changed.map(item => item.name).join(', ') || 'nenhum'}.`];
  } catch (error) {
    invalid(error.code ? 'A configuração do grupo não pôde ser salva.' : error.message);
  }
}
function tutorial(ctx, p) {
  const db = database();
  const at = Date.now();
  db.prepare('INSERT OR IGNORE INTO community_tutorial VALUES(?,?,?)').run(ctx.jid, ctx.sender, at);
  const start = db.prepare('SELECT starts FROM community_tutorial WHERE chat=? AND player=?').get(ctx.jid, ctx.sender).starts;
  const mission = db.prepare('SELECT 1 FROM mission_claims WHERE chat_jid=? AND user_jid=? AND claimed_at>=? LIMIT 1').get(ctx.jid, ctx.sender, start);
  return [
    mission ? '✅ Primeira missão resgatada.' : `1. Use ${p}missoes para escolher um objetivo. Jogue e resgate com ${p}missoes resgatar ID.`,
    `2. Consulte seus WOK com ${p}saldo e explore os itens em ${p}rploja.`,
    `3. Abra ${p}alcateia menu para conhecer as alcateias. Use ${p}start para criar seu perfil e ${p}clan para ver as opções de clã.`,
    `Volte com ${p}comecar para acompanhar a primeira missão.`,
  ];
}
function diagnostics(sock) {
  const check = callback => {
    try { return callback() ? 'OK' : 'indisponível'; }
    catch { return 'indisponível'; }
  };
  const sqlite = check(() => database().prepare('SELECT 1 AS ok').get().ok === 1);
  const ffmpeg = check(() => {
    require('node:fs').accessSync(require('@ffmpeg-installer/ffmpeg').path, require('node:fs').constants.X_OK);
    return true;
  });
  const connection = sock.ws?.isOpen === true ? 'conectado' : sock.ws?.isOpen === false ? 'fechado' : 'comando recebido';
  return [
    `Versão: ${require('../../package.json').version} • Node ${process.versions.node}`,
    `WhatsApp: ${connection} • Processo ativo há ${Math.floor(process.uptime())} s`,
    `Última falha de conexão neste processo: ${require('../connection/status').last() || 'nenhuma registrada'}`,
    `SQLite: ${sqlite} • FFmpeg: ${ffmpeg}`,
  ];
}
async function moderation(sock, ctx) {
  const actor = await resolveActor(sock, ctx);
  if (!actor.owner && !(actor.securityLevel >= 2)) invalid('Resumo disponível para administradores autorizados e donos.');
  const limit = ctx.args[0] ? quantity(ctx.args[0], 1, 20) : 10;
  const rows = require('../security/groups/service').security().store.audits(ctx.jid, { limit });
  return rows.length ? rows.map(row => {
    const short = value => /^\d+@/.test(value || '') ? '…' + value.split('@')[0].slice(-4) : 'não registrado';
    return `${brt(row.created_at)} • ${clean(row.action)} • autor ${short(row.actor_jid)} • alvo ${short(row.target_jid)} • ${clean(row.result)}`;
  }) : ['Nenhuma ação registrada no histórico deste grupo.'];
}
function occurrence(night, at) {
  if (!night.cron || at <= night.starts) return night.starts;
  return nextCron(night.cron, at - 1);
}
async function night(sock, ctx, p) {
  const [action, id] = ctx.args;
  const db = database(), at = Date.now();
  const chat = ctx.jid;
  if (action === 'marcar' || action === 'semanal') {
    const actor = await manage(sock, ctx);
    const name = 'Noite da Alcateia';
    const parsed = parseReminder(ctx.args.slice(1).join(' ') + ' ' + name, at);
    if (parsed.at - at < 16 * 60000 || parsed.at - at > 90 * DAY || parsed.text !== name)
      invalid('Informe somente uma data e hora entre 16 minutos e 90 dias no futuro.');
    const local = new Date(parsed.at - 3 * 3600000);
    const cron = action === 'semanal' ? `${local.getUTCMinutes()} ${local.getUTCHours()} * * ${local.getUTCDay()}` : null;
    if (cron && nextCron(cron, at) !== parsed.at) invalid('Para repetir semanalmente, informe a primeira data nos próximos 7 dias.');
    const nightId = db.transaction(() => {
      const item = db.prepare('INSERT INTO community_nights(chat,starts,reminder,cron) VALUES(?,?,0,?)').run(chat, parsed.at, cron).lastInsertRowid;
      const text = `🐺 Noite da Alcateia #${item} em 15 minutos! Veja as inscrições com ${p}noitedaalcateia.`;
      const reminderAt = parsed.at - 15 * 60000;
      const localReminder = new Date(reminderAt - 3 * 3600000);
      const reminderCron = cron ? `${localReminder.getUTCMinutes()} ${localReminder.getUTCHours()} * * ${localReminder.getUTCDay()}` : null;
      if (reminderCron && nextCron(reminderCron, at) !== reminderAt) invalid('O primeiro lembrete semanal precisa cair nos próximos 7 dias.');
      const reminder = scheduler().add({ chat, kind: cron ? 'mensagem' : 'lembrete', at: reminderAt, cron: reminderCron, text, createdBy: player(ctx, actor) });
      db.prepare('UPDATE community_nights SET reminder=? WHERE id=?').run(reminder.id, item);
      return item;
    })();
    return [`Evento #${nightId} • ${brt(parsed.at)} • lembrete 15 minutos antes.`, `Inscrições: ${p}noitedaalcateia entrar ${nightId}`];
  }
  if (!action) {
    const entries = db.prepare('SELECT * FROM community_nights WHERE chat=? AND cancelled=0 AND (cron IS NOT NULL OR starts>=?)').all(chat, at)
      .map(row => ({ ...row, next: occurrence(row, at) })).sort((a, b) => a.next - b.next).slice(0, 10);
    return [...entries.map(row => `#${row.id} • ${brt(row.next)}${row.cron ? ' • semanal' : ''} • ${db.prepare('SELECT count(*) AS n FROM community_signups WHERE night=? AND starts=?').get(row.id, row.next).n} inscrito(s)`),
      `${p}noitedaalcateia marcar às 20:00 | semanal 10/12 20:00 | entrar ID | sair ID | cancelar ID`];
  }
  if (!['entrar', 'sair', 'cancelar'].includes(action) || ctx.args.length !== 2) invalid(`Use ${p}noitedaalcateia para ver as opções.`);
  const row = db.prepare('SELECT * FROM community_nights WHERE chat=? AND id=? AND cancelled=0').get(chat, quantity(id, 1, Number.MAX_SAFE_INTEGER));
  if (!row || (!row.cron && row.starts <= at)) invalid('Evento ativo não encontrado neste grupo.');
  if (action === 'cancelar') {
    await manage(sock, ctx);
    db.transaction(() => {
      if (scheduler().list(chat).some(item => item.id === row.reminder)) scheduler().cancel(chat, row.reminder, { canManage: true });
      db.prepare('UPDATE community_nights SET cancelled=1 WHERE id=?').run(row.id);
    })();
    return [`Evento #${row.id} cancelado.`];
  }
  const next = occurrence(row, Date.now());
  const actor = await resolveActor(sock, ctx);
  const jid = player(ctx, actor);
  if (action === 'entrar') db.prepare('INSERT OR IGNORE INTO community_signups VALUES(?,?,?)').run(row.id, next, jid);
  else db.prepare('DELETE FROM community_signups WHERE night=? AND starts=? AND player=?').run(row.id, next, jid);
  return [`${action === 'entrar' ? 'Inscrição ativa' : 'Inscrição removida'} para #${row.id} • ${brt(next)}.`, `No horário combinado, o anfitrião pode abrir ${p}menu alcateia para organizar as atividades.`];
}
async function expedition(sock, ctx, p) {
  const db = database(), start = monday(Date.now()), chat = ctx.jid;
  const previous = new Date(start - 7 * DAY).toISOString().slice(0, 10);
  const week = new Date(start).toISOString().slice(0, 10);
  const [action, route] = ctx.args;
  const voteEnd = start + 2 * DAY;
  const ranking = key => db.prepare('SELECT route,count(*) AS n FROM community_expedition_votes WHERE chat=? AND week=? GROUP BY route ORDER BY n DESC,route LIMIT 1').get(chat, key);
  const contribution = (from, to) => db.prepare('SELECT user_jid,count(*) AS n FROM mission_claims WHERE chat_jid=? AND claimed_at>=? AND claimed_at<? GROUP BY user_jid').all(chat, from, to);
  const goal = selected => ({ floresta: 5, montanha: 8, ruinas: 10 })[selected] || 5;
  const actor = action ? await resolveActor(sock, ctx) : null;
  if (actor && (!actor.phone || !actor.phone.endsWith('@s.whatsapp.net')))
    invalid('Confirme sua identidade de WhatsApp para votar ou resgatar.');
  const jid = actor?.phone;
  if (action === 'votar' && ROUTES.includes(route) && ctx.args.length === 2) {
    if (Date.now() >= voteEnd) invalid('A votação encerra na quarta-feira, à meia-noite de Brasília.');
    db.prepare('INSERT INTO community_expedition_votes VALUES(?,?,?,?) ON CONFLICT(chat,week,player) DO UPDATE SET route=excluded.route').run(chat, week, jid, route);
    return [`Voto registrado para ${route}. Você pode alterá-lo até quarta-feira.`];
  }
  if (action === 'resgatar' && ctx.args.length === 1) {
    const rows = contribution(start - 5 * DAY, start);
    const selected = ranking(previous)?.route || 'floresta';
    const aliases = db.prepare('SELECT user_jid FROM universal_wallet_aliases WHERE chat_jid=? AND wallet_jid=(SELECT wallet_jid FROM universal_wallet_aliases WHERE chat_jid=? AND user_jid=?)').all(chat, chat, jid);
    const identities = new Set([jid, ctx.sender, ...aliases.map(row => row.user_jid)]);
    if (!rows.some(row => identities.has(row.user_jid)) || rows.reduce((sum, row) => sum + row.n, 0) < goal(selected))
      invalid('Resgate disponível a quem contribuiu com o objetivo concluído na semana passada.');
    const reward = goal(selected) * 10;
    return db.transaction(() => {
      if (!db.prepare('INSERT OR IGNORE INTO community_expedition_rewards VALUES(?,?,?)').run(chat, previous, jid).changes)
        return ['Você já recebeu esta recompensa.'];
      const api = require('../utils/database');
      const credit = require('../isolation/context').run(chat, () => {
        if (!api.getUser(jid)) api.upsertUser(jid, '');
        if (!Number.isSafeInteger(api.getUser(jid)?.gold + reward)) invalid('Limite da carteira atingido.');
        return api.db.prepare('UPDATE users SET gold=gold+? WHERE jid=?').run(reward, jid);
      });
      if (credit.changes !== 1) invalid('Carteira indisponível.');
      return [`Você recebeu ${reward} WOK pela expedição da semana passada.`];
    })();
  }
  if (action) invalid(`Use ${p}expedicaocoop votar floresta ou ${p}expedicaocoop resgatar.`);
  const selected = ranking(week)?.route || 'floresta';
  const total = contribution(voteEnd, start + 7 * DAY).reduce((sum, row) => sum + row.n, 0);
  return [
    `${Date.now() < voteEnd ? 'Rota na liderança' : 'Rota da semana'}: ${selected} • ${total}/${goal(selected)} missões resgatadas`,
    `Votação até quarta-feira: ${p}expedicaocoop votar floresta|montanha|ruinas. Empates seguem ordem alfabética.`,
    `Resgates de missões de quarta a domingo contam. Na semana seguinte, participantes podem usar ${p}expedicaocoop resgatar uma vez.`,
  ];
}
async function season(sock, ctx, p) {
  const db = database(), at = Date.now(), chat = ctx.jid;
  const [action, arg] = ctx.args;
  const latest = db.prepare('SELECT * FROM community_seasons WHERE chat=? ORDER BY id DESC LIMIT 1');
  if (action === 'abrir' && ctx.args.length === 2) {
    await manage(sock, ctx);
    const days = quantity(arg, 7, 90);
    db.transaction(() => {
      if (latest.get(chat)?.ends > at) invalid('Este grupo já tem uma temporada ativa.');
      db.prepare('INSERT INTO community_seasons(chat,starts,ends) VALUES(?,?,?)').run(chat, at, at + DAY * days);
    })();
  } else if (action && (action !== 'historico' || ctx.args.length !== 2)) invalid(`Use ${p}temporadagrupo [abrir dias | historico ID].`);
  const item = action === 'historico'
    ? db.prepare('SELECT * FROM community_seasons WHERE chat=? AND id=?').get(chat, quantity(arg, 1, Number.MAX_SAFE_INTEGER))
    : latest.get(chat);
  if (!item) return [`Nenhuma temporada encontrada. Administradores podem abrir com ${p}temporadagrupo abrir 30.`];
  const ranking = db.prepare(`
    SELECT player,sum(points) AS score FROM (
      SELECT user_jid AS player,10 AS points FROM mission_claims WHERE chat_jid=@chat AND claimed_at>=@starts AND claimed_at<@ends
      UNION ALL
      SELECT user_jid AS player,1+4*won AS points FROM phase1_arcade_results WHERE chat_jid=@chat AND at>=@starts AND at<@ends
    ) GROUP BY player ORDER BY score DESC,player LIMIT 10
  `).all({ chat, starts: item.starts, ends: item.ends });
  return [
    `Temporada #${item.id} • ${item.ends <= at ? 'encerrada' : 'ativa'} • ${brt(item.starts)} a ${brt(item.ends)}`,
    'Missão resgatada: 10 pontos. Partida de arcade: 1 ponto, mais 4 por vitória.',
    ...ranking.map((row, index) => `${index + 1}. …${row.player.split('@')[0].slice(-4)} • ${row.score} pts${item.ends <= at && index < 3 ? ' • ' + ['Guardião da Temporada', 'Veterano da Matilha', 'Destaque Lunar'][index] : ''}`),
    ...(ranking.length ? [] : ['Sem pontos registrados.']),
  ];
}
function register(r) {
  for (const [name, category, title, usage, handler] of [
    ['perfilgrupo', 'adm', 'Perfis de configuração', 'perfilgrupo [jogos|rp|moderacao]', profile],
    ['comecar', 'jogos', 'Guia de primeiros passos', 'comecar', (sock, ctx, p) => tutorial(ctx, p)],
    ['diagnostico', 'info', 'Diagnóstico do bot', 'diagnostico', diagnostics],
    ['resumomod', 'adm', 'Resumo de moderação', 'resumomod [limite]', moderation],
    ['noitedaalcateia', 'jogos', 'Noite da Alcateia', 'noitedaalcateia [marcar|semanal|entrar|sair|cancelar]', night],
    ['expedicaocoop', 'jogos', 'Expedição cooperativa', 'expedicaocoop [votar rota|resgatar]', expedition],
    ['temporadagrupo', 'jogos', 'Temporada do grupo', 'temporadagrupo [abrir dias|historico ID]', season],
  ]) {
    r({ name, category, description: title, usage: '!' + usage, groupOnly: name !== 'diagnostico',
      ownerOnly: name === 'diagnostico', concurrency: 'chat', handler: async (sock, ctx) => {
        const p = require('../config').get('PREFIX') || '!';
        let lines;
        try { lines = await handler(sock, ctx, p); }
        catch (error) {
          if (error.code !== 'COMMUNITY_INPUT' && !error.code?.startsWith('SCHEDULE_')) throw error;
          lines = [error.message];
        }
        return reply(sock, ctx, title.toUpperCase(), lines);
      } });
  }
}
module.exports = { register };
