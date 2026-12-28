package br.terraguara.tela;

import br.terraguara.jogo.Comandos;
import br.terraguara.jogo.Teclas;
import java.util.List;

/** Comandos escritos ou por botão, para brincar com o mundo. */
public final class ComandosTela extends Tela {
    private static final String[][] ATALHOS = {
        {"Amanhecer", "/dia"}, {"Entardecer", "/tempo 11300"}, {"Anoitecer", "/noite"}, {"Tempo limpo", "/limpar"}, {"Chuva", "/chuva"}, {"Temporal", "/temporal"},
        {"Arco-íris", "/arco"}, {"Curar", "/curar"}, {"Ir ao arraial", "/ir arraial"}, {"Ir ao início", "/ir inicio"}, {"Criativo", "/modo criativo"}, {"Sobrevivência", "/modo sobrevivencia"}
    };
    private final StringBuilder linha = new StringBuilder("/");
    private int historico = -1;

    @Override
    public boolean pausa() {
        return false;
    }

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        u.veu(0.40f);
        float l = Math.min(p.larg - 24, 520), a = Math.min(p.alt - 14, 300), x = (p.larg - l) / 2, y = (p.alt - a) / 2;
        u.painel(x, y, l, a);
        p.texto("Comandos", x + 16, y + 15, 17, Pincel.TINTA);
        int cols = l > 420 ? 4 : 3;
        float cw = (l - 28) / cols, by = y + 38;
        for (int i = 0; i < ATALHOS.length; i++) {
            if (u.botao(ATALHOS[i][0], x + 14 + i % cols * cw, by + i / cols * 31, cw - 5, 27)) {
                executar(ATALHOS[i][1]);
                if (jogo.telaAtual() != this) return;
            }
        }
        by += (ATALHOS.length + cols - 1) / cols * 31 + 5;
        float ch = y + a - 44 - by;
        List<String> r = Comandos.HISTORICO;
        int cabem = (int) (ch / 14);
        for (int i = Math.max(0, r.size() - cabem), k = 0; i < r.size(); i++, k++) p.texto(Pincel.caber(r.get(i), 11, l - 34), x + 17, by + 3 + k * 14, 11, r.get(i).startsWith("/") ? Pincel.TINTA : 0xFF6B5A44);
        if (r.isEmpty()) p.paragrafo("Escreva /ajuda para ver tudo. Exemplos: /dar topazio 5, /ir 100 80 -40, /chamar capivara.", x + 17, by + 4, l - 34, 11.5f, 0xFF6B5A44);
        float ly = y + a - 40;
        if (u.toque) {
            if (u.botao("Escrever um comando", Fonte.LAPIS, x + 14, ly, l - 28, 28, Ui.FORTE, true)) jogo.pedirTexto("Comando", "/", 80, this::executar);
        } else {
            p.papel(x + 14, ly, l - 28, 28, 5, 0xFFFFF9E8, Pincel.TINTA, 1.5f);
            p.texto(linha + ((int) (idade * 2) % 2 == 0 ? "|" : ""), x + 22, ly + 9.5f, 13, Pincel.TINTA);
        }
        if (u.botaoIcone(Fonte.FECHAR, x + l - 21, y - 5, 27, Ui.PERIGO, true)) jogo.fecharTela();
    }

    private void executar(String s) {
        if (s.isBlank() || s.equals("/")) return;
        if (Comandos.executar(jogo, s.trim()) && jogo.telaAtual() == this) jogo.fecharTela();
    }

    @Override
    public boolean tecla(int c) {
        List<String> h = Comandos.USADOS;
        if (c == Teclas.ENTER) {
            String s = linha.toString();
            linha.setLength(0);
            linha.append('/');
            historico = -1;
            executar(s);
        } else if (c == Teclas.APAGAR) {
            if (linha.length() > 0) linha.setLength(linha.length() - 1);
        } else if ((c == Teclas.CIMA || c == Teclas.BAIXO) && !h.isEmpty()) {
            historico = c == Teclas.CIMA ? historico < 0 ? h.size() - 1 : Math.max(0, historico - 1) : Math.min(h.size() - 1, historico + 1);
            linha.setLength(0);
            linha.append(h.get(historico));
        } else if (c == Teclas.TAB) {
            String s = Comandos.completar(linha.toString());
            linha.setLength(0);
            linha.append(s);
        } else {
            return c != Teclas.ESC;
        }
        return true;
    }

    @Override
    public void letra(char c) {
        if (linha.length() < 80 && Fonte.conhece(c)) linha.append(c);
    }
}
