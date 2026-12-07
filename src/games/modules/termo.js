'use strict';
const { mono, progress } = require('../../ui/text');
const { shuffle } = require('../random');
const { fold } = require('../banks/text');
const WORDS = require('../banks/termo');
const TRIES = { facil: 7, normal: 6, dificil: 5 }, BASE = { facil: 20, normal: 30, dificil: 40 };
const SQUARE = { certa: '🟩', lugar: '🟨', fora: '⬛' };

// Duas passadas: primeiro as letras certas, depois as de lugar errado respeitando as repetidas.
function score(secret, guess) {
  const result = Array(guess.length).fill('fora'), left = {};
  for (let index = 0; index < guess.length; index++) {
    if (guess[index] === secret[index]) result[index] = 'certa';
    else left[secret[index]] = (left[secret[index]] || 0) + 1;
  }
  for (let index = 0; index < guess.length; index++) {
    if (result[index] === 'certa' || !left[guess[index]]) continue;
    result[index] = 'lugar'; left[guess[index]]--;
  }
  return result;
}

module.exports = {
  id: 'termo', aliases: ['palavrasecreta'], title: '🔤 TERMO DA ALCATEIA', description: 'Descubra a palavra secreta de 5 letras', fun: true, WORDS, score,
  start(pick, { difficulty = 'normal' } = {}) {
    const word = shuffle(WORDS, pick)[0];
    return { word, guesses: [], max: TRIES[difficulty] || 6, difficulty };
  },
  view(state) {
    const lines = state.guesses.map(guess => `${score(state.word, guess).map(item => SQUARE[item]).join('')} ${mono([...guess.toUpperCase()].join(' '))}`);
    const letters = { certa: new Set(), lugar: new Set(), fora: new Set() };
    for (const guess of state.guesses) score(state.word, guess).forEach((item, index) => letters[item].add(guess[index].toUpperCase()));
    const absent = [...letters.fora].filter(letter => !letters.certa.has(letter) && !letters.lugar.has(letter)).sort().join(' ');
    return `🔤 *Tentativas:* ${mono(`${state.guesses.length}/${state.max}`)}\n${progress(state.guesses.length, state.max)}\n${lines.join('\n') || '_Envie uma palavra de 5 letras._'}${absent ? `\n⬛ *Fora:* ${mono(absent)}` : ''}\n> 🟩 _letra no lugar_ • 🟨 _letra em outro lugar_ • ⬛ _não tem_`;
  },
  advance(state, input) {
    const guess = fold(input);
    if (!/^[a-z]{5}$/.test(guess)) throw Error('Envie uma palavra com exatamente 5 letras.');
    if (state.guesses.includes(guess)) throw Error('Você já tentou essa palavra.');
    state.guesses.push(guess);
    const won = guess === state.word, spent = state.guesses.length;
    if (won) return { state, text: `🏆 *Descobriu:* ${mono(state.word.toUpperCase())} em ${mono(spent)} ${spent === 1 ? 'tentativa' : 'tentativas'}!`, finished: true, won: true, points: BASE[state.difficulty] + (state.max - spent) * 5 };
    if (spent >= state.max) return { state, text: `🌘 _As tentativas acabaram._\n*A palavra era:* ${mono(state.word.toUpperCase())}`, finished: true, won: false, points: 0 };
    return { state, text: '🐺 _Quase! Veja as pistas abaixo._' };
  },
};
