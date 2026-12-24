package br.terraguara.jogo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class AlivioTest {
    private static int pedidos(Alivio a, float qps, float segundos) {
        int n = 0;
        for (int i = 0; i < qps * segundos; i++) if (a.contar(1 / qps)) n++;
        return n;
    }

    @Test
    void soPedeAlivioQuandoFicaLentoPorVariosSegundos() {
        assertEquals(0, pedidos(new Alivio(), 60, 120));
        assertEquals(0, pedidos(new Alivio(), 30, 120), "30 quadros por segundo é aceitável");
        assertEquals(0, pedidos(new Alivio(), 15, 8), "o começo do mundo não conta");
        Alivio a = new Alivio();
        assertEquals(1, pedidos(a, 15, 15));
        assertEquals(0, pedidos(a, 15, 7), "espera o ajuste fazer efeito");
        assertEquals(1, pedidos(a, 15, 8));
    }

    @Test
    void umTrancoSozinhoNaoMudaNada() {
        Alivio a = new Alivio();
        pedidos(a, 60, 10);
        assertFalse(a.contar(0.25f));
        assertEquals(0, pedidos(a, 60, 30));
    }

    @Test
    void desceAteOMinimoEPara(@TempDir File pasta) {
        Opcoes o = new Opcoes(pasta);
        o.qualidade = 2;
        o.alcance = 9;
        int passos = 0;
        while (Alivio.passo(o)) assertTrue(++passos < 20);
        assertEquals(0, o.qualidade);
        assertEquals(3, o.alcance);
    }
}
