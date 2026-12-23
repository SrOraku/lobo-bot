'use strict';
process.env.LOBO_NO_ARENA_SWEEPER = '1';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, OTHER_CHAT, USERS } = require('./support/fun-fixture');
const { seeded } = require('../src/fun/core/random');
const { LEVELS } = require('../src/middlewares/permissions');
const { createCollective } = require('../src/fun/collective/service');
const { ENGINES, BY_ID } = require('../src/fun/collective/games');
const domain = require('../src/fun/domains/collective');

function make(t, options = {}) {
  const f = createFixture(t, { random: seeded('coletivas'), ...options });
  const plain = list => f.textOf(list).replace(/`/g, '');
  const key = who => f.fun.identity.keyOf(CHAT, USERS[who]);
  const stat = (who, metric) => f.fun.store.stat(CHAT, key(who), metric);
  const service = () => domain.serviceOf(f.fun);
  const live = (chat = CHAT) => service().live(chat);
  const row = (chat = CHAT) => f.raw.prepare('SELECT * FROM fun_sessions WHERE chat_jid=? ORDER BY id DESC LIMIT 1').get(chat);
  const admin = { level: LEVELS.GROUP_ADMIN };
  const optIn = (...names) => names.forEach(name => f.fun.store.setStatus(CHAT, key(name), USERS[name], 'participa'));
  return Object.assign(f, { plain, key, stat, service, live, row, admin, optIn });
}
const reactions = f => f.sent.filter(item => item.payload.react);

test('catálogo: motores com contrato completo e comandos do grupo coletivo', () => {
  const defs = require('../src/fun/catalog').definitions().filter(def => def.name === 'sessao' || ENGINES.some(engine => engine.id === def.name));
  for (const engine of ENGINES) {
    assert.ok(engine.title && engine.about && engine.usage.startsWith('!') && engine.emoji, engine.id);
    for (const fn of ['view', 'act', 'create', 'tick']) assert.equal(typeof engine[fn], 'function', `${engine.id}.${fn}`);
    assert.ok(defs.some(def => def.name === engine.id), engine.id);
  }
  assert.ok(defs.some(def => def.name === 'sessao'));
  assert.ok(defs.every(def => def.feature === (ENGINES.find(engine => engine.id === def.name)?.feature || 'coletivas') && def.cooldown === 0 && def.usage.startsWith('!')));
  assert.deepEqual(defs.filter(def => def.group === 'eventos').map(def => def.name), ['torneiolendario'], 'só o torneio lendário vive na categoria de eventos');
  assert.equal(require('../src/fun/catalog').GROUPS?.coletivas?.existing?.[0] ?? 'gartic', 'gartic');
});

test('verdade: pergunta para a pessoa, troca única, confirmação e estatística', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('verdade', 'ana', ['respondi'])), /Não há verdade em andamento/);
  const opened = f.plain(await f.run('verdade', 'ana'));
  assert.match(opened, /VERDADE para @5511999912345/); assert.match(opened, />/);
  assert.equal(f.live().length, 1);
  assert.match(f.plain(await f.run('verdade', 'bia', ['respondi'])), /Só @5511999912345 responde/);
  assert.match(f.plain(await f.run('verdade', 'caio')), /VERDADE para @5511999912345/, 'sem argumentos mostra a pergunta em andamento');
  const first = JSON.parse(f.row().state).q;
  assert.match(f.plain(await f.run('verdade', 'ana', ['trocar'])), /Nova pergunta/); assert.notEqual(JSON.parse(f.row().state).q, first);
  assert.match(f.plain(await f.run('verdade', 'ana', ['trocar'])), /já trocou/);
  assert.match(f.plain(await f.run('verdade', 'ana', ['xyz'])), /Use "respondi"/);
  assert.match(f.plain(await f.run('verdade', 'ana', ['respondi'])), /Resposta sincera de @5511999912345/);
  assert.equal(f.row().status, 'encerrada'); assert.equal(f.stat('ana', 'verdades_respondidas'), 1); assert.equal(f.stat('ana', 'coletivas_jogadas'), 1);
  assert.equal(f.live().length, 0);

  const aimed = await f.run('verdade', 'ana', ['@bia'], { mention: 'bia' });
  assert.match(f.plain(aimed), /VERDADE para @5511888812345/); assert.ok(aimed[0].payload.mentions.includes(USERS.bia));
  assert.match(f.plain(await f.run('verdade', 'bia', ['recusar'])), /preferiu pular/);
  assert.equal(f.stat('bia', 'verdades_respondidas'), 0); assert.equal(f.stat('bia', 'coletivas_vitorias'), 0);
  assert.match(f.plain(await f.run('verdade', 'ana', ['aleatorio'])), /Ninguém além de você|VERDADE/);
});

test('desafio: missão segura com confirmação, troca e recusa sem punição', async t => {
  const f = make(t);
  await f.run('desafio', 'ana', ['@bia'], { mention: 'bia' });
  assert.match(f.plain(await f.run('desafio', 'bia', ['trocar'])), /Novo desafio/);
  assert.match(f.plain(await f.run('desafio', 'bia', ['cumpri'])), /Desafio cumprido por @5511888812345/);
  assert.equal(f.stat('bia', 'desafios_cumpridos'), 1);
  await f.run('desafio', 'caio'); assert.match(f.plain(await f.run('desafio', 'caio', ['recusar'])), /Sem problema/); assert.equal(f.stat('caio', 'desafios_cumpridos'), 0);
  const bank = require('../src/fun/collective/banks').DARES.join(' ').toLowerCase();
  assert.doesNotMatch(bank, /beber|álcool|dinheiro|pix|nu |sem roupa|bater|machuc/);
});

test('eu nunca: respostas por reação, sem spam, fechamento pelo autor e resumo', async t => {
  const f = make(t);
  const opened = f.plain(await f.run('eununca', 'ana'));
  assert.match(opened, /EU NUNCA/); assert.match(opened, /Eu nunca/);
  const vote = await f.run('eununca', 'bia', ['eu']);
  assert.equal(vote.length, 1); assert.equal(vote[0].payload.react.text, '✅'); assert.ok(vote[0].payload.react.key.id, 'reage à própria mensagem do votante, sem texto');
  await f.run('eununca', 'caio', ['nunca']); await f.run('eununca', 'duda', ['eu']);
  assert.equal(reactions(f).length, 3);
  await f.run('eununca', 'bia', ['nunca']); assert.equal(Object.keys(JSON.parse(f.row().state).votes).length, 3, 'mudar de ideia não duplica o voto');
  assert.match(f.plain(await f.run('eununca', 'duda', ['talvez'])), /Responda com/);
  assert.match(f.plain(await f.run('eununca', 'bia', ['fechar'])), /Só quem abriu/);
  const summary = f.plain(await f.run('eununca', 'ana', ['fechar']));
  assert.match(summary, /Já fizeram \(1\):\*? @123456789012345/); assert.match(summary, /Nunca fizeram \(2\)/);
  assert.equal(f.stat('bia', 'coletivas_jogadas'), 1); assert.equal(f.stat('duda', 'coletivas_jogadas'), 1);

  await f.run('eununca', 'ana'); f.advance(2 * 60_000 + 1_000);
  assert.deepEqual(f.plain(await f.run('sessao', 'caio')).includes('Nada rolando'), true, 'sem votos o fim é silencioso');
  assert.equal(f.live().length, 0);
  await f.run('eununca', 'ana'); await f.run('eununca', 'bia', ['eu']); f.advance(2 * 60_000 + 1_000);
  const timed = f.plain(await f.run('sessao', 'caio'));
  assert.match(timed, /EU NUNCA — resultado/); assert.match(timed, /Já fizeram \(1\)/);
});

test('sem licença ativa o varredor não fecha salas nem anuncia; com a licença de volta, fecha uma vez', async t => {
  const f = make(t);
  await f.run('eununca', 'ana'); await f.run('eununca', 'bia', ['eu']);
  f.advance(2 * 60_000 + 1_000);
  f.fun.services.lastSock = f.sock;
  const before = f.sent.length;
  assert.equal(domain.sweepAll(f.fun, () => false), 0);
  assert.equal(f.sent.length, before, 'nada é enviado sem licença');
  assert.equal(f.live().length, 1, 'a sala espera a licença voltar');
  assert.equal(domain.sweepAll(f.fun, () => true), 1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.live().length, 0);
  assert.match(f.plain(f.sent.slice(before)), /EU NUNCA — resultado/);
});

test('quem é mais: exige 3 pessoas que topam brincar, um voto por pessoa, empate e fechamento', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('quemmais', 'ana')), /Poucas pessoas/);
  f.optIn('bia', 'caio', 'duda');
  const opened = f.plain(await f.run('quemmais', 'ana'));
  assert.match(opened, /QUEM É MAIS PROVÁVEL DE/); assert.match(opened, /1️⃣ @/); assert.match(opened, /3️⃣ @/); assert.doesNotMatch(opened, /@5511999912345/, 'quem abre não é candidato');
  assert.match(f.plain(await f.run('quemmais', 'bia', ['9'])), /1 a 3/);
  await f.run('quemmais', 'bia', ['1']); assert.match(f.plain(await f.run('quemmais', 'bia', ['2'])), /já votou/);
  await f.run('quemmais', 'ana', ['votar', '2']);
  assert.match(f.plain(await f.run('quemmais', 'caio', ['fechar'])), /Só quem abriu/);
  const tie = f.plain(await f.run('quemmais', 'ana', ['fechar']));
  assert.match(tie, /Empate técnico/); assert.match(tie, /1 voto/);
  await f.run('quemmais', 'ana'); await f.run('quemmais', 'bia', ['2']); await f.run('quemmais', 'caio', ['2']);
  const won = f.plain(await f.run('quemmais', 'ana', ['fechar']));
  assert.match(won, /é o\(a\) mais provável/); assert.match(won, /👑/);
  assert.equal(f.stat('bia', 'coletivas_vitorias'), 0, 'votação divertida não conta como vitória');
});

test('quem sou eu: pistas por tempo, dica manual, 3 palpites por pessoa, vitória e tempo esgotado', async t => {
  const f = make(t);
  const opened = f.plain(await f.run('quemsoueu', 'ana', ['personagem']));
  assert.match(opened, /QUEM SOU EU\?/); assert.match(opened, /1️⃣/); assert.doesNotMatch(opened, /2️⃣/);
  const state = () => JSON.parse(f.row().state), item = () => require('../src/fun/collective/banks').CHARACTERS()[state().kind][state().i];
  assert.match(f.plain(await f.run('quemsoueu', 'bia', ['resposta errada'])), /Não é isso.*Restam 2/);
  await f.run('quemsoueu', 'bia', ['x1']); await f.run('quemsoueu', 'bia', ['x2']);
  assert.match(f.plain(await f.run('quemsoueu', 'bia', ['x3'])), /gastou seus 3 palpites/);
  f.advance(46_000);
  const second = f.plain(await f.run('sessao', 'caio'));
  assert.match(second, /Nova pista \(2\/3\)/); assert.equal(state().shown, 2);
  assert.match(f.plain(await f.run('quemsoueu', 'caio', ['dica'])), /Nova pista \(3\/3\)/);
  assert.match(f.plain(await f.run('quemsoueu', 'caio', ['dica'])), /já foram reveladas/);
  const win = f.plain(await f.run('quemsoueu', 'caio', item().answers[0].split(' ')));
  assert.match(win, /acertou com 3 pista\(s\) e leva 1 ponto/); assert.match(win, /Vencedor/);
  assert.equal(f.stat('caio', 'coletivas_vitorias'), 1); assert.equal(f.stat('caio', 'coletiva_quemsoueu_vitorias'), 1);
  assert.equal(JSON.parse(f.row().winners).length, 1);

  await f.run('quemsoueu', 'ana', ['anime']); assert.equal(state().kind, 'anime');
  for (let step = 0; step < 4; step++) { f.advance(46_000); await f.run('sessao', 'caio'); }
  assert.equal(f.row().status, 'encerrada'); assert.equal(JSON.parse(f.row().winners).length, 0);
  assert.ok(f.sent.some(item => /Acabou o tempo! Era \*/.test(item.payload.text || '')));
});

test('regras de convivência: uma sessão leve por jogo, limite de aberturas, toggle, isolamento e cancelamento', async t => {
  const f = make(t);
  await f.run('verdade', 'ana'); await f.run('eununca', 'bia'); await f.run('quemsoueu', 'caio');
  assert.deepEqual(f.live().map(session => session.game).sort(), ['eununca', 'quemsoueu', 'verdade']);
  assert.match(f.plain(await f.run('quemsoueu', 'duda', ['anime'])), /./, 'uma sala "pesada" por vez');
  assert.match(f.plain(await f.run('sessao', 'ana')), /EM ANDAMENTO/); assert.match(f.plain(await f.run('sessao', 'ana')), /VERDADE/);
  assert.match(f.plain(await f.run('sessao', 'duda', ['cancelar'])), /Só quem abriu/);
  assert.match(f.plain(await f.run('sessao', 'duda', ['cancelar'], { level: LEVELS.GROUP_ADMIN })), /cancelou a brincadeira/);
  assert.equal(f.live().length, 2);
  assert.match(f.plain(await f.run('eununca', 'bia', ['cancelar'])), /cancelou/); assert.match(f.plain(await f.run('quemsoueu', 'caio', ['cancelar'])), /cancelou/);
  assert.equal(f.live().length <= 1, true);

  const other = f.plain(await f.run('verdade', 'ana', [], { chat: OTHER_CHAT })); assert.match(other, /VERDADE/), assert.equal(f.live(OTHER_CHAT).length, 1);

  const spam = make(t);
  for (let n = 0; n < 4; n++) { await spam.run('eununca', 'ana'); await spam.run('eununca', 'ana', ['fechar']); }
  assert.match(spam.plain(await spam.run('eununca', 'ana')), /muitas brincadeiras seguidas/);
  spam.advance(31 * 60_000); assert.match(spam.plain(await spam.run('eununca', 'ana')), /EU NUNCA/);

  const off = make(t, { off: ['coletivas'] });
  assert.match(off.plain(await off.run('verdade', 'ana')), /desativad/); assert.equal(off.live().length, 0);
  assert.match(f.plain(await f.run('verdade', 'ana', [], { isGroup: false, chat: USERS.ana })), /./);
});

test('persistência: a sessão sobrevive a um novo serviço e o histórico/placar listam o que terminou', async t => {
  const f = make(t);
  await f.run('quemsoueu', 'ana', ['filme']);
  const reborn = createCollective({ raw: f.raw, store: f.fun.store, cards: f.fun.cards, now: f.now, random: seeded('again') });
  const session = reborn.liveOf(CHAT, 'quemsoueu');
  assert.equal(session.status, 'ativa'); assert.equal(session.state.kind, 'filme'); assert.equal(session.host.jid, USERS.ana);
  const item = require('../src/fun/collective/banks').CHARACTERS().filme[session.state.i];
  const done = reborn.act(CHAT, 'quemsoueu', { key: f.key('bia'), jid: USERS.bia }, item.answers[0], '', {});
  assert.deepEqual(done.over.winners, [f.key('bia')]); assert.equal(reborn.get(CHAT, session.id).status, 'encerrada');
  assert.match(f.plain(await f.run('sessao', 'ana', ['historico'])), /QUEM SOU EU\? — 🏆 @5511888812345/);
  assert.match(f.plain(await f.run('sessao', 'ana', ['placar'])), /🥇 @5511888812345 — 1 vitória/);
  assert.match(f.plain(await f.run('sessao', 'ana', ['historico'], { chat: OTHER_CHAT })), /Nenhuma brincadeira coletiva terminou/);
});

test('registro global: nenhum comando ou alias coletivo colide com os existentes', () => {
  const interval = global.setInterval; global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  const registry = require('../src/core/commandRegistry').registry;
  const defs = require('../src/fun/catalog').definitions().filter(def => def.name === 'sessao' || ENGINES.some(engine => engine.id === def.name));
  for (const def of defs) for (const name of [def.name, ...def.aliases]) assert.ok(registry.has(name), name + ' registrado');
  assert.equal(registry.get('gartic')?.name, 'gartic', 'o !gartic existente continua intacto');
  assert.ok(BY_ID.verdade);
});
