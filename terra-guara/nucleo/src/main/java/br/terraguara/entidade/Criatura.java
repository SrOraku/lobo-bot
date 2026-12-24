package br.terraguara.entidade;

import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import br.terraguara.util.Sorteio;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Base das criaturas com vontade própria: rota, medo, namoro, filhotes e quedas. */
public abstract class Criatura extends Vivo {
    public final String tipo;
    public boolean hostil;
    public Vivo alvo;
    protected int recarga, medo;
    protected Entidade ameaca;
    protected final Sorteio sorteio;

    private int[] rota;
    private int passoRota, esperaRota, preso;
    protected double destinoX, destinoY, destinoZ;
    protected boolean indo;
    protected float pressa = 0.5f;

    /** Ticks até um filhote virar adulto (0 = adulto) e ticks de namoro restantes. */
    public int filhote, namoro, esperaNamoro;
    private int esperaVoz = 100;

    protected Criatura(Mundo mundo, String tipo) {
        super(mundo);
        this.tipo = tipo;
        sorteio = mundo.sorteio;
    }

    protected void vidaCheia(float pontos) {
        vida = vidaMax = pontos;
    }

    public float escala() {
        return filhote > 0 ? 0.55f : 1f;
    }

    @Override
    public String nomeSalvo() {
        return tipo;
    }

    @Override
    public boolean persistente() {
        return !hostil;
    }

    // ------------------------------------------------------------------ rotina

    @Override
    protected final void pensar() {
        frente = lado = 0;
        pulando = false;
        if (recarga > 0) recarga--;
        if (esperaNamoro > 0) esperaNamoro--;
        if (filhote > 0) filhote--;
        if (--esperaVoz <= 0) {
            esperaVoz = 160 + sorteio.ate(300);
            String v = voz();
            if (v != null) mundo.eventos.som(v, x, y, z, 0.7f, (filhote > 0 ? 1.4f : 1f) * (0.92f + sorteio.real() * 0.16f));
        }
        if (hostil && mundo.jogador != null && sumirDeLonge()) return;
        if (alvo != null && (!alvo.vivo() || alvo.mundo != mundo || distancia2(alvo) > 40 * 40)) alvo = null;
        if (passageiro != null) {
            conduzido();
            return;
        }
        if (medo > 0) {
            medo--;
            fugir();
        } else if (namoro > 0) {
            namorar();
        } else {
            decidir();
        }
        if (naAgua && !voa && !respiraNaAgua()) pulando = true;
    }

    protected abstract void decidir();

    /** Comportamento enquanto alguém está montado. */
    protected void conduzido() {}

    protected String voz() {
        return null;
    }

    private boolean sumirDeLonge() {
        double d = distancia2(mundo.jogador);
        if (d > 110 * 110 || d > 56 * 56 && sorteio.ate(500) == 0) {
            if (persistente()) return false;
            removida = true;
            return true;
        }
        return false;
    }

    // ------------------------------------------------------------------ deslocamento

    protected void irPara(double px, double py, double pz, float rapidez) {
        destinoX = px;
        destinoY = py;
        destinoZ = pz;
        pressa = rapidez;
        if (!indo || esperaRota <= 0) {
            indo = true;
            esperaRota = 12 + sorteio.ate(14);
            rota = Caminho.procurar(mundo, Mat.piso(x), Mat.piso(y + 0.3), Mat.piso(z), Mat.piso(px), Mat.piso(py + 0.3), Mat.piso(pz), 260,
                    altura > 2.1f ? 3 : altura > 1.05f ? 2 : 1);
            passoRota = 0;
        }
    }

    protected void parar() {
        indo = false;
        rota = null;
        frente = 0;
    }

    /** Segue a rota calculada; chamado uma vez por tick por quem anda no chão. */
    protected void andar() {
        if (esperaRota > 0) esperaRota--;
        if (!indo) return;
        if (rota == null || passoRota * 3 >= rota.length) {
            double d2 = (destinoX - x) * (destinoX - x) + (destinoZ - z) * (destinoZ - z);
            if (rota == null || d2 < 1.2) {
                parar();
                return;
            }
            rumo(destinoX, destinoZ, pressa);
            if (esperaRota <= 0) parar();
            return;
        }
        double tx = rota[passoRota * 3] + 0.5, ty = rota[passoRota * 3 + 1], tz = rota[passoRota * 3 + 2] + 0.5;
        double dx = tx - x, dz = tz - z;
        double chega = Math.max(0.35, largura * 0.45);
        if (dx * dx + dz * dz < chega * chega && Math.abs(ty - y) < 1.4) {
            passoRota++;
            preso = 0;
            return;
        }
        rumo(tx, tz, pressa);
        if (noChao && (ty > y + degrau && dx * dx + dz * dz < 2.2 || bateuParede && ty >= y)) pulando = true;
        if (++preso > 50) {
            preso = 0;
            parar();
        }
    }

    protected void rumo(double px, double pz, float rapidez) {
        float quer = (float) Math.toDegrees(Math.atan2(px - x, -(pz - z)));
        giro += Mat.limitar(Mat.anguloCurto(quer - giro), -28, 28);
        frente = rapidez * Mat.limitar(1.4f - Math.abs(Mat.anguloCurto(quer - giro)) / 90f, 0.1f, 1f);
        inclina *= 0.8f;
    }

    protected void vagar(int chance, int raio) {
        if (indo) {
            andar();
            return;
        }
        if (sorteio.ate(chance) == 0) {
            int px = Mat.piso(x) + sorteio.entre(-raio, raio), pz = Mat.piso(z) + sorteio.entre(-raio, raio), py = Mat.piso(y);
            for (int i = 3; i >= -4; i--) {
                if (!mundo.cabeEmPe(px, py + i, pz)) continue;
                irPara(px + 0.5, py + i, pz + 0.5, 0.45f);
                return;
            }
        } else if (sorteio.ate(70) == 0) {
            olharLivre = giro + sorteio.normal() * 50;
        }
        giro += Mat.limitar(Mat.anguloCurto(olharLivre - giro), -4, 4);
        inclina *= 0.9f;
    }

    private float olharLivre;

    private void fugir() {
        if (ameaca != null && !indo) {
            double dx = x - ameaca.x, dz = z - ameaca.z, d = Math.max(0.5, Math.sqrt(dx * dx + dz * dz));
            irPara(x + dx / d * 9 + sorteio.normal() * 3, y, z + dz / d * 9 + sorteio.normal() * 3, 1f);
        }
        pressa = 1f;
        andar();
        if (!indo && noChao && bateuParede) pulando = true;
    }

    protected void assustar(Entidade quem, int ticks) {
        ameaca = quem;
        medo = ticks;
        parar();
    }

    protected Jogador jogadorPerto(double raio) {
        Jogador j = mundo.jogador;
        return j != null && j.vivo() && distancia2(j) < raio * raio ? j : null;
    }

    protected boolean enxerga(Entidade e) {
        double dx = e.x - x, dy = e.olhos() - olhos(), dz = e.z - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        int n = (int) (d * 2) + 1;
        for (int i = 1; i < n; i++) {
            double t = (double) i / n;
            if (mundo.opaco(Mat.piso(x + dx * t), Mat.piso(olhos() + dy * t), Mat.piso(z + dz * t))) return false;
        }
        return true;
    }

    // ------------------------------------------------------------------ namoro e filhotes

    protected Item comidaPreferida() {
        return null;
    }

    /** Alimenta a criatura: cura, acelera filhotes ou prepara para o namoro. */
    protected boolean alimentar(Jogador j) {
        Pilha p = j.naMao();
        if (p == null || p.item != comidaPreferida()) return false;
        if (filhote > 0) filhote = Math.max(1, filhote - 2400);
        else if (vida < vidaMax) curar(6);
        else if (esperaNamoro == 0 && namoro == 0) namoro = 600;
        else return false;
        j.gastarNaMao(1);
        coracoes(6);
        mundo.eventos.som("comer", x, y, z, 0.8f, 1.2f);
        return true;
    }

    protected void coracoes(int n) {
        for (int i = 0; i < n; i++) {
            mundo.eventos.particula(Eventos.Particula.CORACAO, x + sorteio.normal() * largura * 0.5, y + altura + sorteio.real() * 0.4,
                    z + sorteio.normal() * largura * 0.5, 0, 0.04, 0);
        }
    }

    private void namorar() {
        namoro--;
        if (idade % 14 == 0) coracoes(1);
        Criatura par = null;
        double perto = 100;
        for (Entidade e : mundo.entidades) {
            if (e == this || !(e instanceof Criatura c) || !c.tipo.equals(tipo) || c.namoro <= 0 || c.filhote > 0) continue;
            double d = distancia2(c);
            if (d < perto) {
                perto = d;
                par = c;
            }
        }
        if (par == null) {
            vagar(60, 5);
            return;
        }
        irPara(par.x, par.y, par.z, 0.6f);
        andar();
        if (perto > 2.4) return;
        namoro = par.namoro = 0;
        esperaNamoro = par.esperaNamoro = 6000;
        Criatura f = Fabrica.criar(tipo, mundo);
        f.filhote = 12000;
        f.posicionar((x + par.x) / 2, y, (z + par.z) / 2);
        herdar(f);
        mundo.entrar(f);
        coracoes(8);
    }

    protected void herdar(Criatura filho) {}

    // ------------------------------------------------------------------ dano e morte

    @Override
    protected void aoSofrer(Entidade autor) {
        String v = vozDeDor();
        if (v != null) mundo.eventos.som(v, x, y, z, 0.9f, (filhote > 0 ? 1.4f : 1f) * (0.95f + sorteio.real() * 0.15f));
        if (!hostil && autor != null) assustar(autor, 120);
        else if (hostil && autor instanceof Vivo a && a != this) alvo = a;
    }

    protected String vozDeDor() {
        return "dor_bicho";
    }

    @Override
    protected void aoMorrer(Entidade autor) {
        if (filhote == 0) soltar(autor instanceof Jogador || autor instanceof Guara);
        if (autor instanceof Jogador j) j.aoDerrotar(this);
    }

    protected void soltar(boolean porJogador) {}

    protected void cair(Item item, int de, int ate) {
        int n = sorteio.entre(de, ate);
        if (n > 0) mundo.soltarItem(x, y + altura * 0.4, z, new Pilha(item, n));
    }

    protected void cair(String chave, int de, int ate) {
        cair(Itens.porChave(chave), de, ate);
    }

    /** Golpe corpo a corpo no alvo, se estiver perto o bastante. */
    protected boolean morder(Vivo quem, float dano, double alcance, int espera) {
        if (recarga > 0 || !encosta(quem, alcance)) return false;
        recarga = espera;
        golpe = 0.01f;
        float d = dano;
        if (quem instanceof Jogador) d *= new float[] {0, 0.6f, 1f, 1.45f}[mundo.dificuldade];
        return quem.ferir(d, this);
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        s.writeInt(filhote);
        s.writeInt(esperaNamoro);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        filhote = e.readInt();
        esperaNamoro = e.readInt();
    }
}
