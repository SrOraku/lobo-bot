package br.terraguara.util;

/** Gerador pseudoaleatório pequeno e rápido (splitmix64), igual em qualquer aparelho para a mesma semente. */
public final class Sorteio {
    private long estado;

    public Sorteio(long semente) {
        estado = semente;
    }

    public void semear(long semente) {
        estado = semente;
    }

    public long longo() {
        estado += 0x9E3779B97F4A7C15L;
        return misturar(estado);
    }

    /** Inteiro de 0 até n - 1. */
    public int ate(int n) {
        return (int) ((longo() >>> 33) % n);
    }

    /** Inteiro entre a e b, incluindo os dois. */
    public int entre(int a, int b) {
        return b <= a ? a : a + ate(b - a + 1);
    }

    public float real() {
        return (longo() >>> 40) * 0x1p-24f;
    }

    public float real(float a, float b) {
        return a + (b - a) * real();
    }

    public boolean chance(float p) {
        return real() < p;
    }

    /** Aproximação de uma distribuição normal com média 0 e desvio próximo de 1. */
    public float normal() {
        return (real() + real() + real() + real() - 2f) * 1.73f;
    }

    public static long misturar(long z) {
        z = (z ^ (z >>> 30)) * 0xBF58476D1CE4E5B9L;
        z = (z ^ (z >>> 27)) * 0x94D049BB133111EBL;
        return z ^ (z >>> 31);
    }

    /** Número fixo para uma posição: o mesmo lugar sempre dá o mesmo resultado. */
    public static long posicao(long semente, int x, int y, int z) {
        return misturar(semente + x * 0x9E3779B97F4A7C15L + y * 0xC2B2AE3D27D4EB4FL + z * 0x165667B19E3779F9L);
    }

    public static float posicaoReal(long semente, int x, int y, int z) {
        return (posicao(semente, x, y, z) >>> 40) * 0x1p-24f;
    }
}
