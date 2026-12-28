package br.terraguara.entidade;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Forma;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Regras;
import br.terraguara.util.Caixas;
import br.terraguara.util.Mat;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Tudo que se move no mundo. A posição é o centro da base da caixa de colisão. */
public abstract class Entidade {
    private static final Caixas CAIXAS = new Caixas();

    public Mundo mundo;
    public double x, y, z, xAntes, yAntes, zAntes, vx, vy, vz;
    /** Giro em graus: 0 olha para o norte (-z) e cresce no sentido horário visto de cima. */
    public float giro, giroAntes, inclina, inclinaAntes;
    public float largura = 0.6f, altura = 1.8f;
    public boolean noChao, bateuParede, bateuCabeca, naAgua, naLava, removida, atravessa;
    public float queda;
    public int idade, fogo;
    /** Altura que sobe sem precisar pular. */
    protected float degrau;
    public Entidade montaria, passageiro;
    /** Relógio do último tick em que se moveu. */
    public long ultimoTick = -1;

    protected Entidade(Mundo mundo) {
        this.mundo = mundo;
    }

    public void posicionar(double px, double py, double pz) {
        x = xAntes = px;
        y = yAntes = py;
        z = zAntes = pz;
    }

    public final void tickBase() {
        xAntes = x;
        yAntes = y;
        zAntes = z;
        giroAntes = giro;
        inclinaAntes = inclina;
        idade++;
        atualizarLiquidos();
        if (y < -24) aoCairNoVazio();
        tick();
        if (passageiro != null && (passageiro.removida || passageiro.montaria != this)) passageiro = null;
        int bx = Mat.piso(x), by = Mat.piso(y + 0.02), bz = Mat.piso(z);
        if (mundo.id(bx, by, bz) == Blocos.PLACA) Regras.atualizarPlaca(mundo, bx, by, bz);
    }

    /** Vai junto com a montaria. */
    protected void acompanhar() {
        x = montaria.x;
        y = montaria.y + montaria.assento();
        z = montaria.z;
        vx = vy = vz = 0;
        queda = 0;
        noChao = false;
        if (montaria.removida) desmontar();
    }

    protected abstract void tick();

    protected void aoCairNoVazio() {
        removida = true;
    }

    // ------------------------------------------------------------------ movimento

    /** Move com colisão, um eixo de cada vez, subindo degraus baixos quando possível. */
    public void mover(double dx, double dy, double dz) {
        if (atravessa) {
            x += dx;
            y += dy;
            z += dz;
            noChao = bateuParede = false;
            return;
        }
        double ox = dx, oy = dy, oz = dz, m = largura / 2;
        double[] c = {x - m, y, z - m, x + m, y + altura, z + m};
        CAIXAS.limpar();
        mundo.colisoes(c[0] + Math.min(0, dx), c[1] + Math.min(0, dy), c[2] + Math.min(0, dz), c[3] + Math.max(0, dx), c[4] + Math.max(0, dy) + degrau,
                c[5] + Math.max(0, dz), CAIXAS);
        dy = CAIXAS.deslizar(c, 1, dy);
        c[1] += dy;
        c[4] += dy;
        boolean xPrimeiro = Math.abs(dx) >= Math.abs(dz);
        for (int i = 0; i < 2; i++) {
            if (xPrimeiro == (i == 0)) {
                dx = CAIXAS.deslizar(c, 0, dx);
                c[0] += dx;
                c[3] += dx;
            } else {
                dz = CAIXAS.deslizar(c, 2, dz);
                c[2] += dz;
                c[5] += dz;
            }
        }
        boolean apoiado = noChao || oy < 0 && dy != oy;
        if (degrau > 0 && apoiado && (dx != ox || dz != oz)) {
            double[] d = {x - m, y, z - m, x + m, y + altura, z + m};
            double sobe = CAIXAS.deslizar(d, 1, degrau);
            d[1] += sobe;
            d[4] += sobe;
            double ex = CAIXAS.deslizar(d, 0, ox);
            d[0] += ex;
            d[3] += ex;
            double ez = CAIXAS.deslizar(d, 2, oz);
            d[2] += ez;
            d[5] += ez;
            double desce = CAIXAS.deslizar(d, 1, -sobe);
            if (ex * ex + ez * ez > dx * dx + dz * dz + 1e-9) {
                dx = ex;
                dz = ez;
                dy = sobe + desce;
                noChao = true;
                x += dx;
                y += dy;
                z += dz;
                bateuParede = dx != ox || dz != oz;
                if (dx != ox) vx = 0;
                if (dz != oz) vz = 0;
                vy = 0;
                pousar();
                return;
            }
        }
        x += dx;
        y += dy;
        z += dz;
        bateuParede = dx != ox || dz != oz;
        bateuCabeca = oy > 0 && dy != oy;
        noChao = oy < 0 && dy != oy;
        if (dx != ox) vx = 0;
        if (dz != oz) vz = 0;
        if (dy != oy) vy = 0;
        if (noChao) pousar();
        else if (dy < 0) queda -= (float) dy;
    }

    private void pousar() {
        if (queda > 0) aoPousar(queda);
        queda = 0;
    }

    protected void aoPousar(float altura) {}

    /** O lugar está livre para esta entidade? */
    public boolean cabe(double px, double py, double pz) {
        CAIXAS.limpar();
        double m = largura / 2 - 1e-4;
        mundo.colisoes(px - m, py, pz - m, px + m, py + altura, pz + m, CAIXAS);
        return !CAIXAS.toca(px - m, py + 1e-4, pz - m, px + m, py + altura - 1e-4, pz + m);
    }

    private void atualizarLiquidos() {
        double m = largura / 2 - 0.05;
        int x0 = Mat.piso(x - m), x1 = Mat.piso(x + m), y0 = Mat.piso(y + 0.05), y1 = Mat.piso(y + altura * 0.6), z0 = Mat.piso(z - m), z1 = Mat.piso(z + m);
        boolean agua = false, lava = false;
        for (int by = y0; by <= y1; by++) {
            for (int bz = z0; bz <= z1; bz++) {
                for (int bx = x0; bx <= x1; bx++) {
                    int e = mundo.estado(bx, by, bz), id = e & 255;
                    if (Blocos.AGUADO[id] && y + 0.05 < by + alturaLiquido(e, bx, by, bz)) agua = true;
                    else if (id == Blocos.LAVA) lava = true;
                }
            }
        }
        if (agua && !naAgua && idade > 2 && vy < -0.12) aoMergulhar();
        naAgua = agua;
        naLava = lava;
        if (agua) {
            fogo = 0;
            queda = 0;
        }
        if (lava) queda *= 0.5f;
    }

    private double alturaLiquido(int estado, int bx, int by, int bz) {
        if (Blocos.AGUADO[mundo.id(bx, by + 1, bz)]) return 1;
        int v = (estado & 255) == Blocos.AGUA ? estado >> 8 : 0;
        return v == 0 || v == 8 ? 0.88 : 0.88 - v * 0.108;
    }

    protected void aoMergulhar() {
        mundo.eventos.som("mergulho", x, y, z, Mat.limitar((float) -vy, 0.2f, 1f), 1f);
        for (int i = 0; i < 12; i++) {
            mundo.eventos.particula(br.terraguara.mundo.Eventos.Particula.RESPINGO, x + (mundo.sorteio.real() - 0.5) * largura, Mat.piso(y) + 1,
                    z + (mundo.sorteio.real() - 0.5) * largura, mundo.sorteio.normal() * 0.05, 0.1 + mundo.sorteio.real() * 0.12, mundo.sorteio.normal() * 0.05);
        }
    }

    /** O ponto está dentro da água? */
    protected boolean aguaEm(double px, double py, double pz) {
        int bx = Mat.piso(px), by = Mat.piso(py), bz = Mat.piso(pz), e = mundo.estado(bx, by, bz);
        return Blocos.AGUADO[e & 255] && py < by + alturaLiquido(e, bx, by, bz);
    }

    public boolean emEscada() {
        Bloco b = mundo.bloco(Mat.piso(x), Mat.piso(y), Mat.piso(z));
        return b.escalavel;
    }

    protected boolean tocaBloco(Forma f, double folga) {
        double m = largura / 2 + folga;
        for (int by = Mat.piso(y - folga); by <= Mat.piso(y + altura); by++) {
            for (int bz = Mat.piso(z - m); bz <= Mat.piso(z + m); bz++) {
                for (int bx = Mat.piso(x - m); bx <= Mat.piso(x + m); bx++) if (mundo.bloco(bx, by, bz).forma == f) return true;
            }
        }
        return false;
    }

    // ------------------------------------------------------------------ interação

    /** Devolve true se o golpe teve efeito. */
    public boolean ferir(float dano, Entidade autor) {
        return false;
    }

    /** Toque do jogador com o botão de usar. Devolve true se aconteceu alguma coisa. */
    public boolean usar(Jogador j) {
        return false;
    }

    /** Pode ser alvo da mira? */
    public boolean miravel() {
        return true;
    }

    public boolean toca(double x0, double y0, double z0, double x1, double y1, double z1) {
        double m = largura / 2;
        return x + m > x0 && x - m < x1 && y + altura > y0 && y < y1 && z + m > z0 && z - m < z1;
    }

    public boolean encosta(Entidade o, double folga) {
        double m = o.largura / 2 + folga;
        return toca(o.x - m, o.y - folga, o.z - m, o.x + m, o.y + o.altura + folga, o.z + m);
    }

    public double distancia2(double px, double py, double pz) {
        double dx = x - px, dy = y - py, dz = z - pz;
        return dx * dx + dy * dy + dz * dz;
    }

    public double distancia2(Entidade o) {
        return distancia2(o.x, o.y, o.z);
    }

    public double olhos() {
        return y + altura * 0.88;
    }

    public void desmontar() {
        if (montaria == null) return;
        Entidade m = montaria;
        montaria = null;
        if (m.passageiro == this) m.passageiro = null;
        double[][] lugares = {{1.1, 0}, {-1.1, 0}, {0, 1.1}, {0, -1.1}, {0, 0}};
        for (double[] l : lugares) {
            double ny = m.y + 0.1;
            if (cabe(m.x + l[0], ny, m.z + l[1])) {
                posicionar(m.x + l[0], ny, m.z + l[1]);
                return;
            }
        }
        posicionar(m.x, m.y + m.altura, m.z);
    }

    public void montar(Entidade m) {
        if (m.passageiro != null) return;
        if (montaria != null) desmontar();
        montaria = m;
        m.passageiro = this;
    }

    /** Altura do assento em relação à base da montaria. */
    public double assento() {
        return altura * 0.75;
    }

    // ------------------------------------------------------------------ gravação

    /** Vai para o disco junto com o chunk. */
    public boolean persistente() {
        return true;
    }

    public abstract String nomeSalvo();

    public void gravar(DataOutputStream s) throws IOException {
        s.writeDouble(x);
        s.writeDouble(y);
        s.writeDouble(z);
        s.writeDouble(vx);
        s.writeDouble(vy);
        s.writeDouble(vz);
        s.writeFloat(giro);
        s.writeFloat(inclina);
        s.writeInt(idade);
        s.writeInt(fogo);
    }

    public void ler(DataInputStream e) throws IOException {
        posicionar(e.readDouble(), e.readDouble(), e.readDouble());
        vx = e.readDouble();
        vy = e.readDouble();
        vz = e.readDouble();
        giro = giroAntes = e.readFloat();
        inclina = inclinaAntes = e.readFloat();
        idade = e.readInt();
        fogo = e.readInt();
    }
}
