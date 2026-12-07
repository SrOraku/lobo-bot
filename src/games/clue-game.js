'use strict';

// Modelo compartilhado dos jogos de adivinhação por pistas (anime, filme, personagem):
// três itens por partida, até três pistas por item; quanto antes acertar, mais pontos.
const { mono, progress } = require('../ui/text');
const { shuffle } = require('./random');
const { same } = require('./banks/text');

const ROUNDS = 3, CLUE_POINTS = [15, 10, 5];

function createClueGame({ id, aliases = [], title, description, noun, bank, prompt }) {
  const current = state => bank[state.deck[state.round]];
  return {
    id, aliases, title, description, fun: true, bank,
    start(pick) {
      const deck = shuffle(bank.map((_, index) => index), pick).slice(0, ROUNDS);
      return { deck, round: 0, clue: 0, correct: 0, score: 0 };
    },
    view(state) {
      const item = current(state);
      const shown = item.clues.slice(0, state.clue + 1).map((clue, index) => `▸ ${mono(index + 1)} _${clue}_`).join('\n');
      return `${title.split(' ')[0]} *Rodada:* ${mono(`${state.round + 1}/${ROUNDS}`)} • *Acertos:* ${mono(state.correct)}\n${progress(state.round, ROUNDS)}\n${shown}\n> ${prompt || `_Qual ${noun}? Responda com o nome ou envie_`} ${mono('pular')}`;
    },
    advance(state, input) {
      if (!input) throw Error(`Envie o nome do ${noun} ou pular.`);
      const item = current(state);
      let text;
      if (input !== 'pular' && same(input, [item.name, ...item.answers])) {
        const points = CLUE_POINTS[Math.min(state.clue, CLUE_POINTS.length - 1)];
        state.correct++; state.score += points;
        text = `✅ *Isso mesmo:* ${item.name}! ${mono(`+${points}`)}`;
      } else if (input !== 'pular' && state.clue < item.clues.length - 1) {
        state.clue++;
        return { state, text: '❌ _Ainda não. Mais uma pista foi revelada._' };
      } else {
        text = `${input === 'pular' ? '⏭️ *Pulou.*' : '🌘 *Acabaram as pistas.*'} _Era:_ *${item.name}*`;
      }
      state.round++; state.clue = 0;
      if (state.round >= ROUNDS) return { state, text, finished: true, won: state.correct >= 2, points: state.score };
      return { state, text };
    },
  };
}

module.exports = { createClueGame, ROUNDS, CLUE_POINTS };
