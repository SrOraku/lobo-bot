package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.item.Ferramenta;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Causo;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** A criatura mais tranquila do mundo. Amansada com cana e selada, vira montaria e nada muito bem. */
public final class Capivara extends Criatura {
    public boolean mansa, selada;
    /** Sentada ou cochilando. */
    public int descansando;

    public Capivara(Mundo m) {
        super(m, "capivara");
        vidaCheia(14);
        largura = 0.9f;
        altura = 1.0f;
        velocidade = 0.17f;
        degrau = 1.05f;
    }

    @Override
    protected void decidir() {
        if (descansando > 0) {
            descansando--;
            parar();
            return;
        }
        Jogador j = jogadorPerto(8);
        if (j != null && filhote == 0 && j.naMao() != null && j.naMao().item == comidaPreferida()) {
            if (distancia2(j) > 4) irPara(j.x, j.y, j.z, 0.7f);
            else parar();
            olharPara(j.x, j.olhos(), j.z, 12);
            andar();
            return;
        }
        if (mundo.noite() && sorteio.ate(200) == 0 || sorteio.ate(1400) == 0) descansando = 300 + sorteio.ate(500);
        if (!indo && sorteio.ate(220) == 0) procurarAgua();
        vagar(110, 7);
    }

    private void procurarAgua() {
        for (int t = 0; t < 12; t++) {
            int px = Mat.piso(x) + sorteio.entre(-12, 12), pz = Mat.piso(z) + sorteio.entre(-12, 12);
            for (int py = Mat.piso(y) + 1; py > y - 4; py--) {
                if (mundo.id(px, py, pz) != Blocos.AGUA) continue;
                irPara(px + 0.5, py, pz + 0.5, 0.5f);
                return;
            }
        }
    }

    @Override
    protected void conduzido() {
        if (!(passageiro instanceof Vivo v)) return;
        double forca = Math.min(1, Math.hypot(v.frente, v.lado));
        if (forca > 0.1) {
            float quer = v.giro + (float) Math.toDegrees(Math.atan2(v.lado, v.frente));
            giro += Mat.limitar(Mat.anguloCurto(quer - giro), -14, 14);
            frente = (float) forca;
        }
        inclina *= 0.8f;
        descansando = 0;
        pulando = v.pulando && noChao || naAgua && (aguaEm(x, y + altura * 0.55, z) || v.pulando);
    }

    @Override
    protected void fisica() {
        float antes = velocidade;
        if (passageiro != null) velocidade = passageiro instanceof Jogador j && j.querCorrer ? 0.42f : 0.30f;
        super.fisica();
        velocidade = antes;
    }

    @Override
    protected double nadando() {
        return passageiro != null ? 0.062 : 0.03;
    }

    @Override
    protected float forcaDoPulo() {
        return passageiro != null ? 0.5f : 0.42f;
    }

    @Override
    public double assento() {
        return altura * 0.72;
    }

    @Override
    protected Item comidaPreferida() {
        return Itens.porChave("cana");
    }

    @Override
    public boolean usar(Jogador j) {
        Pilha p = j.naMao();
        if (p != null && p.item == comidaPreferida()) {
            if (!mansa && filhote == 0) {
                j.gastarNaMao(1);
                descansando = 0;
                mundo.eventos.som("comer", x, y, z, 0.8f, 1.1f);
                if (sorteio.chance(0.4f)) {
                    mansa = true;
                    coracoes(10);
                    mundo.eventos.aviso("A capivara agora confia em você. Que tal uma sela?");
                }
                return true;
            }
            return alimentar(j);
        }
        if (p != null && p.item == Itens.SELA && filhote == 0 && !selada) {
            if (!mansa) {
                mundo.eventos.aviso("Ela ainda não te conhece. Ofereça cana primeiro.");
                return true;
            }
            selada = true;
            j.gastarNaMao(1);
            mundo.eventos.som("couro", x, y, z, 1f, 1f);
            return true;
        }
        if (j.agachado || filhote > 0) return false;
        if (selada) {
            // Se uma arara estiver de carona, ela cede o lugar.
            if (passageiro instanceof Arara a) a.decolar();
            if (passageiro != null) return false;
            j.montar(this);
            medo = 0;
            mundo.eventos.causo(Causo.CAPIVARA);
            return true;
        }
        if (mansa && (p == null || p.item.ferramenta == Ferramenta.NENHUMA)) {
            mundo.eventos.aviso("Para montar, ela precisa de uma sela.");
            return true;
        }
        return false;
    }

    @Override
    protected void aoSofrer(Entidade autor) {
        descansando = 0;
        super.aoSofrer(autor);
    }

    @Override
    protected String voz() {
        return "capivara";
    }

    @Override
    protected String vozDeDor() {
        return "capivara_dor";
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(fogo > 0 ? Itens.CARNE_ASSADA : Itens.CARNE, 1, 3);
        cair(Itens.COURO, 1, 2);
        if (selada) cair(Itens.SELA, 1, 1);
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        s.writeBoolean(mansa);
        s.writeBoolean(selada);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        mansa = e.readBoolean();
        selada = e.readBoolean();
    }
}
