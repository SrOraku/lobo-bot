package br.terraguara.tela;

import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Salvamento;
import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Lista dos mundos salvos. */
public final class MundosTela extends Tela {
    private List<Salvamento.Resumo> mundos;
    private Salvamento.Resumo escolhido;

    @Override
    protected void abriu() {
        mundos = Salvamento.listar(jogo.pastaDosMundos());
        escolhido = mundos.isEmpty() ? null : mundos.get(0);
    }

    /** Lista de novo e deixa este mundo marcado. */
    public void escolher(File pasta) {
        abriu();
        for (Salvamento.Resumo r : mundos) if (r.pasta().equals(pasta)) escolhido = r;
    }

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        u.veu(0.45f);
        float l = Math.min(p.larg - 30, 520), a = p.alt - 14, x = (p.larg - l) / 2, y = 7;
        u.painel(x, y, l, a);
        p.titulo("Seus mundos", x + l / 2, y + 26, 20, Pincel.TINTA, 0);
        float lc = Math.min(134, (l - 190) / 2);
        if (u.botao("Guardar cópia", Fonte.GUARDAR, x + 15, y + 13, lc, 26, Ui.NORMAL, escolhido != null)) jogo.plataforma.guardarCopia(escolhido.pasta(), escolhido.nome());
        if (u.botao("Trazer cópia", Fonte.TRAZER, x + l - 16 - lc, y + 13, lc, 26, Ui.NORMAL, true)) jogo.plataforma.trazerCopia();
        float ly = y + 46, lh = a - 98, h = 50, y0 = u.comecarLista("mundos", x + 14, ly, l - 28, lh, mundos.size() * h);
        SimpleDateFormat f = new SimpleDateFormat("dd/MM/yyyy HH:mm", Locale.forLanguageTag("pt-BR"));
        for (int i = 0; i < mundos.size(); i++) {
            Salvamento.Resumo r = mundos.get(i);
            float by = y0 + i * h;
            if (!u.aparece(by, h)) continue;
            boolean sel = r == escolhido;
            Ui.Dedo d = u.pegar(r, x + 14, by, l - 28, h);
            boolean em = d != null && Ui.dentro(d.x, d.y, x + 14, by, l - 28, h);
            p.papel(x + 16, by + 2, l - 34, h - 5, 6, sel ? 0xFFF7DE9A : em || u.sobre(x + 14, by, l - 28, h) ? 0xFFFFF6DC : Pincel.PAPEL2, sel ? Pincel.URUCUM : 0x901E1A17, sel ? 2 : 1.2f);
            p.icone(r.criativo() ? Fonte.ESTRELA : Fonte.CORACAO, x + 36, by + h / 2, 20, r.criativo() ? Pincel.IPE : Pincel.URUCUM, Pincel.TINTA, 1);
            p.texto(Pincel.caber(r.nome(), 15, l - 120), x + 56, by + 10, 15, Pincel.TINTA);
            p.texto((r.criativo() ? "Criativo" : "Sobrevivência") + "  •  dia " + (r.tempo() / Mundo.DIA + 1) + "  •  " + f.format(new Date(r.quando())), x + 56, by + 29, 10.5f, 0xFF6B5A44);
            if (d != null && d.acabou && em && !d.cancelado) {
                u.clique.run();
                if (sel) {
                    jogo.abrirMundo(r.pasta());
                    u.fimDaLista();
                    return;
                }
                escolhido = r;
            }
        }
        u.fimDaLista();
        if (mundos.isEmpty()) p.centro("Nenhum mundo ainda. Que tal criar o primeiro?", x + l / 2, ly + lh * 0.4f, 13, 0xFF6B5A44);
        float by = y + a - 44, w = (l - 48) / 4;
        if (u.botao("Jogar", x + 16, by, w * 1.35f, 32, Ui.FORTE, escolhido != null)) jogo.abrirMundo(escolhido.pasta());
        if (u.botao("Novo", Fonte.MAIS, x + 22 + w * 1.35f, by, w * 1.05f, 32, Ui.NORMAL, true)) jogo.abrir(new NovoMundoTela());
        if (u.botao("", Fonte.LIXO, x + 28 + w * 2.4f, by, w * 0.55f, 32, Ui.PERIGO, escolhido != null)) {
            Salvamento.Resumo r = escolhido;
            jogo.abrir(new ConfirmaTela("Apagar \"" + Pincel.caber(r.nome(), 16, 180) + "\"?", "O mundo e tudo o que há nele somem para sempre.", "Apagar", () -> {
                Salvamento.apagar(r.pasta());
                abriu();
            }));
        }
        if (u.botao("Voltar", x + 34 + w * 2.95f, by, w * 1.05f, 32)) voltar();
    }
}
