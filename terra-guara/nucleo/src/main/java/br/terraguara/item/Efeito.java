package br.terraguara.item;

/** Efeitos temporários das garrafadas e de algumas comidas. */
public enum Efeito {
    VENTO("Pés de Vento", 0x7FC8E8), CORUJA("Olhos de Coruja", 0xE8C860), BOTO("Fôlego de Boto", 0xE88FB0),
    ONCA("Força de Onça", 0xE07030), CURA("Cura de Arnica", 0xD84050), PLUMA("Queda de Pluma", 0xF0F0E0);

    public final String nome;
    public final int cor;

    Efeito(String nome, int cor) {
        this.nome = nome;
        this.cor = cor;
    }
}
