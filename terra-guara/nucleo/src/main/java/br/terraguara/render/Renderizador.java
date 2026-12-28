package br.terraguara.render;

import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Formas;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Jogador;
import br.terraguara.entidade.Mira;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Caixas;
import br.terraguara.util.Mat;
import br.terraguara.util.Sorteio;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Junta todas as partes do desenho do mundo, na ordem certa. */
public final class Renderizador {
    /** O que desenhar neste quadro. */
    public static final class Cena {
        public Mundo mundo;
        public final Camera camera = new Camera();
        public float parcial, dt;
        /** Distância de visão em chunks. */
        public int alcance = 6;
        public Mira mira;
        public boolean verJogador, verMao = true, mostrarMira = true;
        /** Cor e força da borda da tela (dor, veneno...) e do véu por cima de tudo (sono, portal). */
        public final float[] borda = new float[4], veu = new float[4];
        public float onda;
    }

    final Gl gl;
    public final Ambiente ambiente = new Ambiente();
    public final Particulas particulas = new Particulas();
    final Pilhas pilhas = new Pilhas();
    final Terreno terreno;
    final DesenhoEntidades entidades;
    final Itens3D itens;
    final LoteMundo lote, loteBlocos;
    final Mao mao = new Mao();
    int indices;

    private Programa solido, recorte, agua, ceu, fim, sombraSolida, sombraRecorte;
    Programa soltoSolido, soltoRecorte, racha, modelo, loteP;
    private int vazio, nuvens, icones;
    private int larg = 1, alt = 1, fbo, fboCor, fboProf, fl, fa;
    private int mapaFbo, mapaTex;
    private static final int MAPA = 1536;
    private final float[] sombraVP = Mat.nova(), tmpA = Mat.nova(), tmpB = Mat.nova(), matriz = Mat.nova();
    private final Caixas caixas = new Caixas();

    // Ajustes de qualidade
    public boolean sombrasDoSol, nuvensLigadas = true;
    public float escala = 1;
    boolean sombraRedonda = true;
    private boolean iniciado;
    private final java.util.ArrayList<double[]> raios = new java.util.ArrayList<>();

    public Renderizador(Gl gl, int threads) {
        this.gl = gl;
        terreno = new Terreno(gl, threads);
        entidades = new DesenhoEntidades(this);
        itens = new Itens3D(gl);
        lote = new LoteMundo(gl);
        loteBlocos = new LoteMundo(gl);
    }

    /** Pinta as texturas sem usar a placa de vídeo; pode rodar em outra thread durante a abertura. */
    public static void adiantar() {
        Pilhas.adiantar();
    }

    // ------------------------------------------------------------------ recursos

    /** Cria tudo na placa de vídeo. Volta a ser chamado se o contexto for perdido. */
    public void iniciar() {
        terreno.iniciar();
        indices = terreno.indices;
        entidades.esquecer();
        itens.esquecer(indices);
        pilhas.iniciar(gl);
        lote.iniciar(indices);
        loteBlocos.iniciar(indices);
        fbo = fboCor = fboProf = fl = fa = 0;
        mapaFbo = mapaTex = 0;
        vazio = gl.genVertexArray();
        criarProgramas();
        nuvens = texturaDeNuvens();
        gl.enable(Gl.CULL_FACE);
        gl.cullFace(Gl.BACK);
        icones = itens.pintarIcones(this);
        iniciado = true;
    }

    private boolean comSombras;

    private void criarProgramas() {
        comSombras = sombrasDoSol;
        String s = comSombras ? "SOMBRAS" : "";
        solido = new Programa(gl, "solido", Sombreadores.MUNDO_V, Sombreadores.MUNDO_F, s);
        recorte = new Programa(gl, "recorte", Sombreadores.MUNDO_V, Sombreadores.MUNDO_F, s + " RECORTE");
        soltoSolido = new Programa(gl, "solto", Sombreadores.MUNDO_V, Sombreadores.MUNDO_F, "LIVRE");
        soltoRecorte = new Programa(gl, "solto_recorte", Sombreadores.MUNDO_V, Sombreadores.MUNDO_F, "LIVRE RECORTE");
        racha = new Programa(gl, "racha", Sombreadores.MUNDO_V, Sombreadores.MUNDO_F, "LIVRE RACHA");
        agua = new Programa(gl, "agua", Sombreadores.AGUA_V, Sombreadores.AGUA_F, "");
        modelo = new Programa(gl, "modelo", Sombreadores.MODELO_V, Sombreadores.MODELO_F, "");
        loteP = new Programa(gl, "lote", Sombreadores.LOTE_V, Sombreadores.LOTE_F, "");
        ceu = new Programa(gl, "ceu", Sombreadores.TELA_V, Sombreadores.CEU_F, "");
        fim = new Programa(gl, "final", Sombreadores.TELA_V, Sombreadores.FINAL_F, "");
        sombraSolida = new Programa(gl, "sombra", Sombreadores.SOMBRA_V, Sombreadores.SOMBRA_F, "");
        sombraRecorte = new Programa(gl, "sombra_recorte", Sombreadores.SOMBRA_V, Sombreadores.SOMBRA_F, "RECORTE");
        for (Programa p : new Programa[] {solido, recorte, soltoSolido, soltoRecorte, racha, modelo, loteP, sombraRecorte}) p.usar().i("uTex", 0);
        if (comSombras) for (Programa p : new Programa[] {solido, recorte}) p.usar().i("uMapa", 1);
        ceu.usar().i("uNuvens", 0);
        fim.usar().i("uImagem", 0);
    }

    /** Mapa de nuvens que se repete: cada ponto é um bloco de nuvem. */
    private int texturaDeNuvens() {
        int n = 128;
        ByteBuffer b = ByteBuffer.allocateDirect(n * n).order(ByteOrder.nativeOrder());
        for (int y = 0; y < n; y++) {
            for (int x = 0; x < n; x++) {
                float v = 0, amp = 0.55f;
                for (int o = 0, c = 8; o < 4; o++, c *= 2, amp *= 0.5f) v += onda(x, y, n, c, o) * amp;
                b.put((byte) Math.max(0, Math.min(255, (int) (v * 255))));
            }
        }
        b.flip();
        int t = gl.genTexture();
        gl.bindTexture(Gl.TEXTURE_2D, t);
        gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.R8, n, n, Gl.RED, Gl.UBYTE, b);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.NEAREST);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.NEAREST);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.REPEAT);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.REPEAT);
        return t;
    }

    private static float onda(int x, int y, int n, int cel, int canal) {
        float fx = (float) x * cel / n, fy = (float) y * cel / n;
        int x0 = (int) fx, y0 = (int) fy;
        float tx = fx - x0, ty = fy - y0;
        tx = tx * tx * (3 - 2 * tx);
        ty = ty * ty * (3 - 2 * ty);
        float a = Sorteio.posicaoReal(41, x0 % cel, canal, y0 % cel), b = Sorteio.posicaoReal(41, (x0 + 1) % cel, canal, y0 % cel);
        float c = Sorteio.posicaoReal(41, x0 % cel, canal, (y0 + 1) % cel), d = Sorteio.posicaoReal(41, (x0 + 1) % cel, canal, (y0 + 1) % cel);
        return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }

    public void redimensionar(int l, int a) {
        larg = Math.max(1, l);
        alt = Math.max(1, a);
    }

    private void prepararTela() {
        int l = Math.max(64, Math.round(larg * escala)), a = Math.max(64, Math.round(alt * escala));
        if (fbo != 0 && fl == l && fa == a) return;
        if (fbo != 0) {
            gl.deleteFramebuffer(fbo);
            gl.deleteTexture(fboCor);
            gl.deleteRenderbuffer(fboProf);
        }
        fl = l;
        fa = a;
        fbo = gl.genFramebuffer();
        fboCor = gl.genTexture();
        fboProf = gl.genRenderbuffer();
        gl.bindTexture(Gl.TEXTURE_2D, fboCor);
        gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.RGBA8, l, a, Gl.RGBA, Gl.UBYTE, null);
        int filtro = escala == 1 ? Gl.NEAREST : Gl.LINEAR;
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, filtro);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, filtro);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP);
        gl.bindRenderbuffer(Gl.RENDERBUFFER, fboProf);
        gl.renderbufferStorage(Gl.RENDERBUFFER, Gl.DEPTH_COMPONENT24, l, a);
        gl.bindFramebuffer(Gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(Gl.FRAMEBUFFER, Gl.COLOR_ATTACHMENT0, Gl.TEXTURE_2D, fboCor, 0);
        gl.framebufferRenderbuffer(Gl.FRAMEBUFFER, Gl.DEPTH_ATTACHMENT, Gl.RENDERBUFFER, fboProf);
        int estado = gl.checkFramebufferStatus(Gl.FRAMEBUFFER);
        if (estado != Gl.FRAMEBUFFER_COMPLETE) throw new IllegalStateException("Tela interna incompleta: 0x" + Integer.toHexString(estado));
    }

    private void prepararMapa() {
        if (mapaFbo != 0) return;
        mapaTex = gl.genTexture();
        gl.bindTexture(Gl.TEXTURE_2D, mapaTex);
        gl.texImage2D(Gl.TEXTURE_2D, 0, Gl.DEPTH_COMPONENT24, MAPA, MAPA, Gl.DEPTH_COMPONENT, Gl.UINT, null);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MIN_FILTER, Gl.LINEAR);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_MAG_FILTER, Gl.LINEAR);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_S, Gl.CLAMP);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_WRAP_T, Gl.CLAMP);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_COMPARE_MODE, Gl.COMPARE_REF_TO_TEXTURE);
        gl.texParameteri(Gl.TEXTURE_2D, Gl.TEXTURE_COMPARE_FUNC, Gl.LEQUAL);
        mapaFbo = gl.genFramebuffer();
        gl.bindFramebuffer(Gl.FRAMEBUFFER, mapaFbo);
        gl.framebufferTexture2D(Gl.FRAMEBUFFER, Gl.DEPTH_ATTACHMENT, Gl.TEXTURE_2D, mapaTex, 0);
        gl.drawBuffersNone();
    }

    /** Índices de quadriláteros, compartilhados com a interface. */
    public int indices() {
        return indices;
    }

    public int texturaDosIcones() {
        return icones;
    }

    /** Refaz as malhas, por exemplo depois de trocar a qualidade das folhas. */
    public void folhasCheias(boolean v, Mundo m) {
        if (terreno.folhasCheias == v) return;
        terreno.folhasCheias = v;
        if (m != null) for (var c : m.carregados) for (SecaoMalha s : c.malhas) s.suja = true;
    }

    public void limparMundo() {
        terreno.limpar();
        particulas.limpar();
        raios.clear();
    }

    public void fechar() {
        terreno.fechar();
    }

    public int faltando() {
        return terreno.faltando();
    }

    public String numeros() {
        return terreno.chamadas + " seções, " + terreno.triangulos / 1000 + " mil triângulos, " + particulas.quantas() + " partículas";
    }

    /** Raio de tempestade: fica um instante no céu. */
    public void raio(double x, double y, double z) {
        raios.add(new double[] {x, y, z, 0.28, Math.random() * 1000});
        ambiente.clarao = 1;
    }

    // ------------------------------------------------------------------ um quadro

    public void desenhar(Cena c) {
        if (!iniciado) return;
        if (comSombras != sombrasDoSol) {
            criarProgramas();
        }
        Camera cam = c.camera;
        Mundo m = c.mundo;
        float alcance = c.alcance * 16 - 6, prop = (float) larg / alt;
        cam.longe = alcance + 40;
        cam.preparar(prop);
        int bx = Mat.piso(cam.x), by = Mat.piso(cam.y), bz = Mat.piso(cam.z);
        int olho = m.id(bx, by, bz);
        boolean dentroDagua = Blocos.AGUADO[olho] && (Blocos.AGUADO[m.id(bx, by + 1, bz)] || cam.y - by < 0.84), dentroDaLava = olho == Blocos.LAVA;
        var ch = m.chunk(bx >> 4, bz >> 4);
        ambiente.calcular(m, cam, c.parcial, c.dt, alcance, dentroDagua, dentroDaLava, ch == null ? 0x2C93A3 : ch.corAgua[(bz & 15) << 4 | bx & 15]);
        sombraRedonda = !comSombras;
        terreno.triangulos = terreno.chamadas = 0;
        terreno.procurarVisiveis(m, cam, c.alcance);
        terreno.trabalhar(m, c.dt, 4);
        luzesMoveis(c);
        if (comSombras && ambiente.sol[0] + ambiente.sol[1] > 0.02f) desenharMapa(c);

        prepararTela();
        gl.bindFramebuffer(Gl.FRAMEBUFFER, fbo);
        gl.viewport(0, 0, fl, fa);
        gl.depthMask(true);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(Gl.COLOR_BUFFER_BIT | Gl.DEPTH_BUFFER_BIT);
        gl.enable(Gl.DEPTH_TEST);
        gl.depthFunc(Gl.LEQUAL);
        gl.disable(Gl.BLEND);
        gl.enable(Gl.CULL_FACE);

        for (Programa p : new Programa[] {solido, recorte, soltoSolido, soltoRecorte, racha, agua, modelo, loteP}) {
            p.usar();
            ambiente.aplicar(p);
            p.matriz("uVP", cam.vp);
        }
        gl.activeTexture(0);
        gl.bindTexture(Gl.TEXTURE_2D_ARRAY, pilhas.blocos);
        if (comSombras) {
            prepararMapa();
            gl.activeTexture(1);
            gl.bindTexture(Gl.TEXTURE_2D, mapaTex);
            gl.activeTexture(0);
            gl.bindFramebuffer(Gl.FRAMEBUFFER, fbo);
        }
        Jogador j = m.jogador;
        double pex = j == null ? 0 : j.xAntes + (j.x - j.xAntes) * c.parcial, pey = j == null ? -99 : j.yAntes + (j.y - j.yAntes) * c.parcial, pez = j == null ? 0 : j.zAntes + (j.z - j.zAntes) * c.parcial;
        for (Programa p : new Programa[] {solido, recorte}) {
            p.usar();
            p.f("uVento", ambiente.vento);
            p.f("uPe", (float) (pex - cam.x), (float) (pey - cam.y), (float) (pez - cam.z));
            if (comSombras) p.matriz("uSombraVP", sombraVP);
            if (p == recorte) gl.disable(Gl.CULL_FACE);
            terreno.desenhar(p, cam, p == solido ? Terreno.SOLIDO : Terreno.RECORTE);
        }
        gl.enable(Gl.CULL_FACE);
        entidades.desenhar(m, cam, c.parcial, ambiente.tempo, alcance, c.verJogador);
        desenharCeu(m, cam);

        // Marcas sobre os blocos: sombra redonda, contorno da mira e rachaduras.
        gl.enable(Gl.BLEND);
        gl.blendFuncSeparate(Gl.SRC_ALPHA, Gl.ONE_MINUS_SRC_ALPHA, Gl.ONE, Gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        if (j != null) quebra(m, cam, j);
        if (c.mostrarMira) contorno(m, cam, c.mira);
        lote.desenhar(loteP, pilhas.coisas);
        gl.depthMask(true);

        agua.usar();
        agua.f("uChuva", ambiente.chuva);
        gl.disable(Gl.CULL_FACE);
        terreno.desenhar(agua, cam, Terreno.AGUA);
        gl.enable(Gl.CULL_FACE);

        gl.depthMask(false);
        particulas.desenhar(this, m, cam, c.dt);
        entidades.depoisDaAgua(c.verJogador);
        if (ambiente.chuva > 0.02f && !dentroDagua && m.dimensao == Mundo.TERRA) lote.chuva(m, cam, ambiente.chuva, ambiente.tempo, nuvensLigadas ? 9 : 6);
        desenharRaios(cam, c.dt);
        loteBlocos.desenhar(loteP, pilhas.blocos);
        lote.desenhar(loteP, pilhas.coisas);
        gl.depthMask(true);
        gl.disable(Gl.BLEND);

        if (j != null && c.verMao && !c.verJogador && j.vivo() && j.dormindo == 0) {
            gl.clear(Gl.DEPTH_BUFFER_BIT);
            mao.desenhar(this, j, cam, prop, c.parcial, c.dt);
        }
        gl.invalidateDepth();

        gl.bindFramebuffer(Gl.FRAMEBUFFER, 0);
        gl.viewport(0, 0, larg, alt);
        gl.disable(Gl.DEPTH_TEST);
        gl.disable(Gl.CULL_FACE);
        gl.bindTexture(Gl.TEXTURE_2D, fboCor);
        fim.usar();
        fim.f("uBorda", c.borda[0], c.borda[1], c.borda[2], c.borda[3]);
        fim.f("uVeu", c.veu[0], c.veu[1], c.veu[2], c.veu[3]);
        fim.f("uOnda", dentroDagua || dentroDaLava ? 1 : c.onda);
        fim.f("uTempo", ambiente.tempo);
        gl.bindVertexArray(vazio);
        gl.drawArrays(Gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(0);
    }

    /** Tocha na mão, criaturas de fogo e brasas iluminam em volta sem mexer na luz dos blocos. */
    private void luzesMoveis(Cena c) {
        Jogador j = c.mundo.jogador;
        if (j != null && j.naMao() != null) {
            Item i = j.naMao().item;
            int e = i.ehBloco() ? Blocos.de(i.idBloco()).emissao : i == Itens.BALDE_LAVA ? 14 : i == Itens.BRASA ? 11 : 0;
            if (e > 3) {
                double x = j.xAntes + (j.x - j.xAntes) * c.parcial, y = j.yAntes + (j.y - j.yAntes) * c.parcial + 1.2, z = j.zAntes + (j.z - j.zAntes) * c.parcial;
                float treme = 1 + 0.03f * (float) Math.sin(ambiente.tempo * 13) + 0.02f * (float) Math.sin(ambiente.tempo * 29);
                ambiente.luzMovel(x - c.camera.x, y - c.camera.y, z - c.camera.z, e * 0.92f * treme);
            }
        }
        for (Entidade e : c.mundo.entidades) {
            if (e.removida) continue;
            float raio = e instanceof br.terraguara.entidade.Brasa ? 9 : e instanceof br.terraguara.entidade.Rojao ? 8 : e.fogo > 0 && e != j ? 8 : 0;
            if (raio > 0 && e.distancia2(c.camera.x, c.camera.y, c.camera.z) < 60 * 60) ambiente.luzMovel(e.x - c.camera.x, e.y + e.altura / 2 - c.camera.y, e.z - c.camera.z, raio);
            if (e instanceof br.terraguara.entidade.Boitata) ambiente.luzMovel(e.x - c.camera.x, e.y + 0.4 - c.camera.y, e.z - c.camera.z, 13);
        }
    }

    private void desenharCeu(Mundo m, Camera cam) {
        gl.depthFunc(Gl.LEQUAL);
        gl.depthMask(false);
        ceu.usar();
        ambiente.aplicar(ceu);
        ceu.matriz("uInversa", cam.inversa);
        ceu.f("uEstrelas", ambiente.estrelas);
        ceu.f("uCobertura", ambiente.cobertura);
        ceu.f("uArco", ambiente.arco);
        ceu.f("uEncante", ambiente.encante);
        ceu.f("uFase", ambiente.faseDaLua);
        ceu.f("uGiro", (float) ((m.tempo % Mundo.DIA) * Math.PI * 2 / Mundo.DIA));
        ceu.f("uDetalhe", nuvensLigadas && ambiente.encante < 0.5f ? 1 : 0);
        ceu.f("uCeuLuz", ambiente.ceu[0], ambiente.ceu[1], ambiente.ceu[2]);
        // As nuvens andam para oeste e ficam presas ao mundo, não à câmera.
        ceu.f("uDeriva", (float) ((cam.x * 0.0004 + ambiente.tempo * 0.0011) % 1), (float) (cam.z * 0.0004 % 1));
        gl.activeTexture(0);
        gl.bindTexture(Gl.TEXTURE_2D, nuvens);
        gl.bindVertexArray(vazio);
        gl.drawArrays(Gl.TRIANGLES, 0, 3);
        gl.depthMask(true);
    }

    private void contorno(Mundo m, Camera cam, Mira mira) {
        if (mira == null || mira.tipo != Mira.BLOCO) return;
        int e = m.estado(mira.x, mira.y, mira.z);
        if (e == 0) return;
        caixas.limpar();
        Formas.selecao(m, mira.x, mira.y, mira.z, e, caixas);
        for (int k = 0; k < caixas.total; k++) {
            int q = k * 6;
            double[] v = caixas.v;
            lote.contorno(cam, v[q], v[q + 1], v[q + 2], v[q + 3], v[q + 4], v[q + 5], 0x120C08, 0.72f);
        }
    }

    private void quebra(Mundo m, Camera cam, Jogador j) {
        if (j.quebra <= 0) return;
        int e = m.estado(j.quebraX, j.quebraY, j.quebraZ);
        if (e == 0) return;
        Mat.identidade(matriz);
        Mat.transladar(matriz, (float) (j.quebraX - cam.x), (float) (j.quebraY - cam.y), (float) (j.quebraZ - cam.z));
        gl.enable(Gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-1.5f, -4);
        itens.desenharRachadura(this, e, matriz, (int) (j.quebra * Texturas.FASES_DE_QUEBRA));
        gl.disable(Gl.POLYGON_OFFSET_FILL);
    }

    private void desenharRaios(Camera cam, float dt) {
        for (int i = raios.size() - 1; i >= 0; i--) {
            double[] r = raios.get(i);
            r[3] -= dt;
            if (r[3] <= 0) {
                raios.remove(i);
                continue;
            }
            Sorteio s = new Sorteio((long) r[4] + (long) (r[3] * 14));
            double x = r[0], y = r[1], z = r[2];
            float a = (float) Math.min(1, r[3] * 8);
            while (y < r[1] + 90) {
                double nx = x + s.normal() * 1.7, ny = y + 3 + s.real() * 4, nz = z + s.normal() * 1.7;
                lote.fita(cam, x, y, z, nx, ny, nz, 0.32f, 0xA8B8FF, a * 0.45f, 1, 1, true);
                lote.fita(cam, x, y, z, nx, ny, nz, 0.10f, 0xFFFFFF, a, 1, 1, true);
                if (s.chance(0.28f)) {
                    double gx = nx, gy = ny, gz = nz;
                    for (int k = 0; k < 4; k++) {
                        double hx = gx + s.normal() * 2.6, hy = gy - s.real() * 3, hz = gz + s.normal() * 2.6;
                        lote.fita(cam, gx, gy, gz, hx, hy, hz, 0.06f, 0xDDE4FF, a * 0.8f, 1, 1, true);
                        gx = hx;
                        gy = hy;
                        gz = hz;
                    }
                }
                x = nx;
                y = ny;
                z = nz;
            }
        }
    }

    /** Profundidade da cena vista do sol, para as sombras projetadas. */
    private void desenharMapa(Cena c) {
        prepararMapa();
        float raio = 46;
        float[] s = ambiente.dirLuz, v = tmpA;
        float rx = s[2], rz = -s[0], n = (float) Math.sqrt(rx * rx + rz * rz);
        rx /= n;
        rz /= n;
        float ux = s[1] * rz, uy = s[2] * rx - s[0] * rz, uz = -s[1] * rx;
        java.util.Arrays.fill(v, 0);
        v[0] = rx;
        v[8] = rz;
        v[1] = ux;
        v[5] = uy;
        v[9] = uz;
        v[2] = s[0];
        v[6] = s[1];
        v[10] = s[2];
        v[15] = 1;
        // Prende o mapa a uma grade fixa no mundo para as bordas não tremerem quando a câmera anda.
        double px = c.camera.x * rx + c.camera.z * rz, py = c.camera.x * ux + c.camera.y * uy + c.camera.z * uz, passo = raio * 2 / MAPA;
        v[12] = (float) (px - Math.floor(px / passo) * passo);
        v[13] = (float) (py - Math.floor(py / passo) * passo);
        Mat.ortografica(tmpB, -raio, raio, -raio, raio, -110, 110);
        Mat.multiplicar(sombraVP, tmpB, v);
        gl.bindFramebuffer(Gl.FRAMEBUFFER, mapaFbo);
        gl.viewport(0, 0, MAPA, MAPA);
        gl.depthMask(true);
        gl.enable(Gl.DEPTH_TEST);
        gl.clear(Gl.DEPTH_BUFFER_BIT);
        gl.disable(Gl.BLEND);
        gl.enable(Gl.CULL_FACE);
        gl.enable(Gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.6f, 3);
        sombraSolida.usar().matriz("uVP", sombraVP);
        terreno.desenharSombra(sombraSolida, c.mundo, c.camera, raio, s, false);
        gl.activeTexture(0);
        gl.bindTexture(Gl.TEXTURE_2D_ARRAY, pilhas.blocos);
        gl.disable(Gl.CULL_FACE);
        sombraRecorte.usar().matriz("uVP", sombraVP);
        terreno.desenharSombra(sombraRecorte, c.mundo, c.camera, raio, s, true);
        gl.enable(Gl.CULL_FACE);
        gl.disable(Gl.POLYGON_OFFSET_FILL);
    }

    /** Retrato do jogador direto na tela, num retângulo em pontos (origem embaixo à esquerda). */
    public void retrato(Jogador j, int x, int y, int l, int a, float olharGiro, float olharIncl) {
        gl.enable(Gl.SCISSOR_TEST);
        gl.scissor(x, y, l, a);
        gl.viewport(x, y, l, a);
        gl.depthMask(true);
        gl.clear(Gl.DEPTH_BUFFER_BIT);
        gl.enable(Gl.DEPTH_TEST);
        gl.enable(Gl.CULL_FACE);
        gl.disable(Gl.BLEND);
        Mat.ortografica(tmpA, -(float) l / a * 1.12f, (float) l / a * 1.12f, -1.12f, 1.12f, -5, 5);
        for (Programa p : new Programa[] {modelo, soltoSolido, soltoRecorte}) {
            p.usar();
            p.matriz("uVP", tmpA);
            p.f("uCeu", 0.78f, 0.76f, 0.72f);
            p.f("uCorSol", 0.40f, 0.38f, 0.32f);
            p.f("uLuzDir", 0.35f, 0.62f, 0.70f);
            p.f("uNevoa", 1e5f, 0.00001f, 0, 1);
            p.f("uMinima", 0.3f, 0.3f, 0.3f);
        }
        Mat.identidade(matriz);
        Mat.transladar(matriz, 0, -1.02f, 0);
        Mat.girarX(matriz, (float) Math.toRadians(6));
        Mat.girarY(matriz, (float) Math.toRadians(180 - olharGiro * 0.6f));
        Mat.escalar(matriz, 0.94f, 0.94f, 0.94f);
        entidades.retrato(j, matriz, ambiente.tempo, olharGiro * 0.5f, olharIncl);
        gl.disable(Gl.SCISSOR_TEST);
        gl.disable(Gl.DEPTH_TEST);
        gl.disable(Gl.CULL_FACE);
        gl.viewport(0, 0, larg, alt);
    }
}
