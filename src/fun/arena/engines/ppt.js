'use strict';
const { fold, bad, win, draw } = require('../common');
const CHOICES = { pedra: '✊', papel: '✋', tesoura: '✌️' };
const BEATS = { pedra: 'tesoura', papel: 'pedra', tesoura: 'papel' };
const ALIAS = { '✊': 'pedra', '✋': 'papel', '✌️': 'tesoura', '✌': 'tesoura' };
const NEED = 2, MAX_ROUNDS = 7;

// As escolhas são secretas: chegam pelo privado do bot e só aparecem quando os dois escolheram.
module.exports = {
  id: 'pedrapapeltesoura', title: 'PEDRA, PAPEL E TESOURA', emoji: '✊', about: 'Melhor de três, com escolhas secretas no privado', usage: '!pedrapapeltesoura pedra|papel|tesoura (no privado do bot)', limit: 240_000, secret: true,
  create: () => ({ scores: [0, 0], picks: [null, null], round: 1 }),
  turn: () => -1,
  view: state => `🏆 {p0} ${state.scores[0]} × ${state.scores[1]} {p1}\n🎬 Rodada ${state.round}: ${state.picks.map((pick, seat) => `{p${seat}} ${pick ? '✅ escolheu' : '⏳ pensando'}`).join(' • ')}`,
  hand: (state, seat) => (state.picks[seat] ? `✅ Você escolheu ${CHOICES[state.picks[seat]]} ${state.picks[seat]}. Aguarde o outro lobo.` : '🤫 Responda com *pedra*, *papel* ou *tesoura*.'),
  move(state, seat, input) {
    const raw = String(input).trim(), choice = ALIAS[raw] || fold(raw);
    if (!CHOICES[choice]) bad('Escolha pedra, papel ou tesoura.');
    if (state.picks[seat]) bad('Você já escolheu nesta rodada.');
    state.picks[seat] = choice;
    if (state.picks.some(pick => !pick)) return { text: '🤫 Escolha guardada em segredo.', quiet: true };
    const [a, b] = state.picks, line = `${CHOICES[a]} ${a} × ${b} ${CHOICES[b]}`;
    let text;
    if (a === b) text = `🤝 ${line}: empate, a rodada repete.`;
    else { const winner = BEATS[a] === b ? 0 : 1; state.scores[winner]++; text = `🎬 ${line}: ponto de {p${winner}}!`; }
    state.picks = [null, null]; state.round++;
    if (state.scores[0] >= NEED || state.scores[1] >= NEED) { const winner = state.scores[0] >= NEED ? 0 : 1; return { text, over: win(winner, `melhor de três por ${state.scores[0]} × ${state.scores[1]}`) }; }
    if (state.round > MAX_ROUNDS) return { text, over: draw('muitos empates') };
    return { text };
  },
  // Só um escolheu a tempo? Vence quem jogou. Nenhum dos dois? Empate.
  timeout(state) {
    const chosen = state.picks.map(Boolean);
    if (chosen[0] !== chosen[1]) return win(chosen[0] ? 0 : 1, 'o outro lobo não respondeu');
    return state.scores[0] === state.scores[1] ? draw('ninguém respondeu') : win(state.scores[0] > state.scores[1] ? 0 : 1, 'tempo esgotado na vantagem');
  },
};
