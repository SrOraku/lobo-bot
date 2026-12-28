package br.terraguara.util;

/** Matrizes 4x4 em float[16], coluna a coluna (o padrão do OpenGL). Nenhum método aloca memória. */
public final class Mat {
    private Mat() {}

    public static float[] nova() {
        float[] m = new float[16];
        identidade(m);
        return m;
    }

    public static void identidade(float[] m) {
        java.util.Arrays.fill(m, 0f);
        m[0] = m[5] = m[10] = m[15] = 1f;
    }

    public static void copiar(float[] destino, float[] origem) {
        System.arraycopy(origem, 0, destino, 0, 16);
    }

    /** destino = a * b. O destino não pode ser o mesmo vetor que a ou b. */
    public static void multiplicar(float[] destino, float[] a, float[] b) {
        for (int c = 0; c < 4; c++) {
            float b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
            destino[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
            destino[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
            destino[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
            destino[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
        }
    }

    public static void perspectiva(float[] m, float fovVerticalGraus, float proporcao, float perto, float longe) {
        java.util.Arrays.fill(m, 0f);
        float f = (float) (1.0 / Math.tan(Math.toRadians(fovVerticalGraus) / 2));
        m[0] = f / proporcao;
        m[5] = f;
        m[10] = (longe + perto) / (perto - longe);
        m[11] = -1f;
        m[14] = 2f * longe * perto / (perto - longe);
    }

    public static void ortografica(float[] m, float esq, float dir, float baixo, float cima, float perto, float longe) {
        java.util.Arrays.fill(m, 0f);
        m[0] = 2f / (dir - esq);
        m[5] = 2f / (cima - baixo);
        m[10] = -2f / (longe - perto);
        m[12] = -(dir + esq) / (dir - esq);
        m[13] = -(cima + baixo) / (cima - baixo);
        m[14] = -(longe + perto) / (longe - perto);
        m[15] = 1f;
    }

    public static void transladar(float[] m, float x, float y, float z) {
        for (int i = 0; i < 4; i++) m[12 + i] += m[i] * x + m[4 + i] * y + m[8 + i] * z;
    }

    public static void escalar(float[] m, float x, float y, float z) {
        for (int i = 0; i < 4; i++) {
            m[i] *= x;
            m[4 + i] *= y;
            m[8 + i] *= z;
        }
    }

    public static void girarX(float[] m, float rad) {
        float s = (float) Math.sin(rad), c = (float) Math.cos(rad);
        for (int i = 0; i < 4; i++) {
            float a = m[4 + i], b = m[8 + i];
            m[4 + i] = a * c + b * s;
            m[8 + i] = b * c - a * s;
        }
    }

    public static void girarY(float[] m, float rad) {
        float s = (float) Math.sin(rad), c = (float) Math.cos(rad);
        for (int i = 0; i < 4; i++) {
            float a = m[i], b = m[8 + i];
            m[i] = a * c - b * s;
            m[8 + i] = a * s + b * c;
        }
    }

    public static void girarZ(float[] m, float rad) {
        float s = (float) Math.sin(rad), c = (float) Math.cos(rad);
        for (int i = 0; i < 4; i++) {
            float a = m[i], b = m[4 + i];
            m[i] = a * c + b * s;
            m[4 + i] = b * c - a * s;
        }
    }

    /** Inversa geral. Devolve false se a matriz não tiver inversa. */
    public static boolean inverter(float[] r, float[] m) {
        float a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3], a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
        float a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11], a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
        float b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
        float b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
        float b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
        float b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
        float det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
        if (det == 0f) return false;
        float d = 1f / det;
        r[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d;
        r[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
        r[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d;
        r[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
        r[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d;
        r[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
        r[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d;
        r[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
        r[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d;
        r[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
        r[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d;
        r[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
        r[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d;
        r[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
        r[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d;
        r[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
        return true;
    }

    public static float limitar(float v, float min, float max) {
        return v < min ? min : Math.min(v, max);
    }

    public static float misturar(float a, float b, float t) {
        return a + (b - a) * t;
    }

    public static float suave(float a, float b, float v) {
        float t = limitar((v - a) / (b - a), 0f, 1f);
        return t * t * (3f - 2f * t);
    }

    /** Traz um ângulo em graus para o intervalo (-180, 180]. */
    public static float anguloCurto(float graus) {
        graus %= 360f;
        if (graus > 180f) graus -= 360f;
        else if (graus <= -180f) graus += 360f;
        return graus;
    }

    public static int piso(double v) {
        int i = (int) v;
        return v < i ? i - 1 : i;
    }
}
