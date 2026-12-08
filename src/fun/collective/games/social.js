'use strict';

// Dedução social: impostor, lobisomem e batata quente. Papéis e ações secretas passam pelo privado do bot.
const C = require('../common');
const B = require('../banks');

const { bad, over, tag, pickFrom, shuffle, int, fold, same, MIN, NUM, personIndex } = C;
const word = text => fold(text).replace(/[^a-z0-9]/g, '');
const seatList = (state, keys) => keys.map(key => `${NUM[C.indexOf(state, key) + 1] || `${C.indexOf(state, key) + 1}.`} ${tag(state, key)}`).join('\n');

// ── Impostor ──
const TURN = 60_000, VOTE = 90_000, LAST = 45_000, MAX_ROUNDS = 3;
const impAlive = state => state.alive.filter(key => state.impostors.includes(key));
const crewAlive = state => state.alive.filter(key => !state.impostors.includes(key));
const crewAll = state => state.people.map(person => person.key).filter(key => !state.impostors.includes(key));
const impostorWins = (state, reason) => over(state.impostors, reason, { trophies: state.impostors.map(key => ({ key, id: 'impostor-mestre' })) });
const crewWins = (state, reason) => over(crewAll(state), reason);

function nextRound(state, now) {
  state.round++; state.phase = 'dicas'; state.order = [...state.alive]; state.turn = 0; state.clues = []; state.until = now + TURN;
}
// Depois de uma rodada sem fim de jogo: próxima rodada ou vitória do impostor por ter sobrevivido.
function continueGame(state, now, text) {
  if (state.round >= MAX_ROUNDS) return { over: impostorWins(state, `sobreviveu a ${MAX_ROUNDS} rodadas`), text: `${text}\n🕵️ O impostor sobreviveu a ${MAX_ROUNDS} rodadas! A palavra era *${state.word}*.` };
  nextRound(state, now);
  return { text: `${text}\n➡️ *Rodada ${state.round}/${MAX_ROUNDS}*`, show: true };
}
function eliminate(state, key, now, how) {
  state.alive = state.alive.filter(item => item !== key);
  if (state.impostors.includes(key)) {
    state.caught = key; state.phase = 'ultima'; state.until = now + LAST;
    return { text: `${how} ${tag(state, key)} *era o impostor!* 🎯\nÚltima chance: adivinhar a palavra com *!impostor adivinhar PALAVRA* (${LAST / 1000}s).`, show: false };
  }
  if (crewAlive(state).length <= impAlive(state).length) return { over: impostorWins(state, 'os impostores igualaram a tripulação'), text: `${how} ${tag(state, key)} *era inocente*… 😈 O impostor venceu! A palavra era *${state.word}*.` };
  return continueGame(state, now, `${how} ${tag(state, key)} *era inocente*.`);
}
function closeVote(state, now) {
  const tally = new Map();
  for (const target of Object.values(state.votes)) tally.set(target, (tally.get(target) || 0) + 1);
  const top = Math.max(0, ...tally.values()), leaders = [...tally].filter(([, count]) => count === top).map(([key]) => key);
  if (!top || leaders.length !== 1) return continueGame(state, now, '🤝 Votos empatados (ou ninguém votou): ninguém foi eliminado.');
  return eliminate(state, leaders[0], now, `🗳️ Com ${top} voto${top > 1 ? 's' : ''},`);
}
function afterLastChance(state, now, text) {
  state.caught = null;
  if (!impAlive(state).length) return { over: crewWins(state, 'o impostor foi descoberto'), text: `${text}\n🎉 A tripulação venceu! A palavra era *${state.word}*.` };
  return continueGame(state, now, text);
}

const impostor = {
  id: 'impostor', title: 'IMPOSTOR', emoji: '🕵️', about: 'Todos recebem a palavra secreta, menos o impostor: descubra quem é', usage: '!impostor • !impostor entrar • !impostor iniciar • !impostor dica PALAVRA • !impostor votar N • !impostor adivinhar PALAVRA',
  dm: true, lobby: { min: 4, max: 12, window: 2 * MIN },
  create({ players, rng, now }) {
    const people = C.people(players), category = pickFrom(B.IMPOSTOR_CATEGORIES, rng), order = shuffle(people.map(person => person.key), rng);
    return { people, cat: category.name, word: pickFrom(category.words, rng), impostors: order.slice(0, people.length >= 8 ? 2 : 1), alive: [...order], phase: 'dicas', round: 1, order, turn: 0, clues: [], votes: {}, caught: null, until: now + TURN };
  },
  deadline: state => state.until,
  hand(state, key) {
    if (state.impostors.includes(key)) return `🕵️ *Você é o IMPOSTOR!*\nCategoria: *${state.cat}*. Você não sabe a palavra: use as dicas dos outros para se disfarçar.${state.impostors.length > 1 ? `\n🤝 Seu parceiro: ${state.impostors.filter(item => item !== key).map(item => tag(state, item)).join(' ')}` : ''}`;
    return `🔑 Palavra secreta: *${state.word}*\nCategoria: *${state.cat}*. Dê dicas que mostrem que você sabe, sem entregar demais!`;
  },
  hands: state => state.people.map(person => ({ key: person.key, text: impostor.hand(state, person.key) })),
  view(state) {
    const head = `🕵️ *IMPOSTOR* — rodada ${state.round}/${MAX_ROUNDS} • categoria *${state.cat}* • ${state.impostors.length} impostor${state.impostors.length > 1 ? 'es' : ''} entre ${state.alive.length} vivos`;
    const clues = state.clues.length ? `\n💬 *Dicas:* ${state.clues.map(item => `${tag(state, item.key)}: _${item.text}_`).join(' • ')}` : '';
    if (state.phase === 'dicas') return `${head}${clues}\n👉 Vez de ${tag(state, state.order[state.turn])}: *!impostor dica PALAVRA*`;
    if (state.phase === 'votacao') return `${head}${clues}\n🗳️ *Votação* — quem é o impostor? *!impostor votar N*\n${seatList(state, state.alive)}\n_${Object.keys(state.votes).length}/${state.alive.length} votos_`;
    return `${head}\n🎯 ${tag(state, state.caught)} tem uma chance: *!impostor adivinhar PALAVRA*`;
  },
  act(state, who, verb, input, env) {
    const action = word(verb);
    if (env.dm) bad('Dicas, votos e palpites vão no grupo. Aqui você só consulta o seu papel (mande !impostor sem nada).');
    if (state.phase === 'ultima') {
      if (action !== 'adivinhar' || who.key !== state.caught) bad(`Agora só ${tag(state, state.caught)} age: tentando adivinhar a palavra.`);
      if (same(input, [state.word])) return { over: impostorWins(state, 'adivinhou a palavra secreta'), text: `🎯 *${state.word}!* ${tag(state, who.key)} acertou a palavra e virou o jogo! 😈` };
      return afterLastChance(state, env.now, `❌ ${tag(state, who.key)} errou a palavra (era *${state.word}*).`);
    }
    if (!state.alive.includes(who.key)) bad('Você está fora da rodada e assiste em silêncio. 🤫');
    if (state.phase === 'dicas') {
      if (!['dica', 'pista'].includes(action)) bad('Fase de dicas: use *!impostor dica PALAVRA* na sua vez.');
      if (who.key !== state.order[state.turn]) bad(`Ainda não é a sua vez: ${tag(state, state.order[state.turn])} está dando a dica.`);
      const text = C.safeText(input, 24);
      if (text.length < 2) bad('Dê uma dica de 2 a 24 letras (uma palavra ou expressão curta).');
      state.clues.push({ key: who.key, text }); state.turn++;
      if (state.turn >= state.order.length) { state.phase = 'votacao'; state.votes = {}; state.until = env.now + VOTE; return { text: '🗳️ *Todas as dicas foram dadas!* Hora de votar.', show: true }; }
      return { text: `💬 ${tag(state, who.key)}: _${text}_`, show: true };
    }
    if (!['votar', 'voto'].includes(action)) bad('Fase de votação: use *!impostor votar N* (o número da lista).');
    const index = personIndex(state, input), target = state.people[index]?.key;
    if (!target || !state.alive.includes(target)) bad('Vote em alguém que ainda está vivo (use o número da lista).');
    if (target === who.key) bad('Você não pode votar em si mesmo.');
    if (Object.hasOwn(state.votes, who.key)) bad('Você já votou nesta rodada.');
    state.votes[who.key] = target;
    if (Object.keys(state.votes).length >= state.alive.length) return closeVote(state, env.now);
    return { react: '🗳️', quiet: true };
  },
  tick(state, env) {
    if (state.phase === 'dicas') {
      const key = state.order[state.turn]; state.clues.push({ key, text: '(sem dica)' }); state.turn++;
      if (state.turn >= state.order.length) { state.phase = 'votacao'; state.votes = {}; state.until = env.now + VOTE; return { text: `⏱️ ${tag(state, key)} ficou sem dica. 🗳️ Hora de votar!`, show: true }; }
      state.until = env.now + TURN;
      return { text: `⏱️ ${tag(state, key)} demorou e ficou sem dica.`, show: true };
    }
    if (state.phase === 'votacao') return closeVote(state, env.now);
    return afterLastChance(state, env.now, `⏱️ ${tag(state, state.caught)} não respondeu a tempo.`);
  },
};

// ── Lobisomem ──
const NIGHT = 90_000, DAY = 120_000;
const ROLE_NAME = Object.freeze({ lobo: '🐺 Lobisomem', vidente: '🔮 Vidente', medico: '🩺 Médico', aldeao: '🧑‍🌾 Aldeão' });
const wolves = state => state.alive.filter(key => state.roles[key] === 'lobo');
const holders = (state, role) => state.alive.filter(key => state.roles[key] === role);
function werewolfWin(state) {
  const pack = wolves(state).length, rest = state.alive.length - pack;
  if (!pack) return over(state.people.map(person => person.key).filter(key => state.roles[key] !== 'lobo'), 'a vila expulsou todos os lobisomens');
  if (pack >= rest) return over(state.people.map(person => person.key).filter(key => state.roles[key] === 'lobo'), 'os lobisomens dominaram a vila');
  return null;
}
const pendingNight = state => [...wolves(state).filter(key => state.night.wolves[key] === undefined), ...holders(state, 'vidente').filter(() => state.night.seer === null), ...holders(state, 'medico').filter(() => state.night.doctor === null)];
function nightPrompts(state) {
  const list = seatList(state, state.alive), dm = [];
  for (const key of wolves(state)) dm.push({ key, text: `🌙 *Noite ${state.day}* — escolha a vítima: *!lobisomem matar N*\n${list}` });
  for (const key of holders(state, 'vidente')) dm.push({ key, text: `🌙 *Noite ${state.day}* — quem investigar? *!lobisomem ver N*\n${list}` });
  for (const key of holders(state, 'medico')) dm.push({ key, text: `🌙 *Noite ${state.day}* — quem proteger? *!lobisomem proteger N*\n${list}` });
  return dm;
}
function startNight(state, now) { state.phase = 'noite'; state.night = { wolves: {}, seer: null, doctor: null }; state.until = now + NIGHT; }
function resolveNight(state, env) {
  const tally = new Map();
  for (const target of Object.values(state.night.wolves)) tally.set(target, (tally.get(target) || 0) + 1);
  const top = Math.max(0, ...tally.values()), leaders = [...tally].filter(([, count]) => count === top).map(([key]) => key);
  const victim = leaders.length ? leaders[int(env.rng, leaders.length)] : null;
  let text;
  if (!victim) text = '☀️ *Amanheceu.* Os lobisomens não agiram e ninguém foi atacado.';
  else if (state.night.doctor === victim) text = '☀️ *Amanheceu.* Os lobisomens atacaram, mas o médico salvou a vítima! Ninguém morreu.';
  else { state.alive = state.alive.filter(key => key !== victim); text = `☀️ *Amanheceu.* ${tag(state, victim)} foi encontrado(a) sem vida... era ${ROLE_NAME[state.roles[victim]]}.`; }
  const end = werewolfWin(state);
  if (end) return { over: end, text: `${text}\n${wolves(state).length === 0 ? '🎉 A vila venceu!' : '😈 Os lobisomens venceram!'}` };
  state.phase = 'dia'; state.votes = {}; state.until = env.now + DAY;
  return { text: `${text}\n🗳️ *Dia ${state.day}* — votem em quem expulsar: *!lobisomem votar N*`, show: true };
}
function resolveDay(state, env) {
  const tally = new Map();
  for (const target of Object.values(state.votes)) tally.set(target, (tally.get(target) || 0) + 1);
  const top = Math.max(0, ...tally.values()), leaders = [...tally].filter(([, count]) => count === top).map(([key]) => key);
  let text = '🤝 Empate (ou ninguém votou): a vila não expulsou ninguém.';
  if (top && leaders.length === 1) { const key = leaders[0]; state.alive = state.alive.filter(item => item !== key); text = `⚖️ A vila expulsou ${tag(state, key)} (${top} voto${top > 1 ? 's' : ''}) — era ${ROLE_NAME[state.roles[key]]}.`; }
  const end = werewolfWin(state);
  if (end) return { over: end, text: `${text}\n${wolves(state).length === 0 ? '🎉 A vila venceu!' : '😈 Os lobisomens venceram!'}` };
  state.day++; startNight(state, env.now);
  return { text: `${text}\n🌙 *Cai a noite ${state.day}...* Agindo em segredo no privado do bot.`, dm: nightPrompts(state), show: true };
}

const lobisomem = {
  id: 'lobisomem', title: 'LOBISOMEM', emoji: '🐺', about: 'A vila contra os lobisomens: noites secretas, dias de votação', usage: '!lobisomem • !lobisomem entrar • !lobisomem iniciar • (privado) matar|ver|proteger N • !lobisomem votar N',
  dm: true, lobby: { min: 5, max: 14, window: 150_000 },
  create({ players, rng, now }) {
    const people = C.people(players), order = shuffle(people.map(person => person.key), rng), wolfCount = Math.max(1, Math.floor(people.length / 4));
    const roles = {};
    order.forEach((key, index) => { roles[key] = index < wolfCount ? 'lobo' : index === wolfCount ? 'vidente' : index === wolfCount + 1 && people.length >= 6 ? 'medico' : 'aldeao'; });
    const state = { people, roles, alive: people.map(person => person.key), day: 1, phase: 'noite', night: { wolves: {}, seer: null, doctor: null }, votes: {}, until: now + NIGHT };
    return state;
  },
  deadline: state => state.until,
  hand(state, key) {
    const role = state.roles[key], mates = wolves(state).filter(item => item !== key);
    const about = { lobo: `Cada noite, escolham uma vítima.${mates.length ? `\n🐺 Seus companheiros: ${mates.map(item => tag(state, item)).join(' ')}` : ''}`, vidente: 'Cada noite, investigue alguém: eu digo se é lobisomem.', medico: 'Cada noite, proteja alguém do ataque (inclusive a você).', aldeao: 'Descubra os lobisomens durante o dia e vote com sabedoria.' }[role];
    return `*Você é ${ROLE_NAME[role]}!*\n${about}\n_Ações secretas: mande para o privado do bot, ex.: !lobisomem matar 3_`;
  },
  hands: state => [...state.people.map(person => ({ key: person.key, text: lobisomem.hand(state, person.key) })), ...nightPrompts(state)],
  view(state) {
    const head = `🐺 *LOBISOMEM* — ${state.phase === 'noite' ? `🌙 noite ${state.day}` : `☀️ dia ${state.day}`} • ${state.alive.length} vivos • ${wolves(state).length} lobisomem(ns) à solta`;
    if (state.phase === 'noite') return `${head}\n_A vila dorme... os papéis agem em segredo no privado (${pendingNight(state).length} pendente(s))._\n${seatList(state, state.alive)}`;
    return `${head}\n🗳️ Votem com *!lobisomem votar N* (${Object.keys(state.votes).length}/${state.alive.length}):\n${seatList(state, state.alive)}`;
  },
  act(state, who, verb, input, env) {
    const action = word(verb), role = state.roles[who.key];
    if (!state.alive.includes(who.key)) bad('Você está fora da partida e assiste em silêncio. 🤫');
    if (['matar', 'ver', 'proteger'].includes(action)) {
      if (!env.dm) bad('Ações da noite são secretas: mande no *privado* do bot (ex.: !lobisomem matar 3).');
      if (state.phase !== 'noite') bad('É dia! As ações secretas só acontecem à noite.');
      const index = personIndex(state, input), target = state.people[index]?.key;
      if (!target || !state.alive.includes(target)) bad('Escolha alguém vivo pelo número da lista.');
      if (action === 'matar') {
        if (role !== 'lobo') bad('Só os lobisomens atacam.');
        if (state.roles[target] === 'lobo') bad('Lobisomens não atacam a própria matilha.');
        if (state.night.wolves[who.key] !== undefined) bad('Você já escolheu a vítima desta noite.');
        state.night.wolves[who.key] = target;
      } else if (action === 'ver') {
        if (role !== 'vidente') bad('Só a vidente investiga.');
        if (state.night.seer !== null) bad('Você já investigou esta noite.');
        if (target === who.key) bad('Investigue outra pessoa.');
        state.night.seer = target;
        const result = { dm: [{ key: who.key, text: `🔮 ${tag(state, target)} ${state.roles[target] === 'lobo' ? '*É* um lobisomem! 🐺' : '*não é* lobisomem.'}` }] };
        return pendingNight(state).length ? { ...result, dmReply: '🔮 Visão registrada. A resposta chegou no seu privado.' } : { ...resolveNight(state, env), dm: result.dm };
      } else {
        if (role !== 'medico') bad('Só o médico protege.');
        if (state.night.doctor !== null) bad('Você já protegeu alguém esta noite.');
        state.night.doctor = target;
      }
      return pendingNight(state).length ? { dmReply: '🤫 Ação registrada em segredo.', quiet: true } : resolveNight(state, env);
    }
    if (env.dm) bad('Aqui só vão as ações secretas (matar, ver, proteger). Votos são no grupo.');
    if (action !== 'votar') bad('Use *!lobisomem votar N* durante o dia.');
    if (state.phase !== 'dia') bad('É noite! A votação só acontece de dia.');
    const index = personIndex(state, input), target = state.people[index]?.key;
    if (!target || !state.alive.includes(target)) bad('Vote em alguém vivo pelo número da lista.');
    if (target === who.key) bad('Você não pode votar em si mesmo.');
    if (Object.hasOwn(state.votes, who.key)) bad('Você já votou hoje.');
    state.votes[who.key] = target;
    if (Object.keys(state.votes).length >= state.alive.length) return resolveDay(state, env);
    return { react: '🗳️', quiet: true };
  },
  tick: (state, env) => (state.phase === 'noite' ? resolveNight(state, env) : resolveDay(state, env)),
};

// ── Batata quente ──
const batataquente = {
  id: 'batataquente', title: 'BATATA QUENTE', emoji: '🥔', about: 'Passe a batata antes que ela exploda: o último de pé vence', usage: '!batataquente • !batataquente entrar • !batataquente iniciar • !batataquente passar [N|@pessoa]',
  lobby: { min: 3, max: 12, window: 90_000 },
  create({ players, rng, now }) {
    const people = C.people(players), alive = people.map(person => person.key);
    return { people, alive, holder: pickFrom(alive, rng), prev: null, round: 1, boomAt: now + 20_000 + int(rng, 36) * 1000 };
  },
  deadline: state => state.boomAt,
  view(state) { return `🥔 *BATATA QUENTE* — rodada ${state.round} • vivos: ${state.alive.map(key => tag(state, key)).join(' ')}\n🔥 Com ${tag(state, state.holder)}! Passe com *!batataquente passar N* (ou @pessoa).\n${seatList(state, state.alive)}\n_A batata explode a qualquer momento!_`; },
  act(state, who, verb, input, env) {
    if (!state.alive.includes(who.key)) bad('Você já explodiu! Assista de camarote. 🍿');
    if (word(verb) !== 'passar') bad('Use *!batataquente passar N* (ou @pessoa) quando a batata estiver com você.');
    if (state.holder !== who.key) bad(`A batata está com ${tag(state, state.holder)}, não com você!`);
    let target;
    if (!String(input).trim()) { const options = state.alive.filter(key => key !== who.key && (key !== state.prev || state.alive.length === 2)); target = options[int(env.rng, options.length)]; }
    else target = state.people[personIndex(state, input)]?.key;
    if (!target || !state.alive.includes(target)) bad('Passe para alguém vivo (número da lista ou @pessoa).');
    if (target === who.key) bad('Você não pode passar a batata para si mesmo.');
    if (target === state.prev && state.alive.length > 2) bad('Sem devolver na hora! Escolha outra pessoa.');
    state.prev = who.key; state.holder = target;
    return { text: `🥔 ${tag(state, who.key)} passou a batata para ${tag(state, target)}! 🔥` };
  },
  tick(state, env) {
    const burned = state.holder;
    state.alive = state.alive.filter(key => key !== burned);
    if (state.alive.length === 1) return { over: over(state.alive, 'último de pé'), text: `💥 *BOOM!* ${tag(state, burned)} explodiu!\n🏆 ${tag(state, state.alive[0])} sobreviveu a todas as batatas!` };
    state.round++; state.prev = null; state.holder = pickFrom(state.alive, env.rng); state.boomAt = env.now + 20_000 + int(env.rng, 36) * 1000;
    return { text: `💥 *BOOM!* ${tag(state, burned)} explodiu e está fora!\n🥔 Nova batata, agora com ${tag(state, state.holder)}!`, show: true };
  },
};

module.exports = [impostor, lobisomem, batataquente];
