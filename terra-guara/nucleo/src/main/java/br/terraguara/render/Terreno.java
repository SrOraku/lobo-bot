package br.terraguara.render;

import br.terraguara.mundo.Chunk;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Dir;
import br.terraguara.util.Mat;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.IntBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * As malhas do mundo: decide quais seções aparecem (andando de seção em seção a partir da câmera, só por onde dá para
 * enxergar), manda montar as que mudaram em outras threads e desenha.
 */
final class Terreno {
    static final int MAX_QUADROS = 65536;

    private static final class Obra {
        final Fatia fatia = new Fatia();
        final Construtor construtor = new Construtor();
        SecaoMalha alvo;
        int epoca;
    }

    private final Gl gl;
    private final ExecutorService equipe;
    private final ConcurrentLinkedQueue<Obra> prontas = new ConcurrentLinkedQueue<>();
    private final ArrayList<Obra> livres = new ArrayList<>();
    private final List<SecaoMalha> vivas = new ArrayList<>();
    private ByteBuffer envio = ByteBuffer.allocateDirect(1 << 18).order(ByteOrder.nativeOrder());
    private int epoca, passada, ronda;
    int indices;

    private SecaoMalha[] visiveis = new SecaoMalha[2048];
    private int[] fila = new int[2048];
    int total;
    private int[] marca = new int[0];
    private byte[] entrou = new byte[0], indo = new byte[0];
    boolean folhasCheias = true;
    int triangulos, chamadas;

    Terreno(Gl gl, int threads) {
        this.gl = gl;
        equipe = Executors.newFixedThreadPool(threads, r -> {
            Thread t = new Thread(r, "malhas");
            t.setDaemon(true);
            t.setPriority(Thread.NORM_PRIORITY - 1);
            return t;
        });
        for (int i = 0; i < threads * 3 + 2; i++) livres.add(new Obra());
    }

    /** Cria o que depende da placa de vídeo. Também é chamado quando o Android descarta tudo ao voltar para o jogo. */
    void iniciar() {
        epoca++;
        for (SecaoMalha m : vivas) {
            m.vao = m.vbo = 0;
            m.pronta = false;
            m.suja = true;
        }
        vivas.clear();
        ByteBuffer b = ByteBuffer.allocateDirect(MAX_QUADROS * 24).order(ByteOrder.nativeOrder());
        for (int q = 0; q < MAX_QUADROS; q++) {
            int v = q * 4;
            b.putInt(v).putInt(v + 1).putInt(v + 2).putInt(v).putInt(v + 2).putInt(v + 3);
        }
        b.flip();
        indices = gl.genBuffer();
        gl.bindVertexArray(0);
        gl.bindBuffer(Gl.ELEMENT_ARRAY_BUFFER, indices);
        gl.bufferData(Gl.ELEMENT_ARRAY_BUFFER, b.remaining(), b, Gl.STATIC_DRAW);
    }

    void fechar() {
        equipe.shutdownNow();
    }

    /** Esquece o mundo atual, liberando a memória de vídeo. */
    void limpar() {
        epoca++;
        for (SecaoMalha m : vivas) apagar(m);
        vivas.clear();
        total = 0;
    }

    private void apagar(SecaoMalha m) {
        if (m.vbo != 0) gl.deleteBuffer(m.vbo);
        if (m.vao != 0) gl.deleteVertexArray(m.vao);
        m.vao = m.vbo = m.bytes = 0;
        m.pronta = false;
        m.suja = true;
    }

    // ------------------------------------------------------------------ o que aparece

    void procurarVisiveis(Mundo m, Camera cam, int alcance) {
        int lado = alcance * 2 + 1, n = lado * lado * Chunk.SECOES;
        if (marca.length != n) {
            marca = new int[n];
            entrou = new byte[n];
            indo = new byte[n];
        }
        passada++;
        total = 0;
        int pcx = Mat.piso(cam.x) >> 4, pcz = Mat.piso(cam.z) >> 4, ps = Mat.piso(cam.y) >> 4, x0 = pcx - alcance, z0 = pcz - alcance;
        int cabeca = 0, cauda = 0;
        if (ps >= 0 && ps < Chunk.SECOES) {
            int i = (alcance * lado + alcance) * Chunk.SECOES + ps;
            marca[i] = passada;
            entrou[i] = 64;
            indo[i] = 0;
            fila = caber(fila, cauda);
            fila[cauda++] = i;
        } else {
            // Câmera acima (ou abaixo) do mundo: começa por toda a camada de cima, do centro para fora.
            int s = ps < 0 ? 0 : Chunk.SECOES - 1;
            for (int r = 0; r <= alcance; r++) {
                for (int dz = -r; dz <= r; dz++) {
                    for (int dx = -r; dx <= r; dx += Math.abs(dz) == r ? 1 : Math.max(1, 2 * r)) {
                        int cx = pcx + dx, cz = pcz + dz;
                        if (dx * dx + dz * dz > alcance * alcance + alcance) continue;
                        if (!cam.enxerga(cx * 16, s * 16, cz * 16, cx * 16 + 16, s * 16 + 16, cz * 16 + 16)) continue;
                        int i = ((dz + alcance) * lado + dx + alcance) * Chunk.SECOES + s;
                        marca[i] = passada;
                        entrou[i] = 64;
                        indo[i] = 0;
                        fila = caber(fila, cauda);
                        fila[cauda++] = i;
                    }
                }
            }
        }
        while (cabeca < cauda) {
            int i = fila[cabeca++], s = i % Chunk.SECOES, col = i / Chunk.SECOES, cx = x0 + col % lado, cz = z0 + col / lado;
            Chunk c = m.chunk(cx, cz);
            if (c == null) continue;
            SecaoMalha sm = c.malhas[s];
            sm.cx = cx;
            sm.cz = cz;
            sm.s = s;
            if (c.vizinhos == 8) {
                if (total == visiveis.length) visiveis = Arrays.copyOf(visiveis, total * 2);
                visiveis[total++] = sm;
            }
            for (int f = 0; f < 6; f++) {
                if ((indo[i] >> Dir.oposta(f) & 1) != 0) continue;
                if ((entrou[i] & 64) == 0) {
                    boolean passa = false;
                    for (int e = 0; e < 6 && !passa; e++) passa = (entrou[i] >> e & 1) != 0 && (sm.passagens >> e * 6 + f & 1) != 0;
                    if (!passa) continue;
                }
                int nx = cx + Dir.X[f], ns = s + Dir.Y[f], nz = cz + Dir.Z[f], dx = nx - pcx, dz = nz - pcz;
                if (ns < 0 || ns >= Chunk.SECOES || Math.abs(dx) > alcance || Math.abs(dz) > alcance || dx * dx + dz * dz > alcance * alcance + alcance) continue;
                int j = ((dz + alcance) * lado + dx + alcance) * Chunk.SECOES + ns;
                if (marca[j] == passada) {
                    entrou[j] |= (byte) (1 << Dir.oposta(f));
                    continue;
                }
                if (!cam.enxerga(nx * 16 - 0.5, ns * 16 - 0.5, nz * 16 - 0.5, nx * 16 + 16.5, ns * 16 + 16.5, nz * 16 + 16.5)) continue;
                marca[j] = passada;
                entrou[j] = (byte) (1 << Dir.oposta(f));
                indo[j] = (byte) (indo[i] | 1 << f);
                fila = caber(fila, cauda);
                fila[cauda++] = j;
            }
        }
    }

    private static int[] caber(int[] v, int n) {
        return n < v.length ? v : Arrays.copyOf(v, v.length * 2);
    }

    // ------------------------------------------------------------------ montagem

    /** Recebe malhas terminadas e encomenda as que faltam, sem passar do tempo dado (em milissegundos). */
    void trabalhar(Mundo m, float dt, double limiteMs) {
        long fim = System.nanoTime() + (long) (limiteMs * 1e6);
        int recebidas = 0;
        Obra o;
        while ((o = prontas.poll()) != null) {
            if (o.epoca == epoca) receber(o);
            o.alvo.emObra = false;
            livres.add(o);
            if (++recebidas >= 4 && System.nanoTime() > fim) break;
        }
        for (int i = 0; i < total && !livres.isEmpty(); i++) {
            SecaoMalha sm = visiveis[i];
            if (sm.suja && !sm.emObra) {
                encomendar(m, sm);
                if (System.nanoTime() > fim) break;
            }
        }
        // Com folga, adianta o que está fora da tela para não faltar mundo quando a câmera virar.
        int n = m.carregados.size();
        for (int k = 0; k < 6 && n > 0 && livres.size() > 2; k++) {
            Chunk c = m.carregados.get(ronda++ % n);
            if (c.vizinhos < 8) continue;
            for (int s = 0; s < Chunk.SECOES && livres.size() > 2; s++) {
                SecaoMalha sm = c.malhas[s];
                if (!sm.suja || sm.emObra) continue;
                sm.cx = c.cx;
                sm.cz = c.cz;
                sm.s = s;
                encomendar(m, sm);
            }
        }
        for (int i = vivas.size() - 1; i >= 0; i--) {
            SecaoMalha sm = vivas.get(i);
            if (sm.surge < 1) sm.surge = Math.min(1, sm.surge + dt * 2.2f);
            if (!sm.descartar) continue;
            apagar(sm);
            vivas.set(i, vivas.get(vivas.size() - 1));
            vivas.remove(vivas.size() - 1);
        }
    }

    private void encomendar(Mundo m, SecaoMalha sm) {
        Chunk c = m.chunk(sm.cx, sm.cz);
        if (c == null || c.vizinhos < 8) return;
        sm.suja = false;
        if (c.cheios[sm.s] == 0) {
            sm.solidos = sm.recortes = sm.aguas = 0;
            sm.passagens = SecaoMalha.TUDO;
            sm.pronta = true;
            return;
        }
        Obra o = livres.remove(livres.size() - 1);
        o.alvo = sm;
        o.epoca = epoca;
        o.construtor.folhasCheias = folhasCheias;
        o.fatia.copiar(m, sm.cx, sm.s, sm.cz);
        sm.emObra = true;
        equipe.execute(() -> {
            try {
                o.construtor.montar(o.fatia);
            } catch (RuntimeException e) {
                o.construtor.solida.n = o.construtor.recorte.n = o.construtor.agua.n = 0;
                e.printStackTrace();
            }
            prontas.add(o);
        });
    }

    private void receber(Obra o) {
        SecaoMalha sm = o.alvo;
        if (sm.descartar) return;
        Construtor c = o.construtor;
        sm.passagens = c.passagens;
        sm.solidos = c.solida.quadros();
        sm.recortes = c.recorte.quadros();
        sm.aguas = c.agua.quadros();
        sm.pronta = true;
        int bytes = (c.solida.n + c.recorte.n + c.agua.n) * 4;
        if (bytes == 0) return;
        if (envio.capacity() < bytes) envio = ByteBuffer.allocateDirect(Math.max(bytes, envio.capacity() * 2)).order(ByteOrder.nativeOrder());
        envio.clear();
        IntBuffer b = envio.asIntBuffer();
        b.put(c.solida.v, 0, c.solida.n).put(c.recorte.v, 0, c.recorte.n).put(c.agua.v, 0, c.agua.n);
        envio.limit(bytes);
        if (sm.vao == 0) {
            sm.vao = gl.genVertexArray();
            sm.vbo = gl.genBuffer();
            gl.bindVertexArray(sm.vao);
            gl.bindBuffer(Gl.ARRAY_BUFFER, sm.vbo);
            atributos(gl);
            gl.bindBuffer(Gl.ELEMENT_ARRAY_BUFFER, indices);
            gl.bindVertexArray(0);
            vivas.add(sm);
            sm.surge = 0;
        }
        gl.bindBuffer(Gl.ARRAY_BUFFER, sm.vbo);
        gl.bufferData(Gl.ARRAY_BUFFER, bytes, envio, Gl.STATIC_DRAW);
        sm.bytes = bytes;
    }

    /** Descreve os 16 bytes de cada vértice do mundo para o VAO atual. */
    static void atributos(Gl gl) {
        gl.enableVertexAttribArray(0);
        gl.vertexAttribIPointer(0, 4, Gl.SHORT, 16, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 4, Gl.UBYTE, false, 16, 8);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 4, Gl.UBYTE, true, 16, 12);
    }

    // ------------------------------------------------------------------ desenho

    static final int SOLIDO = 0, RECORTE = 1, AGUA = 2;

    void desenhar(Programa p, Camera cam, int qual) {
        int lo = p.local("uOrigem"), lb = p.local("uBase"), ls = p.local("uSurge");
        for (int k = 0; k < total; k++) {
            SecaoMalha sm = visiveis[qual == AGUA ? total - 1 - k : k];
            int n = qual == SOLIDO ? sm.solidos : qual == RECORTE ? sm.recortes : sm.aguas;
            if (n == 0 || sm.vao == 0) continue;
            int antes = qual == SOLIDO ? 0 : qual == RECORTE ? sm.solidos : sm.solidos + sm.recortes;
            if (antes + n > MAX_QUADROS) n = Math.max(0, MAX_QUADROS - antes);
            gl.uniform3f(lo, (float) (sm.cx * 16 - cam.x), (float) (sm.s * 16 - cam.y), (float) (sm.cz * 16 - cam.z));
            gl.uniform3f(lb, sm.cx * 16 & 1023, sm.s * 16, sm.cz * 16 & 1023);
            gl.uniform1f(ls, sm.surge);
            gl.bindVertexArray(sm.vao);
            gl.drawElements(Gl.TRIANGLES, n * 6, Gl.UINT, antes * 24);
            triangulos += n * 2;
            chamadas++;
        }
    }

    /** Desenha, vistas do sol, as seções perto da câmera. */
    void desenharSombra(Programa p, Mundo m, Camera cam, float raio, float[] sol, boolean recorte) {
        int lo = p.local("uOrigem");
        for (SecaoMalha sm : vivas) {
            int n = recorte ? sm.recortes : sm.solidos;
            if (n == 0 || sm.descartar) continue;
            double x = sm.cx * 16 + 8 - cam.x, y = sm.s * 16 + 8 - cam.y, z = sm.cz * 16 + 8 - cam.z, d = x * sol[0] + y * sol[1] + z * sol[2];
            double fora = x * x + y * y + z * z - d * d;
            if (fora > (raio * 1.42 + 14) * (raio * 1.42 + 14) || Math.abs(d) > 110) continue;
            gl.uniform3f(lo, (float) (x - 8), (float) (y - 8), (float) (z - 8));
            gl.bindVertexArray(sm.vao);
            gl.drawElements(Gl.TRIANGLES, n * 6, Gl.UINT, (recorte ? sm.solidos : 0) * 24);
        }
    }

    /** Quantas seções à vista ainda esperam a primeira malha. */
    int faltando() {
        int n = 0;
        for (int i = 0; i < total; i++) if (!visiveis[i].pronta) n++;
        return n;
    }
}
