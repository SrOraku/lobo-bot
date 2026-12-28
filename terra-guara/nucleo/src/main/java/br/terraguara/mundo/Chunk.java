package br.terraguara.mundo;

import br.terraguara.bloco.Blocos;
import br.terraguara.render.SecaoMalha;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Coluna de 16 x 128 x 16 blocos. O índice de uma posição é (y << 8 | z << 4 | x). */
public final class Chunk {
    public static final int ALTURA = 128, SECOES = ALTURA / 16;

    public final int cx, cz;
    public final short[] blocos = new short[256 * ALTURA];
    /** 4 bits altos: luz do céu; 4 bits baixos: luz de blocos. */
    public final byte[] luz = new byte[256 * ALTURA];
    public final byte[] bioma = new byte[256];
    public final int[] corCapim = new int[256], corAgua = new int[256];
    /** Quantos blocos diferentes de ar há em cada seção e quantos deles recebem ticks aleatórios. */
    public final short[] cheios = new short[SECOES], vivos = new short[SECOES];
    /** Altura do bloco mais alto de cada coluna que segura a luz do céu (0 se não houver). */
    public final byte[] topo = new byte[256];

    /** Mudou em relação ao que o gerador produz, então precisa ir para o disco. */
    public boolean modificado;
    /** Os animais iniciais já foram colocados. */
    public boolean povoado;
    public final Map<Integer, EntidadeBloco> entidadesBloco = new HashMap<>();
    /** Preenchidos pelo gerador ou pelo disco e consumidos quando o chunk entra no mundo. */
    public List<Nascimento> nascimentos = new ArrayList<>();
    public byte[] entidadesSalvas;
    public List<int[]> ticksPendentes = new ArrayList<>();

    public final SecaoMalha[] malhas = new SecaoMalha[SECOES];
    /** Contagem de vizinhos (dos 8) já carregados: só desenhamos com todos presentes. */
    public int vizinhos;

    /** Criatura que nasce junto com o chunk. */
    public record Nascimento(String tipo, double x, double y, double z) {}

    public Chunk(int cx, int cz) {
        this.cx = cx;
        this.cz = cz;
        for (int i = 0; i < SECOES; i++) malhas[i] = new SecaoMalha();
    }

    public static int indice(int x, int y, int z) {
        return y << 8 | (z & 15) << 4 | x & 15;
    }

    public int estado(int x, int y, int z) {
        return blocos[y << 8 | (z & 15) << 4 | x & 15] & 0xFFFF;
    }

    /** Escreve sem avisar ninguém: só para o gerador e o carregamento. */
    public void escrever(int x, int y, int z, int estado) {
        blocos[y << 8 | (z & 15) << 4 | x & 15] = (short) estado;
    }

    /** Refaz as contagens por seção e o topo de cada coluna. */
    public void recontar() {
        for (int s = 0; s < SECOES; s++) {
            int n = 0, v = 0;
            for (int i = s << 12, fim = i + 4096; i < fim; i++) {
                int id = blocos[i] & 255;
                if (id == 0) continue;
                n++;
                if (Blocos.de(id).tickAleatorio) v++;
            }
            cheios[s] = (short) n;
            vivos[s] = (short) v;
        }
        for (int c = 0; c < 256; c++) recalcularTopo(c, ALTURA - 1);
    }

    void recalcularTopo(int coluna, int deY) {
        int y = deY;
        while (y > 0 && Blocos.OPACIDADE[blocos[y << 8 | coluna] & 255] == 0) y--;
        topo[coluna] = (byte) y;
    }

    public int topoEm(int x, int z) {
        return topo[(z & 15) << 4 | x & 15];
    }

    public Bioma biomaEm(int x, int z) {
        return Bioma.TODOS[bioma[(z & 15) << 4 | x & 15]];
    }
}
