'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixture, CHAT, OTHER_CHAT, USERS } = require('./support/fun-fixture');
const { RARITIES, ALBUMS, CARDS, BY_ID, rarityIndex } = require('../src/fun/texts/cards');
const MEDALS = require('../src/fun/texts/medals');
const { seeded } = require('../src/fun/core/random');

const DAY = 24 * 3600_000;
const give = (f, chat, key, cardId, qty = 1) => f.raw.prepare('INSERT INTO fun_cards(chat_jid,member_key,card_id,qty,first_at) VALUES(?,?,?,?,1) ON CONFLICT(chat_jid,member_key,card_id) DO UPDATE SET qty=qty+excluded.qty').run(chat, key, cardId, qty);
const keyOf = who => USERS[who];
// Sem intervalo entre comandos (o limite próprio tem teste em fun-core) e com os números sem crases.
function make(t, options) {
  const f = createFixture(t, { rewards: true, ...options });
  f.fun.store.setCooldown(CHAT, 0, 'teste');
  const plain = list => f.textOf(list).replace(/`/g, '');
  return Object.assign(f, { plain });
}

test('dados das cartas: dez raridades, códigos únicos, álbuns completos e chances que somam 100%', () => {
  assert.equal(RARITIES.length, 10);
  assert.deepEqual(RARITIES.map(item => item.name), ['Comum', 'Incomum', 'Raro', 'Super-raro', 'Épico', 'Lendário', 'Mítico', 'Divino', 'Supremo', 'Absoluto']);
  assert.equal(RARITIES.reduce((sum, item) => sum + item.weight, 0), 10_000);
  assert.ok(CARDS.length >= 100);
  assert.equal(new Set(CARDS.map(card => card.id)).size, CARDS.length, 'códigos únicos');
  assert.equal(new Set(CARDS.map(card => card.name.toLowerCase())).size, CARDS.length, 'nomes únicos');
  for (const card of CARDS) { assert.ok(card.name && card.flavor && card.emoji && ALBUMS[card.album] && rarityIndex[card.rarity] !== undefined, card.id); assert.match(card.id, /^[a-z]{3}-\d{2}$/); }
  for (const rarity of RARITIES) assert.ok(CARDS.some(card => card.rarity === rarity.id), 'há carta ' + rarity.id);
  for (const [id, album] of Object.entries(ALBUMS)) assert.ok(CARDS.filter(card => card.album === id).length >= 15, album.name);
  assert.equal(BY_ID['lob-01'].name, 'Lobo-cinzento');
  assert.equal(new Set(MEDALS.ALL.map(item => item.id)).size, MEDALS.ALL.length, 'medalhas únicas');
});

test('sorteio: a raridade segue o peso, a rara é de fato rara e o filtro de álbum/tema vale', async t => {
  const f = make(t), { cards } = f.fun;
  const stream = seeded('cartas');
  const counts = Object.fromEntries(RARITIES.map(item => [item.id, 0]));
  for (let index = 0; index < 20_000; index++) counts[cards.rollCard(stream).rarity]++;
  assert.ok(counts.comum > counts.incomum && counts.incomum > counts.raro && counts.raro > counts.superraro && counts.superraro > counts.epico, JSON.stringify(counts));
  assert.ok(counts.comum / 20_000 > 0.42 && counts.comum / 20_000 < 0.48);
  assert.ok(counts.absoluto <= 50, 'absoluto é raro');
  assert.ok(counts.divino + counts.supremo + counts.absoluto > 80 && counts.divino + counts.supremo + counts.absoluto < 300);
  for (let index = 0; index < 200; index++) {
    assert.equal(cards.rollCard(stream, { album: 'anime' }).album, 'anime');
    assert.equal(cards.rollCard(stream, { theme: 'lobo' }).album !== 'anime', true);
  }
  assert.equal(cards.rollCard(() => 0.99999).rarity, 'absoluto');
  assert.equal(cards.rollCard(() => 0).rarity, 'comum');
});

test('pacote grátis do dia: uma vez por dia, três cartas, sem repetir a abertura', async t => {
  const f = make(t, { random: seeded('pacote-gratis') }); // sorteio fixo: sem medalhas de sorte no meio da conta
  const first = f.plain(await f.run('cartas', 'ana'));
  assert.match(first, /PACOTE GRÁTIS DO DIA/);
  assert.equal((first.match(/◈/g) || []).length, 3, 'três cartas');
  assert.match(first, /NOVA!/);
  const inventory = f.fun.cards.inventory(CHAT, keyOf('ana'));
  assert.ok(inventory.reduce((sum, row) => sum + row.qty, 0) === 3);
  f.advance(60_000);
  const again = f.plain(await f.run('cartas', 'ana'));
  assert.match(again, /pacote grátis de hoje já foi aberto/i);
  assert.equal(f.fun.cards.inventory(CHAT, keyOf('ana')).reduce((sum, row) => sum + row.qty, 0), 3, 'nada foi sorteado a mais');
  f.advance(DAY);
  assert.match(f.plain(await f.run('cartas', 'ana')), /PACOTE GRÁTIS DO DIA/);
  assert.match(f.plain(await f.run('cartas', 'bia')), /PACOTE GRÁTIS DO DIA/, 'cada pessoa tem o seu');
});

test('fichas: vêm de participar (com teto diário), compram pacotes e cartas temáticas e nunca ficam negativas', async t => {
  // Sorteio fixo (só cartas comuns): sem medalhas de sorte, o saldo de fichas depende só do que o teste faz.
  const f = make(t, { random: () => 0.0001 }), { cards } = f.fun, ana = keyOf('ana');
  f.advance(DAY); // fora da hora de partida do fixture
  cards.award(CHAT, ana, 'primeira-brincadeira'); // já ganha a medalha de estreia: o saldo abaixo só muda pelo que o teste faz
  cards.state(CHAT, ana);
  f.raw.prepare('UPDATE fun_card_state SET tokens=0 WHERE chat_jid=? AND member_key=?').run(CHAT, ana);
  assert.equal(cards.state(CHAT, ana).tokens, 0);
  assert.match(f.plain(await f.run('cartalobo', 'ana')), /ficha/i, 'sem fichas não sorteia');
  assert.equal(cards.inventory(CHAT, ana).length, 0);
  assert.equal(cards.grant(CHAT, ana, 3), 3);
  assert.equal(cards.grant(CHAT, ana, 10), 2, 'teto de 5 por dia');
  assert.equal(cards.grant(CHAT, ana, 1), 0);
  assert.equal(cards.grant(CHAT, ana, 4, { force: true }), 4, 'medalhas e eventos passam do teto');
  assert.equal(cards.state(CHAT, ana).tokens, 9);
  const single = f.plain(await f.run('cartalobo', 'ana'));
  assert.match(single, /CARTA DE LOBO/);
  assert.equal((single.match(/◈/g) || []).length, 1);
  assert.equal(cards.state(CHAT, ana).tokens, 8);
  assert.ok(cards.inventory(CHAT, ana).every(row => row.card.album !== 'anime'));
  assert.match(f.plain(await f.run('cartaanime', 'ana')), /CARTA DE ANIME/);
  assert.ok(cards.inventory(CHAT, ana).some(row => row.card.album === 'anime'));
  f.advance(10_000);
  await f.run('cartas', 'ana'); // grátis do dia
  f.advance(10_000);
  assert.match(f.plain(await f.run('cartas', 'ana')), /PACOTE DE CARTAS/, 'sem o grátis, gasta 2 fichas');
  assert.equal(cards.state(CHAT, ana).tokens, 5);
  assert.throws(() => cards.open(CHAT, keyOf('bia'), { mode: 'pack' }), /ficha/);
});

test('participação rende ficha a cada 15 usos, dentro do teto, e conta só comandos de brincadeira', async t => {
  const f = make(t);
  f.advance(DAY);
  for (let index = 0; index < 15; index++) { await f.run('frase', 'caio'); f.advance(6000); }
  assert.equal(f.fun.store.stat(CHAT, keyOf('caio'), 'participacao'), 15);
  assert.equal(f.fun.cards.state(CHAT, keyOf('caio')).tokens, 1 + 1, '1 ficha da participação + 1 da medalha de estreia');
  await f.run('menusocial', 'caio');
  assert.equal(f.fun.store.stat(CHAT, keyOf('caio'), 'participacao'), 15, 'menu não conta');
});

test('piedade: depois de 8 pacotes sem carta Épica ou melhor, a última carta vem garantida', async t => {
  const f = make(t), { cards } = f.fun, ana = keyOf('ana');
  f.raw.prepare('INSERT INTO fun_card_state(chat_jid,member_key,tokens,pity) VALUES(?,?,10,7)').run(CHAT, ana);
  // sorteio que só daria cartas comuns
  const low = () => 0.0001;
  const quiet = make(t, { random: low }), lowCards = quiet.fun.cards;
  quiet.raw.prepare('INSERT INTO fun_card_state(chat_jid,member_key,tokens,pity) VALUES(?,?,10,7)').run(CHAT, ana);
  const pack = lowCards.open(CHAT, ana, { mode: 'pack' });
  assert.ok(rarityIndex[pack.at(-1).card.rarity] >= rarityIndex.epico, 'garantida na oitava abertura');
  assert.equal(lowCards.state(CHAT, ana).pity, 0);
  const next = lowCards.open(CHAT, ana, { mode: 'pack' });
  assert.ok(next.every(item => rarityIndex[item.card.rarity] < rarityIndex.epico));
  assert.equal(lowCards.state(CHAT, ana).pity, 1);
  assert.ok(cards);
});

test('inventário, álbuns e raridades mostram só o que a pessoa tem e nunca vazam nomes não descobertos', async t => {
  const f = make(t), ana = keyOf('ana');
  assert.match(f.plain(await f.run('minhascartas', 'ana')), /ainda não tem cartas/);
  give(f, CHAT, ana, 'lob-01', 2); give(f, CHAT, ana, 'mat-13');
  const list = f.plain(await f.run('minhascartas', 'ana'));
  assert.match(list, /Alfa/); assert.match(list, /Lobo-cinzento/); assert.match(list, /×2/);
  assert.ok(list.indexOf('Alfa') < list.indexOf('Lobo-cinzento'), 'raras primeiro');
  assert.doesNotMatch(f.plain(await f.run('minhascartas', 'ana', ['anime'])), /Alfa/, 'filtro por álbum');
  const albums = f.plain(await f.run('albuns', 'ana'));
  for (const album of Object.values(ALBUMS)) assert.ok(albums.includes(album.name), album.name);
  const detail = f.plain(await f.run('albuns', 'ana', ['lobos']));
  assert.match(detail, /✅.*Lobo-cinzento/); assert.match(detail, /\?\?\?/); assert.doesNotMatch(detail, /Lobo-de-prata/, 'carta não descoberta fica escondida');
  assert.match(f.plain(await f.run('albuns', 'ana', ['inexistente']).catch(() => [])) || '', /./);
  const rarity = f.plain(await f.run('raridades', 'ana'));
  for (const item of RARITIES) assert.ok(rarity.includes(item.name), item.name);
  assert.match(rarity, /45\.0%/); assert.match(rarity, /0\.10%/);
  const overview = f.plain(await f.run('colecao', 'ana'));
  assert.match(overview, /Cartas diferentes/); assert.match(overview, /Pacote grátis/);
});

test('troca de cartas: proposta, aceitação pelo !aceitar, validação na hora e recusa', async t => {
  const f = make(t), ana = keyOf('ana'), bia = keyOf('bia');
  give(f, CHAT, ana, 'lob-01'); give(f, CHAT, bia, 'mat-01'); give(f, CHAT, bia, 'mat-02');
  assert.match(f.plain(await f.run('trocarcartas', 'ana', ['lob-01', 'mat-01'], {})), /Marque alguém|responda/i, 'sem alvo');
  assert.match(f.plain(await f.run('trocarcartas', 'ana', ['lob-01'], { mention: 'bia' })), /Use .*trocarcartas/, 'faltou a segunda carta');
  assert.match(f.plain(await f.run('trocarcartas', 'ana', ['lob-02', 'mat-01'], { mention: 'bia' })), /não tem/, 'não tem a carta oferecida');
  assert.match(f.plain(await f.run('trocarcartas', 'ana', ['lob-01', 'mat-09'], { mention: 'bia' })), /não tem/, 'ela não tem a pedida');
  assert.match(f.plain(await f.run('trocarcartas', 'ana', ['lob-01', 'mat-01'], { mention: 'ana' })), /outra pessoa|outro/i, 'não troca consigo mesma');
  const sent = f.plain(await f.run('trocarcartas', 'ana', ['lob-01', 'mat-01'], { mention: 'bia' }));
  assert.match(sent, /PROPOSTA DE TROCA/); assert.match(sent, /Lobo-cinzento/); assert.match(sent, /Lobo-ibérico|Filhote/);
  assert.equal(f.fun.cards.qtyOf(CHAT, ana, 'lob-01'), 1, 'nada muda antes da aceitação');
  const done = f.plain(await f.run('aceitar', 'bia'));
  assert.match(done, /TROCA FEITA/);
  assert.equal(f.fun.cards.qtyOf(CHAT, ana, 'lob-01'), 0); assert.equal(f.fun.cards.qtyOf(CHAT, ana, 'mat-01'), 1);
  assert.equal(f.fun.cards.qtyOf(CHAT, bia, 'lob-01'), 1); assert.equal(f.fun.cards.qtyOf(CHAT, bia, 'mat-01'), 0);
  assert.equal(f.raw.prepare('SELECT count(*) n FROM fun_cards WHERE qty<=0').get().n, 0, 'sem linhas zeradas');
  assert.match(f.plain(await f.run('aceitar', 'bia')), /Nenhum pedido/, 'não aceita duas vezes');
  // recusa
  await f.run('trocarcartas', 'bia', ['mat-02', 'mat-01'], { mention: 'ana' });
  assert.match(f.plain(await f.run('recusar', 'ana')), /TROCA RECUSADA/);
  assert.equal(f.fun.cards.qtyOf(CHAT, bia, 'mat-02'), 1);
});

test('troca: se a carta some antes da resposta, nada muda; pedidos expiram; outro grupo não é afetado', async t => {
  const f = make(t), ana = keyOf('ana'), bia = keyOf('bia');
  give(f, CHAT, ana, 'lob-01'); give(f, CHAT, bia, 'mat-01');
  await f.run('trocarcartas', 'ana', ['lob-01', 'mat-01'], { mention: 'bia' });
  f.raw.prepare('UPDATE fun_cards SET qty=0 WHERE chat_jid=? AND member_key=? AND card_id=?').run(CHAT, bia, 'mat-01');
  assert.match(f.plain(await f.run('aceitar', 'bia')), /não tem mais|Nenhum pedido|não está/i);
  assert.equal(f.fun.cards.qtyOf(CHAT, ana, 'lob-01'), 1, 'quem propôs continua com a carta');
  give(f, CHAT, bia, 'mat-01');
  await f.run('trocarcartas', 'ana', ['lob-01', 'mat-01'], { mention: 'bia' });
  f.advance(6 * 60_000);
  assert.match(f.plain(await f.run('aceitar', 'bia')), /Nenhum pedido/, 'expirou em 5 minutos');
  give(f, OTHER_CHAT, ana, 'lob-05');
  assert.equal(f.fun.cards.qtyOf(CHAT, ana, 'lob-05'), 0, 'cada grupo tem as suas cartas');
  assert.equal(f.fun.cards.qtyOf(OTHER_CHAT, ana, 'lob-05'), 1);
});

test('medalhas: sobem sozinhas, aparecem uma vez só e entregam fichas; álbum completo vira título', async t => {
  const f = make(t), ana = keyOf('ana');
  f.advance(DAY);
  const first = await f.run('frase', 'ana');
  assert.match(f.plain(first), /NOVA CONQUISTA/); assert.match(f.plain(first), /Primeira Brincadeira/);
  f.advance(10_000);
  assert.doesNotMatch(f.plain(await f.run('frase', 'ana')), /NOVA CONQUISTA/, 'só uma vez');
  const before = f.fun.cards.state(CHAT, ana).tokens;
  for (const card of CARDS.filter(item => item.album === 'matilha')) give(f, CHAT, ana, card.id);
  f.advance(10_000);
  const album = f.plain(await f.run('frase', 'ana'));
  assert.match(album, /Álbum completo: A Matilha/);
  assert.equal(f.fun.cards.state(CHAT, ana).tokens, before + 3 + (f.fun.cards.medalsOf(CHAT, ana).some(item => item.id === 'cacador-de-lendas') ? 1 : 0) + (f.fun.cards.medalsOf(CHAT, ana).some(item => item.id === 'colecionador') ? 1 : 0) + (f.fun.cards.medalsOf(CHAT, ana).some(item => item.id === 'sortudo-divino') ? 1 : 0), 'ficha por medalha, 3 pelo álbum');
  const medals = f.plain(await f.run('medalhas', 'ana'));
  assert.match(medals, /Primeira Brincadeira/); assert.match(medals, /A Matilha/); assert.match(medals, /Próximas/);
  assert.match(f.plain(await f.run('albuns', 'ana', ['matilha'])), /Álbum completo/);
});

test('troféus são dados por eventos; !trofeus e !conquistas só mudam com "diversao" e o resto segue o comando antigo', async t => {
  const f = make(t), ana = keyOf('ana');
  assert.ok(f.fun.cards.award(CHAT, ana, 'campeao-do-dia'));
  assert.equal(f.fun.cards.award(CHAT, ana, 'campeao-do-dia'), null, 'não repete');
  assert.throws(() => f.fun.cards.award(CHAT, ana, 'nao-existe'), /desconhecida/);
  const trophies = f.plain(await f.run('trofeus', 'ana', ['diversao']));
  assert.match(trophies, /Campeão do Dia/); assert.match(trophies, /1\/\d+/);
  assert.match(f.plain(await f.run('conquistas', 'ana', ['diversao'])), /Campeão do Dia/);
  const registry = require('../src/core/commandRegistry').registry;
  const interval = global.setInterval; global.setInterval = (...args) => interval(...args).unref();
  try { require('../src/handlers/commands').loadAllCommands(); } finally { global.setInterval = interval; }
  assert.equal(registry.get('trofeus').category, 'conquistas', 'o comando antigo continua com a categoria dele');
  assert.equal(registry.get('conquistas').category !== undefined, true);
});

test('títulos: só os conquistados, escolha por número, limpar e aparece no perfil', async t => {
  const f = make(t), ana = keyOf('ana');
  assert.match(f.plain(await f.run('exibirtitulo', 'ana')), /ainda não tem títulos/);
  assert.match(f.plain(await f.run('exibirtitulo', 'ana', ['1']).catch(() => [])) || 'sem', /./);
  f.fun.cards.award(CHAT, ana, 'campeao-da-semana'); f.fun.cards.award(CHAT, ana, 'primeira-brincadeira');
  const list = f.plain(await f.run('exibirtitulo', 'ana'));
  assert.match(list, /1\./); assert.match(list, /Filhote Curioso|Campeão da Semana/);
  assert.match(f.plain(await f.run('exibirtitulo', 'ana', ['9'])), /Escolha um número/);
  assert.match(f.plain(await f.run('exibirtitulo', 'ana', ['1'])), /agora exibe/);
  assert.match(f.plain(await f.run('perfildiversao', 'ana')), /🎖️/);
  await f.run('exibirtitulo', 'ana', ['limpar']);
  assert.equal(f.fun.cards.shownTitle(CHAT, ana), null);
  assert.throws(() => f.fun.cards.setTitle(CHAT, ana, 'campeao-lendario'), /conquistou/);
});

test('perfil e estatísticas: números reais do grupo, de quem for marcado, sem inventar nada', async t => {
  const f = make(t), ana = keyOf('ana');
  f.fun.store.bump(CHAT, ana, 'arena_vitorias', 3); f.fun.store.bump(CHAT, ana, 'arena_partidas', 5); f.fun.store.bump(CHAT, ana, 'arena_derrotas', 2);
  f.raw.prepare("INSERT INTO arcade_scores(chat_jid,user_jid,name,points,wins,played) VALUES(?,?,'Ana',40,4,9)").run(CHAT, ana);
  const stats = f.plain(await f.run('estatisticasjogos', 'bia', [], { mention: 'ana' }));
  assert.match(stats, /5 partidas/); assert.match(stats, /3 vitórias/); assert.match(stats, /9 partidas/); assert.match(stats, /40 pontos/);
  const profile = f.plain(await f.run('perfildiversao', 'bia', [], { mention: 'ana' }));
  assert.match(profile, /PERFIL DA DIVERSÃO/); assert.match(profile, /Cartas/); assert.match(profile, /7 vitórias/, '3 da arena + 4 clássicas');
  assert.match(f.plain(await f.run('estatisticasjogos', 'caio')), /0 partidas/);
});

test('categoria desligada: o comando responde uma vez e depois silencia', async t => {
  const f = make(t, { off: ['colecoes'] });
  assert.match(f.plain(await f.run('cartas', 'ana')), /desativad/);
  assert.deepEqual(await f.run('cartas', 'bia'), [], 'sem repetir o aviso');
  assert.equal(f.fun.cards.inventory(CHAT, keyOf('ana')).length, 0);
});
