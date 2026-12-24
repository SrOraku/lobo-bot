package br.terraguara.item;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Receitas da bancada (com e sem formato) e do forno. */
public final class Receitas {
    private Receitas() {}

    /** Um ingrediente aceita qualquer item da lista. */
    public static final class Ingrediente {
        public final Item[] opcoes;

        Ingrediente(Item... opcoes) {
            this.opcoes = opcoes;
        }

        public boolean aceita(Item item) {
            for (Item o : opcoes) if (o == item) return true;
            return false;
        }
    }

    public static final class Receita {
        public final Item resultado;
        public final int qtd;
        /** Largura e altura; zero quando a posição não importa. */
        public final int largura, altura;
        /** Ingredientes em ordem de leitura; null = espaço vazio. */
        public final Ingrediente[] itens;

        Receita(Item resultado, int qtd, int largura, int altura, Ingrediente[] itens) {
            this.resultado = resultado;
            this.qtd = qtd;
            this.largura = largura;
            this.altura = altura;
            this.itens = itens;
        }

        public boolean semFormato() {
            return largura == 0;
        }

        /** Cabe na grade 2x2 que o jogador carrega sempre. */
        public boolean cabeNaMao() {
            return semFormato() ? itens.length <= 4 : largura <= 2 && altura <= 2;
        }

        boolean confere(Pilha[] grade, int lado) {
            return semFormato() ? confereSolta(grade) : confereForma(grade, lado, false) || confereForma(grade, lado, true);
        }

        private boolean confereSolta(Pilha[] grade) {
            boolean[] usado = new boolean[itens.length];
            int achados = 0;
            for (Pilha p : grade) {
                if (p == null) continue;
                int qual = -1;
                for (int i = 0; i < itens.length && qual < 0; i++) if (!usado[i] && itens[i].aceita(p.item)) qual = i;
                if (qual < 0) return false;
                usado[qual] = true;
                achados++;
            }
            return achados == itens.length;
        }

        private boolean confereForma(Pilha[] grade, int lado, boolean espelhada) {
            for (int oy = 0; oy + altura <= lado; oy++) {
                for (int ox = 0; ox + largura <= lado; ox++) {
                    if (confereEm(grade, lado, ox, oy, espelhada)) return true;
                }
            }
            return false;
        }

        private boolean confereEm(Pilha[] grade, int lado, int ox, int oy, boolean espelhada) {
            for (int y = 0; y < lado; y++) {
                for (int x = 0; x < lado; x++) {
                    int rx = x - ox, ry = y - oy;
                    Ingrediente quer = null;
                    if (rx >= 0 && ry >= 0 && rx < largura && ry < altura) quer = itens[ry * largura + (espelhada ? largura - 1 - rx : rx)];
                    Pilha tem = grade[y * lado + x];
                    if (quer == null ? tem != null : tem == null || !quer.aceita(tem.item)) return false;
                }
            }
            return true;
        }
    }

    public static final class Assado {
        public final Item entrada, saida;

        Assado(Item entrada, Item saida) {
            this.entrada = entrada;
            this.saida = saida;
        }
    }

    public static final List<Receita> TODAS = new ArrayList<>();
    public static final List<Assado> ASSADOS = new ArrayList<>();
    private static final Map<Item, Item> FORNO = new HashMap<>();

    private static Ingrediente ing(String chaves) {
        if (chaves.equals("#tabua")) chaves = "tabua_ipe|tabua_jatoba|tabua_araucaria|tabua_buriti";
        if (chaves.equals("#tronco")) chaves = "tronco_ipe|tronco_jatoba|tronco_araucaria|tronco_buriti";
        if (chaves.equals("#chita")) chaves = "chita0|chita1|chita2|chita3|chita4|chita5|chita6|chita7";
        if (chaves.equals("#pedra")) chaves = "pedra_bruta|basalto|pedra_encantada";
        String[] partes = chaves.split("\\|");
        Item[] itens = new Item[partes.length];
        for (int i = 0; i < partes.length; i++) itens[i] = item(partes[i]);
        return new Ingrediente(itens);
    }

    private static Item item(String chave) {
        Item i = Itens.porChave(chave);
        if (i == null) throw new IllegalStateException("Receita com item desconhecido: " + chave);
        return i;
    }

    /** Receita com formato. As linhas usam uma letra por espaço ('.' = vazio) e os pares explicam cada letra. */
    private static void forma(String resultado, int qtd, String linhas, String... pares) {
        String[] l = linhas.split("/");
        int larg = l[0].length(), alt = l.length;
        Map<Character, Ingrediente> mapa = new HashMap<>();
        for (int i = 0; i < pares.length; i += 2) mapa.put(pares[i].charAt(0), ing(pares[i + 1]));
        Ingrediente[] itens = new Ingrediente[larg * alt];
        for (int y = 0; y < alt; y++) {
            for (int x = 0; x < larg; x++) {
                char c = l[y].charAt(x);
                if (c == '.') continue;
                itens[y * larg + x] = mapa.get(c);
                if (itens[y * larg + x] == null) throw new IllegalStateException("Letra sem ingrediente em " + resultado);
            }
        }
        TODAS.add(new Receita(item(resultado), qtd, larg, alt, itens));
    }

    private static void solta(String resultado, int qtd, String... ingredientes) {
        Ingrediente[] itens = new Ingrediente[ingredientes.length];
        for (int i = 0; i < itens.length; i++) itens[i] = ing(ingredientes[i]);
        TODAS.add(new Receita(item(resultado), qtd, 0, 0, itens));
    }

    private static void assar(String entrada, String saida) {
        Item e = item(entrada), s = item(saida);
        FORNO.put(e, s);
        ASSADOS.add(new Assado(e, s));
    }

    static {
        for (String m : new String[] {"ipe", "jatoba", "araucaria", "buriti"}) solta("tabua_" + m, 4, "tronco_" + m);
        forma("graveto", 4, "T/T", "T", "#tabua");
        forma("bancada", 1, "TT/TT", "T", "#tabua");
        forma("tocha", 4, "C/G", "C", "carvao", "G", "graveto");
        forma("bau", 1, "TTT/T.T/TTT", "T", "#tabua");
        forma("forno", 1, "PPP/P.P/PPP", "P", "#pedra");
        forma("escada_de_mao", 4, "G.G/GGG/G.G", "G", "graveto");
        forma("corda", 4, "F/F/F", "F", "fibra");
        forma("cerca", 4, "TGT/TGT", "T", "#tabua", "G", "graveto");
        forma("porta", 2, "TT/TT/TT", "T", "#tabua");
        forma("alcapao", 2, "TTT/TTT", "T", "#tabua");

        String[] material = {"#tabua", "#pedra", "lingote_ferro", "topazio"};
        for (int n = 0; n < 4; n++) {
            String nivel = Itens.NIVEIS[n];
            forma("picareta_" + nivel, 1, "MMM/.G./.G.", "M", material[n], "G", "graveto");
            forma("machado_" + nivel, 1, "MM/MG/.G", "M", material[n], "G", "graveto");
            forma("pa_" + nivel, 1, "M/G/G", "M", material[n], "G", "graveto");
            forma("enxada_" + nivel, 1, "MM/.G/.G", "M", material[n], "G", "graveto");
            forma("facao_" + nivel, 1, "M/M/G", "M", material[n], "G", "graveto");
        }
        forma("arco", 1, ".GF/G.F/.GF", "G", "graveto", "F", "fibra");
        forma("flecha", 6, "S/G/P", "S", "silex", "G", "graveto", "P", "pena|pena_arara");
        forma("vara_pesca", 1, "..G/.GF/G.F", "G", "graveto", "F", "fibra");
        solta("binga", 1, "lingote_ferro", "silex");
        forma("balde", 1, "L.L/.L.", "L", "lingote_ferro");
        forma("bussola", 1, ".C./CLC/.C.", "C", "lingote_cobre", "L", "lingote_ferro");
        forma("canoa", 1, "T.T/TTT", "T", "#tabua");
        forma("sela", 1, "CCC/C.C/L.L", "C", "couro", "L", "lingote_ferro");
        forma("berrante", 1, "O./OC", "O", "osso", "C", "couro");
        forma("asa_arara", 1, "PGP/PCP/G.G", "P", "pena_arara", "G", "graveto", "C", "#chita");
        forma("rojao", 3, "C/P/G", "C", "#chita", "P", "polvora", "G", "graveto");
        forma("muiraquita", 1, ".A./ATA/.A.", "A", "lasca_ametista", "T", "topazio");
        solta("adubo", 3, "osso");
        solta("polvora", 2, "carvao", "silex", "adubo");

        String[] couro = {"couro", "lingote_ferro", "topazio"};
        String[] nomeCouro = {"couro", "ferro", "topazio"};
        for (int m = 0; m < 3; m++) {
            forma("chapeu_" + nomeCouro[m], 1, "MMM/M.M", "M", couro[m]);
            forma("gibao_" + nomeCouro[m], 1, "M.M/MMM/MMM", "M", couro[m]);
            forma("perneira_" + nomeCouro[m], 1, "MMM/M.M/M.M", "M", couro[m]);
            forma("bota_" + nomeCouro[m], 1, "M.M/M.M", "M", couro[m]);
        }

        // Construção
        forma("pedra_lavrada", 4, "PP/PP", "P", "pedra");
        forma("arenito", 2, "AA/AA", "A", "areia|areia_branca");
        forma("tijolo", 1, "TT/TT", "T", "tijolo_item");
        forma("argila", 1, "BB/BB", "B", "barro");
        forma("telha", 4, "T.T/.T.", "T", "tijolo_item");
        forma("cobogo", 4, "T.T/.T./T.T", "T", "tijolo_item");
        forma("parede_caiada", 4, "QQ/QQ", "Q", "quartzito");
        forma("calcada", 4, "BQ/QB", "B", "basalto", "Q", "quartzito|parede_caiada");
        forma("azulejo", 4, ".C./CAC/.C.", "C", "parede_caiada", "A", "lasca_ametista");
        forma("palha", 2, "FF/FF", "F", "folha_buriti");
        solta("pedra_musgo", 1, "pedra_bruta", "cipo");
        forma("ametista", 1, "AA/AA", "A", "lasca_ametista");
        forma("chita6", 1, "FF/FF", "F", "fibra");
        String[][] tinturas = {{"0", "caliandra"}, {"1", "sempre_viva"}, {"2", "lasca_ametista"}, {"3", "samambaia"},
            {"4", "bromelia"}, {"5", "quaresmeira"}, {"7", "carvao"}};
        for (String[] t : tinturas) solta("chita" + t[0], 1, "chita6", t[1]);
        forma("bandeirinha", 6, "FFF/C.C", "F", "fibra", "C", "#chita");
        forma("rede", 1, "F.F/CCC", "F", "fibra", "C", "#chita");
        String[] madeiras = {"ipe", "jatoba", "araucaria", "buriti"};
        String[] pedras = {"pedra", "tijolo", "pedra_lavrada", "telha"};
        for (int m = 0; m < 4; m++) {
            forma("laje_madeira" + m, 6, "MMM", "M", "tabua_" + madeiras[m]);
            forma("escada_madeira" + m, 6, "M../MM./MMM", "M", "tabua_" + madeiras[m]);
            forma("laje_pedra" + m, 6, "MMM", "M", pedras[m]);
            forma("escada_pedra" + m, 6, "M../MM./MMM", "M", pedras[m]);
        }
        String[][] blocos = {{"bloco_carvao", "carvao"}, {"bloco_cobre", "lingote_cobre"}, {"bloco_ferro", "lingote_ferro"},
            {"bloco_ouro", "lingote_ouro"}, {"bloco_topazio", "topazio"}};
        for (String[] b : blocos) {
            forma(b[0], 1, "MMM/MMM/MMM", "M", b[1]);
            solta(b[1], 9, b[0]);
        }

        // Utilidades e circuitos
        forma("lampiao", 1, "L/T/L", "L", "lingote_ferro", "T", "tocha");
        forma("fogueira", 1, ".G./GCG/TTT", "G", "graveto", "C", "carvao", "T", "#tronco");
        forma("barril_polvora", 1, "TPT/PPP/TPT", "T", "#tabua", "P", "polvora");
        forma("fio_cobre", 12, "CCC", "C", "lingote_cobre");
        forma("alavanca", 1, "G/P", "G", "graveto", "P", "#pedra");
        solta("botao", 1, "lingote_cobre", "pedra");
        forma("placa", 1, "PP", "P", "pedra");
        forma("inversor", 2, "A/C/G", "A", "lasca_ametista", "C", "lingote_cobre", "G", "graveto");
        forma("lampada", 2, ".V./VCV/.T.", "V", "vidro", "C", "lingote_cobre", "T", "tocha");
        forma("tambor", 1, "CCC/T.T/TTT", "C", "couro", "T", "#tabua");
        forma("empurrador", 1, "TTT/PLP/PCP", "T", "#tabua", "P", "#pedra", "L", "lingote_ferro", "C", "lingote_cobre");

        // Comida e garrafadas
        forma("garrafa", 3, "V.V/.V.", "V", "vidro");
        forma("cuia", 2, "T.T/.T.", "T", "#tabua");
        forma("beiju", 2, "MMM", "M", "mandioca_raiz");
        solta("pamonha", 1, "espiga", "espiga", "folha_jatoba|folha_buriti");
        solta("rapadura", 2, "cana", "cana", "cana");
        solta("moqueca", 1, "cuia", "peixe_assado", "mandioca_cozida", "buriti_fruto");
        solta("garrafada_vento", 1, "garrafa", "rapadura", "pena");
        solta("garrafada_coruja", 1, "garrafa", "cogumelo_lume", "sempre_viva");
        solta("garrafada_boto", 1, "garrafa", "alga", "peixe");
        solta("garrafada_onca", 1, "garrafa", "caliandra", "osso");
        solta("garrafada_arnica", 1, "garrafa", "sempre_viva", "fruta_lobo");
        solta("garrafada_pluma", 1, "garrafa", "quaresmeira", "pena_arara");

        assar("min_cobre", "lingote_cobre");
        assar("min_ferro", "lingote_ferro");
        assar("min_ouro", "lingote_ouro");
        assar("areia", "vidro");
        assar("areia_branca", "vidro");
        assar("barro", "tijolo_item");
        assar("pedra_bruta", "pedra");
        assar("carne", "carne_assada");
        assar("peixe", "peixe_assado");
        assar("ovo", "ovo_frito");
        assar("espiga", "milho_assado");
        assar("mandioca_raiz", "mandioca_cozida");
        for (String m : madeiras) assar("tronco_" + m, "carvao");
    }

    /** Procura a receita montada na grade (lado 2 ou 3). */
    public static Receita procurar(Pilha[] grade, int lado) {
        boolean vazia = true;
        for (Pilha p : grade) vazia &= p == null;
        if (vazia) return null;
        for (Receita r : TODAS) if (r.confere(grade, lado)) return r;
        return null;
    }

    public static Item assado(Item entrada) {
        return FORNO.get(entrada);
    }

    /**
     * Distribui os ingredientes necessários a partir do inventário. Devolve null se faltar algo; caso contrário,
     * a opção escolhida para cada posição da receita (null nos espaços vazios).
     */
    public static Item[] separar(Receita r, Inventario inv) {
        Map<Item, Integer> sobra = new HashMap<>();
        for (Pilha p : inv.vagas) if (p != null) sobra.merge(p.item, p.qtd, Integer::sum);
        Item[] escolha = new Item[r.itens.length];
        for (int i = 0; i < r.itens.length; i++) {
            Ingrediente ing = r.itens[i];
            if (ing == null) continue;
            Item melhor = null;
            for (Item o : ing.opcoes) {
                int tem = sobra.getOrDefault(o, 0);
                if (tem > 0 && (melhor == null || tem > sobra.get(melhor))) melhor = o;
            }
            if (melhor == null) return null;
            escolha[i] = melhor;
            sobra.merge(melhor, -1, Integer::sum);
        }
        return escolha;
    }

    /** Fabrica uma vez direto do inventário. Devolve null se faltar material. */
    public static Pilha fabricar(Receita r, Inventario inv) {
        Item[] escolha = separar(r, inv);
        if (escolha == null) return null;
        for (Item i : escolha) if (i != null) inv.tirar(i, 1);
        return new Pilha(r.resultado, r.qtd);
    }
}
