package br.terraguara.render;

import br.terraguara.bloco.Blocos;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Quadriláteros soltos no mundo, refeitos a cada quadro: partículas, chuva, sombras, contorno da mira, linhas e raios. */
final class LoteMundo {
    private static final int BYTES = 28, MAX = 5000;

    private final Gl gl;
    private final ByteBuffer b = ByteBuffer.allocateDirect(MAX * 4 * BYTES).order(ByteOrder.nativeOrder());
    private int vao, vbo, indices;
    int quadros;

    LoteMundo(Gl gl) {
        this.gl = gl;
    }

    void iniciar(int indices) {
        this.indices = indices;
        vao = gl.genVertexArray();
        vbo = gl.genBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(Gl.ARRAY_BUFFER, vbo);
        for (int i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(0, 3, Gl.FLOAT, false, BYTES, 0);
        gl.vertexAttribPointer(1, 2, Gl.FLOAT, false, BYTES, 12);
        gl.vertexAttribPointer(2, 4, Gl.UBYTE, true, BYTES, 20);
        gl.vertexAttribPointer(3, 4, Gl.UBYTE, false, BYTES, 24);
        gl.bindBuffer(Gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.bindVertexArray(0);
    }

    boolean cheio() {
        return b.remaining() < BYTES * 4;
    }

    static int cor(int rgb, float alfa) {
        return rgb >> 16 & 255 | rgb & 0xFF00 | (rgb & 255) << 16 | (int) (Math.max(0, Math.min(1, alfa)) * 255) << 24;
    }

    static int info(float ceu, float fogo, int camada, boolean brilha) {
        return (int) (Math.min(1, ceu) * 255) | (int) (Math.min(1, fogo) * 255) << 8 | camada << 16 | (brilha ? 1 << 24 : 0);
    }

    void vertice(float x, float y, float z, float u, float v, int cor, int info) {
        b.putFloat(x).putFloat(y).putFloat(z).putFloat(u).putFloat(v).putInt(cor).putInt(info);
    }

    /** Quadrado virado para a câmera, girado no próprio plano. */
    void placa(Camera cam, float x, float y, float z, float raio, float giro, float u0, float v0, float u1, float v1, int cor, int info) {
        if (cheio()) return;
        float c = (float) Math.cos(giro) * raio, s = (float) Math.sin(giro) * raio;
        float[] d = cam.direita, a = cam.cima;
        float ax = d[0] * c + a[0] * s, ay = d[1] * c + a[1] * s, az = d[2] * c + a[2] * s, bx = a[0] * c - d[0] * s, by = a[1] * c - d[1] * s, bz = a[2] * c - d[2] * s;
        vertice(x - ax + bx, y - ay + by, z - az + bz, u0, v0, cor, info);
        vertice(x - ax - bx, y - ay - by, z - az - bz, u0, v1, cor, info);
        vertice(x + ax - bx, y + ay - by, z + az - bz, u1, v1, cor, info);
        vertice(x + ax + bx, y + ay + by, z + az + bz, u1, v0, cor, info);
        quadros++;
    }

    private static final int BRANCO = Pilhas.camada("p_branco"), SOMBRA = Pilhas.camada("p_sombra"), RISCOS = Pilhas.camada("p_riscos");

    /** Fita fina entre dois pontos do mundo, sempre de frente para a câmera. */
    void fita(Camera cam, double ax, double ay, double az, double bx, double by, double bz, float larg, int rgb, float alfa, float ceu, float fogo, boolean brilha) {
        if (cheio()) return;
        float x0 = (float) (ax - cam.x), y0 = (float) (ay - cam.y), z0 = (float) (az - cam.z), x1 = (float) (bx - cam.x), y1 = (float) (by - cam.y), z1 = (float) (bz - cam.z);
        float dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2;
        float nx = dy * mz - dz * my, ny = dz * mx - dx * mz, nz = dx * my - dy * mx, n = (float) Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (n < 1e-6f) return;
        nx *= larg / n;
        ny *= larg / n;
        nz *= larg / n;
        int c = cor(rgb, alfa), i = info(ceu, fogo, BRANCO, brilha);
        vertice(x0 + nx, y0 + ny, z0 + nz, 0.5f, 0.5f, c, i);
        vertice(x0 - nx, y0 - ny, z0 - nz, 0.5f, 0.5f, c, i);
        vertice(x1 - nx, y1 - ny, z1 - nz, 0.5f, 0.5f, c, i);
        vertice(x1 + nx, y1 + ny, z1 + nz, 0.5f, 0.5f, c, i);
        quadros++;
    }

    /** Arestas de uma caixa, com espessura parecida em qualquer distância. */
    void contorno(Camera cam, double x0, double y0, double z0, double x1, double y1, double z1, int rgb, float alfa) {
        double d = Math.sqrt(Math.pow((x0 + x1) / 2 - cam.x, 2) + Math.pow((y0 + y1) / 2 - cam.y, 2) + Math.pow((z0 + z1) / 2 - cam.z, 2));
        float l = (float) (0.0022 * Math.max(1.4, d)), f = 0.003f;
        x0 -= f;
        y0 -= f;
        z0 -= f;
        x1 += f;
        y1 += f;
        z1 += f;
        for (int k = 0; k < 4; k++) {
            double a = (k & 1) == 0 ? 0 : 1, b = (k & 2) == 0 ? 0 : 1;
            double px = x0 + (x1 - x0) * a, py = y0 + (y1 - y0) * a, pz = z0 + (z1 - z0) * b, qy = y0 + (y1 - y0) * b;
            fita(cam, x0, py, pz, x1, py, pz, l, rgb, alfa, 1, 1, true);
            fita(cam, px, y0, pz, px, y1, pz, l, rgb, alfa, 1, 1, true);
            fita(cam, px, qy, z0, px, qy, z1, l, rgb, alfa, 1, 1, true);
        }
    }

    /** Sombra redonda no chão embaixo de alguém. */
    void sombra(Mundo m, Camera cam, double x, double y, double z, float raio) {
        int bx = Mat.piso(x), bz = Mat.piso(z), by = Mat.piso(y + 0.05);
        for (int k = 0; k < 4; k++, by--) {
            int id = m.id(bx, by, bz);
            if (!Blocos.SOLIDO[id]) continue;
            double topo = by + (Blocos.OPACO[id] ? 1 : 0.94);
            if (topo > y + 0.12) continue;
            float alto = (float) (y - topo), a = 0.42f * (1 - alto / 4), r = raio * (1 + alto * 0.15f);
            if (a <= 0 || cheio()) return;
            float px = (float) (x - cam.x), py = (float) (topo - cam.y) + 0.012f, pz = (float) (z - cam.z);
            int c = cor(0, a), i = info(1, 0, SOMBRA, true);
            vertice(px - r, py, pz - r, 0, 0, c, i);
            vertice(px - r, py, pz + r, 0, 1, c, i);
            vertice(px + r, py, pz + r, 1, 1, c, i);
            vertice(px + r, py, pz - r, 1, 0, c, i);
            quadros++;
            return;
        }
    }

    /** Cortinas de chuva nas colunas em volta da câmera. */
    void chuva(Mundo m, Camera cam, float forca, float tempo, int raio) {
        int cx = Mat.piso(cam.x), cy = Mat.piso(cam.y), cz = Mat.piso(cam.z);
        for (int dz = -raio; dz <= raio; dz++) {
            for (int dx = -raio; dx <= raio; dx++) {
                if (dx * dx + dz * dz > raio * raio) continue;
                int x = cx + dx, z = cz + dz;
                if (!m.carregado(x, z)) continue;
                int topo = m.chunk(x >> 4, z >> 4).topoEm(x, z) + 1, y0 = Math.max(topo, cy - 9), y1 = cy + 11;
                if (y0 >= y1 || cheio()) continue;
                double px = x + 0.5 - cam.x, pz = z + 0.5 - cam.z, n = Math.max(0.35, Math.sqrt(px * px + pz * pz));
                float ex = (float) (-pz / n * 0.5), ez = (float) (px / n * 0.5), a = forca * 0.62f * (1 - (float) (n / (raio + 1)) * 0.65f);
                float h = (float) (x * 31 + z * 17 & 63) / 64, v0 = -(tempo * (1.15f + h * 0.4f) + h * 7), alto = (y1 - y0) / 5f;
                float fy0 = (float) (y0 - cam.y), fy1 = (float) (y1 - cam.y);
                int c = cor(0xBFD6E6, a), i = info(0.95f, m.luzBloco(x, Math.max(y0, cy), z) / 15f, RISCOS, false);
                vertice((float) px - ex, fy1, (float) pz - ez, h, v0, c, i);
                vertice((float) px - ex, fy0, (float) pz - ez, h, v0 + alto, c, i);
                vertice((float) px + ex, fy0, (float) pz + ez, h + 1, v0 + alto, c, i);
                vertice((float) px + ex, fy1, (float) pz + ez, h + 1, v0, c, i);
                quadros++;
            }
        }
    }

    void desenhar(Programa p, int textura) {
        if (quadros > 0) {
            b.flip();
            gl.bindVertexArray(vao);
            gl.bindBuffer(Gl.ARRAY_BUFFER, vbo);
            gl.bufferData(Gl.ARRAY_BUFFER, b.remaining(), b, Gl.STREAM_DRAW);
            gl.activeTexture(0);
            gl.bindTexture(Gl.TEXTURE_2D_ARRAY, textura);
            p.usar();
            gl.disable(Gl.CULL_FACE);
            gl.drawElements(Gl.TRIANGLES, quadros * 6, Gl.UINT, 0);
            gl.enable(Gl.CULL_FACE);
        }
        limpar();
    }

    void limpar() {
        b.clear();
        quadros = 0;
    }
}
