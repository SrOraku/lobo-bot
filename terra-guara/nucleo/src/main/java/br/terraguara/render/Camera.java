package br.terraguara.render;

import br.terraguara.util.Mat;

/** Ponto de vista: posição, ângulos, matrizes e o recorte do que cabe na tela. O mundo é desenhado com a câmera na origem. */
public final class Camera {
    public double x, y, z;
    /** Graus: giro 0 olha para o norte (-z), inclinação positiva olha para baixo. */
    public float giro, inclina, rola;
    public float campo = 70, longe = 128;

    final float[] vista = Mat.nova(), proj = Mat.nova(), vp = Mat.nova(), inversa = Mat.nova();
    private final float[] planos = new float[24], tmp = Mat.nova();
    public final float[] frente = new float[3], direita = new float[3], cima = new float[3];

    public void preparar(float proporcao) {
        float perto = 0.06f;
        Mat.perspectiva(proj, campo, proporcao, perto, longe);
        Mat.identidade(vista);
        Mat.girarZ(vista, (float) Math.toRadians(rola));
        Mat.girarX(vista, (float) Math.toRadians(inclina));
        Mat.girarY(vista, (float) Math.toRadians(giro));
        Mat.multiplicar(vp, proj, vista);
        Mat.inverter(inversa, vp);
        for (int i = 0; i < 3; i++) {
            direita[i] = vista[i * 4];
            cima[i] = vista[i * 4 + 1];
            frente[i] = -vista[i * 4 + 2];
        }
        for (int p = 0; p < 6; p++) {
            int linha = p >> 1;
            float s = (p & 1) == 0 ? 1 : -1, n = 0;
            for (int c = 0; c < 4; c++) {
                float v = vp[c * 4 + 3] + s * vp[c * 4 + linha];
                planos[p * 4 + c] = v;
                if (c < 3) n += v * v;
            }
            n = (float) (1 / Math.sqrt(n));
            for (int c = 0; c < 4; c++) planos[p * 4 + c] *= n;
        }
    }

    /** A caixa (em coordenadas do mundo) aparece na tela? */
    public boolean enxerga(double ax, double ay, double az, double bx, double by, double bz) {
        float x0 = (float) (ax - x), y0 = (float) (ay - y), z0 = (float) (az - z), x1 = (float) (bx - x), y1 = (float) (by - y), z1 = (float) (bz - z);
        for (int p = 0; p < 24; p += 4) {
            float a = planos[p], b = planos[p + 1], c = planos[p + 2];
            if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + planos[p + 3] < 0) return false;
        }
        return true;
    }

    /** Direção do mundo que passa por um ponto da tela, com px e py de -1 a 1 (y para cima). */
    public void direcao(float px, float py, double[] saida) {
        double[] v = new double[4];
        for (int i = 0; i < 4; i++) v[i] = inversa[i] * px + inversa[4 + i] * py + inversa[8 + i] + inversa[12 + i];
        double n = 1 / Math.sqrt((v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) / (v[3] * v[3])) / v[3];
        for (int i = 0; i < 3; i++) saida[i] = v[i] * n;
    }

    /** Projeta um ponto do mundo na tela (-1 a 1). Devolve false se estiver atrás da câmera. */
    public boolean projetar(double px, double py, double pz, float[] saida) {
        float ax = (float) (px - x), ay = (float) (py - y), az = (float) (pz - z);
        float w = vp[3] * ax + vp[7] * ay + vp[11] * az + vp[15];
        if (w <= 0.05f) return false;
        saida[0] = (vp[0] * ax + vp[4] * ay + vp[8] * az + vp[12]) / w;
        saida[1] = (vp[1] * ax + vp[5] * ay + vp[9] * az + vp[13]) / w;
        return true;
    }

    /** Matriz temporária para montar modelos sem alocar. */
    float[] rascunho() {
        return tmp;
    }
}
