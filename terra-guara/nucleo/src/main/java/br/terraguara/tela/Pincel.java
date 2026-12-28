package br.terraguara.tela;

import br.terraguara.item.Item;
import br.terraguara.item.Pilha;
import br.terraguara.render.Gl;
import br.terraguara.render.Itens3D;
import br.terraguara.render.Programa;
import br.terraguara.util.Mat;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.List;

/** Desenha a interface: folhas de papel com borda de tinta, textos, ícones e itens. As medidas são em unidades da tela, não em pontos. */
public final class Pincel {
    // Cores do jogo: papel de cordel, tinta preta e as cores das gravuras.
    public static final int PAPEL = 0xFFF3E6C8, PAPEL2 = 0xFFE6D4AC, PAPEL3 = 0xFFD3BC8C, TINTA = 0xFF1E1A17, URUCUM = 0xFFC8402B, IPE = 0xFFF2B632, ANIL = 0xFF2A5C8A, MATA = 0xFF3F7A48;
    public static final int NADA = 0;

    private static final int BYTES = 44, MAX = 6000;
    private static final String VERTICE = """
        layout(location = 0) in vec2 aPos;
        layout(location = 1) in vec2 aUv;
        layout(location = 2) in vec4 aCor;
        layout(location = 3) in vec4 aCor2;
        layout(location = 4) in vec4 aForma;
        layout(location = 5) in float aModo;
        uniform vec4 uTela;
        out vec2 vPos;
        out vec2 vUv;
        out vec4 vCor;
        out vec4 vCor2;
        out vec4 vForma;
        out float vModo;
        void main() {
            vPos = aPos;
            vUv = aUv;
            vCor = aCor;
            vCor2 = aCor2;
            vForma = aForma;
            vModo = aModo;
            gl_Position = vec4(aPos.x * uTela.x - 1.0, 1.0 - aPos.y * uTela.y, 0.0, 1.0);
        }
        """;
    private static final String FRAGMENTO = """
        uniform sampler2D uFonte;
        uniform sampler2D uIcones;
        uniform vec4 uTela;
        in vec2 vPos;
        in vec2 vUv;
        in vec4 vCor;
        in vec4 vCor2;
        in vec4 vForma;
        in float vModo;
        out vec4 cor;
        float acaso(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float ruido(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(acaso(i), acaso(i + vec2(1.0, 0.0)), f.x), mix(acaso(i + vec2(0.0, 1.0)), acaso(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
            vec4 ic = texture(uIcones, vUv);
            float d = texture(uFonte, vUv).r;
            float l = max(fwidth(d), 0.002);
            if (vModo < 0.5) {
                cor = vCor;
            } else if (vModo < 1.5) {
                if (vForma.z > 0.0) d += (ruido(vPos * vForma.w) - 0.5) * vForma.z;
                float a = clamp((d - vForma.x) / l + 0.5, 0.0, 1.0);
                float b = vForma.y > 0.0 ? clamp((d - vForma.x + vForma.y) / l + 0.5, 0.0, 1.0) : 0.0;
                float fora = b * vCor2.a, tudo = a * vCor.a + fora * (1.0 - a * vCor.a);
                cor = vec4((vCor.rgb * a * vCor.a + vCor2.rgb * fora * (1.0 - a * vCor.a)) / max(tudo, 0.001), tudo);
            } else if (vModo < 2.5) {
                cor = ic * vCor;
            } else {
                // Folha de papel: retângulo arredondado com a borda um pouco torta, como cortada à mão.
                float px = uTela.z;
                float torto = vModo < 3.5 ? (ruido(vPos * 0.16) - 0.5) * 1.5 + (ruido(vPos * 0.7) - 0.5) * 0.45 : 0.0;
                vec2 q = abs(vUv) - vForma.xy + vForma.z;
                float r = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - vForma.z + torto;
                float fora = clamp(0.5 - r * px, 0.0, 1.0);
                float dentro = clamp(0.5 - (r + vForma.w + torto * 0.35) * px, 0.0, 1.0);
                float fibra = (ruido(vPos * vec2(0.9, 2.6)) - 0.5) * 0.045 + (acaso(floor(vPos * 2.0)) - 0.5) * 0.022 + (ruido(vPos * 0.035) - 0.5) * 0.05;
                vec3 fundo = vCor.rgb * (1.0 + (vModo < 3.5 ? fibra : 0.0));
                cor = vec4(mix(vCor2.rgb, fundo, dentro), mix(vCor2.a, vCor.a, dentro) * fora);
            }
            if (cor.a < 0.003) discard;
        }
        """;

    private final Gl gl;
    private final ByteBuffer b = ByteBuffer.allocateDirect(MAX * 4 * BYTES).order(ByteOrder.nativeOrder());
    private Programa p;
    private int vao, vbo, fonte, icones, quadros;
    /** Tamanho da tela em unidades e quantos pontos vale cada unidade. */
    public float larg, alt, escala = 1;
    private int pxLarg, pxAlt;
    /** Multiplica a transparência de tudo, para telas que surgem aos poucos. */
    public float alfa = 1;

    public Pincel(Gl gl) {
        this.gl = gl;
    }

    public void iniciar(int indices, int icones) {
        this.icones = icones;
        p = new Programa(gl, "interface", VERTICE, FRAGMENTO, "");
        p.usar();
        p.i("uFonte", 0);
        p.i("uIcones", 1);
        fonte = gl.genTexture();
        gl.bindTexture(Gl.TEXTURE_2D, fonte);
        gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.R8, Fonte.LARG, Fonte.ALT, Gl.RED, Gl.UBYTE, Fonte.pontos());
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP);
        vao = gl.genVertexArray();
        vbo = gl.genBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(Gl.ARRAY_BUFFER, vbo);
        for (int i = 0; i < 6; i++) gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(0, 2, Gl.FLOAT, false, BYTES, 0);
        gl.vertexAttribPointer(1, 2, Gl.FLOAT, false, BYTES, 8);
        gl.vertexAttribPointer(2, 4, Gl.UBYTE, true, BYTES, 16);
        gl.vertexAttribPointer(3, 4, Gl.UBYTE, true, BYTES, 20);
        gl.vertexAttribPointer(4, 4, Gl.FLOAT, false, BYTES, 24);
        gl.vertexAttribPointer(5, 1, Gl.FLOAT, false, BYTES, 40);
        gl.bindBuffer(Gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.bindVertexArray(0);
    }

    /** Começa um quadro. {@code escala}: pontos da tela por unidade. */
    public void comecar(int pxLarg, int pxAlt, float escala) {
        this.pxLarg = pxLarg;
        this.pxAlt = pxAlt;
        this.escala = escala;
        larg = pxLarg / escala;
        alt = pxAlt / escala;
        alfa = 1;
        b.clear();
        quadros = 0;
        gl.disable(Gl.SCISSOR_TEST);
    }

    public void descarregar() {
        if (quadros > 0) {
            b.flip();
            gl.disable(Gl.DEPTH_TEST);
            gl.disable(Gl.CULL_FACE);
            gl.enable(Gl.BLEND);
            gl.blendFuncSeparate(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA, Gl.ONE, Gl.ONE_MINUS_SRC_ALPHA);
            p.usar();
            p.f("uTela", 2 / larg, 2 / alt, escala, 0);
            gl.activeTexture(1);
            gl.bindTexture(Gl.TEXTURE_2D, icones);
            gl.activeTexture(0);
            gl.bindTexture(Gl.TEXTURE_2D, fonte);
            gl.bindVertexArray(vao);
            gl.bindBuffer(Gl.ARRAY_BUFFER, vbo);
            gl.bufferData(Gl.ARRAY_BUFFER, b.remaining(), b, Gl.STREAM_DRAW);
            gl.drawElements(Gl.TRIANGLES, quadros * 6, Gl.UINT, 0);
            gl.bindVertexArray(0);
        }
        b.clear();
        quadros = 0;
    }

    /** Limita o desenho a um retângulo, para listas que rolam. */
    public void recortar(float x, float y, float l, float a) {
        descarregar();
        gl.enable(Gl.SCISSOR_TEST);
        int px = Math.max(0, Math.round(x * escala)), py = Math.max(0, pxAlt - Math.round((y + a) * escala));
        gl.scissor(px, py, Math.max(0, Math.min(pxLarg - px, Math.round(l * escala))), Math.max(0, Math.round(a * escala)));
    }

    public void fimDoRecorte() {
        descarregar();
        gl.disable(Gl.SCISSOR_TEST);
    }

    // ------------------------------------------------------------------ vértices

    private int cor(int argb) {
        int a = (int) ((argb >>> 24) * alfa);
        return argb >> 16 & 255 | argb & 0xFF00 | (argb & 255) << 16 | a << 24;
    }

    private void v(float x, float y, float u, float w, int c1, int c2, float f0, float f1, float f2, float f3, float modo) {
        b.putFloat(x).putFloat(y).putFloat(u).putFloat(w).putInt(c1).putInt(c2).putFloat(f0).putFloat(f1).putFloat(f2).putFloat(f3).putFloat(modo);
    }

    private void quadro(float x0, float y0, float x1, float y1, float u0, float v0, float u1, float v1, int c1, int c2, float f0, float f1, float f2, float f3, float modo) {
        if (b.remaining() < BYTES * 4) descarregar();
        v(x0, y0, u0, v0, c1, c2, f0, f1, f2, f3, modo);
        v(x0, y1, u0, v1, c1, c2, f0, f1, f2, f3, modo);
        v(x1, y1, u1, v1, c1, c2, f0, f1, f2, f3, modo);
        v(x1, y0, u1, v0, c1, c2, f0, f1, f2, f3, modo);
        quadros++;
    }

    public static int comAlfa(int cor, float a) {
        return cor & 0xFFFFFF | (int) (Mat.limitar(a, 0, 1) * (cor >>> 24)) << 24;
    }

    /** Mistura duas cores. */
    public static int entre(int a, int c, float t) {
        int r = 0;
        for (int s = 0; s < 32; s += 8) r |= (int) ((a >>> s & 255) + ((c >>> s & 255) - (a >>> s & 255)) * t) << s;
        return r;
    }

    // ------------------------------------------------------------------ formas

    public void caixa(float x, float y, float l, float a, int cor) {
        int c = cor(cor);
        quadro(x, y, x + l, y + a, 0, 0, 0, 0, c, c, 0, 0, 0, 0, 0);
    }

    /** Degradê de cima para baixo. */
    public void degrade(float x, float y, float l, float a, int cima, int baixo) {
        if (b.remaining() < BYTES * 4) descarregar();
        int c = cor(cima), d = cor(baixo);
        v(x, y, 0, 0, c, c, 0, 0, 0, 0, 0);
        v(x, y + a, 0, 0, d, d, 0, 0, 0, 0, 0);
        v(x + l, y + a, 0, 0, d, d, 0, 0, 0, 0, 0);
        v(x + l, y, 0, 0, c, c, 0, 0, 0, 0, 0);
        quadros++;
    }

    /** Folha de papel com borda de tinta irregular. */
    public void papel(float x, float y, float l, float a, float raio, int fundo, int borda, float esp) {
        float hx = l / 2, hy = a / 2, m = 1.5f;
        quadro(x - m, y - m, x + l + m, y + a + m, -hx - m, -hy - m, hx + m, hy + m, cor(fundo), cor(borda), hx, hy, Math.min(raio, Math.min(hx, hy)), esp, 3);
    }

    /** Retângulo arredondado de contorno liso. */
    public void liso(float x, float y, float l, float a, float raio, int fundo, int borda, float esp) {
        float hx = l / 2, hy = a / 2, m = 1;
        quadro(x - m, y - m, x + l + m, y + a + m, -hx - m, -hy - m, hx + m, hy + m, cor(fundo), cor(borda), hx, hy, Math.min(raio, Math.min(hx, hy)), esp, 4);
    }

    public void circulo(float cx, float cy, float r, int fundo, int borda, float esp) {
        liso(cx - r, cy - r, r * 2, r * 2, r, fundo, borda, esp);
    }

    // ------------------------------------------------------------------ texto e ícones

    private static final float PASSO = 1.55f;

    /** Largura de um texto. {@code tam} é o tamanho da letra; a altura das maiúsculas é 0,7 dele. */
    public static float largura(String s, float tam) {
        float w = 0;
        for (int i = 0; i < s.length(); i++) w += Fonte.letra(s.charAt(i)).larg + PASSO;
        return s.isEmpty() ? 0 : (w - PASSO) * tam / 10;
    }

    private void letra(char ch, float x, float base, float e, int c, int c2, float corte, float borda, float ruido, float grao, float fracao) {
        Fonte.Letra l = Fonte.letra(ch);
        float x0 = x + l.x0 * e, x1 = x + l.x1 * e, u1 = l.u1;
        if (fracao < 1) {
            float corta = l.larg * fracao;
            u1 = l.u0 + (l.u1 - l.u0) * (corta - l.x0) / (l.x1 - l.x0);
            x1 = x + corta * e;
        }
        quadro(x0, base - l.y1 * e, x1, base - l.y0 * e, l.u0, l.v0, u1, l.v1, c, c2, corte, borda, ruido, grao, 1);
    }

    /** Escreve com o canto de cima das maiúsculas em (x, y). */
    public void texto(String s, float x, float y, float tam, int cor) {
        escrever(s, x, y, tam, cor, 0, 0.5f, 0, 0);
    }

    /** Texto com contorno, para ler por cima do mundo. */
    public void contornado(String s, float x, float y, float tam, int cor, int contorno) {
        escrever(s, x, y, tam, cor, contorno, 0.5f, 0.30f, 0);
    }

    private void escrever(String s, float x, float y, float tam, int cor, int cor2, float corte, float borda, float ruido) {
        float e = tam / 10, base = y + 7 * e;
        int c = cor(cor), c2 = cor(cor2);
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch != ' ') letra(ch, x, base, e, c, c2, corte, borda, ruido, 0.55f, 1);
            x += (Fonte.letra(ch).larg + PASSO) * e;
        }
    }

    public void centro(String s, float cx, float cy, float tam, int cor) {
        texto(s, cx - largura(s, tam) / 2, cy - tam * 0.35f, tam, cor);
    }

    public void centroContornado(String s, float cx, float cy, float tam, int cor, int contorno) {
        contornado(s, cx - largura(s, tam) / 2, cy - tam * 0.35f, tam, cor, contorno);
    }

    public void direita(String s, float x, float y, float tam, int cor) {
        texto(s, x - largura(s, tam), y, tam, cor);
    }

    /** Título grosso com jeito de letra talhada em madeira. */
    public void titulo(String s, float cx, float cy, float tam, int cor, int contorno) {
        float e = tam / 10, passo = PASSO + 0.75f, w = -passo;
        for (int i = 0; i < s.length(); i++) w += Fonte.letra(s.charAt(i)).larg + passo;
        float x = cx - w * e / 2, base = cy + 3.5f * e;
        int c = cor(cor), c2 = cor(contorno);
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (ch != ' ') letra(ch, x, base, e, c, c2, 0.325f, (contorno >>> 24) > 0 ? 0.20f : 0, 0.10f, 9f / tam, 1);
            x += (Fonte.letra(ch).larg + passo) * e;
        }
    }

    /** Corta com reticências o que não cabe. */
    public static String caber(String s, float tam, float l) {
        if (largura(s, tam) <= l) return s;
        int n = s.length();
        while (n > 1 && largura(s.substring(0, n) + "…", tam) > l) n--;
        return s.substring(0, n).stripTrailing() + "…";
    }

    /** Quebra o texto em linhas que cabem na largura. */
    public static List<String> linhas(String s, float tam, float l) {
        List<String> r = new ArrayList<>();
        for (String par : s.split("\n", -1)) {
            StringBuilder linha = new StringBuilder();
            for (String p : par.split(" ")) {
                String nova = linha.length() == 0 ? p : linha + " " + p;
                if (linha.length() > 0 && largura(nova, tam) > l) {
                    r.add(linha.toString());
                    linha.setLength(0);
                    linha.append(p);
                } else {
                    linha.setLength(0);
                    linha.append(nova);
                }
            }
            r.add(linha.toString());
        }
        return r;
    }

    /** Escreve em várias linhas e devolve a altura usada. */
    public float paragrafo(String s, float x, float y, float l, float tam, int cor) {
        float passo = tam * 1.32f, y0 = y;
        for (String linha : linhas(s, tam, l)) {
            texto(linha, x, y, tam, cor);
            y += passo;
        }
        return y - y0;
    }

    /** Ícone centrado. */
    public void icone(char c, float cx, float cy, float tam, int cor) {
        icone(c, cx, cy, tam, cor, 0, 1);
    }

    /** Ícone com contorno; {@code fracao} desenha só a parte esquerda. */
    public void icone(char c, float cx, float cy, float tam, int cor, int contorno, float fracao) {
        float e = tam / 10;
        letra(c, cx - tam / 2, cy + tam / 2, e, cor(cor), cor(contorno), 0.5f, (contorno >>> 24) > 0 ? 0.30f : 0, 0, 0, fracao);
    }

    /** Ilustração com o canto de baixo à esquerda em (x, base). */
    public void gravura(char c, float x, float base, float unidade, int cor, boolean espelhada) {
        Fonte.Letra l = Fonte.letra(c);
        float x0 = l.x0 * unidade, x1 = l.x1 * unidade;
        if (espelhada) {
            x0 = (l.larg - l.x0) * unidade;
            x1 = (l.larg - l.x1) * unidade;
        }
        int k = cor(cor);
        quadro(x + x0, base - l.y1 * unidade, x + x1, base - l.y0 * unidade, l.u0, l.v0, l.u1, l.v1, k, k, 0.5f, 0, 0.05f, 0.5f, 1);
    }

    // ------------------------------------------------------------------ itens

    private static final float CEL = 1f / Itens3D.LADO, MEIO = 0.5f / (Itens3D.CELULA * Itens3D.LADO);

    public void item(Item i, float x, float y, float t, float opaco) {
        float u = i.id % Itens3D.LADO * CEL, w = i.id / Itens3D.LADO * CEL;
        int c = cor((int) (255 * opaco) << 24 | 0xFFFFFF);
        // A imagem dos ícones foi pintada de baixo para cima.
        quadro(x, y, x + t, y + t, u + MEIO, w + CEL - MEIO, u + CEL - MEIO, w + MEIO, c, c, 0, 0, 0, 0, 2);
    }

    /** Item com a quantidade e a barra de desgaste. */
    public void pilha(Pilha p, float x, float y, float t) {
        if (p == null) return;
        item(p.item, x, y, t, 1);
        if (p.item.durabilidade > 0 && p.desgaste > 0) {
            float q = 1 - (float) p.desgaste / p.item.durabilidade;
            caixa(x + t * 0.08f, y + t * 0.90f, t * 0.84f, t * 0.09f, TINTA);
            caixa(x + t * 0.08f, y + t * 0.90f, t * 0.84f * q, t * 0.06f, q > 0.5f ? 0xFF5BB04A : q > 0.22f ? IPE : URUCUM);
        }
        if (p.qtd > 1) {
            String s = Integer.toString(p.qtd);
            float tam = t * 0.44f;
            contornado(s, x + t * 1.02f - largura(s, tam), y + t * 0.70f, tam, 0xFFFFFFFF, TINTA);
        }
    }
}
