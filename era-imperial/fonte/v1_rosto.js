/* ===== Rosto realista calculado por pixel: relevo, poros, luz difusa por canal, brilho, sombra e olhos =====
   Coordenadas do rosto: origem entre os olhos, 1 = metade da largura da cabeça, y para baixo. */
const Rosto = (() => {
  const TX = 256, TM = TX - 1; let texPoro = null, texVinco = null, texRuido = null, texLargo = null;
  const hs = (x, y, s) => hash2(x, y, s);
  /* texturas repetíveis, calculadas uma vez */
  function texturas() {
    if (texPoro) return;
    texPoro = new Float32Array(TX * TX); texVinco = new Float32Array(TX * TX); texRuido = new Float32Array(TX * TX); texLargo = new Float32Array(TX * TX);
    const n = 52, cs = TX / n; const P = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) P.push([(i + 0.15 + 0.7 * hs(i, j, 1)) * cs, (j + 0.15 + 0.7 * hs(i, j, 2)) * cs, 0.45 + 0.55 * hs(i, j, 3)]);
    for (let y = 0; y < TX; y++) for (let x = 0; x < TX; x++) {
      const ci = Math.floor(x / cs), cj = Math.floor(y / cs); let d1 = 1e9, d2 = 1e9, f = 1;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const i = (ci + a + n) % n, j = (cj + b + n) % n, p = P[j * n + i]; let dx = Math.abs(p[0] - x), dy = Math.abs(p[1] - y); if (dx > TX / 2) dx = TX - dx; if (dy > TX / 2) dy = TX - dy; const d = Math.sqrt(dx * dx + dy * dy); if (d < d1) { d2 = d1; d1 = d; f = p[2]; } else if (d < d2) d2 = d; }
      const u = d1 / (cs * 0.30 * (0.7 + f * 0.6)); texPoro[y * TX + x] = -f * Math.exp(-u * u); /* furo do poro */
      const e = (d2 - d1) / cs; texVinco[y * TX + x] = -Math.exp(-e * e * 38); /* linhas finas entre os poros */
    }
    const per = (x, y, q, s) => { const g = TX / q, xi = Math.floor(x / g), yi = Math.floor(y / g); let u = x / g - xi, v = y / g - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const h = (a, b) => hs((a + q) % q, (b + q) % q, s); return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v; };
    for (let y = 0; y < TX; y++) for (let x = 0; x < TX; x++) { texRuido[y * TX + x] = per(x, y, 64, 5) * 0.5 + per(x, y, 128, 6) * 0.5 - 0.5; texLargo[y * TX + x] = per(x, y, 6, 7) * 0.55 + per(x, y, 14, 8) * 0.3 + per(x, y, 30, 9) * 0.15 - 0.5; }
  }
  const am = (t, u, v) => { const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, a = t[(y & TM) * TX + (x & TM)], b = t[(y & TM) * TX + ((x + 1) & TM)], c = t[((y + 1) & TM) * TX + (x & TM)], d = t[((y + 1) & TM) * TX + ((x + 1) & TM)]; return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy; };
  const ss = (a, b, x) => { const t = lim((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const G = (x, y, cx, cy, sx, sy) => { const a = (x - cx) / sx, b = (y - cy) / sy, q = a * a + b * b; return q > 9 ? 0 : Math.exp(-q); };
  /* curva suave por pontos */
  function curva(p) { return (y) => { if (y <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (y <= p[i][0]) { const p0 = p[Math.max(0, i - 2)], p1 = p[i - 1], p2 = p[i], p3 = p[Math.min(p.length - 1, i + 1)], t = (y - p1[0]) / (p2[0] - p1[0]), m1 = (p2[1] - p0[1]) / Math.max(0.01, p2[0] - p0[0]) * (p2[0] - p1[0]), m2 = (p3[1] - p1[1]) / Math.max(0.01, p3[0] - p1[0]) * (p2[0] - p1[0]); const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2[1] + (t3 - t2) * m2; } return p[p.length - 1][1]; }; }
  const seg2 = (x, y, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, t = lim(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy), 0, 1); return Math.hypot(x - ax - vx * t, y - ay - vy * t); };
  const lin = (c) => Math.pow(c / 255, 2.2);

  /* s: especificação; W,H: tamanho; U: pixels por unidade; cx,cy: posição da origem */
  function pintar(s, W, H, U, cx, cy, ex) {
    texturas(); ex = ex || {};
    const f = s.g === 'f', id = s.idade, larg = s.larg || 1, mand = s.mandibula || (f ? 0.86 : 1), nz = Object.assign({ l: 1, p: 1, c: 1 }, s.nariz), ol = Object.assign({ a: 1, t: 0.04, e: 0, s: 1 }, s.olhos), lb = Object.assign({ e: 1, l: 1 }, s.labios), giro = s.giro === undefined ? 0.1 : s.giro;
    const sorriso = ex.sorriso || 0, bravo = ex.bravo || 0, pisca = ex.pisca || 0, magro = s.magro === undefined ? 0.4 : s.magro, forte = s.testa === undefined ? (f ? 0.3 : 1) : s.testa;
    const wF = curva([[-1.46, 0.0], [-1.43, 0.27], [-1.32, 0.54], [-1.1, 0.79], [-0.75, 0.94], [-0.35, 0.985], [0.1, 0.97], [0.45, 0.94 - magro * 0.02], [0.8, 0.84 * (0.55 + 0.45 * mand)], [1.08, 0.715 * (0.4 + 0.6 * mand)], [1.28, 0.555 * (0.42 + 0.58 * mand)], [1.40, 0.40 * (0.5 + 0.5 * mand)], [1.465, 0.24 * (0.6 + 0.4 * mand)], [1.495, 0.0]].map((p) => [p[0], p[1] * larg]));
    const wN = f ? 0.5 : 0.64 * (0.7 + 0.3 * mand), hw = 0.205 * ol.s, exx = 0.425, ab = 0.094 * ol.a * (1 - pisca * 0.97) * (1 - bravo * 0.16) * (1 - sorriso * 0.13), queixo = s.queixo || 1;
    const lw = 0.335 * lb.l * (1 + sorriso * 0.14), ly = 0.93, bocaY = (x) => { const u = x / lw; return ly + 0.013 * Math.exp(-u * u * 26) - 0.009 * Math.exp(-Math.pow((Math.abs(u) - 0.42) / 0.26, 2)) + (-0.012 - sorriso * 0.085 + bravo * 0.045) * u * u; };
    const S2 = 2, gw = Math.ceil(W / S2) + 2, gh = Math.ceil(H / S2) + 2, Z = new Float32Array(gw * gh), M = new Uint8Array(gw * gh), FX = new Float32Array(gw * gh);
    /* --- relevo em meia resolução --- */
    for (let j = 0; j < gh; j++) { const y = (j * S2 - cy) / U, w = wF(y); for (let i = 0; i < gw; i++) {
      const X = (i * S2 - cx) / U, q = j * gw + i, dn = w > 0.001 && Math.abs(X) < w, r = dn ? X / Math.max(w, 0.62) : 9, tp = y > 1.02 ? (y - 1.02) / 0.50 : y < -0.85 ? (-0.85 - y) / 0.64 : 0; let z, m = 0, x = X;
      if (Math.abs(r) < 1) {
        const bojo = Math.sqrt(Math.max(0, 1 - r * r)); x = X - giro * bojo * (1 + 0.25 * bojo); const ax = Math.abs(x), sd = x < 0 ? -1 : 1; m = 1;
        const fy = y < -0.35 ? 1 - Math.pow((y + 0.35) / 1.18, 2) * 0.62 : 1 - Math.pow((y + 0.35) / 1.95, 2) * 0.30; z = Math.pow(1 - Math.pow(Math.abs(r), 2.35), 0.56) * 0.98 * Math.sqrt(Math.max(0.03, fy)) * Math.sqrt(Math.max(0.05, 1 - tp * tp * (y > 0 ? 0.62 : 0.8)));
        z += 0.050 * forte * G(ax, y, 0.37, -0.215 + bravo * 0.03, 0.23, 0.085) + 0.02 * forte * G(x, y, 0, -0.17, 0.15, 0.09) + 0.03 * G(x, y, 0, -0.72, 0.5, 0.3); /* testa */
        z -= 0.115 * G(ax, y, 0.40, -0.015, 0.235, 0.125) + 0.085 * G(ax, y, 0.175, -0.02, 0.075, 0.13); /* órbita */
        z += 0.078 * G(ax, y, exx, 0.0, 0.185, 0.105); /* globo sob as pálpebras */
        z -= 0.016 * (0.3 + id) * G(ax, y, 0.36, 0.17, 0.16, 0.04) - 0.018 * (id * 1.2) * G(ax, y, 0.38, 0.125, 0.14, 0.035); /* olheira */
        z += 0.062 * G(ax, y, 0.60, 0.36, 0.22, 0.17) + (sorriso * 0.045 + (f ? 0.02 : 0)) * G(ax, y, 0.47, 0.52, 0.17, 0.15) - 0.075 * magro * G(ax, y, 0.60, 0.84, 0.18, 0.21); /* maçã e face */
        z -= 0.05 * G(ax, y, 0.88, -0.32, 0.17, 0.3);
        /* nariz */
        const ny = lim((y + 0.16) / 0.72, 0, 1), base = 1 - ss(0.585, 0.70, y), sg = (0.082 + 0.045 * ny) * (0.75 + 0.25 * nz.l), pr = (0.045 + 0.05 * nz.c + 0.245 * nz.p * Math.pow(ny, 1.18) + (s.nariz && s.nariz.g || 0) * 0.05 * Math.exp(-Math.pow((ny - 0.42) / 0.2, 2)));
        z += pr * base * ss(-0.30, -0.02, y) * Math.exp(-Math.pow(ax / sg, 2) * 0.62) + 0.115 * nz.p * G(x, y, 0, 0.515, 0.125 * (0.6 + 0.4 * nz.l), 0.105) + 0.125 * G(ax, y, 0.163 * nz.l, 0.560, 0.074 * (0.7 + 0.3 * nz.l), 0.078) - 0.030 * G(ax, y, 0.105 * nz.l, 0.50, 0.030, 0.05) - 0.030 * G(ax, y, 0.262 * nz.l, 0.550, 0.035, 0.08);
        z -= 0.15 * G(ax, y, 0.080 * nz.l, 0.645, 0.044 * nz.l, 0.021);
        /* boca */
        const by = bocaY(x), dy = y - by, u = x / lw, eL = Math.sqrt(Math.max(0, 1 - Math.min(1, u * u))), alto = 0.076 * lb.e * Math.pow(eL, 0.8), baixo = 0.105 * lb.e * Math.pow(eL, 0.62);
        z += 0.066 * G(x, y, 0, 0.94, 0.36, 0.25) - 0.016 * G(x, y, 0, 0.765, 0.030, 0.075) + 0.008 * G(ax, y, 0.058, 0.775, 0.022, 0.08);
        if (Math.abs(u) < 1) { if (dy < 0) { const t = lim(-dy / alto, 0, 1.4); z += 0.045 * lb.e * eL * Math.sin(Math.min(1, t) * Math.PI) * 0.9 + (t < 1 ? 0.012 : 0) * eL; } else { const t = lim(dy / baixo, 0, 1.4); z += 0.062 * lb.e * eL * Math.sin(Math.min(1, t) * Math.PI); } z -= 0.040 * Math.exp(-Math.pow(dy / 0.013, 2)) * ss(1.05, 0.85, Math.abs(u)); }
        z -= 0.028 * G(ax, y, lw + 0.035, bocaY(lw) + 0.005, 0.045, 0.05);
        z += 0.075 * queixo * G(x, y, 0, 1.285, f ? 0.17 : 0.21, 0.115) - 0.036 * G(x, y, 0, 1.115, 0.2, 0.045) - (s.covinha ? 0.02 : 0) * G(x, y, 0, 1.30, 0.018, 0.05);
        /* sulcos que a idade marca */
        const sulco = (0.002 + id * 0.020 + sorriso * 0.024) * ss(0.52, 0.66, y), dN = Math.min(seg2(ax, y, 0.225 * nz.l, 0.55, 0.345, 0.74), seg2(ax, y, 0.345, 0.74, 0.43, 0.97)); z -= sulco * Math.exp(-Math.pow(dN / 0.036, 2)); z += sulco * 0.8 * Math.exp(-Math.pow((dN - 0.075) / 0.05, 2)) * (ax > 0.3 ? 1 : 0.3);
        if (id > 0.25) { const k = (id - 0.25) * 1.33; z -= 0.0085 * k * Math.pow(Math.max(0, Math.sin((y + 0.02 * Math.sin(x * 5) + 0.5) * 44)), 6) * ss(-0.92, -0.72, y) * ss(-0.30, -0.42, y) * ss(0.85, 0.4, ax); const px = ax - 0.655, py = y - 0.02, an = Math.atan2(py, px), rr = Math.hypot(px, py); z -= 0.008 * k * Math.pow(Math.max(0, Math.cos(an * 9)), 5) * ss(0.0, 0.05, rr) * ss(0.24, 0.09, rr) * (Math.abs(an) < 1 ? 1 : 0); }
        z -= (0.001 + bravo * 0.028 + id * 0.008) * G(ax, y, 0.066, -0.215, 0.020, 0.075);
        if (s.cicatriz) { const c = s.cicatriz, d = seg2(x, y, c[0], c[1], c[2], c[3]); z -= 0.022 * Math.exp(-Math.pow(d / 0.016, 2)) - 0.012 * Math.exp(-Math.pow((d - 0.03) / 0.014, 2)); }
        void sd;
      } else {
        /* orelha */
        const sx = X < 0 ? -1 : 1, ox = Math.abs(X) - (0.995 * larg) - (sx * giro > 0 ? -0.03 : 0.012), oy = y - 0.20 + ox * 0.35, er = Math.hypot(ox / 0.125, oy / (oy < 0 ? 0.27 : 0.33));
        if (!s.semOrelha && er < 1 && ox > -0.1) { m = 2; const an = er; z = 0.10 + 0.17 * Math.sqrt(1 - er * er * 0.9) - 0.11 * G(an, 0, 0.55, 0, 0.17, 1) * (oy < 0.2 ? 1 : 0.2) + 0.03 * G(ox, oy, -0.02, -0.02, 0.03, 0.09); x = X; }
        else if (y > 0.62 && Math.abs(X) < wN + ss(1.75, 2.5, y) * 1.35) { m = 3; const wn = wN + ss(1.75, 2.5, y) * 1.35, r2 = X / wn; z = -0.28 + 0.44 * Math.sqrt(1 - r2 * r2) + 0.045 * Math.exp(-Math.pow((Math.abs(X) - (0.10 + (1.95 - y) * 0.30)) / 0.075, 2)) * ss(2.15, 1.7, y) + (f ? 0.008 : 0.055) * G(X, y, giro * 0.3, 1.72, 0.10, 0.10) - 0.05 * G(X, y, 0, 2.06, 0.11, 0.09) + 0.05 * Math.exp(-Math.pow((y - 2.10 - Math.abs(X) * 0.10) / 0.055, 2)) * ss(0.1, 0.24, Math.abs(X)); x = X; }
        else z = -1.6;
      }
      Z[q] = z; M[q] = m; FX[q] = x;
    } }
    /* --- inclinação que respeita a máscara: a borda do rosto não contamina o pescoço --- */
    let GX = new Float32Array(gw * gh), GY = new Float32Array(gw * gh); const kg = U / S2;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const q = j * gw + i, m = M[q]; if (!m) continue; const e = i > 0 && M[q - 1] === m ? q - 1 : q, d = i < gw - 1 && M[q + 1] === m ? q + 1 : q, c = j > 0 && M[q - gw] === m ? q - gw : q, b = j < gh - 1 && M[q + gw] === m ? q + gw : q; GX[q] = d > e ? lim((Z[d] - Z[e]) * kg / (d - e), -2.6, 2.6) : 0; GY[q] = b > c ? lim((Z[b] - Z[c]) * kg / ((b - c) / gw), -2.6, 2.6) : 0; }
    const M0 = M.slice(); for (let v = 0; v < 3; v++) { const A = M.slice(); for (let j = 1; j < gh - 1; j++) for (let i = 1; i < gw - 1; i++) { const q = j * gw + i; if (A[q]) continue; for (const o of [q - 1, q + 1, q - gw, q + gw]) if (A[o]) { M[q] = A[o]; GX[q] = GX[o]; GY[q] = GY[o]; Z[q] = Z[o] - 0.02; FX[q] = FX[o] + (o === q - 1 ? S2 / U : o === q + 1 ? -S2 / U : 0); break; } } }
    /* --- relevo borrado: cavidades escurecem --- */
    const bl = (src, r) => { const t = new Float32Array(src.length), o = new Float32Array(src.length); for (let j = 0; j < gh; j++) { let a = 0; for (let i = -r; i <= r; i++) a += src[j * gw + lim(i, 0, gw - 1)]; for (let i = 0; i < gw; i++) { t[j * gw + i] = a / (2 * r + 1); a += src[j * gw + Math.min(gw - 1, i + r + 1)] - src[j * gw + Math.max(0, i - r)]; } } for (let i = 0; i < gw; i++) { let a = 0; for (let j = -r; j <= r; j++) a += t[lim(j, 0, gh - 1) * gw + i]; for (let j = 0; j < gh; j++) { o[j * gw + i] = a / (2 * r + 1); a += t[Math.min(gh - 1, j + r + 1) * gw + i] - t[Math.max(0, j - r) * gw + i]; } } return o; };
    const Zc = Float32Array.from(Z, (v, i) => M0[i] ? v : v < -1 ? -0.3 : v), Zb = bl(bl(Zc, Math.round(0.07 * U / S2)), Math.round(0.07 * U / S2)), rS = Math.max(1, Math.round(0.016 * U / S2)), SX = bl(GX, rS), SY = bl(GY, rS);
    /* --- sombra própria: marcha pelo relevo em direção à luz --- */
    const L1 = [-0.50, -0.56, 0.66], sombra = new Float32Array(gw * gh).fill(1), esc = U / S2;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const q = j * gw + i; if (!M[q]) continue; const z0 = Z[q] + 0.012; let oc = 0; for (let k = 1; k <= 16; k++) { const d = k * 0.042 * (1 + k * 0.05), a = Math.round(i + L1[0] / L1[2] * d * esc * 0.9), b = Math.round(j + L1[1] / L1[2] * d * esc * 0.9); if (a < 0 || b < 0 || a >= gw || b >= gh) break; const dz = Z[b * gw + a] - (z0 + d * 0.9); if (dz > 0) oc = Math.max(oc, Math.min(1, dz / 0.055)); } sombra[q] = 1 - oc * 0.82; }
    const Sm = bl(sombra, Math.max(1, Math.round(0.022 * U / S2)));
    const mp = (A, i, j) => { const x = i / S2, y = j / S2, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, q = b * gw + a; return (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + gw] * (1 - u) + A[q + gw + 1] * u) * v; };
    /* --- cor por pixel --- */
    const pl = s.pele.map(lin), lum = pl[0] * 0.3 + pl[1] * 0.55 + pl[2] * 0.15, esc2 = 1 - ss(0.05, 0.42, lum), lab = (s.corLabio || [pl[0] * 255 ** 0 * 1, 0, 0]) && (s.corLabio ? s.corLabio.map(lin) : [pl[0] * 0.74 + 0.02, pl[1] * 0.50 + 0.008, pl[2] * 0.56 + 0.012]), iris = s.olho.map(lin), rimC = (s.contra || [255, 190, 130]).map(lin);
    const barbaS = s.sombraBarba || 0, cab = s.cabelo.map(lin), sard = s.sardas || 0, semente = (s.semente || 1) % 97, img = new ImageData(W, H), D = img.data;
    const L2 = [0.72, -0.12, 0.45], L3 = [0.86, -0.18, -0.42], nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }, l1 = nrm(L1), l2 = nrm(L2), l3 = nrm(L3), h1 = nrm([l1[0], l1[1], l1[2] + 1]), h2 = nrm([l2[0], l2[1], l2[2] + 1]);
    const ex0 = 1 - 0.34 * ss(0.22, 0.62, lum) + 0.45 * esc2, K1 = [2.75 * ex0, 2.52 * ex0, 2.24 * ex0], K2 = [0.34, 0.42, 0.56], AM = [0.20, 0.22, 0.27], ep = 1 / U;
    const poroEsc = 256 / 1.75; /* 52 poros por 1,75 unidade: ~30 por metade de rosto */
    const tabW = new Float32Array(H * 2); for (let q = 0; q < H * 2; q++) tabW[q] = wF((q * 0.5 + 0.25 - cy) / U);
    const olhos = [];
    for (const sd of [-1, 1]) { /* centro do olho na tela, já com o giro */
      let X = sd * exx; for (let k = 0; k < 6; k++) { const w = wF(0.001), r = X / w, b = Math.sqrt(Math.max(0, 1 - r * r)); X = sd * exx + giro * b * (1 + 0.25 * b); } olhos.push([X, sd]);
    }
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const X = (px - cx) / U, y = (py - cy) / U, gi = (py >> 1) * gw + (px >> 1); let m = M[gi], a = 1;
      if (!m && !M[gi + 1] && !M[gi + gw] && !M[gi + gw + 1]) continue;
      a = 0; for (let v = 0; v < 2; v++) { const yy = tabW[py * 2 + v], hy = (py + v * 0.5 + 0.25 - cy) / U; for (let u = 0; u < 2; u++) { const XX = (px + u * 0.5 + 0.25 - cx) / U; if (Math.abs(XX) < yy) a += 0.25; else if (hy > 0.62 && Math.abs(XX) < wN + ss(1.75, 2.5, hy) * 1.35) a += 0.25; else if (!s.semOrelha) { const sx2 = XX < 0 ? -1 : 1, ox = Math.abs(XX) - 0.995 * larg - (sx2 * giro > 0 ? -0.03 : 0.012), oy = hy - 0.20 + ox * 0.35; if (ox > -0.1 && Math.hypot(ox / 0.125, oy / (oy < 0 ? 0.27 : 0.33)) < 1) a += 0.25; } } } if (!a) continue; if (!m) m = M[gi + 1] || M[gi + gw] || M[gi + gw + 1];
      const x = m === 1 ? (M[gi] === 1 ? FX[gi] + ((px & 1) * 0.5) * (M[gi + 1] === 1 ? FX[gi + 1] - FX[gi] : 0) : X) : X, ax = Math.abs(x);
      const gx = mp(GX, px, py), gy = mp(GY, px, py);
      const sxg = mp(SX, px, py), syg = mp(SY, px, py);
      /* poros: mais fundos no nariz, na maçã do rosto e na testa */
      const nariz = m === 1 ? G(x, y, 0, 0.42, 0.24, 0.30) : 0, maca = m === 1 ? G(ax, y, 0.42, 0.42, 0.27, 0.27) : 0, zonaT = m === 1 ? G(x, y, 0, -0.62, 0.55, 0.32) : 0, queix = m === 1 ? G(x, y, 0, 1.25, 0.3, 0.2) : 0;
      const pf = (0.50 + nariz * 0.95 + maca * 0.72 + zonaT * 0.42 + queix * 0.5) * (m === 1 ? 1 : 0.5) * (s.poros === undefined ? 1 : s.poros), u0 = x * poroEsc + semente * 13, v0 = y * poroEsc + semente * 29, u1 = x * poroEsc * 1.9 + 71, v1 = y * poroEsc * 1.9 + 19;
      const micro = (u, v) => am(texPoro, u, v) * 1.0 + am(texVinco, u, v) * 0.34; const e0 = 0.75, hp = micro(u0, v0), fino = am(texPoro, u1, v1);
      const dpx = (micro(u0 + e0, v0) - micro(u0 - e0, v0)) * 0.34 * pf + (am(texRuido, u1 + 1, v1) - am(texRuido, u1 - 1, v1)) * 0.10, dpy = (micro(u0, v0 + e0) - micro(u0, v0 - e0)) * 0.34 * pf + (am(texRuido, u1, v1 + 1) - am(texRuido, u1, v1 - 1)) * 0.10;
      const NN = (p, q) => { const l = 1 / Math.sqrt(p * p + q * q + 1); return [-p * l, -q * l, l]; };
      const ns = NN(sxg * 0.9, syg * 0.9), nm = NN(gx + dpx * 0.55, gy + dpy * 0.55), nd = NN(gx + dpx, gy + dpy);
      const ao = lim(1 - Math.max(0, mp(Zb, px, py) - mp(Zc, px, py)) * 4.6 - (m === 2 ? 0.35 * ss(1.05 * larg, 0.98 * larg, Math.abs(X)) : 0), 0.25, 1.12), sh = mp(Sm, px, py) * (m === 3 ? 0.42 + 0.58 * ss(1.35, 2.35, y) : 1) * (m === 2 ? 0.8 : 1);
      /* pigmento: melanina, sangue, manchas */
      const lg = am(texLargo, x * 60 + semente * 7, y * 60 + 40), md = am(texLargo, x * 150 + 90, y * 150 + semente), fn = am(texRuido, x * 210, y * 210);
      let sang = 0.10 * nariz + 0.17 * G(x, y, 0, 0.55, 0.17, 0.12) + 0.15 * maca + (m === 2 ? 0.12 : 0) + 0.05 * queix + lg * 0.16 + md * 0.08, esco = 1 + lg * 0.10 + md * 0.09 + fn * 0.05; sang *= 1 - esc2 * 0.45;
      if (m === 1) { esco -= 0.12 * G(ax, y, 0.40, 0.15, 0.19, 0.07) * (0.5 + id) + 0.10 * G(ax, y, 0.20, 0.03, 0.09, 0.1) + 0.06 * G(ax, y, 0.40, -0.07, 0.2, 0.06); }
      esco += hp * 0.13 * pf; /* fundo do poro mais escuro */
      let c = [pl[0] * esco * (1 + sang * 0.42), pl[1] * esco * (1 - sang * 0.52), pl[2] * esco * (1 - sang * 0.46)];
      if (sard && m === 1) { const sp = am(texPoro, u0 * 0.62 + 33, v0 * 0.62 + 71), k = sard * ss(-0.35, -0.75, sp) * (0.25 + maca + nariz * 0.8) * ss(-0.1, 0.25, am(texLargo, x * 120, y * 120 + 5) + 0.12); c = [c[0] * (1 - 0.32 * k), c[1] * (1 - 0.50 * k), c[2] * (1 - 0.58 * k)]; }
      if (id > 0.5 && m === 1) { const k = (id - 0.5) * 1.5 * ss(0.18, 0.34, am(texLargo, x * 330 + 11, y * 330 + 57)) * ss(-0.05, 0.2, am(texLargo, x * 60 + 91, y * 60 + 17) + 0.05); c = [c[0] * (1 - 0.22 * k), c[1] * (1 - 0.30 * k), c[2] * (1 - 0.34 * k)]; }
      if (barbaS && m === 1) { const bz = Math.max(ss(0.72, 1.0, y) * ss(0.1, 0.4, ax + (y - 0.7) * 0.9), G(x, y, 0, 0.77, 0.26, 0.07), ss(1.02, 1.12, y)) * ss(0.62, 0.8, y + ax * 0.12), po = 0.55 + 0.9 * Math.max(0, -am(texPoro, u1 * 1.2, v1 * 1.2)), k = barbaS * bz * po * 0.5; for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - k) + cab[q] * 0.6 * k; }
      let brilho = 0.42 + 0.55 * nariz + 0.40 * zonaT + 0.24 * maca + 0.18 * queix, rug = 26, umido = 0;
      if (s.pintura && m === 1) { const p2 = s.pintura(x, y, ax); if (p2 && p2[3] > 0) { const k = p2[3] * (0.90 + 0.35 * hp + fn * 0.3); for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - k) + lin(p2[q]) * k; brilho *= 1 - 0.35 * k; } }
      /* lábios */
      if (m === 1 && ax < lw * 1.02) { const by = bocaY(x), dy = y - by, u = x / lw, eL = Math.sqrt(Math.max(0, 1 - u * u)), alto = 0.076 * lb.e * Math.pow(eL, 0.8) * (1 - 0.16 * Math.exp(-Math.pow(x / 0.045, 2))), baixo = 0.105 * lb.e * Math.pow(eL, 0.62), d = dy < 0 ? -dy / (alto + 1e-4) : dy / (baixo + 1e-4), k = ss(1.10, 0.84, d) * (s.batom ? 1 : 0.88); if (k > 0) { const ris = am(texRuido, x * 640, y * 90) * 0.26 + am(texVinco, x * 300, y * 110) * 0.14, l0 = s.batom ? s.batom.map(lin) : lab; for (let q = 0; q < 3; q++) c[q] = c[q] * (1 - k) + l0[q] * (1 + ris + (dy < 0 ? -0.14 : 0.05)) * k; brilho = brilho * (1 - k) + (s.batom ? 1.15 : 0.8) * k; rug = 26 + 20 * k; umido = 0; } const fd = Math.exp(-Math.pow(dy / 0.0105, 2)) * ss(1.03, 0.9, Math.abs(u)); for (let q = 0; q < 3; q++) c[q] *= 1 - 0.78 * fd; brilho *= 1 - fd; }
      if (m === 1) { const nr = G(ax, y, 0.080 * nz.l, 0.648, 0.040 * nz.l, 0.019); for (let q = 0; q < 3; q++) c[q] *= 1 - 0.86 * Math.min(1, nr * 1.25); brilho *= 1 - nr; }
      /* luz */
      const w1 = [0.40, 0.17, 0.09].map((v) => v * (1 - esc2 * 0.35)), nx = [ns, nm, nd], o = [0, 0, 0];
      for (let q = 0; q < 3; q++) { const n = nx[q], w = w1[q]; const d1 = Math.max(0, (n[0] * l1[0] + n[1] * l1[1] + n[2] * l1[2] + w) / (1 + w)), d2 = Math.max(0, (n[0] * l2[0] + n[1] * l2[1] + n[2] * l2[2] + w) / (1 + w)), hem = 0.72 - 0.34 * n[1], sq = q === 0 ? Math.pow(sh, 0.62) : q === 1 ? sh : Math.pow(sh, 1.12); o[q] = c[q] * (K1[q] * d1 * sq + K2[q] * d2 * (0.5 + 0.5 * ao) + AM[q] * hem * ao * (q === 0 ? 1.12 : 1)) * (0.62 + 0.38 * ao); }
      const fr = 0.035 + 0.55 * Math.pow(1 - Math.max(0, nd[2]), 4), sp = (n, h, p) => Math.pow(Math.max(0, n[0] * h[0] + n[1] * h[1] + n[2] * h[2]), p), cav = lim(1 + hp * 1.15 * pf + fino * 0.35, 0.05, 1.1);
      const e1 = (sp(nd, h1, rug) * 0.62 + sp(nd, h1, rug * 4.5) * 0.85) * brilho * sh * cav * (0.5 + 0.12 * esc2) * (0.7 + fr), e2 = (sp(nd, h2, rug * 0.8) * 0.20) * brilho * cav * 0.4, rim = Math.pow(1 - Math.max(0, ns[2]), 2.6) * Math.max(0, ns[0] * l3[0] + ns[1] * l3[1] + 0.15) * (m === 3 ? 0.35 : 1) * 1.05;
      o[0] += e1 * 1.0 + e2 * 0.7 + rim * rimC[0] * 0.8; o[1] += e1 * 0.95 + e2 * 0.85 + rim * rimC[1] * 0.8; o[2] += e1 * 0.88 + e2 + rim * rimC[2] * 0.8;
      /* olho: esclera, íris com fibras, pupila, reflexo, sombra da pálpebra, vinco */
      if (m === 1 && y > -0.34 && y < 0.24) {
        const E0 = x < 0 ? olhos[0] : olhos[1], sd = E0[1], u = (ax - exx) / hw, au = Math.abs(u), til = -ol.t * u * 0.5, yy = y - til;
        const forma = Math.pow(Math.max(0, 1 - Math.pow(au, 2.1)), 0.72), fimI = u < 0 ? 1 - 0.0 : 1, sup = -ab * 1.12 * forma * (1 + 0.10 * (u < 0 ? -u : u * 0.6)) * fimI, inf = ab * 0.62 * Math.pow(Math.max(0, 1 - Math.pow(au, 2.6)), 0.8);
        const pele1 = 1.4 / U, inS = ss(-pele1, pele1, yy - sup), inI = ss(-pele1, pele1, inf - yy), inn = au < 1 ? inS * inI : 0;
        /* vinco da pálpebra e pálpebra */
        const vinco = sup - 0.050 * (1 - ol.e * 0.75) - 0.012 * (1 - au) - 0.012, dv = yy - vinco; if (au < 1.28) { const k = Math.exp(-Math.pow(dv / 0.0095, 2)) * ss(1.28, 0.9, au) * (0.60 - ol.e * 0.42) * (1 - pisca * 0.6); for (let q = 0; q < 3; q++) o[q] *= 1 - k * (q === 0 ? 0.75 : 0.95); if (yy < sup && dv > 0) { const g = 1.05 - 0.02 * id; for (let q = 0; q < 3; q++) o[q] *= g; } }
        if (ol.e > 0.3 && u < -0.55) { const d = seg2(ax, yy, exx - hw * 0.85, sup - 0.03, exx - hw * 1.08, 0.035); const k = Math.exp(-Math.pow(d / 0.010, 2)) * 0.45 * ol.e; for (let q = 0; q < 3; q++) o[q] *= 1 - k; }
        if (inn > 0.001) {
          const olharX = (ex.olharX || 0) + 0.0, gxx = (ax - exx) * sd - olharX - giro * 0.10, gyy = yy + 0.010 - (ex.olharY || 0), ri = 0.098, r = Math.hypot(gxx, gyy), an = Math.atan2(gyy, gxx), bola = Math.hypot((ax - exx) / 0.235, yy / 0.235), nzz = Math.sqrt(Math.max(0.05, 1 - bola * bola));
          let e = [0.44, 0.395, 0.36]; const vei = Math.max(0, am(texVinco, ax * 260 + 9, yy * 120) * -1 - 0.35) * 0.28 * ss(0.3, 1, au); e = [e[0] * (1 - vei * 0.15), e[1] * (1 - vei * 0.65), e[2] * (1 - vei * 0.65)]; const rosa = ss(0.72, 1.0, u < 0 ? -u : 0) * 0.75; e = [e[0] * (1 - rosa * 0.10), e[1] * (1 - rosa * 0.52), e[2] * (1 - rosa * 0.50)];
          const kI = ss(ri + 0.010, ri - 0.006, r); if (kI > 0) { const rn = r / ri, fib = 0.62 + 0.55 * am(texRuido, an * 60, rn * 16 + 40) + 0.45 * am(texRuido, an * 130 + 7, rn * 7) + 0.30 * ss(0.62, 0.35, rn); const borda = 1 - 0.80 * ss(0.76, 1.0, rn), luzI = 1 + 1.05 * Math.max(0, gyy / ri) * (1 - rn * 0.2) + 0.25 * Math.max(0, gxx / ri), pup = ss(0.37, 0.44, rn); for (let q = 0; q < 3; q++) e[q] = e[q] * (1 - kI) + iris[q] * 1.75 * fib * borda * luzI * pup * kI; }
          const sLid = 0.26 + 0.74 * ss(0.0, 0.075, yy - sup), lz = (0.35 + 0.85 * Math.max(0, nzz * 0.8 - (ax - exx) * sd * 0.9)) * sLid; const t = [e[0] * lz * 1.28, e[1] * lz * 1.25, e[2] * lz * 1.24];
          const rx = gxx + 0.030, ry = gyy + 0.036, q1 = ss(0.026, 0.013, Math.max(Math.abs(rx) * 1.05, Math.abs(ry))) * (Math.abs(rx) < 0.0022 || Math.abs(ry - 0.002) < 0.0020 ? 0.35 : 1), q2 = ss(0.013, 0.004, Math.hypot(gxx - 0.034, gyy - 0.040)) * 0.35, linhaA = Math.exp(-Math.pow((inf - yy - 0.006) / 0.006, 2)) * 0.45 * ss(1, 0.7, au); for (let q = 0; q < 3; q++) t[q] += (q1 * 2.6 + q2 + linhaA * 0.5) * (0.4 + 0.6 * sLid);
          for (let q = 0; q < 3; q++) o[q] = o[q] * (1 - inn) + t[q] * inn;
        }
        /* raiz dos cílios */
        if (au < 1.06) { const kc = Math.exp(-Math.pow((yy - sup + 0.004) / (0.0085 + (f ? 0.004 : 0)), 2)) * ss(1.06, 0.92, au) * (f ? 0.94 : 0.80), kb = Math.exp(-Math.pow((yy - inf - 0.002) / 0.0058, 2)) * ss(1.0, 0.8, au) * 0.38; for (let q = 0; q < 3; q++) o[q] = o[q] * (1 - kc) * (1 - kb) + 0.006 * kc; if (s.kohl) { const kk = Math.max(Math.exp(-Math.pow((yy - sup + 0.012) / 0.016, 2)), Math.exp(-Math.pow((yy - inf - 0.008) / 0.011, 2))) * ss(1.06, 0.95, au) * s.kohl; for (let q = 0; q < 3; q++) o[q] = o[q] * (1 - kk) + 0.004 * kk; } }
        if (s.kohl && u > 0.9 && u < 1.9) { const kk = Math.exp(-Math.pow((yy - 0.006 + (u - 1) * 0.02) / (0.013 * (2 - u) + 0.003), 2)) * ss(1.9, 1.6, u) * ss(0.9, 1.0, u) * s.kohl; for (let q = 0; q < 3; q++) o[q] = o[q] * (1 - kk) + 0.004 * kk; }
      }
      const q0 = (py * W + px) * 4; for (let q = 0; q < 3; q++) { let v = o[q] * 0.86; v = v * (1 + v * 0.10) / (1 + v * 0.62); D[q0 + q] = Math.min(255, Math.pow(Math.max(0, v), 1 / 2.2) * 262 + (hs(px, py, 3) - 0.5) * 2.2); } D[q0 + 3] = Math.round(a * 255);
      void ep;
    }
    return { img, wF, olhos, bocaY: ly, bocaL: lw, exx, hw, ab, wN, giro };
  }
  return { pintar, curva, ss, G, seg2, texturas, am: (n, u, v) => { texturas(); return am({ poro: texPoro, vinco: texVinco, ruido: texRuido, largo: texLargo }[n], u, v); } };
})();
