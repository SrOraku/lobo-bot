package br.terraguara.jogo;

/** Observa o ritmo do desenho e, se o celular não estiver dando conta, diz quando vale a pena deixar o jogo mais leve. */
final class Alivio {
    /** Segundos sem medir depois de entrar no mundo ou de mudar um ajuste: montar o terreno pesa e passa logo. */
    private static final float ESPERA = 8;
    /** Segundos de cada medida, e o mínimo de quadros por segundo aceitável. */
    private static final float JANELA = 6, MINIMO = 26;

    private float espera = ESPERA, tempo;
    private int quadros;

    void recomecar() {
        espera = ESPERA;
        tempo = 0;
        quadros = 0;
    }

    /** Conta um quadro de jogo; verdadeiro quando os últimos segundos foram lentos demais. */
    boolean contar(float dt) {
        if (espera > 0) {
            espera -= dt;
            return false;
        }
        tempo += dt;
        quadros++;
        if (tempo < JANELA) return false;
        boolean lento = quadros / tempo < MINIMO;
        tempo = 0;
        quadros = 0;
        if (lento) espera = ESPERA;
        return lento;
    }

    /** Deixa os ajustes um passo mais leves; falso se já estão no mínimo. */
    static boolean passo(Opcoes o) {
        if (o.qualidade > 0) o.qualidade--;
        else if (o.alcance > 3) o.alcance = Math.max(3, o.alcance - (o.alcance > 6 ? 2 : 1));
        else return false;
        return true;
    }
}
