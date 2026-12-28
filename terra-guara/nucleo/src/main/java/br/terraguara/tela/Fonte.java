package br.terraguara.tela;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Letras e ícones desenhados em traços. Cada desenho vira um campo de distâncias: o valor de cada ponto da textura
 * diz a que distância está a borda do traço, e por isso o texto fica nítido em qualquer tamanho.
 *
 * <p>Os traços usam uma notação curta: M ponto inicial, L reta, Q curva com um ponto de controle, C com dois,
 * O elipse (centro e raios), P ponto, Z fecha. As letras maiúsculas têm altura 7, com a linha de base em 0.</p>
 */
public final class Fonte {
    public static final int LARG = 1024, ALT = 1024;
    /** Pontos da textura por unidade do desenho, margem em unidades e alcance do campo de distâncias. */
    static final float ESC = 4.6f, MARGEM = 1.35f, ALCANCE = 1.3f;
    static final float GROSSURA = 0.43f;

    static final class Letra {
        float larg, x0, y0, x1, y1, u0, v0, u1, v1;
        String traco;
        boolean cheia;
        float grossura = GROSSURA;
        /** Ilustrações maiores são guardadas com mais pontos. */
        float detalhe = 1;
    }

    private static final Map<Character, Letra> LETRAS = new HashMap<>();
    private static ByteBuffer pontos;

    private static void l(char c, double larg, String traco) {
        Letra l = new Letra();
        l.larg = (float) larg;
        l.traco = traco;
        LETRAS.put(c, l);
    }

    private static void icone(char c, float grossura, String traco) {
        l(c, 10, traco);
        LETRAS.get(c).grossura = grossura;
    }

    private static void cheio(char c, String traco) {
        icone(c, 0, traco);
        LETRAS.get(c).cheia = true;
    }

    /** Letra acentuada: a letra base mais uma marca por cima (ou a cedilha por baixo). */
    private static void acento(char nova, char base, char marca) {
        Letra b = LETRAS.get(base), l = new Letra();
        boolean alta = Character.isUpperCase(base);
        float meio = b.larg / 2, y = alta ? 8.15f : 6.2f;
        String t = b.traco;
        if (base == 'i') t = "M0 5L0 0";
        t += switch (marca) {
            case '´' -> "M" + (meio - 0.35f) + " " + y + "L" + (meio + 0.75f) + " " + (y + 1.15f);
            case '`' -> "M" + (meio + 0.35f) + " " + y + "L" + (meio - 0.75f) + " " + (y + 1.15f);
            case '^' -> "M" + (meio - 1.15f) + " " + y + "L" + meio + " " + (y + 1.1f) + "L" + (meio + 1.15f) + " " + y;
            case '~' -> "M" + (meio - 1.45f) + " " + (y + 0.05f) + "Q" + (meio - 0.75f) + " " + (y + 1.3f) + " " + meio + " " + (y + 0.5f) + "Q" + (meio + 0.75f) + " " + (y - 0.25f) + " " + (meio + 1.45f) + " " + (y + 0.9f);
            case '¨' -> "P" + (meio - 0.95f) + " " + (y + 0.5f) + "P" + (meio + 0.95f) + " " + (y + 0.5f);
            default -> "M" + (meio + 0.1f) + " 0L" + (meio - 0.05f) + " -0.8Q" + (meio + 1.2f) + " -0.9 " + (meio + 0.85f) + " -1.75Q" + (meio + 0.4f) + " -2.25 " + (meio - 0.7f) + " -2";
        };
        l.larg = b.larg;
        l.traco = t;
        LETRAS.put(nova, l);
    }

    static {
        l(' ', 1.3, "");
        l('A', 5.2, "M0 0L2.6 7L5.2 0M0.9 2.3L4.3 2.3");
        l('B', 4.8, "M0 0L0 7L2.5 7Q4.4 7 4.4 5.35Q4.4 3.7 2.5 3.7L0 3.7M2.5 3.7Q4.8 3.7 4.8 1.85Q4.8 0 2.5 0L0 0");
        l('C', 4.9, "M4.9 5.6Q4.2 7 2.7 7Q0 7 0 3.5Q0 0 2.7 0Q4.2 0 4.9 1.4");
        l('D', 5, "M0 0L0 7L1.9 7Q5 7 5 3.5Q5 0 1.9 0L0 0");
        l('E', 4.1, "M4.1 7L0 7L0 0L4.1 0M0 3.6L3.5 3.6");
        l('F', 4, "M4 7L0 7L0 0M0 3.5L3.4 3.5");
        l('G', 5.1, "M5 5.6Q4.3 7 2.8 7Q0 7 0 3.5Q0 0 2.8 0Q5.1 0 5.1 2.9L5.1 3.2L3 3.2");
        l('H', 4.9, "M0 0L0 7M4.9 0L4.9 7M0 3.6L4.9 3.6");
        l('I', 0.3, "M0.15 0L0.15 7");
        l('J', 3.4, "M3.4 7L3.4 2Q3.4 0 1.6 0Q0.2 0 0 1.5");
        l('K', 4.7, "M0 0L0 7M4.5 7L0 2.8M1.6 4.3L4.7 0");
        l('L', 3.9, "M0 7L0 0L3.9 0");
        l('M', 6, "M0 0L0 7L3 2.2L6 7L6 0");
        l('N', 5, "M0 0L0 7L5 0L5 7");
        l('O', 5.6, "O2.8 3.5 2.8 3.5");
        l('P', 4.7, "M0 0L0 7L2.6 7Q4.7 7 4.7 5Q4.7 3 2.6 3L0 3");
        l('Q', 5.8, "O2.8 3.5 2.8 3.5M3.4 1.8L5.7 -0.6");
        l('R', 4.8, "M0 0L0 7L2.6 7Q4.7 7 4.7 5.05Q4.7 3.1 2.6 3.1L0 3.1M2.5 3.1L4.8 0");
        l('S', 4.6, "M4.4 5.7Q3.8 7 2.3 7Q0.2 7 0.2 5.3Q0.2 3.9 2.3 3.6Q4.6 3.2 4.6 1.75Q4.6 0 2.3 0Q0.6 0 0 1.5");
        l('T', 4.8, "M0 7L4.8 7M2.4 7L2.4 0");
        l('U', 4.9, "M0 7L0 2.5Q0 0 2.45 0Q4.9 0 4.9 2.5L4.9 7");
        l('V', 5, "M0 7L2.5 0L5 7");
        l('W', 7.2, "M0 7L1.7 0L3.6 5.4L5.5 0L7.2 7");
        l('X', 4.8, "M0 7L4.8 0M4.8 7L0 0");
        l('Y', 5, "M0 7L2.5 3.3L5 7M2.5 3.3L2.5 0");
        l('Z', 4.5, "M0 7L4.5 7L0 0L4.5 0");

        l('a', 3.8, "M3.8 5L3.8 0M3.8 2.5Q3.8 5 1.9 5Q0 5 0 2.5Q0 0 1.9 0Q3.8 0 3.8 2.5");
        l('b', 3.9, "M0 7.2L0 0M0 2.5Q0 5 2 5Q3.9 5 3.9 2.5Q3.9 0 2 0Q0 0 0 2.5");
        l('c', 3.6, "M3.6 4Q3.1 5 2 5Q0 5 0 2.5Q0 0 2 0Q3.1 0 3.6 1");
        l('d', 3.9, "M3.9 7.2L3.9 0M3.9 2.5Q3.9 5 1.9 5Q0 5 0 2.5Q0 0 1.9 0Q3.9 0 3.9 2.5");
        l('e', 3.8, "M0 2.7L3.8 2.7Q3.8 5 1.95 5Q0 5 0 2.5Q0 0 2.1 0Q3.1 0 3.6 0.9");
        l('f', 2.6, "M2.6 7.1Q0.95 7.4 0.95 5.5L0.95 0M0 4.85L2.4 4.85");
        l('g', 3.8, "M3.8 5L3.8 -0.3Q3.8 -2.2 1.95 -2.2Q0.6 -2.2 0.2 -1.3M3.8 2.5Q3.8 5 1.9 5Q0 5 0 2.5Q0 0 1.9 0Q3.8 0 3.8 2.5");
        l('h', 3.7, "M0 7.2L0 0M0 2.9Q0 5 1.95 5Q3.7 5 3.7 3L3.7 0");
        l('i', 0.2, "M0.1 5L0.1 0P0.1 6.85");
        l('j', 1.2, "M1.1 5L1.1 -0.6Q1.1 -2.2 -0.3 -2.1P1.1 6.85");
        l('k', 3.6, "M0 7.2L0 0M3.4 5L0 1.9M1.3 3L3.6 0");
        l('l', 1, "M0 7.2L0 1.2Q0 0 1 0.05");
        l('m', 6, "M0 5L0 0M0 3.1Q0 5 1.6 5Q3 5 3 3.1L3 0M3 3.1Q3 5 4.6 5Q6 5 6 3.1L6 0");
        l('n', 3.7, "M0 5L0 0M0 2.9Q0 5 1.95 5Q3.7 5 3.7 3L3.7 0");
        l('o', 4, "O2 2.5 2 2.5");
        l('p', 3.9, "M0 5L0 -2.2M0 2.5Q0 5 2 5Q3.9 5 3.9 2.5Q3.9 0 2 0Q0 0 0 2.5");
        l('q', 3.9, "M3.9 5L3.9 -2.2M3.9 2.5Q3.9 5 1.9 5Q0 5 0 2.5Q0 0 1.9 0Q3.9 0 3.9 2.5");
        l('r', 2.3, "M0 5L0 0M0 3Q0.2 5 2.3 4.9");
        l('s', 3.4, "M3.2 4.1Q2.8 5 1.7 5Q0.2 5 0.2 3.8Q0.2 2.8 1.7 2.55Q3.4 2.3 3.4 1.3Q3.4 0 1.7 0Q0.4 0 0 1");
        l('t', 2.5, "M0.95 6.7L0.95 1.4Q0.95 0 2.5 0.1M0 4.85L2.4 4.85");
        l('u', 3.7, "M0 5L0 2Q0 0 1.8 0Q3.7 0 3.7 2.1M3.7 5L3.7 0");
        l('v', 3.8, "M0 5L1.9 0L3.8 5");
        l('w', 5.8, "M0 5L1.4 0L2.9 4.2L4.4 0L5.8 5");
        l('x', 3.5, "M0 5L3.5 0M3.5 5L0 0");
        l('y', 3.8, "M0 5L1.95 0M3.8 5L1.5 -1.3Q1.1 -2.2 0.1 -2.1");
        l('z', 3.4, "M0 5L3.4 5L0 0L3.4 0");

        l('0', 4.4, "O2.2 3.5 2.2 3.5");
        l('1', 4.4, "M0.9 5.6L2.5 7L2.5 0M0.9 0L4 0");
        l('2', 4.4, "M0.2 5.3Q0.4 7 2.2 7Q4.2 7 4.2 5.2Q4.2 3.9 2.6 2.5L0 0L4.4 0");
        l('3', 4.4, "M0.2 5.8Q0.8 7 2.2 7Q4 7 4 5.4Q4 3.8 1.9 3.7Q4.4 3.6 4.4 1.9Q4.4 0 2.2 0Q0.6 0 0 1.4");
        l('4', 4.4, "M3.3 0L3.3 7L0 2L4.4 2");
        l('5', 4.4, "M4 7L0.7 7L0.4 3.9Q1.2 4.5 2.2 4.5Q4.4 4.5 4.4 2.3Q4.4 0 2.1 0Q0.6 0 0 1.2");
        l('6', 4.4, "M3.8 6.3Q3.2 7 2.4 7Q0 7 0 3Q0 0 2.2 0Q4.4 0 4.4 2.15Q4.4 4.3 2.3 4.3Q0.6 4.3 0 2.8");
        l('7', 4.4, "M0 7L4.4 7L1.5 0");
        l('8', 4.4, "O2.2 5.35 1.8 1.65O2.2 1.85 2.2 1.85");
        l('9', 4.4, "M0.6 0.7Q1.2 0 2 0Q4.4 0 4.4 4Q4.4 7 2.2 7Q0 7 0 4.85Q0 2.7 2.1 2.7Q3.8 2.7 4.4 4.2");

        l('.', 0.4, "P0.2 0");
        l(',', 0.6, "M0.4 0.1L0 -1.2");
        l(':', 0.4, "P0.2 0.2P0.2 4.2");
        l(';', 0.6, "P0.4 4.2M0.4 0.1L0 -1.2");
        l('!', 0.4, "M0.2 7L0.2 2.2P0.2 0");
        l('?', 3.6, "M0 5.6Q0.3 7 1.9 7Q3.6 7 3.6 5.4Q3.6 4.3 2.5 3.6Q1.7 3 1.7 2P1.7 0");
        l('\'', 0.3, "M0.15 7L0.15 5.3");
        l('"', 1.9, "M0.15 7L0.15 5.3M1.75 7L1.75 5.3");
        l('(', 1.6, "M1.6 7.8Q0 5.6 0 3.2Q0 0.8 1.6 -1.4");
        l(')', 1.6, "M0 7.8Q1.6 5.6 1.6 3.2Q1.6 0.8 0 -1.4");
        l('[', 1.5, "M1.5 7.6L0 7.6L0 -1.2L1.5 -1.2");
        l(']', 1.5, "M0 7.6L1.5 7.6L1.5 -1.2L0 -1.2");
        l('/', 3.2, "M0 -0.8L3.2 7.6");
        l('\\', 3.2, "M0 7.6L3.2 -0.8");
        l('-', 2.5, "M0 3L2.5 3");
        l('–', 3.6, "M0 3L3.6 3");
        l('—', 5.6, "M0 3L5.6 3");
        l('_', 4.2, "M0 -0.6L4.2 -0.6");
        l('+', 4, "M0 3L4 3M2 5L2 1");
        l('×', 3.2, "M0 4.6L3.2 1.4M3.2 4.6L0 1.4");
        l('=', 3.8, "M0 4L3.8 4M0 2L3.8 2");
        l('%', 6.2, "O1.3 5.6 1.3 1.4O4.9 1.4 1.3 1.4M5.3 7L0.9 0");
        l('&', 5.2, "M5.2 0L1 5Q0.4 7 2 7Q3.6 7 3.2 5.2Q2.8 4.3 1.2 3.5Q0 2.8 0 1.7Q0 0 2 0Q4 0 5 3");
        l('#', 4.8, "M1.6 7L0.9 0M3.9 7L3.2 0M0.2 4.7L4.8 4.7M0 2.3L4.6 2.3");
        l('@', 6.4, "M4.5 4.6L4.5 2.4Q4.7 1.4 5.5 1.7Q6.4 2.1 6.4 3.6Q6.4 7 3.2 7Q0 7 0 3.3Q0 -0.4 3.3 -0.4Q4.6 -0.4 5.4 0.1O3.2 3.2 1.3 1.5");
        l('*', 3, "M1.5 7L1.5 3.8M0.1 6.2L2.9 4.6M2.9 6.2L0.1 4.6");
        l('<', 3.4, "M3.4 5.2L0 3L3.4 0.8");
        l('>', 3.4, "M0 5.2L3.4 3L0 0.8");
        l('|', 0.3, "M0.15 7.8L0.15 -1.2");
        l('~', 3.8, "M0 2.6Q0.9 4.2 1.9 3.2Q2.9 2.1 3.8 3.6");
        l('^', 3, "M0 5.2L1.5 7L3 5.2");
        l('$', 4.6, "M4.4 5.4Q3.8 6.5 2.3 6.5Q0.2 6.5 0.2 5Q0.2 3.8 2.3 3.5Q4.6 3.1 4.6 1.9Q4.6 0.5 2.3 0.5Q0.6 0.5 0 1.8M2.3 7.8L2.3 -0.8");
        l('°', 1.8, "O0.9 6.1 0.9 0.9");
        l('º', 2, "O1 5.9 1 1.1M0.1 3.8L1.9 3.8");
        l('ª', 2, "O0.9 5.9 0.9 1.1M1.9 7L1.9 4.8M0.1 3.8L1.9 3.8");
        l('•', 1, "P0.5 2.9P0.5 3.1P0.3 3P0.7 3");
        l('·', 0.4, "P0.2 3");
        l('…', 4.4, "P0.2 0P2.2 0P4.2 0");
        l('«', 3.8, "M1.8 4.6L0 2.8L1.8 1M3.8 4.6L2 2.8L3.8 1");
        l('»', 3.8, "M0 4.6L1.8 2.8L0 1M2 4.6L3.8 2.8L2 1");
        l('→', 5.2, "M0 3L5.2 3M3.2 5L5.2 3L3.2 1");
        l('←', 5.2, "M5.2 3L0 3M2 5L0 3L2 1");
        l('↑', 3.6, "M1.8 0L1.8 6.6M0 4.6L1.8 6.6L3.6 4.6");
        l('↓', 3.6, "M1.8 6.6L1.8 0M0 2L1.8 0L3.6 2");
        String base = "aeiouAEIOU", agudo = "áéíóúÁÉÍÓÚ", grave = "àèìòùÀÈÌÒÙ", circ = "âêîôûÂÊÎÔÛ", trema = "äëïöüÄËÏÖÜ";
        for (int i = 0; i < base.length(); i++) {
            acento(agudo.charAt(i), base.charAt(i), '´');
            acento(grave.charAt(i), base.charAt(i), '`');
            acento(circ.charAt(i), base.charAt(i), '^');
            acento(trema.charAt(i), base.charAt(i), '¨');
        }
        acento('ã', 'a', '~');
        acento('õ', 'o', '~');
        acento('Ã', 'A', '~');
        acento('Õ', 'O', '~');
        acento('ñ', 'n', '~');
        acento('Ñ', 'N', '~');
        acento('ç', 'c', ',');
        acento('Ç', 'C', ',');
    }

    // ------------------------------------------------------------------ ícones (caixa de 10 por 10, y para cima)

    public static final char ENGRENAGEM = '\uE000', MOCHILA = '\uE001', PAUSA = '\uE002', PULAR = '\uE003', AGACHAR = '\uE004', CAMERA = '\uE005', BALAO = '\uE006';
    public static final char VOAR = '\uE007', QUEBRAR = '\uE008', MAO = '\uE009', LARGAR = '\uE00A', CORACAO = '\uE00B', COXINHA = '\uE00C', ESCUDO = '\uE00D', BOLHA = '\uE00E';
    public static final char LIVRO = '\uE00F', MARTELO = '\uE010', ESQUERDA = '\uE011', DIREITA = '\uE012', FECHAR = '\uE013', CERTO = '\uE014', MAIS = '\uE015', LIXO = '\uE016';
    public static final char ORDENAR = '\uE017', LAPIS = '\uE018', LUA = '\uE019', SOL = '\uE01A', MUNDO = '\uE01B', SOM = '\uE01C', NOTA = '\uE01D', RAIO = '\uE01E', DEDO = '\uE01F';
    public static final char ESTRELA = '\uE020', RELOGIO = '\uE021', CORRER = '\uE022', CASA = '\uE023', MOVER = '\uE024', DESCER = '\uE025', AJUDA = '\uE026', PREDIO = '\uE027';
    public static final char ALFORRIA = '\uE028', PESO = '\uE029', CAVEIRA = '\uE02A', PESSOA = '\uE02B', FOGO = '\uE02C', GUARDAR = '\uE02D', TRAZER = '\uE02E';

    static {
        StringBuilder g = new StringBuilder();
        for (int i = 0; i < 8; i++) {
            double a = i * Math.PI / 4;
            for (int k = 0; k < 4; k++) {
                double b = a + (k == 0 ? -0.30 : k == 1 ? -0.20 : k == 2 ? 0.20 : 0.30), r = k == 0 || k == 3 ? 3.4 : 4.9;
                g.append(i == 0 && k == 0 ? "M" : "L").append(5 + Math.cos(b) * r).append(' ').append(5 + Math.sin(b) * r);
            }
        }
        cheio(ENGRENAGEM, g + "ZM3.4 5Q3.4 3.4 5 3.4Q6.6 3.4 6.6 5Q6.6 6.6 5 6.6Q3.4 6.6 3.4 5Z");
        icone(MOCHILA, 0.55f, "M2 1L8 1Q8.7 1 8.7 1.8L8.7 5.4Q8.7 8.4 5 8.4Q1.3 8.4 1.3 5.4L1.3 1.8Q1.3 1 2 1M3.5 8.2Q3.4 9.7 5 9.7Q6.6 9.7 6.5 8.2M3 1.2L3 3.8L7 3.8L7 1.2M3 5.9L7 5.9");
        icone(PAUSA, 1.05f, "M3.2 1.8L3.2 8.2M6.8 1.8L6.8 8.2");
        icone(PULAR, 0.95f, "M5 1.2L5 8.4M1.8 5.4L5 8.6L8.2 5.4");
        icone(AGACHAR, 0.9f, "M1.8 7.4L5 4.4L8.2 7.4M1.8 1.6L8.2 1.6");
        icone(DESCER, 0.95f, "M5 8.8L5 1.6M1.8 4.6L5 1.4L8.2 4.6");
        icone(CAMERA, 0.55f, "M1.6 1.8L8.4 1.8Q9.2 1.8 9.2 2.6L9.2 6.6Q9.2 7.4 8.4 7.4L7 7.4L6.2 8.8L3.8 8.8L3 7.4L1.6 7.4Q0.8 7.4 0.8 6.6L0.8 2.6Q0.8 1.8 1.6 1.8O5 4.6 1.8 1.8");
        icone(BALAO, 0.55f, "M2.2 3L1.8 0.9L4.4 2.4Q9.3 2 9.3 5.8Q9.3 9.2 5 9.2Q0.7 9.2 0.7 5.8Q0.7 4 2.2 3M3 5.8L7 5.8");
        cheio(VOAR, "M4.7 3.2Q4.8 5.4 3.4 6.8Q2 8.2 0.1 8.4Q0 7.4 0.6 6.7Q0.2 5.9 1 5.2Q0.8 4.4 1.8 4Q1.8 3.2 2.9 3.1Q3.8 2.6 4.7 3.2ZM5.3 3.2Q6.2 2.6 7.1 3.1Q8.2 3.2 8.2 4Q9.2 4.4 9 5.2Q9.8 5.9 9.4 6.7Q10 7.4 9.9 8.4Q8 8.2 6.6 6.8Q5.2 5.4 5.3 3.2Z");
        icone(QUEBRAR, 0.75f, "M1.6 1.4L7 6.8M2.8 8.6Q7.2 9.6 8.4 8.4Q9.6 7.2 8.6 2.8");
        icone(MAO, 0.6f, "M3.2 4.6L3.2 8.2M3.2 5L3.2 8.4M5 5L5 9.2M6.8 5L6.8 8.6M8.5 4.8L8.5 7.2M3.2 5.6L1.6 4.4Q1 5.4 1.8 6.2M3.2 4.6Q1.9 3.2 3.4 1.8Q4.2 1 6 1Q8.5 1 8.5 4.8");
        icone(LARGAR, 0.6f, "M1.4 3.2L1.4 1.2L8.6 1.2L8.6 3.2M5 9L5 4M2.8 6L5 3.8L7.2 6");
        cheio(CORACAO, "M5 1C0.6 4.2 0.4 6 0.6 7C1 9.4 4 9.6 5 7.4C6 9.6 9 9.4 9.4 7C9.6 6 9.4 4.2 5 1Z");
        cheio(COXINHA, "M5 9.6Q5.8 9.6 6 8.4Q6.4 6.6 8 5Q9.4 3.4 8.6 2Q7.6 0.6 5 0.6Q2.4 0.6 1.4 2Q0.6 3.4 2 5Q3.6 6.6 4 8.4Q4.2 9.6 5 9.6Z");
        cheio(ESCUDO, "M5 9.4L8.8 8.2L8.6 4.6Q8.2 2 5 0.6Q1.8 2 1.4 4.6L1.2 8.2Z");
        icone(BOLHA, 0.6f, "O5 5 3.9 3.9M3.2 6.2Q3.6 7.4 4.8 7.5");
        icone(LIVRO, 0.55f, "M5 1.8Q3.4 3 0.9 2.4L0.9 8.4Q3.4 9 5 7.8Q6.6 9 9.1 8.4L9.1 2.4Q6.6 3 5 1.8L5 7.8");
        icone(MARTELO, 0.8f, "M1.6 1.4L6.2 6M4.4 7.8L7.8 4.4M3.8 7.2L6 9.4L9.4 6L7.2 3.8");
        icone(ESQUERDA, 0.95f, "M6.6 8.4L3.2 5L6.6 1.6");
        icone(DIREITA, 0.95f, "M3.4 8.4L6.8 5L3.4 1.6");
        icone(FECHAR, 0.9f, "M2 8L8 2M8 8L2 2");
        icone(CERTO, 0.95f, "M1.6 5L4.2 2.2L8.6 7.8");
        icone(MAIS, 0.95f, "M5 8.4L5 1.6M1.6 5L8.4 5");
        icone(LIXO, 0.55f, "M2 7.4L2.6 1L7.4 1L8 7.4M1 7.6L9 7.6M3.8 7.8L3.8 9.2L6.2 9.2L6.2 7.8M4 5.8L4.2 2.8M6 5.8L5.8 2.8");
        icone(GUARDAR, 0.75f, "M5 9.2L5 3.6M2.7 5.8L5 3.5L7.3 5.8M1.2 3.2L1.2 1L8.8 1L8.8 3.2");
        icone(TRAZER, 0.75f, "M5 3.4L5 9M2.7 6.8L5 9.1L7.3 6.8M1.2 3.2L1.2 1L8.8 1L8.8 3.2");
        icone(ORDENAR, 0.75f, "M1.4 8L8.6 8M1.4 5L6.4 5M1.4 2L4.2 2");
        icone(LAPIS, 0.6f, "M1.2 1.2L1.8 3.8L7.4 9.2L9.2 7.4L3.8 1.8ZM6 7.8L7.8 6");
        cheio(LUA, "M6.4 9.2Q1.2 8.8 1.2 4.8Q1.4 0.8 5.6 0.8Q8 0.8 9 2.8Q5.2 2.6 4.8 5.6Q4.6 7.8 6.4 9.2Z");
        icone(SOL, 0.6f, "O5 5 2 2M5 8.6L5 9.6M5 1.4L5 0.4M8.6 5L9.6 5M1.4 5L0.4 5M7.6 7.6L8.3 8.3M2.4 2.4L1.7 1.7M7.6 2.4L8.3 1.7M2.4 7.6L1.7 8.3");
        icone(MUNDO, 0.5f, "M5 9.4L9 7.2L9 2.8L5 0.6L1 2.8L1 7.2L5 9.4M1 7.2L5 5L9 7.2M5 5L5 0.6");
        icone(SOM, 0.6f, "M1 3.6L2.8 3.6L5.2 1.4L5.2 8.6L2.8 6.4L1 6.4L1 3.6M6.8 3.4Q7.8 5 6.8 6.6M8.2 2.2Q10 5 8.2 7.8");
        icone(NOTA, 0.65f, "M3.6 2.4L3.6 8.8L8.4 9.6L8.4 3.2O2.5 2.3 1.1 0.9O7.3 3.1 1.1 0.9");
        cheio(RAIO, "M6.2 9.8L2 4.6L4.6 4.6L3.6 0.2L8 5.8L5.4 5.8Z");
        icone(DEDO, 0.55f, "M3.4 3.8L3.4 8Q3.4 9 4.3 9Q5.2 9 5.2 8L5.2 5.4L7.6 4.8Q8.8 4.4 8.6 3.2L8.2 0.8L3.8 0.8Q3.2 2 1.8 3Q1.2 3.8 2 4.4Q2.8 4.6 3.4 3.8");
        cheio(ESTRELA, "M5 9.8L6.4 6.5L9.9 6.2L7.2 3.9L8.1 0.5L5 2.4L1.9 0.5L2.8 3.9L0.1 6.2L3.6 6.5Z");
        icone(RELOGIO, 0.6f, "O5 5 4 4M5 7.6L5 5L6.8 3.8");
        icone(CORRER, 0.9f, "M1.6 8.2L4.8 5L1.6 1.8M5.2 8.2L8.4 5L5.2 1.8");
        icone(CASA, 0.6f, "M1 5L5 9L9 5M2.2 4.4L2.2 1L7.8 1L7.8 4.4M4 1L4 3.6L6 3.6L6 1");
        icone(MOVER, 0.7f, "M1.4 6.8L8.2 6.8M6.4 8.6L8.4 6.8L6.4 5M8.6 3.2L1.8 3.2M3.6 5L1.6 3.2L3.6 1.4");
        icone(AJUDA, 0.8f, "M2.8 7Q3 9 5.1 9Q7.4 9 7.4 7Q7.4 5.6 6 4.8Q5 4.2 5 3.2P5 1");
        icone(PREDIO, 0.6f, "M1 1L9 1M2 1L2 8L8 8L8 1M4.2 6L4.2 5M5.8 6L5.8 5M4.2 3.4L4.2 1M5.8 3.4L5.8 1");
        icone(ALFORRIA, 0.6f, "M2.6 5L2.6 1L7.4 1L7.4 5L2.6 5M3.4 5L3.4 7Q3.4 8.8 5 8.8Q6.6 8.8 6.6 7.6");
        icone(PESO, 0.6f, "M5 1L5 9M2 1L8 1M1 8L9 8M1 8L0.4 5M1 8L2.4 5M9 8L7.6 5M9 8L9.6 5M0.4 5Q1.4 3.6 2.4 5M7.6 5Q8.6 3.6 9.6 5");
        cheio(CAVEIRA, "M5 9.4Q9 9.4 9 5.8Q9 4 7.4 3L7.4 0.8L2.6 0.8L2.6 3Q1 4 1 5.8Q1 9.4 5 9.4ZM3.4 6.4Q2.2 6.4 2.2 5.2Q2.2 4.2 3.4 4.2Q4.4 4.2 4.4 5.4Q4.4 6.4 3.4 6.4ZM6.6 6.4Q5.6 6.4 5.6 5.4Q5.6 4.2 6.6 4.2Q7.8 4.2 7.8 5.2Q7.8 6.4 6.6 6.4Z");
        icone(PESSOA, 0.6f, "O5 7.2 2 2M1.6 0.8Q1.8 4.4 5 4.4Q8.2 4.4 8.4 0.8");
        cheio(FOGO, "M5.2 9.8Q5.4 7.4 7.4 5.8Q9 4.2 8.4 2.4Q7.6 0.4 5 0.4Q2.4 0.4 1.6 2.4Q1 4.4 2.6 6Q3 5 3.8 4.8Q3.4 7.8 5.2 9.8Z");
    }

    /** Ilustrações da abertura, no jeito das gravuras de cordel: a silhueta e, à parte, os cortes claros por cima dela. */
    public static final char LOBO = '\uE100', LOBO_CORTES = '\uE101', ASTRO = '\uE102', ASTRO_CORTES = '\uE103', MANDACARU = '\uE104', MANDACARU_CORTES = '\uE105', MORROS = '\uE106';

    private static void gravura(char c, float larg, float grossura, String traco) {
        l(c, larg, traco);
        Letra l = LETRAS.get(c);
        l.grossura = grossura;
        l.cheia = grossura == 0;
        l.detalhe = 2.1f;
    }

    static {
        gravura(LOBO, 20, 0, "M3.4 12.7Q2 12.4 1.2 10.8Q0.4 9 0.7 7.3Q0.9 6.6 1.6 7.2Q2.4 8.2 3 10.2L3.3 8.8L2.7 6.3L3.1 4.8L2.9 1.4L2.3 0.6L4.1 0.6L4 1.6L4.2 5L4.4 6.4L5.3 8.5L5.5 5.2L5.6 1.4L5.1 0.6L6.8 0.6L6.7 1.6L6.8 5.2L7.4 8.7"
            + "Q9.4 8.8 11.2 8.5L11.4 5.6L11.3 1.4L10.8 0.6L12.5 0.6L12.4 1.6L12.6 5.6L12.9 8.3L13.4 5.6L13.7 1.4L13.2 0.6L14.9 0.6L14.8 1.6L14.6 5.8L14.7 9Q15.2 10.4 15.7 12.1Q16.4 13 17.6 12.9L19.3 12.7Q19.9 12.9 19.8 13.4Q19.6 13.9 18.9 14.2L17.9 14.8"
            + "Q17.5 15.2 17.5 15.8Q18.1 17.6 17.4 19.4Q16.3 18.6 16 16.8Q15.9 18.3 14.9 19.2Q14 17.6 14.4 15.9L13.6 16L13.2 15.1L12.4 15.2L12 14.3L11.2 14.3L10.8 13.4Q7.6 12.9 5.4 13.3Q4.4 13.2 3.4 12.7Z");
        gravura(LOBO_CORTES, 20, 0.13f, "M17 14.5L17.6 14.4M4.4 12.2L5.6 11.6M5.4 12.6L6.8 11.8M6.8 12.5L8.2 11.5M8.2 12.4L9.6 11.4M9.8 12.4L11 11.3M11.4 13L12.4 11.8M12.6 13.9L13.4 12.5M13.8 14.6L14.5 13.2M15 14.9L15.5 13.7"
            + "M4 10.6L4.9 9.8M5.2 10.8L6.2 9.9M6.8 10.7L7.8 9.8M8.6 10.6L9.6 9.7M10.4 10.5L11.4 9.6M12.2 10.9L13 9.8M13.6 11.8L14.3 10.7M1.6 9.8L2 8.2M16.9 18.2L16.7 16.8M15 18L15.2 16.8");
        StringBuilder raios = new StringBuilder();
        for (int i = 0; i < 16; i++) {
            double a = i * Math.PI / 8, b = 0.115, r = i % 2 == 0 ? 9.8 : 8.2;
            raios.append('M').append(ponto(a - b, 5.7)).append('L').append(ponto(a, r)).append('L').append(ponto(a + b, 5.7)).append('Z');
        }
        StringBuilder disco = new StringBuilder();
        for (int i = 0; i < 28; i++) disco.append(i == 0 ? 'M' : 'L').append(ponto(i * Math.PI / 14, 5.1));
        gravura(ASTRO, 20, 0, raios.toString() + disco + "Z");
        gravura(ASTRO_CORTES, 20, 0.16f, "M6.6 11.6Q7.6 12.4 8.6 11.6M11.4 11.6Q12.4 12.4 13.4 11.6M7.2 10.7L8 10.7M12 10.7L12.8 10.7M10 11.4L9.5 9L10.5 9M7.6 7.8Q10 6 12.4 7.8M6 9.4L6.8 8.8M14 9.4L13.2 8.8");
        gravura(MANDACARU, 14, 0, "M5.6 0.4L5.6 6L4.2 6Q2.6 6 2.6 7.6L2.6 12Q2.6 13 1.6 13Q0.6 13 0.6 12L0.6 6.8Q0.6 4 3.4 4L5.6 4L5.6 0.4M5.6 3L5.6 18Q5.6 19.6 7 19.6Q8.4 19.6 8.4 18L8.4 8L10.2 8Q11.4 8 11.4 9.2L11.4 14.6Q11.4 15.6 12.4 15.6Q13.4 15.6 13.4 14.6L13.4 8.8Q13.4 6 10.6 6L8.4 6L8.4 0.4L5.6 0.4Z");
        gravura(MANDACARU_CORTES, 14, 0.12f, "M6.5 2L6.5 18M7.5 2L7.5 18.2M1.6 6.8L1.6 11.8M12.4 9L12.4 14.4M2.4 5.2L4.6 5M9.4 7L11 7.2");
        gravura(MORROS, 30, 0, "M0 0L0 3.4L2 4.2L3.4 6.4L7 6.6L8 4.6L10.6 3.6L12.8 5L14 7.8L18.4 8L19.6 5.6L22 4L24.4 4.6L25.6 6.2L28.6 6.2L30 4.4L30 0Z");
    }

    private static String ponto(double ang, double raio) {
        return (float) (10 + Math.cos(ang) * raio) + " " + (float) (10 + Math.sin(ang) * raio) + " ";
    }

    // ------------------------------------------------------------------ do traço ao campo de distâncias

    private static final class Leitor {
        final String s;
        int i;

        Leitor(String s) {
            this.s = s;
        }

        boolean acabou() {
            return i >= s.length();
        }

        float numero() {
            while (s.charAt(i) == ' ') i++;
            int a = i;
            if (s.charAt(i) == '-') i++;
            while (i < s.length() && (Character.isDigit(s.charAt(i)) || s.charAt(i) == '.' || s.charAt(i) == 'E' && i > a || s.charAt(i) == '-' && s.charAt(i - 1) == 'E')) i++;
            return Float.parseFloat(s.substring(a, i));
        }
    }

    /** Transforma a notação em segmentos de reta: x0, y0, x1, y1. */
    private static List<float[]> segmentos(String t) {
        List<float[]> r = new ArrayList<>();
        Leitor l = new Leitor(t);
        float x = 0, y = 0, ix = 0, iy = 0;
        while (!l.acabou()) {
            char c = t.charAt(l.i++);
            switch (c) {
                case 'M' -> {
                    ix = x = l.numero();
                    iy = y = l.numero();
                }
                case 'L' -> {
                    float nx = l.numero(), ny = l.numero();
                    r.add(new float[] {x, y, nx, ny});
                    x = nx;
                    y = ny;
                }
                case 'Q', 'C' -> {
                    float ax = l.numero(), ay = l.numero(), bx = c == 'C' ? l.numero() : ax, by = c == 'C' ? l.numero() : ay, nx = l.numero(), ny = l.numero();
                    float px = x, py = y;
                    for (int k = 1; k <= 9; k++) {
                        float q = k / 9f, p = 1 - q, qx, qy;
                        if (c == 'Q') {
                            qx = p * p * x + 2 * p * q * ax + q * q * nx;
                            qy = p * p * y + 2 * p * q * ay + q * q * ny;
                        } else {
                            qx = p * p * p * x + 3 * p * p * q * ax + 3 * p * q * q * bx + q * q * q * nx;
                            qy = p * p * p * y + 3 * p * p * q * ay + 3 * p * q * q * by + q * q * q * ny;
                        }
                        r.add(new float[] {px, py, qx, qy});
                        px = qx;
                        py = qy;
                    }
                    x = nx;
                    y = ny;
                }
                case 'O' -> {
                    float cx = l.numero(), cy = l.numero(), rx = l.numero(), ry = l.numero(), px = cx + rx, py = cy;
                    for (int k = 1; k <= 20; k++) {
                        double a = k * Math.PI / 10;
                        // Um pouco mais quadrado que uma elipse, como letra entalhada.
                        double co = Math.cos(a), se = Math.sin(a);
                        float qx = cx + (float) (Math.signum(co) * Math.pow(Math.abs(co), 0.9)) * rx, qy = cy + (float) (Math.signum(se) * Math.pow(Math.abs(se), 0.9)) * ry;
                        r.add(new float[] {px, py, qx, qy});
                        px = qx;
                        py = qy;
                    }
                }
                case 'P' -> {
                    float px = l.numero(), py = l.numero();
                    r.add(new float[] {px - 0.08f, py, px + 0.08f, py + 0.08f});
                    r.add(new float[] {px - 0.08f, py + 0.08f, px + 0.08f, py});
                }
                case 'Z' -> {
                    r.add(new float[] {x, y, ix, iy});
                    x = ix;
                    y = iy;
                }
                case ' ' -> {}
                default -> throw new IllegalArgumentException("Traço desconhecido: " + c + " em " + t);
            }
        }
        return r;
    }

    /** Preenche o retângulo de uma letra com a distância de cada ponto até o traço mais próximo. */
    private static void medir(Letra l, List<float[]> tracos, float esc, int w, int h, ByteBuffer saida, int px, int py) {
        float longe = ALCANCE + l.grossura;
        float[] d2 = new float[w * h];
        Arrays.fill(d2, longe * longe);
        // Cada traço só alcança os pontos perto dele; o resto fica no valor mais distante.
        for (float[] g : tracos) {
            float x0 = g[0], y0 = g[1], dx = g[2] - x0, dy = g[3] - y0, q = dx * dx + dy * dy, inv = q == 0 ? 0 : 1 / q;
            int i0 = Math.max(0, (int) ((Math.min(x0, g[2]) - longe - l.x0) * esc) - 1), i1 = Math.min(w - 1, (int) ((Math.max(x0, g[2]) + longe - l.x0) * esc) + 1);
            int j0 = Math.max(0, (int) ((l.y1 - Math.max(y0, g[3]) - longe) * esc) - 1), j1 = Math.min(h - 1, (int) ((l.y1 - Math.min(y0, g[3]) + longe) * esc) + 1);
            for (int j = j0; j <= j1; j++) {
                float y = l.y1 - (j + 0.5f) / esc - y0;
                for (int i = i0; i <= i1; i++) {
                    float x = l.x0 + (i + 0.5f) / esc - x0, t = (x * dx + y * dy) * inv;
                    t = t < 0 ? 0 : t > 1 ? 1 : t;
                    float ex = dx * t - x, ey = dy * t - y, d = ex * ex + ey * ey;
                    if (d < d2[j * w + i]) d2[j * w + i] = d;
                }
            }
        }
        float[] cruzamentos = new float[tracos.size()];
        for (int j = 0; j < h; j++) {
            int n = 0, k = 0;
            if (l.cheia) {
                float y = l.y1 - (j + 0.5f) / esc;
                for (float[] g : tracos) if (g[1] > y != g[3] > y) cruzamentos[n++] = (g[2] - g[0]) * (y - g[1]) / (g[3] - g[1]) + g[0];
                Arrays.sort(cruzamentos, 0, n);
            }
            for (int i = 0; i < w; i++) {
                float d = (float) Math.sqrt(d2[j * w + i]) - l.grossura;
                if (l.cheia) {
                    float x = l.x0 + (i + 0.5f) / esc;
                    while (k < n && cruzamentos[k] <= x) k++;
                    if ((n - k & 1) == 1) d = -d;
                }
                int v = Math.round((0.5f - d / (2 * ALCANCE)) * 255);
                saida.put((py + j) * LARG + px + i, (byte) Math.max(0, Math.min(255, v)));
            }
        }
    }

    /** Calcula a textura inteira. Demora um pouco, por isso pode ser chamado antes em outra thread. */
    public static synchronized void adiantar() {
        if (pontos != null) return;
        ByteBuffer b = ByteBuffer.allocateDirect(LARG * ALT).order(ByteOrder.nativeOrder());
        List<Character> ordem = new ArrayList<>(LETRAS.keySet());
        Map<Character, List<float[]>> tracos = new HashMap<>();
        for (char c : ordem) {
            Letra l = LETRAS.get(c);
            List<float[]> s = segmentos(l.traco);
            tracos.put(c, s);
            float x0 = 0, y0 = 0, x1 = l.larg, y1 = 1;
            for (float[] g : s) {
                x0 = Math.min(x0, Math.min(g[0], g[2]));
                x1 = Math.max(x1, Math.max(g[0], g[2]));
                y0 = Math.min(y0, Math.min(g[1], g[3]));
                y1 = Math.max(y1, Math.max(g[1], g[3]));
            }
            l.x0 = x0 - MARGEM - l.grossura;
            l.x1 = x1 + MARGEM + l.grossura;
            l.y0 = y0 - MARGEM - l.grossura;
            l.y1 = y1 + MARGEM + l.grossura;
        }
        ordem.sort((p, q) -> {
            Letra a = LETRAS.get(p), c = LETRAS.get(q);
            int o = Float.compare((c.y1 - c.y0) * c.detalhe, (a.y1 - a.y0) * a.detalhe);
            return o != 0 ? o : Character.compare(p, q);
        });
        int px = 1, py = 1, linha = 0;
        for (char c : ordem) {
            Letra l = LETRAS.get(c);
            float esc = ESC * l.detalhe;
            int w = (int) Math.ceil((l.x1 - l.x0) * esc), h = (int) Math.ceil((l.y1 - l.y0) * esc);
            if (px + w + 1 > LARG) {
                px = 1;
                py += linha + 1;
                linha = 0;
            }
            if (py + h + 1 > ALT) throw new IllegalStateException("Textura das letras pequena demais");
            linha = Math.max(linha, h);
            medir(l, tracos.get(c), esc, w, h, b, px, py);
            l.u0 = (float) px / LARG;
            l.v0 = (float) py / ALT;
            l.u1 = (px + (l.x1 - l.x0) * esc) / LARG;
            l.v1 = (py + (l.y1 - l.y0) * esc) / ALT;
            px += w + 1;
        }
        pontos = b;
    }

    static ByteBuffer pontos() {
        adiantar();
        return pontos;
    }

    static Letra letra(char c) {
        Letra l = LETRAS.get(c);
        return l != null ? l : LETRAS.get('?');
    }

    /** Verdadeiro se há desenho para o caractere; o resto é trocado por "?". */
    public static boolean conhece(char c) {
        return LETRAS.containsKey(c);
    }
}
