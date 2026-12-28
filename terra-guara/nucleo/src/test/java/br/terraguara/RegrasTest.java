package br.terraguara;

import static br.terraguara.MundoDeTeste.CHAO;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.BlocoCaindo;
import br.terraguara.entidade.ItemSolto;
import br.terraguara.item.Pilha;
import br.terraguara.item.Itens;
import br.terraguara.mundo.Colocacao;
import br.terraguara.mundo.Explosao;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Regras;
import br.terraguara.util.Dir;
import org.junit.jupiter.api.Test;

class RegrasTest {
    private final Mundo m = MundoDeTeste.plano(2);

    @Test
    void tochaIluminaEAoSumirEscurece() {
        m.definir(0, CHAO + 3, 0, Blocos.PEDRA);
        for (int x = -6; x <= 6; x++) for (int z = -6; z <= 6; z++) m.definir(x, CHAO + 4, z, Blocos.PEDRA);
        m.definir(0, CHAO, 0, Blocos.TOCHA);
        assertEquals(14, m.luzBloco(0, CHAO, 0));
        assertEquals(12, m.luzBloco(2, CHAO, 0));
        assertEquals(9, m.luzBloco(3, CHAO + 1, 1));
        m.definir(0, CHAO, 0, 0);
        assertEquals(0, m.luzBloco(0, CHAO, 0));
        assertEquals(0, m.luzBloco(3, CHAO + 1, 1));
    }

    @Test
    void tetoCortaALuzDoCeu() {
        for (int x = -9; x <= 9; x++) for (int z = -9; z <= 9; z++) m.definir(x, CHAO + 4, z, Blocos.PEDRA);
        assertEquals(15, m.luzCeu(12, CHAO, 0));
        assertTrue(m.luzCeu(0, CHAO, 0) < 8);
        for (int x = -9; x <= 9; x++) for (int z = -9; z <= 9; z++) m.definir(x, CHAO + 4, z, 0);
        assertEquals(15, m.luzCeu(0, CHAO, 0));
    }

    @Test
    void areiaDespencaAteOChao() {
        m.definir(0, CHAO + 6, 0, Blocos.AREIA);
        MundoDeTeste.ticks(m, 60);
        assertEquals(0, m.id(0, CHAO + 6, 0));
        assertEquals(Blocos.AREIA, m.id(0, CHAO, 0));
        assertTrue(m.entidades.stream().noneMatch(e -> e instanceof BlocoCaindo));
    }

    @Test
    void aguaEspalhaESecaSemNascente() {
        m.definir(0, CHAO, 0, Blocos.AGUA);
        MundoDeTeste.ticks(m, 80);
        assertEquals(Blocos.AGUA, m.id(3, CHAO, 0));
        assertEquals(Blocos.AGUA, m.id(0, CHAO, 7));
        assertEquals(0, m.id(0, CHAO, 8));
        m.definir(0, CHAO, 0, 0);
        MundoDeTeste.ticks(m, 200);
        assertEquals(0, m.id(3, CHAO, 0));
        assertEquals(0, m.id(0, CHAO, 1));
    }

    @Test
    void duasNascentesEnchemOMeio() {
        for (int x = 0; x < 3; x++) m.definir(x, CHAO - 1, 0, 0);
        m.definir(0, CHAO - 1, 0, Blocos.AGUA);
        m.definir(2, CHAO - 1, 0, Blocos.AGUA);
        MundoDeTeste.ticks(m, 30);
        assertEquals(Blocos.AGUA, m.estado(1, CHAO - 1, 0));
    }

    @Test
    void aguaNoMagmaViraVidroVulcanico() {
        m.definir(5, CHAO, 5, Blocos.LAVA);
        m.definir(5, CHAO + 1, 5, Blocos.AGUA);
        MundoDeTeste.ticks(m, 40);
        assertEquals(Blocos.VIDRO_VULCANICO, m.id(5, CHAO, 5));
    }

    @Test
    void tochaCaiQuandoAParedeSome() {
        m.definir(3, CHAO, 3, Blocos.PEDRA);
        assertTrue(Colocacao.colocar(m, 3, CHAO, 3, 1, 0.5, 0, 0, Blocos.TOCHA));
        assertEquals(Blocos.TOCHA, m.id(4, CHAO, 3));
        m.definir(3, CHAO, 3, 0);
        assertEquals(0, m.id(4, CHAO, 3));
        MundoDeTeste.ticks(m, 2);
        assertTrue(m.entidades.stream().anyMatch(e -> e instanceof ItemSolto i && i.pilha.item == Itens.porChave("tocha")));
    }

    @Test
    void portaTemDuasMetadesEAbreJunto() {
        assertTrue(Colocacao.colocar(m, 0, CHAO - 1, 0, Dir.CIMA, 0, 0, 0, Blocos.PORTA));
        assertEquals(Blocos.PORTA, m.id(0, CHAO, 0));
        assertEquals(Blocos.PORTA, m.id(0, CHAO + 1, 0));
        Regras.moverPorta(m, 0, CHAO + 1, 0);
        assertTrue((m.estado(0, CHAO, 0) >> 8 & 4) != 0);
        assertTrue((m.estado(0, CHAO + 1, 0) >> 8 & 4) != 0);
        m.quebrar(0, CHAO, 0, null, true);
        assertEquals(0, m.id(0, CHAO + 1, 0));
        MundoDeTeste.ticks(m, 1);
        assertEquals(1, m.entidades.stream().filter(e -> e instanceof ItemSolto).count());
    }

    @Test
    void duasLajesViramUmBloco() {
        int laje = Itens.porChave("laje_pedra1").bloco;
        assertTrue(Colocacao.colocar(m, 0, CHAO - 1, 0, Dir.CIMA, 0, 0, 0, laje));
        assertEquals(Blocos.LAJE_PEDRA, m.id(0, CHAO, 0));
        assertTrue(Colocacao.colocar(m, 0, CHAO, 0, Dir.CIMA, 0, 0, 0, laje));
        assertEquals(Blocos.TIJOLO, m.id(0, CHAO, 0));
    }

    @Test
    void alavancaAcendeALampadaPeloFio() {
        m.definir(6, CHAO, 0, Blocos.LAMPADA);
        for (int x = 1; x < 6; x++) m.definir(x, CHAO, 0, Blocos.FIO_COBRE);
        m.definir(0, CHAO, 0, Blocos.ALAVANCA);
        assertEquals(0, m.estado(6, CHAO, 0) >> 8);
        Regras.acionar(m, 0, CHAO, 0);
        assertEquals(1, m.estado(6, CHAO, 0) >> 8);
        assertEquals(15, m.estado(1, CHAO, 0) >> 8);
        assertEquals(11, m.estado(5, CHAO, 0) >> 8);
        assertEquals(15, m.luzBloco(6, CHAO, 0));
        Regras.acionar(m, 0, CHAO, 0);
        assertEquals(0, m.estado(6, CHAO, 0) >> 8);
        assertEquals(0, m.estado(3, CHAO, 0) >> 8);
    }

    @Test
    void inversorInverteEEmpurradorEmpurra() {
        m.definir(0, CHAO, 0, Blocos.PEDRA);
        m.definir(1, CHAO, 0, Blocos.estado(Blocos.INVERSOR, 4));
        m.definir(2, CHAO, 0, Blocos.LAMPADA);
        assertEquals(1, m.estado(2, CHAO, 0) >> 8);
        m.definir(-1, CHAO, 0, Blocos.estado(Blocos.ALAVANCA, 2));
        Regras.acionar(m, -1, CHAO, 0);
        MundoDeTeste.ticks(m, 5);
        assertEquals(0, m.estado(2, CHAO, 0) >> 8);

        m.definir(0, CHAO, 8, Blocos.estado(Blocos.EMPURRADOR, 1));
        m.definir(1, CHAO, 8, Blocos.TIJOLO);
        m.definir(2, CHAO, 8, Blocos.VIDRO);
        m.definir(-1, CHAO, 8, Blocos.ALAVANCA);
        Regras.acionar(m, -1, CHAO, 8);
        MundoDeTeste.ticks(m, 5);
        assertEquals(Blocos.EMPURRADOR_BRACO, m.id(1, CHAO, 8));
        assertEquals(Blocos.TIJOLO, m.id(2, CHAO, 8));
        assertEquals(Blocos.VIDRO, m.id(3, CHAO, 8));
        Regras.acionar(m, -1, CHAO, 8);
        MundoDeTeste.ticks(m, 5);
        assertEquals(0, m.id(1, CHAO, 8));
        assertEquals(Blocos.TIJOLO, m.id(2, CHAO, 8));
    }

    @Test
    void explosaoAbreBuracoMasPoupaARochaMae() {
        Explosao.explodir(m, 0.5, CHAO + 0.5, 0.5, 4, null, true);
        assertEquals(0, m.id(0, CHAO - 1, 0));
        assertEquals(Blocos.ROCHA_MAE, m.id(0, 0, 0));
    }

    @Test
    void mudaCresceComAdubo() {
        m.definir(0, CHAO, 0, Blocos.MUDA_JATOBA);
        for (int i = 0; i < 60 && m.id(0, CHAO, 0) == Blocos.MUDA_JATOBA; i++) Regras.adubar(m, 0, CHAO, 0);
        assertEquals(Blocos.TRONCO_JATOBA, m.id(0, CHAO, 0));
        assertTrue(Blocos.ehTronco(m.id(0, CHAO + 4, 0)));
    }

    @Test
    void portalSoAbreNoPocoCerto() {
        for (int x = -1; x <= 3; x++) for (int z = -1; z <= 3; z++) {
            boolean borda = x < 0 || z < 0 || x > 2 || z > 2;
            m.definir(x, CHAO - 1, z, borda ? Blocos.AMETISTA : Blocos.AGUA);
        }
        assertFalse(Regras.abrirPortal(m, 10, CHAO, 10));
        assertTrue(Regras.abrirPortal(m, 1, CHAO - 1, 2));
        assertEquals(Blocos.PORTAL, m.id(0, CHAO - 1, 0));
        m.definir(-1, CHAO - 1, 1, 0);
        MundoDeTeste.ticks(m, 5);
        assertTrue(m.id(1, CHAO - 1, 1) != Blocos.PORTAL);
    }

    @Test
    void quebrarSoSoltaComAFerramentaCerta() {
        m.definir(0, CHAO, 0, Blocos.MIN_FERRO);
        m.quebrar(0, CHAO, 0, new Pilha(Itens.PICARETA[0], 1), true);
        MundoDeTeste.ticks(m, 1);
        assertEquals(0, m.entidades.size());
        m.definir(0, CHAO, 0, Blocos.MIN_FERRO);
        m.quebrar(0, CHAO, 0, new Pilha(Itens.PICARETA[1], 1), true);
        MundoDeTeste.ticks(m, 1);
        assertEquals(1, m.entidades.size());
    }

    @Test
    void folhasSoCaemDepoisDeCortarOTronco() {
        Mundo m = MundoDeTeste.plano(1);
        for (int y = 0; y < 5; y++) m.definir(0, CHAO + y, 0, Blocos.TRONCO_IPE);
        int folhas = 0;
        for (int y = 3; y <= 5; y++) {
            for (int z = -2; z <= 2; z++) {
                for (int x = -2; x <= 2; x++) {
                    if (m.id(x, CHAO + y, z) != 0) continue;
                    m.definir(x, CHAO + y, z, Blocos.FOLHA_IPE);
                    folhas++;
                }
            }
        }
        // Uma folha posta pelo jogador (variação 1) não cai nunca.
        m.definir(5, CHAO + 4, 0, Blocos.estado(Blocos.FOLHA_IPE, 1));
        MundoDeTeste.ticks(m, 400);
        assertEquals(folhas, contarFolhas(m), "com o tronco de pé, nenhuma folha cai");
        for (int y = 0; y < 5; y++) m.definir(0, CHAO + y, 0, 0);
        MundoDeTeste.ticks(m, 400);
        assertEquals(0, contarFolhas(m), "sem tronco, todas caem");
        assertEquals(Blocos.estado(Blocos.FOLHA_IPE, 1), m.estado(5, CHAO + 4, 0));
    }

    private static int contarFolhas(Mundo m) {
        int n = 0;
        for (int y = 3; y <= 5; y++) for (int z = -2; z <= 2; z++) for (int x = -2; x <= 2; x++) if (m.id(x, CHAO + y, z) == Blocos.FOLHA_IPE) n++;
        return n;
    }
}
