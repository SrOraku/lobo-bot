'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createFixture, CHAT, USERS } = require('./support/fun-fixture');
const catalog = require('../src/fun/catalog');
const { INTERACTIONS, SECTIONS } = require('../src/fun/texts/interactions');
const domain = require('../src/fun/domains/interactions');
const { createMedia } = require('../src/fun/media');
const { createMediaCache } = require('../src/fun/media/cache');
const { createAnimeProvider, ACTIONS, KNOWN } = require('../src/fun/media/anime');

const REQUESTED = ['chute', 'chutar', 'bater', 'tapinha', 'empurrar', 'cutucar', 'apertarmao', 'cosquinha', 'travesseirada', 'guerradetravesseiros', 'jogartorta', 'jogaragua', 'assustar',
  'abracar', 'abraco', 'abracoforte', 'beijar', 'beijo', 'bejo', 'cafune', 'carinho', 'dancar', 'elogiar', 'presentear', 'oferecerrosa', 'consolar', 'proteger', 'aplaudir', 'comemorar', 'surpreender'];
const PLAYFUL = Object.entries(INTERACTIONS).filter(([, spec]) => spec.mode === 'playful').map(([kind]) => kind);
const INSTANT = Object.entries(INTERACTIONS).filter(([, spec]) => spec.mode === 'instant').map(([kind]) => kind);
const join = (f, who) => f.fun.store.setStatus(CHAT, USERS[who], USERS[who], 'participa');

function loadRegistry() {
  const interval = global.setInterval;
  global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  return require('../src/core/commandRegistry').registry;
}

test('todos os comandos pedidos existem de verdade no registro central, com apelidos e categoria social', () => {
  const registry = loadRegistry();
  for (const name of REQUESTED) {
    const live = registry.get(name);
    assert.ok(live, 'registrado: ' + name);
    assert.equal(live.category, 'social', name);
    assert.equal(typeof live.handler, 'function', name);
    assert.equal(live.groupOnly, true, 'interações só em grupo: ' + name);
    assert.equal(live.ownerOnly, false, name);
  }
  for (const [kind, spec] of Object.entries(INTERACTIONS)) for (const alias of spec.aliases || []) assert.equal(registry.get(alias).name, kind, `${alias} → ${kind}`);
  assert.equal(registry.get('chutar').name, 'chute');
  assert.equal(registry.get('bejo').name, 'beijo');
  assert.equal(registry.get('abracar').name, 'abraco');
  assert.equal(registry.get('jogar').category === 'social', false, 'o !jogar dos jogos continua intacto');
  assert.ok(Object.keys(INTERACTIONS).length >= 60);
});

test('acentos, espaços e nomes compostos chegam ao comando certo sem quebrar os comandos antigos', () => {
  const registry = loadRegistry();
  const plugins = new Set(['guerra', 'acao']); // o plugin alcateia-rp tem !guerra
  const exists = name => registry.has(name) || plugins.has(name);
  const { resolveInput } = require('../src/commands/shortcuts');
  const cases = [
    ['abraço', ['forte', '@1'], 'abracoforte', ['@1']], ['abraço', ['@1'], 'abraco', ['@1']], ['jogar', ['torta', '@1'], 'jogartorta', ['@1']],
    ['jogar', ['água', '@1'], 'jogaragua', ['@1']], ['jogar', ['forca'], 'jogar', ['forca']], ['guerra', ['de', 'travesseiros', '@1'], 'guerradetravesseiros', ['@1']],
    ['guerra', ['de', 'neve'], 'guerradeneve', []], ['guerra', ['@1'], 'guerra', ['@1']], ['apertar', ['mão', '@1'], 'apertarmao', ['@1']],
    ['oferecer', ['rosa'], 'oferecerrosa', []], ['dançar', ['@1'], 'dancar', ['@1']], ['cafuné', [], 'cafune', []], ['abraçar', [], 'abracar', []],
    ['CHUTAR', ['@1'], 'chutar', ['@1']], ['empurrão', [], 'empurrao', []], ['consolar', [], 'consolar', []],
  ];
  for (const [input, args, command, rest] of cases) {
    const resolved = resolveInput(input, args, exists);
    assert.equal(resolved.command, command, `${input} ${args.join(' ')}`);
    assert.deepEqual(resolved.args, rest, `${input} ${args.join(' ')}`);
  }
});

test('cada interação tem conteúdo completo, variado, seção de menu e texto seguro', () => {
  for (const [kind, spec] of Object.entries(INTERACTIONS)) {
    assert.ok(SECTIONS[spec.section], 'seção: ' + kind);
    assert.ok(spec.pools.length && spec.emoji && spec.title, kind);
    if (spec.anime) assert.ok(ACTIONS[spec.anime], 'ação de GIF conhecida: ' + kind);
    if (spec.mode === 'playful') assert.ok(spec.ask.length >= 2 && spec.declined.length >= 2 && spec.done.length >= 3 && spec.self.length, 'zoeira completa: ' + kind);
    if (spec.battle) assert.ok(spec.battle.moves.length >= 4 && spec.battle.stat, kind);
    const def = catalog.definitions().find(item => item.name === kind);
    assert.ok(def?.description && def.section === spec.section, 'descrição e seção no catálogo: ' + kind);
  }
  const words = JSON.stringify(Object.values(INTERACTIONS).filter(spec => spec.mode === 'playful'));
  assert.doesNotMatch(words, /sangue|ferid[oa]s? de verdade|machucad[oa] de verdade|soco|arma de fogo|faca/i, 'zoeira sem violência gráfica');
});

test('zoeira consensual: instantânea para quem participa, pedido para quem não entrou, recusa respeitada', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  join(f, 'bia');
  const done = f.textOf(await f.run('chute', 'ana', [], { mention: 'bia' }));
  assert.match(done, /CHUTE DE DESENHO/);
  assert.doesNotMatch(done, /!aceitar/, 'quem participa já topou a zoeira');
  assert.equal(f.fun.store.stat(CHAT, USERS.bia, 'interacoes_recebidas'), 1);
  assert.equal(f.fun.store.stat(CHAT, USERS.ana, 'acao_chute'), 1);
  // caio nunca entrou nas brincadeiras: vira pedido
  const ask = f.textOf(await f.run('jogartorta', 'ana', [], { mention: 'caio' }));
  assert.match(ask, /!aceitar/);
  assert.match(ask, /consentimento/);
  assert.equal(f.fun.store.stat(CHAT, USERS.caio, 'interacoes_recebidas'), 0, 'nada acontece antes do aceite');
  const accepted = f.textOf(await f.run('aceitar', 'caio'));
  assert.match(accepted, /TORTADA/);
  assert.match(accepted, /Zoeira aceita/);
  assert.equal(f.fun.store.stat(CHAT, USERS.caio, 'interacoes_recebidas'), 1);
  // recusa e pausa de 30 minutos
  await f.run('bater', 'duda', [], { mention: 'caio' });
  assert.match(f.textOf(await f.run('recusar', 'caio')), /recusou|não quis|Paz/i);
  assert.match(f.textOf(await f.run('bater', 'duda', [], { mention: 'caio' })), /recusou há pouco/);
  // quem saiu das brincadeiras não recebe zoeira nenhuma
  f.fun.store.setStatus(CHAT, USERS.bia, USERS.bia, 'bloqueado');
  assert.match(f.textOf(await f.run('tapinha', 'caio', [], { mention: 'bia' })), /preferiu não receber/);
  // bloqueio de admin também vale para o alvo que participava
  join(f, 'duda');
  f.fun.store.setAdminBlock(CHAT, USERS.duda, USERS.duda, true);
  assert.match(f.textOf(await f.run('empurrar', 'ana', [], { mention: 'duda' })), /preferiu não receber/);
});

test('zoeira: limite por dupla contra assédio, alvo por resposta (LID) e mensagem para si mesmo', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  join(f, 'duda');
  for (let index = 0; index < domain.PAIR_LIMIT; index++) {
    assert.match(f.textOf(await f.run('travesseirada', 'ana', [], { reply: 'duda' })), /@123456789012345/, 'alvo pela resposta, com LID');
    f.advance(16_000);
  }
  assert.match(f.textOf(await f.run('bolaneve', 'ana', [], { reply: 'duda' })), /zoeira demais/);
  f.advance(61_000); // sai da janela geral de alvo repetido (4 por minuto)
  assert.match(f.textOf(await f.run('chute', 'caio', [], { mention: 'duda' })), /CHUTE/, 'o limite é por dupla, não trava os outros');
  f.advance(domain.PAIR_WINDOW + 1);
  assert.match(f.textOf(await f.run('bolaneve', 'ana', [], { reply: 'duda' })), /BOLA DE NEVE/);
  assert.match(f.textOf(await f.run('chute', 'ana', ['eu'])), /próprio rabo/);
  assert.match(f.textOf(await f.run('chute', 'ana')), /Marque alguém/);
  assert.match(f.textOf(await f.run('chute', 'ana', [], { mention: ['bot'] })), /lobo digital/);
});

test('todas as zoeiras e todas as interações instantâneas respondem com marcação real e citação', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  join(f, 'bia');
  for (const kind of [...PLAYFUL, ...INSTANT]) {
    f.advance(domain.PAIR_WINDOW + 1); // fora das janelas de rajada, de alvo e da dupla
    const [reply] = await f.run(kind, 'ana', [], { mention: 'bia' });
    assert.ok(reply, 'respondeu: ' + kind);
    assert.match(reply.payload.text, new RegExp(INTERACTIONS[kind].title.replace(/[()]/g, '.')), kind);
    assert.doesNotMatch(reply.payload.text, /\{[a-z]+\}/, 'sem marcador sobrando: ' + kind);
    assert.deepEqual(reply.payload.mentions.sort(), [USERS.ana, USERS.bia].sort(), kind);
    assert.equal(reply.options.quoted.key.id.startsWith('msg-'), true, kind);
  }
});

test('batalhas: guerra de travesseiros e de neve pedem aceite e narram rodadas com placar', async t => {
  const f = createFixture(t);
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  join(f, 'bia');
  assert.match(f.textOf(await f.run('guerradetravesseiros', 'ana', [], { mention: 'bia' })), /!aceitar/, 'batalha sempre pede aceite');
  const fight = f.textOf(await f.run('aceitar', 'bia'));
  assert.match(fight, /Rodada `?3`?/);
  assert.match(fight, /Fôlego/);
  assert.match(fight, /Vencedor|Empate/);
  assert.equal(f.fun.store.stat(CHAT, USERS.ana, 'guerras_travesseiro'), 1);
  await f.run('guerradeneve', 'caio', [], { mention: 'ana' });
  assert.match(f.textOf(await f.run('recusar', 'ana')), /fogueira|Chocolate/);
});

test('respostas variadas: a mesma frase não se repete duas vezes seguidas', async t => {
  const f = createFixture(t, { random: () => 0 });
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  let last = null;
  for (let index = 0; index < 6; index++) {
    f.advance(61_000);
    const text = f.textOf(await f.run('apertarmao', 'ana', [], { mention: 'bia' })).split('\n').find(line => line.includes('@'));
    assert.notEqual(text, last, 'frase repetida em sequência');
    last = text;
  }
});

test('painel: política por grupo desliga um comando e o esquema descreve custo zero', async t => {
  const f = createFixture(t);
  f.fun.services.interactionPolicy = (chat, kind) => kind !== 'chute';
  assert.match(f.textOf(await f.run('chute', 'ana', [], { mention: 'bia' })), /desligada pelos administradores/);
  f.advance(10_000);
  assert.match(f.textOf(await f.run('abraco', 'ana', [], { mention: 'bia' })), /ABRAÇO/);
  f.fun.services.interactionPolicy = () => { throw Error('painel fora do ar'); };
  f.advance(10_000);
  assert.match(f.textOf(await f.run('abraco', 'ana', [], { mention: 'bia' })), /ABRAÇO/, 'falha no painel nunca derruba o comando');
  const schema = domain.panelSchema();
  assert.equal(schema.commands.length, Object.keys(INTERACTIONS).length);
  assert.ok(schema.commands.every(item => item.cost === 0 && item.enabledByDefault && item.description));
  assert.equal(schema.commands.find(item => item.kind === 'chute').consent, 'participantes ou aceite');
  assert.ok(Object.isFrozen(schema));
});

test('menu de interações: seções temáticas com todos os comandos, prefixo configurado e categoria desligável', async t => {
  const f = createFixture(t);
  const text = f.textOf(await f.run('menuinteracoes', 'ana'));
  for (const title of Object.values(SECTIONS)) assert.ok(text.includes(title), 'seção ' + title);
  for (const def of catalog.definitions().filter(item => item.group === 'interacoes' && !item.hidden)) assert.ok(text.includes('!' + def.name), 'no menu: ' + def.name);
  assert.match(text, /PEDIDOS & AJUSTES/);
  const off = createFixture(t, { off: ['interacoes'] });
  assert.match(off.textOf(await off.run('chute', 'ana', [], { mention: 'bia' })), /desativadas/);
});

test('mídia: usa GIF da ação, prefere a mídia própria do comando e cai no texto quando nada carrega', async t => {
  const sent = [];
  const fake = { send: async (sock, ctx, options) => { sent.push(options); return false; } };
  const f = createFixture(t, { media: fake });
  f.fun.store.setCooldown(CHAT, 0, 'ana');
  join(f, 'bia');
  const reply = await f.run('chute', 'ana', [], { mention: 'bia' });
  assert.deepEqual([sent[0].animeKind, sent[0].prefer], ['kick', ['chute']]);
  assert.ok(reply[0].payload.text, 'sem mídia: resposta em texto');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-int-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'chute'));
  fs.writeFileSync(path.join(dir, 'chute', 'meu.gif'), 'GIF');
  const picks = [];
  const anime = { pick: async kind => { picks.push(kind); return { id: 'anime:x', source: 'provider', kind: 'video', url: 'https://nekos.best/x.gif' }; } };
  const media = createMedia({ seed: { corrida: [{ id: 's', kind: 'image', url: 'https://upload.wikimedia.org/s.jpg' }] }, localDir: dir, anime,
    cache: createMediaCache({ dir: path.join(dir, 'cache') }), download: async url => ({ buffer: Buffer.from(url), type: 'image/jpeg' }),
    convert: async buffer => ({ buffer, extension: '.mp4', kind: 'video' }) });
  const own = await media.resolve(['corrida'], { animeKind: 'kick', prefer: ['chute'] });
  assert.equal(own.entry.source, 'local', 'a mídia própria do comando vem primeiro');
  assert.deepEqual(picks, [], 'com mídia própria, nenhum provedor externo é consultado');
  const gif = await media.resolve(['corrida'], { animeKind: 'kick', prefer: ['tapinha'] });
  assert.equal(gif.entry.source, 'provider');
  assert.deepEqual(picks, ['kick']);
  const slow = createMedia({ seed: { corrida: [{ id: 's', kind: 'image', url: 'https://upload.wikimedia.org/s.jpg' }] }, localDir: dir, providerMs: 30,
    anime: { pick: () => new Promise(() => {}) }, cache: createMediaCache({ dir: path.join(dir, 'cache2') }),
    download: async url => ({ buffer: Buffer.from(url), type: 'image/jpeg' }), convert: async buffer => ({ buffer, extension: '.jpg', kind: 'image' }) });
  const started = Date.now(), fallback = await slow.resolve(['corrida'], { animeKind: 'kick' });
  assert.equal(fallback.entry.source, 'seed', 'provedor lento: usa a foto de lobo');
  assert.ok(Date.now() - started < 1500, 'não espera o provedor travado');
});

test('provedores gratuitos de GIF: reserva quando o primeiro falha, estante, limite por minuto e só categorias conhecidas', async () => {
  let clock = 0;
  const calls = [];
  const fetchJson = async url => {
    calls.push(url);
    if (url.includes('nekos.best')) throw Error('bloqueado');
    return { url: `https://i.waifu.pics/${calls.length}.gif` };
  };
  const provider = createAnimeProvider({ fetchJson, now: () => clock, random: () => 0, perMinute: 4, shelfSize: 3 });
  const first = await provider.pick('kick');
  assert.match(first.url, /^https:\/\/i\.waifu\.pics\//);
  assert.match(first.credit, /waifu\.pics/);
  assert.ok(calls.some(url => url === 'https://nekos.best/api/v2/kick?amount=10'));
  assert.ok(calls.some(url => url === 'https://api.waifu.pics/sfw/kick'));
  for (let index = 0; index < 6; index++) await provider.pick('kick');
  assert.ok(calls.length <= 4, 'nunca passa do limite por minuto: ' + calls.length);
  assert.ok(await provider.pick('kick'), 'com o limite atingido, a estante ainda serve');
  clock += 61_000;
  const before = calls.length;
  await provider.pick('bonk');
  assert.ok(calls.slice(before).every(url => /\/(slap|bonk)(\?|$)/.test(url)), 'bonk usa as categorias mapeadas');
  for (const action of Object.values(ACTIONS)) for (const category of [action.nekos, action.waifu].filter(Boolean)) assert.ok(KNOWN.has(category));
  const none = createAnimeProvider({ fetchJson: async () => { throw Error('fora'); }, random: () => 0 });
  assert.equal(await none.pick('hug'), null, 'sem provedor: null (o comando usa a mídia de lobo ou texto)');
});

test('atalhos automáticos antigos continuam apontando para os mesmos comandos', () => {
  const registry = loadRegistry();
  const { resolveInput } = require('../src/commands/shortcuts');
  const names = [...new Set([...registry.values()].map(cmd => cmd.name))];
  for (const [alias, target] of Object.entries({ cons: 'conselhobiblico', emp: 'emprestimo', joga: 'jogar', seg: 'seguranca', sur: 'surpresa' })) {
    if (registry.has(target)) assert.equal(resolveInput(alias, [], name => registry.has(name), names).command, target, alias);
  }
});
