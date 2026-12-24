package br.terraguara.render;

import static br.terraguara.render.Quadro.N;
import static br.terraguara.render.Quadro.luz;
import static br.terraguara.render.Quadro.misturar;
import static br.terraguara.render.Quadro.opaco;
import static br.terraguara.render.Quadro.paleta;

/**
 * Pinta por código todas as texturas de blocos. Nos blocos inteiros, o canal alfa diz onde entra a cor do bioma
 * (255 = tinge, 0 = não); nos recortados, ele é a transparência.
 */
final class DesenhoBlocos {
    private static final int TINTA = 0x1E1A17;
    private static final int[] PEDRA = {0x57545C, 0x67646B, 0x767379, 0x848287, 0x929094};
    private static final int[] TERRA = {0x4E2417, 0x63301F, 0x783D28, 0x8B4A32, 0x9C593D};
    private static final int[] CAPIM = {0x808C78, 0x9DA991, 0xB9C5AB, 0xD6E0C5, 0xEFF6E0};
    private static final int[] AREIA = {0xC99F61, 0xD9B377, 0xE5C48C, 0xEFD3A1, 0xF7E2B9};

    private DesenhoBlocos() {}

    static Quadro pintar(String nome) {
        Quadro q = new Quadro(nome);
        if (nome.startsWith("tabua_")) tabua(q, corDaMadeira(nome.substring(6)));
        else if (nome.startsWith("chita")) chita(q, nome.charAt(5) - '0');
        else if (nome.startsWith("pintura")) pintura(q, nome.charAt(7) - '0');
        else if (nome.startsWith("muda_")) muda(q, nome.substring(5));
        else if (nome.startsWith("milho")) milho(q, nome.charAt(5) - '0');
        else if (nome.startsWith("mandioca")) mandioca(q, nome.charAt(8) - '0');
        else if (nome.startsWith("lobeira")) lobeira(q, nome.charAt(7) - '0');
        else if (nome.startsWith("fogo")) fogo(q, nome.charAt(4) - '0');
        else if (nome.startsWith("quebra")) rachadura(q, nome.charAt(6) - '0');
        else if (nome.startsWith("min_")) minerio(q, nome.substring(4));
        else if (nome.startsWith("tronco_")) tronco(q, nome.substring(7));
        else if (nome.startsWith("folha_") || nome.equals("ipe_sagrado")) folhagem(q, nome);
        else if (!terreno(q, nome) && !construcao(q, nome) && !utilidade(q, nome) && !planta(q, nome)) {
            throw new IllegalArgumentException("Textura sem desenho: " + nome);
        }
        return q;
    }

    static int[] corDaMadeira(String m) {
        return switch (m) {
            case "ipe" -> new int[] {0x6B4524, 0x7F542E, 0x93653A, 0xA57648};
            case "jatoba" -> new int[] {0x7A3018, 0x913F22, 0xA8502E, 0xBA623B};
            case "araucaria" -> new int[] {0xB08A55, 0xC59F67, 0xD7B47B, 0xE5C690};
            default -> new int[] {0x8F8360, 0xA39772, 0xB6AA84, 0xC7BD97};
        };
    }

    // ------------------------------------------------------------------ terreno

    private static void rocha(Quadro q, int cx, int cy, int... cores) {
        q.tudo((x, y) -> {
            float[] c = q.celulas(x + q.ruido(x, y, 6, 1) * 4, y + q.ruido(x, y, 6, 2) * 4, cx, cy, 5);
            float t = q.fractal(x, y, 4, 3, 0) * 0.85f + c[2] * 0.32f - 0.1f;
            if (c[1] < 0.05f) t -= 0.4f;
            else if (c[1] < 0.12f) t += 0.14f;
            return paleta(t, x, y, cores);
        });
    }

    private static void solo(Quadro q, int... cores) {
        q.tudo((x, y) -> paleta(q.fractal(x, y, 5, 3, 0) * 0.8f + q.ruido(x, y, 16, 9) * 0.3f - 0.05f, x, y, cores));
        for (int i = 0; i < 9; i++) {
            int x = (int) (q.dado(i) * N), y = (int) (q.dado(i + 50) * N), l = q.dado(i + 90) > 0.5f ? 3 : 2;
            for (int k = 0; k < l; k++) {
                q.porVolta(x + k, y, opaco(luz(cores[cores.length - 1], 1.12f)));
                q.porVolta(x + k, y + 1, opaco(luz(cores[0], 0.85f)));
            }
        }
    }

    private static void franja(Quadro q, int altura, boolean tingida, int... cores) {
        for (int x = 0; x < N; x++) {
            int h = Math.round(altura + (q.ruido(x, 3, 8, 21) - 0.5f) * 5 + (q.dado(x + 300) - 0.5f) * 5);
            for (int y = 0; y < N; y++) {
                int atual = q.em(x, y);
                if (y < h) {
                    float t = q.fractal(x, y, 8, 2, 33) * 0.7f + 0.35f - y * 0.035f;
                    q.por(x, y, paleta(t, x, y, cores));
                } else {
                    if (y < h + 2) atual = luz(atual, y == h ? 0.62f : 0.82f);
                    q.por(x, y, tingida ? Quadro.alfa(atual, 0) : atual);
                }
            }
        }
    }

    private static boolean terreno(Quadro q, String nome) {
        switch (nome) {
            case "pedra" -> rocha(q, 3, 4, PEDRA);
            case "terra" -> solo(q, TERRA);
            case "grama_topo" -> {
                q.tudo((x, y) -> paleta(q.fractal(x, y, 5, 3, 0) * 0.55f + q.ruido(x, y, 18, 8, 3) * 0.55f - 0.05f, x, y, CAPIM));
                for (int i = 0; i < 34; i++) {
                    int x = (int) (q.dado(i) * N), y = (int) (q.dado(i + 60) * N);
                    q.porVolta(x, y, opaco(0xF6FCE9));
                    q.porVolta(x, y + 1, opaco(0xD9E4C8));
                    q.porVolta(x, y + 2, opaco(0x7C8875));
                }
            }
            case "grama_lado" -> {
                solo(q, TERRA);
                franja(q, 8, true, CAPIM);
            }
            case "areia" -> ondas(q, AREIA);
            case "areia_branca" -> ondas(q, 0xD3CEC4, 0xE2DED4, 0xEEEBE2, 0xF6F4ED, 0xFFFFFB);
            case "cascalho" -> q.tudo((x, y) -> {
                float[] c = q.celulas(x, y, 6, 6, 4);
                if (c[1] < 0.1f) return opaco(0x4B4743);
                float t = c[2] * 0.75f + (c[1] - 0.1f) * 0.9f - (y % 6) * 0.01f;
                return c[2] > 0.72f ? paleta(t - 0.2f, x, y, 0x7A5A47, 0x93705A, 0xA88670) : paleta(t, x, y, 0x605C5B, 0x77736F, 0x8F8B86, 0xA8A49D);
            });
            case "agua" -> q.tudo((x, y) -> paleta(q.fractal(x, y * 1.6f, 4, 2, 0), x, y, 0x2C7DA0, 0x3A8FB0, 0x4FA6C2, 0x7CC4D6));
            case "lava" -> q.tudo((x, y) -> {
                float[] c = q.celulas(x + q.ruido(x, y, 5, 1) * 6, y + q.ruido(x, y, 5, 2) * 6, 4, 4, 3);
                float t = Math.min(1, c[1] * 2.2f);
                return misturar(opaco(0xFFE27A), misturar(opaco(0xF2701D), opaco(0x8E1F0E), q.ruido(x, y, 8, 7)), t);
            });
            case "rocha_mae" -> rocha(q, 4, 5, 0x17151B, 0x2A2730, 0x3E3A45, 0x54505B, 0x6D6875);
            case "arenito" -> q.tudo((x, y) -> {
                float faixa = q.ruido(x, y + q.ruido(x, y, 4, 8) * 3, 2, 8, 1);
                float t = faixa * 0.8f + q.ruido(x, y, 16, 4) * 0.25f;
                return faixa > 0.68f ? paleta(t - 0.3f, x, y, 0xA9582F, 0xBF6E40, 0xCF8452) : paleta(t, x, y, 0xC98F55, 0xD8A468, 0xE4B77D, 0xEDC892);
            });
            case "arenito_topo" -> q.tudo((x, y) -> paleta(q.fractal(x, y, 4, 3, 0), x, y, 0xCF965C, 0xDBA96E, 0xE6BA81, 0xEFCB96));
            case "argila" -> q.tudo((x, y) -> paleta(q.fractal(x, y, 3, 3, 0), x, y, 0x8B8597, 0x9A94A5, 0xA9A3B2, 0xB8B2BF));
            case "terra_seca" -> q.tudo((x, y) -> {
                float[] c = q.celulas(x + q.ruido(x, y, 8, 1) * 3, y + q.ruido(x, y, 8, 2) * 3, 4, 4, 6);
                if (c[1] < 0.055f) return opaco(0x5B3320);
                float t = q.fractal(x, y, 6, 2, 0) * 0.5f + c[2] * 0.4f + Math.min(0.2f, c[1] * 0.7f);
                return paleta(c[1] < 0.12f ? t - 0.22f : t, x, y, 0xA3683F, 0xB97C4F, 0xCB9062, 0xD9A477);
            });
            case "terra_seca_lado" -> {
                solo(q, TERRA);
                franja(q, 6, false, 0xA3683F, 0xB97C4F, 0xCB9062, 0xD9A477);
            }
            case "serrapilheira", "serrapilheira_lado" -> {
                solo(q, 0x35231A, 0x452E20, 0x563A28, 0x674731);
                int[] cores = {0x8A5A2B, 0xA9702F, 0x6D4526, 0xC08A3A, 0x7B3E23, 0x5D6B2E};
                boolean lado = nome.endsWith("lado");
                for (int i = 0; i < (lado ? 34 : 74); i++) {
                    float cx = q.dado(i) * N, cy = lado ? q.dado(i + 80) * 9 : q.dado(i + 80) * N;
                    folhinha(q, cx, cy, 2.6f, 1.4f, q.dado(i + 160) * 6.28f, cores[(int) (q.dado(i + 240) * 5.99f)]);
                }
            }
            case "quartzito" -> q.tudo((x, y) -> {
                float v = Math.abs(q.ruido(x + y * 0.5f, y, 4, 2) - 0.5f);
                float t = q.fractal(x, y, 4, 3, 0);
                return v < 0.035f ? opaco(0xD9A9A0) : paleta(t, x, y, 0xC8C2C0, 0xD8D3D0, 0xE6E2DE, 0xF2EFEB);
            });
            case "quartzito_topo" -> q.tudo((x, y) -> paleta(q.fractal(x, y, 5, 3, 0), x, y, 0xD2CCC9, 0xDFDAD6, 0xEBE8E4, 0xF5F3EF));
            case "basalto" -> q.tudo((x, y) -> {
                int col = x / 8, l = x % 8;
                float t = q.ruido(x, y, 16, 6, 1) * 0.6f + q.dado(col) * 0.35f;
                if (l == 0) t -= 0.4f;
                if (l == 1) t += 0.2f;
                if ((y + (int) (q.dado(col + 9) * 32)) % 16 == 0) t -= 0.3f;
                return paleta(t, x, y, 0x24252C, 0x32343D, 0x41444E, 0x535661);
            });
            case "vidro_vulcanico" -> q.tudo((x, y) -> {
                float t = q.ruido(x + y, y, 3, 1) * 0.6f + q.fractal(x, y, 4, 2, 0) * 0.3f;
                float brilho = q.ruido(x - y * 0.7f, y * 0.3f, 6, 5);
                return brilho > 0.8f ? opaco(0x7A66A8) : paleta(t, x, y, 0x100B18, 0x1A1326, 0x261C38, 0x35284C);
            });
            case "ametista" -> cristal(q, 0x5B2A86, 0x7A3FB0, 0x9A5CD0, 0xBC86E8, 0xDDB8FA);
            case "pedra_musgo" -> {
                seixos(q, PEDRA);
                q.sobre((x, y) -> q.fractal(x, y, 4, 2, 60) + (q.dado(x * 40 + y) - 0.5f) * 0.12f > 0.54f
                        ? paleta(q.ruido(x, y, 12, 61), x, y, 0x3F5A24, 0x54752E, 0x6C9139) : 0);
            }
            case "lama" -> q.tudo((x, y) -> {
                float t = q.fractal(x, y, 4, 3, 0);
                return t > 0.72f ? opaco(0x8C7462) : paleta(t, x, y, 0x36271F, 0x443228, 0x534034, 0x624D40);
            });
            case "terra_arada" -> q.tudo((x, y) -> {
                float s = (float) Math.sin((y + q.ruido(x, y, 6, 1) * 2) * Math.PI / 4);
                return paleta(0.45f + s * 0.4f + q.ruido(x, y, 16, 2) * 0.2f - 0.1f, x, y, TERRA);
            });
            case "pedra_encantada" -> {
                rocha(q, 3, 3, 0x1D3B47, 0x27505C, 0x336672, 0x427E88, 0x569A9F);
                q.sobre((x, y) -> Math.abs(q.ruido(x, y, 4, 40) - 0.5f) < 0.018f ? opaco(0x7FF2D6) : 0);
            }
            case "solo_encantado" -> {
                q.tudo((x, y) -> paleta(q.fractal(x, y, 5, 3, 0) * 0.6f + q.ruido(x, y, 16, 8, 3) * 0.5f - 0.05f, x, y, 0x135A56, 0x1B7A6E, 0x279A85, 0x3FBE9C, 0x74E3B9));
                for (int i = 0; i < 10; i++) q.porVolta((int) (q.dado(i) * N), (int) (q.dado(i + 40) * N), opaco(0xD6FFE9));
            }
            case "solo_encantado_lado" -> {
                rocha(q, 3, 3, 0x1D3B47, 0x27505C, 0x336672, 0x427E88, 0x569A9F);
                franja(q, 8, false, 0x135A56, 0x1B7A6E, 0x279A85, 0x3FBE9C, 0x74E3B9);
            }
            default -> {
                return false;
            }
        }
        return true;
    }

    private static void ondas(Quadro q, int... cores) {
        q.tudo((x, y) -> {
            float o = (float) Math.sin((y * 2 + (q.ruido(x, y, 4, 1) + q.ruido(x, y, 8, 2) * 0.5f) * 10) * Math.PI / 8);
            return paleta(0.5f + o * 0.22f + (q.fractal(x, y, 8, 2, 3) - 0.5f) * 0.7f, x, y, cores);
        });
    }

    private static void seixos(Quadro q, int... cores) {
        q.tudo((x, y) -> {
            float[] c = q.celulas(x, y, 4, 4, 5);
            if (c[1] < 0.07f) return opaco(luz(cores[0], 0.62f));
            float t = c[2] * 0.45f + Math.min(0.35f, c[1]) + q.ruido(x, y, 12, 7) * 0.3f;
            return paleta(t, x, y, cores);
        });
    }

    private static void cristal(Quadro q, int... cores) {
        q.tudo((x, y) -> {
            float[] c = q.celulas(x, y + x * 0.4f, 4, 4, 5);
            float t = c[2] * 0.8f + ((x + y) % 7 == 0 ? 0.12f : 0);
            if (c[1] < 0.05f) t += 0.45f;
            return paleta(t, x, y, cores);
        });
    }

    private static void minerio(Quadro q, String qual) {
        rocha(q, 3, 4, PEDRA);
        int[] c = switch (qual) {
            case "carvao" -> new int[] {0x16151A, 0x2B2A31, 0x4B4A54};
            case "cobre" -> new int[] {0x8E4A1E, 0xD9793A, 0x4FA58A};
            case "ferro" -> new int[] {0x8C5A3C, 0xC99873, 0xEBCBAE};
            case "ouro" -> new int[] {0xA8700E, 0xF0B81F, 0xFFE88A};
            default -> new int[] {0xA8480C, 0xF58A1C, 0xFFD08A};
        };
        float[][] pontos = {{8, 7}, {22, 10}, {13, 19}, {26, 24}, {6, 27}, {17, 2}};
        for (int i = 0; i < pontos.length; i++) {
            float cx = pontos[i][0] + q.dado(i) * 4 - 2, cy = pontos[i][1] + q.dado(i + 20) * 4 - 2;
            for (int k = 0; k < 3; k++) {
                float px = cx + (q.dado(i * 7 + k + 40) - 0.5f) * 6, py = cy + (q.dado(i * 7 + k + 90) - 0.5f) * 5, r = 1.3f + q.dado(i * 7 + k + 140) * 1.3f;
                for (int dy = -3; dy <= 3; dy++) {
                    for (int dx = -3; dx <= 3; dx++) {
                        float d = Math.abs(dx) + Math.abs(dy) * 1.1f;
                        int x = Math.round(px) + dx, y = Math.round(py) + dy;
                        if (d <= r) q.porVolta(x, y, opaco(dy + dx < 0 ? c[2] : c[1]));
                        else if (d <= r + 1 && (q.volta(x, y) == opaco(c[1]) || q.volta(x, y) == opaco(c[2])) == false) q.porVolta(x, y, opaco(c[0]));
                    }
                }
            }
        }
    }

    // ------------------------------------------------------------------ madeira e folhas

    private static void tabua(Quadro q, int[] c) {
        q.tudo((x, y) -> {
            int r = y / 8, l = y % 8, emenda = (int) (q.dado(r + 5) * 26) + 3;
            float t = q.ruido(x + q.dado(r) * 90, y, 4, 32, 1) * 0.55f + q.ruido(x, y, 8, 32, 2) * 0.35f + q.dado(r + 30) * 0.28f - 0.05f;
            if (l == 7) return opaco(luz(c[0], 0.66f));
            if (l == 0) t += 0.22f;
            if (x == emenda) return opaco(luz(c[0], 0.72f));
            if ((x == emenda - 2 || x == emenda + 2) && (l == 2 || l == 5)) return opaco(luz(c[0], 0.55f));
            return paleta(t, x, y, c);
        });
    }

    private static void tronco(Quadro q, String nome) {
        boolean topo = nome.endsWith("_topo");
        String m = topo ? nome.substring(0, nome.length() - 5) : nome;
        int[] casca = switch (m) {
            case "ipe" -> new int[] {0x4A3B30, 0x5F4E40, 0x766353, 0x8D7A68};
            case "jatoba" -> new int[] {0x4F3730, 0x684A40, 0x826055, 0x9A776A};
            case "araucaria" -> new int[] {0x4C392E, 0x6B5142, 0x886A56, 0xA5846C};
            case "encantado" -> new int[] {0x16283A, 0x1E3B52, 0x2A536C, 0x3B6F88};
            default -> new int[] {0x6F695C, 0x878172, 0x9E9888, 0xB4AE9D};
        };
        if (topo) {
            int[] miolo = m.equals("encantado") ? new int[] {0x2E7F86, 0x47A6A3, 0x72D0BE} : corDaMadeira(m);
            q.tudo((x, y) -> {
                float dx = x - 15.5f, dy = y - 15.5f, d = Math.max(Math.abs(dx), Math.abs(dy)) * 0.55f + (float) Math.sqrt(dx * dx + dy * dy) * 0.45f;
                d += (q.ruido(x, y, 5, 1) - 0.5f) * 1.6f;
                if (d > 14.2f) return paleta(q.ruido(x, y, 10, 3), x, y, casca);
                if (d > 13.2f) return opaco(luz(miolo[0], 0.7f));
                float anel = (float) Math.sin(d * 1.75f);
                return paleta(0.5f + anel * 0.38f + (q.ruido(x, y, 12, 4) - 0.5f) * 0.2f, x, y, miolo);
            });
            return;
        }
        switch (m) {
            case "buriti" -> q.tudo((x, y) -> {
                float t = q.ruido(x, y, 16, 3, 1) * 0.55f + 0.25f;
                int l = (y + (int) (q.ruido(x, y, 4, 4) * 2)) % 11;
                if (l == 0) t -= 0.45f;
                if (l == 1) t += 0.3f;
                return paleta(t, x, y, casca);
            });
            case "jatoba" -> q.tudo((x, y) -> {
                float t = q.fractal(x, y, 4, 3, 1) * 0.8f + 0.1f, v = q.ruido(x, y, 5, 14, 6);
                return paleta(v > 0.78f ? t - 0.35f : t, x, y, casca);
            });
            case "araucaria" -> q.tudo((x, y) -> {
                float[] c = q.celulas(x, y, 5, 4, 3);
                return paleta(c[1] < 0.09f ? 0 : 0.2f + c[2] * 0.4f + c[1] * 0.9f, x, y, casca);
            });
            default -> q.tudo((x, y) -> {
                float s = Math.abs(((x + q.ruido(x, y, 4, 5, 1) * 5) % 6.4f) - 3.2f) / 3.2f;
                float t = s * 0.75f + q.ruido(x, y, 16, 8, 2) * 0.35f - 0.05f;
                return paleta(t, x, y, casca);
            });
        }
        if (m.equals("encantado")) q.sobre((x, y) -> Math.abs(q.ruido(x, y, 5, 3, 50) - 0.5f) < 0.03f ? opaco(0x6FF0E0) : 0);
    }

    /** Folha pontuda girada, emendando nas bordas. */
    private static void folhinha(Quadro q, float cx, float cy, float comp, float larg, float ang, int cor) {
        float c = (float) Math.cos(ang), s = (float) Math.sin(ang);
        int r = (int) Math.ceil(comp) + 1;
        for (int dy = -r; dy <= r; dy++) {
            for (int dx = -r; dx <= r; dx++) {
                float u = (dx * c + dy * s) / comp, v = (-dx * s + dy * c) / larg;
                if (Math.abs(u) > 1 || Math.abs(v) > 1 - u * u) continue;
                float f = 1 + (v < 0 ? 0.14f : -0.14f) - (Math.abs(v) < 0.22f ? 0.1f : 0);
                q.porVolta(Math.round(cx) + dx, Math.round(cy) + dy, opaco(luz(cor, f)));
            }
        }
    }

    private static void florzinha(Quadro q, float cx, float cy, float r, int cor, int miolo) {
        for (int k = 0; k < 5; k++) {
            float a = k * 1.2566f + cx;
            folhinha(q, cx + (float) Math.cos(a) * r * 0.75f, cy + (float) Math.sin(a) * r * 0.75f, r * 0.8f, r * 0.62f, a, luz(cor, 0.92f + k * 0.045f));
        }
        q.porVolta(Math.round(cx), Math.round(cy), opaco(miolo));
    }

    private static void folhagem(Quadro q, String nome) {
        switch (nome) {
            case "folha_ipe", "folha_ipe_roxo", "ipe_sagrado" -> {
                int[] c = nome.equals("folha_ipe") ? new int[] {0xD99A00, 0xF2B90F, 0xFFD02E, 0xFFE169}
                        : nome.equals("ipe_sagrado") ? new int[] {0xF2C94A, 0xFFE07A, 0xFFF0AE, 0xFFFBE0} : new int[] {0xA8327E, 0xC94B9B, 0xE06DB4, 0xF297CB};
                for (int i = 0; i < 30; i++) folhinha(q, q.dado(i) * N, q.dado(i + 90) * N, 3.4f, 2.4f, q.dado(i + 200) * 6.3f, luz(c[0], 0.78f + q.dado(i + 500) * 0.2f));
                for (int i = 0; i < 26; i++) florzinha(q, q.dado(i + 300) * N, q.dado(i + 400) * N, 2.7f, c[1 + (int) (q.dado(i + 450) * 2.99f)], 0xC96A12);
            }
            case "folha_araucaria" -> {
                for (int i = 0; i < 46; i++) {
                    float a = q.dado(i + 200) * 6.3f, cx = q.dado(i) * N, cy = q.dado(i + 90) * N;
                    int cor = new int[] {0x1F4A2A, 0x2B5F35, 0x3B7542, 0x4F8C4E}[(int) (q.dado(i + 300) * 3.99f)];
                    for (int k = -4; k <= 4; k++) {
                        q.porVolta(Math.round(cx + (float) Math.cos(a) * k), Math.round(cy + (float) Math.sin(a) * k), opaco(cor));
                        if (k % 2 == 0) {
                            q.porVolta(Math.round(cx + (float) Math.cos(a) * k - (float) Math.sin(a) * 1.5f), Math.round(cy + (float) Math.sin(a) * k + (float) Math.cos(a) * 1.5f), opaco(luz(cor, 1.18f)));
                            q.porVolta(Math.round(cx + (float) Math.cos(a) * k + (float) Math.sin(a) * 1.5f), Math.round(cy + (float) Math.sin(a) * k - (float) Math.cos(a) * 1.5f), opaco(luz(cor, 0.85f)));
                        }
                    }
                }
            }
            case "folha_buriti" -> {
                for (int i = 0; i < 20; i++) {
                    float a = (q.dado(i + 200) - 0.5f) * 1.6f + (i % 2) * 3.14f, cx = q.dado(i) * N, cy = q.dado(i + 90) * N;
                    folhinha(q, cx, cy, 9, 1.7f, a, new int[] {0x93A387, 0xB2C2A3, 0xD0DEBF, 0xEAF4DA}[(int) (q.dado(i + 300) * 3.99f)]);
                }
            }
            case "folha_encantada" -> {
                for (int i = 0; i < 62; i++) {
                    folhinha(q, q.dado(i) * N, q.dado(i + 90) * N, 3.2f, 2f, q.dado(i + 200) * 6.3f,
                            new int[] {0x1E7F8C, 0x2BA5A3, 0x46C9B4, 0x7DE8C8, 0xB07AE0}[(int) (q.dado(i + 300) * 4.99f)]);
                }
            }
            default -> {
                for (int i = 0; i < 76; i++) {
                    folhinha(q, q.dado(i) * N, q.dado(i + 90) * N, 3.4f, 1.9f, q.dado(i + 200) * 6.3f,
                            new int[] {0x7E8C74, 0x9DAC90, 0xBCCBAC, 0xDCE9CB}[(int) (q.dado(i + 300) * 3.99f)]);
                }
            }
        }
    }

    // ------------------------------------------------------------------ construção

    private static void bisel(Quadro q, int x0, int y0, int x1, int y1) {
        for (int x = x0; x <= x1; x++) {
            q.tom(x, y0, 1.22f);
            q.tom(x, y1, 0.68f);
        }
        for (int y = y0; y <= y1; y++) {
            q.tom(x0, y, 1.12f);
            q.tom(x1, y, 0.78f);
        }
    }

    private static void alvenaria(Quadro q, int larg, int alt, int junta, int... cores) {
        q.tudo((x, y) -> {
            int r = y / alt, off = r % 2 * larg / 2, col = Math.floorMod(x + off, N) / larg, lx = (x + off) % larg, ly = y % alt;
            if (lx == larg - 1 || ly == alt - 1) return opaco(luz(junta, 0.92f + q.ruido(x, y, 16, 3) * 0.16f));
            float t = q.dado(r * 7 + col) * 0.5f + q.fractal(x, y, 8, 2, 1) * 0.6f - 0.05f;
            if (ly == 0 || lx == 0) t += 0.2f;
            if (ly == alt - 2) t -= 0.25f;
            return paleta(t, x, y, cores);
        });
    }

    private static void metal(Quadro q, int... cores) {
        q.tudo((x, y) -> paleta(q.ruido(x, y, 2, 32, 1) * 0.35f + (31 - y) / 31f * 0.35f + q.ruido(x + y, y, 3, 2) * 0.3f, x, y, cores));
        bisel(q, 0, 0, 31, 31);
        for (int i = 3; i < 29; i++) {
            q.tom(i, 3, 0.8f);
            q.tom(i, 28, 1.15f);
            q.tom(3, i, 0.85f);
            q.tom(28, i, 1.1f);
        }
        for (int[] c : new int[][] {{5, 5}, {26, 5}, {5, 26}, {26, 26}}) q.bola(c[0], c[1], 1.5f, 1.5f, cores[cores.length - 1]);
    }

    private static boolean construcao(Quadro q, String nome) {
        switch (nome) {
            case "pedra_bruta" -> seixos(q, 0x5B585F, 0x6E6B72, 0x828087, 0x97949A);
            case "pedra_lavrada" -> alvenaria(q, 16, 16, 0x504D55, 0x74717A, 0x828089, 0x908E97, 0x9E9CA5);
            case "tijolo" -> alvenaria(q, 16, 8, 0xC9B79E, 0x8E3B22, 0xA5492B, 0xB85A38, 0xC96D48);
            case "parede_caiada" -> q.tudo((x, y) -> paleta(q.fractal(x, y, 3, 4, 0) * 0.9f + 0.1f, x, y, 0xD8D2C4, 0xE8E4D8, 0xF3F0E7, 0xFBFAF4));
            case "telha" -> q.tudo((x, y) -> {
                int r = y / 11, l = y - r * 11, lx = (x + r % 2 * 4) % 8;
                float redondo = (float) Math.sin((lx + 0.5f) / 8 * Math.PI);
                float t = redondo * 0.75f + q.dado(r * 5 + (x + r % 2 * 4) / 8 % 4) * 0.25f - (l == 0 ? 0.6f : l == 10 ? -0.2f : 0);
                return paleta(t, x, y, 0x6E2A17, 0x99412A, 0xBD5B3A, 0xD9784F);
            });
            case "calcada" -> q.tudo((x, y) -> {
                float o = y + (float) Math.sin(x * Math.PI / 16) * 5;
                boolean preto = Math.floorMod((int) Math.floor(o), 16) < 8;
                float[] c = q.celulas(x, y, 9, 9, 3);
                if (c[1] < 0.06f) return opaco(preto ? 0x1A1A1F : 0xA8A498);
                return preto ? paleta(c[2], x, y, 0x2A2A31, 0x3A3A42, 0x4A4A53) : paleta(c[2], x, y, 0xD9D5C8, 0xE8E5DA, 0xF6F4EC);
            });
            case "azulejo" -> q.tudo((x, y) -> {
                float ax = Math.abs(x - 15.5f), ay = Math.abs(y - 15.5f), d = (float) Math.sqrt(ax * ax + ay * ay), dc = (float) Math.hypot(15.5f - ax, 15.5f - ay);
                if (x == 0 || y == 0) return opaco(0xB9B4A6);
                float a = Math.min(ax, ay), b = Math.max(ax, ay);
                boolean petala = b < 11 && b > 2.5f && a < 2.9f - Math.abs(b - 6.5f) * 0.45f;
                boolean diagonal = Math.abs(ax - ay) < 1.6f && d > 5 && d < 12.5f;
                boolean canto = dc < 7.4f && dc > 5.4f || dc < 2.6f;
                if (d < 2.4f) return opaco(0xF2B632);
                if (petala) return opaco(a < 0.9f ? 0x8FB6DA : 0x1F4E8C);
                if (diagonal || canto) return opaco(0x3A74B8);
                return paleta(0.6f + q.ruido(x, y, 6, 1) * 0.4f, x, y, 0xE4E6E2, 0xF1F3EF, 0xFBFCFA);
            });
            case "cobogo" -> {
                q.tudo((x, y) -> {
                    float lx = x % 16 - 7.5f, ly = y % 16 - 7.5f, d = (float) Math.sqrt(lx * lx + ly * ly);
                    boolean vaza = Math.min(Math.abs(lx), Math.abs(ly)) > 1 && d < 6.4f;
                    if (vaza) return 0;
                    return paleta(0.35f + q.ruido(x, y, 8, 1) * 0.5f - (d < 7.4f && d >= 6.4f && ly + lx < 0 ? 0.35f : 0), x, y, 0xB08F6C, 0xCDAE89, 0xE2C6A3, 0xF0DBBD);
                });
            }
            case "palha" -> q.tudo((x, y) -> {
                float t = q.ruido(x + q.ruido(x, y, 6, 4) * 3, y, 20, 5, 1) * 0.8f + q.ruido(x, y, 24, 2) * 0.25f;
                if (y % 11 == 5) t -= 0.35f;
                return paleta(t, x, y, 0xA87E2C, 0xC79C3E, 0xE0B853, 0xF1D178);
            });
            case "vidro" -> {
                q.tudo((x, y) -> {
                    boolean borda = x == 0 || y == 0 || x == 31 || y == 31;
                    if (borda) return opaco(x == 0 || y == 0 ? 0xE6F7F7 : 0xA9CBD1);
                    int s = x + y;
                    boolean brilho = (s >= 17 && s <= 19 || s == 22) && x > 4 && y > 4 && x < 18 && y < 18 || (s == 44 || s == 45) && x > 17 && y > 17 && x < 28 && y < 28;
                    return brilho ? opaco(0xF4FFFF) : 0;
                });
            }
            case "bloco_carvao" -> cristal(q, 0x121116, 0x1D1C22, 0x2A2931, 0x3D3C47);
            case "bloco_cobre" -> metal(q, 0xA04F22, 0xC46A33, 0xDE8449, 0xF2A56C);
            case "bloco_ferro" -> metal(q, 0xA9A9AD, 0xC4C4C8, 0xDADADD, 0xF0F0F2);
            case "bloco_ouro" -> metal(q, 0xC98A10, 0xEBB022, 0xFACB43, 0xFFE88A);
            case "bloco_topazio" -> {
                cristal(q, 0xD96A0F, 0xF08A20, 0xFFA83F, 0xFFC873, 0xFFE9BF);
                bisel(q, 0, 0, 31, 31);
            }
            case "porta_baixo", "porta_cima" -> {
                boolean cima = nome.equals("porta_cima");
                q.tudo((x, y) -> {
                    int l = x % 8;
                    float t = q.ruido(x, y, 8, 3, x / 8) * 0.6f + 0.2f;
                    if (l == 7) t = -0.2f;
                    return paleta(t, x, y, 0x1D466C, 0x27598A, 0x336BA2, 0x4681BA);
                });
                q.caixa(0, 0, 1, 31, 0x163756).caixa(30, 0, 31, 31, 0x163756);
                if (cima) {
                    q.caixa(0, 0, 31, 1, 0x163756);
                    q.sobre((x, y) -> x > 6 && x < 25 && y > 5 && y < 24 ? opaco(x == 7 || y == 6 ? 0x163756 : 0x5E93C8) : 0);
                    for (int y = 8; y < 22; y++) for (int x = 9; x < 23; x++) q.por(x, y, x == 15 || x == 16 || y == 15 ? opaco(0x336BA2) : 0);
                } else {
                    q.caixa(0, 30, 31, 31, 0x163756);
                    q.sobre((x, y) -> y > 5 && y < 9 || y > 22 && y < 26 ? paleta(0.5f + q.ruido(x, y, 8, 3) * 0.4f, x, y, 0x27598A, 0x4681BA, 0x6FA3D2) : 0);
                    q.bola(26, 3, 2, 2, 0xE0B040);
                }
            }
            case "alcapao" -> {
                tabua(q, corDaMadeira("ipe"));
                q.caixa(0, 0, 31, 2, 0x5E3B1D).caixa(0, 29, 31, 31, 0x5E3B1D).caixa(0, 0, 2, 31, 0x5E3B1D).caixa(29, 0, 31, 31, 0x5E3B1D);
                for (int y = 8; y < 24; y++) for (int x = 8; x < 24; x++) if (x % 8 > 1 && y % 8 > 1) q.por(x, y, 0);
                bisel(q, 0, 0, 31, 31);
            }
            default -> {
                return false;
            }
        }
        return true;
    }

    private static void chita(Quadro q, int cor) {
        int fundo = new int[] {0xC4261D, 0xF0B323, 0x1F5FA8, 0x2E7D3A, 0xE8689A, 0x6A3496, 0xF4EDDF, 0x201D24}[cor];
        int flor = new int[] {0xF7C83B, 0xD9362B, 0xF6A6C1, 0xF2C230, 0xFFF3DD, 0xF5B638, 0xD9362B, 0xE8503A}[cor];
        int petala = new int[] {0xF6E7C6, 0xF6F0DA, 0xF7D348, 0xE8503A, 0xC4264F, 0xF08CB4, 0x2C6BB0, 0xF7C83B}[cor];
        int folha = cor == 3 ? 0xA7D05A : 0x2F8C3F;
        q.tudo((x, y) -> paleta(0.4f + q.ruido(x, y, 16, 1) * 0.4f + (x + y) % 2 * 0.12f, x, y, luz(fundo, 0.88f), fundo, luz(fundo, 1.1f)));
        float[][] f = {{9, 9, 5.2f}, {25, 24, 4.6f}, {25, 7, 2.6f}, {8, 26, 2.8f}};
        for (float[] c : f) {
            for (int k = 0; k < 4; k++) folhinha(q, c[0] + (float) Math.cos(k * 1.57 + 0.8) * c[2] * 1.3f, c[1] + (float) Math.sin(k * 1.57 + 0.8) * c[2] * 1.3f, c[2] * 0.7f, c[2] * 0.36f, k * 1.57f + 0.8f, folha);
        }
        for (int i = 0; i < f.length; i++) {
            florzinha(q, f[i][0], f[i][1], f[i][2], i % 2 == 0 ? flor : petala, 0x7A2A12);
            if (f[i][2] > 4) florzinha(q, f[i][0], f[i][1], f[i][2] * 0.42f, i % 2 == 0 ? petala : flor, 0x7A2A12);
        }
    }

    private static void pintura(Quadro q, int qual) {
        q.tudo((x, y) -> paleta(q.fractal(x, y, 4, 3, 0), x, y, 0xC08A58, 0xD09C69, 0xDDAE7C, 0xE8C092));
        int o = 0x8A2A17, e = 0x5E1C10;
        switch (qual) {
            case 0 -> {
                q.traco(7, 15, 20, 14, 5, o).traco(20, 14, 25, 8, 2.6f, o).traco(25, 8, 28, 9, 2.4f, o);
                q.traco(9, 16, 7, 26, 1.8f, o).traco(12, 17, 13, 26, 1.8f, o).traco(18, 16, 17, 26, 1.8f, o).traco(20, 16, 23, 26, 1.8f, o);
                q.traco(25, 7, 22, 2, 1.4f, e).traco(24, 5, 27, 2, 1.4f, e).traco(6, 14, 3, 12, 1.4f, o);
            }
            case 1 -> {
                for (int i = 0; i < 3; i++) {
                    float x = 6 + i * 10, y = i == 1 ? 1 : 3;
                    q.bola(x, y + 6, 2.2f, 2.2f, o, 0).traco(x, y + 8, x, y + 17, 2.4f, o);
                    q.traco(x, y + 11, x - 4, y + 7, 1.5f, o).traco(x, y + 11, x + 4, y + 7, 1.5f, o);
                    q.traco(x, y + 17, x - 3, y + 25, 1.6f, o).traco(x, y + 17, x + 3, y + 25, 1.6f, o);
                }
            }
            case 2 -> {
                for (int[] m : new int[][] {{9, 20}, {23, 14}}) {
                    q.sobre((x, y) -> Math.hypot(x - m[0], y - m[1] + 2) < 9.5 && q.dado(x * 50 + y) > 0.35f ? opaco(o) : 0);
                    int c = 0xE8C092;
                    q.bola(m[0], m[1], 3.4f, 3.6f, c, 0);
                    for (int k = -2; k <= 1; k++) q.traco(m[0] + k * 1.5f + 0.7f, m[1] - 1, m[0] + k * 2.4f + 1, m[1] - 8 + Math.abs(k), 1.5f, c);
                    q.traco(m[0] + 2, m[1], m[0] + 6, m[1] - 3, 1.5f, c);
                }
            }
            default -> {
                for (int i = 0; i < 150; i++) {
                    double a = i * 0.13, r = 1 + i * 0.062;
                    q.bola((float) (16 + Math.cos(a) * r), (float) (16 + Math.sin(a) * r), 0.9f, 0.9f, o, 0);
                }
                for (int k = 0; k < 12; k++) {
                    double a = k * Math.PI / 6;
                    q.traco((float) (16 + Math.cos(a) * 11.5), (float) (16 + Math.sin(a) * 11.5), (float) (16 + Math.cos(a) * 14.5), (float) (16 + Math.sin(a) * 14.5), 1.6f, e);
                }
            }
        }
    }

    // ------------------------------------------------------------------ utilidades

    private static boolean utilidade(Quadro q, String nome) {
        switch (nome) {
            case "bancada_topo" -> {
                tabua(q, corDaMadeira("jatoba"));
                q.caixa(0, 0, 31, 1, 0x5C2512).caixa(0, 30, 31, 31, 0x5C2512).caixa(0, 0, 1, 31, 0x5C2512).caixa(30, 0, 31, 31, 0x5C2512);
                for (int i = 1; i < 3; i++) for (int k = 5; k < 27; k++) {
                    q.por(5 + i * 7, k, opaco(0x5C2512));
                    q.por(k, 5 + i * 7, opaco(0x5C2512));
                }
                bisel(q, 0, 0, 31, 31);
            }
            case "bancada_lado" -> {
                tabua(q, corDaMadeira("jatoba"));
                q.caixa(0, 0, 31, 3, 0x7A3018).caixa(0, 4, 31, 4, 0x4A1C0D).caixa(0, 5, 3, 31, 0x7A3018).caixa(28, 5, 31, 31, 0x7A3018);
                q.traco(9, 26, 14, 12, 2.4f, 0xD7B47B).poligono(0xC9CDD2, 0.2f, 10, 8, 19, 8, 19, 13, 10, 13);
                q.traco(24, 10, 24, 20, 2.6f, 0xC9CDD2).traco(24, 20, 24, 27, 3, 0xF2B632);
            }
            case "forno_topo", "forno_lado", "forno_frente", "forno_frente_aceso" -> {
                q.tudo((x, y) -> {
                    float t = q.fractal(x, y, 4, 3, 0);
                    return paleta(t, x, y, 0x9A5636, 0xAF6844, 0xC27C55, 0xD29168);
                });
                bisel(q, 0, 0, 31, 31);
                if (nome.equals("forno_topo")) {
                    q.bola(16, 16, 6, 6, 0x5B2E1C).bola(16, 16, 4, 4, 0x24120B, 0);
                } else if (nome.startsWith("forno_frente")) {
                    boolean aceso = nome.endsWith("aceso");
                    q.sobre((x, y) -> {
                        float dx = x - 15.5f, dy = Math.min(0, y - 17);
                        double d = Math.sqrt(dx * dx + dy * dy);
                        if (y > 27 || d > 11) return 0;
                        if (d > 8.6 || y > 25) return paleta(q.ruido(x, y, 8, 5), x, y, 0x6E3A24, 0x84482E);
                        if (!aceso) return opaco(y > 22 ? 0x33231C : 0x1B120E);
                        float t = (y - 8) / 18f + (q.ruido(x, y, 8, 8) - 0.5f) * 0.7f;
                        return paleta(t, x, y, 0x4A1408, 0xB3340F, 0xF0761B, 0xFFC23F, 0xFFF0A8);
                    });
                    q.traco(6, 26, 26, 26, 2, 0x5B2E1C);
                } else {
                    q.sobre((x, y) -> Math.abs(q.ruido(x, y, 4, 9) - 0.5f) < 0.02f ? opaco(0x7C4329) : 0);
                }
            }
            case "bau_topo", "bau_lado", "bau_frente" -> {
                tabua(q, new int[] {0x7E5226, 0x946430, 0xAA773D, 0xBD8A4C});
                q.caixa(0, 0, 31, 2, 0x4E2F14).caixa(0, 29, 31, 31, 0x4E2F14).caixa(0, 0, 2, 31, 0x4E2F14).caixa(29, 0, 31, 31, 0x4E2F14);
                if (!nome.equals("bau_topo")) q.caixa(0, 11, 31, 13, 0x4E2F14).caixa(0, 12, 31, 12, 0x2C190A);
                if (nome.equals("bau_frente")) q.caixa(12, 8, 19, 18, 0x8C6A1C).caixa(13, 9, 18, 17, 0xE0B040).caixa(15, 12, 16, 15, 0x3A2A0A);
                for (int[] c : new int[][] {{1, 1}, {30, 1}, {1, 30}, {30, 30}}) q.por(c[0], c[1], opaco(0xE0B040));
            }
            case "rede" -> q.tudo((x, y) -> {
                int f = y / 4 % 6;
                int c = new int[] {0xC4261D, 0xF4EDDF, 0xF0B323, 0xF4EDDF, 0x1F5FA8, 0xF4EDDF}[f];
                return opaco(luz(c, 0.86f + (x + y) % 2 * 0.1f + q.ruido(x, y, 16, 1) * 0.12f));
            });
            case "barril_topo" -> {
                tabua(q, corDaMadeira("jatoba"));
                q.sobre((x, y) -> {
                    double d = Math.hypot(x - 15.5, y - 15.5);
                    return d > 14.5 ? opaco(0x3A1A0E) : d > 13 ? opaco(0x55555C) : 0;
                });
                q.bola(16, 16, 3, 3, 0x2A2A30).traco(16, 16, 22, 10, 1.6f, 0xE8DCC0, 0x2A2A30);
            }
            case "barril_lado" -> {
                q.tudo((x, y) -> {
                    float t = q.ruido(x, y, 8, 3, x / 5) * 0.6f + 0.2f + q.dado(x / 5) * 0.2f;
                    if (x % 5 == 4) t = -0.2f;
                    if (y == 6 || y == 7 || y == 24 || y == 25) return opaco(y % 2 == 0 ? 0x74747C : 0x45454C);
                    return paleta(t, x, y, 0x8F1F14, 0xAF2B1C, 0xC93C28, 0xDB5438);
                });
                q.caixa(3, 11, 28, 20, 0xF0E2C0);
                for (int i = 0; i < 3; i++) q.traco(8 + i * 8, 13, 8 + i * 8, 16.5f, 2, TINTA).bola(8 + i * 8, 19, 1.1f, 1.1f, TINTA, 0);
            }
            case "fio_cobre" -> q.tudo((x, y) -> {
                float c = Math.min(Math.abs(x - 15.5f), Math.abs(y - 15.5f));
                if (c > 2) return 0;
                return opaco(c < 1 ? 0xFFFFFF : 0xB8B8B8);
            });
            case "tocha", "inversor", "inversor_apagado" -> {
                int cabo = nome.equals("tocha") ? 0x8A5A30 : 0x9A9AA2;
                q.caixa(14, 12, 17, 31, cabo);
                for (int y = 12; y < 32; y++) {
                    q.tom(14, y, 1.25f);
                    q.tom(17, y, 0.7f);
                    if (y % 5 == 0) q.tom(15, y, 0.75f);
                }
                int[] c = nome.equals("tocha") ? new int[] {0xFFF6C8, 0xFFC93C, 0xF07A1E} : nome.equals("inversor") ? new int[] {0xF6E4FF, 0xC98BFF, 0x7E3FC4}
                        : new int[] {0x7A6A88, 0x5C4E6A, 0x443A50};
                q.caixa(14, 8, 17, 11, c[1]).caixa(14, 8, 15, 9, c[0]).caixa(16, 10, 17, 11, c[2]);
            }
            case "lampiao" -> {
                q.caixa(8, 0, 23, 31, 0x3A3A42);
                q.tudo((x, y) -> {
                    if (y < 4 || y > 27) return opaco(luz(0x3F3F48, 0.8f + q.ruido(x, y, 8, 1) * 0.5f));
                    if (x % 16 < 2 || x % 16 > 13) return opaco(0x4C4C56);
                    float d = (float) Math.hypot(x % 16 - 7.5f, (y - 16) * 0.8f);
                    return misturar(opaco(0xFFF9DC), opaco(0xF2962B), Math.min(1, d / 11));
                });
            }
            case "lampada", "lampada_acesa" -> {
                boolean a = nome.endsWith("acesa");
                q.tudo((x, y) -> {
                    float d = (float) Math.hypot(x - 15.5f, y - 15.5f);
                    if (x < 2 || y < 2 || x > 29 || y > 29) return opaco(a ? 0xB98436 : 0x6B5A44);
                    if ((x == 10 || x == 21 || y == 10 || y == 21)) return opaco(a ? 0xE0A84C : 0x5C5148);
                    return a ? misturar(opaco(0xFFFDEB), opaco(0xFFC350), d / 20) : paleta(0.7f - d / 40, x, y, 0x5E4B3A, 0x7A6249, 0x957A5B);
                });
            }
            case "tambor_topo" -> {
                q.tudo((x, y) -> {
                    double d = Math.hypot(x - 15.5, y - 15.5);
                    if (d > 15.4) return opaco(0x5C2512);
                    if (d > 13.4) return opaco((int) (Math.atan2(y - 15.5, x - 15.5) * 5 + 20) % 2 == 0 ? 0xE0B040 : 0x8E3B22);
                    return paleta(q.fractal(x, y, 4, 2, 1) * 0.5f + 0.5f - (d < 5 ? 0.25f : 0), x, y, 0xD9C29A, 0xE9D7B4, 0xF6EACF);
                });
            }
            case "tambor_lado" -> {
                tabua(q, corDaMadeira("jatoba"));
                q.caixa(0, 0, 31, 3, 0xF0E2C0).caixa(0, 28, 31, 31, 0x5C2512).caixa(0, 4, 31, 4, 0x3A1A0E);
                for (int i = 0; i < 4; i++) q.traco(i * 8, 5, i * 8 + 4, 27, 1.4f, 0xF2B632).traco(i * 8 + 8, 5, i * 8 + 4, 27, 1.4f, 0xF2B632);
            }
            case "empurrador_frente" -> {
                tabua(q, corDaMadeira("araucaria"));
                bisel(q, 0, 0, 31, 31);
                q.caixa(0, 0, 31, 1, 0x7E5F38).caixa(0, 30, 31, 31, 0x7E5F38).caixa(0, 0, 1, 31, 0x7E5F38).caixa(30, 0, 31, 31, 0x7E5F38);
                q.bola(16, 16, 5, 5, 0x9A9AA2).bola(16, 16, 2, 2, 0x4C4C56);
            }
            case "empurrador_lado" -> {
                seixos(q, 0x5B585F, 0x6E6B72, 0x828087, 0x97949A);
                q.caixa(0, 0, 31, 7, 0xC59F67).caixa(0, 7, 31, 8, 0x3F3C44);
                q.sobre((x, y) -> y < 7 ? paleta(q.ruido(x, y, 4, 32, 1), x, y, corDaMadeira("araucaria")) : 0);
            }
            case "empurrador_fundo" -> {
                seixos(q, 0x5B585F, 0x6E6B72, 0x828087, 0x97949A);
                q.bola(16, 16, 6, 6, 0x4C4C56).bola(16, 16, 3.4f, 3.4f, 0xDE8449);
            }
            case "ninho" -> {
                q.tudo((x, y) -> {
                    boolean barra = x % 8 < 2 || y % 8 < 2 || (x + y) % 16 == 0;
                    if (!barra) return 0;
                    return paleta(q.ruido(x, y, 10, 1), x, y, 0x141019, 0x241C2C, 0x382B45, 0x503E60);
                });
                q.sobre((x, y) -> q.dado(x * 37 + y) > 0.975f && q.em(x, y) != 0 ? opaco(0xE0452B) : 0);
            }
            case "altar_topo" -> {
                q.tudo((x, y) -> paleta(q.fractal(x, y, 4, 3, 0), x, y, 0x2A5560, 0x366B75, 0x47838B, 0x5C9DA1));
                bisel(q, 0, 0, 31, 31);
                for (int k = 0; k < 40; k++) {
                    double a = k * Math.PI / 20;
                    q.por((int) (16 + Math.cos(a) * 11), (int) (16 + Math.sin(a) * 11), opaco(0x7FF2D6));
                }
                q.bola(16, 16, 5, 5, 0x173540).traco(16, 5, 16, 11, 1.6f, 0x7FF2D6).traco(16, 21, 16, 27, 1.6f, 0x7FF2D6).traco(5, 16, 11, 16, 1.6f, 0x7FF2D6)
                        .traco(21, 16, 27, 16, 1.6f, 0x7FF2D6);
                q.bola(16, 16, 2, 2, 0xF2B632);
            }
            case "altar_lado" -> {
                q.tudo((x, y) -> paleta(q.fractal(x, y, 4, 3, 0) - (y > 26 ? 0.2f : 0), x, y, 0x2A5560, 0x366B75, 0x47838B, 0x5C9DA1));
                q.caixa(0, 6, 31, 7, 0x1D3B47).caixa(0, 26, 31, 27, 0x1D3B47);
                q.bola(16, 16, 4.5f, 5.5f, 0xE8F6EC, 0).bola(16, 17, 2.4f, 2.6f, 0x1D3B47, 0).traco(7, 12, 11, 20, 1.8f, 0x7FF2D6).traco(25, 12, 21, 20, 1.8f, 0x7FF2D6);
            }
            case "cristal_encante" -> cristal(q, 0x2FB7B0, 0x55D8CB, 0x88F0E0, 0xB9FCF0, 0xF2FFFC);
            case "portal" -> q.tudo((x, y) -> {
                float t = (float) (0.5 + 0.5 * Math.sin(q.fractal(x, y, 3, 3, 0) * 14));
                return paleta(t, x, y, 0x1D7F94, 0x32B6B4, 0x74E8D0, 0xD8FFF2);
            });
            case "bandeirinha" -> {
                q.caixa(0, 1, 31, 2, 0x6B5A44);
                int[] c = {0xD9362B, 0xF0B323, 0x2E7D3A, 0x1F5FA8};
                for (int i = 0; i < 4; i++) {
                    int x = i * 8;
                    q.poligono(c[i], 0.25f, x + 0.5f, 3, x + 7.5f, 3, x + 7.5f, 16, x + 4, 12, x + 0.5f, 16);
                }
            }
            case "escada_de_mao" -> {
                q.caixa(4, 0, 7, 31, 0x93653A).caixa(24, 0, 27, 31, 0x93653A);
                for (int y = 3; y < 32; y += 8) q.caixa(4, y, 27, y + 2, 0xA57648).caixa(4, y + 3, 27, y + 3, 0x4E3216);
                for (int y = 0; y < 32; y++) {
                    q.tom(4, y, 1.2f);
                    q.tom(24, y, 1.2f);
                    q.tom(7, y, 0.72f);
                    q.tom(27, y, 0.72f);
                }
            }
            case "corda" -> {
                for (int y = 0; y < N; y++) for (int x = 13; x < 19; x++) q.por(x, y, opaco(luz((x + y) % 5 < 2 ? 0x9C7B45 : 0xCFAE72, x == 18 ? 0.75f : 1)));
            }
            default -> {
                return false;
            }
        }
        return true;
    }

    private static void fogo(Quadro q, int quadro) {
        q.tudo((x, y) -> {
            float h = (31 - y) / 31f;
            float n = q.ruido(x, y + quadro * 8, 8, 4, 1) * 0.6f + q.ruido(x, y + quadro * 8, 16, 8, 2) * 0.4f;
            float centro = 1 - Math.abs(x - 15.5f) / 16f;
            float v = centro * 1.15f + n * 0.75f - h * 1.45f;
            if (v < 0.28f) return 0;
            return paleta((v - 0.28f) * 1.5f, x, y, 0xC8290C, 0xEE5F14, 0xFF9A24, 0xFFD04F, 0xFFF6BE);
        });
    }

    private static void rachadura(Quadro q, int fase) {
        Quadro base = new Quadro("rachadura");
        q.tudo((x, y) -> {
            float[] c = base.celulas(x + base.ruido(x, y, 8, 1) * 5, y + base.ruido(x, y, 8, 2) * 5, 4, 4, 3);
            float d = (float) Math.hypot(x - 15.5, y - 15.5);
            float limite = 0.05f + fase * 0.006f;
            boolean traco = c[1] < limite && d < 5 + fase * 2.6f && base.ruido(x, y, 6, 9) < 0.45f + fase * 0.1f;
            return traco ? 0xC8000000 : 0;
        });
    }

    // ------------------------------------------------------------------ plantas

    private static void tufo(Quadro q, int n, float altMin, float altMax, float larg, int... cores) {
        for (int i = 0; i < n; i++) {
            float x = 4 + 24f * (i + q.dado(i + 5) * 0.8f) / n, h = altMin + (altMax - altMin) * q.dado(i + 40), dobra = (q.dado(i + 80) - 0.5f) * 11;
            int c = cores[(int) (q.dado(i + 120) * (cores.length - 0.01f))];
            float px = x, py = 32;
            for (int k = 1; k <= 6; k++) {
                float t = k / 6f, nx = x + dobra * t * t, ny = 32 - h * t;
                q.traco(px, py, nx, ny, larg * (1.15f - t * 0.75f), luz(c, 0.72f + t * 0.4f));
                px = nx;
                py = ny;
            }
        }
    }

    private static void haste(Quadro q, float x0, float y0, float x1, float y1) {
        q.traco(x0, y0, x1, y1, 1.7f, 0x3E6B2C, 0x5C9140);
    }

    private static boolean planta(Quadro q, String nome) {
        switch (nome) {
            case "capim_alto" -> tufo(q, 22, 14, 29, 2.2f, 0x9DA991, 0xB9C5AB, 0xD6E0C5, 0xEFF6E0);
            case "samambaia" -> {
                for (int i = 0; i < 7; i++) {
                    float a = -2.7f + i * 0.39f, comp = 15 + q.dado(i) * 8;
                    for (int k = 2; k < comp; k++) {
                        float t = k / comp, x = 16 + (float) Math.cos(a) * k * 0.95f, y = 31 + (float) Math.sin(a) * k * 1.15f + t * t * 9;
                        float l = (1 - t) * 4.2f + 0.8f;
                        int c = new int[] {0x8C9A80, 0xB4C2A4, 0xDCE8CA}[(i + k) % 3];
                        q.traco(x - (float) Math.sin(a) * l, y + (float) Math.cos(a) * l, x + (float) Math.sin(a) * l, y - (float) Math.cos(a) * l, 1.1f, c);
                    }
                }
            }
            case "caliandra" -> {
                haste(q, 16, 32, 15, 14);
                haste(q, 15, 24, 9, 17);
                haste(q, 15, 22, 23, 18);
                folhinha(q, 11, 25, 3.5f, 1.3f, 0.4f, 0x4F8038);
                folhinha(q, 21, 26, 3.5f, 1.3f, -0.4f, 0x4F8038);
                for (float[] c : new float[][] {{15, 10, 8}, {8, 16, 5}, {24, 17, 5}}) {
                    for (int k = 0; k < 26; k++) {
                        float a = k * 0.2417f, r = c[2] * (0.7f + q.dado(k) * 0.35f);
                        q.traco(c[0], c[1] + 1, c[0] + (float) Math.cos(a) * r, c[1] + (float) Math.sin(a) * r * 0.85f, 1, 0xF6B8A8, k % 2 == 0 ? 0xE0261D : 0xF2553F);
                    }
                }
            }
            case "sempre_viva" -> {
                for (int i = 0; i < 9; i++) {
                    float x = 16 + (i - 4) * 2.9f + q.dado(i) * 2 - 1, y = 5 + q.dado(i + 9) * 9 + Math.abs(i - 4) * 0.9f;
                    q.traco(16 + (i - 4) * 0.7f, 32, x, y, 1.1f, 0x7C8A4C, 0xA6B46C);
                    q.bola(x, y, 2.7f, 2.3f, 0xF7F1DC).bola(x, y, 1.1f, 1, 0xF0C23A, 0);
                }
                tufo(q, 8, 4, 8, 1.6f, 0x6E7F42, 0x8A9A55);
            }
            case "quaresmeira" -> {
                haste(q, 16, 32, 16, 12);
                haste(q, 16, 22, 8, 13);
                haste(q, 16, 20, 25, 12);
                for (int k = 0; k < 6; k++) folhinha(q, 9 + k % 3 * 7, 20 + k * 1.8f, 4, 1.7f, k % 2 == 0 ? 0.5f : -0.5f, 0x3F7A48);
                for (float[] c : new float[][] {{16, 8, 5.6f}, {8, 12, 4.4f}, {25, 11, 4.4f}}) florzinha(q, c[0], c[1], c[2], 0x9A3FC0, 0xF6E27A);
            }
            case "cogumelo" -> {
                q.traco(12, 32, 12, 21, 4.4f, 0xCDB99A, 0xF0E3CB).bola(12, 18, 7.5f, 5.5f, 0xB0482A).traco(23, 32, 23, 26, 3, 0xCDB99A, 0xF0E3CB).bola(23, 24, 4.6f, 3.4f, 0xC25C38);
                q.bola(9, 16, 1.3f, 1.1f, 0xF6E7C6, 0).bola(14, 15, 1.5f, 1.2f, 0xF6E7C6, 0).bola(16, 19, 1, 1, 0xF6E7C6, 0).bola(22, 23, 1, 0.9f, 0xF6E7C6, 0);
            }
            case "cogumelo_lume" -> {
                q.traco(11, 32, 12, 18, 3.4f, 0x4F9E8E, 0xBDF7DF).bola(12, 15, 7, 5, 0x5FE8B6).traco(23, 32, 22, 23, 2.8f, 0x4F9E8E, 0xBDF7DF).bola(22, 21, 5, 3.6f, 0x7FF2C8);
                q.traco(17, 32, 17, 27, 2, 0x4F9E8E, 0xBDF7DF).bola(17, 26, 2.8f, 2.2f, 0xA6FFDD).bola(10, 13, 1.6f, 1.2f, 0xEFFFF7, 0).bola(21, 20, 1.2f, 1, 0xEFFFF7, 0);
            }
            case "bromelia" -> {
                for (int i = 0; i < 9; i++) {
                    float a = -2.95f + i * 0.35f;
                    folhinha(q, 16 + (float) Math.cos(a) * 9, 30 + (float) Math.sin(a) * 10, 9.5f, 2.3f, a, i % 2 == 0 ? 0x3E7D42 : 0x5A9C4C);
                }
                for (int i = 0; i < 5; i++) folhinha(q, 16 + (i - 2) * 2.1f, 15 - Math.abs(i - 2) * -1.6f, 7, 2, -1.57f + (i - 2) * 0.3f, i % 2 == 0 ? 0xE0384A : 0xF0688A);
                q.bola(16, 13, 1.8f, 2.4f, 0xF7C83B);
            }
            case "galho_seco" -> {
                float[][] g = {{16, 32, 15, 18}, {15, 18, 9, 7}, {15, 20, 22, 9}, {12, 13, 6, 12}, {19, 14, 26, 13}, {22, 9, 21, 3}, {9, 7, 11, 2}, {15, 25, 24, 21}, {15, 27, 7, 22}};
                for (int i = 0; i < g.length; i++) q.traco(g[i][0], g[i][1], g[i][2], g[i][3], i == 0 ? 3 : i < 3 ? 2 : 1.3f, 0x5E4A3A, 0x9A8068);
            }
            case "cristal_ametista" -> {
                q.poligono(0x9A5CD0, 0.5f, 13, 32, 11, 12, 16, 3, 20, 12, 19, 32).poligono(0xBC86E8, 0.4f, 13, 32, 12, 13, 16, 5, 15, 32);
                q.poligono(0x7A3FB0, 0.5f, 7, 32, 3, 20, 6, 14, 11, 20, 13, 32).poligono(0x8A4CC0, 0.5f, 19, 32, 22, 17, 26, 12, 29, 19, 25, 32);
                q.traco(16, 5, 15, 30, 1, 0xF0DCFF, 0xBC86E8);
            }
            case "mandacaru" -> q.tudo((x, y) -> {
                float s = Math.abs((x + 0.5f) % 8 - 4) / 4;
                if (x % 8 == 0 && y % 6 < 2) return opaco(0xF0E8C0);
                return paleta(0.75f - s * 0.7f + (q.ruido(x, y, 8, 1) - 0.5f) * 0.3f, x, y, 0x24502C, 0x34693A, 0x488549, 0x62A05A);
            });
            case "mandacaru_topo" -> q.tudo((x, y) -> {
                double a = Math.atan2(y - 15.5, x - 15.5), d = Math.hypot(x - 15.5, y - 15.5);
                float t = 0.5f + (float) Math.cos(a * 8) * 0.35f - (float) d * 0.012f;
                return paleta(d < 3 ? 1 : t, x, y, 0x24502C, 0x34693A, 0x488549, 0x62A05A);
            });
            case "cana" -> {
                for (int i = 0; i < 4; i++) {
                    float x = 5 + i * 7.2f + q.dado(i) * 1.5f;
                    q.traco(x, 32, x, 0, 3, 0x8FA64A);
                    for (int y = (int) (q.dado(i + 9) * 8); y < 32; y += 8) q.caixa((int) x - 1, y, (int) x + 1, y, 0x5E7030);
                    for (int y = 0; y < 32; y++) q.tom((int) x - 1, y, 1.2f);
                }
                for (int i = 0; i < 9; i++) folhinha(q, 4 + q.dado(i + 20) * 24, 3 + q.dado(i + 40) * 22, 6.5f, 1.5f, 0.9f + (i % 2) * 1.3f, i % 2 == 0 ? 0x5E9A3C : 0x7CB54C);
            }
            case "vitoria_regia" -> q.tudo((x, y) -> {
                double dx = x - 15.5, dy = y - 15.5, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
                if (d > 15.3 || Math.abs(a - 0.7) < 0.12 && d > 4) return 0;
                if (d > 13.6) return opaco(d > 14.6 ? 0xA83A4A : 0x7FB04A);
                boolean nervura = Math.abs(Math.sin(a * 6)) < 0.12 * (6 / Math.max(3, d)) || Math.abs(d - 8) < 0.6;
                return paleta(nervura ? 1 : q.fractal(x, y, 5, 2, 1) * 0.7f, x, y, 0x2F6E34, 0x3F8440, 0x559A4B, 0x86BE66);
            });
            case "alga" -> tufo(q, 9, 16, 31, 3, 0x1F6A4A, 0x2E8558, 0x47A266);
            case "coral" -> {
                float[][] g = {{16, 32, 16, 20}, {16, 22, 8, 12}, {16, 20, 24, 10}, {8, 12, 5, 5}, {8, 12, 12, 5}, {24, 10, 20, 3}, {24, 10, 28, 5}, {16, 20, 16, 7}};
                for (float[] l : g) q.traco(l[0], l[1], l[2], l[3], 3.6f, 0xC93F5C, 0xF78A8F);
                for (float[] l : g) q.bola(l[2], l[3], 1.7f, 1.7f, 0xFFD0C2);
            }
            case "cipo" -> {
                for (int i = 0; i < 6; i++) {
                    float x = 3 + i * 5.3f;
                    int comp = 20 + (int) (q.dado(i) * 12);
                    for (int y = 0; y < (i % 2 == 0 ? 32 : comp); y++) q.por(Math.round(x + (float) Math.sin(y * 0.4 + i) * 1.5f), y, opaco(0x8C9A80));
                    for (int k = 0; k < 6; k++) folhinha(q, x + (k % 2 == 0 ? 2.5f : -2.5f), k * 5.3f + q.dado(i * 9 + k) * 3, 2.7f, 1.7f, k % 2 == 0 ? 0.6f : 2.5f, k % 3 == 0 ? 0xDCE8CA : 0xB4C2A4);
                }
            }
            case "raiz_lume" -> {
                tufo(q, 9, 10, 24, 2, 0x1F8C86, 0x35B3A2);
                for (int i = 0; i < 6; i++) q.bola(5 + i * 4.4f, 9 + q.dado(i + 70) * 9, 1.8f, 1.8f, 0xD8FFF2);
            }
            case "coracao" -> {
                haste(q, 16, 32, 16, 20);
                folhinha(q, 10, 27, 5, 2.2f, 0.5f, 0x3F9A58);
                folhinha(q, 22, 27, 5, 2.2f, -0.5f, 0x3F9A58);
                q.sobre((x, y) -> {
                    float u = (x - 15.5f) / 9.5f, v = -(y - 12.5f) / 9.5f + 0.15f, a = u * u + v * v - 1;
                    if (a * a * a - u * u * v * v * v > 0) return 0;
                    return paleta(0.75f - (u + 1 - v) * 0.28f, x, y, 0xB81F3E, 0xE03A54, 0xF7707C, 0xFFC2B8);
                });
                q.traco(16, 8, 16, 18, 1, 0xFFE9C8).traco(16, 12, 12, 9, 1, 0xFFE9C8).traco(16, 14, 20, 11, 1, 0xFFE9C8);
            }
            default -> {
                return false;
            }
        }
        return true;
    }

    private static void muda(Quadro q, String qual) {
        q.traco(16, 32, 16, 12, 2, 0x5E4326, 0x7E6038);
        if (qual.equals("buriti")) {
            for (int i = 0; i < 7; i++) {
                float a = -2.7f + i * 0.37f;
                folhinha(q, 16 + (float) Math.cos(a) * 7, 15 + (float) Math.sin(a) * 7, 7.5f, 1.4f, a, i % 2 == 0 ? 0x4E8E3A : 0x6CAE4C);
            }
            return;
        }
        if (qual.equals("araucaria")) {
            for (int i = 0; i < 5; i++) q.poligono(i % 2 == 0 ? 0x2B5F35 : 0x3B7542, 0.3f, 16, 2 + i * 4, 16 + 4 + i * 1.8f, 9 + i * 4.3f, 16 - 4 - i * 1.8f, 9 + i * 4.3f);
            return;
        }
        int[] c = qual.equals("jatoba") ? new int[] {0x3E7D32, 0x57973F, 0x75B250} : qual.equals("ipe") ? new int[] {0xD99A00, 0xFFD02E, 0x6FA544} : new int[] {0xA8327E, 0xF297CB, 0x6FA544};
        for (int i = 0; i < 20; i++) {
            double a = i * 2.4, r = Math.sqrt(i) * 2;
            folhinha(q, (float) (16 + Math.cos(a) * r), (float) (12 + Math.sin(a) * r * 0.9), 3.3f, 1.9f, (float) a, c[i % 3]);
        }
    }

    private static void milho(Quadro q, int fase) {
        int n = 4;
        for (int i = 0; i < n; i++) {
            float x = 5 + i * 7.3f, h = 7 + fase * 8;
            q.traco(x, 32, x, 32 - h, 2, 0x4F8A34, 0x86B84E);
            for (int k = 0; k < 2 + fase; k++) {
                float y = 32 - h * (k + 1) / (3f + fase);
                folhinha(q, x + (k % 2 == 0 ? 3.4f : -3.4f), y - 1, 4.6f, 1.2f, k % 2 == 0 ? -0.6f : 0.6f + 3.14f, k % 2 == 0 ? 0x5FA03E : 0x7ABB50);
            }
            if (fase == 3) q.bola(x + 2, 15, 2, 4, 0xF7C83B).traco(x, 6, x, 1, 1.8f, 0xD9B46A, 0xF2DDA0);
        }
    }

    private static void mandioca(Quadro q, int fase) {
        for (int i = 0; i < 3; i++) {
            float x = 6 + i * 10, h = 5 + fase * 6.5f;
            q.traco(x, 32, x, 32 - h, 1.8f, 0x8A4A3A, 0xA86A50);
            for (int k = 0; k < 5 + fase; k++) {
                double a = -Math.PI / 2 + (k - (4 + fase) / 2.0) * 0.55;
                folhinha(q, (float) (x + Math.cos(a) * (3 + fase)), (float) (32 - h + Math.sin(a) * (3 + fase)), 3 + fase * 0.7f, 1.3f, (float) a, k % 2 == 0 ? 0x3F8A3C : 0x66AC4C);
            }
        }
        if (fase == 3) for (int i = 0; i < 3; i++) q.traco(5 + i * 10, 31, 8 + i * 10, 28, 2.6f, 0x7A4A30);
    }

    private static void lobeira(Quadro q, int fase) {
        q.traco(16, 32, 16, 18, 2.6f, 0x5E4A3A, 0x7E6A50).traco(16, 24, 8, 14, 1.8f, 0x5E4A3A, 0x7E6A50).traco(16, 22, 25, 13, 1.8f, 0x5E4A3A, 0x7E6A50);
        for (int i = 0; i < 17; i++) {
            double a = i * 2.4, r = Math.sqrt(i) * 2.9;
            folhinha(q, (float) (16 + Math.cos(a) * r), (float) (13 + Math.sin(a) * r * 0.75), 4.4f, 2.4f, (float) a + 0.5f, new int[] {0x5C7F5A, 0x7A9A72, 0x92B088}[i % 3]);
        }
        if (fase == 1 || fase == 2) for (float[] c : new float[][] {{10, 11}, {21, 9}, {17, 17}}) florzinha(q, c[0], c[1], fase + 1.4f, 0x7A4FC0, 0xF7D348);
        if (fase == 3) for (float[] c : new float[][] {{9, 13}, {22, 11}, {16, 19}}) q.bola(c[0], c[1], 3.6f, 3.4f, 0xE0A030);
    }
}
