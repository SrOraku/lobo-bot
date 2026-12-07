'use strict';
const { fold, bad, int, other, win } = require('../common');

const SIZE = 8, FLEET = [4, 3, 3, 2, 2], ROWS = 'abcdefgh';

function place(rng) {
  const grid = Array(SIZE * SIZE).fill(-1), ships = [];
  for (const [id, length] of FLEET.entries()) {
    for (let tries = 0; tries < 400; tries++) {
      const vertical = rng() < 0.5, row = int(rng, vertical ? SIZE - length + 1 : SIZE), col = int(rng, vertical ? SIZE : SIZE - length + 1);
      const cells = Array.from({ length }, (_, k) => (vertical ? row + k : row) * SIZE + (vertical ? col : col + k));
      if (cells.some(cell => grid[cell] !== -1)) continue;
      cells.forEach(cell => { grid[cell] = id; });
      ships.push({ cells, length, hits: 0 });
      break;
    }
  }
  if (ships.length !== FLEET.length) throw Error('Não consegui posicionar a frota.');
  return { grid, ships };
}
const sunk = ship => ship.hits >= ship.length;
const name = cell => ROWS[Math.floor(cell / SIZE)].toUpperCase() + (cell % SIZE + 1);

function sea(state, seat, own = false) {
  // seat = dono do mar; os tiros contra ele estão em state.shots[other(seat)].
  const shots = state.shots[other(seat)], fleet = state.fleets[seat];
  const lines = [`   ${Array.from({ length: SIZE }, (_, c) => c + 1).join(' ')}`];
  for (let r = 0; r < SIZE; r++) {
    const row = [];
    for (let c = 0; c < SIZE; c++) {
      const cell = r * SIZE + c, shot = shots[cell], id = fleet.grid[cell];
      row.push(shot === 'h' ? (sunk(fleet.ships[id]) ? '🔥' : '💥') : shot === 'm' ? '⚪' : own && id >= 0 ? '🚢' : '🌊');
    }
    lines.push(`${ROWS[r].toUpperCase()} ${row.join('')}`);
  }
  return lines.join('\n');
}

module.exports = {
  id: 'batalhanaval', title: 'BATALHA NAVAL', emoji: '🚢', about: 'Frota secreta 8×8: 5 navios (4, 3, 3, 2 e 2 casas)', usage: '!batalhanaval CASA (ex.: B5)', limit: 300_000, secret: true, SIZE, FLEET, place,
  create(rng) { return { fleets: [place(rng), place(rng)], shots: [{}, {}], turn: 0 }; },
  turn: state => state.turn,
  view: state => `🌊 *Mar de {p1}* (tiros de {p0})\n${sea(state, 1)}\n🌊 *Mar de {p0}* (tiros de {p1})\n${sea(state, 0)}\n💥 acerto • 🔥 afundado • ⚪ água`,
  hand: (state, seat) => `🚢 *Sua frota:*\n${sea(state, seat, true)}\n_${state.fleets[seat].ships.filter(ship => !sunk(ship)).length} de ${FLEET.length} navios ainda flutuam._`,
  move(state, seat, input) {
    const match = fold(input).replace(/\s+/g, '').match(/^([a-h])([1-8])$/);
    if (!match) bad('Diga a casa: letra A-H e número 1-8, por exemplo B5.');
    const cell = ROWS.indexOf(match[1]) * SIZE + Number(match[2]) - 1, foe = other(seat), fleet = state.fleets[foe];
    if (state.shots[seat][cell]) bad('Você já atirou nessa casa.');
    const id = fleet.grid[cell];
    if (id < 0) { state.shots[seat][cell] = 'm'; state.turn = foe; return { text: `⚪ {p${seat}} atirou em ${name(cell)}: água.` }; }
    state.shots[seat][cell] = 'h'; fleet.ships[id].hits++;
    if (fleet.ships.every(sunk)) return { text: `💥 {p${seat}} afundou o último navio!`, over: win(seat, 'frota inimiga afundada') };
    state.turn = foe;
    return { text: sunk(fleet.ships[id]) ? `🔥 {p${seat}} atirou em ${name(cell)}: *afundou* um navio de ${fleet.ships[id].length} casas!` : `💥 {p${seat}} atirou em ${name(cell)}: acertou!` };
  },
};
