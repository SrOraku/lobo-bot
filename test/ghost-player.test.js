'use strict';
// Vladren Noctis (NPC antagonista do bot, antes Grim): alvo padrão do !atacar, incursões de 5 em 5 minutos,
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

// Cada teste roda numa cópia da pasta src (~4 MB), para ter módulos e banco próprios. Antes essas cópias só eram apagadas
// quando o processo terminava: o arquivo chegava a ~120 MB na pasta temporária e, em servidor com pouco espaço, os últimos
// testes falhavam com ENOSPC (atualização pelo WhatsApp recusada). Agora cada cópia é apagada ao fim do próprio teste; o que
// sobrar é apagado na saída do processo. A pasta logs fica até lá: o logger do bot abre os arquivos de log de forma
// assíncrona e, se a pasta sumisse antes, a abertura falharia depois do fim do teste (ENOENT). Ela tem poucos KB.
const leftovers = new Set();
function releaseCopy(root) {
  for (const name of fs.readdirSync(root)) {
    if (name === 'logs') continue;
    const target = path.join(root, name);
    // Os atalhos para addons, node_modules e package.json do projeto são só desligados; nunca se entra neles.
    if (fs.lstatSync(target).isSymbolicLink()) fs.unlinkSync(target);
    else fs.rmSync(target, { recursive: true, force: true });
  }
}
process.once('exit', () => { for (const dir of leftovers) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* melhor esforço */ } } });

function install(t) {
  const project = path.resolve(__dirname, '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-ghost-'));
  leftovers.add(root);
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
  t.after(() => {
    mods.ghost.stop();
    try { mods.db.db.close(); } catch { /* já fechado */ }
    try { releaseCopy(root); } catch { /* fica para a saída do processo */ }
  });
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

test('Vladren Noctis tem nome e título próprios, mantém os apelidos antigos e não é uma pessoa real', t => {
  const f = install(t), { identity } = f;
  assert.equal(identity.NICK, 'Vladren Noctis');
  assert.equal(identity.TITLE, '🦇 Soberano da Noite Eterna');
  assert.equal(identity.CLAN, 'Clã Sanguis Noctis');
  assert.ok(identity.NICK.length <= 20, 'o nome precisa caber nos cards de 26 colunas');
  assert.ok(/^9{14}@s\.whatsapp\.net$/.test(identity.JID), 'código +999 não existe: nunca colide com uma pessoa');
  for (const alias of ['vladren', 'Vladren Noctis', 'VLADREN', 'grim', 'GRIM', 'Lob', 'fantasma', 'Lobo Fantasma', 'Fenrir', 'sombra']) assert.equal(identity.matchNick(alias), true, alias);
  for (const other of ['lobo', 'ana', '', 'grimaldo', 'vladrenzinho', 'noctis']) assert.equal(identity.matchNick(other), false, other);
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
  assert.match(text, /🦇 Vladren Noctis/);
  assert.match(text, /RESULTADO DA BATALHA/);
  assert.doesNotMatch(text, /Marque seu oponente/);
  // o fantasma nunca é marcado como se fosse uma conta de WhatsApp
  for (const item of f.sent) assert.ok(!(item.content.mentions || []).includes(f.identity.JID));
  const log = f.inChat(CHAT, () => f.db.db.prepare('SELECT attacker,defender FROM battle_log').all());
  assert.deepEqual(log, [{ attacker: ANA, defender: f.identity.JID }]);
  const ghost = f.inChat(CHAT, () => f.db.getUser(f.identity.JID));
  assert.equal(ghost.name, 'Vladren Noctis');
  assert.equal(ghost.rank, f.identity.TITLE);
});

test('!atacar com texto que não é ninguém continua pedindo o oponente, e "grim" e "vladren" chamam o vampiro', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA, ['fulano'])));
  assert.match(f.text(), /Marque seu oponente/);
  assert.match(f.text(), /vampiro\* \*Vladren Noctis|vampiro_ \*Vladren Noctis/);
  f.clear();
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA, ['grim'])));
  assert.match(f.text(), /RESULTADO DA BATALHA/);
  f.clear(); f.resetCooldowns();
  await f.inChat(CHAT, () => f.wolf.atacar(f.sock, f.ctx(ANA, ['vladren'])));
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

test('vencer Vladren paga o prêmio pequeno; perder ao atacá-lo desconta no máximo 50 moedas', async t => {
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
  assert.match(f.text(), /Defesa vitoriosa de 🦇 Vladren Noctis/);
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
  assert.doesNotMatch(f.text(), /Grim|Vladren/);
  assert.match(f.text(), /Ana/);

  for (const nick of ['vladren', 'Vladren Noctis', 'grim', 'GRIM', 'Lob', 'fantasma']) {
    f.clear();
    await f.inChat(CHAT, () => f.stats.perfil(f.sock, f.ctx(ANA, [nick])));
    const card = f.text();
    assert.match(card, /FICHA DE VLADREN/, nick);
    assert.match(card, /Vladren Noctis/);
    assert.match(card, /Soberano da Noite Eterna/);
    assert.match(card, /NPC antagonista autônomo, líder do Clã Sanguis Noctis/);
    assert.match(card, /fora dos rankings/);
    assert.doesNotMatch(card, /Grim|👻|Lobo Fantasma/);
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
  assert.match(f.text(), /INCURSÃO DE VLADREN/);
  assert.match(f.text(), /🦇 Vladren Noctis/);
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

test('perder ao defender uma incursão de Vladren desconta 5% do saldo neste grupo', async t => {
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

test('derrotas contra Vladren respeitam carteira vazia e escudo econômico ativo', async t => {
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
  assert.match(f.text(), /VLADREN NOCTIS/);
  assert.match(f.text(), /Soberano da Noite Eterna/);
  assert.match(f.text(), /líder do Clã Sanguis Noctis/);
  assert.doesNotMatch(f.text(), /Grim|👻|FANTASMA DO BOT/);
  assert.match(f.text(), /!atacar/);
  for (const alias of ['grim', 'vladren']) assert.equal(f.registry.registry.get(alias)?.name, 'fantasma', 'apelidos do comando: ' + alias);
  f.clear();
  await f.inChat(CHAT, () => f.command.fantasma(f.sock, f.ctx(ANA, ['off'])));
  assert.match(f.text(), /Só administradores/);
  assert.equal(f.inChat(CHAT, () => f.ghost.isEnabled(CHAT)), true);
  f.clear();
  await f.inChat(CHAT, () => f.command.fantasma(f.sock, f.ctx(ANA, ['off'], { senderLevel: 1 })));
  assert.match(f.text(), /Vladren Noctis voltou ao seu descanso/);
  assert.equal(f.inChat(CHAT, () => f.ghost.isEnabled(CHAT)), false);
  assert.equal(f.inChat(OTHER_CHAT, () => f.ghost.isEnabled(OTHER_CHAT)), true, 'só este grupo foi desligado');
  f.clear();
  await f.inChat(CHAT, () => f.command.fantasma(f.sock, f.ctx(ANA, ['ligar'], { senderLevel: 1 })));
  assert.match(f.text(), /Vladren Noctis despertou/);
  assert.equal(f.inChat(CHAT, () => f.ghost.isEnabled(CHAT)), true);
});

test('!vampiro mostra a ficha de Vladren Noctis, igual à de !perfil vladren, e não perde o liga/desliga', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.player(BETO, 'Beto');
  f.commands.loadAllCommands?.();
  assert.equal(f.registry.registry.get('vampiro')?.name, 'fantasma', '!vampiro é apelido do comando já existente (nada duplicado)');
  const vampiro = (sender, args = [], extra = {}) => f.command.fantasma(f.sock, f.ctx(sender, args, { command: 'vampiro', ...extra }));

  // O fantasma ainda nem existe neste grupo: !vampiro o desperta do mesmo jeito que !perfil vladren faz.
  assert.equal(f.inChat(CHAT, () => f.db.getUser(f.identity.JID)), undefined);
  await f.inChat(CHAT, () => vampiro(ANA));
  const ficha = f.text();
  assert.match(ficha, /FICHA DE VLADREN/);
  assert.match(ficha, /Vladren Noctis/);
  assert.match(ficha, /Soberano da Noite Eterna/);
  assert.match(ficha, /NPC antagonista autônomo, líder do Clã Sanguis Noctis/);
  assert.match(ficha, /Ataque:\*? \S*40/);
  assert.doesNotMatch(ficha, /Grim|👻|Alcateia Sombria/);
  const { width } = require('../src/ui/text');
  for (const line of ficha.split('\n').filter(line => /^[╭╰├]/u.test(line))) assert.ok(width(line) <= 26, 'moldura larga demais: ' + line);

  f.clear();
  await f.inChat(CHAT, () => f.stats.perfil(f.sock, f.ctx(ANA, ['vladren'])));
  assert.equal(ficha, f.text(), '!vampiro e !perfil vladren mostram exatamente a mesma ficha');

  // Marcar alguém não troca a ficha: !vampiro é sempre sobre Vladren.
  f.clear();
  const marcado = f.msg();
  marcado.message = { extendedTextMessage: { text: '!vampiro @beto', contextInfo: { mentionedJid: [BETO] } } };
  await f.inChat(CHAT, () => vampiro(ANA, [], { msg: marcado }));
  assert.match(f.text(), /FICHA DE VLADREN/);
  assert.doesNotMatch(f.text(), /Beto/);

  // O mesmo comando continua com o liga/desliga só para admins.
  f.clear();
  await f.inChat(CHAT, () => vampiro(ANA, ['off']));
  assert.match(f.text(), /Só administradores/);
  assert.equal(f.inChat(CHAT, () => f.ghost.isEnabled(CHAT)), true);
  f.clear();
  await f.inChat(CHAT, () => vampiro(ANA, ['off'], { senderLevel: 1 }));
  assert.match(f.text(), /Vladren Noctis voltou ao seu descanso/);
  assert.equal(f.inChat(CHAT, () => f.ghost.isEnabled(CHAT)), false);
  f.clear();
  await f.inChat(CHAT, () => vampiro(ANA));
  assert.match(f.text(), /em repouso neste grupo/, 'a ficha reflete o estado deste grupo');

  // A ficha é por grupo: o outro grupo continua com o fantasma próprio e as incursões ligadas.
  f.clear();
  await f.inChat(OTHER_CHAT, () => vampiro(BETO, [], { jid: OTHER_CHAT }));
  assert.match(f.text(), /caça alguém do grupo a cada \W?5\W? minutos/);

  // !fantasma sem argumento continua sendo a apresentação, e agora aponta para !vampiro.
  f.clear();
  await f.inChat(CHAT, () => f.command.fantasma(f.sock, f.ctx(ANA, [], { command: 'fantasma' })));
  assert.match(f.text(), /VLADREN NOCTIS/);
  assert.doesNotMatch(f.text(), /FICHA DE VLADREN/);
  assert.match(f.text(), /!vampiro/);
});

test('"vampiro" é só um apelido de comando: não rouba o nick de um jogador real chamado Vampiro', async t => {
  const f = install(t);
  f.player(BETO, 'Vampiro');
  assert.equal(f.identity.matchNick('vampiro'), false);
  assert.equal(f.inChat(CHAT, () => f.ghost.findByNick('vampiro')), BETO);
  await f.inChat(CHAT, () => f.stats.perfil(f.sock, f.ctx(ANA, ['vampiro'])));
  assert.match(f.text(), /FICHA DO GUERREIRO/);
  assert.match(f.text(), /Vampiro/);
  assert.doesNotMatch(f.text(), /VLADREN/);
});

// ── atalhos !e (estratégia) e !c (curar) ──
function atalhos(f) {
  f.commands.loadAllCommands?.();
  const registry = f.registry.registry, shortcuts = load => require(load);
  const names = [...new Set([...registry.values()].map(cmd => cmd.name))];
  const resolve = (command, args) => f.shortcuts.resolveInput(command, args, name => registry.has(name), names);
  return { registry, names, resolve, shortcuts };
}

test('!e e !c são atalhos dos comandos que já existem (nada duplicado) e aparecem em !atalhos', t => {
  const f = install(t);
  f.shortcuts = createRequire(path.join(path.resolve(__dirname, '..'), 'package.json'))('./src/commands/shortcuts');
  const a = atalhos(f);
  assert.deepEqual(a.resolve('e', ['100', '0', '0']), { command: 'estrategia', args: ['100', '0', '0'] });
  assert.deepEqual(a.resolve('c', []), { command: 'curarlobos', args: [] });
  assert.deepEqual(a.resolve('E', ['40', '30', '30']), { command: 'estrategia', args: ['40', '30', '30'] }, 'maiúscula também vale');
  assert.equal(a.registry.has('e'), false, 'não é um comando novo, só uma rota para o existente');
  assert.equal(a.registry.has('c'), false);
  const routes = f.shortcuts.availableShortcuts(name => a.registry.has(name), a.names);
  assert.equal(routes.get('e'), 'estrategia');
  assert.equal(routes.get('c'), 'curarlobos');
  // os atalhos antigos continuam onde estavam
  assert.equal(routes.get('es'), 'estrategia');
  assert.equal(routes.get('clobos'), 'curarlobos');
  assert.equal(a.registry.get('curar')?.name, 'curarlobos');
});

test('!e 100 0 0 muda a estratégia sem escrever ataque/defesa/contra, e !estrategia aceita o mesmo', async t => {
  const f = install(t);
  f.shortcuts = createRequire(path.join(path.resolve(__dirname, '..'), 'package.json'))('./src/commands/shortcuts');
  f.player(ANA, 'Ana', { strategy: [34, 33, 33], wolves: 70 });
  const a = atalhos(f);
  const run = (command, args, extra = {}) => {
    const resolved = a.resolve(command, args);
    return f.inChat(CHAT, () => a.registry.get(resolved.command).handler(f.sock, f.ctx(ANA, resolved.args, { command: resolved.command, ...extra })));
  };
  const strat = () => f.inChat(CHAT, () => f.db.getStrategy(ANA));

  await run('e', ['100', '0', '0']);
  assert.match(f.text(), /ESTRATÉGIA ATUALIZADA/);
  assert.deepEqual([strat().attack, strat().defense, strat().counter], [100, 0, 0], 'ordem: ataque, defesa, contra-ataque');
  assert.equal(strat().wolves_alive, 70, 'só a distribuição muda: lobos vivos e estatísticas ficam');

  f.clear();
  await run('estrategia', ['20', '30', '50']);
  assert.deepEqual([strat().attack, strat().defense, strat().counter], [20, 30, 50], '!estrategia com números também aplica');

  f.clear();
  await run('estrategia', ['ataque:60', 'defesa:25', 'contra:15']);
  assert.deepEqual([strat().attack, strat().defense, strat().counter], [60, 25, 15], 'o formato com nomes continua valendo em !estrategia');

  f.clear();
  await run('mudar', ['estrategia', 'ataque:10', 'defesa:10', 'contra:80']);
  assert.deepEqual([strat().attack, strat().defense, strat().counter], [10, 10, 80], '!mudar continua igual');
});

test('!e recusa valores inválidos sem mexer na estratégia atual', async t => {
  const f = install(t);
  f.shortcuts = createRequire(path.join(path.resolve(__dirname, '..'), 'package.json'))('./src/commands/shortcuts');
  f.player(ANA, 'Ana', { strategy: [40, 30, 30] });
  const a = atalhos(f);
  const run = args => { const r = a.resolve('e', args); return f.inChat(CHAT, () => a.registry.get(r.command).handler(f.sock, f.ctx(ANA, r.args, { command: r.command }))); };
  const strat = () => f.inChat(CHAT, () => f.db.getStrategy(ANA));
  for (const [args, mensagem] of [
    [['50', '30', '30'], /Estratégia inválida[^]*somou/],
    [['101', '0', '0'], /Estratégia inválida[^]*ultrapassar \W?100/],
    [['40', '30'], /três posições/],
    [['40', '30', '30', '10'], /três posições/],
    [['100'], /três posições/],
  ]) {
    f.clear();
    await run(args);
    assert.match(f.text(), mensagem, args.join(' '));
    assert.match(f.text(), /!e/, 'a resposta ensina o atalho');
    assert.deepEqual([strat().attack, strat().defense, strat().counter], [40, 30, 30], 'sem mudança: ' + args.join(' '));
  }
});

test('!estrategia sem números (ou marcando alguém) continua só mostrando, e a dica ensina o !e', async t => {
  const f = install(t);
  f.shortcuts = createRequire(path.join(path.resolve(__dirname, '..'), 'package.json'))('./src/commands/shortcuts');
  f.player(ANA, 'Ana', { strategy: [40, 30, 30] });
  f.player(BETO, 'Beto', { strategy: [10, 20, 70] });
  const a = atalhos(f);
  const handler = a.registry.get('estrategia').handler;
  await f.inChat(CHAT, () => handler(f.sock, f.ctx(ANA, [], { command: 'estrategia' })));
  assert.match(f.text(), /ESTRATÉGIA DE BATALHA/);
  assert.match(f.text(), /!e\*? \W?40 30 30/);
  assert.doesNotMatch(f.text(), /ataque:X/, 'não exige mais escrever o nome de cada posição');

  // O número marcado ("@5511…") traz dígitos, mas não é uma mudança de estratégia: mostra a de quem foi marcado.
  f.clear();
  const marcado = f.msg();
  marcado.message = { extendedTextMessage: { text: '!e @beto', contextInfo: { mentionedJid: [BETO] } } };
  await f.inChat(CHAT, () => handler(f.sock, f.ctx(ANA, ['@' + BETO.split('@')[0]], { command: 'estrategia', msg: marcado })));
  assert.match(f.text(), /ESTRATÉGIA DE BATALHA/);
  assert.match(f.text(), /Beto/);
  assert.deepEqual([f.inChat(CHAT, () => f.db.getStrategy(ANA).attack)], [40], 'a estratégia de quem digitou não mudou');
});

test('!c cura como !curarlobos: mesmo custo, mesmos avisos e mesma economia', async t => {
  const f = install(t);
  f.shortcuts = createRequire(path.join(path.resolve(__dirname, '..'), 'package.json'))('./src/commands/shortcuts');
  const a = atalhos(f);
  const run = () => { const r = a.resolve('c', []); return f.inChat(CHAT, () => a.registry.get(r.command).handler(f.sock, f.ctx(ANA, r.args, { command: r.command }))); };
  const state = () => f.inChat(CHAT, () => ({ gold: f.db.getUser(ANA).gold, alive: f.db.getStrategy(ANA).wolves_alive }));

  f.player(ANA, 'Ana', { wolves: 60, gold: 500 });
  await run();
  assert.match(f.text(), /MATILHA CURADA/);
  assert.deepEqual(state(), { gold: 300, alive: 100 }, 'custa 200 WoK coin e leva os lobos a 100');

  f.clear();
  await run();
  assert.match(f.text(), /Matilha completa/);
  assert.equal(state().gold, 300, 'com a matilha completa não cobra nada');

  f.player(ANA, 'Ana', { wolves: 40, gold: 100 });
  f.clear();
  await run();
  assert.match(f.text(), /Saldo insuficiente/);
  assert.deepEqual(state(), { gold: 100, alive: 40 }, 'sem saldo, nada muda');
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

test('sem licença ativa o Vladren não ataca nem manda nada; com a licença de volta, ataca', async t => {
  const f = install(t);
  f.player(ANA, 'Ana');
  f.active(ANA);
  const now = 50_000_000;
  f.ghost.watch(f.sock, CHAT, now);
  assert.deepEqual(await f.ghost.tick(now + 1_000, () => false), []);
  assert.equal(f.sent.length, 0, 'nada é enviado sem licença');
  assert.deepEqual(await f.ghost.tick(now + 2_000, () => true), [{ chat: CHAT, target: ANA }]);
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

// ── Reformulação vampírica: Grim → Vladren Noctis ──
test('fantasma criado antes da reformulação é renomeado sem perder nada, grupo a grupo', async t => {
  const f = install(t);
  const { JID, LEGACY, NICK, TITLE } = f.identity;
  const legacyRow = chat => f.inChat(chat, () => {
    f.db.upsertUser(JID, LEGACY.nick);
    f.db.db.prepare('UPDATE users SET xp=?,level=?,rank=?,gold=?,battles=?,wins=?,losses=? WHERE jid=?').run(777777, 70, LEGACY.title, 1234, 40, 25, 15, JID);
    f.db.upsertStrategy(JID, 50, 25, 25);
    f.db.updateWolvesAlive(JID, 63);
    f.db.upsertUser(ANA, 'Ana');
  });
  legacyRow(CHAT);
  const before = f.inChat(CHAT, () => ({ user: { ...f.db.getUser(JID) }, strategy: { ...f.db.getStrategy(JID) } }));
  assert.equal(before.user.name, 'Grim');

  f.inChat(CHAT, () => f.ghost.prepare());
  const after = f.inChat(CHAT, () => ({ user: { ...f.db.getUser(JID) }, strategy: { ...f.db.getStrategy(JID) } }));
  assert.equal(after.user.name, NICK);
  assert.equal(after.user.rank, TITLE);
  // Só nome e título mudam: XP, nível, saldo, histórico de batalhas e estratégia ficam exatamente como estavam.
  const { name: _n, rank: _r, ...restBefore } = before.user;
  const { name: _n2, rank: _r2, ...restAfter } = after.user;
  assert.deepEqual(restAfter, restBefore);
  assert.deepEqual(after.strategy, before.strategy);

  f.inChat(CHAT, () => f.ghost.prepare());
  assert.deepEqual(f.inChat(CHAT, () => ({ ...f.db.getUser(JID) })), after.user, 'rodar de novo não muda mais nada');

  // Outro grupo ainda com a linha antiga continua intacto até o fantasma ser usado lá (isolamento por grupo).
  legacyRow(OTHER_CHAT);
  assert.equal(f.inChat(OTHER_CHAT, () => f.db.getUser(JID).name), 'Grim');
  assert.equal(f.inChat(CHAT, () => f.db.getUser(JID).name), NICK);
  f.inChat(OTHER_CHAT, () => f.ghost.prepare());
  assert.equal(f.inChat(OTHER_CHAT, () => f.db.getUser(JID).name), NICK);
});

test('renomear o fantasma não mexe em jogador humano chamado Grim nem em título personalizado', async t => {
  const f = install(t);
  const { JID, LEGACY, NICK } = f.identity;
  f.inChat(CHAT, () => {
    f.db.upsertUser(BETO, 'Grim');
    f.db.upsertUser(JID, LEGACY.nick);
    f.db.db.prepare('UPDATE users SET rank=? WHERE jid=?').run('Rank personalizado', JID);
    f.ghost.prepare();
  });
  assert.equal(f.inChat(CHAT, () => f.db.getUser(BETO).name), 'Grim', 'quem se chama Grim continua Grim');
  assert.equal(f.inChat(CHAT, () => f.db.getUser(JID).name), NICK);
  assert.equal(f.inChat(CHAT, () => f.db.getUser(JID).rank), 'Rank personalizado', 'título que não é o antigo não é sobrescrito');
  const found = f.inChat(CHAT, () => f.ghost.findByNick('Grim'));
  assert.equal(found, JID, 'o apelido antigo continua levando ao fantasma, como antes');
});

test('o nome do líder e do clã é o mesmo no fantasma e na guerra, e a chave interna não mudou', async t => {
  const f = install(t);
  const war = await import('../addons/alcateia/src/game/war.js');
  assert.equal(war.AI_NAME, f.identity.CLAN);
  assert.equal(war.AI_LEADER, f.identity.NICK);
  assert.equal(war.AI_LEADER_TITLE, f.identity.TITLE_TEXT);
  assert.equal(war.AI_KEY, '@sombra', 'identificador interno do estado do jogo: não pode mudar');
  assert.equal(f.identity.JID, '99999999999999@s.whatsapp.net', 'identificador interno do personagem: não pode mudar');
});

test('nenhum texto do bot ainda chama o fantasma de Grim nem o clã de Alcateia Sombria', () => {
  const root = path.resolve(__dirname, '..');
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'assets' && entry.name !== 'node_modules') walk(file); }
      else if (/\.(js|mjs|txt)$/.test(entry.name)) files.push(file);
    }
  };
  for (const dir of ['src', 'addons/alcateia/src', 'plugins']) walk(path.join(root, dir));
  const left = [];
  for (const file of files) {
    if (file.endsWith(path.join('wolves', 'ghost-identity.js'))) continue; // guarda o nome antigo de propósito (LEGACY)
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      const code = line.replace(/(^|\s)\/\/.*$/, '$1'); // comentários podem citar o nome antigo
      if (/Alcateia Sombria|\bGrim\b|Lobo Fantasma|FANTASMA DO BOT/.test(code)) left.push(path.relative(root, file) + ':' + (index + 1));
    });
  }
  assert.deepEqual(left, []);
});

// Trava de regressão do ENOSPC: cada teste que copia a pasta src precisa apagá-la ao terminar. Sem isso, o arquivo chegava
// a ~120 MB de espaço temporário e o atualizador do WhatsApp recusava a versão em servidor com pouco espaço.
test('a cópia da pasta src de cada teste é apagada ao fim dele (não acumula espaço temporário)', t => {
  install(t); // o próprio teste também faz uma cópia, para a conferência valer mesmo se este fosse o primeiro
  const others = [...leftovers].filter(dir => fs.existsSync(dir));
  assert.ok(others.length >= 20, 'os testes anteriores deste arquivo registraram as suas cópias (' + others.length + ')');
  const size = dir => fs.readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    const target = path.join(dir, entry.name);
    return sum + (entry.isDirectory() ? size(target) : entry.isSymbolicLink() ? 0 : fs.statSync(target).size);
  }, 0);
  let total = 0;
  for (const dir of others.slice(0, -1)) { // a última é a do próprio teste, ainda em uso
    assert.deepEqual(fs.readdirSync(dir).filter(name => name !== 'logs'), [], 'sobrou conteúdo em ' + path.basename(dir));
    total += size(dir);
  }
  assert.ok(total < 2 * 1024 * 1024, `as cópias antigas ocupam ${(total / 1048576).toFixed(1)} MB; deveriam ter só logs`);
});
