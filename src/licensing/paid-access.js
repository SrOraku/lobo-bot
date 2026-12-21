'use strict';
// 🔑 ACESSO PAGO — ligação com o Painel Lobo Bot por CHAVE ASSINADA (não há internet entre o painel e o bot).
//  • O painel gera a chave com o segredo compartilhado; o bot só confere a assinatura com o MESMO segredo
//    (LOBO_ACCESS_SECRET). Sem servidor, sem consulta online. Formato exato:
//      LOBO1.<payload>.<assinatura>
//      payload    = JSON em base64url sem padding: {"v":1,"id":"[A-Za-z0-9_-]{6,64}","days":0..3650,"iat":s,"exp":s}
//                   days 0 = permanente; exp = prazo para RESGATAR (geração + 30 dias)
//      assinatura = HMAC-SHA256(segredo, "LOBO1." + payload) em base64url sem padding
//  • Validação nesta ordem: formato → assinatura (timingSafeEqual) → payload → iat até 300 s no futuro → exp.
//  • Cada chave (campo id) só é resgatada uma vez. A validade começa no resgate; chave nova soma ao saldo.
//  • Acessos em data/access-paid.json (gravação atômica). Valem por PESSOA, em qualquer conversa,
//    pelo telefone e pelo LID (o WhatsApp pode identificar a mesma pessoa pelos dois).
//  • Barreira: sem segredo válido fica DESLIGADA (nada muda no bot). LOBO_ACCESS_REQUIRED=0 desliga mesmo com
//    segredo; =1 obriga mesmo sem segredo. O dono, !menu, !criador, !resgatar e !meuacesso sempre passam.
//    A moderação automática (anti-link, anti-spam…) não passa por aqui: continua valendo para todos.
//  • Nunca guarda nem registra a chave inteira; o segredo só é lido do ambiente.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PREFIX = 'LOBO1';
const DEFAULT_FILE = path.resolve(__dirname, '../../data/access-paid.json');
const PLANS = Object.freeze([7, 30, 90, 0]);
const DAY = 86_400_000;
const LIMITS = Object.freeze({
  secretMin: 16, daysMax: 3650, futureSkew: 300, redeemWindow: 30 * 86_400, segmentMax: 1024,
  keysKept: 20, idsKept: 12, users: 20_000, page: 20, pruneAfter: 7 * 86_400,
  failures: 5, failureWindow: 10 * 60_000, warnEvery: 3 * 60_000, warnPerChat: 6, denyCache: 30_000, tracked: 5_000,
});
const ID = /^[A-Za-z0-9_-]{6,64}$/;
const SEGMENT = /^[A-Za-z0-9_-]+={0,2}$/;
const SIGNATURE = /^[A-Za-z0-9_-]{43}=?$/; // HMAC-SHA256 = 32 bytes = 43 caracteres base64url
const IN_TEXT = /LOBO1\.[A-Za-z0-9_-]+={0,2}\.[A-Za-z0-9_-]+={0,2}/i;
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;
// Ajuda, contato e o próprio resgate nunca ficam atrás da barreira (senão ninguém conseguiria resgatar).
const ALWAYS_OPEN = new Set(['menu', 'criador', 'resgatar', 'meuacesso']);
const TRUE = new Set(['1', 'true', 'on', 'sim', 'yes']);
const FALSE = new Set(['0', 'false', 'off', 'nao', 'não', 'no']);
const coded = (code, message) => Object.assign(new Error(message), { code });

// ── Configuração (lida do ambiente a cada uso: vale o que estiver no .env no último início) ──────────────
function settings(env = process.env) {
  const secret = String(env.LOBO_ACCESS_SECRET ?? '').trim();
  const valid = secret.length >= LIMITS.secretMin;
  const flag = String(env.LOBO_ACCESS_REQUIRED ?? '').trim().toLowerCase();
  const required = TRUE.has(flag) ? true : FALSE.has(flag) ? false : null;
  return { secret: valid ? secret : null, present: secret.length > 0, valid, required, enabled: required ?? valid };
}

// ── Chave ────────────────────────────────────────────────────────────────────────────────────────────────
const sign = (secret, segment) => crypto.createHmac('sha256', secret).update(`${PREFIX}.${segment}`).digest('base64url');

// Mesmo algoritmo do painel (exemplo da especificação): o !acessos gerar produz chaves idênticas às dele.
function createKey(secret, days, { now = Date.now(), id = crypto.randomBytes(9).toString('hex') } = {}) {
  if (!secret || String(secret).length < LIMITS.secretMin) throw coded('ACCESS_SECRET', 'LOBO_ACCESS_SECRET ausente ou curto.');
  if (!PLANS.includes(days)) throw coded('ACCESS_PLAN', 'Plano inválido: use 7, 30, 90 ou 0 (permanente).');
  const iat = Math.floor(now / 1000);
  const payload = { v: 1, id, days, iat, exp: iat + LIMITS.redeemWindow };
  const segment = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { key: `${PREFIX}.${segment}.${sign(secret, segment)}`, payload };
}

// Acha a chave dentro do texto, ignorando negrito/código do WhatsApp, caracteres invisíveis e quebras de linha.
function findKey(text) {
  const raw = String(text ?? '').replace(INVISIBLE, '');
  const found = [];
  for (const source of [raw, raw.replace(/\s+/g, '')]) {
    const match = IN_TEXT.exec(source)?.[0];
    if (match && !found.includes(match)) found.push(match);
  }
  return found;
}

const validPayload = p => !!p && typeof p === 'object' && !Array.isArray(p) && p.v === 1 && typeof p.id === 'string' && ID.test(p.id) &&
  Number.isSafeInteger(p.days) && p.days >= 0 && p.days <= LIMITS.daysMax && Number.isSafeInteger(p.iat) && Number.isSafeInteger(p.exp);

function verifyKey(input, secret, { now = Date.now() } = {}) {
  const fail = (code, payload = null) => ({ ok: false, code, payload });
  const parts = String(input ?? '').trim().split('.');
  // 1. formato: três partes, prefixo LOBO1
  if (parts.length !== 3 || parts[0].toUpperCase() !== PREFIX || !SEGMENT.test(parts[1]) || parts[1].length > LIMITS.segmentMax || !SIGNATURE.test(parts[2])) return fail('FORMAT');
  if (!secret || String(secret).length < LIMITS.secretMin) return fail('NO_SECRET');
  // 2. assinatura, com comparação de tempo constante
  const expected = Buffer.from(sign(secret, parts[1])), given = Buffer.from(parts[2].replace(/=+$/, ''));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return fail('SIGNATURE');
  // 3. payload
  let payload;
  try { payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return fail('PAYLOAD'); }
  if (!validPayload(payload)) return fail('PAYLOAD');
  const clean = { v: 1, id: payload.id, days: payload.days, iat: payload.iat, exp: payload.exp };
  const seconds = Math.floor(now / 1000);
  // 4. gerada no futuro (relógio errado ou chave forjada no tempo)
  if (clean.iat > seconds + LIMITS.futureSkew) return fail('FUTURE', clean);
  // 5. prazo de resgate
  if (seconds >= clean.exp) return fail('EXPIRED', clean);
  return { ok: true, payload: clean };
}

// ── Identidades: telefone (só dígitos) ou LID ("123@lid") ─────────────────────────────────────────────────
function idOf(value) {
  const text = String(value ?? '').trim().toLowerCase();
  const lid = /^(\d{5,20})(?::\d+)?@lid$/.exec(text);
  if (lid) return `${lid[1]}@lid`;
  const phone = /^\+?(\d{8,15})(?::\d+)?(?:@(?:s\.whatsapp\.net|c\.us))?$/.exec(text);
  return phone ? phone[1] : null;
}
const isPhone = id => /^\d{8,15}$/.test(String(id));
// Celulares do Brasil podem estar no WhatsApp com ou sem o nono dígito: a busca considera as duas formas.
function withVariants(ids) {
  const { variants } = require('../security/blacklist');
  const out = new Set();
  for (const id of ids.map(idOf).filter(Boolean)) {
    out.add(id);
    if (isPhone(id)) for (const jid of variants(`${id}@s.whatsapp.net`)) out.add(jid.split('@')[0]);
  }
  return [...out];
}
const earliest = (...values) => { const list = values.filter(Number.isSafeInteger); return list.length ? Math.min(...list) : null; };

function statusOf(record, t) {
  if (!record) return 'none';
  if (record.blocked) return 'blocked';
  if (record.permanent) return 'active';
  if (record.expiresAt && record.expiresAt > t) return 'active';
  return record.expiresAt ? 'expired' : 'none';
}

// ── Armazenamento: data/access-paid.json ─────────────────────────────────────────────────────────────────
function createAccessStore({ file = DEFAULT_FILE, now = Date.now, log = () => {} } = {}) {
  let state = null, index = new Map(), version = 0, broken = false;
  const blank = () => ({ users: new Map(), redeemed: new Map() });
  const safe = v => (Number.isSafeInteger(v) ? v : null);

  function parse(data) {
    const out = blank();
    if (!data || typeof data !== 'object') return out;
    for (const [key, rec] of Object.entries(data.users || {})) {
      if (idOf(key) !== key || !rec || typeof rec !== 'object') continue;
      const permanent = rec.permanent === true;
      out.users.set(key, {
        ids: [...new Set([key, ...(Array.isArray(rec.ids) ? rec.ids.map(idOf).filter(Boolean) : [])])].slice(0, LIMITS.idsKept),
        permanent, expiresAt: permanent ? null : safe(rec.expiresAt), plan: safe(rec.plan), since: safe(rec.since), updatedAt: safe(rec.updatedAt),
        blocked: rec.blocked === true, blockedAt: rec.blocked === true ? safe(rec.blockedAt) : null,
        source: ['chave', 'manual'].includes(rec.source) ? rec.source : null,
        keys: Array.isArray(rec.keys) ? rec.keys.filter(k => typeof k === 'string' && ID.test(k)).slice(-LIMITS.keysKept) : [],
      });
    }
    for (const [id, entry] of Object.entries(data.redeemed || {})) {
      const by = idOf(entry?.by);
      if (ID.test(id) && by && Number.isSafeInteger(entry.exp)) out.redeemed.set(id, { by, at: safe(entry.at), days: safe(entry.days), exp: entry.exp });
    }
    return out;
  }
  const serialize = s => `${JSON.stringify({ version: 1, users: Object.fromEntries(s.users), redeemed: Object.fromEntries(s.redeemed) }, null, 2)}\n`;
  const copy = s => ({
    users: new Map([...s.users].map(([key, rec]) => [key, { ...rec, ids: [...rec.ids], keys: [...rec.keys] }])),
    redeemed: new Map([...s.redeemed].map(([id, entry]) => [id, { ...entry }])),
  });
  function indexOf(s) {
    const map = new Map();
    for (const [key, rec] of s.users) for (const id of [key, ...rec.ids]) if (!map.has(id)) map.set(id, key);
    return map;
  }

  function load() {
    if (state) return state;
    let text = null;
    try { text = fs.readFileSync(file, 'utf8'); } catch (error) {
      if (error.code !== 'ENOENT') { broken = true; log('error', { code: error.code || 'ACCESS_FILE_READ' }, 'Não consegui ler data/access-paid.json.'); }
    }
    if (text !== null) {
      try { state = parse(JSON.parse(text)); } catch { broken = true; log('error', { code: 'ACCESS_FILE_INVALID' }, 'data/access-paid.json está com defeito; tentando a cópia de segurança.'); }
    }
    if (!state && broken) {
      try { state = parse(JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8'))); log('warn', { code: 'ACCESS_FILE_RESTORED' }, 'Acessos restaurados de data/access-paid.json.bak.'); }
      catch { /* sem cópia: começa vazio; o arquivo com defeito é preservado na primeira gravação */ }
    }
    state ??= blank();
    index = indexOf(state);
    return state;
  }

  // Grava numa cópia temporária e troca de uma vez: uma queda no meio nunca deixa o arquivo pela metade.
  function persist(draft) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (broken) { try { fs.renameSync(file, `${file}.corrupt-${now()}`); } catch { /* já não existe */ } broken = false; }
    else { try { fs.copyFileSync(file, `${file}.bak`); fs.chmodSync(`${file}.bak`, 0o600); } catch { /* primeira gravação */ } }
    const temp = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(temp, serialize(draft), { mode: 0o600 });
      fs.renameSync(temp, file);
    } catch (error) {
      try { fs.unlinkSync(temp); } catch { /* nada a limpar */ }
      throw error;
    }
  }

  // Toda mudança trabalha numa cópia: se gravar falhar (disco cheio, permissão), nada muda na memória.
  function mutate(fn) {
    const draft = copy(load());
    const result = fn(draft, now()) || {};
    if (!result.changed) return result;
    persist(draft);
    state = draft; index = indexOf(state); version += 1;
    return result;
  }

  const retarget = (draft, from, to) => { for (const entry of draft.redeemed.values()) if (entry.by === from) entry.by = to; };
  // Duas fichas da mesma pessoa (uma pelo LID, outra pelo telefone): soma o tempo que restava nas duas.
  function combine(a, b, t) {
    const left = rec => (rec.expiresAt && rec.expiresAt > t ? rec.expiresAt - t : 0);
    a.ids = [...new Set([...a.ids, ...b.ids])].slice(0, LIMITS.idsKept);
    if (a.permanent || b.permanent) { a.permanent = true; a.expiresAt = null; }
    else { const rest = left(a) + left(b); a.expiresAt = rest > 0 ? t + rest : (Math.max(a.expiresAt || 0, b.expiresAt || 0) || null); }
    if (b.blocked) { a.blocked = true; a.blockedAt = earliest(a.blockedAt, b.blockedAt) ?? t; }
    a.keys = [...new Set([...a.keys, ...b.keys])].slice(-LIMITS.keysKept);
    a.since = earliest(a.since, b.since);
    if ((b.updatedAt || 0) > (a.updatedAt || 0)) { a.plan = b.plan; a.source = b.source; }
    a.updatedAt = t;
  }
  // Encontra a pessoa (por qualquer identidade, com e sem o nono dígito), junta fichas duplicadas e anota
  // identidades novas e confirmadas (ex.: o LID que acabou de aparecer junto do telefone).
  function attach(draft, ids, primary, t) {
    const known = ids.map(idOf).filter(Boolean), map = indexOf(draft);
    const keys = [...new Set(withVariants(known).map(id => map.get(id)).filter(Boolean))];
    if (!keys.length) return { key: null, changed: false };
    let changed = false, target = keys.find(isPhone) || null;
    const phone = idOf(primary);
    if (!target && phone && isPhone(phone) && !draft.users.has(phone)) {
      // guardada só pelo LID e agora com telefone confirmado: a ficha passa a morar no telefone
      draft.users.set(phone, draft.users.get(keys[0])); draft.users.delete(keys[0]); retarget(draft, keys[0], phone);
      keys[0] = phone; target = phone; changed = true;
    }
    target ??= keys[0];
    const record = draft.users.get(target);
    for (const other of keys) {
      if (other === target || !draft.users.has(other)) continue;
      combine(record, draft.users.get(other), t); draft.users.delete(other); retarget(draft, other, target); changed = true;
    }
    const ids2 = [...new Set([target, ...record.ids, ...known])].slice(0, LIMITS.idsKept);
    if (ids2.length !== record.ids.length || ids2.some((id, i) => id !== record.ids[i])) { record.ids = ids2; changed = true; }
    return { key: target, changed };
  }
  const fresh = (key, ids, t) => ({ ids: [...new Set([key, ...ids.map(idOf).filter(Boolean)])].slice(0, LIMITS.idsKept), permanent: false, expiresAt: null, plan: null, since: t, updatedAt: t, blocked: false, blockedAt: null, source: null, keys: [] });
  function grantDays(record, days, t, source, keyId = null) {
    const before = { permanent: record.permanent, expiresAt: record.expiresAt, active: statusOf({ ...record, blocked: false }, t) === 'active' };
    if (days === 0) { record.permanent = true; record.expiresAt = null; }
    else if (!record.permanent) record.expiresAt = (record.expiresAt && record.expiresAt > t ? record.expiresAt : t) + days * DAY;
    record.plan = days; record.source = source; record.updatedAt = t; record.since ??= t;
    if (keyId) record.keys = [...record.keys.filter(k => k !== keyId), keyId].slice(-LIMITS.keysKept);
    return before;
  }
  const prune = (draft, t) => {
    let removed = 0;
    for (const [id, entry] of draft.redeemed) if (entry.exp < Math.floor(t / 1000) - LIMITS.pruneAfter) { draft.redeemed.delete(id); removed += 1; }
    return removed;
  };
  const view = (key, rec, t) => (rec ? { key, ...rec, ids: [...rec.ids], keys: [...rec.keys], status: statusOf(rec, t) } : null);
  const make = (draft, key, ids, t) => { draft.users.set(key, fresh(key, ids, t)); return draft.users.get(key); };
  const full = draft => draft.users.size >= LIMITS.users;

  return {
    file,
    version: () => version,
    // Consulta (e anota identidades novas). Falha ao gravar não atrapalha a consulta.
    find(ids, primary = null) {
      load();
      const t = now(), wanted = withVariants(ids || []);
      const keys = [...new Set(wanted.map(id => index.get(id)).filter(Boolean))];
      if (!keys.length) return { status: 'none', key: null, record: null };
      let key = keys.find(isPhone) || keys[0];
      // Só copia e grava quando há algo para anotar: fichas para juntar, LID que ganhou telefone ou identidade nova.
      const known = (ids || []).map(idOf).filter(Boolean), phone = idOf(primary), current = state.users.get(key);
      const pending = keys.length > 1 || (!isPhone(key) && phone && isPhone(phone) && !state.users.has(phone))
        || (current.ids.length < LIMITS.idsKept && known.some(id => !current.ids.includes(id)));
      if (pending) {
        try { key = mutate(draft => attach(draft, ids, primary, t)).key || key; }
        catch (error) { log('error', { code: error.code || 'ACCESS_SAVE' }, 'Não consegui anotar a identidade no acesso pago.'); }
      }
      const record = view(key, state.users.get(key), t);
      return { status: record?.status || 'none', key, record };
    },
    redeem({ ids, primary }, payload) {
      return mutate((draft, t) => {
        let changed = prune(draft, t) > 0;
        const link = attach(draft, ids, primary, t);
        changed ||= link.changed;
        const used = draft.redeemed.get(payload.id), mine = !!used && (used.by === link.key || withVariants(ids).includes(used.by));
        const record = link.key ? draft.users.get(link.key) : null;
        if (used) return { changed, status: mine ? 'ALREADY_YOURS' : 'USED', record: view(link.key, record, t), redeemedAt: used.at };
        if (record?.blocked) return { changed, status: 'BLOCKED', record: view(link.key, record, t) };
        // já é permanente: a chave não é gasta (continua valendo para outra pessoa)
        if (record?.permanent) return { changed, status: 'ALREADY_PERMANENT', record: view(link.key, record, t) };
        const key = link.key || idOf(primary);
        if (!key) return { changed, status: 'IDENTITY' };
        if (!record && full(draft)) return { changed, status: 'FULL' };
        const target = record || make(draft, key, ids, t);
        const before = grantDays(target, payload.days, t, 'chave', payload.id);
        draft.redeemed.set(payload.id, { by: key, at: t, days: payload.days, exp: payload.exp });
        return { changed: true, status: 'OK', record: view(key, target, t), before };
      });
    },
    grant({ ids, primary }, days) {
      return mutate((draft, t) => {
        const link = attach(draft, ids, primary, t), key = link.key || idOf(primary);
        let record = link.key ? draft.users.get(link.key) : null;
        if (!key) return { changed: false, status: 'IDENTITY' };
        if (record?.permanent) return { changed: link.changed, status: 'ALREADY_PERMANENT', record: view(key, record, t) };
        if (!record && full(draft)) return { changed: false, status: 'FULL' };
        record ||= make(draft, key, ids, t);
        const before = grantDays(record, days, t, 'manual');
        return { changed: true, status: 'OK', record: view(key, record, t), before };
      });
    },
    block({ ids, primary }) {
      return mutate((draft, t) => {
        const link = attach(draft, ids, primary, t), key = link.key || idOf(primary);
        if (!key) return { changed: false, status: 'IDENTITY' };
        let record = link.key ? draft.users.get(link.key) : null;
        if (record?.blocked) return { changed: link.changed, status: 'ALREADY', record: view(key, record, t) };
        if (!record && full(draft)) return { changed: false, status: 'FULL' };
        record ||= make(draft, key, ids, t);
        record.blocked = true; record.blockedAt = t; record.updatedAt = t;
        return { changed: true, status: 'OK', record: view(key, record, t) };
      });
    },
    unblock(ids) {
      return mutate((draft, t) => {
        const link = attach(draft, ids, null, t), record = link.key ? draft.users.get(link.key) : null;
        if (!record) return { changed: false, status: 'NOT_FOUND' };
        if (!record.blocked) return { changed: link.changed, status: 'NOT_BLOCKED', record: view(link.key, record, t) };
        record.blocked = false; record.blockedAt = null; record.updatedAt = t;
        // ficha que só existia para o bloqueio some (sem acesso e sem chave resgatada)
        if (!record.permanent && !record.expiresAt && !record.keys.length) draft.users.delete(link.key);
        return { changed: true, status: 'OK', record: view(link.key, record, t) };
      });
    },
    remove(ids) {
      return mutate((draft, t) => {
        const link = attach(draft, ids, null, t), record = link.key ? draft.users.get(link.key) : null;
        if (!record) return { changed: false, status: 'NOT_FOUND' };
        const before = view(link.key, record, t);
        // as chaves já resgatadas continuam gastas: remover não permite resgatar a mesma chave de novo
        if (record.blocked) Object.assign(record, { permanent: false, expiresAt: null, plan: null, updatedAt: t });
        else draft.users.delete(link.key);
        return { changed: true, status: 'OK', record: before, keptBlock: record.blocked };
      });
    },
    redeemed: id => { load(); const entry = state.redeemed.get(id); return entry ? { ...entry } : null; },
    list() {
      load();
      const t = now(), order = { active: 0, expired: 1, blocked: 2, none: 3 };
      return [...state.users].map(([key, rec]) => view(key, rec, t))
        .sort((a, b) => order[a.status] - order[b.status] || (a.permanent - b.permanent) || ((a.expiresAt || 0) - (b.expiresAt || 0)) || a.key.localeCompare(b.key));
    },
    stats() {
      const out = { total: 0, active: 0, permanent: 0, expired: 0, blocked: 0, keys: 0 };
      for (const item of this.list()) { out.total += 1; out[item.status] = (out[item.status] || 0) + 1; if (item.status === 'active' && item.permanent) out.permanent += 1; }
      out.keys = state.redeemed.size;
      return out;
    },
  };
}

// ── Textos ───────────────────────────────────────────────────────────────────────────────────────────────
const FORMAT = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const when = ms => FORMAT.format(ms).replace(', ', ' às ');
const planLabel = days => (days === 0 ? 'permanente' : `${days} ${days === 1 ? 'dia' : 'dias'}`);
function remaining(ms) {
  if (ms >= 2 * DAY) return `${Math.floor(ms / DAY)} dias`;
  if (ms >= DAY) { const h = Math.floor((ms - DAY) / 3_600_000); return h ? `1 dia e ${h} h` : '1 dia'; }
  return `${Math.max(1, Math.ceil(ms / 3_600_000))} h`;
}
const maskId = id => (String(id).length > 6 ? `${String(id).slice(0, 4)}…${String(id).slice(-2)}` : '…');

// ── Barreira e comandos ──────────────────────────────────────────────────────────────────────────────────
async function identifyMessage(sock, ctx) {
  const { IdentityResolver, normalizeJid, verifiedMember } = await import('../../addons/alcateia/src/identity.js');
  const key = ctx.msg?.key || null;
  const group = String(key?.remoteJid || ctx.jid || '').endsWith('@g.us');
  const sender = normalizeJid(key ? (key.fromMe ? sock.user?.id : group ? key.participant : key.remoteJid) : ctx.sender) || normalizeJid(ctx.sender);
  if (!sender) return { conflict: true, ids: [], primary: null, phone: null };
  const alt = key ? (key.fromMe ? sock.user?.lid : group ? key.participantAlt : key.remoteJidAlt) : null;
  const owner = String(require('../config').get('BOT_OWNER') || '').replace(/\D/g, '');
  const member = await verifiedMember(new IdentityResolver(sock, `${owner}@s.whatsapp.net`), sender, alt);
  // Telefone alternativo que contradiz o vínculo já confirmado pelo WhatsApp: não confia em nenhum dos dois.
  if (!member) return { conflict: true, ids: [], primary: null, phone: null };
  const phone = idOf(member.phoneNumber);
  const ids = [...new Set([phone, ...[sender, alt, ...(member.aliases || [])].map(idOf)].filter(Boolean))];
  return { conflict: false, ids, primary: phone || idOf(sender), phone };
}
async function resolveDeep(sock, ctx) {
  const actor = await require('../activations/access').resolveActor(sock, ctx);
  return { owner: actor.owner === true, phone: actor.conflict ? null : idOf(actor.phone), conflict: actor.conflict === true };
}

function createPaidAccess({
  store, env = () => process.env, identify = identifyMessage, resolve = resolveDeep, now = Date.now, log = () => {},
  owners = () => require('../utils/owners').ownerNumbers(), lookupNumber = (sock, jid) => require('../security/blacklist').lookup(sock, jid),
  parseNumber = text => require('../security/blacklist').phoneFrom(text), prefix = () => require('../config').get('PREFIX') || '!',
} = {}) {
  const { frameNotice } = require('../menus/render');
  const { command, mono } = require('../ui/text');
  const cfg = () => settings(env());
  const pre = ctx => ctx.PREFIX || prefix();
  const warned = new Map(), perChat = new Map(), denied = new Map(), failures = new Map();
  const trim = map => { if (map.size > LIMITS.tracked) for (const key of [...map.keys()].slice(0, Math.floor(LIMITS.tracked / 2))) map.delete(key); };
  const ownedBy = ids => { const list = owners(); return withVariants((ids || []).filter(isPhone)).some(id => list.includes(id)); };
  const mention = ctx => `@${String(ctx.sender || '').split('@')[0].split(':')[0]}`;
  // No grupo a resposta não cita a mensagem: a citação mostraria a chave de novo depois de apagada.
  const answer = (sock, ctx, title, lines) => (ctx.isGroup
    ? sock.sendMessage(ctx.jid, { text: frameNotice(title, [mention(ctx), ...lines.filter(Boolean)]), mentions: [ctx.sender].filter(Boolean) })
    : sock.sendMessage(ctx.jid, { text: frameNotice(title, lines.filter(Boolean)) }, { quoted: ctx.msg }));
  const reply = (sock, ctx, title, lines) => sock.sendMessage(ctx.jid, { text: frameNotice(title, lines.filter(Boolean)) }, { quoted: ctx.msg });
  const statusLine = (record, t) => {
    if (!record) return null;
    if (record.blocked) return '⛔ *Bloqueado* pelo dono do bot.';
    if (record.permanent) return '♾️ *Ativo — permanente.*';
    if (record.expiresAt > t) return `✅ *Ativo* até *${when(record.expiresAt)}* (faltam ${remaining(record.expiresAt - t)}).`;
    return record.expiresAt ? `⌛ *Vencido* em ${when(record.expiresAt)}.` : null;
  };
  async function who(sock, ctx, { deep = false } = {}) {
    const base = await identify(sock, ctx);
    if (!deep || base.phone) return { ...base, owner: !base.conflict && ownedBy(base.ids) };
    const extra = await resolve(sock, ctx).catch(() => null);
    if (!extra?.phone || extra.conflict) return { ...base, owner: extra?.owner === true || (!base.conflict && ownedBy(base.ids)) };
    const ids = [...new Set([extra.phone, ...base.ids])];
    return { conflict: false, ids, primary: extra.phone, phone: extra.phone, owner: extra.owner === true || ownedBy(ids) };
  }

  function barrierText(reason, record, p) {
    const buy = `💬 Para adquirir ou renovar, fale com o dono: ${command(p + 'criador')}`;
    if (reason === 'blocked') return frameNotice('⛔ ACESSO BLOQUEADO', ['Seu acesso aos comandos foi bloqueado pelo dono do bot.', buy]);
    if (reason === 'expired') return frameNotice('⌛ ACESSO VENCIDO', [`Seu acesso venceu em *${when(record.expiresAt)}*.`, `🔑 Renove com uma chave nova: ${command(p + 'resgatar SUA-CHAVE')}`, buy]);
    if (reason === 'identity') return frameNotice('🔒 ACESSO NECESSÁRIO', ['Não consegui confirmar sua identidade agora. Tente de novo em instantes.', `📋 ${command(p + 'meuacesso')}`]);
    return frameNotice('🔒 ACESSO NECESSÁRIO', ['Para usar os comandos do bot você precisa de *acesso ativo*.', `🔑 Tem uma chave? ${command(p + 'resgatar SUA-CHAVE')}`, `📋 Seu plano: ${command(p + 'meuacesso')}`, buy]);
  }
  async function warn(sock, ctx, key, reason, record) {
    const t = now();
    if (t - (warned.get(key) || 0) < LIMITS.warnEvery) return;
    const recent = (perChat.get(ctx.jid) || []).filter(at => t - at < 60_000);
    if (recent.length >= LIMITS.warnPerChat) return;
    warned.set(key, t); perChat.set(ctx.jid, [...recent, t]); trim(warned); trim(perChat);
    await sock.sendMessage(ctx.jid, { text: barrierText(reason, record, pre(ctx)) }, { quoted: ctx.msg }).catch(() => {});
  }

  // true = pode seguir com o comando. Nunca lança erro.
  async function gate(sock, ctx, name, definition = null) {
    let current;
    try { current = cfg(); } catch { return true; }
    if (!current.enabled || ALWAYS_OPEN.has(name) || definition?.menuShortcut) return true;
    // Ligar/desligar o bot no grupo continua com as permissões de sempre (e o bot desligado segue calado).
    if (ctx.isGroup && require('../activations/policy').isGroupSwitch(name, ctx.args || [])) return true;
    try {
      const base = await identify(sock, ctx);
      if (!base.conflict && ownedBy(base.ids)) return true;
      const cacheKey = `${ctx.jid}|${base.primary || ctx.sender}`, cached = denied.get(cacheKey);
      if (cached && now() - cached.at < LIMITS.denyCache && cached.version === store.version()) { await warn(sock, ctx, cacheKey, cached.reason, cached.record); return false; }
      let found = base.conflict ? null : store.find(base.ids, base.primary);
      if (found?.status === 'active') return true;
      // Antes de barrar: confere o dono e o telefone com os dados do grupo (o LID pode ainda não ter vínculo local).
      const deep = await resolve(sock, ctx).catch(() => null);
      if (deep?.owner) return true;
      if (deep?.phone && !deep.conflict && !base.ids.includes(deep.phone)) {
        found = store.find([deep.phone, ...base.ids], deep.phone);
        if (found?.status === 'active') return true;
      }
      const reason = base.conflict && !deep?.phone ? 'identity' : found?.status || 'none';
      denied.set(cacheKey, { at: now(), version: store.version(), reason, record: found?.record || null }); trim(denied);
      await warn(sock, ctx, cacheKey, reason, found?.record || null);
      return false;
    } catch (error) {
      log('error', { component: 'acesso-pago', code: error.code || error.name }, 'Falha ao conferir o acesso pago.');
      try { if ((await resolve(sock, ctx))?.owner) return true; } catch { /* segue barrado */ }
      await warn(sock, ctx, `${ctx.jid}|${ctx.sender}`, 'identity', null);
      return false;
    }
  }

  const KEY_ERRORS = {
    FORMAT: p => ['🔑 CHAVE INCOMPLETA', ['Não reconheci a chave. Copie ela *inteira*: começa com `LOBO1.` e tem dois pontos no meio.', `*Use:* ${command(p + 'resgatar SUA-CHAVE')}`]],
    SIGNATURE: p => ['❌ CHAVE INVÁLIDA', ['Esta chave não foi gerada para este bot (a assinatura não confere).', `Confira se copiou tudo ou fale com quem vendeu: ${command(p + 'criador')}`]],
    PAYLOAD: p => ['❌ CHAVE INVÁLIDA', ['O conteúdo da chave está fora do padrão.', `Fale com quem vendeu: ${command(p + 'criador')}`]],
    FUTURE: () => ['⏳ CHAVE AINDA NÃO VALE', ['A data de geração da chave está no futuro: o relógio do painel ou do bot está errado.', 'Tente de novo em alguns minutos ou avise o dono.']],
    EXPIRED: (p, payload) => ['⌛ CHAVE VENCIDA', [`O prazo para resgatar esta chave terminou em *${when(payload.exp * 1000)}*.`, `Peça uma chave nova: ${command(p + 'criador')}`]],
  };
  const groupTip = ctx => (ctx.isGroup ? '_Por segurança, resgate no meu privado. Se eu for admin, apago a mensagem com a chave._' : null);

  async function resgatar(sock, ctx) {
    const p = pre(ctx), current = cfg(), candidates = findKey((ctx.args || []).join(' '));
    if (!candidates.length) return answer(sock, ctx, '🔑 RESGATAR CHAVE', [`Envie a chave que você recebeu: ${command(p + 'resgatar SUA-CHAVE')}`, 'A chave começa com `LOBO1.` e vale para uma pessoa só.', `📋 Seu plano: ${command(p + 'meuacesso')}`]);
    try {
      if (!current.secret) return await answer(sock, ctx, '🔧 RESGATE INDISPONÍVEL', ['O resgate de chaves ainda não foi configurado neste bot. Avise o dono.', 'A chave *não* foi usada.', groupTip(ctx)]);
      const quick = await who(sock, ctx);
      const tries = `${quick.primary || ctx.sender}`, t = now();
      const recent = (failures.get(tries) || []).filter(at => t - at < LIMITS.failureWindow);
      if (recent.length >= LIMITS.failures) return await answer(sock, ctx, '⏳ MUITAS TENTATIVAS', [`Aguarde ${Math.ceil((LIMITS.failureWindow - (t - recent[0])) / 60_000)} min antes de tentar outra chave.`, groupTip(ctx)]);
      let verdict = null;
      for (const candidate of candidates) { const attempt = verifyKey(candidate, current.secret, { now: t }); if (attempt.ok) { verdict = attempt; break; } verdict ||= attempt; }
      if (!verdict.ok) {
        failures.set(tries, [...recent, t]); trim(failures);
        log('info', { component: 'acesso-pago', result: verdict.code, key: verdict.payload ? maskId(verdict.payload.id) : null }, 'Chave recusada.');
        const [title, lines] = KEY_ERRORS[verdict.code](p, verdict.payload);
        return await answer(sock, ctx, title, [...lines, groupTip(ctx)]);
      }
      // Só com a chave válida vale a pena a identificação completa (dados do grupo quando o LID não tem vínculo).
      const person = quick.phone ? quick : await who(sock, ctx, { deep: true });
      if (person.conflict || !person.ids.length) return await answer(sock, ctx, '⚠️ TENTE DE NOVO', ['Não consegui confirmar sua identidade agora. A chave *não* foi usada.', 'Tente de novo em instantes (de preferência no meu privado).']);
      let result;
      try { result = store.redeem({ ids: person.ids, primary: person.primary }, verdict.payload); }
      catch (error) {
        log('error', { component: 'acesso-pago', code: error.code || 'ACCESS_SAVE' }, 'Não consegui salvar o resgate.');
        return await answer(sock, ctx, '⚠️ NÃO CONSEGUI SALVAR', ['A chave *não* foi usada. Tente de novo em instantes.', groupTip(ctx)]);
      }
      log('info', { component: 'acesso-pago', result: result.status, key: maskId(verdict.payload.id), days: verdict.payload.days }, 'Resgate de chave.');
      const record = result.record;
      if (result.status === 'OK') {
        const summed = verdict.payload.days > 0 && result.before?.active && !result.before.permanent;
        return await answer(sock, ctx, '✅ ACESSO LIBERADO', [
          `Plano: *${planLabel(verdict.payload.days)}*`,
          record.permanent ? '♾️ Seu acesso agora é *permanente*.' : `Vale até *${when(record.expiresAt)}* (faltam ${remaining(record.expiresAt - now())}).`,
          summed ? `_Os ${verdict.payload.days} dias foram somados ao tempo que você já tinha._` : null,
          `📋 Consulte quando quiser: ${command(p + 'meuacesso')}`,
        ]);
      }
      if (result.status === 'ALREADY_YOURS') return await answer(sock, ctx, 'ℹ️ CHAVE JÁ RESGATADA', ['Você já resgatou esta chave; ela não soma dias de novo.', statusLine(record, now()), 'Para renovar, use uma chave nova.']);
      if (result.status === 'USED') return await answer(sock, ctx, '⛔ CHAVE JÁ USADA', ['Esta chave já foi resgatada por outra pessoa. Cada chave vale para uma pessoa só.', `Fale com quem vendeu: ${command(p + 'criador')}`]);
      if (result.status === 'BLOCKED') return await answer(sock, ctx, '⛔ ACESSO BLOQUEADO', ['Seu acesso está bloqueado pelo dono do bot. A chave *não* foi usada.', `Fale com o dono: ${command(p + 'criador')}`, groupTip(ctx)]);
      if (result.status === 'ALREADY_PERMANENT') return await answer(sock, ctx, '♾️ VOCÊ JÁ É PERMANENTE', ['Seu acesso já é permanente: esta chave *não* foi usada e continua valendo para outra pessoa.', groupTip(ctx)]);
      return await answer(sock, ctx, '⚠️ NÃO FOI POSSÍVEL', ['A chave *não* foi usada. Tente de novo mais tarde ou avise o dono.', groupTip(ctx)]);
    } finally {
      // No grupo, a mensagem com a chave é apagada (só funciona se o bot for admin; sem isso, nada acontece).
      if (ctx.isGroup && ctx.msg?.key) await sock.sendMessage(ctx.jid, { delete: ctx.msg.key }).catch(() => {});
    }
  }

  async function meuacesso(sock, ctx) {
    const p = pre(ctx), current = cfg(), t = now();
    const person = await who(sock, ctx, { deep: true });
    const found = person.conflict ? null : store.find(person.ids, person.primary);
    const record = found?.record || null, line = statusLine(record, t);
    const lines = [];
    if (person.owner) lines.push('👑 Você é *dono* deste bot: passa direto pela barreira, sem chave.');
    if (!current.enabled) lines.push('🔓 O acesso pago está *desligado* neste bot: os comandos estão liberados para todos.');
    if (line) {
      lines.push(line);
      if (record.plan !== null) lines.push(`Último plano: *${planLabel(record.plan)}*${record.source === 'manual' ? ' (liberado pelo dono)' : ''}.`);
      if (record.since) lines.push(`Cliente desde ${when(record.since)}.`);
    } else if (!person.owner) lines.push(person.conflict ? 'Não consegui confirmar sua identidade agora. Tente de novo em instantes.' : 'Você ainda não tem acesso registrado.');
    if (!person.owner && current.secret && record?.status !== 'active' && record?.status !== 'blocked') lines.push(`🔑 Tem uma chave? ${command(p + 'resgatar SUA-CHAVE')}`);
    if (!person.owner) lines.push(`💬 Dono: ${command(p + 'criador')}`);
    return reply(sock, ctx, '🔑 MEU ACESSO', lines);
  }

  // ── !acessos (dono, só no privado: lista e chaves têm dados de clientes) ──
  const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const ACTIONS = { status: 'status', ajuda: 'status', help: 'status', lista: 'lista', listar: 'lista', gerar: 'gerar', criar: 'gerar', testar: 'testar', verificar: 'testar', conferir: 'testar', liberar: 'liberar', bloquear: 'bloquear', desbloquear: 'desbloquear', remover: 'remover' };
  function planArg(text, { any = false } = {}) {
    const value = fold(text);
    if (['permanente', 'perm', 'vitalicio', '0'].includes(value)) return 0;
    if (!/^\d{1,4}$/.test(value)) return null;
    const days = Number(value);
    return any ? (days >= 1 && days <= LIMITS.daysMax ? days : null) : (PLANS.includes(days) ? days : null);
  }
  function targetArg(text) {
    const raw = String(text || '').trim(), lid = /^(\d{5,20})@lid$/i.exec(raw);
    if (lid) return { primary: `${lid[1]}@lid`, ids: [`${lid[1]}@lid`] };
    const jid = /^\+?[\d\s().-]{8,22}$/.test(raw) ? parseNumber(raw) : null;
    return jid ? { primary: jid.split('@')[0], ids: [jid.split('@')[0]] } : null;
  }
  // Confere no WhatsApp (com e sem o nono dígito) e usa o número que o WhatsApp devolveu.
  async function confirmed(sock, target) {
    if (!isPhone(target.primary)) return { target, note: null };
    const found = await lookupNumber(sock, `${target.primary}@s.whatsapp.net`).catch(() => ({ unverified: true }));
    if (found?.missing) return { missing: true };
    const real = idOf(found?.jid);
    if (real && isPhone(real)) return { target: { primary: real, ids: [...new Set([real, ...target.ids])] }, note: null };
    return { target, note: '_Não consegui confirmar o número no WhatsApp agora; guardei como foi digitado (com e sem o nono dígito)._' };
  }
  const shown = item => (isPhone(item.key) ? item.key : `LID ${item.key}`);
  function listLine(item, t) {
    if (item.status === 'blocked') return `⛔ ${mono(shown(item))} • bloqueado${item.permanent ? ' (permanente)' : item.expiresAt > t ? ` (até ${when(item.expiresAt)})` : ''}`;
    if (item.status === 'active') return item.permanent ? `♾️ ${mono(shown(item))} • permanente` : `✅ ${mono(shown(item))} • até ${when(item.expiresAt)} (${remaining(item.expiresAt - t)})`;
    if (item.status === 'expired') return `⌛ ${mono(shown(item))} • venceu ${when(item.expiresAt)}`;
    return `▫️ ${mono(shown(item))} • sem acesso`;
  }

  async function acessos(sock, ctx) {
    const p = pre(ctx), args = (ctx.args || []).map(String), action = ACTIONS[fold(args[0] || 'status')], current = cfg(), t = now();
    if (ctx.isGroup) {
      if (findKey(args.join(' ')).length && ctx.msg?.key) await sock.sendMessage(ctx.jid, { delete: ctx.msg.key }).catch(() => {});
      return sock.sendMessage(ctx.jid, { text: frameNotice('🔑 ACESSOS', [`Use ${command(p + 'acessos')} no meu *privado*: a lista e as chaves têm dados de clientes.`]) });
    }
    if ((ctx.senderLevel ?? 0) < 3) return reply(sock, ctx, '🔑 ACESSOS', ['Somente o dono do bot gerencia os acessos.']);
    const usage = [
      `${command(p + 'acessos lista')} — quem tem acesso, validade e bloqueios`,
      `${command(p + 'acessos gerar 7')} — chave nova (7, 30, 90 ou 0 = permanente)`,
      `${command(p + 'acessos testar CHAVE')} — confere a chave do painel sem gastar`,
      `${command(p + 'acessos liberar 5543999999999 7')} — libera sem chave`,
      `${command(p + 'acessos bloquear 5543999999999')} • ${command(p + 'acessos desbloquear 5543999999999')}`,
      `${command(p + 'acessos remover 5543999999999')} — tira o acesso`,
    ];
    if (!action) return reply(sock, ctx, '🔑 ACESSOS', ['Opção desconhecida.', ...usage]);

    if (action === 'status') {
      const s = store.stats();
      const why = current.required === false ? 'LOBO_ACCESS_REQUIRED=0' : current.required === true ? 'LOBO_ACCESS_REQUIRED=1' : current.valid ? 'segredo configurado' : 'sem segredo válido';
      return reply(sock, ctx, '🔑 ACESSO PAGO', [
        `Barreira: ${current.enabled ? '✅ *ligada*' : '⚪ *desligada*'} (${why})`,
        `Segredo LOBO_ACCESS_SECRET: ${current.valid ? '✅ configurado' : current.present ? `⚠️ curto demais (mínimo ${LIMITS.secretMin} caracteres)` : '❌ não configurado'}`,
        current.enabled && !current.valid ? '_Sem segredo válido nenhuma chave nova é aceita; quem já tem acesso continua usando._' : null,
        `Pessoas: ${mono(s.active)} ativas (${mono(s.permanent)} permanentes) • ${mono(s.expired)} vencidas • ${mono(s.blocked)} bloqueadas`,
        `Chaves resgatadas guardadas: ${mono(s.keys)}`,
        ...usage,
      ]);
    }
    if (action === 'lista') {
      const all = store.list(), pages = Math.max(1, Math.ceil(all.length / LIMITS.page));
      const page = Math.min(pages, Math.max(1, Number.parseInt(args[1], 10) || 1)), rows = all.slice((page - 1) * LIMITS.page, page * LIMITS.page);
      return reply(sock, ctx, '🔑 ACESSOS', [
        rows.length ? rows.map(item => listLine(item, t)).join('\n') : 'Ninguém tem acesso registrado ainda.',
        pages > 1 ? `Página ${mono(page)} de ${mono(pages)} • ${command(p + 'acessos lista ' + (page < pages ? page + 1 : 1))}` : null,
      ]);
    }
    if (action === 'gerar' || action === 'testar') {
      if (!current.secret) return reply(sock, ctx, '🔑 ACESSOS', [current.present ? `O LOBO_ACCESS_SECRET tem menos de ${LIMITS.secretMin} caracteres.` : 'O LOBO_ACCESS_SECRET não está configurado.', 'Cole no `.env` o MESMO valor do Painel Lobo Bot e reinicie o bot.']);
    }
    if (action === 'gerar') {
      const days = planArg(args[1]);
      if (days === null) return reply(sock, ctx, '🔑 GERAR CHAVE', [`Use ${command(p + 'acessos gerar 7')} — planos: 7, 30, 90 ou 0 (permanente).`]);
      const { key, payload } = createKey(current.secret, days, { now: t });
      log('info', { component: 'acesso-pago', key: maskId(payload.id), days }, 'Chave gerada pelo dono.');
      await reply(sock, ctx, '🔑 CHAVE GERADA', [
        `Plano: *${planLabel(days)}* • resgatar até *${when(payload.exp * 1000)}*`,
        'A validade começa quando a pessoa resgatar. Vale para uma pessoa só.',
        `Envie a *próxima mensagem* para quem pagou. A pessoa manda: ${command(p + 'resgatar CHAVE')}`,
      ]);
      return sock.sendMessage(ctx.jid, { text: key });
    }
    if (action === 'testar') {
      const candidates = findKey(args.slice(1).join(' '));
      if (!candidates.length) return reply(sock, ctx, '🔑 TESTAR CHAVE', [`Use ${command(p + 'acessos testar CHAVE')} — confere a chave do painel *sem* gastar.`]);
      let verdict = null;
      for (const candidate of candidates) { const attempt = verifyKey(candidate, current.secret, { now: t }); if (attempt.ok) { verdict = attempt; break; } verdict ||= attempt; }
      if (!verdict.ok) {
        const text = {
          FORMAT: 'Formato não reconhecido: a chave precisa começar com `LOBO1.` e ter três partes separadas por ponto.',
          SIGNATURE: 'A assinatura *não confere*: o LOBO_ACCESS_SECRET deste bot é diferente do painel (ou a chave foi alterada).',
          PAYLOAD: 'A assinatura confere, mas o conteúdo está fora do padrão (v, id, days, iat, exp).',
          FUTURE: 'A assinatura confere, mas a geração está mais de 5 min no futuro: confira o relógio do painel e do servidor.',
          EXPIRED: `A assinatura confere, mas o prazo de resgate venceu em ${verdict.payload ? when(verdict.payload.exp * 1000) : '—'}.`,
        }[verdict.code];
        return reply(sock, ctx, '❌ CHAVE NÃO PASSOU', [text]);
      }
      const used = store.redeemed(verdict.payload.id), { payload } = verdict;
      return reply(sock, ctx, '✅ LIGAÇÃO OK', [
        'A assinatura confere: o segredo deste bot é o *mesmo* do painel.',
        `Plano: *${planLabel(payload.days)}* • gerada em ${when(payload.iat * 1000)} • resgatar até ${when(payload.exp * 1000)}`,
        used ? `Já resgatada por ${mono(isPhone(used.by) ? used.by : 'LID ' + used.by)}${used.at ? ` em ${when(used.at)}` : ''}.` : 'Ainda não resgatada. O teste *não* gasta a chave.',
      ]);
    }

    const target = targetArg(args[1]);
    if (!target) return reply(sock, ctx, '🔑 ACESSOS', [`Informe o número com DDI e DDD, só dígitos: ${command(p + 'acessos ' + args[0] + ' 5543999999999' + (action === 'liberar' ? ' 7' : ''))}`]);
    const label = mono(isPhone(target.primary) ? target.primary : `LID ${target.primary}`);
    try {
      if (action === 'liberar') {
        const days = planArg(args[2], { any: true });
        if (days === null) return reply(sock, ctx, '🔑 LIBERAR', [`Informe os dias (1 a ${LIMITS.daysMax}) ou 0 para permanente: ${command(p + 'acessos liberar ' + target.primary + ' 30')}`]);
        const check = await confirmed(sock, target);
        if (check.missing) return reply(sock, ctx, '🔑 LIBERAR', [`O número ${label} não está no WhatsApp. Confira o DDI e o DDD.`]);
        const result = store.grant(check.target, days);
        if (result.status === 'ALREADY_PERMANENT') return reply(sock, ctx, '🔑 LIBERAR', [`${label} já tem acesso *permanente*. Nada mudou.`]);
        if (result.status !== 'OK') return reply(sock, ctx, '🔑 LIBERAR', ['Não foi possível liberar agora.']);
        log('info', { component: 'acesso-pago', days }, 'Acesso liberado manualmente pelo dono.');
        return reply(sock, ctx, '✅ ACESSO LIBERADO', [
          `${mono(result.record.key)} • plano *${planLabel(days)}*`, statusLine(result.record, now()),
          result.record.blocked ? `⚠️ Esta pessoa está *bloqueada*: use ${command(p + 'acessos desbloquear ' + result.record.key)} para ela voltar a usar.` : null,
          check.note,
        ]);
      }
      if (action === 'bloquear') {
        if (ownedBy(target.ids)) return reply(sock, ctx, '🔑 BLOQUEAR', ['Donos do bot não podem ser bloqueados: o dono sempre passa pela barreira.']);
        const check = await confirmed(sock, target);
        if (check.missing) return reply(sock, ctx, '🔑 BLOQUEAR', [`O número ${label} não está no WhatsApp. Confira o DDI e o DDD.`]);
        if (ownedBy(check.target.ids)) return reply(sock, ctx, '🔑 BLOQUEAR', ['Donos do bot não podem ser bloqueados: o dono sempre passa pela barreira.']);
        const result = store.block(check.target);
        if (result.status === 'ALREADY') return reply(sock, ctx, '⛔ BLOQUEAR', [`${mono(result.record.key)} já estava bloqueado.`]);
        if (result.status !== 'OK') return reply(sock, ctx, '⛔ BLOQUEAR', ['Não foi possível bloquear agora.']);
        log('info', { component: 'acesso-pago' }, 'Pessoa bloqueada no acesso pago.');
        return reply(sock, ctx, '⛔ BLOQUEADO', [`${mono(result.record.key)} não usa mais os comandos, a partir de agora, mesmo com acesso ou chave nova.`, `Desfazer: ${command(p + 'acessos desbloquear ' + result.record.key)}`, check.note]);
      }
      if (action === 'desbloquear') {
        const result = store.unblock(target.ids);
        if (result.status === 'NOT_FOUND') return reply(sock, ctx, '🔓 DESBLOQUEAR', [`Não encontrei ${label} nos acessos.`]);
        if (result.status === 'NOT_BLOCKED') return reply(sock, ctx, '🔓 DESBLOQUEAR', [`${mono(result.record.key)} não estava bloqueado.`]);
        return reply(sock, ctx, '🔓 DESBLOQUEADO', [`${mono(result.record.key)} foi desbloqueado.`, statusLine({ ...result.record, blocked: false }, now()) || '_Sem acesso ativo: precisa resgatar uma chave ou ser liberado._']);
      }
      if (action === 'remover') {
        const result = store.remove(target.ids);
        if (result.status === 'NOT_FOUND') return reply(sock, ctx, '🗑️ REMOVER', [`Não encontrei ${label} nos acessos.`]);
        return reply(sock, ctx, '🗑️ ACESSO REMOVIDO', [`${mono(result.record.key)} não tem mais acesso.`, result.keptBlock ? '_O bloqueio continua; use desbloquear se quiser desfazer._' : null, '_As chaves que essa pessoa já resgatou continuam gastas._']);
      }
    } catch (error) {
      log('error', { component: 'acesso-pago', code: error.code || 'ACCESS_SAVE' }, 'Não consegui salvar a alteração de acesso.');
      return reply(sock, ctx, '⚠️ NÃO CONSEGUI SALVAR', ['Nada foi alterado. Confira o espaço em disco e tente de novo.']);
    }
    return reply(sock, ctx, '🔑 ACESSOS', usage);
  }

  return { gate, commands: { resgatar, meuacesso, acessos }, settings: cfg };
}

// ── Instância real (lazy: sem LOBO_ACCESS_SECRET nada é lido do disco) ──────────────────────────────────
let shared = null;
function logger() {
  try { return require('../utils/helpers').logger; } catch { return null; }
}
const realLog = (level, data, message) => { try { logger()?.[level]?.(data, message); } catch { /* log nunca derruba o comando */ } };
function instance() {
  shared ??= (() => { const store = createAccessStore({ log: realLog }); return { store, ...createPaidAccess({ store, log: realLog }) }; })();
  return shared;
}
// Só para testes: troca a instância real por uma com dependências controladas.
function useInstance(next) { shared = next; }

const gate = (sock, ctx, name, definition) => instance().gate(sock, ctx, name, definition);
// Estado para o cabeçalho do console (nunca o valor do segredo).
function describe(env = process.env) {
  const s = settings(env);
  return { enabled: s.enabled, valid: s.valid, present: s.present, required: s.required };
}

function registerAccessCommands(r) {
  const run = name => (sock, ctx) => instance().commands[name](sock, ctx);
  r({ name: 'resgatar', aliases: ['resgate', 'resgatarchave'], category: 'info', description: 'Resgatar a chave de acesso recebida do dono', usage: '!resgatar SUA-CHAVE', example: '!resgatar LOBO1.xxxx.yyyy', handler: run('resgatar'), cooldown: 5000 });
  r({ name: 'meuacesso', aliases: ['meuplano'], category: 'info', description: 'Ver seu plano de acesso e a validade', usage: '!meuacesso', handler: run('meuacesso'), cooldown: 3000 });
  r({ name: 'acessos', aliases: ['acessopago'], category: 'dono', minLevel: 3, description: 'Dono: acessos pagos (lista, gerar, testar, liberar, bloquear, desbloquear, remover)', usage: '!acessos [lista | gerar 7 | testar CHAVE | liberar NÚMERO DIAS | bloquear NÚMERO | desbloquear NÚMERO | remover NÚMERO]', example: '!acessos gerar 30', handler: run('acessos'), cooldown: 1500 });
}

module.exports = {
  PREFIX, PLANS, LIMITS, ALWAYS_OPEN, settings, createKey, verifyKey, findKey, idOf, withVariants, statusOf,
  createAccessStore, createPaidAccess, gate, describe, registerAccessCommands, instance, useInstance, when, remaining, planLabel,
};
