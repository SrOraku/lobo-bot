package br.terraguara.mundo;

import br.terraguara.bloco.Blocos;
import br.terraguara.util.Dir;
import br.terraguara.util.Sorteio;

/** Desenho das árvores. Serve tanto para o gerador quanto para as mudas que crescem durante o jogo. */
public final class Arvores {
    private Arvores() {}

    public enum Tipo { IPE_AMARELO, IPE_ROXO, RETORCIDA, MATA, JATOBA, ARAUCARIA, BURITI, ENCANTADA, SAGRADO }

    /** Recebe os blocos da árvore. {@code soNoVazio} é usado para folhas, que não devem apagar nada. */
    public interface Escritor {
        void por(int x, int y, int z, int estado, boolean soNoVazio);
    }

    static Tipo tipoDaMuda(int id) {
        return switch (id) {
            case Blocos.MUDA_IPE -> Tipo.IPE_AMARELO;
            case Blocos.MUDA_IPE_ROXO -> Tipo.IPE_ROXO;
            case Blocos.MUDA_ARAUCARIA -> Tipo.ARAUCARIA;
            case Blocos.MUDA_BURITI -> Tipo.BURITI;
            default -> Tipo.MATA;
        };
    }

    /** (x, y, z) é o primeiro bloco do tronco, logo acima do chão. */
    static void plantar(Escritor e, Tipo tipo, int x, int y, int z, Sorteio s) {
        switch (tipo) {
            case IPE_AMARELO -> ipe(e, x, y, z, Blocos.FOLHA_IPE, s);
            case IPE_ROXO -> ipe(e, x, y, z, Blocos.FOLHA_IPE_ROXO, s);
            case RETORCIDA -> retorcida(e, x, y, z, s);
            case MATA -> mata(e, x, y, z, s);
            case JATOBA -> jatoba(e, x, y, z, s);
            case ARAUCARIA -> araucaria(e, x, y, z, s);
            case BURITI -> buriti(e, x, y, z, s);
            case ENCANTADA -> encantada(e, x, y, z, s);
            case SAGRADO -> sagrado(e, x, y, z, s);
        }
    }

    private static void copa(Escritor e, double cx, double cy, double cz, double rx, double ry, int folha, Sorteio s, float falha) {
        int ix = (int) Math.ceil(rx), iy = (int) Math.ceil(ry);
        int bx = (int) Math.round(cx), by = (int) Math.round(cy), bz = (int) Math.round(cz);
        for (int dy = -iy; dy <= iy; dy++) {
            for (int dz = -ix; dz <= ix; dz++) {
                for (int dx = -ix; dx <= ix; dx++) {
                    double d = (dx * dx + dz * dz) / (rx * rx) + dy * dy / (ry * ry);
                    float r = s.real();
                    if (d < 1 - r * falha) e.por(bx + dx, by + dy, bz + dz, folha, true);
                }
            }
        }
    }

    private static void galho(Escritor e, double x0, double y0, double z0, double x1, double y1, double z1, int tronco) {
        double dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
        int n = (int) Math.ceil(Math.max(Math.abs(dx), Math.max(Math.abs(dy), Math.abs(dz)))) * 2;
        int eixo = Math.abs(dy) >= Math.max(Math.abs(dx), Math.abs(dz)) ? 0 : Math.abs(dx) >= Math.abs(dz) ? 1 : 2;
        for (int i = 0; i <= n; i++) {
            double t = (double) i / n;
            e.por((int) Math.round(x0 + dx * t), (int) Math.round(y0 + dy * t), (int) Math.round(z0 + dz * t), Blocos.estado(tronco, eixo), false);
        }
    }

    private static void ipe(Escritor e, int x, int y, int z, int folha, Sorteio s) {
        int alt = s.entre(4, 6);
        for (int i = 0; i < alt; i++) e.por(x, y + i, z, Blocos.TRONCO_IPE, false);
        int galhos = s.entre(3, 4);
        double giro = s.real() * Math.PI * 2;
        copa(e, x, y + alt + 1, z, 2.6 + s.real() * 0.8, 2.1, folha, s, 0.45f);
        for (int g = 0; g < galhos; g++) {
            double a = giro + g * Math.PI * 2 / galhos, d = 1.6 + s.real();
            double gx = x + Math.cos(a) * d, gz = z + Math.sin(a) * d, gy = y + alt + s.real();
            copa(e, gx, gy, gz, 2.1, 1.5, folha, s, 0.5f);
            galho(e, x, y + alt - 1, z, gx, gy, gz, Blocos.TRONCO_IPE);
        }
        e.por(x, y + alt, z, Blocos.TRONCO_IPE, false);
    }

    /** Arvoreta torta do cerrado. */
    private static void retorcida(Escritor e, int x, int y, int z, Sorteio s) {
        int alt = s.entre(3, 5), l = s.ate(4), cx = x, cz = z;
        for (int i = 0; i < alt; i++) {
            e.por(cx, y + i, cz, Blocos.TRONCO_JATOBA, false);
            if (i > 0 && s.chance(0.55f)) {
                cx += Dir.LADO_X[l];
                cz += Dir.LADO_Z[l];
                e.por(cx, y + i, cz, Blocos.TRONCO_JATOBA, false);
                if (s.chance(0.4f)) l = l + 1 & 3;
            }
        }
        copa(e, cx, y + alt, cz, 2.2 + s.real() * 0.9, 1.25, Blocos.FOLHA_JATOBA, s, 0.55f);
        int o = l + 2 & 3;
        copa(e, x + Dir.LADO_X[o] * 1.5, y + alt - 1, z + Dir.LADO_Z[o] * 1.5, 1.5, 1.0, Blocos.FOLHA_JATOBA, s, 0.5f);
    }

    private static void cipos(Escritor e, int x, int y, int z, int alt, int larg, Sorteio s, float chance) {
        for (int l = 0; l < 4; l++) {
            for (int k = 0; k < larg; k++) {
                if (!s.chance(chance)) continue;
                int px = l == 1 ? x + larg : l == 3 ? x - 1 : x + k, pz = l == 2 ? z + larg : l == 0 ? z - 1 : z + k;
                int topo = y + alt - s.ate(3), fundo = topo - s.entre(3, Math.max(4, alt - 3));
                for (int py = topo; py > Math.max(y, fundo); py--) e.por(px, py, pz, Blocos.estado(Blocos.CIPO, l + 2 & 3), true);
            }
        }
    }

    private static void mata(Escritor e, int x, int y, int z, Sorteio s) {
        int alt = s.entre(7, 10);
        for (int i = 0; i < alt; i++) e.por(x, y + i, z, Blocos.TRONCO_JATOBA, false);
        copa(e, x, y + alt, z, 3.1 + s.real(), 1.7, Blocos.FOLHA_JATOBA, s, 0.4f);
        if (s.chance(0.6f)) copa(e, x + s.entre(-2, 2), y + alt - 3, z + s.entre(-2, 2), 2.2, 1.1, Blocos.FOLHA_JATOBA, s, 0.45f);
        cipos(e, x, y, z, alt - 1, 1, s, 0.35f);
    }

    /** Gigante da mata, com tronco 2x2 e raízes. */
    private static void jatoba(Escritor e, int x, int y, int z, Sorteio s) {
        int alt = s.entre(15, 21);
        for (int i = -2; i < alt; i++) {
            for (int k = 0; k < 4; k++) e.por(x + (k & 1), y + i, z + (k >> 1), Blocos.TRONCO_JATOBA, false);
        }
        for (int l = 0; l < 4; l++) {
            for (int k = 0; k < 2; k++) {
                int px = l == 1 ? x + 2 : l == 3 ? x - 1 : x + k, pz = l == 2 ? z + 2 : l == 0 ? z - 1 : z + k;
                int h = s.ate(4);
                for (int i = -2; i < h; i++) e.por(px, y + i, pz, Blocos.TRONCO_JATOBA, false);
            }
        }
        copa(e, x + 0.5, y + alt, z + 0.5, 5.2 + s.real(), 2.6, Blocos.FOLHA_JATOBA, s, 0.35f);
        int galhos = s.entre(3, 5);
        double giro = s.real() * 6.28;
        for (int g = 0; g < galhos; g++) {
            double a = giro + g * Math.PI * 2 / galhos, d = 4 + s.real() * 1.6, gy = y + alt - 3 - s.ate(4);
            double gx = x + 0.5 + Math.cos(a) * d, gz = z + 0.5 + Math.sin(a) * d;
            copa(e, gx, gy + 1, gz, 3, 1.5, Blocos.FOLHA_JATOBA, s, 0.4f);
            galho(e, x + 0.5, gy - 2, z + 0.5, gx, gy, gz, Blocos.TRONCO_JATOBA);
        }
        cipos(e, x, y, z, alt - 2, 2, s, 0.5f);
    }

    /** Taça de galhos erguidos no alto de um tronco comprido. */
    private static void araucaria(Escritor e, int x, int y, int z, Sorteio s) {
        int alt = s.entre(9, 14);
        for (int i = 0; i < alt; i++) e.por(x, y + i, z, Blocos.TRONCO_ARAUCARIA, false);
        int folha = Blocos.FOLHA_ARAUCARIA;
        andar(e, x, y + alt - 1, z, 4, folha, s);
        andar(e, x, y + alt - 3, z, 3, folha, s);
        if (alt > 11) andar(e, x, y + alt - 6, z, 2, folha, s);
        for (int dz = -1; dz <= 1; dz++) for (int dx = -1; dx <= 1; dx++) e.por(x + dx, y + alt, z + dz, folha, true);
        e.por(x, y + alt + 1, z, folha, true);
    }

    private static void andar(Escritor e, int x, int y, int z, int raio, int folha, Sorteio s) {
        for (int g = 0; g < 8; g++) {
            double a = g * Math.PI / 4;
            for (int i = 1; i <= raio; i++) {
                int px = x + (int) Math.round(Math.cos(a) * i), pz = z + (int) Math.round(Math.sin(a) * i);
                int py = y + (i >= raio - 1 ? 1 : 0);
                if (i < raio - 1 && g % 2 == 0) e.por(px, py, pz, Blocos.estado(Blocos.TRONCO_ARAUCARIA, g % 4 == 0 ? 1 : 2), true);
                else e.por(px, py, pz, folha, true);
                if (i == raio) {
                    e.por(px, py + 1, pz, folha, true);
                    e.por(px + (s.chance(0.5f) ? 1 : -1), py, pz, folha, true);
                    e.por(px, py, pz + (s.chance(0.5f) ? 1 : -1), folha, true);
                }
            }
        }
    }

    private static void buriti(Escritor e, int x, int y, int z, Sorteio s) {
        int alt = s.entre(7, 11), topo = y + alt;
        for (int i = 0; i < alt; i++) e.por(x, y + i, z, Blocos.TRONCO_BURITI, false);
        int folha = Blocos.FOLHA_BURITI;
        e.por(x, topo, z, folha, true);
        e.por(x, topo + 1, z, folha, true);
        int[] desce = {0, 1, 1, 0, -1};
        for (int g = 0; g < 8; g++) {
            int dx = (int) Math.signum(Math.round(Math.cos(g * Math.PI / 4) * 2)), dz = (int) Math.signum(Math.round(Math.sin(g * Math.PI / 4) * 2));
            int comp = (g & 1) == 0 ? 4 : 3;
            for (int i = 1; i <= comp; i++) e.por(x + dx * i, topo + desce[i] - (i == comp ? 1 : 0), z + dz * i, folha, true);
        }
    }

    private static void encantada(Escritor e, int x, int y, int z, Sorteio s) {
        int alt = s.entre(6, 11), r = s.entre(3, 5);
        for (int i = 0; i < alt; i++) e.por(x, y + i, z, Blocos.TRONCO_ENCANTADO, false);
        for (int dz = -r; dz <= r; dz++) {
            for (int dx = -r; dx <= r; dx++) {
                double d = Math.sqrt(dx * dx + dz * dz);
                if (d > r + 0.3) continue;
                int py = y + alt - (int) (d * d / (r * 1.7));
                e.por(x + dx, py, z + dz, Blocos.FOLHA_ENCANTADA, true);
                if (d < r * 0.5) e.por(x + dx, py + 1, z + dz, Blocos.FOLHA_ENCANTADA, true);
                if (d > r - 0.8 && s.chance(0.55f)) {
                    int pende = s.entre(1, 4);
                    for (int i = 1; i <= pende; i++) e.por(x + dx, py - i, z + dz, Blocos.FOLHA_ENCANTADA, true);
                }
            }
        }
    }

    private static void sagrado(Escritor e, int x, int y, int z, Sorteio s) {
        int alt = 17;
        for (int i = -3; i < alt; i++) {
            for (int dz = -1; dz <= 1; dz++) {
                for (int dx = -1; dx <= 1; dx++) if (i < alt - 5 || dx == 0 || dz == 0) e.por(x + dx, y + i, z + dz, Blocos.TRONCO_IPE, false);
            }
        }
        for (int g = 0; g < 12; g++) {
            double a = g * Math.PI / 6;
            int h = 1 + s.ate(4);
            for (int i = -2; i < h; i++) {
                e.por(x + (int) Math.round(Math.cos(a) * 2.2), y + i, z + (int) Math.round(Math.sin(a) * 2.2), Blocos.TRONCO_IPE, false);
            }
        }
        copa(e, x, y + alt + 1, z, 7.5, 4.2, Blocos.IPE_SAGRADO, s, 0.35f);
        for (int g = 0; g < 7; g++) {
            double a = g * Math.PI * 2 / 7 + s.real() * 0.4, d = 6.5 + s.real() * 2.5, gy = y + alt - 3 - s.ate(4);
            double gx = x + Math.cos(a) * d, gz = z + Math.sin(a) * d;
            copa(e, gx, gy + 1, gz, 4.2, 2.3, g % 3 == 0 ? Blocos.FOLHA_IPE_ROXO : Blocos.IPE_SAGRADO, s, 0.4f);
            galho(e, x, gy - 4, z, gx, gy, gz, Blocos.TRONCO_IPE);
        }
    }
}
