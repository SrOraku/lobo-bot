package br.terraguara.tela;

import br.terraguara.mundo.Salvamento;
import java.util.List;

/** Abertura do jogo. */
public final class InicioTela extends Tela {
    private List<Salvamento.Resumo> mundos;

    @Override
    protected void abriu() {
        mundos = Salvamento.listar(jogo.pastaDosMundos());
    }

    @Override
    public void voltar() {
        jogo.plataforma.sair();
    }

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        float l = p.larg, a = p.alt, w = Math.min(230, l * 0.4f), x = Math.max(u.mEsq, 14) + 16, q = 1 - (float) Math.pow(1 - Math.min(1, idade * 1.4f), 3);
        // Folheto de cordel à esquerda, com o arraial ao vivo atrás
        float pw = w + 36, dx = (q - 1) * (pw + 40);
        u.painel(x - 18 + dx, 8, pw, a - 16);
        x += dx;
        float cx = x + w / 2, topo = 20;
        float e = Math.min(5.2f, (a - 236) / 20.5f);
        if (e > 2) {
            float lx = cx - 10 * e;
            p.gravura(Fonte.ASTRO, cx + 1.2f * e, topo + 15.2f * e, e * 0.72f, Pincel.IPE, false);
            p.gravura(Fonte.ASTRO_CORTES, cx + 1.2f * e, topo + 15.2f * e, e * 0.72f, Pincel.TINTA, false);
            p.gravura(Fonte.MANDACARU, cx - 13.8f * e, topo + 19.6f * e, e * 0.62f, Pincel.MATA, false);
            p.gravura(Fonte.MANDACARU_CORTES, cx - 13.8f * e, topo + 19.6f * e, e * 0.62f, Pincel.PAPEL, false);
            p.gravura(Fonte.LOBO, lx, topo + 20 * e, e, Pincel.TINTA, false);
            p.gravura(Fonte.LOBO_CORTES, lx, topo + 20 * e, e, Pincel.PAPEL, false);
            p.caixa(x + 4, topo + 19.4f * e, w - 8, 2, Pincel.TINTA);
        }
        float ty = topo + 20 * e + 20;
        p.titulo("TERRA GUARÁ", cx, ty, Math.min(33, w * 0.148f), Pincel.URUCUM, 0);
        p.centro("um mundo de blocos, causos e bichos", cx, ty + 21, 10.5f, 0xFF6B5A44);
        float by = ty + 36, h = Math.min(38, (a - by - 34) / 4.3f), passo = h + 6;
        if (!mundos.isEmpty()) {
            if (u.botaoLegenda("Continuar", mundos.get(0).nome(), x, by, w, h, Ui.FORTE)) {
                jogo.abrirMundo(mundos.get(0).pasta());
                return;
            }
        } else if (u.botao("Começar a jogar", x, by, w, h, Ui.FORTE, true)) {
            jogo.abrir(new NovoMundoTela());
        }
        by += passo;
        if (u.botao("Mundos", Fonte.MUNDO, x, by, w, h, Ui.NORMAL, true)) jogo.abrir(new MundosTela());
        by += passo;
        if (u.botao("Opções", Fonte.ENGRENAGEM, x, by, (w - 6) / 2, h, Ui.NORMAL, true)) jogo.abrir(new OpcoesTela());
        if (u.botao("Ajuda", Fonte.AJUDA, x + (w + 6) / 2, by, (w - 6) / 2, h, Ui.NORMAL, true)) jogo.abrir(new AjudaTela());
        by += passo;
        if (u.botao("Sair", x, by, w, h * 0.8f)) jogo.plataforma.sair();
        p.contornado("versão " + br.terraguara.jogo.Jogo.VERSAO, l - u.mDir - 70, a - u.mBaixo - 16, 10.5f, Pincel.PAPEL, Pincel.TINTA);
    }
}
