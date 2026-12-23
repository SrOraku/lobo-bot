'use strict';

// Brincadeiras coletivas: um comando por jogo (abre, entra, joga, fecha) mais o painel !sessao.
// Os motores ficam em ../collective/games; aqui há só conversa, regras de convivência e entrega por DM.
const { ENGINES, BY_ID } = require('../collective/games');
const { createCollective } = require('../collective/service');
const { fail } = require('../core/errors');
const { handle } = require('../core/identity');
const { fold, formatDay, dayOf, duration } = require('../core/text');
const { LEVELS } = require('../../middlewares/permissions');
const { fill } = require('../collective/common');

const SWEEP_EVERY = 10_000;
const OPEN_VERBS = new Set(['abrir', 'novo', 'nova', 'criar', 'sortear']);
const ALIASES = Object.freeze({ quemmais: ['quemehmais', 'maisprovavel'], eununca: ['eununcafiz'], batataquente: ['batata'], telefone: ['telefonesemfio'], cacatesouro: ['tesouro'], quizgrupo: ['quizdogrupo'], olimpiadas: ['olimpiada'], stop: ['adedonha'], torneiolendario: ['torneiodalenda'] });

const serviceOf = fun => (fun.services.collective ||= createCollective({ raw: fun.raw, store: fun.store, cards: fun.cards, events: fun.events, now: fun.now, random: fun.random }));
const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
const titleOf = (engine, session) => `${engine.emoji} ${engine.title}${session ? ` #${session.id}` : ''}`;
const rosterOf = session => (session.state?.people?.length ? session.state.people : session.players);

// {p3} vira @número da pessoa 3 do estado; devolve também as menções reais.
function render(session, text) {
  const mentions = new Set(), out = fill(rosterOf(session), text, mentions);
  return { text: out, mentions: [...mentions] };
}
const keyJid = (session, key) => [...rosterOf(session), ...session.players].find(person => person.key === key)?.jid;

async function direct(sock, jid, text) { try { await sock.sendMessage(jid, { text }); return true; } catch { return false; } }
// Papéis e pistas secretas: cada um recebe no próprio privado.
async function deliver(fun, sock, ctx, session, hands = []) {
  const failed = [];
  for (const hand of hands) {
    const jid = keyJid(session, hand.key);
    const ok = jid ? await direct(sock, jid, `${titleOf(BY_ID[session.game], session)}\n${render(session, hand.text).text}`) : false;
    if (!ok && jid) failed.push(jid);
  }
  if (failed.length) await fun.notice(sock, { jid: session.chat, msg: ctx?.msg }, '📩 PRIVADO', [`Não consegui falar no privado com ${failed.map(handle).join(', ')}. Mandem uma mensagem para o bot e peçam o papel de novo.`]).catch(() => {});
  return failed.length === 0;
}

async function say(fun, sock, ctx, session, sections, { tip, quote = false, extra = [] } = {}) {
  const engine = BY_ID[session.game], rendered = sections.filter(Boolean).map(section => render(session, section));
  return fun.say(sock, ctx, { title: titleOf(engine, session), sections: rendered.map(item => item.text), mentions: [...extra, ...rendered.flatMap(item => item.mentions)], tip, quote });
}

const lobbyText = (engine, session, prefix) => `👥 *Sala aberta* (${session.players.length}/${engine.lobby.max}) — mínimo ${engine.lobby.min}\n${session.players.map(player => handle(player.jid)).join(' ')}\n_Entre com ${prefix}${engine.id} entrar • ${handle(session.host.jid)} inicia com ${prefix}${engine.id} iniciar • fecha sozinha em ${duration(Math.max(0, session.deadlineAt - Date.now()))}._`;

function winnersLine(session, over) {
  if (!over.winners?.length) return `🏁 *Fim de jogo!* _${over.reason || ''}_`;
  const names = over.winners.map(key => keyJid(session, key)).filter(Boolean).map(handle).join(' ');
  return `🏆 *${over.winners.length > 1 ? 'Vencedores' : 'Vencedor(a)'}:* ${names}\n_${over.reason || ''}_`;
}
function trophyLines(applied) {
  return applied.trophies?.length ? applied.trophies.map(item => `${item.medal.emoji} *Troféu:* ${handle(keyJid(applied.session, item.key) || item.key)} ganhou *${item.medal.name}*`).join('\n') : '';
}

// Anuncia o que o motor devolveu: texto, visão da mesa, fim de jogo e troféus.
async function present(fun, sock, ctx, applied, { header, withView = false } = {}) {
  const { session, result = {}, over } = applied, engine = BY_ID[session.game];
  if (result.react && ctx?.msg?.key) { try { await sock.sendMessage(ctx.jid, { react: { text: result.react, key: ctx.msg.key } }); } catch { /* a reação é só um agrado */ } }
  if (result.dm?.length) await deliver(fun, sock, ctx, session, result.dm);
  if (result.silent && !result.text) return false;
  const sections = [header, result.text];
  if (over) sections.push(over.silent && !over.winners?.length ? '' : winnersLine(session, over), trophyLines(applied));
  else if (withView || result.show) sections.push(engine.view(session.state));
  if (!sections.some(Boolean) || (result.quiet && !result.text && !over)) return false;
  await say(fun, sock, { jid: session.chat, msg: ctx?.msg }, session, sections, { tip: over ? undefined : engine.tip?.(session.state) });
  return true;
}

async function announceStarted(fun, sock, ctx, session, header) {
  const engine = BY_ID[session.game], prefix = fun.prefix();
  await say(fun, sock, { jid: session.chat, msg: ctx?.msg }, session, [header, `📖 *Como jogar:* ${engine.usage.replace(/!/g, prefix)}`, engine.view(session.state)]);
  if (engine.hands) await deliver(fun, sock, ctx, session, engine.hands(session.state));
}

// Fases que venceram o prazo: o varredor e cada comando do grupo chamam isto.
async function announceDue(fun, sock, due) {
  for (const item of due) {
    const { session } = item, ctx = { jid: session.chat };
    try {
      if (item.cancelled) await say(fun, sock, ctx, session, ['⌛ A sala fechou sem jogadores suficientes. Abram de novo quando a galera chegar!']);
      else if (item.started) await announceStarted(fun, sock, ctx, session, '⏰ *Hora de começar!* A sala fechou e a partida começou.');
      else await present(fun, sock, ctx, item);
    } catch { /* um aviso que falha nunca derruba o varredor */ }
  }
}
async function sweep(fun, sock, chat) {
  const due = serviceOf(fun).tick(chat);
  if (due.length) await announceDue(fun, sock, due);
}
let timer = null;
// Uma volta do varredor. Sem licença ativa nenhuma sala fecha nem é anunciada: esperam o bot voltar.
function sweepAll(fun, licensed = () => require('../../licensing/paid-access').liberado()) {
  const live = fun.services.lastSock;
  if (!live || !licensed()) return 0;
  try { const due = serviceOf(fun).tick(); if (due.length) announceDue(fun, live, due).catch(() => {}); return due.length; } catch { return 0; /* o varredor nunca derruba o bot */ }
}
function keepTicking(fun, sock) {
  fun.services.lastSock = sock;
  if (timer || process.env.LOBO_NO_ARENA_SWEEPER) return;
  timer = setInterval(() => sweepAll(fun), SWEEP_EVERY);
  timer.unref?.();
}

const looksLikeTarget = word => /^@/.test(word) || /^\+?\d{8,15}$/.test(word) || ['eu', 'aleatorio', 'random', 'sorteio'].includes(fold(word));
function mayOpen(engine, words) {
  if (!words.length) return true;
  const first = fold(words[0]);
  if (OPEN_VERBS.has(first) || engine.openWords?.includes(first)) return true;
  return Boolean(engine.needsTarget && looksLikeTarget(words[0]));
}

function gameCommand(engine) {
  return async (fun, sock, ctx, me) => {
    const service = serviceOf(fun), chat = ctx.jid, prefix = fun.prefix();
    keepTicking(fun, sock);
    if (!ctx.isGroup) return privateAct(fun, sock, ctx, me, engine);
    await sweep(fun, sock, chat);
    const words = ctx.args || [], verb = fold(words[0] || ''), rest = words.slice(1).join(' '), admin = isAdmin(ctx), who = { key: me.key, jid: me.jid };
    const session = service.liveOf(chat, engine.id);

    if (['regras', 'ajuda', 'como', 'comojogar'].includes(verb)) return fun.say(sock, ctx, { title: titleOf(engine), sections: [`${engine.about}.`, `📖 *Comandos:* ${engine.usage.replace(/!/g, prefix)}`, engine.lobby ? `👥 ${engine.lobby.min} a ${engine.lobby.max} jogadores. Abra a sala e chame a galera com ${prefix}${engine.id} entrar.` : '_Qualquer pessoa do grupo pode participar._'] });
    if (verb === 'cancelar' && session) {
      const done = service.cancel(chat, engine.id, who, { admin });
      return say(fun, sock, ctx, done, [`🛑 ${handle(me.jid)} cancelou a brincadeira.`], { extra: [me.jid] });
    }
    if (!session) {
      if (['entrar', 'sair', 'iniciar', 'comecar', 'status', 'cancelar'].includes(verb) || !mayOpen(engine, words)) fail('FUN_COLETIVA', `Não há ${engine.title.toLowerCase()} em andamento. Abra com ${prefix}${engine.id}.`);
      if (engine.adminOnly && !admin) fail('FUN_COLETIVA', `Só admins abrem ${engine.title.toLowerCase()}. Peça para alguém da administração usar ${prefix}${engine.id}.`);
      const target = engine.needsTarget ? fun.identity.target(sock, ctx, { allowSelf: true, selfDefault: true, allowRandom: true }) : null;
      if (target) fun.guard.aim(chat, target.key);
      const people = engine.needsPeople ? fun.store.participants(chat) : [];
      const args = words.filter(word => !OPEN_VERBS.has(fold(word)));
      const opened = service.open(chat, engine, who, { args, people, target, admin });
      keepTicking(fun, sock);
      if (opened.status === 'aberta') return say(fun, sock, ctx, opened, [`${handle(me.jid)} abriu uma sala de *${engine.title.toLowerCase()}*!\n_${engine.about}._`, lobbyText(engine, opened, prefix).replace(/em [^.]+\._$/, `em ${duration(engine.lobby.window)}._`)], { extra: [me.jid] });
      return say(fun, sock, ctx, opened, [engine.view(opened.state)], { tip: `_${engine.usage.replace(/!/g, prefix)}_`, extra: [me.jid, target?.jid].filter(Boolean) });
    }

    if (session.status === 'aberta') {
      if (verb === 'entrar') { const joined = service.join(chat, engine.id, who); return say(fun, sock, ctx, joined, [`✅ ${handle(me.jid)} entrou! ${lobbyText(engine, joined, prefix)}`], { extra: [me.jid] }); }
      if (verb === 'sair') { const left = service.leave(chat, engine.id, who); return say(fun, sock, ctx, left, [left.status === 'cancelada' ? '🛑 A sala ficou vazia e foi fechada.' : `👋 ${handle(me.jid)} saiu. ${lobbyText(engine, left, prefix)}`], { extra: [me.jid] }); }
      if (verb === 'iniciar' || verb === 'comecar') { const started = service.start(chat, engine.id, who, { admin, args: words.slice(1) }); return announceStarted(fun, sock, ctx, started, `🚀 ${handle(me.jid)} iniciou a partida!`); }
      return say(fun, sock, ctx, session, [lobbyText(engine, session, prefix)]);
    }
    if (verb === 'status' || (!verb && !engine.act)) return say(fun, sock, ctx, session, [engine.view(session.state)], { tip: engine.tip?.(session.state) });
    if (['entrar', 'sair', 'iniciar', 'comecar'].includes(verb) && !engine.open) fail('FUN_COLETIVA', 'A partida já está rolando. Quem chegou depois assiste e entra na próxima!');
    if (!verb && engine.open) return say(fun, sock, ctx, session, [engine.view(session.state)]);
    const applied = service.act(chat, engine.id, who, verb, rest, { admin, raw: words.join(' ') });
    if (applied.expired) { await present(fun, sock, ctx, applied); fail('FUN_COLETIVA_TIMEOUT', 'O prazo dessa fase acabou agora. Veja o resultado acima.'); }
    return present(fun, sock, ctx, applied);
  };
}

// Papéis secretos que agem pelo privado do bot (lobisomem, telefone sem fio).
async function privateAct(fun, sock, ctx, me, engine) {
  if (!engine.dm) fail('FUN_GROUP_ONLY', 'Esta brincadeira funciona no grupo. Use o comando lá.');
  const service = serviceOf(fun);
  const rows = fun.raw.prepare("SELECT chat_jid,id FROM fun_sessions WHERE game=? AND status='ativa' ORDER BY id DESC").all(engine.id).map(row => service.get(row.chat_jid, row.id))
    .filter(session => session.players.some(player => player.key === fun.identity.keyOf(session.chat, ctx.sender)));
  if (!rows.length) fail('FUN_COLETIVA', `Não encontrei uma partida de ${engine.title.toLowerCase()} sua em andamento.`);
  const session = rows[0], key = fun.identity.keyOf(session.chat, ctx.sender), words = ctx.args || [];
  fun.guard.features({ jid: session.chat, isGroup: true }, { feature: 'coletivas' });
  const due = service.tick(session.chat);
  if (due.length) await announceDue(fun, sock, due);
  const who = { key, jid: ctx.sender }, verb = fold(words[0] || ''), rest = words.slice(1).join(' ');
  if (!verb) return sock.sendMessage(ctx.jid, { text: `${titleOf(engine, session)}\n${render(session, engine.hand?.(session.state, key) || engine.view(session.state)).text}` }, { quoted: ctx.msg });
  const applied = service.act(session.chat, engine.id, who, verb, rest, { dm: true, raw: words.join(' ') });
  await sock.sendMessage(ctx.jid, { text: applied.result?.dmReply || '🤫 Registrado em segredo. O resultado sai no grupo.' }, { quoted: ctx.msg });
  return present(fun, sock, { jid: session.chat }, applied);
}

// ── painel geral ──
async function sessao(fun, sock, ctx, me) {
  const service = serviceOf(fun), chat = ctx.jid, prefix = fun.prefix();
  await sweep(fun, sock, chat);
  const verb = fold((ctx.args || [])[0] || '');
  if (verb === 'cancelar') {
    const done = service.cancel(chat, null, { key: me.key, jid: me.jid }, { admin: isAdmin(ctx) });
    return say(fun, sock, ctx, done, [`🛑 ${handle(me.jid)} cancelou a brincadeira.`], { extra: [me.jid] });
  }
  if (verb === 'historico') {
    const rows = service.history(chat);
    return fun.say(sock, ctx, {
      title: '📜 BRINCADEIRAS RECENTES', mentions: rows.flatMap(row => row.winners.map(key => keyJid(row, key)).filter(Boolean)),
      sections: [rows.length ? rows.map(row => { const engine = BY_ID[row.game]; return `*#${row.id}* ${engine.emoji} ${engine.title} — ${row.status === 'cancelada' ? '🛑 cancelada' : row.winners.length ? `🏆 ${row.winners.map(key => keyJid(row, key)).filter(Boolean).map(handle).join(' ')}` : '🏁 sem vencedor'} • ${formatDay(dayOf(row.finishedAt))}`; }).join('\n') : '_Nenhuma brincadeira coletiva terminou neste grupo ainda._'],
    });
  }
  if (verb === 'placar') {
    const rows = service.wins(chat);
    const medal = ['🥇', '🥈', '🥉'], members = new Map(fun.raw.prepare('SELECT member_key key,jid FROM fun_members WHERE chat_jid=?').all(chat).map(row => [row.key, row.jid]));
    return fun.say(sock, ctx, { title: '🏆 PLACAR DAS COLETIVAS', mentions: rows.map(row => members.get(row.key)).filter(Boolean), sections: [rows.length ? rows.map((row, index) => `${medal[index] || `*${index + 1}.*`} ${members.has(row.key) ? handle(members.get(row.key)) : String(row.key).includes('@') ? handle(row.key) : row.key} — ${row.value} vitória${row.value === 1 ? '' : 's'}`).join('\n') : '_Ainda não há vitórias coletivas neste grupo._'] });
  }
  const live = service.live(chat);
  if (!live.length) return fun.say(sock, ctx, { title: '🎉 BRINCADEIRAS COLETIVAS', sections: [`_Nada rolando agora. Abra uma: ${prefix}impostor, ${prefix}quizgrupo, ${prefix}verdade..._`], tip: `_${prefix}menucoletivas lista todas • ${prefix}sessao historico • ${prefix}sessao placar_` });
  const roster = live.flatMap(session => session.players.map(player => player.jid));
  return fun.say(sock, ctx, {
    title: '🎉 EM ANDAMENTO', mentions: roster,
    sections: live.map(session => { const engine = BY_ID[session.game]; return `*#${session.id}* ${engine.emoji} ${engine.title} — ${session.status === 'aberta' ? 'sala aberta' : 'rolando'} (${session.players.length} 👥) • ${handle(session.host.jid)}`; }).join('\n'),
    tip: `_${prefix}JOGO status mostra a mesa • admins/quem abriu: ${prefix}sessao cancelar_`,
  });
}

function definitions() {
  const base = { group: 'coletivas', feature: 'coletivas', cooldown: 0 };
  const games = ENGINES.map(engine => ({ ...base, group: engine.group || base.group, feature: engine.feature || base.feature, name: engine.id, aliases: ALIASES[engine.id] || [], emoji: engine.emoji, description: engine.about, usage: engine.usage.split(' • ')[0], groupOnly: !engine.dm, run: gameCommand(engine) }));
  return [
    ...games,
    { ...base, name: 'sessao', aliases: ['jogoatual', 'salacoletiva'], emoji: '🎪', description: 'Ver (ou cancelar) a brincadeira coletiva do grupo, histórico e placar', usage: '!sessao [historico|placar|cancelar]', groupOnly: true, run: sessao },
  ];
}

module.exports = { definitions, serviceOf, sweep, sweepAll, render };
