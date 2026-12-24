package br.terraguara.tela;

import java.util.Random;

/** Criação de um mundo. */
public final class NovoMundoTela extends Tela {
    private static final String[] NOMES = {"Sertão Azul", "Chapada Nova", "Vale do Ipê", "Terra de Causos", "Beira-Rio", "Mata Funda", "Boa Esperança", "Morro do Guará", "Lagoa Clara", "Recanto do Boi"};
    private String nome = NOMES[new Random().nextInt(NOMES.length)], semente = "";
    private boolean criativo;
    private int dificuldade = 2;

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        u.veu(0.45f);
        float l = Math.min(p.larg - 30, 420), a = 282, x = (p.larg - l) / 2, y = (p.alt - a) / 2, w = l - 40, by = y + 46;
        u.painel(x, y, l, a);
        p.titulo("Mundo novo", x + l / 2, y + 26, 21, Pincel.TINTA, 0);
        p.texto("Nome", x + 20, by + 12, 13, Pincel.TINTA);
        if (u.botao(nome, Fonte.LAPIS, x + 20 + w * 0.32f, by, w * 0.68f, 32, Ui.NORMAL, true)) jogo.pedirTexto("Nome do mundo", nome, 24, s -> nome = s.isBlank() ? nome : s);
        by += 38;
        p.texto("Semente", x + 20, by + 12, 13, Pincel.TINTA);
        if (u.botao(semente.isEmpty() ? "ao acaso" : semente, Fonte.LAPIS, x + 20 + w * 0.32f, by, w * 0.68f, 32, Ui.NORMAL, true)) jogo.pedirTexto("Semente (número ou palavra)", semente, 24, s -> semente = s);
        by += 42;
        if (u.botao("Sobrevivência", Fonte.CORACAO, x + 20, by, w / 2 - 3, 36, criativo ? Ui.NORMAL : Ui.FORTE, true)) criativo = false;
        if (u.botao("Criativo", Fonte.ESTRELA, x + 23 + w / 2, by, w / 2 - 3, 36, criativo ? Ui.FORTE : Ui.NORMAL, true)) criativo = true;
        by += 42;
        p.centro(criativo ? "Blocos à vontade, sem fome e com voo." : "Junte recursos, plante, lute e descubra o Encante.", x + l / 2, by + 3, 11.5f, 0xFF6B5A44);
        by += 14;
        dificuldade = u.escolha("Dificuldade", RegrasTela.DIFICULDADES, dificuldade, x + 20, by, w, 36);
        by += 46;
        if (u.botao("Voltar", x + 20, by, w * 0.36f, 36)) voltar();
        if (u.botao("Criar mundo", Fonte.CERTO, x + 26 + w * 0.36f, by, w * 0.64f - 6, 36, Ui.FORTE, true)) jogo.criarMundo(nome, sementeDe(semente), criativo, dificuldade);
    }

    /** Aceita número, palavra ou nada. */
    static long sementeDe(String s) {
        s = s.trim();
        if (s.isEmpty()) return new Random().nextLong() >> 16;
        try {
            return Long.parseLong(s);
        } catch (NumberFormatException e) {
            long h = 7;
            for (char c : s.toCharArray()) h = h * 131 + c;
            return h;
        }
    }
}
