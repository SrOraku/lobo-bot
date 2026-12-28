package br.terraguara.tela;

import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.jogo.Partida;
import br.terraguara.mundo.Causo;

/** A coleção de causos, que também serve de guia do que fazer. */
public final class CausosTela extends Tela {
    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        Partida s = jogo.partida;
        u.veu(0.55f);
        float l = Math.min(p.larg - 24, 620), a = p.alt - 14, x = (p.larg - l) / 2, y = 7;
        u.painel(x, y, l, a);
        Causo[] t = Causo.values();
        int feitos = s.jogador.causos.size();
        p.texto("Causos pra contar", x + 18, y + 16, 18, Pincel.TINTA);
        p.direita(feitos + " de " + t.length, x + l - 44, y + 19, 13, 0xFF6B5A44);
        p.papel(x + 18, y + 36, l - 36, 7, 3, Pincel.PAPEL3, Pincel.TINTA, 1);
        if (feitos > 0) p.papel(x + 18, y + 36, Math.max(7, (l - 36) * feitos / t.length), 7, 3, Pincel.IPE, Pincel.TINTA, 1);
        int cols = l > 480 ? 2 : 1;
        float cw = (l - 30) / cols, ch = 50, ly = y + 50, lh = a - 88;
        float y0 = u.comecarLista("causos", x + 12, ly, l - 24, lh, (t.length + cols - 1) / cols * ch);
        for (int i = 0; i < t.length; i++) {
            float bx = x + 14 + i % cols * cw, by = y0 + i / cols * ch;
            if (!u.aparece(by, ch)) continue;
            boolean tem = s.jogador.causos.contains(t[i]);
            p.papel(bx + 2, by + 2, cw - 4, ch - 4, 6, tem ? 0xFFF7DE9A : Pincel.PAPEL2, Pincel.comAlfa(Pincel.TINTA, tem ? 1 : 0.4f), 1.3f);
            Item it = Itens.porChave(t[i].icone);
            float antes = p.alfa;
            if (!tem) p.alfa *= 0.5f;
            if (it != null) p.item(it, bx + 10, by + 9, 32, 1);
            p.alfa = antes;
            p.texto(Pincel.caber(t[i].titulo, 13, cw - 62), bx + 50, by + 10, 13, Pincel.TINTA);
            var ls = Pincel.linhas(t[i].texto, 10.5f, cw - 60);
            for (int k = 0; k < Math.min(2, ls.size()); k++) p.texto(ls.get(k), bx + 50, by + 25 + k * 12, 10.5f, 0xFF6B5A44);
            if (tem) p.icone(Fonte.CERTO, bx + cw - 16, by + 14, 13, Pincel.MATA);
        }
        u.fimDaLista();
        String r = "Quebrou " + s.jogador.blocosQuebrados + " blocos, colocou " + s.jogador.blocosColocados + ", derrotou " + s.jogador.derrotados + ", andou " + (int) s.jogador.andado + " m.";
        p.texto(Pincel.caber(r, 11, l - 130), x + 18, y + a - 23, 11, 0xFF6B5A44);
        if (u.botao("Voltar", x + l - 104, y + a - 34, 90, 26, Ui.FORTE, true)) voltar();
    }
}
