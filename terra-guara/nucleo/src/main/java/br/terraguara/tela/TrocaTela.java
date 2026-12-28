package br.terraguara.tela;

import br.terraguara.entidade.Jogador;
import br.terraguara.entidade.Mascate;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Causo;
import java.util.List;

/** Negócio com o mascate. */
public final class TrocaTela extends Tela {
    private final Mascate mascate;
    private String fala = "Diga, freguês! Tudo coisa boa, trazida no lombo.";

    public TrocaTela(Mascate m) {
        mascate = m;
    }

    @Override
    public boolean pausa() {
        return false;
    }

    @Override
    public boolean tecla(int c) {
        if (c != 'E') return false;
        jogo.fecharTela();
        return true;
    }

    @Override
    public void quadro(Ui u) {
        Jogador j = jogo.partida.jogador;
        if (!mascate.vivo() || !j.vivo() || mascate.distancia2(j) > 64) {
            jogo.fecharTela();
            return;
        }
        Pincel p = u.p;
        u.veu(0.45f);
        List<Mascate.Oferta> of = mascate.ofertas();
        float l = Math.min(p.larg - 30, 430), a = Math.min(p.alt - 14, 330), x = (p.larg - l) / 2, y = (p.alt - a) / 2;
        u.painel(x, y, l, a);
        p.texto(mascate.nome(), x + 16, y + 15, 18, Pincel.URUCUM);
        p.texto(Pincel.caber(fala, 11.5f, l - 34), x + 16, y + 36, 11.5f, 0xFF6B5A44);
        float ly = y + 54, lh = a - 66, q = 44, y0 = u.comecarLista("troca", x + 12, ly, l - 24, lh, of.size() * q);
        for (int i = 0; i < of.size(); i++) {
            Mascate.Oferta o = of.get(i);
            float by = y0 + i * q;
            if (!u.aparece(by, q)) continue;
            int tem = j.inv.contar(o.paga.item);
            boolean pode = tem >= o.paga.qtd && o.estoque > 0;
            p.papel(x + 14, by + 2, l - 30, q - 4, 6, Pincel.PAPEL2, 0xA01E1A17, 1.2f);
            p.pilha(o.paga, x + 22, by + 7, 30);
            p.texto(Pincel.caber(o.paga.item.nome, 11, l * 0.23f), x + 58, by + 11, 11, Pincel.TINTA);
            p.texto("você tem " + tem, x + 58, by + 25, 10, pode || tem >= o.paga.qtd ? 0xFF4E7A4A : Pincel.URUCUM);
            p.icone(Fonte.DIREITA, x + l * 0.42f, by + q / 2, 16, Pincel.TINTA);
            p.pilha(o.leva, x + l * 0.42f + 14, by + 7, 30);
            p.texto(Pincel.caber(o.leva.item.nome, 11, l * 0.24f), x + l * 0.42f + 50, by + 11, 11, Pincel.TINTA);
            p.texto(o.estoque > 0 ? "restam " + o.estoque : "acabou", x + l * 0.42f + 50, by + 25, 10, 0xFF6B5A44);
            if (u.botao("Trocar", x + l - 88, by + 8, 64, q - 16, Ui.FORTE, pode)) trocar(j, o);
        }
        u.fimDaLista();
        if (u.botaoIcone(Fonte.FECHAR, x + l - 21, y - 5, 27, Ui.PERIGO, true)) jogo.fecharTela();
    }

    private void trocar(Jogador j, Mascate.Oferta o) {
        if (j.inv.tirar(o.paga.item, o.paga.qtd) < o.paga.qtd) return;
        o.estoque--;
        Pilha q = o.leva.copia();
        j.recolherOuSoltar(q);
        j.aoObter(o.leva.item);
        jogo.partida.causo(Causo.MASCATE);
        jogo.audio.tocar("mascate", 0.7f, 1.1f);
        String[] falas = {"Negócio fechado!", "Leva que é da boa.", "Volte sempre, viu?", "Esse aí foi preço de amigo.", "Olha, quase não ganho nada!"};
        fala = falas[(int) (Math.random() * falas.length)];
    }
}
