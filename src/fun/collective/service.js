'use strict';

// Sessões das brincadeiras coletivas: uma por vez por grupo (as "leves" têm a sua vaga própria), com lobby,
// prazo por fase, estatísticas e troféus. O estado fica no SQLite, então sobrevive a reinícios do bot.
const { BY_ID } = require('./games');
const { fail } = require('../core/errors');
const { fill } = require('./common');

const OPEN_LIMIT = 4, OPEN_WINDOW = 30 * 60_000, DEFAULT_WINDOW = 5 * 60_000, IDLE_RETRY = 60_000, MAX_PLAYERS = 40;
const handle = jid => '@' + String(jid).split('@')[0];

function createCollective({ raw, store, cards = null, events = null, now = Date.now, random = Math.random }) {
  const hydrate = row => row && ({
    id: row.id, chat: row.chat_jid, game: row.game, status: row.status, host: { key: row.host_key, jid: row.host_jid },
    players: JSON.parse(row.players), state: JSON.parse(row.state), createdAt: row.created_at, updatedAt: row.updated_at,
    deadlineAt: row.deadline_at, startedAt: row.started_at, finishedAt: row.finished_at, winners: row.winners ? JSON.parse(row.winners) : [], reason: row.reason,
  });
  const get = (chat, id) => hydrate(raw.prepare('SELECT * FROM fun_sessions WHERE chat_jid=? AND id=?').get(chat, id));
  const live = chat => raw.prepare("SELECT * FROM fun_sessions WHERE chat_jid=? AND status IN ('aberta','ativa') ORDER BY id").all(chat).map(hydrate);
  const liveOf = (chat, game) => live(chat).find(session => session.game === game) || null;
  const heavyLive = chat => live(chat).find(session => !BY_ID[session.game].light) || null;
  const lastState = (chat, game) => { const row = raw.prepare("SELECT state FROM fun_sessions WHERE chat_jid=? AND game=? AND status<>'aberta' ORDER BY id DESC LIMIT 1").get(chat, game); return row ? JSON.parse(row.state) : null; };
  const isPlayer = (session, key) => session.players.some(player => player.key === key);
  const environment = extra => ({ rng: random, now: now(), ...extra });

  // Recusa de jogada do motor vira aviso amigável; qualquer outro erro continua sendo falha de verdade.
  function guarded(fn, session = null) {
    try { return fn(); } catch (error) { if (error?.arena) fail('FUN_COLETIVA_MOVE', session ? fill(session.state?.people?.length ? session.state.people : session.players, error.message) : error.message); throw error; }
  }
  function build(engine, session, extra = {}) {
    return guarded(() => engine.create({ players: session.players, host: session.host, args: extra.args || [], people: extra.people || [], target: extra.target || null, last: lastState(session.chat, engine.id), ...environment({ admin: Boolean(extra.admin) }) }));
  }
  const windowOf = (engine, state, at) => { const due = engine.deadline?.(state); return Number.isFinite(due) ? due : at + DEFAULT_WINDOW; };
  const save = (session, fields = {}) => {
    const at = now();
    raw.prepare('UPDATE fun_sessions SET state=?,players=?,status=?,updated_at=?,deadline_at=?,started_at=?,finished_at=?,winners=?,reason=? WHERE id=?').run(
      JSON.stringify(session.state), JSON.stringify(session.players), fields.status || session.status, at, fields.deadlineAt ?? session.deadlineAt,
      fields.startedAt ?? session.startedAt ?? null, fields.finishedAt ?? null, fields.winners ? JSON.stringify(fields.winners) : null, fields.reason ?? session.reason ?? null, session.id);
  };

  function open(chat, engine, host, { args = [], people = [], target = null, admin = false } = {}) {
    if (!engine) fail('FUN_COLETIVA', 'Essa brincadeira não existe.');
    if (engine.light ? liveOf(chat, engine.id) : heavyLive(chat)) {
      const busy = engine.light ? liveOf(chat, engine.id) : heavyLive(chat);
      fail('FUN_COLETIVA_BUSY', `Já há ${BY_ID[busy.game].title} em andamento neste grupo (#${busy.id}). Espere acabar ou peça para um admin usar !sessao cancelar.`);
    }
    const recent = raw.prepare('SELECT count(*) n FROM fun_sessions WHERE chat_jid=? AND host_key=? AND created_at>=?').get(chat, host.key, now() - OPEN_WINDOW).n;
    if (recent >= OPEN_LIMIT) fail('FUN_COLETIVA_SPAM', 'Você já abriu muitas brincadeiras seguidas. Deixe outra pessoa escolher a próxima!');
    const at = now(), session = { chat, game: engine.id, host: { key: host.key, jid: host.jid }, players: [{ key: host.key, jid: host.jid }], state: {} };
    let status = 'aberta', deadline = at + (engine.lobby?.window || DEFAULT_WINDOW);
    if (!engine.lobby) { session.state = build(engine, session, { args, people, target, admin }); status = 'ativa'; deadline = windowOf(engine, session.state, at); }
    const info = raw.prepare('INSERT INTO fun_sessions(chat_jid,game,status,host_key,host_jid,players,state,created_at,updated_at,deadline_at,started_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(chat, engine.id, status, host.key, host.jid, JSON.stringify(session.players), JSON.stringify(session.state), at, at, deadline, status === 'ativa' ? at : null);
    return get(chat, Number(info.lastInsertRowid));
  }

  function join(chat, game, who) {
    const session = liveOf(chat, game);
    if (!session) fail('FUN_COLETIVA', 'Não há essa brincadeira aberta agora.');
    const engine = BY_ID[game];
    if (session.status !== 'aberta') fail('FUN_COLETIVA', 'A partida já começou. Espere a próxima!');
    if (isPlayer(session, who.key)) fail('FUN_COLETIVA', 'Você já está na lista.');
    if (session.players.length >= (engine.lobby.max || MAX_PLAYERS)) fail('FUN_COLETIVA', `A sala está cheia (${engine.lobby.max} jogadores).`);
    session.players.push({ key: who.key, jid: who.jid });
    save(session);
    return get(chat, session.id);
  }
  function leave(chat, game, who) {
    const session = liveOf(chat, game);
    if (!session || !isPlayer(session, who.key)) fail('FUN_COLETIVA', 'Você não está nessa brincadeira.');
    if (session.status === 'ativa' && !BY_ID[game].lobby) fail('FUN_COLETIVA', 'Essa brincadeira é aberta: é só parar de participar.');
    if (session.status === 'ativa') fail('FUN_COLETIVA', 'A partida já começou e não dá para sair no meio. Quem sumir perde a vez.');
    session.players = session.players.filter(player => player.key !== who.key);
    if (!session.players.length) { save(session, { status: 'cancelada', finishedAt: now(), reason: 'todos saíram' }); return get(chat, session.id); }
    if (session.host.key === who.key) {
      session.host = session.players[0];
      raw.prepare('UPDATE fun_sessions SET host_key=?,host_jid=? WHERE id=?').run(session.host.key, session.host.jid, session.id);
    }
    save(session);
    return get(chat, session.id);
  }

  function startNow(session, extra = {}) {
    const engine = BY_ID[session.game];
    if (session.players.length < engine.lobby.min) fail('FUN_COLETIVA', `Faltam jogadores: são precisos pelo menos ${engine.lobby.min} (há ${session.players.length}).`);
    session.state = build(engine, session, extra);
    session.status = 'ativa';
    save(session, { status: 'ativa', startedAt: now(), deadlineAt: windowOf(engine, session.state, now()) });
    return get(session.chat, session.id);
  }
  function start(chat, game, who, { admin = false, args = [] } = {}) {
    const session = liveOf(chat, game);
    if (!session) fail('FUN_COLETIVA', 'Não há essa brincadeira aberta agora.');
    if (session.status !== 'aberta') fail('FUN_COLETIVA', 'A partida já começou.');
    if (session.host.key !== who.key && !admin) fail('FUN_COLETIVA', `Só quem abriu (${handle(session.host.jid)}) ou um admin inicia a partida.`);
    return startNow(session, { args, admin });
  }
  function cancel(chat, game, who, { admin = false } = {}) {
    const session = game ? liveOf(chat, game) : live(chat)[0];
    if (!session) fail('FUN_COLETIVA', 'Não há brincadeira coletiva em andamento.');
    if (session.host.key !== who.key && !admin) fail('FUN_COLETIVA', `Só quem abriu (${handle(session.host.jid)}) ou um admin cancela.`);
    save(session, { status: 'cancelada', finishedAt: now(), reason: 'cancelada' });
    return get(chat, session.id);
  }

  // Grava o fim: estatísticas dos jogadores, vitórias, métricas extras e troféus.
  function finish(session, over) {
    const engine = BY_ID[session.game];
    const winners = [...new Set(over.winners || [])].filter(key => session.players.some(player => player.key === key) || over.allowOutsiders);
    save(session, { status: 'encerrada', finishedAt: now(), winners, reason: String(over.reason || '').slice(0, 160) });
    const trophies = [];
    if (!over.silent) {
      for (const player of session.players) store.bump(session.chat, player.key, 'coletivas_jogadas');
      for (const key of winners) { store.bump(session.chat, key, 'coletivas_vitorias'); store.bump(session.chat, key, `coletiva_${engine.id}_vitorias`); }
      for (const extra of over.bumps || []) store.bump(session.chat, extra.key, extra.metric, extra.amount || 1);
      for (const entry of over.hall || []) {
        const jid = session.players.find(player => player.key === entry.key)?.jid;
        if (jid) events?.addHall(session.chat, null, { category: entry.category, key: entry.key, jid, title: entry.title, points: entry.points || 0 });
      }
      for (const item of over.trophies || []) {
        const medal = cards?.award(session.chat, item.key, item.id);
        if (medal) trophies.push({ key: item.key, medal });
      }
    }
    return trophies;
  }
  function apply(session, result = {}) {
    const engine = BY_ID[session.game];
    let trophies = [];
    if (result.over) trophies = finish(session, result.over);
    else save(session, { deadlineAt: Number.isFinite(engine.deadline?.(session.state)) ? engine.deadline(session.state) : session.deadlineAt });
    return { session: get(session.chat, session.id), result, over: result.over || null, trophies };
  }

  const act = raw.transaction((chat, game, who, verb, input, { admin = false, dm = false, raw: original = '' } = {}) => {
    const session = liveOf(chat, game);
    if (!session) fail('FUN_COLETIVA', 'Não há essa brincadeira em andamento. Abra uma com o nome do comando.');
    const engine = BY_ID[game];
    if (session.status === 'aberta') fail('FUN_COLETIVA', 'A sala ainda está aberta. Esperem entrar gente e use "iniciar".');
    if (now() > session.deadlineAt) {
      const due = expireOne(session);
      return { ...due, expired: true };
    }
    if (!isPlayer(session, who.key)) {
      if (!engine.open) fail('FUN_COLETIVA', 'Você não está nessa partida. Quem chegou depois assiste e entra na próxima!');
      if (session.players.length >= MAX_PLAYERS) fail('FUN_COLETIVA', 'Essa brincadeira já tem participantes demais.');
      session.players.push({ key: who.key, jid: who.jid });
    }
    const result = guarded(() => engine.act(session.state, who, verb, input, environment({ admin, dm, raw: original })), session);
    return apply(session, result || {});
  });

  function expireOne(session) {
    const engine = BY_ID[session.game];
    if (session.status === 'aberta') {
      if (session.players.length >= engine.lobby.min) { const started = startNow(session); return { session: started, result: { text: '' }, over: null, trophies: [], started: true }; }
      save(session, { status: 'cancelada', finishedAt: now(), reason: 'faltaram jogadores' });
      return { session: get(session.chat, session.id), result: {}, over: null, trophies: [], cancelled: true };
    }
    const result = guarded(() => engine.tick(session.state, environment()), session) || null;
    if (!result) { save(session, { deadlineAt: now() + IDLE_RETRY }); return { session: get(session.chat, session.id), result: { silent: true }, over: null, trophies: [] }; }
    return apply(session, result);
  }
  // Encerra as fases vencidas (de um grupo ou de todos) e devolve o que mudou para ser anunciado.
  const tick = raw.transaction((chat = null) => {
    const out = [];
    for (let guard = 0; guard < 50; guard++) {
      const row = chat
        ? raw.prepare("SELECT * FROM fun_sessions WHERE chat_jid=? AND status IN ('aberta','ativa') AND deadline_at<=? ORDER BY id LIMIT 1").get(chat, now())
        : raw.prepare("SELECT * FROM fun_sessions WHERE status IN ('aberta','ativa') AND deadline_at<=? ORDER BY id LIMIT 1").get(now());
      if (!row) break;
      out.push(expireOne(hydrate(row)));
    }
    return out;
  });

  const history = (chat, limit = 8) => raw.prepare("SELECT * FROM fun_sessions WHERE chat_jid=? AND status IN ('encerrada','cancelada') ORDER BY id DESC LIMIT ?").all(chat, limit).map(hydrate);
  const wins = (chat, game = null) => raw.prepare(`SELECT member_key key,value FROM fun_stats WHERE chat_jid=? AND metric=? AND value>0 ORDER BY value DESC,member_key LIMIT 10`).all(chat, game ? `coletiva_${game}_vitorias` : 'coletivas_vitorias');

  return { open, join, leave, start, cancel, act, tick, get, live, liveOf, heavyLive, isPlayer, history, wins, MAX_PLAYERS };
}

module.exports = { createCollective, OPEN_LIMIT };
