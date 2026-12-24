package br.terraguara;

import static br.terraguara.MundoDeTeste.CHAO;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.Jogador;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Copia;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Salvamento;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class CopiaTest {
    @Test
    void vaiEVoltaComTudo(@TempDir File casa) throws IOException {
        File raiz = new File(casa, "mundos"), pasta = Salvamento.novaPasta(raiz, "Sítio da Vó");
        Salvamento s = new Salvamento(pasta);
        Mundo m = MundoDeTeste.plano(1);
        m.definir(-3, CHAO + 2, -7, Blocos.CHITA);
        Jogador j = new Jogador(m);
        j.posicionar(2.5, CHAO, 2.5);
        j.inv.por(4, new Pilha(Itens.TOPAZIO, 3));
        s.dados.setProperty("nome", "Sítio da Vó");
        s.dados.setProperty("semente", "77");
        s.gravarDados();
        s.gravarJogador(j);
        s.gravarChunk(m, m.chunk(-1, -1), true);
        s.fechar();

        ByteArrayOutputStream b = new ByteArrayOutputStream();
        Copia.guardar(pasta, b);
        File nova = Copia.trazer(new ByteArrayInputStream(b.toByteArray()), raiz);
        List<Salvamento.Resumo> lista = Salvamento.listar(raiz);
        assertEquals(2, lista.size());
        assertTrue(lista.stream().anyMatch(r -> r.nome().equals("Sítio da Vó 2") && r.semente() == 77 && r.pasta().equals(nova)));
        assertFalse(new File(casa, "trazendo").exists());

        Salvamento lido = new Salvamento(nova);
        Jogador k = new Jogador(m);
        assertTrue(lido.lerJogador(k));
        assertEquals(3, k.inv.em(4).qtd);
        assertNotNull(lido.lerChunk(0, -1, -1));
        lido.fechar();
    }

    @Test
    void recusaOQueNaoEhMundo(@TempDir File casa) throws IOException {
        File raiz = new File(casa, "mundos");
        assertThrows(Copia.Recusada.class, () -> Copia.trazer(new ByteArrayInputStream("uma foto qualquer".getBytes()), raiz));
        assertThrows(Copia.Recusada.class, () -> Copia.trazer(new ByteArrayInputStream(zip("receita.txt", "bolo")), raiz));
        assertEquals(0, Salvamento.listar(raiz).size());
        assertFalse(new File(casa, "trazendo").exists());
    }

    @Test
    void naoEscreveForaDaPasta(@TempDir File casa) throws IOException {
        File raiz = new File(casa, "mundos");
        File nova = Copia.trazer(new ByteArrayInputStream(zip("mundo.properties", "nome=Esperto\n", "../fora.txt", "x", "d0/../../../fora.txt", "x", "/fora.txt", "x", "opcoes.properties", "x")), raiz);
        assertEquals("Esperto", Salvamento.listar(raiz).get(0).nome());
        assertFalse(new File(casa, "fora.txt").exists());
        assertFalse(new File(casa.getParentFile(), "fora.txt").exists());
        assertEquals(1, nova.listFiles().length);
    }

    private static byte[] zip(String... pares) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(b)) {
            for (int i = 0; i < pares.length; i += 2) {
                z.putNextEntry(new ZipEntry(pares[i]));
                z.write(pares[i + 1].getBytes());
                z.closeEntry();
            }
        }
        return b.toByteArray();
    }
}
