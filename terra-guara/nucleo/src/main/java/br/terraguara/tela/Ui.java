package br.terraguara.tela;

import br.terraguara.util.Mat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Dedos (ou mouse) e os componentes de toda tela. As telas são refeitas a cada quadro: chamar {@link #botao} desenha o
 * botão e já responde se ele foi tocado.
 */
public final class Ui {
    /** Um dedo na tela, ou um botão do mouse. */
    public static final class Dedo {
        public final int id;
        public float x, y, x0, y0, dx, dy;
        /** Há quanto tempo está na tela, em segundos. */
        public float tempo;
        public boolean comecou = true, acabou, cancelado;
        /** Já se afastou do lugar onde tocou. */
        public boolean andou;
        /** 0 dedo ou botão esquerdo, 1 direito, 2 meio. */
        public int botao;
        /** Quem ficou com este toque. */
        public Object dono;
        /** Hora em que encostou, em nanossegundos. */
        public final long desde = agora;

        Dedo(int id, int botao, float x, float y) {
            this.id = id;
            this.botao = botao;
            this.x = x0 = x;
            this.y = y0 = y;
        }
    }

    public final Pincel p;
    public final List<Dedo> dedos = new ArrayList<>();
    /** Posição do mouse, ou fora da tela quando só há dedos. */
    public float mx = -999, my = -999;
    public float rolagem;
    /** Margens seguras (furo da câmera, cantos arredondados), em unidades. */
    public float mEsq, mCima, mDir, mBaixo;
    public float dt;
    public float tempo;
    /** Tela de toque: esconde o que só faz sentido com mouse e teclado. */
    public boolean toque;
    /** Avisa que algo foi tocado, para o som de clique. */
    public Runnable clique = () -> {};
    public Runnable vibra = () -> {};
    private final Map<Object, float[]> listas = new HashMap<>();
    private String dica;
    private float dicaX, dicaY;
    /** Uma janela por cima bloqueia os toques das que ficam embaixo. */
    public boolean bloqueada;

    public Ui(Pincel p) {
        this.p = p;
    }

    // ------------------------------------------------------------------ entrada

    /** Hora do toque que está sendo entregue. Vem de quando o dedo encostou, e não do quadro, para um engasgo não virar toque longo. */
    private static long agora = System.nanoTime();

    public static void hora(long nanos) {
        agora = nanos;
    }

    public void desceu(int id, int botao, float x, float y) {
        for (Dedo d : dedos) if (d.id == id && !d.acabou) d.acabou = d.cancelado = true;
        dedos.add(new Dedo(id, botao, x, y));
    }

    public void moveu(int id, float x, float y) {
        for (Dedo d : dedos) {
            if (d.id != id || d.acabou) continue;
            d.dx += x - d.x;
            d.dy += y - d.y;
            d.x = x;
            d.y = y;
            if (Math.abs(x - d.x0) + Math.abs(y - d.y0) > 7) d.andou = true;
        }
    }

    public void subiu(int id, boolean cancelado) {
        for (Dedo d : dedos) {
            if (d.id != id || d.acabou) continue;
            d.acabou = true;
            d.cancelado = cancelado;
            d.tempo = (agora - d.desde) * 1e-9f;
        }
    }

    /** Verdadeiro se algum dedo saiu da tela neste quadro. */
    public boolean alguemSaiu() {
        for (Dedo d : dedos) if (d.acabou) return true;
        return false;
    }

    /** Depois de entregar os toques: atualiza há quanto tempo cada dedo está na tela. */
    public void contarTempo(long nanos) {
        for (Dedo d : dedos) if (!d.acabou) d.tempo = (nanos - d.desde) * 1e-9f;
    }

    public void soltarTudo() {
        dedos.clear();
    }

    public void comecarQuadro(float dt) {
        this.dt = dt;
        tempo += dt;
        dica = null;
        bloqueada = false;
    }

    public void fimDoQuadro() {
        if (dica != null) desenharDica();
        dedos.removeIf(d -> d.acabou);
        for (Dedo d : dedos) {
            d.comecou = false;
            d.dx = d.dy = 0;
        }
        rolagem = 0;
    }

    public static boolean dentro(float px, float py, float x, float y, float l, float a) {
        return px >= x && py >= y && px < x + l && py < y + a;
    }

    public boolean sobre(float x, float y, float l, float a) {
        return !toque && !bloqueada && dentro(mx, my, x, y, l, a);
    }

    /** Dedo que está com este dono, ou que acabou de descer aqui dentro e passa a ser dele. */
    public Dedo pegar(Object dono, float x, float y, float l, float a) {
        if (bloqueada) return null;
        for (Dedo d : dedos) {
            if (d.dono == dono || d.dono != null && d.dono.equals(dono)) return d;
            if (d.dono == null && d.comecou && dentro(d.x, d.y, x, y, l, a) && dentroDaLista(d)) {
                d.dono = dono;
                return d;
            }
        }
        return null;
    }

    private boolean dentroDaLista(Dedo d) {
        return !naLista || dentro(d.x, d.y, lx, ly, ll, la);
    }

    // ------------------------------------------------------------------ componentes

    public static final int NORMAL = 0, FORTE = 1, PERIGO = 2, DISCRETO = 3;

    public boolean botao(String texto, float x, float y, float l, float a) {
        return botao(texto, x, y, l, a, NORMAL, true);
    }

    public boolean botao(String texto, float x, float y, float l, float a, int estilo, boolean ativo) {
        return botao(texto, (char) 0, x, y, l, a, estilo, ativo);
    }

    private String legenda;

    /** Botão com uma linha miúda embaixo do texto. */
    public boolean botaoLegenda(String texto, String embaixo, float x, float y, float l, float a, int estilo) {
        legenda = embaixo;
        boolean tocado = botao(texto, (char) 0, x, y, l, a, estilo, true);
        legenda = null;
        return tocado;
    }

    /** Botão com texto e, se quiser, um ícone à esquerda. Devolve verdadeiro quando é tocado. */
    public boolean botao(String texto, char icone, float x, float y, float l, float a, int estilo, boolean ativo) {
        String dono = "b" + texto + icone + Math.round(x) + ":" + Math.round(y - deslocamento());
        Dedo d = ativo ? pegar(dono, x, y, l, a) : null;
        boolean em = d != null && dentro(d.x, d.y, x, y, l, a), sobre = ativo && sobre(x, y, l, a);
        int fundo = estilo == FORTE ? Pincel.IPE : estilo == PERIGO ? Pincel.URUCUM : estilo == DISCRETO ? Pincel.comAlfa(Pincel.PAPEL, 0.0f) : Pincel.PAPEL;
        int letra = estilo == PERIGO ? Pincel.PAPEL : Pincel.TINTA;
        if (em || sobre) fundo = estilo == DISCRETO ? Pincel.comAlfa(Pincel.PAPEL3, 0.6f) : Pincel.entre(fundo, em ? 0xFF8A6A3A : 0xFFFFFFFF, em ? 0.30f : 0.35f);
        float antes = p.alfa, desce = em ? 1 : 0;
        if (!ativo) p.alfa *= 0.42f;
        if (estilo != DISCRETO && !em) p.papel(x + 1, y + 2.2f, l, a, 5, Pincel.comAlfa(Pincel.TINTA, 0.45f), 0, 0);
        p.papel(x, y + desce, l, a, 5, fundo, estilo == DISCRETO ? Pincel.comAlfa(Pincel.TINTA, 0.0f) : Pincel.TINTA, 1.5f);
        float tam = Math.min(15, a * 0.46f), w = Pincel.largura(texto, tam), ic = icone == 0 ? 0 : tam * 1.35f, vao = icone == 0 || texto.isEmpty() ? 0 : 6;
        if (w + ic + vao > l - 10) {
            tam *= Math.max(0.6f, (l - 10) / (w + ic + vao));
            texto = Pincel.caber(texto, tam, l - 8 - ic - vao);
            w = Pincel.largura(texto, tam);
        }
        float x0 = x + (l - w - ic - vao) / 2;
        if (icone != 0) p.icone(icone, x0 + ic / 2, y + a / 2 + desce, ic, letra);
        p.texto(texto, x0 + ic + vao, y + a * (legenda == null ? 0.5f : 0.34f) - tam * 0.35f + desce, tam, letra);
        if (legenda != null) p.centro(Pincel.caber(legenda, 10, l - 24), x + l / 2, y + a * 0.75f + desce, 10, Pincel.entre(letra, fundo, 0.25f));
        p.alfa = antes;
        return tocou(d, em);
    }

    /** Botão só com ícone. */
    public boolean botaoIcone(char icone, float x, float y, float t, int estilo, boolean ativo) {
        return botao("", icone, x, y, t, t, estilo, ativo);
    }

    private boolean tocou(Dedo d, boolean em) {
        if (d == null || !d.acabou || d.cancelado || !em) return false;
        clique.run();
        return true;
    }

    /** Área sensível sem desenho nenhum. */
    public boolean area(Object dono, float x, float y, float l, float a) {
        Dedo d = pegar(dono, x, y, l, a);
        return tocou(d, d != null && dentro(d.x, d.y, x, y, l, a));
    }

    /** Chave de ligar e desligar; devolve o novo valor. */
    public boolean chave(String texto, boolean v, float x, float y, float l, float a) {
        float w = 44, h = 22, bx = x + l - w, by = y + (a - h) / 2;
        p.texto(Pincel.caber(texto, 13, l - w - 8), x, y + a / 2 - 13 * 0.35f, 13, Pincel.TINTA);
        String dono = "c" + texto;
        Dedo d = pegar(dono, x, y, l, a);
        p.papel(bx, by, w, h, 11, v ? Pincel.MATA : Pincel.PAPEL3, Pincel.TINTA, 1.5f);
        p.circulo(v ? bx + w - 11 : bx + 11, by + h / 2, 8, Pincel.PAPEL, Pincel.TINTA, 1.4f);
        return tocou(d, d != null && dentro(d.x, d.y, x, y, l, a)) != v;
    }

    /** Barra de arrastar de 0 a 1; devolve o novo valor. */
    public float barra(String texto, String valor, float v, float x, float y, float l, float a) {
        float w = l * 0.48f, bx = x + l - w, meio = y + a / 2;
        p.texto(Pincel.caber(texto, 13, l - w - 60), x, meio - 13 * 0.35f, 13, Pincel.TINTA);
        p.direita(valor, bx - 10, meio - 12 * 0.35f, 12, 0xFF6B5A44);
        Dedo d = pegar("s" + texto, bx - 8, y, w + 16, a);
        v = Mat.limitar(v, 0, 1);
        if (d != null) v = Mat.limitar((d.x - bx - 9) / (w - 18), 0, 1);
        p.papel(bx, meio - 4, w, 8, 4, Pincel.PAPEL3, Pincel.TINTA, 1.3f);
        if (v > 0.01f) p.papel(bx, meio - 4, 9 + (w - 18) * v, 8, 4, Pincel.IPE, Pincel.TINTA, 1.3f);
        p.circulo(bx + 9 + (w - 18) * v, meio, 9, Pincel.PAPEL, Pincel.TINTA, 1.5f);
        return v;
    }

    /** Linha com uma escolha entre várias; tocar passa para a próxima. */
    public int escolha(String texto, String[] nomes, int v, float x, float y, float l, float a) {
        float w = Math.min(l * 0.48f, 170), bx = x + l - w, meio = y + a / 2;
        p.texto(Pincel.caber(texto, 13, l - w - 8), x, meio - 13 * 0.35f, 13, Pincel.TINTA);
        if (botao(nomes[v], bx, y + 3, w, a - 6)) return (v + 1) % nomes.length;
        return v;
    }

    // ------------------------------------------------------------------ listas que rolam

    private boolean naLista;
    private float lx, ly, ll, la, lConteudo;
    private Object lDono;

    private float deslocamento() {
        return naLista ? -listas.get(lDono)[0] : 0;
    }

    /** Começa uma área que rola e devolve o y onde o conteúdo começa. */
    public float comecarLista(Object dono, float x, float y, float l, float a, float conteudo) {
        float[] s = listas.computeIfAbsent(dono, k -> new float[4]);
        float max = Math.max(0, conteudo - a);
        if (!bloqueada) {
            for (Dedo d : dedos) {
                if (!dentro(d.x0, d.y0, x, y, l, a)) continue;
                if (d.dono == dono || d.andou && Math.abs(d.y - d.y0) > Math.abs(d.x - d.x0) && max > 0 && !(d.dono instanceof Vagas.Arrasto) && !String.valueOf(d.dono).startsWith("s")) {
                    d.dono = dono;
                    s[0] -= d.dy;
                    if (dt > 0) s[1] = s[1] * 0.5f + -d.dy / dt * 0.5f;
                    if (d.acabou && d.tempo > 0) s[2] = 1;
                }
            }
            if (rolagem != 0 && dentro(mx, my, x, y, l, a)) {
                s[0] -= rolagem * 44;
                rolagem = 0;
            }
        }
        if (s[2] > 0) {
            s[0] += s[1] * dt;
            s[1] *= (float) Math.pow(0.04, dt);
            if (Math.abs(s[1]) < 8) s[2] = 0;
        }
        for (Dedo d : dedos) if (d.comecou && dentro(d.x, d.y, x, y, l, a)) s[1] = s[2] = 0;
        s[0] = Mat.limitar(s[0], 0, max);
        naLista = true;
        lDono = dono;
        lx = x;
        ly = y;
        ll = l;
        la = a;
        lConteudo = conteudo;
        p.recortar(x, y, l, a);
        return y - s[0];
    }

    public void fimDaLista() {
        p.fimDoRecorte();
        float s = listas.get(lDono)[0];
        if (lConteudo > la + 1) {
            float h = Math.max(18, la * la / lConteudo), y = ly + (la - h) * (s / (lConteudo - la));
            p.liso(lx + ll - 3.5f, y, 3, h, 1.5f, Pincel.comAlfa(Pincel.TINTA, 0.55f), 0, 0);
        }
        naLista = false;
    }

    /** Verdadeiro se uma linha da lista aparece na tela, para pular as outras. */
    public boolean aparece(float y, float a) {
        return !naLista || y + a > ly && y < ly + la;
    }

    public void voltarAoTopo(Object dono) {
        listas.remove(dono);
    }

    // ------------------------------------------------------------------ painéis e dicas

    /** Escurece o mundo atrás da janela. */
    public void veu(float forca) {
        p.caixa(0, 0, p.larg, p.alt, Pincel.comAlfa(0xFF140E0A, forca));
    }

    public void painel(float x, float y, float l, float a) {
        p.papel(x + 2, y + 4, l, a, 9, Pincel.comAlfa(Pincel.TINTA, 0.5f), 0, 0);
        p.papel(x, y, l, a, 9, Pincel.PAPEL, Pincel.TINTA, 2.2f);
        p.papel(x + 4.5f, y + 4.5f, l - 9, a - 9, 6, Pincel.NADA, Pincel.comAlfa(Pincel.TINTA, 0.55f), 0.9f);
    }

    public void dica(String texto, float x, float y) {
        dica = texto;
        dicaX = x;
        dicaY = y;
    }

    private void desenharDica() {
        List<String> ls = new ArrayList<>();
        float w = 0;
        boolean primeira = true;
        for (String s : dica.split("\n")) {
            for (String l : Pincel.linhas(s, primeira ? 13 : 11, 210)) {
                ls.add(l);
                w = Math.max(w, Pincel.largura(l, primeira ? 13 : 11));
            }
            primeira = false;
        }
        float h = ls.size() * 15 + 9, x = Mat.limitar(dicaX, 4, Math.max(4, p.larg - w - 20)), y = Mat.limitar(dicaY, 4, Math.max(4, p.alt - h - 4));
        p.papel(x, y, w + 16, h, 5, 0xF51E1A17, Pincel.PAPEL, 1.2f);
        for (int i = 0; i < ls.size(); i++) p.texto(ls.get(i), x + 8, y + 7 + i * 15, i == 0 ? 13 : 11, i == 0 ? Pincel.PAPEL : 0xFFD9C79C);
    }
}
