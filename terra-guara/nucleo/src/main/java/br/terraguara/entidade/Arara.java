package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Voa de árvore em árvore e às vezes deixa cair uma pena. Adora pegar carona em capivara. */
public final class Arara extends Criatura {
    /** 0 vermelha, 1 canindé, 2 azul. */
    public int plumagem;
    public boolean pousada;
    public float asa, asaAntes;
    private int tempo;

    public Arara(Mundo m) {
        super(m, "arara");
        vidaCheia(6);
        largura = 0.45f;
        altura = 0.7f;
        velocidade = 0.34f;
        plumagem = sorteio.ate(3);
        voa = true;
    }

    @Override
    protected void decidir() {
        asaAntes = asa;
        if (montaria != null) {
            pousada = true;
            asa = asaAntes = 0;
            if (--tempo <= 0 || montaria instanceof Capivara c && (c.passageiro != this || c.medo > 0)) decolar();
            return;
        }
        if (pousada) {
            voa = false;
            asa = asaAntes = 0;
            if (sorteio.ate(60) == 0) giro += sorteio.normal() * 60;
            boolean semChao = !mundo.bloco(Mat.piso(x), Mat.piso(y - 0.1), Mat.piso(z)).solido;
            Jogador j = jogadorPerto(4);
            if (--tempo <= 0 || semChao || j != null && !j.agachado && (j.naMao() == null || j.naMao().item != comidaPreferida())) decolar();
            return;
        }
        voa = true;
        asa += 0.75f;
        if (--tempo <= 0 || destinoY == 0) escolherDestino();
        double dx = destinoX - x, dy = destinoY - y, dz = destinoZ - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 0.9) {
            if (mundo.bloco(Mat.piso(destinoX), Mat.piso(destinoY - 0.2), Mat.piso(destinoZ)).solido) {
                pousada = true;
                voa = false;
                tempo = 200 + sorteio.ate(700);
                vx = vz = 0;
                pegarCarona();
            } else {
                tempo = 0;
            }
            return;
        }
        rumo(destinoX, destinoZ, 1f);
        vy += Mat.limitar((float) (dy / Math.max(1, d) * 0.3 - vy), -0.05f, 0.05f);
        if (bateuParede) vy = 0.22;
        if (sorteio.ate(9000) == 0) mundo.soltarItem(x, y, z, new Pilha(Itens.PENA_ARARA, 1));
    }

    private void pegarCarona() {
        for (Entidade e : mundo.entidades) {
            if (e instanceof Capivara c && c.passageiro == null && c.filhote == 0 && !c.selada && distancia2(c) < 9) {
                montar(c);
                tempo = 400 + sorteio.ate(600);
                return;
            }
        }
    }

    void decolar() {
        if (montaria != null) {
            Entidade m = montaria;
            desmontar();
            posicionar(m.x, m.y + m.altura + 0.1, m.z);
        }
        pousada = false;
        voa = true;
        vy = 0.3;
        tempo = 0;
        if (sorteio.chance(0.12f)) mundo.soltarItem(x, y, z, new Pilha(Itens.PENA_ARARA, 1));
        mundo.eventos.som("asas", x, y, z, 0.6f, 1f);
    }

    /** Prefere o alto das árvores; às vezes desce até uma capivara. */
    private void escolherDestino() {
        tempo = 160 + sorteio.ate(120);
        if (sorteio.chance(0.25f)) {
            for (Entidade e : mundo.entidades) {
                if (!(e instanceof Capivara c) || c.passageiro != null || distancia2(c) > 24 * 24) continue;
                destinoX = c.x;
                destinoY = c.y + c.altura;
                destinoZ = c.z;
                return;
            }
        }
        for (int t = 0; t < 10; t++) {
            int px = Mat.piso(x) + sorteio.entre(-18, 18), pz = Mat.piso(z) + sorteio.entre(-18, 18);
            if (!mundo.carregado(px, pz)) continue;
            int py = mundo.chao(px, pz), baixo = mundo.id(px, py - 1, pz);
            if (py > 120 || Math.abs(py - y) > 30) continue;
            boolean copa = Blocos.ehFolha(baixo);
            if (!copa && t < 7) continue;
            destinoX = px + 0.5;
            destinoZ = pz + 0.5;
            destinoY = copa || Blocos.SOLIDO[baixo] ? py : py + 6;
            return;
        }
        destinoX = x + sorteio.normal() * 12;
        destinoZ = z + sorteio.normal() * 12;
        destinoY = Math.min(118, mundo.chao(Mat.piso(x), Mat.piso(z)) + 9);
    }

    @Override
    protected Item comidaPreferida() {
        return Itens.BURITI;
    }

    @Override
    public boolean usar(Jogador j) {
        if (!alimentar(j)) return false;
        if (sorteio.chance(0.6f)) mundo.soltarItem(x, y + 0.3, z, new Pilha(Itens.PENA_ARARA, 1));
        return true;
    }

    @Override
    protected void herdar(Criatura filho) {
        if (filho instanceof Arara a) a.plumagem = plumagem;
    }

    @Override
    protected void aoSofrer(Entidade autor) {
        super.aoSofrer(autor);
        medo = 0;
        if (pousada) decolar();
    }

    @Override
    protected void aoPousar(float alt) {}

    @Override
    protected String voz() {
        return "arara";
    }

    @Override
    protected String vozDeDor() {
        return "arara";
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(Itens.PENA_ARARA, 1, 2);
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        s.writeByte(plumagem);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        plumagem = e.readByte();
    }
}
