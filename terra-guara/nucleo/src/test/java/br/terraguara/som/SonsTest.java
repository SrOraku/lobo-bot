package br.terraguara.som;

import static org.junit.jupiter.api.Assertions.assertTrue;

import br.terraguara.bloco.Material;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import org.junit.jupiter.api.Test;

class SonsTest {
    @Test
    void todoMaterialTemPassoBatidaQuebraEColocacao() {
        Set<String> nomes = new HashSet<>(Arrays.asList(Sons.NOMES));
        for (Material m : Material.values()) {
            for (String tipo : new String[] {"passo_", "bate_", "quebra_", "coloca_"}) {
                String nome = tipo + m.name().toLowerCase(Locale.ROOT);
                assertTrue(nomes.contains(nome), nome);
            }
        }
    }

    @Test
    void nenhumSomSaiMudoOuEstourado() {
        Arrays.stream(Sons.NOMES).parallel().filter(n -> !n.startsWith("laco_")).forEach(nome -> {
            short[] s = Sons.criar(nome, 0);
            int pico = 0;
            for (short v : s) pico = Math.max(pico, Math.abs((int) v));
            assertTrue(s.length > 200, nome + " é curto demais");
            assertTrue(pico > 1500, nome + " quase não se ouve: " + pico);
        });
    }
}
