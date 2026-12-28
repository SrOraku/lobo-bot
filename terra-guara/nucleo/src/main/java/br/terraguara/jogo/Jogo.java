package br.terraguara.jogo;

import br.terraguara.entidade.Mascate;
import br.terraguara.entidade.Mira;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.EntidadeBloco;
import br.terraguara.render.Gl;
import br.terraguara.render.Renderizador;
import br.terraguara.som.Audio;
import br.terraguara.tela.BolsaTela;
import br.terraguara.tela.CausosTela;
import br.terraguara.tela.ComandosTela;
import br.terraguara.tela.Fonte;
import br.terraguara.tela.Hud;
import br.terraguara.tela.InicioTela;
import br.terraguara.tela.MorteTela;
import br.terraguara.tela.MundosTela;
import br.terraguara.tela.PausaTela;
import br.terraguara.tela.Pincel;
import br.terraguara.tela.Tela;
import br.terraguara.tela.TextoTela;
import br.terraguara.tela.TrocaTela;
import br.terraguara.tela.Ui;
import br.terraguara.util.Mat;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

/**
 * O jogo inteiro, sem saber em que aparelho está. A plataforma chama {@link #iniciar} quando há uma placa de vídeo
 * pronta, {@link #quadro} a cada imagem e repassa toques e teclas, que podem vir de qualquer thread.
 */
public final class Jogo {
    public static final String VERSAO = "1.0";
    private static final double TICK = 0.05;

    public final Plataforma plataforma;
    public final Opcoes opcoes;
    public final Renderizador render;
    public final Audio audio = new Audio();
    public final Ui ui;
    private final Pincel pincel;
    private final Hud hud = new Hud(this);
    private final Gl gl;
    final int threads;
    final ExecutorService obreiros;

    public Partida partida;
    private Vitrine vitrine;
    private final List<Tela> telas = new ArrayList<>();
    /** Tempo de jogo em segundos, para animações. */
    public double tempo;
    public int fps;
    /** Mostra números extras junto com os quadros por segundo. */
    public boolean detalhes;

    /** De onde vem a hora, em nanossegundos. Os testes trocam por um relógio próprio, para jogar sempre no mesmo ritmo. */
    public LongSupplier relogio = System::nanoTime;

    public final boolean[] teclas = new boolean[Teclas.MAX];
    public boolean mouseEsquerdo, mouseDireito, corridaDupla;
    private double ultimoW = -9, ultimoEspaco = -9;
    private float mouseX, mouseY;
    private boolean mousePreso;
    private final ConcurrentLinkedQueue<Runnable> fila = new ConcurrentLinkedQueue<>();
    private String recado;
    private float tempoDoRecado;

    private int larg = 1, alt = 1;
    private double sobra;
    private long antes;
    private int quadros;
    private double inicioDaConta;
    private volatile boolean desenhosProntos;
    private volatile Throwable erro;
    private boolean graficos, suspenso;
    private String dicaDeEspera;
    private static final String[] DICAS = {
        "O lobo-guará confia mais em quem chega agachado.", "Capivaras nadam muito bem. Com sela, melhor ainda.", "O Corpo-Seco não aguenta o sol.", "Segure o arco até o fim para a flecha ir mais longe.",
        "Fogueiras fazem ar quente: planando, dá para subir com ele.", "Planando com a asa de arara, um rojão na mão vira turbo.", "A bússola troca de rumo a cada uso.", "Terra arada perto da água rende mais.", "Mel, rapadura e pamonha: fome resolvida.",
        "Um inversor ligado nele mesmo vira relógio.", "Topázio só sai com picareta de ferro.", "Rede na varanda, noite que passa voando.", "Areia cai. Cuidado embaixo dela."
    };

    public Jogo(Gl gl, Plataforma plataforma) {
        this.gl = gl;
        this.plataforma = plataforma;
        plataforma.pasta().mkdirs();
        opcoes = new Opcoes(plataforma.pasta());
        if (!opcoes.existe()) {
            boolean m = plataforma.modesto();
            opcoes.alcance = plataforma.toque() ? m ? 5 : 7 : 9;
            opcoes.qualidade = plataforma.toque() ? m ? 0 : 1 : 2;
            opcoes.puloAutomatico = plataforma.toque();
        }
        int nucleos = Runtime.getRuntime().availableProcessors();
        threads = Math.max(1, Math.min(4, nucleos - 2));
        obreiros = Executors.newFixedThreadPool(threads, r -> {
            Thread t = new Thread(r, "gerador");
            t.setPriority(Thread.MIN_PRIORITY + 1);
            t.setDaemon(true);
            return t;
        });
        render = new Renderizador(gl, Math.max(1, Math.min(3, nucleos - 2)));
        pincel = new Pincel(gl);
        ui = new Ui(pincel);
        ui.toque = plataforma.toque();
        ui.clique = () -> audio.tocar("clique", 0.5f, 1f);
        ui.vibra = () -> {
            if (opcoes.vibracao) plataforma.vibrar(1);
        };
        Thread letras = new Thread(Fonte::adiantar, "letras");
        letras.start();
        Thread t = new Thread(() -> {
            try {
                Renderizador.adiantar();
                Fonte.adiantar();
                audio.preparar();
            } catch (RuntimeException | Error e) {
                erro = e;
            }
            desenhosProntos = true;
        }, "desenhos");
        t.start();
    }

    // ------------------------------------------------------------------ ciclo de vida

    /** A placa de vídeo está pronta (ou foi perdida e voltou): tudo precisa ser enviado de novo. */
    public void iniciar() {
        graficos = false;
        antes = 0;
    }

    public void redimensionar(int l, int a) {
        larg = Math.max(1, l);
        alt = Math.max(1, a);
        render.redimensionar(larg, alt);
    }

    /** O aplicativo saiu da frente: grava e fica quieto. Pode ser chamado de outra thread enquanto o desenho está parado. */
    public void suspender() {
        suspenso = true;
        audio.pausar(true);
        ui.soltarTudo();
        hud.soltar();
        if (partida != null) {
            partida.gravar(true);
            if (partida.pronta && !telaAberta()) abrir(new PausaTela());
        }
        opcoes.gravar();
    }

    public void retomar() {
        suspenso = false;
        antes = 0;
        alivio.recomecar();
        audio.pausar(false);
    }

    /** Encerra tudo, gravando o que falta. */
    public void encerrar() {
        if (partida != null) {
            partida.fechar();
            partida = null;
        }
        opcoes.gravar();
        obreiros.shutdownNow();
        render.fechar();
        audio.fechar();
    }

    public File pastaDosMundos() {
        File f = new File(plataforma.pasta(), "mundos");
        f.mkdirs();
        return f;
    }

    /** Aplica a qualidade escolhida às partes do desenho. */
    public void aplicarQualidade() {
        int q = opcoes.qualidade;
        render.sombrasDoSol = q == 2;
        render.nuvensLigadas = q > 0;
        render.particulas.limite = q == 0 ? 500 : q == 1 ? 1300 : 2400;
        // Telas com pontos demais são desenhadas menores e ampliadas: em celular não se nota e poupa bateria.
        float limite = q == 0 ? 620 : q == 1 ? 860 : 1300;
        render.escala = Math.min(1, limite / Math.min(larg, alt));
        render.folhasCheias(q == 0, partida != null ? partida.mundo : null);
    }

    private final Alivio alivio = new Alivio();
    private boolean avisouAlivio;

    private void aliviar() {
        if (!Alivio.passo(opcoes)) return;
        aplicarQualidade();
        opcoes.gravar();
        if (!avisouAlivio) partida.mundo.eventos.aviso("Deixei o desenho mais leve para o jogo correr liso. Dá para mudar em Opções.");
        avisouAlivio = true;
    }

    // ------------------------------------------------------------------ entrada

    /** Um dedo encostando na tela. */
    private final class Descida implements Runnable {
        private final int id;
        private final float x, y;
        private final long hora = relogio.getAsLong();

        Descida(int id, float x, float y) {
            this.id = id;
            this.x = x;
            this.y = y;
        }

        @Override
        public void run() {
            Ui.hora(hora);
            ui.desceu(id, 0, x / pincel.escala, y / pincel.escala);
        }
    }

    public void dedoDesceu(int id, float x, float y) {
        fila.add(new Descida(id, x, y));
    }

    /** Entrega o que chegou desde o quadro passado. Se um dedo saiu e outro encostou logo depois, o segundo espera o próximo quadro: assim dois toques rápidos no mesmo botão são vistos um de cada vez. */
    private void entregarEntrada() {
        Runnable r;
        while ((r = fila.peek()) != null) {
            if (r instanceof Descida && ui.alguemSaiu()) return;
            fila.poll();
            r.run();
        }
    }

    public void dedoMoveu(int id, float x, float y) {
        fila.add(() -> ui.moveu(id, x / pincel.escala, y / pincel.escala));
    }

    public void dedoSubiu(int id, boolean cancelado) {
        long t = relogio.getAsLong();
        fila.add(() -> {
            Ui.hora(t);
            ui.subiu(id, cancelado);
        });
    }

    /** Dedo na tela (verdadeiro) ou teclado e mouse ligados ao celular (falso): o jogo mostra os controles de cada um. */
    public void usarToque(boolean sim) {
        if (ui.toque == sim) return;
        fila.add(() -> {
            ui.toque = sim;
            mouseEsquerdo = mouseDireito = false;
            Arrays.fill(teclas, false);
            hud.soltar();
        });
    }

    /** Posição do mouse na tela, em pontos. */
    public void mouseEm(float x, float y) {
        fila.add(() -> {
            ui.mx = x / pincel.escala;
            ui.my = y / pincel.escala;
            for (int b = 0; b < 3; b++) ui.moveu(100 + b, ui.mx, ui.my);
        });
    }

    /** Movimento do mouse preso. */
    public void mouseAndou(float dx, float dy) {
        fila.add(() -> {
            mouseX += dx;
            mouseY += dy;
        });
    }

    public void mouseBotao(int b, boolean apertou) {
        fila.add(() -> {
            if (partida != null && !telaAberta() && partida.pronta && !ui.toque) {
                if (b == 0) mouseEsquerdo = apertou;
                if (b == 1) mouseDireito = apertou;
                if (b == 2 && apertou) pegarBloco();
                return;
            }
            mouseEsquerdo = mouseDireito = false;
            Ui.hora(relogio.getAsLong());
            if (apertou) ui.desceu(100 + b, b, ui.mx, ui.my);
            else ui.subiu(100 + b, false);
        });
    }

    public void rolou(float d) {
        fila.add(() -> ui.rolagem += d);
    }

    public void letra(char c) {
        fila.add(() -> {
            if (telaAberta()) telaAtual().letra(c);
        });
    }

    public void tecla(int codigo, boolean apertou) {
        if (codigo <= 0 || codigo >= teclas.length) return;
        fila.add(() -> {
            boolean era = teclas[codigo];
            teclas[codigo] = apertou;
            if (apertou) teclaDesceu(codigo, era);
        });
    }

    /** Botão de voltar do celular. */
    public void voltar() {
        fila.add(this::voltarAgora);
    }

    private void voltarAgora() {
        if (telaAberta()) {
            audio.tocar("clique", 0.4f, 0.9f);
            telaAtual().voltar();
        } else if (partida != null && partida.pronta) {
            pausar();
        }
    }

    private void teclaDesceu(int c, boolean repetida) {
        if (c == Teclas.F3 && !repetida) {
            detalhes = !detalhes;
            opcoes.mostrarFps = detalhes;
            return;
        }
        if (telaAberta()) {
            if (telaAtual().tecla(c)) return;
            if (c == Teclas.ESC && !repetida) voltarAgora();
            return;
        }
        if (partida == null || !partida.pronta || repetida) return;
        var j = partida.jogador;
        switch (c) {
            case Teclas.ESC -> pausar();
            case 'E' -> abrir(new BolsaTela(BolsaTela.BOLSA, null));
            case 'C' -> abrir(new CausosTela());
            case 'T', '/' -> abrir(new ComandosTela());
            case 'Q' -> j.soltarDaMao(teclas[Teclas.CTRL]);
            case Teclas.F5 -> partida.visao = (partida.visao + 1) % 3;
            case 'W', Teclas.CIMA -> {
                if (tempo - ultimoW < 0.28) corridaDupla = true;
                ultimoW = tempo;
            }
            case Teclas.ESPACO -> {
                if (j.dormindo > 0) j.acordar();
                if (j.criativo && tempo - ultimoEspaco < 0.3) {
                    j.alternarVoo();
                    ultimoEspaco = -9;
                } else {
                    ultimoEspaco = tempo;
                }
            }
            case Teclas.SHIFT -> {
                if (j.montaria != null) j.desmontar();
            }
            default -> {
                if (c >= '1' && c <= '9') j.vaga = c - '1';
            }
        }
    }

    /** Botão do meio: põe na mão o item do bloco apontado. */
    private void pegarBloco() {
        Mira m = partida.mira;
        if (m.tipo != Mira.BLOCO) return;
        Item i = Itens.deBloco(partida.mundo.estado(m.x, m.y, m.z));
        if (i == null) return;
        var j = partida.jogador;
        for (int k = 0; k < 9; k++) if (j.inv.em(k) != null && j.inv.em(k).item == i) {
            j.vaga = k;
            return;
        }
        for (int k = 9; k < 36; k++) if (j.inv.em(k) != null && j.inv.em(k).item == i) {
            Pilha p = j.inv.em(k);
            j.inv.por(k, j.naMao());
            j.inv.por(j.vaga, p);
            return;
        }
        if (j.criativo) j.inv.por(j.vaga, new Pilha(i, 1));
    }

    // ------------------------------------------------------------------ telas

    public boolean telaAberta() {
        return !telas.isEmpty();
    }

    public Tela telaAtual() {
        return telas.isEmpty() ? null : telas.get(telas.size() - 1);
    }

    public void abrir(Tela t) {
        if (telas.isEmpty()) hud.soltar();
        mouseEsquerdo = mouseDireito = false;
        telas.add(t);
        t.ligar(this);
        largarDedos();
    }

    /** Fecha a de cima e abre outra no lugar. */
    public void trocar(Tela t) {
        fecharTela();
        abrir(t);
    }

    public void fecharTela() {
        if (telas.isEmpty()) return;
        telas.remove(telas.size() - 1).fechou();
        largarDedos();
    }

    private void fecharTodas() {
        while (!telas.isEmpty()) fecharTela();
    }

    /** Quem já estava com o dedo na tela não aciona nada na janela nova. */
    private void largarDedos() {
        for (Ui.Dedo d : ui.dedos) if (d.dono == null || !d.comecou) d.dono = "solto";
    }

    public void pausar() {
        abrir(new PausaTela());
    }

    public void pedirTexto(String titulo, String inicial, int maximo, Consumer<String> pronto) {
        if (plataforma.pedirTexto(titulo, inicial, maximo, s -> fila.add(() -> pronto.accept(s)))) return;
        abrir(new TextoTela(titulo, inicial, maximo, pronto));
    }

    void abrirBloco(String nome, int x, int y, int z) {
        EntidadeBloco b = partida.mundo.entidadeBloco(x, y, z);
        switch (nome) {
            case "bancada" -> abrir(new BolsaTela(BolsaTela.BANCADA, null));
            case "bau" -> {
                if (b instanceof EntidadeBloco.Bau) abrir(new BolsaTela(BolsaTela.BAU, b));
            }
            case "forno" -> {
                if (b instanceof EntidadeBloco.Forno) abrir(new BolsaTela(BolsaTela.FORNO, b));
            }
            default -> throw new IllegalArgumentException("Tela desconhecida: " + nome);
        }
    }

    void abrirTroca(Mascate m) {
        abrir(new TrocaTela(m));
    }

    // ------------------------------------------------------------------ mundos

    public void criarMundo(String nome, long semente, boolean criativo, int dificuldade) {
        abrirMundo(Partida.criar(pastaDosMundos(), nome, semente, criativo, dificuldade));
    }

    public void abrirMundo(File pasta) {
        fecharTodas();
        if (vitrine != null) {
            vitrine.fechar();
            vitrine = null;
        }
        dicaDeEspera = DICAS[(int) (Math.random() * DICAS.length)];
        partida = new Partida(this, pasta);
        aplicarQualidade();
        alivio.recomecar();
        sobra = 0;
    }

    /** Mensagem curta por cima de qualquer tela. Pode ser chamada de qualquer thread. */
    public void recado(String texto) {
        fila.add(() -> {
            recado = texto;
            tempoDoRecado = 0;
        });
    }

    private void mostrarRecado(float dt) {
        if (recado == null) return;
        tempoDoRecado += dt;
        if (tempoDoRecado > 5) {
            recado = null;
            return;
        }
        Pincel p = pincel;
        float w = Math.min(Pincel.largura(recado, 14), Math.min(p.larg - 80, 380));
        var linhas = Pincel.linhas(recado, 14, w + 1);
        float h = linhas.size() * 18 + 14, y = p.alt - 62 - h, antes = p.alfa;
        p.alfa = Math.min(1, Math.min(tempoDoRecado * 6, (5 - tempoDoRecado) * 3));
        p.papel(p.larg / 2 - w / 2 - 14, y, w + 28, h, 7, Pincel.TINTA, Pincel.IPE, 1.6f);
        for (int k = 0; k < linhas.size(); k++) p.centro(linhas.get(k), p.larg / 2, y + 16 + k * 18, 14, Pincel.PAPEL);
        p.alfa = antes;
    }

    /** Uma cópia virou um mundo novo: mostra na lista. Pode ser chamado de qualquer thread. */
    public void mundoChegou(File pasta) {
        fila.add(() -> {
            if (partida != null) return;
            if (!(telaAtual() instanceof MundosTela)) {
                fecharTodas();
                abrir(new InicioTela());
                abrir(new MundosTela());
            }
            if (telaAtual() instanceof MundosTela t) t.escolher(pasta);
        });
    }

    public void sairDoMundo() {
        fecharTodas();
        hud.soltar();
        if (partida != null) partida.fechar();
        partida = null;
        opcoes.gravar();
        abrirInicio();
    }

    private void abrirInicio() {
        vitrine = new Vitrine(this);
        aplicarQualidade();
        abrir(new InicioTela());
    }

    // ------------------------------------------------------------------ quadro

    /** Um quadro inteiro: entrada, simulação, mundo e interface. */
    public void quadro() {
        long agora = relogio.getAsLong();
        float dt = antes == 0 ? 0.016f : Math.min(0.25f, (agora - antes) / 1e9f);
        antes = agora;
        tempo += dt;
        quadros++;
        if (tempo - inicioDaConta >= 0.5) {
            fps = (int) Math.round(quadros / (tempo - inicioDaConta));
            quadros = 0;
            inicioDaConta = tempo;
        }
        if (erro != null) throw new IllegalStateException("Falha ao preparar o jogo", erro);
        if (!graficos && !prepararGraficos()) return;
        escala();
        ui.comecarQuadro(dt);
        entregarEntrada();
        ui.contarTempo(relogio.getAsLong());
        if (suspenso) return;

        boolean parado = telaAberta() && partida != null && telaAtual().pausa();
        if (!parado) {
            sobra += dt;
            int n = 0;
            while (sobra >= TICK && n < 6) {
                sobra -= TICK;
                n++;
                if (partida != null) partida.tick();
                if (vitrine != null) vitrine.tick();
            }
            if (n == 6) sobra = 0;
        }
        float parcial = Mat.limitar((float) (sobra / TICK), 0, 1);
        if (opcoes.aliviaSozinho && partida != null && partida.pronta && !telaAberta() && alivio.contar(dt)) aliviar();
        if (partida != null) quadroDaPartida(dt, parcial, parado);
        else if (vitrine != null) quadroDoMenu(dt, parcial);
        for (int i = 0; i < telas.size(); i++) {
            Tela t = telas.get(i);
            ui.bloqueada = i < telas.size() - 1;
            if (ui.bloqueada && telas.get(i + 1).pausa()) continue;
            t.envelhecer(dt);
            t.quadro(ui);
        }
        ui.bloqueada = false;
        mostrarRecado(dt);
        ui.fimDoQuadro();
        pincel.descarregar();
        audio.quadro(this, dt);
        boolean prender = !ui.toque && partida != null && partida.pronta && !telaAberta();
        if (prender != mousePreso) {
            mousePreso = prender;
            plataforma.prenderMouse(prender);
            mouseX = mouseY = 0;
        }
    }

    private boolean prepararGraficos() {
        gl.viewport(0, 0, larg, alt);
        gl.clearColor(0.953f, 0.902f, 0.784f, 1);
        gl.clear(Gl.COLOR_BUFFER_BIT);
        if (!desenhosProntos) return false;
        render.iniciar();
        pincel.iniciar(render.indices(), render.texturaDosIcones());
        render.redimensionar(larg, alt);
        graficos = true;
        aplicarQualidade();
        if (partida == null && vitrine == null) abrirInicio();
        return true;
    }

    private void escala() {
        float f = opcoes.tamanho == 0 ? 0.88f : opcoes.tamanho == 1 ? 1 : 1.16f, menor = Math.min(larg, alt);
        // A interface tem pelo menos 360 unidades de altura e 520 de largura, com botões do tamanho de um dedo.
        float e = Math.min(alt / 360f, larg / 520f);
        if (plataforma.toque()) e = Math.min(e, plataforma.densidade() * 1.3f);
        else e = Math.min(e, Math.max(1.6f, menor / 520f));
        if (f < 1 || alt / (e * f) >= 330) e *= f;
        pincel.comecar(larg, alt, e);
        int[] m = plataforma.margens();
        ui.mEsq = m[0] / e;
        ui.mCima = m[1] / e;
        ui.mDir = m[2] / e;
        ui.mBaixo = m[3] / e;
    }

    private void quadroDaPartida(float dt, float parcial, boolean parado) {
        Partida s = partida;
        if (s.pronta && !telaAberta()) {
            var j = s.jogador;
            if (!ui.toque && j.dormindo == 0 && j.vivo()) {
                float g = 0.035f + 0.23f * opcoes.sensibilidade;
                j.giro += mouseX * g;
                j.inclina = Mat.limitar(j.inclina + mouseY * g * (opcoes.inverterY ? -1 : 1), -90, 90);
            }
            hud.controles(ui, s, dt);
        } else if (s.pronta) {
            s.mirar(0, 0);
        }
        mouseX = mouseY = 0;
        s.quadro(dt, parcial, parado);
        if (!s.pronta) {
            espera(s);
            return;
        }
        if (!s.jogador.vivo() && s.jogador.morrendo > 14 && !(telaAtual() instanceof MorteTela)) {
            fecharTodas();
            abrir(new MorteTela());
        }
        s.cena.mostrarMira = !ui.toque || s.quebrando || opcoes.miraNoCentro;
        s.cena.verMao = s.visao != 2 && !(telaAtual() instanceof MorteTela);
        render.desenhar(s.cena);
        if (!(telaAtual() instanceof MorteTela)) {
            ui.bloqueada = telaAberta();
            hud.desenhar(ui, s, dt);
            ui.bloqueada = false;
        }
    }

    private void quadroDoMenu(float dt, float parcial) {
        fundoDePapel();
        vitrine.quadro(dt, parcial, (float) larg / alt);
    }

    private void fundoDePapel() {
        gl.bindFramebuffer(Gl.FRAMEBUFFER, 0);
        gl.viewport(0, 0, larg, alt);
        gl.clearColor(0.953f, 0.902f, 0.784f, 1);
        gl.clear(Gl.COLOR_BUFFER_BIT);
    }

    /** Folha de espera enquanto o mundo aparece. */
    private void espera(Partida s) {
        fundoDePapel();
        Pincel p = pincel;
        float l = p.larg, a = p.alt, w = Math.min(l * 0.62f, 340), x = (l - w) / 2, e = Math.min(6, a / 62);
        p.papel(-10, -10, l + 20, a + 20, 0, Pincel.PAPEL, Pincel.PAPEL, 0);
        float base = a * 0.56f, passo = (float) (tempo * 7);
        p.gravura(Fonte.MORROS, l * 0.5f - 15 * e * 1.6f, base + 1, e * 1.6f, 0xFFD3BC8C, false);
        p.gravura(Fonte.MANDACARU, x + w * 0.88f, base, e * 0.8f, Pincel.MATA, false);
        p.gravura(Fonte.LOBO, l / 2 - 10 * e, base - (float) Math.abs(Math.sin(passo)) * 2.4f, e, Pincel.TINTA, false);
        p.gravura(Fonte.LOBO_CORTES, l / 2 - 10 * e, base - (float) Math.abs(Math.sin(passo)) * 2.4f, e, Pincel.PAPEL, false);
        p.caixa(x - 20, base, w + 40, 2, Pincel.TINTA);
        String t = s.mundo.dimensao == br.terraguara.mundo.Mundo.ENCANTE ? "Atravessando o espelho..." : "Preparando " + s.nome() + "...";
        p.centro(t, l / 2, base + 24, 16, Pincel.TINTA);
        p.papel(x, base + 40, w, 13, 6, Pincel.PAPEL3, Pincel.TINTA, 1.8f);
        if (s.progresso > 0.02f) p.papel(x, base + 40, Math.max(13, w * s.progresso), 13, 6, Pincel.URUCUM, Pincel.TINTA, 1.8f);
        if (dicaDeEspera != null) p.centro(Pincel.caber(dicaDeEspera, 12.5f, l - 40), l / 2, base + 74, 12.5f, 0xFF6B5A44);
    }

    /** Verdadeiro quando já há o que mostrar na tela. */
    public boolean pronto() {
        return graficos;
    }

    /** Para testes automáticos: verdadeiro quando não falta desenhar nada em volta. */
    public boolean assentado() {
        return graficos && (partida != null ? partida.pronta : vitrine != null && vitrine.pronta) && render.faltando() == 0;
    }
}
