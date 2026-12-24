package br.terraguara.entidade;

import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Mundo;

/** Ave grande e corredora dos campos. Bota ovos de vez em quando. */
public final class Ema extends Criatura {
    private int postura;
    /** Bicando o chão. */
    public int bicando;

    public Ema(Mundo m) {
        super(m, "ema");
        vidaCheia(10);
        largura = 0.65f;
        altura = 1.6f;
        velocidade = 0.27f;
        degrau = 1.05f;
        postura = 4000 + sorteio.ate(8000);
    }

    @Override
    protected void decidir() {
        if (bicando > 0) bicando--;
        else if (!indo && sorteio.ate(180) == 0) bicando = 40;
        if (filhote == 0 && --postura <= 0) {
            postura = 6000 + sorteio.ate(9000);
            mundo.soltarItem(x, y + 0.3, z, new Pilha(Itens.OVO, 1));
            mundo.eventos.som("pega", x, y, z, 0.7f, 0.7f);
        }
        Jogador j = jogadorPerto(9);
        if (j != null && j.naMao() != null && j.naMao().item == Itens.ESPIGA) {
            if (distancia2(j) > 5) irPara(j.x, j.y, j.z, 0.55f);
            else parar();
            olharPara(j.x, j.olhos(), j.z, 14);
            andar();
            return;
        }
        if (j != null && j.correndo && distancia2(j) < 16) assustar(j, 60);
        vagar(80, 10);
    }

    @Override
    protected Item comidaPreferida() {
        return Itens.ESPIGA;
    }

    @Override
    public boolean usar(Jogador j) {
        return alimentar(j);
    }

    @Override
    protected String voz() {
        return "ema";
    }

    @Override
    protected String vozDeDor() {
        return "ema_dor";
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(fogo > 0 ? Itens.CARNE_ASSADA : Itens.CARNE, 1, 2);
        cair(Itens.PENA, 1, 3);
    }
}
