package br.terraguara.render;

import br.terraguara.util.Mat;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;

/** Boneco articulado feito de caixas. As medidas são em 1/16 de bloco e a frente é o norte (-z). */
final class Modelo {
    static final int MAX = 28;
    static final int BYTES = 32;

    private int[] pai = new int[MAX];
    private final float[] px = new float[MAX], py = new float[MAX], pz = new float[MAX];
    /** Pose atual de cada peça: giros em graus, deslocamento, tamanho (0 esconde). */
    final float[] rx = new float[MAX], ry = new float[MAX], rz = new float[MAX], dx = new float[MAX], dy = new float[MAX], dz = new float[MAX], es = new float[MAX];
    int pecas;

    private float[] v = new float[4096];
    private int[] extra = new int[2048];
    private int nv;
    private int camada, cor = 0xFFFFFF, brilho;

    private int vao, vbo;
    final float[] matrizes = new float[MAX * 16];
    private final float[] local = Mat.nova(), res = Mat.nova(), base = Mat.nova();

    Modelo() {
        pele("liso");
    }

    // ------------------------------------------------------------------ montagem

    /** Nova peça presa em outra (-1 para a raiz), com o eixo de giro em relação ao eixo da peça mãe. */
    int peca(int mae, float x, float y, float z) {
        pai[pecas] = mae;
        px[pecas] = x;
        py[pecas] = y;
        pz[pecas] = z;
        es[pecas] = 1;
        return pecas++;
    }

    Modelo pele(String nome) {
        camada = Pilhas.camada("pele_" + nome);
        return this;
    }

    Modelo cor(int rgb) {
        cor = rgb;
        brilho = 0;
        return this;
    }

    /** As próximas caixas brilham no escuro. */
    Modelo aceso(int rgb) {
        cor = rgb;
        brilho = 127;
        return this;
    }

    /** Caixa a partir do canto menor, em relação ao eixo da peça. */
    Modelo caixa(int peca, float x, float y, float z, float l, float a, float c) {
        float[][] n = {{-1, 0, 0}, {1, 0, 0}, {0, -1, 0}, {0, 1, 0}, {0, 0, -1}, {0, 0, 1}};
        float x1 = x + l, y1 = y + a, z1 = z + c;
        float[][] q = {
            {x, y1, z, x, y, z, x, y, z1, x, y1, z1}, {x1, y1, z1, x1, y, z1, x1, y, z, x1, y1, z}, {x, y, z1, x, y, z, x1, y, z, x1, y, z1},
            {x, y1, z, x, y1, z1, x1, y1, z1, x1, y1, z}, {x1, y1, z, x1, y, z, x, y, z, x, y1, z}, {x, y1, z1, x, y, z1, x1, y, z1, x1, y1, z1},
        };
        float[] larg = {c, c, l, l, l, l}, alt = {a, a, c, c, a, a};
        // Desloca a textura conforme a posição, para caixas vizinhas não repetirem o mesmo pedaço.
        float u0 = (Math.abs(x * 7 + z * 3) % 16) / 16f, v0 = (Math.abs(y * 5 + z) % 16) / 16f;
        for (int f = 0; f < 6; f++) {
            for (int k = 0; k < 4; k++) {
                if (nv * 5 + 5 > v.length) v = Arrays.copyOf(v, v.length * 2);
                if (nv * 3 + 3 > extra.length) extra = Arrays.copyOf(extra, extra.length * 2);
                v[nv * 5] = q[f][k * 3] / 16;
                v[nv * 5 + 1] = q[f][k * 3 + 1] / 16;
                v[nv * 5 + 2] = q[f][k * 3 + 2] / 16;
                v[nv * 5 + 3] = u0 + (k >= 2 ? larg[f] / 16 : 0);
                v[nv * 5 + 4] = v0 + (k == 1 || k == 2 ? alt[f] / 16 : 0);
                extra[nv * 3] = cor >> 16 & 255 | cor & 0xFF00 | (cor & 255) << 16 | 0xFF000000;
                extra[nv * 3 + 1] = (int) (n[f][0] * 127) & 255 | ((int) (n[f][1] * 127) & 255) << 8 | ((int) (n[f][2] * 127) & 255) << 16 | brilho << 24;
                extra[nv * 3 + 2] = peca | camada << 16;
                nv++;
            }
        }
        return this;
    }

    /** Volume arredondado: três caixas cruzadas, cada uma mais fina em duas direções. */
    Modelo fofa(int peca, float x, float y, float z, float l, float a, float c, float r) {
        caixa(peca, x, y + r, z + r, l, a - 2 * r, c - 2 * r);
        caixa(peca, x + r, y, z + r, l - 2 * r, a, c - 2 * r);
        caixa(peca, x + r, y + r, z, l - 2 * r, a - 2 * r, c);
        return this;
    }

    /** A mesma caixa dos dois lados do corpo. */
    Modelo par(int peca, float x, float y, float z, float l, float a, float c) {
        return caixa(peca, x, y, z, l, a, c).caixa(peca, -x - l, y, z, l, a, c);
    }

    // ------------------------------------------------------------------ desenho

    void esquecer() {
        vao = vbo = 0;
    }

    private void enviar(Gl gl) {
        ByteBuffer b = ByteBuffer.allocateDirect(nv * BYTES).order(ByteOrder.nativeOrder());
        for (int i = 0; i < nv; i++) {
            for (int k = 0; k < 5; k++) b.putFloat(v[i * 5 + k]);
            for (int k = 0; k < 3; k++) b.putInt(extra[i * 3 + k]);
        }
        b.flip();
        vao = gl.genVertexArray();
        vbo = gl.genBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(Gl.ARRAY_BUFFER, vbo);
        gl.bufferData(Gl.ARRAY_BUFFER, b.remaining(), b, Gl.STATIC_DRAW);
        atributos(gl);
    }

    /** Posição, textura, cor, normal com brilho, peça e camada. */
    static void atributos(Gl gl) {
        for (int i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(0, 3, Gl.FLOAT, false, BYTES, 0);
        gl.vertexAttribPointer(1, 2, Gl.FLOAT, false, BYTES, 12);
        gl.vertexAttribPointer(2, 4, Gl.UBYTE, true, BYTES, 20);
        gl.vertexAttribPointer(3, 4, Gl.BYTE, true, BYTES, 24);
        gl.vertexAttribPointer(4, 2, Gl.USHORT, false, BYTES, 28);
    }

    /** Volta para a pose de descanso. */
    Modelo descansar() {
        for (int i = 0; i < pecas; i++) {
            rx[i] = ry[i] = rz[i] = dx[i] = dy[i] = dz[i] = 0;
            es[i] = 1;
        }
        return this;
    }

    void pose(int p, float x, float y, float z) {
        rx[p] = x;
        ry[p] = y;
        rz[p] = z;
    }

    /** Calcula a posição de cada peça a partir da matriz do corpo. */
    void articular(float[] corpo) {
        for (int i = 0; i < pecas; i++) {
            Mat.identidade(local);
            Mat.transladar(local, (px[i] + dx[i]) / 16, (py[i] + dy[i]) / 16, (pz[i] + dz[i]) / 16);
            if (rz[i] != 0) Mat.girarZ(local, (float) Math.toRadians(rz[i]));
            if (ry[i] != 0) Mat.girarY(local, (float) Math.toRadians(ry[i]));
            if (rx[i] != 0) Mat.girarX(local, (float) Math.toRadians(rx[i]));
            if (es[i] != 1) Mat.escalar(local, es[i], es[i], es[i]);
            if (pai[i] < 0) Mat.multiplicar(res, corpo, local);
            else {
                System.arraycopy(matrizes, pai[i] * 16, base, 0, 16);
                Mat.multiplicar(res, base, local);
            }
            System.arraycopy(res, 0, matrizes, i * 16, 16);
        }
    }

    /** Matriz de uma peça já articulada, para prender algo nela. */
    void copiarPeca(int p, float[] destino) {
        System.arraycopy(matrizes, p * 16, destino, 0, 16);
    }

    void desenhar(Gl gl, Programa p, int indices) {
        if (vao == 0) {
            enviar(gl);
            gl.bindBuffer(Gl.ELEMENT_ARRAY_BUFFER, indices);
        }
        p.matrizes("uPecas", pecas, matrizes);
        gl.bindVertexArray(vao);
        gl.drawElements(Gl.TRIANGLES, nv / 4 * 6, Gl.UINT, 0);
    }
}
