'use strict';
// Jogador-fantasma do bot (Grim): alvo padrão do !atacar, incursões de 5 em 5 minutos,
// fora dos rankings e visível em !perfil <nick>. Roda numa cópia temporária, com banco próprio.
process.env.LOBO_NO_ARENA_SWEEPER = '1';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');

const CHAT = '120363000000000777@g.us', OTHER_CHAT = '120363000000000778@g.us';
const ANA = '5511900000001@s.whatsapp.net', BETO = '5511900000002@s.whatsapp.net', CAIO = '5511900000003@s.whatsapp.net';
const BOT = '5543000000000:9@s.whatsapp.net';

function install(t) {
  const project = path.resolve(__dirname, '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-ghost-'));
  // O log assíncrono ainda escreve depois do teste: a limpeza fica para a saída do processo.
  process.once('exit', () => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(project, 'src'), path.join(root, 'src'), { recursive: true, filter: name => path.basename(name) !== 'assets' });
  for (const name of ['addons', 'node_modules', 'package.json']) fs.symlinkSync(path.join(project, name), path.join(root, name));
  const load = createRequire(path.join(root, 'package.json'));
  const sent = [];
  const sock = { user: { id: BOT }, sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return {}; } };
  const mods = {
    db: load('./src/utils/database'), context: load('./src/isolation/context'), wolf: load('./src/commands/wolf'),
    stats: load('./src/commands/stats'), gold: load('./src/commands/gold'), ghost: load('./src/wolves/ghost'),
    identity: load('./src/wolves/ghost-identity'), command: load('./src/commands/ghost'), registry: load('./src/core/commandRegistry'),
    commands: load('./src/handlers/commands'), economy: load('./src/services/economy'),
  };
  t.after(() => { mods.ghost.stop(); try { mods.db.db.close(); } catch { /* já fechado */ } });
  const inChat = (chat, fn) => mods.context.run(chat, fn);
  const msg = (text = '!x') => ({ key: { id: 'T' + Math.random().toString(36).slice(2) }, message: { conversation: text } });
  const ctx = (sender, args = [], extra = {}) => ({ jid: CHAT, sender, args, isGroup: true, msg: msg(), senderLevel: 0, ...extra });
  const text = () => sent.map(item => item.content.text || '').join('\n---\n');
  function player(jid, name, { wolves = 100, gold = 500, strategy = [34, 33, 33], chat = CHAT } = {}) {
    inChat(chat, () => {
      mods.db.upsertUser(jid, name);
      mods.db.db.prepare('UPDATE users SET gold=? WHERE jid=?').run(gold, jid);
      mods.db.upsertStrategy(jid, ...strategy);
      mods.db.updateWolvesAlive(jid, wolves);
    });
  }
  const active = (jid, chat = CHAT) => mods.db.db.prepare("INSERT INTO activity_log(jid,group_id,message_count,last_message) VALUES(?,?,5,datetime('now')) ON CONFLICT(jid,group_id) DO UPDATE SET last_message=datetime('now')").run(jid, chat);
  const resetCooldowns = () => mods.db.db.prepare('DELETE FROM persistent_cooldowns').run();
  return { ...mods, sock, sent, inChat, msg, ctx, text, player, active, resetCooldowns, clear: () => { sent.length = 0; } };
}

test('o fantasma tem nick curto e criativo e não é uma pessoa real', t => {
  const f = install(t), { identity } = f;
  assert.equal(identity.NICK, 'Grim');
  assert.ok(identity.NICK.length <= 5);
  assert.ok(/^9{14}@s\.whatsapp\.net$/.test(identity.JID), 'código +999 não existe: nunca colide com uma pessoa');
  for (const alias of ['grim', 'GRIM', 'Lob', 'fantasma', 'Lobo Fantasma', 'Fenrir', 'sombra']) assert.equal(identity.matchNick(alias), true, alias);
  for (const other of ['lobo', 'ana', '', 'grimaldo']) assert.equal(identity.matchNick(other), false, other);
  assert.equal(identity.isGhost(identity.JID), true);
  assert.equal(identity.isGhost(identity.JID.replace('@', ':3@')), true);
  assert.equal(identity.isGhost(ANA), false);
});

test('!atacar sem marcar ninguém ataca o fantasma', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA)));
  const text = f.text();
  assert.match(text, /BATALHA INICIADA/);
  assert.match(text, /👻 Grim/);
  assert.match(text, /RESULTADO DA BATALHA/);
  assert.doesNotMatch(text, /Marque seu oponente/);
  // o fantasma nunca é marcado como se fosse uma conta de WhatsApp
  for (const item of f.sent) assert.ok(!(item.content.mentions || []).includes(f.identity.JID));
  const log = f.inChat(CHAT, () => f.db.db.prepare('SELECT attacker,defender FROM battle_log').all());
  assert.deepEqual(log, [{ attacker: ANA, defender: f.identity.JID }]);
  const ghost = f.inChat(CHAT, () => f.db.getUser(f.identity.JID));
  assert.equal(ghost.name, 'Grim');
  assert.equal(ghost.rank, f.identity.TITLE);
});

test('!atacar com texto que não é ninguém continua pedindo o oponente, e "grim" chama o fantasma', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA, ['fulano'])));
  assert.match(f.text(), /Marque seu oponente/);
  assert.match(f.text(), /Grim/);
  f.clear();
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA, ['grim'])));
  assert.match(f.text(), /RESULTADO DA BATALHA/);
});

test('quem marca outra pessoa continua duelando com ela (o fantasma é só o padrão)', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.player(BETO, 'Beto');
  const mention = { key: { id: 'M1' }, message: { extendedTextMessage: { text: '!atacar @beto', contextInfo: { mentionedJid: [BETO] } } } };
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA, ['@5511900000002'], { msg: mention })));
  const log = f.inChat(CHAT, () => f.db.db.prepare('SELECT attacker,defender FROM battle_log').all());
  assert.deepEqual(log, [{ attacker: ANA, defender: BETO }]);
  assert.equal(f.inChat(CHAT, () => f.db.getUser(f.identity.JID)), undefined, 'sem uso, o fantasma nem precisa existir');
});

test('vencer Grim paga o prêmio pequeno; perder ao atacá-lo desconta no máximo 50 moedas', async t => {
  const f = install(t);
  f.player(ANA, 'Ana', { gold: 1000 });
  f.inChat(CHAT, () => { f.ghost.ensure(); f.db.updateWolvesAlive(f.identity.JID, 1); });
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA)));
  const gain = f.inChat(CHAT, () => f.db.getUser(ANA).gold) - 1000;
  assert.ok(gain >= f.identity.PRIZE.min && gain < f.identity.PRIZE.min + f.identity.PRIZE.spread, `prêmio ${gain}`);
  assert.match(f.text(), /Vitória de @5511900000001/);

  // Com um lobo contra a matilha inteira, Ana perde como atacante.
  f.resetCooldowns(); f.clear();
  f.inChat(CHAT, () => { f.db.updateWolvesAlive(f.identity.JID, 100); f.db.updateWolvesAlive(ANA, 1); });
  const before = f.inChat(CHAT, () => f.db.getUser(ANA).gold);
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA)));
  assert.match(f.text(), /Defesa vitoriosa de 👻 Grim/);
  assert.equal(f.inChat(CHAT, () => f.db.getUser(ANA).gold), before - 50);
  const loss = f.inChat(CHAT, () => f.db.db.prepare('SELECT amount FROM gold_transactions WHERE from_jid=?').all(ANA));
  assert.deepEqual(loss, [{ amount: 50 }]);
  assert.equal(f.inChat(CHAT, () => f.db.getUser(f.identity.JID).gold), 0);
  const paid = f.inChat(CHAT, () => f.db.db.prepare("SELECT COUNT(*) n FROM gold_transactions WHERE to_jid=?").get(f.identity.JID).n);
  assert.equal(paid, 0);
});

test('o fantasma renasce das sombras em vez de ficar sem lobos', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.inChat(CHAT, () => { f.ghost.ensure(); f.db.updateWolvesAlive(f.identity.JID, 0); });
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA)));
  assert.match(f.text(), /RESULTADO DA BATALHA/, 'luta normal mesmo com o fantasma zerado');
  assert.ok(f.inChat(CHAT, () => f.db.getStrategy(f.identity.JID).wolves_alive) > 0);

  f.resetCooldowns(); f.clear();
  f.inChat(CHAT, () => f.db.updateWolvesAlive(f.identity.JID, 1));
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA)));
  assert.match(f.text(), /renasceu das sombras/);
  assert.equal(f.inChat(CHAT, () => f.db.getStrategy(f.identity.JID).wolves_alive), f.identity.REBORN_WOLVES);
});

test('o fantasma não aparece nos rankings normais, mas aparece em !perfil nick', async t => {
  const f = install(t);
  f.player(ANA, 'Ana', { gold: 300 });
  f.inChat(CHAT, () => { f.ghost.ensure(); f.db.db.prepare('UPDATE users SET gold=99999,xp=999999,level=90 WHERE jid=?').run(f.identity.JID); f.db.db.prepare('UPDATE wolf_strategy SET total_victories=500,total_attacks=600 WHERE jid=?').run(f.identity.JID); });

  f.inChat(CHAT, () => {
    assert.equal(f.db.topLevel().some(row => row.jid === f.identity.JID), false);
    assert.equal(f.db.topGold().some(row => row.jid === f.identity.JID), false);
    assert.equal(f.db.topWolves().some(row => row.jid === f.identity.JID), false);
  });
  await f.inChat(CHAT, async () => {
    await f.wolf.rankLobos(f.sock, f.ctx(ANA));
    await f.stats.rankGeral(f.sock, f.ctx(ANA));
    await f.gold.rankGold(f.sock, f.ctx(ANA));
  });
  assert.doesNotMatch(f.text(), /Grim/);
  assert.match(f.text(), /Ana/);

  for (const nick of ['grim', 'GRIM', 'Lob', 'fantasma']) {
    f.clear();
    await f.inChat(CHAT, () => f.stats.perfil(f.sock, f.ctx(ANA, [nick])));
    const card = f.text();
    assert.match(card, /FICHA DO FANTASMA/, nick);
    assert.match(card, /Grim/);
    assert.match(card, /fora dos rankings/);
    assert.deepEqual(f.sent[0].content.mentions || [], [], 'sem marcação falsa');
  }
});

test('!perfil nick também acha jogadores comuns e avisa quando o nick não existe', async t => {
  const f = install(t);
  f.player(ANA, 'Ana Lua');
  f.player(BETO, 'Beto');
  await f.inChat(CHAT, () => f.stats.perfil(f.sock, f.ctx(BETO, ['ana', 'lua'])));
  assert.match(f.text(), /FICHA DO GUERREIRO/);
  assert.match(f.text(), /Ana Lua/);
  f.clear();
  await f.inChat(CHAT, () => f.stats.perfil(f.sock, f.ctx(BETO, ['Be'])));
  assert.match(f.text(), /Nenhum lobo com o nick/, 'prefixo curto demais não adivinha ninguém');
  f.clear();
  await f.inChat(CHAT, () => f.stats.perfil(f.sock, f.ctx(BETO, ['nickinexistente'])));
  assert.match(f.text(), /Nenhum lobo com o nick/);
  f.clear();
  await f.inChat(CHAT, () => f.stats.perfil(f.sock, f.ctx(BETO)));
  assert.match(f.text(), /Beto/, 'sem argumento continua mostrando o próprio perfil');
});

test('incursão: o fantasma ataca alguém ativo, com um único aviso no grupo', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.player(BETO, 'Beto', { wolves: 5 });                 // caído demais: poupado
  f.player(CAIO, 'Caio');                                // sem atividade recente: ignorado
  f.active(ANA); f.active(BETO);
  const result = await f.ghost.raid(f.sock, CHAT, { now: 1_000_000 });
  assert.deepEqual(result, { ok: true, target: ANA });
  assert.equal(f.sent.length, 1, 'só o resultado: sem aviso de início nem erros');
  assert.match(f.text(), /INCURSÃO DO FANTASMA/);
  assert.match(f.text(), /👻 Grim/);
  assert.deepEqual(f.sent[0].content.mentions, [ANA]);
  assert.equal(f.sent[0].options?.quoted, undefined, 'nada de citar mensagem inexistente');
  const log = f.inChat(CHAT, () => f.db.db.prepare('SELECT attacker,defender FROM battle_log').all());
  assert.deepEqual(log, [{ attacker: f.identity.JID, defender: ANA }]);
  assert.equal(f.ghost.status(CHAT).raids, 1);

  // dentro dos 5 minutos não ataca de novo; depois disso ataca
  assert.deepEqual(await f.ghost.raid(f.sock, CHAT, { now: 1_000_000 + 60_000 }), { ok: false, reason: 'cedo' });
  f.resetCooldowns();
  const again = await f.ghost.raid(f.sock, CHAT, { now: 1_000_000 + 5 * 60_000 });
  assert.equal(again.ok, true);
  assert.equal(f.ghost.status(CHAT).raids, 2);
});

test('incursão respeita escudo, grupo desligado e falta de alvo', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.active(ANA);
  const { economy } = f;
  const shield = Date.now() + 3_600_000;
  f.db.db.prepare('INSERT INTO user_effects(chat_jid,user_jid,type,multiplier,started_at,expires_at) VALUES(?,?,?,?,?,?)').run(CHAT, ANA, 'shield', 1, Date.now(), shield);
  assert.ok(f.inChat(CHAT, () => economy.economy().activeEffect(ANA, 'shield')), 'escudo ativo');
  assert.deepEqual(await f.ghost.raid(f.sock, CHAT, { now: 5_000_000 }), { ok: false, reason: 'sem-alvo' });
  assert.equal(f.sent.length, 0);

  f.db.db.prepare('DELETE FROM user_effects').run();
  f.inChat(CHAT, () => f.ghost.setEnabled(CHAT, false, ANA));
  assert.deepEqual(await f.ghost.raid(f.sock, CHAT, { now: 5_000_000 }), { ok: false, reason: 'desligado' });
  f.inChat(CHAT, () => f.ghost.setEnabled(CHAT, true, ANA));
  assert.equal((await f.ghost.raid(f.sock, CHAT, { now: 5_000_000 })).ok, true);
});

test('perder ao defender uma incursão de Grim desconta 5% do saldo neste grupo', async t => {
  const f = install(t);
  f.player(ANA, 'Ana', { gold: 801, wolves: f.ghost.MIN_TARGET_WOLVES });
  f.player(ANA, 'Ana', { gold: 100, chat: OTHER_CHAT });
  f.active(ANA);
  f.inChat(CHAT, () => { f.ghost.ensure(); f.db.updateWolvesAlive(f.identity.JID, 100); });
  const result = await f.ghost.raid(f.sock, CHAT, { now: 9_000_000 });
  assert.equal(result.ok, true);
  assert.equal(f.inChat(CHAT, () => f.db.getUser(ANA).gold), 760);
  assert.equal(f.inChat(OTHER_CHAT, () => f.db.getUser(ANA).gold), 100);
  assert.equal(f.inChat(CHAT, () => f.db.getUser(f.identity.JID).gold), 0, 'o fantasma não acumula carteira');
});

test('em duelos PvP quem perde como atacante ou defensor paga metade do prêmio uma vez', async t => {
  const f = install(t);
  for (const attackerWins of [true, false]) {
    f.resetCooldowns();
    f.player(ANA, 'Ana', { wolves: attackerWins ? 100 : 1, gold: 500 });
    f.player(BETO, 'Beto', { wolves: attackerWins ? 1 : 100, gold: 500 });
    const winner = attackerWins ? ANA : BETO, loser = attackerWins ? BETO : ANA;
    const msg = f.msg('!atacar');
    const battle = () => f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA, [BETO.split('@')[0]], { msg })));
    const wallet = jid => f.inChat(CHAT, () => f.db.getUser(jid).gold);
    const historyCount = () => f.inChat(CHAT, () => f.db.db.prepare('SELECT COUNT(*) AS n FROM battle_log').get().n);
    const before = historyCount();
    await battle();
    const prize = wallet(winner) - 500;
    assert.ok(attackerWins ? prize >= 50 && prize < 100 : prize >= 30 && prize < 60);
    const afterLoss = 500 - Math.floor(prize / 2);
    assert.equal(wallet(loser), afterLoss);
    assert.equal(historyCount(), before + 1);

    // Reentrega mesmo após expirar o cooldown e recuperar os lobos.
    f.resetCooldowns();
    f.inChat(CHAT, () => f.db.updateWolvesAlive(loser, 1));
    await battle();
    assert.equal(wallet(winner), 500 + prize);
    assert.equal(wallet(loser), afterLoss);
    assert.equal(historyCount(), before + 1);
  }
});

test('derrotas contra Grim respeitam carteira vazia e escudo econômico ativo', async t => {
  const f = install(t);
  f.active(ANA);
  for (const gold of [0, 400]) {
    f.player(ANA, 'Ana', { wolves: f.ghost.MIN_TARGET_WOLVES, gold });
    if (gold) f.db.db.prepare('INSERT INTO user_effects VALUES(?,?,?,?,?,?)').run(CHAT, ANA, 'economicShield', 1, Date.now(), Date.now() + 60_000);
    f.resetCooldowns();
    f.inChat(CHAT, () => { f.ghost.ensure(); f.db.updateWolvesAlive(f.identity.JID, 100); });
    assert.equal((await f.ghost.raid(f.sock, CHAT, { now: 10_000_000 + gold * 1000 })).ok, true);
    assert.equal(f.inChat(CHAT, () => f.db.getUser(ANA).gold), gold);
    assert.deepEqual(f.inChat(CHAT, () => f.db.db.prepare('SELECT amount FROM gold_transactions WHERE from_jid=?').all(ANA)), []);
  }
});

test('cada grupo tem o seu próprio fantasma (isolamento por grupo)', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.player(BETO, 'Beto', { chat: OTHER_CHAT });
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA)));
  // A batalha pode terminar em empate (sem vencedor): então nenhum contador do fantasma sobe. O que vale em
  // qualquer desfecho é o registro da batalha e a existência do fantasma neste grupo.
  const fought = f.inChat(CHAT, () => f.db.db.prepare('SELECT COUNT(*) n FROM battle_log WHERE defender=? AND group_id=?').get(f.identity.JID, CHAT).n);
  assert.equal(fought, 1, 'a batalha foi registrada neste grupo');
  assert.ok(f.inChat(CHAT, () => f.db.getUser(f.identity.JID)), 'o fantasma existe neste grupo');
  assert.equal(f.inChat(OTHER_CHAT, () => f.db.getUser(f.identity.JID)), undefined, 'o outro grupo não foi tocado');
  await f.inChat(OTHER_CHAT, () => f.stats.perfil(f.sock, f.ctx(BETO, ['grim'], { jid: OTHER_CHAT })));
  const b = f.inChat(OTHER_CHAT, () => f.db.getStrategy(f.identity.JID));
  assert.equal(b.wolves_alive, 100);
  assert.equal(b.total_attacks, 0);
});

test('!fantasma mostra o status e só admin liga/desliga as incursões', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.commands.loadAllCommands?.();
  assert.ok(f.registry.registry.has('fantasma'), 'comando registrado');
  assert.equal(f.registry.registry.get('fantasma').category, 'lobo');

  await f.inChat(CHAT, () => f.command.fantasma(f.sock, f.ctx(ANA)));
  assert.match(f.text(), /O FANTASMA DO BOT/);
  assert.match(f.text(), /!atacar/);
  f.clear();
  await f.inChat(CHAT, () => f.command.fantasma(f.sock, f.ctx(ANA, ['off'])));
  assert.match(f.text(), /Só administradores/);
  assert.equal(f.inChat(CHAT, () => f.ghost.isEnabled(CHAT)), true);
  f.clear();
  await f.inChat(CHAT, () => f.command.fantasma(f.sock, f.ctx(ANA, ['off'], { senderLevel: 1 })));
  assert.match(f.text(), /foi dormir/);
  assert.equal(f.inChat(CHAT, () => f.ghost.isEnabled(CHAT)), false);
  assert.equal(f.inChat(OTHER_CHAT, () => f.ghost.isEnabled(OTHER_CHAT)), true, 'só este grupo foi desligado');
  f.clear();
  await f.inChat(CHAT, () => f.command.fantasma(f.sock, f.ctx(ANA, ['ligar'], { senderLevel: 1 })));
  assert.match(f.text(), /acordou/);
  assert.equal(f.inChat(CHAT, () => f.ghost.isEnabled(CHAT)), true);
});

test('o varredor só vigia grupos ativos, ataca por grupo e não liga em teste', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.active(ANA);
  const now = 50_000_000;
  f.ghost.watch(f.sock, CHAT, now);
  f.ghost.watch(f.sock, '5511900000001@s.whatsapp.net', now);   // privado: ignorado
  const done = await f.ghost.tick(now + 1_000);
  assert.deepEqual(done, [{ chat: CHAT, target: ANA }]);
  // grupo parado há mais de 30 minutos sai da vigilância
  f.resetCooldowns();
  assert.deepEqual(await f.ghost.tick(now + 40 * 60_000), []);
  assert.equal(f.sent.length, 1);
});

test('o ataque automático é de 5 em 5 minutos', t => {
  const f = install(t);
  assert.equal(f.identity.RAID_EVERY_MS, 5 * 60 * 1000);
  const source = fs.readFileSync(path.join(__dirname, '..', 'src/wolves/ghost.js'), 'utf8');
  assert.match(source, /setInterval\(.*RAID_EVERY_MS\)/s);
  assert.match(source, /unref/);
  assert.match(source, /LOBO_NO_ARENA_SWEEPER/);
  void f;
});
