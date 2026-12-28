package br.terraguara.tela;

import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Jogador;
import br.terraguara.entidade.Mapinguari;
import br.terraguara.entidade.Mira;
import br.terraguara.item.Efeito;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.jogo.Jogo;
import br.terraguara.jogo.Partida;
import br.terraguara.jogo.Teclas;
import br.terraguara.mundo.Causo;
import br.terraguara.util.Mat;

/** O que fica na tela durante o jogo, e a tradução de dedos, teclado e mouse em ações do jogador. */
public final class Hud {
    /** Botão redondo de toque. */
    private static final class Botao {
        final char icone;
        float x, y, r;
        boolean visivel;
        Ui.Dedo dedo;
        boolean comecou, acabou;
        long desde;

        Botao(char icone) {
            this.icone = icone;
        }

        boolean apertado() {
            return dedo != null;
        }
    }

    private final Jogo jogo;
    private final Botao pular = new Botao(Fonte.PULAR), agachar = new Botao(Fonte.AGACHAR), usar = new Botao(Fonte.MAO), quebrar = new Botao(Fonte.QUEBRAR), mao = new Botao(Fonte.MAO);
    private final Botao mochila = new Botao(Fonte.MOCHILA), pausa = new Botao(Fonte.PAUSA), camera = new Botao(Fonte.CAMERA), balao = new Botao(Fonte.BALAO);
    private final Botao correr = new Botao(Fonte.CORRER), voar = new Botao(Fonte.VOAR);
    private final Botao[] botoes = {pular, agachar, correr, voar, usar, quebrar, mao, mochila, pausa, camera, balao};

    private Ui.Dedo manche, olhar, minerando;
    private float mancheX, mancheY;
    private boolean agachadoFixo, corridaFixa, comendo, repetirUso;
    private long ultimoPulo;
    private float barraX, barraY, vagaT;
    private int vagaAntes = -1;
    private float tempoDoCauso;
    private Causo causoNaTela;
    private final float[] direcao = new float[2];
    private Mapinguari chefe;
    private float vidaMostrada = 1;

    public Hud(Jogo jogo) {
        this.jogo = jogo;
    }

    /** Larga tudo: chamado quando uma tela abre por cima. */
    public void soltar() {
        manche = olhar = minerando = null;
        for (Botao b : botoes) b.dedo = null;
        repetirUso = comendo = false;
        Partida s = jogo.partida;
        if (s == null) return;
        Jogador j = s.jogador;
        s.quebrando = false;
        j.eixoFrente = j.eixoLado = 0;
        j.querPular = j.querCorrer = j.segurandoUso = false;
        if (!jogo.ui.toque) j.querAgachar = false;
    }

    // ------------------------------------------------------------------ posições

    private void posicoes(Ui u, Jogador j) {
        float l = u.p.larg, a = u.p.alt, k = jogo.opcoes.tamanho == 0 ? 0.86f : jogo.opcoes.tamanho == 1 ? 1 : 1.2f;
        vagaT = Math.min(36 * (u.toque ? Math.min(k, 1.08f) : 1), (l - (u.toque ? 250 : 60)) / 10);
        barraX = (l - vagaT * 9 - (u.toque ? vagaT + 4 : 0)) / 2;
        barraY = a - u.mBaixo - vagaT - 5;
        boolean c = jogo.opcoes.canhoto, centro = jogo.opcoes.miraNoCentro;
        float dir = c ? u.mEsq : u.mDir, base = a - u.mBaixo, cima = Math.max(u.mDir, 6);
        por(pular, l, dir + 52 * k, base - 62 * k, 31 * k, c, u);
        por(agachar, l, dir + 40 * k, base - 136 * k, 21 * k, c, u);
        por(voar, l, dir + 40 * k, base - 188 * k, 21 * k, c, u);
        por(correr, l, margemDoManche(u) + 26 * k, base - 156 * k, 20 * k, !c, u);
        por(usar, l, dir + 116 * k, base - 108 * k, 26 * k, c, u);
        por(quebrar, l, dir + 116 * k, base - (centro ? 170 : 108) * k, 26 * k, c, u);
        por(mao, l, dir + 116 * k, base - 108 * k, 26 * k, c, u);
        por(pausa, l, cima + 20, u.mCima + 24, 16, false, u);
        por(camera, l, cima + 60, u.mCima + 24, 16, false, u);
        por(balao, l, cima + 100, u.mCima + 24, 16, false, u);
        mochila.r = vagaT / 2;
        mochila.x = barraX + vagaT * 9 + 4 + mochila.r;
        mochila.y = barraY + mochila.r;
        mochila.visivel = u.toque;
        Pilha p = j.naMao();
        usar.visivel = u.toque && p != null && temUso(p.item) && !centro;
        quebrar.visivel = mao.visivel = u.toque && centro;
        voar.visivel = u.toque && j.criativo;
    }

    /** Espaço entre a borda da tela e o direcional, do lado em que ele fica. */
    private float margemDoManche(Ui u) {
        return Math.max(jogo.opcoes.canhoto ? u.mDir : u.mEsq, 10);
    }

    private static void por(Botao b, float l, float daBorda, float y, float r, boolean espelha, Ui u) {
        b.x = espelha ? daBorda : l - daBorda;
        b.y = y;
        b.r = r;
        b.visivel = u.toque;
    }

    /** Itens que se usam sem apontar para um bloco ganham um botão próprio. */
    private static boolean temUso(Item i) {
        return i.fome > 0 || i.bebida || i == Itens.ARCO || i == Itens.VARA || i == Itens.ROJAO || i == Itens.BERRANTE || i == Itens.BUSSOLA || i == Itens.MUIRAQUITA || i.parteArmadura >= 0;
    }

    // ------------------------------------------------------------------ comandos

    public void controles(Ui u, Partida s, float dt) {
        Jogador j = s.jogador;
        posicoes(u, j);
        if (j.vaga != vagaAntes) {
            vagaAntes = j.vaga;
            Pilha p = j.naMao();
            s.ultimoItem = p == null ? null : p.item;
            s.tempoDoItem = 0;
            if (!u.toque) repetirUso = false;
        }
        for (Botao b : botoes) apertar(u, b);
        barra(u, j);
        if (!j.vivo()) return;
        if (pausa.acabou) jogo.pausar();
        if (camera.acabou) s.visao = (s.visao + 1) % 3;
        if (balao.acabou) jogo.abrir(new ComandosTela());
        if (mochila.acabou) jogo.abrir(new BolsaTela(BolsaTela.BOLSA, null));
        if (jogo.telaAberta()) return;
        if (j.dormindo > 0) {
            if (pular.comecou || agachar.comecou) j.acordar();
            return;
        }
        if (u.toque) toque(u, s, j, dt);
        else teclado(u, s, j);
        s.mirar(u.toque && !jogo.opcoes.miraNoCentro && minerando != null ? direcao[0] : 0, u.toque && !jogo.opcoes.miraNoCentro && minerando != null ? direcao[1] : 0);
        if (comendo && j.usando == 0) comendo = false;
        if (repetirUso && j.usar(s.mira, true)) j.segurandoUso = true;
    }

    private void apertar(Ui u, Botao b) {
        b.comecou = b.acabou = false;
        if (!b.visivel) {
            b.dedo = null;
            return;
        }
        float f = b.r * 1.18f;
        Ui.Dedo d = u.pegar(b, b.x - f, b.y - f, f * 2, f * 2);
        b.dedo = d == null || d.acabou ? null : d;
        if (d == null) return;
        b.comecou = d.comecou;
        b.acabou = d.acabou && !d.cancelado && Math.hypot(d.x - b.x, d.y - b.y) < b.r * 1.6f;
        b.desde = d.desde;
        if (d.comecou) u.vibra.run();
    }

    private void barra(Ui u, Jogador j) {
        for (int i = 0; i < 9; i++) {
            Ui.Dedo d = u.toque ? u.pegar("vaga" + i, barraX + i * vagaT, barraY - 4, vagaT, vagaT + 12) : null;
            if (d != null && d.comecou) {
                j.vaga = i;
                u.vibra.run();
            }
        }
    }

    private void toque(Ui u, Partida s, Jogador j, float dt) {
        float l = u.p.larg, a = u.p.alt, raio = 46;
        boolean canhoto = jogo.opcoes.canhoto;
        // Dedos novos que não pegaram nenhum botão: um lado anda, o outro olha.
        for (Ui.Dedo d : u.dedos) {
            if (!d.comecou || d.dono != null || noBotaoDasDicas(u, d)) continue;
            boolean ladoDoManche = canhoto ? d.x > l * 0.60f : d.x < l * 0.40f;
            if (ladoDoManche && d.y > a * 0.34f && manche == null) {
                manche = d;
                d.dono = "manche";
                mancheX = Mat.limitar(d.x, raio + 4, l - raio - 4);
                mancheY = Math.min(d.y, a - raio * 0.7f);
            } else {
                d.dono = "olhar";
                if (olhar == null) olhar = d;
            }
        }
        // Manche
        float fx = 0, fy = 0;
        if (manche != null) {
            fx = (manche.x - mancheX) / raio;
            fy = (manche.y - mancheY) / raio;
            float n = (float) Math.hypot(fx, fy);
            if (manche.acabou) {
                Ui.Dedo d = manche;
                manche = null;
                if (!d.andou && d.tempo < 0.22f && !jogo.opcoes.miraNoCentro) tocarMundo(u, s, j, d.x, d.y);
                if (jogo.telaAberta()) return;
                fx = fy = 0;
                j.querCorrer = false;
            } else {
                if (n > 1.9f) {
                    // Dedo muito longe: a base vai atrás.
                    mancheX += (manche.x - mancheX) * (1 - 1.9f / n);
                    mancheY += (manche.y - mancheY) * (1 - 1.9f / n);
                }
                j.querCorrer = (n > 1.18f || corridaFixa && n > 0.5f) && -fy > 0.6f * n;
                if (j.querCorrer && n < 1) {
                    fx /= n;
                    fy /= n;
                    n = 1;
                }
                if (n > 1) {
                    fx /= n;
                    fy /= n;
                } else if (n < 0.14f) {
                    fx = fy = 0;
                }
            }
        } else {
            j.querCorrer = false;
        }
        j.eixoLado = fx;
        j.eixoFrente = -fy;
        // Olhar, tocar e segurar
        if (olhar != null) {
            float g = 0.17f + 0.74f * jogo.opcoes.sensibilidade;
            if (olhar.andou || minerando == olhar) {
                j.giro += olhar.dx * g;
                j.inclina = Mat.limitar(j.inclina + olhar.dy * g * (jogo.opcoes.inverterY ? -1 : 1), -90, 90);
            }
            if (!jogo.opcoes.miraNoCentro) {
                if (minerando == null && !olhar.andou && olhar.tempo > 0.27f && !olhar.acabou) {
                    minerando = olhar;
                    apontar(u, s, j, olhar.x, olhar.y);
                    s.mirar(direcao[0], direcao[1]);
                    if (s.mira.tipo == Mira.ENTIDADE) j.golpear(s.mira);
                    u.vibra.run();
                } else if (olhar.acabou && !olhar.andou && !olhar.cancelado && minerando != olhar && olhar.tempo < 0.35f) {
                    tocarMundo(u, s, j, olhar.x, olhar.y);
                    // O toque abriu um baú, uma bancada, uma conversa: os controles já foram largados.
                    if (jogo.telaAberta()) return;
                }
            }
            if (olhar.acabou) {
                if (minerando == olhar) minerando = null;
                olhar = null;
            }
        }
        if (minerando != null) {
            apontar(u, s, j, minerando.x, minerando.y);
            s.mirar(direcao[0], direcao[1]);
            if (s.mira.tipo == Mira.ENTIDADE) j.golpear(s.mira);
        }
        s.quebrando = minerando != null || quebrar.apertado();
        if (quebrar.comecou) {
            s.mirar(0, 0);
            j.golpear(s.mira);
        } else if (quebrar.apertado() && s.mira.tipo == Mira.ENTIDADE) {
            j.golpear(s.mira);
        }
        // Correr, pular, voar e agachar
        if (correr.comecou) {
            corridaFixa = !corridaFixa;
            if (corridaFixa && j.fome <= 6 && !j.criativo) s.aviso("Com essa fome não dá para correr. Coma alguma coisa.");
        }
        if (voar.comecou) j.alternarVoo();
        if (pular.comecou) {
            j.puloPedido = true;
            if (j.criativo && pular.desde - ultimoPulo < 350_000_000L) {
                j.alternarVoo();
                ultimoPulo = 0;
            } else {
                ultimoPulo = pular.desde;
            }
        }
        j.querPular = pular.apertado();
        if (j.voando) {
            j.querAgachar = agachar.apertado();
            agachadoFixo = false;
        } else {
            if (agachar.comecou) {
                if (j.montaria != null) j.desmontar();
                else agachadoFixo = !agachadoFixo;
            }
            j.querAgachar = agachadoFixo;
        }
        // Botões de usar
        Botao b = mao.visivel ? mao : usar;
        if (b.comecou) {
            s.mirar(0, 0);
            Item i = j.naMao() == null ? null : j.naMao().item;
            boolean fez = j.usar(s.mira, false);
            if (jogo.telaAberta()) return;
            if (!fez && b == mao) j.golpear(new Mira());
            comendo = fez && i != null && (i.fome > 0 || i.bebida);
            repetirUso = b == mao;
        }
        if (!b.apertado()) repetirUso = false;
        j.segurandoUso = b.apertado() || comendo;
    }

    /** Direção do dedo em relação ao centro da tela, em graus. */
    private void apontar(Ui u, Partida s, Jogador j, float x, float y) {
        double[] d = new double[3];
        s.cena.camera.direcao(x / u.p.larg * 2 - 1, 1 - y / u.p.alt * 2, d);
        if (s.visao != 0) {
            // De fora, a linha sai da câmera: acha o ponto tocado e mira nele a partir dos olhos.
            Mira m = new Mira();
            m.lancar(s.mundo, s.cena.camera.x, s.cena.camera.y, s.cena.camera.z, d[0], d[1], d[2], 14, false, j);
            double q = m.tipo == Mira.NADA ? 14 : m.distancia;
            d[0] = s.cena.camera.x + d[0] * q - j.x;
            d[1] = s.cena.camera.y + d[1] * q - j.olhos();
            d[2] = s.cena.camera.z + d[2] * q - j.z;
        }
        double g = Math.toDegrees(Math.atan2(d[0], -d[2])), i = -Math.toDegrees(Math.atan2(d[1], Math.hypot(d[0], d[2])));
        direcao[0] = Mat.anguloCurto((float) g - j.giro);
        direcao[1] = (float) i - j.inclina;
    }

    /** Toque curto no mundo: usa, coloca, conversa ou bate no que estiver embaixo do dedo. */
    private void tocarMundo(Ui u, Partida s, Jogador j, float x, float y) {
        apontar(u, s, j, x, y);
        s.mirar(direcao[0], direcao[1]);
        Item i = j.naMao() == null ? null : j.naMao().item;
        if (i != null && temUso(i) && i != Itens.MUIRAQUITA && s.mira.tipo != Mira.ENTIDADE && !ehInterativo(s)) {
            // Comida, arco e afins têm botão próprio; tocar no chão com eles na mão não faz nada sem querer.
            j.golpear(new Mira());
            return;
        }
        if (j.acabouDeUsar() || j.usar(s.mira, false)) return;
        j.golpear(s.mira);
    }

    private static boolean ehInterativo(Partida s) {
        return s.mira.tipo == Mira.BLOCO && switch (s.mundo.id(s.mira.x, s.mira.y, s.mira.z)) {
            case br.terraguara.bloco.Blocos.BANCADA, br.terraguara.bloco.Blocos.FORNO, br.terraguara.bloco.Blocos.BAU, br.terraguara.bloco.Blocos.PORTA, br.terraguara.bloco.Blocos.ALCAPAO,
                br.terraguara.bloco.Blocos.ALAVANCA, br.terraguara.bloco.Blocos.BOTAO, br.terraguara.bloco.Blocos.REDE, br.terraguara.bloco.Blocos.TAMBOR, br.terraguara.bloco.Blocos.ALTAR -> true;
            default -> false;
        };
    }

    private boolean esquerdoAntes, direitoAntes;

    private void teclado(Ui u, Partida s, Jogador j) {
        boolean[] t = jogo.teclas;
        j.eixoFrente = (t['W'] || t[Teclas.CIMA] ? 1 : 0) - (t['S'] || t[Teclas.BAIXO] ? 1 : 0);
        j.eixoLado = (t['D'] || t[Teclas.DIREITA] ? 1 : 0) - (t['A'] || t[Teclas.ESQUERDA] ? 1 : 0);
        j.querPular = t[Teclas.ESPACO];
        j.querAgachar = t[Teclas.SHIFT];
        j.querCorrer = t[Teclas.CTRL] || jogo.corridaDupla;
        if (j.eixoFrente <= 0) jogo.corridaDupla = false;
        if (u.rolagem != 0) {
            j.vaga = Math.floorMod(j.vaga - (int) Math.signum(u.rolagem), 9);
            u.rolagem = 0;
        }
        boolean e = jogo.mouseEsquerdo, d = jogo.mouseDireito;
        s.mirar(0, 0);
        if (e && (!esquerdoAntes || s.mira.tipo == Mira.ENTIDADE && !s.quebrando)) j.golpear(s.mira);
        s.quebrando = e && s.mira.tipo != Mira.ENTIDADE;
        if (d && !direitoAntes) {
            if (!j.usar(s.mira, false) && s.mira.tipo != Mira.NADA) j.golpear(new Mira());
            repetirUso = true;
        }
        if (!d) repetirUso = false;
        j.segurandoUso = d;
        esquerdoAntes = e;
        direitoAntes = d;
    }

    // ------------------------------------------------------------------ desenho

    public void desenhar(Ui u, Partida s, float dt) {
        Pincel p = u.p;
        Jogador j = s.jogador;
        posicoes(u, j);
        float l = p.larg, a = p.alt;
        boolean vivo = j.vivo();
        if (vivo && j.dormindo == 0 && s.visao == 0 && (!u.toque || jogo.opcoes.miraNoCentro || j.puxada() > 0)) cruz(p, l / 2, a / 2);
        if (minerando != null && vivo) anelDaQuebra(p, j);
        if (vivo) {
            if (u.toque) manche(p, u);
            situacao(p, j);
            hotbar(p, u, j, s);
            for (Botao b : botoes) if (b.visivel) redondo(p, b, j);
        }
        avisos(p, u, s);
        causos(p, s, dt);
        chefe(p, s, l, u.mCima);
        efeitos(p, u, j);
        Pilha m = j.naMao();
        if (m != null && m.item == Itens.BUSSOLA) bussola(p, s, l / 2, u.mCima + 34);
        if (jogo.opcoes.mostrarFps) {
            String t = jogo.fps + " fps   " + Mat.piso(j.x) + " " + Mat.piso(j.y) + " " + Mat.piso(j.z) + "   " + s.mundo.bioma(Mat.piso(j.x), Mat.piso(j.z)).nome;
            p.contornado(t, u.mEsq + 8, u.mCima + 8, 11, Pincel.PAPEL, Pincel.TINTA);
            if (jogo.detalhes) {
                p.contornado(jogo.render.numeros(), u.mEsq + 8, u.mCima + 22, 10, Pincel.PAPEL, Pincel.TINTA);
                int h = s.mundo.hora();
                p.contornado("luz " + s.mundo.luzCeu(Mat.piso(j.x), Mat.piso(j.y), Mat.piso(j.z)) + "/" + s.mundo.luzBloco(Mat.piso(j.x), Mat.piso(j.y), Mat.piso(j.z)) + "   criaturas " + s.mundo.entidades.size() + "   hora " + h
                    + "   chunks " + s.mundo.carregados.size() + "   faltam " + jogo.render.faltando(), u.mEsq + 8, u.mCima + 35, 10, Pincel.PAPEL, Pincel.TINTA);
            }
        }
        if (!jogo.opcoes.viuDicas && u.toque && vivo) dicasDeToque(p, u);
    }

    private void cruz(Pincel p, float x, float y) {
        p.liso(x - 8, y - 1.5f, 16, 3, 1.5f, 0xE6F3E6C8, 0xB01E1A17, 0.8f);
        p.liso(x - 1.5f, y - 8, 3, 16, 1.5f, 0xE6F3E6C8, 0xB01E1A17, 0.8f);
    }

    /** Bolinhas em volta do dedo mostrando quanto falta para o bloco quebrar. */
    private void anelDaQuebra(Pincel p, Jogador j) {
        int n = 20;
        for (int i = 0; i < n; i++) {
            double g = i * Math.PI * 2 / n - Math.PI / 2;
            boolean cheia = j.quebra * n > i;
            p.circulo(minerando.x + (float) Math.cos(g) * 41, minerando.y + (float) Math.sin(g) * 41, cheia ? 4.4f : 2.4f, cheia ? Pincel.IPE : 0xA0F3E6C8, 0xD01E1A17, 1.1f);
        }
    }

    private void manche(Pincel p, Ui u) {
        float x, y, px, py;
        boolean ativo = manche != null;
        if (ativo) {
            x = mancheX;
            y = mancheY;
            float dx = manche.x - x, dy = manche.y - y, n = (float) Math.hypot(dx, dy), f = n > 46 ? 46 / n : 1;
            px = x + dx * f;
            py = y + dy * f;
        } else {
            float lado = margemDoManche(u) + 78;
            x = px = jogo.opcoes.canhoto ? p.larg - lado : lado;
            y = py = p.alt - u.mBaixo - 84;
        }
        p.circulo(x, y, 46, ativo ? 0x401E1A17 : 0x261E1A17, ativo ? 0xC0F3E6C8 : 0x70F3E6C8, 2);
        if (ativo && jogo.partida.jogador.correndo) p.circulo(x, y, 53, 0, 0xB0F2B632, 2);
        p.circulo(px, py, 20, ativo ? 0xE0F3E6C8 : 0x80F3E6C8, ativo ? Pincel.TINTA : 0x801E1A17, 1.6f);
    }

    private void redondo(Pincel p, Botao b, Jogador j) {
        char icone = b.icone;
        if (b == mochila) {
            p.papel(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2, 5, b.apertado() ? Pincel.IPE : Pincel.comAlfa(Pincel.PAPEL, 0.92f), Pincel.TINTA, 1.6f);
            p.icone(icone, b.x, b.y, b.r * 1.25f, Pincel.TINTA);
            return;
        }
        if (b == agachar && j.voando) icone = Fonte.DESCER;
        else if (b == agachar && j.montaria != null) icone = Fonte.PESSOA;
        boolean ligado = b.apertado() || b == agachar && agachadoFixo && !j.voando || b == correr && (corridaFixa || j.correndo) || b == voar && j.voando;
        p.circulo(b.x, b.y, b.r, ligado ? 0xD8F2B632 : 0x78F3E6C8, ligado ? Pincel.TINTA : 0xA01E1A17, 1.8f);
        if (b == usar && j.naMao() != null) {
            p.item(j.naMao().item, b.x - b.r * 0.62f, b.y - b.r * 0.62f, b.r * 1.24f, 1);
            return;
        }
        p.icone(icone, b.x, b.y, b.r * 1.02f, ligado ? Pincel.TINTA : 0xD81E1A17);
    }

    private void hotbar(Pincel p, Ui u, Jogador j, Partida s) {
        float t = vagaT, w = t * 9;
        p.papel(barraX - 3, barraY - 3, w + 6, t + 6, 6, 0xD8E6D4AC, Pincel.TINTA, 1.8f);
        for (int i = 0; i < 9; i++) {
            float x = barraX + i * t;
            if (i > 0) p.caixa(x - 0.4f, barraY + 3, 0.9f, t - 6, 0x661E1A17);
            boolean sel = i == j.vaga;
            if (sel) p.papel(x - 2, barraY - 5, t + 4, t + 9, 6, Pincel.PAPEL, Pincel.URUCUM, 2.6f);
            float m = t * 0.12f, sobe = sel ? 1.5f : 0;
            p.pilha(j.inv.em(i), x + m, barraY + m - sobe, t - m * 2);
        }
        if (s.ultimoItem != null && s.tempoDoItem < 2.2f) {
            float f = Math.min(1, (2.2f - s.tempoDoItem) * 2.5f), antes = p.alfa;
            p.alfa *= f;
            p.centroContornado(s.ultimoItem.nome, barraX + w / 2, barraY - (j.criativo ? 16 : 38), 13, Pincel.PAPEL, Pincel.TINTA);
            p.alfa = antes;
        }
    }

    /** Vida, fome, armadura e fôlego. */
    private void situacao(Pincel p, Jogador j) {
        if (j.criativo) return;
        float w = vagaT * 9, passo = Math.min(15.2f, (w / 2 - 6) / 10), t = passo * 1.08f, y = barraY - t * 0.5f - 7;
        int protecao = j.protecao();
        boolean fogo = j.fogo > 0;
        for (int i = 0; i < 10; i++) {
            float x = barraX + 2 + (i + 0.5f) * passo, dy = 0, falta = j.vida - i * 2;
            if (j.vida <= 5) dy = (float) Math.sin(jogo.tempo * 18 + i * 1.7) * 1.1f;
            else if (j.dor > 0) dy = i % 2 == 0 ? -1 : 0;
            p.icone(Fonte.CORACAO, x, y + dy, t, 0xFF4A3228, Pincel.TINTA, 1);
            if (falta >= 0.5f) p.icone(Fonte.CORACAO, x, y + dy, t, fogo ? 0xFFF08A24 : Pincel.URUCUM, 0, falta >= 1.5f ? 1 : 0.5f);
            float fx = barraX + w - 2 - (i + 0.5f) * passo, come = j.fome - i * 2, fy = j.sacia <= 0 && j.fome < 20 && ((int) (jogo.tempo * 8) + i) % 11 == 0 ? -1.4f : 0;
            p.icone(Fonte.COXINHA, fx, y + fy, t, 0xFF4A3228, Pincel.TINTA, 1);
            if (come >= 1) p.icone(Fonte.COXINHA, fx, y + fy, t, 0xFFE39A3C, 0, come >= 2 ? 1 : 0.5f);
            if (protecao > 0) {
                float q = protecao - i * 2;
                p.icone(Fonte.ESCUDO, x, y - t - 1, t * 0.92f, 0xFF4A3228, Pincel.TINTA, 1);
                if (q >= 1) p.icone(Fonte.ESCUDO, x, y - t - 1, t * 0.92f, 0xFFB9C4CC, 0, q >= 2 ? 1 : 0.5f);
            }
            if (j.ar < Jogador.AR_MAX && j.ar > i * 30) p.icone(Fonte.BOLHA, fx, y - t - 1, t * 0.9f, 0xFFBFE6F5, Pincel.TINTA, 1);
        }
    }

    private void efeitos(Pincel p, Ui u, Jogador j) {
        float x = u.mEsq + 10, y = u.mCima + (jogo.opcoes.mostrarFps ? jogo.detalhes ? 50 : 24 : 10);
        for (Efeito e : Efeito.values()) {
            int t = j.efeitos[e.ordinal()];
            if (t <= 0) continue;
            String s = e.nome + "  " + t / 1200 + ":" + String.format("%02d", t / 20 % 60);
            float w = Pincel.largura(s, 11) + 24;
            p.papel(x, y, w, 18, 5, 0xC01E1A17, Pincel.PAPEL, 1);
            p.circulo(x + 9, y + 9, 4.5f, 0xFF000000 | e.cor, Pincel.PAPEL, 1);
            p.texto(s, x + 18, y + 5.4f, 11, Pincel.PAPEL);
            y += 21;
        }
    }

    private void avisos(Pincel p, Ui u, Partida s) {
        float y = barraY - (s.jogador.criativo ? 34 : 60), antes = p.alfa;
        for (int i = s.avisos.size() - 1; i >= 0; i--) {
            Partida.Aviso a = s.avisos.get(i);
            float w = Math.min(Pincel.largura(a.texto, 12.5f), p.larg * 0.62f);
            var linhas = Pincel.linhas(a.texto, 12.5f, w + 1);
            float h = linhas.size() * 16 + 7;
            y -= h + 3;
            p.alfa = antes * Math.min(1, Math.min(a.idade * 7, (6 - a.idade) * 1.6f));
            p.papel(p.larg / 2 - w / 2 - 10, y, w + 20, h, 6, 0xB81E1A17, 0x90F3E6C8, 0.9f);
            for (int k = 0; k < linhas.size(); k++) p.centro(linhas.get(k), p.larg / 2, y + 11.5f + k * 16, 12.5f, Pincel.PAPEL);
        }
        p.alfa = antes;
    }

    /** Faixa de papel que desce quando se ganha um causo novo. */
    private void causos(Pincel p, Partida s, float dt) {
        if (causoNaTela == null) {
            if (s.causosNovos.isEmpty()) return;
            causoNaTela = s.causosNovos.remove(0);
            tempoDoCauso = 0;
        }
        tempoDoCauso += dt;
        if (tempoDoCauso > 4.6f) {
            causoNaTela = null;
            return;
        }
        float q = Math.min(1, Math.min(tempoDoCauso * 3.2f, (4.6f - tempoDoCauso) * 3.2f));
        q = 1 - (1 - q) * (1 - q);
        float w = Math.max(190, Pincel.largura(causoNaTela.titulo, 15) + 66), x = p.larg / 2 - w / 2, y = -54 + 62 * q;
        p.papel(x + 2, y + 3, w, 44, 7, 0x801E1A17, 0, 0);
        p.papel(x, y, w, 44, 7, Pincel.PAPEL, Pincel.TINTA, 2);
        p.papel(x + 7, y + 6, 32, 32, 5, Pincel.IPE, Pincel.TINTA, 1.4f);
        Item i = Itens.porChave(causoNaTela.icone);
        if (i != null) p.item(i, x + 10, y + 9, 26, 1);
        p.texto("Causo novo pra contar!", x + 47, y + 9, 10.5f, Pincel.URUCUM);
        p.texto(causoNaTela.titulo, x + 47, y + 23, 15, Pincel.TINTA);
    }

    private void chefe(Pincel p, Partida s, float l, float cima) {
        if (chefe == null || chefe.removida || chefe.mundo != s.mundo) {
            chefe = null;
            for (Entidade e : s.mundo.entidades) if (e instanceof Mapinguari m && !m.removida) chefe = m;
            vidaMostrada = 1;
        }
        if (chefe == null || chefe.distancia2(s.jogador) > 60 * 60) return;
        float q = Mat.limitar(chefe.vida / chefe.vidaMax, 0, 1), w = Math.min(260, l * 0.4f), x = l / 2 - w / 2, y = cima + 24;
        vidaMostrada += (q - vidaMostrada) * 0.06f;
        p.centroContornado("Mapinguari", l / 2, y - 10, 14, Pincel.PAPEL, Pincel.TINTA);
        p.papel(x, y, w, 13, 5, 0xE01E1A17, Pincel.TINTA, 1.6f);
        if (vidaMostrada > 0.01f) p.papel(x + 2, y + 2, (w - 4) * vidaMostrada, 9, 3, 0xFFF3E6C8, 0, 0);
        if (q > 0.01f) p.papel(x + 2, y + 2, (w - 4) * q, 9, 3, Pincel.URUCUM, 0, 0);
    }

    private void bussola(Pincel p, Partida s, float x, float y) {
        float r = s.rumo();
        p.circulo(x, y, 25, 0xE0F3E6C8, Pincel.TINTA, 2);
        float norte = -s.jogador.giro;
        String[] n = {"N", "L", "S", "O"};
        for (int i = 0; i < 4; i++) {
            double g = Math.toRadians(norte + i * 90);
            p.centro(n[i], x + (float) Math.sin(g) * 18, y - (float) Math.cos(g) * 18, 9, i == 0 ? Pincel.URUCUM : Pincel.TINTA);
        }
        if (Float.isNaN(r)) {
            p.centro("?", x, y, 16, Pincel.TINTA);
            return;
        }
        double g = Math.toRadians(r - s.jogador.giro);
        for (int i = 0; i < 9; i++) {
            float q = i * 1.55f;
            p.circulo(x + (float) Math.sin(g) * q, y - (float) Math.cos(g) * q, 2.6f - i * 0.18f, Pincel.URUCUM, 0, 0);
        }
        p.circulo(x, y, 2.4f, Pincel.TINTA, 0, 0);
        if (s.mundo.dimensao == br.terraguara.mundo.Mundo.TERRA) p.centroContornado(Math.round(s.distanciaDoRumo) + " blocos", x, y + 35, 10.5f, Pincel.PAPEL, Pincel.TINTA);
    }

    private boolean noBotaoDasDicas(Ui u, Ui.Dedo d) {
        return !jogo.opcoes.viuDicas && Ui.dentro(d.x, d.y, u.p.larg / 2 - 65, u.p.alt * 0.55f, 130, 34);
    }

    private void dicasDeToque(Pincel p, Ui u) {
        float l = p.larg, a = p.alt, w = Math.min(l * 0.36f, 230), y = a * 0.16f;
        boolean c = jogo.opcoes.canhoto;
        float x0 = c ? l - w - 16 - u.mDir : 16 + u.mEsq, x1 = c ? 16 + u.mEsq : l - w - 16 - u.mDir;
        boolean criativo = jogo.partida.jogador.criativo;
        cartao(p, x0, y, w, "Andar e correr", "Apoie o dedo deste lado e arraste. Para correr, empurre até o fim ou toque em " + Fonte.CORRER + ".");
        float h = cartao(p, x1, y + 22, w, "Olhar e agir", jogo.opcoes.miraNoCentro ? "Arraste para olhar. Use os botões para quebrar e colocar no centro da tela."
            : "Arraste para olhar. Toque para colocar, abrir ou bater. Segure para quebrar.");
        if (criativo) {
            float lado = 72 + (c ? u.mEsq : u.mDir), wv = Math.min(172, l / 2 - 73 - lado);
            cartao(p, c ? lado : l - wv - lado, y + 28 + h, wv, "Voar", "Toque em " + Fonte.VOAR + ". A seta para cima sobe e a outra desce.");
        }
        float bw = 130;
        if (u.botao("Entendi!", l / 2 - bw / 2, a * 0.55f, bw, 34, Ui.FORTE, true)) {
            jogo.opcoes.viuDicas = true;
            jogo.opcoes.gravar();
        }
    }

    /** Cartão de dica; devolve a altura que ocupou. */
    private static float cartao(Pincel p, float x, float y, float w, String titulo, String texto) {
        float h = 30 + Pincel.linhas(texto, 12, w - 20).size() * 16;
        p.papel(x, y, w, h, 7, 0xF0F3E6C8, Pincel.TINTA, 1.8f);
        p.texto(titulo, x + 10, y + 9, 14, Pincel.URUCUM);
        p.paragrafo(texto, x + 10, y + 26, w - 20, 12, Pincel.TINTA);
        return h;
    }
}
