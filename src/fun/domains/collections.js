'use strict';

// Cards, albums, trades, medals, titles and the fun profile.
const { RARITIES, ALBUMS, CARDS, rarityIndex } = require('../texts/cards');
const MEDALS = require('../texts/medals');
const proposals = require('../core/proposals');
const { fail } = require('../core/errors');
const { handle } = require('../core/identity');
const { bar, fold, plural } = require('../core/text');
const { MAX_PENDING_PER_TARGET } = require('./interactions');

const TRADE_TTL = 5 * 60_000;
const PAGE = 20;
const rarityOf = id => RARITIES[rarityIndex[id]];
const percent = (have, total) => (total ? Math.round((have / total) * 100) : 0);

function cardBlock(card, extra = '') {
  const rarity = rarityOf(card.rarity);
  return `◈ *${rarity.name}* ${rarity.icon} • ${ALBUMS[card.album].emoji} ${ALBUMS[card.album].name}\n${card.emoji} *${card.name}* \`${card.id}\`${extra}\n_${card.flavor}_`;
}
const tokensLine = (fun, chat, key) => {
  const state = fun.cards.state(chat, key);
  return `🎟️ *Fichas:* ${state.tokens} • 📦 *Pacotes abertos:* ${state.packs}`;
};

// ── drawing ──
function showDraw(fun, sock, ctx, me, results, title, pool) {
  const chat = ctx.jid, sections = [];
  for (const item of results) sections.push(cardBlock(item.card, item.isNew ? '  🆕 *NOVA!*' : `  ×${item.qty}`));
  const touched = [...new Set(results.map(item => item.card.album))];
  const sheet = fun.cards.progress(chat, me.key);
  sections.push(touched.map(id => { const entry = sheet.albums.find(item => item.id === id); return `${entry.album.emoji} ${entry.album.name}: ${entry.have}/${entry.total}${entry.done ? ' ✅' : ''}`; }).join('\n'));
  sections.push(tokensLine(fun, chat, me.key));
  return fun.say(sock, ctx, { title, sections, mentions: [me.jid], pool, tip: `_Fichas vêm de participar, vencer jogos e eventos. ${fun.prefix()}colecao mostra seu progresso._` });
}

async function cartas(fun, sock, ctx, me) {
  const chat = ctx.jid;
  if (fun.cards.dailyReady(chat, me.key)) return showDraw(fun, sock, ctx, me, fun.cards.open(chat, me.key, { mode: 'daily' }), '🎁 PACOTE GRÁTIS DO DIA', ['retrato', 'filhotes']);
  const state = fun.cards.state(chat, me.key);
  if (state.tokens >= fun.cards.PACK_COST) return showDraw(fun, sock, ctx, me, fun.cards.open(chat, me.key, { mode: 'pack' }), `🃏 PACOTE DE CARTAS (−${fun.cards.PACK_COST} fichas)`);
  return fail('FUN_CARDS_TOKENS', `Seu pacote grátis de hoje já foi aberto e você tem ${plural(state.tokens, 'ficha', 'fichas')} (um pacote custa ${fun.cards.PACK_COST}). Participe das brincadeiras, vença jogos e eventos para ganhar fichas; o pacote grátis volta amanhã.`);
}
const themed = (theme, title, pool) => async (fun, sock, ctx, me) => showDraw(fun, sock, ctx, me, fun.cards.open(ctx.jid, me.key, { mode: 'single', theme }), title, pool);

// ── overview ──
async function colecao(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false });
  const chat = ctx.jid, sheet = fun.cards.progress(chat, target.key), inv = fun.cards.inventory(chat, target.key);
  const total = inv.reduce((sum, row) => sum + row.qty, 0);
  const rarities = RARITIES.map(rarity => `${rarity.icon} ${sheet.byRarity[rarity.id].have}/${sheet.byRarity[rarity.id].total}`);
  const albums = sheet.albums.map(item => `${item.album.emoji} ${item.album.name}: ${item.have}/${item.total}${item.done ? ' ✅' : ''}`);
  return fun.say(sock, ctx, {
    title: '🃏 COLEÇÃO', mentions: [target.jid],
    sections: [
      `👤 ${handle(target.jid)}`,
      `📚 *Cartas diferentes:* ${sheet.distinct}/${sheet.total}\n${bar(percent(sheet.distinct, sheet.total))}\n🎴 *Total com repetidas:* ${total}`,
      rarities.slice(0, 5).join(' • ') + '\n' + rarities.slice(5).join(' • '),
      albums.join('\n'),
      `${tokensLine(fun, chat, target.key)}\n🎁 *Pacote grátis:* ${fun.cards.dailyReady(chat, target.key) ? 'disponível agora!' : 'já aberto hoje'}`,
    ],
    tip: `_${fun.prefix()}cartas abre o pacote • ${fun.prefix()}albuns • ${fun.prefix()}raridades • ${fun.prefix()}minhascartas_`,
  });
}

async function minhascartas(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false });
  const words = (ctx.args || []).filter(word => !word.startsWith('@') && !/^\+?\d{8,}$/.test(word));
  const page = Math.max(1, Number(words.find(word => /^\d{1,3}$/.test(word))) || 1);
  const albumWord = words.map(fold).find(word => Object.entries(ALBUMS).some(([id, album]) => id === word || fold(album.name).includes(word)));
  const albumId = albumWord && Object.entries(ALBUMS).find(([id, album]) => id === albumWord || fold(album.name).includes(albumWord))[0];
  const all = fun.cards.inventory(ctx.jid, target.key).filter(row => !albumId || row.card.album === albumId);
  if (!all.length) return fun.say(sock, ctx, { title: '🎴 INVENTÁRIO DE CARTAS', sections: [`${handle(target.jid)} ainda não tem cartas${albumId ? ' neste álbum' : ''}.`, `> 🎁 ${fun.prefix()}cartas abre o pacote grátis do dia.`], mentions: [target.jid] });
  const pages = Math.ceil(all.length / PAGE), shown = all.slice((Math.min(page, pages) - 1) * PAGE, Math.min(page, pages) * PAGE);
  const lines = shown.map(row => `${rarityOf(row.card.rarity).icon} ${row.card.emoji} ${row.card.name} \`${row.card.id}\`${row.qty > 1 ? ` ×${row.qty}` : ''}`);
  return fun.say(sock, ctx, { title: '🎴 INVENTÁRIO DE CARTAS', mentions: [target.jid], sections: [`👤 ${handle(target.jid)} • ${plural(all.length, 'carta diferente', 'cartas diferentes')} • página ${Math.min(page, pages)}/${pages}`, lines.join('\n')], tip: pages > 1 ? `_Próxima página: ${fun.prefix()}minhascartas ${Math.min(page, pages) + 1}_` : undefined });
}

async function albuns(fun, sock, ctx, me) {
  const chat = ctx.jid, sheet = fun.cards.progress(chat, me.key), word = fold((ctx.args || [])[0]);
  if (word) {
    const entry = sheet.albums.find(item => item.id === word || fold(item.album.name).includes(word));
    if (!entry) fail('FUN_ALBUM', `Álbuns: ${Object.keys(ALBUMS).join(', ')}.`);
    const owned = new Set(fun.cards.inventory(chat, me.key).map(row => row.card.id));
    const lines = CARDS.filter(card => card.album === entry.id).map(card => `${owned.has(card.id) ? '✅' : '⬜'} ${rarityOf(card.rarity).icon} ${owned.has(card.id) ? `${card.emoji} ${card.name}` : '???'} \`${card.id}\``);
    return fun.say(sock, ctx, { title: `${entry.album.emoji} ${entry.album.name.toUpperCase()}`, sections: [`_${entry.album.about}_`, `📚 *Progresso:* ${entry.have}/${entry.total}\n${bar(percent(entry.have, entry.total))}`, lines.join('\n'), entry.done ? '🏆 *Álbum completo!* Medalha e título conquistados.' : `> 🎁 Complete o álbum para ganhar medalha, título e fichas.`] });
  }
  return fun.say(sock, ctx, {
    title: '📚 ÁLBUNS',
    sections: [`${sheet.albums.length} álbuns • ${sheet.total} cartas`, sheet.albums.map(item => `${item.album.emoji} *${item.album.name}* — ${item.have}/${item.total}${item.done ? ' ✅' : ''}\n${bar(percent(item.have, item.total))}`).join('\n')],
    tip: `_Veja um álbum: ${fun.prefix()}albuns lobos_`,
  });
}

async function raridades(fun, sock, ctx, me) {
  const sheet = fun.cards.progress(ctx.jid, me.key), total = RARITIES.reduce((sum, rarity) => sum + rarity.weight, 0);
  const lines = RARITIES.map(rarity => `◈ ${rarity.icon} *${rarity.name}* — ${(rarity.weight / total * 100).toFixed(rarity.weight < 100 ? 2 : 1)}% • ${sheet.byRarity[rarity.id].have}/${sheet.byRarity[rarity.id].total} suas`);
  return fun.say(sock, ctx, { title: '💎 RARIDADES', sections: ['_Chance de cada raridade em uma carta sorteada. As cartas são grátis: pacote diário e fichas ganhas jogando._', lines.join('\n'), `> 🛡️ A cada ${fun.cards.PITY_LIMIT} pacotes sem carta Épica ou melhor, a última carta vem garantida.`] });
}

// ── trades ──
function parseTrade(fun, ctx) {
  const tokens = (ctx.args || []).filter(word => !word.startsWith('@') && !/^\+?\d{8,}$/.test(word) && !['por', 'x', '->', '=>'].includes(fold(word)));
  const joined = tokens.join(' ');
  const parts = joined.includes('|') ? joined.split('|').map(part => part.trim()).filter(Boolean) : tokens;
  if (parts.length !== 2) fail('FUN_USAGE', `Use ${fun.prefix()}trocarcartas @pessoa MINHA_CARTA CARTA_DELA (códigos, ex.: lob-01 mat-03) ou separe nomes com | .`);
  const [give, want] = parts.map(part => fun.cards.resolveCard(part));
  for (const item of [give, want]) if (item.error) fail('FUN_USAGE', item.error);
  return { give: give.card, want: want.card };
}

async function trocarcartas(fun, sock, ctx, me) {
  const target = fun.identity.target(sock, ctx, { allowSelf: false, allowRandom: false });
  fun.guard.aim(ctx.jid, target.key);
  const { give, want } = parseTrade(fun, ctx), chat = ctx.jid;
  if (give.id === want.id) fail('FUN_TRADE', 'Escolha duas cartas diferentes para trocar.');
  if (fun.cards.qtyOf(chat, me.key, give.id) < 1) fail('FUN_TRADE_OWN', `Você não tem ${give.name} (\`${give.id}\`).`);
  if (fun.cards.qtyOf(chat, target.key, want.id) < 1) fail('FUN_TRADE_OWN', `${handle(target.jid)} não tem ${want.name} (\`${want.id}\`).`);
  if (fun.store.pendingFor(chat, target.key).length >= MAX_PENDING_PER_TARGET) fail('FUN_PENDING_LIMIT', 'Essa pessoa já tem pedidos demais esperando resposta.');
  const id = fun.store.propose(chat, { kind: 'troca', from: me, to: target, ttl: TRADE_TTL });
  fun.store.setProposalData(id, { give: give.id, want: want.id });
  return fun.say(sock, ctx, {
    title: '🔁 PROPOSTA DE TROCA', mentions: [me.jid, target.jid],
    sections: [`${handle(me.jid)} oferece:\n${rarityOf(give.rarity).icon} ${give.emoji} *${give.name}*\n\n${handle(target.jid)}, em troca de:\n${rarityOf(want.rarity).icon} ${want.emoji} *${want.name}*`, `> ✅ ${fun.prefix()}aceitar • ❌ ${fun.prefix()}recusar _(vale 5 minutos)_`],
  });
}

proposals.register('troca', {
  async accept(fun, sock, ctx, me, proposal) {
    const chat = ctx.jid, data = fun.store.proposalData(proposal.id), from = { key: proposal.fromKey, jid: proposal.fromJid };
    if (!data) { fun.store.answer(chat, proposal.id, 'expirado'); fail('FUN_TRADE', 'Esta troca não está mais disponível.'); }
    try { fun.cards.trade(chat, from, me, data.give, data.want); } catch (error) { fun.store.answer(chat, proposal.id, 'expirado'); throw error; }
    fun.store.answer(chat, proposal.id, 'aceito');
    fun.store.bump(chat, from.key, 'trocas'); fun.store.bump(chat, me.key, 'trocas');
    const [give, want] = [CARDS.find(card => card.id === data.give), CARDS.find(card => card.id === data.want)];
    return fun.say(sock, ctx, { title: '🔁 TROCA FEITA', mentions: [from.jid, me.jid], sections: [`${handle(from.jid)} recebeu ${want.emoji} *${want.name}*`, `${handle(me.jid)} recebeu ${give.emoji} *${give.name}*`, '_Duas matilhas mais felizes!_ 🐺'] });
  },
  async decline(fun, sock, ctx, me, proposal) {
    fun.store.answer(ctx.jid, proposal.id, 'recusado');
    return fun.say(sock, ctx, { title: '🔁 TROCA RECUSADA', mentions: [proposal.fromJid, me.jid], sections: [`${handle(me.jid)} preferiu ficar com as cartas. Sem problemas!`] });
  },
});

// ── medals, trophies and titles ──
const listMedals = (items, empty) => (items.length ? items.map(item => `${item.emoji} *${item.name}* — _${item.about}_`).join('\n') : empty);

async function medalhas(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false });
  const have = fun.cards.medalsOf(ctx.jid, target.key, 'medalha'), ids = new Set(have.map(item => item.id));
  const missing = MEDALS.MEDALS.filter(item => !ids.has(item.id)).slice(0, 8);
  return fun.say(sock, ctx, {
    title: '🏅 MEDALHAS', mentions: [target.jid],
    sections: [`👤 ${handle(target.jid)} • ${have.length}/${MEDALS.MEDALS.length}`, listMedals(have, '_Nenhuma ainda — use os comandos de brincadeira para conquistar._'), ...(missing.length ? [`🔒 *Próximas:*\n${missing.map(item => `▫️ ${item.name} — _${item.about}_`).join('\n')}`] : [])],
    tip: `_Medalhas dão fichas e títulos: ${fun.prefix()}exibirtitulo_`,
  });
}
async function trofeus(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false });
  const have = fun.cards.medalsOf(ctx.jid, target.key, 'trofeu');
  return fun.say(sock, ctx, { title: '🏆 TROFÉUS', mentions: [target.jid], sections: [`👤 ${handle(target.jid)} • ${have.length}/${MEDALS.TROPHIES.length}`, listMedals(have, '_Nenhum troféu ainda. Eles vêm de eventos, campeonatos e da temporada._'), `> 🗓️ ${fun.prefix()}calendarioeventos mostra o que vem por aí.`] });
}
async function conquistasDiversao(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false });
  const all = fun.cards.medalsOf(ctx.jid, target.key);
  return fun.say(sock, ctx, { title: '🏆 CONQUISTAS DA DIVERSÃO', mentions: [target.jid], sections: [`👤 ${handle(target.jid)} • ${plural(all.length, 'conquista', 'conquistas')}`, listMedals(all, '_Nada ainda — comece com !cartas e !permitirinteracoes._')] });
}

async function exibirtitulo(fun, sock, ctx, me) {
  const chat = ctx.jid, titles = fun.cards.titlesOf(chat, me.key), word = fold((ctx.args || [])[0]);
  if (['limpar', 'nenhum', 'remover'].includes(word)) { fun.cards.setTitle(chat, me.key, null); return fun.say(sock, ctx, { title: '🎖️ TÍTULO', sections: ['Você não exibe nenhum título agora.'] }); }
  if (/^\d+$/.test(word)) {
    const chosen = titles[Number(word) - 1];
    if (!chosen) fail('FUN_TITLE', `Escolha um número de 1 a ${titles.length}.`);
    fun.cards.setTitle(chat, me.key, chosen.id);
    return fun.say(sock, ctx, { title: '🎖️ TÍTULO ATUALIZADO', mentions: [me.jid], sections: [`${handle(me.jid)} agora exibe: ${chosen.emoji} *${chosen.title}*`] });
  }
  const shown = fun.cards.shownTitle(chat, me.key);
  return fun.say(sock, ctx, {
    title: '🎖️ TÍTULOS', mentions: [me.jid],
    sections: [`Exibindo: ${shown ? '*' + shown + '*' : '_nenhum_'}`, titles.length ? titles.map((item, index) => `${index + 1}. ${item.emoji} ${item.title}`).join('\n') : '_Você ainda não tem títulos. Conquiste medalhas e troféus!_'],
    tip: titles.length ? `_Use ${fun.prefix()}exibirtitulo NÚMERO (ou "limpar")_` : undefined,
  });
}

// ── profile and game statistics ──
const arcadeOf = (fun, chat, target) => fun.raw.prepare('SELECT COALESCE(SUM(points),0) AS points,COALESCE(SUM(wins),0) AS wins,COALESCE(SUM(played),0) AS played FROM arcade_scores WHERE chat_jid=? AND user_jid IN (?,?)').get(chat, target.key, target.jid);

async function perfildiversao(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false }), chat = ctx.jid, stat = metric => fun.store.stat(chat, target.key, metric);
  const sheet = fun.cards.progress(chat, target.key), medals = fun.cards.medalsOf(ctx.jid, target.key), relations = fun.store.relationsOf(chat, target.key);
  const romance = relations.find(item => item.kind === 'casamento') || relations.find(item => item.kind === 'namoro');
  const friends = relations.filter(item => item.kind === 'amizade' || item.kind === 'amizade_eterna').length;
  const title = fun.cards.shownTitle(chat, target.key), arcade = arcadeOf(fun, chat, target);
  return fun.say(sock, ctx, {
    title: '🎭 PERFIL DA DIVERSÃO', mentions: [target.jid, ...(romance ? [romance.jid] : [])],
    sections: [
      `👤 ${handle(target.jid)}${title ? `\n🎖️ *${title}*` : ''}`,
      `💞 *Vínculos:* ${romance ? `${romance.kind === 'casamento' ? '💍' : '💘'} ${handle(romance.jid)} • ` : ''}${plural(friends, 'amizade', 'amizades')}\n💌 *Interações:* ${stat('interacoes_enviadas')} enviadas • ${stat('interacoes_recebidas')} recebidas`,
      `🃏 *Cartas:* ${sheet.distinct}/${sheet.total} • 🏅 *Medalhas:* ${medals.length}\n🎮 *Jogos:* ${stat('arena_vitorias') + stat('minijogos_vitorias') + stat('coletivas_vitorias') + arcade.wins} vitórias • ⚔️ *Duelos:* ${stat('duelos_vitorias')}/${stat('duelos')}`,
      `📊 *Medidores usados:* ${stat('medidores_usados')} • 🎯 *Participações:* ${stat('participacao')}`,
    ],
    tip: `_${fun.prefix()}colecao • ${fun.prefix()}medalhas • ${fun.prefix()}estatisticasjogos_`,
  });
}

async function estatisticasjogos(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false }), chat = ctx.jid, stat = metric => fun.store.stat(chat, target.key, metric);
  const arcade = arcadeOf(fun, chat, target);
  const arenaLosses = stat('arena_derrotas'), arenaDraws = stat('arena_empates');
  return fun.say(sock, ctx, {
    title: '📈 ESTATÍSTICAS DE JOGOS', mentions: [target.jid],
    sections: [
      `👤 ${handle(target.jid)}`,
      `🎮 *Placar geral de minijogos:* ${arcade.played} partidas • ${arcade.wins} vitórias • ${arcade.points} pontos`,
      `🧩 *Menu de minijogos (termo, sudoku, labirinto...):* ${stat('minijogos_partidas')} partidas • ${stat('minijogos_vitorias')} vitórias`,
      `⚔️ *Arena:* ${stat('arena_partidas')} partidas • ${stat('arena_vitorias')} vitórias • ${arenaLosses} derrotas • ${arenaDraws} empates`,
      `🎉 *Coletivas:* ${stat('coletivas_jogadas')} jogadas • ${stat('coletivas_vitorias')} vitórias`,
      `🏟️ *Eventos:* ${stat('eventos_participados')} participações • ${stat('eventos_vitorias')} vitórias`,
      `🗡️ *Duelos:* ${stat('duelos_vitorias')} vitórias em ${stat('duelos')}`,
    ],
    tip: `_Rankings reais: ${fun.prefix()}rankvitorias • ${fun.prefix()}rankparticipacao_`,
  });
}

function definitions() {
  const base = { group: 'colecoes', feature: 'colecoes', groupOnly: true };
  const talk = ctx => ['diversao', 'fun', 'brincadeiras', 'social', 'cartas', 'eventos'].includes(fold((ctx.args || [])[0]));
  return [
    { ...base, name: 'colecao', aliases: ['minhacolecao', 'collection'], emoji: '🃏', description: 'Seu progresso de cartas, álbuns e fichas', usage: '!colecao [@usuário]', run: colecao },
    { ...base, name: 'cartas', aliases: ['abrircartas', 'pacote'], emoji: '🎁', description: 'Abrir o pacote grátis do dia (ou com fichas)', usage: '!cartas', run: cartas },
    { ...base, name: 'cartalobo', aliases: ['cartadelobo'], emoji: '🐺', description: 'Sortear 1 carta de lobo, floresta, céu ou lenda (1 ficha)', usage: '!cartalobo', run: themed('lobo', '🐺 CARTA DE LOBO (−1 ficha)', ['uivo', 'retrato']) },
    { ...base, name: 'cartaanime', aliases: ['cartadeanime'], emoji: '🍙', description: 'Sortear 1 carta de guerreiro de anime (1 ficha)', usage: '!cartaanime', run: themed('anime', '🍙 CARTA DE ANIME (−1 ficha)') },
    { ...base, name: 'minhascartas', aliases: ['inventariocartas', 'cartasinventario'], emoji: '🎴', description: 'Listar as cartas que você tem', usage: '!minhascartas [álbum] [página]', run: minhascartas },
    { ...base, name: 'trocarcartas', aliases: ['trocarcarta'], emoji: '🔁', description: 'Propor uma troca de cartas (a pessoa aceita)', usage: '!trocarcartas @pessoa MINHA_CARTA CARTA_DELA', run: trocarcartas },
    { ...base, name: 'albuns', aliases: [], emoji: '📚', description: 'Progresso dos álbuns e lista de cada álbum', usage: '!albuns [álbum]', run: albuns },
    { ...base, name: 'raridades', aliases: ['raridade'], emoji: '💎', description: 'As 10 raridades, suas chances e seu progresso', usage: '!raridades', run: raridades },
    { ...base, name: 'medalhas', aliases: ['medalha'], emoji: '🏅', description: 'Medalhas conquistadas jogando e participando', usage: '!medalhas [@usuário]', run: medalhas },
    // "trofeus" and "conquistas" already exist (RPG): the old command keeps answering unless "diversao" is asked.
    { ...base, name: 'trofeus', aliases: [], emoji: '🏆', description: 'Troféus de eventos e campeonatos (!trofeus diversao)', usage: '!trofeus diversao [@usuário]', extend: talk, run: async (fun, sock, ctx, me) => { ctx.args = (ctx.args || []).slice(1); return trofeus(fun, sock, ctx, me); } },
    { ...base, name: 'conquistas', aliases: [], emoji: '🌟', description: 'Medalhas e troféus da diversão (!conquistas diversao)', usage: '!conquistas diversao [@usuário]', extend: talk, run: async (fun, sock, ctx, me) => { ctx.args = (ctx.args || []).slice(1); return conquistasDiversao(fun, sock, ctx, me); } },
    { ...base, name: 'exibirtitulo', aliases: ['titulosdiversao', 'meustitulos'], emoji: '🎖️', description: 'Escolher o título que aparece no seu perfil', usage: '!exibirtitulo [número|limpar]', run: exibirtitulo },
    { ...base, name: 'perfildiversao', aliases: ['perfilfun', 'perfilsocial'], emoji: '🎭', description: 'Seu perfil de diversão: vínculos, cartas, medalhas e jogos', usage: '!perfildiversao [@usuário]', run: perfildiversao },
    { ...base, name: 'estatisticasjogos', aliases: ['statsjogos', 'estatisticasfun'], emoji: '📈', description: 'Estatísticas dos seus jogos e eventos', usage: '!estatisticasjogos [@usuário]', run: estatisticasjogos },
  ];
}

module.exports = { definitions, cardBlock, TRADE_TTL };
