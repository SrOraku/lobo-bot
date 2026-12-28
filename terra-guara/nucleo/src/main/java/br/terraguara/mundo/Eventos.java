package br.terraguara.mundo;

/** O que a simulação avisa para o resto do jogo: sons, partículas, conquistas. Tudo vazio por padrão, para testes. */
public interface Eventos {
    Eventos NENHUM = new Eventos() {};

    default void som(String nome, double x, double y, double z, float volume, float tom) {}

    /** Pedacinhos do bloco voando. */
    default void lascas(int estado, double x, double y, double z, int qtd, float forca) {}

    default void particula(Particula tipo, double x, double y, double z, double vx, double vy, double vz) {}

    default void aviso(String texto) {}

    default void causo(Causo causo) {}

    default void tremor(float forca) {}

    default void clarao(double x, double z) {}

    /** Estouro colorido de um rojão. */
    default void fogos(double x, double y, double z, int semente) {}

    /** Pede para abrir a tela de um bloco: "bancada", "forno", "bau". */
    default void abrir(String tela, int x, int y, int z) {}

    default void trocar(br.terraguara.entidade.Mascate mascate) {}

    /** O jogador atravessou um portal. */
    default void viajar(int dimensao) {}

    /** Vibração curta no aparelho, quando houver. */
    default void toque(int forca) {}

    enum Particula {
        FUMACA, FAISCA, BOLHA, CORACAO, RESPINGO, POEIRA, ENCANTO, FOLHA, CRITICO, NOTA, FOGO, CHUVA, ESTRELA, VAGALUME, SOPRO
    }
}
