package br.terraguara.mundo;

/** Qualquer coisa que saiba dizer qual estado de bloco há em uma posição. */
public interface LeitorBlocos {
    int estado(int x, int y, int z);
}
