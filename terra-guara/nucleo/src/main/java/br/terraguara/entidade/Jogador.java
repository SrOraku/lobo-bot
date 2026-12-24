package br.terraguara.entidade;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.item.Efeito;
import br.terraguara.item.Ferramenta;
import br.terraguara.item.Inventario;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Causo;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Quedas;
import br.terraguara.util.Mat;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.util.EnumSet;
import java.util.Locale;

/** Quem joga: controles, fome, quebra de blocos, combate e inventário. */
public final class Jogador extends Vivo {
    public static final int BARRA = 9, BOLSA = 36, VAGAS = 40;
    public static final int TEMPO_COMER = 30, TEMPO_ASSAR = 50;
    private static final float ALTURA_EM_PE = 1.8f, ALTURA_AGACHADO = 1.5f;

    /** Vagas 0 a 8: barra; 9 a 35: bolsa; 36 a 39: chapéu, gibão, perneira e botas. */
    public final Inventario inv = new Inventario(VAGAS);
    public int vaga;
    public int fome = 20;
    public float sacia = 5;
    private float cansaco;
    private int relogioVida;
    public boolean criativo;

    /** Controles do tick atual, preenchidos pela entrada (toque, teclado). */
    public float eixoFrente, eixoLado;
    public boolean querPular, querCorrer, querAgachar, puloAutomatico;
    /** Um toque curto no botão de pular pode começar e acabar entre dois ticks: fica anotado aqui até ser atendido. */
    public boolean puloPedido;
    public boolean correndo, agachado, voando, planando;
    private float alturaOlhos = 1.62f, alturaOlhosAntes = 1.62f;

    /** Bloco sendo quebrado e quanto falta (0 a 1). */
    public int quebraX, quebraY = -1, quebraZ;
    public float quebra;
    private int esperaQuebra, esperaGolpe;

    /** Uso continuado (comer, puxar o arco, assar na fogueira): ticks desde o começo; 0 = nada. */
    public int usando;
    public Item emUso;
    public boolean segurandoUso;
    private int esperaUso;
    public Boia boia;

    /** Ticks deitado na rede; 0 = acordado. */
    public int dormindo;
    public int camaX, camaY = -1, camaZ;
    /** Por onde entrou no Encante. */
    public double voltaX, voltaY = -1, voltaZ;
    public int noPortal;
    private boolean saiuDoPortal = true;

    /** Último alvo do jogador ou quem o atacou: os guarás vão atrás. */
    public Vivo alvoDosAmigos;
    private int memoriaDoAlvo;

    public final EnumSet<Causo> causos = EnumSet.noneOf(Causo.class);
    public long ticksJogados;
    public int blocosQuebrados, blocosColocados, derrotados, mortes;
    public double andado;
    /** Alvo da bússola: 0 rede, 1 arraial, 2 ponto inicial. */
    public int rumoDaBussola;

    public Jogador(Mundo m) {
        super(m);
        largura = 0.6f;
        altura = ALTURA_EM_PE;
    }

    public Pilha naMao() {
        return inv.em(vaga);
    }

    public void gastarNaMao(int qtd) {
        if (!criativo) inv.consumir(vaga, qtd);
    }

    /** Gasta a ferramenta da mão; ela some quando acaba. */
    public void gastarFerramenta(int pontos) {
        gastarFerramenta(vaga, pontos);
    }

    private void gastarFerramenta(int qual, int pontos) {
        Pilha p = inv.em(qual);
        if (criativo || p == null || !p.gastar(pontos)) return;
        inv.por(qual, null);
        mundo.eventos.som("quebra_ferramenta", x, y + 1, z, 1f, 1f);
        mundo.eventos.aviso(p.item.nome + ": quebrou de tanto uso.");
    }

    @Override
    public double olhos() {
        return y + alturaOlhos;
    }

    /** Altura dos olhos suavizada, para a câmera. */
    public double olhos(float parcial) {
        return yAntes + (y - yAntes) * parcial + Mat.misturar(alturaOlhosAntes, alturaOlhos, parcial);
    }

    // ------------------------------------------------------------------ rotina

    @Override
    protected void pensar() {
        ticksJogados++;
        alturaOlhosAntes = alturaOlhos;
        if (esperaUso > 0) esperaUso--;
        if (esperaGolpe > 0) esperaGolpe--;
        if (memoriaDoAlvo > 0 && --memoriaDoAlvo == 0 || alvoDosAmigos != null && !alvoDosAmigos.vivo()) alvoDosAmigos = null;
        if (dormindo > 0) {
            dormir();
            return;
        }
        postura();
        continuarUso();
        frente = eixoFrente;
        lado = eixoLado;
        boolean pulo = querPular || puloPedido;
        puloPedido = false;
        pulando = pulo;
        double forca = Math.hypot(frente, lado);
        boolean podeCorrer = frente > 0.5 && forca > 0.8 && !agachado && usando == 0 && (fome > 6 || criativo) && montaria == null;
        correndo = podeCorrer && (querCorrer || correndo && !naAgua);
        if (forca < 0.1) correndo = false;
        velocidade = voando ? (correndo ? 1.05f : 0.55f) : agachado ? 0.07f : correndo ? 0.282f : 0.215f;
        if (usando > 0 && !voando) velocidade *= 0.4f;
        voa = voando;
        if (voando) {
            double quer = pulo ? 0.42 : querAgachar ? -0.42 : 0;
            vy += (quer - vy) * 0.35;
            if (noChao && querAgachar) voando = false;
            pulando = false;
        }
        planar(pulo);
        if (!criativo) sentirFome();
        else fome = 20;
        portal();
    }

    private void postura() {
        agachado = querAgachar && !voando && montaria == null;
        if (!agachado && altura < ALTURA_EM_PE) {
            altura = ALTURA_EM_PE;
            if (!cabe(x, y, z)) {
                altura = ALTURA_AGACHADO;
                agachado = true;
            }
        }
        altura = agachado || planando ? ALTURA_AGACHADO : ALTURA_EM_PE;
        alturaOlhos += ((agachado ? 1.32f : montaria != null ? 1.3f : 1.62f) - alturaOlhos) * 0.45f;
    }

    private boolean puloAntes;

    /** Com a asa na barra, apertar pular de novo no ar abre o voo. A mão fica livre, para usar um rojão como empurrão. */
    private void planar(boolean pulo) {
        boolean apertou = pulo && !puloAntes;
        puloAntes = pulo;
        int asa = vagaDaAsa();
        if (planando) {
            if (asa < 0 || noChao || naAgua || montaria != null || voando || emEscada()) planando = false;
            else if (idade % 20 == 0) gastarFerramenta(asa, 1);
        } else if (asa >= 0 && apertou && !noChao && !naAgua && !voando && montaria == null && vy < 0.12) {
            planando = true;
            mundo.eventos.som("asas", x, y, z, 1f, 0.7f);
            mundo.eventos.causo(Causo.ASA);
        }
    }

    private int vagaDaAsa() {
        for (int k = 0; k < BARRA; k++) if (inv.em(k) != null && inv.em(k).item == Itens.ASA) return k;
        return -1;
    }

    @Override
    protected void fisica() {
        if (planando) {
            voar();
            return;
        }
        if (puloAutomatico && noChao && bateuParede && !agachado && !pulando && !naAgua) {
            double r = Math.toRadians(giro), dx = Math.sin(r) * frente + Math.cos(r) * lado, dz = -Math.cos(r) * frente + Math.sin(r) * lado;
            double n = Math.hypot(dx, dz);
            if (n > 0.2 && !cabe(x + dx / n * 0.45, y + 0.61, z + dz / n * 0.45) && cabe(x + dx / n * 0.45, y + 1.05, z + dz / n * 0.45)
                    && cabe(x, y + 1.05, z)) {
                pulando = true;
            }
        }
        if (naAgua && !voando) mergulhar();
        double ax = x, az = z;
        super.fisica();
        double d = Math.hypot(x - ax, z - az);
        andado += d;
        if (naAgua) cansar((float) d * (correndo ? 0.03f : 0.015f));
        else if (correndo && !voando) cansar((float) d * 0.1f);
        if (correndo && noChao && !naAgua && idade % 2 == 0 && d > 0.1) {
            int chao = mundo.estado(Mat.piso(x), Mat.piso(y - 0.1), Mat.piso(z));
            if (chao != 0) mundo.eventos.lascas(chao, x - (x - ax) * 0.5, y + 0.08, z - (z - az) * 0.5, 1, 0.45f);
        }
    }

    /** Correr dentro da água é nadar depressa para onde se olha; agachar afunda. */
    private void mergulhar() {
        if (correndo && aguaEm(x, y + 0.9, z)) vy += 0.018 - Math.sin(Math.toRadians(inclina)) * 0.045;
        else if (querAgachar) vy -= 0.03;
    }

    /** Planeio: descer dá velocidade, subir gasta; perto de fogo há ar quente que empurra para cima. */
    private void voar() {
        double g = Math.toRadians(giro), i = Math.toRadians(Mat.limitar(inclina, -35, 65));
        double lx = Math.sin(g) * Math.cos(i), ly = -Math.sin(i), lz = -Math.cos(g) * Math.cos(i);
        double s = Math.sqrt(vx * vx + vy * vy + vz * vz);
        s += -ly * 0.045 - s * s * 0.0105 - 0.0015;
        s = Math.max(0.16, Math.min(1.7, s));
        double cai = 0.04 + (s < 0.34 ? (0.34 - s) * 0.7 : 0);
        if (mundo.dimensao == Mundo.ENCANTE) cai *= 0.5;
        vx += (lx * s - vx) * 0.2;
        vy += (ly * s - cai - vy) * 0.2;
        vz += (lz * s - vz) * 0.2;
        if (idade % 2 == 0) vy += arQuente();
        double antes = Math.hypot(vx, vz);
        mover(vx, vy, vz);
        queda = 0;
        if (bateuParede && antes > 0.75) {
            ferir((float) (antes * 7 - 3), null);
            mundo.eventos.som("queda", x, y, z, 1f, 1f);
        }
        andado += antes;
    }

    private double arQuente() {
        int bx = Mat.piso(x), bz = Mat.piso(z), by = Mat.piso(y);
        for (int k = 0; k < 24; k++) {
            int id = mundo.id(bx, by - k, bz);
            if (id == Blocos.FOGUEIRA || id == Blocos.LAVA) return 0.16 * (1 - k / 26.0);
            if (Blocos.SOLIDO[id]) return 0;
        }
        return 0;
    }

    public void impulso() {
        double g = Math.toRadians(giro), i = Math.toRadians(inclina);
        vx += Math.sin(g) * Math.cos(i) * 0.95;
        vy += -Math.sin(i) * 0.95 + 0.1;
        vz += -Math.cos(g) * Math.cos(i) * 0.95;
    }

    /** Agachado, não cai das beiradas. */
    @Override
    public void mover(double dx, double dy, double dz) {
        if (agachado && noChao && dy <= 0) {
            while (dx != 0 && cabe(x + dx, y - 0.7, z)) dx = Math.abs(dx) < 0.05 ? 0 : dx - Math.signum(dx) * 0.05;
            while (dz != 0 && cabe(x, y - 0.7, z + dz)) dz = Math.abs(dz) < 0.05 ? 0 : dz - Math.signum(dz) * 0.05;
            while (dx != 0 && dz != 0 && cabe(x + dx, y - 0.7, z + dz)) {
                dx = Math.abs(dx) < 0.05 ? 0 : dx - Math.signum(dx) * 0.05;
                dz = Math.abs(dz) < 0.05 ? 0 : dz - Math.signum(dz) * 0.05;
            }
        }
        super.mover(dx, dy, dz);
    }

    @Override
    protected void aoPular(double dx, double dz) {
        cansar(correndo ? 0.2f : 0.05f);
        if (correndo) {
            vx += dx * 0.1;
            vz += dz * 0.1;
        }
    }

    @Override
    protected boolean descerEscada() {
        return !querAgachar;
    }

    @Override
    protected double nadando() {
        return (tem(Efeito.BOTO) ? 0.045 : 0.024) * (correndo ? 1.6 : 1);
    }

    @Override
    protected void aoPousar(float alt) {
        super.aoPousar(alt);
        int bx = Mat.piso(x), by = Mat.piso(y - 0.05), bz = Mat.piso(z);
        if (alt > 0.8f && mundo.id(bx, by, bz) == Blocos.TERRA_ARADA && !agachado) mundo.definir(bx, by, bz, Blocos.TERRA);
    }

    public void alternarVoo() {
        if (!criativo) return;
        voando = !voando;
        if (voando) vy = 0.25;
    }

    // ------------------------------------------------------------------ fome

    public void cansar(float quanto) {
        if (!criativo) cansaco += quanto;
    }

    private void sentirFome() {
        while (cansaco >= 4) {
            cansaco -= 4;
            if (sacia > 0) sacia = Math.max(0, sacia - 1);
            else if (mundo.dificuldade > 0) fome = Math.max(0, fome - 1);
        }
        relogioVida++;
        if (vida < vidaMax && fome >= 18) {
            if (relogioVida >= (fome >= 20 && sacia > 0 ? 20 : 80)) {
                relogioVida = 0;
                curar(1);
                cansar(3);
            }
        } else if (fome == 0) {
            if (relogioVida >= 80) {
                relogioVida = 0;
                if (vida > (mundo.dificuldade >= 3 ? 0 : mundo.dificuldade == 2 ? 1 : 10)) ferir(1, null);
            }
        } else if (mundo.dificuldade == 0 && relogioVida >= 40) {
            relogioVida = 0;
            curar(1);
        }
    }

    private void comer(Pilha p) {
        Item i = p.item;
        fome = Math.min(20, fome + i.fome);
        sacia = Math.min(fome, sacia + i.saciedade);
        if (i == Itens.CARNE_SECA && mundo.sorteio.chance(0.7f)) cansar(16);
        if (i.efeito != null) aplicar(i.efeito, i.efeitoTicks);
        mundo.eventos.som(i.bebida ? "beber" : "arroto", x, y + 1.5, z, 0.6f, 1f);
        gastarNaMao(1);
        if (criativo) return;
        if (i.bebida) recolherOuSoltar(new Pilha(Itens.GARRAFA, 1));
        else if (i == Itens.MOQUECA) recolherOuSoltar(new Pilha(Itens.CUIA, 1));
    }

    // ------------------------------------------------------------------ uso continuado

    void comecarUso(Item i) {
        if (usando > 0 && emUso == i) return;
        usando = 1;
        emUso = i;
        segurandoUso = true;
    }

    public void cancelarUso() {
        usando = 0;
        emUso = null;
    }

    private void continuarUso() {
        if (usando == 0) return;
        Pilha p = naMao();
        if (p == null || p.item != emUso) {
            cancelarUso();
            return;
        }
        if (emUso == Itens.ARCO) {
            if (!segurandoUso) {
                Uso.atirar(this, usando);
                cancelarUso();
            } else {
                usando++;
            }
            return;
        }
        usando++;
        if (usando % 4 == 0) {
            mundo.eventos.som(emUso.bebida ? "gole" : "mastiga", x, y + 1.5, z, 0.5f, 0.9f + mundo.sorteio.real() * 0.2f);
        }
        if (usando >= TEMPO_COMER) {
            comer(p);
            cancelarUso();
            esperaUso = 6;
        }
    }

    /** Direção da mira: no toque, o dedo aponta para um lugar diferente do centro da tela. */
    public float desvioGiro, desvioInclina;

    float miraGiro() {
        return giro + desvioGiro;
    }

    float miraInclina() {
        return Mat.limitar(inclina + desvioInclina, -89.9f, 89.9f);
    }

    /** Força do arco, de 0 a 1. */
    public float puxada() {
        return emUso == Itens.ARCO ? Math.min(1, usando / 20f) : 0;
    }

    // ------------------------------------------------------------------ golpes e quebra

    public double alcance() {
        return criativo ? 6 : 4.6;
    }

    /** Toque curto de ataque. Devolve true se acertou uma entidade. */
    public boolean golpear(Mira m) {
        if (!vivo() || dormindo > 0) return false;
        if (m.tipo != Mira.ENTIDADE) {
            if (golpe == 0) golpe = 0.01f;
            return false;
        }
        if (esperaGolpe > 0) return true;
        esperaGolpe = 7;
        golpe = 0.01f;
        Pilha p = naMao();
        float dano = p == null ? 1 : p.item.dano;
        if (tem(Efeito.ONCA)) dano += 4;
        boolean critico = !noChao && vy < -0.05 && !naAgua && montaria == null && !voando;
        if (critico) dano *= 1.5f;
        Entidade e = m.entidade;
        if (!e.ferir(dano, this)) {
            mundo.eventos.som("vento", x, y + 1, z, 0.4f, 1.2f);
            return true;
        }
        if (correndo) {
            double r = Math.toRadians(giro);
            e.vx += Math.sin(r) * 0.32;
            e.vz -= Math.cos(r) * 0.32;
            correndo = false;
        }
        mundo.eventos.som("golpe", e.x, e.y, e.z, 0.8f, critico ? 0.8f : 1f);
        mundo.eventos.toque(1);
        int n = critico ? 10 : 3;
        for (int i = 0; i < n; i++) {
            mundo.eventos.particula(Eventos.Particula.CRITICO, e.x + mundo.sorteio.normal() * e.largura * 0.4, e.y + e.altura * (0.3 + mundo.sorteio.real() * 0.6),
                    e.z + mundo.sorteio.normal() * e.largura * 0.4, mundo.sorteio.normal() * 0.08, 0.05 + mundo.sorteio.real() * 0.08, mundo.sorteio.normal() * 0.08);
        }
        if (e instanceof Vivo v) lembrar(v);
        if (p != null && p.item.durabilidade > 0) gastarFerramenta(p.item.ferramenta == Ferramenta.FACAO || p.item.ferramenta == Ferramenta.MACHADO ? 1 : 2);
        cansar(0.1f);
        return true;
    }

    private void lembrar(Vivo v) {
        if (v instanceof Guara g && g.manso) return;
        alvoDosAmigos = v;
        memoriaDoAlvo = 200;
    }

    /** Chamado a cada tick enquanto o comando de quebrar está ativo. */
    public void quebrar(Mira m) {
        if (!vivo() || dormindo > 0 || m.tipo != Mira.BLOCO) {
            pararDeQuebrar();
            return;
        }
        if (esperaQuebra > 0) {
            esperaQuebra--;
            return;
        }
        if (m.x != quebraX || m.y != quebraY || m.z != quebraZ) {
            quebra = 0;
            quebraX = m.x;
            quebraY = m.y;
            quebraZ = m.z;
        }
        int e = mundo.estado(m.x, m.y, m.z);
        Bloco b = Blocos.de(e);
        if (b.id == 0) return;
        if (golpe == 0 || golpe > 0.75f) golpe = 0.01f;
        Pilha p = naMao();
        if (criativo) {
            terminarQuebra(e, null, false);
            esperaQuebra = 5;
            return;
        }
        float t = Quedas.tempo(b, p);
        String som = b.material.name().toLowerCase(Locale.ROOT);
        if (idade % 4 == 0) {
            mundo.eventos.som("bate_" + som, m.px, m.py, m.pz, 0.45f, 0.75f + mundo.sorteio.real() * 0.15f);
            mundo.eventos.lascas(e, m.px, m.py, m.pz, 2, 0.35f);
        }
        if (t < 0) return;
        if (!noChao && !naAgua && !emEscada() && montaria == null) t *= 2.5f;
        if (aguaEm(x, olhos(), z) && !tem(Efeito.BOTO)) t *= 3f;
        if (tem(Efeito.ONCA)) t *= 0.75f;
        quebra += 1f / Math.max(1, t * 20);
        if (quebra < 1) return;
        terminarQuebra(e, p, true);
        esperaQuebra = b.dureza < 0.1f ? 3 : 5;
        cansar(0.012f);
        if (b.dureza > 0.1f && p != null && p.item.ferramenta != Ferramenta.NENHUMA) gastarFerramenta(1);
    }

    private void terminarQuebra(int e, Pilha p, boolean soltar) {
        int id = e & 255;
        if (soltar && Blocos.ehTronco(id)) mundo.eventos.causo(Causo.TRONCO);
        if (soltar && (id == Blocos.MILHO || id == Blocos.MANDIOCA) && e >> 8 >= 7) mundo.eventos.causo(Causo.ROCA);
        mundo.quebrar(quebraX, quebraY, quebraZ, p, soltar);
        mundo.eventos.toque(1);
        blocosQuebrados++;
        pararDeQuebrar();
    }

    public void pararDeQuebrar() {
        quebra = 0;
        quebraY = -1;
    }

    /**
     * Usa o que está na mira ou na mão. {@code repetindo} = o botão continua pressionado desde a última vez.
     */
    public boolean usar(Mira m, boolean repetindo) {
        if (!vivo() || dormindo > 0 || esperaUso > 0 || usando > 0) return false;
        boolean fez = Uso.usar(this, m, repetindo);
        if (fez) {
            esperaUso = 4;
            if (usando == 0) golpe = 0.01f;
        }
        return fez;
    }

    /** Usou algo agora há pouco: um segundo toque apressado não deve virar pancada. */
    public boolean acabouDeUsar() {
        return esperaUso > 0;
    }

    void esperar(int ticks) {
        esperaUso = Math.max(esperaUso, ticks);
    }

    // ------------------------------------------------------------------ itens

    public boolean temLugar(Pilha p) {
        for (int i = 0; i < BOLSA; i++) {
            Pilha v = inv.em(i);
            if (v == null || v.combina(p) && v.qtd < v.item.maximo) return true;
        }
        return false;
    }

    /** Guarda o que couber; o resto fica na própria pilha. */
    public void recolher(Pilha p) {
        Item i = p.item;
        int antes = p.qtd;
        Pilha mao = naMao();
        if (mao != null && mao.combina(p)) {
            int cabe = Math.min(mao.item.maximo - mao.qtd, p.qtd);
            mao.qtd += cabe;
            p.qtd -= cabe;
        }
        inv.guardar(p, 0, BOLSA);
        if (p.qtd < antes) aoObter(i);
    }

    public void recolherOuSoltar(Pilha p) {
        recolher(p);
        if (p.qtd > 0) soltar(p);
    }

    /** Joga uma pilha para a frente. */
    public void soltar(Pilha p) {
        if (p == null || p.qtd <= 0) return;
        ItemSolto s = mundo.soltarItem(x, olhos() - 0.3, z, p.copia());
        double g = Math.toRadians(giro), i = Math.toRadians(inclina);
        s.vx = Math.sin(g) * Math.cos(i) * 0.32;
        s.vy = -Math.sin(i) * 0.32 + 0.1;
        s.vz = -Math.cos(g) * Math.cos(i) * 0.32;
        s.espera = 34;
    }

    public void soltarDaMao(boolean tudo) {
        Pilha p = naMao();
        if (p == null || !vivo()) return;
        int n = tudo ? p.qtd : 1;
        soltar(p.copia(n));
        inv.consumir(vaga, n);
        golpe = 0.01f;
        mundo.eventos.som("pega", x, y + 1, z, 0.4f, 0.8f);
    }

    /** Conquistas ligadas a conseguir um item pela primeira vez. */
    public void aoObter(Item i) {
        Causo c = switch (i.chave) {
            case "bancada" -> Causo.BANCADA;
            case "picareta_pedra" -> Causo.PICARETA;
            case "tocha" -> Causo.TOCHA;
            case "forno" -> Causo.FORNO;
            case "lingote_ferro" -> Causo.FERRO;
            case "topazio" -> Causo.TOPAZIO;
            default -> null;
        };
        if (c != null) mundo.eventos.causo(c);
    }

    void aoDerrotar(Criatura c) {
        if (c.hostil) derrotados++;
        if (c instanceof CorpoSeco) mundo.eventos.causo(Causo.CORPO_SECO);
        else if (c instanceof Boitata) mundo.eventos.causo(Causo.BOITATA);
    }

    // ------------------------------------------------------------------ dano

    public int protecao() {
        int p = 0;
        for (int i = BOLSA; i < VAGAS; i++) if (inv.em(i) != null) p += inv.em(i).item.protecao;
        return p;
    }

    @Override
    protected float reduzir(float dano, Entidade autor) {
        if (criativo) return 0;
        if (autor == null) return dano;
        for (int i = BOLSA; i < VAGAS; i++) {
            Pilha p = inv.em(i);
            if (p == null || !p.gastar(1)) continue;
            inv.por(i, null);
            mundo.eventos.som("quebra_ferramenta", x, y + 1, z, 1f, 1f);
        }
        return dano * (1 - Math.min(20, protecao()) * 0.04f);
    }

    @Override
    public boolean ferir(float dano, Entidade autor) {
        if (!super.ferir(dano, autor)) return false;
        if (dormindo > 0) acordar();
        cansar(0.1f);
        mundo.eventos.som("dor", x, y + 1.4, z, 0.9f, 0.95f + mundo.sorteio.real() * 0.1f);
        mundo.eventos.toque(3);
        mundo.eventos.tremor(Math.min(0.35f, dano * 0.04f));
        if (autor instanceof Vivo v && v != this) lembrar(v);
        return true;
    }

    @Override
    protected boolean imuneAoFogo() {
        return criativo;
    }

    @Override
    protected boolean respiraNaAgua() {
        return criativo;
    }

    @Override
    protected void aoMorrer(Entidade autor) {
        mortes++;
        if (montaria != null) desmontar();
        if (boia != null) boia.removida = true;
        boia = null;
        cancelarUso();
        pararDeQuebrar();
        planando = voando = false;
        for (int i = 0; i < VAGAS; i++) {
            Pilha p = inv.em(i);
            if (p == null) continue;
            ItemSolto s = mundo.soltarItem(x, y + 0.6, z, p);
            s.vx *= 2.2;
            s.vz *= 2.2;
            s.espera = 40;
        }
        inv.limpar();
    }

    /** O corpo do jogador não some: a tela de morte decide o que fazer. */
    @Override
    protected void aoSumir() {}

    /** Volta à vida no lugar indicado. */
    public void renascer(double px, double py, double pz) {
        vida = vidaMax;
        fome = 20;
        sacia = 5;
        cansaco = 0;
        ar = AR_MAX;
        fogo = 0;
        morrendo = 0;
        dormindo = 0;
        noPortal = 0;
        queda = 0;
        java.util.Arrays.fill(efeitos, 0);
        vx = vy = vz = 0;
        imune = 60;
        dor = 0;
        posicionar(px, py, pz);
    }

    @Override
    protected void aoCairNoVazio() {
        if (criativo) {
            vy = 1;
            return;
        }
        super.aoCairNoVazio();
    }

    @Override
    public boolean miravel() {
        return false;
    }

    // ------------------------------------------------------------------ descanso e portal

    void deitar(int bx, int by, int bz) {
        camaX = bx;
        camaY = by;
        camaZ = bz;
        if (mundo.dimensao != Mundo.TERRA) {
            mundo.eventos.aviso("Neste lugar o sono não vem.");
            camaY = -1;
            return;
        }
        if (!mundo.noite() && mundo.clima.trovoada < 0.5f) {
            mundo.eventos.aviso("Ponto de retorno marcado. Só dá para dormir à noite.");
            return;
        }
        for (Entidade e : mundo.entidades) {
            if (e instanceof Criatura c && c.hostil && c.vivo() && distancia2(c) < 81) {
                mundo.eventos.aviso("Tem coisa ruim por perto. Não dá para dormir.");
                return;
            }
        }
        dormindo = 1;
        posicionar(bx + 0.5, by + 0.4, bz + 0.5);
        vx = vy = vz = 0;
        eixoFrente = eixoLado = 0;
    }

    private void dormir() {
        frente = lado = 0;
        pulando = false;
        vx = vz = 0;
        if (mundo.id(camaX, camaY, camaZ) != Blocos.REDE) {
            acordar();
            return;
        }
        if (++dormindo < 90) return;
        if (mundo.cicloDoDia) mundo.tempo = (mundo.tempo / Mundo.DIA + 1) * Mundo.DIA + 100;
        if (mundo.clima.tipo != 0) mundo.clima.mudar(0, 14000);
        curar(6);
        mundo.eventos.causo(Causo.REDE);
        acordar();
    }

    public void acordar() {
        if (dormindo == 0) return;
        dormindo = 0;
        posicionar(camaX + 0.5, camaY + 0.45, camaZ + 0.5);
    }

    private void portal() {
        boolean dentro = mundo.id(Mat.piso(x), Mat.piso(y + 0.1), Mat.piso(z)) == Blocos.PORTAL || mundo.id(Mat.piso(x), Mat.piso(y - 0.2), Mat.piso(z)) == Blocos.PORTAL;
        if (!dentro) {
            saiuDoPortal = true;
            noPortal = Math.max(0, noPortal - 2);
            return;
        }
        if (!saiuDoPortal) return;
        if (noPortal == 0) mundo.eventos.som("portal", x, y, z, 1f, 1f);
        if (++noPortal < 50) return;
        noPortal = 0;
        saiuDoPortal = false;
        mundo.eventos.viajar(mundo.dimensao == Mundo.TERRA ? Mundo.ENCANTE : Mundo.TERRA);
    }

    /** Evita voltar na mesma hora ao chegar em cima de um portal. */
    public void chegouPorPortal() {
        saiuDoPortal = false;
        noPortal = 0;
    }

    // ------------------------------------------------------------------ gravação

    @Override
    public boolean persistente() {
        return false;
    }

    @Override
    public String nomeSalvo() {
        return "jogador";
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        inv.gravar(s);
        s.writeByte(vaga);
        s.writeByte(fome);
        s.writeFloat(sacia);
        s.writeFloat(cansaco);
        s.writeBoolean(criativo);
        s.writeBoolean(voando);
        s.writeInt(camaX);
        s.writeInt(camaY);
        s.writeInt(camaZ);
        s.writeDouble(voltaX);
        s.writeDouble(voltaY);
        s.writeDouble(voltaZ);
        s.writeLong(ticksJogados);
        s.writeInt(blocosQuebrados);
        s.writeInt(blocosColocados);
        s.writeInt(derrotados);
        s.writeInt(mortes);
        s.writeDouble(andado);
        s.writeByte(rumoDaBussola);
        s.writeByte(causos.size());
        for (Causo c : causos) s.writeUTF(c.name());
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        inv.ler(e);
        vaga = e.readByte();
        fome = e.readByte();
        sacia = e.readFloat();
        cansaco = e.readFloat();
        criativo = e.readBoolean();
        voando = e.readBoolean();
        camaX = e.readInt();
        camaY = e.readInt();
        camaZ = e.readInt();
        voltaX = e.readDouble();
        voltaY = e.readDouble();
        voltaZ = e.readDouble();
        ticksJogados = e.readLong();
        blocosQuebrados = e.readInt();
        blocosColocados = e.readInt();
        derrotados = e.readInt();
        mortes = e.readInt();
        andado = e.readDouble();
        rumoDaBussola = e.readByte();
        int n = e.readByte();
        for (int i = 0; i < n; i++) {
            String nome = e.readUTF();
            for (Causo c : Causo.values()) if (c.name().equals(nome)) causos.add(c);
        }
        if (vida <= 0) morrendo = 23;
    }
}
