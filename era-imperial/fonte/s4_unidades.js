/* ===== Unidades: andar, formar, lutar, moral e experiência ===== */
const cU = (u) => stat(reinoDe(u.k), u.t);
const podU = (u) => u.h !== undefined ? HEROIS[u.h].poderes : UNIDADES[u.t].poderes;
const militar = (u) => tem(u.t, 'tropa') || tem(u.t, 'cerco') || tem(u.t, 'rei') || tem(u.t, 'general') || tem(u.t, 'heroi') || (tem(u.t, 'navio') && !tem(u.t, 'civil'));
const terrestre = (u) => UNIDADES[u.t].dom !== 'agua';
const domU = (u, K, st) => st.dom >= 2 ? st.dom : (K.jangada ? 1 : 0);
const cPredio = (b) => { const m = EDIFICIOS[b.t].tam / 2; return [b.x + m, b.y + m]; };
function distPredio(b, x, y) { const e = EDIFICIOS[b.t].tam, dx = Math.max(b.x - x, 0, x - b.x - e), dy = Math.max(b.y - y, 0, y - b.y - e); return Math.sqrt(dx * dx + dy * dy); }
const naAgua = (x, y) => { const t = S.terr[idx(x, y)]; return t === TER.FUNDO || t === TER.RASO; };
function dir8(dx, dy) { return (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 10) % 8; } /* 0 = norte do mapa, sentido horário, como DX8 */

/* ---- ordens ---- */
function ordena(u, o, fila) {
  if (u.fug > S.t && o.t !== 'recuar') return;
  if (fila && u.o.t !== 'parado') { if (u.fila.length < 12) u.fila.push(o); return; }
  if (u.o.t === 'construir' && o.t !== 'construir') u.ob = 0;
  u.o = o; u.fila = []; u.cam = null; u.av = 0; u.esp = 0;
}
function proxima(u) { u.cam = null; u.av = 0; if (u.fila.length) u.o = u.fila.shift(); else u.o = { t: 'parado', x: u.x, y: u.y }; }

/* ---- andar ---- */
let astarTick = 0;
function velU(u, K, st) {
  let v = st.vel; const p = podU(u), i = idx(u.x, u.y), t = S.terr[i], pi = S.pisa[i];
  if (p.furia_vel && u.hp < st.pv / 2) v *= p.furia_vel;
  if (u.mont) v *= 1.5; if (u.tam > S.t) v *= 1 + (u.tamF || 0.1);
  if (UNIDADES[u.t].dom !== 'agua') {
    if (pi >= 240) v *= K.regras.estrada_bonus || 1.2; else if (pi >= 90) v *= 1.1;
    if (t === TER.ALAGADO && st.dom !== 4) v *= S.mapaR.alagado_lento && tem(u.t, 'aldeao') ? 1.05 : 0.7;
    if (t === TER.RASO && st.dom !== 4) v *= 0.6;
    if (t === TER.FUNDO) v *= (K.regras.transporte_gratis || 1) * (K.regras.embarque_rapido ? 1.15 : 1);
    if (t === TER.AREIA && !K.regras.deserto_ok && S.mapaR.dunas) v *= 0.85;
    if ((t === TER.NEVE || t === TER.GELO) && !K.regras.neve_ok) v *= 0.85;
    if (S.mundo.est === 0 && tem(u.t, 'cavalaria')) v *= 0.9;
    const f = u.fo && FORMACOES[u.fo]; if (f) v *= f.vel;
    if (u.vg && u.o.g) v = Math.min(v, u.vg * (f ? f.vel : 1));
  } else {
    if (S.mapaR.vento_forte || S.mundo.vf > 0.6) { const a = u.dir === undefined ? 0 : (u.dir - 2) * Math.PI / 4, c = Math.cos(a - S.mundo.vento); v *= K.regras.vento_domado ? 1 + Math.max(0, c) * 0.25 : 1 + c * 0.25; }
  }
  if (u.lento > S.t) v *= u.lentoF || 0.5;
  if (u.ace > S.t) v *= 1.25;
  if (u.car && u.car.q > 0) v *= 0.96;
  return v / TPS * 1.55;
}
function passo(u, K, st, tx, ty, vel) {
  const dx = tx - u.x, dy = ty - u.y, d = Math.sqrt(dx * dx + dy * dy); if (d < 1e-4) return true;
  const v = Math.min(vel, d); let nx = u.x + dx / d * v, ny = u.y + dy / d * v; const dom = domU(u, K, st), a = idx(u.x, u.y);
  if (!dentro(nx, ny)) return false; let b = idx(nx, ny);
  if (a !== b) {
    let c = custoNav(b, dom, u.k, 0);
    if (!c || degrau(a, b)) { /* desliza pela parede */
      const bx = idx(nx, u.y), by = idx(u.x, ny);
      if (bx !== a && Math.abs(dx) > 1e-3 && custoNav(bx, dom, u.k, 0) && !degrau(a, bx)) ny = u.y; else if (by !== a && Math.abs(dy) > 1e-3 && custoNav(by, dom, u.k, 0) && !degrau(a, by)) nx = u.x;
      else if (S.nav[a] === NAV.PREDIO || !custoNav(a, dom, u.k, 0)) { /* já estava preso: deixa sair */ } else { /* quina: contorna andando reto por um dos lados */
        const vx = u.x + Math.sign(dx) * v, vy = u.y + Math.sign(dy) * v, ok = (x, y) => { if (!dentro(x, y)) return 0; const j = idx(x, y); return j === a || custoNav(j, dom, u.k, 0) && !degrau(a, j); };
        if (Math.abs(dx) > 0.04 && ok(vx, u.y)) { nx = vx; ny = u.y; } else if (Math.abs(dy) > 0.04 && ok(u.x, vy)) { nx = u.x; ny = vy; } else { u.dir = dir8(dx, dy); return false; } }
      b = idx(nx, ny);
    }
    const dh = S.alt[b] - S.alt[a]; if (dh > 0 && !K.regras.subida_sem_perda && a !== b) { nx = u.x + (nx - u.x) * 0.55; ny = u.y + (ny - u.y) * 0.55; }
    if (S.terr[b] === TER.FUNDO !== (S.terr[a] === TER.FUNDO) && UNIDADES[u.t].dom !== 'agua' && st.dom !== 4) { if (!K.regras.desembarque_rapido && !podU(u).salta_barco) u.esp = Math.max(u.esp || 0, S.t + (K.regras.embarque_rapido ? 5 : 12)); u.salto = S.t + 50; }
    if (terrestre(u) && u.k < NEUTRO && S.terr[b] !== TER.FUNDO && S.terr[b] !== TER.RASO && S.pisa[b] < 60000) { const p0 = S.pisa[b], inc = K.regras.estrada_rapida || 1; S.pisa[b] = p0 + Math.ceil(inc); if ((p0 < 90 && S.pisa[b] >= 90) || (p0 < 240 && S.pisa[b] >= 240)) marcaCasa(b); }
  }
  u.x = nx; u.y = ny; u.dir = dir8(dx, dy); u.mv = S.t; return d <= vel;
}
/* devolve 1 = chegou, 0 = andando, -1 = não há caminho */
/* cercado por obra ou barranco: sai para a casa livre mais próxima que tenha caminho */
function escapa(u, gx, gy, dom) { let n = 0; for (let r = 1; r <= 3; r++) for (let q = 0; q < 8; q++) { const x = (u.x | 0) + DX8[q] * r, y = (u.y | 0) + DY8[q] * r; if (!dentro(x, y) || !custoNav(y * S.N + x, dom, u.k, 0)) continue; if (n++ > 9) return 0; const c = caminho(x + 0.5, y + 0.5, gx, gy, dom, u.k, 0, 900, 1); if (c.chegou || c.p.length > 6) { u.x = x + 0.5; u.y = y + 0.5; u.cam = null; u.av = 0; return 1; } } return 0; }
/* quem enrosca numa quina é levado de leve para o centro da próxima casa do caminho */
function empurra(u, j, dom) { u.tr = (u.tr || 0) + 1; if (u.tr <= 3) return 1; const cx = j % S.N + 0.5, cy = ((j / S.N) | 0) + 0.5, dx = cx - u.x, dy = cy - u.y; if (u.tr > 14 || dx * dx + dy * dy > 3.2 || !custoNav(j, dom, u.k, 0)) { u.tr = 0; return 0; } u.x += dx * 0.28; u.y += dy * 0.28; u.mv = S.t; return 1; }
function andar(u, K, st, gx, gy, folga, grupo) {
  if (u.esp > S.t) return 0; folga = folga === undefined ? 0.25 : folga;
  const dx = gx - u.x, dy = gy - u.y, d2 = dx * dx + dy * dy; if (d2 <= folga * folga) { u.cam = null; return 1; }
  const vel = velU(u, K, st), dom = domU(u, K, st), g = idx(lim(gx, 0, S.N - 1), lim(gy, 0, S.N - 1));
  if (u.cg !== g) { u.cam = null; u.cg = g; u.av = 0; }
  if (!u.cam && u.av < S.t) {
    if (d2 < 196 && !(u.reta > S.t) && linhaLivre(u.x, u.y, gx, gy, dom, u.k)) { u.cam = [g]; u.ci = 0; }
    else if (grupo && d2 > 30) { u.cam = 1; }
    else { if (astarTick > 26) return 0; astarTick++; const r = caminho(u.x, u.y, gx, gy, dom, u.k, 0, 3500, Math.max(0, Math.floor(folga))); if (r.p.length < 2 && !r.chegou) { u.pres = (u.pres || 0) + 1; if (u.pres > 2 && escapa(u, gx, gy, dom)) { u.pres = 0; return 0; } u.av = S.t + 15 + (u.id & 7); u.falhas = (u.falhas || 0) + 1; return -1; } u.pres = 0; u.falhas = r.chegou ? 0 : (u.falhas || 0) + 1; if (u.falhas > 3) { u.falhas = 0; return -1; } u.cam = r.p; u.ci = Math.min(1, r.p.length - 1); }
  }
  if (!u.cam) return 0;
  if (u.cam === 1) { /* campo de fluxo do grupo */
    const oc = u.o.cx !== undefined ? u.o : null; if (oc && dist2(u.x, u.y, oc.cx, oc.cy) < 40) { u.cam = null; u.av = 0; const r = d2 < 196 && linhaLivre(u.x, u.y, gx, gy, dom, u.k) ? null : astarTick > 26 ? 0 : (astarTick++, caminho(u.x, u.y, gx, gy, dom, u.k, 0, 1600, 0)); if (r === 0) return 0; if (r === null) { u.cam = [g]; u.ci = 0; return 0; } if (r.p.length < 2) return 1; u.cam = r.p; u.ci = Math.min(1, r.p.length - 1); return 0; }
    const f = oc ? campo(lim(oc.cx, 0, S.N - 1), lim(oc.cy, 0, S.N - 1), dom, u.k, 0) : campo(gx, gy, dom, u.k, 0), x = u.x | 0, y = u.y | 0, N = S.N, a = y * N + x; let m = f[a], b = -1;
    for (let q = 0; q < 8; q++) { const nx = x + DX8[q], ny = y + DY8[q]; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue; const j = ny * N + nx; if (f[j] >= m || degrau(a, j)) continue; if ((q & 1) && (!custoNav(y * N + nx, dom, u.k, 0) || !custoNav(ny * N + x, dom, u.k, 0))) continue; if (!custoNav(j, dom, u.k, 0)) continue; m = f[j]; b = q; }
    if (b < 0) { u.cam = null; if (f[a] === 65535) { u.av = S.t + 20; return -1; } if (d2 < 30) return 0; u.av = S.t + 10; return f[a] < 25 ? 1 : 0; }
    passo(u, K, st, x + DX8[b] + 0.5 + ((u.id * 7) % 5 - 2) * 0.09, y + DY8[b] + 0.5 + ((u.id * 3) % 5 - 2) * 0.09, vel); if (u.mv !== S.t) { if (!empurra(u, (y + DY8[b]) * N + x + DX8[b], dom)) u.cam = null; } else u.tr = 0; if (d2 < 64 && (S.t + u.id) % 4 === 0) u.cam = null; return 0;
  }
  const j = u.cam[u.ci], ult = u.ci >= u.cam.length - 1, tx = ult && j === g ? gx : j % S.N + 0.5, ty = ult && j === g ? gy : ((j / S.N) | 0) + 0.5, ok = passo(u, K, st, tx, ty, vel);
  /* andou mas não chegou mais perto: está patinando na quina */
  if (!ok) { const q = dist2(u.x, u.y, tx, ty); if (u.pj !== j || q < u.pd - 0.004) { u.pj = j; u.pd = q; u.pn = 0; } else if (++u.pn > 6) { u.pn = 0; u.pd = 1e9; u.tr = 4; for (let e = 0; e < 3; e++) if (!empurra(u, j, dom)) { u.cam = null; u.reta = S.t + 60; u.av = S.t + 1; return 0; } } }
  if (ok) { if (ult) { u.cam = null; if (j !== g && (S.nav[g] === NAV.PREDIO || S.nav[g] === NAV.BLOQ)) return 1; if (j !== g) u.av = S.t + 10; return j === g ? 1 : 0; } u.ci++; if (u.ci < u.cam.length - 2 && ((S.t + u.id) & 3) === 0) { const k2 = u.cam[Math.min(u.cam.length - 1, u.ci + 5)]; if (linhaLivre(u.x, u.y, k2 % S.N + 0.5, ((k2 / S.N) | 0) + 0.5, dom, u.k)) u.ci = Math.min(u.cam.length - 1, u.ci + 5); } }
  else if (u.mv !== S.t) { if (!empurra(u, j, dom)) { u.cam = null; u.reta = S.t + 60; u.av = S.t + 1 + (u.id & 3); } } else u.tr = 0;
  return 0;
}
/* afasta quem está em cima do outro */
function afasta(u, K, st) {
  let ax = 0, ay = 0, n = 0; const r = 0.52, eu = u.mv === S.t || u.o.t === 'parado' ? 1 : 0.35;
  perto(u.x, u.y, r, (v, d) => { if (v === u || (terrestre(v) !== terrestre(u))) return; if (d < 1e-6) { ax += ((u.id * 13) % 7 - 3) * 0.02; ay += ((u.id * 5) % 7 - 3) * 0.02; } else { const q = Math.sqrt(d), f = (r - q) / q; ax += (u.x - v.x) * f; ay += (u.y - v.y) * f; } return ++n < 6; });
  if (!n) return; const nx = u.x + ax * 0.22 * eu, ny = u.y + ay * 0.22 * eu; if (!dentro(nx, ny)) return; const a = idx(u.x, u.y), b = idx(nx, ny); if (a === b || (custoNav(b, domU(u, K, st), u.k, 0) && !degrau(a, b))) { u.x = nx; u.y = ny; }
}

/* ---- formações: posição de cada um ---- */
function vagas(fo, n, a, esp) {
  const v = [], e = esp || 0.85, ca = Math.cos(a), sa = Math.sin(a), poe = (f, l) => v.push([f * ca - l * sa, f * sa + l * ca]);
  if (fo === 'coluna') for (let i = 0; i < n; i++) poe(-Math.floor(i / 3) * e, (i % 3 - 1) * e);
  else if (fo === 'cunha') { let r = 0, i = 0; while (i < n) { for (let q = 0; q <= r && i < n; q++, i++) poe(-r * e, (q - r / 2) * e); r++; } }
  else if (fo === 'quadrado') { const L = Math.ceil(Math.sqrt(n)); for (let i = 0; i < n; i++) poe(-(Math.floor(i / L) - (L - 1) / 2) * e, (i % L - (L - 1) / 2) * e); }
  else if (fo === 'escudos') { const L = Math.ceil(Math.sqrt(n * 3)); for (let i = 0; i < n; i++) poe(-Math.floor(i / L) * e * 0.8, (i % L - (Math.min(L, n) - 1) / 2) * e * 0.72); }
  else if (fo === 'espalhada') { const L = Math.ceil(Math.sqrt(n * 1.6)); for (let i = 0; i < n; i++) poe(-Math.floor(i / L) * e * 1.9, (i % L - (L - 1) / 2) * e * 1.9 + (Math.floor(i / L) % 2) * e * 0.9); }
  else if (fo === 'meialua') { const L = Math.max(5, Math.ceil(n / 2)); for (let i = 0; i < n; i++) { const f = Math.floor(i / L), t = (i % L) / (L - 1) * 2 - 1, R = L * e * 0.42 + 1; poe(-R * (1 - Math.abs(t) * Math.abs(t) * 1.3) * 0.6 + R * 0.3 - f * e, Math.sin(t * 1.4) * R); } }
  else { const L = Math.ceil(Math.sqrt(n * 2.2)); for (let i = 0; i < n; i++) poe(-Math.floor(i / L) * e, (i % L - (Math.min(L, n) - 1) / 2) * e); }
  return v;
}
/* move um grupo mantendo a formação; tipo: mover, amover, recuar */
function moveGrupo(us, x, y, tipo, fila, fo, ang) {
  if (!us.length) return; let cx = 0, cy = 0, vm = 9; for (const u of us) { cx += u.x; cy += u.y; } cx /= us.length; cy /= us.length;
  const a = ang === undefined ? Math.atan2(y - cy, x - cx) : ang; if (us.length > 1) for (const u of us) vm = Math.min(vm, cU(u).vel);
  const ord = us.slice().sort((p, q) => (cU(p).dist - cU(q).dist) || (cU(q).armadura - cU(p).armadura) || p.id - q.id), v = vagas(fo || (us[0].fo || 'linha'), us.length, a), g = us.length > 1 ? S.nid++ : 0;
  /* o grupo inteiro segue o mesmo campo até o centro e só perto dele cada um busca a própria vaga */
  const d0 = us.length ? domU(us[0], reinoDe(us[0].k), cU(us[0])) : 0, gc = custoNav(idx(lim(x, 0, S.N - 1), lim(y, 0, S.N - 1)), d0, us[0].k, 0) ? [x, y] : livrePerto(x, y, d0, us[0].k, 8) || [x, y];
  /* cada um pega a vaga que cruza menos: ordena pelo lado */
  const lado = (q) => -q[0] * Math.sin(a) + q[1] * Math.cos(a), L = Math.max(1, Math.ceil(Math.sqrt(us.length * 2.2)));
  for (let i = 0; i < ord.length; i += L) { const p = ord.slice(i, i + L).sort((m, n) => lado([m.x, m.y]) - lado([n.x, n.y])), w = v.slice(i, i + L).sort((m, n) => lado(m) - lado(n)); p.forEach((u, q) => { let tx = lim(x + w[q][0], 0.5, S.N - 0.5), ty = lim(y + w[q][1], 0.5, S.N - 0.5); const K = reinoDe(u.k), st = cU(u), dm = domU(u, K, st); if (!custoNav(idx(tx, ty), dm, u.k, 0)) { const l = livrePerto(tx, ty, dm, u.k, 7); if (l) { tx = l[0]; ty = l[1]; } } u.vg = us.length > 1 ? vm : 0; u.fd = a; if (fo) u.fo = fo; ordena(u, g ? { t: tipo, x: tx, y: ty, g, cx: gc[0], cy: gc[1] } : { t: tipo, x: tx, y: ty, g }, fila); }); }
}

/* ---- quem enxerga quem ---- */
function podeVer(k, v) { if (k >= NEUTRO) return dist2(0, 0, 0, 0) === 0 && !v.oc; return veUni(k, v); }
function atacavel(k, v) { return v.hp > 0 && !v.gar && v.k !== k && (hostil(k, v.k) || (v.k === NEUTRO && tem(v.t, 'fera'))) && !(S.tregua > S.t && k < NEUTRO && v.k < NEUTRO) && podeVer(k, v); }
function achaAlvo(u, st, raio, micro) {
  let melhor = null, mp = 1e9; const pod = podU(u), alc = st.alcance;
  perto(u.x, u.y, raio, (v, d) => {
    if (!atacavel(u.k, v)) return; if (UNIDADES[u.t].so_edificio) return; if (st.dom >= 2 && !st.dist && terrestre(v) && !naAgua(v.x, v.y)) return; if (!st.dist && !pod.troca_arma && st.dom < 2 && UNIDADES[v.t].dom === 'agua' && !naAgua(u.x, u.y) && d > 6) return;
    let p = Math.sqrt(d); if (tem(v.t, 'aldeao') || tem(v.t, 'civil')) p += 3; if (v.k === NEUTRO) p += 5; if (micro) { p -= (vantagem(u.t, v.t, pod) - 1) * 2.2; p += v.hp / 90; } if (pod.duelo && militar(v)) p -= 1; if (v.duel && v.duel !== u.id && uni(v.duel)) p += 6; if (tem(u.t, 'cerco') && u.t !== 'ariete' && d < 4) p += 3; if (d <= alc * alc) p -= 0.5;
    if (p < mp) { mp = p; melhor = v; }
  });
  return melhor;
}
function achaPredio(u, st, raio) {
  let m = null, mp = 1e9; if (S.tregua > S.t) return null; const cer = tem(u.t, 'cerco');
  for (const b of S.B) { if (b.k === u.k || !hostil(u.k, b.k)) continue; const e = EDIFICIOS[b.t]; if (e.passavel || e.oculto) continue; const d = distPredio(b, u.x, u.y); if (d > raio) continue; if (u.k < NEUTRO && !vePredio(u.k, b)) continue; let p = d + (e.muro ? 6 : 0); if (e.tiro) p -= cer ? 3 : 0.5; if (e.tomavel) p -= 1; if (p < mp) { mp = p; m = b; } }
  return m;
}

/* ---- dano ---- */
function vantagem(de, em, pod) { let m = 1; for (const v of VANTAGENS) if (tem(de, v.de) && tem(em, v.em)) m *= v.mult; if (pod && pod.vs) for (const g in pod.vs) if (tem(em, g)) m *= pod.vs[g]; if (pod && pod.estaca_navio && tem(em, 'navio')) m *= pod.estaca_navio; return m; }
const fMoral = (m) => 0.8 + 0.35 * lim(m, 0, 100) / 100;
function fFlanco(alvo, ax, ay, pod) {
  const pa = podU(alvo); if (pa.sem_flanco) return 1; const f = alvo.fo && FORMACOES[alvo.fo]; if (f && f.flanco === 0) return 1;
  const a = Math.atan2(ay - alvo.y, ax - alvo.x), fr = ((alvo.dir === undefined ? 4 : alvo.dir) - 2) * Math.PI / 4; let d = Math.abs(a - fr) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d;
  let m = d > 2.36 ? 1.5 : d > 1.15 ? 1.25 : 1; if (m > 1) { if (pa.flanco_fraco) m *= pa.flanco_fraco; if (f && f.flanco > 1) m *= f.flanco; void pod; } return m;
}
/* conta completa: max(1, ataque × vantagem × altura × moral × formação − armadura) */
function dano(u, v, atk, projetil, alcanceUsado) {
  const K = reinoDe(u.k), V = reinoDe(v.k), sv = cU(v), pu = podU(u), pv = podU(v), i = idx(u.x, u.y), j = idx(v.x, v.y);
  let m = vantagem(u.t, v.t, pu); const dh = S.alt[i] - S.alt[j]; if (dh > 0) m *= 1.25; else if (dh < 0) m *= 0.85;
  if (u.tam > S.t) m *= 1 + (u.tamF || 0.1); m *= fMoral(u.mo); const fo = u.fo && FORMACOES[u.fo], fv = v.fo && FORMACOES[v.fo]; if (fo) m *= fo.dano;
  let fl = projetil ? 1 : fFlanco(v, u.x, u.y, pu); if (fl > 1 && K.regras.flanco_extra) fl *= K.regras.flanco_extra / 1.1; m *= fl;
  m *= NIVEIS_XP[u.nv].bonus;
  if (K.regras.ataque_em_casa && S.dono[i] === u.k + 1) m *= K.regras.ataque_em_casa;
  if (K.regras.aura_rei_ataque && u.pr) m *= K.regras.aura_rei_ataque;
  const mata = matoPerto(u.x, u.y), escond = !u.lut || u.lut < S.t - 60; if (escond && (S.mundo.noite > 0.5 || mata)) { m *= 1.2; if (K.regras.emboscada_noite && S.mundo.noite > 0.5) m *= K.regras.emboscada_noite; if (K.regras.emboscada_mata && mata) m *= K.regras.emboscada_mata; if (K.regras.emboscada_mata && u.id % 4 === 0 && mata) efeito('texto', u.x, u.y, 'Emboscada!'); }
  if (pu.dano_grupo) { let n = 0; perto(v.x, v.y, 2, (w) => { if (w.k === u.k && w.t === u.t) n++; }); m *= 1 + Math.min(6, n) * pu.dano_grupo; }
  if (pu.forte_ferido) m *= 1 + pu.forte_ferido * (1 - u.hp / cU(u).pv);
  if (pu.perto_centro) { const c = centroPerto(u.k, u.x, u.y); if (c) m *= 1 + pu.perto_centro * Math.max(0, 1 - Math.sqrt(dist2(c.x + 2, c.y + 2, u.x, u.y)) / 16); }
  if (pu.luta_ate_fim && K.reiMorto) m *= pu.luta_ate_fim; if (pu.salta_barco && u.salto > S.t) m *= 1.4; if (pu.duelo && u.duel === v.id) m *= pu.duelo;
  if (u.fraco > S.t) m *= 0.6; if (tem(u.t, 'cavalaria') && u.medo > S.t) m *= 0.75;
  if (projetil && tem(u.t, 'cerco')) m *= 0.5 + 0.25 * lim(v.dens || 0, 0, 2); if (u.k === BANDIDO) m *= 0.85;
  let arm = sv.armadura - (v.ea > S.t ? 2 : 0); if (fv) arm += fv.def; if (V.regras.defesa_alto && S.alt[j] >= 2) m /= V.regras.defesa_alto;
  if (pv.armadura_vizinho) { let n = 0; perto(v.x, v.y, 1.3, (w) => { if (w !== v && w.k === v.k && w.t === v.t) n++; }); arm += Math.min(4, n); }
  if (pv.armadura_por_ouro && V.res) arm += Math.min(4, Math.floor(V.res.ouro / 500)); if (pv.fortaleza) arm += 2;
  if (pu.perfura) arm *= 1 - pu.perfura; else if (tem(u.t, 'polvora')) arm *= 0.5; if (arm < 0) arm = 0;
  if (projetil) { if (fv && fv.proj) m *= fv.proj; if (pv.tartaruga && v.mv !== S.t) m *= pv.tartaruga; if (pv.escudo_cravado && S.t - (v.mv || 0) > 8) m *= 1 - pv.escudo_cravado; }
  if (pv.imune_abordagem && !projetil) m *= 0.25;
  if (v.cob > S.t) m *= 0.8; if (v.h !== undefined && V.regras.arma_lendaria) m *= 0.9; if (u.h !== undefined && K.regras.arma_lendaria) m *= 1.35;
  void alcanceUsado; return Math.max(1, atk * m - Math.max(0, arm));
}
function matoPerto(x, y) { for (let q = 0; q < 8; q += 2) { const a = (x | 0) + DX8[q], b = (y | 0) + DY8[q]; if (dentro(a, b)) { const o = S.obj[idx(a, b)]; if (o >= 1 && o <= 6) return true; } } return false; }
function atkU(u, st) {
  const K = reinoDe(u.k), p = podU(u); let a = st.ataque; if (u.h !== undefined) a *= HEROIS[u.h].ataque;
  if (p.atk_por_ouro && K.res) a += Math.min(5, Math.floor(K.res.ouro / 500)); if (u.t === 'general' || u.t === 'heroi') a *= 1 + 0.12 * (u.pat || 0); return a;
}
function pvMax(u) { let p = cU(u).pv; if (u.h !== undefined) p *= HEROIS[u.h].pv; if (u.pat) p *= 1 + 0.15 * u.pat; return p; }

function fere(v, d, k, u, tipo) {
  if (v.hp <= 0) return; const pv = podU(v); if (pv.cobre_aliado === undefined) { /* escudo do vizinho já marcado em v.cob */ }
  v.hp -= d; v.ult = S.t; v.ultK = k; if (u) v.ultU = u.id;
  if (!v.gar && u && v.k < NEUTRO) { const V = S.K[v.k]; V.atacado = S.t; V.atkX = v.x; V.atkY = v.y; V.dano = V.dano || {}; if (k < NEUTRO) V.dano[k] = (V.dano[k] || 0) + d; }
  if (v.hp <= 0) morrer(v, k, u, tipo); else if (d > 0 && (S.t & 1) === 0) efeito('golpe', v.x, v.y, tipo || 0);
}
function morrer(v, k, u) {
  if (v.morto) return; v.morto = 1; v.hp = 0; const V = reinoDe(v.k), K = k !== undefined && k < NEUTRO ? S.K[k] : null, tv = UNIDADES[v.t];
  efeito('morte', v.x, v.y, v.t, v.k, v.dir || 0); if (V.i < NEUTRO) { V.perdas = (V.perdas || 0) + 1; if (tv.poderes.substituto) V.subst = (V.subst || 0) + 1; }
  if (v.rel !== undefined && v.rel >= 0) { S.reliquias[v.rel].u = 0; S.reliquias[v.rel].x = v.x; S.reliquias[v.rel].y = v.y; }
  if (tv.carne && !naAgua(v.x, v.y)) { S.carc.push({ x: v.x, y: v.y, q: tv.carne, t: S.t, k: k === undefined ? -1 : k }); }
  if (v.k < NEUTRO) perto(v.x, v.y, 6, (w) => { if (w.k === v.k && militar(w)) w.mo -= (3.2 + (tv.especial ? 10 : 0)) * (V.regras.moral_defesa_fraca && S.dono[idx(w.x, w.y)] === w.k + 1 ? V.regras.moral_defesa_fraca : 1) * (V.regras.martires ? 0.5 : 1); else if (K && w.k === k) w.mo = Math.min(100, w.mo + 1.6); });
  if (V.regras.martires && tem(v.t, 'tropa')) V.res.fe += 1;
  if (u && u.hp > 0) {
    ganhaXp(u, 6 + pvBase(v) * 0.12); u.ab = (u.ab || 0) + 1; const pu = podU(u);
    if (pu.toma_cavalo && tem(v.t, 'cavalaria') && !u.mont) { u.mont = 1; efeito('texto', u.x, u.y, 'Tomou o cavalo!'); }
    if (K && K.regras.fe_por_abate && !cU(u).dist && v.k < BANDIDO + 1) K.res.fe += K.regras.fe_por_abate;
  }
  if (K) { K.abates = (K.abates || 0) + 1; if (v.k !== NEUTRO) { const c = tv.custo || {}; let s = 0; for (const r in c) s += c[r]; prestigio(K, s / 180); K.pontos = (K.pontos || 0) + s / 10; if (v.k < NEUTRO) { marcaBatalha(v.x, v.y, k, v.k); } if (v.k === BANDIDO) K.res.ouro += 6; } if (tem(v.t, 'mamute') || tem(v.t, 'cervo') || tem(v.t, 'capivara')) { if (K.regras.caca_da_ouro) K.res.ouro += 12; } }
  if (S.nv > 0 && !naAgua(v.x, v.y) && tem(v.t, 'tropa') && v.k < NEUTRO && rnd() < 0.12) { const i = idx(v.x, v.y); if (!S.obj[i] && !S.occ[i]) { S.obj[i] = OBJ.ARMAS; S.qtd[i] = 12 + rint(14); marcaCasa(i); } }
  if (tem(v.t, 'rei')) morteDoRei(V, k, v); else if (v.t === 'heroi') morteHeroi(V, k, v, u); else if (v.t === 'general') morteGeneral(V, k, v, u);
  if (tem(v.t, 'caravana') || tem(v.t, 'mercante')) { if (K && v.k < NEUTRO) { const g = 30 * K.era * mm(K, 'reino', 'saque'); K.res.ouro += g; avisar(k, 'saque', 'Caravana saqueada: +' + Math.round(g) + ' de ouro', v.x, v.y); avisar(v.k, 'ataque', 'Sua caravana foi saqueada', v.x, v.y); opina(v.k, k, -20, 'saqueou caravana'); } }
}
const pvBase = (v) => UNIDADES[v.t].pv;
function ganhaXp(u, q) { if (u.k >= NEUTRO) return; const K = S.K[u.k]; u.xp += q * cU(u).xp; while (u.nv < 3 && u.xp >= NIVEIS_XP[u.nv + 1].xp) { u.nv++; u.hp = Math.min(pvMax(u), u.hp + pvMax(u) * 0.2); efeito('nivel', u.x, u.y, u.nv); if (u.nv === 3 && !u.nome) { batiza(u); cronica('lenda', { k: u.k, nome: u.nome, u: UNIDADES[u.t].nome }); avisar(u.k, 'lenda', u.nome + ' virou lenda', u.x, u.y); } } void K; }
/* nas listas de nomes, os pares são de homem e os ímpares de mulher */
const mulher = (u) => ((u.id * 31 + S.seed) & 1) === 1;
function batiza(u) { const K = reinoDe(u.k), l = NOMES[K.civ ? CIV[K.civ].familia : 'europa']; u.nome = l[(u.id * 31 + S.seed) % l.length] + (u.nv === 3 ? ', ' + APELIDOS[(u.id * 17 + S.seed) % APELIDOS.length] : ''); return u.nome; }

/* dano em edifício */
function danoPredio(u, b, atk, projetil) {
  const e = EDIFICIOS[b.t], K = reinoDe(u.k), st = cU(u), pu = podU(u); let m = st.medif * fMoral(u.mo) * NIVEIS_XP[u.nv].bonus; const cerco = tem(u.t, 'cerco');
  m *= cerco ? 4 * (tem(u.t, 'ariete') && e.absorveAriete ? e.absorveAriete : 1) : projetil ? (tem(u.t, 'polvora') ? 0.45 : 0.15) : 0.38; if (tem(u.t, 'navio') && tem(u.t, 'polvora')) m *= 3; if (pu.vs && pu.vs.edificio) m *= pu.vs.edificio;
  if (K.regras.ataque_em_casa && S.dono[idx(u.x, u.y)] === u.k + 1) m *= K.regras.ataque_em_casa; if (b.pf > 0 && !e.semPontoFraco) m *= 1.3; if (b.prot > S.t) m *= 0.7; if (e.resisteCerco) m /= e.resisteCerco; if (b.pocoR) m /= b.pocoR;
  return Math.max(0.5, atk * m - estE(reinoDe(b.k), b.t).armadura * (cerco ? 0.5 : 0.4));
}

/* ---- projéteis ---- */
function lanca(u, v, b, atk, pod) {
  const x1 = v ? v.x : cPredio(b)[0], y1 = v ? v.y : cPredio(b)[1], d = Math.sqrt(dist2(u.x, u.y, x1, y1)), pj = (u.h !== undefined && HEROIS[u.h].proj) || UNIDADES[u.t].proj || 'flecha', vp = pj === 'bala' ? 2.6 : pj === 'bala_canhao' ? 1.7 : pj === 'pedra' ? 0.85 : 1.25, dt = Math.max(2, Math.round(d / vp));
  const n = (pod && pod.salva) || 1; for (let q = 0; q < n; q++) S.P.push({ x0: u.x, y0: u.y, x1: x1 + (q ? rfaixa(-0.7, 0.7) : 0), y1: y1 + (q ? rfaixa(-0.7, 0.7) : 0), t0: S.t + q, t1: S.t + dt + q, u: u.id, k: u.k, v: v && !q ? v.id : 0, b: b ? b.id : 0, a: n > 1 ? atk * 0.45 : atk, r: cU(u).area || (n > 1 ? 0.6 : 0), pj, tr: pod && pod.atravessa || 0, ev: S.alt[idx(u.x, u.y)] });
  if (pj === 'bala' || pj === 'bala_canhao') efeito('fumaca', u.x, u.y, pj === 'bala' ? 1 : 2);
}
function projeteis() {
  let w = 0; for (let i = 0; i < S.P.length; i++) { const p = S.P[i]; if (p.t1 > S.t) { S.P[w++] = p; continue; }
    const u = uni(p.u), de = u || { id: 0, k: p.k, t: p.t || 'arqueiro', x: p.x0, y: p.y0, mo: 60, nv: 0, hp: 1, xp: 0 };
    if (p.torre) { const v = uni(p.v); if (v && v.hp > 0) { const sv = cU(v), f = v.fo && FORMACOES[v.fo]; let d = Math.max(1, p.a * (tem(v.t, 'ariete') ? 0.25 : 1) * (f && f.proj || 1) - sv.armadura * 0.8); if (podU(v).tartaruga) d *= 0.4; fere(v, d, p.k, null, 1); } continue; }
    if (p.b) { const b = pre(p.b); if (b) { ferePredio(b, danoPredio(de, b, p.a, 1), p.k, u); if (p.pj === 'fogo' && EDIFICIOS[b.t].madeira) b.fogo = Math.min(100, b.fogo + 12); } if (p.r) explode(p, de, u); efeito('impacto', p.x1, p.y1, p.pj); continue; }
    if (p.r) { explode(p, de, u); efeito('impacto', p.x1, p.y1, p.pj); continue; }
    const v = uni(p.v); if (v && v.hp > 0) { golpe(de, v, p.a, 1, u); if (p.tr > 1) { let n = p.tr - 1; const a = Math.atan2(p.y1 - p.y0, p.x1 - p.x0); perto(v.x + Math.cos(a), v.y + Math.sin(a), 1.1, (z) => { if (z !== v && atacavel(p.k, z)) { fere(z, dano(de, z, p.a * 0.7, 1), p.k, u, 1); return --n > 0; } }); } } }
  S.P.length = w;
}
function explode(p, de, u) { const lista = []; perto(p.x1, p.y1, p.r + 0.4, (v) => { if (hostil(p.k, v.k) || (v.k === NEUTRO && tem(v.t, 'fera'))) lista.push(v); }); for (const v of lista) { v.dens = lista.length > 2 ? 2 : lista.length > 1 ? 1 : 0; const f = v.fo === 'espalhada' ? 0.5 : 1; fere(v, dano(de, v, p.a * f, 1), p.k, u, 1); if (v.hp > 0) v.mo -= 5 * (reinoDe(p.k).regras.terror || 1); } if (p.pj === 'fogo' || p.pj === 'bala_canhao') { const b = pre(S.occ[idx(lim(p.x1, 0, S.N - 1), lim(p.y1, 0, S.N - 1))]); if (b && b.id !== p.b && hostil(p.k, b.k)) ferePredio(b, p.a * 0.6, p.k, u); } }

/* efeitos de um golpe que acertou */
function golpe(u, v, atk, projetil, real) {
  const p = podU(u), K = reinoDe(u.k); let d = dano(u, v, atk, projetil);
  if (p.atordoa) v.esp = Math.max(v.esp || 0, S.t + p.atordoa * TPS); if (p.arranca_armadura) v.ea = S.t + 100; if (p.veneno) { v.ven = S.t + 60; v.venV = p.veneno; v.venK = u.k; } if (p.quebra_formacao) v.fo = null;
  if (p.enfraquece_heroi && tem(v.t, 'heroi')) v.fraco = S.t + 100; if (p.tira_moral) v.mo -= p.tira_moral * 2; if (p.rompe) { const a = Math.atan2(v.y - u.y, v.x - u.x), x = v.x + Math.cos(a) * 0.5, y = v.y + Math.sin(a) * 0.5; if (dentro(x, y) && custoNav(idx(x, y), 0, v.k, 0)) { v.x = x; v.y = y; } v.fo = null; }
  if (p.captura_navio && tem(v.t, 'navio') && v.hp - d < pvMax(v) * 0.3 && !podU(v).imune_abordagem && rnd() < p.captura_navio) { v.k = u.k; v.o = { t: 'parado' }; v.fila = []; v.cam = null; v.hp = Math.max(10, v.hp); efeito('texto', v.x, v.y, 'Capturado!'); return; }
  if (!projetil && fFlanco(v, u.x, u.y) > 1) v.mo -= 1.2 * (K.regras.terror || 1);
  if (v.fraco === undefined) v.fraco = 0; fere(v, d, u.k, real, projetil ? 1 : 0);
  if (!projetil && podU(v).estacas && tem(u.t, 'cavalaria') && S.t - (v.mv || 0) > 12 && real) fere(real, podU(v).estacas, v.k, null, 1);
  if (v.hp > 0 && militar(v) && (v.o.t === 'parado' || v.o.t === 'guardar') && !v.alvo) v.alvo = u.id;
  if (v.hp > 0 && !militar(v) && v.k < NEUTRO && u.id) assustaAldeao(v, u);
}
function assustaAldeao(v, u) { if (v.fug > S.t || !tem(v.t, 'aldeao')) return; if (tem(u.t, 'fera') || u.k === BANDIDO) { if (v.hp > pvMax(v) * 0.5) { v.alvo = u.id; v.def = S.t + 50; return; } } const c = centroPerto(v.k, v.x, v.y); if (c && !v.oAnt) { v.oAnt = v.o; v.o = { t: 'recuar', x: c.x + 2, y: c.y + 4.5, vol: 1 }; v.cam = null; } }

/* ---- ataque a cada tique; devolve true se lutou/perseguiu ---- */
function luta(u, K, st, v, persegue) {
  const p = podU(u), dx = v.x - u.x, dy = v.y - u.y, d = Math.sqrt(dx * dx + dy * dy); let alc = u.h !== undefined && HEROIS[u.h].alcance ? HEROIS[u.h].alcance : st.alcance, atk = atkU(u, st), dist = st.dist || (u.h !== undefined && HEROIS[u.h].alcance);
  if (p.troca_arma) { if (d > 1.7) { alc = p.troca_arma.alcance; atk *= p.troca_arma.ataque / UNIDADES[u.t].ataque; dist = 1; } else dist = 0; }
  if (p.duplo && d < 1.6) { atk *= p.duplo.ataque / UNIDADES[u.t].ataque * (UNIDADES[u.t].ataque < p.duplo.ataque ? 1 : 0.8); dist = 0; alc = 1; }
  const chuva = S.mundo.chuva > 0; if (dist && chuva && tem(u.t, 'arqueiro')) alc = Math.max(2, alc - 1); if (tem(u.t, 'polvora') && chuva && !K.regras.polvora_seca && terrestre(u)) { if (d < 1.6) { atk *= 0.35; dist = 0; alc = 1; } else if (!tem(u.t, 'cerco')) return false; }
  const alcR = dist ? alc + (S.alt[idx(u.x, u.y)] > S.alt[idx(v.x, v.y)] ? 1 : 0) : Math.max(0.95, alc * 0.95) + (UNIDADES[v.t].dom === 'agua' ? 0.6 : 0);
  if (p.duelo && militar(v) && !u.duel) { u.duel = v.id; v.duel = u.id; v.alvo = u.id; } if (p.haka && !(u.haka > S.t) && d < 5) { u.haka = S.t + 250; perto(u.x, u.y, 5, (w) => { if (hostil(u.k, w.k)) w.mo -= p.haka / 3; }); efeito('grito', u.x, u.y); }
  if (d > alcR) { if (!persegue) return false; if (u.fo && !u.ro) { /* sai da formação para o corpo a corpo */ } let tx = v.x, ty = v.y; if (p.cerca_sozinho && d > 1.6 && d < 7) { const a = Math.atan2(dy, dx) + ((u.id % 3) - 1) * 1.1; tx = v.x + Math.cos(a) * 1.0; ty = v.y + Math.sin(a) * 1.0; } u.corre = (u.corre || 0) + 1; const r = andar(u, K, st, tx, ty, dist ? alcR - 0.3 : 0.7, 0); return r >= 0 || d < 3; }
  u.dir = dir8(dx, dy); u.cam = null; u.lut = u.lut || S.t; u.luta = S.t;
  if ((u.cd || 0) > S.t || u.esp > S.t) { if (p.recua_sozinho && u.rec > S.t) { const a = Math.atan2(-dy, -dx); passo(u, K, st, u.x + Math.cos(a), u.y + Math.sin(a), velU(u, K, st)); } return true; }
  if (naAgua(u.x, u.y) && terrestre(u) && st.dom !== 4 && S.terr[idx(u.x, u.y)] === TER.FUNDO && !p.atira_jangada) return true;
  u.cd = S.t + st.cad + (dist && p.salva ? 6 : 0); u.at = S.t; if (p.recua_sozinho) u.rec = S.t + 9;
  if (p.primeiro_tiro && !(u.pt > S.t - 200)) atk *= p.primeiro_tiro; u.pt = S.t; if (p.carga && u.corre > 14 && !dist) { atk *= p.carga; efeito('carga', v.x, v.y); } else if (tem(u.t, 'cavalaria') && !dist && u.corre > 18) atk *= 1.25 * st.mcarga; u.corre = 0; if (p.leva) atk *= 1.35 * (tem(v.t, 'cavalaria') ? 1.4 : 1);
  if (dist) { lanca(u, v, null, atk, p); if (p.fortaleza) { const w = achaAlvo(u, st, alc, 0); if (w && w !== v) lanca(u, w, null, atk * 0.7, p); } if (p.arqueiros_topo) return true; }
  else { golpe(u, v, atk, 0, u); efeito('espada', (u.x + v.x) / 2, (u.y + v.y) / 2, u.t === 'clava' ? 1 : 0); const ar = u.h !== undefined ? p.area : st.area || p.area, at2 = p.atravessa; if (ar || at2 > 1) { let n = ar ? 5 : at2 - 1; perto(v.x, v.y, ar || 1.1, (w) => { if (w !== v && atacavel(u.k, w)) { fere(w, dano(u, w, atk * 0.5, 0), u.k, u); return --n > 0; } }); } }
  if (u.o.t === 'cacar' || tem(v.t, 'fauna')) ganhaXp(u, 0.2); return true;
}
function lutaPredio(u, K, st, b, persegue) {
  const e = EDIFICIOS[b.t], d = distPredio(b, u.x, u.y), p = podU(u), h = u.h !== undefined && HEROIS[u.h].alcance; let alc = h || st.alcance, dist = st.dist || h, atk = atkU(u, st); if (p.troca_arma) dist = 0; if (p.duplo) { atk = Math.max(atk, p.duplo.ataque); if (!tem(u.t, 'polvora')) { dist = 0; alc = 1; } }
  if (!e.muro && !dist && e.tam > 1 && d > 0.9) { /* muralha no caminho */ }
  const alcR = dist ? alc : 0.85; if (d > alcR) { if (!persegue) return false; const c = cPredio(b), a = Math.atan2(u.y - c[1], u.x - c[0]) + ((u.id % 7) - 3) * 0.14, R = e.tam / 2 + 0.6; let gx = c[0] + Math.cos(a) * R, gy = c[1] + Math.sin(a) * R; gx = lim(gx, 0.5, S.N - 0.5); gy = lim(gy, 0.5, S.N - 0.5); const r = andar(u, K, st, gx, gy, dist ? Math.max(0.5, alc - e.tam / 2) : 0.6, 0); if (r === -1 || (r === 1 && distPredio(b, u.x, u.y) > alcR + 0.6)) { const m = muroNoCaminho(u, b); if (m && m !== b) { u.alvoB = m.id; return true; } u.semCam = (u.semCam || 0) + 1; return u.semCam < 4; } return true; }
  u.semCam = 0; const c = cPredio(b); u.dir = dir8(c[0] - u.x, c[1] - u.y); u.cam = null; u.luta = S.t; if ((u.cd || 0) > S.t || u.esp > S.t) return true; if (tem(u.t, 'polvora') && S.mundo.chuva > 0 && !K.regras.polvora_seca && terrestre(u)) { atk *= 0.3; if (dist && !tem(u.t, 'cerco')) return true; }
  if (u.t === 'torre_cerco') { b.esc = S.t + 40; b.escK = u.k; if (e.muro) return true; } u.cd = S.t + st.cad; u.at = S.t; if (st.ataque <= 0) return true;
  if (dist) lanca(u, null, b, atk, p); else { ferePredio(b, danoPredio(u, b, atk, 0), u.k, u); efeito('batida', c[0] + (u.x - c[0]) * 0.6, c[1] + (u.y - c[1]) * 0.6, e.madeira); if (!tem(u.t, 'cerco') && e.madeira && militar(u) && rnd() < 0.10 && S.mundo.chuva <= 0) b.fogo = Math.min(100, b.fogo + 7); if (p.rouba && b.k < NEUTRO) rouba(K, S.K[b.k], p.rouba, u); }
  if (p.arqueiros_topo && (S.t + u.id) % 18 < 2) { const v = achaAlvo2(u, p.arqueiros_topo.alcance); if (v) lanca(u, v, null, p.arqueiros_topo.ataque, {}); } return true;
}
function achaAlvo2(u, r) { let m = null, md = 1e9; perto(u.x, u.y, r, (v, d) => { if (d < md && atacavel(u.k, v)) { md = d; m = v; } }); return m; }
function rouba(K, V, q, u) { const r = rpick(['comida', 'madeira', 'ouro']); const n = Math.min(V.res[r], q * mm(K, 'reino', 'saque')); V.res[r] -= n; K.res[r] += n; if (n > 0 && u && (S.t & 7) === 0) efeito('texto', u.x, u.y, '+' + Math.round(n) + ' ' + RES_NOME[r]); }
function muroNoCaminho(u, b) { const c = cPredio(b), r = caminho(u.x, u.y, c[0], c[1], domU(u, reinoDe(u.k), cU(u)), u.k, 1, 6000, Math.ceil(EDIFICIOS[b.t].tam / 2)); for (const i of r.p) if (S.occ[i]) { const m = pre(S.occ[i]); if (m && !aliado(u.k, m.k) && !EDIFICIOS[m.t].passavel) return m; } return null; }

/* ---- comportamento por ordem ---- */
function tiqueUnidade(u) {
  const K = reinoDe(u.k), st = cU(u), pod = podU(u), o = u.o, mil = militar(u);
  if (u.gar) { if ((S.t + u.id) % 10 === 0) tiqueAbrigado(u, K, st); return; }
  if ((S.t + u.id) % 10 === 0) tiqueSegundo(u, K, st, pod); if (u.hp <= 0) return;
  if (tem(u.t, 'fauna')) { tiqueFauna(u, K, st); return; } if (u.k === BANDIDO) { if (tiqueBandido(u, K, st)) return; }
  if (u.fug > S.t) { fuga(u, K, st, pod); afasta(u, K, st); return; }
  if (u.esp > S.t && !u.gar) return;
  if (((S.t + u.id) & 3) === 0 || u.mv === S.t) afasta(u, K, st);
  /* alvo automático */
  let v = u.alvo ? uni(u.alvo) : null; if (v && (!atacavel(u.k, v) || (o.t !== 'atacar' && dist2(u.x, u.y, v.x, v.y) > 170))) { v = null; u.alvo = 0; }
  const agr = mil && o.t !== 'recuar' && o.t !== 'mover' && o.t !== 'guarnecer';
  if (agr && !v && (S.t + u.id) % 5 === 0 && o.t !== 'atacar') { const passivo = u.pas ? 1.2 : 0; v = achaAlvo(u, st, passivo ? Math.max(1.6, st.alcance) : Math.max(st.alcance + 1, Math.min(8, st.visao)), K.micro); if (v) u.alvo = v.id; }
  if (pod.atira_andando && o.t === 'mover' && (u.cd || 0) <= S.t && (S.t + u.id) % 3 === 0) { const w = achaAlvo2(u, st.alcance); if (w) { u.cd = S.t + st.cad; u.at = S.t; lanca(u, w, null, atkU(u, st), pod); } }
  /* ordem de andar que não anda há 12 s: considera que chegou */
  if (o.t === 'mover' || o.t === 'amover' || o.t === 'recuar') { if (o.t0 === undefined) o.t0 = S.t; if (!v && S.t - Math.max(u.mv || 0, o.t0, u.ult || 0, u.esp || 0) > 120) { proxima(u); return; } }
  switch (o.t) {
    case 'parado': if (v) { if (!u.pas && dist2(o.x === undefined ? u.x : o.x, o.y === undefined ? u.y : o.y, v.x, v.y) < 100) { luta(u, K, st, v, 1); return; } if (luta(u, K, st, v, 0)) return; u.alvo = 0; } if (mil && o.x !== undefined && !v && dist2(o.x, o.y, u.x, u.y) > 4) andar(u, K, st, o.x, o.y, 1); if (u.t === 'aldeao' && u.ocio === undefined) u.ocio = S.t; if (u.t === 'sacerdote') tiqueSacerdote(u, K, st); if (u.fila.length) proxima(u); return;
    case 'mover': case 'recuar': { const r = andar(u, K, st, o.x, o.y, 0.3, o.g); if (r) { if (o.vol && u.oAnt) { if (S.t - (u.ult || 0) > 80) { u.o = u.oAnt; u.oAnt = null; u.cam = null; } return; } if (u.fd !== undefined && o.g) u.dir = dir8(Math.cos(u.fd), Math.sin(u.fd)); proxima(u); } return; }
    case 'amover': { if (v) { u.semA = 0; luta(u, K, st, v, 1); return; } if (u.alvoB) { const b = pre(u.alvoB); if (b && hostil(u.k, b.k) && !b.rend) { if (!lutaPredio(u, K, st, b, 1)) u.alvoB = 0; return; } u.alvoB = 0; } if ((S.t + u.id) % 10 === 0 && !tem(u.t, 'sacerdote')) { const b = achaPredio(u, st, Math.max(5, st.alcance + 1)); if (b && !b.rend) { u.alvoB = b.id; return; } } if (u.t === 'sacerdote') { if (tiqueSacerdote(u, K, st)) return; } const r = andar(u, K, st, o.x, o.y, 0.6, o.g); if (r) proxima(u); return; }
    case 'atacar': { if (o.e) { const b = pre(u.alvoB || o.id); if (!b || b.rend || (!hostil(u.k, b.k) && !(o.neutro && b.k === NEUTRO))) { if (u.alvoB) { u.alvoB = 0; return; } proxima(u); return; } if (v && st.dist && !tem(u.t, 'cerco') && dist2(u.x, u.y, v.x, v.y) < 40) { luta(u, K, st, v, 0); return; } if (!lutaPredio(u, K, st, b, 1)) proxima(u); return; } const w = uni(o.id); if (!w || w.hp <= 0 || w.gar || (!hostil(u.k, w.k) && w.k !== NEUTRO) || !podeVer(u.k, w)) { proxima(u); return; } if (!luta(u, K, st, w, 1)) { u.semCam = (u.semCam || 0) + 1; if (u.semCam > 30) { u.semCam = 0; proxima(u); } } else u.semCam = 0; return; }
    case 'patrulhar': { if (v) { luta(u, K, st, v, 1); return; } const r = andar(u, K, st, o.v ? o.x0 : o.x, o.v ? o.y0 : o.y, 0.8, o.g); if (r) { o.v = o.v ? 0 : 1; u.cam = null; } return; }
    case 'guardar': { const g = o.id ? uni(o.id) : null, gx = g ? g.x : o.x, gy = g ? g.y : o.y; if (o.id && !g) { proxima(u); return; } if (v && dist2(gx, gy, v.x, v.y) < 50) { luta(u, K, st, v, 1); return; } u.alvo = 0; if (dist2(gx, gy, u.x, u.y) > 5) andar(u, K, st, gx, gy, 1.8, 0); return; }
    case 'guarnecer': { const b = pre(o.b); if (!b || !podeAbrigar(b, u)) { proxima(u); return; } if (distPredio(b, u.x, u.y) < 1.1) { abriga(b, u); return; } const c = cPredio(b); const r = andar(u, K, st, c[0], c[1], EDIFICIOS[b.t].tam / 2 + 0.7, 0); if (r) { if (distPredio(b, u.x, u.y) < 1.6) abriga(b, u); else proxima(u); } return; }
    default: if (u.alvo && (mil || u.def > S.t)) { const w = uni(u.alvo); if (w && w.hp > 0 && dist2(u.x, u.y, w.x, w.y) < 36) { luta(u, K, st, w, 1); return; } u.alvo = 0; } trabalho(u, K, st, o);
  }
}
function fuga(u, K, st, pod) {
  if (!u.fx0 || (S.t + u.id) % 25 === 0) { const c = centroPerto(u.k, u.x, u.y); let ax = 0, ay = 0; perto(u.x, u.y, 8, (w) => { if (hostil(u.k, w.k)) { ax += u.x - w.x; ay += u.y - w.y; } }); const l = Math.hypot(ax, ay) || 1; u.fx0 = lim(u.x + ax / l * 9 + (c ? (c.x - u.x) * 0.25 : 0), 1, S.N - 1); u.fy0 = lim(u.y + ay / l * 9 + (c ? (c.y - u.y) * 0.25 : 0), 1, S.N - 1); u.cam = null; const q = livrePerto(u.fx0, u.fy0, domU(u, K, st), u.k, 6); if (q) { u.fx0 = q[0]; u.fy0 = q[1]; } }
  if (pod.atira_fugindo && (u.cd || 0) <= S.t) { const w = achaAlvo2(u, st.alcance); if (w) { u.cd = S.t + st.cad; lanca(u, w, null, atkU(u, st), pod); } }
  if (andar(u, K, st, u.fx0, u.fy0, 0.6, 0) === 1) u.fx0 = 0;
}
/* uma vez por segundo: moral, cura, frio, veneno, aura */
function tiqueSegundo(u, K, st, pod) {
  const i = idx(u.x, u.y), mx = pvMax(u); if (u.ven > S.t) { u.hp -= u.venV; if (u.hp <= 0) { morrer(u, u.venK, null); return; } }
  if (u.k >= NEUTRO) { u.mo += (60 - u.mo) * 0.05; return; }
  if (u.lut && S.t - (u.luta || 0) > 60) { u.lut = 0; if (u.duel) u.duel = 0; }
  if (militar(u)) {
    let alvo = st.moral + (K.fel - 50) * 0.18 + (K.vit > S.t ? 10 : 0) + (u.pr ? 12 : 0) + (S.mundo.eclipse > S.t ? -15 : 0) + (S.mundo.aurora > S.t ? 8 : 0); if (K.fome) alvo -= K.regras.fome_leve ? 10 : 25; if (K.reiMorto && !pod.luta_ate_fim) alvo -= 8;
    let soma = 0, n = 0, ini = 0, ali = 0; perto(u.x, u.y, 4, (w) => { if (w.k === u.k && militar(w)) { soma += w.mo; n++; ali++; if (podU(w).cobre_aliado && w !== u && dist2(w.x, w.y, u.x, u.y) < 2) u.cob = S.t + 12; } else if (hostil(u.k, w.k) && militar(w)) { ini++; if (podU(w).assusta_cavalo) u.medo = S.t + 15; if (S.K[w.k] && S.K[w.k].regras.assusta && w.mo > 90) u.mo -= 1.2; } return n + ini < 26; });
    if (n > 1) u.mo += (soma / n - u.mo) * 0.12; if (ini > ali * 2.2 && ini > 4) u.mo -= 2.2; const vel = S.t - (u.ult || -999) < 40 ? 0.02 : 0.10; u.mo += (alvo - u.mo) * vel;
    const f = S.occ[i] ? pre(S.occ[i]) : null; if (f && f.fogo > 20) { u.mo -= 3; u.hp -= 1.5; }
    u.mo = lim(u.mo, 0, 100); if (u.mo < 15 && S.t - (u.ult || -999) < 60 && !(u.fug > S.t) && !pod.imovel && !tem(u.t, 'rei') && !tem(u.t, 'cerco') && !(pod.luta_ate_fim && K.reiMorto) && u.h === undefined && u.t !== 'general') { u.fug = S.t + 100; u.fx0 = 0; u.o = { t: 'parado' }; u.fila = []; u.alvo = 0; u.mo = 32; u.cam = null; efeito('medo', u.x, u.y); }
    if (pod.panico && u.mo < 25) perto(u.x, u.y, 1.4, (w) => { if (w !== u && w.k === u.k) fere(w, 5, u.k, null); });
    if (pod.regenera_luta && S.t - (u.luta || 0) < 30) u.hp = Math.min(mx, u.hp + pod.regenera_luta);
    if (pod.protege_predio) for (const b of S.B) if (b.k === u.k && distPredio(b, u.x, u.y) < 3) b.prot = S.t + 12;
    if (pod.aura_cura) perto(u.x, u.y, 5, (w) => { if (aliado(u.k, w.k) && w.hp > 0) w.hp = Math.min(pvMax(w), w.hp + pod.aura_cura); });
    if (pod.comando) perto(u.x, u.y, 7, (w) => { if (w.k === u.k) w.mo = Math.min(100, w.mo + 2); });
    if (tem(u.t, 'rei') || u.t === 'general' || u.t === 'heroi') { const r = (tem(u.t, 'rei') ? 8 : 6) * (K.regras.raio_rei || 1), rei = tem(u.t, 'rei'); perto(u.x, u.y, r, (w) => { if (w.k === u.k && w !== u) { w.mo = Math.min(100, w.mo + 1.1); if (rei) w.pr = 1; } }); }
    if (pod.salva && 0) u.cd = 0;
  } else if (u.t === 'aldeao' && S.t - (u.ult || -999) > 100) u.oAnt = u.o.t === 'recuar' ? u.oAnt : null;
  if ((S.t + u.id) % 50 === 0) u.pr = 0;
  /* ocultação */
  if (pod.oculto) u.oc = S.t - (u.at || -99) > 25 ? 1 : 0; else if (K.regras.mata_oculta && militar(u) && terrestre(u)) u.oc = S.t - (u.mv || 0) > 20 && S.t - (u.at || -99) > 30 && matoPerto(u.x, u.y) ? 1 : 0; else u.oc = 0;
  if (u.oc) { const r = pod.oculto || K.regras.mata_oculta || 3; u.rv = 0; perto(u.x, u.y, 9, (w, d) => { if (w.k < NEUTRO && w.k !== u.k && d < Math.pow(r + (S.K[w.k].regras.contraespiao && u.t === 'espiao' ? 4 : 0), 2)) u.rv |= 1 << w.k; }); }
  /* cura e intempérie */
  const longe = S.dono[i] !== u.k + 1; if (S.t - (u.ult || -999) > 150 && !longe && u.hp < mx && !K.fome) u.hp = Math.min(mx, u.hp + 0.35);
  if (S.mundo.est === 3 && longe && terrestre(u) && !K.regras.frio_imune && !K.regras.neve_ok && u.hp > mx * 0.25 && !S.fogueiras.some((f) => dist2(f[0], f[1], u.x, u.y) < 16)) u.hp -= 0.2 * (K.regras.frio_dobro || 1) * (S.mapaR.frio ? 1.6 : 1);
  if (K.fome && (S.t / 10 | 0) % 6 === 0 && !K.regras.fome_leve && u.hp > mx * 0.35) u.hp -= 1.5;
  if (S.mundo.peste > S.t && u.t === 'aldeao' && S.dono[i] === u.k + 1 && !K.temHospital && u.hp > 6) u.hp -= 0.5;
  if (S.terr[i] === TER.LAVA) u.hp -= 12; if (K.regras.peregrinos && u.t === 'sacerdote') K.res.fe += 0.02;
  if (u.hp <= 0) morrer(u, undefined, null);
}
function tiqueSacerdote(u, K, st) {
  let a = null, md = 1e9; perto(u.x, u.y, 7, (w, d) => { if (aliado(u.k, w.k) && w !== u && w.hp < pvMax(w) - 1 && !tem(w.t, 'cerco') && terrestre(w) && d < md) { md = d; a = w; } });
  if (a) { if (md > 16) andar(u, K, st, a.x, a.y, 3.5); else if ((S.t + u.id) % 10 === 0) { a.hp = Math.min(pvMax(a), a.hp + 3 * st.cura); a.mo = Math.min(100, a.mo + 1); u.at = S.t; efeito('cura', a.x, a.y); } return true; }
  if (K.res.fe >= 20 && !(u.cd > S.t)) { let v = null, m2 = 1e9; perto(u.x, u.y, 7, (w, d) => { if (hostil(u.k, w.k) && w.k < BANDIDO + 1 && podeVer(u.k, w) && !w.gar && !tem(w.t, 'rei') && !tem(w.t, 'heroi') && !tem(w.t, 'cerco') && terrestre(w) && !tem(w.t, 'fauna') && w.hp < pvMax(w) * 0.8 && d < m2) { m2 = d; v = w; } }); if (v) { u.dir = dir8(v.x - u.x, v.y - u.y); u.at = S.t; if (u.conv !== v.id) { u.conv = v.id; u.convT = S.t; } if (S.t - u.convT > 40 / mm(K, 'reino', 'conversao')) { u.cd = S.t + 150; K.res.fe -= 20; const V = reinoDe(v.k); if (rnd() < lim(1.05 - v.mo / 100, 0.15, 0.95)) { v.k = u.k; v.o = { t: 'parado', x: v.x, y: v.y }; v.fila = []; v.cam = null; v.alvo = 0; v.mo = 55; efeito('converte', v.x, v.y); avisar(u.k, 'fe', UNIDADES[v.t].nome + ' convertido', v.x, v.y); K.convertidos = (K.convertidos || 0) + 1; void V; } } return true; } }
  return false;
}
/* abrigo */
function podeAbrigar(b, u) { const e = EDIFICIOS[b.t]; return b.ok >= 1 && e.abriga && aliado(b.k, u.k) && terrestre(u) && !tem(u.t, 'cerco') && (b.gn || 0) < e.abriga * (S.K[b.k] && S.K[b.k].regras.alerta_sino && u.t === 'aldeao' ? 1.5 : 1); }
function abriga(b, u) { u.gar = b.id; b.gn = (b.gn || 0) + 1; u.x = cPredio(b)[0]; u.y = cPredio(b)[1]; u.oGar = u.oAnt || (u.fila[0] || null); u.o = { t: 'parado' }; u.fila = []; u.cam = null; if (b.minaT) { /* túnel */ } }
function saiAbrigo(b, todos, k) { for (const u of S.U) if (u.gar === b.id && (todos || u.k === k)) { const e = EDIFICIOS[b.t].tam, p = livrePerto(b.x + (u.id % (e + 2)) - 1, b.y + e, domU(u, reinoDe(u.k), cU(u)), u.k, 8) || [b.x + e / 2, b.y + e + 0.5]; u.gar = 0; u.x = p[0]; u.y = p[1]; u.o = u.oGar || { t: 'parado', x: p[0], y: p[1] }; u.oGar = null; u.cam = null; } b.gn = 0; }
function tiqueAbrigado(u, K, st) { const b = pre(u.gar); if (!b) { u.gar = 0; return; } u.hp = Math.min(pvMax(u), u.hp + 1.2); u.mo = Math.min(100, u.mo + 2); if (st.dist && !tem(u.t, 'cerco')) b.arq = Math.max(b.arq || 0, 1); if (K.sinoAte && K.sinoAte < S.t && u.t === 'aldeao') { /* o reino solta no tique do reino */ } }
function centroPerto(k, x, y) { let m = null, md = 1e9; const l = S.K[k] && S.K[k].centros; if (!l) return null; for (const id of l) { const b = pre(id); if (!b) continue; const d = dist2(b.x + 2, b.y + 2, x, y); if (d < md) { md = d; m = b; } } return m; }
