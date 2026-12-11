'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const model = require('../src/forest/model');
const genetics = require('../src/lineage/genetics');
const { moonPhase } = require('../src/wolves/moon-phase');
const { createForest, MATERIAL_DAILY_CAP } = require('../src/forest/service');
const { companionPassive } = require('../src/lineage/service');
const { createForestHandlers } = require('../src/commands/forest');
const { attachUniversalStore } = require('../src/services/universal-currency');
const { createMissions, periods } = require('../src/missions/service');

// Ecossistema integrado: Floresta Viva → materiais → mochila RP → oficina → itens de batalha / mercado → missões.
const CHAT = '120363000000000041@g.us', OTHER_CHAT = '120363000000000042@g.us';
const USER = '5511999990041@s.whatsapp.net', FRIEND = '5511888880041@s.whatsapp.net';
const START = Date.parse('2026-11-23T15:00:00Z'), HOUR = model.HOUR, DAY = 24 * HOUR;
const genome = text => Object.fromEntries(['K', 'A', 'D', 'G', 'L'].map((gene, index) => [gene, text.split(' ')[index].split('')]));
let addon;
const addonModules = () => addon ||= Promise.all(['store.js', 'game/service.js'].map(file => import('../addons/alcateia/src/' + file))).then(parts => Object.assign({}, ...parts));

function apiFor(raw) {
  const db = createScopedDatabase(raw);
  return {
    db,
    getUser: jid => db.prepare('SELECT * FROM users WHERE jid=?').get(jid),
    addGold: (jid, amount) => db.prepare('UPDATE users SET gold=gold+? WHERE jid=?').run(amount, jid),
    addXP: (jid, amount) => db.prepare('UPDATE users SET xp=xp+? WHERE jid=?').run(amount, jid),
    logGoldTransaction: (from, to, amount, reason) => db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES(?,?,?,?)').run(from, to, amount, reason),
  };
}

async function fixture(t, { random = () => 0, game = false } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-ecosystem-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const raw = new Database(path.join(directory, 'bot.sqlite'));
  runMigrations(raw);
  t.after(() => raw.close());
  const api = apiFor(raw);
  for (const chat of [CHAT, OTHER_CHAT]) for (const jid of [USER, FRIEND])
    context.run(chat, () => api.db.prepare('INSERT INTO users(jid,name,gold,xp) VALUES(?,?,?,?)').run(jid, 'Lobo', 500, 0));
  let time = START, counter = 0;
  const forest = createForest(api, { now: () => time, random });
  const act = (kind, jid = USER, chat = CHAT) => forest.act(chat, jid, 'Lobo', kind, 'forest-' + ++counter);
  const stash = (jid = USER, chat = CHAT) => Object.fromEntries(raw.prepare('SELECT item,qty FROM material_stash WHERE chat_jid=? AND wallet_jid=? ORDER BY item').all(chat, jid).map(row => [row.item, row.qty]));
  const result = { raw, api, forest, act, stash, advance: ms => { time += ms; }, now: () => time, missions: () => createMissions(api, { now: () => time }) };
  if (game) {
    const real = await addonModules();
    const store = attachUniversalStore(new real.Store(path.join(directory, 'game.json')), api);
    const service = new real.GameService({ store: store.scoped(CHAT), rng: () => 0.9 });
    result.run = (text, jid = USER, eventId = 'game-' + ++counter) => {
      const [command, ...args] = text.split(' ');
      time += 60_000; // um minuto entre comandos: o anti-spam do jogo não interfere
      return context.run(CHAT, () => service.execute({ command, args, argText: args.join(' '), actor: { jid, name: 'Lobo' }, chatId: CHAT, eventId, now: time }));
    };
    result.player = (jid = USER) => JSON.parse(raw.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(CHAT).state).players[jid];
    result.state = () => JSON.parse(raw.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(CHAT).state);
  }
  return result;
}

test('coleta pura: a ecologia decide o que a floresta rende, com teto de chance e estações', () => {
  const base = { ...model.initialState(START), v: 0.6, p: 0.6, w: 0.5, h: 0.4 };
  assert.deepEqual(model.harvest('cacar', base, START, () => 0), [{ item: 'couro', qty: 1 }]);
  assert.deepEqual(model.harvest('cacar', { ...base, p: 0.1 }, START, () => 0), [], 'sem presas não há couro');
  assert.deepEqual(model.harvest('plantar', base, START, () => 0).map(entry => entry.item), ['fibra', 'resina']);
  assert.deepEqual(model.harvest('patrulhar', base, START, () => 0), [{ item: 'prisma', qty: 1 }]);
  assert.deepEqual(model.harvest('plantar', { ...base, v: 1 }, START, () => 0.95), [], 'nunca é garantido (teto de 95%)');
  // Inverno rende menos que a primavera para o mesmo estado.
  const chance = season => {
    let low = 0, high = 1;
    for (let i = 0; i < 30; i++) { const mid = (low + high) / 2; if (model.harvest('patrulhar', { ...base, season }, START, () => mid).length) low = mid; else high = mid; }
    return low;
  };
  assert.ok(chance('inverno') < chance('primavera'));
  assert.ok(Math.abs(chance('primavera') - Math.min(model.HARVEST_CHANCE_CAP, (0.15 + 0.7 * 0.4) * model.SEASONS.primavera.growth)) < 1e-6);
  assert.throws(() => model.harvest('voar', base, START), /desconhecida/);
});

test('traços raros da genética viram habilidades passivas na coleta', () => {
  const base = { ...model.initialState(START), season: 'primavera', h: 0 };
  const chance = (0.15 + 0.7 * 0) * model.SEASONS.primavera.growth;
  const just = chance + 0.05; // falha sem bônus, acerta com +15 pontos
  assert.deepEqual(model.harvest('patrulhar', base, START, () => just), []);
  assert.deepEqual(model.harvest('patrulhar', base, START, () => just, 'estrela'), [{ item: 'prisma', qty: 1 }]);
  const rolls = [0.99, 0];
  const sequence = () => { const values = [...rolls]; return () => values.shift(); };
  assert.deepEqual(model.harvest('patrulhar', base, START, sequence()), [], 'sem o Olhar Duplo, uma só tentativa');
  assert.deepEqual(model.harvest('patrulhar', base, START, sequence(), 'hetero'), [{ item: 'prisma', qty: 1 }]);
  let full = START;
  while (moonPhase(full).id !== 'cheia') full += HOUR;
  let other = START;
  while (moonPhase(other).id === 'cheia') other += HOUR;
  assert.deepEqual(model.harvest('patrulhar', { ...base, h: 0.5 }, full, () => 0, 'lunar'), [{ item: 'prisma', qty: 2 }]);
  assert.deepEqual(model.harvest('patrulhar', { ...base, h: 0.5 }, other, () => 0, 'lunar'), [{ item: 'prisma', qty: 1 }]);
  for (const mark of Object.keys(genetics.MARKS)) {
    const traits = genetics.phenotype({ genome: genome('KK AA DD GG LL'), mark });
    assert.equal(traits.passive.mark, mark);
    assert.ok(traits.passive.name && traits.passive.description);
  }
  assert.equal(genetics.phenotype({ genome: genome('KK AA DD GG LL'), mark: null }).passive, null);
});

test('ações da floresta guardam materiais no armazém, com teto diário, missão e isolamento por chat', async t => {
  const f = await fixture(t);
  f.forest.snapshot(CHAT);
  const hunt = f.act('cacar');
  assert.deepEqual(hunt.materials, [{ item: 'couro', qty: 1 }]);
  const plant = f.act('plantar');
  assert.deepEqual(plant.materials.map(entry => entry.item), ['fibra', 'resina']);
  assert.deepEqual(f.stash(), { couro: 1, fibra: 1, resina: 1 });
  assert.deepEqual(f.forest.stash(CHAT, USER), [{ item: 'couro', qty: 1 }, { item: 'fibra', qty: 1 }, { item: 'resina', qty: 1 }]);
  assert.deepEqual(f.stash(USER, OTHER_CHAT), {}, 'armazém isolado por chat');
  assert.equal(f.missions().list(CHAT, USER).find(item => item.id === 'd-floresta').progress, 2);
  // Teto diário: com 9 materiais registrados hoje, a próxima coleta só guarda 1.
  f.raw.prepare('INSERT INTO forest_harvest(chat_jid,event_id,user_jid,item,qty,day_key,at) VALUES(?,?,?,?,?,?,?)').run(CHAT, 'seed', USER, 'fibra', MATERIAL_DAILY_CAP - 4, periods(f.now()).day, f.now());
  f.advance(3 * HOUR);
  const capped = f.act('plantar');
  assert.equal(capped.materials.length, 1);
  assert.equal(capped.materialsCapped, true);
  f.advance(3 * HOUR);
  assert.deepEqual(f.act('patrulhar').materials, [], 'teto atingido');
  // A galhada do Cervo Branco não conta no teto diário.
  const state = JSON.parse(f.raw.prepare('SELECT state FROM forest_state WHERE chat_jid=?').get(CHAT).state);
  f.raw.prepare('UPDATE forest_state SET state=? WHERE chat_jid=?').run(JSON.stringify({ ...state, legend: { id: 'cervo', until: f.now() + HOUR, by: null } }), CHAT);
  assert.deepEqual(f.forest.sight(CHAT, USER, 'Lobo', 'sight-1').materials, [{ item: 'galhada', qty: 1 }]);
  assert.equal(f.stash().galhada, 1);
});

test('lobo companheiro com traço raro usa a habilidade na coleta só com o talento ativo', async t => {
  const f = await fixture(t, { random: () => 0.8 }); // caçar na primavera: 72% de chance; com a Estrela-Guia, 87%
  f.forest.snapshot(CHAT);
  const plant = (mark, fedAt) => f.raw.prepare(`INSERT INTO lineage_wolves(chat_jid,owner_jid,name,genome,mark,generation,parent_a,parent_b,born_at,fed_at,played_at,bond,bred_at,status,active)
    VALUES(?,?,?,?,?,1,NULL,NULL,?,?,?,50,NULL,'toca',1)`).run(CHAT, USER, 'Brisa', JSON.stringify(genome('kk Aa Dd gg Ls')), mark, START - 10 * DAY, fedAt, fedAt).lastInsertRowid;
  const id = plant('estrela', START);
  assert.deepEqual(companionPassive(f.raw, CHAT, USER, START), { ...genetics.PASSIVES.estrela, mark: 'estrela', wolf: 'Brisa' });
  assert.equal(companionPassive(f.raw, CHAT, FRIEND, START), null);
  const result = f.act('cacar');
  assert.deepEqual(result.materials, [{ item: 'couro', qty: 1 }]);
  assert.equal(result.passive.wolf, 'Brisa');
  assert.deepEqual(f.act('cacar', FRIEND).materials, [], 'sem o companheiro, o mesmo sorteio não rende');
  f.raw.prepare('UPDATE lineage_wolves SET fed_at=? WHERE id=?').run(START - 21 * HOUR, id);
  assert.equal(companionPassive(f.raw, CHAT, USER, START), null, 'faminto não usa a habilidade');
});

test('ponte: o armazém chega à mochila RP numa ação da cidade, uma única vez e só se a ação valer', async t => {
  const f = await fixture(t, { game: true });
  f.forest.snapshot(CHAT);
  f.act('cacar'); f.advance(2 * HOUR); f.act('cacar'); f.act('plantar');
  assert.deepEqual(f.stash(), { couro: 2, fibra: 1, resina: 1 });
  // Comando fora da cidade não entrega nada.
  assert.notEqual((await f.run('rank')).type, 'error');
  assert.deepEqual(f.stash(), { couro: 2, fibra: 1, resina: 1 });
  // Primeira ação RP cria o perfil e recebe os materiais na mesma transação.
  const profile = await f.run('rp perfil');
  assert.notEqual(profile.type, 'error', profile.message);
  assert.deepEqual(profile.arrived.map(item => [item.id, item.qty]).sort(), [['couro', 2], ['fibra', 1], ['resina', 1]]);
  assert.deepEqual(f.stash(), {}, 'armazém baixado');
  assert.deepEqual(f.player().rp.inventory, { couro: 2, fibra: 1, resina: 1 });
  assert.equal(f.state().universalStash, undefined, 'nada de dados de passagem salvo no estado do jogo');
  assert.equal((await f.run('rp perfil')).arrived, undefined, 'não entrega duas vezes');
  // A oficina fabrica com os materiais da floresta e conta para a missão semanal.
  const crafted = await f.run('oficina fabricar couraca', USER, 'craft-msg');
  assert.equal(crafted.type, 'field-report', crafted.message);
  assert.equal(f.player().rp.inventory.couraca, 1);
  assert.equal(f.missions().list(CHAT, USER).find(item => item.id === 's-oficina').progress, 1);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM mission_events WHERE kind='craft'").get().n, 1);
  // Ação recusada: os novos materiais continuam no armazém.
  f.advance(3 * HOUR); f.act('patrulhar');
  const pending = f.stash();
  assert.ok(pending.prisma >= 1);
  const refused = await f.run('oficina fabricar totem');
  assert.equal(refused.type, 'error');
  assert.deepEqual(f.stash(), pending);
  assert.equal(f.player().rp.inventory.prisma, undefined);
  // Item de batalha fabricado vale na Alcateia.
  const used = await f.run('usar couraca');
  assert.equal(used.type, 'rp-use', used.message);
  assert.equal(used.arrived.find(item => item.id === 'prisma').qty, pending.prisma);
  assert.ok(f.player().boosts.some(boost => boost.type === 'defense' && boost.value === 0.2));
  // Saldo WoK coin intacto pela ponte: só a floresta pagou (moedas e XP), nada foi criado pela entrega.
  const wallet = f.raw.prepare('SELECT balance FROM universal_wallets WHERE chat_jid=? AND wallet_jid=?').get(CHAT, USER).balance;
  const forestCoins = f.raw.prepare("SELECT sum(coins) c FROM forest_actions WHERE chat_jid=? AND user_jid=?").get(CHAT, USER).c;
  assert.equal(wallet, 500 + forestCoins);
});

test('ponte: mochila cheia deixa o excedente no armazém', async t => {
  const f = await fixture(t, { game: true });
  f.forest.snapshot(CHAT);
  await f.run('rp perfil');
  const state = f.state();
  state.players[USER].rp.inventory.couro = 998;
  f.raw.prepare('UPDATE universal_game_states SET state=? WHERE chat_jid=?').run(JSON.stringify(state), CHAT);
  f.raw.prepare('INSERT INTO material_stash(chat_jid,wallet_jid,item,qty,updated_at) VALUES(?,?,?,?,?)').run(CHAT, USER, 'couro', 5, f.now());
  const result = await f.run('inventario');
  assert.deepEqual(result.arrived, [{ id: 'couro', name: 'Couro curtido', qty: 1 }]);
  assert.equal(f.player().rp.inventory.couro, 999);
  assert.deepEqual(f.stash(), { couro: 4 });
});

test('telas da floresta mostram coleta, armazém e habilidade sem expor dados de outros jogadores', async t => {
  const f = await fixture(t);
  const sent = [];
  const sock = { sendMessage: async (jid, payload) => { sent.push(payload.text); } };
  const handlers = createForestHandlers({ service: f.forest, prefix: () => '#' });
  const ctx = { jid: CHAT, sender: USER, pushName: 'Lobo', msg: { key: { id: 'cmd-1' } } };
  f.forest.snapshot(CHAT);
  await handlers.action('cacar')(sock, ctx);
  assert.match(sent.at(-1), /Coleta:\* 🟫 Couro curtido ×`?1`?/);
  assert.match(sent.at(-1), /#rp/);
  await handlers.panel(sock, ctx);
  assert.match(sent.at(-1), /No armazém:\* 🟫 Couro curtido ×`?1`?/);
  await handlers.panel(sock, { ...ctx, sender: FRIEND });
  assert.doesNotMatch(sent.at(-1), /No armazém/, 'cada um vê só o próprio armazém');
});
