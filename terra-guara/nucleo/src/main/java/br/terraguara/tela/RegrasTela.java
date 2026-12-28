package br.terraguara.tela;

import br.terraguara.jogo.Partida;

/** Ajustes do mundo aberto. */
public final class RegrasTela extends Tela {
    static final String[] DIFICULDADES = {"Sossego", "Fácil", "Normal", "Valente"};
    static final String[] EXPLICA = {"Sem criaturas hostis, e a fome não aperta.", "Criaturas mais fracas.", "O jogo como foi pensado.", "Criaturas mais fortes e fome sem piedade."};

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        Partida s = jogo.partida;
        u.veu(0.55f);
        float l = Math.min(p.larg - 40, 380), a = 268, x = (p.larg - l) / 2, y = (p.alt - a) / 2, by = y + 44;
        u.painel(x, y, l, a);
        p.texto(Pincel.caber(s.nome(), 17, l - 40), x + 20, y + 16, 17, Pincel.TINTA);
        boolean c = s.jogador.criativo;
        if (u.escolha("Modo", new String[] {"Sobrevivência", "Criativo"}, c ? 1 : 0, x + 20, by, l - 40, 36) != (c ? 1 : 0)) s.modo(!c);
        by += 40;
        int d = u.escolha("Dificuldade", DIFICULDADES, s.mundo.dificuldade, x + 20, by, l - 40, 36);
        if (d != s.mundo.dificuldade) s.dificuldade(d);
        p.texto(Pincel.caber(EXPLICA[d], 11, l - 40), x + 20, by + 37, 11, 0xFF6B5A44);
        by += 54;
        boolean dia = u.chave("O tempo passa", s.mundo.cicloDoDia, x + 20, by, l - 40, 32);
        s.mundo.cicloDoDia = dia;
        by += 36;
        p.texto("Semente", x + 20, by + 6, 13, Pincel.TINTA);
        p.direita(Long.toString(s.mundo.semente), x + l - 20, by + 6, 13, 0xFF6B5A44);
        if (u.botao("Pronto", x + 20, y + a - 44, l - 40, 32, Ui.FORTE, true)) voltar();
    }
}
