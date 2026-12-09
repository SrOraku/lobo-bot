'use strict';
// Junção de arquivos de teste pequenos (jogos e RP: arcade, alvo de ataque, itens de batalha, fases da lua e bônus de entrada).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/arcade.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createArcade } = require('../src/games/service');
const { start, advance, view } = require('../src/games/engine');
const { WORDS, QUIZ, ROUTES, ENDINGS } = require('../src/games/content');
const { CHARACTERS, QUESTIONS, nextQuestion } = require('../src/games/characters');

test('forca valida letras, impede repetição e finaliza vitória e derrota', () => {
  let state = start('forca', () => 0);
  assert.throws(() => advance('forca', state, '123'), /letra/);
  const first = advance('forca', state, 'a'); state = first.state;
  assert.throws(() => advance('forca', state, 'á'), /usada/);
  let result;
  for (const letter of new Set(WORDS[0][0])) if (letter !== 'a') { result = advance('forca', state, letter); state = result.state; }
  assert.equal(result.finished, true); assert.equal(result.won, true);
  state = start('forca', () => 0);
  for (const letter of 'bdfghj') { result = advance('forca', state, letter); state = result.state; }
  assert.equal(result.finished, true); assert.equal(result.won, false);
});
test('número secreto oferece pistas e respeita sete tentativas', () => {
  let state = start('adivinhar', () => 49);
  assert.throws(() => advance('adivinhar', state, '1.5'), /inteiro/);
  let result = advance('adivinhar', state, '40'); state = result.state;
  assert.equal(state.low, 41);
  assert.throws(() => advance('adivinhar', state, '39'), /pistas/);
  result = advance('adivinhar', state, '50'); assert.equal(result.won, true);
  state = start('adivinhar', () => 99);
  for (let i = 1; i <= 7; i++) { result = advance('adivinhar', state, String(i)); state = result.state; }
  assert.equal(result.finished, true); assert.equal(result.won, false);
});
test('quiz tem cinco perguntas distintas, explicações e placar correto', () => {
  let state = start('quiz', () => 0), result;
  assert.equal(new Set(state.deck).size, 5);
  assert.ok(view('quiz', state, '?').includes('?quiz'));
  for (let i = 0; i < 5; i++) {
    const answer = QUIZ[state.deck[state.round]][2] + 1;
    result = advance('quiz', state, String(answer)); state = result.state;
  }
  assert.equal(result.points, 50); assert.equal(result.won, true); assert.equal(result.finished, true);
});
test('todas as rotas de aventura são válidas e oito finais são alcançáveis', () => {
  const visited = new Set();
  function visit(node) {
    if (visited.has(node)) return; visited.add(node);
    if (ENDINGS[node]) return;
    assert.ok(ROUTES[node], node);
    for (const next of ROUTES[node][2]) visit(next);
  }
  visit('inicio');
  for (const ending of Object.keys(ENDINGS)) assert.ok(visited.has(ending), ending);
  let state = start('aventura');
  state = advance('aventura', state, '1').state;
  state = advance('aventura', state, '1').state;
  assert.equal(advance('aventura', state, '1').won, true);
});
test('akinator identifica todo personagem pelas respostas, sem sorteio de hipótese', () => {
  for (let target = 0; target < CHARACTERS.length; target++) {
    let state = start('akinator'), loops = 0;
    while (state.candidates.length > 1 && nextQuestion(state) !== -1) {
      assert.ok(loops++ < QUESTIONS.length);
      const key = QUESTIONS[nextQuestion(state)][0];
      state = advance('akinator', state, CHARACTERS[target][1].includes(key) ? 'sim' : 'não').state;
    }
    assert.deepEqual(state.candidates, [target]);
    assert.equal(advance('akinator', state, 'sim').won, true);
  }
});
test('partidas persistem, isolam chats, deduplicam pontos e aplicam cooldown', t => {
  const db = new Database(':memory:'); t.after(() => db.close()); runMigrations(db);
  let clock = 100000, id = 0;
  let arcade = createArcade(db, { now: () => clock, pick: () => 0 });
  const play = (chat, input, event = String(++id)) => arcade.play(chat, 'user', 'Lobo', 'adivinhar', input, event, '!');
  play('A', ''); play('B', '');
  arcade = createArcade(db, { now: () => clock, pick: () => 0 });
  assert.ok(play('A', 'status').includes('*Tentativas:* `0/7`'));
  assert.throws(() => play('A', '500'), /inteiro/);
  assert.ok(play('A', '1', 'win').includes('Acertou'));
  assert.equal(play('A', '1', 'win'), null);
  assert.equal(arcade.profile('A', 'user').points, 37);
  assert.equal(arcade.profile('B', 'user'), undefined);
  assert.throws(() => play('A', ''), /Aguarde/);
  clock += 61000; play('A', '');
  assert.ok(play('A', 'parar').includes('preservados'));
  assert.equal(arcade.profile('A', 'user').points, 37);
  assert.equal(arcade.ranking('A').length, 1);
  assert.ok(play('B', 'status').includes('*Tentativas:* `0/7`'));
});
}

// ── test/atacar-target.test.js ──
{

// !atacar aceita o oponente marcado (@), respondendo a uma mensagem dele ou pelo número digitado.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const GROUP = '120363000000000051@g.us';
const ME = '5511999912345@s.whatsapp.net', FOE = '5511888812345@s.whatsapp.net', OTHER = '5511777712345@s.whatsapp.net';
const BOT = '5543000000000@s.whatsapp.net', LID = '123456789012345@lid', STRANGER = '5511666612345';

function loadWolf(known) {
  const filename = path.join(__dirname, '..', 'src/commands/wolf.js');
  const loaded = new Module(filename, module), native = Module.createRequire(filename);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  const mocks = {
    '../utils/database': { getUser: jid => known.includes(jid) ? { jid } : undefined, db: { prepare: () => ({ get: () => undefined }) } },
    '../isolation/context': { current: () => GROUP },
  };
  loaded.require = name => Object.hasOwn(mocks, name) ? mocks[name] : native(name);
  loaded._compile(fs.readFileSync(filename, 'utf8'), filename);
  return loaded.exports;
}

const sock = { user: { id: '5543000000000:9@s.whatsapp.net' } };
function ctx(args = [], { mention, reply, wrapper = 'extendedTextMessage' } = {}) {
  const info = {};
  if (mention) info.mentionedJid = [].concat(mention);
  if (reply) { info.quotedMessage = { conversation: 'oi' }; info.participant = reply; }
  const message = wrapper === 'image' ? { imageMessage: { caption: '!atacar', contextInfo: info } } : { extendedTextMessage: { text: '!atacar', contextInfo: info } };
  return { jid: GROUP, sender: ME, args, msg: { key: { id: 'x' }, message } };
}

test('!atacar @pessoa continua funcionando com a marcação do WhatsApp', () => {
  const { resolveOpponent } = loadWolf([]);
  assert.equal(resolveOpponent(sock, ctx(['@5511888812345'], { mention: [FOE] })), FOE);
  assert.equal(resolveOpponent(sock, ctx([], { mention: [LID] })), LID, 'identificação por LID, não só telefone');
});

test('a marcação vale em qualquer tipo de mensagem e ignora o bot e o próprio atacante', () => {
  const { resolveOpponent } = loadWolf([]);
  assert.equal(resolveOpponent(sock, ctx([], { mention: [FOE], wrapper: 'image' })), FOE);
  assert.equal(resolveOpponent(sock, ctx([], { mention: ['5543000000000:9@s.whatsapp.net', FOE] })), FOE);
  assert.equal(resolveOpponent(sock, ctx([], { mention: [ME, OTHER] })), OTHER);
  assert.equal(resolveOpponent(sock, ctx([], { mention: [BOT] })), null, 'o bot não é um oponente');
});

test('!atacar respondendo à mensagem de alguém escolhe essa pessoa', () => {
  const { resolveOpponent } = loadWolf([]);
  assert.equal(resolveOpponent(sock, ctx([], { reply: FOE })), FOE);
  assert.equal(resolveOpponent(sock, ctx([], { reply: FOE, mention: [OTHER] })), OTHER, 'a marcação explícita tem prioridade');
  assert.equal(resolveOpponent(sock, ctx([], { reply: BOT })), null);
});

test('!atacar com o número digitado só aceita quem já é conhecido', () => {
  const { resolveOpponent } = loadWolf([FOE]);
  assert.equal(resolveOpponent(sock, ctx(['5511888812345'])), FOE);
  assert.equal(resolveOpponent(sock, ctx(['@+5511888812345'])), FOE);
  assert.equal(resolveOpponent(sock, ctx([STRANGER])), null, 'número desconhecido não cria adversário fantasma');
  assert.equal(resolveOpponent(sock, ctx(['oi', '123'])), null);
  assert.equal(resolveOpponent(sock, ctx([])), null);
});
}

// ── test/wolf-battle-items.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SHOP_ITEMS, CATEGORIES, getShopItem, shopPage } = require('../src/economy/shop-catalog');

test('novos itens de batalha estão na loja (IDs 19–22)', () => {
  for (const id of [19, 20, 21, 22]) {
    const item = getShopItem(id);
    assert.ok(item, `item ${id} não encontrado`);
    assert.equal(item.category, 'batalha', `item ${id} deve ser categoria batalha`);
    assert.ok(item.price > 0, `item ${id} deve ter preço positivo`);
  }
});

test('soro dos lobos é heal-partial com amount 15', () => {
  const item = getShopItem(19);
  assert.equal(item.type, 'heal-partial');
  assert.equal(item.amount, 15);
});

test('cristal do poder é effect/battle_power com multiplier 1.25', () => {
  const item = getShopItem(20);
  assert.equal(item.type, 'effect');
  assert.equal(item.effect, 'battle_power');
  assert.equal(item.multiplier, 1.25);
  assert.ok(item.duration > 0);
  assert.ok(item.effectLabel, 'deve ter effectLabel');
});

test('escudo da batalha é effect/battle_armor com multiplier 0.7', () => {
  const item = getShopItem(21);
  assert.equal(item.type, 'effect');
  assert.equal(item.effect, 'battle_armor');
  assert.equal(item.multiplier, 0.7);
  assert.ok(item.duration > 0);
});

test('totem da ressurreição é effect/battle_totem com duração de 30 dias', () => {
  const item = getShopItem(22);
  assert.equal(item.type, 'effect');
  assert.equal(item.effect, 'battle_totem');
  const thirtyDays = 30 * 24 * 3600 * 1000;
  assert.equal(item.duration, thirtyDays);
});

test('título guerreiro lunar existe e é do tipo title', () => {
  const item = getShopItem(23);
  assert.ok(item, 'item 23 não encontrado');
  assert.equal(item.type, 'title');
  assert.equal(item.titleId, 'guerreiro-lunar');
});

test('categoria batalha está registrada em CATEGORIES', () => {
  assert.ok(Object.hasOwn(CATEGORIES, 'batalha'), 'categoria batalha não registrada');
});

test('shopPage com categoria batalha retorna apenas itens de batalha', () => {
  const page = shopPage(['batalha']);
  assert.ok(page.items.length > 0, 'nenhum item na categoria batalha');
  for (const item of page.items) {
    assert.equal(item.category, 'batalha');
  }
});

test('todos os itens têm id único, nome e descrição', () => {
  const ids = new Set();
  for (const item of SHOP_ITEMS) {
    assert.ok(!ids.has(item.id), `id duplicado: ${item.id}`);
    ids.add(item.id);
    assert.ok(typeof item.name === 'string' && item.name.length > 0, `item ${item.id} sem nome`);
    assert.ok(typeof item.description === 'string' && item.description.length > 0, `item ${item.id} sem descrição`);
  }
});

test('shopPage sem argumento retorna todos os itens com paginação', () => {
  const page = shopPage([]);
  assert.ok(page.total >= 23, `esperado ≥23 itens, encontrado ${page.total}`);
  assert.ok(page.pages >= 1);
  assert.equal(page.category, 'todos');
});
}

// ── test/wolf-moon-phase.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { moonPhase, moonEffects, applyBattleEffects } = require('../src/wolves/moon-phase');

// Known new moon: January 6, 2000 at 18:14 UTC — fraction should be ~0
test('lua nova no epoch de referência', () => {
  const EPOCH = 947182440000;
  const phase = moonPhase(EPOCH);
  assert.equal(phase.id, 'nova');
  assert.ok(phase.fraction < 0.001, `fraction esperada ≈ 0, foi ${phase.fraction}`);
});

// Half-cycle forward should be near full moon
test('meia lua depois do epoch é lua cheia', () => {
  const EPOCH = 947182440000;
  const PERIOD = 29.53058867 * 86400000;
  const phase = moonPhase(EPOCH + PERIOD / 2);
  assert.equal(phase.id, 'cheia');
});

test('quarto crescente entre nova e cheia', () => {
  const EPOCH = 947182440000;
  const PERIOD = 29.53058867 * 86400000;
  const phase = moonPhase(EPOCH + PERIOD * 0.2);
  assert.equal(phase.id, 'quarto_crescente');
});

test('quarto minguante entre cheia e nova', () => {
  const EPOCH = 947182440000;
  const PERIOD = 29.53058867 * 86400000;
  const phase = moonPhase(EPOCH + PERIOD * 0.7);
  assert.equal(phase.id, 'quarto_minguante');
});

test('fração fica em [0, 1)', () => {
  for (let i = 0; i < 100; i++) {
    const { fraction } = moonPhase(Date.now() + i * 1_000_000);
    assert.ok(fraction >= 0 && fraction < 1, `fraction fora do intervalo: ${fraction}`);
  }
});

test('efeitos da lua cheia: attackMult 1.2, counterMult 1.0, xpMult 1.0', () => {
  const EPOCH = 947182440000;
  const PERIOD = 29.53058867 * 86400000;
  const moon = moonEffects(EPOCH + PERIOD / 2);
  assert.equal(moon.attackMult, 1.2);
  assert.equal(moon.counterMult, 1.0);
  assert.equal(moon.xpMult, 1.0);
});

test('efeitos do quarto crescente: attackMult 0.9', () => {
  const EPOCH = 947182440000;
  const PERIOD = 29.53058867 * 86400000;
  const moon = moonEffects(EPOCH + PERIOD * 0.2);
  assert.equal(moon.attackMult, 0.9);
});

test('efeitos do quarto minguante: counterMult 1.15', () => {
  const EPOCH = 947182440000;
  const PERIOD = 29.53058867 * 86400000;
  const moon = moonEffects(EPOCH + PERIOD * 0.7);
  assert.equal(moon.counterMult, 1.15);
});

test('applyBattleEffects: lua cheia aumenta dano de ataque em 20%', () => {
  const moon = { attackMult: 1.2, counterMult: 1.0 };
  const base = { atkDamage: 10, defDamage: 5, atkWolvesAfter: 95, defWolvesAfter: 90, winner: 'attacker' };
  const result = applyBattleEffects(base, { attackerWolves: 100, defenderWolves: 100, moon });
  assert.equal(result.atkDamage, 12); // 10 × 1.2
  assert.equal(result.defDamage, 5);  // sem mudança
  assert.equal(result.defWolvesAfter, 88); // 100 - 12
  assert.equal(result.atkWolvesAfter, 95); // 100 - 5
});

test('applyBattleEffects: quarto minguante aumenta contra-ataque em 15%', () => {
  const moon = { attackMult: 1.0, counterMult: 1.15 };
  const base = { atkDamage: 10, defDamage: 10, atkWolvesAfter: 90, defWolvesAfter: 90, winner: 'draw' };
  const result = applyBattleEffects(base, { attackerWolves: 100, defenderWolves: 100, moon });
  assert.equal(result.defDamage, 12); // 10 × 1.15 arredondado
  assert.equal(result.atkDamage, 10); // sem mudança
});

test('applyBattleEffects: cristal do poder (atkPower 1.25) multiplica dano', () => {
  const moon = { attackMult: 1.0, counterMult: 1.0 };
  const base = { atkDamage: 20, defDamage: 5, atkWolvesAfter: 95, defWolvesAfter: 80, winner: 'attacker' };
  const result = applyBattleEffects(base, { attackerWolves: 100, defenderWolves: 100, moon, atkPower: 1.25 });
  assert.equal(result.atkDamage, 25); // 20 × 1.25
});

test('applyBattleEffects: escudo da batalha (defArmor 0.7) reduz dano recebido', () => {
  const moon = { attackMult: 1.0, counterMult: 1.0 };
  const base = { atkDamage: 20, defDamage: 5, atkWolvesAfter: 95, defWolvesAfter: 80, winner: 'attacker' };
  const result = applyBattleEffects(base, { attackerWolves: 100, defenderWolves: 100, moon, defArmor: 0.7 });
  assert.equal(result.atkDamage, 14); // 20 × 0.7
  assert.equal(result.defWolvesAfter, 86); // 100 - 14
});

test('applyBattleEffects: dano mínimo de ataque é 1', () => {
  const moon = { attackMult: 0.001, counterMult: 0.001 };
  const base = { atkDamage: 1, defDamage: 1, atkWolvesAfter: 99, defWolvesAfter: 99, winner: 'draw' };
  const result = applyBattleEffects(base, { attackerWolves: 100, defenderWolves: 100, moon });
  assert.ok(result.atkDamage >= 1);
});

test('todas as fases têm emoji, nome e description definidos', () => {
  const EPOCH = 947182440000;
  const PERIOD = 29.53058867 * 86400000;
  const offsets = [0, 0.0625, 0.4375, 0.5625, 0.9375].map(f => EPOCH + PERIOD * f);
  for (const ts of offsets) {
    const moon = moonEffects(ts);
    assert.ok(moon.emoji, `sem emoji para fraction ${moon.fraction}`);
    assert.ok(moon.name, `sem nome para fraction ${moon.fraction}`);
    assert.ok(typeof moon.description === 'string' && moon.description.length > 5);
    assert.ok(typeof moon.attackMult === 'number');
    assert.ok(typeof moon.counterMult === 'number');
    assert.ok(typeof moon.xpMult === 'number');
  }
});
}

// ── test/entry-bonus.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// O banco do projeto é persistente entre execuções; cada teste usa grupos novos.
const freshGroup = () => `120363${Date.now()}${Math.floor(Math.random() * 1e6)}@g.us`;

test('bônus de entrada: uma vez por pessoa em cada grupo, mesmo saindo e voltando', () => {
  const db = require('../src/utils/database');
  const context = require('../src/isolation/context');
  const group = freshGroup(), other = freshGroup();
  const phone = '5511987650001@s.whatsapp.net', lid = `${Date.now()}@lid`;
  const bonus = jid => db.db.prepare('SELECT COUNT(*) n FROM gold_transactions WHERE to_jid=? AND reason=?').get(jid, 'Bônus de entrada no grupo').n;

  context.run(group, () => {
    db.upsertUser(phone, 'Luna');
    const before = db.getUser(phone).gold;
    assert.equal(db.grantEntryBonus(group, [phone, lid, null], phone, 500), true);
    assert.equal(db.getUser(phone).gold, before + 500);
    assert.equal(bonus(phone), 1, 'o crédito entra no histórico de transações');
    // Saiu e voltou pelo link: nada de novo, nem pelo telefone nem pelo LID.
    assert.equal(db.grantEntryBonus(group, [phone], phone, 500), false);
    assert.equal(db.grantEntryBonus(group, [lid], lid, 500), false);
    assert.equal(db.getUser(phone).gold, before + 500);
    assert.equal(bonus(phone), 1);
  });
  // Em outro grupo a pessoa recebe normalmente: cada grupo tem a própria carteira.
  context.run(other, () => {
    db.upsertUser(phone, 'Luna');
    const before = db.getUser(phone).gold;
    assert.equal(db.grantEntryBonus(other, [phone], phone, 500), true);
    assert.equal(db.getUser(phone).gold, before + 500);
  });
  // Entradas inválidas não creditam nem marcam nada.
  context.run(group, () => {
    const someone = '5511987650002@s.whatsapp.net';
    for (const [ids, to, amount] of [[[], someone, 500], [[null, ''], someone, 500], [[someone], '', 500], [[someone], someone, 0], [[someone], someone, -5], [[someone], someone, 1.5]])
      assert.equal(db.grantEntryBonus(group, ids, to, amount), false);
    assert.equal(db.db.prepare('SELECT COUNT(*) n FROM entry_bonus WHERE chat_jid=? AND user_jid=?').get(group, someone).n, 0);
  });
});

test('a entrada no grupo passa telefone e LID da pessoa para o bônus', async () => {
  const file = path.join(__dirname, '../src/handlers/groupEvents.js');
  const native = require('node:module').createRequire(file), loaded = { exports: {} }, grants = [], sent = [];
  const replaces = {
    '../utils/database': { upsertUser() {}, grantEntryBonus: (...args) => { grants.push(args); return grants.length === 1; }, getStrategy: () => ({}), getGroup: () => ({ name: 'Matilha' }) },
    '../utils/helpers': { cleanJid: j => String(j).replace(/:\d+@/, '@'), getNumber: j => j.split('@')[0], logger: { error() {}, warn() {} } },
    '../activations/manager': { manager: { isEnabled: (_, feature) => feature === 'bemvindo' } },
    '../security/groups/service': { security: () => ({ engine: { participants: async () => {} } }) },
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module: loaded, __dirname: path.dirname(file), process, require: id => replaces[id] || native(id) });
  const sock = { sendMessage: async (_, content) => sent.push(content) };
  const group = freshGroup();
  const previous = process.env.GOLD_START; process.env.GOLD_START = '250';
  try {
    const participant = { id: '777777@lid', phoneNumber: '5511987650003:4@s.whatsapp.net', lid: '777777@lid' };
    await loaded.exports.handleGroupParticipantsUpdate(sock, { id: group, action: 'add', participants: [participant] });
    await loaded.exports.handleGroupParticipantsUpdate(sock, { id: group, action: 'add', participants: [participant] });
  } finally { if (previous === undefined) delete process.env.GOLD_START; else process.env.GOLD_START = previous; }
  // Os valores nascem dentro do vm (outro realm); compara pelo conteúdo.
  assert.equal(JSON.stringify(grants[0]), JSON.stringify([group, ['777777@lid', '5511987650003@s.whatsapp.net', '777777@lid'], '777777@lid', 250]));
  assert.equal(grants.length, 2);
  assert.equal(sent.length, 2, 'as boas-vindas continuam saindo nas duas entradas; só o WoK não se repete');
});
}
