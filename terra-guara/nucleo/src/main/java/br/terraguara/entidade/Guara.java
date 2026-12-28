package br.terraguara.entidade;

import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Causo;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Lobo-guará: arisco por natureza, fiel depois de conquistado com a fruta dele. */
public final class Guara extends Criatura {
    public boolean manso, sentado;
    /** Uivando: cabeça para o alto. */
    public int uivando;

    public Guara(Mundo m) {
        super(m, "guara");
        vidaCheia(16);
        largura = 0.65f;
        altura = 1.15f;
        velocidade = 0.26f;
        degrau = 1.05f;
    }

    private void amansar() {
        manso = true;
        vidaMax = 28;
        vida = vidaMax;
        medo = 0;
        parar();
    }

    @Override
    protected void decidir() {
        if (uivando > 0) {
            uivando--;
            return;
        }
        if (mundo.noite() && sorteio.ate(2600) == 0) {
            uivando = 50;
            mundo.eventos.som("uivo", x, y, z, 2f, 0.95f + sorteio.real() * 0.1f);
            parar();
            return;
        }
        if (manso) comDono();
        else arisco();
    }

    private void arisco() {
        Jogador j = jogadorPerto(10);
        if (j != null) {
            boolean fruta = j.naMao() != null && j.naMao().item == Itens.FRUTA_LOBO;
            if (fruta) {
                olharPara(j.x, j.olhos(), j.z, 15);
                if (distancia2(j) > 6) {
                    irPara(j.x, j.y, j.z, 0.42f);
                    andar();
                } else {
                    parar();
                }
                return;
            }
            double raio = j.agachado ? 3.2 : 8;
            if (distancia2(j) < raio * raio && !j.criativo) {
                assustar(j, 40);
                return;
            }
        }
        vagar(90, 9);
    }

    private void comDono() {
        Jogador j = mundo.jogador;
        if (sentado) {
            parar();
            if (j != null && distancia2(j) < 60) olharPara(j.x, j.olhos(), j.z, 8);
            return;
        }
        if (alvo == null && j != null) {
            Vivo v = j.alvoDosAmigos;
            if (v != null && v.vivo() && v != this && !(v instanceof Guara g && g.manso) && !(v instanceof Bufo)) alvo = v;
        }
        if (alvo != null) {
            if (distancia2(alvo) > 26 * 26 || alvo.y > y + 6) {
                alvo = null;
            } else {
                irPara(alvo.x, alvo.y, alvo.z, 1f);
                andar();
                olharPara(alvo.x, alvo.olhos(), alvo.z, 30);
                if (morder(alvo, 5, 0.9, 14)) mundo.eventos.som("mordida", x, y, z, 0.8f, 1f);
                return;
            }
        }
        if (j == null) {
            vagar(90, 7);
            return;
        }
        double d = distancia2(j);
        if (d > 18 * 18 && j.noChao) {
            irAoDono(j);
        } else if (d > 5.5 * 5.5 || indo && d > 9) {
            irPara(j.x, j.y, j.z, d > 100 ? 1f : 0.7f);
            andar();
        } else {
            olharPara(j.x, j.olhos(), j.z, 6);
            vagar(160, 4);
        }
    }

    /** Aparece perto do dono quando ficou muito para trás ou foi chamado pelo berrante. */
    void irAoDono(Jogador j) {
        for (int t = 0; t < 12; t++) {
            int px = Mat.piso(j.x) + sorteio.entre(-3, 3), pz = Mat.piso(j.z) + sorteio.entre(-3, 3), py = Mat.piso(j.y);
            for (int i = 1; i >= -1; i--) {
                if (!mundo.cabeEmPe(px, py + i, pz) || Math.abs(px + 0.5 - j.x) < 1.2 && Math.abs(pz + 0.5 - j.z) < 1.2) continue;
                posicionar(px + 0.5, py + i, pz + 0.5);
                parar();
                return;
            }
        }
    }

    @Override
    protected Item comidaPreferida() {
        return Itens.FRUTA_LOBO;
    }

    @Override
    public boolean usar(Jogador j) {
        Pilha p = j.naMao();
        if (!manso) {
            if (p == null || p.item != Itens.FRUTA_LOBO) return false;
            j.gastarNaMao(1);
            mundo.eventos.som("comer", x, y, z, 0.8f, 1.2f);
            if (sorteio.chance(0.4f)) {
                amansar();
                coracoes(12);
                mundo.eventos.som("guara_feliz", x, y, z, 1f, 1f);
                mundo.eventos.aviso("O guará agora é seu companheiro.");
                mundo.eventos.causo(Causo.GUARA);
            }
            return true;
        }
        if (p != null && p.item == Itens.CARNE && vida < vidaMax) {
            j.gastarNaMao(1);
            curar(8);
            coracoes(3);
            mundo.eventos.som("comer", x, y, z, 0.8f, 1.2f);
            return true;
        }
        if (alimentar(j)) return true;
        sentado = !sentado;
        parar();
        mundo.eventos.aviso(sentado ? "O guará vai esperar aqui." : "O guará vai com você.");
        return true;
    }

    @Override
    protected void aoSofrer(Entidade autor) {
        mundo.eventos.som("guara_dor", x, y, z, 0.9f, 0.95f + sorteio.real() * 0.15f);
        sentado = false;
        if (manso) {
            if (autor instanceof Vivo v && !(v instanceof Jogador)) alvo = v;
        } else if (autor != null) {
            assustar(autor, 160);
        }
    }

    @Override
    protected float reduzir(float dano, Entidade autor) {
        return manso && autor instanceof Jogador ? dano * 0.25f : dano;
    }

    @Override
    protected void herdar(Criatura filho) {
        if (filho instanceof Guara g) g.amansar();
    }

    @Override
    protected String voz() {
        return sorteio.chance(0.5f) ? "guara" : null;
    }

    @Override
    protected void aoMorrer(Entidade autor) {
        super.aoMorrer(autor);
        if (manso) mundo.eventos.aviso("Seu guará se foi...");
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        s.writeBoolean(manso);
        s.writeBoolean(sentado);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        manso = e.readBoolean();
        sentado = e.readBoolean();
        if (manso) vidaMax = 28;
    }
}
