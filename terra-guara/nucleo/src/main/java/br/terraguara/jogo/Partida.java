package br.terraguara.jogo;

import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Guara;
import br.terraguara.entidade.Jogador;
import br.terraguara.entidade.Mascate;
import br.terraguara.entidade.Mira;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Bioma;
import br.terraguara.mundo.Causo;
import br.terraguara.mundo.Chunk;
import br.terraguara.mundo.Clima;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.GeradorTerra;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Salvamento;
import br.terraguara.render.Renderizador;
import br.terraguara.util.Dir;
import br.terraguara.util.Mat;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** Um mundo aberto: o jogador, a dimensão em que ele está, a câmera e a gravação. */
public final class Partida implements Eventos {
    /** Mensagem curta que aparece e some. */
    public static final class Aviso {
        public final String texto;
        public float idade;

        Aviso(String texto) {
            this.texto = texto;
        }
    }

    private final Jogo jogo;
    public final Salvamento salva;
    public final Clima clima = new Clima();
    public final Jogador jogador;
    public Mundo mundo;
    private Carregador carregador;
    public final Mira mira = new Mira();
    public final Renderizador.Cena cena = new Renderizador.Cena();

    /** Falso enquanto o lugar em volta ainda está sendo preparado. */
    public boolean pronta;
    public float progresso;
    /** 0 pelos olhos, 1 por trás, 2 pela frente. */
    public int visao;
    /** O comando de quebrar está ativo neste momento. */
    public boolean quebrando;

    public final List<Aviso> avisos = new ArrayList<>();
    public final List<Causo> causosNovos = new ArrayList<>();
    public Item ultimoItem;
    public float tempoDoItem;
    private float tremor, zoom = 1, dorNaTela, ondaPortal;
    private float vidaAntes = 20;
    private int proximaGravacao = 600, viagem = -1;
    private final List<Guara> bagagem = new ArrayList<>();
    private int[] inicio;
    private boolean falhaAvisada, estreia;

    // ------------------------------------------------------------------ abrir e criar

    static File criar(File raiz, String nome, long semente, boolean criativo, int dificuldade) {
        File pasta = Salvamento.novaPasta(raiz, nome);
        pasta.mkdirs();
        Salvamento s = new Salvamento(pasta);
        s.dados.setProperty("nome", nome);
        s.dados.setProperty("semente", Long.toString(semente));
        s.dados.setProperty("criativo", criativo ? "1" : "0");
        s.dados.setProperty("dificuldade", Integer.toString(dificuldade));
        s.dados.setProperty("tempo", "1000");
        s.dados.setProperty("quando", Long.toString(System.currentTimeMillis()));
        s.gravarDados();
        s.fechar();
        return pasta;
    }

    Partida(Jogo jogo, File pasta) {
        this.jogo = jogo;
        salva = new Salvamento(pasta);
        clima.tipo = (int) salva.longo("clima", 0);
        clima.restante = (int) salva.longo("climaRestante", 9000);
        clima.chuva = clima.chuvaAntes = clima.tipo == Clima.LIMPO ? 0 : 1;
        mundo = novoMundo((int) salva.longo("dimensao", Mundo.TERRA));
        mundo.tempo = salva.longo("tempo", 600);
        jogador = new Jogador(mundo);
        mundo.jogador = jogador;
        jogador.criativo = salva.longo("criativo", 0) == 1;
        if (salva.dados.containsKey("inicioX")) inicio = new int[] {(int) salva.longo("inicioX", 0), (int) salva.longo("inicioY", 64), (int) salva.longo("inicioZ", 0)};
        if (!salva.lerJogador(jogador)) {
            int[] p = inicio();
            jogador.posicionar(p[0] + 0.5, p[1], p[2] + 0.5);
            estreia = true;
            if (jogador.criativo) {
                for (String k : new String[] {"grama", "taipa", "tabua_ipe", "calcada", "vidro", "tocha", "azulejo", "escada_madeira0", "bandeirinha"}) {
                    Item i = Itens.porChave(k);
                    if (i != null) jogador.inv.guardar(new Pilha(i, 1));
                }
            }
        }
        vidaAntes = jogador.vida;
        mundo.entrar(jogador);
        carregador = new Carregador(mundo, salva, jogo.obreiros, jogo.threads);
    }

    private Mundo novoMundo(int dimensao) {
        Mundo m = new Mundo(salva.longo("semente", 0), dimensao, clima);
        m.eventos = this;
        m.dificuldade = (int) salva.longo("dificuldade", 2);
        m.relogio = salva.longo("relogio", 0);
        m.cicloDoDia = salva.longo("cicloParado", 0) == 0;
        return m;
    }

    /** Ponto de partida do mundo; é procurado uma vez só. */
    private int[] inicio() {
        if (inicio == null) {
            Mundo t = mundo.dimensao == Mundo.TERRA ? mundo : new Mundo(mundo.semente, Mundo.TERRA, clima);
            inicio = t.gerador.pontoInicial();
            guardarInicio();
        }
        return inicio;
    }

    private void guardarInicio() {
        salva.dados.setProperty("inicioX", Integer.toString(inicio[0]));
        salva.dados.setProperty("inicioY", Integer.toString(inicio[1]));
        salva.dados.setProperty("inicioZ", Integer.toString(inicio[2]));
    }

    public String nome() {
        return salva.dados.getProperty("nome", "Mundo");
    }

    public void modo(boolean criativo) {
        jogador.criativo = criativo;
        if (!criativo) jogador.voando = false;
        salva.dados.setProperty("criativo", criativo ? "1" : "0");
    }

    public void dificuldade(int d) {
        mundo.dificuldade = d;
        salva.dados.setProperty("dificuldade", Integer.toString(d));
        if (d == 0) for (Entidade e : mundo.entidades) if (e instanceof br.terraguara.entidade.Criatura c && c.hostil && !(e instanceof br.terraguara.entidade.Mapinguari)) e.removida = true;
    }

    // ------------------------------------------------------------------ gravação

    /** Grava tudo o que mudou. {@code esperar}: só volta quando o disco terminar. */
    public void gravar(boolean esperar) {
        for (Chunk c : mundo.carregados) salva.gravarChunk(mundo, c, false);
        gravarJogador();
        if (esperar) salva.esperar(4);
    }

    private void gravarJogador() {
        salva.dados.setProperty("dimensao", Integer.toString(mundo.dimensao));
        salva.dados.setProperty("tempo", Long.toString(mundo.tempo));
        salva.dados.setProperty("relogio", Long.toString(mundo.relogio));
        salva.dados.setProperty("clima", Integer.toString(clima.tipo));
        salva.dados.setProperty("climaRestante", Integer.toString(clima.restante));
        salva.dados.setProperty("quando", Long.toString(System.currentTimeMillis()));
        salva.dados.setProperty("cicloParado", mundo.cicloDoDia ? "0" : "1");
        salva.gravarJogador(jogador);
        salva.gravarDados();
    }

    private int turnoDeGravacao;

    private void gravarAosPoucos() {
        if (--proximaGravacao <= 0) {
            proximaGravacao = 600;
            turnoDeGravacao = mundo.carregados.size();
            gravarJogador();
        }
        if (turnoDeGravacao > 0) {
            turnoDeGravacao--;
            if (turnoDeGravacao < mundo.carregados.size()) {
                Chunk c = mundo.carregados.get(turnoDeGravacao);
                if (c.modificado) salva.gravarChunk(mundo, c, false);
            }
        }
        IOException f = salva.pegarFalha();
        if (f != null && !falhaAvisada) {
            falhaAvisada = true;
            aviso("Não consegui gravar o mundo: " + f.getMessage());
        }
    }

    void fechar() {
        jogador.desmontar();
        gravarJogador();
        carregador.fechar();
        salva.esperar(8);
        salva.fechar();
        jogo.render.limparMundo();
    }

    // ------------------------------------------------------------------ andamento

    void tick() {
        if (!pronta) return;
        if (quebrando && !jogo.telaAberta()) jogador.quebrar(mira);
        else if (jogador.quebra > 0) jogador.pararDeQuebrar();
        jogador.segurandoUso &= !jogo.telaAberta();
        jogador.puloAutomatico = jogo.opcoes.puloAutomatico;
        mundo.tick(Math.min(6, jogo.opcoes.alcance));
        enfeites();
        gravarAosPoucos();
        if (jogador.vida < vidaAntes) dorNaTela = Math.min(1, dorNaTela + 0.35f + (vidaAntes - jogador.vida) * 0.08f);
        vidaAntes = jogador.vida;
        if (viagem >= 0) atravessar(viagem);
    }

    /** Carrega chunks e move a câmera. Chamado a cada quadro. */
    void quadro(float dt, float parcial, boolean parado) {
        long limite = pronta ? 4_000_000L : 14_000_000L;
        carregador.atualizar(jogador.x, jogador.z, jogo.opcoes.alcance, limite);
        if (carregador.erro != null) throw new IllegalStateException("Falha ao gerar o mundo", carregador.erro);
        if (!pronta) {
            progresso = carregador.pronto(jogador.x, jogador.z, 2);
            if (progresso >= 1) chegar();
        }
        for (int i = avisos.size() - 1; i >= 0; i--) {
            Aviso a = avisos.get(i);
            a.idade += dt;
            if (a.idade > 6) avisos.remove(i);
        }
        tempoDoItem += dt;
        tremor = Math.max(0, tremor - dt * 1.4f);
        dorNaTela = Math.max(0, dorNaTela - dt * 1.5f);
        camera(dt, parado ? 1 : parcial);
    }

    /** Num mundo novo, procura por perto um chão limpo, com céu aberto, e vira o jogador para a vista mais bonita. */
    private void escolherChegada() {
        int bx = Mat.piso(jogador.x), bz = Mat.piso(jogador.z);
        float melhor = -999;
        for (int dx = -28; dx <= 28; dx += 2) {
            for (int dz = -28; dz <= 28; dz += 2) {
                int x = bx + dx, z = bz + dz, y = mundo.chao(x, z), chao = mundo.id(x, y - 1, z);
                if (!mundo.carregado(x, z) || !mundo.ceuAberto(x, y, z) || !Blocos.OPACO[chao] || Blocos.ehFolha(chao) || Blocos.ehTronco(chao)) continue;
                // Terreno parelho em volta, e nada de beira de abismo ou de lagoa.
                float nota = -(Math.abs(dx) + Math.abs(dz)) * 0.12f + (mundo.bloco(x, y, z).solido ? -50 : 0);
                for (int l = 0; l < 4; l++) {
                    int q = mundo.chao(x + Dir.LADO_X[l] * 2, z + Dir.LADO_Z[l] * 2);
                    nota -= Math.min(8, Math.abs(q - y)) * 1.5f;
                }
                if (nota < melhor - 34) continue;
                float vista = 0;
                int giro = 0;
                for (int g = 0; g < 360; g += 20) {
                    float v = enxergar(x, y, z, g) * 2 + enxergar(x, y, z, g - 16) + enxergar(x, y, z, g + 16) - (float) Math.sin(Math.toRadians(g)) * 9;
                    if (v > vista) {
                        vista = v;
                        giro = g;
                    }
                }
                nota += vista * 0.32f;
                if (nota <= melhor) continue;
                melhor = nota;
                inicio = new int[] {x, y, z};
                jogador.posicionar(x + 0.5, y, z + 0.5);
                jogador.giro = jogador.giroAntes = giro;
            }
        }
        jogador.inclina = jogador.inclinaAntes = 4;
        guardarInicio();
    }

    /** Até onde se enxerga numa direção, em blocos. */
    private float enxergar(int x, int y, int z, int giro) {
        double g = Math.toRadians(giro), dx = Math.sin(g), dz = -Math.cos(g);
        for (int d = 1; d < 34; d++) {
            int id = mundo.id(Mat.piso(x + 0.5 + dx * d), y + 1, Mat.piso(z + 0.5 + dz * d));
            if (Blocos.SOLIDO[id]) return d;
        }
        return 34;
    }

    private void chegar() {
        pronta = true;
        if (estreia) {
            estreia = false;
            escolherChegada();
        }
        // Garante que ninguém nasce dentro de um bloco.
        for (int k = 0; k < 60 && !jogador.cabe(jogador.x, jogador.y, jogador.z); k++) jogador.posicionar(jogador.x, Math.floor(jogador.y) + 1.01, jogador.z);
        for (Guara g : bagagem) {
            g.mundo = mundo;
            g.posicionar(jogador.x, jogador.y + 0.1, jogador.z);
            mundo.entrar(g);
        }
        bagagem.clear();
    }

    /** Troca de dimensão: grava o lugar de onde sai e prepara o outro lado. */
    private void atravessar(int destino) {
        viagem = -1;
        jogador.desmontar();
        jogador.pararDeQuebrar();
        for (Entidade e : mundo.entidades) {
            if (e instanceof Guara g && g.manso && !g.sentado && g.vivo() && g.distancia2(jogador) < 20 * 20) {
                bagagem.add(g);
                g.removida = true;
            }
        }
        mundo.entidades.removeIf(e -> e.removida);
        for (Guara g : bagagem) g.removida = false;
        if (destino == Mundo.ENCANTE) {
            jogador.voltaX = jogador.x;
            jogador.voltaY = jogador.y;
            jogador.voltaZ = jogador.z;
        }
        long tempo = mundo.tempo, relogio = mundo.relogio;
        carregador.fechar();
        jogo.render.limparMundo();
        Mundo novo = novoMundo(destino);
        novo.tempo = tempo;
        novo.relogio = relogio;
        novo.dificuldade = mundo.dificuldade;
        novo.cicloDoDia = mundo.cicloDoDia;
        mundo = novo;
        jogador.mundo = mundo;
        mundo.jogador = jogador;
        mundo.entrar(jogador);
        if (destino == Mundo.ENCANTE) {
            int[] p = mundo.gerador.pontoInicial();
            jogador.posicionar(p[0] + 0.5, p[1], p[2] + 0.5);
            jogador.giro = jogador.giroAntes = 0;
            causo(Causo.ENCANTE);
        } else if (jogador.voltaY >= 0) {
            jogador.posicionar(jogador.voltaX, jogador.voltaY, jogador.voltaZ);
        } else {
            int[] p = inicio();
            jogador.posicionar(p[0] + 0.5, p[1], p[2] + 0.5);
        }
        jogador.vx = jogador.vy = jogador.vz = 0;
        jogador.queda = 0;
        jogador.chegouPorPortal();
        carregador = new Carregador(mundo, salva, jogo.obreiros, jogo.threads);
        pronta = false;
        progresso = 0;
        gravarJogador();
    }

    /** Leva o jogador para outro lugar da mesma dimensão, esperando o terreno carregar. */
    public void transportar(double x, double y, double z) {
        jogador.desmontar();
        jogador.posicionar(x, y, z);
        jogador.vx = jogador.vy = jogador.vz = 0;
        jogador.queda = 0;
        pronta = false;
    }

    /** Volta à vida na rede, se ela ainda existir, ou no ponto de partida. */
    public void renascer() {
        if (mundo.dimensao != Mundo.TERRA) {
            jogador.voltaY = -1;
            jogador.renascer(jogador.x, jogador.y, jogador.z);
            atravessar(Mundo.TERRA);
        }
        int[] p = inicio();
        double x = p[0] + 0.5, y = p[1], z = p[2] + 0.5;
        if (jogador.camaY >= 0) {
            x = jogador.camaX + 0.5;
            y = jogador.camaY + 0.5;
            z = jogador.camaZ + 0.5;
            Chunk c = mundo.chunk(jogador.camaX >> 4, jogador.camaZ >> 4);
            if (c == null) c = salva.lerChunk(Mundo.TERRA, jogador.camaX >> 4, jogador.camaZ >> 4);
            boolean ainda = c != null && (c.blocos[jogador.camaY << 8 | (jogador.camaZ & 15) << 4 | jogador.camaX & 15] & 255) == Blocos.REDE;
            if (!ainda) {
                x = p[0] + 0.5;
                y = p[1];
                z = p[2] + 0.5;
                jogador.camaY = -1;
                aviso("Sua rede sumiu. Você voltou ao ponto de partida.");
            }
        }
        jogador.renascer(x, y, z);
        jogador.removida = false;
        if (!mundo.entidades.contains(jogador)) mundo.entrar(jogador);
        vidaAntes = jogador.vida;
        dorNaTela = 0;
        pronta = false;
    }

    // ------------------------------------------------------------------ câmera

    private void camera(float dt, float parcial) {
        Jogador j = jogador;
        var cam = cena.camera;
        cam.x = j.xAntes + (j.x - j.xAntes) * parcial;
        cam.y = j.olhos(parcial);
        cam.z = j.zAntes + (j.z - j.zAntes) * parcial;
        // O giro responde na hora, sem esperar o próximo passo da simulação.
        cam.giro = j.giro;
        cam.inclina = Mat.limitar(j.inclina, -89.5f, 89.5f);
        cam.rola = 0;
        float alvo = 1;
        if (j.correndo && !j.voando) alvo = 1.09f;
        else if (j.voando && j.correndo) alvo = 1.14f;
        if (j.planando) alvo = 1.06f + (float) Math.min(0.16, Math.sqrt(j.vx * j.vx + j.vy * j.vy + j.vz * j.vz) * 0.1);
        if (j.puxada() > 0) alvo = 1 - 0.14f * j.puxada();
        zoom += (alvo - zoom) * Math.min(1, dt * 9);
        cam.campo = Math.min(118, jogo.opcoes.campoDeVisao * zoom);
        float fase = j.passadaAntes + (j.passada - j.passadaAntes) * parcial, forca = j.ritmoAntes + (j.ritmo - j.ritmoAntes) * parcial;
        if (jogo.opcoes.balanco && visao == 0 && j.noChao && j.montaria == null) {
            double g = Math.toRadians(cam.giro), l = Math.sin(fase * 0.5) * forca * 0.045;
            cam.x += Math.cos(g) * l;
            cam.z += Math.sin(g) * l;
            cam.y -= Math.abs(Math.cos(fase * 0.5)) * forca * 0.055;
            cam.rola = (float) Math.sin(fase * 0.5) * forca * 0.35f;
        }
        if (j.planando) cam.rola += Mat.limitar(Mat.anguloCurto(j.giro - j.giroAntes) * 1.6f, -24, 24);
        if (j.dor > 0) cam.rola += (float) Math.sin(Math.min(1, (10 - j.dor + parcial) / 10f) * Math.PI) * 5;
        if (!j.vivo()) cam.rola = Math.min(1, (j.morrendo + parcial) / 16f) * 42;
        if (j.dormindo > 0) {
            cam.inclina = -58 * Math.min(1, j.dormindo / 18f);
            cam.y -= 0.9 * Math.min(1, j.dormindo / 10f);
        }
        float t = tremor * tremor * 1.4f;
        if (t > 0.001f) {
            double a = jogo.tempo * 40;
            cam.rola += (float) Math.sin(a) * t * 3;
            cam.giro += (float) Math.sin(a * 1.3 + 1) * t * 1.6f;
            cam.inclina += (float) Math.sin(a * 1.7 + 2) * t * 1.6f;
        }
        cena.verJogador = visao != 0 && afastar(cam);
        cena.mundo = mundo;
        cena.parcial = parcial;
        cena.dt = dt;
        cena.alcance = jogo.opcoes.alcance;
        cena.mira = mira;
        // Bordas e véus da tela
        float d = Math.min(1, dorNaTela);
        if (j.vida <= 5 && !j.criativo && j.vivo()) d = Math.max(d, 0.30f + 0.14f * (float) Math.sin(jogo.tempo * 5));
        cor(cena.borda, 0.70f, 0.08f, 0.04f, d * 0.75f);
        if (j.fogo > 0) cor(cena.borda, 1f, 0.42f, 0.06f, 0.7f);
        float portal = Math.min(1, j.noPortal / 45f);
        ondaPortal += (portal - ondaPortal) * Math.min(1, dt * 6);
        cena.onda = ondaPortal;
        cor(cena.veu, 0.16f, 0.55f, 0.50f, ondaPortal * 0.75f);
        if (j.dormindo > 0) cor(cena.veu, 0.01f, 0.01f, 0.03f, Math.min(0.97f, j.dormindo / 80f));
        if (!j.vivo()) cor(cena.veu, 0.24f, 0.02f, 0.01f, Math.min(0.45f, j.morrendo / 40f));
    }

    private static void cor(float[] v, float r, float g, float b, float a) {
        v[0] = r;
        v[1] = g;
        v[2] = b;
        v[3] = a;
    }

    /** Leva a câmera para fora do corpo. Devolve falso se uma parede a deixar tão perto que ela ficaria dentro do personagem. */
    private boolean afastar(br.terraguara.render.Camera cam) {
        if (visao == 2) {
            cam.giro += 180;
            cam.inclina = -cam.inclina;
        }
        double g = Math.toRadians(cam.giro), i = Math.toRadians(cam.inclina);
        double dx = -Math.sin(g) * Math.cos(i), dy = Math.sin(i), dz = Math.cos(g) * Math.cos(i), longe = 4.2;
        Mira m = new Mira();
        for (int k = 0; k < 4; k++) {
            double ox = (k & 1) * 0.3 - 0.15, oy = (k >> 1) * 0.3 - 0.15;
            m.lancar(mundo, cam.x + ox, cam.y + oy, cam.z + ox, dx, dy, dz, 4.4, false, jogador);
            if (m.tipo == Mira.BLOCO && Blocos.SOLIDO[mundo.id(m.x, m.y, m.z)]) longe = Math.min(longe, Math.max(0.3, m.distancia - 0.25));
        }
        cam.x += dx * longe;
        cam.y += dy * longe;
        cam.z += dz * longe;
        return longe > 1;
    }

    /** Recalcula o que está na mira, na direção do olhar mais um desvio (o dedo pode apontar para fora do centro). */
    public void mirar(float desvioGiro, float desvioInclina) {
        jogador.desvioGiro = desvioGiro;
        jogador.desvioInclina = desvioInclina;
        double g = Math.toRadians(jogador.giro + desvioGiro), i = Math.toRadians(Mat.limitar(jogador.inclina + desvioInclina, -89.9f, 89.9f));
        mira.lancar(mundo, jogador.x, jogador.olhos(), jogador.z, Math.sin(g) * Math.cos(i), -Math.sin(i), -Math.cos(g) * Math.cos(i), jogador.alcance(), false, jogador);
    }

    /** Para onde a bússola aponta, em graus a partir do norte; {@code NaN} se não souber. */
    public float rumo() {
        double x, z;
        if (mundo.dimensao != Mundo.TERRA) return (float) (jogo.tempo * 200 % 360);
        if (jogador.rumoDaBussola == 0 && jogador.camaY >= 0) {
            x = jogador.camaX;
            z = jogador.camaZ;
        } else if (jogador.rumoDaBussola == 1 && mundo.gerador instanceof GeradorTerra t) {
            if (arraial == null || ++idadeDoArraial > 300) {
                arraial = t.arraialMaisPerto(Mat.piso(jogador.x), Mat.piso(jogador.z));
                idadeDoArraial = 0;
            }
            if (arraial == null) return Float.NaN;
            x = arraial[0];
            z = arraial[2];
        } else if (jogador.rumoDaBussola == 0) {
            return Float.NaN;
        } else {
            x = inicio()[0];
            z = inicio()[2];
        }
        distanciaDoRumo = Math.hypot(x - jogador.x, z - jogador.z);
        return (float) Math.toDegrees(Math.atan2(x - jogador.x, -(z - jogador.z)));
    }

    private int[] arraial;
    private int idadeDoArraial;
    public double distanciaDoRumo;

    // ------------------------------------------------------------------ enfeites do ambiente

    /** Fumaça de tochas, faíscas de magma, folhas caindo, vaga-lumes: só para quem está olhando. */
    private void enfeites() {
        var s = mundo.sorteio;
        int bx = Mat.piso(jogador.x), by = Mat.piso(jogador.y), bz = Mat.piso(jogador.z);
        var r = jogo.render.particulas;
        int vezes = jogo.opcoes.qualidade == 0 ? 180 : 420;
        for (int k = 0; k < vezes; k++) {
            int raio = k % 3 == 0 ? 20 : 10, x = bx + s.ate(raio * 2 + 1) - raio, y = by + s.ate(raio + 5) - raio / 2, z = bz + s.ate(raio * 2 + 1) - raio;
            int e = mundo.estado(x, y, z), id = e & 255;
            if (id == 0) continue;
            switch (id) {
                case Blocos.TOCHA -> {
                    int a = e >> 8 & 7;
                    double px = x + 0.5, py = y + 0.72, pz = z + 0.5;
                    if (a > 0) {
                        px -= br.terraguara.util.Dir.LADO_X[a - 1] * -0.24;
                        pz -= br.terraguara.util.Dir.LADO_Z[a - 1] * -0.24;
                        py += 0.16;
                    }
                    if (s.chance(0.5f)) r.emitir(Particula.FUMACA, px, py, pz, 0, 0.01, 0);
                }
                case Blocos.FOGUEIRA -> {
                    if ((e >> 8 & 1) != 0) break;
                    r.emitir(Particula.FUMACA, x + 0.5 + s.normal() * 0.1, y + 0.8, z + 0.5 + s.normal() * 0.1, 0, 0.05, 0);
                    if (s.chance(0.5f)) r.emitir(Particula.FAISCA, x + 0.5, y + 0.5, z + 0.5, s.normal() * 0.03, 0.12 + s.real() * 0.08, s.normal() * 0.03);
                    if (s.chance(0.2f)) som("fogo", x + 0.5, y + 0.5, z + 0.5, 0.45f, 0.9f + s.real() * 0.2f);
                }
                case Blocos.LAVA -> {
                    if (mundo.id(x, y + 1, z) == 0 && s.chance(0.25f)) r.emitir(Particula.FAISCA, x + s.real(), y + 1, z + s.real(), s.normal() * 0.05, 0.18 + s.real() * 0.1, s.normal() * 0.05);
                }
                case Blocos.PORTAL -> r.emitir(Particula.ENCANTO, x + s.real(), y + 1.0, z + s.real(), 0, 0.04, 0);
                case Blocos.CORACAO, Blocos.IPE_SAGRADO -> r.emitir(Particula.ENCANTO, x + s.real() * 1.6 - 0.3, y + s.real() * 1.2, z + s.real() * 1.6 - 0.3, 0, 0.03, 0);
                default -> {
                    if (Blocos.ehFolha(id) && mundo.id(x, y - 1, z) == 0) {
                        int c = id == Blocos.FOLHA_IPE ? 0xF7C92B : id == Blocos.FOLHA_IPE_ROXO ? 0xC561B8 : 0;
                        if (c != 0 && s.chance(0.35f)) r.folha(x + s.real(), y - 0.05, z + s.real(), c);
                    }
                }
            }
        }
        // Vaga-lumes nas noites limpas e luzinhas soltas no Encante.
        if (mundo.dimensao == Mundo.ENCANTE) {
            if (s.chance(0.5f)) r.emitir(Particula.ENCANTO, bx + s.normal() * 9, by + s.normal() * 4 + 2, bz + s.normal() * 9, 0, 0.01, 0);
        } else if (mundo.noite() && clima.chuva < 0.1f && s.chance(0.22f)) {
            int x = bx + s.ate(33) - 16, z = bz + s.ate(33) - 16, y = mundo.chao(x, z);
            if (Math.abs(y - by) < 14 && temVagalume(mundo.bioma(x, z))) r.emitir(Particula.VAGALUME, x + 0.5, y + 0.6 + s.real() * 1.6, z + 0.5, 0, 0, 0);
        }
    }

    private static boolean temVagalume(Bioma b) {
        return b == Bioma.MATA || b == Bioma.CERRADO || b == Bioma.PANTANAL || b == Bioma.ARAUCARIAS;
    }

    // ------------------------------------------------------------------ avisos da simulação

    @Override
    public void som(String nome, double x, double y, double z, float volume, float tom) {
        jogo.audio.tocar(nome, x, y, z, volume, tom);
    }

    @Override
    public void lascas(int estado, double x, double y, double z, int qtd, float forca) {
        Chunk c = mundo.chunk(Mat.piso(x) >> 4, Mat.piso(z) >> 4);
        int capim = c == null ? 0x6FA84A : c.corCapim[(Mat.piso(z) & 15) << 4 | Mat.piso(x) & 15];
        jogo.render.particulas.lascas(estado, x, y, z, qtd, forca, capim);
    }

    @Override
    public void particula(Particula tipo, double x, double y, double z, double vx, double vy, double vz) {
        jogo.render.particulas.emitir(tipo, x, y, z, vx, vy, vz);
    }

    @Override
    public void aviso(String texto) {
        for (Aviso a : avisos) {
            if (a.texto.equals(texto) && a.idade < 5) {
                a.idade = Math.min(a.idade, 0.4f);
                return;
            }
        }
        avisos.add(new Aviso(texto));
        if (avisos.size() > 5) avisos.remove(0);
    }

    @Override
    public void causo(Causo c) {
        if (jogador == null || !jogador.causos.add(c)) return;
        causosNovos.add(c);
        jogo.audio.tocar("vitoria", 0.7f, 1f);
    }

    @Override
    public void tremor(float forca) {
        tremor = Math.min(1, Math.max(tremor, forca));
        if (forca > 0.4f) toque(3);
    }

    @Override
    public void clarao(double x, double z) {
        jogo.render.raio(x, mundo.chao(Mat.piso(x), Mat.piso(z)), z);
    }

    @Override
    public void fogos(double x, double y, double z, int semente) {
        jogo.render.particulas.fogos(x, y, z, semente);
    }

    @Override
    public void abrir(String tela, int x, int y, int z) {
        jogo.abrirBloco(tela, x, y, z);
    }

    @Override
    public void trocar(Mascate mascate) {
        jogo.abrirTroca(mascate);
    }

    @Override
    public void viajar(int dimensao) {
        viagem = dimensao;
    }

    @Override
    public void toque(int forca) {
        if (jogo.opcoes.vibracao) jogo.plataforma.vibrar(forca);
    }
}
