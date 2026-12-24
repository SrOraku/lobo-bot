package br.terraguara;

import static br.terraguara.MundoDeTeste.CHAO;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertTrue;

import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.Capivara;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Jogador;
import br.terraguara.entidade.Mira;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Mundo;
import org.junit.jupiter.api.Test;

/** Correr, pular, agachar, nadar, voar, planar e montar. */
class MovimentoTest {
    private static final double GIRO_LESTE = 90;

    @Test
    void correrEhMaisRapidoQueAndarECansaMais() {
        double andando = distanciaEm(40, false, 20), correndo = distanciaEm(40, true, 20);
        assertTrue(correndo > andando * 1.2, andando + " x " + correndo);
        assertEquals(andando, distanciaEm(40, true, 5), 1e-6, "com muita fome não corre");
    }

    private static double distanciaEm(int ticks, boolean corre, int fome) {
        Mundo m = MundoDeTeste.plano(2);
        Jogador j = entrar(m, -20.5, CHAO, 0.5);
        MundoDeTeste.ticks(m, 5);
        j.fome = fome;
        j.eixoFrente = 1;
        j.giro = (float) GIRO_LESTE;
        j.querCorrer = corre;
        double x0 = j.x;
        MundoDeTeste.ticks(m, ticks);
        assertEquals(corre && fome > 6, j.correndo);
        return j.x - x0;
    }

    @Test
    void montaNaCapivaraSeladaMesmoComOutraSelaNaMao() {
        Mundo m = MundoDeTeste.plano(2);
        Jogador j = entrar(m, 0.5, CHAO, 0.5);
        Capivara c = new Capivara(m);
        c.posicionar(0.5, CHAO, -1.5);
        m.entrar(c);
        MundoDeTeste.ticks(m, 2);
        c.mansa = true;
        assertTrue(tocar(j, c), "mansa e sem sela: explica em vez de apanhar");
        assertNull(j.montaria);
        j.vaga = 0;
        j.inv.por(0, new Pilha(Itens.SELA, 1));
        j.criativo = true;
        assertTrue(tocar(j, c));
        assertTrue(c.selada);
        assertTrue(tocar(j, c));
        assertSame(c, j.montaria);

        j.eixoFrente = 1;
        j.giro = (float) GIRO_LESTE;
        double x0 = j.x;
        MundoDeTeste.ticks(m, 60);
        assertTrue(j.x - x0 > 6, "cavalgou " + (j.x - x0));
        j.eixoFrente = 0;
        j.desmontar();
        assertNull(c.passageiro);
        assertTrue(j.cabe(j.x, j.y, j.z));
    }

    private static boolean tocar(Jogador j, Entidade e) {
        MundoDeTeste.ticks(j.mundo, 5);
        Mira mira = new Mira();
        mira.tipo = Mira.ENTIDADE;
        mira.entidade = e;
        return j.usar(mira, false);
    }

    @Test
    void puloSobePoucoMaisDeUmBloco() {
        Mundo m = MundoDeTeste.plano(1);
        Jogador j = entrar(m, 0.5, CHAO, 0.5);
        MundoDeTeste.ticks(m, 5);
        j.puloPedido = true;
        double alto = 0;
        for (int i = 0; i < 20; i++) {
            m.tick(4);
            alto = Math.max(alto, j.y - CHAO);
        }
        assertTrue(alto > 1.05 && alto < 1.5, "subiu " + alto);
        assertEquals(CHAO, j.y, 1e-6);
    }

    @Test
    void agachadoNaoCaiDaBeira() {
        Mundo m = MundoDeTeste.plano(1);
        m.definir(0, CHAO + 4, 0, Blocos.PEDRA);
        Jogador j = entrar(m, 0.5, CHAO + 5, 0.5);
        MundoDeTeste.ticks(m, 5);
        j.querAgachar = true;
        j.eixoFrente = 1;
        j.giro = (float) GIRO_LESTE;
        MundoDeTeste.ticks(m, 80);
        assertEquals(CHAO + 5, j.y, 1e-6);
        assertTrue(j.x < 1.31, "parou em " + j.x);
        j.querAgachar = false;
        MundoDeTeste.ticks(m, 40);
        assertEquals(CHAO, j.y, 1e-6);
    }

    @Test
    void voaSoNoCriativo() {
        Mundo m = MundoDeTeste.plano(2);
        Jogador j = entrar(m, 0.5, CHAO, 0.5);
        j.alternarVoo();
        assertFalse(j.voando);
        j.criativo = true;
        j.alternarVoo();
        assertTrue(j.voando);
        j.querPular = true;
        MundoDeTeste.ticks(m, 40);
        double alto = j.y;
        assertTrue(alto > CHAO + 10, "subiu até " + alto);
        j.querPular = false;
        MundoDeTeste.ticks(m, 40);
        assertEquals(alto, j.y, 1.5, "fica parado no ar");
        alto = j.y;
        MundoDeTeste.ticks(m, 40);
        assertEquals(alto, j.y, 1e-3);
        j.querAgachar = true;
        MundoDeTeste.ticks(m, 80);
        assertFalse(j.voando, "ao tocar o chão, pousa");
        assertEquals(CHAO, j.y, 1e-6);
        assertEquals(j.vidaMax, j.vida);
    }

    @Test
    void asaDeAraraPlanaERojaoEmpurra() {
        Mundo m = MundoDeTeste.plano(6);
        Jogador j = entrar(m, -70.5, CHAO + 60, 0.5);
        j.inv.por(3, new Pilha(Itens.ASA, 1));
        j.giro = (float) GIRO_LESTE;
        MundoDeTeste.ticks(m, 3);
        assertFalse(j.planando);
        j.puloPedido = true;
        m.tick(4);
        assertTrue(j.planando);
        double x0 = j.x, y0 = j.y;
        MundoDeTeste.ticks(m, 60);
        assertTrue(j.planando);
        assertTrue(j.x - x0 > 15, "foi para a frente " + (j.x - x0));
        assertTrue(y0 - j.y < 25, "desceu devagar " + (y0 - j.y));
        double antes = Math.hypot(j.vx, j.vz);
        j.impulso();
        MundoDeTeste.ticks(m, 5);
        assertTrue(Math.hypot(j.vx, j.vz) > antes * 1.5, "o rojão acelerou");
        assertTrue(j.inv.em(3).desgaste > 0, "a asa gasta com o uso");
    }

    @Test
    void naAguaPularFazSubir() {
        Mundo m = MundoDeTeste.plano(1);
        for (int y = CHAO - 8; y < CHAO; y++) for (int z = -3; z <= 3; z++) for (int x = -3; x <= 3; x++) m.definir(x, y, z, Blocos.AGUA);
        Jogador j = entrar(m, 0.5, CHAO - 7, 0.5);
        MundoDeTeste.ticks(m, 5);
        double fundo = j.y;
        assertTrue(j.naAgua);
        j.querPular = true;
        MundoDeTeste.ticks(m, 60);
        assertTrue(j.y > fundo + 4, "subiu até " + j.y);
    }

    @Test
    void quedaAltaMachucaMasAguaAmortece() {
        Mundo m = MundoDeTeste.plano(1);
        Jogador j = entrar(m, 0.5, CHAO + 10, 0.5);
        MundoDeTeste.ticks(m, 40);
        assertTrue(j.vida < j.vidaMax, "caiu de 10 blocos");
        for (int y = CHAO - 3; y < CHAO; y++) for (int z = 6; z <= 10; z++) for (int x = 6; x <= 10; x++) m.definir(x, y, z, Blocos.AGUA);
        j.vida = j.vidaMax;
        j.vy = 0;
        j.posicionar(8.5, CHAO + 10, 8.5);
        MundoDeTeste.ticks(m, 40);
        assertEquals(j.vidaMax, j.vida);
    }

    private static Jogador entrar(Mundo m, double x, double y, double z) {
        Jogador j = new Jogador(m);
        j.posicionar(x, y, z);
        m.jogador = j;
        m.entrar(j);
        return j;
    }
}
