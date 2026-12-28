package br.terraguara.tela;

import br.terraguara.jogo.Jogo;

/** Uma janela do jogo. Fica numa pilha: a de cima recebe os toques. */
public abstract class Tela {
    protected Jogo jogo;
    /** Segundos desde que abriu, para as animações de entrada. */
    protected float idade;

    public final void ligar(Jogo j) {
        jogo = j;
        abriu();
    }

    protected void abriu() {}

    public void fechou() {}

    /** Desenha e responde aos toques. */
    public abstract void quadro(Ui u);

    /** O mundo para de andar enquanto esta tela está aberta. */
    public boolean pausa() {
        return true;
    }

    /** Cobre tudo: não precisa desenhar o mundo atrás. */
    public boolean cobre() {
        return false;
    }

    /** Tecla de voltar do celular ou Esc. */
    public void voltar() {
        jogo.fecharTela();
    }

    /** Devolve verdadeiro se usou a tecla. */
    public boolean tecla(int codigo) {
        return false;
    }

    public void letra(char c) {}

    public final void envelhecer(float dt) {
        idade += dt;
    }
}
