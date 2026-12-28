package br.terraguara.mundo;

import br.terraguara.bloco.Blocos;
import br.terraguara.util.Dir;

/**
 * Iluminação por inundação em dois canais (céu e blocos), atualizada só onde algo mudou.
 * Cada passo perde 1 de força, ou mais em blocos que seguram a luz; a do céu desce sem perder nada no ar.
 */
public final class Luz {
    private static final int CEU = 4, BLOCO = 0;

    private final Mundo mundo;
    private long[] fila = new long[1 << 13], retirar = new long[1 << 12];
    private int nFila, nRetirar;
    private Chunk ultimo;

    Luz(Mundo mundo) {
        this.mundo = mundo;
    }

    private static long empacotar(int x, int y, int z, int nivel) {
        return (long) x << 38 | (long) (z & 0x3FFFFFF) << 12 | (long) y << 4 | nivel;
    }

    private void incluir(int x, int y, int z, int nivel) {
        if (nFila == fila.length) fila = java.util.Arrays.copyOf(fila, nFila * 2);
        fila[nFila++] = empacotar(x, y, z, nivel);
    }

    private void incluirRetirada(int x, int y, int z, int nivel) {
        if (nRetirar == retirar.length) retirar = java.util.Arrays.copyOf(retirar, nRetirar * 2);
        retirar[nRetirar++] = empacotar(x, y, z, nivel);
    }

    private Chunk chunk(int x, int z) {
        int cx = x >> 4, cz = z >> 4;
        if (ultimo == null || ultimo.cx != cx || ultimo.cz != cz) ultimo = mundo.chunk(cx, cz);
        return ultimo;
    }

    private static int ler(Chunk c, int i, int canal) {
        return c.luz[i] >> canal & 15;
    }

    private void escrever(Chunk c, int x, int y, int z, int i, int canal, int nivel) {
        c.luz[i] = (byte) (canal == CEU ? c.luz[i] & 0x0F | nivel << 4 : c.luz[i] & 0xF0 | nivel);
        mundo.sujarMalha(c, x, y, z);
    }

    /** Chamado logo depois de um bloco mudar. */
    void aoMudar(int x, int y, int z, int antes, int depois) {
        int op0 = Blocos.OPACIDADE[antes & 255], op1 = Blocos.OPACIDADE[depois & 255];
        int em0 = Blocos.luzDe(antes), em1 = Blocos.luzDe(depois);
        ultimo = null;
        if (op0 != op1 || em0 != em1) refazer(x, y, z, BLOCO, em1);
        if (op0 != op1) refazer(x, y, z, CEU, 0);
    }

    private void refazer(int x, int y, int z, int canal, int emissao) {
        Chunk c = chunk(x, z);
        if (c == null) return;
        nFila = nRetirar = 0;
        int i = Chunk.indice(x, y, z), nivel = ler(c, i, canal);
        if (nivel > 0) {
            escrever(c, x, y, z, i, canal, 0);
            incluirRetirada(x, y, z, nivel);
            apagar(canal);
        }
        if (emissao > 0) {
            escrever(c, x, y, z, i, canal, emissao);
            incluir(x, y, z, emissao);
        }
        if (canal == CEU && y == Chunk.ALTURA - 1) {
            int op = Blocos.OPACIDADE[c.blocos[i] & 255], novo = op == 0 ? 15 : 15 - Math.max(1, op);
            if (novo > 0) {
                escrever(c, x, y, z, i, canal, novo);
                incluir(x, y, z, novo);
            }
        }
        for (int f = 0; f < 6; f++) {
            int vx = x + Dir.X[f], vy = y + Dir.Y[f], vz = z + Dir.Z[f];
            if (vy < 0 || vy >= Chunk.ALTURA) continue;
            Chunk v = chunk(vx, vz);
            if (v == null) continue;
            int n = ler(v, Chunk.indice(vx, vy, vz), canal);
            if (n > 1) incluir(vx, vy, vz, n);
        }
        espalhar(canal);
    }

    private void apagar(int canal) {
        for (int k = 0; k < nRetirar; k++) {
            long e = retirar[k];
            int x = (int) (e >> 38), z = (int) (e << 26 >> 38), y = (int) (e >> 4) & 255, nivel = (int) e & 15;
            for (int f = 0; f < 6; f++) {
                int vx = x + Dir.X[f], vy = y + Dir.Y[f], vz = z + Dir.Z[f];
                if (vy < 0 || vy >= Chunk.ALTURA) continue;
                Chunk c = chunk(vx, vz);
                if (c == null) continue;
                int i = Chunk.indice(vx, vy, vz), n = ler(c, i, canal);
                if (n == 0) continue;
                if (n < nivel || canal == CEU && f == Dir.BAIXO && nivel == 15 && n == 15) {
                    escrever(c, vx, vy, vz, i, canal, 0);
                    incluirRetirada(vx, vy, vz, n);
                    int em = canal == BLOCO ? Blocos.luzDe(c.blocos[i] & 0xFFFF) : 0;
                    if (em > 0) {
                        escrever(c, vx, vy, vz, i, canal, em);
                        incluir(vx, vy, vz, em);
                    }
                } else {
                    incluir(vx, vy, vz, n);
                }
            }
        }
        nRetirar = 0;
    }

    private void espalhar(int canal) {
        for (int k = 0; k < nFila; k++) {
            long e = fila[k];
            int x = (int) (e >> 38), z = (int) (e << 26 >> 38), y = (int) (e >> 4) & 255, nivel = (int) e & 15;
            Chunk aqui = chunk(x, z);
            if (aqui == null || ler(aqui, Chunk.indice(x, y, z), canal) != nivel) continue;
            for (int f = 0; f < 6; f++) {
                int vx = x + Dir.X[f], vy = y + Dir.Y[f], vz = z + Dir.Z[f];
                if (vy < 0 || vy >= Chunk.ALTURA) continue;
                Chunk c = chunk(vx, vz);
                if (c == null) continue;
                int i = Chunk.indice(vx, vy, vz), op = Blocos.OPACIDADE[c.blocos[i] & 255];
                int novo = canal == CEU && f == Dir.BAIXO && nivel == 15 && op == 0 ? 15 : nivel - Math.max(1, op);
                if (novo > ler(c, i, canal)) {
                    escrever(c, vx, vy, vz, i, canal, novo);
                    if (novo > 1) incluir(vx, vy, vz, novo);
                }
            }
        }
        nFila = 0;
    }

    /** Liga a luz de um chunk recém-chegado com a dos quatro vizinhos. */
    void costurar(Chunk c) {
        ultimo = null;
        for (int canal = BLOCO; canal <= CEU; canal += CEU) {
            nFila = 0;
            for (int l = 0; l < 4; l++) {
                Chunk v = mundo.chunk(c.cx + Dir.LADO_X[l], c.cz + Dir.LADO_Z[l]);
                if (v == null) continue;
                for (int k = 0; k < 16; k++) {
                    int ax = l == 1 ? 15 : l == 3 ? 0 : k, az = l == 0 ? 0 : l == 2 ? 15 : k;
                    int bx = l == 1 ? 0 : l == 3 ? 15 : k, bz = l == 0 ? 15 : l == 2 ? 0 : k;
                    for (int y = 0; y < Chunk.ALTURA; y++) {
                        int a = ler(c, Chunk.indice(ax, y, az), canal), b = ler(v, Chunk.indice(bx, y, bz), canal);
                        if (a > b + 1) incluir(c.cx * 16 + ax, y, c.cz * 16 + az, a);
                        else if (b > a + 1) incluir(v.cx * 16 + bx, y, v.cz * 16 + bz, b);
                    }
                }
            }
            espalhar(canal);
        }
    }

    /** Luz de um chunk isolado; roda na thread do gerador, sem tocar no mundo. */
    public static void inicial(Chunk c) {
        int[] fila = new int[1 << 15];
        int n = 0;
        int[] chao = new int[256];
        java.util.Arrays.fill(c.luz, (byte) 0);
        for (int col = 0; col < 256; col++) {
            int y = Chunk.ALTURA - 1;
            while (y >= 0 && Blocos.OPACIDADE[c.blocos[y << 8 | col] & 255] == 0) {
                c.luz[y << 8 | col] = (byte) 0xF0;
                y--;
            }
            chao[col] = y + 1;
        }
        for (int col = 0; col < 256; col++) {
            int x = col & 15, z = col >> 4, max = chao[col];
            if (x > 0) max = Math.max(max, chao[col - 1]);
            if (x < 15) max = Math.max(max, chao[col + 1]);
            if (z > 0) max = Math.max(max, chao[col - 16]);
            if (z < 15) max = Math.max(max, chao[col + 16]);
            for (int y = chao[col]; y <= Math.min(max, Chunk.ALTURA - 1); y++) {
                if (n == fila.length) fila = java.util.Arrays.copyOf(fila, n * 2);
                fila[n++] = y << 8 | col;
            }
            if (chao[col] == Chunk.ALTURA) {
                int i = (Chunk.ALTURA - 1) << 8 | col, luz = 15 - Math.max(1, Blocos.OPACIDADE[c.blocos[i] & 255]);
                if (luz > 0) {
                    c.luz[i] = (byte) (luz << 4);
                    if (n == fila.length) fila = java.util.Arrays.copyOf(fila, n * 2);
                    fila[n++] = i;
                }
            }
        }
        fila = inundarLocal(c, fila, n, CEU);
        n = 0;
        for (int i = 0; i < c.blocos.length; i++) {
            int e = Blocos.EMISSAO[c.blocos[i] & 255];
            if (e == 0 && (c.blocos[i] & 255) != Blocos.LAMPADA && (c.blocos[i] & 255) != Blocos.FORNO) continue;
            e = Blocos.luzDe(c.blocos[i] & 0xFFFF);
            if (e == 0) continue;
            c.luz[i] = (byte) (c.luz[i] & 0xF0 | e);
            if (n == fila.length) fila = java.util.Arrays.copyOf(fila, n * 2);
            fila[n++] = i;
        }
        inundarLocal(c, fila, n, BLOCO);
    }

    private static int[] inundarLocal(Chunk c, int[] fila, int n, int canal) {
        for (int k = 0; k < n; k++) {
            int i = fila[k], x = i & 15, z = i >> 4 & 15, y = i >> 8, nivel = c.luz[i] >> canal & 15;
            for (int f = 0; f < 6; f++) {
                int vx = x + Dir.X[f], vy = y + Dir.Y[f], vz = z + Dir.Z[f];
                if ((vx | vz) < 0 || vx > 15 || vz > 15 || vy < 0 || vy >= Chunk.ALTURA) continue;
                int j = vy << 8 | vz << 4 | vx, op = Blocos.OPACIDADE[c.blocos[j] & 255];
                int novo = canal == CEU && f == Dir.BAIXO && nivel == 15 && op == 0 ? 15 : nivel - Math.max(1, op);
                if (novo <= (c.luz[j] >> canal & 15)) continue;
                c.luz[j] = (byte) (canal == CEU ? c.luz[j] & 0x0F | novo << 4 : c.luz[j] & 0xF0 | novo);
                if (novo > 1) {
                    if (n == fila.length) fila = java.util.Arrays.copyOf(fila, n * 2);
                    fila[n++] = j;
                }
            }
        }
        return fila;
    }
}
