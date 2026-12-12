'use strict';
// Telas que juntam o ecossistema: !jornada (o caminho de cada jogador entre Floresta, cidade RP, oficina, mercado e
// expedições) e !saudewok (painel de saúde da economia, só para o dono e só com números agregados).
// As duas apenas leem: nenhum saldo, item ou progresso muda por consultar.

const { frameMenu, frameNotice } = require('../menus/render');
const { mono, command } = require('../ui/text');
const { LEVELS } = require('../middlewares/permissions');
const context = require('../isolation/context');
const { canonicalPlayer } = require('../services/player-identity');
const { createForest } = require('../forest/service');
const { companionPassive } = require('../lineage/service');
const { createMissions } = require('../missions/service');
const { createEconomyHealth } = require('../economy/health');
const { MATERIALS } = require('../forest/model');
const achievements = require('../progression/achievements');

const ECO_MISSIONS = Object.freeze(['d-floresta', 's-oficina', 's-expedicao']);
const ECO_ACHIEVEMENTS = Object.freeze(['guardiao_floresta', 'testemunha', 'artesao', 'faroleiro']);
const rawDatabase = db => db?.[Symbol.for('lobo.rawDatabase')] || db;
const count = value => (Number.isSafeInteger(value) && value > 0 ? value : 0);
const name = (map, id) => (MATERIALS[id] ? `${MATERIALS[id].emoji} ${MATERIALS[id].name}` : map.get(id) || id);

function hasTable(db, table) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table));
}

/** Dados da jornada de um jogador. `addon` traz { RECIPES, getJob, getRPItem } do módulo da Alcateia (ESM). */
function createJourney(api, { now = Date.now, addon } = {}) {
  const db = rawDatabase(api.db);
  function read(chat, original) {
    const id = context.chatId(chat), user = canonicalPlayer(db, id, original);
    if (!user) throw Object.assign(new Error('Não consegui identificar seu perfil. Tente novamente em instantes.'), { code: 'JOURNEY_IDENTITY' });
    const forest = createForest(api, { now });
    const out = { user, forest: null, companion: null, rp: null, market: null, missions: [], achievements: null };
    try { out.forest = { ...forest.trails(id, original), stash: forest.stash(id, original) }; } catch { out.forest = null; }
    if (out.forest) { try { out.forest.festival = forest.peek(id)?.festival || null; } catch { out.forest.festival = null; } }
    try { out.companion = companionPassive(api.db, id, user, now()); } catch { out.companion = null; }
    let game = null;
    try { game = JSON.parse(db.prepare('SELECT state FROM universal_game_states WHERE chat_jid=?').get(id)?.state || 'null'); } catch { game = null; }
    const player = game?.players?.[user];
    if (player) {
      const inventory = player.rp?.inventory && typeof player.rp.inventory === 'object' ? player.rp.inventory : {};
      const items = Object.entries(inventory).map(([item, qty]) => [item, count(qty)]).filter(([, qty]) => qty);
      let job = null;
      try { job = player.rp?.jobId && addon ? addon.getJob(player.rp.jobId) : null; } catch { job = null; }
      const has = Object.fromEntries(items);
      const recipes = addon?.RECIPES || [];
      const craftable = recipes.filter(recipe => Object.entries(recipe.materials).every(([item, qty]) => (has[item] || 0) >= qty)).map(recipe => recipe.id);
      const affinity = job ? recipes.filter(recipe => recipe.careers.includes(job.category)).map(recipe => recipe.id) : [];
      out.rp = {
        started: Boolean(player.rp), job: job ? { name: job.name, category: job.category } : null, reputation: count(player.rp?.reputation),
        items, craftable, affinity, expeditions: count(player.fieldJournal?.completed),
        clan: player.clan && game.clans?.[player.clan] ? String(game.clans[player.clan].name || player.clan) : null,
      };
      const book = game.rp?.market;
      if (book && typeof book === 'object') {
        const at = now(), listings = Object.values(book.listings || {});
        // Vencidas só saem do estado no próximo uso do mercado; aqui já não contam.
        const orders = Object.values(book.orders || {}).filter(entry => entry && Number(entry.expiresAt) > at);
        out.market = {
          listings: listings.filter(entry => entry?.seller === user).length,
          orders: orders.filter(entry => entry?.buyer === user).length,
          // Encomendas de outras pessoas que este jogador já poderia entregar com o que tem na mochila.
          deliverable: orders.filter(entry => entry.buyer !== user && (has[entry.item] || 0) > 0).length,
          open: orders.length,
        };
      }
    }
    try {
      const missions = createMissions(api, { now });
      out.missions = missions.list(id, original).filter(item => ECO_MISSIONS.includes(item.id));
    } catch { out.missions = []; }
    if (hasTable(db, 'user_achievements')) {
      const owned = new Set(db.prepare('SELECT achievement_id FROM user_achievements WHERE chat_jid=? AND user_jid=?').all(id, user).map(row => row.achievement_id));
      out.achievements = { owned: owned.size, total: achievements.length, eco: ECO_ACHIEVEMENTS.map(key => ({ ...achievements.find(item => item.id === key), owned: owned.has(key) })) };
    }
    return out;
  }
  return { read };
}

/** Um só próximo passo, do mais concreto para o mais geral. */
function nextStep(view, p) {
  if (view.forest?.stash?.length) return `Seus materiais estão no armazém da floresta: qualquer ação da cidade (${command(p + 'rp')}) leva tudo para a mochila.`;
  const ready = view.missions.find(item => item.complete && !item.claimed);
  if (ready) return `A missão *${ready.name}* está pronta: ${command(p + 'missoes resgatar ' + ready.id)}.`;
  const festival = view.forest?.festival;
  if (festival && !view.forest.remaining?.[festival.action]) return `A *${festival.name}* está na floresta: ${command(p + festival.action)} agora rende mais ${name(new Map(), festival.item)}.`;
  if (view.market?.deliverable) return `Há ${mono(view.market.deliverable)} encomenda(s) que você já pode atender: ${command(p + 'mercado pedidos')}.`;
  if (view.rp?.craftable?.length) return `Você já tem material para fabricar: ${command(p + 'oficina receitas')}.`;
  const free = view.forest && Object.values(view.forest.remaining || {}).some(ms => !ms);
  if (free) return `Suas trilhas estão livres: ${command(p + 'cacar')}, ${command(p + 'plantar')} ou ${command(p + 'patrulhar')} rendem materiais para a oficina.`;
  if (!view.rp) return `Comece na cidade com ${command(p + 'rp')} para guardar materiais e fabricar itens.`;
  if (!view.rp.job) return `Escolha uma profissão (${command(p + 'profissoes')}): receitas afins rendem reputação nas encomendas.`;
  return `Junte a matilha numa expedição: ${command(p + 'expedicao criar')}.`;
}

function render(view, p, who) {
  const sections = [], labels = view.labels || new Map();
  if (view.forest) {
    const free = Object.values(view.forest.remaining || {}).filter(ms => !ms).length;
    const lines = [`🌲 *Floresta Viva* • karma ${mono(view.forest.karma)} • trilhas livres ${mono(free + '/' + Object.keys(view.forest.remaining || {}).length)}`];
    if (view.forest.festival) lines.push(`${view.forest.festival.emoji} Festival: *${view.forest.festival.name}* • ${command(p + view.forest.festival.action)} rende mais ${name(labels, view.forest.festival.item)}`);
    if (view.forest.stash.length) lines.push(`🧺 No armazém: ${view.forest.stash.map(({ item, qty }) => `${name(labels, item)} ×${qty}`).join(' • ')}`);
    sections.push(lines.join('\n'));
  }
  sections.push(view.companion
    ? `🐺 *Companheiro:* ${view.companion.wolf} • ✨ ${view.companion.name} _(${view.companion.description})_`
    : `🐺 *Companheiro:* nenhum talento raro ativo. ${command(p + 'companheiro')} • ${command(p + 'adotar')}`);
  if (view.rp) {
    const materials = view.rp.items.filter(([item]) => MATERIALS[item]);
    const lines = [`🏙️ *Cidade RP* • ${view.rp.job ? `💼 ${view.rp.job.name} (${view.rp.job.category})` : '💼 sem profissão'} • reputação ${mono(view.rp.reputation)}`];
    lines.push(`🎒 Mochila: ${mono(view.rp.items.reduce((sum, [, qty]) => sum + qty, 0))} item(ns)${materials.length ? ' • ' + materials.map(([item, qty]) => `${name(labels, item)} ×${qty}`).join(' • ') : ''}`);
    if (view.rp.craftable.length) lines.push(`⚒️ Pode fabricar agora: ${view.rp.craftable.map(id => name(labels, id)).join(', ')}`);
    if (view.rp.affinity.length) lines.push(`🤝 Receitas da sua profissão (+reputação ao entregar encomendas): ${view.rp.affinity.map(id => name(labels, id)).join(', ')}`);
    lines.push(`🏮 Expedições concluídas: ${mono(view.rp.expeditions)}${view.rp.clan ? ` • ⚔️ Alcateia: ${view.rp.clan}` : ''}`);
    sections.push(lines.join('\n'));
  } else {
    sections.push(`🏙️ *Cidade RP:* ainda não começou. ${command(p + 'rp')}`);
  }
  if (view.market) sections.push(`🛒 *Mercado* • seus anúncios ${mono(view.market.listings)} • suas encomendas ${mono(view.market.orders)} • abertas no chat ${mono(view.market.open)}`);
  if (view.missions.length) sections.push('🎯 *Missões do ecossistema*\n' + view.missions.map(item => `${item.claimed ? '✅' : item.complete ? '🎁' : '🐾'} ${item.name} ${mono(item.progress + '/' + item.target)}`).join('\n'));
  if (view.achievements) sections.push(`🏆 *Conquistas* ${mono(view.achievements.owned + '/' + view.achievements.total)}\n` + view.achievements.eco.map(item => `${item.owned ? '✅' : '🔒'} ${item.emoji} ${item.name} — _${item.description}_`).join('\n'));
  sections.push(`🧭 *Próximo passo:* ${nextStep(view, p)}`);
  sections.push(`> 🌲 ${command(p + 'floresta')} • ⚒️ ${command(p + 'oficina')} • 🛒 ${command(p + 'mercado')} • 🏮 ${command(p + 'expedicao')} • 🎯 ${command(p + 'missoes')}`);
  return frameMenu(`🧭 JORNADA${who ? ' DE ' + who.toUpperCase() : ''}`, sections);
}

function createJourneyHandler({ api, prefix = () => require('../config').get('PREFIX'), now = Date.now, loadAddon } = {}) {
  const load = loadAddon || (async () => {
    const [workshop, jobs, shop] = await Promise.all([import('../../addons/alcateia/src/rp/workshop.js'), import('../../addons/alcateia/src/rp/jobs.js'), import('../../addons/alcateia/src/rp/shop.js')]);
    return { RECIPES: workshop.RECIPES, getJob: jobs.getJob, getRPItem: shop.getRPItem };
  });
  return async function jornada(sock, ctx) {
    const reply = text => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
    try {
      let addon = null;
      try { addon = await load(); } catch { addon = null; }
      const view = createJourney(api || require('../utils/database'), { now, addon }).read(ctx.jid, ctx.sender);
      const labels = new Map();
      for (const id of [...(view.rp?.items || []).map(([item]) => item), ...(view.rp?.craftable || []), ...(view.rp?.affinity || [])]) {
        try { const item = addon?.getRPItem(id); if (item) labels.set(id, item.name); } catch { /* id sem item na loja RP */ }
      }
      view.labels = labels;
      const who = String(ctx.pushName || '').replace(/[*_~`]/g, '').slice(0, 24).trim();
      return reply(render(view, prefix(), who));
    } catch (error) {
      return reply(frameNotice('⚠️ JORNADA', [error.code === 'JOURNEY_IDENTITY' ? error.message : 'Não consegui montar sua jornada agora. Nada foi alterado.']));
    }
  };
}

const coins = value => mono(Number(value || 0).toLocaleString('pt-BR'));
function renderHealth(data, p) {
  const sections = [
    `💰 *Em circulação:* ${coins(data.supply)} WoK coin em ${mono(data.wallets)} carteira(s)\n📊 Média ${coins(data.average)} • mediana ${coins(data.median)}`,
    `⚖️ *Concentração:* ${data.topCount === 1 ? 'o maior saldo tem' : `os ${mono(data.topCount)} maiores saldos têm`} ${mono(data.topShare + '%')} • Gini ${mono(data.gini.toFixed(2).replace('.', ','))}\n_Gini perto de zero: moedas bem distribuídas; perto de um: poucas pessoas com quase tudo._`,
  ];
  if (data.series.length > 1) sections.push('📈 *Circulação por dia*\n' + data.series.slice(-7).map(point => `${point.day.slice(5).split('-').reverse().join('/')} ${coins(point.supply)}`).join('\n'));
  if (data.change) sections.push(`↕️ *Desde ${data.change.since.slice(5).split('-').reverse().join('/')}:* ${data.change.amount >= 0 ? '+' : ''}${coins(data.change.amount)}${data.change.percent === null ? '' : ` (${data.change.percent >= 0 ? '+' : ''}${data.change.percent}%)`}`);
  else sections.push('↕️ _A série diária começa no primeiro dia em que o bot roda esta versão; ainda não há comparação._');
  const f = data.flows;
  sections.push([
    `🔄 *Fluxos registrados em ${data.days} dias*`,
    `➕ Criado ${coins(f.created)} • ➖ Retirado ${coins(f.destroyed)} • ↔️ Entre jogadores ${coins(f.moved)}`,
    ...(f.sources.length ? ['Origens: ' + f.sources.map(item => `${item.name} ${coins(item.amount)}`).join(' • ')] : []),
    ...(f.sinks.length ? ['Destinos: ' + f.sinks.map(item => `${item.name} ${coins(item.amount)}`).join(' • ')] : []),
    '_Ganhos e gastos internos da Alcateia e da Cidade RP mudam o saldo sem entrar neste registro._',
  ].join('\n'));
  const m = data.market;
  sections.push(`🛒 *Mercado:* ${mono(m.listings)} anúncio(s) • ${mono(m.orders)} encomenda(s) com ${coins(m.escrow)} em custódia\n🔥 Taxa queimada (total) ${coins(m.burned)} • ${mono(m.trades)} negócio(s) recentes, ${coins(m.volume)} movimentados`);
  const forest = data.materials;
  if (forest) {
    const lines = [forest.items.length
      ? `🌲 *Materiais colhidos em ${data.days} dias:* ${mono(forest.total)}\n` + forest.items.map(entry => `${entry.emoji} ${entry.name} ${mono(entry.qty)}`).join(' • ')
      : `🌲 _Nenhum material colhido na floresta em ${data.days} dias._`];
    const decimal = value => mono(String(value).replace('.', ','));
    if (forest.festival) lines.push(`🎉 *${forest.festival.names.join(' e ')}* (${mono(forest.festival.hours + ' h')} no período): ${decimal(forest.festival.rate)}/dia na festa × ${forest.festival.normal === null ? '—' : decimal(forest.festival.normal)}/dia fora${forest.festival.ratio ? ` (${decimal(forest.festival.ratio + '×')})` : ''}`);
    if (forest.prices.length) lines.push('💱 *Preço médio no mercado:* ' + forest.prices.map(price => `${price.item} ${coins(price.price)}${price.change === null ? '' : ` (${price.change >= 0 ? '+' : ''}${price.change}%)`}`).join(' • '));
    sections.push(lines.join('\n'));
  }
  if (data.issued) sections.push(`👑 Emitido pelo dono no período: ${coins(data.issued)} WoK coin`);
  sections.push(data.signals.length ? '🚨 *Pontos de atenção*\n' + data.signals.map(item => '• ' + item).join('\n') : '✅ *Nenhum ponto de atenção* pelos critérios atuais.');
  sections.push(`> 🔒 _Só números do grupo; nenhuma carteira é identificada. Sinais pedem atenção, não ação automática._\n> ${command(p + 'saudewok 30')} para olhar 30 dias.`);
  return frameMenu('🩺 SAÚDE DA ECONOMIA', sections);
}

function createHealthHandler({ api, service, prefix = () => require('../config').get('PREFIX') } = {}) {
  return async function saudewok(sock, ctx) {
    const reply = text => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
    try {
      const arg = String(ctx.args?.[0] || '').trim();
      if ((ctx.args || []).length > 1 || (arg && !/^\d{1,2}$/.test(arg))) throw Object.assign(new Error(`Use ${prefix()}saudewok [dias], de 1 a 30.`), { code: 'HEALTH_USAGE' });
      const days = arg ? Math.min(30, Math.max(1, Number(arg))) : 7;
      const health = service || createEconomyHealth((api || require('../utils/database')).db);
      return reply(renderHealth(health.report(ctx.jid, { days }), prefix()));
    } catch (error) {
      return reply(frameNotice('⚠️ SAÚDE DA ECONOMIA', [error.code === 'HEALTH_USAGE' ? error.message : 'Não consegui montar o painel agora. Nada foi alterado.']));
    }
  };
}

function register(r) {
  r({ name: 'jornada', aliases: ['trilha'], category: 'jogos', description: 'Sua trilha no ecossistema: floresta, cidade RP, oficina, mercado e expedições', usage: '!jornada', cooldown: 3, handler: createJourneyHandler() });
  r({ name: 'saudewok', aliases: ['economiawok'], category: 'dono', minLevel: LEVELS.OWNER, groupOnly: true, description: 'Saúde da economia do grupo: circulação, concentração, fluxos e mercado', usage: '!saudewok [dias]', handler: createHealthHandler() });
}

module.exports = { createJourney, createJourneyHandler, createHealthHandler, renderHealth, nextStep, register };
