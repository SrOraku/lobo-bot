package br.terraguara.tela;

import br.terraguara.jogo.Teclas;
import java.util.function.Consumer;

/** Caixa de texto do próprio jogo, para quando o sistema não oferece uma. */
public final class TextoTela extends Tela {
    private final String titulo;
    private final StringBuilder texto;
    private final int maximo;
    private final Consumer<String> pronto;

    public TextoTela(String titulo, String inicial, int maximo, Consumer<String> pronto) {
        this.titulo = titulo;
        this.texto = new StringBuilder(inicial);
        this.maximo = maximo;
        this.pronto = pronto;
    }

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        u.veu(0.5f);
        float l = Math.min(p.larg - 40, 380), a = 122, x = (p.larg - l) / 2, y = p.alt * 0.22f;
        u.painel(x, y, l, a);
        p.texto(titulo, x + 18, y + 16, 15, Pincel.TINTA);
        p.papel(x + 16, y + 38, l - 32, 30, 5, 0xFFFFF9E8, Pincel.TINTA, 1.5f);
        String s = texto.toString();
        while (Pincel.largura(s, 14) > l - 56 && s.length() > 1) s = s.substring(1);
        p.texto(s + ((int) (idade * 2) % 2 == 0 ? "|" : ""), x + 25, y + 48, 14, Pincel.TINTA);
        if (u.botao("Cancelar", x + 16, y + a - 40, (l - 40) / 2, 28)) voltar();
        if (u.botao("Pronto", x + 24 + (l - 40) / 2, y + a - 40, (l - 40) / 2, 28, Ui.FORTE, true)) confirmar();
    }

    private void confirmar() {
        jogo.fecharTela();
        pronto.accept(texto.toString().trim());
    }

    @Override
    public boolean tecla(int c) {
        if (c == Teclas.ENTER) confirmar();
        else if (c == Teclas.APAGAR && texto.length() > 0) texto.setLength(texto.length() - 1);
        else if (c == Teclas.ESC) return false;
        return true;
    }

    @Override
    public void letra(char c) {
        if (texto.length() < maximo && Fonte.conhece(c)) texto.append(c);
    }
}
