package br.terraguara.mundo;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Forma;
import br.terraguara.entidade.BarrilAceso;
import br.terraguara.entidade.BlocoCaindo;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.ItemSolto;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.util.Dir;
import br.terraguara.util.Sorteio;

/** Comportamento dos blocos: apoio, gravidade, crescimento, reações aos vizinhos e à energia. */
public final class Regras {
    private Regras() {}

    // ------------------------------------------------------------------ apoio

    private static boolean soloFertil(int id) {
        return switch (id) {
            case Blocos.GRAMA, Blocos.TERRA, Blocos.SERRAPILHEIRA, Blocos.TERRA_SECA, Blocos.LAMA, Blocos.TERRA_ARADA,
                 Blocos.SOLO_ENCANTADO -> true;
            default -> false;
        };
    }

    private static boolean arenoso(int id) {
        return id == Blocos.AREIA || id == Blocos.AREIA_BRANCA || id == Blocos.CASCALHO || id == Blocos.ARGILA;
    }

    /** O bloco conseguiria se manter nesta posição? */
    public static boolean podeFicar(Mundo m, int x, int y, int z, int estado) {
        int id = estado & 255, v = estado >> 8, baixo = m.id(x, y - 1, z);
        Bloco b = Blocos.de(id);
        switch (b.forma) {
            case TOCHA, ALAVANCA, BOTAO -> {
                int f = Circuitos.faceDeApoio(v), ax = x + Dir.X[f], ay = y + Dir.Y[f], az = z + Dir.Z[f];
                int a = m.id(ax, ay, az);
                return Blocos.OPACO[a] || f == Dir.BAIXO && (a == Blocos.CERCA || topoFirme(m.estado(ax, ay, az)));
            }
            case ESCADA_DE_MAO -> {
                return m.opaco(x + Dir.LADO_X[v & 3], y, z + Dir.LADO_Z[v & 3]);
            }
            case CIPO -> {
                if (m.id(x, y + 1, z) == id) return true;
                int a = m.id(x + Dir.LADO_X[v & 3], y, z + Dir.LADO_Z[v & 3]);
                return Blocos.OPACO[a] || Blocos.ehFolha(a);
            }
            case LAMPIAO -> {
                return (v & 1) != 0 ? m.id(x, y + 1, z) != 0 && m.bloco(x, y + 1, z).solido : Blocos.SOLIDO[baixo];
            }
            case PORTA -> {
                return (v & 8) != 0 ? baixo == Blocos.PORTA : Blocos.OPACO[baixo] && m.id(x, y + 1, z) == Blocos.PORTA;
            }
            case FLUTUANTE -> {
                return m.estado(x, y - 1, z) == Blocos.AGUA;
            }
            case CACTO -> {
                if (baixo == id || arenoso(baixo) || soloFertil(baixo)) return true;
                for (int l = 0; l < 4; l++) if (m.id(x + Dir.LADO_X[l], y, z + Dir.LADO_Z[l]) == id) return true;
                return false;
            }
            case CULTURA -> {
                return baixo == Blocos.TERRA_ARADA;
            }
            default -> { }
        }
        if (!b.precisaApoio) return true;
        return switch (id) {
            case Blocos.FIO_COBRE, Blocos.PLACA -> Blocos.OPACO[baixo] || topoFirme(m.estado(x, y - 1, z));
            case Blocos.CRISTAL_AMETISTA, Blocos.COGUMELO, Blocos.COGUMELO_LUME, Blocos.RAIZ_LUME -> Blocos.OPACO[baixo];
            case Blocos.ALGA, Blocos.CORAL -> Blocos.SOLIDO[baixo] || baixo == Blocos.ALGA;
            case Blocos.CANA -> baixo == Blocos.CANA || (soloFertil(baixo) || arenoso(baixo)) && aguaAoLado(m, x, y - 1, z);
            case Blocos.GALHO_SECO, Blocos.SEMPRE_VIVA, Blocos.CAPIM_ALTO -> soloFertil(baixo) || arenoso(baixo);
            case Blocos.MUDA_BURITI -> soloFertil(baixo) || arenoso(baixo);
            case Blocos.BROMELIA -> soloFertil(baixo) || Blocos.ehTronco(baixo) || baixo == Blocos.PEDRA_MUSGO;
            default -> soloFertil(baixo);
        };
    }

    private static boolean topoFirme(int estado) {
        int id = estado & 255, v = estado >> 8;
        return (id == Blocos.LAJE_MADEIRA || id == Blocos.LAJE_PEDRA) && (v & 1) != 0
                || (id == Blocos.ESCADA_MADEIRA || id == Blocos.ESCADA_PEDRA) && (v & 4) != 0;
    }

    static boolean aguaAoLado(Mundo m, int x, int y, int z) {
        for (int l = 0; l < 4; l++) if (Blocos.AGUADO[m.id(x + Dir.LADO_X[l], y, z + Dir.LADO_Z[l])]) return true;
        return false;
    }

    // ------------------------------------------------------------------ avisos

    /** Um vizinho (ou o próprio bloco) mudou. */
    static void aviso(Mundo m, int x, int y, int z) {
        int e = m.estado(x, y, z), id = e & 255;
        if (id == 0) return;
        Bloco b = Blocos.de(id);
        if (b.forma == Forma.LIQUIDO) {
            m.agendar(x, y, z, Fluidos.atraso(id));
            return;
        }
        if (b.gravidade) {
            m.agendar(x, y, z, 2);
            return;
        }
        if (!podeFicar(m, x, y, z, e)) {
            m.quebrar(x, y, z, null, true);
            return;
        }
        if (id == Blocos.PORTAL) {
            if (!poolIntacto(m, x, y, z)) m.definir(x, y, z, Blocos.AGUA);
            return;
        }
        if (id == Blocos.TERRA_ARADA && Blocos.OPACO[m.id(x, y + 1, z)]) {
            m.definir(x, y, z, Blocos.TERRA);
            return;
        }
        Circuitos.atualizar(m, x, y, z, e);
    }

    /** O espelho só existe enquanto cada lado dele for espelho ou ametista. */
    private static boolean poolIntacto(Mundo m, int x, int y, int z) {
        for (int l = 0; l < 4; l++) {
            int id = m.id(x + Dir.LADO_X[l], y, z + Dir.LADO_Z[l]);
            if (id != Blocos.PORTAL && id != Blocos.AMETISTA) return false;
        }
        return true;
    }

    /** Tenta abrir o portal num poço 3x3 de água cercado de ametista que contenha a posição dada. */
    public static boolean abrirPortal(Mundo m, int x, int y, int z) {
        for (int ox = -2; ox <= 0; ox++) {
            for (int oz = -2; oz <= 0; oz++) {
                if (pocoPronto(m, x + ox, y, z + oz)) {
                    for (int a = 0; a < 9; a++) m.definir(x + ox + a % 3, y, z + oz + a / 3, Blocos.PORTAL, false);
                    m.eventos.som("portal", x + ox + 1.5, y + 1, z + oz + 1.5, 1.6f, 1f);
                    for (int i = 0; i < 60; i++) {
                        m.eventos.particula(Eventos.Particula.ENCANTO, x + ox + m.sorteio.real() * 3, y + 1, z + oz + m.sorteio.real() * 3,
                                0, 0.05 + m.sorteio.real() * 0.1, 0);
                    }
                    return true;
                }
            }
        }
        return false;
    }

    private static boolean pocoPronto(Mundo m, int x, int y, int z) {
        for (int i = 0; i < 9; i++) if (m.estado(x + i % 3, y, z + i / 3) != Blocos.AGUA) return false;
        for (int i = 0; i < 3; i++) {
            if (m.id(x + i, y, z - 1) != Blocos.AMETISTA || m.id(x + i, y, z + 3) != Blocos.AMETISTA) return false;
            if (m.id(x - 1, y, z + i) != Blocos.AMETISTA || m.id(x + 3, y, z + i) != Blocos.AMETISTA) return false;
        }
        return true;
    }

    /** Chamado antes de um bloco sumir, para tirar a outra metade e avisar os circuitos. */
    static void aoQuebrar(Mundo m, int x, int y, int z, int e) {
        int id = e & 255, v = e >> 8;
        switch (id) {
            case Blocos.PORTA -> {
                int oy = (v & 8) != 0 ? y - 1 : y + 1;
                if (m.id(x, oy, z) == Blocos.PORTA) m.definir(x, oy, z, 0, false);
            }
            case Blocos.REDE -> {
                int s = (v & 4) != 0 ? -1 : 1, ox = x + Dir.LADO_X[v & 3] * s, oz = z + Dir.LADO_Z[v & 3] * s;
                if (m.id(ox, y, oz) == Blocos.REDE) m.definir(ox, y, oz, 0, false);
            }
            case Blocos.EMPURRADOR -> {
                int f = v & 7;
                if ((v & 8) != 0 && m.id(x + Dir.X[f], y + Dir.Y[f], z + Dir.Z[f]) == Blocos.EMPURRADOR_BRACO) {
                    m.definir(x + Dir.X[f], y + Dir.Y[f], z + Dir.Z[f], 0);
                }
            }
            case Blocos.EMPURRADOR_BRACO -> {
                int f = Dir.oposta(v & 7), bx = x + Dir.X[f], by = y + Dir.Y[f], bz = z + Dir.Z[f];
                if (m.id(bx, by, bz) == Blocos.EMPURRADOR) m.quebrar(bx, by, bz, null, true);
            }
            default -> { }
        }
        if (id == Blocos.ALAVANCA || id == Blocos.BOTAO || id == Blocos.INVERSOR || id == Blocos.PLACA) {
            int f = id == Blocos.PLACA ? Dir.BAIXO : Circuitos.faceDeApoio(v);
            m.definir(x, y, z, 0, false);
            Circuitos.avisarFonte(m, x, y, z, f);
        }
    }

    // ------------------------------------------------------------------ ticks marcados

    static void agendado(Mundo m, int x, int y, int z) {
        int e = m.estado(x, y, z), id = e & 255, v = e >> 8;
        Bloco b = Blocos.de(id);
        if (b.forma == Forma.LIQUIDO) {
            Fluidos.tick(m, x, y, z);
            return;
        }
        if (b.gravidade) {
            if (y > 0 && atravessaCaindo(m, x, y - 1, z)) {
                m.definir(x, y, z, 0);
                BlocoCaindo c = new BlocoCaindo(m, e);
                c.posicionar(x + 0.5, y, z + 0.5);
                m.entrar(c);
            }
            return;
        }
        if (Blocos.ehFolha(id)) {
            if (cai(e) && !troncoPerto(m, x, y, z)) desfolhar(m, x, y, z, e);
            return;
        }
        switch (id) {
            case Blocos.INVERSOR -> {
                boolean apaga = Circuitos.apoioEnergizado(m, x, y, z, v);
                if (apaga == ((v & 8) != 0)) return;
                m.definir(x, y, z, Blocos.estado(id, apaga ? v | 8 : v & 7), false);
                m.avisarVizinhos(x, y, z);
                m.avisarVizinhos(x, y + 1, z);
            }
            case Blocos.BOTAO -> {
                if ((v & 8) == 0) return;
                m.definir(x, y, z, Blocos.estado(id, v & 7), false);
                m.eventos.som("clique", x + 0.5, y + 0.5, z + 0.5, 0.5f, 0.85f);
                Circuitos.avisarFonte(m, x, y, z, Circuitos.faceDeApoio(v));
            }
            case Blocos.PLACA -> atualizarPlaca(m, x, y, z);
            case Blocos.EMPURRADOR -> Circuitos.mover(m, x, y, z);
            default -> { }
        }
    }

    /** Um bloco em queda passa por aqui? */
    public static boolean atravessaCaindo(Mundo m, int x, int y, int z) {
        Bloco b = m.bloco(x, y, z);
        return b.id == 0 || b.forma == Forma.LIQUIDO || b.substituivel || !b.solido && b.forma != Forma.PORTAL;
    }

    /** Placa de pressão: liga com qualquer entidade em cima e desliga sozinha depois. */
    public static void atualizarPlaca(Mundo m, int x, int y, int z) {
        int e = m.estado(x, y, z);
        if ((e & 255) != Blocos.PLACA) return;
        boolean pisada = false;
        for (Entidade ent : m.entidades) {
            if (!ent.removida && ent.toca(x + 0.06, y, z + 0.06, x + 0.94, y + 0.25, z + 0.94)) {
                pisada = true;
                break;
            }
        }
        boolean ligada = (e >> 8 & 1) != 0;
        if (pisada) m.agendar(x, y, z, 10);
        if (pisada == ligada) return;
        m.definir(x, y, z, Blocos.estado(Blocos.PLACA, pisada ? 1 : 0), false);
        m.eventos.som("clique", x + 0.5, y, z + 0.5, 0.5f, pisada ? 1.1f : 0.9f);
        Circuitos.avisarFonte(m, x, y, z, Dir.BAIXO);
    }

    public static void acionar(Mundo m, int x, int y, int z) {
        int e = m.estado(x, y, z), id = e & 255, v = e >> 8;
        if (id == Blocos.BOTAO && (v & 8) != 0) return;
        m.definir(x, y, z, Blocos.estado(id, v ^ 8), false);
        m.eventos.som("clique", x + 0.5, y + 0.5, z + 0.5, 0.6f, (v & 8) == 0 ? 1.05f : 0.9f);
        if (id == Blocos.BOTAO) m.agendar(x, y, z, 24);
        Circuitos.avisarFonte(m, x, y, z, Circuitos.faceDeApoio(v));
    }

    public static void acenderBarril(Mundo m, int x, int y, int z) {
        if (m.id(x, y, z) != Blocos.BARRIL_POLVORA) return;
        m.definir(x, y, z, 0);
        BarrilAceso b = new BarrilAceso(m, 80);
        b.posicionar(x + 0.5, y, z + 0.5);
        b.vy = 0.16;
        m.entrar(b);
        m.eventos.som("pavio", x + 0.5, y + 0.5, z + 0.5, 1f, 1f);
    }

    public static void tocarTambor(Mundo m, int x, int y, int z, boolean mudarNota) {
        int v = m.estado(x, y, z) >> 8, nota = v & 31;
        if (mudarNota) {
            nota = (nota + 1) % 25;
            m.definir(x, y, z, Blocos.estado(Blocos.TAMBOR, v & 128 | nota), false);
        }
        Circuitos.tocar(m, x, y, z, nota);
    }

    public static void moverPorta(Mundo m, int x, int y, int z) {
        Circuitos.moverPorta(m, x, y, z, (m.estado(x, y, z) >> 8 & 4) == 0, false);
    }

    // ------------------------------------------------------------------ ticks aleatórios

    static void aleatorio(Mundo m, int x, int y, int z, int e) {
        int id = e & 255, v = e >> 8;
        Sorteio s = m.sorteio;
        if (Blocos.ehMuda(id)) {
            if (m.luzTotal(x, y + 1, z) >= 8 && s.chance(0.2f)) crescerMuda(m, x, y, z);
            return;
        }
        switch (id) {
            case Blocos.GRAMA -> {
                int cima = m.id(x, y + 1, z);
                if (Blocos.OPACIDADE[cima] > 1 || Blocos.de(cima).forma == Forma.LIQUIDO) {
                    m.definir(x, y, z, Blocos.TERRA);
                    return;
                }
                if (m.luzTotal(x, y + 1, z) < 9) return;
                for (int i = 0; i < 3; i++) {
                    int nx = x + s.entre(-1, 1), ny = y + s.entre(-2, 1), nz = z + s.entre(-1, 1);
                    if (m.id(nx, ny, nz) == Blocos.TERRA && Blocos.OPACIDADE[m.id(nx, ny + 1, nz)] <= 1
                            && m.luzTotal(nx, ny + 1, nz) >= 4 && !Blocos.AGUADO[m.id(nx, ny + 1, nz)]) {
                        m.definir(nx, ny, nz, Blocos.GRAMA);
                    }
                }
            }
            case Blocos.MILHO, Blocos.MANDIOCA -> {
                if (v >= 7 || m.luzTotal(x, y + 1, z) < 9) return;
                boolean umida = m.estado(x, y - 1, z) >> 8 != 0;
                if (s.chance(umida ? 0.3f : 0.1f)) m.definir(x, y, z, Blocos.estado(id, v + 1));
            }
            case Blocos.TERRA_ARADA -> {
                boolean agua = m.choveEm(x, y + 1, z) || aguaPerto(m, x, y, z);
                if (agua != (v != 0)) m.definir(x, y, z, Blocos.estado(id, agua ? 1 : 0), false);
                else if (!agua && Blocos.de(m.id(x, y + 1, z)).forma != Forma.CULTURA && s.chance(0.3f)) m.definir(x, y, z, Blocos.TERRA);
            }
            case Blocos.CANA, Blocos.MANDACARU -> {
                if (m.id(x, y + 1, z) != 0) return;
                int altura = 1;
                while (m.id(x, y - altura, z) == id) altura++;
                if (altura >= 3) return;
                if (v >= 7) {
                    m.definir(x, y + 1, z, id);
                    m.definir(x, y, z, id, false);
                } else {
                    m.definir(x, y, z, Blocos.estado(id, v + 1), false);
                }
            }
            case Blocos.LOBEIRA -> {
                if (v < 3 && s.chance(0.2f)) m.definir(x, y, z, Blocos.estado(id, v + 1), false);
            }
            case Blocos.CORACAO -> {
                if (m.ceuAberto(x, y, z) || m.dimensao == Mundo.TERRA) brotarIpeSagrado(m, x, y, z);
            }
            default -> { }
        }
    }

    private static boolean aguaPerto(Mundo m, int x, int y, int z) {
        for (int dy = 0; dy <= 1; dy++) {
            for (int dz = -4; dz <= 4; dz++) {
                for (int dx = -4; dx <= 4; dx++) if (Blocos.AGUADO[m.id(x + dx, y + dy, z + dz)]) return true;
            }
        }
        return false;
    }

    /** Folhas que nasceram com a árvore caem sem tronco; as que o jogador colocou ficam. */
    private static boolean cai(int estado) {
        int id = estado & 255;
        return Blocos.ehFolha(id) && id != Blocos.IPE_SAGRADO && (estado >> 8 & 1) == 0;
    }

    /** Um tronco sumiu: marca as folhas em volta para conferirem, cada uma na sua hora, se ainda têm quem as segure. */
    static void soltarFolhas(Mundo m, int x, int y, int z) {
        final int r = ALCANCE_DA_FOLHA;
        for (int dy = -r; dy <= r; dy++) {
            for (int dz = -r; dz <= r; dz++) {
                for (int dx = -r; dx <= r; dx++) {
                    if (cai(m.estado(x + dx, y + dy, z + dz))) m.agendar(x + dx, y + dy, z + dz, 25 + m.sorteio.ate(150));
                }
            }
        }
    }

    private static void desfolhar(Mundo m, int x, int y, int z, int e) {
        for (Pilha p : Quedas.de(m, e, null)) m.soltarItem(x + 0.5, y + 0.4, z + 0.5, p);
        m.eventos.lascas(e, x + 0.5, y + 0.5, z + 0.5, 5, 0.8f);
        if (m.sorteio.chance(0.3f)) m.eventos.som("quebra_folha", x + 0.5, y + 0.5, z + 0.5, 0.35f, 0.8f + m.sorteio.real() * 0.3f);
        m.definir(x, y, z, 0);
    }

    private static final int ALCANCE_DA_FOLHA = 6;

    /** Procura um tronco por perto, caminhando só por folhas, também pelas quinas. */
    private static boolean troncoPerto(Mundo m, int x, int y, int z) {
        final int r = ALCANCE_DA_FOLHA, lado = r * 2 + 1;
        boolean[] visto = new boolean[lado * lado * lado];
        int[] fila = new int[lado * lado * lado];
        int n = 0;
        fila[n++] = (r * lado + r) * lado + r;
        visto[fila[0]] = true;
        for (int k = 0; k < n; k++) {
            int i = fila[k], dx = i % lado - r, dz = i / lado % lado - r, dy = i / (lado * lado) - r;
            for (int ey = Math.max(-r, dy - 1); ey <= Math.min(r, dy + 1); ey++) {
                for (int ez = Math.max(-r, dz - 1); ez <= Math.min(r, dz + 1); ez++) {
                    for (int ex = Math.max(-r, dx - 1); ex <= Math.min(r, dx + 1); ex++) {
                        int j = ((ey + r) * lado + ez + r) * lado + ex + r;
                        if (visto[j]) continue;
                        visto[j] = true;
                        int id = m.id(x + ex, y + ey, z + ez);
                        if (Blocos.ehTronco(id)) return true;
                        if (Blocos.ehFolha(id)) fila[n++] = j;
                    }
                }
            }
        }
        return false;
    }

    // ------------------------------------------------------------------ crescimento

    static void crescerMuda(Mundo m, int x, int y, int z) {
        int id = m.id(x, y, z);
        int altura = id == Blocos.MUDA_JATOBA ? 9 : id == Blocos.MUDA_IPE || id == Blocos.MUDA_IPE_ROXO ? 5 : 8;
        for (int i = 1; i <= altura; i++) {
            int a = m.id(x, y + i, z);
            if (a != 0 && !Blocos.ehFolha(a)) return;
        }
        m.definir(x, y, z, 0, false);
        Arvores.Escritor escritor = new Arvores.Escritor() {
            @Override
            public void por(int px, int py, int pz, int estado, boolean soNoVazio) {
                if (py < 1 || py >= Chunk.ALTURA) return;
                int atual = m.id(px, py, pz);
                if (atual == estado) return;
                Bloco b = Blocos.de(atual);
                if (soNoVazio ? atual == 0 || b.substituivel && b.forma != Forma.LIQUIDO : !b.solido || Blocos.ehFolha(atual)) {
                    m.definir(px, py, pz, estado, false);
                }
            }
        };
        Arvores.plantar(escritor, Arvores.tipoDaMuda(id), x, y, z, new Sorteio(m.sorteio.longo()));
        m.eventos.som("cresce", x + 0.5, y + 1, z + 0.5, 1f, 1f);
    }

    /** O Coração da Mata vira uma árvore gigante, e a terra em volta floresce. */
    private static void brotarIpeSagrado(Mundo m, int x, int y, int z) {
        m.definir(x, y, z, 0, false);
        Sorteio s = new Sorteio(m.sorteio.longo());
        Arvores.Escritor escritor = (px, py, pz, estado, soNoVazio) -> {
            if (py < 1 || py >= Chunk.ALTURA) return;
            int atual = m.id(px, py, pz);
            Bloco b = Blocos.de(atual);
            if (atual == 0 || b.substituivel || !soNoVazio && b.dureza >= 0 && !b.interativo) m.definir(px, py, pz, estado, false);
        };
        Arvores.plantar(escritor, Arvores.Tipo.SAGRADO, x, y, z, s);
        int[] flores = {Blocos.CALIANDRA, Blocos.SEMPRE_VIVA, Blocos.QUARESMEIRA, Blocos.CAPIM_ALTO, Blocos.CAPIM_ALTO};
        for (int i = 0; i < 900; i++) {
            double a = s.real() * Math.PI * 2, d = Math.sqrt(s.real()) * 24;
            int px = x + (int) (Math.cos(a) * d), pz = z + (int) (Math.sin(a) * d), py = m.chao(px, pz);
            int baixo = m.id(px, py - 1, pz);
            if (baixo == Blocos.TERRA || baixo == Blocos.TERRA_SECA || baixo == Blocos.SERRAPILHEIRA) m.definir(px, py - 1, pz, Blocos.GRAMA);
            if (m.id(px, py, pz) == 0 && s.chance(0.5f)) {
                int flor = flores[s.ate(flores.length)];
                if (podeFicar(m, px, py, pz, flor)) m.definir(px, py, pz, flor);
            }
        }
        m.eventos.som("vitoria", x + 0.5, y + 4, z + 0.5, 2.5f, 1f);
        m.eventos.causo(Causo.CORACAO);
        m.eventos.tremor(0.8f);
        for (int i = 0; i < 160; i++) {
            m.eventos.particula(Eventos.Particula.ENCANTO, x + s.normal() * 5, y + s.real() * 14, z + s.normal() * 5, 0, 0.03, 0);
        }
    }

    /** Adubo: acelera o que estiver plantado ali. Devolve false se não serviu para nada. */
    public static boolean adubar(Mundo m, int x, int y, int z) {
        int e = m.estado(x, y, z), id = e & 255, v = e >> 8;
        Sorteio s = m.sorteio;
        if (Blocos.ehMuda(id)) {
            if (s.chance(0.5f)) crescerMuda(m, x, y, z);
        } else if ((id == Blocos.MILHO || id == Blocos.MANDIOCA) && v < 7) {
            m.definir(x, y, z, Blocos.estado(id, Math.min(7, v + s.entre(2, 4))));
        } else if (id == Blocos.LOBEIRA && v < 3) {
            m.definir(x, y, z, Blocos.estado(id, v + 1));
        } else if (id == Blocos.GRAMA && m.id(x, y + 1, z) == 0) {
            int[] opcoes = {Blocos.CAPIM_ALTO, Blocos.CAPIM_ALTO, Blocos.CAPIM_ALTO, Blocos.CALIANDRA, Blocos.SEMPRE_VIVA, Blocos.QUARESMEIRA};
            for (int i = 0; i < 26; i++) {
                int nx = x + s.entre(-3, 3), nz = z + s.entre(-3, 3), ny = y + s.entre(0, 2);
                if (m.id(nx, ny, nz) == 0 && m.id(nx, ny - 1, nz) == Blocos.GRAMA) m.definir(nx, ny, nz, opcoes[s.ate(opcoes.length)]);
            }
        } else {
            return false;
        }
        for (int i = 0; i < 12; i++) {
            m.eventos.particula(Eventos.Particula.ENCANTO, x + s.real(), y + s.real(), z + s.real(), 0, 0.02, 0);
        }
        m.eventos.som("cresce", x + 0.5, y + 0.5, z + 0.5, 0.7f, 1.2f);
        return true;
    }

    /** Colhe a fruta da lobeira sem arrancar o pé. */
    public static boolean colherLobeira(Mundo m, int x, int y, int z) {
        int v = m.estado(x, y, z) >> 8;
        if (v < 3) return false;
        m.definir(x, y, z, Blocos.LOBEIRA);
        ItemSolto i = m.soltarItem(x + 0.5, y + 0.8, z + 0.5, new Pilha(Itens.FRUTA_LOBO, m.sorteio.entre(1, 3)));
        if (i != null) i.espera = 5;
        m.eventos.som("quebra_folha", x + 0.5, y + 0.5, z + 0.5, 0.8f, 1.2f);
        return true;
    }
}
