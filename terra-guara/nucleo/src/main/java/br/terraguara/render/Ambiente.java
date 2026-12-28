package br.terraguara.render;

import br.terraguara.entidade.Jogador;
import br.terraguara.item.Efeito;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;

/** Cores do céu, da luz e da névoa em cada momento do dia, do clima e do lugar. */
public final class Ambiente {
    static final int PONTOS = 4;

    final float[] zenite = new float[3], horizonte = new float[3], brilho = new float[3], ceu = new float[3], sol = new float[3];
    final float[] minima = new float[3], dirSol = new float[3], dirLuz = new float[3], nevoa = new float[3];
    /** Luzes que andam: posição em relação à câmera e alcance. */
    final float[] pontos = new float[PONTOS * 4];
    private int nPontos;
    float nevoaInicio, nevoaFim, estrelas, chuva, cobertura, arco, vento, encante, exposicao = 1;
    int faseDaLua;
    boolean submerso, naLava;
    /** Segundos desde o começo, para as animações. */
    public float tempo;
    /** Clarão de raio, que vai sumindo. */
    public float clarao;
    /** Ajuste de brilho das opções, de 0 a 1. */
    public float claridade = 0.5f;
    private float coruja;

    private static void cor(float[] d, float r, float g, float b) {
        d[0] = r;
        d[1] = g;
        d[2] = b;
    }

    private static void misturar(float[] d, float r, float g, float b, float t) {
        d[0] += (r - d[0]) * t;
        d[1] += (g - d[1]) * t;
        d[2] += (b - d[2]) * t;
    }

    private static void vezes(float[] d, float f) {
        d[0] *= f;
        d[1] *= f;
        d[2] *= f;
    }

    void calcular(Mundo m, Camera cam, float parcial, float dt, float alcance, boolean dentroDagua, boolean dentroDaLava, int corDagua) {
        submerso = dentroDagua;
        naLava = dentroDaLava;
        tempo += dt;
        clarao = Math.max(0, clarao - dt * 3.2f);
        double hora = (m.tempo % Mundo.DIA + (m.cicloDoDia ? parcial : 0)) / Mundo.DIA, a = hora * Math.PI * 2;
        faseDaLua = (int) (m.tempo / Mundo.DIA % 8);
        // O sol nasce no leste e passa pelo norte, como em quase todo o Brasil.
        double n = Math.sqrt(1 + 0.32 * 0.32);
        cor(dirSol, (float) (Math.cos(a) / n), (float) (Math.sin(a) / n), (float) (-0.32 / n));
        float h = dirSol[1], dia = Mat.suave(-0.24f, 0.20f, h), crep = (float) Math.exp(-(h - 0.03) * (h - 0.03) / 0.022);
        chuva = m.clima.chuvaAntes + (m.clima.chuva - m.clima.chuvaAntes) * parcial;
        encante = m.dimensao == Mundo.ENCANTE ? 1 : 0;
        arco = m.clima.arcoIris * dia * (1 - chuva);
        float limpo = 1 - chuva;

        if (encante > 0) {
            dia = 0.45f;
            cor(zenite, 0.10f, 0.05f, 0.24f);
            cor(horizonte, 0.10f, 0.42f, 0.42f);
            cor(brilho, 0.25f, 0.10f, 0.30f);
            cor(ceu, 0.34f, 0.42f, 0.54f);
            cor(sol, 0.10f, 0.16f, 0.18f);
            cor(dirSol, 0.35f, 0.75f, -0.56f);
            cor(dirLuz, 0.35f, 0.75f, -0.56f);
            estrelas = 0.8f;
            cobertura = 0;
            vento = 0.6f;
        } else {
            cor(zenite, 0.010f, 0.016f, 0.050f);
            misturar(zenite, 0.17f, 0.42f, 0.78f, dia);
            misturar(zenite, 0.24f, 0.26f, 0.50f, crep * 0.6f);
            cor(horizonte, 0.030f, 0.048f, 0.110f);
            misturar(horizonte, 0.62f, 0.80f, 0.92f, dia);
            misturar(horizonte, 0.95f, 0.56f, 0.34f, crep * 0.75f * (0.35f + 0.65f * limpo));
            cor(brilho, 1.0f, 0.46f, 0.12f);
            vezes(brilho, crep * limpo);
            misturar(brilho, 0.30f, 0.26f, 0.16f, dia * (1 - crep) * limpo * 0.8f);
            float cinza = 0.05f + 0.44f * dia;
            misturar(zenite, cinza * 0.82f, cinza * 0.88f, cinza * 0.96f, chuva * 0.88f);
            misturar(horizonte, cinza, cinza * 1.05f, cinza * 1.10f, chuva * 0.88f);
            cor(ceu, 0.195f, 0.235f, 0.370f);
            misturar(ceu, 0.60f, 0.67f, 0.76f, dia);
            misturar(ceu, 0.52f, 0.42f, 0.44f, crep * 0.5f);
            vezes(ceu, 1 - chuva * 0.22f - m.clima.trovoada * 0.14f);
            boolean ehSol = h > -0.06f;
            float forca = ehSol ? Mat.suave(-0.06f, 0.12f, h) : Mat.suave(0.06f, 0.2f, -h) * 0.30f;
            if (ehSol) {
                cor(sol, 0.54f, 0.49f, 0.38f);
                misturar(sol, 0.72f, 0.36f, 0.14f, crep * 0.8f);
            } else {
                cor(sol, 0.50f, 0.62f, 0.95f);
            }
            vezes(sol, forca * (1 - chuva * 0.92f));
            float s = ehSol ? 1 : -1;
            cor(dirLuz, dirSol[0] * s, Math.max(0.16f, dirSol[1] * s), dirSol[2] * s);
            float nl = (float) Math.sqrt(dirLuz[0] * dirLuz[0] + dirLuz[1] * dirLuz[1] + dirLuz[2] * dirLuz[2]);
            vezes(dirLuz, 1 / nl);
            estrelas = (1 - Mat.suave(-0.26f, 0.04f, h)) * limpo;
            cobertura = 0.42f + chuva * 0.5f;
            vento = 1 + chuva * 0.9f + m.clima.trovoada * 0.8f;
        }
        if (clarao > 0) {
            misturar(zenite, 0.75f, 0.78f, 0.95f, clarao * 0.6f);
            misturar(horizonte, 0.85f, 0.88f, 1f, clarao * 0.6f);
            misturar(ceu, 0.85f, 0.88f, 1f, clarao * 0.7f);
        }

        // Debaixo da terra o céu escurece junto com a luz que chega, para a névoa não brilhar dentro das cavernas.
        int bx = Mat.piso(cam.x), by = Mat.piso(cam.y), bz = Mat.piso(cam.z), luz = 0;
        for (int dy = 0; dy <= 6; dy += 3) for (int k = 0; k < 5; k++) {
            int d = k == 0 ? 0 : 4;
            luz = Math.max(luz, m.luzCeu(bx + (k == 1 ? d : k == 2 ? -d : 0), by + dy, bz + (k == 3 ? d : k == 4 ? -d : 0)));
        }
        float alvo = Mat.suave(0, 9, luz);
        exposicao += (alvo - exposicao) * Math.min(1, dt * 2.5f);

        float base = 0.022f + claridade * 0.070f + encante * 0.03f;
        Jogador j = m.jogador;
        boolean ve = j != null && j.tem(Efeito.CORUJA);
        coruja += ((ve ? 1 : 0) - coruja) * Math.min(1, dt * 3);
        cor(minima, base * 0.92f, base, base * 1.22f);
        misturar(minima, 0.46f, 0.55f, 0.52f, coruja);

        nevoaFim = alcance * 0.98f;
        nevoaInicio = alcance * (0.55f - chuva * 0.35f);
        if (encante > 0) {
            nevoaFim = Math.min(nevoaFim, 104);
            nevoaInicio = nevoaFim * 0.2f;
        }
        System.arraycopy(horizonte, 0, nevoa, 0, 3);
        if (submerso) {
            float r = (corDagua >> 16 & 255) / 255f, g = (corDagua >> 8 & 255) / 255f, b = (corDagua & 255) / 255f, l = 0.10f + 0.62f * dia * exposicao + coruja * 0.3f;
            cor(nevoa, r * l * 0.75f, g * l, b * l * 1.1f);
            nevoaInicio = 0;
            nevoaFim = Math.min(alcance, j != null && j.tem(Efeito.BOTO) ? 60 : 30);
        } else if (naLava) {
            cor(nevoa, 0.80f, 0.24f, 0.05f);
            nevoaInicio = 0;
            nevoaFim = 2.2f;
        }
        nPontos = 0;
        java.util.Arrays.fill(pontos, 0);
    }

    /** Junta uma luz que se move. As mais próximas da câmera têm preferência. */
    void luzMovel(double x, double y, double z, float raio) {
        float d = (float) (x * x + y * y + z * z);
        int onde = nPontos < PONTOS ? nPontos++ : -1;
        if (onde < 0) {
            float pior = d;
            for (int i = 0; i < PONTOS; i++) {
                float o = pontos[i * 4] * pontos[i * 4] + pontos[i * 4 + 1] * pontos[i * 4 + 1] + pontos[i * 4 + 2] * pontos[i * 4 + 2];
                if (o > pior) {
                    pior = o;
                    onde = i;
                }
            }
            if (onde < 0) return;
        }
        pontos[onde * 4] = (float) x;
        pontos[onde * 4 + 1] = (float) y;
        pontos[onde * 4 + 2] = (float) z;
        pontos[onde * 4 + 3] = raio;
    }

    /** Envia tudo para um programa que inclui os trechos comuns de luz e névoa. */
    void aplicar(Programa p) {
        p.f3("uZenite", zenite);
        p.f3("uHorizonte", horizonte);
        p.f3("uBrilho", brilho);
        p.f3("uSol", dirSol);
        p.f3("uLuzDir", dirLuz);
        p.f3("uCeu", ceu);
        p.f3("uCorSol", sol);
        p.f3("uMinima", minima);
        p.f("uNevoa", nevoaInicio, 1 / Math.max(0.1f, nevoaFim - nevoaInicio), submerso || naLava ? 1 : 0, exposicao);
        p.f3("uCorNevoa", nevoa);
        p.f("uTempo", tempo);
        p.vetores("uPontos", PONTOS, pontos);
    }
}
