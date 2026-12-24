package br.terraguara.mundo;

/** Conquistas do jogo: histórias que o jogador vai colecionando e que também servem de guia. */
public enum Causo {
    TRONCO("Mão na Massa", "Quebre um tronco de árvore.", "tronco_ipe"),
    BANCADA("Oficina de Quintal", "Monte uma bancada com quatro tábuas.", "bancada"),
    PICARETA("Pedra no Caminho", "Faça uma picareta de pedra.", "picareta_pedra"),
    TOCHA("Clareou", "Faça uma tocha antes que a noite chegue.", "tocha"),
    FORNO("Barro e Brasa", "Construa um forno.", "forno"),
    FERRO("Batendo Ferro", "Derreta um lingote de ferro.", "lingote_ferro"),
    REDE("Noite na Rede", "Durma numa rede até o sol nascer.", "rede"),
    ROCA("Roça Própria", "Colha milho ou mandioca madura.", "espiga"),
    PESCA("Conversa de Pescador", "Pesque alguma coisa.", "peixe"),
    GUARA("Amigo Arisco", "Conquiste um lobo-guará com a fruta dele.", "fruta_lobo"),
    CAPIVARA("Cavaleiro de Capivara", "Monte numa capivara mansa.", "sela"),
    CORPO_SECO("Descanse em Paz", "Derrote um Corpo-Seco.", "osso"),
    BOITATA("Cobra de Fogo", "Derrote um Boitatá.", "brasa"),
    TOPAZIO("Topázio Imperial", "Encontre a gema mais dura das profundezas.", "topazio"),
    LAMPADA("Eletricista", "Acenda uma lâmpada com fio de cobre.", "lampada"),
    ROJAO("É São João!", "Solte um rojão.", "rojao"),
    ASA("Asas de Arara", "Plane pelo céu com a asa de arara.", "asa_arara"),
    MASCATE("Bom Negócio", "Faça uma troca com o Mascate.", "lingote_ouro"),
    ENCANTE("Do Outro Lado", "Atravesse o Espelho do Encante.", "muiraquita"),
    MAPINGUARI("Olho no Olho", "Derrote o Mapinguari no coração do Encante.", "ametista"),
    CORACAO("O Ipê Sagrado", "Plante o Coração da Mata e veja a terra florir.", "coracao_mata");

    public final String titulo, texto, icone;

    Causo(String titulo, String texto, String icone) {
        this.titulo = titulo;
        this.texto = texto;
        this.icone = icone;
    }
}
