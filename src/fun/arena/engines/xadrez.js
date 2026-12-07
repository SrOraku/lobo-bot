'use strict';
const { fold, bad, other, win, draw } = require('../common');

// Xadrez completo: lances legais, roque, en passant, promoção, xeque-mate, afogamento,
// material insuficiente, regra dos 50 lances e tripla repetição. Índice = linha*8 + coluna (a1 = 0).
const FILES = 'abcdefgh', START = 'RNBQKBNRPPPPPPPP................................pppppppprnbqkbnr';
const sq = i => FILES[i % 8] + (Math.floor(i / 8) + 1);
const parse = text => FILES.indexOf(text[0]) + (Number(text[1]) - 1) * 8;
const isWhite = p => p !== '.' && p === p.toUpperCase();
const colorOf = p => (p === '.' ? -1 : isWhite(p) ? 0 : 1);
const KNIGHT = [[2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1]];
const KING = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROOK = KING.slice(0, 4), BISHOP = KING.slice(4);
const GLYPH = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙', k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

function create() { return { board: START, turn: 0, castle: 'KQkq', ep: -1, half: 0, full: 1, seen: {}, last: null }; }

function fromFen(fen) {
  const [placement, side, castle, ep, half = '0', full = '1'] = fen.trim().split(/\s+/);
  const rows = placement.split('/').reverse().map(rank => rank.replace(/\d/g, n => '.'.repeat(Number(n))));
  return { board: rows.join(''), turn: side === 'w' ? 0 : 1, castle: castle === '-' ? '' : castle, ep: ep === '-' ? -1 : parse(ep), half: Number(half), full: Number(full), seen: {}, last: null };
}

function attacked(board, target, by) {
  const r = Math.floor(target / 8), c = target % 8, get = (rr, cc) => (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? board[rr * 8 + cc] : null);
  const own = ch => (by === 0 ? ch.toUpperCase() : ch.toLowerCase());
  const pawnRow = by === 0 ? r - 1 : r + 1;
  for (const dc of [-1, 1]) if (get(pawnRow, c + dc) === own('p')) return true;
  for (const [dr, dc] of KNIGHT) if (get(r + dr, c + dc) === own('n')) return true;
  for (const [dr, dc] of KING) if (get(r + dr, c + dc) === own('k')) return true;
  for (const [dirs, kinds] of [[ROOK, 'rq'], [BISHOP, 'bq']]) for (const [dr, dc] of dirs) {
    let rr = r + dr, cc = c + dc;
    while (get(rr, cc) === '.') { rr += dr; cc += dc; }
    const piece = get(rr, cc);
    if (piece && piece !== '.' && kinds.includes(piece.toLowerCase()) && colorOf(piece) === by) return true;
  }
  return false;
}

function pseudo(state) {
  const { board, turn } = state, moves = [], push = (from, to, extra = {}) => moves.push({ from, to, ...extra });
  for (let from = 0; from < 64; from++) {
    const piece = board[from];
    if (colorOf(piece) !== turn) continue;
    const r = Math.floor(from / 8), c = from % 8, kind = piece.toLowerCase();
    if (kind === 'p') {
      const dir = turn === 0 ? 1 : -1, last = turn === 0 ? 7 : 0, start = turn === 0 ? 1 : 6, one = from + dir * 8;
      const add = (to, extra) => { if (Math.floor(to / 8) === last) for (const promo of 'qrbn') push(from, to, { ...extra, promo }); else push(from, to, extra); };
      if (board[one] === '.') { add(one); if (r === start && board[one + dir * 8] === '.') push(from, one + dir * 8, { double: true }); }
      for (const dc of [-1, 1]) {
        if (c + dc < 0 || c + dc > 7) continue;
        const to = one + dc;
        if (board[to] !== '.' && colorOf(board[to]) === other(turn)) add(to);
        else if (to === state.ep) push(from, to, { ep: true });
      }
    } else if (kind === 'n' || kind === 'k') {
      for (const [dr, dc] of kind === 'n' ? KNIGHT : KING) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr > 7 || cc < 0 || cc > 7) continue;
        if (colorOf(board[rr * 8 + cc]) !== turn) push(from, rr * 8 + cc);
      }
      if (kind === 'k') {
        const home = turn === 0 ? 4 : 60, foe = other(turn), rights = state.castle;
        if (from === home && !attacked(board, home, foe)) {
          if (rights.includes(turn === 0 ? 'K' : 'k') && board[home + 1] === '.' && board[home + 2] === '.' && !attacked(board, home + 1, foe) && !attacked(board, home + 2, foe) && board[home + 3] === (turn === 0 ? 'R' : 'r')) push(from, home + 2, { castle: 'K' });
          if (rights.includes(turn === 0 ? 'Q' : 'q') && board[home - 1] === '.' && board[home - 2] === '.' && board[home - 3] === '.' && !attacked(board, home - 1, foe) && !attacked(board, home - 2, foe) && board[home - 4] === (turn === 0 ? 'R' : 'r')) push(from, home - 2, { castle: 'Q' });
        }
      }
    } else {
      for (const [dr, dc] of kind === 'r' ? ROOK : kind === 'b' ? BISHOP : KING) {
        let rr = r + dr, cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const target = board[rr * 8 + cc];
          if (target === '.') push(from, rr * 8 + cc);
          else { if (colorOf(target) !== turn) push(from, rr * 8 + cc); break; }
          rr += dr; cc += dc;
        }
      }
    }
  }
  return moves;
}

function apply(state, move) {
  const board = [...state.board], piece = board[move.from], turn = state.turn;
  const capture = board[move.to] !== '.' || move.ep;
  board[move.from] = '.'; board[move.to] = move.promo ? (turn === 0 ? move.promo.toUpperCase() : move.promo) : piece;
  if (move.ep) board[move.to + (turn === 0 ? -8 : 8)] = '.';
  if (move.castle) { const home = turn === 0 ? 0 : 56; if (move.castle === 'K') { board[home + 7] = '.'; board[home + 5] = turn === 0 ? 'R' : 'r'; } else { board[home] = '.'; board[home + 3] = turn === 0 ? 'R' : 'r'; } }
  let castle = state.castle;
  const strip = chars => { for (const ch of chars) castle = castle.replace(ch, ''); };
  if (piece === 'K') strip('KQ'); if (piece === 'k') strip('kq');
  for (const [square, ch] of [[0, 'Q'], [7, 'K'], [56, 'q'], [63, 'k']]) if (move.from === square || move.to === square) strip(ch);
  return { board: board.join(''), turn: other(turn), castle, ep: move.double ? (move.from + move.to) / 2 : -1, half: capture || piece.toLowerCase() === 'p' ? 0 : state.half + 1, full: state.full + (turn === 1 ? 1 : 0), seen: state.seen, last: state.last };
}

const kingSquare = (board, turn) => board.indexOf(turn === 0 ? 'K' : 'k');
const inCheck = (state, turn = state.turn) => { const k = kingSquare(state.board, turn); return k >= 0 && attacked([...state.board], k, other(turn)); };
function legal(state) {
  return pseudo({ ...state, board: [...state.board] }).filter(move => {
    const next = apply({ ...state, board: [...state.board] }, move), k = next.board.indexOf(state.turn === 0 ? 'K' : 'k');
    return !attacked([...next.board], k, other(state.turn));
  });
}
function perft(state, depth) {
  if (depth === 0) return 1;
  let total = 0;
  for (const move of legal(state)) total += depth === 1 ? 1 : perft(apply(state, move), depth - 1);
  return total;
}
const key = state => `${state.board}${state.turn}${state.castle}${state.ep}`;
function insufficient(board) {
  const rest = [...board].filter(p => p !== '.' && p.toLowerCase() !== 'k').map(p => p.toLowerCase());
  return rest.length === 0 || (rest.length === 1 && 'bn'.includes(rest[0]));
}
const san = move => `${sq(move.from)}${sq(move.to)}${move.promo || ''}`;

function parseMove(text, moves) {
  const value = fold(text).replace(/[\s\-x:=+#]/g, '');
  if (/^(o-?o|0-?0|oo|00)$/.test(value)) return moves.filter(m => m.castle === 'K');
  if (/^(ooo|000)$/.test(value)) return moves.filter(m => m.castle === 'Q');
  const match = value.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/);
  if (!match) bad('Escreva o lance em coordenadas, por exemplo e2e4 (promoção: e7e8q) ou O-O para roque.');
  const [, from, to, promo] = match;
  const list = moves.filter(m => m.from === parse(from) && m.to === parse(to));
  if (!list.length) return list;
  if (list[0].promo) return list.filter(m => m.promo === (promo || 'q'));
  return list;
}

module.exports = {
  id: 'xadrez', title: 'XADREZ', emoji: '♟️', about: 'Xadrez completo com todas as regras (lances em coordenadas)', usage: '!xadrez e2e4 • roque: !xadrez O-O • promoção: !xadrez e7e8q', limit: 600_000, fromFen, legal, apply, perft, inCheck, attacked, san,
  create,
  turn: state => state.turn,
  view(state) {
    const lines = [];
    for (let r = 7; r >= 0; r--) lines.push(`${r + 1} ${Array.from({ length: 8 }, (_, c) => { const p = state.board[r * 8 + c]; return p === '.' ? ((r + c) % 2 === 0 ? '▪' : '▫') : GLYPH[p]; }).join(' ')}`);
    lines.push('  a b c d e f g h');
    return `\`\`\`\n${lines.join('\n')}\n\`\`\`\n♔ {p0} • ♚ {p1}${state.last ? `\n🕘 Último lance: ${state.last}` : ''}${inCheck(state) ? '\n⚠️ *Xeque!*' : ''}`;
  },
  move(state, seat, input) {
    const moves = legal(state), chosen = parseMove(input, moves);
    if (!chosen.length) bad(`Lance ilegal. ${inCheck(state) ? 'Você está em xeque. ' : ''}Tente outro (ex.: e2e4).`);
    const move = chosen[0], piece = state.board[move.from], next = apply(state, move);
    const label = `${GLYPH[piece]} ${sq(move.from)}→${sq(move.to)}${move.promo ? '=' + GLYPH[seat === 0 ? move.promo.toUpperCase() : move.promo] : ''}${move.castle ? ' (roque)' : ''}`;
    Object.assign(state, { board: next.board, turn: next.turn, castle: next.castle, ep: next.ep, half: next.half, full: next.full, last: `${label}` });
    const repeats = (state.seen[key(state)] = (state.seen[key(state)] || 0) + 1);
    const text = `${label} — {p${seat}}`;
    const foeMoves = legal(state);
    if (!foeMoves.length) return inCheck(state) ? { text: `${text}\n♚ *Xeque-mate!*`, over: win(seat, 'xeque-mate') } : { text: `${text}\n🤝 Rei afogado.`, over: draw('rei afogado') };
    if (insufficient(state.board)) return { text, over: draw('material insuficiente') };
    if (state.half >= 100) return { text, over: draw('regra dos 50 lances') };
    if (repeats >= 3) return { text, over: draw('tripla repetição') };
    return { text };
  },
};
