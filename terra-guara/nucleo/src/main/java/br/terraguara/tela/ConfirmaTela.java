package br.terraguara.tela;

/** Pergunta antes de fazer algo que não tem volta. */
public final class ConfirmaTela extends Tela {
    private final String titulo, texto, sim;
    private final Runnable acao;

    public ConfirmaTela(String titulo, String texto, String sim, Runnable acao) {
        this.titulo = titulo;
        this.texto = texto;
        this.sim = sim;
        this.acao = acao;
    }

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        u.veu(0.55f);
        float l = Math.min(p.larg - 40, 360);
        float a = 84 + Pincel.linhas(texto, 12.5f, l - 40).size() * 17, x = (p.larg - l) / 2, y = (p.alt - a) / 2;
        u.painel(x, y, l, a);
        p.texto(titulo, x + 20, y + 18, 16, Pincel.URUCUM);
        p.paragrafo(texto, x + 20, y + 42, l - 40, 12.5f, Pincel.TINTA);
        if (u.botao("Não", x + 18, y + a - 40, (l - 44) / 2, 28)) voltar();
        if (u.botao(sim, x + 26 + (l - 44) / 2, y + a - 40, (l - 44) / 2, 28, Ui.PERIGO, idade > 0.4f)) {
            jogo.fecharTela();
            acao.run();
        }
    }
}
