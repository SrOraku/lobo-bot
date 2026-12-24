package br.terraguara.mundo;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.item.Ferramenta;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.util.Sorteio;
import java.util.ArrayList;
import java.util.List;

/** O que cada bloco solta quando é quebrado. */
public final class Quedas {
    private Quedas() {}

    /** A ferramenta na mão é suficiente para o bloco soltar algo? */
    public static boolean serve(Bloco b, Pilha ferramenta) {
        if (b.nivel <= 0) return true;
        return ferramenta != null && ferramenta.item.ferramenta == b.ferramenta && ferramenta.item.nivel >= b.nivel;
    }

    /** Segundos para quebrar com a ferramenta dada (negativo = impossível). */
    public static float tempo(Bloco b, Pilha ferramenta) {
        if (b.dureza < 0) return -1;
        boolean certa = ferramenta != null && ferramenta.item.ferramenta == b.ferramenta && b.ferramenta != Ferramenta.NENHUMA;
        float t = b.dureza / (certa ? ferramenta.item.velocidade : 1f);
        if (ferramenta != null && ferramenta.item.ferramenta == Ferramenta.FACAO && b.material == br.terraguara.bloco.Material.FOLHA) t /= 3f;
        return serve(b, ferramenta) ? t : t * 3f;
    }

    static List<Pilha> de(Mundo m, int estado, Pilha ferramenta) {
        List<Pilha> r = new ArrayList<>(2);
        int id = estado & 255, v = estado >> 8 & 255;
        Bloco b = Blocos.de(id);
        if (!serve(b, ferramenta)) return r;
        Sorteio s = m.sorteio;
        boolean facao = ferramenta != null && ferramenta.item.ferramenta == Ferramenta.FACAO;
        switch (id) {
            case Blocos.PEDRA -> por(r, "pedra_bruta", 1);
            case Blocos.GRAMA, Blocos.SERRAPILHEIRA, Blocos.TERRA_ARADA -> por(r, "terra", 1);
            case Blocos.MIN_CARVAO -> r.add(new Pilha(Itens.CARVAO, s.entre(1, 3)));
            case Blocos.MIN_TOPAZIO -> r.add(new Pilha(Itens.TOPAZIO, s.chance(0.2f) ? 2 : 1));
            case Blocos.CRISTAL_AMETISTA -> r.add(new Pilha(Itens.LASCA_AMETISTA, s.entre(2, 4)));
            case Blocos.ARGILA -> r.add(new Pilha(Itens.BARRO, 4));
            case Blocos.CASCALHO -> {
                if (s.chance(0.18f)) r.add(new Pilha(Itens.SILEX, 1));
                else por(r, "cascalho", 1);
            }
            case Blocos.VIDRO, Blocos.NINHO, Blocos.PORTAL, Blocos.EMPURRADOR_BRACO, Blocos.AGUA, Blocos.LAVA, Blocos.ALTAR -> { }
            case Blocos.FOLHA_IPE -> folha(r, s, facao, "folha_ipe", "muda_ipe", null, 0);
            case Blocos.FOLHA_IPE_ROXO -> folha(r, s, facao, "folha_ipe_roxo", "muda_ipe_roxo", null, 0);
            case Blocos.FOLHA_JATOBA -> folha(r, s, facao, "folha_jatoba", "muda_jatoba", null, 0);
            case Blocos.FOLHA_ARAUCARIA -> folha(r, s, facao, "folha_araucaria", "muda_araucaria", Itens.PINHAO, 0.12f);
            case Blocos.FOLHA_BURITI -> folha(r, s, facao, "folha_buriti", "muda_buriti", Itens.BURITI, 0.16f);
            case Blocos.CAPIM_ALTO -> {
                if (facao || s.chance(0.35f)) r.add(new Pilha(Itens.FIBRA, 1));
                if (s.chance(0.06f)) r.add(new Pilha(Itens.ESPIGA, 1));
                else if (s.chance(0.06f)) r.add(new Pilha(Itens.MANDIOCA, 1));
            }
            case Blocos.SAMAMBAIA -> {
                if (facao || s.chance(0.3f)) por(r, "samambaia", 1);
            }
            case Blocos.GALHO_SECO -> r.add(new Pilha(Itens.GRAVETO, s.entre(1, 2)));
            case Blocos.CIPO -> {
                if (facao) por(r, "cipo", 1);
                else if (s.chance(0.6f)) r.add(new Pilha(Itens.FIBRA, 1));
            }
            case Blocos.MILHO -> r.add(new Pilha(Itens.ESPIGA, v >= 7 ? s.entre(2, 4) : 1));
            case Blocos.MANDIOCA -> r.add(new Pilha(Itens.MANDIOCA, v >= 7 ? s.entre(2, 5) : 1));
            case Blocos.LOBEIRA -> {
                por(r, "lobeira", 1);
                if (v >= 3) r.add(new Pilha(Itens.FRUTA_LOBO, s.entre(1, 2)));
            }
            default -> {
                Item i = Itens.deBloco(estado);
                if (i != null) r.add(new Pilha(i, 1));
            }
        }
        return r;
    }

    private static void folha(List<Pilha> r, Sorteio s, boolean facao, String chave, String muda, Item fruta, float chance) {
        if (facao) por(r, chave, 1);
        if (s.chance(0.07f)) por(r, muda, 1);
        if (s.chance(0.05f)) r.add(new Pilha(Itens.GRAVETO, 1));
        if (fruta != null && s.chance(chance)) r.add(new Pilha(fruta, 1));
    }

    private static void por(List<Pilha> r, String chave, int qtd) {
        r.add(new Pilha(Itens.porChave(chave), qtd));
    }
}
