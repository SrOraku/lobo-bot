package br.terraguara.entidade;

import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Causo;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import br.terraguara.util.Sorteio;

/** Boia da vara de pesca: flutua, espera e afunda quando algo morde. */
public final class Boia extends Projetil {
    private int espera = -1;
    /** Ticks restantes para puxar enquanto o peixe está na linha. */
    public int fisgada;
    private Entidade preso;

    public Boia(Mundo m) {
        super(m);
        peso = 0.04f;
        arrasto = 0.95f;
    }

    @Override
    protected void tick() {
        Jogador j = dono instanceof Jogador d ? d : null;
        if (j == null || !j.vivo() || j.naMao() == null || j.naMao().item != Itens.VARA || distancia2(j) > 34 * 34) {
            removida = true;
            if (j != null && j.boia == this) j.boia = null;
            return;
        }
        if (preso != null) {
            if (preso.removida) preso = null;
            else posicionar(preso.x, preso.y + preso.altura * 0.7, preso.z);
            return;
        }
        if (!naAgua) {
            if (!noChao) super.tick();
            return;
        }
        double fundo = Mat.piso(y) + 0.88 - y;
        if (mundo.id(Mat.piso(x), Mat.piso(y) + 1, Mat.piso(z)) == br.terraguara.bloco.Blocos.AGUA) fundo += 1;
        vy += (fundo - 0.1) * 0.06 - vy * 0.25;
        vx *= 0.8;
        vz *= 0.8;
        mover(vx, vy, vz);
        pescar();
    }

    private void pescar() {
        Sorteio s = mundo.sorteio;
        if (fisgada > 0) {
            fisgada--;
            return;
        }
        if (espera < 0) espera = s.entre(90, 340) - (mundo.clima.chuva > 0.4f ? 60 : 0);
        if (espera > 0 && espera < 26 && idade % 3 == 0) {
            double a = s.real() * Math.PI * 2, d = espera * 0.09;
            mundo.eventos.particula(Eventos.Particula.RESPINGO, x + Math.cos(a) * d, y + 0.1, z + Math.sin(a) * d, 0, 0.04, 0);
        }
        if (--espera > 0) return;
        espera = -1;
        fisgada = 26;
        vy -= 0.34;
        mundo.eventos.som("fisgada", x, y, z, 1f, 1f);
        mundo.eventos.toque(2);
        for (int i = 0; i < 14; i++) mundo.eventos.particula(Eventos.Particula.RESPINGO, x, y + 0.1, z, s.normal() * 0.06, 0.12 + s.real() * 0.1, s.normal() * 0.06);
    }

    /** Recolhe a linha, trazendo o que tiver mordido. */
    void recolher(Jogador j) {
        removida = true;
        j.boia = null;
        double dx = j.x - x, dy = j.olhos() - y, dz = j.z - z, d = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
        if (preso != null) {
            preso.vx += dx * 0.11;
            preso.vy += dy * 0.11 + 0.2;
            preso.vz += dz * 0.11;
            return;
        }
        if (fisgada <= 0) return;
        ItemSolto i = mundo.soltarItem(x, y + 0.3, z, sortear());
        i.vx = dx * 0.085;
        i.vy = dy * 0.085 + Math.sqrt(d) * 0.075;
        i.vz = dz * 0.085;
        i.espera = 4;
        mundo.eventos.causo(Causo.PESCA);
    }

    private Pilha sortear() {
        Sorteio s = mundo.sorteio;
        float r = s.real();
        if (r < 0.74f) return new Pilha(Itens.PEIXE, 1);
        if (r < 0.80f) return new Pilha(Itens.GARRAFA, 1);
        if (r < 0.85f) return new Pilha(Itens.FIBRA, s.entre(1, 3));
        if (r < 0.89f) return new Pilha(Itens.porChave("vitoria_regia"), 1);
        if (r < 0.93f) return new Pilha(Itens.COURO, 1);
        if (r < 0.96f) return new Pilha(Itens.LASCA_AMETISTA, s.entre(1, 3));
        if (r < 0.98f) return new Pilha(Itens.LINGOTE_OURO, 1);
        return new Pilha(s.chance(0.5f) ? Itens.SELA : Itens.TOPAZIO, 1);
    }

    @Override
    protected void aoAcertar(Entidade e) {
        if (e == dono || !(e instanceof Vivo)) return;
        preso = e;
        vx = vy = vz = 0;
    }

    @Override
    protected void aoBater(Mira onde) {
        vx = vz = 0;
        vy = 0;
        noChao = true;
    }
}
