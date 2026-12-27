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

// ══ Lobo Vivo (personalidade do bot) — no mesmo arquivo para caber no limite de 500 arquivos do atualizador antigo ══
{
// Lobo Vivo: personalidade do bot. Banco em memória, relógio e sorteio controlados, WhatsApp simulado.
const Database = require('better-sqlite3');
const migration = require('../src/config/migrations/034-lobo-vivo');
const { createStore, createLoboVivo, createCommands, LIMITS } = require('../src/persona/lobo-vivo');
const { SHARED, CONTEXT, MODES, SUGGESTIONS } = require('../src/persona/falas');

const CHAT = '120363000000000901@g.us', OTHER = '120363000000000902@g.us';
const ANA = '5511900000001@s.whatsapp.net', BETO = '5511900000002@s.whatsapp.net';
const BOT = '5543000000000:9@s.whatsapp.net', BOT_LID = '99887766554433:9@lid';
const MIN = 60_000;
const FORBIDDEN = /\b(nazist|hitler|terror|estupr|racis|negro\b|judeu|macumb|deficiente|retardad|burr[oa]\b|idiota|imbecil|gord[oa]\b|feios?\b)/i;

function fixture({ enabled = true, random = () => 0, commands = [] } = {}) {
  const db = new Database(':memory:');
  db.exec(migration.up);
  db.exec("CREATE TABLE fun_members(chat_jid TEXT, member_key TEXT, status TEXT, admin_blocked INTEGER DEFAULT 0)");
  db.exec('CREATE TABLE universal_wallet_aliases(chat_jid TEXT, user_jid TEXT, wallet_jid TEXT)');
  const clock = { at: Date.parse('2026-12-12T13:00:00Z') }; // 10h em Brasília
  const now = () => clock.at;
  const store = createStore(db, { now });
  const on = new Set(enabled ? [CHAT, OTHER] : []);
  let roll = random;
  const lobo = createLoboVivo({ store, enabled: jid => on.has(jid), now, random: () => roll(), commandExists: name => ['forca', 'quiz', 'menu'].includes(name), commands: () => commands });
  lobo.store = store;
  const sent = [];
  const sock = { user: { id: BOT, lid: BOT_LID }, sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return { key: { id: 'B' + sent.length, fromMe: true, remoteJid: jid } }; } };
  let n = 0;
  const msg = (text, extra = {}) => ({ key: { id: 'M' + ++n, remoteJid: CHAT, participant: ANA }, message: { extendedTextMessage: { text, contextInfo: extra } } });
  const say = (text, { sender = ANA, chat = CHAT, extra = {}, msgType = 'extendedTextMessage', pushName = 'Ana' } = {}) =>
    lobo.handle(sock, msg(text, extra), { jid: chat, sender, pushName, body: text, msgType, groupName: 'Alcateia' });
  return { db, store, lobo, sock, sent, say, clock, on, setRandom: fn => { roll = fn; }, last: () => sent[sent.length - 1]?.content.text || '' };
}

test('migração cria só tabelas novas; padrão é Equilibrado, intensidade 3 e tudo ligado', () => {
  const f = fixture();
  const s = f.store.get(CHAT);
  assert.deepEqual({ mode: s.mode, intensity: s.intensity, respond: s.respond, react: s.react, spontaneous: s.spontaneous, zoeira: s.zoeira }, { mode: 'equilibrado', intensity: 3, respond: true, react: true, spontaneous: true, zoeira: true });
  f.store.set(CHAT, { mode: 'zueiro', intensity: 5, react: false, inexistente: 1 }, ANA);
  assert.equal(f.store.get(CHAT).mode, 'zueiro');
  assert.equal(f.store.get(CHAT).react, false);
  assert.equal(f.store.get(OTHER).mode, 'equilibrado', 'cada grupo tem a sua configuração');
  assert.throws(() => f.store.set(CHAT, { intensity: 9 }, ANA), /CHECK/);
  f.db.prepare("UPDATE lobo_vivo_settings SET mode='apagado' WHERE chat_jid=?").run(CHAT);
  assert.equal(f.store.get(CHAT).mode, 'equilibrado', 'modo desconhecido volta para o padrão');
  assert.match(migration.up, /CREATE TABLE IF NOT EXISTS lobo_vivo_settings/);
  assert.doesNotMatch(migration.up, /ALTER|DROP|DELETE/i);
  assert.doesNotThrow(() => f.db.exec(migration.up), 'reaplicar não quebra');
});

test('desligado (padrão da central de ativações) ou em silêncio, o lobo não fala nada', async () => {
  const off = fixture({ enabled: false });
  assert.equal(await off.say('lobo, tudo bem?'), false);
  assert.equal(await off.say('bom dia'), false);
  assert.equal(off.sent.length, 0);
  const f = fixture();
  f.store.set(CHAT, { quiet_until: f.clock.at + 30 * MIN }, ANA);
  assert.equal(await f.say('lobo, tudo bem?'), false);
  f.clock.at += 31 * MIN;
  assert.equal(await f.say('lobo, tudo bem?'), true);
});

test('responde quando marcam o bot (JID ou LID), respondem a mensagem dele ou começam com "lobo,"', async () => {
  const f = fixture();
  assert.equal(await f.say('@5543000000000 oi', { extra: { mentionedJid: ['5543000000000@s.whatsapp.net'] } }), true);
  assert.equal(f.sent[0].options.quoted.key.participant, ANA, 'responde citando quem chamou');
  f.clock.at += MIN;
  assert.equal(await f.say('e aí', { extra: { mentionedJid: ['99887766554433@lid'] } }), true);
  f.clock.at += MIN;
  assert.equal(await f.say('kkk verdade', { extra: { quotedMessage: { conversation: 'x' }, participant: BOT } }), true);
  f.clock.at += MIN;
  assert.equal(await f.say('Lobo, me conta uma piada'), true);
  assert.ok(SHARED.joke.some(joke => f.last().includes(joke.slice(0, 20))), 'entendeu o pedido de piada');
  f.clock.at += MIN;
  const before = f.sent.length;
  assert.equal(await f.say('lobos são lindos'), false, '"lobos" no meio da frase não é chamado');
  assert.equal(await f.say('mensagem qualquer', { extra: { mentionedJid: [BETO] } }), false, 'marcar outra pessoa não chama o lobo');
  assert.equal(f.sent.length, before);
});

test('frequência: espera entre chamados da mesma pessoa e teto por grupo conforme a intensidade', async () => {
  const f = fixture();
  assert.equal(await f.say('lobo, oi'), true);
  assert.equal(await f.say('lobo, oi de novo'), false, 'menos de 8 s depois');
  f.store.set(CHAT, { intensity: 1 }, ANA);
  const people = Array.from({ length: 8 }, (_, i) => `55119000001${String(i).padStart(2, '0')}@s.whatsapp.net`);
  let answered = 1;
  for (const person of people) { f.clock.at += 10_000; if (await f.say('lobo, fala', { sender: person })) answered++; }
  assert.equal(answered, LIMITS.addressedPer10Min[0], 'intensidade 1: no máximo 4 respostas a cada 10 min');
  f.clock.at += 10 * MIN;
  assert.equal(await f.say('lobo, voltei', { sender: people[0] }), true, 'a janela anda com o tempo');
});

test('guia de comandos: mostra comandos reais pelo nome e descrição, sem executar e sem comandos do dono', async () => {
  let ran = 0;
  const handler = () => { ran++; };
  const commands = [
    { name: 's', aliases: ['sticker', 'figurinha'], description: 'Criar figurinha de imagem ou vídeo', usage: '!s', handler },
    { name: 'sfundo', aliases: [], description: 'Remove o fundo e cria figurinha', usage: '!sfundo', handler },
    { name: 'jogar', aliases: [], description: 'Escolher um minijogo', usage: '!jogar', handler },
    { name: 'resetbanco', aliases: [], description: 'Apagar figurinha e tudo', usage: '!resetbanco', ownerOnly: true, minLevel: 3, handler },
  ];
  const f = fixture({ commands });
  await f.say('lobo, como faço uma figurinha?');
  assert.match(f.last(), /\*!s\*/);
  assert.match(f.last(), /sfundo/);
  assert.doesNotMatch(f.last(), /resetbanco/);
  assert.match(f.last(), /quem executa é você/);
  f.clock.at += MIN;
  await f.say('lobo, quais jogos posso jogar?');
  assert.match(f.last(), /\*!jogar\*/);
  f.clock.at += MIN;
  await f.say('lobo, como faço pra xyzw qwerty?');
  assert.match(f.last(), /Não achei um comando/);
  assert.equal(ran, 0, 'nunca executa o comando sugerido');
});

test('segurança: sinais de crise sempre recebem acolhimento e o CVV 188, em qualquer personalidade', async () => {
  for (const mode of Object.keys(MODES)) {
    const f = fixture();
    f.store.set(CHAT, { mode }, ANA);
    await f.say('lobo, eu quero morrer');
    assert.match(f.last(), /188/, mode);
    assert.match(f.last(), /CVV/, mode);
  }
});

test('zoeira: quem pede !zoeira off nunca é zoado; espontânea só com quem entrou nas brincadeiras', async () => {
  const f = fixture();
  f.store.set(CHAT, { mode: 'zueiro' }, ANA);
  await f.say('lobo, me zoa');
  assert.doesNotMatch(f.last(), /Zoeira desligada/);
  f.store.setOptOut(CHAT, ANA, true);
  f.clock.at += MIN;
  await f.say('lobo, me zoa');
  assert.match(f.last(), /Zoeira desligada/);
  f.store.setOptOut(CHAT, ANA, false);
  f.store.set(CHAT, { zoeira: false }, ANA);
  f.clock.at += MIN;
  await f.say('lobo, me zoa');
  assert.match(f.last(), /Zoeira desligada/, 'admin desligou a zoeira do grupo');
  f.store.set(CHAT, { zoeira: true, mode: 'formal' }, ANA);
  f.clock.at += MIN;
  await f.say('lobo, me zoa');
  assert.match(f.last(), /Zoeira desligada/, 'personalidade formal não zoa');
});

test('fala espontânea: só depois de bastante conversa, com intervalo e teto por hora; zoeira só para participantes', async () => {
  const f = fixture();
  f.store.set(CHAT, { intensity: 5 }, ANA);
  const chatter = async count => { let spoke = 0; for (let i = 0; i < count; i++) if (await f.say('conversa normal sem assunto ' + i)) spoke++; return spoke; };
  assert.equal(await chatter(30), 0, 'sem intervalo mínimo desde que o lobo começou a ouvir');
  f.clock.at += 16 * MIN;
  assert.equal(await chatter(1), 1);
  assert.equal(f.sent.at(-1).options, undefined, 'fala espontânea não cita ninguém');
  f.clock.at += 1 * MIN;
  assert.equal(await chatter(30), 0, 'intervalo entre falas espontâneas');
  // Zoeira espontânea só sai para quem participa das brincadeiras.
  const kinds = [];
  let calls = 0;
  f.setRandom(() => (calls++ % 3 === 0 ? 0 : 0.99)); // chance passa; tipo e frase: o último da lista
  for (let round = 0; round < 6; round++) { f.clock.at += 61 * MIN; await chatter(12); kinds.push(f.last()); }
  assert.ok(!kinds.some(text => SHARED.tease.some(line => text === line.replace('{nome}', 'Ana'))), 'Ana não participa: nunca é zoada sozinha');
  f.db.prepare("INSERT INTO fun_members VALUES(?,?,'participa',0)").run(CHAT, ANA);
  f.clock.at += 61 * MIN; await chatter(12);
  assert.ok(SHARED.tease.map(line => line.replace('{nome}', 'Ana')).includes(f.last()), 'com o sorteio no último item, participante recebe zoeira leve');
});

test('bom dia: uma resposta por pessoa por período e teto por hora; Lobo Silencioso não fala sozinho', async () => {
  const f = fixture();
  assert.equal(await f.say('bom dia, grupo'), true);
  assert.ok(SHARED.morning.map(line => line.replace('{nome}', 'Ana')).includes(f.last()));
  assert.equal(await f.say('bom dia de novo'), false);
  const counted = f.store.get(CHAT).greetings;
  assert.equal(counted, 1);
  f.store.set(CHAT, { mode: 'silencioso' }, ANA);
  assert.equal(await f.say('bom dia', { sender: BETO, pushName: 'Beto' }), false);
  assert.equal(await f.say('', { msgType: 'stickerMessage' }), false);
  assert.equal(await f.say('lobo, oi', { sender: BETO }), true, 'silencioso ainda responde quando chamado');
  assert.equal(f.lobo.celebration(CHAT, 'Ana'), null, 'silencioso não comemora sozinho');
});

test('figurinha: reação com emoji, com chance e espera de 3 minutos, sem mensagem nova', async () => {
  const f = fixture();
  await f.say('', { msgType: 'stickerMessage' });
  assert.equal(f.sent.length, 1);
  assert.ok(f.sent[0].content.react?.text);
  await f.say('', { msgType: 'stickerMessage' });
  assert.equal(f.sent.length, 1, 'espera entre reações');
  f.store.set(CHAT, { react: false }, ANA);
  f.clock.at += 10 * MIN;
  await f.say('', { msgType: 'stickerMessage' });
  assert.equal(f.sent.length, 1, 'reações desligadas');
});

test('aniversário dito no grupo recebe parabéns uma vez por dia; comemoração entra no aviso já existente', async () => {
  const f = fixture();
  assert.equal(await f.say('gente hoje é meu aniversário!!'), true);
  assert.match(f.last(), /Parabéns|aniversário/i);
  assert.equal(await f.say('hoje é meu aniversário sim'), false);
  assert.match(f.lobo.celebration(CHAT, 'Ana'), /^_.*_$/);
  f.on.delete(CHAT);
  assert.equal(f.lobo.celebration(CHAT, 'Ana'), null);
});

test('falas: 12 personalidades completas, sem marcadores soltos, sem termos ofensivos e sem números de telefone', () => {
  assert.equal(Object.keys(MODES).length, 12);
  for (const [id, mode] of Object.entries(MODES)) {
    assert.ok(mode.name && mode.emoji && mode.about, id);
    assert.ok(Number.isFinite(mode.spontaneity), id);
  }
  const f = fixture();
  const all = [...Object.values(SHARED).flat(), ...CONTEXT.flatMap(([, lines]) => lines), ...Object.values(MODES).flatMap(mode => Object.values(mode.lines || {}).flat())];
  for (const text of all) {
    assert.doesNotMatch(text, FORBIDDEN, text);
    assert.doesNotMatch(text, /\d{8,}/, text);
    assert.doesNotMatch(text.replace(/\{(nome|grupo|cmd|menu)\}/g, ''), /\{\w+\}/, text);
  }
  for (const mode of Object.keys(MODES)) for (const category of Object.keys(SHARED)) {
    const out = f.lobo.line({ mode }, category, { nome: 'Ana', grupo: 'G', cmd: '!forca', menu: '!menu' });
    assert.doesNotMatch(out, /\{\w+\}/, `${mode}/${category}`);
  }
  assert.ok(SUGGESTIONS.length >= 8);
});

test('comandos: membros consultam; só admins mudam personalidade, intensidade e silêncio; !zoeira off vale para si', async () => {
  const f = fixture();
  const toggled = [];
  const manager = () => ({ isEnabled: () => true, set: async (jid, names, value) => toggled.push([names[0], value]) });
  const c = createCommands({ lobo: () => f.lobo, manager, resolveActor: async () => ({ admin: true }), now: () => f.clock.at });
  const ctx = (args, level = 0, sender = ANA) => ({ jid: CHAT, sender, pushName: 'Ana', args, senderLevel: level, PREFIX: '!', command: 'loboreagir', msg: { key: { id: 'C' } } });
  await c.personalidade(f.sock, ctx([]));
  assert.match(f.last(), /Lobo Zueiro/);
  assert.match(f.last(), /Lobo Equilibrado ✅|Lobo Equilibrado\* ✅/);
  await c.personalidade(f.sock, ctx(['sarcastico']));
  assert.match(f.last(), /Só administradores/);
  assert.equal(f.store.get(CHAT).mode, 'equilibrado');
  await c.personalidade(f.sock, ctx(['sarcástico'], 1));
  assert.equal(f.store.get(CHAT).mode, 'sarcastico');
  await c.personalidade(f.sock, ctx(['2'], 1));
  assert.equal(f.store.get(CHAT).mode, 'zueiro', 'aceita o número da lista');
  await c.intensidade(f.sock, ctx(['9'], 1));
  assert.match(f.last(), /1\* a \*5/);
  await c.intensidade(f.sock, ctx(['5'], 1));
  assert.equal(f.store.get(CHAT).intensity, 5);
  await c.lobosilencio(f.sock, ctx(['30']));
  assert.match(f.last(), /Só administradores/);
  await c.lobosilencio(f.sock, ctx(['30'], 1));
  assert.equal(f.store.get(CHAT).quietUntil, f.clock.at + 30 * MIN);
  await c.lobosilencio(f.sock, ctx(['off'], 1));
  assert.equal(f.store.get(CHAT).quietUntil, 0);
  await c.zoeira(f.sock, ctx(['off']));
  assert.equal(f.store.optedOut(CHAT, ANA), true, 'qualquer membro bloqueia a zoeira para si');
  await c.zoeira(f.sock, ctx(['grupo', 'off']));
  assert.equal(f.store.get(CHAT).zoeira, true, 'membro comum não muda o grupo');
  await c.loboreagir(f.sock, ctx(['off'], 1));
  assert.equal(f.store.get(CHAT).react, false);
  await c.lobovivo(f.sock, ctx(['on']));
  assert.deepEqual(toggled, [], 'membro não liga o Lobo Vivo');
  await c.lobovivo(f.sock, ctx(['on'], 1));
  assert.deepEqual(toggled, [['lobovivo', true]], 'liga pela central de ativações');
  await c.conversar(f.sock, ctx(['me', 'conta', 'uma', 'história']));
  assert.match(f.last(), /📖/);
  await c.lobomemoria(f.sock, ctx([]));
  assert.match(f.last(), /O texto das mensagens nunca é salvo/);
  assert.match(f.last(), /assuntos: story/);
  await c.lobomemoria(f.sock, ctx(['esquecer']));
  await c.lobomemoria(f.sock, ctx([]));
  assert.match(f.last(), /Não lembro de nenhuma conversa/);
});

test('registro real: comandos sem colisão, sugestões existem e a ativação nasce desligada', () => {
  const interval = global.setInterval;
  global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  const { registry } = require('../src/core/commandRegistry');
  for (const name of ['lobovivo', 'personalidade', 'intensidade', 'humordolobo', 'conversar', 'lobofalar', 'zoeira', 'loboresponder', 'loboreagir', 'lobomemoria', 'lobosilencio'])
    assert.ok(registry.has(name), name);
  assert.notEqual(registry.get('humor')?.name, 'humordolobo', '!humor continua sendo o humorômetro');
  for (const name of SUGGESTIONS) assert.ok(registry.has(name), 'sugestão aponta para comando real: ' + name);
  const feature = require('../src/activations/registry').feature('lobovivo');
  assert.equal(feature.default, false);
  assert.equal(feature.bulkSafe, false);
});

test('concierge por setor: sinônimos novos, menu certo e aviso de comando de admin, sem executar nada', async () => {
  let ran = 0;
  const handler = () => { ran++; };
  const commands = [
    { name: 'aniversario', aliases: ['niver'], description: 'Cadastrar seu aniversário (só dia e mês)', usage: '!aniversario [dd/mm|remover]', category: 'lazer', handler },
    { name: 'zoar', aliases: ['trollagem'], description: 'Zoeira leve com quem topou brincar', usage: '!zoar @pessoa', category: 'diversao', handler },
    { name: 'antilink', aliases: [], description: 'AntiLink geral', usage: '!antilink on/off', category: 'adm', handler },
    { name: 'linkpermitido', aliases: [], description: 'Domínios que o AntiLink deixa passar', usage: '!linkpermitido add dominio', category: 'seguranca', minLevel: 1, handler },
    { name: 'jogar', aliases: [], description: 'Escolher um minijogo', usage: '!jogar', category: 'jogos', handler },
  ];
  const f = fixture({ commands });
  await f.say('lobo, como cadastro meu niver?');
  assert.match(f.last(), /\*!aniversario\*/);
  assert.match(f.last(), /Setor .*BRINCADEIRAS & LAZER.*!menu lazer/);
  f.clock.at += MIN;
  await f.say('lobo, quero fazer uma pegadinha');
  assert.match(f.last(), /\*!zoar\*/);
  f.clock.at += MIN;
  await f.say('lobo, como libero um link?');
  assert.match(f.last(), /\*!antilink\* — _AntiLink geral_ 🛡️ _\(ação de admin\)_/);
  assert.match(f.last(), /\*!linkpermitido\*.*🛡️/);
  f.clock.at += MIN;
  await f.say('lobo, o que tem de jogos?');
  assert.match(f.last(), /\*!jogar\*/);
  assert.doesNotMatch(f.last().split('\n').find(text => text.includes('!jogar')), /🛡️/, 'comando comum não leva o aviso de admin');
  assert.match(f.last(), /Setor 🎮 JOGOS:\* \*!menu jogos\*/);
  f.clock.at += MIN;
  await f.say('lobo, menu do dono');
  assert.doesNotMatch(f.last(), /!menu dono/, 'o setor do dono nunca é sugerido');
  f.clock.at += MIN;
  await f.say('lobo, como faço pra xyzw qwerty?');
  assert.match(f.last(), /Não achei um comando/, 'sem comando e sem setor, a resposta de sempre');
  assert.equal(ran, 0, 'o concierge nunca executa o comando sugerido');
});
}

// ══ Fase B: aniversários, datas comemorativas e zoeira inteligente (mesmo arquivo: limite de 500 arquivos do atualizador antigo) ══
{
  const Database = require('better-sqlite3');
  const loboMigration = require('../src/config/migrations/034-lobo-vivo');
  const partyMigration = require('../src/config/migrations/035-comemoracoes');
  const { createStore } = require('../src/persona/lobo-vivo');
  const party = require('../src/persona/comunidade');
  const CHAT = '120363000000000911@g.us', OTHER = '120363000000000912@g.us';
  const ANA = '5511900000011@s.whatsapp.net', BETO = '5511900000012@s.whatsapp.net', BOT = '5543000000000:9@s.whatsapp.net';
  const MIN = 60_000;

  function partyFixture({ at = '2026-12-25T15:00:00Z' } = {}) { // 12h em Brasília
    const db = new Database(':memory:');
    db.exec(loboMigration.up); db.exec(partyMigration.up);
    db.exec("CREATE TABLE fun_members(chat_jid TEXT, member_key TEXT, status TEXT, admin_blocked INTEGER DEFAULT 0)");
    db.exec('CREATE TABLE universal_wallet_aliases(chat_jid TEXT, user_jid TEXT, wallet_jid TEXT)');
    const clock = { at: Date.parse(at) }, now = () => clock.at;
    const lobo = { store: createStore(db, { now }) };
    const store = party.createCelebrationStore(db, { now });
    const enabled = new Set([CHAT, OTHER]), toggled = [];
    const manager = () => ({ isEnabled: (jid, id) => id !== 'aniversarioauto' || enabled.has(jid), set: async (jid, names, value) => toggled.push([jid, names[0], value]) });
    const sent = [];
    const sock = { user: { id: BOT }, sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return {}; }, groupMetadata: async () => ({ creation: Math.floor(Date.parse('2023-12-25T12:00:00Z') / 1000) }) };
    const c = party.createCommunityCommands({ store: () => store, lobo: () => lobo, manager, resolveActor: async () => ({ admin: true }), now, random: () => 0, card: async ({ name }) => Buffer.from('PNG:' + name) });
    const celebrations = party.createCelebrations({ store, allowed: jid => enabled.has(jid), now, random: () => 0 });
    celebrations.attach(sock);
    const msg = (extra = {}) => ({ key: { id: 'P' + sent.length }, message: { extendedTextMessage: { text: 'x', contextInfo: extra } } });
    const ctx = (args, { sender = ANA, level = 0, extra = {}, chat = CHAT } = {}) => ({ jid: chat, sender, pushName: sender === ANA ? 'Ana' : 'Beto', args, senderLevel: level, PREFIX: '!', groupName: 'Alcateia', msg: msg(extra) });
    return { db, store, lobo, c, celebrations, sock, sent, ctx, clock, enabled, toggled, last: () => sent.at(-1)?.content.text || sent.at(-1)?.content.caption || '' };
  }

  test('datas: aceita dia/mês e "25 de dezembro", ignora o ano e recusa datas impossíveis', () => {
    assert.deepEqual(party.parseBirthday('25/12'), { day: 25, month: 12, ignoredYear: false });
    assert.deepEqual(party.parseBirthday('7-9'), { day: 7, month: 9, ignoredYear: false });
    assert.deepEqual(party.parseBirthday('25 de dezembro'), { day: 25, month: 12, ignoredYear: false });
    assert.deepEqual(party.parseBirthday('03 de março'), { day: 3, month: 3, ignoredYear: false });
    assert.deepEqual(party.parseBirthday('10/05/1999'), { day: 10, month: 5, ignoredYear: true });
    assert.deepEqual(party.parseBirthday('29/02'), { day: 29, month: 2, ignoredYear: false });
    for (const bad of ['31/02', '00/10', '12/13', 'amanhã', '', '32/01']) assert.equal(party.parseBirthday(bad), null, bad);
  });

  test('datas comemorativas: Páscoa, Carnaval, Mães e Pais calculados corretamente', () => {
    assert.equal(party.easter(2026).toISOString().slice(0, 10), '2026-04-05');
    assert.equal(party.easter(2027).toISOString().slice(0, 10), '2027-03-28');
    const d2026 = party.commemorativeDates(2026);
    const find = name => d2026.find(([, , n]) => n.includes(name));
    assert.deepEqual(find('Carnaval').slice(0, 2), [17, 2]);
    assert.deepEqual(find('Mães').slice(0, 2), [10, 5]);
    assert.deepEqual(find('Pais').slice(0, 2), [9, 8]);
    assert.deepEqual(find('Natal').slice(0, 2), [25, 12]);
  });

  test('!aniversario: cadastro voluntário só de dia e mês, por grupo, com remoção', async () => {
    const f = partyFixture();
    await f.c.aniversario(f.sock, f.ctx([]));
    assert.match(f.last(), /só se quiser/);
    await f.c.aniversario(f.sock, f.ctx(['10/05/1999']));
    assert.match(f.last(), /dia 10 de maio/);
    assert.match(f.last(), /ano foi ignorado/);
    assert.deepEqual(f.store.birthday(CHAT, ANA), { day: 10, month: 5, jid: ANA });
    assert.equal(f.store.birthday(OTHER, ANA), null, 'vale só no grupo onde cadastrou');
    assert.equal(f.db.prepare("SELECT count(*) n FROM pragma_table_info('lobo_birthdays') WHERE name LIKE '%year%'").get().n, 0, 'nenhuma coluna de ano');
    await f.c.aniversario(f.sock, f.ctx(['31/02']));
    assert.match(f.last(), /Data inválida/);
    await f.c.aniversario(f.sock, f.ctx(['remover']));
    assert.equal(f.store.birthday(CHAT, ANA), null);
  });

  test('!aniversariantes lista o mês com menções e marca quem faz aniversário hoje', async () => {
    const f = partyFixture();
    f.store.setBirthday(CHAT, ANA, ANA, 25, 12);
    f.store.setBirthday(CHAT, BETO, BETO, 3, 12);
    f.store.setBirthday(OTHER, BETO, BETO, 4, 12);
    await f.c.aniversariantes(f.sock, f.ctx([]));
    assert.match(f.last(), /DEZEMBRO/);
    assert.ok(f.last().indexOf('03/12') < f.last().indexOf('25/12'), 'em ordem de dia');
    assert.match(f.last(), /🎉 \*25\/12\*/);
    assert.deepEqual(f.sent.at(-1).content.mentions, [BETO, ANA]);
    assert.doesNotMatch(f.last(), /04\/12/, 'outro grupo não aparece');
    await f.c.aniversariantes(f.sock, f.ctx(['janeiro']));
    assert.match(f.last(), /ninguém cadastrado/);
  });

  test('sem licença ativa não há parabéns automático; com a licença de volta, sai normalmente', async () => {
    const f = partyFixture({ at: '2026-12-25T13:00:00Z' }); // 10h em Brasília
    f.store.setBirthday(CHAT, ANA, ANA, 25, 12);
    let licensed = false;
    const celebrations = party.createCelebrations({ store: f.store, allowed: jid => f.enabled.has(jid), now: () => f.clock.at, random: () => 0, licensed: () => licensed });
    celebrations.attach(f.sock);
    assert.equal((await celebrations.tick()).sent, 0);
    assert.equal(f.sent.length, 0, 'nada é enviado sem licença');
    licensed = true;
    assert.equal((await celebrations.tick()).sent, 1);
  });

  test('parabéns automático: no horário do grupo, uma vez por ano, juntando todos do dia e respeitando a ativação', async () => {
    const f = partyFixture({ at: '2026-12-25T11:00:00Z' }); // 8h em Brasília
    f.store.setBirthday(CHAT, ANA, ANA, 25, 12);
    f.store.setBirthday(CHAT, BETO, BETO, 25, 12);
    f.store.setBirthday(OTHER, ANA, ANA, 25, 12);
    assert.equal((await f.celebrations.tick()).sent, 0, 'antes das 9h não envia');
    f.clock.at += 2 * 60 * MIN;
    f.enabled.delete(OTHER);
    assert.equal((await f.celebrations.tick()).sent, 1);
    assert.equal(f.sent.length, 1);
    assert.equal(f.sent[0].jid, CHAT);
    assert.deepEqual(f.sent[0].content.mentions.sort(), [ANA, BETO].sort());
    assert.match(f.sent[0].content.text, /@5511900000011.*@5511900000012|@5511900000012.*@5511900000011/);
    assert.equal((await f.celebrations.tick()).sent, 0, 'não repete no mesmo ano');
    f.enabled.add(OTHER);
    assert.equal((await f.celebrations.tick()).sent, 1, 'quando o grupo religa, o atrasado do dia sai');
    f.clock.at = Date.parse('2027-12-25T13:00:00Z');
    assert.equal((await f.celebrations.tick()).sent, 2, 'no ano seguinte, de novo');
  });

  test('29/02 é comemorado em 28/02 nos anos não bissextos; aniversário do grupo é opcional e anual', async () => {
    const f = partyFixture({ at: '2027-02-28T15:00:00Z' });
    f.store.setBirthday(CHAT, ANA, ANA, 29, 2);
    assert.equal((await f.celebrations.tick()).sent, 1);
    const g = partyFixture({ at: '2026-12-25T15:00:00Z' });
    await g.c.aniversariogrupo(g.sock, g.ctx([]));
    assert.match(g.last(), /nasceu em 25 de dezembro de 2023/);
    assert.match(g.last(), /3 anos/);
    assert.equal((await g.celebrations.tick()).sent, 0, 'desligado por padrão');
    await g.c.aniversariogrupo(g.sock, g.ctx(['on']));
    assert.match(g.last(), /Só administradores/);
    await g.c.aniversariogrupo(g.sock, g.ctx(['on'], { level: 1 }));
    assert.equal((await g.celebrations.tick()).sent, 1);
    assert.match(g.last(), /3 anos/);
    assert.equal((await g.celebrations.tick()).sent, 0);
  });

  test('!aniversarioauto usa a central de ativações e o horário do grupo; !cartaoaniversario gera imagem', async () => {
    const f = partyFixture();
    await f.c.aniversarioauto(f.sock, f.ctx(['off']));
    assert.match(f.last(), /Só administradores/);
    await f.c.aniversarioauto(f.sock, f.ctx(['off'], { level: 1 }));
    assert.deepEqual(f.toggled, [[CHAT, 'aniversarioauto', false]]);
    await f.c.aniversarioauto(f.sock, f.ctx(['hora', '25'], { level: 1 }));
    assert.match(f.last(), /0 a 23/);
    await f.c.aniversarioauto(f.sock, f.ctx(['hora', '7'], { level: 1 }));
    assert.equal(f.store.settings(CHAT).hour, 7);
    await f.c.cartaoaniversario(f.sock, f.ctx([], { extra: { mentionedJid: [BETO] } }));
    assert.equal(String(f.sent.at(-1).content.image), 'PNG:5511900000012');
    assert.deepEqual(f.sent.at(-1).content.mentions, [BETO]);
  });

  test('cartão real: PNG 800×500 gerado localmente, com o nome escapado', async () => {
    const image = await party.birthdayCard({ name: 'Ana <script>&', group: 'Alcateia' });
    const meta = await require('sharp')(image).metadata();
    assert.equal(meta.format, 'png');
    assert.deepEqual([meta.width, meta.height], [800, 500]);
  });

  test('!zoar: só com quem participa e não usou !zoeira off; limite de 3 a cada 10 minutos', async () => {
    const f = partyFixture();
    const mention = { extra: { mentionedJid: [BETO] } };
    await f.c.zoar(f.sock, f.ctx([], mention));
    assert.match(f.last(), /ainda não topou/);
    f.db.prepare("INSERT INTO fun_members VALUES(?,?,'participa',0)").run(CHAT, BETO);
    await f.c.zoar(f.sock, f.ctx([], mention));
    assert.match(f.last(), /@5511900000012/);
    assert.match(f.last(), /zoeira off/);
    f.lobo.store.setOptOut(CHAT, BETO, true);
    await f.c.zoar(f.sock, f.ctx([], mention));
    assert.match(f.last(), /pediu para não receber zoeira/);
    f.lobo.store.setOptOut(CHAT, BETO, false);
    await f.c.zoar(f.sock, f.ctx([], mention));
    await f.c.zoar(f.sock, f.ctx([], mention));
    assert.doesNotMatch(f.last(), /Calma/, 'a 3ª zoeira em 10 minutos ainda passa');
    await f.c.zoar(f.sock, f.ctx([], mention));
    assert.match(f.last(), /Calma/, 'a 4ª espera');
    f.clock.at += 11 * MIN;
    await f.c.zoar(f.sock, f.ctx([], { extra: { mentionedJid: [ANA] } }));
    assert.doesNotMatch(f.last(), /não topou/, 'zoar a si mesmo vale sem entrar nas brincadeiras');
    f.lobo.store.set(CHAT, { zoeira: false }, ANA);
    await f.c.zoar(f.sock, f.ctx([], mention));
    assert.match(f.last(), /desligada neste grupo/);
  });

  test('sarcasmo, narrar, memecontexto e comemoracao limpam menções, links e formatação', async () => {
    const f = partyFixture();
    await f.c.sarcasmo(f.sock, f.ctx(['vou', 'acordar', 'cedo', '@5511900000012', 'https://x.y/z']));
    assert.match(f.last(), /vou acordar cedo/);
    assert.doesNotMatch(f.last(), /5511900000012|https/);
    await f.c.narrar(f.sock, f.ctx(['ganhei', '*o*', 'quiz']));
    assert.match(f.last(), /Ana declarou: “ganhei o quiz”/);
    await f.c.memecontexto(f.sock, f.ctx(['dieta', '|', 'pizza', 'às', '2h']));
    assert.match(f.last(), /dieta[\s\S]*pizza às 2h/);
    await f.c.comemoracao(f.sock, f.ctx(['1000', 'membros!'], { extra: { mentionedJid: [BETO] } }));
    assert.match(f.last(), /1000 membros!/);
    assert.deepEqual(f.sent.at(-1).content.mentions, [BETO]);
    await f.c.sarcasmo(f.sock, f.ctx([]));
    assert.match(f.last(), /Escreva algo/);
  });

  test('!apelidofun: só a própria pessoa escolhe; recusa ofensa e números; o Lobo Vivo passa a usar', async () => {
    const f = partyFixture();
    await f.c.apelidofun(f.sock, f.ctx([]));
    assert.match(f.last(), /Ana Uivante/);
    await f.c.apelidofun(f.sock, f.ctx(['definir', 'idiota']));
    assert.match(f.last(), /inválido/);
    await f.c.apelidofun(f.sock, f.ctx(['definir', '11999998888']));
    assert.match(f.last(), /inválido/);
    await f.c.apelidofun(f.sock, f.ctx(['definir', 'Ana', 'da', 'Lua']));
    assert.equal(f.store.nickname(CHAT, ANA), 'Ana da Lua');
    await f.c.narrar(f.sock, f.ctx(['oi']));
    assert.match(f.last(), /Ana da Lua declarou/);
    const { createLoboVivo } = require('../src/persona/lobo-vivo');
    const vivo = createLoboVivo({ store: f.lobo.store, enabled: () => true, nickname: (chat, key) => f.store.nickname(chat, key), now: () => f.clock.at, random: () => 0 });
    const out = vivo.converse({ chat: CHAT, key: ANA, pushName: 'Ana', text: 'oi', settings: f.lobo.store.get(CHAT) });
    assert.match(out.text, /Ana da Lua/);
    await f.c.apelidofun(f.sock, f.ctx(['remover']));
    assert.equal(f.store.nickname(CHAT, ANA), null);
  });

  test('textos da Fase B sem termos ofensivos nem números; comandos registrados sem colisão; ativação nasce ligada', () => {
    const { COMUNIDADE, DATAS } = require('../src/persona/falas');
    const FORBIDDEN = /\b(nazist|hitler|terror|estupr|racis|negro\b|judeu|macumb|deficiente|retardad|burr[oa]\b|idiota|imbecil|gord[oa]\b|feios?\b)/i;
    for (const text of [...Object.values(COMUNIDADE).flat(), ...DATAS.map(item => item[2])]) {
      assert.doesNotMatch(text, FORBIDDEN, text);
      assert.doesNotMatch(text, /\d{8,}/, text);
    }
    const interval = global.setInterval;
    global.setInterval = (...args) => interval(...args).unref();
    try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
    const { registry } = require('../src/core/commandRegistry');
    for (const name of ['aniversario', 'aniversariantes', 'cartaoaniversario', 'aniversariogrupo', 'aniversarioauto', 'datascomemorativas', 'comemoracao', 'zoar', 'trollagem', 'sarcasmo', 'narrar', 'memecontexto', 'apelidofun'])
      assert.ok(registry.has(name), name);
    assert.equal(registry.get('parabens')?.name, 'parabenizar', '!parabens continua sendo a interação antiga');
    assert.equal(registry.get('piada')?.name, 'piada', '!piada continua a mesma');
    const feature = require('../src/activations/registry').feature('aniversarioauto');
    assert.equal(feature.default, true);
  });
}
