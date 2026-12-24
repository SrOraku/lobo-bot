package br.terraguara.entidade;

import br.terraguara.item.Pilha;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Pilha de itens caída no chão: boia, se junta com as iguais e é atraída pelo jogador. */
public final class ItemSolto extends Entidade {
    private static final int DURACAO = 6000;

    public Pilha pilha;
    /** Ticks até poder ser recolhido. */
    public int espera = 12;

    public ItemSolto(Mundo m, Pilha p) {
        super(m);
        pilha = p;
        largura = altura = 0.25f;
    }

    @Override
    protected void tick() {
        if (pilha == null || pilha.qtd <= 0 || idade > DURACAO) {
            removida = true;
            return;
        }
        if (espera > 0) espera--;
        if (naLava) {
            mundo.eventos.som("chiado", x, y, z, 0.5f, 1.3f);
            mundo.eventos.particula(Eventos.Particula.FUMACA, x, y + 0.2, z, 0, 0.05, 0);
            removida = true;
            return;
        }
        Jogador j = mundo.jogador;
        if (espera == 0 && j != null && j.vivo()) atrair(j);
        if (removida) return;
        if (naAgua) {
            vx *= 0.94;
            vz *= 0.94;
            vy = Math.min(vy * 0.9 + 0.02, 0.07);
        } else {
            vy -= 0.04;
        }
        if (!cabe(x, y, z)) vy = 0.12;
        mover(vx, vy, vz);
        double atrito = noChao ? 0.6 : 0.98;
        vx *= atrito;
        vz *= atrito;
        vy *= 0.98;
        if ((idade + (int) (x * 7)) % 25 == 0) juntar();
    }

    private void atrair(Jogador j) {
        double dx = j.x - x, dy = j.y + 0.6 - y, dz = j.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > 2.6 || !j.temLugar(pilha)) return;
        if (d < 1.15) {
            int antes = pilha.qtd;
            j.recolher(pilha);
            if (pilha.qtd < antes) mundo.eventos.som("pega", x, y, z, 0.35f, 1.4f + mundo.sorteio.real() * 0.6f);
            if (pilha.qtd <= 0) removida = true;
            return;
        }
        double f = 0.09 * (1.4 - d / 2.6);
        vx += dx / d * f;
        vy += dy / d * f + (noChao ? 0.05 : 0.02);
        vz += dz / d * f;
    }

    private void juntar() {
        if (pilha.item.maximo == 1) return;
        for (Entidade e : mundo.entidades) {
            if (e == this || e.removida || !(e instanceof ItemSolto o) || !o.pilha.combina(pilha) || distancia2(o) > 1) continue;
            if (o.pilha.qtd + pilha.qtd > pilha.item.maximo) continue;
            pilha.qtd += o.pilha.qtd;
            idade = Math.min(idade, o.idade);
            o.removida = true;
        }
    }

    @Override
    public boolean ferir(float dano, Entidade autor) {
        if (dano > 4) removida = true;
        return false;
    }

    @Override
    public boolean miravel() {
        return false;
    }

    @Override
    public String nomeSalvo() {
        return "item";
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        Pilha.gravar(s, pilha);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        pilha = Pilha.ler(e);
    }
}
