package br.terraguara.util;

/** Ruído de gradiente (Perlin) em 2D e 3D, com variantes de várias oitavas. */
public final class Ruido {
    private final byte[] p = new byte[512];
    private final double dx, dy, dz;

    public Ruido(long semente) {
        Sorteio s = new Sorteio(semente);
        dx = s.real() * 256;
        dy = s.real() * 256;
        dz = s.real() * 256;
        for (int i = 0; i < 256; i++) p[i] = (byte) i;
        for (int i = 255; i > 0; i--) {
            int j = s.ate(i + 1);
            byte t = p[i];
            p[i] = p[j];
            p[j] = t;
        }
        System.arraycopy(p, 0, p, 256, 256);
    }

    private static double curva(double t) {
        return t * t * t * (t * (t * 6 - 15) + 10);
    }

    private static double grad2(int h, double x, double y) {
        return switch (h & 7) {
            case 0 -> x + y;
            case 1 -> x - y;
            case 2 -> -x + y;
            case 3 -> -x - y;
            case 4 -> x * 1.4142;
            case 5 -> -x * 1.4142;
            case 6 -> y * 1.4142;
            default -> -y * 1.4142;
        };
    }

    private static double grad3(int h, double x, double y, double z) {
        return switch (h & 15) {
            case 0, 12 -> x + y;
            case 1, 13 -> -x + y;
            case 2 -> x - y;
            case 3 -> -x - y;
            case 4 -> x + z;
            case 5 -> -x + z;
            case 6 -> x - z;
            case 7 -> -x - z;
            case 8 -> y + z;
            case 9, 14 -> -y + z;
            case 10 -> y - z;
            default -> -y - z;
        };
    }

    /** Ruído 2D, aproximadamente entre -1 e 1. */
    public double em(double x, double z) {
        x += dx;
        z += dz;
        int xi = Mat.piso(x), zi = Mat.piso(z);
        double fx = x - xi, fz = z - zi, u = curva(fx), v = curva(fz);
        xi &= 255;
        zi &= 255;
        int a = (p[xi] & 255) + zi, b = (p[xi + 1] & 255) + zi;
        double n00 = grad2(p[a & 255], fx, fz), n10 = grad2(p[b & 255], fx - 1, fz);
        double n01 = grad2(p[(a + 1) & 255], fx, fz - 1), n11 = grad2(p[(b + 1) & 255], fx - 1, fz - 1);
        double k0 = n00 + u * (n10 - n00), k1 = n01 + u * (n11 - n01);
        return k0 + v * (k1 - k0);
    }

    /** Ruído 3D, aproximadamente entre -1 e 1. */
    public double em(double x, double y, double z) {
        x += dx;
        y += dy;
        z += dz;
        int xi = Mat.piso(x), yi = Mat.piso(y), zi = Mat.piso(z);
        double fx = x - xi, fy = y - yi, fz = z - zi, u = curva(fx), v = curva(fy), w = curva(fz);
        xi &= 255;
        yi &= 255;
        zi &= 255;
        int a = (p[xi] & 255) + yi, aa = (p[a & 255] & 255) + zi, ab = (p[(a + 1) & 255] & 255) + zi;
        int b = (p[xi + 1] & 255) + yi, ba = (p[b & 255] & 255) + zi, bb = (p[(b + 1) & 255] & 255) + zi;
        double x1 = mix(u, grad3(p[aa & 255], fx, fy, fz), grad3(p[ba & 255], fx - 1, fy, fz));
        double x2 = mix(u, grad3(p[ab & 255], fx, fy - 1, fz), grad3(p[bb & 255], fx - 1, fy - 1, fz));
        double x3 = mix(u, grad3(p[(aa + 1) & 255], fx, fy, fz - 1), grad3(p[(ba + 1) & 255], fx - 1, fy, fz - 1));
        double x4 = mix(u, grad3(p[(ab + 1) & 255], fx, fy - 1, fz - 1), grad3(p[(bb + 1) & 255], fx - 1, fy - 1, fz - 1));
        return mix(w, mix(v, x1, x2), mix(v, x3, x4));
    }

    private static double mix(double t, double a, double b) {
        return a + t * (b - a);
    }

    /** Soma de oitavas, normalizada para ficar perto de -1..1. */
    public double fractal(double x, double z, int oitavas) {
        double soma = 0, amp = 1, total = 0;
        for (int i = 0; i < oitavas; i++) {
            soma += em(x, z) * amp;
            total += amp;
            amp *= 0.5;
            x = x * 2.03 + 17.3;
            z = z * 2.03 - 9.1;
        }
        return soma / total;
    }

    /** Ruído em forma de cristas de montanha, entre 0 e 1. */
    public double cristas(double x, double z, int oitavas) {
        double soma = 0, amp = 1, total = 0, peso = 1;
        for (int i = 0; i < oitavas; i++) {
            double n = 1 - Math.abs(em(x, z));
            n *= n * peso;
            peso = Math.min(1, n * 1.6);
            soma += n * amp;
            total += amp;
            amp *= 0.5;
            x = x * 2.07 + 31.7;
            z = z * 2.07 - 12.9;
        }
        return soma / total;
    }
}
