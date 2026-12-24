/* ===== Criação de partida, reinos, unidades e edifícios ===== */
const RECURSOS_INI = { escasso: 0.5, normal: 1, rico: 4, desigual: 1 };
function novoReino(i, r) {
  const civ = CIV[r.civ], K = { i, civ: r.civ, nome: r.nome || civ.rei.nomes[0], titulo: civ.rei.titulo, cor: civ.cores, humano: !!r.humano, dif: r.dif || 'senhor', time: r.time === undefined ? i : r.time, vivo: true, era: S.cfg.eraIni || 1, tecs: {}, decretos: [], raros: {}, efPredio: {}, aprendidas: {}, bonusTreino: null, descPesq: 0, res: {}, mods: {}, regras: {}, ust: {}, est: {}, fel: 60, imposto: 1 };
  const f = RECURSOS_INI[S.cfg.recursos] || 1, base = { comida: 200, madeira: 200, pedra: 100, ouro: 100, ferro: 0, fe: 0, prestigio: 20 };
  for (const q of RES) K.res[q] = base[q] * (q === 'fe' || q === 'prestigio' ? 1 : f);
  if (S.cfg.recursos === 'desigual') K.res[['comida', 'madeira', 'pedra', 'ouro'][i % 4]] += 500;
  recalc(K); if (K.regras.comeca_escrita) { K.tecs.escrita = 1; recalc(K); }
  return K;
}
const reinoDe = (k) => k < NEUTRO ? S.K[k] : S.neutro;
function novaUnidade(k, t, x, y) {
  const st = stat(reinoDe(k), t), u = { id: S.nid++, k, t, x, y, d: 4, hp: st.pv, mo: st.moral, xp: 0, nv: 0, o: { t: 'parado' }, fila: [], cam: null, ci: 0, gar: 0, oc: 0, rv: 0 };
  S.U.push(u); UM.set(u.id, u); return u;
}
function novoPredio(k, t, x, y, ok) {
  const e = EDIFICIOS[t], st = estE(reinoDe(k), t), b = { id: S.nidB++, k, t, x, y, hp: st.pv * (ok ? 1 : 0.1), pv: st.pv, ok: ok ? 1 : 0, nv: 1, fogo: 0, fila: [], cult: k < NEUTRO ? S.K[k].civ : null, aberto: 0 };
  S.B.push(b); BM.set(b.id, b);
  for (let a = 0; a < e.tam; a++) for (let c = 0; c < e.tam; c++) if (dentro(x + c, y + a)) { const i = idx(x + c, y + a); S.occ[i] = b.id; if (!e.passavel && S.obj[i]) { S.obj[i] = 0; S.qtd[i] = 0; } }
  S.navSujo = 1; return b;
}
function criarPartida(cfg) {
  const N = cfg.n || TAMANHOS[cfg.tamanho].n, n = N * N;
  S = { v: 1, t: 0, cfg: Object.assign({ regras: {}, eraIni: 1, recursos: 'normal', duracao: 'padrao' }, cfg), N, seed: cfg.seed >>> 0, rng: (cfg.seed ^ 0x5bd1e995) | 0, U: [], B: [], K: [], nid: 1, nidB: 1, leis: [], cron: [], avisos: [], fx: [], mudT: [], revela: [], mundo: { ano: 1, est: 0, noite: 0, neblina: 0, areia: 0 }, ver: 0 };
  S.dur = DURACOES[S.cfg.duracao]; for (const [c, T0] of CAMADAS) S[c] = new T0(n); UM = new Map(); BM = new Map(); CAMPOS.clear(); AG = null;
  S.neutro = { i: NEUTRO, civ: null, era: 1, tecs: {}, decretos: [], raros: {}, efPredio: {}, aprendidas: {}, mods: {}, regras: {}, ust: {}, est: {} };
  S.K = cfg.reinos.map((r, i) => novoReino(i, r)); S.rel = S.K.map((a) => S.K.map((b) => a === b ? ALIADO : a.time === b.time ? ALIADO : 0));
  gerarMapa();
  for (const K of S.K) { const [x, y] = S.ini[K.i]; novoPredio(K.i, edifDe(K, 'centro'), x - 2, y - 2, 1); }
  povoarMapa();
  for (const K of S.K) { const [x, y] = S.ini[K.i], q = 4 + (K.regras.aldeoes_extra || 0); for (let a = 0; a < q; a++) novaUnidade(K.i, 'aldeao', x - 2 + a, y + 3.5); novaUnidade(K.i, 'batedor', x + 3.5, y); novaUnidade(K.i, 'rei', x + 3.5, y + 2); }
  montaGrade(); return S;
}
