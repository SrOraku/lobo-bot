'use strict';
const { UpdateService, UpdateError } = require('../updater/service');
const { frameNotice } = require('../menus/render');
const { mono, command } = require('../ui/text');
const { shortSha } = require('../updater/service');

const when = value => { const time = Date.parse(value); return Number.isFinite(time) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(time) + ' (Brasília)' : 'desconhecida'; };
// Linhas do relatório de diagnóstico, sempre curtas: o WhatsApp não é lugar de despejar logs.
function diagnosisLines(data) {
  const { report, tests, status, remote } = data, lines = [];
  if (!report && !tests) lines.push('📭 Nenhuma tentativa de atualização registrada neste servidor ainda.');
  if (report) {
    lines.push(`${report.ok ? '✅' : '❌'} *Última tentativa:* ${mono(when(report.at))} • ${Math.round((report.durationMs || 0) / 1000)}s`);
    if (!report.ok) lines.push(`🧭 *Etapa:* ${mono(report.stage || '?')} • *Código:* ${mono(report.code || '?')}`, `💬 ${report.reason || ''}`);
    if (!report.ok && report.detail) lines.push(`🔎 *Detalhe:* ${report.detail}`);
    if (report.tests?.length) lines.push(`🧪 *Testes:* ${report.tests.map(mono).join(', ')}`);
    for (const item of (report.testDetails || []).slice(0, 3)) lines.push(`  ✖ ${mono(item.file + (item.line ? ':' + item.line : ''))}${item.name ? ' › ' + item.name : ''} — ${item.message}`);
    if (report.testsUnfinished?.length) lines.push(`⏳ *Não terminou:* ${report.testsUnfinished.map(mono).join(', ')}`);
    if (report.timeline?.length) lines.push(`⏱️ ${report.timeline.slice(-8).map(item => `${item.step}${item.failed ? ' ✖' : ''} ${Math.round(item.ms / 100) / 10}s`).join(' • ')}`);
    lines.push(`🖥️ Node ${mono(report.node)} • ${mono(report.platform)} • ${report.memoryMb} MB`);
    if (Number.isFinite(report.diskFreeMb)) lines.push(`💾 *Espaço livre:* ${mono(report.diskFreeMb + ' MB')} na instalação${Number.isFinite(report.tmpFreeMb) ? ` • ${mono(report.tmpFreeMb + ' MB')} na pasta temporária` : ''}`);
  }
  const run = tests || report?.testRun;
  if (run) lines.push(`🔬 *Execução dos testes:* ${run.counts ? `${run.counts.pass ?? run.pass ?? '?'} ok, ${run.counts.fail ?? run.fail ?? 0} falhas` : `${run.pass ?? '?'} ok, ${run.fail ?? 0} falhas`} • saída ${run.exitCode ?? '-'}${run.signal ? ` • sinal ${run.signal}` : ''}${run.timedOut ? ' • tempo esgotado' : ''}${run.suspectedMemoryKill || run.memoryKill ? ' • suspeita de falta de memória' : ''} • ${run.concurrency ?? '?'} em paralelo`);
  lines.push(...commitLines(status, remote));
  lines.push(`> Os arquivos completos ficam em ${mono('updates/last-report.json')} e ${mono('updates/last-test-report.json')}.`);
  return lines;
}
function commitLines(status, remote) {
  if (!status) return [];
  const installed = shortSha(status.installedSha), running = shortSha(status.runningSha), latest = shortSha(remote);
  const lines = [`🔖 *Commit instalado:* ${mono(installed || 'não registrado (instalação inicial)')} • *em execução:* ${mono(running || 'não registrado')}${latest ? ` • *no GitHub:* ${mono(latest)}` : ''}`];
  if (status.commitPending) lines.push('⏳ Os arquivos novos já estão no disco, mas o bot ainda roda o código antigo: falta reiniciar.');
  else if (latest && installed && latest !== installed) lines.push(`🆕 Há uma versão mais nova no GitHub. Envie ${mono('!atualizar bot')}.`);
  else if (latest && installed && latest === installed) lines.push('✅ Você está na versão mais recente do GitHub.');
  return lines;
}

async function verifiedOwner(sock, ctx, ownerNumber) {
  const owners = new Set([ownerNumber].flat().map(number => String(number || '').replace(/\D/g, '')).filter(Boolean));
  const key = ctx.msg?.key;
  if (!owners.size || !key?.remoteJid || key.remoteJid === 'status@broadcast') return false;
  const { IdentityResolver, normalizeJid, verifiedMember } = await import('../../addons/alcateia/src/identity.js');
  const group = key.remoteJid.endsWith('@g.us');
  const sender = normalizeJid(key.fromMe ? sock.user?.id : group ? key.participant : key.remoteJid);
  if (!sender) return false;
  const alternate = key.fromMe ? sock.user?.lid : group ? key.participantAlt : key.remoteJidAlt;
  let metadata = null;
  if (group) {
    try { metadata = await sock.groupMetadata(key.remoteJid); }
    catch { /* Sem metadados, somente telefone ou mapeamento confirmado autoriza. */ }
  }
  const resolver = new IdentityResolver(sock, '', metadata);
  const actor = await verifiedMember(resolver, sender, alternate);
  return !!actor?.phoneNumber && owners.has(actor.phoneNumber.split('@')[0]);
}

function createUpdateHandler({ service, config = require('../config'), logger = require('../config/logger').logger, restart = require('../updater/supervisor'), notifyTimeoutMs = 5000 } = {}) {
  service = service || new UpdateService({ logger });
  return async (sock, ctx) => {
    const value = key => typeof config.get === 'function' ? config.get(key) : config[key];
    const p = value('PREFIX') || '!';
    const frame = (title, lines) => frameNotice(`${title === 'ATUALIZAÇÃO INSTALADA' ? '📦' : '👑'} ${title}`, lines);
    const reply = (title, lines) => sock.sendMessage(ctx.jid || ctx.msg?.key?.remoteJid,
      { text: frame(title, lines) }, { quoted: ctx.msg });
    async function notify(title, lines) {
      let timer;
      try {
        await Promise.race([Promise.resolve().then(() => reply(title, lines)), new Promise((_, reject) => {
          timer = setTimeout(() => reject(Object.assign(Error('UPDATE_NOTICE_TIMEOUT'), { code: 'UPDATE_NOTICE_TIMEOUT' })), notifyTimeoutMs);
        })]);
        return true;
      } catch (error) {
        logger.warn?.({ component: 'updater', code: error.code || 'UPDATE_NOTICE_FAILED' }, 'Não foi possível confirmar a entrega do aviso de atualização.');
        return false;
      } finally { clearTimeout(timer); }
    }
    async function finish(result, pending = false) {
      const automatic = restart.canRestart();
      // O processo que instala ainda roda o código ANTIGO: ele só diz "instalado". Quem confirma "ativa" é o processo novo, depois de reiniciar.
      const jid = ctx.jid || ctx.msg?.key?.remoteJid, sha = shortSha(result.sha);
      if (automatic && !pending) await Promise.resolve(service.noteRestart?.({ jid, sha: result.sha, version: result.version })).catch(() => {});
      await notify(pending ? 'REINÍCIO DA ATUALIZAÇÃO' : 'ATUALIZAÇÃO INSTALADA', [
        pending ? '✅ Os arquivos novos já estão aplicados. Não será feita outra instalação.' : `📦 *${action === 'bot' ? 'Bot' : 'Baileys'}:* ${mono(result.version)}${sha ? ` • commit ${mono(sha)}` : ''}`,
        ...(result.backup ? [`💾 *Backup do código e dados:* ${mono('updates/' + result.backup)}`] : []),
        automatic ? '♻️ Reiniciando automaticamente para carregar os arquivos novos. A sessão será reutilizada. Quando o bot voltar eu confirmo aqui qual commit está rodando.' : '⚙️ O bot continua rodando o código ANTIGO até ser reiniciado. Reinicie pelo painel (preserve os dados) ou deixe o comando de inicialização como npm start para as próximas atualizações reiniciarem sozinhas.',
      ]);
      if (!automatic) return;
      let accepted = false;
      try { accepted = await restart.requestRestart() !== false; }
      catch (error) { logger.error?.({ component: 'updater', code: error.code || 'RESTART_REQUEST_FAILED' }, 'Arquivos aplicados; pedido de reinício não confirmado.'); }
      if (!accepted) await notify('ARQUIVOS ATUALIZADOS', [`⚠️ Não foi possível confirmar o reinício.\n> Envie ${command(p + 'atualizar bot')} novamente para tentar concluir.`, '🛡️ Não apague sessão, banco ou configurações.']);
    }
    let owner = false;
    try {
      owner = await verifiedOwner(sock, ctx, require('../utils/owners').ownerNumbers(config));
    } catch {}
    if (!owner) return reply('ACESSO DO DONO', ['🐺 Este comando é exclusivo do dono do bot.']);
    const args = ctx.args || [];
    if (!args.length) return reply('ATUALIZAÇÃO DA ALCATEIA', [
      `${command(p + 'atualizar status')} — _Versões e commit instalado_`,
      `${command(p + 'atualizar diagnostico')} — _Relatório da última tentativa_`,
      `${command(p + 'atualizar bot')} — _Código do repositório_`,
      `${command(p + 'atualizar baileys')} — _Última versão oficial compatível_`,
      '🛡️ Código e dependências são verificados antes da troca.',
      restart.canRestart() ? '♻️ Reinício automático ativo: aguarde o bot voltar, sem novo pareamento.' : '⚙️ Configuração única na hospedagem: npm start, tudo em minúsculas, para habilitar o reinício automático.',
      '💻 A versão do Node é configurada no painel do servidor.',
    ]);
    const typed = String(args[0]).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const action = ['diag', 'diagnostico', 'relatorio'].includes(typed) ? 'diagnostico' : typed;
    if (args.length !== 1 || !['status', 'bot', 'baileys', 'diagnostico'].includes(action)) {
      return reply('COMANDO INVÁLIDO', [`> Use ${command(p + 'atualizar status, diagnostico, bot ou baileys')}.`]);
    }
    try {
      if (action === 'status') {
        const state = await service.status();
        return reply('STATUS DE ATUALIZAÇÃO', [
          `🤖 *Bot:* ${mono(state.version)}`, `💻 *Node:* ${mono(state.node)}`, `🐺 *Baileys:* ${mono(state.baileys)}`,
          `⚙️ *Atualizando:* ${state.active ? 'sim' : 'não'}`,
          `⏳ *Reinício pendente:* ${state.needsRestart ? 'sim' : 'não'}`,
          `♻️ *Supervisor automático:* ${restart.canRestart() ? 'ativo' : 'inativo — inicialize com npm start'}`,
          `⭐ *Última atualização:* ${mono(state.last?.at || 'nenhuma por comando')}`,
          `❤️ *Saúde:* ${state.health?'versão em teste • '+mono(state.health.crashCount)+' falhas':'sem versão em teste'}`,
          `🔐 *Integridade:* ${state.last?.integrity||'commit fixado'}`,
          ...commitLines(state, await service.remote?.().catch(() => null)),
        ]);
      }
      if (action === 'diagnostico') return reply('DIAGNÓSTICO DA ATUALIZAÇÃO', diagnosisLines(await service.diagnostic()));
      if (service.needsRestart) return finish({}, true);
      await notify('ATUALIZAÇÃO INICIADA', ['⚙️ Aguarde a verificação e instalação.', '🛡️ Sessão, configurações e dados dos jogos serão preservados.']);
      const result = await service.update(action);
      if (result.already) return reply('JÁ ATUALIZADO', [`✅ ${action === 'bot' ? 'Bot' : 'Baileys'} já está atualizado (${mono(result.version)}).`]);
      return finish(result);
    } catch (error) {
      if (error.code === 'RESTART_REQUIRED') return finish({}, true);
      logger.error?.({ error: error.message }, 'Atualização não concluída.');
      return reply('ATUALIZAÇÃO NÃO CONCLUÍDA', [
        error instanceof UpdateError ? `🐺 ${error.message}` : '🐺 Não consegui atualizar. Consulte o log do servidor.',
        `> Detalhes completos: ${command(p + 'atualizar diagnostico')}`,
      ]);
    }
  };
}
let handler;
function update(sock, ctx) { if (!handler) handler = createUpdateHandler(); return handler(sock, ctx); }
module.exports = { update, createUpdateHandler, verifiedOwner, diagnosisLines };
