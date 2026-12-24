package br.terraguara.item;

import static br.terraguara.item.Item.Grupo.COMIDA;
import static br.terraguara.item.Item.Grupo.CONSTRUCAO;
import static br.terraguara.item.Item.Grupo.FERRAMENTAS;
import static br.terraguara.item.Item.Grupo.MATERIAIS;
import static br.terraguara.item.Item.Grupo.NATUREZA;
import static br.terraguara.item.Item.Grupo.UTILIDADES;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Registro de todos os itens. Nos mundos salvos eles são gravados pela chave de texto. */
public final class Itens {
    private Itens() {}

    public static final List<Item> TODOS = new ArrayList<>();
    private static final Map<String, Item> POR_CHAVE = new HashMap<>();
    private static final Map<Integer, Item> POR_ESTADO = new HashMap<>();

    private static Item novo(String chave, String nome, Item.Grupo grupo) {
        Item i = new Item(TODOS.size(), chave, nome, grupo);
        TODOS.add(i);
        POR_CHAVE.put(chave, i);
        return i;
    }

    private static Item bloco(int estado, Item.Grupo grupo) {
        Bloco b = Blocos.de(estado);
        return bloco(b.chave, b.nome, estado, grupo);
    }

    private static Item bloco(String chave, String nome, int estado, Item.Grupo grupo) {
        Item i = novo(chave, nome, grupo).bloco(estado);
        POR_ESTADO.put(estado, i);
        return i;
    }

    public static Item porChave(String chave) {
        return POR_CHAVE.get(chave);
    }

    /** Item que representa um estado de bloco, ignorando direção e afins. */
    public static Item deBloco(int estado) {
        int id = Blocos.id(estado), v = Blocos.variacao(estado);
        int alvo = switch (id) {
            case Blocos.LAJE_MADEIRA, Blocos.LAJE_PEDRA -> Blocos.estado(id, v & 6);
            case Blocos.ESCADA_MADEIRA, Blocos.ESCADA_PEDRA -> Blocos.estado(id, v & 24);
            case Blocos.CHITA, Blocos.PINTURA -> estado;
            default -> id;
        };
        return POR_ESTADO.get(alvo);
    }

    // ---------------------------------------------------------------- blocos
    static {
        int[] construcao = {
            Blocos.TABUA_IPE, Blocos.TABUA_JATOBA, Blocos.TABUA_ARAUCARIA, Blocos.TABUA_BURITI, Blocos.PEDRA_BRUTA, Blocos.PEDRA,
            Blocos.PEDRA_LAVRADA, Blocos.TIJOLO, Blocos.PAREDE_CAIADA, Blocos.TELHA, Blocos.CALCADA, Blocos.AZULEJO,
            Blocos.COBOGO, Blocos.PALHA, Blocos.VIDRO, Blocos.ARENITO, Blocos.QUARTZITO, Blocos.BASALTO, Blocos.PEDRA_MUSGO,
            Blocos.VIDRO_VULCANICO, Blocos.AMETISTA, Blocos.BLOCO_CARVAO, Blocos.BLOCO_COBRE, Blocos.BLOCO_FERRO,
            Blocos.BLOCO_OURO, Blocos.BLOCO_TOPAZIO, Blocos.CERCA, Blocos.PORTA, Blocos.ALCAPAO, Blocos.BANDEIRINHA,
        };
        for (int id : construcao) bloco(id, CONSTRUCAO);
        for (int m = 0; m < 4; m++) {
            String nome = new String[] {"Ipê", "Jatobá", "Araucária", "Buriti"}[m];
            bloco("laje_madeira" + m, "Laje de " + nome, Blocos.estado(Blocos.LAJE_MADEIRA, m << 1), CONSTRUCAO);
            bloco("escada_madeira" + m, "Escada de " + nome, Blocos.estado(Blocos.ESCADA_MADEIRA, m << 3), CONSTRUCAO);
        }
        for (int m = 0; m < 4; m++) {
            String nome = new String[] {"Pedra", "Tijolo", "Pedra Lavrada", "Telha"}[m];
            bloco("laje_pedra" + m, "Laje de " + nome, Blocos.estado(Blocos.LAJE_PEDRA, m << 1), CONSTRUCAO);
            bloco("escada_pedra" + m, "Escada de " + nome, Blocos.estado(Blocos.ESCADA_PEDRA, m << 3), CONSTRUCAO);
        }
        for (int c = 0; c < 8; c++) {
            bloco("chita" + c, "Chita " + Blocos.CORES_CHITA[c], Blocos.estado(Blocos.CHITA, c), CONSTRUCAO);
        }
        int[] natureza = {
            Blocos.GRAMA, Blocos.TERRA, Blocos.SERRAPILHEIRA, Blocos.TERRA_SECA, Blocos.AREIA, Blocos.AREIA_BRANCA, Blocos.CASCALHO,
            Blocos.ARGILA, Blocos.LAMA, Blocos.TRONCO_IPE, Blocos.TRONCO_JATOBA, Blocos.TRONCO_ARAUCARIA, Blocos.TRONCO_BURITI,
            Blocos.FOLHA_IPE, Blocos.FOLHA_IPE_ROXO, Blocos.FOLHA_JATOBA, Blocos.FOLHA_ARAUCARIA, Blocos.FOLHA_BURITI,
            Blocos.MUDA_IPE, Blocos.MUDA_IPE_ROXO, Blocos.MUDA_JATOBA, Blocos.MUDA_ARAUCARIA, Blocos.MUDA_BURITI,
            Blocos.CAPIM_ALTO, Blocos.SAMAMBAIA, Blocos.CALIANDRA, Blocos.SEMPRE_VIVA, Blocos.QUARESMEIRA, Blocos.BROMELIA,
            Blocos.GALHO_SECO, Blocos.COGUMELO, Blocos.COGUMELO_LUME, Blocos.MANDACARU, Blocos.CANA, Blocos.LOBEIRA, Blocos.CIPO,
            Blocos.VITORIA_REGIA, Blocos.ALGA, Blocos.CORAL, Blocos.CRISTAL_AMETISTA, Blocos.MIN_CARVAO, Blocos.MIN_COBRE,
            Blocos.MIN_FERRO, Blocos.MIN_OURO, Blocos.MIN_TOPAZIO, Blocos.PEDRA_ENCANTADA, Blocos.SOLO_ENCANTADO,
            Blocos.TRONCO_ENCANTADO, Blocos.FOLHA_ENCANTADA, Blocos.CRISTAL_ENCANTE, Blocos.RAIZ_LUME, Blocos.IPE_SAGRADO,
        };
        for (int id : natureza) bloco(id, NATUREZA);
        for (int p = 0; p < 4; p++) bloco("pintura" + p, "Pintura Rupestre", Blocos.estado(Blocos.PINTURA, p), NATUREZA);
        int[] utilidades = {
            Blocos.BANCADA, Blocos.FORNO, Blocos.BAU, Blocos.TOCHA, Blocos.LAMPIAO, Blocos.FOGUEIRA, Blocos.REDE, Blocos.ESCADA_DE_MAO,
            Blocos.CORDA, Blocos.BARRIL_POLVORA, Blocos.FIO_COBRE, Blocos.ALAVANCA, Blocos.BOTAO, Blocos.PLACA, Blocos.INVERSOR,
            Blocos.LAMPADA, Blocos.TAMBOR, Blocos.EMPURRADOR, Blocos.NINHO,
        };
        for (int id : utilidades) bloco(id, UTILIDADES);
        for (Item i : TODOS) {
            Bloco b = Blocos.de(i.bloco);
            if (Blocos.ehTronco(b.id) || b.chave.startsWith("tabua_") || b.id == Blocos.BANCADA || b.id == Blocos.BAU) i.combustivel = 240;
            else if (Blocos.ehMuda(b.id) || b.id == Blocos.GALHO_SECO || b.id == Blocos.PALHA) i.combustivel = 80;
            else if (b.id == Blocos.BLOCO_CARVAO) i.combustivel = 12800;
            else if (b.id == Blocos.LAJE_MADEIRA || b.id == Blocos.ESCADA_MADEIRA || b.id == Blocos.CERCA) i.combustivel = 160;
        }
        porChave("rede").maximo = 1;
        porChave("rede").dica = "Atravessa a noite e marca onde você renasce.";
        porChave("bancada").dica = "Toque nela para usar a grade 3x3.";
        porChave("forno").dica = "Derrete minérios e assa comida.";
        porChave("barril_polvora").dica = "Acenda com a binga ou com um fio energizado.";
        porChave("inversor").dica = "Dá energia, e apaga quando o bloco de apoio recebe energia.";
        porChave("empurrador").dica = "Empurra até 8 blocos quando recebe energia.";
        porChave("lobeira").dica = "Dá a fruta-do-lobo, a preferida do guará.";
        porChave("cana").dica = "Capivaras adoram.";
    }

    // ---------------------------------------------------------------- materiais
    public static final Item GRAVETO = novo("graveto", "Graveto", MATERIAIS).queima(60);
    public static final Item CARVAO = novo("carvao", "Carvão", MATERIAIS).queima(1280);
    public static final Item LINGOTE_COBRE = novo("lingote_cobre", "Lingote de Cobre", MATERIAIS);
    public static final Item LINGOTE_FERRO = novo("lingote_ferro", "Lingote de Ferro", MATERIAIS);
    public static final Item LINGOTE_OURO = novo("lingote_ouro", "Lingote de Ouro", MATERIAIS).dica("O Mascate aceita como pagamento.");
    public static final Item TOPAZIO = novo("topazio", "Topázio Imperial", MATERIAIS).dica("A gema mais dura destas terras.");
    public static final Item LASCA_AMETISTA = novo("lasca_ametista", "Lasca de Ametista", MATERIAIS);
    public static final Item SILEX = novo("silex", "Lasca de Sílex", MATERIAIS).dica("Aparece ao cavar cascalho.");
    public static final Item BARRO = novo("barro", "Bola de Barro", MATERIAIS);
    public static final Item TIJOLO = novo("tijolo_item", "Tijolo", MATERIAIS);
    public static final Item FIBRA = novo("fibra", "Fibra", MATERIAIS).dica("Sai do capim alto e do cipó.");
    public static final Item COURO = novo("couro", "Couro", MATERIAIS);
    public static final Item PENA = novo("pena", "Pena de Ema", MATERIAIS);
    public static final Item PENA_ARARA = novo("pena_arara", "Pena de Arara", MATERIAIS);
    public static final Item OSSO = novo("osso", "Osso", MATERIAIS);
    public static final Item ADUBO = novo("adubo", "Adubo", MATERIAIS).dica("Faz plantas e mudas crescerem na hora.");
    public static final Item POLVORA = novo("polvora", "Pólvora", MATERIAIS);
    public static final Item BRASA = novo("brasa", "Brasa de Boitatá", MATERIAIS).queima(6400).dica("Fogo que não se apaga.");
    public static final Item GARRAFA = novo("garrafa", "Garrafa", MATERIAIS);
    public static final Item CUIA = novo("cuia", "Cuia", MATERIAIS);

    // ---------------------------------------------------------------- comida
    public static final Item CARNE = novo("carne", "Carne Crua", COMIDA).comida(3, 1f);
    public static final Item CARNE_ASSADA = novo("carne_assada", "Carne Assada", COMIDA).comida(8, 10f);
    public static final Item PEIXE = novo("peixe", "Tambaqui Cru", COMIDA).comida(2, 1f);
    public static final Item PEIXE_ASSADO = novo("peixe_assado", "Tambaqui Assado", COMIDA).comida(6, 8f);
    public static final Item OVO = novo("ovo", "Ovo de Ema", COMIDA).comida(1, 0.5f);
    public static final Item OVO_FRITO = novo("ovo_frito", "Ovo Frito", COMIDA).comida(5, 6f);
    public static final Item ESPIGA = novo("espiga", "Espiga de Milho", COMIDA).comida(2, 1f).dica("Plante na terra arada.");
    public static final Item MILHO_ASSADO = novo("milho_assado", "Milho Assado", COMIDA).comida(5, 6f);
    public static final Item MANDIOCA = novo("mandioca_raiz", "Mandioca", COMIDA).comida(1, 0.5f).dica("Plante na terra arada.");
    public static final Item MANDIOCA_COZIDA = novo("mandioca_cozida", "Mandioca Cozida", COMIDA).comida(5, 7f);
    public static final Item BEIJU = novo("beiju", "Beiju", COMIDA).comida(6, 7f);
    public static final Item PAMONHA = novo("pamonha", "Pamonha", COMIDA).comida(8, 9f);
    public static final Item RAPADURA = novo("rapadura", "Rapadura", COMIDA).comida(3, 2f).efeito(Efeito.VENTO, 15);
    public static final Item FRUTA_LOBO = novo("fruta_lobo", "Fruta-do-Lobo", COMIDA).comida(3, 2f).dica("Ofereça a um lobo-guará.");
    public static final Item BURITI = novo("buriti_fruto", "Buriti", COMIDA).comida(4, 3f);
    public static final Item PINHAO = novo("pinhao", "Pinhão", COMIDA).comida(3, 3f);
    public static final Item MOQUECA = novo("moqueca", "Moqueca", COMIDA).comida(14, 16f).efeito(Efeito.CURA, 6);
    public static final Item MEL = novo("mel", "Favo de Mel", COMIDA).comida(4, 4f).efeito(Efeito.CURA, 3);
    public static final Item CARNE_SECA = novo("carne_seca", "Carne de Corpo-Seco", COMIDA).comida(3, 0f).dica("Só em caso de desespero.");
    public static final Item GARRAFADA_VENTO = garrafada("garrafada_vento", "Garrafada do Vento", Efeito.VENTO, 150);
    public static final Item GARRAFADA_CORUJA = garrafada("garrafada_coruja", "Garrafada da Coruja", Efeito.CORUJA, 240);
    public static final Item GARRAFADA_BOTO = garrafada("garrafada_boto", "Garrafada do Boto", Efeito.BOTO, 180);
    public static final Item GARRAFADA_ONCA = garrafada("garrafada_onca", "Garrafada da Onça", Efeito.ONCA, 120);
    public static final Item GARRAFADA_ARNICA = garrafada("garrafada_arnica", "Garrafada de Arnica", Efeito.CURA, 12);
    public static final Item GARRAFADA_PLUMA = garrafada("garrafada_pluma", "Garrafada da Pluma", Efeito.PLUMA, 120);

    private static Item garrafada(String chave, String nome, Efeito e, int segundos) {
        Item i = novo(chave, nome, COMIDA).bebe().efeito(e, segundos);
        i.maximo = 8;
        return i;
    }

    // ---------------------------------------------------------------- ferramentas
    public static final String[] NIVEIS = {"madeira", "pedra", "ferro", "topazio"};
    private static final String[] NOME_NIVEL = {"de Madeira", "de Pedra", "de Ferro", "de Topázio"};
    private static final float[] VELOCIDADE = {2f, 3.5f, 5.5f, 8f};
    private static final int[] DURABILIDADE = {70, 150, 340, 1600};
    public static final Item[] PICARETA = new Item[4], MACHADO = new Item[4], PA = new Item[4], ENXADA = new Item[4], FACAO = new Item[4];

    static {
        for (int n = 0; n < 4; n++) {
            PICARETA[n] = ferramenta("picareta", "Picareta", Ferramenta.PICARETA, n, 2 + n);
            MACHADO[n] = ferramenta("machado", "Machado", Ferramenta.MACHADO, n, 3 + n * 1.5f);
            PA[n] = ferramenta("pa", "Pá", Ferramenta.PA, n, 1.5f + n);
            ENXADA[n] = ferramenta("enxada", "Enxada", Ferramenta.ENXADA, n, 1.5f + n * 0.5f);
            FACAO[n] = ferramenta("facao", "Facão", Ferramenta.FACAO, n, 4 + n * 1.4f);
        }
    }

    private static Item ferramenta(String chave, String nome, Ferramenta f, int n, float dano) {
        Item i = novo(chave + "_" + NIVEIS[n], nome + " " + NOME_NIVEL[n], FERRAMENTAS).unico();
        i.ferramenta = f;
        i.nivel = n + 1;
        i.velocidade = VELOCIDADE[n];
        i.durabilidade = DURABILIDADE[n];
        i.dano = dano;
        if (n == 0) i.combustivel = 160;
        return i;
    }

    public static final Item ARCO = unico("arco", "Arco", 320).dica("Segure para puxar a corda e solte para atirar.");
    public static final Item FLECHA = novo("flecha", "Flecha", FERRAMENTAS);
    public static final Item VARA = unico("vara_pesca", "Vara de Pesca", 90).dica("Lance na água e puxe quando a boia afundar.");
    public static final Item BINGA = unico("binga", "Binga", 80).dica("Isqueiro do sertão: acende pólvora e fogueiras.");
    public static final Item BALDE = novo("balde", "Balde", FERRAMENTAS).dica("Recolhe água e magma.");
    public static final Item BALDE_AGUA = novo("balde_agua", "Balde de Água", FERRAMENTAS).unico();
    public static final Item BALDE_LAVA = novo("balde_lava", "Balde de Magma", FERRAMENTAS).unico().queima(16000);
    public static final Item SELA = novo("sela", "Sela", FERRAMENTAS).unico().dica("Use numa capivara mansa. Sim, numa capivara.");
    public static final Item CANOA = novo("canoa", "Canoa", FERRAMENTAS).unico().dica("Coloque na água e reme.");
    public static final Item ASA = unico("asa_arara", "Asa de Arara", 420).dica("Deixe na barra e toque em pular no ar para planar. Um rojão na mão dá impulso!");
    public static final Item BERRANTE = novo("berrante", "Berrante", FERRAMENTAS).unico().dica("Chama seus guarás de volta para perto.");
    public static final Item BUSSOLA = novo("bussola", "Bússola", FERRAMENTAS).unico().dica("Mostra o caminho da sua rede e de lugares especiais.");
    public static final Item ROJAO = novo("rojao", "Rojão", FERRAMENTAS).dica("Festa no céu. Também empurra quem está planando.");
    public static final Item MUIRAQUITA = novo("muiraquita", "Muiraquitã", FERRAMENTAS).unico()
            .dica("Use num poço de água 3x3 cercado de ametista para abrir o Encante.");
    public static final Item CORACAO = novo("coracao_mata", "Coração da Mata", FERRAMENTAS).unico()
            .bloco(Blocos.CORACAO).dica("Plante em terra fértil, sob o céu aberto.");

    private static Item unico(String chave, String nome, int durabilidade) {
        Item i = novo(chave, nome, FERRAMENTAS).unico();
        i.durabilidade = durabilidade;
        return i;
    }

    public static final Item[][] ARMADURA = new Item[3][4];

    static {
        FLECHA.maximo = 64;
        BALDE.maximo = 16;
        ROJAO.maximo = 32;
        OVO.maximo = 16;
        MOQUECA.maximo = 8;
        POR_ESTADO.put(Blocos.CORACAO, CORACAO);
        String[] material = {"couro", "ferro", "topazio"};
        String[] de = {"de Couro", "de Ferro", "de Topázio"};
        String[] parte = {"chapeu", "gibao", "perneira", "bota"};
        String[] nome = {"Chapéu", "Gibão", "Perneira", "Botas"};
        int[][] pontos = {{1, 3, 2, 1}, {2, 6, 5, 2}, {3, 8, 6, 3}};
        int[] vida = {90, 220, 520};
        for (int m = 0; m < 3; m++) {
            for (int p = 0; p < 4; p++) {
                Item i = unico(parte[p] + "_" + material[m], nome[p] + " " + de[m], vida[m]);
                i.parteArmadura = p;
                i.protecao = pontos[m][p];
                ARMADURA[m][p] = i;
            }
        }
        String[][] apitos = {
            {"capivara", "Capivara"}, {"ema", "Ema"}, {"guara", "Lobo-Guará"}, {"arara", "Arara"}, {"tambaqui", "Tambaqui"},
            {"mascate", "Mascate"}, {"corpo_seco", "Corpo-Seco"}, {"boitata", "Boitatá"}, {"bufo", "Bufo"},
            {"marimbondo", "Marimbondo"}, {"mapinguari", "Mapinguari"},
        };
        for (String[] a : apitos) {
            Item i = novo("apito_" + a[0], "Apito: " + a[1], UTILIDADES).dica("Chama esta criatura (modo criativo).");
            i.criatura = a[0];
        }
    }

    /** Item colhido ou equivalente para blocos que não têm item próprio (culturas, por exemplo). */
    public static Item representante(int estado) {
        int id = Blocos.id(estado);
        return switch (id) {
            case Blocos.MILHO -> ESPIGA;
            case Blocos.MANDIOCA -> MANDIOCA;
            case Blocos.TERRA_ARADA -> porChave("terra");
            case Blocos.EMPURRADOR_BRACO -> porChave("empurrador");
            default -> deBloco(estado);
        };
    }
}
