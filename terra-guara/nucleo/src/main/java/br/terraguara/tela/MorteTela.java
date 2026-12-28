package br.terraguara.tela;

/** Quando a vida acaba. */
public final class MorteTela extends Tela {
    private static final String[] FRASES = {"Essa história termina aqui. Ou não.", "Até o lobo-guará tropeça.", "O mato engoliu mais um.", "Vai virar causo na fogueira."};
    private final String frase = FRASES[(int) (Math.random() * FRASES.length)];

    @Override
    public boolean pausa() {
        return false;
    }

    @Override
    public void voltar() {}

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        p.alfa = Math.min(1, idade * 1.4f);
        u.veu(0.35f);
        p.titulo("Você se foi", p.larg / 2, p.alt * 0.27f, 44, Pincel.PAPEL, Pincel.TINTA);
        p.centroContornado(frase, p.larg / 2, p.alt * 0.40f, 14, Pincel.PAPEL, Pincel.TINTA);
        p.centroContornado("Suas coisas ficaram no lugar da queda.", p.larg / 2, p.alt * 0.40f + 22, 12, 0xFFD9C79C, Pincel.TINTA);
        float l = 230, x = (p.larg - l) / 2, y = p.alt * 0.56f;
        boolean ja = idade > 0.9f;
        if (u.botao("Renascer", Fonte.CORACAO, x, y, l, 38, Ui.FORTE, ja)) {
            jogo.fecharTela();
            jogo.partida.renascer();
        }
        if (u.botao("Sair do mundo", x, y + 46, l, 34, Ui.NORMAL, ja)) {
            jogo.partida.renascer();
            jogo.sairDoMundo();
        }
        p.alfa = 1;
    }
}
