'use strict';
// 🔎 LOBO SEARCH + LOBO ALERT + LOBO PROTECT (seções 7, 12 e 8 do Prompt Supremo).
//  • SEARCH: só fontes públicas e legítimas, sem chave: Wikipédia (pt), BrasilAPI (CNPJ, feriados, DDD). Tudo passa pela rede segura (src/lobo/net.js): lista de domínios,
//    sem rede interna, limite de tamanho, nova tentativa e disjuntor. Cada resposta diz de onde veio e a hora; se a fonte cair, mostra o último resultado guardado
//    marcado como DESATUALIZADO (nunca finge que é novo) e, sem nada guardado, diz que a fonte está indisponível. CNPJ mostra só dados cadastrais públicos básicos.
//  • ALERT: um só despachante de avisos com anti-repetição (mesmo aviso não se repete dentro do prazo), limite por hora e silêncio combinado com o grupo.
//  • PROTECT: análise de link só pelo endereço (nunca visita) e relatório de incidentes lido da auditoria que o LOBO SECURITY já grava (security_audit). Não cria
//    mecanismo concorrente de moderação nem lê conversas.
const crypto = require('node:crypto');
const { fold, clean } = require('./personal');
const { NetError } = require('./net');

const HOUR = 3_600_000;
const SOURCES = Object.freeze({
  wiki: { name: 'Wikipédia (pt)', hosts: ['.wikipedia.org'], ttl: 6 * HOUR },
  brasilapi: { name: 'BrasilAPI', hosts: ['brasilapi.com.br'], ttl: 24 * HOUR },
});
const ago = ms => { const m = Math.max(0, Math.round(ms / 60_000)); return m < 1 ? 'agora há pouco' : m < 60 ? `há ${m} min` : m < 1440 ? `há ${Math.round(m / 60)} h` : `há ${Math.round(m / 1440)} dia(s)`; };
const stamp = (ms, tz = 'America/Sao_Paulo') => new Intl.DateTimeFormat('pt-BR', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms));

function validCnpj(input) {
  const d = String(input || '').replace(/\D/g, '');
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return null;
  const calc = len => { let sum = 0, pos = len - 7; for (let i = len; i >= 1; i--) { sum += Number(d[len - i]) * pos--; if (pos < 2) pos = 9; } const r = sum % 11; return r < 2 ? 0 : 11 - r; };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]) ? d : null;
}

// ── busca em fontes públicas, com cache e "desatualizado" honesto ──
function createSearch({ fetcher, now = Date.now, maxCache = 200 } = {}) {
  const cache = new Map(); // chave → { data, at, source }
  async function cached(key, source, load) {
    const hit = cache.get(key);
    if (hit && now() - hit.at < SOURCES[source].ttl) return { data: hit.data, at: hit.at, stale: false, cache: true, source: SOURCES[source].name };
    try {
      const data = await load();
      cache.set(key, { data, at: now() }); if (cache.size > maxCache) cache.delete(cache.keys().next().value);
      return { data, at: now(), stale: false, cache: false, source: SOURCES[source].name };
    } catch (error) {
      if (hit && error instanceof NetError && !['NAO_ENCONTRADO', 'URL_INVALIDA'].includes(error.code)) return { data: hit.data, at: hit.at, stale: true, cache: true, source: SOURCES[source].name, reason: error.message };
      throw error;
    }
  }
  const get = (url, source) => fetcher.get(url, { allow: SOURCES[source].hosts });
  return {
    async wiki(term) {
      const q = clean(term, 80);
      if (q.length < 2) throw new NetError('ENTRADA', 'Escreva o que quer procurar (2 letras ou mais).');
      return cached('wiki:' + fold(q), 'wiki', async () => {
        const found = await get(`https://pt.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=1&namespace=0&format=json`, 'wiki');
        const title = found?.[1]?.[0];
        if (!title) throw new NetError('NAO_ENCONTRADO', 'Não achei nada na Wikipédia sobre isso.');
        const page = await get(`https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, 'wiki');
        return { title: clean(page.title || title, 100), description: clean(page.description || '', 120), extract: clean(page.extract || '', 900), url: String(page.content_urls?.desktop?.page || ''), disambiguation: page.type === 'disambiguation' };
      });
    },
    async cnpj(input) {
      const digits = validCnpj(input);
      if (!digits) throw new NetError('ENTRADA', 'CNPJ inválido (confira os 14 números e os dígitos verificadores).');
      return cached('cnpj:' + digits, 'brasilapi', async () => {
        const c = await get(`https://brasilapi.com.br/api/cnpj/v1/${digits}`, 'brasilapi');
        // só o cadastro público básico: sem endereço, telefone, e-mail nem sócios
        return { cnpj: digits, razao: clean(c.razao_social || '', 100), fantasia: clean(c.nome_fantasia || '', 80), situacao: clean(c.descricao_situacao_cadastral || '', 30), abertura: clean(c.data_inicio_atividade || '', 12), atividade: clean(c.cnae_fiscal_descricao || '', 100), municipio: clean(c.municipio || '', 40), uf: clean(c.uf || '', 2), porte: clean(c.descricao_porte || c.porte || '', 30) };
      });
    },
    async holidays(year) {
      const y = Number(year);
      if (!Number.isInteger(y) || y < 1900 || y > 2199) throw new NetError('ENTRADA', 'Ano inválido (1900 a 2199).');
      return cached('feriados:' + y, 'brasilapi', async () => (await get(`https://brasilapi.com.br/api/feriados/v1/${y}`, 'brasilapi')).slice(0, 40).map(h => ({ date: String(h.date), name: clean(h.name, 60) })));
    },
    async ddd(code) {
      const n = Number(code);
      if (!Number.isInteger(n) || n < 11 || n > 99) throw new NetError('ENTRADA', 'DDD inválido (dois números, de 11 a 99).');
      return cached('ddd:' + n, 'brasilapi', async () => { const r = await get(`https://brasilapi.com.br/api/ddd/v1/${n}`, 'brasilapi'); return { ddd: n, state: clean(r.state || '', 2), cities: (r.cities || []).length, sample: (r.cities || []).slice(0, 6).map(c => clean(c, 30)) }; });
    },
    cacheSize: () => cache.size,
  };
}

// ── LOBO ALERT: um só despachante, sem repetição e sem spam ──
function createAlerts(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const digestOf = text => crypto.createHash('sha1').update(String(text).toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 16);
  const hourKey = () => `alert.h${Math.floor(now() / HOUR)}`;
  const api = {
    muteUntil: scope => Number(sql("SELECT value FROM lobo_prefs WHERE owner=? AND key='alert.mute'").get(scope)?.value || 0),
    mute: (scope, until) => sql("INSERT INTO lobo_prefs(owner,key,value,updated_at) VALUES(?,'alert.mute',?,?) ON CONFLICT(owner,key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at").run(scope, String(until), now()),
    unmute: scope => sql("DELETE FROM lobo_prefs WHERE owner=? AND key='alert.mute'").run(scope).changes > 0,
    // 'enviado' | 'repetido' | 'limite' | 'silenciado' (e 'falhou' se o envio der erro: nada é marcado como enviado)
    async emit({ scope, key, text, cooldownMs = 6 * HOUR, hourlyMax = 6, send }) {
      if (api.muteUntil(scope) > now()) return 'silenciado';
      const digest = digestOf(text), last = sql('SELECT digest,last_at,sent FROM lobo_alert_log WHERE scope=? AND key=?').get(scope, key);
      if (last && last.digest === digest && now() - last.last_at < cooldownMs) return 'repetido';
      const used = sql('SELECT used FROM lobo_usage WHERE scope=? AND day=? AND kind=?').get(scope, hourKey(), 'alert')?.used || 0;
      if (used >= hourlyMax) return 'limite';
      try { await send(String(text)); } catch { return 'falhou'; }
      sql('INSERT INTO lobo_alert_log(scope,key,digest,last_at,sent) VALUES(?,?,?,?,1) ON CONFLICT(scope,key) DO UPDATE SET digest=excluded.digest, last_at=excluded.last_at, sent=sent+1').run(scope, key, digest, now());
      sql('INSERT INTO lobo_usage(scope,day,kind,used) VALUES(?,?,?,1) ON CONFLICT(scope,day,kind) DO UPDATE SET used=used+1').run(scope, hourKey(), 'alert');
      sql('DELETE FROM lobo_usage WHERE scope=? AND kind=? AND day<>?').run(scope, 'alert', hourKey()); // só a hora atual interessa
      return 'enviado';
    },
    recent: (scope, limit = 8) => sql('SELECT key,last_at,sent FROM lobo_alert_log WHERE scope=? ORDER BY last_at DESC LIMIT ?').all(scope, limit),
  };
  return api;
}

// ── LOBO PROTECT: análise de link só pelo endereço ──
const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'is.gd', 'cutt.ly', 'rb.gy', 'ow.ly', 'buff.ly', 'shorturl.at', 'tiny.cc', 'rebrand.ly', 't.ly', 'v.gd']);
const BAD_TLDS = new Set(['zip', 'mov', 'top', 'xyz', 'click', 'gq', 'tk', 'ml', 'cf', 'ga', 'icu', 'buzz', 'rest', 'cam', 'monster', 'country', 'kim', 'support']);
const BRANDS = Object.freeze({ whatsapp: ['whatsapp.com', 'whatsapp.net', 'wa.me'], instagram: ['instagram.com'], facebook: ['facebook.com', 'fb.com'], google: ['google.com', 'google.com.br', 'goo.gl'], paypal: ['paypal.com', 'paypal.com.br'], nubank: ['nubank.com.br'], itau: ['itau.com.br', 'itau.com'], bradesco: ['bradesco.com.br'], caixa: ['caixa.gov.br'], mercadolivre: ['mercadolivre.com.br', 'mercadolivre.com'], mercadopago: ['mercadopago.com.br', 'mercadopago.com'], correios: ['correios.com.br'], netflix: ['netflix.com'], microsoft: ['microsoft.com'], apple: ['apple.com'], santander: ['santander.com.br'] });
const TWO_LEVEL = new Set(['com.br', 'gov.br', 'org.br', 'net.br', 'edu.br', 'co.uk', 'com.ar', 'com.pt']);
const registrable = host => { const parts = host.split('.'); const tail2 = parts.slice(-2).join('.'); return parts.length >= 3 && TWO_LEVEL.has(tail2) ? parts.slice(-3).join('.') : tail2; };
function analyzeLink(input) {
  const raw = String(input || '').trim().slice(0, 2000);
  let url;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw); } catch { return { level: 'invalido', score: 0, reasons: ['Não parece um endereço válido.'] }; }
  const reasons = []; let score = 0; const add = (points, why) => { score += points; reasons.push(why); };
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!['http:', 'https:'].includes(url.protocol)) add(5, `Esquema "${url.protocol}" não é um site comum (pode executar ou ler algo no aparelho).`);
  else if (url.protocol === 'http:') add(1, 'Sem criptografia (http): o que você digitar pode ser lido.');
  if (url.username || url.password) add(3, 'Tem usuário/senha no endereço: truque comum para esconder o site real.');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) add(3, 'O endereço é um número de IP, não um nome de site.');
  if (host.includes('xn--') || /[^\x00-\x7f]/.test(url.hostname)) add(3, 'Nome com caracteres especiais/punycode: pode imitar outro site (homógrafo).');
  const base = registrable(host), tld = host.split('.').pop();
  if (SHORTENERS.has(base)) add(1, 'Encurtador de link: o destino real está escondido.');
  if (BAD_TLDS.has(tld)) add(1, `Final ".${tld}" muito usado em golpes e spam.`);
  if (host.split('.').length >= 5) add(1, 'Muitos níveis de subdomínio (costuma disfarçar o nome real).');
  if ((host.match(/-/g) || []).length >= 3) add(1, 'Muitos hífens no nome do site.');
  for (const [brand, official] of Object.entries(BRANDS)) if (host.includes(brand) && !official.some(o => host === o || host.endsWith('.' + o))) { add(3, `Cita "${brand}" mas o site NÃO é o oficial (${official[0]}).`); break; }
  if (/(login|verif|senha|password|confirm|atualiz|premio|prêmio|ganhou|resgat|liberar|bloquead|cpf)/i.test(url.pathname + url.search)) add(1, 'Fala em senha, verificação ou prêmio: típico de golpe.');
  if (url.port && !['80', '443'].includes(url.port)) add(1, `Porta incomum (${url.port}).`);
  if (raw.length > 200) add(1, 'Endereço muito longo.');
  const level = score >= 5 ? 'perigoso' : score >= 3 ? 'suspeito' : score >= 1 ? 'atencao' : 'sem sinais';
  return { level, score, reasons, host, base };
}

// ── comandos ──
function createSearchCommands({ search, alerts, audit, now = Date.now } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const reply = (sock, ctx, text) => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const argv = ctx => (ctx.args || []).map(String);
  const rest = ctx => String(ctx.argText ?? argv(ctx).join(' ')).trim();
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  const help = (sock, ctx, title, lines) => reply(sock, ctx, card(title, lines, { formatNumbers: false }));
  const footer = r => `_${r.stale ? '⚠️ DESATUALIZADO — a fonte não respondeu agora (' + r.reason + '). Último resultado guardado ' + ago(now() - r.at) + '. ' : r.cache ? 'Guardado ' + ago(now() - r.at) + '. ' : 'Consultado agora. '}Fonte: ${r.source} • ${stamp(r.at)}_`;
  const safe = fn => async (sock, ctx) => {
    try { return await fn(sock, ctx); }
    catch (error) {
      if (error instanceof NetError) return reply(sock, ctx, `❌ ${error.message}${['CIRCUIT_OPEN', 'FONTE_FORA', 'TEMPO_ESGOTADO', 'REDE', 'LIMITE_DA_FONTE'].includes(error.code) ? '\n_Não tenho um resultado guardado para mostrar no lugar._' : ''}`);
      try { require('../config/logger').logger.error({ component: 'search', name: error?.name }, 'Lobo Pesquisa: falha inesperada'); } catch { /* sem logger */ }
      return reply(sock, ctx, '❌ Não consegui pesquisar agora. Tente de novo em instantes.');
    }
  };
  const wiki = safe(async (sock, ctx) => {
    const term = rest(ctx); if (!term) return reply(sock, ctx, `🔎 Use ${command(pre(ctx) + 'wiki lobo-guará')}.`);
    const r = await search.wiki(term), d = r.data;
    return reply(sock, ctx, `📖 *${d.title}*${d.description ? ` — _${d.description}_` : ''}\n${d.disambiguation ? '⚠️ Esse termo tem vários significados; seja mais específico.\n' : ''}${d.extract}\n${d.url ? '\n' + d.url : ''}\n\n${footer(r)}`);
  });
  const cnpj = safe(async (sock, ctx) => {
    if (!rest(ctx)) return reply(sock, ctx, `🏢 Use ${command(pre(ctx) + 'cnpj 00.000.000/0001-91')}. Mostro só o cadastro público básico.`);
    const r = await search.cnpj(rest(ctx)), d = r.data;
    return help(sock, ctx, '🏢 CNPJ', [`*${d.razao}*${d.fantasia ? ` (${d.fantasia})` : ''}`, `Situação: *${d.situacao || 'não informada'}*`, `Abertura: ${d.abertura || '—'}${d.porte ? ` • ${d.porte}` : ''}`, `Atividade: ${d.atividade || '—'}`, `Local: ${d.municipio || '—'}${d.uf ? '/' + d.uf : ''}`, footer(r)]);
  });
  const feriados = safe(async (sock, ctx) => {
    const r = await search.holidays(rest(ctx) || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date(now()))), list = r.data;
    return help(sock, ctx, '📅 FERIADOS NACIONAIS', [...list.map(h => `▸ ${h.date.slice(8)}/${h.date.slice(5, 7)} — ${h.name}`), footer(r)]);
  });
  const ddd = safe(async (sock, ctx) => {
    if (!rest(ctx)) return reply(sock, ctx, `📞 Use ${command(pre(ctx) + 'ddd 11')}.`);
    const r = await search.ddd(rest(ctx)), d = r.data;
    return help(sock, ctx, `📞 DDD ${d.ddd}`, [`Estado: *${d.state}* • ${d.cities} cidade(s)`, `Exemplos: ${d.sample.join(', ')}`, footer(r)]);
  });

  async function verificarlink(sock, ctx) {
    const input = rest(ctx) || (() => { const q = ctx.msg?.message?.extendedTextMessage?.contextInfo?.quotedMessage; return String(q?.conversation || q?.extendedTextMessage?.text || '').match(/\S+/g)?.find(w => /\./.test(w)) || ''; })();
    if (!input) return reply(sock, ctx, `🛡️ Use ${command(pre(ctx) + 'verificarlink https://site.com')} ou responda a uma mensagem com o link.`);
    const r = analyzeLink(input);
    if (r.level === 'invalido') return reply(sock, ctx, `❌ ${r.reasons[0]}`);
    const head = { perigoso: '🔴 *PERIGOSO* — não abra', suspeito: '🟠 *SUSPEITO* — desconfie', atencao: '🟡 *ATENÇÃO* — confira antes', 'sem sinais': '🟢 *Sem sinais óbvios de golpe*' }[r.level];
    return reply(sock, ctx, `🛡️ ${head}\n_${r.host}_\n${r.reasons.map(x => `▸ ${x}`).join('\n') || '▸ Nada estranho no endereço.'}\n\n_Análise só pelo endereço: eu NÃO abri o link e isso não garante que é seguro. Na dúvida, não clique nem digite senhas._`);
  }

  async function incidentes(sock, ctx) {
    if (!ctx.isGroup) return reply(sock, ctx, '👥 O relatório de incidentes é por grupo.');
    if (!isAdmin(ctx)) return reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo podem ver os incidentes._');
    const days = Math.min(30, Math.max(1, Number(argv(ctx)[0]) || 7)), rows = audit(ctx.jid, now() - days * 86_400_000);
    if (!rows.total) return reply(sock, ctx, `🛡️ Nenhum incidente registrado nos últimos ${days} dia(s) pelo LOBO SECURITY.`);
    return help(sock, ctx, `🛡️ INCIDENTES ${days} DIA(S)`, [`Total registrado: *${rows.total}*`, ...rows.byAction.slice(0, 8).map(a => `▸ ${a.action}: ${a.n}`), '_Lido da auditoria do LOBO SECURITY deste grupo; nenhuma conversa é lida._']);
  }

  async function alertas(sock, ctx) {
    if (!ctx.isGroup) return reply(sock, ctx, '👥 Os alertas são por grupo.');
    if (!isAdmin(ctx)) return reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo mexem nos alertas._');
    const p = pre(ctx), [action, value] = argv(ctx).map(fold);
    if (['silenciar', 'mutar'].includes(action)) {
      const m = /^(\d{1,2})(m|h)$/.exec(value || ''), minutes = m ? Number(m[1]) * (m[2] === 'h' ? 60 : 1) : 0;
      if (!minutes || minutes > 24 * 60) return reply(sock, ctx, `Use ${command(p + 'alertas silenciar 2h')} (de 1m até 24h).`);
      alerts.mute(ctx.jid, now() + minutes * 60_000); return reply(sock, ctx, `🔕 Alertas automáticos silenciados por ${value}.`);
    }
    if (['voltar', 'ligar', 'reativar'].includes(action)) return reply(sock, ctx, alerts.unmute(ctx.jid) ? '🔔 Alertas automáticos reativados.' : 'ℹ️ Os alertas já estavam ativos.');
    const until = alerts.muteUntil(ctx.jid), recent = alerts.recent(ctx.jid);
    return help(sock, ctx, '🔔 ALERTAS DO GRUPO', [until > now() ? `🔕 Silenciados por mais ${Math.ceil((until - now()) / 60_000)} min` : '🔔 Ativos (sem repetir o mesmo aviso e no máximo 6 por hora)', ...(recent.length ? recent.map(a => `▸ ${a.key} — ${a.sent}x, último ${ago(now() - a.last_at)}`) : ['Nenhum alerta enviado ainda.']), `_${p}alertas silenciar 2h • voltar_`]);
  }

  async function fontes(sock, ctx) {
    const breaker = require('./net').sharedFetch().breaker.snapshot();
    return help(sock, ctx, '📚 FONTES PÚBLICAS', [...Object.values(SOURCES).map(s => `▸ ${s.name} (${s.hosts.join(', ')}) — guardo por ${s.ttl / HOUR} h`), ...Object.entries(breaker).map(([host, s]) => `${s.open ? '🔴' : '🟢'} ${host}: ${s.open ? 'pausada por instabilidade' : 'ok'}`), '_Sem chave, sem custo. Se uma fonte cair, aviso e mostro o último resultado marcado como desatualizado._']);
  }
  return { wiki, cnpj, feriados, ddd, verificarlink, incidentes, alertas, fontes };
}

let shared = null;
function instances() {
  if (shared) return shared;
  const { db } = require('../utils/database');
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  shared = {
    search: createSearch({ fetcher: require('./net').sharedFetch() }),
    alerts: createAlerts(db),
    audit: (chat, since) => {
      const sinceSql = new Date(since).toISOString().slice(0, 19).replace('T', ' ');
      const rows = raw.prepare("SELECT action, count(*) n FROM security_audit WHERE chat_jid=? AND created_at>=? AND action NOT LIKE 'panel.%' GROUP BY action ORDER BY n DESC").all(chat, sinceSql);
      return { total: rows.reduce((a, r) => a + r.n, 0), byAction: rows };
    },
  };
  return shared;
}

function registerSearchCommands(r) {
  const I = instances();
  const c = createSearchCommands({ ...I });
  const def = (name, category, description, usage, handler, extra = {}) => r({ name, category, description, usage, example: usage, handler, cooldown: 4000, ...extra });
  def('wiki', 'pesquisa', 'Resumo da Wikipédia (fonte pública, com data)', '!wiki lobo-guará', c.wiki, { aliases: ['wikipedia', 'enciclopedia'] });
  def('cnpj', 'pesquisa', 'Cadastro público básico de um CNPJ (BrasilAPI)', '!cnpj 00.000.000/0001-91', c.cnpj, { aliases: ['consultacnpj'] });
  def('feriadosbr', 'pesquisa', 'Feriados nacionais oficiais do ano (BrasilAPI)', '!feriadosbr 2026', c.feriados, { aliases: ['feriadosnacionais', 'feriadosoficiais'] });
  def('ddd', 'pesquisa', 'Estado e cidades de um DDD (BrasilAPI)', '!ddd 11', c.ddd, { aliases: ['consultaddd', 'codigoarea'] });
  def('fontes', 'pesquisa', 'Fontes públicas usadas e o estado delas', '!fontes', c.fontes, { aliases: ['fontespublicas'] });
  def('verificarlink', 'seguranca', 'Analisar um link pelo endereço, sem abrir', '!verificarlink https://site.com', c.verificarlink, { aliases: ['checarlink', 'linkseguro', 'antigolpe'] });
  def('incidentes', 'seguranca', 'Admins: incidentes registrados pelo LOBO SECURITY', '!incidentes 7', c.incidentes, { aliases: ['relatorioseguranca', 'incidentesgrupo'], groupOnly: true, minLevel: 1 });
  def('alertas', 'seguranca', 'Admins: alertas automáticos, silêncio e histórico', '!alertas silenciar 2h', c.alertas, { aliases: ['alertasgrupo', 'centralalertas'], groupOnly: true, minLevel: 1 });
}

module.exports = { SOURCES, validCnpj, createSearch, createAlerts, analyzeLink, createSearchCommands, registerSearchCommands, instances, registrable };
