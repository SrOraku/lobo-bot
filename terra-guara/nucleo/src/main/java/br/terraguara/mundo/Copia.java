package br.terraguara.mundo;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Um mundo inteiro num arquivo só, para levar a outro celular ou a uma nova instalação do jogo. */
public final class Copia {
    /** Os únicos nomes que o jogo grava. Nada fora disto entra ou sai, então um arquivo mal-intencionado não escreve em outras pastas. */
    private static final Pattern NOMES = Pattern.compile("mundo\\.properties|jogador\\.dat|d\\d/-?\\d{1,9}_-?\\d{1,9}/-?\\d{1,9}_-?\\d{1,9}\\.tgc");
    private static final long MAXIMO_POR_ARQUIVO = 32L << 20, MAXIMO = 4L << 30;

    private Copia() {}

    /** O arquivo escolhido não serve; a mensagem já está pronta para mostrar à pessoa. */
    public static final class Recusada extends IOException {
        Recusada(String motivo) {
            super(motivo);
        }
    }

    /** Escreve a pasta do mundo num zip. Não fecha a saída. */
    public static void guardar(File pasta, OutputStream saida) throws IOException {
        if (!new File(pasta, "mundo.properties").exists()) throw new Recusada("Esse mundo não existe mais.");
        ZipOutputStream z = new ZipOutputStream(new BufferedOutputStream(saida, 1 << 16));
        // Os pedaços do mundo já são gravados comprimidos: caprichar aqui só gastaria bateria.
        z.setLevel(Deflater.BEST_SPEED);
        juntar(pasta, "", z, new byte[1 << 16]);
        z.finish();
        z.flush();
    }

    private static void juntar(File pasta, String prefixo, ZipOutputStream z, byte[] b) throws IOException {
        File[] dentro = pasta.listFiles();
        if (dentro == null) return;
        for (File f : dentro) {
            String nome = prefixo + f.getName();
            if (f.isDirectory()) juntar(f, nome + "/", z, b);
            else if (NOMES.matcher(nome).matches()) {
                z.putNextEntry(new ZipEntry(nome));
                try (InputStream e = new FileInputStream(f)) {
                    for (int q; (q = e.read(b)) > 0; ) z.write(b, 0, q);
                }
                z.closeEntry();
            }
        }
    }

    /** Lê um zip feito por {@link #guardar} e monta com ele um mundo novo dentro de {@code raiz}. Devolve a pasta criada. */
    public static File trazer(InputStream entrada, File raiz) throws IOException {
        // Monta tudo ao lado e só no fim muda para a pasta dos mundos: se parar no meio, nada pela metade aparece na lista.
        File obra = new File(raiz.getParentFile(), "trazendo");
        Salvamento.apagar(obra);
        try {
            desembrulhar(entrada, obra);
            if (!new File(obra, "mundo.properties").exists()) throw new Recusada("Esse arquivo não é uma cópia de mundo do Terra Guará.");
            Salvamento s = new Salvamento(obra);
            String nome = nomeLivre(s.dados.getProperty("nome", "Mundo"), raiz);
            s.dados.setProperty("nome", nome);
            s.gravarDados();
            s.fechar();
            IOException falha = s.pegarFalha();
            if (falha != null) throw falha;
            raiz.mkdirs();
            File pasta = Salvamento.novaPasta(raiz, nome);
            if (!obra.renameTo(pasta)) throw new IOException("Não consegui mudar a cópia para " + pasta);
            return pasta;
        } finally {
            Salvamento.apagar(obra);
        }
    }

    private static void desembrulhar(InputStream entrada, File destino) throws IOException {
        ZipInputStream z = new ZipInputStream(new BufferedInputStream(entrada, 1 << 16));
        byte[] b = new byte[1 << 16];
        long tudo = 0;
        for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
            if (!NOMES.matcher(e.getName()).matches()) continue;
            File f = new File(destino, e.getName());
            f.getParentFile().mkdirs();
            long n = 0;
            try (OutputStream s = new FileOutputStream(f)) {
                for (int q; (q = z.read(b)) > 0; ) {
                    n += q;
                    if (n > MAXIMO_POR_ARQUIVO || tudo + n > MAXIMO) throw new Recusada("Esse arquivo é grande demais para ser um mundo do Terra Guará.");
                    s.write(b, 0, q);
                }
            }
            tudo += n;
        }
    }

    /** Se já houver um mundo com esse nome, acrescenta um número. */
    private static String nomeLivre(String nome, File raiz) {
        Set<String> usados = new HashSet<>();
        for (Salvamento.Resumo r : Salvamento.listar(raiz)) usados.add(r.nome());
        String livre = nome;
        for (int i = 2; usados.contains(livre); i++) livre = nome + " " + i;
        return livre;
    }
}
