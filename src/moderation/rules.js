'use strict';
// Regras de moderação configuráveis por grupo:
//   • links liberados no AntiLink (!linkpermitido);
//   • palavras do AntiPalavrão (!palavrao);
//   • limite de advertências (!limiteadv), usado pelo !advertir e pelo AntiLink/AntiPalavrão no modo advertir.
// Tudo fica nas opções de ativação do próprio grupo (o mesmo registro do !ativar), com o histórico de alterações dele.
// Só administradores autorizados mudam; a LOBO SECURITY confere a permissão (inclusive com o Anti-Roubo ligado).
const { frameNotice } = require('../menus/render');
const { mono, command } = require('../ui/text');
const { domainOf, foldText } = require('../activations/message-rules');

const LIMITS = Object.freeze({ domains: 30, words: 100, wordLength: 40 });
const WARN = Object.freeze({ min: 2, max: 10, default: 5 });
// Recusas da LOBO SECURITY (guardCommand) explicadas para quem usou o comando.
function refusal(error) {
  const text = String(error?.message || '');
  if (text.startsWith('Aguarde antes de outro comando')) return 'Muitos comandos de administração seguidos. Aguarde alguns segundos e tente de novo.';
  if (/^(Sem autorização|Remetente não confirmado|Use este comando dentro do grupo)/.test(text)) return 'Só administradores deste grupo mudam as regras de moderação. Nada foi alterado.';
  return null;
}
const plain = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const coded = (code, message) => Object.assign(new Error(message), { code });

/** Limite de advertências do grupo (padrão 5). */
function warnLimit(policy) {
  const value = policy?.options?.warn_limit;
  return Number.isInteger(value) && value >= WARN.min && value <= WARN.max ? value : WARN.default;
}
const listOf = (policy, key) => (Array.isArray(policy?.options?.[key]) ? policy.options[key].filter(item => typeof item === 'string') : []);

/** Palavra mostrada parcialmente na lista (p•••a), para a lista não virar ela mesma um palavrão no grupo. */
function maskWord(word) {
  const text = String(word);
  return text.length <= 2 ? text[0] + '•' : text[0] + '•'.repeat(Math.min(6, text.length - 2)) + text[text.length - 1];
}

function createRulesCommands({ service, prefix } = {}) {
  const security = () => service || require('../security/groups/service').security();
  const p = () => prefix || require('../config').get('PREFIX');
  const reply = (sock, ctx, title, lines) => sock.sendMessage(ctx.jid, { text: frameNotice(title, lines) }, { quoted: ctx.msg });
  async function guarded(sock, ctx, title, run) {
    try {
      const guard = security();
      const c = await guard.permissions.guardCommand(sock, ctx, 'settings');
      const actor = c?.actor?.canonical || ctx.sender || 'administrador';
      const store = guard.repository;
      return await run({ store, actor, policy: store.get(ctx.jid), manager: guard.manager });
    } catch (error) {
      const known = /^RULES_/.test(error.code || ''), refused = refusal(error);
      if (!known && !refused) require('../config/logger').logger.warn({ component: 'moderation-rules', code: error.code || 'RULES_FAILED' }, 'Regra de moderação não concluída.');
      return reply(sock, ctx, title, [known ? error.message : refused || 'Não foi possível concluir agora. Tente de novo em instantes.']);
    }
  }
  const save = (store, ctx, actor, key, value) => store.update(ctx.jid, actor, current => ({ ...current, options: { ...current.options, [key]: value } }));

  const links = (sock, ctx) => guarded(sock, ctx, '🔗 LINKS LIBERADOS', async ({ store, actor, policy }) => {
    const [first, ...rest] = (ctx.args || []).map(String), sub = plain(first), list = listOf(policy, 'link_allow');
    if (!sub || ['lista', 'ver'].includes(sub)) return reply(sock, ctx, '🔗 LINKS LIBERADOS', [
      list.length ? list.map((domain, index) => `${index + 1}. ${domain}`).join('\n') : 'Nenhum domínio liberado: o AntiLink apaga qualquer link.',
      `${command(p() + 'linkpermitido add youtube.com')} libera o domínio e os subdomínios dele.`,
      `${command(p() + 'linkpermitido remover youtube.com')} volta a bloquear.`,
      '> Vale para o AntiLink geral e o externo. Convites de grupo continuam com o AntiLink de grupos.',
    ]);
    const domain = domainOf(rest.join(' '));
    if (['add', 'adicionar', 'liberar', 'permitir'].includes(sub)) {
      if (!domain) throw coded('RULES_DOMAIN', `Domínio inválido. Exemplo: ${p()}linkpermitido add youtube.com`);
      if (list.includes(domain)) return reply(sock, ctx, '🔗 LINKS LIBERADOS', [`${domain} já estava liberado.`]);
      if (list.length >= LIMITS.domains) throw coded('RULES_FULL', `O grupo já tem ${LIMITS.domains} domínios liberados. Remova algum antes.`);
      save(store, ctx, actor, 'link_allow', [...list, domain]);
      return reply(sock, ctx, '🔗 LINK LIBERADO', [`✅ Links de ${domain} (e subdomínios) não são mais apagados pelo AntiLink neste grupo.`]);
    }
    if (['remover', 'tirar', 'bloquear', 'del'].includes(sub)) {
      if (!domain || !list.includes(domain)) throw coded('RULES_MISSING', `${domain || 'Esse domínio'} não está na lista. Veja com ${p()}linkpermitido lista.`);
      save(store, ctx, actor, 'link_allow', list.filter(item => item !== domain));
      return reply(sock, ctx, '🔗 LINK BLOQUEADO', [`🚫 Links de ${domain} voltam a ser apagados pelo AntiLink.`]);
    }
    throw coded('RULES_USAGE', `Use ${p()}linkpermitido add dominio, ${p()}linkpermitido remover dominio ou ${p()}linkpermitido lista.`);
  });

  const words = (sock, ctx) => guarded(sock, ctx, '🤬 ANTIPALAVRÃO', async ({ store, actor, policy, manager }) => {
    const [first, ...rest] = (ctx.args || []).map(String), sub = plain(first), list = listOf(policy, 'badwords');
    const active = manager.isEnabled(ctx.jid, 'antipalavrao');
    if (!sub || ['lista', 'ver'].includes(sub)) return reply(sock, ctx, '🤬 ANTIPALAVRÃO', [
      `${active ? '🟢 Ligado' : '🔴 Desligado'} • ${mono(list.length)} de ${LIMITS.words} palavras`,
      ...(list.length ? [list.map(maskWord).join(' • ')] : []),
      `${command(p() + 'palavrao add palavra')} • ${command(p() + 'palavrao remover palavra')}`,
      `${command(p() + 'antipalavrao on')} liga; ${command(p() + 'antipalavrao on warn')} também adverte e ${command(p() + 'antipalavrao on kick')} remove.`,
      '> Palavra inteira, sem diferença de acento ou maiúscula; letras esticadas e trocadas por números também contam. Plural é outra palavra.',
    ]);
    const word = rest.join(' ').trim().replace(/\s+/g, ' ').toLowerCase(), folded = foldText(word);
    if (['add', 'adicionar', 'bloquear'].includes(sub)) {
      if (!folded || folded.length < 2 || word.length > LIMITS.wordLength) throw coded('RULES_WORD', `Informe uma palavra (ou expressão) de 2 a ${LIMITS.wordLength} letras.`);
      if (list.some(item => foldText(item) === folded)) return reply(sock, ctx, '🤬 ANTIPALAVRÃO', ['Essa palavra já está na lista.']);
      if (list.length >= LIMITS.words) throw coded('RULES_FULL', `A lista já tem ${LIMITS.words} palavras. Remova alguma antes.`);
      save(store, ctx, actor, 'badwords', [...list, word]);
      return reply(sock, ctx, '🤬 PALAVRA ADICIONADA', [`✅ ${maskWord(word)} entrou na lista do AntiPalavrão.`, ...(active ? [] : [`> O filtro está desligado: ${p()}antipalavrao on`])]);
    }
    if (['remover', 'tirar', 'liberar', 'del'].includes(sub)) {
      const next = list.filter(item => foldText(item) !== folded);
      if (!folded || next.length === list.length) throw coded('RULES_MISSING', `Essa palavra não está na lista. Veja com ${p()}palavrao lista.`);
      save(store, ctx, actor, 'badwords', next);
      return reply(sock, ctx, '🤬 PALAVRA REMOVIDA', [`✅ ${maskWord(word)} saiu da lista do AntiPalavrão.`]);
    }
    throw coded('RULES_USAGE', `Use ${p()}palavrao add palavra, ${p()}palavrao remover palavra ou ${p()}palavrao lista.`);
  });

  const limit = (sock, ctx) => guarded(sock, ctx, '⚖️ LIMITE DE ADVERTÊNCIAS', async ({ store, actor, policy }) => {
    const arg = String(ctx.args?.[0] || '').trim(), current = warnLimit(policy);
    if (!arg) return reply(sock, ctx, '⚖️ LIMITE DE ADVERTÊNCIAS', [`Neste grupo, quem chega a ${mono(current)} advertências é removido.`, `Mude com ${command(p() + 'limiteadv N')} (de ${WARN.min} a ${WARN.max}).`]);
    if ((ctx.args || []).length > 1 || !/^\d{1,2}$/.test(arg) || Number(arg) < WARN.min || Number(arg) > WARN.max) throw coded('RULES_LIMIT', `Informe um número de ${WARN.min} a ${WARN.max}. Exemplo: ${p()}limiteadv 3`);
    save(store, ctx, actor, 'warn_limit', Number(arg));
    return reply(sock, ctx, '⚖️ LIMITE DE ADVERTÊNCIAS', [`✅ Agora a remoção acontece na ${mono(Number(arg))}ª advertência.`, '> Quem já passou do novo limite só é removido na próxima advertência.']);
  });

  return { links, words, limit };
}

function register(r) {
  const { LEVELS } = require('../middlewares/permissions');
  const handlers = createRulesCommands();
  // No !menu seguranca, junto das outras proteções do grupo: o !menu adm já está no limite de tamanho do WhatsApp.
  const common = { category: 'seguranca', minLevel: LEVELS.GROUP_ADMIN, groupOnly: true };
  r({ ...common, name: 'linkpermitido', aliases: ['linksliberados', 'whitelistlink'], description: 'Domínios que o AntiLink deixa passar neste grupo', usage: '!linkpermitido add|remover|lista dominio', example: '!linkpermitido add youtube.com', handler: handlers.links });
  r({ ...common, name: 'palavrao', aliases: ['palavroes', 'filtropalavras'], description: 'Lista de palavras do AntiPalavrão deste grupo', usage: '!palavrao add|remover|lista palavra', example: '!palavrao add palavra', handler: handlers.words });
  r({ ...common, name: 'limiteadv', aliases: ['limiteadvertencias', 'warnlimit'], description: 'Quantas advertências removem alguém do grupo (2 a 10)', usage: '!limiteadv N', example: '!limiteadv 3', handler: handlers.limit });
}

module.exports = { createRulesCommands, register, warnLimit, maskWord, LIMITS, WARN };
