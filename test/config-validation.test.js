'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');

function freshConfig(env = {}) {
  for (const key of ['BOT_OWNER','BOT_OWNERS','MAX_RECONNECT','XP_COOLDOWN_SEC','NODE_ENV','LOG_LEVEL','LOG_COMMANDS','GOLD_START','XP_PER_MESSAGE','XP_PREMIUM_MULTIPLIER','BATTLE_TIMEOUT','INACTIVITY_DAYS','CMD_COOLDOWN_MS','PREFIX','SESSION_NAME','BOT_NAME','BOT_DESCRIPTION','DEVELOPER_NAME','DEVELOPER_CONTACT','REDIS_URL','YOUTUBE_API_KEY','LASTFM_API_KEY','ASSEMBLYAI_API_KEY','BRONXYS_API_KEY']) {
    delete process.env[key];
  }
  Object.assign(process.env, env);
  delete require.cache[require.resolve('../src/config/index')];
  return require('../src/config/index');
}

test('configuração exige dono explícito antes de iniciar', () => {
  const config = freshConfig();
  const result = config.validate();
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('BOT_OWNER')));
});

test('configuração aceita dono válido e aplica defaults não sensíveis', () => {
  const config = freshConfig({ BOT_OWNER: '5511999999999' });
  const result = config.validate();
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(config.get('PREFIX'), '!');
  assert.equal(config.get('DEVELOPER_CONTACT'), '');
});

test('configuração rejeita números não finitos e fora dos limites', () => {
  for (const value of ['NaN','Infinity','-1','101']) {
    const config = freshConfig({ BOT_OWNER: '5511999999999', MAX_RECONNECT: value });
    const result = config.validate();
    assert.equal(result.ok, false, 'MAX_RECONNECT=' + value);
    assert.ok(result.errors.some(error => error.includes('MAX_RECONNECT')));
  }
});

test('configuração rejeita telefone de dono malformado', () => {
  const config = freshConfig({ BOT_OWNER: '+5511999999999' });
  const result = config.validate();
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(error => error.includes('BOT_OWNER')));
});

// ── plataforma (antes test/platform.test.js; junto para caber no limite de 500 arquivos do atualizador antigo) ──
{
const { detectPlatform, describePlatform } = require('../src/utils/platform');

require('node:test')('identifica Windows, macOS e Linux', () => {
  assert.equal(detectPlatform({ platform: 'win32', env: {}, skipFilesystemCheck: true }).family, 'windows');
  assert.equal(detectPlatform({ platform: 'darwin', env: {}, skipFilesystemCheck: true }).family, 'macos');
  assert.equal(detectPlatform({ platform: 'linux', env: {}, skipFilesystemCheck: true }).family, 'linux');
});

require('node:test')('identifica Android por variáveis do sistema', () => {
  const android = detectPlatform({
    platform: 'linux',
    env: { ANDROID_ROOT: '/system', ANDROID_DATA: '/data' },
    skipFilesystemCheck: true
  });
  assert.equal(android.family, 'android');
  assert.equal(android.android, true);
  assert.equal(android.termux, false);
});

require('node:test')('identifica Termux por TERMUX_VERSION ou PREFIX', () => {
  const byVersion = detectPlatform({ platform: 'linux', env: { TERMUX_VERSION: '0.119' }, skipFilesystemCheck: true });
  const byPrefix = detectPlatform({ platform: 'linux', env: { PREFIX: '/data/data/com.termux/files/usr' }, skipFilesystemCheck: true });
  assert.equal(byVersion.termux, true);
  assert.equal(byVersion.family, 'android');
  assert.equal(byPrefix.termux, true);
});

require('node:test')('identifica contêiner e provedores de hospedagem sem confundir host com sistema', () => {
  const render = detectPlatform({
    platform: 'linux',
    env: { RENDER: 'true', KUBERNETES_SERVICE_HOST: '10.0.0.1' },
    skipFilesystemCheck: true
  });
  assert.equal(render.family, 'linux');
  assert.equal(render.host, 'render');
  assert.equal(render.container, true);
});

require('node:test')('não altera o ambiente e produz descrição legível', () => {
  const env = { GITHUB_ACTIONS: 'true' };
  const info = detectPlatform({ platform: 'linux', arch: 'arm64', env, nodeVersion: '22.12.0', skipFilesystemCheck: true });
  assert.equal(env.GITHUB_ACTIONS, 'true');
  assert.match(describePlatform(info), /Linux \| arm64 \| Node 22\.12\.0 \| host: github-actions/);
});
}
