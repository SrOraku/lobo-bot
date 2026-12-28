package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.item.Itens;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;

/** Peixe de rio: nada em grupo e se debate fora da água. */
public final class Tambaqui extends Criatura {
    public Tambaqui(Mundo m) {
        super(m, "tambaqui");
        vidaCheia(4);
        largura = 0.45f;
        altura = 0.45f;
        velocidade = 0.2f;
    }

    @Override
    protected void decidir() {
        if (!naAgua) {
            if (noChao) {
                vy = 0.22;
                vx += sorteio.normal() * 0.09;
                vz += sorteio.normal() * 0.09;
                giro += sorteio.normal() * 60;
            }
            if (idade % 20 == 0) ferir(1, null);
            return;
        }
        Jogador j = jogadorPerto(4);
        if (j != null && j.naAgua && medo == 0) {
            destinoX = x + (x - j.x) * 4;
            destinoZ = z + (z - j.z) * 4;
            destinoY = y + sorteio.normal() * 2;
        } else if (sorteio.ate(70) == 0 || bateuParede) {
            for (int t = 0; t < 8; t++) {
                int px = Mat.piso(x) + sorteio.entre(-8, 8), py = Mat.piso(y) + sorteio.entre(-2, 2), pz = Mat.piso(z) + sorteio.entre(-8, 8);
                if (mundo.id(px, py, pz) != Blocos.AGUA || mundo.id(px, py + 1, pz) != Blocos.AGUA) continue;
                destinoX = px + 0.5;
                destinoY = py + 0.3;
                destinoZ = pz + 0.5;
                break;
            }
        }
        double dx = destinoX - x, dz = destinoZ - z;
        if (destinoY != 0 && dx * dx + dz * dz > 0.6) {
            rumo(destinoX, destinoZ, 0.8f);
            vy += Mat.limitar((float) (destinoY - y), -0.3f, 0.3f) * 0.05;
        }
    }

    @Override
    protected void fisica() {
        if (!naAgua) {
            super.fisica();
            return;
        }
        double r = Math.toRadians(giro);
        vx = (vx + Math.sin(r) * frente * 0.022) * 0.88;
        vz = (vz - Math.cos(r) * frente * 0.022) * 0.88;
        vy *= 0.85;
        if (!aguaEm(x, y + altura + 0.1, z) && vy > 0) vy = 0;
        mover(vx, vy, vz);
    }

    @Override
    protected boolean respiraNaAgua() {
        return true;
    }

    @Override
    protected String vozDeDor() {
        return "peixe_dor";
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(fogo > 0 ? Itens.PEIXE_ASSADO : Itens.PEIXE, 1, 1);
    }
}
