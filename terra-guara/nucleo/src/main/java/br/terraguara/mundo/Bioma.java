package br.terraguara.mundo;

/** Regiões do mundo, inspiradas nos biomas brasileiros, mais o Encante. */
public enum Bioma {
    OCEANO("Mar Aberto", 0x7FA84A, 0x1F6F8F), PRAIA("Praia", 0x93B050, 0x2C93A3), CERRADO("Cerrado", 0xA9B24A, 0x3A7F8C),
    MATA("Mata Alta", 0x4E9A36, 0x2F6A5C), ARAUCARIAS("Campos de Araucária", 0x6FA052, 0x35718F),
    CAATINGA("Caatinga", 0xB8A552, 0x4B8A80), LENCOIS("Lençóis", 0xB9BE6A, 0x35B8C4), PANTANAL("Pantanal", 0x7FAA3C, 0x4C7A62),
    CHAPADA("Chapada", 0xA0AC48, 0x3A8A98), SERRA("Serra", 0x86A45A, 0x376F8C), ENCANTE("O Encante", 0x3FC7A0, 0x36C9C0);

    public static final Bioma[] TODOS = values();

    public final String nome;
    public final int capim, agua;

    Bioma(String nome, int capim, int agua) {
        this.nome = nome;
        this.capim = capim;
        this.agua = agua;
    }
}
