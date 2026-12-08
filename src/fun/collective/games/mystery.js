'use strict';

// Mistério e cooperação: detetive, telefone sem fio (versão emoji), história coletiva e escape room.
const C = require('../common');
const B = require('../banks');
const CHARADAS = require('../../../games/banks/charadas');

const { bad, over, tag, pickFrom, shuffle, int, fold, same, MIN, NUM, similarity } = C;
const word = text => fold(text).replace(/[^a-z0-9]/g, '');
const mem = (state, who) => { let index = C.indexOf(state, who.key); if (index < 0) { state.people.push({ key: who.key, jid: who.jid }); index = state.people.length - 1; } return index; };

// ── Detetive ──
const CLUE_GAP = 40_000, MAX_CLUES = 12, FINAL = 60_000, LIVES = 2;
const KINDS = Object.freeze([['s', 'Suspeitos', 'suspects'], ['w', 'Armas', 'weapons'], ['p', 'Locais', 'places']]);
const dropped = (state, kind, index) => state.order.slice(0, state.shown).some(item => item.t === kind && item.i === index);

const detetive = {
  id: 'detetive', title: 'DETETIVE', emoji: '🔎', about: 'Quem fez o quê, onde? Descarte pistas e acuse o culpado', usage: '!detetive • !detetive acusar SUSPEITO ARMA LOCAL (números) • !detetive dica',
  open: true,
  create({ host, rng, now }) {
    const pick = list => shuffle(list.map((name, index) => index), rng).slice(0, 6).map(index => list[index]);
    const suspects = pick(B.SUSPECTS), weapons = pick(B.WEAPONS), places = pick(B.PLACES);
    const sol = { s: int(rng, 6), w: int(rng, 6), p: int(rng, 6) };
    const wrong = [];
    for (const [kind] of KINDS) for (let i = 0; i < 6; i++) if (i !== sol[kind]) wrong.push({ t: kind, i });
    return { people: [{ key: host.key, jid: host.jid }], host: host.key, suspects, weapons, places, sol, order: shuffle(wrong, rng), shown: 3, lives: {}, nextAt: now + CLUE_GAP, finalAt: now + FINAL + CLUE_GAP * (MAX_CLUES - 3) };
  },
  deadline: state => (state.shown < MAX_CLUES ? state.nextAt : state.finalAt),
  view(state) {
    const column = ([kind, label, field]) => `*${label}:* ${state[field].map((name, index) => `${NUM[index + 1]}${dropped(state, kind, index) ? `~${name}~` : name}`).join(' • ')}`;
    return `🔎 *O MISTÉRIO DA MANSÃO* — pistas ${state.shown}/${MAX_CLUES} (as riscadas estão descartadas)\n${KINDS.map(column).join('\n')}\n_Acuse com *!detetive acusar S A L* (3 números). Cada um tem ${LIVES} chances; uma pista nova a cada ${CLUE_GAP / 1000}s (ou *!detetive dica*)._`;
  },
  reveal(state, now) {
    state.shown++; state.nextAt = now + CLUE_GAP;
    const item = state.order[state.shown - 1], field = KINDS.find(([kind]) => kind === item.t);
    return `💡 *Nova pista:* não foi ${field[1] === 'Suspeitos' ? '' : field[1] === 'Armas' ? 'a arma ' : 'no local '}*${state[field[2]][item.i]}*.`;
  },
  act(state, who, verb, input, env) {
    const action = word(verb);
    if (action === 'dica') {
      if (state.shown >= MAX_CLUES) bad('Todas as pistas já foram reveladas.');
      return { text: detetive.reveal(state, env.now), show: true };
    }
    if (['status', 'pistas'].includes(action)) return { text: '', show: true };
    if (action !== 'acusar') bad('Use *!detetive acusar S A L* (números do suspeito, da arma e do local) ou *!detetive dica*.');
    const used = state.lives[who.key] || 0;
    if (used >= LIVES) bad(`Você já gastou suas ${LIVES} chances. Ajude os colegas com palpites!`);
    const parts = String(input).split(/[\s,]+/).filter(Boolean).map(Number);
    if (parts.length !== 3 || parts.some(number => !Number.isInteger(number) || number < 1 || number > 6)) bad('Acuse com 3 números de 1 a 6: suspeito, arma e local (ex.: !detetive acusar 2 4 1).');
    const guess = { s: parts[0] - 1, w: parts[1] - 1, p: parts[2] - 1 };
    for (const [kind, label, field] of KINDS) if (dropped(state, kind, guess[kind])) bad(`${state[field][guess[kind]]} já foi descartado(a) (${label.toLowerCase()}). Escolha outro.`);
    mem(state, who);
    if (guess.s === state.sol.s && guess.w === state.sol.w && guess.p === state.sol.p) {
      return { over: over([who.key], 'desvendou o mistério', { trophies: [{ key: who.key, id: 'detetive-mestre' }] }), text: `🎉 *Caso encerrado!* ${tag(state, who.key)} desvendou: *${state.suspects[state.sol.s]}* com *${state.weapons[state.sol.w]}* no(a) *${state.places[state.sol.p]}*!` };
    }
    state.lives[who.key] = used + 1;
    const hits = ['s', 'w', 'p'].filter(kind => guess[kind] === state.sol[kind]).length;
    return { text: `❌ ${tag(state, who.key)} errou a acusação (${hits === 0 ? 'nada confere' : `${hits} de 3 elemento(s) certo(s)`}). Restam ${LIVES - used - 1} chance(s) para você.` };
  },
  tick(state, env) {
    if (state.shown < MAX_CLUES) return { text: detetive.reveal(state, env.now), show: true };
    return { over: over([], 'ninguém desvendou'), text: `⌛ O tempo acabou! O culpado era *${state.suspects[state.sol.s]}* com *${state.weapons[state.sol.w]}* no(a) *${state.places[state.sol.p]}*.` };
  },
};

// ── Telefone sem fio (emoji) ──
const STEP = 90_000;
const isEmojiStep = index => index % 2 === 0;
const EMOJI = /\p{Extended_Pictographic}/u, WORDS = /[\p{L}\p{N}]/u;
const telefone = {
  id: 'telefone', title: 'TELEFONE SEM FIO', emoji: '📞', about: 'Frase vira emojis, emojis viram frase... e no fim a risada', usage: '!telefone • entrar • iniciar • (privado) !telefone SUA VERSÃO',
  dm: true, lobby: { min: 3, max: 10, window: 2 * MIN },
  create({ players, rng, now }) {
    const people = C.people(players);
    return { people, order: shuffle(people.map(person => person.key), rng), phrase: pickFrom(B.PHRASES, rng), versions: [], step: 0, until: now + STEP };
  },
  deadline: state => state.until,
  holder: state => state.order[state.step],
  prompt(state) {
    const previous = state.step === 0 ? state.phrase : state.versions[state.step - 1].text;
    return isEmojiStep(state.step)
      ? `📞 *Sua vez!* Recebi esta frase:\n> ${previous}\nConte para o próximo usando *só emojis* (nada de letras): *!telefone 🐺🌕🍿*`
      : `📞 *Sua vez!* Recebi estes emojis:\n> ${previous}\nDescubra a frase e escreva em *texto simples* (sem emojis): *!telefone o lobo uivou...*`;
  },
  hand(state, key) { return key === telefone.holder(state) ? telefone.prompt(state) : null; },
  hands: state => [{ key: telefone.holder(state), text: telefone.prompt(state) }],
  view(state) { return `📞 *TELEFONE SEM FIO* — elo ${state.step + 1}/${state.order.length}: vez de ${tag(state, telefone.holder(state))} (no privado do bot)\n${state.order.map((key, index) => `${index < state.step ? '✅' : index === state.step ? '👉' : '▫️'} ${tag(state, key)}`).join(' ')}`; },
  finish(state) {
    const texts = state.versions.filter((item, index) => !isEmojiStep(index)), last = texts.at(-1)?.text || '';
    const score = similarity(state.phrase, last), chain = state.versions.map((item, index) => `${isEmojiStep(index) ? '🎨' : '✍️'} ${tag(state, item.key)}${item.skipped ? ' _(passou)_' : ''}: ${item.text}`).join('\n');
    const winners = score >= 50 ? state.people.map(person => person.key) : [];
    return { over: over(winners, `fidelidade de ${score}%`), text: `📞 *A corrente chegou ao fim!*\n📝 Original: _${state.phrase}_\n${chain}\n🎯 *Fidelidade final:* ${score}% ${score >= 50 ? '— a alcateia se entendeu!' : '— o telefone quebrou de vez! 😂'}` };
  },
  push(state, key, text, skipped, env) {
    state.versions.push({ key, text, skipped: Boolean(skipped) }); state.step++;
    if (state.step >= state.order.length) return telefone.finish(state);
    state.until = env.now + STEP;
    return { text: `✅ ${tag(state, key)} passou adiante! Agora é a vez de ${tag(state, telefone.holder(state))}.`, dm: [{ key: telefone.holder(state), text: telefone.prompt(state) }] };
  },
  act(state, who, verb, input, env) {
    if (!env.dm) bad('O telefone é no *privado* do bot! Mande a sua versão lá para ninguém ver.');
    if (who.key !== telefone.holder(state)) bad(`Ainda não é a sua vez: ${tag(state, telefone.holder(state))} está com o telefone.`);
    const text = C.safeText(env.raw ?? [verb, input].filter(Boolean).join(' '), 140);
    if (isEmojiStep(state.step)) {
      if (!EMOJI.test(text) || WORDS.test(text)) bad('Neste elo vale *só emoji*: sem letras nem números. Ex.: !telefone 🐺🌕🍿');
    } else if (EMOJI.test(text) || text.length < 4) bad('Neste elo escreva a frase em *texto simples* (sem emojis, mínimo 4 letras).');
    const pushed = telefone.push(state, who.key, text, false, env);
    return { ...pushed, dmReply: '📞 Recebido! Passei adiante.' };
  },
  tick(state, env) {
    const key = telefone.holder(state), previous = state.step === 0 ? state.phrase : state.versions[state.step - 1].text;
    const pushed = telefone.push(state, key, previous, true, env);
    return { ...pushed, text: `⏱️ ${tag(state, key)} demorou e passou a vez.\n${pushed.text}` };
  },
};

// ── História coletiva ──
const WRITE = 75_000, VOTES = 60_000, ROUNDS = 2;
const historia = {
  id: 'historiacoletiva', title: 'HISTÓRIA COLETIVA', emoji: '📖', about: 'Cada um escreve uma frase e a história nasce — depois todos votam na melhor', usage: '!historiacoletiva • entrar • iniciar • !historiacoletiva SUA FRASE • !historiacoletiva votar N',
  lobby: { min: 2, max: 10, window: 90_000 },
  create({ players, rng, now }) {
    const people = C.people(players);
    return { people, starter: pickFrom(B.STORY_STARTS, rng), order: shuffle(people.map(person => person.key), rng), turns: Math.min(12, people.length * ROUNDS), step: 0, sentences: [], phase: 'escrita', votes: {}, until: now + WRITE };
  },
  deadline: state => state.until,
  holder: state => state.order[state.step % state.order.length],
  story: state => [state.starter, ...state.sentences.map(item => item.text)].join(' '),
  view(state) {
    if (state.phase === 'escrita') return `📖 *HISTÓRIA COLETIVA* — frase ${state.step + 1}/${state.turns}\n> ${historia.story(state)}\n👉 Vez de ${tag(state, historia.holder(state))}: *!historiacoletiva SUA FRASE* (até 140 letras)`;
    return `📖 *A história ficou assim:*\n${state.sentences.map((item, index) => `${NUM[index + 1] || `${index + 1}.`} ${item.text} — ${tag(state, item.key)}`).join('\n')}\n🗳️ Vote na melhor frase: *!historiacoletiva votar N* (${Object.keys(state.votes).length} voto(s))`;
  },
  toVotes(state, now) { state.phase = 'votos'; state.votes = {}; state.until = now + VOTES; return `📖 *Fim da história!*\n> ${historia.story(state)}\n🗳️ Hora de votar na melhor frase: *!historiacoletiva votar N* (não vale votar em si).\n${state.sentences.map((item, index) => `${NUM[index + 1] || `${index + 1}.`} ${tag(state, item.key)}`).join(' ')}`; },
  tally(state) {
    const score = {};
    for (const index of Object.values(state.votes)) { const author = state.sentences[index].key; score[author] = (score[author] || 0) + 1; }
    const top = Math.max(0, ...Object.values(score)), winners = Object.keys(score).filter(key => score[key] === top);
    return { over: over(top ? winners : [], top ? `frase mais votada (${top} voto${top > 1 ? 's' : ''})` : 'ninguém votou'), text: top ? `🏆 A melhor frase foi de ${winners.map(key => tag(state, key)).join(' e ')} com ${top} voto(s)!\n📚 *História completa:*\n> ${historia.story(state)}` : `📚 *História completa:*\n> ${historia.story(state)}\n_Ninguém votou, mas a história ficou ótima!_` };
  },
  add(state, key, text, env) {
    state.sentences.push({ key, text }); state.step++;
    if (state.step >= state.turns) return { text: historia.toVotes(state, env.now) };
    state.until = env.now + WRITE;
    return { text: `✍️ ${tag(state, key)} escreveu. Agora é a vez de ${tag(state, historia.holder(state))}.`, show: true };
  },
  act(state, who, verb, input, env) {
    if (state.phase === 'votos') {
      if (word(verb) !== 'votar') bad('A história acabou: vote com *!historiacoletiva votar N*.');
      const index = Number(String(input).trim()) - 1;
      if (!Number.isInteger(index) || index < 0 || index >= state.sentences.length) bad(`Vote em um número de 1 a ${state.sentences.length}.`);
      if (state.sentences[index].key === who.key) bad('Não vale votar na própria frase!');
      if (Object.hasOwn(state.votes, who.key)) bad('Você já votou.');
      state.votes[who.key] = index;
      return Object.keys(state.votes).length >= state.people.length ? historia.tally(state) : { react: '🗳️', quiet: true };
    }
    if (who.key !== historia.holder(state)) bad(`Ainda não é a sua vez: ${tag(state, historia.holder(state))} está escrevendo.`);
    if (['status'].includes(word(verb))) return { text: '', show: true };
    const text = C.safeText(env.raw ?? [verb, input].filter(Boolean).join(' '), 140);
    if (text.length < 8) bad('Escreva uma frase de pelo menos 8 letras (sem links ou marcações).');
    return historia.add(state, who.key, /[.!?…]$/.test(text) ? text : `${text}.`, env);
  },
  tick(state, env) {
    if (state.phase === 'votos') return historia.tally(state);
    const key = historia.holder(state);
    const skipped = historia.add(state, key, '(…a frase se perdeu no caminho.)', env);
    return { ...skipped, text: `⏱️ ${tag(state, key)} demorou e a vez passou.\n${skipped.text}` };
  },
};

// ── Escape room ──
const ROOM = 10 * MIN, HINT_COST = 30_000, WRONG_LIMIT = 5, STAGES = 4;
const ORD = ['primeiro', 'segundo', 'terceiro'];
function cipherStage(rng) {
  const answer = pickFrom(B.CIPHER_WORDS, rng), shift = 1 + int(rng, 5);
  const code = text => [...text].map(letter => String.fromCharCode(((letter.charCodeAt(0) - 97 + shift) % 26) + 97)).join('');
  return { title: 'Cifra do Cofre', prompt: `Cada letra foi trocada pela ${shift}ª seguinte no alfabeto. Decifre a palavra: *${code(answer).toUpperCase()}*`, answers: [answer], hint: `Volte ${shift} letra(s): "${code(answer)[0].toUpperCase()}" vira "${answer[0].toUpperCase()}".` };
}
function sequenceStage(rng) {
  const kind = int(rng, 4), a = 2 + int(rng, 6), d = 2 + int(rng, 5);
  const makers = [
    () => ({ terms: Array.from({ length: 5 }, (_, i) => a + i * d), next: a + 5 * d, hint: `A diferença entre os números é sempre ${d}.` }),
    () => ({ terms: Array.from({ length: 5 }, (_, i) => a * 2 ** i), next: a * 2 ** 5, hint: 'Cada número é o dobro do anterior.' }),
    () => ({ terms: Array.from({ length: 5 }, (_, i) => (i + 1) ** 2 + a), next: 36 + a, hint: `São quadrados perfeitos (1, 4, 9...) somados a ${a}.` }),
    () => { const t = [a, d]; while (t.length < 6) t.push(t.at(-1) + t.at(-2)); return { terms: t.slice(0, 5), next: t[5], hint: 'Cada número é a soma dos dois anteriores.' }; },
  ];
  const made = makers[kind]();
  return { title: 'Painel Numérico', prompt: `Qual número vem depois? *${made.terms.join(', ')}, ?*`, answers: [String(made.next)], hint: made.hint };
}
function riddleStage(rng) { const item = pickFrom(CHARADAS, rng); return { title: 'Charada da Porta', prompt: item.q, answers: item.answers, hint: `A resposta começa com "${item.answers[0][0].toUpperCase()}" e tem ${item.answers[0].replace(/[^a-z]/gi, '').length} letras.` }; }
function vaultStage(rng) {
  const parity = (value, even) => (even ? value % 2 === 0 : value % 2 === 1);
  for (let attempt = 0; attempt < 80; attempt++) {
    const code = 100 + int(rng, 900), d = [Math.floor(code / 100), Math.floor(code / 10) % 10, code % 10];
    const clues = [
      { text: `A soma dos três dígitos é ${d[0] + d[1] + d[2]}.`, test: n => { const x = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10]; return x[0] + x[1] + x[2] === d[0] + d[1] + d[2]; } },
      ...[0, 1, 2].map(i => ({ text: `O ${ORD[i]} dígito é ${d[i] % 2 === 0 ? 'par' : 'ímpar'}.`, test: n => parity([Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10][i], d[i] % 2 === 0) })),
      ...(d[0] !== d[1] ? [{ text: `O primeiro dígito é ${d[0] > d[1] ? 'maior' : 'menor'} que o segundo.`, test: n => (d[0] > d[1] ? Math.floor(n / 100) > Math.floor(n / 10) % 10 : Math.floor(n / 100) < Math.floor(n / 10) % 10) }] : []),
      ...(d[1] !== d[2] ? [{ text: `O segundo dígito é ${d[1] > d[2] ? 'maior' : 'menor'} que o terceiro.`, test: n => (d[1] > d[2] ? Math.floor(n / 10) % 10 > n % 10 : Math.floor(n / 10) % 10 < n % 10) }] : []),
      ...[3, 4, 5, 7].filter(m => code % m === 0).map(m => ({ text: `O número é múltiplo de ${m}.`, test: n => n % m === 0 })),
    ];
    const chosen = [];
    for (const clue of shuffle(clues, rng)) {
      chosen.push(clue);
      let count = 0;
      for (let n = 100; n < 1000 && count < 2; n++) if (chosen.every(item => item.test(n))) count++;
      if (count === 1) return { title: 'Cofre de Três Dígitos', prompt: `O código tem 3 dígitos. Pistas:\n${chosen.map((item, index) => `${index + 1}) ${item.text}`).join('\n')}`, answers: [String(code)], hint: `O primeiro dígito é ${d[0]}.` };
    }
  }
  return { title: 'Cofre de Três Dígitos', prompt: 'O código tem 3 dígitos e é 123 de trás para frente.', answers: ['321'], hint: 'Comece pelo 3.' };
}

const escape = {
  id: 'escape', title: 'ESCAPE ROOM', emoji: '🗝️', about: 'Todo o grupo resolve 4 enigmas em 10 minutos para escapar da sala', usage: '!escape • !escape RESPOSTA • !escape dica',
  open: true,
  create({ host, rng, now }) {
    const stages = shuffle([cipherStage, sequenceStage, riddleStage, vaultStage], rng).map(make => make(rng));
    return { people: [{ key: host.key, jid: host.jid }], host: host.key, stages, at: 0, hints: 0, wrong: {}, until: now + ROOM };
  },
  deadline: state => state.until,
  view(state) {
    const stage = state.stages[state.at];
    return `🗝️ *ESCAPE ROOM* — porta ${state.at + 1}/${STAGES}: *${stage.title}*\n${stage.prompt}\n_Respondam com !escape RESPOSTA • !escape dica (custa ${HINT_COST / 1000}s) • dicas usadas: ${state.hints}_`;
  },
  act(state, who, verb, input) {
    const stage = state.stages[state.at];
    if (word(verb) === 'dica') {
      state.hints++; state.until -= HINT_COST;
      return { text: `💡 *Dica:* ${stage.hint}\n_(−${HINT_COST / 1000}s no relógio)_` };
    }
    if (word(verb) === 'status' || !verb) return { text: '', show: true };
    const used = state.wrong[`${state.at}:${who.key}`] || 0;
    if (used >= WRONG_LIMIT) bad(`Você já errou ${WRONG_LIMIT} vezes nesta porta. Deixe os colegas tentarem!`);
    const answer = [verb, input].filter(Boolean).join(' ');
    mem(state, who);
    if (!same(answer, stage.answers)) {
      state.wrong[`${state.at}:${who.key}`] = used + 1;
      return { react: '❌', quiet: true };
    }
    state.at++;
    if (state.at >= STAGES) {
      const perfect = state.hints === 0;
      return { over: over(state.people.map(person => person.key), perfect ? 'fuga perfeita, sem dicas' : `escaparam com ${state.hints} dica(s)`, { trophies: perfect ? state.people.map(person => ({ key: person.key, id: 'fuga-perfeita' })) : [] }), text: `🔓 *A última porta se abriu!* ${tag(state, who.key)} deu a resposta final e o grupo ESCAPOU! 🎉${perfect ? '\n🗝️ Fuga perfeita: nenhuma dica usada!' : ''}` };
    }
    return { text: `🔓 ${tag(state, who.key)} abriu a porta ${state.at}/${STAGES}!`, show: true };
  },
  tick: state => ({ over: over([], 'o tempo acabou'), text: `⌛ O tempo acabou e a sala continua trancada!\nAs respostas eram: ${state.stages.map(stage => `*${stage.answers[0]}*`).join(', ')}.` }),
};

module.exports = [detetive, telefone, historia, escape];
