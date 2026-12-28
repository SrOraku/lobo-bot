package br.terraguara.render;

import static br.terraguara.render.Fatia.L;
import static br.terraguara.render.Fatia.PLANO;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Camada;
import br.terraguara.bloco.Formas;
import br.terraguara.util.Caixas;
import br.terraguara.util.Dir;
import br.terraguara.util.Sorteio;
import java.util.Arrays;

/**
 * Transforma uma {@link Fatia} em triângulos. Cada vértice ocupa 16 bytes: posição (1/1024 de bloco), camada da textura com
 * sinalizadores, coordenadas da textura, luz do céu e dos blocos, tinta e sombra de canto.
 */
final class Construtor {
    /** Lista de vértices de uma das três passadas de desenho. */
    static final class Lista {
        int[] v = new int[4096];
        int n;

        int quadros() {
            return n / 16;
        }

        private void espaco() {
            if (n + 16 > v.length) v = Arrays.copyOf(v, v.length * 2);
        }
    }

    static final int BALANCO_PONTA = 1, BALANCO_TODO = 2, BALANCO_PANO = 3;
    private static final float[] SOMBRA = {0.44f, 0.63f, 0.82f, 1f};
    private static final int BRANCO = 0xFFFFFF;

    /** Cantos de cada face em ordem anti-horária vista de fora: cima-esquerda, baixo-esquerda, baixo-direita, cima-direita. */
    private static final int[][] CANTOS = {
        {0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1}, {1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0}, {0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1},
        {0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0}, {1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0}, {0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1},
    };
    private static final int[] PASSO = {-1, 1, -PLANO, PLANO, -L, L};
    /** Para cada face e canto: deslocamentos dos dois vizinhos laterais e do diagonal, no plano à frente da face. */
    private static final int[][][] VIZINHOS = new int[6][4][3];

    static {
        for (int f = 0; f < 6; f++) {
            for (int c = 0; c < 4; c++) {
                int[] d = new int[3];
                for (int e = 0; e < 3; e++) d[e] = CANTOS[f][c * 3 + e] * 2 - 1;
                int ex = d[0], ey = d[1] * PLANO, ez = d[2] * L;
                int a = f < 2 ? ey : ex, b = f < 4 && f >= 2 ? ez : f < 2 ? ez : ey;
                VIZINHOS[f][c][0] = PASSO[f] + a;
                VIZINHOS[f][c][1] = PASSO[f] + b;
                VIZINHOS[f][c][2] = PASSO[f] + a + b;
            }
        }
    }

    final Lista solida = new Lista(), recorte = new Lista(), agua = new Lista();
    /** Bit (a * 6 + b): dá para enxergar da face a até a face b através desta seção. */
    long passagens;
    /** Desenha também as faces entre folhas vizinhas. */
    boolean folhasCheias = true;

    private Fatia f;
    private int x, y, z, i;
    private Lista saida;
    private int tinta, sinais;
    private boolean cantosProntos;
    private final float[] ceu = new float[8], fogo = new float[8], sombra = new float[8];
    private final float[] luzA = new float[4], luzB = new float[4], ao = new float[4];
    private final Caixas caixas = new Caixas();

    /** Rotação opcional aplicada aos vértices das formas especiais. */
    private int eixoGiro = -1;
    private float senoGiro, cosGiro, ox, oy, oz;
    private int quartos;

    void montar(Fatia fatia) {
        f = fatia;
        solida.n = recorte.n = agua.n = 0;
        for (y = 0; y < 16; y++) {
            for (z = 0; z < 16; z++) {
                i = Fatia.indice(0, y, z);
                for (x = 0; x < 16; x++, i++) if (f.b[i] != 0) bloco(f.b[i]);
            }
        }
        calcularPassagens();
    }

    void montarUm(Fatia fatia, boolean dois) {
        f = fatia;
        solida.n = recorte.n = agua.n = 0;
        x = z = 0;
        for (y = 0; y < (dois ? 2 : 1); y++) {
            i = Fatia.indice(0, y, 0);
            if (f.b[i] != 0) bloco(f.b[i]);
        }
    }

    // ------------------------------------------------------------------ um bloco

    private void bloco(int e) {
        int id = e & 255, v = e >> 8;
        Bloco b = Blocos.de(id);
        saida = b.camada == Camada.SOLIDA ? solida : b.camada == Camada.RECORTE ? recorte : agua;
        tinta = b.tinta == 1 ? f.capim[(z + 1) * L + x + 1] : b.tinta == 2 ? folha(f.capim[(z + 1) * L + x + 1]) : BRANCO;
        sinais = b.balanco == 2 ? BALANCO_TODO << 9 : 0;
        cantosProntos = false;
        eixoGiro = -1;
        quartos = 0;
        if (b.encharcado) liquido(Blocos.AGUA, Blocos.de(Blocos.AGUA));
        switch (b.forma) {
            case CUBO -> cubo(id, v, b);
            case LIQUIDO -> liquido(e, b);
            case PLANTA -> planta(id, v, b);
            case CULTURA -> cultura(b, v);
            case LAJE, ESCADA -> variante(id, v);
            case TOCHA -> tocha(id, v);
            case LAMPIAO -> lampiao(v);
            case PORTA -> porta(v);
            case ALCAPAO -> alcapao(v);
            case ESCADA_DE_MAO -> encostado(v & 3, 0.06f, Texturas.FACES[id][0], 0);
            case CIPO -> {
                if (id == Blocos.CORDA) corda(v & 3);
                else encostado(v & 3, 0.05f, Texturas.FACES[id][0], BALANCO_TODO);
            }
            case CERCA -> cerca();
            case CACTO -> cacto(id);
            case TERRA_ARADA -> caixa(0, 0, 0, 1, 0.9375f, 1, Texturas.FACES[id], true);
            case REDE -> rede(v);
            case FOGUEIRA -> fogueira(v);
            case FIO -> fio(v);
            case ALAVANCA -> alavanca(v);
            case BOTAO -> botao(v);
            case PLACA -> caixa(0.0625f, 0, 0.0625f, 0.9375f, (v & 1) != 0 ? 0.03f : 0.0625f, 0.9375f, Texturas.FACES[id], true);
            case FLUTUANTE -> flutuante();
            case BANDEIRINHA -> bandeirinha(v);
            case BAU -> bau(v);
            case ALTAR -> altar(id, v);
            case PORTAL -> portal();
            default -> { }
        }
    }

    /** As folhas são um pouco mais escuras e frias que o capim do mesmo lugar. */
    private static int folha(int capim) {
        int r = (int) ((capim >> 16 & 255) * 0.72f), g = (int) ((capim >> 8 & 255) * 0.86f), b = (int) ((capim & 255) * 0.72f);
        return r << 16 | g << 8 | b;
    }

    private void cubo(int id, int v, Bloco b) {
        short[] faces = Texturas.FACES[id];
        boolean opaco = Blocos.OPACO[id], ehFolha = Blocos.ehFolha(id);
        boolean brilha = id == Blocos.CRISTAL_ENCANTE || id == Blocos.LAMPADA && (v & 1) != 0;
        if (brilha) sinais |= 1 << 14;
        for (int d = 0; d < 6; d++) {
            int n = f.b[i + PASSO[d]] & 255;
            if (Blocos.OPACO[n]) continue;
            if (!opaco && n == id) {
                if (!ehFolha || !folhasCheias || (d & 1) == 0) continue;
            }
            int cam = faces[d], giraUv = 0;
            if (b.texVariacao != null) cam = Texturas.camada(b.texVariacao[Math.min(v, b.texVariacao.length - 1)]);
            else if (Blocos.ehTronco(id) && v != 0) {
                int eixo = v == 1 ? 0 : 2;
                boolean ponta = d >> 1 == (eixo == 0 ? 0 : 2);
                cam = faces[ponta ? 3 : 0];
                giraUv = !ponta && (v == 1 || d < 2) ? 1 : 0;
            } else if (id == Blocos.FORNO && d == Dir.LADO_FACE[v & 3]) {
                boolean aceso = (v & 4) != 0;
                cam = Texturas.camada(aceso ? "forno_frente_aceso" : "forno_frente");
                if (aceso) {
                    face(d, cam, 0, sinais | 1 << 14);
                    continue;
                }
            } else if (id == Blocos.EMPURRADOR) {
                int frente = v & 7;
                cam = d == frente ? (v & 8) != 0 ? faces[2] : faces[3] : d == Dir.oposta(frente) ? faces[2] : faces[0];
                giraUv = d == frente || d == Dir.oposta(frente) ? 0 : giroDoLado(d, frente);
            }
            face(d, cam, giraUv, sinais);
        }
        if (id == Blocos.NINHO) {
            sinais |= 1 << 14;
            float s = 0.3f;
            caixa(s, s, s, 1 - s, 1 - s, 1 - s, Texturas.FACES[Blocos.VIDRO_VULCANICO], false);
        }
    }

    /** Quantos quartos de volta dar na textura lateral para o "topo" dela apontar para a face dada. */
    private static int giroDoLado(int d, int alvo) {
        for (int g = 0; g < 4; g++) {
            int[] c = CANTOS[d];
            float mx = 0, my = 0, mz = 0;
            for (int k : new int[] {g, g + 3 & 3}) {
                mx += c[k * 3] - 0.5f;
                my += c[k * 3 + 1] - 0.5f;
                mz += c[k * 3 + 2] - 0.5f;
            }
            if (mx * Dir.X[alvo] + my * Dir.Y[alvo] + mz * Dir.Z[alvo] > 0.9f) return g;
        }
        return 0;
    }

    /** Face inteira de um cubo, com luz suave e oclusão nos cantos. */
    private void face(int d, int cam, int giraUv, int sin) {
        int[] c = CANTOS[d];
        int frente = i + PASSO[d], lf = f.luz[frente] & 255;
        for (int k = 0; k < 4; k++) {
            int[] n = VIZINHOS[d][k];
            int a = i + n[0], b = i + n[1], q = i + n[2];
            boolean oa = Blocos.OPACO[f.b[a] & 255], ob = Blocos.OPACO[f.b[b] & 255], oq = Blocos.OPACO[f.b[q] & 255];
            int la = oa ? lf : f.luz[a] & 255, lb = ob ? lf : f.luz[b] & 255, lq = oq || oa && ob ? lf : f.luz[q] & 255;
            luzA[k] = ((lf >> 4) + (la >> 4) + (lb >> 4) + (lq >> 4)) * 4.25f;
            luzB[k] = ((lf & 15) + (la & 15) + (lb & 15) + (lq & 15)) * 4.25f;
            ao[k] = SOMBRA[oa && ob ? 0 : 3 - (oa ? 1 : 0) - (ob ? 1 : 0) - (oq ? 1 : 0)];
        }
        saida.espaco();
        int inicio = ao[0] + ao[2] + (luzA[0] + luzB[0] + luzA[2] + luzB[2]) * 0.0015f < ao[1] + ao[3] + (luzA[1] + luzB[1] + luzA[3] + luzB[3]) * 0.0015f ? 1 : 0;
        int fl = (cam | sin | d << 11) << 16;
        for (int q = 0; q < 4; q++) {
            int k = q + inicio & 3, u = k + 4 - giraUv & 3;
            int px = x + c[k * 3] << 10, py = y + c[k * 3 + 1] << 10, pz = z + c[k * 3 + 2] << 10;
            int uv = (u >= 2 ? 32 : 0) | (u == 1 || u == 2 ? 32 : 0) << 8;
            saida.v[saida.n++] = px | py << 16;
            saida.v[saida.n++] = pz | fl;
            saida.v[saida.n++] = uv | (int) luzA[k] << 16 | (int) luzB[k] << 24;
            saida.v[saida.n++] = cor(tinta, ao[k]);
        }
    }

    private static int cor(int rgb, float sombra) {
        return rgb >> 16 & 255 | rgb & 0xFF00 | (rgb & 255) << 16 | (int) (sombra * 255) << 24;
    }

    // ------------------------------------------------------------------ formas livres

    /** Luz nos oito cantos do bloco, para interpolar em qualquer ponto dentro dele. */
    private void prepararCantos() {
        cantosProntos = true;
        int propria = f.luz[i] & 255;
        for (int c = 0; c < 8; c++) {
            int dx = (c & 1) != 0 ? 1 : 0, dy = (c & 2) != 0 ? PLANO : 0, dz = (c & 4) != 0 ? L : 0;
            int base = i - 1 - PLANO - L + dx + dy + dz, n = 0, sa = 0, sb = 0, op = 0;
            for (int k = 0; k < 8; k++) {
                int j = base + ((k & 1) != 0 ? 1 : 0) + ((k & 2) != 0 ? PLANO : 0) + ((k & 4) != 0 ? L : 0);
                if (Blocos.OPACO[f.b[j] & 255]) {
                    op++;
                    continue;
                }
                int l = f.luz[j] & 255;
                sa += l >> 4;
                sb += l & 15;
                n++;
            }
            ceu[c] = n == 0 ? (propria >> 4) * 17 : Math.max(sa * 17f / n, (propria >> 4) * 13.6f);
            fogo[c] = n == 0 ? (propria & 15) * 17 : Math.max(sb * 17f / n, (propria & 15) * 13.6f);
            sombra[c] = op <= 2 ? 1 : op >= 7 ? 0.6f : 1 - (op - 2) * 0.07f;
        }
    }

    private static float nos(float[] c, float px, float py, float pz) {
        float a = c[0] + (c[1] - c[0]) * px, b = c[2] + (c[3] - c[2]) * px, d = c[4] + (c[5] - c[4]) * px, e = c[6] + (c[7] - c[6]) * px;
        float p = a + (b - a) * py, q = d + (e - d) * py;
        return p + (q - p) * pz;
    }

    /** Vértice em coordenadas do bloco (0 a 1), com textura em pontos (0 a 32). */
    private void vertice(float px, float py, float pz, float u, float v, int fl, int normal) {
        if (eixoGiro >= 0) {
            float ax = px - ox, ay = py - oy, az = pz - oz;
            switch (eixoGiro) {
                case 0 -> {
                    py = oy + ay * cosGiro - az * senoGiro;
                    pz = oz + ay * senoGiro + az * cosGiro;
                }
                case 1 -> {
                    px = ox + ax * cosGiro + az * senoGiro;
                    pz = oz - ax * senoGiro + az * cosGiro;
                }
                default -> {
                    px = ox + ax * cosGiro - ay * senoGiro;
                    py = oy + ax * senoGiro + ay * cosGiro;
                }
            }
        }
        for (int q = 0; q < quartos; q++) {
            float t = px;
            px = 1 - pz;
            pz = t;
        }
        if (!cantosProntos) prepararCantos();
        float lx = Math.max(0, Math.min(1, px)), ly = Math.max(0, Math.min(1, py)), lz = Math.max(0, Math.min(1, pz));
        int gx = Math.round((x + px) * 1024), gy = Math.round((y + py) * 1024), gz = Math.round((z + pz) * 1024);
        saida.v[saida.n++] = gx & 0xFFFF | gy << 16;
        saida.v[saida.n++] = gz & 0xFFFF | (fl | normal << 11) << 16;
        saida.v[saida.n++] = Math.round(u) | Math.round(v) << 8 | (int) nos(ceu, lx, ly, lz) << 16 | (int) nos(fogo, lx, ly, lz) << 24;
        saida.v[saida.n++] = cor(tinta, nos(sombra, lx, ly, lz));
    }

    private void girar(int eixo, float graus, float cx, float cy, float cz) {
        eixoGiro = eixo;
        senoGiro = (float) Math.sin(Math.toRadians(graus));
        cosGiro = (float) Math.cos(Math.toRadians(graus));
        ox = cx;
        oy = cy;
        oz = cz;
    }

    /** Normal depois dos quartos de volta aplicados. */
    private int girada(int d) {
        if (quartos == 0 || d == 2 || d == 3) return d;
        return Dir.LADO_FACE[Dir.FACE_LADO[d] + quartos & 3];
    }

    /** Caixa com a textura colada pela posição, como se fosse recortada do cubo inteiro. */
    private void caixa(float x0, float y0, float z0, float x1, float y1, float z1, short[] cam, boolean esconder) {
        for (int d = 0; d < 6; d++) {
            if (esconder && eixoGiro < 0) {
                boolean naBorda = switch (d) {
                    case 0 -> x0 <= 0;
                    case 1 -> x1 >= 1;
                    case 2 -> y0 <= 0;
                    case 3 -> y1 >= 1;
                    case 4 -> z0 <= 0;
                    default -> z1 >= 1;
                };
                if (naBorda && Blocos.OPACO[f.b[i + PASSO[girada(d)]] & 255]) continue;
            }
            float u0, u1, v0, v1;
            switch (d) {
                case 0 -> {
                    u0 = z0;
                    u1 = z1;
                }
                case 1 -> {
                    u0 = 1 - z1;
                    u1 = 1 - z0;
                }
                case 4 -> {
                    u0 = 1 - x1;
                    u1 = 1 - x0;
                }
                default -> {
                    u0 = x0;
                    u1 = x1;
                }
            }
            if (d == 3) {
                v0 = z0;
                v1 = z1;
            } else if (d == 2) {
                v0 = 1 - z1;
                v1 = 1 - z0;
            } else {
                v0 = 1 - y1;
                v1 = 1 - y0;
            }
            ladoDaCaixa(d, x0, y0, z0, x1, y1, z1, cam[d], fr(u0) * 32, fr(v0) * 32, fr(u0) * 32 + (u1 - u0) * 32, fr(v0) * 32 + (v1 - v0) * 32);
        }
    }

    private static float fr(float v) {
        return v - (float) Math.floor(v);
    }

    /** Um lado de uma caixa com a região da textura escolhida à mão. */
    private void ladoDaCaixa(int d, float x0, float y0, float z0, float x1, float y1, float z1, int cam, float u0, float v0, float u1, float v1) {
        int[] c = CANTOS[d];
        saida.espaco();
        int fl = cam | sinais, n = girada(d);
        for (int k = 0; k < 4; k++) {
            vertice(c[k * 3] == 0 ? x0 : x1, c[k * 3 + 1] == 0 ? y0 : y1, c[k * 3 + 2] == 0 ? z0 : z1, k >= 2 ? u1 : u0, k == 1 || k == 2 ? v1 : v0, fl, n);
        }
    }

    /** Quadrilátero solto; {@code balanco} vale para os vértices de cima (0 e 3). */
    private void quadro(float ax, float ay, float az, float bx, float by, float bz, float cx, float cy, float cz, float dx, float dy, float dz,
                        int cam, float u0, float v0, float u1, float v1, int normal, int balancoCima, int balancoBaixo) {
        saida.espaco();
        int base = cam | sinais;
        vertice(ax, ay, az, u0, v0, base | balancoCima << 9, normal);
        vertice(bx, by, bz, u0, v1, base | balancoBaixo << 9, normal);
        vertice(cx, cy, cz, u1, v1, base | balancoBaixo << 9, normal);
        vertice(dx, dy, dz, u1, v0, base | balancoCima << 9, normal);
    }

    // ------------------------------------------------------------------ plantas

    private void planta(int id, int v, Bloco b) {
        int cam = b.texVariacao != null ? Texturas.camada(b.texVariacao[Math.min(v, b.texVariacao.length - 1)]) : Texturas.FACES[id][0];
        long h = Sorteio.posicao(911, f.x0 + x, 0, f.z0 + z);
        boolean fixa = id == Blocos.CANA || Blocos.ehMuda(id) || id == Blocos.CORACAO || id == Blocos.LOBEIRA;
        float jx = fixa ? 0 : ((h & 15) / 15f - 0.5f) * 0.36f, jz = fixa ? 0 : ((h >> 4 & 15) / 15f - 0.5f) * 0.36f;
        float alt = id == Blocos.CAPIM_ALTO ? 0.82f + (h >> 8 & 7) / 20f : id == Blocos.LOBEIRA ? 1.15f : 1;
        int bal = b.balanco > 0 ? id == Blocos.CANA ? 0 : BALANCO_PONTA : 0;
        if (id == Blocos.COGUMELO_LUME || id == Blocos.RAIZ_LUME || id == Blocos.CORACAO || id == Blocos.CRISTAL_AMETISTA) sinais |= 1 << 14;
        if (id == Blocos.CANA) bal = 0;
        cruz(jx, jz, 0.48f, alt, cam, bal);
        if (id == Blocos.CAPIM_ALTO && folhasCheias) {
            girar(1, 45, 0.5f, 0, 0.5f);
            cruz(jx, jz, 0.42f, alt * 0.85f, cam, bal);
            eixoGiro = -1;
        }
    }

    /** Dois planos em X. {@code r} é a meia largura. */
    private void cruz(float jx, float jz, float r, float alt, int cam, int bal) {
        float a = 0.5f - r * 0.92f, b = 0.5f + r * 0.92f;
        quadro(a + jx, alt, a + jz, a + jx, 0, a + jz, b + jx, 0, b + jz, b + jx, alt, b + jz, cam, 0, 0, 32, 32, 3, bal, 0);
        quadro(a + jx, alt, b + jz, a + jx, 0, b + jz, b + jx, 0, a + jz, b + jx, alt, a + jz, cam, 0, 0, 32, 32, 3, bal, 0);
    }

    private void cultura(Bloco b, int v) {
        int cam = Texturas.camada(b.texVariacao[Math.min(v, 7)]);
        for (int k = 0; k < 2; k++) {
            float p = k == 0 ? 0.25f : 0.75f, y0 = -0.0625f, y1 = 0.9375f;
            quadro(p, y1, 0, p, y0, 0, p, y0, 1, p, y1, 1, cam, 0, 0, 32, 32, 3, BALANCO_PONTA, 0);
            quadro(0, y1, p, 0, y0, p, 1, y0, p, 1, y1, p, cam, 0, 0, 32, 32, 3, BALANCO_PONTA, 0);
        }
    }

    private void encostado(int lado, float dist, int cam, int bal) {
        quartos = lado;
        quadro(1, 1, dist, 1, 0, dist, 0, 0, dist, 0, 1, dist, cam, 0, 0, 32, 32, girada(5), bal, bal);
    }

    private void corda(int lado) {
        quartos = lado;
        int cam = Texturas.FACES[Blocos.CORDA][0];
        float c = 0.5f, z = 0.18f, r = 0.5f;
        quadro(c - r, 1, z, c - r, 0, z, c + r, 0, z, c + r, 1, z, cam, 0, 0, 32, 32, girada(5), 0, 0);
        quadro(c, 1, z - r, c, 0, z - r, c, 0, z + r, c, 1, z + r, cam, 0, 0, 32, 32, girada(1), 0, 0);
    }

    private void flutuante() {
        int g = (int) (Sorteio.posicao(77, f.x0 + x, 0, f.z0 + z) & 3);
        quartos = g;
        quadro(0, 0.02f, 0, 0, 0.02f, 1, 1, 0.02f, 1, 1, 0.02f, 0, Texturas.FACES[Blocos.VITORIA_REGIA][0], 0, 0, 32, 32, 3, 0, 0);
    }

    private void bandeirinha(int v) {
        quartos = (v & 1) != 0 ? 1 : 0;
        int cam = Texturas.FACES[Blocos.BANDEIRINHA][0];
        quadro(0, 1, 0.5f, 0, 0, 0.5f, 1, 0, 0.5f, 1, 1, 0.5f, cam, 0, 0, 32, 32, girada(5), 0, BALANCO_PANO);
    }

    // ------------------------------------------------------------------ construção e utilidades

    /** Lajes e escadas: as mesmas caixas da colisão, com a textura do material escolhido. */
    private void variante(int id, int v) {
        int material = id == Blocos.LAJE_MADEIRA || id == Blocos.LAJE_PEDRA ? v >> 1 & 3 : v >> 3 & 3;
        short cam = (short) Texturas.camada(Blocos.texturaDeVariante(id, material));
        porCaixas(id | v << 8, new short[] {cam, cam, cam, cam, cam, cam});
    }

    private void porCaixas(int estado, short[] cam) {
        caixas.limpar();
        Formas.colisao(f, f.x0 + x, f.y0 + y, f.z0 + z, estado, caixas);
        for (int k = 0, q = 0; k < caixas.total; k++, q += 6) {
            double[] c = caixas.v;
            caixa((float) (c[q] - f.x0 - x), (float) (c[q + 1] - f.y0 - y), (float) (c[q + 2] - f.z0 - z), (float) (c[q + 3] - f.x0 - x),
                    (float) (c[q + 4] - f.y0 - y), (float) (c[q + 5] - f.z0 - z), cam, true);
        }
    }

    private void cerca() {
        short[] cam = Texturas.FACES[Blocos.CERCA];
        int l = Formas.ligacoesDaCerca(f, f.x0 + x, f.y0 + y, f.z0 + z);
        caixa(0.375f, 0, 0.375f, 0.625f, 1, 0.625f, cam, true);
        for (int lado = 0; lado < 4; lado++) {
            if ((l >> lado & 1) == 0) continue;
            quartos = lado;
            caixa(0.4375f, 0.375f, 0, 0.5625f, 0.5625f, 0.375f, cam, true);
            caixa(0.4375f, 0.75f, 0, 0.5625f, 0.9375f, 0.375f, cam, true);
        }
        quartos = 0;
    }

    /** Prende a forma no chão ou numa parede: gira a peça que está em pé para encostar no lado de apoio. */
    private void apoiar(int v, float inclina, float altura) {
        int p = v & 7;
        if (p == 0) return;
        quartos = p - 1;
        girar(0, inclina, 0.5f, altura, 0.12f);
    }

    private void tocha(int id, int v) {
        int cam = id == Blocos.TOCHA ? Texturas.FACES[id][0] : (v & 8) != 0 ? Texturas.camada("inversor_apagado") : Texturas.FACES[id][0];
        boolean parede = (v & 7) != 0;
        float a = 0.4375f, b = 0.5625f, y0 = parede ? 0.2f : 0, y1 = y0 + 0.75f, dz = parede ? -0.36f : 0;
        if (parede) {
            quartos = (v & 7) - 1;
            girar(0, 22, 0.5f, 0.2f, 0.08f);
        }
        for (int d = 0; d < 6; d++) {
            if (d == 2 && !parede) continue;
            float v0 = d == 3 ? 8 : d == 2 ? 28 : 8, v1 = d == 3 ? 12 : 32;
            ladoDaCaixa(d, a, y0, a + dz, b, y1, b + dz, cam, 14, v0, 18, v1);
        }
        if ((v & 8) == 0) {
            int antes = sinais;
            sinais |= 1 << 14;
            ladoDaCaixa(3, a, y1 + 0.002f, a + dz, b, y1 + 0.002f, b + dz, cam, 14, 8, 18, 12);
            for (int d : new int[] {0, 1, 4, 5}) ladoDaCaixa(d, a - 0.004f, y1 - 0.125f, a - 0.004f + dz, b + 0.004f, y1, b + 0.004f + dz, cam, 14, 8, 18, 12);
            sinais = antes;
        }
    }

    private void lampiao(int v) {
        int cam = Texturas.FACES[Blocos.LAMPIAO][0];
        float y0 = (v & 1) != 0 ? 0.1f : 0;
        int antes = sinais;
        sinais |= 1 << 14;
        for (int d : new int[] {0, 1, 4, 5}) ladoDaCaixa(d, 0.33f, y0 + 0.06f, 0.33f, 0.67f, y0 + 0.5f, 0.67f, cam, 0, 4, 16, 28);
        sinais = antes;
        for (float[] c : new float[][] {{0.3125f, y0, 0.3125f, 0.6875f, y0 + 0.07f, 0.6875f}, {0.3125f, y0 + 0.48f, 0.3125f, 0.6875f, y0 + 0.55f, 0.6875f},
            {0.4f, y0 + 0.55f, 0.4f, 0.6f, y0 + 0.62f, 0.6f}}) {
            for (int d = 0; d < 6; d++) ladoDaCaixa(d, c[0], c[1], c[2], c[3], c[4], c[5], cam, 1, 0, 14, 3);
        }
        if ((v & 1) != 0) for (int d : new int[] {0, 1, 4, 5}) ladoDaCaixa(d, 0.47f, y0 + 0.62f, 0.47f, 0.53f, 1, 0.53f, cam, 0, 1, 2, 3);
    }

    private void porta(int v) {
        boolean cima = (v & 8) != 0;
        int cam = cima ? Texturas.camada("porta_cima") : Texturas.FACES[Blocos.PORTA][0];
        quartos = Formas.ladoDaPorta(v);
        float e = 0.1875f;
        boolean espelha = (v & 16) != 0 == ((v & 4) == 0);
        float u0 = espelha ? 32 : 0, u1 = 32 - u0;
        ladoDaCaixa(4, 0, 0, 0, 1, 1, e, cam, u0, 0, u1, 32);
        ladoDaCaixa(5, 0, 0, 0, 1, 1, e, cam, u1, 0, u0, 32);
        ladoDaCaixa(0, 0, 0, 0, 1, 1, e, cam, 0, 0, 2, 32);
        ladoDaCaixa(1, 0, 0, 0, 1, 1, e, cam, 30, 0, 32, 32);
        if (cima) ladoDaCaixa(3, 0, 0, 0, 1, 1, e, cam, 0, 0, 32, 2);
        else ladoDaCaixa(2, 0, 0, 0, 1, 1, e, cam, 0, 30, 32, 32);
    }

    private void alcapao(int v) {
        int cam = Texturas.FACES[Blocos.ALCAPAO][0];
        float e = 0.1875f;
        quartos = v & 3;
        float x0 = 0, y0 = 0, z0 = 0, x1 = 1, y1 = 1, z1 = 1;
        int largo;
        if ((v & 4) != 0) {
            z1 = e;
            largo = 2;
        } else {
            if ((v & 8) != 0) y0 = 1 - e;
            else y1 = e;
            largo = 1;
        }
        for (int d = 0; d < 6; d++) {
            if (d >> 1 == largo) ladoDaCaixa(d, x0, y0, z0, x1, y1, z1, cam, 0, 0, 32, 32);
            else if (largo == 1 || d < 2) ladoDaCaixa(d, x0, y0, z0, x1, y1, z1, cam, 0, 0, largo == 1 ? 32 : 6, largo == 1 ? 6 : 32);
            else ladoDaCaixa(d, x0, y0, z0, x1, y1, z1, cam, 0, 0, 32, 6);
        }
    }

    private void cacto(int id) {
        short[] cam = Texturas.FACES[id];
        float e = 0.0625f;
        boolean cima = (f.b[i + PLANO] & 255) == id, baixo = (f.b[i - PLANO] & 255) == id;
        int[] lados = {Dir.LADO_FACE[0], Dir.LADO_FACE[1], Dir.LADO_FACE[2], Dir.LADO_FACE[3]};
        for (int d : lados) if ((f.b[i + PASSO[d]] & 255) != id) ladoDaCaixa(d, e, 0, e, 1 - e, 1, 1 - e, cam[0], 0, 0, 32, 32);
        if (!cima) ladoDaCaixa(3, e, 0, e, 1 - e, 1, 1 - e, cam[3], 0, 0, 32, 32);
        if (!baixo) ladoDaCaixa(2, e, 0, e, 1 - e, 1, 1 - e, cam[2], 0, 0, 32, 32);
        // Braços que ligam um gomo ao vizinho.
        for (int l = 0; l < 4; l++) {
            if ((f.b[i + PASSO[lados[l]]] & 255) != id) continue;
            quartos = l;
            caixa(0.2f, 0.2f, 0, 0.8f, 0.8f, e, cam, false);
        }
        quartos = 0;
    }

    /** Rede de dormir: cada metade tem um mourão, as cordas e o pano curvado que desce até o meio. */
    private void rede(int v) {
        boolean cabeceira = (v & 4) != 0;
        quartos = cabeceira ? v & 3 : (v & 3) + 2 & 3;
        short[] pau = Texturas.FACES[Blocos.TABUA_JATOBA];
        caixa(0.44f, 0, 0.02f, 0.56f, 1, 0.14f, pau, true);
        int pano = Texturas.FACES[Blocos.REDE][0], corda = Texturas.FACES[Blocos.CORDA][0];
        for (int k = 0; k < 3; k++) {
            float ax = 0.5f, bx = 0.24f + k * 0.26f, bz = 0.34f, by = 0.62f;
            quadro(ax - 0.015f, 0.9f, 0.1f, bx - 0.015f, by, bz, bx + 0.015f, by, bz, ax + 0.015f, 0.9f, 0.1f, corda, 14, 0, 17, 16, 3, 0, 0);
        }
        int n = 4;
        for (int k = 0; k < n; k++) {
            float t0 = (float) k / n, t1 = (float) (k + 1) / n, z0 = 0.34f + t0 * 0.66f, z1 = 0.34f + t1 * 0.66f;
            float y0 = 0.3f + 0.32f * (1 - t0) * (1 - t0), y1 = 0.3f + 0.32f * (1 - t1) * (1 - t1);
            float w0 = 0.27f + 0.13f * t0, w1 = 0.27f + 0.13f * t1;
            float s0 = y0 + 0.1f + t0 * 0.08f, s1 = y1 + 0.1f + t1 * 0.08f;
            quadro(0.5f - w0, y0, z0, 0.5f - w1, y1, z1, 0.5f + w1, y1, z1, 0.5f + w0, y0, z0, pano, 4, t0 * 24, 28, t1 * 24, 3, 0, 0);
            quadro(0.5f - w0 - 0.05f, s0, z0, 0.5f - w1 - 0.05f, s1, z1, 0.5f - w1, y1, z1, 0.5f - w0, y0, z0, pano, 0, t0 * 24, 4, t1 * 24, 3, 0, 0);
            quadro(0.5f + w0, y0, z0, 0.5f + w1, y1, z1, 0.5f + w1 + 0.05f, s1, z1, 0.5f + w0 + 0.05f, s0, z0, pano, 28, t0 * 24, 32, t1 * 24, 3, 0, 0);
        }
    }

    private void fogueira(int v) {
        short[] casca = Texturas.FACES[Blocos.TRONCO_IPE];
        boolean acesa = (v & 1) == 0;
        for (int k = 0; k < 2; k++) {
            float p = k == 0 ? 0.08f : 0.68f;
            tora(p, 0, 0.02f, p + 0.24f, 0.22f, 0.98f, casca, false);
        }
        quartos = 1;
        for (int k = 0; k < 2; k++) {
            float p = k == 0 ? 0.1f : 0.66f;
            tora(p, 0.18f, 0.02f, p + 0.24f, 0.4f, 0.98f, casca, false);
        }
        quartos = 0;
        saida = recorte;
        if (!acesa) {
            caixa(0.3f, 0, 0.3f, 0.7f, 0.08f, 0.7f, Texturas.FACES[Blocos.BLOCO_CARVAO], true);
            return;
        }
        sinais |= 1 << 14;
        caixa(0.3f, 0, 0.3f, 0.7f, 0.12f, 0.7f, new short[] {4, 4, 4, 4, 4, 4}, true);
        cruz(0, 0, 0.46f, 1.05f, Texturas.FOGO, 0);
        girar(1, 45, 0.5f, 0, 0.5f);
        cruz(0, 0, 0.36f, 0.9f, Texturas.FOGO, 0);
        eixoGiro = -1;
    }

    /** Tora deitada ao longo de z, com os anéis nas pontas. */
    private void tora(float x0, float y0, float z0, float x1, float y1, float z1, short[] casca, boolean esconder) {
        for (int d = 0; d < 6; d++) {
            if (d >= 4) ladoDaCaixa(d, x0, y0, z0, x1, y1, z1, casca[3], 4, 4, 28, 28);
            else ladoDaCaixa(d, x0, y0, z0, x1, y1, z1, casca[0], 0, 0, d < 2 ? 32 : 8, d < 2 ? 8 : 32);
        }
    }

    // ------------------------------------------------------------------ circuitos

    private static boolean ligaNoFio(int e, int d) {
        int id = e & 255;
        return switch (id) {
            case Blocos.FIO_COBRE, Blocos.ALAVANCA, Blocos.BOTAO, Blocos.PLACA, Blocos.INVERSOR, Blocos.LAMPADA, Blocos.TAMBOR, Blocos.EMPURRADOR,
                 Blocos.PORTA, Blocos.ALCAPAO, Blocos.BARRIL_POLVORA -> true;
            default -> false;
        };
    }

    private void fio(int forca) {
        float t = forca / 15f;
        int r = (int) (forca == 0 ? 120 : 190 + 65 * t), g = (int) (forca == 0 ? 62 : 95 + 120 * t), b = (int) (forca == 0 ? 36 : 40 + 70 * t);
        tinta = r << 16 | g << 8 | b;
        if (forca > 0) sinais |= 1 << 14;
        int cam = Texturas.FACES[Blocos.FIO_COBRE][0], bits = 0;
        boolean tetoLivre = !Blocos.OPACO[f.b[i + PLANO] & 255];
        for (int l = 0; l < 4; l++) {
            int p = PASSO[Dir.LADO_FACE[l]], n = f.b[i + p];
            boolean sobe = tetoLivre && Blocos.OPACO[n & 255] && (f.b[i + p + PLANO] & 255) == Blocos.FIO_COBRE;
            if (ligaNoFio(n, l) || !Blocos.OPACO[n & 255] && (f.b[i + p - PLANO] & 255) == Blocos.FIO_COBRE || sobe) bits |= 1 << l;
            if (!sobe) continue;
            quartos = l;
            quadro(0.6f, 1.02f, 0.02f, 0.6f, 0, 0.02f, 0.4f, 0, 0.02f, 0.4f, 1.02f, 0.02f, cam, 13, 0, 19, 32, girada(5), 0, 0);
            quartos = 0;
        }
        float h = 0.02f;
        if (bits == 0) bits = 15;
        else if (bits == 1 || bits == 4) bits = 5;
        else if (bits == 2 || bits == 8) bits = 10;
        for (int l = 0; l < 4; l++) {
            if ((bits >> l & 1) == 0) continue;
            quartos = l;
            quadro(0.4f, h, 0, 0.4f, h, 0.5f, 0.6f, h, 0.5f, 0.6f, h, 0, cam, 13, 0, 19, 16, 3, 0, 0);
        }
        quartos = 0;
        if (bits != 5 && bits != 10) quadro(0.36f, h + 0.004f, 0.36f, 0.36f, h + 0.004f, 0.64f, 0.64f, h + 0.004f, 0.64f, 0.64f, h + 0.004f, 0.36f, cam, 14, 14, 18, 18, 3, 0, 0);
    }

    private void alavanca(int v) {
        boolean ligada = (v & 8) != 0;
        int p = v & 7;
        short[] base = Texturas.FACES[Blocos.PEDRA_BRUTA];
        if (p == 0) {
            caixa(0.3f, 0, 0.34f, 0.7f, 0.18f, 0.66f, base, true);
            girar(2, ligada ? -38 : 38, 0.5f, 0.08f, 0.5f);
        } else {
            quartos = p - 1;
            caixa(0.34f, 0.3f, 0, 0.66f, 0.7f, 0.18f, base, true);
            girar(0, ligada ? 128 : 52, 0.5f, 0.5f, 0.08f);
        }
        float cy = p == 0 ? 0.08f : 0.5f, cz = p == 0 ? 0.5f : 0.08f;
        int cabo = Texturas.FACES[Blocos.TOCHA][0];
        for (int d = 0; d < 6; d++) ladoDaCaixa(d, 0.45f, cy, cz - 0.05f, 0.55f, cy + 0.6f, cz + 0.05f, cabo, 14, d == 3 ? 28 : 14, 18, 32);
        eixoGiro = -1;
        quartos = 0;
    }

    private void botao(int v) {
        float e = (v & 8) != 0 ? 0.06f : 0.13f;
        short[] cam = Texturas.FACES[Blocos.BOTAO];
        if ((v & 7) == 0) {
            caixa(0.33f, 0, 0.36f, 0.67f, e, 0.64f, cam, true);
            return;
        }
        quartos = (v & 7) - 1;
        caixa(0.33f, 0.36f, 0, 0.67f, 0.64f, e, cam, true);
        quartos = 0;
    }

    private void bau(int v) {
        short[] cam = Texturas.FACES[Blocos.BAU].clone();
        cam[4] = (short) Texturas.camada("bau_frente");
        quartos = v & 3;
        float a = 0.0625f, b = 0.9375f;
        for (int d = 0; d < 6; d++) {
            if (d == 2 && Blocos.OPACO[f.b[i - PLANO] & 255]) continue;
            ladoDaCaixa(d, a, 0, a, b, 0.875f, b, cam[d], 0, 0, 32, 32);
        }
        for (int d = 0; d < 6; d++) ladoDaCaixa(d, 0.43f, 0.45f, 0.01f, 0.57f, 0.68f, a, cam[4], 13, 9, 19, 18);
        quartos = 0;
    }

    private void altar(int id, int v) {
        if (id == Blocos.EMPURRADOR_BRACO) {
            short tabua = (short) Texturas.camada("empurrador_frente"), pau = Texturas.FACES[Blocos.TABUA_ARAUCARIA][0];
            int face = v & 7;
            caixas.limpar();
            Formas.colisao(f, f.x0 + x, f.y0 + y, f.z0 + z, id | v << 8, caixas);
            for (int k = 0; k < caixas.total; k++) {
                double[] c = caixas.v;
                short[] cam = new short[6];
                for (int d = 0; d < 6; d++) cam[d] = k == 0 && d == face ? tabua : pau;
                int q = k * 6;
                caixa((float) (c[q] - f.x0 - x), (float) (c[q + 1] - f.y0 - y), (float) (c[q + 2] - f.z0 - z), (float) (c[q + 3] - f.x0 - x),
                        (float) (c[q + 4] - f.y0 - y), (float) (c[q + 5] - f.z0 - z), cam, k == 0);
            }
            return;
        }
        short[] cam = Texturas.FACES[id];
        caixa(0, 0, 0, 1, 0.2f, 1, cam, true);
        caixa(0.12f, 0.2f, 0.12f, 0.88f, 0.6f, 0.88f, cam, false);
        caixa(0, 0.6f, 0, 1, 0.8125f, 1, cam, false);
    }

    private void portal() {
        saida = agua;
        saida.espaco();
        float h = (f.b[i + PLANO] & 255) == Blocos.PORTAL ? 1 : 0.8f;
        tinta = 0x7FF2D6;
        for (int k = 0; k < 4; k++) {
            int[] c = CANTOS[3];
            vertice(c[k * 3], h, c[k * 3 + 2], 255, 255, 0, 3);
        }
    }

    // ------------------------------------------------------------------ água e magma

    private float alturaDoLiquido(int j, int id) {
        int e = f.b[j];
        if (!mesmoLiquido(e, id)) return -1;
        if (j + PLANO < f.b.length && mesmoLiquido(f.b[j + PLANO], id)) return 1;
        int v = (e & 255) == id ? e >> 8 : 0;
        return v == 0 || v == 8 ? 0.88f : 0.88f - v * 0.108f;
    }

    private static boolean mesmoLiquido(int e, int id) {
        return id == Blocos.AGUA ? Blocos.AGUADO[e & 255] : (e & 255) == id;
    }

    private float alturaNoCanto(int dx, int dz, int id) {
        float soma = 0, peso = 0;
        for (int k = 0; k < 4; k++) {
            int j = i + ((k & 1) != 0 ? dx : 0) + ((k & 2) != 0 ? dz * L : 0);
            float h = alturaDoLiquido(j, id);
            if (h >= 1) return 1;
            if (h >= 0.87f) {
                soma += h * 10;
                peso += 10;
            } else if (h >= 0) {
                soma += h;
                peso++;
            } else if (!Blocos.SOLIDO[f.b[j] & 255]) {
                peso++;
            }
        }
        return peso == 0 ? 0.88f : soma / peso;
    }

    private float beira(int dx, int dz) {
        float n = 0;
        for (int k = 0; k < 4; k++) {
            int j = i + ((k & 1) != 0 ? dx : 0) + ((k & 2) != 0 ? dz * L : 0);
            if (!Blocos.AGUADO[f.b[j] & 255]) n += 1;
        }
        return Math.min(1, n * 0.5f);
    }

    private float fundura(int dx, int dz) {
        float n = 0;
        int c = (z + 1) * L + x + 1;
        for (int k = 0; k < 4; k++) n += f.fundo[c + ((k & 1) != 0 ? dx : 0) + ((k & 2) != 0 ? dz * L : 0)];
        return Math.min(1, n / 48f);
    }

    private void liquido(int e, Bloco b) {
        int id = e & 255;
        boolean ehAgua = id == Blocos.AGUA;
        Lista antes = saida;
        int tintaAntes = tinta;
        saida = ehAgua ? agua : solida;
        tinta = ehAgua ? f.agua[(z + 1) * L + x + 1] : BRANCO;
        int cam = ehAgua ? Texturas.FACES[id][0] : Texturas.LAVA, fl = cam | (ehAgua ? 0 : 1 << 14);
        float h00 = alturaNoCanto(-1, -1, id), h10 = alturaNoCanto(1, -1, id), h01 = alturaNoCanto(-1, 1, id), h11 = alturaNoCanto(1, 1, id);
        boolean emCima = mesmoLiquido(f.b[i + PLANO], id);
        if (!emCima && !(Blocos.OPACO[f.b[i + PLANO] & 255] && h00 + h10 + h01 + h11 >= 4)) {
            float gx = h00 + h01 - h10 - h11, gz = h00 + h10 - h01 - h11;
            int fluxo = Math.abs(gx) + Math.abs(gz) < 0.04f ? 0 : 1 + (int) Math.round((Math.atan2(gz, gx) / (Math.PI * 2) + 1) * 16) % 16;
            saida.espaco();
            float[] hs = {h00, h01, h11, h10};
            for (int k = 0; k < 4; k++) {
                int px = CANTOS[3][k * 3], pz = CANTOS[3][k * 3 + 2], dx = px * 2 - 1, dz = pz * 2 - 1;
                int comeco = saida.n;
                vertice(px, hs[k], pz, ehAgua ? beira(dx, dz) * 254 : px * 32, ehAgua ? fluxo : pz * 32, fl, 3);
                if (ehAgua) saida.v[comeco + 3] = cor(tinta, 0.06f + fundura(dx, dz) * 0.94f);
            }
        }
        for (int l = 0; l < 4; l++) {
            int d = Dir.LADO_FACE[l], n = f.b[i + PASSO[d]];
            if (mesmoLiquido(n, id) || Blocos.OPACO[n & 255]) continue;
            float ha = l == 0 ? h10 : l == 1 ? h11 : l == 2 ? h01 : h00, hb = l == 0 ? h00 : l == 1 ? h10 : l == 2 ? h11 : h01;
            int[] c = CANTOS[d];
            saida.espaco();
            for (int k = 0; k < 4; k++) {
                float alt = k == 0 ? ha : k == 3 ? hb : 0;
                float o = 0.002f, px = c[k * 3], pz = c[k * 3 + 2];
                int comeco = saida.n;
                vertice(d == 0 ? o : d == 1 ? 1 - o : px, alt, d == 4 ? o : d == 5 ? 1 - o : pz, ehAgua ? 0 : k >= 2 ? 32 : 0, ehAgua ? 200 : 32 - alt * 32, fl, d);
                if (ehAgua) saida.v[comeco + 3] = cor(tinta, 0.35f);
            }
        }
        int baixo = f.b[i - PLANO];
        if (!mesmoLiquido(baixo, id) && !Blocos.OPACO[baixo & 255]) {
            saida.espaco();
            for (int k = 0; k < 4; k++) vertice(CANTOS[2][k * 3], 0.002f, CANTOS[2][k * 3 + 2], ehAgua ? 0 : k >= 2 ? 32 : 0, ehAgua ? 200 : k == 1 || k == 2 ? 32 : 0, fl, 2);
        }
        saida = antes;
        tinta = tintaAntes;
        cantosProntos = false;
    }

    // ------------------------------------------------------------------ visibilidade

    private final byte[] visto = new byte[4096];
    private final short[] fila = new short[4096];

    /** Descobre, com uma inundação pelos espaços não opacos, quais pares de faces da seção se enxergam. */
    private void calcularPassagens() {
        int opacos = 0;
        for (int yy = 0; yy < 16; yy++) {
            for (int zz = 0; zz < 16; zz++) {
                int j = Fatia.indice(0, yy, zz), k = yy << 8 | zz << 4;
                for (int xx = 0; xx < 16; xx++) {
                    boolean o = Blocos.OPACO[f.b[j + xx] & 255];
                    visto[k | xx] = (byte) (o ? 1 : 0);
                    if (o) opacos++;
                }
            }
        }
        if (opacos < 256) {
            passagens = (1L << 36) - 1;
            return;
        }
        long r = 0;
        if (opacos < 4096) {
            for (int c = 0; c < 4096; c++) {
                int cx = c & 15, cz = c >> 4 & 15, cy = c >> 8;
                if (visto[c] != 0 || cx > 0 && cx < 15 && cy > 0 && cy < 15 && cz > 0 && cz < 15) continue;
                int faces = 0, n = 0;
                fila[n++] = (short) c;
                visto[c] = 1;
                for (int q = 0; q < n; q++) {
                    int p = fila[q], px = p & 15, pz = p >> 4 & 15, py = p >> 8;
                    if (px == 0) faces |= 1;
                    if (px == 15) faces |= 2;
                    if (py == 0) faces |= 4;
                    if (py == 15) faces |= 8;
                    if (pz == 0) faces |= 16;
                    if (pz == 15) faces |= 32;
                    if (px > 0 && visto[p - 1] == 0) {
                        visto[p - 1] = 1;
                        fila[n++] = (short) (p - 1);
                    }
                    if (px < 15 && visto[p + 1] == 0) {
                        visto[p + 1] = 1;
                        fila[n++] = (short) (p + 1);
                    }
                    if (pz > 0 && visto[p - 16] == 0) {
                        visto[p - 16] = 1;
                        fila[n++] = (short) (p - 16);
                    }
                    if (pz < 15 && visto[p + 16] == 0) {
                        visto[p + 16] = 1;
                        fila[n++] = (short) (p + 16);
                    }
                    if (py > 0 && visto[p - 256] == 0) {
                        visto[p - 256] = 1;
                        fila[n++] = (short) (p - 256);
                    }
                    if (py < 15 && visto[p + 256] == 0) {
                        visto[p + 256] = 1;
                        fila[n++] = (short) (p + 256);
                    }
                }
                for (int a = 0; a < 6; a++) if ((faces >> a & 1) != 0) r |= (long) faces << a * 6;
            }
        }
        passagens = r;
    }
}
