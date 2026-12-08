'use strict';

// Partidas da arena: criação, jogadas, desistência, tempo limite, histórico e placar.
// Tudo é gravado no SQLite, então uma partida sobrevive a reinícios do bot.
const { BY_ID } = require('./engines');
const { fail } = require('../core/errors');
const handle = jid => '@' + String(jid).split('@')[0];
const { other, win, draw } = require('./common');

const MAX_ACTIVE_PER_CHAT = 8;
const SECOND_STATS = Object.freeze({ vitoria: 'arena_vitorias', derrota: 'arena_derrotas', empate: 'arena_empates', partida: 'arena_partidas' });

function createArena({ raw, store, now = Date.now, random = Math.random }) {
  const limitOf = (engine, state) => (typeof engine.limit === 'function' ? engine.limit(state) : engine.limit || 300_000);
  const hydrate = row => row && ({
    id: row.id, chat: row.chat_jid, game: row.game, status: row.status, seats: [{ key: row.p0_key, jid: row.p0_jid }, { key: row.p1_key, jid: row.p1_jid }],
    state: JSON.parse(row.state), turns: row.turns, createdAt: row.created_at, updatedAt: row.updated_at, deadlineAt: row.deadline_at,
    finishedAt: row.finished_at, winner: row.winner, result: row.result, reason: row.reason,
  });
  const seatOf = (match, key) => match.seats.findIndex(seat => seat.key === key);
  const engineOf = match => BY_ID[match.game];

  const get = (chat, id) => hydrate(raw.prepare('SELECT * FROM fun_matches WHERE chat_jid=? AND id=?').get(chat, id));
  const activeFor = (chat, key) => hydrate(raw.prepare("SELECT * FROM fun_matches WHERE chat_jid=? AND status='ativa' AND (p0_key=? OR p1_key=?) ORDER BY id DESC LIMIT 1").get(chat, key, key));
  const activeIn = chat => raw.prepare("SELECT * FROM fun_matches WHERE chat_jid=? AND status='ativa' ORDER BY id").all(chat).map(hydrate);

  function create(chat, game, a, b) {
    const engine = BY_ID[game];
    if (!engine) fail('FUN_ARENA', 'Esse jogo não existe na arena.');
    if (a.key === b.key) fail('FUN_ARENA', 'Escolha outra pessoa para jogar com você.');
    for (const person of [a, b]) if (activeFor(chat, person.key)) fail('FUN_ARENA_BUSY', `${handle(person.jid)} já está em uma partida. Termine ou use !desistir.`);
    if (raw.prepare("SELECT count(*) n FROM fun_matches WHERE chat_jid=? AND status='ativa'").get(chat).n >= MAX_ACTIVE_PER_CHAT) fail('FUN_ARENA_FULL', 'A arena deste grupo está cheia agora. Esperem uma partida acabar.');
    const state = engine.create(random), at = now();
    const info = raw.prepare('INSERT INTO fun_matches(chat_jid,game,status,p0_key,p0_jid,p1_key,p1_jid,state,turns,created_at,updated_at,deadline_at) VALUES(?,?,?,?,?,?,?,?,0,?,?,?)')
      .run(chat, game, 'ativa', a.key, a.jid, b.key, b.jid, JSON.stringify(state), at, at, at + limitOf(engine, state));
    return get(chat, Number(info.lastInsertRowid));
  }

  function record(match, over, how) {
    const at = now(), result = over.winner === null ? 'empate' : how;
    const changes = raw.prepare("UPDATE fun_matches SET status='encerrada',winner=?,result=?,reason=?,finished_at=?,updated_at=?,state=?,turns=? WHERE id=? AND status='ativa'")
      .run(over.winner, result, String(over.reason || '').slice(0, 160), at, at, JSON.stringify(match.state), match.turns, match.id).changes;
    if (!changes) return false;
    for (const seat of [0, 1]) {
      const { key } = match.seats[seat];
      store.bump(match.chat, key, SECOND_STATS.partida);
      if (over.winner === null) store.bump(match.chat, key, SECOND_STATS.empate);
      else store.bump(match.chat, key, over.winner === seat ? SECOND_STATS.vitoria : SECOND_STATS.derrota);
    }
    return true;
  }

  // Jogada recusada pelo motor vira aviso amigável; qualquer outro erro continua sendo falha de verdade.
  function move(engine, state, seat, input) {
    try { return engine.move(state, seat, input, random); } catch (error) { if (error?.arena) fail('FUN_ARENA_MOVE', error.message); throw error; }
  }

  // Um prazo vencido é gravado ANTES de avisar: lançar o aviso dentro da transação desfaria o encerramento.
  const expiredNotice = (due, label) => fail('FUN_ARENA_TIMEOUT', `${label} ${due.text}`);

  // Aplica uma jogada. Se o motor recusar, nada é salvo.
  const playTx = raw.transaction((chat, key, input, game) => {
    const match = activeFor(chat, key);
    if (!match) fail('FUN_ARENA', 'Você não está em nenhuma partida. Convide alguém com o nome do jogo e @pessoa.');
    if (game && match.game !== game) fail('FUN_ARENA_OTHER', `Você está em uma partida de ${BY_ID[match.game].title.toLowerCase()} (use !${match.game}). Para sair, !desistir.`);
    if (now() > match.deadlineAt) return { expired: expireOne(match), label: `O tempo da partida #${match.id} acabou.` };
    const engine = engineOf(match), seat = seatOf(match, key), turn = engine.turn(match.state);
    if (turn !== -1 && turn !== seat) fail('FUN_ARENA_TURN', 'Ainda não é a sua vez. Espere o adversário jogar.');
    const result = move(engine, match.state, seat, input) || {};
    match.turns++;
    if (result.over) record(match, result.over, 'vitoria');
    else raw.prepare('UPDATE fun_matches SET state=?,turns=?,updated_at=?,deadline_at=? WHERE id=?').run(JSON.stringify(match.state), match.turns, now(), now() + limitOf(engine, match.state), match.id);
    return { match: get(chat, match.id), seat, text: result.text || '', over: result.over || null, quiet: Boolean(result.quiet), drew: Boolean(result.drew) };
  });
  const play = (...args) => { const out = playTx(...args); if (out.expired) expiredNotice(out.expired, out.label); return out; };

  // Votos de quem assiste (batalha de memes).
  const voteTx = raw.transaction((chat, key, input) => {
    const candidates = activeIn(chat).filter(match => engineOf(match).vote && match.state.phase === 'votos' && seatOf(match, key) < 0);
    if (!candidates.length) fail('FUN_ARENA', 'Não há batalha de memes aberta para votar (ou você é um dos jogadores).');
    const match = candidates.at(-1), engine = engineOf(match);
    if (now() > match.deadlineAt) return { expired: expireOne(match), label: 'A votação acabou.' };
    let result;
    try { result = engine.castVote(match.state, key, input) || {}; } catch (error) { if (error?.arena) fail('FUN_ARENA_MOVE', error.message); throw error; }
    if (result.over) record(match, result.over, 'vitoria');
    else raw.prepare('UPDATE fun_matches SET state=? WHERE id=?').run(JSON.stringify(match.state), match.id);
    return { match: get(chat, match.id), text: result.text || '', over: result.over || null, quiet: Boolean(result.quiet) };
  });
  const vote = (...args) => { const out = voteTx(...args); if (out.expired) expiredNotice(out.expired, out.label); return out; };

  const resign = raw.transaction((chat, key) => {
    const match = activeFor(chat, key);
    if (!match) fail('FUN_ARENA', 'Você não está em nenhuma partida.');
    const seat = seatOf(match, key);
    record(match, win(other(seat), 'desistência'), 'desistencia');
    return get(chat, match.id);
  });

  function timeoutOf(match) {
    const engine = engineOf(match);
    if (engine.timeout) return engine.timeout(match.state);
    const turn = engine.turn(match.state);
    return turn === -1 ? draw('tempo esgotado') : win(other(turn), 'tempo esgotado');
  }
  function expireOne(match) {
    const over = timeoutOf(match);
    record(match, over, 'tempo');
    return { match: get(match.chat, match.id), over, text: over.winner === null ? 'Terminou empatada por falta de resposta.' : 'A partida terminou por tempo.' };
  }
  // Encerra as partidas vencidas (de um grupo ou de todos) e devolve o que mudou para ser anunciado.
  const expireDue = raw.transaction((chat = null) => {
    const rows = chat
      ? raw.prepare("SELECT * FROM fun_matches WHERE chat_jid=? AND status='ativa' AND deadline_at<=?").all(chat, now())
      : raw.prepare("SELECT * FROM fun_matches WHERE status='ativa' AND deadline_at<=? ORDER BY id LIMIT 50").all(now());
    return rows.map(hydrate).map(expireOne);
  });

  function history(chat, key, page = 1) {
    const where = "chat_jid=? AND status='encerrada' AND (p0_key=? OR p1_key=?)";
    const total = raw.prepare(`SELECT count(*) n FROM fun_matches WHERE ${where}`).get(chat, key, key).n;
    const rows = raw.prepare(`SELECT * FROM fun_matches WHERE ${where} ORDER BY id DESC LIMIT 8 OFFSET ?`).all(chat, key, key, (page - 1) * 8).map(hydrate);
    return { total, pages: Math.max(1, Math.ceil(total / 8)), page, rows };
  }
  function scoreboard(chat, game = null) {
    const filter = game ? 'AND game=?' : '', args = game ? [chat, game, chat, game] : [chat, chat];
    return raw.prepare(`
      SELECT key, MAX(jid) jid, SUM(w) wins, SUM(l) losses, SUM(d) draws, COUNT(*) played FROM (
        SELECT p0_key key, p0_jid jid, winner=0 w, winner=1 l, winner IS NULL d FROM fun_matches WHERE chat_jid=? AND status='encerrada' ${filter}
        UNION ALL
        SELECT p1_key, p1_jid, winner=1, winner=0, winner IS NULL FROM fun_matches WHERE chat_jid=? AND status='encerrada' ${filter}
      ) GROUP BY key ORDER BY wins DESC, draws DESC, played ASC, key ASC LIMIT 10`).all(...args);
  }
  const headToHead = (chat, a, b) => {
    const rows = raw.prepare("SELECT winner,p0_key FROM fun_matches WHERE chat_jid=? AND status='encerrada' AND ((p0_key=? AND p1_key=?) OR (p0_key=? AND p1_key=?))").all(chat, a, b, b, a);
    return rows.reduce((sum, row) => { if (row.winner === null) sum.draws++; else if ((row.winner === 0 ? row.p0_key : (row.p0_key === a ? b : a)) === a) sum.a++; else sum.b++; return sum; }, { a: 0, b: 0, draws: 0 });
  };

  return { create, activeFor, activeIn, get, play, vote, resign, expireDue, history, scoreboard, headToHead, seatOf, engineOf, limitOf, MAX_ACTIVE_PER_CHAT };
}

module.exports = { createArena, MAX_ACTIVE_PER_CHAT };
