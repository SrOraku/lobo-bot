'use strict';
// Ações do painel com revisão e confirmação, em domínios pequenos (respostas automáticas, avisos, economia, ...).
// Cada domínio é um objeto { prepare, fingerprint, execute, audit } registrado por nome; este módulo cuida do resto:
//   preview(body)  → valida e SIMULA no domínio (sem gravar), devolve o resumo e um token de confirmação;
//   apply({token}) → token de uso único, preso à sessão e ao dono, com validade curta; recusa se o estado mudou depois da revisão.
// Nenhum domínio recebe SQL do navegador: o corpo do pedido só é lido pelo prepare() do domínio, que valida cada campo.
// Operações críticas: o domínio marca `critical: true` e o código de confirmação extra (enviado ao WhatsApp do dono) é exigido aqui.

const crypto = require('node:crypto');
const { PanelError, userMessage } = require('./errors');

const VIA = '#painel';
const DEFAULT_TTL_MS = 90_000;
const DEFAULT_MAX_PENDING = 20;
const CODE_TRIES = 3;

const sha = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

function createActions({ domains = {}, now = Date.now, ttlMs = DEFAULT_TTL_MS, maxPending = DEFAULT_MAX_PENDING, sendCode = null, logger = null } = {}) {
  const pending = new Map();
  const prune = () => { const t = now(); for (const [key, value] of pending) if (value.expiresAt <= t) pending.delete(key); };
  const domainOf = (name) => (typeof name === 'string' && Object.hasOwn(domains, name) ? domains[name] : null);

  async function preview(body, { phone, sessionId }) {
    const name = body?.domain;
    const domain = domainOf(name);
    if (!domain) throw new PanelError(400, 'dominio_invalido', 'Ação desconhecida.');
    let prepared;
    try { prepared = await domain.prepare(body, { phone }); }
    catch (error) {
      const message = userMessage(error);
      if (message === null) { logger?.error?.({ component: 'panel', code: error?.code || 'PANEL_PREPARE_FAILED', domain: name }, 'Falha ao preparar ação do painel.'); throw error; }
      throw error instanceof PanelError ? error : new PanelError(422, 'recusado', message);
    }
    prune();
    if (pending.size >= maxPending) throw new PanelError(429, 'confirmacoes_demais', 'Muitas confirmações pendentes. Aguarde alguns segundos.');
    const token = crypto.randomBytes(24).toString('base64url');
    const expiresAt = now() + ttlMs;
    const entry = { phone, sessionId, domain: name, plan: prepared.plan, fingerprint: prepared.fingerprint === undefined ? null : sha(prepared.fingerprint), expiresAt, tries: 0, code: null };
    let codeSent = false;
    if (domain.critical) {
      if (typeof sendCode !== 'function') throw new PanelError(503, 'codigo_indisponivel', 'Esta operação exige um código no WhatsApp, e o WhatsApp não está disponível agora.');
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      entry.code = sha(token + ':' + code);
      try { await sendCode(phone, code, prepared.summary); codeSent = true; }
      catch (error) {
        logger?.error?.({ component: 'panel', code: error?.code || 'PANEL_CODE_SEND_FAILED', domain: name }, 'Falha ao enviar o código de confirmação.');
        throw new PanelError(503, 'codigo_indisponivel', 'Não consegui enviar o código para o seu WhatsApp. Tente de novo em instantes.');
      }
    }
    pending.set(sha(token), entry);
    return { token, expiresAt, domain: name, summary: prepared.summary, needsCode: Boolean(domain.critical), codeSent };
  }

  async function apply(body, { phone, sessionId }) {
    prune();
    const key = typeof body?.token === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(body.token) ? sha(body.token) : null;
    const entry = key ? pending.get(key) : null;
    if (!entry || entry.phone !== phone || entry.sessionId !== sessionId) throw new PanelError(410, 'confirmacao_invalida', 'Confirmação inválida ou expirada. Refaça a revisão.');
    const domain = domainOf(entry.domain);
    if (entry.code) {
      const given = typeof body.code === 'string' && /^\d{6}$/.test(body.code.trim()) ? body.code.trim() : null;
      const ok = given && crypto.timingSafeEqual(Buffer.from(sha(body.token + ':' + given)), Buffer.from(entry.code));
      if (!ok) {
        entry.tries += 1;
        if (entry.tries >= CODE_TRIES) pending.delete(key);
        throw new PanelError(403, entry.tries >= CODE_TRIES ? 'codigo_bloqueado' : 'codigo_incorreto', entry.tries >= CODE_TRIES ? 'Código incorreto demais. Refaça a revisão para receber outro.' : 'Código incorreto.');
      }
    }
    pending.delete(key);                                      // uso único, mesmo se algo abaixo falhar
    if (entry.fingerprint !== null) {
      let now2;
      try { now2 = sha(await domain.fingerprint(entry.plan)); } catch { now2 = null; }
      if (now2 !== entry.fingerprint) throw new PanelError(409, 'configuracao_mudou', 'Isso mudou depois da revisão (por outro comando ou acesso). Revise novamente.');
    }
    let result;
    try { result = await domain.execute(entry.plan, { phone: phone + VIA }); }
    catch (error) {
      const message = userMessage(error);
      if (message === null) { logger?.error?.({ component: 'panel', code: error?.code || 'PANEL_APPLY_FAILED', domain: entry.domain }, 'Falha ao aplicar ação do painel.'); throw error; }
      throw error instanceof PanelError ? error : new PanelError(422, 'recusado', message);
    }
    return { domain: entry.domain, result: result ?? {}, audit: domain.audit(entry.plan) };
  }

  return { preview, apply, pending: () => { prune(); return pending.size; }, domains: () => Object.keys(domains) };
}

module.exports = { createActions, VIA };
