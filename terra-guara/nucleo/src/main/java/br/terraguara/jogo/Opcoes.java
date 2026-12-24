package br.terraguara.jogo;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;

/** Ajustes do jogador. Cada campo simples (número, sim ou não, texto) é gravado com o próprio nome. */
public final class Opcoes {
    /** Distância de visão em chunks. */
    public int alcance = 6;
    /** 0 baixa, 1 média, 2 alta. */
    public int qualidade = 1;
    /** Se o jogo ficar lento, ele mesmo baixa a qualidade e o alcance. Desliga quando o jogador escolhe por conta própria. */
    public boolean aliviaSozinho = true;
    public int campoDeVisao = 72;
    public float sensibilidade = 0.5f, claridade = 0.5f, volume = 0.9f, musica = 0.55f;
    /** Tamanho dos botões e da interface: 0 pequeno, 1 normal, 2 grande. */
    public int tamanho = 1;
    /** Toque direto no mundo (falso) ou mira no centro com botões (verdadeiro). */
    public boolean miraNoCentro;
    public boolean canhoto, inverterY, puloAutomatico = true, vibracao = true, balanco = true, mostrarFps;
    /** Já viu as dicas de controle. */
    public boolean viuDicas;
    /** Nome mostrado no jogo. */
    public String nome = "Viajante";

    private final File arquivo;

    public Opcoes(File pasta) {
        arquivo = new File(pasta, "opcoes.properties");
        ler();
    }

    /**
     * Os campos que são ajustes. Olha o tipo, e não só se é público: ao encolher o app para o celular,
     * o compilador do Android pode tornar público um campo privado, como o caminho do arquivo.
     */
    private static List<Field> campos() {
        List<Field> r = new ArrayList<>();
        for (Field f : Opcoes.class.getFields()) {
            Class<?> t = f.getType();
            boolean fixo = Modifier.isStatic(f.getModifiers()) || Modifier.isFinal(f.getModifiers());
            if (!fixo && (t == int.class || t == float.class || t == boolean.class || t == String.class)) r.add(f);
        }
        return r;
    }

    public boolean existe() {
        return arquivo.exists();
    }

    private void ler() {
        if (!arquivo.exists()) return;
        Properties p = new Properties();
        try (InputStreamReader r = new InputStreamReader(new FileInputStream(arquivo), StandardCharsets.UTF_8)) {
            p.load(r);
        } catch (IOException | IllegalArgumentException e) {
            // Arquivo estragado: segue com os valores de fábrica e regrava na próxima mudança.
            System.err.println("Opções ilegíveis: " + e);
        }
        for (Field f : campos()) ler(f, p.getProperty(f.getName()));
        conferir();
    }

    /** Lê um ajuste; se só ele estiver estragado, os outros continuam valendo. */
    private void ler(Field f, String v) {
        if (v == null) return;
        try {
            Class<?> t = f.getType();
            if (t == int.class) f.setInt(this, Integer.parseInt(v));
            else if (t == float.class) f.setFloat(this, Float.parseFloat(v));
            else if (t == boolean.class) f.setBoolean(this, Boolean.parseBoolean(v));
            else f.set(this, v);
        } catch (IllegalAccessException | IllegalArgumentException e) {
            System.err.println("Opção ilegível (" + f.getName() + "): " + e);
        }
    }

    private void conferir() {
        alcance = Math.max(3, Math.min(14, alcance));
        qualidade = Math.max(0, Math.min(2, qualidade));
        campoDeVisao = Math.max(50, Math.min(100, campoDeVisao));
        tamanho = Math.max(0, Math.min(2, tamanho));
        sensibilidade = Math.max(0, Math.min(1, sensibilidade));
        claridade = Math.max(0, Math.min(1, claridade));
        volume = Math.max(0, Math.min(1, volume));
        musica = Math.max(0, Math.min(1, musica));
    }

    public void gravar() {
        Properties p = new Properties();
        try {
            for (Field f : campos()) p.setProperty(f.getName(), String.valueOf(f.get(this)));
            arquivo.getParentFile().mkdirs();
            try (Writer w = new OutputStreamWriter(new FileOutputStream(arquivo), StandardCharsets.UTF_8)) {
                p.store(w, "Terra Guara");
            }
        } catch (IOException | IllegalAccessException e) {
            System.err.println("Não deu para gravar as opções: " + e);
        }
    }
}
