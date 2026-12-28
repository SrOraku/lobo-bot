package br.terraguara.tela;

/** Menu do jogo parado. */
public final class PausaTela extends Tela {
    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        u.veu(0.5f);
        float l = Math.min(p.larg - 40, 300), h = 34, passo = 40, a = passo * 5 + 70, x = (p.larg - l) / 2, y = (p.alt - a) / 2;
        u.painel(x, y, l, a);
        p.titulo("Descanso", p.larg / 2, y + 26, 22, Pincel.TINTA, 0);
        float by = y + 50;
        if (u.botao("Continuar", x + 20, by, l - 40, h, Ui.FORTE, true)) voltar();
        by += passo;
        if (u.botao("Causos", Fonte.LIVRO, x + 20, by, (l - 46) / 2, h, Ui.NORMAL, true)) jogo.abrir(new CausosTela());
        if (u.botao("Ajuda", Fonte.AJUDA, x + 26 + (l - 46) / 2, by, (l - 46) / 2, h, Ui.NORMAL, true)) jogo.abrir(new AjudaTela());
        by += passo;
        if (u.botao("Comandos", Fonte.BALAO, x + 20, by, (l - 46) / 2, h, Ui.NORMAL, true)) jogo.trocar(new ComandosTela());
        if (u.botao("Mundo", Fonte.MUNDO, x + 26 + (l - 46) / 2, by, (l - 46) / 2, h, Ui.NORMAL, true)) jogo.abrir(new RegrasTela());
        by += passo;
        if (u.botao("Opções", Fonte.ENGRENAGEM, x + 20, by, l - 40, h, Ui.NORMAL, true)) jogo.abrir(new OpcoesTela());
        by += passo;
        if (u.botao("Salvar e sair", Fonte.CASA, x + 20, by, l - 40, h, Ui.PERIGO, true)) jogo.sairDoMundo();
    }
}
