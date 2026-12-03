'use strict';

const TRADEABLE = new Set(['food', 'drink', 'medicine', 'gift']);

class MarketError extends Error {}
function number(value, max) {
  const parsed = /^\d+$/.test(value || '') ? Number(value) : NaN;
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) throw new MarketError(`Informe um valor inteiro de 1 a ${max}.`);
  return parsed;
}

function processOffer({ db, game, items, ensureRP, chat, actor, args, event, now = Date.now() }) {
  const [action, target, count, price] = args;
  const offer = id => db.prepare('SELECT * FROM community_market WHERE chat=? AND id=?').get(chat, id);
  if (!action || (action === 'meus' && args.length === 1)) {
    const records = db.prepare(`
      SELECT id,item,quantity,price FROM community_market
      WHERE chat=? AND status='open' AND (? IS NULL OR seller=?) ORDER BY id DESC LIMIT 20
    `).all(chat, action === 'meus' ? actor : null, actor);
    return records.map(row => `#${row.id} • ${row.quantity} × ${row.item} • ${row.price} WOK pelo lote`);
  }
  if (action === 'anunciar' && args.length === 4) {
    const previous = db.prepare('SELECT id,status FROM community_market WHERE chat=? AND seller=? AND seller_event=?').get(chat, actor, event);
    if (previous) return [`Anúncio #${previous.id} já registrado.`];
    const item = items.find(entry => entry.id === target && TRADEABLE.has(entry.type));
    if (!item) throw new MarketError('Use o ID de uma comida, bebida, remédio ou presente da loja RP.');
    const units = number(count, 100), total = number(price, 100000);
    if (!game.players[actor] || (ensureRP(game.players[actor], now).inventory[item.id] || 0) < units)
      throw new MarketError('Você não possui essa quantidade no inventário RP.');
    if (db.prepare("SELECT count(*) AS n FROM community_market WHERE chat=? AND seller=? AND status='open'").get(chat, actor).n >= 5)
      throw new MarketError('Você pode manter até cinco anúncios ativos por grupo.');
    const id = db.prepare('INSERT INTO community_market(chat,seller,item,quantity,price,seller_event) VALUES(?,?,?,?,?,?)')
      .run(chat, actor, item.id, units, total, event).lastInsertRowid;
    return [`Anúncio #${id} criado. Estoque será verificado no ato da compra.`];
  }
  if (!['comprar', 'cancelar'].includes(action) || args.length !== 2) throw new MarketError('Use anunciar ITEM QUANTIDADE PRECO, comprar ID, cancelar ID ou meus.');
  const row = offer(number(target, Number.MAX_SAFE_INTEGER));
  if (row?.status === 'sold' && row.buyer === actor && action === 'comprar') return [`Compra #${row.id} já concluída.`];
  if (row?.status === 'cancelled' && row.seller === actor && action === 'cancelar') return [`Anúncio #${row.id} já cancelado.`];
  if (!row || row.status !== 'open') throw new MarketError('Anúncio ativo não encontrado neste grupo.');
  if (action === 'cancelar') {
    if (row.seller !== actor) throw new MarketError('Somente quem anunciou pode cancelar.');
    db.prepare("UPDATE community_market SET status='cancelled' WHERE id=?").run(row.id);
    return [`Anúncio #${row.id} cancelado.`];
  }
  if (row.seller === actor) throw new MarketError('Use cancelar para retirar o próprio anúncio.');
  const seller = game.players[row.seller], buyer = game.players[actor];
  if (!buyer || !seller) throw new MarketError('A compra requer perfis ativos da Alcateia neste grupo. Crie o seu com start.');
  const stock = ensureRP(seller, now).inventory, inventory = ensureRP(buyer, now).inventory;
  if ((stock[row.item] || 0) < row.quantity) throw new MarketError('O vendedor já não possui a quantidade anunciada.');
  const next = (inventory[row.item] || 0) + row.quantity;
  if (next > 999) throw new MarketError('A compra excede o limite de 999 unidades por item.');
  if (buyer.coins < row.price) throw new MarketError('Saldo insuficiente.');
  if (!Number.isSafeInteger(seller.coins + row.price)) throw new MarketError('Limite da carteira do vendedor atingido.');
  stock[row.item] -= row.quantity;
  if (!stock[row.item]) delete stock[row.item];
  inventory[row.item] = next;
  buyer.coins -= row.price;
  seller.coins += row.price;
  db.prepare("UPDATE community_market SET status='sold',buyer=? WHERE id=?").run(actor, row.id);
  return [`Compra #${row.id} concluída. Você recebeu ${row.quantity} × ${row.item} por ${row.price} WOK.`];
}

async function market({ adapted, store, db, now }) {
  const p = adapted.config.prefix;
  const send = lines => adapted.reply(require('../menus/render').frameNotice('🐺 FEIRA DA ALCATEIA', lines));
  if (!adapted.isGroup) return send(['Use este comando dentro de um grupo.']);
  if (!db) return send(['A feira requer a carteira SQLite integrada.']);
  const [{ RP_ITEMS }, { ensureRP }] = await Promise.all([
    import('../../addons/alcateia/src/rp/shop.js'),
    import('../../addons/alcateia/src/rp/state.js'),
  ]);
  try {
    const lines = await store.transactionGame(game => processOffer({
      db, game, ensureRP, items: RP_ITEMS, chat: adapted.chatId,
      actor: adapted.senderPhone, args: adapted.args, event: adapted.msg.key.id, now,
    }));
    return send([...lines, `${p}feiraalcateia anunciar ITEM QUANTIDADE PRECO | comprar ID | cancelar ID | meus`]);
  } catch (error) {
    if (!(error instanceof MarketError)) throw error;
    return send([error.message]);
  }
}
module.exports = { market, processOffer };
