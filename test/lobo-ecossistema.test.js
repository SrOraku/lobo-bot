'use strict';
// Ecossistema universal: rede segura, Lobo Personal/Study e (nos blocos seguintes) Community, Business, Office, Search, Intelligence, Workflow e UX.
// Banco real em memória com a migração 042; nenhum teste toca em dados de produção nem na internet.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');

function memoryDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(require('../src/config/migrations/042-ecossistema').up);
  return db;
}
function fakeSock() {
  const sent = [];
  return { sent, sendMessage: async (jid, content) => { sent.push({ jid, ...content }); return { key: { id: 'x' } }; } };
}
const text = sock => sock.sent.map(m => m.text || m.caption || '').join('\n');

// ── rede segura ──
{
  const { createSafeFetch, createBreaker, isPrivateAddress, NetError } = require('../src/lobo/net');
  const okResponse = (body, init = {}) => ({ status: 200, arrayBuffer: async () => Buffer.from(body), ...init, headers: new Map(Object.entries(init.headers || {})) });
  const publicLookup = async () => [{ address: '93.184.216.34' }];

  test('rede: recusa endereços internos, http, usuário/senha e domínios fora da lista, antes de qualquer pedido', async () => {
    let calls = 0;
    const safe = createSafeFetch({ fetch: async () => { calls++; return okResponse('{}'); }, lookup: publicLookup });
    const allow = ['.exemplo.org'];
    for (const [url, code] of [['http://a.exemplo.org/x', 'SO_HTTPS'], ['https://u:p@a.exemplo.org/', 'URL_INVALIDA'], ['https://evil.com/', 'HOST_NAO_PERMITIDO'],
      ['https://127.0.0.1/', 'HOST_NAO_PERMITIDO'], ['nao é url', 'URL_INVALIDA']])
      await assert.rejects(safe.get(url, { allow }), error => error.code === code, url);
    const internal = createSafeFetch({ fetch: async () => { calls++; return okResponse('{}'); }, lookup: async () => [{ address: '10.0.0.5' }] });
    await assert.rejects(internal.get('https://a.exemplo.org/', { allow }), error => error.code === 'ENDERECO_INTERNO');
    const mixed = createSafeFetch({ fetch: async () => okResponse('{}'), lookup: async () => [{ address: '93.184.216.34' }, { address: '169.254.169.254' }] });
    await assert.rejects(mixed.get('https://a.exemplo.org/', { allow }), error => error.code === 'ENDERECO_INTERNO', 'um endereço interno entre vários já basta');
    await assert.rejects(safe.get('https://a.exemplo.org/'), error => error.code === 'HOST_NAO_PERMITIDO', 'sem lista de domínios nada é permitido');
    assert.equal(calls, 0, 'nenhum pedido saiu');
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:10.0.0.1', '0.0.0.0'])
      assert.equal(isPrivateAddress(ip), true, ip);
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1111']) assert.equal(isPrivateAddress(ip), false, ip);
  });

  test('rede: lê JSON, limita o tamanho, revalida redirecionamentos e não segue para dentro da rede', async () => {
    const safe = createSafeFetch({ fetch: async () => okResponse('{"a":1}'), lookup: publicLookup });
    assert.deepEqual(await safe.get('https://a.exemplo.org/x', { allow: ['.exemplo.org'] }), { a: 1 });
    const big = createSafeFetch({ fetch: async () => okResponse('x'.repeat(100)), lookup: publicLookup, maxBytes: 50 });
    await assert.rejects(big.get('https://a.exemplo.org/x', { allow: ['.exemplo.org'], as: 'text' }), error => error.code === 'MUITO_GRANDE');
    const declared = createSafeFetch({ fetch: async () => okResponse('{}', { headers: { 'content-length': '999999' } }), lookup: publicLookup, maxBytes: 50 });
    await assert.rejects(declared.get('https://a.exemplo.org/x', { allow: ['.exemplo.org'] }), error => error.code === 'MUITO_GRANDE');
    let hop = 0;
    const redirecting = createSafeFetch({ lookup: async host => [{ address: host === 'interno.exemplo.org' ? '10.0.0.9' : '93.184.216.34' }],
      fetch: async () => (hop++ === 0 ? { status: 302, headers: new Map([['location', 'https://interno.exemplo.org/segredo']]), arrayBuffer: async () => Buffer.alloc(0) } : okResponse('{}')) });
    await assert.rejects(redirecting.get('https://a.exemplo.org/x', { allow: ['.exemplo.org'] }), error => error.code === 'ENDERECO_INTERNO');
    const invalid = createSafeFetch({ fetch: async () => okResponse('<html>'), lookup: publicLookup });
    await assert.rejects(invalid.get('https://a.exemplo.org/x', { allow: ['.exemplo.org'] }), error => error.code === 'RESPOSTA_INVALIDA');
  });

  test('rede: tenta de novo só falha de rede/5xx, não tenta em 4xx, e o disjuntor pausa a fonte instável e volta depois', async () => {
    let attempts = 0, clock = 1_000_000;
    const slept = [];
    const flaky = createSafeFetch({ lookup: publicLookup, retries: 2, sleep: async ms => { slept.push(ms); },
      fetch: async () => (++attempts < 3 ? { status: 503, headers: new Map(), arrayBuffer: async () => Buffer.alloc(0) } : okResponse('{"ok":true}')) });
    assert.deepEqual(await flaky.get('https://a.exemplo.org/', { allow: ['.exemplo.org'] }), { ok: true });
    assert.equal(attempts, 3); assert.deepEqual(slept, [250, 500]);
    attempts = 0;
    const notFound = createSafeFetch({ lookup: publicLookup, retries: 2, sleep: async () => {}, fetch: async () => { attempts++; return { status: 404, headers: new Map(), arrayBuffer: async () => Buffer.alloc(0) }; } });
    await assert.rejects(notFound.get('https://a.exemplo.org/', { allow: ['.exemplo.org'] }), error => error.code === 'NAO_ENCONTRADO');
    assert.equal(attempts, 1, '404 não repete');
    const breaker = createBreaker({ threshold: 2, cooldownMs: 60_000, now: () => clock });
    let down = true;
    const guarded = createSafeFetch({ lookup: publicLookup, retries: 0, breaker, fetch: async () => (down ? { status: 500, headers: new Map(), arrayBuffer: async () => Buffer.alloc(0) } : okResponse('{"ok":1}')) });
    const get = () => guarded.get('https://a.exemplo.org/', { allow: ['.exemplo.org'] });
    await assert.rejects(get(), error => error.code === 'FONTE_FORA'); await assert.rejects(get(), error => error.code === 'FONTE_FORA');
    await assert.rejects(get(), error => error instanceof NetError && error.code === 'CIRCUIT_OPEN');
    assert.equal(breaker.snapshot()['a.exemplo.org'].open, true);
    down = false; clock += 61_000;
    assert.deepEqual(await get(), { ok: 1 }, 'passado o prazo a fonte é tentada de novo');
    assert.equal(breaker.snapshot()['a.exemplo.org'].open, false);
  });
}

// ── Lobo Personal + Study ──
{
  const P = require('../src/lobo/personal');
  const NOW = Date.UTC(2026, 11, 10, 15, 0, 0); // 10/12/2026 12h em Brasília
  function setup() {
    const db = memoryDb(), store = P.createPersonalStore(db, { now: () => NOW }), sock = fakeSock();
    const executed = [];
    const c = P.createPersonalCommands({ store, now: () => NOW, execute: async (name, s, ctx) => { executed.push({ name, args: ctx.args }); } });
    const as = (sender, extra = {}) => (command, argText) => c[command](sock, { jid: sender + '@s.whatsapp.net', sender: sender + '@s.whatsapp.net', isGroup: false, PREFIX: '!', args: argText ? argText.split(/\s+/) : [], argText, ...extra });
    return { db, store, sock, executed, c, as };
  }

  test('personal: em grupo recusa e não guarda nada; no privado cada pessoa só vê o que é dela', async () => {
    const { store, sock, as } = setup();
    await as('5511', { isGroup: true, jid: '1@g.us' })('nota', 'add segredo do grupo');
    assert.match(text(sock), /pessoal.*privado/s); assert.equal(store.summary('5511').notes, 0);
    const ana = as('5511'), bia = as('5522');
    await ana('nota', 'add chave do cofre #casa'); await bia('nota', 'add outra coisa');
    sock.sent.length = 0; await ana('nota', '');
    assert.match(text(sock), /chave do cofre/); assert.doesNotMatch(text(sock), /outra coisa/);
    sock.sent.length = 0; await bia('nota', 'ver 1');
    assert.match(text(sock), /não encontrada/i, 'a nota 1 é da Ana: a Bia não lê pelo número');
    await bia('nota', 'apagar 1'); assert.equal(store.summary('5511').notes, 1, 'a Bia não apaga a nota da Ana');
    sock.sent.length = 0; await ana('nota', 'buscar casa'); assert.match(text(sock), /chave do cofre/);
    await ana('nota', 'fixar 1'); assert.equal(store.note('5511', 1).pinned, 1);
    await ana('nota', 'apagar 1'); assert.equal(store.summary('5511').notes, 0);
  });

  test('personal: afazeres com data, hábitos com sequência e objetivos com progresso', async () => {
    const { sock, as, store } = setup(), ana = as('5511');
    await ana('afazer', 'add pagar a luz 25/12'); await ana('afazer', 'add ligar para o banco ontem'); await ana('afazer', 'add data invalida 31/02');
    assert.deepEqual(store.todos('5511').map(t => [t.text, t.due_day]), [['pagar a luz', '2026-12-25'], ['ligar para o banco ontem', null], ['data invalida 31/02', null]], 'só data válida vira prazo; o resto fica no texto');
    await ana('afazer', 'feito 1'); assert.equal(store.todos('5511').length, 2);
    sock.sent.length = 0; await ana('afazer', 'todos'); assert.match(text(sock), /✔️ #1/);
    await ana('habito', 'novo beber água'); await ana('habito', 'novo beber água');
    assert.match(text(sock), /já tem um hábito/);
    const id = store.habits('5511')[0].id;
    store.checkHabit(id, '2026-12-08'); store.checkHabit(id, '2026-12-09');
    sock.sent.length = 0; await ana('habito', 'feito beber água'); assert.match(text(sock), /3 dia\(s\) seguidos/);
    sock.sent.length = 0; await ana('habito', 'feito beber água'); assert.match(text(sock), /já estava marcado/);
    assert.equal(P.streakOf(['2026-12-01', '2026-12-02'], '2026-12-10'), 0, 'sequência quebrada zera');
    await ana('objetivo', 'novo ler livros 12 livros'); sock.sent.length = 0;
    await ana('objetivo', 'somar 1 3'); assert.match(text(sock), /25%/);
    await ana('objetivo', 'somar 1 9'); assert.match(text(sock), /atingido/);
    await ana('objetivo', 'somar 99 1'); assert.match(text(sock), /não encontrado/);
  });

  test('personal: finanças em reais (centavos), resumo do mês, separado da WoK Coin', async () => {
    const { sock, as, store, db } = setup(), ana = as('5511');
    assert.equal(P.parseMoney('32,50'), 3250); assert.equal(P.parseMoney('1.500'), 150000); assert.equal(P.parseMoney('1.234,56'), 123456);
    assert.equal(P.parseMoney('R$ 10'), 1000); assert.equal(P.parseMoney('0'), null); assert.equal(P.parseMoney('-5'), null); assert.equal(P.parseMoney('abc'), null);
    assert.equal(P.parseMoney('0,001'), null);
    await ana('financas', 'entrada 1500 salario'); await ana('financas', 'saida 32,50 mercado'); await ana('financas', 'saida 100 lazer cinema');
    sock.sent.length = 0; await ana('financas', 'resumo');
    assert.match(text(sock), /R\$ 1\.500,00/); assert.match(text(sock), /R\$ 132,50/); assert.match(text(sock), /R\$ 1\.367,50/); assert.match(text(sock), /Não é WoK Coin/);
    assert.deepEqual(store.moneyTotals('5511', '2026-11'), [], 'outro mês não mistura');
    assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('users','gold_transactions')").get().n, 0, 'o banco de teste não tem tabelas de WoK: finanças não dependem delas');
    sock.sent.length = 0; await ana('financas', 'saida abc'); assert.match(text(sock), /Use/);
    await ana('financas', 'apagar 1'); assert.equal(store.money('5511', '2026-12').length, 2);
  });

  test('personal: flashcards com repetição espaçada (acerto sobe de caixa, erro volta) e foco usa o !lembrete', async () => {
    const { sock, as, store, executed } = setup(), ana = as('5511');
    await ana('flashcard', 'novo ingles | house | casa');
    sock.sent.length = 0; await ana('flashcard', 'estudar'); assert.match(text(sock), /house/);
    await ana('flashcard', 'acertei 1'); const c1 = store.card('5511', 1);
    assert.equal(c1.box, 1); assert.equal(c1.due_day, '2026-12-11'); assert.equal(c1.reviews, 1);
    sock.sent.length = 0; await ana('flashcard', 'estudar'); assert.match(text(sock), /Nada para revisar/);
    for (let i = 0; i < 8; i++) await ana('flashcard', 'acertei 1');
    assert.equal(store.card('5511', 1).box, 5, 'a caixa máxima é a 5'); assert.equal(store.card('5511', 1).due_day, '2027-01-14');
    await ana('flashcard', 'errei 1'); assert.equal(store.card('5511', 1).box, 0); assert.equal(store.card('5511', 1).due_day, '2026-12-10');
    sock.sent.length = 0; await as('5522')('flashcard', 'virar 1'); assert.match(text(sock), /não encontrada/i);
    await ana('foco', '25 5');
    assert.deepEqual(executed.map(e => [e.name, e.args[0]]), [['lembrete', '25m'], ['lembrete', '30m']]);
    sock.sent.length = 0; await ana('foco', '3 5'); assert.match(text(sock), /Use/); assert.equal(executed.length, 2);
    sock.sent.length = 0; await ana('planoestudo', '10h matematica, ingles, historia');
    assert.match(text(sock), /matematica.*3h15/); 
  });

  test('personal: !meusdados mostra, exporta só o que é seu e apaga com confirmação que expira', async () => {
    let clock = NOW;
    const db = memoryDb(), store = P.createPersonalStore(db, { now: () => clock }), sock = fakeSock();
    const c = P.createPersonalCommands({ store, now: () => clock });
    const as = sender => (command, argText) => c[command](sock, { jid: sender + '@s.whatsapp.net', sender: sender + '@s.whatsapp.net', isGroup: false, PREFIX: '!', args: argText ? argText.split(/\s+/) : [], argText });
    const ana = as('5511'), bia = as('5522');
    await ana('nota', 'add minha nota'); await ana('financas', 'saida 10 pao'); await bia('nota', 'nota da Bia');
    sock.sent.length = 0; await ana('meusdados', 'exportar');
    const file = JSON.parse(sock.sent[0].document.toString());
    assert.equal(file.notes.length, 1); assert.equal(file.notes[0].text, 'minha nota'); assert.equal(file.finance[0].cents, 1000);
    assert.doesNotMatch(JSON.stringify(file), /Bia|5522|5511/, 'o arquivo não traz número nem dados de outra pessoa');
    sock.sent.length = 0; await ana('meusdados', 'apagar confirmar'); assert.match(text(sock), /apaga \*todas\*/, 'sem pedir antes, não apaga');
    assert.equal(store.summary('5511').notes, 1);
    clock += 130_000; sock.sent.length = 0; await ana('meusdados', 'apagar confirmar');
    assert.equal(store.summary('5511').notes, 1, 'pedido vencido não vale');
    await ana('meusdados', 'apagar'); sock.sent.length = 0; await ana('meusdados', 'apagar confirmar');
    assert.match(text(sock), /apagados para sempre/); assert.equal(store.summary('5511').notes, 0); assert.equal(store.summary('5511').finance, 0);
    assert.equal(store.summary('5522').notes, 1, 'os dados da Bia continuam');
  });
}
