'use strict';
// 🔑 LICENÇA DA INSTALAÇÃO (Painel Lobo Bot) — uma chave libera o bot inteiro, para todos.
//  • Quem aluga o bot cadastra o próprio número como dono (BOT_OWNER). Só esse dono, ou o criador, resgata a chave,
//    UMA vez. Depois o bot funciona para todo mundo, em todos os grupos e no privado, até vencer. Membros e admins
//    nunca precisam de chave nem veem aviso sobre ela.
//  • Formato exato, tudo em base64url sem padding:
//      LOBO2.<payload>.<assinatura>
//      payload    = {"v":2,"id":"[A-Za-z0-9_-]{6,64}","own":"número do dono","days":7|30|90|0,"iat":segundos}
//                   days 0 = permanente; iat = momento da geração, em segundos
//      assinatura = Ed25519 do texto "LOBO2." + payload (os dois primeiros trechos da chave, como aparecem nela)
//  • No código fica só a chave PÚBLICA (PUBLIC_KEY, logo abaixo). O bot nunca gera chaves.
//  • "own" precisa ser o BOT_OWNER (com ou sem o nono dígito). Trocar o BOT_OWNER exige chave nova.
//  • Prazo: conta da geração (iat). As chaves somam em ordem de geração; a mesma chave (id) nunca soma duas vezes.
//    O vencimento sai só das chaves assinadas guardadas em data/licenca.json, conferidas a cada início: apagar
//    ou editar o arquivo nunca dá mais tempo.
//  • PUBLIC_KEY vazia = trava DESLIGADA (o bot funciona normal). Nenhuma opção do .env liga ou desliga a trava:
//    LOBO_ACCESS_SECRET e LOBO_ACCESS_REQUIRED, do formato antigo, não têm mais efeito.
//  • Sem licença ativa nada roda (comandos, proteções, automações, agendamentos, jogos e ações do painel) e o bot
//    só responde ao BOT_OWNER ou ao criador quando um deles manda um comando, pedindo !resgatar CHAVE.
//  • A chave inteira nunca vai para o registro nem para o console. data/access-paid.json (formato antigo) não é lido.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// Chave pública Ed25519 do Painel Lobo Bot. Aceita PEM ("-----BEGIN PUBLIC KEY-----"), os 32 bytes da chave em
// base64, base64url ou hex, a SPKI em base64 ou um JWK. Vazia: trava desligada.
// Com dois painéis gerando chaves, use uma lista: ['pública de um', 'pública do outro'].
const PUBLIC_KEY = '';

const PREFIX = 'LOBO2';
const DEFAULT_FILE = path.resolve(__dirname, '../../data/licenca.json');
const PLANS = Object.freeze([7, 30, 90, 0]);
const DAY = 86_400_000;
const LIMITS = Object.freeze({
  segmentMax: 1024, keyMax: 1200, futureSkew: 300, keys: 200, warnDays: Object.freeze([3, 1]),
  failures: 5, failureWindow: 10 * 60_000, askEvery: 20_000, identityCache: 30_000, tracked: 2_000,
});
const ID = /^[A-Za-z0-9_-]{6,64}$/;
const SEGMENT = /^[A-Za-z0-9_-]+$/;
const IN_TEXT = /LOBO2\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/i;
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');
const REDEEM = new Set(['resgatar', 'resgate', 'resgatarchave']);
const STATUS = new Set(['meuacesso', 'meuplano']);

// ── Chave pública ────────────────────────────────────────────────────────────────────────────────────────
// { off: true } = trava desligada; { invalid: true } = chave com defeito (o bot fica parado); { key } = pronta.
function parsePublicKey(value) {
  if (Array.isArray(value)) {
    const all = value.map(item => parsePublicKey(item)).filter(item => !item.off);
    if (!all.length) return { off: true };
    return all.some(item => item.invalid) ? { invalid: true } : { key: all[0].key, keys: all.map(item => item.key) };
  }
  const text = String(value ?? '').trim();
  if (!text) return { off: true };
  try {
    let key;
    if (text.includes('-----BEGIN')) key = crypto.createPublicKey(text);
    else if (text.startsWith('{')) key = crypto.createPublicKey({ key: JSON.parse(text), format: 'jwk' });
    else {
      const compact = text.replace(/\s+/g, '');
      const raw = /^[0-9a-f]{64}$/i.test(compact) ? Buffer.from(compact, 'hex')
        : /^[A-Za-z0-9+/_-]+={0,2}$/.test(compact) ? Buffer.from(compact.replace(/=+$/, ''), 'base64url') : null;
      if (!raw) return { invalid: true };
      key = crypto.createPublicKey({ key: raw.length === 32 ? Buffer.concat([SPKI_ED25519, raw]) : raw, format: 'der', type: 'spki' });
    }
    return key.asymmetricKeyType === 'ed25519' ? { key } : { invalid: true };
  } catch { return { invalid: true }; }
}

// ── Chave LOBO2 ──────────────────────────────────────────────────────────────────────────────────────────
// Acha a chave no texto, ignorando negrito/código do WhatsApp, caracteres invisíveis e quebras de linha. O "_" do
// itálico fica grudado no fim da assinatura; por isso também vale a versão sem os "_" finais.
function findKey(text) {
  const raw = String(text ?? '').replace(INVISIBLE, '');
  const found = [];
  for (const source of [raw, raw.replace(/\s+/g, '')]) {
    const match = IN_TEXT.exec(source)?.[0];
    for (const candidate of match ? [match, match.replace(/_+$/, '')] : []) if (!found.includes(candidate)) found.push(candidate);
  }
  return found;
}

// Telefone com DDI: de um JID de telefone (5511...@s.whatsapp.net, com ou sem :aparelho) ou de um número digitado
// com espaços, parênteses, pontos ou traços. LID não é telefone.
function digitsOf(value) {
  const text = String(value ?? '').trim();
  const jid = /^(\d{10,15})(?::\d+)?@(?:s\.whatsapp\.net|c\.us)$/.exec(text);
  if (jid) return jid[1];
  return /^\+?(\d{10,15})$/.exec(text.replace(/[\s().-]/g, ''))?.[1] || null;
}
function cleanPayload(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p) || p.v !== 2) return null;
  if (typeof p.id !== 'string' || !ID.test(p.id)) return null;
  const own = typeof p.own === 'number' && Number.isSafeInteger(p.own) ? String(p.own) : typeof p.own === 'string' ? digitsOf(p.own) : null;
  if (!own || !/^\d{10,15}$/.test(own)) return null;
  if (!PLANS.includes(p.days) || !Number.isSafeInteger(p.iat) || p.iat <= 0) return null;
  return { v: 2, id: p.id, own, days: p.days, iat: p.iat };
}

// Ordem: formato → assinatura → conteúdo → geração no futuro. future:false é a conferência das chaves já guardadas.
function verifyKey(input, verifier, { now = Date.now(), future = true } = {}) {
  const fail = (code, payload = null) => ({ ok: false, code, payload });
  const parts = String(input ?? '').trim().split('.');
  if (parts.length !== 3 || parts[0].toUpperCase() !== PREFIX || !SEGMENT.test(parts[1]) || parts[1].length > LIMITS.segmentMax || !SEGMENT.test(parts[2])) return fail('FORMAT');
  const signature = Buffer.from(parts[2], 'base64url');
  if (signature.length !== 64 || signature.toString('base64url') !== parts[2]) return fail('FORMAT');
  if (!verifier?.key) return fail(verifier?.invalid ? 'BROKEN' : 'DISABLED');
  let valid = false;
  try { valid = (verifier.keys || [verifier.key]).some(key => crypto.verify(null, Buffer.from(`${PREFIX}.${parts[1]}`), key, signature)); } catch { valid = false; }
  if (!valid) return fail('SIGNATURE');
  let data;
  try { data = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return fail('PAYLOAD'); }
  const payload = cleanPayload(data);
  if (!payload) return fail('PAYLOAD');
  if (future && payload.iat > Math.floor(now / 1000) + LIMITS.futureSkew) return fail('FUTURE', payload);
  return { ok: true, payload, key: `${PREFIX}.${parts[1]}.${parts[2]}` };
}
const RANK = { FORMAT: 0, DISABLED: 0, BROKEN: 0, SIGNATURE: 1, PAYLOAD: 2, FUTURE: 3 };
function bestVerdict(candidates, verifier, now) {
  let best = null;
  for (const candidate of candidates) {
    const attempt = verifyKey(candidate, verifier, { now });
    if (attempt.ok) return attempt;
    if (!best || RANK[attempt.code] > RANK[best.code]) best = attempt;
  }
  return best || { ok: false, code: 'FORMAT', payload: null };
}

// ── Números: telefone com DDI, com e sem o nono dígito ───────────────────────────────────────────────────
function phoneVariants(value) {
  const digits = digitsOf(value);
  if (!digits) return [];
  return require('../security/blacklist').variants(`${digits}@s.whatsapp.net`).map(jid => jid.split('@')[0]);
}
const sameNumber = (a, b) => { const left = phoneVariants(a); return left.length > 0 && phoneVariants(b).some(item => left.includes(item)); };
const maskNumber = value => { const d = String(value || ''); return d.length > 6 ? `${d.slice(0, 4)}${'•'.repeat(d.length - 6)}${d.slice(-2)}` : '••••'; };

// Vencimento a partir das chaves válidas do dono: em ordem de geração, cada chave começa quando a anterior acaba
// (ou na própria geração, se já tinha acabado). O resultado depende só do conjunto de chaves assinadas.
function chain(entries, owner) {
  const mine = [], ids = new Set();
  for (const entry of entries) if (!ids.has(entry.id) && sameNumber(entry.own, owner)) { ids.add(entry.id); mine.push(entry); }
  mine.sort((a, b) => a.iat - b.iat || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let end = 0, permanent = false;
  for (const entry of mine) {
    if (entry.days === 0) permanent = true;
    else end = Math.max(end, entry.iat * 1000) + entry.days * DAY;
  }
  const last = mine.at(-1) || null;
  return { permanent, end, count: mine.length, plan: permanent ? 0 : last ? last.days : null };
}

// ── Arquivo: data/licenca.json ───────────────────────────────────────────────────────────────────────────
// Guarda as chaves resgatadas (assinadas) e quais avisos de vencimento o dono já recebeu. Gravação atômica.
function createLicenseStore({ file = DEFAULT_FILE, now = Date.now, log = () => {} } = {}) {
  let state = null, broken = false, revision = 0;
  const blank = () => ({ keys: [], warned: { end: null, days: [] } });
  const name = path.basename(file);

  function parse(data) {
    const out = blank();
    if (!data || typeof data !== 'object' || Array.isArray(data)) return out;
    const seen = new Set();
    for (const item of Array.isArray(data.keys) ? data.keys.slice(0, LIMITS.keys) : []) {
      const key = typeof item === 'string' ? item : item?.key;
      if (typeof key !== 'string' || !key.length || key.length > LIMITS.keyMax || seen.has(key)) continue;
      seen.add(key);
      out.keys.push({ key, at: Number.isSafeInteger(item?.at) ? item.at : null });
    }
    const warned = data.warned;
    if (warned && Number.isSafeInteger(warned.end) && Array.isArray(warned.days)) out.warned = { end: warned.end, days: LIMITS.warnDays.filter(d => warned.days.includes(d)) };
    return out;
  }
  const serialize = s => `${JSON.stringify({ version: 2, keys: s.keys, warned: s.warned }, null, 2)}\n`;
  const copy = s => ({ keys: s.keys.map(item => ({ ...item })), warned: { end: s.warned.end, days: [...s.warned.days] } });
  const readFile = target => JSON.parse(fs.readFileSync(target, 'utf8'));

  function load() {
    if (state) return state;
    let missing = false;
    try { state = parse(readFile(file)); }
    catch (error) {
      missing = error.code === 'ENOENT';
      if (!missing) { broken = error instanceof SyntaxError; log('error', { component: 'licenca', code: error.code || 'LICENSE_FILE_INVALID' }, `Não consegui ler data/${name}; tentando a cópia de segurança.`); }
    }
    // Arquivo sumiu ou está com defeito: a cópia de segurança tem chaves assinadas do mesmo jeito (nunca dá mais tempo).
    if (!state) {
      try { state = parse(readFile(`${file}.bak`)); log('warn', { component: 'licenca', code: 'LICENSE_FILE_RESTORED' }, `Licença lida de data/${name}.bak.`); }
      catch { /* sem cópia: começa sem chaves; um arquivo com defeito é preservado na primeira gravação */ }
    }
    state ??= blank();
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
    if (fn(draft) === false) return false;
    persist(draft);
    state = draft; revision += 1;
    return true;
  }

  return {
    load,
    revision: () => revision,
    keys: () => load().keys.map(item => ({ ...item })),
    full: () => load().keys.length >= LIMITS.keys,
    add: (key, at = now()) => mutate(draft => { if (draft.keys.some(item => item.key === key)) return false; draft.keys.push({ key, at }); }),
    warned: end => { const w = load().warned; return w.end === end ? [...w.days] : []; },
    markWarned: (end, days) => mutate(draft => {
      const before = draft.warned.end === end ? draft.warned.days : [];
      const next = LIMITS.warnDays.filter(d => before.includes(d) || days.includes(d));
      if (draft.warned.end === end && next.length === before.length) return false;
      draft.warned = { end, days: next };
    }),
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

// ── Quem mandou a mensagem: telefone (também a partir do LID) ────────────────────────────────────────────
async function identifyMessage(sock, ctx) {
  const { IdentityResolver, normalizeJid, verifiedMember } = await import('../../addons/alcateia/src/identity.js');
  const key = ctx.msg?.key || null;
  const group = String(key?.remoteJid || ctx.jid || '').endsWith('@g.us');
  const sender = normalizeJid(key ? (key.fromMe ? sock.user?.id : group ? key.participant : key.remoteJid) : ctx.sender) || normalizeJid(ctx.sender);
  if (!sender) return { conflict: true, phone: null };
  const alt = key ? (key.fromMe ? sock.user?.lid : group ? key.participantAlt : key.remoteJidAlt) : null;
  const owner = digitsOf(require('../config').get('BOT_OWNER')) || '';
  const member = await verifiedMember(new IdentityResolver(sock, `${owner}@s.whatsapp.net`), sender, alt);
  // Telefone alternativo que contradiz o vínculo já confirmado pelo WhatsApp: não confia em nenhum dos dois.
  if (!member) return { conflict: true, phone: null };
  return { conflict: false, phone: digitsOf(member.phoneNumber) };
}
// Sem vínculo local do LID: confere com os dados do grupo (mesma verificação dos comandos de dono).
async function resolveDeep(sock, ctx) {
  const actor = await require('../activations/access').resolveActor(sock, ctx);
  return { conflict: actor.conflict === true, phone: actor.conflict ? null : digitsOf(actor.phone) };
}

// ── Licença ──────────────────────────────────────────────────────────────────────────────────────────────
function createLicense({
  publicKey = PUBLIC_KEY, file = DEFAULT_FILE, store = null, now = Date.now, log = () => {}, notify = () => {},
  owner = () => require('../config').get('BOT_OWNER'), creator = () => require('../config/creator').number,
  identify = identifyMessage, resolve = resolveDeep, prefix = () => require('../config').get('PREFIX') || '!',
} = {}) {
  const verifier = parsePublicKey(publicKey);
  const keys = store || createLicenseStore({ file, now, log });
  let entries = null, entriesRevision = -1, cache = null, lastActive = null, invalidLogged = false;
  const consoleWarned = new Set(), asked = new Map(), failures = new Map(), people = new Map();
  const trim = map => { if (map.size > LIMITS.tracked) for (const key of [...map.keys()].slice(0, Math.floor(LIMITS.tracked / 2))) map.delete(key); };

  // Confere a assinatura de cada chave guardada (uma vez por início e depois de cada resgate).
  function validEntries() {
    if (entries && entriesRevision === keys.revision()) return entries;
    const list = [], ids = new Set(), stored = keys.keys();
    for (const item of stored) {
      const checked = verifyKey(item.key, verifier, { future: false });
      if (!checked.ok || ids.has(checked.payload.id)) continue;
      ids.add(checked.payload.id);
      list.push({ ...checked.payload, key: checked.key, at: item.at });
    }
    if (list.length < stored.length) log('warn', { component: 'licenca', ignored: stored.length - list.length }, 'Chaves ignoradas na licença: assinatura não confere, repetidas ou fora do padrão.');
    entries = list; entriesRevision = keys.revision(); cache = null;
    return entries;
  }

  function status() {
    if (verifier.off) return { state: 'off', active: true, permanent: false, end: null, left: Infinity, plan: null, count: 0 };
    if (verifier.invalid) return { state: 'invalid', active: false, permanent: false, end: null, left: 0, plan: null, count: 0 };
    const current = owner(), list = validEntries();
    if (!cache || cache.owner !== current) cache = { owner: current, ...chain(list, current) };
    const t = now(), active = cache.permanent || cache.end > t;
    return {
      state: active ? 'active' : cache.count ? 'expired' : 'none', active, permanent: cache.permanent,
      end: cache.permanent || !cache.count ? null : cache.end, left: cache.permanent ? Infinity : Math.max(0, cache.end - t), plan: cache.plan, count: cache.count,
    };
  }

  // Avisos do console: licença com defeito, perto do fim (3 dias e 1 dia), vencida ou liberada com o bot ligado.
  function watch(s) {
    if (s.state === 'invalid' && !invalidLogged) { invalidLogged = true; log('error', { component: 'licenca', code: 'LICENSE_PUBLIC_KEY_INVALID' }, 'A chave pública da licença no código está com defeito: o bot fica parado até ser corrigido.'); }
    if (lastActive === true && !s.active && s.state !== 'invalid') notify(`LICENÇA VENCIDA — o bot parou para todos. O dono precisa mandar ${prefix()}resgatar com uma chave nova.`);
    if (lastActive === false && s.active) notify(s.permanent ? 'LICENÇA ATIVA — bot liberado para todos (permanente).' : `LICENÇA ATIVA — bot liberado para todos até ${when(s.end)}.`);
    lastActive = s.active;
    if (!s.active || s.permanent || s.state !== 'active') return;
    const due = LIMITS.warnDays.filter(d => s.left <= d * DAY);
    if (!due.length) return;
    const smallest = Math.min(...due), mark = `${s.end}:${smallest}`;
    if (consoleWarned.has(mark)) return;
    for (const d of due) consoleWarned.add(`${s.end}:${d}`);
    notify(`LICENÇA — vence em ${remaining(s.left)} (${when(s.end)}). Para renovar, o dono manda ${prefix()}resgatar com uma chave nova.`);
  }

  function liberado() {
    if (verifier.off) return true;
    let s;
    try { s = status(); } catch (error) { log('error', { component: 'licenca', code: error.code || error.name }, 'Falha ao conferir a licença; o bot fica parado.'); return false; }
    try { watch(s); } catch { /* aviso é só informativo */ }
    return s.active;
  }

  // Só o BOT_OWNER e o criador (pelo telefone ou pelo LID, com ou sem o nono dígito). Donos extras contam como membros.
  async function who(sock, ctx) {
    const targets = new Set([...phoneVariants(owner()), ...phoneVariants(creator())]);
    const result = phone => ({ owner: !!phone && phoneVariants(phone).some(item => targets.has(item)), phone: phone || null });
    let base;
    try { base = await identify(sock, ctx); } catch { base = { conflict: true, phone: null }; }
    if (base.phone && !base.conflict) return result(base.phone);
    const cacheKey = `${ctx.jid}|${ctx.sender}`, cached = people.get(cacheKey);
    if (cached && now() - cached.at < LIMITS.identityCache) return cached.value;
    let value = { owner: false, phone: null };
    try { const deep = await resolve(sock, ctx); if (deep?.phone && !deep.conflict) value = result(deep.phone); } catch { /* sem confirmação não há dono */ }
    people.set(cacheKey, { at: now(), value }); trim(people);
    return value;
  }

  const ui = () => ({ frameNotice: require('../menus/render').frameNotice, ...require('../ui/text') });
  const pre = ctx => ctx.PREFIX || prefix();
  const mention = ctx => `@${String(ctx.sender || '').split('@')[0].split(':')[0]}`;
  // No grupo a resposta não cita a mensagem: a citação mostraria a chave de novo depois de apagada.
  const answer = (sock, ctx, title, lines) => (ctx.isGroup
    ? sock.sendMessage(ctx.jid, { text: ui().frameNotice(title, [mention(ctx), ...lines.filter(Boolean)]), mentions: [ctx.sender].filter(Boolean) })
    : sock.sendMessage(ctx.jid, { text: ui().frameNotice(title, lines.filter(Boolean)) }, { quoted: ctx.msg }));
  const reply = (sock, ctx, title, lines) => sock.sendMessage(ctx.jid, { text: ui().frameNotice(title, lines.filter(Boolean)) }, { quoted: ctx.msg });
  const groupTip = ctx => (ctx.isGroup ? '_Por segurança, mande a chave no meu privado. Se eu for admin, apago a mensagem com a chave._' : null);
  const validity = s => (s.permanent ? '♾️ Licença *permanente*.' : `Vale até *${when(s.end)}* (faltam ${remaining(s.left)}).`);

  function lockedReason(s) {
    if (s.state === 'invalid') return 'A chave pública da licença gravada no bot está com defeito. Atualize o bot.';
    if (s.state === 'expired') return `A licença deste bot venceu em *${when(s.end)}*: ele está parado para todos.`;
    return 'Este bot ainda não tem licença ativa: ele está parado para todos.';
  }
  // Bot parado: o dono (ou o criador) que manda um comando recebe o pedido de chave; os outros, nada.
  async function askForKey(sock, ctx, s) {
    const t = now(), last = asked.get(ctx.jid) || 0;
    if (t - last < LIMITS.askEvery) return false;
    asked.set(ctx.jid, t); trim(asked);
    const { command } = ui(), p = pre(ctx);
    await reply(sock, ctx, '🔒 LICENÇA NECESSÁRIA', [lockedReason(s), `🔑 Para liberar para todos: ${command(p + 'resgatar SUA-CHAVE')}`, ctx.isGroup ? '_Por segurança, mande a chave no meu privado._' : null]);
    return true;
  }

  const KEY_ERRORS = {
    FORMAT: p => ['🔑 CHAVE INCOMPLETA', ['Não reconheci a chave. Copie ela *inteira*: começa com `LOBO2.` e tem dois pontos no meio.', `*Use:* ${ui().command(p + 'resgatar SUA-CHAVE')}`]],
    SIGNATURE: () => ['❌ CHAVE INVÁLIDA', ['Esta chave não foi gerada pelo Painel Lobo Bot (a assinatura não confere).', 'Confira se copiou tudo ou peça a chave de novo.']],
    PAYLOAD: () => ['❌ CHAVE INVÁLIDA', ['O conteúdo da chave está fora do padrão. Peça a chave de novo.']],
    FUTURE: () => ['⏳ CHAVE AINDA NÃO VALE', ['A data de geração da chave está no futuro: o relógio do painel ou do servidor está errado.', 'Tente de novo em alguns minutos.']],
  };

  async function redeem(sock, ctx, person = null) {
    person ??= await who(sock, ctx);
    if (!person.owner) return false; // outra pessoa: ignorado em silêncio, a chave não é usada
    const p = pre(ctx), candidates = findKey((ctx.args || []).join(' ')), { command } = ui();
    if (!candidates.length) return answer(sock, ctx, '🔑 RESGATAR CHAVE', [`Mande a chave da licença: ${command(p + 'resgatar SUA-CHAVE')}`, 'A chave começa com `LOBO2.` e libera o bot para todos.', `📋 Situação: ${command(p + 'meuacesso')}`]);
    try {
      if (verifier.off) return await answer(sock, ctx, '🔓 TRAVA DESLIGADA', ['Esta versão do bot funciona para todos sem chave.', 'A chave *não* foi usada: guarde para quando a trava for ligada.', groupTip(ctx)]);
      if (verifier.invalid) return await answer(sock, ctx, '⚠️ LICENÇA COM DEFEITO', ['A chave pública gravada no bot está com defeito, então não consigo conferir a chave. Atualize o bot.', 'A chave *não* foi usada.', groupTip(ctx)]);
      const t = now(), tries = person.phone || ctx.sender;
      const recent = (failures.get(tries) || []).filter(at => t - at < LIMITS.failureWindow);
      if (recent.length >= LIMITS.failures) return await answer(sock, ctx, '⏳ MUITAS TENTATIVAS', [`Aguarde ${Math.ceil((LIMITS.failureWindow - (t - recent[0])) / 60_000)} min antes de tentar outra chave.`, groupTip(ctx)]);
      const refuse = (code, lines) => {
        failures.set(tries, [...recent, t]); trim(failures);
        log('info', { component: 'licenca', result: code }, 'Chave da licença recusada.');
        return answer(sock, ctx, lines[0], [...lines[1], groupTip(ctx)]);
      };
      const verdict = bestVerdict(candidates, verifier, t);
      if (!verdict.ok) return await refuse(verdict.code, KEY_ERRORS[verdict.code](p));
      const { payload } = verdict, current = owner();
      if (!sameNumber(payload.own, current)) return await refuse('OWNER', ['⛔ CHAVE DE OUTRO NÚMERO', [`Esta chave foi gerada para o número ${ui().mono(maskNumber(payload.own))}, e o dono deste bot (BOT_OWNER) é ${ui().mono(maskNumber(digitsOf(current) || '—'))}.`, 'Peça uma chave para o número do dono. A chave *não* foi usada.']]);
      const list = validEntries();
      if (list.some(entry => entry.id === payload.id)) return await answer(sock, ctx, 'ℹ️ CHAVE JÁ RESGATADA', ['Esta chave já foi usada neste bot e não soma dias de novo.', status().active ? validity(status()) : null, 'Para renovar, use uma chave nova.', groupTip(ctx)]);
      const before = chain(list, current), after = chain([...list, payload], current);
      if (before.permanent) return await answer(sock, ctx, '♾️ LICENÇA PERMANENTE', ['Este bot já tem licença permanente: a chave *não* foi usada.', groupTip(ctx)]);
      if (!after.permanent && (after.end <= t || after.end <= before.end)) {
        return await refuse('EXPIRED', ['⌛ CHAVE VENCIDA', [`Esta chave de *${planLabel(payload.days)}* foi gerada em ${when(payload.iat * 1000)} e o prazo dela já passou: ela não acrescenta tempo.`, 'Peça uma chave nova.']]);
      }
      if (keys.full()) return await answer(sock, ctx, '⚠️ LIMITE DE CHAVES', [`Este bot já guardou ${LIMITS.keys} chaves. A chave *não* foi usada.`, groupTip(ctx)]);
      try { keys.add(verdict.key, t); }
      catch (error) {
        log('error', { component: 'licenca', code: error.code || 'LICENSE_SAVE' }, 'Não consegui salvar a licença.');
        return await answer(sock, ctx, '⚠️ NÃO CONSEGUI SALVAR', ['A chave *não* foi usada. Confira o espaço em disco e tente de novo.', groupTip(ctx)]);
      }
      log('info', { component: 'licenca', result: 'OK', id: maskId(payload.id), days: payload.days }, 'Licença resgatada.');
      const s = status();
      try { watch(s); } catch { /* aviso é só informativo */ }
      const summed = !after.permanent && before.end > t;
      if (ctx.isGroup) return await answer(sock, ctx, '✅ BOT LIBERADO', ['O bot já funciona para todos.', `📋 Plano e validade: ${command(p + 'meuacesso')} no meu privado.`]);
      return await answer(sock, ctx, '✅ BOT LIBERADO', [
        `Plano: *${planLabel(payload.days)}*`, validity(s),
        summed ? `_Os ${payload.days} dias foram somados ao tempo que já havia._` : null,
        'O bot já funciona para todos, em todos os grupos e no privado.', `📋 Consulte quando quiser: ${command(p + 'meuacesso')}`,
      ]);
    } finally {
      // No grupo, a mensagem com a chave é apagada (só funciona se o bot for admin; sem isso, nada acontece).
      if (ctx.isGroup && ctx.msg?.key) await sock.sendMessage(ctx.jid, { delete: ctx.msg.key }).catch(() => {});
    }
  }

  async function meuacesso(sock, ctx, person = null) {
    person ??= await who(sock, ctx);
    if (!person.owner) return false;
    const p = pre(ctx), { command, mono } = ui(), s = status();
    if (ctx.isGroup) return reply(sock, ctx, '🔑 LICENÇA', [`Por segurança, veja a licença no meu *privado*: ${command(p + 'meuacesso')}`]);
    const lines = [];
    if (s.state === 'off') lines.push('🔓 A trava de licença está *desligada* nesta versão: o bot funciona para todos sem chave.');
    else if (s.state === 'active') lines.push(s.permanent ? '♾️ *Licença permanente.* O bot funciona para todos.' : `✅ *Ativa* até *${when(s.end)}* (faltam ${remaining(s.left)}).`, `Plano: *${planLabel(s.plan)}*`);
    else lines.push(`🔒 ${lockedReason(s)}`, `🔑 Para liberar: ${command(p + 'resgatar SUA-CHAVE')}`);
    if (s.state !== 'off') {
      const digits = digitsOf(owner());
      lines.push(`👑 Número do dono (BOT_OWNER): ${mono(digits || 'não configurado')}`, `Chaves deste número: ${mono(s.count)}`);
    }
    return reply(sock, ctx, '🔑 LICENÇA DO BOT', lines);
  }

  // Sem licença: só o dono e o criador recebem resposta, e só quando mandam um comando.
  async function whileLocked(sock, ctx) {
    if (!ctx.command) return false;
    const person = await who(sock, ctx);
    if (!person.owner) return false;
    const name = String(ctx.command).toLowerCase();
    if (REDEEM.has(name)) return redeem(sock, ctx, person);
    if (STATUS.has(name)) return meuacesso(sock, ctx, person);
    return askForKey(sock, ctx, status());
  }

  // Faltando 3 dias e 1 dia: avisa o dono quando ele usa um comando no privado (uma vez por aviso). Nunca puxa
  // conversa nem avisa em grupo, onde os membros veriam.
  async function remind(sock, ctx) {
    if (ctx.isGroup || verifier.off) return false;
    const s = status();
    if (!s.active || s.permanent || s.state !== 'active') return false;
    const due = LIMITS.warnDays.filter(d => s.left <= d * DAY);
    if (!due.length || keys.warned(s.end).includes(Math.min(...due))) return false;
    if (ctx.msg?.key?.fromMe) {
      // O dono usando o próprio número do bot: só na conversa com ele mesmo, nunca na de outra pessoa.
      const self = [sock.user?.id, sock.user?.lid].map(id => String(id || '').split('@')[0].split(':')[0]).filter(Boolean);
      if (!self.includes(String(ctx.jid || '').split('@')[0])) return false;
    }
    const person = await who(sock, ctx);
    if (!person.owner) return false;
    const { command } = ui();
    await reply(sock, ctx, '⏳ LICENÇA PERTO DO FIM', [`A licença do bot vence em *${remaining(s.left)}* (${when(s.end)}).`, `🔑 Para renovar: ${command(pre(ctx) + 'resgatar CHAVE-NOVA')}`, '_Os dias da chave nova são somados ao que falta._']);
    try { keys.markWarned(s.end, due); } catch { /* sem gravar, o aviso pode repetir no próximo início */ }
    return true;
  }

  return { liberado, status, who, whileLocked, remind, commands: { resgatar: redeem, meuacesso }, verifier };
}

// ── Instância real ───────────────────────────────────────────────────────────────────────────────────────
let shared = null;
const realLog = (level, data, message) => { try { require('../config/logger').logger[level]?.(data, message); } catch { /* registro nunca derruba o bot */ } };
const realNotify = message => { try { require('../config/logger').logConnection(message, { code: 'LICENCA' }); } catch { /* aviso é só informativo */ } };
function instance() {
  shared ??= createLicense({ log: realLog, notify: realNotify });
  return shared;
}
// Só para testes: troca a instância real por uma com dependências controladas (null volta para a real).
function useInstance(next) { shared = next || null; }

// A função única que diz se o bot está liberado. Usada nas mensagens, nos eventos de grupo, nos timers e no painel.
function liberado() {
  try { return instance().liberado(); }
  catch (error) { realLog('error', { component: 'licenca', code: error.code || error.name }, 'Falha ao conferir a licença.'); return false; }
}
const handles = name => REDEEM.has(String(name || '').toLowerCase()) || STATUS.has(String(name || '').toLowerCase());
// !resgatar e !meuacesso: só do dono; de qualquer outra pessoa são ignorados em silêncio (a chave não é usada).
async function command(sock, ctx) {
  const name = String(ctx.command || '').toLowerCase(), current = instance();
  return REDEEM.has(name) ? current.commands.resgatar(sock, ctx) : current.commands.meuacesso(sock, ctx);
}
const whileLocked = (sock, ctx) => instance().whileLocked(sock, ctx);
const remind = (sock, ctx) => instance().remind(sock, ctx);

// Estado para o cabeçalho do console (nunca a chave).
function describe(env = process.env) {
  const s = instance().status();
  return { state: s.state, until: s.end ? when(s.end) : null, permanent: s.permanent, legacy: Boolean(String(env.LOBO_ACCESS_SECRET || '').trim() || String(env.LOBO_ACCESS_REQUIRED || '').trim()) };
}

function registerAccessCommands(r) {
  const run = name => (sock, ctx) => instance().commands[name](sock, ctx);
  // Comandos do dono; ficam no !menu dono e fora das sugestões para membros.
  r({ name: 'resgatar', aliases: ['resgate', 'resgatarchave'], category: 'dono', hidden: true, description: 'Dono: ativar ou renovar a licença do bot (chave LOBO2)', usage: '!resgatar SUA-CHAVE', example: '!resgatar LOBO2.xxxx.yyyy', handler: run('resgatar'), cooldown: 5000 });
  r({ name: 'meuacesso', aliases: ['meuplano'], category: 'dono', hidden: true, description: 'Dono: plano e validade da licença do bot', usage: '!meuacesso', handler: run('meuacesso'), cooldown: 3000 });
}

module.exports = {
  PUBLIC_KEY, PREFIX, PLANS, LIMITS, DAY, parsePublicKey, verifyKey, findKey, chain, sameNumber, phoneVariants, digitsOf,
  createLicenseStore, createLicense, instance, useInstance, liberado, handles, command, whileLocked, remind, describe,
  registerAccessCommands, when, remaining, planLabel,
};
