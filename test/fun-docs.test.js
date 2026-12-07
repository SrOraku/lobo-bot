'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../src/fun/catalog');

const doc = fs.readFileSync(path.join(__dirname, '../docs/ENTRETENIMENTO.md'), 'utf8');

test('a documentação lista todo comando e todo menu do catálogo', () => {
  for (const def of catalog.definitions()) assert.ok(doc.includes('`!' + def.name + '`'), 'falta na documentação: ' + def.name);
  for (const info of Object.values(catalog.GROUPS)) assert.ok(doc.includes('`!' + info.menu + '`'), 'falta o menu ' + info.menu);
  assert.ok(doc.includes('`!' + catalog.HUB.name + '`') || doc.includes('!' + catalog.HUB.name));
});

test('a documentação não promete aposta nem reaproveita mídia da referência', () => {
  assert.match(doc, /não há aposta/i);
  assert.match(doc, /Nenhuma mídia da referência foi reaproveitada/);
});
