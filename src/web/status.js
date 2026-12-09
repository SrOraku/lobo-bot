'use strict';
// Dados do dashboard (somente leitura). Nada aqui escreve no banco, abre o socket ou altera configuração.
// Cada leitura que toca o SQLite é guardada por alguns segundos para o painel aberto não pesar no bot.

const os = require('node:os');
const fs = require('node:fs');
const { maskPhone } = require('./audit');

const SAMPLE_MS = 15_000;
const SAMPLES = 120;      // 30 minutos de histórico de CPU/memória
const CACHE_MS = 20_000;

// Amostrador leve de CPU/memória do processo. O timer não segura o processo vivo.
function createSampler({ intervalMs = SAMPLE_MS, size = SAMPLES, now = Date.now, usage = () => process.cpuUsage(), memory = () => process.memoryUsage() } = {}) {
  const points = [];
  let timer = null;
  let last = null;
  function sample() {
    const t = now();
    const cpu = usage();
    const mem = memory();
    let percent = 0;
    if (last && t > last.t) percent = Math.max(0, Math.min(100 * os.cpus().length, ((cpu.user + cpu.system) - (last.cpu.user + last.cpu.system)) / ((t - last.t) * 1000) * 100));
    last = { t, cpu };
    points.push({ t, cpu: Math.round(percent * 10) / 10, rss: mem.rss, heap: mem.heapUsed });
    if (points.length > size) points.shift();
    return points[points.length - 1];
  }
  return {
    start() { if (timer) return; sample(); timer = setInterval(sample, intervalMs); timer.unref?.(); },
    stop() { if (timer) clearInterval(timer); timer = null; },
    sample,
    series: () => points.slice(),
    running: () => timer !== null,
  };
}

function memoryLimit(env = process.env) {
  const constrained = typeof process.constrainedMemory === 'function' ? Number(process.constrainedMemory()) : 0;
  // O Pterodactyl informa o limite da hospedagem em MB; o cgroup (constrainedMemory) vale quando existe.
  const panelMb = Number(env.SERVER_MEMORY);
  if (Number.isFinite(constrained) && constrained > 0 && constrained < 2 ** 50) return { bytes: constrained, source: 'cgroup' };
  if (Number.isFinite(panelMb) && panelMb > 0) return { bytes: panelMb * 1024 * 1024, source: 'SERVER_MEMORY' };
  return { bytes: os.totalmem(), source: 'máquina' };
}

function licenseView({ configured, lastAuthorizedAt, graceMs, now }) {
  if (!configured) return { configured: false, status: 'não configurada', lastAuthorizedAt: null };
  const last = Number(lastAuthorizedAt) || 0;
  if (!last) return { configured: true, status: 'sem confirmação registrada', lastAuthorizedAt: null };
  const age = now - last;
  const status = age <= 2 * 3600_000 ? 'ativa' : age <= graceMs ? 'em tolerância (sem contato recente)' : 'sem confirmação';
  return { configured: true, status, lastAuthorizedAt: last, ageMs: Math.max(0, age) };
}

// Funções que o painel ainda NÃO tem. A interface mostra esta lista como está: nada de botão que finge funcionar.
const UNAVAILABLE = [
  { id: 'comandos', label: 'Estatísticas de comandos', note: 'o bot ainda não guarda contagem de uso por comando' },
  { id: 'economia', label: 'Economia (WoK, investimentos)', note: 'ainda não disponível' },
  { id: 'alcateias', label: 'Alcateias, clãs e territórios', note: 'ainda não disponível' },
  { id: 'administracao', label: 'Administração (donos, permissões, backups)', note: 'ainda não disponível' },
];

// Os jogadores vivem em tabelas por grupo (chat_<hash>_users; ver isolation/sqlite.js). A tabela "users" sem prefixo é só o
// registro antigo, que o bot não usa mais fora de um grupo: contá-la mostraria um número desatualizado. Conta jogadores
// distintos nas partições; sem partições (instalação nova), usa a tabela antiga.
const PARTITION_PREFIX = /^chat_[0-9a-f]{32}_$/;
function countUsers(db) {
  const raw = db[Symbol.for('lobo.rawDatabase')] || db;   // consulta de leitura: não polui o cache de comandos do banco escopado
  let prefixes = [];
  try { prefixes = raw.prepare('SELECT table_prefix FROM chat_partitions').all().map(r => r.table_prefix).filter(p => PARTITION_PREFIX.test(p)); } catch { prefixes = []; }
  if (!prefixes.length) return raw.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const seen = new Set();
  for (let i = 0; i < prefixes.length; i += 100) {
    const sql = prefixes.slice(i, i + 100).map(p => `SELECT jid FROM "${p}users"`).join(' UNION ');
    for (const row of raw.prepare(sql).all()) seen.add(row.jid);
  }
  return seen.size;
}

function createStatus({ db, getConnection = () => ({ state: 'desconhecido' }), updater = null, pkg = {}, botName = () => '', dbFile = null,
  readLicense = () => ({ configured: false }), graceMs = 24 * 3600_000, sampler = createSampler(), now = Date.now, logger = null, cacheMs = CACHE_MS } = {}) {
  let cache = null;
  const warn = (code) => logger?.warn?.({ component: 'panel', code }, 'Leitura do painel não concluída.');

  function counts() {
    if (cache && now() - cache.at < cacheMs) return cache.value;
    const one = (sql) => { try { return db.prepare(sql).get().n; } catch (error) { warn(error.code || 'PANEL_QUERY_FAILED'); return null; } };
    const value = {
      groups: one('SELECT COUNT(*) AS n FROM groups'),
      users: (() => { try { return countUsers(db); } catch (error) { warn(error.code || 'PANEL_QUERY_FAILED'); return null; } })(),
      active24h: one("SELECT COUNT(DISTINCT jid) AS n FROM activity_log WHERE last_message >= datetime('now','-1 day')"),
      dbBytes: (() => { try { return dbFile ? fs.statSync(dbFile).size : null; } catch { return null; } })(),
      activations: (() => {
        try {
          return db.prepare("SELECT a.id,a.feature,a.previous_state,a.new_state,a.actor,a.created_at,g.name AS grupo FROM activation_audit a LEFT JOIN groups g ON g.jid=a.group_jid ORDER BY a.id DESC LIMIT 10").all()
            .map(r => ({ id: r.id, feature: String(r.feature).slice(0, 40), from: r.previous_state, to: r.new_state, by: maskPhone(r.actor), via: String(r.actor).endsWith('#painel') ? 'painel' : 'whatsapp', group: String(r.grupo || 'grupo').slice(0, 40), at: r.created_at }));
        } catch (error) { warn(error.code || 'PANEL_QUERY_FAILED'); return []; }
      })(),
    };
    cache = { at: now(), value };
    return value;
  }

  async function dashboard() {
    const t = now();
    const mem = process.memoryUsage();
    const limit = memoryLimit();
    const series = sampler.series();
    const lastPoint = series[series.length - 1] || sampler.sample();
    let update = null;
    try { update = updater ? await updater.status() : null; } catch (error) { warn(error.code || 'PANEL_UPDATER_FAILED'); }
    const c = counts();
    const connection = getConnection() || { state: 'desconhecido' };
    return {
      generatedAt: t,
      bot: { name: String(botName() || 'Lobo Bot').slice(0, 80), version: pkg.version || null, node: process.versions.node,
        baileys: update?.baileys || null, installedSha: update?.installedSha || null, runningSha: update?.runningSha || null, commitPending: Boolean(update?.commitPending) },
      uptimeSeconds: Math.round(process.uptime()),
      connection: { state: connection.state, since: connection.since || null, reconnects: connection.reconnects || 0, lastCode: connection.lastCode ?? null },
      totals: { groups: c.groups, users: c.users, active24h: c.active24h, dbBytes: c.dbBytes },
      resources: {
        rss: mem.rss, heapUsed: mem.heapUsed, heapTotal: mem.heapTotal, limit: limit.bytes, limitSource: limit.source,
        cpuPercent: lastPoint.cpu, cores: os.cpus().length, load: os.loadavg().map(n => Math.round(n * 100) / 100),
        series: series.map(p => ({ t: p.t, cpu: p.cpu, rss: p.rss })),
      },
      license: licenseView({ ...readLicense(), graceMs, now: t }),
      activity: { activations: c.activations },
      unavailable: UNAVAILABLE,
    };
  }

  return { dashboard, sampler, counts, invalidate() { cache = null; } };
}

module.exports = { createStatus, createSampler, memoryLimit, licenseView, UNAVAILABLE };
