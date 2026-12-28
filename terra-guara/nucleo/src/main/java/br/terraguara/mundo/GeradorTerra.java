package br.terraguara.mundo;

import br.terraguara.bloco.Blocos;
import br.terraguara.util.Mat;
import br.terraguara.util.Ruido;
import br.terraguara.util.Sorteio;

/**
 * Relevo da superfície: mar, praias, dunas com lagoas, chapadas, serras, rios, matas e campos.
 * Tudo é calculado só pela posição e pela semente, então qualquer chunk pode ser gerado em qualquer ordem.
 */
public final class GeradorTerra implements Gerador {
    static final int MAR = 48;

    private final long semente;
    private final Ruido continente, erosao, temperatura, umidade, colinas, cristas, rios, mesas, dunas, torcao, tunelA, tunelB, salao, boca, detalhe;
    private final Estruturas estruturas;

    /** Resultado do cálculo de uma coluna do mapa. */
    static final class Coluna {
        double altura, montanha, chapada, pantano, duna, rio, temp, umid;
        Bioma bioma;
    }

    public GeradorTerra(long semente) {
        this.semente = semente;
        Sorteio s = new Sorteio(semente ^ 0x7E44A6AAL);
        continente = new Ruido(s.longo());
        erosao = new Ruido(s.longo());
        temperatura = new Ruido(s.longo());
        umidade = new Ruido(s.longo());
        colinas = new Ruido(s.longo());
        cristas = new Ruido(s.longo());
        rios = new Ruido(s.longo());
        mesas = new Ruido(s.longo());
        dunas = new Ruido(s.longo());
        torcao = new Ruido(s.longo());
        tunelA = new Ruido(s.longo());
        tunelB = new Ruido(s.longo());
        salao = new Ruido(s.longo());
        boca = new Ruido(s.longo());
        detalhe = new Ruido(s.longo());
        estruturas = new Estruturas(semente, this);
    }

    // ------------------------------------------------------------------ relevo

    void coluna(int x, int z, Coluna c) {
        double tx = x + torcao.em(x / 210.0, z / 210.0) * 34, tz = z + torcao.em(x / 210.0 + 91.7, z / 210.0 - 44.2) * 34;
        double perto = Math.exp(-(x * (double) x + z * (double) z) / (330.0 * 330.0));
        double cont = continente.fractal(tx / 900, tz / 900, 3) * 1.5 + 0.2 + perto * 0.55;
        double ero = erosao.fractal(tx / 620, tz / 620, 2) * 1.7;
        double t = temperatura.fractal(x / 1000.0, z / 1000.0, 2) * 1.9;
        double u = umidade.fractal(x / 820.0, z / 820.0, 2) * 1.9;
        c.temp = t;
        c.umid = u;

        double h;
        if (cont < -0.2) h = Mat.misturar(46.5f, 25, Mat.suave(-0.2f, -0.75f, (float) cont));
        else if (cont < -0.02) h = Mat.misturar(46.5f, 51.5f, (float) ((cont + 0.2) / 0.18));
        else h = 51.5 + Math.min(1, (cont + 0.02) / 0.8) * 8;
        double terra = Mat.suave(-0.12f, 0.12f, (float) cont);

        double morro = Mat.misturar(3f, 13f, Mat.suave(-0.3f, 0.5f, (float) -ero));
        h += colinas.fractal(tx / 165, tz / 165, 4) * morro * (0.35 + 0.65 * terra) * 1.5;

        c.montanha = Mat.suave(0.34f, 0.72f, (float) -ero) * terra * (1 - perto);
        if (c.montanha > 0) h += c.montanha * Math.pow(cristas.cristas(tx / 250, tz / 250, 4), 1.6) * 74;

        double seco = Mat.suave(0.35f, 0.0f, (float) u);
        c.chapada = Mat.suave(0.12f, 0.3f, (float) mesas.em(x / 640.0 + 300, z / 640.0)) * terra * seco * (1 - c.montanha) * (1 - perto);
        if (c.chapada > 0) {
            double n = mesas.fractal(tx / 120, tz / 120, 2) * 1.5;
            h += c.chapada * (Mat.suave(0.02f, 0.13f, (float) n) * 23 + Mat.suave(0.38f, 0.46f, (float) n) * 11);
        }

        c.duna = Mat.suave(0.16f, 0.3f, (float) dunas.em(x / 560.0, z / 560.0 + 77)) * terra * Mat.suave(0.5f, 0.2f, (float) u)
                * Mat.suave(-0.3f, 0.0f, (float) t) * (1 - c.montanha) * (1 - c.chapada) * (1 - perto);
        if (c.duna > 0) {
            double r = 1 - Math.abs(dunas.em(tx / 46, tz / 88));
            double alt = 44.4 + r * r * 11 + detalhe.em(x / 24.0, z / 24.0) * 0.8;
            h = Mat.misturar((float) h, (float) alt, (float) c.duna);
        }

        c.pantano = Mat.suave(0.4f, 0.62f, (float) u) * Mat.suave(-0.1f, 0.25f, (float) ero) * Mat.suave(-0.1f, 0.15f, (float) t) * terra * (1 - perto);
        if (c.pantano > 0) h = Mat.misturar((float) h, (float) (48.4 + detalhe.fractal(x / 38.0, z / 38.0, 2) * 5), (float) c.pantano);

        double largura = 1 - 0.75 * c.montanha;
        c.rio = (1 - Mat.suave((float) (0.018 * largura), (float) (0.075 * largura), (float) Math.abs(rios.em(tx / 430, tz / 430))))
                * terra * (1 - c.duna) * (1 - 0.6 * c.montanha);
        if (c.rio > 0 && h > 43) h = Mat.misturar((float) h, 43.2f, (float) c.rio);
        c.altura = Mat.limitar((float) h, 8, Chunk.ALTURA - 14);

        if (c.duna > 0.5) c.bioma = Bioma.LENCOIS;
        else if (cont < 0.02 && h < 51.2) c.bioma = h < 45.5 ? Bioma.OCEANO : Bioma.PRAIA;
        else if (c.montanha > 0.45 && h > 72) c.bioma = Bioma.SERRA;
        else if (c.pantano > 0.5) c.bioma = Bioma.PANTANAL;
        else if (c.chapada > 0.5) c.bioma = Bioma.CHAPADA;
        else if (t < -0.27) c.bioma = Bioma.ARAUCARIAS;
        else if (u > 0.2) c.bioma = Bioma.MATA;
        else if (u < -0.36) c.bioma = Bioma.CAATINGA;
        else c.bioma = Bioma.CERRADO;
    }

    int alturaEm(int x, int z) {
        Coluna c = new Coluna();
        coluna(x, z, c);
        return (int) c.altura;
    }

    @Override
    public Bioma biomaEm(int x, int z) {
        Coluna c = new Coluna();
        coluna(x, z, c);
        return c.bioma;
    }

    // ------------------------------------------------------------------ cavernas

    private static final int GX = 5, GY = 33;

    /** Amostra os três ruídos de caverna numa grade 4x4x4 e devolve [túnel A, túnel B, salão]. */
    private double[][] amostrarCavernas(int cx, int cz) {
        double[][] r = new double[3][GX * GX * GY];
        for (int iy = 0, i = 0; iy < GY; iy++) {
            for (int iz = 0; iz < GX; iz++) {
                for (int ix = 0; ix < GX; ix++, i++) {
                    double x = cx * 16 + ix * 4, y = iy * 4, z = cz * 16 + iz * 4;
                    r[0][i] = tunelA.em(x / 47, y / 31, z / 47);
                    r[1][i] = tunelB.em(x / 47, y / 31, z / 47);
                    r[2][i] = salao.em(x / 62, y / 30, z / 62);
                }
            }
        }
        return r;
    }

    private static double interpolar(double[] g, int x, int y, int z) {
        int ix = x >> 2, iy = y >> 2, iz = z >> 2, i = (iy * GX + iz) * GX + ix;
        double fx = (x & 3) / 4.0, fy = (y & 3) / 4.0, fz = (z & 3) / 4.0;
        int dy = GX * GX;
        double a = g[i] + (g[i + 1] - g[i]) * fx, b = g[i + GX] + (g[i + GX + 1] - g[i + GX]) * fx;
        double c = g[i + dy] + (g[i + dy + 1] - g[i + dy]) * fx, d = g[i + dy + GX] + (g[i + dy + GX + 1] - g[i + dy + GX]) * fx;
        double p = a + (b - a) * fz, q = c + (d - c) * fz;
        return p + (q - p) * fy;
    }

    private boolean ehCaverna(double a, double b, double s, int y, int altura, double entrada) {
        if (y < 4) return false;
        int teto = altura - y;
        if (altura < MAR + 2 && teto < 9) return false;
        double raio = 0.0085 + Math.max(0, 40 - y) * 0.00012;
        if (teto < 6) {
            if (entrada < 0.22) return false;
            raio *= 1.15;
        }
        if (a * a + b * b < raio) return true;
        return y < 42 && teto > 10 && s > 0.36 + Math.max(0, y - 26) * 0.012;
    }

    /** O chão desta posição foi comido por uma caverna? Usado para não plantar árvores no ar. */
    boolean cavado(int x, int y, int z, int altura) {
        double a = tunelA.em(x / 47.0, y / 31.0, z / 47.0), b = tunelB.em(x / 47.0, y / 31.0, z / 47.0);
        double folga = boca.em(x / 95.0, z / 95.0) + 0.06;
        return ehCaverna(a * 0.92, b * 0.92, 0, y, altura, folga);
    }

    // ------------------------------------------------------------------ chunk

    @Override
    public Chunk gerar(int cx, int cz) {
        Chunk c = new Chunk(cx, cz);
        int bx = cx * 16, bz = cz * 16;
        Coluna[] col = new Coluna[18 * 18];
        for (int z = 0; z < 18; z++) {
            for (int x = 0; x < 18; x++) coluna(bx + x - 1, bz + z - 1, col[z * 18 + x] = new Coluna());
        }
        double[][] cav = amostrarCavernas(cx, cz);
        for (int z = 0; z < 16; z++) {
            for (int x = 0; x < 16; x++) {
                Coluna k = col[(z + 1) * 18 + x + 1];
                int alt = (int) k.altura, i = z << 4 | x;
                double inclina = Math.max(Math.abs(col[(z + 1) * 18 + x].altura - col[(z + 1) * 18 + x + 2].altura),
                        Math.abs(col[z * 18 + x + 1].altura - col[(z + 2) * 18 + x + 1].altura));
                c.bioma[i] = (byte) k.bioma.ordinal();
                c.corCapim[i] = corDoCapim(k, bx + x, bz + z);
                c.corAgua[i] = corDaAgua(k);
                camadas(c, k, x, z, bx + x, bz + z, alt, inclina);
                double entrada = boca.em((bx + x) / 95.0, (bz + z) / 95.0);
                for (int y = 4; y <= alt; y++) {
                    if (!ehCaverna(interpolar(cav[0], x, y, z), interpolar(cav[1], x, y, z), interpolar(cav[2], x, y, z), y, alt, entrada)) continue;
                    int id = c.estado(x, y, z) & 255;
                    if (id == Blocos.AGUA || id == Blocos.ROCHA_MAE) continue;
                    c.escrever(x, y, z, y <= 9 ? Blocos.LAVA : 0);
                }
            }
        }
        minerios(c, new Sorteio(Sorteio.posicao(semente, cx, 11, cz)));
        estruturas.construir(c);
        arvores(c);
        plantas(c, col, new Sorteio(Sorteio.posicao(semente, cx, 23, cz)));
        animais(c, col, new Sorteio(Sorteio.posicao(semente, cx, 31, cz)));
        c.recontar();
        Luz.inicial(c);
        return c;
    }

    private int corDoCapim(Coluna k, int x, int z) {
        int base = k.bioma.capim;
        double seca = Mat.limitar((float) (-k.umid * 0.5 + k.temp * 0.25), -0.4f, 0.4f);
        double v = detalhe.em(x / 60.0, z / 60.0) * 0.07;
        int r = canal((base >> 16 & 255) * (1 + seca * 0.28 + v)), g = canal((base >> 8 & 255) * (1 - Math.abs(seca) * 0.06 + v)), b = canal((base & 255) * (1 - seca * 0.35 + v));
        return r << 16 | g << 8 | b;
    }

    private static int corDaAgua(Coluna k) {
        int a = k.bioma.agua, claro = Bioma.LENCOIS.agua;
        double t = k.duna;
        return canal((a >> 16 & 255) * (1 - t) + (claro >> 16 & 255) * t) << 16 | canal((a >> 8 & 255) * (1 - t) + (claro >> 8 & 255) * t) << 8
                | canal((a & 255) * (1 - t) + (claro & 255) * t);
    }

    private static int canal(double v) {
        return v < 0 ? 0 : v > 255 ? 255 : (int) v;
    }

    private void camadas(Chunk c, Coluna k, int x, int z, int wx, int wz, int alt, double inclina) {
        long r = Sorteio.posicao(semente, wx, 5, wz);
        int variacao = (int) (r & 3);
        int topo = Blocos.GRAMA, meio = Blocos.TERRA, grossura = 3 + (variacao >> 1), rocha = Blocos.PEDRA;
        double mancha = detalhe.em(wx / 22.0, wz / 22.0);
        switch (k.bioma) {
            case OCEANO -> {
                topo = mancha > 0.3 ? Blocos.CASCALHO : mancha < -0.35 ? Blocos.ARGILA : Blocos.AREIA;
                meio = topo;
            }
            case PRAIA -> topo = meio = Blocos.AREIA;
            case LENCOIS -> {
                topo = meio = Blocos.AREIA_BRANCA;
                grossura = 7;
            }
            case CAATINGA -> {
                topo = mancha > 0.25 ? Blocos.GRAMA : mancha < -0.32 ? Blocos.AREIA : Blocos.TERRA_SECA;
                if (topo == Blocos.AREIA) meio = Blocos.AREIA;
            }
            case MATA -> topo = mancha > -0.05 ? Blocos.SERRAPILHEIRA : Blocos.GRAMA;
            case PANTANAL -> {
                topo = alt < MAR ? Blocos.LAMA : Blocos.GRAMA;
                meio = Blocos.LAMA;
            }
            case CHAPADA -> {
                rocha = Blocos.QUARTZITO;
                if (inclina > 4) topo = meio = Blocos.QUARTZITO;
                else grossura = 2;
            }
            case SERRA -> {
                if (inclina > 3.2 || alt > 98 + variacao) topo = meio = Blocos.PEDRA;
                else grossura = 1 + (variacao >> 1);
            }
            default -> { }
        }
        if (k.bioma != Bioma.CHAPADA && k.bioma != Bioma.SERRA && inclina > 5.5) topo = meio = Blocos.PEDRA;
        if (alt < MAR && (topo == Blocos.GRAMA || topo == Blocos.SERRAPILHEIRA || topo == Blocos.TERRA_SECA)) {
            topo = meio = mancha > 0.25 ? Blocos.CASCALHO : mancha < -0.3 ? Blocos.ARGILA : Blocos.AREIA;
        }
        if (k.rio > 0.55 && alt <= MAR && topo == Blocos.GRAMA) topo = Blocos.AREIA;
        int basalto = 14 + (int) (detalhe.em(wx / 30.0, wz / 30.0) * 5);
        for (int y = 0; y <= Math.max(alt, MAR - 1); y++) {
            int e;
            if (y == 0 || y < 3 && (r >> y * 4 & 15) < 9 - y * 3) e = Blocos.ROCHA_MAE;
            else if (y > alt) e = Blocos.AGUA;
            else if (y == alt) e = topo;
            else if (y > alt - grossura) e = meio;
            else if ((meio == Blocos.AREIA || meio == Blocos.AREIA_BRANCA) && y > alt - grossura - 3) e = Blocos.ARENITO;
            else if (rocha == Blocos.QUARTZITO && y > 46) e = Blocos.QUARTZITO;
            else if (y < basalto) e = Blocos.BASALTO;
            else e = Blocos.PEDRA;
            c.escrever(x, y, z, e);
        }
    }

    private void minerios(Chunk c, Sorteio s) {
        veios(c, s, Blocos.TERRA, 5, 22, 20, 90);
        veios(c, s, Blocos.CASCALHO, 5, 20, 10, 80);
        veios(c, s, Blocos.ARGILA, 2, 14, 36, 60);
        veios(c, s, Blocos.QUARTZITO, 4, 24, 20, 70);
        veios(c, s, Blocos.MIN_CARVAO, 15, 10, 8, 110);
        veios(c, s, Blocos.MIN_COBRE, 10, 8, 18, 78);
        veios(c, s, Blocos.MIN_FERRO, 11, 7, 5, 64);
        veios(c, s, Blocos.MIN_OURO, 3, 6, 5, 30);
        veios(c, s, Blocos.MIN_TOPAZIO, 2, 4, 4, 17);
        if (s.chance(0.4f)) veios(c, s, Blocos.MIN_TOPAZIO, 1, 6, 4, 13);
    }

    private static void veios(Chunk c, Sorteio s, int id, int quantos, int tamanho, int de, int ate) {
        for (int v = 0; v < quantos; v++) {
            double x = s.real() * 16, y = s.entre(de, ate), z = s.real() * 16;
            double a = s.real() * Math.PI * 2, dx = Math.cos(a) * 0.55, dz = Math.sin(a) * 0.55, dy = (s.real() - 0.5) * 0.5;
            for (int i = 0; i < tamanho; i++) {
                int raio = tamanho > 12 && i % 3 == 1 ? 1 : 0;
                for (int k = 0; k <= raio * 6; k++) {
                    int px = (int) x + (k > 0 ? br.terraguara.util.Dir.X[k - 1] : 0), py = (int) y + (k > 0 ? br.terraguara.util.Dir.Y[k - 1] : 0);
                    int pz = (int) z + (k > 0 ? br.terraguara.util.Dir.Z[k - 1] : 0);
                    if ((px | pz) < 0 || px > 15 || pz > 15 || py < 2 || py >= Chunk.ALTURA) continue;
                    int e = c.estado(px, py, pz);
                    if (e == Blocos.PEDRA || e == Blocos.BASALTO || e == Blocos.QUARTZITO && id != Blocos.TERRA) c.escrever(px, py, pz, id);
                }
                x += dx + (s.real() - 0.5) * 0.9;
                y += dy + (s.real() - 0.5) * 0.9;
                z += dz + (s.real() - 0.5) * 0.9;
            }
        }
    }

    // ------------------------------------------------------------------ vegetação

    private void arvores(Chunk c) {
        Coluna k = new Coluna();
        Arvores.Escritor escritor = (x, y, z, estado, soNoVazio) -> {
            if (x >> 4 != c.cx || z >> 4 != c.cz || y < 1 || y >= Chunk.ALTURA) return;
            int atual = c.estado(x, y, z) & 255;
            if (soNoVazio ? atual == 0 : !Blocos.SOLIDO[atual] || Blocos.ehFolha(atual) || atual == Blocos.GRAMA || atual == Blocos.TERRA
                    || atual == Blocos.SERRAPILHEIRA) c.escrever(x, y, z, estado);
        };
        for (int oz = -1; oz <= 1; oz++) {
            for (int ox = -1; ox <= 1; ox++) {
                int cx = c.cx + ox, cz = c.cz + oz;
                Sorteio s = new Sorteio(Sorteio.posicao(semente, cx, 17, cz));
                for (int i = 0; i < 12; i++) {
                    int x = cx * 16 + s.ate(16), z = cz * 16 + s.ate(16);
                    float sorte = s.real();
                    long propria = s.longo();
                    coluna(x, z, k);
                    int alt = (int) k.altura;
                    if (alt < MAR || k.rio > 0.75) continue;
                    Arvores.Tipo tipo = arvoreDoBioma(k, sorte, i, propria);
                    if (tipo == null || estruturas.ocupado(x, z, 5) || cavado(x, alt, z, alt)) continue;
                    Arvores.plantar(escritor, tipo, x, alt + 1, z, new Sorteio(propria));
                }
            }
        }
    }

    private static Arvores.Tipo arvoreDoBioma(Coluna k, float sorte, int i, long r) {
        int q = (int) (r >>> 8 & 15);
        return switch (k.bioma) {
            case CERRADO -> i >= 3 || sorte > 0.5f ? null : q < 4 ? Arvores.Tipo.IPE_AMARELO : q < 6 ? Arvores.Tipo.IPE_ROXO : Arvores.Tipo.RETORCIDA;
            case MATA -> sorte > 0.85f ? null : i == 0 && q < 9 ? Arvores.Tipo.JATOBA : i > 8 ? null : q == 15 ? Arvores.Tipo.IPE_AMARELO : Arvores.Tipo.MATA;
            case ARAUCARIAS -> i >= 5 || sorte > 0.62f ? null : Arvores.Tipo.ARAUCARIA;
            case PANTANAL -> i >= 3 || sorte > 0.45f ? null : q < 9 ? Arvores.Tipo.BURITI : q < 13 ? Arvores.Tipo.IPE_ROXO : Arvores.Tipo.MATA;
            case PRAIA -> i >= 2 || sorte > 0.2f || k.altura < 49 ? null : Arvores.Tipo.BURITI;
            case LENCOIS -> i >= 1 || sorte > 0.1f || k.altura > 50 ? null : Arvores.Tipo.BURITI;
            case CHAPADA -> i >= 2 || sorte > 0.3f ? null : Arvores.Tipo.RETORCIDA;
            case SERRA -> i >= 2 || sorte > 0.35f || k.altura > 92 ? null : Arvores.Tipo.ARAUCARIA;
            case CAATINGA -> i >= 1 || sorte > 0.18f ? null : Arvores.Tipo.RETORCIDA;
            default -> null;
        };
    }

    private void plantas(Chunk c, Coluna[] col, Sorteio s) {
        for (int z = 0; z < 16; z++) {
            for (int x = 0; x < 16; x++) {
                Coluna k = col[(z + 1) * 18 + x + 1];
                int alt = (int) k.altura, y = alt + 1;
                float r = s.real();
                int tipo = s.ate(100);
                if (alt < MAR - 1) {
                    fundoDagua(c, k, x, z, alt, r, tipo);
                    continue;
                }
                if (y >= Chunk.ALTURA || c.estado(x, y, z) != 0) continue;
                int chao = c.estado(x, alt, z) & 255;
                if (chao == Blocos.GRAMA || chao == Blocos.SERRAPILHEIRA || chao == Blocos.TERRA_SECA) terrestre(c, k, x, y, z, chao, r, tipo);
                else if ((chao == Blocos.AREIA || chao == Blocos.AREIA_BRANCA) && r < 0.012f) c.escrever(x, y, z, tipo < 50 ? Blocos.GALHO_SECO : Blocos.SEMPRE_VIVA);
                int depois = c.estado(x, y, z) & 255;
                if (depois == 0 && alt == MAR - 1 + (alt >= MAR ? 1 : 0) && r > 0.86f && chao != Blocos.PEDRA && encostaNaAgua(c, x, alt, z)) {
                    int h = 1 + s.ate(3);
                    for (int i = 0; i < h; i++) c.escrever(x, y + i, z, Blocos.CANA);
                }
            }
        }
        for (int i = 0; i < 26; i++) {
            int x = s.ate(16), z = s.ate(16), y = s.entre(6, 46);
            if (c.estado(x, y, z) != 0 || !Blocos.OPACO[c.estado(x, y - 1, z) & 255]) continue;
            c.escrever(x, y, z, s.chance(0.7f) ? Blocos.COGUMELO_LUME : Blocos.COGUMELO);
        }
        if (s.chance(0.3f)) nascente(c, s);
    }

    private static boolean encostaNaAgua(Chunk c, int x, int y, int z) {
        return x > 0 && (c.estado(x - 1, y, z) & 255) == Blocos.AGUA || x < 15 && (c.estado(x + 1, y, z) & 255) == Blocos.AGUA
                || z > 0 && (c.estado(x, y, z - 1) & 255) == Blocos.AGUA || z < 15 && (c.estado(x, y, z + 1) & 255) == Blocos.AGUA;
    }

    private static void terrestre(Chunk c, Coluna k, int x, int y, int z, int chao, float r, int tipo) {
        int p = 0;
        switch (k.bioma) {
            case CERRADO, CHAPADA -> {
                if (r < 0.3f) p = tipo < 82 ? Blocos.CAPIM_ALTO : tipo < 88 ? Blocos.CALIANDRA : tipo < 94 ? Blocos.SEMPRE_VIVA : tipo < 97 ? Blocos.QUARESMEIRA : Blocos.LOBEIRA;
            }
            case MATA -> {
                if (r < 0.34f) p = tipo < 50 ? Blocos.SAMAMBAIA : tipo < 82 ? Blocos.CAPIM_ALTO : tipo < 90 ? Blocos.BROMELIA : tipo < 95 ? Blocos.COGUMELO : Blocos.QUARESMEIRA;
            }
            case ARAUCARIAS, SERRA -> {
                if (r < 0.2f) p = tipo < 70 ? Blocos.CAPIM_ALTO : tipo < 90 ? Blocos.SAMAMBAIA : tipo < 95 ? Blocos.QUARESMEIRA : Blocos.COGUMELO;
            }
            case PANTANAL -> {
                if (r < 0.36f) p = tipo < 85 ? Blocos.CAPIM_ALTO : tipo < 93 ? Blocos.SAMAMBAIA : Blocos.CALIANDRA;
            }
            case CAATINGA -> {
                if (r < 0.018f) {
                    int h = 2 + tipo % 3;
                    for (int i = 0; i < h; i++) c.escrever(x, y + i, z, Blocos.MANDACARU);
                    if (h > 2 && x > 1 && tipo % 2 == 0 && c.estado(x - 1, y + 1, z) == 0) {
                        c.escrever(x - 1, y + 1, z, Blocos.MANDACARU);
                        if (c.estado(x - 1, y + 2, z) == 0) c.escrever(x - 1, y + 2, z, Blocos.MANDACARU);
                    }
                    if (h > 2 && x < 14 && tipo % 3 == 0 && c.estado(x + 1, y + 1, z) == 0) c.escrever(x + 1, y + 1, z, Blocos.MANDACARU);
                    return;
                }
                if (r < 0.11f) p = tipo < 45 ? Blocos.GALHO_SECO : tipo < 85 ? Blocos.CAPIM_ALTO : Blocos.SEMPRE_VIVA;
            }
            default -> {
                if (r < 0.08f) p = Blocos.CAPIM_ALTO;
            }
        }
        if (p == 0) return;
        if (chao == Blocos.TERRA_SECA && p == Blocos.LOBEIRA) p = Blocos.GALHO_SECO;
        c.escrever(x, y, z, p == Blocos.LOBEIRA ? Blocos.estado(p, tipo % 2 == 0 ? 3 : 1) : p);
    }

    private static void fundoDagua(Chunk c, Coluna k, int x, int z, int alt, float r, int tipo) {
        int prof = MAR - 1 - alt;
        if ((c.estado(x, alt + 1, z) & 255) != Blocos.AGUA) return;
        if (k.bioma == Bioma.OCEANO && r < 0.13f && prof > 2) {
            if (tipo < 22 && prof < 16) {
                c.escrever(x, alt + 1, z, Blocos.CORAL);
            } else {
                int h = Math.min(prof - 1, 1 + tipo % 5);
                for (int i = 1; i <= h; i++) c.escrever(x, alt + i, z, Blocos.ALGA);
            }
        } else if (k.bioma != Bioma.OCEANO && r < 0.06f && prof >= 1) {
            c.escrever(x, alt + 1, z, Blocos.ALGA);
        }
        boolean calmo = k.bioma == Bioma.PANTANAL || k.bioma == Bioma.MATA;
        if (calmo && r > (k.bioma == Bioma.PANTANAL ? 0.86f : 0.94f) && prof <= 5 && c.estado(x, MAR, z) == 0) c.escrever(x, MAR, z, Blocos.VITORIA_REGIA);
    }

    /** Olho-d'água numa parede de pedra: vira cachoeira assim que o chunk entra no mundo. */
    private static void nascente(Chunk c, Sorteio s) {
        for (int t = 0; t < 30; t++) {
            int x = 1 + s.ate(14), z = 1 + s.ate(14), y = s.entre(14, 90);
            int e = c.estado(x, y, z);
            if (e != Blocos.PEDRA && e != Blocos.QUARTZITO) continue;
            if (!Blocos.OPACO[c.estado(x, y + 1, z) & 255] || !Blocos.OPACO[c.estado(x, y - 1, z) & 255]) continue;
            int livres = 0;
            for (int l = 0; l < 4; l++) if (c.estado(x + br.terraguara.util.Dir.LADO_X[l], y, z + br.terraguara.util.Dir.LADO_Z[l]) == 0) livres++;
            if (livres != 1) continue;
            c.escrever(x, y, z, Blocos.AGUA);
            c.ticksPendentes.add(new int[] {c.cx * 16 + x, y, c.cz * 16 + z, Blocos.AGUA, 5});
            return;
        }
    }

    // ------------------------------------------------------------------ animais

    private void animais(Chunk c, Coluna[] col, Sorteio s) {
        if (!s.chance(0.2f)) return;
        Coluna k = col[9 * 18 + 9];
        String[] opcoes = switch (k.bioma) {
            case CERRADO, CHAPADA -> new String[] {"ema", "ema", "guara", "capivara"};
            case PANTANAL -> new String[] {"capivara", "capivara", "arara", "guara"};
            case MATA -> new String[] {"arara", "arara", "capivara"};
            case ARAUCARIAS -> new String[] {"guara", "ema", "capivara"};
            case CAATINGA -> new String[] {"ema", "guara"};
            case OCEANO -> new String[] {"tambaqui"};
            default -> k.rio > 0.5 ? new String[] {"tambaqui", "capivara"} : null;
        };
        if (opcoes == null) return;
        String tipo = opcoes[s.ate(opcoes.length)];
        int bando = tipo.equals("guara") ? s.entre(1, 2) : s.entre(2, 4);
        for (int i = 0; i < bando; i++) {
            int x = 4 + s.ate(8), z = 4 + s.ate(8), alt = (int) col[(z + 1) * 18 + x + 1].altura;
            boolean agua = alt < MAR - 1;
            if (agua != tipo.equals("tambaqui")) continue;
            int y = agua ? MAR - 2 : alt + 1;
            if (!agua && (c.estado(x, y, z) & 255) != 0 && Blocos.SOLIDO[c.estado(x, y, z) & 255]) continue;
            c.nascimentos.add(new Chunk.Nascimento(tipo, c.cx * 16 + x + 0.5, tipo.equals("arara") ? y + 6 : y, c.cz * 16 + z + 0.5));
        }
    }

    // ------------------------------------------------------------------ início

    /** Centro (x, y, z) do arraial mais próximo, ou nulo se não houver nenhum por perto. */
    public int[] arraialMaisPerto(int x, int z) {
        return estruturas.arraialMaisPerto(x, z);
    }

    @Override
    public int[] pontoInicial() {
        Coluna k = new Coluna();
        for (int raio = 0; raio < 600; raio += 12) {
            for (int a = 0; a < 16; a++) {
                int x = (int) (Math.cos(a * Math.PI / 8) * raio), z = (int) (Math.sin(a * Math.PI / 8) * raio);
                coluna(x, z, k);
                int alt = (int) k.altura;
                boolean bom = k.bioma == Bioma.CERRADO || k.bioma == Bioma.MATA || k.bioma == Bioma.ARAUCARIAS || k.bioma == Bioma.PRAIA;
                if (bom && alt > MAR + 1 && k.rio < 0.3 && !cavado(x, alt, z, alt) && !estruturas.ocupado(x, z, 3)) return new int[] {x, alt + 1, z};
            }
        }
        return new int[] {0, alturaEm(0, 0) + 1, 0};
    }
}
