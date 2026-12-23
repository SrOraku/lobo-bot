'use strict';
process.env.LOBO_NO_ARENA_SWEEPER = '1';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, USERS } = require('./support/fun-fixture');
const { seeded } = require('../src/fun/core/random');
const { LEVELS } = require('../src/middlewares/permissions');
const { parseDuration, parseWhen } = require('../src/fun/domains/events');
const { PRESETS, DAILY_GOALS, WEEKLY_GOALS, MISSIONS } = require('../src/fun/events/catalog');

const HOUR = 3_600_000, DAY = 24 * HOUR;
const ADMIN = { level: LEVELS.GROUP_ADMIN };
const NAMES = ['ana', 'bia', 'caio', 'duda'];

function make(t, options = {}) {
  const f = createFixture(t, { random: seeded('events'), events: true, ...options });
  const plain = list => f.textOf(list).replace(/`/g, '');
  const key = who => f.fun.identity.keyOf(CHAT, USERS[who] || who);
  f.fun.store.setCooldown(CHAT, 0, 'teste');
  for (const name of NAMES) f.fun.store.remember(CHAT, key(name), USERS[name]);
  const bump = (who, metric, amount = 1) => f.fun.store.bump(CHAT, key(who), metric, amount);
  const stat = (who, metric) => f.fun.store.stat(CHAT, key(who), metric);
  const trophies = who => f.fun.cards.medalsOf(CHAT, key(who), 'trofeu').map(item => item.id).sort();
  const tokens = who => f.fun.cards.state(CHAT, key(who)).tokens;
  const events = (kind, status = null) => f.raw.prepare(`SELECT * FROM fun_events WHERE chat_jid=? ${kind ? 'AND kind=?' : ''} ${status ? "AND status='" + status + "'" : ''} ORDER BY id`).all(...[CHAT, ...(kind ? [kind] : [])]).map(row => ({ ...row, config: JSON.parse(row.config), result: row.result ? JSON.parse(row.result) : null }));
  const nameOf = k => NAMES.find(name => key(name) === k);
  return Object.assign(f, { plain, key, bump, stat, trophies, tokens, events, nameOf });
}

test('duração e data de agendamento são lidas em português e em horário de Brasília', () => {
  assert.equal(parseDuration(['3d']), 3 * DAY); assert.equal(parseDuration(['1d', '12h']), 36 * HOUR); assert.equal(parseDuration(['2', 'dias']), 2 * DAY); assert.equal(parseDuration(['90min']), 90 * 60_000);
  assert.equal(parseDuration(['logo']), null);
  const now = Date.parse('2026-12-07T15:00:00Z');
  assert.equal(parseWhen(['10/12', '20:00'], now).at, Date.parse('2026-12-10T23:00:00Z'));
  assert.equal(parseWhen(['10/12/2027', '8h30'], now).at, Date.parse('2027-12-10T11:30:00Z'));
  assert.equal(parseWhen(['01/01', '09:00'], now).at, Date.parse('2027-01-01T12:00:00Z'), 'sem ano, data passada vai para o próximo');
  assert.equal(parseWhen(['31/02', '10:00'], now), null); assert.equal(parseWhen(['10/12'], now), null);
});

test('eventos automáticos: desafio do dia, semanal, missão e temporada nascem sozinhos e são anunciados uma vez', async t => {
  const f = make(t);
  const first = await f.run('desafiododia', 'ana');
  const text = f.plain(first);
  assert.match(text, /DESAFIO DO DIA/); assert.match(text, /Novo desafio|Desafio do Dia:/); assert.match(text, /Missão Coletiva da semana/); assert.match(text, /Nova temporada/);
  assert.deepEqual(f.events().map(row => row.kind), ['desafiododia', 'desafiosemanal', 'missao', 'temporada']);
  assert.ok(f.events().every(row => row.auto === 1 && row.status === 'ativo'));
  assert.equal(first.filter(item => item.payload.text?.includes('EVENTOS DA ALCATEIA')).length, 1, 'um único anúncio para tudo');
  const again = await f.run('desafiododia', 'bia');
  assert.equal(again.filter(item => item.payload.text?.includes('EVENTOS DA ALCATEIA')).length, 0, 'sem repetir o anúncio');
  assert.equal(f.events().length, 4);
  f.advance(DAY);
  const next = f.plain(await f.run('desafiododia', 'ana'));
  assert.match(next, /Desafio do Dia:/); assert.equal(f.events('desafiododia').length, 2);
  assert.equal(f.events('desafiododia')[0].status, 'encerrado'); assert.equal(f.events('desafiosemanal').length, 1, 'a semana ainda é a mesma');
  assert.ok(DAILY_GOALS.length >= 6 && WEEKLY_GOALS.length >= 4 && MISSIONS.length >= 3);
});

test('desafio do dia: progresso real, primeira pessoa leva o troféu, todos ganham ficha e o limite diário segura o spam', async t => {
  const f = make(t);
  await f.run('desafiododia', 'ana');
  const { goal } = f.events('desafiododia')[0].config;
  assert.match(f.plain(await f.run('desafiododia', 'ana')), new RegExp(`0/${goal.target}`));
  f.bump('bia', goal.metric, goal.target - 1);
  assert.match(f.plain(await f.run('desafiododia', 'bia')), new RegExp(`${goal.target - 1}/${goal.target}`));
  f.bump('bia', goal.metric, 1);
  const done = f.plain(await f.run('desafiododia', 'bia'));
  assert.match(done, /primeira pessoa a cumprir/); assert.match(done, /Campeão do Dia/);
  assert.deepEqual(f.trophies('bia'), ['campeao-do-dia']); assert.equal(f.tokens('bia'), 2, 'troféu dá 1 ficha e o desafio outra');
  f.bump('ana', goal.metric, goal.target);
  const second = f.plain(await f.run('desafiododia', 'ana'));
  assert.match(second, /cumpriu o \*Desafio do Dia\*/); assert.deepEqual(f.trophies('ana'), []); assert.equal(f.tokens('ana'), 1);
  f.bump('bia', goal.metric, 40);
  assert.equal(f.fun.events.scoreOf(f.events('desafiododia')[0].id, f.key('bia')).points, goal.target - 1 + 1 + Math.max(0, Math.max(3, Math.ceil(goal.target / 2) + 1) - goal.target), 'o limite diário corta o excesso');
  assert.match(f.plain(await f.run('desafiododia', 'caio', ['ranking'])), /cumpriu/);
  f.advance(DAY);
  await f.run('desafiododia', 'ana');
  const closed = f.events('desafiododia')[0];
  assert.equal(closed.status, 'encerrado'); assert.equal(closed.result.completed, 2); assert.equal(closed.result.champion, f.key('bia'));
  assert.equal(f.fun.events.hall(CHAT, { limit: 5 }).filter(row => row.category === 'Desafio do Dia').length, 1);
});

test('desafio semanal e missão coletiva: meta do grupo, contribuição, troféu para quem ajudou e encerramento imediato', async t => {
  const f = make(t);
  await f.run('missaocoletiva', 'ana');
  const mission = f.events('missao')[0], { metric, target } = mission.config.shared;
  assert.ok(target >= 10); assert.match(f.plain(await f.run('missaocoletiva', 'ana')), new RegExp(`0/${target}`));
  const per = Math.floor((target - 1) / 3);
  for (const who of ['ana', 'bia', 'caio']) f.bump(who, metric, per);
  assert.match(f.plain(await f.run('missaocoletiva', 'duda')), /Quem mais ajudou/);
  for (let round = 0; round < 6 && f.events('missao')[0].status === 'ativo'; round++) { for (const who of ['ana', 'bia', 'caio']) f.bump(who, metric, 10); f.advance(DAY); }
  const announce = f.plain(await f.run('missaocoletiva', 'ana'));
  assert.equal(f.events('missao')[0].status, 'encerrado'); assert.equal(f.events('missao')[0].config.done > 0, true);
  assert.match(announce, /Missão cumprida/); assert.match(announce, /Missão Cumprida\*/, 'diz o nome do troféu');
  for (const who of ['ana', 'bia', 'caio']) { assert.ok(f.trophies(who).includes('missao-cumprida'), who); assert.equal(f.stat(who, 'missoes_cumpridas'), 1); }
  assert.ok(!f.trophies('duda').includes('missao-cumprida'), 'quem não ajudou não ganha');
  assert.match(f.plain(await f.run('desafiosemanal', 'ana')), /DESAFIO SEMANAL/);
});

test('eventolobo: só admin inicia, predefinição e duração válidas, um por vez e pódio com troféu, ficha e hall', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['iniciar', 'duelos', '2d'])), /Só admins/);
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['regras'])), /Semana dos Duelos/);
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['iniciar', 'xyz'], ADMIN)), /Escolha uma predefinição/);
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['iniciar', 'duelos', '30d'], ADMIN)), /entre 1 hora e 14 dias/);
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['iniciar', 'tudo'], ADMIN)), /Escolha uma predefinição/, 'tudo é só do festival');
  const started = f.plain(await f.run('eventolobo', 'ana', ['iniciar', 'duelos', '2d'], ADMIN));
  assert.match(started, /EVENTO COMEÇOU/); assert.match(started, /vitória na arena = 5 pts/);
  assert.equal(started.match(/Semana dos Duelos/g).length >= 1, true);
  assert.match(f.plain(await f.run('eventolobo', 'bia', ['iniciar', 'festa'], ADMIN)), /Já existe/);
  f.bump('ana', 'arena_vitorias', 3); f.bump('bia', 'arena_vitorias', 1); f.bump('caio', 'arena_partidas', 2);
  assert.equal(f.fun.events.board(CHAT, f.events('evento')[0].id).map(row => f.nameOf(row.key)).join(), 'ana,bia,caio');
  const status = f.plain(await f.run('eventolobo', 'duda'));
  assert.match(status, /Ranking/); assert.match(status, /15 pts/); assert.match(status, /Você ainda não pontuou/);
  assert.match(f.plain(await f.run('placar', 'duda', ['evento'])), /SEMANA DOS DUELOS/);
  assert.match(f.plain(await f.run('eventolobo', 'bia', ['encerrar'])), /Só admins/);
  const ended = f.plain(await f.run('eventolobo', 'ana', ['encerrar'], ADMIN));
  assert.match(ended, /ENCERRADO/); assert.match(ended, /🥇/); assert.match(ended, /15 pts/);
  assert.deepEqual(f.trophies('ana'), ['campeao-do-evento']); assert.equal(f.tokens('ana'), 3 + 1, 'ficha do pódio + ficha do troféu'); assert.equal(f.tokens('bia'), 2); assert.equal(f.tokens('caio'), 1);
  assert.equal(f.stat('ana', 'eventos_vitorias'), 1); for (const who of ['ana', 'bia', 'caio']) assert.equal(f.stat(who, 'eventos_participados'), 1);
  assert.equal(f.events('evento')[0].status, 'encerrado'); assert.equal(f.events('evento')[0].result.podium.length, 3);
  assert.match(f.plain(await f.run('halldafama', 'ana')), /Semana dos Duelos/);
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['encerrar'], ADMIN)), /Não há/);
  assert.equal(PRESETS.duelos.kind, 'evento');
});

test('sem licença ativa o varredor não anuncia nem dá o evento como encerrado; com a licença de volta, anuncia uma vez', async t => {
  const { sweepEvents } = require('../src/fun/domains/events');
  const f = make(t);
  await f.run('eventolobo', 'ana', ['iniciar', 'festa', '3h'], ADMIN);
  f.advance(4 * HOUR);
  f.fun.services.lastSock = f.sock;
  const before = f.sent.length;
  assert.equal(sweepEvents(f.fun, () => false), 0);
  assert.equal(f.sent.length, before, 'nada é enviado sem licença');
  assert.equal(sweepEvents(f.fun, () => true), 1, 'o evento continuava pendente');
  await new Promise(resolve => setImmediate(resolve));
  assert.match(f.plain(f.sent.slice(before)), /Festa da Alcateia encerrado/);
  assert.equal(sweepEvents(f.fun, () => true), 0, 'não anuncia duas vezes');
});

test('eventolobo: termina sozinho no prazo, agenda para depois, cancela e limita a quantidade por semana', async t => {
  const f = make(t);
  await f.run('eventolobo', 'ana', ['iniciar', 'festa', '3h'], ADMIN);
  f.bump('duda', 'coletivas_vitorias', 2);
  f.advance(4 * HOUR);
  const due = f.fun.events.dueAll();
  assert.equal(due.length, 1); assert.equal(due[0].chat, CHAT); assert.match(due[0].text, /Festa da Alcateia encerrado/); assert.match(due[0].text, /10 pts/);
  assert.deepEqual(f.trophies('duda'), ['campeao-do-evento']);
  assert.equal(f.fun.events.dueAll().length, 0, 'não anuncia duas vezes');

  const scheduled = f.plain(await f.run('eventolobo', 'ana', ['agendar', 'social', '10/12', '20:00', '1d'], ADMIN));
  assert.match(scheduled, /EVENTO AGENDADO/); assert.match(scheduled, /10\/12 às 20:00/);
  assert.equal(f.events('evento', 'agendado').length, 1);
  assert.match(f.plain(await f.run('calendarioeventos', 'bia')), /Alcateia Unida.*começa 10\/12 às 20:00/);
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['agendar', 'social', 'ontem'], ADMIN)), /Informe dia e hora/);
  f.advance(3 * DAY + 6 * HOUR);
  const opened = f.plain(await f.run('eventolobo', 'bia'));
  assert.match(opened, /Alcateia Unida/); assert.equal(f.events('evento', 'ativo').length, 1);
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['cancelar'], ADMIN)), /CANCELADO/);
  assert.equal(f.events('evento').at(-1).status, 'cancelado');
  for (let n = 0; n < 3; n++) { await f.run('eventolobo', 'ana', ['iniciar', 'mentes', '1h'], ADMIN); await f.run('eventolobo', 'ana', ['encerrar'], ADMIN); }
  assert.match(f.plain(await f.run('eventolobo', 'ana', ['iniciar', 'mentes', '1h'], ADMIN)), /já criou 4 eventos/);
});

test('festival e campeonato: predefinição fixa, pontuação 3/1/0 da liga e troféus exclusivos', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('festivalalcateia', 'ana', ['iniciar', '2d'], ADMIN)), /Festival da Alcateia/);
  assert.match(f.plain(await f.run('campeonatolobo', 'ana', ['iniciar'], ADMIN)), /vitória na arena = 3 pts/);
  f.bump('ana', 'arena_vitorias', 2); f.bump('bia', 'arena_vitorias', 1); f.bump('bia', 'arena_empates', 4); f.bump('caio', 'arena_derrotas', 5);
  const table = f.fun.events.board(CHAT, f.events('campeonato')[0].id);
  assert.deepEqual(table.map(row => [f.nameOf(row.key), row.points]), [['bia', 7], ['ana', 6]], 'vitória 3, empate 1, derrota 0');
  assert.equal(f.fun.events.board(CHAT, f.events('festival')[0].id).length, 2);
  await f.run('campeonatolobo', 'ana', ['encerrar'], ADMIN); await f.run('festivalalcateia', 'ana', ['encerrar'], ADMIN);
  assert.ok(f.trophies('bia').includes('campeao-do-campeonato')); assert.ok(f.trophies('ana').includes('campeao-do-festival'));
  assert.match(f.plain(await f.run('halldafama', 'ana', ['categorias'])), /Campeonato Lobo/);
  assert.match(f.plain(await f.run('halldafama', 'ana', ['campeonato'])), /Campeonato Lobo/);
});

test('temporada: pontos reais do mês, limite por tipo de ação, pódio final com troféus, ficha e hall da fama', async t => {
  const f = make(t);
  await f.run('temporada', 'ana');
  for (const [who, wins] of [['ana', 10], ['bia', 6], ['caio', 3], ['duda', 1]]) f.bump(who, 'arena_vitorias', wins);
  f.bump('ana', 'arena_vitorias', 50);
  const season = f.events('temporada')[0], rows = f.fun.events.board(CHAT, season.id);
  assert.deepEqual(rows.map(row => [f.nameOf(row.key), row.points]), [['ana', 40], ['bia', 24], ['caio', 12], ['duda', 4]], 'arena_vitorias vale 4 e para em 10 por dia');
  const view = f.plain(await f.run('temporada', 'duda'));
  assert.match(view, /Classificação/); assert.match(view, /4 pts/); assert.match(view, /Pódio final/);
  f.advance(26 * DAY);
  await f.run('temporada', 'ana');
  assert.equal(f.events('temporada')[0].status, 'encerrado'); assert.equal(f.events('temporada').length, 2, 'nova temporada abriu');
  assert.deepEqual(f.trophies('ana'), ['campeao-da-temporada']); assert.deepEqual(f.trophies('bia'), ['vice-da-temporada']); assert.deepEqual(f.trophies('caio'), ['terceiro-da-temporada']);
  assert.deepEqual(f.trophies('duda'), [], 'abaixo de 10 pontos não vai ao pódio');
  assert.equal(f.events('temporada')[0].result.podium.length, 3);
  const previous = f.plain(await f.run('temporada', 'ana', ['anterior']));
  assert.match(previous, /🥇 @5511999912345 — 40 pts/); assert.match(previous, /2026-12/);
  assert.match(f.plain(await f.run('halldafama', 'ana', ['temporada'])), /1º lugar — Temporada/);
  assert.equal(f.stat('ana', 'eventos_vitorias'), 1);
});

test('placar, recordes, premiação e calendário mostram só dados reais do grupo', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('placar', 'ana')), /Ninguém pontuou ainda|Temporada/);
  f.bump('ana', 'arena_vitorias', 7); f.bump('bia', 'coletivas_vitorias', 3); f.bump('caio', 'torneios_vencidos', 2);
  const board = f.plain(await f.run('placar', 'ana'));
  assert.match(board, /Temporada/); assert.match(board, /7 vitórias/); assert.match(board, /3 vitórias/);
  const records = f.plain(await f.run('recordesalcateia', 'ana'));
  assert.match(records, /Vitórias na arena: @5511999912345 — \*7\*/); assert.match(records, /Torneios vencidos: @5511777712345 — \*2\*/);
  assert.match(f.plain(await f.run('premiacao', 'ana', ['dar', 'ficha', 'duda'], { ...ADMIN, mention: 'duda' })), /entregou a/);
  assert.equal(f.tokens('duda'), 1);
  assert.match(f.plain(await f.run('premiacao', 'bia', ['dar', 'ficha'], { mention: 'duda' })), /Só admins/);
  assert.match(f.plain(await f.run('premiacao', 'ana', ['dar', 'trofeu', 'campeao-lendario'], { ...ADMIN, mention: 'duda' })), /Troféus que admins podem entregar/);
  assert.match(f.plain(await f.run('premiacao', 'ana', ['dar', 'trofeu', 'campeao-do-evento'], { ...ADMIN, mention: 'duda' })), /Campeão do Evento/);
  assert.match(f.plain(await f.run('premiacao', 'ana', ['dar', 'trofeu', 'campeao-do-evento'], { ...ADMIN, mention: 'duda' })), /já tem esse troféu/);
  assert.deepEqual(f.trophies('duda'), ['campeao-do-evento']);
  assert.match(f.plain(await f.run('premiacao', 'caio')), /Entregues por admins/);
  assert.match(f.plain(await f.run('calendarioeventos', 'ana')), /\*Temporada\* — termina 01\/01 às 00:00/);
});

test('torneio lendário entra no hall da fama e conta como evento disputado', async t => {
  const f = make(t);
  await f.run('torneiolendario', 'ana', [], ADMIN);
  for (const who of ['bia', 'caio', 'duda']) await f.run('torneiolendario', who, ['entrar']);
  await f.run('torneiolendario', 'ana', ['iniciar']);
  const session = () => f.raw.prepare('SELECT * FROM fun_sessions WHERE chat_jid=? ORDER BY id DESC LIMIT 1').get(CHAT);
  for (let guard = 0; guard < 40 && session().status === 'ativa'; guard++) {
    const state = JSON.parse(session().state), match = state.matches[state.m];
    await f.run('torneiolendario', f.nameOf(match.a), state.duel.answers[0].split(' '));
  }
  assert.equal(session().status, 'encerrada');
  const champion = f.nameOf(JSON.parse(session().winners)[0]);
  assert.deepEqual(f.trophies(champion), ['campeao-lendario']);
  for (const who of NAMES) assert.equal(f.stat(who, 'eventos_participados'), 1, who);
  assert.equal(f.stat(champion, 'eventos_vitorias'), 1); assert.equal(f.stat(champion, 'torneios_vencidos'), 1);
  assert.match(f.plain(await f.run('halldafama', 'ana', ['torneio lendario'])), /Campeão do Torneio Lendário/);
});

test('categoria desligada: comandos de evento recusam e nenhum evento automático nasce nem é anunciado', async t => {
  const f = make(t, { off: ['eventosalcateia'] });
  assert.match(f.plain(await f.run('desafiododia', 'ana')), /estão desativadas/);
  const other = await f.run('verdade', 'ana');
  assert.doesNotMatch(f.plain(other), /EVENTOS DA ALCATEIA/);
  assert.equal(f.events().length, 0);
  assert.equal((await f.run('placar', 'bia')).filter(item => item.payload.text?.includes('EVENTOS')).length, 0);
});

test('eventos de grupos diferentes não se misturam e os pontos respeitam o grupo de quem jogou', async t => {
  const f = make(t);
  await f.run('eventolobo', 'ana', ['iniciar', 'duelos', '1d'], ADMIN);
  const other = '120363000000000099@g.us';
  f.fun.store.remember(other, f.fun.identity.keyOf(other, USERS.ana), USERS.ana);
  f.fun.store.bump(other, f.fun.identity.keyOf(other, USERS.ana), 'arena_vitorias', 5);
  assert.equal(f.fun.events.board(CHAT, f.events('evento')[0].id).length, 0, 'ponto de outro grupo não entra aqui');
  f.bump('ana', 'arena_vitorias', 2);
  assert.equal(f.fun.events.board(CHAT, f.events('evento')[0].id)[0].points, 10);
});
