package br.terraguara.entidade;

import br.terraguara.item.Itens;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;

/** Cobra de fogo que ronda a noite. O corpo acompanha o caminho da cabeça; água é o ponto fraco. */
public final class Boitata extends Criatura {
    public static final int GOMOS = 12, PASSO = 3;
    /** Por onde a cabeça passou, do mais recente ao mais antigo (x, y, z em sequência). */
    public final double[] rastro = new double[(GOMOS * PASSO + 2) * 3];
    private int fase, volta;
    private double angulo;

    public Boitata(Mundo m) {
        super(m, "boitata");
        hostil = true;
        vidaCheia(26);
        largura = 0.7f;
        altura = 0.7f;
        velocidade = 0.34f;
        voa = true;
        angulo = sorteio.real() * Math.PI * 2;
        volta = sorteio.chance(0.5f) ? 1 : -1;
    }

    @Override
    public void posicionar(double px, double py, double pz) {
        super.posicionar(px, py, pz);
        for (int i = 0; i < rastro.length; i += 3) {
            rastro[i] = px;
            rastro[i + 1] = py;
            rastro[i + 2] = pz;
        }
    }

    @Override
    protected void decidir() {
        System.arraycopy(rastro, 0, rastro, 3, rastro.length - 3);
        rastro[0] = x;
        rastro[1] = y;
        rastro[2] = z;
        if (idade % 3 == 0) {
            int g = sorteio.ate(GOMOS) * PASSO * 3;
            mundo.eventos.particula(Eventos.Particula.FOGO, rastro[g], rastro[g + 1] + 0.3, rastro[g + 2], 0, 0.02, 0);
        }
        boolean molhado = naAgua || mundo.choveEm(Mat.piso(x), Mat.piso(y + 1), Mat.piso(z));
        if (molhado && idade % 20 == 0) {
            ferir(naAgua ? 5 : 2, null);
            mundo.eventos.som("chiado", x, y, z, 0.7f, 1f);
        }
        if (mundo.dimensao == Mundo.TERRA && mundo.claridade() > 0.7f && mundo.luzCeu(Mat.piso(x), Mat.piso(y), Mat.piso(z)) > 10 && ++fase > 0 && alvo == null
                && idade % 40 == 0) {
            ferir(4, null);
        }
        if (alvo == null && idade % 10 == 0) {
            Jogador j = jogadorPerto(26);
            if (j != null && !j.criativo && enxerga(j)) alvo = j;
        }
        if (alvo instanceof Jogador j && j.criativo) alvo = null;
        fase++;
        if (alvo == null) rondar(x + Math.cos(angulo) * 8, mundo.chao(Mat.piso(x), Mat.piso(z)) + 4.5, z + Math.sin(angulo) * 8, 0.55f);
        else cacar();
        angulo += 0.03 * volta;
    }

    private void cacar() {
        int f = fase % 260;
        olharPara(alvo.x, alvo.olhos(), alvo.z, 14);
        if (f < 150) {
            rondar(alvo.x + Math.cos(angulo) * 7, alvo.y + 3.6 + Math.sin(idade * 0.09) * 1.2, alvo.z + Math.sin(angulo) * 7, 0.9f);
            if ((f == 50 || f == 62 || f == 74 || f == 120) && enxerga(alvo)) cuspir();
        } else if (f < 210) {
            rondar(alvo.x, alvo.y + 0.7, alvo.z, 1.25f);
            if (morder(alvo, 4, 0.5, 24)) {
                alvo.fogo = Math.max(alvo.fogo, 70);
                fase += 210 - f;
                mundo.eventos.som("mordida", x, y, z, 1f, 0.8f);
            }
        } else {
            rondar(alvo.x + Math.cos(angulo) * 11, alvo.y + 6, alvo.z + Math.sin(angulo) * 11, 1f);
        }
    }

    private void cuspir() {
        Brasa b = new Brasa(mundo);
        b.dono = this;
        b.posicionar(x, y + 0.3, z);
        b.apontar(alvo.x - x, alvo.y + alvo.altura * 0.5 - y - 0.3, alvo.z - z, 0.62);
        mundo.entrar(b);
        golpe = 0.01f;
        mundo.eventos.som("brasa", x, y, z, 1f, 0.9f + sorteio.real() * 0.2f);
    }

    private void rondar(double px, double py, double pz, float rapidez) {
        float quer = (float) Math.toDegrees(Math.atan2(px - x, -(pz - z)));
        if (alvo == null) giro += Mat.limitar(Mat.anguloCurto(quer - giro), -9, 9);
        double dx = px - x, dy = py - y, dz = pz - z, d = Math.max(0.5, Math.sqrt(dx * dx + dy * dy + dz * dz));
        double f = 0.036 * rapidez;
        vx += dx / d * f;
        vy += dy / d * f + (bateuParede ? 0.05 : 0);
        vz += dz / d * f;
    }

    @Override
    protected boolean imuneAoFogo() {
        return true;
    }

    @Override
    protected double empurrao() {
        return 0.5;
    }

    @Override
    protected void aoPousar(float alt) {}

    @Override
    protected String voz() {
        return "boitata";
    }

    @Override
    protected String vozDeDor() {
        return "boitata_dor";
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(Itens.BRASA, 1, 2);
        if (porJogador && sorteio.chance(0.25f)) cair(Itens.CARVAO, 1, 3);
    }
}
