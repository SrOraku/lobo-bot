'use strict';
// Licença da instalação (Painel Lobo Bot, chave LOBO2): o dono (BOT_OWNER) resgata UMA chave e o bot funciona para
// todos até vencer. Tudo com o código real; só o WhatsApp é simulado (sock falso) e o relógio é controlado.
// As chaves são assinadas aqui com um par Ed25519 de teste, como o painel faria com a chave privada dele.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const L = require('../src/licensing/paid-access');

const DAY = L.DAY;
const OWNER = '5511987654321';          // BOT_OWNER (com o nono dígito)
const OWNER_8 = '551187654321';         // o mesmo número, sem o nono dígito
const CREATOR = require('../src/config/creator').number;
const MEMBER = '5511911112222', ADMIN = '5511933334444', EXTRA_OWNER = '5511955556666', STRANGER = '5521977778888';
const GROUP = '120363000000000001@g.us', GROUP2 = '120363000000000002@g.us';
const T0 = Date.parse('2027-03-10T15:00:00Z'); // 12h em Brasília
const SEC = ms => Math.floor(ms / 1000);

const pair = crypto.generateKeyPairSync('ed25519');
const PEM = pair.publicKey.export({ type: 'spki', format: 'pem' });
const intruder = crypto.generateKeyPairSync('ed25519'); // outra chave privada: assinatura que não confere
const segmentOf = payload => Buffer.from(JSON.stringify(payload)).toString('base64url');
function sign(payload, privateKey = pair.privateKey) {
  const segment = typeof payload === 'string' ? payload : segmentOf(payload);
  return `LOBO2.${segment}.${crypto.sign(null, Buffer.from(`LOBO2.${segment}`), privateKey).toString('base64url')}`;
}
let seq = 0;
const keyFor = ({ own = OWNER, days = 30, iat = SEC(T0), id = `chave-${++seq}-teste`, privateKey } = {}) => sign({ v: 2, id, own, days, iat }, privateKey);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-licenca-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
after(() => { const id = require.resolve('../src/utils/database'); if (require.cache[id]) try { require.cache[id].exports.db.close(); } catch { /* já fechado */ } });
let box = 0;
const newDir = () => { const dir = path.join(tmp, `caso-${++box}`); fs.mkdirSync(dir, { recursive: true }); return dir; };

// Quem mandou: nos testes comuns o telefone vem do JID; REAL usa o reconhecimento de verdade (telefone ou LID).
const REAL = Symbol('reconhecimento real');
const phoneOf = ctx => /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(String(ctx.sender || ''))?.[1] || null;
const byJid = async (_sock, ctx) => ({ conflict: false, phone: phoneOf(ctx) });
function make({ publicKey = PEM, dir = newDir(), owner = OWNER, clock = { t: T0 }, identify = byJid, resolve = async () => ({ conflict: true, phone: null }), store } = {}) {
  const file = path.join(dir, 'licenca.json');
  const logs = [], notices = [], state = { owner };
  const lic = L.createLicense({
    publicKey, file, store, now: () => clock.t, log: (level, data, message) => logs.push({ level, data, message }),
    notify: message => notices.push(message), owner: () => state.owner, creator: () => CREATOR,
    identify: identify === REAL ? undefined : identify, resolve, prefix: () => '!',
  });
  const restart = () => make({ publicKey, dir, owner: state.owner, clock, identify, resolve });
  return { lic, file, dir, clock, logs, notices, state, restart };
}

function fakeSock(extra = {}) {
  const sent = [];
  return {
    sent, user: { id: '5511900000999:7@s.whatsapp.net' },
    sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return { key: { id: `bot-${sent.length}`, fromMe: true, remoteJid: jid } }; },
    ...extra,
  };
}
const flat = text => String(text || '').replace(/[*_`]/g, '').replace(/\s+/g, ' ');
const texts = sock => sock.sent.filter(m => m.content.text).map(m => flat(m.content.text));
const last = sock => texts(sock).at(-1) || '';
const jidOf = phone => (String(phone).includes('@') ? phone : `${phone}@s.whatsapp.net`);
let msgSeq = 0;
function dm(phone, command, args = [], extra = {}) {
  const jid = jidOf(phone);
  return { jid, sender: jid, isGroup: false, command, args, PREFIX: '!', msg: { key: { remoteJid: jid, id: `m${++msgSeq}`, fromMe: false } }, ...extra };
}
function inGroup(phone, command, args = [], { group = GROUP, ...extra } = {}) {
  const sender = jidOf(phone);
  return { jid: group, sender, isGroup: true, command, args, PREFIX: '!', msg: { key: { remoteJid: group, participant: sender, id: `g${++msgSeq}`, fromMe: false } }, ...extra };
}
const stored = file => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).keys : []);

// ── 1. A chave ─────────────────────────────────────────────────────────────────────────────────────────
test('formato LOBO2: payload em base64url e assinatura Ed25519 de "LOBO2." + payload; nada fora disso passa', () => {
  const v = L.parsePublicKey(PEM);
  const key = keyFor({ id: 'abc_DEF-123', days: 90, iat: SEC(T0) });
  const ok = L.verifyKey(key, v, { now: T0 });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.payload, { v: 2, id: 'abc_DEF-123', own: OWNER, days: 90, iat: SEC(T0) });
  assert.doesNotMatch(key, /=/, 'base64url sem padding');
  for (const days of L.PLANS) assert.equal(L.verifyKey(keyFor({ days }), v, { now: T0 }).ok, true, `plano ${days}`);
  assert.equal(L.verifyKey(sign({ v: 2, id: 'numero-1', own: Number(OWNER), days: 7, iat: SEC(T0) }), v, { now: T0 }).payload.own, OWNER, '"own" também pode vir como número');

  const segment = segmentOf({ v: 2, id: 'so-o-payload', own: OWNER, days: 30, iat: SEC(T0) });
  const onlyPayload = `LOBO2.${segment}.${crypto.sign(null, Buffer.from(segment), pair.privateKey).toString('base64url')}`;
  const [head, body, signature] = key.split('.');
  const tampered = `${head}.${body.slice(0, 10)}${body[10] === 'A' ? 'B' : 'A'}${body.slice(11)}.${signature}`;
  const cases = {
    SIGNATURE: [onlyPayload, keyFor({ privateKey: intruder.privateKey }), tampered],
    PAYLOAD: [sign({ v: 2, id: 'dias-15', own: OWNER, days: 15, iat: SEC(T0) }), sign({ v: 1, id: 'versao-1', own: OWNER, days: 7, iat: SEC(T0) }),
      sign({ v: 2, id: 'curto', own: OWNER, days: 7, iat: SEC(T0) }), sign({ v: 2, id: 'sem-dono', own: 'abc', days: 7, iat: SEC(T0) }),
      sign({ v: 2, id: 'iat-quebrado', own: OWNER, days: 7, iat: 1.5 }), sign('bmFvLWUtanNvbg')],
    FUTURE: [keyFor({ iat: SEC(T0) + 3600 })],
    FORMAT: ['', 'LOBO1.abc.def', `${head}.${body}`, key.slice(0, -4), `${key}=`, key.replace('LOBO2', 'LOBO3'), `${key}.x`],
  };
  for (const [code, list] of Object.entries(cases)) for (const item of list) assert.equal(L.verifyKey(item, v, { now: T0 }).code, code, `${code}: ${item.slice(0, 40)}`);
  assert.equal(L.verifyKey(keyFor({ iat: SEC(T0) + 200 }), v, { now: T0 }).ok, true, 'até 5 minutos de diferença de relógio');
  assert.equal(L.verifyKey(keyFor({ iat: SEC(T0) + 3600 }), v, { now: T0, future: false }).ok, true, 'chave já guardada não é recusada pelo relógio');

  // O bot nunca gera chaves: o código só tem a chave pública e só confere assinaturas.
  const source = fs.readFileSync(path.join(__dirname, '../src/licensing/paid-access.js'), 'utf8');
  for (const forbidden of ['crypto.sign(', 'generateKeyPair', 'createPrivateKey', 'createHmac', 'PRIVATE KEY'])
    assert.ok(!source.includes(forbidden), forbidden);
  assert.match(source, /crypto\.verify\(null, Buffer\.from\(`\$\{PREFIX\}\.\$\{parts\[1\]\}`\)/);
});

test('chave pública: PEM, 32 bytes (base64, base64url, hex), SPKI e JWK; vazia desliga a trava; com defeito não vale', () => {
  const der = pair.publicKey.export({ type: 'spki', format: 'der' }), raw = der.subarray(-32);
  const formats = [PEM, raw.toString('base64'), raw.toString('base64url'), raw.toString('hex'), der.toString('base64'), JSON.stringify(pair.publicKey.export({ format: 'jwk' }))];
  const key = keyFor();
  for (const value of formats) assert.equal(L.verifyKey(key, L.parsePublicKey(value), { now: T0 }).ok, true, value.slice(0, 30));
  assert.deepEqual(L.parsePublicKey(''), { off: true });
  assert.deepEqual(L.parsePublicKey('   '), { off: true });
  const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ type: 'spki', format: 'pem' });
  for (const value of ['lixo!', 'abc', ec, '{"kty":"OKP"}']) assert.deepEqual(L.parsePublicKey(value), { invalid: true }, value.slice(0, 20));
  // Dois painéis: vale a assinatura de qualquer um da lista, e só deles. Uma pública com defeito não abre nada.
  const second = crypto.generateKeyPairSync('ed25519'), both = L.parsePublicKey(['', PEM, second.publicKey.export({ type: 'spki', format: 'pem' })]);
  assert.equal(L.verifyKey(key, both, { now: T0 }).ok, true);
  assert.equal(L.verifyKey(keyFor({ privateKey: second.privateKey }), both, { now: T0 }).ok, true);
  assert.equal(L.verifyKey(keyFor({ privateKey: intruder.privateKey }), both, { now: T0 }).code, 'SIGNATURE');
  assert.deepEqual(L.parsePublicKey([]), { off: true });
  assert.deepEqual(L.parsePublicKey(['', ' ']), { off: true });
  assert.deepEqual(L.parsePublicKey([PEM, 'lixo!']), { invalid: true });
  // A chave que vai no código: vazia (trava desligada) ou uma chave Ed25519 válida. Nunca um valor com defeito.
  assert.ok(L.PUBLIC_KEY === '' || L.parsePublicKey(L.PUBLIC_KEY).key, 'PUBLIC_KEY do código está com defeito');
});

test('chave pública com defeito: o bot fica parado, o console avisa uma vez e nenhuma chave é gasta', async () => {
  const f = make({ publicKey: 'lixo!' });
  assert.equal(f.lic.liberado(), false); assert.equal(f.lic.liberado(), false);
  assert.equal(f.logs.filter(l => l.data.code === 'LICENSE_PUBLIC_KEY_INVALID').length, 1);
  const sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'menu'));
  assert.match(last(sock), /LICENÇA NECESSÁRIA.*com defeito/);
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor()]));
  assert.match(last(sock), /LICENÇA COM DEFEITO.*não foi usada/);
  assert.equal(fs.existsSync(f.file), false);
});

test('a chave é achada no meio de negrito, código, itálico, quebras de linha e caracteres invisíveis', async () => {
  const key = keyFor(), half = Math.floor(key.length / 2);
  for (const text of [`*${key}*`, `\`\`\`${key}\`\`\``, `_${key}_`, `${key.slice(0, half)}\n${key.slice(half)}`, `${key.slice(0, half)}\u200B${key.slice(half)}`, `minha chave: ${key} obrigado`])
    assert.ok(L.findKey(text).includes(key), JSON.stringify(text.slice(0, 12)));
  assert.deepEqual(L.findKey('sem chave nenhuma'), []);
  const f = make(), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', ['_' + key.slice(0, half), key.slice(half) + '_']));
  assert.match(last(sock), /BOT LIBERADO/);
});

// ── 2. Transição: sem chave pública no código, nada muda ───────────────────────────────────────────────
test('sem chave pública (trava desligada): tudo funciona, o arquivo nem é criado e nenhuma opção do .env liga a trava', async t => {
  const prior = { LOBO_ACCESS_SECRET: process.env.LOBO_ACCESS_SECRET, LOBO_ACCESS_REQUIRED: process.env.LOBO_ACCESS_REQUIRED };
  process.env.LOBO_ACCESS_SECRET = 'segredo-antigo'; process.env.LOBO_ACCESS_REQUIRED = '1';
  t.after(() => { for (const [name, value] of Object.entries(prior)) if (value === undefined) delete process.env[name]; else process.env[name] = value; });
  const f = make({ publicKey: '' });
  assert.equal(f.lic.liberado(), true);
  assert.equal(f.lic.status().state, 'off');
  const sock = fakeSock();
  assert.equal(await f.lic.commands.resgatar(sock, dm(MEMBER, 'resgatar', [keyFor()])), false, 'membro: silêncio');
  assert.equal(sock.sent.length, 0);
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor()]));
  assert.match(last(sock), /TRAVA DESLIGADA.*não foi usada/);
  await f.lic.commands.meuacesso(sock, dm(OWNER, 'meuacesso'));
  assert.match(last(sock), /desligada/);
  assert.equal(await f.lic.remind(sock, dm(OWNER, 'menu')), false);
  assert.equal(fs.existsSync(f.file), false, 'nada é gravado');
  assert.equal(f.notices.length, 0);
  // A instância real do código: com PUBLIC_KEY vazia ela libera sem ler nem criar data/licenca.json.
  if (L.PUBLIC_KEY === '') {
    const real = path.join(__dirname, '../data/licenca.json'), existed = fs.existsSync(real);
    L.useInstance(null);
    assert.equal(L.liberado(), true);
    assert.equal(fs.existsSync(real), existed);
  }
  const described = L.describe({ LOBO_ACCESS_SECRET: 'segredo-antigo' });
  assert.equal(described.legacy, true);
  assert.ok(!JSON.stringify(described).includes('segredo-antigo'));
  assert.equal(L.describe({}).legacy, false);
});

// ── 3. Sem licença ─────────────────────────────────────────────────────────────────────────────────────
test('sem licença: membro, admin e dono extra não recebem nada; só o BOT_OWNER e o criador, ao mandar um comando, recebem o pedido', async () => {
  const f = make(), sock = fakeSock();
  assert.equal(f.lic.liberado(), false);
  assert.equal(f.lic.status().state, 'none');
  for (const ctx of [dm(MEMBER, 'menu'), inGroup(MEMBER, 'play', ['musica']), inGroup(ADMIN, 'ban'), dm(EXTRA_OWNER, 'menu'), inGroup(EXTRA_OWNER, 'donos'), inGroup(STRANGER, 'meuacesso'), dm(MEMBER, undefined)])
    assert.equal(await f.lic.whileLocked(sock, ctx), false);
  assert.equal(sock.sent.length, 0, 'nenhuma resposta, nenhum aviso, nenhuma reação');
  assert.equal(await f.lic.whileLocked(sock, dm(OWNER, undefined)), false, 'mensagem comum do dono também fica sem resposta');
  assert.equal(sock.sent.length, 0);

  await f.lic.whileLocked(sock, dm(OWNER, 'menu'));
  assert.match(last(sock), /LICENÇA NECESSÁRIA.*parado para todos.*!resgatar SUA-CHAVE/);
  assert.ok(sock.sent.at(-1).options?.quoted, 'responde citando o comando do dono');
  await f.lic.whileLocked(sock, dm(OWNER, 'menu'));
  assert.equal(sock.sent.length, 1, 'no mesmo chat, no máximo um pedido a cada 20 s');
  f.clock.t += 21_000;
  await f.lic.whileLocked(sock, dm(OWNER, 'ping'));
  assert.equal(sock.sent.length, 2);
  await f.lic.whileLocked(sock, inGroup(OWNER, 'menu'));
  assert.match(last(sock), /LICENÇA NECESSÁRIA.*mande a chave no meu privado/);
  await f.lic.whileLocked(sock, dm(OWNER_8, 'menu'));
  assert.equal(sock.sent.length, 4, 'o dono sem o nono dígito também é reconhecido');
  await f.lic.whileLocked(sock, dm(CREATOR, 'menu'));
  assert.equal(sock.sent.length, 5, 'o criador também recebe o pedido');
  assert.ok(sock.sent.every(m => [jidOf(OWNER), GROUP, jidOf(OWNER_8), jidOf(CREATOR)].includes(m.jid)), 'nada foi para membros');
});

test('membro que tenta resgatar é ignorado e a chave não é gasta; depois o dono resgata a mesma chave', async () => {
  const f = make(), sock = fakeSock(), key = keyFor();
  for (const ctx of [dm(MEMBER, 'resgatar', [key]), inGroup(ADMIN, 'resgatar', [key]), inGroup(EXTRA_OWNER, 'resgate', [key]), dm(STRANGER, 'resgatarchave', [key])])
    assert.equal(await f.lic.whileLocked(sock, ctx), false);
  assert.equal(sock.sent.length, 0, 'sem resposta e sem apagar nada');
  assert.equal(fs.existsSync(f.file), false, 'a chave não foi guardada');
  assert.equal(f.lic.liberado(), false);
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [key]));
  assert.match(last(sock), /BOT LIBERADO/);
  // Com o bot liberado continua igual: só o dono resgata ou consulta.
  assert.equal(await f.lic.commands.resgatar(sock, dm(MEMBER, 'resgatar', [keyFor()])), false);
  assert.equal(await f.lic.commands.meuacesso(sock, inGroup(MEMBER, 'meuacesso')), false);
  assert.equal(sock.sent.length, 1);
  assert.equal(stored(f.file).length, 1);
});

test('resgate do dono libera na hora, para todos e sem reiniciar; no grupo a chave é apagada e o plano fica para o privado', async () => {
  const f = make(), sock = fakeSock();
  assert.equal(f.lic.liberado(), false);
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ days: 30 })]));
  assert.match(last(sock), /BOT LIBERADO.*Plano: 30 dias.*Vale até 09\/04\/2027 às 12:00.*funciona para todos, em todos os grupos e no privado/);
  assert.equal(f.lic.liberado(), true, 'liberado na mesma hora');
  assert.equal(f.lic.status().end, T0 + 30 * DAY, 'conta da geração (iat)');
  assert.ok(f.notices.some(n => /LICENÇA ATIVA — bot liberado para todos até 09\/04\/2027/.test(n)));
  // No grupo: chave apagada (se o bot for admin) e resposta sem citar a mensagem da chave.
  const g = make(), gsock = fakeSock(), ctx = inGroup(OWNER, 'resgatar', [keyFor({ days: 7 })]);
  await g.lic.whileLocked(gsock, ctx);
  assert.deepEqual(gsock.sent.find(m => m.content.delete)?.content.delete, ctx.msg.key);
  const reply = gsock.sent.find(m => m.content.text);
  assert.match(flat(reply.content.text), /BOT LIBERADO.*funciona para todos.*!meuacesso no meu privado/);
  assert.doesNotMatch(flat(reply.content.text), /Vale até|Plano:/, 'validade só no privado');
  assert.equal(reply.options, undefined, 'sem citar a mensagem com a chave');
  assert.deepEqual(reply.content.mentions, [jidOf(OWNER)]);
  assert.equal(g.lic.liberado(), true);
});

test('chave de outro número, chave falsa, incompleta, repetida e muitas tentativas', async () => {
  const f = make(), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ own: STRANGER })]));
  assert.match(last(sock), /CHAVE DE OUTRO NÚMERO.*5521•+88.*5511•+21.*não foi usada/);
  assert.ok(!last(sock).includes(STRANGER) && !last(sock).includes(OWNER), 'números mascarados');
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ privateKey: intruder.privateKey })]));
  assert.match(last(sock), /CHAVE INVÁLIDA.*assinatura não confere/);
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor().slice(0, -10)]));
  assert.match(last(sock), /CHAVE INCOMPLETA/);
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar'));
  assert.match(last(sock), /RESGATAR CHAVE.*!resgatar SUA-CHAVE/);
  assert.equal(stored(f.file).length, 0);
  assert.equal(f.lic.liberado(), false);

  const key = keyFor({ id: 'repetida-1' });
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [key]));
  assert.match(last(sock), /BOT LIBERADO/);
  const end = f.lic.status().end;
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [key]));
  assert.match(last(sock), /CHAVE JÁ RESGATADA.*não soma dias de novo/);
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor({ id: 'repetida-1', days: 90 })]));
  assert.match(last(sock), /CHAVE JÁ RESGATADA/, 'o mesmo id vale uma vez, mesmo assinado de novo');
  assert.equal(f.lic.status().end, end);
  assert.equal(stored(f.file).length, 1);
  assert.ok(!JSON.stringify(f.logs).includes(key) && !f.notices.join(' ').includes(key), 'a chave inteira nunca vai para o registro');

  // Cinco erros em 10 minutos: espera antes de tentar de novo (a chave boa não é gasta enquanto isso).
  const h = make(), hs = fakeSock(), good = keyFor();
  for (let i = 0; i < 5; i++) await h.lic.whileLocked(hs, dm(OWNER, 'resgatar', [keyFor({ privateKey: intruder.privateKey })]));
  await h.lic.whileLocked(hs, dm(OWNER, 'resgatar', [good]));
  assert.match(last(hs), /MUITAS TENTATIVAS/);
  assert.equal(stored(h.file).length, 0);
  h.clock.t += 10 * 60_000 + 1;
  await h.lic.whileLocked(hs, dm(OWNER, 'resgatar', [good]));
  assert.match(last(hs), /BOT LIBERADO/);
});

// ── 4. Prazo ───────────────────────────────────────────────────────────────────────────────────────────
test('vencimento: no prazo o bot para para todos, o console avisa e o dono recebe o pedido de chave nova', async () => {
  const f = make(), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ days: 7 })]));
  f.clock.t = T0 + 7 * DAY - 60_000;
  assert.equal(f.lic.liberado(), true);
  f.clock.t = T0 + 7 * DAY + 1;
  assert.equal(f.lic.liberado(), false);
  assert.equal(f.lic.status().state, 'expired');
  assert.ok(f.notices.some(n => /LICENÇA VENCIDA — o bot parou para todos.*!resgatar/.test(n)));
  const before = sock.sent.length;
  assert.equal(await f.lic.whileLocked(sock, inGroup(MEMBER, 'menu')), false);
  assert.equal(sock.sent.length, before, 'membro: silêncio');
  await f.lic.whileLocked(sock, dm(OWNER, 'menu'));
  assert.match(last(sock), /venceu em 17\/03\/2027 às 12:00.*parado para todos/);
});

test('renovação: dias somados em qualquer ordem; depois do vencimento conta da geração; chave velha não acrescenta tempo', async () => {
  const f = make(), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ days: 30, iat: SEC(T0) })]));
  f.clock.t = T0 + 10 * DAY;
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor({ days: 30, iat: SEC(T0 + 10 * DAY) })]));
  assert.match(last(sock), /Vale até 09\/05\/2027.*Os 30 dias foram somados/);
  assert.equal(f.lic.status().end, T0 + 60 * DAY);
  // Uma chave gerada antes, mas resgatada depois, soma do mesmo jeito.
  f.clock.t = T0 + 11 * DAY;
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor({ days: 7, iat: SEC(T0 + 5 * DAY) })]));
  assert.equal(f.lic.status().end, T0 + 67 * DAY);
  // Venceu: a chave nova conta da geração dela, não do resgate.
  f.clock.t = T0 + 70 * DAY;
  assert.equal(f.lic.liberado(), false);
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ days: 7, iat: SEC(T0 + 69 * DAY) })]));
  assert.match(last(sock), /BOT LIBERADO/);
  assert.doesNotMatch(last(sock), /somados/);
  assert.equal(f.lic.status().end, T0 + 76 * DAY);
  // Chave antiga que nunca foi usada e cujo prazo já passou: recusada, não acrescenta nada.
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor({ days: 30, iat: SEC(T0 - 40 * DAY) })]));
  assert.match(last(sock), /CHAVE VENCIDA.*não acrescenta tempo/);
  assert.equal(f.lic.status().end, T0 + 76 * DAY);
  assert.equal(stored(f.file).length, 4);
});

test('permanente (days 0): vale para sempre e uma chave nova depois não é gasta', async () => {
  const f = make(), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ days: 0 })]));
  assert.match(last(sock), /BOT LIBERADO.*Plano: permanente.*Licença permanente/);
  f.clock.t = T0 + 3650 * DAY;
  assert.equal(f.lic.liberado(), true);
  assert.equal(f.lic.status().permanent, true);
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor({ days: 30, iat: SEC(f.clock.t) })]));
  assert.match(last(sock), /LICENÇA PERMANENTE.*não foi usada/);
  assert.equal(stored(f.file).length, 1);
  await f.lic.commands.meuacesso(sock, dm(OWNER, 'meuacesso'));
  assert.match(last(sock), /Licença permanente/);
  assert.equal(await f.lic.remind(sock, dm(OWNER, 'menu')), false, 'sem aviso de vencimento');
  // Uma chave permanente de outro número não libera este bot.
  const g = make(), gs = fakeSock();
  await g.lic.whileLocked(gs, dm(OWNER, 'resgatar', [keyFor({ days: 0, own: STRANGER })]));
  assert.match(last(gs), /CHAVE DE OUTRO NÚMERO/);
  assert.equal(g.lic.liberado(), false);
});

// ── 5. Arquivo ─────────────────────────────────────────────────────────────────────────────────────────
test('reinício: a licença volta igual, conferida pela assinatura; gravação segura em data/licenca.json', async () => {
  const f = make(), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ days: 30 })]));
  f.clock.t = T0 + 10 * DAY;
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor({ days: 7, iat: SEC(T0 + 10 * DAY) })]));
  const end = f.lic.status().end;
  assert.equal(end, T0 + 37 * DAY);
  const again = f.restart();
  assert.equal(again.lic.liberado(), true);
  assert.equal(again.lic.status().end, end);
  assert.equal(again.lic.status().count, 2);
  const data = JSON.parse(fs.readFileSync(f.file, 'utf8'));
  assert.equal(data.version, 2);
  assert.equal(data.keys.length, 2);
  assert.ok(data.keys.every(item => /^LOBO2\./.test(item.key)), 'guarda as chaves assinadas, conferidas a cada início');
  if (process.platform !== 'win32') assert.equal(fs.statSync(f.file).mode & 0o777, 0o600);
  assert.ok(fs.existsSync(f.file + '.bak'), 'cópia de segurança antes de cada gravação');
  assert.deepEqual(fs.readdirSync(f.dir).filter(name => name.endsWith('.tmp')), [], 'sem arquivo temporário sobrando');
  assert.equal(path.relative(path.join(__dirname, '..'), path.join(__dirname, '../data/licenca.json')), path.join('data', 'licenca.json'));
});

test('apagar, editar, duplicar ou corromper o arquivo nunca dá mais tempo', async () => {
  const f = make(), sock = fakeSock();
  const k1 = keyFor({ days: 30 }), k2 = keyFor({ days: 7, iat: SEC(T0 + DAY) });
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [k1]));
  f.clock.t = T0 + DAY;
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [k2]));
  const end = f.lic.status().end;
  assert.equal(end, T0 + 37 * DAY);
  const original = fs.readFileSync(f.file, 'utf8');

  // Editar o conteúdo de uma chave (permanente em vez de 30 dias) quebra a assinatura: ela é ignorada.
  const data = JSON.parse(original);
  const [head, body, signature] = data.keys[0].key.split('.');
  data.keys[0].key = `${head}.${segmentOf({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), days: 0 })}.${signature}`;
  data.keys[1].at = 0; // a data do resgate não entra na conta
  fs.writeFileSync(f.file, JSON.stringify(data));
  let again = f.restart();
  assert.equal(again.lic.status().end, T0 + 8 * DAY, 'sobra só a chave intacta, sem ganhar tempo');
  assert.ok(again.logs.some(l => l.level === 'warn' && l.data.ignored === 1));

  // A mesma chave repetida várias vezes conta uma vez.
  const dup = JSON.parse(original);
  dup.keys = [...dup.keys, ...dup.keys, ...dup.keys, { key: dup.keys[0].key + ' ' }];
  fs.writeFileSync(f.file, JSON.stringify(dup));
  again = f.restart();
  assert.equal(again.lic.status().end, end);

  // Apagar o arquivo (e a cópia): o bot para; resgatar de novo as mesmas chaves dá o mesmo prazo, nunca mais.
  fs.rmSync(f.file); fs.rmSync(f.file + '.bak');
  again = f.restart();
  assert.equal(again.lic.liberado(), false);
  await again.lic.whileLocked(sock, dm(OWNER, 'resgatar', [k2]));
  await again.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [k1]));
  assert.equal(again.lic.status().end, end);

  // Arquivo com defeito: usa a cópia de segurança; o defeituoso é guardado à parte na próxima gravação.
  fs.writeFileSync(f.file, '{ isto não é json');
  again = f.restart();
  assert.equal(again.lic.liberado(), true, 'lido da cópia de segurança');
  assert.ok(again.lic.status().end <= end);
  await again.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor({ days: 7, iat: SEC(f.clock.t) })]));
  assert.ok(fs.readdirSync(f.dir).some(name => /^licenca\.json\.corrupt-\d+$/.test(name)), 'arquivo defeituoso preservado');
  assert.equal(JSON.parse(fs.readFileSync(f.file, 'utf8')).version, 2);
});

test('falha ao gravar: a chave não é dada como usada e o bot continua como estava', async () => {
  const base = L.createLicenseStore({ file: path.join(newDir(), 'licenca.json') });
  const store = { ...base, add: () => { const error = new Error('disco cheio'); error.code = 'ENOSPC'; throw error; } };
  const f = make({ store }), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor()]));
  assert.match(last(sock), /NÃO CONSEGUI SALVAR.*não foi usada/);
  assert.equal(f.lic.liberado(), false);
});

// ── 6. Dono ────────────────────────────────────────────────────────────────────────────────────────────
test('dono pelo LID: participantAlt, remoteJidAlt ou vínculo do WhatsApp, com e sem o nono dígito; vínculo que contradiz não vale', async () => {
  const OWNER_LID = '123456789012345@lid', MEMBER_LID = '223456789012345@lid', UNKNOWN_LID = '323456789012345@lid';
  const mapping = { [OWNER_LID]: jidOf(OWNER), [MEMBER_LID]: jidOf(MEMBER) };
  const sock = fakeSock({ signalRepository: { lidMapping: { getPNForLID: async lid => mapping[lid] || null } } });
  const f = make({ identify: REAL, resolve: async (_sock, ctx) => (ctx.sender === UNKNOWN_LID ? { conflict: false, phone: jidOf(OWNER_8) } : { conflict: true, phone: null }) });
  const lidInGroup = (lid, alt, command = 'menu') => { const ctx = inGroup(lid, command); ctx.msg.key.participantAlt = alt; return ctx; };
  const lidPrivate = (lid, alt, command = 'menu', args = []) => { const ctx = dm(lid, command, args); ctx.msg.key.remoteJidAlt = alt; return ctx; };

  assert.equal((await f.lic.who(sock, lidInGroup('999000111222333@lid', jidOf(OWNER)))).owner, true, 'participantAlt com o telefone do dono');
  assert.equal((await f.lic.who(sock, lidPrivate('999000111222334@lid', jidOf(OWNER_8)))).owner, true, 'remoteJidAlt sem o nono dígito');
  assert.equal((await f.lic.who(sock, lidInGroup(OWNER_LID))).owner, true, 'vínculo do WhatsApp (lidMapping)');
  assert.equal((await f.lic.who(sock, lidInGroup(UNKNOWN_LID))).owner, true, 'sem vínculo local: dados do grupo');
  assert.equal((await f.lic.who(sock, lidInGroup(MEMBER_LID))).owner, false);
  assert.equal((await f.lic.who(sock, lidInGroup(MEMBER_LID, jidOf(OWNER)))).owner, false, 'alternativa que contradiz o vínculo confirmado');
  assert.equal((await f.lic.who(sock, dm(OWNER_8, 'menu'))).owner, true, 'telefone sem o nono dígito');
  assert.equal((await f.lic.who(sock, dm(EXTRA_OWNER, 'menu'))).owner, false, 'dono extra (!donos) não conta');
  // O telefone sai do JID (com ou sem :aparelho) ou do número digitado; LID não é telefone.
  for (const [value, digits] of [[jidOf(OWNER), OWNER], [`${OWNER}:7@s.whatsapp.net`, OWNER], [`${OWNER}@c.us`, OWNER], ['+55 (11) 98765-4321', OWNER], [OWNER_LID, null], ['abc', null]])
    assert.equal(L.digitsOf(value), digits, String(value));

  await f.lic.whileLocked(sock, lidInGroup(OWNER_LID));
  assert.match(last(sock), /LICENÇA NECESSÁRIA/);
  const before = sock.sent.length;
  await f.lic.whileLocked(sock, lidInGroup(MEMBER_LID, jidOf(OWNER), 'ping'));
  assert.equal(sock.sent.length, before);
  await f.lic.whileLocked(sock, lidPrivate(OWNER_LID, jidOf(OWNER), 'resgatar', [keyFor()]));
  assert.match(last(sock), /BOT LIBERADO/);
});

test('trocar o BOT_OWNER exige chave nova: as chaves do dono anterior não valem para o novo', async () => {
  const f = make(), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor()]));
  assert.equal(f.lic.liberado(), true);
  f.state.owner = STRANGER;
  assert.equal(f.lic.liberado(), false);
  const before = sock.sent.length;
  assert.equal(await f.lic.whileLocked(sock, dm(OWNER, 'menu')), false, 'o dono anterior agora é membro');
  assert.equal(sock.sent.length, before);
  await f.lic.whileLocked(sock, dm(STRANGER, 'resgatar', [keyFor()]));
  assert.match(last(sock), /CHAVE DE OUTRO NÚMERO/);
  await f.lic.whileLocked(sock, dm(STRANGER, 'resgatar', [keyFor({ own: STRANGER, days: 7 })]));
  assert.match(last(sock), /BOT LIBERADO/);
  assert.equal(f.lic.status().count, 1, 'só a chave do novo dono conta');
  f.state.owner = OWNER_8;
  assert.equal(f.lic.liberado(), true, 'de volta ao número anterior (sem o nono dígito), as chaves dele valem de novo');
});

// ── 7. Avisos e !meuacesso ─────────────────────────────────────────────────────────────────────────────
test('faltando 3 dias e 1 dia: aviso no console uma vez e ao dono só depois de um comando dele no privado', async () => {
  const f = make(), sock = fakeSock();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ days: 7 })]));
  f.clock.t = T0 + 3 * DAY;
  f.lic.liberado();
  assert.equal(f.notices.filter(n => /vence em/.test(n)).length, 0, 'faltando 4 dias ainda não avisa');
  assert.equal(await f.lic.remind(sock, dm(OWNER, 'menu')), false);
  f.clock.t = T0 + 4 * DAY + 60_000;
  f.lic.liberado(); f.lic.liberado();
  assert.equal(f.notices.filter(n => /LICENÇA — vence em 2 dias/.test(n)).length, 1);
  const count = sock.sent.length;
  assert.equal(await f.lic.remind(sock, inGroup(OWNER, 'menu')), false, 'nunca no grupo');
  assert.equal(await f.lic.remind(sock, dm(MEMBER, 'menu')), false, 'nunca para outra pessoa');
  const other = dm(MEMBER, 'menu', [], { sender: jidOf(OWNER) }); other.msg.key.fromMe = true;
  assert.equal(await f.lic.remind(sock, other), false, 'o dono usando o número do bot na conversa de outra pessoa: nada');
  assert.equal(sock.sent.length, count);
  assert.equal(await f.lic.remind(sock, dm(OWNER, 'menu')), true);
  assert.match(last(sock), /LICENÇA PERTO DO FIM.*vence em 2 dias.*!resgatar CHAVE-NOVA/);
  assert.equal(await f.lic.remind(sock, dm(OWNER, 'ping')), false, 'uma vez por aviso');
  assert.equal(await f.restart().lic.remind(sock, dm(OWNER, 'ping')), false, 'nem depois de reiniciar');
  f.clock.t = T0 + 6 * DAY + 3_600_000 + 60_000;
  f.lic.liberado();
  assert.equal(f.notices.filter(n => /LICENÇA — vence em 23 h/.test(n)).length, 1);
  // O dono usando o próprio número do bot, na conversa com ele mesmo.
  const self = fakeSock({ user: { id: `${OWNER}:3@s.whatsapp.net` } });
  const mine = dm(OWNER, 'menu'); mine.msg.key.fromMe = true;
  assert.equal(await f.lic.remind(self, mine), true);
  assert.match(texts(self).at(-1), /vence em 23 h/);
  assert.equal(await f.lic.remind(sock, dm(OWNER, 'menu')), false);
  // Renovou: os avisos recomeçam para o novo prazo.
  await f.lic.commands.resgatar(sock, dm(OWNER, 'resgatar', [keyFor({ days: 7, iat: SEC(f.clock.t) })]));
  assert.equal(await f.lic.remind(sock, dm(OWNER, 'menu')), false, 'com 7 dias pela frente, sem aviso');
});

test('!meuacesso: só o dono; no grupo aponta o privado; no privado mostra plano, validade e o número do dono', async () => {
  const f = make(), sock = fakeSock();
  assert.equal(await f.lic.commands.meuacesso(sock, dm(MEMBER, 'meuacesso')), false);
  assert.equal(sock.sent.length, 0);
  await f.lic.whileLocked(sock, dm(OWNER, 'meuacesso'));
  assert.match(last(sock), /LICENÇA DO BOT.*ainda não tem licença ativa.*!resgatar SUA-CHAVE.*Chaves deste número: 0/);
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [keyFor({ days: 90 })]));
  await f.lic.commands.meuacesso(sock, inGroup(OWNER, 'meuacesso'));
  assert.match(last(sock), /veja a licença no meu privado/);
  assert.doesNotMatch(last(sock), /Ativa até|Plano/);
  await f.lic.commands.meuacesso(sock, dm(OWNER, 'meuplano'));
  assert.match(last(sock), /LICENÇA DO BOT.*Ativa até 08\/06\/2027 às 12:00.*Plano: 90 dias.*BOT_?OWNER\): 5511987654321.*Chaves deste número: 1/);
  assert.equal(L.planLabel(0), 'permanente'); assert.equal(L.remaining(2 * DAY + 5), '2 dias');
  assert.equal(L.remaining(DAY + 3 * 3_600_000), '1 dia e 3 h'); assert.equal(L.remaining(60_000), '1 h');
});

// ── 8. Integração ──────────────────────────────────────────────────────────────────────────────────────
test('registro: !resgatar e !meuacesso são do dono e ocultos; não existe !acessos nem trava por pessoa', () => {
  const defs = [];
  L.registerAccessCommands(def => defs.push(def));
  assert.deepEqual(defs.map(d => d.name), ['resgatar', 'meuacesso']);
  assert.ok(defs.every(d => d.category === 'dono' && d.hidden === true));
  assert.deepEqual(defs.flatMap(d => d.aliases), ['resgate', 'resgatarchave', 'meuplano']);
  for (const old of ['gate', 'createAccessStore', 'createPaidAccess', 'issueKey']) assert.equal(L[old], undefined, old);
  const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  assert.doesNotMatch(read('src/core/commandRegistry.js'), /paid-access|\.gate\(/, 'o registro de comandos não bloqueia ninguém por pessoa');
  assert.doesNotMatch(read('src/handlers/commands.js'), /acessos/);
  // A mesma função única nos pontos de entrada: mensagens, eventos de grupo, timers e painel.
  const message = read('src/handlers/message.js');
  const gate = message.indexOf('license.liberado()');
  assert.ok(gate > 0 && gate < message.indexOf('isBotEnabled(jid)') && gate < message.indexOf('anti-pv') && gate < message.indexOf('handleProtection(sock'), 'antes de comandos, proteções e automações');
  for (const file of ['src/handlers/groupEvents.js', 'src/runtime.js', 'src/scheduler/service.js', 'src/automation/rotinas.js', 'src/persona/comunidade.js', 'src/moderation/gestao.js',
    'src/stats/grupo.js', 'src/fun/domains/events.js', 'src/fun/domains/arena.js', 'src/fun/domains/collective.js', 'src/wolves/ghost.js', 'src/games/gartic.js', 'src/web/server.js'])
    assert.match(read(file), /require\('\.\.?\/(?:\.\.\/)?licensing\/paid-access'\)\.liberado\(\)/, file);
  assert.match(read('plugins/alcateia-rp.js'), /require\('\.\.\/src\/licensing\/paid-access'\)\.liberado\(\)/);
  // Textos antigos (os documentos não vão na instalação feita pelo atualizador: lá só conferimos os que existem).
  for (const file of ['.env.example', 'README.md', 'BRONXYS.md', 'docs/ACESSO-PAGO.md', 'docs/PAINEL-WEB.md'].filter(name => fs.existsSync(path.join(__dirname, '..', name))))
    assert.doesNotMatch(read(file), /LOBO1|acessos (?:gerar|testar|lista|liberar|bloquear)|^LOBO_ACCESS_\w+=|ACESSO NECESSÁRIO/m, file);
});

test('console: o cabeçalho mostra se o bot está liberado e até quando, nunca a chave', async t => {
  const style = require('../src/ui/console').createConsoleStyle({ color: false });
  const row = access => style.banner({ account: '5543999990769@s.whatsapp.net', groups: 1, commands: 2, prefix: '!', startedAt: T0, access }).split('\n').filter(line => /Licença|\.env/.test(line)).join(' | ');
  assert.match(row({ state: 'active', until: '09/04/2027 às 12:00' }), /Licença\s+✔ liberado até 09\/04\/2027 às 12:00/);
  assert.match(row({ state: 'active', permanent: true }), /✔ liberado \(permanente\)/);
  assert.match(row({ state: 'off' }), /○ trava desligada nesta versão/);
  assert.match(row({ state: 'invalid' }), /chave pública com defeito: bot parado/);
  assert.match(row({ state: 'expired' }), /vencida: bot parado \(!resgatar\)/);
  assert.match(row({ state: 'none', legacy: true }), /sem licença: bot parado.*\.env\s+LOBO_ACCESS_\* não têm mais efeito/);
  const f = make(), sock = fakeSock(), key = keyFor();
  await f.lic.whileLocked(sock, dm(OWNER, 'resgatar', [key]));
  L.useInstance(f.lic);
  t.after(() => L.useInstance(null));
  const described = L.describe({});
  assert.deepEqual(described, { state: 'active', until: '09/04/2027 às 12:00', permanent: false, legacy: false });
  assert.ok(!JSON.stringify(described).includes(key.split('.')[2]));
});

test('fluxo real: sem chave ninguém usa; o dono resgata no privado e membro e admin usam em dois grupos e no privado', async t => {
  const project = path.resolve(__dirname, '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-licenca-fluxo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(project, 'src'), path.join(root, 'src'), { recursive: true, filter: name => path.basename(name) !== 'assets' });
  for (const name of ['addons', 'node_modules', 'package.json']) fs.symlinkSync(path.join(project, name), path.join(root, name));
  for (const [key, value] of Object.entries({ BOT_OWNER: OWNER, PREFIX: '!', CMD_COOLDOWN_MS: '1' })) {
    const prior = process.env[key];
    process.env[key] = value;
    t.after(() => { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; });
  }
  const load = createRequire(path.join(root, 'package.json'));
  const license = load('./src/licensing/paid-access');
  const notices = [];
  license.useInstance(license.createLicense({ publicKey: PEM, file: path.join(root, 'data', 'licenca.json'), notify: message => notices.push(message) }));
  const owner = jidOf(OWNER), member = jidOf(MEMBER), admin = jidOf(ADMIN), bot = '5511900000999@s.whatsapp.net';
  const members = { [GROUP]: [owner, member, admin, bot], [GROUP2]: [owner, member, admin, bot] };
  const sent = [];
  const sock = {
    user: { id: bot },
    groupMetadata: async id => ({ id, subject: id === GROUP ? 'Matilha' : 'Alcateia', owner, participants: (members[id] || []).map(jid => ({ id: jid, admin: jid === bot || jid === admin ? 'admin' : jid === owner ? 'superadmin' : null })) }),
    groupParticipantsUpdate: async (id, ids) => ids.map(jid => ({ jid, status: '200' })),
    onWhatsApp: async (...numbers) => numbers.map(n => ({ jid: n + '@s.whatsapp.net', exists: true })),
    sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return { key: { id: 'sent-' + sent.length, fromMe: true, remoteJid: jid } }; },
  };
  load('./src/handlers/commands').loadAllCommands();
  const registry = load('./src/core/commandRegistry').registry;
  assert.ok(registry.get('resgatar') && registry.get('meuacesso') && !registry.get('acessos'));
  const { handleMessage } = load('./src/handlers/message');
  const { handleGroupParticipantsUpdate, handleGroupsUpdate } = load('./src/handlers/groupEvents');
  const api = load('./src/utils/database');
  t.after(() => api.db.close());
  let id = 0;
  const send = async (chat, participant, body) => {
    await new Promise(resolve => setTimeout(resolve, 2));
    const start = sent.length;
    const key = chat.endsWith('@g.us') ? { id: 'lic-' + ++id, remoteJid: chat, participant } : { id: 'lic-' + ++id, remoteJid: chat };
    await handleMessage(sock, { key, message: { conversation: body }, pushName: 'Lobo' });
    await load('./src/ui/reactions').reactions.drain();
    return sent.slice(start);
  };
  const said = list => list.map(item => flat(item.content.text || item.content.caption || '')).join(' | ');
  const key = keyFor({ days: 30, iat: SEC(Date.now()) });

  // Sem chave: nada para ninguém (nem reação); só o dono recebe o pedido.
  for (const [chat, who, body] of [[GROUP, member, '!menu'], [GROUP2, admin, '!ping'], [member, member, '!ping'], [GROUP, member, 'oi, bom dia'], [GROUP, member, `!resgatar ${key}`], [GROUP2, admin, '!meuacesso']])
    assert.deepEqual(await send(chat, who, body), [], `${who.slice(0, 13)}: ${body.slice(0, 12)}`);
  assert.equal(fs.existsSync(path.join(root, 'data', 'licenca.json')), false, 'a chave mandada pelo membro não foi guardada');
  const start = sent.length;
  await handleGroupParticipantsUpdate(sock, { id: GROUP, action: 'add', participants: ['5511944445555@s.whatsapp.net'] });
  await handleGroupsUpdate(sock, [{ id: GROUP, subject: 'Nome novo' }]);
  assert.equal(sent.length, start, 'eventos de grupo sem licença: nada é enviado');
  const asked = await send(GROUP, owner, '!menu');
  assert.equal(asked.length, 1);
  assert.match(said(asked), /LICENÇA NECESSÁRIA.*!resgatar SUA-CHAVE/);

  // O dono resgata no privado: liberado para todos, na hora.
  assert.match(said(await send(owner, owner, `!resgatar ${key}`)), /BOT LIBERADO/);
  assert.ok(notices.some(n => /LICENÇA ATIVA/.test(n)));
  const answers = [];
  for (const [chat, who] of [[GROUP, member], [GROUP2, member], [GROUP, admin], [GROUP2, admin], [member, member], [admin, admin]]) {
    const out = await send(chat, who, '!ping');
    assert.ok(out.some(item => item.content.text), `${chat.slice(0, 18)} / ${who.slice(0, 13)} usa !ping`);
    answers.push(...out);
  }
  assert.doesNotMatch(said(answers), /licen[çc]a|chave|resgat/i, 'membros e admins nunca veem aviso sobre a chave');
  for (const [chat, who, body] of [[GROUP, member, '!meuacesso'], [member, member, `!resgatar ${keyFor()}`]])
    assert.deepEqual(await send(chat, who, body), [], `${body.slice(0, 12)} de membro: silêncio`);
  const joined = sent.length;
  await handleGroupParticipantsUpdate(sock, { id: GROUP, action: 'add', participants: ['5511944446666@s.whatsapp.net'] });
  assert.ok(sent.length > joined, 'com licença, as boas-vindas voltam');
});
