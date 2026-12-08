'use strict';
const { fold, bad, int, other, win } = require('../common');

function lane(position, goal, icon, cells = 14) {
  const at = Math.min(cells - 1, Math.floor((position / goal) * cells));
  return `${Array.from({ length: cells }, (_, index) => (index === at ? icon : '▫️')).join('')}🏁 ${position}/${goal}`;
}

// Corrida dos lobos: "correr" é seguro; "disparar" rende mais, mas pode tropeçar.
const GOAL_WOLVES = 30;
const corridalobos = {
  id: 'corridalobos', title: 'CORRIDA DE LOBOS', emoji: '🐺', about: 'Duas alcateias disputam quem chega primeiro à toca', usage: '!corridalobos correr|disparar', limit: 240_000,
  create: () => ({ pos: [0, 0], turn: 0, rounds: 0 }),
  turn: state => state.turn,
  view: state => `🌲 {p0}\n${lane(state.pos[0], GOAL_WOLVES, '🐺')}\n🌲 {p1}\n${lane(state.pos[1], GOAL_WOLVES, '🐺')}\n_Correr: 2 a 4 passos seguros • Disparar: 1 a 6, mas tirar 1 faz tropeçar (−2)._`,
  move(state, seat, input, rng) {
    const choice = fold(input);
    if (!['correr', 'disparar'].includes(choice)) bad('Escolha correr ou disparar.');
    let steps, text;
    if (choice === 'correr') { steps = int(rng, 3) + 2; text = `🐾 {p${seat}} correu ${steps} passos.`; }
    else { const roll = int(rng, 6) + 1; steps = roll === 1 ? -Math.min(2, state.pos[seat]) : roll; text = roll === 1 ? `💥 {p${seat}} tropeçou e voltou ${-steps} passos!` : `⚡ {p${seat}} disparou ${roll} passos!`; }
    state.pos[seat] += steps;
    if (state.pos[seat] >= GOAL_WOLVES) return { text: `${text}\n🏁 {p${seat}} chegou à toca!`, over: win(seat, 'chegou primeiro') };
    state.turn = other(seat); if (seat === 1) state.rounds++;
    return { text };
  },
};

// Corrida de carros: turbo é rápido, mas esquenta o motor; o box esfria e recarrega nitro.
const GOAL_CARS = 40, MAX_NITRO = 3;
const corridacarros = {
  id: 'corridacarros', title: 'CORRIDA DE CARROS', emoji: '🏎️', about: 'Gerencie nitro e motor para cruzar a linha primeiro', usage: '!corridacarros normal|turbo|box', limit: 240_000,
  create: () => ({ pos: [0, 0], nitro: [MAX_NITRO, MAX_NITRO], heat: [0, 0], turn: 0, rounds: 0 }),
  turn: state => state.turn,
  view: state => [0, 1].map(seat => `🚦 {p${seat}}\n${lane(state.pos[seat], GOAL_CARS, '🏎️')}\n🔥 motor ${state.heat[seat]}/3 • 💨 nitro ${state.nitro[seat]}/${MAX_NITRO}`).join('\n') + '\n_normal: 3 a 5 • turbo: 6 a 9, gasta nitro e esquenta (3 de calor fundem o motor) • box: esfria e recarrega 1 nitro._',
  move(state, seat, input, rng) {
    const choice = fold(input);
    if (!['normal', 'turbo', 'box'].includes(choice)) bad('Escolha normal, turbo ou box.');
    let text;
    if (choice === 'normal') { const steps = int(rng, 3) + 3; state.pos[seat] += steps; state.heat[seat] = Math.max(0, state.heat[seat] - 1); text = `🏎️ {p${seat}} andou ${steps}.`; }
    else if (choice === 'box') { state.nitro[seat] = Math.min(MAX_NITRO, state.nitro[seat] + 1); state.heat[seat] = 0; text = `🛠️ {p${seat}} parou no box: motor frio e +1 nitro.`; }
    else {
      if (state.nitro[seat] < 1) bad('Seu nitro acabou. Use normal ou box.');
      state.nitro[seat]--; state.heat[seat]++;
      if (state.heat[seat] >= 3) { state.heat[seat] = 0; state.pos[seat] += 1; text = `💥 O motor de {p${seat}} superaqueceu! Só andou 1.`; }
      else { const steps = int(rng, 4) + 6; state.pos[seat] += steps; text = `🚀 {p${seat}} acionou o turbo: ${steps}!`; }
    }
    if (state.pos[seat] >= GOAL_CARS) return { text: `${text}\n🏁 {p${seat}} cruzou a linha de chegada!`, over: win(seat, 'chegou primeiro') };
    state.turn = other(seat); if (seat === 1) state.rounds++;
    return { text };
  },
};

module.exports = { corridalobos, corridacarros, lane, GOAL_WOLVES, GOAL_CARS };
