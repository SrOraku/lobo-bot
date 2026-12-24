package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Formas;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Caixas;
import br.terraguara.util.Mat;

/** O que um raio lançado no mundo acertou: nada, um bloco ou uma entidade. */
public final class Mira {
    public static final int NADA = 0, BLOCO = 1, ENTIDADE = 2;

    public int tipo = NADA, x, y, z, face;
    /** Ponto exato do acerto. */
    public double px, py, pz, distancia;
    public Entidade entidade;
    /** Segunda entidade a ignorar (quem atirou, por exemplo). */
    public Entidade ignorarTambem;

    private static final Caixas CAIXAS = new Caixas();
    private static final int[] FACE = new int[1];

    /** Percorre o mundo a partir de (ox, oy, oz). {@code liquidos} faz parar também na superfície da água ou do magma. */
    public void lancar(Mundo m, double ox, double oy, double oz, double dx, double dy, double dz, double alcance, boolean liquidos, Entidade ignorar) {
        tipo = NADA;
        entidade = null;
        distancia = alcance;
        blocos(m, ox, oy, oz, dx, dy, dz, alcance, liquidos, false);
        double livre = distancia;
        if (tipo == BLOCO && !Blocos.SOLIDO[m.id(x, y, z)]) {
            // Capim na frente não esconde bicho: procura até onde o caminho está livre de verdade.
            int bx = x, by = y, bz = z, bf = face;
            double perto = distancia;
            distancia = alcance;
            blocos(m, ox, oy, oz, dx, dy, dz, alcance, liquidos, true);
            livre = distancia;
            tipo = BLOCO;
            x = bx;
            y = by;
            z = bz;
            face = bf;
            distancia = perto;
        }
        for (int i = 0; i < m.entidades.size(); i++) {
            Entidade e = m.entidades.get(i);
            if (e == ignorar || e == ignorarTambem || e.removida || !e.miravel() || ignorar != null && e == ignorar.montaria) continue;
            double r = e.largura / 2 + 0.1;
            if (e.distancia2(ox, oy, oz) > (alcance + 4) * (alcance + 4)) continue;
            double t = Caixas.raio(ox, oy, oz, dx, dy, dz, e.x - r, e.y - 0.1, e.z - r, e.x + r, e.y + e.altura + 0.1, e.z + r, null);
            if (t < 0 || t >= livre) continue;
            distancia = livre = t;
            tipo = ENTIDADE;
            entidade = e;
        }
        px = ox + dx * distancia;
        py = oy + dy * distancia;
        pz = oz + dz * distancia;
    }

    private void blocos(Mundo m, double ox, double oy, double oz, double dx, double dy, double dz, double alcance, boolean liquidos, boolean soSolidos) {
        int bx = Mat.piso(ox), by = Mat.piso(oy), bz = Mat.piso(oz);
        int sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
        double ax = Math.abs(1 / dx), ay = Math.abs(1 / dy), az = Math.abs(1 / dz);
        double tx = (dx > 0 ? bx + 1 - ox : ox - bx) * ax, ty = (dy > 0 ? by + 1 - oy : oy - by) * ay, tz = (dz > 0 ? bz + 1 - oz : oz - bz) * az;
        double t = 0;
        while (t <= alcance) {
            int e = m.estado(bx, by, bz), id = e & 255;
            if (id != 0 && !(soSolidos && !Blocos.SOLIDO[id])) {
                CAIXAS.limpar();
                if (liquidos && (id == Blocos.AGUA || id == Blocos.LAVA) && e >> 8 == 0) CAIXAS.incluir(bx, by, bz, bx + 1, by + 0.88, bz + 1);
                else Formas.selecao(m, bx, by, bz, e, CAIXAS);
                double perto = 1e9;
                for (int i = 0, k = 0; i < CAIXAS.total; i++, k += 6) {
                    double[] v = CAIXAS.v;
                    double h = Caixas.raio(ox, oy, oz, dx, dy, dz, v[k], v[k + 1], v[k + 2], v[k + 3], v[k + 4], v[k + 5], FACE);
                    if (h >= 0 && h < perto) {
                        perto = h;
                        face = FACE[0];
                    }
                }
                if (perto <= alcance) {
                    tipo = BLOCO;
                    x = bx;
                    y = by;
                    z = bz;
                    distancia = perto;
                    return;
                }
            }
            if (tx < ty && tx < tz) {
                t = tx;
                tx += ax;
                bx += sx;
            } else if (ty < tz) {
                t = ty;
                ty += ay;
                by += sy;
            } else {
                t = tz;
                tz += az;
                bz += sz;
            }
        }
    }
}
