'use strict';
const { mono, progress } = require('../../ui/text');
const { shuffle } = require('../random');
const { same } = require('../banks/text');
const bank = require('../banks/charadas');
const ROUNDS = 5, TRIES = 2;

module.exports = {
  id: 'charada', aliases: ['charadas'], title: '🧩 CHARADAS DA ALCATEIA', description: 'Resolva cinco charadas populares', fun: true, bank,
  start(pick) { return { deck: shuffle(bank.map((_, index) => index), pick).slice(0, ROUNDS), round: 0, correct: 0, tries: 0 }; },
  view: state => `🧩 *Charada:* ${mono(`${state.round + 1}/${ROUNDS}`)} • *Acertos:* ${mono(state.correct)}\n${progress(state.round, ROUNDS)}\n_${bank[state.deck[state.round]].q}_\n> _Tentativas nesta charada:_ ${mono(`${state.tries}/${TRIES}`)} • ${mono('pular')} _passa a vez_`,
  advance(state, input) {
    if (!input) throw Error('Responda a charada ou envie pular.');
    const item = bank[state.deck[state.round]];
    let text;
    if (input !== 'pular' && same(input, item.answers)) { state.correct++; text = `✅ *Acertou!* Era *${item.answers[0]}*. ${mono('+10')}`; }
    else if (input !== 'pular' && state.tries + 1 < TRIES) { state.tries++; return { state, text: '❌ _Não é essa. Pense mais um pouco!_' }; }
    else text = `${input === 'pular' ? '⏭️ *Pulou.*' : '🌘 *Não foi dessa vez.*'} _Resposta:_ *${item.answers[0]}*`;
    state.round++; state.tries = 0;
    if (state.round >= ROUNDS) return { state, text, finished: true, won: state.correct >= 3, points: state.correct * 10 };
    return { state, text };
  },
};
