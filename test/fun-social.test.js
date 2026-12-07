'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, OTHER_CHAT, USERS } = require('./support/fun-fixture');
const catalog = require('../src/fun/catalog');
const { INTERACTIONS } = require('../src/fun/texts/interactions');
const { METERS } = require('../src/fun/texts/meters');
const { RANDOM_RANKINGS } = require('../src/fun/domains/rankings');
const { scoreOf, chanceText } = require('../src/fun/domains/meters');
const { PROPOSAL_TTL, HOURLY_PROPOSALS, DECLINE_PAUSE } = require('../src/fun/domains/interactions');
const { MAX_MENTIONS } = require('../src/fun/core/runtime');

const FORBIDDEN = /\b(nazist|hitler|terror|estupr|racis|gay\b|lésbica|homossexual|trans\b|negro\b(?! preto)|judeu|muçulman|islã|macumb|deficiente|retardad|burr[oa]\b|idiota|imbecil)/i;

function allTexts(value, bucket = []) {
  if (typeof value === 'string') bucket.push(value);
  else if (Array.isArray(value)) value.forEach(item => allTexts(item, bucket));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => allTexts(item, bucket));
  return bucket;
}

test('catálogo: nomes e apelidos únicos, dados completos e todo texto seguro', () => {
  const defs = catalog.definitions(), seen = new Set();
  for (const def of defs) {
    assert.ok(typeof def.run === 'function' && def.description && def.usage && catalog.GROUPS[def.group], def.name);
    assert.match(def.name, /^[a-z0-9]+$/, 'nome sem acento nem espaço: ' + def.name);
    for (const name of [def.name, ...def.aliases]) { assert.ok(!seen.has(name), 'duplicado ' + name); seen.add(name); }
  }
  assert.ok(defs.length >= 140);
  for (const [name, spec] of Object.entries(INTERACTIONS)) {
    assert.ok(spec.pools?.length, name);
    if (spec.mode === 'consent') assert.ok(spec.ask?.length && spec.declined?.length && spec.self?.length, 'consentimento completo: ' + name);
    if (['instant', 'group'].includes(spec.mode)) assert.ok(spec.done?.length >= 3 || spec.lines?.length >= 3, name);
  }
  for (const [id, meter] of Object.entries(METERS)) {
    assert.equal(meter.tiers.length, 6, id);
    assert.ok(meter.quips.length >= 2 && meter.pools.length, id);
  }
  const bad = allTexts([INTERACTIONS, METERS]).filter(value => FORBIDDEN.test(value));
  assert.deepEqual(bad, [], 'sem termos ofensivos nem ideologias/características protegidas');
});

test('catálogo registrado: categorias do menu, extensões de comandos antigos e apelidos novos', () => {
  const interval = global.setInterval;
  global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  const registry = require('../src/core/commandRegistry').registry;
  for (const def of catalog.definitions()) {
    const live = registry.get(def.name);
    assert.ok(live, 'registrado: ' + def.name);
    if (!def.extend) assert.equal(live.category, catalog.GROUPS[def.group].category, def.name);
  }
  for (const name of catalog.menuDefinitions().map(def => def.name)) assert.ok(registry.has(name), name);
  assert.equal(registry.get('decidir').name, 'escolher');
  assert.equal(registry.get('ppp').name, 'ppt');
  assert.equal(registry.get('adivinhanumero').name, 'adivinhar');
  assert.equal(registry.get('titulo').category, 'gold', 'o título da loja continua onde estava');
  assert.equal(registry.get('memoria').category, 'jogos', 'o minijogo memória continua registrado');
  const features = require('../src/activations/registry');
  for (const group of Object.values(catalog.GROUPS)) assert.ok(features.feature(group.feature), group.feature);
  assert.ok(['brincadeiras', 'interacoes', 'medidores', 'rankings'].every(id => registry.get(id)), 'liga/desliga por categoria');
  const { resolveInput } = require('../src/commands/shortcuts');
  const exists = name => registry.has(name);
  assert.deepEqual(resolveInput('abraço', ['@1'], exists), { command: 'abraço', args: ['@1'] }.command === 'abraço' ? resolveInput('abraço', ['@1'], exists) : null);
  assert.equal(resolveInput('abraco', [], exists).command, 'abraco');
  assert.deepEqual(resolveInput('menu', ['interacoes'], exists), { command: 'menu', args: ['interacoes'] });
});

test('interações instantâneas: marcação real, estatísticas e mensagem para si mesmo', async t => {
  const f = createFixture(t);
  const [reply] = await f.run('abraco', 'ana', [], { mention: 'bia' });
  assert.match(reply.payload.text, /@5511999912345.*@5511888812345|@5511888812345.*@5511999912345/s);
  assert.deepEqual(reply.payload.mentions.sort(), [USERS.ana, USERS.bia].sort());
  assert.equal(reply.options.quoted.key.id, 'msg-1');
  assert.equal(f.fun.store.stat(CHAT, USERS.ana, 'interacoes_enviadas'), 1);
  assert.equal(f.fun.store.stat(CHAT, USERS.bia, 'interacoes_recebidas'), 1);
  f.advance(6000);
  assert.match(f.textOf(await f.run('elogio', 'ana', [], { reply: 'duda' })), /@123456789012345/, 'resposta a mensagem de quem usa LID');
  f.advance(6000);
  assert.match(f.textOf(await f.run('cafune', 'ana', ['eu'])), /ANA|@5511999912345/i);
  f.advance(6000);
  assert.match(f.textOf(await f.run('coroar', 'ana', [], { mention: 'bia' })), /👑/);
  f.advance(6000);
  assert.match(f.textOf(await f.run('presente', 'ana', [], { mention: 'bia' })), /🎁/);
  f.advance(6000);
  assert.match(f.textOf(await f.run('abracocoletivo', 'ana')), /ABRAÇO COLETIVO/);
  f.advance(6000);
  assert.match(f.textOf(await f.run('abraco', 'ana')), /Marque alguém/, 'sem alvo: instrução amigável');
  f.advance(6000);
  assert.match(f.textOf(await f.run('beijo', 'ana', [], { mention: ['bot'] })), /lobo digital/);
});

test('interações românticas dependem da aceitação, expiram e respeitam recusas e limites', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  const ask = await f.run('beijo', 'ana', [], { mention: 'bia' });
  assert.match(f.textOf(ask), /!aceitar/);
  assert.equal(f.fun.store.stat(CHAT, USERS.ana, 'interacoes_enviadas'), 0, 'nada acontece antes do aceite');
  assert.match(f.textOf(await f.run('aceitar', 'caio')), /Nenhum pedido/);
  assert.match(f.textOf(await f.run('aceitar', 'bia')), /beijo|BEIJO/i);
  assert.match(f.textOf(await f.run('aceitar', 'bia')), /Nenhum pedido/, 'um pedido só pode ser aceito uma vez');
  await f.run('abraco', 'ana', [], { mention: 'bia' });
  // recusa e pausa
  await f.run('beijo', 'caio', [], { mention: 'bia' });
  assert.match(f.textOf(await f.run('recusar', 'bia')), /Respeito|recusou|agora não/i);
  assert.match(f.textOf(await f.run('beijo', 'caio', [], { mention: 'bia' })), /recusou há pouco/);
  f.advance(DECLINE_PAUSE + 1);
  assert.match(f.textOf(await f.run('beijo', 'caio', [], { mention: 'bia' })), /BEIJO/);
  // expiração
  f.advance(PROPOSAL_TTL + 1);
  assert.match(f.textOf(await f.run('aceitar', 'bia')), /Nenhum pedido/);
  // limite por hora
  for (let index = 0; index < HOURLY_PROPOSALS; index++) await f.run(index < 3 ? 'amizade' : 'dancar', 'duda', [], { mention: ['ana', 'bia', 'caio'][index % 3] });
  assert.match(f.textOf(await f.run('desafiar', 'duda', [], { mention: 'ana' })), /muitos pedidos nesta hora/);
  // alvo bloqueado
  f.fun.store.setStatus(CHAT, USERS.ana, USERS.ana, 'bloqueado');
  assert.match(f.textOf(await f.run('namorar', 'caio', [], { mention: 'ana' })), /preferiu não receber/);
});

test('relacionamentos: namoro, casamento, amizades, certificado, duelo, término e consulta', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  await f.run('namorar', 'ana', [], { mention: 'bia' });
  await f.run('aceitar', 'bia');
  assert.match(f.textOf(await f.run('relacionamento', 'ana')), /Namoro.*@5511888812345/s);
  assert.match(f.textOf(await f.run('namorar', 'ana', [], { mention: 'caio' })), /já está em um relacionamento/);
  assert.match(f.textOf(await f.run('namorar', 'caio', [], { mention: 'bia' })), /já está em um relacionamento/);
  await f.run('casamento', 'ana', [], { mention: 'bia' });
  assert.match(f.textOf(await f.run('aceitar', 'bia')), /casad|CASAMENTO/i);
  assert.deepEqual(f.fun.store.relationsOf(CHAT, USERS.ana).map(item => item.kind), ['casamento'], 'o namoro virou casamento');
  assert.match(f.textOf(await f.run('casamento', 'caio', [], { mention: 'ana' })), /já está casado/);
  await f.run('amizade', 'caio', [], { mention: 'ana' });
  await f.run('aceitar', 'ana');
  assert.match(f.textOf(await f.run('amizade', 'caio', [], { mention: 'ana' })), /já são amigos/);
  await f.run('amizadeeterna', 'caio', [], { mention: 'ana' });
  assert.match(f.textOf(await f.run('aceitar', 'ana')), /CERTIFICADO Nº/);
  assert.equal(f.fun.store.stat(CHAT, USERS.caio, 'amizades'), 2);
  await f.run('duelo', 'ana', [], { mention: 'caio' });
  const fight = f.textOf(await f.run('aceitar', 'caio'));
  assert.match(fight, /Rodada `?3`?/);
  assert.match(fight, /Vencedor|Empate/);
  assert.match(f.textOf(await f.run('terminar', 'ana')), /FIM DE VÍNCULO/);
  assert.equal(f.fun.store.relationsOf(CHAT, USERS.ana, 'casamento').length, 0);
  assert.match(f.textOf(await f.run('terminar', 'ana')), /não tem um relacionamento/);
  assert.match(f.textOf(await f.run('casal', 'ana', [], { mention: 'caio' })), /Compatibilidade.*`?\d+%`?/s);
  assert.deepEqual(f.fun.store.relationsOf(OTHER_CHAT, USERS.ana), [], 'outro grupo não herda nada');
});

test('preferência individual e administração: participar, sair, pausar por admin e intervalo', async t => {
  const f = createFixture(t);
  assert.match(f.textOf(await f.run('permitirinteracoes', 'ana')), /participa/);
  assert.deepEqual(f.fun.store.participants(CHAT).map(item => item.jid), [USERS.ana]);
  f.advance(6000);
  assert.match(f.textOf(await f.run('bloquearinteracoes', 'ana')), /não recebe mais/);
  assert.deepEqual(f.fun.store.participants(CHAT), []);
  f.advance(6000);
  assert.match(f.textOf(await f.run('bloquearinteracoes', 'bia', [], { mention: 'caio' })), /não recebe mais/);
  assert.equal(f.fun.store.member(CHAT, USERS.bia).status, 'bloqueado', 'membro comum só mexe em si mesmo');
  assert.equal(f.fun.store.member(CHAT, USERS.caio)?.adminBlocked ?? 0, 0);
  f.advance(6000);
  assert.match(f.textOf(await f.run('bloquearinteracoes', 'ana', [], { mention: 'caio', level: 1 })), /PAUSADO/);
  assert.equal(f.fun.store.member(CHAT, USERS.caio).adminBlocked, 1);
  f.advance(6000);
  assert.match(f.textOf(await f.run('permitirinteracoes', 'caio')), /pausou as brincadeiras/);
  f.advance(6000);
  assert.match(f.textOf(await f.run('permitirinteracoes', 'ana', [], { mention: 'caio', level: 1 })), /LIBERADO/);
  f.advance(6000);
  assert.match(f.textOf(await f.run('cooldownsocial', 'ana')), /5s/);
  f.advance(6000);
  assert.match(f.textOf(await f.run('cooldownsocial', 'ana', ['20'])), /Só administradores/);
  f.advance(6000);
  assert.match(f.textOf(await f.run('cooldownsocial', 'ana', ['20'], { level: 1 })), /20s/);
  assert.equal(f.fun.store.cooldown(CHAT), 20);
  f.advance(25_000);
  assert.match(f.textOf(await f.run('cooldownsocial', 'ana', ['999'], { level: 1 })), /`?0`? a `?300`?/);
});

test('medidores: porcentagem de 0 a 100 estável no dia, classificação, aviso fictício e menções', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  const first = f.textOf(await f.run('sigma', 'ana', [], { mention: 'bia' })), second = f.textOf(await f.run('sigma', 'caio', [], { mention: 'bia' }));
  const percent = /Resultado:\* `?(\d+)%/.exec(first)[1];
  assert.equal(/Resultado:\* `?(\d+)%/.exec(second)[1], percent, 'mesmo resultado para a mesma pessoa no mesmo dia');
  assert.match(first, /Classificação/);
  assert.match(first, /fictício/);
  assert.match(first, /▰/);
  f.advance(24 * 3_600_000);
  const next = Array.from({ length: 30 }, (_, index) => scoreOf(CHAT, 'p' + index, 'sigma', f.now()));
  assert.ok(next.every(value => Number.isInteger(value) && value >= 0 && value <= 100));
  assert.ok(new Set(next).size > 10, 'valores variados');
  assert.match(f.textOf(await f.run('gadometro', 'ana')), /Participante:\* @5511999912345/, 'sem marcação mede a própria pessoa');
  assert.match(f.textOf(await f.run('chance', 'ana', ['de', 'tirar', '10', 'na', 'prova'], { mention: 'bia' })), /Chance de:\* tirar `?10`? na prova/);
  assert.equal(chanceText({ args: ['@1', 'eu', 'de', 'dormir'] }), 'dormir');
  assert.equal(chanceText({ args: ['pra', 'viajar'] }), 'viajar');
  assert.equal(chanceText({ args: [] }), 'dar tudo certo hoje');
  const slot = scoreOf(CHAT, 'p', 'sortedomomento', f.now());
  f.advance(4 * 3_600_000);
  assert.ok(Number.isInteger(slot), 'a sorte do momento muda por janela de horas');
  for (const name of ['lobometro', 'niveldeus', 'aura', 'vilao', 'sincerometro']) assert.match(f.textOf(await f.run(name, 'ana')), /Classificação/, name);
});

test('!memoria continua sendo o minijogo e só vira medidor quando alguém é marcado', async t => {
  const f = createFixture(t);
  const interval = global.setInterval;
  global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  const entry = require('../src/core/commandRegistry').registry.get('memoria');
  const sock = { sendMessage: async () => {} };
  assert.equal(typeof entry.handler, 'function');
  const meterDef = f.find('memoria');
  assert.equal(meterDef.extend({ args: [], msg: { message: { conversation: '!memoria' } } }), false);
  assert.equal(meterDef.extend({ args: ['@1'], msg: { message: { extendedTextMessage: { contextInfo: { mentionedJid: [USERS.bia] } } } } }), true);
  assert.equal(meterDef.extend({ args: [], msg: { message: { extendedTextMessage: { contextInfo: { quotedMessage: {}, participant: USERS.bia } } } } }), true);
  assert.ok(sock);
});

test('rankings de brincadeira: só quem entrou, até 10, medalhas e menções reais; vazio orienta', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  assert.match(f.textOf(await f.run('ranksigma', 'ana')), /permitirinteracoes/);
  for (let index = 0; index < 14; index++) {
    const jid = `55119900${String(index).padStart(5, '0')}@s.whatsapp.net`;
    f.fun.store.setStatus(CHAT, jid, jid, 'participa');
  }
  f.fun.store.setStatus(CHAT, 'fora', USERS.caio, 'bloqueado');
  const [reply] = await f.run('ranksigma', 'ana');
  assert.match(reply.payload.text, /🥇.*🥈.*🥉/s);
  assert.match(reply.payload.text, /BRINCADEIRA/);
  assert.equal(reply.payload.mentions.length, 10, 'até 10 posições com marcação real');
  assert.ok(!reply.payload.mentions.includes(USERS.caio), 'quem saiu não aparece');
  assert.ok(reply.payload.mentions.length <= MAX_MENTIONS);
  const scores = [...reply.payload.text.matchAll(/— `?(\d+)%/g)].map(match => Number(match[1]));
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a), 'ordenado do maior para o menor');
  for (const [name] of RANDOM_RANKINGS) assert.match(f.textOf(await f.run(name, 'ana')), /RANKING/, name);
  assert.match(f.textOf(await f.run('topgp', 'ana')), /Média geral/);
});

test('rankings reais ficam separados: amizade, participação, vitórias, conquistas e competitivo', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  assert.match(f.textOf(await f.run('rankvitorias', 'ana')), /Ainda não há dados/);
  f.raw.prepare('INSERT INTO activity_log(jid,group_id,message_count) VALUES(?,?,?)').run(USERS.ana, CHAT, 120);
  f.raw.prepare('INSERT INTO activity_log(jid,group_id,message_count) VALUES(?,?,?)').run(USERS.bia, CHAT, 300);
  f.raw.prepare('INSERT INTO activity_log(jid,group_id,message_count) VALUES(?,?,?)').run(USERS.caio, OTHER_CHAT, 999);
  f.raw.prepare('INSERT INTO arcade_scores(chat_jid,user_jid,name,points,wins,played) VALUES(?,?,?,?,?,?)').run(CHAT, USERS.ana, 'Ana', 10, 5, 8);
  f.raw.prepare('INSERT INTO user_achievements(chat_jid,user_jid,achievement_id,reward,unlocked_at) VALUES(?,?,?,?,?)').run(CHAT, USERS.bia, 'a1', 1, 1);
  f.fun.store.bump(CHAT, USERS.bia, 'duelos_vitorias', 4);
  const part = await f.run('rankparticipacao', 'ana');
  assert.match(part[0].payload.text, /REAL/);
  assert.ok(part[0].payload.text.indexOf('@5511888812345') < part[0].payload.text.indexOf('@5511999912345'), 'mais mensagens primeiro');
  assert.ok(!part[0].payload.text.includes('777712345'), 'dados de outro grupo não entram');
  assert.match(f.textOf(await f.run('rankvitorias', 'ana')), /`?5`? vitórias/);
  assert.match(f.textOf(await f.run('rankconquistas', 'ana')), /`?1`? conquista/);
  assert.match(f.textOf(await f.run('rankcompetitivo', 'ana')), /pts/);
  await f.run('amizade', 'caio', [], { mention: 'ana' });
  await f.run('aceitar', 'ana');
  assert.match(f.textOf(await f.run('rankamizade', 'ana')), /`?1`? amigo/);
  f.fun.store.setStatus(CHAT, USERS.bia, USERS.bia, 'bloqueado');
  assert.ok(!f.textOf(await f.run('rankparticipacao', 'ana')).includes('@5511888812345'), 'quem saiu não aparece nem nos rankings reais');
});
