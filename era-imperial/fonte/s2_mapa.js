/* ===== Gerador de mapas por semente ===== */
defE('vila', 'Vila neutra', 1, 3, 1400, {}, 1, 'neutro', { especial: 1, mercado: 1, visao: 6, tomavel: 1 }, 'Povo livre. Pode ser protegido, taxado, convencido ou saqueado.');
defE('monumento', 'Monumento', 1, 1, 900, {}, 1, 'neutro', { especial: 1, madeira: 0, moral: { r: 9, v: 0.8 }, visao: 4 }, 'Ergueu-se onde um herói caiu. Dá moral à região.');
defE('covil', 'Acampamento de bandidos', 1, 2, 500, {}, 1, 'neutro', { especial: 1, visao: 6 }, 'De onde saem os saqueadores.');

function hash2(x, y, s) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function ruido1(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function ruido(x, y, e, s) { return ruido1(x / e, y / e, s) * 0.58 + ruido1(x / e * 2.1, y / e * 2.1, s + 7) * 0.28 + ruido1(x / e * 4.3, y / e * 4.3, s + 13) * 0.14; }

function gerarMapa() {
  const cfg = S.cfg, N = S.N, sem = (S.seed ^ hashTexto(cfg.mapa)) | 0, nr = cfg.reinos.length;
  let P = MAPA[cfg.mapa] || MAPAS[0];
  if (P.forma === 'aleatorio') { const c = cfg.ctrl || {}; P = Object.assign({}, P, { agua: c.agua === undefined ? 0.25 : c.agua, montanha: c.montanha === undefined ? 0.25 : c.montanha, floresta: c.floresta === undefined ? 0.4 : c.floresta, bioma: rpick(Object.keys(BIOMAS)), arvore: 1 + rint(6), ouro: 0.6 + (c.riqueza === undefined ? 0.5 : c.riqueza), pedra: 0.6 + (c.riqueza === undefined ? 0.5 : c.riqueza), ferro: 0.6 + (c.riqueza === undefined ? 0.5 : c.riqueza), forma: rpick(['aberto', 'rio', 'lago', 'planalto', 'tres_rios', 'ilha_central']), perigo: c.perigo === undefined ? 0.4 : c.perigo, regras: (c.perigo || 0) > 0.6 ? ['fendas'] : [] }); }
  S.bioma = P.bioma; S.regrasMapa = P.regras.slice(); S.mapaR = {}; for (const r of S.regrasMapa) S.mapaR[r] = 1;
  const terr = S.terr, alt = S.alt, obj = S.obj, qtd = S.qtd, C = N / 2;

  /* --- posições iniciais --- */
  const ini = []; const giro = P.forma === 'passos' || P.forma === 'muralha' || P.forma === 'estreito' ? Math.PI / 2 : P.forma === 'costa' ? Math.PI * 0.12 : rnd() * Math.PI * 2;
  const raioI = N * (P.forma === 'ilhas' ? 0.36 : P.forma === 'cratera' || P.forma === 'ilha_central' || P.forma === 'lago' ? 0.39 : 0.35);
  for (let i = 0; i < nr; i++) {
    let a = giro + (i / nr) * Math.PI * 2; let r = raioI;
    if (P.forma === 'costa') { const fl = nr > 3 ? 2 : 1, col = Math.floor(i / fl), cols = Math.ceil(nr / fl); ini.push([lim(N * (col + 0.5 + (fl > 1 ? (i % 2 ? 0.14 : -0.14) : 0)) / cols, 17, N - 18), lim(fl > 1 ? (i % 2 ? N * 0.84 : N * 0.53) : N * 0.64, 17, N - 18)]); continue; }
    if ((P.forma === 'passos' || P.forma === 'muralha' || P.forma === 'estreito') && nr > 2) a = (i % 2 ? Math.PI / 2 : -Math.PI / 2) + (Math.floor(i / 2) - (Math.ceil(nr / 2) - 1) / 2) * (Math.PI * 0.78 / Math.ceil(nr / 2));
    let q = 1; const cs = Math.cos(a), sn = Math.sin(a); if (nr <= 4 && P.forma !== 'ilhas') q = Math.min(1.18, 1 / Math.max(Math.abs(cs), Math.abs(sn)));
    ini.push([lim(C + cs * r * q, 17, N - 18), lim(C + sn * r * q + (P.forma === 'costa' ? N * 0.02 : 0), 17, N - 18)]);
  }
  if (cfg.editor && cfg.editor.ini && cfg.editor.ini.length >= nr) for (let i = 0; i < nr; i++) ini[i] = cfg.editor.ini[i].slice();
  const dIni = (x, y) => { let m = 1e9; for (const p of ini) { const d = Math.hypot(x - p[0], y - p[1]); if (d < m) m = d; } return m; };

  /* --- relevo e água --- */
  const F = P.forma, eixo = rnd() < 0.5, fase = rnd() * 10, h = new Float32Array(N * N), ag = new Uint8Array(N * N);
  const ilhotas = []; if (F === 'ilhas') for (let i = 0; i < 9 + N / 14; i++) ilhotas.push([rfaixa(10, N - 10), rfaixa(10, N - 10), rfaixa(6, 11)]);
  const passos3 = [rfaixa(0.14, 0.22), rfaixa(0.46, 0.54), rfaixa(0.78, 0.86)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, dx = x - C, dy = y - C, r = Math.hypot(dx, dy) / C, a = Math.atan2(dy, dx), di = dIni(x, y), n1 = ruido(x, y, 26, sem), n2 = ruido(x, y, 14, sem + 99);
    let e = n1 * 0.7 + n2 * 0.3, w = 0; const u = eixo ? x : y, v = eixo ? y : x; /* u ao longo, v através */
    const curva = Math.sin(u / N * 7 + fase) * N * 0.09 + (ruido(u, 3, 18, sem + 5) - 0.5) * N * 0.14;
    switch (F) {
      case 'rio': { const d = Math.abs(v - C - curva); w = d < 3.2 ? 2 : d < 5.6 ? 1 : 0; const t = Math.abs(u - C - Math.sin(v / N * 6 + fase) * N * 0.12); if (!w && t < 1.6 && v > C) w = 1; break; }
      case 'cheias': { const s = ruido(x, y, 17, sem + 31); w = s < 0.36 ? 2 : s < 0.46 ? 1 : 0; e *= 0.4; break; }
      case 'canions': { const g = Math.abs(ruido(x, y, 22, sem + 41) - 0.5); e = g < 0.045 ? 0.05 : e * 0.5 + 0.55; const d = Math.abs(v - C - curva * 0.8); if (d < 2) w = 1; if (g < 0.045) e = 0; break; }
      case 'ilhas': { let m = di / (N * (nr > 6 ? 0.105 : nr > 4 ? 0.125 : 0.155)); for (const q of ilhotas) { const d = Math.hypot(x - q[0], y - q[1]) / q[2]; if (di > 14 && d < m) m = d; } m += (n2 - 0.5) * 0.55; w = m > 1.16 ? 2 : m > 1 ? 1 : 0; e = (1 - m) * 0.6 + n1 * 0.3; break; }
      case 'fiordes': { const f = Math.sin(a * (nr * 2 + 2) + fase + (n1 - 0.5) * 3); const p2 = r - 0.42 - (n2 - 0.5) * 0.2; if (f > 0.72 && p2 > 0) w = f > 0.84 ? 2 : 1; if (r > 1.02) w = 2; e += 0.12; break; }
      case 'delta': { const q = (u / N); const f = Math.abs(Math.sin((v / N) * 14 * (0.4 + q) + fase + (n1 - 0.5) * 2.4)); w = f < 0.09 + q * 0.05 ? 1 : 0; if (Math.abs(v - C - curva * 0.6) < 2 + q * 2) w = 2; if (q > 0.95) w = 2; e *= 0.35; break; }
      case 'passos': { const p2 = Math.abs(y - C - Math.sin(x / N * 5 + fase) * N * 0.05) / (N * 0.075); if (p2 < 1) { e = 1.6 - p2 * 0.5; for (const g of passos3) if (Math.abs(x / N - g) < 0.032) e = 0.45; } else if (p2 < 1.6) e = Math.max(e, 0.72); break; }
      case 'cratera': { if (r < 0.34) { e = r > 0.19 ? 1.02 : 0.5; if (r < 0.075) w = 3; for (let g = 0; g < 4; g++) { let da = Math.abs(a - (g * Math.PI / 2 - Math.PI + fase % 1)); da = Math.min(da, Math.PI * 2 - da); if (da < 0.17) e = 0.55; } } break; }
      case 'lago': { const m = r / 0.36 + (n2 - 0.5) * 0.4; w = m < 0.86 ? 2 : m < 1 ? 1 : 0; break; }
      case 'ilha_central': { const m = r + (n2 - 0.5) * 0.09; if (m > 0.2 && m < 0.5) w = m > 0.24 && m < 0.46 ? 2 : 1; break; }
      case 'costa': { const lin = N * 0.24 + (ruido(x, 9, 20, sem + 3) - 0.5) * N * 0.16; w = y < lin - 3.5 ? 2 : y < lin ? 1 : 0; break; }
      case 'tres_rios': { for (let g = 0; g < 3; g++) { const ga = fase + g * Math.PI * 2 / 3; const cs = Math.cos(ga), sn = Math.sin(ga), al = dx * cs + dy * sn, at = Math.abs(-dx * sn + dy * cs + Math.sin(al / 11 + g) * 4); if (al > 0 && at < 3.4) { const vau = Math.abs(((al / C) % 0.36) - 0.18) < 0.028; w = Math.max(w, at < 2.1 && !vau ? 2 : 1); } } if (r < 0.06) w = 2; break; }
      case 'oasis': { const m = r / 0.13 + (n2 - 0.5) * 0.5; w = m < 0.75 ? 2 : m < 1 ? 1 : 0; e = e * 0.8; break; }
      case 'planalto': { e = Math.floor(ruido(x, y, 24, sem + 55) * 5.4) / 5 * 1.02; break; }
      case 'estreito': { const lg = N * 0.05 + Math.abs(x - C) * 0.16; const m = Math.abs(y - C - Math.sin(x / 13 + fase) * 2.5); if (m < lg) w = m < lg - 2 ? 2 : 1; const vau = Math.abs(Math.abs(x - C) - N * 0.3) < 2.2; if (w === 2 && vau) w = 1; break; }
      case 'terracos': { e = Math.floor((ruido(x, y, 30, sem + 61) * 0.8 + n2 * 0.2) * 6) / 5.2; break; }
      case 'cidade': { e = 0.3 + n1 * 0.1; break; }
      default: { const s = ruido(x, y, 20, sem + 31); const lm = P.agua * 0.75; w = s < lm - 0.05 ? 2 : s < lm + 0.01 ? 1 : 0; }
    }
    if (F === 'aberto' || F === 'floresta' || F === 'deserto' || F === 'muralha' || F === 'rachaduras' || F === 'pocos') e = e * (0.55 + P.montanha * 1.5);
    if (P.ondula === 0) e = 0.2;
    if (di < 13 && F !== 'planalto' && F !== 'terracos') { const k = di < 9 ? 1 : (13 - di) / 4; e = e * (1 - k) + 0.32 * k; }
    if (di < 14.5 && w) w = 0; else if (di < 16 && w === 2) w = 1;
    h[i] = e; ag[i] = w;
  }
  const escala = { passos: 4.4, cratera: 5.2, canions: 4.6, planalto: 4.6, terracos: 4.4 }[F] || 5.4;
  for (let i = 0; i < N * N; i++) { alt[i] = lim(Math.floor(h[i] * escala - (F === 'planalto' || F === 'terracos' || F === 'canions' ? 0 : 0.9)), 0, 5); if (ag[i]) alt[i] = 0; }
  if (F === 'planalto' || F === 'terracos') for (const p of ini) { const a0 = 1; for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) { const X = (p[0] + x) | 0, Y = (p[1] + y) | 0; if (dentro(X, Y) && x * x + y * y < 140) alt[idx(X, Y)] = a0; } }
  /* suaviza: vizinhos nunca diferem mais que 1, menos nos paredões */
  const paredao = F === 'canions' || F === 'passos' || F === 'cratera';
  for (let pass = 0; pass < 6; pass++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; let m = 9; for (let q = 0; q < 8; q++) { const X = x + DX8[q], Y = y + DY8[q]; if (dentro(X, Y)) { const a = alt[Y * N + X]; if (a < m) m = a; } } if (alt[i] > m + 1 && !(paredao && alt[i] >= 4 && hash2(x >> 2, y >> 2, sem) > 0.12)) alt[i] = m + 1; }
  const seco = { sertao: 1, canion: 1, estepe: 0.4, savana: 0.4, ruinas: 0.5, tundra: 0.35, vulcanico: 0.6 }[P.bioma] || 0.12;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, w = ag[i], n3 = ruido(x, y, 9, sem + 71); let t = TER.GRAMA;
    if (w === 3) t = TER.LAVA; else if (w === 2) t = TER.FUNDO; else if (w === 1) t = TER.RASO;
    else if (alt[i] >= 3) t = TER.ROCHA;
    else if (P.bioma === 'deserto' || P.bioma === 'salar') t = n3 < 0.6 || P.bioma === 'salar' ? TER.AREIA : TER.SECO;
    else if (n3 < seco * 0.62) t = TER.SECO;
    if (!w && t !== TER.ROCHA) { let perto2 = 0; for (let q = 0; q < 8; q++) { const X = x + DX8[q], Y = y + DY8[q]; if (dentro(X, Y) && ag[Y * N + X] && ag[Y * N + X] < 3) perto2 = 1; } if (perto2 && F !== 'terracos') t = F === 'cheias' || F === 'delta' || F === 'rio' ? TER.ALAGADO : TER.AREIA; }
    if (F === 'cheias' && !w && n3 < 0.34 && dIni(x, y) > 12) t = TER.ALAGADO;
    if (F === 'terracos' && !w && alt[i] < 4 && n3 < 0.42 && dIni(x, y) > 11) t = TER.ALAGADO;
    if (P.bioma === 'gelo' && t === TER.GRAMA) t = TER.NEVE; if (P.bioma === 'tundra' && n3 > 0.66 && t === TER.GRAMA) t = TER.NEVE;
    if (F === 'cidade' && ((x % 12 < 2) || (y % 12 < 2)) && !w) t = TER.PISO;
    if (F === 'oasis' && Math.hypot(x - C, y - C) < N * 0.13 && !w) t = TER.GRAMA;
    if (F === 'cratera' && Math.hypot(x - C, y - C) < N * 0.1 && !w) t = TER.CINZA;
    terr[i] = t; S.fert[i] = t === TER.GRAMA ? 70 + (S.mapaR.fertil ? 25 : 0) : t === TER.ALAGADO ? 85 : t === TER.CINZA ? 100 : t === TER.AREIA ? 32 : t === TER.SECO ? 48 : t === TER.NEVE ? 52 : 50;
  }
  if (F === 'rachaduras') for (let f = 0; f < N / 14; f++) { let x = rfaixa(6, N - 6), y = rfaixa(6, N - 6), a = rnd() * 6.28; for (let s = 0; s < 14 + rint(14); s++) { if (dentro(x, y) && dIni(x, y) > 15) { terr[idx(x, y)] = TER.FENDA; if (rnd() < 0.5 && dentro(x + 1, y)) terr[idx(x + 1, y)] = TER.FENDA; } x += Math.cos(a); y += Math.sin(a); a += (rnd() - 0.5) * 0.9; } }

  if (cfg.editor && cfg.editor.terr) { const e = cfg.editor; const T1 = unb64(e.terr), A1 = unb64(e.alt), O1 = unb64(e.obj); terr.set(T1); alt.set(A1); obj.set(O1); for (let i = 0; i < N * N; i++) { if (obj[i]) qtd[i] = obj[i] <= 6 ? 100 : 300; S.fert[i] = terr[i] === TER.GRAMA ? 70 : 50; } }
  S.terr0.set(terr);

  const livre = (x, y) => { if (!dentro(x, y) || x < 1 || y < 1 || x >= N - 1 || y >= N - 1) return false; const i = idx(x, y), t = terr[i]; return !obj[i] && !S.occ[i] && t !== TER.FUNDO && t !== TER.RASO && t !== TER.LAVA && t !== TER.FENDA && t !== TER.PONTE && !(t === TER.ROCHA && alt[i] >= 5); };
  const poe = (x, y, o, q) => { const i = idx(x, y); obj[i] = o; qtd[i] = Math.min(65000, q); };
  /* mancha de recurso com n casas em volta de um ponto */
  const mancha = (x, y, o, n, q, rmax) => { let k = 0; for (let r = 0; r <= (rmax || 6) && k < n; r++) for (let dy = -r; dy <= r && k < n; dy++) for (let dx = -r; dx <= r && k < n; dx++) { if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue; if (livre(x + dx, y + dy)) { poe(x + dx, y + dy, o, q); k++; } } return k; };
  const feito = !!(cfg.editor && cfg.editor.terr);

  /* --- florestas --- */
  if (!feito) {
    const dens = P.floresta;
    for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      if (!livre(x, y)) continue; const di = dIni(x, y); if (di < 15) continue;
      const f = ruido(x, y, 12, sem + 201), g = hash2(x, y, sem + 7); let lm = dens * 0.62; if (F === 'oasis') lm = Math.hypot(x - C, y - C) < N * 0.17 ? 0.55 : 0.12;
      if (F === 'floresta') lm = 0.9 - (Math.abs(ruido(x, y, 20, sem + 77) - 0.5) < 0.03 ? 0.9 : 0);
      if (terr[idx(x, y)] === TER.PISO) continue;
      if (f < lm && g < (F === 'floresta' ? 0.86 : 0.78)) { let a = P.arvore; if (g < 0.08) a = P.arvore === 3 ? 1 : P.arvore === 5 ? 4 : P.arvore; if (terr[idx(x, y)] === TER.ROCHA) a = P.arvore === 4 ? 6 : 2; poe(x, y, a, P.arvore === 3 ? 130 : 100); }
    }
  }
  /* --- recursos iguais para cada reino, a até 14 casas do centro --- */
  S.ini = ini.map((p) => [Math.round(p[0]), Math.round(p[1])]);
  if (!feito) for (let k = 0; k < nr; k++) {
    const [sx, sy] = S.ini[k];
    for (let y = -15; y <= 15; y++) for (let x = -15; x <= 15; x++) if (dentro(sx + x, sy + y) && x * x + y * y < 226) { const i = idx(sx + x, sy + y); obj[i] = 0; qtd[i] = 0; if (terr[i] === TER.ALAGADO && x * x + y * y < 60) terr[i] = TER.GRAMA; if (terr[i] === TER.FENDA) terr[i] = TER.SECO; if (x * x + y * y < 100 && P.bioma !== 'gelo' && P.bioma !== 'deserto' && P.bioma !== 'salar') { if (terr[i] === TER.AREIA) terr[i] = TER.GRAMA; S.fert[i] = Math.max(S.fert[i], 66); } }
  }
  if (!feito) for (let k = 0; k < nr; k++) {
    const [sx, sy] = S.ini[k], a0 = Math.atan2(C - sy, C - sx);
    /* as n casas livres mais próximas do ponto, sempre entre 5,5 e 13,6 casas do centro: todo reino recebe o mesmo */
    const em = (da, r, o, n, q) => { const cx = sx + Math.cos(a0 + da) * r, cy = sy + Math.sin(a0 + da) * r, c = []; for (let y = -13; y <= 13; y++) for (let x = -13; x <= 13; x++) { const d = x * x + y * y; if (d >= 30 && d <= 185 && livre(sx + x, sy + y)) c.push([dist2(sx + x, sy + y, cx, cy), idx(sx + x, sy + y)]); } c.sort((m, w) => m[0] - w[0] || m[1] - w[1]); for (let g = 0; g < n && g < c.length; g++) { obj[c[g][1]] = o; qtd[c[g][1]] = q; } };
    em(2.2, 7.5, OBJ.FRUTA, 7, Math.round(170 * (0.6 + 0.4 * P.frutas)));
    em(-2.3, 10.5, P.arvore, 16, 110); em(1.15, 11.5, P.arvore, 16, 110); em(3.2, 12, P.arvore, 12, 110);
    em(-1.1, 9.5, OBJ.OURO, 5, 420); em(-0.15, 10.5, OBJ.PEDRA, 5, 380);
  }
  /* --- disputa no meio do caminho --- */
  if (!feito) {
    const area = N * N / 1024, alvo = (o, n, casas, q, dmin) => { let t = 0; for (let s = 0; s < n * 30 && t < n; s++) { const x = rfaixa(5, N - 5) | 0, y = rfaixa(5, N - 5) | 0; if (dIni(x, y) < dmin || !livre(x, y)) continue; if (rnd() < Math.hypot(x - C, y - C) / C * 0.6) continue; if (mancha(x, y, o, casas, q, 2) >= casas - 1) t++; } };
    alvo(OBJ.OURO, Math.round(area * 0.55 * P.ouro), 6, 520, 19); alvo(OBJ.PEDRA, Math.round(area * 0.5 * P.pedra), 6, 460, 19); alvo(OBJ.FERRO, Math.round(area * 0.6 * P.ferro), 5, 480, 14); alvo(OBJ.FRUTA, Math.round(area * 0.35 * P.frutas), 5, 150, 17); alvo(OBJ.MEL, Math.round(area * 0.25), 1, 260, 16); alvo(OBJ.RUINA, Math.round(area * 0.22 * (F === 'cidade' ? 5 : F === 'muralha' ? 2 : 1)), 3, 260, 17);
    /* ferro garantido a uma distância parecida para todos */
    for (let k = 0; k < nr; k++) { const a = Math.atan2(C - S.ini[k][1], C - S.ini[k][0]); for (let t = 0; t < 14; t++) { const aa = a + (t % 2 ? 1 : -1) * t * 0.22, x = (S.ini[k][0] + Math.cos(aa) * 18) | 0, y = (S.ini[k][1] + Math.sin(aa) * 18) | 0; if (livre(x, y) && mancha(x, y, OBJ.FERRO, 4, 480, 2) >= 3) break; } }
    let px = 0; for (let i = 0; i < N * N; i++) { const t = terr[i]; if ((t === TER.FUNDO || t === TER.RASO) && hash2(i, 5, sem) < 0.02 * P.peixe) { obj[i] = OBJ.PEIXE; qtd[i] = 420; px++; } if (S.mapaR.pepitas && t === TER.RASO && hash2(i, 9, sem) < 0.05) { obj[i] = OBJ.PEPITA; qtd[i] = 240; } if (S.mapaR.baleias && t === TER.FUNDO && hash2(i, 11, sem) < 0.0022) { obj[i] = OBJ.BALEIA; qtd[i] = 1500; } }
    S.temMar = px > 6 ? 1 : 0;
  }
  S.temMar = 0; { let c = 0; for (let i = 0; i < N * N; i++) if (terr[i] === TER.FUNDO) c++; if (c > N * 3) S.temMar = 1; }
  S.navSujo = 1; ligarReinos(ini, F === 'ilhas' || (F === 'ilha_central' && false));
}

/* garante que ninguém nasce preso: abre caminho até o centro quando não há ligação por terra */
function ligarReinos(ini, ilhas) {
  const N = S.N; S.ilhas = ilhas ? 1 : 0;
  if (ilhas) { S.ligados = 0; return; }
  const alvo = S.ini[0], n2 = N * N;
  for (let k = 1; k < S.ini.length; k++) for (let vez = 0; vez < 4; vez++) {
    refazNav(); const l = livrePerto(S.ini[k][0], S.ini[k][1] + 3, 0, NEUTRO, 5) || S.ini[k], d = campo(alvo[0], alvo[1], 0, NEUTRO, 0); if (d[idx(l[0], l[1])] < 65535) break;
    /* caminho mais barato, em que mata, água funda e fenda custam caro mas passam */
    const g = new Float32Array(n2).fill(1e9), de = new Int32Array(n2).fill(-1), ini0 = idx(l[0], l[1]); g[ini0] = 0; HL = 0; hpush(0, ini0); let fim = -1;
    while (HL > 0) { const kk = HK[0], i = hpop(); if (kk > g[i]) continue; if (d[i] < 65535) { fim = i; break; } const x = i % N, y = (i / N) | 0; for (let q = 0; q < 8; q += 2) { const X = x + DX8[q], Y = y + DY8[q]; if (X < 2 || Y < 2 || X >= N - 2 || Y >= N - 2) continue; const j = Y * N + X, c = S.nav[j]; if (c === NAV.PREDIO) continue; const v = kk + (c === NAV.BLOQ ? (S.ini.some((p) => dist2(X, Y, p[0], p[1]) < 210) ? 60 : 5) : c === NAV.FUNDO ? 8 : 1) + Math.max(0, Math.abs(S.alt[i] - S.alt[j]) - 1) * 6; if (v < g[j]) { g[j] = v; de[j] = i; hpush(v, j); } } }
    let ant = -1;
    for (let i = fim; i !== -1; i = de[i]) { for (const j of [i, i + 1, i + N, i + N + 1]) { if (S.nav[j] === NAV.PREDIO) continue; if (j !== i && S.obj[j] && S.ini.some((p) => dist2(j % N, (j / N) | 0, p[0], p[1]) < 210)) continue; if (S.obj[j] && S.nav[j] === NAV.BLOQ) { S.obj[j] = 0; S.qtd[j] = 0; } if (S.terr[j] === TER.FUNDO) S.terr[j] = S.mapaR.pontes ? TER.PONTE : TER.RASO; if (S.terr[j] === TER.FENDA || S.terr[j] === TER.LAVA) S.terr[j] = TER.SECO; if (S.alt[j] >= 5) S.alt[j] = 4; if (ant >= 0) S.alt[j] = lim(S.alt[j], ant - 1, ant + 1); if (S.terr[j] === TER.ROCHA && S.alt[j] < 3) S.terr[j] = TER.SECO; } ant = S.alt[i]; }
  }
  refazNav();
  S.terr0.set(S.terr); S.ligados = 1;
}

/* povoa: vilas, raros, relíquias, segredos, animais, poços, muralha antiga, templos, ruínas do passado */
function povoarMapa() {
  const N = S.N, C = N / 2; refazNav();
  const base = campo(S.ini[0][0], S.ini[0][1], S.ilhas ? 1 : 0, NEUTRO, 0);
  const dIni = (x, y) => { let m = 1e9; for (const p of S.ini) m = Math.min(m, Math.hypot(x - p[0], y - p[1])); return m; };
  const lugar = (dmin, tam, f, sep) => { for (let t = 0; t < 400; t++) { const x = 3 + rint(N - 6 - tam), y = 3 + rint(N - 6 - tam); if (dIni(x, y) < dmin - t * 0.02) continue; if (sep && sep.some((q) => Math.hypot(q.x - x, q.y - y) < 14 - t * 0.025)) continue; let ok = 1; for (let a = 0; a < tam && ok; a++) for (let b = 0; b < tam && ok; b++) { const i = idx(x + b, y + a); if (S.nav[i] !== 0 || S.occ[i] || base[i] === 65535 || S.alt[i] !== S.alt[idx(x, y)]) ok = 0; } if (ok && (!f || f(x, y))) return { x, y }; } return null; };
  const todos = [];
  /* recursos raros: de 4 a 7 */
  const P = MAPA[S.cfg.mapa] || MAPAS[0], nr = 4 + rint(4), tipos = P.raros.slice(); const resto = embaralha(Object.keys(RAROS).filter((r) => !tipos.includes(r))); while (tipos.length < nr) tipos.push(resto.pop());
  S.raros = []; for (const t of tipos) { const p = lugar(18, 1, null, todos); if (p) { S.raros.push({ tipo: t, x: p.x, y: p.y, dono: -1, b: 0 }); todos.push(p); } }
  /* vilas: de 3 a 6 */
  S.vilas = []; const nv = 3 + rint(4), nomes = embaralha(CIVS.flatMap((c) => c.cidades.slice(2)).filter(() => rnd() < 0.3));
  for (let v = 0; v < nv; v++) { let p = lugar(S.ilhas ? 13 : 20, S.ilhas ? 3 : 5, null, todos); if (p && !S.ilhas) { p.x++; p.y++; } if (!p) p = lugar(11, 3); if (!p) continue; todos.push(p); const b = novoPredio(NEUTRO, 'vila', p.x, p.y, 1); b.cult = rpick(CIVS).id; S.vilas.push({ b: b.id, nome: nomes[v] || 'Vila do Vau', x: p.x + 1.5, y: p.y + 1.5, dono: -1, op: S.K.map(() => rint(21) - 5), ouro: 150 + rint(150), memoria: [], taxa: 0 }); }
  /* relíquias */
  S.reliquias = []; const nomesR = ['Cálice do Primeiro Rei', 'Máscara da Lua', 'Osso do Gigante', 'Semente Eterna', 'Anel dos Três Mares', 'Tábua Sem Nome', 'Coroa Partida'];
  for (let r = 0; r < 7; r++) { const centro = S.mapaR.ilha_reliquias && r < 4; let p = null; if (centro) for (let t = 0; t < 300 && !p; t++) { const x = C + rfaixa(-N * 0.09, N * 0.09), y = C + rfaixa(-N * 0.09, N * 0.09); if (S.nav[idx(x, y)] === 0) p = { x: x | 0, y: y | 0 }; } if (!p) p = lugar(16, 1, null, todos); if (p) { S.reliquias.push({ id: r, nome: nomesR[r], x: p.x + 0.5, y: p.y + 0.5, em: 'chao', de: 0 }); todos.push(p); } }
  /* segredos */
  S.segredos = []; for (const t of ['caverna', 'tumulo', 'farol_antigo', 'biblioteca_enterrada', 'ponte_submersa']) { const p = lugar(17, 1, null, todos); if (p) { S.segredos.push({ tipo: t, x: p.x + 0.5, y: p.y + 0.5, achado: -1 }); if (t === 'caverna') novaUnidade(NEUTRO, 'urso', p.x + 1.5, p.y + 0.5); } }
  /* animais */
  const area = N * N / 1024, solta = (t, n, dmin) => { for (let g = 0; g < n; g++) { const p = lugar(dmin, 1); if (p) for (let q = 0; q < 3 + rint(3); q++) { const l = livrePerto(p.x + rint(5) - 2, p.y + rint(5) - 2, 0, NEUTRO, 4); if (l) novaUnidade(NEUTRO, t, l[0], l[1]); } } };
  const animal = P.bioma === 'pantanal' || P.bioma === 'amazonia' ? 'capivara' : 'cervo';
  for (const p of S.ini) { for (let q = 0; q < 4; q++) { const l = livrePerto(p[0] - 9 + rint(3), p[1] + 8 + rint(3), 0, NEUTRO, 6); if (l) novaUnidade(NEUTRO, animal, l[0], l[1]); } }
  solta(animal, Math.round(area * 0.32 * P.caca), 16); solta('boi', Math.round(area * 0.14 * P.caca), 14);
  for (let q = 0; q < area * 0.4; q++) { const p = lugar(18, 1); if (p) { novaUnidade(NEUTRO, 'lobo', p.x + 0.5, p.y + 0.5); if (rnd() < 0.5) novaUnidade(NEUTRO, 'lobo', p.x + 1.2, p.y + 0.8); } }
  if (S.mapaR.pocos) { for (const p of S.ini) { const l = livrePerto(p[0] + 5, p[1] - 6, 0, NEUTRO, 6); if (l) novoPredio(NEUTRO, 'poco', l[0] | 0, l[1] | 0, 1); } for (let q = S.ini.length; q < 6; q++) { const p = lugar(16, 1, null, todos); if (p) novoPredio(NEUTRO, 'poco', p.x, p.y, 1); } }
  if (S.mapaR.muralha_antiga) { const vaos = [0.2, 0.5, 0.8]; for (let x = 2; x < N - 2; x++) { const y = Math.round(C + Math.sin(x / 11) * 3), i = idx(x, y); if (vaos.some((v) => Math.abs(x / N - v) < 0.03) || hash2(x, 3, S.seed) < 0.16) continue; if (S.terr[i] !== TER.FUNDO && S.terr[i] !== TER.RASO && dIni(x, y) > 9) { for (const yy of [y, y + (Math.sin((x + 1) / 11) * 3 > Math.sin(x / 11) * 3 ? 1 : 0)]) { const j = idx(x, yy); if (!S.occ[j]) { S.obj[j] = 0; const b = novoPredio(NEUTRO, 'muralha', x, yy, 1); b.hp = b.pv * (0.25 + 0.3 * rnd()); b.antiga = 1; } } } } }
  if (S.mapaR.templos) { S.templosMapa = []; for (let q = 0; q < 5; q++) { const p = lugar(16, 2, null, todos); if (p) { todos.push(p); S.templosMapa.push({ x: p.x + 1, y: p.y + 1, usado: 0 }); S.obj[idx(p.x, p.y)] = OBJ.RUINA; S.qtd[idx(p.x, p.y)] = 200; } } }
  if (S.mapaR.barragens) S.barragens = S.ini.slice(0, 3).map((p, i) => ({ i, cheia: 0 }));
  if (S.mapaR.mare) { S.naufragios = []; const c = []; for (let i = 0; i < N * N; i++) if (S.terr[i] === TER.RASO) c.push(i); for (let q = 0; q < 6 && c.length; q++) S.naufragios.push(rpick(c)); }
  /* Ruínas do Passado: a cidade que o jogador perdeu aqui em outra partida */
  if (S.cfg.passado && S.cfg.passado.partes) { const p = lugar(17, 3, null, todos); if (p) { let q = 0; for (const e of S.cfg.passado.partes) { const x = p.x + e[0], y = p.y + e[1]; if (dentro(x, y) && x > 1 && y > 1 && x < N - 1 && y < N - 1) { const i = idx(x, y); if (S.nav[i] === 0 && !S.occ[i] && !S.obj[i] && q++ < 14) { S.obj[i] = OBJ.RUINA; S.qtd[i] = 160; } } } const l = livrePerto(p.x + 1, p.y + 1, 0, NEUTRO, 5); if (l) { const i = idx(l[0], l[1]); S.obj[i] = OBJ.TESOURO; S.qtd[i] = 400; S.passado = { x: l[0], y: l[1], nome: S.cfg.passado.nome, civ: S.cfg.passado.civ }; } } }
  S.navSujo = 1; ligarReinos(null, S.ilhas);
}
/* confere: ninguém preso e recursos iniciais parecidos */
function confereMapa() {
  refazNav(); const N = S.N, r = { presos: 0, tot: [], dif: 0 };
  for (const p of S.ini) {
    const d = campo(p[0], p[1], 0, NEUTRO, 0); let livres = 0, costa = 0; for (let i = 0; i < N * N; i++) if (d[i] < 65535) { livres++; if (!costa) { const x = i % N, y = (i / N) | 0; for (let q = 0; q < 8; q += 2) { const X = x + DX8[q], Y = y + DY8[q]; if (dentro(X, Y) && S.terr[Y * N + X] === TER.FUNDO) costa = 1; } } }
    const alcanca = S.ini.every((q) => { const l = livrePerto(q[0], q[1] + 3, 0, NEUTRO, 4); return l && d[idx(l[0], l[1])] < 65535; }); if (livres < 350 || (!alcanca && !costa)) r.presos++;
    let v = 0; for (let y = -14; y <= 14; y++) for (let x = -14; x <= 14; x++) if (x * x + y * y <= 196 && dentro(p[0] + x, p[1] + y)) { const i = idx(p[0] + x, p[1] + y); if (S.obj[i] && S.obj[i] <= 9) v += S.qtd[i]; } r.tot.push(v);
  }
  const mx = Math.max(...r.tot), mn = Math.min(...r.tot); r.dif = (mx - mn) / mx; return r;
}
