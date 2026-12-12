'use strict';

// Fluxo completo da lista negra pelo caminho real de mensagens e de entrada no grupo (com banco temporário).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');

test('!ln pelo fluxo real: remove, bloqueia comandos, barra a volta sem boas-vindas e libera com remover', async t => {
  const project = path.resolve(__dirname, '..');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lobo-ln-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.cpSync(path.join(project, 'src'), path.join(root, 'src'), { recursive: true, filter: name => path.basename(name) !== 'assets' });
  for (const name of ['addons', 'node_modules', 'package.json']) fs.symlinkSync(path.join(project, name), path.join(root, name));
  const load = createRequire(path.join(root, 'package.json'));
  const group = '12030001@g.us', other = '12030002@g.us';
  const ownerNumber = '5511990000011', owner = ownerNumber + '@s.whatsapp.net';
  const member = '5511990000012@s.whatsapp.net', admin = '5511990000013@s.whatsapp.net';
  const bot = '5511990000014@s.whatsapp.net', guest = '5511990000015@s.whatsapp.net';
  for (const [key, value] of Object.entries({ BOT_OWNER: ownerNumber, PREFIX: '#', CMD_COOLDOWN_MS: '1' })) {
    const prior = process.env[key];
    process.env[key] = value;
    t.after(() => { if (prior === undefined) delete process.env[key]; else process.env[key] = prior; });
  }
  const members = { [group]: [owner, member, admin, bot], [other]: [owner, member, bot] };
  const sent = [], removals = [];
  const sock = {
    user: { id: bot },
    groupMetadata: async id => ({ id, subject: 'Grupo', owner, participants: (members[id] || []).map(jid => ({ id: jid, admin: jid === bot || jid === admin ? 'admin' : jid === owner ? 'superadmin' : null })) }),
    groupParticipantsUpdate: async (id, ids, action) => {
      removals.push({ id, ids, action });
      if (action === 'remove') members[id] = members[id].filter(jid => !ids.includes(jid));
      return ids.map(jid => ({ jid, status: '200' }));
    },
    onWhatsApp: async (...numbers) => numbers.filter(n => [member, guest].includes(n + '@s.whatsapp.net')).map(n => ({ jid: n + '@s.whatsapp.net', exists: true })),
    sendMessage: async (jid, content) => { sent.push({ jid, ...content }); return { key: { id: 'sent-' + sent.length } }; },
  };
  load('./src/handlers/commands').loadAllCommands();
  const { handleMessage } = load('./src/handlers/message');
  const { handleGroupParticipantsUpdate } = load('./src/handlers/groupEvents');
  const api = load('./src/utils/database');
  t.after(() => api.db.close());
  let id = 0;
  const send = async (chat, participant, body, mentions = []) => {
    // Acima do limite da LOBO SECURITY (3 comandos de administração a cada 10 s) só com espera real; o teste usa poucos.
    await new Promise(resolve => setTimeout(resolve, 2));
    const start = sent.length;
    const message = mentions.length ? { extendedTextMessage: { text: body, contextInfo: { mentionedJid: mentions } } } : { conversation: body };
    await handleMessage(sock, { key: { id: 'ln-' + ++id, remoteJid: chat, participant }, message, pushName: 'Jogador' });
    await load('./src/ui/reactions').reactions.drain();
    return sent.slice(start);
  };
  const join = async (chat, jid) => {
    members[chat].push(jid);
    const start = sent.length;
    await handleGroupParticipantsUpdate(sock, { id: chat, action: 'add', participants: [jid] });
    return sent.slice(start);
  };
  const text = messages => messages.map(m => m.text || m.caption || '').join('\n');
  const profile = (chat, jid) => load('./src/isolation/context').run(chat, () => api.getUser(jid));

  // Membro comum não pode usar.
  assert.doesNotMatch(text(await send(group, member, '#ln @adm', [admin])), /entrou na lista negra/);
  assert.ok(members[group].includes(admin));

  // Administrador coloca o membro na lista negra pela menção.
  const added = text(await send(group, admin, '#ln @membro', [member]));
  assert.match(added, /entrou na lista negra/);
  assert.deepEqual(removals.at(-1), { id: group, ids: [member], action: 'remove' });
  assert.equal(members[group].includes(member), false);
  assert.equal(profile(group, member).banned, 1);

  // A saída de quem está na lista negra não gera mensagem de despedida.
  const before = sent.length;
  await handleGroupParticipantsUpdate(sock, { id: group, action: 'remove', participants: [member] });
  assert.equal(sent.length, before);

  // Voltou pelo link: removido de novo, sem boas-vindas e sem bônus de entrada.
  const gold = profile(group, member).gold;
  const back = await join(group, member);
  assert.equal(members[group].includes(member), false);
  assert.match(text(back), /removido automaticamente/);
  assert.doesNotMatch(text(back), /bem-vind/i);
  assert.equal(profile(group, member).gold, gold);

  // Se a remoção automática falhar no meio (erro do WhatsApp), quem está na lista também não ganha boas-vindas nem bônus.
  const permissions = load('./src/security/groups/service').security().permissions, original = permissions.context;
  permissions.context = async () => { throw Error('WhatsApp indisponível'); };
  const failed = await join(group, member);
  permissions.context = original;
  assert.doesNotMatch(text(failed), /BEM-VINDO/);
  assert.equal(profile(group, member).gold, gold);
  members[group] = members[group].filter(jid => jid !== member);

  // Outra pessoa entra normalmente (controle): recebe boas-vindas.
  const welcome = await join(group, guest);
  assert.ok(members[group].includes(guest));
  assert.doesNotMatch(text(welcome), /LISTA NEGRA/);
  assert.match(text(welcome), /BEM-VINDO/, 'quem não está na lista recebe a mensagem de entrada');

  // A saída de quem não está na lista segue com a despedida (controle).
  members[group] = members[group].filter(jid => jid !== guest);
  const bye = sent.length;
  await handleGroupParticipantsUpdate(sock, { id: group, action: 'remove', participants: [guest] });
  assert.match(text(sent.slice(bye)), /SAÍDA DA ALCATEIA/, 'quem não está na lista recebe a despedida');
  members[group].push(guest);

  // Outro grupo não é afetado.
  assert.equal(profile(other, member)?.banned ?? 0, 0);
  const otherJoin = await join(other, guest);
  assert.doesNotMatch(text(otherJoin), /LISTA NEGRA/);

  // Tirar da lista libera os comandos e a volta ao grupo.
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.match(text(await send(group, owner, '#ln remover 1')), /SAIU DA LISTA NEGRA/);
  assert.equal(profile(group, member).banned, 0);
  const again = await join(group, member);
  assert.ok(members[group].includes(member));
  assert.doesNotMatch(text(again), /LISTA NEGRA/);
});
