'use strict';
// Lista negra por grupo (!ln). Quem entra nela:
//   • é removido do grupo na hora, se estiver lá (pelo mesmo caminho confirmado do !ban);
//   • tem os comandos do bot bloqueados neste grupo (o mesmo bloqueio do !ban);
//   • é removido automaticamente se voltar a entrar (link, convite ou adição), sem boas-vindas nem bônus de entrada.
// Cada grupo tem a sua própria lista. Pessoas protegidas (dono do bot, criador do grupo, o próprio bot e quem tem
// autorização igual ou maior que a de quem pede) não podem entrar nela.
const { frameNotice } = require('../menus/render');
const { command } = require('../ui/text');
const { selection, saveBan, feedback } = require('../commands/group-removal');
const { validateParticipantResults } = require('./groups/participant-results');

const LIMIT = 500;
const PAGE = 40;
const NOTICE_COOLDOWN = 10 * 60_000;
const LOOKUP_TIMEOUT = 8_000;
const PHONE = /^\d{8,15}@s\.whatsapp\.net$/;
const ID = /^\d{5,20}@(?:s\.whatsapp\.net|lid)$/;
const rawDatabase = db => db?.[Symbol.for('lobo.rawDatabase')] || db;
const coded = (code, message) => Object.assign(new Error(message), { code });
const plain = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

function normalize(value) {
  const text = String(value || '').trim().toLowerCase().replace(/:\d+(?=@)/, '').replace(/@c\.us$/, '@s.whatsapp.net');
  return ID.test(text) ? text : null;
}

/** Número digitado → JID de telefone. Com 10 ou 11 dígitos (DDD + número) o bot assume Brasil e põe o 55; com "+" na frente, usa como veio. */
function phoneFrom(text) {
  const raw = String(text || '').trim();
  let digits = raw.replace(/\D/g, '');
  if (!/^@?\+/.test(raw) && (digits.length === 10 || digits.length === 11)) digits = '55' + digits;
  return digits.length >= 11 && digits.length <= 15 ? digits + '@s.whatsapp.net' : null;
}

/** Celulares do Brasil podem estar no WhatsApp com ou sem o nono dígito: guarda as duas formas. */
function variants(jid) {
  const digits = String(jid).split('@')[0], out = [jid];
  if (/^55\d{2}9\d{8}$/.test(digits)) out.push(digits.slice(0, 4) + digits.slice(5) + '@s.whatsapp.net');
  else if (/^55\d{2}[6-9]\d{7}$/.test(digits)) out.push(digits.slice(0, 4) + '9' + digits.slice(4) + '@s.whatsapp.net');
  return out;
}

/** Número parcialmente oculto para listas mostradas no grupo. */
function mask(jid) {
  const digits = String(jid).split('@')[0];
  return digits.length > 8 ? digits.slice(0, 4) + '•'.repeat(digits.length - 8) + digits.slice(-4) : '••••';
}

function createBlacklist(database, { now = Date.now } = {}) {
  const db = rawDatabase(database);
  let ready;
  const has = () => (ready ??= Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='group_blacklist'").get()));
  const parse = row => {
    let aliases = [];
    try { aliases = JSON.parse(row.aliases); } catch { aliases = []; }
    return { user: row.user_jid, aliases: Array.isArray(aliases) ? aliases.map(normalize).filter(Boolean) : [], by: row.added_by, at: row.created_at };
  };
  const count = group => (has() ? db.prepare('SELECT count(*) AS n FROM group_blacklist WHERE group_jid=?').get(group).n : 0);
  function list(group) {
    if (!has()) return [];
    return db.prepare('SELECT * FROM group_blacklist WHERE group_jid=? ORDER BY created_at, user_jid').all(group).map(parse);
  }
  function find(group, ids) {
    const wanted = new Set((ids || []).map(normalize).filter(Boolean));
    if (!wanted.size) return null;
    return list(group).find(entry => [entry.user, ...entry.aliases].some(id => wanted.has(id))) || null;
  }
  /** Inclui (ou completa os identificadores de quem já está). Devolve { added, entry }. */
  function add(group, user, aliases = [], by = null) {
    if (!has()) throw coded('BLACKLIST_UNAVAILABLE', 'A lista negra ainda não está disponível. Reinicie o bot para concluir a atualização.');
    if (!PHONE.test(user)) throw coded('BLACKLIST_IDENTITY', 'Número inválido para a lista negra.');
    const current = find(group, [user, ...aliases]), owner = current?.user || user;
    const merged = [...new Set([...(current?.aliases || []), ...aliases, ...variants(user)].map(normalize).filter(id => id && id !== owner))].slice(0, 16);
    if (current) {
      db.prepare('UPDATE group_blacklist SET aliases=? WHERE group_jid=? AND user_jid=?').run(JSON.stringify(merged), group, owner);
      return { added: false, entry: { ...current, aliases: merged } };
    }
    if (count(group) >= LIMIT) throw coded('BLACKLIST_FULL', `A lista negra deste grupo chegou ao limite de ${LIMIT} números. Remova alguém antes de incluir outro.`);
    const at = now();
    db.prepare('INSERT INTO group_blacklist(group_jid,user_jid,aliases,added_by,created_at) VALUES(?,?,?,?,?)').run(group, user, JSON.stringify(merged), by, at);
    return { added: true, entry: { user, aliases: merged, by, at } };
  }
  const remove = (group, user) => (has() ? db.prepare('DELETE FROM group_blacklist WHERE group_jid=? AND user_jid=?').run(group, user).changes > 0 : false);
  return { list, find, add, remove, count, LIMIT };
}

/** Confere no WhatsApp se o número existe (com e sem o nono dígito). */
async function lookup(sock, phone) {
  if (typeof sock?.onWhatsApp !== 'function') return { unverified: true };
  let timer;
  try {
    const rows = await Promise.race([
      sock.onWhatsApp(...variants(phone).map(jid => jid.split('@')[0])),
      new Promise((_, reject) => { timer = setTimeout(() => reject(coded('LOOKUP_TIMEOUT', 'tempo esgotado')), LOOKUP_TIMEOUT); }),
    ]);
    if (!Array.isArray(rows)) return { unverified: true };
    const jid = rows.filter(row => row?.exists).map(row => normalize(row.jid)).find(id => id && PHONE.test(id));
    return jid ? { jid } : { missing: true };
  } catch { return { unverified: true }; }
  finally { clearTimeout(timer); }
}

/** Recusas da LOBO SECURITY (guardCommand) traduzidas para quem usou o comando. */
function guardMessage(error) {
  const text = String(error?.message || '');
  if (text.startsWith('Aguarde antes de outro comando')) return 'Muitos comandos de administração seguidos. Aguarde alguns segundos e tente de novo.';
  if (text.startsWith('Ações de participantes pausadas')) return 'As remoções estão pausadas pela LOBO SECURITY depois de um incidente. Tente de novo em instantes.';
  if (text.startsWith('Participante protegido')) return 'Essa pessoa é protegida (dono do bot, criador do grupo, o próprio bot ou alguém com autorização igual ou maior que a sua) e não pode entrar na lista negra.';
  if (text.startsWith('Sem autorização') || text.startsWith('Remetente não confirmado')) return 'Só administradores deste grupo podem usar a lista negra.';
  return null;
}

const when = at => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' }).format(at);

function createBlacklistCommand({ service, database, blacklist, prefix, log, now = Date.now } = {}) {
  return async (sock, ctx) => {
    const security = service || require('./groups/service').security();
    const data = database || require('../utils/database');
    const book = blacklist || createBlacklist(data.db, { now });
    const p = prefix || require('../config').get('PREFIX');
    const reply = (title, lines, mentions = []) => sock.sendMessage(ctx.jid, { text: frameNotice(title, lines), mentions }, { quoted: ctx.msg });
    const args = (ctx.args || []).map(String);
    const sub = plain(args[0]);
    const usage = () => reply('⚫ LISTA NEGRA', [
      `${command(p + 'ln @pessoa')} ou ${command(p + 'ln 55DDDNÚMERO')} — bane, remove do grupo e impede de voltar.`,
      'Também funciona respondendo a uma mensagem da pessoa com o comando.',
      `${command(p + 'ln lista')} — quem está na lista deste grupo.`,
      `${command(p + 'ln remover N')} (ou @pessoa / número) — tira da lista e libera os comandos.`,
      '> Só administradores. Dono do bot, criador do grupo e o próprio bot são protegidos.',
    ]);
    const audit = (action, target, result) => security.store.audit(ctx.jid, { actor: ctx.sender, target, action, authorized: true, result });

    try {
      if (['lista', 'ver', 'listar'].includes(sub)) {
        await security.permissions.guardCommand(sock, ctx, 'settings');
        const entries = book.list(ctx.jid);
        if (!entries.length) return reply('⚫ LISTA NEGRA', ['A lista negra deste grupo está vazia.', `Adicione com ${command(p + 'ln @pessoa')} ou ${command(p + 'ln 55DDDNÚMERO')}.`]);
        const pages = Math.max(1, Math.ceil(entries.length / PAGE));
        const page = Math.min(pages, Math.max(1, Number.parseInt(args[1], 10) || 1));
        const start = (page - 1) * PAGE;
        return reply('⚫ LISTA NEGRA', [
          ...entries.slice(start, start + PAGE).map((entry, index) => `${start + index + 1}. ${mask(entry.user)} • desde ${when(entry.at)}`),
          `Total: ${entries.length} de ${LIMIT}${pages > 1 ? ` • página ${page}/${pages} (${p}ln lista ${page < pages ? page + 1 : 1})` : ''}`,
          `> 🔒 Números parcialmente ocultos. Para tirar alguém: ${command(p + 'ln remover N')}.`,
        ]);
      }

      if (['remover', 'tirar', 'retirar', 'desfazer'].includes(sub)) {
        await security.permissions.guardCommand(sock, ctx, 'settings');
        const rest = args.slice(1).join(' ').trim(), entries = book.list(ctx.jid);
        let entry = null;
        if (/^#?\d{1,3}$/.test(rest)) entry = entries[Number(rest.replace('#', '')) - 1] || null;
        else {
          const picked = selection(ctx);
          let ids = [];
          if (picked.jid) {
            const c = await security.permissions.context(sock, ctx.jid, ctx.sender, ctx.msg?.key?.participantAlt, { force: true });
            const member = await c.identify(picked.jid, picked.alternative);
            ids = [picked.jid, picked.alternative, member.jid, member.canonical, ...(member.aliases || [])];
          } else if (phoneFrom(rest)) ids = variants(phoneFrom(rest));
          else return usage();
          entry = book.find(ctx.jid, ids);
        }
        if (!entry) throw coded('BLACKLIST_NOT_FOUND', `Não encontrei essa pessoa na lista negra deste grupo. Veja a lista com ${p}ln lista.`);
        // Libera os comandos só nos perfis que existem neste grupo (sem criar perfis vazios para variações do número).
        const profiles = [entry.user, ...entry.aliases].filter(id => require('../isolation/context').run(ctx.jid, () => data.getUser(id)));
        data.db.transaction(() => {
          book.remove(ctx.jid, entry.user);
          if (profiles.length) saveBan(data, security, ctx, { jid: profiles[0], canonical: entry.user, aliases: profiles }, false);
          audit('BLACKLIST_REMOVE', entry.user, 'SAVED');
        })();
        return reply('✅ SAIU DA LISTA NEGRA', [
          `${mask(entry.user)} saiu da lista negra deste grupo.`,
          'Os comandos do bot foram liberados para essa pessoa aqui.',
          'Isso não readiciona ninguém ao grupo.',
        ]);
      }

      // Incluir: por menção, por resposta ou por número digitado.
      await security.permissions.guardCommand(sock, ctx, 'remove');
      const picked = selection(ctx);
      let phone = null, unverified = false;
      if (!picked.jid) {
        phone = phoneFrom(args.join(' '));
        if (!phone) return usage();
        const found = await lookup(sock, phone);
        if (found.missing) throw coded('BLACKLIST_NOT_ON_WHATSAPP', `Não encontrei o número +${phone.split('@')[0]} no WhatsApp. Confira o DDD e os dígitos.`);
        if (found.jid) phone = found.jid; else unverified = true;
      }
      const c = await security.permissions.context(sock, ctx.jid, ctx.sender, ctx.msg?.key?.participantAlt, { force: true });
      const member = await c.identify(picked.jid || phone, picked.jid ? picked.alternative : null);
      if (!member.known || !PHONE.test(member.canonical || '')) throw coded('BLACKLIST_IDENTITY', `Não consegui confirmar o número dessa pessoa. Tente com o número: ${p}ln 55DDDNÚMERO.`);
      if (!security.permissions.canAct(c, 'remove', member).allowed) {
        throw coded('BLACKLIST_PROTECTED', 'Essa pessoa é protegida (dono do bot, criador do grupo, o próprio bot ou alguém com autorização igual ou maior que a sua) e não pode entrar na lista negra.');
      }
      const aliases = [member.jid, member.canonical, picked.jid, picked.alternative, ...(member.aliases || []), ...(phone ? variants(phone) : [])];
      const saved = data.db.transaction(() => {
        const result = book.add(ctx.jid, member.canonical, aliases, c.actor.canonical || null);
        saveBan(data, security, ctx, member, true);
        audit('BLACKLIST_ADD', member.canonical, result.added ? 'SAVED' : 'UPDATED');
        return result;
      })();
      let removal = member.inGroup ? 'removed' : 'absent', failure = null;
      if (member.inGroup) {
        try { await security.performParticipants(sock, ctx, [member.jid], 'remove'); }
        catch (error) {
          removal = 'failed';
          // O banimento interno e a lista já foram salvos: a mensagem genérica do !ban ("nenhum banimento salvo") não vale aqui.
          failure = error.code === 'WHATSAPP_UNCONFIRMED' ? 'o WhatsApp não confirmou a remoção. Confira as permissões do bot.' : feedback(error);
          (log || require('../config/logger').logger).error({ component: 'blacklist', code: error.code || 'REMOVE_FAILED' }, 'A remoção pela lista negra não foi confirmada.');
        }
      }
      const number = member.canonical.split('@')[0];
      return reply(saved.added ? '⚫ LISTA NEGRA' : '⚫ JÁ ESTAVA NA LISTA NEGRA', [
        `@${number} ${saved.added ? 'entrou na' : 'já estava na'} lista negra deste grupo.`,
        removal === 'removed' ? '🚪 Removido do grupo agora.'
          : removal === 'failed' ? `⚠️ Ainda não consegui remover: ${failure}`
            : '🚪 Não está no grupo agora: se entrar, o bot remove na hora (o bot precisa ser administrador).',
        '🔒 Comandos do bot bloqueados para essa pessoa neste grupo.',
        ...(unverified ? ['_Não consegui confirmar o número no WhatsApp agora; ele foi guardado como digitado (com e sem o nono dígito)._'] : []),
        `> ${command(p + 'ln lista')} • ${command(p + 'ln remover N')}`,
      ], [member.jid]);
    } catch (error) {
      const known = /^BLACKLIST_/.test(error.code || ''), guard = guardMessage(error);
      if (!known && !guard) (log || require('../config/logger').logger).error({ component: 'blacklist', code: error.code || 'BLACKLIST_FAILED' }, 'Comando da lista negra não concluído.');
      return reply('⚠️ LISTA NEGRA', [known ? error.message : guard
        || 'Não foi possível concluir. Confira se você é administrador do grupo e se a pessoa não é protegida (dono do bot, criador do grupo ou o próprio bot).']);
    }
  };
}

const notified = new Map();
function shouldNotify(key, at) {
  const last = notified.get(key);
  if (last && at - last < NOTICE_COOLDOWN) return false;
  if (notified.size > 2000) notified.clear();
  notified.set(key, at);
  return true;
}

const NOTICE = Object.freeze({
  REMOVED: 'está na lista negra deste grupo e foi removido automaticamente.',
  BOT_NOT_ADMIN: 'está na lista negra deste grupo, mas o bot não é administrador para removê-lo. Os comandos do bot continuam bloqueados para essa pessoa.',
  SECURITY_PAUSED: 'está na lista negra, mas as remoções estão pausadas pela LOBO SECURITY. Um administrador pode remover manualmente.',
  PROTECTED: 'está na lista negra, mas hoje é uma pessoa protegida (dono do bot, criador do grupo ou autorização especial) e não foi removido. Revise a lista negra deste grupo.',
  FAILED: 'está na lista negra, mas o WhatsApp não confirmou a remoção. Confira as permissões do bot.',
});

/**
 * Aplica a lista negra numa entrada de participantes. Devolve os identificadores de quem estava na lista, para que
 * o evento de entrada não dê boas-vindas nem bônus a essas pessoas. Não faz nada com o bot pausado no grupo.
 */
async function enforce(sock, update, { service, database, blacklist, now = Date.now } = {}) {
  const group = update?.id, blocked = new Set();
  if (update?.action !== 'add' || !/@g\.us$/.test(group || '') || !database?.db) return blocked;
  const book = blacklist || createBlacklist(database.db, { now });
  if (!book.count(group)) return blocked;
  const security = service || require('./groups/service').security();
  if (security.repository?.isBotEnabled?.(group) === false) return blocked;
  const c = await security.permissions.context(sock, group, sock.user?.id, sock.user?.lid, { force: true });
  for (const value of update.participants || []) {
    const target = typeof value === 'string' ? value : value?.id || value?.lid || value?.phoneNumber;
    const alt = typeof value === 'object' ? value?.phoneNumber : null;
    if (!target) continue;
    const member = await c.identify(target, alt);
    const ids = [target, alt, value?.lid, member.jid, member.canonical, ...(member.aliases || [])].map(normalize).filter(Boolean);
    const entry = book.find(group, ids);
    if (!entry) continue;
    for (const id of ids) blocked.add(id);
    let outcome;
    if (member.isBot || member.globalOwner || member.creator || member.registered || member.trusted) outcome = 'PROTECTED';
    else if (!c.bot.isAdmin) outcome = 'BOT_NOT_ADMIN';
    else if (security.store.get(group).pausedUntil > now()) outcome = 'SECURITY_PAUSED';
    else {
      try {
        await security.engine.operation(sock, group, { action: 'REMOVE', target: member.jid, value: null },
          async () => validateParticipantResults(await sock.groupParticipantsUpdate(group, [member.jid], 'remove'), [member]));
        outcome = 'REMOVED';
      } catch { outcome = 'FAILED'; }
    }
    // Aprende identificadores novos (por exemplo, o LID com que a pessoa entrou) para as próximas entradas.
    try { book.add(group, entry.user, ids, entry.by); } catch { /* a remoção vale mesmo se não der para guardar o apelido */ }
    security.store.audit(group, { actor: c.bot.canonical || null, target: entry.user, action: 'BLACKLIST_ENFORCE', authorized: true, result: outcome });
    if (shouldNotify(group + '|' + entry.user + '|' + outcome, now())) {
      try {
        await sock.sendMessage(group, { text: frameNotice('⚫ LISTA NEGRA', [`@${entry.user.split('@')[0]} ${NOTICE[outcome]}`]), mentions: [member.jid || entry.user] });
      } catch { /* o aviso é cortesia: nunca desfaz a remoção */ }
    }
  }
  return blocked;
}

/** Usado na saída do grupo: quem está na lista negra não recebe mensagem de despedida. */
function isListed(database, group, ids) {
  if (!database?.db || !/@g\.us$/.test(group || '')) return false;
  try { return Boolean(createBlacklist(database.db).find(group, ids)); } catch { return false; }
}

function register(r) {
  const { LEVELS } = require('../middlewares/permissions');
  r({ name: 'ln', aliases: ['listanegra'], category: 'mod', minLevel: LEVELS.GROUP_ADMIN, groupOnly: true,
    description: 'Lista negra: bane, remove e impede a pessoa de voltar ao grupo',
    usage: '!ln @pessoa | !ln 55DDDNÚMERO | !ln lista | !ln remover N', example: '!ln @membro',
    handler: createBlacklistCommand() });
}

module.exports = { createBlacklist, createBlacklistCommand, enforce, isListed, register, phoneFrom, variants, mask, normalize, LIMIT };
