'use strict';
const { mono, progress } = require('../../ui/text');
const { shuffle } = require('../random');
const { fold } = require('../banks/text');
const bank = require('../banks/verdadeiro');
const ROUNDS = 7, TRUE = ['v', 'verdadeiro', 'verdade', 'sim', 'certo'], FALSE = ['f', 'falso', 'mentira', 'nao', 'errado'];

module.exports = {
  id: 'verdadeirooufalso', aliases: ['vouf', 'verdadeirofalso', 'vof'], title: '✅ VERDADEIRO OU FALSO', description: 'Responda se cada afirmação é verdadeira ou falsa', fun: true, bank,
  start(pick) { return { deck: shuffle(bank.map((_, index) => index), pick).slice(0, ROUNDS), round: 0, correct: 0 }; },
  view: state => `✅ *Afirmação:* ${mono(`${state.round + 1}/${ROUNDS}`)} • *Acertos:* ${mono(state.correct)}\n${progress(state.round, ROUNDS)}\n_${bank[state.deck[state.round]].s}_\n> ▸ ${mono('v')} _verdadeiro_ • ${mono('f')} _falso_`,
  advance(state, input) {
    const value = fold(input);
    const answer = TRUE.includes(value) ? true : FALSE.includes(value) ? false : null;
    if (answer === null) throw Error('Responda v (verdadeiro) ou f (falso).');
    const item = bank[state.deck[state.round]], hit = answer === item.v;
    if (hit) state.correct++;
    const text = `${hit ? '✅ *Certo!*' : '❌ *Errou.*'} _${item.v ? 'Verdadeiro' : 'Falso'}:_ ${item.why}`;
    state.round++;
    if (state.round >= ROUNDS) return { state, text, finished: true, won: state.correct >= 5, points: state.correct * 6 };
    return { state, text };
  },
};
