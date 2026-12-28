package br.terraguara.som;

import static br.terraguara.som.Onda.QUADRADA;
import static br.terraguara.som.Onda.SENO;
import static br.terraguara.som.Onda.SERRA;
import static br.terraguara.som.Onda.TRIANGULO;

/** Receita de cada som do jogo. */
final class Sons {
    /** Todos os nomes, dos mais urgentes aos que podem ficar prontos depois. */
    static final String[] NOMES = {
        "clique", "pega", "passo_capim", "passo_terra", "passo_madeira", "passo_pedra", "passo_areia", "bate_terra", "bate_capim", "bate_madeira", "bate_folha", "bate_pedra", "quebra_terra", "quebra_capim", "quebra_madeira", "quebra_folha", "quebra_pedra",
        "coloca_terra", "coloca_capim", "coloca_madeira", "coloca_pedra", "golpe", "dor", "queda", "porta", "bau", "mergulho", "passo_folha", "passo_vidro", "passo_metal", "passo_tecido", "passo_liquido", "bate_areia", "bate_vidro", "bate_metal", "bate_tecido",
        "bate_liquido", "quebra_areia", "quebra_vidro", "quebra_metal", "quebra_tecido", "quebra_liquido", "coloca_areia", "coloca_folha", "coloca_vidro", "coloca_metal", "coloca_tecido", "coloca_liquido", "comer", "mastiga", "gole", "beber", "arroto", "couro",
        "quebra_ferramenta", "arco_puxa", "arco_solta", "flecha_acerta", "flecha_finca", "rebate", "fogo", "chiado", "pavio", "explosao", "trovao", "vento", "cresce", "portal", "vitoria", "breu", "gota", "empurrador", "binga", "balde", "balde_lava", "berrante", "apito",
        "rojao_sobe", "rojao_estoura", "fisgada", "vara_lanca", "vara_puxa", "remo", "arremesso", "nota_viola", "nota_marimba", "nota_agogo", "nota_chocalho", "nota_sino", "nota_tambor", "capivara", "capivara_dor", "ema", "ema_dor", "guara", "guara_dor", "guara_feliz",
        "uivo", "mordida", "arara", "asas", "peixe_dor", "mascate", "mascate_dor", "gemido", "gemido_dor", "pancada", "boitata", "boitata_dor", "brasa", "coaxo", "coaxo_dor", "inchar", "pulo_bufo", "zumbido", "ferroada", "mapinguari", "rugido", "passo_gigante",
        "dor_bicho", "sabia", "bem_te_vi", "cigarra", "coruja", "sapo", "laco_chuva", "laco_vento", "laco_grilos", "laco_fundo"
    };

    private static final double[] MADEIRA = {1, 2.42, 4.1, 6.3}, METAL = {1, 1.52, 2.41, 3.17, 4.28, 5.9}, VIDRO = {1, 1.71, 2.63, 3.9, 5.2}, MARIMBA = {1, 3.93, 9.2}, SINO = {0.5, 1, 1.19, 1.51, 2, 2.74, 3.01, 4.1};

    private Sons() {}

    /** Quantas versões diferentes cada som tem, para passos e golpes não soarem repetidos. */
    static int versoes(String nome) {
        if (nome.startsWith("passo_") && !nome.equals("passo_gigante")) return 4;
        if (nome.startsWith("quebra_") || nome.startsWith("bate_") || nome.startsWith("coloca_")) return 2;
        return switch (nome) {
            case "comer", "mastiga", "gota", "sabia", "capivara", "arara", "gemido", "coaxo", "sapo", "fogo", "mascate", "dor", "trovao" -> 3;
            default -> 1;
        };
    }

    static short[] criar(String nome, int versao) {
        long semente = nome.hashCode() * 31L + versao * 7919L;
        int t = nome.indexOf('_');
        if (t > 0) {
            String m = nome.substring(t + 1);
            switch (nome.substring(0, t)) {
                case "passo" -> {
                    if (!m.equals("gigante")) return material(new Onda(semente, 0.4), m, 0.62, 0.55).pronta(0.7, false);
                }
                case "bate" -> {
                    return material(new Onda(semente, 0.35), m, 0.45, 0.8).pronta(0.6, false);
                }
                case "coloca" -> {
                    return material(new Onda(semente, 0.6), m, 0.85, 0.9).tom(0, 0.12, 150, 90, 0.5, 0.002, 0.035, SENO).pronta(0.8, false);
                }
                case "quebra" -> {
                    if (!m.equals("ferramenta")) {
                        Onda o = new Onda(semente, 1.1);
                        material(o, m, 1, 1);
                        return cacos(o, m).pronta(0.9, false);
                    }
                }
                case "nota" -> {
                    return nota(new Onda(semente, 2.4), m).pronta(0.85, false);
                }
                case "laco" -> {
                    return laco(semente, m);
                }
                default -> {
                    // Os outros nomes com traço são sons comuns.
                }
            }
        }
        return avulso(nome, versao, semente);
    }

    /** O som característico de encostar em cada material. */
    private static Onda material(Onda o, String m, double tamanho, double forca) {
        double k = tamanho;
        switch (m) {
            case "pedra" -> o.sopro(0, 0.10 * k + 0.03, o.perto(1500, 0.2), 700, 1.1, 0.9 * forca, 0.001, 0.022 * k).graos(0, 0.10 * k, (int) (12 * k) + 3, 900, 3600, 0.004, 0.5)
                .tom(0, 0.09, o.perto(170, 0.15), 95, 0.6 * k, 0.001, 0.02, SENO);
            case "terra" -> o.sopro(0, 0.16 * k + 0.04, o.perto(520, 0.2), 260, 0.8, 1.2 * forca, 0.004, 0.035 * k).graos(0, 0.12 * k, (int) (14 * k) + 4, 300, 1300, 0.005, 0.4)
                .tom(0, 0.1, o.perto(110, 0.15), 70, 0.5 * k, 0.002, 0.03, SENO);
            case "capim" -> o.sopro(0, 0.20 * k + 0.04, o.perto(2600, 0.25), 1500, 0.7, 0.75 * forca, 0.014, 0.045 * k).sopro(0, 0.12, 420, 240, 0.8, 0.7, 0.004, 0.028).graos(0, 0.16 * k, (int) (16 * k) + 4, 1500, 5200, 0.003, 0.24);
            case "areia" -> o.sopro(0, 0.24 * k + 0.05, o.perto(3400, 0.2), 1900, 0.6, 0.7 * forca, 0.02, 0.05 * k).sopro(0.01, 0.18 * k, 900, 500, 0.7, 0.5, 0.012, 0.04).graos(0, 0.2 * k, (int) (30 * k) + 6, 2400, 7600, 0.0016, 0.2);
            case "madeira" -> o.batida(0, o.perto(205, 0.12), MADEIRA, 0.045 * k + 0.012, 1.1 * forca).sopro(0, 0.05, 1500, 700, 1, 0.45, 0.001, 0.011).tom(0, 0.1, 120, 84, 0.45 * k, 0.001, 0.03, SENO);
            case "folha" -> o.sopro(0, 0.22 * k + 0.04, o.perto(4600, 0.2), 2900, 0.7, 0.55 * forca, 0.012, 0.05 * k).graos(0, 0.22 * k, (int) (34 * k) + 6, 2500, 8200, 0.0026, 0.34);
            case "vidro" -> o.batida(0, o.perto(1750, 0.14), VIDRO, 0.05 * k + 0.02, 0.8 * forca).sopro(0, 0.04, 5200, 3600, 1, 0.4, 0.001, 0.01);
            case "metal" -> o.batida(0, o.perto(510, 0.1), METAL, 0.09 * k + 0.03, 0.9 * forca).sopro(0, 0.04, 2600, 1900, 1.4, 0.5, 0.001, 0.009);
            case "tecido" -> o.sopro(0, 0.18 * k + 0.05, o.perto(430, 0.2), 230, 0.7, 1.2 * forca, 0.012, 0.045 * k).sopro(0, 0.12, 1900, 900, 0.6, 0.2, 0.01, 0.03);
            case "liquido" -> {
                o.sopro(0, 0.24 * k + 0.04, o.perto(900, 0.2), 1700, 0.9, 0.5 * forca, 0.012, 0.06 * k);
                for (int i = 0; i < 2 + 4 * k; i++) {
                    double f = o.perto(560, 0.45);
                    o.tom(i * 0.035 * k + o.s.real() * 0.02, 0.07, f, f * 1.9, 0.34, 0.006, 0.02, SENO);
                }
            }
            default -> throw new IllegalArgumentException("Material sem som: " + m);
        }
        return o;
    }

    /** Os pedaços que caem depois da quebra. */
    private static Onda cacos(Onda o, String m) {
        return switch (m) {
            case "pedra" -> o.sopro(0.02, 0.35, 1100, 380, 0.7, 0.8, 0.004, 0.08).graos(0.03, 0.34, 34, 500, 2900, 0.006, 0.5).tom(0, 0.2, 120, 55, 0.8, 0.002, 0.05, SENO).satura(1.6);
            case "terra" -> o.sopro(0.02, 0.34, 600, 220, 0.6, 1.1, 0.006, 0.08).graos(0.02, 0.32, 38, 250, 1500, 0.006, 0.4);
            case "capim" -> o.sopro(0.02, 0.32, 1800, 700, 0.6, 0.8, 0.01, 0.08).graos(0.02, 0.3, 30, 700, 4800, 0.004, 0.36).sopro(0, 0.2, 380, 200, 0.7, 0.7, 0.004, 0.05);
            case "areia" -> o.sopro(0.02, 0.5, 3600, 1300, 0.5, 0.8, 0.02, 0.12).graos(0.03, 0.45, 70, 2000, 7600, 0.0018, 0.25);
            case "madeira" -> o.batida(0.045, o.perto(170, 0.1), MADEIRA, 0.06, 0.8).batida(0.10, o.perto(290, 0.15), MADEIRA, 0.035, 0.5).graos(0.01, 0.2, 16, 700, 3200, 0.006, 0.5).tom(0, 0.2, 130, 62, 0.7, 0.002, 0.05, SENO).satura(1.4);
            case "folha" -> o.graos(0.02, 0.4, 70, 2000, 8200, 0.003, 0.36).sopro(0.02, 0.36, 4200, 2400, 0.6, 0.5, 0.02, 0.09);
            case "vidro" -> {
                for (int i = 0; i < 13; i++) o.batida(0.01 + 0.4 * Math.pow(o.s.real(), 1.7), o.perto(3300, 0.55), VIDRO, 0.05 + o.s.real() * 0.07, 0.30);
                yield o.sopro(0, 0.18, 6200, 4200, 0.7, 0.9, 0.001, 0.035);
            }
            case "metal" -> o.batida(0.06, o.perto(640, 0.1), METAL, 0.16, 0.7).batida(0.15, o.perto(820, 0.1), METAL, 0.1, 0.4).graos(0.02, 0.25, 12, 1400, 4600, 0.01, 0.3);
            case "tecido" -> o.sopro(0.03, 0.26, 1300, 480, 0.6, 0.9, 0.02, 0.06).graos(0.02, 0.16, 18, 900, 3000, 0.003, 0.3);
            default -> o.sopro(0.02, 0.4, 700, 1500, 0.8, 0.7, 0.02, 0.1);
        };
    }

    /** Notas do bloco de notas: todas em lá, para a altura ser só multiplicar. */
    private static Onda nota(Onda o, String m) {
        return switch (m) {
            case "viola" -> o.corda(0, 2.3, 220, 0.55, 2.6, 1);
            case "marimba" -> o.batida(0, 220, MARIMBA, 0.42, 1).sopro(0, 0.03, 900, 600, 1, 0.25, 0.001, 0.008);
            case "agogo" -> o.batida(0, 880, new double[] {1, 1.51, 2.67, 3.9}, 0.16, 1).sopro(0, 0.02, 4000, 3000, 1, 0.3, 0.001, 0.005);
            case "chocalho" -> o.sopro(0, 0.22, 6500, 5200, 0.8, 0.9, 0.012, 0.04).graos(0, 0.16, 46, 4000, 9000, 0.002, 0.3);
            case "sino" -> o.batida(0, 880, SINO, 0.75, 1);
            default -> o.tom(0, 0.7, 108, 62, 1.2, 0.002, 0.16, SENO).sopro(0, 0.07, 700, 300, 0.8, 0.5, 0.001, 0.018).tom(0, 0.05, 330, 140, 0.4, 0.001, 0.012, TRIANGULO);
        };
    }

    private static short[] laco(long semente, String m) {
        return switch (m) {
            case "chuva" -> new Onda(semente, 4.4).sopro(0, 4.4, 3000, 3000, 0.35, 0.8, 0.0001, 1e9).sopro(0, 4.4, 900, 900, 0.5, 0.35, 0.0001, 1e9).graos(0, 4.3, 900, 1400, 6800, 0.003, 0.4).laco(0.4).pronta(0.55, true);
            case "vento" -> new Onda(semente, 7).sopro(0, 7, 420, 420, 1.6, 0.9, 0.0001, 1e9).sopro(0, 7, 760, 760, 3.4, 0.5, 0.0001, 1e9).ondula(0.29, 0.75).laco(0.6).pronta(0.7, true);
            case "grilos" -> grilos(semente);
            case "fundo" -> {
                Onda o = new Onda(semente, 5.4).sopro(0, 5.4, 190, 190, 0.6, 1.1, 0.0001, 1e9);
                for (int i = 0; i < 26; i++) {
                    double f = o.perto(300, 0.5);
                    o.tom(0.2 + o.s.real() * 4.6, 0.09, f, f * 1.7, 0.16, 0.01, 0.03, SENO);
                }
                yield o.ondula(0.37, 0.4).laco(0.5).pronta(0.7, true);
            }
            default -> throw new IllegalArgumentException("Laço desconhecido: " + m);
        };
    }

    /** Vários grilos, cada um com seu passo, mais o zumbido do mato à noite. */
    private static short[] grilos(long semente) {
        Onda o = new Onda(semente, 6.2);
        double[] alturas = {4350, 4720, 5230, 3920}, passo = {0.62, 0.87, 0.49, 1.21}, forca = {0.5, 0.32, 0.22, 0.4};
        for (int g = 0; g < 4; g++) {
            for (double t = o.s.real() * passo[g]; t < 5.7; t += o.perto(passo[g], 0.05)) {
                for (int k = 0; k < 3 + g % 2; k++) o.tom(t + k * 0.034, 0.026, alturas[g], alturas[g] * 0.985, forca[g], 0.006, 0.012, SENO);
            }
        }
        return o.sopro(0, 6.2, 5600, 5600, 5, 0.12, 0.0001, 1e9).laco(0.4).pronta(0.45, true);
    }

    private static short[] avulso(String nome, int v, long semente) {
        return switch (nome) {
            // ---- interface e objetos
            case "clique" -> new Onda(semente, 0.1).batida(0, 640, MADEIRA, 0.012, 0.9).sopro(0, 0.02, 2600, 1800, 1, 0.3, 0.0008, 0.004).pronta(0.6, false);
            case "pega" -> new Onda(semente, 0.14).tom(0, 0.1, 420, 1050, 0.9, 0.004, 0.03, SENO).tom(0, 0.1, 840, 2100, 0.2, 0.004, 0.02, SENO).pronta(0.7, false);
            case "porta" -> new Onda(semente, 0.5).garganta(0, 0.2, new double[] {70, 118, 96}, new double[] {620, 1500, 2400}, 0.15, 0, 0.35, 0.02, 0.06).batida(0.19, 140, MADEIRA, 0.05, 1.2).sopro(0.19, 0.06, 900, 400, 1, 0.5, 0.001, 0.014).pronta(0.8, false);
            case "bau" -> new Onda(semente, 0.7).garganta(0, 0.34, new double[] {48, 82, 66, 90}, new double[] {520, 1250, 2300}, 0.2, 0, 0.42, 0.04, 0.09).batida(0.33, 118, MADEIRA, 0.06, 0.9).batida(0.35, 900, METAL, 0.03, 0.22).pronta(0.75, false);
            case "empurrador" -> new Onda(semente, 0.45).sopro(0, 0.24, 1600, 500, 0.8, 0.9, 0.008, 0.06).batida(0.09, 150, MADEIRA, 0.05, 1).batida(0.1, 380, METAL, 0.06, 0.45).pronta(0.8, false);
            case "couro" -> new Onda(semente, 0.4).sopro(0, 0.2, 700, 1100, 1, 0.8, 0.03, 0.06).graos(0.04, 0.2, 14, 600, 1900, 0.006, 0.45).batida(0.18, 720, METAL, 0.02, 0.3).pronta(0.6, false);
            case "quebra_ferramenta" -> new Onda(semente, 0.8).batida(0, 260, MADEIRA, 0.05, 1).graos(0, 0.14, 14, 700, 3400, 0.006, 0.6).batida(0.05, 730, METAL, 0.2, 0.7).batida(0.2, 960, METAL, 0.12, 0.4).pronta(0.85, false);
            case "binga" -> new Onda(semente, 0.6).batida(0, 2100, METAL, 0.02, 0.7).batida(0.07, 2300, METAL, 0.02, 0.6).graos(0, 0.12, 20, 3000, 8000, 0.002, 0.4).sopro(0.09, 0.4, 500, 1100, 0.8, 0.8, 0.04, 0.1).pronta(0.7, false);
            case "balde" -> new Onda(semente, 0.8).sopro(0.02, 0.5, 500, 1500, 0.9, 0.7, 0.05, 0.13).batida(0, 420, METAL, 0.07, 0.4).tom(0.1, 0.14, 330, 760, 0.4, 0.02, 0.04, SENO).tom(0.22, 0.12, 420, 980, 0.32, 0.02, 0.04, SENO).tom(0.35, 0.12, 380, 820, 0.25, 0.02, 0.03, SENO).pronta(0.75, false);
            case "balde_lava" -> new Onda(semente, 1).sopro(0.02, 0.7, 260, 520, 0.8, 1.1, 0.08, 0.2).tom(0.08, 0.22, 95, 210, 0.8, 0.04, 0.07, SENO).tom(0.3, 0.2, 120, 240, 0.6, 0.04, 0.06, SENO).sopro(0.1, 0.7, 4200, 3000, 0.6, 0.18, 0.1, 0.25).pronta(0.8, false);
            case "berrante" -> new Onda(semente, 3.2).garganta(0, 1.15, new double[] {98, 110, 110, 109}, new double[] {330, 720, 1400, 2300}, 0.05, 0, 0.9, 0.09, 0.12)
                .garganta(1.08, 1.7, new double[] {110, 146, 147, 147, 138, 104}, new double[] {380, 840, 1600, 2500}, 0.05, 0, 1, 0.05, 0.5).satura(1.6).eco(0.21, 0.22).pronta(0.9, false);
            case "apito" -> {
                Onda o = new Onda(semente, 0.9);
                for (int i = 0; i < 3; i++) o.tom(i * 0.13, 0.12, i == 1 ? 1650 : 1320, i == 1 ? 1760 : 1400, 0.6, 0.012, 0.09, SENO).sopro(i * 0.13, 0.12, 2700, 2900, 4, 0.3, 0.01, 0.07);
                yield o.tom(0.39, 0.34, 1980, 1470, 0.6, 0.02, 0.16, SENO).sopro(0.39, 0.3, 3000, 2500, 4, 0.25, 0.02, 0.12).pronta(0.65, false);
            }
            // ---- comida
            case "comer" -> new Onda(semente, 0.34).graos(0, 0.13, 26, 700, 3800, 0.004, 0.8).sopro(0, 0.14, 1300, 700, 0.9, 0.7, 0.004, 0.03).graos(0.15, 0.12, 18, 600, 2800, 0.004, 0.5).pronta(0.75, false);
            case "mastiga" -> new Onda(semente, 0.2).graos(0, 0.1, 14, 500, 2400, 0.005, 0.6).sopro(0, 0.13, 800, 420, 0.9, 0.8, 0.012, 0.03).pronta(0.55, false);
            case "gole", "beber" -> new Onda(semente, 0.3).tom(0, 0.1, 480, 210, 0.8, 0.012, 0.05, SENO).tom(0.1, 0.13, 190, 520, 0.7, 0.012, 0.05, SENO).sopro(0, 0.2, 700, 400, 1.2, 0.3, 0.02, 0.05).pronta(0.7, false);
            case "arroto" -> new Onda(semente, 0.6).garganta(0, 0.42, new double[] {62, 78, 70, 52}, new double[] {420, 980, 2100}, 0.12, 0, 1, 0.03, 0.12).satura(1.7).pronta(0.6, false);
            // ---- combate
            case "golpe" -> new Onda(semente, 0.24).sopro(0, 0.12, 1500, 500, 0.8, 1, 0.001, 0.026).tom(0, 0.16, 165, 70, 1, 0.001, 0.04, SENO).satura(1.5).pronta(0.8, false);
            case "pancada" -> new Onda(semente, 0.5).tom(0, 0.4, 118, 42, 1.4, 0.002, 0.10, SENO).sopro(0, 0.18, 620, 200, 0.7, 1, 0.001, 0.04).satura(1.6).pronta(0.9, false);
            case "queda" -> new Onda(semente, 0.35).tom(0, 0.22, 130, 58, 1.1, 0.001, 0.05, SENO).sopro(0, 0.14, 700, 280, 0.8, 0.8, 0.001, 0.03).graos(0.01, 0.12, 9, 900, 2400, 0.006, 0.4).pronta(0.8, false);
            case "dor" -> new Onda(semente, 0.34).garganta(0, 0.24, new double[] {new double[] {188, 205, 176}[v], 172, 128}, new double[] {660, 1120, 2450}, 0.16, 0, 1, 0.012, 0.1).sopro(0, 0.07, 1000, 500, 0.8, 0.5, 0.001, 0.02).pronta(0.75, false);
            case "dor_bicho" -> new Onda(semente, 0.34).garganta(0, 0.26, new double[] {340, 470, 300}, new double[] {900, 1700, 2900}, 0.25, 0, 1, 0.012, 0.1).pronta(0.7, false);
            case "arco_puxa" -> new Onda(semente, 0.7).garganta(0, 0.55, new double[] {38, 62, 88, 104}, new double[] {760, 1650, 2700}, 0.1, 0, 0.6, 0.1, 0.1).pronta(0.35, false);
            case "arco_solta" -> new Onda(semente, 0.6).corda(0, 0.5, 138, 0.5, 0.24, 1).sopro(0, 0.22, 1400, 3200, 0.8, 0.6, 0.004, 0.05).pronta(0.75, false);
            case "flecha_acerta" -> new Onda(semente, 0.3).sopro(0, 0.09, 1900, 700, 0.9, 1, 0.001, 0.02).tom(0, 0.16, 210, 90, 0.9, 0.001, 0.035, SENO).pronta(0.75, false);
            case "flecha_finca" -> new Onda(semente, 0.5).batida(0, 300, MADEIRA, 0.03, 1).tom(0.01, 0.4, 74, 70, 0.5, 0.004, 0.10, TRIANGULO).ondula(24, 0.35).pronta(0.7, false);
            case "rebate" -> new Onda(semente, 0.3).batida(0, 430, MADEIRA, 0.05, 1).batida(0, 1100, METAL, 0.03, 0.3).pronta(0.75, false);
            case "arremesso" -> new Onda(semente, 0.6).sopro(0, 0.5, 260, 900, 1.2, 1, 0.12, 0.14).pronta(0.7, false);
            case "mordida" -> new Onda(semente, 0.3).batida(0, 980, MADEIRA, 0.012, 1).batida(0.03, 760, MADEIRA, 0.012, 0.8).sopro(0, 0.14, 900, 400, 0.9, 0.8, 0.004, 0.035).pronta(0.75, false);
            case "ferroada" -> new Onda(semente, 0.24).sopro(0, 0.14, 3200, 6400, 1.4, 0.9, 0.002, 0.035).tom(0, 0.12, 1700, 680, 0.4, 0.002, 0.03, SERRA).pronta(0.6, false);
            // ---- natureza e fogo
            case "fogo" -> new Onda(semente, 1.3).sopro(0, 1.2, 380, 260, 0.6, 0.7, 0.15, 0.5).graos(0.02, 1.1, 34, 900, 5200, 0.004, 0.8).pronta(0.7, false);
            case "chiado" -> new Onda(semente, 0.9).sopro(0, 0.8, 6200, 2600, 0.6, 1, 0.004, 0.17).graos(0, 0.5, 40, 2500, 8000, 0.002, 0.25).pronta(0.6, false);
            case "pavio" -> new Onda(semente, 1.6).sopro(0, 1.5, 5200, 6400, 0.7, 0.7, 0.05, 2).graos(0, 1.5, 120, 3000, 9000, 0.002, 0.4).pronta(0.55, false);
            case "explosao" -> new Onda(semente, 2.6).sopro(0, 2.3, 900, 60, 0.5, 2.2, 0.002, 0.5).tom(0, 1.2, 92, 24, 1.8, 0.002, 0.34, SENO).sopro(0, 0.1, 3000, 900, 0.6, 1.4, 0.001, 0.03).graos(0.1, 1.5, 60, 160, 900, 0.02, 0.4).satura(2.4).pronta(0.97, false);
            case "trovao" -> new Onda(semente, 5).sopro(0, 0.5, 2600, 500, 0.5, v == 1 ? 0.5 : 1.5, 0.002, 0.10).sopro(0.04, 4.8, 210, 58, 0.6, 2.4, 0.05, 1.3).sopro(0.7, 3.4, 130, 70, 0.7, 1.4, 0.5, 0.9).ondula(1.7, 0.55).satura(1.8).pronta(0.95, false);
            case "vento" -> new Onda(semente, 1.2).sopro(0, 1.1, 420, 980, 1.3, 1, 0.3, 0.3).pronta(0.6, false);
            case "cresce" -> new Onda(semente, 1.1).batida(0, 523, MARIMBA, 0.18, 0.7).batida(0.08, 659, MARIMBA, 0.18, 0.7).batida(0.16, 784, MARIMBA, 0.2, 0.7).batida(0.24, 1047, MARIMBA, 0.26, 0.8).graos(0, 0.35, 24, 2500, 7000, 0.003, 0.1).pronta(0.6, false);
            case "portal" -> {
                Onda o = new Onda(semente, 3);
                for (int i = 0; i < 9; i++) o.tom(i * 0.09, 2.4 - i * 0.09, 196 * Math.pow(2, i * 5 / 12.0 - i / 4), 196 * Math.pow(2, i * 5 / 12.0 - i / 4) * 1.03, 0.22, 0.35, 0.6, i % 2 == 0 ? SENO : TRIANGULO);
                yield o.sopro(0, 2.4, 500, 5200, 2.6, 0.6, 0.9, 0.5).ondula(7, 0.4).eco(0.19, 0.4).pronta(0.75, false);
            }
            case "vitoria" -> {
                Onda o = new Onda(semente, 3.4);
                double[] n = {293.7, 370, 440, 587.3, 523.3, 587.3, 740};
                double[] t = {0, 0.13, 0.26, 0.39, 0.62, 0.75, 0.9};
                for (int i = 0; i < n.length; i++) o.corda(t[i], 2.2, n[i], 0.7, 1.8, 0.5).batida(t[i], n[i] * 2, SINO, 0.35, 0.16);
                yield o.corda(0.9, 2.4, 146.8, 0.5, 2.4, 0.6).corda(0.93, 2.4, 220, 0.5, 2.4, 0.5).corda(0.96, 2.4, 440, 0.6, 2, 0.4).pronta(0.8, false);
            }
            case "breu" -> new Onda(semente, 6).tom(0, 5.8, 55, 54, 0.6, 1.9, 1.5, TRIANGULO).tom(0.3, 5.4, 58.3, 57, 0.4, 2, 1.4, SENO).tom(0.8, 4.6, 82.4, 77.8, 0.3, 1.6, 1.2, TRIANGULO).sopro(0, 5.6, 180, 130, 1.4, 0.7, 2.2, 1.3).tom(1.6, 3, 311, 293, 0.07, 1, 0.8, SENO).pronta(0.6, false);
            case "gota" -> {
                double f = new double[] {1150, 940, 1380}[v];
                yield new Onda(semente, 0.4).tom(0, 0.08, f, f * 1.55, 0.8, 0.002, 0.018, SENO).tom(0.07, 0.1, f * 0.8, f * 1.3, 0.3, 0.003, 0.02, SENO).pronta(0.5, false);
            }
            case "mergulho" -> new Onda(semente, 1).sopro(0, 0.8, 1100, 2300, 0.6, 1.1, 0.012, 0.17).sopro(0, 0.3, 400, 240, 0.7, 1, 0.004, 0.07).tom(0.12, 0.12, 330, 800, 0.35, 0.02, 0.04, SENO).tom(0.24, 0.12, 280, 640, 0.3, 0.02, 0.04, SENO).tom(0.37, 0.1, 420, 900, 0.2, 0.02, 0.03, SENO).pronta(0.8, false);
            case "remo" -> new Onda(semente, 0.8).sopro(0, 0.6, 600, 1300, 0.8, 0.9, 0.12, 0.13).tom(0.2, 0.12, 300, 620, 0.3, 0.02, 0.04, SENO).batida(0, 190, MADEIRA, 0.03, 0.4).pronta(0.65, false);
            // ---- festa e pesca
            case "rojao_sobe" -> new Onda(semente, 1.3).sopro(0, 1.1, 1500, 4200, 3, 0.9, 0.03, 0.45).tom(0.02, 1.05, 900, 2700, 0.22, 0.05, 0.4, SENO).pronta(0.65, false);
            case "rojao_estoura" -> new Onda(semente, 2.4).tom(0, 0.6, 140, 38, 1.5, 0.001, 0.13, SENO).sopro(0, 0.5, 1700, 260, 0.6, 1.6, 0.001, 0.09).graos(0.25, 1.4, 130, 1800, 7500, 0.004, 0.5).satura(1.7).pronta(0.95, false);
            case "vara_lanca" -> new Onda(semente, 0.5).sopro(0, 0.3, 700, 3400, 1.4, 1, 0.09, 0.05).graos(0.1, 0.3, 10, 1900, 2300, 0.004, 0.25).pronta(0.55, false);
            case "vara_puxa" -> {
                Onda o = new Onda(semente, 0.6);
                for (int i = 0; i < 11; i++) o.batida(i * 0.04, 1500 + i * 45, METAL, 0.008, 0.6);
                yield o.pronta(0.5, false);
            }
            case "fisgada" -> new Onda(semente, 0.7).sopro(0, 0.3, 900, 1900, 0.8, 0.8, 0.006, 0.07).tom(0.02, 0.1, 340, 820, 0.5, 0.01, 0.04, SENO).batida(0.05, 1320, SINO, 0.16, 0.5).batida(0.17, 1760, SINO, 0.2, 0.5).pronta(0.75, false);
            // ---- bichos
            case "capivara" -> {
                Onda o = new Onda(semente, 0.9);
                for (int i = 0; i < 2 + v; i++) o.garganta(i * 0.17, 0.13, new double[] {760 + v * 70, 1180 + v * 60, 1050}, new double[] {1250, 2500}, 0.12, 0, 0.8, 0.02, 0.05);
                yield o.garganta(0, 0.6, new double[] {92, 108, 96}, new double[] {420, 1100}, 0.25, 27, 0.5, 0.06, 0.2).pronta(0.55, false);
            }
            case "capivara_dor" -> new Onda(semente, 0.5).garganta(0, 0.34, new double[] {900, 1500, 1050}, new double[] {1500, 2900}, 0.2, 0, 1, 0.012, 0.1).pronta(0.6, false);
            case "ema" -> new Onda(semente, 0.8).garganta(0, 0.5, new double[] {88, 104, 92}, new double[] {230, 480}, 0.06, 0, 1, 0.08, 0.2).tom(0, 0.4, 92, 84, 0.7, 0.05, 0.16, SENO).pronta(0.75, false);
            case "ema_dor" -> new Onda(semente, 0.5).garganta(0, 0.32, new double[] {210, 320, 180}, new double[] {520, 1300}, 0.3, 32, 1, 0.012, 0.1).pronta(0.7, false);
            case "guara" -> new Onda(semente, 0.8).garganta(0, 0.36, new double[] {150, 205, 128}, new double[] {520, 1180, 2300}, 0.34, 46, 1, 0.02, 0.12).satura(1.4).pronta(0.75, false);
            case "guara_dor" -> new Onda(semente, 0.5).garganta(0, 0.36, new double[] {640, 820, 460}, new double[] {980, 2100}, 0.14, 0, 1, 0.015, 0.12).pronta(0.6, false);
            case "guara_feliz" -> new Onda(semente, 0.9).garganta(0, 0.17, new double[] {430, 720, 640}, new double[] {900, 2000}, 0.12, 0, 0.8, 0.02, 0.05).garganta(0.21, 0.28, new double[] {480, 860, 700, 520}, new double[] {950, 2100}, 0.12, 0, 1, 0.02, 0.1).pronta(0.6, false);
            case "uivo" -> {
                Onda o = new Onda(semente, 4.6);
                for (int i = 0; i < 3; i++) o.garganta(i * 1.15, 0.72, new double[] {170, 232 - i * 8, 210 - i * 8, 138}, new double[] {480, 1050, 2200}, 0.28, 34, 1 - i * 0.18, 0.06, 0.3);
                yield o.satura(1.3).eco(0.31, 0.3).pronta(0.8, false);
            }
            case "arara" -> {
                Onda o = new Onda(semente, 1.1);
                for (int i = 0; i < 1 + v % 2 + 1; i++) o.garganta(i * 0.33, 0.27, new double[] {880 + v * 60, 1240, 980, 760}, new double[] {1800, 3100, 4600}, 0.35, 78, 1, 0.012, 0.06);
                yield o.satura(1.8).pronta(0.6, false);
            }
            case "asas" -> {
                Onda o = new Onda(semente, 0.7);
                for (int i = 0; i < 5; i++) o.sopro(i * 0.105, 0.1, 320, 640, 0.8, 1 - i * 0.13, 0.03, 0.025);
                yield o.pronta(0.6, false);
            }
            case "peixe_dor" -> new Onda(semente, 0.4).sopro(0, 0.12, 900, 500, 0.8, 1, 0.002, 0.025).sopro(0.13, 0.12, 1100, 600, 0.8, 0.8, 0.002, 0.022).tom(0, 0.1, 260, 140, 0.6, 0.002, 0.03, SENO).pronta(0.65, false);
            case "mascate" -> {
                double b = new double[] {124, 138, 112}[v];
                yield new Onda(semente, 0.8).garganta(0, 0.17, new double[] {b, b * 1.16, b}, new double[] {460, 1050, 2400}, 0.08, 0, 0.9, 0.03, 0.06).garganta(0.19, 0.3, new double[] {b * 1.05, b * 1.42, b * 1.1}, new double[] {620, 1180, 2500}, 0.08, 0, 1, 0.03, 0.12).pronta(0.65, false);
            }
            case "mascate_dor" -> new Onda(semente, 0.5).garganta(0, 0.34, new double[] {170, 236, 142}, new double[] {760, 1250, 2600}, 0.14, 0, 1, 0.012, 0.12).pronta(0.7, false);
            case "gemido" -> new Onda(semente, 2).garganta(0, 1.7, new double[] {74, 96 - v * 6, 82, 60 + v * 4}, new double[] {470 + v * 60, 940, 2250}, 0.42, 13 + v * 3, 1, 0.28, 0.6).graos(0.1, 1.4, 22, 700, 2600, 0.006, 0.14).pronta(0.7, false);
            case "gemido_dor" -> new Onda(semente, 0.6).garganta(0, 0.4, new double[] {150, 118, 84}, new double[] {620, 1080, 2300}, 0.45, 30, 1, 0.012, 0.15).pronta(0.7, false);
            case "boitata" -> new Onda(semente, 1.6).sopro(0, 1.4, 3800, 5600, 0.9, 0.9, 0.25, 0.5).sopro(0, 1.4, 260, 200, 0.7, 0.9, 0.2, 0.5).graos(0.1, 1.2, 30, 1200, 5200, 0.004, 0.4).ondula(11, 0.5).pronta(0.65, false);
            case "boitata_dor" -> new Onda(semente, 0.7).sopro(0, 0.5, 5200, 1800, 0.8, 1, 0.006, 0.12).garganta(0, 0.3, new double[] {520, 760, 380}, new double[] {1400, 3000}, 0.6, 40, 0.7, 0.01, 0.1).pronta(0.7, false);
            case "brasa" -> new Onda(semente, 0.8).sopro(0, 0.7, 320, 1100, 0.7, 1.2, 0.03, 0.16).graos(0.02, 0.4, 24, 1100, 4800, 0.004, 0.4).pronta(0.75, false);
            case "coaxo" -> new Onda(semente, 0.9).garganta(0, 0.34 + v * 0.07, new double[] {88, 104 + v * 9, 92}, new double[] {420, 1150}, 0.06, 26, 1, 0.03, 0.08).garganta(0.42, 0.26, new double[] {92, 112, 84}, new double[] {430, 1180}, 0.06, 28, 0.7, 0.03, 0.08).pronta(0.7, false);
            case "coaxo_dor" -> new Onda(semente, 0.4).garganta(0, 0.27, new double[] {170, 250, 120}, new double[] {620, 1500}, 0.12, 34, 1, 0.01, 0.08).pronta(0.7, false);
            case "inchar" -> new Onda(semente, 1.7).garganta(0, 1.5, new double[] {70, 96, 150, 260, 420}, new double[] {380, 900, 1900}, 0.12, 21, 1, 0.12, 0.08).sopro(0, 1.4, 500, 1700, 1.2, 0.35, 0.6, 1).pronta(0.75, false);
            case "pulo_bufo" -> new Onda(semente, 0.3).tom(0, 0.2, 128, 270, 1, 0.01, 0.06, TRIANGULO).sopro(0, 0.08, 500, 300, 0.8, 0.5, 0.002, 0.02).pronta(0.6, false);
            case "zumbido" -> new Onda(semente, 1.1).garganta(0, 1, new double[] {168, 214, 188, 230, 176}, new double[] {900, 2400, 4100}, 0.12, 0, 1, 0.12, 0.2).ondula(16, 0.4).pronta(0.4, false);
            case "mapinguari" -> new Onda(semente, 2.2).garganta(0, 1.9, new double[] {52, 66, 58, 44}, new double[] {190, 430, 940}, 0.28, 17, 1.2, 0.2, 0.5).satura(2).pronta(0.85, false);
            case "rugido" -> new Onda(semente, 3.4).garganta(0, 2.5, new double[] {74, 128, 116, 88, 52}, new double[] {380, 760, 1500, 2700}, 0.42, 29, 1.4, 0.12, 0.7).sopro(0, 2.3, 900, 340, 0.6, 0.6, 0.15, 0.7).tom(0, 2, 58, 38, 0.6, 0.2, 0.7, SENO).satura(2.6).eco(0.24, 0.3).pronta(0.97, false);
            case "passo_gigante" -> new Onda(semente, 0.9).tom(0, 0.7, 74, 30, 1.5, 0.003, 0.16, SENO).sopro(0, 0.3, 420, 120, 0.6, 1, 0.002, 0.06).graos(0.03, 0.35, 26, 300, 1700, 0.007, 0.3).satura(1.5).pronta(0.9, false);
            // ---- de fundo
            case "sabia" -> {
                Onda o = new Onda(semente, 2.6);
                double t = 0;
                for (int i = 0; i < 6 + v; i++) {
                    double f = 2100 + 900 * o.s.real(), g = f * (0.8 + 0.5 * o.s.real()), d = 0.1 + 0.14 * o.s.real();
                    o.tom(t, d, f, g, 0.5, 0.025, 0.16, SENO).tom(t, d, f * 2, g * 2, 0.07, 0.025, 0.1, SENO);
                    t += d + 0.03 + 0.1 * o.s.real();
                }
                yield o.eco(0.17, 0.16).pronta(0.4, false);
            }
            case "bem_te_vi" -> new Onda(semente, 1.4).garganta(0, 0.16, new double[] {2300, 2750, 2500}, new double[] {2800, 5200}, 0.08, 0, 1, 0.02, 0.05).garganta(0.24, 0.1, new double[] {2250, 2450}, new double[] {2600, 5000}, 0.08, 0, 0.8, 0.015, 0.04)
                .garganta(0.42, 0.32, new double[] {2500, 3250, 2350}, new double[] {3000, 5600}, 0.08, 0, 1, 0.02, 0.1).eco(0.21, 0.14).pronta(0.38, false);
            case "cigarra" -> new Onda(semente, 5.5).sopro(0, 5.2, 5200, 5900, 7, 1, 1.4, 1.8).sopro(0, 5.2, 7600, 8200, 7, 0.5, 1.6, 1.6).ondula(38, 0.6).pronta(0.3, false);
            case "coruja" -> new Onda(semente, 2.4).tom(0, 0.36, 410, 372, 0.8, 0.08, 0.2, SENO).tom(0.55, 0.2, 392, 380, 0.6, 0.05, 0.12, SENO).tom(0.8, 0.6, 402, 350, 0.9, 0.09, 0.28, SENO).sopro(0, 1.3, 800, 700, 2, 0.05, 0.1, 0.5).eco(0.26, 0.24).pronta(0.45, false);
            case "sapo" -> {
                Onda o = new Onda(semente, 1.6);
                for (int i = 0; i < 4 + v; i++) o.garganta(i * 0.21, 0.13, new double[] {150 + v * 46, 190 + v * 50}, new double[] {700 + v * 260, 1900}, 0.05, 44, 1 - i * 0.08, 0.015, 0.04);
                yield o.pronta(0.4, false);
            }
            default -> instrumento(nome, semente);
        };
    }

    /** Instrumentos da música: "i_viola_52" é a viola na nota 52 da escala MIDI. */
    private static short[] instrumento(String nome, long semente) {
        String[] p = nome.split("_");
        if (p.length != 3 || !p[0].equals("i")) throw new IllegalArgumentException("Som desconhecido: " + nome);
        double f = 440 * Math.pow(2, (Integer.parseInt(p[2]) - 69) / 12.0);
        return switch (p[1]) {
            case "viola" -> new Onda(semente, 3.4).corda(0, 3.3, f, 0.62, f < 150 ? 3.4 : 2.8, 1).pronta(0.7, false);
            case "baixo" -> new Onda(semente, 2.2).tom(0, 2, f, f * 0.998, 1, 0.006, 0.55, TRIANGULO).tom(0, 1.2, f * 2, f * 2, 0.25, 0.004, 0.2, SENO).sopro(0, 0.03, 500, 300, 0.8, 0.25, 0.001, 0.008).pronta(0.75, false);
            case "marimba" -> new Onda(semente, 1.8).batida(0, f, MARIMBA, 0.34, 1).sopro(0, 0.02, 1100, 700, 1, 0.14, 0.001, 0.006).pronta(0.7, false);
            case "sino" -> new Onda(semente, 4).batida(0, f, SINO, 0.95, 1).pronta(0.6, false);
            case "pifano" -> {
                Onda o = new Onda(semente, 3.4);
                o.garganta(0, 3.3, new double[] {f * 0.97, f, f, f * 1.004, f * 0.997, f * 1.005, f * 0.996, f * 1.005, f * 0.996, f * 1.005, f * 0.996, f * 1.005, f * 0.997, f, f}, new double[] {f, f * 2}, 0.03, 0, 0.7, 0.045, 0.3);
                yield o.tom(0, 3.3, f, f, 0.35, 0.05, 40, SENO).sopro(0, 3.3, f * 2.02, f * 2, 5, 0.11, 0.03, 30).abafa(5200).pronta(0.5, true);
            }
            case "sanfona" -> {
                Onda o = new Onda(semente, 3);
                for (int i = 0; i < 3; i++) o.tom(0, 2.9, f * (1 + (i - 1) * 0.0042), f * (1 + (i - 1) * 0.0042), 0.3, 0.035, 60, i == 1 ? SERRA : QUADRADA);
                yield o.abafa(Math.min(6500, f * 7)).pronta(0.45, true);
            }
            case "nevoa" -> {
                Onda o = new Onda(semente, 7);
                for (int i = 0; i < 5; i++) o.tom(0, 6.8, f * (1 + (i - 2) * 0.0031) * (i == 4 ? 2 : 1), f * (1 + (i - 2) * 0.0029) * (i == 4 ? 2 : 1), i == 4 ? 0.1 : 0.3, 1.7, 2.1, i % 2 == 0 ? SENO : TRIANGULO);
                yield o.pronta(0.55, false);
            }
            case "zabumba" -> new Onda(semente, 0.8).tom(0, 0.7, 104, 54, 1.3, 0.002, 0.17, SENO).sopro(0, 0.05, 420, 240, 0.8, 0.4, 0.001, 0.012).pronta(0.85, false);
            case "bacalhau" -> new Onda(semente, 0.2).sopro(0, 0.12, 2300, 1700, 1, 1, 0.001, 0.018).batida(0, 420, MADEIRA, 0.015, 0.4).pronta(0.5, false);
            case "triangulo" -> new Onda(semente, 1.4).batida(0, 2980, new double[] {1, 1.63, 2.21, 2.9}, p[2].equals("1") ? 0.34 : 0.03, 1).pronta(0.4, false);
            case "chocalho" -> new Onda(semente, 0.2).sopro(0, 0.13, 6800, 5600, 0.8, 0.9, 0.018, 0.024).graos(0, 0.1, 22, 4200, 9000, 0.002, 0.3).pronta(0.4, false);
            case "alfaia" -> new Onda(semente, 1.1).tom(0, 1, 88, 41, 1.5, 0.002, 0.26, SENO).sopro(0, 0.09, 520, 200, 0.7, 0.9, 0.001, 0.02).satura(1.5).pronta(0.95, false);
            case "agogo" -> new Onda(semente, 0.5).batida(0, p[2].equals("1") ? 1180 : 880, new double[] {1, 1.51, 2.67, 3.9}, 0.09, 1).pronta(0.4, false);
            default -> throw new IllegalArgumentException("Instrumento desconhecido: " + nome);
        };
    }
}
