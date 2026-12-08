'use strict';
process.env.LOBO_NO_ARENA_SWEEPER = '1';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, USERS } = require('./support/fun-fixture');
const { seeded } = require('../src/fun/core/random');
const { LEVELS } = require('../src/middlewares/permissions');
const domain = require('../src/fun/domains/collective');
const C = require('../src/fun/collective/common');

const SYN = '551190000001@s.whatsapp.net';
const NAMES = ['ana', 'bia', 'caio', 'duda'];

function make(t, options = {}) {
  const f = createFixture(t, { random: seeded('social'), ...options });
  const plain = list => f.textOf(list).replace(/`/g, '');
  const group = list => plain(list.filter(item => item.jid === CHAT));
  const key = who => f.fun.identity.keyOf(CHAT, USERS[who] || who);
  const nameOf = k => [...NAMES, SYN].find(name => key(name) === k);
  const jidOf = who => USERS[who] || who;
  const row = () => f.raw.prepare('SELECT * FROM fun_sessions WHERE chat_jid=? ORDER BY id DESC LIMIT 1').get(CHAT);
  const state = () => JSON.parse(row().state);
  const dms = who => f.sent.filter(item => item.jid === jidOf(who)).map(item => item.payload.text).filter(Boolean);
  const dm = (name, who, args) => f.run(name, who, args, { chat: jidOf(who), isGroup: false });
  const trophies = who => f.fun.cards.medalsOf(CHAT, key(who), 'trofeu').map(item => item.id);
  const stat = (who, metric) => f.fun.store.stat(CHAT, key(who), metric);
  const open = async (name, joiners, host = 'ana') => { await f.run(name, host); for (const who of joiners) await f.run(name, who, ['entrar']); };
  return Object.assign(f, { plain, group, key, nameOf, jidOf, row, state, dms, dm, trophies, stat, open });
}

test('impostor pelo grupo: sala, mínimo, início só do autor, papéis por DM, dicas na vez e vitória da tripulação', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('impostor', 'ana')), /Sala aberta\*? \(1\/12\)/);
  await f.run('impostor', 'bia', ['entrar']); await f.run('impostor', 'caio', ['entrar']);
  assert.match(f.plain(await f.run('impostor', 'bia', ['entrar'])), /já está na lista/);
  assert.match(f.plain(await f.run('impostor', 'ana', ['iniciar'])), /Faltam jogadores.*pelo menos 4/);
  await f.run('impostor', 'duda', ['entrar']);
  assert.match(f.plain(await f.run('impostor', 'bia', ['iniciar'])), /Só quem abriu/);
  const started = await f.run('impostor', 'ana', ['iniciar']);
  const group = f.plain(started.filter(item => item.jid === CHAT));
  assert.match(group, /IMPOSTOR #1/); assert.match(group, /Como jogar/); assert.match(group, /Vez de @/);
  const state = f.state(), imp = state.impostors[0], crewName = f.nameOf(state.order.find(key => key !== imp)), impName = f.nameOf(imp);
  assert.doesNotMatch(group, new RegExp(state.word), 'a palavra secreta nunca vai para o grupo');
  for (const who of NAMES) assert.equal(f.dms(who).length, 1, who + ' recebeu o papel');
  assert.match(f.dms(impName)[0], /IMPOSTOR/); assert.match(f.dms(crewName)[0], new RegExp(state.word));
  assert.match(f.plain(await f.run('impostor', 'caio', ['entrar'])), /já está rolando|já começou/i);

  const wrongTurn = f.nameOf(state.order[2]);
  assert.match(f.plain(await f.run('impostor', wrongTurn, ['dica', 'bola'])), /Ainda não é a sua vez/);
  assert.match(f.plain(await f.run('impostor', f.nameOf(state.order[0]), ['dica', 'https://golpe.com @5511999999999'])), /2 a 24/);
  for (const key of state.order) await f.run('impostor', f.nameOf(key), ['dica', 'bola']);
  assert.equal(f.state().phase, 'votacao');
  const reread = await f.dm('impostor', crewName, []);
  assert.match(f.plain(reread), new RegExp(state.word), 'o papel pode ser relido no privado');
  assert.match(f.plain(await f.dm('impostor', crewName, ['votar', '1'])), /vão no grupo/);

  const impIndex = String(C.indexOf(state, imp) + 1);
  let last;
  for (const key of state.order) { const who = f.nameOf(key); last = await f.run('impostor', who, ['votar', key === imp ? String(C.indexOf(state, state.order.find(k => k !== imp)) + 1) : impIndex]); }
  assert.match(f.plain(last), /era o impostor/); assert.equal(f.state().phase, 'ultima');
  const final = f.plain(await f.run('impostor', impName, ['adivinhar', 'palavra errada']));
  assert.match(final, /errou a palavra/); assert.match(final, /tripulação venceu/); assert.match(final, /Vencedores/);
  assert.equal(f.row().status, 'encerrada');
  for (const key of state.people.map(p => p.key).filter(k => k !== imp)) assert.equal(f.stat(f.nameOf(key), 'coletivas_vitorias'), 1);
  assert.equal(f.stat(impName, 'coletivas_vitorias'), 0); assert.equal(f.stat(impName, 'coletivas_jogadas'), 1);
});

test('impostor: o impostor que acerta a palavra ganha o troféu; sala vazia vira cancelada e sala cheia começa sozinha', async t => {
  const f = make(t);
  await f.open('impostor', ['bia', 'caio', 'duda']); await f.run('impostor', 'ana', ['iniciar']);
  const state = f.state(), imp = state.impostors[0], impName = f.nameOf(imp);
  for (const key of state.order) await f.run('impostor', f.nameOf(key), ['dica', 'x1']);
  const crewKeys = state.order.filter(key => key !== imp);
  for (const key of state.order) await f.run('impostor', f.nameOf(key), ['votar', String(C.indexOf(state, key === imp ? crewKeys[0] : imp) + 1)]);
  const win = f.plain(await f.run('impostor', impName, ['adivinhar', state.word]));
  assert.match(win, /acertou a palavra/); assert.match(win, /Troféu/); assert.ok(f.trophies(impName).includes('impostor-mestre'));
  assert.equal(f.stat(impName, 'coletivas_vitorias'), 1);

  const auto = make(t);
  await auto.open('impostor', ['bia', 'caio', 'duda']);
  auto.advance(2 * 60_000 + 1_000);
  const sweep = auto.plain(await auto.run('sessao', 'ana'));
  assert.match(sweep, /Hora de começar/); assert.equal(auto.row().status, 'ativa'); assert.equal(auto.dms('duda').length, 1);

  const lonely = make(t);
  await lonely.open('impostor', ['bia']); lonely.advance(2 * 60_000 + 1_000);
  assert.match(lonely.plain(await lonely.run('sessao', 'ana')), /sala fechou sem jogadores suficientes/); assert.equal(lonely.row().status, 'cancelada');
  const quit = make(t);
  await quit.open('impostor', ['bia']); assert.match(quit.plain(await quit.run('impostor', 'ana', ['sair'])), /saiu/);
  assert.equal(quit.row().host_jid, USERS.bia, 'o comando passa para o próximo'); assert.match(quit.plain(await quit.run('impostor', 'bia', ['sair'])), /sala ficou vazia/);
});

test('lobisomem: papéis por DM, ações secretas só no privado, amanhecer, votação e vitória da vila', async t => {
  const f = make(t);
  await f.open('lobisomem', ['bia', 'caio', 'duda', SYN]);
  const started = f.group(await f.run('lobisomem', 'ana', ['iniciar']));
  assert.match(started, /LOBISOMEM #1/); assert.doesNotMatch(started, /Lobisomem!/);
  const state = f.state(), roleOf = key => state.roles[key], wolf = Object.keys(state.roles).find(key => roleOf(key) === 'lobo'), seer = Object.keys(state.roles).find(key => roleOf(key) === 'vidente');
  const villagers = Object.keys(state.roles).filter(key => roleOf(key) === 'aldeao'), idx = key => String(C.indexOf(state, key) + 1);
  for (const who of [...NAMES, SYN]) assert.ok(f.dms(who).some(text => /Você é/.test(text)), who + ' recebeu o papel');
  assert.ok(f.dms(f.nameOf(wolf)).some(text => /Noite 1.*matar N/s.test(text)), 'o lobo recebe as instruções da noite');
  assert.match(f.plain(await f.run('lobisomem', f.nameOf(wolf), ['matar', idx(villagers[0])])), /privado/);
  assert.match(f.plain(await f.run('lobisomem', f.nameOf(villagers[0]), ['votar', idx(wolf)])), /noite/);
  assert.match(f.plain(await f.dm('lobisomem', f.nameOf(villagers[0]), ['matar', idx(villagers[1])])), /Só os lobisomens/);
  assert.match(f.plain(await f.dm('lobisomem', f.nameOf(wolf), ['matar', idx(villagers[0])])), /Ação registrada em segredo/);
  assert.equal(f.sent.filter(item => item.jid === CHAT).at(-1).payload.text.includes('Amanheceu'), false, 'a ação secreta não aparece no grupo');
  const result = await f.dm('lobisomem', f.nameOf(seer), ['ver', idx(wolf)]);
  assert.ok(result.some(item => item.jid === f.jidOf(f.nameOf(seer)) && /É\* um lobisomem/.test(item.payload.text.replace(/`/g, ''))), 'a vidente recebe a resposta por DM');
  const morning = result.filter(item => item.jid === CHAT).map(item => item.payload.text).join('\n');
  assert.match(morning, /Amanheceu/); assert.match(morning, /sem vida/); assert.equal(f.state().phase, 'dia');
  const alive = f.state().alive;
  assert.match(f.plain(await f.run('lobisomem', f.nameOf(wolf), ['votar', '99'])), /alguém vivo/);
  let last;
  for (const key of alive) last = await f.run('lobisomem', f.nameOf(key), ['votar', idx(key === wolf ? alive.find(k => k !== wolf) : wolf)]);
  const ending = f.plain(last); assert.match(ending, /expulsou/); assert.match(ending, /A vila venceu/);
  assert.equal(f.row().status, 'encerrada'); assert.equal(f.stat(f.nameOf(seer), 'coletivas_vitorias'), 1); assert.equal(f.stat(f.nameOf(wolf), 'coletivas_vitorias'), 0);
  assert.match(f.plain(await f.dm('lobisomem', f.nameOf(wolf), ['matar', '1'])), /Não encontrei uma partida/);
});

test('lobisomem: a noite sem ação amanhece pelo relógio e o jogo termina por prazo', async t => {
  const f = make(t);
  await f.open('lobisomem', ['bia', 'caio', 'duda', SYN]); await f.run('lobisomem', 'ana', ['iniciar']);
  f.advance(91_000);
  assert.match(f.plain(await f.run('sessao', 'caio')), /Os lobisomens não agiram/);
  assert.equal(f.state().phase, 'dia'); f.advance(121_000);
  const night = f.plain(await f.run('sessao', 'caio')); assert.match(night, /ninguém|Empate/i); assert.match(night, /Cai a noite 2/);
  assert.ok(f.sent.some(item => item.jid !== CHAT && /Noite 2/.test(item.payload.text || '')), 'novas instruções da noite 2 por DM aos papéis especiais');
});

test('batata quente: passes, bloqueio de devolução, explosão pelo relógio e vencedor', async t => {
  const f = make(t);
  await f.open('batataquente', ['bia', 'caio']); const started = f.plain(await f.run('batataquente', 'ana', ['iniciar']));
  assert.match(started, /BATATA QUENTE #1/); assert.match(started, /Com @/);
  const s = f.state(), holder = f.nameOf(s.holder), other = NAMES.slice(0, 3).find(name => name !== holder), third = NAMES.slice(0, 3).find(name => name !== holder && name !== other);
  assert.match(f.plain(await f.run('batataquente', other, ['passar'])), /está com/);
  assert.match(f.plain(await f.run('batataquente', holder, ['passar', String(C.indexOf(s, f.key(other)) + 1)])), /passou a batata/);
  assert.match(f.plain(await f.run('batataquente', other, ['passar', String(C.indexOf(s, f.key(holder)) + 1)])), /devolver/);
  await f.run('batataquente', other, ['passar', '@' + f.jidOf(third).split('@')[0]]); assert.equal(f.state().holder, f.key(third));
  f.advance(60_000);
  const boom = f.plain(await f.run('batataquente', other, ['passar']));
  assert.match(boom, /BOOM/);
  for (let round = 0; round < 6 && f.row().status === 'ativa'; round++) { f.advance(60_000); await f.run('sessao', 'ana'); }
  assert.equal(f.row().status, 'encerrada'); assert.equal(JSON.parse(f.row().winners).length, 1);
  assert.ok(f.sent.some(item => /sobreviveu a todas as batatas/.test(item.payload.text || '')));
});

test('telefone sem fio: o elo recebe a frase por DM, responde no privado e o grupo vê a corrente no fim', async t => {
  const f = make(t);
  await f.open('telefone', ['bia', 'caio']); await f.run('telefone', 'ana', ['iniciar']);
  const s = f.state(), order = s.order.map(key => f.nameOf(key));
  assert.equal(f.dms(order[0]).length, 1); assert.match(f.dms(order[0])[0], new RegExp(s.phrase.slice(0, 12)));
  assert.match(f.plain(await f.run('telefone', order[0], ['🐺🌕'])), /privado/);
  assert.match(f.plain(await f.dm('telefone', order[1], ['🐺🌕'])), /Ainda não é a sua vez/);
  assert.match(f.plain(await f.dm('telefone', order[0], ['sem', 'emoji'])), /só emoji/);
  const first = await f.dm('telefone', order[0], ['🐺🌕🍿']);
  assert.ok(first.some(item => item.jid === f.jidOf(order[0]) && /Recebido/.test(item.payload.text)));
  assert.ok(f.dms(order[1]).some(text => /Recebi estes emojis/.test(text)), 'o próximo elo recebeu os emojis por DM');
  await f.dm('telefone', order[1], [s.phrase]);
  const end = await f.dm('telefone', order[2], ['🎬']);
  const group = f.plain(end.filter(item => item.jid === CHAT));
  assert.match(group, /A corrente chegou ao fim/); assert.match(group, /Original:/); assert.match(group, /Fidelidade final:\*? \d+%/);
  assert.equal(f.row().status, 'encerrada');
});

test('história coletiva: vez de cada um, frases sem link/menção, votação e placar', async t => {
  const f = make(t);
  await f.open('historiacoletiva', ['bia']); const started = f.plain(await f.run('historiacoletiva', 'ana', ['iniciar']));
  assert.match(started, /HISTÓRIA COLETIVA #1/);
  const names = () => { const s = f.state(); return s.order.map(key => f.nameOf(key)); };
  const turn = () => { const s = f.state(); return f.nameOf(s.order[s.step % s.order.length]); };
  const [first, second] = names();
  assert.match(f.plain(await f.run('historiacoletiva', second, ['era', 'uma', 'vez', 'um', 'lobo'])), /Ainda não é a sua vez/);
  assert.match(f.plain(await f.run('historiacoletiva', first, ['https://x.com', '@5511999999999'])), /pelo menos 8/);
  for (let step = 0; step < 4; step++) await f.run('historiacoletiva', turn(), ['E', 'então', 'surgiu', 'uma', 'aventura', 'número', String(step)]);
  assert.match(f.plain(await f.run('historiacoletiva', 'caio', ['oi', 'gente', 'tudo', 'bem'])), /não está nessa partida/);
  assert.equal(f.state().phase, 'votos');
  const author = f.state().sentences[0].key, voter = names().find(name => f.key(name) !== author);
  assert.match(f.plain(await f.run('historiacoletiva', f.nameOf(author), ['votar', '1'])), /própria frase/);
  await f.run('historiacoletiva', voter, ['votar', '1']);
  const done = f.plain(await f.run('historiacoletiva', f.nameOf(author), ['votar', '2']));
  assert.match(done, /melhor frase/); assert.match(done, /História completa/); assert.equal(f.stat(f.nameOf(author), 'coletivas_vitorias'), 1);
});

test('detetive e escape room: abertos ao grupo, vitória com troféu e estatísticas', async t => {
  const f = make(t);
  assert.match(f.plain(await f.run('detetive', 'ana')), /O MISTÉRIO DA MANSÃO/);
  const sol = f.state().sol;
  assert.match(f.plain(await f.run('detetive', 'bia', ['acusar', '9', '9', '9'])), /3 números de 1 a 6/);
  const win = f.plain(await f.run('detetive', 'caio', ['acusar', String(sol.s + 1), String(sol.w + 1), String(sol.p + 1)]));
  assert.match(win, /Caso encerrado/); assert.match(win, /Troféu/); assert.ok(f.trophies('caio').includes('detetive-mestre')); assert.equal(f.stat('caio', 'coletivas_vitorias'), 1);

  const e = make(t);
  assert.match(e.plain(await e.run('escape', 'ana')), /ESCAPE ROOM/);
  assert.match(e.plain(await e.run('detetive', 'ana')), /Já há ESCAPE ROOM/);
  let last;
  for (let door = 0; door < 4; door++) { const answer = e.state().stages[e.state().at].answers[0].split(' '); last = await e.run('escape', door % 2 ? 'bia' : 'ana', answer); }
  const ending = e.plain(last); assert.match(ending, /ESCAPOU/); assert.match(ending, /Fuga perfeita/); assert.ok(e.trophies('ana').includes('fuga-perfeita')); assert.ok(e.trophies('bia').includes('fuga-perfeita'));
  const late = make(t);
  await late.run('escape', 'ana'); late.advance(11 * 60_000);
  assert.match(late.plain(await late.run('sessao', 'bia')), /sala continua trancada/);
  assert.equal(late.stat('ana', 'coletivas_vitorias'), 0);
});

test('convivência: uma sala pesada por vez, cancelar, grupo desligado e sem DMs vazando para o grupo', async t => {
  const f = make(t);
  await f.run('impostor', 'ana');
  assert.match(f.plain(await f.run('lobisomem', 'bia')), /Já há IMPOSTOR/);
  assert.match(f.plain(await f.run('impostor', 'bia', ['cancelar'])), /Só quem abriu/);
  assert.match(f.plain(await f.run('impostor', 'ana', ['cancelar'])), /cancelou a brincadeira/);
  assert.equal(f.row().status, 'cancelada');
  assert.match(f.plain(await f.run('impostor', 'ana', ['entrar'])), /Não há impostor em andamento/);
  await f.run('lobisomem', 'bia'); assert.match(f.plain(await f.run('sessao', 'caio', ['cancelar'], { level: LEVELS.GROUP_ADMIN })), /cancelou/);
  const off = make(t, { off: ['coletivas'] });
  assert.match(off.plain(await off.run('impostor', 'ana')), /desativad/);
  const gp = make(t);
  assert.match(gp.plain(await gp.run('impostor', 'ana', [], { isGroup: false, chat: USERS.ana })), /Não encontrei uma partida/);
  assert.match(gp.plain(await gp.run('detetive', 'ana', [], { isGroup: false, chat: USERS.ana })), /funciona no grupo/);
  await open2(gp);
  async function open2(fx) { await fx.open('impostor', ['bia', 'caio', 'duda']); await fx.run('impostor', 'ana', ['iniciar']); }
  assert.ok(gp.sent.filter(item => item.jid === CHAT).every(item => !/Palavra secreta/.test(item.payload.text || '')), 'nada de papel secreto no grupo');
});
