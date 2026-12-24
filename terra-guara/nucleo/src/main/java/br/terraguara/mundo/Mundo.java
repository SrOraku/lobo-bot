package br.terraguara.mundo;

import br.terraguara.bloco.Bloco;
import br.terraguara.bloco.Blocos;
import br.terraguara.bloco.Forma;
import br.terraguara.bloco.Formas;
import br.terraguara.entidade.Criatura;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Fabrica;
import br.terraguara.entidade.ItemSolto;
import br.terraguara.entidade.Jogador;
import br.terraguara.item.Inventario;
import br.terraguara.item.Pilha;
import br.terraguara.util.Caixas;
import br.terraguara.util.Dir;
import br.terraguara.util.Mat;
import br.terraguara.util.Sorteio;
import java.util.ArrayList;
import java.util.List;

/** Uma dimensão em jogo: blocos carregados, entidades, tempo e clima. Só pode ser alterada pela thread do jogo. */
public final class Mundo implements LeitorBlocos {
    public static final int TERRA = 0, ENCANTE = 1;
    public static final int DIA = 24000;
    private static final int LADO = 32;

    public final long semente;
    public final int dimensao;
    public final Gerador gerador;
    public final Sorteio sorteio;
    public final Clima clima;
    public Eventos eventos = Eventos.NENHUM;
    public Jogador jogador;
    /** Tempo do mundo em ticks; o resto por {@link #DIA} é a hora (0 = nascer do sol). Dormir faz ele pular. */
    public long tempo;
    /** Conta todos os ticks simulados, sem pulos: é a base da agenda. */
    public long relogio;
    /** 0 pacífico, 1 fácil, 2 normal, 3 difícil. */
    public int dificuldade = 2;
    public boolean cicloDoDia = true, nascemCriaturas = true;

    private final Chunk[] grade = new Chunk[LADO * LADO];
    public final List<Chunk> carregados = new ArrayList<>();
    public final List<Entidade> entidades = new ArrayList<>();
    private final List<Entidade> chegando = new ArrayList<>();
    private final Luz luz = new Luz(this);
    private final Agenda agenda = new Agenda();
    private final Nascedouro nascedouro = new Nascedouro(this);
    private int[] avisos = new int[3 * 256];
    private int nAvisos;
    private boolean avisando;
    private Chunk ultimo;

    public Mundo(long semente, int dimensao, Clima clima) {
        this(semente, dimensao, clima, dimensao == ENCANTE ? new GeradorEncante(semente) : new GeradorTerra(semente));
    }

    public Mundo(long semente, int dimensao, Clima clima, Gerador gerador) {
        this.semente = semente;
        this.dimensao = dimensao;
        this.gerador = gerador;
        this.clima = clima;
        this.sorteio = new Sorteio(System.nanoTime() ^ semente);
    }

    // ------------------------------------------------------------------ chunks

    public Chunk chunk(int cx, int cz) {
        Chunk c = ultimo;
        if (c != null && c.cx == cx && c.cz == cz) return c;
        c = grade[(cx & LADO - 1) | (cz & LADO - 1) * LADO];
        if (c == null || c.cx != cx || c.cz != cz) return null;
        ultimo = c;
        return c;
    }

    public boolean carregado(int x, int z) {
        return chunk(x >> 4, z >> 4) != null;
    }

    /** Coloca no mundo um chunk vindo do gerador ou do disco. */
    public void receber(Chunk c) {
        int i = (c.cx & LADO - 1) | (c.cz & LADO - 1) * LADO;
        if (grade[i] != null) retirar(grade[i]);
        grade[i] = c;
        carregados.add(c);
        c.vizinhos = 0;
        for (int dz = -1; dz <= 1; dz++) {
            for (int dx = -1; dx <= 1; dx++) {
                Chunk v = dx == 0 && dz == 0 ? null : chunk(c.cx + dx, c.cz + dz);
                if (v == null) continue;
                v.vizinhos++;
                c.vizinhos++;
            }
        }
        luz.costurar(c);
        for (int s = 0; s < Chunk.SECOES; s++) c.malhas[s].suja = true;
        for (int[] t : c.ticksPendentes) agenda.marcar(t[0], t[1], t[2], t[3], relogio + t[4]);
        c.ticksPendentes = new ArrayList<>();
        if (!c.povoado) {
            c.povoado = true;
            for (Chunk.Nascimento n : c.nascimentos) {
                if (dificuldade == 0 && Fabrica.ehHostil(n.tipo())) continue;
                Entidade e = Fabrica.criar(n.tipo(), this);
                e.posicionar(n.x(), n.y(), n.z());
                entrar(e);
                c.modificado = true;
            }
        }
        c.nascimentos = new ArrayList<>();
        if (c.entidadesSalvas != null) {
            Salvamento.lerEntidades(c.entidadesSalvas, this);
            c.entidadesSalvas = null;
        }
    }

    /** Tira um chunk da memória. Quem chama deve ter salvo antes o que interessa. */
    public void retirar(Chunk c) {
        int i = (c.cx & LADO - 1) | (c.cz & LADO - 1) * LADO;
        if (grade[i] != c) return;
        grade[i] = null;
        ultimo = null;
        carregados.remove(c);
        for (int dz = -1; dz <= 1; dz++) {
            for (int dx = -1; dx <= 1; dx++) {
                Chunk v = chunk(c.cx + dx, c.cz + dz);
                if (v != null) v.vizinhos--;
            }
        }
        for (int s = 0; s < Chunk.SECOES; s++) c.malhas[s].descartar = true;
        entidades.removeIf(e -> e != jogador && e.persistente() && Mat.piso(e.x) >> 4 == c.cx && Mat.piso(e.z) >> 4 == c.cz);
    }

    List<int[]> ticksDoChunk(Chunk c, boolean manter) {
        return agenda.retirarChunk(c.cx, c.cz, relogio, manter);
    }

    // ------------------------------------------------------------------ leitura

    @Override
    public int estado(int x, int y, int z) {
        if (y < 0) return Blocos.ROCHA_MAE;
        if (y >= Chunk.ALTURA) return 0;
        Chunk c = chunk(x >> 4, z >> 4);
        return c == null ? 0 : c.blocos[y << 8 | (z & 15) << 4 | x & 15] & 0xFFFF;
    }

    public int id(int x, int y, int z) {
        return estado(x, y, z) & 255;
    }

    public Bloco bloco(int x, int y, int z) {
        return Blocos.de(estado(x, y, z));
    }

    public boolean opaco(int x, int y, int z) {
        return Blocos.OPACO[estado(x, y, z) & 255];
    }

    public int luzCeu(int x, int y, int z) {
        if (y >= Chunk.ALTURA) return 15;
        Chunk c = y < 0 ? null : chunk(x >> 4, z >> 4);
        return c == null ? 0 : c.luz[Chunk.indice(x, y, z)] >> 4 & 15;
    }

    public int luzBloco(int x, int y, int z) {
        Chunk c = y < 0 || y >= Chunk.ALTURA ? null : chunk(x >> 4, z >> 4);
        return c == null ? 0 : c.luz[Chunk.indice(x, y, z)] & 15;
    }

    /** Luz percebida pelas criaturas: considera a hora do dia e o tempo fechado. */
    public int luzTotal(int x, int y, int z) {
        return Math.max(luzCeu(x, y, z) - escurecimento(), luzBloco(x, y, z));
    }

    /** Claridade do sol, de 0 (noite) a 1 (dia). */
    public float claridade() {
        if (dimensao == ENCANTE) return 0.45f;
        double a = Math.sin(hora() * Math.PI * 2 / DIA);
        return Mat.suave(-0.12f, 0.28f, (float) a);
    }

    public int escurecimento() {
        if (dimensao == ENCANTE) return 6;
        return Math.min(12, Math.round((1 - claridade()) * 11 + clima.chuva * 2 + clima.trovoada * 3));
    }

    public int hora() {
        return (int) (tempo % DIA);
    }

    public boolean noite() {
        return dimensao == TERRA && claridade() < 0.25f;
    }

    /** Altura do primeiro lugar livre acima do chão, considerando qualquer bloco sólido ou líquido. */
    public int chao(int x, int z) {
        for (int y = Chunk.ALTURA - 1; y > 0; y--) {
            int id = id(x, y, z);
            if (Blocos.SOLIDO[id] || Blocos.de(id).forma == Forma.LIQUIDO) return y + 1;
        }
        return 1;
    }

    public boolean ceuAberto(int x, int y, int z) {
        Chunk c = chunk(x >> 4, z >> 4);
        return c != null && y > c.topoEm(x, z);
    }

    public Bioma bioma(int x, int z) {
        Chunk c = chunk(x >> 4, z >> 4);
        return c == null ? gerador.biomaEm(x, z) : c.biomaEm(x, z);
    }

    public boolean choveEm(int x, int y, int z) {
        return clima.chuva > 0.3f && dimensao == TERRA && ceuAberto(x, y, z) && bioma(x, z) != Bioma.CAATINGA;
    }

    // ------------------------------------------------------------------ escrita

    public boolean definir(int x, int y, int z, int estado) {
        return definir(x, y, z, estado, true);
    }

    /** Troca um bloco, refaz a luz e a malha e, se pedido, avisa os vizinhos. */
    public boolean definir(int x, int y, int z, int estado, boolean avisar) {
        if (y < 0 || y >= Chunk.ALTURA) return false;
        Chunk c = chunk(x >> 4, z >> 4);
        if (c == null) return false;
        int i = Chunk.indice(x, y, z), antes = c.blocos[i] & 0xFFFF;
        if (antes == estado) return false;
        int idA = antes & 255, idN = estado & 255, s = y >> 4;
        c.blocos[i] = (short) estado;
        c.modificado = true;
        if (idA == 0 && idN != 0) c.cheios[s]++;
        else if (idA != 0 && idN == 0) c.cheios[s]--;
        if (Blocos.de(idA).tickAleatorio) c.vivos[s]--;
        if (Blocos.de(idN).tickAleatorio) c.vivos[s]++;
        int col = i & 255, topo = c.topo[col];
        if (Blocos.OPACIDADE[idN] > 0) {
            if (y > topo) c.topo[col] = (byte) y;
        } else if (y == topo) {
            c.recalcularTopo(col, y);
        }
        if (idA != idN) {
            c.entidadesBloco.remove(i);
            EntidadeBloco e = EntidadeBloco.paraBloco(idN);
            if (e != null) {
                e.x = x;
                e.y = y;
                e.z = z;
                c.entidadesBloco.put(i, e);
            }
        }
        luz.aoMudar(x, y, z, antes, estado);
        sujarMalha(c, x, y, z);
        if (avisar) avisarVizinhos(x, y, z);
        if (idA != idN && Blocos.ehTronco(idA) && !Blocos.ehTronco(idN)) Regras.soltarFolhas(this, x, y, z);
        return true;
    }

    void sujarMalha(Chunk c, int x, int y, int z) {
        int s = y >> 4;
        c.malhas[s].suja = true;
        int lx = x & 15, ly = y & 15, lz = z & 15;
        if (lx > 0 && lx < 15 && ly > 0 && ly < 15 && lz > 0 && lz < 15) return;
        for (int sx = x - 1 >> 4; sx <= x + 1 >> 4; sx++) {
            for (int sz = z - 1 >> 4; sz <= z + 1 >> 4; sz++) {
                Chunk v = sx == c.cx && sz == c.cz ? c : chunk(sx, sz);
                if (v == null) continue;
                for (int sy = Math.max(0, y - 1 >> 4); sy <= Math.min(Chunk.SECOES - 1, y + 1 >> 4); sy++) v.malhas[sy].suja = true;
            }
        }
    }

    /** Avisa o bloco e os seis vizinhos de que algo mudou ali. Os avisos são enfileirados para não estourar a pilha. */
    public void avisarVizinhos(int x, int y, int z) {
        enfileirar(x, y, z);
        for (int f = 0; f < 6; f++) enfileirar(x + Dir.X[f], y + Dir.Y[f], z + Dir.Z[f]);
        if (avisando) return;
        avisando = true;
        try {
            for (int i = 0; i < nAvisos; i++) Regras.aviso(this, avisos[i * 3], avisos[i * 3 + 1], avisos[i * 3 + 2]);
        } finally {
            nAvisos = 0;
            avisando = false;
        }
    }

    private void enfileirar(int x, int y, int z) {
        if (y < 0 || y >= Chunk.ALTURA || nAvisos > 60000) return;
        if (nAvisos * 3 + 3 > avisos.length) avisos = java.util.Arrays.copyOf(avisos, avisos.length * 2);
        avisos[nAvisos * 3] = x;
        avisos[nAvisos * 3 + 1] = y;
        avisos[nAvisos * 3 + 2] = z;
        nAvisos++;
    }

    public void agendar(int x, int y, int z, int atraso) {
        agenda.marcar(x, y, z, id(x, y, z), relogio + atraso);
    }

    public EntidadeBloco entidadeBloco(int x, int y, int z) {
        Chunk c = y < 0 || y >= Chunk.ALTURA ? null : chunk(x >> 4, z >> 4);
        return c == null ? null : c.entidadesBloco.get(Chunk.indice(x, y, z));
    }

    /**
     * Quebra um bloco com som e lascas. Se {@code soltar}, os itens caem conforme a ferramenta usada.
     */
    public void quebrar(int x, int y, int z, Pilha ferramenta, boolean soltar) {
        int e = estado(x, y, z), id = e & 255;
        if (id == 0) return;
        Bloco b = Blocos.de(id);
        eventos.lascas(e, x + 0.5, y + 0.5, z + 0.5, 22, 1f);
        eventos.som("quebra_" + b.material.name().toLowerCase(java.util.Locale.ROOT), x + 0.5, y + 0.5, z + 0.5, 1f, 0.9f + sorteio.real() * 0.2f);
        EntidadeBloco eb = entidadeBloco(x, y, z);
        if (eb != null && eb.inventario() != null) derramar(eb.inventario(), x, y, z);
        if (soltar) for (Pilha p : Quedas.de(this, e, ferramenta)) soltarItem(x + 0.5, y + 0.4, z + 0.5, p);
        int resto = b.encharcado ? Blocos.AGUA : 0;
        Regras.aoQuebrar(this, x, y, z, e);
        definir(x, y, z, resto);
    }

    private void derramar(Inventario inv, int x, int y, int z) {
        for (Pilha p : inv.vagas) if (p != null) soltarItem(x + 0.5, y + 0.5, z + 0.5, p);
        inv.limpar();
    }

    public ItemSolto soltarItem(double x, double y, double z, Pilha p) {
        if (p == null || p.qtd <= 0) return null;
        ItemSolto i = new ItemSolto(this, p);
        i.posicionar(x, y, z);
        i.vx = (sorteio.real() - 0.5) * 0.16;
        i.vy = 0.16 + sorteio.real() * 0.06;
        i.vz = (sorteio.real() - 0.5) * 0.16;
        entrar(i);
        return i;
    }

    // ------------------------------------------------------------------ entidades

    public void entrar(Entidade e) {
        chegando.add(e);
    }

    public int contarPerto(double x, double y, double z, double raio, String tipo) {
        int n = 0;
        for (Entidade e : entidades) {
            if (e instanceof Criatura c && c.tipo.equals(tipo) && e.distancia2(x, y, z) < raio * raio) n++;
        }
        return n;
    }

    /** Há espaço de dois blocos livres com chão firme embaixo. */
    public boolean cabeEmPe(int x, int y, int z) {
        return y > 0 && y < Chunk.ALTURA - 1 && Blocos.SOLIDO[id(x, y - 1, z)] && livre(x, y, z) && livre(x, y + 1, z);
    }

    private boolean livre(int x, int y, int z) {
        Bloco b = bloco(x, y, z);
        return !b.solido && b.forma != Forma.LIQUIDO && !b.encharcado;
    }

    /** Junta as caixas de colisão dos blocos que encostam na região pedida. */
    public void colisoes(double x0, double y0, double z0, double x1, double y1, double z1, Caixas saida) {
        int bx0 = Mat.piso(x0), by0 = Mat.piso(y0) - 1, bz0 = Mat.piso(z0), bx1 = Mat.piso(x1), by1 = Mat.piso(y1), bz1 = Mat.piso(z1);
        for (int y = by0; y <= by1; y++) {
            for (int z = bz0; z <= bz1; z++) {
                for (int x = bx0; x <= bx1; x++) {
                    int e = estado(x, y, z), id = e & 255;
                    if (!Blocos.SOLIDO[id]) continue;
                    if (Blocos.OPACO[id]) saida.incluir(x, y, z, x + 1, y + 1, z + 1);
                    else Formas.colisao(this, x, y, z, e, saida);
                }
            }
        }
    }

    // ------------------------------------------------------------------ simulação

    /** Avança 1/20 de segundo. */
    public void tick(int alcance) {
        relogio++;
        if (cicloDoDia) tempo++;
        if (dimensao == TERRA) clima.tick(this);
        Agenda.Tarefa t;
        int feitas = 0;
        while (feitas++ < 1500 && (t = agenda.vencida(relogio)) != null) {
            if (carregado(t.x(), t.z()) && id(t.x(), t.y(), t.z()) == t.id()) Regras.agendado(this, t.x(), t.y(), t.z());
        }
        if (jogador != null) {
            int pcx = Mat.piso(jogador.x) >> 4, pcz = Mat.piso(jogador.z) >> 4;
            for (int i = 0; i < carregados.size(); i++) {
                Chunk c = carregados.get(i);
                if (Math.abs(c.cx - pcx) > alcance || Math.abs(c.cz - pcz) > alcance || c.vizinhos < 8) continue;
                ticksAleatorios(c);
                if (c.entidadesBloco.isEmpty()) continue;
                for (EntidadeBloco e : new ArrayList<>(c.entidadesBloco.values())) if (e.tick(this)) c.modificado = true;
            }
        }
        if (!chegando.isEmpty()) {
            entidades.addAll(chegando);
            chegando.clear();
        }
        // Quem está montado se move depois da montaria, para os dois ficarem na mesma posição.
        for (int volta = 0; volta < 2; volta++) {
            for (int i = 0; i < entidades.size(); i++) {
                Entidade e = entidades.get(i);
                if (e.removida || e.montaria != null != (volta == 1) || e.ultimoTick == relogio) continue;
                Chunk c = chunk(Mat.piso(e.x) >> 4, Mat.piso(e.z) >> 4);
                if (c == null || e != jogador && c.vizinhos < 8) continue;
                e.ultimoTick = relogio;
                e.tickBase();
            }
        }
        entidades.removeIf(e -> e.removida && e != jogador);
        if (nascemCriaturas) nascedouro.tick();
    }

    private void ticksAleatorios(Chunk c) {
        for (int s = 0; s < Chunk.SECOES; s++) {
            if (c.vivos[s] <= 0) continue;
            for (int k = 0; k < 3; k++) {
                int r = (int) (sorteio.longo() >>> 40), i = s << 12 | r & 4095, e = c.blocos[i] & 0xFFFF;
                if (!Blocos.de(e).tickAleatorio) continue;
                Regras.aleatorio(this, c.cx * 16 + (i & 15), i >> 8, c.cz * 16 + (i >> 4 & 15), e);
            }
        }
    }

    /** Direção (x, z) para onde a água empurra nesta posição. */
    public void correnteza(int x, int y, int z, double[] saida) {
        Fluidos.correnteza(this, x, y, z, saida);
    }

    /** Raio de tempestade: clarão, susto e estrago em quem estiver embaixo. */
    public void raio(int x, int z) {
        if (!carregado(x, z)) return;
        int y = chao(x, z);
        eventos.clarao(x + 0.5, z + 0.5);
        eventos.som("trovao", x + 0.5, y, z + 0.5, 4f, 0.8f + sorteio.real() * 0.3f);
        for (int i = 0; i < 24; i++) {
            eventos.particula(Eventos.Particula.FAISCA, x + 0.5, y + 0.3, z + 0.5, sorteio.normal() * 0.12, sorteio.real() * 0.25, sorteio.normal() * 0.12);
        }
        for (Entidade e : new ArrayList<>(entidades)) {
            if (e.distancia2(x + 0.5, y, z + 0.5) < 9 && !(e instanceof ItemSolto)) e.ferir(5, null);
        }
        if (id(x, y - 1, z) == Blocos.BARRIL_POLVORA) Regras.acenderBarril(this, x, y - 1, z);
    }

    public int tarefasPendentes() {
        return agenda.tamanho();
    }
}
