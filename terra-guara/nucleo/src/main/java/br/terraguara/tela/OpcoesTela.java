package br.terraguara.tela;

import br.terraguara.jogo.Opcoes;

/** Ajustes de vídeo, controles e som. */
public final class OpcoesTela extends Tela {
    private static final String[] ABAS = {"Vídeo", "Controles", "Som"};
    private int aba;

    @Override
    public void fechou() {
        jogo.opcoes.gravar();
    }

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        Opcoes o = jogo.opcoes;
        u.veu(0.55f);
        float l = Math.min(p.larg - 30, 470), a = Math.min(p.alt - 14, 330), x = (p.larg - l) / 2, y = (p.alt - a) / 2;
        u.painel(x, y, l, a);
        for (int i = 0; i < 3; i++) if (u.botao(ABAS[i], x + 14 + i * (l - 24) / 3, y + 13, (l - 24) / 3 - 4, 28, aba == i ? Ui.FORTE : Ui.NORMAL, true)) aba = i;
        float ly = y + 48, lh = a - 96, h = 35, w = l - 44, bx = x + 20;
        int linhas = aba == 0 ? 8 : aba == 1 ? u.toque ? 8 : 4 : 2;
        float by = u.comecarLista("opcoes" + aba, x + 10, ly, l - 20, lh, linhas * h);
        if (aba == 0) {
            int longe = Math.round(3 + u.barra("Alcance da visão", o.alcance * 16 + " blocos", (o.alcance - 3) / 11f, bx, by, w, h) * 11);
            if (longe != o.alcance) {
                o.alcance = longe;
                o.aliviaSozinho = false;
            }
            by += h;
            int q = u.escolha("Qualidade", new String[] {"Leve", "Média", "Caprichada"}, o.qualidade, bx, by, w, h);
            if (q != o.qualidade) {
                o.qualidade = q;
                o.aliviaSozinho = false;
                jogo.aplicarQualidade();
            }
            by += h;
            o.aliviaSozinho = u.chave("Aliviar sozinho se ficar lento", o.aliviaSozinho, bx, by, w, h);
            by += h;
            o.campoDeVisao = Math.round(50 + u.barra("Campo de visão", o.campoDeVisao + "°", (o.campoDeVisao - 50) / 50f, bx, by, w, h) * 50);
            by += h;
            o.claridade = u.barra("Claridade", Math.round(o.claridade * 100) + "%", o.claridade, bx, by, w, h);
            by += h;
            o.tamanho = u.escolha("Tamanho da interface", new String[] {"Pequeno", "Normal", "Grande"}, o.tamanho, bx, by, w, h);
            by += h;
            o.balanco = u.chave("Balançar ao andar", o.balanco, bx, by, w, h);
            by += h;
            o.mostrarFps = u.chave("Mostrar quadros por segundo", o.mostrarFps, bx, by, w, h);
        } else if (aba == 1) {
            o.sensibilidade = u.barra("Sensibilidade", Math.round(o.sensibilidade * 100) + "%", o.sensibilidade, bx, by, w, h);
            by += h;
            o.inverterY = u.chave("Inverter para cima e para baixo", o.inverterY, bx, by, w, h);
            by += h;
            o.puloAutomatico = u.chave("Subir degraus sozinho", o.puloAutomatico, bx, by, w, h);
            by += h;
            if (u.toque) {
                o.miraNoCentro = u.chave("Mira no centro com botões", o.miraNoCentro, bx, by, w, h);
                by += h;
                o.canhoto = u.chave("Controles para canhoto", o.canhoto, bx, by, w, h);
                by += h;
                o.vibracao = u.chave("Vibrar", o.vibracao, bx, by, w, h);
                by += h;
                o.viuDicas = !u.chave("Mostrar as dicas de toque", !o.viuDicas, bx, by, w, h);
                by += h;
            }
            p.texto("Seu nome", bx, by + h / 2 - 4.5f, 13, Pincel.TINTA);
            if (u.botao(o.nome, Fonte.LAPIS, bx + w - 170, by + 3, 170, h - 6, Ui.NORMAL, true)) {
                jogo.pedirTexto("Seu nome", o.nome, 16, s -> {
                    if (!s.isBlank()) o.nome = s;
                    o.gravar();
                });
            }
        } else {
            o.volume = u.barra("Volume geral", Math.round(o.volume * 100) + "%", o.volume, bx, by, w, h);
            by += h;
            o.musica = u.barra("Música", Math.round(o.musica * 100) + "%", o.musica, bx, by, w, h);
        }
        u.fimDaLista();
        if (u.botao("Pronto", x + 20, y + a - 42, l - 40, 30, Ui.FORTE, true)) voltar();
    }
}
