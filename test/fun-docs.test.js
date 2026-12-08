'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../src/fun/catalog');

// O atualizador do bot não leva a pasta docs/ para a instalação (só código, testes e guias da raiz).
// Lá o teste é pulado; no CI do repositório, onde docs/ existe, ele continua valendo.
const docFile = path.join(__dirname, '../docs/ENTRETENIMENTO.md');
const absent = !fs.existsSync(docFile);
if (absent && process.env.CI) throw new Error('docs/ENTRETENIMENTO.md ausente no CI.');
const skip = absent ? 'docs/ não faz parte da instalação gerenciada; conferido no CI do repositório' : false;
const doc = absent ? '' : fs.readFileSync(docFile, 'utf8');

test('a documentação lista todo comando e todo menu do catálogo', { skip }, () => {
  for (const def of catalog.definitions()) assert.ok(doc.includes('`!' + def.name + '`'), 'falta na documentação: ' + def.name);
  for (const info of Object.values(catalog.GROUPS)) assert.ok(doc.includes('`!' + info.menu + '`'), 'falta o menu ' + info.menu);
  assert.ok(doc.includes('`!' + catalog.HUB.name + '`') || doc.includes('!' + catalog.HUB.name));
});

test('a documentação não promete aposta nem reaproveita mídia da referência', { skip }, () => {
  assert.match(doc, /não há aposta/i);
  assert.match(doc, /Nenhuma mídia da referência foi reaproveitada/);
});
