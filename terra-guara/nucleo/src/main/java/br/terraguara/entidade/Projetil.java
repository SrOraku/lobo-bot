package br.terraguara.entidade;

import br.terraguara.mundo.Mundo;

/** Base do que é atirado: voa, acerta blocos ou entidades e aponta para onde vai. */
public abstract class Projetil extends Entidade {
    public Entidade dono;
    protected float peso = 0.05f, arrasto = 0.99f;
    private final Mira mira = new Mira();

    protected Projetil(Mundo m) {
        super(m);
        largura = altura = 0.25f;
    }

    /** Lança a partir dos olhos de alguém, na direção em que a pessoa olha. */
    public void lancar(Vivo quem, float giroGraus, float inclinaGraus, double forca, double espalha) {
        dono = quem;
        double g = Math.toRadians(giroGraus), i = Math.toRadians(inclinaGraus);
        double dx = Math.sin(g) * Math.cos(i), dy = -Math.sin(i), dz = -Math.cos(g) * Math.cos(i);
        posicionar(quem.x + dx * 0.3, quem.olhos() - 0.12 + dy * 0.3, quem.z + dz * 0.3);
        apontar(dx + mundo.sorteio.normal() * espalha, dy + mundo.sorteio.normal() * espalha, dz + mundo.sorteio.normal() * espalha, forca);
    }

    public void apontar(double dx, double dy, double dz, double forca) {
        double n = Math.max(1e-6, Math.sqrt(dx * dx + dy * dy + dz * dz));
        vx = dx / n * forca;
        vy = dy / n * forca;
        vz = dz / n * forca;
        virar();
        giroAntes = giro;
        inclinaAntes = inclina;
    }

    private void virar() {
        double h = Math.sqrt(vx * vx + vz * vz);
        if (h + Math.abs(vy) < 1e-4) return;
        giro = (float) Math.toDegrees(Math.atan2(vx, -vz));
        inclina = (float) -Math.toDegrees(Math.atan2(vy, h));
    }

    @Override
    protected void tick() {
        double v = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (idade > 1200) removida = true;
        if (v > 1e-4) {
            mira.ignorarTambem = this;
            mira.lancar(mundo, x, y, z, vx / v, vy / v, vz / v, v, false, idade < 6 ? dono : null);
            if (mira.tipo == Mira.ENTIDADE) {
                x = mira.px;
                y = mira.py;
                z = mira.pz;
                aoAcertar(mira.entidade);
                if (removida) return;
            } else if (mira.tipo == Mira.BLOCO && mundo.bloco(mira.x, mira.y, mira.z).solido) {
                x = mira.px;
                y = mira.py;
                z = mira.pz;
                aoBater(mira);
                return;
            }
        }
        x += vx;
        y += vy;
        z += vz;
        double f = naAgua ? 0.7 : arrasto;
        vx *= f;
        vy = vy * f - peso;
        vz *= f;
        virar();
    }

    protected abstract void aoAcertar(Entidade e);

    protected abstract void aoBater(Mira onde);

    @Override
    public boolean miravel() {
        return false;
    }

    @Override
    public boolean persistente() {
        return false;
    }

    @Override
    public String nomeSalvo() {
        return "";
    }
}
