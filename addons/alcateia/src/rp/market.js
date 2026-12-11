import { GameError, integer, quantity, formatRemaining } from '../game/validation.js';
import { assertPlayable } from '../game/players.js';
import { credit, debit } from '../game/wallet.js';
import { ensureRP, ensureRPWorld } from './state.js';
import { getRPItem } from './shop.js';

// Mercado da Matilha: troca de itens RP entre jogadores do mesmo chat, em WoK coin (sem moeda paralela, sem
// conversão em dinheiro real, sem apostas). Os itens ficam em custódia no anúncio; a taxa de 5% é queimada (sai de
// circulação) e ajuda a segurar a inflação. A faixa de preço (50% a 300% do valor de referência) evita preços absurdos.
export const MARKET = Object.freeze({
  ttl: 72 * 3_600_000, perSeller: 5, listings: 60, maxQty: 100, log: 30, feeRate: 0.05, page: 8, stock: 999,
  tradeable: Object.freeze(['material', 'field', 'battle', 'food', 'drink', 'medicine']),
});
const report = lines => ({ type: 'field-report', title: 'MERCADO DA MATILHA', lines });
const GUIDE = [
  '!mercado [ITEM|página] • !mercado vender ITEM QTD PREÇO • !mercado comprar ID [QTD]',
  '!mercado meus • !mercado cancelar ID',
  'PREÇO é por unidade, entre 50% e 300% do valor de referência. Anúncio dura 72h; depois o item volta para a mochila.',
  'Taxa de 5% (mín. 1) é queimada na venda. Negocie materiais da Floresta Viva, suprimentos e itens da oficina.',
];

export function priceBounds(item) {
  return { min: Math.max(1, Math.floor(item.price * 0.5)), max: Math.max(2, Math.ceil(item.price * 3)) };
}
export function marketFee(total) {
  return Math.min(total - 1, Math.max(1, Math.floor(total * MARKET.feeRate)));
}

function ensureMarket(game) {
  const world = ensureRPWorld(game);
  if (world.market === undefined) world.market = { seq: 0, listings: {}, log: [] };
  const market = world.market;
  if (!market || typeof market !== 'object' || Array.isArray(market) || !Number.isSafeInteger(market.seq)
    || !market.listings || typeof market.listings !== 'object' || Array.isArray(market.listings) || !Array.isArray(market.log)) {
    throw new GameError('Dados do mercado inválidos.');
  }
  return market;
}

function stock(rp, id) {
  return Object.hasOwn(rp.inventory, id) ? integer(rp.inventory[id], { max: MARKET.stock, label: 'Estoque' }) : 0;
}
function put(rp, id, qty) {
  const next = integer(stock(rp, id) + qty, { max: MARKET.stock, label: 'Estoque' });
  rp.inventory[id] = next;
}
function take(rp, id, qty) {
  const left = stock(rp, id) - qty;
  if (left < 0) throw new GameError('Estoque insuficiente.');
  if (left) rp.inventory[id] = left; else delete rp.inventory[id];
}

// Devolve à mochila o que expirou. O que não couber (mochila cheia) continua guardado no anúncio vencido.
function sweep(game, market, now) {
  for (const [id, listing] of Object.entries(market.listings)) {
    if (listing.expiresAt > now) continue;
    const seller = game.players[listing.seller];
    if (!seller) continue;
    let rp;
    // Um perfil RP inválido não pode travar o mercado de todo o chat: o anúncio só espera.
    try { rp = ensureRP(seller, now); } catch (error) { if (error instanceof GameError) continue; throw error; }
    const back = Math.min(listing.qty, MARKET.stock - stock(rp, listing.item));
    if (back > 0) {
      put(rp, listing.item, back);
      listing.qty -= back;
      rp.updatedAt = now;
    }
    if (!listing.qty) delete market.listings[id];
  }
}

function average(market, item) {
  const trades = market.log.filter(entry => entry.item === item);
  if (!trades.length) return null;
  const units = trades.reduce((sum, entry) => sum + entry.qty, 0);
  return Math.round(trades.reduce((sum, entry) => sum + entry.qty * entry.unit, 0) / units);
}

function line(game, market, listing, now) {
  const item = getRPItem(listing.item), seller = game.players[listing.seller]?.name || 'Lobo';
  const recent = average(market, listing.item);
  return `#${listing.id} • ${item.name} ×${listing.qty} • ${listing.unit} WoK/un • ${seller}`
    + ` • ref ${item.price}${recent !== null ? ` • média ${recent}` : ''} • ${formatRemaining(listing.expiresAt - now)}`;
}

function listingOf(market, id) {
  const key = String(id || '').replace(/^#/, '');
  const listing = /^\d{1,9}$/.test(key) ? market.listings[key] : null;
  if (!listing) throw new GameError('Anúncio não encontrado. Consulte !mercado.');
  return listing;
}

export function market(game, player, request, now) {
  const args = (request.args || []).map(String);
  const sub = String(args[0] || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const book = ensureMarket(game);
  sweep(game, book, now);
  const active = Object.values(book.listings).filter(listing => listing.expiresAt > now);

  if (!args.length || /^\d+$/.test(sub) || !['vender', 'comprar', 'cancelar', 'meus'].includes(sub)) {
    if (args.length > 1) throw new GameError('Use !mercado [ITEM|página].');
    let rows = active;
    let page = 1;
    if (/^\d+$/.test(sub)) page = sub;
    else if (args.length) {
      const item = getRPItem(args[0]);
      rows = active.filter(listing => listing.item === item.id);
    }
    rows = rows.sort((a, b) => a.unit - b.unit || a.createdAt - b.createdAt);
    const totalPages = Math.max(1, Math.ceil(rows.length / MARKET.page));
    const current = integer(page, { min: 1, max: totalPages, label: 'Página' });
    const selected = rows.slice((current - 1) * MARKET.page, current * MARKET.page);
    return report([
      ...(selected.length ? selected.map(listing => line(game, book, listing, now)) : ['Nenhum anúncio ativo agora.']),
      ...(totalPages > 1 ? [`Página ${current}/${totalPages} • !mercado ${current < totalPages ? current + 1 : 1}`] : []),
      ...GUIDE,
    ]);
  }

  assertPlayable(player);
  const rp = ensureRP(player, now);
  if (sub === 'meus') {
    if (args.length !== 1) throw new GameError('Use !mercado meus.');
    const own = Object.values(book.listings).filter(listing => listing.seller === player.jid);
    return report(own.length ? own.map(listing => listing.expiresAt > now ? line(game, book, listing, now)
      : `#${listing.id} • ${getRPItem(listing.item).name} ×${listing.qty} • vencido: libere espaço na mochila para receber de volta`) : ['Você não tem anúncios.', ...GUIDE]);
  }

  if (sub === 'vender') {
    if (args.length !== 4) throw new GameError('Use !mercado vender ITEM QTD PREÇO (preço por unidade).');
    const item = getRPItem(args[1]);
    if (!MARKET.tradeable.includes(item.type)) throw new GameError('Este tipo de item não é negociado no mercado.');
    const qty = quantity(args[2], MARKET.maxQty), bounds = priceBounds(item);
    const unit = integer(args[3], { min: bounds.min, max: bounds.max, label: 'Preço por unidade' });
    if (rp.equipment === item.id) throw new GameError('Desequipe o item antes de vendê-lo.');
    if (stock(rp, item.id) < qty) throw new GameError('Você não tem essa quantidade na mochila RP.');
    if (Object.values(book.listings).filter(listing => listing.seller === player.jid).length >= MARKET.perSeller) {
      throw new GameError(`Limite de ${MARKET.perSeller} anúncios por jogador. Cancele ou espere vender.`);
    }
    if (Object.keys(book.listings).length >= MARKET.listings) throw new GameError('O mercado deste chat está lotado. Tente mais tarde.');
    integer(unit * qty, { label: 'Total' });
    take(rp, item.id, qty);
    book.seq = integer(book.seq + 1, { label: 'Sequência' });
    const id = String(book.seq);
    book.listings[id] = { id, seller: player.jid, item: item.id, qty, unit, createdAt: now, expiresAt: now + MARKET.ttl };
    rp.updatedAt = player.updatedAt = now;
    return report([`Anúncio #${id}: ${item.name} ×${qty} a ${unit} WoK/un.`, 'Os itens ficam guardados no anúncio por 72h. Cancele com !mercado cancelar ' + id + '.']);
  }

  if (sub === 'cancelar') {
    if (args.length !== 2) throw new GameError('Use !mercado cancelar ID.');
    const listing = listingOf(book, args[1]);
    if (listing.seller !== player.jid) throw new GameError('Só quem anunciou pode cancelar.');
    if (MARKET.stock - stock(rp, listing.item) < listing.qty) throw new GameError('Sua mochila não tem espaço para receber os itens de volta.');
    put(rp, listing.item, listing.qty);
    delete book.listings[listing.id];
    rp.updatedAt = player.updatedAt = now;
    return report([`Anúncio #${listing.id} cancelado. ${getRPItem(listing.item).name} ×${listing.qty} voltou para a mochila.`]);
  }

  // comprar
  if (args.length < 2 || args.length > 3) throw new GameError('Use !mercado comprar ID [QTD].');
  const listing = listingOf(book, args[1]);
  if (listing.expiresAt <= now) throw new GameError('Este anúncio venceu.');
  if (listing.seller === player.jid) throw new GameError('Você não pode comprar o próprio anúncio. Use !mercado cancelar.');
  const seller = game.players[listing.seller];
  if (!seller) throw new GameError('O vendedor não está mais no jogo deste chat.');
  if (seller.banned) throw new GameError('Este vendedor está impedido de negociar. O anúncio volta para ele quando vencer.');
  const qty = quantity(args[2] ?? listing.qty, listing.qty);
  if (MARKET.stock - stock(rp, listing.item) < qty) throw new GameError('Sua mochila não tem espaço para essa quantidade.');
  const total = integer(listing.unit * qty, { label: 'Total' }), fee = marketFee(total);
  debit(player, total);
  credit(seller, total - fee);
  put(rp, listing.item, qty);
  listing.qty -= qty;
  if (!listing.qty) delete book.listings[listing.id];
  book.log.push({ item: listing.item, qty, unit: listing.unit, at: now });
  if (book.log.length > MARKET.log) book.log.splice(0, book.log.length - MARKET.log);
  rp.updatedAt = player.updatedAt = seller.updatedAt = now;
  const item = getRPItem(listing.item);
  return report([`Você comprou ${item.name} ×${qty} de ${seller.name} por ${total} WoK coin.`,
    `O vendedor recebeu ${total - fee}; ${fee} de taxa saiu de circulação.`, `Saldo: ${player.coins} WoK coin.`]);
}
