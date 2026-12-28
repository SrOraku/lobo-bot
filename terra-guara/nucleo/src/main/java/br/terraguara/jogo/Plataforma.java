package br.terraguara.jogo;

import java.io.File;
import java.util.function.Consumer;

/** O que o jogo pede ao aparelho. O aplicativo Android responde por isto. */
public interface Plataforma {
    /** Pasta onde ficam os mundos e as opções. */
    File pasta();

    /** Verdadeiro se o jogo é controlado por toque. */
    boolean toque();

    /** Pontos da tela por dp, para os botões terem tamanho de dedo em qualquer tela. */
    float densidade();

    /** Margens que o sistema ocupa (furo da câmera, cantos), em pontos: esquerda, cima, direita, baixo. */
    int[] margens();

    /**
     * Abre o teclado do sistema para escrever um texto. Devolve falso se não der, e então o próprio jogo mostra uma
     * caixa de texto. A resposta pode chegar de qualquer thread.
     */
    boolean pedirTexto(String titulo, String inicial, int maximo, Consumer<String> pronto);

    /** Deixa a pessoa escolher onde guardar uma cópia do mundo que está em {@code pasta}. O resultado chega por {@link Jogo#recado}. */
    void guardarCopia(File pasta, String nome);

    /** Deixa a pessoa escolher uma cópia guardada. Se der certo, chama {@link Jogo#mundoChegou}. */
    void trazerCopia();

    /** Vibração curta: 1 leve, 2 média, 3 forte. */
    void vibrar(int forca);

    /** Com um mouse ligado ao celular: prende a seta enquanto se joga, para ele virar o olhar. */
    void prenderMouse(boolean preso);

    /** Aparelho com pouca memória ou poucos núcleos: começa com ajustes mais leves. */
    boolean modesto();

    void sair();
}
