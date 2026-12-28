package br.terraguara.mundo;

import br.terraguara.bloco.Blocos;
import br.terraguara.util.Mat;
import br.terraguara.util.Ruido;
import br.terraguara.util.Sorteio;

/**
 * O Encante: ilhas flutuantes de pedra luminosa num fundo de rio sem fim. No centro fica a clareira do Mapinguari;
 * a chegada é sempre pela ilha do portal, ao sul.
 */
public final class GeradorEncante implements Gerador {
    /** Centro da arena e da ilha de chegada. */
    public static final int ARENA_Y = 64, CHEGADA_Z = 96;

    private final long semente;
    private final Ruido massa, falha, borda, mancha;

    public GeradorEncante(long semente) {
        this.semente = semente ^ 0x3C0A7EE5L;
        Sorteio s = new Sorteio(this.semente);
        massa = new Ruido(s.longo());
        falha = new Ruido(s.longo());
        borda = new Ruido(s.longo());
        mancha = new Ruido(s.longo());
    }

    @Override
    public Bioma biomaEm(int x, int z) {
        return Bioma.ENCANTE;
    }

    @Override
    public int[] pontoInicial() {
        return new int[] {0, ARENA_Y + 1, CHEGADA_Z + 5};
    }

    private double densidade(double x, double y, double z) {
        double faixa = 1 - Math.abs(y - 58) / 46;
        if (faixa <= 0) return -1;
        double n = massa.em(x / 58, y / 34, z / 58) + 0.45 * falha.em(x / 23, y / 17, z / 23);
        return n * 1.35 - 0.28 - (1 - faixa) * 0.75;
    }

    @Override
    public Chunk gerar(int cx, int cz) {
        Chunk c = new Chunk(cx, cz);
        java.util.Arrays.fill(c.bioma, (byte) Bioma.ENCANTE.ordinal());
        java.util.Arrays.fill(c.corCapim, Bioma.ENCANTE.capim);
        java.util.Arrays.fill(c.corAgua, Bioma.ENCANTE.agua);
        double[] g = new double[5 * 5 * 33];
        for (int iy = 0, i = 0; iy < 33; iy++) {
            for (int iz = 0; iz < 5; iz++) for (int ix = 0; ix < 5; ix++) g[i++] = densidade(cx * 16 + ix * 4, iy * 4, cz * 16 + iz * 4);
        }
        for (int z = 0; z < 16; z++) {
            for (int x = 0; x < 16; x++) {
                int wx = cx * 16 + x, wz = cz * 16 + z;
                double arena = Math.hypot(wx, wz), chegada = Math.hypot(wx, wz - CHEGADA_Z), ondula = borda.em(wx / 9.0, wz / 9.0) * 3;
                for (int y = 1; y < Chunk.ALTURA - 8; y++) {
                    boolean solido = interpolar(g, x, y, z) > 0;
                    if (arena < 46) {
                        double fundo = ARENA_Y - 3 - (30 - arena - ondula) * 0.8;
                        solido = y <= ARENA_Y && y > fundo && arena + ondula < 30 || arena > 38 && solido;
                    } else if (chegada < 22) {
                        double fundo = ARENA_Y - 2 - (13 - chegada - ondula) * 0.9;
                        solido = y <= ARENA_Y && y > fundo && chegada + ondula < 13;
                    }
                    if (solido) c.escrever(x, y, z, Blocos.PEDRA_ENCANTADA);
                }
            }
        }
        superficie(c, new Sorteio(Sorteio.posicao(semente, cx, 41, cz)));
        ponte(c);
        arena(c);
        arvores(c);
        portal(c);
        c.recontar();
        Luz.inicial(c);
        return c;
    }

    private static double interpolar(double[] g, int x, int y, int z) {
        int ix = x >> 2, iy = y >> 2, iz = z >> 2, i = (iy * 5 + iz) * 5 + ix;
        double fx = (x & 3) / 4.0, fy = (y & 3) / 4.0, fz = (z & 3) / 4.0;
        double a = g[i] + (g[i + 1] - g[i]) * fx, b = g[i + 5] + (g[i + 6] - g[i + 5]) * fx;
        double c = g[i + 25] + (g[i + 26] - g[i + 25]) * fx, d = g[i + 30] + (g[i + 31] - g[i + 30]) * fx;
        double p = a + (b - a) * fz, q = c + (d - c) * fz;
        return p + (q - p) * fy;
    }

    private void superficie(Chunk c, Sorteio s) {
        for (int z = 0; z < 16; z++) {
            for (int x = 0; x < 16; x++) {
                int wx = c.cx * 16 + x, wz = c.cz * 16 + z;
                for (int y = Chunk.ALTURA - 10; y > 2; y--) {
                    int aqui = c.estado(x, y, z), cima = c.estado(x, y + 1, z), baixo = c.estado(x, y - 1, z);
                    if (aqui == Blocos.PEDRA_ENCANTADA && cima == 0) {
                        c.escrever(x, y, z, Blocos.SOLO_ENCANTADO);
                        float r = s.real();
                        if (Math.hypot(wx, wz) > 30 && r < 0.16f) c.escrever(x, y + 1, z, r < 0.12f ? Blocos.RAIZ_LUME : Blocos.COGUMELO_LUME);
                        if (mancha.em(wx / 14.0, wz / 14.0) > 0.42 && r > 0.6f && Math.hypot(wx, wz) > 34) c.escrever(x, y, z, Blocos.CRISTAL_ENCANTE);
                    } else if (aqui == Blocos.PEDRA_ENCANTADA && baixo == 0 && s.chance(0.03f)) {
                        int h = s.entre(1, 4);
                        for (int i = 1; i <= h && y - i > 1 && c.estado(x, y - i, z) == 0; i++) c.escrever(x, y - i, z, i == h ? Blocos.CRISTAL_ENCANTE : Blocos.PEDRA_ENCANTADA);
                    }
                }
            }
        }
        for (int v = 0; v < 6; v++) {
            int x = s.ate(16), y = s.entre(20, 90), z = s.ate(16);
            for (int i = 0; i < 7; i++) {
                int px = x + s.entre(-1, 1), py = y + s.entre(-1, 1), pz = z + s.entre(-1, 1);
                if ((px | pz) >= 0 && px < 16 && pz < 16 && c.estado(px, py, pz) == Blocos.PEDRA_ENCANTADA) {
                    c.escrever(px, py, pz, v == 0 ? Blocos.MIN_TOPAZIO : Blocos.AMETISTA);
                }
            }
        }
    }

    /** Passarela de vitórias-régias de pedra entre a chegada e a arena. */
    private static void ponte(Chunk c) {
        for (int z = 26; z < CHEGADA_Z - 8; z++) {
            int curva = (int) Math.round(Math.sin(z * 0.09) * 6);
            for (int x = curva - 1; x <= curva + 1; x++) {
                if (x >> 4 != c.cx || z >> 4 != c.cz) continue;
                boolean borda = x != curva;
                if ((c.estado(x, ARENA_Y, z) & 255) == 0) c.escrever(x, ARENA_Y, z, borda && z % 5 == 0 ? Blocos.CRISTAL_ENCANTE : Blocos.PEDRA_ENCANTADA);
                for (int y = 1; y <= 4; y++) c.escrever(x, ARENA_Y + y, z, 0);
            }
        }
    }

    private static void arena(Chunk c) {
        for (int z = 0; z < 16; z++) {
            for (int x = 0; x < 16; x++) {
                int wx = c.cx * 16 + x, wz = c.cz * 16 + z;
                double d = Math.hypot(wx, wz);
                if (d < 27) for (int y = 1; y < 24; y++) c.escrever(x, ARENA_Y + y, z, 0);
                if (d < 4.5) c.escrever(x, ARENA_Y, z, d < 1.5 ? Blocos.AMETISTA : (wx + wz & 1) == 0 ? Blocos.PEDRA_LAVRADA : Blocos.PEDRA_ENCANTADA);
            }
        }
        for (int i = 0; i < 8; i++) {
            int px = (int) Math.round(Math.cos(i * Math.PI / 4 + 0.39) * 20), pz = (int) Math.round(Math.sin(i * Math.PI / 4 + 0.39) * 20);
            for (int k = 0; k < 4; k++) {
                int x = px + (k & 1), z = pz + (k >> 1);
                if (x >> 4 != c.cx || z >> 4 != c.cz) continue;
                for (int y = 1; y <= 7 + i % 3; y++) c.escrever(x, ARENA_Y + y, z, y == 7 + i % 3 ? Blocos.CRISTAL_ENCANTE : Blocos.TRONCO_ENCANTADO);
            }
        }
        if (c.cx == 0 && c.cz == 0) c.escrever(0, ARENA_Y + 1, 0, Blocos.ALTAR);
    }

    private static void portal(Chunk c) {
        for (int z = -2; z <= 2; z++) {
            for (int x = -2; x <= 2; x++) {
                int wz = CHEGADA_Z + z;
                if (x >> 4 != c.cx || wz >> 4 != c.cz) continue;
                boolean dentro = Math.abs(x) < 2 && Math.abs(z) < 2;
                c.escrever(x, ARENA_Y - 1, wz, Blocos.PEDRA_ENCANTADA);
                c.escrever(x, ARENA_Y, wz, dentro ? Blocos.PORTAL : Blocos.AMETISTA);
                for (int y = 1; y < 8; y++) c.escrever(x, ARENA_Y + y, wz, 0);
            }
        }
    }

    private void arvores(Chunk c) {
        Arvores.Escritor escritor = (x, y, z, estado, soNoVazio) -> {
            if (x >> 4 != c.cx || z >> 4 != c.cz || y < 1 || y >= Chunk.ALTURA) return;
            int atual = c.estado(x, y, z) & 255;
            if (atual == 0 || !soNoVazio && !Blocos.SOLIDO[atual]) c.escrever(x, y, z, estado);
        };
        for (int oz = -1; oz <= 1; oz++) {
            for (int ox = -1; ox <= 1; ox++) {
                int cx = c.cx + ox, cz = c.cz + oz;
                Sorteio s = new Sorteio(Sorteio.posicao(semente, cx, 53, cz));
                for (int i = 0; i < 2; i++) {
                    int x = cx * 16 + s.ate(16), z = cz * 16 + s.ate(16);
                    long propria = s.longo();
                    double d = Math.hypot(x, z), dc = Math.hypot(x, z - CHEGADA_Z);
                    int y;
                    if (dc < 22) {
                        if (dc < 6 || dc > 10 || Math.abs(x) < 4) continue;
                        y = ARENA_Y;
                    } else if (d < 50) {
                        continue;
                    } else {
                        y = topoDaIlha(x, z);
                    }
                    if (y > 0) Arvores.plantar(escritor, Arvores.Tipo.ENCANTADA, x, y + 1, z, new Sorteio(propria));
                }
            }
        }
    }

    private int topoDaIlha(int x, int z) {
        int gx = Math.floorDiv(x, 4) * 4, gz = Math.floorDiv(z, 4) * 4;
        double fx = (x - gx) / 4.0, fz = (z - gz) / 4.0;
        double antes = -1;
        for (int y = 104; y >= 24; y -= 4) {
            double a = densidade(gx, y, gz) * (1 - fx) + densidade(gx + 4, y, gz) * fx;
            double b = densidade(gx, y, gz + 4) * (1 - fx) + densidade(gx + 4, y, gz + 4) * fx;
            double d = a * (1 - fz) + b * fz;
            if (d > 0.05 && antes < 0) {
                double t = d / (d - antes);
                return Mat.piso(y + t * 4 - 0.01);
            }
            antes = d;
        }
        return -1;
    }
}
