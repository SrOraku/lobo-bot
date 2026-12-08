'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seeded } = require('../src/fun/core/random');
const { ENGINES, BY_ID } = require('../src/fun/collective/games');
const QUIZ = require('../src/games/quiz/catalog');

const rng = name => seeded(name);
const players = (n, prefix = 'p') => Array.from({ length: n }, (_, i) => ({ key: `${prefix}${i}`, jid: `55119000000${String(i).padStart(2, '0')}@s.whatsapp.net` }));
const T0 = 1_000_000;
const env = (random, extra = {}) => ({ rng: random, now: T0, admin: false, dm: false, ...extra });
const rejects = (fn, pattern) => assert.throws(fn, error => error.arena === true && pattern.test(error.message));
const make = (id, n, name = id) => { const engine = BY_ID[id], random = rng(name), list = players(n), host = list[0]; return { engine, random, list, state: engine.create({ players: list, host, args: [], people: list, target: null, last: null, rng: random, now: T0 }) }; };
const who = key => ({ key, jid: `${key}@s.whatsapp.net` });
const act = (engine, state, key, text, random, extra = {}) => { const [verb, ...rest] = text.split(' '); return engine.act(state, who(key), verb, rest.join(' '), env(random, { raw: text, ...extra })); };

test('as oito brincadeiras de rodadas e torneios estão registradas', () => {
  for (const id of ['stop', 'quizgrupo', 'enigma', 'cacatesouro', 'bingo', 'olimpiadas', 'torneio', 'torneiolendario']) assert.ok(BY_ID[id], id);
  assert.equal(ENGINES.length, new Set(ENGINES.map(engine => engine.id)).size);
  assert.equal(BY_ID.torneiolendario.adminOnly, true);
  assert.equal(BY_ID.torneiolendario.feature, 'eventosalcateia');
  assert.ok(QUIZ.QUESTIONS.length >= 40, 'banco do quiz com pelo menos 40 perguntas');
});

test('stop: letra e categorias sorteadas, validação, STOP encurta o prazo e a pontuação separa única, repetida e inválida', () => {
  const { engine, state, random } = make('stop', 1);
  assert.equal(state.cats.length, 4); assert.equal(state.letters.length, 3); assert.equal(new Set(state.letters).size, 3);
  const letter = state.letter, L = letter.toUpperCase();
  rejects(() => act(engine, state, 'ana', ', , ,', random), /respostas/);
  rejects(() => act(engine, state, 'ana', 'a, b, c, d, e', random), /4 respostas/);
  const good = suffix => Array.from({ length: 4 }, (_, i) => `${L}${suffix}${'xyzw'[i]}a`);
  const ana = good('ra'), bia = [...good('ra').slice(0, 2), `${L}ula`, `Z${letter}`];
  assert.deepEqual(act(engine, state, 'bia', bia.join(', '), random), { react: '✍️', quiet: true });
  const stopped = act(engine, state, 'ana', ana.join(', '), random, { now: T0 + 5000 });
  assert.match(stopped.text, /STOP!/); assert.equal(state.until, T0 + 5000 + 15_000);
  assert.deepEqual(act(engine, state, 'duda', ana.join(', '), random, { now: T0 + 6000 }), { react: '✍️', quiet: true }, 'STOP só é gritado uma vez');
  const result = engine.tick(state, env(random, { now: T0 + 30_000 }));
  assert.equal(state.round, 1); assert.notEqual(state.letter, letter);
  assert.equal(state.scores.ana, 5 * 4, 'ana repetiu quatro respostas com bia/duda… cada uma vale 5 por categoria');
  assert.equal(state.scores.bia, 5 * 2 + 10 + 0, 'duas repetidas, uma única e uma inválida (não começa com a letra)');
  assert.match(result.text, /Rodada 1/); assert.equal(result.show, true);
  assert.ok(!result.over);
});

test('stop: três rodadas, acumulado e vitória de quem mais pontuou; ninguém responder encerra sem vencedor', () => {
  const { engine, state, random } = make('stop', 1);
  let now = T0, last;
  for (let round = 0; round < 3; round++) {
    const L = state.letter.toUpperCase();
    if (round === 0) act(engine, state, 'ana', [`${L}ara`, `${L}ala`, `${L}ona`, `${L}ula`].join(', '), random, { now });
    if (round === 1) act(engine, state, 'bia', [`${L}ara`, `${L}ala`].join(', '), random, { now });
    now += 100_000; last = engine.tick(state, env(random, { now }));
  }
  assert.ok(last.over, 'terminou na terceira rodada');
  assert.deepEqual(last.over.winners, ['ana']); assert.match(last.text, /Placar final/);
  const empty = make('stop', 1, 'vazio'); let end;
  for (let round = 0; round < 3; round++) end = empty.engine.tick(empty.state, env(empty.random, { now: T0 + (round + 1) * 100_000 }));
  assert.deepEqual(end.over.winners, []); assert.equal(end.over.reason, 'ninguém respondeu');
});

test('quizgrupo: 8 perguntas sem repetição, rápido vale 3, lento 2, uma tentativa e o tempo avança', () => {
  const { engine, state, random } = make('quizgrupo', 1);
  assert.equal(state.ids.length, 8); assert.equal(new Set(state.ids).size, 8);
  const right = () => 'ABCD'[QUIZ.byId.get(state.ids[state.at]).answer], wrong = () => 'ABCD'[(QUIZ.byId.get(state.ids[state.at]).answer + 1) % 4];
  rejects(() => act(engine, state, 'ana', 'Z', random), /letra da alternativa/);
  assert.deepEqual(act(engine, state, 'bia', wrong(), random), { react: '❌', quiet: true });
  rejects(() => act(engine, state, 'bia', right(), random), /já respondeu/);
  const fast = act(engine, state, 'ana', right().toLowerCase(), random, { now: T0 + 4000 });
  assert.match(fast.text, /leva \*3\* pontos/); assert.equal(state.at, 1); assert.deepEqual(state.tried, {});
  const slow = act(engine, state, 'caio', String('ABCD'.indexOf(right()) + 1), random, { now: T0 + 4000 + 15_000 });
  assert.match(slow.text, /leva \*2\* pontos/);
  const timed = engine.tick(state, env(random, { now: T0 + 90_000 }));
  assert.match(timed.text, /Ninguém acertou/); assert.equal(state.at, 3);
  while (state.at < 7) act(engine, state, 'ana', right(), random, { now: T0 + 100_000 + state.at });
  const last = act(engine, state, 'ana', right(), random, { now: T0 + 200_000 });
  assert.ok(last.over); assert.deepEqual(last.over.winners, ['ana']); assert.match(last.text, /Fim do quiz/);
  assert.deepEqual(BY_ID.quizgrupo.create({ players: [], host: who('x'), args: ['dificil'], rng: rng('d'), now: T0 }).level, 'dificil');
});

test('enigma: dicas progressivas, pontos caem com as dicas, palpites limitados e fim com ranking', () => {
  const { engine, state, random } = make('enigma', 1);
  assert.equal(state.ids.length, 5);
  const answer = () => CHARADAS()[state.ids[state.at]].answers[0];
  function CHARADAS() { return require('../src/games/banks/charadas'); }
  const first = engine.tick(state, env(random, { now: T0 + 20_000 }));
  assert.match(first.text, /letra/); assert.equal(state.hints, 1);
  engine.tick(state, env(random, { now: T0 + 40_000 }));
  assert.match(engine.view(state), /começa com/);
  const win = act(engine, state, 'ana', answer().toUpperCase(), random, { now: T0 + 41_000 });
  assert.match(win.text, /\+1 ponto/, '2 dicas usadas: vale 1 ponto'); assert.equal(state.at, 1); assert.equal(state.hints, 0);
  for (let i = 0; i < 4; i++) assert.deepEqual(act(engine, state, 'bia', 'resposta errada', random), { react: '❌', quiet: true });
  rejects(() => act(engine, state, 'bia', 'outra', random), /4 palpites/);
  assert.match(act(engine, state, 'caio', 'dica', random).text, /letra/);
  rejects(() => act(engine, state, 'caio', 'dica', random, {}) && act(engine, state, 'caio', 'dica', random) && act(engine, state, 'caio', 'dica', random), /dicas já foram reveladas/);
  assert.match(engine.view(state), /Formato/);
  const timeout = engine.tick(state, env(random, { now: T0 + 90_000 }));
  assert.match(timeout.text, /Ninguém decifrou/); assert.equal(state.at, 2);
  while (state.at < 4) act(engine, state, 'ana', answer(), random);
  const end = act(engine, state, 'ana', answer(), random);
  assert.ok(end.over); assert.deepEqual(end.over.winners, ['ana']); assert.match(end.text, /Fim dos enigmas/);
});

test('caça ao tesouro: coordenadas em vários formatos, quente e frio, limite de escavações e vitória', () => {
  const { engine, state, random } = make('cacatesouro', 1);
  const { x, y } = state.treasure, label = (cx, cy) => `${'ABCDE'[cx]}${cy + 1}`;
  rejects(() => act(engine, state, 'ana', 'Z9', random), /B3/);
  const far = [[0, 0], [4, 4], [0, 4], [4, 0]].map(([cx, cy]) => ({ cx, cy, d: Math.abs(cx - x) + Math.abs(cy - y) })).filter(item => item.d > 3)[0];
  const cold = act(engine, state, 'ana', label(far.cx, far.cy).toLowerCase(), random);
  assert.match(cold.text, /frio/); assert.equal(cold.show, true);
  rejects(() => act(engine, state, 'bia', label(far.cx, far.cy), random), /já foi cavada/);
  assert.match(engine.view(state), /🧊/);
  const near = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].find(([cx, cy]) => cx >= 0 && cy >= 0 && cx < 5 && cy < 5);
  assert.match(act(engine, state, 'bia', `${near[1] + 1}${'abcde'[near[0]]}`, random).text, /pelando/, 'formato 3b também vale');
  const rest = []; for (let cy = 0; cy < 5; cy++) for (let cx = 0; cx < 5; cx++) if (!state.dug[`${cx},${cy}`] && !(cx === x && cy === y)) rest.push([cx, cy]);
  for (const [cx, cy] of rest.slice(0, 4)) act(engine, state, 'caio', `${'ABCDE'[cx]} ${cy + 1}`, random);
  rejects(() => act(engine, state, 'caio', `${'ABCDE'[rest[4][0]]}${rest[4][1] + 1}`, random), /4 escavações/);
  const found = act(engine, state, 'duda', label(x, y), random);
  assert.ok(found.over); assert.deepEqual(found.over.winners, ['duda']); assert.deepEqual(found.over.bumps, [{ key: 'duda', metric: 'tesouros_achados' }]); assert.match(found.text, /TESOURO/);
  const lost = make('cacatesouro', 1, 'perdido');
  assert.deepEqual(lost.engine.tick(lost.state, env(lost.random)).over.winners, []);
});

test('bingo: cartela válida, sorteio sem repetir, grito falso com castigo, bingo verdadeiro e conferência automática', () => {
  const { engine, state, random } = make('bingo', 1);
  const card = state.cards.p0; assert.equal(card.length, 25); assert.equal(card[12], 0, 'centro livre');
  assert.equal(new Set(card).size, 25, 'sem números repetidos na cartela');
  card.forEach((value, index) => { if (value === 0) return; const col = index % 5, [low, high] = [[1, 15], [16, 30], [31, 45], [46, 60], [61, 75]][col]; assert.ok(value >= low && value <= high, `coluna ${col}`); });
  assert.match(act(engine, state, 'bia', 'cartela', random).text, /Cartela nova/); assert.equal(Object.keys(state.cards).length, 2);
  assert.match(act(engine, state, 'bia', 'cartela', random).text, /Sua cartela/);
  rejects(() => act(engine, state, 'caio', 'bingo', random), /ainda não tem cartela/);
  rejects(() => act(engine, state, 'bia', 'sortear', random), /Só quem abriu/);
  assert.match(act(engine, state, 'p0', 'sortear 5', random).text, /Sorteados/); assert.equal(state.drawn.length, 5);
  assert.match(act(engine, state, 'bia', 'bingo', random, { now: T0 }).text, /Falso alarme/);
  rejects(() => act(engine, state, 'bia', 'bingo', random, { now: T0 + 1000 }), /cedo demais/);
  const first = engine.tick(state, env(random, { now: T0 + 50_000 }));
  assert.equal(state.drawn.length, 8); assert.equal(new Set(state.drawn).size, 8); assert.ok(!first.over);
  // força uma linha completa da anfitriã
  state.drawn = [...new Set([...state.drawn, ...[0, 1, 2, 3, 4].map(index => card[index])])];
  const win = act(engine, state, 'p0', 'bingo', random, { now: T0 + 60_000 });
  assert.deepEqual(win.over.winners, ['p0']); assert.deepEqual(win.over.trophies, [{ key: 'p0', id: 'bingo-da-alcateia' }]); assert.match(win.text, /BINGO!/);

  const auto = make('bingo', 1, 'auto'), line = auto.state.cards.p0;
  auto.state.drawn = [0, 1, 2, 3, 4].map(index => line[index]);
  auto.engine.draw(auto.state, 1, auto.random, T0);
  assert.equal(auto.state.ready.p0, 1, 'linha completa fica pendente de grito');
  assert.ok(!auto.engine.announce(auto.state, [1]).over, 'ainda dá tempo de gritar');
  auto.engine.draw(auto.state, 1, auto.random, T0); auto.engine.draw(auto.state, 1, auto.random, T0);
  const decided = auto.engine.announce(auto.state, [1]);
  assert.ok(decided.over, 'sem ninguém gritar, o bot confere'); assert.deepEqual(decided.over.winners, ['p0']); assert.match(decided.text, /conferiu/);
  const timeUp = make('bingo', 1, 'fim');
  assert.deepEqual(timeUp.engine.tick(timeUp.state, env(timeUp.random, { now: T0 + 15 * 60_000 })).over.winners, []);
});

test('olimpíadas: quatro provas diferentes, medalhas 🥇🥈🥉, uma por prova, quadro e troféus do pódio', () => {
  const { engine, state, random } = make('olimpiadas', 1);
  assert.deepEqual([...state.events].sort(), ['digitacao', 'embaralhada', 'emoji', 'matematica']);
  const answer = () => state.cur.answers[0];
  assert.deepEqual(act(engine, state, 'ana', 'resposta errada', random), { react: '❌', quiet: true });
  assert.deepEqual(act(engine, state, 'ana', answer(), random), { react: '🥇', quiet: true });
  rejects(() => act(engine, state, 'ana', answer(), random), /já subiu ao pódio/);
  assert.deepEqual(act(engine, state, 'bia', answer(), random), { react: '🥈', quiet: true });
  const closed = act(engine, state, 'caio', answer(), random);
  assert.match(closed.text, /Prova 1/); assert.match(closed.text, /🥇 \{p\d\}\s+🥈 \{p\d\}\s+🥉 \{p\d\}/); assert.equal(state.at, 1);
  assert.match(act(engine, state, 'ana', 'quadro', random).text, /3🥇|1🥇/);
  const timeout = engine.tick(state, env(random, { now: T0 + 60_000 })); assert.match(timeout.text, /Ninguém pontuou/);
  act(engine, state, 'duda', answer(), random); act(engine, state, 'ana', answer(), random);
  engine.tick(state, env(random, { now: T0 + 120_000 }));
  act(engine, state, 'ana', answer(), random);
  const final = engine.tick(state, env(random, { now: T0 + 200_000 }));
  assert.ok(final.over); assert.match(final.text, /Quadro final/);
  assert.equal(final.over.winners[0], 'ana');
  assert.ok(final.over.trophies.length >= 1 && final.over.trophies.length <= 3); assert.ok(final.over.trophies.every(item => item.id === 'olimpico'));
});

test('torneio: chave com folgas, só os duelistas respondem, moeda após duas provas sem resposta e campeão com troféu', () => {
  for (const [n, size] of [[4, 4], [5, 8], [6, 8], [8, 8]]) {
    const { state } = make('torneio', n, 'chave' + n);
    assert.equal(state.size, size); assert.equal(state.rounds, Math.log2(size));
    const byes = state.matches.filter(match => !match.b).length; assert.equal(byes, size - n);
    assert.ok(state.matches.every(match => match.a), 'ninguém fica sem adversário nem vaga');
  }
  const { engine, state, random } = make('torneio', 4);
  const duelists = () => [state.matches[state.m].a, state.matches[state.m].b], other = () => state.people.map(person => person.key).find(key => !duelists().includes(key));
  rejects(() => engine.act(state, who(other()), 'x', '', env(random, { raw: 'x' })), /Agora duelam/);
  const [a] = duelists();
  assert.deepEqual(act(engine, state, a, 'errado', random), { react: '❌', quiet: true });
  const point = act(engine, state, a, state.duel.answers[0], random);
  assert.match(point.text, /venceu/); assert.equal(state.matches[0].winner, a);
  engine.tick(state, env(random, { now: T0 + 100_000 }));
  assert.equal(state.duel.misses, 1);
  const coin = engine.tick(state, env(random, { now: T0 + 200_000 }));
  assert.match(coin.text, /moeda decidiu/);
  for (let guard = 0; guard < 20 && state.matches.some(match => !match.winner); guard++) { const [x] = duelists(); act(engine, state, x, state.duel.answers[0], random); }
  let end; for (let guard = 0; guard < 20 && !end; guard++) { const [x] = duelists(); const out = act(engine, state, x, state.duel.answers[0], random); if (out.over) end = out; }
  assert.ok(end, 'o torneio terminou'); assert.equal(end.over.trophies[0].id, 'campeao-do-torneio'); assert.match(end.text, /grande campeão/);
  assert.equal(end.over.winners.length, 1);
});

test('torneio lendário: semifinais e final são melhor de 3 e o troféu é de campeão lendário', () => {
  const { engine, state, random } = make('torneiolendario', 8);
  assert.equal(state.rounds, 3);
  assert.match(engine.view(state), /ponto único/, 'quartas valem um ponto');
  let end = null, guard = 0, sawBest3 = false;
  while (!end && guard++ < 80) {
    const match = state.matches[state.m]; if (/melhor de 3/.test(engine.view(state))) sawBest3 = true;
    const out = act(engine, state, match.a, state.duel.answers[0], random); if (out.over) end = out;
  }
  assert.ok(end && sawBest3); assert.equal(end.over.trophies[0].id, 'campeao-lendario'); assert.equal(end.over.reason, 'campeão lendário');
});

test('torneio: de 4 a 16 jogadores sempre chega a um campeão, mesmo com a moeda decidindo tudo', () => {
  for (const [id, counts] of [['torneio', [4, 5, 6, 7, 8]], ['torneiolendario', [4, 9, 12, 16]]]) {
    for (const n of counts) {
      const { engine, state, random } = make(id, n, `fuzz-${id}-${n}`);
      let end = null, now = T0, guard = 0;
      while (!end && guard++ < 400) { now += 100_000; const out = engine.tick(state, env(random, { now })); if (out.over) end = out; }
      assert.ok(end, `${id} ${n}: terminou`); assert.equal(end.over.winners.length, 1);
      assert.ok(state.people.some(person => person.key === end.over.winners[0]));
    }
  }
});

test('estado de todos os motores novos continua JSON puro depois de várias jogadas', () => {
  for (const id of ['stop', 'quizgrupo', 'enigma', 'cacatesouro', 'bingo', 'olimpiadas', 'torneio', 'torneiolendario']) {
    const { engine, state, random } = make(id, 5, 'json-' + id);
    engine.tick(state, env(random, { now: T0 + 100_000 }));
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(state))), JSON.stringify(state), id);
    assert.ok(Number.isFinite(engine.deadline(state)), id);
  }
});
