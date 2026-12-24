package br.terraguara.som;

import br.terraguara.util.Sorteio;

/** Oficina de som: osciladores, ruídos, cordas e gargantas somados num mesmo trecho. Nada vem de arquivo gravado. */
final class Onda {
    static final int TAXA = 44100;
    static final int SENO = 0, TRIANGULO = 1, SERRA = 2, QUADRADA = 3;

    final Sorteio s;
    private float[] a;

    Onda(long semente, double duracao) {
        s = new Sorteio(semente);
        a = new float[(int) (duracao * TAXA)];
    }

    /** Número ao acaso perto de v. */
    double perto(double v, double desvio) {
        return v * (1 + (s.real() * 2 - 1) * desvio);
    }

    private static double onda(int forma, double fase) {
        double f = fase - Math.floor(fase);
        return switch (forma) {
            case SENO -> Math.sin(f * Math.PI * 2);
            case TRIANGULO -> f < 0.5 ? f * 4 - 1 : 3 - f * 4;
            case SERRA -> 1 - f * 2;
            default -> f < 0.5 ? 0.8 : -0.8;
        };
    }

    /** Subida reta e queda exponencial. */
    private static double envelope(double t, double dur, double ataque, double queda) {
        double e = t < ataque ? t / ataque : Math.exp(-(t - ataque) / queda), solta = dur - t;
        return solta < 0.006 ? e * Math.max(0, solta / 0.006) : e;
    }

    /** Nota que desliza de uma altura para outra. */
    Onda tom(double em, double dur, double f0, double f1, double ganho, double ataque, double queda, int forma) {
        int i0 = (int) (em * TAXA), n = (int) (dur * TAXA);
        double fase = 0, r = Math.pow(f1 / f0, 1.0 / n), f = f0;
        for (int i = 0; i < n && i0 + i < a.length; i++) {
            a[i0 + i] += (float) (onda(forma, fase) * ganho * envelope(i / (double) TAXA, dur, ataque, queda));
            fase += f / TAXA;
            f *= r;
        }
        return this;
    }

    /** Sopro: ruído passando por um filtro que caminha de f0 a f1. */
    Onda sopro(double em, double dur, double f0, double f1, double q, double ganho, double ataque, double queda) {
        int i0 = (int) (em * TAXA), n = (int) (dur * TAXA);
        double c1 = 0, c2 = 0, k = 1 / q, a1 = 0, a2 = 0, a3 = 0;
        for (int i = 0; i < n && i0 + i < a.length; i++) {
            if ((i & 31) == 0) {
                double g = Math.tan(Math.PI * Math.min(0.45, f0 * Math.pow(f1 / f0, i / (double) n) / TAXA));
                a1 = 1 / (1 + g * (g + k));
                a2 = g * a1;
                a3 = g * a2;
            }
            double v3 = s.real() * 2 - 1 - c2, v1 = a1 * c1 + a2 * v3, v2 = c2 + a2 * c1 + a3 * v3;
            c1 = 2 * v1 - c1;
            c2 = 2 * v2 - c2;
            a[i0 + i] += (float) (v1 * k * 1.7 * ganho * envelope(i / (double) TAXA, dur, ataque, queda));
        }
        return this;
    }

    /** Muitos estalinhos ao acaso: cascalho, folhas, brasas, cacos. */
    Onda graos(double em, double dur, int quantos, double fMin, double fMax, double queda, double ganho) {
        for (int g = 0; g < quantos; g++) {
            double t = em + dur * Math.pow(s.real(), 1.5), f = fMin * Math.pow(fMax / fMin, s.real()), forca = ganho * (0.3 + 0.7 * s.real()) * (1 - 0.6 * (t - em) / dur), q = queda * (0.5 + s.real());
            int i0 = (int) (t * TAXA), n = (int) (q * 7 * TAXA);
            double fase = s.real(), passo = f / TAXA, cai = Math.exp(-1 / (q * TAXA)), e = forca;
            for (int i = 0; i < n && i0 + i < a.length; i++) {
                a[i0 + i] += (float) ((Math.sin(fase * Math.PI * 2) + (s.real() * 2 - 1) * 0.5) * e * Math.min(1, i / 12.0));
                fase += passo;
                e *= cai;
            }
        }
        return this;
    }

    /** Corpo batido: parciais que morrem mais rápido quanto mais agudos. */
    Onda batida(double em, double base, double[] razoes, double queda, double ganho) {
        double soma = 0;
        for (int i = 0; i < razoes.length; i++) soma += 1.0 / (1 + i * 0.7);
        for (int i = 0; i < razoes.length; i++) {
            double q = queda / (1 + i * 0.55);
            tom(em, Math.min(q * 7, a.length / (double) TAXA - em), base * razoes[i], base * razoes[i] * 0.995, ganho / (1 + i * 0.7) / soma * 1.8, 0.0012, q, SENO);
        }
        return this;
    }

    /** Corda dedilhada (Karplus-Strong), com o par de cordas levemente desafinado da viola. */
    Onda corda(double em, double dur, double freq, double brilho, double sustenta, double ganho) {
        umaCorda(em, dur, freq * 0.9988, brilho, sustenta, ganho * 0.55);
        umaCorda(em + 0.0045, dur, freq * 1.0016, brilho, sustenta, ganho * 0.5);
        return this;
    }

    private void umaCorda(double em, double dur, double freq, double brilho, double sustenta, double ganho) {
        double periodo = TAXA / freq - 0.5;
        int n = (int) periodo, i0 = (int) (em * TAXA), total = (int) (dur * TAXA);
        double sobra = periodo - n, coef = (1 - sobra) / (1 + sobra), passa = 0;
        double[] anel = new double[n];
        double b = 0;
        for (int i = 0; i < n; i++) {
            b += (s.real() * 2 - 1 - b) * brilho;
            anel[i] = b;
        }
        // Palhetada perto do cavalete: tira alguns harmônicos e dá o timbre metálico.
        int d = Math.max(1, (int) (n * 0.17));
        double[] p = new double[n];
        double media = 0;
        for (int i = 0; i < n; i++) {
            p[i] = anel[i] - anel[(i + n - d) % n] * 0.85;
            media += p[i];
        }
        for (int i = 0; i < n; i++) p[i] -= media / n;
        double anterior = 0, saida = 0, perda = Math.pow(0.001, 1 / (freq * sustenta));
        int k = 0;
        for (int i = 0; i < total && i0 + i < a.length; i++) {
            double x = p[k], m = (x + anterior) * 0.5 * perda;
            anterior = x;
            double y = coef * m + passa - coef * saida;
            passa = m;
            saida = y;
            p[k] = y;
            k = k + 1 == n ? 0 : k + 1;
            double solta = Math.min(1, (total - i) / (0.05 * TAXA));
            a[i0 + i] += (float) (x * ganho * 2.2 * solta);
        }
    }

    /**
     * Garganta: pulsos com altura desenhada por pontos, passando pelas ressonâncias da boca.
     * {@code rouca} mistura ar; {@code aspera} é o ronco, em batidas por segundo.
     */
    Onda garganta(double em, double dur, double[] alturas, double[] boca, double rouca, double aspera, double ganho, double ataque, double solta) {
        int i0 = (int) (em * TAXA), n = (int) (dur * TAXA);
        double[] seco = new double[n];
        double fase = 0, treme = 0, alvo = 0, lp = 0;
        for (int i = 0; i < n; i++) {
            double t = i / (double) n * (alturas.length - 1);
            int k = Math.min(alturas.length - 2, (int) t);
            double u = t - k, f = alturas[k] + (alturas[k + 1] - alturas[k]) * u * u * (3 - 2 * u);
            if (i % 400 == 0) alvo = (s.real() * 2 - 1) * 0.03;
            treme += (alvo - treme) * 0.004;
            fase += f * (1 + treme) / TAXA;
            double x = fase - Math.floor(fase), pulso = x < 0.62 ? Math.sin(x / 0.62 * Math.PI) * (1 - x) * 2 - 0.55 : -0.45;
            double ar = s.real() * 2 - 1;
            double v = pulso * (1 - rouca) + ar * rouca * (0.35 + 0.65 * Math.max(0, pulso + 0.45));
            if (aspera > 0) v *= 0.55 + 0.45 * Math.sin(i / (double) TAXA * aspera * Math.PI * 2 + Math.sin(i * 0.0007) * 1.5);
            lp += (v - lp) * 0.6;
            double tt = i / (double) TAXA, e = Math.min(1, tt / ataque) * Math.min(1, (dur - tt) / solta);
            seco[i] = lp * e * e * (3 - 2 * e);
        }
        for (int b = 0; b < boca.length; b++) {
            double g = Math.tan(Math.PI * Math.min(0.45, boca[b] / TAXA)), k = 1 / (4.5 + b), a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, c1 = 0, c2 = 0, gb = ganho / (1 + b * 0.75);
            for (int i = 0; i < n && i0 + i < a.length; i++) {
                double v3 = seco[i] - c2, v1 = a1 * c1 + a2 * v3, v2 = c2 + a2 * c1 + a3 * v3;
                c1 = 2 * v1 - c1;
                c2 = 2 * v2 - c2;
                a[i0 + i] += (float) ((v1 * k * 2.4 + (b == 0 ? seco[i] * 0.18 : 0)) * gb);
            }
        }
        return this;
    }

    /** Aperta os picos, engrossando o som. */
    Onda satura(double k) {
        double n = Math.tanh(k);
        for (int i = 0; i < a.length; i++) a[i] = (float) (Math.tanh(a[i] * k) / n);
        return this;
    }

    /** Tira os agudos. */
    Onda abafa(double freq) {
        double c = 1 - Math.exp(-2 * Math.PI * freq / TAXA), x = 0, y = 0;
        for (int i = 0; i < a.length; i++) {
            x += (a[i] - x) * c;
            y += (x - y) * c;
            a[i] = (float) y;
        }
        return this;
    }

    /** Tira os graves. */
    Onda afina(double freq) {
        double c = 1 - Math.exp(-2 * Math.PI * freq / TAXA), x = 0;
        for (int i = 0; i < a.length; i++) {
            x += (a[i] - x) * c;
            a[i] -= (float) x;
        }
        return this;
    }

    Onda eco(double atraso, double ganho) {
        int d = (int) (atraso * TAXA);
        for (int i = d; i < a.length; i++) a[i] += a[i - d] * (float) ganho;
        return this;
    }

    /** Sobe e desce o volume devagar, com um ritmo irregular. */
    Onda ondula(double freq, double fundo) {
        for (int i = 0; i < a.length; i++) {
            double t = i / (double) TAXA * freq * Math.PI * 2;
            a[i] *= (float) (1 - fundo * (0.5 + 0.33 * Math.sin(t) + 0.17 * Math.sin(t * 1.62 + 1)));
        }
        return this;
    }

    /** Emenda o fim no começo, para tocar sem parar. O trecho encurta pela metade da emenda. */
    Onda laco(double emenda) {
        int m = (int) (emenda * TAXA), n = a.length - m;
        float[] b = new float[n];
        System.arraycopy(a, 0, b, 0, n);
        for (int i = 0; i < m; i++) {
            float t = i / (float) m;
            b[i] = (float) (a[i] * Math.sin(t * Math.PI / 2) + a[n + i] * Math.cos(t * Math.PI / 2));
        }
        a = b;
        return this;
    }

    /** Ajusta o pico, corta o silêncio do fim e entrega em 16 bits. */
    short[] pronta(double pico, boolean inteira) {
        float maior = 1e-6f;
        for (float v : a) maior = Math.max(maior, Math.abs(v));
        double k = pico / maior * 32000;
        int fim = a.length;
        if (!inteira) {
            while (fim > 64 && Math.abs(a[fim - 1]) * k < 24) fim--;
            for (int i = 0; i < 64; i++) a[fim - 1 - i] *= i / 64f;
        }
        short[] r = new short[fim];
        for (int i = 0; i < fim; i++) r[i] = (short) Math.round(a[i] * k);
        return r;
    }
}
