package br.terraguara.mundo;

import br.terraguara.util.Mat;
import br.terraguara.util.Sorteio;

/** Sol, chuva e tempestade, com transições suaves. */
public final class Clima {
    public static final int LIMPO = 0, CHUVA = 1, TEMPESTADE = 2;

    public int tipo = LIMPO;
    public int restante = 9000;
    /** Intensidades de 0 a 1 usadas no desenho e no som. */
    public float chuva, trovoada, chuvaAntes;
    /** Quanto de arco-íris ainda aparece depois da chuva (0 a 1). */
    public float arcoIris;

    void tick(Mundo m) {
        Sorteio s = m.sorteio;
        if (--restante <= 0) {
            if (tipo == LIMPO) mudar(s.chance(0.3f) ? TEMPESTADE : CHUVA, 3600 + s.ate(6000));
            else mudar(LIMPO, 12000 + s.ate(18000));
        }
        chuvaAntes = chuva;
        chuva += Mat.limitar((tipo == LIMPO ? 0 : 1) - chuva, -0.006f, 0.006f);
        trovoada += Mat.limitar((tipo == TEMPESTADE ? 1 : 0) - trovoada, -0.006f, 0.006f);
        arcoIris = Math.max(0, arcoIris - 0.0007f);
        if (trovoada > 0.8f && s.ate(260) == 0 && m.jogador != null) {
            int x = Mat.piso(m.jogador.x) + s.entre(-70, 70), z = Mat.piso(m.jogador.z) + s.entre(-70, 70);
            m.raio(x, z);
        }
    }

    public void mudar(int novo, int ticks) {
        if (tipo != LIMPO && novo == LIMPO) arcoIris = 1f;
        tipo = novo;
        restante = ticks;
    }
}
