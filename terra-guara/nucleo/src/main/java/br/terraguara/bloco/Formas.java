package br.terraguara.bloco;

import br.terraguara.mundo.LeitorBlocos;
import br.terraguara.util.Caixas;
import br.terraguara.util.Dir;

/** Caixas de cada formato de bloco, usadas pela colisão, pela mira e pelo desenho. */
public final class Formas {
    private Formas() {}

    /** Bits das cercas: 1 norte, 2 leste, 4 sul, 8 oeste. */
    public static int ligacoesDaCerca(LeitorBlocos m, int x, int y, int z) {
        int r = 0;
        for (int l = 0; l < 4; l++) {
            int id = m.estado(x + Dir.LADO_X[l], y, z + Dir.LADO_Z[l]) & 255;
            if (id == Blocos.CERCA || Blocos.OPACO[id]) r |= 1 << l;
        }
        return r;
    }

    /** Lado em que a folha da porta está encostada, considerando se está aberta. */
    public static int ladoDaPorta(int variacao) {
        int d = variacao & 3;
        if ((variacao & 4) == 0) return d + 2 & 3;
        return (variacao & 16) != 0 ? d + 3 & 3 : d + 1 & 3;
    }

    /** Caixas que barram quem anda. */
    public static void colisao(LeitorBlocos m, int x, int y, int z, int estado, Caixas s) {
        int id = estado & 255, v = estado >> 8 & 255;
        switch (Blocos.de(id).forma) {
            case CUBO -> s.incluir(x, y, z, x + 1, y + 1, z + 1);
            case LAJE -> {
                double y0 = (v & 1) != 0 ? 0.5 : 0;
                s.incluir(x, y + y0, z, x + 1, y + y0 + 0.5, z + 1);
            }
            case ESCADA -> {
                double b = (v & 4) != 0 ? 0.5 : 0;
                s.incluir(x, y + b, z, x + 1, y + b + 0.5, z + 1);
                meia(s, x, y + 0.5 - b, z, v & 3, 0.5);
            }
            case CERCA -> {
                int l = ligacoesDaCerca(m, x, y, z);
                s.incluir(x + 0.375, y, z + 0.375, x + 0.625, y + 1.5, z + 0.625);
                if ((l & 1) != 0) s.incluir(x + 0.375, y, z, x + 0.625, y + 1.5, z + 0.375);
                if ((l & 2) != 0) s.incluir(x + 0.625, y, z + 0.375, x + 1, y + 1.5, z + 0.625);
                if ((l & 4) != 0) s.incluir(x + 0.375, y, z + 0.625, x + 0.625, y + 1.5, z + 1);
                if ((l & 8) != 0) s.incluir(x, y, z + 0.375, x + 0.375, y + 1.5, z + 0.625);
            }
            case PORTA -> parede(s, x, y, z, ladoDaPorta(v), 0.1875);
            case ALCAPAO -> {
                if ((v & 4) != 0) parede(s, x, y, z, v & 3, 0.1875);
                else if ((v & 8) != 0) s.incluir(x, y + 0.8125, z, x + 1, y + 1, z + 1);
                else s.incluir(x, y, z, x + 1, y + 0.1875, z + 1);
            }
            case CACTO -> s.incluir(x + 0.0625, y, z + 0.0625, x + 0.9375, y + 0.9375, z + 0.9375);
            case TERRA_ARADA -> s.incluir(x, y, z, x + 1, y + 0.9375, z + 1);
            case REDE -> s.incluir(x, y, z, x + 1, y + 0.4, z + 1);
            case FOGUEIRA -> s.incluir(x + 0.06, y, z + 0.06, x + 0.94, y + 0.42, z + 0.94);
            case LAMPIAO -> {
                double b = (v & 1) != 0 ? 0.1 : 0;
                s.incluir(x + 0.3125, y + b, z + 0.3125, x + 0.6875, y + b + 0.6, z + 0.6875);
            }
            case FLUTUANTE -> s.incluir(x + 0.03, y, z + 0.03, x + 0.97, y + 0.09, z + 0.97);
            case BAU -> s.incluir(x + 0.0625, y, z + 0.0625, x + 0.9375, y + 0.875, z + 0.9375);
            case ALTAR -> {
                if (id == Blocos.EMPURRADOR_BRACO) braco(s, x, y, z, v & 7);
                else s.incluir(x, y, z, x + 1, y + 0.8125, z + 1);
            }
            default -> { }
        }
    }

    private static void braco(Caixas s, double x, double y, double z, int face) {
        double e = 0.25;
        switch (face) {
            case 0 -> s.incluir(x, y, z, x + e, y + 1, z + 1);
            case 1 -> s.incluir(x + 1 - e, y, z, x + 1, y + 1, z + 1);
            case 2 -> s.incluir(x, y, z, x + 1, y + e, z + 1);
            case 3 -> s.incluir(x, y + 1 - e, z, x + 1, y + 1, z + 1);
            case 4 -> s.incluir(x, y, z, x + 1, y + 1, z + e);
            default -> s.incluir(x, y, z + 1 - e, x + 1, y + 1, z + 1);
        }
        double a = 0.375, b = 0.625;
        switch (face >> 1) {
            case 0 -> s.incluir(face == 0 ? x + e : x - e, y + a, z + a, face == 0 ? x + 1 + e : x + 1 - e, y + b, z + b);
            case 1 -> s.incluir(x + a, face == 2 ? y + e : y - e, z + a, x + b, face == 2 ? y + 1 + e : y + 1 - e, z + b);
            default -> s.incluir(x + a, y + a, face == 4 ? z + e : z - e, x + b, y + b, face == 4 ? z + 1 + e : z + 1 - e);
        }
    }

    /** Metade do bloco voltada para um lado, com meia altura. */
    private static void meia(Caixas s, double x, double y, double z, int lado, double alt) {
        switch (lado) {
            case 0 -> s.incluir(x, y, z, x + 1, y + alt, z + 0.5);
            case 1 -> s.incluir(x + 0.5, y, z, x + 1, y + alt, z + 1);
            case 2 -> s.incluir(x, y, z + 0.5, x + 1, y + alt, z + 1);
            default -> s.incluir(x, y, z, x + 0.5, y + alt, z + 1);
        }
    }

    private static void parede(Caixas s, double x, double y, double z, int lado, double e) {
        switch (lado) {
            case 0 -> s.incluir(x, y, z, x + 1, y + 1, z + e);
            case 1 -> s.incluir(x + 1 - e, y, z, x + 1, y + 1, z + 1);
            case 2 -> s.incluir(x, y, z + 1 - e, x + 1, y + 1, z + 1);
            default -> s.incluir(x, y, z, x + e, y + 1, z + 1);
        }
    }

    /** Área que a mira acerta (e que recebe o contorno), inclusive em blocos atravessáveis. */
    public static void selecao(LeitorBlocos m, int x, int y, int z, int estado, Caixas s) {
        int id = estado & 255, v = estado >> 8 & 255;
        switch (Blocos.de(id).forma) {
            case AR, LIQUIDO, PORTAL -> { }
            case PLANTA -> {
                double alt = id == Blocos.CANA || id == Blocos.CAPIM_ALTO || id == Blocos.LOBEIRA || Blocos.ehMuda(id) ? 0.95 : 0.7;
                s.incluir(x + 0.15, y, z + 0.15, x + 0.85, y + alt, z + 0.85);
            }
            case CULTURA -> s.incluir(x + 0.05, y, z + 0.05, x + 0.95, y + 0.25 + v * 0.1, z + 0.95);
            case TOCHA, ALAVANCA -> {
                int p = v & 7;
                if (p == 0) s.incluir(x + 0.36, y, z + 0.36, x + 0.64, y + 0.65, z + 0.64);
                else {
                    double cx = x + 0.5 + Dir.LADO_X[p - 1 & 3] * 0.3, cz = z + 0.5 + Dir.LADO_Z[p - 1 & 3] * 0.3;
                    s.incluir(cx - 0.18, y + 0.15, cz - 0.18, cx + 0.18, y + 0.85, cz + 0.18);
                }
            }
            case BOTAO -> {
                int p = v & 7;
                if (p == 0) s.incluir(x + 0.33, y, z + 0.33, x + 0.67, y + 0.14, z + 0.67);
                else {
                    double cx = x + 0.5 + Dir.LADO_X[p - 1 & 3] * 0.42, cz = z + 0.5 + Dir.LADO_Z[p - 1 & 3] * 0.42;
                    s.incluir(cx - 0.17, y + 0.35, cz - 0.17, cx + 0.17, y + 0.65, cz + 0.17);
                }
            }
            case ESCADA_DE_MAO, CIPO -> parede(s, x, y, z, v & 3, 0.12);
            case FIO, PLACA -> s.incluir(x + 0.03, y, z + 0.03, x + 0.97, y + 0.07, z + 0.97);
            case BANDEIRINHA -> {
                if ((v & 1) == 0) s.incluir(x, y + 0.45, z + 0.4, x + 1, y + 1, z + 0.6);
                else s.incluir(x + 0.4, y + 0.45, z, x + 0.6, y + 1, z + 1);
            }
            case CERCA -> {
                int l = ligacoesDaCerca(m, x, y, z);
                s.incluir(x + ((l & 8) != 0 ? 0 : 0.375), y, z + ((l & 1) != 0 ? 0 : 0.375),
                        x + ((l & 2) != 0 ? 1 : 0.625), y + 1, z + ((l & 4) != 0 ? 1 : 0.625));
            }
            default -> colisao(m, x, y, z, estado, s);
        }
    }
}
