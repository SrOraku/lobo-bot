package br.terraguara.entidade;

import br.terraguara.item.Itens;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;

/** Marimbondo gigante: voo nervoso e ferroada rápida. */
public final class Marimbondo extends Criatura {
    private double desvioX, desvioY, desvioZ;
    private int recuo;

    public Marimbondo(Mundo m) {
        super(m, "marimbondo");
        hostil = true;
        vidaCheia(12);
        largura = 0.7f;
        altura = 0.6f;
        velocidade = 0.4f;
        voa = true;
    }

    @Override
    protected void decidir() {
        if (idade % 14 == 0) {
            desvioX = sorteio.normal() * 1.8;
            desvioY = sorteio.normal() * 0.9;
            desvioZ = sorteio.normal() * 1.8;
        }
        if (alvo == null && idade % 10 == 0) {
            Jogador j = jogadorPerto(16);
            if (j != null && !j.criativo && enxerga(j)) alvo = j;
        }
        if (alvo instanceof Jogador j && j.criativo) alvo = null;
        if (alvo == null) {
            int chao = mundo.chao(Mat.piso(x), Mat.piso(z));
            double alto = y > chao + 5 ? -0.02 : mundo.bloco(Mat.piso(x), Mat.piso(y - 1), Mat.piso(z)).solido ? 0.03 : 0;
            vx += desvioX * 0.006;
            vy += alto + desvioY * 0.004;
            vz += desvioZ * 0.006;
            if (vx * vx + vz * vz > 1e-3) rumo(x + vx * 10, z + vz * 10, 0.1f);
            return;
        }
        olharPara(alvo.x, alvo.olhos(), alvo.z, 24);
        if (recuo > 0) {
            recuo--;
            voar(x + (x - alvo.x) * 2 + desvioX, alvo.y + 3.2, z + (z - alvo.z) * 2 + desvioZ, 0.034);
            return;
        }
        double perto = distancia2(alvo) < 9 ? 0.25 : 1;
        voar(alvo.x + desvioX * perto, alvo.y + alvo.altura * 0.55 + desvioY * perto, alvo.z + desvioZ * perto, 0.042);
        if (morder(alvo, 2.5f, 0.35, 18)) {
            recuo = 26;
            mundo.eventos.som("ferroada", x, y, z, 1f, 1f);
        }
    }

    private void voar(double px, double py, double pz, double f) {
        double dx = px - x, dy = py - y, dz = pz - z, d = Math.max(0.6, Math.sqrt(dx * dx + dy * dy + dz * dz));
        vx += dx / d * f;
        vy += dy / d * f + (bateuParede ? 0.04 : 0);
        vz += dz / d * f;
    }

    @Override
    protected void aoPousar(float alt) {}

    @Override
    protected String voz() {
        return "zumbido";
    }

    @Override
    protected String vozDeDor() {
        return "zumbido";
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(Itens.MEL, 0, 1);
        if (sorteio.chance(0.35f)) cair(Itens.SILEX, 1, 1);
    }
}
