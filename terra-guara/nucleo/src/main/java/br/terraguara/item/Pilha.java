package br.terraguara.item;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Uma pilha de itens iguais. Pilhas vazias são representadas por null nos inventários. */
public final class Pilha {
    public final Item item;
    public int qtd;
    /** Desgaste acumulado (ferramentas e armaduras). */
    public int desgaste;

    public Pilha(Item item, int qtd) {
        this.item = item;
        this.qtd = qtd;
    }

    public Pilha copia() {
        Pilha p = new Pilha(item, qtd);
        p.desgaste = desgaste;
        return p;
    }

    public Pilha copia(int quantidade) {
        Pilha p = copia();
        p.qtd = quantidade;
        return p;
    }

    public boolean combina(Pilha o) {
        return o != null && o.item == item && o.desgaste == desgaste && item.maximo > 1;
    }

    /** Gasta a ferramenta. Devolve true se ela quebrou. */
    public boolean gastar(int pontos) {
        if (item.durabilidade <= 0) return false;
        desgaste += pontos;
        return desgaste >= item.durabilidade;
    }

    public static void gravar(DataOutputStream s, Pilha p) throws IOException {
        if (p == null || p.qtd <= 0) {
            s.writeShort(0);
            return;
        }
        s.writeShort(p.qtd);
        s.writeUTF(p.item.chave);
        s.writeInt(p.desgaste);
    }

    public static Pilha ler(DataInputStream e) throws IOException {
        int qtd = e.readShort();
        if (qtd <= 0) return null;
        Item item = Itens.porChave(e.readUTF());
        int desgaste = e.readInt();
        if (item == null) return null;
        Pilha p = new Pilha(item, qtd);
        p.desgaste = desgaste;
        return p;
    }
}
