package br.terraguara.mundo;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Forma;
import br.terraguara.bloco.Formas;
import br.terraguara.entidade.Canoa;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Vivo;
import br.terraguara.util.Caixas;
import br.terraguara.util.Dir;
import br.terraguara.util.Mat;

/** Decide onde e em que posição um bloco fica quando alguém o coloca. */
public final class Colocacao {
    private static final Caixas CAIXAS = new Caixas();

    private Colocacao() {}

    /**
     * Coloca {@code estado} encostado na face atingida.
     *
     * @param alt altura do toque dentro do bloco atingido, de 0 a 1
     * @param giro para onde a pessoa olha, em graus
     * @return true se algo foi colocado
     */
    public static boolean colocar(Mundo m, int x, int y, int z, int face, double alt, float giro, float inclina, int estado) {
        int alvo = m.estado(x, y, z), id = estado & 255;
        if (juntarLajes(m, x, y, z, face, alvo, estado)) return true;
        if (id == Blocos.CORDA && (alvo & 255) == Blocos.CORDA) return esticarCorda(m, x, y, z, alvo);
        boolean noLugar = Blocos.de(alvo).substituivel && (alvo & 255) != id;
        int px = noLugar ? x : x + Dir.X[face], py = noLugar ? y : y + Dir.Y[face], pz = noLugar ? z : z + Dir.Z[face];
        if (noLugar) {
            face = Dir.CIMA;
            alt = 0;
        } else if (juntarLajes(m, px, py, pz, -1, m.estado(px, py, pz), estado)) {
            return true;
        }
        if (py < 1 || py >= Chunk.ALTURA || !m.carregado(px, pz)) return false;
        int atual = m.estado(px, py, pz);
        Bloco dentro = Blocos.de(atual), novo = Blocos.de(id);
        if (!dentro.substituivel && !(novo.encharcado && dentro.id == Blocos.AGUA)) return false;
        if (novo.encharcado && dentro.id != Blocos.AGUA) return false;
        int lado = Dir.ladoDoGiro(giro);
        int e = orientar(m, px, py, pz, face, alt, lado, inclina, estado);
        if (e < 0 || !cabe(m, px, py, pz, e)) return false;
        switch (id) {
            case Blocos.PORTA -> {
                if (!porPorta(m, px, py, pz, lado)) return false;
            }
            case Blocos.REDE -> {
                int hx = px + Dir.LADO_X[lado], hz = pz + Dir.LADO_Z[lado];
                if (!m.bloco(hx, py, hz).substituivel || !m.carregado(hx, hz) || !cabe(m, hx, py, hz, e)) return false;
                m.definir(px, py, pz, Blocos.estado(id, lado), false);
                m.definir(hx, py, hz, Blocos.estado(id, lado | 4), false);
                m.avisarVizinhos(px, py, pz);
                m.avisarVizinhos(hx, py, hz);
            }
            default -> {
                if (!Regras.podeFicar(m, px, py, pz, e)) return false;
                m.definir(px, py, pz, e);
            }
        }
        m.eventos.som("coloca_" + novo.material.name().toLowerCase(java.util.Locale.ROOT), px + 0.5, py + 0.5, pz + 0.5, 0.9f, 0.9f + m.sorteio.real() * 0.2f);
        return true;
    }

    /** Duas lajes iguais no mesmo lugar viram um bloco inteiro. {@code face} -1 = o espaço ao lado do bloco tocado. */
    private static boolean juntarLajes(Mundo m, int x, int y, int z, int face, int alvo, int estado) {
        int id = estado & 255, va = alvo >> 8, vn = estado >> 8;
        if (id != Blocos.LAJE_MADEIRA && id != Blocos.LAJE_PEDRA || (alvo & 255) != id || (va & 6) != (vn & 6)) return false;
        boolean topo = (va & 1) != 0;
        if (face >= 0 && !(face == Dir.CIMA && !topo || face == Dir.BAIXO && topo)) return false;
        int material = vn >> 1 & 3;
        int cheio = id == Blocos.LAJE_MADEIRA ? Blocos.TABUA_IPE + material
                : new int[] {Blocos.PEDRA, Blocos.TIJOLO, Blocos.PEDRA_LAVRADA, Blocos.TELHA}[material];
        if (!cabe(m, x, y, z, cheio)) return false;
        m.definir(x, y, z, cheio);
        m.eventos.som("coloca_" + Blocos.de(cheio).material.name().toLowerCase(java.util.Locale.ROOT), x + 0.5, y + 0.5, z + 0.5, 0.9f, 1f);
        return true;
    }

    private static boolean esticarCorda(Mundo m, int x, int y, int z, int estado) {
        while (y > 1 && m.id(x, y, z) == Blocos.CORDA) y--;
        Bloco b = m.bloco(x, y, z);
        if (!b.substituivel || b.forma == Forma.LIQUIDO && b.id == Blocos.LAVA) return false;
        m.definir(x, y, z, estado);
        m.eventos.som("coloca_tecido", x + 0.5, y + 0.5, z + 0.5, 0.8f, 1f);
        return true;
    }

    private static boolean porPorta(Mundo m, int x, int y, int z, int lado) {
        if (y + 1 >= Chunk.ALTURA || !m.bloco(x, y + 1, z).substituivel || !m.opaco(x, y - 1, z)) return false;
        int esq = lado + 3 & 3, dir = lado + 1 & 3;
        boolean portaEsq = m.id(x + Dir.LADO_X[esq], y, z + Dir.LADO_Z[esq]) == Blocos.PORTA;
        boolean portaDir = m.id(x + Dir.LADO_X[dir], y, z + Dir.LADO_Z[dir]) == Blocos.PORTA;
        boolean paredeDir = m.opaco(x + Dir.LADO_X[dir], y, z + Dir.LADO_Z[dir]), paredeEsq = m.opaco(x + Dir.LADO_X[esq], y, z + Dir.LADO_Z[esq]);
        boolean naEsquerda = !portaEsq && (portaDir || paredeEsq || !paredeDir);
        int v = lado | (naEsquerda ? 16 : 0);
        m.definir(x, y, z, Blocos.estado(Blocos.PORTA, v), false);
        m.definir(x, y + 1, z, Blocos.estado(Blocos.PORTA, v | 8), false);
        m.avisarVizinhos(x, y, z);
        m.avisarVizinhos(x, y + 1, z);
        return true;
    }

    /** Escolhe a variação conforme a face tocada e a direção do olhar; -1 se não há posição possível. */
    private static int orientar(Mundo m, int x, int y, int z, int face, double alt, int lado, float inclina, int estado) {
        int id = estado & 255, v = estado >> 8;
        Bloco b = Blocos.de(id);
        if (Blocos.ehTronco(id)) return Blocos.estado(id, face <= 1 ? 1 : face >= 4 ? 2 : 0);
        if (Blocos.ehFolha(id)) return Blocos.estado(id, 1);
        boolean emCima = face == Dir.BAIXO || face != Dir.CIMA && alt > 0.5;
        int frente = lado + 2 & 3;
        return switch (b.forma) {
            case LAJE -> Blocos.estado(id, v & 6 | (emCima ? 1 : 0));
            case ESCADA -> Blocos.estado(id, v & 24 | (emCima ? 4 : 0) | lado);
            case TOCHA, ALAVANCA, BOTAO -> preso(m, x, y, z, face, id);
            case LAMPIAO -> {
                int quer = face == Dir.BAIXO ? 1 : 0;
                yield Blocos.estado(id, Regras.podeFicar(m, x, y, z, Blocos.estado(id, quer)) ? quer : quer ^ 1);
            }
            case ALCAPAO -> Blocos.estado(id, (face == Dir.BAIXO || face == Dir.CIMA ? lado : Dir.FACE_LADO[Dir.oposta(face)]) | (emCima ? 8 : 0));
            case ESCADA_DE_MAO, CIPO -> encostado(m, x, y, z, face, lado, id);
            case BAU -> Blocos.estado(id, frente);
            case BANDEIRINHA -> Blocos.estado(id, lado & 1);
            default -> switch (id) {
                case Blocos.FORNO -> Blocos.estado(id, frente);
                case Blocos.EMPURRADOR -> Blocos.estado(id, inclina > 50 ? Dir.CIMA : inclina < -50 ? Dir.BAIXO : Dir.LADO_FACE[frente]);
                default -> estado;
            };
        };
    }

    private static int preso(Mundo m, int x, int y, int z, int face, int id) {
        int[] ordem = new int[6];
        int n = 0;
        if (face == Dir.CIMA) ordem[n++] = 0;
        else if (face != Dir.BAIXO) ordem[n++] = Dir.FACE_LADO[Dir.oposta(face)] + 1;
        ordem[n++] = 0;
        for (int l = 1; l <= 4; l++) ordem[n++] = l;
        for (int i = 0; i < n; i++) {
            int e = Blocos.estado(id, ordem[i]);
            if (Regras.podeFicar(m, x, y, z, e)) return e;
        }
        return -1;
    }

    private static int encostado(Mundo m, int x, int y, int z, int face, int lado, int id) {
        int cima = m.estado(x, y + 1, z);
        if (face == Dir.BAIXO && (cima & 255) == id) return cima;
        int quer = face == Dir.CIMA || face == Dir.BAIXO ? lado : Dir.FACE_LADO[Dir.oposta(face)];
        for (int i = 0; i < 4; i++) {
            int e = Blocos.estado(id, quer + i & 3);
            if (Regras.podeFicar(m, x, y, z, e)) return e;
        }
        return -1;
    }

    /** Nenhum ser vivo no caminho do bloco novo. */
    private static boolean cabe(Mundo m, int x, int y, int z, int estado) {
        if (!Blocos.SOLIDO[estado & 255]) return true;
        CAIXAS.limpar();
        Formas.colisao(m, x, y, z, estado, CAIXAS);
        for (Entidade e : m.entidades) {
            if (e.removida || e.atravessa || !(e instanceof Vivo || e instanceof Canoa)) continue;
            double r = e.largura / 2 - 0.001;
            if (CAIXAS.toca(e.x - r, e.y + 0.001, e.z - r, e.x + r, e.y + e.altura - 0.001, e.z + r)) return false;
        }
        return true;
    }

    /** Parte fracionária de uma altura, para {@link #colocar}. */
    public static double fracao(double v) {
        return v - Mat.piso(v);
    }
}
