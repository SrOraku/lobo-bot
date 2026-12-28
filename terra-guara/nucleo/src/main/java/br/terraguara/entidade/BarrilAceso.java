package br.terraguara.entidade;

import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Explosao;
import br.terraguara.mundo.Mundo;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Barril de pólvora com o pavio queimando. */
public final class BarrilAceso extends Entidade {
    public int pavio;

    public BarrilAceso(Mundo m, int pavio) {
        super(m);
        this.pavio = pavio;
        largura = altura = 0.96f;
    }

    @Override
    protected void tick() {
        vy -= 0.04;
        mover(vx, vy, vz);
        vx *= noChao ? 0.7 : 0.98;
        vz *= noChao ? 0.7 : 0.98;
        vy *= 0.98;
        mundo.eventos.particula(idade % 2 == 0 ? Eventos.Particula.FAISCA : Eventos.Particula.FUMACA, x, y + 1.05, z, 0, 0.05, 0);
        if (--pavio > 0) return;
        removida = true;
        Explosao.explodir(mundo, x, y + 0.5, z, 3.8f, this, true);
    }

    @Override
    public boolean miravel() {
        return false;
    }

    @Override
    public String nomeSalvo() {
        return "barril_aceso";
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        s.writeInt(pavio);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        pavio = e.readInt();
    }
}
