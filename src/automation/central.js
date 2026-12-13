'use strict';
// ⚙️ Fase F do LOBO-BOT Evolution, seção 11: central de automações.
//
// Aprimora o que já existe em vez de criar sistemas paralelos:
//  • !avisoprogramado e !contagemregressiva são itens do agendador central (o mesmo do !lembrete e do !agendar):
//    sobrevivem a reinícios, aparecem no !agendamentos e são cancelados com !desagendar.
//  • !autoreacao é um tipo novo de regra do !respostas (mesma tabela, mesmo cooldown, mesma ativação AutoResposta).
//  • !horariosilencio e a pausa geral (!automacoes pausar) valem para o que o bot manda sozinho no grupo: mensagens
//    repetidas, avisos programados, contagens, lembretes de evento, autorespostas, autoreações, parabéns automático e
//    falas espontâneas do Lobo Vivo. NÃO valem para comandos, respostas a quem chama o bot, lembretes pessoais,
//    a agenda de abrir/fechar (!agendargrupo) nem a moderação: segurança nunca pausa.
//  • !agendagrupo junta numa tela só o que está marcado no grupo.
// Ações de admin vão para o histórico da Fase C (!historicoadm).
const { card, command } = require('../ui/text');

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 86_400_000;
const BRT_OFFSET = -3 * HOUR; // o Brasil não tem horário de verão desde 2019 (mesma regra do agendador central)
const FOREVER = 8_640_000_000_000_000; // pausa "até alguém retomar"
const LIMITS = Object.freeze({ maxPause: 30 * DAY, reactionsPerChat: 20, titleMax: 80, countdownAhead: 366 * DAY, reactionCooldown: 10_000 });
const REPEAT_WORDS = new Set(['diario', 'diaria', 'todo-dia', 'todos', 'domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado']);
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const short = (text, size = 60) => { const value = String(text ?? '').replace(/\s+/g, ' ').trim(); return value.length > size ? value.slice(0, size - 1) + '…' : value; };

function parseClock(value) {
  const m = /^(\d{1,2})(?:[:h](\d{2}))?h?$/.exec(fold(value));
  if (!m || Number(m[1]) > 23 || Number(m[2] || 0) > 59) return null;
  return `${m[1].padStart(2, '0')}:${(m[2] || '00').padStart(2, '0')}`;
}
const minutesOf = hhmm => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** Fim (ms) da janela de silêncio em que `at` está, ou null. A janela pode atravessar a meia-noite (23:00 → 07:00). */
function quietUntil(start, end, at) {
  if (!start || !end || start === end) return null;
  const dayStart = at - ((((at + BRT_OFFSET) % DAY) + DAY) % DAY);
  const m = Math.floor((at - dayStart) / MINUTE), s = minutesOf(start), e = minutesOf(end);
  if (s < e) return m >= s && m < e ? dayStart + e * MINUTE : null;
  if (m >= s) return dayStart + DAY + e * MINUTE;
  return m < e ? dayStart + e * MINUTE : null;
}

/** "30m", "2h", "1d", "1h30m" → ms. */
function parseDuration(value) {
  const m = /^(?:(\d{1,2})d)?(?:(\d{1,3})h)?(?:(\d{1,4})(?:m|min))?$/.exec(fold(value));
  if (!m || !(m[1] || m[2] || m[3])) return null;
  const ms = ((Number(m[1] || 0) * 24 + Number(m[2] || 0)) * 60 + Number(m[3] || 0)) * MINUTE;
  return ms > 0 ? ms : null;
}

function createAutomationStore(db, { now = Date.now } = {}) {
  const sql = text => db.prepare(text);
  const EMPTY = { quiet_start: null, quiet_end: null, paused_until: 0, updated_by: null, updated_at: null };
  const get = chat => ({ ...EMPTY, ...(sql('SELECT quiet_start,quiet_end,paused_until,updated_by,updated_at FROM automation_settings WHERE chat_jid=?').get(chat) || {}) });
  function set(chat, changes, by) {
    const next = { ...get(chat), ...changes };
    sql(`INSERT INTO automation_settings(chat_jid,quiet_start,quiet_end,paused_until,updated_by,updated_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(chat_jid) DO UPDATE SET quiet_start=excluded.quiet_start,quiet_end=excluded.quiet_end,
        paused_until=excluded.paused_until,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
      .run(chat, next.quiet_start, next.quiet_end, Math.max(0, Number(next.paused_until) || 0), by ? String(by) : null, now());
    return get(chat);
  }
  return { get, set };
}

function createAutomations({ store, now = Date.now } = {}) {
  function state(chat, at = now()) {
    const s = store.get(chat), pausedUntil = Number(s.paused_until) || 0;
    const until = quietUntil(s.quiet_start, s.quiet_end, at);
    return { ...s, paused: pausedUntil > at, pausedUntil: pausedUntil > at ? pausedUntil : 0, forever: pausedUntil >= FOREVER, quiet: until !== null, quietUntil: until || 0 };
  }
  /** Para o agendador: null (pode enviar), { reason: 'pausa', until } ou { reason: 'silencio', until }. Só grupos. */
  function gate(chat, at = now()) {
    if (!String(chat || '').endsWith('@g.us')) return null;
    const s = state(chat, at);
    if (s.paused) return { reason: 'pausa', until: s.pausedUntil };
    if (s.quiet) return { reason: 'silencio', until: s.quietUntil };
    return null;
  }
  return { state, gate, silenced: (chat, at = now()) => gate(chat, at) !== null, store };
}

function createAutomationCommands({ automations, scheduler = () => require('../scheduler/service').scheduler(),
  responses = () => require('./responses').createResponses(require('../utils/database')),
  manager = () => require('../activations/manager').manager,
  history = () => require('../moderation/gestao').gestaoStore(),
  agenda = (chat, from, to) => require('../persona/comunidade').upcomingEvents(chat, from, to),
  management = chat => require('../moderation/gestao').gestaoStore().settings(chat),
  resolveActor = (...a) => require('../activations/access').resolveActor(...a), now = Date.now } = {}) {
  const svc = () => require('../scheduler/service');
  const { LEVELS } = require('../middlewares/permissions');
  const pre = ctx => ctx.PREFIX || '!';
  const argText = ctx => String(ctx.argText ?? (ctx.args || []).join(' ')).trim();
  const reply = (sock, ctx, text) => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  const denied = (sock, ctx) => reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo podem fazer isso._');
  const log = (ctx, action, details) => { try { history().log(ctx.jid, { actor: ctx.sender, action, details }); } catch { /* histórico é auxiliar */ } };
  const enabled = (chat, feature) => { try { return manager().isEnabled(chat, feature); } catch { return false; } };
  async function creator(sock, ctx) { try { const actor = await resolveActor(sock, ctx); return actor?.phone || ctx.sender; } catch { return ctx.sender; } }
  const when = ms => ms >= FOREVER ? 'até alguém retomar' : `até ${svc().brt(ms)}`;
  const silenceNote = (chat, at) => {
    const hold = automations.gate(chat, at);
    if (!hold) return null;
    return hold.reason === 'silencio' ? `⚠️ _Esse horário cai no horário de silêncio: sai às ${svc().brt(hold.until).split(' ')[1]}._` : '⚠️ _As automações estão pausadas neste grupo._';
  };

  // ── !avisoprogramado ──
  async function avisoprogramado(sock, ctx) {
    const p = pre(ctx), input = argText(ctx), { brt, describeCron, describe } = svc();
    const usage = [command(p + 'avisoprogramado 25/12 20:00 Feliz Natal, alcateia!'), command(p + 'avisoprogramado às 18:00 Reunião hoje'),
      command(p + 'avisoprogramado 2h O torneio vai começar'), `${command(p + 'avisoprogramado segunda 20:00 Reunião semanal')} _(repete)_`];
    if (!input) {
      const items = scheduler().list(ctx.jid).filter(item => item.variant === 'aviso' || (item.kind === 'mensagem' && !item.variant));
      return reply(sock, ctx, card('📢 AVISOS PROGRAMADOS', [
        items.length ? items.map(item => `#${item.id} ${item.kind === 'mensagem' ? '🔁 ' + describeCron(item.cron_expr) : '🗓️ ' + brt(item.next)}\n   _${short(describe(item).replace(/^📢 /, ''))}_`).join('\n') : '_Nenhum aviso programado neste grupo._',
        usage.join('\n')], { tip: `_Admins criam. Horário de Brasília. Cancelar: ${p}desagendar número._`, formatNumbers: false }));
    }
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const createdBy = await creator(sock, ctx);
    try {
      const first = fold(input.split(/\s+/)[0]).replace(/-feira$/, '');
      if (REPEAT_WORDS.has(first) || /^["“”']/.test(input)) {
        const { cron, text } = svc().parseRepeat(input);
        const item = scheduler().add({ chat: ctx.jid, kind: 'mensagem', cron, text, createdBy });
        log(ctx, 'AVISO_PROGRAMADO', `#${item.id} ${describeCron(item.cron_expr)}`);
        return reply(sock, ctx, card('📢 AVISO PROGRAMADO', [`🔁 *Repete:* ${describeCron(item.cron_expr)}`, `⏭️ *Próximo:* ${brt(item.next)}`, `💬 ${short(item.payload, 200)}`, `🆔 *Número:* #${item.id}`, silenceNote(ctx.jid, item.next)].filter(Boolean),
          { tip: `❌ Cancelar: ${command(p + 'desagendar ' + item.id)}`, formatNumbers: false }));
      }
      const { at, text } = svc().parseReminder(input);
      const item = scheduler().add({ chat: ctx.jid, kind: 'lembrete', variant: 'aviso', at, text, createdBy });
      log(ctx, 'AVISO_PROGRAMADO', `#${item.id} ${brt(item.run_at)}`);
      return reply(sock, ctx, card('📢 AVISO PROGRAMADO', [`🗓️ *Quando:* ${brt(item.run_at)}`, `💬 ${short(item.payload, 200)}`, `🆔 *Número:* #${item.id}`, silenceNote(ctx.jid, item.run_at)].filter(Boolean),
        { tip: `❌ Cancelar: ${command(p + 'desagendar ' + item.id)}`, formatNumbers: false }));
    } catch (error) {
      if (!error?.code?.startsWith('SCHEDULE_')) throw error;
      return reply(sock, ctx, card('📢 AVISO PROGRAMADO', [`❌ ${error.message}`, usage.join('\n')], { formatNumbers: false }));
    }
  }

  // ── !contagemregressiva ──
  async function contagemregressiva(sock, ctx) {
    const p = pre(ctx), input = argText(ctx), { countdownLine, brt, brtDayStart } = svc();
    const usage = `${command(p + 'contagemregressiva 25/12 Natal da alcateia')}\n${command(p + 'contagemregressiva 10/02/2027 Aniversário do grupo')}`;
    if (!input || ['lista', 'ver', 'listar'].includes(fold(input))) {
      const items = scheduler().list(ctx.jid).filter(item => item.variant === 'contagem');
      const lines = items.map(item => { let d = {}; try { d = JSON.parse(item.payload); } catch { /* item antigo */ } return `#${item.id} ${countdownLine(d.text, d.target, now())} _(${brt(Number(d.target)).split(' ')[0]})_`; });
      return reply(sock, ctx, card('⏳ CONTAGEM REGRESSIVA', [lines.length ? lines.join('\n') : '_Nenhuma contagem neste grupo._', usage],
        { tip: `_Admins criam. Todo dia às 09:00 o Lobo lembra quanto falta; no dia, comemora e encerra. Cancelar: ${p}desagendar número._`, formatNumbers: false }));
    }
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const words = input.split(/\s+/);
    if (!/^\d{1,2}\/\d{1,2}(?:\/(?:\d{2}|\d{4}))?$/.test(words[0])) return reply(sock, ctx, `❌ Comece pela data: ${usage}`);
    try {
      // 23:59 só para achar o dia: "hoje" continua sendo hoje (e é recusado), em vez de pular para o ano que vem.
      const { at } = svc().parseReminder(words[0] + ' 23:59 x');
      const title = short(words.slice(1).join(' '), LIMITS.titleMax);
      if (!title) return reply(sock, ctx, `❌ Diga para quê é a contagem: ${usage}`);
      if (brtDayStart(at) <= brtDayStart(now())) return reply(sock, ctx, '❌ A data precisa ser a partir de amanhã.');
      if (at - now() > LIMITS.countdownAhead) return reply(sock, ctx, '❌ A contagem pode ser para até um ano à frente.');
      const item = scheduler().add({ chat: ctx.jid, kind: 'mensagem', variant: 'contagem', cron: '0 9 * * *', text: title, extra: { target: at }, createdBy: await creator(sock, ctx) });
      log(ctx, 'CONTAGEM_CRIADA', `#${item.id} ${brt(at).split(' ')[0]} ${title}`);
      return reply(sock, ctx, card('⏳ CONTAGEM CRIADA', [countdownLine(title, at, now()), `📆 *Data:* ${brt(at).split(' ')[0]}`, `🔔 *Aviso diário:* 09:00 (Brasília), a partir de ${brt(item.next)}`, `🆔 *Número:* #${item.id}`],
        { tip: `❌ Cancelar: ${command(p + 'desagendar ' + item.id)}`, formatNumbers: false }));
    } catch (error) {
      if (!error?.code?.startsWith('SCHEDULE_')) throw error;
      return reply(sock, ctx, `❌ ${error.message}\n${usage}`);
    }
  }

  // ── !horariosilencio ──
  async function horariosilencio(sock, ctx) {
    const p = pre(ctx), words = argText(ctx).split(/\s+/).filter(Boolean), s = automations.state(ctx.jid);
    const affects = '_Em silêncio, nada sai sozinho: mensagens repetidas, avisos, contagens, autorespostas, autoreações, parabéns automático e falas espontâneas do Lobo Vivo. Avisos marcados para uma vez saem quando o silêncio acaba. Comandos, lembretes pessoais, a agenda de abrir/fechar e a moderação continuam._';
    if (!words.length) {
      const current = s.quiet_start ? `🌙 *Silêncio:* das ${s.quiet_start} às ${s.quiet_end} (Brasília)${s.quiet ? `\n🤫 _Agora em silêncio, até ${svc().brt(s.quietUntil).split(' ')[1]}._` : ''}` : '🌙 *Silêncio:* não definido';
      return reply(sock, ctx, card('🌙 HORÁRIO DE SILÊNCIO', [current, affects, `${command(p + 'horariosilencio 23:00 07:00')} • ${command(p + 'horariosilencio off')}`], { formatNumbers: false }));
    }
    if (!isAdmin(ctx)) return denied(sock, ctx);
    if (['off', 'desligar', 'remover', 'cancelar'].includes(fold(words[0]))) {
      automations.store.set(ctx.jid, { quiet_start: null, quiet_end: null }, ctx.sender);
      log(ctx, 'SILENCIO_REMOVIDO');
      return reply(sock, ctx, '🌙 *Horário de silêncio removido.* _As automações voltam a sair em qualquer horário._');
    }
    const clocks = words.map(parseClock).filter(Boolean);
    if (clocks.length !== 2 || clocks[0] === clocks[1]) return reply(sock, ctx, `❌ Use ${command(p + 'horariosilencio 23:00 07:00')} (início e fim diferentes).`);
    const saved = automations.store.set(ctx.jid, { quiet_start: clocks[0], quiet_end: clocks[1] }, ctx.sender);
    log(ctx, 'SILENCIO_DEFINIDO', `${saved.quiet_start}-${saved.quiet_end}`);
    return reply(sock, ctx, card('🌙 HORÁRIO DE SILÊNCIO', [`✅ *Todo dia, das ${saved.quiet_start} às ${saved.quiet_end}* (Brasília).`, affects], { formatNumbers: false }));
  }

  // ── !autoreacao ──
  async function autoreacao(sock, ctx) {
    const p = pre(ctx), args = ctx.args || [], action = fold(args[0]) || 'lista', service = responses();
    const rules = () => service.list(ctx.jid).filter(rule => rule.response_type === 'reaction');
    const off = enabled(ctx.jid, 'autoresposta') ? null : `⚠️ _A ativação AutoResposta está desligada neste grupo, então nenhuma reação sai. Ligue com ${command(p + 'ativar autoresposta')}._`;
    const usage = `${command(p + 'autoreacao add bom dia | 🌞')}\n${command(p + 'autoreacao del 3')} • ${command(p + 'autoreacao off 3')} • ${command(p + 'autoreacao on 3')}`;
    if (['lista', 'list', 'ver'].includes(action)) {
      const list = rules();
      return reply(sock, ctx, card('😀 AUTOREAÇÕES', [list.length ? list.map(rule => `#${rule.id} ${rule.enabled ? '🟢' : '🔴'} “${short(rule.trigger, 40)}” → ${rule.content}`).join('\n') : '_Nenhuma autoreação neste grupo._', usage, off].filter(Boolean),
        { tip: '_O bot reage com o emoji quando a mensagem contém o gatilho (no máximo uma reação por mensagem, com intervalo de 10 s por regra)._', formatNumbers: false }));
    }
    if (!isAdmin(ctx)) return denied(sock, ctx);
    if (['add', 'adicionar', 'criar'].includes(action)) {
      const rest = args.slice(1).join(' ').trim();
      let [trigger, emoji] = rest.includes('|') ? rest.split(/\s*\|\s*/) : [rest.split(/\s+/).slice(0, -1).join(' '), rest.split(/\s+/).at(-1)];
      trigger = String(trigger || '').trim(); emoji = String(emoji || '').trim();
      if (trigger.length < 2) return reply(sock, ctx, `❌ O gatilho precisa de pelo menos 2 letras.\n${usage}`);
      if (!require('./responses').isEmoji(emoji)) return reply(sock, ctx, `❌ Use um único emoji como reação.\n${usage}`);
      if (rules().length >= LIMITS.reactionsPerChat) return reply(sock, ctx, `❌ Este grupo já tem ${LIMITS.reactionsPerChat} autoreações. Apague alguma com ${command(p + 'autoreacao del número')}.`);
      try {
        const id = service.add(ctx.jid, { mode: 'contains', trigger, type: 'reaction', content: emoji, cooldown: LIMITS.reactionCooldown, chance: 1 });
        log(ctx, 'AUTOREACAO_CRIADA', `#${id} ${short(trigger, 40)} ${emoji}`);
        return reply(sock, ctx, [`✅ *Autoreação #${id} criada:* “${short(trigger, 40)}” → ${emoji}`, off].filter(Boolean).join('\n'));
      } catch (error) { return reply(sock, ctx, `❌ ${error.message}`); }
    }
    if (['del', 'apagar', 'remover', 'on', 'off'].includes(action)) {
      const id = Number(String(args[1] || '').replace(/^#/, ''));
      if (!rules().some(rule => rule.id === id)) return reply(sock, ctx, `❌ Não achei essa autoreação neste grupo. Veja os números com ${command(p + 'autoreacao')}.`);
      if (action === 'on' || action === 'off') service.toggle(ctx.jid, id, action === 'on'); else service.remove(ctx.jid, id);
      log(ctx, 'AUTOREACAO_' + (action === 'on' ? 'LIGADA' : action === 'off' ? 'DESLIGADA' : 'APAGADA'), `#${id}`);
      return reply(sock, ctx, `✅ *Autoreação #${id} ${action === 'on' ? 'ligada' : action === 'off' ? 'desligada' : 'apagada'}.*`);
    }
    return reply(sock, ctx, usage);
  }

  // ── !automacoes (situação e pausa geral) ──
  async function automacoes(sock, ctx) {
    const p = pre(ctx), args = (ctx.args || []).map(fold), action = args[0] || '';
    if (['pausar', 'pausa', 'parar'].includes(action)) {
      if (!isAdmin(ctx)) return denied(sock, ctx);
      const duration = args[1] ? parseDuration(args[1]) : null;
      if (args[1] && !duration) return reply(sock, ctx, `❌ Tempo inválido. Use ${command(p + 'automacoes pausar 2h')} (m, h ou d) ou sem tempo para pausar até retomar.`);
      if (duration > LIMITS.maxPause) return reply(sock, ctx, '❌ A pausa com prazo pode ser de até 30 dias. Sem prazo, use só !automacoes pausar.');
      const until = duration ? now() + duration : FOREVER;
      automations.store.set(ctx.jid, { paused_until: until }, ctx.sender);
      log(ctx, 'AUTOMACOES_PAUSADAS', when(until));
      return reply(sock, ctx, `⏸️ *Automações pausadas ${when(until)}.*\n_Nada sai sozinho no grupo. Comandos, lembretes pessoais, a agenda de abrir/fechar e a moderação continuam. Retomar: ${command(p + 'automacoes retomar')}._`);
    }
    if (['retomar', 'voltar', 'continuar', 'despausar'].includes(action)) {
      if (!isAdmin(ctx)) return denied(sock, ctx);
      automations.store.set(ctx.jid, { paused_until: 0 }, ctx.sender);
      log(ctx, 'AUTOMACOES_RETOMADAS');
      return reply(sock, ctx, '▶️ *Automações retomadas.* _O que repete volta no próximo horário._');
    }
    const s = automations.state(ctx.jid), items = scheduler().list(ctx.jid), count = test => items.filter(test).length;
    let smart = [];
    try { smart = responses().list(ctx.jid).filter(rule => rule.enabled); } catch { /* sem tabela */ }
    const yes = on => (on ? '🟢 ligado' : '🔴 desligado');
    return reply(sock, ctx, card('⚙️ AUTOMAÇÕES DO GRUPO', [
      [`⏸️ *Pausa geral:* ${s.paused ? when(s.pausedUntil) : 'não'}`,
        `🌙 *Horário de silêncio:* ${s.quiet_start ? `${s.quiet_start}–${s.quiet_end}${s.quiet ? ' (agora em silêncio)' : ''}` : 'não definido'}`].join('\n'),
      [`🔁 *Mensagens repetidas:* ${count(i => i.kind === 'mensagem' && !i.variant)}`, `📢 *Avisos programados:* ${count(i => i.variant === 'aviso')}`,
        `⏳ *Contagens regressivas:* ${count(i => i.variant === 'contagem')}`, `📅 *Lembretes de evento:* ${count(i => i.variant === 'evento')}`].join('\n'),
      [`🤖 *Autorespostas:* ${smart.filter(r => r.response_type !== 'reaction').length} • 😀 *Autoreações:* ${smart.filter(r => r.response_type === 'reaction').length} (AutoResposta ${yes(enabled(ctx.jid, 'autoresposta'))})`,
        `🎂 *Parabéns automático:* ${yes(enabled(ctx.jid, 'aniversarioauto'))}`, `🐺 *Lobo Vivo:* ${yes(enabled(ctx.jid, 'lobovivo'))}`].join('\n'),
      `${command(p + 'automacoes pausar [2h]')} • ${command(p + 'automacoes retomar')} • ${command(p + 'horariosilencio')} • ${command(p + 'agendagrupo')}`,
    ], { tip: '_Pausa e silêncio não param comandos, lembretes pessoais, a agenda de abrir/fechar nem a moderação._', formatNumbers: false }));
  }

  // ── !agendagrupo (visão única) ──
  async function agendagrupo(sock, ctx) {
    const p = pre(ctx), at = now(), horizon = at + 30 * DAY, { brt, describe, describeCron } = svc();
    const entries = [];
    let personal = 0;
    for (const item of scheduler().list(ctx.jid)) {
      if (item.kind === 'lembrete' && !item.variant) { personal++; continue; }
      if (item.next > horizon) continue;
      const repeat = item.kind === 'mensagem' && item.variant !== 'contagem' ? ` _(🔁 ${describeCron(item.cron_expr)})_` : '';
      entries.push({ at: item.next, text: `${brt(item.next)} • ${short(describe(item), 50)}${repeat} #${item.id}` });
    }
    try { for (const event of agenda(ctx.jid, at, horizon)) entries.push({ at: event.starts_at, text: `${brt(event.starts_at)} • 🗓️ ${short(event.title, 40)} — ${event.going} confirmado(s) _(evento ${event.id})_` }); } catch { /* sem eventos */ }
    entries.sort((a, b) => a.at - b.at);
    const fixed = [];
    try { const m = management(ctx.jid); if (m.open_time || m.close_time) fixed.push(`🔓 *Abre* ${m.open_time || '—'} • 🔒 *Fecha* ${m.close_time || '—'} _(todo dia)_`); } catch { /* sem gestão */ }
    const s = automations.state(ctx.jid);
    if (s.quiet_start) fixed.push(`🌙 *Silêncio* das ${s.quiet_start} às ${s.quiet_end}`);
    if (s.paused) fixed.push(`⏸️ *Automações pausadas* ${when(s.pausedUntil)}`);
    if (personal) fixed.push(`⏰ ${personal} lembrete(s) pessoal(is) _(veja ${p}agendamentos)_`);
    return reply(sock, ctx, card('🗓️ AGENDA DO GRUPO', [
      entries.length ? entries.slice(0, 15).map(e => '▸ ' + e.text).join('\n') + (entries.length > 15 ? `\n_…e mais ${entries.length - 15}._` : '') : '_Nada marcado para os próximos 30 dias._',
      ...(fixed.length ? [fixed.join('\n')] : []),
    ], { tip: `_Criar: ${p}evento • ${p}avisoprogramado • ${p}contagemregressiva • ${p}agendar. Eventos da liga: ${p}calendarioeventos._`, formatNumbers: false }));
  }

  return { avisoprogramado, contagemregressiva, horariosilencio, autoreacao, automacoes, agendagrupo };
}

// ── instância do bot ──
let shared = null;
function automations() {
  if (!shared) shared = createAutomations({ store: createAutomationStore(require('../utils/database').db) });
  return shared;
}

function registerAutomationCommands(r) {
  const c = createAutomationCommands({ automations: automations() });
  const def = (name, category, description, usage, handler, extra = {}) => r({ name, category, description, usage, example: usage, groupOnly: true, handler, ...extra });
  def('avisoprogramado', 'grupo', 'Aviso do grupo numa data e hora (ou repetido)', '!avisoprogramado 25/12 20:00 Feliz Natal!', c.avisoprogramado, { aliases: ['avisoagendado'] });
  def('contagemregressiva', 'grupo', 'Contagem regressiva com aviso diário até a data', '!contagemregressiva 25/12 Natal', c.contagemregressiva, { aliases: ['contagem', 'countdown'] });
  def('horariosilencio', 'grupo', 'Horário em que as automações ficam quietas', '!horariosilencio 23:00 07:00', c.horariosilencio, { aliases: ['horariodesilencio'] });
  def('autoreacao', 'grupo', 'Reagir com emoji a mensagens com um gatilho', '!autoreacao add bom dia | 🌞', c.autoreacao, { aliases: ['autoreacoes', 'autoreação'] });
  def('automacoes', 'grupo', 'Situação das automações e pausa geral', '!automacoes [pausar 2h|retomar]', c.automacoes, { aliases: ['automações', 'automacao'] });
  def('agendagrupo', 'grupo', 'Agenda do grupo: eventos, avisos, contagens e horários', '!agendagrupo', c.agendagrupo, { aliases: ['agenda', 'agendadogrupo'] });
}

module.exports = { createAutomationStore, createAutomations, createAutomationCommands, registerAutomationCommands, automations, quietUntil, parseDuration, parseClock, FOREVER, LIMITS };
