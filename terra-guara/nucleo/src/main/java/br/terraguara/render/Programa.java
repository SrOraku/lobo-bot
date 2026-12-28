package br.terraguara.render;

import java.util.HashMap;
import java.util.Map;

/** Par de sombreadores ligado, com os endereços das variáveis guardados pelo nome. */
public final class Programa {
    private final Gl gl;
    final int id;
    private final Map<String, Integer> locais = new HashMap<>();

    /** {@code opcoes}: nomes separados por espaço que viram #define nos dois sombreadores. */
    public Programa(Gl gl, String nome, String vertice, String fragmento, String opcoes) {
        this.gl = gl;
        StringBuilder d = new StringBuilder();
        for (String o : opcoes.split(" ")) if (!o.isEmpty()) d.append("#define ").append(o).append(" 1\n");
        int v = compilar(nome, Gl.VERTEX_SHADER, gl.cabecalho(false) + d + vertice);
        int f = compilar(nome, Gl.FRAGMENT_SHADER, gl.cabecalho(true) + d + fragmento);
        id = gl.createProgram();
        gl.attachShader(id, v);
        gl.attachShader(id, f);
        String erro = gl.linkProgram(id);
        if (erro != null) throw new IllegalStateException("Ligação de " + nome + ": " + erro);
        gl.deleteShader(v);
        gl.deleteShader(f);
    }

    private int compilar(String nome, int tipo, String fonte) {
        int s = gl.createShader(tipo);
        gl.shaderSource(s, fonte);
        String erro = gl.compileShader(s);
        if (erro != null) throw new IllegalStateException("Sombreador " + nome + (tipo == Gl.VERTEX_SHADER ? ".vertice: " : ".fragmento: ") + erro);
        return s;
    }

    public Programa usar() {
        gl.useProgram(id);
        return this;
    }

    int local(String nome) {
        Integer l = locais.get(nome);
        if (l == null) {
            l = gl.getUniformLocation(id, nome);
            locais.put(nome, l);
        }
        return l;
    }

    public void i(String nome, int v) {
        gl.uniform1i(local(nome), v);
    }

    public void f(String nome, float v) {
        gl.uniform1f(local(nome), v);
    }

    public void f(String nome, float a, float b) {
        gl.uniform2f(local(nome), a, b);
    }

    public void f(String nome, float a, float b, float c) {
        gl.uniform3f(local(nome), a, b, c);
    }

    public void f(String nome, float a, float b, float c, float d) {
        gl.uniform4f(local(nome), a, b, c, d);
    }

    public void f3(String nome, float[] v) {
        gl.uniform3f(local(nome), v[0], v[1], v[2]);
    }

    public void vetores(String nome, int qtd, float[] v) {
        gl.uniform4fv(local(nome), qtd, v);
    }

    public void matriz(String nome, float[] m) {
        gl.uniformMatrix4fv(local(nome), 1, m);
    }

    void matrizes(String nome, int qtd, float[] m) {
        gl.uniformMatrix4fv(local(nome), qtd, m);
    }
}
