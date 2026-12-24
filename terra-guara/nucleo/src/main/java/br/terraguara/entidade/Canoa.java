package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;

/** Canoa de tronco. Rema na direção do controle de quem está dentro. */
public final class Canoa extends Entidade {
    /** Avanço dos remos, para o desenho. */
    public float remada, remadaAntes;
    public int balanco;
    private float estrago;

    public Canoa(Mundo m) {
        super(m);
        largura = 1.3f;
        altura = 0.55f;
        degrau = 0.3f;
    }

    @Override
    protected void tick() {
        remadaAntes = remada;
        if (balanco > 0) balanco--;
        estrago = Math.max(0, estrago - 0.02f);
        int bx = Mat.piso(x), bz = Mat.piso(z);
        double nivel = -1;
        for (int by = Mat.piso(y - 0.3); by <= Mat.piso(y + 0.6); by++) {
            if (Blocos.AGUADO[mundo.id(bx, by, bz)]) nivel = by + 0.88;
        }
        boolean agua = nivel > 0 && y < nivel + 0.1;
        if (agua) vy += (nivel - 0.18 - y) * 0.12 - vy * 0.3;
        else vy -= 0.05;
        if (passageiro instanceof Vivo v && v.vivo()) {
            double forca = Math.min(1, Math.hypot(v.frente, v.lado));
            if (forca > 0.1) {
                float quer = v.giro + (float) Math.toDegrees(Math.atan2(v.lado, v.frente));
                giro += Mat.limitar(Mat.anguloCurto(quer - giro), -5, 5);
                double alinhado = Math.max(0, Math.cos(Math.toRadians(Mat.anguloCurto(quer - giro))));
                double f = (agua ? 0.034 : 0.006) * forca * alinhado, r = Math.toRadians(giro);
                vx += Math.sin(r) * f;
                vz -= Math.cos(r) * f;
                remada += 0.17f * (float) forca;
                if (agua && (int) (remada / Math.PI) != (int) (remadaAntes / Math.PI)) mundo.eventos.som("remo", x, y, z, 0.6f, 0.9f + mundo.sorteio.real() * 0.2f);
            }
        }
        if (agua) {
            double[] f = new double[2];
            mundo.correnteza(bx, Mat.piso(nivel - 0.2), bz, f);
            vx += f[0] * 0.01;
            vz += f[1] * 0.01;
        }
        mover(vx, vy, vz);
        double a = agua ? 0.93 : noChao ? 0.6 : 0.97;
        vx *= a;
        vz *= a;
    }

    @Override
    public double assento() {
        return 0.12;
    }

    @Override
    public boolean usar(Jogador j) {
        if (passageiro != null || j.agachado) return false;
        j.montar(this);
        return true;
    }

    @Override
    public boolean ferir(float dano, Entidade autor) {
        balanco = 10;
        estrago += dano;
        mundo.eventos.som("bate_madeira", x, y, z, 1f, 1f);
        if (estrago < 3 && !(autor instanceof Jogador j && j.criativo)) return true;
        removida = true;
        if (passageiro != null) passageiro.desmontar();
        if (!(autor instanceof Jogador j) || !j.criativo) mundo.soltarItem(x, y + 0.3, z, new Pilha(Itens.CANOA, 1));
        mundo.eventos.som("quebra_madeira", x, y, z, 1f, 1f);
        return true;
    }

    @Override
    public String nomeSalvo() {
        return "canoa";
    }
}
