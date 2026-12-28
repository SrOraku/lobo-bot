package br.terraguara.item;

import br.terraguara.bloco.Blocos;

/** Definição de um item. Itens de bloco guardam o estado que será colocado no mundo. */
public final class Item {
    public enum Grupo {
        CONSTRUCAO("Construção"), NATUREZA("Natureza"), UTILIDADES("Utilidades"), FERRAMENTAS("Ferramentas"),
        COMIDA("Comida"), MATERIAIS("Materiais");

        public final String nome;

        Grupo(String nome) {
            this.nome = nome;
        }
    }

    public final int id;
    public final String chave;
    public final String nome;
    public final Grupo grupo;
    public String dica = "";

    public int maximo = 64;
    /** Estado de bloco colocado ao usar, ou -1. */
    public int bloco = -1;

    public Ferramenta ferramenta = Ferramenta.NENHUMA;
    public int nivel;
    public float velocidade = 1f;
    public int durabilidade;
    public float dano = 1f;

    /** Fome recuperada (0 = não é comida) e o quanto ela demora a voltar. */
    public int fome;
    public float saciedade;
    public boolean bebida;
    public Efeito efeito;
    public int efeitoTicks;

    /** 0 cabeça, 1 peito, 2 pernas, 3 pés; -1 = não é armadura. */
    public int parteArmadura = -1;
    public int protecao;

    /** Tempo de queima no forno, em ticks. */
    public int combustivel;
    /** Tipo de criatura chamada pelos apitos do modo criativo. */
    public String criatura;

    Item(int id, String chave, String nome, Grupo grupo) {
        this.id = id;
        this.chave = chave;
        this.nome = nome;
        this.grupo = grupo;
    }

    public boolean ehBloco() {
        return bloco >= 0;
    }

    public int idBloco() {
        return bloco < 0 ? 0 : Blocos.id(bloco);
    }

    Item dica(String texto) {
        dica = texto;
        return this;
    }

    Item unico() {
        maximo = 1;
        return this;
    }

    Item comida(int pontos, float sacia) {
        fome = pontos;
        saciedade = sacia;
        return this;
    }

    Item efeito(Efeito e, int segundos) {
        efeito = e;
        efeitoTicks = segundos * 20;
        return this;
    }

    Item bebe() {
        bebida = true;
        return this;
    }

    Item queima(int ticks) {
        combustivel = ticks;
        return this;
    }

    Item bloco(int estado) {
        bloco = estado;
        return this;
    }
}
