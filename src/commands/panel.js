'use strict';
// !painel — entrega ao dono, SOMENTE no privado, um link temporário (uso único) para o painel web.
// Subcomandos: sair (encerra tudo), sessoes (lista as abertas), status (como o painel está configurado).

const { card, mono, command: displayCommand } = require('../ui/text');
const { maskIp, maskPhone } = require('../web/audit');

const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const minutes = ms => Math.max(1, Math.round(ms / 60_000));
const plainCard = (title, lines) => card(title, lines, { formatNumbers: false });

function setupHelp(problems, prefix) {
  return plainCard('🖥️ PAINEL WEB DESLIGADO', [
    '🔒 *O painel ainda não está configurado nesta hospedagem.* _Nenhum link foi gerado._',
    ...(problems.length ? ['*Pendências:*', ...problems.map(problem => '• ' + problem)] : []),
    '*Na Bronxys (Startup / Variáveis):*',
    `• ${mono('PANEL_PORT')} = a porta extra liberada para o seu servidor`,
    `• ${mono('PANEL_PUBLIC_URL')} = o endereço https:// que abre o painel`,
    '_Depois reinicie o bot e use_ ' + displayCommand(prefix + 'painel') + ' _de novo no privado._',
    '> 📘 Passo a passo completo: docs/PAINEL-WEB.md',
  ]);
}

async function painel(sock, ctx, deps = {}) {
  const { jid, msg } = ctx;
  const reply = text => sock.sendMessage(jid, { text }, { quoted: msg });
  const prefix = ctx.PREFIX || require('../config').get('PREFIX');
  const web = deps.web || require('../web');

  // Grupo nunca recebe link nem detalhes: o aviso não revela nada do painel.
  if (String(jid).endsWith('@g.us') || ctx.isGroup)
    return reply(plainCard('🔒 SOMENTE NO PRIVADO', ['❌ *Ação inválida!* _Por segurança, o painel só é liberado no chat privado com o bot._', `> 💡 Chame o bot no privado e envie ${displayCommand(prefix + 'painel')}.`]));

  const actor = await (deps.resolveActor || require('../activations/access').resolveActor)(sock, ctx);
  if (!actor.owner || !actor.phone) return reply(plainCard('🔒 ACESSO RESTRITO', ['_Somente donos cadastrados podem abrir o painel web._']));
  const phone = String(actor.phone).split('@')[0].replace(/\D/g, '');
  if (!phone) return reply(plainCard('🔒 ACESSO RESTRITO', ['_Não consegui confirmar o seu número pelo WhatsApp._']));

  const word = fold((ctx.args || [])[0]);
  const panel = web.current();
  if (!panel) return reply(setupHelp(web.settings().problems, prefix));

  if (word === 'sair' || word === 'encerrar' || word === 'revogar') {
    const count = panel.auth.revokeAll(phone);
    panel.audit.record(phone, 'panel.revoke_all', { count });
    return reply(plainCard('🖥️ PAINEL ENCERRADO', [count ? `✅ *${count} acesso(s) encerrado(s).* _Sessões abertas e links pendentes deixaram de valer agora._` : '_Não havia sessão aberta nem link pendente._']));
  }
  if (word === 'sessoes' || word === 'sessao' || word === 'lista') {
    const rows = panel.auth.list(phone);
    return reply(plainCard('🖥️ SESSÕES DO PAINEL', rows.length
      ? [...rows.map((s, i) => `${i + 1}. ${mono(s.id)} _· IP ${s.ip || 'desconhecido'} · último uso há ${minutes(Date.now() - s.lastSeen)} min_`), `> 💡 Use ${displayCommand(prefix + 'painel sair')} para encerrar todas.`]
      : ['_Nenhuma sessão aberta no momento._']));
  }
  if (word === 'status') {
    const cfg = panel.auth.config(); const stats = panel.auth.stats();
    return reply(plainCard('🖥️ STATUS DO PAINEL', [
      `*Servidor:* ${panel.server.running() ? 'ligado' : 'desligado'}`,
      `*Conexão:* ${panel.server.secure() ? 'HTTPS' : '⚠️ HTTP sem criptografia (modo de teste)'}`,
      `*Sessões abertas:* ${stats.sessions} · *Links pendentes:* ${stats.links}`,
      `*Validade do link:* ${minutes(cfg.linkTtlMs)} min · *Inatividade:* ${minutes(cfg.idleMs)} min · *Máximo:* ${Math.round(cfg.absoluteMs / 3600_000 * 10) / 10} h`,
    ]));
  }
  if (word) return reply(plainCard('❌ AÇÃO INVÁLIDA', [`Use ${displayCommand(prefix + 'painel')}, ${displayCommand(prefix + 'painel sessoes')}, ${displayCommand(prefix + 'painel status')} ou ${displayCommand(prefix + 'painel sair')}.`]));

  if (!panel.server.running()) return reply(plainCard('🖥️ PAINEL INDISPONÍVEL', ['❌ *O servidor do painel não está ligado.* _Confira a porta e reinicie o bot; veja o console para o motivo._']));
  const issued = panel.auth.issueLink(phone);
  if (!issued) return reply(plainCard('🖥️ PAINEL INDISPONÍVEL', ['❌ *Não foi possível gerar o link agora.* _Tente de novo em instantes._']));
  panel.audit.record(phone, 'panel.link_issued', { chat: 'privado' });
  const insecure = !panel.server.secure();
  await reply(plainCard('🖥️ PAINEL WEB — LOBO BOT', [
    `🔐 *Link de acesso de uso único.* _Vale por ${minutes(issued.expiresAt - Date.now())} minutos e funciona uma vez._`,
    '_Abra o link na mensagem abaixo no navegador do celular ou do computador._',
    '⚠️ *Não encaminhe nem poste este link.* Quem abrir primeiro entra como você.',
    ...(insecure ? ['⚠️ *Modo de teste sem HTTPS:* _o tráfego não é criptografado. Não use em redes públicas._'] : []),
    `> 🛑 Para encerrar tudo: ${displayCommand(prefix + 'painel sair')}`,
  ]));
  return reply(`${panel.server.baseUrl()}/#t=${issued.token}`);
}

module.exports = { painel, setupHelp, maskIp, maskPhone };
