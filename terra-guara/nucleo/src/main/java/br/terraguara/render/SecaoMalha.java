package br.terraguara.render;

/** Malha de uma seção de 16x16x16 blocos na placa de vídeo. */
public final class SecaoMalha {
    static final long TUDO = (1L << 36) - 1;

    /** Os blocos mudaram e a malha precisa ser refeita. */
    public boolean suja = true;
    /** O chunk saiu da memória: liberar os recursos. */
    public boolean descartar;

    /** Está sendo montada em outra thread. */
    boolean emObra;
    /** Já foi montada pelo menos uma vez. */
    boolean pronta;
    int vao, vbo, bytes;
    /** Quantidade de quadriláteros opacos, recortados e de água, nesta ordem dentro do buffer. */
    int solidos, recortes, aguas;
    long passagens = TUDO;
    /** Aparição gradual, de 0 a 1. */
    float surge;
    /** Marca da última varredura de visibilidade e dados dela. */
    int vista;
    int cx, s, cz;
}
