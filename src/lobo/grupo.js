'use strict';
// 🛡️ LOBO GROUP — moderação intermediária (só o que ainda não existia).
//  • !silenciar / !dessilenciar: silêncio COM PRAZO por grupo; o bot apaga as mensagens da pessoa até o fim (o !mute antigo só ignora comandos, sem prazo e sem apagar).
//  • !slowmode: intervalo mínimo entre mensagens por pessoa; mensagens rápidas demais são apagadas.
//  • !admins, !membros, !inativos (só LISTA; quem remove é o !limparinatividade de sempre), !convite (link vai ao PRIVADO), !anuncio, !apagar (a mensagem respondida), !baixar (escolhe o comando certo pelo link).
// Regras que valem para tudo aqui:
//  • Quem pune precisa ser admin (LOBO SECURITY valida); o bot precisa ser admin para apagar. Donos, admins, o próprio bot e protegidos NUNCA são silenciados nem sofrem modo lento.
//  • Tudo por grupo (chat_jid). Nada é apagado em segundo plano: só mensagens de quem está silenciado ou acima do ritmo, e só enquanto a regra vale.
//  • Sem permissão de admin no bot a regra NÃO é criada (em vez de fingir que funciona).
const { fold, clean } = require('./personal');

const LIMITS = Object.freeze({
  silenceMin: 60_000, silenceMax: 7 * 86_400_000, silenceDefault: 15 * 60_000, reason: 100, list: 20,
  slowMin: 3, slowMax: 3600, inactiveMaxDays: 365, inactiveShown: 25, title: 60, body: 1200, mentions: 50,
});
const UNITS = Object.freeze({ s: 1000, seg: 1000, m: 60_000, min: 60_000, h: 3_600_000, hr: 3_600_000, hora: 3_600_000, horas: 3_600_000, d: 86_400_000, dia: 86_400_000, dias: 86_400_000 });

// "15m", "2h", "1d", "90s" → milissegundos; sem unidade não vale (evita confundir minutos com segundos)
function parseDuration(text) {
  const match = /^(\d{1,5})\s*([a-zç]+)$/i.exec(String(text || '').trim());
  const unit = match && UNITS[fold(match[2])];
  return unit ? Number(match[1]) * unit : null;
}
function formatDuration(ms) {
  const minutes = Math.max(1, Math.round(ms / 60_000)), d = Math.floor(minutes / 1440), h = Math.floor((minutes % 1440) / 60), m = minutes % 60;
  return [d && `${d} d`, h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '1 min';
}
const numberOf = jid => String(jid || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const masked = jid => { const n = numberOf(jid); return n.length > 8 ? `+${n.slice(0, 4)}•••${n.slice(-4)}` : '•••'; };

function createGrupoStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  return {
    silence: (chat, user, until, by, reason) => sql('INSERT INTO lobo_silence(chat_jid,user_jid,until,by_jid,reason,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(chat_jid,user_jid) DO UPDATE SET until=excluded.until, by_jid=excluded.by_jid, reason=excluded.reason, created_at=excluded.created_at').run(chat, user, until, by, reason, now()),
    unsilence: (chat, user) => sql('DELETE FROM lobo_silence WHERE chat_jid=? AND user_jid=?').run(chat, user).changes > 0,
    silenced: (chat, user) => sql('SELECT until,by_jid,reason FROM lobo_silence WHERE chat_jid=? AND user_jid=? AND until>?').get(chat, user, now()) || null,
    hasActive: chat => Boolean(sql('SELECT 1 x FROM lobo_silence WHERE chat_jid=? AND until>? LIMIT 1').get(chat, now())),
    active: chat => sql('SELECT user_jid,until,reason FROM lobo_silence WHERE chat_jid=? AND until>? ORDER BY until LIMIT 50').all(chat, now()),
    purge: () => sql('DELETE FROM lobo_silence WHERE until<=?').run(now()).changes,
    slow: chat => sql('SELECT seconds FROM lobo_slow WHERE chat_jid=?').get(chat)?.seconds || 0,
    setSlow: (chat, seconds, by) => sql('INSERT INTO lobo_slow(chat_jid,seconds,by_jid,updated_at) VALUES(?,?,?,?) ON CONFLICT(chat_jid) DO UPDATE SET seconds=excluded.seconds, by_jid=excluded.by_jid, updated_at=excluded.updated_at').run(chat, seconds, by, now()),
    clearSlow: chat => sql('DELETE FROM lobo_slow WHERE chat_jid=?').run(chat).changes > 0,
  };
}

// Aplica as regras a cada mensagem de grupo. Só consulta o grupo quando ele TEM regra (o caminho comum não custa nada).
function createEnforcer({ store, resolveActor, featureOn = () => true, now = Date.now, log = () => {}, maxTracked = 5000 } = {}) {
  const lastSeen = new Map(), notices = new Map(), warned = new Map();
  const prune = map => { if (map.size > maxTracked) for (const key of [...map.keys()].slice(0, Math.floor(maxTracked / 2))) map.delete(key); };
  return {
    async enforce(sock, msg, { jid }) {
      try {
        if (!jid?.endsWith('@g.us') || msg?.key?.fromMe || !featureOn(jid, 'lobomoderacao')) return false;
        const hasSilence = store.hasActive(jid), slow = store.slow(jid);
        if (!hasSilence && !slow) return false;
        const actor = await resolveActor(sock, { jid, msg });
        if (!actor?.phone || actor.owner || actor.admin || (actor.securityLevel || 0) >= 2) return false;
        const t = now();
        let why = null;
        if (hasSilence && store.silenced(jid, actor.phone)) why = 'silencio';
        else if (slow) {
          const key = `${jid}|${actor.phone}`, previous = lastSeen.get(key) || 0;
          if (t - previous < slow * 1000) why = 'lento'; else { lastSeen.set(key, t); prune(lastSeen); }
        }
        if (!why) return false;
        if (!actor.botAdmin) {
          if (t - (warned.get(jid) || 0) > 3_600_000) { warned.set(jid, t); log('warn', { group: jid, rule: why }, 'Silêncio/modo lento exigem que o bot seja administrador.'); }
          return false;
        }
        await sock.sendMessage(jid, { delete: msg.key });
        if (why === 'lento') {
          const key = `${jid}|${actor.phone}`;
          if (t - (notices.get(key) || 0) > 60_000) {
            notices.set(key, t); prune(notices);
            await sock.sendMessage(jid, { text: `⏳ @${numberOf(actor.phone)} modo lento: 1 mensagem a cada ${slow} s.`, mentions: [actor.jid || actor.phone] }).catch(() => {});
          }
        }
        return true;
      } catch (error) { log('error', { code: error.code || error.name }, 'Falha ao aplicar silêncio/modo lento; a mensagem segue normalmente.'); return false; }
    },
  };
}

function createGrupoCommands({ store, guard, identify, botAdmin, meta, audit = () => {}, inactive = () => [], run = null, detect = () => null, featureOn = () => true, now = Date.now } = {}) {
  const { command } = require('../ui/text');
  const { frameNotice } = require('../menus/render');
  const response = require('../core/response');
  const reply = (sock, ctx, text, extra = {}) => sock.sendMessage(ctx.jid, { text, ...extra }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const argv = ctx => (ctx.args || []).map(String);
  const info = ctx => ctx.msg?.message?.extendedTextMessage?.contextInfo || {};
  const notice = (sock, ctx, title, lines) => reply(sock, ctx, frameNotice(title, lines));
  const denied = (sock, ctx, error) => notice(sock, ctx, '🛡️ LOBO SECURITY', [error?.message && !error.code ? error.message : 'Não foi possível validar as permissões atuais.']);
  const isTargetToken = word => /^@/.test(word) || /^\+?\d{10,15}$/.test(word);
  const targetJid = ctx => { const i = info(ctx), direct = i.mentionedJid?.[0] || i.participant; if (direct) return direct; const digits = argv(ctx).find(w => /^\+?\d{10,15}$/.test(w)); return digits ? `${digits.replace(/\D/g, '')}@s.whatsapp.net` : null; };
  const guarded = async (sock, ctx, action) => { try { await guard(sock, ctx, action); return true; } catch (error) { await denied(sock, ctx, error); return false; } };
  const off = (sock, ctx) => featureOn(ctx.jid, 'lobomoderacao') ? false : reply(sock, ctx, `🛑 A moderação do Lobo está desligada neste grupo. Um admin liga com ${command(pre(ctx) + 'lobomoderacao on')}.`);
  const needBotAdmin = async (sock, ctx, why) => (await botAdmin(sock, ctx.jid)) ? true : (await notice(sock, ctx, 'PERMISSÃO NECESSÁRIA', [`O bot precisa ser administrador para ${why}. Nada foi alterado.`]), false);
  const who = jid => `@${numberOf(jid)}`;

  async function silenciar(sock, ctx) {
    if (await off(sock, ctx)) return; if (!await guarded(sock, ctx, 'mute')) return;
    const p = pre(ctx), words = argv(ctx).filter(w => !isTargetToken(w)), target = targetJid(ctx);
    if (!target) {
      const rows = store.active(ctx.jid).slice(0, LIMITS.list);
      return reply(sock, ctx, frameNotice('🤐 SILENCIADOS', [rows.length ? rows.map(r => `${who(r.user_jid)} — falta ${formatDuration(r.until - now())}${r.reason ? ` (${r.reason})` : ''}`).join('\n') : 'Ninguém está silenciado agora.', `*Use:* ${command(p + 'silenciar @pessoa 15m motivo')} • ${command(p + 'dessilenciar @pessoa')}\n_Prazo de 1 min a 7 dias, com unidade: 30m, 2h, 1d._`]), { mentions: rows.map(r => r.user_jid) });
    }
    let ms = LIMITS.silenceDefault, reasonWords = words;
    if (words.length && /^\d/.test(words[0])) {
      ms = parseDuration(words[0]);
      if (ms == null || ms < LIMITS.silenceMin || ms > LIMITS.silenceMax) return notice(sock, ctx, 'PRAZO INVÁLIDO', [`Use de 1 min a 7 dias, com unidade: ${command(p + 'silenciar @pessoa 30m')}, 2h ou 1d.`]);
      reasonWords = words.slice(1);
    }
    const reason = clean(reasonWords.join(' '), LIMITS.reason), alvo = await identify(sock, ctx, target);
    if (!alvo?.known || alvo.conflict) return notice(sock, ctx, 'NÃO IDENTIFIQUEI', ['Não consegui confirmar quem é essa pessoa neste grupo. Nada foi alterado.']);
    if (alvo.isBot || alvo.level >= 1 || alvo.globalOwner || alvo.registered || alvo.trusted || alvo.creator) return notice(sock, ctx, 'PESSOA PROTEGIDA', ['Donos, admins e pessoas protegidas não podem ser silenciados pelo bot.']);
    if (!await needBotAdmin(sock, ctx, 'apagar as mensagens de quem está silenciado')) return;
    const until = now() + ms;
    store.silence(ctx.jid, alvo.canonical, until, ctx.sender, reason);
    audit(ctx.jid, { actor: ctx.sender, target: alvo.canonical, action: 'SILENCE', authorized: true, result: `APPLIED:${formatDuration(ms)}` });
    return reply(sock, ctx, frameNotice('🤐 SILENCIADO', [`${who(alvo.canonical)} fica sem falar por *${formatDuration(ms)}*.${reason ? `\nMotivo: ${reason}` : ''}`, '_As mensagens dessa pessoa serão apagadas até o prazo acabar._']), { mentions: [alvo.canonical] });
  }

  async function dessilenciar(sock, ctx) {
    if (await off(sock, ctx)) return; if (!await guarded(sock, ctx, 'mute')) return;
    const target = targetJid(ctx);
    if (!target) return reply(sock, ctx, response.usage(pre(ctx) + 'dessilenciar @pessoa', pre(ctx) + 'dessilenciar @membro', 'Mencione, responda ou envie o número de quem foi silenciado.'));
    const alvo = await identify(sock, ctx, target), freed = store.unsilence(ctx.jid, alvo?.canonical || target);
    if (freed) audit(ctx.jid, { actor: ctx.sender, target: alvo?.canonical || target, action: 'UNSILENCE', authorized: true, result: 'APPLIED' });
    return reply(sock, ctx, freed ? frameNotice('🗣️ LIBERADO', [`${who(alvo?.canonical || target)} pode falar de novo.`]) : '❌ Essa pessoa não estava silenciada neste grupo.', { mentions: [alvo?.canonical || target] });
  }

  async function slowmode(sock, ctx) {
    if (await off(sock, ctx)) return; if (!await guarded(sock, ctx, 'settings')) return;
    const p = pre(ctx), arg = fold(argv(ctx)[0]), current = store.slow(ctx.jid);
    if (!arg) return notice(sock, ctx, '⏳ MODO LENTO', [current ? `Ligado: 1 mensagem a cada *${current} s* por pessoa.` : 'Desligado.', `*Use:* ${command(p + 'slowmode 10')} (segundos, de ${LIMITS.slowMin} a ${LIMITS.slowMax}) • ${command(p + 'slowmode off')}`, '_Admins e donos não sofrem o limite._']);
    if (['off', 'desligar', 'nao', '0'].includes(arg)) { store.clearSlow(ctx.jid); audit(ctx.jid, { actor: ctx.sender, target: ctx.jid, action: 'SLOWMODE', authorized: true, result: 'OFF' }); return notice(sock, ctx, '⏳ MODO LENTO', ['Desligado. Todos podem falar no ritmo normal.']); }
    const match = /^(\d{1,4})(s|seg|m|min)?$/.exec(arg), seconds = match ? Number(match[1]) * (/^m/.test(match[2] || '') ? 60 : 1) : NaN;
    if (!Number.isInteger(seconds) || seconds < LIMITS.slowMin || seconds > LIMITS.slowMax) return notice(sock, ctx, 'VALOR INVÁLIDO', [`Use de ${LIMITS.slowMin} a ${LIMITS.slowMax} segundos, ou ${command(p + 'slowmode off')}.`]);
    if (!await needBotAdmin(sock, ctx, 'apagar as mensagens rápidas demais')) return;
    store.setSlow(ctx.jid, seconds, ctx.sender);
    audit(ctx.jid, { actor: ctx.sender, target: ctx.jid, action: 'SLOWMODE', authorized: true, result: `ON:${seconds}` });
    return notice(sock, ctx, '⏳ MODO LENTO', [`Ligado: 1 mensagem a cada *${seconds} s* por pessoa. Mensagens mais rápidas são apagadas.`, '_Admins e donos não sofrem o limite._']);
  }

  const adminsOf = async (sock, jid) => ((await meta(sock, jid))?.participants || []).filter(m => m.admin);

  async function admins(sock, ctx) {
    const list = (await adminsOf(sock, ctx.jid)).map(m => m.id).filter(id => numberOf(id) !== numberOf(sock.user?.id)).slice(0, LIMITS.mentions);
    if (!list.length) return reply(sock, ctx, '❌ Não consegui ler a lista de admins agora. Tente de novo em instantes.');
    return reply(sock, ctx, frameNotice(`🛡️ ADMINS (${list.length})`, [list.map(who).join('\n'), '_Use para pedir ajuda ou denunciar._']), { mentions: list });
  }

  async function membros(sock, ctx) {
    const participants = (await meta(sock, ctx.jid))?.participants;
    if (!participants) return reply(sock, ctx, '❌ Não consegui ler os participantes agora. Tente de novo em instantes.');
    const adm = participants.filter(m => m.admin).length;
    return notice(sock, ctx, '👥 MEMBROS', [`Total: *${participants.length}*`, `Admins: *${adm}* • Membros: *${participants.length - adm}*`, `Silenciados agora: *${store.active(ctx.jid).length}*`, `Modo lento: *${store.slow(ctx.jid) ? store.slow(ctx.jid) + ' s' : 'desligado'}*`]);
  }

  async function inativos(sock, ctx) {
    if (!await guarded(sock, ctx, 'settings')) return;
    const p = pre(ctx), raw = argv(ctx)[0], days = raw === undefined ? 7 : Number(raw);
    if (!Number.isInteger(days) || days < 1 || days > LIMITS.inactiveMaxDays) return reply(sock, ctx, response.usage(p + 'inativos [dias]', p + 'inativos 30', `Informe de 1 a ${LIMITS.inactiveMaxDays} dias.`));
    const adminIds = new Set((await adminsOf(sock, ctx.jid)).flatMap(m => [m.id, m.lid, m.phoneNumber].filter(Boolean).map(numberOf)));
    const rows = inactive(ctx.jid, days).filter(u => !adminIds.has(numberOf(u.jid || u.user_jid)));
    if (!rows.length) return notice(sock, ctx, '💤 INATIVOS', [`Ninguém sem mensagens há ${days}+ dias (entre quem já falou aqui).`]);
    const shown = rows.slice(0, LIMITS.inactiveShown).map(u => masked(u.jid || u.user_jid));
    return notice(sock, ctx, `💤 INATIVOS (${rows.length})`, [`Sem mensagens há ${days}+ dias, entre quem já falou aqui (admins ficam de fora):`, shown.join('\n') + (rows.length > shown.length ? `\n… e mais ${rows.length - shown.length}` : ''), `_Só uma lista: ninguém foi removido. Para remover, use ${command(p + 'limparinatividade')} (com ${command(p + 'antiinatividade')} ligado)._`]);
  }

  async function convite(sock, ctx) {
    if (!await guarded(sock, ctx, 'settings')) return;
    const revoke = ['revogar', 'novo', 'renovar'].includes(fold(argv(ctx)[0]));
    if (!await needBotAdmin(sock, ctx, revoke ? 'trocar o link de convite' : 'ler o link de convite')) return;
    try {
      const code = revoke ? await sock.groupRevokeInvite(ctx.jid) : await sock.groupInviteCode(ctx.jid);
      if (!code) throw new Error('sem código');
      await sock.sendMessage(ctx.sender, { text: `🔗 ${revoke ? 'Novo link (o antigo deixou de valer)' : 'Link de convite'}:\nhttps://chat.whatsapp.com/${String(code).replace(/[^A-Za-z0-9]/g, '')}\n_Quem tem o link entra no grupo. Não compartilhe em lugar público._` });
      audit(ctx.jid, { actor: ctx.sender, target: ctx.jid, action: revoke ? 'INVITE_REVOKE' : 'INVITE_READ', authorized: true, result: 'APPLIED' });
      return reply(sock, ctx, `📬 Enviei o ${revoke ? 'novo ' : ''}link no seu privado.`);
    } catch { return reply(sock, ctx, '❌ O WhatsApp não entregou o link agora. Nada foi alterado.'); }
  }

  async function anuncio(sock, ctx) {
    if (!await guarded(sock, ctx, 'settings')) return;
    const p = pre(ctx), everyone = argv(ctx).includes('--todos'), text = argv(ctx).filter(w => w !== '--todos').join(' '), [head, ...tail] = text.split('|');
    const title = clean(tail.length ? head : '', LIMITS.title), body = clean(tail.length ? tail.join('|') : head, LIMITS.body);
    if (!body) return reply(sock, ctx, response.usage(p + 'anuncio [título] | [mensagem]', p + 'anuncio Reunião | Hoje às 20h na sala 2', 'Acrescente --todos para avisar todo mundo (menção oculta).'));
    const mentions = everyone ? ((await meta(sock, ctx.jid))?.participants || []).map(m => m.id).slice(0, 1024) : [];
    audit(ctx.jid, { actor: ctx.sender, target: ctx.jid, action: 'ANNOUNCE', authorized: true, result: everyone ? 'ALL' : 'PLAIN' });
    return reply(sock, ctx, frameNotice(`📢 ${title || 'ANÚNCIO'}`, [body, `_Por ${who(ctx.sender)}_`]), { mentions: [...new Set([ctx.sender, ...mentions])] });
  }

  async function apagar(sock, ctx) {
    if (!await guarded(sock, ctx, 'settings')) return;
    const i = info(ctx);
    if (!i.stanzaId) return reply(sock, ctx, response.usage(pre(ctx) + 'apagar', pre(ctx) + 'apagar (respondendo à mensagem)', 'Responda à mensagem que deve sumir. O apagar em lote não existe: o bot não guarda o histórico do grupo.'));
    const mine = numberOf(i.participant) === numberOf(sock.user?.id);
    if (!mine && !await needBotAdmin(sock, ctx, 'apagar mensagens de outras pessoas')) return;
    try {
      await sock.sendMessage(ctx.jid, { delete: { remoteJid: ctx.jid, fromMe: mine, id: i.stanzaId, ...(i.participant ? { participant: i.participant } : {}) } });
      await sock.sendMessage(ctx.jid, { delete: ctx.msg.key }).catch(() => {});
      audit(ctx.jid, { actor: ctx.sender, target: i.participant || ctx.jid, action: 'DELETE_MESSAGE', authorized: true, result: 'APPLIED' });
    } catch { return reply(sock, ctx, '❌ O WhatsApp não deixou apagar essa mensagem.'); }
  }

  async function baixar(sock, ctx) {
    const p = pre(ctx), words = argv(ctx), url = words.find(w => /^https?:\/\/|^[a-z0-9.-]+\.[a-z]{2,}\//i.test(w)), wantsAudio = words.some(w => ['audio', 'áudio', 'mp3'].includes(fold(w)));
    if (!url) return reply(sock, ctx, response.usage(p + 'baixar [link] (audio)', p + 'baixar https://youtu.be/xxxx audio', 'Aceito links de TikTok, Instagram, Facebook, X/Twitter, YouTube, Spotify, SoundCloud, Kwai, Threads e iFunny.'));
    const hit = detect(url);
    if (!hit) return notice(sock, ctx, 'LINK NÃO SUPORTADO', ['Esse link não é de uma rede que eu baixo, ou não aponta para um post (perfil e página inicial não valem).']);
    const name = wantsAudio && hit.definition.name === 'play_video' ? 'play_audio' : hit.definition.name;
    if (!run) return reply(sock, ctx, `Use ${command(p + name + ' ' + hit.url)}.`);
    return run(name, sock, { ...ctx, args: [hit.url], argText: hit.url, command: name });
  }

  return { silenciar, dessilenciar, slowmode, admins, membros, inativos, convite, anuncio, apagar, baixar };
}

let shared = null;
function instances() {
  if (shared) return shared;
  const { db } = require('../utils/database'), store = createGrupoStore(db);
  const security = () => require('../security/groups/service').security();
  const featureOn = (chat, id) => { try { return require('../activations/manager').manager.isEnabled(chat, id); } catch { return true; } };
  const resolveActor = (sock, ctx) => require('../activations/access').resolveActor(sock, ctx);
  const enforcer = createEnforcer({ store, resolveActor, featureOn, log: (level, data, text) => require('../config/logger').logger[level]?.(data, text) });
  shared = {
    store, enforcer, featureOn,
    deps: {
      store, featureOn,
      guard: (sock, ctx, action) => security().permissions.guardCommand(sock, ctx, action),
      identify: async (sock, ctx, jid) => { const c = await security().permissions.context(sock, ctx.jid, sock.user?.id, sock.user?.lid, { force: true }); return c.identify(jid); },
      botAdmin: async (sock, jid) => { try { const m = await sock.groupMetadata(jid), { IdentityResolver } = await import('../../addons/alcateia/src/identity.js'); return (await new IdentityResolver(sock, require('../utils/helpers').OWNER + '@s.whatsapp.net', m).member(sock.user?.id))?.isAdmin === true; } catch { return false; } },
      meta: (sock, jid) => sock.groupMetadata(jid).catch(() => null),
      audit: (jid, entry) => { try { security().store.audit(jid, entry); } catch { /* auditoria nunca derruba o comando */ } },
      inactive: (jid, days) => db.getInactiveUsers(jid, days),
      detect: text => require('../handlers/autoDownload').detectSocialLink(text),
      run: (name, sock, ctx) => require('../core/commandRegistry').execute(name, sock, ctx, { chained: true }),
    },
  };
  return shared;
}

// gancho chamado pelo fluxo de mensagens, antes das proteções: devolve true quando a mensagem foi apagada
const enforce = (sock, msg, ctx) => instances().enforcer.enforce(sock, msg, ctx);

function registerGrupoCommands(r) {
  const I = instances(), c = createGrupoCommands(I.deps);
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'grupo', description, usage, example: usage, handler, cooldown: 1500, groupOnly: true, ...extra });
  const admin = { minLevel: 1 };
  def('silenciar', 'Admins: silenciar alguém por um prazo (o bot apaga as mensagens)', '!silenciar @pessoa 15m motivo', c.silenciar, { aliases: ['mutar', 'silencio'], ...admin });
  def('dessilenciar', 'Admins: liberar alguém silenciado', '!dessilenciar @pessoa', c.dessilenciar, { aliases: ['desmutar', 'liberarfala'], ...admin });
  def('slowmode', 'Admins: modo lento (intervalo mínimo entre mensagens)', '!slowmode 10', c.slowmode, { aliases: ['modolento', 'lento'], ...admin });
  def('admins', 'Marcar os administradores do grupo', '!admins', c.admins, { aliases: ['adms', 'chamaradmins'], cooldown: 30_000 });
  def('membros', 'Contagem de membros, admins e regras ativas', '!membros', c.membros, { aliases: ['totalmembros', 'quantosmembros'] });
  def('inativos', 'Admins: listar quem está sem falar há X dias (só lista)', '!inativos 30', c.inativos, { aliases: ['listarinativos', 'semfalar'], ...admin });
  def('convite', 'Admins: link de convite no seu privado (revogar troca o link)', '!convite revogar', c.convite, { aliases: ['linkgrupo', 'linkconvite'], ...admin });
  def('anuncio', 'Admins: comunicado oficial com moldura (--todos avisa todo mundo)', '!anuncio Reunião | Hoje às 20h', c.anuncio, { aliases: ['comunicadooficial', 'avisooficial'], ...admin });
  def('apagar', 'Admins: apagar a mensagem respondida', '!apagar (respondendo à mensagem)', c.apagar, { aliases: ['deletarmsg', 'apagarmsg'], ...admin });
  r({ name: 'baixar', category: 'midia', description: 'Baixar pelo link: escolhe o comando certo (TikTok, Instagram, YouTube…)', usage: '!baixar [link] (audio)', example: '!baixar https://youtu.be/xxxx audio', handler: c.baixar, aliases: ['download'], cooldown: 3000 });
}

module.exports = { LIMITS, parseDuration, formatDuration, masked, createGrupoStore, createEnforcer, createGrupoCommands, registerGrupoCommands, instances, enforce };
