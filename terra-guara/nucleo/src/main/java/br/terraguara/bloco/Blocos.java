package br.terraguara.bloco;

import static br.terraguara.bloco.Camada.RECORTE;
import static br.terraguara.bloco.Camada.TRANSLUCIDA;
import static br.terraguara.item.Ferramenta.ENXADA;
import static br.terraguara.item.Ferramenta.FACAO;
import static br.terraguara.item.Ferramenta.MACHADO;
import static br.terraguara.item.Ferramenta.NENHUMA;
import static br.terraguara.item.Ferramenta.PA;
import static br.terraguara.item.Ferramenta.PICARETA;

/** Registro de todos os blocos. Os números são gravados nos mundos salvos: nunca reaproveite um id. */
public final class Blocos {
    private Blocos() {}

    public static final int AR = 0, PEDRA = 1, TERRA = 2, GRAMA = 3, AREIA = 4, CASCALHO = 5, AGUA = 6, LAVA = 7;
    public static final int ROCHA_MAE = 8, ARENITO = 9, ARGILA = 10, AREIA_BRANCA = 11, TERRA_SECA = 12;
    public static final int SERRAPILHEIRA = 13, QUARTZITO = 14, BASALTO = 15, VIDRO_VULCANICO = 16;
    public static final int MIN_CARVAO = 17, MIN_COBRE = 18, MIN_FERRO = 19, MIN_OURO = 20, MIN_TOPAZIO = 21;
    public static final int AMETISTA = 22, CRISTAL_AMETISTA = 23, PEDRA_MUSGO = 24, LAMA = 25;
    public static final int TRONCO_IPE = 26, TRONCO_JATOBA = 27, TRONCO_ARAUCARIA = 28, TRONCO_BURITI = 29;
    public static final int FOLHA_IPE = 30, FOLHA_IPE_ROXO = 31, FOLHA_JATOBA = 32, FOLHA_ARAUCARIA = 33, FOLHA_BURITI = 34;
    public static final int TABUA_IPE = 35, TABUA_JATOBA = 36, TABUA_ARAUCARIA = 37, TABUA_BURITI = 38;
    public static final int PEDRA_BRUTA = 39, PEDRA_LAVRADA = 40, TIJOLO = 41, PAREDE_CAIADA = 42, TELHA = 43;
    public static final int CALCADA = 44, AZULEJO = 45, COBOGO = 46, PALHA = 47, VIDRO = 48, CHITA = 49;
    public static final int BLOCO_CARVAO = 50, BLOCO_COBRE = 51, BLOCO_FERRO = 52, BLOCO_OURO = 53, BLOCO_TOPAZIO = 54;
    public static final int LAJE_MADEIRA = 55, LAJE_PEDRA = 56, ESCADA_MADEIRA = 57, ESCADA_PEDRA = 58;
    public static final int CERCA = 59, PORTA = 60, ALCAPAO = 61, ESCADA_DE_MAO = 62, CIPO = 63, TOCHA = 64, LAMPIAO = 65;
    public static final int BANCADA = 66, FORNO = 67, BAU = 68, REDE = 69, FOGUEIRA = 70, BARRIL_POLVORA = 71;
    public static final int FIO_COBRE = 72, ALAVANCA = 73, BOTAO = 74, PLACA = 75, INVERSOR = 76, LAMPADA = 77, TAMBOR = 78;
    public static final int NINHO = 79, PINTURA = 80, BANDEIRINHA = 81, PORTAL = 82, PEDRA_ENCANTADA = 83;
    public static final int SOLO_ENCANTADO = 84, TRONCO_ENCANTADO = 85, FOLHA_ENCANTADA = 86, CRISTAL_ENCANTE = 87, ALTAR = 88;
    public static final int CAPIM_ALTO = 89, CALIANDRA = 90, SEMPRE_VIVA = 91, QUARESMEIRA = 92, SAMAMBAIA = 93;
    public static final int COGUMELO = 94, COGUMELO_LUME = 95, MANDACARU = 96, CANA = 97, MILHO = 98, MANDIOCA = 99;
    public static final int TERRA_ARADA = 100, VITORIA_REGIA = 101, MUDA_IPE = 102, MUDA_IPE_ROXO = 103, MUDA_JATOBA = 104;
    public static final int MUDA_ARAUCARIA = 105, MUDA_BURITI = 106, LOBEIRA = 107, GALHO_SECO = 108, BROMELIA = 109;
    public static final int ALGA = 110, CORAL = 111, CORACAO = 112, RAIZ_LUME = 113, IPE_SAGRADO = 114, EMPURRADOR = 115;
    public static final int EMPURRADOR_BRACO = 116, CORDA = 117;

    public static final String[] MADEIRAS = {"ipe", "jatoba", "araucaria", "buriti"};
    public static final String[] PEDRAS_DE_LAJE = {"pedra", "tijolo", "pedra_lavrada", "telha"};
    public static final String[] CORES_CHITA = {"Vermelha", "Amarela", "Azul", "Verde", "Rosa", "Roxa", "Branca", "Preta"};

    private static final Bloco[] TODOS = new Bloco[256];
    /** Tabelas diretas por id, para os laços mais quentes (luz, malha, física). */
    public static final boolean[] OPACO = new boolean[256], SOLIDO = new boolean[256], AGUADO = new boolean[256];
    public static final byte[] OPACIDADE = new byte[256], EMISSAO = new byte[256];

    private static Bloco novo(int id, String chave, String nome) {
        Bloco b = new Bloco(id, chave, nome);
        TODOS[id] = b;
        return b;
    }

    static {
        Bloco ar = novo(AR, "ar", "Ar").forma(Forma.AR).atravessavel().trocavel();
        ar.dureza = -1;

        // --- Terreno ---
        novo(PEDRA, "pedra", "Pedra").dureza(4f, PICARETA, 1).resistencia(6);
        novo(TERRA, "terra", "Terra Roxa").material(Material.TERRA).dureza(0.75f, PA, 0);
        novo(GRAMA, "grama", "Capim").tex("grama_topo", "grama_lado", "terra").material(Material.CAPIM)
                .dureza(0.85f, PA, 0).tinta(1).cresce();
        novo(AREIA, "areia", "Areia").material(Material.AREIA).dureza(0.7f, PA, 0).cai();
        novo(CASCALHO, "cascalho", "Cascalho").material(Material.AREIA).dureza(0.85f, PA, 0).cai();
        novo(AGUA, "agua", "Água").forma(Forma.LIQUIDO).camada(TRANSLUCIDA).material(Material.LIQUIDO).atravessavel()
                .trocavel().opacidade(1).tinta(3).dureza = -1;
        novo(LAVA, "lava", "Magma").forma(Forma.LIQUIDO).material(Material.LIQUIDO).atravessavel().trocavel()
                .opacidade(2).luz(15).dureza = -1;
        novo(ROCHA_MAE, "rocha_mae", "Rocha-Mãe").resistencia(1e9f).dureza = -1;
        novo(ARENITO, "arenito", "Arenito").tex("arenito_topo", "arenito", "arenito_topo").dureza(2.5f, PICARETA, 1);
        novo(ARGILA, "argila", "Argila").material(Material.TERRA).dureza(0.9f, PA, 0);
        novo(AREIA_BRANCA, "areia_branca", "Areia dos Lençóis").material(Material.AREIA).dureza(0.7f, PA, 0).cai();
        novo(TERRA_SECA, "terra_seca", "Terra Rachada").tex("terra_seca", "terra_seca_lado", "terra")
                .material(Material.TERRA).dureza(0.9f, PA, 0);
        novo(SERRAPILHEIRA, "serrapilheira", "Serrapilheira").tex("serrapilheira", "serrapilheira_lado", "terra")
                .material(Material.CAPIM).dureza(0.8f, PA, 0);
        novo(QUARTZITO, "quartzito", "Quartzito").tex("quartzito_topo", "quartzito", "quartzito_topo").dureza(3.5f, PICARETA, 1);
        novo(BASALTO, "basalto", "Basalto").dureza(5f, PICARETA, 1).resistencia(7);
        novo(VIDRO_VULCANICO, "vidro_vulcanico", "Vidro Vulcânico").dureza(60f, PICARETA, 4).resistencia(1200);

        novo(MIN_CARVAO, "min_carvao", "Minério de Carvão").dureza(5f, PICARETA, 1);
        novo(MIN_COBRE, "min_cobre", "Minério de Cobre").dureza(5.5f, PICARETA, 2);
        novo(MIN_FERRO, "min_ferro", "Minério de Ferro").dureza(6f, PICARETA, 2);
        novo(MIN_OURO, "min_ouro", "Minério de Ouro").dureza(6f, PICARETA, 3);
        novo(MIN_TOPAZIO, "min_topazio", "Minério de Topázio").dureza(7f, PICARETA, 3);
        novo(AMETISTA, "ametista", "Ametista").material(Material.VIDRO).dureza(3f, PICARETA, 1);
        novo(CRISTAL_AMETISTA, "cristal_ametista", "Cristal de Ametista").forma(Forma.PLANTA).camada(RECORTE)
                .material(Material.VIDRO).atravessavel().apoiado().luz(6).dureza(1f, PICARETA, 0);
        novo(PEDRA_MUSGO, "pedra_musgo", "Pedra com Musgo").dureza(3.5f, PICARETA, 1).resistencia(6);
        novo(LAMA, "lama", "Lama").material(Material.TERRA).dureza(0.8f, PA, 0);

        // --- Madeira ---
        madeira(TRONCO_IPE, TABUA_IPE, "ipe", "Ipê");
        madeira(TRONCO_JATOBA, TABUA_JATOBA, "jatoba", "Jatobá");
        madeira(TRONCO_ARAUCARIA, TABUA_ARAUCARIA, "araucaria", "Araucária");
        madeira(TRONCO_BURITI, TABUA_BURITI, "buriti", "Buriti");
        folha(FOLHA_IPE, "folha_ipe", "Flor de Ipê-Amarelo", 0);
        folha(FOLHA_IPE_ROXO, "folha_ipe_roxo", "Flor de Ipê-Roxo", 0);
        folha(FOLHA_JATOBA, "folha_jatoba", "Folhas de Jatobá", 2);
        folha(FOLHA_ARAUCARIA, "folha_araucaria", "Grimpa de Araucária", 0);
        folha(FOLHA_BURITI, "folha_buriti", "Folhas de Buriti", 2);

        // --- Construção ---
        novo(PEDRA_BRUTA, "pedra_bruta", "Pedra Bruta").dureza(4f, PICARETA, 1).resistencia(6);
        novo(PEDRA_LAVRADA, "pedra_lavrada", "Pedra Lavrada").dureza(4f, PICARETA, 1).resistencia(7);
        novo(TIJOLO, "tijolo", "Tijolo de Barro").dureza(3.5f, PICARETA, 1).resistencia(6);
        novo(PAREDE_CAIADA, "parede_caiada", "Parede Caiada").dureza(2f, PICARETA, 1);
        novo(TELHA, "telha", "Telha Colonial").dureza(2.5f, PICARETA, 1);
        novo(CALCADA, "calcada", "Calçada de Ondas").tex("calcada", "pedra_lavrada", "pedra_lavrada").dureza(3.5f, PICARETA, 1);
        novo(AZULEJO, "azulejo", "Azulejo").dureza(2.5f, PICARETA, 1);
        novo(COBOGO, "cobogo", "Cobogó").camada(RECORTE).opacidade(1).dureza(2.5f, PICARETA, 1);
        novo(PALHA, "palha", "Palha").material(Material.CAPIM).dureza(0.6f, ENXADA, 0).queima();
        novo(VIDRO, "vidro", "Vidro").camada(RECORTE).material(Material.VIDRO).opacidade(0).dureza(0.4f, NENHUMA, 0);
        novo(CHITA, "chita", "Chita").material(Material.TECIDO).dureza(0.9f, NENHUMA, 0).queima()
                .variacoes("chita0", "chita1", "chita2", "chita3", "chita4", "chita5", "chita6", "chita7");
        novo(BLOCO_CARVAO, "bloco_carvao", "Bloco de Carvão").dureza(5f, PICARETA, 1).queima();
        novo(BLOCO_COBRE, "bloco_cobre", "Bloco de Cobre").material(Material.METAL).dureza(5f, PICARETA, 2);
        novo(BLOCO_FERRO, "bloco_ferro", "Bloco de Ferro").material(Material.METAL).dureza(6f, PICARETA, 2);
        novo(BLOCO_OURO, "bloco_ouro", "Bloco de Ouro").material(Material.METAL).dureza(5f, PICARETA, 3);
        novo(BLOCO_TOPAZIO, "bloco_topazio", "Bloco de Topázio").material(Material.VIDRO).dureza(7f, PICARETA, 3).luz(4);

        novo(LAJE_MADEIRA, "laje_madeira", "Laje de Madeira").tex("tabua_ipe").forma(Forma.LAJE)
                .material(Material.MADEIRA).dureza(2.4f, MACHADO, 0).queima();
        novo(LAJE_PEDRA, "laje_pedra", "Laje de Pedra").tex("pedra").forma(Forma.LAJE).dureza(4f, PICARETA, 1);
        novo(ESCADA_MADEIRA, "escada_madeira", "Escada de Madeira").tex("tabua_ipe").forma(Forma.ESCADA)
                .material(Material.MADEIRA).opacidade(3).dureza(2.4f, MACHADO, 0).queima();
        novo(ESCADA_PEDRA, "escada_pedra", "Escada de Pedra").tex("pedra").forma(Forma.ESCADA).opacidade(3).dureza(4f, PICARETA, 1);
        novo(CERCA, "cerca", "Cerca").tex("tabua_ipe").forma(Forma.CERCA).material(Material.MADEIRA).dureza(2.4f, MACHADO, 0).queima();
        novo(PORTA, "porta", "Porta").tex("porta_baixo").forma(Forma.PORTA).camada(RECORTE).material(Material.MADEIRA)
                .dureza(2.4f, MACHADO, 0).usa().queima();
        novo(ALCAPAO, "alcapao", "Alçapão").forma(Forma.ALCAPAO).camada(RECORTE).material(Material.MADEIRA)
                .dureza(2.4f, MACHADO, 0).usa().queima();
        novo(ESCADA_DE_MAO, "escada_de_mao", "Escada de Mão").forma(Forma.ESCADA_DE_MAO).camada(RECORTE)
                .material(Material.MADEIRA).atravessavel().escala().dureza(0.6f, MACHADO, 0).queima();
        novo(CIPO, "cipo", "Cipó").forma(Forma.CIPO).camada(RECORTE).material(Material.FOLHA).atravessavel().escala()
                .tinta(2).dureza(0.3f, NENHUMA, 0).queima();
        novo(CORDA, "corda", "Corda").forma(Forma.CIPO).camada(RECORTE).material(Material.TECIDO).atravessavel().escala()
                .dureza(0.3f, NENHUMA, 0).queima();
        novo(TOCHA, "tocha", "Tocha").forma(Forma.TOCHA).camada(RECORTE).material(Material.MADEIRA).atravessavel()
                .luz(14).dureza(0.05f, NENHUMA, 0);
        novo(LAMPIAO, "lampiao", "Lampião").forma(Forma.LAMPIAO).camada(RECORTE).material(Material.METAL).luz(15)
                .dureza(1.2f, PICARETA, 0);

        // --- Utilidades ---
        novo(BANCADA, "bancada", "Bancada").tex("bancada_topo", "bancada_lado", "tabua_ipe").material(Material.MADEIRA)
                .dureza(2.8f, MACHADO, 0).usa().queima();
        novo(FORNO, "forno", "Forno de Barro").tex("forno_topo", "forno_lado", "forno_topo").dureza(4f, PICARETA, 1).usa();
        novo(BAU, "bau", "Baú").tex("bau_topo", "bau_lado", "bau_topo").forma(Forma.BAU).material(Material.MADEIRA)
                .dureza(2.8f, MACHADO, 0).usa().queima();
        novo(REDE, "rede", "Rede de Dormir").forma(Forma.REDE).camada(RECORTE).material(Material.TECIDO)
                .dureza(0.5f, NENHUMA, 0).usa().queima();
        novo(FOGUEIRA, "fogueira", "Fogueira de São João").tex("tronco_ipe").forma(Forma.FOGUEIRA).camada(RECORTE)
                .material(Material.MADEIRA).luz(15).dureza(1.5f, MACHADO, 0).usa();
        novo(BARRIL_POLVORA, "barril_polvora", "Barril de Pólvora").tex("barril_topo", "barril_lado", "barril_topo")
                .material(Material.MADEIRA).dureza(0.4f, NENHUMA, 0).usa().queima();
        novo(FIO_COBRE, "fio_cobre", "Fio de Cobre").forma(Forma.FIO).camada(RECORTE).material(Material.METAL)
                .atravessavel().apoiado().dureza(0.05f, NENHUMA, 0);
        novo(ALAVANCA, "alavanca", "Alavanca").tex("tabua_ipe").forma(Forma.ALAVANCA).camada(RECORTE)
                .material(Material.MADEIRA).atravessavel().usa().dureza(0.5f, NENHUMA, 0);
        novo(BOTAO, "botao", "Botão").tex("bloco_cobre").forma(Forma.BOTAO).camada(RECORTE).material(Material.METAL)
                .atravessavel().usa().dureza(0.5f, NENHUMA, 0);
        novo(PLACA, "placa", "Placa de Pressão").tex("pedra").forma(Forma.PLACA).camada(RECORTE).atravessavel()
                .apoiado().dureza(0.6f, PICARETA, 0);
        novo(INVERSOR, "inversor", "Inversor").forma(Forma.TOCHA).camada(RECORTE).material(Material.METAL).atravessavel()
                .luz(7).dureza(0.05f, NENHUMA, 0);
        novo(LAMPADA, "lampada", "Lâmpada").material(Material.VIDRO).dureza(0.6f, NENHUMA, 0)
                .variacoes("lampada", "lampada_acesa");
        novo(TAMBOR, "tambor", "Tambor").tex("tambor_topo", "tambor_lado", "tambor_topo").material(Material.MADEIRA)
                .dureza(1.5f, MACHADO, 0).usa().queima();
        novo(EMPURRADOR, "empurrador", "Empurrador").tex("empurrador_frente", "empurrador_lado", "empurrador_fundo")
                .dureza(3f, PICARETA, 0);
        novo(EMPURRADOR_BRACO, "empurrador_braco", "Braço do Empurrador").tex("empurrador_frente")
                .forma(Forma.ALTAR).dureza(3f, PICARETA, 0);
        novo(NINHO, "ninho", "Ninho de Breu").camada(RECORTE).opacidade(1).luz(3).dureza(9f, PICARETA, 1);
        novo(PINTURA, "pintura", "Pintura Rupestre").dureza(3f, PICARETA, 1)
                .variacoes("pintura0", "pintura1", "pintura2", "pintura3");
        novo(BANDEIRINHA, "bandeirinha", "Bandeirinhas").forma(Forma.BANDEIRINHA).camada(RECORTE).material(Material.TECIDO)
                .atravessavel().dureza(0.1f, NENHUMA, 0).queima().balanco(2);

        // --- Encante ---
        novo(PORTAL, "portal", "Espelho do Encante").forma(Forma.PORTAL).camada(TRANSLUCIDA).material(Material.VIDRO)
                .atravessavel().luz(12).dureza = -1;
        novo(PEDRA_ENCANTADA, "pedra_encantada", "Pedra Encantada").dureza(3f, PICARETA, 1).resistencia(6);
        novo(SOLO_ENCANTADO, "solo_encantado", "Solo Encantado").tex("solo_encantado", "solo_encantado_lado", "pedra_encantada")
                .material(Material.CAPIM).luz(3).dureza(0.9f, PA, 0);
        novo(TRONCO_ENCANTADO, "tronco_encantado", "Tronco Encantado").tex("tronco_encantado_topo", "tronco_encantado", "tronco_encantado_topo")
                .material(Material.MADEIRA).luz(4).dureza(3f, MACHADO, 0);
        folha(FOLHA_ENCANTADA, "folha_encantada", "Folhas Encantadas", 0).luz(6);
        novo(CRISTAL_ENCANTE, "cristal_encante", "Cristal do Encante").material(Material.VIDRO).luz(15).dureza(1.2f, NENHUMA, 0);
        novo(ALTAR, "altar", "Altar da Mata").tex("altar_topo", "altar_lado", "pedra_encantada").forma(Forma.ALTAR)
                .luz(8).resistencia(1e9f).usa().dureza = -1;
        novo(RAIZ_LUME, "raiz_lume", "Raiz-Lume").forma(Forma.PLANTA).camada(RECORTE).material(Material.FOLHA)
                .atravessavel().trocavel().apoiado().luz(7).balanco(1).dureza(0.05f, NENHUMA, 0);
        novo(CORACAO, "coracao", "Coração da Mata").forma(Forma.PLANTA).camada(RECORTE).material(Material.FOLHA)
                .atravessavel().apoiado().luz(15).cresce().dureza(0.2f, NENHUMA, 0);
        folha(IPE_SAGRADO, "ipe_sagrado", "Flor do Ipê Sagrado", 0).luz(11);

        // --- Plantas ---
        planta(CAPIM_ALTO, "capim_alto", "Capim Alto").trocavel().tinta(1);
        planta(CALIANDRA, "caliandra", "Caliandra");
        planta(SEMPRE_VIVA, "sempre_viva", "Sempre-Viva");
        planta(QUARESMEIRA, "quaresmeira", "Quaresmeira");
        planta(SAMAMBAIA, "samambaia", "Samambaia").trocavel().tinta(2);
        planta(COGUMELO, "cogumelo", "Cogumelo").balanco(0);
        planta(COGUMELO_LUME, "cogumelo_lume", "Cogumelo-Lume").luz(8).balanco(0);
        planta(BROMELIA, "bromelia", "Bromélia").balanco(0);
        planta(GALHO_SECO, "galho_seco", "Galho Seco").trocavel().balanco(0);
        novo(MANDACARU, "mandacaru", "Mandacaru").tex("mandacaru_topo", "mandacaru", "mandacaru_topo").forma(Forma.CACTO)
                .camada(RECORTE).material(Material.FOLHA).cresce().dureza(0.7f, FACAO, 0);
        planta(CANA, "cana", "Cana-de-Açúcar").cresce();
        cultura(MILHO, "milho", "Pé de Milho");
        cultura(MANDIOCA, "mandioca", "Pé de Mandioca");
        novo(TERRA_ARADA, "terra_arada", "Terra Arada").tex("terra_arada", "terra", "terra").forma(Forma.TERRA_ARADA)
                .opacidade(15).material(Material.TERRA).cresce().dureza(0.8f, PA, 0);
        novo(VITORIA_REGIA, "vitoria_regia", "Vitória-Régia").forma(Forma.FLUTUANTE).camada(RECORTE).material(Material.FOLHA)
                .dureza(0.2f, NENHUMA, 0);
        muda(MUDA_IPE, "muda_ipe", "Muda de Ipê-Amarelo");
        muda(MUDA_IPE_ROXO, "muda_ipe_roxo", "Muda de Ipê-Roxo");
        muda(MUDA_JATOBA, "muda_jatoba", "Muda de Jatobá");
        muda(MUDA_ARAUCARIA, "muda_araucaria", "Muda de Araucária");
        muda(MUDA_BURITI, "muda_buriti", "Muda de Buriti");
        planta(LOBEIRA, "lobeira", "Lobeira").cresce().usa().dureza(0.5f, NENHUMA, 0)
                .variacoes("lobeira0", "lobeira1", "lobeira2", "lobeira3");
        planta(ALGA, "alga", "Alga").molhado().tinta = 0;
        planta(CORAL, "coral", "Coral").molhado().luz(4).balanco(0).tinta = 0;

        for (int i = 0; i < 256; i++) {
            Bloco b = TODOS[i];
            if (b == null) {
                OPACIDADE[i] = 0;
                continue;
            }
            OPACO[i] = b.opaco;
            SOLIDO[i] = b.solido;
            OPACIDADE[i] = (byte) b.opacidade;
            EMISSAO[i] = (byte) b.emissao;
            AGUADO[i] = i == AGUA || b.encharcado;
        }
    }

    private static void madeira(int tronco, int tabua, String chave, String nome) {
        novo(tronco, "tronco_" + chave, "Tronco de " + nome).tex("tronco_" + chave + "_topo", "tronco_" + chave, "tronco_" + chave + "_topo")
                .material(Material.MADEIRA).dureza(2.6f, MACHADO, 0).queima();
        novo(tabua, "tabua_" + chave, "Tábuas de " + nome).material(Material.MADEIRA).dureza(2.4f, MACHADO, 0).queima();
    }

    private static Bloco folha(int id, String chave, String nome, int tinta) {
        return novo(id, chave, nome).camada(RECORTE).material(Material.FOLHA).opacidade(1).tinta(tinta).balanco(2)
                .dureza(0.3f, NENHUMA, 0).queima();
    }

    private static Bloco planta(int id, String chave, String nome) {
        return novo(id, chave, nome).forma(Forma.PLANTA).camada(RECORTE).material(Material.FOLHA).atravessavel()
                .apoiado().balanco(1).dureza(0.05f, NENHUMA, 0).queima();
    }

    private static void muda(int id, String chave, String nome) {
        planta(id, chave, nome).cresce();
    }

    private static void cultura(int id, String chave, String nome) {
        String[] fases = new String[8];
        for (int i = 0; i < 8; i++) fases[i] = chave + (i / 2);
        planta(id, chave, nome).forma(Forma.CULTURA).cresce().variacoes(fases);
    }

    public static Bloco de(int idOuEstado) {
        Bloco b = TODOS[idOuEstado & 255];
        return b == null ? TODOS[AR] : b;
    }

    public static boolean existe(int id) {
        return id >= 0 && id < 256 && TODOS[id] != null;
    }

    public static int estado(int id, int variacao) {
        return id | variacao << 8;
    }

    public static int id(int estado) {
        return estado & 255;
    }

    public static int variacao(int estado) {
        return estado >>> 8 & 255;
    }

    /** Luz emitida por um estado: alguns blocos só brilham quando acesos ou ligados. */
    public static int luzDe(int estado) {
        int id = estado & 255;
        return switch (id) {
            case LAMPADA -> (estado >> 8 & 1) != 0 ? 15 : 0;
            case FORNO -> (estado >> 8 & 4) != 0 ? 13 : 0;
            case FOGUEIRA -> (estado >> 8 & 1) != 0 ? 0 : 15;
            case INVERSOR -> (estado >> 8 & 8) != 0 ? 0 : 7;
            case FIO_COBRE -> (estado >> 8 & 15) > 0 ? 2 : 0;
            default -> EMISSAO[id];
        };
    }

    public static boolean ehTronco(int id) {
        return id >= TRONCO_IPE && id <= TRONCO_BURITI || id == TRONCO_ENCANTADO;
    }

    public static boolean ehFolha(int id) {
        return id >= FOLHA_IPE && id <= FOLHA_BURITI || id == FOLHA_ENCANTADA || id == IPE_SAGRADO;
    }

    public static boolean ehMuda(int id) {
        return id >= MUDA_IPE && id <= MUDA_BURITI;
    }

    /** Textura usada por lajes e escadas conforme o material gravado na variação. */
    public static String texturaDeVariante(int id, int material) {
        boolean madeira = id == LAJE_MADEIRA || id == ESCADA_MADEIRA;
        return madeira ? "tabua_" + MADEIRAS[material & 3] : PEDRAS_DE_LAJE[material & 3];
    }
}
