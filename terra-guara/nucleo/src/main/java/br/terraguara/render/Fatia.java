package br.terraguara.render;

import br.terraguara.bloco.Blocos;
import br.terraguara.mundo.Chunk;
import br.terraguara.mundo.LeitorBlocos;
import br.terraguara.mundo.Mundo;

/**
 * Cópia de uma seção de 16³ blocos com um bloco de borda para cada lado. A malha é montada em outra thread a partir
 * dela, sem travar o jogo nem ler o mundo enquanto ele muda.
 */
final class Fatia implements LeitorBlocos {
    static final int L = 18, PLANO = L * L;

    final char[] b = new char[L * L * L];
    final byte[] luz = new byte[L * L * L];
    final int[] capim = new int[PLANO], agua = new int[PLANO];
    /** Profundidade da água a partir da superfície que aparece nesta seção, em blocos. */
    final byte[] fundo = new byte[PLANO];
    int x0, y0, z0;

    static int indice(int x, int y, int z) {
        return (y + 1) * PLANO + (z + 1) * L + x + 1;
    }

    /** Copia do mundo. Os oito chunks em volta precisam estar carregados. */
    void copiar(Mundo m, int cx, int s, int cz) {
        x0 = cx * 16;
        y0 = s * 16;
        z0 = cz * 16;
        Chunk[] v = new Chunk[9];
        for (int i = 0; i < 9; i++) v[i] = m.chunk(cx - 1 + i % 3, cz - 1 + i / 3);
        for (int y = -1; y <= 16; y++) {
            int wy = y0 + y;
            for (int z = -1; z <= 16; z++) {
                int linha = z < 0 ? 0 : z > 15 ? 6 : 3, i = indice(-1, y, z);
                if (wy < 0 || wy >= Chunk.ALTURA) {
                    for (int x = 0; x < L; x++) {
                        b[i + x] = (char) (wy < 0 ? Blocos.ROCHA_MAE : 0);
                        luz[i + x] = (byte) (wy < 0 ? 0 : 0xF0);
                    }
                    continue;
                }
                int k = wy << 8 | (z & 15) << 4;
                b[i] = (char) v[linha].blocos[k | 15];
                luz[i] = v[linha].luz[k | 15];
                short[] meio = v[linha + 1].blocos;
                for (int x = 0; x < 16; x++) b[i + 1 + x] = (char) meio[k | x];
                System.arraycopy(v[linha + 1].luz, k, luz, i + 1, 16);
                b[i + 17] = (char) v[linha + 2].blocos[k];
                luz[i + 17] = v[linha + 2].luz[k];
            }
        }
        for (int z = -1; z <= 16; z++) {
            int linha = z < 0 ? 0 : z > 15 ? 6 : 3;
            for (int x = -1; x <= 16; x++) {
                Chunk c = v[linha + (x < 0 ? 0 : x > 15 ? 2 : 1)];
                int col = (z & 15) << 4 | x & 15, i = (z + 1) * L + x + 1;
                capim[i] = c.corCapim[col];
                agua[i] = c.corAgua[col];
                fundo[i] = 0;
                for (int y = 16; y >= -1; y--) {
                    if (!Blocos.AGUADO[b[indice(x, y, z)] & 255]) continue;
                    int f = 0;
                    for (int wy = y0 + y; wy > 0 && f < 14 && Blocos.AGUADO[c.blocos[wy << 8 | col] & 255]; wy--) f++;
                    fundo[i] = (byte) f;
                    break;
                }
            }
        }
    }

    /** Um bloco sozinho no ar, com luz plena, para ícones, itens na mão e blocos caindo. */
    void isolar(int estado, int emCima) {
        x0 = y0 = z0 = 0;
        java.util.Arrays.fill(b, (char) 0);
        java.util.Arrays.fill(luz, (byte) 0xF0);
        java.util.Arrays.fill(capim, 0x8DB848);
        java.util.Arrays.fill(agua, 0x2C93A3);
        java.util.Arrays.fill(fundo, (byte) 3);
        b[indice(0, 0, 0)] = (char) estado;
        b[indice(0, 1, 0)] = (char) emCima;
    }

    @Override
    public int estado(int x, int y, int z) {
        return b[indice(x - x0, y - y0, z - z0)];
    }
}
