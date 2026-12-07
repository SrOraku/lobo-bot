'use strict';
const { mono } = require('../../ui/text');
const random = require('../random');
const CELLS = { facil: 4, normal: 5, dificil: 7 }, BASE = { facil: 30, normal: 45, dificil: 60 };
const MOVES = { cima: [-1, 0], baixo: [1, 0], esquerda: [0, -1], direita: [0, 1] };
const WORDS = {
  cima: 'cima', c: 'cima', w: 'cima', n: 'cima', norte: 'cima', baixo: 'baixo', b: 'baixo', s: 'baixo', sul: 'baixo',
  esquerda: 'esquerda', esq: 'esquerda', a: 'esquerda', o: 'esquerda', oeste: 'esquerda', direita: 'direita', dir: 'direita', d: 'direita', l: 'direita', leste: 'direita',
};
const MAX_STEPS = 12;

// Labirinto perfeito (um único caminho entre quaisquer dois pontos) pelo método da busca em profundidade.
function carve(state, cells) {
  const size = cells * 2 + 1, grid = Array.from({ length: size }, () => Array(size).fill('#'));
  const stack = [[1, 1]]; grid[1][1] = ' ';
  while (stack.length) {
    const [r, c] = stack.at(-1);
    const options = Object.values(MOVES).map(([dr, dc]) => [r + dr * 2, c + dc * 2, dr, dc]).filter(([y, x]) => y > 0 && x > 0 && y < size - 1 && x < size - 1 && grid[y][x] === '#');
    if (!options.length) { stack.pop(); continue; }
    const [y, x, dr, dc] = options[random.int(state, options.length)];
    grid[r + dr][c + dc] = ' '; grid[y][x] = ' ';
    stack.push([y, x]);
  }
  return grid.map(row => row.join(''));
}
function shortest(rows, from, to) {
  const seen = new Set([from.join()]), queue = [[from, 0]];
  while (queue.length) {
    const [[r, c], steps] = queue.shift();
    if (r === to[0] && c === to[1]) return steps;
    for (const [dr, dc] of Object.values(MOVES)) {
      const y = r + dr, x = c + dc;
      if (rows[y]?.[x] === ' ' && !seen.has([y, x].join())) { seen.add([y, x].join()); queue.push([[y, x], steps + 1]); }
    }
  }
  return Infinity;
}
// Passos pedidos: "direita direita baixo", "direita 3" (repete) ou "dir3".
function parse(input) {
  const steps = [];
  for (const raw of input.split(/\s+/).filter(Boolean)) {
    const match = raw.match(/^([a-z]+?)(\d{1,2})?$/);
    if (/^\d{1,2}$/.test(raw)) { if (!steps.length) throw Error('Diga a direção antes do número, por exemplo: direita 3.'); for (let index = 1; index < Number(raw); index++) steps.push(steps.at(-1)); continue; }
    const direction = WORDS[match?.[1] ?? raw];
    if (!direction) throw Error('Use cima, baixo, esquerda ou direita (também w a s d). Exemplo: direita 3 baixo.');
    for (let index = 0; index < Number(match[2] || 1); index++) steps.push(direction);
  }
  if (!steps.length) throw Error('Diga para onde ir: cima, baixo, esquerda ou direita.');
  if (steps.length > MAX_STEPS) throw Error(`No máximo ${MAX_STEPS} passos por jogada.`);
  return steps;
}
const draw = state => state.rows.map((row, r) => [...row].map((cell, c) => (r === state.at[0] && c === state.at[1] ? '🐺' : r === state.exit[0] && c === state.exit[1] ? '🚪' : cell === '#' ? '⬛' : state.trail.includes(`${r},${c}`) ? '🟫' : '⬜')).join('')).join('\n');

module.exports = {
  id: 'labirinto', aliases: ['maze'], title: '🧭 LABIRINTO DO LOBO', description: 'Encontre a saída do labirinto', fun: true, carve, shortest, parse,
  start(pick, { difficulty = 'normal' } = {}) {
    const cells = CELLS[difficulty] || 5, state = { seed: random.seed(pick), difficulty, moves: 0, trail: [] };
    state.rows = carve(state, cells);
    state.at = [1, 1]; state.exit = [cells * 2 - 1, cells * 2 - 1];
    state.best = shortest(state.rows, state.at, state.exit); state.limit = state.best * 2 + 8;
    return state;
  },
  view: state => `${draw(state)}\n🧭 *Passos:* ${mono(`${state.moves}/${state.limit}`)} • _caminho mínimo:_ ${mono(state.best)}\n> _Vá com_ ${mono('cima/baixo/esquerda/direita')} _(ex.: direita 3 baixo)_`,
  advance(state, input) {
    const steps = parse(input);
    let bumped = false, done = false;
    for (const direction of steps) {
      const [dr, dc] = MOVES[direction], y = state.at[0] + dr, x = state.at[1] + dc;
      if (state.rows[y]?.[x] !== ' ') { bumped = true; break; }
      state.trail.push(state.at.join());
      state.at = [y, x]; state.moves++;
      if (y === state.exit[0] && x === state.exit[1]) { done = true; break; }
      if (state.moves >= state.limit) break;
    }
    if (done) return { state, text: `🚪 *Saída encontrada* em ${mono(state.moves)} passos!`, finished: true, won: true, points: Math.max(10, BASE[state.difficulty] - (state.moves - state.best)) };
    if (state.moves >= state.limit) return { state, text: '🌘 _Os passos acabaram antes da saída._', finished: true, won: false, points: 0 };
    return { state, text: bumped ? '🧱 _Parede! Você parou antes dela._' : '🐾 _Seguindo a trilha..._' };
  },
};
