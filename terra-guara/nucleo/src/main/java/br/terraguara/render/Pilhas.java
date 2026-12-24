package br.terraguara.render;

import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Camada;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;

/** As duas texturas em camadas na placa de vídeo: uma para os blocos, outra para itens, peles e partículas. */
final class Pilhas {
    private static final List<String> COISAS = new ArrayList<>();
    private static final Map<String, Integer> CAMADA = new HashMap<>();
    private static final Map<String, Quadro> DESENHOS = new HashMap<>();
    private static byte[][] prontosBlocos, prontosCoisas;

    int blocos, coisas;

    static {
        for (String s : DesenhoItens.PELES) nova("pele_" + s, DesenhoItens.pele(s));
        for (String s : DesenhoItens.PARTICULAS) nova("p_" + s, DesenhoItens.particula(s));
        nova("vara_na_mao", DesenhoItens.pintar("vara_na_mao"));
        for (Item i : Itens.TODOS) {
            Quadro q = i.ehBloco() && !DesenhoItens.temDesenho(i.chave) ? null : DesenhoItens.pintar(i.chave);
            if (q != null) nova(i.chave, q);
            else if (!i.ehBloco()) throw new IllegalStateException("Item sem desenho: " + i.chave);
        }
    }

    private static void nova(String nome, Quadro q) {
        CAMADA.put(nome, COISAS.size());
        COISAS.add(nome);
        DESENHOS.put(nome, q);
    }

    static int camada(String nome) {
        Integer c = CAMADA.get(nome);
        if (c == null) throw new IllegalArgumentException("Desenho desconhecido: " + nome);
        return c;
    }

    static boolean tem(String nome) {
        return CAMADA.containsKey(nome);
    }

    static int[] desenho(String nome) {
        return DESENHOS.get(nome).p;
    }

    static List<String> nomes() {
        return COISAS;
    }

    /** Pinta tudo fora da thread de desenho, para a tela de abertura não travar. */
    static synchronized void adiantar() {
        if (prontosBlocos != null) return;
        Set<String> recortadas = new HashSet<>();
        for (int id = 1; id < 256; id++) {
            if (!Blocos.existe(id) || Blocos.de(id).camada == Camada.SOLIDA) continue;
            for (int v = 0; v < 8; v++) for (int f = 0; f < 6; f++) recortadas.add(Blocos.de(id).textura(f, v));
        }
        for (int i = 0; i < 4; i++) recortadas.add("fogo" + i);
        for (int i = 0; i < Texturas.FASES_DE_QUEBRA; i++) recortadas.add("quebra" + i);
        recortadas.add("porta_cima");
        recortadas.add("inversor_apagado");
        List<int[]> a = new ArrayList<>(), b = new ArrayList<>();
        List<Boolean> ra = new ArrayList<>(), rb = new ArrayList<>();
        for (String n : Texturas.nomes()) {
            a.add(Texturas.pintar(n));
            ra.add(recortadas.contains(n));
        }
        for (String n : COISAS) {
            b.add(DESENHOS.get(n).p);
            rb.add(!n.equals("p_sombra") && !n.equals("p_riscos"));
        }
        prontosCoisas = niveis(b, rb);
        prontosBlocos = niveis(a, ra);
    }

    /** Todas as camadas em cada nível de redução. */
    private static byte[][] niveis(List<int[]> desenhos, List<Boolean> recorte) {
        byte[][] saida = new byte[6][];
        for (int n = 0; n < 6; n++) saida[n] = new byte[desenhos.size() * (32 >> n) * (32 >> n) * 4];
        IntStream.range(0, desenhos.size()).parallel().forEach(c -> camada(saida, c, desenhos.get(c), recorte.get(c)));
        return saida;
    }

    private static void camada(byte[][] saida, int c, int[] d, boolean recorte) {
        float[] atual = new float[32 * 32 * 4];
        float cheio = 0;
        for (int i = 0; i < d.length; i++) {
            atual[i * 4] = d[i] >> 16 & 255;
            atual[i * 4 + 1] = d[i] >> 8 & 255;
            atual[i * 4 + 2] = d[i] & 255;
            atual[i * 4 + 3] = d[i] >>> 24;
            if (d[i] >>> 24 > 127) cheio++;
        }
        cheio /= d.length;
        int lado = 32;
        for (int n = 0; n < 6; n++) {
            float ganho = 1;
            if (recorte && n > 0 && cheio > 0) ganho = ganhoPara(atual, cheio);
            int base = c * lado * lado * 4;
            for (int i = 0; i < lado * lado; i++) {
                for (int k = 0; k < 3; k++) saida[n][base + i * 4 + k] = (byte) Math.round(atual[i * 4 + k]);
                saida[n][base + i * 4 + 3] = (byte) Math.min(255, Math.round(atual[i * 4 + 3] * ganho));
            }
            if (recorte) espalhar(saida[n], base, lado);
            if (lado == 1) break;
            atual = reduzir(atual, lado, recorte);
            lado >>= 1;
        }
    }

    /** Reduz à metade. Nos recortes a cor é pesada pela transparência, para as bordas não escurecerem. */
    private static float[] reduzir(float[] v, int lado, boolean recorte) {
        int m = lado / 2;
        float[] r = new float[m * m * 4];
        for (int y = 0; y < m; y++) {
            for (int x = 0; x < m; x++) {
                float sr = 0, sg = 0, sb = 0, sa = 0, peso = 0;
                for (int k = 0; k < 4; k++) {
                    int i = ((y * 2 + (k >> 1)) * lado + x * 2 + (k & 1)) * 4;
                    float p = recorte ? v[i + 3] + 0.01f : 1;
                    sr += v[i] * p;
                    sg += v[i + 1] * p;
                    sb += v[i + 2] * p;
                    sa += v[i + 3];
                    peso += p;
                }
                int j = (y * m + x) * 4;
                r[j] = sr / peso;
                r[j + 1] = sg / peso;
                r[j + 2] = sb / peso;
                r[j + 3] = sa / 4;
            }
        }
        return r;
    }

    /** Quanto multiplicar a transparência para a mesma fração de pontos passar no corte. */
    private static float ganhoPara(float[] v, float cheio) {
        float a = 1, b = 4;
        for (int k = 0; k < 8; k++) {
            float m = (a + b) / 2, n = 0;
            for (int i = 3; i < v.length; i += 4) if (v[i] * m > 127) n++;
            if (n / (v.length / 4f) < cheio) a = m;
            else b = m;
        }
        return a;
    }

    /** Dá aos pontos transparentes a cor dos vizinhos, sem mudar a transparência. */
    private static void espalhar(byte[] v, int base, int lado) {
        boolean[] tem = new boolean[lado * lado];
        int falta = 0;
        for (int i = 0; i < tem.length; i++) if (!(tem[i] = v[base + i * 4 + 3] != 0)) falta++;
        if (falta == tem.length) return;
        for (int volta = 0; volta < 6 && falta > 0; volta++) {
            boolean[] antes = tem.clone();
            for (int y = 0; y < lado; y++) {
                for (int x = 0; x < lado; x++) {
                    int i = y * lado + x;
                    if (antes[i]) continue;
                    int r = 0, g = 0, b = 0, n = 0;
                    for (int k = 0; k < 4; k++) {
                        int j = (y + (k == 0 ? 1 : k == 1 ? -1 : 0) + lado) % lado * lado + (x + (k == 2 ? 1 : k == 3 ? -1 : 0) + lado) % lado;
                        if (!antes[j]) continue;
                        r += v[base + j * 4] & 255;
                        g += v[base + j * 4 + 1] & 255;
                        b += v[base + j * 4 + 2] & 255;
                        n++;
                    }
                    if (n == 0) continue;
                    v[base + i * 4] = (byte) (r / n);
                    v[base + i * 4 + 1] = (byte) (g / n);
                    v[base + i * 4 + 2] = (byte) (b / n);
                    tem[i] = true;
                    falta--;
                }
            }
        }
    }

    void iniciar(Gl gl) {
        adiantar();
        blocos = enviar(gl, prontosBlocos, Texturas.nomes().size());
        coisas = enviar(gl, prontosCoisas, COISAS.size());
    }

    private static int enviar(Gl gl, byte[][] niveis, int camadas) {
        int t = gl.genTexture();
        gl.bindTexture(Gl.TEXTURE_2D_ARRAY, t);
        for (int n = 0; n < 6; n++) {
            ByteBuffer b = ByteBuffer.allocateDirect(niveis[n].length).order(ByteOrder.nativeOrder());
            b.put(niveis[n]).flip();
            gl.texImage3D(Gl.TEXTURE_2D_ARRAY, n, Gl.RGBA8, 32 >> n, 32 >> n, camadas, Gl.RGBA, Gl.UBYTE, b);
        }
        gl.texParameteri(Gl.TEXTURE_2D_ARRAY, Gl.TEXTURE_MAX_LEVEL, 5);
        gl.texParameteri(Gl.TEXTURE_2D_ARRAY, Gl.TEXTURE_MIN_FILTER, Gl.NEAREST_MIPMAP_LINEAR);
        gl.texParameteri(Gl.TEXTURE_2D_ARRAY, Gl.TEXTURE_MAG_FILTER, Gl.NEAREST);
        gl.texParameteri(Gl.TEXTURE_2D_ARRAY, Gl.TEXTURE_WRAP_S, Gl.REPEAT);
        gl.texParameteri(Gl.TEXTURE_2D_ARRAY, Gl.TEXTURE_WRAP_T, Gl.REPEAT);
        return t;
    }
}
