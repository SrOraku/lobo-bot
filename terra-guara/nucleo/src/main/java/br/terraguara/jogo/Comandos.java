package br.terraguara.jogo;

import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Fabrica;
import br.terraguara.entidade.Jogador;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Clima;
import br.terraguara.mundo.GeradorTerra;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Comandos de texto. */
public final class Comandos {
    /** O que foi escrito e respondido, para mostrar na tela. */
    public static final List<String> HISTORICO = new ArrayList<>(), USADOS = new ArrayList<>();
    private static final String[] NOMES = {"/ajuda", "/dia", "/noite", "/tempo", "/limpar", "/chuva", "/temporal", "/arco", "/raio", "/curar", "/ir", "/dar", "/chamar", "/modo", "/dificuldade", "/ciclo", "/semente", "/espantar"};
    private static final String[] CRIATURAS = {"capivara", "ema", "guara", "arara", "tambaqui", "mascate", "corpo_seco", "boitata", "bufo", "marimbondo", "mapinguari", "canoa"};

    private Comandos() {}

    private static void diz(String s) {
        HISTORICO.add(s);
        if (HISTORICO.size() > 60) HISTORICO.remove(0);
    }

    /** Completa a última palavra com comandos, itens ou criaturas. */
    public static String completar(String linha) {
        int e = linha.lastIndexOf(' ');
        String ini = linha.substring(0, e + 1), p = linha.substring(e + 1).toLowerCase(Locale.ROOT);
        List<String> ops = new ArrayList<>();
        if (e < 0) ops.addAll(List.of(NOMES));
        else if (linha.startsWith("/dar")) for (Item i : Itens.TODOS) ops.add(i.chave);
        else if (linha.startsWith("/chamar")) ops.addAll(List.of(CRIATURAS));
        for (String o : ops) if (o.startsWith(p) && !o.equals(p)) return ini + o;
        return linha;
    }

    /** Executa; devolve verdadeiro se a janela pode fechar. */
    public static boolean executar(Jogo jogo, String linha) {
        if (!linha.startsWith("/")) linha = "/" + linha;
        diz(linha);
        USADOS.remove(linha);
        USADOS.add(linha);
        String[] a = linha.toLowerCase(Locale.ROOT).split("\\s+");
        Partida s = jogo.partida;
        if (s == null) return false;
        Mundo m = s.mundo;
        Jogador j = s.jogador;
        try {
            switch (a[0]) {
                case "/ajuda" -> {
                    diz("/tempo 0 a 24000, /dia, /noite, /ciclo sim|nao");
                    diz("/limpar, /chuva, /temporal, /arco, /raio");
                    diz("/dar item [quantidade], /chamar criatura, /espantar");
                    diz("/ir x y z, /ir arraial, /ir inicio, /curar, /semente");
                    diz("/modo criativo|sobrevivencia, /dificuldade 0 a 3");
                    return false;
                }
                case "/dia" -> hora(m, 600);
                case "/noite" -> hora(m, 13600);
                case "/tempo" -> hora(m, Integer.parseInt(a[1]));
                case "/ciclo" -> m.cicloDoDia = !a[1].startsWith("n");
                case "/limpar" -> m.clima.mudar(Clima.LIMPO, 14000);
                case "/chuva" -> m.clima.mudar(Clima.CHUVA, 8000);
                case "/temporal" -> m.clima.mudar(Clima.TEMPESTADE, 6000);
                case "/arco" -> {
                    m.clima.mudar(Clima.LIMPO, 14000);
                    m.clima.arcoIris = 1;
                }
                case "/raio" -> {
                    double g = Math.toRadians(j.giro);
                    m.raio(Mat.piso(j.x + Math.sin(g) * 14), Mat.piso(j.z - Math.cos(g) * 14));
                }
                case "/curar" -> {
                    j.curar(20);
                    j.fome = 20;
                    j.sacia = 10;
                    j.fogo = 0;
                }
                case "/semente" -> {
                    diz("Semente: " + m.semente);
                    return false;
                }
                case "/modo" -> s.modo(a[1].startsWith("c"));
                case "/dificuldade" -> s.dificuldade(Math.max(0, Math.min(3, Integer.parseInt(a[1]))));
                case "/dar" -> {
                    Item i = Itens.porChave(a[1]);
                    if (i == null) for (Item o : Itens.TODOS) if (o.chave.startsWith(a[1])) {
                        i = o;
                        break;
                    }
                    if (i == null) return erro("Não conheço o item \"" + a[1] + "\".");
                    int n = a.length > 2 ? Math.max(1, Math.min(2304, Integer.parseInt(a[2]))) : 1;
                    while (n > 0) {
                        int q = Math.min(n, i.maximo);
                        j.recolherOuSoltar(new Pilha(i, q));
                        n -= q;
                    }
                }
                case "/chamar" -> {
                    Entidade e = Fabrica.criar(a[1], m);
                    if (e == null) return erro("Não conheço a criatura \"" + a[1] + "\".");
                    double g = Math.toRadians(j.giro);
                    e.posicionar(j.x + Math.sin(g) * 3.5, j.y + 0.3, j.z - Math.cos(g) * 3.5);
                    for (int k = 0; k < 6 && !e.cabe(e.x, e.y, e.z); k++) e.posicionar(e.x, Math.floor(e.y) + 1.01, e.z);
                    m.entrar(e);
                }
                case "/espantar" -> {
                    int n = 0;
                    for (Entidade e : m.entidades) if (e instanceof br.terraguara.entidade.Criatura c && c.hostil) {
                        e.removida = true;
                        n++;
                    }
                    diz(n + " criaturas espantadas.");
                }
                case "/ir" -> {
                    double x, y, z;
                    if (a[1].equals("arraial")) {
                        int[] p = m.gerador instanceof GeradorTerra t ? t.arraialMaisPerto(Mat.piso(j.x), Mat.piso(j.z)) : null;
                        if (p == null) return erro("Nenhum arraial por perto.");
                        x = p[0] + 4.5;
                        y = p[1] + 1;
                        z = p[2] + 4.5;
                    } else if (a[1].equals("inicio")) {
                        int[] p = m.gerador.pontoInicial();
                        x = p[0] + 0.5;
                        y = p[1];
                        z = p[2] + 0.5;
                    } else {
                        x = Double.parseDouble(a[1]);
                        y = Double.parseDouble(a[2]);
                        z = Double.parseDouble(a[3]);
                    }
                    if (Math.abs(x) > 9e6 || Math.abs(z) > 9e6) return erro("Longe demais.");
                    s.transportar(x, Mat.limitar((float) y, 1, 200), z);
                }
                default -> {
                    return erro("Comando desconhecido. Escreva /ajuda.");
                }
            }
        } catch (ArrayIndexOutOfBoundsException e) {
            return erro("Faltou alguma coisa no comando. Escreva /ajuda.");
        } catch (NumberFormatException e) {
            return erro("Esperava um número.");
        }
        return true;
    }

    private static boolean erro(String s) {
        diz(s);
        return false;
    }

    private static void hora(Mundo m, int hora) {
        m.tempo = m.tempo / Mundo.DIA * Mundo.DIA + Math.floorMod(hora, Mundo.DIA);
    }
}
