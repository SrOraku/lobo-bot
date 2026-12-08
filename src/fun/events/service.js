'use strict';

// Eventos da alcateia: desafios do dia e da semana, missão coletiva, temporada (automáticos) e eventos, festival e
// campeonato (iniciados por admins). Os pontos nascem das contagens reais do sistema (store.bump), com limite diário
// por tipo de ação para que spam não ganhe nada. Recompensas são só virtuais: pontos, fichas de carta e troféus.
const { periods } = require('../../missions/service');
const { seeded } = require('../core/random');
const { fail } = require('../core/errors');
const { handle } = require('../core/identity');
const { duration, plural } = require('../core/text');
const CATALOG = require('./catalog');

const { KINDS, PRESETS, SEASON_WEIGHTS, DAILY_GOALS, WEEKLY_GOALS, MISSIONS, PODIUM, GOAL_REWARDS, W } = CATALOG;
const HOUR = 3_600_000, DAY = 24 * HOUR;
const MIN_EVENT = HOUR, MAX_EVENT = 14 * DAY, MAX_AHEAD = 60 * DAY, ADMIN_WEEKLY_LIMIT = 4, QUEUE_LIMIT = 6;
const SEASON_MIN_POINTS = 10;
const MEDAL = ['🥇', '🥈', '🥉'];
const trophyName = id => { const medal = require('../texts/medals').BY_ID[id]; return medal ? `${medal.emoji} *${medal.name}*` : 'troféu'; };

const dayStart = key => Date.parse(`${key}T03:00:00Z`);
const monthBounds = key => { const [year, month] = key.split('-').map(Number); return [Date.UTC(year, month - 1, 1, 3), Date.UTC(year, month, 1, 3)]; };
const keysAt = at => { const { day, week } = periods(at); return { day, week, month: day.slice(0, 7) }; };

function createEvents({ raw, store, cards, now = Date.now }) {
  const queue = new Map(), ensured = new Map();
  const note = (chat, text, mentions = []) => { const list = queue.get(chat) || []; if (list.length < QUEUE_LIMIT) list.push({ text, mentions }); queue.set(chat, list); };
  const hydrate = row => row && ({
    id: row.id, chat: row.chat_jid, kind: row.kind, title: row.title, status: row.status, auto: Boolean(row.auto), period: row.period,
    startsAt: row.starts_at, endsAt: row.ends_at, config: JSON.parse(row.config), createdBy: row.created_by, createdAt: row.created_at, finishedAt: row.finished_at, result: row.result ? JSON.parse(row.result) : null,
  });
  const get = (chat, id) => hydrate(raw.prepare('SELECT * FROM fun_events WHERE chat_jid=? AND id=?').get(chat, id));
  const active = (chat, kind = null) => raw.prepare(`SELECT * FROM fun_events WHERE chat_jid=? AND status='ativo' ${kind ? 'AND kind=?' : ''} ORDER BY id`).all(...[chat, ...(kind ? [kind] : [])]).map(hydrate);
  const scheduled = chat => raw.prepare("SELECT * FROM fun_events WHERE chat_jid=? AND status='agendado' ORDER BY starts_at").all(chat).map(hydrate);
  const last = (chat, kind) => hydrate(raw.prepare("SELECT * FROM fun_events WHERE chat_jid=? AND kind=? AND status='encerrado' ORDER BY id DESC LIMIT 1").get(chat, kind));
  const board = (chat, id, limit = 10) => raw.prepare('SELECT member_key key,jid,points,detail FROM fun_event_scores WHERE event_id=? AND points>0 ORDER BY points DESC,updated_at,member_key LIMIT ?').all(id, limit).map(row => ({ ...row, detail: JSON.parse(row.detail) }));
  const scoreOf = (id, key) => { const row = raw.prepare('SELECT points,detail FROM fun_event_scores WHERE event_id=? AND member_key=?').get(id, key); return row ? { points: row.points, detail: JSON.parse(row.detail) } : { points: 0, detail: {} }; };
  const total = id => raw.prepare('SELECT coalesce(sum(points),0) n FROM fun_event_scores WHERE event_id=?').get(id).n;
  const jidOf = (chat, key) => store.member(chat, key)?.jid || key;

  function addHall(chat, event, { category, place = 1, key, jid, title, points = 0, note: text = null, by = null }) {
    raw.prepare('INSERT INTO fun_hall(chat_jid,event_id,category,place,member_key,jid,title,points,note,awarded_by,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(chat, event?.id ?? null, category, place, key, jid, title, points, text, by, now());
  }
  const grantTokens = (chat, key, amount) => { try { return cards.grant(chat, key, amount, { force: true }); } catch { return 0; } };
  const awardTrophy = (chat, key, id) => { try { return cards.award(chat, key, id); } catch { return null; } };

  // ── pontuação ──
  function afterScore(chat, row, config, key, jid, points, detail, at) {
    if (config.goal && !detail.done && points >= config.goal.target) {
      detail.done = at;
      raw.prepare('UPDATE fun_event_scores SET detail=? WHERE event_id=? AND member_key=?').run(JSON.stringify(detail), row.id, key);
      completeGoal(chat, hydrate(row), key, jid);
    }
    if (config.shared && !config.done && total(row.id) >= config.shared.target) completeMission(chat, hydrate(row));
  }
  function score(chat, key, metric, amount) {
    const at = now(), day = keysAt(at).day;
    const rows = raw.prepare("SELECT * FROM fun_events WHERE chat_jid=? AND status='ativo' AND starts_at<=? AND ends_at>?").all(chat, at, at);
    for (const row of rows) {
      const config = JSON.parse(row.config), rule = config.weights?.[metric];
      if (!rule) continue;
      const current = raw.prepare('SELECT points,detail FROM fun_event_scores WHERE event_id=? AND member_key=?').get(row.id, key);
      const detail = current ? JSON.parse(current.detail) : {};
      if (detail.d !== day) { detail.d = day; detail.u = {}; }
      detail.u ||= {}; detail.t ||= {};
      const used = detail.u[metric] || 0, units = Math.min(amount, Math.max(0, rule.cap - used));
      if (units <= 0) continue;
      detail.u[metric] = used + units; detail.t[metric] = (detail.t[metric] || 0) + units;
      const points = (current?.points || 0) + units * rule.w, jid = jidOf(chat, key);
      raw.prepare(`INSERT INTO fun_event_scores(event_id,member_key,jid,points,detail,updated_at) VALUES(?,?,?,?,?,?)
        ON CONFLICT(event_id,member_key) DO UPDATE SET jid=excluded.jid,points=excluded.points,detail=excluded.detail,updated_at=excluded.updated_at`).run(row.id, key, jid, points, JSON.stringify(detail), at);
      afterScore(chat, row, config, key, jid, points, detail, at);
    }
  }
  store.onBump(score);

  function completeGoal(chat, event, key, jid) {
    const reward = GOAL_REWARDS[event.kind], first = !event.config.champion;
    const tokens = grantTokens(chat, key, reward.tokens);
    if (first) {
      event.config.champion = key;
      raw.prepare('UPDATE fun_events SET config=? WHERE id=?').run(JSON.stringify(event.config), event.id);
      const medal = awardTrophy(chat, key, reward.trophy);
      addHall(chat, event, { category: event.title, key, jid, title: `Primeiro(a) a cumprir: ${event.config.goal.text}`, points: event.config.goal.target });
      note(chat, `${KINDS[event.kind].emoji} ${handle(jid)} foi a primeira pessoa a cumprir o *${event.title}* ("${event.config.goal.text}")${medal ? ` e levou o troféu ${medal.emoji} *${medal.name}*` : ''}${tokens ? ` + ${plural(tokens, 'ficha', 'fichas')}` : ''}!`, [jid]);
    } else {
      note(chat, `✅ ${handle(jid)} cumpriu o *${event.title}*${tokens ? ` e ganhou ${plural(tokens, 'ficha', 'fichas')}` : ''}.`, [jid]);
    }
  }
  function completeMission(chat, event) {
    event.config.done = now();
    raw.prepare('UPDATE fun_events SET config=? WHERE id=?').run(JSON.stringify(event.config), event.id);
    const crew = board(chat, event.id, 60), reward = GOAL_REWARDS.missao, mentions = [];
    for (const member of crew) { grantTokens(chat, member.key, reward.tokens); awardTrophy(chat, member.key, reward.trophy); store.bump(chat, member.key, 'missoes_cumpridas'); mentions.push(member.jid); }
    if (crew[0]) addHall(chat, event, { category: event.title, key: crew[0].key, jid: crew[0].jid, title: `Maior contribuição: ${event.config.shared.text}`, points: crew[0].points, note: `${crew.length} participantes` });
    finish(chat, event.id, 'cumprida', { silent: true, crew });
    note(chat, `🤝 *Missão cumprida!* "${event.config.shared.text}" — ${crew.length} lobo(s) ajudaram e ganharam o troféu ${trophyName('missao-cumprida')} e ${plural(reward.tokens, 'ficha', 'fichas')}.\n${crew.slice(0, 5).map((member, index) => `${MEDAL[index] || '▫️'} ${handle(member.jid)} — ${member.points}`).join('\n')}`, mentions.slice(0, 8));
  }
  // ── encerramento ──
  function finish(chat, id, reason = 'tempo', { silent = false, crew = null } = {}) {
    const event = get(chat, id);
    if (!event || event.status !== 'ativo') return null;
    const at = now(), podiumRule = PODIUM[event.kind], rows = board(chat, id, 60), result = { reason, participants: rows.length, podium: [] };
    raw.prepare("UPDATE fun_events SET status='encerrado',finished_at=? WHERE id=?").run(at, id);
    if (podiumRule) {
      const minimum = event.kind === 'temporada' ? SEASON_MIN_POINTS : 1, lines = [], mentions = [];
      rows.filter(row => row.points >= minimum).slice(0, 3).forEach((row, index) => {
        const trophy = podiumRule.trophies[index] ?? (index === 0 ? podiumRule.trophies[0] : null), medal = trophy ? awardTrophy(chat, row.key, trophy) : null;
        const tokens = grantTokens(chat, row.key, podiumRule.tokens[index] || 0);
        addHall(chat, event, { category: event.title, place: index + 1, key: row.key, jid: row.jid, title: `${index + 1}º lugar — ${event.title}`, points: row.points });
        result.podium.push({ place: index + 1, key: row.key, jid: row.jid, points: row.points });
        lines.push(`${MEDAL[index]} ${handle(row.jid)} — ${row.points} pts${medal ? ` • ${medal.emoji} ${medal.name}` : ''}${tokens ? ` • +${tokens} ficha(s)` : ''}`);
        mentions.push(row.jid);
      });
      for (const row of rows) { store.bump(chat, row.key, 'eventos_participados'); }
      if (result.podium[0]) store.bump(chat, result.podium[0].key, 'eventos_vitorias');
      if (!silent) note(chat, `${KINDS[event.kind].emoji} *${event.title} encerrado!*\n${lines.join('\n') || '_Ninguém pontuou desta vez._'}`, mentions);
    } else if (event.kind === 'missao' && !event.config.done) {
      const have = total(id);
      result.completed = false; result.progress = have;
      if (!silent && have > 0) note(chat, `⌛ A *${event.title}* terminou sem bater a meta (${have}/${event.config.shared.target}). Na próxima a gente chega lá!`);
    } else if (GOAL_REWARDS[event.kind] && event.kind !== 'missao') {
      result.completed = rows.filter(row => row.detail.done).length; result.champion = event.config.champion || null;
    }
    if (crew) result.crew = crew.length;
    raw.prepare('UPDATE fun_events SET result=? WHERE id=?').run(JSON.stringify(result), id);
    return get(chat, id);
  }

  // ── criação ──
  function insert(chat, { kind, title, auto = false, period = null, startsAt, endsAt, config, by = null, status = 'ativo' }) {
    const info = raw.prepare('INSERT OR IGNORE INTO fun_events(chat_jid,kind,title,status,auto,period,starts_at,ends_at,config,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(chat, kind, title, status, auto ? 1 : 0, period, startsAt, endsAt, JSON.stringify(config), by, now());
    return info.changes ? get(chat, Number(info.lastInsertRowid)) : null;
  }
  const goalWeights = goal => ({ [goal.metric]: W(1, Math.max(3, Math.ceil(goal.target / 2) + 1)) });
  function ensureAuto(chat, at) {
    const { day, week, month } = keysAt(at), pick = (list, kind, period) => list[Math.min(list.length - 1, Math.floor(seeded(`${chat}|${kind}|${period}`)() * list.length))];
    const dailyGoal = pick(DAILY_GOALS, 'd', day), start = dayStart(day);
    const created = [];
    created.push(insert(chat, { kind: 'desafiododia', title: KINDS.desafiododia.title, auto: true, period: day, startsAt: start, endsAt: start + DAY, config: { goal: dailyGoal, weights: goalWeights(dailyGoal) } }));
    const weeklyGoal = pick(WEEKLY_GOALS, 's', week), weekStart = dayStart(week);
    created.push(insert(chat, { kind: 'desafiosemanal', title: KINDS.desafiosemanal.title, auto: true, period: week, startsAt: weekStart, endsAt: weekStart + 7 * DAY, config: { goal: weeklyGoal, weights: goalWeights(weeklyGoal) } }));
    const missionBase = pick(MISSIONS, 'm', week), crowd = raw.prepare('SELECT count(*) n FROM fun_members WHERE chat_jid=? AND seen_at>=?').get(chat, at - 14 * DAY).n;
    const target = Math.max(10, Math.min(60, crowd * missionBase.per)), text = missionBase.text.replace('{n}', String(target));
    created.push(insert(chat, { kind: 'missao', title: KINDS.missao.title, auto: true, period: week, startsAt: weekStart, endsAt: weekStart + 7 * DAY, config: { shared: { metric: missionBase.metric, target, text }, weights: { [missionBase.metric]: W(1, 10) } } }));
    const [from, to] = monthBounds(month);
    created.push(insert(chat, { kind: 'temporada', title: KINDS.temporada.title, auto: true, period: month, startsAt: from, endsAt: to, config: { weights: SEASON_WEIGHTS } }));
    for (const event of created.filter(Boolean)) {
      const info = KINDS[event.kind];
      if (event.kind === 'desafiododia') note(chat, `${info.emoji} *Desafio do Dia:* ${event.config.goal.text}! O primeiro a cumprir leva o troféu Campeão do Dia. (_!desafiododia_)`);
      else if (event.kind === 'desafiosemanal') note(chat, `${info.emoji} *Desafio Semanal:* ${event.config.goal.text} até domingo! (_!desafiosemanal_)`);
      else if (event.kind === 'missao') note(chat, `${info.emoji} *Missão Coletiva da semana:* ${event.config.shared.text}. Todo mundo conta! (_!missaocoletiva_)`);
      else if (event.kind === 'temporada') note(chat, `${info.emoji} *Nova temporada!* Acumule pontos jogando até o fim do mês. (_!temporada_)`);
    }
  }
  // Mantém tudo em dia: abre o que agendaram, fecha o que venceu e (se a categoria estiver ligada) cria os eventos automáticos.
  function touch(chat, { create = true } = {}) {
    const at = now();
    for (const row of raw.prepare("SELECT * FROM fun_events WHERE chat_jid=? AND status='agendado' AND starts_at<=? ORDER BY starts_at").all(chat, at)) {
      raw.prepare("UPDATE fun_events SET status='ativo' WHERE id=?").run(row.id);
      const event = hydrate(row);
      if (event.endsAt > at) note(chat, `${KINDS[event.kind].emoji} *${event.title}* começou! ${event.config.about || ''} (_!${event.kind === 'festival' ? 'festivalalcateia' : event.kind === 'campeonato' ? 'campeonatolobo' : 'eventolobo'}_)`);
    }
    for (const row of raw.prepare("SELECT id FROM fun_events WHERE chat_jid=? AND status='ativo' AND ends_at<=?").all(chat, at)) finish(chat, row.id, 'tempo');
    if (create) {
      const { day, week, month } = keysAt(at), stamp = `${day}|${week}|${month}`;
      if (ensured.get(chat) !== stamp) { ensureAuto(chat, at); ensured.set(chat, stamp); }
    }
  }

  // Eventos de admin: um por tipo, no máximo 4 por semana por grupo, de 1h a 14 dias, podendo ser agendados.
  function start(chat, { kind, preset, ms, by, startsAt = null, announce = true }) {
    const rule = PRESETS[preset];
    if (!rule || rule.kind !== kind) fail('FUN_EVENT', `Predefinição inválida para ${KINDS[kind].title}. Veja as opções com "regras".`);
    if (!Number.isFinite(ms) || ms < MIN_EVENT || ms > MAX_EVENT) fail('FUN_EVENT', 'A duração deve ficar entre 1 hora e 14 dias (ex.: 3d, 12h).');
    const at = now(), begin = startsAt ?? at;
    if (begin < at - 60_000) fail('FUN_EVENT', 'Essa data já passou.');
    if (begin > at + MAX_AHEAD) fail('FUN_EVENT', 'Dá para agendar com até 60 dias de antecedência.');
    const busy = raw.prepare("SELECT id FROM fun_events WHERE chat_jid=? AND kind=? AND status IN ('ativo','agendado') LIMIT 1").get(chat, kind);
    if (busy) fail('FUN_EVENT_BUSY', `Já existe ${KINDS[kind].title} ativo ou agendado (#${busy.id}). Encerre ou cancele antes.`);
    const recent = raw.prepare("SELECT count(*) n FROM fun_events WHERE chat_jid=? AND auto=0 AND created_at>=? AND status<>'cancelado'").get(chat, at - 7 * DAY).n;
    if (recent >= ADMIN_WEEKLY_LIMIT) fail('FUN_EVENT_SPAM', `Este grupo já criou ${ADMIN_WEEKLY_LIMIT} eventos nos últimos 7 dias. Espere um pouco para não cansar a galera.`);
    const later = begin > at + 60_000;
    const event = insert(chat, { kind, title: `${rule.title}`, startsAt: begin, endsAt: begin + ms, config: { preset, about: rule.about, weights: rule.weights }, by: String(by || 'admin'), status: later ? 'agendado' : 'ativo' });
    if (!event) fail('FUN_EVENT', 'Não consegui criar o evento agora.');
    if (!later && announce) note(chat, `${rule.emoji} *${rule.title}* começou! ${rule.about} Dura ${duration(ms)}.`);
    return event;
  }
  function cancel(chat, id) {
    const event = get(chat, id);
    if (!event || event.auto || !['ativo', 'agendado'].includes(event.status)) fail('FUN_EVENT', 'Não encontrei esse evento para cancelar (os automáticos não se cancelam).');
    raw.prepare("UPDATE fun_events SET status='cancelado',finished_at=? WHERE id=?").run(now(), id);
    return get(chat, id);
  }

  // ── consultas ──
  const calendar = chat => raw.prepare("SELECT * FROM fun_events WHERE chat_jid=? AND status IN ('ativo','agendado') ORDER BY CASE status WHEN 'ativo' THEN ends_at ELSE starts_at END,id").all(chat).map(hydrate);
  const hall = (chat, { category = null, limit = 10 } = {}) => raw.prepare(`SELECT * FROM fun_hall WHERE chat_jid=? ${category ? 'AND category=?' : "AND category<>'premiacao'"} ORDER BY at DESC,id DESC LIMIT ?`).all(...[chat, ...(category ? [category] : []), limit]);
  const hallCategories = chat => raw.prepare("SELECT category,count(*) n FROM fun_hall WHERE chat_jid=? AND category<>'premiacao' GROUP BY category ORDER BY max(at) DESC").all(chat);
  const ledger = (chat, limit = 8) => raw.prepare("SELECT * FROM fun_hall WHERE chat_jid=? AND category='premiacao' ORDER BY at DESC,id DESC LIMIT ?").all(chat, limit);
  function records(chat) {
    const stats = CATALOG.RECORD_METRICS.map(([metric, label]) => ({ label, top: store.topStats(chat, metric, 1)[0] || null })).filter(item => item.top);
    const events = raw.prepare(`SELECT s.points,s.member_key key,s.jid,e.title FROM fun_event_scores s JOIN fun_events e ON e.id=s.event_id
      WHERE e.chat_jid=? AND e.status='encerrado' AND e.kind IN ('evento','festival','campeonato','temporada') ORDER BY s.points DESC,s.updated_at LIMIT 3`).all(chat);
    return { stats, events };
  }
  // Prêmio manual de admin: ficha (até 3 por vez) ou troféu exclusivo; sempre registrado no histórico de premiações.
  function award(chat, { by, key, jid, kind, id = null, amount = 1 }) {
    let text;
    if (kind === 'ficha') {
      const count = Math.max(1, Math.min(3, Number(amount) || 1)), given = grantTokens(chat, key, count);
      if (!given) fail('FUN_EVENT', 'Não consegui entregar a ficha agora.');
      text = `${plural(given, 'ficha', 'fichas')} de carta`;
    } else {
      if (!CATALOG.MANUAL_TROPHIES.includes(id)) fail('FUN_EVENT', `Troféus que admins podem entregar: ${CATALOG.MANUAL_TROPHIES.join(', ')}.`);
      const medal = awardTrophy(chat, key, id);
      if (!medal) fail('FUN_EVENT', 'Essa pessoa já tem esse troféu.');
      text = `troféu ${medal.emoji} ${medal.name}`;
    }
    addHall(chat, null, { category: 'premiacao', key, jid, title: text, note: 'entregue por admin', by: String(by) });
    return text;
  }
  function drain(chat) {
    const list = queue.get(chat);
    if (!list?.length) return null;
    queue.delete(chat);
    return { text: list.map(item => item.text).join('\n\n'), mentions: [...new Set(list.flatMap(item => item.mentions))].slice(0, 12) };
  }
  // Encerra o que venceu em todos os grupos (varredor) e devolve o que precisa ser anunciado.
  function dueAll() {
    const chats = raw.prepare("SELECT DISTINCT chat_jid chat FROM fun_events WHERE (status='ativo' AND ends_at<=?) OR (status='agendado' AND starts_at<=?)").all(now(), now()).map(row => row.chat);
    const out = [];
    for (const chat of chats) { touch(chat, { create: false }); const message = drain(chat); if (message) out.push({ chat, ...message }); }
    return out;
  }

  return { KINDS, PRESETS, touch, start, cancel, finish, active, scheduled, last, get, board, scoreOf, total, calendar, hall, hallCategories, ledger, records, award, drain, dueAll, addHall, note, keysAt, MAX_EVENT };
}

module.exports = { createEvents, MEDAL };
