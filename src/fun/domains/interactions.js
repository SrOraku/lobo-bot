'use strict';

const { INTERACTIONS, SECTIONS } = require('../texts/interactions');
const { fail } = require('../core/errors');
const { handle } = require('../core/identity');
const { choose, fill, bar, tierOf, dayOf, fold, formatDay } = require('../core/text');
const { seeded, pick, between } = require('../core/random');
const { LEVELS } = require('../../middlewares/permissions');
const proposals = require('../core/proposals');

const PROPOSAL_TTL = 5 * 60_000;
const DECLINE_PAUSE = 30 * 60_000;
const HOURLY_PROPOSALS = 6;
const MAX_PENDING_PER_TARGET = 3;
// Cartoon "physical" fun between the same two people: at most PAIR_LIMIT per PAIR_WINDOW (anti-harassment).
const PAIR_LIMIT = 3, PAIR_WINDOW = 10 * 60_000, TABLE_LIMIT = 5000;
// Random fragments a text can use: {gift}, {item}, {place}...
const FIELDS = Object.freeze({ gift: 'gifts', title: 'titles', item: 'items', place: 'places', flavor: 'flavors', drink: 'drinks', surprise: 'surprises', toast: 'toasts', song: 'songs', task: 'tasks' });

const ABOUT = Object.freeze({
  beijo: 'Enviar um beijo virtual (a pessoa precisa aceitar)', abraco: 'Enviar um abraço virtual', casal: 'Compatibilidade fictícia entre vocês',
  casamento: 'Pedido de casamento fictício (a pessoa aceita)', elogio: 'Enviar um elogio aleatório', namorar: 'Pedido de namoro fictício (a pessoa aceita)',
  amizade: 'Pedido de amizade (a pessoa aceita)', presente: 'Dar um presente virtual', carinho: 'Enviar uma mensagem carinhosa',
  dancar: 'Convidar para uma dança', aplaudir: 'Aplaudir um participante', cumprimentar: 'Cumprimentar um participante', cafune: 'Fazer um cafuné virtual',
  comemorar: 'Comemorar com outro participante', cosquinha: 'Fazer cócegas virtuais', cutucar: 'Cutucar um participante', assustar: 'Dar um susto fictício',
  imitar: 'Imitar um participante de forma divertida', proteger: 'Oferecer proteção simbólica', desafiar: 'Enviar um desafio (a pessoa aceita)',
  perdoar: 'Perdoar um participante', desculpas: 'Pedir desculpas', saudade: 'Demonstrar saudade', parabenizar: 'Parabenizar um participante',
  coroar: 'Coroar um participante', reverencia: 'Fazer uma reverência', duelo: 'Duelo fictício de lobos (a pessoa aceita)',
  abracocoletivo: 'Enviar um abraço virtual ao grupo todo', amizadeeterna: 'Certificado fictício de amizade eterna (a pessoa aceita)',
  chute: 'Chute de desenho animado, de pantufa (zoeira consensual)', bater: 'Bonk de espuma caricato (zoeira consensual)', tapinha: 'Tapinha de pelúcia (zoeira consensual)',
  empurrar: 'Empurrãozinho num monte de folhas (zoeira consensual)', travesseirada: 'Travesseirada relâmpago (zoeira consensual)', jogartorta: 'Jogar uma torta de palhaço (zoeira consensual)',
  jogaragua: 'Molhar com pistolinha ou balão de água (zoeira consensual)', bolaneve: 'Bola de neve fofinha (zoeira consensual)', abracoforte: 'Abraço de urso bem apertado (zoeira consensual)',
  guerradetravesseiros: 'Batalha de travesseiros em rodadas (a pessoa aceita)', guerradeneve: 'Guerra de bolas de neve em rodadas (a pessoa aceita)',
  oferecerrosa: 'Oferecer uma rosa vermelha', consolar: 'Consolar alguém com palavras de matilha', apertarmao: 'Aperto de mão (ou de pata)',
  segurarmao: 'Passear de mãos dadas (a pessoa aceita)', focinhada: 'Boop no focinho, saudação de lobo', mandarbeijo: 'Mandar um beijo no ar, sem contato',
  highfive: 'Toca aqui! High five', oferecercha: 'Oferecer chá ou chocolate quente', cobertor: 'Cobrir alguém com um cobertor quentinho',
  ninar: 'Cantar uma canção de ninar', animar: 'Dar ânimo e incentivo', surpreender: 'Preparar uma surpresa', brindar: 'Fazer um brinde',
  serenata: 'Fazer uma serenata', uivarjunto: 'Uivar em dueto para a lua', dedicarlua: 'Dedicar a lua cheia a alguém', confete: 'Jogar confete em alguém',
  piscar: 'Dar uma piscadinha', encarar: 'Duelo de olhares cômico', pegapega: 'Brincar de pega-pega: tá com você!', cartinha: 'Deixar uma cartinha carinhosa',
  zoar: 'Zoeira leve de situação, nunca pessoal (zoeira consensual)', trollagem: 'Pegadinha inofensiva e virtual (zoeira consensual)',
});

// Avoids the same sentence twice in a row for the same command in the same group.
// In-memory tables live with each fun instance (never shared between bots or tests) and are bounded.
const memory = new WeakMap();
const tables = fun => { if (!memory.has(fun)) memory.set(fun, { lastPick: new Map(), pairs: new Map() }); return memory.get(fun); };
function chooseFresh(fun, list, key, values) {
  const { lastPick } = tables(fun), random = fun.random;
  if (!list?.length) return '';
  let index = Math.min(list.length - 1, Math.floor(random() * list.length));
  if (list.length > 1 && lastPick.get(key) === index) index = (index + 1 + Math.min(list.length - 2, Math.floor(random() * (list.length - 1)))) % list.length;
  if (lastPick.size >= TABLE_LIMIT) lastPick.clear();
  lastPick.set(key, index);
  return fill(list[index], values);
}
function valuesFor(fun, spec, a, b) {
  const values = { a: handle(a.jid), b: handle(b.jid) };
  for (const [field, list] of Object.entries(FIELDS)) values[field] = spec[list]?.length ? pick(spec[list], fun.random) : '';
  values.line = spec.lines ? fill(pick(spec.lines, fun.random), values) : '';
  return values;
}
const sfxOf = (fun, spec) => (spec.sfx?.length ? pick(spec.sfx, fun.random) : null);

// Same actor → same target, cartoon physical fun: a few per 10 minutes, then a friendly stop.
function pairGuard(fun, chat, a, b) {
  const { pairs } = tables(fun), at = fun.now(), key = `${chat}|${a.key}|${b.key}`, recent = (pairs.get(key) || []).filter(time => at - time < PAIR_WINDOW);
  if (recent.length >= PAIR_LIMIT) fail('FUN_PAIR_LIMIT', `Calma, lobo(a)! ${handle(b.jid)} já recebeu zoeira demais de você. Dê um tempo de uns minutos.`);
  if (pairs.size >= TABLE_LIMIT) pairs.clear();
  pairs.set(key, [...recent, at]);
}

// Hook for the administrative panel: fun.services.interactionPolicy(chat, kind, spec) → false turns a command off in that group.
function policyAllows(fun, chat, kind, spec) {
  const policy = fun.services?.interactionPolicy;
  if (typeof policy !== 'function') return true;
  try { return policy(chat, kind, spec) !== false; } catch { return true; }
}
// Who joined the games (!permitirinteracoes) accepted the cartoon fun in advance.
const optedIn = (fun, chat, key) => { const row = fun.store.member(chat, key); return Boolean(row && row.status === 'participa' && !row.adminBlocked); };
const media = (spec, kind) => ({ pool: spec.pools, animeKind: spec.anime, prefer: [kind] });

const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
const names = (...people) => people.map(person => handle(person.jid ?? person));

function relationRules(store, chat, kind, a, b) {
  const own = key => store.relationsOf(chat, key).filter(item => item.kind === 'namoro' || item.kind === 'casamento');
  const mine = own(a.key), theirs = own(b.key);
  if (kind === 'namoro') {
    if (mine.length) fail('FUN_RELATION_BUSY', `Você já está em um relacionamento fictício com ${handle(mine[0].jid)}. Use !terminar antes de começar outro.`);
    if (theirs.length) fail('FUN_RELATION_BUSY', `${handle(b.jid)} já está em um relacionamento fictício. Respeite a matilha!`);
  }
  if (kind === 'casamento') {
    const marriedA = mine.find(item => item.kind === 'casamento'), marriedB = theirs.find(item => item.kind === 'casamento');
    if (marriedA) fail('FUN_RELATION_BUSY', `Você já está casado(a) (de brincadeira) com ${handle(marriedA.jid)}. Use !terminar antes.`);
    if (marriedB) fail('FUN_RELATION_BUSY', `${handle(b.jid)} já está casado(a). A cerimônia fica para outra lua!`);
    const other = [...mine, ...theirs].find(item => item.key !== a.key && item.key !== b.key);
    if (other) fail('FUN_RELATION_BUSY', 'Um dos dois está namorando outra pessoa. Terminem antes de casar!');
  }
  if (kind === 'amizade' && store.relationsOf(chat, a.key, 'amizade').some(item => item.key === b.key)) fail('FUN_RELATION_BUSY', 'Vocês já são amigos! 🤝');
  if (kind === 'amizade_eterna' && store.relationsOf(chat, a.key, 'amizade_eterna').some(item => item.key === b.key)) fail('FUN_RELATION_BUSY', 'Vocês já têm uma amizade eterna! 📜');
}

function narrate(fun, a, b, moves) {
  const attacks = moves || ['uma mordida de luar', 'um uivo ensurdecedor', 'uma investida de neblina', 'um golpe de cauda', 'um salto sobre a trilha', 'uma garra de cristal'];
  const hp = { a: 100, b: 100 }, lines = [];
  for (let round = 1; round <= 3; round++) {
    const hitA = between(8, 30, fun.random), hitB = between(8, 30, fun.random);
    hp.b = Math.max(0, hp.b - hitA);
    hp.a = Math.max(0, hp.a - hitB);
    lines.push(`🥊 *Rodada ${round}:* ${handle(a.jid)} acerta ${pick(attacks, fun.random)} (−${hitA}) • ${handle(b.jid)} responde com ${pick(attacks, fun.random)} (−${hitB})`);
  }
  const winner = hp.a === hp.b ? null : hp.a > hp.b ? a : b;
  return { lines, hp, winner };
}

function proposalSections(fun, spec, kind, me, target, prefix) {
  const text = choose(spec.ask, { a: handle(me.jid), b: handle(target.jid) }, fun.random);
  return [text, `> 💌 ${handle(target.jid)}, responda com *${prefix}aceitar* ou *${prefix}recusar* — o pedido vale 5 minutos.`];
}

// The action itself: counters, the text (never the same twice in a row), a cartoon sound effect and the media.
function deliver(fun, sock, ctx, kind, spec, from, to, extraSections = []) {
  const chat = ctx.jid, values = valuesFor(fun, spec, from, to);
  fun.store.bump(chat, from.key, 'interacoes_enviadas');
  fun.store.bump(chat, to.key, 'interacoes_recebidas');
  fun.store.bump(chat, from.key, 'acao_' + kind);
  const count = fun.store.stat(chat, from.key, 'acao_' + kind), sfx = sfxOf(fun, spec);
  const sections = [...(sfx ? [sfx] : []), chooseFresh(fun, spec.done, `${chat}|${kind}`, values), ...extraSections];
  if (count > 1) sections.push(`> ${spec.emoji} _${count}ª vez de ${values.a} com ${fun.prefix()}${kind} neste grupo._`);
  return fun.say(sock, ctx, { title: `${spec.emoji} ${spec.title}`, sections, mentions: [from.jid, to.jid], ...media(spec, kind) });
}

function interactionDefinition(kind, spec) {
  return {
    name: kind, aliases: spec.aliases || [], group: 'interacoes', feature: 'interacoes', description: ABOUT[kind], pools: spec.pools, emoji: spec.emoji, section: spec.section,
    usage: spec.mode === 'group' ? `!${kind}` : `!${kind} @usuário`, groupOnly: true,
    async run(fun, sock, ctx, me) {
      const title = `${spec.emoji} ${spec.title}`, prefix = fun.prefix(), chat = ctx.jid;
      if (!policyAllows(fun, chat, kind, spec)) fail('FUN_INTERACTION_OFF', 'Esta interação foi desligada pelos administradores deste grupo.');
      if (spec.mode === 'group') {
        fun.store.bump(chat, me.key, 'interacoes_enviadas');
        return fun.say(sock, ctx, { title, sections: [chooseFresh(fun, spec.done, `${chat}|${kind}`, { a: handle(me.jid) })], mentions: [me.jid], ...media(spec, kind) });
      }
      const target = fun.identity.target(sock, ctx, { selfDefault: false });
      const values = valuesFor(fun, spec, me, target);
      if (target.self) return fun.say(sock, ctx, { title, sections: [choose(spec.self || ['{a} fez isso consigo mesmo. 😄'], { ...values, gift: values.gift || 'um uivo' }, fun.random)], mentions: [me.jid], ...media(spec, kind) });
      fun.guard.aim(chat, target.key);

      if (spec.mode === 'compat') {
        const [x, y] = [me.key, target.key].sort(), percent = Math.floor(seeded(`casal|${chat}|${x}|${y}|${dayOf(fun.now())}`)() * 101);
        fun.store.bump(chat, me.key, 'interacoes_enviadas');
        return fun.say(sock, ctx, { title, sections: [`💑 ${values.a} + ${values.b}`, `📊 *Compatibilidade:* ${percent}%\n${bar(percent)}`, spec.tiers[tierOf(percent)], '_Resultado fictício — apenas diversão._'], mentions: [me.jid, target.jid], pool: spec.pools });
      }

      if (spec.mode === 'playful') pairGuard(fun, chat, me, target);
      if (spec.mode === 'consent' || (spec.mode === 'playful' && !optedIn(fun, chat, target.key))) {
        const now = fun.now();
        if (fun.store.recentDeclines(chat, me.key, target.key, kind, now - DECLINE_PAUSE)) fail('FUN_PROPOSAL_PAUSE', `${handle(target.jid)} recusou há pouco. Espere uns 30 minutos antes de tentar de novo.`);
        if (fun.store.proposalsSince(chat, me.key, now - 3_600_000) >= HOURLY_PROPOSALS) fail('FUN_PROPOSAL_LIMIT', 'Você já fez muitos pedidos nesta hora. Dê um tempo para a matilha respirar!');
        if (fun.store.pendingFor(chat, target.key).length >= MAX_PENDING_PER_TARGET) fail('FUN_PROPOSAL_LIMIT', `${handle(target.jid)} já tem pedidos demais esperando resposta.`);
        if (spec.relation) relationRules(fun.store, chat, spec.relation, me, target);
        fun.store.propose(chat, { kind, from: me, to: target, ttl: PROPOSAL_TTL });
        const [ask, note] = proposalSections(fun, spec, kind, me, target, prefix);
        const why = spec.mode === 'playful' ? [`> 🤝 _Zoeira só com consentimento: quem usa ${prefix}permitirinteracoes já topa as brincadeiras de desenho._`] : [];
        return fun.say(sock, ctx, { title, sections: [ask, note, ...why], mentions: [me.jid, target.jid], pool: spec.pools });
      }

      // instant (and playful with someone who joined the games)
      return deliver(fun, sock, ctx, kind, spec, me, target);
    },
  };
}

// ── answers to proposals ──
function pickProposal(fun, ctx, me, sock) {
  const pending = fun.store.pendingFor(ctx.jid, me.key);
  if (!pending.length) fail('FUN_NO_PROPOSAL', 'Nenhum pedido esperando por você. Eles valem 5 minutos.');
  let wanted = null;
  try { wanted = fun.identity.target(sock, ctx, { allowRandom: false, allowSelf: true }); } catch { /* no explicit target: most recent request */ }
  return (wanted && !wanted.self && pending.find(item => item.fromKey === wanted.key)) || pending[0];
}

async function accept(fun, sock, ctx, me) {
  const proposal = pickProposal(fun, ctx, me, sock), chat = ctx.jid;
  const custom = proposals.find(proposal.kind);
  if (custom) return custom.accept(fun, sock, ctx, me, proposal);
  const spec = INTERACTIONS[proposal.kind];
  if (!spec) { fun.store.answer(chat, proposal.id, 'expirado'); fail('FUN_NO_PROPOSAL', 'Este pedido não existe mais. Peça para enviarem de novo.'); }
  const from = { key: proposal.fromKey, jid: proposal.fromJid };
  if (spec.relation) relationRules(fun.store, chat, spec.relation, from, me);
  fun.store.answer(chat, proposal.id, 'aceito');
  if (spec.mode === 'playful') return deliver(fun, sock, ctx, proposal.kind, spec, from, me, ['> ✅ _Zoeira aceita — tudo de mentirinha!_']);
  const values = { a: handle(from.jid), b: handle(me.jid) };
  const sections = [];
  fun.store.bump(chat, from.key, 'interacoes_enviadas');
  fun.store.bump(chat, me.key, 'interacoes_recebidas');
  if (spec.relation) {
    if (spec.relation === 'casamento') fun.store.removeRelation(chat, 'namoro', from.key, me.key);
    fun.store.addRelation(chat, spec.relation, from, me);
    if (spec.relation === 'amizade' || spec.relation === 'amizade_eterna') { fun.store.bump(chat, from.key, 'amizades'); fun.store.bump(chat, me.key, 'amizades'); }
  }
  if (proposal.kind === 'duelo') {
    const fight = narrate(fun, from, me);
    sections.push(...fight.lines, `❤️ ${values.a} ${bar(fight.hp.a)} ${fight.hp.a} PV\n❤️ ${values.b} ${bar(fight.hp.b)} ${fight.hp.b} PV`);
    sections.push(fight.winner ? `🏆 *Vencedor:* ${handle(fight.winner.jid)}! A matilha aplaude!` : '🤝 *Empate honroso!* Ninguém cede.');
    if (fight.winner) fun.store.bump(chat, fight.winner.key, 'duelos_vitorias');
    fun.store.bump(chat, from.key, 'duelos'); fun.store.bump(chat, me.key, 'duelos');
  } else if (spec.battle) {
    const fight = narrate(fun, from, me, spec.battle.moves), unit = spec.battle.unit;
    sections.push(`${spec.emoji} *A batalha começou!* _(tudo de mentirinha)_`, ...fight.lines, `${unit} ${values.a} ${bar(fight.hp.a)} ${fight.hp.a}\n${unit} ${values.b} ${bar(fight.hp.b)} ${fight.hp.b}`);
    sections.push(fight.winner ? `🏆 *Vencedor:* ${handle(fight.winner.jid)}! Revanche liberada na próxima lua. 🌙` : '🤝 *Empate!* Os dois caíram rindo no chão.');
    if (fight.winner) fun.store.bump(chat, fight.winner.key, spec.battle.stat + '_vitorias');
    fun.store.bump(chat, from.key, spec.battle.stat); fun.store.bump(chat, me.key, spec.battle.stat);
  } else if (proposal.kind === 'amizadeeterna') {
    const number = String(fun.store.relationsOf(chat, from.key, 'amizade_eterna').length + fun.store.relationsOf(chat, me.key, 'amizade_eterna').length).padStart(3, '0');
    sections.push(choose(spec.done, values, fun.random), `📜 *CERTIFICADO Nº ${number}*\nEmitido em ${formatDay(dayOf(fun.now()))} para ${values.a} e ${values.b}.\n_Válido na floresta, na lua e em toda a matilha (fictício)._`);
  } else {
    sections.push(chooseFresh(fun, spec.done, `${chat}|${proposal.kind}`, valuesFor(fun, spec, from, me)));
  }
  return fun.say(sock, ctx, { title: `${spec.emoji} ${spec.title}`, sections, mentions: [from.jid, me.jid], ...media(spec, proposal.kind) });
}

async function decline(fun, sock, ctx, me) {
  const proposal = pickProposal(fun, ctx, me, sock);
  const custom = proposals.find(proposal.kind);
  if (custom) return custom.decline(fun, sock, ctx, me, proposal);
  const spec = INTERACTIONS[proposal.kind] || { emoji: '🐺', title: 'PEDIDO', declined: ['{b} recusou o pedido de {a}.'] };
  fun.store.answer(ctx.jid, proposal.id, 'recusado');
  return fun.say(sock, ctx, { title: `${spec.emoji} ${spec.title}`, sections: [choose(spec.declined, { a: handle(proposal.fromJid), b: handle(me.jid) }, fun.random)], mentions: [proposal.fromJid, me.jid] });
}

// ── relationships ──
const KIND_LABEL = Object.freeze({ namoro: '💘 Namoro', casamento: '💍 Casamento', amizade: '🤝 Amizade', amizade_eterna: '📜 Amizade eterna' });
async function status(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true, allowRandom: false, allowBlocked: true });
  const all = fun.store.relationsOf(ctx.jid, target.key), romance = all.filter(item => item.kind === 'namoro' || item.kind === 'casamento');
  const friends = all.filter(item => item.kind === 'amizade' || item.kind === 'amizade_eterna');
  const sections = [`👤 ${handle(target.jid)}`, romance.length ? romance.map(item => `${KIND_LABEL[item.kind]} com ${handle(item.jid)} • desde ${formatDay(dayOf(item.since))}`).join('\n') : '💔 _Sem relacionamento fictício no momento._'];
  sections.push(friends.length ? `🤝 *Amigos (${friends.length}):* ${friends.slice(0, 6).map(item => handle(item.jid)).join(' ')}${friends.length > 6 ? ' …' : ''}` : '🤝 _Ainda sem amigos registrados — use !amizade._');
  return fun.say(sock, ctx, { title: '💞 RELACIONAMENTOS', sections, mentions: [target.jid, ...all.slice(0, 6).map(item => item.jid)] });
}
async function breakUp(fun, sock, ctx, me) {
  let target = null;
  try { target = fun.identity.target(sock, ctx, { allowRandom: false, allowSelf: false, allowBlocked: true }); } catch { /* no explicit target: end the romance */ }
  const chat = ctx.jid, all = fun.store.relationsOf(chat, me.key);
  const ended = target ? all.filter(item => item.key === target.key) : all.filter(item => item.kind === 'namoro' || item.kind === 'casamento');
  if (!ended.length) fail('FUN_RELATION_NONE', target ? 'Vocês não têm nenhum vínculo registrado.' : 'Você não tem um relacionamento fictício para terminar.');
  for (const item of ended) fun.store.removeRelation(chat, item.kind, me.key, item.key);
  return fun.say(sock, ctx, { title: '💔 FIM DE VÍNCULO', sections: ended.map(item => `${KIND_LABEL[item.kind]} entre ${handle(me.jid)} e ${handle(item.jid)} chegou ao fim. A floresta segue em frente! 🍂`), mentions: [me.jid, ...ended.map(item => item.jid)] });
}

// ── preferences and administration ──
async function allow(fun, sock, ctx, me) {
  let target = null;
  if (isAdmin(ctx)) { try { target = fun.identity.target(sock, ctx, { allowRandom: false, allowSelf: false, allowBlocked: true }); } catch { /* no explicit target: the admin allows themself */ } }
  if (target) {
    fun.store.setAdminBlock(ctx.jid, target.key, target.jid, false);
    return fun.say(sock, ctx, { title: '✅ LIBERADO', sections: [`${handle(target.jid)} foi liberado(a) pelo admin para as brincadeiras.`], mentions: [target.jid] });
  }
  if (fun.store.member(ctx.jid, me.key)?.adminBlocked) fail('FUN_ADMIN_BLOCKED', 'Um administrador pausou as brincadeiras para você. Só ele pode liberar.');
  fun.store.setStatus(ctx.jid, me.key, me.jid, 'participa');
  return fun.say(sock, ctx, { title: '✅ NA BRINCADEIRA', sections: [`${handle(me.jid)} agora participa das brincadeiras e dos rankings!`, '_Você pode sair quando quiser com !bloquearinteracoes._'], mentions: [me.jid] });
}
async function block(fun, sock, ctx, me) {
  let target = null;
  if (isAdmin(ctx)) { try { target = fun.identity.target(sock, ctx, { allowRandom: false, allowSelf: false, allowBlocked: true }); } catch { /* no explicit target: the admin blocks themself */ } }
  if (target) {
    fun.store.setAdminBlock(ctx.jid, target.key, target.jid, true);
    return fun.say(sock, ctx, { title: '🚫 PAUSADO', sections: [`${handle(target.jid)} ficou sem brincadeiras neste grupo por decisão de um administrador.`], mentions: [target.jid] });
  }
  fun.store.setStatus(ctx.jid, me.key, me.jid, 'bloqueado');
  return fun.say(sock, ctx, { title: '🔕 FORA DA BRINCADEIRA', sections: [`${handle(me.jid)} não recebe mais brincadeiras e não aparece nos rankings.`, '_Para voltar: !permitirinteracoes._'], mentions: [me.jid] });
}
async function setCooldown(fun, sock, ctx) {
  const raw = (ctx.args || [])[0];
  if (raw === undefined) return fun.say(sock, ctx, { title: '⏱️ INTERVALO SOCIAL', sections: [`O intervalo entre brincadeiras neste grupo é de ${fun.store.cooldown(ctx.jid)}s.`, '> ✏️ Admins mudam com *!cooldownsocial segundos* (0 a 300).'] });
  if (!isAdmin(ctx)) fail('FUN_ADMIN', 'Só administradores mudam o intervalo das brincadeiras.');
  const seconds = Number(fold(raw).replace('s', ''));
  const value = fun.store.setCooldown(ctx.jid, seconds, ctx.sender);
  return fun.say(sock, ctx, { title: '⏱️ INTERVALO ATUALIZADO', sections: [`Agora cada pessoa espera ${value}s entre brincadeiras.`] });
}

function definitions() {
  const defs = Object.entries(INTERACTIONS).map(([kind, spec]) => interactionDefinition(kind, spec));
  const base = { group: 'interacoes', feature: 'interacoes', groupOnly: true };
  defs.push(
    { ...base, name: 'aceitar', aliases: [], description: 'Aceitar o pedido mais recente que você recebeu', usage: '!aceitar [@quem-pediu]', run: accept, cooldown: 0 },
    { ...base, name: 'recusar', aliases: [], description: 'Recusar o pedido mais recente que você recebeu', usage: '!recusar [@quem-pediu]', run: decline, cooldown: 0 },
    { ...base, name: 'relacionamento', aliases: ['vinculos'], description: 'Ver namoro, casamento e amizades de alguém', usage: '!relacionamento [@usuário]', run: status },
    { ...base, name: 'terminar', aliases: ['divorcio'], description: 'Terminar um namoro/casamento fictício ou um vínculo', usage: '!terminar [@usuário]', run: breakUp },
    { group: 'brincadeiras', feature: 'brincadeiras', groupOnly: true, name: 'permitirinteracoes', aliases: ['participar'], description: 'Entrar nas brincadeiras e rankings (admins liberam outros)', usage: '!permitirinteracoes [@usuário]', run: allow, cooldown: 0 },
    { group: 'brincadeiras', feature: 'brincadeiras', groupOnly: true, name: 'bloquearinteracoes', aliases: ['naoparticipar'], description: 'Sair das brincadeiras (admins pausam outros)', usage: '!bloquearinteracoes [@usuário]', run: block, cooldown: 0 },
    { group: 'brincadeiras', feature: 'brincadeiras', groupOnly: true, name: 'cooldownsocial', aliases: ['intervalosocial'], description: 'Ver ou mudar o intervalo entre brincadeiras (admin)', usage: '!cooldownsocial [segundos]', run: setCooldown, cooldown: 0 },
  );
  return defs;
}

// Read-only description for the administrative panel (future per-group settings): nothing here changes state.
function panelSchema() {
  return Object.freeze({
    feature: 'interacoes', sections: SECTIONS, hook: 'fun.services.interactionPolicy(chat, kind, spec) → false desliga o comando no grupo',
    limits: { proposalTtlMs: PROPOSAL_TTL, declinePauseMs: DECLINE_PAUSE, hourlyProposals: HOURLY_PROPOSALS, pendingPerTarget: MAX_PENDING_PER_TARGET, pairLimit: PAIR_LIMIT, pairWindowMs: PAIR_WINDOW },
    commands: Object.entries(INTERACTIONS).map(([kind, spec]) => Object.freeze({
      kind, aliases: [...(spec.aliases || [])], emoji: spec.emoji, title: spec.title, description: ABOUT[kind], section: spec.section || 'vinculos',
      mode: spec.mode, consent: spec.mode === 'consent' ? 'sempre' : spec.mode === 'playful' ? 'participantes ou aceite' : 'não', media: { pools: [...spec.pools], gif: spec.anime || null, own: kind },
      enabledByDefault: true, cost: 0,
    })),
  });
}

module.exports = { definitions, panelSchema, PROPOSAL_TTL, DECLINE_PAUSE, HOURLY_PROPOSALS, MAX_PENDING_PER_TARGET, PAIR_LIMIT, PAIR_WINDOW, names };
