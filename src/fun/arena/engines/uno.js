'use strict';
const { fold, bad, other, shuffle, win } = require('../common');

const COLORS = { R: '🟥', Y: '🟨', G: '🟩', B: '🟦' };
const NAMES = { vermelho: 'R', amarelo: 'Y', verde: 'G', azul: 'B' };
const SYMBOL = { S: '🚫', R: '🔄', P: '+2' };

// Baralho de 108 cartas: cor+valor (0-9, S pula, R inverte, P compra 2) e coringas WC/W4.
function deck() {
  const cards = [];
  for (const color of Object.keys(COLORS)) {
    cards.push(color + '0');
    for (const value of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'P']) cards.push(color + value, color + value);
  }
  for (let i = 0; i < 4; i++) cards.push('WC', 'W4');
  return cards;
}
const colorOf = card => (card[0] === 'W' ? null : card[0]);
const valueOf = card => (card[0] === 'W' ? card : card.slice(1));
const label = card => (card[0] === 'W' ? (card === 'W4' ? '🌈+4' : '🌈') : `${COLORS[card[0]]}${SYMBOL[card.slice(1)] || card.slice(1)}`);
const canPlay = (card, state) => card[0] === 'W' || card[0] === state.color || valueOf(card) === valueOf(state.top);

function draw(state, seat, count, rng) {
  for (let i = 0; i < count; i++) {
    if (!state.pile.length) {
      if (state.discard.length <= 1) return i;
      const keep = state.discard.pop();
      state.pile = shuffle(state.discard, rng); state.discard = [keep];
    }
    state.hands[seat].push(state.pile.pop());
  }
  return count;
}

module.exports = {
  id: 'uno', title: 'UNO DA ALCATEIA', emoji: '🃏', about: 'Cartas coloridas para dois, com mão secreta (!mao)', usage: '!uno NÚMERO [cor] • !uno comprar', limit: 300_000, secret: true, label, canPlay,
  create(rng) {
    const pile = shuffle(deck(), rng), hands = [pile.splice(0, 7), pile.splice(0, 7)];
    let first = pile.findIndex(card => card[0] !== 'W' && /\d/.test(card[1]));
    first = first < 0 ? 0 : first;
    const top = pile.splice(first, 1)[0];
    return { hands, pile, discard: [top], top, color: colorOf(top), turn: 0 };
  },
  turn: state => state.turn,
  view: state => `🃏 *Topo:* ${label(state.top)} • cor atual ${COLORS[state.color]}\n🂠 {p0}: ${state.hands[0].length} cartas • {p1}: ${state.hands[1].length} cartas • monte: ${state.pile.length}`,
  hand: (state, seat) => `🃏 *Sua mão:*\n${state.hands[seat].map((card, index) => `${index + 1}. ${label(card)}${canPlay(card, state) ? ' ✅' : ''}`).join('\n')}\n_Jogue com !uno NÚMERO (coringa: !uno NÚMERO azul) ou !uno comprar._`,
  move(state, seat, input, rng) {
    const words = fold(input).split(/\s+/).filter(Boolean), hand = state.hands[seat];
    if (words[0] === 'comprar') {
      const got = draw(state, seat, 1, rng);
      state.turn = other(seat);
      return { text: got ? `🂠 {p${seat}} comprou uma carta e passou a vez.` : `🂠 O monte acabou: {p${seat}} passou a vez.`, drew: true };
    }
    if (!/^\d{1,3}$/.test(words[0] || '')) bad('Diga o número da carta da sua mão (!mao) ou comprar.');
    const index = Number(words[0]) - 1, card = hand[index];
    if (!card) bad('Você não tem essa carta. Veja a mão com !mao.');
    if (!canPlay(card, state)) bad(`Essa carta não combina com ${label(state.top)} (cor ${COLORS[state.color]}).`);
    let color = colorOf(card);
    if (card[0] === 'W') { color = NAMES[words[1]]; if (!color) bad('Coringa precisa de cor: vermelho, amarelo, verde ou azul.'); }
    hand.splice(index, 1);
    state.discard.push(card); state.top = card; state.color = color;
    if (!hand.length) return { text: `🃏 {p${seat}} jogou ${label(card)} e *bateu UNO*!`, over: win(seat, 'ficou sem cartas') };
    let text = `🃏 {p${seat}} jogou ${label(card)}${card[0] === 'W' ? ` e escolheu ${COLORS[color]}` : ''}.`;
    const value = valueOf(card), foe = other(seat);
    if (value === 'P' || value === 'W4') { const count = value === 'W4' ? 4 : 2; draw(state, foe, count, rng); text += ` {p${foe}} compra ${count} e perde a vez!`; state.turn = seat; }
    else if (value === 'S' || value === 'R') { text += ` {p${foe}} perde a vez!`; state.turn = seat; }
    else state.turn = foe;
    if (hand.length === 1) text += '\n📢 *UNO!* Resta uma carta.';
    return { text };
  },
};
