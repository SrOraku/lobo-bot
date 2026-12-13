'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, USERS } = require('./support/fun-fixture');
const registry = require('../src/games/registry');
const { fold, same } = require('../src/games/banks/text');
const { WORDS } = registry.get('termo');
const sudoku = registry.get('sudoku'), maze = registry.get('labirinto'), logic = registry.get('logica');

// Sorteio fixo para os motores puros e sorteio 'quase real' para repetir muitas partidas.
const pickAt = seedValue => limit => seedValue % limit;
let counter = 7;
const anyPick = limit => (counter = (counter * 1103515245 + 12345) % 2147483648) % limit;
const NEW = ['termo', 'adivinheemoji', 'adivinheanime', 'adivinhefilme', 'adivinhepersonagem', 'charada', 'logica', 'labirinto', 'sudoku', 'verdadeirooufalso'];

function make(t, options) {
  const f = createFixture(t, { random: () => 0.5, ...options });
  const session = (game, who = 'ana') => { const row = f.raw.prepare('SELECT state FROM arcade_sessions WHERE chat_jid=? AND user_jid=? AND game=?').get(CHAT, USERS[who], game); return row?.state ? JSON.parse(row.state) : null; };
  const plain = list => f.textOf(list).replace(/`/g, '');
  return Object.assign(f, { session, plain });
}

test('os dez minijogos novos existem como módulos do arcade, sem comandos duplicados e sem apostas', () => {
  for (const id of NEW) {
    const game = registry.get(id);
    assert.ok(game, id); assert.equal(game.fun, true, id + ' é gerenciado pelo sistema de entretenimento');
    assert.ok(game.title && game.description, id);
    for (const key of ['start', 'view', 'advance']) assert.equal(typeof game[key], 'function', `${id}.${key}`);
  }
  const names = new Set();
  for (const game of registry.values()) for (const name of [game.id, ...(game.aliases || [])]) { assert.ok(!names.has(name), 'duplicado: ' + name); names.add(name); }
  const text = NEW.map(id => JSON.stringify(registry.get(id).description)).join(' ').toLowerCase();
  assert.doesNotMatch(text, /apost|dinheiro|real/);
});

test('comparação de respostas ignora acento, caixa, espaços e pontuação', () => {
  assert.equal(fold('  Pokémon! '), 'pokemon');
  assert.ok(same('GUARDA-CHUVA', ['guarda chuva']));
  assert.ok(same('o rei leão', ['o rei leao']));
  assert.ok(!same('', ['']));
  assert.ok(!same('lobo mau', ['lobo']));
});

test('termo: feedback respeita letras repetidas, valida a palavra e pontua pela rapidez', () => {
  const termo = registry.get('termo');
  assert.ok(WORDS.length >= 120 && WORDS.every(word => /^[a-z]{5}$/.test(word)) && new Set(WORDS).size === WORDS.length);
  assert.deepEqual(termo.score('lobos', 'solos'), ['fora', 'certa', 'lugar', 'certa', 'certa']);
  assert.deepEqual(termo.score('terra', 'arara'), ['fora', 'lugar', 'fora', 'certa', 'certa']);
  assert.deepEqual(termo.score('abcde', 'aaxxx'), ['certa', 'fora', 'fora', 'fora', 'fora'], 'a segunda letra repetida não vira amarela');
  assert.deepEqual(termo.score('aabbb', 'baaxx'), ['lugar', 'certa', 'lugar', 'fora', 'fora']);
  for (const [level, tries] of [['facil', 7], ['normal', 6], ['dificil', 5]]) assert.equal(termo.start(pickAt(3), { difficulty: level }).max, tries);
  const state = termo.start(pickAt(3));
  assert.throws(() => termo.advance(state, 'lob'), /5 letras/);
  assert.throws(() => termo.advance(state, 'l0bos'), /5 letras/);
  const wrong = WORDS.find(word => word !== state.word);
  assert.equal(termo.advance(state, wrong).finished, undefined);
  assert.throws(() => termo.advance(state, wrong), /já tentou/);
  const won = termo.advance(state, state.word);
  assert.equal(won.won, true); assert.equal(won.finished, true); assert.equal(won.points, 30 + (6 - 2) * 5);
  const lost = termo.start(pickAt(3), { difficulty: 'dificil' });
  const misses = WORDS.filter(word => word !== lost.word);
  let last; for (let index = 0; index < 5; index++) last = termo.advance(lost, misses[index]);
  assert.equal(last.won, false); assert.equal(last.points, 0); assert.match(last.text, new RegExp(lost.word.toUpperCase()));
  assert.match(termo.view(state), /🟩|🟨|⬛/);
});

test('jogos de pistas: acertar cedo vale mais, errar revela a próxima pista e pular mostra a resposta', () => {
  for (const id of ['adivinheanime', 'adivinhefilme', 'adivinhepersonagem']) {
    const game = registry.get(id);
    assert.ok(game.bank.length >= 18, id);
    for (const item of game.bank) { assert.equal(item.clues.length, 3, item.name); assert.ok(item.answers.length && item.name, id); assert.ok(!same(item.clues[0], [item.name]), 'a primeira pista não entrega a resposta'); }
    assert.equal(new Set(game.bank.map(item => item.name)).size, game.bank.length, 'sem itens repetidos em ' + id);
    const state = game.start(pickAt(5)), first = game.bank[state.deck[0]];
    assert.equal(state.deck.length, 3); assert.equal(new Set(state.deck).size, 3);
    assert.equal((game.view(state).match(/▸/g) || []).length, 1, 'só a primeira pista aparece');
    assert.match(game.advance(state, fold('errado')).text, /próxima pista|Mais uma pista/); assert.equal((game.view(state).match(/▸/g) || []).length, 2);
    const hit = game.advance(state, fold(first.answers[0])); assert.match(hit.text, /Isso mesmo/); assert.equal(state.score, 10);
    assert.equal(state.round, 1); assert.equal(state.clue, 0);
    const skip = game.advance(state, 'pular'); assert.match(skip.text, new RegExp('Era:_ \\*' + game.bank[state.deck[1]].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    const end = game.advance(state, fold(game.bank[state.deck[2]].answers[0]));
    assert.equal(end.finished, true); assert.equal(end.points, 10 + 15); assert.equal(end.won, true, 'dois acertos de três já vencem');
    assert.throws(() => game.advance(game.start(pickAt(5)), ''), /Envie o nome/);
  }
});

test('adivinheemoji, charada e verdadeirooufalso: acertos, segunda chance, resumo e vitória', () => {
  const emoji = registry.get('adivinheemoji'), charada = registry.get('charada'), vof = registry.get('verdadeirooufalso');
  assert.ok(emoji.bank.length >= 30 && charada.bank.length >= 24 && vof.bank.length >= 36);
  assert.ok(vof.bank.some(item => item.v) && vof.bank.some(item => !item.v));
  assert.ok(vof.bank.every(item => item.s && item.why && typeof item.v === 'boolean'));
  let state = emoji.start(pickAt(2));
  assert.equal(state.deck.length, 5);
  assert.match(emoji.view(state), new RegExp(emoji.bank[state.deck[0]].emoji.slice(0, 2)));
  assert.match(emoji.advance(state, 'sei la').text, /mais uma tentativa/);
  assert.match(emoji.advance(state, 'sei la').text, /Era:/);
  assert.equal(state.round, 1);
  for (let round = 1; round < 5; round++) { const result = emoji.advance(state, fold(emoji.bank[state.deck[round]].answers[0])); if (round === 4) { assert.equal(result.finished, true); assert.equal(result.won, true); assert.equal(result.points, 40); } }
  state = charada.start(pickAt(4));
  const riddle = charada.bank[state.deck[0]];
  assert.match(charada.view(state), /Charada/); assert.match(charada.advance(state, 'nada').text, /Pense/);
  assert.match(charada.advance(state, 'nada').text, /Resposta:/);
  assert.equal(state.correct, 0);
  assert.ok(riddle.answers.length);
  for (let round = 1; round < 5; round++) { const result = charada.advance(state, charada.bank[state.deck[round]].answers[0]); if (round === 4) { assert.equal(result.points, 40); assert.equal(result.won, true); } }
  state = vof.start(pickAt(1));
  assert.equal(state.deck.length, 7);
  assert.throws(() => vof.advance(state, 'talvez'), /v \(verdadeiro\) ou f/);
  let finished;
  for (let round = 0; round < 7; round++) finished = vof.advance(state, vof.bank[state.deck[round]].v ? 'verdadeiro' : 'falso');
  assert.equal(finished.finished, true); assert.equal(finished.won, true); assert.equal(finished.points, 42);
  const wrong = vof.start(pickAt(1)); const miss = vof.advance(wrong, wrong.deck.length && vof.bank[wrong.deck[0]].v ? 'f' : 'v');
  assert.match(miss.text, /Errou/); assert.match(miss.text, /Verdadeiro:|Falso:/);
});

test('lógica: toda sequência gerada tem resposta inteira certa, regra explicada e nível coerente', () => {
  for (const level of ['facil', 'normal', 'dificil']) for (let game = 0; game < 120; game++) {
    const state = logic.start(anyPick, { difficulty: level });
    for (let round = 0; round < 5; round++) {
      assert.ok(state.terms.length >= 5 && state.terms.every(Number.isSafeInteger) && Number.isSafeInteger(state.answer), JSON.stringify(state));
      const answer = state.answer, result = logic.advance(state, String(answer));
      assert.match(result.text, /Certo/); assert.match(result.text, /Regra:/);
      if (round === 4) { assert.equal(result.finished, true); assert.equal(result.won, true); }
    }
  }
  const state = logic.start(pickAt(3), { difficulty: 'normal' });
  assert.throws(() => logic.advance(state, 'abc'), /próximo número/);
  const wrong = logic.advance(state, String(state.answer + 1)); assert.match(wrong.text, /Era/);
  assert.equal(logic.start(pickAt(3), { difficulty: 'dificil' }).difficulty, 'dificil');
  assert.equal(logic.start(pickAt(3), { difficulty: 'dificil' }).seed, logic.start(pickAt(3), { difficulty: 'dificil' }).seed, 'mesma semente, mesma partida');
});

test('labirinto: sempre tem saída, paredes param o lobo, vários passos por jogada e vitória pelo caminho certo', () => {
  for (const level of ['facil', 'normal', 'dificil']) for (let game = 0; game < 40; game++) {
    const state = maze.start(anyPick, { difficulty: level });
    assert.ok(Number.isFinite(state.best) && state.best > 0, level);
    assert.equal(state.rows[1][1], ' '); assert.equal(state.rows[state.exit[0]][state.exit[1]], ' ');
    assert.ok(state.rows.every(row => row.length === state.rows.length) && state.rows[0].split('').every(cell => cell === '#'));
  }
  assert.deepEqual(maze.parse('direita 3 baixo'), ['direita', 'direita', 'direita', 'baixo']);
  assert.deepEqual(maze.parse('d d s'), ['direita', 'direita', 'baixo']);
  assert.deepEqual(maze.parse('dir2'), ['direita', 'direita']);
  assert.throws(() => maze.parse('voar'), /cima, baixo/);
  assert.throws(() => maze.parse('3'), /direção antes/);
  assert.throws(() => maze.parse('direita 99'), /passos|direção/);
  assert.throws(() => maze.parse(Array(13).fill('cima').join(' ')), /12 passos/);
  const state = maze.start(pickAt(11), { difficulty: 'facil' });
  const bump = maze.advance(state, 'cima'); assert.match(bump.text, /Parede/); assert.equal(state.moves, 0);
  // caminho mais curto, descoberto por busca, jogado em lotes de até 12 passos
  const path = []; { const seen = new Set(['1,1']), queue = [[[1, 1], []]]; while (queue.length) { const [[r, c], way] = queue.shift(); if (r === state.exit[0] && c === state.exit[1]) { path.push(...way); break; } for (const [name, dr, dc] of [['cima', -1, 0], ['baixo', 1, 0], ['esquerda', 0, -1], ['direita', 0, 1]]) { const y = r + dr, x = c + dc; if (state.rows[y][x] === ' ' && !seen.has(y + ',' + x)) { seen.add(y + ',' + x); queue.push([[y, x], [...way, name]]); } } } }
  assert.equal(path.length, state.best);
  let result; for (let index = 0; index < path.length; index += 12) result = maze.advance(state, path.slice(index, index + 12).join(' '));
  assert.equal(result.finished, true); assert.equal(result.won, true); assert.equal(result.points, 30);
  assert.match(maze.view(maze.start(pickAt(11))), /🐺[\s\S]*🚪|🚪[\s\S]*🐺/);
  const lost = maze.start(pickAt(11), { difficulty: 'facil' }); let ended;
  for (let turn = 0; turn < lost.limit && !ended; turn++) { const r = maze.advance(lost, lost.moves % 2 ? 'baixo' : 'cima'); if (r.finished) ended = r; }
  assert.ok(lost.moves <= lost.limit);
});

test('sudoku: uma única solução, regras respeitadas, dicas custam pontos e a vitória completa a grade', () => {
  for (const [level, size, holes] of [['facil', 4, 8], ['normal', 9, 44], ['dificil', 9, 54]]) {
    const state = sudoku.start(anyPick, { difficulty: level });
    assert.equal(state.solution.length, size * size);
    assert.equal(state.given.filter(value => !value).length, holes, level);
    assert.equal(sudoku.solutions(state.given, size, size === 4 ? 2 : 3), 1, 'solução única em ' + level);
    for (let line = 0; line < size; line++) {
      const row = new Set(), col = new Set();
      for (let k = 0; k < size; k++) { row.add(state.solution[line * size + k]); col.add(state.solution[k * size + line]); }
      assert.equal(row.size, size); assert.equal(col.size, size);
    }
    assert.ok(state.given.every((value, index) => !value || value === state.solution[index]));
  }
  const state = sudoku.start(pickAt(9), { difficulty: 'facil' }), n = 4;
  const given = state.given.findIndex(Boolean), empty = state.given.findIndex(value => !value);
  const name = index => 'abcd'[Math.floor(index / n)] + (index % n + 1);
  assert.throws(() => sudoku.advance(state, `${name(given)} 1`), /já vem preenchida/);
  assert.throws(() => sudoku.advance(state, 'z9 1'), /linha, coluna/);
  assert.throws(() => sudoku.advance(state, 'a1 7'), /1 a 4|já vem/);
  const wrongValue = (state.solution[empty] % n) + 1;
  assert.match(sudoku.advance(state, `${name(empty)} ${wrongValue}`).text, /←/);
  assert.match(sudoku.advance(state, 'verificar').text, /fora do lugar|repetidos/);
  assert.match(sudoku.advance(state, `${name(empty)} 0`).text, /apagada/);
  assert.equal(state.grid[empty], 0);
  const hint = sudoku.advance(state, 'dica'); assert.match(hint.text, /Dica/); assert.equal(state.hints, 1);
  let result; for (let index = 0; index < n * n; index++) if (state.grid[index] !== state.solution[index]) result = sudoku.advance(state, `${name(index)} ${state.solution[index]}`);
  assert.equal(result.finished, true); assert.equal(result.won, true); assert.equal(result.points, 25 - 10);
  assert.match(sudoku.view(sudoku.start(pickAt(1), { difficulty: 'normal' })), /A1 5/);
});

test('pela conversa: iniciar, jogar até o fim, pontuar no arcade e contar nas estatísticas do grupo', async t => {
  const f = make(t);
  const started = f.plain(await f.run('termo', 'ana'));
  assert.match(started, /TERMO DA ALCATEIA/); assert.match(started, /Nova partida/);
  assert.ok(f.session('termo').word, 'a partida está salva e sobrevive a reinícios');
  assert.match(f.plain(await f.run('termo', 'ana', ['abc'])), /5 letras/);
  assert.match(f.plain(await f.run('termo', 'ana', ['status'])), /Sua partida atual/);
  const secret = f.session('termo').word;
  const won = f.plain(await f.run('termo', 'ana', [secret]));
  assert.match(won, /Descobriu/); assert.match(won, /Recompensa/);
  assert.equal(f.session('termo'), null, 'partida encerrada');
  const score = f.raw.prepare('SELECT points,wins,played FROM arcade_scores WHERE chat_jid=? AND user_jid=?').get(CHAT, USERS.ana);
  assert.deepEqual({ ...score }, { points: 55, wins: 1, played: 1 });
  assert.equal(f.fun.store.stat(CHAT, f.fun.identity.actor({ jid: CHAT, sender: USERS.ana, isGroup: true }).key, 'minijogos_partidas'), 1);
  assert.equal(f.fun.store.stat(CHAT, f.fun.identity.actor({ jid: CHAT, sender: USERS.ana, isGroup: true }).key, 'minijogos_vitorias'), 1);
  assert.match(f.plain(await f.run('termo', 'ana', [secret])), /Aguarde|Inicie/, 'tem de esperar antes de outra partida e nada é pontuado duas vezes');
  assert.equal(f.raw.prepare('SELECT COUNT(*) n FROM phase1_arcade_results WHERE chat_jid=?').get(CHAT).n, 1);
  // outra pessoa e outro jogo são independentes
  await f.run('charada', 'bia'); await f.run('sudoku', 'bia', ['iniciar', 'facil']);
  assert.ok(f.session('charada', 'bia') && f.session('sudoku', 'bia')); assert.equal(f.session('charada'), null);
  assert.match(f.plain(await f.run('charada', 'bia', ['status'])), /Sua partida atual/);
  assert.match(f.plain(await f.run('charada', 'bia', ['parar'])), /encerrada/);
});

test('sudoku e labirinto completos pelo comando, com derrota contada sem vitória', async t => {
  const f = make(t);
  await f.run('sudoku', 'ana', ['iniciar', 'facil']);
  const state = f.session('sudoku'); let reply;
  for (let index = 0; index < 16; index++) if (!state.given[index]) reply = f.plain(await f.run('sudoku', 'ana', [`${'abcd'[Math.floor(index / 4)]}${index % 4 + 1}`, String(state.solution[index])]));
  assert.match(reply, /Sudoku completo/);
  const key = f.fun.identity.actor({ jid: CHAT, sender: USERS.ana, isGroup: true }).key;
  assert.equal(f.fun.store.stat(CHAT, key, 'minijogos_vitorias'), 1);
  await f.run('termo', 'bia', ['iniciar', 'dificil']);
  const secret = f.session('termo', 'bia').word, miss = WORDS.filter(word => word !== secret);
  for (let index = 0; index < 5; index++) reply = f.plain(await f.run('termo', 'bia', [miss[index]]));
  assert.match(reply, /A palavra era/);
  const bia = f.fun.identity.actor({ jid: CHAT, sender: USERS.bia, isGroup: true }).key;
  assert.equal(f.fun.store.stat(CHAT, bia, 'minijogos_partidas'), 1); assert.equal(f.fun.store.stat(CHAT, bia, 'minijogos_vitorias'), 0);
});

test('a categoria "minijogos" liga e desliga por grupo, sem afetar outros grupos', async t => {
  const f = make(t, { off: ['minijogos'] });
  const blocked = f.plain(await f.run('termo', 'ana'));
  assert.match(blocked, /desativad/); assert.equal(f.session('termo'), null);
  assert.deepEqual(await f.run('termo', 'ana'), [], 'o aviso aparece uma vez e depois silencia');
  const on = make(t);
  assert.match(on.plain(await on.run('termo', 'ana')), /Nova partida/);
});

test('menu de minijogos lista os novos e os já existentes; aliases funcionam; fora de grupo não roda', async t => {
  const f = make(t);
  const interval = global.setInterval; global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  const menu = f.plain(await f.run('menuminijogos', 'ana'));
  for (const id of NEW) assert.match(menu, new RegExp('!' + id), id);
  assert.match(menu, /já existente/);
  for (const name of ['vouf', 'charadas', 'emojis', 'maze']) assert.ok(f.find(name) || require('../src/fun/catalog').definitions().some(def => (def.aliases || []).includes(name)), name);
  const defs = require('../src/fun/catalog').definitions().filter(def => def.group === 'minijogos');
  assert.equal(defs.length, 10); assert.ok(defs.every(def => def.groupOnly && def.cooldown === 0));
});

// ── test/minigames-random.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomInt } = require('node:crypto');
const engine = require('../src/games/engine');
const modules = require('../src/games/registry');
const random = require('../src/games/random');

// Sorteio reproduzível para comparar partidas diferentes.
function picker(seed) { const state = { seed }; return n => random.int(state, n); }
const starts = (game, count = 40) => Array.from({ length: count }, (_, i) => modules.get(game).start(picker(i + 1)));

test('caça-palavras: palavras, posições e direções mudam a cada partida e estão mesmo no tabuleiro', () => {
  const game = modules.get('cacapalavras');
  const games = starts('cacapalavras');
  const grid = s => s.rows.join('');
  assert.ok(new Set(games.map(grid)).size > 35, 'tabuleiros diferentes');
  assert.ok(new Set(games.flatMap(s => s.words)).size > 10, 'muitas palavras diferentes aparecem');
  const directions = new Set();
  for (const s of [...games, game.start(() => 0)]) {
    assert.equal(s.words.length, 4); assert.equal(s.rows.length, game.SIZE);
    assert.ok(s.rows.every(row => /^[A-Z]{8}$/.test(row)));
    for (const word of s.words) {
      // Procura a palavra em todas as direções e conta quais apareceram.
      let found = null;
      for (let r = 0; r < game.SIZE && !found; r++) for (let c = 0; c < game.SIZE && !found; c++) for (const [dr, dc] of game.DIRECTIONS) {
        if ([...word].every((ch, k) => s.rows[r + dr * k]?.[c + dc * k] === ch)) { found = `${dr},${dc}`; break; }
      }
      assert.ok(found, `${word} precisa estar no tabuleiro`);
      directions.add(found);
    }
  }
  assert.ok(directions.size >= 6, `várias direções, inclusive diagonais e invertidas (${[...directions]})`);
  assert.ok(![...games].every(s => s.words.join() === 'LOBO,LUA,ROSA'), 'não é mais sempre LOBO, LUA e ROSA');
  // A tela mostra a lista e risca as encontradas.
  const s = games[0], result = engine.advance('cacapalavras', s, s.words[0].toLowerCase());
  assert.match(game.view(result.state), new RegExp(`~${s.words[0]}~ ✓`)); assert.match(game.view(result.state), /Faltam `?3`?/);
});

test('anagrama: embaralhamento de verdade, nunca igual à palavra', () => {
  const { words } = modules.get('anagrama');
  assert.ok(words.length >= 25);
  const games = starts('anagrama', 200);
  for (const s of [...games, modules.get('anagrama').start(() => 0)]) {
    assert.notEqual(s.scrambled, s.word);
    assert.deepEqual([...s.scrambled].sort(), [...s.word].sort(), 'mesmas letras');
  }
  // O jogo antigo só movia a 1ª letra para o fim: agora isso é exceção, não regra.
  const rotated = games.filter(s => s.scrambled === s.word.slice(1) + s.word[0]).length;
  assert.ok(rotated < 10, `rotação simples em ${rotated} de 200`);
  assert.ok(new Set(games.map(s => s.word)).size > 15);
});

test('digitação: frase sorteada e copiar e colar não vale', () => {
  const game = modules.get('digitacao');
  assert.ok(game.phrases.length >= 15);
  assert.ok(new Set(starts('digitacao').map(s => s.text)).size > 8, 'frases diferentes');
  const s = game.start(() => 3);
  const shown = game.view(s);
  const copied = /`([^`]+)`/.exec(shown)[1];
  assert.notEqual(copied, s.text, 'a frase exibida tem um marcador invisível');
  assert.equal(copied.replace(/​/g, ''), s.text);
  const pasted = engine.advance('digitacao', s, copied);
  assert.equal(pasted.finished, false); assert.equal(pasted.points, 0); assert.match(pasted.text, /Copiar e colar não vale/);
  const typed = engine.advance('digitacao', s, s.text.toUpperCase());
  assert.equal(typed.won, true); assert.equal(typed.points, 25);
});

test('matemática e batalha de números: cada rodada é sorteada, não uma sequência fixa', () => {
  for (const id of ['matematica', 'batalhanumeros']) {
    const sequences = new Set();
    for (const first of starts(id, 30)) {
      let s = first; const seen = [];
      for (let round = 0; round < 5; round++) {
        seen.push(`${s.a},${s.b}`);
        assert.ok(s.a >= 1 && s.a <= 20 && s.b >= 1 && s.b <= 20);
        s = engine.advance(id, s, id === 'matematica' ? String(s.a + s.b) : (s.a * 3 === s.b * 2 ? 'empate' : s.a * 3 > s.b * 2 ? '1' : '2')).state;
      }
      sequences.add(seen.slice(1).join('|'));
    }
    assert.ok(sequences.size > 25, `${id}: rodadas seguintes variam (${sequences.size}/30)`);
    // O jogo antigo derivava a 2ª rodada da 1ª: a = a % 20 + 1. Isso não vale mais.
    const predictable = starts(id, 50).filter(s => { const next = engine.advance(id, s, '1').state; return next.a === s.a % 20 + 1 && next.b === (s.b * 3) % 20 + 1; }).length;
    assert.ok(predictable < 5, `${id}: ${predictable} de 50 seguiram a sequência antiga`);
  }
});

test('2048: peça nova em casa sorteada e às vezes vale 4', () => {
  const spawns = new Set(), values = new Set();
  for (let seed = 1; seed <= 300; seed++) {
    const s = { board: [2, 2, ...Array(14).fill(0)], score: 0, seed };
    const after = engine.advance('2048', s, 'esquerda').state;
    assert.equal(after.board[0], 4);
    const spawned = after.board.findIndex((value, index) => index > 0 && value);
    spawns.add(spawned); values.add(after.board[spawned]);
  }
  assert.ok(spawns.size >= 12, `nasce em várias casas (${spawns.size})`);
  assert.deepEqual([...values].sort(), [2, 4]);
  const first = starts('2048', 40);
  assert.ok(new Set(first.map(s => s.board.join())).size > 30, 'tabuleiro inicial varia');
  assert.ok(first.every(s => s.board.filter(Boolean).length === 2));
});

test('partidas salvas antes desta versão (sem semente) continuam jogáveis', () => {
  const legacy = { round: 2, correct: 1, a: 3, b: 4 };
  const result = engine.advance('matematica', legacy, '7');
  assert.equal(result.state.correct, 2); assert.equal(result.state.round, 3); assert.ok(Number.isInteger(result.state.seed));
  assert.deepEqual(legacy, { round: 2, correct: 1, a: 3, b: 4 }, 'o estado original não é alterado');
  const board = engine.advance('2048', { board: [2, 2, ...Array(14).fill(0)], score: 0 }, 'esquerda').state.board;
  assert.equal(board.filter(Boolean).length, 2);
  const oldWords = { words: ['LOBO', 'LUA', 'ROSA'], rows: ['LOBOAB', 'CLUADF', 'EROSAG'], found: [] };
  assert.equal(engine.advance('cacapalavras', oldWords, 'lobo').text, '✅ *Palavra encontrada!*');
});

test('o motor de verdade (crypto.randomInt) também gera partidas válidas', () => {
  for (let i = 0; i < 50; i++) {
    for (const id of ['cacapalavras', 'anagrama', 'digitacao', 'matematica', 'batalhanumeros', '2048']) {
      const s = engine.start(id, randomInt);
      assert.ok(modules.get(id).view(s));
      if (id === 'cacapalavras') assert.equal(s.words.length, 4);
      if (id === 'anagrama') assert.notEqual(s.scrambled, s.word);
    }
  }
});
}
