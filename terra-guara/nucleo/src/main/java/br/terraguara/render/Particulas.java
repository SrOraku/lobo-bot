package br.terraguara.render;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.item.Item;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import br.terraguara.util.Sorteio;

/** Partículas: lascas de blocos, fumaça, fogos de artifício, vaga-lumes... Só enfeite, sem efeito no jogo. */
public final class Particulas {
    private static final int MAX = 2400;
    private static final int[] CAMADAS = new int[Eventos.Particula.values().length];

    static {
        for (Eventos.Particula p : Eventos.Particula.values()) CAMADAS[p.ordinal()] = Pilhas.camada("p_" + p.name().toLowerCase(java.util.Locale.ROOT));
    }

    private final float[] vx = new float[MAX], vy = new float[MAX], vz = new float[MAX], vida = new float[MAX], total = new float[MAX], tam = new float[MAX], giro = new float[MAX], gira = new float[MAX];
    private final float[] peso = new float[MAX], arrasto = new float[MAX], cresce = new float[MAX], u = new float[MAX], v = new float[MAX], ceu = new float[MAX], fogo = new float[MAX];
    private final double[] x = new double[MAX], y = new double[MAX], z = new double[MAX];
    private final int[] cor = new int[MAX], camada = new int[MAX];
    /** 1 lasca de bloco, 2 brilha, 4 bate no chão, 8 pisca, 16 deixa rastro, 32 lasca de item. */
    private final byte[] modo = new byte[MAX];
    private int n;
    private final Sorteio s = new Sorteio(System.nanoTime());
    public int limite = MAX;
    private final float[] luz = new float[2];

    public void limpar() {
        n = 0;
    }

    private int nova(double px, double py, double pz, double dx, double dy, double dz, float dura, float tamanho, int rgb, int qual, int m) {
        int i = n < Math.min(limite, MAX) ? n++ : s.ate(Math.max(1, n));
        x[i] = px;
        y[i] = py;
        z[i] = pz;
        vx[i] = (float) dx;
        vy[i] = (float) dy;
        vz[i] = (float) dz;
        vida[i] = total[i] = dura;
        tam[i] = tamanho;
        cor[i] = rgb;
        camada[i] = qual;
        modo[i] = (byte) m;
        giro[i] = gira[i] = 0;
        peso[i] = 0;
        arrasto[i] = 0.6f;
        cresce[i] = 0;
        ceu[i] = -1;
        return i;
    }

    /** Velocidades em blocos por tick, como no resto do jogo. */
    public void emitir(Eventos.Particula p, double px, double py, double pz, double dx, double dy, double dz) {
        int c = CAMADAS[p.ordinal()];
        dx *= 20;
        dy *= 20;
        dz *= 20;
        switch (p) {
            case FUMACA -> {
                int t = s.entre(60, 130), i = nova(px, py, pz, dx + s.normal() * 0.12, dy + 0.35, dz + s.normal() * 0.12, s.real(0.9f, 1.7f), s.real(0.10f, 0.19f), t << 16 | t << 8 | t, c, 0);
                cresce[i] = 0.14f;
                giro[i] = s.real() * 6;
                gira[i] = s.normal() * 0.5f;
            }
            case POEIRA -> {
                int i = nova(px, py, pz, dx, dy, dz, s.real(0.6f, 1.1f), s.real(0.16f, 0.30f), 0xC9B08A, c, 0);
                cresce[i] = 0.35f;
                arrasto[i] = 0.2f;
                giro[i] = s.real() * 6;
            }
            case SOPRO -> {
                int i = nova(px, py, pz, dx, dy, dz, 0.7f, 0.3f, 0xF4F0E6, c, 0);
                cresce[i] = 0.9f;
                arrasto[i] = 0.2f;
            }
            case FAISCA -> {
                int i = nova(px, py, pz, dx, dy, dz, s.real(0.35f, 0.8f), s.real(0.03f, 0.055f), 0xFFC24A, c, 2 | 4);
                peso[i] = 7;
            }
            case FOGO -> {
                int i = nova(px, py, pz, dx + s.normal() * 0.15, dy + 0.6, dz + s.normal() * 0.15, s.real(0.4f, 0.75f), s.real(0.10f, 0.18f), 0xFFFFFF, c, 2);
                cresce[i] = -0.12f;
            }
            case BOLHA -> {
                int i = nova(px, py, pz, dx + s.normal() * 0.1, dy + 0.8, dz + s.normal() * 0.1, s.real(0.7f, 1.4f), s.real(0.04f, 0.09f), 0xFFFFFF, c, 0);
                gira[i] = 0;
            }
            case CORACAO -> nova(px, py, pz, dx, dy + 0.7, dz, 1.1f, 0.15f, 0xFFFFFF, c, 2);
            case RESPINGO, CHUVA -> {
                int i = nova(px, py, pz, dx, dy, dz, s.real(0.35f, 0.7f), s.real(0.04f, 0.075f), 0xFFFFFF, c, 4);
                peso[i] = 12;
            }
            case ENCANTO -> {
                int i = nova(px, py, pz, dx + s.normal() * 0.2, dy + 0.15, dz + s.normal() * 0.2, s.real(0.9f, 1.8f), s.real(0.05f, 0.11f), s.chance(0.7f) ? 0x7FF2D6 : 0xC9A2FF, c, 2 | 8);
                gira[i] = s.normal() * 2;
            }
            case FOLHA -> {
                int i = nova(px, py, pz, dx, dy, dz, s.real(3f, 6f), s.real(0.07f, 0.11f), 0xFFD02E, c, 4);
                peso[i] = 1.1f;
                arrasto[i] = 0.12f;
                giro[i] = s.real() * 6;
                gira[i] = s.normal() * 2.4f;
            }
            case CRITICO -> {
                int i = nova(px, py, pz, s.normal() * 1.6, s.real() * 1.8, s.normal() * 1.6, s.real(0.25f, 0.5f), s.real(0.08f, 0.15f), 0xFFFFFF, c, 2);
                giro[i] = s.real() * 6;
            }
            case NOTA -> {
                // A velocidade x traz a altura da nota, que escolhe a cor.
                double a = dx / 20 * Math.PI * 2;
                int rr = (int) (165 + 90 * Math.cos(a)), gg = (int) (165 + 90 * Math.cos(a - 2.1)), bb = (int) (165 + 90 * Math.cos(a + 2.1));
                nova(px, py, pz, s.normal() * 0.2, 0.9, s.normal() * 0.2, 1.2f, 0.17f, rr << 16 | gg << 8 | bb, c, 2);
            }
            case ESTRELA -> nova(px, py, pz, dx, dy, dz, 0.9f, 0.09f, 0xFFF3B0, c, 2 | 8);
            case VAGALUME -> {
                int i = nova(px, py, pz, s.normal() * 0.35, s.normal() * 0.2, s.normal() * 0.35, s.real(3f, 6f), 0.045f, 0xFFFFFF, c, 2 | 8);
                arrasto[i] = 0.95f;
            }
        }
    }

    /** Pétala ou folha que se solta de uma árvore. */
    public void folha(double px, double py, double pz, int rgb) {
        emitir(Eventos.Particula.FOLHA, px, py, pz, s.normal() * 0.02, -0.02, s.normal() * 0.02);
        if (n > 0) cor[n - 1] = rgb;
    }

    /** Pedacinhos da textura de um bloco. */
    public void lascas(int estado, double px, double py, double pz, int qtd, float forca, int capim) {
        int id = estado & 255;
        if (id == 0 || !Blocos.existe(id)) return;
        Bloco b = Blocos.de(id);
        int qual = b.texVariacao != null ? Texturas.camada(b.textura(0, estado >> 8)) : Texturas.FACES[id][qtd > 8 ? 0 : 1];
        if (id == Blocos.LAJE_MADEIRA || id == Blocos.LAJE_PEDRA) qual = Texturas.camada(Blocos.texturaDeVariante(id, estado >> 9 & 3));
        if (id == Blocos.ESCADA_MADEIRA || id == Blocos.ESCADA_PEDRA) qual = Texturas.camada(Blocos.texturaDeVariante(id, estado >> 11 & 3));
        int tinta = b.tinta == 0 || id == Blocos.GRAMA ? 0xFFFFFF : capim;
        for (int k = 0; k < qtd; k++) {
            double ox = (s.real() - 0.5) * 0.9 * Math.min(1, forca), oy = (s.real() - 0.5) * 0.9 * Math.min(1, forca), oz = (s.real() - 0.5) * 0.9 * Math.min(1, forca);
            int i = nova(px + ox, py + oy, pz + oz, ox * 3.4 * forca + s.normal() * 0.5, oy * 2.6 * forca + 1.6 * forca, oz * 3.4 * forca + s.normal() * 0.5, s.real(0.45f, 1.0f), s.real(0.05f, 0.095f), tinta, qual, 1 | 4);
            peso[i] = 15;
            arrasto[i] = 0.75f;
            u[i] = s.ate(4) * 0.25f;
            v[i] = s.ate(4) * 0.25f;
        }
    }

    /** Farelos do que está sendo comido. */
    public void farelos(Item item, double px, double py, double pz, double dx, double dy, double dz) {
        if (!Pilhas.tem(item.chave)) return;
        for (int k = 0; k < 4; k++) {
            int i = nova(px, py, pz, dx + s.normal() * 0.6, dy + s.real() * 1.2, dz + s.normal() * 0.6, s.real(0.4f, 0.7f), 0.045f, 0xFFFFFF, Pilhas.camada(item.chave), 4 | 32);
            peso[i] = 12;
            u[i] = 0.25f + s.ate(4) * 0.125f;
            v[i] = 0.25f + s.ate(4) * 0.125f;
        }
    }

    private static final int[] FESTA = {0xFF5A4A, 0xFFC93C, 0x5AE07A, 0x5AB0FF, 0xFF8AD0, 0xFFF3D0, 0xB07AFF};

    /** Rojão: estouro em bola, estrela, coração ou bandeirinha, com chuva de faíscas. */
    public void fogos(double px, double py, double pz, int semente) {
        Sorteio r = new Sorteio(semente);
        int forma = r.ate(5), c1 = FESTA[r.ate(FESTA.length)], c2 = FESTA[r.ate(FESTA.length)], qual = CAMADAS[Eventos.Particula.ESTRELA.ordinal()];
        float a0 = r.real() * 6.28f, cg = (float) Math.cos(a0), sg = (float) Math.sin(a0);
        int qtd = limite < 1000 ? 90 : 190;
        for (int k = 0; k < qtd; k++) {
            double dx, dy, dz;
            float q = (float) k / qtd * 6.2832f;
            if (forma <= 1) {
                double h = 1 - 2.0 * (k + 0.5) / qtd, rr = Math.sqrt(1 - h * h), a = k * 2.39996;
                double f = forma == 1 && k % 3 == 0 ? 0.5 : 1;
                dx = Math.cos(a) * rr * f;
                dy = h * f;
                dz = Math.sin(a) * rr * f;
            } else {
                double fx, fy;
                if (forma == 2) {
                    double rr = 0.62 + 0.38 * Math.cos(5 * q);
                    fx = Math.sin(q) * rr * 1.1;
                    fy = Math.cos(q) * rr * 1.1;
                } else if (forma == 3) {
                    fx = Math.pow(Math.sin(q), 3);
                    fy = (13 * Math.cos(q) - 5 * Math.cos(2 * q) - 2 * Math.cos(3 * q) - Math.cos(4 * q)) / 16;
                } else {
                    double lado = k % 5, t = r.real();
                    fx = lado < 1 ? t * 1.6 - 0.8 : lado < 2 ? -0.8 : lado < 3 ? 0.8 : lado < 4 ? t * 0.8 - 0.8 : t * 0.8;
                    fy = lado < 1 ? 0.9 : lado < 3 ? t * 1.9 - 1 : lado < 4 ? t * 0.7 - 1 : -0.3 - t * 0.7;
                }
                dx = fx * cg;
                dy = fy;
                dz = fx * sg;
            }
            double forca = 17 + r.real() * 1.6;
            int i = nova(px, py, pz, dx * forca, dy * forca, dz * forca, 1.4f + r.real(), 0.40f + r.real() * 0.12f, k % 4 == 0 ? c2 : c1, qual, 2 | 8 | (limite > 1000 && k % 2 == 0 ? 16 : 0));
            peso[i] = 2.6f;
            arrasto[i] = 0.09f;
            cresce[i] = -0.13f;
        }
        // Clarão no meio, que some num piscar de olhos.
        int c = nova(px, py, pz, 0, 0, 0, 0.22f, 2.2f, 0xFFF6DC, qual, 2);
        cresce[c] = 9;
    }

    // ------------------------------------------------------------------ simulação e desenho

    void desenhar(Renderizador r, Mundo m, Camera cam, float dt) {
        for (int i = n - 1; i >= 0; i--) {
            vida[i] -= dt;
            if (vida[i] <= 0) {
                n--;
                if (i != n) mover(n, i);
                continue;
            }
            float f = (float) Math.pow(arrasto[i], dt);
            vx[i] *= f;
            vz[i] *= f;
            vy[i] = vy[i] * f - peso[i] * dt;
            double nx = x[i] + vx[i] * dt, ny = y[i] + vy[i] * dt, nz = z[i] + vz[i] * dt;
            if ((modo[i] & 4) != 0) {
                if (Blocos.SOLIDO[m.id(Mat.piso(x[i]), Mat.piso(ny), Mat.piso(z[i]))]) {
                    ny = vy[i] < 0 ? Mat.piso(ny) + 1.02 : y[i];
                    vy[i] = 0;
                    vx[i] *= 0.5f;
                    vz[i] *= 0.5f;
                    gira[i] = 0;
                    if (Blocos.SOLIDO[m.id(Mat.piso(x[i]), Mat.piso(ny), Mat.piso(z[i]))]) ny = y[i];
                }
                if (Blocos.SOLIDO[m.id(Mat.piso(nx), Mat.piso(ny), Mat.piso(z[i]))]) nx = x[i];
                if (Blocos.SOLIDO[m.id(Mat.piso(nx), Mat.piso(ny), Mat.piso(nz))]) nz = z[i];
            }
            x[i] = nx;
            y[i] = ny;
            z[i] = nz;
            giro[i] += gira[i] * dt;
            tam[i] = Math.max(0.005f, tam[i] + cresce[i] * dt);
            boolean brilha = (modo[i] & 2) != 0;
            if (!brilha && (ceu[i] < 0 || s.ate(8) == 0)) {
                DesenhoEntidades.luzEm(m, nx, ny, nz, luz);
                ceu[i] = luz[0];
                fogo[i] = luz[1];
            }
            float q = vida[i] / total[i], a = (modo[i] & 1) != 0 || (modo[i] & 32) != 0 ? 1 : Math.min(1, q * 3);
            if ((modo[i] & 8) != 0) a *= 0.55f + 0.45f * (float) Math.sin(vida[i] * 17 + i);
            if (camada[i] == CAMADAS[Eventos.Particula.VAGALUME.ordinal()]) {
                a = Math.max(0, (float) Math.sin(vida[i] * 2.6f + i)) * Math.min(1, q * 4);
                vx[i] += s.normal() * dt * 1.6f;
                vy[i] += s.normal() * dt * 1.0f;
                vz[i] += s.normal() * dt * 1.6f;
            }
            boolean lasca = (modo[i] & 1) != 0, farelo = (modo[i] & 32) != 0;
            float px = (float) (nx - cam.x), py = (float) (ny - cam.y), pz = (float) (nz - cam.z);
            if (px * px + py * py + pz * pz > 90 * 90 && !brilha) continue;
            int c = LoteMundo.cor(cor[i], a), inf = LoteMundo.info(Math.max(0, ceu[i]), fogo[i], camada[i], brilha);
            if (lasca || farelo) {
                float l = lasca ? 0.25f : 0.125f;
                (lasca ? r.loteBlocos : r.lote).placa(cam, px, py, pz, tam[i], giro[i], u[i], v[i], u[i] + l, v[i] + l, c, inf);
            } else {
                r.lote.placa(cam, px, py, pz, tam[i], giro[i], 0, 0, 1, 1, c, inf);
                if ((modo[i] & 16) != 0) {
                    r.lote.fita(cam, nx, ny, nz, nx - vx[i] * 0.09, ny - vy[i] * 0.09, nz - vz[i] * 0.09, tam[i] * 0.4f, cor[i], a * 0.5f, 1, 1, true);
                }
            }
        }
    }

    private final float[][] campos = {vx, vy, vz, vida, total, tam, giro, gira, peso, arrasto, cresce, u, v, ceu, fogo};

    private void mover(int a, int b) {
        x[b] = x[a];
        y[b] = y[a];
        z[b] = z[a];
        for (float[] c : campos) c[b] = c[a];
        cor[b] = cor[a];
        camada[b] = camada[a];
        modo[b] = modo[a];
    }

    public int quantas() {
        return n;
    }
}
