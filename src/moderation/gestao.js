'use strict';
// 🛡️ Fase C do LOBO-BOT Evolution: gerenciamento inteligente (seção 02) e moderação contextual (seção 03).
//
// Aprimora o que já existe em vez de criar sistemas paralelos:
//  • abrir/fechar o grupo passa pelo caminho oficial da LOBO SECURITY (o Anti-Roubo não desfaz);
//  • advertências aprovadas na revisão humana usam o próprio !advertir (limite do grupo e remoção incluídos);
//  • a lista de links liberados é o !linkpermitido (o !listabranca só leva até ele);
//  • o histórico junta o que já é registrado (LOBO SECURITY, ativações, advertências) com as ações novas.
//
// Moderação contextual: regras locais (sem API paga) que sinalizam possíveis golpes, ameaças, assédio, agressões e
// repetição. Ninguém é punido por interpretação: punição só depois de um admin aprovar em !revisarpunicao. O único
// automatismo (modo 4) é apagar mensagens com sinais objetivos de golpe (pedido de código de verificação ou promessa
// de dinheiro com link), sem advertir ninguém.
const { mentionsOf, replyOf, cleanJid, botJids } = require('../fun/core/identity');

const MINUTE = 60_000, DAY = 86_400_000;
const TIME_ZONE = 'America/Sao_Paulo';
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MODES = ['desligada', 'monitoramento', 'alertas para admins', 'alertas com sugestão de ação', 'automação de regras objetivas'];
const KINDS = { golpe: '🎣 Possível golpe', ameaca: '🚨 Ameaça', assedio: '🚫 Possível assédio', conflito: '⚔️ Conflito/agressão', insistencia: '🔁 Insistência com a mesma pessoa', repeticao: '♻️ Mensagem repetida' };

// ── análise (pura, testável) ──
const RULES = {
  code: /\b(codigo|cod)\b.{0,30}\b(verificacao|confirmacao|ativacao|seis digitos|6 digitos|que chegou|que te mandaram|do whats)|\b(me |pode me )?(passa|manda|envia|fala)\b.{0,15}\b(o )?(codigo|cod)\b/,
  money: /\b(renda extra|ganhe (ate )?r?\$?\s?\d|lucro garantido|investimento garantido|retorno garantido|dobr(e|ar|o) (o )?seu dinheiro|trabalhe de casa e ganhe|ganhar dinheiro facil|pix premiado|emprestimo aprovado)\b/,
  prize: /\b(voce (foi )?(sorteado|sorteada|ganhou)|parabens,? voce ganhou|resgate (seu|o) premio|premio (te )?esperando)\b/,
  pixUrgent: /\b(pix|deposito|transferencia)\b.{0,40}\b(urgente|agora|rapido|hoje|emprestad|me ajuda)\b/,
  link: /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|xyz|top|site|online|link|ly|me|br)\b)/,
  shortener: /\b(bit\.ly|tinyurl|cutt\.ly|is\.gd|t\.co|encurtador|rebrand\.ly)\b/,
  threat: /\b(vou te (matar|pegar|bater|quebrar|furar)|te pego (la )?fora|sei onde (voce|vc) mora|vai morrer|vou acabar com (voce|vc|sua vida))\b/,
  harassment: /\b(manda (uma )?(nude|nudes|foto pelada|foto sem roupa)|nude|gostos[ao]|delicia|safad[ao])\b/,
  insult: /\b(idiota|imbecil|otari[oa]|lixo|burr[oa]|babaca|vagabund[oa]|desgracad[oa]|arrombad[oa]|filho da puta|fdp|vai se f(uder|oder)|cala a boca|retardad[oa]|escrot[oa]|nojent[oa])\b/,
  laugh: /(k{3,}|\brs+\b|haha+|😂|🤣|😆|brincadeira|zoeira|to zoando|tô zoando)/,
};
function analyze(text, { directed = false } = {}) {
  const t = fold(text), signals = [];
  if (!t.trim()) return signals;
  if (RULES.code.test(t)) signals.push({ kind: 'golpe', severity: 3, objective: true, reason: 'Pede código de verificação/confirmação (golpe comum de clonagem de WhatsApp).' });
  else if ((RULES.money.test(t) || RULES.prize.test(t)) && (RULES.link.test(t) || RULES.shortener.test(t)))
    signals.push({ kind: 'golpe', severity: 3, objective: true, reason: 'Promessa de dinheiro ou prêmio junto com link.' });
  else if (RULES.money.test(t) || RULES.prize.test(t)) signals.push({ kind: 'golpe', severity: 2, reason: 'Promessa de dinheiro fácil ou prêmio.' });
  else if (RULES.pixUrgent.test(t)) signals.push({ kind: 'golpe', severity: 2, reason: 'Pedido de dinheiro com urgência.' });
  if (RULES.threat.test(t)) signals.push({ kind: 'ameaca', severity: 3, reason: 'Frase de ameaça.' });
  if (directed && RULES.harassment.test(t)) signals.push({ kind: 'assedio', severity: 2, reason: 'Conteúdo de cunho sexual dirigido a alguém.' });
  if (RULES.insult.test(t)) {
    const joking = RULES.laugh.test(t);
    if (directed && !joking) signals.push({ kind: 'conflito', severity: 2, reason: 'Xingamento dirigido a alguém (marcação ou resposta).' });
    else if (!joking) signals.push({ kind: 'conflito', severity: 1, reason: 'Xingamento na conversa.' });
    // Com risada e sem marcar ninguém, é tratado como brincadeira: nenhum sinal.
  }
  return signals;
}

const SUGGESTIONS = {
  golpe: ['Avise o grupo para não clicar nem passar códigos.', 'Apague a mensagem e avise o grupo; considere !advertir.', 'Apague a mensagem, avise o grupo e considere !advertir ou remover se for conta invasora.'],
  ameaca: ['Converse no privado.', 'Peça calma e considere !advertir.', 'Ameaça séria: considere !advertir e, se repetir, remover. Em risco real, procure as autoridades.'],
  assedio: ['Lembre as regras do grupo.', 'Converse com quem enviou e considere !advertir; pergunte à pessoa citada se está tudo bem.', 'Considere !advertir ou remover.'],
  conflito: ['Peça calma ou lembre as !regras.', 'Peça calma e considere !advertir se continuar.', 'Considere !advertir.'],
  insistencia: ['Pergunte à pessoa citada se está tudo bem.', 'Peça para parar e considere !advertir.', 'Considere !advertir.'],
  repeticao: ['Lembre as !regras.', 'Considere ligar o !antispam.', 'Considere !advertir.'],
};

// ── banco ──
function createGestaoStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const safe = fn => { try { return fn(); } catch { return []; } };
  const settings = chat => ({ moderation_mode: 0, open_time: null, close_time: null, last_open_day: null, last_close_day: null, warn_expiry_days: 0, emergency: 0, emergency_state: null,
    ...(sql('SELECT * FROM group_management WHERE chat_jid=?').get(chat) || {}) });
  const KEYS = new Set(['moderation_mode', 'open_time', 'close_time', 'last_open_day', 'last_close_day', 'warn_expiry_days', 'emergency', 'emergency_state']);
  function set(chat, changes, by) {
    const entries = Object.entries(changes).filter(([key]) => KEYS.has(key));
    sql('INSERT OR IGNORE INTO group_management(chat_jid) VALUES(?)').run(chat);
    if (entries.length) sql(`UPDATE group_management SET ${entries.map(([key]) => key + '=?').join(',')},updated_by=?,updated_at=? WHERE chat_jid=?`)
      .run(...entries.map(([, value]) => (typeof value === 'boolean' ? Number(value) : value)), by || null, now(), chat);
    return settings(chat);
  }
  return {
    settings, set,
    rules: chat => sql('SELECT text,updated_by AS by,updated_at AS at FROM group_rules WHERE chat_jid=?').get(chat) || null,
    setRules: (chat, text, by) => (text
      ? sql('INSERT INTO group_rules(chat_jid,text,updated_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(chat_jid) DO UPDATE SET text=excluded.text,updated_by=excluded.updated_by,updated_at=excluded.updated_at').run(chat, text, by || null, now())
      : sql('DELETE FROM group_rules WHERE chat_jid=?').run(chat)),
    log: (chat, { actor = null, action, target = null, details = null }) => sql('INSERT INTO admin_actions(chat_jid,actor,action,target,details,at) VALUES(?,?,?,?,?,?)').run(chat, actor, action, target, details ? String(details).slice(0, 300) : null, now()),
    actions: (chat, since = 0) => sql('SELECT actor,action,target,details,at FROM admin_actions WHERE chat_jid=? AND at>=? ORDER BY at DESC,id DESC LIMIT 200').all(chat, since),
    addSignal: (chat, s) => sql('INSERT INTO moderation_signals(chat_jid,sender,target,kind,severity,reason,excerpt,message_id,status,at) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(chat, s.sender, s.target || null, s.kind, s.severity, s.reason, s.excerpt || null, s.messageId || null, s.status || 'pendente', now()).lastInsertRowid,
    signal: (chat, id) => sql('SELECT * FROM moderation_signals WHERE chat_jid=? AND id=?').get(chat, id) || null,
    pending: chat => sql("SELECT * FROM moderation_signals WHERE chat_jid=? AND status='pendente' ORDER BY id DESC LIMIT 10").all(chat),
    review: (chat, id, status, by) => sql("UPDATE moderation_signals SET status=?,reviewed_by=?,reviewed_at=? WHERE chat_jid=? AND id=? AND status='pendente'").run(status, by || null, now(), chat, id).changes > 0,
    ignoredRecently: (chat, sender, kind) => sql("SELECT count(*) AS n FROM moderation_signals WHERE chat_jid=? AND sender=? AND kind=? AND status='ignorado' AND at>=?").get(chat, sender, kind, now() - 30 * DAY).n,
    signalsSince: (chat, since) => sql('SELECT kind,status,count(*) AS n FROM moderation_signals WHERE chat_jid=? AND at>=? GROUP BY kind,status').all(chat, since),
    purge: () => { sql('UPDATE moderation_signals SET excerpt=NULL WHERE excerpt IS NOT NULL AND at<?').run(now() - 7 * DAY); sql('DELETE FROM moderation_signals WHERE at<?').run(now() - 30 * DAY); sql('DELETE FROM admin_actions WHERE at<?').run(now() - 180 * DAY); },
    // Fontes que já existem no bot: entram no histórico e no relatório sem duplicar registro.
    securityAudit: (chat, since) => safe(() => sql('SELECT actor_jid AS actor,action,target_jid AS target,result AS details,created_at AS at FROM group_audit_log WHERE group_id=? AND created_at>=? ORDER BY id DESC LIMIT 100').all(chat, since)),
    activationAudit: (chat, since) => safe(() => sql("SELECT actor,feature,new_state,CAST(strftime('%s',created_at) AS INTEGER)*1000 AS at FROM activation_audit WHERE group_jid=? AND CAST(strftime('%s',created_at) AS INTEGER)*1000>=? ORDER BY id DESC LIMIT 100").all(chat, since)
      .map(row => ({ actor: row.actor, action: 'ATIVACAO', target: null, details: `${row.feature} → ${row.new_state}`, at: row.at }))),
    warningEvents: (chat, since) => safe(() => sql("SELECT actor,user_jid AS target,reason,CAST(strftime('%s',created_at) AS INTEGER)*1000 AS at FROM group_warning_events WHERE group_jid=? AND CAST(strftime('%s',created_at) AS INTEGER)*1000>=? ORDER BY id DESC LIMIT 100").all(chat, since)
      .map(row => ({ actor: row.actor, action: row.reason === 'UNWARN' ? 'DESADVERTENCIA' : row.reason === 'RESET' ? 'ADVERTENCIAS_ZERADAS' : 'ADVERTENCIA', target: row.target, details: ['UNWARN', 'RESET'].includes(row.reason) ? null : row.reason, at: row.at }))),
    warnedUsers: chat => safe(() => sql("SELECT w.user_jid AS user, (SELECT max(CAST(strftime('%s',e.created_at) AS INTEGER)*1000) FROM group_warning_events e WHERE e.group_jid=w.group_jid AND e.user_jid=w.user_jid AND e.reason NOT IN ('UNWARN','RESET')) AS lastAt FROM group_warnings w WHERE w.group_jid=?").all(chat)),
    expiryGroups: () => sql('SELECT chat_jid AS chat,warn_expiry_days AS days FROM group_management WHERE warn_expiry_days>0').all(),
    scheduledGroups: () => sql('SELECT * FROM group_management WHERE (open_time IS NOT NULL OR close_time IS NOT NULL) AND emergency=0').all(),
    activity: (chat, since) => { try { return sql("SELECT count(*) AS active FROM activity_log WHERE group_id=? AND last_message>=datetime(?/1000,'unixepoch')").get(chat, since); } catch { return null; } },
  };
}

// ── motor: moderação contextual, agenda e expiração ──
function brt(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(ms).filter(x => x.type !== 'literal').map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
function createGestao({ store, enabled = () => true, now = Date.now, security = () => require('../security/groups/service').security(), warnings = () => require('./warnings').getWarningStore(),
  log = () => {}, every = MINUTE, licensed = () => require('../licensing/paid-access').liberado() } = {}) {
  const recent = new Map(); // memória curta por grupo: escalada, insistência e repetição (nada vai para o banco)
  const alerts = new Map();
  let socket = null, timer = null, ticks = 0;
  const windowOf = (chat, key, ms) => { const id = chat + '|' + key; const list = (recent.get(id) || []).filter(at => at > now() - ms); recent.set(id, list); if (recent.size > 5000) recent.delete(recent.keys().next().value); return list; };

  async function observe(sock, msg, { jid, sender, body }) {
    try {
      if (!jid?.endsWith('@g.us') || !body || msg?.key?.fromMe) return null;
      const mode = store.settings(jid).moderation_mode;
      if (!mode || !enabled(jid)) return null;
      const bots = botJids(sock).map(item => item.split('@')[0]);
      const target = mentionsOf(msg).find(item => !bots.includes(item.split('@')[0])) || replyOf(msg) || null;
      const signals = analyze(body, { directed: !!target });
      const me = cleanJid(sender) || sender;
      // Repetição: o mesmo texto 4 vezes em 5 minutos.
      const same = windowOf(jid, me + '|txt|' + fold(body).slice(0, 80), 5 * MINUTE); same.push(now());
      if (same.length === 4) signals.push({ kind: 'repeticao', severity: 1, reason: 'O mesmo texto 4 vezes em 5 minutos.' });
      // Insistência: 6 marcações/respostas à mesma pessoa em 10 minutos.
      if (target) { const list = windowOf(jid, me + '|alvo|' + target, 10 * MINUTE); list.push(now()); if (list.length === 6) signals.push({ kind: 'insistencia', severity: 1, reason: 'Seis marcações ou respostas para a mesma pessoa em 10 minutos.' }); }
      // Escalada: o terceiro sinal da mesma pessoa em 10 minutos sobe a gravidade.
      if (signals.some(s => s.kind === 'conflito')) { const list = windowOf(jid, me + '|conflito', 10 * MINUTE); list.push(now()); if (list.length >= 3) for (const s of signals) if (s.kind === 'conflito') { s.severity = 3; s.reason += ' Repetido 3 vezes em 10 minutos.'; } }
      if (!signals.length) return null;
      const top = signals.sort((a, b) => b.severity - a.severity)[0];
      const id = store.addSignal(jid, { sender: me, target, kind: top.kind, severity: top.severity, reason: signals.map(s => s.reason).join(' '), excerpt: String(body).replace(/\s+/g, ' ').slice(0, 160), messageId: msg?.key?.id });
      let deleted = false;
      if (mode >= 4 && top.objective) {
        try {
          await sock.sendMessage(jid, { delete: msg.key });
          deleted = true;
          store.review(jid, id, 'auto', 'lobo');
          store.log(jid, { actor: 'lobo', action: 'MENSAGEM_APAGADA', target: me, details: top.reason });
          await sock.sendMessage(jid, { text: `🛡️ *Mensagem apagada: possível golpe.*\n_${top.reason}_\n> Nunca passe códigos que chegam por SMS ou WhatsApp e desconfie de dinheiro fácil. Ninguém foi punido; os admins podem revisar em !revisarpunicao._` });
        } catch { /* sem permissão para apagar: fica o alerta */ }
      }
      if (mode >= 2 && !(store.ignoredRecently(jid, me, top.kind) >= 2)) await alertAdmins(sock, jid, { id, me, target, top, signals, mode, deleted });
      return { id, kind: top.kind, severity: top.severity, deleted };
    } catch (error) { log({ code: error?.code || error?.name || 'MODERATION_FAILED' }); return null; }
  }

  // Alerta discreto no privado dos admins (no máximo 3 por grupo a cada 10 minutos; nunca expõe no grupo).
  async function alertAdmins(sock, jid, { id, me, target, top, signals, mode, deleted }) {
    const list = (alerts.get(jid) || []).filter(at => at > now() - 10 * MINUTE);
    if (list.length >= 3) return;
    list.push(now()); alerts.set(jid, list);
    let meta = null; try { meta = await sock.groupMetadata(jid); } catch { return; }
    const bots = botJids(sock).map(item => item.split('@')[0]);
    const admins = (meta?.participants || []).filter(p => p.admin && !bots.includes(String(p.id).split('@')[0].split(':')[0])).map(p => p.id).slice(0, 5);
    const text = [`🛡️ *Moderação contextual — ${meta?.subject || 'grupo'}*`, `${KINDS[top.kind]} (gravidade ${top.severity}/3)`, `👤 @${me.split('@')[0]}${target ? ` → @${target.split('@')[0]}` : ''}`,
      `🔎 *Por quê:* ${signals.map(s => s.reason).join(' ')}`, ...(deleted ? ['🧹 _A mensagem foi apagada automaticamente (regra objetiva)._'] : []),
      ...(mode >= 3 ? [`💡 *Sugestão:* ${SUGGESTIONS[top.kind][top.severity - 1]}`] : []), `📋 Revisar no grupo: *!revisarpunicao* (sinal #${id}). Nada é punido sem aprovação de um admin.`].join('\n');
    for (const admin of admins) { try { await sock.sendMessage(admin, { text, mentions: [me, ...(target ? [target] : [])] }); } catch { /* admin sem conversa possível */ } }
  }

  async function setAnnouncement(sock, jid, closed) {
    const run = () => sock.groupSettingUpdate(jid, closed ? 'announcement' : 'not_announcement');
    try { await security().engine.operation(sock, jid, { action: 'SETTINGS_CHANGE', target: 'announce', value: closed }, run); }
    catch (error) { if (error?.code === 'MODULE_NOT_FOUND') await run(); else throw error; }
  }

  async function tick() {
    if (!socket || !licensed()) return; // sem licença ativa o grupo não abre/fecha sozinho
    ticks++;
    const t = brt(now());
    for (const row of store.scheduledGroups()) {
      if (!enabled(row.chat_jid)) continue;
      for (const [time, last, closed, key, label] of [[row.close_time, row.last_close_day, true, 'last_close_day', 'FECHAMENTO_AGENDADO'], [row.open_time, row.last_open_day, false, 'last_open_day', 'ABERTURA_AGENDADA']]) {
        if (!time || last === t.day || t.time < time) continue;
        // Só age na janela de 10 minutos depois do horário: se o bot estava fora do ar, não abre/fecha horas depois.
        const [h, m] = time.split(':').map(Number), [ch, cm] = t.time.split(':').map(Number);
        if ((ch * 60 + cm) - (h * 60 + m) > 10) { store.set(row.chat_jid, { [key]: t.day }, 'lobo'); continue; }
        try {
          await setAnnouncement(socket, row.chat_jid, closed);
          await socket.sendMessage(row.chat_jid, { text: closed ? `🌙 *Grupo fechado pelo horário programado (${time}).* _Só admins enviam mensagens até a abertura._` : `🌅 *Grupo aberto pelo horário programado (${time}).* _Bom papo, alcateia!_` });
          store.log(row.chat_jid, { actor: 'lobo', action: label, details: time });
        } catch (error) { log({ code: error?.code || 'GROUP_SCHEDULE_FAILED', chat: row.chat_jid }); }
        store.set(row.chat_jid, { [key]: t.day }, 'lobo');
      }
    }
    if (ticks % 60 === 1) { expireWarnings(); try { store.purge(); } catch { /* limpeza na próxima */ } }
  }

  function expireWarnings() {
    let removed = 0;
    for (const { chat, days } of store.expiryGroups()) {
      for (const row of store.warnedUsers(chat)) {
        if (!row.lastAt || row.lastAt > now() - days * DAY) continue;
        try { warnings().reset(chat, row.user, 'lobo:expiracao'); store.log(chat, { actor: 'lobo', action: 'ADVERTENCIAS_EXPIRADAS', target: row.user, details: `${days} dias sem nova advertência` }); removed++; }
        catch (error) { log({ code: error?.code || 'WARN_EXPIRY_FAILED' }); }
      }
    }
    return removed;
  }

  return {
    observe, tick, expireWarnings, setAnnouncement,
    attach(sock) { socket = sock; },
    start() { if (timer) return; timer = setInterval(() => { tick().catch(error => log({ code: error?.code || 'GESTAO_TICK_FAILED' })); }, every); timer.unref?.(); },
    stop() { clearInterval(timer); timer = null; },
  };
}

// ── comandos ──
function createGestaoCommands({ store, engine, manager = () => require('../activations/manager').manager, resolveActor = (...a) => require('../activations/access').resolveActor(...a),
  execute = (...a) => require('../core/commandRegistry').execute(...a), now = Date.now } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const reply = (sock, ctx, text, mentions = []) => sock.sendMessage(ctx.jid, { text, ...(mentions.length ? { mentions } : {}) }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  const denied = (sock, ctx) => reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo podem fazer isso._');
  const word = ctx => fold((ctx.args || [])[0]);
  const handle = jid => (jid ? '@' + String(jid).split('@')[0].split(':')[0] : 'alguém');
  const when = ms => new Date(ms).toLocaleString('pt-BR', { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const yes = value => (value ? '🟢 ligado' : '🔴 desligado');

  async function regras(sock, ctx) {
    const w = word(ctx), p = pre(ctx);
    if (['limpar', 'apagar', 'remover'].includes(w)) {
      if (!isAdmin(ctx)) return denied(sock, ctx);
      store().setRules(ctx.jid, null); store().log(ctx.jid, { actor: ctx.sender, action: 'REGRAS_APAGADAS' });
      return reply(sock, ctx, '🗑️ *Regras apagadas.*');
    }
    const rules = store().rules(ctx.jid);
    if (!rules) return reply(sock, ctx, `📜 *Este grupo ainda não tem regras escritas.*\n_Admins: ${command(p + 'setregras 1. Respeito | 2. Sem spam | 3. Sem golpes')}_`);
    const lines = rules.text.split(/\s*\|\s*|\n/).map(line => line.trim()).filter(Boolean);
    return reply(sock, ctx, card('📜 REGRAS DO GRUPO', lines.map(line => `▸ ${line}`), { tip: `_Atualizadas em ${when(rules.at)}._`, formatNumbers: false }));
  }
  async function setregras(sock, ctx) {
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const text = (ctx.args || []).join(' ').replace(/[*_~`]/g, '').trim().slice(0, 1500);
    if (text.length < 5) return reply(sock, ctx, `✍️ Escreva as regras. Separe com | ou quebra de linha: ${command(pre(ctx) + 'setregras Respeito | Sem spam | Sem golpes')}`);
    store().setRules(ctx.jid, text, ctx.sender); store().log(ctx.jid, { actor: ctx.sender, action: 'REGRAS_ATUALIZADAS' });
    return reply(sock, ctx, `✅ *Regras salvas.* _Todos veem com ${command(pre(ctx) + 'regras')}._`);
  }

  async function historicoadm(sock, ctx) {
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const since = now() - 30 * DAY, s = store();
    const target = mentionsOf(ctx.msg)[0] || null;
    let rows = [...s.actions(ctx.jid, since), ...s.securityAudit(ctx.jid, since), ...s.activationAudit(ctx.jid, since), ...s.warningEvents(ctx.jid, since)];
    if (target) rows = rows.filter(row => [row.actor, row.target].some(value => String(value || '').split('@')[0] === target.split('@')[0]));
    rows.sort((a, b) => b.at - a.at);
    if (!rows.length) return reply(sock, ctx, '🗂️ *Nenhuma ação administrativa registrada nos últimos 30 dias.*');
    const shown = rows.slice(0, 15);
    const mentions = [...new Set(shown.flatMap(row => [row.actor, row.target]).filter(value => /^\d{5,20}(:\d+)?@(s\.whatsapp\.net|lid)$/.test(String(value))))];
    return reply(sock, ctx, card('🗂️ HISTÓRICO ADMINISTRATIVO', shown.map(row => `▸ ${when(row.at)} • *${String(row.action).replace(/_/g, ' ').toLowerCase()}*${row.actor ? ` por ${/@/.test(row.actor) ? handle(row.actor) : row.actor}` : ''}${row.target ? ` → ${handle(row.target)}` : ''}${row.details ? ` _(${String(row.details).slice(0, 60)})_` : ''}`),
      { tip: `_${rows.length} registro(s) em 30 dias${target ? ' para essa pessoa' : ''}. Junta LOBO SECURITY, ativações, advertências e ações dos admins._`, formatNumbers: false }), mentions);
  }

  async function relatoriogrupo(sock, ctx) {
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const days = Math.min(30, Math.max(1, Number((ctx.args || [])[0]) || 7)), since = now() - days * DAY, s = store();
    let meta = null; try { meta = await sock.groupMetadata(ctx.jid); } catch { /* sem metadados */ }
    const members = meta?.participants?.length || 0, admins = meta?.participants?.filter(p => p.admin).length || 0;
    const activity = s.activity(ctx.jid, since) || { active: 0 };
    const share = members ? ` (${Math.round(100 * activity.active / members)}%)` : '';
    const warns = s.warningEvents(ctx.jid, since), actions = s.actions(ctx.jid, since), security = s.securityAudit(ctx.jid, since);
    const signals = s.signalsSince(ctx.jid, since);
    const byKind = {}; for (const row of signals) byKind[row.kind] = (byKind[row.kind] || 0) + row.n;
    const pending = signals.filter(row => row.status === 'pendente').reduce((sum, row) => sum + row.n, 0);
    let active = 0; try { active = manager().diagnostics(ctx.jid).filter(item => item.enabled).length; } catch { /* sem central */ }
    return reply(sock, ctx, card(`📊 RELATÓRIO • ${days} DIA(S)`, [
      `👥 *Membros:* ${members || '?'} • 🛡️ *Admins:* ${admins || '?'}`,
      `💬 *Membros que falaram no período:* ${activity.active}${share}`,
      `⚠️ *Advertências:* ${warns.filter(w => w.action === 'ADVERTENCIA').length} • ↩️ retiradas: ${warns.filter(w => w.action !== 'ADVERTENCIA').length}`,
      `🗂️ *Ações de admins registradas:* ${actions.length} • 🛡️ *Eventos LOBO SECURITY:* ${security.length}`,
      `🔎 *Sinais da moderação contextual:* ${Object.entries(byKind).map(([kind, n]) => `${KINDS[kind] || kind}: ${n}`).join(' • ') || 'nenhum'}${pending ? ` • ⏳ ${pending} aguardando revisão` : ''}`,
      `⚙️ *Ativações ligadas:* ${active}`,
    ], { tip: '_Só números agregados. Nada de leitura individual de conversas._', formatNumbers: false }));
  }

  async function diagnosticogrupo(sock, ctx) {
    if (!isAdmin(ctx)) return denied(sock, ctx);
    let meta = null, actor = {}; try { meta = await sock.groupMetadata(ctx.jid); } catch { /* sem metadados */ }
    try { actor = await resolveActor(sock, ctx); } catch { /* segue sem */ }
    const problems = [];
    let issues = []; try { issues = manager().diagnostics(ctx.jid, { botAdmin: !!actor.botAdmin }).filter(item => item.issues?.length); } catch { /* sem central */ }
    for (const item of issues) for (const issue of item.issues) problems.push(`▸ *${item.name}*: ${issue === 'BOT_NAO_ADMIN' ? 'precisa do bot como administrador' : issue === 'CONFIGURACAO_INCOMPLETA' ? 'configuração incompleta' : issue.replace(/_/g, ' ').toLowerCase()}`);
    const s = store().settings(ctx.jid);
    if ((s.open_time || s.close_time) && !actor.botAdmin) problems.push('▸ *Agenda de abrir/fechar*: precisa do bot como administrador');
    if (s.moderation_mode >= 4 && !actor.botAdmin) problems.push('▸ *Moderação modo 4*: sem admin o bot não consegue apagar mensagens de golpe');
    return reply(sock, ctx, card('🩺 DIAGNÓSTICO DO GRUPO', [
      `🤖 *Bot é administrador:* ${actor.botAdmin ? '✅ sim' : '❌ não — remover, apagar, abrir/fechar e proteções não funcionam'}`,
      `🔒 *Só admins enviam mensagens:* ${meta ? (meta.announce ? 'sim (fechado)' : 'não (aberto)') : '?'}`,
      `✏️ *Só admins editam dados do grupo:* ${meta ? (meta.restrict ? 'sim' : 'não') : '?'}`,
      `🚨 *Emergência:* ${s.emergency ? 'ATIVA' : 'não'} • 🕒 *Agenda:* ${s.open_time || s.close_time ? `abre ${s.open_time || '—'} / fecha ${s.close_time || '—'}` : 'nenhuma'}`,
      `🔎 *Moderação contextual:* ${MODES[s.moderation_mode]}`,
      problems.length ? '╠ ✦ *PRECISA DE ATENÇÃO*' : '✅ *Nenhum problema encontrado nas ativações.*', ...problems,
    ], { tip: '_O bot só faz o que o WhatsApp permite: sem ser admin, ele não remove, não apaga e não fecha o grupo._', formatNumbers: false }));
  }

  async function permissoes(sock, ctx) {
    let actor = {}; try { actor = await resolveActor(sock, ctx); } catch { /* segue sem */ }
    const level = actor.owner ? 'Dono do bot' : (actor.securityLevel || 0) >= 2 ? 'Administrador autorizado (LOBO SECURITY)' : actor.admin ? 'Administrador do grupo' : 'Membro';
    const can = actor.owner || actor.admin || (actor.securityLevel || 0) >= 2
      ? ['Ligar/desligar ativações (!ativacoes)', 'Advertir, remover, silenciar, abrir/fechar o grupo', 'Regras, agenda, emergência e moderação (!configgrupo)', ...(actor.owner || (actor.securityLevel || 0) >= 2 ? ['Configurar a LOBO SECURITY'] : [])]
      : ['Usar comandos dos setores liberados', 'Ver !regras, !permissoes e !configgrupo', 'Desligar a zoeira com você (!zoeira off)'];
    let somenteAdmins = false; try { somenteAdmins = manager().isEnabled(ctx.jid, 'somenteadmins'); } catch { /* sem central */ }
    return reply(sock, ctx, card('🔑 SUAS PERMISSÕES', [`👤 *Nível:* ${level}`, ...can.map(item => `▸ ${item}`), `🛡️ *Comandos só para admins:* ${yes(somenteAdmins)}`, `🤖 *Bot é admin:* ${actor.botAdmin ? 'sim' : 'não'}`],
      { tip: '_Permissões seguem os cargos reais do WhatsApp; o bot não cria poderes que a plataforma não dá._', formatNumbers: false }));
  }

  async function emergencia(sock, ctx) {
    const w = word(ctx), s = store().settings(ctx.jid);
    if (!['on', 'ligar', 'ativar', 'off', 'desligar', 'desativar', 'fim'].includes(w))
      return reply(sock, ctx, `🚨 *Modo de emergência:* ${s.emergency ? 'ATIVO' : 'desligado'}\n_Admins: ${command(pre(ctx) + 'emergencia on [motivo]')} fecha o grupo e liga AntiFlood, AntiSpam e AntiLink; ${command(pre(ctx) + 'emergencia off')} devolve tudo como estava._`);
    if (!isAdmin(ctx)) return denied(sock, ctx);
    let actor = {}; try { actor = await resolveActor(sock, ctx); } catch { /* sem ator */ }
    if (!actor.botAdmin) return reply(sock, ctx, '❌ O bot precisa ser administrador para fechar o grupo.');
    const FEATURES = ['antiflood', 'antispam', 'antilink'];
    if (['on', 'ligar', 'ativar'].includes(w)) {
      if (s.emergency) return reply(sock, ctx, '🚨 A emergência já está ativa.');
      let meta = null; try { meta = await sock.groupMetadata(ctx.jid); } catch { /* sem metadados */ }
      const previous = { announce: !!meta?.announce, features: Object.fromEntries(FEATURES.map(id => [id, manager().isEnabled(ctx.jid, id)])) };
      await engine().setAnnouncement(sock, ctx.jid, true);
      const off = FEATURES.filter(id => !previous.features[id]);
      if (off.length) { try { await manager().set(ctx.jid, off, true, { actor, botAdmin: true }); } catch { /* proteção indisponível: o grupo já está fechado */ } }
      const motivo = (ctx.args || []).slice(1).join(' ').slice(0, 200);
      store().set(ctx.jid, { emergency: 1, emergency_state: JSON.stringify(previous) }, ctx.sender);
      store().log(ctx.jid, { actor: ctx.sender, action: 'EMERGENCIA_ATIVADA', details: motivo || null });
      return sock.sendMessage(ctx.jid, { text: `🚨 *MODO DE EMERGÊNCIA*\n_${motivo || 'Os administradores pausaram o grupo por segurança.'}_\n\n🔒 Só admins enviam mensagens.\n🛡️ AntiFlood, AntiSpam e AntiLink ligados.\n_Quando tudo se acalmar, um admin usa ${pre(ctx)}emergencia off._` });
    }
    if (!s.emergency) return reply(sock, ctx, 'ℹ️ Não há emergência ativa.');
    let previous = { announce: false, features: {} }; try { previous = JSON.parse(s.emergency_state || '{}'); } catch { /* volta ao padrão: aberto */ }
    if (!previous.announce) await engine().setAnnouncement(sock, ctx.jid, false);
    const restore = FEATURES.filter(id => previous.features && previous.features[id] === false);
    if (restore.length) { try { await manager().set(ctx.jid, restore, false, { actor, botAdmin: true }); } catch { /* mantém ligado se não der */ } }
    store().set(ctx.jid, { emergency: 0, emergency_state: null }, ctx.sender);
    store().log(ctx.jid, { actor: ctx.sender, action: 'EMERGENCIA_ENCERRADA' });
    return sock.sendMessage(ctx.jid, { text: `✅ *Emergência encerrada.* _${previous.announce ? 'O grupo continua fechado, como estava antes.' : 'Grupo aberto de novo.'} As proteções voltaram ao estado anterior._` });
  }

  async function agendargrupo(sock, ctx) {
    const args = (ctx.args || []).map(fold), p = pre(ctx), s = store().settings(ctx.jid);
    if (!args.length) return reply(sock, ctx, `🕒 *Agenda do grupo:* ${s.open_time || s.close_time ? `abre às ${s.open_time || '—'} e fecha às ${s.close_time || '—'} (Brasília)` : 'nenhuma'}\n_Admins: ${command(p + 'agendargrupo abrir 08:00 fechar 23:00')} • ${command(p + 'agendargrupo off')}_`);
    if (!isAdmin(ctx)) return denied(sock, ctx);
    if (['off', 'desligar', 'cancelar', 'remover'].includes(args[0])) {
      store().set(ctx.jid, { open_time: null, close_time: null }, ctx.sender); store().log(ctx.jid, { actor: ctx.sender, action: 'AGENDA_REMOVIDA' });
      return reply(sock, ctx, '🕒 *Agenda removida.* _O grupo não abre nem fecha mais sozinho._');
    }
    const parse = value => { const m = /^(\d{1,2})(?:[:h](\d{2}))?h?$/.exec(String(value || '')); if (!m || Number(m[1]) > 23 || Number(m[2] || 0) > 59) return null; return `${m[1].padStart(2, '0')}:${(m[2] || '00').padStart(2, '0')}`; };
    const changes = {};
    for (let i = 0; i < args.length; i += 2) {
      const which = args[i], time = parse(args[i + 1]);
      if (!['abrir', 'fechar'].includes(which) || !time) return reply(sock, ctx, `❌ Use ${command(p + 'agendargrupo abrir 08:00 fechar 23:00')} (um dos dois também vale).`);
      changes[which === 'abrir' ? 'open_time' : 'close_time'] = time;
    }
    let actor = {}; try { actor = await resolveActor(sock, ctx); } catch { /* sem ator */ }
    const today = brt(now()).day;
    // Um horário que já passou hoje só vale a partir de amanhã.
    if (changes.open_time && brt(now()).time >= changes.open_time) changes.last_open_day = today;
    if (changes.close_time && brt(now()).time >= changes.close_time) changes.last_close_day = today;
    const saved = store().set(ctx.jid, changes, ctx.sender);
    store().log(ctx.jid, { actor: ctx.sender, action: 'AGENDA_DEFINIDA', details: `abre ${saved.open_time || '—'} / fecha ${saved.close_time || '—'}` });
    return reply(sock, ctx, `🕒 *Agenda salva:* abre às ${saved.open_time || '—'} e fecha às ${saved.close_time || '—'} (Brasília), todos os dias.${actor.botAdmin ? '' : '\n⚠️ _O bot ainda não é administrador: sem isso ele não consegue abrir nem fechar._'}`);
  }

  async function moderacao(sock, ctx) {
    const w = word(ctx), p = pre(ctx), s = store().settings(ctx.jid);
    if (!w) return reply(sock, ctx, card('🔎 MODERAÇÃO CONTEXTUAL', [`*Modo atual:* ${s.moderation_mode} — ${MODES[s.moderation_mode]}`,
      ...MODES.slice(1).map((name, i) => `▸ ${command(p + 'moderacao ' + (i + 1))} — ${name}`), `▸ ${command(p + 'moderacao off')} — desligar`,
      '_Sinaliza possíveis golpes, ameaças, assédio, agressões e repetição. Risadas e zoeira sem marcar ninguém não contam._'], { tip: '_Punição só com aprovação de um admin em !revisarpunicao._', formatNumbers: false }));
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const mode = ['off', 'desligar', '0'].includes(w) ? 0 : Number(w);
    if (!Number.isInteger(mode) || mode < 0 || mode > 4) return reply(sock, ctx, `❌ Use ${command(p + 'moderacao 1')} a ${command(p + 'moderacao 4')} ou ${command(p + 'moderacao off')}.`);
    store().set(ctx.jid, { moderation_mode: mode }, ctx.sender); store().log(ctx.jid, { actor: ctx.sender, action: 'MODERACAO_MODO', details: `${mode} (${MODES[mode]})` });
    return reply(sock, ctx, `🔎 *Moderação contextual:* ${mode} — ${MODES[mode]}${mode >= 2 ? '\n_Os alertas vão no privado dos admins._' : ''}${mode === 4 ? '\n_Só apaga mensagens com sinais objetivos de golpe; ninguém é advertido automaticamente._' : ''}`);
  }

  async function revisarpunicao(sock, ctx) {
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const args = ctx.args || [], action = fold(args[0]), id = Number(args[1]), p = pre(ctx);
    if (['aprovar', 'ignorar'].includes(action)) {
      const signal = store().signal(ctx.jid, id);
      if (!signal || signal.status !== 'pendente') return reply(sock, ctx, '❌ Sinal não encontrado ou já revisado.');
      if (action === 'ignorar') {
        store().review(ctx.jid, id, 'ignorado', ctx.sender); store().log(ctx.jid, { actor: ctx.sender, action: 'SINAL_IGNORADO', target: signal.sender, details: `#${id} ${signal.kind}` });
        return reply(sock, ctx, `👍 *Sinal #${id} marcado como falso positivo.* _Dois falsos positivos do mesmo tipo para a mesma pessoa deixam de gerar alerta por 30 dias._`);
      }
      const reason = args.slice(2).join(' ').trim() || `${KINDS[signal.kind] || signal.kind} (revisado)`;
      // A advertência passa pelo !advertir de verdade: mesma permissão, mesmo limite e mesma remoção no limite.
      const msg = { ...ctx.msg, key: { ...(ctx.msg?.key || {}), id: (ctx.msg?.key?.id || 'rev') + ':sinal' + id }, message: { extendedTextMessage: { text: `${p}advertir ${reason}`, contextInfo: { mentionedJid: [signal.sender] } } } };
      store().review(ctx.jid, id, 'aprovado', ctx.sender);
      store().log(ctx.jid, { actor: ctx.sender, action: 'SINAL_APROVADO', target: signal.sender, details: `#${id} ${signal.kind}` });
      await execute('advertir', sock, { ...ctx, command: 'advertir', args: reason.split(/\s+/), msg });
      return null;
    }
    const pending = store().pending(ctx.jid);
    if (!pending.length) return reply(sock, ctx, '✅ *Nada aguardando revisão.*' + (store().settings(ctx.jid).moderation_mode ? '' : `\n_A moderação contextual está desligada (${command(p + 'moderacao')})._`));
    const mentions = [...new Set(pending.flatMap(row => [row.sender, row.target]).filter(Boolean))];
    return reply(sock, ctx, card('⚖️ REVISÃO DE PUNIÇÕES', pending.map(row => `*#${row.id}* ${KINDS[row.kind] || row.kind} • gravidade ${row.severity}/3 • ${when(row.at)}\n   👤 ${handle(row.sender)}${row.target ? ` → ${handle(row.target)}` : ''}\n   🔎 _${row.reason}_${row.excerpt ? `\n   💬 “${row.excerpt}”` : ''}\n   💡 ${SUGGESTIONS[row.kind]?.[row.severity - 1] || ''}`),
      { tip: `_${p}revisarpunicao aprovar N [motivo] aplica uma advertência pelo !advertir; ${p}revisarpunicao ignorar N marca falso positivo._`, formatNumbers: false }), mentions);
  }

  async function expiraradv(sock, ctx) {
    const w = word(ctx), s = store().settings(ctx.jid);
    if (!w) return reply(sock, ctx, `⏳ *Expiração de advertências:* ${s.warn_expiry_days ? `${s.warn_expiry_days} dias sem nova advertência zeram as da pessoa` : 'desligada'}\n_Admins: ${command(pre(ctx) + 'expiraradv 30')} ou ${command(pre(ctx) + 'expiraradv off')}_`);
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const days = ['off', 'desligar', '0'].includes(w) ? 0 : Number(w);
    if (!Number.isInteger(days) || days < 0 || days > 365) return reply(sock, ctx, '❌ Use de 1 a 365 dias, ou off.');
    store().set(ctx.jid, { warn_expiry_days: days }, ctx.sender); store().log(ctx.jid, { actor: ctx.sender, action: 'EXPIRACAO_ADVERTENCIAS', details: days ? `${days} dias` : 'desligada' });
    return reply(sock, ctx, days ? `⏳ *Advertências expiram* depois de ${days} dias sem nova advertência. _Fica registrado no !historicoadm._` : '⏳ *Expiração desligada.* _Advertências só saem por !desadvertir ou !resetadvertencias._');
  }

  async function configgrupo(sock, ctx) {
    const s = store().settings(ctx.jid), p = pre(ctx);
    const on = id => { try { return manager().isEnabled(ctx.jid, id); } catch { return false; } };
    return reply(sock, ctx, card('⚙️ CONFIGURAÇÃO DO GRUPO', [
      `📜 *Regras:* ${store().rules(ctx.jid) ? 'escritas' : 'não definidas'} → ${command(p + 'regras')}`,
      `🔎 *Moderação contextual:* ${MODES[s.moderation_mode]} → ${command(p + 'moderacao')}`,
      `🕒 *Agenda:* ${s.open_time || s.close_time ? `abre ${s.open_time || '—'} / fecha ${s.close_time || '—'}` : 'nenhuma'} → ${command(p + 'agendargrupo')}`,
      `🚨 *Emergência:* ${s.emergency ? 'ATIVA' : 'não'} → ${command(p + 'emergencia')}`,
      `⏳ *Expiração de advertências:* ${s.warn_expiry_days ? s.warn_expiry_days + ' dias' : 'desligada'} → ${command(p + 'expiraradv')}`,
      `🔗 *Links liberados:* ${command(p + 'linkpermitido lista')} • 🤬 *AntiPalavrão:* ${yes(on('antipalavrao'))} • 🌊 *Anti-Raid:* ${yes(on('antiraid'))}`,
      `🐺 *Lobo Vivo:* ${yes(on('lobovivo'))} • 🎂 *Parabéns automático:* ${yes(on('aniversarioauto'))}`,
      `▸ Todas as ativações: ${command(p + 'ativacoes')} • Diagnóstico: ${command(p + 'diagnosticogrupo')}`,
    ], { tip: '_Tudo usa a central de ativações e o histórico administrativo; nada fica escondido._', formatNumbers: false }));
  }

  // !listabranca leva ao !linkpermitido, que já é a lista de links liberados do AntiLink.
  const listabranca = (sock, ctx) => execute('linkpermitido', sock, { ...ctx, command: 'linkpermitido' });

  return { regras, setregras, historicoadm, relatoriogrupo, diagnosticogrupo, permissoes, emergencia, agendargrupo, moderacao, revisarpunicao, expiraradv, configgrupo, listabranca };
}

// ── instância do bot ──
let sharedStore = null, sharedEngine = null;
const gestaoStore = () => sharedStore || (sharedStore = createGestaoStore(require('../utils/database').db));
function gestao() {
  if (sharedEngine) return sharedEngine;
  sharedEngine = createGestao({
    store: gestaoStore(),
    enabled: chat => { try { return require('../activations/store').getStore().isBotEnabled(chat); } catch { return true; } },
    log: entry => { try { require('../config/logger').logger.warn({ component: 'gestao', ...entry }, 'Gestão do grupo: falha recuperável.'); } catch { /* sem logger */ } },
  });
  return sharedEngine;
}

// Comandos administrativos executados e mudanças de cargo vão para o histórico (só quem, o quê e quando).
const LOGGED = new Set(['ban', 'unban', 'kick', 'add', 'mute', 'unmute', 'promover', 'rebaixar', 'abrirgrupo', 'fechargrupo', 'limparinatividade', 'resetadvertencias', 'hidetag', 'marcartodos', 'resetarlobos']);
function recordCommand({ jid, sender, name, msg } = {}) {
  if (!jid?.endsWith('@g.us') || !LOGGED.has(name)) return;
  try { gestaoStore().log(jid, { actor: sender, action: 'COMANDO_' + name.toUpperCase(), target: mentionsOf(msg)[0] || replyOf(msg) || null }); } catch { /* histórico é auxiliar */ }
}
function recordParticipants({ id, participants = [], action, author } = {}) {
  if (!id?.endsWith('@g.us') || !['promote', 'demote', 'remove'].includes(action)) return;
  const label = { promote: 'PROMOVIDO', demote: 'REBAIXADO', remove: 'REMOVIDO' }[action];
  try { for (const item of participants.slice(0, 20)) { const target = typeof item === 'string' ? item : item?.id; if (action === 'remove' && (!author || author === target)) continue; gestaoStore().log(id, { actor: author || null, action: label, target }); } }
  catch { /* histórico é auxiliar */ }
}

function registerGestaoCommands(r) {
  const c = createGestaoCommands({ store: gestaoStore, engine: gestao });
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'grupo', description, usage, example: usage, groupOnly: true, handler, ...extra });
  def('regras', 'Regras do grupo', '!regras', c.regras);
  def('setregras', 'Escrever as regras do grupo (admins)', '!setregras regra 1 | regra 2', c.setregras, { aliases: ['definirregras'] });
  def('historicoadm', 'Histórico de ações administrativas (30 dias)', '!historicoadm [@pessoa]', c.historicoadm, { aliases: ['historicoadmin'] });
  def('relatoriogrupo', 'Relatório agregado do grupo (admins)', '!relatoriogrupo [dias]', c.relatoriogrupo);
  def('diagnosticogrupo', 'Diagnóstico das permissões do bot e das ativações', '!diagnosticogrupo', c.diagnosticogrupo);
  def('permissoes', 'O que você pode fazer neste grupo', '!permissoes', c.permissoes, { aliases: ['permissões'] });
  def('emergencia', 'Modo de emergência: fecha o grupo e liga proteções', '!emergencia [on motivo|off]', c.emergencia, { aliases: ['emergência'] });
  def('agendargrupo', 'Abrir e fechar o grupo todo dia em horários fixos', '!agendargrupo abrir 08:00 fechar 23:00', c.agendargrupo);
  def('moderacao', 'Moderação contextual: modos 1 a 4 (revisão humana)', '!moderacao [1-4|off]', c.moderacao, { aliases: ['moderação'] });
  def('revisarpunicao', 'Revisar sinais da moderação e aprovar advertências', '!revisarpunicao [aprovar N|ignorar N]', c.revisarpunicao, { aliases: ['revisar'] });
  def('expiraradv', 'Advertências expiram depois de N dias sem nova', '!expiraradv [dias|off]', c.expiraradv);
  def('configgrupo', 'Resumo das configurações do grupo', '!configgrupo', c.configgrupo, { aliases: ['configuracoes'] });
  def('listabranca', 'Links liberados do AntiLink (atalho para !linkpermitido)', '!listabranca [add|remover|lista] dominio', c.listabranca);
}

module.exports = { analyze, createGestaoStore, createGestao, createGestaoCommands, registerGestaoCommands, gestao, gestaoStore, recordCommand, recordParticipants, MODES, KINDS, SUGGESTIONS };
