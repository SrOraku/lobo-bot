'use strict';

const { METERS } = require('../texts/meters');
const { handle, mentionsOf, replyOf, SELF_WORDS, RANDOM_WORDS, fold } = require('../core/identity');
const { bar, tierOf, dayOf, clean } = require('../core/text');
const { seeded, pick } = require('../core/random');

const hourFormatter = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' });
const slotOf = at => `${dayOf(at)}-${Math.floor(Number(hourFormatter.format(at)) / 3)}`;

// The same person gets the same result for the same meter during the whole day,
// which also lets the rankings agree with the individual commands.
function scoreOf(chat, key, meterId, at) {
  const meter = METERS[meterId], when = meter.window === 'slot' ? slotOf(at) : dayOf(at);
  return Math.floor(seeded(`${meterId}|${chat}|${key}|${when}`)() * 101);
}

function chanceText(ctx) {
  const words = (ctx.args || []).filter(word => !word.startsWith('@') && !SELF_WORDS.has(fold(word)) && !RANDOM_WORDS.has(fold(word)));
  // "!chance @x de tirar 10" já traz o "de"; a frase pronta é "Chance de: tirar 10".
  return clean(words.join(' '), 60).replace(/^(?:de|do|da|para|pra|em)\s+/iu, '') || 'dar tudo certo hoje';
}

function meterDefinition(id, spec) {
  const isChance = spec.special === 'chance';
  return {
    name: id, aliases: spec.aliases || [], group: 'medidores', feature: 'medidores', emoji: spec.emoji, hidden: Boolean(spec.hidden),
    description: spec.about, usage: isChance ? '!chance [@usuário] [de fazer algo]' : `!${id} [@usuário]`, groupOnly: true,
    // `!memoria` is also an existing minigame: the meter only answers when somebody is marked.
    extend: id === 'memoria' ? ctx => mentionsOf(ctx.msg).length > 0 || Boolean(replyOf(ctx.msg)) : undefined,
    async run(fun, sock, ctx, me) {
      const target = fun.identity.target(sock, ctx, { selfDefault: true });
      if (!target.self) fun.guard.aim(ctx.jid, target.key);
      const text = isChance ? chanceText(ctx) : null;
      const percent = isChance
        ? Math.floor(seeded(`chance|${ctx.jid}|${target.key}|${text}|${dayOf(fun.now())}`)() * 101)
        : scoreOf(ctx.jid, target.key, id, fun.now());
      fun.store.bump(ctx.jid, me.key, 'medidores_usados');
      const sections = [
        `👤 *Participante:* ${handle(target.jid)}`,
        ...(isChance ? [`🎯 *Chance de:* ${text}`] : []),
        `📊 *Resultado:* ${percent}%\n${bar(percent)}`,
        `🏆 *Classificação:* ${spec.tiers[tierOf(percent)]}`,
        `💬 ${pick(spec.quips, fun.random)}`,
        '_Resultado fictício — apenas diversão._',
      ];
      return fun.say(sock, ctx, { title: `${spec.emoji} ${spec.title}`, sections, mentions: [target.jid], pool: spec.pools });
    },
  };
}

function definitions() {
  return Object.entries(METERS).filter(([, spec]) => !spec.hidden).map(([id, spec]) => meterDefinition(id, spec));
}

module.exports = { definitions, scoreOf, slotOf, chanceText };
