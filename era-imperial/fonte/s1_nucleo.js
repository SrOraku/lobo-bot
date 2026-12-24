/* ===== Núcleo da simulação: estado S, sorteio, atributos, navegação, visão, gravação ===== */
let S = null;
const DX8 = [0, 1, 1, 1, 0, -1, -1, -1], DY8 = [-1, -1, 0, 1, 1, 1, 0, -1];

/* ---- sorteio com semente ---- */
function hashTexto(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rnd() { let t = (S.rng = (S.rng + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const rint = (n) => Math.floor(rnd() * n);
const rpick = (a) => a[Math.floor(rnd() * a.length)];
const rfaixa = (a, b) => a + rnd() * (b - a);
function embaralha(a) { for (let i = a.length - 1; i > 0; i--) { const j = rint(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
const lim = (v, a, b) => v < a ? a : v > b ? b : v;
const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
const seg = () => S.t / TPS;

/* ---- modificadores do reino ---- */
function somaEfeito(K, e) {
  if (e.era && K.era < e.era) return;
  if (e.regra) {
    const v = e.valor === undefined ? 1 : e.valor, a = K.regras[e.regra];
    if (a === undefined) K.regras[e.regra] = v;
    else if (e.regra === 'fe_passiva') K.regras[e.regra] = a + v;
    else K.regras[e.regra] = v < 1 ? Math.min(a, v) : Math.max(a, v);
    return;
  }
  const key = e.alvo + '.' + e.atributo + (e.terreno ? '@' + e.terreno : '');
  const m = K.mods[key] || (K.mods[key] = [1, 0]);
  if (e.op === 'mult') m[0] *= e.valor; else m[1] += e.valor;
}
function recalc(K) {
  K.mods = {}; K.regras = {}; K.ust = {}; K.est = {};
  const civ = CIV[K.civ];
  if (civ) { civ.bonus.forEach((e) => somaEfeito(K, e)); civ.fraqueza.forEach((e) => somaEfeito(K, e)); if (AJUSTE[K.civ]) somaEfeito(K, { alvo: 'coleta', atributo: 'rendimento', op: 'mult', valor: AJUSTE[K.civ] }); }
  for (const t in K.tecs) if (TECS[t]) TECS[t].efeitos.forEach((e) => somaEfeito(K, e));
  for (const d of K.decretos) if (DECRETOS[d]) DECRETOS[d].efeitos.forEach((e) => somaEfeito(K, e));
  for (const c in K.ceu || {}) if (CONSTELACOES[c]) CONSTELACOES[c].ef.forEach((e) => somaEfeito(K, e));
  for (const r in K.raros) if (RAROS[r]) RAROS[r].ef.forEach((e) => somaEfeito(K, e));
  if (S && S.leis) for (const l of S.leis) if (l.ate > S.t && l.ef && (l.so === undefined || l.so === K.i)) l.ef.forEach((e) => somaEfeito(K, e));
  for (const ef in K.efPredio) E(ef).forEach((e) => somaEfeito(K, e));
}
/* Ajuste fino de coleta por civilização, medido no teste de equilíbrio */
const AJUSTE = {};
function mm(K, alvo, atr) { const a = K.mods[alvo + '.' + atr]; return a ? a[0] : 1; }
function ms(K, alvo, atr) { const a = K.mods[alvo + '.' + atr]; return a ? a[1] : 0; }
function tagsU(t) {
  const u = UNIDADES[t]; if (u._tg) return u._tg;
  const s = new Set([t, ...(u.base ? [u.base] : []), ...u.tags]);
  if (s.has('infantaria') && s.has('leve')) s.add('infantaria_leve');
  Object.defineProperty(u, '_tg', { value: [...s], enumerable: false }); Object.defineProperty(u, '_ts', { value: s, enumerable: false });
  return u._tg;
}
function tem(t, tag) { const u = UNIDADES[t]; if (!u._ts) tagsU(t); return u._ts.has(tag); }
function combo(K, tags, atr) { let m = 1, s = 0; for (const g of tags) { const a = K.mods[g + '.' + atr]; if (a) { m *= a[0]; s += a[1]; } } return [m, s]; }
function custoCom(K, base, tags) {
  const m = combo(K, tags, 'custo')[0] * S.dur.custo, c = {};
  for (const r in base) { let v = base[r]; if (r !== 'fe' && r !== 'prestigio') v *= m; v *= combo(K, tags, 'custo_' + r)[0]; c[r] = Math.max(1, Math.round(v)); }
  return c;
}
function stat(K, t) {
  let s = K.ust[t]; if (s) return s;
  const u = UNIDADES[t], tg = tagsU(t);
  const at = (a, b) => { const c = combo(K, tg, a); return b * c[0] + c[1]; };
  let pv = 1, atk = 1;
  if (!u.especial || u.tags.includes('heroi')) for (let e = 2; e <= 5; e++) {
    const vale = u.especial ? K.era >= e : (K.regras['reforma_' + e] && u.era < e);
    if (vale && !(K.regras.arqueiro_para && tem(t, 'arqueiro') && e > K.regras.arqueiro_para) && !(K.regras.sem_elite_espadachim && tem(t, 'espada') && e >= 4)) { pv *= 1.15; atk *= 1.10; }
  }
  if (u.unica && K.regras.elite) { pv *= 1.2; atk *= 1.2; }
  s = K.ust[t] = {
    pv: Math.round(at('pv', u.pv) * pv), ataque: at('ataque', u.ataque) * atk, armadura: at('armadura', u.armadura),
    alcance: Math.max(1, at('alcance', u.alcance)), vel: at('velocidade', u.velocidade), visao: at('visao', u.visao),
    cad: Math.round(at('cadencia', u.cadencia) * TPS), treino: at('treino', u.treino) * S.dur.treino, custo: custoCom(K, u.custo, tg),
    moral: at('moral', 60), carga: at('carga', 10), cura: at('cura', 1), mcarga: combo(K, tg, 'carga')[0], xp: combo(K, tg, 'experiencia')[0],
    medif: combo(K, tg, 'edificio')[0], comercio: combo(K, tg, 'comercio')[0], dist: u.alcance > 1.5 || !!u.proj, area: u.area || 0, pod: u.poderes, dom: u.dom === 'agua' ? (tem(t, 'canoa') || tem(t, 'pesqueiro') ? 2 : 3) : (u.poderes.anfibio ? 4 : 0),
  };
  if (s.dom === 3 && K.regras.navio_rio_raso) s.dom = 2;
  if (K.bonusTreino) for (const b in K.bonusTreino) { const m = /^(\w+)\.(\w+)\+(\d+)$/.exec(b); if (m && tg.includes(m[1])) s[m[2]] += +m[3]; }
  return s;
}
function tagsE(t) {
  const e = EDIFICIOS[t]; if (e._tg) return e._tg;
  const s = [t]; if (e.base && e.base !== t) s.push(e.base); s.push('edificio', e.cat);
  Object.defineProperty(e, '_tg', { value: s, enumerable: false }); return s;
}
function estE(K, t) {
  let s = K.est[t]; if (s) return s;
  const e = EDIFICIOS[t], tg = tagsE(t); const at = (a, b) => { const c = combo(K, tg, a); return b * c[0] + c[1]; };
  let custo = custoCom(K, e.custo, tg);
  if (K.regras.muralha_so_comida && e.muro === 2) { custo = { comida: Math.max(2, Math.round((e.custo.pedra || 9) * 0.9 * S.dur.custo)) }; }
  s = K.est[t] = { pv: Math.round(at('pv', e.pv)), custo, tempo: e.tempo * S.dur.obra / combo(K, tg, 'obra')[0], visao: at('visao', e.visao), cura: combo(K, tg, 'cura')[0], cultura: (e.cultura || 5) * combo(K, tg, 'cultura')[0], rend: combo(K, tg, 'rendimento')[0], armadura: e.armadura };
  if (e.tiro) s.tiro = { ataque: at('ataque', e.tiro.ataque), alcance: at('alcance', e.tiro.alcance), cad: Math.round(e.tiro.cad * TPS) };
  return s;
}
/* Um edifício único que substitui o comum */
function edifDe(K, t) { const u = EDIF_UNICOS[K.civ]; return u && EDIFICIOS[u].substitui === t ? u : t; }
const ehTipo = (b, t) => b.t === t || EDIFICIOS[b.t].base === t;
function eraMinU(K, t) {
  const u = UNIDADES[t]; let e = u.era;
  if (K.regras.era_polvora && tem(t, 'polvora')) e = Math.min(e, K.regras.era_polvora);
  if (S.cfg.lab) return 1;
  for (const g of tagsU(t)) { const r = K.regras['era_min_' + g]; if (r) e = Math.max(e, r); }
  return e;
}
function eraMinE(K, t) { const e = EDIFICIOS[t]; let r = e.era; if (S.cfg.lab) return 1; if (e.muro === 2 && K.regras.era_min_muralha) r = Math.max(r, K.regras.era_min_muralha); return r; }
/* devolve '' se pode, ou o motivo do bloqueio */
function bloqueioU(K, t) {
  const u = UNIDADES[t]; if (!u) return 'Não existe';
  if (u.civ && u.civ !== K.civ && !K.aprendidas[t]) return 'Só o povo ' + CIV[u.civ].nome + ' treina';
  for (const g of tagsU(t)) if (K.regras['proibe_' + g]) return 'Seu povo não usa ' + u.nome;
  if (t === 'elefante' && !K.regras.treina_elefante && !tem(UNICAS[K.civ] || 'aldeao', 'elefante')) return 'Seu povo não treina elefantes';
  if (S.cfg.regras.so_infantaria && (tem(t, 'cavalaria') || tem(t, 'polvora') || (tem(t, 'navio') && !tem(t, 'civil')))) return 'Regra da partida: só infantaria';
  if (K.regras.lei_sem_polvora && tem(t, 'polvora')) return 'Lei do Conselho: pólvora proibida';
  if (K.regras.lei_sem_cerco && tem(t, 'cerco')) return 'Lei do Conselho: cerco proibido';
  const e = eraMinU(K, t); if (K.era < e) return 'Precisa da Era ' + ERAS[e - 1].num;
  return '';
}
function bloqueioE(K, t) {
  const e = EDIFICIOS[t]; if (!e) return 'Não existe';
  if (e.civ && e.civ !== K.civ) return 'Só o povo ' + CIV[e.civ].nome + ' constrói';
  if (e.muro && (S.cfg.regras.sem_muralhas)) return 'Regra da partida: sem muralhas';
  if (e.muro && K.regras.proibe_muralha) return 'Seu povo não ergue muralha';
  if ((e.id === 'torre' || e.base === 'torre') && K.regras.proibe_torre) return 'Seu povo não ergue torre';
  if (K.regras.proibe_pedra && (e.muro === 2 || e.id === 'torre' || e.id === 'castelo')) return 'Seu povo não constrói com pedra';
  if (e.id === 'casa' && K.regras.sem_casas) return 'Seu povo não precisa de casas';
  const r = eraMinE(K, t); if (K.era < r) return 'Precisa da Era ' + ERAS[r - 1].num;
  if (e.limite && S.B.filter((b) => b.k === K.i && b.t === t).length >= e.limite) return 'Limite de ' + e.limite + ' alcançado';
  if (e.maravilha && S.B.some((b) => b.k === K.i && EDIFICIOS[b.t].maravilha)) return 'Você já ergueu sua Maravilha';
  if (t === 'centro' || e.base === 'centro') { if (K.era < 3 && S.B.some((b) => b.k === K.i && ehTipo(b, 'centro'))) return 'Outra cidade só na Era III'; }
  return '';
}
function custoE(K, t) {
  const c = Object.assign({}, estE(K, t).custo);
  if ((t === 'centro' || EDIFICIOS[t].base === 'centro') && K.regras.centro_caro) for (const r in c) c[r] = Math.round(c[r] * K.regras.centro_caro);
  return c;
}
function custoTec(K, t) {
  const T0 = TECS[t], c = {}, m = mm(K, 'pesquisa', 'custo') * S.dur.custo * (1 - lim(K.descPesq || 0, 0, 0.4));
  if (K.regras.polvora_gratis && (t === 'reforma_5' || t === 'granulada' || t === 'baioneta')) return {};
  for (const r in T0.custo) c[r] = Math.max(1, Math.round(T0.custo[r] * m * mm(K, 'pesquisa', 'custo_' + r)));
  return c;
}
function falta(K, c, n) { n = n || 1; for (const r in c) if (K.res[r] < c[r] * n - 1e-6) return 'Faltam ' + Math.ceil(c[r] * n - K.res[r]) + ' ' + RES_DE[r]; return ''; }
function pagar(K, c, n) { n = n || 1; if (S.cfg.lab && K.humano) return true; if (falta(K, c, n)) return false; for (const r in c) K.res[r] -= c[r] * n; return true; }
function devolver(K, c, f) { for (const r in c) K.res[r] += c[r] * (f === undefined ? 1 : f); }
function prestigio(K, v, motivo) { if (v > 0) v *= mm(K, 'reino', 'prestigio'); K.res.prestigio = Math.max(0, K.res.prestigio + v); K.prestTotal = (K.prestTotal || 0) + v; if (motivo && K.i === S.ver) avisar(K.i, 'prest', (v > 0 ? '+' : '') + Math.round(v) + ' de Prestígio: ' + motivo); }

/* ---- avisos e crônica ---- */
function avisar(k, tipo, txt, x, y) { if (S.mudo) return; S.avisos.push({ k, tipo, txt, x: x === undefined ? -1 : x, y: y === undefined ? -1 : y, t: S.t }); if (S.avisos.length > 200) S.avisos.splice(0, 60); }
function efeito(tipo, x, y, a, b, c) { if (S.mudo) return; S.fx.push([tipo, x, y, a || 0, b || 0, c || 0]); if (S.fx.length > 400) S.fx.splice(0, 100); }
function cronica(tipo, dados) { S.cron.push(Object.assign({ tipo, t: S.t, ano: S.mundo.ano, est: S.mundo.est }, dados)); if (S.cron.length > 900) S.cron.splice(200, 100); }

/* ---- relações ---- */
const GUERRA = 1, PAZ = 2, ALIADO = 3;
function rel(a, b) { if (a === b) return ALIADO; if (a >= NEUTRO || b >= NEUTRO) return (a === BANDIDO || b === BANDIDO) ? GUERRA : 0; return S.rel[a][b]; }
const hostil = (a, b) => a !== b && rel(a, b) === GUERRA;
const aliado = (a, b) => a === b || rel(a, b) === ALIADO;
function defRel(a, b, r) { if (S.rel[a][b] === r) return; S.rel[a][b] = S.rel[b][a] = r; S.navSujo = 1; }

/* ---- unidades e edifícios: índice por id ---- */
let UM = new Map(), BM = new Map();
const uni = (id) => UM.get(id), pre = (id) => BM.get(id);
function reindexa() { UM = new Map(); BM = new Map(); for (const u of S.U) UM.set(u.id, u); for (const b of S.B) BM.set(b.id, b); }
const idx = (x, y) => (y | 0) * S.N + (x | 0);
const dentro = (x, y) => x >= 0 && y >= 0 && x < S.N && y < S.N;

/* ---- grade espacial (células 4x4) ---- */
let GH = null, GN = null, GW = 0;
function montaGrade() {
  GW = Math.ceil(S.N / 4); if (!GH || GH.length !== GW * GW) GH = new Int32Array(GW * GW);
  if (!GN || GN.length < S.U.length + 64) GN = new Int32Array(S.U.length * 2 + 256);
  GH.fill(-1);
  for (let i = S.U.length - 1; i >= 0; i--) { const u = S.U[i]; if (u.gar) continue; const c = (u.y >> 2) * GW + (u.x >> 2); GN[i] = GH[c]; GH[c] = i; }
}
function perto(x, y, r, fn) {
  const x0 = Math.max(0, (x - r) >> 2), x1 = Math.min(GW - 1, (x + r) >> 2), y0 = Math.max(0, (y - r) >> 2), y1 = Math.min(GW - 1, (y + r) >> 2), r2 = r * r;
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) for (let i = GH[cy * GW + cx]; i >= 0; i = GN[i]) { const u = S.U[i]; if (!u || u.hp <= 0) continue; const d = (u.x - x) * (u.x - x) + (u.y - y) * (u.y - y); if (d <= r2 && fn(u, d) === false) return; }
}

/* ---- navegação ---- */
const NAV = { LIVRE: 0, BLOQ: 1, RASO: 2, FUNDO: 3, PREDIO: 4, PORTAO: 5, PONTE: 6, LENTO: 7 };
function classeNav(i) {
  const b = S.occ[i];
  if (b) { const B = BM.get(b); if (B) { const e = EDIFICIOS[B.t]; if (e.portao) return NAV.PORTAO; if (!e.passavel) return NAV.PREDIO; } }
  const o = S.obj[i], t = S.terr[i];
  if (o && !(o === OBJ.PEIXE || o === OBJ.BALEIA || o === OBJ.PEPITA || o === OBJ.ARMAS || o === OBJ.TESOURO || o === OBJ.NAUFRAGIO)) return NAV.BLOQ;
  if (t === TER.FUNDO) return NAV.FUNDO; if (t === TER.RASO) return NAV.RASO;
  if (t === TER.LAVA || t === TER.FENDA) return NAV.BLOQ; if (t === TER.ROCHA && S.alt[i] >= 5) return NAV.BLOQ;
  if (t === TER.PONTE) return NAV.PONTE; if (t === TER.ALAGADO) return NAV.LENTO;
  return NAV.LIVRE;
}
function refazNav() { const n = S.N * S.N; for (let i = 0; i < n; i++) S.nav[i] = classeNav(i); S.navSujo = 0; S.navArv = 0; CAMPOS.clear(); }
function navOk() { if (S.navSujo) refazNav(); }
const CAMPOS = new Map();
/* custo de entrar na casa i; 0 = não passa. dom: 0 terra, 1 terra+jangada, 2 canoa, 3 navio, 4 anfíbio */
function custoNav(i, dom, k, rompe) {
  const c = S.nav[i];
  switch (c) {
    case 0: return dom >= 2 && dom !== 4 ? 0 : (S.pisa[i] >= 240 ? 7 : S.pisa[i] >= 90 ? 9 : S.terr[i] === TER.ROCHA ? 13 : 10);
    case 1: return 0;
    case 2: return dom === 0 || dom === 1 ? 17 : dom === 4 ? 10 : dom === 2 ? 11 : 0;
    case 3: return dom === 1 ? 22 : dom === 2 || dom === 3 ? 10 : 0;
    case 4: { if (dom === 2 || dom === 3) return 0; const B = BM.get(S.occ[i]); if (!B) return 10; return rompe && !aliado(k, B.k) ? 10 + (EDIFICIOS[B.t].muro ? 60 : 90) : 0; }
    case 5: { if (dom === 2 || dom === 3) return 0; const B = BM.get(S.occ[i]); if (!B) return 10; return aliado(k, B.k) || B.aberto > S.t ? 10 : rompe ? 60 : 0; }
    case 6: return 10;
    case 7: return dom >= 2 && dom !== 4 ? 0 : dom === 4 ? 10 : 15;
  }
  return 0;
}
/* degrau alto demais = penhasco */
function degrau(i, j) { const a = S.alt[i] - S.alt[j]; return a > 1 || a < -1; }
/* heap binário reaproveitado */
let HK = new Float64Array(65536), HV = new Int32Array(65536), HL = 0;
function hpush(k, v) { if (HL >= HK.length) { const a = new Float64Array(HK.length * 2); a.set(HK); HK = a; const b = new Int32Array(HV.length * 2); b.set(HV); HV = b; } let i = HL++; while (i > 0) { const p = (i - 1) >> 1; if (HK[p] <= k) break; HK[i] = HK[p]; HV[i] = HV[p]; i = p; } HK[i] = k; HV[i] = v; }
function hpop() { const r = HV[0]; HL--; if (HL > 0) { const k = HK[HL], v = HV[HL]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= HL) break; if (c + 1 < HL && HK[c + 1] < HK[c]) c++; if (HK[c] >= k) break; HK[i] = HK[c]; HV[i] = HV[c]; i = c; } HK[i] = k; HV[i] = v; } return r; }
/* campo de fluxo: distância de toda casa até o destino */
let CT = null; const BALDES = [];
function campo(gx, gy, dom, k, rompe) {
  navOk();
  const g = idx(gx, gy), chave = g + '|' + dom + '|' + k + '|' + (rompe ? 1 : 0);
  let f = CAMPOS.get(chave); if (f) return f;
  if (CAMPOS.size > 24) CAMPOS.delete(CAMPOS.keys().next().value);
  const N = S.N, n = N * N, d = new Uint16Array(n).fill(65535), DI = [-N, -N + 1, 1, N + 1, N, N - 1, -1, -N - 1]; if (!CT || CT.length !== n) CT = new Uint16Array(n);
  for (let i = 0; i < n; i++) CT[i] = custoNav(i, dom, k, rompe);
  const M = 4096, B = BALDES; let vivos = 0; const poe = (c, i) => { const q = c & (M - 1); (B[q] || (B[q] = [])).push(i); vivos++; }; d[g] = 0; poe(0, g);
  /* destino dentro de um edifício: o campo nasce de todas as casas dele */
  const pd = S.nav[g] === NAV.PREDIO ? BM.get(S.occ[g]) : null;
  if (pd) { const tm = EDIFICIOS[pd.t].tam; for (let a = 0; a < tm; a++) for (let c = 0; c < tm; c++) if (dentro(pd.x + c, pd.y + a)) { const j = idx(pd.x + c, pd.y + a); if (d[j]) { d[j] = 0; poe(0, j); } } }
  for (let c0 = 0; vivos > 0; c0++) { const l = B[c0 & (M - 1)]; if (!l || !l.length) continue; for (let e = 0; e < l.length; e++) { vivos--; const i = l[e]; if (d[i] !== c0) continue; const x = i % N, y = (i / N) | 0;
    for (let q = 0; q < 8; q++) {
      const nx = x + DX8[q], ny = y + DY8[q]; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue; const j = i + DI[q], c = CT[j]; if (!c) continue; let nd = c0 + c; if (nd >= d[j] || degrau(i, j)) continue;
      if (q & 1) { const a = CT[y * N + nx], b = CT[ny * N + x]; if ((!a || !b || a > 40 || b > 40) && c0 !== 0) continue; nd = c0 + Math.round(c * 1.4); }
      if (nd < d[j] && nd < 65000) { d[j] = nd; poe(nd, j); }
    } } l.length = 0; }
  CAMPOS.set(chave, d); return d;
}
/* A* para unidade sozinha */
let AG = null, AP = null, AS = null, AT = 0;
function caminho(x0, y0, x1, y1, dom, k, rompe, maxN, folga) {
  navOk(); const N = S.N;
  if (!AG || AG.length !== N * N) { AG = new Float32Array(N * N); AP = new Int32Array(N * N); AS = new Uint32Array(N * N); AT = 0; }
  AT++; const s = idx(x0, y0), gx = x1 | 0, gy = y1 | 0; folga = folga || 0; HL = 0; AG[s] = 0; AP[s] = -1; AS[s] = AT;
  const hh = (x, y) => { const a = Math.abs(x - gx), b = Math.abs(y - gy); return (a > b ? a + 0.4 * b : b + 0.4 * a) * 9.5; };
  let best = s, bh = hh(x0 | 0, y0 | 0), n = 0; hpush(bh, s); maxN = maxN || 5000;
  while (HL > 0 && n++ < maxN) {
    const i = hpop(), x = i % N, y = (i / N) | 0, h = hh(x, y);
    if (h < bh) { bh = h; best = i; if (Math.max(Math.abs(x - gx), Math.abs(y - gy)) <= folga) break; }
    const g0 = AG[i];
    for (let q = 0; q < 8; q++) {
      const nx = x + DX8[q], ny = y + DY8[q]; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx, c = custoNav(j, dom, k, rompe); if (!c || degrau(i, j)) continue;
      if ((q & 1) && (!custoNav(y * N + nx, dom, k, 0) || !custoNav(ny * N + x, dom, k, 0))) continue;
      const g = g0 + (q & 1 ? c * 1.4 : c); if (AS[j] === AT && AG[j] <= g) continue;
      AS[j] = AT; AG[j] = g; AP[j] = i; hpush(g + hh(nx, ny), j);
    }
  }
  const p = []; for (let i = best; i !== -1 && p.length < 900; i = AP[i]) p.push(i);
  p.reverse(); return { p, chegou: Math.max(Math.abs(best % N - gx), Math.abs(((best / N) | 0) - gy)) <= folga };
}
function linhaLivre(x0, y0, x1, y1, dom, k) { /* confere toda casa que a reta corta, até de raspão */
  if (!dentro(x1, y1)) return false; const N = S.N; let x = x0 | 0, y = y0 | 0; const X = x1 | 0, Y = y1 | 0, dx = x1 - x0, dy = y1 - y0, sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, ix = dx ? Math.abs(1 / dx) : 1e9, iy = dy ? Math.abs(1 / dy) : 1e9;
  let tx = dx ? ((dx > 0 ? x + 1 - x0 : x0 - x) * ix) : 1e9, ty = dy ? ((dy > 0 ? y + 1 - y0 : y0 - y) * iy) : 1e9, g = 0;
  while ((x !== X || y !== Y) && g++ < 400) { const a = y * N + x; if (Math.abs(tx - ty) < 1e-6) { const p = custoNav(y * N + x + sx, dom, k, 0), q = dentro(x, y + sy) ? custoNav((y + sy) * N + x, dom, k, 0) : 0; if (!p || !q) return false; x += sx; y += sy; tx += ix; ty += iy; } else if (tx < ty) { x += sx; tx += ix; } else { y += sy; ty += iy; } if (x < 0 || y < 0 || x >= N || y >= N) return false; const i = y * N + x, c = custoNav(i, dom, k, 0); if (!c || c > 14 || degrau(a, i)) return false; }
  return true;
}
/* casa livre mais próxima num domínio */
function livrePerto(x, y, dom, k, rmax) {
  navOk(); x |= 0; y |= 0; for (let r = 0; r <= (rmax || 12); r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; const nx = x + dx, ny = y + dy; if (dentro(nx, ny)) { const c = custoNav(ny * S.N + nx, dom, k, 0); if (c && !(dom === 1 && c === 22)) return [nx + 0.5, ny + 0.5]; } }
  return null;
}

/* ---- visão ---- */
const CIRC = {};
function circ(r) { r = Math.max(1, Math.round(r)); if (CIRC[r]) return CIRC[r]; const a = []; for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt(r * r + r * 0.8 - y * y)); a.push([y, w]); } return (CIRC[r] = a); }
function carimba(x, y, r, bit) { const N = S.N, c = circ(r); x |= 0; y |= 0; for (let q = 0; q < c.length; q++) { const yy = y + c[q][0]; if (yy < 0 || yy >= N) continue; const w = c[q][1], a = Math.max(0, x - w), b = Math.min(N - 1, x + w), l = yy * N; for (let xx = a; xx <= b; xx++) S.vis[l + xx] |= bit; } }
function fatorVisao(K, x, y) {
  let f = S.mundo.noite > 0 ? 1 - S.mundo.noite * (K.regras.tochas ? 0.2 : 0.4) : 1;
  if (S.mundo.areia > S.t) f *= 0.35; if (S.mapaR.visao_sal) f *= 1.5;
  if (S.mundo.neblina > 0) f *= S.mapaR.neblina_baixa && S.alt[idx(x, y)] >= 2 ? 1.15 : 1 - 0.4 * S.mundo.neblina;
  return f;
}
function atualizaVisao() {
  S.vis.fill(0); const bits = S.K.map((K) => 1 << K.i);
  for (const K of S.K) for (const o of S.K) if (o.i !== K.i && (aliado(K.i, o.i) && (K.regras.cartografia || S.cfg.times) || temTratado(K.i, o.i, 'visao'))) bits[o.i] |= 1 << K.i;
  for (const u of S.U) { if (u.k >= NEUTRO || u.gar) continue; const K = S.K[u.k]; if (!K) continue; const st = stat(K, u.t); let r = st.visao * fatorVisao(K, u.x, u.y) + S.alt[idx(u.x, u.y)] * 0.5; if (st.dom >= 2 && K.regras.enxerga_ilhas) r += 4; carimba(u.x, u.y, Math.max(2.5, r), bits[u.k]); }
  for (const b of S.B) { if (b.k >= NEUTRO) continue; const K = S.K[b.k]; const st = estE(K, b.t); const f = fatorVisao(K, b.x, b.y); const c = EDIFICIOS[b.t].tam / 2; carimba(b.x + c, b.y + c, b.ok < 1 ? 2 : Math.max(2, st.visao * Math.max(0.6, f)), bits[b.k]); }
  for (const r of S.revela) if (r.ate > S.t) carimba(r.x, r.y, r.r, 1 << r.k);
  const n = S.vis.length; for (let i = 0; i < n; i++) S.exp[i] |= S.vis[i];
}
const veCasa = (k, x, y) => (S.vis[idx(x, y)] >> k) & 1;
const veUni = (k, u) => u.k === k || (veCasa(k, u.x, u.y) && (!u.oc || (u.rv >> k) & 1));
function vePredio(k, b) { if (b.k === k) return 1; const e = EDIFICIOS[b.t].tam; if (EDIFICIOS[b.t].oculto && !aliado(k, b.k)) return 0; return veCasa(k, b.x, b.y) || veCasa(k, Math.min(S.N - 1, b.x + e - 1), Math.min(S.N - 1, b.y + e - 1)); }

/* ---- gravação do estado ---- */
const CAMADAS = [['terr', Uint8Array], ['alt', Uint8Array], ['obj', Uint8Array], ['qtd', Uint16Array], ['occ', Uint16Array], ['pisa', Uint16Array], ['fert', Uint8Array], ['dono', Uint8Array], ['vis', Uint8Array], ['exp', Uint8Array], ['nav', Uint8Array], ['terr0', Uint8Array]];
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
function unb64(t) { const s = atob(t), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
/* RLE simples sobre bytes antes do base64: mapas têm muita repetição */
function rle(a) { const o = []; for (let i = 0; i < a.length;) { let j = i + 1; while (j < a.length && a[j] === a[i] && j - i < 255) j++; o.push(j - i, a[i]); i = j; } return Uint8Array.from(o); }
function unrle(a, n) { const o = new Uint8Array(n); let p = 0; for (let i = 0; i < a.length; i += 2) { o.fill(a[i + 1], p, p + a[i]); p += a[i]; } return o; }
function gravar() {
  const o = {}; const fora = new Set(CAMADAS.map((c) => c[0]).concat(['dur', 'avisos', 'fx', 'mudT', 'mapaR']));
  for (const k in S) if (!fora.has(k)) o[k] = S[k];
  o._c = {}; for (const [n] of CAMADAS) { const v = S[n], u = new Uint8Array(v.buffer, v.byteOffset, v.byteLength); const r = rle(u); o._c[n] = r.length < u.length ? 'R' + b64(r) : 'B' + b64(u); }
  return JSON.stringify(o);
}
function carregar(txt) {
  const o = typeof txt === 'string' ? JSON.parse(txt) : txt, c = o._c; delete o._c; S = o; const n = S.N * S.N;
  for (const [nome, T0] of CAMADAS) { const t = c[nome], bytes = n * T0.BYTES_PER_ELEMENT, u = t[0] === 'R' ? unrle(unb64(t.slice(1)), bytes) : unb64(t.slice(1)); S[nome] = new T0(u.buffer, 0, n); }
  S.dur = DURACOES[S.cfg.duracao]; S.mapaR = {}; for (const r of S.regrasMapa) S.mapaR[r] = 1; S.avisos = []; S.fx = []; S.mudT = []; reindexa(); CAMPOS.clear(); AG = null; montaGrade(); return S;
}
function marcaCasa(i) { S.mudT.push(i); }
function assinatura() { let h = 7; const m = (v) => { h = Math.imul(h ^ (v | 0), 16777619) >>> 0; }; m(S.t); m(S.rng); for (const u of S.U) { m(u.id); m(u.x * 1000); m(u.y * 1000); m(u.hp * 100); } for (const b of S.B) { m(b.id); m(b.hp * 10); } for (const K of S.K) for (const r of RES) m(K.res[r] * 10); return h; }
