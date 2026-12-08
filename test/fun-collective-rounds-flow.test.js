'use strict';
process.env.LOBO_NO_ARENA_SWEEPER = '1';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, USERS } = require('./support/fun-fixture');
const { seeded } = require('../src/fun/core/random');
const { LEVELS } = require('../src/middlewares/permissions');
const QUIZ = require('../src/games/quiz/catalog');

const NAMES = ['ana', 'bia', 'caio', 'duda'];

function make(t, options = {}) {
  const f = createFixture(t, { random: seeded('rounds'), ...options });
  const plain = list => f.textOf(list).replace(/`/g, '');
  const key = who => f.fun.identity.keyOf(CHAT, USERS[who] || who);
  const nameOf = k => NAMES.find(name => key(name) === k);
  const row = () => f.raw.prepare('SELECT * FROM fun_sessions WHERE chat_jid=? ORDER BY id DESC LIMIT 1').get(CHAT);
  const state = () => JSON.parse(row().state);
  const patch = change => { const data = state(); change(data); f.raw.prepare('UPDATE fun_sessions SET state=? WHERE id=?').run(JSON.stringify(data), row().id); };
  const trophies = who => f.fun.cards.medalsOf(CHAT, key(who), 'trofeu').map(item => item.id);
  const stat = (who, metric) => f.fun.store.stat(CHAT, key(who), metric);
  const reactions = () => f.sent.filter(item => item.payload.react).map(item => item.payload.react.text);
  const say = (name, who, text, extra) => f.run(name, who, text ? text.split(' ') : [], extra);
  return Object.assign(f, { plain, key, nameOf, row, state, patch, trophies, stat, reactions, say });
}

test('quiz do grupo pelos comandos: abre, erra com reação, acerta, termina e grava vitórias e participação', async t => {
  const f = make(t);
  const opened = f.plain(await f.run('quizgrupo', 'ana'));
  assert.match(opened, /QUIZ DO GRUPO #1/); assert.match(opened, /pergunta 1\/8/); assert.match(opened, /\*A\)\*/);
  const right = () => 'ABCD'[QUIZ.byId.get(f.state().ids[f.state().at]).answer], wrong = () => 'ABCD'[(QUIZ.byId.get(f.state().ids[f.state().at]).answer + 1) % 4];
  assert.equal((await f.say('quizgrupo', 'bia', wrong())).filter(item => item.payload.text).length, 0, 'erro vira só uma reação, sem texto');
  assert.deepEqual(f.reactions(), ['❌']);
  assert.match(f.plain(await f.say('quizgrupo', 'bia', right())), /já respondeu/);
  assert.match(f.plain(await f.say('quizgrupo', 'ana', 'Z')), /letra da alternativa/);
  for (let i = 0; i < 7; i++) assert.match(f.plain(await f.say('quizgrupo', 'ana', right())), /acertou/);
  const end = f.plain(await f.say('quizgrupo', 'ana', right()));
  assert.match(end, /Fim do quiz/); assert.match(end, /Vencedor/);
  assert.equal(f.row().status, 'encerrada');
  assert.equal(f.stat('ana', 'coletiva_quizgrupo_vitorias'), 1); assert.equal(f.stat('ana', 'coletivas_jogadas'), 1);
  assert.equal(f.stat('bia', 'coletivas_jogadas'), 1); assert.equal(f.stat('bia', 'coletivas_vitorias'), 0);
});

test('stop pelos comandos: respostas por vírgula, STOP e fechamento da rodada pelo tempo', async t => {
  const f = make(t);
  const opened = f.plain(await f.run('stop', 'ana'));
  assert.match(opened, /STOP \(ADEDONHA\) #1/); assert.match(opened, /Letra:/);
  const L = f.state().letter.toUpperCase(), sheet = ['ra', 'la', 'na', 'ma'].map(part => `${L}${part}${part}`).join(', ');
  assert.equal((await f.say('stop', 'bia', sheet.split(', ').slice(0, 2).join(', '))).filter(item => item.payload.text).length, 0, 'resposta parcial é só reação');
  assert.match(f.plain(await f.say('stop', 'ana', sheet)), /STOP!/);
  f.advance(20_000);
  const closed = f.plain(await f.say('stop', 'caio', 'status'));
  assert.match(closed, /Rodada 1 \(letra/); assert.match(closed, /rodada 2\/3/);
  assert.equal(f.state().round, 1);
});

test('caça ao tesouro pelos comandos: continua depois de reiniciar o serviço e entrega a vitória', async t => {
  const f = make(t);
  await f.run('cacatesouro', 'ana');
  const { x, y } = f.state().treasure, spot = (cx, cy) => `${'ABCDE'[cx]}${cy + 1}`;
  const other = [[0, 0], [4, 4], [0, 4], [4, 0], [2, 2]].find(([cx, cy]) => cx !== x || cy !== y);
  assert.match(f.plain(await f.say('cacatesouro', 'bia', spot(...other))), /cavou/);
  delete f.fun.services.collective;
  assert.match(f.plain(await f.say('cacatesouro', 'caio', spot(...other))), /já foi cavada/, 'o mapa sobreviveu à reinicialização');
  const found = f.plain(await f.say('cacatesouro', 'duda', spot(x, y)));
  assert.match(found, /TESOURO!/); assert.match(found, /Vencedor/);
  assert.equal(f.stat('duda', 'tesouros_achados'), 1); assert.equal(f.stat('duda', 'coletiva_cacatesouro_vitorias'), 1);
});

test('bingo pelos comandos: cartela por pessoa, sorteio só do autor, falso alarme e vitória com troféu', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('bingo', 'ana')), /BINGO DA ALCATEIA #1/);
  assert.match(f.plain(await f.say('bingo', 'bia', 'cartela')), /Cartela nova/);
  assert.match(f.plain(await f.say('bingo', 'caio', 'sortear')), /Só quem abriu/);
  assert.match(f.plain(await f.say('bingo', 'bia', 'bingo')), /Falso alarme/);
  assert.match(f.plain(await f.say('bingo', 'bia', 'bingo')), /cedo demais/);
  assert.match(f.plain(await f.say('bingo', 'ana', 'sortear 3')), /Sorteados/);
  assert.equal(f.state().drawn.length, 3);
  f.advance(46_000);
  assert.match(f.plain(await f.say('bingo', 'ana', 'cartela')), /Sua cartela/);
  assert.equal(f.state().drawn.length, 6, 'o sorteio automático aconteceu quando o prazo venceu');
  f.patch(state => { state.drawn = [0, 1, 2, 3, 4].map(index => state.cards[Object.keys(state.cards)[0]][index]); });
  const win = f.plain(await f.say('bingo', 'ana', 'bingo'));
  assert.match(win, /BINGO!/); assert.match(win, /Bingo da Alcateia/);
  assert.deepEqual(f.trophies('ana'), ['bingo-da-alcateia']); assert.equal(f.stat('ana', 'bingos'), 1);
  assert.equal(f.stat('bia', 'coletivas_jogadas'), 1);
});

test('olimpíadas pelos comandos: medalhas por reação, quadro e pódio com troféu', async t => {
  const f = make(t);
  await f.run('olimpiadas', 'ana');
  for (let event = 0; event < 4; event++) {
    const answer = f.state().cur.answers[0];
    await f.say('olimpiadas', 'ana', answer); await f.say('olimpiadas', 'bia', answer);
    const out = f.plain(await f.say('olimpiadas', 'caio', answer));
    assert.match(out, new RegExp(`Prova ${event + 1}`));
    if (event === 3) { assert.match(out, /Quadro final/); assert.match(out, /Vencedor/); }
  }
  assert.deepEqual(f.reactions().slice(0, 2), ['🥇', '🥈']);
  assert.deepEqual(f.trophies('ana'), ['olimpico']); assert.deepEqual(f.trophies('bia'), ['olimpico']); assert.deepEqual(f.trophies('caio'), ['olimpico']);
  assert.equal(f.stat('ana', 'coletiva_olimpiadas_vitorias'), 1);
});

test('torneio pelos comandos: sala, chave, só duelistas respondem e o campeão ganha o troféu', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('torneio', 'ana')), /Sala aberta/);
  for (const who of ['bia', 'caio']) await f.run('torneio', who, ['entrar']);
  assert.match(f.plain(await f.run('torneio', 'ana', ['iniciar'])), /Faltam jogadores.*pelo menos 4/);
  await f.run('torneio', 'duda', ['entrar']);
  const started = f.plain(await f.run('torneio', 'ana', ['iniciar']));
  assert.match(started, /TORNEIO DA ALCATEIA[\s\S]*#1/); assert.match(started, /Semifinal/); assert.match(started, /Duelo agora/);
  const state = f.state(), match = state.matches[state.m], outsider = NAMES.find(name => ![f.nameOf(match.a), f.nameOf(match.b)].includes(name));
  assert.match(f.plain(await f.say('torneio', outsider, 'qualquer coisa')), /Agora duelam/);
  let guard = 0, last = '';
  while (f.row().status === 'ativa' && guard++ < 30) {
    const now = f.state(), current = now.matches[now.m];
    last = f.plain(await f.say('torneio', f.nameOf(current.a), now.duel.answers[0]));
  }
  assert.equal(f.row().status, 'encerrada'); assert.match(last, /grande campeão/);
  const champion = f.nameOf(JSON.parse(f.row().winners)[0]);
  assert.deepEqual(f.trophies(champion), ['campeao-do-torneio']); assert.equal(f.stat(champion, 'torneios_vencidos'), 1);
});

test('torneio lendário: só admin abre e a categoria de eventos o desliga sem afetar o torneio comum', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('torneiolendario', 'ana')), /Só admins abrem/);
  assert.match(f.plain(await f.run('torneiolendario', 'bia', [], { level: LEVELS.GROUP_ADMIN })), /Sala aberta/);
  for (const who of ['ana', 'caio', 'duda']) await f.run('torneiolendario', who, ['entrar']);
  assert.match(f.plain(await f.run('torneiolendario', 'bia', ['iniciar'])), /TORNEIO LENDÁRIO #1/);
  const off = make(t, { off: ['eventosalcateia'] });
  assert.doesNotMatch(off.plain(await off.run('torneiolendario', 'bia', [], { level: LEVELS.GROUP_ADMIN })), /Sala aberta/);
  assert.match(off.plain(await off.run('torneio', 'bia')), /Sala aberta/);
});

test('enigma pelos comandos: dica sob demanda, resposta com acento e ranking final', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('enigma', 'ana')), /ENIGMA #1/);
  assert.match(f.plain(await f.say('enigma', 'bia', 'dica')), /letra/);
  for (let round = 0; round < 5; round++) {
    const charada = require('../src/games/banks/charadas')[f.state().ids[f.state().at]];
    const out = f.plain(await f.say('enigma', round % 2 ? 'bia' : 'ana', charada.answers[0].toUpperCase()));
    assert.match(out, /decifrou/);
  }
  assert.equal(f.row().status, 'encerrada'); assert.equal(f.stat('ana', 'coletivas_jogadas'), 1);
});
