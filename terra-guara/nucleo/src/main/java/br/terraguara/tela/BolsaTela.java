package br.terraguara.tela;

import br.terraguara.entidade.Jogador;
import br.terraguara.item.Inventario;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.item.Receitas;
import br.terraguara.mundo.EntidadeBloco;
import br.terraguara.util.Mat;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Predicate;

/** A bolsa do jogador de um lado e, do outro, o que estiver aberto: receitas, grade, baú, forno ou a lista do modo criativo. */
public final class BolsaTela extends Tela {
    public static final int BOLSA = 0, BANCADA = 1, BAU = 2, FORNO = 3;
    private static final int RECEITAS = 0, GRADE = 1, CATALOGO = 2;

    private final int tipo;
    private final EntidadeBloco bloco;
    private final Vagas vagas = new Vagas();
    private final Inventario grade, saida = new Inventario(1);
    private final int lado;
    private int aba;
    private Item.Grupo grupo;
    private Receitas.Receita escolhida;
    private long marca = -1;
    private final List<Receitas.Receita> visiveis = new ArrayList<>();
    private final java.util.Set<Receitas.Receita> possiveis = new java.util.HashSet<>();
    private float px, py, pl, pa, t;
    private float giroDoRetrato;
    private static final Item.Grupo[] GRUPOS = Item.Grupo.values();
    private static final String[] ICONES = {"tijolo", "caliandra", "bau", "picareta_ferro", "espiga", "lingote_ouro"};

    public BolsaTela(int tipo, EntidadeBloco bloco) {
        this.tipo = tipo;
        this.bloco = bloco;
        lado = tipo == BANCADA ? 3 : 2;
        grade = new Inventario(lado * lado);
    }

    @Override
    protected void abriu() {
        if (tipo == BOLSA && jogo.partida.jogador.criativo) aba = CATALOGO;
    }

    @Override
    public boolean pausa() {
        return false;
    }

    @Override
    public void fechou() {
        Jogador j = jogo.partida.jogador;
        Pilha p = vagas.encerrar();
        if (p != null) j.recolherOuSoltar(p);
        for (int i = 0; i < grade.vagas.length; i++) {
            if (grade.em(i) != null) j.recolherOuSoltar(grade.em(i));
            grade.por(i, null);
        }
        if (tipo == BAU) jogo.partida.som("bau", bloco.x + 0.5, bloco.y + 0.5, bloco.z + 0.5, 0.6f, 0.8f);
    }

    @Override
    public boolean tecla(int c) {
        if (c == 'E') {
            jogo.fecharTela();
            return true;
        }
        return false;
    }

    // ------------------------------------------------------------------ desenho

    @Override
    public void quadro(Ui u) {
        Jogador j = jogo.partida.jogador;
        Pincel p = u.p;
        if (!j.vivo() || bloco != null && (jogo.partida.mundo.entidadeBloco(bloco.x, bloco.y, bloco.z) != bloco || j.distancia2(bloco.x + 0.5, bloco.y + 0.5, bloco.z + 0.5) > 100)) {
            jogo.fecharTela();
            return;
        }
        u.veu(0.45f);
        vagas.comecar(u);
        if (!u.toque) vagas.rapido = jogo.teclas[br.terraguara.jogo.Teclas.SHIFT];
        pl = Math.min(p.larg - Math.max(16, u.mEsq + u.mDir + 8), 760);
        pa = Math.min(p.alt - 12, 346);
        px = (p.larg - pl) / 2;
        py = (p.alt - pa) / 2;
        t = Mat.limitar((pl - 40) * 0.545f / 9, 25, (pa - 40) / 8.2f);
        u.painel(px, py, pl, pa);
        float larguraBolsa = t * 9, bx = px + pl - larguraBolsa - 13, esq = px + 13, larguraEsq = bx - esq - 13;
        p.caixa(bx - 7.5f, py + 12, 1, pa - 24, 0x501E1A17);
        lateral(u, esq, py + 12, larguraEsq, pa - 24, j);
        bolsa(u, bx, larguraBolsa, j);
        if (u.botaoIcone(Fonte.FECHAR, px + pl - 21, py - 5, 27, Ui.PERIGO, true)) jogo.fecharTela();
        vagas.terminar(u, px - 6, py - 6, pl + 12, pa + 12, j::soltar);
    }

    /** Tira da bolsa para o outro lado, ou o contrário. */
    private void mover(Inventario inv, int i) {
        Jogador j = jogo.partida.jogador;
        Pilha p = inv.em(i);
        if (p == null) return;
        if (inv != j.inv) {
            j.inv.guardar(p, 0, Jogador.BOLSA);
        } else if (tipo == BAU) {
            bloco.inventario().guardar(p);
        } else if (tipo == FORNO) {
            Inventario f = bloco.inventario();
            if (Receitas.assado(p.item) != null) f.guardar(p, 0, 1);
            else if (p.item.combustivel > 0) f.guardar(p, 1, 2);
        } else if (i >= Jogador.BOLSA) {
            j.inv.guardar(p, 0, Jogador.BOLSA);
        } else if (p.item.parteArmadura >= 0 && j.inv.em(Jogador.BOLSA + p.item.parteArmadura) == null) {
            j.inv.por(Jogador.BOLSA + p.item.parteArmadura, p.copia(1));
            p.qtd--;
        } else if (aba == GRADE && tipo != BOLSA || aba == GRADE) {
            grade.guardar(p);
        } else if (i < Jogador.BARRA) {
            j.inv.guardar(p, Jogador.BARRA, Jogador.BOLSA);
        } else {
            j.inv.guardar(p, 0, Jogador.BARRA);
        }
        if (p.qtd <= 0) inv.por(i, null);
    }

    private void bolsa(Ui u, float x, float w, Jogador j) {
        Pincel p = u.p;
        float base = py + pa - 13 - t, topo = base - 6 - t * 3;
        for (int i = 0; i < 9; i++) vagas.vaga(u, x + i * t, base, t, j.inv, i, Vagas.TUDO, this::mover, i == j.vaga);
        for (int i = 9; i < 36; i++) vagas.vaga(u, x + (i % 9) * t, topo + (i / 9 - 1) * t, t, j.inv, i, Vagas.TUDO, this::mover, false);
        // Em cima: retrato, armadura e botões
        float cima = py + 13, alto = topo - cima - 6, av = Math.min(t * 0.94f, alto / 4), rl = Math.min(w * 0.34f, alto * 0.82f), rx = x + av + 6;
        for (int k = 0; k < 4; k++) {
            final int parte = k;
            Predicate<Pilha> cabe = q -> q.item.parteArmadura == parte;
            vagas.vaga(u, x, cima + k * av, av, j.inv, Jogador.BOLSA + k, cabe, this::mover, false);
            if (j.inv.em(Jogador.BOLSA + k) == null) p.item(Itens.ARMADURA[0][k], x + av * 0.15f, cima + k * av + av * 0.15f, av * 0.7f, 0.22f);
        }
        p.papel(rx, cima, rl, av * 4, 6, 0xFF8FB4C4, Pincel.TINTA, 1.6f);
        p.degrade(rx + 2.5f, cima + av * 2.6f, rl - 5, av * 1.4f - 2.5f, 0x003F7A48, 0xD03F7A48);
        p.descarregar();
        float alvo = 0, incl = 0;
        Ui.Dedo d = u.pegar("retrato", rx, cima, rl, av * 4);
        if (d != null) giroDoRetrato += d.dx * 1.6f;
        if (!u.toque) {
            alvo = Mat.limitar((u.mx - rx - rl / 2) * 0.35f, -50, 50);
            incl = Mat.limitar((u.my - cima - av) * 0.25f, -30, 30);
        }
        float e = p.escala;
        jogo.render.retrato(j, Math.round(rx * e), Math.round((p.alt - cima - av * 4) * e), Math.round(rl * e), Math.round(av * 4 * e), alvo + giroDoRetrato, incl);
        float bx = rx + rl + 8, bl = x + w - bx, linha = Math.min(27, (alto - 34) / 3);
        if (bl < 60) return;
        p.texto(Pincel.caber(tipo == BAU ? "Bolsa" : jogo.opcoes.nome, 14, bl), bx, cima + 3, 14, Pincel.TINTA);
        int prot = j.protecao();
        p.icone(Fonte.ESCUDO, bx + 6, cima + 28, 12, 0xFF7C8891, Pincel.TINTA, 1);
        p.texto(String.valueOf(prot), bx + 16, cima + 23.6f, 12, Pincel.TINTA);
        p.icone(Fonte.CORACAO, bx + 44, cima + 28, 12, Pincel.URUCUM, Pincel.TINTA, 1);
        p.texto(String.valueOf((int) Math.ceil(j.vida)), bx + 54, cima + 23.6f, 12, Pincel.TINTA);
        float by = cima + 39;
        if (u.toque) {
            if (u.botao(bl > 104 ? "Mover rápido" : "Mover", Fonte.MOVER, bx, by, bl, linha - 3, vagas.rapido ? Ui.FORTE : Ui.NORMAL, true)) vagas.rapido = !vagas.rapido;
            by += linha;
        }
        if (u.botao("Organizar", Fonte.ORDENAR, bx, by, bl, linha - 3, Ui.NORMAL, true)) j.inv.organizar(Jogador.BARRA, Jogador.BOLSA);
        by += linha;
        if (tipo == BAU && by + linha < topo + 2) {
            if (u.botao("Guardar tudo", Fonte.LARGAR, bx, by, bl, linha - 3, Ui.NORMAL, true)) for (int i = 9; i < 36; i++) if (j.inv.em(i) != null) mover(j.inv, i);
        } else if (by + linha < topo + 2 && u.botao("Causos " + j.causos.size() + "/21", Fonte.LIVRO, bx, by, bl, linha - 3, Ui.NORMAL, true)) {
            jogo.abrir(new CausosTela());
        }
    }

    private void lateral(Ui u, float x, float y, float w, float h, Jogador j) {
        if (tipo == BAU) bau(u, x, y, w, h);
        else if (tipo == FORNO) forno(u, x, y, w, h, j);
        else oficina(u, x, y, w, h, j);
    }

    private void bau(Ui u, float x, float y, float w, float h) {
        Pincel p = u.p;
        Inventario b = bloco.inventario();
        int n = b.vagas.length, cols = Math.max(4, Math.min(9, (int) (w / Math.min(t, w / 6)))), linhas = (n + cols - 1) / cols;
        float v = Math.min(w / cols, (h - 62) / linhas);
        p.texto("Baú", x, y + 3, 16, Pincel.TINTA);
        for (int i = 0; i < n; i++) vagas.vaga(u, x + i % cols * v, y + 26 + i / cols * v, v, b, i, Vagas.TUDO, this::mover, false);
        float by = y + h - 28;
        if (u.botao("Pegar tudo", Fonte.MOCHILA, x, by, Math.min(w * 0.56f, 130), 28, Ui.NORMAL, true)) for (int i = 0; i < n; i++) if (b.em(i) != null) mover(b, i);
        if (u.botao("", Fonte.ORDENAR, x + Math.min(w * 0.56f, 130) + 6, by, 34, 28, Ui.NORMAL, true)) b.organizar(0, n);
    }

    private void forno(Ui u, float x, float y, float w, float h, Jogador j) {
        Pincel p = u.p;
        EntidadeBloco.Forno f = (EntidadeBloco.Forno) bloco;
        float v = Math.min(44, w / 5), cx = x + w / 2, y0 = y + 34;
        p.texto("Forno", x, y + 3, 16, Pincel.TINTA);
        vagas.vaga(u, cx - v * 2.1f, y0, v, f.inv, 0, q -> Receitas.assado(q.item) != null, this::mover, false);
        vagas.vaga(u, cx - v * 2.1f, y0 + v * 2.05f, v, f.inv, 1, q -> q.item.combustivel > 0, this::mover, false);
        vagas.vaga(u, cx + v * 1.1f, y0 + v, v, f.inv, 2, Vagas.NADA, this::mover, false);
        // Fogo e seta de andamento
        float q = f.queimaTotal > 0 ? (float) f.queimando / f.queimaTotal : 0, fx = cx - v * 1.6f, fy = y0 + v * 1.52f;
        p.icone(Fonte.FOGO, fx, fy, v * 0.8f, 0xFFB9A98A, Pincel.comAlfa(Pincel.TINTA, 0.5f), 1);
        if (q > 0) {
            p.recortar(fx - v / 2, fy + v * 0.4f - v * 0.8f * q, v, v * 0.8f * q + 2);
            p.icone(Fonte.FOGO, fx, fy, v * 0.8f, 0xFFF08A24, Pincel.URUCUM, 1);
            p.fimDoRecorte();
        }
        float sx = cx - v * 0.75f, sl = v * 1.5f, sy = y0 + v * 1.5f;
        p.papel(sx, sy - 5, sl, 10, 4, Pincel.PAPEL3, Pincel.TINTA, 1.4f);
        float a = (float) f.progresso / EntidadeBloco.Forno.TEMPO;
        if (a > 0.02f) p.papel(sx, sy - 5, Math.max(8, sl * a), 10, 4, Pincel.IPE, Pincel.TINTA, 1.4f);
        p.icone(Fonte.DIREITA, sx + sl - 4, sy, 14, Pincel.TINTA);
        // Sugestões do que dá para assar com o que há na bolsa
        float ly = y0 + v * 3.3f;
        p.texto(Pincel.caber("Dá para assar:", 12, w), x, ly, 12, 0xFF6B5A44);
        int k = 0, cols = (int) (w / 32);
        for (Receitas.Assado r : Receitas.ASSADOS) {
            int tem = j.inv.contar(r.entrada);
            if (tem == 0 || k >= cols) continue;
            float bx = x + k * 32, by = ly + 14;
            Ui.Dedo d = u.pegar("assar" + r.entrada.chave, bx, by, 30, 30);
            boolean em = d != null && Ui.dentro(d.x, d.y, bx, by, 30, 30);
            p.papel(bx, by, 30, 30, 4, em ? Pincel.IPE : Pincel.PAPEL2, Pincel.TINTA, 1.2f);
            p.pilha(new Pilha(r.entrada, tem), bx + 4, by + 4, 22);
            if (d != null && d.acabou && em) {
                u.clique.run();
                for (int i = 0; i < Jogador.BOLSA; i++) if (j.inv.em(i) != null && j.inv.em(i).item == r.entrada) mover(j.inv, i);
            }
            k++;
        }
        if (k == 0) p.paragrafo("Nada na bolsa por enquanto. Areia, minérios brutos, barro, troncos e comida crua servem.", x, ly + 17, w, 11.5f, Pincel.TINTA);
    }

    // ------------------------------------------------------------------ receitas, grade e catálogo

    private void oficina(Ui u, float x, float y, float w, float h, Jogador j) {
        Pincel p = u.p;
        List<String> nomes = new ArrayList<>();
        List<Integer> quais = new ArrayList<>();
        if (jogo.partida.jogador.criativo && tipo == BOLSA) {
            nomes.add("Itens");
            quais.add(CATALOGO);
        }
        nomes.add("Receitas");
        quais.add(RECEITAS);
        nomes.add(lado == 3 ? "Bancada" : "Na mão");
        quais.add(GRADE);
        float bl = (w + 4) / nomes.size();
        for (int i = 0; i < nomes.size(); i++) if (u.botao(nomes.get(i), x + i * bl, y, bl - 4, 25, aba == quais.get(i) ? Ui.FORTE : Ui.NORMAL, true)) aba = quais.get(i);
        if (aba == GRADE) montar(u, x, y + 31, w, h - 31, j);
        else if (aba == CATALOGO) catalogo(u, x, y + 31, w, h - 31, j);
        else livro(u, x, y + 31, w, h - 31, j);
    }

    /** Fileira de botões com um item de exemplo de cada grupo. */
    private void grupos(Ui u, float x, float y, float w) {
        float g = Math.min(29, (w + 2) / (GRUPOS.length + 1));
        for (int i = -1; i < GRUPOS.length; i++) {
            float bx = x + (i + 1) * g;
            Item.Grupo q = i < 0 ? null : GRUPOS[i];
            Ui.Dedo d = u.pegar("grupo" + i, bx, y, g - 2, g - 2);
            boolean em = d != null && Ui.dentro(d.x, d.y, bx, y, g, g), sobre = u.sobre(bx, y, g - 2, g - 2);
            u.p.papel(bx, y, g - 2, g - 2, 5, grupo == q ? Pincel.IPE : em || sobre ? 0xFFFFF6DC : Pincel.PAPEL2, Pincel.TINTA, 1.3f);
            if (i < 0) u.p.icone(Fonte.ESTRELA, bx + g / 2 - 1, y + g / 2 - 1, g * 0.52f, Pincel.TINTA);
            else if (Itens.porChave(ICONES[i]) != null) u.p.item(Itens.porChave(ICONES[i]), bx + 3, y + 3, g - 8, 1);
            if (sobre) u.dica(i < 0 ? "Tudo" : nome(q), bx, y + g);
            if (d != null && d.acabou && em) {
                grupo = q;
                marca = -1;
                u.voltarAoTopo("livro");
                u.voltarAoTopo("catalogo");
                u.clique.run();
            }
        }
    }

    private static String nome(Item.Grupo g) {
        return switch (g) {
            case CONSTRUCAO -> "Construção";
            case NATUREZA -> "Natureza";
            case UTILIDADES -> "Utilidades";
            case FERRAMENTAS -> "Ferramentas";
            case COMIDA -> "Comida";
            case MATERIAIS -> "Materiais";
        };
    }

    private void atualizarReceitas(Jogador j) {
        long m = grupo == null ? 7 : grupo.ordinal() + 11;
        for (int i = 0; i < Jogador.BOLSA; i++) {
            Pilha q = j.inv.em(i);
            m = m * 1000003 + (q == null ? 0 : q.item.id * 131L + q.qtd);
        }
        if (m == marca) return;
        marca = m;
        possiveis.clear();
        visiveis.clear();
        for (Receitas.Receita r : Receitas.TODAS) {
            if (lado == 2 && !r.cabeNaMao()) continue;
            if (Receitas.separar(r, j.inv) != null) possiveis.add(r);
            if (grupo == null || r.resultado.grupo == grupo) visiveis.add(r);
        }
        visiveis.sort((a, b) -> Boolean.compare(possiveis.contains(b), possiveis.contains(a)));
    }

    private void livro(Ui u, float x, float y, float w, float h, Jogador j) {
        Pincel p = u.p;
        atualizarReceitas(j);
        grupos(u, x, y, w);
        float g = Math.min(29, (w + 2) / (GRUPOS.length + 1));
        float detalhe = 92, ly = y + g + 3, lh = h - g - 3 - detalhe - 5;
        int cols = Math.max(4, Math.round((w - 9) / 34)), linhas = (visiveis.size() + cols - 1) / cols;
        float q = (w - 9) / cols;
        float y0 = u.comecarLista("livro", x, ly, w, lh, linhas * q);
        for (int i = 0; i < visiveis.size(); i++) {
            float bx = x + i % cols * q, by = y0 + i / cols * q;
            if (!u.aparece(by, q)) continue;
            Receitas.Receita r = visiveis.get(i);
            boolean da = possiveis.contains(r);
            Ui.Dedo d = u.pegar(r, bx, by, q, q);
            boolean em = d != null && Ui.dentro(d.x, d.y, bx, by, q, q), sobre = u.sobre(bx, by, q, q) && Ui.dentro(u.mx, u.my, x, ly, w, lh);
            p.papel(bx + 1, by + 1, q - 2, q - 2, 4, r == escolhida ? Pincel.IPE : em || sobre ? 0xFFFFF6DC : da ? Pincel.PAPEL2 : 0xFFDCCBA6, Pincel.comAlfa(Pincel.TINTA, da ? 0.9f : 0.35f), 1.1f);
            float m = q * 0.13f, antes = p.alfa;
            if (!da) p.alfa *= 0.42f;
            p.pilha(new Pilha(r.resultado, r.qtd), bx + m, by + m, q - m * 2);
            p.alfa = antes;
            if (d != null && d.acabou && em && !d.cancelado) {
                u.clique.run();
                if (r == escolhida && da) fabricar(r, j, vagas.rapido);
                escolhida = r;
            }
        }
        u.fimDaLista();
        // Receita escolhida
        float dy = y + h - detalhe;
        p.papel(x, dy, w, detalhe, 6, Pincel.PAPEL2, Pincel.TINTA, 1.3f);
        if (escolhida == null) {
            p.paragrafo(visiveis.isEmpty() ? "Nenhuma receita deste tipo aqui." : "Toque numa receita para ver o que ela pede. As mais fortes já dá para fazer com o que está na bolsa."
                + (lado == 2 ? " Outras precisam de uma bancada." : ""), x + 10, dy + 11, w - 20, 12, 0xFF6B5A44);
            return;
        }
        Receitas.Receita r = escolhida;
        boolean da = possiveis.contains(r);
        int cg = Math.max(r.largura, 1), lg = Math.max(r.altura, 1);
        if (r.semFormato()) {
            cg = Math.min(3, r.itens.length);
            lg = (r.itens.length + cg - 1) / cg;
        }
        float v = Math.min(25, (detalhe - 12) / 3), gx = x + 8, gy = dy + (detalhe - v * lg) / 2;
        java.util.Map<Item, Integer> usados = new java.util.HashMap<>();
        for (int i = 0; i < r.itens.length; i++) {
            if (r.itens[i] == null) continue;
            Item[] ops = r.itens[i].opcoes;
            Item mostra = null;
            for (Item o : ops) if (j.inv.contar(o) > usados.getOrDefault(o, 0)) mostra = o;
            boolean tem = mostra != null;
            if (!tem) mostra = ops[(int) (u.tempo) % ops.length];
            else usados.merge(mostra, 1, Integer::sum);
            float ix = gx + i % cg * v, iy = gy + i / cg * v;
            p.papel(ix, iy, v - 1.5f, v - 1.5f, 3, tem ? Pincel.PAPEL : 0xFFE9B7A2, tem ? 0xA01E1A17 : Pincel.URUCUM, 1);
            p.item(mostra, ix + 2.5f, iy + 2.5f, v - 6.5f, tem ? 1 : 0.75f);
            if (u.sobre(ix, iy, v, v)) u.dica(mostra.nome, ix + v, iy - 6);
        }
        float tx = gx + v * 3 + 8, tw = x + w - tx - 8;
        List<String> ls = Pincel.linhas(r.resultado.nome + (r.qtd > 1 ? " ×" + r.qtd : ""), 13, tw);
        for (int i = 0; i < Math.min(2, ls.size()); i++) p.texto(ls.get(i), tx, dy + 9 + i * 16, 13, Pincel.TINTA);
        if (ls.size() < 2 && !r.resultado.dica.isEmpty()) p.texto(Pincel.caber(r.resultado.dica, 10.5f, tw), tx, dy + 27, 10.5f, 0xFF6B5A44);
        float bl = Math.min(110, tw * 0.62f), by = dy + detalhe - 36;
        if (u.botao("Fazer", Fonte.MARTELO, tx, by, bl, 28, Ui.FORTE, da)) fabricar(r, j, false);
        if (u.botao("Tudo", tx + bl + 5, by, Math.min(60, tw - bl - 5), 28, Ui.NORMAL, da)) fabricar(r, j, true);
    }

    private void fabricar(Receitas.Receita r, Jogador j, boolean tudo) {
        int feitos = 0;
        while (feitos < (tudo ? 64 : 1) && j.temLugar(new Pilha(r.resultado, 1))) {
            Pilha q = Receitas.fabricar(r, j.inv);
            if (q == null) break;
            j.recolherOuSoltar(q);
            feitos++;
        }
        if (feitos > 0) {
            jogo.audio.tocar("clique", 0.7f, 1.25f);
            j.aoObter(r.resultado);
        }
        marca = -1;
    }

    private void montar(Ui u, float x, float y, float w, float h, Jogador j) {
        Pincel p = u.p;
        float v = Math.min(46, Math.min(w / (lado + 2.4f), (h - 40) / lado)), gx = x + (w - v * (lado + 2.2f)) / 2, gy = y + 14;
        for (int i = 0; i < grade.vagas.length; i++) vagas.vaga(u, gx + i % lado * v, gy + i / lado * v, v, grade, i, Vagas.TUDO, this::mover, false);
        Receitas.Receita r = Receitas.procurar(grade.vagas, lado);
        float sx = gx + v * lado + v * 0.12f, sy = gy + v * lado / 2;
        p.icone(Fonte.DIREITA, sx + v * 0.4f, sy, v * 0.6f, r != null ? Pincel.TINTA : Pincel.comAlfa(Pincel.TINTA, 0.35f));
        float rx = sx + v * 0.95f, ry = sy - v * 0.58f, rt = v * 1.16f;
        saida.por(0, r == null ? null : new Pilha(r.resultado, r.qtd));
        Ui.Dedo d = u.pegar("resultado", rx, ry, rt, rt);
        boolean em = d != null && Ui.dentro(d.x, d.y, rx, ry, rt, rt);
        p.papel(rx, ry, rt, rt, 5, r == null ? Pincel.PAPEL3 : em || u.sobre(rx, ry, rt, rt) ? 0xFFFFE9A8 : Pincel.IPE, Pincel.TINTA, 1.8f);
        p.pilha(saida.em(0), rx + rt * 0.14f, ry + rt * 0.14f, rt * 0.72f);
        if (r != null && d != null && d.acabou && em) {
            u.clique.run();
            int vezes = vagas.rapido ? 64 : 1;
            for (int k = 0; k < vezes && Receitas.procurar(grade.vagas, lado) == r && j.temLugar(new Pilha(r.resultado, 1)); k++) {
                for (int i = 0; i < grade.vagas.length; i++) if (grade.em(i) != null) grade.consumir(i, 1);
                j.recolherOuSoltar(new Pilha(r.resultado, r.qtd));
                j.aoObter(r.resultado);
            }
        }
        float ty = gy + v * lado + 14;
        p.paragrafo(r != null ? r.resultado.nome + ". Toque no resultado para fazer." : "Arrume os itens na grade para descobrir receitas. " + (u.toque ? "Segure uma pilha para dividir." : "Botão direito divide a pilha."),
            x + 2, ty, w - 4, 12, 0xFF6B5A44);
    }

    private void catalogo(Ui u, float x, float y, float w, float h, Jogador j) {
        Pincel p = u.p;
        grupos(u, x, y, w);
        float g = Math.min(29, (w + 2) / (GRUPOS.length + 1)), ly = y + g + 3, lh = h - g - 3;
        List<Item> l = new ArrayList<>();
        for (Item i : Itens.TODOS) if (grupo == null || i.grupo == grupo) l.add(i);
        int cols = Math.max(4, Math.round((w - 9) / 34));
        float q = (w - 9) / cols;
        float y0 = u.comecarLista("catalogo", x, ly, w, lh, (l.size() + cols - 1) / cols * q);
        for (int i = 0; i < l.size(); i++) {
            float bx = x + i % cols * q, by = y0 + i / cols * q;
            if (!u.aparece(by, q)) continue;
            Item it = l.get(i);
            Ui.Dedo d = u.pegar(it, bx, by, q, q);
            boolean em = d != null && Ui.dentro(d.x, d.y, bx, by, q, q), sobre = u.sobre(bx, by, q, q) && Ui.dentro(u.mx, u.my, x, ly, w, lh);
            p.papel(bx + 1, by + 1, q - 2, q - 2, 4, em || sobre ? 0xFFFFF6DC : Pincel.PAPEL2, 0x901E1A17, 1);
            p.item(it, bx + q * 0.13f, by + q * 0.13f, q * 0.74f, 1);
            if (sobre || em && d.tempo > 0.3f) u.dica(Vagas.descrever(new Pilha(it, 1)), bx + q + 3, by - 6);
            if (d != null && d.acabou && em && !d.cancelado && d.tempo < 0.6f) {
                u.clique.run();
                dar(j, it);
            }
        }
        u.fimDaLista();
    }

    /** No criativo, o item vai direto para a barra: num espaço livre ou no que está selecionado. */
    private void dar(Jogador j, Item it) {
        for (int i = 0; i < Jogador.BARRA; i++) {
            if (j.inv.em(i) != null && j.inv.em(i).item == it) {
                j.vaga = i;
                j.inv.em(i).qtd = it.maximo;
                return;
            }
        }
        int onde = j.vaga;
        if (j.inv.em(onde) != null) for (int i = 0; i < Jogador.BARRA; i++) {
            if (j.inv.em(i) == null) {
                onde = i;
                break;
            }
        }
        j.inv.por(onde, new Pilha(it, it.maximo));
        j.vaga = onde;
    }
}
