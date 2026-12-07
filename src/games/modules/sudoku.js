'use strict';
const { mono, progress } = require('../../ui/text');
const random = require('../random');
// facil = 4×4 (blocos 2×2); normal e dificil = 9×9 (blocos 3×3), sempre com uma única solução.
const LEVELS = { facil: { n: 4, box: 2, holes: 8, points: 25 }, normal: { n: 9, box: 3, holes: 44, points: 50 }, dificil: { n: 9, box: 3, holes: 54, points: 70 } };
const HINT_COST = 10, NODE_LIMIT = 20000;
const LETTERS = 'abcdefghi';

// Solução completa por um padrão base + trocas que preservam as regras (rótulos, linhas, colunas, faixas).
function fullGrid(state, n, box) {
  const labels = shuffle(Array.from({ length: n }, (_, i) => i + 1), state);
  const order = () => shuffle(Array.from({ length: box }, (_, i) => i), state).flatMap(band => shuffle(Array.from({ length: box }, (_, i) => i), state).map(k => band * box + k));
  const rows = order(), cols = order();
  return rows.map(r => cols.map(c => labels[(box * (r % box) + Math.floor(r / box) + c) % n])).flat();
}
function shuffle(list, state) { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = random.int(state, i + 1); [out[i], out[j]] = [out[j], out[i]]; } return out; }

// Conta soluções (para no limite) com a casa mais restrita primeiro.
function solutions(cells, n, box, limit = 2) {
  const grid = [...cells];
  const peers = index => { const r = Math.floor(index / n), c = index % n, set = new Set(); for (let k = 0; k < n; k++) { set.add(r * n + k); set.add(k * n + c); } const br = r - (r % box), bc = c - (c % box); for (let y = 0; y < box; y++) for (let x = 0; x < box; x++) set.add((br + y) * n + bc + x); set.delete(index); return [...set]; };
  const near = Array.from({ length: n * n }, (_, index) => peers(index));
  let found = 0, nodes = 0;
  const candidates = index => { const used = new Set(near[index].map(p => grid[p])); const list = []; for (let v = 1; v <= n; v++) if (!used.has(v)) list.push(v); return list; };
  (function search() {
    if (found >= limit || nodes++ > NODE_LIMIT) return;
    let best = -1, options = null;
    for (let index = 0; index < grid.length; index++) {
      if (grid[index]) continue;
      const list = candidates(index);
      if (!list.length) return;
      if (!options || list.length < options.length) { best = index; options = list; if (list.length === 1) break; }
    }
    if (best < 0) { found++; return; }
    for (const value of options) { grid[best] = value; search(); if (found >= limit) { grid[best] = 0; return; } }
    grid[best] = 0;
  })();
  return nodes > NODE_LIMIT ? limit : found;
}

function puzzle(state, level) {
  const solution = fullGrid(state, level.n, level.box), cells = [...solution];
  let removed = 0;
  for (const index of shuffle(Array.from({ length: cells.length }, (_, i) => i), state)) {
    if (removed >= level.holes) break;
    const keep = cells[index]; cells[index] = 0;
    if (solutions(cells, level.n, level.box) === 1) removed++; else cells[index] = keep;
  }
  return { solution, cells };
}
const cellName = (n, index) => LETTERS[Math.floor(index / n)].toUpperCase() + (index % n + 1);
function conflicts(state) {
  const { n, box } = LEVELS[state.difficulty], bad = new Set();
  for (let a = 0; a < n * n; a++) for (let b = a + 1; b < n * n; b++) {
    if (!state.grid[a] || state.grid[a] !== state.grid[b]) continue;
    const sameRow = Math.floor(a / n) === Math.floor(b / n), sameCol = a % n === b % n;
    const sameBox = Math.floor(a / n / box) === Math.floor(b / n / box) && Math.floor((a % n) / box) === Math.floor((b % n) / box);
    if (sameRow || sameCol || sameBox) { bad.add(a); bad.add(b); }
  }
  return bad;
}

module.exports = {
  id: 'sudoku', aliases: [], title: '🔢 SUDOKU DA ALCATEIA', description: 'Preencha a grade sem repetir números', fun: true, LEVELS, solutions, fullGrid, puzzle,
  start(pick, { difficulty = 'normal' } = {}) {
    const level = LEVELS[difficulty] || LEVELS.normal, state = { seed: random.seed(pick), difficulty: LEVELS[difficulty] ? difficulty : 'normal', hints: 0, moves: 0 };
    const made = puzzle(state, level);
    return { ...state, solution: made.solution, given: made.cells, grid: [...made.cells] };
  },
  view(state) {
    const { n, box } = LEVELS[state.difficulty];
    const header = '   ' + Array.from({ length: n }, (_, c) => (c && c % box === 0 ? '│ ' : '') + (c + 1) + ' ').join('');
    const lines = [header];
    for (let r = 0; r < n; r++) {
      if (r && r % box === 0) lines.push('  ' + '─'.repeat(n * 2 + n / box));
      lines.push(`${LETTERS[r].toUpperCase()}  ` + Array.from({ length: n }, (_, c) => (c && c % box === 0 ? '│ ' : '') + (state.grid[r * n + c] || '·') + ' ').join(''));
    }
    const filled = state.grid.filter(Boolean).length;
    return `${mono(lines.join('\n'))}\n${progress(filled, n * n)}\n> _Preencha com_ ${mono('A1 5')} _(linha, coluna, número) •_ ${mono('A1 0')} _apaga •_ ${mono('verificar')} • ${mono('dica')} _(−10 pts)_`;
  },
  advance(state, input) {
    const { n, points } = LEVELS[state.difficulty];
    if (input === 'verificar') {
      const wrong = state.grid.filter((value, index) => value && value !== state.solution[index]).length;
      return { state, text: conflicts(state).size ? `⚠️ _Há números repetidos em linha, coluna ou bloco._ Células erradas: ${mono(wrong)}.` : wrong ? `🔎 _Sem repetições, mas há ${mono(wrong)} célula(s) fora do lugar certo._` : '✅ _Tudo certo até agora!_' };
    }
    if (input === 'dica') {
      const empty = state.grid.map((value, index) => (value ? -1 : index)).filter(index => index >= 0);
      const wrong = state.grid.map((value, index) => (value && value !== state.solution[index] && !state.given[index] ? index : -1)).filter(index => index >= 0);
      const pool = empty.length ? empty : wrong;
      if (!pool.length) throw Error('Não há o que revelar.');
      const index = pool[random.int(state, pool.length)];
      state.grid[index] = state.solution[index]; state.hints++;
      return finish(state, `💡 *Dica:* ${mono(cellName(n, index))} = ${mono(state.solution[index])}.`, points);
    }
    const match = input.match(/^([a-i])\s*([1-9])\s*(?:=|\s)?\s*([0-9]|limpar|x)$/);
    if (!match) throw Error('Use linha, coluna e número: A1 5. Para apagar: A1 0. Também: verificar e dica.');
    const row = LETTERS.indexOf(match[1]), col = Number(match[2]) - 1, value = match[3] === 'limpar' || match[3] === 'x' ? 0 : Number(match[3]);
    if (row >= n || col >= n) throw Error(`Essa grade vai de A1 até ${LETTERS[n - 1].toUpperCase()}${n}.`);
    if (value > n) throw Error(`Use números de 1 a ${n}.`);
    const index = row * n + col;
    if (state.given[index]) throw Error('Essa casa já vem preenchida e não pode mudar.');
    state.grid[index] = value; state.moves++;
    return finish(state, value ? `✍️ ${mono(cellName(n, index))} ← ${mono(value)}` : `🧽 ${mono(cellName(n, index))} apagada.`, points);
  },
};
function finish(state, text, points) {
  if (state.grid.every((value, index) => value === state.solution[index])) {
    return { state, text: `${text}\n🏆 *Sudoku completo!*`, finished: true, won: true, points: Math.max(10, points - state.hints * HINT_COST) };
  }
  return { state, text };
}
