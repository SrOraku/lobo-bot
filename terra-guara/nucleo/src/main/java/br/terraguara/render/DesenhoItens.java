package br.terraguara.render;

import static br.terraguara.render.Quadro.N;
import static br.terraguara.render.Quadro.luz;
import static br.terraguara.render.Quadro.misturar;
import static br.terraguara.render.Quadro.opaco;
import static br.terraguara.render.Quadro.paleta;

/** Pinta os itens que não são blocos, com contorno de tinta como numa xilogravura. */
final class DesenhoItens {
    static final int TINTA = 0x1E1A17;
    private static final int CABO = 0x6B4524, CABO_CLARO = 0xB08552;

    private DesenhoItens() {}

    /** Devolve null se não houver desenho para a chave. */
    static Quadro pintar(String chave) {
        Quadro q = new Quadro(chave);
        int s = chave.lastIndexOf('_');
        String fim = s < 0 ? "" : chave.substring(s + 1), comeco = s < 0 ? chave : chave.substring(0, s);
        int metal = switch (fim) {
            case "madeira" -> 0xA57648;
            case "pedra" -> 0x8E8C95;
            case "ferro" -> 0xD3D8DF;
            case "topazio" -> 0xF7931E;
            case "couro" -> 0x9C5E30;
            default -> 0;
        };
        boolean feito = metal != 0 && ferramenta(q, comeco, metal);
        if (!feito && chave.startsWith("garrafada_")) {
            garrafa(q, switch (fim) {
                case "vento" -> 0xBFE8F2;
                case "coruja" -> 0x3F6FD0;
                case "boto" -> 0xF08CB4;
                case "onca" -> 0xE07A1E;
                case "arnica" -> 0xD8344A;
                default -> 0xF4F0E4;
            });
            feito = true;
        }
        if (!feito && chave.startsWith("apito_")) {
            apito(q, chave.substring(6));
            feito = true;
        }
        if (!feito && !comida(q, chave) && !coisa(q, chave)) return null;
        return q.contorno(TINTA);
    }

    private static boolean ferramenta(Quadro q, String tipo, int m) {
        int claro = luz(m, 1.25f), escuro = luz(m, 0.68f);
        switch (tipo) {
            case "picareta" -> {
                q.traco(5, 28, 22, 10, 3.4f, CABO, CABO_CLARO);
                q.traco(8, 7, 16, 6, 3.4f, escuro, m).traco(16, 6, 23, 9, 5, m, claro).traco(23, 9, 26, 16, 5, claro, m).traco(26, 16, 25, 24, 3.2f, m, escuro);
                q.traco(10, 6, 17, 5, 1.2f, claro);
            }
            case "machado" -> {
                q.traco(6, 28, 23, 8, 3.4f, CABO, CABO_CLARO);
                q.poligono(m, 0.35f, 12, 5, 20, 3, 25, 9, 20, 15, 15, 17, 9, 14);
                q.traco(9, 14, 12, 5, 2, claro).bola(21, 9, 1.4f, 1.4f, escuro);
            }
            case "pa" -> {
                q.traco(5, 28, 19, 13, 3.2f, CABO, CABO_CLARO);
                q.poligono(m, 0.35f, 17, 9, 23, 4, 28, 3, 28, 9, 23, 15, 18, 14);
                q.traco(20, 12, 26, 5, 1.2f, claro);
            }
            case "enxada" -> {
                q.traco(6, 28, 23, 8, 3.2f, CABO, CABO_CLARO);
                q.poligono(m, 0.3f, 22, 5, 26, 9, 15, 13, 9, 11, 8, 7, 14, 8);
                q.traco(9, 8, 22, 6, 1.2f, claro);
            }
            case "facao" -> {
                q.poligono(m, 0.3f, 10, 20, 24, 4, 28, 3, 28, 8, 14, 24);
                q.traco(12, 20, 26, 5, 1.2f, claro).traco(14, 23, 27, 8, 1.2f, escuro);
                q.traco(4, 28, 11, 21, 4.4f, 0x3A2417, 0x5E3B24).traco(9, 19, 14, 24, 2.4f, 0xE0B040);
                q.por(6, 26, opaco(0xE0B040));
                q.por(8, 23, opaco(0xE0B040));
            }
            case "chapeu" -> {
                q.bola(16, 14, 9, 8, m);
                q.poligono(luz(m, 0.92f), 0.2f, 3, 20, 7, 16, 25, 16, 29, 20, 25, 23, 7, 23);
                q.traco(7, 17, 25, 17, 2, escuro).bola(16, 17, 1.8f, 1.8f, m == 0x9C5E30 ? 0xE0B040 : claro).traco(9, 9, 13, 7, 1.4f, claro);
            }
            case "gibao" -> {
                q.poligono(m, 0.3f, 6, 7, 12, 5, 16, 8, 20, 5, 26, 7, 28, 16, 24, 17, 23, 27, 9, 27, 8, 17, 4, 16);
                q.traco(16, 9, 16, 26, 1.2f, escuro).traco(10, 9, 9, 15, 1.2f, claro).traco(9, 25, 23, 25, 1.4f, escuro);
                for (int y = 11; y < 25; y += 4) q.bola(18, y, 1, 1, m == 0x9C5E30 ? 0xE0B040 : claro);
            }
            case "perneira" -> {
                q.poligono(m, 0.3f, 8, 5, 24, 5, 26, 27, 19, 27, 16, 13, 13, 27, 6, 27);
                q.traco(8, 6, 24, 6, 2, escuro).traco(9, 9, 8, 24, 1.2f, claro).traco(20, 10, 22, 25, 1.2f, escuro);
            }
            case "bota" -> {
                for (int i = 0; i < 2; i++) {
                    float x = i * 12;
                    q.poligono(i == 0 ? luz(m, 0.85f) : m, 0.3f, 6 + x, 9, 13 + x, 9, 13 + x, 19, 18 + x, 21, 18 + x, 25, 6 + x, 25);
                    q.traco(6.5f + x, 25, 17.5f + x, 25, 1.6f, escuro).traco(7 + x, 11, 12 + x, 11, 1.4f, claro);
                }
            }
            default -> {
                return false;
            }
        }
        return true;
    }

    private static void garrafa(Quadro q, int liquido) {
        int vidro = 0xBFD9D4;
        q.poligono(vidro, 0.15f, 13, 6, 19, 6, 19, 12, 24, 18, 24, 27, 22, 29, 10, 29, 8, 27, 8, 18, 13, 12);
        if (liquido != 0) q.poligono(liquido, 0.3f, 12, 16, 20, 16, 23, 19, 23, 26, 21, 28, 11, 28, 9, 26, 9, 19);
        q.caixa(13, 3, 18, 6, 0x9A6B3C).caixa(13, 3, 18, 3, 0xC08F58).traco(11, 19, 11, 25, 1.4f, 0xF4FFFF);
        if (liquido != 0) q.caixa(12, 20, 20, 25, 0xF3E6C8).traco(14, 22, 19, 22, 1, TINTA).traco(14, 24, 17, 24, 1, TINTA);
    }

    private static void apito(Quadro q, String criatura) {
        int[] c = switch (criatura) {
            case "capivara" -> new int[] {0x9A6A3C, 0x6B4524};
            case "ema" -> new int[] {0x8E8272, 0x4A4038};
            case "guara" -> new int[] {0xD2622A, 0x1E1A17};
            case "arara" -> new int[] {0x1F5FC0, 0xF7C83B};
            case "tambaqui" -> new int[] {0x4A5A48, 0x20261F};
            case "mascate" -> new int[] {0xF3E6C8, 0xC8402B};
            case "corpo_seco" -> new int[] {0xA89878, 0x5E4A3A};
            case "boitata" -> new int[] {0xF7931E, 0xC8290C};
            case "bufo" -> new int[] {0x7F9A3C, 0x4E5F24};
            case "marimbondo" -> new int[] {0xE0A020, 0x1E1A17};
            default -> new int[] {0x5E2F1F, 0xE0452B};
        };
        q.traco(6, 20, 26, 12, 7, luz(c[0], 0.8f), c[0]).traco(7, 18, 25, 11, 1.4f, luz(c[0], 1.35f));
        q.traco(24, 13, 28, 11, 5, c[1]).traco(9, 19, 11, 18, 7, c[1]).bola(18, 15, 1.8f, 1.4f, TINTA, 0);
        q.traco(8, 22, 12, 28, 1.6f, 0xC8402B, 0xF2B632).traco(12, 28, 19, 27, 1.6f, 0xF2B632, 0xC8402B);
    }

    private static boolean comida(Quadro q, String chave) {
        switch (chave) {
            case "carne", "carne_assada", "carne_seca" -> {
                int[] c = chave.equals("carne") ? new int[] {0xC43A3A, 0xE88A7A, 0xF4E0D0} : chave.equals("carne_assada") ? new int[] {0x7E3F1E, 0xA8602E, 0xE8C89A} : new int[] {0x6E5A48, 0x8E7A60, 0xC8B898};
                q.traco(22, 9, 27, 4, 3.4f, 0xF2EAD8).bola(27, 6, 1.8f, 1.8f, 0xFFF8EA).bola(25, 3.5f, 1.8f, 1.8f, 0xFFF8EA);
                q.poligono(c[0], 0.4f, 21, 7, 25, 12, 23, 20, 17, 26, 9, 28, 4, 24, 5, 17, 11, 11);
                q.traco(8, 22, 16, 14, 2, c[1]).traco(12, 24, 19, 18, 1.4f, c[1]).traco(6, 20, 9, 16, 1.2f, c[2]);
            }
            case "peixe", "peixe_assado" -> {
                boolean cru = chave.equals("peixe");
                int c = cru ? 0x5E6E58 : 0xA8642C;
                q.poligono(luz(c, 0.75f), 0.2f, 22, 20, 29, 22, 27, 28, 20, 25).poligono(luz(c, 0.8f), 0.2f, 13, 8, 20, 9, 21, 14, 15, 13);
                q.traco(9, 13, 21, 21, 11.5f, c).bola(9, 13, 6, 6, c);
                q.traco(8, 18, 18, 25, 3, cru ? 0xC9C2A4 : 0xD08A48).bola(7, 11, 1.8f, 1.8f, 0xF6F0DA, 0).bola(7, 11, 0.8f, 0.8f, TINTA, 0);
                for (int i = 0; i < 3; i++) q.traco(13 + i * 3, 12 + i * 2.3f, 12 + i * 3, 17 + i * 2.3f, 1, luz(c, cru ? 1.35f : 0.65f));
            }
            case "ovo" -> q.bola(16, 17, 9, 11.5f, 0xE9E3C2).bola(12, 12, 2, 2.6f, 0xFFFDEB, 0);
            case "ovo_frito" -> q.bola(15, 17, 12, 9, 0xFBF8EE, 0.12f).bola(22, 13, 6, 5, 0xFBF8EE, 0.1f).bola(15, 16, 5, 4.4f, 0xF7B21E).bola(13.5f, 14.5f, 1.4f, 1.2f, 0xFFE89A, 0);
            case "espiga", "milho_assado" -> {
                int g = chave.equals("espiga") ? 0xF7C83B : 0xC98A28;
                q.traco(9, 24, 24, 8, 9, g).bola(24, 8, 3.6f, 3.6f, g);
                q.sobre((x, y) -> q.em(x, y) != 0 && ((x + y) % 4 == 0 || (x - y + 64) % 4 == 0) ? opaco(luz(g, 0.76f)) : 0);
                q.poligono(0x6FA544, 0.35f, 4, 29, 6, 17, 13, 15, 12, 23).poligono(0x5A8C38, 0.35f, 4, 29, 11, 22, 18, 22, 15, 28);
            }
            case "mandioca_raiz" -> q.traco(6, 26, 24, 9, 7, 0x6B4226, 0x8A5A38).traco(4, 28, 8, 24, 3, 0x5A3620).bola(24, 9, 3.4f, 3.4f, 0xF4EAD2, 0.1f).traco(10, 20, 14, 21, 1, 0x4A2C18)
                    .traco(15, 15, 19, 17, 1, 0x4A2C18);
            case "mandioca_cozida" -> {
                for (int i = 0; i < 3; i++) q.traco(6 + i * 3, 13 + i * 6, 20 + i * 3, 9 + i * 6, 5.4f, 0xE8D8A0, 0xFFF6D0);
            }
            case "beiju" -> {
                q.bola(16, 17, 12, 10, 0xF7F1E2, 0.15f);
                q.sobre((x, y) -> q.em(x, y) != 0 && q.dado(x * 40 + y) > 0.82f ? opaco(0xDCCBA2) : 0);
                q.traco(5, 18, 27, 15, 1.4f, 0xD8C49A).bola(18, 11, 3, 2, 0xD9A86A, 0);
            }
            case "pamonha" -> {
                q.poligono(0x8DB848, 0.3f, 5, 11, 26, 7, 28, 21, 7, 26).poligono(0xB4D06A, 0.2f, 5, 11, 26, 7, 25, 11, 6, 15);
                q.traco(13, 9, 16, 24, 2, 0xF3E6C8).traco(6, 19, 27, 14, 1.8f, 0xF3E6C8).poligono(0xF7D95A, 0.2f, 24, 8, 28, 6, 30, 20, 27, 21);
            }
            case "rapadura" -> q.poligono(0xA0561E, 0.3f, 5, 13, 20, 7, 28, 12, 13, 19).poligono(0x7E3F14, 0.2f, 5, 13, 13, 19, 13, 27, 5, 21).poligono(0x8E4A18, 0.2f, 13, 19, 28, 12, 28, 20, 13, 27);
            case "fruta_lobo" -> q.bola(16, 18, 10, 9.5f, 0xE0A030).traco(16, 9, 17, 4, 2, 0x5E4A3A).poligono(0x7A9A72, 0.2f, 9, 9, 16, 8, 23, 9, 19, 12, 16, 10, 13, 12).bola(12, 15, 2, 2, 0xF7D27A, 0);
            case "buriti_fruto" -> {
                for (float[] c : new float[][] {{10, 19}, {22, 18}, {16, 11}}) {
                    q.bola(c[0], c[1], 6, 7, 0x9A3A1C);
                    for (int y = -6; y <= 6; y += 3) for (int x = -5; x <= 5; x++) {
                        int px = (int) c[0] + x, py = (int) c[1] + y + Math.abs(x) % 3;
                        if (Math.hypot(x / 6.0, (py - c[1]) / 7.0) < 0.85) q.por(px, py, opaco(0x5E1E0E));
                    }
                }
            }
            case "pinhao" -> {
                q.poligono(0x9A4A22, 0.4f, 7, 26, 9, 14, 13, 7, 16, 14, 14, 26).poligono(0xB35A2C, 0.4f, 17, 27, 18, 15, 23, 8, 27, 16, 25, 27);
                q.traco(8, 25, 13, 25, 3, 0xE8C89A).traco(18, 26, 24, 26, 3, 0xE8C89A);
            }
            case "moqueca" -> {
                q.bola(16, 18, 13, 9, 0x5E3A28).bola(16, 14, 12, 5.5f, 0xE8742A, 0.1f);
                q.traco(9, 14, 14, 12, 3, 0xF7F1E2).bola(20, 15, 2.4f, 1.6f, 0xD8344A, 0).bola(15, 16, 1.6f, 1.2f, 0x3F8A3C, 0).bola(23, 12, 1.4f, 1, 0x3F8A3C, 0).bola(18, 11, 1.8f, 1.2f, 0xF7C83B, 0);
            }
            case "mel" -> {
                q.poligono(0xE8A01E, 0.3f, 16, 3, 27, 9, 27, 22, 16, 28, 5, 22, 5, 9);
                for (int[] c : new int[][] {{16, 9}, {10, 13}, {22, 13}, {10, 20}, {22, 20}, {16, 16}, {16, 23}}) q.bola(c[0], c[1], 2.6f, 2.6f, 0xA8600E, 0).bola(c[0] - 0.5f, c[1] + 0.6f, 1.5f, 1.4f, 0xFFD96A, 0);
            }
            default -> {
                return false;
            }
        }
        return true;
    }

    private static void lingote(Quadro q, int c) {
        q.poligono(luz(c, 1.18f), 0.1f, 9, 9, 25, 9, 28, 14, 6, 14).poligono(c, 0.25f, 6, 14, 28, 14, 30, 23, 4, 23).traco(8, 16, 13, 16, 1.4f, luz(c, 1.4f));
    }

    private static void balde(Quadro q, int liquido) {
        for (int k = 0; k <= 20; k++) {
            double a = Math.PI + k * Math.PI / 20;
            q.bola((float) (16 + Math.cos(a) * 10), (float) (12 + Math.sin(a) * 9), 0.9f, 0.9f, 0x8A8A92, 0);
        }
        q.poligono(0xC4C8CE, 0.3f, 5, 12, 27, 12, 24, 28, 8, 28).bola(16, 12, 11, 3.6f, 0x8E9299, 0);
        if (liquido != 0) q.bola(16, 12.5f, 9.6f, 2.8f, liquido, 0).traco(11, 12, 15, 12, 1.2f, luz(liquido, 1.35f));
        q.traco(7, 20, 25, 20, 1.6f, 0x9A9EA6).traco(9, 15, 10, 26, 1.4f, 0xEEF2F6);
    }

    private static void pena(Quadro q, int c, int ponta) {
        for (int k = 0; k < 20; k++) {
            float t = k / 19f, x = 6 + t * 19, y = 27 - t * 22, l = (float) Math.sin(Math.min(1, t * 1.25f + 0.12f) * Math.PI) * 5.2f;
            q.traco(x - l * 0.75f, y - l * 0.6f, x + l * 0.6f, y + l * 0.75f, 1.6f, t > 0.62f ? ponta : luz(c, 1.15f), t > 0.62f ? luz(ponta, 0.8f) : luz(c, 0.8f));
        }
        q.traco(4, 29, 25, 5, 1.3f, 0xF3E6C8);
    }

    /** Blocos cujo item tem um desenho próprio, em vez de usar a textura ou o bloco em 3D. */
    static boolean temDesenho(String bloco) {
        return switch (bloco) {
            case "porta", "fio_cobre", "alavanca", "rede", "corda", "cana", "bandeirinha" -> true;
            default -> false;
        };
    }

    private static boolean coisa(Quadro q, String chave) {
        switch (chave) {
            case "porta" -> {
                Quadro cima = DesenhoBlocos.pintar("porta_cima"), baixo = DesenhoBlocos.pintar("porta_baixo");
                for (int y = 0; y < 30; y++) {
                    for (int x = 0; x < 16; x++) {
                        int c = (y < 15 ? cima : baixo).em(x * 2 + 1, y % 15 * 32 / 15 + 1);
                        q.por(x + 8, y + 1, c == 0 ? opaco(0x9CC4E4) : c);
                    }
                }
            }
            case "fio_cobre" -> {
                for (int k = 0; k < 70; k++) {
                    double a = k * 0.36, r = 11 - k % 18 * 0.22;
                    q.bola((float) (15 + Math.cos(a) * r), (float) (16 + Math.sin(a) * r * 0.8), 1.5f, 1.5f, k / 18 % 2 == 0 ? 0xD9793A : 0xB55E28, 0.2f);
                }
                q.traco(25, 14, 29, 5, 2.2f, 0xD9793A, 0xF2A56C);
            }
            case "alavanca" -> q.traco(15, 22, 23, 5, 3.4f, 0x8A5A30, 0xB08552).bola(23, 5, 2.4f, 2.4f, 0xC8402B).poligono(0x828087, 0.35f, 6, 21, 25, 21, 27, 28, 4, 28).traco(8, 23, 23, 23, 1.4f, 0xA9A7AE);
            case "rede" -> {
                for (int k = 0; k < 24; k++) {
                    float t = k / 23f, x = 4 + t * 24, y = 9 + (float) Math.sin(t * Math.PI) * 13;
                    int c = new int[] {0xC4261D, 0xF4EDDF, 0xF0B323, 0xF4EDDF, 0x1F5FA8, 0xF4EDDF}[k / 2 % 6];
                    q.traco(x, y - 3, x, y + 3.5f, 1.8f, c, luz(c, 0.75f));
                }
                q.traco(2, 4, 5, 9, 1.4f, 0xCFAE72).traco(30, 4, 27, 9, 1.4f, 0xCFAE72);
                for (int k = 5; k < 27; k += 2) q.traco(k, 13 + (float) Math.sin((k - 4) / 24.0 * Math.PI) * 13, k, 16 + (float) Math.sin((k - 4) / 24.0 * Math.PI) * 13, 1, 0xF4EDDF);
            }
            case "corda" -> {
                for (int k = 0; k < 60; k++) {
                    double a = k * 0.42;
                    q.bola((float) (16 + Math.cos(a) * 10), (float) (12 + Math.sin(a) * 6 + k / 15 * 3), 1.8f, 1.8f, k % 3 == 0 ? 0x9C7B45 : 0xCFAE72, 0.2f);
                }
                q.traco(24, 22, 27, 29, 2.6f, 0xCFAE72, 0x9C7B45);
            }
            case "cana" -> {
                for (int i = 0; i < 3; i++) {
                    q.traco(6 + i * 4, 28, 18 + i * 4, 4 + i * 2, 3.4f, 0x6F8638, 0xA9C060);
                    for (int k = 1; k < 4; k++) q.bola(6 + i * 4 + 12 * k / 4f, 28 - (24 - i * 2) * k / 4f, 1.6f, 1.2f, 0x4E5E28, 0);
                }
                q.traco(18, 5, 26, 2, 2, 0x7CB54C).traco(22, 7, 30, 6, 2, 0x5E9A3C);
            }
            case "bandeirinha" -> {
                q.traco(1, 5, 31, 5, 1.6f, 0x6B5A44);
                int[] c = {0xD9362B, 0xF0B323, 0x2E7D3A};
                for (int i = 0; i < 3; i++) q.poligono(c[i], 0.25f, 2 + i * 10, 6, 10 + i * 10, 6, 10 + i * 10, 25, 6 + i * 10, 19, 2 + i * 10, 25);
            }
            case "graveto" -> q.traco(6, 27, 25, 6, 3.4f, 0x6B4524, 0xA57648).traco(14, 18, 13, 12, 2, 0x8A5F36);
            case "carvao" -> q.poligono(0x2B2A31, 0.6f, 8, 12, 15, 5, 24, 8, 27, 17, 21, 26, 11, 27, 5, 20).traco(11, 13, 17, 8, 1.6f, 0x5E5D68).traco(17, 19, 23, 15, 1.4f, 0x4B4A54);
            case "lingote_cobre" -> lingote(q, 0xD9793A);
            case "lingote_ferro" -> lingote(q, 0xCFD3DA);
            case "lingote_ouro" -> lingote(q, 0xF2BC2A);
            case "topazio" -> {
                q.poligono(0xF7931E, 0.4f, 16, 3, 27, 11, 23, 25, 16, 29, 9, 25, 5, 11);
                q.poligono(0xFFC873, 0.2f, 16, 3, 21, 11, 16, 15, 11, 11).traco(11, 11, 9, 24, 1.2f, 0xFFE9BF).traco(21, 11, 23, 24, 1.2f, 0xA8480C).traco(16, 15, 16, 28, 1.2f, 0xC4600F);
            }
            case "lasca_ametista" -> q.poligono(0x9A5CD0, 0.5f, 12, 27, 9, 14, 17, 3, 23, 12, 20, 28).traco(16, 6, 14, 26, 1.6f, 0xE3C4FA).traco(20, 12, 18, 26, 1.4f, 0x6B2F9A);
            case "silex" -> q.poligono(0x4A4E58, 0.5f, 16, 3, 23, 13, 21, 27, 12, 28, 8, 17).traco(15, 7, 12, 24, 1.4f, 0x8A90A0);
            case "barro" -> q.bola(16, 17, 11, 9.5f, 0xA9A3B2).traco(10, 13, 15, 11, 1.6f, 0xCFCAD6).traco(17, 21, 23, 20, 1.4f, 0x85808F);
            case "tijolo_item" -> q.poligono(0xC96D48, 0.15f, 6, 13, 13, 8, 29, 10, 22, 16).poligono(0xA5492B, 0.2f, 6, 13, 22, 16, 22, 24, 6, 21).poligono(0x8E3B22, 0.2f, 22, 16, 29, 10, 29, 17, 22, 24);
            case "fibra" -> {
                for (int i = 0; i < 6; i++) q.traco(5 + i * 2, 27, 14 + i * 3, 4 + Math.abs(i - 2) * 1.5f, 1.8f, 0x8FA64A, 0xD8DE8C);
                q.traco(7, 18, 20, 20, 2.6f, 0xC9A050);
            }
            case "couro" -> {
                q.poligono(0xB06E3A, 0.3f, 6, 5, 13, 8, 19, 8, 26, 5, 27, 12, 24, 17, 27, 26, 20, 25, 16, 28, 12, 25, 5, 26, 8, 17, 5, 12);
                q.traco(11, 12, 21, 12, 1.2f, 0xC98A54).traco(12, 20, 20, 20, 1.2f, 0x8A5228);
            }
            case "pena" -> pena(q, 0x9A9084, 0xE8E0D0);
            case "pena_arara" -> pena(q, 0x1F6FD0, 0xF7C83B);
            case "osso" -> q.traco(9, 23, 23, 9, 4, 0xEFE6D0, 0xFFF8E8).bola(7, 22, 3, 3, 0xF2EAD6).bola(10, 26, 3, 3, 0xE4DAC2).bola(22, 6, 3, 3, 0xFFF8E8).bola(26, 10, 3, 3, 0xF2EAD6);
            case "adubo" -> {
                q.bola(16, 22, 12, 7, 0x6B4A30);
                q.sobre((x, y) -> q.em(x, y) != 0 && q.dado(x * 40 + y) > 0.76f ? opaco(q.dado(x * 40 + y + 3) > 0.5f ? 0xEFE6D0 : 0x3E2A1A) : 0);
                q.traco(16, 17, 16, 10, 1.8f, 0x5C9140).bola(12.5f, 9, 4, 2.4f, 0x7CB54C).bola(20, 7.5f, 4, 2.4f, 0x8FCB5A);
            }
            case "polvora" -> {
                q.bola(16, 22, 11, 6.5f, 0x55535C).bola(16, 17, 6.5f, 5.5f, 0x66646E);
                q.sobre((x, y) -> q.em(x, y) != 0 && q.dado(x * 40 + y) > 0.72f ? opaco(q.dado(x * 40 + y + 3) > 0.5f ? 0x8A8894 : 0x2E2D34) : 0);
            }
            case "brasa" -> {
                q.bola(16, 17, 11, 10.5f, 0xE8501A).bola(16, 16, 7.5f, 7, 0xFFA83A).bola(16, 15, 3.8f, 4.6f, 0xFFF3B0).bola(16, 15, 1.4f, 3.4f, 0x2A0E08, 0);
                q.traco(8, 8, 6, 3, 1.8f, 0xF7931E).traco(24, 8, 27, 4, 1.8f, 0xF7931E).traco(16, 6, 16, 2, 1.8f, 0xF7931E);
            }
            case "garrafa" -> garrafa(q, 0);
            case "cuia" -> q.bola(16, 17, 13, 10, 0x7A4A28).bola(16, 13, 12, 5, 0x3A2114, 0).traco(6, 20, 26, 20, 1.4f, 0xE0B040).traco(9, 23, 23, 23, 1.2f, 0xE0B040);
            case "arco" -> {
                float px = 8, py = 4;
                for (int k = 1; k <= 12; k++) {
                    double a = -2.36 + k * 0.262;
                    float x = (float) (12 + Math.cos(a + 0.79) * 14), y = (float) (20 + Math.sin(a + 0.79) * 14);
                    if (k > 1) q.traco(px, py, x, y, 3.2f, 0x6B2F1A, 0xA8502E);
                    px = x;
                    py = y;
                }
                q.traco(8, 5, 27, 25, 1, 0xF3E6C8).traco(19, 11, 23, 15, 4, 0xF2B632);
            }
            case "flecha" -> {
                q.traco(7, 26, 24, 8, 2, 0xA57648).poligono(0xC9CDD2, 0.4f, 27, 4, 28, 11, 21, 5).poligono(0xC8402B, 0.2f, 4, 24, 10, 19, 11, 23, 6, 29);
                q.traco(8, 25, 11, 22, 1.2f, 0xF3E6C8);
            }
            case "vara_pesca" -> {
                q.traco(4, 28, 24, 4, 2.6f, 0x8A5F36, 0xD9B46A).traco(24, 4, 27, 20, 1, 0xF3E6C8).bola(27, 21, 2.2f, 2.4f, 0xD9362B).traco(27, 24, 27, 27, 1.2f, 0xC9CDD2);
                q.traco(8, 25, 11, 21, 4, 0xC8402B);
            }
            case "vara_na_mao" -> q.traco(4, 28, 24, 4, 2.6f, 0x8A5F36, 0xD9B46A).traco(8, 25, 11, 21, 4, 0xC8402B);
            case "binga" -> {
                q.poligono(0xB98436, 0.35f, 8, 14, 22, 14, 22, 28, 8, 28).poligono(0xE0B040, 0.2f, 6, 5, 14, 3, 15, 13, 8, 14);
                q.bola(20, 9, 3.4f, 5.4f, 0xF7931E).bola(20, 10.5f, 1.8f, 3, 0xFFF0A8, 0).traco(11, 18, 19, 18, 1.2f, 0x7A5218).traco(11, 23, 19, 23, 1.2f, 0x7A5218);
            }
            case "balde" -> balde(q, 0);
            case "balde_agua" -> balde(q, 0x3A8FB0);
            case "balde_lava" -> balde(q, 0xF2701D);
            case "sela" -> {
                q.poligono(0x9C4A24, 0.35f, 4, 12, 9, 6, 14, 12, 21, 12, 26, 7, 29, 12, 26, 18, 7, 18).poligono(0xC8402B, 0.2f, 9, 16, 24, 16, 23, 23, 10, 23);
                q.traco(9, 21, 24, 21, 1.4f, 0xF2B632).traco(9, 22, 8, 27, 2, 0x5E2A14).traco(24, 22, 25, 27, 2, 0x5E2A14).bola(8, 28, 2, 1.6f, 0xC9CDD2).bola(25, 28, 2, 1.6f, 0xC9CDD2);
            }
            case "canoa" -> {
                q.poligono(0x7A3018, 0.35f, 2, 13, 8, 16, 24, 16, 30, 12, 27, 22, 21, 26, 10, 26, 5, 22).poligono(0x3E1A0C, 0, 5, 15, 27, 14, 23, 18, 9, 18);
                q.traco(20, 5, 11, 22, 2, 0xA57648).bola(21, 4, 2.6f, 3.2f, 0xC59F67).traco(6, 20, 26, 20, 1.2f, 0xF2B632);
            }
            case "asa_arara" -> {
                int[] c = {0xD9362B, 0xF7C83B, 0x2E9A4A, 0x1F5FC0};
                for (int k = 0; k < 9; k++) {
                    float a = 0.35f + k * 0.17f, r = 25 - k * 0.7f;
                    q.traco(5, 5, 5 + (float) Math.cos(a) * r, 5 + (float) Math.sin(a) * r, 4.4f, c[0], c[3]);
                }
                for (int k = 0; k < 9; k++) {
                    float a = 0.35f + k * 0.17f;
                    q.traco(5, 5, 5 + (float) Math.cos(a) * 15, 5 + (float) Math.sin(a) * 15, 3.6f, c[0], c[1]).traco(5, 5, 5 + (float) Math.cos(a) * 9, 5 + (float) Math.sin(a) * 9, 3.6f, c[0]);
                }
            }
            case "berrante" -> {
                float px = 5, py = 9;
                for (int k = 0; k <= 16; k++) {
                    double a = 2.7 - k * 0.135;
                    float x = (float) (17 + Math.cos(a) * 13), y = (float) (6 + Math.sin(a) * 16);
                    q.traco(px, py, x, y, 2.6f + k * 0.42f, k < 12 ? misturar(opaco(0x3A2A1E), opaco(0xD9C29A), k / 12f) & 0xFFFFFF : 0xF0E2C0);
                    px = x;
                    py = y;
                }
                q.bola(28, 9, 2.6f, 4, 0x3A2A1E, 0).traco(8, 15, 11, 13, 2, 0xE0B040).traco(16, 25, 17, 19, 2, 0xE0B040);
            }
            case "bussola" -> {
                q.bola(16, 17, 12, 12, 0xD9A02E).bola(16, 17, 9.4f, 9.4f, 0xF3E6C8, 0.08f);
                q.poligono(0xC8402B, 0, 16, 9, 19, 17, 13, 17).poligono(0x2A5C8A, 0, 16, 25, 13, 17, 19, 17).bola(16, 17, 1.4f, 1.4f, TINTA, 0).caixa(14, 3, 17, 5, 0xB07E1C);
            }
            case "rojao" -> {
                q.traco(8, 29, 16, 15, 1.6f, 0xD9B46A).traco(14, 18, 22, 8, 7, 0xC8402B).poligono(0xF2B632, 0.2f, 19, 3, 29, 3, 26, 12);
                q.traco(15, 14, 19, 17, 1.8f, 0xF3E6C8).traco(13, 17, 17, 20, 1.8f, 0xF3E6C8).traco(13, 21, 10, 21, 1.4f, 0xFFD04F);
            }
            case "muiraquita" -> {
                q.bola(16, 17, 9.5f, 9, 0x2E9A6A).bola(10, 9, 3.6f, 3.4f, 0x37B07A).bola(22, 9, 3.6f, 3.4f, 0x37B07A);
                q.bola(10, 8.6f, 1.6f, 1.6f, 0xF3E6C8, 0).bola(22, 8.6f, 1.6f, 1.6f, 0xF3E6C8, 0).traco(6, 20, 4, 27, 3.6f, 0x237A54).traco(26, 20, 28, 27, 3.6f, 0x237A54);
                q.traco(11, 17, 21, 17, 1.4f, 0x145238).bola(16, 22, 2, 2, 0x7FF2D6, 0).traco(16, 6, 16, 3, 2.4f, 0x237A54);
            }
            default -> {
                return false;
            }
        }
        return true;
    }

    // ------------------------------------------------------------------ peles das criaturas

    /** Padrões em tons de cinza que se repetem; cada peça do modelo dá a sua cor. */
    static final String[] PELES = {"liso", "pelo", "pelo_longo", "pena", "couro_liso", "escama", "tecido", "palha", "osso_seco", "madeira", "chama", "casca", "verruga", "listra", "retalho", "pena_longa"};

    static Quadro pele(String nome) {
        Quadro q = new Quadro("pele_" + nome);
        switch (nome) {
            case "liso" -> cinza(q, (x, y) -> 0.94f + (q.ruido(x, y, 8, 1) - 0.5f) * 0.08f);
            case "pelo" -> cinza(q, (x, y) -> 0.70f + q.ruido(x + q.ruido(x, y, 8, 3) * 3, y, 24, 7, 1) * 0.22f + q.ruido(x, y, 6, 2) * 0.12f);
            case "pelo_longo" -> cinza(q, (x, y) -> 0.52f + q.ruido(x + q.ruido(x, y, 6, 3) * 5, y, 18, 3, 1) * 0.42f + q.ruido(x, y, 26, 5, 2) * 0.14f);
            case "pena" -> cinza(q, (x, y) -> {
                int r = y / 6, l = y % 6, lx = (x + r % 2 * 4) % 8;
                float d = Math.abs(lx - 3.5f) / 4 + l / 6f;
                return d > 1.05f ? 0.62f : 0.98f - l * 0.035f - (lx == 3 ? 0.1f : 0) + (q.dado(r * 5 + x / 8) - 0.5f) * 0.08f;
            });
            case "pena_longa" -> cinza(q, (x, y) -> {
                int lx = x % 6;
                return lx == 5 ? 0.6f : 0.95f - Math.abs(lx - 2) * 0.05f - ((y + lx) % 5 == 0 ? 0.1f : 0);
            });
            case "couro_liso" -> cinza(q, (x, y) -> 0.82f + (q.fractal(x, y, 8, 3, 1) - 0.5f) * 0.34f);
            case "escama" -> cinza(q, (x, y) -> {
                int r = y / 4, lx = (x + r % 2 * 2) % 4, l = y % 4;
                return l == 3 || lx == 3 && l > 0 ? 0.66f : l == 0 ? 1f : 0.88f;
            });
            case "tecido" -> cinza(q, (x, y) -> 0.86f + ((x + y) % 2) * 0.06f + (q.ruido(x, y, 8, 1) - 0.5f) * 0.12f);
            case "palha" -> cinza(q, (x, y) -> (y % 4 == 3 ? 0.68f : 0.9f) + (q.ruido(x, y, 16, 8, 1) - 0.5f) * 0.22f);
            case "osso_seco" -> cinza(q, (x, y) -> {
                float v = Math.abs(q.ruido(x, y, 6, 4) - 0.5f);
                return 0.84f + (q.fractal(x, y, 5, 3, 1) - 0.5f) * 0.4f - (v < 0.03f ? 0.3f : 0);
            });
            case "madeira" -> cinza(q, (x, y) -> 0.72f + q.ruido(x, y, 4, 24, 1) * 0.3f - (y % 8 == 7 ? 0.22f : 0));
            case "chama" -> cinza(q, (x, y) -> 0.70f + (float) Math.sin(q.fractal(x, y, 4, 2, 1) * 16) * 0.28f);
            case "casca" -> cinza(q, (x, y) -> 0.80f + (x + y < 34 ? 0.1f : 0) + (q.ruido(x, y, 6, 2) - 0.5f) * 0.24f);
            case "verruga" -> cinza(q, (x, y) -> {
                float[] c = q.celulas(x, y, 6, 6, 1);
                return c[0] < 0.3f ? 1.0f : 0.76f + (q.ruido(x, y, 8, 5) - 0.5f) * 0.2f - (c[0] < 0.4f ? 0.14f : 0);
            });
            case "listra" -> cinza(q, (x, y) -> y % 8 < 4 ? 0.98f : 0.20f);
            default -> q.tudo((x, y) -> {
                int c = new int[] {0xC4261D, 0xF0B323, 0x1F5FA8, 0x2E7D3A, 0xF4EDDF, 0xE8689A}[(int) (q.dado(x / 8 + y / 8 * 4) * 5.99f)];
                return opaco(x % 8 == 0 || y % 8 == 0 ? luz(c, 0.6f) : luz(c, 0.92f + (x + y) % 2 * 0.08f));
            });
        }
        return q;
    }

    private interface Tom {
        float de(int x, int y);
    }

    private static void cinza(Quadro q, Tom t) {
        q.tudo((x, y) -> {
            int v = Math.max(0, Math.min(255, Math.round(t.de(x, y) * 255)));
            return opaco(v << 16 | v << 8 | v);
        });
    }

    // ------------------------------------------------------------------ partículas

    static final String[] PARTICULAS = {"fumaca", "faisca", "bolha", "coracao", "respingo", "poeira", "encanto", "folha", "critico", "nota", "fogo", "chuva", "estrela", "vagalume", "sopro",
        "sombra", "riscos", "branco"};

    static Quadro particula(String nome) {
        Quadro q = new Quadro("p_" + nome);
        switch (nome) {
            case "fumaca" -> grao(q, 13, 0.72f, 5);
            case "poeira" -> grao(q, 10, 0.78f, 6);
            case "sopro" -> grao(q, 14, 0.9f, 4);
            case "faisca" -> q.bola(16, 16, 6, 6, 0xFFFFFF, 0);
            case "bolha" -> {
                q.bola(16, 16, 12, 12, 0xD8F4FA, 0);
                for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) if (Math.hypot(x - 15.5, y - 15.5) < 9) q.por(x, y, 0);
                q.bola(12, 11, 2.4f, 2.4f, 0xFFFFFF, 0);
            }
            case "coracao" -> {
                q.sobre((x, y) -> {
                    float u = (x - 15.5f) / 11f, v = -(y - 15.5f) / 11f + 0.15f, a = u * u + v * v - 1;
                    return a * a * a - u * u * v * v * v > 0 ? 0 : paleta(0.75f - (u + 1 - v) * 0.28f, x, y, 0xB81F3E, 0xE03A54, 0xF7707C, 0xFFC2B8);
                });
                q.contorno(TINTA);
            }
            case "respingo", "chuva" -> q.bola(16, 19, 6, 7, 0xBFE4F2, 0.2f).poligono(0xBFE4F2, 0.1f, 16, 4, 21, 17, 11, 17);
            case "encanto" -> q.poligono(0xFFFFFF, 0, 16, 1, 19, 13, 31, 16, 19, 19, 16, 31, 13, 19, 1, 16, 13, 13);
            case "folha" -> q.poligono(0xFFFFFF, 0.25f, 4, 28, 7, 13, 18, 5, 28, 4, 27, 14, 19, 25).traco(5, 27, 24, 8, 1.6f, 0xB8B8B8);
            case "critico" -> q.traco(6, 6, 26, 26, 4, 0xFFF3B0).traco(26, 6, 6, 26, 4, 0xFFF3B0).traco(16, 2, 16, 30, 3, 0xFFFFFF).traco(2, 16, 30, 16, 3, 0xFFFFFF);
            case "nota" -> q.bola(10, 24, 6, 4.6f, 0xFFFFFF, 0).traco(15, 23, 15, 5, 2.6f, 0xFFFFFF).poligono(0xFFFFFF, 0, 14, 3, 26, 8, 26, 14, 14, 9).contorno(TINTA);
            case "fogo" -> {
                q.bola(16, 20, 9, 9, 0xF7931E, 0).poligono(0xF7931E, 0, 16, 2, 25, 18, 7, 18).bola(16, 22, 5, 6, 0xFFE27A, 0);
            }
            case "estrela" -> q.bola(16, 16, 9, 9, 0xFFFFFF, 0);
            case "sombra" -> q.tudo((x, y) -> {
                double d = Math.hypot(x - 15.5, y - 15.5) / 15.5;
                return d > 1 ? 0 : (int) (Math.pow(1 - d, 0.8) * 200) << 24;
            });
            case "riscos" -> {
                for (int i = 0; i < 9; i++) {
                    int x = (int) (q.dado(i) * 32), y = (int) (q.dado(i + 20) * 32), l = 7 + (int) (q.dado(i + 40) * 9);
                    for (int k = 0; k < l; k++) q.porVolta(x, y + k, (60 + k * 110 / l) << 24 | 0xCFE6F2);
                }
            }
            case "branco" -> q.tudo((x, y) -> -1);
            default -> {
                q.tudo((x, y) -> {
                    double d = Math.hypot(x - 15.5, y - 15.5) / 15;
                    return d < 0.34 ? 0xFFFFFFE8 : d < 0.62 ? 0xFFE6FF9A : 0;
                });
            }
        }
        return q;
    }

    private static void grao(Quadro q, float r, float base, int cel) {
        q.tudo((x, y) -> {
            double d = Math.hypot(x - 15.5, y - 15.5) + (q.ruido(x, y, cel, 1) - 0.5) * 8;
            if (d > r) return 0;
            int v = Math.min(255, Math.round((base + q.ruido(x, y, cel, 2) * 0.28f) * 255));
            return opaco(v << 16 | v << 8 | v);
        });
    }
}
