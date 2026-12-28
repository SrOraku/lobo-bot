package br.terraguara.mundo;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.Entidade;
import br.terraguara.util.Dir;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Energia dos fios de cobre. A força nasce com 15 em alavancas, botões, placas e inversores e perde 1 por fio.
 * Um bloco sólido encostado numa fonte passa a energia adiante.
 */
final class Circuitos {
    private static boolean calculando;

    private Circuitos() {}

    record P(int x, int y, int z) {
        P em(int f) {
            return new P(x + Dir.X[f], y + Dir.Y[f], z + Dir.Z[f]);
        }
    }

    /** Face em que alavancas, botões e inversores estão presos. */
    static int faceDeApoio(int variacao) {
        int p = variacao & 7;
        return p == 0 ? Dir.BAIXO : Dir.LADO_FACE[p - 1 & 3];
    }

    private static boolean fonteLigada(int estado) {
        int v = estado >> 8;
        return switch (estado & 255) {
            case Blocos.ALAVANCA, Blocos.BOTAO -> (v & 8) != 0;
            case Blocos.INVERSOR -> (v & 8) == 0;
            case Blocos.PLACA -> (v & 1) != 0;
            default -> false;
        };
    }

    /** Uma fonte em (x,y,z) alimenta diretamente a posição que está na direção f? */
    private static boolean alimenta(Mundo m, int x, int y, int z, int f) {
        int e = m.estado(x, y, z);
        if (!fonteLigada(e)) return false;
        return (e & 255) != Blocos.INVERSOR || faceDeApoio(e >> 8) != f;
    }

    /** Bloco sólido que recebeu energia forte: apoio de alavanca, botão ou placa, ou bloco em cima de um inversor. */
    private static boolean fortementeEnergizado(Mundo m, int x, int y, int z) {
        if (!m.opaco(x, y, z)) return false;
        for (int f = 0; f < 6; f++) {
            int nx = x + Dir.X[f], ny = y + Dir.Y[f], nz = z + Dir.Z[f], e = m.estado(nx, ny, nz), id = e & 255;
            if (!fonteLigada(e)) continue;
            if (id == Blocos.INVERSOR) {
                if (f == Dir.BAIXO) return true;
            } else if (id == Blocos.PLACA) {
                if (f == Dir.CIMA) return true;
            } else if (faceDeApoio(e >> 8) == Dir.oposta(f)) {
                return true;
            }
        }
        return false;
    }

    private static boolean energizado(Mundo m, int x, int y, int z) {
        if (!m.opaco(x, y, z)) return false;
        if (fortementeEnergizado(m, x, y, z)) return true;
        int cima = m.estado(x, y + 1, z);
        if ((cima & 255) == Blocos.FIO_COBRE && cima >> 8 > 0) return true;
        for (int l = 0; l < 4; l++) {
            int e = m.estado(x + Dir.LADO_X[l], y, z + Dir.LADO_Z[l]);
            if ((e & 255) == Blocos.FIO_COBRE && e >> 8 > 0) return true;
        }
        return false;
    }

    /** Um aparelho nesta posição está recebendo energia? */
    static boolean recebe(Mundo m, int x, int y, int z) {
        for (int f = 0; f < 6; f++) {
            int nx = x + Dir.X[f], ny = y + Dir.Y[f], nz = z + Dir.Z[f], e = m.estado(nx, ny, nz);
            if (alimenta(m, nx, ny, nz, Dir.oposta(f))) return true;
            if ((e & 255) == Blocos.FIO_COBRE && e >> 8 > 0 && f != Dir.BAIXO) return true;
            if (energizado(m, nx, ny, nz)) return true;
        }
        return false;
    }

    /** O bloco de apoio do inversor está energizado por outra coisa que não ele mesmo? */
    static boolean apoioEnergizado(Mundo m, int x, int y, int z, int variacao) {
        int f = faceDeApoio(variacao);
        return energizado(m, x + Dir.X[f], y + Dir.Y[f], z + Dir.Z[f]);
    }

    private static int forcaExterna(Mundo m, P p) {
        for (int f = 0; f < 6; f++) {
            P v = p.em(f);
            if (alimenta(m, v.x, v.y, v.z, Dir.oposta(f)) || fortementeEnergizado(m, v.x, v.y, v.z)) return 15;
        }
        return 0;
    }

    private static List<P> ligados(Mundo m, P p) {
        List<P> r = new ArrayList<>(4);
        boolean tetoLivre = !m.opaco(p.x, p.y + 1, p.z);
        for (int l = 0; l < 4; l++) {
            int nx = p.x + Dir.LADO_X[l], nz = p.z + Dir.LADO_Z[l];
            if (m.id(nx, p.y, nz) == Blocos.FIO_COBRE) r.add(new P(nx, p.y, nz));
            else if (m.opaco(nx, p.y, nz)) {
                if (tetoLivre && m.id(nx, p.y + 1, nz) == Blocos.FIO_COBRE) r.add(new P(nx, p.y + 1, nz));
            } else if (m.id(nx, p.y - 1, nz) == Blocos.FIO_COBRE) {
                r.add(new P(nx, p.y - 1, nz));
            }
        }
        return r;
    }

    /** Recalcula de uma vez toda a rede de fios ligada a uma posição. */
    static void recalcular(Mundo m, int x, int y, int z) {
        if (calculando || m.id(x, y, z) != Blocos.FIO_COBRE) return;
        Map<P, Integer> forca = new HashMap<>();
        List<P> rede = new ArrayList<>();
        ArrayDeque<P> abertos = new ArrayDeque<>();
        P inicio = new P(x, y, z);
        forca.put(inicio, 0);
        abertos.add(inicio);
        while (!abertos.isEmpty() && rede.size() < 2048) {
            P p = abertos.poll();
            rede.add(p);
            for (P v : ligados(m, p)) if (forca.putIfAbsent(v, 0) == null) abertos.add(v);
        }
        List<List<P>> niveis = new ArrayList<>();
        for (int i = 0; i <= 15; i++) niveis.add(new ArrayList<>());
        for (P p : rede) {
            int f = forcaExterna(m, p);
            if (f == 0) continue;
            forca.put(p, f);
            niveis.get(f).add(p);
        }
        for (int n = 15; n > 1; n--) {
            for (P p : niveis.get(n)) {
                if (forca.get(p) != n) continue;
                for (P v : ligados(m, p)) {
                    if (forca.getOrDefault(v, 99) >= n - 1) continue;
                    forca.put(v, n - 1);
                    niveis.get(n - 1).add(v);
                }
            }
        }
        List<P> mudaram = new ArrayList<>();
        calculando = true;
        try {
            for (P p : rede) {
                int novo = Blocos.estado(Blocos.FIO_COBRE, forca.get(p));
                if (m.estado(p.x, p.y, p.z) != novo && m.definir(p.x, p.y, p.z, novo, false)) mudaram.add(p);
            }
        } finally {
            calculando = false;
        }
        for (P p : mudaram) {
            m.avisarVizinhos(p.x, p.y, p.z);
            for (int f = 0; f < 6; f++) if (f != Dir.CIMA && m.opaco(p.x + Dir.X[f], p.y + Dir.Y[f], p.z + Dir.Z[f])) {
                m.avisarVizinhos(p.x + Dir.X[f], p.y + Dir.Y[f], p.z + Dir.Z[f]);
            }
        }
    }

    /** Avisa ao redor da fonte e também ao redor do bloco em que ela está presa. */
    static void avisarFonte(Mundo m, int x, int y, int z, int faceApoio) {
        m.avisarVizinhos(x, y, z);
        m.avisarVizinhos(x + Dir.X[faceApoio], y + Dir.Y[faceApoio], z + Dir.Z[faceApoio]);
    }

    /** Atualiza um aparelho depois que algo mudou em volta. */
    static void atualizar(Mundo m, int x, int y, int z, int e) {
        int id = e & 255, v = e >> 8;
        switch (id) {
            case Blocos.FIO_COBRE -> recalcular(m, x, y, z);
            case Blocos.INVERSOR -> {
                if (apoioEnergizado(m, x, y, z, v) == ((v & 8) == 0)) m.agendar(x, y, z, 2);
            }
            case Blocos.LAMPADA -> {
                boolean liga = recebe(m, x, y, z);
                if (liga != ((v & 1) != 0)) {
                    m.definir(x, y, z, Blocos.estado(id, liga ? 1 : 0));
                    if (liga) m.eventos.causo(Causo.LAMPADA);
                }
            }
            case Blocos.PORTA -> {
                boolean liga = recebe(m, x, y, z) || recebe(m, x, (v & 8) != 0 ? y - 1 : y + 1, z);
                boolean ligada = (v & 32) != 0;
                if (liga != ligada) moverPorta(m, x, y, z, liga, true);
            }
            case Blocos.ALCAPAO -> {
                boolean liga = recebe(m, x, y, z);
                if (liga != ((v & 32) != 0)) {
                    m.definir(x, y, z, Blocos.estado(id, liga ? v | 36 : v & ~36));
                    m.eventos.som("porta", x + 0.5, y + 0.5, z + 0.5, 0.8f, liga ? 1.1f : 0.95f);
                }
            }
            case Blocos.BARRIL_POLVORA -> {
                if (recebe(m, x, y, z)) Regras.acenderBarril(m, x, y, z);
            }
            case Blocos.TAMBOR -> {
                boolean liga = recebe(m, x, y, z);
                if (liga != ((v & 128) != 0)) {
                    m.definir(x, y, z, Blocos.estado(id, liga ? v | 128 : v & 127), false);
                    if (liga) tocar(m, x, y, z, v & 31);
                }
            }
            case Blocos.EMPURRADOR -> {
                if (recebe(m, x, y, z) != ((v & 8) != 0)) m.agendar(x, y, z, 1);
            }
            default -> { }
        }
    }

    static void tocar(Mundo m, int x, int y, int z, int nota) {
        Bloco base = m.bloco(x, y - 1, z);
        String som = switch (base.material) {
            case MADEIRA -> "nota_viola";
            case PEDRA -> "nota_marimba";
            case METAL -> "nota_agogo";
            case AREIA -> "nota_chocalho";
            case VIDRO -> "nota_sino";
            default -> "nota_tambor";
        };
        m.eventos.som(som, x + 0.5, y + 0.5, z + 0.5, 1.4f, (float) Math.pow(2, (nota - 12) / 12.0));
        m.eventos.particula(Eventos.Particula.NOTA, x + 0.5, y + 1.2, z + 0.5, nota / 24.0, 0, 0);
    }

    /** Abre ou fecha as duas metades de uma porta. */
    static void moverPorta(Mundo m, int x, int y, int z, boolean abrir, boolean porEnergia) {
        int by = (m.estado(x, y, z) >> 8 & 8) != 0 ? y - 1 : y;
        for (int i = 0; i < 2; i++) {
            int e = m.estado(x, by + i, z);
            if ((e & 255) != Blocos.PORTA) continue;
            int v = e >> 8;
            v = abrir ? v | 4 : v & ~4;
            if (porEnergia) v = abrir ? v | 32 : v & ~32;
            m.definir(x, by + i, z, Blocos.estado(Blocos.PORTA, v), false);
        }
        m.eventos.som("porta", x + 0.5, y + 0.5, z + 0.5, 0.9f, abrir ? 1.05f : 0.9f);
    }

    // ------------------------------------------------------------------ empurrador

    private static boolean imovel(int id) {
        Bloco b = Blocos.de(id);
        return b.dureza < 0 && b.forma != br.terraguara.bloco.Forma.LIQUIDO || id == Blocos.VIDRO_VULCANICO || id == Blocos.EMPURRADOR_BRACO
                || EntidadeBloco.paraBloco(id) != null || id == Blocos.PORTA || id == Blocos.REDE;
    }

    static void mover(Mundo m, int x, int y, int z) {
        int v = m.estado(x, y, z) >> 8, face = v & 7;
        boolean liga = recebe(m, x, y, z), estendido = (v & 8) != 0;
        if (liga == estendido) return;
        int dx = Dir.X[face], dy = Dir.Y[face], dz = Dir.Z[face];
        if (liga) {
            if (!empurrar(m, x + dx, y + dy, z + dz, dx, dy, dz)) return;
            m.definir(x, y, z, Blocos.estado(Blocos.EMPURRADOR, v | 8), false);
            m.definir(x + dx, y + dy, z + dz, Blocos.estado(Blocos.EMPURRADOR_BRACO, face));
        } else {
            m.definir(x, y, z, Blocos.estado(Blocos.EMPURRADOR, v & 7), false);
            if (m.id(x + dx, y + dy, z + dz) == Blocos.EMPURRADOR_BRACO) m.definir(x + dx, y + dy, z + dz, 0);
        }
        m.eventos.som("empurrador", x + 0.5, y + 0.5, z + 0.5, 0.9f, liga ? 1f : 0.85f);
    }

    private static boolean empurrar(Mundo m, int x, int y, int z, int dx, int dy, int dz) {
        int n = 0;
        while (true) {
            int cx = x + dx * n, cy = y + dy * n, cz = z + dz * n;
            if (cy < 1 || cy >= Chunk.ALTURA || !m.carregado(cx, cz)) return false;
            int e = m.estado(cx, cy, cz);
            Bloco b = Blocos.de(e);
            if ((e & 255) == Blocos.EMPURRADOR && (e >> 8 & 8) != 0) return false;
            if (!b.solido && !b.encharcado) {
                if ((e & 255) == Blocos.PORTAL) return false;
                if ((e & 255) != 0 && b.forma != br.terraguara.bloco.Forma.LIQUIDO) m.quebrar(cx, cy, cz, null, true);
                break;
            }
            if (imovel(e & 255) || ++n > 8) return false;
        }
        for (int i = n; i > 0; i--) {
            int e = m.estado(x + dx * (i - 1), y + dy * (i - 1), z + dz * (i - 1));
            m.definir(x + dx * i, y + dy * i, z + dz * i, e);
        }
        m.definir(x, y, z, 0);
        for (Entidade ent : new ArrayList<>(m.entidades)) {
            for (int i = 0; i <= n; i++) {
                double bx = x + dx * i, by = y + dy * i, bz = z + dz * i;
                if (ent.toca(bx, by, bz, bx + 1, by + 1, bz + 1)) {
                    ent.mover(dx, dy, dz);
                    if (dy > 0) ent.vy = Math.max(ent.vy, 0.42);
                    break;
                }
            }
        }
        return true;
    }
}
