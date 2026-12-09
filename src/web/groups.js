'use strict';
// Grupos e ativações no painel. NÃO existe segunda configuração: toda mudança passa pelo mesmo gerenciador
// (activations/manager) e pelo mesmo repositório (activations/store) que o !ativar do WhatsApp usa, então
// validações, dependências, espelho nas colunas antigas e o registro activation_audit são exatamente os mesmos.
// Toda alteração tem duas etapas: preview (simulação sem gravar) e apply (token de uso único amarrado à sessão).

const crypto = require('node:crypto');
const registry = require('../activations/registry');
const { createManager, groupId } = require('../activations/manager');
const { change: changePolicy } = require('../activations/policy');
const { maskPhone } = require('./audit');
const { PanelError } = require('./errors');

const CONFIRM_TTL_MS = 90_000;
const MAX_PENDING = 20;
const MAX_FEATURES_PER_CHANGE = 20;
const LIST_LIMIT = 500;
const MODE_OPTIONS = { antilink: 'antilink_mode', antilinkgrupo: 'antilinkgrupo_mode', antilinkexterno: 'antilinkexterno_mode' };
const MODES = ['delete', 'warn', 'kick'];
const VIA = '#painel';   // marca o registro de auditoria das ações feitas pelo painel (o WhatsApp grava só o número)

const LOCK_SECURITY = 'LOBO SECURITY: altere pelo WhatsApp (!ativacoes) — exige o contexto atual do grupo.';

function createGroups({ db, store = null, now = Date.now, getBotAdmin = async () => null, logger = null, cacheMs = 20_000 } = {}) {
  if (!db) throw new TypeError('db é obrigatório');
  const repository = () => store || require('../activations/store').getStore();
  const confirmations = new Map();
  let activityCache = null;
  const warn = (code) => logger?.warn?.({ component: 'panel', code }, 'Leitura de grupos do painel não concluída.');

  const known = (jid) => Boolean(
    db.prepare('SELECT 1 FROM groups WHERE jid=?').get(jid) || db.prepare('SELECT 1 FROM group_activations WHERE group_jid=?').get(jid));

  function checkGroup(raw) {
    let jid;
    try { jid = groupId(raw); } catch { throw new PanelError(400, 'grupo_invalido', 'Grupo inválido.'); }
    // Só grupos que o bot já conhece: o painel nunca cria configuração para um identificador qualquer.
    if (!known(jid)) throw new PanelError(404, 'grupo_desconhecido', 'Grupo não encontrado neste bot.');
    return jid;
  }

  const nameOf = (jid, name) => String(name || '').trim().slice(0, 80) || `Grupo …${jid.split('@')[0].slice(-4)}`;
  const featuresOf = (jid) => createManager(repository()).getGroupFeatures(jid);

  function activity() {
    if (activityCache && now() - activityCache.at < cacheMs) return activityCache.value;
    const value = new Map();
    try {
      for (const row of db.prepare("SELECT group_id, COUNT(DISTINCT jid) AS n, MAX(last_message) AS last FROM activity_log WHERE last_message >= datetime('now','-1 day') GROUP BY group_id").all())
        value.set(row.group_id, { active24h: row.n, last: row.last });
    } catch (error) { warn(error.code || 'PANEL_QUERY_FAILED'); }
    activityCache = { at: now(), value };
    return value;
  }

  function list() {
    const rows = db.prepare(`SELECT jid, MAX(name) AS name FROM (
        SELECT jid, name FROM groups WHERE jid LIKE '%@g.us'
        UNION ALL SELECT group_jid AS jid, NULL AS name FROM group_activations WHERE group_jid LIKE '%@g.us')
      GROUP BY jid ORDER BY LOWER(COALESCE(MAX(name), jid)) LIMIT ?`).all(LIST_LIMIT);
    const act = activity();
    return rows.map(row => {
      let policy = null; let features = [];
      try { policy = repository().get(row.jid); features = featuresOf(row.jid); } catch (error) { warn(error.code || 'PANEL_POLICY_FAILED'); }
      const seen = act.get(row.jid);
      return { jid: row.jid, name: nameOf(row.jid, row.name), bot: policy ? Boolean(policy.bot) : null, enabled: features.filter(f => f.enabled).length, total: features.length,
        active24h: seen?.active24h ?? 0, lastActivity: seen?.last ?? null, readable: policy !== null };
    });
  }

  function lockOf(feature) { return feature.security ? LOCK_SECURITY : null; }

  async function detail(rawJid) {
    const jid = checkGroup(rawJid);
    const manager = createManager(repository());
    const policy = repository().get(jid);
    let botAdmin = null;
    try { botAdmin = await getBotAdmin(jid); } catch (error) { warn(error.code || 'PANEL_BOTADMIN_FAILED'); }
    const diagnostics = new Map(manager.diagnostics(jid, { botAdmin: botAdmin === true }).map(d => [d.id, d.issues]));
    const all = registry.list();
    const features = manager.getGroupFeatures(jid).map(f => {
      const modeKey = MODE_OPTIONS[f.id] || null;
      return {
        id: f.id, name: f.name, description: f.description || f.name, category: f.category, enabled: f.enabled, default: Boolean(f.default),
        locked: lockOf(f), issues: diagnostics.get(f.id) || [], needsBotAdmin: Boolean(f.botAdminRequired || f.security), ownerOnly: Boolean(f.ownerOnly),
        dependencies: [...(f.dependencies || [])], dependents: all.filter(o => o.dependencies?.includes(f.id)).map(o => o.id), incompatibilities: [...(f.incompatibilities || [])],
        option: modeKey ? { key: modeKey, type: 'mode', values: MODES, value: policy.options[modeKey] || (f.id === 'antilink' ? policy.options.antilink_mode : null) || 'delete' }
          : f.id === 'antiinatividade' ? { key: 'inactivity_days', type: 'days', min: 1, max: 90, value: policy.options.inactivity_days || 7 } : null,
      };
    });
    const row = db.prepare('SELECT name FROM groups WHERE jid=?').get(jid);
    return {
      jid, name: nameOf(jid, row?.name), bot: Boolean(policy.bot), botAdmin, features,
      categories: [...new Set(features.map(f => f.category))],
      history: repository().history(jid, 20).map(h => ({ feature: String(h.feature).slice(0, 60), from: h.previous_state, to: h.new_state, by: maskPhone(h.actor), via: String(h.actor).endsWith(VIA) ? 'painel' : 'whatsapp', at: h.created_at })),
    };
  }

  // ───────── alterações: validação do pedido ─────────
  function parseRequest(body) {
    const features = Array.isArray(body.features) ? body.features : [];
    if (features.length > MAX_FEATURES_PER_CHANGE) throw new PanelError(400, 'muitos_itens', `No máximo ${MAX_FEATURES_PER_CHANGE} recursos por alteração.`);
    const seen = new Set(); const wanted = [];
    for (const item of features) {
      const feature = item && typeof item.id === 'string' ? registry.feature(item.id) : null;
      if (!feature || feature.source === 'sector') throw new PanelError(400, 'recurso_invalido', 'Recurso desconhecido.');
      if (typeof item.enabled !== 'boolean') throw new PanelError(400, 'estado_invalido', 'Estado de ativação inválido.');
      if (feature.security) throw new PanelError(403, 'somente_whatsapp', `${feature.name}: ${LOCK_SECURITY}`);
      if (seen.has(feature.id)) throw new PanelError(400, 'recurso_repetido', 'Recurso repetido no pedido.');
      seen.add(feature.id); wanted.push({ id: feature.id, enabled: item.enabled });
    }
    const options = {};
    const given = body.options && typeof body.options === 'object' && !Array.isArray(body.options) ? body.options : {};
    for (const [key, value] of Object.entries(given)) {
      if (Object.values(MODE_OPTIONS).includes(key)) { if (!MODES.includes(value)) throw new PanelError(400, 'opcao_invalida', 'Modo de moderação inválido.'); options[key] = value; }
      else if (key === 'inactivity_days') { if (!Number.isInteger(value) || value < 1 || value > 90) throw new PanelError(400, 'opcao_invalida', 'Informe um número inteiro de 1 a 90 dias.'); options[key] = value; }
      else throw new PanelError(400, 'opcao_invalida', 'Opção desconhecida.');
    }
    if (body.bot !== undefined && typeof body.bot !== 'boolean') throw new PanelError(400, 'estado_invalido', 'Estado do bot inválido.');
    if (!wanted.length && !Object.keys(options).length && body.bot === undefined) throw new PanelError(400, 'nada_a_fazer', 'Nenhuma alteração informada.');
    return { features: wanted, options, bot: body.bot };
  }

  const actorFor = (phone, botAdmin) => ({ owner: true, admin: true, securityLevel: 0, phone: phone + VIA, jid: phone + '@s.whatsapp.net', botAdmin: botAdmin === true });
  const fingerprint = (policy) => crypto.createHash('sha256').update(JSON.stringify(policy)).digest('hex');
  // Texto seguro para o dono: mensagens de validação do gerenciador passam; falha interna (banco, bug) vira erro genérico.
  function userMessage(error) {
    if (error instanceof PanelError) return error.message;
    if (!(error instanceof Error) || error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError) return null;
    if (String(error.code || '').startsWith('SQLITE') || /SQLITE|database|JSON|Configuração de ativação/i.test(error.message)) return null;
    return error.message;
  }

  // Executa a alteração sobre um repositório (o real, ou o de simulação) pela mesma rota do WhatsApp.
  async function execute(target, jid, request, phone, botAdmin) {
    const manager = createManager(target);
    const actor = actorFor(phone, botAdmin);
    const result = { changed: [], unchanged: [] };
    if (request.bot !== undefined) {
      target.update(jid, actor.phone, current => changePolicy(current, { action: 'set', target: 'bot', value: request.bot ? 'on' : 'off', owner: true }));
    }
    let options = request.options;
    for (const enabled of [false, true]) {                       // desliga primeiro: evita falso conflito entre recursos incompatíveis
      const names = request.features.filter(f => f.enabled === enabled).map(f => f.id);
      if (!names.length) continue;
      const done = await manager.set(jid, names, enabled, { actor, botAdmin: botAdmin === true, options });
      options = {};
      result.changed.push(...done.changed.map(f => f.id)); result.unchanged.push(...done.unchanged.map(f => f.id));
    }
    if (Object.keys(options).length) await manager.set(jid, [], true, { actor, botAdmin: botAdmin === true, options });
    return result;
  }

  function simulator(jid) {
    let state = structuredClone(repository().get(jid));
    return { get: () => structuredClone(state), update: (_jid, _actor, fn) => { state = fn(structuredClone(state)); return structuredClone(state); }, history: () => [], state: () => state };
  }

  const prune = () => { const t = now(); for (const [key, value] of confirmations) if (value.expiresAt <= t) confirmations.delete(key); };

  async function preview(body, { phone, sessionId }) {
    const jid = checkGroup(body.jid);
    const request = parseRequest(body);
    const before = repository().get(jid);
    let botAdmin = null;
    if (request.features.some(f => f.enabled)) { try { botAdmin = await getBotAdmin(jid); } catch { botAdmin = null; } }
    const sim = simulator(jid);
    try { await execute(sim, jid, request, phone, botAdmin); }
    catch (error) {
      const message = userMessage(error);
      if (message === null) { logger?.error?.({ component: 'panel', code: error?.code || 'PANEL_PREVIEW_FAILED' }, 'Falha ao simular alteração de ativação.'); throw error; }
      throw new PanelError(422, 'recusado', message);
    }
    const after = sim.state();
    const label = (id) => registry.feature(id)?.name || id;
    const requested = new Set(request.features.map(f => f.id));
    const diffs = [];
    for (const id of new Set([...Object.keys(before.features), ...Object.keys(after.features)]))
      if (Boolean(before.features[id]) !== Boolean(after.features[id])) diffs.push({ id, name: label(id), from: Boolean(before.features[id]), to: Boolean(after.features[id]), cascade: !requested.has(id) });
    const optionDiffs = Object.keys({ ...before.options, ...after.options }).filter(k => JSON.stringify(before.options[k]) !== JSON.stringify(after.options[k])).map(k => ({ key: k, from: before.options[k] ?? null, to: after.options[k] ?? null }));
    const botChange = Boolean(before.bot) !== Boolean(after.bot) ? { from: Boolean(before.bot), to: Boolean(after.bot) } : null;
    if (!diffs.length && !optionDiffs.length && !botChange) throw new PanelError(409, 'sem_mudanca', 'Nada mudaria: o grupo já está assim.');
    const warnings = [];
    if (botChange && !botChange.to) warnings.push('O bot deixa de responder neste grupo (para religar pelo WhatsApp: !boton).');
    for (const d of diffs) {
      const f = registry.feature(d.id);
      if (!d.to && f?.category === 'moderação') warnings.push(`${d.name}: a proteção deixa de valer neste grupo.`);
      if (d.cascade && !d.to) warnings.push(`${d.name} também será desativado (depende de um recurso que você está desligando).`);
    }
    for (const o of optionDiffs) if (o.to === 'kick') warnings.push('Modo “remover” expulsa membros automaticamente.');
    prune();
    if (confirmations.size >= MAX_PENDING) throw new PanelError(429, 'confirmacoes_demais', 'Muitas confirmações pendentes. Aguarde alguns segundos.');
    const token = crypto.randomBytes(24).toString('base64url');
    const expiresAt = now() + CONFIRM_TTL_MS;
    confirmations.set(crypto.createHash('sha256').update(token).digest('hex'), { phone, sessionId, jid, request, fingerprint: fingerprint(before), expiresAt, botAdmin });
    return { token, expiresAt, group: jid, summary: { bot: botChange, features: diffs, options: optionDiffs, warnings } };
  }

  async function apply(body, { phone, sessionId }) {
    prune();
    const key = typeof body.token === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(body.token) ? crypto.createHash('sha256').update(body.token).digest('hex') : null;
    const pending = key ? confirmations.get(key) : null;
    if (!pending || pending.phone !== phone || pending.sessionId !== sessionId) throw new PanelError(410, 'confirmacao_invalida', 'Confirmação inválida ou expirada. Refaça a revisão.');
    confirmations.delete(key);                                    // uso único, mesmo se algo abaixo falhar
    if (fingerprint(repository().get(pending.jid)) !== pending.fingerprint)
      throw new PanelError(409, 'configuracao_mudou', 'A configuração deste grupo mudou depois da revisão (por outro comando ou acesso). Revise novamente.');
    let result;
    try { result = await execute(repository(), pending.jid, pending.request, phone, pending.botAdmin); }
    catch (error) {
      const message = userMessage(error);
      if (message === null) { logger?.error?.({ component: 'panel', code: error?.code || 'PANEL_APPLY_FAILED' }, 'Falha ao aplicar alteração de ativação.'); throw error; }
      throw new PanelError(422, 'recusado', message);
    }
    return { jid: pending.jid, request: pending.request, ...result };
  }

  return { list, detail, preview, apply, checkGroup, pending: () => { prune(); return confirmations.size; }, PanelError };
}

// Descobre se o bot é admin do grupo (uma consulta ao WhatsApp, guardada por 60 s). Sem conexão: null (desconhecido).
function createBotAdminLookup({ getSocket, now = Date.now, ttlMs = 60_000, timeoutMs = 5_000 }) {
  const cache = new Map();
  return async (jid) => {
    const hit = cache.get(jid);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const sock = getSocket();
    if (!sock?.user || typeof sock.groupMetadata !== 'function') return null;
    let timer;
    try {
      const meta = await Promise.race([sock.groupMetadata(jid), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); })]);
      const { IdentityResolver } = await import('../../addons/alcateia/src/identity.js');
      const bot = await new IdentityResolver(sock, '', meta).member(sock.user.id);
      const value = bot?.isAdmin === true;
      cache.set(jid, { at: now(), value });
      return value;
    } catch { return null; } finally { clearTimeout(timer); }
  };
}

module.exports = { createGroups, createBotAdminLookup, PanelError, VIA, MODE_OPTIONS };
