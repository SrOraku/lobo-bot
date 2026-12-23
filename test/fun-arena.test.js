'use strict';
process.env.LOBO_NO_ARENA_SWEEPER = '1';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, OTHER_CHAT, USERS } = require('./support/fun-fixture');
const { seeded } = require('../src/fun/core/random');
const { MASTER } = require('../src/fun/core/guard');
const { createArena } = require('../src/fun/arena/service');
const { ENGINES, BY_ID } = require('../src/fun/arena/engines');
const arenaDomain = require('../src/fun/domains/arena');

const synthetic = n => `55119000000${String(n).padStart(2, '0')}@s.whatsapp.net`;

function make(t, options = {}) {
  const f = createFixture(t, { random: seeded('arena'), ...options });
  const plain = list => f.textOf(list).replace(/`/g, '');
  const dms = who => f.sent.filter(item => item.jid === USERS[who]).map(item => item.payload.text);
  const invite = (game, a = 'ana', b = 'bia', extra = {}) => f.run(game, a, ['@' + b], { mention: b, ...extra });
  const start = async (game, a = 'ana', b = 'bia') => { await invite(game, a, b); return plain((await f.run('aceitar', b)).filter(item => item.jid === CHAT)); };
  const row = (id = null, chat = CHAT) => (id ? f.raw.prepare('SELECT * FROM fun_matches WHERE chat_jid=? AND id=?').get(chat, id) : f.raw.prepare('SELECT * FROM fun_matches WHERE chat_jid=? ORDER BY id DESC LIMIT 1').get(chat));
  const arena = () => arenaDomain.serviceOf(f.fun);
  return Object.assign(f, { plain, dms, invite, start, row, arena });
}

test('catálogo: 16 jogos + 5 comandos gerais, todos da arena, sem cooldown, ligados ao toggle multiplayer', () => {
  const defs = require('../src/fun/catalog').definitions().filter(def => def.group === 'arena');
  assert.equal(defs.length, 21);
  assert.deepEqual(ENGINES.map(engine => engine.id).filter(id => !defs.some(def => def.name === id)), []);
  assert.ok(defs.every(def => def.feature === 'multiplayer' && def.cooldown === 0 && def.description && def.usage.startsWith('!')));
  assert.ok(defs.filter(def => ENGINES.some(engine => engine.id === def.name) && def.name !== 'pedrapapeltesoura').every(def => def.groupOnly));
  for (const alias of ['connect4', 'ligue4', 'mesa', 'minhamao']) assert.ok(defs.some(def => def.aliases.includes(alias)), alias);
});

test('registro global: nenhum comando ou alias da arena colide com os existentes e os nomes com espaço são normalizados', () => {
  const interval = global.setInterval; global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  const defs = require('../src/fun/catalog').definitions().filter(def => def.group === 'arena');
  const registry = require('../src/core/commandRegistry').registry;
  for (const def of defs) for (const name of [def.name, ...def.aliases]) assert.ok(registry.has(name), `${name} está registrado`);
  const owners = new Map();
  for (const def of defs) for (const name of [def.name, ...def.aliases]) { assert.ok(!owners.has(name), 'duplicado na arena: ' + name); owners.set(name, def.name); }
  assert.equal(registry.get('ppt')?.name, 'ppt', 'o !ppt solo continua sendo o minijogo contra o bot');
  assert.equal(registry.get('jokenpo')?.name, 'ppt');
  const { resolveInput } = require('../src/commands/shortcuts');
  const exists = name => registry.has(name);
  const spaced = { 'jogo da velha': 'jogodavelha', 'conecte 4': 'conecte4', 'pedra papel tesoura': 'pedrapapeltesoura', 'batalha naval': 'batalhanaval', 'batalha de memes': 'batalhadememes', 'duelo matemático': 'duelomatematico', 'duelo de emojis': 'duelodeemojis', 'duelo de charadas': 'duelodecharadas', 'duelo de palavras': 'duelodepalavras', 'corrida de lobos': 'corridadelobos', 'corrida de carros': 'corridadecarros' };
  for (const [typed, expected] of Object.entries(spaced)) {
    const [first, ...rest] = typed.split(' '), out = resolveInput(first, [...rest, '@alguem'], exists);
    assert.equal(out.command, expected, typed); assert.deepEqual(out.args, ['@alguem'], typed);
    assert.ok(exists(out.command), expected);
  }
});

test('convite → !aceitar → jogadas por turno → vitória, com placar, histórico e estatísticas', async t => {
  const f = make(t);
  const sentInvite = await f.invite('jogodavelha');
  assert.match(f.plain(sentInvite), /DESAFIO: JOGO DA[\s*]+VELHA/); assert.match(f.plain(sentInvite), /!aceitar/);
  assert.deepEqual(sentInvite[0].payload.mentions.sort(), [USERS.ana, USERS.bia].sort());
  assert.equal(f.row(), undefined, 'convite não cria partida');
  assert.match(f.plain(await f.run('jogodavelha', 'bia', ['5'])), /não está em nenhuma partida/);
  assert.match(f.plain(await f.run('aceitar', 'caio')), /./, 'quem não foi convidado recebe resposta');
  assert.equal(f.row(), undefined);

  const opening = f.plain(await f.run('aceitar', 'bia'));
  assert.match(opening, /JOGO DA VELHA #1/); assert.match(opening, /Vez de @5511999912345/); assert.match(opening, /Como jogar/);
  assert.equal(f.row().status, 'ativa'); assert.equal(f.row().p0_jid, USERS.ana); assert.equal(f.row().p1_jid, USERS.bia);
  assert.match(f.plain(await f.run('aceitar', 'bia')), /./); assert.equal(f.raw.prepare('SELECT count(*) n FROM fun_matches').get().n, 1, '!aceitar repetido não duplica a partida');

  assert.match(f.plain(await f.run('jogodavelha', 'bia', ['1'])), /Ainda não é a sua vez/);
  assert.match(f.plain(await f.run('jogodavelha', 'caio', ['1'])), /não está em nenhuma partida/);
  assert.match(f.plain(await f.run('jogodavelha', 'ana', ['10'])), /1 a 9/);
  assert.equal(f.row().turns, 0, 'jogada recusada não consome o turno');
  for (const [who, cell] of [['ana', '1'], ['bia', '4'], ['ana', '2'], ['bia', '5']]) await f.run('jogodavelha', who, [cell]);
  assert.match(f.plain(await f.run('jogodavelha', 'ana', ['4'])), /ocupada/);
  const end = f.plain(await f.run('jogodavelha', 'ana', ['3']));
  assert.match(end, /Vitória de @5511999912345/); assert.match(end, /três em linha/);
  const done = f.row(); assert.equal(done.status, 'encerrada'); assert.equal(done.winner, 0); assert.equal(done.result, 'vitoria'); assert.equal(done.turns, 5);
  assert.match(f.plain(await f.run('jogodavelha', 'ana', ['6'])), /não está em nenhuma partida/);

  const stat = (who, metric) => f.fun.store.stat(CHAT, f.fun.identity.keyOf(CHAT, USERS[who]), metric);
  assert.equal(stat('ana', 'arena_vitorias'), 1); assert.equal(stat('bia', 'arena_derrotas'), 1); assert.equal(stat('ana', 'arena_partidas'), 1);
  const history = f.plain(await f.run('partidas', 'ana'));
  assert.match(history, /#1/); assert.match(history, /vitória/); assert.match(history, /JOGO DA VELHA/);
  assert.match(f.plain(await f.run('partidas', 'bia')), /derrota/);
  assert.match(f.plain(await f.run('partidas', 'caio')), /ainda não terminou/);
  const board = f.plain(await f.run('placararena', 'ana'));
  assert.match(board, /🥇 @5511999912345 — 1V 0E 0D/); assert.match(board, /@5511888812345 — 0V 0E 1D/);
  assert.match(f.plain(await f.run('placararena', 'ana', ['xadrez'])), /Ainda não há partidas/);
  assert.match(f.plain(await f.run('placararena', 'ana', ['inexistente'])), /Jogo desconhecido/);
  assert.match(f.plain(await f.run('partida', 'ana')), /Nenhuma partida em andamento/);

  assert.match(f.plain(await f.run('partidas', 'ana', [], { chat: OTHER_CHAT })), /ainda não terminou/, 'histórico é isolado por grupo');
});

test('empate e vitória do segundo jogador são registrados; confronto direto aparece a partir da segunda partida', async t => {
  const f = make(t);
  for (let game = 0; game < 2; game++) {
    await f.start('jogodavelha');
    const moves = game === 0 ? [['ana', '1'], ['bia', '2'], ['ana', '3'], ['bia', '5'], ['ana', '4'], ['bia', '6'], ['ana', '8'], ['bia', '7'], ['ana', '9']] : [['ana', '1'], ['bia', '5'], ['ana', '2'], ['bia', '4'], ['ana', '9'], ['bia', '6']];
    let out = [];
    for (const [who, cell] of moves) out = await f.run('jogodavelha', who, [cell]);
    if (game === 0) { assert.match(f.plain(out), /Empate/); assert.equal(f.row().winner, null); assert.equal(f.row().result, 'empate'); }
    else { const text = f.plain(out); assert.match(text, /Vitória de @5511888812345/); assert.match(text, /Confronto direto: @5511999912345 0 × 1 @5511888812345 \(1 empate\)/); }
  }
  const duel = f.arena().headToHead(CHAT, f.fun.identity.keyOf(CHAT, USERS.ana), f.fun.identity.keyOf(CHAT, USERS.bia));
  assert.deepEqual(duel, { a: 0, b: 1, draws: 1 });
});

test('regras de convivência: sem marcar, a si mesmo, convite recusado/expirado, ocupados, pendências e spam', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('jogodavelha', 'ana')), /Marque alguém/);
  assert.equal(f.raw.prepare('SELECT count(*) n FROM fun_proposals').get().n, 0);
  assert.match(f.plain(await f.invite('jogodavelha', 'ana', 'ana')), /outra pessoa/); assert.equal(f.raw.prepare('SELECT count(*) n FROM fun_proposals').get().n, 0);
  await f.invite('xadrez'); assert.match(f.plain(await f.run('recusar', 'bia')), /DESAFIO RECUSADO/); assert.match(f.plain(await f.run('aceitar', 'bia')), /./); assert.equal(f.row(), undefined);
  await f.invite('xadrez'); f.advance(6 * 60_000); f.plain(await f.run('aceitar', 'bia')); assert.equal(f.row(), undefined, 'convite vence em 5 minutos');

  await f.start('damas');
  assert.match(f.plain(await f.invite('jogodavelha', 'caio', 'ana')), /já está em uma partida/);
  assert.match(f.plain(await f.invite('jogodavelha', 'ana', 'caio')), /Você está em uma partida de damas/);
  assert.match(f.plain(await f.run('jogodavelha', 'ana', ['5'])), /partida de damas/, 'cada partida só aceita o comando do seu jogo');
  assert.match(f.plain(await f.run('jogodavelha', 'ana')), /partida de damas/);

  // dois convites para a mesma pessoa: só um vira partida
  await f.invite('conecte4', 'caio', 'duda'); await f.invite('jogodavelha', 'caio', 'duda');
  assert.match(f.plain(await f.run('aceitar', 'duda')), /CONECTE 4|JOGO DA VELHA/);
  assert.match(f.plain(await f.run('aceitar', 'duda')), /.|já está/);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM fun_matches WHERE status='ativa'").get().n, 2);

  const spam = make(t);
  for (let n = 1; n <= 6; n++) { const out = await spam.run('jogodavelha', 'ana', ['@x'], { mention: synthetic(n) }); assert.match(spam.plain(out), /DESAFIO/, 'convite ' + n); }
  assert.match(spam.plain(await spam.run('jogodavelha', 'ana', ['@x'], { mention: synthetic(7) })), /Muitos convites seguidos/);
  spam.advance(11 * 60_000);
  assert.match(spam.plain(await spam.run('jogodavelha', 'ana', ['@x'], { mention: synthetic(8) })), /DESAFIO/, 'depois da janela volta a convidar');

  const crowd = make(t);
  for (const who of ['ana', 'bia', 'duda']) await crowd.invite('jogodavelha', who, 'caio');
  assert.match(crowd.plain(await crowd.run('jogodavelha', synthetic(9), ['@x'], { mention: 'caio' })), /pedidos demais/);
});

test('desistência encerra com vitória do outro e entra no histórico; quem não joga não consegue desistir', async t => {
  const f = make(t);
  await f.start('conecte4');
  assert.match(f.plain(await f.run('desistir', 'caio')), /não está em nenhuma partida/);
  const out = f.plain(await f.run('desistir', 'ana'));
  assert.match(out, /@5511999912345 desistiu/); assert.match(out, /Vitória de @5511888812345/);
  assert.equal(f.row().result, 'desistencia'); assert.equal(f.row().winner, 1);
  assert.match(f.plain(await f.run('partidas', 'ana')), /derrota \(desistência\)/);
  assert.match(f.plain(await f.run('desistir', 'ana')), /não está em nenhuma partida/);
  assert.equal(f.fun.store.stat(CHAT, f.fun.identity.keyOf(CHAT, USERS.bia), 'arena_vitorias'), 1);
});

test('tempo limite: o varredor anuncia, o adversário vence, jogar tarde não ressuscita a partida', async t => {
  const f = make(t);
  await f.start('jogodavelha');
  await f.run('jogodavelha', 'ana', ['5']);
  f.advance(BY_ID.jogodavelha.limit + 1_000);
  const sweep = f.plain(await f.run('partida', 'caio'));
  assert.match(sweep, /TEMPO ESGOTADO/); assert.match(sweep, /Vitória de @5511999912345/); assert.match(sweep, /tempo esgotado/);
  assert.equal(f.row().status, 'encerrada'); assert.equal(f.row().result, 'tempo'); assert.equal(f.row().winner, 0);
  assert.match(f.plain(await f.run('partidas', 'bia')), /derrota \(tempo\)/);

  // Corrida de tempo dentro da própria jogada: o encerramento precisa ser gravado mesmo com o aviso lançado.
  await f.start('jogodavelha', 'caio', 'duda');
  const service = f.arena(), key = f.fun.identity.keyOf(CHAT, USERS.caio);
  f.advance(BY_ID.jogodavelha.limit + 1_000);
  assert.throws(() => service.play(CHAT, key, '5', 'jogodavelha'), error => error.code === 'FUN_ARENA_TIMEOUT' && /O tempo da partida #2 acabou/.test(error.message));
  assert.equal(f.row().status, 'encerrada', 'o encerramento por tempo não é desfeito pelo erro'); assert.equal(f.row().result, 'tempo'); assert.equal(f.row().winner, 1);

  // Varredor global de vários grupos
  await f.start('jogodavelha', 'ana', 'bia'); await f.run('jogodavelha', 'ana', ['@x'], { chat: OTHER_CHAT, mention: 'bia' }); await f.run('aceitar', 'bia', [], { chat: OTHER_CHAT });
  f.advance(BY_ID.jogodavelha.limit + 1_000);
  const due = service.expireDue();
  assert.equal(due.length, 2); assert.deepEqual(due.map(item => item.match.chat).sort(), [CHAT, OTHER_CHAT].sort());
  assert.deepEqual(service.expireDue(), [], 'nada é encerrado duas vezes');
  assert.equal(f.raw.prepare("SELECT count(*) n FROM fun_matches WHERE status='ativa'").get().n, 0);
  assert.equal(f.fun.store.stat(CHAT, f.fun.identity.keyOf(CHAT, USERS.ana), 'arena_partidas'), 2, 'cada partida conta uma vez');
});

test('sem licença ativa o varredor não encerra partidas por tempo nem anuncia; com a licença de volta, encerra uma vez', async t => {
  const f = make(t);
  await f.start('jogodavelha');
  f.advance(BY_ID.jogodavelha.limit + 1_000);
  f.fun.services.lastSock = f.sock;
  const before = f.sent.length;
  assert.equal(arenaDomain.sweepAll(f.fun, () => false), 0);
  assert.equal(f.sent.length, before, 'nada é enviado sem licença');
  assert.equal(f.row().status, 'ativa', 'a partida espera a licença voltar');
  assert.equal(arenaDomain.sweepAll(f.fun, () => true), 1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.row().status, 'encerrada');
  assert.ok(f.sent.length > before, 'o encerramento é anunciado');
});

test('mão secreta: vai para o privado de cada jogador, nunca para o grupo, e !mao reenvia', async t => {
  const f = make(t);
  const opening = await f.start('uno');
  assert.doesNotMatch(opening, /Sua mão/); assert.match(opening, /!mao/);
  const ana = f.dms('ana'), bia = f.dms('bia');
  assert.equal(ana.length, 1); assert.equal(bia.length, 1); assert.match(ana[0], /Sua mão/); assert.notEqual(ana[0], bia[0], 'cada um recebe a própria mão');
  assert.ok(f.sent.filter(item => item.jid === CHAT).every(item => !/Sua mão/.test(item.payload.text)), 'o grupo nunca vê a mão');
  assert.match(f.plain(await f.run('mao', 'ana')), /Enviei no seu privado/); assert.equal(f.dms('ana').length, 2);
  assert.match(f.plain(await f.run('mao', 'caio')), /não está em uma partida/);
  const viaDm = await f.run('mao', 'bia', [], { chat: USERS.bia, isGroup: false }); assert.equal(viaDm.length, 1); assert.equal(viaDm[0].jid, USERS.bia); assert.equal(f.dms('bia').length, 2, '!mao funciona direto no privado');

  const first = f.row(), state = JSON.parse(first.state), seat = state.turn;
  const who = seat === 0 ? 'ana' : 'bia', hand = state.hands[seat];
  const card = hand.findIndex(item => BY_ID.uno.canPlay(item, state));
  const before = f.dms(who).length;
  const out = f.plain(await f.run('uno', who, [card < 0 ? 'comprar' : (hand[card][0] === 'W' ? `${card + 1} azul` : String(card + 1))]));
  assert.ok(f.row().turns === 1 && /UNO DA ALCATEIA #1/.test(out)); assert.ok(f.dms(who).length >= before, 'quem comprou recebe a mão nova');
  assert.doesNotMatch(out, /Sua mão/);

  const lonely = make(t); await lonely.start('jogodavelha');
  assert.match(lonely.plain(await lonely.run('mao', 'ana')), /não tem mão secreta/);
});

test('batalha naval e dominó: frota e mão chegam por DM e o tabuleiro público esconde os navios', async t => {
  const f = make(t);
  const opening = await f.start('batalhanaval');
  assert.match(f.dms('ana')[0], /Sua frota/); assert.match(f.dms('bia')[0], /Sua frota/); assert.doesNotMatch(opening, /Sua frota/); assert.doesNotMatch(opening, /^\s*[A-H] .*🚢/m, 'nenhuma linha do tabuleiro público mostra navios');
  const state = JSON.parse(f.row().state), target = state.fleets[1].grid.findIndex(id => id < 0), name = 'abcdefgh'[Math.floor(target / 8)] + (target % 8 + 1);
  assert.match(f.plain(await f.run('batalhanaval', 'ana', [name])), /água/);
  assert.match(f.plain(await f.run('batalhanaval', 'ana', [name])), /Ainda não é a sua vez/);
  await f.run('desistir', 'ana');
  const dom = make(t); const text = await dom.start('domino');
  assert.match(dom.dms('ana')[0], /Sua mão/); assert.doesNotMatch(text, /Sua mão/);
});

test('pedra, papel e tesoura: escolha só no privado, resultado no grupo, melhor de três', async t => {
  const f = make(t);
  await f.start('pedrapapeltesoura');
  assert.match(f.dms('ana')[0], /pedra/i);
  assert.match(f.plain(await f.run('pedrapapeltesoura', 'ana', ['pedra'])), /secretas/, 'escolher no grupo é recusado para não vazar');
  assert.match(f.plain(await f.run('pedrapapeltesoura', 'caio', ['pedra'], { chat: USERS.caio, isGroup: false })), /Não encontrei uma partida/);

  const dmAna = (choice) => f.run('pedrapapeltesoura', 'ana', [choice], { chat: USERS.ana, isGroup: false });
  const dmBia = (choice) => f.run('pedrapapeltesoura', 'bia', [choice], { chat: USERS.bia, isGroup: false });
  assert.match(f.plain(await dmAna('lagarto')), /pedra, papel/);
  const first = await dmAna('pedra');
  assert.equal(first[0].jid, USERS.ana); assert.match(first[0].payload.text, /em segredo/);
  const publicAfterFirst = first.filter(item => item.jid === CHAT).map(item => item.payload.text).join('\n');
  const body = publicAfterFirst.replace(/[\s*`]+/g, ' ').replace('✊ PEDRA, PAPEL E TESOURA #1', '');
  assert.match(body, /@5511999912345 ✅ escolheu/); assert.match(body, /@5511888812345 ⏳ pensando/);
  assert.doesNotMatch(body, /pedra|papel|tesoura|✊|✋|✌/i, 'o grupo vê quem escolheu, nunca o quê');
  assert.match(f.plain(await dmAna('papel')), /já escolheu/);
  const reveal = await dmBia('tesoura');
  const group = reveal.filter(item => item.jid === CHAT).map(item => item.payload.text).join('\n');
  assert.match(group, /ponto de @5511999912345/); assert.match(group.replace(/`/g, ''), /@5511999912345 1 × 0 @5511888812345/);
  await dmAna('pedra'); const final = await dmBia('tesoura');
  const ending = final.filter(item => item.jid === CHAT).map(item => item.payload.text).join('\n');
  assert.match(ending, /Vitória de @5511999912345/); assert.equal(f.row().status, 'encerrada'); assert.equal(f.row().winner, 0);
  assert.match(f.plain(await dmAna('pedra')), /Não encontrei uma partida/);
});

test('batalha de memes: legendas dos dois, votos de quem assiste e fechamento por votos ou por tempo', async t => {
  const f = make(t);
  await f.start('batalhadememes');
  assert.match(f.plain(await f.run('batalhadememes', 'caio', ['votar', '1'])), /Não há batalha de memes aberta/, 'ainda não é hora de votar');
  assert.match(f.plain(await f.run('batalhadememes', 'ana', ['Quando o Wi-Fi volta'])), /legenda/);
  assert.match(f.plain(await f.run('batalhadememes', 'ana', ['outra'])), /já enviou/);
  assert.match(f.plain(await f.run('batalhadememes', 'bia', ['Eu quando a pizza chega'])), /Hora de votar/);
  assert.match(f.plain(await f.run('batalhadememes', 'ana', ['votar', '1'])), /./, 'jogador não vota na própria batalha');
  assert.equal(JSON.parse(f.row().state).votes && Object.keys(JSON.parse(f.row().state).votes).length, 0);
  assert.match(f.plain(await f.run('batalhadememes', 'caio', ['votar', 'talvez'])), /Vote em 1 ou 2/);
  assert.match(f.plain(await f.run('batalhadememes', 'caio', ['votar', '2'])), /Voto registrado/);
  assert.match(f.plain(await f.run('batalhadememes', 'caio', ['votar', '1'])), /já votou/);
  await f.run('batalhadememes', 'duda', ['votar', '2']);
  const ending = f.plain(await f.run('batalhadememes', synthetic(3), ['votar', '2']));
  assert.match(ending, /Vitória de @5511888812345/); assert.equal(f.row().status, 'encerrada'); assert.equal(f.row().winner, 1);

  const byTime = make(t); await byTime.start('batalhadememes');
  await byTime.run('batalhadememes', 'ana', ['Primeira legenda']); await byTime.run('batalhadememes', 'bia', ['Segunda legenda']); await byTime.run('batalhadememes', 'caio', ['votar', '1']);
  byTime.advance(BY_ID.batalhadememes.limit({ phase: 'votos' }) + 1_000);
  const closed = byTime.plain(await byTime.run('partida', 'caio'));
  assert.match(closed, /TEMPO ESGOTADO/); assert.match(closed, /Vitória de @5511999912345/); assert.equal(byTime.row().winner, 0);
});

test('toggle multiplayer e mestre: admin liga/desliga e nada é criado enquanto desligado', async t => {
  for (const feature of ['multiplayer', MASTER]) {
    const off = make(t, { off: [feature] });
    assert.match(off.plain(await off.invite('jogodavelha')), /desativad/);
    assert.deepEqual(await off.invite('jogodavelha'), [], 'o aviso aparece só uma vez');
    assert.equal(off.raw.prepare('SELECT count(*) n FROM fun_proposals').get().n, 0, feature);
  }
  const on = make(t);
  assert.match(on.plain(await on.invite('jogodavelha')), /DESAFIO/);
});

test('limites: no máximo 8 partidas por grupo, grupos isolados e uma partida por jogador', async t => {
  const f = make(t);
  const arena = f.arena();
  for (let n = 0; n < arena.MAX_ACTIVE_PER_CHAT; n++) arena.create(CHAT, 'jogodavelha', { key: `k${2 * n}`, jid: synthetic(2 * n) }, { key: `k${2 * n + 1}`, jid: synthetic(2 * n + 1) });
  assert.match(f.plain(await f.run('partida', 'ana')), /PARTIDAS EM ANDAMENTO/);
  assert.match(f.plain(await f.run('partida', 'ana', ['3'])), /JOGO DA VELHA #3/); assert.match(f.plain(await f.run('partida', 'ana', ['99'])), /Não há partida ativa #99/);
  await f.invite('jogodavelha'); assert.match(f.plain(await f.run('aceitar', 'bia')), /arena deste grupo está cheia/);
  assert.equal(arena.activeIn(CHAT).length, 8);
  const other = f.plain(await f.run('jogodavelha', 'ana', ['@x'], { chat: OTHER_CHAT, mention: 'bia' }));
  assert.match(other, /DESAFIO/); assert.match(f.plain(await f.run('aceitar', 'bia', [], { chat: OTHER_CHAT })), /JOGO DA VELHA #9/);
  assert.equal(arena.activeIn(OTHER_CHAT).length, 1);
  assert.throws(() => arena.create(CHAT, 'jogodavelha', { key: 'k0', jid: synthetic(0) }, { key: 'zz', jid: synthetic(40) }), /já está em uma partida/);
  assert.throws(() => arena.create(OTHER_CHAT, 'jogodavelha', { key: 'a', jid: 'a' }, { key: 'a', jid: 'a' }), /outra pessoa/);
  assert.throws(() => arena.create(OTHER_CHAT, 'inexistente', { key: 'a', jid: 'a' }, { key: 'b', jid: 'b' }), /não existe na arena/);
});

test('persistência: a partida sobrevive a um novo serviço (reinício do bot) e continua do mesmo ponto', async t => {
  const f = make(t);
  await f.start('conecte4');
  await f.run('conecte4', 'ana', ['4']); await f.run('conecte4', 'bia', ['4']);
  const reborn = createArena({ raw: f.raw, store: f.fun.store, now: f.now, random: seeded('again') });
  const match = reborn.activeFor(CHAT, f.fun.identity.keyOf(CHAT, USERS.ana));
  assert.equal(match.game, 'conecte4'); assert.equal(match.turns, 2); assert.equal(match.state.grid[5][3], 0); assert.equal(match.state.grid[4][3], 1);
  const out = reborn.play(CHAT, f.fun.identity.keyOf(CHAT, USERS.ana), '4', 'conecte4');
  assert.equal(out.match.turns, 3); assert.match(out.text, /./);
  assert.match(f.plain(await f.run('partida', 'ana')), /CONECTE 4 #1/);
});

test('todos os 16 jogos abrem pela arena, mostram regras e podem ser abandonados', async t => {
  const f = make(t);
  for (const engine of ENGINES) {
    const opening = await f.start(engine.id);
    assert.ok(opening.replace(/[\s*]+/g, ' ').includes(engine.title), engine.id);
    assert.match(opening, /Como jogar/, engine.id); assert.match(opening, /Vez de|Valendo para os dois|Escolhas secretas/, engine.id);
    assert.equal(f.row().game, engine.id); assert.match(f.plain(await f.run('partida', 'bia')), new RegExp(engine.title.split(' ')[0]), engine.id);
    assert.match(f.plain(await f.run('desistir', 'bia')), /desistiu/, engine.id);
    f.advance(11 * 60_000);
  }
  assert.equal(f.raw.prepare("SELECT count(*) n FROM fun_matches WHERE status='encerrada'").get().n, 16);
  assert.match(f.plain(await f.run('partidas', 'ana')), /Página 1\/2/); assert.match(f.plain(await f.run('partidas', 'ana', ['2'])), /\*#1\*/);
  const board = f.plain(await f.run('placararena', 'ana')); assert.match(board, /16 partidas/);
  assert.match(f.plain(await f.run('placararena', 'ana', ['pedrapapeltesoura'])), /PEDRA, PAPEL E TESOURA/);
});

test('nenhum texto da arena menciona dinheiro real ou apostas', () => {
  const source = ENGINES.map(engine => `${engine.title} ${engine.about} ${engine.usage}`).join(' ').toLowerCase();
  assert.doesNotMatch(source, /apost|dinheiro|real\b|pix|saldo/);
});
