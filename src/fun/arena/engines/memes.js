'use strict';
const { fold, bad, int, win, draw } = require('../common');

const SCENES = Object.freeze([
  'Quando o lobo descobre que a lua cheia caiu num dia de trabalho.', 'A cara do lobo quando dizem "só mais cinco minutinhos de uivo".',
  'Quando a alcateia combina uma caçada às 6h e o lobo acorda às 6h01.', 'O lobo tentando parecer sério depois de tropeçar na própria cauda.',
  'Eu abrindo a geladeira pela quinta vez esperando que apareça comida nova.', 'Quando o Wi-Fi cai no meio da partida decisiva.',
  'O lobo que prometeu dieta e viu um pão de queijo.', 'A alcateia inteira fingindo que entendeu a explicação do líder.',
  'Quando alguém diz "vou dormir cedo" e são 3h da manhã.', 'O lobo descobrindo que o "ataque surpresa" já estava no grupo desde ontem.',
  'Meu cérebro às 23h59 lembrando de tudo que eu esqueci de fazer.', 'Quando o filhote de lobo aprende a uivar e não para mais.',
  'O lobo olhando o celular com 1% de bateria e uma missão pela frente.', 'Eu tentando sair da conversa do grupo sem ninguém perceber.',
  'Quando o líder da alcateia diz "reunião rápida" e passa uma hora.', 'A cara do lobo ao ver a segunda-feira chegando.',
]);
const MAX_VOTES = 3, MIN_CAPTION = 3, MAX_CAPTION = 120;

// Remove marcações, links e controles: a legenda nunca vira spam nem menção indesejada.
function clean(text) {
  return String(text).replace(/https?:\/\/\S+/gi, '').replace(/@\S*/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_CAPTION);
}
function tally(state) {
  const counts = [0, 0];
  for (const choice of Object.values(state.votes)) counts[choice]++;
  return counts;
}
function result(state, reason) {
  const [a, b] = tally(state);
  if (a === b) return { text: `🗳️ Votos: ${a} × ${b}.`, over: draw(`${reason}: empate em ${a} × ${b}`) };
  const winner = a > b ? 0 : 1;
  return { text: `🗳️ Votos: ${a} × ${b}. A legenda de {p${winner}} venceu!`, over: win(winner, `${reason}: ${Math.max(a, b)} × ${Math.min(a, b)}`) };
}

module.exports = {
  id: 'batalhadememes', title: 'BATALHA DE MEMES', emoji: '🎭', about: 'Cada lobo escreve uma legenda e o grupo vota', usage: '!batalhadememes SUA LEGENDA • votar: !batalhadememes votar 1 ou 2', vote: true,
  limit: state => (state.phase === 'legendas' ? 180_000 : 150_000), clean,
  create: rng => ({ scene: SCENES[int(rng, SCENES.length)], captions: [null, null], phase: 'legendas', votes: {} }),
  turn: () => -1,
  view(state) {
    const head = `🖼️ _${state.scene}_`;
    if (state.phase === 'legendas') return `${head}\n✍️ {p0}: ${state.captions[0] ? 'legenda enviada ✅' : 'escrevendo...'}\n✍️ {p1}: ${state.captions[1] ? 'legenda enviada ✅' : 'escrevendo...'}`;
    return `${head}\n1️⃣ "${state.captions[0]}"\n2️⃣ "${state.captions[1]}"\n🗳️ Quem não joga vota com *!batalhadememes votar 1* ou *2* (${Object.keys(state.votes).length}/${MAX_VOTES}).`;
  },
  move(state, seat, input) {
    if (state.phase !== 'legendas') bad('As legendas já foram enviadas: agora o grupo vota.');
    if (state.captions[seat]) bad('Você já enviou sua legenda.');
    const caption = clean(input);
    if (caption.length < MIN_CAPTION) bad(`Escreva uma legenda de pelo menos ${MIN_CAPTION} letras (sem links nem marcações).`);
    state.captions[seat] = caption;
    if (state.captions.every(Boolean)) { state.phase = 'votos'; return { text: '🖼️ As duas legendas chegaram! Hora de votar.' }; }
    return { text: `✍️ {p${seat}} enviou a legenda.` };
  },
  // Quem não está na partida vota uma vez; com votos suficientes a batalha termina na hora.
  castVote(state, voter, input) {
    if (state.phase !== 'votos') bad('A votação ainda não começou: faltam legendas.');
    const choice = { 1: 0, 2: 1 }[fold(input)];
    if (choice === undefined) bad('Vote em 1 ou 2.');
    if (state.votes[voter] !== undefined) bad('Você já votou nesta batalha.');
    state.votes[voter] = choice;
    if (Object.keys(state.votes).length >= MAX_VOTES) return result(state, 'votação encerrada');
    return { text: `🗳️ Voto registrado (${Object.keys(state.votes).length}/${MAX_VOTES}).`, quiet: true };
  },
  timeout(state) {
    if (state.phase === 'legendas') {
      const sent = state.captions.map(Boolean);
      if (sent[0] === sent[1]) return draw('ninguém enviou legenda');
      return win(sent[0] ? 0 : 1, 'o outro lobo não enviou a legenda');
    }
    return result(state, 'tempo de votação').over;
  },
};
