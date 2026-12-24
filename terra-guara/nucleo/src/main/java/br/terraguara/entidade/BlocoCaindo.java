package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Regras;
import br.terraguara.util.Mat;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Areia, cascalho e afins enquanto despencam. */
public final class BlocoCaindo extends Entidade {
    public int estado;

    public BlocoCaindo(Mundo m, int estado) {
        super(m);
        this.estado = estado;
        largura = altura = 0.98f;
    }

    @Override
    protected void tick() {
        vy = Math.max(-1.6, vy - 0.04);
        mover(0, vy, 0);
        if (!noChao && idade < 900) return;
        removida = true;
        int bx = Mat.piso(x), by = Mat.piso(y + 0.1), bz = Mat.piso(z);
        if (idade < 900 && Regras.atravessaCaindo(mundo, bx, by, bz)) {
            if (mundo.id(bx, by, bz) != 0 && !Blocos.AGUADO[mundo.id(bx, by, bz)]) mundo.quebrar(bx, by, bz, null, true);
            mundo.definir(bx, by, bz, estado);
            mundo.eventos.som("passo_" + Blocos.de(estado).material.name().toLowerCase(java.util.Locale.ROOT), x, y, z, 0.8f, 0.7f);
            mundo.eventos.lascas(estado, x, y + 0.1, z, 6, 0.4f);
        } else {
            Item i = Itens.deBloco(estado);
            if (i != null) mundo.soltarItem(x, y + 0.3, z, new Pilha(i, 1));
        }
    }

    @Override
    public boolean miravel() {
        return false;
    }

    @Override
    public String nomeSalvo() {
        return "caindo";
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        s.writeInt(estado);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        estado = e.readInt();
    }
}
