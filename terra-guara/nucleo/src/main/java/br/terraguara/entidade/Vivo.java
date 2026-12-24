package br.terraguara.entidade;

import br.terraguara.bloco.Forma;
import br.terraguara.item.Efeito;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Entidade com vida: sente dor, cai, se afoga, queima, anda e nada. */
public abstract class Vivo extends Entidade {
    public float vida = 20, vidaMax = 20;
    /** Ticks de proteção depois de um golpe, e ticks do clarão vermelho. */
    public int imune, dor;
    /** Conta os ticks desde a morte (0 = vivo). */
    public int morrendo;
    public int ar = 300;
    public static final int AR_MAX = 300;

    /** Intenção de movimento neste tick: frente (+) e direita (+), de -1 a 1. */
    public float frente, lado;
    public boolean pulando;
    /** Velocidade de caminhada em blocos por tick. */
    public float velocidade = 0.21f;
    public boolean voa;

    /** Animação das pernas. */
    public float passada, passadaAntes, ritmo, ritmoAntes;
    /** Giro do corpo, que acompanha a cabeça com atraso. */
    public float giroCorpo, giroCorpoAntes;
    /** Animação de golpe, de 0 a 1. */
    public float golpe, golpeAntes;
    public final int[] efeitos = new int[Efeito.values().length];
    protected float distanciaPasso;

    protected Vivo(Mundo mundo) {
        super(mundo);
        degrau = 0.6f;
    }

    public boolean vivo() {
        return morrendo == 0 && !removida;
    }

    public boolean tem(Efeito e) {
        return efeitos[e.ordinal()] > 0;
    }

    public void aplicar(Efeito e, int ticks) {
        efeitos[e.ordinal()] = Math.max(efeitos[e.ordinal()], ticks);
    }

    @Override
    protected void tick() {
        passadaAntes = passada;
        ritmoAntes = ritmo;
        giroCorpoAntes = giroCorpo;
        golpeAntes = golpe;
        if (golpe > 0) golpe = golpe >= 1 ? 0 : Math.min(1, golpe + 0.17f);
        if (imune > 0) imune--;
        if (dor > 0) dor--;
        if (morrendo > 0) {
            morrendo++;
            frente = lado = 0;
            pulando = false;
            fisica();
            if (morrendo > 22) aoSumir();
            return;
        }
        ambiente();
        pensar();
        if (montaria == null) fisica();
        else acompanhar();
        animar();
    }

    /** Decide o que fazer neste tick (IA ou controles). */
    protected abstract void pensar();

    protected void aoSumir() {
        removida = true;
        for (int i = 0; i < 14; i++) {
            mundo.eventos.particula(Eventos.Particula.FUMACA, x + mundo.sorteio.normal() * largura * 0.4, y + mundo.sorteio.real() * altura,
                    z + mundo.sorteio.normal() * largura * 0.4, 0, 0.03, 0);
        }
    }

    private void ambiente() {
        for (int i = 0; i < efeitos.length; i++) if (efeitos[i] > 0) efeitos[i]--;
        if (tem(Efeito.CURA) && idade % 10 == 0) curar(1);
        if (aguaEm(x, olhos(), z) && !respiraNaAgua() && !tem(Efeito.BOTO)) {
            if (--ar <= -20) {
                ar = 0;
                imune = 0;
                ferir(2, null);
                for (int i = 0; i < 6; i++) mundo.eventos.particula(Eventos.Particula.BOLHA, x, olhos(), z, 0, 0.05, 0);
            }
        } else {
            ar = Math.min(AR_MAX, ar + 6);
        }
        if (naLava && !imuneAoFogo()) {
            fogo = Math.max(fogo, 200);
            ferir(4, null);
        }
        if (fogo > 0) {
            fogo--;
            if (mundo.choveEm(Mat.piso(x), Mat.piso(y + altura), Mat.piso(z))) fogo = Math.max(0, fogo - 6);
            if (!imuneAoFogo() && fogo % 20 == 10) ferir(1, null);
            if (idade % 3 == 0) {
                mundo.eventos.particula(Eventos.Particula.FOGO, x + mundo.sorteio.normal() * largura * 0.35, y + mundo.sorteio.real() * altura,
                        z + mundo.sorteio.normal() * largura * 0.35, 0, 0.03, 0);
            }
        }
        if (idade % 10 == 0 && tocaBloco(Forma.CACTO, 0.02)) ferir(1, null);
        if (!atravessa && mundo.opaco(Mat.piso(x), Mat.piso(olhos()), Mat.piso(z)) && idade % 20 == 0) ferir(1, null);
    }

    protected boolean respiraNaAgua() {
        return false;
    }

    protected boolean imuneAoFogo() {
        return false;
    }

    protected float gravidade() {
        float g = mundo.dimensao == Mundo.ENCANTE ? 0.044f : 0.08f;
        return tem(Efeito.PLUMA) && vy < 0 ? g * 0.18f : g;
    }

    protected float forcaDoPulo() {
        return 0.42f;
    }

    /** Transforma a intenção de movimento em velocidade e desloca a entidade. */
    protected void fisica() {
        float vel = velocidade * (tem(Efeito.VENTO) ? 1.35f : 1f);
        double r = Math.toRadians(giro), s = Math.sin(r), c = Math.cos(r);
        double n = Math.max(1, Math.sqrt(frente * frente + lado * lado));
        double dx = (s * frente + c * lado) / n, dz = (-c * frente + s * lado) / n;
        if (voa) {
            vx = (vx + dx * vel * 0.12) * 0.9;
            vz = (vz + dz * vel * 0.12) * 0.9;
            vy *= 0.88;
            mover(vx, vy, vz);
            queda = 0;
            return;
        }
        if (naAgua || naLava) {
            double empurra = naLava ? 0.012 : nadando();
            vx += dx * empurra;
            vz += dz * empurra;
            if (naAgua) correnteza();
            mover(vx, vy, vz);
            double f = naLava ? 0.5 : 0.82;
            vx *= f;
            vz *= f;
            vy = vy * 0.8 - (naLava ? 0.02 : 0.018);
            if (pulando) vy += 0.045;
            if (bateuParede && pulando && cabe(x + dx * 0.4, y + 0.7, z + dz * 0.4)) vy = 0.32;
            return;
        }
        boolean escada = emEscada();
        if (noChao) {
            vx += dx * vel * 0.46;
            vz += dz * vel * 0.46;
            if (pulando) {
                vy = forcaDoPulo();
                aoPular(dx, dz);
            }
        } else {
            double noAr = Math.max(0.02, vel * 0.095);
            vx += dx * noAr;
            vz += dz * noAr;
        }
        if (escada) {
            vx = Mat.limitar((float) vx, -0.15f, 0.15f);
            vz = Mat.limitar((float) vz, -0.15f, 0.15f);
            vy = Math.max(vy, descerEscada() ? -0.15 : -0.0);
            queda = 0;
        }
        boolean chao = noChao;
        mover(vx, vy, vz);
        if (escada && (bateuParede || pulando)) vy = 0.17;
        vy = (vy - gravidade()) * 0.98;
        double atrito = chao ? 0.54 : 0.91;
        vx *= atrito;
        vz *= atrito;
        if (Math.abs(vx) < 0.002) vx = 0;
        if (Math.abs(vz) < 0.002) vz = 0;
    }

    protected double nadando() {
        return 0.021;
    }

    protected boolean descerEscada() {
        return true;
    }

    protected void aoPular(double dx, double dz) {}

    private static final double[] FLUXO = new double[2];

    private void correnteza() {
        int bx = Mat.piso(x), by = Mat.piso(y + 0.2), bz = Mat.piso(z);
        mundo.correnteza(bx, by, bz, FLUXO);
        vx += FLUXO[0] * 0.014;
        vz += FLUXO[1] * 0.014;
    }

    private void animar() {
        double dx = x - xAntes, dz = z - zAntes, d = Math.sqrt(dx * dx + dz * dz);
        ritmo += (Math.min(1, (float) d * 5f) - ritmo) * 0.35f;
        passada += (float) d * 3.1f;
        if (d > 0.02) {
            float rumo = (float) Math.toDegrees(Math.atan2(dx, -dz)), dif = Mat.anguloCurto(rumo - giroCorpo);
            if (Math.abs(Mat.anguloCurto(rumo - giro)) > 100) dif = Mat.anguloCurto(rumo + 180 - giroCorpo);
            giroCorpo += dif * 0.3f;
        }
        float torto = Mat.anguloCurto(giro - giroCorpo);
        if (Math.abs(torto) > 55) giroCorpo += torto - Math.signum(torto) * 55;
        if (noChao && montaria == null) {
            distanciaPasso += (float) d;
            if (distanciaPasso > passoSonoro()) {
                distanciaPasso = 0;
                somDePasso();
            }
        }
    }

    protected float passoSonoro() {
        return 1.7f;
    }

    protected void somDePasso() {
        int bx = Mat.piso(x), by = Mat.piso(y - 0.2), bz = Mat.piso(z);
        if (mundo.id(bx, by, bz) == 0) return;
        mundo.eventos.som("passo_" + mundo.bloco(bx, by, bz).material.name().toLowerCase(java.util.Locale.ROOT), x, y, z, 0.25f * peso(),
                0.9f + mundo.sorteio.real() * 0.2f);
    }

    protected float peso() {
        return 1f;
    }

    @Override
    protected void aoPousar(float alt) {
        if (mundo.dimensao == Mundo.ENCANTE) alt *= 0.55f;
        float dano = (float) Math.floor(alt - 3f);
        if (dano <= 0 || tem(Efeito.PLUMA) || voa) return;
        int id = mundo.id(Mat.piso(x), Mat.piso(y - 0.2), Mat.piso(z));
        if (id == br.terraguara.bloco.Blocos.PALHA || br.terraguara.bloco.Blocos.ehFolha(id)) dano *= 0.3f;
        ferir(dano, null);
        mundo.eventos.som("queda", x, y, z, 0.8f, 1f);
    }

    public void curar(float pontos) {
        if (vivo()) vida = Math.min(vidaMax, vida + pontos);
    }

    @Override
    public boolean ferir(float dano, Entidade autor) {
        if (!vivo() || dano <= 0 || imune > 0) return false;
        dano = reduzir(dano, autor);
        if (dano <= 0) return false;
        vida -= dano;
        imune = 10;
        dor = 10;
        if (autor != null) {
            double dx = x - autor.x, dz = z - autor.z, d = Math.max(0.01, Math.sqrt(dx * dx + dz * dz)), f = empurrao();
            vx = vx * 0.5 + dx / d * 0.38 * f;
            vz = vz * 0.5 + dz / d * 0.38 * f;
            if (noChao || voa) vy = 0.34 * f;
        }
        aoSofrer(autor);
        if (vida <= 0) {
            vida = 0;
            morrendo = 1;
            aoMorrer(autor);
        }
        return true;
    }

    /** Desconta armadura e afins. */
    protected float reduzir(float dano, Entidade autor) {
        return dano;
    }

    /** Quanto os golpes empurram (0 = não sai do lugar). */
    protected double empurrao() {
        return 1;
    }

    protected void aoSofrer(Entidade autor) {}

    protected void aoMorrer(Entidade autor) {}

    @Override
    protected void aoCairNoVazio() {
        vida = 0;
        if (morrendo == 0) {
            morrendo = 1;
            aoMorrer(null);
        }
    }

    /** Gira a cabeça na direção de um ponto, no máximo {@code passo} graus por tick. */
    protected void olharPara(double px, double py, double pz, float passo) {
        double dx = px - x, dy = py - olhos(), dz = pz - z;
        float alvoGiro = (float) Math.toDegrees(Math.atan2(dx, -dz));
        float alvoInc = (float) -Math.toDegrees(Math.atan2(dy, Math.sqrt(dx * dx + dz * dz)));
        giro += Mat.limitar(Mat.anguloCurto(alvoGiro - giro), -passo, passo);
        inclina += Mat.limitar(alvoInc - inclina, -passo, passo);
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        s.writeFloat(vida);
        s.writeInt(ar);
        s.writeByte(efeitos.length);
        for (int e : efeitos) s.writeInt(e);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        vida = e.readFloat();
        ar = e.readInt();
        int n = e.readByte();
        for (int i = 0; i < n; i++) {
            int v = e.readInt();
            if (i < efeitos.length) efeitos[i] = v;
        }
        giroCorpo = giroCorpoAntes = giro;
    }
}
