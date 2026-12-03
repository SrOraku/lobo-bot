'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { processOffer } = require('../src/services/community-market');
const migration = require('../src/config/migrations/024-community');

test('feira isola grupos, transfere o lote uma vez e deixa ofertas inválidas intactas', () => {
  const db = new Database(':memory:');
  try {
    db.exec(migration.up);
    const seller = { coins: 10, rp: { inventory: { pao: 4 } } };
    const buyer = { coins: 30, rp: { inventory: {} } };
    const game = { players: { seller, buyer } };
    const base = { db, game, items: [{ id: 'pao', type: 'food' }], ensureRP: player => player.rp };
    const trade = (actor, args, chat = 'a', event = 'one') =>
      db.transaction(() => processOffer({ ...base, actor, args, chat, event }))();
    trade('seller', ['anunciar', 'pao', '2', '20']);
    trade('seller', ['anunciar', 'pao', '2', '20']);
    assert.equal(trade('buyer', []).length, 1);
    assert.throws(() => trade('buyer', ['comprar', '1'], 'b'), /neste grupo/);
    assert.throws(() => trade('seller', ['comprar', '1']), /próprio anúncio/);
    assert.throws(() => trade('buyer', ['cancelar', '1']), /quem anunciou/);
    trade('buyer', ['comprar', '1']);
    trade('buyer', ['comprar', '1']);
    assert.deepEqual([seller.coins, buyer.coins, seller.rp.inventory.pao, buyer.rp.inventory.pao], [30, 10, 2, 2]);
    trade('seller', ['anunciar', 'pao', '2', '20'], 'a', 'two');
    assert.throws(() => trade('buyer', ['comprar', '2']), /Saldo insuficiente/);
    assert.equal(trade('seller', ['meus']).length, 1);
    trade('seller', ['cancelar', '2']);
    assert.equal(trade('buyer', []).length, 0);
  } finally { db.close(); }
});
