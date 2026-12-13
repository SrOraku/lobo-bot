'use strict';

// Lobo Concierge com ações (Fase H, seção 15). "lobo, fecha o grupo" vira uma PROPOSTA; nada roda
// sem confirmação. Regras:
//  • só as ações da lista abaixo: reversíveis e sem alvo pessoal (nada de banir, remover, advertir,
//    promover ou rebaixar alguém: punição continua sendo decisão humana, pelo comando direto);
//  • só administradores recebem a proposta; confirma a MESMA pessoa, no mesmo grupo, em até 60 s;
//  • a execução passa pelo registro de comandos como se a pessoa tivesse digitado o comando:
//    a checagem de permissão, as ativações e o LOBO SECURITY do próprio comando continuam valendo;
//  • frase com negação ("não fecha o grupo") ou pergunta de como fazer ("como fecho o grupo?")
//    nunca vira ação; duas ações na mesma frase também não (uma por vez).
const context = require('../isolation/context');

const CONFIRM_MS = 60 * 1000;
const ON = '(liga|ligar|ligue|ativa|ativar|ative|aciona|acionar|acione)';
const OFF = '(desliga|desligar|desligue|desativa|desativar|desative|tira|tirar|tire)';
const toggle = (id, name, title) => [
  { id: id + '-on', label: `ligar o ${title}`, command: id, args: ['on'], rule: new RegExp(`\\b${ON}\\b.{0,20}\\b${name}\\b`) },
  { id: id + '-off', label: `desligar o ${title}`, command: id, args: ['off'], rule: new RegExp(`\\b${OFF}\\b.{0,20}\\b${name}\\b`) },
];
const ACTIONS = Object.freeze([
  { id: 'fechar', label: 'fechar o grupo (só admins enviam mensagens)', command: 'fechargrupo', args: [], rule: /\b(fecha|fechar|feche|tranca|trancar|tranque)\b.{0,20}\bgrupo\b/ },
  { id: 'abrir', label: 'abrir o grupo (todos enviam mensagens)', command: 'abrirgrupo', args: [], rule: /\b(abre|abrir|abra|destranca|destrancar|destranque)\b.{0,20}\bgrupo\b/ },
  ...toggle('antilink', 'anti ?links?', 'AntiLink'),
  ...toggle('antiflood', 'anti ?flood', 'AntiFlood'),
  ...toggle('antispam', 'anti ?spam', 'AntiSpam'),
  { id: 'pausar', label: 'pausar as automações do grupo', command: 'automacoes', args: ['pausar'], rule: /\b(pausa|pausar|pause|para|parar|pare)\b.{0,20}\bautomac(ao|oes)\b/ },
  { id: 'retomar', label: 'retomar as automações do grupo', command: 'automacoes', args: ['retomar'], rule: /\b(retoma|retomar|retome|volta|voltar|religa|religar)\b.{0,20}\bautomac(ao|oes)\b/ },
  { id: 'emergencia-on', label: 'ligar o modo de emergência (fecha o grupo e liga AntiFlood, AntiSpam e AntiLink)', command: 'emergencia', args: ['on'], rule: new RegExp(`\\b${ON}\\b.{0,20}\\bemergencia\\b`) },
  { id: 'emergencia-off', label: 'desligar o modo de emergência (devolve tudo como estava)', command: 'emergencia', args: ['off'], rule: new RegExp(`\\b(${OFF.slice(1, -1)}|encerra|encerrar|encerre)\\b.{0,20}\\bemergencia\\b`) },
]);

const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9 ]+/gu, ' ').replace(/\s+/gu, ' ').trim();
const NEGATION = /\b(nao|nunca|jamais|nem)\b/;
const HOW_TO = /\b(como|qual|quais|onde|quando|porque|por que|pra que)\b/;
// Pedido com horário ("fecha o grupo às 22h", "amanhã") não roda agora: o caminho é o agendamento.
const SCHEDULE = /\b(\d{1,2} ?h(oras?)?|\d{1,2} \d{2}|amanha|depois|daqui|mais tarde|de noite|a noite)\b/;

// Devolve null (não é pedido de ação), { action }, { ambiguous: [...] } ou { schedule } (pedido com horário).
function parseAction(text) {
  const folded = fold(text);
  if (!folded || NEGATION.test(folded) || HOW_TO.test(folded)) return null;
  const found = ACTIONS.filter(action => action.rule.test(folded));
  if (!found.length) return null;
  if (found.length > 1) return { ambiguous: found.map(action => action.label) };
  if (SCHEDULE.test(folded)) return { schedule: found[0] };
  return { action: found[0] };
}

function createPending({ now = Date.now, ttl = CONFIRM_MS, max = 1000 } = {}) {
  const items = new Map();
  const key = (chat, user) => context.chatId(chat) + '|' + String(user);
  const sweep = () => { for (const [id, item] of items) if (item.expires <= now()) items.delete(id); };
  function propose(chat, user, action) {
    sweep();
    if (items.size >= max) items.delete(items.keys().next().value);
    const item = { id: action.id, command: action.command, args: [...action.args], label: action.label, expires: now() + ttl };
    items.set(key(chat, user), item);
    return item;
  }
  // Só quem pediu, no mesmo chat, dentro do prazo. Retira o pedido: confirmar duas vezes não repete a ação.
  function take(chat, user) {
    sweep();
    const id = key(chat, user), item = items.get(id);
    if (!item) return null;
    items.delete(id);
    return item;
  }
  const cancel = (chat, user) => { sweep(); return items.delete(key(chat, user)); };
  const peek = (chat, user) => { sweep(); return items.get(key(chat, user)) || null; };
  return { propose, take, cancel, peek };
}

function createConcierge({
  pending = createPending(),
  levelOf = (...args) => require('../middlewares/permissions').resolveLevel(...args),
  execute = (...args) => require('../core/commandRegistry').execute(...args),
  exists = name => require('../core/commandRegistry').registry.has(name),
  prefix = () => require('../config').get('PREFIX') || '!',
} = {}) {
  const { LEVELS } = require('../middlewares/permissions');
  const commandText = item => `*${prefix()}${[item.command, ...item.args].join(' ')}*`;

  // Chamado pelo Lobo Vivo (e pelo !conversar) antes da conversa normal. Devolve o texto da
  // resposta quando a frase é um pedido de ação, ou null para seguir a conversa normal.
  async function propose(sock, { jid, sender, msg, text }) {
    if (!String(jid || '').endsWith('@g.us') || !sender) return null;
    const parsed = parseAction(text);
    if (!parsed) return null;
    if (parsed.ambiguous) return `🛡️ _Entendi mais de um pedido (${parsed.ambiguous.join('; ')}). Peça uma ação por vez, que eu confirmo com você._`;
    if (parsed.schedule) return `⏰ _Eu só executo na hora, depois de confirmar. Para deixar marcado, um admin usa ${exists('agendargrupo') ? '*' + prefix() + 'agendargrupo*' : 'o agendamento do grupo'}._`;
    const { action } = parsed;
    if (!exists(action.command)) return null;
    let level = LEVELS.USER;
    try { level = await levelOf(sock, sender, jid, msg); } catch { level = LEVELS.USER; }
    if (level < LEVELS.GROUP_ADMIN) return `🛡️ Entendi o pedido (*${action.label}*), mas só administradores podem pedir ações ao Lobo.\n_Nada foi feito._`;
    const item = pending.propose(jid, sender, action);
    return [
      `🛡️ *Confirma?* Vou *${item.label}* com ${commandText(item)}.`,
      `▸ *${prefix()}confirmar* — executa (só você, em até ${Math.round(CONFIRM_MS / 1000)} s)`,
      `▸ *${prefix()}cancelar* — desiste`,
      '_As permissões do próprio comando continuam valendo._',
    ].join('\n');
  }

  async function confirmar(sock, ctx) {
    const item = pending.take(ctx.jid, ctx.sender);
    if (!item) return sock.sendMessage(ctx.jid, { text: `🛡️ _Nada para confirmar. Os pedidos ao Lobo valem ${Math.round(CONFIRM_MS / 1000)} segundos e só quem pediu confirma._` }, { quoted: ctx.msg });
    await sock.sendMessage(ctx.jid, { text: `✅ _Confirmado: executando ${commandText(item)}._` }, { quoted: ctx.msg });
    const body = prefix() + [item.command, ...item.args].join(' ');
    return execute(item.command, sock, { ...ctx, command: item.command, args: [...item.args], argText: item.args.join(' '), body }, { chained: true });
  }

  async function cancelar(sock, ctx) {
    const had = pending.cancel(ctx.jid, ctx.sender);
    return sock.sendMessage(ctx.jid, { text: had ? '🛡️ _Pedido cancelado. Nada foi feito._' : '🛡️ _Você não tinha nenhum pedido aguardando confirmação._' }, { quoted: ctx.msg });
  }

  return { propose, confirmar, cancelar, pending };
}

let shared = null;
const concierge = () => (shared ||= createConcierge());

function register(r) {
  const c = { confirmar: (sock, ctx) => concierge().confirmar(sock, ctx), cancelar: (sock, ctx) => concierge().cancelar(sock, ctx) };
  r({ name: 'confirmar', aliases: ['confirmaracao'], category: 'grupo', groupOnly: true, description: 'Confirmar a ação que você pediu ao Lobo (vale 60 s)', usage: '!confirmar', example: '!confirmar', handler: c.confirmar });
  r({ name: 'cancelar', aliases: ['cancelaracao'], category: 'grupo', groupOnly: true, description: 'Cancelar a ação que você pediu ao Lobo', usage: '!cancelar', example: '!cancelar', handler: c.cancelar });
}

module.exports = { ACTIONS, CONFIRM_MS, parseAction, createPending, createConcierge, concierge, register };
