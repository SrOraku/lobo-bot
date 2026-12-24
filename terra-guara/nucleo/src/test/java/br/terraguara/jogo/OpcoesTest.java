package br.terraguara.jogo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class OpcoesTest {
    @Test
    void guardaELeDeVolta(@TempDir File pasta) {
        Opcoes a = new Opcoes(pasta);
        a.alcance = 9;
        a.musica = 0.25f;
        a.canhoto = true;
        a.puloAutomatico = false;
        a.nome = "Vó Maria";
        a.gravar();
        Opcoes b = new Opcoes(pasta);
        assertEquals(9, b.alcance);
        assertEquals(0.25f, b.musica);
        assertTrue(b.canhoto);
        assertFalse(b.puloAutomatico);
        assertEquals("Vó Maria", b.nome);
    }

    @Test
    void umAjusteEstragadoNaoPerdeOsOutros(@TempDir File pasta) throws IOException {
        Files.write(new File(pasta, "opcoes.properties").toPath(),
            List.of("alcance=muito", "arquivo=/um/caminho/qualquer", "qualidade=99", "canhoto=true", "volume=0.3", "nome=Zé"));
        Opcoes o = new Opcoes(pasta);
        assertEquals(new Opcoes(new File(pasta, "outra")).alcance, o.alcance, "valor de fábrica no lugar do estragado");
        assertEquals(2, o.qualidade, "limitado ao que existe");
        assertTrue(o.canhoto);
        assertEquals(0.3f, o.volume);
        assertEquals("Zé", o.nome);
    }
}
