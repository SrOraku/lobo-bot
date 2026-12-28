package br.terraguara.item;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Conjunto de espaços para pilhas de itens. */
public final class Inventario {
    public final Pilha[] vagas;

    public Inventario(int tamanho) {
        vagas = new Pilha[tamanho];
    }

    public Pilha em(int i) {
        return vagas[i];
    }

    public void por(int i, Pilha p) {
        vagas[i] = p == null || p.qtd <= 0 ? null : p;
    }

    /** Guarda o que couber entre as vagas [de, ate). Devolve a sobra (0 = guardou tudo) e diminui {@code p.qtd}. */
    public int guardar(Pilha p, int de, int ate) {
        if (p == null) return 0;
        if (p.item.maximo > 1) {
            for (int i = de; i < ate && p.qtd > 0; i++) {
                Pilha v = vagas[i];
                if (v == null || !v.combina(p)) continue;
                int cabe = Math.min(v.item.maximo - v.qtd, p.qtd);
                v.qtd += cabe;
                p.qtd -= cabe;
            }
        }
        for (int i = de; i < ate && p.qtd > 0; i++) {
            if (vagas[i] != null) continue;
            int poe = Math.min(p.item.maximo, p.qtd);
            vagas[i] = p.copia(poe);
            p.qtd -= poe;
        }
        return p.qtd;
    }

    public int guardar(Pilha p) {
        return guardar(p, 0, vagas.length);
    }

    public boolean cabe(Item item, int qtd) {
        for (Pilha v : vagas) {
            if (v == null) qtd -= item.maximo;
            else if (v.item == item && v.desgaste == 0) qtd -= item.maximo - v.qtd;
            if (qtd <= 0) return true;
        }
        return false;
    }

    public int contar(Item item) {
        int n = 0;
        for (Pilha v : vagas) if (v != null && v.item == item) n += v.qtd;
        return n;
    }

    /** Tira até {@code qtd} itens. Devolve quantos realmente saíram. */
    public int tirar(Item item, int qtd) {
        int faltam = qtd;
        for (int i = vagas.length - 1; i >= 0 && faltam > 0; i--) {
            Pilha v = vagas[i];
            if (v == null || v.item != item) continue;
            int sai = Math.min(v.qtd, faltam);
            v.qtd -= sai;
            faltam -= sai;
            if (v.qtd <= 0) vagas[i] = null;
        }
        return qtd - faltam;
    }

    public void consumir(int vaga, int qtd) {
        Pilha v = vagas[vaga];
        if (v == null) return;
        v.qtd -= qtd;
        if (v.qtd <= 0) vagas[vaga] = null;
    }

    public void limpar() {
        java.util.Arrays.fill(vagas, null);
    }

    /** Junta pilhas iguais e ordena por grupo e nome, entre [de, ate). */
    public void organizar(int de, int ate) {
        java.util.List<Pilha> todas = new java.util.ArrayList<>();
        for (int i = de; i < ate; i++) {
            if (vagas[i] != null) todas.add(vagas[i]);
            vagas[i] = null;
        }
        todas.sort((a, b) -> a.item.grupo != b.item.grupo ? a.item.grupo.compareTo(b.item.grupo) : a.item.id - b.item.id);
        for (Pilha p : todas) guardar(p, de, ate);
    }

    public void gravar(DataOutputStream s) throws IOException {
        s.writeShort(vagas.length);
        for (Pilha p : vagas) Pilha.gravar(s, p);
    }

    public void ler(DataInputStream e) throws IOException {
        int n = e.readShort();
        limpar();
        for (int i = 0; i < n; i++) {
            Pilha p = Pilha.ler(e);
            if (i < vagas.length) vagas[i] = p;
        }
    }
}
