'use strict';
const { mono, progress } = require('../../ui/text');
const random = require('../random');
const ROUNDS = 5;

// Cada padrão devolve { terms, answer, rule }; os números vêm da semente guardada na partida.
const PATTERNS = {
  soma(state) { const a = random.int(state, 20) + 1, d = random.int(state, 8) + 2; return seq(i => a + d * i, `soma ${d} a cada passo`); },
  dobro(state) { const a = random.int(state, 4) + 1, k = random.int(state, 2) + 2; return seq(i => a * k ** i, `multiplica por ${k} a cada passo`, 5); },
  quadrados(state) { const o = random.int(state, 6); return seq(i => (i + 1 + o) ** 2, 'são quadrados perfeitos em sequência'); },
  alternada(state) { const a = random.int(state, 10) + 1, p = random.int(state, 5) + 2, q = random.int(state, 5) + 1; return seq(i => a + Math.ceil(i / 2) * p + Math.floor(i / 2) * q, `soma ${p} e ${q} alternadamente`, 6); },
  fibonacci(state) {
    const a = random.int(state, 4) + 1, b = random.int(state, 4) + 2, terms = [a, b];
    while (terms.length < 7) terms.push(terms.at(-1) + terms.at(-2));
    return { terms: terms.slice(0, 6), answer: terms[6], rule: 'cada número é a soma dos dois anteriores' };
  },
  crescente(state) { const a = random.int(state, 6) + 1, d = random.int(state, 3) + 1; return seq(i => a + d * i + (i * (i - 1)) / 2, "a diferença cresce 1 a cada passo"); },
};
function seq(fn, rule, shown = 5) { const terms = Array.from({ length: shown + 1 }, (_, index) => fn(index)); return { terms: terms.slice(0, shown), answer: terms[shown], rule }; }
const BY_LEVEL = { facil: ['soma', 'dobro'], normal: ['soma', 'dobro', 'quadrados', 'alternada'], dificil: ['quadrados', 'alternada', 'fibonacci', 'crescente', 'dobro'] };

function roll(state) {
  const pool = BY_LEVEL[state.difficulty] || BY_LEVEL.normal;
  const pattern = PATTERNS[pool[random.int(state, pool.length)]](state);
  state.terms = pattern.terms; state.answer = pattern.answer; state.rule = pattern.rule;
}

module.exports = {
  id: 'logica', aliases: ['raciocinio'], title: '🧠 LÓGICA DA ALCATEIA', description: 'Descubra o próximo número da sequência', fun: true, PATTERNS,
  start(pick, { difficulty = 'normal' } = {}) { const state = { round: 1, correct: 0, seed: random.seed(pick), difficulty }; roll(state); return state; },
  view: state => `🧠 *Sequência:* ${mono(`${state.round}/${ROUNDS}`)} • *Acertos:* ${mono(state.correct)}\n${progress(state.round - 1, ROUNDS)}\n${mono(`${state.terms.join(' , ')} , ?`)}\n> _Qual número vem depois?_`,
  advance(state, input) {
    if (!/^-?\d{1,9}$/.test(input)) throw Error('Responda com o próximo número da sequência.');
    const hit = Number(input) === state.answer;
    if (hit) state.correct++;
    const text = `${hit ? '✅ *Certo!*' : `❌ *Era* ${mono(state.answer)}.`} _Regra: ${state.rule}._`;
    state.round++;
    if (state.round > ROUNDS) return { state, text, finished: true, won: state.correct >= 3, points: state.correct * (state.difficulty === 'dificil' ? 12 : state.difficulty === 'facil' ? 8 : 10) };
    roll(state);
    return { state, text };
  },
};
