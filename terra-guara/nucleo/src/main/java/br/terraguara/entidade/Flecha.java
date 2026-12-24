package br.terraguara.entidade;

import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;

public final class Flecha extends Projetil {
    public float dano = 4;
    public boolean recuperavel = true;
    public boolean presa;
    /** Tremida ao fincar. */
    public int tremor;
    private int px, py, pz, estado, parada;

    public Flecha(Mundo m) {
        super(m);
    }

    @Override
    protected void tick() {
        if (!presa) {
            super.tick();
            if (dano > 7 && !presa) mundo.eventos.particula(Eventos.Particula.CRITICO, x, y, z, 0, 0, 0);
            return;
        }
        if (tremor > 0) tremor--;
        if (mundo.estado(px, py, pz) != estado) {
            presa = false;
            vx = vy = vz = 0;
            return;
        }
        if (++parada > 1200) removida = true;
        Jogador j = mundo.jogador;
        if (recuperavel && tremor == 0 && j != null && j.vivo() && j.encosta(this, 0.5)) {
            Pilha p = new Pilha(Itens.FLECHA, 1);
            if (!j.temLugar(p)) return;
            j.recolher(p);
            mundo.eventos.som("pega", x, y, z, 0.35f, 1.6f);
            removida = true;
        }
    }

    @Override
    protected void aoAcertar(Entidade e) {
        double v = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (e.ferir((float) Math.max(1, dano * Math.min(1, v / 2.6)), dono)) {
            mundo.eventos.som("flecha_acerta", x, y, z, 0.9f, 1f);
            removida = true;
        } else {
            vx *= -0.1;
            vy *= -0.1;
            vz *= -0.1;
        }
    }

    @Override
    protected void aoBater(Mira onde) {
        presa = true;
        tremor = 7;
        px = onde.x;
        py = onde.y;
        pz = onde.z;
        estado = mundo.estado(px, py, pz);
        mundo.eventos.som("flecha_finca", x, y, z, 0.8f, 0.9f + mundo.sorteio.real() * 0.2f);
    }
}
