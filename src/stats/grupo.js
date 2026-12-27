'use strict';
// 📈 Fase D do LOBO-BOT Evolution: inteligência do grupo (seção 08).
//
// Só contadores agregados, nunca conteúdo:
//  • mensagens e comandos por grupo, dia e hora (horário de Brasília);
//  • membros ativos por dia, guardados como um código embaralhado (hash): não dá para listar quem falou;
//  • uso por comando, entradas e saídas, e metas semanais definidas pelos admins.
// As contagens ficam em memória e vão ao banco uma vez por minuto, numa só transação: nada pesa na mensagem.
// Retenção: atividade e comandos por 120 dias; os códigos de membros ativos por 35 dias.
const { createHash } = require('node:crypto');
const { cleanJid } = require('../fun/core/identity');

const MINUTE = 60_000, DAY = 86_400_000;
const TIME_ZONE = 'America/Sao_Paulo';
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const GOALS = { mensagens: 'mensagens na semana', ativos: 'membros ativos na semana', entradas: 'novos membros na semana', comandos: 'comandos usados na semana' };

function brt(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(ms).filter(x => x.type !== 'literal').map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
const dayShift = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
const weekdayOf = day => new Date(day + 'T12:00:00Z').getUTCDay();
const weekStart = day => dayShift(day, -((weekdayOf(day) + 6) % 7)); // semana começa na segunda
const memberKey = (chat, sender) => createHash('sha256').update(chat + '|' + (cleanJid(sender) || sender)).digest('hex').slice(0, 20);

function createStatsStore(db) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const range = (from, to) => [from, to];
  return {
    write: raw.transaction(({ hourly, active, commands, flow }) => {
      const h = sql('INSERT INTO group_stats_hourly(chat_jid,day,hour,messages,commands) VALUES(?,?,?,?,?) ON CONFLICT(chat_jid,day,hour) DO UPDATE SET messages=messages+excluded.messages,commands=commands+excluded.commands');
      for (const row of hourly) h.run(row.chat, row.day, row.hour, row.messages, row.commands);
      const a = sql('INSERT INTO group_stats_active(chat_jid,day,member,messages) VALUES(?,?,?,?) ON CONFLICT(chat_jid,day,member) DO UPDATE SET messages=messages+excluded.messages');
      for (const row of active) a.run(row.chat, row.day, row.member, row.messages);
      const c = sql('INSERT INTO group_stats_commands(chat_jid,day,command,uses) VALUES(?,?,?,?) ON CONFLICT(chat_jid,day,command) DO UPDATE SET uses=uses+excluded.uses');
      for (const row of commands) c.run(row.chat, row.day, row.command, row.uses);
      const f = sql('INSERT INTO group_stats_flow(chat_jid,day,joins,leaves) VALUES(?,?,?,?) ON CONFLICT(chat_jid,day) DO UPDATE SET joins=joins+excluded.joins,leaves=leaves+excluded.leaves');
      for (const row of flow) f.run(row.chat, row.day, row.joins, row.leaves);
    }),
    totals: (chat, from, to) => sql('SELECT coalesce(sum(messages),0) AS messages, coalesce(sum(commands),0) AS commands, count(DISTINCT day) AS days FROM group_stats_hourly WHERE chat_jid=? AND day BETWEEN ? AND ?').get(chat, ...range(from, to)),
    actives: (chat, from, to) => sql('SELECT count(DISTINCT member) AS n FROM group_stats_active WHERE chat_jid=? AND day BETWEEN ? AND ?').get(chat, ...range(from, to)).n,
    byHour: (chat, from, to) => sql('SELECT hour, sum(messages) AS messages FROM group_stats_hourly WHERE chat_jid=? AND day BETWEEN ? AND ? GROUP BY hour').all(chat, ...range(from, to)),
    byDay: (chat, from, to) => sql('SELECT day, sum(messages) AS messages, sum(commands) AS commands FROM group_stats_hourly WHERE chat_jid=? AND day BETWEEN ? AND ? GROUP BY day ORDER BY day').all(chat, ...range(from, to)),
    activesByDay: (chat, from, to) => sql('SELECT day, count(*) AS n FROM group_stats_active WHERE chat_jid=? AND day BETWEEN ? AND ? GROUP BY day').all(chat, ...range(from, to)),
    topCommands: (chat, from, to, limit = 10) => sql('SELECT command, sum(uses) AS uses FROM group_stats_commands WHERE chat_jid=? AND day BETWEEN ? AND ? GROUP BY command ORDER BY uses DESC, command LIMIT ?').all(chat, from, to, limit),
    flow: (chat, from, to) => sql('SELECT coalesce(sum(joins),0) AS joins, coalesce(sum(leaves),0) AS leaves FROM group_stats_flow WHERE chat_jid=? AND day BETWEEN ? AND ?').get(chat, ...range(from, to)),
    flowByDay: (chat, from, to) => sql('SELECT day, joins, leaves FROM group_stats_flow WHERE chat_jid=? AND day BETWEEN ? AND ? ORDER BY day').all(chat, ...range(from, to)),
    goals: chat => sql('SELECT kind,target,reached_week FROM group_goals WHERE chat_jid=? ORDER BY kind').all(chat),
    goalChats: () => sql('SELECT DISTINCT chat_jid AS chat FROM group_goals').all().map(row => row.chat),
    setGoal: (chat, kind, target, by, at) => sql('INSERT INTO group_goals(chat_jid,kind,target,created_by,created_at) VALUES(?,?,?,?,?) ON CONFLICT(chat_jid,kind) DO UPDATE SET target=excluded.target,created_by=excluded.created_by,created_at=excluded.created_at,reached_week=NULL').run(chat, kind, target, by || null, at),
    removeGoals: (chat, kind) => (kind ? sql('DELETE FROM group_goals WHERE chat_jid=? AND kind=?').run(chat, kind) : sql('DELETE FROM group_goals WHERE chat_jid=?').run(chat)).changes,
    markReached: (chat, kind, week) => sql('UPDATE group_goals SET reached_week=? WHERE chat_jid=? AND kind=? AND (reached_week IS NULL OR reached_week<>?)').run(week, chat, kind, week).changes > 0,
    purge: today => {
      sql('DELETE FROM group_stats_hourly WHERE day<?').run(dayShift(today, -120));
      sql('DELETE FROM group_stats_commands WHERE day<?').run(dayShift(today, -120));
      sql('DELETE FROM group_stats_flow WHERE day<?').run(dayShift(today, -120));
      sql('DELETE FROM group_stats_active WHERE day<?').run(dayShift(today, -35));
    },
  };
}

// Progresso das metas da semana atual (segunda a hoje).
function goalProgress(store, chat, today) {
  const from = weekStart(today);
  const totals = store.totals(chat, from, today), flow = store.flow(chat, from, today);
  const value = { mensagens: totals.messages, comandos: totals.commands, ativos: store.actives(chat, from, today), entradas: flow.joins };
  return store.goals(chat).map(goal => ({ ...goal, value: value[goal.kind] || 0, done: (value[goal.kind] || 0) >= goal.target, week: from }));
}

function createGroupStats({ store, enabled = () => true, now = Date.now, every = MINUTE, maxKeys = 5000, log = () => {},
  licensed = () => require('../licensing/paid-access').liberado() } = {}) {
  let buffer = { hourly: new Map(), active: new Map(), commands: new Map(), flow: new Map() };
  let socket = null, timer = null, flushes = 0, pending = 0;
  const bump = (map, key, base, field, n = 1) => { const row = map.get(key) || { ...base }; row[field] = (row[field] || 0) + n; map.set(key, row); pending++; };
  const allowed = chat => { try { return chat?.endsWith('@g.us') && enabled(chat); } catch { return false; } };

  function message({ jid, sender, isGroup } = {}) {
    if (!isGroup || !sender || !allowed(jid)) return;
    const { day, hour } = brt(now());
    bump(buffer.hourly, `${jid}|${day}|${hour}`, { chat: jid, day, hour, messages: 0, commands: 0 }, 'messages');
    const member = memberKey(jid, sender);
    bump(buffer.active, `${jid}|${day}|${member}`, { chat: jid, day, member, messages: 0 }, 'messages');
    if (pending > maxKeys) flush();
  }
  function command({ jid, name, command: alias } = {}) {
    const id = name || alias;
    if (!id || !allowed(jid)) return;
    const { day, hour } = brt(now());
    bump(buffer.hourly, `${jid}|${day}|${hour}`, { chat: jid, day, hour, messages: 0, commands: 0 }, 'commands');
    bump(buffer.commands, `${jid}|${day}|${id}`, { chat: jid, day, command: id, uses: 0 }, 'uses');
  }
  function participants({ id, participants = [], action } = {}) {
    if (!['add', 'remove'].includes(action) || !allowed(id)) return;
    const { day } = brt(now());
    bump(buffer.flow, `${id}|${day}`, { chat: id, day, joins: 0, leaves: 0 }, action === 'add' ? 'joins' : 'leaves', participants.length || 1);
  }

  function flush() {
    if (!pending) return 0;
    const batch = buffer;
    buffer = { hourly: new Map(), active: new Map(), commands: new Map(), flow: new Map() };
    const written = pending; pending = 0;
    try { store.write({ hourly: [...batch.hourly.values()], active: [...batch.active.values()], commands: [...batch.commands.values()], flow: [...batch.flow.values()] }); }
    catch (error) { log({ code: error?.code || 'STATS_FLUSH_FAILED' }); return 0; } // estatística perdida não derruba nada
    return written;
  }

  // Avisa o grupo uma vez por semana quando uma meta é batida.
  async function checkGoals() {
    if (!socket) return 0;
    const today = brt(now()).day;
    let sent = 0;
    for (const chat of store.goalChats()) {
      if (!allowed(chat)) continue;
      for (const goal of goalProgress(store, chat, today)) {
        if (!goal.done || goal.reached_week === goal.week || !store.markReached(chat, goal.kind, goal.week)) continue;
        try { await socket.sendMessage(chat, { text: `🎯 *META DA SEMANA BATIDA!*\n_${goal.target} ${GOALS[goal.kind]}: a alcateia chegou em ${goal.value}._ 🐺🎉` }); sent++; }
        catch (error) { log({ code: error?.code || 'STATS_GOAL_NOTICE_FAILED' }); }
      }
    }
    return sent;
  }

  async function tick() {
    flush();
    flushes++;
    // Sem licença ativa a meta batida não é anunciada (os contadores já param junto com as mensagens).
    if (licensed()) { try { await checkGoals(); } catch (error) { log({ code: error?.code || 'STATS_GOALS_FAILED' }); } }
    if (flushes % 360 === 1) { try { store.purge(brt(now()).day); } catch { /* limpeza na próxima */ } }
  }

  return {
    message, command, participants, flush, tick, checkGoals,
    attach(sock) { socket = sock; },
    start() { if (timer) return; timer = setInterval(() => { tick().catch(() => {}); }, every); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; flush(); },
  };
}

function createStatsCommands({ store, engine, now = Date.now, enabled = () => true } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const reply = (sock, ctx, text) => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const fmt = n => Number(n || 0).toLocaleString('pt-BR');
  const pct = (a, b) => (!b ? (a ? ' (novo)' : '') : ` (${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(100 * (a - b) / b))}%)`);
  const bar = (n, max, size = 10) => { const full = max ? Math.round(size * n / max) : 0; return '▰'.repeat(full) + '▱'.repeat(size - full); };
  const brDay = day => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
  const daysArg = (ctx, fallback, max) => Math.min(max, Math.max(1, Number.parseInt((ctx.args || [])[0], 10) || fallback));
  const tip = '_Só números somados: o Lobo não guarda o que foi dito nem quem disse._';
  const ready = async (sock, ctx) => {
    if (!enabled(ctx.jid)) { await reply(sock, ctx, `📈 *As estatísticas estão desligadas neste grupo.*\n_Admins ligam em ${command(pre(ctx) + 'ativacoes')} (Estatísticas do grupo)._`); return false; }
    engine().flush();
    return true;
  };
  const today = () => brt(now()).day;
  const peakHour = rows => rows.reduce((best, row) => (row.messages > (best?.messages || 0) ? row : best), null);
  const empty = (sock, ctx) => reply(sock, ctx, '📈 *Ainda não há dados suficientes.*\n_O Lobo começa a contar a partir de agora; volte daqui a algumas horas._');

  async function statsgrupo(sock, ctx) {
    if (!await ready(sock, ctx)) return;
    const days = daysArg(ctx, 7, 90), to = today(), from = dayShift(to, -(days - 1));
    const prevTo = dayShift(from, -1), prevFrom = dayShift(prevTo, -(days - 1));
    const t = store().totals(ctx.jid, from, to), p = store().totals(ctx.jid, prevFrom, prevTo);
    if (!t.messages && !t.commands) return empty(sock, ctx);
    const actives = store().actives(ctx.jid, from, to), prevActives = store().actives(ctx.jid, prevFrom, prevTo);
    const peak = peakHour(store().byHour(ctx.jid, from, to));
    const daysRows = store().byDay(ctx.jid, from, to);
    const best = daysRows.reduce((a, b) => (b.messages > (a?.messages || 0) ? b : a), null);
    const flow = store().flow(ctx.jid, from, to);
    let members = 0; try { members = (await sock.groupMetadata(ctx.jid))?.participants?.length || 0; } catch { /* sem metadados */ }
    return reply(sock, ctx, card(`📈 ESTATÍSTICAS • ${days} DIA(S)`, [
      `💬 *Mensagens:* ${fmt(t.messages)}${pct(t.messages, p.messages)} • ${fmt(Math.round(t.messages / days))}/dia`,
      `👥 *Membros ativos:* ${fmt(actives)}${members ? ` de ${fmt(members)} (${Math.round(100 * actives / members)}%)` : ''}${pct(actives, prevActives)}`,
      `⌨️ *Comandos usados:* ${fmt(t.commands)}${pct(t.commands, p.commands)}`,
      ...(peak ? [`⏰ *Horário mais movimentado:* ${String(peak.hour).padStart(2, '0')}h`] : []),
      ...(best ? [`📅 *Dia mais movimentado:* ${brDay(best.day)} (${WEEKDAYS[weekdayOf(best.day)]}) • ${fmt(best.messages)} msgs`] : []),
      `🚪 *Entradas:* ${fmt(flow.joins)} • *Saídas:* ${fmt(flow.leaves)}`,
      `▸ Mais: ${command(pre(ctx) + 'horariosgrupo')} • ${command(pre(ctx) + 'topcomandos')} • ${command(pre(ctx) + 'crescimento')}`,
    ], { tip: `_Comparado com os ${days} dias anteriores._ ${tip}`, formatNumbers: false }));
  }

  async function horariosgrupo(sock, ctx) {
    if (!await ready(sock, ctx)) return;
    const days = daysArg(ctx, 7, 30), to = today(), from = dayShift(to, -(days - 1));
    const hours = Array(24).fill(0);
    for (const row of store().byHour(ctx.jid, from, to)) hours[row.hour] = row.messages;
    if (!hours.some(Boolean)) return empty(sock, ctx);
    const blocks = Array.from({ length: 8 }, (_, i) => ({ label: `${String(i * 3).padStart(2, '0')}h–${String(i * 3 + 2).padStart(2, '0')}h`, n: hours[i * 3] + hours[i * 3 + 1] + hours[i * 3 + 2] }));
    const max = Math.max(...blocks.map(b => b.n));
    const weekdays = Array(7).fill(0);
    for (const row of store().byDay(ctx.jid, from, to)) weekdays[weekdayOf(row.day)] += row.messages;
    const maxDay = Math.max(...weekdays);
    const peak = hours.indexOf(Math.max(...hours));
    return reply(sock, ctx, card(`⏰ HORÁRIOS • ${days} DIA(S)`, [
      ...blocks.map(b => `\`${b.label}\` ${bar(b.n, max)} ${fmt(b.n)}`),
      ...(days >= 7 ? ['╠ ✦ *DIAS DA SEMANA*', ...[1, 2, 3, 4, 5, 6, 0].map(d => `\`${WEEKDAYS[d].slice(0, 3)}\` ${bar(weekdays[d], maxDay)} ${fmt(weekdays[d])}`)] : []),
      `🔥 *Pico:* ${String(peak).padStart(2, '0')}h • 💤 *Mais calmo:* ${blocks.reduce((a, b) => (b.n < a.n ? b : a)).label}`,
    ], { tip: `_Bom para escolher o horário de eventos e avisos._ ${tip}`, formatNumbers: false }));
  }

  async function topcomandos(sock, ctx) {
    if (!await ready(sock, ctx)) return;
    const days = daysArg(ctx, 7, 90), to = today(), from = dayShift(to, -(days - 1));
    const rows = store().topCommands(ctx.jid, from, to, 10);
    if (!rows.length) return empty(sock, ctx);
    const medals = ['🥇', '🥈', '🥉'];
    return reply(sock, ctx, card(`⌨️ TOP COMANDOS • ${days} DIA(S)`, rows.map((row, i) => `${medals[i] || `*${i + 1}.*`} ${command(pre(ctx) + row.command)} — ${fmt(row.uses)}×`),
      { tip: `_Contagem por comando, sem dizer quem usou._`, formatNumbers: false }));
  }

  async function summary(sock, ctx, days, title) {
    if (!await ready(sock, ctx)) return;
    const to = today(), from = dayShift(to, -(days - 1)), prevTo = dayShift(from, -1), prevFrom = dayShift(prevTo, -(days - 1));
    const t = store().totals(ctx.jid, from, to), p = store().totals(ctx.jid, prevFrom, prevTo);
    if (!t.messages && !t.commands) return empty(sock, ctx);
    const actives = store().actives(ctx.jid, from, to), prevActives = store().actives(ctx.jid, prevFrom, prevTo);
    const peak = peakHour(store().byHour(ctx.jid, from, to));
    const top = store().topCommands(ctx.jid, from, to, 3);
    const flow = store().flow(ctx.jid, from, to);
    const goals = goalProgress(store(), ctx.jid, to);
    const previous = days === 1 ? 'ontem' : 'a semana anterior';
    const mood = t.messages > p.messages * 1.2 ? '🔥 A alcateia está mais animada que ' + previous + '!' : t.messages < p.messages * 0.8 ? '🌙 Movimento mais calmo que ' + previous + '.' : '🐺 Ritmo parecido com ' + previous + '.';
    return reply(sock, ctx, card(title, [
      `💬 *Mensagens:* ${fmt(t.messages)}${pct(t.messages, p.messages)}`,
      `👥 *Membros ativos:* ${fmt(actives)}${pct(actives, prevActives)}`,
      `⌨️ *Comandos:* ${fmt(t.commands)}${top.length ? ` • mais usados: ${top.map(row => pre(ctx) + row.command).join(', ')}` : ''}`,
      ...(peak ? [`⏰ *Pico:* ${String(peak.hour).padStart(2, '0')}h`] : []),
      `🚪 *Entraram:* ${fmt(flow.joins)} • *Saíram:* ${fmt(flow.leaves)}`,
      ...(goals.length ? ['╠ ✦ *METAS DA SEMANA*', ...goals.map(g => `${g.done ? '✅' : '🎯'} ${fmt(g.value)}/${fmt(g.target)} ${GOALS[g.kind]}`)] : []),
      mood,
    ], { tip, formatNumbers: false }));
  }
  const resumodia = (sock, ctx) => summary(sock, ctx, 1, '🗓️ RESUMO DE HOJE');
  const resumosemana = (sock, ctx) => summary(sock, ctx, 7, '📆 RESUMO DA SEMANA');

  async function crescimento(sock, ctx) {
    if (!await ready(sock, ctx)) return;
    const days = daysArg(ctx, 30, 120), to = today(), from = dayShift(to, -(days - 1));
    const flow = store().flow(ctx.jid, from, to), net = flow.joins - flow.leaves;
    let members = 0; try { members = (await sock.groupMetadata(ctx.jid))?.participants?.length || 0; } catch { /* sem metadados */ }
    const recent = store().flowByDay(ctx.jid, dayShift(to, -6), to).filter(row => row.joins || row.leaves);
    const activesByDay = store().activesByDay(ctx.jid, dayShift(to, -6), to);
    const avgActive = activesByDay.length ? Math.round(activesByDay.reduce((s, r) => s + r.n, 0) / activesByDay.length) : 0;
    return reply(sock, ctx, card(`🌱 CRESCIMENTO • ${days} DIA(S)`, [
      `👥 *Membros agora:* ${members ? fmt(members) : '?'}`,
      `🟢 *Entraram:* ${fmt(flow.joins)} • 🔴 *Saíram:* ${fmt(flow.leaves)}`,
      `📊 *Saldo:* ${net > 0 ? '+' : ''}${fmt(net)}${members && members - net > 0 ? ` (${net >= 0 ? '+' : ''}${(100 * net / (members - net)).toFixed(1).replace('.', ',')}%)` : ''}`,
      `💬 *Ativos por dia (média de 7 dias):* ${fmt(avgActive)}${members ? ` (${Math.round(100 * avgActive / members)}% do grupo)` : ''}`,
      ...(recent.length ? ['╠ ✦ *ÚLTIMOS 7 DIAS*', ...recent.map(row => `▸ ${brDay(row.day)}: +${row.joins} / −${row.leaves}`)] : []),
    ], { tip: '_Entradas e saídas contadas desde que as estatísticas foram ligadas._', formatNumbers: false }));
  }

  async function metasgrupo(sock, ctx) {
    const args = (ctx.args || []).map(arg => String(arg).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
    const p = pre(ctx);
    if (!args.length) {
      if (!await ready(sock, ctx)) return;
      const goals = goalProgress(store(), ctx.jid, today());
      if (!goals.length) return reply(sock, ctx, `🎯 *Nenhuma meta definida.*\n_Admins: ${command(p + 'metasgrupo mensagens 2000')}, ${command(p + 'metasgrupo ativos 30')}, ${command(p + 'metasgrupo entradas 10')} ou ${command(p + 'metasgrupo comandos 300')}._`);
      return reply(sock, ctx, card('🎯 METAS DA SEMANA', goals.map(g => `${g.done ? '✅' : '🎯'} *${GOALS[g.kind]}*\n   ${bar(g.value, g.target)} ${fmt(g.value)}/${fmt(g.target)}`),
        { tip: '_A semana vai de segunda a domingo. Quando uma meta é batida, o Lobo avisa o grupo uma vez._', formatNumbers: false }));
    }
    if ((ctx.senderLevel ?? 0) < LEVELS.GROUP_ADMIN) return reply(sock, ctx, '❌ *Ação inválida!* _Só administradores definem metas._');
    if (['off', 'limpar', 'remover', 'apagar'].includes(args[0])) {
      const kind = args[1] && GOALS[args[1]] ? args[1] : null;
      const n = store().removeGoals(ctx.jid, kind);
      return reply(sock, ctx, n ? `🗑️ *${kind ? 'Meta removida' : 'Metas removidas'}.*` : 'ℹ️ Nenhuma meta para remover.');
    }
    const kind = args[0], target = Number.parseInt(args[1], 10);
    if (!GOALS[kind] || !Number.isInteger(target) || target < 1 || target > 1_000_000)
      return reply(sock, ctx, `❌ Use ${command(p + 'metasgrupo mensagens 2000')} (tipos: ${Object.keys(GOALS).join(', ')}) ou ${command(p + 'metasgrupo off')}.`);
    store().setGoal(ctx.jid, kind, target, ctx.sender, now());
    return reply(sock, ctx, `🎯 *Meta salva:* ${fmt(target)} ${GOALS[kind]}.\n_Acompanhe com ${command(p + 'metasgrupo')}._`);
  }

  return { statsgrupo, horariosgrupo, topcomandos, resumodia, resumosemana, crescimento, metasgrupo };
}

// ── instância do bot ──
const FEATURE = 'statsgrupo';
let sharedStore = null, sharedEngine = null;
const statsStore = () => sharedStore || (sharedStore = createStatsStore(require('../utils/database').db));
const featureOn = chat => { try { return require('../activations/manager').manager.isEnabled(chat, FEATURE); } catch { return true; } };
function groupStats() {
  if (sharedEngine) return sharedEngine;
  sharedEngine = createGroupStats({
    store: statsStore(), enabled: featureOn,
    log: entry => { try { require('../config/logger').logger.warn({ component: 'stats', ...entry }, 'Estatísticas do grupo: falha recuperável.'); } catch { /* sem logger */ } },
  });
  return sharedEngine;
}

function registerStatsCommands(r) {
  const c = createStatsCommands({ store: statsStore, engine: groupStats, enabled: featureOn });
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'stats', description, usage, example: usage, groupOnly: true, handler, cooldown: 5000, ...extra });
  def('statsgrupo', 'Estatísticas do grupo com comparação', '!statsgrupo [dias]', c.statsgrupo, { aliases: ['estatisticasgrupo'] });
  def('horariosgrupo', 'Horários e dias mais movimentados', '!horariosgrupo [dias]', c.horariosgrupo, { aliases: ['horarios'] });
  def('topcomandos', 'Comandos mais usados no grupo', '!topcomandos [dias]', c.topcomandos);
  def('resumodia', 'Resumo do dia do grupo', '!resumodia', c.resumodia, { aliases: ['resumohoje'] });
  def('resumosemana', 'Resumo da semana do grupo', '!resumosemana', c.resumosemana);
  def('crescimento', 'Entradas, saídas e saldo de membros', '!crescimento [dias]', c.crescimento);
  def('metasgrupo', 'Metas semanais do grupo', '!metasgrupo [tipo número|off]', c.metasgrupo, { aliases: ['metas'] });
}

module.exports = { createStatsStore, createGroupStats, createStatsCommands, registerStatsCommands, groupStats, statsStore, goalProgress, memberKey, weekStart, dayShift, brt, GOALS, FEATURE };
