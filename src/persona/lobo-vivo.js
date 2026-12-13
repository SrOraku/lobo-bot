'use strict';
// 🐺 Lobo Vivo — a personalidade do bot em cada grupo.
//
// O que faz (tudo com falas próprias, sem API paga e sem custo de WoK coin):
//  • responde quando é marcado, quando respondem uma mensagem dele ou quando alguém começa com "lobo, ...";
//  • conversa (!conversar), conta piadas, histórias e curiosidades, consola, comemora e dá bom dia/boa tarde/boa noite;
//  • guia de comandos: "lobo, como faço uma figurinha?" mostra os comandos certos do próprio bot (nunca executa nada);
//  • ações (Fase H): "lobo, fecha o grupo" vira proposta; só roda com !confirmar de quem pediu (concierge-acoes.js);
//  • de vez em quando fala sozinho (curiosidade, pergunta pro grupo, sugestão de brincadeira) e reage a figurinhas.
//
// Limites (pedidos na especificação): desligado por padrão, liga pela central de ativações (!lobovivo on); frequência
// limitada por grupo e por pessoa; silêncio temporário; zoeira só com quem não pediu para ficar de fora (!zoeira off) e
// nunca espontânea sobre quem não entrou nas brincadeiras; nenhum texto de mensagem é salvo (a memória é só contagem,
// e a de conversa fica na RAM por 30 minutos).
const { SHARED, CONTEXT, SUGGESTIONS, REACTIONS, MODES, MODE_ALIASES } = require('./falas');
const { cleanJid, contextOf, mentionsOf, botJids } = require('../fun/core/identity');
const { canonicalPlayer } = require('../services/player-identity');

const FEATURE = 'lobovivo';
const MINUTE = 60_000;
const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Limites por intensidade (1 = discreto … 5 = muito falante).
const LIMITS = {
  addressedPer10Min: [4, 6, 8, 10, 12],   // respostas a quem chama, por grupo
  spontaneousPerHour: [1, 2, 3, 4, 6],    // falas sozinho (tiradas, curiosidades, perguntas)
  greetingsPerHour: [3, 5, 8, 10, 12],
  chatterEveryMin: [90, 60, 40, 25, 15],  // intervalo mínimo entre falas espontâneas longas
  chatterAfterMessages: [40, 30, 20, 15, 10],
  quipChance: [0.02, 0.04, 0.06, 0.08, 0.1],
  reactChance: [0.03, 0.06, 0.09, 0.12, 0.15],
};
const USER_COOLDOWN_MS = 8_000;
const USER_PER_5MIN = 5;
const MEMORY_TTL_MS = 30 * MINUTE;
const QUIET_MAX_MIN = 24 * 60;

// ── banco (uma linha por grupo) ──
function createStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const DEFAULTS = { mode: 'equilibrado', intensity: 3, respond: 1, react: 1, spontaneous: 1, zoeira: 1, quiet_until: 0, talks: 0, greetings: 0, spontaneous_count: 0 };
  function get(chat) {
    const row = sql('SELECT * FROM lobo_vivo_settings WHERE chat_jid=?').get(chat);
    const merged = { ...DEFAULTS, ...(row || {}) };
    return { mode: MODES[merged.mode] ? merged.mode : 'equilibrado', intensity: Math.min(5, Math.max(1, merged.intensity | 0)), respond: !!merged.respond, react: !!merged.react,
      spontaneous: !!merged.spontaneous, zoeira: !!merged.zoeira, quietUntil: merged.quiet_until || 0,
      talks: merged.talks || 0, greetings: merged.greetings || 0, spontaneousCount: merged.spontaneous_count || 0 };
  }
  const COLUMNS = new Set(['mode', 'intensity', 'respond', 'react', 'spontaneous', 'zoeira', 'quiet_until']);
  function set(chat, changes, by) {
    const entries = Object.entries(changes).filter(([key]) => COLUMNS.has(key));
    if (!entries.length) return get(chat);
    sql('INSERT OR IGNORE INTO lobo_vivo_settings(chat_jid) VALUES(?)').run(chat);
    const values = entries.map(([, value]) => (typeof value === 'boolean' ? (value ? 1 : 0) : value));
    sql(`UPDATE lobo_vivo_settings SET ${entries.map(([key]) => key + '=?').join(',')},updated_by=?,updated_at=? WHERE chat_jid=?`).run(...values, by || null, now(), chat);
    return get(chat);
  }
  const COUNTERS = new Set(['talks', 'greetings', 'spontaneous_count']);
  function count(chat, counter) {
    if (!COUNTERS.has(counter)) return;
    sql('INSERT OR IGNORE INTO lobo_vivo_settings(chat_jid) VALUES(?)').run(chat);
    sql(`UPDATE lobo_vivo_settings SET ${counter}=${counter}+1 WHERE chat_jid=?`).run(chat);
  }
  const resetCounters = chat => sql('UPDATE lobo_vivo_settings SET talks=0,greetings=0,spontaneous_count=0 WHERE chat_jid=?').run(chat);
  const optedOut = (chat, key) => !!sql('SELECT 1 FROM lobo_vivo_optout WHERE chat_jid=? AND member_key=?').get(chat, key);
  function setOptOut(chat, key, out) {
    if (out) sql('INSERT OR IGNORE INTO lobo_vivo_optout(chat_jid,member_key,at) VALUES(?,?,?)').run(chat, key, now());
    else sql('DELETE FROM lobo_vivo_optout WHERE chat_jid=? AND member_key=?').run(chat, key);
  }
  // Participa das brincadeiras (!permitirinteracoes): única forma de o Lobo zoar alguém sem ser chamado.
  const playing = (chat, key) => { try { return sql("SELECT 1 FROM fun_members WHERE chat_jid=? AND member_key=? AND status='participa' AND admin_blocked=0").get(chat, key) != null; } catch { return false; } };
  const keyOf = (chat, jid) => { try { return canonicalPlayer(raw, chat, jid) || jid; } catch { return jid; } };
  return { get, set, count, resetCounters, optedOut, setOptOut, playing, keyOf };
}

// ── motor ──
function createLoboVivo({ store, enabled, nickname = () => null, commandExists = () => true, commands = () => [], now = Date.now, random = Math.random,
  prefix = () => '!', timeZone = 'America/Sao_Paulo', resting = () => false, actions = null } = {}) {
  const chats = new Map();      // estado em RAM por grupo: janelas de frequência e memória de conversa
  const pick = list => list[Math.floor(random() * list.length) % list.length];
  const state = chat => {
    if (!chats.has(chat)) {
      if (chats.size >= 5000) chats.delete(chats.keys().next().value);
      chats.set(chat, { addressed: [], spontaneous: [], greetings: [], lastChatter: now(), sinceChatter: 0, lastReact: 0, lastQuip: 0, users: new Map(), greeted: new Set(), birthdays: new Set() });
    }
    return chats.get(chat);
  };
  const within = (list, ms) => { const limit = now() - ms; while (list.length && list[0] <= limit) list.shift(); return list.length; };
  const hour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now()));
  const day = () => new Intl.DateTimeFormat('en-CA', { timeZone }).format(now());
  const period = () => { const h = hour(); return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : 'night'; };
  const displayName = (chat, key, pushName) => { try { return nickname(chat, key) || nameOf(pushName); } catch { return nameOf(pushName); } };
  const nameOf = pushName => String(pushName || '').replace(/[@\n\r*_~`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'lobo(a)';

  function line(settings, category, vars = {}) {
    const mode = MODES[settings.mode] || MODES.equilibrado;
    const own = mode.lines?.[category];
    let text = pick(own?.length ? own : SHARED[category] || SHARED.unknown);
    const open = mode.voice?.open ? pick(mode.voice.open) : '', close = mode.voice?.close ? pick(mode.voice.close) : '';
    if (!['crisis', 'story', 'curiosity', 'whoAmI'].includes(category)) text = open + text + close;
    return text.replace(/\{(\w+)\}/g, (all, key) => (vars[key] ?? all));
  }
  const suggestion = () => {
    const available = SUGGESTIONS.filter(name => commandExists(name));
    return available.length ? '*' + prefix() + pick(available) + '*' : '*' + prefix() + 'menu*';
  };

  // Guia de comandos: pontua os comandos reais pelo nome e pela descrição. Nunca executa nada.
  const STOP = new Set('como faco faz fazer eu um uma uns umas o a os as de do da dos das pra para por quero queria qual quais e eh comando comandos onde posso pode tem que meu minha meus minhas ver lobo usar uso consigo consegue preciso me no na nos nas em com sem isso esse essa jeito'.split(' '));
  const SYNONYMS = { figurinha: ['figurinha', 'figurinhas', 'sticker'], figurinhas: ['figurinha', 'sticker'], sticker: ['figurinha'], jogos: ['jogo', 'jogos', 'minijogo', 'jogar'],
    jogo: ['jogo', 'jogos', 'jogar', 'minijogo'], jogar: ['jogo', 'jogar', 'minijogo'], dinheiro: ['wok', 'coin', 'economia', 'banco'], moedas: ['wok', 'coin'], musica: ['musica', 'audio', 'youtube', 'play'],
    baixar: ['baixar', 'download', 'downloads'], video: ['video', 'youtube', 'baixar'], recuperar: ['recuperar', 'reviver', 'curar', 'regenerar'], lobos: ['lobos', 'matilha', 'lobo'],
    aniversario: ['aniversario', 'aniversariantes', 'cartaoaniversario'], niver: ['aniversario', 'aniversariantes'], parabens: ['aniversario', 'parabenizar'],
    zoeira: ['zoar', 'zoeira'], zoar: ['zoar'], apelido: ['apelido', 'apelidofun'], meme: ['meme', 'memecontexto'], datas: ['datas', 'comemorativas'],
    brincadeira: ['brincadeira', 'brincadeiras', 'jogo', 'coletiva'], admin: ['administrador', 'admin', 'moderacao'], regras: ['regras', 'regra'], fundo: ['fundo', 'recorte'],
    // Mais jeitos de pedir a mesma coisa (seção 15 do roteiro).
    pegadinha: ['trollagem', 'zoar'], narrar: ['narrar', 'narracao'], piada: ['piada', 'piadas'], link: ['antilink', 'linkpermitido', 'link'], links: ['antilink', 'linkpermitido'],
    palavrao: ['antipalavrao', 'palavrao', 'palavra'], advertencia: ['advertir', 'advertencia', 'advertencias', 'desadvertir'], advertir: ['advertir', 'advertencia'],
    lembrete: ['lembrete', 'agendar', 'lembrar'], lembrar: ['lembrete', 'lembrar'], agendar: ['agendar', 'agendamentos', 'lembrete'], cartas: ['carta', 'cartas', 'colecao', 'album'],
    carta: ['carta', 'cartas', 'album'], loja: ['loja', 'comprar', 'mercado'], comprar: ['comprar', 'loja', 'mercado'], perfil: ['perfil', 'nivel', 'level'], nivel: ['level', 'nivel', 'perfil', 'xp'],
    cla: ['clan', 'cla', 'alianca'], clan: ['clan', 'cla'], boasvindas: ['bemvindo', 'boasvindas', 'welcome'], bemvindo: ['bemvindo', 'boasvindas'], enquete: ['enquete', 'voto', 'votacao'],
    votacao: ['voto', 'votacao', 'enquete'], sorteio: ['sorteio', 'sortear', 'sortearmembro'], beijo: ['beijo', 'beijar'], abraco: ['abraco', 'abracar'] };
  // Setores do menu: "lobo, o que tem de jogos?" também aponta o !menu certo. O setor do dono nunca aparece.
  const SECTOR_WORDS = { figurinha: 'figurinhas', figurinhas: 'figurinhas', sticker: 'figurinhas', stickers: 'figurinhas', download: 'midia', downloads: 'midia', baixar: 'midia', musica: 'midia',
    video: 'midia', dinheiro: 'economia', moedas: 'economia', banco: 'economia', emprego: 'trabalho', profissao: 'trabalho', jogo: 'jogos', minijogos: 'jogos', administracao: 'adm', admin: 'adm',
    protecao: 'seguranca', lobisomem: 'alcateia', lobisomens: 'alcateia', utilidades: 'util', pesquisar: 'pesquisa', inteligencia: 'ia', eventos: 'liga', roleplay: 'rp', informacoes: 'info',
    interacao: 'social', sorte: 'fortuna', medidor: 'medidor', aniversario: 'lazer', aniversarios: 'lazer', aniversariantes: 'lazer', niver: 'lazer', datas: 'lazer', comemorativas: 'lazer',
    zoar: 'diversao', zoeira: 'diversao', pegadinha: 'diversao', trollagem: 'diversao', apelido: 'diversao' };
  // Palavras comuns demais para apontar um setor ("lobo" é o nome do bot; "grupo" aparece em quase toda pergunta).
  const SECTOR_SKIP = new Set(['lobo', 'grupo', 'geral', 'media', 'fun', 'stats']);
  function sectorOf(text) {
    let menus;
    try { menus = require('../menus/catalog'); } catch { return null; }
    for (const word of fold(text).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)) {
      if (SECTOR_SKIP.has(word)) continue;
      const id = SECTOR_WORDS[word] || menus.CATEGORY_ALIASES[word] || (Object.hasOwn(menus.CATEGORIES, word) ? word : null);
      if (id && id !== 'dono' && menus.CATEGORIES[id]) return { id, title: menus.CATEGORIES[id] };
    }
    return null;
  }
  // Comandos de moderação: alguns checam o admin dentro do próprio comando (ex.: !antilink on), não pelo nível.
  const ADMIN_CATEGORIES = new Set(['adm', 'mod', 'seguranca']);
  function concierge(text) {
    const tokens = [...new Set(fold(text).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(word => word.length >= 3 && !STOP.has(word)))];
    if (!tokens.length) return [];
    const terms = [...new Set(tokens.flatMap(word => [word, ...(SYNONYMS[word] || [])]))];
    const scored = [];
    for (const cmd of commands()) {
      if (cmd.hidden || cmd.ownerOnly || (cmd.minLevel || 0) >= 2 || cmd.category === 'dono') continue;
      const names = [cmd.name, ...(cmd.aliases || [])].map(fold), description = ' ' + fold(cmd.description).replace(/[^a-z0-9 ]/g, ' ') + ' ';
      let score = 0;
      for (const term of terms) {
        if (names.includes(term)) score += 4;
        else if (term.length >= 4 && names.some(name => name.startsWith(term))) score += 2;
        if (description.includes(' ' + term)) score += term.length >= 5 ? 2 : 1;
      }
      if (score >= 2) scored.push({ cmd, score });
    }
    return scored.sort((a, b) => b.score - a.score || a.cmd.name.length - b.cmd.name.length).slice(0, 3).map(item => item.cmd);
  }

  // Intenção de quem fala com o lobo. A ordem importa: segurança primeiro, depois ajuda.
  const INTENTS = [
    ['crisis', /\b(me matar|suicid|quero morrer|nao quero mais viver|tirar minha vida|me machucar)/],
    ['quiet', /\b(cala a boca|fica quieto|para de falar|silencio lobo)/],
    ['help', /\b(como (eu )?(faco|faz|crio|cria|uso|usa|jogo|joga|vejo|ve|recupero|ganho|ativo|baixo|mudo|coloco|tiro|cadastro|libero|bloqueio|desativo|desligo|ligo|removo|apago|mando|envio|zoo)|qual (e o )?comando|quais (jogos|comandos|brincadeiras)|onde (vejo|fica|acho)|quero (fazer|criar|jogar|recuperar|ver|baixar|cadastrar)|tem como|me ajuda a|o que (tem|existe|da pra fazer|voce tem)|(menu|comandos|setor) d[aeo]s?)\b/],
    ['birthday', /\b(meu aniversario|meu niver|faco anos|fazendo anos|sou aniversariante)/],
    ['greet', /^(bom dia|boa tarde|boa noite|oi+|ola|eai|e ai|salve|opa)\b/],
    ['thanks', /\b(obrigad|valeu|vlw|brigad|tmj|agradeco)/],
    ['insult', /\b(burro|idiota|lixo|inutil|chato|imbecil|otario|bot ruim|bot lixo)\b/],
    ['praise', /\b(lindo|fofo|incrivel|top demais|melhor bot|te amo|amo voce|amo vc|brabo|gente boa)\b/],
    ['sad', /\b(triste|chatead|deprimid|chorando|sozinh|ansios|desanimad|tô mal|to mal|estou mal|pessimo dia)\b/],
    ['story', /\b(historia|conto|lenda|me conta algo)\b/],
    ['joke', /\b(piada|me faz rir|conta uma|algo engracado|trocadilho)\b/],
    ['curiosity', /\b(curiosidade|fato|voce sabia|sabia que)\b/],
    ['bored', /\b(tedio|entediad|sem nada pra fazer|o que fazer|bora jogar|alguma brincadeira|sugere)\b/],
    ['tease', /\b(me zoa|zoa eu|me zoe|faz uma zoeira)\b/],
    ['whoAmI', /\b(quem (e|eh) (voce|vc|tu)|o que (voce|vc) faz|quem te criou)\b/],
    ['howAreYou', /\b(tudo bem|tudo bom|como vai|como (voce|vc) (esta|ta)|blz|beleza\?)/],
  ];
  const intentOf = text => { const folded = fold(text); for (const [intent, rule] of INTENTS) if (rule.test(folded)) return intent; return /\?\s*$/.test(folded) ? 'question' : null; };
  const contextQuip = text => { const folded = fold(text); for (const [rule, lines] of CONTEXT) if (rule.test(folded)) return pick(lines); return null; };

  function memory(chat, key) {
    const users = state(chat).users;
    for (const [id, item] of users) if (item.lastAt <= now() - MEMORY_TTL_MS) users.delete(id);
    if (!users.has(key)) { if (users.size >= 500) users.delete(users.keys().next().value); users.set(key, { count: 0, lastAt: now(), topics: [] }); }
    return users.get(key);
  }

  // Resposta de conversa (quando chamam o lobo ou usam !conversar).
  function converse({ chat, key, pushName, text, settings, groupName, canTease }) {
    const vars = { nome: displayName(chat, key, pushName), grupo: groupName || 'alcateia', menu: '*' + prefix() + 'menu*' };
    const mem = memory(chat, key), returning = mem.count >= 2 && now() - mem.lastAt < 10 * MINUTE;
    const intent = intentOf(text) || 'chat';
    mem.count++; mem.lastAt = now(); mem.topics = [...mem.topics.slice(-4), intent];
    let reply;
    switch (intent) {
      case 'crisis': return { text: line(settings, 'crisis', vars), intent };
      case 'help': {
        const found = concierge(text), sector = sectorOf(text);
        const sectorLine = sector ? `📂 *Setor ${sector.title}:* *${prefix()}menu ${sector.id}*` : null;
        if (!found.length && !sectorLine) { reply = line(settings, 'conciergeNone', vars); break; }
        // Comando de moderação vem com o aviso; quem decide se a pessoa pode é a checagem de permissão do próprio comando.
        reply = [line(settings, 'conciergeIntro', vars), ...found.map(cmd => `▸ *${prefix()}${cmd.name}* — _${cmd.description}_${(cmd.minLevel || 0) >= 1 || ADMIN_CATEGORIES.has(cmd.category) ? ' 🛡️ _(ação de admin)_' : ''}${cmd.usage && cmd.usage !== '!' + cmd.name ? `\n   uso: ${cmd.usage.replace(/^!/, prefix())}` : ''}`),
          ...(sectorLine ? [sectorLine] : []), `_Eu só mostro o caminho: quem executa é você._ 🐾`].join('\n');
        break;
      }
      case 'greet': reply = line(settings, period(), vars); break;
      case 'birthday': reply = line(settings, 'birthday', vars) + (commandExists('aniversario') ? `\n_Quer que a alcateia lembre todo ano? *${prefix()}aniversario dd/mm* (só dia e mês)._` : ''); break;
      case 'question': reply = line(settings, pick(['yes', 'no', 'maybe']), vars); break;
      case 'bored': reply = line(settings, 'suggestion', { ...vars, cmd: suggestion() }); break;
      case 'tease': reply = canTease ? line(settings, 'tease', vars) : '🐾 Zoeira desligada pra você (ou no grupo). Use *' + prefix() + 'zoeira on* se quiser liberar.'; break;
      case 'quiet': reply = line(settings, 'quiet', vars) + `\n_Admins podem pausar com *${prefix()}lobosilencio 60*._`; break;
      case 'chat': reply = contextQuip(text) || line(settings, 'mention', vars); break;
      default: reply = line(settings, intent, vars);
    }
    if (returning && !['help', 'crisis'].includes(intent) && random() < 0.3) reply = line(settings, 'again', vars) + '\n' + reply;
    return { text: reply, intent };
  }

  function addressedToBot(sock, msg, body) {
    const bots = botJids(sock).map(jid => jid.split('@')[0]);
    const info = contextOf(msg);
    if (mentionsOf(msg).some(jid => bots.includes(jid.split('@')[0]))) return true;
    if (info.quotedMessage && bots.includes(String(cleanJid(info.participant) || '').split('@')[0])) return true;
    return /^\s*(ei|oi|ola|ô|o|ow|eai|e ai|fala|salve)?\s*,?\s*lobo(zinho|bot)?\b[\s,!?:.]/i.test(fold(body) + ' ');
  }
  const stripCall = body => String(body || '').replace(/@\d{5,20}/g, '').replace(/^\s*(ei|oi|olá|ola|ô|ow|eai|e ai|fala|salve)?\s*,?\s*lobo(zinho|bot)?\b[\s,!?:.]*/i, '').trim();

  // Mensagem comum do grupo. Devolve true quando o Lobo respondeu.
  async function handle(sock, msg, { jid, sender, pushName, body = '', msgType, groupName } = {}) {
    try {
      if (!jid?.endsWith('@g.us') || msg?.key?.fromMe || !enabled(jid)) return false;
      const settings = store.get(jid);
      if (settings.quietUntil > now()) return false;
      const me = cleanJid(sender);
      if (!me) return false;
      const key = store.keyOf(jid, me), chat = state(jid), i = settings.intensity - 1, mode = MODES[settings.mode] || MODES.equilibrado;
      const send = (text, quoted = true) => sock.sendMessage(jid, { text }, quoted ? { quoted: msg } : undefined);
      chat.sinceChatter++;

      if (body && addressedToBot(sock, msg, body)) {
        if (!settings.respond) return false;
        const mem = memory(jid, key);
        mem.recent = (mem.recent || []).filter(at => at > now() - 5 * MINUTE);
        if (mem.recent.length && now() - mem.recent[mem.recent.length - 1] < USER_COOLDOWN_MS) return false;
        if (mem.recent.length >= USER_PER_5MIN || within(chat.addressed, 10 * MINUTE) >= LIMITS.addressedPer10Min[i]) return false;
        mem.recent.push(now()); chat.addressed.push(now());
        // Fase H: "lobo, fecha o grupo" vira proposta com confirmação (só admins; ver concierge-acoes.js).
        const proposal = actions ? await actions().propose(sock, { jid, sender: me, msg, text: stripCall(body) }) : null;
        if (proposal) { store.count(jid, 'talks'); await send(proposal); return true; }
        const canTease = settings.zoeira && mode.tease && !store.optedOut(jid, key);
        const { text } = converse({ chat: jid, key, pushName, text: stripCall(body), settings, groupName, canTease });
        store.count(jid, 'talks');
        await send(text);
        return true;
      }

      if (mode.spontaneity <= 0) return false; // Lobo Silencioso: só fala quando chamado.
      if (resting(jid)) return false; // automações pausadas ou horário de silêncio (!automacoes)

      if (!body && /sticker/i.test(msgType || '') && settings.react) {
        if (now() - chat.lastReact >= 3 * MINUTE && random() < LIMITS.reactChance[i] * mode.spontaneity) {
          chat.lastReact = now();
          await sock.sendMessage(jid, { react: { text: pick(REACTIONS), key: msg.key } });
        }
        return false;
      }
      if (!body || !settings.spontaneous) return false;

      const folded = fold(body);
      // Bom dia / boa tarde / boa noite: uma vez por pessoa por período do dia, com teto por hora no grupo.
      const greeting = /^(bom dia+|boa tarde|boa noite|bdia|bomdia)\b/.exec(folded);
      if (greeting) {
        const slot = `${key}|${day()}|${period()}`;
        if (chat.greeted.has(slot) || within(chat.greetings, 60 * MINUTE) >= LIMITS.greetingsPerHour[i]) return false;
        if (chat.greeted.size >= 2000) chat.greeted.clear();
        chat.greeted.add(slot); chat.greetings.push(now()); store.count(jid, 'greetings');
        const which = /bom dia|bdia|bomdia/.test(greeting[1]) ? 'morning' : greeting[1].startsWith('boa tarde') ? 'afternoon' : 'night';
        await send(line(settings, which, { nome: displayName(jid, key, pushName) }));
        return true;
      }
      // Aniversário dito no grupo: parabéns uma vez por pessoa por dia.
      if (/\b(hoje e meu aniversario|hoje e meu niver|hoje faco anos|e meu aniversario hoje)\b/.test(folded)) {
        const slot = `${key}|${day()}`;
        if (chat.birthdays.has(slot)) return false;
        chat.birthdays.add(slot);
        await send(line(settings, 'birthday', { nome: displayName(jid, key, pushName) }));
        return true;
      }

      if (within(chat.spontaneous, 60 * MINUTE) >= LIMITS.spontaneousPerHour[i]) return false;
      // Tirada sobre o assunto da conversa, sem citar ninguém.
      const quip = contextQuip(body);
      if (quip && now() - chat.lastQuip >= LIMITS.chatterEveryMin[i] * MINUTE / 2 && random() < LIMITS.quipChance[i] * mode.spontaneity) {
        chat.lastQuip = now(); chat.spontaneous.push(now()); store.count(jid, 'spontaneous_count');
        await send(quip, false);
        return true;
      }
      // Fala espontânea depois de um bom tempo de conversa: curiosidade, pergunta pro grupo, sugestão ou zoeira consentida.
      const every = LIMITS.chatterEveryMin[i] * MINUTE / Math.max(mode.spontaneity, 0.1);
      if (chat.sinceChatter >= LIMITS.chatterAfterMessages[i] && now() - chat.lastChatter >= every && random() < 0.35) {
        chat.lastChatter = now(); chat.sinceChatter = 0; chat.spontaneous.push(now()); store.count(jid, 'spontaneous_count');
        const canTease = settings.zoeira && mode.tease && store.playing(jid, key) && !store.optedOut(jid, key);
        const kinds = ['curiosity', 'collective', 'suggestion', 'story', 'joke', ...(canTease ? ['tease'] : [])];
        const kind = pick(kinds);
        await send(line(settings, kind, { nome: displayName(jid, key, pushName), cmd: suggestion() }), kind === 'tease');
        return true;
      }
      return false;
    } catch (error) {
      try { require('../config/logger').logger.warn({ component: 'lobo-vivo', code: error.code || error.name }, 'Lobo Vivo ignorou uma mensagem.'); } catch { /* sem logger */ }
      return false;
    }
  }

  // Linha de comemoração para avisos que o bot já manda (level up, conquista). Não cria mensagem nova.
  function celebration(jid, pushName) {
    try {
      if (!enabled(jid)) return null;
      const settings = store.get(jid);
      if (settings.quietUntil > now() || MODES[settings.mode]?.spontaneity <= 0) return null;
      return '_' + line(settings, 'celebrate', { nome: nameOf(pushName) }).replace(/_/g, '') + '_';
    } catch { return null; }
  }

  function mood(jid) {
    const chat = state(jid), h = hour(), recent = within(chat.addressed, 10 * MINUTE) + within(chat.spontaneous, 60 * MINUTE);
    if (h < 5) return '🌙 Sonolento — é madrugada e a lua tá de plantão.';
    if (recent >= 6) return '🎉 Empolgado — a alcateia tá falando muito comigo!';
    if (chat.sinceChatter >= 30) return '👀 Curioso — o grupo tá agitado e eu tô de orelha em pé.';
    if (h < 12) return '☀️ Animado — manhã de caça boa.';
    if (h < 18) return '😌 Tranquilo — tarde preguiçosa na floresta.';
    return '🌌 Contemplativo — noite de lua e conversa boa.';
  }
  const remembered = (jid, key) => { const item = state(jid).users.get(key); return item && item.count > 0 && item.lastAt > now() - MEMORY_TTL_MS ? { count: item.count, topics: [...item.topics] } : null; };
  const forget = (jid, key) => { const chat = state(jid); if (key) chat.users.delete(key); else chat.users.clear(); };

  return { handle, converse, concierge, celebration, mood, remembered, forget, intentOf, line, addressedToBot, LIMITS };
}

// ── instância do bot ──
let shared = null;
function loboVivo() {
  if (shared) return shared;
  const db = require('../utils/database');
  const store = createStore(db.db);
  const registry = () => require('../core/commandRegistry').registry;
  shared = createLoboVivo({
    store,
    enabled: jid => { try { return require('../activations/manager').manager.isEnabled(jid, FEATURE); } catch { return false; } },
    resting: jid => { try { return require('../automation/rotinas').resting(jid); } catch { return false; } },
    commandExists: name => registry().has(name),
    commands: () => [...new Set(registry().values())],
    nickname: (chat, key) => require('./comunidade').celebrationStore().nickname(chat, key),
    prefix: () => require('../config').get('PREFIX') || '!',
    actions: () => require('./concierge-acoes').concierge(),
  });
  shared.store = store;
  return shared;
}

// ── comandos ──
const ON = new Set(['on', 'ligar', 'ativar', 'liga', 'sim', '1']);
const OFF = new Set(['off', 'desligar', 'desativar', 'desliga', 'nao', '0']);
function createCommands({ lobo = loboVivo, resolveActor = (...a) => require('../activations/access').resolveActor(...a),
  manager = () => require('../activations/manager').manager, now = Date.now, actions = () => require('./concierge-acoes').concierge() } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const reply = (sock, ctx, text) => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  const denied = (sock, ctx) => reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo podem mudar o Lobo Vivo._');
  const pre = ctx => ctx.PREFIX || '!';
  const word = ctx => fold((ctx.args || [])[0]);
  const memberKey = (ctx, engine) => engine.store.keyOf(ctx.jid, cleanJid(ctx.sender) || ctx.sender);
  const yes = value => (value ? '🟢 ligado' : '🔴 desligado');

  function statusCard(ctx, engine) {
    const s = engine.store.get(ctx.jid), mode = MODES[s.mode], on = manager().isEnabled(ctx.jid, FEATURE), p = pre(ctx);
    const quiet = s.quietUntil > now() ? `🤫 *Silêncio até:* ${new Date(s.quietUntil).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' })}` : null;
    return card('🐺 LOBO VIVO', [
      `*Estado:* ${yes(on)}${on ? '' : ` — _admins ligam com ${command(p + 'lobovivo on')}_`}`,
      `${mode.emoji} *Personalidade:* ${mode.name} — _${mode.about}_`,
      `🎚️ *Intensidade:* ${'●'.repeat(s.intensity)}${'○'.repeat(5 - s.intensity)} (${s.intensity}/5)`,
      `💬 *Responder quando chamado:* ${yes(s.respond)}`, `😂 *Reagir a figurinhas:* ${yes(s.react)}`,
      `🗣️ *Falar sozinho:* ${yes(s.spontaneous)}`, `🤪 *Zoeira no grupo:* ${yes(s.zoeira)}`, ...(quiet ? [quiet] : []),
      '├─ ✦ *COMANDOS*',
      `▸ ${command(p + 'personalidade')} • ${command(p + 'intensidade 1-5')} • ${command(p + 'humordolobo')}`,
      `▸ ${command(p + 'conversar oi')} • ${command(p + 'lobofalar')} • ${command(p + 'lobomemoria')}`,
      `▸ ${command(p + 'zoeira off')} _(só pra você)_ • ${command(p + 'lobosilencio 60')}`,
      `▸ ${command(p + 'loboresponder on/off')} • ${command(p + 'loboreagir on/off')}`,
    ], { tip: '_Marque o bot ou comece com "lobo," para conversar. Ele nunca guarda o texto das mensagens._' });
  }

  async function lobovivo(sock, ctx) {
    const engine = lobo(), w = word(ctx);
    if (!ON.has(w) && !OFF.has(w)) return reply(sock, ctx, statusCard(ctx, engine));
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const actor = await resolveActor(sock, ctx);
    try { await manager().set(ctx.jid, [FEATURE], ON.has(w), { actor }); }
    catch (error) { return reply(sock, ctx, `❌ ${error.message}`); }
    return reply(sock, ctx, ON.has(w)
      ? `🐺🌹 *Lobo Vivo acordou!* _Agora eu converso, comemoro e dou bom dia por aqui — sem exagero. Veja tudo em ${command(pre(ctx) + 'lobovivo')}._`
      : '😴 *Lobo Vivo foi dormir.* _Os comandos continuam funcionando; eu só paro de falar sozinho e de responder chamados._');
  }

  async function personalidade(sock, ctx) {
    const engine = lobo(), w = word(ctx), p = pre(ctx);
    const target = MODES[w] ? w : MODE_ALIASES[w] || (/^\d{1,2}$/.test(w) ? Object.keys(MODES)[Number(w) - 1] : null);
    if (!w) {
      const current = engine.store.get(ctx.jid).mode;
      return reply(sock, ctx, card('🎭 PERSONALIDADES DO LOBO', Object.entries(MODES).map(([id, m], index) =>
        `${String(index + 1).padStart(2, '0')} ${m.emoji} *${m.name}*${id === current ? ' ✅' : ''}\n   _${m.about}_ → ${command(p + 'personalidade ' + id)}`), { tip: '_Só administradores trocam a personalidade._' }));
    }
    if (!target) return reply(sock, ctx, `❓ Não conheço essa personalidade. Veja a lista em ${command(p + 'personalidade')}.`);
    if (!isAdmin(ctx)) return denied(sock, ctx);
    const s = engine.store.set(ctx.jid, { mode: target }, ctx.sender), mode = MODES[s.mode];
    return reply(sock, ctx, `${mode.emoji} *Personalidade:* ${mode.name}\n_${mode.about}_\n\n${engine.line(s, 'mention', { nome: String(ctx.pushName || 'alcateia').slice(0, 24) })}`);
  }

  async function intensidade(sock, ctx) {
    const engine = lobo(), w = word(ctx);
    if (!w) { const s = engine.store.get(ctx.jid); return reply(sock, ctx, `🎚️ *Intensidade do Lobo:* ${s.intensity}/5\n_1 = discreto • 5 = muito falante. Admins mudam com ${command(pre(ctx) + 'intensidade 3')}._`); }
    const value = Number(w);
    if (!Number.isInteger(value) || value < 1 || value > 5) return reply(sock, ctx, '❌ Use um número de *1* a *5*.');
    if (!isAdmin(ctx)) return denied(sock, ctx);
    engine.store.set(ctx.jid, { intensity: value }, ctx.sender);
    const l = engine.LIMITS, i = value - 1;
    return reply(sock, ctx, `🎚️ *Intensidade ${value}/5* salva.\n_Até ${l.addressedPer10Min[i]} respostas a cada 10 min e ${l.spontaneousPerHour[i]} fala(s) espontânea(s) por hora neste grupo._`);
  }

  async function humor(sock, ctx) {
    const engine = lobo(), s = engine.store.get(ctx.jid), mode = MODES[s.mode];
    return reply(sock, ctx, `🐺 *Humor do Lobo agora:* ${engine.mood(ctx.jid)}\n${mode.emoji} _Personalidade ${mode.name}, intensidade ${s.intensity}/5._`);
  }

  async function conversar(sock, ctx) {
    const engine = lobo(), text = (ctx.args || []).join(' ').trim(), s = engine.store.get(ctx.jid);
    if (!text) return reply(sock, ctx, `💬 Fala comigo! Ex.: ${command(pre(ctx) + 'conversar me conta uma piada')} ou ${command(pre(ctx) + 'conversar como faço uma figurinha?')}`);
    const proposal = actions ? await actions().propose(sock, { jid: ctx.jid, sender: ctx.sender, msg: ctx.msg, text }) : null;
    if (proposal) return reply(sock, ctx, proposal);
    const key = memberKey(ctx, engine), mode = MODES[s.mode];
    const canTease = s.zoeira && mode.tease && !engine.store.optedOut(ctx.jid, key);
    const answer = engine.converse({ chat: ctx.jid, key, pushName: ctx.pushName, text, settings: s, groupName: ctx.groupName, canTease });
    engine.store.count(ctx.jid, 'talks');
    return reply(sock, ctx, answer.text);
  }

  async function lobofalar(sock, ctx) {
    if (ON.has(word(ctx)) || OFF.has(word(ctx))) return toggle('spontaneous', '🗣️ *Lobo falando sozinho de vez em quando*')(sock, ctx);
    const engine = lobo(), s = engine.store.get(ctx.jid);
    if (s.quietUntil > now()) return reply(sock, ctx, '🤫 O Lobo está em silêncio neste grupo agora.');
    const kind = ['curiosity', 'collective', 'story', 'joke', 'suggestion'][Math.floor(Math.random() * 5)];
    const cmds = ['forca', 'quiz', 'stop', 'verdade', 'bingo'].filter(name => require('../core/commandRegistry').registry.has(name));
    engine.store.count(ctx.jid, 'spontaneous_count');
    return sock.sendMessage(ctx.jid, { text: engine.line(s, kind, { nome: String(ctx.pushName || 'alcateia').slice(0, 24), cmd: '*' + pre(ctx) + (cmds[0] || 'menu') + '*' }) });
  }

  async function zoeira(sock, ctx) {
    const engine = lobo(), args = (ctx.args || []).map(fold), key = memberKey(ctx, engine);
    if (args[0] === 'grupo') {
      if (!ON.has(args[1]) && !OFF.has(args[1])) return reply(sock, ctx, `🤪 *Zoeira do Lobo no grupo:* ${yes(engine.store.get(ctx.jid).zoeira)}\n_Admins: ${command(pre(ctx) + 'zoeira grupo on/off')}_`);
      if (!isAdmin(ctx)) return denied(sock, ctx);
      engine.store.set(ctx.jid, { zoeira: ON.has(args[1]) }, ctx.sender);
      return reply(sock, ctx, ON.has(args[1]) ? '🤪 *Zoeira do Lobo liberada no grupo* _(sempre leve e só com quem não pediu pra ficar de fora)._' : '🙊 *Zoeira do Lobo desligada no grupo.*');
    }
    if (!ON.has(args[0]) && !OFF.has(args[0])) {
      const out = engine.store.optedOut(ctx.jid, key);
      return reply(sock, ctx, `🤪 *Sua zoeira com o Lobo:* ${out ? '🔴 desligada' : '🟢 liberada'}\n_${command(pre(ctx) + 'zoeira off')} faz o Lobo nunca zoar você neste grupo; ${command(pre(ctx) + 'zoeira on')} libera de novo._`);
    }
    engine.store.setOptOut(ctx.jid, key, OFF.has(args[0]));
    return reply(sock, ctx, OFF.has(args[0]) ? '🙅 *Pronto!* _O Lobo não vai mais zoar você neste grupo. Conversa normal continua._' : '🤪 *Zoeira liberada!* _Sempre leve, prometo._');
  }

  const toggle = (column, label) => async (sock, ctx) => {
    const engine = lobo(), w = word(ctx);
    if (!ON.has(w) && !OFF.has(w)) return reply(sock, ctx, `${label}: ${yes(engine.store.get(ctx.jid)[column])}\n_Admins: ${command(pre(ctx) + ctx.command + ' on/off')}_`);
    if (!isAdmin(ctx)) return denied(sock, ctx);
    engine.store.set(ctx.jid, { [column]: ON.has(w) }, ctx.sender);
    return reply(sock, ctx, `${label}: ${yes(ON.has(w))}`);
  };

  async function lobomemoria(sock, ctx) {
    const engine = lobo(), args = (ctx.args || []).map(fold), key = memberKey(ctx, engine);
    if (['esquecer', 'limpar', 'apagar'].includes(args[0])) {
      if (args[1] === 'tudo') {
        if (!isAdmin(ctx)) return denied(sock, ctx);
        engine.forget(ctx.jid); engine.store.resetCounters(ctx.jid);
        return reply(sock, ctx, '🧽 *Memória do Lobo neste grupo zerada* _(conversas recentes e contadores)._');
      }
      engine.forget(ctx.jid, key);
      return reply(sock, ctx, '🧽 *Esqueci nossa conversa recente.* _Nada sobre você fica guardado._');
    }
    const s = engine.store.get(ctx.jid), mine = engine.remembered(ctx.jid, key);
    return reply(sock, ctx, card('🧠 MEMÓRIA DO LOBO', [
      `💬 *Conversas no grupo:* ${s.talks} • 🌅 *Saudações:* ${s.greetings} • 🗣️ *Falas espontâneas:* ${s.spontaneousCount}`,
      mine ? `🐾 *Com você (últimos 30 min):* ${mine.count} mensagem(ns) — assuntos: ${mine.topics.join(', ')}` : '🐾 _Não lembro de nenhuma conversa recente com você._',
      '🔒 _Guardo só contagens. O texto das mensagens nunca é salvo, e a conversa recente some sozinha em 30 minutos._',
      `▸ ${command(pre(ctx) + 'lobomemoria esquecer')} — _apaga a sua_ • ${command(pre(ctx) + 'lobomemoria esquecer tudo')} — _admins_`,
    ]));
  }

  async function lobosilencio(sock, ctx) {
    const engine = lobo(), w = word(ctx);
    if (!isAdmin(ctx)) return denied(sock, ctx);
    if (OFF.has(w) || ['fim', 'acabou', 'voltar'].includes(w)) { engine.store.set(ctx.jid, { quiet_until: 0 }, ctx.sender); return reply(sock, ctx, '🐺 *Voltei!* _Silêncio encerrado._'); }
    const minutes = w ? Number(w) : 60;
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > QUIET_MAX_MIN) return reply(sock, ctx, `❌ Use de *1* a *${QUIET_MAX_MIN}* minutos, ou ${command(pre(ctx) + 'lobosilencio off')}.`);
    engine.store.set(ctx.jid, { quiet_until: now() + minutes * MINUTE }, ctx.sender);
    return reply(sock, ctx, `🤫 *Lobo em silêncio por ${minutes} min.* _Comandos continuam funcionando; eu só não falo sozinho nem respondo chamados._`);
  }

  return { lobovivo, personalidade, intensidade, humor, conversar, lobofalar, zoeira, lobomemoria, lobosilencio,
    loboresponder: toggle('respond', '💬 *Responder quando chamado*'), loboreagir: toggle('react', '😂 *Reagir a figurinhas*') };
}

function registerCommands(r) {
  const c = createCommands();
  const def = (name, description, usage, handler, extra = {}) => r({ name, description, usage, example: usage, category: 'diversao', groupOnly: true, handler, ...extra });
  def('lobovivo', 'Lobo Vivo: a personalidade do bot no grupo (estado, ligar e desligar)', '!lobovivo [on|off]', c.lobovivo);
  def('personalidade', 'Ver ou trocar a personalidade do Lobo (12 modos)', '!personalidade [modo]', c.personalidade, { aliases: ['personalidades'] });
  def('intensidade', 'Quanto o Lobo fala sozinho: 1 (discreto) a 5', '!intensidade [1-5]', c.intensidade);
  def('humordolobo', 'Como o Lobo está se sentindo agora (o !humor continua sendo o humorômetro)', '!humordolobo', c.humor, { aliases: ['lobohumor'] });
  def('conversar', 'Conversar com o Lobo (piada, história, conselho ou "como faço…")', '!conversar <texto>', c.conversar, { aliases: ['papo', 'falarcomlobo'], cooldown: 3 });
  def('lobofalar', 'O Lobo solta uma curiosidade, história, piada ou pergunta (admins: on/off para falar sozinho)', '!lobofalar [on|off]', c.lobofalar, { cooldown: 20 });
  def('zoeira', 'Liberar ou bloquear a zoeira do Lobo com você (admins: grupo)', '!zoeira [on|off|grupo on|off]', c.zoeira);
  def('loboresponder', 'Lobo responde quando é marcado ou chamado', '!loboresponder [on|off]', c.loboresponder);
  def('loboreagir', 'Lobo reage de vez em quando a figurinhas', '!loboreagir [on|off]', c.loboreagir);
  def('lobomemoria', 'O que o Lobo lembra (só contagens) e como apagar', '!lobomemoria [esquecer]', c.lobomemoria);
  def('lobosilencio', 'Pausar o Lobo Vivo por alguns minutos', '!lobosilencio [minutos|off]', c.lobosilencio);
}

module.exports = { createStore, createLoboVivo, createCommands, registerCommands, loboVivo, FEATURE, LIMITS };
