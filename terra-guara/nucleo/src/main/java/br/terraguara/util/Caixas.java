package br.terraguara.util;

/** Lista reaproveitável de caixas alinhadas aos eixos (6 números por caixa: mínimo e máximo). */
public final class Caixas {
    public double[] v = new double[6 * 32];
    public int total;

    public void limpar() {
        total = 0;
    }

    public void incluir(double x0, double y0, double z0, double x1, double y1, double z1) {
        int i = total * 6;
        if (i + 6 > v.length) v = java.util.Arrays.copyOf(v, v.length * 2);
        v[i] = x0;
        v[i + 1] = y0;
        v[i + 2] = z0;
        v[i + 3] = x1;
        v[i + 4] = y1;
        v[i + 5] = z1;
        total++;
    }

    /**
     * Quanto dá para andar no eixo pedido (0 = x, 1 = y, 2 = z) sem que a caixa {@code c} entre em outra da lista.
     */
    public double deslizar(double[] c, int eixo, double d) {
        int a = (eixo + 1) % 3, b = (eixo + 2) % 3;
        for (int i = 0, k = 0; i < total; i++, k += 6) {
            if (c[a + 3] <= v[k + a] || c[a] >= v[k + a + 3] || c[b + 3] <= v[k + b] || c[b] >= v[k + b + 3]) continue;
            if (d > 0 && c[eixo + 3] <= v[k + eixo] + 1e-7) d = Math.min(d, v[k + eixo] - c[eixo + 3]);
            else if (d < 0 && c[eixo] >= v[k + eixo + 3] - 1e-7) d = Math.max(d, v[k + eixo + 3] - c[eixo]);
        }
        return d;
    }

    public boolean toca(double x0, double y0, double z0, double x1, double y1, double z1) {
        for (int i = 0, k = 0; i < total; i++, k += 6) {
            if (x1 > v[k] && x0 < v[k + 3] && y1 > v[k + 1] && y0 < v[k + 4] && z1 > v[k + 2] && z0 < v[k + 5]) return true;
        }
        return false;
    }

    /**
     * Interseção de um raio com uma caixa. Devolve a distância (em múltiplos da direção) ou -1.
     * A face atingida fica em {@code face[0]}: 0 -x, 1 +x, 2 -y, 3 +y, 4 -z, 5 +z.
     */
    public static double raio(double ox, double oy, double oz, double dx, double dy, double dz,
                              double x0, double y0, double z0, double x1, double y1, double z1, int[] face) {
        double perto = -1e30, longe = 1e30;
        int f = 0;
        double[] eixo = {ox, dx, x0, x1, oy, dy, y0, y1, oz, dz, z0, z1};
        for (int i = 0; i < 3; i++) {
            double o = eixo[i * 4], d = eixo[i * 4 + 1], a = eixo[i * 4 + 2], b = eixo[i * 4 + 3];
            if (Math.abs(d) < 1e-12) {
                if (o < a || o > b) return -1;
                continue;
            }
            double t0 = (a - o) / d, t1 = (b - o) / d;
            int lado = i * 2;
            if (t0 > t1) {
                double t = t0;
                t0 = t1;
                t1 = t;
                lado++;
            }
            if (t0 > perto) {
                perto = t0;
                f = lado;
            }
            longe = Math.min(longe, t1);
            if (perto > longe) return -1;
        }
        if (longe < 0) return -1;
        if (face != null) face[0] = f;
        return Math.max(perto, 0);
    }
}
