package br.terraguara.mundo;

import br.terraguara.bloco.Blocos;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.util.Sorteio;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Construções espalhadas pelo mundo: arraiais, ruínas com cripta, lapas com pinturas rupestres e geodos. */
public final class Estruturas {
    private static final int REG_ARRAIAL = 20 * 16, REG_RUINA = 10 * 16, REG_LAPA = 7 * 16, REG_GEODO = 5 * 16;
    private static final int[] NADA = new int[0];

    private final long semente;
    private final GeradorTerra terreno;
    /** Posição sorteada de cada construção por região: {x, y, z} ou vazio quando a região não tem. */
    private final Map<Long, int[]> achados = new ConcurrentHashMap<>();

    Estruturas(long semente, GeradorTerra terreno) {
        this.semente = semente;
        this.terreno = terreno;
    }

    private int[] procurar(int tipo, int rx, int rz) {
        long chave = (long) tipo << 58 ^ (long) (rx & 0xFFFFFFF) << 28 ^ rz & 0xFFFFFFF;
        int[] r = achados.get(chave);
        if (r != null) return r;
        Sorteio s = new Sorteio(Sorteio.posicao(semente, rx, 900 + tipo, rz));
        r = switch (tipo) {
            case 0 -> sortearArraial(rx, rz, s);
            case 1 -> sortearRuina(rx, rz, s);
            case 2 -> new int[] {rx * REG_LAPA + 16 + s.ate(REG_LAPA - 32), s.entre(20, 34), rz * REG_LAPA + 16 + s.ate(REG_LAPA - 32)};
            default -> s.chance(0.7f) ? new int[] {rx * REG_GEODO + 8 + s.ate(REG_GEODO - 16), s.entre(12, 34), rz * REG_GEODO + 8 + s.ate(REG_GEODO - 16)} : NADA;
        };
        achados.put(chave, r);
        return r;
    }

    private int[] sortearArraial(int rx, int rz, Sorteio s) {
        GeradorTerra.Coluna k = new GeradorTerra.Coluna();
        for (int t = 0; t < 10; t++) {
            int x = rx * REG_ARRAIAL + 40 + s.ate(REG_ARRAIAL - 80), z = rz * REG_ARRAIAL + 40 + s.ate(REG_ARRAIAL - 80);
            terreno.coluna(x, z, k);
            int alt = (int) k.altura;
            if (alt < 50 || alt > 68 || k.bioma == Bioma.PRAIA || k.bioma == Bioma.LENCOIS || k.rio > 0.1) continue;
            int min = alt, max = alt;
            for (int a = 0; a < 12; a++) {
                double raio = a % 2 == 0 ? 11 : 20;
                int h = terreno.alturaEm(x + (int) (Math.cos(a * Math.PI / 6) * raio), z + (int) (Math.sin(a * Math.PI / 6) * raio));
                min = Math.min(min, h);
                max = Math.max(max, h);
            }
            if (min >= GeradorTerra.MAR + 1 && max - min <= 7) return new int[] {x, alt, z};
        }
        return NADA;
    }

    private int[] sortearRuina(int rx, int rz, Sorteio s) {
        for (int t = 0; t < 4; t++) {
            int x = rx * REG_RUINA + 16 + s.ate(REG_RUINA - 32), z = rz * REG_RUINA + 16 + s.ate(REG_RUINA - 32), alt = terreno.alturaEm(x, z);
            if (alt < GeradorTerra.MAR + 1 || alt > 84) continue;
            int d = Math.abs(terreno.alturaEm(x + 4, z) - alt) + Math.abs(terreno.alturaEm(x, z + 4) - alt) + Math.abs(terreno.alturaEm(x - 4, z - 4) - alt);
            if (d > 6 || arraialPerto(x, z, 40)) continue;
            return new int[] {x, alt, z};
        }
        return NADA;
    }

    private boolean arraialPerto(int x, int z, int raio) {
        for (int rz = Math.floorDiv(z - raio, REG_ARRAIAL); rz <= Math.floorDiv(z + raio, REG_ARRAIAL); rz++) {
            for (int rx = Math.floorDiv(x - raio, REG_ARRAIAL); rx <= Math.floorDiv(x + raio, REG_ARRAIAL); rx++) {
                int[] a = procurar(0, rx, rz);
                if (a.length > 0 && Math.hypot(a[0] - x, a[2] - z) < raio) return true;
            }
        }
        return false;
    }

    /** Lugar reservado por alguma construção de superfície (para não nascer árvore no meio). */
    boolean ocupado(int x, int z, int margem) {
        if (arraialPerto(x, z, 21 + margem)) return true;
        int raio = 6 + margem;
        for (int rz = Math.floorDiv(z - raio, REG_RUINA); rz <= Math.floorDiv(z + raio, REG_RUINA); rz++) {
            for (int rx = Math.floorDiv(x - raio, REG_RUINA); rx <= Math.floorDiv(x + raio, REG_RUINA); rx++) {
                int[] a = procurar(1, rx, rz);
                if (a.length > 0 && Math.abs(a[0] - x) < raio && Math.abs(a[2] - z) < raio) return true;
            }
        }
        return false;
    }

    /** Arraial mais próximo de um ponto, ou null se não houver nenhum nas regiões vizinhas. */
    public int[] arraialMaisPerto(int x, int z) {
        int[] melhor = null;
        double dist = 1e18;
        int bx = Math.floorDiv(x, REG_ARRAIAL), bz = Math.floorDiv(z, REG_ARRAIAL);
        for (int rz = bz - 2; rz <= bz + 2; rz++) {
            for (int rx = bx - 2; rx <= bx + 2; rx++) {
                int[] a = procurar(0, rx, rz);
                if (a.length == 0) continue;
                double d = Math.hypot(a[0] - x, a[2] - z);
                if (d < dist) {
                    dist = d;
                    melhor = a;
                }
            }
        }
        return melhor;
    }

    void construir(Chunk c) {
        int x0 = c.cx * 16, z0 = c.cz * 16;
        paraRegioes(3, REG_GEODO, x0, z0, 9, a -> geodo(new Obra(c, a[0], a[1], a[2], 0), sorteioDe(a)));
        paraRegioes(2, REG_LAPA, x0, z0, 15, a -> lapa(new Obra(c, a[0], a[1], a[2], 0), sorteioDe(a)));
        paraRegioes(1, REG_RUINA, x0, z0, 8, a -> ruina(new Obra(c, a[0], a[1], a[2], 0), sorteioDe(a)));
        paraRegioes(0, REG_ARRAIAL, x0, z0, 32, a -> arraial(c, a, sorteioDe(a)));
    }

    private Sorteio sorteioDe(int[] a) {
        return new Sorteio(Sorteio.posicao(semente, a[0], a[1], a[2]));
    }

    private void paraRegioes(int tipo, int lado, int x0, int z0, int alcance, java.util.function.Consumer<int[]> acao) {
        for (int rz = Math.floorDiv(z0 - alcance, lado); rz <= Math.floorDiv(z0 + 15 + alcance, lado); rz++) {
            for (int rx = Math.floorDiv(x0 - alcance, lado); rx <= Math.floorDiv(x0 + 15 + alcance, lado); rx++) {
                int[] a = procurar(tipo, rx, rz);
                if (a.length == 0 || a[0] < x0 - alcance || a[0] > x0 + 15 + alcance || a[2] < z0 - alcance || a[2] > z0 + 15 + alcance) continue;
                acao.accept(a);
            }
        }
    }

    // ------------------------------------------------------------------ obra

    /** Escreve blocos em coordenadas locais (u, y, v), giradas em passos de 90 graus e recortadas no chunk. */
    static final class Obra {
        final Chunk c;
        final int ox, oy, oz, giro;

        Obra(Chunk c, int ox, int oy, int oz, int giro) {
            this.c = c;
            this.ox = ox;
            this.oy = oy;
            this.oz = oz;
            this.giro = giro & 3;
        }

        int mx(int u, int v) {
            return ox + (giro == 0 ? u : giro == 1 ? -v : giro == 2 ? -u : v);
        }

        int mz(int u, int v) {
            return oz + (giro == 0 ? v : giro == 1 ? u : giro == 2 ? -v : -u);
        }

        boolean dentro(int u, int v) {
            return mx(u, v) >> 4 == c.cx && mz(u, v) >> 4 == c.cz;
        }

        int ler(int u, int y, int v) {
            int wy = oy + y;
            return !dentro(u, v) || wy < 0 || wy >= Chunk.ALTURA ? -1 : c.estado(mx(u, v), wy, mz(u, v));
        }

        void por(int u, int y, int v, int estado) {
            int wy = oy + y;
            if (wy < 1 || wy >= Chunk.ALTURA || !dentro(u, v)) return;
            int x = mx(u, v), z = mz(u, v);
            c.entidadesBloco.remove(Chunk.indice(x, wy, z));
            c.escrever(x, wy, z, girar(estado));
        }

        /** Ajusta a direção gravada em blocos orientados. */
        private int girar(int estado) {
            int id = estado & 255, v = estado >> 8;
            return switch (id) {
                case Blocos.ESCADA_MADEIRA, Blocos.ESCADA_PEDRA, Blocos.PORTA, Blocos.ALCAPAO, Blocos.ESCADA_DE_MAO, Blocos.FORNO,
                     Blocos.BAU, Blocos.REDE, Blocos.CIPO -> Blocos.estado(id, v & ~3 | (v & 3) + giro & 3);
                case Blocos.TOCHA -> v == 0 ? estado : Blocos.estado(id, (v - 1 + giro & 3) + 1);
                case Blocos.BANDEIRINHA -> Blocos.estado(id, (v + giro) & 1);
                default -> estado;
            };
        }

        void bau(int u, int y, int v, int lado, Pilha... itens) {
            por(u, y, v, Blocos.estado(Blocos.BAU, lado));
            if (!dentro(u, v)) return;
            EntidadeBloco.Bau b = new EntidadeBloco.Bau();
            b.x = mx(u, v);
            b.y = oy + y;
            b.z = mz(u, v);
            Sorteio s = new Sorteio(Sorteio.posicao(77, b.x, b.y, b.z));
            for (Pilha p : itens) {
                if (p == null) continue;
                int vaga = s.ate(27);
                while (b.inv.em(vaga) != null) vaga = (vaga + 1) % 27;
                b.inv.por(vaga, p);
            }
            c.entidadesBloco.put(Chunk.indice(b.x, b.y, b.z), b);
        }

        void ninho(int u, int y, int v, String criatura) {
            por(u, y, v, Blocos.NINHO);
            if (!dentro(u, v)) return;
            EntidadeBloco.Ninho n = new EntidadeBloco.Ninho();
            n.x = mx(u, v);
            n.y = oy + y;
            n.z = mz(u, v);
            n.criatura = criatura;
            c.entidadesBloco.put(Chunk.indice(n.x, n.y, n.z), n);
        }

        void nascer(String tipo, int u, int y, int v) {
            if (dentro(u, v)) c.nascimentos.add(new Chunk.Nascimento(tipo, mx(u, v) + 0.5, oy + y, mz(u, v) + 0.5));
        }
    }

    private static Pilha talvez(Sorteio s, float chance, Item item, int de, int ate) {
        int n = s.entre(de, ate);
        return s.chance(chance) ? new Pilha(item, n) : null;
    }

    private static Item it(String chave) {
        return Itens.porChave(chave);
    }

    // ------------------------------------------------------------------ geodo

    private void geodo(Obra o, Sorteio s) {
        double r = 4 + s.real() * 1.8;
        double abre = s.real() * Math.PI * 2;
        int n = (int) Math.ceil(r) + 1;
        long base = s.longo();
        for (int y = -n; y <= n; y++) {
            for (int v = -n; v <= n; v++) {
                for (int u = -n; u <= n; u++) {
                    double d = Math.sqrt(u * u + y * y * 1.25 + v * v) + (Sorteio.posicaoReal(base, u, y, v) - 0.5) * 0.7;
                    if (d > r + 0.6) continue;
                    boolean fresta = d > 1 && (u * Math.cos(abre) + v * Math.sin(abre)) / d > 0.86;
                    if (d > r - 0.6) {
                        if (!fresta) o.por(u, y, v, Blocos.BASALTO);
                        else o.por(u, y, v, 0);
                    } else if (d > r - 1.7) {
                        o.por(u, y, v, fresta ? 0 : Blocos.AMETISTA);
                    } else {
                        o.por(u, y, v, 0);
                    }
                }
            }
        }
        for (int v = -n; v <= n; v++) {
            for (int u = -n; u <= n; u++) {
                for (int y = -n; y < n; y++) {
                    if (o.ler(u, y, v) == 0 && o.ler(u, y - 1, v) == Blocos.AMETISTA && Sorteio.posicaoReal(base ^ 9, u, y, v) < 0.6f) {
                        o.por(u, y, v, Blocos.CRISTAL_AMETISTA);
                    }
                }
            }
        }
    }

    // ------------------------------------------------------------------ lapa

    private void lapa(Obra o, Sorteio s) {
        long base = s.longo();
        double rx = 6 + s.real() * 2, rz = 5 + s.real() * 2, ry = 3.6;
        double tunel = s.real() * Math.PI * 2;
        int n = 9;
        for (int v = -n; v <= n; v++) {
            for (int u = -n; u <= n; u++) {
                for (int y = -2; y <= 5; y++) {
                    double d = u * u / (rx * rx) + y * y / (ry * ry) + v * v / (rz * rz) + (Sorteio.posicaoReal(base, u >> 1, y >> 1, v >> 1) - 0.5) * 0.25;
                    if (d < 1) {
                        o.por(u, y, v, 0);
                    } else if (d < 1.55 && y >= 0 && y <= 2) {
                        float r = Sorteio.posicaoReal(base ^ 3, u, y, v);
                        int e = o.ler(u, y, v);
                        if (e > 0 && Blocos.OPACO[e & 255]) o.por(u, y, v, r < 0.3f ? Blocos.estado(Blocos.PINTURA, (int) (r * 40) & 3) : Blocos.ARENITO);
                    }
                }
                double chao = u * u / (rx * rx) + v * v / (rz * rz);
                if (chao < 1.05) {
                    o.por(u, -3, v, Blocos.ARENITO);
                    if (chao < 0.95) o.por(u, -2, v, Sorteio.posicaoReal(base ^ 5, u, 0, v) < 0.15f ? Blocos.CASCALHO : Blocos.ARENITO);
                }
            }
        }
        for (int t = 0; t < 2; t++) {
            double a = tunel + t * Math.PI + s.real() * 0.8;
            for (int i = 4; i < 15; i++) {
                int u = (int) Math.round(Math.cos(a) * i), v = (int) Math.round(Math.sin(a) * i);
                for (int k = 0; k < 12; k++) {
                    int e = o.ler(u + (k & 1), -1 + k / 4, v + (k >> 1 & 1));
                    if (e > 0 && (e & 255) != Blocos.NINHO && (e & 255) != Blocos.LAVA) o.por(u + (k & 1), -1 + k / 4, v + (k >> 1 & 1), 0);
                }
            }
        }
        o.por(0, -1, 0, Blocos.estado(Blocos.FOGUEIRA, 1));
        o.ninho(2, -1, 1, s.chance(0.5f) ? "marimbondo" : s.chance(0.5f) ? "bufo" : "corpo_seco");
        o.bau(-3, -1, 2, 0, tesouro(s));
        if (s.chance(0.5f)) o.bau(3, -1, -2, 2, tesouro(s));
        for (int i = 0; i < 6; i++) {
            int u = s.entre(-4, 4), v = s.entre(-3, 3);
            if (o.ler(u, -1, v) == 0) o.por(u, -1, v, Blocos.COGUMELO_LUME);
        }
    }

    private static Pilha[] tesouro(Sorteio s) {
        return new Pilha[] {
            talvez(s, 0.8f, Itens.LINGOTE_FERRO, 1, 5), talvez(s, 0.45f, Itens.LINGOTE_OURO, 1, 4), talvez(s, 0.22f, Itens.TOPAZIO, 1, 2),
            talvez(s, 0.6f, Itens.CARVAO, 3, 9), talvez(s, 0.5f, Itens.FLECHA, 4, 14), talvez(s, 0.35f, Itens.POLVORA, 2, 6),
            talvez(s, 0.5f, Itens.OSSO, 1, 5), talvez(s, 0.3f, Itens.SELA, 1, 1), talvez(s, 0.12f, Itens.MUIRAQUITA, 1, 1),
            talvez(s, 0.35f, Itens.GARRAFADA_ARNICA, 1, 2), talvez(s, 0.25f, Itens.GARRAFADA_CORUJA, 1, 1), talvez(s, 0.4f, Itens.RAPADURA, 2, 5),
            talvez(s, 0.3f, Itens.ROJAO, 2, 5), talvez(s, 0.5f, it("tocha"), 3, 10), talvez(s, 0.2f, Itens.PENA_ARARA, 2, 4),
        };
    }

    // ------------------------------------------------------------------ ruína

    private void ruina(Obra o, Sorteio s) {
        long base = s.longo();
        int[] pedras = {Blocos.PEDRA_BRUTA, Blocos.PEDRA_MUSGO, Blocos.PEDRA_LAVRADA, Blocos.PEDRA_MUSGO};
        for (int v = -4; v <= 4; v++) {
            for (int u = -4; u <= 4; u++) {
                boolean parede = Math.abs(u) == 4 || Math.abs(v) == 4;
                float r = Sorteio.posicaoReal(base, u, 0, v);
                for (int y = -5; y < 0; y++) if (parede || y == -1) {
                    int e = o.ler(u, y, v);
                    if (e == 0 || e > 0 && !Blocos.SOLIDO[e & 255]) o.por(u, y, v, Blocos.PEDRA_BRUTA);
                }
                for (int y = 1; y <= 6; y++) o.por(u, y, v, 0);
                o.por(u, 0, v, r < 0.75f ? pedras[(int) (r * 16) & 3] : Blocos.GRAMA);
                if (!parede) continue;
                int alt = (int) (Sorteio.posicaoReal(base ^ 1, u / 2, 1, v / 2) * 3.4 + r * 1.8);
                if (u == 0 && v == 4) alt = 0;
                for (int y = 1; y <= alt; y++) o.por(u, y, v, pedras[(int) (Sorteio.posicaoReal(base, u, y, v) * 4)]);
            }
        }
        // cripta
        for (int v = -3; v <= 3; v++) {
            for (int u = -3; u <= 3; u++) {
                for (int y = -8; y <= -3; y++) {
                    boolean borda = Math.abs(u) == 3 || Math.abs(v) == 3 || y == -8 || y == -3;
                    o.por(u, y, v, borda ? pedras[(int) (Sorteio.posicaoReal(base ^ 7, u, y, v) * 4)] : 0);
                }
            }
        }
        for (int y = -7; y <= 0; y++) {
            o.por(2, y, -3, Blocos.PEDRA_LAVRADA);
            o.por(2, y, -2, Blocos.estado(Blocos.ESCADA_DE_MAO, 0));
        }
        o.por(2, 1, -2, 0);
        o.ninho(0, -7, 0, "corpo_seco");
        o.bau(-2, -7, 2, 0, tesouro(s));
        o.bau(0, -7, 2, 0, tesouro(s));
        o.por(-2, 1, -2, Blocos.PEDRA_LAVRADA);
        o.por(-2, 2, -2, Blocos.PEDRA_LAVRADA);
        if (s.chance(0.6f)) o.por(-2, 3, -2, Blocos.LAMPIAO);
    }

    // ------------------------------------------------------------------ arraial

    private void arraial(Chunk c, int[] a, Sorteio s) {
        Obra praca = new Obra(c, a[0], a[1], a[2], 0);
        long base = s.longo();
        for (int v = -8; v <= 8; v++) {
            for (int u = -8; u <= 8; u++) {
                double d = Math.hypot(u, v);
                if (d > 8.4 || !praca.dentro(u, v)) continue;
                for (int y = 1; y <= 9; y++) praca.por(u, y, v, 0);
                for (int y = -10; y < 0; y++) {
                    int e = praca.ler(u, y, v);
                    if (e >= 0 && !Blocos.SOLIDO[e & 255]) praca.por(u, y, v, Blocos.TERRA);
                }
                float r = Sorteio.posicaoReal(base, u, 0, v);
                praca.por(u, 0, v, d < 5.6 ? Blocos.CALCADA : r < 0.5f ? Blocos.TERRA_SECA : r < 0.7f ? Blocos.PEDRA_BRUTA : Blocos.GRAMA);
            }
        }
        praca.por(0, 1, 0, Blocos.FOGUEIRA);
        praca.por(3, 1, 0, Blocos.estado(Blocos.TAMBOR, 12));
        int[][] bancos = {{0, 3, 1}, {1, 3, 1}, {-1, 3, 1}, {-3, 0, 2}, {-3, 1, 2}, {0, -3, 1}, {1, -3, 1}};
        for (int[] b : bancos) praca.por(b[0], 1, b[1], Blocos.estado(Blocos.TRONCO_JATOBA, b[2]));
        for (int k = 0; k < 4; k++) {
            int u = (k & 1) == 0 ? -5 : 5, v = k < 2 ? -5 : 5;
            for (int y = 1; y <= 5; y++) praca.por(u, y, v, y == 5 ? Blocos.LAMPIAO : Blocos.CERCA);
        }
        for (int i = -4; i <= 4; i++) {
            praca.por(i, 4, -5, Blocos.BANDEIRINHA);
            praca.por(i, 4, 5, Blocos.BANDEIRINHA);
            praca.por(-5, 4, i, Blocos.estado(Blocos.BANDEIRINHA, 1));
            praca.por(5, 4, i, Blocos.estado(Blocos.BANDEIRINHA, 1));
        }
        praca.nascer("mascate", 1, 1, 2);
        praca.nascer("capivara", -2, 1, -2);

        int lotes = s.entre(6, 7);
        double giro = s.real() * Math.PI * 2;
        for (int i = 0; i < lotes; i++) {
            double ang = giro + i * Math.PI * 2 / lotes;
            int hx = a[0] + (int) Math.round(Math.cos(ang) * 17), hz = a[2] + (int) Math.round(Math.sin(ang) * 17);
            long sorteLote = s.longo();
            int hy = terreno.alturaEm(hx, hz);
            // a frente (lado -v) olha para a praça
            double dx = a[0] - hx, dz = a[2] - hz;
            int frente = Math.abs(dx) > Math.abs(dz) ? dx > 0 ? 1 : 3 : dz > 0 ? 2 : 0;
            Obra lote = new Obra(c, hx, hy, hz, frente);
            Sorteio sl = new Sorteio(sorteLote);
            if (i == 1) roca(lote, sl);
            else if (i == 4) poco(lote);
            else casa(lote, sl);
            caminho(c, a, lote.mx(0, i == 4 ? -3 : -4), lote.mz(0, i == 4 ? -3 : -4), base);
        }
    }

    /** Trilha de terra batida até a praça, acompanhando o terreno. */
    private void caminho(Chunk c, int[] a, int x, int z, long base) {
        double dx = a[0] - x, dz = a[2] - z, d = Math.hypot(dx, dz);
        for (double t = 0; t < d - 7.5; t += 0.5) {
            for (int k = 0; k < 2; k++) {
                int px = (int) Math.round(x + dx / d * t + (k == 0 ? 0 : -dz / d)), pz = (int) Math.round(z + dz / d * t + (k == 0 ? 0 : dx / d));
                if (px >> 4 != c.cx || pz >> 4 != c.cz) continue;
                int py = terreno.alturaEm(px, pz), e = c.estado(px, py, pz) & 255;
                if (e != Blocos.GRAMA && e != Blocos.SERRAPILHEIRA && e != Blocos.TERRA_SECA && e != Blocos.AREIA) continue;
                c.escrever(px, py, pz, Sorteio.posicaoReal(base, px, 3, pz) < 0.75f ? Blocos.TERRA_SECA : Blocos.CASCALHO);
                int cima = c.estado(px, py + 1, pz) & 255;
                if (cima != 0 && !Blocos.SOLIDO[cima]) c.escrever(px, py + 1, pz, 0);
            }
        }
    }

    private static void nivelar(Obra o, int u0, int u1, int v0, int v1, int alto, int base) {
        for (int v = v0; v <= v1; v++) {
            for (int u = u0; u <= u1; u++) {
                for (int y = 1; y <= alto; y++) o.por(u, y, v, 0);
                for (int y = -9; y <= 0; y++) {
                    int e = o.ler(u, y, v);
                    if (e >= 0 && (!Blocos.SOLIDO[e & 255] || y == 0)) o.por(u, y, v, base);
                }
            }
        }
    }

    private void casa(Obra o, Sorteio s) {
        int estilo = s.ate(4), larg = s.entre(3, 4), fundo = s.entre(5, 6);
        int parede = estilo == 0 || estilo == 3 ? Blocos.PAREDE_CAIADA : estilo == 1 ? Blocos.TIJOLO : Blocos.PAREDE_CAIADA;
        int barra = estilo == 0 ? Blocos.AZULEJO : estilo == 1 ? Blocos.PEDRA_BRUTA : Blocos.estado(Blocos.CHITA, s.ate(6));
        boolean palha = estilo == 2;
        int m = s.ate(4), esteio = new int[] {Blocos.TRONCO_IPE, Blocos.TRONCO_JATOBA, Blocos.TRONCO_ARAUCARIA, Blocos.TRONCO_BURITI}[m];
        int v0 = -2, v1 = v0 + fundo;
        nivelar(o, -larg - 1, larg + 1, v0 - 2, v1 + 1, 9, Blocos.PEDRA_BRUTA);
        for (int v = v0; v <= v1; v++) {
            for (int u = -larg; u <= larg; u++) {
                boolean bu = Math.abs(u) == larg, bv = v == v0 || v == v1;
                o.por(u, 0, v, bu || bv ? Blocos.PEDRA_BRUTA : new int[] {Blocos.TABUA_IPE, Blocos.TABUA_JATOBA, Blocos.TABUA_ARAUCARIA, Blocos.TABUA_BURITI}[m]);
                if (!bu && !bv) continue;
                for (int y = 1; y <= 3; y++) o.por(u, y, v, bu && bv ? esteio : y == 1 ? barra : parede);
            }
        }
        // telhado de duas águas, com a cumeeira ao longo da casa
        for (int k = 0; k <= larg + 1; k++) {
            int y = 4 + larg - k;
            for (int v = v0 - 1; v <= v1 + 1; v++) {
                if (palha || k == 0) {
                    o.por(k, y, v, palha ? Blocos.PALHA : Blocos.TELHA);
                    o.por(-k, y, v, palha ? Blocos.PALHA : Blocos.TELHA);
                } else {
                    o.por(k, y, v, Blocos.estado(Blocos.ESCADA_PEDRA, 3 << 3 | 3));
                    o.por(-k, y, v, Blocos.estado(Blocos.ESCADA_PEDRA, 3 << 3 | 1));
                }
            }
            for (int yy = 4; yy < y; yy++) {
                for (int lado = -1; lado <= 1; lado += 2) {
                    o.por(k * lado, yy, v0, parede);
                    o.por(k * lado, yy, v1, parede);
                }
            }
        }
        // porta, janelas e varanda
        o.por(0, 1, v0, Blocos.estado(Blocos.PORTA, 2));
        o.por(0, 2, v0, Blocos.estado(Blocos.PORTA, 2 | 8));
        o.por(0, 0, v0 - 1, Blocos.CALCADA);
        int janela = estilo == 1 ? Blocos.COBOGO : Blocos.VIDRO;
        o.por(-2, 2, v0, janela);
        o.por(2, 2, v0, janela);
        o.por(larg, 2, v0 + 2, janela);
        o.por(-larg, 2, v0 + 2, janela);
        o.por(0, 2, v1, janela);
        o.por(1, 2, v0 - 1, Blocos.estado(Blocos.TOCHA, 3));
        // dentro
        o.por(-larg + 1, 1, v1 - 1, Blocos.estado(Blocos.REDE, 1));
        o.por(-larg + 2, 1, v1 - 1, Blocos.estado(Blocos.REDE, 1 | 4));
        o.por(larg - 1, 1, v0 + 1, Blocos.BANCADA);
        if (s.chance(0.6f)) o.por(larg - 1, 1, v0 + 2, Blocos.estado(Blocos.FORNO, 3));
        o.por(-larg + 1, 1, v0 + 1, Blocos.LAMPIAO);
        o.bau(larg - 1, 1, v1 - 1, 0,
                talvez(s, 0.8f, Itens.BEIJU, 1, 4), talvez(s, 0.7f, Itens.ESPIGA, 2, 6), talvez(s, 0.7f, Itens.MANDIOCA, 2, 5),
                talvez(s, 0.5f, Itens.FIBRA, 2, 8), talvez(s, 0.5f, it("chita" + s.ate(8)), 1, 4), talvez(s, 0.4f, Itens.LINGOTE_COBRE, 1, 4),
                talvez(s, 0.35f, Itens.LINGOTE_FERRO, 1, 3), talvez(s, 0.5f, Itens.RAPADURA, 1, 4), talvez(s, 0.3f, Itens.FRUTA_LOBO, 1, 3),
                talvez(s, 0.3f, it("bandeirinha"), 3, 9), talvez(s, 0.3f, Itens.ROJAO, 1, 3), talvez(s, 0.25f, Itens.VARA, 1, 1));
    }

    private void roca(Obra o, Sorteio s) {
        nivelar(o, -4, 4, -4, 5, 5, Blocos.TERRA);
        int planta = s.chance(0.5f) ? Blocos.MILHO : Blocos.MANDIOCA;
        for (int v = -4; v <= 5; v++) {
            for (int u = -4; u <= 4; u++) {
                boolean borda = Math.abs(u) == 4 || v == -4 || v == 5;
                if (borda) {
                    o.por(u, 0, v, Blocos.GRAMA);
                    if (!(v == -4 && u == 0)) o.por(u, 1, v, Blocos.CERCA);
                } else if (u == 0) {
                    o.por(u, 0, v, Blocos.AGUA);
                } else {
                    o.por(u, 0, v, Blocos.estado(Blocos.TERRA_ARADA, 1));
                    o.por(u, 1, v, Blocos.estado(u < 0 ? planta : Blocos.MILHO + Blocos.MANDIOCA - planta, s.entre(3, 7)));
                }
            }
        }
        o.por(0, 1, -4, 0);
        o.por(0, 0, -4, Blocos.TERRA_SECA);
        for (int y = 1; y <= 2; y++) o.por(3, y, 4, y == 2 ? Blocos.estado(Blocos.CHITA, 0) : Blocos.CERCA);
    }

    private void poco(Obra o) {
        nivelar(o, -2, 2, -3, 2, 5, Blocos.PEDRA_BRUTA);
        for (int v = -1; v <= 1; v++) {
            for (int u = -1; u <= 1; u++) {
                boolean centro = u == 0 && v == 0;
                for (int y = -5; y <= 0; y++) o.por(u, y, v, centro ? y < -4 ? Blocos.PEDRA : Blocos.AGUA : Blocos.PEDRA_LAVRADA);
                if (!centro) o.por(u, 1, v, Blocos.PEDRA_BRUTA);
                if (u != 0 && v != 0) {
                    o.por(u, 2, v, Blocos.CERCA);
                    o.por(u, 3, v, Blocos.CERCA);
                }
                o.por(u, 4, v, centro ? Blocos.TELHA : Blocos.estado(Blocos.LAJE_PEDRA, 3 << 1));
            }
        }
        o.por(0, 3, 0, Blocos.estado(Blocos.LAMPIAO, 1));
    }
}
