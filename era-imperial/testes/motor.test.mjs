// Testes rápidos da simulação, sem tela: node --test testes/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const fonte = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fonte');
const texto = ['d', 's'].flatMap((p) => fs.readdirSync(fonte).filter((n) => new RegExp(`^${p}\\d_.*\\.js$`).test(n)).sort())
  .map((n) => fs.readFileSync(path.join(fonte, n), 'utf8')).join('\n');
const J = vm.runInThisContext(`(() => { ${texto}
  const roda = (n) => { for (let i = 0; i < n && !S.fim; i++) { tique(); S.fx = []; S.mudT = []; S.avisos = []; } };
  return { CIVS, MAPAS, novaPartida, roda, gravar, carregar, assinatura, comando, estado: () => S }; })()`);
const cfg = (o) => ({ mapa: J.MAPAS[0].id, tamanho: 'pequeno', popMax: 100, seed: 7, duracao: 'rapida', regras: {}, reinos: [{ civ: 'portuguesa', dif: 'rei' }, { civ: 'maia', dif: 'rei' }], ...o });

test('são 60 povos e 30 mapas', () => { assert.equal(J.CIVS.length, 60); assert.equal(J.MAPAS.length, 30); });

test('a mesma semente dá a mesma partida, e salvar não muda nada', () => {
  J.novaPartida(cfg()); J.roda(900); const salvo = J.gravar(); J.roda(300); const a = J.assinatura();
  J.carregar(salvo); J.roda(300); assert.equal(J.assinatura(), a);
  J.novaPartida(cfg()); J.roda(1200); assert.equal(J.assinatura(), a);
});

test('os 30 mapas abrem e rodam sem erro', () => {
  for (const m of J.MAPAS) { J.novaPartida(cfg({ mapa: m.id })); J.roda(60); assert.ok(J.estado().K.every((k) => k.vivo), m.id); }
});

test('os reinos do computador crescem sozinhos', () => {
  J.novaPartida(cfg({ seed: 11 })); J.roda(2700);
  for (const k of J.estado().K) { assert.ok(k.era >= 2, `${k.civ} parou na era ${k.era}`); assert.ok(k.pop > 20, `${k.civ} só tem ${k.pop}`); }
});

test('o Prefeito ergue casas e treina aldeões para o jogador', () => {
  J.novaPartida(cfg({ reinos: [{ civ: 'portuguesa', humano: true }, { civ: 'maia', dif: 'aprendiz' }] })); assert.equal(J.comando(0, { c: 'prefeito', m: 'comida' }), '');
  J.roda(1500); const k = J.estado().K[0]; assert.ok(k.popMax > 10); assert.ok(k.nAld > 8);
});
