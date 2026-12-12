'use strict';
// Liga o painel web ao bot. Só sobe quando PANEL_PORT está definido: sem isso nada muda no bot.
// Idempotente: o bot chama attach() a cada reconexão e o servidor sobe uma única vez.

const fs = require('node:fs');
const path = require('node:path');
const { createAuth } = require('./auth');
const { createAudit } = require('./audit');
const { createStatus } = require('./status');
const { createPanelServer } = require('./server');
const { createGroups, createBotAdminLookup } = require('./groups');
const { createAutomation } = require('./automation');
const { createActions } = require('./actions');
const { createEconomy } = require('./economy');
const { createAlcateias } = require('./alcateias');
const { createAdmin } = require('./admin');
const { createManager } = require('../activations/manager');

let instance = null;
let listened = null; // socket cujo connection.update estamos ouvindo
let liveSocket = null; // socket atual (trocado a cada reconexão) para consultas ao WhatsApp
const connection = { state: 'desconhecido', since: null, reconnects: 0, lastCode: null };

// Lê e valida a configuração do ambiente. Nunca lança: devolve os motivos para o !painel explicar ao dono.
function settings(env = process.env) {
  const problems = [];
  const rawPort = String(env.PANEL_PORT || '').trim();
  if (!rawPort) return { enabled: false, problems: ['PANEL_PORT não definido'], port: null };
  const port = /^\d{1,5}$/.test(rawPort) ? Number(rawPort) : NaN;
  if (!(port >= 1 && port <= 65535)) problems.push('PANEL_PORT deve ser um número de 1 a 65535');
  const allowHttp = ['1', 'true', 'sim'].includes(String(env.PANEL_ALLOW_HTTP || '').trim().toLowerCase());
  const trustProxy = ['1', 'true', 'sim'].includes(String(env.PANEL_TRUST_PROXY || '').trim().toLowerCase());
  let publicUrl = String(env.PANEL_PUBLIC_URL || '').trim();
  if (!publicUrl) problems.push('PANEL_PUBLIC_URL não definido (o endereço que o dono abre no navegador)');
  else {
    try {
      const url = new URL(publicUrl);
      if (url.username || url.password || url.search || url.hash || (url.pathname && url.pathname !== '/')) problems.push('PANEL_PUBLIC_URL deve ser só o endereço, sem caminho, usuário ou parâmetros');
      else if (url.protocol === 'https:') publicUrl = url.origin;
      else if (url.protocol === 'http:' && allowHttp) publicUrl = url.origin;
      else if (url.protocol === 'http:') problems.push('PANEL_PUBLIC_URL usa http://. O login só é aceito em https:// (para teste, defina PANEL_ALLOW_HTTP=1, sabendo que o tráfego não é criptografado)');
      else problems.push('PANEL_PUBLIC_URL deve começar com https://');
    } catch { problems.push('PANEL_PUBLIC_URL não é um endereço válido'); }
  }
  const host = String(env.PANEL_HOST || '0.0.0.0').trim();
  return { enabled: problems.length === 0, problems, port, host, publicUrl, allowHttp, trustProxy };
}

// Mensagem do código de confirmação: diz o que será confirmado, para o dono estranhar um código que não pediu.
function confirmationText(code, summary = {}) {
  const lines = (summary.lines || []).slice(0, 4).map(line => `• ${String(line).slice(0, 120)}`);
  return ['🔐 *CÓDIGO DO PAINEL*', '', `Digite no painel para confirmar: *${code}*`, '', `*${String(summary.title || 'Operação').slice(0, 80)}*`, ...lines, '',
    '_Vale por 90 segundos e uma única vez. Se você não pediu isto, ignore e envie_ *!painel sair*.'].join('\n');
}
function withTimeout(promise, ms) {
  let timer;
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'PANEL_SEND_TIMEOUT' })), ms); })]).finally(() => clearTimeout(timer));
}

function readLicense() {
  let configured = false;
  try { configured = require('../licensing/licenseClient').configured(); } catch { /* licenciamento indisponível */ }
  let lastAuthorizedAt = 0;
  try { lastAuthorizedAt = Number(JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../data/lobo-license-state.json'), 'utf8')).lastAuthorizedAt) || 0; } catch { /* ainda não há registro */ }
  return { configured, lastAuthorizedAt };
}

function build(cfg, deps = {}) {
  const logger = deps.logger || require('../config/logger').logger;
  const db = deps.db || require('../utils/database').db;
  const isOwner = deps.isOwner || (phone => require('../utils/owners').ownerNumbers().includes(String(phone)));
  const auth = createAuth({ isOwner, insecure: cfg.allowHttp && !/^https:/i.test(cfg.publicUrl) });
  const audit = createAudit({ db, logger });
  const updater = deps.updater || (() => { try { const { UpdateService } = require('../updater/service'); return new UpdateService({ logger }); } catch { return null; } })();
  const status = createStatus({
    db, logger, updater, pkg: require('../../package.json'), botName: () => require('../config').get('BOT_NAME'),
    dbFile: deps.dbFile || path.resolve(__dirname, '../../data/lobo.db'), getConnection: () => ({ ...connection }), readLicense,
  });
  // Grupos/ativações usam o MESMO repositório e gerenciador do WhatsApp (deps.store só existe nos testes).
  const groups = createGroups({ db, store: deps.store || null, logger, getBotAdmin: createBotAdminLookup({ getSocket: () => liveSocket }) });
  // Respostas automáticas, avisos e proteções: mesmos serviços dos comandos; toda gravação passa por actions (revisão + confirmação).
  const repository = () => deps.store || require('../activations/store').getStore();
  const automation = createAutomation({ db, checkGroup: groups.checkGroup, featureEnabled: (jid, feature) => createManager(repository()).isEnabled(jid, feature) });
  const economy = createEconomy({ db, checkGroup: groups.checkGroup, issue: deps.issueWok || null });
  const alcateias = createAlcateias({ db, checkGroup: groups.checkGroup, source: deps.alcateiaSource || null });
  const admin = createAdmin({ owners: deps.adminOwners || null, updater: deps.updater || null, backups: deps.adminBackups || null, logger });
  // Operações críticas (emitir WoK): o código de confirmação vai ao WhatsApp privado do dono, nunca ao navegador.
  const sendCode = deps.sendCode || (async (phone, code, summary) => {
    const sock = liveSocket;
    if (!sock) throw Object.assign(new Error('WhatsApp desconectado'), { code: 'PANEL_NO_SOCKET' });
    await withTimeout(sock.sendMessage(`${phone}@s.whatsapp.net`, { text: confirmationText(code, summary) }), 8000);
  });
  const actions = createActions({ domains: { ...automation.domains, ...economy.domains, ...alcateias.domains, ...admin.domains }, logger, sendCode });
  const server = createPanelServer({ auth, audit, status, groups, automation, economy, alcateias, admin, actions, publicUrl: cfg.publicUrl, allowHttp: cfg.allowHttp, trustProxy: cfg.trustProxy, logger });
  return { cfg, auth, audit, status, groups, automation, economy, alcateias, admin, actions, server };
}

// Chamado pelo runtime a cada abertura de conexão (inclusive reconexões).
function attach(sock, deps = {}) {
  liveSocket = sock;
  noteConnection({ connection: 'open' });
  if (listened && listened !== sock) listened.ev?.off?.('connection.update', noteConnection); // socket antigo não pode mais mexer no estado
  if (listened !== sock) { sock?.ev?.on?.('connection.update', noteConnection); listened = sock; }
  if (instance) return instance;
  const cfg = settings(deps.env);
  if (!cfg.enabled) {
    if (cfg.problems.length && String(deps.env?.PANEL_PORT ?? process.env.PANEL_PORT ?? '').trim())
      (deps.logger || require('../config/logger').logger).warn({ component: 'panel', code: 'PANEL_CONFIG_INVALID' }, `Painel web desligado: ${cfg.problems.join('; ')}.`);
    return null;
  }
  instance = build(cfg, deps);
  instance.status.sampler.start();
  instance.starting = instance.server.start({ port: cfg.port, host: cfg.host }).then(addr => {
    const logger = deps.logger || require('../config/logger').logger;
    logger.info({ component: 'panel', code: 'PANEL_STARTED' }, `🖥️ Painel web ouvindo na porta ${addr.port}. Peça o link com o comando !painel no privado.`);
    if (!instance.server.secure()) logger.warn({ component: 'panel', code: 'PANEL_INSECURE' }, '⚠️ Painel em HTTP (PANEL_ALLOW_HTTP=1): o tráfego não é criptografado. Use só para teste.');
    return addr;
  }).catch(error => {
    (deps.logger || require('../config/logger').logger).error({ component: 'panel', code: error.code || 'PANEL_START_FAILED' }, 'Não foi possível abrir a porta do painel web; o bot segue funcionando normalmente.');
    try { instance?.status.sampler.stop(); } catch { /* nada a parar */ }
    instance = null;
    return null;
  });
  return instance;
}

function noteConnection(update = {}) {
  const t = Date.now();
  if (update.connection === 'open') { if (connection.state !== 'conectado') { connection.state = 'conectado'; connection.since = t; } }
  else if (update.connection === 'close') {
    connection.state = 'reconectando'; connection.since = t; connection.reconnects += 1;
    connection.lastCode = update.lastDisconnect?.error?.output?.statusCode ?? null;
  } else if (update.connection === 'connecting' && connection.state !== 'conectado') connection.state = 'conectando';
}

async function stop() {
  const current = instance; instance = null; liveSocket = null;
  if (!current) return;
  try { await current.starting; } catch { /* já tratado */ }
  current.status.sampler.stop();
  current.auth.revokeAll();
  await current.server.stop();
}

module.exports = { settings, attach, stop, current: () => instance, noteConnection, connection, build, confirmationText };
