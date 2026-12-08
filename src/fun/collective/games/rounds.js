'use strict';

// Brincadeiras de rodadas: stop, quiz do grupo, enigma, caça ao tesouro, bingo recreativo e olimpíadas.
// Nenhuma envolve apostas: só pontos da brincadeira, estatísticas e troféus.
const C = require('../common');
const QUIZ = require('../../../games/quiz/catalog');
const CHARADAS = require('../../../games/banks/charadas');
const { make, KINDS } = require('./challenges');

const { bad, over, tag, shuffle, int, fold, same, MIN, NUM, ranking } = C;
const word = text => fold(text).replace(/[^a-z0-9]/g, '');
const mem = (state, who) => { let index = C.indexOf(state, who.key); if (index < 0) { state.people.push({ key: who.key, jid: who.jid }); index = state.people.length - 1; } return index; };
const said = (env, verb, input) => C.safeText(env.raw ?? [verb, input].filter(Boolean).join(' '), 120);
const solo = host => [{ key: host.key, jid: host.jid }];
const top = scores => { const best = Math.max(0, ...Object.values(scores)); return best > 0 ? Object.keys(scores).filter(key => scores[key] === best) : []; };
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// ── Stop (adedonha) ──
const STOP_ROUNDS = 3, STOP_TIME = 75_000, STOP_GRACE = 15_000;
const STOP_LETTERS = Object.freeze([...'abcdefgilmnoprstv']);
const STOP_CATEGORIES = Object.freeze(['Nome', 'Animal', 'Cor', 'Fruta', 'País', 'Objeto', 'Profissão', 'Comida', 'Cidade', 'Esporte', 'Instrumento', 'Lugar']);
const letterOnly = text => fold(text).replace(/[^a-z]/g, '');
const stopValid = (answer, letter) => { const flat = letterOnly(answer); return flat.length >= 2 && flat[0] === letter && new Set(flat).size >= 2 && !/\d/.test(answer); };

function stopRound(state, now) {
  state.letter = state.letters[state.round];
  state.sheets = {}; state.stopped = false;
  state.until = now + STOP_TIME;
}
function stopScore(state) {
  const rows = {}, groups = state.cats.map(() => new Map());
  for (const [key, sheet] of Object.entries(state.sheets)) {
    rows[key] = { points: 0, answers: [] };
    sheet.forEach((answer, index) => { if (answer && stopValid(answer, state.letter)) { const folded = letterOnly(answer); groups[index].set(folded, [...(groups[index].get(folded) || []), key]); } });
  }
  for (const [key, sheet] of Object.entries(state.sheets)) {
    state.cats.forEach((cat, index) => {
      const answer = sheet[index] || '', valid = answer && stopValid(answer, state.letter), shared = valid ? groups[index].get(letterOnly(answer)).length : 0;
      const gain = !valid ? 0 : shared > 1 ? 5 : 10;
      rows[key].points += gain; rows[key].answers.push(valid ? `${answer}${gain === 5 ? ' (repetida)' : ''}` : '—');
    });
  }
  return rows;
}
const stop = {
  id: 'stop', title: 'STOP (ADEDONHA)', emoji: '🛑', about: 'Uma letra, quatro categorias: respostas únicas valem 10, repetidas 5', usage: '!stop • !stop RESPOSTA1, RESPOSTA2, RESPOSTA3, RESPOSTA4 • !stop status',
  open: true,
  create({ host, rng, now }) {
    const state = { people: solo(host), host: host.key, round: 0, letters: shuffle(STOP_LETTERS, rng).slice(0, STOP_ROUNDS), cats: shuffle(STOP_CATEGORIES, rng).slice(0, 4), scores: {}, sheets: {}, stopped: false, until: 0 };
    stopRound(state, now);
    return state;
  },
  deadline: state => state.until,
  view(state) {
    return `🛑 *STOP!* — rodada ${state.round + 1}/${STOP_ROUNDS}\n🔤 Letra: *${state.letter.toUpperCase()}*\n${state.cats.map((cat, index) => `${NUM[index + 1]} ${cat}`).join('  ')}\n✍️ Responda na ordem, separando por vírgula: *!stop ${state.cats.map(() => `${state.letter.toUpperCase()}…`).join(', ')}*\n_Resposta única vale 10, repetida 5, inválida 0. Quem completar tudo grita STOP e os outros têm ${STOP_GRACE / 1000}s._`;
  },
  parse(state, raw) {
    const parts = String(raw).split(/[,;\n]+/).map(part => C.safeText(part, 24)).slice(0, 12);
    if (parts.length > state.cats.length) bad(`Mande ${state.cats.length} respostas separadas por vírgula (uma por categoria).`);
    while (parts.length < state.cats.length) parts.push('');
    if (!parts.some(Boolean)) bad(`Mande as respostas separadas por vírgula, começando com a letra ${state.letter.toUpperCase()}.`);
    return parts;
  },
  close(state, env) {
    const rows = stopScore(state), order = Object.entries(rows).sort((a, b) => b[1].points - a[1].points);
    for (const [key, row] of order) state.scores[key] = (state.scores[key] || 0) + row.points;
    const lines = order.slice(0, 8).map(([key, row]) => `${tag(state, key)} +${row.points}: ${row.answers.join(' • ')}`);
    const head = `🛑 *Rodada ${state.round + 1} (letra ${state.letter.toUpperCase()}) encerrada!*\n${lines.join('\n') || '_Ninguém respondeu._'}`;
    state.round++;
    if (state.round >= STOP_ROUNDS) {
      const winners = top(state.scores);
      return { over: over(winners, winners.length ? `melhor de ${STOP_ROUNDS} rodadas` : 'ninguém respondeu'), text: `${head}\n🏁 *Placar final*\n${ranking(state, state.scores).join('\n') || '_Sem pontos._'}` };
    }
    stopRound(state, env.now);
    return { text: `${head}\n📊 *Acumulado:* ${ranking(state, state.scores, 3).join(' • ') || '—'}`, show: true };
  },
  act(state, who, verb, input, env) {
    if (word(verb) === 'status' || !verb) return { text: '', show: true };
    const sheet = stop.parse(state, said(env, verb, input));
    mem(state, who);
    state.sheets[who.key] = sheet;
    const complete = sheet.every(answer => answer && stopValid(answer, state.letter));
    if (complete && !state.stopped) {
      state.stopped = true; state.until = Math.min(state.until, env.now + STOP_GRACE);
      return { text: `🛑 *STOP!* ${tag(state, who.key)} completou tudo! Os outros têm ${STOP_GRACE / 1000}s para mandar as suas respostas.` };
    }
    return { react: '✍️', quiet: true };
  },
  tick: (state, env) => stop.close(state, env),
};

// ── Quiz do grupo ──
const QUIZ_SIZE = 8, QUIZ_TIME = 25_000, QUIZ_FAST = 10_000;
const quizgrupo = {
  id: 'quizgrupo', title: 'QUIZ DO GRUPO', emoji: '🧠', about: `${QUIZ_SIZE} perguntas de múltipla escolha: quem acerta primeiro leva os pontos`, usage: '!quizgrupo [facil|medio|dificil] • !quizgrupo A|B|C|D',
  open: true, openWords: ['facil', 'medio', 'dificil', 'misto'],
  create({ host, args, rng, now }) {
    const level = ['facil', 'medio', 'dificil'].find(name => name === fold(args?.[0])) || null;
    const pool = QUIZ.QUESTIONS.filter(question => !level || question.difficulty === level);
    const ids = shuffle(pool.map(question => question.id), rng).slice(0, QUIZ_SIZE);
    return { people: solo(host), host: host.key, level: level || 'misto', ids, at: 0, scores: {}, tried: {}, until: now + QUIZ_TIME, since: now };
  },
  deadline: state => state.until,
  question: state => QUIZ.byId.get(state.ids[state.at]),
  view(state) {
    const question = quizgrupo.question(state);
    return `🧠 *QUIZ DO GRUPO* (${state.level}) — pergunta ${state.at + 1}/${state.ids.length}\n> ${question.text}\n${question.choices.map((choice, index) => `*${'ABCD'[index]})* ${choice}`).join('\n')}\n_Responda com !quizgrupo A, B, C ou D — uma tentativa por pessoa, ${QUIZ_TIME / 1000}s. Quem acerta rápido (até ${QUIZ_FAST / 1000}s) ganha 3 pontos; depois, 2._`;
  },
  next(state, header, env) {
    state.at++;
    if (state.at >= state.ids.length) {
      const winners = top(state.scores);
      return { over: over(winners, winners.length ? 'mais pontos no quiz' : 'ninguém pontuou'), text: `${header}\n🏁 *Fim do quiz!*\n${ranking(state, state.scores).join('\n') || '_Ninguém pontuou desta vez._'}` };
    }
    state.tried = {}; state.since = env.now; state.until = env.now + QUIZ_TIME;
    return { text: header, show: true };
  },
  act(state, who, verb, input, env) {
    const choice = word(verb);
    if (choice === 'status' || !choice) return { text: '', show: true };
    const index = /^[a-d]$/.test(choice) ? 'abcd'.indexOf(choice) : /^[1-4]$/.test(choice) ? Number(choice) - 1 : -1;
    if (index < 0) bad('Responda com a letra da alternativa: !quizgrupo A, B, C ou D.');
    if (state.tried[who.key]) bad('Você já respondeu esta pergunta. Aguarde a próxima!');
    const question = quizgrupo.question(state);
    mem(state, who);
    state.tried[who.key] = true;
    if (index !== question.answer) return { react: '❌', quiet: true };
    const points = env.now - state.since <= QUIZ_FAST ? 3 : 2;
    state.scores[who.key] = (state.scores[who.key] || 0) + points;
    return quizgrupo.next(state, `✅ ${tag(state, who.key)} acertou (*${'ABCD'[question.answer]}*) e leva *${points}* pontos!\n_${question.explanation}_`, env);
  },
  tick(state, env) {
    const question = quizgrupo.question(state);
    return quizgrupo.next(state, `⌛ Ninguém acertou. A resposta era *${'ABCD'[question.answer]}) ${question.choices[question.answer]}*.\n_${question.explanation}_`, env);
  },
};

// ── Enigma ──
const ENIGMAS = 5, HINT_GAP = 20_000, ENIGMA_WRONG = 4;
const letterCount = text => text.replace(/[^\p{L}\p{N}]/gu, '').length;
const shape = text => [...text].map((char, index) => (/[\p{L}\p{N}]/u.test(char) ? (index === 0 || index === text.length - 1 ? char : '_') : ' ')).join(' ').replace(/ {2,}/g, '   ');
const enigma = {
  id: 'enigma', title: 'ENIGMA', emoji: '🧩', about: 'Charadas com dicas progressivas: quanto menos dicas, mais pontos', usage: '!enigma • !enigma RESPOSTA • !enigma dica',
  open: true,
  create({ host, rng, now }) {
    return { people: solo(host), host: host.key, ids: shuffle(CHARADAS.map((item, index) => index), rng).slice(0, ENIGMAS), at: 0, hints: 0, scores: {}, wrong: {}, until: now + HINT_GAP };
  },
  deadline: state => state.until,
  item: state => CHARADAS[state.ids[state.at]],
  hintAt(state, level) {
    const answer = enigma.item(state).answers[0];
    return [`🔤 A resposta tem *${letterCount(answer)}* letra(s).`, `💡 Ela começa com *"${answer[0].toUpperCase()}"*.`, `🔎 Formato: \`${shape(answer).toUpperCase()}\``][level];
  },
  view(state) {
    const hints = Array.from({ length: state.hints }, (item, level) => enigma.hintAt(state, level));
    return `🧩 *ENIGMA* — ${state.at + 1}/${state.ids.length}\n> ${enigma.item(state).q}${hints.length ? `\n${hints.join('\n')}` : ''}\n_Valendo ${Math.max(1, 3 - state.hints)} ponto(s). Responda com !enigma RESPOSTA • uma dica nova a cada ${HINT_GAP / 1000}s (ou !enigma dica)._`;
  },
  hint(state, env) { state.hints++; state.until = env.now + HINT_GAP; return { text: enigma.hintAt(state, state.hints - 1), show: true }; },
  next(state, header, env) {
    state.at++;
    if (state.at >= state.ids.length) {
      const winners = top(state.scores);
      return { over: over(winners, winners.length ? 'mais enigmas resolvidos' : 'ninguém decifrou'), text: `${header}\n🏁 *Fim dos enigmas!*\n${ranking(state, state.scores).join('\n') || '_Nenhum enigma foi decifrado._'}` };
    }
    state.hints = 0; state.wrong = {}; state.until = env.now + HINT_GAP;
    return { text: header, show: true };
  },
  act(state, who, verb, input, env) {
    const choice = word(verb);
    if (choice === 'status' || !choice) return { text: '', show: true };
    if (choice === 'dica') { if (state.hints >= 3) bad('Todas as dicas já foram reveladas.'); return enigma.hint(state, env); }
    const used = state.wrong[who.key] || 0;
    if (used >= ENIGMA_WRONG) bad(`Você já gastou seus ${ENIGMA_WRONG} palpites neste enigma. Deixe os outros tentarem!`);
    const item = enigma.item(state);
    mem(state, who);
    if (!same(said(env, verb, input), item.answers)) { state.wrong[who.key] = used + 1; return { react: '❌', quiet: true }; }
    const points = Math.max(1, 3 - state.hints);
    state.scores[who.key] = (state.scores[who.key] || 0) + points;
    return enigma.next(state, `🎉 ${tag(state, who.key)} decifrou: *${item.answers[0]}*! +${points} ponto(s).`, env);
  },
  tick(state, env) {
    if (state.hints < 3) return enigma.hint(state, env);
    return enigma.next(state, `⌛ Ninguém decifrou. A resposta era *${enigma.item(state).answers[0]}*.`, env);
  },
};

// ── Caça ao tesouro ──
const GRID = 5, DIG_LIMIT = 4, TREASURE_TIME = 5 * MIN;
const COLS = 'abcde', CIRCLED = Object.freeze(['Ⓐ', 'Ⓑ', 'Ⓒ', 'Ⓓ', 'Ⓔ']);
const heat = distance => (distance <= 1 ? ['🔥', 'pelando'] : distance === 2 ? ['♨️', 'quente'] : distance === 3 ? ['🌤️', 'morno'] : ['🧊', 'frio']);
const spot = text => {
  const flat = word(text), match = /^([a-e])([1-5])$/.exec(flat) || /^([1-5])([a-e])$/.exec(flat);
  if (!match) return null;
  const [col, row] = /[a-e]/.test(match[1]) ? [match[1], match[2]] : [match[2], match[1]];
  return { x: COLS.indexOf(col), y: Number(row) - 1 };
};
const cacatesouro = {
  id: 'cacatesouro', title: 'CAÇA AO TESOURO', emoji: '💎', about: 'Cavem o mapa 5×5 seguindo as pistas de quente e frio', usage: '!cacatesouro • !cacatesouro B3 • !cacatesouro status',
  open: true,
  create({ host, rng, now }) { return { people: solo(host), host: host.key, treasure: { x: int(rng, GRID), y: int(rng, GRID) }, dug: {}, digs: {}, until: now + TREASURE_TIME }; },
  deadline: state => state.until,
  board(state, reveal = false) {
    const rows = [];
    for (let y = 0; y < GRID; y++) {
      const cells = [];
      for (let x = 0; x < GRID; x++) cells.push(reveal && x === state.treasure.x && y === state.treasure.y ? '💎' : state.dug[`${x},${y}`] || '⬜');
      rows.push(`${NUM[y + 1]} ${cells.join('')}`);
    }
    return `⬛ ${CIRCLED.join('')}\n${rows.join('\n')}`;
  },
  view(state) {
    return `💎 *CAÇA AO TESOURO* — ${Object.keys(state.dug).length}/${GRID * GRID} cavados\n${cacatesouro.board(state)}\n🔥 pelando (1) • ♨️ quente (2) • 🌤️ morno (3) • 🧊 frio\n_Cave com !cacatesouro B3 (letra da coluna + número da linha) • até ${DIG_LIMIT} escavações por pessoa._`;
  },
  act(state, who, verb, input) {
    const choice = word(verb);
    if (choice === 'status' || !choice) return { text: '', show: true };
    const cell = spot(`${verb}${input || ''}`);
    if (!cell) bad('Escolha uma casa como B3 (coluna A–E e linha 1–5).');
    const key = `${cell.x},${cell.y}`, label = `${COLS[cell.x].toUpperCase()}${cell.y + 1}`;
    if (state.dug[key]) bad(`A casa ${label} já foi cavada. Escolha outra!`);
    const used = state.digs[who.key] || 0;
    if (used >= DIG_LIMIT) bad(`Você já usou suas ${DIG_LIMIT} escavações. Passe a pá para os outros!`);
    mem(state, who);
    state.digs[who.key] = used + 1;
    const distance = Math.abs(cell.x - state.treasure.x) + Math.abs(cell.y - state.treasure.y);
    if (distance === 0) {
      state.dug[key] = '💎';
      return { over: over([who.key], `achou o tesouro em ${label}`, { bumps: [{ key: who.key, metric: 'tesouros_achados' }] }), text: `💎 *TESOURO!* ${tag(state, who.key)} cavou *${label}* e achou o baú da alcateia! 🎉\n${cacatesouro.board(state)}` };
    }
    const [emoji, mood] = heat(distance);
    state.dug[key] = emoji;
    return { text: `${emoji} ${tag(state, who.key)} cavou *${label}*: está *${mood}*!`, show: true };
  },
  tick(state) {
    const { x, y } = state.treasure;
    return { over: over([], 'ninguém achou o tesouro'), text: `⌛ O sol se pôs! O tesouro estava em *${COLS[x].toUpperCase()}${y + 1}*.\n${cacatesouro.board(state, true)}` };
  },
};

// ── Bingo recreativo ──
const BINGO_STEP = 45_000, BINGO_PER_TICK = 3, BINGO_SPAN = 14 * MIN, BINGO_AUTO = 2, BINGO_PENALTY = 30_000;
const BINGO_RANGES = Object.freeze([[1, 15], [16, 30], [31, 45], [46, 60], [61, 75]]);
const BINGO_LETTERS = 'BINGO';
const LINES = Object.freeze([
  ...Array.from({ length: 5 }, (item, row) => Array.from({ length: 5 }, (cell, col) => row * 5 + col)),
  ...Array.from({ length: 5 }, (item, col) => Array.from({ length: 5 }, (cell, row) => row * 5 + col)),
  [0, 6, 12, 18, 24], [4, 8, 12, 16, 20],
]);
const bingoCard = rng => {
  const columns = BINGO_RANGES.map(([low, high], column) => shuffle(Array.from({ length: high - low + 1 }, (item, index) => low + index), rng).slice(0, column === 2 ? 4 : 5));
  const card = [];
  for (let row = 0; row < 5; row++) for (let column = 0; column < 5; column++) card.push(column === 2 ? (row === 2 ? 0 : columns[2][row < 2 ? row : row - 1]) : columns[column][row]);
  return card;
};
const hasLine = (card, drawn) => LINES.some(line => line.every(index => card[index] === 0 || drawn.includes(card[index])));
const callOf = number => `${BINGO_LETTERS[BINGO_RANGES.findIndex(([low, high]) => number >= low && number <= high)]}-${String(number).padStart(2, '0')}`;
const bingo = {
  id: 'bingo', title: 'BINGO DA ALCATEIA', emoji: '🎱', about: 'Bingo recreativo (sem apostas): cartela 5×5, sorteio automático e grito de bingo', usage: '!bingo • !bingo cartela • !bingo sortear [n] • !bingo bingo',
  open: true,
  create({ host, rng, now }) {
    return { people: solo(host), host: host.key, cards: { [host.key]: bingoCard(rng) }, drawn: [], draws: 0, ready: {}, penalty: {}, until: now + BINGO_STEP, endAt: now + BINGO_SPAN };
  },
  deadline: state => Math.min(state.until, state.endAt),
  renderCard(state, key) {
    const card = state.cards[key], cell = value => (value === 0 ? '[★★]' : state.drawn.includes(value) ? `[${String(value).padStart(2, '0')}]` : ` ${String(value).padStart(2, '0')} `);
    const rows = Array.from({ length: 5 }, (item, row) => Array.from({ length: 5 }, (cellItem, col) => cell(card[row * 5 + col])).join(''));
    return `\`\`\`\n${[...BINGO_LETTERS].map(letter => ` ${letter}  `).join('')}\n${rows.join('\n')}\n\`\`\``;
  },
  grid(state) {
    const rows = BINGO_RANGES.map(([low, high], index) => `*${BINGO_LETTERS[index]}* ${state.drawn.filter(number => number >= low && number <= high).sort((a, b) => a - b).map(number => String(number).padStart(2, '0')).join(' ') || '—'}`);
    return rows.join('\n');
  },
  view(state) {
    const last = state.drawn.at(-1);
    return `🎱 *BINGO DA ALCATEIA* — ${state.drawn.length}/75 sorteados${last ? ` • último: *${callOf(last)}*` : ''}\n${bingo.grid(state)}\n👥 ${plural(Object.keys(state.cards).length, 'cartela', 'cartelas')} • sorteio automático a cada ${BINGO_STEP / 1000}s\n_Pegue a sua cartela com !bingo cartela. Completou uma linha, coluna ou diagonal? Grite !bingo bingo._`;
  },
  draw(state, count, rng, now) {
    const pool = Array.from({ length: 75 }, (item, index) => index + 1).filter(number => !state.drawn.includes(number)), picked = [];
    for (let i = 0; i < count && pool.length; i++) picked.push(pool.splice(int(rng, pool.length), 1)[0]);
    state.drawn.push(...picked); state.draws++;
    for (const [key, card] of Object.entries(state.cards)) if (state.ready[key] === undefined && hasLine(card, state.drawn)) state.ready[key] = state.draws;
    state.until = now + BINGO_STEP;
    return picked;
  },
  win(state, key, how) {
    return { over: over([key], how, { trophies: [{ key, id: 'bingo-da-alcateia' }], bumps: [{ key, metric: 'bingos' }] }), text: `🎱 *BINGO!* ${tag(state, key)} completou a cartela e é a campeã da alcateia! 🎉\n${bingo.renderCard(state, key)}` };
  },
  announce(state, picked) {
    const waiting = Object.keys(state.ready).length;
    const auto = Object.entries(state.ready).filter(([, draw]) => state.draws - draw >= BINGO_AUTO).sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))[0];
    if (auto) { const done = bingo.win(state, auto[0], 'bingo conferido automaticamente'); done.text = `🎱 Sorteados: *${picked.map(callOf).join(', ')}*\n⏱️ Ninguém gritou a tempo, então o bot conferiu!\n${done.text}`; return done; }
    return { text: `🎱 Sorteados: *${picked.map(callOf).join(', ')}* (${state.drawn.length}/75)${waiting ? '\n⚡ Tem cartela a um grito do bingo: !bingo bingo!' : ''}` };
  },
  act(state, who, verb, input, env) {
    const choice = word(verb);
    if (choice === 'status' || !choice) return { text: '', show: true };
    if (['cartela', 'cartao', 'entrar', 'minha'].includes(choice)) {
      mem(state, who);
      const fresh = !state.cards[who.key];
      if (fresh) { state.cards[who.key] = bingoCard(env.rng); if (hasLine(state.cards[who.key], state.drawn) && state.ready[who.key] === undefined) state.ready[who.key] = state.draws; }
      return { text: `🎟️ ${fresh ? 'Cartela nova' : 'Sua cartela'}, ${tag(state, who.key)} (${state.drawn.length} sorteados):\n${bingo.renderCard(state, who.key)}` };
    }
    if (choice === 'sortear') {
      if (who.key !== state.host && !env.admin) bad('Só quem abriu o bingo (ou um admin) sorteia na hora. O bot também sorteia sozinho!');
      if (state.drawn.length >= 75) bad('Todos os números já foram sorteados.');
      const count = Math.min(5, Math.max(1, Number(String(input).trim()) || 1)), picked = bingo.draw(state, count, env.rng, env.now);
      return bingo.announce(state, picked);
    }
    if (['bingo', 'linha', 'gritar', 'grito', 'fechei', 'completei'].includes(choice)) {
      if (!state.cards[who.key]) bad('Você ainda não tem cartela. Pegue com !bingo cartela.');
      if ((state.penalty[who.key] || 0) > env.now) bad('Você gritou bingo cedo demais. Espere alguns segundos e confira a cartela!');
      if (hasLine(state.cards[who.key], state.drawn)) return bingo.win(state, who.key, 'gritou bingo');
      // Não pode ser recusa (bad): a recusa desfaz a transação e o castigo se perderia.
      state.penalty[who.key] = env.now + BINGO_PENALTY;
      return { text: `🙈 Falso alarme, ${tag(state, who.key)}! Nada fechou ainda: confira com !bingo cartela. Castigo de ${BINGO_PENALTY / 1000}s sem gritar.` };
    }
    bad('Use !bingo cartela, !bingo sortear ou !bingo bingo.');
  },
  tick(state, env) {
    if (env.now >= state.endAt || state.drawn.length >= 75) return { over: over([], 'ninguém gritou bingo'), text: '⌛ O bingo terminou sem vencedor! Os números sorteados ficam para a próxima.' };
    return bingo.announce(state, bingo.draw(state, BINGO_PER_TICK, env.rng, env.now));
  },
};

// ── Olimpíadas ──
const MEDAL = Object.freeze(['🥇', '🥈', '🥉']), OLYMPIC_WRONG = 5;
const olympicPoints = row => row.g * 3 + row.s * 2 + row.b;
function olympicEvent(state, env) {
  state.cur = { ...make(state.events[state.at], env.rng), medals: [], wrong: {} };
  state.until = env.now + state.cur.secs * 1000;
}
const olimpiadas = {
  id: 'olimpiadas', title: 'OLIMPÍADAS DA ALCATEIA', emoji: '🏅', about: 'Quatro provas relâmpago (matemática, palavras, emojis e digitação) com quadro de medalhas', usage: '!olimpiadas • !olimpiadas RESPOSTA • !olimpiadas quadro',
  open: true,
  create({ host, rng, now }) {
    const state = { people: solo(host), host: host.key, events: shuffle(KINDS, rng), at: 0, table: {}, cur: null, until: 0 };
    olympicEvent(state, { rng, now });
    return state;
  },
  deadline: state => state.until,
  table(state) {
    const order = Object.entries(state.table).sort((a, b) => olympicPoints(b[1]) - olympicPoints(a[1]) || b[1].g - a[1].g || (a[0] < b[0] ? -1 : 1));
    return order.map(([key, row], index) => `${MEDAL[index] || `*${index + 1}.*`} ${tag(state, key)} — ${row.g}🥇 ${row.s}🥈 ${row.b}🥉 (${olympicPoints(row)} pts)`);
  },
  view(state) {
    return `🏅 *OLIMPÍADAS* — prova ${state.at + 1}/${state.events.length}: *${state.cur.name}*\n${state.cur.prompt}\n_Os três primeiros a acertar levam 🥇🥈🥉 (3/2/1 pontos). Respondam com !olimpiadas RESPOSTA — ${state.cur.secs}s._`;
  },
  close(state, env) {
    const medals = state.cur.medals, answer = state.cur.answers[0];
    const podium = medals.length ? medals.map((key, index) => `${MEDAL[index]} ${tag(state, key)}`).join('  ') : '_Ninguém pontuou._';
    const head = `🏁 *Prova ${state.at + 1} — ${state.cur.name}* (resposta: *${answer}*)\n${podium}`;
    state.at++;
    if (state.at >= state.events.length) {
      const order = Object.entries(state.table).sort((a, b) => olympicPoints(b[1]) - olympicPoints(a[1]) || b[1].g - a[1].g || (a[0] < b[0] ? -1 : 1));
      const best = order.length ? olympicPoints(order[0][1]) : 0, winners = best > 0 ? order.filter(([, row]) => olympicPoints(row) === best).map(([key]) => key) : [];
      const podiumKeys = order.filter(([, row]) => olympicPoints(row) > 0).slice(0, 3).map(([key]) => key);
      return { over: over(winners, winners.length ? 'campeã do quadro de medalhas' : 'ninguém pontuou', { trophies: podiumKeys.map(key => ({ key, id: 'olimpico' })) }), text: `${head}\n🏁 *Quadro final de medalhas*\n${olimpiadas.table(state).join('\n') || '_Sem medalhas._'}` };
    }
    olympicEvent(state, env);
    return { text: head, show: true };
  },
  act(state, who, verb, input, env) {
    const choice = word(verb);
    if (choice === 'quadro' || choice === 'medalhas') return { text: olimpiadas.table(state).join('\n') || '_Ainda sem medalhas._' };
    if (choice === 'status' || !choice) return { text: '', show: true };
    const cur = state.cur;
    if (cur.medals.includes(who.key)) bad('Você já subiu ao pódio nesta prova. Aguarde a próxima!');
    const used = cur.wrong[who.key] || 0;
    if (used >= OLYMPIC_WRONG) bad(`Você já errou ${OLYMPIC_WRONG} vezes nesta prova. Deixe os outros tentarem!`);
    mem(state, who);
    if (!same(said(env, verb, input), cur.answers)) { cur.wrong[who.key] = used + 1; return { react: '❌', quiet: true }; }
    const place = cur.medals.length;
    cur.medals.push(who.key);
    const row = (state.table[who.key] ||= { g: 0, s: 0, b: 0 });
    row[['g', 's', 'b'][place]]++;
    if (cur.medals.length >= 3) return olimpiadas.close(state, env);
    return { react: MEDAL[place], quiet: true };
  },
  tick: (state, env) => olimpiadas.close(state, env),
};

module.exports = [stop, quizgrupo, enigma, cacatesouro, bingo, olimpiadas];
