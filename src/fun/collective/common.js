'use strict';

// Auxiliares dos motores das brincadeiras coletivas. Os motores são puros: recebem o estado (sempre JSON),
// quem agiu e o sorteio/relógio injetados; devolvem texto e, se acabou, o resultado.
const arena = require('../arena/common');
const { same } = require('../../games/banks/text');

const MIN = 60_000;
// {p3} vira @número da pessoa 3 da lista. Usado nos textos e também nas mensagens de recusa dos motores.
const mention = jid => '@' + String(jid).split('@')[0];
function fill(roster, text, found = null) {
  return String(text ?? '').replace(/\{p(\d+)\}/g, (whole, index) => { const person = roster[Number(index)]; if (!person) return '?'; found?.add(person.jid); return mention(person.jid); });
}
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

module.exports = { ...arena, same, MIN, mention, fill, people, indexOf, tag, pickFrom, pickFresh, over, ranking };
