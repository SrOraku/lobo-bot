'use strict';
// 🏪 LOBO BUSINESS (seção 11 do Prompt Supremo): catálogo, estoque, pedidos, orçamento, vendas e fila de atendimento.
//  • Por grupo; desligado por padrão (!lobonegocios on). Só admins cadastram produtos e mudam o andamento dos pedidos.
//  • NENHUM pagamento real: o bot não cobra, não recebe e não gera boleto/Pix. O pedido só registra o combinado; o acerto do dinheiro é entre as pessoas.
//  • Valores em reais (centavos no banco), sem relação com a WoK Coin.
//  • Estoque e pedido mudam juntos numa transação: não existe venda acima do estoque, e cancelar devolve o estoque.
const { fold, clean, brl, parseMoney } = require('./personal');
const LIMITS = Object.freeze({ products: 100, orderItems: 8, perItem: 99, openOrdersPerUser: 5, queue: 50, stockMax: 100_000 });
const ORDER_FLOW = Object.freeze({ novo: ['pago', 'preparando', 'enviado', 'entregue', 'cancelado'], pago: ['preparando', 'enviado', 'entregue', 'cancelado'], preparando: ['enviado', 'entregue', 'cancelado'], enviado: ['entregue', 'cancelado'], entregue: [], cancelado: [] });
const ICON = Object.freeze({ novo: '🆕', pago: '💳', preparando: '🛠️', enviado: '📦', entregue: '✅', cancelado: '❌' });
const num = word => { const n = Number(String(word || '').replace(/^#/, '')); return Number.isInteger(n) && n > 0 ? n : null; };
const trunc = (value, n = 60) => (String(value).length > n ? String(value).slice(0, n - 1) + '…' : String(value));

function createBusinessStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const store = {
    count: chat => sql('SELECT count(*) n FROM lobo_catalog WHERE chat_jid=?').get(chat).n,
    products: (chat, all = false) => sql(`SELECT id,name,cents,stock,active FROM lobo_catalog WHERE chat_jid=? ${all ? '' : 'AND active=1'} ORDER BY id LIMIT 100`).all(chat),
    product: (chat, id) => sql('SELECT * FROM lobo_catalog WHERE chat_jid=? AND id=?').get(chat, id) || null,
    addProduct: (chat, name, cents, stock) => sql('INSERT OR IGNORE INTO lobo_catalog(chat_jid,name,cents,stock,created_at) VALUES(?,?,?,?,?)').run(chat, name, cents, stock, now()),
    setPrice: (chat, id, cents) => sql('UPDATE lobo_catalog SET cents=? WHERE chat_jid=? AND id=?').run(cents, chat, id).changes > 0,
    setActive: (chat, id, active) => sql('UPDATE lobo_catalog SET active=? WHERE chat_jid=? AND id=?').run(active ? 1 : 0, chat, id).changes > 0,
    setStock: (chat, id, stock) => sql('UPDATE lobo_catalog SET stock=? WHERE chat_jid=? AND id=? AND ?>=0').run(stock, chat, id, stock).changes > 0,
    openOrders: (chat, buyer) => sql("SELECT count(*) n FROM lobo_orders WHERE chat_jid=? AND buyer=? AND status NOT IN ('entregue','cancelado')").get(chat, buyer).n,
    // cria o pedido e baixa o estoque numa transação só; falta de estoque desfaz tudo
    placeOrder: (chat, buyer, wanted, note = '') => raw.transaction(() => {
      const items = [];
      for (const [id, qty] of wanted) {
        const p = sql('SELECT id,name,cents,stock,active FROM lobo_catalog WHERE chat_jid=? AND id=?').get(chat, id);
        if (!p || !p.active) throw Object.assign(Error(`O produto #${id} não existe ou está indisponível.`), { code: 'SEM_PRODUTO' });
        if (p.stock < qty) throw Object.assign(Error(`Estoque insuficiente de *${p.name}* (restam ${p.stock}).`), { code: 'SEM_ESTOQUE' });
        sql('UPDATE lobo_catalog SET stock=stock-? WHERE id=? AND stock>=?').run(qty, p.id, qty);
        items.push({ id: p.id, name: p.name, qty, cents: p.cents });
      }
      const total = items.reduce((a, i) => a + i.qty * i.cents, 0);
      const id = sql('INSERT INTO lobo_orders(chat_jid,buyer,items,cents,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(chat, buyer, JSON.stringify(items), total, note, now(), now()).lastInsertRowid;
      return { id, items, total };
    })(),
    orders: (chat, { buyer, all = false } = {}) => sql(`SELECT id,buyer,items,cents,status,created_at FROM lobo_orders WHERE chat_jid=? ${all ? '' : "AND status NOT IN ('entregue','cancelado')"} ${buyer ? 'AND buyer=?' : ''} ORDER BY id DESC LIMIT 15`).all(...[chat, ...(buyer ? [buyer] : [])]),
    order: (chat, id) => sql('SELECT * FROM lobo_orders WHERE chat_jid=? AND id=?').get(chat, id) || null,
    // muda o andamento; cancelar devolve o estoque (uma única vez, pois cancelado é estado final)
    moveOrder: (chat, id, status) => raw.transaction(() => {
      const o = sql('SELECT * FROM lobo_orders WHERE chat_jid=? AND id=?').get(chat, id);
      if (!o) throw Object.assign(Error('Pedido não encontrado neste grupo.'), { code: 'SEM_PEDIDO' });
      if (!(ORDER_FLOW[o.status] || []).includes(status)) throw Object.assign(Error(`Não dá para ir de *${o.status}* para *${status}*.`), { code: 'FLUXO' });
      if (status === 'cancelado') for (const i of JSON.parse(o.items)) sql('UPDATE lobo_catalog SET stock=stock+? WHERE chat_jid=? AND id=?').run(i.qty, chat, i.id);
      sql('UPDATE lobo_orders SET status=?, updated_at=? WHERE id=?').run(status, now(), id);
      return { ...o, status };
    })(),
    sales(chat, sinceMs) {
      const rows = sql("SELECT status, count(*) n, sum(cents) cents FROM lobo_orders WHERE chat_jid=? AND created_at>=? GROUP BY status").all(chat, sinceMs);
      const top = {};
      for (const o of sql("SELECT items FROM lobo_orders WHERE chat_jid=? AND created_at>=? AND status<>'cancelado'").all(chat, sinceMs)) for (const i of JSON.parse(o.items)) top[i.name] = (top[i.name] || 0) + i.qty;
      return { rows, top: Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5) };
    },
    // fila de atendimento
    queue: chat => sql("SELECT id,user_jid,topic FROM lobo_queue WHERE chat_jid=? AND status='espera' ORDER BY id LIMIT 50").all(chat),
    joinQueue: (chat, user, topic) => sql('INSERT INTO lobo_queue(chat_jid,user_jid,topic,created_at) VALUES(?,?,?,?)').run(chat, user, topic, now()).lastInsertRowid,
    inQueue: (chat, user) => sql("SELECT id FROM lobo_queue WHERE chat_jid=? AND user_jid=? AND status='espera'").get(chat, user) || null,
    leaveQueue: (chat, user) => sql("UPDATE lobo_queue SET status='saiu' WHERE chat_jid=? AND user_jid=? AND status='espera'").run(chat, user).changes > 0,
    nextInQueue: chat => raw.transaction(() => {
      const next = sql("SELECT id,user_jid,topic FROM lobo_queue WHERE chat_jid=? AND status='espera' ORDER BY id LIMIT 1").get(chat);
      if (next) sql("UPDATE lobo_queue SET status='atendido' WHERE id=?").run(next.id);
      return next || null;
    })(),
    clearQueue: chat => sql("UPDATE lobo_queue SET status='saiu' WHERE chat_jid=? AND status='espera'").run(chat).changes,
  };
  return store;
}

// "3x Camiseta 45,90; 2x Boné 30; desconto 10%; frete 15" → { lines, subtotal, discount, shipping, total } (só conta; sem rede, sem pagamento)
function quote(input) {
  const parts = String(input || '').split(/[;\n]+/).map(s => s.trim()).filter(Boolean);
  const lines = []; let discountPct = 0, discountCents = 0, shipping = 0;
  for (const part of parts) {
    const low = fold(part);
    let m;
    if ((m = /^desconto\s+(\d+(?:[.,]\d+)?)\s*%$/.exec(low))) { discountPct = Number(m[1].replace(',', '.')); if (!(discountPct >= 0 && discountPct <= 100)) throw Error('Desconto em % precisa ficar entre 0 e 100.'); continue; }
    if ((m = /^desconto\s+(.+)$/.exec(low))) { discountCents = parseMoney(m[1]); if (!discountCents) throw Error(`Não entendi o desconto "${m[1]}".`); continue; }
    if ((m = /^frete\s+(.+)$/.exec(low))) { shipping = parseMoney(m[1]); if (!shipping) throw Error(`Não entendi o frete "${m[1]}".`); continue; }
    m = /^(?:(\d{1,4})\s*x\s*)?(.+?)\s+(r\$\s*)?(\d[\d.,]*)$/i.exec(part);
    if (!m) throw Error(`Não entendi a linha "${trunc(part, 40)}". Use: 3x Nome 45,90`);
    const cents = parseMoney(m[4]);
    if (!cents) throw Error(`Preço inválido em "${trunc(part, 40)}".`);
    lines.push({ qty: Number(m[1] || 1), name: clean(m[2], 40), cents });
  }
  if (!lines.length) throw Error('Informe ao menos um item.');
  if (lines.length > 20) throw Error('No máximo 20 itens por orçamento.');
  const subtotal = lines.reduce((a, l) => a + l.qty * l.cents, 0);
  const discount = Math.min(subtotal, Math.round(subtotal * discountPct / 100) + discountCents);
  return { lines, subtotal, discount, shipping, total: subtotal - discount + shipping };
}

function createBusinessCommands({ store, featureOn = () => true, now = Date.now } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const reply = (sock, ctx, text, mentions = []) => sock.sendMessage(ctx.jid, { text, ...(mentions.length ? { mentions } : {}) }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const argv = ctx => (ctx.args || []).map(String);
  const rest = ctx => String(ctx.argText ?? argv(ctx).join(' ')).trim();
  const afterWord = ctx => rest(ctx).replace(/^\S+\s*/, '');
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  const who = jid => '@' + String(jid).split('@')[0].split(':')[0];
  const help = (sock, ctx, title, lines, mentions = []) => reply(sock, ctx, card(title, lines, { formatNumbers: false }), mentions);
  const adminOnly = (sock, ctx) => reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo podem fazer isso._');
  const NO_PAYMENT = '_O bot não cobra nem recebe dinheiro: o pagamento é combinado entre vocês._';
  async function gate(sock, ctx) {
    if (!ctx.isGroup) { await reply(sock, ctx, '👥 Isto funciona só dentro de grupos.'); return false; }
    if (!featureOn(ctx.jid, 'lobonegocios')) { await reply(sock, ctx, `⏸️ O Lobo Negócios está desligado neste grupo. Admin: ${pre(ctx)}lobonegocios on`); return false; }
    return true;
  }

  async function catalogo(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), chat = ctx.jid;
    if (['add', 'novo', 'adicionar'].includes(action)) {
      if (!isAdmin(ctx)) return adminOnly(sock, ctx);
      const [name, price, stock = '0'] = afterWord(ctx).split('|').map(s => s.trim());
      const cents = parseMoney(price), qty = Number(stock);
      if (!name || !cents || !Number.isInteger(qty) || qty < 0 || qty > LIMITS.stockMax) return reply(sock, ctx, `Use ${command(p + 'catalogo add Camiseta | 45,90 | 10')} (nome | preço | estoque).`);
      if (store.count(chat) >= LIMITS.products) return reply(sock, ctx, `❌ Limite de ${LIMITS.products} produtos.`);
      const r = store.addProduct(chat, clean(name, 40), cents, qty);
      return reply(sock, ctx, r.changes ? `🏷️ Produto *#${r.lastInsertRowid}* cadastrado: ${clean(name, 40)} — ${brl(cents)} (${qty} em estoque).` : '❌ Já existe um produto com esse nome.');
    }
    if (['preco', 'preço', 'estoque', 'ativar', 'desativar'].includes(action)) {
      if (!isAdmin(ctx)) return adminOnly(sock, ctx);
      const prod = store.product(chat, num(args[1]));
      if (!prod) return reply(sock, ctx, '❌ Produto não encontrado.');
      if (action === 'ativar' || action === 'desativar') { store.setActive(chat, prod.id, action === 'ativar'); return reply(sock, ctx, `🏷️ *${prod.name}* ${action === 'ativar' ? 'voltou ao catálogo' : 'saiu do catálogo'}.`); }
      if (action.startsWith('pre')) { const cents = parseMoney(args[2]); if (!cents) return reply(sock, ctx, `Use ${command(p + 'catalogo preco ' + prod.id + ' 49,90')}.`); store.setPrice(chat, prod.id, cents); return reply(sock, ctx, `🏷️ *${prod.name}* agora custa ${brl(cents)}.`); }
      const raw = String(args[2] || ''), value = Number(raw.replace(/^[+-]/, ''));
      if (!/^[+-]?\d+$/.test(raw) || value > LIMITS.stockMax) return reply(sock, ctx, `Use ${command(p + 'catalogo estoque ' + prod.id + ' +10')} (soma), ${command('-3')} (tira) ou um número (define).`);
      const next = /^[+-]/.test(raw) ? prod.stock + Number(raw) : Number(raw);
      if (next < 0 || next > LIMITS.stockMax) return reply(sock, ctx, '❌ O estoque não pode ficar negativo nem passar do limite.');
      store.setStock(chat, prod.id, next);
      return reply(sock, ctx, `📦 Estoque de *${prod.name}*: ${prod.stock} → *${next}*${next === 0 ? ' (esgotado)' : ''}.`);
    }
    const products = store.products(chat, isAdmin(ctx) && action === 'todos');
    if (!products.length) return help(sock, ctx, '🏪 CATÁLOGO', ['Catálogo vazio.', isAdmin(ctx) ? `${command(p + 'catalogo add Camiseta | 45,90 | 10')}` : 'Um admin precisa cadastrar os produtos.']);
    return help(sock, ctx, '🏪 CATÁLOGO', [...products.map(x => `▸ #${x.id} *${x.name}* — ${brl(x.cents)} ${x.stock > 0 ? `(${x.stock} disp.)` : '_(esgotado)_'}${x.active ? '' : ' 🚫'}`), `_${p}pedido ID quantidade_ — ex.: ${p}pedido 1 2_`, NO_PAYMENT]);
  }

  async function pedido(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), chat = ctx.jid, admin = isAdmin(ctx);
    if (!args.length || ['lista', 'listar', 'todos', 'meus'].includes(action)) {
      const rows = store.orders(chat, { buyer: admin && action !== 'meus' ? null : ctx.sender, all: action === 'todos' });
      if (!rows.length) return help(sock, ctx, '🧾 PEDIDOS', ['Nenhum pedido em andamento.', `${command(p + 'pedido 1 2')} faz um pedido do produto 1 (2 unidades).`, NO_PAYMENT]);
      return help(sock, ctx, '🧾 PEDIDOS', [...rows.map(o => `${ICON[o.status]} #${o.id} ${brl(o.cents)} — ${o.status}${admin ? ` — ${who(o.buyer)}` : ''}\n  ${JSON.parse(o.items).map(i => `${i.qty}x ${trunc(i.name, 20)}`).join(', ')}`), admin ? `_${p}pedido status ID pago|preparando|enviado|entregue|cancelado_` : `_${p}pedido cancelar ID (só enquanto novo)_`], rows.map(o => o.buyer));
    }
    if (['status', 'cancelar'].includes(action)) {
      const id = num(args[1]), o = store.order(chat, id), status = action === 'cancelar' ? 'cancelado' : fold(args[2]);
      if (!o) return reply(sock, ctx, '❌ Pedido não encontrado neste grupo.');
      if (action === 'cancelar' && !admin && !(o.buyer === ctx.sender && o.status === 'novo')) return reply(sock, ctx, '❌ Você só cancela o seu pedido enquanto ele está *novo*; depois fale com um admin.');
      if (action === 'status' && !admin) return adminOnly(sock, ctx);
      try { const moved = store.moveOrder(chat, id, status); return reply(sock, ctx, `${ICON[status]} Pedido *#${id}* agora está *${status}*.${status === 'cancelado' ? ' Estoque devolvido.' : ''}`, [moved.buyer]); }
      catch (error) { return reply(sock, ctx, `❌ ${error.message}`); }
    }
    // !pedido ID qtd [ID qtd ...]
    const nums = args.map(Number);
    if (nums.length < 2 || nums.length % 2 || nums.some(n => !Number.isInteger(n) || n < 1)) return reply(sock, ctx, `Use ${command(p + 'pedido ID quantidade')} (pode repetir: ${p}pedido 1 2 3 1).`);
    const wanted = new Map();
    for (let i = 0; i < nums.length; i += 2) wanted.set(nums[i], (wanted.get(nums[i]) || 0) + nums[i + 1]);
    if (wanted.size > LIMITS.orderItems || [...wanted.values()].some(q => q > LIMITS.perItem)) return reply(sock, ctx, `❌ No máximo ${LIMITS.orderItems} produtos e ${LIMITS.perItem} unidades de cada.`);
    if (store.openOrders(chat, ctx.sender) >= LIMITS.openOrdersPerUser) return reply(sock, ctx, `❌ Você já tem ${LIMITS.openOrdersPerUser} pedidos em andamento.`);
    try {
      const order = store.placeOrder(chat, ctx.sender, [...wanted]);
      return reply(sock, ctx, `🧾 *Pedido #${order.id} registrado*\n${order.items.map(i => `▸ ${i.qty}x ${i.name} — ${brl(i.qty * i.cents)}`).join('\n')}\n*Total: ${brl(order.total)}*\n${NO_PAYMENT}`, [ctx.sender]);
    } catch (error) { return reply(sock, ctx, `❌ ${error.code ? error.message : 'Não consegui registrar o pedido agora.'}`); }
  }

  async function orcamento(sock, ctx) {
    const input = rest(ctx);
    if (!input) return reply(sock, ctx, card('🧮 ORÇAMENTO', [`${command(pre(ctx) + 'orcamento 3x Camiseta 45,90; 2x Boné 30; desconto 10%; frete 15')}`, '_Itens separados por ";" • desconto em % ou em R$ • frete. É só uma conta: nada é cobrado._'], { formatNumbers: false }));
    try {
      const q = quote(input);
      return reply(sock, ctx, `🧮 *ORÇAMENTO*\n${q.lines.map(l => `▸ ${l.qty}x ${l.name} — ${brl(l.qty * l.cents)}`).join('\n')}\nSubtotal: ${brl(q.subtotal)}${q.discount ? `\nDesconto: -${brl(q.discount)}` : ''}${q.shipping ? `\nFrete: ${brl(q.shipping)}` : ''}\n*Total: ${brl(q.total)}*\n_Válido só como estimativa; nenhum pagamento é feito pelo bot._`);
    } catch (error) { return reply(sock, ctx, `❌ ${error.message}`); }
  }

  async function vendas(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    if (!isAdmin(ctx)) return adminOnly(sock, ctx);
    const days = Math.min(90, Math.max(1, Number(argv(ctx)[0]) || 30)), s = store.sales(ctx.jid, now() - days * 86_400_000);
    if (!s.rows.length) return reply(sock, ctx, `📈 Sem pedidos nos últimos ${days} dia(s).`);
    const done = s.rows.filter(r => r.status !== 'cancelado'), total = done.reduce((a, r) => a + r.cents, 0), count = done.reduce((a, r) => a + r.n, 0);
    return help(sock, ctx, `📈 VENDAS ${days} DIAS`, [`Pedidos válidos: *${count}* • Total: *${brl(total)}*`, ...s.rows.map(r => `${ICON[r.status]} ${r.status}: ${r.n} (${brl(r.cents)})`), ...(s.top.length ? ['*Mais pedidos*', ...s.top.map(([name, qty]) => `▸ ${name}: ${qty}`)] : []), '_Valores registrados pelo grupo; o bot não processa pagamentos._']);
  }

  async function fila(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), chat = ctx.jid;
    if (['entrar', 'pegar', 'senha'].includes(action)) {
      if (store.inQueue(chat, ctx.sender)) return reply(sock, ctx, '⏳ Você já está na fila.');
      if (store.queue(chat).length >= LIMITS.queue) return reply(sock, ctx, '❌ A fila está cheia agora.');
      store.joinQueue(chat, ctx.sender, clean(afterWord(ctx), 80));
      const position = store.queue(chat).findIndex(q => q.user_jid === ctx.sender) + 1;
      return reply(sock, ctx, `🎟️ Você entrou na fila: posição *${position}*.`, [ctx.sender]);
    }
    if (['sair', 'desistir'].includes(action)) return reply(sock, ctx, store.leaveQueue(chat, ctx.sender) ? '👋 Você saiu da fila.' : 'ℹ️ Você não estava na fila.');
    if (['proximo', 'próximo', 'chamar'].includes(action)) {
      if (!isAdmin(ctx)) return adminOnly(sock, ctx);
      const next = store.nextInQueue(chat);
      return reply(sock, ctx, next ? `📣 Próximo da fila: ${who(next.user_jid)}${next.topic ? ` — ${next.topic}` : ''}` : '✅ A fila está vazia.', next ? [next.user_jid] : []);
    }
    if (action === 'limpar') { if (!isAdmin(ctx)) return adminOnly(sock, ctx); return reply(sock, ctx, `🧹 Fila limpa (${store.clearQueue(chat)} pessoa(s)).`); }
    const queue = store.queue(chat);
    return help(sock, ctx, '🎟️ FILA DE ATENDIMENTO', queue.length ? [...queue.slice(0, 15).map((q, i) => `${i + 1}. ${who(q.user_jid)}${q.topic ? ` — ${trunc(q.topic, 40)}` : ''}`), `_${p}fila entrar • sair${isAdmin(ctx) ? ' • proximo • limpar' : ''}_`] : ['Fila vazia.', `${command(p + 'fila entrar assunto')}`], queue.slice(0, 15).map(q => q.user_jid));
  }

  return { catalogo, pedido, orcamento, vendas, fila };
}

let sharedStore = null;
const businessStore = () => sharedStore || (sharedStore = createBusinessStore(require('../utils/database').db));

function registerBusinessCommands(r) {
  const c = createBusinessCommands({ store: businessStore(), featureOn: (chat, id) => require('./community').featureOn(chat, id) });
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'negocios', description, usage, example: usage, handler, cooldown: 1500, groupOnly: true, ...extra });
  def('catalogo', 'Catálogo de produtos e estoque do grupo', '!catalogo add Camiseta | 45,90 | 10', c.catalogo, { aliases: ['catálogo', 'produtos', 'vitrine'] });
  def('pedido', 'Fazer e acompanhar pedidos (sem pagamento pelo bot)', '!pedido 1 2', c.pedido, { aliases: ['pedidos', 'encomenda'] });
  def('orcamento', 'Calcular um orçamento (só conta)', '!orcamento 3x Camiseta 45,90; frete 15', c.orcamento, { aliases: ['orçamento', 'cotacaoitens'], groupOnly: false });
  def('vendas', 'Admins: resumo de vendas do grupo', '!vendas 30', c.vendas, { aliases: ['relatoriovendas', 'resumovendas'], minLevel: 1 });
  def('fila', 'Fila de atendimento do grupo', '!fila entrar assunto', c.fila, { aliases: ['atendimento', 'senha'] });
}

module.exports = { LIMITS, ORDER_FLOW, quote, createBusinessStore, createBusinessCommands, registerBusinessCommands, businessStore };
