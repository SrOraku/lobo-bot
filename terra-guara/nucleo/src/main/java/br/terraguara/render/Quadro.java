package br.terraguara.render;

import br.terraguara.util.Sorteio;

/** Tela de pintura de 32x32 pontos: ruídos que se repetem nas bordas, paletas e formas simples. */
final class Quadro {
    static final int N = 32;
    /** Cores ARGB, linha por linha, de cima para baixo. */
    final int[] p = new int[N * N];
    private final long semente;

    interface Pincel {
        int cor(int x, int y);
    }

    Quadro(String nome) {
        semente = Sorteio.misturar(nome.hashCode() * 31L + 7);
    }

    // ------------------------------------------------------------------ ruído

    private float acaso(int x, int y, int canal) {
        return Sorteio.posicaoReal(semente, x, canal, y);
    }

    /** Valor fixo entre 0 e 1 para um número qualquer. */
    float dado(int n) {
        return acaso(n, 77, 99);
    }

    /** Ruído suave de 0 a 1 com {@code cel} células na largura, emendando nas bordas. */
    float ruido(float x, float y, int cel, int canal) {
        return ruido(x, y, cel, cel, canal);
    }

    float ruido(float x, float y, int cx, int cy, int canal) {
        float fx = x * cx / N, fy = y * cy / N;
        int x0 = (int) Math.floor(fx), y0 = (int) Math.floor(fy);
        float tx = fx - x0, ty = fy - y0;
        tx = tx * tx * (3 - 2 * tx);
        ty = ty * ty * (3 - 2 * ty);
        int xa = Math.floorMod(x0, cx), xb = Math.floorMod(x0 + 1, cx), ya = Math.floorMod(y0, cy), yb = Math.floorMod(y0 + 1, cy);
        float a = acaso(xa, ya, canal), b = acaso(xb, ya, canal), c = acaso(xa, yb, canal), d = acaso(xb, yb, canal);
        return a + (b - a) * tx + (c - a + (a - b - c + d) * tx) * ty;
    }

    float fractal(float x, float y, int cel, int oitavas, int canal) {
        float s = 0, amp = 1, soma = 0;
        for (int i = 0; i < oitavas; i++) {
            s += ruido(x, y, cel << i, canal + i * 13) * amp;
            soma += amp;
            amp *= 0.55f;
        }
        return s / soma;
    }

    /** Células irregulares: [0] distância ao centro mais próximo, [1] distância até a divisa, [2] número da célula. */
    float[] celulas(float x, float y, int cx, int cy, int canal) {
        float fx = x * cx / N, fy = y * cy / N, px = 0, py = 0, d1 = 9, qual = 0;
        int x0 = (int) Math.floor(fx), y0 = (int) Math.floor(fy);
        for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
                float[] c = centro(x0 + i, y0 + j, cx, cy, canal);
                float dx = c[0] - fx, dy = c[1] - fy, d = dx * dx + dy * dy;
                if (d >= d1) continue;
                d1 = d;
                px = c[0];
                py = c[1];
                qual = c[2];
            }
        }
        float borda = 9;
        for (int j = -2; j <= 2; j++) {
            for (int i = -2; i <= 2; i++) {
                float[] c = centro(x0 + i, y0 + j, cx, cy, canal);
                float dx = c[0] - px, dy = c[1] - py, n = (float) Math.sqrt(dx * dx + dy * dy);
                if (n < 1e-4f) continue;
                borda = Math.min(borda, ((px + c[0]) / 2 - fx) * dx / n + ((py + c[1]) / 2 - fy) * dy / n);
            }
        }
        return new float[] {(float) Math.sqrt(d1), borda, qual};
    }

    private float[] centro(int i, int j, int cx, int cy, int canal) {
        int mi = Math.floorMod(i, cx), mj = Math.floorMod(j, cy);
        return new float[] {i + 0.15f + 0.7f * acaso(mi, mj, canal), j + 0.15f + 0.7f * acaso(mi, mj, canal + 1), acaso(mi, mj, canal + 2)};
    }

    // ------------------------------------------------------------------ cor

    static int opaco(int rgb) {
        return rgb | 0xFF000000;
    }

    static int misturar(int a, int b, float t) {
        t = Math.max(0, Math.min(1, t));
        int r = 0;
        for (int s = 0; s < 32; s += 8) {
            int ca = a >>> s & 255, cb = b >>> s & 255;
            r |= Math.round(ca + (cb - ca) * t) << s;
        }
        return r;
    }

    /** Clareia (f maior que 1) ou escurece sem mexer na transparência. */
    static int luz(int c, float f) {
        int r = Math.min(255, Math.round((c >> 16 & 255) * f)), g = Math.min(255, Math.round((c >> 8 & 255) * f)), b = Math.min(255, Math.round((c & 255) * f));
        return c & 0xFF000000 | r << 16 | g << 8 | b;
    }

    static int alfa(int c, int a) {
        return c & 0xFFFFFF | a << 24;
    }

    private static final int[] PONTILHADO = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};

    /** Escolhe uma cor da paleta (t de 0 a 1), com um leve pontilhado entre um tom e outro. */
    static int paleta(float t, int x, int y, int... cores) {
        float v = t * (cores.length - 1) + (PONTILHADO[(y & 3) * 4 + (x & 3)] / 16f - 0.47f) * 0.55f + 0.5f;
        return opaco(cores[Math.max(0, Math.min(cores.length - 1, (int) Math.floor(v)))]);
    }

    // ------------------------------------------------------------------ pintura

    Quadro tudo(Pincel f) {
        for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) p[y * N + x] = f.cor(x, y);
        return this;
    }

    /** Repinta por cima; o pincel devolve 0 para deixar como está. */
    Quadro sobre(Pincel f) {
        for (int y = 0; y < N; y++) {
            for (int x = 0; x < N; x++) {
                int c = f.cor(x, y);
                if (c >>> 24 != 0) p[y * N + x] = c;
            }
        }
        return this;
    }

    int em(int x, int y) {
        return x < 0 || y < 0 || x >= N || y >= N ? 0 : p[y * N + x];
    }

    int volta(int x, int y) {
        return p[(y & N - 1) * N + (x & N - 1)];
    }

    void por(int x, int y, int c) {
        if (x >= 0 && y >= 0 && x < N && y < N) p[y * N + x] = c;
    }

    void porVolta(int x, int y, int c) {
        p[(y & N - 1) * N + (x & N - 1)] = c;
    }

    /** Escurece ou clareia um ponto que já existe. */
    void tom(int x, int y, float f) {
        int c = em(x, y);
        if (c != 0) por(x, y, luz(c, f));
    }

    Quadro caixa(int x0, int y0, int x1, int y1, int cor) {
        for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) por(x, y, opaco(cor));
        return this;
    }

    /** Traço com espessura, de um ponto a outro; a cor vai de {@code c0} até {@code c1}. */
    Quadro traco(float x0, float y0, float x1, float y1, float larg, int c0, int c1) {
        float dx = x1 - x0, dy = y1 - y0, n = Math.max(1e-4f, dx * dx + dy * dy);
        int xi = (int) Math.floor(Math.min(x0, x1) - larg), xf = (int) Math.ceil(Math.max(x0, x1) + larg);
        int yi = (int) Math.floor(Math.min(y0, y1) - larg), yf = (int) Math.ceil(Math.max(y0, y1) + larg);
        for (int y = yi; y <= yf; y++) {
            for (int x = xi; x <= xf; x++) {
                float t = Math.max(0, Math.min(1, ((x + 0.5f - x0) * dx + (y + 0.5f - y0) * dy) / n));
                float ex = x + 0.5f - x0 - dx * t, ey = y + 0.5f - y0 - dy * t;
                if (ex * ex + ey * ey <= larg * larg / 4) por(x, y, misturar(opaco(c0), opaco(c1), t));
            }
        }
        return this;
    }

    Quadro traco(float x0, float y0, float x1, float y1, float larg, int cor) {
        return traco(x0, y0, x1, y1, larg, cor, cor);
    }

    /** Elipse com volume: mais clara em cima à esquerda, mais escura embaixo à direita. */
    Quadro bola(float cx, float cy, float rx, float ry, int cor) {
        return bola(cx, cy, rx, ry, cor, 0.32f);
    }

    Quadro bola(float cx, float cy, float rx, float ry, int cor, float volume) {
        for (int y = (int) Math.floor(cy - ry); y <= cy + ry; y++) {
            for (int x = (int) Math.floor(cx - rx); x <= cx + rx; x++) {
                float dx = (x + 0.5f - cx) / rx, dy = (y + 0.5f - cy) / ry;
                if (dx * dx + dy * dy > 1) continue;
                por(x, y, luz(opaco(cor), 1 - (dx * 0.6f + dy * 0.8f) * volume));
            }
        }
        return this;
    }

    /** Polígono preenchido; os pontos vêm em pares x, y. O volume clareia o alto e escurece a base. */
    Quadro poligono(int cor, float volume, float... v) {
        float y0 = 99, y1 = -99, x0 = 99, x1 = -99;
        for (int i = 0; i < v.length; i += 2) {
            x0 = Math.min(x0, v[i]);
            x1 = Math.max(x1, v[i]);
            y0 = Math.min(y0, v[i + 1]);
            y1 = Math.max(y1, v[i + 1]);
        }
        for (int y = (int) Math.floor(y0); y <= y1; y++) {
            for (int x = (int) Math.floor(x0); x <= x1; x++) {
                float px = x + 0.5f, py = y + 0.5f;
                boolean dentro = false;
                for (int i = 0, j = v.length - 2; i < v.length; j = i, i += 2) {
                    if (v[i + 1] > py != v[j + 1] > py && px < (v[j] - v[i]) * (py - v[i + 1]) / (v[j + 1] - v[i + 1]) + v[i]) dentro = !dentro;
                }
                if (!dentro) continue;
                float t = ((py - y0) / Math.max(1, y1 - y0) - 0.5f) * 1.4f + ((px - x0) / Math.max(1, x1 - x0) - 0.5f) * 0.6f;
                por(x, y, luz(opaco(cor), 1 - t * volume));
            }
        }
        return this;
    }

    /** Contorno de tinta em volta de tudo que foi pintado, como numa xilogravura. */
    Quadro contorno(int cor) {
        int[] antes = p.clone();
        for (int y = 0; y < N; y++) {
            for (int x = 0; x < N; x++) {
                if (antes[y * N + x] >>> 24 != 0) continue;
                boolean perto = x > 0 && antes[y * N + x - 1] >>> 24 != 0 || x < N - 1 && antes[y * N + x + 1] >>> 24 != 0
                        || y > 0 && antes[(y - 1) * N + x] >>> 24 != 0 || y < N - 1 && antes[(y + 1) * N + x] >>> 24 != 0;
                if (perto) p[y * N + x] = opaco(cor);
            }
        }
        return this;
    }

    /** Copia outra tela por cima. */
    Quadro colar(Quadro o) {
        for (int i = 0; i < p.length; i++) if (o.p[i] >>> 24 != 0) p[i] = o.p[i];
        return this;
    }

    Quadro igual(Quadro o) {
        System.arraycopy(o.p, 0, p, 0, p.length);
        return this;
    }
}
