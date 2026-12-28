package br.terraguara.tela;

import br.terraguara.item.Item;
import br.terraguara.item.Itens;

/** Manual de bolso: controles e primeiros passos. */
public final class AjudaTela extends Tela {
    private static final String[] ABAS = {"Controles", "Começo", "Bichos", "Fios", "O Encante"};
    private int aba;

    private static final String[][] TOQUE = {
        {"Andar", "Apoie o dedo do lado esquerdo e arraste."},
        {"Correr", "Empurre até o fim, ou toque em " + Fonte.CORRER + " para deixar ligado."},
        {"Olhar", "Arraste o dedo do lado direito."},
        {"Usar ou colocar", "Toque rápido no lugar que quiser."},
        {"Quebrar", "Segure o dedo em cima do bloco."},
        {"Bater", "Toque na criatura."},
        {"Pular", "Seta para cima."},
        {"Voar", "No criativo: toque em " + Fonte.VOAR + ", ou dois toques em pular."},
        {"Planar", "Asa de arara na barra: toque em pular no ar. Rojão dá impulso."},
        {"Nadar", "Pular sobe, agachar desce. Correndo, vai para onde olha."},
        {"Agachar", "Seta para baixo: não cai da beirada e desmonta."},
        {"Comer, atirar, pescar", "Botão redondo com o desenho do item."},
        {"Escolher item", "Toque na barra de baixo."},
        {"Bolsa e receitas", "Botão da mochila."},
        {"Dividir uma pilha", "Segure o dedo sobre ela na bolsa."},
        {"Largar no chão", "Arraste o item para fora da janela."},
        {"Câmera, comandos e pausa", "Botões do canto de cima."}
    };
    private static final String[][] TECLADO = {
        {"W A S D", "Andar. Duas vezes W ou Ctrl: correr."}, {"Mouse", "Olhar"}, {"Botão esquerdo", "Quebrar e bater"}, {"Botão direito", "Usar, colocar, comer, puxar o arco"},
        {"Botão do meio", "Pegar o bloco apontado"}, {"Espaço", "Pular. No criativo, dois toques para voar."}, {"Shift", "Agachar, descer, desmontar"}, {"1 a 9 ou roda", "Escolher item"},
        {"E", "Bolsa, receitas e criativo"}, {"Q", "Largar o item. Com Ctrl, a pilha toda."}, {"C", "Causos"}, {"T ou /", "Comandos"}, {"F5", "Trocar a câmera"}, {"F3", "Números do jogo"}, {"Esc", "Pausa"}
    };

    @Override
    public void quadro(Ui u) {
        Pincel p = u.p;
        u.veu(0.5f);
        float l = Math.min(p.larg - 24, 600), a = p.alt - 14, x = (p.larg - l) / 2, y = 7;
        u.painel(x, y, l, a);
        for (int i = 0; i < ABAS.length; i++) if (u.botao(ABAS[i], x + 14 + i * (l - 24) / 5, y + 13, (l - 24) / 5 - 4, 28, aba == i ? Ui.FORTE : Ui.NORMAL, true)) aba = i;
        float ly = y + 50, lh = a - 98, w = l - 44;
        String[][] t = u.toque ? TOQUE : TECLADO;
        String[] par = texto();
        float alto = 0;
        if (aba == 0) for (String[] c : t) alto += alturaDoControle(c[1], l);
        else for (String s : par) alto += altura(s, w);
        float by = u.comecarLista("ajuda" + aba, x + 10, ly, l - 20, lh, alto + 8);
        if (aba == 0) {
            for (int i = 0; i < t.length; i++) {
                float h = alturaDoControle(t[i][1], l);
                if (i % 2 == 0) p.caixa(x + 16, by, l - 34, h, 0x30A07840);
                p.texto(t[i][0], x + 24, by + 9, 12.5f, Pincel.URUCUM);
                p.paragrafo(t[i][1], x + l * 0.34f, by + 9, l * 0.62f - 10, 12, Pincel.TINTA);
                by += h;
            }
        } else {
            for (String s : par) {
                String[] q = s.split("\\|", 2);
                Item i = Itens.porChave(q[0]);
                p.papel(x + 20, by + 3, 30, 30, 5, Pincel.PAPEL2, Pincel.TINTA, 1.2f);
                if (i != null) p.item(i, x + 23, by + 6, 24, 1);
                p.paragrafo(q[1], x + 60, by + 5, w - 46, 12, Pincel.TINTA);
                by += altura(s, w);
            }
        }
        u.fimDaLista();
        if (u.botao("Voltar", x + 20, y + a - 42, l - 40, 30, Ui.FORTE, true)) voltar();
    }

    private static float alturaDoControle(String s, float l) {
        return 27 + (Pincel.linhas(s, 12, l * 0.62f - 10).size() - 1) * 15.9f;
    }

    private static float altura(String s, float w) {
        return Math.max(40, Pincel.linhas(s.substring(s.indexOf('|') + 1), 12, w - 46).size() * 15.9f + 14);
    }

    private String[] texto() {
        return switch (aba) {
            case 1 -> new String[] {
                "tronco_ipe|Quebre troncos com a mão. Na bolsa, aba Receitas, vire troncos em tábuas e tábuas em gravetos.",
                "bancada|Quatro tábuas fazem a bancada. Coloque no chão e toque nela para abrir as receitas grandes.",
                "picareta_madeira|Com a picareta de madeira, pegue pedra. Com a de pedra, ferro e cobre. Com a de ferro, topázio, o mais duro de todos.",
                "tocha|Carvão e graveto fazem tochas. Criaturas ruins nascem no escuro, então ilumine onde mora.",
                "forno|Oito pedras fazem o forno. Ele assa comida, derrete minério, vira areia em vidro e barro em tijolo.",
                "mandioca_cozida|A coxinha é a sua fome. Cheia, ela cura aos poucos; vazia, machuca. Plante milho e mandioca em terra arada perto da água.",
                "rede|A rede marca onde você renasce e faz a noite passar.",
                "bau|Baús guardam 27 pilhas. Dentro de cavernas, areia e pedra solta caem se você tirar o apoio.",
                "canoa|Vai trocar de celular ou instalar o jogo de novo? No menu, em Mundos, toque em Guardar cópia. Depois é só tocar em Trazer cópia."
            };
            case 2 -> new String[] {
                "fruta_lobo|O lobo-guará é arisco. Chegue agachado, com fruta-do-lobo na mão, e ofereça. Manso, ele segue e defende você.",
                "sela|A capivara aceita cana. Mansa e com sela, vira montaria e nada muito bem.",
                "pena_arara|Araras voam em bando e deixam penas. Com elas se faz a asa de arara: ponha na barra e toque em pular no ar para planar.",
                "vara_pesca|Lance a vara na água, espere a boia afundar e puxe.",
                "osso|O Corpo-Seco anda de noite e queima ao sol. O Bufo incha e estoura; mantenha distância.",
                "brasa|O Boitatá, cobra de fogo, persegue quem corre com luz na mão. Ficar parado ajuda.",
                "lingote_ouro|Mascates moram nos arraiais e trocam mercadorias. A bússola pode apontar para o arraial mais próximo."
            };
            case 3 -> new String[] {
                "fio_cobre|Fio de cobre leva energia por até 15 blocos. Alavancas, botões e placas ligam a corrente.",
                "lampada|Lâmpadas, portas, alçapões, empurradores e barris de pólvora respondem ao fio.",
                "inversor|O inversor faz o contrário: aceso quando não chega energia. Com ele dá para montar portas lógicas e relógios.",
                "tambor|O bloco de notas toca um instrumento diferente conforme o bloco embaixo dele. Toque para mudar a nota.",
                "empurrador|O empurrador move até doze blocos de uma vez."
            };
            default -> new String[] {
                "muiraquita|Cave um poço de água de 3 por 3, cerque com blocos de ametista e use a muiraquitã nele. O Espelho do Encante se abre.",
                "cristal_ametista|Do outro lado a gravidade parece mais leve, os cristais iluminam o chão e o céu nunca clareia.",
                "brasa|No altar do centro, ofereça uma brasa de Boitatá. O Mapinguari desperta, então vá preparado.",
                "coracao_mata|Quem vence o guardião leva o Coração da Mata. Plante na Terra e veja o que acontece em volta."
            };
        };
    }
}
