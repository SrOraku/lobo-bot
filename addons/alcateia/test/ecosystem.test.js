import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store, defaultGame } from '../src/store.js';
import { GameService } from '../src/game/service.js';
import { createPlayer } from '../src/game/players.js';
import { ensureRP } from '../src/rp/state.js';
import { workshop } from '../src/rp/workshop.js';
import { RP_ITEMS, buyRPItem, useRPItem, getRPItem } from '../src/rp/shop.js';
import { applyCraftedBoost } from '../src/game/shop.js';
import { market, MARKET, priceBounds, marketFee } from '../src/rp/market.js';
import { expedition } from '../src/game/expedition.js';

const CHAT = '120363000000000031@g.us';
const SELLER = '5511999990031@s.whatsapp.net', BUYER = '5511888880031@s.whatsapp.net', THIRD = '5511777770031@s.whatsapp.net';
const NOW = 1_700_000_000_000, HOUR = 3_600_000;

function world() {
  const game = defaultGame();
  const add = (jid, name, coins = 1_000) => {
    const player = createPlayer({ jid, name }, NOW - 1_000);
    player.coins = coins;
    ensureRP(player, NOW - 1_000);
    game.players[jid] = player;
    return player;
  };
  const seller = add(SELLER, 'Vendedora'), buyer = add(BUYER, 'Comprador'), third = add(THIRD, 'Terceiro');
  const trade = (player, args, at = NOW) => market(game, player, { args, chatId: CHAT }, at);
  return { game, seller, buyer, third, trade };
}
const total = game => Object.values(game.players).reduce((sum, player) => sum + player.coins, 0);

test('materiais da floresta e itens de batalha existem no catálogo RP, mas fora da vitrine', () => {
  for (const id of ['couro', 'galhada', 'couraca', 'garras', 'unguento', 'totem']) {
    const item = getRPItem(id);
    assert.equal(item.sale, false, id);
    assert.ok(item.price > 0 && item.description, id);
  }
  const player = createPlayer({ jid: BUYER, name: 'Lobo' }, NOW);
  player.coins = 10_000;
  assert.throws(() => buyRPItem(player, 'couro', 1, { now: NOW }), /não é vendido na loja/);
  assert.throws(() => buyRPItem(player, 'totem', 1, { now: NOW }), /não é vendido na loja/);
  assert.equal(player.coins, 10_000, 'nada cobrado');
  // Itens que já eram vendidos continuam com o mesmo id, preço e tipo.
  assert.deepEqual(['prisma', 'resina', 'fibra', 'lampiao', 'tala', 'racampo'].map(id => [getRPItem(id).price, getRPItem(id).type]),
    [[12, 'material'], [8, 'material'], [8, 'material'], [38, 'field'], [40, 'field'], [42, 'field']]);
  assert.equal(new Set(RP_ITEMS.map(item => item.id)).size, RP_ITEMS.length, 'ids únicos');
});

test('a vitrine !rploja não mostra itens fora de venda e as compras antigas seguem iguais', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-eco-shop-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const service = new GameService({ store: new Store(path.join(directory, 'db.json')).scoped(CHAT), now: () => NOW, rng: () => 0 });
  let n = 0; // minutos diferentes: o anti-spam do jogo não interfere na consulta
  const run = args => service.execute({ command: 'rploja', args, argText: args.join(' '), actor: { jid: BUYER, name: 'Lobo' }, chatId: CHAT, now: NOW + ++n * 60_000 });
  const listed = [];
  for (let page = 1; page <= 20; page++) {
    const result = await run(['todos', String(page)]);
    if (result.type !== 'rp-shop') break;
    listed.push(...result.items.map(item => item.id));
    if (page >= result.totalPages) break;
  }
  assert.ok(listed.includes('prisma') && listed.includes('lampiao'));
  for (const id of ['couro', 'galhada', 'couraca', 'garras', 'unguento', 'totem']) assert.ok(!listed.includes(id), id);
  const workshopItems = (await run(['oficina'])).items.map(item => item.id);
  assert.deepEqual(workshopItems.sort(), ['fibra', 'lampiao', 'prisma', 'racampo', 'resina', 'tala']);
});

test('oficina fabrica itens de batalha com materiais da floresta e marca a fabricação', () => {
  const player = createPlayer({ jid: SELLER, name: 'Artesã' }, NOW);
  const rp = ensureRP(player, NOW);
  assert.throws(() => workshop(player, ['fabricar', 'couraca'], NOW), /Faltam ingredientes/);
  Object.assign(rp.inventory, { couro: 3, fibra: 3, prisma: 2, resina: 4, galhada: 1 });
  const result = workshop(player, ['fabricar', 'couraca'], NOW);
  assert.equal(result.crafted, 'couraca');
  assert.equal(result.type, 'field-report');
  assert.deepEqual([rp.inventory.couro, rp.inventory.fibra, rp.inventory.couraca, rp.energy], [1, 2, 1, 94]);
  workshop(player, ['fabricar', 'garras'], NOW);
  assert.deepEqual([rp.inventory.couro, rp.inventory.prisma, rp.inventory.garras], [undefined, 1, 1]);
  workshop(player, ['fabricar', 'totem'], NOW);
  assert.deepEqual([rp.inventory.galhada, rp.inventory.resina, rp.inventory.prisma, rp.inventory.totem], [undefined, 2, undefined, 1]);
  const list = workshop(player, ['receitas'], NOW);
  assert.ok(list.lines.some(line => line.startsWith('couraca • 2× couro + 1× fibra')));
  assert.equal(list.crafted, undefined, 'consultar receitas não conta como fabricação');
});

test('itens de batalha: couraça e garras não sobrescrevem bônus iguais ou maiores; unguento e totem', () => {
  const player = createPlayer({ jid: SELLER, name: 'Guerreira' }, NOW);
  const rp = ensureRP(player, NOW);
  rp.inventory.couraca = 2; rp.inventory.garras = 1; rp.inventory.unguento = 1; rp.inventory.totem = 1;
  const used = useRPItem(player, 'couraca', { now: NOW });
  assert.equal(used.battle, true);
  assert.equal(used.remaining, 1);
  assert.deepEqual(player.boosts.map(boost => [boost.type, boost.value, boost.expiresAt]), [['defense', 0.2, NOW + HOUR]]);
  assert.throws(() => useRPItem(player, 'couraca', { now: NOW + 1 }), /igual ou maior ativo/);
  assert.equal(rp.inventory.couraca, 1, 'item recusado fica guardado');
  // Um bônus de compra mais forte (Garras do Eclipse, +30%) não é trocado pelas garras fabricadas (+20%).
  player.boosts.push({ type: 'attack', effect: 'multiplier', value: 0.3, activatedAt: NOW, expiresAt: NOW + 2 * HOUR });
  assert.throws(() => useRPItem(player, 'garras', { now: NOW }), /igual ou maior ativo/);
  assert.equal(rp.inventory.garras, 1);
  assert.throws(() => useRPItem(player, 'unguento', { now: NOW }), /HP da Alcateia já está completo/);
  assert.equal(rp.inventory.unguento, 1);
  player.hp = 90;
  assert.match(useRPItem(player, 'unguento', { now: NOW }).scene, /\+10 HP/);
  assert.equal(player.hp, 100);
  assert.equal(rp.inventory.unguento, undefined);
  useRPItem(player, 'totem', { now: NOW });
  const byType = Object.fromEntries(player.boosts.map(boost => [boost.type, boost.value]));
  assert.deepEqual(byType, { attack: 0.3, defense: 0.2, counter: 0.3 }, 'o ritual preserva o ataque superior já ativo');
  assert.throws(() => useRPItem(player, 'couraca', { now: NOW, target: { jid: BUYER } }), /própria Alcateia/);
  assert.throws(() => applyCraftedBoost(player, 'counter', NOW), /inválido/);
});

test('mercado: custódia, faixa de preço, taxa queimada e nenhuma moeda criada', () => {
  const w = world();
  w.seller.rp.inventory.couro = 10;
  const bounds = priceBounds(getRPItem('couro'));
  assert.deepEqual(bounds, { min: 7, max: 42 });
  assert.throws(() => w.trade(w.seller, ['vender', 'couro', '2', '6']), /Preço por unidade/);
  assert.throws(() => w.trade(w.seller, ['vender', 'couro', '2', '43']), /Preço por unidade/);
  assert.throws(() => w.trade(w.seller, ['vender', 'couro', '11', '20']), /não tem essa quantidade/);
  assert.throws(() => w.trade(w.seller, ['vender', 'mansao', '1', '10000']), /não é negociado/);
  const before = total(w.game);
  w.trade(w.seller, ['vender', 'couro', '4', '20']);
  assert.equal(w.seller.rp.inventory.couro, 6, 'itens saem da mochila e ficam em custódia');
  assert.throws(() => w.trade(w.seller, ['comprar', '1']), /próprio anúncio/);
  w.trade(w.buyer, ['comprar', '#1', '3']);
  const fee = marketFee(60);
  assert.equal(fee, 3);
  assert.equal(w.buyer.coins, 1_000 - 60);
  assert.equal(w.seller.coins, 1_000 + 60 - fee);
  assert.equal(total(w.game), before - fee, 'a taxa sai de circulação; nada é criado');
  assert.equal(w.buyer.rp.inventory.couro, 3);
  assert.equal(w.game.rp.market.listings['1'].qty, 1);
  assert.match(w.trade(w.third, ['couro']).lines[0], /#1 • Couro curtido ×1 • 20 WoK\/un • Vendedora • ref 14 • média 20/);
  w.buyer.coins = 5;
  assert.throws(() => w.trade(w.buyer, ['comprar', '1']), /Moedas insuficientes/);
  w.seller.banned = true;
  assert.throws(() => w.trade(w.third, ['comprar', '1']), /impedido de negociar/);
  assert.throws(() => w.trade(w.seller, ['cancelar', '1']), /banido/);
  w.seller.banned = false;
  w.trade(w.seller, ['cancelar', '1']);
  assert.equal(w.seller.rp.inventory.couro, 7);
  assert.equal(Object.keys(w.game.rp.market.listings).length, 0);
  assert.throws(() => w.trade(w.buyer, ['comprar', '1']), /não encontrado/);
});

test('mercado: limite por jogador, vencimento devolve à mochila e apenas o dono cancela', () => {
  const w = world();
  w.seller.rp.inventory.fibra = 50;
  for (let i = 0; i < MARKET.perSeller; i++) w.trade(w.seller, ['vender', 'fibra', '2', '8']);
  assert.throws(() => w.trade(w.seller, ['vender', 'fibra', '2', '8']), /Limite de 5 anúncios/);
  assert.throws(() => w.trade(w.buyer, ['cancelar', '1']), /Só quem anunciou/);
  assert.equal(w.seller.rp.inventory.fibra, 40);
  const later = NOW + MARKET.ttl + 1;
  assert.throws(() => w.trade(w.buyer, ['comprar', '2'], NOW + MARKET.ttl), /não encontrado|venceu/);
  w.trade(w.third, [], later);
  assert.equal(w.seller.rp.inventory.fibra, 50, 'anúncios vencidos voltam para a mochila no próximo uso do mercado');
  assert.equal(Object.keys(w.game.rp.market.listings).length, 0);
  // Mochila cheia: o que não cabe fica no anúncio vencido até haver espaço.
  w.trade(w.seller, ['vender', 'fibra', '10', '8'], later);
  w.seller.rp.inventory.fibra = 995;
  w.trade(w.third, [], later + MARKET.ttl + 1);
  assert.equal(w.seller.rp.inventory.fibra, 999);
  assert.equal(Object.values(w.game.rp.market.listings)[0].qty, 6);
  assert.match(w.trade(w.seller, ['meus'], later + MARKET.ttl + 2).lines[0], /vencido/);
});

test('encomendas: moedas em custódia, entrega paga menos a taxa, reputação de especialista com intervalo', () => {
  const w = world();
  const escrow = () => Object.values(w.game.rp.market.orders).reduce((sum, order) => sum + order.unit * order.qty, 0);
  const before = total(w.game);
  assert.deepEqual(priceBounds(getRPItem('lampiao')), { min: 19, max: 114 });
  assert.throws(() => w.trade(w.buyer, ['pedir', 'lampiao', '2', '18']), /Preço por unidade/);
  assert.throws(() => w.trade(w.buyer, ['pedir', 'mansao', '1', '10000']), /não é negociado/);
  assert.match(w.trade(w.buyer, ['pedir', 'lampiao', '2', '40']).lines.join('\n'), /80 WoK coin ficam guardados[\s\S]*Especialistas desta receita: Tecnologia, Construção/);
  assert.equal(w.buyer.coins, 920, 'o valor sai da carteira e fica guardado na encomenda');
  assert.equal(total(w.game) + escrow(), before, 'custódia não cria nem some com moedas');
  assert.throws(() => w.trade(w.seller, ['entregar', '1']), /não tem essa quantidade/);
  assert.throws(() => w.trade(w.buyer, ['entregar', '1']), /própria encomenda/);
  w.seller.rp.inventory.lampiao = 3;
  w.seller.rp.jobId = 'programador'; // Tecnologia: profissão afim ao lampião
  const first = w.trade(w.seller, ['entregar', '#1', '1']);
  const fee = marketFee(40);
  assert.equal(w.seller.coins, 1_000 + 40 - fee);
  assert.equal(w.seller.rp.reputation, 1);
  assert.match(first.lines.join('\n'), /entregou Lampião das brumas ×1 para Comprador[\s\S]*\+1 de reputação/);
  assert.equal(w.buyer.rp.inventory.lampiao, 1);
  assert.equal(w.game.rp.market.orders['1'].qty, 1, 'entrega parcial mantém o restante da encomenda');
  const second = w.trade(w.seller, ['entregar', '1'], NOW + HOUR);
  assert.equal(w.seller.rp.reputation, 1, 'dentro de 12h a entrega paga, mas não repete a reputação');
  assert.match(second.lines.join('\n'), /próxima reputação por encomenda libera em 11h/);
  assert.equal(Object.keys(w.game.rp.market.orders).length, 0);
  assert.equal(w.game.rp.market.burned, 2 * fee);
  assert.equal(total(w.game), before - 2 * fee, 'só a taxa queimada sai de circulação');
  assert.deepEqual(w.game.rp.market.log.map(entry => entry.kind), ['encomenda', 'encomenda']);
  assert.ok(w.game.rp.market.log.every(entry => !Object.values(entry).some(value => String(value).includes('@'))), 'o histórico do mercado não guarda identidades');
  // Passadas 12h, a próxima entrega de especialista volta a render reputação; quem não é especialista nunca ganha.
  const later = NOW + 13 * HOUR;
  w.trade(w.buyer, ['pedir', 'lampiao', '1', '40'], later);
  w.trade(w.seller, ['entregar', '2'], later);
  assert.equal(w.seller.rp.reputation, 2);
  w.third.rp.inventory.lampiao = 1;
  w.trade(w.buyer, ['pedir', 'lampiao', '1', '40'], later);
  assert.doesNotMatch(w.trade(w.third, ['entregar', '3'], later).lines.join('\n'), /reputação/);
  assert.equal(w.third.rp.reputation, 0);
});

test('encomendas: limites, cancelamento e vencimento devolvem as moedas; quem está banido não negocia', () => {
  const w = world();
  for (let i = 0; i < MARKET.perBuyer; i++) w.trade(w.buyer, ['pedir', 'fibra', '1', String(8 + i)]);
  assert.throws(() => w.trade(w.buyer, ['pedir', 'fibra', '1', '8']), /Limite de 3 encomendas/);
  assert.equal(w.buyer.coins, 1_000 - (8 + 9 + 10));
  const board = w.trade(w.third, ['pedidos']).lines;
  assert.match(board[0], /^#3 • pede Fibra de salgueiro ×1 • paga 10 WoK\/un/, 'quem paga mais aparece primeiro');
  assert.equal(w.trade(w.third, ['pedidos', 'lampiao']).lines[0], 'Nenhuma encomenda aberta agora.');
  assert.equal(w.trade(w.buyer, ['meus']).lines.length, 3);
  assert.throws(() => w.trade(w.third, ['cancelar', '1']), /Só quem encomendou/);
  assert.match(w.trade(w.buyer, ['cancelar', '1']).lines[0], /8 WoK coin voltaram/);
  assert.equal(w.buyer.coins, 1_000 - 19);
  w.third.rp.inventory.fibra = 5;
  w.buyer.banned = true;
  assert.throws(() => w.trade(w.third, ['entregar', '2']), /impedido de negociar/);
  assert.throws(() => w.trade(w.buyer, ['cancelar', '2']), /banido/);
  w.buyer.banned = false;
  w.buyer.rp.inventory.fibra = 999;
  assert.throws(() => w.trade(w.third, ['entregar', '2']), /mochila de quem encomendou está cheia/);
  assert.throws(() => w.trade(w.buyer, ['pedir', 'fibra', '1', '8']), /Limite|espaço/);
  delete w.buyer.rp.inventory.fibra;
  // Vencidas, as encomendas devolvem tudo no próximo uso do mercado, por qualquer pessoa.
  w.trade(w.third, [], NOW + MARKET.ttl + 1);
  assert.equal(w.buyer.coins, 1_000);
  assert.equal(Object.keys(w.game.rp.market.orders).length, 0);
  assert.equal(w.third.rp.inventory.fibra, 5);
});

test('mercado da Fase 1 ganha encomendas sem perder anúncios nem histórico', () => {
  const w = world();
  w.game.rp = { families: {}, invites: {}, history: [], market: { seq: 4, listings: {}, log: [{ item: 'fibra', qty: 1, unit: 8, fee: 1, at: NOW }] } };
  w.trade(w.buyer, ['pedir', 'tala', '1', '40']);
  const book = w.game.rp.market;
  assert.equal(book.seq, 5);
  assert.deepEqual(Object.keys(book.orders), ['5']);
  assert.equal(book.log.length, 1);
  assert.equal(book.burned, 0, 'a taxa queimada antes da Fase 2 não é inventada');
  w.game.rp.market.orders = [];
  assert.throws(() => w.trade(w.buyer, ['pedidos']), /Dados do mercado inválidos/);
});

test('expedição concluída informa quem jogou pelo menos um turno', () => {
  const game = defaultGame();
  const players = [0, 1, 2].map(i => { const p = createPlayer({ jid: (5511999970000 + i) + '@s.whatsapp.net', name: 'Lobo ' + i }, 0); game.players[p.jid] = p; return p; });
  const move = (i, args, now = 1) => expedition(game, players[i], { args, chatId: CHAT }, now, () => 0);
  move(0, ['criar']);
  const id = game.expedition.id;
  move(1, ['entrar', id]); move(2, ['entrar', id]);
  move(0, ['iniciar']);
  let result;
  for (let turn = 0; turn < 10 && !result?.completed; turn++) {
    const e = game.expedition, who = e.members[e.round % e.members.length].jid;
    const index = players.findIndex(p => p.jid === who);
    // O terceiro membro sai antes da sua vez: quem não jogou não conclui.
    if (index === 2) { move(2, ['sair']); continue; }
    result = move(index, ['escolher', id + '-' + (e.round + 1), 'sinalizar']);
  }
  assert.ok(result.completed, 'a expedição terminou');
  assert.equal(result.completed.id, id);
  assert.deepEqual(result.completed.members.sort(), [players[0].jid, players[1].jid].sort());
});

test('serviço do jogo: fabricação gera evento de missão e o mercado não repete a mesma mensagem', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-eco-service-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const store = new Store(path.join(directory, 'db.json'));
  const service = new GameService({ store: store.scoped(CHAT), now: () => NOW, rng: () => 0 });
  const seed = jid => { const p = createPlayer({ jid, name: 'Lobo' }, NOW - 1_000); p.coins = 500; ensureRP(p, NOW - 1_000).inventory = { couro: 4, fibra: 2 }; return p; };
  store.data.games[CHAT] = { ...defaultGame(), players: { [SELLER]: seed(SELLER), [BUYER]: seed(BUYER) } };
  let n = 0;
  const run = (jid, text, eventId = 'msg-' + (n + 1)) => {
    const [command, ...args] = text.split(' ');
    return service.execute({ command, args, argText: args.join(' '), actor: { jid, name: 'Lobo' }, chatId: CHAT, eventId, now: NOW + ++n * 60_000 });
  };
  const crafted = await run(SELLER, 'oficina fabricar couraca', 'craft-1');
  assert.equal(crafted.crafted, 'couraca');
  assert.deepEqual(crafted.missionEvents.map(event => [event.kind, event.user, event.event]), [['craft', SELLER, 'craft-1']]);
  const receitas = await run(SELLER, 'oficina receitas');
  assert.equal(receitas.missionEvents, undefined);
  const sold = await run(SELLER, 'mercado vender couro 2 20', 'sell-1');
  assert.equal(sold.type, 'field-report', sold.message);
  assert.equal((await run(SELLER, 'mercado vender couro 2 20', 'sell-1')).code, 'DUPLICATE_ACTION');
  const listing = Object.values(store.data.games[CHAT].rp.market.listings);
  assert.equal(listing.length, 1);
  // Consultar o mercado não inscreve quem ainda não joga.
  const visitor = '5511666660031@s.whatsapp.net';
  assert.equal((await run(visitor, 'mercado')).type, 'field-report');
  assert.equal(Object.hasOwn(store.data.games[CHAT].players, visitor), false);
  const bought = await run(BUYER, 'mercado comprar 1', 'buy-1');
  assert.match(bought.lines[0], /comprou Couro curtido ×2/);
  assert.equal(store.data.games[CHAT].players[BUYER].rp.inventory.couro, 6);
  // Sem o adaptador SQLite não há armazém da floresta: nada chega nem é anunciado.
  assert.equal(bought.arrived, undefined);
});

test('serviço do jogo: encomenda repetida pela mesma mensagem não cobra duas vezes e consultar o quadro não inscreve', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-eco-orders-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const store = new Store(path.join(directory, 'db.json'));
  const service = new GameService({ store: store.scoped(CHAT), now: () => NOW, rng: () => 0 });
  const seed = (jid, inventory) => { const p = createPlayer({ jid, name: 'Lobo' }, NOW - 1_000); p.coins = 500; ensureRP(p, NOW - 1_000).inventory = inventory; return p; };
  store.data.games[CHAT] = { ...defaultGame(), players: { [SELLER]: seed(SELLER, { tala: 2 }), [BUYER]: seed(BUYER, {}) } };
  let n = 0;
  const run = (jid, text, eventId = 'msg-' + (n + 1)) => {
    const [command, ...args] = text.split(' ');
    return service.execute({ command, args, argText: args.join(' '), actor: { jid, name: 'Lobo' }, chatId: CHAT, eventId, now: NOW + ++n * 60_000 });
  };
  const game = () => store.data.games[CHAT];
  assert.equal((await run(BUYER, 'mercado pedir tala 2 45', 'order-1')).type, 'field-report');
  assert.equal((await run(BUYER, 'mercado pedir tala 2 45', 'order-1')).code, 'DUPLICATE_ACTION');
  assert.equal(game().players[BUYER].coins, 410);
  assert.equal(Object.keys(game().rp.market.orders).length, 1);
  const visitor = '5511666660031@s.whatsapp.net';
  assert.match((await run(visitor, 'mercado pedidos')).lines[0], /pede Tala de salgueiro ×2/);
  assert.equal(Object.hasOwn(game().players, visitor), false);
  assert.equal((await run(SELLER, 'mercado entregar 1', 'deliver-1')).type, 'field-report');
  assert.equal((await run(SELLER, 'mercado entregar 1', 'deliver-1')).code, 'DUPLICATE_ACTION');
  assert.equal(game().players[SELLER].coins, 500 + 90 - marketFee(90));
  assert.equal(game().players[BUYER].rp.inventory.tala, 2);
  assert.equal(game().rp.market.burned, marketFee(90));
});
