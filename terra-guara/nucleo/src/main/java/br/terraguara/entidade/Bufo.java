package br.terraguara.entidade;

import br.terraguara.item.Itens;
import br.terraguara.mundo.Explosao;
import br.terraguara.mundo.Mundo;

/** Sapo coberto de fungos que chega aos pulos, incha e estoura. */
public final class Bufo extends Criatura {
    private static final int PAVIO = 30;
    /** Quanto já inchou, de 0 a {@link #PAVIO}. */
    public int inchaco, inchacoAntes;
    private int espera;

    public Bufo(Mundo m) {
        super(m, "bufo");
        hostil = true;
        vidaCheia(16);
        largura = 0.8f;
        altura = 0.85f;
        velocidade = 0.4f;
    }

    public float inchado(float parcial) {
        return (inchacoAntes + (inchaco - inchacoAntes) * parcial) / PAVIO;
    }

    @Override
    protected void decidir() {
        inchacoAntes = inchaco;
        if (alvo == null && idade % 10 == 0) {
            Jogador j = jogadorPerto(18);
            if (j != null && !j.criativo && enxerga(j)) alvo = j;
        }
        if (alvo instanceof Jogador j && j.criativo) alvo = null;
        if (alvo == null) {
            inchaco = Math.max(0, inchaco - 1);
            if (noChao && sorteio.ate(90) == 0) {
                giro += sorteio.normal() * 90;
                saltar(0.5f);
            }
            return;
        }
        double d = distancia2(alvo);
        olharPara(alvo.x, alvo.olhos(), alvo.z, 20);
        if (d < 8 && enxerga(alvo) || inchaco > 0 && d < 30) {
            if (inchaco == 0) mundo.eventos.som("inchar", x, y, z, 1.2f, 1f);
            if (++inchaco >= PAVIO) {
                removida = true;
                Explosao.explodir(mundo, x, y + 0.4, z, 2.9f, this, true);
            }
            return;
        }
        inchaco = Math.max(0, inchaco - 1);
        if (noChao && --espera <= 0) {
            espera = 10 + sorteio.ate(12);
            saltar(1f);
        }
    }

    private void saltar(float forca) {
        double r = Math.toRadians(giro);
        vx = Math.sin(r) * 0.34 * forca;
        vz = -Math.cos(r) * 0.34 * forca;
        vy = 0.46;
        noChao = false;
        mundo.eventos.som("pulo_bufo", x, y, z, 0.5f, 0.9f + sorteio.real() * 0.2f);
    }

    @Override
    protected void aoPousar(float alt) {}

    @Override
    protected String voz() {
        return "coaxo";
    }

    @Override
    protected String vozDeDor() {
        return "coaxo_dor";
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(Itens.POLVORA, 1, 2);
        if (sorteio.chance(0.3f)) cair("cogumelo_lume", 1, 1);
    }
}
