'use strict';
// Respostas automáticas, avisos e proteções (LOBO SECURITY, só leitura) de um grupo no painel.
// Nada aqui tem regra própria: gravar usa os mesmos serviços dos comandos do WhatsApp
//   - autorrespostas: automation/responses (add/toggle/remove, com a mesma validação do !autoresposta);
//   - respostas simples antigas: as mesmas instruções SQL de utils/database (auto_replies), dentro do contexto do grupo,
//     porque essa tabela é particionada por grupo (isolation/sqlite) e o painel roda fora de qualquer grupo;
//   - avisos: moderation/warnings (reset).
// Toda gravação passa por actions.js (revisão + confirmação de uso único).

const crypto = require('node:crypto');
const context = require('../isolation/context');
const { createResponses, validate: validateRule } = require('../automation/responses');
const { createWarningStore } = require('../moderation/warnings');
const { createSecurityStore } = require('../security/groups/store');
const { maskPhone } = require('./audit');
const { PanelError } = require('./errors');

const MODES = ['contains', 'starts', 'ends', 'exact', 'regex'];
const MODE_TEXT = { contains: 'contém', starts: 'começa com', ends: 'termina com', exact: 'é exatamente', regex: 'casa com o padrão' };
const MAX_RULES = 100;          // o motor só carrega 100 regras por grupo (LIMIT 100 em automation/responses.run)
const MAX_LEGACY = 200;
const TEXT_MAX = 1500;
const preview = (text, n = 120) => { const s = String(text ?? ''); return s.length > n ? s.slice(0, n) + '…' : s; };
const masked = (jid) => (jid ? maskPhone(String(jid)) : null);
const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
const opaqueUser = (group, user) => sha(`${group}|${user}`).slice(0, 16);

function createAutomation({ db, checkGroup, featureEnabled = null, responses = null, warnings = null, security = null } = {}) {
  if (!db || typeof checkGroup !== 'function') throw new TypeError('db e checkGroup são obrigatórios');
  const service = () => responses || createResponses({ db });
  const warningStore = () => warnings || createWarningStore(db);
  const securityStore = () => security || createSecurityStore(db);

  const intField = (value, min, max, label) => {
    if (!Number.isInteger(value) || value < min || value > max) throw new PanelError(400, 'valor_invalido', `${label}: informe um número inteiro de ${min} a ${max}.`);
    return value;
  };
  const textField = (value, max, label) => {
    if (typeof value !== 'string' || !value.trim() || value.length > max) throw new PanelError(400, 'valor_invalido', `${label}: informe um texto de 1 a ${max} caracteres.`);
    return value.trim();
  };

  // ───────── leituras ─────────
  const smartRows = (chat) => db.prepare('SELECT id,trigger,mode,response_type,content,cooldown,chance,enabled FROM smart_responses WHERE chat_jid=? ORDER BY id LIMIT 100').all(chat);
  const smartView = (row, scope) => ({ kind: 'smart', scope, id: row.id, mode: row.mode, trigger: preview(row.trigger, 100), type: row.response_type, enabled: Boolean(row.enabled),
    // Texto aparece; mídia é só o tipo (o arquivo fica no armazenamento do bot e se cadastra respondendo a uma mídia no WhatsApp).
    content: row.response_type === 'text' ? preview(row.content) : null, cooldownSec: Math.round(row.cooldown / 1000), chancePercent: Math.round(row.chance * 100) });
  const legacyRows = (jid) => context.run(jid, () => db.prepare('SELECT id,group_id,trigger,response FROM auto_replies WHERE group_id=? OR group_id IS NULL ORDER BY id LIMIT ?').all(jid, MAX_LEGACY));

  function responsesOverview(rawJid) {
    const jid = checkGroup(rawJid);
    return {
      jid,
      featureOn: featureEnabled ? Boolean(featureEnabled(jid, 'autoresposta')) : null,
      limit: MAX_RULES,
      group: smartRows(jid).map(r => smartView(r, 'group')),
      global: smartRows('*').map(r => smartView(r, 'global')),
      legacy: legacyRows(jid).map(r => ({ kind: 'legacy', scope: r.group_id ? 'group' : 'global', id: r.id, trigger: preview(r.trigger, 100), response: preview(r.response) })),
    };
  }

  const warnedRows = (jid) => db.prepare('SELECT user_jid,total FROM group_warnings WHERE group_jid=? ORDER BY total DESC, user_jid LIMIT 100').all(jid);
  function warningsOverview(rawJid) {
    const jid = checkGroup(rawJid);
    return { jid, members: warnedRows(jid).map(r => ({ id: opaqueUser(jid, r.user_jid), who: masked(r.user_jid), total: r.total })) };
  }

  function securityOverview(rawJid) {
    const jid = checkGroup(rawJid);
    const store = securityStore();
    const policy = store.get(jid);
    const latest = store.latest(jid);
    return {
      jid, level: policy.mode, pausedUntil: policy.pausedUntil || 0,
      limits: { masskick: policy.masskick, masspromote: policy.masspromote, adminRate: policy.adminRate },
      trusted: store.trusted(jid).slice(0, 50).map(t => ({ who: masked(t.user_jid), by: masked(t.configured_by), at: t.configured_at })),
      latest: latest ? { action: preview(latest.action, 60), reason: preview(latest.reason, 160), result: preview(latest.result, 60), at: latest.created_at } : null,
      audits: store.audits(jid, { limit: 10 }).map(a => ({ action: preview(a.action, 60), actor: masked(a.actor_jid), target: masked(a.target_jid), authorized: Boolean(a.authorized), result: preview(a.result, 60), at: a.created_at })),
    };
  }

  // Ecossistema (Lobo Community/Business/Network/Office/Intelligence/Alert): só CONTAGENS e estados por grupo, somente leitura.
  // Nenhum texto de membro, pedido, chamado, denúncia ou lembrança sai daqui; as regras de cada módulo continuam nos comandos.
  function ecosystemOverview(rawJid) {
    const jid = checkGroup(rawJid);
    const one = (sql, ...params) => { try { return db.prepare(sql).get(...params)?.n ?? 0; } catch { return null; } };
    const on = (id) => (featureEnabled ? Boolean(featureEnabled(jid, id)) : null);
    const byStatus = (sql) => { try { return Object.fromEntries(db.prepare(sql).all(jid).map(r => [r.status, r.n])); } catch { return {}; } };
    const persona = (() => { try { return db.prepare('SELECT name FROM lobo_persona WHERE chat_jid=?').get(jid)?.name || null; } catch { return null; } })();
    const cap = (() => { try { return Number(db.prepare("SELECT value FROM lobo_prefs WHERE owner=? AND key='ia.tokens'").get(jid)?.value) || require('../lobo/intelligence').LIMITS.defaultTokens; } catch { return null; } })();
    return {
      jid,
      features: { comunidade: on('lobocomunidade'), negocios: on('lobonegocios'), rede: on('loborede'), escritorio: on('loboescritorio'), persona: on('lobopersona'), base: on('lobobase') },
      community: {
        faq: one('SELECT count(*) n FROM lobo_faq WHERE chat_jid=?', jid), docs: one('SELECT count(*) n FROM lobo_docs WHERE chat_jid=?', jid), directory: one('SELECT count(*) n FROM lobo_dir WHERE chat_jid=?', jid),
        ticketsOpen: one("SELECT count(*) n FROM lobo_tickets WHERE chat_jid=? AND status<>'fechado'", jid), reportsNew: one("SELECT count(*) n FROM lobo_reports WHERE chat_jid=? AND status='novo'", jid),
        networkLinks: one("SELECT count(*) n FROM lobo_net_links WHERE (chat_a=? OR chat_b=?) AND status='ativo'", jid, jid),
      },
      business: { products: one('SELECT count(*) n FROM lobo_catalog WHERE chat_jid=? AND active=1', jid), orders: byStatus('SELECT status, count(*) n FROM lobo_orders WHERE chat_jid=? GROUP BY status'), queueWaiting: one("SELECT count(*) n FROM lobo_queue WHERE chat_jid=? AND status='espera'", jid) },
      intelligence: { persona: persona ? preview(persona, 30) : null, tokensToday: one("SELECT used n FROM lobo_usage WHERE scope=? AND day=? AND kind='tokens'", jid, require('../lobo/personal').dayOf(Date.now())), tokensLimit: cap },
    };
  }

  // ───────── domínio "responses" ─────────
  const chatOf = (scope, jid) => (scope === 'global' ? '*' : jid);
  const findSmart = (chat, id) => smartRows(chat).find(r => r.id === id) || null;
  const findLegacy = (jid, id) => legacyRows(jid).find(r => r.id === id && r.group_id === jid) || null;

  const responses_domain = {
    async prepare(body) {
      const jid = checkGroup(body.jid);
      const action = body.action;
      const kind = body.kind === 'legacy' ? 'legacy' : body.kind === 'smart' ? 'smart' : null;
      if (!kind || !['add', 'toggle', 'delete'].includes(action)) throw new PanelError(400, 'pedido_invalido', 'Pedido inválido.');
      const scope = body.scope === 'global' ? 'global' : 'group';
      if (kind === 'legacy' && scope === 'global') throw new PanelError(400, 'pedido_invalido', 'Respostas simples só podem ser alteradas no próprio grupo.');
      const lines = []; const warns = [];
      let plan; let fingerprint;
      if (scope === 'global') warns.push('Esta é uma regra GLOBAL: vale em todos os grupos que têm a autoresposta ligada.');

      if (kind === 'smart') {
        const chat = chatOf(scope, jid);
        const rows = smartRows(chat);
        fingerprint = JSON.stringify(rows.map(r => [r.id, r.trigger, r.mode, r.enabled, r.content]));
        if (action === 'add') {
          if (rows.length >= MAX_RULES) throw new PanelError(422, 'limite', `Limite de ${MAX_RULES} regras neste escopo: o motor só lê as ${MAX_RULES} primeiras.`);
          const mode = MODES.includes(body.mode) ? body.mode : null;
          if (!mode) throw new PanelError(400, 'valor_invalido', 'Modo de comparação inválido.');
          const rule = { mode, trigger: textField(body.trigger, 100, 'Gatilho'), type: 'text', content: textField(body.content, TEXT_MAX, 'Resposta'),
            cooldown: intField(body.cooldownSec, 1, 86400, 'Tempo entre respostas (segundos)') * 1000, chance: intField(body.chancePercent, 1, 100, 'Chance (%)') / 100 };
          validateRule(rule);                                    // a mesma validação do !autoresposta (inclui o limite de regex)
          plan = { kind, action, scope, jid, chat, rule };
          lines.push(`Quando a mensagem ${MODE_TEXT[mode]}: “${preview(rule.trigger, 100)}”`, `Responder: “${preview(rule.content)}”`, `Tempo mínimo entre respostas: ${rule.cooldown / 1000} s`, `Chance de responder: ${Math.round(rule.chance * 100)}%`);
        } else {
          const id = intField(body.id, 1, Number.MAX_SAFE_INTEGER, 'Regra');
          const row = findSmart(chat, id);
          if (!row) throw new PanelError(404, 'regra_inexistente', 'Regra não encontrada neste escopo.');
          const enabled = action === 'toggle' ? (typeof body.enabled === 'boolean' ? body.enabled : null) : null;
          if (action === 'toggle' && enabled === null) throw new PanelError(400, 'valor_invalido', 'Estado inválido.');
          plan = { kind, action, scope, jid, chat, id, enabled, trigger: row.trigger };
          lines.push(`Regra ${id}: ${MODE_TEXT[row.mode] || row.mode} “${preview(row.trigger, 100)}”`);
          lines.push(action === 'delete' ? 'A regra será apagada.' : enabled ? 'A regra será ligada.' : 'A regra será desligada.');
          if (action === 'delete' && row.response_type !== 'text') warns.push('Regra de mídia: o registro some, mas o arquivo continua no armazenamento do bot (igual ao comando do WhatsApp).');
        }
      } else {
        const rows = legacyRows(jid);
        fingerprint = JSON.stringify(rows.map(r => [r.id, r.group_id, r.trigger, r.response]));
        if (action === 'toggle') throw new PanelError(400, 'pedido_invalido', 'Respostas simples não têm liga/desliga: apague ou crie outra.');
        if (action === 'add') {
          if (rows.filter(r => r.group_id === jid).length >= MAX_LEGACY) throw new PanelError(422, 'limite', `Limite de ${MAX_LEGACY} respostas simples neste grupo.`);
          const trigger = textField(body.trigger, 100, 'Gatilho'); const response = textField(body.response, TEXT_MAX, 'Resposta');
          plan = { kind, action, scope: 'group', jid, trigger, response };
          lines.push(`Quando a mensagem contiver: “${preview(trigger, 100)}”`, `Responder: “${preview(response)}”`);
        } else {
          const id = intField(body.id, 1, Number.MAX_SAFE_INTEGER, 'Resposta');
          const row = findLegacy(jid, id);
          if (!row) throw new PanelError(404, 'regra_inexistente', 'Resposta não encontrada neste grupo (respostas globais antigas não podem ser apagadas por aqui).');
          plan = { kind, action, scope: 'group', jid, id, trigger: row.trigger };
          lines.push(`Resposta ${id}: “${preview(row.trigger, 100)}” → “${preview(row.response)}”`, 'A resposta será apagada.');
        }
      }
      const verb = { add: 'Adicionar', toggle: 'Ligar/desligar', delete: 'Apagar' }[action];
      return { plan, fingerprint, summary: { title: `${verb} ${kind === 'legacy' ? 'resposta simples' : 'autoresposta'}${scope === 'global' ? ' global' : ''}`, lines, warnings: warns } };
    },
    fingerprint(plan) {
      if (plan.kind === 'smart') return JSON.stringify(smartRows(plan.chat).map(r => [r.id, r.trigger, r.mode, r.enabled, r.content]));
      return JSON.stringify(legacyRows(plan.jid).map(r => [r.id, r.group_id, r.trigger, r.response]));
    },
    execute(plan) {
      if (plan.kind === 'smart') {
        const svc = service();
        if (plan.action === 'add') return { id: Number(svc.add(plan.chat, plan.rule)) };
        const result = plan.action === 'delete' ? svc.remove(plan.chat, plan.id) : svc.toggle(plan.chat, plan.id, plan.enabled);
        if (!result.changes) throw new PanelError(409, 'configuracao_mudou', 'A regra não existe mais.');
        return { id: plan.id };
      }
      // Mesmas instruções de utils/database (addAutoR / delAutoR), dentro do contexto do grupo (tabela particionada).
      return context.run(plan.jid, () => {
        if (plan.action === 'add') return { id: Number(db.prepare('INSERT INTO auto_replies(group_id,trigger,response) VALUES (?,?,?)').run(plan.jid, plan.trigger, plan.response).lastInsertRowid) };
        const result = db.prepare('DELETE FROM auto_replies WHERE id=? AND group_id=?').run(plan.id, plan.jid);
        if (!result.changes) throw new PanelError(409, 'configuracao_mudou', 'A resposta não existe mais.');
        return { id: plan.id };
      });
    },
    audit: (plan) => ({ area: 'respostas', action: `${plan.kind}.${plan.action}`, group: plan.jid, scope: plan.scope, id: plan.id ?? null, trigger: preview(plan.trigger ?? plan.rule?.trigger, 40) }),
  };

  // ───────── domínio "warnings" ─────────
  const warnings_domain = {
    async prepare(body) {
      const jid = checkGroup(body.jid);
      if (body.action !== 'reset') throw new PanelError(400, 'pedido_invalido', 'Pedido inválido.');
      const wanted = typeof body.user === 'string' && /^[a-f0-9]{16}$/.test(body.user) ? body.user : null;
      const row = wanted ? warnedRows(jid).find(r => opaqueUser(jid, r.user_jid) === wanted) : null;
      if (!row) throw new PanelError(404, 'membro_inexistente', 'Esse membro não tem avisos neste grupo.');
      return {
        plan: { jid, user: row.user_jid, total: row.total }, fingerprint: String(row.total),
        summary: { title: 'Zerar avisos', lines: [`Membro ${masked(row.user_jid)} — ${row.total} aviso(s) neste grupo`, 'Os avisos serão zerados; fica registro do reinício no histórico de eventos.'], warnings: [] },
      };
    },
    fingerprint: (plan) => String(warningStore().get(plan.jid, plan.user)),
    execute(plan, { phone }) { warningStore().reset(plan.jid, plan.user, phone); return { total: 0 }; },
    audit: (plan) => ({ area: 'avisos', action: 'reset', group: plan.jid, who: masked(plan.user) }),
  };

  return { responsesOverview, warningsOverview, securityOverview, ecosystemOverview, domains: { responses: responses_domain, warnings: warnings_domain }, opaqueUser };
}

module.exports = { createAutomation, MAX_RULES, MAX_LEGACY };
