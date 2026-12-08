'use strict';
const { fold, bad, int, shuffle, win, draw } = require('../common');
const { same } = require('../../../games/banks/text');
const { QUIZ } = require('../../../games/content');
const EMOJIS = require('../../../games/banks/emojis');
const CHARADAS = require('../../../games/banks/charadas');
const { words: WORDS } = require('../../../games/modules/anagrama');

const NEED = 3, MAX_QUESTIONS = 7;

// Duelos de resposta rápida: a mesma pergunta para os dois, vale quem acertar primeiro.
// Quem erra fica de fora da pergunta; se os dois erram, a resposta aparece e vem outra.
function createRace({ id, title, emoji, about, usage, make, check }) {
  function ask(state, rng) {
    state.q = make(state, rng); state.asked++; state.locked = [false, false];
  }
  return {
    id, title, emoji, about, usage, limit: 180_000, make, check,
    create(rng) { const state = { scores: [0, 0], asked: 0, locked: [false, false], used: [], q: null }; ask(state, rng); return state; },
    turn: () => -1,
    view: state => `🏆 {p0} ${state.scores[0]} × ${state.scores[1]} {p1} • _primeiro a ${NEED}_\n❓ *Pergunta ${state.asked}/${MAX_QUESTIONS}*\n${state.q.prompt}${state.locked.some(Boolean) ? `\n🔒 ${state.locked.map((locked, seat) => (locked ? `{p${seat}} errou` : '')).filter(Boolean).join(' • ')}` : ''}`,
    move(state, seat, input, rng) {
      if (state.locked[seat]) bad('Você já errou esta pergunta. Espere a próxima!');
      const value = String(input).trim();
      if (!value) bad('Mande sua resposta.');
      if (!check(state.q, value)) {
        state.locked[seat] = true;
        if (!state.locked.every(Boolean)) return { text: `❌ {p${seat}} errou e ficou de fora desta pergunta.` };
        const reveal = `🌘 Ninguém acertou. Era: ${state.q.reveal}`;
        if (state.asked >= MAX_QUESTIONS) return finish(state, reveal);
        ask(state, rng); return { text: reveal };
      }
      state.scores[seat]++;
      const text = `✅ {p${seat}} acertou! ${state.q.reveal}`;
      if (state.scores[seat] >= NEED || state.asked >= MAX_QUESTIONS) return finish(state, text);
      ask(state, rng);
      return { text };
    },
    timeout(state) { return state.scores[0] === state.scores[1] ? draw('tempo esgotado empatado') : win(state.scores[0] > state.scores[1] ? 0 : 1, 'tempo esgotado na frente'); },
  };
}
function finish(state, text) {
  if (state.scores[0] === state.scores[1]) return { text, over: draw('empate no placar') };
  const winner = state.scores[0] > state.scores[1] ? 0 : 1;
  return { text, over: win(winner, `${state.scores[winner]} × ${state.scores[1 - winner]}`) };
}
const fresh = (state, count, rng) => { const pool = Array.from({ length: count }, (_, index) => index).filter(index => !state.used.includes(index)); const pick = pool[int(rng, pool.length)]; state.used.push(pick); return pick; };

const trivia = createRace({
  id: 'trivia', title: 'DUELO DE TRIVIA', emoji: '🧠', about: 'Quem responder certo primeiro marca o ponto', usage: '!trivia NÚMERO DA RESPOSTA (1 a 4)',
  make(state, rng) { const index = fresh(state, QUIZ.length, rng), [question, choices, answer, explanation] = QUIZ[index]; return { prompt: `_${question}_\n${choices.map((choice, i) => `▸ ${i + 1} ${choice}`).join('\n')}`, answer: String(answer + 1), reveal: `${choices[answer]}. ${explanation}` }; },
  check: (q, input) => input === q.answer,
});
const mathDuel = createRace({
  id: 'duelomatematico', title: 'DUELO MATEMÁTICO', emoji: '➗', about: 'Resolva a conta antes do adversário', usage: '!duelomatematico RESPOSTA',
  make(state, rng) {
    const level = state.asked, a = int(rng, 9 + level * 3) + 2, b = int(rng, 9 + level * 2) + 2, op = ['+', '−', '×'][int(rng, 3)];
    const answer = op === '+' ? a + b : op === '−' ? a - b : a * b;
    return { prompt: `🧮 \`${a} ${op} ${b} = ?\``, answer: String(answer), reveal: `${a} ${op} ${b} = ${answer}` };
  },
  check: (q, input) => /^-?\d{1,6}$/.test(input.replace('−', '-')) && Number(input.replace('−', '-')) === Number(q.answer),
});
const emojiDuel = createRace({
  id: 'duelodeemojis', title: 'DUELO DE EMOJIS', emoji: '😀', about: 'Descubra primeiro o que os emojis representam', usage: '!duelodeemojis RESPOSTA',
  make(state, rng) { const item = EMOJIS[fresh(state, EMOJIS.length, rng)]; return { prompt: `😀 ${item.emoji}\n_O que isso representa?_`, answers: [item.about, ...item.answers], reveal: item.about }; },
  check: (q, input) => same(input, q.answers),
});
const riddleDuel = createRace({
  id: 'duelodecharadas', title: 'DUELO DE CHARADAS', emoji: '🧩', about: 'Resolva a charada antes do adversário', usage: '!duelodecharadas RESPOSTA',
  make(state, rng) { const item = CHARADAS[fresh(state, CHARADAS.length, rng)]; return { prompt: `🧩 _${item.q}_`, answers: item.answers, reveal: item.answers[0] }; },
  check: (q, input) => same(input, q.answers),
});
const wordDuel = createRace({
  id: 'duelodepalavras', title: 'DUELO DE PALAVRAS', emoji: '🔠', about: 'Desembaralhe a palavra primeiro', usage: '!duelodepalavras PALAVRA',
  make(state, rng) {
    const word = WORDS[fresh(state, WORDS.length, rng)];
    let letters = word; for (let tries = 0; tries < 12 && letters === word; tries++) letters = shuffle([...word], rng).join('');
    if (letters === word) letters = word.slice(1) + word[0];
    return { prompt: `🔠 *${[...letters.toUpperCase()].join(' ')}*\n_Que palavra se forma? (${word.length} letras)_`, answers: [word], reveal: word };
  },
  check: (q, input) => fold(input).replace(/[^a-z]/g, '') === q.answers[0],
});

module.exports = { createRace, trivia, mathDuel, emojiDuel, riddleDuel, wordDuel, NEED, MAX_QUESTIONS };
