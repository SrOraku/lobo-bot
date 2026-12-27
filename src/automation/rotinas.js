'use strict';
// 🗓️ Fase F do LOBO-BOT Evolution: automações (seção 11) e organização comunitária (seção 12).
//
// Reaproveita o que existe: datas pelo mesmo leitor do !lembrete; mensagens programadas continuam no !agendar
// (!avisoprogramado é só um nome a mais); !organizarequipes é o !equipes (que agora sorteia os confirmados de um evento);
// enquetes continuam no !voto.
//
// Automações novas: !contagemregressiva, !horariosilencio, !autoreacao e a pausa geral (!automacoes pausar).
// A pausa e o horário de silêncio calam o que o bot faz sozinho: Lobo Vivo espontâneo, reações automáticas,
// autorrespostas, mensagens programadas repetidas e avisos de contagem. Comandos, lembretes pessoais e proteções
// (antilink, LOBO SECURITY...) nunca param.
// Comunidade: !sugestao (voto único por pessoa e revisão dos admins), !evento com !vou/!talvez/!naovou, lembrete
// 1 hora antes e !resultado.
const { cleanJid } = require('../fun/core/identity');

const MINUTE = 60_000, DAY = 86_400_000, TIME_ZONE = 'America/Sao_Paulo';
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const clean = (text, max) => String(text || '').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const LIMITS = { reactions: 20, countdowns: 10, openSuggestions: 40, events: 15, reactionsPerHour: 30, reactionGapMs: 8000 };
const brt = ms => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(ms).filter(x => x.type !== 'literal').map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
const when = ms => new Date(ms).toLocaleString('pt-BR', { timeZone: TIME_ZONE, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function inWindow(time, start, end) {
  if (!start || !end || start === end) return false;
  return start < end ? time >= start && time < end : time >= start || time < end; // atravessa a meia-noite
}
function remaining(ms) {
  if (ms <= 0) return 'agora';
  const d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / 3_600_000), m = Math.floor(ms % 3_600_000 / MINUTE);
  return [d && `${d} dia${d > 1 ? 's' : ''}`, h && `${h}h`, !d && `${m}min`].filter(Boolean).join(' ') || 'menos de 1 minuto';
}

// ── banco ──
function createRoutineStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const settings = chat => ({ paused: 0, quiet_start: null, quiet_end: null, ...(sql('SELECT * FROM group_automation WHERE chat_jid=?').get(chat) || {}) });
  return {
    settings,
    setSettings(chat, changes, by) {
      sql('INSERT OR IGNORE INTO group_automation(chat_jid) VALUES(?)').run(chat);
      const keys = Object.keys(changes).filter(k => ['paused', 'quiet_start', 'quiet_end'].includes(k));
      if (keys.length) sql(`UPDATE group_automation SET ${keys.map(k => k + '=?').join(',')},${'paused' in changes ? 'paused_by=?,paused_at=?,' : ''}updated_at=? WHERE chat_jid=?`)
        .run(...keys.map(k => (typeof changes[k] === 'boolean' ? Number(changes[k]) : changes[k])), ...('paused' in changes ? [by || null, now()] : []), now(), chat);
      return settings(chat);
    },
    reactions: chat => sql('SELECT id,keyword,emoji FROM auto_reactions WHERE chat_jid=? ORDER BY keyword').all(chat),
    setReaction: (chat, keyword, emoji, by) => sql('INSERT INTO auto_reactions(chat_jid,keyword,emoji,created_by,at) VALUES(?,?,?,?,?) ON CONFLICT(chat_jid,keyword) DO UPDATE SET emoji=excluded.emoji').run(chat, keyword, emoji, by || null, now()),
    removeReaction: (chat, keyword) => sql('DELETE FROM auto_reactions WHERE chat_jid=? AND keyword=?').run(chat, keyword).changes > 0,
    clearReactions: chat => sql('DELETE FROM auto_reactions WHERE chat_jid=?').run(chat).changes,
    countdowns: chat => sql('SELECT * FROM countdowns WHERE chat_jid=? AND announced=0 ORDER BY target_at').all(chat),
    addCountdown: (chat, title, target, daily, by) => sql('INSERT INTO countdowns(chat_jid,title,target_at,daily,created_by,at) VALUES(?,?,?,?,?,?)').run(chat, title, target, daily ? 1 : 0, by || null, now()).lastInsertRowid,
    removeCountdown: (chat, id) => sql('DELETE FROM countdowns WHERE chat_jid=? AND id=?').run(chat, id).changes > 0,
    dueCountdowns: () => sql('SELECT * FROM countdowns WHERE announced=0 AND target_at<=?').all(now()),
    dailyCountdowns: day => sql('SELECT * FROM countdowns WHERE announced=0 AND daily=1 AND (last_daily_day IS NULL OR last_daily_day<>?)').all(day),
    markCountdown: (id, changes) => sql(`UPDATE countdowns SET ${Object.keys(changes).map(k => k + '=?').join(',')} WHERE id=?`).run(...Object.values(changes), id),
    suggestions: (chat, status = 'aberta') => sql('SELECT * FROM suggestions WHERE chat_jid=? AND status=? ORDER BY votes DESC, id LIMIT 15').all(chat, status),
    suggestion: (chat, id) => sql('SELECT * FROM suggestions WHERE chat_jid=? AND id=?').get(chat, id) || null,
    openCount: chat => sql("SELECT count(*) n FROM suggestions WHERE chat_jid=? AND status='aberta'").get(chat).n,
    addSuggestion: (chat, author, text) => sql('INSERT INTO suggestions(chat_jid,author,text,at) VALUES(?,?,?,?)').run(chat, author, text, now()).lastInsertRowid,
    vote: raw.transaction((id, voter) => {
      const added = sql('INSERT OR IGNORE INTO suggestion_votes(suggestion_id,voter) VALUES(?,?)').run(id, voter).changes > 0;
      if (added) sql('UPDATE suggestions SET votes=votes+1 WHERE id=?').run(id);
      return added;
    }),
    review: (chat, id, status, by) => sql('UPDATE suggestions SET status=?,reviewed_by=?,reviewed_at=? WHERE chat_jid=? AND id=?').run(status, by || null, now(), chat, id).changes > 0,
    events: chat => sql('SELECT * FROM community_events WHERE chat_jid=? AND cancelled=0 AND starts_at>=? ORDER BY starts_at LIMIT 15').all(chat, now() - 6 * 3_600_000),
    pastEvents: chat => sql('SELECT * FROM community_events WHERE chat_jid=? AND cancelled=0 AND result IS NOT NULL ORDER BY result_at DESC LIMIT 10').all(chat),
    event: (chat, id) => sql('SELECT * FROM community_events WHERE chat_jid=? AND id=?').get(chat, id) || null,
    upcomingCount: chat => sql('SELECT count(*) n FROM community_events WHERE chat_jid=? AND cancelled=0 AND starts_at>=?').get(chat, now()).n,
    addEvent: (chat, title, place, starts, by) => sql('INSERT INTO community_events(chat_jid,title,place,starts_at,created_by,at) VALUES(?,?,?,?,?,?)').run(chat, title, place || null, starts, by || null, now()).lastInsertRowid,
    cancelEvent: (chat, id) => sql('UPDATE community_events SET cancelled=1 WHERE chat_jid=? AND id=?').run(chat, id).changes > 0,
    setResult: (chat, id, text, by) => sql('UPDATE community_events SET result=?,result_by=?,result_at=? WHERE chat_jid=? AND id=?').run(text, by || null, now(), chat, id).changes > 0,
    rsvp: (id, member, status) => sql('INSERT INTO event_rsvp(event_id,member,status,at) VALUES(?,?,?,?) ON CONFLICT(event_id,member) DO UPDATE SET status=excluded.status,at=excluded.at').run(id, member, status, now()),
    attendees: id => sql('SELECT member,status FROM event_rsvp WHERE event_id=? ORDER BY at').all(id),
    dueReminders: () => sql('SELECT * FROM community_events WHERE cancelled=0 AND reminded=0 AND starts_at<=? AND starts_at>?').all(now() + 60 * MINUTE, now()),
    markReminded: id => sql('UPDATE community_events SET reminded=1 WHERE id=?').run(id),
    purge: () => {
      sql('DELETE FROM community_events WHERE starts_at<?').run(now() - 120 * DAY);
      sql("DELETE FROM suggestions WHERE status IN ('recusada','feita') AND reviewed_at<?").run(now() - 180 * DAY);
      sql('DELETE FROM countdowns WHERE announced=1 AND target_at<?').run(now() - 30 * DAY);
    },
  };
}

// ── motor: tick de 1 minuto e reações automáticas ──
function createRoutines({ store, enabled = () => true, now = Date.now, every = MINUTE, log = () => {},
  licensed = () => require('../licensing/paid-access').liberado() } = {}) {
  const reactWindows = new Map();
  const cache = new Map(); // reações e configuração por grupo, para não ler o banco a cada mensagem
  let socket = null, timer = null, ticks = 0;
  const cached = chat => {
    const hit = cache.get(chat);
    if (hit && hit.at > now() - MINUTE) return hit;
    const fresh = { at: now(), settings: store.settings(chat), reactions: store.reactions(chat).map(r => ({ ...r, folded: fold(r.keyword) })) };
    cache.set(chat, fresh); if (cache.size > 2000) cache.delete(cache.keys().next().value);
    return fresh;
  };
  const invalidate = chat => cache.delete(chat);
  const quiet = chat => { const s = cached(chat).settings; return inWindow(brt(now()).time, s.quiet_start, s.quiet_end); };
  const paused = chat => !!cached(chat).settings.paused;
  const resting = chat => { try { return chat?.endsWith('@g.us') && (paused(chat) || quiet(chat)); } catch { return false; } };

  async function react(sock, msg, { jid, body } = {}) {
    try {
      if (!jid?.endsWith('@g.us') || !body || msg?.key?.fromMe || !enabled(jid) || resting(jid)) return false;
      const { reactions } = cached(jid);
      if (!reactions.length) return false;
      const text = ' ' + fold(body).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ';
      const hit = reactions.find(r => text.includes(' ' + r.folded + ' '));
      if (!hit) return false;
      const list = (reactWindows.get(jid) || []).filter(at => at > now() - 60 * MINUTE);
      if (list.length >= LIMITS.reactionsPerHour || (list.length && now() - list.at(-1) < LIMITS.reactionGapMs)) return false;
      list.push(now()); reactWindows.set(jid, list);
      await sock.sendMessage(jid, { react: { text: hit.emoji, key: msg.key } });
      return true;
    } catch (error) { log({ code: error?.code || 'AUTO_REACTION_FAILED' }); return false; }
  }

  async function tick() {
    if (!socket || !licensed()) return; // sem licença ativa nada é anunciado (e nada é dado como anunciado)
    ticks++;
    const { day, time } = brt(now());
    // Contagem chegou: avisa uma vez (se o grupo estiver em silêncio ou pausado, espera e avisa depois).
    for (const c of store.dueCountdowns()) {
      if (!enabled(c.chat_jid) || resting(c.chat_jid)) continue;
      if (now() - c.target_at > 2 * DAY) { store.markCountdown(c.id, { announced: 1 }); continue; } // bot ficou fora do ar: não anuncia atrasado
      try { await socket.sendMessage(c.chat_jid, { text: `🎉 *CHEGOU O DIA!*\n⏳ A contagem para *${c.title}* terminou. Bora, alcateia! 🐺` }); }
      catch (error) { log({ code: error?.code || 'COUNTDOWN_SEND_FAILED' }); }
      store.markCountdown(c.id, { announced: 1 });
    }
    // Aviso diário "faltam N dias" às 09:00 (só para contagens marcadas como diárias).
    if (time >= '09:00' && time < '12:00') {
      for (const c of store.dailyCountdowns(day)) {
        if (!enabled(c.chat_jid) || resting(c.chat_jid) || c.target_at - now() < DAY / 2) continue;
        store.markCountdown(c.id, { last_daily_day: day });
        try { await socket.sendMessage(c.chat_jid, { text: `⏳ *Faltam ${remaining(c.target_at - now())}* para *${c.title}*!` }); }
        catch (error) { log({ code: error?.code || 'COUNTDOWN_DAILY_FAILED' }); }
      }
    }
    // Lembrete de evento 1 hora antes, marcando quem confirmou (pedido pelos próprios membros: não segue a pausa).
    for (const e of store.dueReminders()) {
      store.markReminded(e.id);
      if (!enabled(e.chat_jid) || e.at > e.starts_at - 60 * MINUTE) continue; // criado em cima da hora: sem lembrete
      const going = store.attendees(e.id).filter(a => a.status === 'vou').map(a => a.member).filter(m => /@/.test(m));
      try {
        await socket.sendMessage(e.chat_jid, { text: `📣 *${e.title}* começa em ${remaining(e.starts_at - now())}!${e.place ? `\n📍 ${e.place}` : ''}${going.length ? `\n✅ Confirmados: ${going.map(m => '@' + m.split('@')[0]).join(' ')}` : ''}`, mentions: going });
      } catch (error) { log({ code: error?.code || 'EVENT_REMINDER_FAILED' }); }
    }
    if (ticks % 360 === 1) { try { store.purge(); } catch { /* limpeza na próxima */ } }
  }

  return {
    react, tick, resting, paused, quiet, invalidate,
    attach(sock) { socket = sock; },
    start() { if (timer) return; timer = setInterval(() => { tick().catch(error => log({ code: error?.code || 'ROUTINES_TICK_FAILED' })); }, every); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; },
  };
}

// ── comandos ──
function createRoutineCommands({ store, engine, now = Date.now, parseWhen = (...a) => require('../scheduler/service').parseReminder(...a), manager = () => require('../activations/manager').manager,
  scheduler = () => require('../scheduler/service').scheduler(), management = chat => require('../moderation/gestao').gestaoStore().settings(chat) } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const reply = (sock, ctx, text, extra = {}) => sock.sendMessage(ctx.jid, { text, ...extra }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  const denied = (sock, ctx) => reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo podem fazer isso._');
  const me = ctx => cleanJid(ctx.sender) || ctx.sender;
  const args = ctx => ctx.args || [];
  const textOf = (ctx, from = 0) => args(ctx).slice(from).join(' ').trim();
  const parseTime = value => { const m = /^(\d{1,2})(?:[:h](\d{2}))?h?$/.exec(String(value || '')); if (!m || Number(m[1]) > 23 || Number(m[2] || 0) > 59) return null; return `${m[1].padStart(2, '0')}:${(m[2] || '00').padStart(2, '0')}`; };
  const handle = jid => '@' + String(jid).split('@')[0];
  const on = (chat, id) => { try { return manager().isEnabled(chat, id); } catch { return false; } };

  async function automacoes(sock, ctx) {
    const w = fold(args(ctx)[0]), s = store().settings(ctx.jid), p = pre(ctx);
    if (['pausar', 'pause', 'off', 'parar'].includes(w) || ['retomar', 'on', 'voltar', 'continuar'].includes(w)) {
      if (!isAdmin(ctx)) return denied(sock, ctx);
      const pause = ['pausar', 'pause', 'off', 'parar'].includes(w);
      store().setSettings(ctx.jid, { paused: pause }, ctx.sender); engine().invalidate(ctx.jid);
      return reply(sock, ctx, pause ? '⏸️ *Automações pausadas.*\n_O Lobo para de falar sozinho, reagir, responder automaticamente e mandar mensagens programadas repetidas. Comandos, lembretes e proteções continuam._'
        : '▶️ *Automações retomadas.*');
    }
    const quiet = s.quiet_start ? `${s.quiet_start} às ${s.quiet_end}${engine().quiet(ctx.jid) ? ' (agora em silêncio)' : ''}` : 'nenhum';
    const yes = v => (v ? '🟢' : '🔴');
    return reply(sock, ctx, card('🤖 AUTOMAÇÕES DO GRUPO', [
      `${s.paused ? '⏸️ *PAUSADAS*' : '▶️ *Funcionando*'} • 🌙 *Silêncio:* ${quiet}`,
      `${yes(on(ctx.jid, 'lobovivo'))} Lobo Vivo → ${command(p + 'lobovivo')}`,
      `${yes(on(ctx.jid, 'autoresposta'))} Autorrespostas → ${command(p + 'respostas')}`,
      `${yes(store().reactions(ctx.jid).length)} Reações automáticas (${store().reactions(ctx.jid).length}) → ${command(p + 'autoreacao')}`,
      `⏳ Contagens regressivas (${store().countdowns(ctx.jid).length}) → ${command(p + 'contagemregressiva')}`,
      `📆 Mensagens programadas → ${command(p + 'agendamentos')}`,
      `🕒 Abrir/fechar o grupo → ${command(p + 'agendargrupo')}`,
      `${yes(on(ctx.jid, 'aniversarioauto'))} Parabéns automático → ${command(p + 'aniversarioauto')}`,
      `▸ ${command(p + 'automacoes pausar')} • ${command(p + 'automacoes retomar')} • ${command(p + 'horariosilencio 23:00 07:00')}`,
    ], { tip: '_Pausa e silêncio nunca desligam comandos, lembretes pessoais nem proteções do grupo._', formatNumbers: false }));
  }

  async function horariosilencio(sock, ctx) {
    const a = args(ctx).map(fold), s = store().settings(ctx.jid), p = pre(ctx);
    if (!a.length) return reply(sock, ctx, `🌙 *Horário de silêncio:* ${s.quiet_start ? `${s.quiet_start} às ${s.quiet_end} (Brasília)` : 'nenhum'}\n_Admins: ${command(p + 'horariosilencio 23:00 07:00')} ou ${command(p + 'horariosilencio off')}. Nesse horário o Lobo não fala sozinho, não reage e não manda avisos automáticos._`);
    if (!isAdmin(ctx)) return denied(sock, ctx);
    if (['off', 'desligar', 'remover'].includes(a[0])) { store().setSettings(ctx.jid, { quiet_start: null, quiet_end: null }, ctx.sender); engine().invalidate(ctx.jid); return reply(sock, ctx, '🌙 *Horário de silêncio removido.*'); }
    const start = parseTime(a[0]), end = parseTime(a[1] === 'as' || a[1] === 'a' ? a[2] : a[1]);
    if (!start || !end || start === end) return reply(sock, ctx, `❌ Use ${command(p + 'horariosilencio 23:00 07:00')}.`);
    store().setSettings(ctx.jid, { quiet_start: start, quiet_end: end }, ctx.sender); engine().invalidate(ctx.jid);
    return reply(sock, ctx, `🌙 *Silêncio das ${start} às ${end}* (Brasília), todos os dias.\n_Comandos continuam respondendo normalmente._`);
  }

  async function autoreacao(sock, ctx) {
    const a = args(ctx), w = fold(a[0]), p = pre(ctx);
    if (!a.length || ['lista', 'ver'].includes(w)) {
      const list = store().reactions(ctx.jid);
      return reply(sock, ctx, card('😄 REAÇÕES AUTOMÁTICAS', [...(list.length ? list.map(r => `${r.emoji} quando aparecer *${r.keyword}*`) : ['_Nenhuma ainda._']),
        `▸ ${command(p + 'autoreacao add bom dia ☀️')}`, `▸ ${command(p + 'autoreacao remover bom dia')} • ${command(p + 'autoreacao limpar')}`],
        { tip: `_No máximo ${LIMITS.reactionsPerHour} reações por hora no grupo. Pausa e silêncio também valem aqui._`, formatNumbers: false }));
    }
    if (!isAdmin(ctx)) return denied(sock, ctx);
    if (w === 'limpar') { const n = store().clearReactions(ctx.jid); engine().invalidate(ctx.jid); return reply(sock, ctx, `🧹 ${n} reação(ões) removida(s).`); }
    if (['remover', 'del', 'tirar'].includes(w)) {
      const ok = store().removeReaction(ctx.jid, clean(fold(a.slice(1).join(' ')), 40)); engine().invalidate(ctx.jid);
      return reply(sock, ctx, ok ? '🗑️ Reação removida.' : '❌ Não achei essa palavra.');
    }
    if (['add', 'adicionar', '+'].includes(w)) {
      const rest = a.slice(1), emoji = rest.at(-1), keyword = clean(fold(rest.slice(0, -1).join(' ')).replace(/[^\p{L}\p{N} ]+/gu, ' '), 40);
      if (!keyword || !emoji || !/\p{Extended_Pictographic}/u.test(emoji) || emoji.length > 16) return reply(sock, ctx, `❌ Use ${command(p + 'autoreacao add palavra 😄')} (a palavra e depois um emoji).`);
      if (store().reactions(ctx.jid).length >= LIMITS.reactions && !store().reactions(ctx.jid).some(r => r.keyword === keyword)) return reply(sock, ctx, `❌ Limite de ${LIMITS.reactions} reações por grupo.`);
      store().setReaction(ctx.jid, keyword, emoji, ctx.sender); engine().invalidate(ctx.jid);
      return reply(sock, ctx, `${emoji} *Pronto!* Quando alguém escrever *${keyword}*, o Lobo reage.`);
    }
    return reply(sock, ctx, `❌ Use ${command(p + 'autoreacao add palavra 😄')}, ${command(p + 'autoreacao remover palavra')} ou ${command(p + 'autoreacao')}.`);
  }

  async function contagemregressiva(sock, ctx) {
    const a = args(ctx), w = fold(a[0]), p = pre(ctx);
    if (!a.length) {
      const list = store().countdowns(ctx.jid);
      return reply(sock, ctx, card('⏳ CONTAGENS REGRESSIVAS', [...(list.length ? list.map(c => `*#${c.id}* ${c.title}\n   ⏳ faltam *${remaining(c.target_at - now())}* • ${when(c.target_at)}${c.daily ? ' • 📢 aviso diário' : ''}`) : ['_Nenhuma contagem ativa._']),
        `▸ ${command(p + 'contagemregressiva 25/12 Natal da alcateia')}`, `▸ ${command(p + 'contagemregressiva 10/01/2027 20:00 Festa diario')} _(avisa todo dia às 9h)_`, `▸ ${command(p + 'contagemregressiva apagar N')}`],
        { formatNumbers: false }));
    }
    if (!isAdmin(ctx)) return denied(sock, ctx);
    if (['apagar', 'remover', 'cancelar'].includes(w)) return reply(sock, ctx, store().removeCountdown(ctx.jid, Number(a[1])) ? '🗑️ Contagem apagada.' : '❌ Contagem não encontrada.');
    if (store().countdowns(ctx.jid).length >= LIMITS.countdowns) return reply(sock, ctx, `❌ Limite de ${LIMITS.countdowns} contagens por grupo.`);
    let parsed;
    try { parsed = parseWhen(a.join(' '), now()); } catch (error) { return reply(sock, ctx, `❌ ${error.message} Use ${command(p + 'contagemregressiva 25/12 Natal')}.`); }
    let title = parsed.text, daily = false;
    if (/\s?\b(diario|diaria|todo dia)$/i.test(fold(title))) { daily = true; title = title.replace(/\s?\b(di[aá]rio|di[aá]ria|todo dia)$/i, ''); }
    title = clean(title, 80);
    if (!title) return reply(sock, ctx, '✍️ Dê um nome para a contagem, depois da data.');
    if (parsed.at - now() > 3 * 365 * DAY) return reply(sock, ctx, '❌ No máximo 3 anos à frente.');
    const id = store().addCountdown(ctx.jid, title, parsed.at, daily, ctx.sender);
    return reply(sock, ctx, `⏳ *Contagem #${id} criada:* ${title}\n📅 ${when(parsed.at)} • faltam *${remaining(parsed.at - now())}*${daily ? '\n📢 _Aviso todo dia às 9h._' : ''}`);
  }

  async function sugestao(sock, ctx) {
    const a = args(ctx), w = fold(a[0]), p = pre(ctx), id = Number(a[1]);
    const usage = [`▸ ${command(p + 'sugestao ter um torneio de gartic no sábado')}`, `▸ ${command(p + 'sugestao votar N')}`, `▸ Admins: ${command(p + 'sugestao aprovar N')} • ${command(p + 'sugestao recusar N')} • ${command(p + 'sugestao feita N')}`];
    if (!a.length || ['lista', 'ver', 'top'].includes(w) || ['aprovadas', 'feitas'].includes(w)) {
      const status = w === 'aprovadas' ? 'aprovada' : w === 'feitas' ? 'feita' : 'aberta';
      const list = store().suggestions(ctx.jid, status);
      return reply(sock, ctx, card(`💡 SUGESTÕES ${status === 'aberta' ? 'ABERTAS' : status.toUpperCase() + 'S'}`, [...(list.length ? list.map(s => `*#${s.id}* ${s.text}\n   👍 ${s.votes} voto(s)`) : ['_Nenhuma por aqui._']), ...usage],
        { tip: `_${p}sugestoes aprovadas • ${p}sugestoes feitas_`, formatNumbers: false }));
    }
    if (['votar', 'apoiar', '+1'].includes(w)) {
      const s = store().suggestion(ctx.jid, id);
      if (!s || s.status !== 'aberta') return reply(sock, ctx, '❌ Sugestão não encontrada ou já revisada.');
      return reply(sock, ctx, store().vote(s.id, me(ctx)) ? `👍 *Voto registrado* na #${s.id} (${s.votes + 1} voto(s)).` : '☑️ Você já votou nessa.');
    }
    const REVIEW = { aprovar: 'aprovada', recusar: 'recusada', feita: 'feita', concluir: 'feita' };
    if (REVIEW[w]) {
      if (!isAdmin(ctx)) return denied(sock, ctx);
      const s = store().suggestion(ctx.jid, id);
      if (!s) return reply(sock, ctx, '❌ Sugestão não encontrada.');
      store().review(ctx.jid, id, REVIEW[w], ctx.sender);
      const icon = { aprovada: '✅', recusada: '🚫', feita: '🏁' }[REVIEW[w]];
      return sock.sendMessage(ctx.jid, { text: `${icon} *Sugestão #${id} ${REVIEW[w]}:* ${s.text}${s.author ? `\n_Ideia de ${handle(s.author)}._` : ''}`, mentions: s.author ? [s.author] : [] });
    }
    const text = clean(textOf(ctx), 300);
    if (text.length < 8) return reply(sock, ctx, card('💡 SUGESTÕES', ['_Escreva a ideia com pelo menos 8 letras._', ...usage], { formatNumbers: false }));
    if (store().openCount(ctx.jid) >= LIMITS.openSuggestions) return reply(sock, ctx, '❌ Muitas sugestões abertas. Peça para os admins revisarem as atuais.');
    const newId = store().addSuggestion(ctx.jid, me(ctx), text);
    store().vote(newId, me(ctx));
    return reply(sock, ctx, `💡 *Sugestão #${newId} registrada!*\n_Quem gostar vota com ${p}sugestao votar ${newId}._`);
  }

  async function evento(sock, ctx) {
    const a = args(ctx), w = fold(a[0]), p = pre(ctx);
    const usage = [`▸ ${command(p + 'evento criar 20/12 20:00 Noite do Gartic | Call do Discord')}`, `▸ ${command(p + 'vou N')} • ${command(p + 'talvez N')} • ${command(p + 'naovou N')}`,
      `▸ ${command(p + 'evento N')} _(detalhes)_ • ${command(p + 'evento cancelar N')}`, `▸ ${command(p + 'equipes 2 evento N')} _(sorteia os confirmados)_`];
    if (!a.length) {
      const list = store().events(ctx.jid);
      return reply(sock, ctx, card('📅 PRÓXIMOS EVENTOS', [...(list.length ? list.map(e => { const att = store().attendees(e.id); return `*#${e.id}* ${e.title}\n   🗓️ ${when(e.starts_at)}${e.place ? ` • 📍 ${e.place}` : ''} • ✅ ${att.filter(x => x.status === 'vou').length}`; }) : ['_Nenhum evento marcado._']), ...usage],
        { tip: '_Lembrete automático 1 hora antes, marcando quem confirmou._', formatNumbers: false }));
    }
    if (['criar', 'novo', 'marcar'].includes(w)) {
      if (store().upcomingCount(ctx.jid) >= LIMITS.events) return reply(sock, ctx, `❌ Limite de ${LIMITS.events} eventos futuros por grupo.`);
      let parsed;
      try { parsed = parseWhen(a.slice(1).join(' '), now()); } catch (error) { return reply(sock, ctx, `❌ ${error.message}\n${usage[0]}`); }
      const [titlePart, placePart] = parsed.text.split('|');
      const title = clean(titlePart, 80), place = clean(placePart, 80);
      if (!title) return reply(sock, ctx, `✍️ Dê um nome ao evento.\n${usage[0]}`);
      if (parsed.at - now() > 365 * DAY) return reply(sock, ctx, '❌ No máximo 1 ano à frente.');
      const id = store().addEvent(ctx.jid, title, place, parsed.at, me(ctx));
      store().rsvp(id, me(ctx), 'vou');
      return sock.sendMessage(ctx.jid, { text: `📅 *EVENTO #${id}: ${title}*\n🗓️ ${when(parsed.at)}${place ? `\n📍 ${place}` : ''}\n\n✅ Confirme com *${p}vou ${id}* • 🤔 *${p}talvez ${id}* • ❌ *${p}naovou ${id}*` });
    }
    if (['cancelar', 'apagar'].includes(w)) {
      const e = store().event(ctx.jid, Number(a[1]));
      if (!e || e.cancelled) return reply(sock, ctx, '❌ Evento não encontrado.');
      if (e.created_by !== me(ctx) && !isAdmin(ctx)) return reply(sock, ctx, '❌ Só quem criou o evento ou um admin pode cancelar.');
      store().cancelEvent(ctx.jid, e.id);
      return sock.sendMessage(ctx.jid, { text: `🚫 *Evento #${e.id} cancelado:* ${e.title}` });
    }
    const e = store().event(ctx.jid, Number(a[0]));
    if (!e || e.cancelled) return reply(sock, ctx, card('📅 EVENTOS', ['❌ Evento não encontrado.', ...usage], { formatNumbers: false }));
    const att = store().attendees(e.id), group = status => att.filter(x => x.status === status).map(x => x.member);
    const mentions = att.map(x => x.member).filter(m => /@/.test(m));
    return reply(sock, ctx, card(`📅 #${e.id} ${e.title.toUpperCase()}`, [`🗓️ ${when(e.starts_at)} • ${e.starts_at > now() ? `faltam ${remaining(e.starts_at - now())}` : 'já começou'}`, ...(e.place ? [`📍 ${e.place}`] : []),
      `✅ *Vão (${group('vou').length}):* ${group('vou').map(handle).join(' ') || '—'}`, `🤔 *Talvez (${group('talvez').length}):* ${group('talvez').map(handle).join(' ') || '—'}`, `❌ *Não vão:* ${group('naovou').length}`,
      ...(e.result ? [`🏆 *Resultado:* ${e.result}`] : [])], { formatNumbers: false }), { mentions });
  }

  const presence = status => async (sock, ctx) => {
    const e = store().event(ctx.jid, Number(args(ctx)[0]));
    if (!e || e.cancelled) return reply(sock, ctx, `❌ Diga o número do evento: ${command(pre(ctx) + (status === 'naovou' ? 'naovou' : status) + ' 1')}. Veja em ${pre(ctx)}evento.`);
    if (e.starts_at < now() - 3 * 3_600_000) return reply(sock, ctx, '⌛ Esse evento já passou.');
    store().rsvp(e.id, me(ctx), status);
    const going = store().attendees(e.id).filter(x => x.status === 'vou').length;
    return reply(sock, ctx, { vou: `✅ *Presença confirmada* em *${e.title}*! (${going} confirmado(s))`, talvez: `🤔 Anotado como *talvez* em *${e.title}*.`, naovou: `❌ Anotado: você *não vai* em *${e.title}*.` }[status]);
  };

  async function resultado(sock, ctx) {
    const a = args(ctx), p = pre(ctx);
    if (!a.length) {
      const list = store().pastEvents(ctx.jid);
      return reply(sock, ctx, card('🏆 RESULTADOS', [...(list.length ? list.map(e => `*#${e.id}* ${e.title}\n   🏆 ${e.result}`) : ['_Nenhum resultado registrado._']), `▸ ${command(p + 'resultado N Time Azul venceu por 3 a 1')}`], { formatNumbers: false }));
    }
    const e = store().event(ctx.jid, Number(a[0]));
    if (!e || e.cancelled) return reply(sock, ctx, '❌ Evento não encontrado.');
    if (e.created_by !== me(ctx) && !isAdmin(ctx)) return reply(sock, ctx, '❌ Só quem criou o evento ou um admin registra o resultado.');
    const text = clean(textOf(ctx, 1), 300);
    if (!text) return reply(sock, ctx, `✍️ Escreva o resultado: ${command(p + 'resultado ' + e.id + ' Time Azul venceu')}`);
    store().setResult(ctx.jid, e.id, text, me(ctx));
    return sock.sendMessage(ctx.jid, { text: `🏆 *RESULTADO — ${e.title}*\n${text}\n_Parabéns a todos que participaram!_ 🐺` });
  }

  // !agendagrupo (seção 11): tudo o que está marcado no grupo numa tela só, nos próximos 30 dias. Só lê o que já existe:
  // mensagens programadas (!agendar), eventos, contagens, abrir/fechar (!agendargrupo), silêncio e pausa. Lembrete
  // pessoal aparece só como quantidade, sem o texto.
  async function agendagrupo(sock, ctx) {
    const p = pre(ctx), at = now(), horizon = at + 30 * DAY, entries = [], fixed = [];
    const short = (text, size = 50) => { const v = String(text || '').replace(/\s+/g, ' ').trim(); return v.length > size ? v.slice(0, size - 1) + '…' : v; };
    let personal = 0;
    try {
      const { describeCron } = require('../scheduler/service');
      for (const item of scheduler().list(ctx.jid)) {
        if (item.kind === 'lembrete') { personal++; continue; }
        if (item.next <= horizon) entries.push({ at: item.next, text: `📆 ${short(item.payload)} _(🔁 ${describeCron(item.cron_expr)}, #${item.id})_` });
      }
    } catch { /* agendador indisponível */ }
    for (const e of store().events(ctx.jid)) {
      if (e.starts_at < at || e.starts_at > horizon) continue;
      const going = store().attendees(e.id).filter(x => x.status === 'vou').length;
      entries.push({ at: e.starts_at, text: `📅 ${short(e.title, 40)} — ✅ ${going} _(${p}evento ${e.id})_` });
    }
    for (const c of store().countdowns(ctx.jid)) if (c.target_at <= horizon) entries.push({ at: c.target_at, text: `⏳ ${short(c.title, 40)} _(contagem)_` });
    entries.sort((a, b) => a.at - b.at);
    try { const m = management(ctx.jid); if (m.open_time || m.close_time) fixed.push(`🕒 *Abre* ${m.open_time || '—'} • *fecha* ${m.close_time || '—'} _(todo dia)_`); } catch { /* sem gestão */ }
    const s = store().settings(ctx.jid);
    if (s.quiet_start) fixed.push(`🌙 *Silêncio* das ${s.quiet_start} às ${s.quiet_end}`);
    if (s.paused) fixed.push('⏸️ *Automações pausadas*');
    if (personal) fixed.push(`⏰ ${personal} lembrete(s) pessoal(is) _(veja ${p}agendamentos)_`);
    return reply(sock, ctx, card('🗓️ AGENDA DO GRUPO', [
      entries.length ? entries.slice(0, 15).map(e => `▸ ${when(e.at)} • ${e.text}`).join('\n') + (entries.length > 15 ? `\n_…e mais ${entries.length - 15}._` : '') : '_Nada marcado para os próximos 30 dias._',
      ...(fixed.length ? [fixed.join('\n')] : []),
    ], { tip: `_Marcar: ${p}evento criar • ${p}contagemregressiva • ${p}agendar. Eventos da liga: ${p}calendarioeventos._`, formatNumbers: false }));
  }

  return { automacoes, horariosilencio, autoreacao, contagemregressiva, sugestao, evento, vou: presence('vou'), talvez: presence('talvez'), naovou: presence('naovou'), resultado, agendagrupo };
}

// ── instância do bot ──
let sharedStore = null, sharedEngine = null;
const routineStore = () => sharedStore || (sharedStore = createRoutineStore(require('../utils/database').db));
function routines() {
  if (sharedEngine) return sharedEngine;
  sharedEngine = createRoutines({
    store: routineStore(),
    enabled: chat => { try { return require('../activations/store').getStore().isBotEnabled(chat); } catch { return true; } },
    log: entry => { try { require('../config/logger').logger.warn({ component: 'rotinas', ...entry }, 'Automações do grupo: falha recuperável.'); } catch { /* sem logger */ } },
  });
  return sharedEngine;
}
// Pausa ou silêncio: usado pelo Lobo Vivo, autorrespostas e mensagens programadas. Nunca lança erro.
const resting = chat => { try { return routines().resting(chat); } catch { return false; } };
const paused = chat => { try { return chat?.endsWith('@g.us') && routines().paused(chat); } catch { return false; } };
// Confirmados de um evento (para o !equipes 2 evento N).
const confirmed = (chat, id) => { const e = routineStore().event(chat, id); return e && !e.cancelled ? routineStore().attendees(e.id).filter(a => a.status === 'vou').map(a => a.member) : null; };

function registerRoutineCommands(r) {
  const c = createRoutineCommands({ store: routineStore, engine: routines });
  const def = (name, category, description, usage, handler, extra = {}) => r({ name, category, description, usage, example: usage, groupOnly: true, handler, ...extra });
  def('automacoes', 'grupo', 'Painel e pausa geral das automações do grupo', '!automacoes [pausar|retomar]', c.automacoes, { aliases: ['automações'] });
  def('horariosilencio', 'grupo', 'Horário em que o Lobo não fala sozinho', '!horariosilencio 23:00 07:00', c.horariosilencio, { aliases: ['modosilencio'] });
  def('autoreacao', 'grupo', 'Reações automáticas por palavra', '!autoreacao add bom dia ☀️', c.autoreacao, { aliases: ['autoreação', 'reacaoauto'] });
  def('contagemregressiva', 'lazer', 'Contagem regressiva para datas do grupo', '!contagemregressiva 25/12 Natal', c.contagemregressiva, { aliases: ['contagem', 'countdown'] });
  def('sugestao', 'lazer', 'Sugestões da comunidade com votos', '!sugestao sua ideia', c.sugestao, { aliases: ['sugestão', 'sugestoes', 'ideia', 'ideias'] });
  def('evento', 'lazer', 'Eventos do grupo com confirmação de presença', '!evento criar 20/12 20:00 Nome | local', c.evento, { aliases: ['eventosgrupo'] });
  def('vou', 'lazer', 'Confirmar presença em um evento', '!vou N', c.vou, { aliases: ['confirmarpresenca', 'presenca'] });
  def('talvez', 'lazer', 'Talvez vá a um evento', '!talvez N', c.talvez);
  def('naovou', 'lazer', 'Avisar que não vai a um evento', '!naovou N', c.naovou, { aliases: ['nãovou'] });
  def('resultado', 'lazer', 'Resultado de eventos e competições', '!resultado N texto', c.resultado, { aliases: ['resultados'] });
  def('agendagrupo', 'grupo', 'Agenda do grupo: eventos, contagens, mensagens programadas e horários', '!agendagrupo', c.agendagrupo, { aliases: ['agenda', 'agendadogrupo'] });
}

module.exports = { createRoutineStore, createRoutines, createRoutineCommands, registerRoutineCommands, routines, routineStore, resting, paused, confirmed, inWindow, remaining, LIMITS };
