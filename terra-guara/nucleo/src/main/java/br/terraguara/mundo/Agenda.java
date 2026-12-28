package br.terraguara.mundo;

import java.util.HashSet;
import java.util.PriorityQueue;
import java.util.Set;

/** Atualizações de blocos marcadas para o futuro (água correndo, areia caindo, botões soltando...). */
final class Agenda {
    record Tarefa(int x, int y, int z, int id, long quando, long ordem) implements Comparable<Tarefa> {
        @Override
        public int compareTo(Tarefa o) {
            return quando != o.quando ? Long.compare(quando, o.quando) : Long.compare(ordem, o.ordem);
        }
    }

    private record Chave(int x, int y, int z, int id) {}

    private final PriorityQueue<Tarefa> fila = new PriorityQueue<>();
    private final Set<Chave> marcadas = new HashSet<>();
    private long ordem;

    void marcar(int x, int y, int z, int id, long quando) {
        if (marcadas.add(new Chave(x, y, z, id))) fila.add(new Tarefa(x, y, z, id, quando, ordem++));
    }

    /** Próxima tarefa vencida, ou null. */
    Tarefa vencida(long agora) {
        Tarefa t = fila.peek();
        if (t == null || t.quando > agora) return null;
        fila.poll();
        marcadas.remove(new Chave(t.x, t.y, t.z, t.id));
        return t;
    }

    /** Retira e devolve as tarefas de um chunk que vai sair da memória. */
    java.util.List<int[]> retirarChunk(int cx, int cz, long agora, boolean manter) {
        java.util.List<int[]> r = new java.util.ArrayList<>();
        for (java.util.Iterator<Tarefa> it = fila.iterator(); it.hasNext();) {
            Tarefa t = it.next();
            if (t.x >> 4 != cx || t.z >> 4 != cz) continue;
            r.add(new int[] {t.x, t.y, t.z, t.id, (int) Math.max(1, t.quando - agora)});
            if (!manter) {
                it.remove();
                marcadas.remove(new Chave(t.x, t.y, t.z, t.id));
            }
        }
        return r;
    }

    int tamanho() {
        return fila.size();
    }
}
