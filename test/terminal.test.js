'use strict';
// Junção de arquivos de teste pequenos (terminal e atalhos: entrada, atalhos, registro de atividade, console de comandos e execução em segundo plano).
// Cada arquivo original é um bloco com o mesmo conteúdo e a mesma ordem; nenhum teste foi alterado ou removido.
// Motivo: as instalações com o atualizador antigo só aceitam 500 arquivos gerenciados (docs/ATUALIZACAO-BRONXYS.md).

// ── test/terminal-input.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { askConsole, localAsk } = require('../src/utils/terminal-input');
const { choosePairingNumber } = require('../src/utils/pairing-number');
test('escolha de número usa o console do inicializador e ignora respostas de outro pedido', async () => {
  const channel = new EventEmitter(); channel.connected = true;
  channel.send = message => {
    assert.equal(message.type, 'lobo:prompt'); assert.match(message.question, /Digite o número/);
    channel.emit('message', {type:'lobo:prompt-answer',id:'outro',answer:'5543920030769'});
    channel.emit('message', {type:'lobo:prompt-answer',id:message.id,answer:'5511988887777'});
  };
  const number = await choosePairingNumber(question => askConsole(question, {channel,supervised:true}));
  assert.equal(number,'5511988887777');
  assert.equal(channel.listenerCount('message'),0);
});
test('sem inicializador a pergunta continua usando o console local, sem número padrão', async () => {
  let asked = false;
  assert.equal(await askConsole('Número?', {supervised:false,ask:async question => {asked = true; assert.equal(question,'Número?'); return '5511988887777';}}),'5511988887777');
  assert.ok(asked);
});

function consoleStreams(t) {
  const input = new PassThrough(), output = new PassThrough();
  t.after(() => { input.destroy(); output.destroy(); });
  const listeners = () => [input.listenerCount('error'), input.listenerCount('close'), input.listenerCount('end'), output.listenerCount('error')];
  const before = listeners();
  return { input, output, checkCleanup: () => assert.deepEqual(listeners(), before) };
}

test('console local aceita resposta por pipe sem TTY e remove espaços', async t => {
  const streams = consoleStreams(t);
  let prompt = '';
  streams.output.on('data', chunk => { prompt += chunk; });
  const answer = localAsk('Número do dono: ', streams);
  streams.input.write(' 5511988887777 \n');
  assert.equal(await answer, '5511988887777');
  assert.equal(prompt, 'Número do dono: ');
  streams.checkCleanup();
});

test('console local rejeita EOF sem deixar a pergunta pendente', async t => {
  const streams = consoleStreams(t);
  const rejected = assert.rejects(localAsk('Número do dono: ', streams), { code: 'CONSOLE_CLOSED' });
  streams.input.end();
  await rejected;
  streams.checkCleanup();
});

test('console local rejeita fechamento abrupto ou entrada já fechada', async t => {
  const streams = consoleStreams(t);
  const rejected = assert.rejects(localAsk('Número do dono: ', streams), { code: 'CONSOLE_CLOSED' });
  streams.input.destroy();
  await rejected;
  streams.checkCleanup();
  await assert.rejects(localAsk('Número do dono: ', streams), { code: 'CONSOLE_CLOSED' });
  streams.checkCleanup();
});

test('console local rejeita erro de leitura e libera os listeners', async t => {
  const streams = consoleStreams(t);
  const cause = new Error('pipe interrompido');
  const rejected = assert.rejects(localAsk('Número do dono: ', streams), error => error.code === 'CONSOLE_ERROR' && error.cause === cause);
  streams.input.emit('error', cause);
  await rejected;
  streams.checkCleanup();
});
}

// ── test/shortcuts.test.js ──
{
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {resolveInput,SHORT}=require('../src/commands/shortcuts');
const canonical=new Set([...Object.values(SHORT),'familia','clan','rp','adm']);
const resolve=(command,args=[])=>resolveInput(command,args,name=>canonical.has(name));
test('atalhos e acentos usam comandos existentes sem modificar nomes e argumentos livres',()=>{
  assert.deepEqual(resolve('família',['Alcateia','Criar','Lua','Azul']),{command:'familia',args:['criar','Lua','Azul']});
  assert.deepEqual(resolve('fam',['cr','Família','Rosa']),{command:'familia',args:['criar','Família','Rosa']});
  assert.deepEqual(resolve('alc',['fam','pf']),{command:'alcateia',args:['familia','perfil']});
  assert.deepEqual(resolve('clã',['cr','ÁGUIAS']),{command:'clan',args:['criar','ÁGUIAS']});
  assert.deepEqual(resolve('fam',['saq','100']),{command:'familia',args:['retirar','100']});
  assert.deepEqual(resolve('rp',['ini']),{command:'rp',args:['iniciar']});
});
test('comando/alias real tem prioridade e atalho sem destino não é inventado',()=>{
  assert.deepEqual(resolveInput('fam',['cr'],name=>['fam','familia'].includes(name)),{command:'fam',args:['cr']});
  assert.deepEqual(resolveInput('tr',['1'],()=>false),{command:'tr',args:['1']});
});
test('atalhos administrativos apontam para os mesmos destinos que exigem dono/admin',()=>{
  assert.deepEqual(resolve('ds',['add','5511999999999']),{command:'donos',args:['adicionar','5511999999999']});
  assert.deepEqual(resolve('up',['b']),{command:'atualizar',args:['bot']});
  assert.deepEqual(resolve('adm',['p','lib','@pessoa']),{command:'adm',args:['perm','permitir','@pessoa']});
  for(const [alias,target] of Object.entries(SHORT)) assert.equal(resolve(alias).command,target);
});
test('prefixos automáticos são inequívocos e não substituem comandos registrados',()=>{
  const {availableShortcuts}=require('../src/commands/shortcuts');
  const names=['investigar','inventar','recompensa','abc'];
  const exists=name=>names.includes(name);
  const routes=availableShortcuts(exists,names);
  assert.equal(routes.has('inv'),false);
  assert.equal(routes.get('rec'),'recompensa');
  assert.deepEqual(resolveInput('rec',['Texto','Árvore'],exists,names),{command:'recompensa',args:['Texto','Árvore']});
  assert.equal(availableShortcuts(name=>exists(name)||name==='rec',names).has('rec'),false);
});
test('argumentos livres e comandos completos são preservados',()=>{
  assert.deepEqual(resolve('adm',['n','Árvore','DA','Lua']),{command:'adm',args:['nome','Árvore','DA','Lua']});
  assert.deepEqual(resolve('rp',['Um','Nome']),{command:'rp',args:['Um','Nome']});
  assert.deepEqual(resolve('play',['AC/DC','Thunderstruck']),{command:'play',args:['AC/DC','Thunderstruck']});
  assert.deepEqual(resolve('família',['criar','Lua','Azul']),{command:'familia',args:['criar','Lua','Azul']});
});
test('atalhos de operações e recursos convergem para os comandos originais',()=>{
  assert.deepEqual(resolve('ati',['diag']),{command:'ativacoes',args:['diagnostico']});
  assert.deepEqual(resolve('ativ',['al']),{command:'ativar',args:['antilink']});
  assert.deepEqual(resolve('des',['alg']),{command:'desativar',args:['antilinkgrupo']});
  assert.deepEqual(resolve('alc',['admin','bk']),{command:'alcateia',args:['admin','backup']});
});
}

// ── test/activity-logger.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createActivityLogger } = require('../src/utils/activity-logger');
function fixture(options = {}) {
  const out = [], err = [], file = [], errors = [];
  const app = createActivityLogger({ stdout: { write: v => out.push(v) }, stderr: { write: v => err.push(v) },
    file: { write: v => file.push(v) }, errorFile: { write: v => errors.push(v) }, ...options });
  return { ...app, out, err, file, errors };
}
test('group command summaries remain visible despite legacy LOG_LEVEL=error, with real prefix', () => {
  const x = fixture({ level: 'error', prefix: () => '#' });
  x.logCommand('55119999@s.whatsapp.net', 'menu', '120000@g.us', { userName: 'Ana', groupName: 'Alcateia' });
  // Duas linhas por comando: o pedido e quem pediu; depois, o grupo pelo nome.
  const [first, second] = x.out.join('').split('\n');
  assert.match(first, /^\d{2}:\d{2} ❯ #menu\s+👤 Ana ··9999$/); assert.equal(second.trim(), '👥 Alcateia');
  assert.ok(!x.out.join('').includes('120000@g.us'), 'o identificador do grupo não polui o console');
  const record = JSON.parse(x.file[0]); assert.equal(record.type, 'command'); assert.equal(record.group, '120000@g.us');
});
test('debug and generic routine info do not clutter console; real errors remain visible', () => {
  const x = fixture(); x.logger.info('routine noise'); x.logger.warn({ privKey: 'secret' }, 'internal warning');
  x.logger.error({ code: 'EACCES', creds: { privateKey: 'secret' }, err: { message: 'private error body' } }, 'Falha de escrita');
  assert.equal(x.out.length, 0); assert.match(x.err.join(''), /Falha de escrita.*EACCES/);
  assert.ok(!x.err.join('').includes('secret')); assert.ok(!x.err.join('').includes('private error body'));
  assert.ok(!x.file.join('').includes('secret')); assert.equal(x.errors.length, 1);
});
test('command logging can be disabled independently without disabling errors or connection status', () => {
  const x = fixture({ commands: () => false }); x.logCommand('user', 'menu', 'group');
  x.logConnection('ONLINE — conectado'); x.logger.error({ code: 'TEST' }, 'Erro real');
  assert.equal(x.out.length, 1); assert.match(x.out[0], /ONLINE/); assert.equal(x.err.length, 1);
  assert.equal(x.file.some(line => line.includes('"type":"command"')), false);
});
test('terminal control characters in user names cannot clear or forge console lines', () => {
  const x = fixture(); x.logCommand('user', 'menu', 'group', { userName: 'Ana\nFORGED\x1b[2J' });
  assert.equal(x.out[0].split('\n').length, 3, 'sempre duas linhas, mais a quebra final'); assert.ok(!x.out[0].includes('\x1b'));
  assert.ok(!x.out[0].split('\n').some(line => line.startsWith('FORGED')));
  // Com cores ligadas, só as sequências de cor do próprio bot aparecem.
  const colored = fixture({ color: true }); colored.logCommand('user', 'menu', 'group', { userName: 'Ana\nFORGED\x1b[2J' });
  assert.ok(colored.out[0].includes('\x1b[')); assert.ok(!colored.out[0].includes('\x1b[2J'));
  assert.deepEqual(colored.out[0].match(/\x1b\[[^m]*./g).filter(code => !/^\x1b\[[0-9;]+m$/.test(code)), []);
});
test('Baileys 515 has a controlled lifecycle notice while other transport errors stay visible without dumps', () => {
  const x = fixture(), library = x.baileysLogger();
  library.error({ fullErrorNode: { attrs: { code: '515' } }, session: { privKey: 'session-secret' } }, 'stream errored out');
  assert.equal(x.err.length, 0); assert.equal(x.file.length, 0);
  x.logConnection('WhatsApp solicitou reinício (515). Reconectando com a sessão salva.');
  library.error({ fullErrorNode: { attrs: { code: '500' } }, auth: 'session-secret' }, 'raw secret dump');
  assert.match(x.err[0], /WhatsApp[\s\S]*500/); assert.match(x.out[0], /515/);
  assert.ok(!JSON.stringify([x.out, x.err, x.file]).includes('session-secret'));
});
test('silent connection notices go to the log file but not to the console', () => {
  const x = fixture(); x.logConnection('ONLINE — WhatsApp conectado.', { silent: true });
  assert.equal(x.out.length, 0); assert.match(x.file.join(''), /ONLINE/);
  x.logConnection('ONLINE — WhatsApp conectado.');
  assert.match(x.out[0], /^\d{2}:\d{2} ● ONLINE — WhatsApp conectado\.\n$/);
});
}

// ── test/command-console.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
function fixture({ gate = true, cooldown = false } = {}) {
  const file = path.join(__dirname, '../src/core/commandRegistry.js');
  const native = require('node:module').createRequire(file), module = { exports: {} };
  const logs = [], plugins = {}, sent = [];
  const mocks = {
    '../middlewares/permissions': { LEVELS: { USER: 0, GROUP_ADMIN: 1, BOT_ADMIN: 2, OWNER: 3 }, resolveLevel: async () => 0, LEVEL_NAMES: { 0: 'Membro' } },
    '../middlewares/rateLimit': { checkRateLimit: () => ({ allowed: !cooldown }) },
    './eventBus': { bus: { emit() {} }, EVENTS: {} },
    '../config/logger': { logCommand: (...args) => logs.push(args), logError: () => {} },
    './response': { warn: () => 'aviso' },
    '../config': { get: name => name === 'PREFIX' ? '!!' : '' },
    './pluginLoader': { getPluginCommands: () => plugins },
    '../activations/gate': { checkActivation: async () => gate },
    '../middlewares/command-limits': { createCommandLimiter: () => ({ check: () => ({ allowed: true }) }) },
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module, require: name => mocks[name] || native(name) });
  const ctx = { jid: '120000@g.us', sender: '5511999999999@s.whatsapp.net', isGroup: true,
    pushName: 'Ana', groupName: 'Alcateia', args: ['PRIVATE-COMMAND-ARG'], msg: {} };
  const sock = { sendMessage: async (_, content) => sent.push(content) };
  return { ...module.exports, logs, plugins, ctx, sock, sent };
}
test('registered commands log once before gates and never include private arguments', async () => {
  const x = fixture({ gate: false }); let called = false;
  x.register({ name: 'menu', handler: async () => { called = true; } });
  await x.execute('menu', x.sock, x.ctx);
  assert.equal(x.logs.length, 1); assert.equal(called, false);
  assert.equal(x.logs[0][1], 'menu'); assert.equal(x.logs[0][3].prefix, '!!');
  assert.ok(!JSON.stringify(x.logs).includes('PRIVATE-COMMAND-ARG'));
});
test('plugin commands are logged and execute through their existing route', async () => {
  const x = fixture(); let called = false; x.plugins.meuplugin = async () => { called = true; };
  await x.execute('meuplugin', x.sock, x.ctx);
  assert.equal(x.logs.length, 1); assert.equal(x.logs[0][1], 'meuplugin'); assert.equal(called, true);
});
test('cooldown requests stay visible without duplicating logs or executing the command', async () => {
  const x = fixture({ cooldown: true }); let called = false;
  x.register({ name: 'ping', handler: async () => { called = true; } });
  await x.execute('ping', x.sock, x.ctx);
  assert.equal(x.logs.length, 1); assert.equal(called, false);
});
}

// ── test/background-runtime.test.js ──
{
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sharp = require('sharp');
const { createBackgroundRemover, workerFailure } = require('../src/media/background');
const { createLocalMedia } = require('../src/commands/local-media');

test('worker errors expose only allowlisted codes/stages, never stderr paths or secrets', () => {
  const error = workerFailure({ code: 1, stderr: 'token=private\n/path/to/credentials\nBACKGROUND_STAGE:MODEL\nBACKGROUND_ERROR:BACKGROUND_ASSET_MISSING\n' });
  assert.equal(error.code, 'BACKGROUND_ASSET_MISSING'); assert.equal(error.stage, 'MODEL');
  assert.ok(!JSON.stringify(error).includes('private')); assert.ok(!error.message.includes('credentials'));
  const unknown = workerFailure({ stderr: 'BACKGROUND_ERROR:ARBITRARY_TOKEN\nsecret=private' });
  assert.equal(unknown.code, 'BACKGROUND_FAILED');
});

test('timeout and external termination remain distinct; SIGKILL alone does not assert lack of RAM', () => {
  assert.equal(workerFailure({ killed: true, signal: 'SIGKILL' }).code, 'BACKGROUND_TIMEOUT');
  assert.equal(workerFailure({ killed: false, signal: 'SIGKILL' }).code, 'BACKGROUND_TERMINATED');
  assert.equal(workerFailure({ code: 'ENOMEM' }).code, 'BACKGROUND_MEMORY');
  assert.equal(workerFailure({ signal: 'SIGILL' }).code, 'BACKGROUND_NATIVE_UNAVAILABLE');
  assert.equal(workerFailure({ code: 78 }).code, 'BACKGROUND_DEPENDENCY_MISSING');
});

test('worker uses isolated file arguments and a kill deadline without any shell command', async () => {
  let call;
  const remove = createBackgroundRemover({ run: async (...args) => { call = args; }, timeout: 3000 });
  await remove('/tmp/path with spaces/input', '/tmp/output');
  assert.equal(call[0], process.execPath); assert.ok(call[1][0].endsWith('remove-background-worker.js'));
  assert.deepEqual(call[1].slice(1), ['/tmp/path with spaces/input', '/tmp/output']);
  assert.equal(call[2].timeout, 3000); assert.equal(call[2].killSignal, 'SIGKILL'); assert.ok(!call[2].shell);
});

test('runner preserves the worker machine code and discards raw child output', async () => {
  const remove = createBackgroundRemover({ run: async () => { throw { code: 1, stdout: 'private', stderr: 'BACKGROUND_STAGE:ASSETS\nBACKGROUND_ERROR:BACKGROUND_PERMISSION\nprivate' }; } });
  await assert.rejects(remove('input', 'output'), error => error.code === 'BACKGROUND_PERMISSION' && error.stage === 'ASSETS' && !error.message.includes('private'));
});

const context = () => ({ jid: '120000@g.us', args: [], msg: { key: { id: 'failure' }, message: { imageMessage: { caption: '!sfundo' } } } });

test('download, image decoding and model errors produce distinct codes without success reactions', async () => {
  const photo = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'red' } }).png().toBuffer();
  for (const scenario of [
    { code: 'MEDIA_DOWNLOAD_FAILED', read: async () => { throw Error('private media URL'); } },
    { code: 'MEDIA_INVALID_IMAGE', read: async () => Buffer.from('invalid') },
    { code: 'BACKGROUND_ASSET_MISSING', read: async () => photo, remove: async () => { throw Object.assign(Error('private path'), { code: 'BACKGROUND_ASSET_MISSING', stage: 'ASSETS' }); } },
    { code: 'BACKGROUND_TERMINATED', read: async () => photo, remove: async () => { throw Object.assign(Error('private native diagnostics'), { code: 'BACKGROUND_TERMINATED' }); } },
  ]) {
    const sent = [], logs = [];
    const result = await createLocalMedia({ ...scenario, log: entry => logs.push(entry) })('sfundo')({ sendMessage: async (_, value) => sent.push(value) }, context());
    assert.equal(result.ok, false); assert.equal(logs[0].errorCode, scenario.code);
    assert.ok(sent.some(value => value.text?.includes(scenario.code))); assert.ok(!sent.some(value => value.react?.text === '✅'));
    assert.equal(sent.findLast(value => value.react)?.react.text, '❌');
    assert.ok(!JSON.stringify({ sent, logs }).includes('private'));
  }
});

test('grayscale photos are normalized to RGBA before segmentation', async () => {
  const grayscale = await sharp({ create: { width: 24, height: 16, channels: 3, background: '#888888' } }).greyscale().png().toBuffer();
  let channels;
  const sent = [];
  const result = await createLocalMedia({ read: async () => grayscale, remove: async (input, output) => { channels = (await sharp(input).metadata()).channels; fs.copyFileSync(input, output); } })('sfundo')({ sendMessage: async (_, value) => sent.push(value) }, context());
  assert.equal(channels, 4); assert.equal(result.ok, true);
  // O padrão do !sfundo envia figurinha + PNG em documento; nunca "image", que perderia a transparência.
  assert.ok(sent.some(value => value.sticker)); assert.ok(sent.some(value => value.document && value.mimetype === 'image/png'));
  assert.ok(!sent.some(value => value.image));
});

test('worker result from stdout is returned to the command and empty cutouts send nothing', async () => {
  const line = 'BACKGROUND_RESULT:{"model":"small","bbox":{"left":1,"top":2,"width":3,"height":4},"coverage":0.01,"width":16,"height":16}';
  const remove = createBackgroundRemover({ run: async () => ({ stdout: 'BACKGROUND_STAGE:OUTPUT\n' + line + '\n', stderr: '' }) });
  assert.deepEqual(await remove('input', 'output'), { model: 'small', bbox: { left: 1, top: 2, width: 3, height: 4 }, coverage: 0.01, width: 16, height: 16 });
  const photo = await sharp({ create: { width: 16, height: 16, channels: 3, background: 'red' } }).png().toBuffer();
  const transparent = await sharp({ create: { width: 16, height: 16, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
  const sent = [], logs = [];
  const result = await createLocalMedia({ read: async () => photo, remove: async (_, output) => { fs.writeFileSync(output, transparent); return { model: 'medium', bbox: null, coverage: 0, width: 16, height: 16 }; }, log: entry => logs.push(entry) })('sfundo')({ sendMessage: async (_, value) => sent.push(value) }, context());
  assert.equal(result.ok, false);
  assert.ok(!sent.some(value => value.sticker || value.document || value.image));
  assert.ok(sent.some(value => value.text?.includes('BACKGROUND_EMPTY') && value.text.includes('Não encontrei uma pessoa ou objeto em destaque')));
  assert.equal(sent.findLast(value => value.react)?.react.text, '❌');
});
}
