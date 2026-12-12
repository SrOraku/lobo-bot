'use strict';
// Administração no painel: donos, atualização (diagnóstico) e backups do jogo.
//   Donos:       a mesma regra e o mesmo armazenamento do !donos (security/settings, chave "owners"): só o dono principal ou o
//                criador cadastram/removem; criador e dono principal não saem; donos do ambiente (BOT_OWNER/BOT_OWNERS) só saem
//                alterando o ambiente; máximo de 20 cadastrados. É operação CRÍTICA: código de 6 dígitos no WhatsApp (actions.js).
//   Atualização: SÓ leitura, pelo UpdateService.diagnostic() (o mesmo do !atualizar diagnostico). Atualizar continua pelo
//                WhatsApp (!atualizar bot), porque troca arquivos e reinicia o bot, derrubando o próprio painel.
//   Backups:     lista e cria a cópia do jogo da alcateia pelo BackupManager do módulo (o mesmo do backup automático e do
//                !admin backup). Restaurar NÃO existe aqui: o bot não tem restauração e, com o SQLite ligado, o estado oficial do jogo
//                fica em universal_game_states/universal_wallets, então copiar o JSON de volta não restauraria nada.
// O painel nunca lê nem escreve o arquivo .env, as sessões do WhatsApp ou o banco por SQL.

const crypto = require('node:crypto');
const { maskPhone } = require('./audit');
const { PanelError } = require('./errors');

const MAX_REGISTERED = 20;           // o mesmo limite do !donos
const BACKUP_GAP_MS = 30_000;        // entre duas cópias pedidas pelo painel
const sha = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const opaqueOwner = (number) => sha(`owner|${number}`).slice(0, 16);
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, max);
const masked = (number) => (number ? maskPhone(String(number)) : null);
const text = (value, max) => (value == null ? null : clean(value, max));
const finite = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

function defaultOwners() {
  return { config: () => require('../config'), settings: () => require('../security/settings'), lib: () => require('../utils/owners') };
}

function createAdmin({ owners = null, updater = null, backups = null, now = Date.now, logger = null } = {}) {
  const own = owners || defaultOwners();
  const service = () => updater || (updater = new (require('../updater/service').UpdateService)({ logger: logger || undefined }));
  const plugin = () => require('../../plugins/alcateia-rp');
  const listBackups = backups?.list || (() => plugin().panelBackups());
  const makeBackup = backups?.create || (() => plugin().panelBackup());
  let lastBackupAt = 0;

  // ───────── donos ─────────
  function ownerState(phone) {
    const config = own.config(); const lib = own.lib(); const settings = own.settings();
    const root = lib.primaryOwner(config);
    const registered = [...new Set((settings.get('owners', []) || []).map(String))];
    const all = lib.configuredOwners(config);
    const environment = all.filter(n => !lib.isCreator(n) && n !== root && !registered.includes(n));
    return { lib, settings, root, registered, environment, canManage: Boolean(phone) && (String(phone) === root || lib.isCreator(phone)) };
  }

  function ownersOverview(phone) {
    const s = ownerState(phone);
    const rows = [{ id: opaqueOwner(s.lib.CREATOR.number), who: masked(s.lib.CREATOR.number), role: 'criador', removable: false }];
    if (s.root && !s.lib.isCreator(s.root)) rows.push({ id: opaqueOwner(s.root), who: masked(s.root), role: 'principal', removable: false });
    for (const n of s.environment) rows.push({ id: opaqueOwner(n), who: masked(n), role: 'ambiente', removable: false });
    for (const n of s.registered) rows.push({ id: opaqueOwner(n), who: masked(n), role: 'cadastrado', removable: s.canManage });
    return { canManage: s.canManage, limit: MAX_REGISTERED, registered: s.registered.length, owners: rows };
  }

  // ───────── backups ─────────
  async function backupsOverview() {
    const r = await listBackups();
    return { items: (r.items || []).map(i => ({ name: clean(i.name, 120), size: finite(i.size) ?? 0, at: finite(i.at) })), total: finite(r.total) ?? 0, bytes: finite(r.bytes) ?? 0, everyHours: finite(r.everyHours) };
  }

  async function overview({ phone } = {}) {
    return { owners: ownersOverview(phone), backups: await backupsOverview() };
  }

  // ───────── atualização (somente leitura) ─────────
  async function updateOverview() {
    let d;
    try { d = await service().diagnostic(); }
    catch (error) { logger?.warn?.({ component: 'panel', code: error?.code || 'PANEL_UPDATE_DIAGNOSTIC_FAILED' }, 'Falha ao ler o diagnóstico de atualização.'); return { available: false }; }
    const st = d.status || null; const report = d.report || null;
    const short = (v) => (typeof v === 'string' && /^[a-f0-9]{7,40}$/.test(v) ? v.slice(0, 7) : null);
    return {
      available: true,
      status: st ? { version: text(st.version, 30), node: text(st.node, 30), baileys: text(st.baileys, 40), active: Boolean(st.active), needsRestart: Boolean(st.needsRestart), commitPending: Boolean(st.commitPending),
        installed: short(st.installedSha), running: short(st.runningSha), inHealthPeriod: Boolean(st.health) } : null,
      remote: short(d.remote),
      last: report ? {
        at: text(report.at, 40), action: text(report.action, 20), ok: Boolean(report.ok), durationMs: finite(report.durationMs), stage: text(report.stage, 40), code: text(report.code, 60), reason: text(report.reason, 400), detail: text(report.detail, 200),
        from: short(report.installedBefore), to: short(report.target), node: text(report.node, 30), platform: text(report.platform, 40), memoryMb: finite(report.memoryMb),
        tests: Array.isArray(report.tests) ? report.tests.slice(0, 10).map(t => clean(t, 80)) : [],
        failures: Array.isArray(report.testDetails) ? report.testDetails.slice(0, 3).map(t => ({ file: text(t.file, 100), line: finite(t.line), name: text(t.name, 120), message: text(t.message, 200) })) : [],
        unfinished: Array.isArray(report.testsUnfinished) ? report.testsUnfinished.slice(0, 5).map(t => clean(t, 80)) : [],
      } : null,
      error: d.error ? { at: text(d.error.at, 40), code: text(d.error.code, 60), reason: text(d.error.reason || d.error.message, 300) } : null,
      rollback: d.rollback ? { at: finite(d.rollback.at), reason: text(d.rollback.reason, 300) } : null,
    };
  }

  // ───────── domínio crítico "owners" ─────────
  const owners_domain = {
    critical: true,
    async prepare(body, { phone }) {
      const s = ownerState(phone);
      if (!['add', 'remove'].includes(body.action)) throw new PanelError(400, 'pedido_invalido', 'Pedido inválido.');
      if (!s.canManage) throw new PanelError(403, 'somente_principal', 'Somente o dono principal ou o criador cadastram ou removem donos.');
      let number; let who; const lines = []; const warnings = [];
      if (body.action === 'add') {
        number = typeof body.number === 'string' ? body.number.replace(/[\s+().-]/g, '') : '';
        if (!/^\d{10,15}$/.test(number)) throw new PanelError(400, 'valor_invalido', 'Número: informe com DDI e somente dígitos (10 a 15).');
        if (s.lib.isCreator(number)) throw new PanelError(422, 'criador', 'O criador é dono absoluto em qualquer instalação; não precisa ser cadastrado.');
        if (number === s.root || s.registered.includes(number) || s.environment.includes(number)) throw new PanelError(422, 'ja_dono', 'Esse número já é dono.');
        if (s.registered.length >= MAX_REGISTERED) throw new PanelError(422, 'limite', `Limite de ${MAX_REGISTERED} donos cadastrados por aqui.`);
        who = masked(number);
        lines.push(`Cadastrar como dono: ${who}`);
        warnings.push('Este número passa a ter autoridade de dono: comandos de dono, emissão de WoK e acesso ao painel (se pedir o link no privado). Confira o número digitado.');
      } else {
        const wanted = typeof body.owner === 'string' && /^[a-f0-9]{16}$/.test(body.owner) ? body.owner : null;
        const found = wanted ? s.registered.find(n => opaqueOwner(n) === wanted) : null;
        if (!found) {
          if (wanted && (s.environment.some(n => opaqueOwner(n) === wanted) || wanted === opaqueOwner(s.root) || wanted === opaqueOwner(s.lib.CREATOR.number))) throw new PanelError(422, 'nao_removivel', 'Esse dono vem do ambiente da instalação (ou é o principal/criador) e não sai por aqui.');
          throw new PanelError(404, 'dono_inexistente', 'Esse número não está entre os donos cadastrados.');
        }
        number = found; who = masked(found);
        lines.push(`Remover dono: ${who}`);
        warnings.push('Ele perde na hora o acesso aos comandos de dono e ao painel; as sessões dele deixam de valer imediatamente.');
      }
      return { plan: { action: body.action, number }, fingerprint: JSON.stringify(s.registered), summary: { title: body.action === 'add' ? 'Cadastrar dono' : 'Remover dono', lines, warnings } };
    },
    fingerprint: () => JSON.stringify(ownerState(null).registered),
    execute(plan, { phone }) {
      // Reconfere na hora de gravar: a permissão do prepare vale até 90 s antes. O ator chega como "<numero>#painel".
      if (!ownerState(String(phone).split('#')[0]).canManage) throw new PanelError(403, 'somente_principal', 'Somente o dono principal ou o criador cadastram ou removem donos.');
      const s = ownerState(null);
      const next = plan.action === 'add' ? [...new Set([...s.registered, plan.number])] : s.registered.filter(n => n !== plan.number);
      if (next.length > MAX_REGISTERED) throw new PanelError(422, 'limite', `Limite de ${MAX_REGISTERED} donos cadastrados por aqui.`);
      s.settings.set('owners', next, phone, 'owners.' + (plan.action === 'add' ? 'adicionar' : 'remover'));
      return { owners: next.length };
    },
    audit: (plan) => ({ area: 'administracao', action: 'owners.' + plan.action, who: masked(plan.number) }),
  };

  // ───────── domínio "backup" ─────────
  const backup_domain = {
    async prepare(body) {
      if (body.action !== 'create') throw new PanelError(400, 'pedido_invalido', 'Pedido inválido.');
      if (now() - lastBackupAt < BACKUP_GAP_MS) throw new PanelError(429, 'muito_cedo', 'Uma cópia foi criada agora há pouco. Aguarde alguns segundos.');
      return { plan: {}, summary: { title: 'Criar backup do jogo da alcateia', lines: ['Uma cópia completa do jogo (todos os grupos) na pasta de backups do módulo.'], warnings: ['Não substitui nada e não restaura nada; ocupa espaço em disco (o módulo guarda as cópias).'] } };
    },
    async execute() {
      if (now() - lastBackupAt < BACKUP_GAP_MS) throw new PanelError(429, 'muito_cedo', 'Uma cópia foi criada agora há pouco. Aguarde alguns segundos.');
      lastBackupAt = now();
      try { const done = await makeBackup(); return { name: clean(done?.name, 120) }; }
      catch (error) {
        lastBackupAt = 0;
        if (error instanceof PanelError) throw error;
        logger?.error?.({ component: 'panel', code: error?.code || 'PANEL_BACKUP_FAILED' }, 'Falha ao criar o backup do jogo pelo painel.');
        throw new PanelError(500, 'falha_interna', 'Não foi possível criar a cópia (disco cheio ou sem permissão?). O motivo está no log do bot.');
      }
    },
    audit: () => ({ area: 'administracao', action: 'backup.create' }),
  };

  return { overview, updateOverview, domains: { owners: owners_domain, backup: backup_domain }, opaqueOwner, MAX_REGISTERED };
}

module.exports = { createAdmin, MAX_REGISTERED };
