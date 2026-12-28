package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.mundo.Mundo;

/** Pedregulho arremessado pelo Mapinguari. */
public final class Rocha extends Projetil {
    public Rocha(Mundo m) {
        super(m);
        peso = 0.045f;
        arrasto = 0.995f;
        largura = altura = 0.9f;
    }

    private void estourar() {
        removida = true;
        mundo.eventos.lascas(Blocos.PEDRA_ENCANTADA, x, y, z, 40, 1.6f);
        mundo.eventos.som("quebra_pedra", x, y, z, 1.6f, 0.6f);
        mundo.eventos.tremor(0.25f);
        for (Entidade e : mundo.entidades) {
            if (e != dono && e instanceof Vivo v && v.distancia2(x, y, z) < 5) v.ferir(5, dono);
        }
    }

    @Override
    protected void aoAcertar(Entidade e) {
        if (e == dono) return;
        e.ferir(8, dono);
        estourar();
    }

    @Override
    protected void aoBater(Mira onde) {
        estourar();
    }
}
