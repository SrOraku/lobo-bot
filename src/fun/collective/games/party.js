'use strict';

// Brincadeiras rápidas de festa: verdade, desafio, eu nunca, quem é mais e quem sou eu.
const C = require('../common');
const B = require('../banks');

const { bad, over, tag, pickFresh, pickFrom, int, fold, same, MIN } = C;
const mem = (state, who) => { let index = C.indexOf(state, who.key); if (index < 0) { state.people.push({ key: who.key, jid: who.jid }); index = state.people.length - 1; } return index; };
const word = text => fold(text).replace(/[^a-z0-9]/g, '');

// Verdade e desafio compartilham a mesma estrutura: sorteia um item, o alvo cumpre e confirma ou troca uma vez.
function prompt({ id, title, emoji, about, usage, bank, noun, fresh, done, doneVerbs, doneMetric, hint }) {
  return {
    id, title, emoji, about, usage, light: true, open: true, needsTarget: true,
    create({ host, target, rng, last, now }) {
      const who = target || host, people = [{ key: who.key, jid: who.jid }];
      if (who.key !== host.key) people.push({ key: host.key, jid: host.jid });
      return { people, target: who.key, host: host.key, q: pickFresh(bank, rng, last?.q), swapped: false, until: now + 5 * MIN };
    },
    deadline: state => state.until,
    view(state) {
      return `${emoji} *${title} para ${tag(state, state.target)}*\n> ${bank[state.q]}\n_${hint}_`;
    },
    act(state, who, verb, input, env) {
      const choice = word(verb);
      if (who.key !== state.target && !env.admin) bad(`Só ${tag(state, state.target)} responde. Quer a sua vez? Use !${id} eu.`);
      if (doneVerbs.includes(choice)) return { over: over([], `${noun} cumprido`, { bumps: [{ key: state.target, metric: doneMetric }] }), text: `${done} ${tag(state, state.target)}! 👏` };
      if (choice === 'trocar') {
        if (state.swapped) bad('Você já trocou uma vez. Cumpra este ou use "recusar".');
        state.swapped = true; state.q = pickFresh(bank, env.rng, state.q);
        return { text: `🔁 ${fresh}:\n> ${bank[state.q]}` };
      }
      if (choice === 'recusar' || choice === 'passar') return { over: over([], `${noun} recusado`, { silent: true }), text: `🤝 ${tag(state, state.target)} preferiu pular. Sem problema!` };
      return bad(`Use "${doneVerbs[0]}" quando terminar, "trocar" para outro ${noun} (uma vez) ou "recusar".`);
    },
    tick: () => ({ over: over([], 'tempo esgotado', { silent: true }), silent: true }),
  };
}

const verdade = prompt({
  id: 'verdade', title: 'VERDADE', emoji: '🫣', about: 'Uma pergunta sincera para você ou para quem você marcar', usage: '!verdade [@pessoa|aleatorio] • !verdade respondi • !verdade trocar',
  bank: B.TRUTHS, noun: 'pergunta', fresh: 'Nova pergunta', done: '✅ Resposta sincera de', doneVerbs: ['respondi', 'respondeu', 'pronto', 'feito'], doneMetric: 'verdades_respondidas',
  hint: 'Responda no chat e confirme com !verdade respondi. Pode !verdade trocar (uma vez) ou !verdade recusar.',
});
const desafio = prompt({
  id: 'desafio', title: 'DESAFIO', emoji: '🔥', about: 'Uma missão divertida e segura para você ou para quem você marcar', usage: '!desafio [@pessoa|aleatorio] • !desafio cumpri • !desafio trocar',
  bank: B.DARES, noun: 'desafio', fresh: 'Novo desafio', done: '🔥 Desafio cumprido por', doneVerbs: ['cumpri', 'cumprido', 'feito', 'pronto'], doneMetric: 'desafios_cumpridos',
  hint: 'Cumpra no chat e confirme com !desafio cumpri. Pode !desafio trocar (uma vez) ou !desafio recusar. Ninguém é obrigado!',
});

// ── Eu nunca ──
const eununca = {
  id: 'eununca', title: 'EU NUNCA', emoji: '🙈', about: 'Todos respondem se já fizeram ou nunca fizeram', usage: '!eununca • !eununca eu • !eununca nunca • !eununca fechar',
  light: true, open: true,
  create({ host, rng, last, now }) {
    return { people: [], host: host.key, s: pickFresh(B.NUNCA, rng, last?.s), votes: {}, until: now + 2 * MIN };
  },
  deadline: state => state.until,
  view(state) { return `🙈 *EU NUNCA*\n> ${B.NUNCA[state.s]}\n_Responda com !eununca eu (já fiz) ou !eununca nunca. Encerra em 2 min ou com !eununca fechar._`; },
  summary(state) {
    const did = state.people.filter(person => state.votes[person.key] === 'eu'), never = state.people.filter(person => state.votes[person.key] === 'nunca');
    const names = list => (list.length ? list.map(person => tag(state, person.key)).join(' ') : '—');
    return `🙈 *EU NUNCA — resultado*\n> ${B.NUNCA[state.s]}\n😈 *Já fizeram (${did.length}):* ${names(did)}\n😇 *Nunca fizeram (${never.length}):* ${names(never)}`;
  },
  act(state, who, verb, input, env) {
    const choice = word(verb);
    if (choice === 'fechar') {
      if (who.key !== state.host && !env.admin) bad('Só quem abriu (ou um admin) fecha a rodada.');
      return { over: over([], 'rodada fechada', { silent: state.people.length === 0 }), text: eununca.summary(state) };
    }
    const answer = ['eu', 'ja', 'jafiz', 'fiz', 'sim'].includes(choice) ? 'eu' : ['nunca', 'jamais', 'nao', 'nuncafiz'].includes(choice) ? 'nunca' : null;
    if (!answer) bad('Responda com !eununca eu (já fiz) ou !eununca nunca.');
    mem(state, who);
    state.votes[who.key] = answer;
    if (state.people.length >= 25) return { over: over([], 'muita gente respondeu'), text: eununca.summary(state) };
    return { react: '✅', quiet: true };
  },
  tick: state => ({ over: over([], 'tempo esgotado', { silent: state.people.length === 0 }), text: eununca.summary(state), silent: state.people.length === 0 }),
};

// ── Quem é mais...? ──
const quemmais = {
  id: 'quemmais', title: 'QUEM É MAIS...?', emoji: '🗳️', about: 'Votação divertida: quem do grupo é mais provável de...', usage: '!quemmais • !quemmais N • !quemmais fechar',
  light: true, open: true, needsPeople: true,
  create({ host, people, rng, last, now }) {
    const pool = people.filter(person => person.key !== host.key);
    if (pool.length < 3) bad('Poucas pessoas entraram nas brincadeiras (são precisas 3 além de você). Peçam para usar !permitirinteracoes.');
    const chosen = C.shuffle(pool, rng).slice(0, Math.min(5, pool.length));
    return { people: chosen.map(person => ({ key: person.key, jid: person.jid })), host: host.key, q: pickFresh(B.QUEMMAIS, rng, last?.q), votes: {}, until: now + 2 * MIN, count: chosen.length };
  },
  deadline: state => state.until,
  options: state => state.people.map((person, index) => `${C.NUM[index + 1]} ${tag(state, person.key)}`).join('\n'),
  view(state) { return `🗳️ *QUEM É MAIS PROVÁVEL DE...*\n> ${B.QUEMMAIS[state.q]}?\n${quemmais.options(state)}\n_Vote com !quemmais NÚMERO (um voto por pessoa)._`; },
  result(state) {
    const tally = state.people.map(() => 0);
    for (const index of Object.values(state.votes)) tally[index]++;
    const best = Math.max(...tally), voters = Object.keys(state.votes).length;
    const lines = state.people.map((person, index) => `${tally[index] === best && best > 0 ? '👑' : '▫️'} ${tag(state, person.key)} — ${tally[index]} voto${tally[index] === 1 ? '' : 's'}`);
    const headline = !voters ? '_Ninguém votou. A matilha está tímida hoje!_' : tally.filter(count => count === best).length > 1 ? '🤝 *Empate técnico!*' : `🏆 *${tag(state, state.people[tally.indexOf(best)].key)}* é o(a) mais provável de ${B.QUEMMAIS[state.q]}!`;
    return `🗳️ *QUEM É MAIS — resultado*\n${headline}\n${lines.join('\n')}`;
  },
  act(state, who, verb, input, env) {
    const choice = word(verb) === 'votar' ? word(input) : word(verb);
    if (choice === 'fechar') {
      if (who.key !== state.host && !env.admin) bad('Só quem abriu (ou um admin) fecha a votação.');
      return { over: over([], 'votação fechada', { silent: !Object.keys(state.votes).length }), text: quemmais.result(state) };
    }
    const number = Number(choice);
    if (!Number.isInteger(number) || number < 1 || number > state.count) bad(`Vote com um número de 1 a ${state.count}.`);
    if (Object.hasOwn(state.votes, who.key)) bad('Você já votou nesta rodada.');
    state.votes[who.key] = number - 1;
    if (Object.keys(state.votes).length >= 12) return { over: over([], 'votos suficientes'), text: quemmais.result(state) };
    return { react: '🗳️', quiet: true };
  },
  tick: state => ({ over: over([], 'tempo esgotado', { silent: !Object.keys(state.votes).length }), text: quemmais.result(state), silent: !Object.keys(state.votes).length }),
};

// ── Quem sou eu? ──
const CLUE_GAP = 45_000, GUESSES = 3;
const quemsoueu = {
  id: 'quemsoueu', title: 'QUEM SOU EU?', emoji: '🎭', about: 'Descubra o personagem, anime ou filme com poucas pistas', usage: '!quemsoueu [personagem|anime|filme] • !quemsoueu RESPOSTA • !quemsoueu dica',
  open: true, light: false, openWords: ['personagem', 'anime', 'filme'],
  create({ host, args, rng, last, now }) {
    const banks = B.CHARACTERS(), kind = ['personagem', 'anime', 'filme'].find(name => name === fold(args?.[0])) || pickFrom(Object.keys(banks), rng);
    const list = banks[kind], index = pickFresh(list, rng, last?.kind === kind ? last.i : -1), item = list[index];
    return { people: [{ key: host.key, jid: host.jid }], host: host.key, kind, i: index, shown: 1, wrong: {}, nextAt: now + CLUE_GAP, answerBy: now + CLUE_GAP * (item.clues.length + 1) };
  },
  item: state => B.CHARACTERS()[state.kind][state.i],
  deadline: state => (state.shown < quemsoueu.item(state).clues.length ? state.nextAt : state.answerBy),
  view(state) {
    const item = quemsoueu.item(state), clues = item.clues.slice(0, state.shown).map((clue, index) => `${C.NUM[index + 1]} ${clue}`).join('\n');
    return `🎭 *QUEM SOU EU?* _(${state.kind})_\n${clues}\n_Respondam com !quemsoueu SUA RESPOSTA. Valem ${item.clues.length - state.shown + 1} ponto(s) agora; ${GUESSES} palpites por pessoa._`;
  },
  reveal(state, now) {
    state.shown++;
    state.nextAt = now + CLUE_GAP;
    return `💡 *Nova pista (${state.shown}/${quemsoueu.item(state).clues.length}):* ${quemsoueu.item(state).clues[state.shown - 1]}`;
  },
  act(state, who, verb, input, env) {
    const item = quemsoueu.item(state), guess = [verb, input].filter(Boolean).join(' ');
    if (word(verb) === 'dica') {
      if (state.shown >= item.clues.length) bad('Todas as pistas já foram reveladas.');
      return { text: quemsoueu.reveal(state, env.now) };
    }
    const used = state.wrong[who.key] || 0;
    if (used >= GUESSES) bad(`Você já gastou seus ${GUESSES} palpites. Deixe os outros tentarem!`);
    if (same(guess, item.answers)) {
      const points = item.clues.length - state.shown + 1;
      mem(state, who);
      return { over: over([who.key], `acertou com ${state.shown} pista(s)`, { scores: { [who.key]: points } }), text: `🎉 *${item.name}!* ${tag(state, who.key)} acertou com ${state.shown} pista(s) e leva ${points} ponto(s)!` };
    }
    state.wrong[who.key] = used + 1;
    mem(state, who);
    return { text: `❌ Não é isso, ${tag(state, who.key)}. Restam ${GUESSES - used - 1} palpite(s) para você.` };
  },
  tick(state, env) {
    const item = quemsoueu.item(state);
    if (state.shown < item.clues.length) return { text: quemsoueu.reveal(state, env.now) };
    return { over: over([], 'ninguém acertou'), text: `⌛ Acabou o tempo! Era *${item.name}*.` };
  },
};

module.exports = [verdade, desafio, eununca, quemmais, quemsoueu];
