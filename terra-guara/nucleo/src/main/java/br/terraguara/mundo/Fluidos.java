package br.terraguara.mundo;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Forma;
import br.terraguara.util.Dir;

/**
 * Água e magma que escorrem. Variação 0 = nascente, 1 a 7 = correnteza cada vez mais rasa, 8 = caindo.
 */
final class Fluidos {
    static final int ATRASO_AGUA = 5, ATRASO_LAVA = 22;

    private Fluidos() {}

    static int atraso(int id) {
        return id == Blocos.LAVA ? ATRASO_LAVA : ATRASO_AGUA;
    }

    static void tick(Mundo m, int x, int y, int z) {
        int e = m.estado(x, y, z), id = e & 255, v = e >> 8;
        boolean lava = id == Blocos.LAVA;
        int passo = lava ? 2 : 1;
        if (lava && endurecer(m, x, y, z, v)) return;
        if (v != 0) {
            int novo = nivelIdeal(m, x, y, z, id, passo);
            if (novo < 0) {
                m.definir(x, y, z, 0);
                return;
            }
            if (novo != v) {
                m.definir(x, y, z, Blocos.estado(id, novo));
                v = novo;
            }
        }
        if (y > 0 && podeEntrar(m, x, y - 1, z)) {
            entrar(m, x, y - 1, z, id, 8);
            if (v != 0) return;
        }
        if (v != 0 && m.id(x, y - 1, z) == id) return;
        int nivel = (v == 8 ? 0 : v) + passo;
        if (nivel > 7) return;
        int lados = ladosPreferidos(m, x, y, z);
        for (int l = 0; l < 4; l++) {
            int nx = x + Dir.LADO_X[l], nz = z + Dir.LADO_Z[l];
            if ((lados & 1 << l) != 0 && podeEntrar(m, nx, y, nz)) entrar(m, nx, y, nz, id, nivel);
        }
    }

    private static int nivelIdeal(Mundo m, int x, int y, int z, int id, int passo) {
        if (mesmo(m.estado(x, y + 1, z), id)) return 8;
        int menor = 99, nascentes = 0;
        for (int l = 0; l < 4; l++) {
            int e = m.estado(x + Dir.LADO_X[l], y, z + Dir.LADO_Z[l]);
            if (!mesmo(e, id)) continue;
            int v = (e & 255) == id ? e >> 8 : 0;
            if (v == 0) nascentes++;
            menor = Math.min(menor, v == 8 ? 0 : v);
        }
        if (id == Blocos.AGUA && nascentes >= 2) {
            int baixo = m.estado(x, y - 1, z);
            if (Blocos.SOLIDO[baixo & 255] || baixo == Blocos.AGUA) return 0;
        }
        int novo = menor + passo;
        return novo > 7 ? -1 : novo;
    }

    /** Plantas de dentro da água contam como nascente. */
    private static boolean mesmo(int estado, int id) {
        return (estado & 255) == id || id == Blocos.AGUA && Blocos.AGUADO[estado & 255];
    }

    static boolean podeEntrar(Mundo m, int x, int y, int z) {
        if (!m.carregado(x, z)) return false;
        Bloco b = m.bloco(x, y, z);
        if (b.id == 0) return true;
        return !b.solido && !b.encharcado && b.forma != Forma.LIQUIDO && b.forma != Forma.PORTAL && b.forma != Forma.ESCADA_DE_MAO;
    }

    private static void entrar(Mundo m, int x, int y, int z, int id, int nivel) {
        if (m.id(x, y, z) != 0) {
            if (id == Blocos.LAVA) m.eventos.som("chiado", x + 0.5, y + 0.5, z + 0.5, 0.6f, 1f);
            m.quebrar(x, y, z, null, id == Blocos.AGUA);
        }
        m.definir(x, y, z, Blocos.estado(id, nivel));
    }

    /** Magma encostado em água vira pedra; embaixo dele, a água é que endurece. */
    private static boolean endurecer(Mundo m, int x, int y, int z, int v) {
        for (int f = 0; f < 6; f++) {
            int nx = x + Dir.X[f], ny = y + Dir.Y[f], nz = z + Dir.Z[f];
            if (!Blocos.AGUADO[m.id(nx, ny, nz)]) continue;
            if (f == Dir.BAIXO) {
                m.definir(nx, ny, nz, Blocos.PEDRA);
            } else {
                m.definir(x, y, z, v == 0 ? Blocos.VIDRO_VULCANICO : Blocos.PEDRA_BRUTA);
            }
            m.eventos.som("chiado", x + 0.5, y + 0.5, z + 0.5, 0.8f, 1f);
            for (int i = 0; i < 8; i++) {
                m.eventos.particula(Eventos.Particula.FUMACA, x + m.sorteio.real(), y + 1.1, z + m.sorteio.real(), 0, 0.05, 0);
            }
            if (f != Dir.BAIXO) return true;
        }
        return false;
    }

    /** A correnteza prefere o caminho até o buraco mais próximo (até 4 blocos). Sem buraco, vai para todos os lados. */
    private static int ladosPreferidos(Mundo m, int x, int y, int z) {
        int melhor = 99, mascara = 0;
        for (int l = 0; l < 4; l++) {
            int nx = x + Dir.LADO_X[l], nz = z + Dir.LADO_Z[l];
            if (!passa(m, nx, y, nz)) continue;
            int d = distanciaAteBuraco(m, nx, y, nz, l, 1);
            if (d < melhor) {
                melhor = d;
                mascara = 0;
            }
            if (d == melhor) mascara |= 1 << l;
        }
        return mascara;
    }

    private static boolean passa(Mundo m, int x, int y, int z) {
        int e = m.estado(x, y, z);
        return podeEntrar(m, x, y, z) || Blocos.de(e).forma == Forma.LIQUIDO && e >> 8 != 0;
    }

    private static int distanciaAteBuraco(Mundo m, int x, int y, int z, int veio, int prof) {
        int baixo = m.estado(x, y - 1, z);
        if (podeEntrar(m, x, y - 1, z) || Blocos.de(baixo).forma == Forma.LIQUIDO) return prof;
        if (prof >= 4) return 50;
        int melhor = 50;
        for (int l = 0; l < 4; l++) {
            if (l == (veio + 2 & 3)) continue;
            int nx = x + Dir.LADO_X[l], nz = z + Dir.LADO_Z[l];
            if (passa(m, nx, y, nz)) melhor = Math.min(melhor, distanciaAteBuraco(m, nx, y, nz, l, prof + 1));
        }
        return melhor;
    }

    /** Altura visível do líquido em uma posição (0 a 1). */
    static double altura(int estado) {
        int v = estado >> 8;
        if (v == 0 || v == 8) return 0.88;
        return 0.88 - v * 0.108;
    }

    /** Empurrão da correnteza: aponta do nível mais alto para o mais baixo. */
    static void correnteza(Mundo m, int x, int y, int z, double[] saida) {
        saida[0] = saida[1] = 0;
        int e = m.estado(x, y, z), id = e & 255;
        if (Blocos.de(id).forma != Forma.LIQUIDO) return;
        double aqui = altura(e);
        for (int l = 0; l < 4; l++) {
            int v = m.estado(x + Dir.LADO_X[l], y, z + Dir.LADO_Z[l]);
            double d = 0;
            if ((v & 255) == id) d = aqui - altura(v);
            else if (podeEntrar(m, x + Dir.LADO_X[l], y, z + Dir.LADO_Z[l]) && e >> 8 != 0) d = 0.3;
            saida[0] += Dir.LADO_X[l] * d;
            saida[1] += Dir.LADO_Z[l] * d;
        }
        double n = Math.sqrt(saida[0] * saida[0] + saida[1] * saida[1]);
        if (n > 1e-4) {
            saida[0] /= n;
            saida[1] /= n;
        }
    }
}
