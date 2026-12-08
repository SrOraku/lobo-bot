'use strict';
const { mono, progress } = require('../../ui/text');
const { shuffle } = require('../random');
const { same } = require('../banks/text');
const bank = require('../banks/emojis');
const ROUNDS = 5;

module.exports = {
  id: 'adivinheemoji', aliases: ['emojis'], title: '😀 ADIVINHE O EMOJI', description: 'Interprete sequências de emojis', fun: true, bank,
  start(pick) { return { deck: shuffle(bank.map((_, index) => index), pick).slice(0, ROUNDS), round: 0, correct: 0, tries: 0 }; },
  view: state => `😀 *Rodada:* ${mono(`${state.round + 1}/${ROUNDS}`)} • *Acertos:* ${mono(state.correct)}\n${progress(state.round, ROUNDS)}\n${bank[state.deck[state.round]].emoji}\n> _O que essa sequência representa? Responda ou envie_ ${mono('pular')}`,
  advance(state, input) {
    if (!input) throw Error('Responda o que os emojis representam ou envie pular.');
    const item = bank[state.deck[state.round]];
    let text;
    if (input !== 'pular' && same(input, [item.about, ...item.answers])) { state.correct++; text = `✅ *Isso mesmo:* ${item.about}! ${mono('+10')}`; }
    else if (input !== 'pular' && state.tries < 1) { state.tries++; return { state, text: '❌ _Quase! Você tem mais uma tentativa nesta rodada._' }; }
    else text = `${input === 'pular' ? '⏭️ *Pulou.*' : '🌘 *Não foi dessa vez.*'} _Era:_ *${item.about}*`;
    state.round++; state.tries = 0;
    if (state.round >= ROUNDS) return { state, text, finished: true, won: state.correct >= 3, points: state.correct * 10 };
    return { state, text };
  },
};
