package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.mundo.Mundo;

/** Cria entidades a partir do nome usado nos geradores e nos mundos salvos. */
public final class Fabrica {
    public static final String[] CRIATURAS = {
        "capivara", "ema", "guara", "arara", "tambaqui", "mascate", "corpo_seco", "boitata", "bufo", "marimbondo", "mapinguari",
    };

    private Fabrica() {}

    public static Criatura criar(String tipo, Mundo m) {
        Criatura c = tentar(tipo, m);
        if (c == null) throw new IllegalArgumentException("Criatura desconhecida: " + tipo);
        return c;
    }

    private static Criatura tentar(String tipo, Mundo m) {
        return switch (tipo) {
            case "capivara" -> new Capivara(m);
            case "ema" -> new Ema(m);
            case "guara" -> new Guara(m);
            case "arara" -> new Arara(m);
            case "tambaqui" -> new Tambaqui(m);
            case "mascate" -> new Mascate(m);
            case "corpo_seco" -> new CorpoSeco(m);
            case "boitata" -> new Boitata(m);
            case "bufo" -> new Bufo(m);
            case "marimbondo" -> new Marimbondo(m);
            case "mapinguari" -> new Mapinguari(m);
            default -> null;
        };
    }

    /** Recria uma entidade gravada; null se o nome não existe mais. */
    public static Entidade criarSalva(String nome, Mundo m) {
        return switch (nome) {
            case "item" -> new ItemSolto(m, null);
            case "caindo" -> new BlocoCaindo(m, Blocos.AREIA);
            case "barril_aceso" -> new BarrilAceso(m, 80);
            case "canoa" -> new Canoa(m);
            default -> tentar(nome, m);
        };
    }

    public static boolean ehHostil(String tipo) {
        return switch (tipo) {
            case "corpo_seco", "boitata", "bufo", "marimbondo", "mapinguari" -> true;
            default -> false;
        };
    }
}
