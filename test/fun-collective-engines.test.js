'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seeded } = require('../src/fun/core/random');
const { ENGINES, BY_ID } = require('../src/fun/collective/games');
const B = require('../src/fun/collective/banks');
const C = require('../src/fun/collective/common');

const rng = name => seeded(name);
const players = (n, prefix = 'p') => Array.from({ length: n }, (_, i) => ({ key: `${prefix}${i}`, jid: `55119000000${String(i).padStart(2, '0')}@s.whatsapp.net` }));
const T0 = 1_000_000;
const env = (random, extra = {}) => ({ rng: random, now: T0, admin: false, dm: false, ...extra });
const rejects = (fn, pattern) => assert.throws(fn, error => error.arena === true && pattern.test(error.message));
const make = (id, n, name = id, extra = {}) => { const engine = BY_ID[id], random = rng(name), list = players(n), host = list[0]; return { engine, random, list, state: engine.create({ players: list, host, args: [], people: list, target: null, last: null, rng: random, now: T0, ...extra }) }; };

test('contrato: cada motor tem estado 100% JSON, visão com texto e prazo numérico', () => {
  for (const engine of ENGINES) {
    const n = engine.lobby ? Math.max(engine.lobby.min, 4) : 5, { state } = make(engine.id, n);
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(state))), JSON.stringify(state), engine.id);
    assert.ok(Array.isArray(state.people), engine.id + ' tem roster (pode começar vazio nas abertas)');
    assert.ok(String(engine.view(state)).length > 10, engine.id);
    assert.ok(!engine.deadline || Number.isFinite(engine.deadline(state)), engine.id + ' prazo');
    if (engine.hands) assert.ok(engine.hands(state).every(hand => hand.key && hand.text), engine.id + ' mãos');
    assert.ok(engine.title && engine.about && engine.usage.startsWith('!'), engine.id);
  }
});

test('impostor: papéis certos, dicas na vez, votação, última chance e vitórias', () => {
  const { engine, state, random } = make('impostor', 5);
  assert.equal(state.impostors.length, 1);
  const hands = engine.hands(state), imp = state.impostors[0];
  assert.equal(hands.length, 5); assert.match(hands.find(hand => hand.key === imp).text, /IMPOSTOR/); assert.doesNotMatch(hands.find(hand => hand.key === imp).text, new RegExp(state.word));
  for (const hand of hands.filter(item => item.key !== imp)) assert.match(hand.text, new RegExp(state.word));
  assert.equal(make('impostor', 8).state.impostors.length, 2);

  const a = state.order[0], b = state.order[1];
  rejects(() => engine.act(state, { key: b }, 'dica', 'oi', env(random)), /Ainda não é a sua vez/);
  rejects(() => engine.act(state, { key: a }, 'votar', '1', env(random)), /Fase de dicas/);
  rejects(() => engine.act(state, { key: a }, 'dica', 'x', env(random)), /2 a 24/);
  rejects(() => engine.act(state, { key: a }, 'dica', 'pizza', env(random, { dm: true })), /vão no grupo/);
  for (const key of state.order) engine.act(state, { key }, 'dica', 'palavra-' + key, env(random));
  assert.equal(state.phase, 'votacao');
  const crew = state.order.filter(key => key !== imp);
  rejects(() => engine.act(state, { key: crew[0] }, 'votar', String(C.indexOf(state, crew[0]) + 1), env(random)), /si mesmo/);
  for (const key of state.order) { const target = key === imp ? crew[0] : imp; const result = engine.act(state, { key }, 'votar', String(C.indexOf(state, target) + 1), env(random)); if (key === state.order.at(-1)) assert.match(result.text, /era o impostor/); }
  assert.equal(state.phase, 'ultima'); assert.equal(state.caught, imp);
  rejects(() => engine.act(state, { key: crew[0] }, 'adivinhar', state.word, env(random)), /só /i);
  const wrong = engine.act(JSON.parse(JSON.stringify(state)), { key: imp }, 'adivinhar', 'zzzz', env(random));
  assert.deepEqual([...wrong.over.winners].sort(), [...state.people.map(p => p.key).filter(key => key !== imp)].sort()); assert.match(wrong.text, /tripulação venceu/);
  const right = engine.act(state, { key: imp }, 'adivinhar', state.word.toUpperCase(), env(random));
  assert.deepEqual(right.over.winners, [imp]); assert.deepEqual(right.over.trophies, [{ key: imp, id: 'impostor-mestre' }]);
});

test('impostor: inocente expulso, paridade, 3 rodadas, empate e tempo esgotado sempre terminam', () => {
  for (let game = 0; game < 60; game++) {
    const { engine, state, random } = make('impostor', 4 + (game % 6), 'imp' + game);
    let steps = 0, ended = null;
    while (!ended && steps++ < 200) {
      const now = T0 + steps * 1000;
      if (state.phase === 'dicas' && steps % 5) { const key = state.order[state.turn]; engine.act(state, { key }, 'dica', 'bola', env(random, { now })); continue; }
      if (state.phase === 'votacao' && steps % 3) {
        for (const key of state.alive) { const options = state.alive.filter(item => item !== key); if (!Object.hasOwn(state.votes, key)) { const result = engine.act(state, { key }, 'votar', String(C.indexOf(state, options[Math.floor(random() * options.length)]) + 1), env(random, { now })); if (result.over) { ended = result.over; break; } if (state.phase !== 'votacao') break; } }
        continue;
      }
      const result = engine.tick(state, env(random, { now })); ended = result.over || null;
    }
    assert.ok(ended, 'partida ' + game + ' terminou'); assert.ok(ended.winners.length > 0);
    assert.ok(state.round <= 3 && state.alive.length >= 1);
  }
});

test('lobisomem: papéis por tamanho, ações só no privado e à noite, médico salva, vidente vê, vitórias', () => {
  const sizes = { 5: [1, 1, 0], 6: [1, 1, 1], 8: [2, 1, 1], 12: [3, 1, 1] };
  for (const [n, [wolves, seers, doctors]] of Object.entries(sizes)) {
    const { state } = make('lobisomem', Number(n)), count = role => Object.values(state.roles).filter(item => item === role).length;
    assert.deepEqual([count('lobo'), count('vidente'), count('medico')], [wolves, seers, doctors], n + ' jogadores');
  }
  const { engine, state, random } = make('lobisomem', 6);
  const by = role => Object.keys(state.roles).find(key => state.roles[key] === role), idx = key => String(C.indexOf(state, key) + 1);
  const wolf = by('lobo'), seer = by('vidente'), doctor = by('medico'), villagers = Object.keys(state.roles).filter(key => state.roles[key] === 'aldeao');
  const hands = engine.hands(state);
  assert.match(hands.find(hand => hand.key === wolf).text, /Lobisomem/); assert.match(hands.find(hand => hand.key === seer).text, /Vidente/);
  assert.ok(hands.length > 6, 'papéis + instruções da noite 1');
  rejects(() => engine.act(state, { key: wolf }, 'matar', idx(villagers[0]), env(random)), /privado/);
  rejects(() => engine.act(state, { key: villagers[0] }, 'matar', idx(villagers[1]), env(random, { dm: true })), /Só os lobisomens/);
  rejects(() => engine.act(state, { key: wolf }, 'matar', idx(wolf), env(random, { dm: true })), /própria matilha/);
  rejects(() => engine.act(state, { key: wolf }, 'matar', '99', env(random, { dm: true })), /alguém vivo/);
  rejects(() => engine.act(state, { key: villagers[0] }, 'votar', idx(wolf), env(random)), /noite/);
  const victim = villagers[0];
  assert.equal(engine.act(state, { key: wolf }, 'matar', idx(victim), env(random, { dm: true })).quiet, true);
  rejects(() => engine.act(state, { key: wolf }, 'matar', idx(villagers[1]), env(random, { dm: true })), /já escolheu/);
  const seen = engine.act(state, { key: seer }, 'ver', idx(wolf), env(random, { dm: true }));
  assert.match(seen.dm[0].text, /É\* um lobisomem/);
  const morning = engine.act(state, { key: doctor }, 'proteger', idx(victim), env(random, { dm: true }));
  assert.match(morning.text, /médico salvou/); assert.equal(state.alive.length, 6); assert.equal(state.phase, 'dia');
  // dia: votar no lobo vence a vila
  rejects(() => engine.act(state, { key: wolf }, 'matar', idx(victim), env(random, { dm: true })), /dia/);
  let last; for (const key of state.alive) last = engine.act(state, { key }, 'votar', idx(key === wolf ? villagers[0] : wolf), env(random));
  assert.deepEqual(last.over.winners.sort(), state.people.map(p => p.key).filter(key => key !== wolf).sort()); assert.match(last.text, /A vila venceu/);

  const night = make('lobisomem', 5, 'night').state, w = Object.keys(night.roles).find(key => night.roles[key] === 'lobo');
  const outcome = BY_ID.lobisomem.tick(night, env(rng('night'), { now: T0 + 999_999 }));
  assert.match(outcome.text, /Os lobisomens não agiram/); assert.equal(night.phase, 'dia'); assert.ok(w);
});

test('lobisomem: partidas aleatórias sempre terminam sem estado impossível', () => {
  for (let game = 0; game < 80; game++) {
    const { engine, state, random } = make('lobisomem', 5 + (game % 8), 'lw' + game);
    let steps = 0, ended = null;
    while (!ended && steps++ < 300) {
      const now = T0 + steps * 1000;
      if (state.phase === 'noite') {
        const wolf = state.alive.find(key => state.roles[key] === 'lobo' && state.night.wolves[key] === undefined);
        const targets = state.alive.filter(key => state.roles[key] !== 'lobo');
        const seer = state.alive.find(key => state.roles[key] === 'vidente' && state.night.seer === null);
        if (wolf && steps % 2) { const result = engine.act(state, { key: wolf }, 'matar', String(C.indexOf(state, targets[Math.floor(random() * targets.length)]) + 1), env(random, { dm: true, now })); ended = result.over || null; continue; }
        if (seer && steps % 3 === 0) { const options = state.alive.filter(key => key !== seer); const result = engine.act(state, { key: seer }, 'ver', String(C.indexOf(state, options[0]) + 1), env(random, { dm: true, now })); ended = result.over || null; continue; }
        ended = engine.tick(state, env(random, { now })).over || null;
      } else {
        const voter = state.alive.find(key => !Object.hasOwn(state.votes, key));
        if (voter && steps % 4) { const options = state.alive.filter(key => key !== voter); const result = engine.act(state, { key: voter }, 'votar', String(C.indexOf(state, options[Math.floor(random() * options.length)]) + 1), env(random, { now })); ended = result.over || null; continue; }
        ended = engine.tick(state, env(random, { now })).over || null;
      }
    }
    assert.ok(ended, 'partida ' + game + ' terminou'); assert.ok(ended.winners.length > 0);
    assert.ok(state.alive.length >= 0 && state.alive.every(key => state.people.some(p => p.key === key)));
  }
});

test('batata quente: só o dono passa, não devolve na hora, explode no prazo e sobra um vencedor', () => {
  const { engine, state, random } = make('batataquente', 4);
  const holder = state.holder, other = state.alive.find(key => key !== holder);
  assert.ok(state.boomAt >= T0 + 20_000 && state.boomAt <= T0 + 56_000);
  rejects(() => engine.act(state, { key: other }, 'passar', '', env(random)), /está com/);
  rejects(() => engine.act(state, { key: holder }, 'passar', String(C.indexOf(state, holder) + 1), env(random)), /si mesmo/);
  rejects(() => engine.act(state, { key: holder }, 'jogar', '', env(random)), /Use/);
  engine.act(state, { key: holder }, 'passar', String(C.indexOf(state, other) + 1), env(random));
  assert.equal(state.holder, other);
  rejects(() => engine.act(state, { key: other }, 'passar', String(C.indexOf(state, holder) + 1), env(random)), /devolver/);
  const randomPass = engine.act(state, { key: other }, 'passar', '', env(random)); assert.match(randomPass.text, /passou a batata/); assert.notEqual(state.holder, holder, 'passe aleatório respeita a regra de não devolver');
  const mention = state.alive.find(key => key !== state.holder && key !== state.prev), jid = state.people.find(p => p.key === mention).jid;
  engine.act(state, { key: state.holder }, 'passar', '@' + jid.split('@')[0], env(random)); assert.equal(state.holder, mention);
  let result, rounds = 0; while (!(result = engine.tick(state, env(random, { now: T0 + (++rounds) * 100_000 }))).over && rounds < 10) { assert.match(result.text, /BOOM/); }
  assert.equal(state.alive.length, 1); assert.deepEqual(result.over.winners, state.alive);
  for (let game = 0; game < 30; game++) {
    const sim = make('batataquente', 3 + (game % 8), 'bq' + game); let guard = 0, done = null;
    while (!done && guard++ < 50) done = sim.engine.tick(sim.state, env(sim.random, { now: T0 + guard * 100_000 })).over;
    assert.ok(done && sim.state.alive.length === 1);
  }
});

test('detetive: a solução nunca é descartada, acusação certa vence e erros gastam chances', () => {
  for (let game = 0; game < 100; game++) {
    const { engine, state, random } = make('detetive', 2, 'dt' + game);
    for (let step = 0; step < 9; step++) engine.reveal(state, T0 + step);
    for (const item of state.order.slice(0, state.shown)) assert.notEqual(item.i, state.sol[item.t], 'nunca descarta a resposta certa');
    assert.equal(state.order.length, 15); assert.ok(random());
  }
  const { engine, state, random } = make('detetive', 2, 'dt-play');
  const free = kind => { for (let i = 0; i < 6; i++) if (i !== state.sol[kind] && !state.order.slice(0, state.shown).some(item => item.t === kind && item.i === i)) return i; return 0; };
  const guess = (s, w, p) => `${s + 1} ${w + 1} ${p + 1}`, who = { key: 'p1', jid: 'p1@s.whatsapp.net' };
  rejects(() => engine.act(state, who, 'acusar', '1 2', env(random)), /3 números/); rejects(() => engine.act(state, who, 'acusar', '1 2 9', env(random)), /3 números/);
  rejects(() => engine.act(state, who, 'chutar', '1 2 3', env(random)), /Use/);
  const hidden = state.order[0]; const probe = { s: 0, w: 0, p: 0 }; probe[hidden.t] = hidden.i;
  rejects(() => engine.act(state, who, 'acusar', guess(probe.s, probe.w, probe.p), env(random)), /descartado/);
  const wrong = engine.act(state, who, 'acusar', guess(free('s'), state.sol.w, state.sol.p), env(random)); assert.match(wrong.text, /2 de 3 elemento/); assert.match(wrong.text, /Restam 1/);
  engine.act(state, who, 'acusar', guess(free('s'), free('w'), free('p')), env(random));
  rejects(() => engine.act(state, who, 'acusar', guess(state.sol.s, state.sol.w, state.sol.p), env(random)), /gastou suas 2 chances/);
  const win = engine.act(state, { key: 'p0', jid: 'p0@s.whatsapp.net' }, 'acusar', guess(state.sol.s, state.sol.w, state.sol.p), env(random));
  assert.deepEqual(win.over.winners, ['p0']); assert.deepEqual(win.over.trophies, [{ key: 'p0', id: 'detetive-mestre' }]);
  const timed = make('detetive', 2, 'dt-time'); let result, ticks = 0;
  while (!(result = timed.engine.tick(timed.state, env(timed.random, { now: T0 + ++ticks * 50_000 }))).over && ticks < 30) assert.match(result.text, /Nova pista/);
  assert.match(result.text, /O culpado era/); assert.equal(timed.state.shown, 12); assert.deepEqual(result.over.winners, []);
});

test('telefone sem fio: elos alternam emoji e texto, validações, pulo por tempo e fidelidade final', () => {
  const { engine, state, random } = make('telefone', 4);
  const [a, b, c, d] = state.order;
  assert.equal(engine.hands(state).length, 1); assert.match(engine.hands(state)[0].text, new RegExp(state.phrase.slice(0, 10)));
  rejects(() => engine.act(state, { key: a }, '🐺', '', env(random)), /privado/);
  rejects(() => engine.act(state, { key: b }, '🐺', '', env(random, { dm: true })), /Ainda não é a sua vez/);
  rejects(() => engine.act(state, { key: a }, 'oi', 'texto', env(random, { dm: true })), /só emoji/);
  const first = engine.act(state, { key: a }, '🐺🌕🍿', '', env(random, { dm: true })); assert.match(first.dm[0].text, /Recebi estes emojis/); assert.equal(first.dm[0].key, b);
  rejects(() => engine.act(state, { key: b }, '🐺', '', env(random, { dm: true })), /texto simples/);
  const second = engine.act(state, { key: b }, state.phrase, '', env(random, { dm: true })); assert.equal(second.dm[0].key, c);
  const skipped = engine.tick(state, env(random, { now: T0 + 500_000 })); assert.match(skipped.text, /passou a vez/); assert.equal(state.versions.at(-1).skipped, true);
  const end = engine.act(state, { key: d }, 'a', 'frase qualquer sobre lobos', env(random, { dm: true }));
  assert.ok(end.over); assert.match(end.text, /Original:/); assert.match(end.text, /Fidelidade final:\*? \d+%/);
  assert.equal(C.similarity('O lobo uivou', 'o lobo uivou!'), 100); assert.ok(C.similarity('abcdef', 'xyzxyz') < 10); assert.equal(C.similarity('', ''), 0);
});

test('história coletiva: cada um na sua vez, frases limpas, votação sem voto em si e vencedor', () => {
  const { engine, state, random } = make('historiacoletiva', 3);
  const turn = () => engine.holder(state), other = () => state.order.find(key => key !== turn());
  assert.equal(state.turns, 6);
  rejects(() => engine.act(state, { key: other() }, 'era', 'uma vez um lobo', env(random)), /Ainda não é a sua vez/);
  rejects(() => engine.act(state, { key: turn() }, 'oi', '', env(random)), /pelo menos 8/);
  rejects(() => engine.act(state, { key: turn() }, 'https://x.com', '@5511999999999', env(random)), /pelo menos 8/);
  for (let step = 0; step < 5; step++) engine.act(state, { key: turn() }, 'E então aconteceu algo incrível', String(step), env(random));
  assert.match(state.sentences[0].text, /\.$/);
  const ended = engine.act(state, { key: turn() }, 'E por fim todos voltaram', 'para casa', env(random)); assert.match(ended.text, /Hora de votar/); assert.equal(state.phase, 'votos');
  const author = state.sentences[0].key;
  rejects(() => engine.act(state, { key: author }, 'votar', '1', env(random)), /própria frase/);
  rejects(() => engine.act(state, { key: state.order.find(key => key !== author) }, 'votar', '99', env(random)), /1 a 6/);
  const voters = state.order.filter(key => key !== author);
  engine.act(state, { key: voters[0] }, 'votar', '1', env(random)); rejects(() => engine.act(state, { key: voters[0] }, 'votar', '3', env(random)), /já votou/);
  engine.act(state, { key: voters[1] }, 'votar', '1', env(random));
  const result = engine.act(state, { key: author }, 'votar', '2', env(random));
  assert.deepEqual(result.over.winners, [author]); assert.match(result.text, /melhor frase/); assert.match(result.text, /História completa/);
  const quiet = make('historiacoletiva', 2, 'quiet'); quiet.state.phase = 'votos'; quiet.state.sentences = [{ key: 'p0', text: 'a' }];
  assert.deepEqual(quiet.engine.tick(quiet.state, env(quiet.random)).over.winners, []);
  const slow = make('historiacoletiva', 2, 'slow'); const skipped = slow.engine.tick(slow.state, env(slow.random)); assert.match(skipped.text, /demorou/); assert.equal(slow.state.step, 1);
});

test('escape room: todos os estágios têm resposta única e certa, dicas custam tempo e a fuga perfeita dá troféu', () => {
  for (let game = 0; game < 300; game++) {
    const { state } = make('escape', 2, 'esc' + game);
    assert.equal(state.stages.length, 4);
    for (const stage of state.stages) {
      assert.ok(stage.prompt && stage.hint && stage.answers.length, stage.title);
      if (stage.title === 'Cofre de Três Dígitos' && /Pistas/.test(stage.prompt)) {
        const code = Number(stage.answers[0]), clues = stage.prompt.split('\n').slice(1);
        const holds = (n, text) => { const d = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10]; let m; if ((m = text.match(/soma dos três dígitos é (\d+)/))) return d[0] + d[1] + d[2] === Number(m[1]); if ((m = text.match(/O (primeiro|segundo|terceiro) dígito é (par|ímpar)/))) return (d[['primeiro', 'segundo', 'terceiro'].indexOf(m[1])] % 2 === 0) === (m[2] === 'par'); if ((m = text.match(/primeiro dígito é (maior|menor) que o segundo/))) return m[1] === 'maior' ? d[0] > d[1] : d[0] < d[1]; if ((m = text.match(/segundo dígito é (maior|menor) que o terceiro/))) return m[1] === 'maior' ? d[1] > d[2] : d[1] < d[2]; if ((m = text.match(/múltiplo de (\d)/))) return n % Number(m[1]) === 0; throw Error('pista desconhecida: ' + text); };
        const matches = []; for (let n = 100; n < 1000; n++) if (clues.every(clue => holds(n, clue))) matches.push(n);
        assert.deepEqual(matches, [code], 'cofre com solução única: ' + stage.prompt);
      }
      if (/Cifra/.test(stage.title)) { const shown = stage.prompt.match(/\*([A-Z]+)\*/)[1].toLowerCase(), shift = Number(stage.prompt.match(/pela (\d)ª/)[1]); assert.equal([...shown].map(l => String.fromCharCode(((l.charCodeAt(0) - 97 - shift + 26) % 26) + 97)).join(''), stage.answers[0]); }
    }
  }
  const { engine, state, random } = make('escape', 2, 'esc-play'), who = { key: 'p1', jid: 'p1@s.whatsapp.net' };
  const answerOf = () => state.stages[state.at].answers[0];
  assert.equal(engine.act(state, who, 'resposta-errada', '', env(random)).react, '❌');
  for (let i = 0; i < 4; i++) engine.act(state, who, 'errada' + i, '', env(random));
  rejects(() => engine.act(state, who, 'mais uma', '', env(random)), /errou 5 vezes/);
  const before = state.until; assert.match(engine.act(state, { key: 'p0', jid: 'p0@s.whatsapp.net' }, 'dica', '', env(random)).text, /−30s/); assert.equal(state.until, before - 30_000); assert.equal(state.hints, 1);
  let result; for (let door = 0; door < 4; door++) result = engine.act(state, { key: 'p0', jid: 'p0@s.whatsapp.net' }, answerOf().split(' ')[0], answerOf().split(' ').slice(1).join(' '), env(random));
  assert.ok(result.over, 'escapou'); assert.deepEqual(result.over.trophies, [], 'com dica não é fuga perfeita'); assert.match(result.text, /ESCAPOU/);
  const clean = make('escape', 2, 'esc-clean'); let end; for (let door = 0; door < 4; door++) { const a = clean.state.stages[clean.state.at].answers[0]; end = clean.engine.act(clean.state, { key: 'p0', jid: 'p0@s.whatsapp.net' }, a, '', env(clean.random)); }
  assert.ok(end.over.trophies.length >= 1 && end.over.trophies.every(item => item.id === 'fuga-perfeita')); assert.match(end.text, /Fuga perfeita/);
  const lost = make('escape', 2, 'esc-lost'); assert.match(lost.engine.tick(lost.state, env(lost.random)).text, /As respostas eram/);
});

test('bancos de conteúdo: sem repetição, quantidade mínima e nada de apostas', () => {
  const sizes = { TRUTHS: 55, DARES: 55, NUNCA: 55, QUEMMAIS: 45, PHRASES: 20, STORY_STARTS: 8 };
  for (const [name, min] of Object.entries(sizes)) { assert.ok(B[name].length >= min, `${name} tem ${B[name].length}`); assert.equal(new Set(B[name]).size, B[name].length, name + ' sem duplicados'); }
  assert.ok(B.IMPOSTOR_CATEGORIES.every(category => category.words.length === 10));
  assert.doesNotMatch(JSON.stringify([B.TRUTHS, B.DARES, B.NUNCA, B.QUEMMAIS]).toLowerCase(), /aposta|dinheiro|pix|cassino/);
});
