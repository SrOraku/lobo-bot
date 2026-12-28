package br.terraguara.som;

import br.terraguara.util.Sorteio;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** Compõe peças curtas na hora. Cada clima tem modo, andamento e instrumentos próprios; a semente muda o resto. */
final class Musica {
    static final int MENU = 0, DIA = 1, NOITE = 2, CAVERNA = 3, ENCANTE = 4, CHEFE = 5;

    /** Uma nota: quando começa (segundos), qual amostra, altura, volume, duração, lado e quanto ecoa. */
    record Nota(double em, String som, double passo, float volume, float dura, float lado, float eco) {}

    // Modos, em semitons a partir da tônica.
    private static final int[] MIXOLIDIO = {0, 2, 4, 5, 7, 9, 10}, NORDESTINO = {0, 2, 4, 6, 7, 9, 10}, DORICO = {0, 2, 3, 5, 7, 9, 10}, EOLIO = {0, 2, 3, 5, 7, 8, 10}, LIDIO = {0, 2, 4, 6, 7, 9, 11}, FRIGIO = {0, 1, 3, 5, 7, 8, 10};
    private static final int[] BASES_VIOLA = {40, 50, 60, 70}, BASES_MARIMBA = {55, 67, 79}, BASES_PIFANO = {72, 81}, BASES_SANFONA = {58, 68}, BASES_SINO = {72, 84}, BASES_NEVOA = {48, 60}, BASES_BAIXO = {36};

    final List<Nota> notas = new ArrayList<>();
    double duracao;
    private final Sorteio s;
    private int[] modo;
    private int tonica;

    private Musica(long semente) {
        s = new Sorteio(semente);
    }

    static Musica compor(int clima, long semente) {
        Musica m = new Musica(semente);
        switch (clima) {
            case MENU -> m.baiao();
            case DIA -> m.passeio();
            case NOITE -> m.sereno();
            case CAVERNA -> m.fundura();
            case ENCANTE -> m.encantada();
            default -> m.batalha();
        }
        m.notas.sort(Comparator.comparingDouble(Nota::em));
        return m;
    }

    /** Todas as amostras que a música pode pedir. */
    static List<String> instrumentos() {
        List<String> l = new ArrayList<>();
        juntar(l, "viola", BASES_VIOLA);
        juntar(l, "baixo", BASES_BAIXO);
        juntar(l, "sanfona", BASES_SANFONA);
        l.addAll(List.of("i_zabumba_0", "i_bacalhau_0", "i_triangulo_0", "i_triangulo_1", "i_chocalho_0"));
        juntar(l, "pifano", BASES_PIFANO);
        juntar(l, "marimba", BASES_MARIMBA);
        juntar(l, "nevoa", BASES_NEVOA);
        juntar(l, "sino", BASES_SINO);
        l.addAll(List.of("i_alfaia_0", "i_agogo_0", "i_agogo_1"));
        return l;
    }

    private static void juntar(List<String> l, String nome, int[] bases) {
        for (int b : bases) l.add("i_" + nome + "_" + b);
    }

    // ------------------------------------------------------------------ ferramentas

    /** Grau do modo (0 é a tônica, 7 a oitava) para nota MIDI. */
    private int altura(int grau) {
        return tonica + modo[Math.floorMod(grau, modo.length)] + 12 * Math.floorDiv(grau, modo.length);
    }

    private void nota(double em, String inst, int midi, double vol, double dura, double lado, double eco) {
        int[] bases = switch (inst) {
            case "viola" -> BASES_VIOLA;
            case "marimba" -> BASES_MARIMBA;
            case "pifano" -> BASES_PIFANO;
            case "sanfona" -> BASES_SANFONA;
            case "sino" -> BASES_SINO;
            case "nevoa" -> BASES_NEVOA;
            default -> BASES_BAIXO;
        };
        int b = bases[0];
        for (int c : bases) if (Math.abs(c - midi) < Math.abs(b - midi)) b = c;
        notas.add(new Nota(em, "i_" + inst + "_" + b, Math.pow(2, (midi - b) / 12.0), (float) vol, (float) dura, (float) lado, (float) eco));
    }

    private void toque(double em, String som, double vol, double lado, double eco) {
        notas.add(new Nota(em, som, 1 + (s.real() - 0.5) * 0.03, (float) (vol * (0.85 + 0.3 * s.real())), 9, (float) lado, (float) eco));
    }

    private int escolher(int[] v) {
        return v[s.ate(v.length)];
    }

    private double humano() {
        return (s.real() - 0.5) * 0.014;
    }

    /** Leva um grau para a nota do acorde mais próxima. */
    private static int noAcorde(int grau, int raiz) {
        for (int d = 0; d < 4; d++) for (int sinal = 1; sinal >= -1; sinal -= 2) {
            int q = Math.floorMod(grau + d * sinal - raiz, 7);
            if (q == 0 || q == 2 || q == 4) return grau + d * sinal;
        }
        return grau;
    }

    /** Uma frase de melodia: graus e tempos em colcheias. */
    private record Frase(int[] quando, int[] grau, int[] dura) {}

    /** Inventa dois compassos de melodia sobre dois acordes. */
    private Frase inventar(int[][] ritmos, int inicio, int[] acordes, int colcheias) {
        int[] a = ritmos[s.ate(ritmos.length)], b = ritmos[s.ate(ritmos.length)];
        int n = a.length + b.length;
        int[] q = new int[n], g = new int[n], d = new int[n];
        int grau = inicio, direcao = s.chance(0.5f) ? 1 : -1;
        for (int i = 0; i < n; i++) {
            boolean segundo = i >= a.length;
            q[i] = segundo ? b[i - a.length] + colcheias : a[i];
            int raiz = acordes[segundo ? 1 : 0];
            if (i > 0) {
                if (s.chance(0.28f)) direcao = -direcao;
                grau += direcao * (s.chance(0.72f) ? 1 : 2);
                if (grau > 13) direcao = -1;
                if (grau < 5) direcao = 1;
            }
            g[i] = q[i] % 4 == 0 || i == n - 1 ? noAcorde(grau, raiz) : grau;
            grau = g[i];
        }
        for (int i = 0; i < n; i++) d[i] = (i + 1 < n ? q[i + 1] : colcheias * 2) - q[i];
        return new Frase(q, g, d);
    }

    /** Toca a frase, encaixando as notas fortes nos acordes de agora. */
    private void cantar(Frase f, String inst, double em, double colcheia, int[] acordes, int porCompasso, int oitava, double vol, double lado, double eco, boolean fecha) {
        for (int i = 0; i < f.quando.length; i++) {
            int raiz = acordes[f.quando[i] >= porCompasso ? 1 : 0], g = f.grau[i];
            if (f.quando[i] % 4 == 0) g = noAcorde(g, raiz);
            boolean ultima = i == f.quando.length - 1;
            if (ultima && fecha) g = noAcorde(g, 0) / 7 * 7;
            double t = em + f.quando[i] * colcheia + humano(), d = Math.min(f.dura[i], 6) * colcheia;
            nota(t, inst, altura(g) + oitava * 12, vol * (f.quando[i] % 4 == 0 ? 1 : 0.86), d * (ultima ? 1.3 : 0.94), lado, eco);
            // Apojatura de vez em quando, jeito de pífano
            if (inst.equals("pifano") && f.dura[i] >= 2 && s.chance(0.18f)) nota(t - 0.055, inst, altura(g + 1) + oitava * 12, vol * 0.5, 0.055, lado, eco);
        }
    }

    /** Dedilhado da viola em cima de um acorde. */
    private void dedilhar(double em, double passo, int raiz, int[] desenho, int oitava, double vol, double eco) {
        int[] voz = {raiz - 7, raiz - 3, raiz, raiz + 2, raiz + 4, raiz + 7, raiz + 9};
        for (int i = 0; i < desenho.length; i++) {
            if (desenho[i] < 0) continue;
            nota(em + i * passo + humano(), "viola", altura(voz[desenho[i]]) + oitava * 12, vol * (i == 0 ? 1 : 0.62 + 0.2 * s.real()), 3, -0.22 + 0.06 * desenho[i], eco);
        }
    }

    // ------------------------------------------------------------------ peças

    private static final int[][] LENTOS = {{0, 3, 4, 6}, {0, 4}, {0, 2, 3, 4}, {0, 3, 6}, {2, 4, 6}, {0, 6}};
    private static final int[][] SOLTOS = {{0, 2, 3, 5, 6}, {0, 1, 2, 3, 5, 6}, {0, 3, 4, 6, 7}, {0, 2, 4, 5, 6, 7}, {1, 2, 3, 5, 6}};

    /** Abertura: baião com viola, sanfona, zabumba e triângulo. */
    private void baiao() {
        modo = s.chance(0.5f) ? NORDESTINO : MIXOLIDIO;
        tonica = 50 + s.ate(5);
        double c = 60.0 / (100 + s.ate(8)) / 2, comp = c * 8;
        int[][] caminhos = {{0, 6, 3, 0}, {0, 0, 6, 0}, {0, 3, 6, 0}, {0, 4, 6, 0}};
        int[] a = caminhos[s.ate(4)], b = {3, 0, 6, 0};
        Frase f1 = inventar(SOLTOS, 9, a, 8), f2 = inventar(SOLTOS, 8, new int[] {a[2], a[3]}, 8), g1 = inventar(SOLTOS, 11, b, 8), g2 = inventar(SOLTOS, 9, new int[] {b[2], b[3]}, 8);
        String forma = "iaabaabb" + "ae";
        double t = 0.3;
        for (int k = 0; k < forma.length(); k++) {
            char p = forma.charAt(k);
            int[] ac = p == 'b' ? b : a;
            boolean cheio = p != 'i' && p != 'e';
            for (int q = 0; q < 4; q++) {
                double x = t + q * comp;
                int raiz = ac[q] > 3 ? ac[q] - 7 : ac[q];
                dedilhar(x, c, raiz, k % 2 == 0 ? new int[] {0, 3, 4, 2, 5, 3, 4, 3} : new int[] {0, 4, 3, 5, 1, 4, 3, 2}, 0, 0.42, 0.22);
                // Bumbo do baião: um, "a" do um, e o repique
                nota(x + humano(), "baixo", altura(raiz) - 12, 0.5, c * 2.6, 0, 0.05);
                nota(x + c * 3, "baixo", altura(raiz + 4) - 12, 0.4, c * 1.6, 0, 0.05);
                nota(x + c * 4, "baixo", altura(raiz) - 12, 0.42, c * 2.4, 0, 0.05);
                if (p == 'i' && q < 2) continue;
                for (int r = 0; r < 2; r++) {
                    toque(x + r * 4 * c, "i_zabumba_0", 0.46, 0.1, 0.1);
                    toque(x + (r * 4 + 1.5) * c, "i_zabumba_0", 0.34, 0.1, 0.1);
                    toque(x + (r * 4 + 3) * c, "i_bacalhau_0", 0.16, 0.14, 0.12);
                }
                for (int r = 0; r < 16; r++) toque(x + r * c / 2, r % 4 == 2 ? "i_triangulo_1" : "i_triangulo_0", r % 4 == 2 ? 0.15 : 0.08, 0.38, 0.12);
                if (cheio && k > 3) for (int r = 1; r < 8; r += 2) toque(x + r * c, "i_chocalho_0", 0.09, -0.4, 0.1);
            }
            if (cheio) {
                String inst = k % 3 == 2 || p == 'b' ? "pifano" : "sanfona";
                int oit = inst.equals("pifano") ? 1 : 0;
                double v = inst.equals("pifano") ? 0.26 : 0.24;
                cantar(p == 'b' ? g1 : f1, inst, t, c, new int[] {ac[0], ac[1]}, 8, oit, v, 0.16, 0.26, false);
                cantar(p == 'b' ? g2 : f2, inst, t + 2 * comp, c, new int[] {ac[2], ac[3]}, 8, oit, v, 0.16, 0.26, true);
            }
            t += comp * 4;
        }
        for (int i = 0; i < 4; i++) nota(t + i * 0.05, "viola", altura(new int[] {-7, 0, 4, 9}[i]), 0.5, 3.4, -0.1, 0.3);
        duracao = t + 3.2;
    }

    /** De dia: viola solta e uma melodia que vai e vem, com bastante silêncio. */
    private void passeio() {
        modo = s.chance(0.6f) ? MIXOLIDIO : NORDESTINO;
        tonica = 48 + s.ate(6);
        double c = 60.0 / (66 + s.ate(16)) / 2, comp = c * 8;
        int[][] caminhos = {{0, 4, 3, 0}, {0, 6, 3, 0}, {0, 2, 3, 6}, {5, 3, 0, 4}};
        int[] a = caminhos[s.ate(4)], b = caminhos[s.ate(4)];
        String voz = s.chance(0.5f) ? "pifano" : "marimba";
        int oit = voz.equals("pifano") ? 1 : 1;
        Frase f1 = inventar(LENTOS, 9, a, 8), f2 = inventar(LENTOS, 7, new int[] {a[2], a[3]}, 8), g1 = inventar(LENTOS, 11, b, 8);
        int[][] desenhos = {{0, 2, 4, 3, 5, 4, 3, 2}, {0, 3, 4, 6, 4, 3, 4, 3}, {0, -1, 3, 4, 5, -1, 4, 3}};
        int[] d = desenhos[s.ate(3)];
        String forma = s.chance(0.5f) ? "iaaba" : "iabab";
        double t = 0.4;
        for (int k = 0; k < forma.length(); k++) {
            char p = forma.charAt(k);
            int[] ac = p == 'b' ? b : a;
            for (int q = 0; q < 4; q++) {
                int raiz = ac[q] > 3 ? ac[q] - 7 : ac[q];
                dedilhar(t + q * comp, c, raiz, d, 0, 0.34 + 0.05 * s.real(), 0.4);
                if (k > 0 && q % 2 == 0) nota(t + q * comp, "nevoa", altura(raiz + 7), 0.11, comp * 1.8, 0.2, 0.5);
            }
            if (p != 'i') {
                cantar(p == 'b' ? g1 : f1, voz, t, c, new int[] {ac[0], ac[1]}, 8, oit, 0.23, 0.2, 0.55, false);
                if (k % 2 == 1 || p == 'b') cantar(f2, voz, t + 2 * comp, c, new int[] {ac[2], ac[3]}, 8, oit, 0.21, 0.2, 0.55, true);
            }
            t += comp * 4;
        }
        for (int i = 0; i < 5; i++) nota(t + i * 0.13, "viola", altura(new int[] {-7, 0, 2, 4, 7}[i]), 0.34, 3.4, -0.2 + i * 0.1, 0.5);
        duracao = t + 4;
    }

    /** À noite: grave, espaçada, com sinos longe. */
    private void sereno() {
        modo = s.chance(0.5f) ? DORICO : EOLIO;
        tonica = 45 + s.ate(6);
        double c = 60.0 / (56 + s.ate(10)) / 2, comp = c * 8;
        int[][] caminhos = {{0, 5, 3, 0}, {0, 3, 0, 6}, {0, 2, 5, 6}};
        int[] a = caminhos[s.ate(3)];
        Frase f = inventar(LENTOS, 8, a, 8), g = inventar(LENTOS, 10, new int[] {a[2], a[3]}, 8);
        double t = 0.4;
        for (int k = 0; k < 4; k++) {
            for (int q = 0; q < 4; q++) {
                int raiz = a[q] > 3 ? a[q] - 7 : a[q];
                double x = t + q * comp;
                nota(x, "nevoa", altura(raiz), 0.17, comp * 1.1, -0.15, 0.5);
                nota(x + c * 0.5, "nevoa", altura(raiz + 4), 0.11, comp, 0.25, 0.5);
                dedilhar(x, c * 2, raiz, new int[] {0, 3, 4, s.chance(0.5f) ? 5 : 2}, 0, 0.3, 0.5);
                if (s.chance(0.6f)) nota(x + c * (3 + s.ate(4)), "sino", altura(noAcorde(raiz + 9 + s.ate(5), raiz)) + 12, 0.06, 4, 0.5 - s.real(), 0.8);
            }
            if (k > 0) cantar(k % 2 == 1 ? f : g, k == 2 ? "marimba" : "pifano", t + (k == 2 ? comp : 0), c, new int[] {a[0], a[1]}, 8, k == 2 ? 1 : 0, 0.18, 0.12, 0.65, k == 3);
            t += comp * 4;
        }
        nota(t, "viola", altura(-7), 0.34, 3.4, 0, 0.6);
        nota(t + 0.2, "viola", altura(0), 0.28, 3.4, 0.1, 0.6);
        nota(t + 0.5, "sino", altura(9) + 12, 0.07, 4, 0.3, 0.8);
        duracao = t + 5;
    }

    /** Embaixo da terra: quase só névoa e notas soltas. */
    private void fundura() {
        modo = s.chance(0.5f) ? FRIGIO : EOLIO;
        tonica = 41 + s.ate(5);
        double t = 0.5;
        for (int k = 0; k < 9; k++) {
            int raiz = escolher(new int[] {0, 0, 1, 5, 3}) - (s.chance(0.3f) ? 7 : 0);
            nota(t, "nevoa", altura(raiz + 7), 0.18, 7, -0.3, 0.7);
            nota(t + 1.3, "nevoa", altura(raiz + 11), 0.1, 6, 0.35, 0.7);
            for (int i = 0; i < 2 + s.ate(3); i++) nota(t + 1 + s.real() * 5, s.chance(0.6f) ? "marimba" : "sino", altura(noAcorde(raiz + 9 + s.ate(7), raiz)), 0.10 + 0.05 * s.real(), 4, s.real() - 0.5, 0.9);
            if (s.chance(0.4f)) nota(t + 3, "viola", altura(raiz), 0.24, 3.4, 0, 0.7);
            t += 6.4 + s.real() * 1.6;
        }
        duracao = t + 3;
    }

    /** Do outro lado do espelho: sete tempos, sinos e um modo que nunca pousa. */
    private void encantada() {
        modo = LIDIO;
        tonica = 53 + s.ate(4);
        double c = 60.0 / (84 + s.ate(12)) / 2, comp = c * 7;
        int[] a = {0, 1, 4, 1}, giro = {0, 2, 4, 6, 8, 4, 2};
        Frase f = inventar(new int[][] {{0, 3, 5}, {0, 2, 5}, {1, 3, 6}}, 11, a, 7);
        double t = 0.4;
        for (int k = 0; k < 6; k++) {
            for (int q = 0; q < 4; q++) {
                double x = t + q * comp;
                for (int i = 0; i < 7; i++) if (k < 5 || i % 2 == 0) nota(x + i * c, "sino", altura(a[q] + giro[(i + q) % 7]) + 12, i == 0 ? 0.11 : 0.065, 3, Math.sin(i * 0.9 + q) * 0.6, 0.75);
                nota(x, "nevoa", altura(a[q]), 0.17, comp * 1.2, -0.1, 0.6);
                if (k > 0) nota(x, "viola", altura(a[q] - 7), 0.26, 3, 0.1, 0.5);
            }
            if (k > 0 && k < 5) cantar(f, k % 2 == 1 ? "pifano" : "marimba", t + (k % 2) * 2 * comp, c, new int[] {a[0], a[1]}, 7, 1, 0.17, 0.25, 0.8, k == 4);
            t += comp * 4;
        }
        duracao = t + 4;
    }

    /** Mapinguari: alfaias de maracatu, agogô e a sanfona rosnando. */
    private void batalha() {
        modo = s.chance(0.5f) ? FRIGIO : DORICO;
        tonica = 45 + s.ate(4);
        double c = 60.0 / 138 / 2, comp = c * 8;
        int[] a = {0, 0, 1, 0}, b = {0, 5, 6, 0};
        Frase f = inventar(SOLTOS, 8, a, 8), g = inventar(SOLTOS, 11, b, 8);
        double t = 0.1;
        for (int k = 0; k < 12; k++) {
            int[] ac = k % 4 == 3 ? b : a;
            for (int q = 0; q < 4; q++) {
                double x = t + q * comp;
                int raiz = ac[q] > 3 ? ac[q] - 7 : ac[q];
                for (int r : new int[] {0, 3, 6, 10, 12}) toque(x + r * c / 2, "i_alfaia_0", r == 0 || r == 10 ? 0.62 : 0.44, r % 4 == 0 ? -0.2 : 0.2, 0.2);
                if (q == 3) for (int r = 0; r < 4; r++) toque(x + (12 + r) * c / 2, "i_alfaia_0", 0.4 + r * 0.05, 0, 0.2);
                for (int r : new int[] {0, 2, 4, 5, 7}) toque(x + r * c, r % 2 == 0 ? "i_agogo_0" : "i_agogo_1", 0.12, 0.45, 0.15);
                for (int r = 0; r < 16; r++) toque(x + r * c / 2, "i_chocalho_0", r % 4 == 0 ? 0.13 : 0.07, -0.45, 0.1);
                for (int r = 0; r < 8; r++) nota(x + r * c, "viola", altura(raiz + (r % 4 == 2 ? 4 : r % 4 == 3 ? 7 : 0)) - 5 + 5, 0.34, c * 1.4, -0.15, 0.15);
                nota(x, "baixo", altura(raiz) - 12, 0.6, comp * 0.8, 0, 0.05);
                if (k > 1 && q % 2 == 0) nota(x, "sanfona", altura(raiz), 0.13, comp * 1.7, 0.1, 0.25);
            }
            if (k > 1 && k % 2 == 0) cantar(f, "sanfona", t, c, new int[] {ac[0], ac[1]}, 8, 1, 0.22, 0.12, 0.25, false);
            if (k > 3 && k % 2 == 1) cantar(g, "pifano", t + 2 * comp, c, new int[] {ac[2], ac[3]}, 8, 1, 0.22, -0.12, 0.3, true);
            t += comp * 4;
        }
        duracao = t;
    }
}
