'use strict';

const { ORACLE } = require('../texts/oracle');
const { fail } = require('../core/errors');
const { handle, fold } = require('../core/identity');
const { fill, bar, dayOf, clean, formatDay } = require('../core/text');
const { seeded, pick, between } = require('../core/random');

// kind: "daily" = the same person gets the same answer all day; "roll" = new every time.
const SPECS = {
  sortehoje: { emoji: '🍀', title: 'SORTE DE HOJE', about: 'Revelar a sorte do dia de alguém', kind: 'daily', pools: ['filhotes', 'matilha'], aliases: ['sortedodia'],
    build: (rng, who, day) => { const luck = between(20, 100, rng); return [`📅 *${formatDay(day)}* — ${who}`, `🍀 *Sorte do dia:* ${luck}%\n${bar(luck)}`, `🔢 *Número da sorte:* ${between(1, 60, rng)}\n🎨 *Cor:* ${pick(ORACLE.colors, rng)} • ${pick(ORACLE.luckyEmojis, rng)}`, `💡 ${pick(ORACLE.luckTips, rng)}`]; } },
  biscoitodasorte: { emoji: '🥠', title: 'BISCOITO DA SORTE', about: 'Quebrar um biscoito e ler a mensagem', kind: 'roll', pools: ['filhotes'], aliases: ['biscoito'], self: true,
    build: rng => [`🥠 _Você quebrou o biscoito e dentro havia um papelzinho:_`, `📜 *${pick(ORACLE.fortunes, rng)}*`, `🔢 *Número da sorte:* ${between(1, 60, rng)}`] },
  futuro: { emoji: '🔮', title: 'PREVISÃO DO FUTURO', about: 'Gerar uma previsão fictícia', kind: 'daily', pools: ['olhar', 'uivo'], aliases: ['previsaofutura'],
    build: (rng, who) => [`🔮 _A bola de cristal revela para ${who}:_`, `🌙 ${pick(ORACLE.futureWhen, rng)}, ${pick(ORACLE.futureWhat, rng)} ${pick(ORACLE.futureHow, rng)}`] },
  profecia: { emoji: '📜', title: 'PROFECIA', about: 'Criar uma profecia divertida', kind: 'roll', pools: ['uivo', 'neve'], aliases: ['profeta'],
    build: (rng, who) => [`📜 *A profecia da matilha*`, fill(pick(ORACLE.prophecy, rng), { b: who, feat: pick(ORACLE.feats, rng) })] },
  superpoder: { emoji: '🦸', title: 'SUPERPODER', about: 'Sortear um poder sobrenatural', kind: 'daily', pools: ['uivo', 'corrida'], aliases: ['poderes'],
    build: (rng, who) => [`🦸 ${who} despertou um poder:`, `⚡ *${pick(ORACLE.powers, rng)}*`, `_${pick(ORACLE.powerSides, rng)}_`] },
  elemento: { emoji: '🌀', title: 'AFINIDADE ELEMENTAL', about: 'Sortear uma afinidade elemental', kind: 'daily', pools: ['neve', 'uivo'], aliases: ['elementos'],
    build: (rng, who) => { const item = pick(ORACLE.elements, rng); return [`${item.emoji} ${who} tem afinidade com *${item.name}*`, `_${item.trait}_`]; } },
  classe: { emoji: '🛡️', title: 'CLASSE DE RPG', about: 'Sortear uma classe de RPG', kind: 'daily', pools: ['matilha', 'corrida'], aliases: ['classerpg'],
    build: (rng, who) => { const item = pick(ORACLE.classes, rng); return [`${item.emoji} ${who} é: *${item.name}*`, `_${item.trait}_`, `📊 *Nível:* ${between(1, 99, rng)} • *Força:* ${between(1, 20, rng)} • *Sabedoria:* ${between(1, 20, rng)}`]; } },
  animal: { emoji: '🦉', title: 'ANIMAL SIMBÓLICO', about: 'Sortear um animal simbólico', kind: 'daily', pools: ['retrato', 'filhotes'], aliases: ['animalsimbolico'],
    build: (rng, who) => { const item = pick(ORACLE.animals, rng); return [`${item.emoji} O animal simbólico de ${who} é: *${item.name}*`, `_${item.trait}_`]; } },
  espiritolobo: { emoji: '🐺', title: 'ESPÍRITO-LOBO', about: 'Sortear um tipo de lobo espiritual', kind: 'daily', pools: ['uivo', 'retrato', 'matilha'], aliases: ['lobo-espirito', 'lobospirito'],
    build: (rng, who) => { const item = pick(ORACLE.wolfSpirits, rng); return [`${item.emoji} O espírito-lobo de ${who} é o *${item.name}*`, `_${item.trait}_`]; } },
  reencarnacao: { emoji: '♾️', title: 'REENCARNAÇÃO', about: 'Sortear uma identidade fictícia de outra vida', kind: 'daily', pools: ['neve', 'olhar'], aliases: ['vidapassada'],
    build: (rng, who) => [`♾️ Em outra vida, ${who} foi ${pick(ORACLE.pastLives, rng)}.`, '_Reencarnação 100% inventada — só para rir!_'] },
  universoparalelo: { emoji: '🌌', title: 'UNIVERSO PARALELO', about: 'Gerar uma versão alternativa do participante', kind: 'daily', pools: ['neve', 'olhar'], aliases: ['paralelo'],
    build: (rng, who) => [`🌌 No universo paralelo, ${who} é ${pick(ORACLE.parallelJobs, rng)}, ${pick(ORACLE.parallelTraits, rng)}.`, `🐾 Companhia: ${pick(ORACLE.parallelPets, rng)}.`] },
  nomeanime: { emoji: '🍙', title: 'NOME DE PERSONAGEM', about: 'Gerar um nome de personagem de anime (original)', kind: 'daily', pools: ['uivo', 'olhar'], aliases: ['nomedeanime'],
    build: (rng, who) => [`🍙 O personagem de ${who} se chama:`, `✨ *${pick(ORACLE.animeFirst, rng)} ${pick(ORACLE.animeLast, rng)}*, ${pick(ORACLE.animeEpithet, rng)}`, '_Nome inventado: nenhum personagem real foi usado._'] },
  nomelobo: { emoji: '🐾', title: 'NOME DE LOBO', about: 'Gerar um nome personalizado de lobo', kind: 'daily', pools: ['retrato', 'matilha'], aliases: ['nomedolobo'],
    build: (rng, who) => [`🐾 O nome de lobo de ${who} é:`, `🐺 *${pick(ORACLE.wolfNameFirst, rng)} ${pick(ORACLE.wolfNameLast, rng)}*`] },
  titulo: { emoji: '👑', title: 'TÍTULO FICTÍCIO', about: 'Conceder um título fictício (use "titulo usar ID" para o título da loja)', kind: 'daily', pools: ['uivo', 'matilha'], aliases: [],
    build: (rng, who) => [`👑 Por decreto da alcateia, ${who} recebe o título de:`, `🏅 *${pick(ORACLE.titles, rng)}*`, '_Título de brincadeira — não vale na loja._'],
    extend: ctx => fold((ctx.args || [])[0]) !== 'usar' },
  destino: { emoji: '🧭', title: 'DESTINO', about: 'Sortear um destino imaginário', kind: 'daily', pools: ['neve', 'olhar'], aliases: ['meudestino'],
    build: (rng, who) => [`🧭 O destino de ${who}:`, `🌠 ${pick(ORACLE.destinies, rng)}`] },
};

function definition(name, spec) {
  return {
    name, aliases: spec.aliases, group: 'previsoes', feature: 'previsoes', emoji: spec.emoji, description: spec.about, usage: spec.self ? `!${name}` : `!${name} [@usuário]`, groupOnly: true, extend: spec.extend,
    async run(fun, sock, ctx, me) {
      const target = spec.self ? { ...me, self: true } : fun.identity.target(sock, ctx, { selfDefault: true });
      if (!target.self) fun.guard.aim(ctx.jid, target.key);
      const day = dayOf(fun.now()), rng = spec.kind === 'daily' ? seeded(`${name}|${ctx.jid}|${target.key}|${day}`) : fun.random;
      return fun.say(sock, ctx, { title: `${spec.emoji} ${spec.title}`, sections: [...spec.build(rng, handle(target.jid), day), spec.kind === 'daily' ? '_Resultado do dia — fictício e só de diversão._' : '_Só diversão — nada disso é real._'], mentions: [target.jid], pool: spec.pools });
    },
  };
}

const oracleDefinition = {
  name: 'oraculo', aliases: ['bolacristal'], group: 'previsoes', feature: 'previsoes', emoji: '🔮', description: 'Fazer uma pergunta e receber uma resposta simbólica', usage: '!oraculo [sua pergunta]', groupOnly: false,
  async run(fun, sock, ctx) {
    const question = clean((ctx.args || []).join(' '), 120);
    if (question.length < 3) fail('FUN_USAGE', `Faça uma pergunta ao oráculo: ${fun.prefix()}oraculo vou me dar bem hoje?`);
    const reply = pick(ORACLE.oracle, fun.random);
    return fun.say(sock, ctx, { title: '🔮 ORÁCULO DA MATILHA', sections: [`❓ _${question}_`, `📜 *${reply.answer}*`, reply.tone, '_Resposta simbólica — decida com a cabeça e o coração!_'], pool: ['olhar', 'uivo'] });
  },
};

function definitions() {
  return [...Object.entries(SPECS).map(([name, spec]) => definition(name, spec)), oracleDefinition];
}

module.exports = { definitions, SPECS };
