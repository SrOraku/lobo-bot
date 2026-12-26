'use strict';
// Fase H: voz e áudio (09), assistente de IA (14) e concierge com ações (15).
// Áudio e voz usam FFmpeg e espeak-ng reais (a voz é pulada se o motor não estiver instalado).
// A API Bronxys e a Groq são simuladas: nenhum teste chama a API real nem usa chave real.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { execFile } = require('node:child_process');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const A = require('../src/assistant/assistente');
const C = require('../src/persona/concierge-acoes');
const { createLocalMedia, audioFilter, FILTERS } = require('../src/commands/local-media');

const FFMPEG = require('@ffmpeg-installer/ffmpeg').path;
const GROUP = '120363000000000777@g.us', OTHER = '120363000000000778@g.us';
const ANA = '5511900000001@s.whatsapp.net', BETO = '5511900000002@s.whatsapp.net';
const KEY = 'CHAVE-FALSA-123';
// Os testes também rodam na hospedagem, onde o .env pode ter uma GROQ_API_KEY de verdade: aqui ela fica sempre desligada.
const NO_GROQ = { configured: () => false };

const plain = text => String(text).replace(/[`*_]/g, '');
const run = (file, args) => new Promise((resolve, reject) => execFile(file, args, { maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => error ? reject(error) : resolve(String(stderr))));
const tmp = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-fase-h-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
async function probe(file) {
  const out = await run(FFMPEG, ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-']);
  const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(out);
  return { seconds: Number(h) * 3600 + Number(m) * 60 + Number(s), mean: Number(/mean_volume: (-?[\d.]+) dB/.exec(out)[1]) };
}
function database(t) {
  const raw = new Database(':memory:');
  runMigrations(raw);
  t.after(() => raw.close());
  return { raw, api: { db: createScopedDatabase(raw) } };
}
function socket() {
  const sent = [];
  return { sent, sock: { sendMessage: async (jid, payload, options) => { sent.push({ jid, payload, options }); } }, last: () => sent.at(-1)?.payload.text || '' };
}
const ctx = (args = [], extra = {}) => ({ jid: GROUP, sender: ANA, isGroup: true, args, command: 'pergunta', PREFIX: '!', senderLevel: 0, msg: { key: { id: 'm1', remoteJid: GROUP, participant: ANA }, message: { conversation: '!x' } }, ...extra });
const quoting = text => ({ key: { id: 'm2', remoteJid: GROUP, participant: ANA }, message: { extendedTextMessage: { text: '!traduzir', contextInfo: { participant: BETO, quotedMessage: { conversation: text } } } } });

// ── 09: !efeito ──
test('Fase H: !efeito aceita rápido, limpar e velocidade de 0,5x a 2x, sem texto livre no FFmpeg', () => {
  assert.deepEqual(Object.keys(FILTERS), ['estourado', 'esquilo', 'grave', 'lento', 'rapido', 'limpar']);
  assert.equal(audioFilter(['RÁPIDO']), 'atempo=1.5');
  assert.equal(audioFilter(['semruido']), FILTERS.limpar);
  assert.equal(audioFilter(['velocidade', '1,25']), 'atempo=1.25');
  assert.equal(audioFilter(['velocidade', '2x']), 'atempo=2');
  for (const bad of [['velocidade', '3'], ['velocidade', '0.4'], ['velocidade', '1;rm -rf'], ['velocidade'], ['volume=9'], []]) assert.equal(audioFilter(bad), null, bad.join(' '));
});

test('Fase H: !efeito velocidade e limpar com FFmpeg real (duração e ruído medidos)', async t => {
  const dir = tmp(t);
  const tone = path.join(dir, 'tom.wav'), noise = path.join(dir, 'ruido.wav');
  await run(FFMPEG, ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-ar', '48000', tone]);
  await run(FFMPEG, ['-y', '-f', 'lavfi', '-i', 'anoisesrc=color=white:amplitude=0.05:d=2', '-ar', '48000', noise]);
  const context = args => ({ jid: GROUP, args, msg: { key: { id: 'e' }, message: { extendedTextMessage: { contextInfo: { participant: BETO, quotedMessage: { audioMessage: {} } } } } } });
  async function apply(file, args) {
    const f = socket();
    await createLocalMedia({ read: async () => fs.readFileSync(file) })('efeito')(f.sock, context(args));
    const voice = f.sent.find(item => item.payload.audio)?.payload;
    assert.ok(voice, args.join(' '));
    assert.equal(voice.audio.subarray(0, 4).toString(), 'OggS');
    assert.equal(voice.ptt, true);
    const out = path.join(dir, args.join('-') + '.ogg');
    fs.writeFileSync(out, voice.audio);
    return probe(out);
  }
  const fast = await apply(tone, ['velocidade', '2']);
  assert.ok(fast.seconds > 0.85 && fast.seconds < 1.2, 'velocidade 2: ~1 s, veio ' + fast.seconds);
  const slow = await apply(tone, ['velocidade', '0.5']);
  assert.ok(slow.seconds > 3.7 && slow.seconds < 4.3, 'velocidade 0.5: ~4 s, veio ' + slow.seconds);
  const before = (await probe(noise)).mean, after = (await apply(noise, ['limpar'])).mean;
  assert.ok(before - after >= 10, `limpeza tirou ${before - after} dB de ruído`);
  const f = socket();
  await createLocalMedia({ read: async () => assert.fail('opção inválida não baixa a mídia') })('efeito')(f.sock, context(['velocidade', '5']));
  assert.match(plain(f.last()), /velocidade 0\.5 a 2/);
});

// ── 14: banco do assistente ──
test('Fase H: limite diário por chat — reserva, desligado com 0, devolução, virada do dia e isolamento', t => {
  const { api, raw } = database(t);
  let clock = Date.parse('2026-12-13T12:00:00Z');
  const s = A.createStore(api, { now: () => clock });
  assert.deepEqual(s.settings(GROUP), { ia: A.DEFAULT_LIMITS.ia, voz: A.DEFAULT_LIMITS.voz, voice: 'padrao' });
  s.setLimit(GROUP, 'ia', 2, ANA);
  assert.deepEqual(s.consume(GROUP, 'ia'), { used: 1, limit: 2 });
  assert.deepEqual(s.consume(GROUP, 'ia'), { used: 2, limit: 2 });
  assert.throws(() => s.consume(GROUP, 'ia'), { code: 'ASSIST_LIMIT' });
  s.refund(GROUP, 'ia');
  assert.equal(s.used(GROUP, 'ia'), 1);
  assert.equal(s.used(OTHER, 'ia'), 0, 'outro grupo não é afetado');
  assert.deepEqual(s.consume(OTHER, 'ia'), { used: 1, limit: A.DEFAULT_LIMITS.ia });
  s.setLimit(GROUP, 'voz', 0, ANA);
  assert.throws(() => s.consume(GROUP, 'voz'), { code: 'ASSIST_OFF' });
  for (const bad of [-1, 501, 'abc', 1.5]) assert.throws(() => s.setLimit(GROUP, 'ia', bad, ANA), { code: 'ASSIST_LIMIT_VALUE' });
  clock = Date.parse('2026-12-14T02:59:00Z'); // ainda dia 13 em Brasília
  assert.equal(s.used(GROUP, 'ia'), 1);
  clock = Date.parse('2026-12-14T03:01:00Z'); // meia-noite em Brasília: zera
  assert.equal(s.used(GROUP, 'ia'), 0);
  s.consume(GROUP, 'ia');
  clock += 10 * 86400000;
  s.consume(GROUP, 'ia');
  assert.equal(raw.prepare('SELECT COUNT(*) n FROM assistant_usage WHERE chat_jid=?').get(GROUP).n, 1, 'contagens antigas (mais de 8 dias) são apagadas');
  assert.equal(s.mode(GROUP, ANA), 'geral');
  assert.equal(s.setMode(GROUP, ANA, 'Programação'), 'programador');
  assert.equal(s.mode(GROUP, ANA), 'programador');
  assert.equal(s.mode(OTHER, ANA), 'geral', 'o modo é por chat');
  assert.throws(() => s.setMode(GROUP, ANA, 'hacker'), { code: 'ASSIST_MODE' });
  assert.equal(s.setVoice(GROUP, 'mulher', ANA), 'feminina');
  assert.throws(() => s.setVoice(GROUP, 'pt-br; rm', ANA), { code: 'ASSIST_VOICE' });
  const columns = raw.prepare("SELECT group_concat(name) n FROM pragma_table_info('assistant_usage')").get().n;
  assert.equal(columns, 'chat_jid,day,kind,used', 'só contagens: nenhuma pergunta ou resposta no banco');
});

test('Fase H: contexto curto — desligado por padrão, 3 trocas, expira em 30 min e some ao limpar', () => {
  let clock = 0;
  const m = A.createMemory({ now: () => clock });
  m.remember(GROUP, ANA, 'p0', 'r0');
  assert.equal(m.enabled(GROUP, ANA), false);
  assert.deepEqual(m.turns(GROUP, ANA), [], 'sem ligar, nada é guardado');
  m.enable(GROUP, ANA, true);
  for (let i = 1; i <= 4; i++) { clock += 1000; m.remember(GROUP, ANA, 'pergunta ' + i, 'resposta ' + i); }
  assert.deepEqual(m.turns(GROUP, ANA).map(turn => turn.q), ['pergunta 2', 'pergunta 3', 'pergunta 4']);
  assert.deepEqual(m.turns(OTHER, ANA), []);
  assert.deepEqual(m.turns(GROUP, BETO), []);
  m.remember(GROUP, ANA, 'x'.repeat(900), 'y');
  assert.ok(m.turns(GROUP, ANA).at(-1).q.length <= 280);
  clock += 31 * 60 * 1000;
  assert.deepEqual(m.turns(GROUP, ANA), [], 'expira em 30 minutos');
  m.remember(GROUP, ANA, 'a', 'b');
  assert.equal(m.clear(GROUP, ANA), 1);
  assert.equal(m.enabled(GROUP, ANA), true);
  m.enable(GROUP, ANA, false);
  assert.equal(m.enabled(GROUP, ANA), false);
});

test('Fase H: montagem da pergunta e leitura da resposta da API', () => {
  assert.equal(A.buildQuery({ question: 'oi' }), 'oi');
  const q = A.buildQuery({ mode: 'professor', question: 'o que é fotossíntese?', turns: [{ q: 'antes', a: 'depois' }] });
  assert.match(q, /^Explique como um professor/);
  assert.match(q, /Conversa anterior \(só para contexto\):\nPessoa: antes\nAssistente: depois/);
  assert.match(q, /Pergunta atual:\no que é fotossíntese\?$/);
  assert.match(A.buildQuery({ mode: 'tradutor', question: '', quoted: 'good morning' }), /Responda só com a tradução\.\n\ngood morning$/);
  const long = A.buildQuery({ question: 'x'.repeat(1000), turns: Array.from({ length: 3 }, () => ({ q: 'q'.repeat(280), a: 'a'.repeat(280) })) });
  assert.ok(long.length <= 2000);
  assert.match(long, /x{1000}$/, 'a pergunta atual nunca é cortada: o contexto sai primeiro');
  assert.equal(A.answerText({ status: true, resposta: 'Olá!' }), 'Olá!');
  assert.equal(A.answerText({ resultado: { texto: 'aninhado' } }), 'aninhado');
  assert.equal(A.answerText('direto'), 'direto');
  assert.equal(A.answerText({ outra: 1 }), '');
  assert.equal(A.modeOf('Tradução'), 'tradutor');
  assert.equal(A.voiceOf('robótica'), 'robo');
});

// ── 14: comandos de IA com a API simulada ──
function assistant(t, { configured = true, answer = 'Resposta da IA', fail = null, engine = () => null, speak, previousTranscribe, receive, upload, groq = NO_GROQ } = {}) {
  const { api } = database(t);
  const calls = [];
  let clock = Date.parse('2026-12-13T12:00:00Z');
  const store = A.createStore(api, { now: () => clock });
  const client = {
    configured: () => configured,
    json: async (endpoint, params) => { calls.push({ endpoint, params }); if (fail) throw Error(fail); return typeof answer === 'function' ? answer(params) : { status: true, resposta: answer }; },
    upload: upload || (async () => ({ texto: 'bom dia alcateia hoje tem reunião às oito' })),
  };
  const a = A.createAssistant({ store: () => store, memory: A.createMemory({ now: () => clock }), client: () => client, groq, getKey: () => KEY, engine, speak, previousTranscribe, receive });
  return { a, store, calls, advance: ms => { clock += ms; } };
}

test('Fase H: !pergunta sem chave diz "indisponível" e não gasta o limite', async t => {
  const h = assistant(t, { configured: false });
  const f = socket();
  await h.a.pergunta(f.sock, ctx(['oi']));
  assert.match(f.last(), /IA indisponível/);
  assert.match(f.last(), /Nada é simulado/);
  assert.equal(h.calls.length, 0);
  assert.equal(h.store.used(GROUP, 'ia'), 0);
});

test('Fase H: !pergunta com modo, aviso de IA, uso do dia, chave protegida e limite', async t => {
  const h = assistant(t, { answer: 'A fotossíntese… chave ' + KEY });
  const f = socket();
  await h.a.pergunta(f.sock, ctx(['professor:', 'o', 'que', 'é', 'fotossíntese?']));
  assert.equal(h.calls[0].endpoint, 'PERGUNTE_E_EU_RESPONDO');
  assert.match(h.calls[0].params.q, /^Explique como um professor[\s\S]*o que é fotossíntese\?$/);
  assert.match(f.last(), /🎓 _Professor_/);
  assert.match(f.last(), /pode conter erros\. Não pesquisa na web nem cita fontes/);
  assert.match(f.last(), /Uso de hoje neste chat: 1\/30/);
  assert.ok(!f.last().includes(KEY), 'a chave nunca aparece na resposta');
  await h.a.pergunta(f.sock, ctx(['resumo', 'do', 'filme']));
  assert.equal(h.calls[1].params.q, 'resumo do filme', 'sem dois-pontos, a palavra é parte da pergunta');
  h.store.setLimit(GROUP, 'ia', 2, ANA);
  await h.a.pergunta(f.sock, ctx(['de', 'novo']));
  assert.match(f.last(), /Limite diário atingido neste chat \(2\/2\)/);
  assert.equal(h.calls.length, 2, 'acima do limite a API não é chamada');
  await h.a.pergunta(f.sock, ctx([]));
  assert.match(f.last(), /MODOS DA IA/);
  await h.a.pergunta(f.sock, ctx(['x'.repeat(1001)]));
  assert.match(f.last(), /máximo 1000/);
});

test('Fase H: !traduzir usa a mensagem respondida; contexto só entra para quem liga', async t => {
  const h = assistant(t, { answer: params => ({ resposta: 'eco: ' + params.q.slice(-20) }) });
  const f = socket();
  await h.a.traduzir(f.sock, ctx([], { msg: quoting('good morning, pack') }));
  assert.match(h.calls[0].params.q, /Responda só com a tradução\.\n\ngood morning, pack$/);
  assert.match(f.last(), /🌎 _Tradutor_/);
  await h.a.pergunta(f.sock, ctx(['primeira']));
  await h.a.pergunta(f.sock, ctx(['segunda']));
  assert.ok(!h.calls[2].params.q.includes('Conversa anterior'), 'contexto desligado por padrão');
  await h.a.contextoia(f.sock, ctx(['on']));
  assert.match(f.last(), /Fica só na memória/);
  await h.a.pergunta(f.sock, ctx(['terceira']));
  await h.a.pergunta(f.sock, ctx(['quarta']));
  assert.match(h.calls[4].params.q, /Pessoa: terceira\nAssistente: eco: /);
  await h.a.pergunta(f.sock, ctx(['oi'], { sender: BETO }));
  assert.ok(!h.calls[5].params.q.includes('Conversa anterior'), 'o contexto é de cada pessoa');
  await h.a.limparcontexto(f.sock, ctx());
  assert.match(f.last(), /Contexto apagado/);
  await h.a.pergunta(f.sock, ctx(['quinta']));
  assert.ok(!h.calls[6].params.q.includes('Conversa anterior'));
  await h.a.modoia(f.sock, ctx(['curto']));
  await h.a.pergunta(f.sock, ctx(['sexta']));
  assert.match(h.calls[7].params.q, /^Responda em no máximo 3 frases\./);
  await h.a.corrigir(f.sock, ctx([]));
  assert.match(f.last(), /Envie o texto ou responda/);
});

test('Fase H: falha de chave devolve a reserva; outras falhas não', async t => {
  const h = assistant(t, { fail: 'BRONXYS_KEY' });
  const f = socket();
  await h.a.pergunta(f.sock, ctx(['oi']));
  assert.match(f.last(), /não está configurada/);
  assert.equal(h.store.used(GROUP, 'ia'), 0);
  const g = assistant(t, { fail: 'BRONXYS_TIMEOUT' });
  await g.a.pergunta(f.sock, ctx(['oi']));
  assert.match(f.last(), /demorou demais/);
  assert.equal(g.store.used(GROUP, 'ia'), 1);
});

test('Groq: pedido no formato certo; erros viram códigos e nunca carregam a chave', async () => {
  const env = { GROQ_API_KEY: ' gsk_FALSA ' }, sent = [];
  let respond = () => ({ status: 200, data: { choices: [{ message: { content: ' Oi, alcateia! ' } }] } });
  const groq = A.createGroq({ env, request: async options => { sent.push(options); return respond(); } });
  assert.equal(groq.configured(), true);
  assert.equal(A.createGroq({ env: {} }).configured(), false, 'sem chave, a Groq fica desligada');
  assert.equal(await groq.ask('bom dia'), 'Oi, alcateia!');
  assert.equal(sent[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(sent[0].headers.Authorization, 'Bearer gsk_FALSA');
  assert.equal(sent[0].data.model, 'openai/gpt-oss-120b');
  assert.equal(sent[0].data.include_reasoning, false);
  assert.deepEqual(sent[0].data.messages.map(message => message.role), ['system', 'user']);
  assert.equal(sent[0].data.messages[1].content, 'bom dia');
  env.GROQ_MODEL = 'outro/modelo';
  await groq.ask('oi');
  assert.equal(sent[1].data.model, 'outro/modelo');
  assert.ok(!('reasoning_effort' in sent[1].data), 'opções do gpt-oss não vão para outros modelos');
  const empty = { choices: [{ message: { content: '' } }] };
  for (const [status, data, code] of [[401, {}, 'GROQ_AUTH'], [403, {}, 'GROQ_AUTH'], [429, {}, 'GROQ_QUOTA'], [500, {}, 'GROQ_SERVICE'], [200, empty, 'GROQ_RESPONSE'], [200, null, 'GROQ_RESPONSE']]) {
    respond = () => ({ status, data });
    await assert.rejects(groq.ask('oi'), { message: code });
  }
  for (const [reason, code] of [['ECONNABORTED', 'GROQ_TIMEOUT'], ['ENOTFOUND', 'GROQ_SERVICE']]) {
    respond = () => { throw Object.assign(Error('falha gsk_FALSA'), { code: reason, config: sent[0] }); };
    const failure = await groq.ask('oi').catch(error => error);
    assert.equal(failure.message, code);
    assert.ok(!failure.config && !String(failure.stack).includes('gsk_FALSA'), 'a chave não sai no erro');
  }
});

test('Groq responde primeiro; se falhar, a API Bronxys assume sem gastar outro uso', async t => {
  let fail = null;
  const asked = [], groq = { configured: () => true, ask: async query => { asked.push(query); if (fail) throw Error(fail); return 'Resposta da Groq'; } };
  const f = socket(), h = assistant(t, { groq });
  await h.a.pergunta(f.sock, ctx(['curto:', 'oi']));
  assert.match(asked[0], /^Responda em no máximo 3 frases\.\n\noi$/);
  assert.match(f.last(), /Resposta da Groq[\s\S]*gerada por IA \(Groq\)/);
  assert.equal(h.calls.length, 0, 'com a Groq no ar, a API Bronxys não é chamada');
  await h.a.limiteia(f.sock, ctx());
  assert.match(plain(f.last()), /1\/30 hoje • Groq \(reserva: API Bronxys\)/);
  fail = 'GROQ_QUOTA';
  await h.a.pergunta(f.sock, ctx(['oi']));
  assert.match(f.last(), /Resposta da IA[\s\S]*gerada por IA \(API Bronxys\)/);
  assert.equal(h.calls.length, 1);
  assert.equal(h.store.used(GROUP, 'ia'), 2, 'a troca não gasta outro uso');
  const both = assistant(t, { groq, fail: 'BRONXYS_AUTH' });
  await both.a.pergunta(f.sock, ctx(['oi']));
  assert.match(f.last(), /limite de uso da Groq acabou/, 'se as duas falham, vale o motivo da principal');
  assert.equal(both.calls.length, 1);
  // Só a Groq configurada: funciona sem a API Bronxys e mostra o motivo quando falha.
  const only = assistant(t, { groq, configured: false });
  await only.a.pergunta(f.sock, ctx(['oi']));
  assert.match(f.last(), /limite de uso da Groq acabou/);
  fail = null;
  await only.a.pergunta(f.sock, ctx(['oi']));
  assert.match(f.last(), /Resposta da Groq/);
  assert.equal(only.calls.length, 0);
});

test('Fase H: !limiteia — membro só consulta; admin do grupo muda; no privado só o dono', async t => {
  const h = assistant(t);
  const f = socket();
  await h.a.limiteia(f.sock, ctx(['50']));
  assert.match(f.last(), /Só administradores/);
  assert.equal(h.store.settings(GROUP).ia, 30);
  await h.a.limiteia(f.sock, ctx(['50'], { senderLevel: 1 }));
  assert.equal(h.store.settings(GROUP).ia, 50);
  await h.a.limiteia(f.sock, ctx(['voz', '0'], { senderLevel: 1 }));
  assert.equal(h.store.settings(GROUP).voz, 0);
  await h.a.limiteia(f.sock, ctx(['9999'], { senderLevel: 1 }));
  assert.match(f.last(), /de 0 \(desligado\) a 500/);
  const dm = { jid: ANA, isGroup: false, msg: { key: { id: 'p', remoteJid: ANA } } };
  await h.a.limiteia(f.sock, ctx(['400'], { ...dm, senderLevel: 1 }));
  assert.match(f.last(), /só o dono/);
  await h.a.limiteia(f.sock, ctx(['400'], { ...dm, senderLevel: 3 }));
  assert.equal(h.store.settings(ANA).ia, 400);
  await h.a.limiteia(f.sock, ctx());
  assert.match(f.last(), /IA E VOZ NESTE CHAT/);
  assert.match(plain(f.last()), /IA \(!pergunta\): 0\/50 hoje/);
  assert.match(plain(f.last()), /Voz \(!falar\): 🔇 indisponível/);
});

// ── 09: voz ──
test('Fase H: !falar sem motor de voz diz "indisponível" e não gasta o limite', async t => {
  const h = assistant(t, { engine: () => null, speak: async () => assert.fail('sem motor não sintetiza') });
  const f = socket();
  await h.a.falar(f.sock, ctx(['bom', 'dia']));
  assert.match(f.last(), /Voz indisponível/);
  assert.match(f.last(), /Nada é simulado/);
  assert.equal(h.store.used(GROUP, 'voz'), 0);
  await h.a.falar(f.sock, ctx(['x'.repeat(301)]));
  assert.match(f.last(), /máximo 300/);
  await h.a.voz(f.sock, ctx());
  assert.match(f.last(), /Motor:\* indisponível/);
});

test('Fase H: !setvoz só para admins; !falar usa a voz do chat e respeita o limite', async t => {
  const spoken = [];
  const h = assistant(t, { engine: () => '/usr/bin/espeak-ng', speak: async (text, voice) => { spoken.push({ text, voice }); return Buffer.from('OggS-falso'); } });
  const f = socket();
  await h.a.setvoz(f.sock, ctx(['grave']));
  assert.match(f.last(), /Só administradores/);
  await h.a.setvoz(f.sock, ctx(['grave'], { senderLevel: 1 }));
  assert.equal(h.store.settings(GROUP).voice, 'grave');
  await h.a.falar(f.sock, ctx(['Olá', '*alcateia*', 'https://exemplo.com', '@5511900000002']));
  assert.deepEqual(spoken, [{ text: 'Olá alcateia link', voice: 'grave' }]);
  assert.equal(f.sent.at(-1).payload.ptt, true);
  assert.equal(f.sent.at(-1).payload.mimetype, 'audio/ogg; codecs=opus');
  h.store.setLimit(GROUP, 'voz', 1, ANA);
  await h.a.falar(f.sock, ctx(['de', 'novo']));
  assert.match(f.last(), /Limite diário atingido/);
  assert.equal(spoken.length, 1);
});

test('Fase H: voz real com espeak-ng (pulado se o motor não estiver instalado)', async t => {
  const engine = A.findEngine();
  if (!engine) return t.skip('espeak-ng/espeak não instalado nesta máquina');
  const dir = tmp(t);
  for (const voice of Object.keys(A.VOICES)) {
    const audio = await A.synthesize('Bom dia, alcateia! -v pt; rm -rf /', voice, { engine, tempRoot: dir });
    assert.equal(audio.subarray(0, 4).toString(), 'OggS', voice);
    const file = path.join(dir, voice + '.ogg');
    fs.writeFileSync(file, audio);
    const { seconds } = await probe(file);
    assert.ok(seconds > 0.8 && seconds < 15, `${voice}: ${seconds} s`);
  }
  assert.deepEqual(fs.readdirSync(dir).filter(name => name.startsWith('lobo-voz-')), [], 'pastas temporárias apagadas');
});

test('Fase H: !transcrever resumo passa a transcrição pela IA; sem opção usa o comando original', async t => {
  let original = 0;
  const h = assistant(t, {
    receive: async () => ({ kind: 'audio', buffer: Buffer.from('a'), mime: 'audio/ogg' }),
    previousTranscribe: async () => { original++; },
    answer: params => ({ resposta: params.q.startsWith('Resuma') ? '• reunião às oito' : '?' }),
  });
  const f = socket();
  await h.a.transcrever(f.sock, ctx([]));
  assert.equal(original, 1);
  await h.a.transcrever(f.sock, ctx(['resumo']));
  assert.match(f.last(), /Transcrição\*\nbom dia alcateia/);
  assert.match(f.last(), /Resumo\*\n• reunião às oito/);
  assert.match(h.calls[0].params.q, /^Resuma o texto/);
  assert.equal(h.store.used(GROUP, 'ia'), 1);
  const g = assistant(t, { receive: async () => ({ kind: 'image', buffer: Buffer.from('i'), mime: 'image/jpeg' }) });
  await g.a.transcrever(f.sock, ctx(['traduzir']));
  assert.match(f.last(), /Responda a um áudio ou vídeo/);
  assert.equal(g.store.used(GROUP, 'ia'), 0, 'sem áudio, a reserva volta');
});

// ── 15: concierge com ações ──
test('Fase H: frases que viram ação — e as que nunca viram', () => {
  const id = text => { const parsed = C.parseAction(text); return parsed?.action?.id || (parsed?.ambiguous ? 'AMBIGUO' : parsed?.schedule ? 'AGENDAR' : null); };
  const cases = {
    'fecha o grupo': 'fechar', 'Fecha o grupo por favor': 'fechar', 'pode abrir o grupo?': 'abrir', 'liga o antilink': 'antilink-on',
    'desliga o anti-link': 'antilink-off', 'ativa o anti spam': 'antispam-on', 'desativa antiflood': 'antiflood-off',
    'pausa as automações': 'pausar', 'religa as automações': 'retomar', 'liga o modo emergência': 'emergencia-on', 'encerra a emergência': 'emergencia-off',
    'não fecha o grupo': null, 'nunca abre o grupo': null, 'como faço pra fechar o grupo?': null, 'qual comando fecha o grupo': null,
    'o grupo fecha cedo': null, 'fechou o grupo?': null, 'bane o fulano': null, 'remove ele do grupo': null, 'adverte o beto': null,
    'promove a ana': null, 'abre a porta': null, '': null,
    'fecha o grupo às 22h': 'AGENDAR', 'abre o grupo amanhã': 'AGENDAR', 'fecha o grupo e liga o antilink': 'AMBIGUO',
  };
  for (const [text, expected] of Object.entries(cases)) assert.equal(id(text), expected, text);
  for (const action of C.ACTIONS) assert.ok(!/^(ban|kick|remover|advertir|promover|rebaixar|add|mute|limparinatividade)$/.test(action.command), action.command);
});

test('Fase H: pedido pendente — só quem pediu, no mesmo grupo, uma vez e por 60 s', () => {
  let clock = 0;
  const p = C.createPending({ now: () => clock });
  p.propose(GROUP, ANA, C.ACTIONS[0]);
  assert.equal(p.take(GROUP, BETO), null);
  assert.equal(p.take(OTHER, ANA), null);
  assert.equal(p.take(GROUP, ANA).command, 'fechargrupo');
  assert.equal(p.take(GROUP, ANA), null, 'confirmar duas vezes não repete');
  p.propose(GROUP, ANA, C.ACTIONS[1]);
  clock += C.CONFIRM_MS + 1;
  assert.equal(p.take(GROUP, ANA), null, 'expirou');
  p.propose(GROUP, ANA, C.ACTIONS[0]);
  assert.equal(p.cancel(GROUP, ANA), true);
  assert.equal(p.take(GROUP, ANA), null);
});

test('Fase H: concierge propõe só para admins e executa só depois do !confirmar da mesma pessoa', async () => {
  const executed = [];
  const levels = { [ANA]: 1, [BETO]: 0 };
  const c = C.createConcierge({
    levelOf: async (_sock, sender) => levels[sender] ?? 0,
    execute: async (name, _sock, context, options) => { executed.push({ name, args: context.args, body: context.body, sender: context.sender, options }); },
    exists: name => name !== 'agendargrupo-inexistente',
    prefix: () => '!',
  });
  const f = socket();
  assert.equal(await c.propose(f.sock, { jid: ANA, sender: ANA, text: 'fecha o grupo' }), null, 'no privado não há ação');
  assert.equal(await c.propose(f.sock, { jid: GROUP, sender: ANA, text: 'me conta uma piada' }), null);
  assert.match(await c.propose(f.sock, { jid: GROUP, sender: BETO, text: 'fecha o grupo' }), /só administradores podem pedir ações ao Lobo\.\n_Nada foi feito\._/);
  assert.equal(c.pending.peek(GROUP, BETO), null);
  const proposal = await c.propose(f.sock, { jid: GROUP, sender: ANA, text: 'liga o antilink' });
  assert.match(proposal, /Confirma\?\* Vou \*ligar o AntiLink\* com \*!antilink on\*/);
  assert.match(proposal, /!confirmar\* — executa \(só você, em até 60 s\)/);
  assert.equal(executed.length, 0, 'nada roda antes de confirmar');
  await c.confirmar(f.sock, ctx([], { sender: BETO }));
  assert.match(f.last(), /Nada para confirmar/);
  assert.equal(executed.length, 0, 'outra pessoa não confirma o pedido de quem pediu');
  await c.confirmar(f.sock, ctx([], { sender: ANA }));
  assert.deepEqual(executed, [{ name: 'antilink', args: ['on'], body: '!antilink on', sender: ANA, options: { chained: true } }]);
  await c.confirmar(f.sock, ctx([], { sender: ANA }));
  assert.equal(executed.length, 1);
  await c.propose(f.sock, { jid: GROUP, sender: ANA, text: 'fecha o grupo' });
  await c.cancelar(f.sock, ctx([], { sender: ANA }));
  assert.match(f.last(), /Pedido cancelado/);
  await c.confirmar(f.sock, ctx([], { sender: ANA }));
  assert.equal(executed.length, 1);
  assert.match(await c.propose(f.sock, { jid: GROUP, sender: ANA, text: 'fecha o grupo às 23h' }), /Eu só executo na hora/);
  assert.equal(c.pending.peek(GROUP, ANA), null);
});

// Registro real carregado com dependências isoladas (mesmo método do teste de identidade do dono).
function isolated(relative, mocks) {
  const filename = path.join(__dirname, '..', relative);
  const loaded = new Module(filename, module);
  const native = Module.createRequire(filename);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = name => Object.hasOwn(mocks, name) ? mocks[name] : native(name);
  loaded._compile(fs.readFileSync(filename, 'utf8'), filename);
  return loaded.exports;
}

test('Fase H: comando confirmado pula só o anti-flood; permissão e ativação continuam valendo', async () => {
  const LEVELS = { USER: 0, GROUP_ADMIN: 1, BOT_ADMIN: 2, OWNER: 3 };
  const replies = [], ran = [], gates = [];
  let floodChecks = 0;
  const registry = isolated('src/core/commandRegistry.js', {
    '../middlewares/permissions': { LEVELS, LEVEL_NAMES: { 1: 'Admin' }, resolveLevel: async (_sock, sender) => (sender === ANA ? 1 : 0) },
    '../config': { get: key => ({ PREFIX: '!' }[key] || '') },
    '../middlewares/rateLimit': { checkRateLimit: () => { floodChecks++; return { allowed: false, reason: 'cooldown' }; } },
    '../middlewares/command-limits': { createCommandLimiter: () => ({ check: () => ({ allowed: true }) }) },
    './eventBus': { bus: { emit() {} }, EVENTS: {} },
    '../config/logger': { logCommand() {}, logError() {} },
    './response': { noPermission: () => 'SEM PERMISSÃO', error: title => title, warn: title => title },
    '../ui/reactions': { reactions: { run: (_, __, ___, go) => go() } },
    './pluginLoader': { getPluginCommands: () => ({}) },
    '../commands/shortcuts': { resolveInput: (command, args) => ({ command, args }) },
    '../activations/gate': { checkActivation: async (_sock, context, name) => { gates.push(name); return true; } },
  });
  registry.register({ name: 'acaoteste', minLevel: LEVELS.GROUP_ADMIN, handler: async (_sock, context) => { ran.push(context.sender); } });
  const sock = { sendMessage: async (_jid, content) => { replies.push(content.text); } };
  const base = sender => ({ jid: GROUP, sender, isGroup: false, args: [], msg: { key: { id: 'r' } } });
  await registry.execute('acaoteste', sock, base(ANA));
  assert.deepEqual(ran, [], 'caminho normal: o anti-flood barra');
  assert.equal(floodChecks, 1);
  await registry.execute('acaoteste', sock, base(ANA), { chained: true });
  assert.deepEqual(ran, [ANA], 'confirmado: roda');
  assert.equal(floodChecks, 1, 'o anti-flood é o único passo pulado');
  await registry.execute('acaoteste', sock, base(BETO), { chained: true });
  assert.deepEqual(ran, [ANA], 'sem permissão continua sem permissão');
  assert.equal(replies.at(-1), 'SEM PERMISSÃO');
  assert.deepEqual(gates, ['acaoteste', 'acaoteste', 'acaoteste'], 'a ativação é conferida em todas');
});

test('Fase H: "lobo, fecha o grupo" no Lobo Vivo vira proposta; conversa comum segue igual', async t => {
  const { createStore, createLoboVivo } = require('../src/persona/lobo-vivo');
  const raw = new Database(':memory:');
  t.after(() => raw.close());
  raw.exec(require('../src/config/migrations/034-lobo-vivo').up);
  raw.exec('CREATE TABLE fun_members(chat_jid TEXT, member_key TEXT, status TEXT, admin_blocked INTEGER DEFAULT 0)');
  raw.exec('CREATE TABLE universal_wallet_aliases(chat_jid TEXT, user_jid TEXT, wallet_jid TEXT)');
  const now = () => Date.parse('2026-12-13T13:00:00Z');
  const asked = [];
  const actions = { propose: async (_sock, request) => { asked.push(request.text); return /fecha o grupo/.test(request.text) ? 'PROPOSTA' : null; } };
  const lobo = createLoboVivo({ store: createStore(raw, { now }), enabled: () => true, now, random: () => 0, actions: () => actions });
  const sent = [];
  const sock = { user: { id: '5543000000000:9@s.whatsapp.net' }, sendMessage: async (_jid, content) => { sent.push(content.text); } };
  let n = 0;
  const say = text => lobo.handle(sock, { key: { id: 'L' + ++n, remoteJid: GROUP, participant: ANA }, message: { conversation: text } }, { jid: GROUP, sender: ANA, pushName: 'Ana', body: text, msgType: 'conversation' });
  assert.equal(await say('lobo, fecha o grupo'), true);
  assert.equal(sent.at(-1), 'PROPOSTA');
  assert.deepEqual(asked, ['fecha o grupo'], 'o chamado "lobo," sai antes da análise');
  sent.length = 0;
  await new Promise(resolve => setTimeout(resolve, 0));
  const later = createLoboVivo({ store: createStore(raw, { now: () => now() + 60000 }), enabled: () => true, now: () => now() + 60000, random: () => 0, actions: () => actions });
  await later.handle(sock, { key: { id: 'L99', remoteJid: GROUP, participant: BETO }, message: { conversation: 'lobo, tudo bem?' } }, { jid: GROUP, sender: BETO, pushName: 'Beto', body: 'lobo, tudo bem?', msgType: 'conversation' });
  assert.ok(sent.length === 1 && sent[0] !== 'PROPOSTA', 'conversa normal continua');
});
