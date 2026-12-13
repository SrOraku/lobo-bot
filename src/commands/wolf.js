'use strict';
const db = require('../utils/database');
const { validateStrategy, calculateBattle, cleanJid, getNumber, sleep } = require('../utils/helpers');
const { mono, progress, command, numericText, card, block, flavor } = require('../ui/text');
const { moonEffects, applyBattleEffects } = require('../wolves/moon-phase');

const wolfHud = alive => `🐺 *Lobos vivos:* ${mono(`${alive}/100`)}\n${progress(alive, 100)}`;

const BATTLE_TIMEOUT = parseInt(process.env.BATTLE_TIMEOUT) || 60;
const CURE_COST = 200; // gold para curar todos os lobos

// ============================
// VER ESTRATÉGIA
// ============================
// Atalho: "!e 100 0 0" ou "!estrategia 40 30 30" mudam a estratégia sem escrever ataque/defesa/contra (ordem: ataque, defesa,
// contra-ataque). Só vale quando TODOS os argumentos são números (ou o formato com nomes): marcar alguém, que traz dígitos
// no número marcado, continua apenas mostrando a estratégia da pessoa.
const STRATEGY_USAGE = 'Informe as três posições da matilha (ataque, defesa e contra-ataque); a soma deve ser';
function isStrategyChange(args = []) {
  if (!args.length) return false;
  if (args.every(value => /^\d+$/.test(value))) return true;
  const text = args.join(' ').toLowerCase();
  return /ataque?:?\s*\d+/.test(text) && /defes[ao]:?\s*\d+/.test(text) && /contra(?:-?ataque)?:?\s*\d+/.test(text);
}

async function verEstrategia(sock, ctx) {
  if (isStrategyChange(ctx.args)) {
    // Números soltos só valem com exatamente três valores: "!e 40 30 30 10" não é aplicado em silêncio.
    if (ctx.args.every(value => /^\d+$/.test(value)) && ctx.args.length !== 3)
      return sock.sendMessage(ctx.jid, { text: `❌ *Ação Inválida!* _${STRATEGY_USAGE} ${mono(100)}._\n> 💡 *Use assim:* ${command('!e 40 30 30')} _(ataque, defesa, contra-ataque)_` }, { quoted: ctx.msg });
    return mudarEstrategia(sock, ctx);
  }
  const { jid, sender, pushName, msg } = ctx;
  let target = sender;
  let targetName = pushName;

  const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  if (mentioned) {
    target = cleanJid(mentioned);
    const targetUser = db.getUser(target);
    targetName = targetUser?.name || getNumber(target);
  }

  let strat = db.getStrategy(target);
  if (!strat) {
    db.upsertStrategy(target, 34, 33, 33);
    strat = db.getStrategy(target);
  }

  const winRate = strat.total_attacks > 0
    ? ((strat.total_victories / strat.total_attacks) * 100).toFixed(1)
    : '0.0';

  await sock.sendMessage(jid, {
    text: card('🐺 ESTRATÉGIA DE BATALHA', [
      `👤 *Guerreiro:* ${targetName}\n${wolfHud(strat.wolves_alive)}`,
      block('DISTRIBUIÇÃO', [
        `*Lobos da formação:* ${mono(100)}`,
        `🗡️ *Ataque:* ${mono(strat.attack)} lobos`,
        `🛡️ *Defesa:* ${mono(strat.defense)} lobos`,
        `🔄 *Contra-ataque:* ${mono(strat.counter)} lobos`,
      ]),
      block('HISTÓRICO', [
        `🏆 *Vitórias:* ${mono(strat.total_victories)}`,
        `⚔️ *Batalhas:* ${mono(strat.total_attacks)}`,
        `📈 *Win Rate:* ${mono(`${winRate}%`)}`,
      ]),
    ], { tip: `_Redistribua seus lobos (ataque, defesa, contra):_ ${command('!e 40 30 30')}` }),
    mentions: [target]
  }, { quoted: msg });
}

// ============================
// MUDAR ESTRATÉGIA
// ============================
async function mudarEstrategia(sock, ctx) {
  const { jid, sender, args, msg } = ctx;

  // Aceitar: !mudar estrategia ataque:40 defesa:30 contra:30
  // Ou só os números, na ordem ataque defesa contra: !mudar 40 30 30, !estrategia 40 30 30 ou !e 40 30 30
  const fullArgs = args.join(' ').toLowerCase();

  let attack, defense, counter;

  const atkMatch = fullArgs.match(/ataque?:?\s*(\d+)/);
  const defMatch = fullArgs.match(/defes[ao]:?\s*(\d+)/);
  const ctrMatch = fullArgs.match(/contra(?:-?ataque)?:?\s*(\d+)/);

  if (atkMatch && defMatch && ctrMatch) {
    attack = parseInt(atkMatch[1]);
    defense = parseInt(defMatch[1]);
    counter = parseInt(ctrMatch[1]);
  } else {
    // Tentar formato numérico simples: !estrategia 40 30 30
    const nums = fullArgs.match(/\d+/g);
    if (nums?.length >= 3) {
      attack = parseInt(nums[0]);
      defense = parseInt(nums[1]);
      counter = parseInt(nums[2]);
    }
  }

  if (attack === undefined || defense === undefined || counter === undefined) {
    return sock.sendMessage(jid, {
      text: `❌ *Ação Inválida!* _${STRATEGY_USAGE} ${mono(100)}._\n> 💡 *Use assim:* ${command('!e 40 30 30')} _ou_ ${command('!mudar estrategia ataque:40 defesa:30 contra:30')}`
    }, { quoted: msg });
  }

  const validation = validateStrategy(attack, defense, counter);
  if (!validation.valid) {
    return sock.sendMessage(jid, {
      text: `❌ *Estratégia inválida!* _${numericText(validation.error)}_\n> 💡 *Use assim:* ${command('!e 40 35 25')}`
    }, { quoted: msg });
  }

  db.upsertStrategy(sender, attack, defense, counter);

  const tactics = getTacticLabel(attack, defense, counter);

  await sock.sendMessage(jid, {
    text: card('⚙️ ESTRATÉGIA ATUALIZADA', [
      '✅ _Sua matilha foi reorganizada para a próxima batalha._',
      `🗡️ *Ataque:* ${mono(attack)} lobos`,
      `🛡️ *Defesa:* ${mono(defense)} lobos`,
      `🔄 *Contra-ataque:* ${mono(counter)} lobos`,
      `🎯 *Estilo:* ${tactics}`,
    ], { tip: '_Estratégia pronta. Uuuuuuwooooo! 🐺_' })
  }, { quoted: msg });
}

function getTacticLabel(atk, def, ctr) {
  if (atk >= 60) return '⚔️ Agressivo Total - Tudo ou Nada!';
  if (def >= 60) return '🛡️ Muralha de Ferro - Impenetrável!';
  if (ctr >= 50) return '🔄 Mestre do Contra-Ataque - Letal!';
  if (atk >= 40 && def >= 30) return '⚡ Guerreiro Equilibrado';
  if (atk >= 40 && ctr >= 30) return '🌀 Lupus Viper - Veneno e Garra';
  if (def >= 40 && ctr >= 30) return '🧱 Bastião da Matilha';
  return '🐺 Estratégia Personalizada';
}

// ============================
// ATACAR
// ============================
const activeBattles = new Set();
const ghostPrize = () => { const { PRIZE } = ghostOf(); return PRIZE.min + Math.floor(Math.random() * PRIZE.spread); };
const winnerOf = (result, attacker, defender) => result.winner === 'attacker' ? attacker : result.winner === 'defender' ? defender : null;

// Quem é o alvo: menção real (qualquer tipo de mensagem) > resposta a uma mensagem > número digitado de alguém já conhecido.
function resolveOpponent(sock, ctx) {
  const { mentionsOf, replyOf, botJids } = require('../fun/core/identity');
  const bots = botJids(sock), self = cleanJid(ctx.sender);
  const usable = jid => jid && !bots.includes(jid);
  const mentions = mentionsOf(ctx.msg).filter(usable);
  const fromMention = mentions.find(jid => jid !== self) || mentions[0];
  if (fromMention) return fromMention;
  const replied = replyOf(ctx.msg);
  if (usable(replied)) return replied;
  for (const word of ctx.args || []) {
    const digits = String(word).replace(/^@/, '').replace(/^\+/, '');
    if (!/^\d{8,15}$/.test(digits)) continue;
    const phone = `${digits}@s.whatsapp.net`;
    const known = db.getUser(phone) || db.db.prepare('SELECT 1 FROM universal_wallet_aliases WHERE chat_jid=? AND (user_jid=? OR wallet_jid=?) LIMIT 1').get(require('../isolation/context').current() || ctx.jid, phone, phone);
    if (known) return phone;
  }
  return null;
}

// NPC antagonista do bot (Vladren Noctis, antes Grim): aparece no lugar do @ nas mensagens, porque não é uma conta de WhatsApp.
const ghostOf = () => require('../wolves/ghost-identity');
const tagOf = jid => ghostOf().isGhost(jid) ? `${ghostOf().EMOJI} ${ghostOf().NICK}` : `@${getNumber(jid)}`;
const realOnly = list => list.filter(jid => !ghostOf().isGhost(jid));

async function atacar(sock, ctx) {
  const { jid, sender, msg } = ctx;
  // Incursão automática do fantasma: nunca responde com avisos de erro; só o resultado da luta vai ao grupo.
  const raid = Boolean(ctx.ghostRaid);
  const refuse = content => raid ? null : sock.sendMessage(jid, content, { quoted: msg });
  if (!ctx.isGroup) {
    return refuse({ text: `❌ *Ação Inválida!* _Este comando só pode ser usado em grupos._` });
  }

  // O oponente pode ser marcado (@), indicado respondendo a uma mensagem dele ou digitado pelo número.
  // Sem ninguém indicado, o alvo padrão é o jogador-fantasma do bot.
  let defender = ctx.ghostTarget || resolveOpponent(sock, ctx);
  if (!defender && ghostOf().matchNick((ctx.args || []).join(' '))) defender = ghostOf().JID;
  if (!defender && !(ctx.args || []).length) defender = ghostOf().JID;
  if (!defender) {
    return refuse({
      text: `❌ *Ação Inválida!* _Marque seu oponente, responda a uma mensagem dele ou envie o número._\n> 💡 *Use assim:* ${command('!atacar @usuário')} _ou só_ ${command('!atacar')} _para enfrentar o vampiro_ *${ghostOf().NICK}*.`
    });
  }
  const battleChat = require('../isolation/context').current() || jid;
  const event = raid && ctx.ghostRaidAt != null ? 'ghost-raid:' + ctx.ghostRaidAt
    : msg?.key?.id && `battle:${sender}:${msg.key.id}`;
  const duplicate = () => refuse({ text: '🐺 Este combate já foi contabilizado.' });
  if (event && db.db.prepare('SELECT 1 FROM economy_operations WHERE chat_jid=? AND event_id=?').get(battleChat, event)) return duplicate();
  if (ghostOf().isGhost(defender)) require('../wolves/ghost').prepare();

  if (defender === cleanJid(sender) || require('../services/universal-currency').sameWallet(db, jid, sender, defender)) {
    return refuse({
      text: `❌ *Ação Inválida!* _Lobo, escolha outro oponente; você não pode atacar a si mesmo._`
    });
  }

  if (require('../services/economy').economy().activeEffect(defender,'shield'))
    return refuse({text:'⏳ *Aguarde um instante!* _Este participante está protegido por um escudo ativo._'});

  // Anti-cooldown de batalha (30s entre batalhas)
  const persisted=db.db.prepare('SELECT expires_at FROM persistent_cooldowns WHERE chat_jid=? AND user_jid=? AND action=?').get(battleChat,sender,'battle');
  const lastBattle = persisted?.expires_at > Date.now() ? persisted.expires_at-BATTLE_TIMEOUT*1000 : null;
  if (lastBattle) {
    const remaining = Math.ceil((BATTLE_TIMEOUT - (Date.now() - lastBattle) / 1000));
    if (remaining > 0) {
      return refuse({
        text: `⏳ *Aguarde um instante!* _Seus lobos estão descansando; novo ataque em ${mono(`${remaining}s`)}._`
      });
    }
  }

  // Checar se já está em batalha
  if (activeBattles.has(jid+':'+sender)) {
    return refuse({
      text: `⏳ *Aguarde um instante!* _Você já está em uma batalha._`
    });
  }

  // Garantir estratégias
  let atkStrat = db.getStrategy(sender);
  if (!atkStrat) { db.upsertStrategy(sender, 34, 33, 33); atkStrat = db.getStrategy(sender); }

  let defStrat = db.getStrategy(defender);
  if (!defStrat) { db.upsertStrategy(defender, 34, 33, 33); defStrat = db.getStrategy(defender); }

  // Checar lobos vivos
  if (atkStrat.wolves_alive <= 0) {
    return refuse({
      text: `💀 *Matilha sem lobos vivos!* _Recupere sua formação antes de lutar._\n💰 *Custo:* ${mono(`${CURE_COST} WoK coin`)}\n> ▸ ${command('!curarlobos')}`
    });
  }
  if (defStrat.wolves_alive <= 0) {
    return refuse({
      text: `💀 *Oponente indisponível:* ${tagOf(defender)}\n_Esse participante não tem lobos vivos; escolha outro oponente._`,
      mentions: realOnly([defender])
    });
  }

  const defUser = db.getUser(defender);
  const defName = defUser?.name || getNumber(defender);

  activeBattles.add(jid+':'+sender);
  activeBattles.add(jid+':'+defender);
  try {

  // Anunciar batalha (na incursão do fantasma só o resultado vai ao grupo, para não lotar a conversa)
  if (!raid) {
    await sock.sendMessage(jid, {
      text: card('⚔️ BATALHA INICIADA', [
        `🗡️ *Atacante:* ${tagOf(sender)}`,
        `🛡️ *Defensor:* ${tagOf(defender)}`,
        '_A lua cheia guia as matilhas. Que a batalha comece! 🐺_',
      ], { tip: '_Aguarde o resultado da batalha._' }),
      mentions: realOnly([sender, defender])
    });

    await sleep(2000);
  }

  // Read fresh strategies after the announcement; mutate all results atomically.
  let result, goldPrize=0, lossLine='', totemActivated=false, reborn=false;
  const ghostFight = ghostOf().isGhost(sender) || ghostOf().isGhost(defender);
  const settled = db.db.transaction(()=>{
  if (event && !db.db.prepare('INSERT OR IGNORE INTO economy_operations(chat_jid,event_id,kind,created_at) VALUES(?,?,?,?)')
    .run(battleChat, event, 'wolf_battle', Date.now()).changes) return false;
  db.db.prepare('INSERT INTO users(jid,name) VALUES (?,?) ON CONFLICT(jid) DO NOTHING').run(defender,defName);
  atkStrat=db.getStrategy(sender);defStrat=db.getStrategy(defender);
  const econSvc = require('../services/economy').economy();
  if(econSvc.activeEffect(defender,'shield')) throw Error('O defensor está protegido por escudo.');

  // Fases da lua e itens de batalha
  const moon = moonEffects();
  const atkPowerRow = econSvc.activeEffect(sender, 'battle_power');
  const defArmorRow = econSvc.activeEffect(defender, 'battle_armor');
  const atkPower = atkPowerRow ? (atkPowerRow.multiplier || 1.0) : 1.0;
  const defArmor = defArmorRow ? (defArmorRow.multiplier || 0.7) : 1.0;

  const baseResult = calculateBattle(
    { strategy: atkStrat, wolves: atkStrat.wolves_alive },
    { strategy: defStrat, wolves: defStrat.wolves_alive }
  );
  result = applyBattleEffects(baseResult, {
    attackerWolves: atkStrat.wolves_alive,
    defenderWolves: defStrat.wolves_alive,
    moon, atkPower, defArmor,
  });

  // Totem da Ressurreição: se atacante chegar a 0 lobos, restaura 25 (1 uso)
  if (result.atkWolvesAfter <= 0) {
    const totemRow = db.db.prepare('SELECT expires_at FROM user_effects WHERE chat_jid=? AND user_jid=? AND type=? AND expires_at>?').get(battleChat, sender, 'battle_totem', Date.now());
    if (totemRow) {
      db.db.prepare('DELETE FROM user_effects WHERE chat_jid=? AND user_jid=? AND type=?').run(battleChat, sender, 'battle_totem');
      result = { ...result, atkWolvesAfter: 25 };
      totemActivated = true;
    }
  }

  // O fantasma nunca fica fora de combate: renasce das sombras com parte da matilha.
  if (ghostFight) {
    const { REBORN_WOLVES } = ghostOf();
    if (ghostOf().isGhost(sender) && result.atkWolvesAfter <= 0) { result = { ...result, atkWolvesAfter: REBORN_WOLVES }; reborn = true; }
    if (ghostOf().isGhost(defender) && result.defWolvesAfter <= 0) { result = { ...result, defWolvesAfter: REBORN_WOLVES }; reborn = true; }
  }

  // Atualizar banco
  db.updateWolvesAlive(sender, result.atkWolvesAfter);
  db.updateWolvesAlive(defender, result.defWolvesAfter);
  db.incrementAttackStats(sender);

  const winner = winnerOf(result, sender, defender);
  if (winner) {
    const loser = winner === sender ? defender : sender;
    db.incrementVictoryStats(winner);
    db.updateBattleResult(winner, 1, 0);
    db.updateBattleResult(loser, 0, 1);
    if (!ghostOf().isGhost(winner)) {
      goldPrize = ghostFight ? ghostPrize() : winner === sender
        ? Math.floor(50 + Math.random() * 50) : Math.floor(30 + Math.random() * 30);
      db.addGold(winner, goldPrize);
      db.logGoldTransaction('battle', winner, goldPrize, 'Prêmio de batalha');
    }
    if (!ghostOf().isGhost(loser)) {
      const balance = db.getUser(loser).gold;
      const shield = econSvc.activeEffect(loser, 'economicShield');
      const penalty = ghostFight ? Math.min(50, Math.ceil(balance / 20)) : Math.floor(goldPrize / 2);
      const loss = shield ? 0 : Math.min(balance, penalty);
      if (loss > 0) {
        db.addGold(loser, -loss);
        db.logGoldTransaction(loser, 'battle', loss, 'Derrota em batalha');
      }
      lossLine = `💰 *Carteira de ${tagOf(loser)}:* ${mono(loss ? '-' + loss : '0')} WoK coin • saldo ${mono(balance - loss)}${shield ? ' 🛡️ escudo econômico' : ''}`;
    }
  }

  // Registrar batalha
  db.logBattle({
    attacker: sender, defender,
    atkBefore: atkStrat.wolves_alive, defBefore: defStrat.wolves_alive,
    atkAfter: result.atkWolvesAfter, defAfter: result.defWolvesAfter,
    result: result.winner, groupId: jid
  });

  db.db.prepare('INSERT INTO persistent_cooldowns VALUES (?,?,?,?) ON CONFLICT(chat_jid,user_jid,action) DO UPDATE SET expires_at=excluded.expires_at').run(battleChat,sender,'battle',Date.now()+BATTLE_TIMEOUT*1000);
  return true;
  })();
  if (!settled) return duplicate();

  const prizeLine = goldPrize ? `💰 *Prêmio:* ${mono(`+${goldPrize} WoK coin`)}` : '';
  const winnerText = result.winner === 'attacker'
    ? `🏆 *Vitória de ${tagOf(sender)}!*`
    : result.winner === 'defender'
    ? `🛡️ *Defesa vitoriosa de ${tagOf(defender)}!*`
    : `⚖️ *Empate!* _As duas matilhas se igualaram._`;

  const moonLabel = moonEffects().battleLabel;
  const battleExtras = [...(moonLabel ? [moonLabel] : []), ...(totemActivated ? ['🏺 Totem da Ressurreição ativado! Matilha restaurada com 25 lobos.'] : []), ...(reborn ? [`${ghostOf().EMOJI} *${ghostOf().NICK}* renasceu das sombras com ${mono(ghostOf().REBORN_WOLVES)} lobos.`] : [])];

  await sock.sendMessage(jid, {
    text: card(raid ? `${ghostOf().EMOJI} INCURSÃO DE VLADREN` : '⚔️ RESULTADO DA BATALHA', [
      `🗡️ *${tagOf(sender)}*\n${wolfHud(result.atkWolvesAfter)}\n*Perdas:* ${mono(`-${result.defDamage}`)} lobos`,
      `🛡️ *${tagOf(defender)}*\n${wolfHud(result.defWolvesAfter)}\n*Perdas:* ${mono(`-${result.atkDamage}`)} lobos`,
      block('RESULTADO', [winnerText, prizeLine, lossLine, flavor(result.winner === 'attacker' ? 'win' : 'loss'), ...battleExtras]),
    ], { tip: raid ? `_${ghostOf().NICK} ataca a cada 5 minutos. Revide com_ ${command('!atacar')} 🐺` : '_Uuuuuuwooooo! 🐺🌕_' }),
    mentions: realOnly([sender, defender])
  });
  } finally {
    activeBattles.delete(jid+':'+sender);
    activeBattles.delete(jid+':'+defender);
  }
}

// ============================
// MEUS LOBOS
// ============================
async function meusLobos(sock, ctx) {
  const { jid, sender, pushName, msg } = ctx;
  let strat = db.getStrategy(sender);
  if (!strat) {
    db.upsertStrategy(sender, 34, 33, 33);
    strat = db.getStrategy(sender);
  }

  const user = db.getUser(sender);
  const winRate = strat.total_attacks > 0
    ? ((strat.total_victories / strat.total_attacks) * 100).toFixed(1) : '0.0';

  await sock.sendMessage(jid, {
    text: card('🐺 MINHA MATILHA', [
      `👤 *${pushName}*\n${wolfHud(strat.wolves_alive)}`,
      block('ESTRATÉGIA', [
        `🗡️ *Ataque:* ${mono(strat.attack)} lobos`,
        `🛡️ *Defesa:* ${mono(strat.defense)} lobos`,
        `🔄 *Contra-ataque:* ${mono(strat.counter)} lobos`,
      ]),
      block('BATALHAS', [
        `🏆 *Vitórias:* ${mono(strat.total_victories)}`,
        `⚔️ *Total:* ${mono(strat.total_attacks)}`,
        `📈 *Win Rate:* ${mono(`${winRate}%`)}`,
        `💰 *WoK coin:* ${mono(user?.gold || 0)}`,
      ]),
    ], { tip: `_${strat.wolves_alive <= 0 ? '💀 Seus lobos estão mortos! Use !curarlobos' : strat.wolves_alive <= 30 ? '⚠️ Atenção! Poucos lobos restantes!' : '✅ Matilha pronta para batalha!'}_` })
  }, { quoted: msg });
}

// ============================
// RANK LOBOS
// ============================
async function rankLobos(sock, ctx) {
  const { jid, msg } = ctx;
  const top = db.topWolves();

  const lines = top.map((p, i) => {
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : mono(`${i + 1}º`);
    const name = p.name || getNumber(p.jid);
    const wr = p.total_attacks > 0 ? ((p.total_victories / p.total_attacks) * 100).toFixed(0) : 0;
    return `${medal} *${name}*\n🏆 ${mono(p.total_victories)} vitórias • 📈 ${mono(`${wr}%`)} WR`;
  }).join('\n');

  await sock.sendMessage(jid, {
    text: card('🌕 RANKING DE LOBOS', [
      `*Lobisomens:* ${mono(100)}`,
      lines || '📭 _Ainda não há batalhas registradas._',
    ], { tip: '_Quem vai dominar a matilha? 🐺_' })
  }, { quoted: msg });
}

// ============================
// CURAR LOBOS
// ============================
async function curarLobos(sock, ctx) {
  const { jid, sender, msg } = ctx;
  const user = db.getUser(sender);
  const strat = db.getStrategy(sender);

  if (!strat || strat.wolves_alive >= 100) {
    return sock.sendMessage(jid, {
      text: `✅ *Matilha completa!* _Seus ${mono(100)} lobos estão vivos; não é necessário curar._`
    }, { quoted: msg });
  }

  if ((user?.gold || 0) < CURE_COST) {
    return sock.sendMessage(jid, {
      text: `⏳ *Saldo insuficiente!*\n💰 *Custo:* ${mono(`${CURE_COST} WoK coin`)}\n*Sua carteira:* ${mono(`${user?.gold || 0} WoK coin`)}\n> _Receba a recompensa diária:_ ${command('!daily')}`
    }, { quoted: msg });
  }

  require('../services/economy').economy().buy(sender,{id:2,price:CURE_COST},msg.key?.id);

  await sock.sendMessage(jid, {
    text: card('✅ MATILHA CURADA', [
      `_Seus ${mono(100)} lobos voltaram à formação._`,
      `💰 *Custo:* ${mono(`-${CURE_COST} WoK coin`)}`,
      wolfHud(100),
    ], { tip: '_Uuuuuuwooooo! 🐺🌕_' })
  }, { quoted: msg });
}

// ============================
// RESETAR LOBOS (dono)
// ============================
async function resetarLobos(sock, ctx) {
  const { jid, sender, msg } = ctx;
  const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
  const target = mentioned ? cleanJid(mentioned) : sender;

  db.updateWolvesAlive(target, 100);
  db.upsertStrategy(target, 34, 33, 33);

  await sock.sendMessage(jid, {
    text: `✅ *Concluído!* _Lobos de @${getNumber(target)} restaurados para ${mono(100)}._`,
    mentions: [target]
  }, { quoted: msg });
}

// ============================
// INFO DO JOGO
// ============================
async function infoJogo(sock, ctx) {
  const { jid, msg } = ctx;
  await sock.sendMessage(jid, {
    text: card('🐺 GUIA DOS LOBOS', [
      block('COMO JOGAR', [
        `_Cada jogador possui ${mono(100)} lobos em ${mono(3)} posições._`,
        '🗡️ *Ataque* — _Avança sobre o inimigo._',
        '🛡️ *Defesa* — _Protege a matilha._',
        '🔄 *Contra-ataque* — _Responde à ofensiva._',
        `📐 *Regra:* _A soma das ${mono(3)} posições deve ser ${mono(100)}._`,
      ]),
      block('COMANDOS', [
        `▸ ${command('!e 40 30 30')}\n_Define sua estratégia (ataque, defesa, contra-ataque). Também vale_ ${command('!mudar estrategia ataque:X defesa:Y contra:Z')}.`,
        `▸ ${command('!atacar @usuário')}\n_Ataca outro jogador: marque a pessoa, responda a uma mensagem dela ou envie o número. Sem marcar ninguém, você enfrenta o vampiro_ *${ghostOf().NICK}* _(_${command('!fantasma')}_)._`,
        `▸ ${command('!lobos')} — _Ver sua matilha._`,
        `▸ ${command('!estrategia')} _ou_ ${command('!e')} — _Ver estratégia atual._`,
        `▸ ${command('!curarlobos')} _ou_ ${command('!c')} — _Curar lobos._\n*Custo:* ${mono(`${CURE_COST} WoK coin`)}`,
        `▸ ${command('!ranklobos')} — _Ranking de batalhas._`,
      ]),
      block('MECÂNICA', [
        '_Ataque contra a defesa inimiga._',
        '_O contra-ataque pode ferir o atacante._',
        '_Lobos sem vida não entram em batalha._',
        '_Vencer rende WoK coin._',
      ]),
    ], { tip: '_Que a lua cheia guie sua matilha! 🌕🐺_' })
  }, { quoted: msg });
}

// ============================
// FASE DA LUA
// ============================
async function fasesDaLua(sock, ctx) {
  const { jid, msg } = ctx;
  const moon = moonEffects();
  const effects = [];
  if (moon.attackMult !== 1.0) effects.push(`🗡️ Ataque ${moon.attackMult > 1 ? '+' : ''}${Math.round((moon.attackMult - 1) * 100)}%`);
  if (moon.counterMult !== 1.0) effects.push(`🔄 Contra-ataque +${Math.round((moon.counterMult - 1) * 100)}%`);
  if (moon.xpMult !== 1.0) effects.push(`⭐ XP de batalha +${Math.round((moon.xpMult - 1) * 100)}%`);
  if (!effects.length) effects.push('⚖️ Neutro — nenhum bônus de batalha ativo.');

  await sock.sendMessage(jid, {
    text: card(`${moon.emoji} FASE LUNAR`, [
      `${moon.emoji} *${moon.name}*\n_Ciclo: ${Math.round(moon.fraction * 100)}% completo._`,
      block('EFEITO ATIVO NAS BATALHAS', effects),
      block('EXPLICAÇÃO', [moon.description]),
      block('TODAS AS FASES', [
        '🌑 Lua Nova — XP de batalha +20%',
        '🌒 Quarto Crescente — ataque recebido −10%',
        '🌕 Lua Cheia — dano de ataque +20%',
        '🌘 Quarto Minguante — contra-ataque +15%',
      ]),
    ], { tip: `_A fase muda automaticamente. Use ${command('!atacar')} para sentir o efeito. 🐺_` })
  }, { quoted: msg });
}

module.exports = { verEstrategia, mudarEstrategia, atacar, resolveOpponent, meusLobos, rankLobos, curarLobos, resetarLobos, infoJogo, fasesDaLua };
