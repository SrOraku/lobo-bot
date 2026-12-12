'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { managedPath, githubSnapshot } = require('../src/updater/source');
const { createUpdateHandler } = require('../src/commands/update');
const readable = text => String(text).replace(/[│*_`]/g, ' ').replace(/\s+/g, ' ');

const OWNER = '5543920030769';
const config = { BOT_OWNER: OWNER, BOT_NAME: '🌹ᵇᵒᵗঔৣ‌ʟᴏʙᴏ⟠̾♆̶🐺̑',
  BOT_DESCRIPTION: '🌹𝕹ã𝖔 𝖒𝖊𝖝𝖆 𝖈𝖔𝖒 𝖚𝖒 𝖑𝖔𝖇𝖔 𝖆𝖘𝖘𝖎𝖒 𝖓ã𝖔 𝖕𝖊𝖗𝖆 𝖓𝖔𝖘𝖘𝖆 𝖎𝖗á🐺',
  DEVELOPER_NAME: '🌹♆̽Ø᩺Ɍͬ₳Ꮶび᭄🐺', PREFIX: '!!' };
function commandFixture({ sender = `${OWNER}@s.whatsapp.net`, mapping = null } = {}) {
  const replies = [], calls = [];
  const service = { async status() { calls.push('status'); return { version: '3.3.0', node: '22.23.3', baileys: '7.0.0-rc14' }; },
    async update(action) { calls.push(action); return { version: '3.4.0', backup: 'backup-test' }; } };
  const sock = { user: { id: '5511999999999@s.whatsapp.net' },
    signalRepository: { lidMapping: { async getPNForLID() { return mapping; } } },
    async sendMessage(jid, content) { replies.push(content.text); } };
  const ctx = { jid: '120000@g.us', args: [], senderNumber: OWNER, senderLevel: 3, isOwner: true,
    msg: { key: { remoteJid: '120000@g.us', participant: sender, id: 'trusted-outer-key' } } };
  const handler = createUpdateHandler({ service, config, logger: { error() {} } });
  return { replies, calls, sock, ctx, handler, service };
}

test('update help includes current bot identity and all literal-prefix commands', async () => {
  const f = commandFixture(); await f.handler(f.sock, f.ctx); const text = f.replies[0];
  for (const value of ['!!atualizar bot', '!!atualizar baileys', '!!atualizar status']) assert.ok(text.replace(/[`*_]/g, '').includes(value), value);
  assert.ok(text.startsWith('╭') && text.includes(require('../src/ui/text').BOTTOM)); assert.equal(f.calls.length, 0);
});

test('only trusted owner PN or mapped LID can request an update; forged role fields grant nothing', async () => {
  for (const sender of ['5511777777777@s.whatsapp.net', `${OWNER}@lid`, '5543996375955@s.whatsapp.net']) {
    const f = commandFixture({ sender }); f.ctx.args = ['bot']; await f.handler(f.sock, f.ctx);
    assert.deepEqual(f.calls, []); assert.match(f.replies[0], /exclusivo do dono/);
  }
  const f = commandFixture({ sender: '700000@lid', mapping: `${OWNER}@s.whatsapp.net` });
  f.ctx.args = ['bot']; await f.handler(f.sock, f.ctx); assert.deepEqual(f.calls, ['bot']); assert.match(f.replies.at(-1), /npm start/);
});

test('owner LID confirmed by group metadata can update without an alternate PN or mapping', async () => {
  const f = commandFixture({ sender: '700000@lid' });
  let metadataCalls = 0;
  f.sock.groupMetadata = async jid => {
    assert.equal(jid, f.ctx.jid);
    metadataCalls++;
    return { id: jid, participants: [{ id: '700000@lid', phoneNumber: `${OWNER}@s.whatsapp.net` }] };
  };
  f.ctx.args = ['status'];
  await f.handler(f.sock, f.ctx);
  assert.deepEqual(f.calls, ['status']);
  assert.equal(metadataCalls, 1);
});

test('creator resolved from group metadata is checked once with a different configured owner', async () => {
  const f = commandFixture({ sender: '700000@lid' });
  let metadataCalls = 0, mappingCalls = 0;
  f.sock.groupMetadata = async () => {
    metadataCalls++;
    return { participants: [{ id: '700000@lid', phoneNumber: `${OWNER}@s.whatsapp.net` }] };
  };
  f.sock.signalRepository.lidMapping.getPNForLID = async () => { mappingCalls++; return null; };
  const handler = createUpdateHandler({ service: f.service, config: { ...config, BOT_OWNER: '5511888888888' } });
  f.ctx.args = ['status'];
  await handler(f.sock, f.ctx);
  assert.deepEqual(f.calls, ['status']);
  assert.equal(metadataCalls, 1);
  assert.equal(mappingCalls, 0);
});

test('failed metadata and LID mapping never authorize forged owner fields', async () => {
  const f = commandFixture({ sender: `${OWNER}@lid` });
  f.sock.groupMetadata = async () => { throw Error('metadata unavailable'); };
  f.sock.signalRepository.lidMapping.getPNForLID = async () => { throw Error('mapping unavailable'); };
  f.ctx.args = ['bot'];
  await f.handler(f.sock, f.ctx);
  assert.deepEqual(f.calls, []);
  assert.match(f.replies[0], /exclusivo do dono/);
});

test('conflicting alternate phone and trusted group identity never authorize updates', async () => {
  for (const [known, alternate] of [[`${OWNER}@s.whatsapp.net`, '5511777777777@s.whatsapp.net'], ['5511777777777@s.whatsapp.net', `${OWNER}@s.whatsapp.net`]]) {
    const f = commandFixture({ sender: '700000@lid' });
    f.sock.groupMetadata = async () => ({ participants: [{ id: '700000@lid', phoneNumber: known }] });
    f.ctx.msg.key.participantAlt = alternate;
    f.ctx.args = ['status'];
    await f.handler(f.sock, f.ctx);
    assert.deepEqual(f.calls, []);
    assert.match(f.replies[0], /exclusivo do dono/);
  }
});

test('fromMe update authorization uses the connected account rather than a forged participant', async () => {
  const denied = commandFixture();
  denied.ctx.msg.key.fromMe = true;
  denied.ctx.args = ['status'];
  await denied.handler(denied.sock, denied.ctx);
  assert.deepEqual(denied.calls, []);
  assert.match(denied.replies[0], /exclusivo do dono/);

  const allowed = commandFixture({ sender: '5511777777777@s.whatsapp.net' });
  allowed.sock.user.id = `${OWNER}:7@s.whatsapp.net`;
  allowed.ctx.msg.key.fromMe = true;
  allowed.ctx.args = ['status'];
  await allowed.handler(allowed.sock, allowed.ctx);
  assert.deepEqual(allowed.calls, ['status']);
});

test('status is owner-only and exposes versions and pending restart without invoking installation', async () => {
  const f = commandFixture(); f.ctx.args = ['status']; await f.handler(f.sock, f.ctx);
  assert.deepEqual(f.calls, ['status']); assert.match(f.replies[0], /22.23.3/); assert.match(f.replies[0], /7.0.0-rc14/);
});

test('arbitrary versions, URLs, shell fragments and extra arguments are rejected', async () => {
  for (const args of [['bot', 'https://evil.test'], ['baileys', '8.0.0'], ['node'], ['bot; rm -rf anything']]) {
    const f = commandFixture(); f.ctx.args = args; await f.handler(f.sock, f.ctx); assert.deepEqual(f.calls, []); assert.match(f.replies[0], /COMANDO INVÁLIDO/);
  }
});

test('child process errors are not exposed as logs or secrets in a WhatsApp reply', async () => {
  const f = commandFixture(); f.ctx.args = ['bot']; const handler = createUpdateHandler({ config,
    service: { async update() { throw Object.assign(new Error('private child stderr'), { code: 1 }); } }, logger: { error() {} } });
  await handler(f.sock, f.ctx); assert.ok(!f.replies.join('').includes('private child stderr')); assert.match(f.replies.at(-1), /log do servidor/);
});

test('managed paths exclude runtime state, personal directories, traversal and symlinks by scope', () => {
  for (const name of ['.env', '.ssh/key', 'sessions/a.json', 'storage/alcateia/database.json', 'src/../.env', '/src/x.js', 'src\\x.js', 'src/node_modules/a.js', 'plugins/data/config.json', 'updates/state.json']) assert.equal(managedPath(name), false, name);
  for (const name of ['package.json', 'package-lock.json', '.env.example', 'src/index.js', 'addons/alcateia/src/game/service.js', 'scripts/check-startup.js', 'src/assets/menu-geral.mp4']) assert.equal(managedPath(name), true, name);
});

// `recursive: false` simula uma árvore grande demais para uma resposta só (o GitHub corta a
// lista recursiva) e força o modo antigo, pasta por pasta.
function sourceFixture({ corrupt = false, truncated = false, recursive = true } = {}) {
  const calls = [], bodies = new Map();
  const file = (name, contents) => {
    const data = Buffer.from(contents); const sha = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
    bodies.set(name, data); return { path: name, type: 'blob', mode: '100644', sha, size: data.length };
  };
  const pkg = file('package.json', '{}'), lock = file('package-lock.json', '{}');
  const index = file('src/index.js', 'entry'), boot = file('src/bootstrap.js', 'boot'), check = file('scripts/check-startup.js', 'check');
  const menuGif = file('src/assets/Menu.gif', Buffer.alloc(3 * 1024 * 1024, 7));
  const get = async (url, binary) => {
    calls.push(url);
    if (binary) { const name = url.split('/').slice(6).join('/'); return corrupt ? Buffer.from('corrupt') : bodies.get(name); }
    if (url.endsWith('/commits/main')) return { sha: 'a'.repeat(40), commit: { tree: { sha: 'b'.repeat(40) } } };
    if (url.endsWith(`/git/trees/${'b'.repeat(40)}?recursive=1`)) {
      if (truncated || !recursive) return { truncated: true, tree: [pkg, lock] };
      const dir = (name, sha) => ({ path: name, type: 'tree', mode: '040000', sha: sha.repeat(40) });
      return { truncated: false, tree: [pkg, lock, dir('src', 'c'), index, boot, dir('src/assets', 'f'), menuGif, dir('scripts', 'd'), check,
        dir('.ssh', 'e'), { path: '.ssh/id_rsa', type: 'blob', mode: '100644', sha: '9'.repeat(40), size: 10 }] };
    }
    if (url.endsWith(`/git/trees/${'b'.repeat(40)}`)) return { truncated, tree: [pkg, lock,
      { path: 'src', type: 'tree', mode: '040000', sha: 'c'.repeat(40) },
      { path: 'scripts', type: 'tree', mode: '040000', sha: 'd'.repeat(40) },
      { path: '.ssh', type: 'tree', mode: '040000', sha: 'e'.repeat(40) }] };
    if (url.includes('c'.repeat(40))) return { tree: [index, boot].map(item => ({ ...item, path: item.path.slice(4) })).concat([{ path: 'assets', type: 'tree', mode: '040000', sha: 'f'.repeat(40) }]) };
    if (url.includes('d'.repeat(40))) return { tree: [{ ...check, path: 'check-startup.js' }] };
    if (url.includes('f'.repeat(40))) return { tree: [{ ...menuGif, path: 'assets/Menu.gif' }] };
    throw new Error('unexpected request');
  };
  return { calls, get, bodies };
}

test('GitHub snapshot downloads only allowlisted files from a pinned commit and verifies blob hashes', async () => {
  const f = sourceFixture(); const snapshot = await githubSnapshot({ get: f.get });
  assert.equal(snapshot.files.length, 6); assert.equal(snapshot.sha, 'a'.repeat(40));
  assert.equal((await snapshot.download(snapshot.files.find(x => x.path === 'src/index.js'))).toString(), 'entry');
  assert.ok(!f.calls.some(url => url.includes('e'.repeat(40))));
  assert.ok(f.calls.at(-1).includes(`/lobo-bot/${'a'.repeat(40)}/src/index.js`));
});


test('large approved Menu.gif is downloadable while oversized source files remain rejected', async () => {
  const f = sourceFixture();
  const snapshot = await githubSnapshot({ get: f.get });
  const gif = snapshot.files.find(item => item.path === 'src/assets/Menu.gif');
  assert.ok(gif);
  assert.equal((await snapshot.download(gif)).length, 3 * 1024 * 1024);
  for (const recursive of [true, false]) {
    const oversized = sourceFixture({ recursive });
    const originalGet = oversized.get;
    oversized.get = async (url, binary) => {
      const result = await originalGet(url, binary);
      const large = { type: 'blob', mode: '100644', sha: '1'.repeat(40), size: 3 * 1024 * 1024 };
      if (url.endsWith('?recursive=1') && !result.truncated) result.tree.push({ ...large, path: 'src/large.js' });
      else if (url.includes('/git/trees/') && url.includes('c'.repeat(40))) result.tree.push({ ...large, path: 'large.js' });
      return result;
    };
    await assert.rejects(githubSnapshot({ get: oversized.get }), /excede o limite/);
  }
});

test('GitHub integrity failure or incomplete tree stops the update', async () => {
  const f = sourceFixture({ corrupt: true }); const snapshot = await githubSnapshot({ get: f.get });
  await assert.rejects(snapshot.download(snapshot.files[0]), /integridade/);
  await assert.rejects(githubSnapshot({ get: sourceFixture({ truncated: true }).get }), /incompleta/);
});

test('transient raw failures retry twice then use the exact pinned GitHub blob', async () => {
  const f = sourceFixture(), waits = [], urls = [];
  const get = async (url, binary) => {
    if (binary) { urls.push(url); throw Object.assign(Error('connection lost'), { code: 'ECONNRESET' }); }
    if (url.includes('/git/blobs/')) {
      urls.push(url); const bytes = f.bodies.get('package.json');
      return { sha: url.split('/').at(-1), encoding: 'base64', size: bytes.length, content: bytes.toString('base64') };
    }
    return f.get(url, binary);
  };
  const source = await githubSnapshot({ get, wait: async ms => waits.push(ms) });
  const file = source.files.find(item => item.path === 'package.json');
  assert.equal((await source.download(file)).toString(), '{}');
  assert.deepEqual(waits, [500, 1500]); assert.equal(urls.length, 4);
  assert.ok(urls.at(-1).endsWith('/git/blobs/' + file.sha));
});

test('a truncated raw response can recover only through bytes matching the expected blob hash', async () => {
  const f = sourceFixture(); let fallback = 0;
  const source = await githubSnapshot({ get: async (url, binary) => {
    if (binary) return Buffer.from('truncated');
    if (url.includes('/git/blobs/')) { fallback++; const bytes = f.bodies.get('package.json'); return { sha: url.split('/').at(-1), encoding: 'base64', content: bytes.toString('base64') }; }
    return f.get(url, binary);
  }, wait: async () => {} });
  assert.equal((await source.download(source.files[0])).toString(), '{}'); assert.equal(fallback, 1);
});

for (const [name, blob] of [
  ['wrong SHA', () => ({ sha: '0'.repeat(40), encoding: 'base64', content: 'e30=' })],
  ['invalid encoding', sha => ({ sha, encoding: 'utf8', content: '{}' })],
  ['malformed base64', sha => ({ sha, encoding: 'base64', content: '!!!' })],
  ['oversized blob', sha => ({ sha, encoding: 'base64', content: 'e30=', size: 3 * 1024 * 1024 })],
]) test(`fallback rejects ${name} without accepting unverified bytes`, async () => {
  const f = sourceFixture(); const source = await githubSnapshot({ get: async (url, binary) => {
    if (binary) throw Error('raw failed');
    if (url.includes('/git/blobs/')) return blob(url.split('/').at(-1));
    return f.get(url, binary);
  }, wait: async () => {} });
  await assert.rejects(source.download(source.files[0]), error => error.code === 'DOWNLOAD_INVALID_BLOB' && error.updateFile === 'package.json');
});

test('fallback content hash mismatch remains a hard failure with a safe file diagnostic', async () => {
  const f = sourceFixture(); const source = await githubSnapshot({ get: async (url, binary) => {
    if (binary) return Buffer.from('corrupt raw');
    if (url.includes('/git/blobs/')) return { sha: url.split('/').at(-1), encoding: 'base64', content: Buffer.from('corrupt blob').toString('base64') };
    return f.get(url, binary);
  }, wait: async () => {} });
  await assert.rejects(source.download(source.files[0]), { code: 'DOWNLOAD_HASH_MISMATCH', updateFile: 'package.json' });
});

test('all official download attempts exhausted produces a bounded file-specific error', async () => {
  const f = sourceFixture(), waits = []; let attempts = 0;
  const source = await githubSnapshot({ get: async (url, binary) => {
    if (binary || url.includes('/git/blobs/')) { attempts++; throw Object.assign(Error('secret transport details'), { response: { status: 503 } }); }
    return f.get(url, binary);
  }, wait: async ms => waits.push(ms) });
  await assert.rejects(source.download(source.files[0]), error => error.updateFile === 'package.json' && error.response.status === 503 && !error.message.includes('secret'));
  assert.equal(attempts, 6); assert.deepEqual(waits, [500, 1500, 500, 1500]);
});

test('metadata request retries transient rate limiting without changing the pinned commit', async () => {
  const f = sourceFixture(); let calls = 0;
  const source = await githubSnapshot({ get: async (url, binary) => {
    if (url.endsWith('/commits/main') && calls++ < 2) throw Object.assign(Error('rate'), { response: { status: 429 } });
    return f.get(url, binary);
  }, wait: async () => {} });
  assert.equal(calls, 3); assert.equal(source.sha, 'a'.repeat(40));
});

test('permission refusal does not loop retrying the same endpoint', async () => {
  const { retryRequest } = require('../src/updater/source'); let calls = 0;
  await assert.rejects(retryRequest(async () => { calls++; throw Object.assign(Error('denied'), { response: { status: 403 } }); }, async () => assert.fail('must not wait')), /denied/);
  assert.equal(calls, 1);
});

test('atualização concluída avisa antes de solicitar reinício automático', async () => {
  const f = commandFixture();
  let restarted = false;
  const handler = createUpdateHandler({ config, service: {
    async update() { return { version: '1.2.0', backup: 'safe-backup' }; },
  }, restart: {
    canRestart: () => true,
    requestRestart() { assert.match(f.replies.at(-1), /Reiniciando automaticamente/); restarted = true; },
  } });
  f.ctx.args = ['bot']; await handler(f.sock, f.ctx);
  assert.equal(restarted, true);
});

test('failed completion notice cannot prevent automatic restart or claim the application failed', async () => {
  const f = commandFixture(); f.ctx.args = ['bot']; let restarted = 0;
  const send = f.sock.sendMessage;
  f.sock.sendMessage = async (jid, content) => { if (readable(content.text).includes('ATUALIZAÇÃO INSTALADA')) throw Error('private transport details'); return send(jid, content); };
  await createUpdateHandler({ service: f.service, config, logger: { warn() {} }, restart: { canRestart: () => true, requestRestart: () => { restarted++; return true; } } })(f.sock, f.ctx);
  assert.equal(restarted, 1); assert.deepEqual(f.calls, ['bot']);
  assert.ok(!f.replies.some(text => readable(text).includes('ATUALIZAÇÃO NÃO CONCLUÍDA')));
});

test('failed initial notice still processes an authorized update request', async () => {
  const f = commandFixture(); f.ctx.args = ['bot']; let restarted = 0;
  const send = f.sock.sendMessage;
  f.sock.sendMessage = async (jid, content) => { if (readable(content.text).includes('ATUALIZAÇÃO INICIADA')) throw Error('network'); return send(jid, content); };
  await createUpdateHandler({ service: f.service, config, logger: { warn() {} }, restart: { canRestart: () => true, requestRestart: () => { restarted++; return true; } } })(f.sock, f.ctx);
  assert.equal(restarted, 1); assert.deepEqual(f.calls, ['bot']);
});

test('a completion notice that never resolves has a bounded deadline and still restarts', async () => {
  const f = commandFixture(); f.ctx.args = ['bot']; let restarted = 0;
  const send = f.sock.sendMessage;
  f.sock.sendMessage = (jid, content) => readable(content.text).includes('ATUALIZAÇÃO INSTALADA') ? new Promise(() => {}) : send(jid, content);
  await createUpdateHandler({ service: f.service, config, notifyTimeoutMs: 5, logger: { warn() {} }, restart: { canRestart: () => true, requestRestart: () => { restarted++; return true; } } })(f.sock, f.ctx);
  assert.equal(restarted, 1);
});

test('pending restart requests only reload applied files without running another installation', async () => {
  const f = commandFixture(); f.ctx.args = ['bot']; let restarted = 0;
  const service = { needsRestart: true, update: () => assert.fail('must not reinstall') };
  await createUpdateHandler({ service, config, restart: { canRestart: () => true, requestRestart: () => { restarted++; return true; } } })(f.sock, f.ctx);
  assert.equal(restarted, 1); assert.match(f.replies.at(-1), /arquivos novos já estão aplicados/);
});

test('RESTART_REQUIRED from a compatible service is recovered through the supervisor', async () => {
  const f = commandFixture(); f.ctx.args = ['bot']; let restarted = 0;
  const service = { update: async () => { throw Object.assign(Error('pending'), { code: 'RESTART_REQUIRED' }); } };
  await createUpdateHandler({ service, config, restart: { canRestart: () => true, requestRestart: () => { restarted++; return true; } } })(f.sock, f.ctx);
  assert.equal(restarted, 1); assert.ok(!f.replies.some(text => readable(text).includes('ATUALIZAÇÃO NÃO CONCLUÍDA')));
});

test('failure before application never requests restart', async () => {
  const f = commandFixture(); f.ctx.args = ['bot'];
  const service = { update: async () => { throw Error('network failed'); } };
  await createUpdateHandler({ service, config, logger: { error() {} }, restart: { canRestart: () => true, requestRestart: () => assert.fail('must not restart') } })(f.sock, f.ctx);
  assert.match(readable(f.replies.at(-1)), /ATUALIZAÇÃO NÃO CONCLUÍDA/);
});

test('failed restart request preserves application success and a repeated command retries only restart', async () => {
  const f = commandFixture(); f.ctx.args = ['bot']; let installs = 0, restarts = 0;
  const service = { needsRestart: false, update: async () => { installs++; service.needsRestart = true; return { version: 'new', backup: 'backup-safe' }; } };
  const handler = createUpdateHandler({ service, config, restart: { canRestart: () => true, requestRestart: () => ++restarts > 1 } });
  await handler(f.sock, f.ctx); assert.match(readable(f.replies.at(-1)), /ARQUIVOS ATUALIZADOS/);
  await handler(f.sock, f.ctx); assert.equal(installs, 1); assert.equal(restarts, 2);
});

test('pending restart remains owner-only and never trusts forged role fields', async () => {
  const f = commandFixture({ sender: '5511777777777@s.whatsapp.net' }); f.ctx.args = ['bot'];
  await createUpdateHandler({ service: { needsRestart: true }, config, restart: { canRestart: () => true, requestRestart: () => assert.fail('unauthorized restart') } })(f.sock, f.ctx);
  assert.match(f.replies[0], /exclusivo do dono/);
});

test('help and status explain automatic supervision instead of requiring repeated panel restarts', async () => {
  const f = commandFixture(); const handler = createUpdateHandler({ service: f.service, config, restart: { canRestart: () => true } });
  await handler(f.sock, f.ctx); assert.match(f.replies[0], /Reinício automático ativo/); assert.ok(!f.replies[0].includes('reinicie o bot pelo painel'));
  f.ctx.args = ['status']; await handler(f.sock, f.ctx); assert.match(f.replies.at(-1).replace(/[`*_]/g, ''), /Supervisor automático: ativo/);
});

test('a verificação de atualização gasta 2 consultas à API, não uma por pasta', async () => {
  const f = sourceFixture();
  const snapshot = await githubSnapshot({ get: f.get });
  assert.deepEqual(f.calls, [
    `https://api.github.com/repos/SrOraku/lobo-bot/commits/main`,
    `https://api.github.com/repos/SrOraku/lobo-bot/git/trees/${'b'.repeat(40)}?recursive=1`,
  ]);
  assert.deepEqual(snapshot.files.map(item => item.path).sort(), ['package-lock.json', 'package.json', 'scripts/check-startup.js', 'src/assets/Menu.gif', 'src/bootstrap.js', 'src/index.js']);
  assert.ok(!snapshot.files.some(item => item.path.startsWith('.ssh')), 'pastas fora da lista continuam fora');
});

test('árvore cortada pelo GitHub volta ao modo pasta por pasta com o mesmo resultado', async () => {
  const whole = await githubSnapshot({ get: sourceFixture().get });
  const f = sourceFixture({ recursive: false });
  const split = await githubSnapshot({ get: f.get });
  assert.deepEqual(split.files, whole.files);
  assert.ok(f.calls.length > 3, 'consultou as pastas');
});

test('a consulta única aplica as mesmas regras de pasta do modo antigo', async () => {
  for (const [entry, message] of [
    [{ path: 'src/pasta ruim', type: 'tree', mode: '040000', sha: '7'.repeat(40) }, /Diretório inválido/],
    [{ path: 'src/link', type: 'tree', mode: '120000', sha: '7'.repeat(40) }, /Diretório inválido/],
    [{ path: 'src/a b/x.js', type: 'blob', mode: '100644', sha: '7'.repeat(40), size: 1 }, /Estrutura de diretórios inválida/],
    [{ path: `src/${Array(13).fill('d').join('/')}/x.js`, type: 'blob', mode: '100644', sha: '7'.repeat(40), size: 1 }, /Estrutura de diretórios inválida/],
    [{ path: 'src/atalho.js', type: 'blob', mode: '120000', sha: '7'.repeat(40), size: 1 }, /arquivo não suportado/],
  ]) {
    const f = sourceFixture();
    const get = async (url, binary) => { const result = await f.get(url, binary); if (url.endsWith('?recursive=1')) result.tree.push(entry); return result; };
    await assert.rejects(githubSnapshot({ get }), message, entry.path);
  }
});

test('limite de consultas do GitHub vira GITHUB_RATE_LIMIT, sem repetir e com a hora de liberação', async () => {
  const { retryRequest } = require('../src/updater/source');
  let tries = 0;
  const limited = Object.assign(new Error('Limite de consultas do GitHub atingido.'), { code: 'GITHUB_RATE_LIMIT', response: { status: 403 }, resetAt: 1_800_000_000_000 });
  await assert.rejects(retryRequest(async () => { tries++; throw limited; }, async () => {}), { code: 'GITHUB_RATE_LIMIT' });
  assert.equal(tries, 1, 'repetir só gastaria mais consultas');
  // request() converte a resposta do GitHub (403 + x-ratelimit-remaining: 0).
  const axios = require('axios'), original = axios.get;
  axios.get = async () => { throw Object.assign(new Error('Request failed with status code 403'), { response: { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' } } }); };
  try {
    await assert.rejects(githubSnapshot(), error => error.code === 'GITHUB_RATE_LIMIT' && error.resetAt === 1_800_000_000_000 && error.response.status === 403);
    axios.get = async () => { throw Object.assign(new Error('Request failed with status code 403'), { response: { status: 403, headers: {} } }); };
    await assert.rejects(githubSnapshot(), error => error.code === undefined && error.response.status === 403, '403 sem limite continua um 403 comum');
  } finally { axios.get = original; }
});

// ── diagnóstico, commit instalado e confirmação honesta ──
test('status mostra o commit instalado, o que está rodando e o do GitHub, e avisa quando falta reiniciar', async () => {
  const f = commandFixture(); f.ctx.args = ['status'];
  f.service.status = async () => ({ version: '1.0.0', node: '24.18.0', baileys: '7.0.0-rc14', installedSha: 'b'.repeat(40), runningSha: 'a'.repeat(40), commitPending: true });
  f.service.remote = async () => 'c'.repeat(40);
  await f.handler(f.sock, f.ctx);
  const text = readable(f.replies.at(-1));
  assert.match(text, /Commit instalado:.*bbbbbbb.*em execução:.*aaaaaaa.*no GitHub:.*ccccccc/);
  assert.match(text, /ainda roda o código antigo: falta reiniciar/);
  f.service.status = async () => ({ version: '1.0.0', node: '24', baileys: 'x', installedSha: 'c'.repeat(40), runningSha: 'c'.repeat(40), commitPending: false });
  await f.handler(f.sock, f.ctx); assert.match(readable(f.replies.at(-1)), /versão mais recente do GitHub/);
  f.service.status = async () => ({ version: '1.0.0', node: '24', baileys: 'x', installedSha: null, runningSha: null });
  f.service.remote = async () => { throw Error('sem rede'); };
  await f.handler(f.sock, f.ctx); assert.match(readable(f.replies.at(-1)), /não registrado \(instalação inicial\)/, 'sem GitHub o status ainda sai');
});

test('!atualizar diagnostico resume a última falha (etapa, testes, arquivo, memória) sem despejar log', async () => {
  const f = commandFixture(); f.ctx.args = ['diagnóstico'];
  f.service.diagnostic = async () => ({ status: { installedSha: 'a'.repeat(40), runningSha: 'a'.repeat(40) }, remote: 'a'.repeat(40),
    report: { ok: false, at: '2026-12-08T13:00:00Z', durationMs: 42000, stage: 'testes críticos', code: 'TESTS_FAILED', reason: 'Os testes da versão nova reprovaram.', tests: ['test/a.test.js'],
      testDetails: [{ file: 'test/a.test.js', name: 'soma', line: 7, message: '1 !== 2' }], testsUnfinished: ['test/lento.test.js'], node: '24.18.0', platform: 'linux-x64', memoryMb: 512,
      timeline: [{ step: 'preparação', ms: 20 }, { step: 'testes críticos', ms: 41000, failed: true }], testRun: { exitCode: 1, pass: 10, fail: 1, concurrency: 2 } },
    tests: { counts: { pass: 10, fail: 1 }, exitCode: 1, signal: null, timedOut: false, suspectedMemoryKill: true, concurrency: 2 } });
  await f.handler(f.sock, f.ctx);
  const text = readable(f.replies.at(-1));
  for (const expected of ['DIAGNÓSTICO DA ATUALIZAÇÃO', 'Etapa: testes críticos', 'Código: TESTS FAILED', 'test/a.test.js:7 › soma — 1 !== 2', 'Não terminou: test/lento.test.js',
    'testes críticos ✖ 41s', '10 ok, 1 falhas', 'saída 1', 'suspeita de falta de memória', 'Node 24.18.0', '512 MB', 'versão mais recente', 'updates/last-report.json']) assert.ok(text.includes(expected), expected);
  assert.ok(text.split('\n').length < 30, 'curto o bastante para o WhatsApp');
  for (const alias of ['diag', 'diagnostico', 'relatorio']) { f.ctx.args = [alias]; await f.handler(f.sock, f.ctx); assert.match(readable(f.replies.at(-1)), /DIAGNÓSTICO DA ATUALIZAÇÃO/, alias); }
  const empty = commandFixture(); empty.ctx.args = ['diagnostico']; empty.service.diagnostic = async () => ({ status: null, report: null, tests: null });
  await empty.handler(empty.sock, empty.ctx); assert.match(readable(empty.replies.at(-1)), /Nenhuma tentativa de atualização registrada/);
});

test('o processo que instala não declara a atualização concluída: pede o aviso para o processo novo', async () => {
  const f = commandFixture(); f.ctx.args = ['bot']; const noted = []; let restarts = 0;
  f.service.update = async () => ({ version: '1.0.0', sha: 'd'.repeat(40), backup: 'backup-x' });
  f.service.noteRestart = async data => { noted.push(data); };
  await createUpdateHandler({ service: f.service, config, logger: { error() {} }, restart: { canRestart: () => true, requestRestart: () => { restarts++; return true; } } })(f.sock, f.ctx);
  const text = readable(f.replies.join('\n'));
  assert.match(text, /ATUALIZAÇÃO INSTALADA/); assert.match(text, /commit.*ddddddd/); assert.match(text, /Quando o bot voltar eu confirmo aqui qual commit está rodando/);
  assert.ok(!/ATUALIZAÇÃO CONCLUÍDA/.test(text), 'ainda é o código antigo em execução');
  assert.deepEqual(noted, [{ jid: '120000@g.us', sha: 'd'.repeat(40), version: '1.0.0' }]); assert.equal(restarts, 1);
  // Sem supervisor: nada de promessa de reinício automático, e o aviso ao processo novo não é gravado.
  const manual = commandFixture(); manual.ctx.args = ['bot']; manual.service.update = async () => ({ version: '1.0.0', sha: 'd'.repeat(40) });
  manual.service.noteRestart = async () => assert.fail('sem supervisor não há processo novo para confirmar');
  await createUpdateHandler({ service: manual.service, config, logger: { error() {} }, restart: { canRestart: () => false, requestRestart: () => assert.fail() } })(manual.sock, manual.ctx);
  assert.match(readable(manual.replies.at(-1)), /continua rodando o código ANTIGO até ser reiniciado/);
});

test('a falha mostra o motivo e aponta o diagnóstico completo', async () => {
  const f = commandFixture(); f.ctx.args = ['bot'];
  const service = { update: async () => { throw new (require('../src/updater/service').UpdateError)('Etapa: testes críticos. Código: TESTS_FAILED. Testes que falharam: test/a.test.js.', 'TESTS_FAILED'); } };
  await createUpdateHandler({ service, config, logger: { error() {} }, restart: { canRestart: () => true, requestRestart: () => assert.fail() } })(f.sock, f.ctx);
  const text = readable(f.replies.at(-1));
  assert.match(text, /Código: TESTS FAILED/); assert.match(text, /!!atualizar diagnostico/);
});

// Substitui o antigo scripts/check-expansion-startup.js (sem nenhum uso).
test('o registro de comandos carrega sem abrir o WhatsApp e tem os comandos essenciais, inclusive !atualizarbot', () => {
  require('../src/handlers/commands').loadAllCommands();
  const { registry } = require('../src/core/commandRegistry');
  for (const command of ['conquistas', 'carreira', 'investir', 'banco', 'escudo', 'boosts', 'streak', 'atividadegrupo', 'surpresa', '2048', 'gartic', 'antipv', 'lastfm', 'transcrever', 'atualizarbot', 'atualizar', 'addwok'])
    assert.equal(typeof registry.get(command)?.handler, 'function', `comando essencial ausente: ${command}`);
});

// TRAVA DE TRANSIÇÃO. O atualizador atual não tem teto de quantidade de arquivos, mas as instalações que ainda têm o atualizador antigo
// recusam qualquer versão com mais de 500 arquivos gerenciados ou mais de 15 MiB e falham na "consulta ao GitHub" (UPDATE_FAILED).
// Elas só aceitam a main assim: o atualizador antigo consulta sempre a main. Quando todas as instalações tiverem rodado `!atualizar bot`
// uma vez a partir desta versão (o commit instalado aparece em `!atualizar status`), esta trava deixa de fazer sentido: apague estes testes.
// Detalhes e o passo manual para instalações travadas: docs/ATUALIZACAO-BRONXYS.md.
//
// A lista vem do manifest.json, NÃO do git: na hospedagem a instalação é uma cópia git e a pasta de preparo do atualizador (updates/stage-*)
// fica dentro dela; `git ls-files` ali acha o .git da instalação, devolve 0 arquivos e reprovava os "testes críticos" (foi o que travou a Bronxys).
function managedFootprint(root) {
  const fs = require('node:fs');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const names = Object.keys(manifest.files);
  for (const extra of ['manifest.json', 'manifest.sig']) if (!names.includes(extra) && fs.existsSync(path.join(root, extra))) names.push(extra);
  const missing = names.filter(name => !fs.existsSync(path.join(root, name)));
  const bytes = names.reduce((total, name) => total + (fs.existsSync(path.join(root, name)) ? fs.statSync(path.join(root, name)).size : 0), 0);
  return { files: names.length, bytes, missing };
}

test('transição: a main continua dentro do limite do atualizador antigo (500 arquivos e 15 MiB)', () => {
  const LEGACY_UPDATER_MAX_FILES = 500, LEGACY_UPDATER_MAX_BYTES = 15 * 1024 * 1024;
  const { files, bytes, missing } = managedFootprint(path.join(__dirname, '..'));
  assert.deepEqual(missing, [], 'o manifest.json lista arquivos que não existem');
  assert.ok(files > 400, `a lista tem de existir (${files})`);
  assert.ok(files <= LEGACY_UPDATER_MAX_FILES, `${files} arquivos gerenciados: acima de ${LEGACY_UPDATER_MAX_FILES}, o limite do atualizador antigo. As instalações antigas deixariam de conseguir atualizar. Junte arquivos de teste pequenos ou, se todas as instalações já têm o atualizador novo, apague este teste.`);
  assert.ok(bytes <= LEGACY_UPDATER_MAX_BYTES, `${(bytes / 1048576).toFixed(1)} MiB gerenciados: acima do limite de 15 MiB do atualizador antigo.`);
  // O atualizador atual, ao contrário do antigo, não limita a quantidade.
  assert.equal(require('../src/updater/source').MAX_FILES, Infinity);
});

test('transição: a conferência da trava não depende de git (a instalação na hospedagem é uma cópia git)', () => {
  const fs = require('node:fs'), os = require('node:os');
  const { spawnSync } = require('node:child_process');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-trava-'));
  try {
    const stage = path.join(base, 'updates', 'stage-x');
    fs.mkdirSync(path.join(stage, 'src'), { recursive: true });
    const gitParent = spawnSync('git', ['init', '-q', base], { stdio: 'ignore' }).status === 0; // sem git no servidor: só não há cópia git
    fs.writeFileSync(path.join(stage, 'src/a.js'), '12345');
    fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify({ files: { 'src/a.js': 'x' } }));
    const found = managedFootprint(stage);
    assert.deepEqual({ files: found.files, missing: found.missing }, { files: 2, missing: [] }, `gitParent=${gitParent}`);
    assert.equal(found.bytes, 5 + fs.statSync(path.join(stage, 'manifest.json')).size);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
