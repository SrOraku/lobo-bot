package br.terraguara.entidade;

import br.terraguara.mundo.Causo;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;

/** Rojão de São João: sobe assobiando e se abre em estrelas. */
public final class Rojao extends Entidade {
    private final int dura;

    public Rojao(Mundo m) {
        super(m);
        largura = altura = 0.25f;
        dura = 24 + m.sorteio.ate(14);
        inclina = inclinaAntes = -90;
    }

    @Override
    protected void tick() {
        vy = Math.min(1.1, vy + 0.05);
        vx = vx * 1.02 + mundo.sorteio.normal() * 0.004;
        vz = vz * 1.02 + mundo.sorteio.normal() * 0.004;
        mover(vx, vy, vz);
        if (idade == 1) mundo.eventos.som("rojao_sobe", x, y, z, 1.4f, 1f);
        mundo.eventos.particula(Eventos.Particula.FAISCA, x, y, z, 0, -0.08, 0);
        if (idade < dura && !bateuCabeca) return;
        removida = true;
        mundo.eventos.fogos(x, y, z, mundo.sorteio.ate(1 << 20));
        mundo.eventos.som("rojao_estoura", x, y, z, 5f, 0.9f + mundo.sorteio.real() * 0.2f);
        mundo.eventos.causo(Causo.ROJAO);
        for (Entidade e : mundo.entidades) if (e instanceof Criatura c && c.hostil && c.distancia2(this) < 16) c.ferir(6, null);
    }

    @Override
    public boolean miravel() {
        return false;
    }

    @Override
    public boolean persistente() {
        return false;
    }

    @Override
    public String nomeSalvo() {
        return "";
    }
}
