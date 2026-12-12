'use strict';

// Comunidade (Fase B do roteiro): aniversários, apelido divertido, narrador e meme do contexto.
//
// Tudo é voluntário e fica no grupo onde foi feito:
//  • aniversário: só a própria pessoa cadastra dia e mês; o ano nunca é guardado; apagar é um comando;
//  • parabéns automáticos: uma rotina diária do agendador central (9h de Brasília), uma mensagem por grupo,
//    no máximo uma vez por pessoa por ano, mesmo com reinícios; admins desligam com !aniversario auto off;
//  • apelido: cada pessoa escolhe o próprio; nada de links, números, marcações ou palavrões;
//  • narrador e meme: usam só o texto escrito ou a mensagem respondida; nenhum texto de conversa é salvo.
const { fail } = require('../core/errors');
const { handle, mentionsOf, replyOf, fold } = require('../core/identity');
const { pick } = require('../core/random');
const { sourceText } = require('./utilities');
const { card } = require('../../ui/text');
const { hasBadWord } = require('../../activations/message-rules');
const context = require('../../isolation/context');

const BRT_OFFSET = -3 * 3_600_000; // o Brasil não tem horário de verão desde 2019
const DAY_MS = 86_400_000;
const GREET_FROM = 9, GREET_UNTIL = 22; // parabéns automáticos só entre 9h e 22h de Brasília
const GROUP_KEY = '__grupo__';
const ROUTINE = Object.freeze({ name: 'aniversarios', cron: '0 9 * * *' });
const MAX_LISTED = 15, MAX_GREETED = 12, UPCOMING_DAYS = 30;
const MONTHS = Object.freeze(['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']);
const MONTH_DAYS = Object.freeze([31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
const REMOVE = new Set(['remover', 'apagar', 'excluir', 'deletar', 'sair', 'esquecer']);
const ON = new Set(['on', 'ligar', 'ativar', 'liga', 'sim']), OFF = new Set(['off', 'desligar', 'desativar', 'desliga', 'nao']);
const isAdmin = ctx => (ctx.senderLevel ?? 0) >= require('../../middlewares/permissions').LEVELS.GROUP_ADMIN;
const needAdmin = ctx => { if (!isAdmin(ctx)) fail('FUN_ADMIN', 'Só admins do grupo mudam isso.'); };
const two = value => String(value).padStart(2, '0');

// ── datas em Brasília ──
function brtParts(ms) {
  const date = new Date(ms + BRT_OFFSET);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate(), hour: date.getUTCHours() };
}
const isLeap = year => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
// 29/02 é comemorado em 28/02 nos anos que não são bissextos.
const celebratedDay = (day, month, year) => (month === 2 && day === 29 && !isLeap(year) ? 28 : day);
function daysUntil(day, month, today) {
  const start = Date.UTC(today.year, today.month - 1, today.day);
  for (const year of [today.year, today.year + 1]) {
    const at = Date.UTC(year, month - 1, celebratedDay(day, month, year));
    if (at >= start) return Math.round((at - start) / DAY_MS);
  }
  return 365;
}
const label = (day, month) => `${day} de ${MONTHS[month - 1]}`;
const short = (day, month) => `${two(day)}/${two(month)}`;

const MONTH_WORDS = Object.freeze(Object.fromEntries(MONTHS.flatMap((name, index) => {
  const plain = fold(name);
  return [[plain, index + 1], [plain.slice(0, 3), index + 1]];
})));
/** "25/12", "25-12", "25.12", "25/12/1990", "25 de dezembro", "25 dez". Devolve { day, month, hadYear }. */
function parseBirthday(input) {
  const text = fold(input).replace(/\s+/g, ' ').trim();
  let day, month, hadYear = false;
  const numeric = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{2,4}))?$/.exec(text);
  const written = /^(\d{1,2})\s+(?:de\s+)?([a-z]+)(?:\s+(?:de\s+)?(\d{4}))?$/.exec(text);
  if (numeric) { day = Number(numeric[1]); month = Number(numeric[2]); hadYear = Boolean(numeric[3]); }
  else if (written && MONTH_WORDS[written[2]]) { day = Number(written[1]); month = MONTH_WORDS[written[2]]; hadYear = Boolean(written[3]); }
  else return null;
  if (!(month >= 1 && month <= 12) || !(day >= 1 && day <= MONTH_DAYS[month - 1])) return null;
  return { day, month, hadYear };
}

// ── banco ──
function createCommunityStore(raw, { now = Date.now } = {}) {
  const sql = text => raw.prepare(text);
  const chatOf = chat => context.chatId(chat);
  const birthday = (chat, key) => sql('SELECT member_key AS key,jid,day,month FROM member_birthdays WHERE chat_jid=? AND member_key=?').get(chatOf(chat), key) || null;
  function setBirthday(chat, key, jid, day, month) {
    const at = now();
    sql(`INSERT INTO member_birthdays(chat_jid,member_key,jid,day,month,created_at,updated_at) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(chat_jid,member_key) DO UPDATE SET jid=excluded.jid,day=excluded.day,month=excluded.month,updated_at=excluded.updated_at`).run(chatOf(chat), key, jid, day, month, at, at);
  }
  const removeBirthday = (chat, key) => sql('DELETE FROM member_birthdays WHERE chat_jid=? AND member_key=?').run(chatOf(chat), key).changes > 0;
  const birthdays = chat => sql('SELECT member_key AS key,jid,day,month FROM member_birthdays WHERE chat_jid=? ORDER BY month,day').all(chatOf(chat));
  // Todos os grupos, para a rotina diária. 29/02 entra no dia 28 quando o ano não é bissexto.
  const dueOn = (day, month, year) => sql(`SELECT chat_jid AS chat,member_key AS key,jid,day,month FROM member_birthdays WHERE month=? AND (day=?${month === 2 && day === 28 && !isLeap(year) ? ' OR day=29' : ''}) ORDER BY chat_jid,created_at`).all(month, day);
  function settings(chat) {
    const row = sql('SELECT auto,group_auto FROM birthday_settings WHERE chat_jid=?').get(chatOf(chat));
    return { auto: row ? Boolean(row.auto) : true, groupAuto: row ? Boolean(row.group_auto) : false };
  }
  function setSettings(chat, changes, by) {
    const next = { ...settings(chat), ...changes };
    sql(`INSERT INTO birthday_settings(chat_jid,auto,group_auto,updated_by,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(chat_jid) DO UPDATE SET auto=excluded.auto,group_auto=excluded.group_auto,updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
      .run(chatOf(chat), next.auto ? 1 : 0, next.groupAuto ? 1 : 0, by ? String(by) : null, now());
    return next;
  }
  const groupAutoChats = () => sql('SELECT chat_jid AS chat FROM birthday_settings WHERE group_auto=1').all().map(row => row.chat);
  // Reserva antes de enviar (atômico no SQLite): duas execuções ao mesmo tempo nunca mandam o mesmo parabéns.
  const claim = (chat, key, year) => sql('INSERT OR IGNORE INTO birthday_greetings(chat_jid,member_key,year,at) VALUES(?,?,?,?)').run(chat, key, year, now()).changes > 0;
  const release = (chat, key, year) => sql('DELETE FROM birthday_greetings WHERE chat_jid=? AND member_key=? AND year=?').run(chat, key, year);
  const greeted = (chat, key, year) => Boolean(sql('SELECT 1 FROM birthday_greetings WHERE chat_jid=? AND member_key=? AND year=?').get(chatOf(chat), key, year));

  const nickname = (chat, key) => sql('SELECT nickname FROM fun_nicknames WHERE chat_jid=? AND member_key=?').get(chatOf(chat), key)?.nickname || null;
  function setNickname(chat, key, value) {
    sql(`INSERT INTO fun_nicknames(chat_jid,member_key,nickname,updated_at) VALUES(?,?,?,?)
      ON CONFLICT(chat_jid,member_key) DO UPDATE SET nickname=excluded.nickname,updated_at=excluded.updated_at`).run(chatOf(chat), key, value, now());
  }
  const removeNickname = (chat, key) => sql('DELETE FROM fun_nicknames WHERE chat_jid=? AND member_key=?').run(chatOf(chat), key).changes > 0;
  const nicknames = chat => sql('SELECT member_key AS key,nickname FROM fun_nicknames WHERE chat_jid=? ORDER BY updated_at DESC LIMIT 30').all(chatOf(chat));
  return { birthday, setBirthday, removeBirthday, birthdays, dueOn, settings, setSettings, groupAutoChats, claim, release, greeted, nickname, setNickname, removeNickname, nicknames };
}
const cache = new WeakMap();
function storeOf(fun) {
  if (!cache.has(fun)) cache.set(fun, createCommunityStore(fun.raw, { now: fun.now }));
  return cache.get(fun);
}

// JID atual para marcar a pessoa (o último que ela usou no grupo) e o nome que aparece no texto.
const jidOf = (fun, chat, row) => fun.store.member(chat, row.key)?.jid || row.jid;
function nameOf(fun, chat, row, { mention = true } = {}) {
  const nick = storeOf(fun).nickname(chat, row.key);
  if (!mention) return nick ? `*${nick}*` : 'um(a) lobo(a) da matilha';
  return `${handle(jidOf(fun, chat, row))}${nick ? ` _(${nick})_` : ''}`;
}

// ── !aniversario ──
async function aniversario(fun, sock, ctx, me) {
  const community = storeOf(fun), chat = ctx.jid, prefix = fun.prefix();
  const args = ctx.args || [], first = fold(args[0]);
  const named = mentionsOf(ctx.msg)[0] || replyOf(ctx.msg);
  const today = brtParts(fun.now());

  if (first === 'auto') {
    const word = fold(args[1]);
    if (!ON.has(word) && !OFF.has(word)) {
      const state = community.settings(chat);
      return fun.say(sock, ctx, { title: '🎂 PARABÉNS AUTOMÁTICOS', sections: [`*Membros:* ${state.auto ? '🟢 ligado' : '🔴 desligado'} — _às ${GREET_FROM}h, para quem cadastrou o próprio aniversário_`, `*Aniversário do grupo:* ${state.groupAuto ? '🟢 ligado' : '🔴 desligado'} — _${prefix}aniversariogrupo auto on/off_`], tip: `_Admins: ${prefix}aniversario auto on/off_` });
    }
    needAdmin(ctx);
    const state = community.setSettings(chat, { auto: ON.has(word) }, me.jid);
    return fun.say(sock, ctx, { title: '🎂 PARABÉNS AUTOMÁTICOS', sections: [state.auto ? `🟢 *Ligado.* Todo dia às ${GREET_FROM}h eu parabenizo quem cadastrou o aniversário com ${prefix}aniversario.` : '🔴 *Desligado.* Os cadastros continuam guardados; eu só não mando mais os parabéns sozinho.'] });
  }

  if (REMOVE.has(first)) {
    // Só marcando (@) mira outra pessoa; responder a uma mensagem com "!aniversario remover" apaga o seu.
    let target = me;
    const marked = mentionsOf(ctx.msg)[0];
    if (marked) {
      const other = fun.identity.person(chat, marked);
      if (other.key !== me.key) { needAdmin(ctx); target = other; }
    }
    const removed = community.removeBirthday(chat, target.key);
    const whose = target === me ? 'Seu aniversário' : `O aniversário de ${handle(target.jid)}`;
    return fun.say(sock, ctx, { title: '🎂 ANIVERSÁRIO', sections: [removed ? `🧽 ${whose} foi apagado deste grupo.` : `${whose} não estava cadastrado aqui.`], mentions: target === me ? [] : [target.jid] });
  }

  const typed = args.filter(word => !String(word).startsWith('@')).join(' ').trim();
  if (!typed) {
    if (named) {
      const other = fun.identity.person(chat, named);
      const row = community.birthday(chat, other.key);
      if (!row) return fun.say(sock, ctx, { title: '🎂 ANIVERSÁRIO', sections: [`${handle(other.jid)} ainda não cadastrou o aniversário neste grupo.`, `_Cada pessoa cadastra o próprio: ${prefix}aniversario DD/MM_`], mentions: [other.jid] });
      const left = daysUntil(row.day, row.month, today);
      return fun.say(sock, ctx, { title: '🎂 ANIVERSÁRIO', sections: [`${handle(other.jid)} faz aniversário em *${label(row.day, row.month)}*.`, left === 0 ? '🎉 *É hoje!*' : `⏳ Faltam ${left} dia(s).`], mentions: [other.jid] });
    }
    const row = community.birthday(chat, me.key);
    const left = row && daysUntil(row.day, row.month, today);
    return fun.say(sock, ctx, {
      title: '🎂 SEU ANIVERSÁRIO',
      sections: [
        row ? `📅 *${label(row.day, row.month)}* — ${left === 0 ? '🎉 é hoje!' : `faltam ${left} dia(s)`}` : '_Você ainda não cadastrou seu aniversário neste grupo._',
        `▸ ${prefix}aniversario 25/12 — _cadastrar ou trocar (só dia e mês)_\n▸ ${prefix}aniversario remover — _apagar_\n▸ ${prefix}aniversariantes — _quem faz aniversário_`,
        '🔒 _O ano nunca é guardado. Só você cadastra a sua data, e ela vale só neste grupo._',
      ],
    });
  }
  // Marcar outra pessoa junto com uma data não cadastra para ela (responder a uma mensagem não conta como marcar).
  const marked = mentionsOf(ctx.msg)[0];
  if (marked && fun.identity.person(chat, marked).key !== me.key) {
    fail('FUN_BIRTHDAY_OTHER', `Cada pessoa cadastra o próprio aniversário. Peça para ela usar ${prefix}aniversario DD/MM.`);
  }
  const date = parseBirthday(typed);
  if (!date) fail('FUN_USAGE', `Não entendi a data. Use dia e mês: ${prefix}aniversario 25/12 ou ${prefix}aniversario 25 de dezembro.`);
  community.setBirthday(chat, me.key, me.jid, date.day, date.month);
  const left = daysUntil(date.day, date.month, today);
  return fun.say(sock, ctx, {
    title: '🎂 ANIVERSÁRIO ANOTADO',
    sections: [
      `🐺 ${handle(me.jid)}, guardei *${label(date.day, date.month)}*.`,
      left === 0 ? '🎉 *É hoje! Parabéns!*' : `⏳ Faltam ${left} dia(s). ${community.settings(chat).auto ? `No dia, às ${GREET_FROM}h, a matilha recebe o aviso.` : '_Os parabéns automáticos estão desligados neste grupo._'}`,
      ...(date.hadYear ? ['_O ano que você escreveu foi ignorado: só dia e mês ficam guardados._'] : []),
      `_Apague quando quiser com ${prefix}aniversario remover._`,
    ],
    mentions: [me.jid],
  });
}

// ── !aniversariantes ──
function monthOf(word) {
  const value = fold(word);
  if (/^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 12) return Number(value);
  return MONTH_WORDS[value] || null;
}
async function aniversariantes(fun, sock, ctx) {
  const chat = ctx.jid, prefix = fun.prefix(), today = brtParts(fun.now());
  const all = storeOf(fun).birthdays(chat);
  if (!all.length) return fun.say(sock, ctx, { title: '🎂 ANIVERSARIANTES', sections: ['_Ninguém cadastrou o aniversário neste grupo ainda._', `▸ ${prefix}aniversario 25/12 — _cadastre o seu (só dia e mês)_`] });
  const month = (ctx.args || []).length ? monthOf(ctx.args[0]) : null;
  const mentions = [];
  const lineOf = row => { mentions.push(jidOf(fun, chat, row)); return `🎈 ${short(row.day, row.month)} • ${nameOf(fun, chat, row)}`; };
  if (month) {
    const list = all.filter(row => row.month === month).sort((a, b) => a.day - b.day);
    return fun.say(sock, ctx, {
      title: `🎂 ANIVERSARIANTES DE ${MONTHS[month - 1].toUpperCase()}`,
      sections: [list.length ? list.slice(0, MAX_LISTED).map(lineOf).join('\n') + (list.length > MAX_LISTED ? `\n_…e mais ${list.length - MAX_LISTED}._` : '') : '_Ninguém cadastrado neste mês._'],
      mentions,
    });
  }
  const withDays = all.map(row => ({ ...row, left: daysUntil(row.day, row.month, today) })).sort((a, b) => a.left - b.left);
  const todays = withDays.filter(row => row.left === 0), soon = withDays.filter(row => row.left > 0 && row.left <= UPCOMING_DAYS);
  const soonLine = row => { mentions.push(jidOf(fun, chat, row)); return `📅 ${short(row.day, row.month)} • ${nameOf(fun, chat, row)} — _em ${row.left} dia(s)_`; };
  return fun.say(sock, ctx, {
    title: '🎂 ANIVERSARIANTES',
    sections: [
      todays.length ? `*🎉 HOJE*\n${todays.map(lineOf).join('\n')}` : '_Ninguém faz aniversário hoje._',
      soon.length ? `*📅 PRÓXIMOS ${UPCOMING_DAYS} DIAS*\n${soon.slice(0, MAX_LISTED).map(soonLine).join('\n')}${soon.length > MAX_LISTED ? `\n_…e mais ${soon.length - MAX_LISTED}._` : ''}` : `_Nenhum aniversário nos próximos ${UPCOMING_DAYS} dias._`,
      `👥 *Cadastrados no grupo:* ${all.length}`,
    ],
    tip: `_${prefix}aniversariantes dezembro • ${prefix}aniversario 25/12 • ${prefix}cartaoaniversario @pessoa_`,
    mentions,
  });
}

// ── !aniversariogrupo ──
async function creationOf(sock, chat) {
  try {
    const meta = await sock.groupMetadata(chat);
    const seconds = Number(meta?.creation);
    return Number.isFinite(seconds) && seconds > 1_000_000_000 ? { at: seconds * 1000, subject: String(meta?.subject || '').slice(0, 60) } : null;
  } catch { return null; }
}
function groupAge(createdAt, current) {
  const born = brtParts(createdAt), today = brtParts(current);
  let years = today.year - born.year;
  if (today.month < born.month || (today.month === born.month && today.day < celebratedDay(born.day, born.month, today.year))) years--;
  const days = Math.floor((Date.UTC(today.year, today.month - 1, today.day) - Date.UTC(born.year, born.month - 1, born.day)) / DAY_MS);
  return { born, years: Math.max(0, years), days: Math.max(0, days), left: daysUntil(born.day, born.month, today) };
}
async function aniversariogrupo(fun, sock, ctx, me) {
  const chat = ctx.jid, prefix = fun.prefix(), community = storeOf(fun), args = (ctx.args || []).map(fold);
  if (args[0] === 'auto') {
    if (!ON.has(args[1]) && !OFF.has(args[1])) return fun.say(sock, ctx, { title: '🎉 ANIVERSÁRIO DO GRUPO', sections: [`*Aviso automático no dia:* ${community.settings(chat).groupAuto ? '🟢 ligado' : '🔴 desligado'}`], tip: `_Admins: ${prefix}aniversariogrupo auto on/off_` });
    needAdmin(ctx);
    const state = community.setSettings(chat, { groupAuto: ON.has(args[1]) }, me.jid);
    return fun.say(sock, ctx, { title: '🎉 ANIVERSÁRIO DO GRUPO', sections: [state.groupAuto ? `🟢 *Ligado.* No dia em que o grupo fizer aniversário, às ${GREET_FROM}h, eu aviso a matilha.` : '🔴 *Desligado.* Ninguém recebe aviso automático do aniversário do grupo.'] });
  }
  const created = await creationOf(sock, chat);
  if (!created) fail('FUN_GROUP_DATE', 'O WhatsApp não informou a data de criação deste grupo agora. Tente de novo mais tarde.');
  const age = groupAge(created.at, fun.now());
  const when = `${two(age.born.day)}/${two(age.born.month)}/${age.born.year}`;
  return fun.say(sock, ctx, {
    title: '🎉 ANIVERSÁRIO DO GRUPO',
    sections: [
      `🏕️ *${created.subject || 'Este grupo'}* nasceu em *${when}*.`,
      `🐺 *Idade:* ${age.years} ano(s) • ${age.days} dia(s) de alcateia`,
      age.left === 0 && age.years > 0 ? `🎂 *HOJE O GRUPO FAZ ${age.years} ANO(S)!* Uivem para a lua! 🌕` : `⏳ *Próximo aniversário:* ${label(age.born.day, age.born.month)} — em ${age.left} dia(s)`,
    ],
    tip: `_Aviso automático no dia: ${prefix}aniversariogrupo auto on/off (admins)_`,
  });
}

// ── !cartaoaniversario: imagem feita aqui mesmo (sharp), sem API ──
const xml = value => String(value).replace(/[<>&"']/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]);
const PALETTES = Object.freeze([
  { sky: ['#0b1d3a', '#3a0b4a'], accent: '#ffd166', text: '#ffffff' },
  { sky: ['#06281e', '#0b3a52'], accent: '#7cf2c1', text: '#ffffff' },
  { sky: ['#3a0b1d', '#4a2a0b'], accent: '#ff8fab', text: '#fff4e6' },
]);
const WISHES = Object.freeze(['Que a lua ilumine cada trilha do seu novo ano', 'Muitos uivos, risadas e conquistas para você', 'A matilha inteira celebra a sua vida hoje', 'Que não falte caça boa nem amigos por perto', 'Mais um ano de aventuras na floresta']);
function cardSvg({ name, from, palette, wish }) {
  // Balões em volta do texto (nada passa por cima das letras).
  const balloons = [['#ff4d6d', 110, 165], ['#ffd166', 215, 110], ['#06d6a0', 585, 110], ['#4cc9f0', 690, 165], ['#c77dff', 125, 570], ['#ff8fab', 675, 570]]
    .map(([color, x, y]) => `<ellipse cx="${x}" cy="${y}" rx="42" ry="54" fill="${color}" opacity="0.92"/><path d="M${x} ${y + 54} q -8 25 5 50" stroke="#ffffff" stroke-opacity="0.6" stroke-width="2" fill="none"/>`).join('');
  const stars = [[70, 60], [330, 40], [470, 90], [750, 70], [40, 420], [760, 470], [300, 120], [520, 30]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#ffffff" opacity="0.8"/>`).join('');
  const candles = [360, 400, 440].map(x => `<rect x="${x - 6}" y="560" width="12" height="40" rx="3" fill="#ffffff"/><ellipse cx="${x}" cy="550" rx="7" ry="12" fill="${palette.accent}"/>`).join('');
  return Buffer.from(`<svg width="800" height="800" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${palette.sky[0]}"/><stop offset="1" stop-color="${palette.sky[1]}"/></linearGradient></defs>
<rect width="800" height="800" fill="url(#sky)"/>${stars}<circle cx="400" cy="120" r="60" fill="#fff6d5" opacity="0.95"/>${balloons}
<text x="400" y="330" text-anchor="middle" fill="${palette.accent}" font-size="64" font-weight="bold" font-family="sans-serif">FELIZ ANIVERSÁRIO</text>
<text x="400" y="400" text-anchor="middle" fill="${palette.text}" font-size="46" font-weight="bold" font-family="sans-serif">${xml(name)}</text>
<text x="400" y="455" text-anchor="middle" fill="${palette.text}" font-size="26" font-family="sans-serif" opacity="0.9">${xml(wish)}</text>
<rect x="290" y="600" width="220" height="70" rx="12" fill="#ff8fab"/><rect x="270" y="660" width="260" height="80" rx="14" fill="#c9184a"/>
<path d="M290 630 q 27 20 55 0 q 27 20 55 0 q 27 20 55 0 q 27 20 55 0" stroke="#ffffff" stroke-width="6" fill="none"/>${candles}
<text x="400" y="780" text-anchor="middle" fill="${palette.text}" font-size="22" font-family="sans-serif" opacity="0.75">${xml(from ? 'com carinho de ' + from : 'Lobo Bot • a alcateia celebra')}</text>
</svg>`);
}
async function renderCard(options) {
  return require('sharp')(cardSvg(options)).png().toBuffer();
}
const displayName = value => String(value || '').replace(/[@\n\r*_~`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
async function cartaoaniversario(fun, sock, ctx, me) {
  const chat = ctx.jid, community = storeOf(fun);
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false });
  const name = community.nickname(chat, target.key) || (target.self ? displayName(ctx.pushName) : '') || 'Lobo(a) da matilha';
  const from = target.self ? '' : community.nickname(chat, me.key) || displayName(ctx.pushName);
  const palette = pick(PALETTES, fun.random), wish = pick(WISHES, fun.random);
  const caption = card('🎂 CARTÃO DE ANIVERSÁRIO', [target.self ? `🎉 ${handle(target.jid)}, este cartão é seu!` : `💌 ${handle(me.jid)} mandou um cartão de aniversário para ${handle(target.jid)}!`, `_${wish}._ 🐺`]);
  const mentions = [...new Set([me.jid, target.jid])];
  let image = null;
  try { image = await renderCard({ name, from, palette, wish }); } catch { /* sem sharp ou falha de imagem: o texto abaixo é o cartão */ }
  if (image) return sock.sendMessage(chat, { image, caption, mentions }, { quoted: ctx.msg });
  return sock.sendMessage(chat, { text: caption, mentions }, { quoted: ctx.msg });
}

// ── !apelidofun ──
const BLOCKED_WORDS = Object.freeze(['idiota', 'burro', 'burra', 'otario', 'otaria', 'lixo', 'corno', 'corna', 'puta', 'viado', 'macaco', 'macaca', 'retardado', 'retardada', 'imbecil',
  'vagabundo', 'vagabunda', 'vadia', 'piranha', 'merda', 'bosta', 'caralho', 'porra', 'buceta', 'rola', 'cu', 'foda', 'fdp', 'vsf', 'pqp', 'arrombado', 'arrombada', 'nazista', 'hitler']);
const NICK_NOUNS = Object.freeze(['Uivo', 'Pata', 'Focinho', 'Faísca', 'Trovão', 'Neblina', 'Cometa', 'Pipoca', 'Biscoito', 'Pantufa', 'Lua', 'Rabo-de-Nuvem']);
const NICK_TAILS = Object.freeze(['Lunar', 'da Floresta', 'Turbo', 'de Pelúcia', 'das Estrelas', 'da Madrugada', 'Saltitante', 'Veloz', 'do Norte', 'Neon', 'de Algodão', 'Relâmpago']);
// Palavras proibidas que os admins cadastraram no !palavrao (AntiPalavrão). Leitura direta e sempre atual.
function groupWords(fun, chat) {
  try {
    const row = fun.raw.prepare('SELECT policy FROM group_activations WHERE group_jid=?').get(context.chatId(chat));
    const words = row ? JSON.parse(row.policy)?.options?.badwords : null;
    return Array.isArray(words) ? words.filter(word => typeof word === 'string') : [];
  } catch { return []; } // sem a lista do grupo, vale a lista básica
}
function validNickname(fun, chat, input) {
  const value = String(input || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();
  const length = [...new Intl.Segmenter('pt', { granularity: 'grapheme' }).segment(value)].length;
  if (length < 2 || length > 24) fail('FUN_NICK', 'O apelido precisa ter de 2 a 24 caracteres.');
  if (/@|\d{5,}/.test(value)) fail('FUN_NICK', 'O apelido não pode ter marcação nem número de telefone.');
  if (/https?:|www\.|\b[a-z0-9-]+\.(com|net|org|br|io|me|ly|gg|app|xyz|link|site|info)\b/i.test(value)) fail('FUN_NICK', 'O apelido não pode ter link.');
  if (hasBadWord(value, [...BLOCKED_WORDS, ...groupWords(fun, chat)])) fail('FUN_NICK', 'Esse apelido tem palavra proibida aqui. Escolha um mais leve! 🐾');
  return value;
}
async function apelidofun(fun, sock, ctx, me) {
  const chat = ctx.jid, prefix = fun.prefix(), community = storeOf(fun), args = ctx.args || [], first = fold(args[0]);
  const named = mentionsOf(ctx.msg)[0] || replyOf(ctx.msg);
  if (REMOVE.has(first)) {
    const removed = community.removeNickname(chat, me.key);
    return fun.say(sock, ctx, { title: '🏷️ APELIDO', sections: [removed ? '🧽 Seu apelido foi apagado deste grupo.' : 'Você não tinha apelido aqui.'] });
  }
  if (first === 'lista' || first === 'todos') {
    const list = community.nicknames(chat);
    const mentions = [];
    const lines = list.map(row => { const jid = fun.store.member(chat, row.key)?.jid || row.key; mentions.push(jid); return `🏷️ ${handle(jid)} — *${row.nickname}*`; });
    return fun.say(sock, ctx, { title: '🏷️ APELIDOS DA ALCATEIA', sections: [lines.length ? lines.join('\n') : '_Ninguém escolheu apelido ainda._'], tip: `_${prefix}apelidofun Seu Apelido • ${prefix}apelidofun sortear_`, mentions });
  }
  if (first === 'sortear' || first === 'aleatorio') {
    const value = `${pick(NICK_NOUNS, fun.random)} ${pick(NICK_TAILS, fun.random)}`;
    community.setNickname(chat, me.key, value);
    return fun.say(sock, ctx, { title: '🏷️ APELIDO SORTEADO', sections: [`🎲 ${handle(me.jid)} agora é *${value}* neste grupo!`, `_Não gostou? ${prefix}apelidofun sortear de novo, ou escolha o seu: ${prefix}apelidofun Nome Legal_`], mentions: [me.jid] });
  }
  const typed = args.filter(word => !String(word).startsWith('@')).join(' ').trim();
  if (!typed) {
    if (named) {
      const other = fun.identity.person(chat, named), nick = community.nickname(chat, other.key);
      return fun.say(sock, ctx, { title: '🏷️ APELIDO', sections: [nick ? `${handle(other.jid)} é conhecido(a) aqui como *${nick}*.` : `${handle(other.jid)} não escolheu apelido neste grupo.`], mentions: [other.jid] });
    }
    const nick = community.nickname(chat, me.key);
    return fun.say(sock, ctx, {
      title: '🏷️ SEU APELIDO',
      sections: [nick ? `Você é *${nick}* neste grupo.` : '_Você ainda não tem apelido aqui._',
        `▸ ${prefix}apelidofun Nome Legal — _escolher_\n▸ ${prefix}apelidofun sortear — _apelido de lobo aleatório_\n▸ ${prefix}apelidofun remover • ${prefix}apelidofun lista`,
        '_Só você escolhe o seu apelido. Ele aparece no cartão e nos parabéns de aniversário._'],
    });
  }
  const marked = mentionsOf(ctx.msg)[0];
  if (marked && fun.identity.person(chat, marked).key !== me.key) fail('FUN_NICK_OTHER', 'Cada pessoa escolhe o próprio apelido. Que tal sugerir para ela?');
  const value = validNickname(fun, chat, typed);
  community.setNickname(chat, me.key, value);
  return fun.say(sock, ctx, { title: '🏷️ APELIDO SALVO', sections: [`🐺 ${handle(me.jid)} agora é *${value}* neste grupo!`], mentions: [me.jid] });
}

// ── !narrar ──
const NARRATIONS = Object.freeze([
  '🎙️ E foi assim, numa tarde comum na floresta, que {quem} declarou: _"{texto}"_. Ninguém estava preparado.',
  '📺 *Documentário da Natureza.* Observem {quem} em seu habitat natural. Com cautela, emite o chamado: _"{texto}"_. Fascinante.',
  '⚽ ATENÇÃO, TORCIDA! {quem} pega a palavra, dribla o silêncio e solta: _"{texto}"_! É GOOOL DE MENSAGEM!',
  '🎬 *Trailer.* Num mundo onde ninguém responde no grupo... uma voz se levanta. {quem}. _"{texto}"_. Em breve, em todos os celulares.',
  '📜 Conta a lenda que, sob a lua cheia, {quem} disse: _"{texto}"_ — e a matilha nunca mais foi a mesma.',
  '🌧️ *Novela das nove.* {quem} olha pela janela, uma lágrima escorre, e sussurra: _"{texto}"_. (música dramática)',
  '🛰️ Central da floresta, aqui é o satélite Lua-1. Interceptamos a transmissão de {quem}: _"{texto}"_. Câmbio.',
  '🏆 E o prêmio de frase do dia vai para... {quem}! Com a inesquecível: _"{texto}"_. Aplausos da alcateia! 👏',
]);
async function narrar(fun, sock, ctx, me) {
  const chat = ctx.jid, prefix = fun.prefix(), text = sourceText(ctx);
  if (!text) fail('FUN_USAGE', `Escreva algo ou responda a uma mensagem: ${prefix}narrar cheguei atrasado de novo`);
  const typed = (ctx.args || []).some(word => !String(word).startsWith('@'));
  const author = !typed && replyOf(ctx.msg) ? fun.identity.person(chat, replyOf(ctx.msg)) : me;
  if (author.key !== me.key && fun.store.isBlocked(chat, author.key)) fail('FUN_TARGET_BLOCKED', 'Este participante preferiu não receber brincadeiras.');
  const nick = storeOf(fun).nickname(chat, author.key);
  const who = nick ? `*${nick}*` : author.key === me.key && displayName(ctx.pushName) ? `*${displayName(ctx.pushName)}*` : 'nosso(a) protagonista';
  const line = pick(NARRATIONS, fun.random).replace(/\{quem\}/g, who).replace(/\{texto\}/g, text.replace(/[_*~`]/g, ''));
  return fun.say(sock, ctx, { title: '🎙️ O NARRADOR', sections: [line], tip: '_Narração de brincadeira. Nada do que foi dito fica guardado._' });
}

// ── !memecontexto ──
const MEME_TOPICS = Object.freeze([
  ['sono', /\b(sono|dormir|dormi|cansad|acordar|acordei|cochil|madrugada|insonia)/, ['Eu às 22h: "hoje eu durmo cedo"\nEu às 3h: assistindo vídeo de como fazem lápis 🫠', 'Despertador: *toca*\nEu: "só mais 5 minutinhos"\nEu, 2 horas depois: 🏃💨']],
  ['fome', /\b(fome|comida|comer|pizza|lanche|almoc|janta|hamburguer|churrasco|marmita)/, ['Meu cérebro: foco total\nMeu estômago: e se a gente pensasse em pizza? 🍕', 'Ninguém:\nEu abrindo a geladeira pela 7ª vez esperando comida nova aparecer: 🧊👀']],
  ['trabalho', /\b(trabalho|trabalhar|servico|chefe|reuniao|expediente|planilha|patrao|emprego)/, ['Reunião que podia ser um e-mail: existe\nEu: 🧍 _(fingindo que estou anotando)_', 'Sexta, 17h59: 🧘\nChefe: "rapidinho, só uma coisinha": 💀']],
  ['estudo', /\b(prova|estudar|estudo|escola|faculdade|professor|trabalho em grupo|vestibular|enem|nota)/, ['Professor: "a prova vai ser fácil"\nA prova: 💀', 'Eu estudando: capítulo 1\nA prova: capítulo 7, versão estendida, com spoiler do 8 📚']],
  ['dinheiro', /\b(dinheiro|pix|salario|boleto|conta|grana|pagar|caro|wok|coin|moeda)/, ['Salário: chegou 💸\nBoletos: 👁️👄👁️ _sentimos o cheiro_', 'Eu vendo o preço: 🙂\nEu vendo o meu saldo: 🙃']],
  ['futebol', /\b(futebol|jogo do|time|gol|campeonato|flamengo|corinthians|palmeiras|sao paulo|vasco|gremio|inter)\b/, ['Meu time no primeiro tempo: 🦁\nMeu time no segundo tempo: 🐑', 'Ninguém:\nO comentarista no grupo depois do jogo: _"eu avisei"_ 📣']],
  ['amor', /\b(crush|namor|amor|paquera|ficante|casal|apaixon|beijo)/, ['Crush: "oi"\nEu, já escolhendo o nome do cachorro: 🐶💍', 'Eu: vou ser frio(a) e misterioso(a)\nTambém eu, respondendo em 0,3 segundos: 📱⚡']],
  ['internet', /\b(internet|wifi|wi-fi|sinal|bateria|celular|travou|lag|caiu)/, ['Wi-Fi: 1 barrinha\nEu: levantando o celular pro céu como se fosse o Rei Leão 🦁📶', 'Bateria: 1%\nEu: _"dá tempo de mais um vídeo"_ 🔋💀']],
  ['games', /\b(ranked|partida|jogar|game|gamer|free fire|minecraft|lol|valorant|fortnite|perdi|ganhei)/, ['Eu ganhando: _skill_ 😎\nEu perdendo: _lag, time ruim, mouse com defeito e a lua no lugar errado_ 🌚', 'Só mais uma partida.\n_— eu, 47 partidas atrás_ 🎮']],
  ['clima', /\b(calor|frio|chuva|chovendo|sol|tempo|temperatura|neve)/, ['Calor de 40°: 🥵\nEu: _"melhor que frio"_\nFrio de 15°: 🥶\nEu: _"melhor que calor"_', 'Previsão: céu limpo ☀️\nEu sem guarda-chuva: 🌧️🧍']],
  ['grupo', /\b(grupo|ninguem responde|visualiz|sumiu|sumido|quieto|silencio|vacuo)/, ['Eu: *manda mensagem no grupo*\nO grupo: 🦗🦗🦗', 'Ninguém fala nada o dia inteiro.\n1h da manhã: 147 mensagens novas 📲']],
  ['segunda', /\b(segunda|segunda-feira|domingo a noite|fim de semana|sextou|sexta)/, ['Sexta: 🥳\nDomingo à noite: 😐\nSegunda, 6h: 🧟', 'Ninguém:\nA segunda-feira chegando: 🚂💨']],
]);
const MEME_GENERIC = Object.freeze([
  'Ninguém:\nAbsolutamente ninguém:\n{quem}: _"{texto}"_',
  'Expectativa: uma conversa normal no grupo 🙂\nRealidade: _"{texto}"_ 🤡',
  'Eu lendo _"{texto}"_ às 3h da manhã: 🧐📱',
  'O grupo depois de _"{texto}"_:\n🧍🧍🧍 _(silêncio constrangedor)_',
]);
async function memecontexto(fun, sock, ctx, me) {
  const chat = ctx.jid, prefix = fun.prefix(), text = sourceText(ctx);
  if (!text) fail('FUN_USAGE', `Responda a uma mensagem ou escreva o assunto: ${prefix}memecontexto segunda-feira de novo`);
  const typed = (ctx.args || []).some(word => !String(word).startsWith('@'));
  const author = !typed && replyOf(ctx.msg) ? fun.identity.person(chat, replyOf(ctx.msg)) : me;
  if (author.key !== me.key && fun.store.isBlocked(chat, author.key)) fail('FUN_TARGET_BLOCKED', 'Este participante preferiu não receber brincadeiras.');
  const folded = fold(text);
  const topic = MEME_TOPICS.find(([, rule]) => rule.test(folded));
  const nick = storeOf(fun).nickname(chat, author.key);
  const who = nick || (author.key === me.key && displayName(ctx.pushName)) || 'alguém do grupo';
  const meme = topic ? pick(topic[2], fun.random) : pick(MEME_GENERIC, fun.random).replace(/\{quem\}/g, who).replace(/\{texto\}/g, text.replace(/[_*~`]/g, ''));
  return fun.say(sock, ctx, { title: '🖼️ MEME DO CONTEXTO', sections: [meme, `_Assunto: ${topic ? topic[0] : 'livre'}_ 🐺`], tip: `_Responda a uma mensagem com ${prefix}memecontexto. Nada da conversa fica guardado._` });
}

// ── parabéns automáticos (rotina diária do agendador central) ──
const digitsOf = value => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
function membersOf(meta) {
  const set = new Set();
  for (const item of meta?.participants || []) for (const value of [item?.id, item?.jid, item?.lid, item?.phoneNumber]) { const digits = digitsOf(value); if (digits) set.add(digits); }
  return set;
}
const GREET_LINES = Object.freeze(['Hoje a lua brilha mais forte por vocês! 🌕', 'A matilha inteira uiva em homenagem! 🐺🎶', 'Muita saúde, risadas e caça boa no novo ano! 🍀', 'Que o novo ciclo traga aventuras incríveis! ✨']);
async function greetChat(fun, sock, chat, rows, year, prefix) {
  const community = storeOf(fun);
  const mine = rows.filter(row => community.claim(chat, row.key, year));
  if (!mine.length) return { sent: 0, failed: false };
  let meta = null;
  try { meta = await sock.groupMetadata(chat); } catch { mine.forEach(row => community.release(chat, row.key, year)); return { sent: 0, failed: true }; } // tenta de novo depois
  const present = membersOf(meta);
  // Quem saiu do grupo não é marcado (o cadastro fica até a pessoa ou um admin apagar).
  const here = present.size ? mine.filter(row => present.has(digitsOf(jidOf(fun, chat, row))) || present.has(digitsOf(row.jid)) || present.has(digitsOf(row.key))) : mine;
  if (!here.length) return { sent: 0, failed: false };
  const shown = here.slice(0, MAX_GREETED), mentions = shown.map(row => jidOf(fun, chat, row));
  const text = card('🎂 ANIVERSARIANTES DO DIA', [
    'Hoje é dia de festa na alcateia! 🎉',
    shown.map(row => `🎈 ${nameOf(fun, chat, row)}`).join('\n') + (here.length > shown.length ? `\n_…e mais ${here.length - shown.length}!_` : ''),
    pick(GREET_LINES, fun.random),
  ], { tip: `_Parabenize: ${prefix}parabenizar @pessoa • ${prefix}cartaoaniversario @pessoa_` });
  try { await sock.sendMessage(chat, { text, mentions }); return { sent: here.length, failed: false }; }
  catch { mine.forEach(row => community.release(chat, row.key, year)); return { sent: 0, failed: true }; } // não saiu: fica para a próxima tentativa
}
// A data de criação de um grupo não muda: guardada em memória, reconexões seguidas não consultam o WhatsApp de novo.
const CREATED = new WeakMap();
async function greetGroup(fun, sock, chat, today, current) {
  const community = storeOf(fun);
  if (community.greeted(chat, GROUP_KEY, today.year)) return { sent: 0, failed: false };
  if (!CREATED.has(fun)) CREATED.set(fun, new Map());
  const known = CREATED.get(fun);
  let created = known.get(chat);
  if (!created) {
    created = await creationOf(sock, chat);
    if (created) { if (known.size >= 5000) known.delete(known.keys().next().value); known.set(chat, created); }
  }
  if (!created) return { sent: 0, failed: false };
  const age = groupAge(created.at, current);
  if (age.left !== 0 || age.years < 1 || !community.claim(chat, GROUP_KEY, today.year)) return { sent: 0, failed: false };
  let subject = created.subject;
  try { subject = require('../../utils/group-names').groupNames.nameOf(chat) || subject; } catch { /* fica o nome lido junto com a data */ }
  const text = card('🎉 ANIVERSÁRIO DO GRUPO', [`🏕️ *${subject || 'Este grupo'}* faz *${age.years} ano(s)* hoje!`, 'Obrigado a cada lobo e loba que faz esta alcateia existir. 🐺🌕']);
  try { await sock.sendMessage(chat, { text }); return { sent: 1, failed: false }; } catch { community.release(chat, GROUP_KEY, today.year); return { sent: 0, failed: true }; }
}
/**
 * Roda a rotina uma vez. Idempotente: pode ser chamada no horário, ao reconectar e de novo sem repetir mensagens.
 * `retry: true` quando algum envio falhou: o agendador tenta de novo em 10 minutos (até as 22h).
 */
async function greetBirthdays({ sock, now = Date.now(), allowed = () => true, fun = require('../catalog').sharedFun() } = {}) {
  const today = brtParts(now), result = { members: 0, groups: 0 };
  if (!sock || today.hour < GREET_FROM || today.hour >= GREET_UNTIL) return result;
  const community = storeOf(fun), prefix = fun.prefix();
  const open = chat => { try { return chat.endsWith('@g.us') && allowed(chat) && fun.enabled(chat, 'eventosalcateia'); } catch { return false; } };
  const byChat = new Map();
  for (const row of community.dueOn(today.day, today.month, today.year)) byChat.set(row.chat, [...(byChat.get(row.chat) || []), row]);
  for (const [chat, rows] of byChat) {
    if (!open(chat) || !community.settings(chat).auto) continue;
    const done = await greetChat(fun, sock, chat, rows, today.year, prefix);
    result.members += done.sent;
    if (done.failed) result.retry = true;
  }
  for (const chat of community.groupAutoChats()) {
    if (!open(chat)) continue;
    const done = await greetGroup(fun, sock, chat, today, now);
    result.groups += done.sent;
    if (done.failed) result.retry = true;
  }
  return result;
}
/** Liga a rotina no agendador central (registrar de novo não duplica). */
function schedule(scheduler, { fun } = {}) {
  return scheduler.routine(ROUTINE.name, { cron: ROUTINE.cron, run: options => greetBirthdays({ ...options, ...(fun ? { fun } : {}) }) });
}

/** Próximos aniversários para o !calendarioeventos. */
function upcoming(fun, chat, days = 7) {
  const today = brtParts(fun.now());
  return storeOf(fun).birthdays(chat).map(row => ({ ...row, left: daysUntil(row.day, row.month, today) })).filter(row => row.left <= days).sort((a, b) => a.left - b.left)
    .map(row => ({ ...row, jid: jidOf(fun, chat, row), when: short(row.day, row.month), name: nameOf(fun, chat, row) }));
}

function definitions() {
  const eventos = { group: 'eventos', feature: 'eventosalcateia', groupOnly: true };
  return [
    { ...eventos, name: 'aniversario', aliases: ['niver', 'meuaniversario'], emoji: '🎂', description: 'Cadastrar o seu aniversário (só dia e mês) e ganhar parabéns no dia', usage: '!aniversario [DD/MM|remover|@pessoa|auto on/off]', run: aniversario },
    { ...eventos, name: 'aniversariantes', aliases: ['aniversarios', 'nivers'], emoji: '🎈', description: 'Aniversariantes de hoje, dos próximos 30 dias ou de um mês', usage: '!aniversariantes [mês]', run: aniversariantes },
    { ...eventos, name: 'aniversariogrupo', aliases: ['nivergrupo', 'idadegrupo'], emoji: '🏕️', description: 'Quando o grupo nasceu, a idade e o próximo aniversário', usage: '!aniversariogrupo [auto on/off]', run: aniversariogrupo },
    { ...eventos, name: 'cartaoaniversario', aliases: ['cartaoniver', 'cartaoparabens'], emoji: '💌', description: 'Cartão de aniversário em imagem, feito na hora', usage: '!cartaoaniversario [@pessoa]', run: cartaoaniversario },
    { group: 'brincadeiras', feature: 'brincadeiras', groupOnly: true, name: 'apelidofun', aliases: ['meuapelido', 'apelido'], emoji: '🏷️', description: 'Escolher (ou sortear) o seu apelido divertido no grupo', usage: '!apelidofun [apelido|sortear|lista|remover]', run: apelidofun },
    { group: 'multimidia', feature: 'multimidia', groupOnly: true, name: 'narrar', aliases: ['narrador', 'narracao'], emoji: '🎙️', description: 'O narrador dramatiza a frase ou a mensagem respondida', usage: '!narrar <texto> (ou responda a uma mensagem)', run: narrar },
    { group: 'multimidia', feature: 'multimidia', groupOnly: true, name: 'memecontexto', aliases: ['memedocontexto', 'memeassunto'], emoji: '🖼️', description: 'Meme em texto sobre o assunto da mensagem respondida', usage: '!memecontexto <assunto> (ou responda a uma mensagem)', run: memecontexto },
  ];
}

module.exports = { definitions, schedule, greetBirthdays, upcoming, parseBirthday, daysUntil, brtParts, validNickname, createCommunityStore, cardSvg, ROUTINE, GREET_FROM };
