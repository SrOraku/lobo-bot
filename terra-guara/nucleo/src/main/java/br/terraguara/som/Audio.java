package br.terraguara.som;

import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Jogador;
import br.terraguara.entidade.Mapinguari;
import br.terraguara.jogo.Jogo;
import br.terraguara.jogo.Partida;
import br.terraguara.mundo.Bioma;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * Mesa de som. O jogo pede sons de qualquer thread; a placa de som da plataforma chama {@link #misturar} na thread dela.
 * Cuida da posição de cada som em volta do jogador, do eco das cavernas, da água abafando tudo e da música.
 */
public final class Audio {
    public static final int TAXA = Onda.TAXA;
    private static final int VOZES = 44;
    /** Reforço de cada clima da música, para todos saírem com força parecida. */
    private static final float[] REFORCO = {1.9f, 2.6f, 2.3f, 2.6f, 2.3f, 1.1f};

    private static final class Voz {
        short[] a;
        String nome;
        double pos, passo;
        double x, y, z;
        float volume, lado, esq, dir, alvoEsq, alvoDir, envio, abafa, estado;
        int espera, resta = Integer.MAX_VALUE;
        boolean noMundo, musica, laco, nova = true;
    }

    private final ConcurrentHashMap<String, short[][]> sons = new ConcurrentHashMap<>();
    private final ConcurrentLinkedQueue<Voz> chegando = new ConcurrentLinkedQueue<>();
    private final List<Voz> vozes = new ArrayList<>();
    private volatile boolean fechado, parado;
    private final br.terraguara.util.Sorteio sorteio = new br.terraguara.util.Sorteio(System.nanoTime());

    // Controles escritos pela thread do jogo e lidos pela do som.
    private volatile double ouvX, ouvY, ouvZ;
    private volatile float ouvGiro, volume = 0.8f, volumeMusica = 0.6f, caverna, submerso, chuva, vento, grilos;
    private volatile int clima = -1;
    private volatile boolean musicaJa, calada;
    /** Quadros por segundo que o aparelho pede. Os sons são fabricados em {@link #TAXA} e ajustados na hora de tocar. */
    private volatile int taxaSaida = TAXA;

    // Só da thread do som.
    private final Voz[] lacos = new Voz[4];
    private Musica peca;
    private int proxima;
    private double tempoDaPeca, silencio = 0.6;
    private int climaDaPeca = -1;
    private float ganhoDaMusica = 1, reforco = 1, abafado, ecoAgora;
    private float[] mixE = new float[0], mixD = new float[0], ecoE = new float[0], ecoD = new float[0], musE = new float[0], musD = new float[0], musEcoE = new float[0], musEcoD = new float[0];
    private float filtroE, filtroD;
    private final Sala salaDoMundo = new Sala(1f), salaDaMusica = new Sala(1.13f);

    // Só da thread do jogo.
    private float relogio, sossego = 6;

    /** Começa a fabricar os sons em segundo plano. Enquanto um som não fica pronto, ele simplesmente não toca. */
    public void preparar() {
        Thread t = new Thread(() -> {
            for (int k = 0; k < 3 && !fechado; k++) {
                List<String> nomes = k == 0 ? List.of(Sons.NOMES).subList(0, 27) : k == 1 ? Musica.instrumentos() : List.of(Sons.NOMES).subList(27, Sons.NOMES.length);
                for (String n : nomes) {
                    if (fechado) return;
                    fabricar(n);
                }
            }
        }, "sons");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY + 1);
        t.start();
    }

    private void fabricar(String nome) {
        short[][] v = new short[Sons.versoes(nome)][];
        for (int i = 0; i < v.length; i++) v[i] = Sons.criar(nome, i);
        sons.put(nome, v);
    }

    /** Som sem lugar no mundo: interface e avisos. */
    public void tocar(String nome, float vol, float tom) {
        Voz v = nova(nome, vol, tom);
        if (v != null) chegando.add(v);
    }

    /** Som num ponto do mundo. Volume acima de 1 aumenta a distância a que se ouve. */
    public void tocar(String nome, double x, double y, double z, float vol, float tom) {
        double dx = x - ouvX, dy = y - ouvY, dz = z - ouvZ;
        if (dx * dx + dy * dy + dz * dz > alcance(vol) * alcance(vol)) return;
        Voz v = nova(nome, vol, tom);
        if (v == null) return;
        v.noMundo = true;
        v.x = x;
        v.y = y;
        v.z = z;
        // O trovão chega depois do clarão.
        if (nome.equals("trovao") || nome.equals("rojao_estoura")) v.espera = (int) (Math.sqrt(dx * dx + dz * dz) / 110 * taxaSaida);
        chegando.add(v);
    }

    private static float alcance(float vol) {
        return 18 * Math.max(1, vol);
    }

    private Voz nova(String nome, float vol, float tom) {
        short[][] a = sons.get(nome);
        if (a == null || parado || chegando.size() > 60) return null;
        Voz v = new Voz();
        v.nome = nome;
        v.a = a[a.length == 1 ? 0 : (int) (Math.random() * a.length)];
        v.passo = Mat.limitar(tom, 0.25f, 4);
        v.volume = vol;
        v.abafa = 1;
        return v;
    }

    /** Verdadeiro quando não falta fabricar nada; para os testes. */
    public boolean completo() {
        return sons.size() >= Sons.NOMES.length + Musica.instrumentos().size();
    }

    public void pausar(boolean p) {
        parado = p;
    }

    /** Taxa em que {@link #misturar} deve entregar o som. */
    public void taxaDeSaida(int taxa) {
        taxaSaida = taxa;
    }

    /** Deixa só os efeitos, para quem já está ouvindo a própria música. */
    public void calarMusica(boolean sim) {
        calada = sim;
    }

    public void fechar() {
        fechado = true;
    }

    public boolean fechado() {
        return fechado;
    }

    // ------------------------------------------------------------------ lado do jogo

    /** Atualiza o ouvinte e o ambiente em volta. */
    public void quadro(Jogo jogo, float dt) {
        volume = jogo.opcoes.volume * jogo.opcoes.volume;
        volumeMusica = calada ? 0 : jogo.opcoes.musica * jogo.opcoes.musica;
        Partida p = jogo.partida;
        if (p == null || !p.pronta) {
            clima = p == null ? Musica.MENU : -1;
            musicaJa = p == null;
            chuva = vento = grilos = submerso = caverna = 0;
            return;
        }
        Jogador j = p.jogador;
        Mundo m = p.mundo;
        ouvX = j.x;
        ouvY = j.olhos();
        ouvZ = j.z;
        ouvGiro = p.visao == 2 ? j.giro + 180 : j.giro;
        relogio -= dt;
        if (relogio > 0) return;
        relogio = 0.25f;
        int x = Mat.piso(j.x), y = Mat.piso(j.olhos()), z = Mat.piso(j.z);
        float ceu = m.luzCeu(x, y, z) / 15f;
        boolean encante = m.dimensao == Mundo.ENCANTE;
        submerso = m.bloco(x, y, z).material == br.terraguara.bloco.Material.LIQUIDO ? 1 : 0;
        chuva = encante || m.bioma(x, z) == Bioma.CAATINGA ? 0 : m.clima.chuva * (0.12f + 0.88f * ceu * ceu);
        float veloz = (float) Math.sqrt(j.vx * j.vx + j.vy * j.vy + j.vz * j.vz);
        vento = Mat.limitar((float) (j.y - 86) / 60 * ceu, 0, 0.5f) + (j.planando ? Mat.limitar(veloz * 0.8f, 0, 0.8f) : j.voando ? 0 : Mat.limitar(veloz - 0.9f, 0, 0.6f)) + (encante ? 0.12f : 0);
        Bioma b = m.bioma(x, z);
        boolean mato = b != Bioma.OCEANO && b != Bioma.SERRA && b != Bioma.LENCOIS && b != Bioma.PRAIA && b != Bioma.ENCANTE;
        grilos = !encante && m.noite() && mato && m.clima.chuva < 0.3f ? ceu * 0.34f : 0;
        medirSala(m, j, encante);
        boolean chefe = false;
        for (Entidade e : m.entidades) if (e instanceof Mapinguari k && !k.removida && k.vivo() && k.distancia2(j) < 60 * 60) chefe = true;
        clima = chefe ? Musica.CHEFE : encante ? Musica.ENCANTE : ceu < 0.1f && y < 46 ? Musica.CAVERNA : m.noite() ? Musica.NOITE : Musica.DIA;
        musicaJa = chefe;
        // Bichos que só se ouvem ao longe
        sossego -= 0.25f;
        if (sossego > 0 || encante) return;
        sossego = 4 + (float) Math.random() * 11;
        String som = null;
        if (ceu < 0.25f) som = y < 46 ? "gota" : null;
        else if (m.clima.chuva > 0.4f) som = b == Bioma.PANTANAL || b == Bioma.MATA ? "sapo" : null;
        else if (m.noite()) som = !mato ? null : b == Bioma.PANTANAL || Math.random() < 0.35 ? "sapo" : Math.random() < 0.5 ? "coruja" : null;
        else if (mato) som = b == Bioma.CAATINGA || b == Bioma.CERRADO && Math.random() < 0.4 ? "cigarra" : Math.random() < 0.6 ? "sabia" : "bem_te_vi";
        if (som == null) return;
        double g = Math.random() * Math.PI * 2, d = som.equals("gota") ? 5 : 11 + Math.random() * 9;
        tocar(som, j.x + Math.cos(g) * d, j.y + 3 + Math.random() * 4, j.z + Math.sin(g) * d, som.equals("gota") ? 0.6f : 1.5f, 0.92f + (float) Math.random() * 0.16f);
    }

    /** Solta raios em volta para saber se o lugar é fechado, e quanto ele ecoa. */
    private void medirSala(Mundo m, Jogador j, boolean encante) {
        int bate = 0;
        float longe = 0;
        for (int i = 0; i < 10; i++) {
            double a = i * 2.399, dy = i / 9.0 * 1.3 - 0.3, h = Math.sqrt(Math.max(0, 1 - Math.min(1, dy * dy))), dx = Math.cos(a) * h, dz = Math.sin(a) * h;
            for (int d = 1; d <= 26; d++) {
                if (m.opaco(Mat.piso(j.x + dx * d), Mat.piso(j.olhos() + dy * d), Mat.piso(j.z + dz * d))) {
                    bate++;
                    longe += d;
                    break;
                }
            }
        }
        float f = bate < 6 ? 0 : (bate - 5) / 5f, tamanho = bate == 0 ? 0 : longe / bate;
        caverna = Math.max(encante ? 0.3f : 0, f * Mat.limitar(0.16f + tamanho * 0.05f, 0, 0.75f));
    }

    // ------------------------------------------------------------------ lado do som

    /** Enche {@code saida} com {@code n} quadros estéreo de 16 bits. */
    public void misturar(short[] saida, int n) {
        if (mixE.length < n) {
            mixE = new float[n];
            mixD = new float[n];
            ecoE = new float[n];
            ecoD = new float[n];
            musE = new float[n];
            musD = new float[n];
            musEcoE = new float[n];
            musEcoD = new float[n];
        }
        for (float[] a : new float[][] {mixE, mixD, ecoE, ecoD, musE, musD, musEcoE, musEcoD}) java.util.Arrays.fill(a, 0, n, 0);
        if (parado) {
            java.util.Arrays.fill(saida, 0, n * 2, (short) 0);
            return;
        }
        receber();
        ambiente();
        musica(n);
        ecoAgora += (caverna - ecoAgora) * 0.03f;
        for (int i = vozes.size() - 1; i >= 0; i--) if (!somar(vozes.get(i), n)) vozes.remove(i);
        // Debaixo d'água tudo fica surdo, menos a música.
        abafado += (submerso - abafado) * 0.08f;
        if (abafado > 0.01f) {
            float c = 1 - 0.945f * abafado;
            for (int i = 0; i < n; i++) {
                filtroE += (mixE[i] - filtroE) * c;
                filtroD += (mixD[i] - filtroD) * c;
                mixE[i] = filtroE;
                mixD[i] = filtroD;
            }
        }
        salaDoMundo.processar(ecoE, ecoD, mixE, mixD, n, 0.82f, 0.36f);
        salaDaMusica.processar(musEcoE, musEcoD, musE, musD, n, 0.86f, 0.28f);
        if (climaDaPeca >= 0) reforco = REFORCO[climaDaPeca];
        float v = volume, vm = volumeMusica * ganhoDaMusica * reforco;
        for (int i = 0; i < n; i++) {
            saida[i * 2] = limite((mixE[i] + musE[i] * vm) * v);
            saida[i * 2 + 1] = limite((mixD[i] + musD[i] * vm) * v);
        }
    }

    /** Aperta com suavidade o que passaria do máximo. */
    private static short limite(float x) {
        float a = Math.abs(x);
        if (a > 0.7f) {
            float r = (a - 0.7f) / 0.3f;
            a = 0.7f + 0.29f * (r / (1 + r));
            x = x < 0 ? -a : a;
        }
        return (short) (x * 32767);
    }

    private void receber() {
        Voz v;
        while ((v = chegando.poll()) != null) {
            if (vozes.size() >= VOZES) {
                // Cala a mais fraca que não seja música nem fundo.
                int pior = -1;
                float menos = 9;
                for (int i = 0; i < vozes.size(); i++) {
                    Voz o = vozes.get(i);
                    if (!o.musica && !o.laco && o.esq + o.dir < menos) {
                        menos = o.esq + o.dir;
                        pior = i;
                    }
                }
                if (pior < 0) continue;
                vozes.remove(pior);
            }
            vozes.add(v);
        }
    }

    private void ambiente() {
        laco(0, "laco_chuva", chuva * 0.5f);
        laco(1, "laco_vento", vento * 0.7f);
        laco(2, "laco_grilos", grilos * 0.5f);
        laco(3, "laco_fundo", submerso * 0.6f);
    }

    private void laco(int i, String nome, float vol) {
        Voz v = lacos[i];
        if (v == null) {
            short[][] a = sons.get(nome);
            if (a == null || vol <= 0.002f) return;
            v = new Voz();
            v.nome = nome;
            v.a = a[0];
            v.passo = 1;
            v.laco = true;
            v.abafa = 1;
            lacos[i] = v;
            vozes.add(v);
        }
        v.volume += (vol - v.volume) * 0.02f;
        if (v.volume < 0.001f && vol <= 0.002f) {
            vozes.remove(v);
            lacos[i] = null;
        }
    }

    private void musica(int n) {
        int c = clima;
        double bloco = n / (double) taxaSaida;
        boolean combina = c == climaDaPeca || c >= 0 && climaDaPeca >= 0 && !musicaJa && climaDaPeca != Musica.CHEFE && climaDaPeca != Musica.MENU && c != Musica.ENCANTE && climaDaPeca != Musica.ENCANTE;
        ganhoDaMusica = Mat.limitar(ganhoDaMusica + (combina ? 1 : -1) * (float) bloco * (combina ? 1 : 0.7f), 0, 1);
        if (peca != null) {
            if (ganhoDaMusica <= 0 && !combina) {
                encerrarPeca();
                silencio = musicaJa ? 0.1 : 3;
                return;
            }
            double fim = tempoDaPeca + bloco;
            while (proxima < peca.notas.size() && peca.notas.get(proxima).em() < fim) {
                Musica.Nota q = peca.notas.get(proxima++);
                short[][] a = sons.get(q.som());
                if (a == null || volumeMusica <= 0) continue;
                Voz v = new Voz();
                v.nome = q.som();
                v.a = a[0];
                v.passo = q.passo();
                v.volume = q.volume();
                v.lado = q.lado();
                v.envio = q.eco();
                v.espera = (int) Math.max(0, (q.em() - tempoDaPeca) * taxaSaida);
                v.resta = (int) (q.dura() * taxaSaida);
                v.musica = true;
                v.abafa = 1;
                vozes.add(v);
            }
            tempoDaPeca = fim;
            if (tempoDaPeca > peca.duracao) {
                encerrarPeca();
                silencio = c == Musica.CHEFE ? 0 : c == Musica.MENU ? 2.5 : c == Musica.ENCANTE ? 25 : 45 + sorteio.real() * 70;
            }
            return;
        }
        if (c < 0) return;
        if (musicaJa) silencio = Math.min(silencio, 0.5);
        silencio -= bloco;
        if (silencio > 0 || !sons.containsKey("i_agogo_1") && !(c == Musica.MENU && sons.containsKey("i_marimba_55"))) return;
        peca = Musica.compor(c, sorteio.longo());
        climaDaPeca = c;
        proxima = 0;
        tempoDaPeca = 0;
        ganhoDaMusica = 1;
    }

    private void encerrarPeca() {
        peca = null;
        climaDaPeca = -1;
        for (Voz v : vozes) if (v.musica) v.resta = Math.min(v.resta, taxaSaida / 4);
    }

    /** Soma uma voz aos canais; devolve falso quando ela acabou. */
    private boolean somar(Voz v, int n) {
        int i0 = 0;
        if (v.espera > 0) {
            if (v.espera >= n) {
                v.espera -= n;
                return true;
            }
            i0 = v.espera;
            v.espera = 0;
        }
        float vol = v.volume, lado = v.lado, envio = v.envio;
        if (v.noMundo) {
            double dx = v.x - ouvX, dy = v.y - ouvY, dz = v.z - ouvZ, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            float r = alcance(vol), q = Mat.limitar((float) (1 - d / r), 0, 1), perto = (float) Math.min(1, d / 1.6);
            double g = Math.toRadians(ouvGiro);
            // Direita de quem olha: (cos g, sen g).
            double direita = d < 0.01 ? 0 : (dx * Math.cos(g) + dz * Math.sin(g)) / d, frente = d < 0.01 ? 1 : (dx * Math.sin(g) - dz * Math.cos(g)) / d;
            lado = (float) direita * 0.85f * perto;
            vol = Math.min(vol, 1) * q * q * (frente < 0 ? 1 + 0.16f * (float) frente * perto : 1);
            v.abafa = Mat.limitar(1 - (float) (d / r) * 0.72f, 0.16f, 1);
            envio = ecoAgora * (0.5f + 0.5f * (1 - q));
        }
        // Volume igual dos dois lados no meio, sem mudar a força ao girar.
        float ang = (lado + 1) * 0.7853982f;
        v.alvoEsq = vol * (float) Math.cos(ang) * 1.25f;
        v.alvoDir = vol * (float) Math.sin(ang) * 1.25f;
        if (v.nova) {
            v.esq = v.laco ? 0 : v.alvoEsq;
            v.dir = v.laco ? 0 : v.alvoDir;
            v.nova = false;
        }
        float pe = (v.alvoEsq - v.esq) / n, pd = (v.alvoDir - v.dir) / n, e = v.esq, d = v.dir, est = v.estado, ab = v.abafa;
        float[] sE = v.musica ? musE : mixE, sD = v.musica ? musD : mixD, rE = v.musica ? musEcoE : ecoE, rD = v.musica ? musEcoD : ecoD;
        short[] a = v.a;
        int fim = a.length - 1, solta = taxaSaida / 14;
        double pos = v.pos, passo = v.passo * TAXA / taxaSaida;
        for (int i = i0; i < n; i++) {
            int k = (int) pos;
            if (k >= fim) {
                if (!v.laco) return false;
                pos -= fim;
                k = (int) pos;
            }
            float f = (float) (pos - k), x = (a[k] + (a[k + 1] - a[k]) * f) * (1 / 32768f);
            if (v.resta != Integer.MAX_VALUE) {
                v.resta--;
                if (v.resta < 0) {
                    if (v.resta < -solta) return false;
                    float q = 1 + v.resta / (float) solta;
                    x *= q * q;
                }
            }
            est += (x - est) * ab;
            x = est;
            e += pe;
            d += pd;
            sE[i] += x * e;
            sD[i] += x * d;
            if (envio > 0) {
                rE[i] += x * e * envio;
                rD[i] += x * d * envio;
            }
            pos += passo;
        }
        if (envio > 0) (v.musica ? salaDaMusica : salaDoMundo).acordar();
        v.pos = pos;
        v.esq = e;
        v.dir = d;
        v.estado = est;
        return true;
    }

    /** Reverberação simples: quatro atrasos realimentados, cruzados entre os lados. */
    private static final class Sala {
        private final float[][] linha = new float[4][];
        private final int[] onde = new int[4];
        private final float[] filtro = new float[4];
        /** Quadros que ainda faltam para o eco sumir; parado, não gasta bateria. */
        private int cauda;

        void acordar() {
            cauda = 4 * TAXA;
        }

        Sala(float tamanho) {
            int[] t = {1933, 2473, 2939, 3557};
            for (int i = 0; i < 4; i++) linha[i] = new float[(int) (t[i] * tamanho)];
        }

        void processar(float[] eE, float[] eD, float[] sE, float[] sD, int n, float volta, float brilho) {
            if (cauda <= 0) return;
            cauda -= n;
            float[] l0 = linha[0], l1 = linha[1], l2 = linha[2], l3 = linha[3];
            for (int i = 0; i < n; i++) {
                float a = l0[onde[0]], b = l1[onde[1]], c = l2[onde[2]], d = l3[onde[3]];
                filtro[0] += (a - filtro[0]) * brilho;
                filtro[1] += (b - filtro[1]) * brilho;
                filtro[2] += (c - filtro[2]) * brilho;
                filtro[3] += (d - filtro[3]) * brilho;
                a = filtro[0];
                b = filtro[1];
                c = filtro[2];
                d = filtro[3];
                float soma = (a + b + c + d) * 0.5f;
                l0[onde[0]] = eE[i] + (a - soma) * volta + 1e-18f;
                l1[onde[1]] = eD[i] + (b - soma) * volta + 1e-18f;
                l2[onde[2]] = eE[i] * 0.7f + (c - soma) * volta;
                l3[onde[3]] = eD[i] * 0.7f + (d - soma) * volta;
                sE[i] += a * 1.2f + c;
                sD[i] += b * 1.2f + d;
                if (++onde[0] == l0.length) onde[0] = 0;
                if (++onde[1] == l1.length) onde[1] = 0;
                if (++onde[2] == l2.length) onde[2] = 0;
                if (++onde[3] == l3.length) onde[3] = 0;
            }
        }
    }
}
