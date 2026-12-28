'use strict';
// Junção de arquivos de teste pequenos (textos e painéis: legendas de grupo, mídia, catálogo de menus, painéis, console silencioso, reações e UI).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/group-captions.test.js ──
{
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WELCOME,GOODBYE,REMOVED,welcomeCaption,removedCaption}=require('../src/menus/group-captions');
test('welcome fills every group placeholder and mentions participant without changing the template',()=>{
 const caption=welcomeCaption('5543999999999','Lua Verde');
 assert.equal(caption,WELCOME.replaceAll('#numerodele#','@5543999999999').replaceAll('#nomedogp#','Lua Verde'));
 assert.equal(caption.includes('#nomedogp#'),false);
 // Pedido do dono: o Orixá saiu; signo, estado civil, cidade e foto ficam. O NFKC lê as letras em negrito (𝐒𝐈𝐆𝐍𝐎) como texto comum.
 const plain=caption.normalize('NFKC');
 assert.doesNotMatch(plain,/ORIX/i);
 for(const field of ['SIGNO','ESTADO CIVIL','CIDADE'])assert.ok(plain.includes(field),field);
 assert.ok(caption.includes('📸 E mande uma foto sua, se quiser.'));
 assert.ok(caption.includes('🛡️ Não compartilhe endereço, documentos nem outros dados pessoais.'));
 assert.ok(caption.includes('BEM-VINDO'));
});
test('group names are inserted literally rather than treated as replacement instructions',()=>{
 assert.ok(welcomeCaption('123','Lua $& #numerodele#').includes('Lua $& #numerodele#'));
});
test('removed notice inserts the mention literally rather than as replacement instructions',()=>{
 assert.ok(removedCaption('55$&$1').includes('@55$&$1 foi removido(a) do grupo.'));
});
test('removed notice fills the mention and leaves no placeholder behind',()=>{
 const caption=removedCaption('5543999999999');
 assert.equal(caption,REMOVED.replaceAll('#numerodele#','@5543999999999'));
 assert.equal(caption.includes('#numerodele#'),false);
 assert.ok(caption.includes('REMOVIDO DA ALCATEIA'));
 assert.ok(caption.includes('@5543999999999 foi removido(a) do grupo.'));
});
test('goodbye preserves the supplied satire, motto and closing',()=>{
 assert.ok(GOODBYE.includes('“MEU FILHO, ELE SÓ SAIU DO GRUPO.” 😂🌹'));
 assert.ok(GOODBYE.includes('𝐁𝐎𝐋𝐒𝐎𝐍𝐀𝐑𝐈𝐒𝐓𝐀 𝐎̂𝐌𝐄𝐆𝐀:'));
 assert.ok(GOODBYE.includes('𝐏𝐄𝐓𝐈𝐒𝐓𝐀 𝐎̂𝐌𝐄𝐆𝐀:'));
 assert.ok(GOODBYE.includes('𝐀 𝐀𝐋𝐂𝐀𝐓𝐄𝐈𝐀 𝐂𝐎𝐍𝐓𝐈𝐍𝐔𝐀'));
 assert.ok(GOODBYE.includes(require('../src/ui/text').BOTTOM));
 assert.ok(GOODBYE.split('\n').at(-1).startsWith('> 🌹'));
});
}

// ── test/media-info.test.js ──
{
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {renderMediaInfo,sendMediaInfo,lookupMedia}=require('../src/commands/media-info');
test('media information preserves original title and full description without invented data',async()=>{
 const description='Descrição original: ação 🌹🐺 2026\nhttps://example.org/123?x=4\n`texto original` *ênfase* _origem_\n'+ 'Texto completo. '.repeat(600);
 const info={title:'Quintal da Magia',timestamp:'11:25',ago:'há 4 anos',author:{name:'Quintal da Magia'},description};
 const messages=[];await sendMediaInfo(text=>messages.push(text),info);
 assert.equal(messages.join(''),renderMediaInfo(info));assert.ok(messages.join('').includes(description));
 assert.ok(messages.every(text=>text.length<=3500));assert.match(messages[0],/11:25/);
 assert.ok(messages.join('').startsWith('╭'));
 assert.ok(messages.join('').includes('📝 *Descrição original:*\n'+description));
 assert.ok(messages.join('').includes('`11:25`'));
 assert.ok(messages.join('').endsWith('> 🌹 _Informações fornecidas pela fonte da mídia._'));
 assert.doesNotMatch(renderMediaInfo({}),/100%|Quintal/);
});
test('metadata resolves a named search to the exact video and obtains its description',async()=>{
 const calls=[];const info=await lookupMedia('cantiga',async query=>{calls.push(query);return typeof query==='string'?{videos:[{videoId:'abcdefghijk'}]}:{title:'Original',description:'Descrição integral'};});
 assert.equal(info.url,'https://www.youtube.com/watch?v=abcdefghijk');assert.equal(info.description,'Descrição integral');assert.deepEqual(calls[1],{videoId:'abcdefghijk'});
});
test('metadata failure does not prevent media delivery or invent description',async()=>{
 assert.equal(await lookupMedia('cantiga',async()=>{throw Error('offline');}),null);
 assert.match(renderMediaInfo({}),/Não disponibilizada pela fonte/);
});
}

// ── test/menu-catalog.test.js ──
{
const test = require('node:test');
const assert = require('node:assert/strict');
const { categoryOf, CATEGORIES, buildCatalog } = require('../src/menus/catalog');

test('categorias legadas dos comandos são direcionadas ao menu correto', () => {
  const cases = [
    ['lobo', 'alcateia'],
    ['gold', 'economia'],
    ['stats', 'rp'],
    ['mod', 'adm'],
    ['geral', 'info'],
  ];
  for (const [category, expected] of cases) {
    assert.equal(categoryOf({ name: 'comando_teste', category, minLevel: 0 }), expected);
    assert.ok(CATEGORIES[expected]);
  }
});

test('permissões e grupos explícitos continuam prevalecendo sobre a categoria', () => {
  assert.equal(categoryOf({ name: 'comando_teste', category: 'util', minLevel: 3 }), 'dono');
  assert.equal(categoryOf({ name: 'comando_teste', category: 'util', minLevel: 1 }), 'adm');
  assert.equal(categoryOf({ name: 'ban', category: 'mod', minLevel: 1 }), 'adm');
  assert.equal(categoryOf({ name: 'estrategia', category: 'lobo', minLevel: 0 }), 'alcateia');
});

test('comandos com categorias reconhecidas não caem em utilidades por engano', () => {
  const commands = [
    { name: 'pergunta', category: 'ia', minLevel: 0, aliases: [] },
    { name: 'conquistas', category: 'conquistas', minLevel: 0, aliases: [] },
    { name: 'musica', category: 'pesquisa', minLevel: 0, aliases: [] },
    { name: 'carreira', category: 'trabalho', minLevel: 0, aliases: [] },
  ];
  const catalog = buildCatalog(commands);
  assert.deepEqual(catalog.map(item => item.category), ['ia', 'conquistas', 'pesquisa', 'trabalho']);
});
}

// ── test/refined-panels.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { frameMenu, frameNotice, IDENTITY } = require('../src/menus/render');
const { width, plain, BOTTOM } = require('../src/ui/text');
test('menus mantêm conteúdo e cabeçalhos compactos na tema simétrico', () => {
  const text = frameMenu('MENU PRINCIPAL DA MATILHA', ['👤 *Usuário:* Lobo', '🌹 Conteúdo da matilha 🐺', '> Dica de navegação']);
  assert.ok(text.startsWith('╭'));
  assert.ok(plain(text).replace(/[│\n]+/g, ' ').replace(/\s+/g, ' ').includes('MENU PRINCIPAL DA MATILHA'));
  assert.ok(text.includes(BOTTOM));
  assert.ok(text.includes('🌹 Conteúdo da matilha 🐺'));
  assert.ok(text.endsWith('> 🌹 Dica de navegação'));
  for (const line of text.split('\n').filter(line => /^[╭╰├]/u.test(line))) {
    assert.ok(width(line) <= 26);
    assert.equal(line, line.trimStart());
  }
  for (const value of Object.values(IDENTITY)) assert.ok(!text.includes(value));
});
test('aviso mantém ação identificável e números sem alterar menções', () => {
  const text = frameNotice('👑 ATUALIZAÇÃO INICIADA', ['⚙️ Aguarde a verificação e instalação.', '🌹 Conteúdo da matilha 🐺', 'Prazo: 30s • @5511999999999']);
  assert.ok(plain(text).replace(/\s+/g, ' ').includes('ATUALIZAÇÃO INICIADA'));
  assert.ok(text.startsWith('╭') && text.endsWith(BOTTOM));
  assert.ok(text.includes('🌹 Conteúdo da matilha 🐺'));
  assert.ok(text.includes('`30s`'));
  assert.ok(text.includes('@5511999999999'));
  for (const line of text.split('\n').filter(line => /^[╭╰├]/u.test(line))) assert.ok(width(line) <= 26);
});
}

// ── test/quiet-console.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { installQuietConsole } = require('../src/utils/quiet-console');
test('console oculta rotina e objetos de sessão, mantém erro e pareamento', () => {
  const calls = [];
  const terminal = Object.fromEntries(['log','info','warn','debug','error'].map(name => [name, (...args) => calls.push({name,args})]));
  const quiet = installQuietConsole(terminal);
  terminal.info('Closing session:', { privKey: 'secret' });
  terminal.warn('Session already closed', { rootKey: 'secret' });
  terminal.log('CMD menu'); terminal.debug('noise');
  assert.equal(calls.length,0);
  terminal.error('Falha de conexão', { privKey:'secret' });
  terminal.error(new Error('Erro real'));
  quiet.interactive('Digite o número e use o código de pareamento');
  assert.equal(calls.length,3);
  assert.ok(!JSON.stringify(calls).includes('secret'));
  assert.match(calls[1].args[0], /Erro real/);
  assert.match(calls[2].args[0], /pareamento/);
  quiet.restore(); terminal.info('visível novamente'); assert.equal(calls.length,4);
});
}

// ── test/text-ui.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ui = require('../src/ui/text');

test('symmetric frames keep every title grapheme within 26 display columns', () => {
  for (const title of ['PAINEL DE ATIVAÇÕES', '👨‍👩‍👧‍👦 INTELIGÊNCIA E ESTRATÉGIA', '龙'.repeat(35), 'ÁRVORE'.repeat(8)]) {
    for (const kind of ['card', 'block']) {
      const lines = ui.titleRows(title, kind);
      for (const line of lines) assert.ok(ui.width(line) <= 26, line);
      const preserved = lines.flatMap(line => [...line.matchAll(/\*([^*]+)\*/gu)].map(match => match[1])).join('');
      assert.equal(preserved.replace(/\s/g, ''), title.replace(/\s/g, ''));
    }
  }
  for (const border of [ui.TOP, ui.HEAD_BOTTOM, ui.BOTTOM, ui.DIVIDER]) {
    assert.ok(ui.width(border) <= 26); assert.ok(border.includes('🌹') && border.includes('🐺'));
  }
});

test('numeric formatting preserves identity tokens, opaque ids, links and existing code', () => {
  const tokens = ['@5511999999999', '5511999999999@s.whatsapp.net', '123456@lid', '1200001@g.us',
    'https://example.org/123?a=45', 'job-123', 'lobo-2026-10-20.json', 'Lobo #01', '`25 WoK coin`', '```\n25 @5511\n```'];
  for (const token of tokens) assert.equal(ui.numericText(token), token);
  const source = 'Saldo: -25,50 • HP: 93.4/100 • 20% • @5511999999999';
  const value = ui.numericText(source);
  assert.equal(value.replace(/`/g, ''), source);
  assert.equal(ui.numericText(value), value);
  for (const token of ['`-25,50`', '`93.4/100`', '`20%`']) assert.ok(value.includes(token));
});

test('command formatting keeps arbitrary prefixes and full argument ids', () => {
  for (const prefix of ['!', '!!', '*?']) {
    assert.equal(ui.command(prefix + 'familia aceitar convite-lua-123'), '*' + prefix + 'familia* `aceitar convite-lua-123`');
  }
  assert.equal(ui.mono(ui.mono('123')), '`123`');
  assert.equal(ui.numericText('*!!2048* `1 2`'), '*!!2048* `1 2`');
});

test('HUD bars clamp presentation without modifying the numerical source', () => {
  for (const value of [-50, 0, 50, 100, 1000, NaN]) {
    const bar = ui.progress(value, 100);
    assert.equal([...bar].length, 8); assert.match(bar, /^[▰▱]+$/u);
  }
  assert.equal(ui.progress(50, 100), '▰'.repeat(4) + '▱'.repeat(4));
  const sections = ['HP: 93.4/100', ui.progress(93.4, 100), '> dica'];
  const before = structuredClone(sections), result = ui.card('BATALHA', sections);
  assert.deepEqual(sections, before);
  assert.ok(result.includes('`93.4/100`') && result.includes('`' + ui.progress(93.4, 100) + '`'));
  assert.ok(result.endsWith('> 🌹 dica'));
});

test('status brackets contain only their colored indicator', () => {
  assert.equal(ui.badge(true), '`〔 🟢 〕`'); assert.equal(ui.badge(false), '`〔 🔴 〕`');
  assert.doesNotMatch(ui.badge(true) + ui.badge(false), /ON|OFF|[0-9]/u);
});

test('greetings and time use the actual supplied instant in Sao Paulo', () => {
  for (const [hour, text] of [['03', 'madrugada'], ['12', 'Bom dia'], ['18', 'Boa tarde'], ['23', 'Boa noite']])
    assert.ok(ui.greeting(new Date(`2026-10-25T${hour}:00:00Z`)).includes(text));
  assert.equal(ui.clock(new Date('2026-10-25T12:00:00Z')), '09:00');
});

test('varied narrative never repeats consecutively and never consumes game Math.random', t => {
  t.mock.method(Math, 'random', () => { throw Error('game RNG must stay untouched'); });
  for (const outcome of ['win', 'loss']) {
    let prior;
    for (let index = 0; index < 12; index++) {
      const phrase = ui.flavor(outcome, () => 0); assert.notEqual(phrase, prior); prior = phrase;
    }
  }
  assert.ok(ui.flavor('win', () => { throw Error('decorative RNG unavailable'); }));
});

test('money is virtual by default while the formatter supports explicit symbols', () => {
  assert.equal(ui.money(1500), '`1.500 WoK coin`');
  assert.equal(ui.money(1500, 'R$'), '`R$ 1.500`');
});
}

// ── test/ui-reactions.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createReactions } = require('../src/ui/reactions');
const ctx = id => ({ jid: '120000@g.us', msg: { key: { id, remoteJid: '120000@g.us', participant: '5511999@s.whatsapp.net' } } });

test('reactions alternate themes, retain the real message key and finish after processing', async () => {
  const ui = createReactions(), sent = [], sock = { sendMessage: async (jid, value) => sent.push({ jid, value }) };
  for (const id of ['a', 'b', 'c']) {
    const message = ctx(id), original = structuredClone(message);
    assert.equal(await ui.run(sock, message, { category: 'adm' }, async () => 42), 42);
    await ui.drain(); assert.deepEqual(message, original);
  }
  assert.deepEqual(sent.map(item => item.value.react.text), ['🐺', '✅', '🌹', '✅', '🛡️', '✅']);
  assert.deepEqual(sent[0].value.react.key, ctx('a').msg.key);
});

test('a reaction transport failure never changes command execution or result', async () => {
  const ui = createReactions(), sock = { sendMessage: async () => { throw Error('offline'); } }; let calls = 0;
  assert.equal(await ui.run(sock, ctx('offline'), {}, async () => { calls++; return 'saved'; }), 'saved');
  await ui.drain(); assert.equal(calls, 1);
});

test('a command rejection propagates unchanged and does not receive a completion mark', async () => {
  const ui = createReactions(), sent = [], failure = Error('business failure');
  await assert.rejects(ui.run({ sendMessage: async (_, value) => sent.push(value.react.text) }, ctx('fail'), {}, async () => { throw failure; }), error => error === failure);
  await ui.drain(); assert.deepEqual(sent, ['🐺']);
});

test('a handler that reports a handled failure gets a failure reaction instead of a success mark', async () => {
  const ui = createReactions(), sent = [], result = { ok: false };
  assert.equal(await ui.run({ sendMessage: async (_, value) => sent.push(value.react.text) }, ctx('handled-failure'), {}, async () => result), result);
  await ui.drain(); assert.deepEqual(sent, ['🐺', '❌']);
});

test('duplicate deliveries do not repeat reactions and history remains bounded', async () => {
  let clock = 0; const ui = createReactions({ now: () => clock, maxEntries: 2 }), sent = [];
  const sock = { sendMessage: async (_, value) => sent.push(value.react.text) };
  await ui.run(sock, ctx('a'), {}, async () => {}); await ui.drain();
  await ui.run(sock, ctx('a'), {}, async () => {}); await ui.drain(); assert.equal(sent.length, 2);
  for (const id of ['b', 'c', 'd']) await ui.run(sock, ctx(id), {}, async () => {});
  await ui.drain(); assert.ok(ui.size() <= 2);
  clock = 120001; await ui.run(sock, ctx('new'), {}, async () => {}); await ui.drain(); assert.equal(ui.size(), 1);
});

test('stalled optional reactions time out without blocking the command', async () => {
  const ui = createReactions({ timeout: 5 });
  assert.equal(await ui.run({ sendMessage: () => new Promise(() => {}) }, ctx('slow'), {}, async () => 'finished'), 'finished');
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.deepEqual(await ui.drain(), [false]);
});

test('invalid or cross-chat keys never emit a reaction', async () => {
  const ui = createReactions(); let calls = 0; const sock = { sendMessage: async () => calls++ };
  await ui.run(sock, { jid: 'other@g.us', msg: ctx('a').msg }, {}, async () => {});
  await ui.run(sock, { jid: '120000@g.us', msg: {} }, {}, async () => {});
  await ui.drain(); assert.equal(calls, 0);
});
}
