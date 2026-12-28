package br.terraguara;

import static br.terraguara.MundoDeTeste.CHAO;
import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.Capivara;
import br.terraguara.entidade.Criatura;
import br.terraguara.entidade.Fabrica;
import br.terraguara.entidade.Jogador;
import br.terraguara.entidade.Mira;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Chunk;
import br.terraguara.mundo.Clima;
import br.terraguara.mundo.EntidadeBloco;
import br.terraguara.mundo.GeradorEncante;
import br.terraguara.mundo.GeradorTerra;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Salvamento;
import java.io.File;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class MundoTest {
    @Test
    void geracaoNaoDependeDaOrdem() {
        GeradorTerra a = new GeradorTerra(77), b = new GeradorTerra(77);
        Chunk c1 = a.gerar(3, -5);
        for (int i = 0; i < 4; i++) b.gerar(i, i);
        Chunk c2 = b.gerar(3, -5);
        assertArrayEquals(c1.blocos, c2.blocos);
        assertArrayEquals(c1.luz, c2.luz);
        assertArrayEquals(new GeradorEncante(5).gerar(0, 0).blocos, new GeradorEncante(5).gerar(0, 0).blocos);
    }

    @Test
    void mundoGeradoTemChaoAguaEMinerios() {
        GeradorTerra g = new GeradorTerra(2024);
        int[] conta = new int[256];
        for (int cz = -6; cz < 6; cz++) for (int cx = -6; cx < 6; cx++) for (short b : g.gerar(cx * 7, cz * 7).blocos) conta[b & 255]++;
        for (int id : new int[] {Blocos.PEDRA, Blocos.GRAMA, Blocos.TERRA, Blocos.AREIA, Blocos.AGUA, Blocos.MIN_CARVAO, Blocos.MIN_FERRO, Blocos.MIN_COBRE,
                Blocos.MIN_OURO, Blocos.MIN_TOPAZIO, Blocos.LAVA}) {
            assertTrue(conta[id] > 0, Blocos.de(id).nome);
        }
        assertTrue(conta[Blocos.MIN_CARVAO] > conta[Blocos.MIN_FERRO]);
        assertTrue(conta[Blocos.MIN_FERRO] > conta[Blocos.MIN_TOPAZIO] * 4);
        int[] p = g.pontoInicial();
        assertEquals(3, p.length);
    }

    @Test
    void jogadorCaiAndaEPara() {
        Mundo m = MundoDeTeste.plano(2);
        Jogador j = entrar(m, 0.5, CHAO + 3, 0.5);
        MundoDeTeste.ticks(m, 20);
        assertTrue(j.noChao);
        assertEquals(CHAO, j.y, 1e-6);
        j.eixoFrente = 1;
        j.giro = 90;
        double x0 = j.x;
        MundoDeTeste.ticks(m, 40);
        assertEquals(8.2, j.x - x0, 1.2);
        m.definir(12, CHAO, 0, Blocos.PEDRA);
        m.definir(12, CHAO + 1, 0, Blocos.PEDRA);
        MundoDeTeste.ticks(m, 80);
        assertEquals(12 - 0.3, j.x, 1e-6);
    }

    @Test
    void puloAutomaticoSobeUmBloco() {
        Mundo m = MundoDeTeste.plano(2);
        Jogador j = entrar(m, 0.5, CHAO, 0.5);
        for (int z = -2; z <= 2; z++) for (int x = 4; x < 9; x++) m.definir(x, CHAO, z, Blocos.PEDRA);
        j.puloAutomatico = true;
        j.eixoFrente = 1;
        j.giro = 90;
        MundoDeTeste.ticks(m, 34);
        assertEquals(CHAO + 1, j.y, 1e-6);
    }

    @Test
    void quebraNoTempoCertoEGuardaOItem() {
        Mundo m = MundoDeTeste.plano(2);
        Jogador j = entrar(m, 0.5, CHAO, 0.5);
        MundoDeTeste.ticks(m, 15);
        j.inv.por(0, new Pilha(Itens.PICARETA[1], 1));
        m.definir(0, CHAO, -2, Blocos.PEDRA);
        Mira mira = new Mira();
        mira.lancar(m, j.x, CHAO + 0.5, j.z, 0, 0, -1, 5, false, j);
        assertEquals(Mira.BLOCO, mira.tipo);
        assertEquals(5, mira.face);
        int t = 0;
        while (m.id(0, CHAO, -2) != 0 && t++ < 200) {
            j.quebrar(mira);
            m.tick(4);
        }
        assertEquals(4f / 3.5f * 20, t, 2);
        // O item pula para um lado qualquer: chega perto para pegar.
        j.posicionar(0.5, CHAO, -1.5);
        MundoDeTeste.ticks(m, 60);
        assertEquals(1, j.inv.contar(Itens.porChave("pedra_bruta")));
        assertEquals(1, j.inv.em(0).desgaste);
    }

    @Test
    void fornoDerrete() {
        Mundo m = MundoDeTeste.plano(2);
        entrar(m, 0.5, CHAO, 0.5);
        m.definir(2, CHAO, 2, Blocos.FORNO);
        EntidadeBloco.Forno f = (EntidadeBloco.Forno) m.entidadeBloco(2, CHAO, 2);
        f.inv.por(0, new Pilha(Itens.porChave("min_ferro"), 3));
        f.inv.por(1, new Pilha(Itens.CARVAO, 1));
        MundoDeTeste.ticks(m, EntidadeBloco.Forno.TEMPO * 3 + 5);
        assertEquals(3, f.inv.em(2).qtd);
        assertEquals(Itens.LINGOTE_FERRO, f.inv.em(2).item);
        assertNull(f.inv.em(0));
        assertTrue(m.luzBloco(3, CHAO, 2) > 8);
    }

    @Test
    void criaturasVivemUmDiaSemErros() {
        Mundo m = MundoDeTeste.plano(3);
        Jogador j = entrar(m, 0.5, CHAO, 0.5);
        j.vidaMax = j.vida = 1e6f;
        m.cicloDoDia = true;
        for (int k = 0; k < 2; k++) {
            for (String t : Fabrica.CRIATURAS) {
                Criatura c = Fabrica.criar(t, m);
                c.posicionar(m.sorteio.entre(-20, 20) + 0.5, CHAO, m.sorteio.entre(-20, 20) + 0.5);
                m.entrar(c);
            }
        }
        for (int i = 0; i < 24000; i += 4) {
            m.tempo += 3;
            j.eixoFrente = i % 400 < 200 ? 1 : 0;
            j.giro += 3;
            j.vida = 1e6f;
            m.tick(4);
            assertTrue(Double.isFinite(j.x + j.y + j.z));
        }
        assertTrue(j.y > 1);
    }

    @Test
    void capivaraAmansaSelaECarrega() {
        Mundo m = MundoDeTeste.plano(3);
        Jogador j = entrar(m, 0.5, CHAO, 0.5);
        Capivara c = new Capivara(m);
        c.posicionar(1.5, CHAO, 0.5);
        m.entrar(c);
        MundoDeTeste.ticks(m, 2);
        j.inv.por(0, new Pilha(Itens.porChave("cana"), 64));
        for (int i = 0; i < 60 && !c.mansa; i++) c.usar(j);
        assertTrue(c.mansa);
        j.inv.por(0, new Pilha(Itens.SELA, 1));
        assertTrue(c.usar(j));
        assertTrue(c.selada);
        assertTrue(c.usar(j));
        assertEquals(c, j.montaria);
        double x0 = c.x;
        j.giro = 90;
        j.eixoFrente = 1;
        MundoDeTeste.ticks(m, 60);
        assertTrue(c.x - x0 > 8, "andou " + (c.x - x0));
        assertEquals(c.x, j.x, 1e-9);
        j.desmontar();
        assertNull(c.passageiro);
    }

    @Test
    void salvaECarregaTudo(@TempDir File pasta) {
        Salvamento s = new Salvamento(new File(pasta, "teste"));
        Mundo m = MundoDeTeste.plano(1);
        Jogador j = entrar(m, 2.5, CHAO, 2.5);
        j.inv.por(5, new Pilha(Itens.TOPAZIO, 7));
        j.fome = 11;
        m.definir(4, CHAO, 4, Blocos.BAU);
        m.entidadeBloco(4, CHAO, 4).inventario().por(8, new Pilha(Itens.CARVAO, 9));
        m.definir(5, CHAO + 5, 5, Blocos.estado(Blocos.CHITA, 3));
        Capivara cap = new Capivara(m);
        cap.posicionar(6.5, CHAO, 6.5);
        cap.mansa = true;
        m.entrar(cap);
        MundoDeTeste.ticks(m, 1);
        s.dados.setProperty("semente", "42");
        s.gravarDados();
        s.gravarJogador(j);
        s.gravarChunk(m, m.chunk(0, 0), true);
        Chunk pendente = s.lerChunk(0, 0, 0);
        assertNotNull(pendente);
        assertTrue(s.esperar(10));
        assertNull(s.pegarFalha());
        s.fechar();

        Salvamento lido = new Salvamento(new File(pasta, "teste"));
        assertEquals(42, lido.longo("semente", 0));
        Mundo n = new Mundo(1, Mundo.TERRA, new Clima(), m.gerador);
        Jogador k = new Jogador(n);
        assertTrue(lido.lerJogador(k));
        assertEquals(7, k.inv.em(5).qtd);
        assertEquals(11, k.fome);
        Chunk c = lido.lerChunk(0, 0, 0);
        n.receber(c);
        assertEquals(Blocos.estado(Blocos.CHITA, 3), n.estado(5, CHAO + 5, 5));
        assertEquals(9, n.entidadeBloco(4, CHAO, 4).inventario().em(8).qtd);
        n.tick(4);
        assertTrue(n.entidades.stream().anyMatch(e -> e instanceof Capivara p && p.mansa));
        assertNull(lido.lerChunk(0, 9, 9));
        lido.fechar();
        assertEquals(1, Salvamento.listar(pasta).size());
    }

    private static Jogador entrar(Mundo m, double x, double y, double z) {
        Jogador j = new Jogador(m);
        j.posicionar(x, y, z);
        m.jogador = j;
        m.entrar(j);
        m.tick(4);
        return j;
    }
}
