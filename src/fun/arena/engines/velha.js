'use strict';
const { NUM, bad, other, win, draw } = require('../common');
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const MARK = ['❌', '⭕'];

module.exports = {
  id: 'jogodavelha', title: 'JOGO DA VELHA', emoji: '⭕', about: 'Três em linha no tabuleiro 3×3', usage: '!jogodavelha NÚMERO (1 a 9)', limit: 300_000,
  create: () => ({ board: Array(9).fill(null), turn: 0 }),
  turn: state => state.turn,
  view: state => [0, 3, 6].map(row => [0, 1, 2].map(col => { const cell = state.board[row + col]; return cell === null ? NUM[row + col + 1] : MARK[cell]; }).join('')).join('\n') + `\n${MARK[0]} {p0} • ${MARK[1]} {p1}`,
  move(state, seat, input) {
    const value = String(input).trim();
    if (!/^[1-9]$/.test(value)) bad('Escolha uma casa livre de 1 a 9.');
    const index = Number(value) - 1;
    if (state.board[index] !== null) bad('Essa casa já está ocupada.');
    state.board[index] = seat;
    if (LINES.some(line => line.every(cell => state.board[cell] === seat))) return { text: `${MARK[seat]} {p${seat}} fechou uma linha!`, over: win(seat, 'três em linha') };
    if (state.board.every(cell => cell !== null)) return { text: '🤝 Deu velha!', over: draw('tabuleiro cheio') };
    state.turn = other(seat);
    return { text: `${MARK[seat]} casa ${index + 1}.` };
  },
};
