'use strict';

// Provas relâmpago compartilhadas por olimpíadas e torneio: cada uma devolve enunciado, respostas aceitas e prazo.
const C = require('../common');
const B = require('../banks');
const TERMO = require('../../../games/banks/termo');
const EMOJIS = require('../../../games/banks/emojis');

const { int, shuffle, pickFrom } = C;
const KINDS = Object.freeze(['matematica', 'embaralhada', 'emoji', 'digitacao']);
const NAMES = Object.freeze({ matematica: ['Matemática', '🧮'], embaralhada: ['Palavra embaralhada', '🔀'], emoji: ['Adivinhe os emojis', '🎭'], digitacao: ['Digitação', '⌨️'] });
const sorted = word => [...word].sort().join('');

function math(rng) {
  const form = int(rng, 3);
  if (form === 0) { const a = 12 + int(rng, 88), b = 12 + int(rng, 88); return { expr: `${a} + ${b}`, answer: a + b }; }
  if (form === 1) { const a = 30 + int(rng, 70), b = 11 + int(rng, a - 11); return { expr: `${a} − ${b}`, answer: a - b }; }
  const a = 2 + int(rng, 8), b = 2 + int(rng, 8), c = 2 + int(rng, 8);
  return { expr: `(${a} + ${b}) × ${c}`, answer: (a + b) * c };
}

function make(kind, rng) {
  const [name, emoji] = NAMES[kind];
  if (kind === 'matematica') { const item = math(rng); return { kind, name, emoji, prompt: `${emoji} Quanto é *${item.expr}*?`, answers: [String(item.answer)], secs: 30 }; }
  if (kind === 'embaralhada') {
    const word = pickFrom(TERMO, rng);
    let letters = shuffle([...word], rng);
    for (let attempt = 0; attempt < 10 && letters.join('') === word; attempt++) letters = shuffle([...word], rng);
    return { kind, name, emoji, prompt: `${emoji} Desembaralhe: *${letters.join(' ').toUpperCase()}* (${word.length} letras)`, answers: TERMO.filter(item => sorted(item) === sorted(word)), secs: 30 };
  }
  if (kind === 'emoji') { const item = pickFrom(EMOJIS, rng); return { kind, name, emoji, prompt: `${emoji} O que estes emojis representam? *${item.emoji}*`, answers: item.answers, secs: 35 }; }
  const phrase = pickFrom(B.PHRASES, rng);
  return { kind, name, emoji, prompt: `${emoji} Digite exatamente (sem erros): *${phrase}*`, answers: [phrase], secs: 40 };
}

module.exports = { KINDS, make };
