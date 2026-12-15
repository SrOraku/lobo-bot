'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/integrations/bronxys/key.js'), 'utf8');
const FILE_KEY = 'OFFLINE-PERSISTENCE-FIXTURE';
const ENV_KEY = 'OFFLINE-ENVIRONMENT-FIXTURE';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-bronxys-key-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const filename = path.join(root, 'data/bronxys-api-key');
  function load(env = {}) {
    // A chave embutida (bot 1) fica desligada nestes testes de arquivo/ambiente; o teste próprio dela a liga.
    if (!('BRONXYS_DISABLE_EMBEDDED_KEY' in env)) env.BRONXYS_DISABLE_EMBEDDED_KEY = '1';
    const module = { exports: {} };
    // The private path resolves into this test's temporary installation. Neither
    // the real process environment nor the real bot's key file is inspected.
    vm.runInNewContext(source, {
      module, require, process: { env }, __dirname: path.join(root, 'src/integrations/bronxys'),
    });
    return module.exports;
  }
  return { root, filename, load };
}

test('saved Bronxys key survives a fresh module load and stays in a private file', t => {
  const f = fixture(t), first = f.load();
  assert.equal(first.getKey(), '');
  first.setKey(FILE_KEY);
  assert.equal(f.load().getKey(), FILE_KEY);
  assert.equal(fs.readFileSync(f.filename, 'utf8'), FILE_KEY);
  assert.deepEqual(fs.readdirSync(path.dirname(f.filename)), ['bronxys-api-key']);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(f.filename).mode & 0o777, 0o600);
    assert.equal(fs.statSync(path.dirname(f.filename)).mode & 0o777, 0o700);
  }

  first.setKey(FILE_KEY + '-UPDATED');
  assert.equal(f.load().getKey(), FILE_KEY + '-UPDATED');
  assert.deepEqual(fs.readdirSync(path.dirname(f.filename)), ['bronxys-api-key']);
});

test('saved key path belongs to the installation regardless of the launch directory', t => {
  const f = fixture(t), first = f.load();
  first.setKey(FILE_KEY);
  const module = { exports: {} };
  vm.runInNewContext(source, {
    module, require,
    process: { env: {}, cwd: () => path.join(f.root, 'different-launch-directory') },
    __dirname: path.join(f.root, 'src/integrations/bronxys'),
  });
  assert.equal(module.exports.getKey(), FILE_KEY);
  assert.equal(fs.existsSync(path.join(f.root, 'different-launch-directory/data/bronxys-api-key')), false);
});

test('explicit environment key takes priority without overwriting the saved key', t => {
  const f = fixture(t); f.load().setKey(FILE_KEY);
  const env = { BRONXYS_API_KEY: '  ' + ENV_KEY + '  ' };
  const current = f.load(env);
  assert.equal(current.getKey(), ENV_KEY);
  assert.throws(() => current.setKey('REPLACEMENT-FIXTURE'), /BRONXYS_API_KEY/);
  assert.equal(fs.readFileSync(f.filename, 'utf8'), FILE_KEY);
  delete env.BRONXYS_API_KEY;
  assert.equal(current.getKey(), FILE_KEY);
});

test('blank environment configuration does not prevent saving the private key', t => {
  const f = fixture(t), current = f.load({ BRONXYS_API_KEY: ' \t ' });
  assert.equal(current.getKey(), '');
  current.setKey(FILE_KEY);
  assert.equal(current.getKey(), FILE_KEY);
  assert.equal(f.load().getKey(), FILE_KEY);
});

test('malformed values never create a private key file', t => {
  const f = fixture(t), current = f.load();
  for (const value of ['', ' ', 'key with spaces', 'key\nline', 'x'.repeat(257), null]) {
    assert.throws(() => current.setKey(value), /Formato de chave inválido/);
  }
  assert.equal(fs.existsSync(f.filename), false);
});

test('symbolic key files are not followed and symbolic data directories cannot receive keys', { skip: process.platform === 'win32' }, t => {
  const f = fixture(t), outside = path.join(f.root, 'outside-file');
  fs.mkdirSync(path.dirname(f.filename)); fs.writeFileSync(outside, 'OUTSIDE-FIXTURE');
  fs.symlinkSync(outside, f.filename);
  assert.equal(f.load().getKey(), '');
  assert.equal(fs.readFileSync(outside, 'utf8'), 'OUTSIDE-FIXTURE');

  const g = fixture(t), directory = path.join(g.root, 'outside-directory');
  fs.mkdirSync(directory); fs.symlinkSync(directory, path.dirname(g.filename));
  assert.throws(() => g.load().setKey(FILE_KEY), /Diretório de chaves inválido/);
  assert.deepEqual(fs.readdirSync(directory), []);
});

test('describe() informa a origem e a data da chave sem nunca devolver o valor nem lançar erro', t => {
  const f = fixture(t), plain = value => JSON.parse(JSON.stringify(value)); // o módulo roda num contexto vm: protótipos diferentes
  assert.deepEqual(plain(f.load().describe()), { configured: false, origin: 'ausente', savedAt: null });
  f.load().setKey(FILE_KEY);
  const saved = plain(f.load().describe());
  assert.equal(saved.configured, true); assert.equal(saved.origin, 'arquivo');
  assert.ok(!Number.isNaN(Date.parse(saved.savedAt)));
  assert.ok(!JSON.stringify(saved).includes(FILE_KEY), 'o valor da chave nunca aparece no estado');
  const env = plain(f.load({ BRONXYS_API_KEY: ENV_KEY }).describe());
  assert.deepEqual(env, { configured: true, origin: 'ambiente', savedAt: null }); assert.ok(!JSON.stringify(env).includes(ENV_KEY));
  assert.equal(f.load({ BRONXYS_API_KEY: '  ' }).describe().origin, 'arquivo', 'variável em branco não esconde o arquivo');
  fs.writeFileSync(f.filename, '  \n');
  assert.deepEqual(plain(f.load().describe()), { configured: false, origin: 'ausente', savedAt: null }, 'arquivo vazio não conta como chave');
  if (process.platform !== 'win32') {
    fs.rmSync(f.filename); fs.symlinkSync(path.join(f.root, 'outro'), f.filename);
    assert.equal(f.load().describe().configured, false, 'atalho não é seguido');
  }
  fs.rmSync(f.filename, { force: true }); fs.mkdirSync(f.filename);
  assert.doesNotThrow(() => f.load().describe(), 'qualquer problema de leitura vira estado, não erro');
});

test('chave embutida (bot 1) é usada sozinha quando não há ambiente nem arquivo, sem passar na frente deles', t => {
  const f = fixture(t), plain = value => JSON.parse(JSON.stringify(value)), on = { BRONXYS_DISABLE_EMBEDDED_KEY: '0' };
  const current = f.load(on);
  assert.ok(current.getKey(), 'sem configuração, a chave embutida já é reconhecida');
  assert.deepEqual(plain(current.describe()), { configured: true, origin: 'embutida', savedAt: null });
  current.setKey(FILE_KEY);
  assert.equal(f.load({ ...on }).getKey(), FILE_KEY, 'o arquivo salvo tem prioridade');
  assert.equal(plain(f.load({ ...on }).describe()).origin, 'arquivo');
  assert.equal(f.load({ ...on, BRONXYS_API_KEY: ENV_KEY }).getKey(), ENV_KEY, 'a variável de ambiente tem prioridade');
  fs.rmSync(f.filename);
  assert.equal(f.load({ ...on }).getKey(), current.getKey(), 'apagar o arquivo volta para a chave embutida');
});

test('chave salva recusada pela API: o bot passa sozinho para a chave embutida (bot 1) e volta ao salvar outra', t => {
  const f = fixture(t), on = { BRONXYS_DISABLE_EMBEDDED_KEY: '0' };
  const keys = f.load(on), embedded = f.load({ ...on }).getKey();
  keys.setKey(FILE_KEY);
  assert.equal(keys.getKey(), FILE_KEY);
  assert.equal(keys.reject('outra-chave'), false, 'só a chave em uso pode ser recusada');
  assert.equal(keys.reject(FILE_KEY), true); assert.equal(keys.getKey(), embedded);
  assert.equal(keys.describe().origin, 'embutida'); assert.equal(keys.describe().fallback, true);
  assert.equal(keys.reject(embedded), false, 'a embutida recusada não tem para onde ir');
  keys.setKey('NOVA-CHAVE'); assert.equal(keys.getKey(), 'NOVA-CHAVE', 'salvar outra chave limpa a recusa');
  const off = f.load({}); off.setKey(FILE_KEY);
  assert.equal(off.reject(FILE_KEY), false, 'sem chave embutida, nada muda'); assert.equal(off.getKey(), FILE_KEY);
});

test('cliente Bronxys: troca a chave recusada pela embutida e tenta de novo falhas passageiras', async () => {
  const { createClient } = require('../src/integrations/bronxys/client');
  const lookup = async () => [{ address: '8.8.8.8', family: 4 }];
  const ok = { status: 200, headers: {}, data: { success: true, data: { cep: '01001-000' } } };
  // Chave recusada (401) → embutida.
  let current = 'velha'; const rejected = [], seen = [];
  const client = createClient({ lookup, delays: [0, 0], getKey: () => current, reject: key => { rejected.push(key); current = 'Lobo_Bot_v1'; return true; },
    request: async ({ url }) => { const key = new URL(url).searchParams.get('apikey'); seen.push(key); return key === 'velha' ? { status: 401, headers: {} } : ok; } });
  assert.deepEqual(await client.json('consultacep', { cep: '01001000' }), { cep: '01001-000' });
  assert.deepEqual(rejected, ['velha']); assert.deepEqual(seen, ['velha', 'Lobo_Bot_v1']);
  // Servidor fora do ar por instantes (502 e rede) → tenta de novo e funciona.
  let calls = 0;
  const flaky = createClient({ lookup, delays: [0, 0], getKey: () => 'k', request: async () => { calls++; if (calls === 1) return { status: 502, headers: {} }; if (calls === 2) throw Error('ECONNRESET'); return ok; } });
  assert.deepEqual(await flaky.json('consultacep', { cep: '01001000' }), { cep: '01001-000' }); assert.equal(calls, 3);
  // Cota (429) e chave recusada sem reserva não ficam repetindo.
  let quota = 0;
  await assert.rejects(createClient({ lookup, delays: [0, 0], getKey: () => 'k', request: async () => { quota++; return { status: 429, headers: {} }; } }).json('x'), /BRONXYS_QUOTA/); assert.equal(quota, 1);
  let auth = 0;
  await assert.rejects(createClient({ lookup, delays: [0, 0], getKey: () => 'k', request: async () => { auth++; return { status: 403, headers: {} }; } }).json('x'), /BRONXYS_AUTH/); assert.equal(auth, 1);
  // Fora do ar de vez: três tentativas e o erro de sempre.
  let down = 0;
  await assert.rejects(createClient({ lookup, delays: [0, 0], getKey: () => 'k', request: async () => { down++; return { status: 503, headers: {} }; } }).json('x'), /BRONXYS_SERVICE/); assert.equal(down, 3);
});

test('o !apibronxys status mostra quando o arquivo privado foi salvo, sem mostrar a chave', async () => {
  const module = { exports: {} };
  const key = { getKey: () => FILE_KEY, setKey() {}, describe: () => ({ configured: true, origin: 'arquivo', savedAt: '2026-12-08T21:16:00.000Z' }) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/commands/bronxys-config.js'), 'utf8'), { module, process: { env: {} }, Intl, Date, Number, String, require: name => {
    if (name === '../menus/render') return { frameNotice: (title, lines) => title + '\n' + lines.join('\n') };
    if (name === '../ui/text') return require('../src/ui/text');
    if (name === '../config') return { get: () => '!' };
    if (name === '../../package.json') return { version: 'v' };
    if (name === '../utils/owners') return { ownerNumbers: () => ['owner'] };
    if (name === './update') return { verifiedOwner: async () => true };
    if (name === '../integrations/bronxys/key') return key;
    throw Error(name);
  } });
  const sent = [], sock = { sendMessage: async (jid, data) => sent.push(data.text) };
  await module.exports.apiBronxys(sock, { jid: '1@s.whatsapp.net', args: ['status'], sender: 's' });
  assert.match(sent[0], /Salva em:\* 08\/12 18:16 \(Brasília\)/);
  assert.ok(!sent[0].includes(FILE_KEY));
  key.describe = () => ({ configured: true, origin: 'ambiente', savedAt: null });
  await module.exports.apiBronxys(sock, { jid: '1@s.whatsapp.net', args: ['status'], sender: 's' });
  assert.doesNotMatch(sent[1], /Salva em/);
});

// ── test/bronxys-social-response.test.js ── (mesmo conteúdo e ordem; junto aqui para caber no limite de 500 arquivos do atualizador antigo)
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { createClient } = require('../src/integrations/bronxys/client');
const { createHandler, definitions } = require('../src/integrations/bronxys/handler');

const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(20)]);
const jpeg = Buffer.from([255, 216, 255, 224, 1, 2, 3, 4]);

async function fixture(t, name, { items, mime = 'video/mp4', bytes = mp4, failAt } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-social-response-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const calls = [], sent = [];
  const client = createClient({
    getKey: () => 'FAKE-KEY', lookup: async () => [{ address: '8.8.8.8', family: 4 }],
    request: async options => {
      calls.push(options);
      if (options.responseType === 'json') return { status: 200, headers: {}, data: { msg: items } };
      const index = Number(new URL(options.url).pathname.match(/\/(\d+)$/)?.[1] || 0);
      if (index === failAt) return { status: 401, headers: {}, data: Readable.from([]) };
      const content = Array.isArray(bytes) ? bytes[index] : bytes;
      const type = Array.isArray(mime) ? mime[index] : mime;
      return { status: 200, headers: { 'content-type': type }, data: Readable.from([content]) };
    }
  });
  const handler = createHandler(definitions.find(item => item.name === name), { client, tempRoot: directory });
  const result = await handler({ sendMessage: async (jid, payload, options) => sent.push({ jid, payload, options }) }, {
    jid: '120000@g.us', msg: { key: { id: 'social-fixture' } }, args: ['https://8.8.8.8/reel/fixture'], autoDownload: true
  });
  assert.deepEqual(await fs.readdir(directory), [], 'Each response must clean its temporary files');
  assert.ok(!JSON.stringify(sent).includes('FAKE-KEY'), 'The API credential must never appear in replies');
  return { calls, sent, result };
}

test('Instagram carousel preserves image/video order and uses downloaded MIME even when metadata differs', async t => {
  const f = await fixture(t, 'instagram', {
    items: [
      { url: 'https://cdn.example/0', type: 'video' },
      { url: 'https://cdn.example/1', type: 'mp4' },
      { url: 'https://cdn.example/2', mimetype: 'video/mp4' },
      { url: 'https://cdn.example/3' },
    ],
    mime: ['video/mp4', 'image/jpeg', 'video/mp4', 'video/mp4'], bytes: [mp4, jpeg, mp4, mp4],
  });
  assert.equal(f.calls.length, 5);
  assert.deepEqual(f.result, { ok: true, mediaCount: 4 });
  assert.deepEqual(f.sent.map(item => item.payload.mimetype), ['video/mp4', 'image/jpeg', 'video/mp4', 'video/mp4']);
  assert.deepEqual(f.sent.map(item => Boolean(item.payload.video)), [true, false, true, true]);
  assert.deepEqual(f.sent[1].payload.image, jpeg);
  assert.ok(f.sent.every(item => item.jid === '120000@g.us' && item.options.quoted.key.id === 'social-fixture'));
});

test('TikTok photo response is delivered as an image instead of falsely labelled MP4', async t => {
  const f = await fixture(t, 'tiktok_video', { mime: 'image/jpeg', bytes: jpeg });
  assert.equal(f.sent.length, 1);
  assert.deepEqual(f.sent[0].payload.image, jpeg);
  assert.equal(f.sent[0].payload.video, undefined);
  assert.equal(f.sent[0].payload.mimetype, 'image/jpeg');
});

for (const [name, mime, bytes, property, expected] of [
  ['Kwai MP4 without content-type', '', mp4, 'video', 'video/mp4'],
  ['Kwai JPEG with generic content-type', 'application/octet-stream', jpeg, 'image', 'image/jpeg'],
]) test(name, async t => {
  const f = await fixture(t, 'kwai', { mime, bytes });
  assert.deepEqual(f.sent[0].payload[property], bytes);
  assert.equal(f.sent[0].payload.mimetype, expected);
});

test('unknown binary payload and HTML errors never get sent as a fake MP4', async t => {
  for (const mime of ['application/octet-stream', 'text/html']) {
    const f = await fixture(t, 'tiktok_video', { mime, bytes: Buffer.from('<html>provider error</html>') });
    assert.equal(f.sent.length, 1);
    assert.equal(typeof f.sent[0].payload.text, 'string');
    assert.equal(f.sent[0].payload.video, undefined);
    assert.equal(f.sent[0].payload.image, undefined);
    assert.deepEqual(f.result, { ok: false, mediaCount: 0, code: 'BRONXYS_MEDIA' });
  }
});

test('Instagram keeps its five-item limit for carousel responses', async t => {
  const f = await fixture(t, 'instagram', {
    items: Array.from({ length: 8 }, (_, index) => ({ url: `https://cdn.example/${index}`, type: 'video' }))
  });
  assert.equal(f.sent.length, 5);
  assert.equal(f.calls.length, 6);
});

test('partially delivered carousel reports the exact media count when a later item fails', async t => {
  const f = await fixture(t, 'instagram', {
    items: [{ url: 'https://cdn.example/0', type: 'mp4' }, { url: 'https://cdn.example/1', type: 'mp4' }], failAt: 1
  });
  assert.deepEqual(f.result, { ok: false, mediaCount: 1, code: 'BRONXYS_AUTH' });
  assert.equal(f.sent.filter(item => item.payload.video).length, 1);
});

test('automatic video bypasses metadata search and sends one file without an empty information panel', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'lobo-social-metadata-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  let params;
  const sent = [];
  const client = {
    configured: () => true,
    endpoint: (_endpoint, value) => { params = value; return 'https://cdn.example/fixture'; },
    download: async (_url, destination) => { await fs.writeFile(destination, mp4); return 'video/mp4'; }
  };
  const handler = createHandler(definitions.find(item => item.name === 'play_video'), {
    client, tempRoot: directory, metadata: async () => assert.fail('Automatic download must not perform a second search')
  });
  const result = await handler({ sendMessage: async (_jid, payload) => sent.push(payload) }, {
    jid: '120000@g.us', msg: {}, args: ['fixture'], autoDownload: true
  });
  assert.deepEqual(result, { ok: true, mediaCount: 1 });
  assert.equal(params.nome_url, 'fixture');
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].video, mp4);
});

test('queue skip returns an explicit result without calling the provider', async () => {
  const handler = require('../src/integrations/bronxys/handler').queuedHandler(definitions.find(item => item.name === 'kwai'), {
    shouldRun: () => false, client: { configured: () => assert.fail('Skipped task must not reach the provider') }
  });
  assert.deepEqual(await handler({ sendMessage: async () => assert.fail('Skipped task must stay silent') }, { jid: 'skip@g.us', msg: {}, args: ['fixture'] }), {
    ok: false, code: 'BRONXYS_SKIPPED', mediaCount: 0
  });
});
}
