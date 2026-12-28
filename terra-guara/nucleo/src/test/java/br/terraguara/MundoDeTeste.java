package br.terraguara;

import br.terraguara.bloco.Blocos;
import br.terraguara.mundo.Bioma;
import br.terraguara.mundo.Chunk;
import br.terraguara.mundo.Clima;
import br.terraguara.mundo.Gerador;
import br.terraguara.mundo.Luz;
import br.terraguara.mundo.Mundo;

/** Mundo plano e pequeno, sem criaturas espontâneas, para testar regras isoladas. */
final class MundoDeTeste {
    static final int CHAO = 40;

    private MundoDeTeste() {}

    static Mundo plano(int raio) {
        Mundo m = new Mundo(1, Mundo.TERRA, new Clima(), new Plano());
        m.nascemCriaturas = false;
        m.cicloDoDia = false;
        m.tempo = 6000;
        for (int cz = -raio; cz <= raio; cz++) for (int cx = -raio; cx <= raio; cx++) m.receber(m.gerador.gerar(cx, cz));
        return m;
    }

    static void ticks(Mundo m, int n) {
        for (int i = 0; i < n; i++) m.tick(4);
    }

    private static final class Plano implements Gerador {
        @Override
        public Chunk gerar(int cx, int cz) {
            Chunk c = new Chunk(cx, cz);
            for (int z = 0; z < 16; z++) {
                for (int x = 0; x < 16; x++) {
                    c.escrever(x, 0, z, Blocos.ROCHA_MAE);
                    for (int y = 1; y < CHAO - 1; y++) c.escrever(x, y, z, Blocos.PEDRA);
                    c.escrever(x, CHAO - 1, z, Blocos.GRAMA);
                    c.bioma[z * 16 + x] = (byte) Bioma.CERRADO.ordinal();
                }
            }
            c.povoado = true;
            c.recontar();
            Luz.inicial(c);
            return c;
        }

        @Override
        public Bioma biomaEm(int x, int z) {
            return Bioma.CERRADO;
        }

        @Override
        public int[] pontoInicial() {
            return new int[] {0, CHAO, 0};
        }
    }
}
