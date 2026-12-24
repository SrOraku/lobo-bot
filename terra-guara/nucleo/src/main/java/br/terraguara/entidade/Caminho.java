package br.terraguara.entidade;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Dir;

/** Busca de caminho (A*) sobre os blocos em que uma criatura consegue pisar. */
final class Caminho {
    private static final int MAX = 1400, TABELA = 4096;

    private static final int[] nx = new int[MAX], ny = new int[MAX], nz = new int[MAX], pai = new int[MAX], pilha = new int[MAX];
    private static final float[] g = new float[MAX], f = new float[MAX];
    private static final boolean[] fechado = new boolean[MAX];
    private static final int[] tabela = new int[TABELA];
    private static int total, abertos;

    private Caminho() {}

    static boolean livre(Mundo m, int x, int y, int z) {
        Bloco b = m.bloco(x, y, z);
        return !b.solido && b.id != Blocos.LAVA;
    }

    private static boolean piso(Mundo m, int x, int y, int z) {
        Bloco b = m.bloco(x, y, z);
        return b.solido && b.id != Blocos.CERCA && b.id != Blocos.FOGUEIRA && b.id != Blocos.MANDACARU;
    }

    private static int no(int x, int y, int z) {
        int h = (x * 73856093 ^ y * 19349663 ^ z * 83492791) & TABELA - 1;
        while (tabela[h] != 0) {
            int i = tabela[h] - 1;
            if (nx[i] == x && ny[i] == y && nz[i] == z) return i;
            h = h + 1 & TABELA - 1;
        }
        if (total >= MAX) return -1;
        int i = total++;
        tabela[h] = i + 1;
        nx[i] = x;
        ny[i] = y;
        nz[i] = z;
        g[i] = Float.MAX_VALUE;
        fechado[i] = false;
        return i;
    }

    private static void subir(int i) {
        int v = pilha[i];
        while (i > 0) {
            int p = i - 1 >> 1;
            if (f[pilha[p]] <= f[v]) break;
            pilha[i] = pilha[p];
            i = p;
        }
        pilha[i] = v;
    }

    private static int tirar() {
        int topo = pilha[0], v = pilha[--abertos], i = 0;
        while (true) {
            int c = i * 2 + 1;
            if (c >= abertos) break;
            if (c + 1 < abertos && f[pilha[c + 1]] < f[pilha[c]]) c++;
            if (f[pilha[c]] >= f[v]) break;
            pilha[i] = pilha[c];
            i = c;
        }
        pilha[i] = v;
        return topo;
    }

    /**
     * Devolve as posições (x, y, z em sequência) até o destino ou até o ponto alcançável mais próximo dele; null se não há para onde ir.
     */
    static int[] procurar(Mundo m, int x0, int y0, int z0, int x1, int y1, int z1, int limite, int alturaCorpo) {
        java.util.Arrays.fill(tabela, 0);
        total = abertos = 0;
        int inicio = no(x0, y0, z0), melhor = inicio;
        g[inicio] = 0;
        f[inicio] = distancia(x0, y0, z0, x1, y1, z1);
        pai[inicio] = -1;
        pilha[abertos++] = inicio;
        float perto = f[inicio];
        int feitos = 0;
        while (abertos > 0 && feitos++ < limite) {
            int i = tirar();
            if (fechado[i]) continue;
            fechado[i] = true;
            int x = nx[i], y = ny[i], z = nz[i];
            float d = distancia(x, y, z, x1, y1, z1);
            if (d < perto) {
                perto = d;
                melhor = i;
            }
            if (x == x1 && z == z1 && Math.abs(y - y1) <= 1) {
                melhor = i;
                break;
            }
            for (int l = 0; l < 4; l++) {
                int vx = x + Dir.LADO_X[l], vz = z + Dir.LADO_Z[l], vy = y;
                float custo = 1;
                if (corpo(m, vx, y, vz, alturaCorpo)) {
                    int cai = 0;
                    while (cai < 4 && !piso(m, vx, vy - 1, vz) && !Blocos.AGUADO[m.id(vx, vy, vz)]) {
                        vy--;
                        cai++;
                        if (!livre(m, vx, vy, vz)) break;
                    }
                    if (cai >= 4 || !livre(m, vx, vy, vz)) continue;
                    custo += cai * 0.5f;
                } else if (piso(m, vx, y, vz) && corpo(m, vx, y + 1, vz, alturaCorpo) && livre(m, x, y + alturaCorpo, z)) {
                    vy = y + 1;
                    custo = 1.6f;
                } else {
                    continue;
                }
                if (Blocos.AGUADO[m.id(vx, vy, vz)]) custo += 2.5f;
                int v = no(vx, vy, vz);
                if (v < 0 || fechado[v] || g[i] + custo >= g[v]) continue;
                g[v] = g[i] + custo;
                f[v] = g[v] + distancia(vx, vy, vz, x1, y1, z1) * 1.1f;
                pai[v] = i;
                if (abertos < MAX) {
                    pilha[abertos] = v;
                    subir(abertos++);
                }
            }
        }
        if (melhor == inicio) return null;
        int n = 0;
        for (int i = melhor; i != inicio; i = pai[i]) n++;
        int[] r = new int[n * 3];
        for (int i = melhor; i != inicio; i = pai[i]) {
            n--;
            r[n * 3] = nx[i];
            r[n * 3 + 1] = ny[i];
            r[n * 3 + 2] = nz[i];
        }
        return r;
    }

    private static boolean corpo(Mundo m, int x, int y, int z, int altura) {
        for (int i = 0; i < altura; i++) if (!livre(m, x, y + i, z)) return false;
        return true;
    }

    private static float distancia(int x0, int y0, int z0, int x1, int y1, int z1) {
        return Math.abs(x0 - x1) + Math.abs(z0 - z1) + Math.abs(y0 - y1) * 0.8f;
    }
}
