package br.terraguara.mundo;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.BarrilAceso;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.ItemSolto;
import br.terraguara.item.Pilha;
import br.terraguara.util.Mat;
import java.util.ArrayList;

/** Explosões: abrem buracos conforme a resistência dos blocos e empurram quem estiver perto. */
public final class Explosao {
    private Explosao() {}

    public static void explodir(Mundo m, double x, double y, double z, float forca, Entidade autor, boolean estragar) {
        m.eventos.som("explosao", x, y, z, 4f, 0.9f + m.sorteio.real() * 0.2f);
        m.eventos.tremor(Math.min(1f, forca / 4f));
        for (int i = 0; i < 40; i++) {
            Eventos.Particula p = i % 3 == 0 ? Eventos.Particula.FOGO : Eventos.Particula.FUMACA;
            m.eventos.particula(p, x + m.sorteio.normal() * forca * 0.3, y + m.sorteio.normal() * forca * 0.3, z + m.sorteio.normal() * forca * 0.3,
                    m.sorteio.normal() * 0.12, m.sorteio.real() * 0.14, m.sorteio.normal() * 0.12);
        }
        boolean naAgua = Blocos.AGUADO[m.id(Mat.piso(x), Mat.piso(y), Mat.piso(z))];
        if (estragar && !naAgua) destruir(m, x, y, z, forca);
        double raio = forca * 2.2;
        for (Entidade e : new ArrayList<>(m.entidades)) {
            if (e.removida || e == autor) continue;
            double dx = e.x - x, dy = e.y + e.altura * 0.5 - y, dz = e.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d > raio) continue;
            double f = 1 - d / raio;
            if (!visivel(m, x, y, z, e.x, e.y + e.altura * 0.6, e.z)) f *= 0.25;
            if (!(e instanceof ItemSolto) || f > 0.6) e.ferir((float) (f * (0.6 + 0.4 * f) * forca * 6), autor);
            double n = Math.max(0.3, d);
            e.vx += dx / n * f * 0.9;
            e.vy += dy / n * f * 0.6 + f * 0.35;
            e.vz += dz / n * f * 0.9;
        }
    }

    private static void destruir(Mundo m, double x, double y, double z, float forca) {
        int r = (int) Math.ceil(forca * 1.35);
        int cx = Mat.piso(x), cy = Mat.piso(y), cz = Mat.piso(z);
        for (int dy = -r; dy <= r; dy++) {
            for (int dz = -r; dz <= r; dz++) {
                for (int dx = -r; dx <= r; dx++) {
                    int bx = cx + dx, by = cy + dy, bz = cz + dz, e = m.estado(bx, by, bz);
                    if ((e & 255) == 0) continue;
                    double ox = bx + 0.5 - x, oy = by + 0.5 - y, oz = bz + 0.5 - z, d = Math.sqrt(ox * ox + oy * oy + oz * oz);
                    double poder = forca * (1.05 + m.sorteio.real() * 0.45) - d;
                    int passos = (int) (d * 2);
                    for (int i = 0; i <= passos && poder > 0; i++) {
                        double t = passos == 0 ? 0 : (double) i / passos;
                        Bloco b = m.bloco(Mat.piso(x + ox * t), Mat.piso(y + oy * t), Mat.piso(z + oz * t));
                        if (b.id != 0) poder -= (b.forma == br.terraguara.bloco.Forma.LIQUIDO ? 8 : b.resistencia) * 0.07;
                    }
                    if (poder <= 0) continue;
                    Bloco b = Blocos.de(e);
                    if (b.dureza < 0 && b.forma != br.terraguara.bloco.Forma.LIQUIDO) continue;
                    if (b.id == Blocos.BARRIL_POLVORA) {
                        m.definir(bx, by, bz, 0);
                        BarrilAceso outro = new BarrilAceso(m, 8 + m.sorteio.ate(16));
                        outro.posicionar(bx + 0.5, by, bz + 0.5);
                        m.entrar(outro);
                        continue;
                    }
                    EntidadeBloco eb = m.entidadeBloco(bx, by, bz);
                    if (eb != null && eb.inventario() != null) {
                        for (Pilha p : eb.inventario().vagas) m.soltarItem(bx + 0.5, by + 0.5, bz + 0.5, p);
                        eb.inventario().limpar();
                    }
                    if (m.sorteio.chance(0.3f)) for (Pilha p : Quedas.de(m, e, null)) m.soltarItem(bx + 0.5, by + 0.5, bz + 0.5, p);
                    Regras.aoQuebrar(m, bx, by, bz, e);
                    m.definir(bx, by, bz, 0);
                }
            }
        }
    }

    static boolean visivel(Mundo m, double x0, double y0, double z0, double x1, double y1, double z1) {
        double dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        int n = (int) (d * 3);
        for (int i = 1; i < n; i++) {
            double t = (double) i / n;
            if (m.opaco(Mat.piso(x0 + dx * t), Mat.piso(y0 + dy * t), Mat.piso(z0 + dz * t))) return false;
        }
        return true;
    }
}
