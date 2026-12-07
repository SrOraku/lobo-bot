'use strict';
const { NUM, bad, other, win, draw } = require('../common');
const ROWS = 6, COLS = 7, DISC = ['🔴', '🟡'];
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

function connected(grid, row, col, seat) {
  return DIRS.some(([dr, dc]) => {
    let count = 1;
    for (const sign of [1, -1]) for (let k = 1; k < 4; k++) { const r = row + dr * k * sign, c = col + dc * k * sign; if (grid[r]?.[c] !== seat) break; count++; }
    return count >= 4;
  });
}

module.exports = {
  id: 'conecte4', title: 'CONECTE 4', emoji: '🔴', about: 'Ligue quatro peças em linha, coluna ou diagonal', usage: '!conecte4 COLUNA (1 a 7)', limit: 300_000, connected,
  create: () => ({ grid: Array.from({ length: ROWS }, () => Array(COLS).fill(null)), turn: 0, moves: 0 }),
  turn: state => state.turn,
  view: state => `${NUM.slice(1, COLS + 1).join('')}\n${state.grid.map(row => row.map(cell => (cell === null ? '⚪' : DISC[cell])).join('')).join('\n')}\n${DISC[0]} {p0} • ${DISC[1]} {p1}`,
  move(state, seat, input) {
    if (!/^[1-7]$/.test(String(input).trim())) bad('Escolha uma coluna de 1 a 7.');
    const col = Number(String(input).trim()) - 1;
    let row = ROWS - 1;
    while (row >= 0 && state.grid[row][col] !== null) row--;
    if (row < 0) bad('Essa coluna está cheia.');
    state.grid[row][col] = seat; state.moves++;
    if (connected(state.grid, row, col, seat)) return { text: `${DISC[seat]} {p${seat}} ligou quatro!`, over: win(seat, 'quatro em linha') };
    if (state.moves >= ROWS * COLS) return { text: '🤝 O tabuleiro encheu.', over: draw('tabuleiro cheio') };
    state.turn = other(seat);
    return { text: `${DISC[seat]} coluna ${col + 1}.` };
  },
};
