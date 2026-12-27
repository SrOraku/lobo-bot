'use strict';
// 🎂 Comemorações e 😂 zoeira inteligente (Fase B do LOBO-BOT Evolution).
//
//  • Aniversários: cadastro VOLUNTÁRIO de dia e mês (o ano nunca é pedido nem guardado), lista do mês, cartão em
//    imagem gerado no próprio servidor, parabéns automático uma vez por ano no horário do grupo (ativação
//    "aniversarioauto", que admins podem desligar) e aniversário do grupo (opcional, pela data de criação do WhatsApp).
//  • Datas comemorativas do Brasil, incluindo as móveis (Carnaval, Páscoa, Dia das Mães e dos Pais).
//  • Zoeira: !zoar só com quem topou (participa das brincadeiras e não usou !zoeira off), !sarcasmo, !narrar,
//    !memecontexto, !comemoracao e !apelidofun (apelido escolhido pela própria pessoa, usado pelo Lobo Vivo).
// Nada usa API paga nem WoK coin.
const { COMUNIDADE, DATAS } = require('./falas');
const { cleanJid, mentionsOf, replyOf, botJids } = require('../fun/core/identity');

const TIME_ZONE = 'America/Sao_Paulo';
const MINUTE = 60_000;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const NICK_BLOCK = /\b(burr[oa]|idiota|imbecil|otari[oa]|lixo|merda|porra|caralho|puta|viad|bicha|macac|nazi|hitler|retardad)/i;

function brtParts(ms) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(ms).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour };
}
const leap = year => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

// Data aceita: "25/12", "25-12", "25 12", "25 de dezembro". Se vier ano, ele é ignorado (e avisado).
function parseBirthday(input) {
  const text = fold(input).replace(/\s+de\s+/g, ' ');
  let match = /^(\d{1,2})\s*[/\-. ]\s*(\d{1,2})(?:\s*[/\-. ]\s*(\d{2,4}))?$/.exec(text), day, month, year = false;
  if (match) { day = Number(match[1]); month = Number(match[2]); year = !!match[3]; }
  else {
    match = /^(\d{1,2})\s+([a-z]+)(?:\s+(\d{2,4}))?$/.exec(text);
    if (!match) return null;
    month = MESES.map(fold).findIndex(name => name.startsWith(match[2].slice(0, 3))) + 1;
    day = Number(match[1]); year = !!match[3];
  }
  if (!month || month > 12 || day < 1 || day > DAYS_IN[month - 1]) return null;
  return { day, month, ignoredYear: year };
}

// Páscoa (algoritmo de Meeus/Jones/Butcher) e datas que dependem dela ou do calendário.
function easter(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}
function nthSunday(year, month, n) {
  const first = new Date(Date.UTC(year, month - 1, 1)), offset = (7 - first.getUTCDay()) % 7;
  return new Date(Date.UTC(year, month - 1, 1 + offset + (n - 1) * 7));
}
function commemorativeDates(year) {
  const shift = (date, days) => new Date(date.getTime() + days * 86_400_000);
  const e = easter(year);
  const movable = [[shift(e, -47), '🎭 Carnaval'], [shift(e, -2), '✝️ Sexta-feira Santa'], [e, '🐣 Páscoa'], [nthSunday(year, 5, 2), '💐 Dia das Mães'], [nthSunday(year, 8, 2), '👔 Dia dos Pais']]
    .map(([date, name]) => [date.getUTCDate(), date.getUTCMonth() + 1, name]);
  return [...DATAS, ...movable].sort((x, y) => x[1] - y[1] || x[0] - y[0]);
}

// ── banco ──
function createCelebrationStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  return {
    setBirthday: (chat, key, jid, day, month) => sql(`INSERT INTO lobo_birthdays(chat_jid,member_key,jid,day,month,created_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(chat_jid,member_key) DO UPDATE SET jid=excluded.jid,day=excluded.day,month=excluded.month`).run(chat, key, jid, day, month, now()),
    birthday: (chat, key) => sql('SELECT day,month,jid FROM lobo_birthdays WHERE chat_jid=? AND member_key=?').get(chat, key) || null,
    removeBirthday: (chat, key) => sql('DELETE FROM lobo_birthdays WHERE chat_jid=? AND member_key=?').run(chat, key).changes > 0,
    month: (chat, month) => sql('SELECT member_key AS key,jid,day,month FROM lobo_birthdays WHERE chat_jid=? AND month=? ORDER BY day').all(chat, month),
    all: chat => sql('SELECT member_key AS key,jid,day,month FROM lobo_birthdays WHERE chat_jid=? ORDER BY month,day').all(chat),
    dueToday: (day, month, year, alsoDays = []) => sql(`SELECT chat_jid AS chat,member_key AS key,jid FROM lobo_birthdays b WHERE month=? AND day IN (${[day, ...alsoDays].map(() => '?').join(',')})
      AND NOT EXISTS(SELECT 1 FROM lobo_birthday_sent s WHERE s.chat_jid=b.chat_jid AND s.member_key=b.member_key AND s.year=?) ORDER BY chat_jid`).all(month, day, ...alsoDays, year),
    markSent: (chat, key, year) => sql('INSERT OR IGNORE INTO lobo_birthday_sent(chat_jid,member_key,year) VALUES(?,?,?)').run(chat, key, year),
    settings: chat => ({ hour: 9, group_anniversary: 0, group_created_at: null, group_anniversary_year: null, ...(sql('SELECT * FROM lobo_celebrations WHERE chat_jid=?').get(chat) || {}) }),
    setSettings(chat, changes, by) {
      const allowed = Object.entries(changes).filter(([key]) => ['hour', 'group_anniversary', 'group_created_at', 'group_anniversary_year'].includes(key));
      sql('INSERT OR IGNORE INTO lobo_celebrations(chat_jid) VALUES(?)').run(chat);
      if (allowed.length) sql(`UPDATE lobo_celebrations SET ${allowed.map(([key]) => key + '=?').join(',')},updated_by=?,updated_at=? WHERE chat_jid=?`)
        .run(...allowed.map(([, value]) => (typeof value === 'boolean' ? (value ? 1 : 0) : value)), by || null, now(), chat);
    },
    groupAnniversaries: () => sql('SELECT chat_jid AS chat,hour,group_created_at AS createdAt,group_anniversary_year AS doneYear FROM lobo_celebrations WHERE group_anniversary=1 AND group_created_at IS NOT NULL').all(),
    nickname: (chat, key) => sql('SELECT nickname FROM lobo_nicknames WHERE chat_jid=? AND member_key=?').get(chat, key)?.nickname || null,
    setNickname: (chat, key, nickname) => (nickname
      ? sql('INSERT INTO lobo_nicknames(chat_jid,member_key,nickname,at) VALUES(?,?,?,?) ON CONFLICT(chat_jid,member_key) DO UPDATE SET nickname=excluded.nickname,at=excluded.at').run(chat, key, nickname, now())
      : sql('DELETE FROM lobo_nicknames WHERE chat_jid=? AND member_key=?').run(chat, key)),
  };
}

// ── parabéns automáticos (verifica a cada 10 minutos; envia no máximo uma vez por pessoa por ano) ──
function createCelebrations({ store, allowed = () => true, now = Date.now, random = Math.random, every = 10 * MINUTE, log = () => {},
  licensed = () => require('../licensing/paid-access').liberado() } = {}) {
  let socket = null, timer = null, running = false;
  const pick = list => list[Math.floor(random() * list.length) % list.length];
  async function tick() {
    if (!socket || running || !licensed()) return { sent: 0 }; // sem licença ativa não há parabéns automáticos
    running = true;
    let sent = 0;
    try {
      const today = brtParts(now());
      // 29/02 vira 28/02 nos anos que não são bissextos.
      const extra = today.month === 2 && today.day === 28 && !leap(today.year) ? [29] : [];
      const byChat = new Map();
      for (const row of store.dueToday(today.day, today.month, today.year, extra)) {
        if (!byChat.has(row.chat)) byChat.set(row.chat, []);
        byChat.get(row.chat).push(row);
      }
      for (const [chat, people] of byChat) {
        if (!allowed(chat) || today.hour < store.settings(chat).hour) continue;
        const mentions = people.map(item => item.jid);
        const names = mentions.map(jid => '@' + jid.split('@')[0]);
        const alvo = names.length > 1 ? names.slice(0, -1).join(', ') + ' e ' + names.at(-1) : names[0];
        try {
          await socket.sendMessage(chat, { text: pick(COMUNIDADE.birthdayAuto).replace('{alvo}', alvo), mentions });
          for (const item of people) store.markSent(chat, item.key, today.year);
          sent++;
        } catch (error) { log({ code: error?.code || 'BIRTHDAY_SEND_FAILED' }); }
      }
      for (const group of store.groupAnniversaries()) {
        const created = brtParts(group.createdAt), years = today.year - created.year;
        if (years < 1 || group.doneYear === today.year || created.month !== today.month || created.day !== today.day) continue;
        if (!allowed(group.chat, { groupAnniversary: true }) || today.hour < group.hour) continue;
        try {
          await socket.sendMessage(group.chat, { text: pick(COMUNIDADE.groupAnniversary).replace('{anos}', years === 1 ? '1 ano' : `${years} anos`) });
          store.setSettings(group.chat, { group_anniversary_year: today.year }, 'lobo');
          sent++;
        } catch (error) { log({ code: error?.code || 'GROUP_ANNIVERSARY_FAILED' }); }
      }
    } finally { running = false; }
    return { sent };
  }
  return {
    tick,
    attach(sock) { socket = sock; },
    start() { if (timer) return; timer = setInterval(() => { tick().catch(error => log({ code: error?.code || 'CELEBRATION_TICK_FAILED' })); }, every); timer.unref?.(); setTimeout(() => tick().catch(() => {}), 30_000).unref?.(); },
    stop() { clearInterval(timer); timer = null; },
  };
}

// ── cartão de aniversário (imagem gerada aqui, sem API) ──
const xml = value => String(value).replace(/[<>&"']/g, ch => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[ch]);
async function birthdayCard({ name, group }) {
  const sharp = require('sharp');
  const stars = Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 97) % 800}" cy="${(i * 53) % 500}" r="${1 + (i % 3)}" fill="#fff" opacity="${0.3 + (i % 5) / 8}"/>`).join('');
  const svg = `<svg width="800" height="500" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b0618"/><stop offset="1" stop-color="#2a0d45"/></linearGradient>
    <linearGradient id="neon" x1="0" x2="1"><stop offset="0" stop-color="#ff3ea5"/><stop offset="1" stop-color="#8a5cff"/></linearGradient></defs>
    <rect width="800" height="500" fill="url(#bg)"/>${stars}
    <circle cx="700" cy="88" r="46" fill="#f5f0ff" opacity="0.9"/><circle cx="685" cy="76" r="9" fill="#d9cff5"/><circle cx="716" cy="104" r="6" fill="#d9cff5"/>
    <rect x="20" y="20" width="760" height="460" rx="28" fill="none" stroke="url(#neon)" stroke-width="6"/>
    <text x="400" y="200" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="56" font-weight="bold" fill="url(#neon)">Feliz Aniversário</text>
    <text x="400" y="290" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="48" fill="#ffffff">${xml(name.slice(0, 26))}</text>
    <text x="400" y="380" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" fill="#d9cff5">Com carinho, ${xml(String(group || 'a alcateia').slice(0, 40))}</text>
    <text x="400" y="430" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" fill="#a993d6">Lobo-bot</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

// ── comandos ──
function createCommunityCommands({ store, lobo, celebrations, manager = () => require('../activations/manager').manager,
  resolveActor = (...a) => require('../activations/access').resolveActor(...a), now = Date.now, random = Math.random, card: makeCard = birthdayCard } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const pick = list => list[Math.floor(random() * list.length) % list.length];
  const reply = (sock, ctx, text, mentions = []) => sock.sendMessage(ctx.jid, { text, ...(mentions.length ? { mentions } : {}) }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  const denied = (sock, ctx) => reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo podem mudar isso._');
  const me = ctx => { const jid = cleanJid(ctx.sender); return jid ? { jid, key: lobo().store.keyOf(ctx.jid, jid) } : null; };
  const nameOf = ctx => { const self = me(ctx); return (self && store().nickname(ctx.jid, self.key)) || String(ctx.pushName || 'lobo(a)').replace(/[@\n*_~`]/g, '').slice(0, 24); };
  const textArg = ctx => (ctx.args || []).join(' ').replace(/@\d{5,20}/g, '').replace(/https?:\/\/\S+/g, '').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const quotedText = ctx => { const q = ctx.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage; return String(q?.conversation || q?.extendedTextMessage?.text || '').replace(/[*_~`]/g, '').trim().slice(0, 200); };
  const handle = jid => '@' + jid.split('@')[0];
  function targetOf(sock, ctx) {
    const bots = botJids(sock).map(jid => jid.split('@')[0]);
    const jid = mentionsOf(ctx.msg).find(item => !bots.includes(item.split('@')[0])) || (() => { const r = replyOf(ctx.msg); return r && !bots.includes(r.split('@')[0]) ? r : null; })();
    return jid ? { jid, key: lobo().store.keyOf(ctx.jid, jid) } : null;
  }
  const zoarHistory = new Map();

  async function aniversario(sock, ctx) {
    const self = me(ctx), args = ctx.args || [], first = fold(args[0]), p = pre(ctx);
    if (!self) return reply(sock, ctx, '❌ Não consegui identificar você agora.');
    if (['remover', 'apagar', 'excluir', 'tirar'].includes(first)) {
      return reply(sock, ctx, store().removeBirthday(ctx.jid, self.key) ? '🗑️ *Aniversário removido.* _O Lobo não vai mais lembrar da data neste grupo._' : 'ℹ️ Você não tinha aniversário cadastrado aqui.');
    }
    if (!args.length) {
      const saved = store().birthday(ctx.jid, self.key);
      return reply(sock, ctx, saved
        ? `🎂 *Seu aniversário aqui:* ${saved.day} de ${MESES[saved.month - 1]}\n_Mudar: ${command(p + 'aniversario 25/12')} • tirar: ${command(p + 'aniversario remover')}_`
        : `🎂 *Cadastre seu aniversário (só se quiser):* ${command(p + 'aniversario 25/12')}\n_Só dia e mês. O ano nunca é pedido nem guardado. Vale só neste grupo._`);
    }
    const date = parseBirthday(args.join(' '));
    if (!date) return reply(sock, ctx, `❌ Data inválida. Use dia/mês, por exemplo ${command(p + 'aniversario 07/09')}.`);
    store().setBirthday(ctx.jid, self.key, self.jid, date.day, date.month);
    return reply(sock, ctx, `🎉 *Anotado!* Seu aniversário é dia ${date.day} de ${MESES[date.month - 1]}.${date.ignoredYear ? '\n🔒 _O ano foi ignorado: o Lobo guarda só dia e mês._' : ''}\n_No dia, a alcateia recebe um aviso para te dar parabéns (se o grupo deixar ligado)._`);
  }

  async function aniversariantes(sock, ctx) {
    const today = brtParts(now()), word = fold((ctx.args || [])[0]);
    const month = word ? MESES.map(fold).findIndex(name => name.startsWith(word.slice(0, 3))) + 1 || (Number(word) >= 1 && Number(word) <= 12 ? Number(word) : 0) : today.month;
    if (!month) return reply(sock, ctx, `❌ Mês inválido. Ex.: ${command(pre(ctx) + 'aniversariantes dezembro')}`);
    const rows = store().month(ctx.jid, month);
    if (!rows.length) return reply(sock, ctx, `🎂 *Aniversariantes de ${MESES[month - 1]}:* ninguém cadastrado ainda.\n_Cadastre o seu com ${command(pre(ctx) + 'aniversario 25/12')}._`);
    const lines = rows.map(row => `${row.day === today.day && month === today.month ? '🎉' : '🎈'} *${String(row.day).padStart(2, '0')}/${String(month).padStart(2, '0')}* — ${handle(row.jid)}`);
    return reply(sock, ctx, card(`🎂 ANIVERSARIANTES DE ${MESES[month - 1].toUpperCase()}`, lines, { tip: '_Só aparece quem se cadastrou. Sem ano, sem idade._', formatNumbers: false }), rows.map(row => row.jid));
  }

  async function cartaoaniversario(sock, ctx) {
    const target = targetOf(sock, ctx), self = me(ctx);
    const who = target || self;
    const name = target ? (store().nickname(ctx.jid, target.key) || textArg(ctx) || handle(target.jid).slice(1)) : (textArg(ctx) || nameOf(ctx));
    try {
      const image = await makeCard({ name, group: ctx.groupName || 'a alcateia' });
      return sock.sendMessage(ctx.jid, { image, caption: `🎂 Feliz aniversário, ${target ? handle(target.jid) : name}! 🐺🌹`, ...(target ? { mentions: [target.jid] } : {}) }, { quoted: ctx.msg });
    } catch {
      return reply(sock, ctx, `🎂 *Feliz aniversário, ${target ? handle(target.jid) : name}!* 🐺🌹\n_Não consegui gerar a imagem agora; vai em texto mesmo, com o mesmo carinho._`, who && target ? [target.jid] : []);
    }
  }

  async function aniversariogrupo(sock, ctx) {
    const word = fold((ctx.args || [])[0]), p = pre(ctx);
    let created = store().settings(ctx.jid).group_created_at;
    if (!created || ['on', 'ligar', 'ativar'].includes(word)) {
      try { const meta = await sock.groupMetadata(ctx.jid); if (meta?.creation) created = Number(meta.creation) * 1000; } catch { /* sem dados do WhatsApp */ }
    }
    if (['on', 'ligar', 'ativar', 'off', 'desligar', 'desativar'].includes(word)) {
      if (!isAdmin(ctx)) return denied(sock, ctx);
      const on = ['on', 'ligar', 'ativar'].includes(word);
      if (on && !created) return reply(sock, ctx, '❌ O WhatsApp não informou a data de criação deste grupo, então não dá para lembrar do aniversário dele.');
      store().setSettings(ctx.jid, { group_anniversary: on, ...(created ? { group_created_at: created } : {}) }, ctx.sender);
      return reply(sock, ctx, on ? '🎂 *Aniversário do grupo ligado.* _No dia, o Lobo comemora com a alcateia._' : '🔕 *Aniversário do grupo desligado.*');
    }
    if (!created) return reply(sock, ctx, 'ℹ️ O WhatsApp não informou a data de criação deste grupo.');
    const c = brtParts(created), t = brtParts(now());
    let years = t.year - c.year; if (t.month < c.month || (t.month === c.month && t.day < c.day)) years--;
    const s = store().settings(ctx.jid);
    return reply(sock, ctx, `🎂 *Este grupo nasceu em ${c.day} de ${MESES[c.month - 1]} de ${c.year}.*\n🐺 Idade: ${years < 1 ? 'menos de 1 ano' : years === 1 ? '1 ano' : years + ' anos'}\n🔔 Aviso no dia: ${s.group_anniversary ? '🟢 ligado' : '🔴 desligado'} _(admins: ${command(p + 'aniversariogrupo on/off')})_`);
  }

  async function aniversarioauto(sock, ctx) {
    const args = (ctx.args || []).map(fold), p = pre(ctx);
    const on = manager().isEnabled(ctx.jid, 'aniversarioauto'), s = store().settings(ctx.jid);
    if (!args.length) return reply(sock, ctx, `🎂 *Parabéns automático:* ${on ? '🟢 ligado' : '🔴 desligado'} • horário: ${String(s.hour).padStart(2, '0')}h (Brasília)\n_Admins: ${command(p + 'aniversarioauto on/off')} • ${command(p + 'aniversarioauto hora 9')}_`);
    if (!isAdmin(ctx)) return denied(sock, ctx);
    if (args[0] === 'hora') {
      const hour = Number(args[1]);
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) return reply(sock, ctx, '❌ Use uma hora de 0 a 23.');
      store().setSettings(ctx.jid, { hour }, ctx.sender);
      return reply(sock, ctx, `⏰ *Parabéns automático às ${String(hour).padStart(2, '0')}h* (Brasília).`);
    }
    if (!['on', 'off', 'ligar', 'desligar'].includes(args[0])) return reply(sock, ctx, `❓ Use ${command(p + 'aniversarioauto on')}, ${command(p + 'aniversarioauto off')} ou ${command(p + 'aniversarioauto hora 9')}.`);
    try { await manager().set(ctx.jid, ['aniversarioauto'], ['on', 'ligar'].includes(args[0]), { actor: await resolveActor(sock, ctx) }); }
    catch (error) { return reply(sock, ctx, `❌ ${error.message}`); }
    return reply(sock, ctx, ['on', 'ligar'].includes(args[0]) ? '🎂 *Parabéns automático ligado.*' : '🔕 *Parabéns automático desligado.* _Os cadastros continuam guardados._');
  }

  async function datascomemorativas(sock, ctx) {
    const t = brtParts(now()), word = fold((ctx.args || [])[0]);
    const month = word ? MESES.map(fold).findIndex(name => name.startsWith(word.slice(0, 3))) + 1 || Number(word) || 0 : t.month;
    if (!month || month > 12) return reply(sock, ctx, `❌ Mês inválido. Ex.: ${command(pre(ctx) + 'datascomemorativas junho')}`);
    const dates = commemorativeDates(t.year).filter(([, m]) => m === month);
    const birthdays = store().month(ctx.jid, month).length;
    const lines = dates.map(([d, , name]) => `${month === t.month && d === t.day ? '👉 ' : ''}*${String(d).padStart(2, '0')}/${String(month).padStart(2, '0')}* — ${name}`);
    if (birthdays) lines.push(`🎂 *${birthdays}* aniversário(s) cadastrado(s) no grupo — ${command(pre(ctx) + 'aniversariantes ' + MESES[month - 1])}`);
    return reply(sock, ctx, card(`📅 DATAS DE ${MESES[month - 1].toUpperCase()} • ${t.year}`, lines.length ? lines : ['_Nenhuma data comemorativa nacional neste mês._'], { formatNumbers: false }));
  }

  async function comemoracao(sock, ctx) {
    const motivo = textArg(ctx), mentions = mentionsOf(ctx.msg).filter(jid => !botJids(sock).map(b => b.split('@')[0]).includes(jid.split('@')[0]));
    if (!motivo && !mentions.length) return reply(sock, ctx, `🎉 O que vamos comemorar? Ex.: ${command(pre(ctx) + 'comemoracao 1000 membros no grupo!')}`);
    const who = mentions.length ? '\n🏆 ' + mentions.map(handle).join(' ') : '';
    return reply(sock, ctx, card('🎉 COMEMORAÇÃO DA ALCATEIA', [`🎊 *${motivo || 'Conquista do grupo!'}*${who}`, pick(COMUNIDADE.celebration), '🎈🎉🐺🌹🎉🎈'], { formatNumbers: false }), mentions);
  }

  async function zoar(sock, ctx) {
    const target = targetOf(sock, ctx), self = me(ctx), p = pre(ctx), engine = lobo();
    if (!target) return reply(sock, ctx, `🤪 Marque ou responda quem vai ser zoado: ${command(p + 'zoar @pessoa')}\n_Só funciona com quem topou zoeira (${command(p + 'permitirinteracoes')}) e não usou ${command(p + 'zoeira off')}._`);
    const settings = engine.store.get(ctx.jid);
    if (!settings.zoeira) return reply(sock, ctx, '🙊 A zoeira do Lobo está desligada neste grupo.');
    const own = self && target.key === self.key;
    if (engine.store.optedOut(ctx.jid, target.key)) return reply(sock, ctx, `🙅 ${handle(target.jid)} pediu para não receber zoeira do Lobo. Respeito total. 🐺`, [target.jid]);
    if (!own && !engine.store.playing(ctx.jid, target.key)) return reply(sock, ctx, `🤝 ${handle(target.jid)} ainda não topou as brincadeiras. Quem quiser entrar usa ${command(p + 'permitirinteracoes')}.`, [target.jid]);
    const key = `${ctx.jid}|${self?.key}`, recent = (zoarHistory.get(key) || []).filter(at => at > now() - 10 * MINUTE);
    if (recent.length >= 3) return reply(sock, ctx, '⏳ Calma, lobo(a)! Três zoeiras a cada 10 minutos já tá bom. 😄');
    recent.push(now()); zoarHistory.set(key, recent);
    if (zoarHistory.size > 2000) zoarHistory.delete(zoarHistory.keys().next().value);
    return reply(sock, ctx, `${pick(COMUNIDADE.zoar).replace('{alvo}', handle(target.jid))}\n> _Zoeira leve e de mentirinha. Não curtiu? ${p}zoeira off_`, [target.jid]);
  }

  async function sarcasmo(sock, ctx) {
    const texto = textArg(ctx) || quotedText(ctx);
    if (!texto) return reply(sock, ctx, `😏 Escreva algo ou responda uma mensagem: ${command(pre(ctx) + 'sarcasmo vou acordar cedo amanhã')}`);
    return reply(sock, ctx, pick(COMUNIDADE.sarcasmo).replace('{texto}', texto));
  }

  async function narrar(sock, ctx) {
    const texto = textArg(ctx) || quotedText(ctx);
    if (!texto) return reply(sock, ctx, `📜 Escreva a frase ou responda uma mensagem: ${command(pre(ctx) + 'narrar hoje eu vou ganhar no quiz')}`);
    return reply(sock, ctx, `📜 *O Narrador da Alcateia conta:*\n\n_E então, ${pick(COMUNIDADE.narrarMomento)}, ${nameOf(ctx)} declarou: “${texto}”._\n\n_${pick(COMUNIDADE.narrarFim)}_`);
  }

  async function memecontexto(sock, ctx) {
    const raw = (ctx.args || []).join(' '), parts = raw.split('|').map(part => part.replace(/@\d{5,20}/g, '').replace(/[*_~`]/g, '').trim().slice(0, 120)).filter(Boolean);
    const texto = parts.length ? parts[0] : quotedText(ctx);
    if (!texto) return reply(sock, ctx, `🖼️ Ex.: ${command(pre(ctx) + 'memecontexto vou dormir cedo hoje')} ou ${command(pre(ctx) + 'memecontexto dieta | pizza às 2h')}`);
    const text = parts.length >= 2 ? pick(COMUNIDADE.meme2).replace('{a}', parts[0]).replace('{b}', parts[1]) : pick(COMUNIDADE.meme1).replace('{nome}', nameOf(ctx)).replace('{texto}', texto);
    return reply(sock, ctx, text);
  }

  async function apelidofun(sock, ctx) {
    const self = me(ctx), args = ctx.args || [], first = fold(args[0]), p = pre(ctx);
    if (!self) return reply(sock, ctx, '❌ Não consegui identificar você agora.');
    if (['definir', 'usar', 'salvar'].includes(first)) {
      const nick = args.slice(1).join(' ').replace(/[@*_~`\n]/g, '').replace(/\s+/g, ' ').trim();
      if (nick.length < 2 || nick.length > 24 || /\d{5,}/.test(nick) || NICK_BLOCK.test(fold(nick))) return reply(sock, ctx, '❌ Apelido inválido: use de 2 a 24 letras, sem números longos nem palavras ofensivas.');
      store().setNickname(ctx.jid, self.key, nick);
      return reply(sock, ctx, `🏷️ *Pronto, ${nick}!* _O Lobo vai te chamar assim neste grupo. Tirar: ${command(p + 'apelidofun remover')}_`);
    }
    if (['remover', 'apagar', 'tirar'].includes(first)) { store().setNickname(ctx.jid, self.key, null); return reply(sock, ctx, '🏷️ *Apelido removido.* _O Lobo volta a usar seu nome do WhatsApp._'); }
    const base = String(ctx.pushName || 'Lobo').replace(/[^\p{L} ]/gu, '').trim().split(' ')[0] || 'Lobo';
    const options = [...new Set(Array.from({ length: 12 }, () => pick(COMUNIDADE.apelidoModelos).replace('{base}', base)))].slice(0, 3);
    const current = store().nickname(ctx.jid, self.key);
    return reply(sock, ctx, [`🏷️ *Sugestões de apelido divertido:*`, ...options.map(option => `▸ ${option}`), current ? `\n_Atual: *${current}*_` : '', `_Escolha (só para você): ${command(p + 'apelidofun definir ' + options[0])}_`].filter(Boolean).join('\n'));
  }

  return { aniversario, aniversariantes, cartaoaniversario, aniversariogrupo, aniversarioauto, datascomemorativas, comemoracao, zoar, sarcasmo, narrar, memecontexto, apelidofun, celebrations };
}

// ── instância do bot ──
let sharedStore = null, sharedCelebrations = null;
const celebrationStore = () => sharedStore || (sharedStore = createCelebrationStore(require('../utils/database').db));
function celebrations() {
  if (sharedCelebrations) return sharedCelebrations;
  sharedCelebrations = createCelebrations({
    store: celebrationStore(),
    allowed: chat => {
      try {
        const manager = require('../activations/manager').manager;
        // Pausa geral e horário de silêncio (!automacoes, !horariosilencio): o parabéns espera; a checagem roda a cada 10 minutos.
        return require('../activations/store').getStore().isBotEnabled(chat) && manager.isEnabled(chat, 'aniversarioauto')
          && !require('../automation/rotinas').resting(chat);
      } catch { return false; }
    },
    log: entry => { try { require('../config/logger').logger.warn({ component: 'comemoracoes', ...entry }, 'Falha ao enviar comemoração.'); } catch { /* sem logger */ } },
  });
  return sharedCelebrations;
}

function registerCommunityCommands(r) {
  const c = createCommunityCommands({ store: celebrationStore, lobo: () => require('./lobo-vivo').loboVivo() });
  const def = (name, category, description, usage, handler, extra = {}) => r({ name, category, description, usage, example: usage, groupOnly: true, handler, ...extra });
  def('aniversario', 'lazer', 'Cadastrar seu aniversário (só dia e mês, voluntário)', '!aniversario [dd/mm|remover]', c.aniversario, { aliases: ['meuaniversario', 'niver'] });
  def('aniversariantes', 'lazer', 'Aniversariantes do mês (só quem se cadastrou)', '!aniversariantes [mês]', c.aniversariantes);
  def('cartaoaniversario', 'lazer', 'Cartão de aniversário em imagem', '!cartaoaniversario [@pessoa]', c.cartaoaniversario, { aliases: ['cartaoniver'], cooldown: 10 });
  def('aniversariogrupo', 'lazer', 'Quando o grupo foi criado e aviso no aniversário dele', '!aniversariogrupo [on|off]', c.aniversariogrupo);
  def('aniversarioauto', 'lazer', 'Parabéns automático: ligar, desligar e horário', '!aniversarioauto [on|off|hora 9]', c.aniversarioauto);
  def('datascomemorativas', 'lazer', 'Datas comemorativas do mês, com as móveis calculadas', '!datascomemorativas [mês]', c.datascomemorativas, { aliases: ['datas', 'feriados'] });
  def('comemoracao', 'lazer', 'Anunciar uma comemoração do grupo', '!comemoracao <motivo> [@pessoas]', c.comemoracao, { aliases: ['celebrar'], cooldown: 20 });
  def('zoar', 'diversao', 'Zoeira leve com quem topou brincar', '!zoar @pessoa', c.zoar, { aliases: ['trollagem', 'trollar'], cooldown: 5 });
  def('sarcasmo', 'diversao', 'Resposta sarcástica (sem ofensa) para um texto', '!sarcasmo <texto>', c.sarcasmo, { cooldown: 3 });
  def('narrar', 'diversao', 'Narração épica de uma frase', '!narrar <texto>', c.narrar, { aliases: ['narracao'], cooldown: 3 });
  def('memecontexto', 'diversao', 'Meme em texto com a sua frase (use | para dois lados)', '!memecontexto <texto> [| texto]', c.memecontexto, { aliases: ['memetexto'], cooldown: 3 });
  def('apelidofun', 'diversao', 'Sugestões e escolha do seu apelido divertido', '!apelidofun [definir nome|remover]', c.apelidofun, { aliases: ['apelidodivertido'] });
}

module.exports = { createCelebrationStore, createCelebrations, createCommunityCommands, registerCommunityCommands, celebrations, celebrationStore, parseBirthday, commemorativeDates, easter, brtParts, birthdayCard };
