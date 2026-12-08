'use strict';
const { fold, bad, other, shuffle, win, draw } = require('../common');

const pips = tile => tile[0] + tile[1];
const show = tile => `[${tile[0]}|${tile[1]}]`;
const ends = state => (state.line.length ? [state.line[0][0], state.line.at(-1)[1]] : null);
const fits = (tile, state) => { const e = ends(state); return !e || tile.includes(e[0]) || tile.includes(e[1]); };
const playable = (hand, state) => hand.filter(tile => fits(tile, state));
const SIDES = { esq: 'esq', e: 'esq', esquerda: 'esq', left: 'esq', dir: 'dir', d: 'dir', direita: 'dir', right: 'dir' };

function blocked(state) {
  const sums = state.hands.map(hand => hand.reduce((sum, tile) => sum + pips(tile), 0));
  if (sums[0] === sums[1]) return { text: `🧱 Jogo fechado! Empate em ${sums[0]} pontos.`, over: draw('jogo fechado empatado') };
  const winner = sums[0] < sums[1] ? 0 : 1;
  return { text: `🧱 Jogo fechado! {p${winner}} tem menos pontos (${sums[winner]} × ${sums[other(winner)]}).`, over: win(winner, 'menos pontos no jogo fechado') };
}

module.exports = {
  id: 'domino', title: 'DOMINÓ', emoji: '🁣', about: 'Dois jogadores, 28 peças e mão secreta (!mao)', usage: '!domino PEÇA [esq|dir] • !domino comprar • !domino passar', limit: 300_000, secret: true,
  create(rng) {
    const tiles = [];
    for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) tiles.push([a, b]);
    const deck = shuffle(tiles, rng), hands = [deck.slice(0, 7), deck.slice(7, 14)], stock = deck.slice(14);
    const best = hands.map(hand => Math.max(-1, ...hand.filter(t => t[0] === t[1]).map(t => 100 + t[0]), ...hand.map(pips)));
    return { hands, stock, line: [], turn: best[0] >= best[1] ? 0 : 1, passes: 0 };
  },
  turn: state => state.turn,
  view: state => `${state.line.length ? state.line.map(show).join('') : '_mesa vazia: jogue qualquer peça_'}\n🂠 {p0}: ${state.hands[0].length} peças • {p1}: ${state.hands[1].length} peças • monte: ${state.stock.length}`,
  hand(state, seat) {
    const ok = new Set(playable(state.hands[seat], state).map(tile => show(tile)));
    return `🁣 *Sua mão:* ${state.hands[seat].map(tile => `${show(tile)}${ok.has(show(tile)) ? '✅' : ''}`).join(' ')}\n_✅ = encaixa agora. Jogue com !domino 3-4 (e esq/dir se couber nos dois lados)._`;
  },
  move(state, seat, input) {
    const words = fold(input).split(/\s+/).filter(Boolean), hand = state.hands[seat];
    if (!words.length) bad('Diga a peça (ex.: 3-4), comprar ou passar.');
    if (words[0] === 'comprar') {
      if (playable(hand, state).length) bad('Você tem uma peça que encaixa: jogue-a.');
      if (!state.stock.length) bad('O monte acabou. Use passar.');
      hand.push(state.stock.pop());
      return { text: `🂠 {p${seat}} comprou uma peça.`, drew: true };
    }
    if (words[0] === 'passar') {
      if (playable(hand, state).length) bad('Você tem peça para jogar.');
      if (state.stock.length) bad('Ainda há peças no monte: compre.');
      state.passes++;
      if (state.passes >= 2) return blocked(state);
      state.turn = other(seat);
      return { text: `⏭️ {p${seat}} passou a vez.` };
    }
    const match = words[0].match(/^([0-6])\D?([0-6])$/);
    if (!match) bad('Diga a peça assim: 3-4 (ou comprar / passar).');
    const [a, b] = [Number(match[1]), Number(match[2])];
    const index = hand.findIndex(tile => (tile[0] === a && tile[1] === b) || (tile[0] === b && tile[1] === a));
    if (index < 0) bad('Você não tem essa peça. Veja sua mão com !mao.');
    const tile = hand[index];
    let side = SIDES[words[1]] || null;
    if (words[1] && !side) bad('O lado é esq ou dir.');
    let placed;
    if (!state.line.length) placed = tile;
    else {
      const [left, right] = ends(state);
      const canLeft = tile.includes(left), canRight = tile.includes(right);
      if (!canLeft && !canRight) bad(`Essa peça não encaixa. Pontas: ${left} e ${right}.`);
      if (!side) { if (canLeft && canRight && left !== right) bad('Cabe nos dois lados: diga esq ou dir.'); side = canRight ? 'dir' : 'esq'; }
      if (side === 'esq' && !canLeft) bad(`A ponta esquerda é ${left}: essa peça não encaixa lá.`);
      if (side === 'dir' && !canRight) bad(`A ponta direita é ${right}: essa peça não encaixa lá.`);
      placed = side === 'dir' ? (tile[0] === right ? tile : [tile[1], tile[0]]) : (tile[1] === left ? tile : [tile[1], tile[0]]);
    }
    hand.splice(index, 1);
    if (side === 'esq') state.line.unshift(placed); else state.line.push(placed);
    state.passes = 0;
    if (!hand.length) { const points = state.hands[other(seat)].reduce((sum, t) => sum + pips(t), 0); return { text: `🁣 {p${seat}} jogou ${show(placed)} e bateu! (${points} pontos na mão do outro)`, over: win(seat, 'bateu a última peça') }; }
    state.turn = other(seat);
    return { text: `🁣 {p${seat}} jogou ${show(placed)}.${hand.length === 1 ? ' ⚠️ Resta só 1 peça!' : ''}` };
  },
};
