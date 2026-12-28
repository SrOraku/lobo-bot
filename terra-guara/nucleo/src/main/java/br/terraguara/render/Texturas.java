package br.terraguara.render;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Lista de todas as texturas de blocos e a camada de cada uma na textura em pilha. */
public final class Texturas {
    /** As quatro primeiras camadas são os quadros do fogo e a quinta é o magma: o sombreador conta com isso. */
    static final int FOGO = 0, LAVA = 4;
    static final int FASES_DE_QUEBRA = 8;

    private static final List<String> NOMES = new ArrayList<>();
    private static final Map<String, Integer> CAMADA = new HashMap<>();
    /** Camada de cada face de cada id de bloco, sem considerar a variação. */
    static final short[][] FACES = new short[256][];

    private Texturas() {}

    static {
        for (int i = 0; i < 4; i++) camadaOuNova("fogo" + i);
        camadaOuNova("lava");
        for (int id = 0; id < 256; id++) {
            FACES[id] = new short[6];
            if (id == Blocos.AR || id == Blocos.FOGUEIRA || !Blocos.existe(id)) continue;
            Bloco b = Blocos.de(id);
            for (int f = 0; f < 6; f++) FACES[id][f] = (short) camadaOuNova(b.texVariacao == null ? b.tex[f] : b.texVariacao[0]);
            if (b.texVariacao != null) for (String t : b.texVariacao) camadaOuNova(t);
        }
        for (String s : new String[] {"porta_cima", "forno_frente", "forno_frente_aceso", "bau_frente", "inversor_apagado"}) camadaOuNova(s);
        for (int i = 0; i < FASES_DE_QUEBRA; i++) camadaOuNova("quebra" + i);
    }

    private static int camadaOuNova(String nome) {
        Integer c = CAMADA.get(nome);
        if (c != null) return c;
        NOMES.add(nome);
        CAMADA.put(nome, NOMES.size() - 1);
        return NOMES.size() - 1;
    }

    static int camada(String nome) {
        Integer c = CAMADA.get(nome);
        if (c == null) throw new IllegalArgumentException("Textura desconhecida: " + nome);
        return c;
    }

    public static List<String> nomes() {
        return NOMES;
    }

    public static int[] pintar(String nome) {
        return DesenhoBlocos.pintar(nome).p;
    }
}
