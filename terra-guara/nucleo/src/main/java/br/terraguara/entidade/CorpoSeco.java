package br.terraguara.entidade;

import br.terraguara.item.Itens;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;

/** Alma penada que nem a terra quis. Persegue no escuro e se desfaz ao sol. */
public final class CorpoSeco extends Criatura {
    public CorpoSeco(Mundo m) {
        super(m, "corpo_seco");
        hostil = true;
        vidaCheia(20);
        largura = 0.6f;
        altura = 1.9f;
        velocidade = 0.19f;
    }

    @Override
    protected void decidir() {
        if (idade % 10 == 0 && mundo.claridade() > 0.6f && mundo.dimensao == Mundo.TERRA && !naAgua && mundo.clima.chuva < 0.3f
                && mundo.ceuAberto(Mat.piso(x), Mat.piso(olhos()), Mat.piso(z))) {
            fogo = Math.max(fogo, 60);
        }
        if (alvo == null && idade % 10 == 0) {
            Jogador j = jogadorPerto(20);
            if (j != null && !j.criativo && (enxerga(j) || distancia2(j) < 16)) {
                alvo = j;
                mundo.eventos.som("gemido", x, y, z, 1f, 0.9f + sorteio.real() * 0.2f);
            }
        }
        if (alvo instanceof Jogador j && j.criativo) alvo = null;
        if (alvo == null) {
            vagar(100, 8);
            return;
        }
        irPara(alvo.x, alvo.y, alvo.z, 1f);
        andar();
        if (distancia2(alvo) < 9) {
            olharPara(alvo.x, alvo.olhos(), alvo.z, 25);
            rumo(alvo.x, alvo.z, 1f);
        }
        if (morder(alvo, 3.5f, 0.55, 20)) mundo.eventos.som("pancada", x, y, z, 0.8f, 1f);
    }

    @Override
    protected String voz() {
        return "gemido";
    }

    @Override
    protected String vozDeDor() {
        return "gemido_dor";
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(Itens.OSSO, 0, 2);
        cair(Itens.CARNE_SECA, 0, 2);
        if (porJogador && sorteio.chance(0.06f)) cair(sorteio.chance(0.5f) ? Itens.LINGOTE_FERRO : Itens.ESPIGA, 1, 1);
    }
}
