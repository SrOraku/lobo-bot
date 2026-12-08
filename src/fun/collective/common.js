'use strict';

// Auxiliares dos motores das brincadeiras coletivas. Os motores são puros: recebem o estado (sempre JSON),
// quem agiu e o sorteio/relógio injetados; devolvem texto e, se acabou, o resultado.
const arena = require('../arena/common');
const { clean } = require('../core/text');
const { same } = require('../../games/banks/text');

const MIN = 60_000;
// {p3} vira @número da pessoa 3 da lista. Usado nos textos e também nas mensagens de recusa dos motores.
const mention = jid => '@' + String(jid).split('@')[0];
function fill(roster, text, found = null) {
  return String(text ?? '').replace(/\{p(\d+)\}/g, (whole, index) => { const person = roster[Number(index)]; if (!person) return '?'; found?.add(person.jid); return mention(person.jid); });
}
// Texto livre de jogador: sem links, sem menções (@número) e sem marcações do WhatsApp, com limite de tamanho.
const safeText = (text, limit = 140) => clean(String(text ?? '').replace(/https?:\/\/\S+|www\.\S+/gi, ' ').replace(/@\d{5,}/g, ' '), limit);
const people = list => list.map(item => ({ key: item.key, jid: item.jid }));
const indexOf = (state, key) => state.people.findIndex(item => item.key === key);
const tag = (state, key) => `{p${indexOf(state, key)}}`;
const pickFrom = (list, rng) => list[arena.int(rng, list.length)];
// Escolhe um item que não seja o último usado (índice guardado no estado da sessão anterior).
function pickFresh(list, rng, avoid) {
  if (list.length < 2) return 0;
  let index = arena.int(rng, list.length);
  if (index === avoid) index = (index + 1 + arena.int(rng, list.length - 1)) % list.length;
  return index;
}
const over = (winners = [], reason = '', extra = {}) => ({ winners, reason, ...extra });
const ranking = (state, scores, limit = 5) => Object.entries(scores).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, limit)
  .map(([key, value], index) => `${['🥇', '🥈', '🥉'][index] || `*${index + 1}.*`} ${tag(state, key)} — ${value} pt${value === 1 ? '' : 's'}`);

// Quem o jogador quis dizer: número da lista (1..N) ou menção/número de telefone; -1 se não achar.
function personIndex(state, input) {
  const text = String(input ?? '').trim().replace(/^@/, '');
  if (/^\d{1,2}$/.test(text)) { const index = Number(text) - 1; return index >= 0 && index < state.people.length ? index : -1; }
  const digits = text.replace(/\D/g, '');
  return digits.length >= 8 ? state.people.findIndex(person => String(person.jid).split('@')[0] === digits) : -1;
}
// Semelhança entre dois textos (0 a 100), pelos pares de letras que eles têm em comum.
function similarity(a, b) {
  const grams = text => { const flat = arena.fold(text).replace(/[^a-z0-9]/g, ''), set = new Map(); for (let i = 0; i < flat.length - 1; i++) { const gram = flat.slice(i, i + 2); set.set(gram, (set.get(gram) || 0) + 1); } return set; };
  const left = grams(a), right = grams(b); let common = 0, total = 0;
  for (const count of left.values()) total += count;
  for (const count of right.values()) total += count;
  for (const [gram, count] of left) common += Math.min(count, right.get(gram) || 0);
  return total ? Math.round((2 * common / total) * 100) : 0;
}

module.exports = { ...arena, same, MIN, mention, fill, safeText, personIndex, similarity, people, indexOf, tag, pickFrom, pickFresh, over, ranking };
