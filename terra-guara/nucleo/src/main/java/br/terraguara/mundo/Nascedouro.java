package br.terraguara.mundo;

import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.Criatura;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Fabrica;
import br.terraguara.util.Mat;
import br.terraguara.util.Sorteio;

/** Povoa o mundo: criaturas do breu nascem no escuro; animais reaparecem aos poucos nos campos. */
final class Nascedouro {
    private static final int MAX_HOSTIS = 22, MAX_MANSOS = 16;

    private final Mundo m;

    Nascedouro(Mundo m) {
        this.m = m;
    }

    void tick() {
        if (m.jogador == null) return;
        if (m.relogio % 10 == 0 && m.dificuldade > 0) hostis();
        if (m.relogio % 400 == 0) mansos();
    }

    private int contar(boolean hostis) {
        int n = 0;
        for (Entidade e : m.entidades) if (e instanceof Criatura c && c.hostil == hostis) n++;
        return n;
    }

    private void hostis() {
        if (contar(true) >= MAX_HOSTIS * (m.dificuldade + 1) / 3) return;
        Sorteio s = m.sorteio;
        for (int t = 0; t < 4; t++) {
            double a = s.real() * Math.PI * 2, d = 24 + s.real() * 34;
            int x = Mat.piso(m.jogador.x + Math.cos(a) * d), z = Mat.piso(m.jogador.z + Math.sin(a) * d);
            if (!m.carregado(x, z)) continue;
            int y = s.chance(0.45f) ? m.chao(x, z) : Mat.piso(m.jogador.y) + s.entre(-22, 14);
            while (y > 2 && y < Chunk.ALTURA && !m.cabeEmPe(x, y, z) && y > m.jogador.y - 34) y--;
            if (!m.cabeEmPe(x, y, z)) continue;
            if (m.dimensao == Mundo.ENCANTE) {
                if (Math.hypot(x, z) > 34 && Math.hypot(x, z - GeradorEncante.CHEGADA_Z) > 20 && s.chance(0.35f)) nascer(s.chance(0.6f) ? "boitata" : "marimbondo", x, y + 2, z);
                continue;
            }
            if (m.luzBloco(x, y, z) > 0 || m.luzTotal(x, y, z) > s.ate(6)) continue;
            boolean caverna = m.luzCeu(x, y, z) < 4;
            Bioma b = m.bioma(x, z);
            String tipo;
            if (caverna) tipo = s.chance(0.45f) ? "corpo_seco" : s.chance(0.6f) ? "bufo" : "marimbondo";
            else if (s.chance(0.12f)) tipo = "boitata";
            else if (b == Bioma.MATA && s.chance(0.4f)) tipo = "marimbondo";
            else tipo = s.chance(0.85f) ? "corpo_seco" : "bufo";
            int grupo = tipo.equals("corpo_seco") ? s.entre(1, 3) : 1;
            for (int i = 0; i < grupo; i++) {
                int gx = x + (i == 0 ? 0 : s.entre(-2, 2)), gz = z + (i == 0 ? 0 : s.entre(-2, 2));
                if (m.cabeEmPe(gx, y, gz)) nascer(tipo, gx, tipo.equals("boitata") ? y + 3 : y, gz);
            }
            return;
        }
    }

    private void mansos() {
        if (m.dimensao != Mundo.TERRA || contar(false) >= MAX_MANSOS) return;
        Sorteio s = m.sorteio;
        double a = s.real() * Math.PI * 2, d = 30 + s.real() * 30;
        int x = Mat.piso(m.jogador.x + Math.cos(a) * d), z = Mat.piso(m.jogador.z + Math.sin(a) * d);
        if (!m.carregado(x, z)) return;
        int y = m.chao(x, z), baixo = m.id(x, y - 1, z);
        if (baixo == Blocos.AGUA) {
            if (m.id(x, y - 4, z) == Blocos.AGUA) for (int i = 0; i < 3; i++) nascer("tambaqui", x, y - 3, z);
            return;
        }
        if (baixo != Blocos.GRAMA && baixo != Blocos.SERRAPILHEIRA && baixo != Blocos.TERRA_SECA || m.luzTotal(x, y, z) < 9) return;
        String tipo = switch (m.bioma(x, z)) {
            case PANTANAL -> s.chance(0.7f) ? "capivara" : "arara";
            case MATA -> s.chance(0.6f) ? "arara" : "capivara";
            case CERRADO, CHAPADA, CAATINGA -> s.chance(0.6f) ? "ema" : s.chance(0.6f) ? "capivara" : "guara";
            default -> s.chance(0.5f) ? "capivara" : "ema";
        };
        for (int i = 0; i < 2; i++) if (m.cabeEmPe(x + i, y, z)) nascer(tipo, x + i, tipo.equals("arara") ? y + 4 : y, z);
    }

    private void nascer(String tipo, int x, int y, int z) {
        Criatura c = Fabrica.criar(tipo, m);
        c.posicionar(x + 0.5, y, z + 0.5);
        c.giro = c.giroAntes = m.sorteio.real() * 360;
        m.entrar(c);
    }
}
