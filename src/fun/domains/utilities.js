'use strict';

const { ORACLE, UTILITIES } = require('../texts/oracle');
const { fail } = require('../core/errors');
const { handle, contextOf, botJids, cleanJid } = require('../core/identity');
const { bar, clean, dayOf } = require('../core/text');
const { seeded, pick, between, shuffle } = require('../core/random');
const { inspect } = require('../../activations/message-rules');

const POLL_MAX = 8;

function sourceText(ctx) {
  const typed = clean((ctx.args || []).filter(word => !word.startsWith('@')).join(' '), 200);
  if (typed) return typed;
  const quoted = contextOf(ctx.msg).quotedMessage;
  return quoted ? clean(inspect(quoted).body, 200) : '';
}

const verdicts = ['Verdade lunar absoluta', 'Quase tudo verdade', 'Meia verdade (e meia lenda)', 'Papo de pescador', 'Teoria da conspiração do tio do churrasco', 'Ficção digna de filme'];
const sins = ['deixar o grupo no "visualizado"', 'furar fila de biscoito', 'dar spoiler de série', 'comer pizza com ketchup', 'dormir com o celular tocando', 'dizer "já estou chegando" ainda em casa', 'ouvir a mesma música 40 vezes', 'esquecer o aniversário de um amigo', 'mandar áudio de 6 minutos', 'responder "kkk" sem ter rido'];
const punishments = ['assistir a uma novela inteira sem pular', 'aguentar uma playlist de lobos desafinados por 1 hora', 'desembaraçar fones de ouvido eternamente', 'esperar o Wi-Fi voltar por 10 minutos', 'ouvir piada de tio em loop', 'comer só pão sem manteiga por um dia'];
const heavens = ['Jardim das Nuvens Fofas', 'Prado da Lua Cheia', 'Colina dos Uivos Felizes', 'Vale das Estrelas Quentinhas', 'Bosque do Descanso Eterno (com Wi-Fi)'];
const angels = ['Anjo Orvalho', 'Anjo Luar', 'Anjo Pelúcia', 'Anjo Brisa', 'Anjo Estrelinha', 'Anjo Biscoito'];
const blessings = ['Paz de espírito para o dia', 'Um cafuné celestial', 'Uma sombra boa no calor', 'Uma música certa na hora certa', 'Um sorriso inesperado'];
const fakeFirst = ['Luna', 'Théo', 'Aurora', 'Gael', 'Íris', 'Nico', 'Lara', 'Bento', 'Maya', 'Dante', 'Ayla', 'Caio', 'Nina', 'Ravi'];
const fakeLast = ['Lobato', 'Vale do Luar', 'Montenegro', 'da Neblina', 'Estrelado', 'Prado', 'Brisa', 'Floresta', 'Sombra Clara', 'Nevasca'];
const fakeJobs = ['Domador(a) de nuvens', 'Chef de sopas lunares', 'Detetive de meias perdidas', 'Piloto de balão de chá', 'Bibliotecário(a) de segredos', 'Guia de trilhas imaginárias', 'Mestre dos memes da floresta', 'Barista de poções'];
const fakeHobbies = ['colecionar uivos raros', 'treinar soneca olímpica', 'fotografar a lua em todas as fases', 'inventar receitas com biscoito', 'colecionar fones emaranhados', 'caçar patinhas de gato em fotos'];
const fakeFoods = ['pizza de luar', 'sopa de estrelas', 'bolo de nuvem', 'panqueca da alcateia', 'sorvete de neve', 'brigadeiro lunar'];
const fakeMottos = ['"Quem uiva último, uiva melhor."', '"Meu plano é não ter plano."', '"Se a lua pode, eu também posso."', '"Sorria: a matilha está olhando."', '"Hoje eu vou... deixar para amanhã."'];

async function frase(fun, sock, ctx) {
  return fun.say(sock, ctx, { title: '💬 FRASE DA MATILHA', sections: [`🐺 _${pick(UTILITIES.phrases, fun.random)}_`], pool: ['uivo', 'neve'] });
}

async function counsel(fun, sock, ctx) {
  const [reference, text] = pick(UTILITIES.counsel, fun.random);
  return fun.say(sock, ctx, { title: '📖 CONSELHO BÍBLICO', sections: [`📖 *${reference}*`, `_${text}_`, '_Paráfrase em linguagem atual — confira o texto completo na sua Bíblia._'], pool: ['neve', 'retrato'] });
}

async function drawMember(fun, sock, ctx, me) {
  const wanted = Math.min(3, Math.max(1, Number.parseInt((ctx.args || [])[0], 10) || 1));
  let candidates = [];
  try {
    const meta = await sock.groupMetadata(ctx.jid), bots = botJids(sock);
    candidates = (meta?.participants || []).map(item => fun.identity.person(ctx.jid, cleanJid(item.id))).filter(item => item.jid && !bots.includes(item.jid) && !fun.store.isBlocked(ctx.jid, item.key));
  } catch { candidates = fun.store.participants(ctx.jid); }
  if (!candidates.length) fail('FUN_NO_PARTICIPANTS', 'Não encontrei ninguém elegível para o sorteio agora.');
  const winners = shuffle(candidates, fun.random).slice(0, wanted);
  fun.store.bump(ctx.jid, me.key, 'sorteios_feitos');
  return fun.say(sock, ctx, { title: '🎉 SORTEIO DE MEMBRO', sections: [`🎲 _Entre ${candidates.length} participantes elegíveis..._`, winners.map(item => `🏆 ${handle(item.jid)}`).join('\n'), '_Sorteio recreativo, sem prêmios em dinheiro._'], mentions: winners.map(item => item.jid), pool: ['matilha', 'corrida'] });
}

async function detector(fun, sock, ctx) {
  const text = sourceText(ctx);
  if (!text) fail('FUN_USAGE', `Escreva algo ou responda a uma mensagem: ${fun.prefix()}detector o time vai ganhar hoje`);
  const percent = Math.floor(seeded(`detector|${ctx.jid}|${text}|${dayOf(fun.now())}`)() * 101);
  const verdict = verdicts[Math.min(verdicts.length - 1, Math.floor((100 - percent) / 17))];
  return fun.say(sock, ctx, { title: '🕵️ DETECTOR DE VERDADES', sections: [`💬 _"${text}"_`, `📊 *Nível de verdade lunar:* ${percent}%\n${bar(percent)}`, `⚖️ *Veredito:* ${verdict}`, '_Detector de brincadeira — não prova nada sobre ninguém!_'], pool: ['olhar'] });
}

async function poll(fun, sock, ctx) {
  const raw = (ctx.args || []).join(' '), parts = raw.split('|').map(item => clean(item, 80)).filter(Boolean);
  const [question, ...options] = parts.length >= 3 ? parts : [];
  if (!question || options.length < 2) fail('FUN_USAGE', `Use ${fun.prefix()}voto Pergunta | opção 1 | opção 2 (de 2 a ${POLL_MAX} opções).`);
  const values = [...new Set(options.map(option => option.slice(0, 60)))].slice(0, POLL_MAX);
  if (values.length < 2) fail('FUN_USAGE', 'As opções precisam ser diferentes entre si.');
  try {
    await sock.sendMessage(ctx.jid, { poll: { name: question.slice(0, 100), values, selectableCount: 1 } }, { quoted: ctx.msg });
  } catch {
    return fun.say(sock, ctx, { title: '🗳️ VOTAÇÃO', sections: [`❓ *${question}*`, values.map((value, index) => `▸ ${index + 1}. ${value}`).join('\n'), '_Votem respondendo com o número da opção!_'] });
  }
  return true;
}

async function heaven(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true });
  if (!target.self) fun.guard.aim(ctx.jid, target.key);
  const rng = seeded(`ceu|${ctx.jid}|${target.key}|${dayOf(fun.now())}`), goodness = between(40, 100, rng);
  return fun.say(sock, ctx, { title: '☁️ O CÉU DE HOJE', sections: [`👼 ${handle(target.jid)} foi avaliado(a) pelos anjos:`, `🏡 *Morada:* ${pick(heavens, rng)}\n🪽 *Anjo da guarda:* ${pick(angels, rng)} (fictício)`, `💛 *Bondade do dia:* ${goodness}%\n${bar(goodness)}`, `🎁 *Bênção:* ${pick(blessings, rng)}`, '_Brincadeira leve, sem relação com nenhuma religião._'], mentions: [target.jid], pool: ['neve', 'filhotes'] });
}

async function hell(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true });
  if (!target.self) fun.guard.aim(ctx.jid, target.key);
  const rng = seeded(`inferno|${ctx.jid}|${target.key}|${dayOf(fun.now())}`), heat = between(0, 100, rng);
  return fun.say(sock, ctx, { title: '🔥 O INFERNO DOS PEQUENOS PECADOS', sections: [`😈 O caldeirão de ${handle(target.jid)}:`, `🌡️ *Temperatura:* ${heat}%\n${bar(heat)}`, `📜 *Pecado do dia:* ${pick(sins, rng)}\n⛓️ *Castigo:* ${pick(punishments, rng)}`, '_Só pecadinhos bobos de brincadeira — ninguém vai para lugar nenhum!_'], mentions: [target.jid], pool: ['uivo', 'olhar'] });
}

async function fakeProfile(fun, sock, ctx) {
  const target = fun.identity.target(sock, ctx, { selfDefault: true });
  if (!target.self) fun.guard.aim(ctx.jid, target.key);
  const rng = seeded(`perfilfake|${ctx.jid}|${target.key}|${dayOf(fun.now())}`);
  const moon = between(18, 90, rng);
  return fun.say(sock, ctx, { title: '🪪 PERFIL FALSO', sections: ['🎭 _Perfil totalmente fictício_', `👤 *Dono(a):* ${handle(target.jid)}`, `📛 *Nome artístico:* ${pick(fakeFirst, rng)} ${pick(fakeLast, rng)}\n🌙 *Anos de lua:* ${moon}\n💼 *Profissão:* ${pick(fakeJobs, rng)}`, `🎯 *Hobby:* ${pick(fakeHobbies, rng)}\n🍽️ *Comida favorita:* ${pick(fakeFoods, rng)}\n🐺 *Espírito-lobo:* ${pick(ORACLE.wolfSpirits, rng).name}`, `💬 *Lema:* ${pick(fakeMottos, rng)}`, '_Perfil inventado para rir: nada aqui descreve a pessoa de verdade._'], mentions: [target.jid], pool: ['retrato', 'matilha'] });
}

function definitions() {
  const base = { group: 'brincadeiras', feature: 'brincadeiras' };
  return [
    { ...base, name: 'frase', aliases: ['fraselobo'], description: 'Enviar uma frase aleatória da matilha', usage: '!frase', run: frase },
    { ...base, name: 'sortearmembro', aliases: ['sortearpessoa'], description: 'Sortear um participante elegível do grupo', usage: '!sortearmembro [quantos]', groupOnly: true, run: drawMember },
    { ...base, name: 'detector', aliases: ['detectorverdade'], description: 'Detector de verdades de brincadeira (texto ou resposta)', usage: '!detector [frase]', run: detector },
    { ...base, name: 'voto', aliases: ['enquete', 'votacao'], description: 'Criar uma votação: !voto Pergunta | opção 1 | opção 2', usage: '!voto Pergunta | opção 1 | opção 2', groupOnly: true, run: poll },
    { ...base, name: 'conselhobiblico', aliases: ['conselho', 'versiculo'], description: 'Receber um conselho bíblico (paráfrase com referência)', usage: '!conselhobiblico', run: counsel },
    { ...base, name: 'ceu', aliases: ['ceudehoje'], description: 'Brincadeira temática: o céu de hoje', usage: '!ceu [@usuário]', groupOnly: true, run: heaven },
    { ...base, name: 'inferno', aliases: ['infernodehoje'], description: 'Brincadeira temática: pequenos pecados fictícios', usage: '!inferno [@usuário]', groupOnly: true, run: hell },
    { ...base, name: 'perfilfake', aliases: ['perfilfalso'], description: 'Gerar um perfil claramente fictício e humorístico', usage: '!perfilfake [@usuário]', groupOnly: true, run: fakeProfile },
  ];
}

module.exports = { definitions, sourceText };
