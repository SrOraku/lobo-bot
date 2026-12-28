package br.terraguara.mundo;

import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Fabrica;
import br.terraguara.entidade.Jogador;
import br.terraguara.util.Mat;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/**
 * Pasta de um mundo no disco: {@code mundo.properties}, {@code jogador.dat} e um arquivo por chunk modificado.
 * A gravação acontece numa thread própria e cada arquivo é escrito ao lado e só depois trocado, para nunca ficar pela metade.
 */
public final class Salvamento {
    private static final int VERSAO = 1;

    public final File pasta;
    public final Properties dados = new Properties();
    private final ExecutorService escrita = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "gravador");
        t.setPriority(Thread.MIN_PRIORITY + 1);
        return t;
    });
    /** Chunks que já saíram da memória mas ainda não chegaram ao disco. */
    private final Map<String, byte[]> pendentes = new ConcurrentHashMap<>();
    private volatile IOException falha;

    public Salvamento(File pasta) {
        this.pasta = pasta;
        File f = new File(pasta, "mundo.properties");
        if (f.exists()) {
            try (InputStreamReader r = new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8)) {
                dados.load(r);
            } catch (IOException e) {
                falha = e;
            }
        }
    }

    // ------------------------------------------------------------------ lista de mundos

    public record Resumo(File pasta, String nome, boolean criativo, long quando, long semente, long tempo) {}

    public static List<Resumo> listar(File raiz) {
        List<Resumo> r = new ArrayList<>();
        File[] pastas = raiz.listFiles(File::isDirectory);
        if (pastas == null) return r;
        for (File p : pastas) {
            File f = new File(p, "mundo.properties");
            if (!f.exists()) continue;
            Properties d = new Properties();
            try (InputStreamReader l = new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8)) {
                d.load(l);
                r.add(new Resumo(p, d.getProperty("nome", p.getName()), "1".equals(d.getProperty("criativo")), Long.parseLong(d.getProperty("quando", "0")),
                        Long.parseLong(d.getProperty("semente", "0")), Long.parseLong(d.getProperty("tempo", "0"))));
            } catch (IOException | IllegalArgumentException e) {
                // Um mundo ilegível não deve impedir os outros de aparecerem.
                continue;
            }
        }
        r.sort((a, b) -> Long.compare(b.quando, a.quando));
        return r;
    }

    /** Escolhe a pasta de um mundo novo, com um nome sem acentos nem sinais, que qualquer sistema de arquivos aceita. */
    public static File novaPasta(File raiz, String nome) {
        String base = Normalizer.normalize(nome, Normalizer.Form.NFD).replaceAll("[^A-Za-z0-9 _-]", "").trim().replace(' ', '_');
        if (base.isEmpty()) base = "mundo";
        File p = new File(raiz, base);
        for (int i = 2; p.exists(); i++) p = new File(raiz, base + "_" + i);
        return p;
    }

    public static boolean apagar(File pasta) {
        File[] dentro = pasta.listFiles();
        if (dentro != null) for (File f : dentro) apagar(f);
        return pasta.delete();
    }

    // ------------------------------------------------------------------ propriedades e jogador

    public long longo(String chave, long padrao) {
        try {
            return Long.parseLong(dados.getProperty(chave, Long.toString(padrao)));
        } catch (NumberFormatException e) {
            return padrao;
        }
    }

    public void gravarDados() {
        Properties copia = new Properties();
        copia.putAll(dados);
        agendar(() -> gravarSeguro(new File(pasta, "mundo.properties"), true, s -> {
            Writer w = new OutputStreamWriter(s, StandardCharsets.UTF_8);
            copia.store(w, "Terra Guara");
            w.flush();
        }));
    }

    public void gravarJogador(Jogador j) {
        try {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            DataOutputStream s = new DataOutputStream(b);
            s.writeInt(VERSAO);
            j.gravar(s);
            s.flush();
            byte[] dadosJogador = b.toByteArray();
            agendar(() -> gravarSeguro(new File(pasta, "jogador.dat"), true, o -> o.write(dadosJogador)));
        } catch (IOException e) {
            falha = e;
        }
    }

    public boolean lerJogador(Jogador j) {
        File f = new File(pasta, "jogador.dat");
        if (!f.exists()) return false;
        try (DataInputStream e = new DataInputStream(new ByteArrayInputStream(lerTudo(f)))) {
            e.readInt();
            j.ler(e);
            return true;
        } catch (IOException e) {
            falha = e;
            return false;
        }
    }

    // ------------------------------------------------------------------ chunks

    private String nomeDoChunk(int dimensao, int cx, int cz) {
        return "d" + dimensao + "/" + Math.floorDiv(cx, 16) + "_" + Math.floorDiv(cz, 16) + "/" + cx + "_" + cz + ".tgc";
    }

    /** Serializa agora e grava em segundo plano. {@code saindo} = o chunk vai deixar a memória em seguida. */
    public void gravarChunk(Mundo m, Chunk c, boolean saindo) {
        List<Entidade> moradores = new ArrayList<>();
        for (Entidade e : m.entidades) {
            if (e != m.jogador && !e.removida && e.persistente() && Mat.piso(e.x) >> 4 == c.cx && Mat.piso(e.z) >> 4 == c.cz) moradores.add(e);
        }
        if (!c.modificado && moradores.isEmpty()) return;
        try {
            byte[] bytes = serializar(m, c, moradores, !saindo);
            String nome = nomeDoChunk(m.dimensao, c.cx, c.cz);
            pendentes.put(nome, bytes);
            c.modificado = false;
            agendar(() -> {
                gravarSeguro(new File(pasta, nome), false, s -> s.write(bytes));
                pendentes.remove(nome, bytes);
            });
        } catch (IOException e) {
            falha = e;
        }
    }

    private static byte[] serializar(Mundo m, Chunk c, List<Entidade> moradores, boolean manterTicks) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream(8192);
        DataOutputStream s = new DataOutputStream(new BufferedOutputStream(new GZIPOutputStream(b)));
        s.writeInt(VERSAO);
        s.writeBoolean(c.povoado);
        byte[] cru = new byte[c.blocos.length * 2];
        for (int i = 0; i < c.blocos.length; i++) {
            cru[i] = (byte) c.blocos[i];
            cru[c.blocos.length + i] = (byte) (c.blocos[i] >> 8);
        }
        s.write(cru);
        s.write(c.bioma);
        for (int i = 0; i < 256; i++) {
            s.writeInt(c.corCapim[i]);
            s.writeInt(c.corAgua[i]);
        }
        s.writeInt(c.entidadesBloco.size());
        for (EntidadeBloco e : c.entidadesBloco.values()) {
            s.writeByte(e.tipo());
            s.writeInt(e.x);
            s.writeInt(e.y);
            s.writeInt(e.z);
            e.gravar(s);
        }
        List<int[]> ticks = m.ticksDoChunk(c, manterTicks);
        s.writeInt(ticks.size());
        for (int[] t : ticks) for (int v : t) s.writeInt(v);
        byte[] ent = gravarEntidades(moradores);
        s.writeInt(ent.length);
        s.write(ent);
        s.close();
        return b.toByteArray();
    }

    /** Lê um chunk salvo, ou devolve null se ele nunca foi modificado. Pode ser chamado de qualquer thread. */
    public Chunk lerChunk(int dimensao, int cx, int cz) {
        String nome = nomeDoChunk(dimensao, cx, cz);
        byte[] bytes = pendentes.get(nome);
        try {
            if (bytes == null) {
                File f = new File(pasta, nome);
                if (!f.exists()) return null;
                bytes = lerTudo(f);
            }
            return desserializar(cx, cz, bytes);
        } catch (IOException | RuntimeException e) {
            falha = new IOException("Chunk " + cx + "," + cz + " ilegível; ele foi gerado de novo", e);
            return null;
        }
    }

    private static Chunk desserializar(int cx, int cz, byte[] bytes) throws IOException {
        Chunk c = new Chunk(cx, cz);
        try (DataInputStream e = new DataInputStream(new GZIPInputStream(new ByteArrayInputStream(bytes), 8192))) {
            int versao = e.readInt();
            if (versao != VERSAO) throw new IOException("Versão de mundo desconhecida: " + versao);
            c.povoado = e.readBoolean();
            byte[] cru = new byte[c.blocos.length * 2];
            e.readFully(cru);
            for (int i = 0; i < c.blocos.length; i++) c.blocos[i] = (short) (cru[i] & 255 | cru[c.blocos.length + i] << 8);
            e.readFully(c.bioma);
            for (int i = 0; i < 256; i++) {
                c.corCapim[i] = e.readInt();
                c.corAgua[i] = e.readInt();
            }
            int n = e.readInt();
            for (int i = 0; i < n; i++) {
                EntidadeBloco eb = EntidadeBloco.porTipo(e.readByte());
                if (eb == null) throw new IOException("Bloco com dados de tipo desconhecido");
                eb.x = e.readInt();
                eb.y = e.readInt();
                eb.z = e.readInt();
                eb.ler(e);
                c.entidadesBloco.put(Chunk.indice(eb.x, eb.y, eb.z), eb);
            }
            int ticks = e.readInt();
            for (int i = 0; i < ticks; i++) c.ticksPendentes.add(new int[] {e.readInt(), e.readInt(), e.readInt(), e.readInt(), e.readInt()});
            c.entidadesSalvas = new byte[e.readInt()];
            e.readFully(c.entidadesSalvas);
        }
        c.recontar();
        Luz.inicial(c);
        return c;
    }

    // ------------------------------------------------------------------ entidades

    static byte[] gravarEntidades(List<Entidade> lista) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        DataOutputStream s = new DataOutputStream(b);
        s.writeInt(lista.size());
        for (Entidade e : lista) {
            ByteArrayOutputStream um = new ByteArrayOutputStream();
            DataOutputStream d = new DataOutputStream(um);
            e.gravar(d);
            s.writeUTF(e.nomeSalvo());
            s.writeInt(um.size());
            s.write(um.toByteArray());
        }
        return b.toByteArray();
    }

    static void lerEntidades(byte[] bytes, Mundo m) {
        try (DataInputStream e = new DataInputStream(new ByteArrayInputStream(bytes))) {
            int n = e.readInt();
            for (int i = 0; i < n; i++) {
                String nome = e.readUTF();
                byte[] dadosEntidade = new byte[e.readInt()];
                e.readFully(dadosEntidade);
                Entidade nova = Fabrica.criarSalva(nome, m);
                if (nova == null) continue;
                nova.ler(new DataInputStream(new ByteArrayInputStream(dadosEntidade)));
                m.entrar(nova);
            }
        } catch (IOException e) {
            m.eventos.aviso("Algumas criaturas deste lugar não puderam ser lidas.");
        }
    }

    // ------------------------------------------------------------------ arquivos

    private interface Escritor {
        void escrever(OutputStream s) throws IOException;
    }

    private void agendar(Runnable r) {
        if (!escrita.isShutdown()) escrita.execute(r);
    }

    /** {@code forcar} espera o disco confirmar; os chunks, que são muitos, dispensam isso. */
    private void gravarSeguro(File destino, boolean forcar, Escritor e) {
        File temp = new File(destino.getPath() + ".tmp");
        try {
            File dir = destino.getParentFile();
            if (!dir.isDirectory() && !dir.mkdirs() && !dir.isDirectory()) throw new IOException("Não foi possível criar " + dir);
            try (FileOutputStream f = new FileOutputStream(temp); BufferedOutputStream s = new BufferedOutputStream(f)) {
                e.escrever(s);
                s.flush();
                if (forcar) f.getFD().sync();
            }
            if (!temp.renameTo(destino)) {
                if (destino.exists() && !destino.delete() || !temp.renameTo(destino)) throw new IOException("Não foi possível gravar " + destino);
            }
        } catch (IOException ex) {
            falha = ex;
        }
    }

    private static byte[] lerTudo(File f) throws IOException {
        try (InputStream e = new FileInputStream(f)) {
            ByteArrayOutputStream b = new ByteArrayOutputStream((int) Math.max(64, f.length()));
            byte[] parte = new byte[8192];
            for (int n; (n = e.read(parte)) > 0;) b.write(parte, 0, n);
            return b.toByteArray();
        }
    }

    /** Último erro de disco, entregue uma única vez. */
    public IOException pegarFalha() {
        IOException f = falha;
        falha = null;
        return f;
    }

    /** Espera tudo que está na fila chegar ao disco. */
    public boolean esperar(int segundos) {
        try {
            return escrita.submit(() -> { }).get(segundos, TimeUnit.SECONDS) == null;
        } catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException e) {
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    public void fechar() {
        escrita.shutdown();
        try {
            if (!escrita.awaitTermination(20, TimeUnit.SECONDS)) falha = new IOException("O disco demorou demais para gravar o mundo");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
