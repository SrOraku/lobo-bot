package br.terraguara.jogo;

import br.terraguara.mundo.Chunk;
import br.terraguara.mundo.Luz;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Salvamento;
import br.terraguara.util.Mat;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;

/** Mantém carregados os chunks em volta de um ponto. Gerar e ler do disco acontece em outras threads. */
final class Carregador {
    private static final int MAX = 16;
    private static final int[][] ORDEM;

    static {
        List<int[]> l = new ArrayList<>();
        for (int z = -MAX; z <= MAX; z++) for (int x = -MAX; x <= MAX; x++) l.add(new int[] {x, z});
        l.sort((a, b) -> Integer.compare(a[0] * a[0] + a[1] * a[1], b[0] * b[0] + b[1] * b[1]));
        ORDEM = l.toArray(new int[0][]);
    }

    private final Mundo mundo;
    private final Salvamento salva;
    private final ExecutorService obreiros;
    private final int maximoDePedidos;
    private final ConcurrentLinkedQueue<Object[]> prontos = new ConcurrentLinkedQueue<>();
    private final Set<Long> pedidos = new HashSet<>();
    private volatile boolean fechado;
    private int volta;
    /** Erro numa thread de geração, para não sumir em silêncio. */
    volatile Throwable erro;

    Carregador(Mundo mundo, Salvamento salva, ExecutorService obreiros, int threads) {
        this.mundo = mundo;
        this.salva = salva;
        this.obreiros = obreiros;
        maximoDePedidos = threads * 2 + 1;
    }

    private static long chave(int cx, int cz) {
        return (long) cx << 32 | cz & 0xFFFFFFFFL;
    }

    /** {@code limiteNs}: tempo que pode gastar neste quadro encaixando chunks prontos. */
    void atualizar(double x, double z, int alcance, long limiteNs) {
        int cx = Mat.piso(x) >> 4, cz = Mat.piso(z) >> 4, raio = Math.min(MAX, alcance + 1);
        long t = System.nanoTime();
        Object[] r;
        while ((r = prontos.poll()) != null) {
            Chunk c = (Chunk) r[1];
            pedidos.remove((Long) r[0]);
            if (c == null || Math.abs(c.cx - cx) > raio + 1 || Math.abs(c.cz - cz) > raio + 1) continue;
            mundo.receber(c);
            if (System.nanoTime() - t > limiteNs) break;
        }
        if (volta++ % 8 == 0) descarregar(cx, cz, raio + 2);
        for (int[] o : ORDEM) {
            if (pedidos.size() >= maximoDePedidos) break;
            if (o[0] * o[0] + o[1] * o[1] > (raio + 0.5) * (raio + 0.5)) break;
            int nx = cx + o[0], nz = cz + o[1];
            if (mundo.chunk(nx, nz) != null || !pedidos.add(chave(nx, nz))) continue;
            pedir(nx, nz);
        }
    }

    private void pedir(int cx, int cz) {
        obreiros.execute(() -> {
            Chunk c = null;
            try {
                if (!fechado) {
                    c = salva == null ? null : salva.lerChunk(mundo.dimensao, cx, cz);
                    if (c == null) {
                        c = mundo.gerador.gerar(cx, cz);
                        Luz.inicial(c);
                    }
                }
            } catch (RuntimeException | Error e) {
                erro = e;
            }
            prontos.add(new Object[] {chave(cx, cz), c});
        });
    }

    private void descarregar(int cx, int cz, int raio) {
        int feitos = 0;
        for (int i = mundo.carregados.size() - 1; i >= 0 && feitos < 3; i--) {
            Chunk c = mundo.carregados.get(i);
            if (Math.abs(c.cx - cx) <= raio && Math.abs(c.cz - cz) <= raio) continue;
            if (salva != null) salva.gravarChunk(mundo, c, true);
            mundo.retirar(c);
            feitos++;
        }
    }

    /** Quantos chunks do quadrado em volta já chegaram, de 0 a 1. */
    float pronto(double x, double z, int raio) {
        int cx = Mat.piso(x) >> 4, cz = Mat.piso(z) >> 4, n = 0;
        for (int dz = -raio; dz <= raio; dz++) for (int dx = -raio; dx <= raio; dx++) if (mundo.chunk(cx + dx, cz + dz) != null) n++;
        return (float) n / ((raio * 2 + 1) * (raio * 2 + 1));
    }

    /** Grava tudo que mudou e larga os chunks. */
    void fechar() {
        fechado = true;
        for (Chunk c : new ArrayList<>(mundo.carregados)) {
            if (salva != null) salva.gravarChunk(mundo, c, true);
            mundo.retirar(c);
        }
        prontos.clear();
        pedidos.clear();
    }
}
