package br.terraguara.render;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Forma;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.util.Mat;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.HashMap;
import java.util.Map;

/** Itens na mão, no chão e nos ícones: blocos viram miniaturas e desenhos ganham espessura. */
public final class Itens3D {
    private static final class Peca {
        int vao, vbo, solidos, recortes, aguas, quadros;
        boolean deBlocos;
    }

    private final Gl gl;
    private final Map<Integer, Peca> pecas = new HashMap<>();
    private final Map<String, Peca> chapas = new HashMap<>();
    private final Fatia fatia = new Fatia();
    private final Construtor construtor = new Construtor();
    private final float[] m = Mat.nova();
    int indices;

    Itens3D(Gl gl) {
        this.gl = gl;
    }

    void esquecer(int indices) {
        pecas.clear();
        chapas.clear();
        this.indices = indices;
    }

    /** O item aparece como desenho recortado, e não como bloco em miniatura? */
    static boolean ehChapa(Item i) {
        if (!i.ehBloco() || DesenhoItens.temDesenho(i.chave)) return true;
        return switch (Blocos.de(i.idBloco()).forma) {
            case PLANTA, CULTURA, TOCHA, ESCADA_DE_MAO, CIPO, FLUTUANTE, BANDEIRINHA, FIO, ALAVANCA, REDE, PORTA -> true;
            default -> false;
        };
    }

    private static ByteBuffer juntar(Construtor c) {
        ByteBuffer b = ByteBuffer.allocateDirect((c.solida.n + c.recorte.n + c.agua.n) * 4).order(ByteOrder.nativeOrder());
        b.asIntBuffer().put(c.solida.v, 0, c.solida.n).put(c.recorte.v, 0, c.recorte.n).put(c.agua.v, 0, c.agua.n);
        return b;
    }

    /** Malha de um bloco solto, centrado depois pela matriz de quem desenha. */
    private Peca bloco(int estado) {
        Peca p = pecas.get(estado);
        if (p != null) return p;
        p = new Peca();
        boolean porta = (estado & 255) == Blocos.PORTA;
        fatia.isolar(estado, porta ? estado | 8 << 8 : 0);
        construtor.montarUm(fatia, porta);
        p.solidos = construtor.solida.quadros();
        p.recortes = construtor.recorte.quadros();
        p.aguas = construtor.agua.quadros();
        p.vao = gl.genVertexArray();
        p.vbo = gl.genBuffer();
        gl.bindVertexArray(p.vao);
        gl.bindBuffer(Gl.ARRAY_BUFFER, p.vbo);
        ByteBuffer b = juntar(construtor);
        gl.bufferData(Gl.ARRAY_BUFFER, b.capacity(), b, Gl.STATIC_DRAW);
        Terreno.atributos(gl);
        gl.bindBuffer(Gl.ELEMENT_ARRAY_BUFFER, indices);
        pecas.put(estado, p);
        return p;
    }

    /** Desenho com espessura: frente, verso e as bordas de cada ponto. */
    private Peca chapa(Item item, String nome) {
        Peca p = chapas.get(nome);
        if (p != null) return p;
        p = new Peca();
        int[] d;
        int camada;
        if (Pilhas.tem(nome)) {
            d = Pilhas.desenho(nome);
            camada = Pilhas.camada(nome);
        } else {
            Bloco b = Blocos.de(item.idBloco());
            String t = b.textura(3, item.bloco >> 8);
            if (b.texVariacao != null && b.forma == Forma.PLANTA) t = b.textura(0, 3);
            d = Texturas.pintar(t);
            camada = Texturas.camada(t);
            p.deBlocos = true;
        }
        int cor = p.deBlocos && Blocos.de(item.idBloco()).tinta > 0 ? 0xFF48B88D : -1;
        ByteBuffer b = ByteBuffer.allocateDirect(32 * 32 * 4 * 4 * Modelo.BYTES / 2).order(ByteOrder.nativeOrder());
        float e = 1f / 32;
        quadro(b, cor, camada, 0, 0, 1, 0, 1, e, 0, 0, e, 1, 0, e, 1, 1, e, 0, 0, 0, 1, 1, 1, 1, 0);
        quadro(b, cor, camada, 0, 0, -1, 1, 1, -e, 1, 0, -e, 0, 0, -e, 0, 1, -e, 1, 0, 1, 1, 0, 1, 0, 0);
        p.quadros = 2;
        for (int y = 0; y < 32; y++) {
            for (int x = 0; x < 32; x++) {
                if (d[y * 32 + x] >>> 24 < 128) continue;
                float x0 = x / 32f, x1 = x0 + e, y1 = 1 - y / 32f, y0 = y1 - e, u = (x + 0.5f) / 32, v = (y + 0.5f) / 32;
                for (int f = 0; f < 4; f++) {
                    int nx = x + (f == 0 ? -1 : f == 1 ? 1 : 0), ny = y + (f == 2 ? -1 : f == 3 ? 1 : 0);
                    if (nx >= 0 && ny >= 0 && nx < 32 && ny < 32 && d[ny * 32 + nx] >>> 24 >= 128) continue;
                    if (b.remaining() < Modelo.BYTES * 4) continue;
                    switch (f) {
                        case 0 -> quadro(b, cor, camada, -1, 0, 0, x0, y1, -e, x0, y0, -e, x0, y0, e, x0, y1, e, u, v, u, v, u, v, u, v);
                        case 1 -> quadro(b, cor, camada, 1, 0, 0, x1, y1, e, x1, y0, e, x1, y0, -e, x1, y1, -e, u, v, u, v, u, v, u, v);
                        case 2 -> quadro(b, cor, camada, 0, 1, 0, x0, y1, -e, x0, y1, e, x1, y1, e, x1, y1, -e, u, v, u, v, u, v, u, v);
                        default -> quadro(b, cor, camada, 0, -1, 0, x0, y0, e, x0, y0, -e, x1, y0, -e, x1, y0, e, u, v, u, v, u, v, u, v);
                    }
                    p.quadros++;
                }
            }
        }
        b.flip();
        p.vao = gl.genVertexArray();
        p.vbo = gl.genBuffer();
        gl.bindVertexArray(p.vao);
        gl.bindBuffer(Gl.ARRAY_BUFFER, p.vbo);
        gl.bufferData(Gl.ARRAY_BUFFER, b.remaining(), b, Gl.STATIC_DRAW);
        Modelo.atributos(gl);
        gl.bindBuffer(Gl.ELEMENT_ARRAY_BUFFER, indices);
        chapas.put(nome, p);
        return p;
    }

    private static void quadro(ByteBuffer b, int cor, int camada, float nx, float ny, float nz, float... q) {
        for (int k = 0; k < 4; k++) {
            b.putFloat(q[k * 3] - 0.5f).putFloat(q[k * 3 + 1] - 0.5f).putFloat(q[k * 3 + 2]).putFloat(q[12 + k * 2]).putFloat(q[13 + k * 2]).putInt(cor);
            b.putInt((int) (nx * 127) & 255 | ((int) (ny * 127) & 255) << 8 | ((int) (nz * 127) & 255) << 16).putInt(camada << 16);
        }
    }

    // ------------------------------------------------------------------ desenho

    /** Desenha um estado de bloco na matriz dada (o bloco ocupa de 0 a 1 em cada eixo). */
    void desenharBloco(Renderizador r, int estado, float[] matriz, float ceu, float fogo, float sr, float sg, float sb, float sa) {
        Peca p = bloco(estado);
        gl.activeTexture(0);
        gl.bindTexture(Gl.TEXTURE_2D_ARRAY, r.pilhas.blocos);
        for (int k = 0; k < 2; k++) {
            int n = k == 0 ? p.solidos : p.recortes;
            if (n == 0) continue;
            Programa s = k == 0 ? r.soltoSolido : r.soltoRecorte;
            s.usar();
            s.matriz("uModelo", matriz);
            s.f("uLuzFixa", ceu, fogo, 0);
            s.f("uCamadaFixa", -1);
            s.f("uSobre", sr, sg, sb, sa);
            gl.bindVertexArray(p.vao);
            if (k == 1) gl.disable(Gl.CULL_FACE);
            gl.drawElements(Gl.TRIANGLES, n * 6, Gl.UINT, (k == 0 ? 0 : p.solidos) * 24);
            if (k == 1) gl.enable(Gl.CULL_FACE);
        }
    }

    /** Rachadura por cima do bloco que está sendo quebrado. */
    void desenharRachadura(Renderizador r, int estado, float[] matriz, int fase) {
        Peca p = bloco(estado);
        gl.activeTexture(0);
        gl.bindTexture(Gl.TEXTURE_2D_ARRAY, r.pilhas.blocos);
        Programa s = r.racha.usar();
        s.matriz("uModelo", matriz);
        s.f("uLuzFixa", 1, 0, 0);
        s.f("uCamadaFixa", Texturas.camada("quebra" + Math.min(Texturas.FASES_DE_QUEBRA - 1, fase)));
        gl.bindVertexArray(p.vao);
        gl.drawElements(Gl.TRIANGLES, (p.solidos + p.recortes) * 6, Gl.UINT, 0);
    }

    /** Desenha um item centrado na origem da matriz, com cerca de um bloco de tamanho. */
    void desenhar(Renderizador r, Item item, float[] matriz, float ceu, float fogo) {
        desenhar(r, item, item.chave, matriz, ceu, fogo);
    }

    /** Na mão, a vara de pescar aparece sem a linha enrolada do ícone: a linha de verdade sai da ponta dela. */
    void desenharNaMao(Renderizador r, Item item, float[] matriz, float ceu, float fogo) {
        desenhar(r, item, item == Itens.VARA ? "vara_na_mao" : item.chave, matriz, ceu, fogo);
    }

    private void desenhar(Renderizador r, Item item, String nome, float[] matriz, float ceu, float fogo) {
        if (!ehChapa(item)) {
            Mat.copiar(m, matriz);
            Mat.transladar(m, -0.5f, -0.5f, -0.5f);
            desenharBloco(r, item.bloco, m, ceu, fogo, 0, 0, 0, 0);
            return;
        }
        Peca p = chapa(item, nome);
        gl.activeTexture(0);
        gl.bindTexture(Gl.TEXTURE_2D_ARRAY, p.deBlocos ? r.pilhas.blocos : r.pilhas.coisas);
        Programa s = r.modelo.usar();
        s.matriz("uPecas", matriz);
        s.f("uLuzAqui", ceu, fogo);
        s.f("uSobre", 0, 0, 0, 0);
        s.f("uSome", 0);
        gl.bindVertexArray(p.vao);
        gl.drawElements(Gl.TRIANGLES, p.quadros * 6, Gl.UINT, 0);
    }

    // ------------------------------------------------------------------ ícones

    public static final int CELULA = 64, LADO = 16;

    /** Pinta o ícone de todos os itens numa imagem só, usada pela interface. */
    int pintarIcones(Renderizador r) {
        int tam = CELULA * LADO, t = gl.genTexture(), fb = gl.genFramebuffer(), rb = gl.genRenderbuffer();
        gl.bindTexture(Gl.TEXTURE_2D, t);
        gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.RGBA8, tam, tam, Gl.RGBA, Gl.UBYTE, null);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP);
        gl.bindFramebuffer(Gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(Gl.FRAMEBUFFER, Gl.COLOR_ATTACHMENT0, Gl.TEXTURE_2D, t, 0);
        gl.bindRenderbuffer(Gl.RENDERBUFFER, rb);
        gl.renderbufferStorage(Gl.RENDERBUFFER, Gl.DEPTH_COMPONENT16, tam, tam);
        gl.framebufferRenderbuffer(Gl.FRAMEBUFFER, Gl.DEPTH_ATTACHMENT, Gl.RENDERBUFFER, rb);
        gl.viewport(0, 0, tam, tam);
        gl.clearColor(0, 0, 0, 0);
        gl.depthMask(true);
        gl.clear(Gl.COLOR_BUFFER_BIT | Gl.DEPTH_BUFFER_BIT);
        gl.enable(Gl.DEPTH_TEST);
        gl.enable(Gl.CULL_FACE);
        gl.disable(Gl.BLEND);
        float[] vp = Mat.nova(), giro = Mat.nova();
        for (Programa p : new Programa[] {r.soltoSolido, r.soltoRecorte, r.modelo}) {
            p.usar();
            p.f("uCeu", 0.74f, 0.74f, 0.74f);
            p.f("uCorSol", 0.52f, 0.50f, 0.46f);
            p.f("uLuzDir", 0.30f, 0.62f, 0.72f);
            p.f("uMinima", 0.2f, 0.2f, 0.2f);
            p.f("uNevoa", 1e5f, 0.00001f, 0, 1);
            p.vetores("uPontos", Ambiente.PONTOS, new float[Ambiente.PONTOS * 4]);
            p.f("uTempo", 0.35f);
            p.i("uTex", 0);
        }
        for (Item i : Itens.TODOS) {
            gl.viewport(i.id % LADO * CELULA, i.id / LADO * CELULA, CELULA, CELULA);
            boolean plano = ehChapa(i);
            Mat.ortografica(vp, -1, 1, -1, 1, -4, 4);
            Mat.identidade(giro);
            if (plano) {
                Mat.escalar(giro, 2, 2, 1);
            } else {
                Mat.girarX(giro, (float) Math.toRadians(30));
                Mat.girarY(giro, (float) Math.toRadians(225));
                Mat.escalar(giro, 1.17f, 1.17f, 1.17f);
            }
            for (Programa p : new Programa[] {r.soltoSolido, r.soltoRecorte, r.modelo}) {
                p.usar();
                p.matriz("uVP", vp);
            }
            desenhar(r, i, giro, 1, 0);
        }
        gl.bindFramebuffer(Gl.FRAMEBUFFER, 0);
        gl.deleteFramebuffer(fb);
        gl.deleteRenderbuffer(rb);
        return t;
    }
}
