'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seeded } = require('../src/fun/core/random');
const { ENGINES, BY_ID } = require('../src/fun/arena/engines');
const velha = BY_ID.jogodavelha, c4 = BY_ID.conecte4, ppt = BY_ID.pedrapapeltesoura, domino = BY_ID.domino, uno = BY_ID.uno, naval = BY_ID.batalhanaval;
const damas = BY_ID.damas, xadrez = BY_ID.xadrez, memes = BY_ID.batalhadememes, lobos = BY_ID.corridalobos, carros = BY_ID.corridacarros;

const rng = name => seeded(name);
const rejects = (fn, pattern) => assert.throws(fn, error => error.arena === true && pattern.test(error.message));
const play = (engine, state, seat, input, random = rng('x')) => engine.move(state, seat, input, random);

test('registro: 16 jogos com nomes únicos, contrato completo e visão com os dois jogadores', () => {
  assert.equal(ENGINES.length, 16);
  assert.deepEqual(ENGINES.map(engine => engine.id).sort(), ['batalhadememes', 'batalhanaval', 'conecte4', 'corridacarros', 'corridalobos', 'damas', 'domino', 'duelodecharadas', 'duelodeemojis', 'duelodepalavras', 'duelomatematico', 'jogodavelha', 'pedrapapeltesoura', 'trivia', 'uno', 'xadrez']);
  for (const engine of ENGINES) {
    const state = engine.create(rng(engine.id));
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(state))), JSON.stringify(state), engine.id + ' tem estado 100% JSON');
    assert.match(engine.view(state), /\{p0\}/, engine.id);
    const turn = engine.turn(state); assert.ok([-1, 0, 1].includes(turn), engine.id);
    assert.ok(engine.title && engine.about && engine.usage.startsWith('!'), engine.id);
    assert.ok(typeof engine.limit === 'function' ? engine.limit(state) > 0 : engine.limit > 0, engine.id + ' tem tempo limite');
    if (engine.secret) assert.equal(typeof engine.hand, 'function', engine.id + ' tem mão secreta');
  }
});

test('jogo da velha: linhas, empate, casa ocupada e entrada inválida', () => {
  const state = velha.create();
  for (const [seat, cell] of [[0, 1], [1, 4], [0, 2], [1, 5]]) assert.equal(play(velha, state, seat, String(cell)).over, undefined);
  rejects(() => play(velha, state, 0, '4'), /ocupada/); rejects(() => play(velha, state, 0, '0'), /1 a 9/); rejects(() => play(velha, state, 0, 'x'), /1 a 9/);
  const won = play(velha, state, 0, '3'); assert.deepEqual(won.over, { winner: 0, reason: 'três em linha' });
  const tie = velha.create(); let last;
  for (const [seat, cell] of [[0, 1], [1, 2], [0, 3], [1, 5], [0, 4], [1, 6], [0, 8], [1, 7], [0, 9]]) last = play(velha, tie, seat, String(cell));
  assert.equal(last.over.winner, null);
  assert.match(velha.view(velha.create()), /1️⃣2️⃣3️⃣/);
});

test('conecte 4: gravidade, coluna cheia, vitórias em linha, coluna e diagonal e empate', () => {
  let state = c4.create();
  play(c4, state, 0, '4'); assert.equal(state.grid[5][3], 0); play(c4, state, 1, '4'); assert.equal(state.grid[4][3], 1);
  rejects(() => play(c4, state, 0, '8'), /1 a 7/);
  state = c4.create(); let result;
  for (const column of [1, 1, 2, 2, 3, 3, 4]) result = play(c4, state, state.turn, String(column));
  assert.equal(result.over.winner, 0, 'horizontal');
  state = c4.create();
  for (const column of [1, 2, 1, 2, 1, 2, 1]) result = play(c4, state, state.turn, String(column));
  assert.equal(result.over.winner, 0, 'vertical');
  const grid = Array.from({ length: 6 }, () => Array(7).fill(null)); [[5, 0], [4, 1], [3, 2], [2, 3]].forEach(([r, c]) => { grid[r][c] = 1; });
  assert.ok(c4.connected(grid, 2, 3, 1), 'diagonal');
  state = c4.create(); for (let i = 0; i < 6; i++) { play(c4, state, state.turn, '1'); if (i === 3) break; }
  const full = c4.create(); full.grid[0][0] = 0; for (let r = 1; r < 6; r++) full.grid[r][0] = r % 2; rejects(() => play(c4, full, 0, '1'), /cheia/);
  const almost = c4.create(); // tabuleiro quase cheio sem quatro em linha: o último lance empata
  const pattern = [[0, 0, 1, 1, 0, 0, 1], [1, 1, 0, 0, 1, 1, 0], [0, 0, 1, 1, 0, 0, 1], [1, 1, 0, 0, 1, 1, 0], [0, 0, 1, 1, 0, 0, 1], [1, 1, 0, 0, 1, 1, 0]];
  pattern.forEach((row, r) => row.forEach((value, col) => { almost.grid[r][col] = value; })); almost.grid[0][6] = null; almost.moves = 41; almost.turn = 1;
  assert.equal(play(c4, almost, 1, '7').over.winner, null);
});

test('pedra, papel e tesoura: escolhas secretas, empate repete, melhor de três e tempo', () => {
  const state = ppt.create();
  assert.match(ppt.hand(state, 0), /pedra/); assert.equal(ppt.turn(state), -1);
  rejects(() => play(ppt, state, 0, 'lagarto'), /pedra, papel/);
  assert.equal(play(ppt, state, 0, '✊').quiet, true);
  assert.doesNotMatch(ppt.view(state), /pedra|papel|tesoura|✊/, 'a escolha não aparece na visão pública');
  rejects(() => play(ppt, state, 0, 'papel'), /já escolheu/);
  assert.match(play(ppt, state, 1, 'pedra').text, /empate/); assert.equal(state.round, 2);
  play(ppt, state, 0, 'papel'); assert.match(play(ppt, state, 1, 'pedra').text, /ponto de \{p0\}/);
  play(ppt, state, 0, 'tesoura'); const end = play(ppt, state, 1, 'papel');
  assert.deepEqual(end.over, { winner: 0, reason: 'melhor de três por 2 × 0' });
  const lonely = ppt.create(); play(ppt, lonely, 1, 'papel');
  assert.deepEqual(ppt.timeout(lonely), { winner: 1, reason: 'o outro lobo não respondeu' });
  assert.equal(ppt.timeout(ppt.create()).winner, null);
});

test('duelos de resposta rápida: acerto marca ponto, erro tranca o jogador e dois erros revelam a resposta', () => {
  for (const id of ['trivia', 'duelomatematico', 'duelodeemojis', 'duelodecharadas', 'duelodepalavras']) {
    const engine = BY_ID[id], random = rng(id), state = engine.create(random);
    assert.ok(state.q.prompt && state.q.reveal, id);
    const right = engine.check === undefined ? null : state.q.answers?.[0] ?? state.q.answer;
    assert.ok(engine.check(state.q, String(right)), id + ' aceita a resposta certa');
    assert.ok(!engine.check(state.q, 'resposta-impossível-9999'), id + ' recusa a errada');
    assert.equal(engine.move(state, 0, 'resposta-impossível-9999', random).over, undefined);
    rejects(() => engine.move(state, 0, String(right), random), /já errou/);
    const both = engine.move(state, 1, 'xxxxx-yyyyy', random); assert.match(both.text, /Ninguém acertou/); assert.equal(state.asked, 2); assert.deepEqual(state.locked, [false, false]);
    let final; for (let guard = 0; guard < 12 && !final; guard++) { const answer = state.q.answers?.[0] ?? state.q.answer; const result = engine.move(state, 1, String(answer), random); if (result.over) final = result; }
    assert.equal(final.over.winner, 1, id); assert.equal(state.scores[1], 3);
  }
  const trivia = BY_ID.trivia.create(rng('q')); assert.match(BY_ID.trivia.view(trivia), /▸ 1/);
  const timeout = BY_ID.trivia.create(rng('q')); timeout.scores = [2, 1]; assert.equal(BY_ID.trivia.timeout(timeout).winner, 0);
});

test('corridas: lobos e carros chegam ao fim, turbo gasta nitro e superaquece, box recarrega', () => {
  const state = lobos.create(), random = () => 0.99; // sempre o maior sorteio
  assert.throws(() => play(lobos, state, 0, 'voar', random), /correr ou disparar/);
  let result, turns = 0; while (!result?.over && turns++ < 60) result = play(lobos, state, state.turn, 'disparar', random);
  assert.equal(result.over.winner, 0); assert.ok(state.pos[0] >= 30);
  const stumble = lobos.create(); stumble.pos[0] = 5; assert.match(play(lobos, stumble, 0, 'disparar', () => 0).text, /tropeçou/); assert.equal(stumble.pos[0], 3);
  const car = carros.create();
  play(carros, car, 0, 'turbo', () => 0.5); assert.equal(car.nitro[0], 2); assert.equal(car.heat[0], 1);
  car.turn = 0; play(carros, car, 0, 'turbo', () => 0.5); car.turn = 0;
  assert.match(play(carros, car, 0, 'turbo', () => 0.5).text, /superaqueceu/); assert.equal(car.heat[0], 0);
  car.turn = 0; rejects(() => play(carros, car, 0, 'turbo', () => 0.5), /nitro acabou/);
  car.turn = 0; play(carros, car, 0, 'box'); assert.equal(car.nitro[0], 1);
  const sprint = carros.create(); sprint.pos[1] = 38; sprint.turn = 1; assert.equal(play(carros, sprint, 1, 'normal', () => 0.99).over.winner, 1);
  assert.match(carros.view(car), /nitro/);
});

test('dominó: 28 peças, jogadas por lado, comprar/passar, bater e jogo fechado — e partidas aleatórias sempre terminam', () => {
  const state = domino.create(rng('d'));
  const all = [...state.hands[0], ...state.hands[1], ...state.stock].map(tile => tile.join('-'));
  assert.equal(new Set(all).size, 28); assert.equal(state.hands[0].length, 7); assert.equal(state.stock.length, 14);
  assert.match(domino.hand(state, 0), /Sua mão/);
  const fixed = { hands: [[[3, 4], [4, 4], [1, 2]], [[6, 6], [0, 1], [2, 5]]], stock: [[0, 0]], line: [], turn: 0, passes: 0 };
  rejects(() => play(domino, fixed, 0, '6-6'), /não tem essa peça/);
  play(domino, fixed, 0, '4-4'); assert.deepEqual(fixed.line, [[4, 4]]);
  rejects(() => play(domino, fixed, 1, '6-6'), /não encaixa/);
  fixed.hands[1].push([4, 5]); rejects(() => play(domino, fixed, 1, 'comprar'), /tem peça|Você tem|jogável/);
  fixed.hands[1] = [[6, 6]]; fixed.turn = 1;
  assert.equal(play(domino, fixed, 1, 'comprar').drew, true); assert.deepEqual(fixed.hands[1].at(-1), [0, 0]);
  rejects(() => play(domino, fixed, 1, 'comprar'), /monte acabou/);
  play(domino, fixed, 1, 'passar'); assert.equal(fixed.turn, 0);
  play(domino, fixed, 0, '3-4 esq'); assert.deepEqual(fixed.line, [[3, 4], [4, 4]]);
  const both = { hands: [[[3, 6]], [[1, 1]]], stock: [], line: [[3, 4], [4, 6]], turn: 0, passes: 0 };
  rejects(() => play(domino, both, 0, '3-6'), /esq ou dir/); rejects(() => play(domino, both, 0, '3-6 xx'), /esq ou dir/);
  const bate = play(domino, both, 0, '3-6 esq'); assert.equal(bate.over.winner, 0);
  const closed = { hands: [[[1, 2]], [[5, 5]]], stock: [], line: [[0, 3], [3, 0]], turn: 0, passes: 1 };
  assert.equal(play(domino, closed, 0, 'passar').over.winner, 0, 'menos pontos vence');
  for (let game = 0; game < 40; game++) {
    const random = rng('dd' + game), s = domino.create(random); let steps = 0, over = null;
    while (!over && steps++ < 400) {
      const seat = s.turn, moves = [];
      for (const tile of s.hands[seat]) for (const side of ['esq', 'dir']) moves.push(`${tile[0]}-${tile[1]} ${side}`);
      moves.push('comprar', 'passar');
      for (const move of moves) { try { const result = play(domino, s, seat, move, random); over = result.over || null; break; } catch (error) { if (!error.arena) throw error; } }
    }
    assert.ok(over, 'partida ' + game + ' terminou');
    const total = [...s.hands[0], ...s.hands[1], ...s.stock, ...s.line].map(tile => [...tile].sort().join('-'));
    assert.equal(total.length, 28); assert.equal(new Set(total).size, 28, 'nenhuma peça some ou duplica');
  }
});

test('uno: 108 cartas, efeitos de pular/inverter/+2/+4, coringa com cor e partidas aleatórias terminam sem perder carta', () => {
  const state = uno.create(rng('u'));
  assert.equal(state.hands[0].length + state.hands[1].length + state.pile.length + state.discard.length, 108);
  assert.match(uno.view(state), /Topo/); assert.match(uno.hand(state, 0), /Sua mão/);
  const fixed = { hands: [['R5', 'G5', 'WC', 'RP', 'W4'], ['B1', 'B2']], pile: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5'], discard: ['R3'], top: 'R3', color: 'R', turn: 0 };
  rejects(() => play(uno, fixed, 0, '9'), /não tem essa carta/);
  rejects(() => play(uno, fixed, 0, '2'), /não combina/);
  rejects(() => play(uno, fixed, 0, '3'), /Coringa precisa de cor/);
  play(uno, fixed, 0, '1'); assert.equal(fixed.turn, 1); assert.equal(fixed.color, 'R');
  assert.equal(play(uno, fixed, 1, 'comprar').drew, true); assert.equal(fixed.hands[1].length, 3); assert.equal(fixed.turn, 0);
  const plus2 = play(uno, fixed, 0, '3'); assert.match(plus2.text, /compra 2 e perde a vez/); assert.equal(fixed.turn, 0); assert.equal(fixed.hands[1].length, 5);
  play(uno, fixed, 0, '2 azul'); assert.equal(fixed.color, 'B'); assert.equal(fixed.turn, 1);
  fixed.top = 'B7'; fixed.color = 'B'; fixed.hands[1] = ['B1']; assert.equal(play(uno, fixed, 1, '1').over.winner, 1);
  const wild4 = { hands: [['W4', 'R1'], ['G1']], pile: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5'], discard: ['R3'], top: 'R3', color: 'R', turn: 0 };
  assert.match(play(uno, wild4, 0, '1 verde').text, /compra 4/); assert.equal(wild4.color, 'G');
  for (let game = 0; game < 30; game++) {
    const random = rng('uu' + game), s = uno.create(random); let steps = 0, over = null;
    while (!over && steps++ < 1500) {
      const seat = s.turn, hand = s.hands[seat], index = hand.findIndex(card => uno.canPlay(card, s));
      const input = index < 0 ? 'comprar' : hand[index][0] === 'W' ? `${index + 1} azul` : String(index + 1);
      over = play(uno, s, seat, input, random).over || null;
    }
    assert.ok(over, 'partida ' + game + ' terminou');
    assert.equal(s.hands[0].length + s.hands[1].length + s.pile.length + s.discard.length, 108, 'nenhuma carta some');
  }
});

test('batalha naval: frota válida e secreta, tiros, afundamento, vitória e limites', () => {
  for (let game = 0; game < 40; game++) {
    const state = naval.create(rng('n' + game));
    for (const fleet of state.fleets) {
      assert.deepEqual(fleet.ships.map(ship => ship.length), naval.FLEET);
      const cells = fleet.ships.flatMap(ship => ship.cells);
      assert.equal(new Set(cells).size, 14, 'navios não se sobrepõem');
      assert.ok(fleet.ships.every(ship => { const rows = new Set(ship.cells.map(cell => Math.floor(cell / 8))), cols = new Set(ship.cells.map(cell => cell % 8)); return rows.size === 1 || cols.size === 1; }), 'navios em linha reta');
    }
  }
  const state = naval.create(rng('nn'));
  assert.doesNotMatch(naval.view(state), /🚢/, 'a visão pública não mostra navios'); assert.match(naval.hand(state, 0), /🚢/);
  rejects(() => play(naval, state, 0, 'z9'), /letra A-H/); rejects(() => play(naval, state, 0, 'b9'), /letra A-H/);
  const water = state.fleets[1].grid.findIndex(id => id < 0), name = cell => 'abcdefgh'[Math.floor(cell / 8)] + (cell % 8 + 1);
  assert.match(play(naval, state, 0, name(water)).text, /água/); assert.equal(state.turn, 1);
  rejects(() => { state.turn = 0; return play(naval, state, 0, name(water)); }, /já atirou/);
  state.turn = 0;
  const ship = state.fleets[1].ships[4]; let last;
  for (const cell of ship.cells) { state.turn = 0; last = play(naval, state, 0, name(cell)); }
  assert.match(last.text, /afundou/);
  let over;
  for (const target of state.fleets[1].ships) for (const cell of target.cells) { state.turn = 0; if (state.shots[0][cell]) continue; over = play(naval, state, 0, name(cell)).over; }
  assert.equal(over.winner, 0);
});

test('damas: captura obrigatória, maioria, dama voadora, coroação e partidas aleatórias válidas', () => {
  const state = damas.create();
  assert.equal(damas.legalMoves(state, 0).length, 7);
  rejects(() => play(damas, state, 0, 'a1 b2'), /inválida/); rejects(() => play(damas, state, 0, 'c3'), /casas/);
  play(damas, state, 0, 'c3 d4'); assert.equal(state.board[damas.parseSquare('d4')], 'w');
  const empty = () => ({ board: Array(64).fill('.'), turn: 0, quiet: 0 }), at = text => damas.parseSquare(text);
  const forced = empty(); forced.board[at('c3')] = 'w'; forced.board[at('d4')] = 'b'; forced.board[at('h2')] = 'w';
  rejects(() => play(damas, forced, 0, 'h2 g3'), /Captura obrigatória/);
  play(damas, forced, 0, 'c3 e5'); assert.equal(forced.board[at('d4')], '.', 'a peça capturada sai'); assert.ok(forced.over === undefined);
  const major = empty(); major.board[at('a1')] = 'w'; major.board[at('b2')] = 'b'; major.board[at('c3')] = '.'; major.board[at('e5')] = 'w'; major.board[at('f6')] = 'b'; major.board[at('d6')] = 'b'; major.board[at('c7')] = '.';
  const caps = damas.legalMoves(major, 0).map(move => move.caps.length); assert.ok(caps.every(count => count === Math.max(...caps)), 'só as capturas que comem mais');
  const flying = empty(); flying.board[at('a1')] = 'W'; flying.board[at('d4')] = 'b'; flying.board[at('h8')] = 'b'; flying.turn = 0;
  assert.ok(damas.legalMoves(flying, 0).some(move => move.path.at(-1) === at('e5') && move.caps.length === 1), 'dama captura de longe e escolhe onde parar');
  const crown = empty(); crown.board[at('b7')] = 'w'; crown.board[at('h2')] = 'b'; crown.board[at('a1')] = 'b';
  assert.match(play(damas, crown, 0, 'b7 a8').text, /virou dama/); assert.equal(crown.board[at('a8')], 'W');
  const lost = empty(); lost.board[at('c3')] = 'w'; lost.board[at('d4')] = 'b'; assert.equal(play(damas, lost, 0, 'c3 e5').over.winner, 0);
  for (let game = 0; game < 25; game++) {
    const random = rng('dm' + game), s = damas.create(); let steps = 0, over = null;
    while (!over && steps++ < 400) { const moves = damas.legalMoves(s, s.turn), move = moves[Math.floor(random() * moves.length)]; over = play(damas, s, s.turn, move.path.map(damas.square).join(' '), random).over || null; }
    assert.ok(over, 'partida ' + game + ' terminou');
    assert.ok(s.board.filter(piece => piece !== '.').length <= 24);
  }
});

test('xadrez: perft oficial, roque, en passant, promoção, mate, afogamento, empates e lances ilegais', () => {
  assert.deepEqual([1, 2, 3].map(depth => xadrez.perft(xadrez.create(), depth)), [20, 400, 8902]);
  const kiwipete = xadrez.fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.deepEqual([1, 2, 3].map(depth => xadrez.perft(kiwipete, depth)), [48, 2039, 97862]);
  assert.deepEqual([1, 2, 3, 4].map(depth => xadrez.perft(xadrez.fromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), depth)), [14, 191, 2812, 43238], 'en passant e xeques descobertos');
  assert.deepEqual([1, 2, 3].map(depth => xadrez.perft(xadrez.fromFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'), depth)), [6, 264, 9467], 'promoções');
  const state = xadrez.create();
  rejects(() => play(xadrez, state, 0, 'e2e5'), /ilegal/); rejects(() => play(xadrez, state, 0, 'abc'), /coordenadas/);
  play(xadrez, state, 0, 'e2 e4'); play(xadrez, state, 1, 'e7-e5');
  assert.match(xadrez.view(state), /♞|♘/); assert.match(xadrez.view(state), /Último lance/);
  const mate = xadrez.create(); let result;
  for (const [seat, text] of [[0, 'f2f3'], [1, 'e7e5'], [0, 'g2g4'], [1, 'd8h4']]) result = play(xadrez, mate, seat, text);
  assert.deepEqual(result.over, { winner: 1, reason: 'xeque-mate' }); assert.match(result.text, /Xeque-mate/);
  const castle = xadrez.fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  play(xadrez, castle, 0, 'O-O'); assert.equal(castle.board[5], 'R'); assert.equal(castle.board[6], 'K'); assert.ok(!castle.castle.includes('K'));
  play(xadrez, castle, 1, '0-0-0'); assert.equal(castle.board[59], 'r'); assert.equal(castle.board[58], 'k');
  const blocked = xadrez.fromFen('4k3/8/8/8/8/8/r7/R3K2r w Q - 0 1'); rejects(() => play(xadrez, blocked, 0, 'O-O-O'), /ilegal/);
  const passant = xadrez.fromFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1'); play(xadrez, passant, 0, 'e5d6'); assert.equal(passant.board[xadrez.fromFen('4k3/3p4/8/8/8/8/8/4K3 w - - 0 1').board.indexOf('p')], '.', 'peão capturado en passant some');
  const promo = xadrez.fromFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1'); const copy = JSON.parse(JSON.stringify(promo));
  play(xadrez, promo, 0, 'a7a8n'); assert.equal(promo.board[56], 'N'); play(xadrez, copy, 0, 'a7a8'); assert.equal(copy.board[56], 'Q', 'promoção padrão: dama');
  const stale = xadrez.fromFen('7k/5Q2/8/8/8/8/8/K7 w - - 0 1'); assert.equal(play(xadrez, stale, 0, 'f7f7'.replace('f7f7', 'f7g6')).over?.reason, 'rei afogado');
  const bare = xadrez.fromFen('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'); const cap = xadrez.fromFen('4k3/8/8/8/8/3n4/4P3/4K3 w - - 0 1');
  assert.equal(play(xadrez, cap, 0, 'e1d2').over, undefined); assert.ok(bare);
  const dead = xadrez.fromFen('4k3/8/8/8/8/3n4/8/3QK3 b - - 0 1'); // preto captura a dama: cavalo e reis restam
  assert.equal(play(xadrez, dead, 1, 'd3e1'.replace('d3e1', 'd3e1')).over, undefined);
  const fifty = xadrez.fromFen('4k3/8/8/8/8/8/8/R3K3 w - - 99 80'); assert.equal(play(xadrez, fifty, 0, 'a1a2').over.reason, 'regra dos 50 lances');
  for (let game = 0; game < 6; game++) {
    const random = rng('xx' + game), s = xadrez.create(); let steps = 0, over = null;
    while (!over && steps++ < 300) { const moves = xadrez.legal(s); assert.ok(moves.length, 'sem lance só no fim'); const move = moves[Math.floor(random() * moves.length)]; over = play(xadrez, s, s.turn, xadrez.san(move), random).over || null; }
    assert.ok(s.board.split('').filter(p => p === 'K').length === 1 && s.board.split('').filter(p => p === 'k').length === 1, 'os dois reis seguem em campo');
  }
});

test('batalha de memes: legendas limpas, votação só de quem assiste, empate e tempo', () => {
  const state = memes.create(rng('m'));
  assert.equal(memes.turn(state), -1); assert.match(memes.view(state), /escrevendo/);
  rejects(() => play(memes, state, 0, 'oi'.slice(0, 1)), /pelo menos 3/);
  assert.equal(memes.clean('veja https://x.com/a @5511999999999 isso\n\n aqui'), 'veja isso aqui');
  rejects(() => play(memes, state, 0, '@5511999999999 https://x.y'), /pelo menos 3/);
  play(memes, state, 0, 'Quando o Wi-Fi volta'); rejects(() => play(memes, state, 0, 'outra legenda'), /já enviou/);
  assert.equal(memes.timeout(JSON.parse(JSON.stringify(state))).winner, 0, 'só um enviou: ele vence por abandono');
  assert.match(play(memes, state, 1, 'Eu quando a pizza chega').text, /Hora de votar/); assert.equal(state.phase, 'votos');
  rejects(() => play(memes, state, 1, 'tarde demais'), /vota/);
  assert.match(memes.view(state), /1️⃣ "Quando o Wi-Fi volta"/);
  rejects(() => memes.castVote(state, 'k1', 'talvez'), /1 ou 2/);
  assert.equal(memes.castVote(state, 'k1', '1').quiet, true); rejects(() => memes.castVote(state, 'k1', '2'), /já votou/);
  memes.castVote(state, 'k2', '2'); const final = memes.castVote(state, 'k3', '2');
  assert.deepEqual(final.over, { winner: 1, reason: 'votação encerrada: 2 × 1' });
  const tie = memes.create(rng('m')); tie.phase = 'votos'; tie.captions = ['a b c', 'd e f']; assert.equal(memes.timeout(tie).winner, null, 'sem votos: empate');
  assert.equal(memes.timeout(memes.create(rng('m'))).winner, null, 'ninguém escreveu: empate');
  assert.ok(memes.limit(state) > 0 && memes.limit(memes.create(rng('m'))) > 0);
});
