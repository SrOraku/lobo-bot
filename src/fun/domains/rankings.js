'use strict';

// Two kinds of ranking, always labelled:
//  🎲 brincadeira — fictional scores of the day, only for members who joined the fun;
//  📈 real        — counted from what actually happened in the group.
const { METERS } = require('../texts/meters');
const { scoreOf } = require('./meters');
const { handle } = require('../core/identity');
const { fail } = require('../core/errors');
const { dayOf, formatDay, plural } = require('../core/text');

const MEDALS = ['🥇', '🥈', '🥉', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];
const LIMIT = 10;
const medal = index => MEDALS[index] || `${index + 1}º`;

// [command, meter, aliases, description]
const RANDOM_RANKINGS = [
  ['rankotaku', 'otaku'], ['ranksigma', 'sigma'], ['rankgado', 'gadometro'], ['ranksorte', 'sortudo'], ['rankinteligente', 'inteligente'],
  ['ranknerd', 'nerd'], ['rankgamer', 'gamer'], ['rankengracado', 'engracado'], ['rankpreguicoso', 'preguicoso'], ['rankdramatico', 'dramatico'],
  ['ranklendario', 'lendario', ['ranklendarios']], ['rankcaotico', 'caotico', ['rankcaos']], ['rankfamoso', 'famoso'], ['rankcriativo', 'criativo'],
  ['ranktagarela', 'tagarela'], ['rankdorminhoco', 'dorminhoco'], ['rankprotagonistas', 'protagonista', ['rankprotagonista']], ['rankviloes', 'vilao', ['rankvilao']],
  ['rankaura', 'aura'], ['rankcoragem', 'coragem'], ['ranklealdade', 'lealdade'], ['rankcarisma', 'carismatico', ['rankcarismatico']],
  ['rankenergia', 'energia'], ['rankmemes', 'memes'], ['rankrespeito', 'respeito'], ['ranksabedoria', 'sabedoria'], ['rankpontualidade', 'pontualidade'],
  // "ranklobos" já existe (batalhas); o ranking do lobômetro usa outro nome.
  ['ranklobometro', 'lobometro', ['rankloboninterior']],
];
const TOPGP_METERS = ['sigma', 'gadometro', 'sortudo', 'inteligente', 'engracado', 'carismatico', 'lendario', 'coragem'];
const OVERALL_METERS = Object.keys(METERS).filter(id => !METERS[id].hidden && id !== 'sortedomomento');

function randomRanking(fun, chat, meterId) {
  const people = fun.store.participants(chat);
  if (!people.length) fail('FUN_NO_PARTICIPANTS', `Ninguém entrou na brincadeira ainda. Cada pessoa usa ${fun.prefix()}permitirinteracoes para aparecer nos rankings.`);
  return people.map(person => ({ ...person, score: scoreOf(chat, person.key, meterId, fun.now()) })).sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1)).slice(0, LIMIT);
}

function notBlocked(fun, chat, rows) { return rows.filter(row => !fun.store.isBlocked(chat, fun.identity.keyOf(chat, row.jid))); }

// ── real data ──
const REAL = {
  amizade: {
    title: '🤝 RANKING DE AMIZADE', unit: n => plural(n, 'amigo', 'amigos'), about: 'Amizades aceitas no grupo (!amizade e !amizadeeterna).',
    rows: (fun, chat) => fun.store.friendCounts(chat).map(row => ({ jid: fun.store.member(chat, row.key)?.jid || row.key, value: row.friends })),
  },
  participacao: {
    title: '📈 RANKING DE PARTICIPAÇÃO', unit: n => plural(n, 'mensagem', 'mensagens'), about: 'Mensagens enviadas neste grupo.',
    rows: (fun, chat) => fun.raw.prepare('SELECT jid,message_count AS value FROM activity_log WHERE group_id=? AND message_count>0 ORDER BY message_count DESC LIMIT 30').all(chat),
  },
  vitorias: {
    title: '🏆 RANKING DE VITÓRIAS', unit: n => plural(n, 'vitória', 'vitórias'), about: 'Vitórias nos minijogos, duelos e arena do grupo.',
    rows: (fun, chat) => {
      const totals = new Map();
      const add = (jid, value) => totals.set(jid, (totals.get(jid) || 0) + value);
      for (const row of fun.raw.prepare('SELECT user_jid AS jid,wins AS value FROM arcade_scores WHERE chat_jid=? AND wins>0').all(chat)) add(row.jid, row.value);
      for (const metric of ['duelos_vitorias', 'arena_vitorias']) for (const row of fun.store.topStats(chat, metric, 30)) add(row.jid || row.key, row.value);
      return [...totals].map(([jid, value]) => ({ jid, value })).sort((a, b) => b.value - a.value).slice(0, 30);
    },
  },
  conquistas: {
    title: '🏅 RANKING DE CONQUISTAS', unit: n => plural(n, 'conquista', 'conquistas'), about: 'Conquistas desbloqueadas pelo sistema de progressão.',
    rows: (fun, chat) => fun.raw.prepare('SELECT user_jid AS jid,count(*) AS value FROM user_achievements WHERE chat_jid=? GROUP BY user_jid ORDER BY value DESC LIMIT 30').all(chat),
  },
  competitivo: {
    title: '⚔️ RANKING COMPETITIVO', unit: n => `${n} pts`, about: 'Pontos de arena (vitória = 3), duelos (2) e minijogos (1).',
    rows: (fun, chat) => {
      const totals = new Map();
      const add = (jid, value) => totals.set(jid, (totals.get(jid) || 0) + value);
      for (const row of fun.raw.prepare('SELECT user_jid AS jid,wins AS value FROM arcade_scores WHERE chat_jid=? AND wins>0').all(chat)) add(row.jid, row.value);
      for (const row of fun.store.topStats(chat, 'duelos_vitorias', 30)) add(row.jid || row.key, row.value * 2);
      for (const row of fun.store.topStats(chat, 'arena_vitorias', 30)) add(row.jid || row.key, row.value * 3);
      return [...totals].map(([jid, value]) => ({ jid, value })).sort((a, b) => b.value - a.value).slice(0, 30);
    },
  },
};

function realDefinition(id, spec, aliases = []) {
  return {
    name: 'rank' + id, aliases, group: 'rankings', feature: 'rankings', emoji: '📈', description: `Ranking real: ${spec.about.toLowerCase()}`, usage: `!rank${id}`, groupOnly: true,
    async run(fun, sock, ctx) {
      const rows = notBlocked(fun, ctx.jid, spec.rows(fun, ctx.jid)).slice(0, LIMIT);
      if (!rows.length) return fun.say(sock, ctx, { title: spec.title, sections: ['_Ainda não há dados suficientes neste grupo._', `📈 ${spec.about}`] });
      return fun.say(sock, ctx, {
        title: spec.title,
        sections: ['📈 *Ranking REAL* — contado a partir do que aconteceu no grupo.', rows.map((row, index) => `${medal(index)} ${handle(row.jid)} — ${spec.unit(row.value)}`).join('\n'), `_${spec.about}_`],
        mentions: rows.map(row => row.jid),
      });
    },
  };
}

function randomDefinition([name, meterId, aliases = []]) {
  const meter = METERS[meterId];
  return {
    name, aliases, group: 'rankings', feature: 'rankings', emoji: meter.emoji, description: `Ranking de brincadeira: ${meter.title.toLowerCase()}`, usage: '!' + name, groupOnly: true,
    async run(fun, sock, ctx) {
      const rows = randomRanking(fun, ctx.jid, meterId);
      return fun.say(sock, ctx, {
        title: `${meter.emoji} RANKING ${meter.title}`,
        sections: [`🎲 *Ranking de BRINCADEIRA* — resultados fictícios de ${formatDay(dayOf(fun.now()))}, só de quem entrou na diversão.`, rows.map((row, index) => `${medal(index)} ${handle(row.jid)} — ${row.score}%`).join('\n'),
          `🏆 *Líder:* ${meter.tiers[5].replace(/ \(.*/, '')} • ${plural(rows.length, 'participante', 'participantes')}`, '_Resultado fictício — apenas diversão._'],
        mentions: rows.map(row => row.jid), pool: meter.pools,
      });
    },
  };
}

// Champions of the day plus the best overall average.
function topDefinition() {
  return {
    name: 'topgp', aliases: ['topgrupo'], group: 'rankings', feature: 'rankings', emoji: '👑', description: 'Os campeões do dia no grupo: categorias de brincadeira e participação real', usage: '!topgp', groupOnly: true,
    async run(fun, sock, ctx) {
      const people = fun.store.participants(ctx.jid);
      if (!people.length) fail('FUN_NO_PARTICIPANTS', `Ninguém entrou na brincadeira ainda. Cada pessoa usa ${fun.prefix()}permitirinteracoes para aparecer.`);
      const champion = id => people.map(person => ({ ...person, score: scoreOf(ctx.jid, person.key, id, fun.now()) })).sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1))[0];
      const lines = [], mentions = [];
      for (const id of TOPGP_METERS) { const best = champion(id); lines.push(`${METERS[id].emoji} *${METERS[id].tiers[5].replace(/ \(.*/, '')}:* ${handle(best.jid)} — ${best.score}%`); mentions.push(best.jid); }
      const overall = people.map(person => ({ ...person, mean: Math.round(OVERALL_METERS.reduce((sum, id) => sum + scoreOf(ctx.jid, person.key, id, fun.now()), 0) / OVERALL_METERS.length) }))
        .sort((a, b) => b.mean - a.mean || (a.key < b.key ? -1 : 1)).slice(0, 3);
      mentions.push(...overall.map(person => person.jid));
      const active = notBlocked(fun, ctx.jid, REAL.participacao.rows(fun, ctx.jid)).slice(0, 1);
      return fun.say(sock, ctx, {
        title: '👑 TOP DO GRUPO',
        sections: [`🎲 *Campeões de BRINCADEIRA de ${formatDay(dayOf(fun.now()))}* (fictícios)`, lines.join('\n'), `🌟 *Média geral do dia:*\n${overall.map((person, index) => `${medal(index)} ${handle(person.jid)} — ${person.mean}%`).join('\n')}`,
          ...(active.length ? [`📈 *Mais ativo (dado real):* ${handle(active[0].jid)} — ${REAL.participacao.unit(active[0].value)}`] : []), '_Resultado de brincadeira — apenas diversão._'],
        mentions: [...mentions, ...active.map(row => row.jid)],
      });
    },
  };
}

function definitions() {
  return [
    ...RANDOM_RANKINGS.map(randomDefinition),
    realDefinition('amizade', REAL.amizade, ['rankamigos']),
    realDefinition('participacao', REAL.participacao, ['rankmensagens']),
    realDefinition('vitorias', REAL.vitorias),
    realDefinition('conquistas', REAL.conquistas),
    realDefinition('competitivo', REAL.competitivo),
    topDefinition(),
  ];
}

module.exports = { definitions, randomRanking, RANDOM_RANKINGS, REAL, MEDALS, LIMIT };
