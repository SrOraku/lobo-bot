package br.terraguara.mundo;

/** Produz chunks a partir da semente. Precisa ser seguro para várias threads: não guarda estado entre chamadas. */
public interface Gerador {
    Chunk gerar(int cx, int cz);

    /** Lugar inicial (x, y, z) para um jogador novo. */
    int[] pontoInicial();

    Bioma biomaEm(int x, int z);
}
