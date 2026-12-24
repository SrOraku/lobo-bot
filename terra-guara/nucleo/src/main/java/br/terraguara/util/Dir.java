package br.terraguara.util;

/** Direções. Faces: 0 -x, 1 +x, 2 -y, 3 +y, 4 -z, 5 +z. Lados (4): 0 norte (-z), 1 leste (+x), 2 sul (+z), 3 oeste (-x). */
public final class Dir {
    private Dir() {}

    public static final int[] X = {-1, 1, 0, 0, 0, 0};
    public static final int[] Y = {0, 0, -1, 1, 0, 0};
    public static final int[] Z = {0, 0, 0, 0, -1, 1};
    public static final int BAIXO = 2, CIMA = 3;

    public static final int[] LADO_X = {0, 1, 0, -1};
    public static final int[] LADO_Z = {-1, 0, 1, 0};
    /** Converte um lado (0..3) para a face correspondente. */
    public static final int[] LADO_FACE = {4, 1, 5, 0};
    /** Converte uma face lateral para o lado; -1 para cima e baixo. */
    public static final int[] FACE_LADO = {3, 1, -1, -1, 0, 2};

    public static int oposta(int face) {
        return face ^ 1;
    }

    /** Lado para onde aponta um giro em graus (0 = norte, crescendo no sentido horário visto de cima). */
    public static int ladoDoGiro(float graus) {
        return Mat.piso(graus / 90f + 0.5f) & 3;
    }
}
