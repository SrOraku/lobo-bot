package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Regras;

/** Bola de fogo cuspida pelo Boitatá. Dá para rebater com um golpe. */
public final class Brasa extends Projetil {
    public Brasa(Mundo m) {
        super(m);
        peso = 0;
        arrasto = 1;
        largura = altura = 0.45f;
    }

    @Override
    protected void tick() {
        super.tick();
        mundo.eventos.particula(Eventos.Particula.FOGO, x, y + 0.2, z, 0, 0.01, 0);
        if (naAgua || idade > 100) apagar();
    }

    private void apagar() {
        removida = true;
        mundo.eventos.som("chiado", x, y, z, 0.5f, 1.2f);
        for (int i = 0; i < 6; i++) mundo.eventos.particula(Eventos.Particula.FUMACA, x, y, z, mundo.sorteio.normal() * 0.03, 0.04, mundo.sorteio.normal() * 0.03);
    }

    @Override
    protected void aoAcertar(Entidade e) {
        if (e.ferir(4, dono)) e.fogo = Math.max(e.fogo, 90);
        apagar();
    }

    @Override
    protected void aoBater(Mira onde) {
        if (mundo.id(onde.x, onde.y, onde.z) == Blocos.BARRIL_POLVORA) Regras.acenderBarril(mundo, onde.x, onde.y, onde.z);
        apagar();
    }

    @Override
    public boolean miravel() {
        return true;
    }

    @Override
    public boolean ferir(float dano, Entidade autor) {
        if (!(autor instanceof Jogador j)) return false;
        dono = autor;
        double g = Math.toRadians(j.giro), i = Math.toRadians(j.inclina);
        apontar(Math.sin(g) * Math.cos(i), -Math.sin(i), -Math.cos(g) * Math.cos(i), 1.1);
        idade = 0;
        mundo.eventos.som("rebate", x, y, z, 1f, 1f);
        return true;
    }
}
