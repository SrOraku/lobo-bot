package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.item.Itens;
import br.terraguara.mundo.Causo;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;

/** Guardião do Encante: um olho só, boca na barriga, muita raiva. */
public final class Mapinguari extends Criatura {
    public static final int ANDAR = 0, INVESTIR = 1, PISAR = 2, ARREMESSAR = 3, RUGIR = 4;
    /** O que está fazendo e há quantos ticks. */
    public int acao = RUGIR, tempoAcao;
    private int espera = 60;
    private double rumoX, rumoZ;
    private boolean subiu, chamou;

    public Mapinguari(Mundo m) {
        super(m, "mapinguari");
        hostil = true;
        vidaCheia(m.dificuldade >= 3 ? 340 : m.dificuldade == 1 ? 180 : 260);
        largura = 1.9f;
        altura = 3.5f;
        velocidade = 0.19f;
        degrau = 1.05f;
    }

    public boolean furioso() {
        return vida < vidaMax * 0.4f;
    }

    @Override
    public boolean persistente() {
        return true;
    }

    @Override
    protected void decidir() {
        tempoAcao++;
        Jogador j = mundo.jogador;
        if (j == null || !j.vivo()) {
            curar(0.2f);
            vagar(80, 8);
            return;
        }
        alvo = j;
        double d = Math.sqrt(distancia2(j));
        switch (acao) {
            case INVESTIR -> investir();
            case PISAR -> pisar();
            case ARREMESSAR -> arremessar();
            case RUGIR -> rugir();
            default -> {
                olharPara(j.x, j.olhos(), j.z, 10);
                irPara(j.x, j.y, j.z, furioso() ? 1f : 0.8f);
                andar();
                if (d < 7) rumo(j.x, j.z, 0.9f);
                if (morder(j, 7, 1.1, furioso() ? 18 : 28)) {
                    mundo.eventos.som("pancada", x, y, z, 1.5f, 0.7f);
                    j.vy += 0.2;
                }
                if (--espera <= 0) escolher(d);
            }
        }
        if (!chamou && furioso()) {
            chamou = true;
            comecar(RUGIR);
        }
    }

    private void escolher(double d) {
        espera = (furioso() ? 35 : 65) + sorteio.ate(40);
        float r = sorteio.real();
        if (d > 13) comecar(r < 0.65f ? ARREMESSAR : INVESTIR);
        else if (d > 5) comecar(r < 0.4f ? INVESTIR : r < 0.75f ? PISAR : ARREMESSAR);
        else comecar(r < 0.75f ? PISAR : INVESTIR);
    }

    private void comecar(int nova) {
        acao = nova;
        tempoAcao = 0;
        subiu = false;
        parar();
        if (nova == RUGIR) mundo.eventos.som("rugido", x, y, z, 4f, furioso() ? 0.85f : 1f);
        else mundo.eventos.som("mapinguari", x, y, z, 2f, 1f);
    }

    private void terminar() {
        acao = ANDAR;
        tempoAcao = 0;
    }

    /** Raspa o chão, trava a direção e dispara. */
    private void investir() {
        if (tempoAcao < 22) {
            olharPara(alvo.x, alvo.olhos(), alvo.z, 14);
            double dx = alvo.x - x, dz = alvo.z - z, d = Math.max(0.1, Math.hypot(dx, dz));
            rumoX = dx / d;
            rumoZ = dz / d;
            if (tempoAcao % 5 == 0) poeira(4);
            return;
        }
        double v = furioso() ? 0.72 : 0.58;
        vx = rumoX * v;
        vz = rumoZ * v;
        giro = (float) Math.toDegrees(Math.atan2(rumoX, -rumoZ));
        if (tempoAcao % 4 == 0) {
            poeira(3);
            mundo.eventos.som("passo_gigante", x, y, z, 1.5f, 1f);
            mundo.eventos.tremor(0.12f);
        }
        if (encosta(alvo, 0.5) && alvo.ferir(9, this)) {
            alvo.vx += rumoX * 0.7;
            alvo.vz += rumoZ * 0.7;
            alvo.vy = 0.5;
        }
        if (bateuParede) {
            mundo.eventos.tremor(0.5f);
            mundo.eventos.som("quebra_pedra", x, y, z, 2f, 0.6f);
            vx = vz = 0;
            espera = 50;
            terminar();
        } else if (tempoAcao > 46) {
            terminar();
        }
    }

    /** Salta e cai com uma onda de choque; pular na hora certa evita o golpe. */
    private void pisar() {
        if (tempoAcao < 12) return;
        if (!subiu) {
            subiu = true;
            double dx = alvo.x - x, dz = alvo.z - z, d = Math.max(0.1, Math.hypot(dx, dz)), v = Math.min(0.5, d * 0.05);
            vx = dx / d * v;
            vz = dz / d * v;
            vy = 0.62;
            noChao = false;
            return;
        }
        if (!noChao || tempoAcao < 18) return;
        mundo.eventos.som("explosao", x, y, z, 2f, 0.7f);
        mundo.eventos.tremor(0.8f);
        int baixo = mundo.estado(Mat.piso(x), Mat.piso(y - 0.3), Mat.piso(z));
        for (int i = 0; i < 40; i++) {
            double a = i * Math.PI / 20, r = 2 + sorteio.real() * 4;
            mundo.eventos.lascas((baixo & 255) == 0 ? Blocos.SOLO_ENCANTADO : baixo, x + Math.cos(a) * r, y + 0.2, z + Math.sin(a) * r, 2, 0.9f);
        }
        for (Entidade e : mundo.entidades) {
            if (e == this || !(e instanceof Vivo v) || !v.noChao || v.distancia2(this) > 7.5 * 7.5) continue;
            double dx = v.x - x, dz = v.z - z, d = Math.max(0.5, Math.hypot(dx, dz));
            if (!v.ferir(8, this)) continue;
            v.vx += dx / d * 0.5;
            v.vz += dz / d * 0.5;
            v.vy = 0.55;
        }
        terminar();
    }

    private void arremessar() {
        olharPara(alvo.x, alvo.olhos(), alvo.z, 12);
        int n = furioso() ? 3 : 1;
        if (tempoAcao >= 16 && (tempoAcao - 16) % 10 == 0 && (tempoAcao - 16) / 10 < n) {
            Rocha r = new Rocha(mundo);
            r.dono = this;
            r.posicionar(x, y + altura + 0.2, z);
            double t = Math.sqrt(distancia2(alvo)) / 1.05;
            double px = alvo.x + alvo.vx * t * 0.6, pz = alvo.z + alvo.vz * t * 0.6;
            double dx = px - r.x, dy = alvo.y + 0.8 - r.y, dz = pz - r.z, h = Math.hypot(dx, dz);
            r.vx = dx / Math.max(1, t);
            r.vz = dz / Math.max(1, t);
            r.vy = dy / Math.max(1, t) + 0.045 * t / 2 * (h > 3 ? 1.02 : 1);
            mundo.entrar(r);
            golpe = 0.01f;
            mundo.eventos.som("arremesso", x, y, z, 1.5f, 0.8f);
        }
        if (tempoAcao > 20 + n * 10) terminar();
    }

    private void rugir() {
        olharPara(alvo.x, alvo.olhos(), alvo.z, 10);
        if (tempoAcao % 3 == 0) mundo.eventos.tremor(0.3f);
        if (tempoAcao > 10 && tempoAcao < 30 && alvo.distancia2(this) < 100) {
            double dx = alvo.x - x, dz = alvo.z - z, d = Math.max(1, Math.hypot(dx, dz));
            alvo.vx += dx / d * 0.055;
            alvo.vz += dz / d * 0.055;
        }
        for (int i = 0; i < 3; i++) {
            mundo.eventos.particula(Eventos.Particula.SOPRO, x + sorteio.normal(), y + 1.6, z + sorteio.normal(), sorteio.normal() * 0.2, 0.03, sorteio.normal() * 0.2);
        }
        if (tempoAcao == 30 && furioso() && mundo.contarPerto(x, y, z, 40, "marimbondo") < 4) {
            for (int i = 0; i < 2 + (mundo.dificuldade > 2 ? 1 : 0); i++) {
                Criatura c = Fabrica.criar("marimbondo", mundo);
                c.posicionar(x + sorteio.normal() * 3, y + 5, z + sorteio.normal() * 3);
                c.alvo = alvo;
                mundo.entrar(c);
            }
        }
        if (tempoAcao > 40) terminar();
    }

    private void poeira(int n) {
        for (int i = 0; i < n; i++) {
            mundo.eventos.particula(Eventos.Particula.POEIRA, x + sorteio.normal(), y + 0.2, z + sorteio.normal(), sorteio.normal() * 0.04, 0.05, sorteio.normal() * 0.04);
        }
    }

    @Override
    protected double empurrao() {
        return 0.06;
    }

    @Override
    protected float reduzir(float dano, Entidade autor) {
        if (acao == INVESTIR && tempoAcao >= 22) dano *= 0.6f;
        return autor == null ? dano * 0.3f : dano;
    }

    @Override
    protected boolean imuneAoFogo() {
        return true;
    }

    @Override
    protected void aoPousar(float alt) {}

    @Override
    protected float passoSonoro() {
        return 2.2f;
    }

    @Override
    protected void somDePasso() {
        mundo.eventos.som("passo_gigante", x, y, z, 1.2f, 0.9f + sorteio.real() * 0.2f);
        mundo.eventos.tremor(0.08f);
    }

    @Override
    protected String voz() {
        return "mapinguari";
    }

    @Override
    protected String vozDeDor() {
        return sorteio.chance(0.4f) ? "mapinguari" : null;
    }

    @Override
    protected void aoMorrer(Entidade autor) {
        super.aoMorrer(autor);
        mundo.eventos.som("vitoria", x, y + 2, z, 3f, 1f);
        mundo.eventos.tremor(1f);
        mundo.eventos.causo(Causo.MAPINGUARI);
        for (int i = 0; i < 80; i++) {
            mundo.eventos.particula(Eventos.Particula.ENCANTO, x + sorteio.normal() * 1.5, y + sorteio.real() * altura, z + sorteio.normal() * 1.5,
                    sorteio.normal() * 0.06, 0.05 + sorteio.real() * 0.08, sorteio.normal() * 0.06);
        }
    }

    @Override
    protected void soltar(boolean porJogador) {
        cair(Itens.CORACAO, 1, 1);
        cair(Itens.TOPAZIO, 4, 7);
        cair(Itens.LINGOTE_OURO, 5, 9);
    }
}
