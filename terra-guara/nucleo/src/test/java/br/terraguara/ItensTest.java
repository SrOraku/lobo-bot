package br.terraguara;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import br.terraguara.item.Inventario;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.item.Receitas;
import br.terraguara.item.Receitas.Receita;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import org.junit.jupiter.api.Test;

class ItensTest {
    @Test
    void chavesSaoUnicas() {
        assertEquals(Itens.TODOS.size(), Itens.TODOS.stream().map(i -> i.chave).distinct().count());
        for (Item i : Itens.TODOS) assertSame(i, Itens.porChave(i.chave));
    }

    /** Montar cada receita na grade 3x3 precisa dar exatamente o resultado dela. */
    @Test
    void todaReceitaFuncionaNaGrade() {
        assertTrue(Receitas.TODAS.size() > 80);
        for (Receita r : Receitas.TODAS) {
            Pilha[] g = new Pilha[9];
            for (int i = 0; i < r.itens.length; i++) {
                if (r.itens[i] == null) continue;
                int onde = r.semFormato() ? i : i / r.largura * 3 + i % r.largura;
                g[onde] = new Pilha(r.itens[i].opcoes[0], 1);
            }
            Receita achada = Receitas.procurar(g, 3);
            assertNotNull(achada, r.resultado.chave);
            assertSame(r.resultado, achada.resultado, r.resultado.chave);
        }
    }

    @Test
    void receitaValeEspelhadaEEmQualquerCanto() {
        Item t = Itens.porChave("tabua_ipe");
        Pilha[] g = new Pilha[4];
        g[1] = new Pilha(t, 1);
        g[3] = new Pilha(t, 1);
        assertSame(Itens.GRAVETO, Receitas.procurar(g, 2).resultado);
        g[0] = new Pilha(t, 1);
        assertNull(Receitas.procurar(g, 2));
    }

    @Test
    void fabricarGastaOsIngredientes() {
        Inventario inv = new Inventario(36);
        inv.guardar(new Pilha(Itens.porChave("tabua_ipe"), 5));
        Receita bancada = Receitas.TODAS.stream().filter(r -> r.resultado == Itens.porChave("bancada")).findFirst().orElseThrow();
        assertEquals(1, Receitas.fabricar(bancada, inv).qtd);
        assertEquals(1, inv.contar(Itens.porChave("tabua_ipe")));
        assertNull(Receitas.fabricar(bancada, inv));
    }

    @Test
    void inventarioEmpilhaEGrava() throws IOException {
        Inventario inv = new Inventario(4);
        assertEquals(0, inv.guardar(new Pilha(Itens.CARVAO, 60)));
        assertEquals(0, inv.guardar(new Pilha(Itens.CARVAO, 10)));
        assertEquals(64, inv.em(0).qtd);
        assertEquals(6, inv.em(1).qtd);
        Pilha gasta = new Pilha(Itens.PICARETA[2], 1);
        gasta.desgaste = 17;
        inv.por(3, gasta);
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        inv.gravar(new DataOutputStream(b));
        Inventario outro = new Inventario(4);
        outro.ler(new DataInputStream(new ByteArrayInputStream(b.toByteArray())));
        assertEquals(6, outro.em(1).qtd);
        assertNull(outro.em(2));
        assertEquals(17, outro.em(3).desgaste);
    }
}
