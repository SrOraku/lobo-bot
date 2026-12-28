package br.terraguara.bloco;

import br.terraguara.item.Ferramenta;

/**
 * Definição de um tipo de bloco. No mundo, cada posição guarda um "estado" de 16 bits:
 * os 8 bits baixos são o {@link #id} e os 8 altos são a variação (direção, nível, crescimento...).
 */
public final class Bloco {
    public final int id;
    public final String chave;
    public String nome;

    public Forma forma = Forma.CUBO;
    public Material material = Material.PEDRA;
    public Camada camada = Camada.SOLIDA;
    /** Esconde completamente a face do vizinho encostado. */
    public boolean opaco = true;
    public boolean solido = true;
    /** Pode ser trocado por outro bloco ao construir (capim, água...). */
    public boolean substituivel;
    /** Bloco que existe dentro da água (alga, coral). */
    public boolean encharcado;
    public boolean gravidade;
    public boolean tickAleatorio;
    /** Precisa de chão firme (ou solo próprio) embaixo. */
    public boolean precisaApoio;
    public boolean interativo;
    public boolean escalavel;
    public boolean inflamavel;
    /** 0 = deixa a luz passar inteira; 15 = bloqueia tudo. */
    public int opacidade = 15;
    public int emissao;
    /** Tempo-base de quebra em segundos com a mão; negativo = inquebrável. */
    public float dureza = 1f;
    public float resistencia = 1f;
    public Ferramenta ferramenta = Ferramenta.NENHUMA;
    /** Nível mínimo de ferramenta para o bloco soltar o item (0 = qualquer coisa, até a mão). */
    public int nivel;
    /** 0 sem tinta, 1 cor do capim do bioma, 2 cor das folhas do bioma, 3 cor da água. */
    public int tinta;
    /** 0 parado, 1 planta balança pela ponta, 2 folhagem balança inteira. */
    public int balanco;

    /** Texturas por face (-x, +x, -y, +y, -z, +z). */
    public final String[] tex = new String[6];
    /** Texturas alternativas escolhidas pela variação (culturas, chita, pinturas...). */
    public String[] texVariacao;

    Bloco(int id, String chave, String nome) {
        this.id = id;
        this.chave = chave;
        this.nome = nome;
        java.util.Arrays.fill(tex, chave);
    }

    Bloco tex(String todas) {
        java.util.Arrays.fill(tex, todas);
        return this;
    }

    Bloco tex(String cima, String lado, String baixo) {
        tex[0] = tex[1] = tex[4] = tex[5] = lado;
        tex[2] = baixo;
        tex[3] = cima;
        return this;
    }

    Bloco variacoes(String... nomes) {
        texVariacao = nomes;
        return this;
    }

    Bloco material(Material m) {
        material = m;
        return this;
    }

    Bloco forma(Forma f) {
        forma = f;
        if (f != Forma.CUBO) {
            opaco = false;
            opacidade = 0;
        }
        return this;
    }

    Bloco camada(Camada c) {
        camada = c;
        if (c != Camada.SOLIDA) opaco = false;
        return this;
    }

    /** Dureza, ferramenta certa e nível mínimo dela para soltar o item. */
    Bloco dureza(float segundos, Ferramenta f, int nivelMinimo) {
        dureza = segundos;
        resistencia = segundos;
        ferramenta = f;
        nivel = nivelMinimo;
        return this;
    }

    Bloco resistencia(float r) {
        resistencia = r;
        return this;
    }

    Bloco luz(int nivelDeLuz) {
        emissao = nivelDeLuz;
        return this;
    }

    Bloco opacidade(int o) {
        opacidade = o;
        return this;
    }

    Bloco tinta(int t) {
        tinta = t;
        return this;
    }

    Bloco balanco(int b) {
        balanco = b;
        return this;
    }

    Bloco cai() {
        gravidade = true;
        return this;
    }

    Bloco cresce() {
        tickAleatorio = true;
        return this;
    }

    Bloco atravessavel() {
        solido = false;
        return this;
    }

    Bloco trocavel() {
        substituivel = true;
        return this;
    }

    Bloco apoiado() {
        precisaApoio = true;
        return this;
    }

    Bloco usa() {
        interativo = true;
        return this;
    }

    Bloco escala() {
        escalavel = true;
        return this;
    }

    Bloco molhado() {
        encharcado = true;
        opacidade = 1;
        return this;
    }

    Bloco queima() {
        inflamavel = true;
        return this;
    }

    /** Textura de uma face levando em conta a variação. */
    public String textura(int face, int variacao) {
        if (texVariacao == null) return tex[face];
        return texVariacao[Math.min(variacao, texVariacao.length - 1)];
    }
}
