'use strict';

// Eventos da alcateia: desafios, missão, temporada, eventos de admin, hall da fama, premiação e calendário.
// A regra do jogo vive em ../events/service; aqui há só conversa, permissões e formatação.
const { fail } = require('../core/errors');
const { handle } = require('../core/identity');
const { fold, plural, duration, bar, dayOf } = require('../core/text');
const { LEVELS } = require('../../middlewares/permissions');
const { KINDS, PRESETS, MANUAL_TROPHIES } = require('../events/catalog');
const { MEDAL } = require('../events/service');
const MEDALS = require('../texts/medals');

const SWEEP_EVERY = 60_000;
const HOUR = 3_600_000, DAY = 24 * HOUR;
const LABELS = Object.freeze({
  arena_vitorias: 'vitória na arena', arena_partidas: 'partida na arena', arena_empates: 'empate na arena', duelos_vitorias: 'vitória em duelo',
  minijogos_vitorias: 'vitória em minijogo', minijogos_partidas: 'minijogo jogado', coletivas_jogadas: 'brincadeira coletiva jogada', coletivas_vitorias: 'vitória em brincadeira coletiva',
  coletiva_quizgrupo_vitorias: 'vitória no quiz do grupo', coletiva_enigma_vitorias: 'enigma vencido', interacoes_enviadas: 'interação enviada', amizades: 'amizade nova',
  trocas: 'troca de cartas', torneios_vencidos: 'torneio vencido', bingos: 'bingo', medidores_usados: 'medidor usado', eventos_vitorias: 'evento vencido', eventos_participados: 'evento disputado',
});
const COMMANDS = Object.freeze({ evento: 'eventolobo', festival: 'festivalalcateia', campeonato: 'campeonatolobo' });
const ALIASES = Object.freeze({ eventolobo: ['eventodolobo'], festivalalcateia: ['festival'], campeonatolobo: ['ligalobo'], desafiododia: ['desafiodiario'], desafiosemanal: ['desafiodasemana'], missaocoletiva: ['missaodogrupo'], halldafama: ['salaodafama'], recordesalcateia: ['recordesdaalcateia'], calendarioeventos: ['agendaeventos'] });

const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
const needAdmin = ctx => { if (!isAdmin(ctx)) fail('FUN_ADMIN', 'Só admins do grupo fazem isso.'); };
const dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const when = at => dateFormat.format(new Date(at)).replace(', ', ' às ');
const pad = value => String(value).padStart(2, '0');
const ptsOf = points => `${points} pt${points === 1 ? '' : 's'}`;
const weightsText = config => Object.entries(config.weights || {}).map(([metric, rule]) => `• ${LABELS[metric] || metric} = ${ptsOf(rule.w)} _(até ${rule.cap}/dia por pessoa)_`).join('\n');

// "3d", "12h", "1d 12h", "2 dias", "90min" → milissegundos (null se não achar nada).
function parseDuration(words) {
  const text = fold(words.join(' ')), pattern = /(\d+)\s*(dias?|d|horas?|h|minutos?|min|m)\b/g;
  let total = 0, found = false, match;
  while ((match = pattern.exec(text))) { found = true; const n = Number(match[1]), unit = match[2][0]; total += unit === 'd' ? n * DAY : unit === 'h' ? n * HOUR : n * 60_000; }
  return found ? total : null;
}
// "25/12 20:00" (ou 25/12/2027 20h) em horário de Brasília → { at, used }.
function parseWhen(words, now) {
  const dateWord = words.find(word => /^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(word)), timeWord = words.find(word => /^\d{1,2}(:\d{2}|h\d{0,2})$/.test(word));
  if (!dateWord || !timeWord) return null;
  const [day, month, rawYear] = dateWord.split('/').map(Number), [hour, minute = 0] = timeWord.replace('h', ':').split(':').map(value => Number(value) || 0);
  let year = rawYear ? (rawYear < 100 ? 2000 + rawYear : rawYear) : Number(dayOf(now).slice(0, 4));
  const build = y => { const stamp = Date.parse(`${y}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00-03:00`); const real = new Date(Date.UTC(y, month - 1, day)); return Number.isFinite(stamp) && real.getUTCMonth() === month - 1 && real.getUTCDate() === day && hour < 24 && minute < 60 ? stamp : null; };
  let at = build(year);
  if (at !== null && !rawYear && at < now - 60_000) { year++; at = build(year); }
  return at === null ? null : { at, used: [dateWord, timeWord] };
}

// ── varredor e anúncios ──
let timer = null;
function keepTicking(fun, sock) {
  fun.services.lastSock = sock;
  if (timer || process.env.LOBO_NO_ARENA_SWEEPER) return;
  timer = setInterval(() => {
    const live = fun.services.lastSock;
    if (!live) return;
    try {
      for (const item of fun.events.dueAll()) if (fun.enabled(item.chat, 'eventosalcateia')) fun.say(live, { jid: item.chat }, { title: '🏆 EVENTOS DA ALCATEIA', sections: [item.text], mentions: item.mentions, quote: false }).catch(() => {});
    } catch { /* o varredor nunca derruba o bot */ }
  }, SWEEP_EVERY);
  timer.unref?.();
}
// Depois de cada comando do grupo: calendário em dia, eventos automáticos e UMA mensagem com as novidades.
async function afterRun(fun, sock, ctx) {
  if (!ctx.isGroup) return;
  keepTicking(fun, sock);
  const enabled = fun.enabled(ctx.jid, 'eventosalcateia');
  fun.events.touch(ctx.jid, { create: enabled });
  const message = fun.events.drain(ctx.jid);
  if (message && enabled) await fun.say(sock, { jid: ctx.jid, msg: ctx.msg }, { title: '🏆 EVENTOS DA ALCATEIA', sections: [message.text], mentions: message.mentions, quote: false });
}

// ── apresentação ──
function standings(fun, event, me, limit = 5) {
  const rows = fun.events.board(event.chat, event.id, 60), mine = rows.findIndex(row => row.key === me.key);
  const lines = rows.slice(0, limit).map((row, index) => `${MEDAL[index] || `*${index + 1}.*`} ${handle(row.jid)} — ${ptsOf(row.points)}`);
  const you = mine >= limit ? `\n👤 Você: ${mine + 1}º com ${ptsOf(rows[mine].points)}` : mine < 0 ? '\n👤 Você ainda não pontuou. Bora jogar!' : '';
  return { text: lines.length ? lines.join('\n') + you : '_Ninguém pontuou ainda. Seja a primeira pessoa!_', mentions: rows.slice(0, limit).map(row => row.jid) };
}
const leftOf = (fun, event) => `⏳ Termina em ${duration(event.endsAt - fun.now())} (${when(event.endsAt)})`;
const idOf = event => `${KINDS[event.kind].emoji} *${event.title}* #${event.id}`;

async function showEvent(fun, sock, ctx, me, event) {
  const table = standings(fun, event, me);
  return fun.say(sock, ctx, { title: `${KINDS[event.kind].emoji} ${event.title.toUpperCase()}`, mentions: [...table.mentions, me.jid].slice(0, 12), sections: [`#${event.id} • ${event.config.about || ''}\n${leftOf(fun, event)}`, `📜 *Vale ponto:*\n${weightsText(event.config)}`, `🏆 *Ranking*\n${table.text}`] });
}

// ── eventolobo, festivalalcateia e campeonatolobo (criados por admins) ──
function adminEvent(kind) {
  const command = COMMANDS[kind], info = KINDS[kind], fixed = kind === 'festival' ? 'tudo' : kind === 'campeonato' ? 'liga' : null, defaultMs = kind === 'campeonato' ? 7 * DAY : 3 * DAY;
  return async (fun, sock, ctx, me) => {
    const chat = ctx.jid, prefix = fun.prefix(), events = fun.events, words = ctx.args || [], verb = fold(words[0] || '');
    events.touch(chat);
    const own = events.active(chat, kind)[0], waiting = events.scheduled(chat).find(item => item.kind === kind);
    const options = Object.entries(PRESETS).filter(([, rule]) => rule.kind === kind);

    if (['regras', 'ajuda', 'lista', 'presets', 'opcoes'].includes(verb)) {
      const wanted = options.find(([id]) => id === fold(words[1] || '')) || null, shown = wanted ? [wanted] : options;
      return fun.say(sock, ctx, {
        title: `${info.emoji} ${info.title.toUpperCase()} — REGRAS`,
        sections: [`_Pontos só vêm de ações reais do grupo, com limite diário por tipo para ninguém ganhar no spam. Prêmios são virtuais: troféus e fichas de carta. Nada de dinheiro._`, ...shown.map(([id, rule]) => `${rule.emoji} *${id}* — ${rule.title}\n${rule.about}\n${weightsText(rule)}`), `🏅 *Pódio:* troféu exclusivo + fichas para os 3 primeiros.`],
        tip: `_Admins: ${prefix}${command} iniciar${fixed ? '' : ' PREDEFINIÇÃO'} [duração] • agendar ${fixed ? '' : 'PREDEFINIÇÃO '}25/12 20:00 [duração] • encerrar • cancelar_`,
      });
    }
    if (['iniciar', 'criar', 'novo', 'abrir', 'agendar'].includes(verb)) {
      needAdmin(ctx);
      const preset = fixed || fold(words[1] || '');
      if (!fixed && !options.some(([id]) => id === preset)) fail('FUN_EVENT', `Escolha uma predefinição: ${options.map(([id]) => id).join(', ')}. Ex.: ${prefix}${command} iniciar ${options[0][0]} 3d`);
      const tail = words.slice(fixed ? 1 : 2);
      let startsAt = null, rest = tail;
      if (verb === 'agendar') {
        const parsed = parseWhen(tail, fun.now());
        if (!parsed) fail('FUN_EVENT', `Informe dia e hora de Brasília. Ex.: ${prefix}${command} agendar ${fixed ? '' : preset + ' '}25/12 20:00 3d`);
        startsAt = parsed.at; rest = tail.filter(word => !parsed.used.includes(word));
      }
      const ms = rest.length ? parseDuration(rest) : defaultMs;
      if (ms === null) fail('FUN_EVENT', 'Não entendi a duração. Use algo como 3d, 12h ou 1d 12h.');
      const event = events.start(chat, { kind, preset, ms, by: me.key, startsAt, announce: false });
      const rule = PRESETS[preset];
      return fun.say(sock, ctx, {
        title: `${info.emoji} ${event.status === 'agendado' ? 'EVENTO AGENDADO' : 'EVENTO COMEÇOU'}`, mentions: [me.jid],
        sections: [`${rule.emoji} *${rule.title}* #${event.id} — ${rule.about}`, event.status === 'agendado' ? `🗓️ Começa em ${when(event.startsAt)} e dura ${duration(ms)}.` : `${leftOf(fun, event)}`, `📜 *Vale ponto:*\n${weightsText(event.config)}`, `${handle(me.jid)} abriu o evento. Acompanhe com ${prefix}${command}.`],
      });
    }
    if (['encerrar', 'finalizar', 'parar'].includes(verb)) {
      needAdmin(ctx);
      if (!own) fail('FUN_EVENT', `Não há ${info.title} ativo. Use ${prefix}${command} cancelar para um agendado.`);
      const done = events.finish(chat, own.id, 'encerrado por admin', { silent: true });
      const podium = done.result?.podium || [];
      return fun.say(sock, ctx, { title: `${info.emoji} ${info.title.toUpperCase()} ENCERRADO`, mentions: podium.map(item => item.jid), sections: [`${idOf(done)} foi encerrado por ${handle(me.jid)}.`, podium.length ? podium.map((item, index) => `${MEDAL[index]} ${handle(item.jid)} — ${ptsOf(item.points)}`).join('\n') : '_Ninguém pontuou._', '_Troféus, fichas e hall da fama já foram entregues._'] });
    }
    if (verb === 'cancelar') {
      needAdmin(ctx);
      const target = own || waiting;
      if (!target) fail('FUN_EVENT', `Não há ${info.title} ativo ou agendado para cancelar.`);
      events.cancel(chat, target.id);
      return fun.say(sock, ctx, { title: `${info.emoji} CANCELADO`, sections: [`${idOf(target)} foi cancelado e ninguém recebe prêmios por ele.`] });
    }
    if (own) return showEvent(fun, sock, ctx, me, own);
    return fun.say(sock, ctx, {
      title: `${info.emoji} ${info.title.toUpperCase()}`,
      sections: [waiting ? `🗓️ ${idOf(waiting)} começa em ${when(waiting.startsAt)} e dura ${duration(waiting.endsAt - waiting.startsAt)}.` : '_Nenhum evento deste tipo agora._', `Veja as opções com ${prefix}${command} regras.`],
      tip: isAdmin(ctx) ? `_Admin: ${prefix}${command} iniciar${fixed ? '' : ' ' + options[0][0]} 3d_` : undefined,
    });
  };
}

// ── desafio do dia, desafio semanal ──
function goalCommand(kind, command) {
  return async (fun, sock, ctx, me) => {
    const chat = ctx.jid, events = fun.events, verb = fold((ctx.args || [])[0] || '');
    events.touch(chat);
    const event = events.active(chat, kind)[0], info = KINDS[kind];
    if (!event) return fun.say(sock, ctx, { title: `${info.emoji} ${info.title.toUpperCase()}`, sections: [`_O ${info.title.toLowerCase()} aparece sozinho assim que alguém usar uma brincadeira. Tente de novo em instantes!_`] });
    const goal = event.config.goal, mine = events.scoreOf(event.id, me.key), rows = events.board(chat, event.id, 60), done = rows.filter(row => row.detail.done);
    if (['ranking', 'placar', 'quem'].includes(verb)) {
      const lines = done.slice(0, 8).map((row, index) => `${index === 0 ? '🏆' : '✅'} ${handle(row.jid)} — cumpriu`).concat(rows.filter(row => !row.detail.done).slice(0, 5).map(row => `▫️ ${handle(row.jid)} — ${row.points}/${goal.target}`));
      return fun.say(sock, ctx, { title: `${info.emoji} ${info.title.toUpperCase()} — QUEM JÁ FOI`, mentions: rows.slice(0, 12).map(row => row.jid), sections: [lines.join('\n') || '_Ninguém começou ainda._'] });
    }
    const percent = Math.min(100, Math.round(mine.points / goal.target * 100)), champion = rows.find(row => row.key === event.config.champion);
    return fun.say(sock, ctx, {
      title: `${info.emoji} ${info.title.toUpperCase()}`, mentions: [me.jid, champion?.jid].filter(Boolean),
      sections: [`🎯 *${goal.text}*\n${leftOf(fun, event)}`, `${bar(percent)} ${Math.min(mine.points, goal.target)}/${goal.target}${mine.detail.done ? ' ✅ cumprido!' : ''}`, `${done.length ? `🏆 ${done.length} ${done.length === 1 ? 'lobo cumpriu' : 'lobos cumpriram'}${champion ? `, a primeira foi ${handle(champion.jid)}` : ''}.` : '_Ninguém cumpriu ainda: o troféu da primeira pessoa está livre!_'}`,
        `🎁 *Prêmio:* ${kind === 'desafiododia' ? '1 ficha para quem cumprir e o troféu Campeão do Dia para a primeira pessoa' : '3 fichas para quem cumprir e o troféu Campeão da Semana para a primeira pessoa'}.`],
      tip: `_Os pontos vêm das suas ações reais nos jogos. ${fun.prefix()}${command} ranking mostra quem já foi._`,
    });
  };
}

async function missao(fun, sock, ctx, me) {
  const chat = ctx.jid, events = fun.events;
  events.touch(chat);
  const event = events.active(chat, 'missao')[0];
  if (!event) return fun.say(sock, ctx, { title: '🤝 MISSÃO COLETIVA', sections: ['_A missão da semana aparece sozinha assim que alguém usar uma brincadeira. Tente de novo em instantes!_'] });
  const target = event.config.shared.target, sum = events.total(event.id), crew = events.board(chat, event.id, 5), mine = events.scoreOf(event.id, me.key).points;
  return fun.say(sock, ctx, {
    title: '🤝 MISSÃO COLETIVA', mentions: [...crew.map(row => row.jid), me.jid],
    sections: [`🎯 *${event.config.shared.text}*\n${leftOf(fun, event)}`, `${bar(Math.min(100, Math.round(sum / target * 100)))} ${Math.min(sum, target)}/${target}`,
      crew.length ? `👥 *Quem mais ajudou*\n${crew.map((row, index) => `${MEDAL[index] || '▫️'} ${handle(row.jid)} — ${row.points}`).join('\n')}` : '_Ninguém contribuiu ainda._', `👤 Sua contribuição: ${mine}`,
      '🎁 *Prêmio:* cumprindo a meta, todo mundo que ajudou ganha o troféu Missão Cumprida e 2 fichas.'],
    tip: `_Cada ação real nos jogos conta (até ${event.config.weights[event.config.shared.metric].cap} por dia por pessoa)._`,
  });
}

// ── temporada ──
async function temporada(fun, sock, ctx, me) {
  const chat = ctx.jid, events = fun.events, verb = fold((ctx.args || [])[0] || '');
  events.touch(chat);
  if (['anterior', 'ultima', 'historico', 'passada'].includes(verb)) {
    const previous = events.last(chat, 'temporada');
    if (!previous) return fun.say(sock, ctx, { title: '👑 TEMPORADA ANTERIOR', sections: ['_Ainda não terminou nenhuma temporada neste grupo._'] });
    const podium = previous.result?.podium || [];
    return fun.say(sock, ctx, { title: '👑 TEMPORADA ANTERIOR', mentions: podium.map(item => item.jid), sections: [`📆 ${previous.period}`, podium.length ? podium.map((item, index) => `${MEDAL[index]} ${handle(item.jid)} — ${ptsOf(item.points)}`).join('\n') : '_Ninguém atingiu a pontuação mínima para o pódio._'] });
  }
  const event = events.active(chat, 'temporada')[0];
  if (!event) return fun.say(sock, ctx, { title: '👑 TEMPORADA', sections: ['_A temporada do mês abre sozinha com a primeira brincadeira. Tente de novo em instantes!_'] });
  const table = standings(fun, event, me, 10);
  return fun.say(sock, ctx, {
    title: '👑 TEMPORADA DA ALCATEIA', mentions: [...table.mentions, me.jid].slice(0, 12),
    sections: [`📆 ${event.period} • ${leftOf(fun, event)}`, `🏆 *Classificação*\n${table.text}`, `📜 *Vale ponto:*\n${weightsText(event.config)}`, '🎁 *Pódio final:* troféus Campeão, Vice e Pódio da Temporada + fichas e vaga no hall da fama (mínimo de 10 pontos).'],
    tip: `_${fun.prefix()}temporada anterior mostra o pódio do mês passado._`,
  });
}

// ── placar geral ──
async function placar(fun, sock, ctx, me) {
  const chat = ctx.jid, events = fun.events, verb = fold((ctx.args || [])[0] || '');
  events.touch(chat);
  const byKind = { dia: 'desafiododia', semana: 'desafiosemanal', missao: 'missao', temporada: 'temporada', evento: 'evento', festival: 'festival', campeonato: 'campeonato', liga: 'campeonato' };
  if (byKind[verb]) {
    const event = events.active(chat, byKind[verb])[0];
    if (!event) fail('FUN_EVENT', `Não há ${KINDS[byKind[verb]].title} ativo agora.`);
    return showEvent(fun, sock, ctx, me, event);
  }
  const mentions = [], sections = [];
  const season = events.active(chat, 'temporada')[0];
  if (season) { const table = standings(fun, season, me, 3); mentions.push(...table.mentions); sections.push(`👑 *Temporada* (${leftOf(fun, season).replace('⏳ ', '')})\n${table.text}`); }
  for (const event of events.active(chat).filter(item => ['evento', 'festival', 'campeonato'].includes(item.kind))) { const table = standings(fun, event, me, 3); mentions.push(...table.mentions); sections.push(`${idOf(event)}\n${table.text}`); }
  for (const [metric, label] of [['coletivas_vitorias', '🎉 Brincadeiras coletivas'], ['arena_vitorias', '⚔️ Arena']]) {
    const rows = fun.store.topStats(chat, metric, 3);
    if (rows.length) { mentions.push(...rows.map(row => row.jid || row.key)); sections.push(`${label}\n${rows.map((row, index) => `${MEDAL[index]} ${handle(row.jid || row.key)} — ${plural(row.value, 'vitória', 'vitórias')}`).join('\n')}`); }
  }
  return fun.say(sock, ctx, { title: '🏆 PLACAR DA ALCATEIA', mentions: [...mentions, me.jid].slice(0, 12), sections: sections.length ? sections : ['_Ninguém pontuou ainda. As brincadeiras começam o placar!_'], tip: `_${fun.prefix()}placar dia|semana|missao|temporada|evento mostra o detalhe._` });
}

// ── hall da fama, recordes, premiação, calendário ──
async function halldafama(fun, sock, ctx) {
  const chat = ctx.jid, events = fun.events, wanted = fold((ctx.args || []).join(' ')), prefix = fun.prefix();
  events.touch(chat);
  if (wanted === 'categorias') {
    const rows = events.hallCategories(chat);
    return fun.say(sock, ctx, { title: '🏛️ HALL DA FAMA — CATEGORIAS', sections: [rows.length ? rows.map(row => `• ${row.category} (${row.n})`).join('\n') : '_O hall ainda está vazio._'] });
  }
  const category = wanted ? events.hallCategories(chat).find(row => fold(row.category).includes(wanted))?.category : null;
  if (wanted && !category) fail('FUN_EVENT', `Não achei essa categoria. Veja ${prefix}halldafama categorias.`);
  const rows = events.hall(chat, { category, limit: 12 });
  return fun.say(sock, ctx, {
    title: `🏛️ HALL DA FAMA${category ? ` — ${category.toUpperCase()}` : ''}`, mentions: rows.map(row => row.jid),
    sections: [rows.length ? rows.map(row => `${MEDAL[row.place - 1] || '🏅'} ${handle(row.jid)} — ${row.title}${row.points ? ` (${ptsOf(row.points)})` : ''} • ${new Date(row.at).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`).join('\n') : '_O hall ainda está vazio. Vença desafios, eventos e temporadas para entrar!_'],
    tip: `_${prefix}halldafama categorias • ${prefix}halldafama temporada_`,
  });
}
async function recordes(fun, sock, ctx) {
  const data = fun.events.records(ctx.jid);
  const lines = data.stats.map(item => `${item.label}: ${handle(item.top.jid || item.top.key)} — *${item.top.value}*`);
  const best = data.events.map((item, index) => `${MEDAL[index]} ${handle(item.jid)} — ${ptsOf(item.points)} em _${item.title}_`);
  return fun.say(sock, ctx, {
    title: '📈 RECORDES DA ALCATEIA', mentions: [...data.stats.map(item => item.top.jid || item.top.key), ...data.events.map(item => item.jid)].filter(Boolean),
    sections: [lines.length ? lines.join('\n') : '_Ainda não há recordes: joguem para criar os primeiros!_', ...(best.length ? [`🏟️ *Maiores pontuações em eventos*\n${best.join('\n')}`] : [])],
    tip: `_Números reais deste grupo. Para recordes dos minijogos use ${fun.prefix()}recordes._`,
  });
}
async function premiacao(fun, sock, ctx, me) {
  const chat = ctx.jid, events = fun.events, words = ctx.args || [], verb = fold(words[0] || ''), prefix = fun.prefix();
  if (verb === 'dar') {
    needAdmin(ctx);
    const kind = fold(words[1] || '');
    if (!['ficha', 'fichas', 'trofeu'].includes(kind)) fail('FUN_EVENT', `Use ${prefix}premiacao dar ficha @pessoa [1-3] ou ${prefix}premiacao dar trofeu @pessoa ${MANUAL_TROPHIES[0]}.`);
    const target = fun.identity.target(sock, ctx, { allowSelf: false, allowRandom: false });
    const rest = words.slice(2).filter(word => !/^@/.test(word) && !/^\+?\d{8,}$/.test(word));
    const text = events.award(chat, { by: me.key, key: target.key, jid: target.jid, kind: kind === 'trofeu' ? 'trofeu' : 'ficha', id: kind === 'trofeu' ? fold(rest[0] || '') : null, amount: Number(rest[0]) || 1 });
    return fun.say(sock, ctx, { title: '🎁 PREMIAÇÃO', mentions: [target.jid, me.jid], sections: [`${handle(me.jid)} entregou a ${handle(target.jid)}: *${text}*.`, '_Prêmios são virtuais e ficam registrados no histórico de premiações._'] });
  }
  const rows = events.ledger(chat, 8), hall = events.hall(chat, { limit: 5 });
  const shown = MANUAL_TROPHIES.map(id => MEDALS.BY_ID[id]).filter(Boolean).map(item => `${item.emoji} ${item.name}`).join(' • ');
  return fun.say(sock, ctx, {
    title: '🎁 PREMIAÇÃO DA ALCATEIA', mentions: [...rows, ...hall].map(row => row.jid),
    sections: ['Eventos entregam *troféus exclusivos*, *fichas de carta* e vaga no hall da fama. Tudo virtual, sem dinheiro.', `🏆 *Últimos campeões*\n${hall.length ? hall.map(row => `${MEDAL[row.place - 1] || '🏅'} ${handle(row.jid)} — ${row.title}`).join('\n') : '_Ninguém ainda._'}`, `🎖️ *Entregues por admins*\n${rows.length ? rows.map(row => `• ${handle(row.jid)} recebeu ${row.title}`).join('\n') : '_Nenhuma premiação manual ainda._'}`, `🔖 *Troféus de evento:* ${shown}`],
    tip: isAdmin(ctx) ? `_Admin: ${prefix}premiacao dar ficha @pessoa 2 • ${prefix}premiacao dar trofeu @pessoa campeao-do-evento_` : undefined,
  });
}
async function calendario(fun, sock, ctx) {
  const chat = ctx.jid, events = fun.events;
  events.touch(chat);
  const list = events.calendar(chat), prefix = fun.prefix();
  let birthdays = [];
  try { birthdays = require('./community').upcoming(fun, chat, 7); } catch { /* o calendário de eventos não depende dos aniversários */ }
  const line = event => event.status === 'ativo' ? `${KINDS[event.kind].emoji} *${event.title}* — termina ${when(event.endsAt)} (em ${duration(event.endsAt - fun.now())})` : `🗓️ *${event.title}* — começa ${when(event.startsAt)} • dura ${duration(event.endsAt - event.startsAt)}`;
  return fun.say(sock, ctx, {
    title: '🗓️ CALENDÁRIO DE EVENTOS',
    sections: [list.length ? list.map(line).join('\n') : '_Nenhum evento ativo ou agendado agora._', `📌 *Sempre acontecendo:* desafio do dia (todo dia), desafio semanal e missão coletiva (toda segunda), temporada (todo mês).`,
      ...(birthdays.length ? [`🎂 *Aniversários (7 dias):* ${birthdays.slice(0, 6).map(item => `${item.name} ${item.left === 0 ? '— *hoje!*' : `(${item.when})`}`).join(' • ')}`] : [])],
    mentions: birthdays.slice(0, 6).map(item => item.jid),
    tip: `_${prefix}eventolobo regras • ${prefix}festivalalcateia • ${prefix}campeonatolobo • ${prefix}torneiolendario_`,
  });
}

function definitions() {
  const base = { group: 'eventos', feature: 'eventosalcateia', groupOnly: true };
  const defs = [
    ['eventolobo', '🐺', 'Eventos temáticos de admin com pontos reais e pódio (!eventolobo regras)', '!eventolobo [regras|iniciar|agendar|encerrar|cancelar]', adminEvent('evento')],
    ['festivalalcateia', '🎪', 'Festival de vários dias em que tudo vale ponto', '!festivalalcateia [regras|iniciar|agendar|encerrar]', adminEvent('festival')],
    ['campeonatolobo', '🏟️', 'Campeonato da arena: vitória 3, empate 1, derrota 0', '!campeonatolobo [regras|iniciar|agendar|encerrar]', adminEvent('campeonato')],
    ['desafiododia', '🎯', 'O desafio de hoje, seu progresso e quem já cumpriu', '!desafiododia [ranking]', goalCommand('desafiododia', 'desafiododia')],
    ['desafiosemanal', '📅', 'O desafio da semana, seu progresso e quem já cumpriu', '!desafiosemanal [ranking]', goalCommand('desafiosemanal', 'desafiosemanal')],
    ['missaocoletiva', '🤝', 'Missão da semana: o grupo inteiro soma para bater a meta', '!missaocoletiva', missao],
    ['temporada', '👑', 'Classificação da temporada do mês e pódio da anterior', '!temporada [anterior]', temporada],
    ['placar', '🏆', 'Placar geral: temporada, eventos, coletivas e arena', '!placar [dia|semana|missao|temporada|evento]', placar],
    ['halldafama', '🏛️', 'Campeões de eventos, temporadas e torneios', '!halldafama [categoria|categorias]', halldafama],
    ['recordesalcateia', '📈', 'Recordes reais da alcateia em jogos e eventos', '!recordesalcateia', recordes],
    ['premiacao', '🎁', 'Últimos campeões e premiações virtuais (admins entregam)', '!premiacao [dar ficha|trofeu @pessoa]', premiacao],
    ['calendarioeventos', '🗓️', 'Eventos ativos, agendados e os que acontecem sempre', '!calendarioeventos', calendario],
  ];
  return defs.map(([name, emoji, description, usage, run]) => ({ ...base, name, aliases: ALIASES[name] || [], emoji, description, usage, run }));
}

module.exports = { definitions, afterRun, parseDuration, parseWhen };
