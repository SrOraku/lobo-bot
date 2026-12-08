'use strict';
const { bad, other, win, draw } = require('../common');

// Damas brasileiras: tabuleiro 8×8, captura obrigatória (inclusive para trás), regra da maioria,
// dama voadora e peça capturada só sai no fim da jogada. a1 é a casa escura do canto das brancas.
const N = 8, DIRS = [[1, 1], [1, -1], [-1, 1], [-1, -1]], QUIET_LIMIT = 40;
const row = i => Math.floor(i / N), col = i => i % N;
const square = i => 'abcdefgh'[col(i)] + (row(i) + 1);
const parseSquare = text => ('abcdefgh'.indexOf(text[0]) + (Number(text[1]) - 1) * N);
const inside = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
const mine = (piece, seat) => (seat === 0 ? piece === 'w' || piece === 'W' : piece === 'b' || piece === 'B');
const isKing = piece => piece === 'W' || piece === 'B';
const SYMBOL = { w: '⚪', W: '🌕', b: '⚫', B: '🌑' };

function initialBoard() {
  const board = Array(N * N).fill('.');
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if ((r + c) % 2 === 0) { if (r < 3) board[r * N + c] = 'w'; else if (r > 4) board[r * N + c] = 'b'; }
  return board;
}

// Sequências completas de captura de uma peça (a casa de origem conta como vazia durante o lance).
function captureSequences(board, from, seat) {
  const piece = board[from], king = isKing(piece), work = [...board]; work[from] = '.';
  const out = [];
  (function walk(at, taken, path) {
    let extended = false;
    for (const [dr, dc] of DIRS) {
      let r = row(at) + dr, c = col(at) + dc;
      if (king) while (inside(r, c) && work[r * N + c] === '.') { r += dr; c += dc; }
      if (!inside(r, c)) continue;
      const enemy = r * N + c;
      if (work[enemy] === '.' || mine(work[enemy], seat) || taken.includes(enemy)) continue;
      let lr = r + dr, lc = c + dc;
      const landings = [];
      while (inside(lr, lc) && work[lr * N + lc] === '.') { landings.push(lr * N + lc); if (!king) break; lr += dr; lc += dc; }
      for (const landing of landings) { extended = true; walk(landing, [...taken, enemy], [...path, landing]); }
    }
    if (!extended && taken.length) out.push({ path, caps: taken });
  })(from, [], [from]);
  return out;
}

function legalMoves(state, seat) {
  const pieces = state.board.map((piece, index) => (mine(piece, seat) ? index : -1)).filter(index => index >= 0);
  const captures = pieces.flatMap(from => captureSequences(state.board, from, seat));
  if (captures.length) { const best = Math.max(...captures.map(m => m.caps.length)); return captures.filter(m => m.caps.length === best); }
  const moves = [];
  for (const from of pieces) {
    const king = isKing(state.board[from]), forward = seat === 0 ? 1 : -1;
    for (const [dr, dc] of DIRS) {
      if (!king && dr !== forward) continue;
      let r = row(from) + dr, c = col(from) + dc;
      while (inside(r, c) && state.board[r * N + c] === '.') { moves.push({ path: [from, r * N + c], caps: [] }); if (!king) break; r += dr; c += dc; }
    }
  }
  return moves;
}

function describe(move) { return move.path.map(square).join(' → '); }

module.exports = {
  id: 'damas', title: 'DAMAS', emoji: '⚪', about: 'Damas brasileiras: captura obrigatória e dama voadora', usage: '!damas c3 d4 (várias casas para capturas em sequência)', limit: 300_000, legalMoves, captureSequences, square, parseSquare,
  create: () => ({ board: initialBoard(), turn: 0, quiet: 0 }),
  turn: state => state.turn,
  view(state) {
    const rows = [];
    for (let r = N - 1; r >= 0; r--) rows.push(`${r + 1} ${Array.from({ length: N }, (_, c) => (state.board[r * N + c] === '.' ? ((r + c) % 2 === 0 ? '⬛' : '⬜') : SYMBOL[state.board[r * N + c]])).join('')}`);
    const count = seat => state.board.filter(piece => mine(piece, seat)).length;
    return `${rows.join('\n')}\n  ａｂｃｄｅｆｇｈ\n⚪🌕 {p0}: ${count(0)} • ⚫🌑 {p1}: ${count(1)}`;
  },
  move(state, seat, input) {
    const squares = (String(input).toLowerCase().match(/[a-h][1-8]/g) || []).map(parseSquare);
    if (squares.length < 2) bad('Diga as casas: de onde sai e para onde vai (ex.: c3 d4). Em capturas em sequência, liste todas as casas.');
    const legal = legalMoves(state, seat), mustCapture = legal.some(m => m.caps.length);
    let chosen = legal.filter(m => m.path.length === squares.length && m.path.every((s, i) => s === squares[i]));
    if (!chosen.length) chosen = legal.filter(m => m.path[0] === squares[0] && m.path.at(-1) === squares.at(-1));
    if (chosen.length > 1) bad(`Há mais de um caminho possível: informe todas as casas. Opções: ${chosen.slice(0, 4).map(describe).join(' | ')}`);
    if (!chosen.length) bad(mustCapture ? `Captura obrigatória (a que come mais peças). Opções: ${legal.slice(0, 5).map(describe).join(' | ')}` : 'Jogada inválida. As peças andam uma casa na diagonal para a frente; a dama anda quantas casas quiser.');
    const [move] = chosen, piece = state.board[move.path[0]];
    state.board[move.path[0]] = '.';
    for (const cap of move.caps) state.board[cap] = '.';
    const end = move.path.at(-1);
    const crowned = !isKing(piece) && row(end) === (seat === 0 ? N - 1 : 0);
    state.board[end] = crowned ? piece.toUpperCase() : piece;
    state.quiet = move.caps.length || !isKing(piece) ? 0 : state.quiet + 1;
    state.last = describe(move);
    const text = `${SYMBOL[state.board[end]]} {p${seat}}: ${describe(move)}${move.caps.length ? ` (capturou ${move.caps.length})` : ''}${crowned ? ' 👑 virou dama!' : ''}`;
    const foe = other(seat);
    if (!legalMoves(state, foe).length) return { text, over: win(seat, state.board.some(p => mine(p, foe)) ? 'adversário sem jogadas' : 'sem peças para o adversário') };
    if (state.quiet >= QUIET_LIMIT) return { text, over: draw('20 lances de damas sem captura') };
    state.turn = foe;
    return { text };
  },
};
