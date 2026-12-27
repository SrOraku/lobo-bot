'use strict';

// Arena multiplayer: convite → !aceitar → partida salva no banco → jogadas por comando.
// Os motores dos 16 jogos ficam em ../arena/engines; aqui só há conversa, regras de convivência e placar.
const { ENGINES, BY_ID } = require('../arena/engines');
const { createArena } = require('../arena/service');
const proposals = require('../core/proposals');
const { fail } = require('../core/errors');
const { handle } = require('../core/identity');
const { fold, formatDay, dayOf } = require('../core/text');

const INVITE_TTL = 5 * 60_000, INVITES_PER_WINDOW = 6, INVITE_WINDOW = 10 * 60_000, SWEEP_EVERY = 60_000;
// 'jokenpo' já é alias do minijogo solo !ppt (contra o bot): a arena não toma esse nome.
const ALIASES = Object.freeze({ conecte4: ['connect4', 'ligue4', 'conectequatro'], corridalobos: ['corridadelobos'], corridacarros: ['corridadecarros'] });
const USAGE_HELP = 'Marque alguém para convidar, por exemplo';

const serviceOf = fun => (fun.services.arena ||= createArena({ raw: fun.raw, store: fun.store, now: fun.now, random: fun.random }));
const seatsText = (match, text) => String(text).replace(/\{p([01])\}/g, (_, seat) => handle(match.seats[Number(seat)].jid));
const mentionsOf = match => match.seats.map(seat => seat.jid);
const titleOf = (engine, match) => `${engine.emoji} ${engine.title}${match ? ` #${match.id}` : ''}`;
const minutes = ms => `${Math.round(ms / 60_000)} min`;

function nextLine(engine, match) {
  const turn = engine.turn(match.state);
  if (turn === -1) return engine.secret ? '🤫 Escolhas secretas: respondam no *privado* do bot.' : '⚡ Valendo para os dois ao mesmo tempo!';
  return `👉 Vez de ${handle(match.seats[turn].jid)}`;
}
function endingLines(fun, match, over) {
  const arena = serviceOf(fun), [a, b] = match.seats;
  const lines = [over.winner === null ? `🤝 *Empate!* _${over.reason || 'sem vencedor'}_` : `🏆 *Vitória de ${handle(match.seats[over.winner].jid)}!* _${over.reason || ''}_`];
  const duel = arena.headToHead(match.chat, a.key, b.key), total = duel.a + duel.b + duel.draws;
  if (total > 1) lines.push(`📊 Confronto direto: ${handle(a.jid)} ${duel.a} × ${duel.b} ${handle(b.jid)}${duel.draws ? ` (${duel.draws} empate${duel.draws > 1 ? 's' : ''})` : ''}`);
  return lines;
}

async function dm(fun, sock, jid, text) {
  try { await sock.sendMessage(jid, { text }); return true; } catch { return false; }
}
// Mão ou escolha secreta: vai para o privado de quem joga.
async function sendHand(fun, sock, match, seat) {
  const engine = BY_ID[match.game];
  if (!engine.hand) return false;
  return dm(fun, sock, match.seats[seat].jid, `${titleOf(engine, match)}\n${seatsText(match, engine.hand(match.state, seat))}`);
}

async function announce(fun, sock, ctx, match, { moveText, over, header } = {}) {
  const engine = BY_ID[match.game];
  const sections = [];
  if (header) sections.push(header);
  if (moveText) sections.push(seatsText(match, moveText));
  sections.push(seatsText(match, engine.view(match.state)));
  sections.push(over ? endingLines(fun, match, over).join('\n') : nextLine(engine, match));
  return fun.say(sock, ctx, { title: titleOf(engine, match), sections, mentions: mentionsOf(match), tip: over ? undefined : `_⏱️ ${minutes(serviceOf(fun).limitOf(engine, match.state))} por jogada • !desistir sai da partida_`, quote: false });
}

// Anuncia as partidas cujo tempo acabou (de um grupo ou, no varredor, de todos).
async function announceDue(fun, sock, chat, due) {
  for (const item of due) {
    const engine = BY_ID[item.match.game];
    await fun.say(sock, { jid: item.match.chat }, {
      title: `⏰ TEMPO ESGOTADO — ${titleOf(engine, item.match)}`, mentions: mentionsOf(item.match), quote: false,
      sections: [seatsText(item.match, engine.view(item.match.state)), endingLines(fun, item.match, item.over).join('\n')],
    }).catch(() => {});
  }
  return chat;
}
async function sweep(fun, sock, chat) {
  const due = serviceOf(fun).expireDue(chat);
  if (due.length) await announceDue(fun, sock, chat, due);
}
let timer = null;
// Uma volta do varredor. Sem licença ativa nada vence nem é anunciado: os desafios esperam o bot voltar.
function sweepAll(fun, licensed = () => require('../../licensing/paid-access').liberado()) {
  const live = fun.services.lastSock;
  if (!live || !licensed()) return 0;
  try { const due = serviceOf(fun).expireDue(); if (due.length) announceDue(fun, live, null, due).catch(() => {}); return due.length; } catch { return 0; /* o varredor nunca derruba o bot */ }
}
function keepSweeping(fun, sock) {
  fun.services.lastSock = sock;
  if (timer || process.env.LOBO_NO_ARENA_SWEEPER) return;
  timer = setInterval(() => sweepAll(fun), SWEEP_EVERY);
  timer.unref?.();
}

// ── convites ──
async function invite(fun, sock, ctx, me, engine) {
  const arena = serviceOf(fun), chat = ctx.jid;
  let target;
  try { target = fun.identity.target(sock, ctx, { allowSelf: false, allowRandom: false }); } catch (error) {
    // Quem digita uma jogada sem estar em partida não deve ouvir "marque alguém" sem contexto.
    if (error?.code === 'FUN_TARGET_MISSING') fail('FUN_ARENA', `Você não está em nenhuma partida de ${engine.title.toLowerCase()}. Para convidar: ${fun.prefix()}${engine.id} @pessoa\n${engine.about}.`);
    throw error;
  }
  fun.guard.aim(chat, target.key);
  if (arena.activeFor(chat, me.key)) fail('FUN_ARENA_BUSY', 'Você já está em uma partida. Termine ou use !desistir antes de convidar.');
  if (arena.activeFor(chat, target.key)) fail('FUN_ARENA_BUSY', `${handle(target.jid)} já está em uma partida. Convide depois!`);
  if (fun.store.proposalsSince(chat, me.key, fun.now() - INVITE_WINDOW) >= INVITES_PER_WINDOW) fail('FUN_ARENA_SPAM', 'Muitos convites seguidos. Respire e tente de novo em alguns minutos.');
  if (fun.store.pendingFor(chat, target.key).length >= 3) fail('FUN_PENDING_LIMIT', 'Essa pessoa já tem pedidos demais esperando resposta.');
  fun.store.propose(chat, { kind: `arena:${engine.id}`, from: me, to: target, ttl: INVITE_TTL });
  const prefix = fun.prefix();
  return fun.say(sock, ctx, {
    title: `${engine.emoji} DESAFIO: ${engine.title}`, mentions: [me.jid, target.jid],
    sections: [`${handle(me.jid)} desafiou ${handle(target.jid)}!\n_${engine.about}._`, `> 💌 ${handle(target.jid)}, responda com *${prefix}aceitar* ou *${prefix}recusar* — vale 5 minutos.`],
  });
}

proposals.register('arena', {
  async accept(fun, sock, ctx, me, proposal) {
    const arena = serviceOf(fun), chat = ctx.jid, game = proposal.kind.split(':')[1];
    if (!BY_ID[game]) { fun.store.answer(chat, proposal.id, 'expirado'); fail('FUN_ARENA', 'Esse jogo não está mais disponível.'); }
    await sweep(fun, sock, chat);
    let match;
    try { match = arena.create(chat, game, { key: proposal.fromKey, jid: proposal.fromJid }, { key: me.key, jid: me.jid }); }
    catch (error) { fun.store.answer(chat, proposal.id, 'expirado'); throw error; }
    fun.store.answer(chat, proposal.id, 'aceito');
    const engine = BY_ID[game], prefix = fun.prefix();
    const header = `${handle(match.seats[0].jid)} ${engine.emoji} × ${engine.emoji} ${handle(match.seats[1].jid)}\n📖 *Como jogar:* ${engine.usage.replace(/^!/, prefix)}${engine.secret ? `\n🔒 Mão/escolhas secretas: veja com *${prefix}mao* (chega no privado).` : ''}`;
    const sent = await Promise.all(engine.hand ? [0, 1].map(seat => sendHand(fun, sock, match, seat)) : []);
    keepSweeping(fun, sock);
    await announce(fun, sock, ctx, match, { header });
    if (sent.some(ok => !ok)) await fun.notice(sock, ctx, '📩 PRIVADO', ['Não consegui falar com alguém no privado. Mandem uma mensagem para o bot e usem !mao.']).catch(() => {});
    return undefined;
  },
  async decline(fun, sock, ctx, me, proposal) {
    fun.store.answer(ctx.jid, proposal.id, 'recusado');
    const engine = BY_ID[proposal.kind.split(':')[1]];
    return fun.say(sock, ctx, { title: `${engine?.emoji || '🎮'} DESAFIO RECUSADO`, mentions: [proposal.fromJid, me.jid], sections: [`${handle(me.jid)} não vai jogar agora. Fica para a próxima!`] });
  },
});

// ── um comando por jogo: convida, joga e mostra a mesa ──
function gameCommand(engine) {
  return async (fun, sock, ctx, me) => {
    const arena = serviceOf(fun), chat = ctx.jid, prefix = fun.prefix();
    keepSweeping(fun, sock);
    if (!ctx.isGroup) return privateChoice(fun, sock, ctx, engine);
    await sweep(fun, sock, chat);
    const own = arena.activeFor(chat, me.key), words = (ctx.args || []);
    // Quem assiste a uma batalha de memes vota; quem joga escreve a legenda.
    if (engine.vote && fold(words[0]) === 'votar' && (!own || own.game !== engine.id)) {
      const voted = arena.vote(chat, me.key, words[1] || '');
      if (voted.over) return announce(fun, sock, ctx, voted.match, { moveText: voted.text, over: voted.over });
      return fun.notice(sock, ctx, '🗳️ VOTO', [voted.text]);
    }
    if (own && own.game === engine.id) {
      if (!words.length) return announce(fun, sock, ctx, own);
      if (engine.secret && engine.id === 'pedrapapeltesoura') fail('FUN_ARENA_SECRET', `Escolhas são secretas! Mande no *privado* do bot: ${prefix}pedrapapeltesoura pedra|papel|tesoura`);
      const played = arena.play(chat, me.key, words.join(' '), engine.id);
      if (played.quiet) return fun.notice(sock, ctx, `${engine.emoji} ${engine.title.toUpperCase()}`, [seatsText(played.match, played.text)]);
      if (played.drew) await sendHand(fun, sock, played.match, played.seat);
      return announce(fun, sock, ctx, played.match, { moveText: played.text, over: played.over });
    }
    if (own) fail('FUN_ARENA_OTHER', `Você está em uma partida de ${BY_ID[own.game].title.toLowerCase()} (use ${prefix}${own.game}). Para sair, ${prefix}desistir.`);
    if (!words.length) fail('FUN_USAGE', `${USAGE_HELP}: ${prefix}${engine.id} @pessoa\n${engine.about}.\nJogada: ${engine.usage.replace(/^!/, prefix)}`);
    return invite(fun, sock, ctx, me, engine);
  };
}

// Pedra, papel e tesoura: a escolha chega no privado, a rodada é anunciada no grupo.
async function privateChoice(fun, sock, ctx, engine) {
  if (engine.id !== 'pedrapapeltesoura') fail('FUN_GROUP_ONLY', 'Este jogo funciona no grupo. Use o comando lá.');
  const arena = serviceOf(fun), found = fun.raw.prepare("SELECT * FROM fun_matches WHERE status='ativa' AND game=? ORDER BY id DESC").all(engine.id).map(row => arena.get(row.chat_jid, row.id))
    .filter(match => match.seats.some(seat => seat.key === fun.identity.keyOf(match.chat, ctx.sender)));
  if (!found.length) fail('FUN_ARENA', 'Não encontrei uma partida de pedra, papel e tesoura sua. Convide alguém no grupo primeiro.');
  const match = found[0];
  fun.guard.features({ jid: match.chat, isGroup: true }, { feature: 'multiplayer' });
  const input = (ctx.args || []).join(' ');
  if (!input) return sock.sendMessage(ctx.jid, { text: `${titleOf(engine, match)}\n${seatsText(match, engine.hand(match.state, arena.seatOf(match, fun.identity.keyOf(match.chat, ctx.sender))))}` }, { quoted: ctx.msg });
  await sweep(fun, sock, match.chat);
  const played = arena.play(match.chat, fun.identity.keyOf(match.chat, ctx.sender), input, engine.id);
  await sock.sendMessage(ctx.jid, { text: played.quiet ? '🤫 Escolha guardada em segredo. Aguarde o resultado no grupo.' : '🎬 Escolha enviada! O resultado saiu no grupo.' }, { quoted: ctx.msg });
  const groupCtx = { jid: match.chat };
  if (played.quiet) return fun.say(sock, groupCtx, { title: titleOf(engine, played.match), mentions: mentionsOf(played.match), quote: false, sections: [seatsText(played.match, engine.view(played.match.state))] });
  return announce(fun, sock, groupCtx, played.match, { moveText: played.text, over: played.over });
}

// ── comandos gerais da arena ──
async function desistir(fun, sock, ctx, me) {
  const arena = serviceOf(fun);
  await sweep(fun, sock, ctx.jid);
  const match = arena.resign(ctx.jid, me.key), engine = BY_ID[match.game];
  return fun.say(sock, ctx, {
    title: titleOf(engine, match), mentions: mentionsOf(match), quote: false,
    sections: [`🏳️ ${handle(me.jid)} desistiu.`, endingLines(fun, match, { winner: match.winner, reason: 'desistência' }).join('\n')],
  });
}
async function mao(fun, sock, ctx, me) {
  const arena = serviceOf(fun);
  let match = null, key = me.key;
  if (ctx.isGroup) { await sweep(fun, sock, ctx.jid); match = arena.activeFor(ctx.jid, me.key); }
  else {
    const rows = fun.raw.prepare("SELECT * FROM fun_matches WHERE status='ativa' ORDER BY id DESC").all().map(row => arena.get(row.chat_jid, row.id));
    match = rows.find(item => BY_ID[item.game].hand && item.seats.some(seat => seat.key === fun.identity.keyOf(item.chat, ctx.sender))) || null;
    if (match) key = fun.identity.keyOf(match.chat, ctx.sender);
  }
  if (!match) fail('FUN_ARENA', 'Você não está em uma partida com mão secreta agora.');
  const engine = BY_ID[match.game];
  if (!engine.hand) fail('FUN_ARENA', `${engine.title} não tem mão secreta: o tabuleiro está à vista de todos (use ${fun.prefix()}partida).`);
  const ok = await sendHand(fun, sock, match, arena.seatOf(match, key));
  if (!ctx.isGroup) return undefined;
  return fun.notice(sock, ctx, '📩 MÃO SECRETA', [ok ? 'Enviei no seu privado. Só você vê!' : 'Não consegui falar com você no privado. Mande uma mensagem para o bot e tente de novo.']);
}
async function partida(fun, sock, ctx, me) {
  const arena = serviceOf(fun), chat = ctx.jid;
  await sweep(fun, sock, chat);
  const id = Number((ctx.args || []).find(word => /^#?\d{1,9}$/.test(word))?.replace('#', ''));
  const active = arena.activeIn(chat);
  const match = id ? active.find(item => item.id === id) : arena.activeFor(chat, me.key);
  if (id && !match) fail('FUN_ARENA', `Não há partida ativa #${id} neste grupo.`);
  if (match) return announce(fun, sock, ctx, match);
  if (!active.length) return fun.say(sock, ctx, { title: '🏟️ ARENA', sections: ['_Nenhuma partida em andamento. Desafie alguém: !jogodavelha @pessoa_'] });
  return fun.say(sock, ctx, {
    title: '🏟️ PARTIDAS EM ANDAMENTO', mentions: active.flatMap(mentionsOf),
    sections: [active.map(item => `*#${item.id}* ${BY_ID[item.game].emoji} ${BY_ID[item.game].title} — ${handle(item.seats[0].jid)} × ${handle(item.seats[1].jid)}`).join('\n')],
    tip: `_${fun.prefix()}partida NÚMERO mostra a mesa._`,
  });
}
async function partidas(fun, sock, ctx) {
  const arena = serviceOf(fun), target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false });
  const page = Math.max(1, Number((ctx.args || []).find(word => /^\d{1,3}$/.test(word)) || 1));
  const list = arena.history(ctx.jid, target.key, page);
  if (!list.total) return fun.say(sock, ctx, { title: '📜 HISTÓRICO DE PARTIDAS', mentions: [target.jid], sections: [`${handle(target.jid)} ainda não terminou nenhuma partida da arena.`] });
  const lines = list.rows.map(match => {
    const seat = arena.seatOf(match, target.key), foe = match.seats[1 - seat], engine = BY_ID[match.game];
    const outcome = match.winner === null ? '🤝 empate' : match.winner === seat ? '🏆 vitória' : '❌ derrota';
    const how = match.result === 'desistencia' ? ' (desistência)' : match.result === 'tempo' ? ' (tempo)' : '';
    return `*#${match.id}* ${engine.emoji} ${engine.title} × ${handle(foe.jid)} — ${outcome}${how} • ${formatDay(dayOf(match.finishedAt))}`;
  });
  return fun.say(sock, ctx, { title: '📜 HISTÓRICO DE PARTIDAS', mentions: [target.jid, ...list.rows.map(match => match.seats[1 - arena.seatOf(match, target.key)].jid)], sections: [`👤 ${handle(target.jid)} • ${list.total} partida${list.total > 1 ? 's' : ''}`, lines.join('\n')], tip: list.pages > 1 ? `_Página ${list.page}/${list.pages}. ${fun.prefix()}partidas @pessoa ${Math.min(list.pages, list.page + 1)}_` : undefined });
}
async function placararena(fun, sock, ctx) {
  const arena = serviceOf(fun), wanted = fold((ctx.args || [])[0]);
  const game = wanted ? ENGINES.find(engine => engine.id === wanted || (ALIASES[engine.id] || []).includes(wanted))?.id : null;
  if (wanted && !game) fail('FUN_USAGE', `Jogo desconhecido. Use um destes: ${ENGINES.map(engine => engine.id).join(', ')}.`);
  const rows = arena.scoreboard(ctx.jid, game);
  const medal = ['🥇', '🥈', '🥉'];
  return fun.say(sock, ctx, {
    title: `🏟️ PLACAR DA ARENA${game ? ` — ${BY_ID[game].title}` : ''}`, mentions: rows.map(row => row.jid),
    sections: [rows.length ? rows.map((row, index) => `${medal[index] || `*${index + 1}.*`} ${handle(row.jid)} — ${row.wins}V ${row.draws}E ${row.losses}D (${row.played} partidas)`).join('\n') : '_Ainda não há partidas terminadas neste grupo._'],
    tip: `_V vitórias • E empates • D derrotas. ${fun.prefix()}placararena JOGO filtra por jogo._`,
  });
}

function definitions() {
  const base = { group: 'arena', feature: 'multiplayer', cooldown: 0 };
  const games = ENGINES.map(engine => ({ ...base, name: engine.id, aliases: ALIASES[engine.id] || [], emoji: engine.emoji, description: engine.about, usage: engine.id === 'pedrapapeltesoura' ? '!pedrapapeltesoura @pessoa' : `!${engine.id} @pessoa`, groupOnly: engine.id !== 'pedrapapeltesoura', run: gameCommand(engine) }));
  return [
    ...games,
    { ...base, name: 'desistir', aliases: ['abandonarpartida'], emoji: '🏳️', description: 'Desistir da sua partida atual', usage: '!desistir', groupOnly: true, run: desistir },
    { ...base, name: 'mao', aliases: ['minhamao', 'maosecreta'], emoji: '🎴', description: 'Receber no privado sua mão ou frota secreta', usage: '!mao', groupOnly: false, run: mao },
    { ...base, name: 'partida', aliases: ['mesa', 'partidaatual'], emoji: '🗺️', description: 'Ver a mesa da sua partida ou as partidas do grupo', usage: '!partida [número]', groupOnly: true, run: partida },
    { ...base, name: 'partidas', aliases: ['historicopartidas', 'minhaspartidas'], emoji: '📜', description: 'Histórico das partidas da arena', usage: '!partidas [@usuário] [página]', groupOnly: true, run: partidas },
    { ...base, name: 'placararena', aliases: ['rankarena', 'placarpartidas'], emoji: '🏟️', description: 'Placar da arena (vitórias, empates e derrotas)', usage: '!placararena [jogo]', groupOnly: true, run: placararena },
  ];
}

module.exports = { definitions, serviceOf, sweep, sweepAll, ALIASES, INVITE_TTL };
