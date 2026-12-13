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

// ── Fase 2: conquistas com dados reais, saúde econômica, !jornada e !saudewok ──
const { createProgression } = require('../src/progression/service');
const { SHOP_ITEMS } = require('../src/economy/shop-catalog');
const { createEconomyHealth, gini, dayOf } = require('../src/economy/health');
const ecosystemCommands = require('../src/commands/ecosystem');

test('conquistas: as quatro que nunca destravavam e as do ecossistema usam dados reais, uma única vez', async t => {
  const f = await fixture(t);
  const progress = createProgression(f.api, { now: f.now });
  const WATCHED = ['sobrevivente', 'negociante', 'explorador', 'intocavel', 'guardiao_floresta', 'testemunha', 'artesao', 'faroleiro'];
  const unlocked = (chat = CHAT, jid = USER) => context.run(chat, () => progress.refresh(chat, jid).map(item => item.id).filter(id => WATCHED.includes(id)));
  const inChat = (chat, fn) => context.run(chat, () => fn(f.api.db));
  assert.deepEqual(unlocked(), []);
  // Sobrevivente: vencer com 1 a 10 lobos vivos. Vitória folgada ou derrota não contam.
  inChat(CHAT, db => {
    const battle = db.prepare('INSERT INTO battle_log(attacker,defender,attacker_wolves_after,defender_wolves_after,result) VALUES(?,?,?,?,?)');
    battle.run(USER, FRIEND, 25, 0, 'attacker');
    battle.run(FRIEND, USER, 3, 6, 'attacker');
  });
  assert.deepEqual(unlocked(), []);
  inChat(CHAT, db => db.prepare('INSERT INTO battle_log(attacker,defender,attacker_wolves_after,defender_wolves_after,result) VALUES(?,?,?,?,?)').run(FRIEND, USER, 0, 7, 'defender'));
  assert.deepEqual(unlocked(), ['sobrevivente']);
  // Compras e escudos vêm do registro da loja WoK, só deste chat.
  const shield = SHOP_ITEMS.find(item => item.effect === 'shield'), plain = SHOP_ITEMS.find(item => item.effect !== 'shield');
  const buy = (chat, item, times) => inChat(chat, db => { for (let i = 0; i < times; i++) db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason) VALUES(?,?,?,?)').run(USER, 'shop', 10, 'Compra: ' + item.id); });
  buy(OTHER_CHAT, shield, 12);
  assert.deepEqual(unlocked(), [], 'compras de outro grupo não contam aqui');
  buy(CHAT, shield, 5); buy(CHAT, plain, 4);
  assert.deepEqual(unlocked(), ['intocavel']);
  buy(CHAT, plain, 1);
  assert.deepEqual(unlocked(), ['negociante']);
  // Missões resgatadas, karma, avistamento, fabricações e expedições.
  const claim = f.raw.prepare('INSERT INTO mission_claims VALUES(?,?,?,?,?,?,?,?)');
  for (let i = 0; i < 49; i++) claim.run(CHAT, USER, 'm' + i, 'p', 'claim-' + i, 0, 0, START);
  const forestRow = f.raw.prepare('INSERT INTO forest_actions(chat_jid,event_id,user_jid,name,kind,coins,xp,karma,day_key,at) VALUES(?,?,?,?,?,?,?,?,?,?)');
  forestRow.run(CHAT, 'f1', USER, 'Lobo', 'plantar', 0, 0, 20, '2026-11-23', START);
  forestRow.run(CHAT, 'f2', USER, 'Lobo', 'cacar', 0, 0, -5, '2026-11-23', START);
  const craft = f.raw.prepare('INSERT INTO mission_events VALUES(?,?,?,?,?,?,?,?)');
  for (let i = 0; i < 9; i++) craft.run(CHAT, USER, 'craft-' + i, 'craft', START, 'd', 'w', '{}');
  f.raw.prepare('INSERT INTO universal_game_states VALUES(?,?)').run(CHAT, JSON.stringify({ players: { [USER]: { fieldJournal: { completed: 2 } } } }));
  assert.deepEqual(unlocked(), [], 'perto não é o bastante');
  claim.run(CHAT, USER, 'm49', 'p', 'claim-49', 0, 0, START);
  forestRow.run(CHAT, 'f3', USER, 'Lobo', 'avistar', 0, 0, 15, '2026-11-23', START);
  craft.run(CHAT, USER, 'craft-9', 'craft', START, 'd', 'w', '{}');
  f.raw.prepare('UPDATE universal_game_states SET state=? WHERE chat_jid=?').run(JSON.stringify({ players: { [USER]: { fieldJournal: { completed: 3 } } } }), CHAT);
  assert.deepEqual(unlocked().sort(), ['artesao', 'explorador', 'faroleiro', 'guardiao_floresta', 'testemunha']);
  // Cada recompensa é paga uma única vez, no chat certo.
  assert.deepEqual(unlocked(), []);
  const paid = context.run(CHAT, () => f.api.db.prepare("SELECT reason,count(*) n FROM gold_transactions WHERE reason LIKE 'Conquista:%' GROUP BY reason").all());
  for (const id of WATCHED) assert.equal(paid.find(row => row.reason === 'Conquista: ' + id)?.n, 1, id);
  assert.deepEqual(unlocked(OTHER_CHAT).sort(), ['intocavel', 'negociante'], 'no outro grupo vale só o que aconteceu lá');
});

test('saúde econômica: retrato diário, concentração, fluxos registrados e mercado, sem identificar ninguém', async t => {
  const f = await fixture(t);
  assert.equal(gini([10, 10, 10, 10]), 0);
  assert.equal(gini([0, 0, 0, 100]), 0.75, 'carteiras zeradas contam na desigualdade');
  assert.equal(dayOf(Date.parse('2026-11-24T02:00:00Z')), '2026-11-23', 'o dia segue o horário de Brasília');
  const wallet = f.raw.prepare('INSERT INTO universal_wallets VALUES(?,?,?) ON CONFLICT(chat_jid,wallet_jid) DO UPDATE SET balance=excluded.balance');
  const people = Array.from({ length: 10 }, (_, i) => `55119000000${String(i).padStart(2, '0')}@s.whatsapp.net`);
  people.forEach(jid => wallet.run(CHAT, jid, 500));
  wallet.run(OTHER_CHAT, USER, 999_999);
  const health = createEconomyHealth(f.api.db, { now: f.now });
  assert.equal(health.snapshot(OTHER_CHAT), true);
  assert.equal(health.snapshot(CHAT), true);
  assert.equal(health.snapshot(CHAT), false, 'um retrato por dia');
  f.advance(8 * DAY);
  people.forEach((jid, i) => wallet.run(CHAT, jid, i === 9 ? 9_100 : 100));
  const at = sql => new Date(f.now() - sql).toISOString().slice(0, 19).replace('T', ' ');
  const log = (chat, from, to, amount, ago) => context.run(chat, () => f.api.db.prepare('INSERT INTO gold_transactions(from_jid,to_jid,amount,reason,created_at) VALUES(?,?,?,?,?)').run(from, to, amount, 'teste', at(ago)));
  log(CHAT, 'progression', people[0], 300, HOUR);
  log(CHAT, 'floresta', people[1], 300, DAY);
  log(CHAT, people[2], 'shop', 50, DAY);
  log(CHAT, people[3], people[4], 70, DAY);
  log(CHAT, 'progression', people[0], 5_000, 20 * DAY);
  log(OTHER_CHAT, 'progression', USER, 9_000, HOUR);
  f.raw.prepare('INSERT INTO security_audit(chat_jid,actor,action,details) VALUES(?,?,?,?)').run(CHAT, people[9], 'wok.issue', JSON.stringify({ amount: 200, target: people[9] }));
  f.raw.prepare('INSERT INTO universal_game_states VALUES(?,?)').run(CHAT, JSON.stringify({ players: {}, rp: { market: {
    seq: 3, burned: 7, listings: { 1: { id: '1', seller: people[1], item: 'couro', qty: 2, unit: 20 } },
    orders: { 2: { id: '2', buyer: people[2], item: 'tala', qty: 2, unit: 45 }, 3: { id: '3', buyer: people[3], item: 'fibra', qty: 1, unit: 9 } },
    log: [{ item: 'couro', qty: 2, unit: 20, fee: 2, at: f.now() - HOUR, kind: 'venda' }, { item: 'fibra', qty: 1, unit: 8, fee: 1, at: f.now() - 30 * DAY, kind: 'venda' }],
  } } }));
  const report = health.report(CHAT, { days: 7 });
  assert.equal(report.supply, 10_000);
  assert.equal(report.wallets, 10);
  assert.equal(report.average, 1_000);
  assert.equal(report.median, 100);
  assert.equal(report.topCount, 1);
  assert.equal(report.topShare, 91);
  assert.ok(report.gini > 0.7 && report.gini < 0.9, String(report.gini));
  assert.deepEqual(report.change, { since: dayOf(START), amount: 5_000, percent: 100 });
  assert.deepEqual(report.series.map(point => point.supply), [5_000, 10_000]);
  assert.deepEqual({ created: report.flows.created, destroyed: report.flows.destroyed, moved: report.flows.moved }, { created: 600, destroyed: 50, moved: 70 });
  assert.deepEqual(report.flows.sources.map(item => item.name).sort(), ['conquistas', 'floresta'], 'contas internas com nome legível');
  assert.deepEqual(report.flows.sinks, [{ name: 'loja', amount: 50 }]);
  assert.ok(report.signals.some(text => text.includes('circulação subiu 100% desde ' + dayOf(START).slice(8, 10) + '/' + dayOf(START).slice(5, 7))));
  assert.deepEqual(report.market, { listings: 1, orders: 2, escrow: 99, burned: 7, trades: 1, volume: 40 });
  assert.equal(report.issued, 200);
  assert.equal(report.signals.length, 4, report.signals.join(' | '));
  const text = JSON.stringify(report) + ecosystemCommands.renderHealth(report, '#');
  for (const jid of [...people, USER]) assert.ok(!text.includes(jid.split('@')[0]), 'nenhuma carteira identificada');
  assert.match(ecosystemCommands.renderHealth(report, '#'), /SAÚDE DA ECONOMIA[\s\S]*Concentração[\s\S]*Pontos de atenção/);
  // Outro grupo vê só os próprios números.
  const other = health.report(OTHER_CHAT);
  assert.equal(other.supply, 999_999);
  assert.equal(other.flows.created, 9_000);
  assert.equal(other.market.orders, 0);
});

test('!saudewok só para o dono e !jornada mostra o caminho de cada jogador entre floresta, cidade e mercado', async t => {
  const defs = [];
  ecosystemCommands.register(def => defs.push(def));
  const owner = defs.find(def => def.name === 'saudewok'), journey = defs.find(def => def.name === 'jornada');
  assert.equal(owner.minLevel, require('../src/middlewares/permissions').LEVELS.OWNER);
  assert.equal(owner.groupOnly, true);
  assert.ok(!journey.minLevel, 'qualquer jogador abre a própria jornada');
  const f = await fixture(t, { game: true });
  const sent = [];
  const sock = { sendMessage: async (jid, payload) => { sent.push(payload.text); } };
  const ctx = (sender, args = []) => ({ jid: CHAT, sender, pushName: 'Lobo', args, msg: { key: { id: 'cmd' } } });
  const health = createEconomyHealth(f.api.db, { now: f.now });
  await ecosystemCommands.createHealthHandler({ service: health, prefix: () => '#' })(sock, ctx(USER, ['abc']));
  assert.match(sent.at(-1), /Use #saudewok \[dias\]/);
  const jornada = ecosystemCommands.createJourneyHandler({ api: f.api, prefix: () => '#', now: f.now });
  f.forest.snapshot(CHAT);
  f.act('cacar');
  await jornada(sock, ctx(USER));
  assert.match(sent.at(-1), /JORNADA DE LOBO/);
  assert.match(sent.at(-1), /No armazém: 🟫 Couro curtido ×`?1`?/);
  assert.match(sent.at(-1), /Cidade RP:\* ainda não começou/);
  assert.match(sent.at(-1), /Próximo passo:\* Seus materiais estão no armazém/);
  assert.match(sent.at(-1), /Patas na floresta `1\/2`/);
  assert.match(sent.at(-1), /🔒 🌲 Guardião da Floresta/);
  assert.equal((await f.run('rp perfil')).arrived.length, 1);
  assert.notEqual((await f.run('rp perfil', FRIEND)).type, 'error');
  assert.equal((await f.run('mercado pedir couro 1 14', FRIEND)).type, 'field-report');
  await jornada(sock, ctx(USER));
  const mine = sent.at(-1);
  assert.match(mine, /🎒 Mochila: `1` item\(ns\) • 🟫 Couro curtido ×`?1`?/);
  assert.match(mine, /abertas no chat `1`/);
  assert.match(mine, /Próximo passo:\* Há `1` encomenda\(s\) que você já pode atender/);
  assert.doesNotMatch(mine, new RegExp(FRIEND.split('@')[0]));
  // Missão pronta para resgate vem antes das encomendas; sem nada pendente, a dica aponta a próxima parte do ecossistema.
  const step = view => ecosystemCommands.nextStep({ forest: null, missions: [], market: null, rp: null, ...view }, '#');
  assert.match(step({ missions: [{ id: 'd-floresta', name: 'Patas na floresta', complete: true, claimed: false }], market: { deliverable: 1 } }), /Patas na floresta[\s\S]*#missoes/);
  assert.match(step({ rp: { craftable: [], job: null } }), /profiss/);
  assert.match(step({ rp: { craftable: [], job: { name: 'Programador' } } }), /expedicao/);
  await jornada(sock, ctx(FRIEND));
  assert.match(sent.at(-1), /suas encomendas `1`/);
  assert.doesNotMatch(sent.at(-1), /Mochila: `1`|Couro curtido ×/, 'cada um vê só a própria mochila');
  const wallets = f.raw.prepare('SELECT wallet_jid,balance FROM universal_wallets WHERE chat_jid=? ORDER BY wallet_jid').all(CHAT);
  await jornada(sock, ctx(USER));
  assert.deepEqual(f.raw.prepare('SELECT wallet_jid,balance FROM universal_wallets WHERE chat_jid=? ORDER BY wallet_jid').all(CHAT), wallets, 'consultar não muda saldo');
});

// ── Fase 3: festivais da estação e a floresta na guerra ──
const SUMMER = Date.parse('2026-12-10T15:00:00Z'); // 10/12 em Brasília: 10º dia do verão
const LUSH = { ...model.initialState(SUMMER), v: 0.75, p: 0.5, w: 0.5, h: 0.1 };

test('festival da estação: começa no ponto ecológico a partir do 7º dia, uma vez por estação, e acaba em 48 h', () => {
  assert.equal(model.step(LUSH, Date.parse('2026-12-05T15:00:00Z')).events.some(event => event.kind === 'festival'), false, 'antes do 7º dia da estação');
  const started = model.step(LUSH, SUMMER);
  assert.deepEqual(started.events.find(event => event.kind === 'festival'), { kind: 'festival', at: SUMMER, detail: 'vagalumes' });
  assert.equal(model.festivalAt(started.state, SUMMER + HOUR).name, 'Noite dos Vaga-lumes');
  assert.equal(started.state.lastFestivalKey, 'verao-2026');
  assert.equal(model.nextFestival(started.state, SUMMER + HOUR), null);
  const over = model.advance(started.state, SUMMER, SUMMER + 49 * HOUR);
  assert.ok(over.events.some(event => event.kind === 'festival_fim' && event.detail === 'vagalumes'));
  assert.equal(over.state.festival, null);
  assert.equal(over.events.filter(event => event.kind === 'festival').length, 0, 'não repete na mesma estação');
  assert.equal(model.nextFestival(over.state, SUMMER + 49 * HOUR), null);
  // Sem o ponto ecológico não há festa; o painel mostra o que falta.
  const dry = model.step({ ...LUSH, v: 0.4 }, SUMMER);
  assert.equal(dry.events.some(event => event.kind === 'festival'), false);
  assert.equal(model.nextFestival(dry.state, SUMMER).name, 'Noite dos Vaga-lumes');
  // Janeiro ainda é o verão que começou em dezembro; a outra estação tem o seu próprio festival.
  assert.equal(model.seasonKey(Date.parse('2027-01-20T15:00:00Z')), 'verao-2026');
  const autumn = Date.parse('2027-03-20T15:00:00Z');
  assert.equal(model.step({ ...over.state, p: 0.6, season: 'outono' }, autumn).events.find(event => event.kind === 'festival')?.detail, 'revoada');
  assert.equal(model.normalize({ festival: { id: 'falso', from: 1, until: 2 }, lastFestivalKey: '<x>' }, SUMMER).festival, null);
});

test('festival aumenta só a chance do material da ação festejada', () => {
  const festive = model.step(LUSH, SUMMER).state, calm = { ...festive, festival: null };
  const at = SUMMER + HOUR, roll = () => 0.6; // resina: 47% normal, 72% no festival
  assert.deepEqual(model.harvest('plantar', calm, at, roll).map(item => item.item), ['fibra']);
  assert.deepEqual(model.harvest('plantar', festive, at, roll).map(item => item.item), ['fibra', 'resina']);
  assert.deepEqual(model.harvest('cacar', festive, at, roll), model.harvest('cacar', calm, at, roll));
  assert.ok(model.harvest('plantar', festive, at, () => 0.96).length === 0, 'o teto de chance continua valendo');
});

test('festival na floresta do chat: a primeira ação festejada de cada lobo garante 1 material, dentro do teto diário', async t => {
  const f = await fixture(t, { random: () => 0.99 }); // nenhum sorteio natural acerta
  f.forest.snapshot(CHAT);
  const state = JSON.parse(f.raw.prepare('SELECT state FROM forest_state WHERE chat_jid=?').get(CHAT).state);
  const festival = { id: 'florada', from: f.now(), until: f.now() + model.FESTIVAL.duration };
  f.raw.prepare('UPDATE forest_state SET state=? WHERE chat_jid=?').run(JSON.stringify({ ...state, festival, lastFestivalKey: 'primavera-2026' }), CHAT);
  const coinsBefore = context.run(CHAT, () => f.api.getUser(USER).gold);
  const first = f.act('plantar');
  assert.deepEqual(first.materials, [{ item: 'fibra', qty: 1 }]);
  assert.deepEqual([first.festival.name, first.festival.gift], ['Florada da Lua', true]);
  assert.equal(context.run(CHAT, () => f.api.getUser(USER).gold) - coinsBefore, first.coins, 'WoK coin só da recompensa normal');
  f.advance(model.ACTIONS.plantar.cooldown);
  const second = f.act('plantar');
  assert.deepEqual([second.materials, second.festival.gift], [[], false]);
  assert.equal(f.act('cacar').festival, null, 'outra ação não é festejada');
  // Quem já bateu o teto diário de materiais não ganha o presente.
  f.raw.prepare('INSERT INTO forest_harvest(chat_jid,event_id,user_jid,item,qty,day_key,at) VALUES(?,?,?,?,?,?,?)').run(CHAT, 'cheio', FRIEND, 'couro', MATERIAL_DAILY_CAP, periods(f.now()).day, f.now());
  const capped = f.act('plantar', FRIEND);
  assert.deepEqual([capped.materials, capped.festival.gift, capped.materialsCapped], [[], false, true]);
  // Outro chat não tem festival.
  assert.equal(f.act('plantar', USER, OTHER_CHAT).festival, null);
});

test('painel e crônica mostram o festival e o festival que ainda pode vir', async t => {
  const f = await fixture(t, { random: () => 0.99 });
  const sent = [];
  const sock = { sendMessage: async (jid, payload) => { sent.push(payload.text); } };
  const handlers = createForestHandlers({ service: f.forest, prefix: () => '#' });
  const ctx = { jid: CHAT, sender: USER, pushName: 'Lobo', msg: { key: { id: 'cmd-1' } } };
  f.forest.snapshot(CHAT);
  await handlers.panel(sock, ctx);
  assert.match(sent.at(-1), /Festival da estação:\* 🌼 Florada da Lua/);
  assert.match(sent.at(-1), /vegetação estiver viva/);
  const state = JSON.parse(f.raw.prepare('SELECT state FROM forest_state WHERE chat_jid=?').get(CHAT).state);
  f.raw.prepare('UPDATE forest_state SET state=? WHERE chat_jid=?').run(JSON.stringify({ ...state, festival: { id: 'florada', from: f.now(), until: f.now() + model.FESTIVAL.duration }, lastFestivalKey: 'primavera-2026' }), CHAT);
  await handlers.panel(sock, ctx);
  assert.match(sent.at(-1), /FLORADA DA LUA/); assert.match(sent.at(-1), /Termina em/); assert.match(sent.at(-1), /#plantar/);
  await handlers.action('plantar')(sock, { ...ctx, msg: { key: { id: 'cmd-2' } } });
  assert.match(sent.at(-1), /Presente da \*Florada da Lua\*/);
  const { page } = require('../src/commands/forest');
  assert.match(page({ kind: 'festival', detail: 'vagalumes' }, '#'), /Começou a \*Noite dos Vaga-lumes\*! Por 48 h, plantar rende mais 🟠 Resina de âmbar/);
  assert.match(page({ kind: 'festival_fim', detail: 'aurora' }, '#'), /Aurora Gélida terminou/);
});

test('a floresta do chat chega à guerra: saudável enfraquece o Clã Sanguis Noctis, doente fortalece', async t => {
  const f = await fixture(t, { game: true });
  const war = await import('../addons/alcateia/src/game/war.js');
  assert.deepEqual([90, 75, 60, 30, undefined].map(value => war.forestFactor(value).factor), [0.85, 1, 1.1, 1.25, 1]);
  f.forest.snapshot(CHAT);
  // A guerra lê a floresta no relógio real (o mesmo da floresta em produção); aqui ela acabou de ser atualizada.
  f.raw.prepare('UPDATE forest_state SET updated_at=? WHERE chat_jid=?').run(Date.now(), CHAT);
  const health = model.health(JSON.parse(f.raw.prepare('SELECT state FROM forest_state WHERE chat_jid=?').get(CHAT).state));
  await f.run('perfil');
  await f.run('clan criar Lua');
  const map = await f.run('guerra');
  assert.deepEqual([map.forest.health, map.forest.factor], [health, war.forestFactor(health).factor]);
  assert.equal(f.state().universalForest, undefined, 'a saúde da floresta não é gravada no jogo');
  const { warText } = await import('../addons/alcateia/src/game/war-messages.js');
  assert.match(warText(map, "!").replace(/[*_`]/g, ""), new RegExp(`Floresta Viva ${health}/100`));
  // Mesma força de grupo, florestas diferentes: o dano dela muda na proporção.
  const damage = forest => {
    const game = f.state();
    game.universalForest = forest;
    game.war.territories.vale = { owner: Object.keys(game.clans)[0], defense: 100 };
    game.war.lastHumanAt = f.now();
    game.war.ai.lastTurnAt = Date.parse('2026-11-24T14:00:00Z');
    war.advanceWar(game, Date.parse('2026-11-24T15:30:00Z'), () => 0.5); // 12h de Brasília
    return 100 - game.war.territories.vale.defense;
  };
  const healthy = damage({ health: 90 }), sick = damage({ health: 30 }), none = damage(undefined);
  assert.ok(healthy < none && none < sick, `${healthy} < ${none} < ${sick}`);
});

test('!jornada mostra o festival da floresta e o indica como próximo passo, sem gravar nada', async t => {
  const f = await fixture(t);
  f.forest.snapshot(CHAT);
  const state = JSON.parse(f.raw.prepare('SELECT state FROM forest_state WHERE chat_jid=?').get(CHAT).state);
  f.raw.prepare('UPDATE forest_state SET state=? WHERE chat_jid=?').run(JSON.stringify({ ...state, festival: { id: 'florada', from: f.now(), until: f.now() + model.FESTIVAL.duration }, lastFestivalKey: 'primavera-2026' }), CHAT);
  const before = f.raw.prepare('SELECT state,updated_at FROM forest_state WHERE chat_jid=?').get(CHAT);
  f.advance(3 * HOUR);
  assert.equal(f.forest.peek(CHAT).festival.name, 'Florada da Lua');
  const sent = [];
  const sock = { sendMessage: async (jid, payload) => { sent.push(payload.text); } };
  const jornada = require('../src/commands/ecosystem').createJourneyHandler({ api: f.api, prefix: () => '#', now: f.now, loadAddon: async () => ({ RECIPES: [], getJob: () => null, getRPItem: () => null }) });
  await jornada(sock, { jid: CHAT, sender: USER, pushName: 'Lobo', msg: { key: { id: 'j-1' } } });
  assert.match(sent.at(-1), /Festival: \*Florada da Lua\*/);
  assert.match(sent.at(-1), /Próximo passo:\* A \*Florada da Lua\* está na floresta: \*?#plantar\*? agora rende mais 🌾 Fibra/);
  assert.deepEqual(f.raw.prepare('SELECT state,updated_at FROM forest_state WHERE chat_jid=?').get(CHAT), before, 'consultar não avança nem grava a floresta');
  assert.equal(f.forest.peek(OTHER_CHAT), null);
});

// ── Fase 4: festivais e materiais no painel de saúde (!saudewok) ──
test('saúde econômica: materiais colhidos, ritmo dentro e fora do festival e preço dos materiais no mercado', async t => {
  const f = await fixture(t);
  const health = createEconomyHealth(f.api.db, { now: f.now });
  const empty = health.report(CHAT, { days: 7 });
  assert.deepEqual(empty.materials, { items: [], total: 0, festival: null, prices: [] });
  const flat = value => value.replace(/`/g, '');
  assert.match(flat(ecosystemCommands.renderHealth(empty, '#')), /Nenhum material colhido na floresta em 7 dias/);
  f.advance(10 * DAY);
  const now = f.now(), harvest = f.raw.prepare('INSERT INTO forest_harvest(chat_jid,event_id,user_jid,item,qty,day_key,at) VALUES(?,?,?,?,?,?,?)');
  let n = 0;
  const reap = (chat, item, qty, at) => harvest.run(chat, 'h' + ++n, USER, item, qty, '2026-12-01', at);
  // Festival (48 h) que começou há 3 dias e já acabou: está na crônica.
  const from = now - 3 * DAY;
  f.raw.prepare("INSERT INTO forest_chronicle(chat_jid,kind,detail,at) VALUES(?,?,?,?)").run(CHAT, 'festival', 'revoada', from);
  for (let i = 0; i < 12; i++) reap(CHAT, 'couro', 4, from + i * 3 * HOUR); // 48 na festa
  for (let i = 0; i < 6; i++) reap(CHAT, 'fibra', 2, now - 6 * DAY + i * HOUR); // 12 fora, ao longo de 5 dias
  reap(CHAT, 'galhada', 1, from + HOUR); // única por aparição: lista, mas não entra no ritmo
  reap(CHAT, 'couro', 9, now - 9 * DAY); // fora do período de 7 dias
  reap(OTHER_CHAT, 'prisma', 7, now - HOUR);
  // Mercado: couro caiu de 50 para 20 WoK coin, com negócios suficientes nos dois períodos.
  const trade = (unit, ago) => ({ item: 'couro', qty: 1, unit, fee: 1, at: now - ago, kind: 'venda' });
  f.raw.prepare('INSERT INTO universal_game_states VALUES(?,?)').run(CHAT, JSON.stringify({ players: {}, rp: { market: {
    seq: 1, burned: 0, listings: {}, orders: {},
    log: [trade(50, 9 * DAY), trade(50, 10 * DAY), trade(50, 11 * DAY), trade(20, DAY), trade(20, 2 * DAY), trade(20, 2 * DAY), { item: 'tala', qty: 1, unit: 5, fee: 0, at: now - DAY, kind: 'venda' }],
  } } }));
  const report = health.report(CHAT, { days: 7 });
  assert.deepEqual(report.materials.items.map(item => [item.item, item.qty]), [['couro', 48], ['fibra', 12], ['galhada', 1]]);
  assert.equal(report.materials.total, 61);
  const festival = report.materials.festival;
  assert.deepEqual(festival.names, ['Revoada Dourada']);
  assert.equal(festival.hours, 48);
  assert.equal(festival.rate, 24, '48 materiais em 2 dias de festa');
  assert.equal(festival.normal, 2.4, '12 materiais em 5 dias fora da festa');
  assert.equal(festival.ratio, 10);
  assert.deepEqual(report.materials.prices, [{ item: 'couro', price: 20, before: 50, trades: 3, earlier: 3, change: -60 }], 'só materiais da floresta; tala fica de fora');
  assert.ok(report.signals.some(text => /no festival a colheita foi 10× a normal/.test(text)), report.signals.join(' | '));
  assert.ok(report.signals.some(text => /preço médio de couro caiu 60%/.test(text)), report.signals.join(' | '));
  const text = flat(ecosystemCommands.renderHealth(report, '#'));
  assert.match(text, /Materiais colhidos em 7 dias:\* 61/);
  assert.match(text, /Revoada Dourada\* \(48 h no período\): 24\/dia na festa × 2,4\/dia fora \(10×\)/);
  assert.match(text, /Preço médio no mercado:\* couro 20 \(-60%\)/);
  assert.ok(!text.includes(USER.split('@')[0]), 'nenhum jogador identificado');
  // Festival em andamento vem do estado da floresta; outro grupo só vê o que é dele.
  f.raw.prepare('INSERT INTO forest_state(chat_jid,state,rain,updated_at,created_at) VALUES(?,?,0,?,?)').run(OTHER_CHAT, JSON.stringify({ festival: { id: 'aurora', from: now - 2 * HOUR, until: now + 46 * HOUR } }), now, now);
  const other = health.report(OTHER_CHAT, { days: 7 });
  assert.deepEqual(other.materials.items.map(item => [item.item, item.qty]), [['prisma', 7]]);
  assert.deepEqual(other.materials.festival.names, ['Aurora Gélida']);
  assert.equal(other.materials.festival.hours, 2);
  assert.equal(other.materials.prices.length, 0);
  // Sem volume real o sinal do festival não aparece (2 materiais em 2 h não dizem nada sobre a economia).
  assert.ok(!other.signals.some(text => /festival/.test(text)));
});
