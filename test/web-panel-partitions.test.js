'use strict';
// O dashboard precisa contar jogadores nas partições por grupo (como o bot grava de verdade), não na tabela "users" antiga.
// Usa o banco escopado real (isolation/sqlite) sobre o esquema das migrações.
const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrations } = require('../src/config/migrations');
const { createScopedDatabase } = require('../src/isolation/sqlite');
const context = require('../src/isolation/context');
const { createStatus } = require('../src/web/status');

const G1 = '120363000000000001@g.us', G2 = '120363000000000002@g.us';
const A = '5511900000001@s.whatsapp.net', B = '5511900000002@s.whatsapp.net', C = '5511900000003@s.whatsapp.net';

function setup() {
  const raw = new Database(':memory:');
  const log = console.log; console.log = () => {}; try { runMigrations(raw); } finally { console.log = log; }
  return { raw, scoped: createScopedDatabase(raw) };
}
const addUser = (scoped, group, jid) => context.run(group, () => scoped.prepare('INSERT INTO users(jid,name) VALUES (?,?) ON CONFLICT(jid) DO NOTHING').run(jid, 'x'));

test('dashboard: conta jogadores distintos nas partições por grupo e ignora a tabela antiga', async t => {
  const { raw, scoped } = setup();
  t.after(() => raw.close());
  addUser(scoped, G1, A); addUser(scoped, G1, B); addUser(scoped, G2, B); addUser(scoped, G2, C);   // B está nos dois grupos
  raw.prepare("INSERT INTO users(jid,name) VALUES ('5500000000000@s.whatsapp.net','legado')").run();  // só na tabela antiga
  const { totals } = await createStatus({ db: scoped, cacheMs: 0 }).dashboard();
  assert.equal(totals.users, 3, 'A, B e C: B conta uma vez e o registro antigo não entra');
});

test('dashboard: sem partições (instalação nova) usa a tabela antiga, e uma falha vira "indisponível" sem derrubar o painel', async t => {
  const { raw, scoped } = setup();
  t.after(() => raw.close());
  raw.prepare("INSERT INTO users(jid,name) VALUES ('5500000000001@s.whatsapp.net','a')").run();
  assert.equal((await createStatus({ db: scoped, cacheMs: 0 }).dashboard()).totals.users, 1);
  raw.prepare("INSERT INTO chat_partitions(chat_jid,table_prefix) VALUES (?,?)").run(G1, 'chat_' + 'a'.repeat(32) + '_');   // partição registrada, mas sem tabela
  assert.equal((await createStatus({ db: scoped, cacheMs: 0 }).dashboard()).totals.users, null, 'falha de leitura não inventa número');
});
