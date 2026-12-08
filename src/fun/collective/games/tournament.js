'use strict';

// Torneio de mata-mata: a chave é sorteada e cada confronto é um duelo relâmpago (matemática, palavras, emojis
// ou digitação). Quem acerta primeiro marca o ponto; sem resposta, repete a prova e, na segunda vez, a moeda decide.
const C = require('../common');
const { make, KINDS } = require('./challenges');

const { bad, over, tag, shuffle, same, MIN } = C;
const DUEL_WRONG = 4, MAX_MISSES = 2;

const roundName = state => { const left = state.rounds - state.round; return left === 1 ? 'Final' : left === 2 ? 'Semifinal' : left === 3 ? 'Quartas de final' : `Rodada ${state.round + 1}`; };
const needOf = state => (state.legendary && state.rounds - state.round <= 2 ? 2 : 1);
const matchOf = state => state.matches[state.m];
const duelLabel = (state, match) => `${tag(state, match.a)} 🆚 ${match.b ? tag(state, match.b) : '_(folga)_'}`;
const pairUp = keys => Array.from({ length: keys.length / 2 }, (item, index) => ({ a: keys[index * 2], b: keys[index * 2 + 1], wa: 0, wb: 0, winner: null }));

function startDuel(state, env) {
  const kind = KINDS[state.duels % KINDS.length];
  state.duels++;
  state.duel = { ...make(kind, env.rng), misses: state.duel?.misses || 0, wrong: {} };
  state.until = env.now + state.duel.secs * 1000;
}
// Procura o próximo confronto sem vencedor; fecha a rodada e monta a seguinte quando acabam. Devolve o campeão ao final.
function advance(state, env) {
  for (;;) {
    const index = state.matches.findIndex(match => !match.winner);
    if (index >= 0) { state.m = index; state.duel = { misses: 0 }; startDuel(state, env); return null; }
    const winners = state.matches.map(match => match.winner);
    if (winners.length === 1) return winners[0];
    state.round++;
    state.matches = pairUp(winners);
  }
}

function tournament({ id, title, emoji, about, usage, lobby, legendary = false, trophy, extra = {} }) {
  const engine = {
    id, title, emoji, about, usage, lobby, ...extra,
    create({ players, rng, now }) {
      const people = C.people(players), keys = shuffle(people.map(person => person.key), rng), size = 2 ** Math.ceil(Math.log2(keys.length));
      const slots = [...keys, ...Array(size - keys.length).fill(null)];
      const matches = Array.from({ length: size / 2 }, (item, index) => ({ a: slots[index], b: slots[size - 1 - index], wa: 0, wb: 0, winner: null }));
      for (const match of matches) if (!match.b) match.winner = match.a;
      const state = { people, legendary, size, rounds: Math.log2(size), round: 0, matches, m: 0, duels: 0, duel: { misses: 0 }, until: 0 };
      const champion = advance(state, { rng, now });
      if (champion) bad('Poucos jogadores para montar a chave.');
      return state;
    },
    deadline: state => state.until,
    bracket(state) {
      return state.matches.map(match => `${match.winner ? '✅' : '▫️'} ${duelLabel(state, match)}${match.winner && match.b ? ` → ${tag(state, match.winner)}` : ''}`).join('\n');
    },
    view(state) {
      const match = matchOf(state), need = needOf(state);
      return `${emoji} *${title}* — ${roundName(state)} (${state.round + 1}/${state.rounds})\n${engine.bracket(state)}\n⚔️ *Duelo agora:* ${duelLabel(state, match)} — ${need > 1 ? 'melhor de 3' : 'ponto único'} (placar ${match.wa}×${match.wb})\n${state.duel.prompt}\n_Só os dois duelistas respondem, com !${id} RESPOSTA. ${state.duel.secs}s por prova._`;
    },
    // Marca o ponto, fecha o confronto se for o caso e prepara a próxima prova.
    point(state, key, env, how) {
      const match = matchOf(state), need = needOf(state);
      if (key === match.a) match.wa++; else match.wb++;
      const [mine, theirs] = key === match.a ? [match.wa, match.wb] : [match.wb, match.wa], loser = key === match.a ? match.b : match.a;
      if (mine < need) {
        state.duel.misses = 0; startDuel(state, env);
        return { text: `🎯 ${how} ${tag(state, key)} marcou! Placar: ${tag(state, match.a)} ${match.wa}×${match.wb} ${tag(state, match.b)}`, show: true };
      }
      match.winner = key;
      const head = `✅ ${how} ${tag(state, key)} venceu ${tag(state, loser)} por ${mine}×${theirs} e avança!`;
      const champion = advance(state, env);
      if (!champion) return { text: head, show: true };
      const second = loser === champion ? null : loser;
      const bumps = [{ key: champion, metric: 'torneios_vencidos' }];
      if (legendary) for (const person of state.people) bumps.push({ key: person.key, metric: 'eventos_participados' }, ...(person.key === champion ? [{ key: champion, metric: 'eventos_vitorias' }] : []));
      return {
        over: over([champion], legendary ? 'campeão lendário' : 'campeão do torneio', { trophies: [{ key: champion, id: trophy }], bumps, hall: [{ key: champion, category: legendary ? 'Torneio Lendário' : 'Torneio da Alcateia', title: legendary ? 'Campeão do Torneio Lendário' : 'Campeão do Torneio' }] }),
        text: `${head}\n🏁 *Fim do ${title.toLowerCase()}!* ${tag(state, champion)} é o grande campeão${second ? ` e ${tag(state, second)} fica com o vice` : ''}! 👑`,
      };
    },
    act(state, who, verb, input, env) {
      const choice = C.fold(verb).replace(/[^a-z0-9]/g, '');
      if (choice === 'status' || choice === 'chave' || !choice) return { text: '', show: true };
      const match = matchOf(state);
      if (who.key !== match.a && who.key !== match.b) bad(`Agora duelam ${duelLabel(state, match)}. Aguarde a sua chamada e torça em silêncio!`);
      const used = state.duel.wrong[who.key] || 0;
      if (used >= DUEL_WRONG) bad(`Você já errou ${DUEL_WRONG} vezes neste duelo. Deixe o adversário tentar!`);
      const guess = C.safeText(env.raw ?? [verb, input].filter(Boolean).join(' '), 120);
      if (!same(guess, state.duel.answers)) { state.duel.wrong[who.key] = used + 1; return { react: '❌', quiet: true }; }
      return engine.point(state, who.key, env, '⚡');
    },
    tick(state, env) {
      const match = matchOf(state);
      state.duel.misses++;
      if (state.duel.misses < MAX_MISSES) { const answer = state.duel.answers[0]; startDuel(state, env); return { text: `⌛ Ninguém acertou (era *${answer}*). Nova prova!`, show: true }; }
      const lucky = env.rng() < 0.5 ? match.a : match.b;
      return engine.point(state, lucky, env, '🪙 A moeda decidiu:');
    },
  };
  return engine;
}

const torneio = tournament({
  id: 'torneio', title: 'TORNEIO DA ALCATEIA', emoji: '🏆', about: 'Mata-mata de 4 a 8 jogadores com duelos relâmpago', usage: '!torneio • entrar • iniciar • !torneio RESPOSTA',
  lobby: { min: 4, max: 8, window: 2 * MIN }, trophy: 'campeao-do-torneio',
});
// Versão de evento: só admins abrem, cabe mais gente e as semifinais e a final são melhor de 3.
const torneiolendario = tournament({
  id: 'torneiolendario', title: 'TORNEIO LENDÁRIO', emoji: '🐺', about: 'O grande mata-mata da alcateia: até 16 jogadores, semifinais e final melhor de 3', usage: '!torneiolendario • entrar • iniciar • !torneiolendario RESPOSTA',
  lobby: { min: 4, max: 16, window: 3 * MIN }, legendary: true, trophy: 'campeao-lendario',
  extra: { adminOnly: true, group: 'eventos', feature: 'eventosalcateia' },
});

module.exports = [torneio, torneiolendario];
