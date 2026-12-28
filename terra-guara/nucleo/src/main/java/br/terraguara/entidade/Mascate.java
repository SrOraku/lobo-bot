package br.terraguara.entidade;

import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Sorteio;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/** Vendedor ambulante dos arraiais: troca mantimentos por ouro e ouro por raridades. */
public final class Mascate extends Criatura {
    /** Uma troca: entrega {@code paga} e recebe {@code leva}. */
    public static final class Oferta {
        public final Pilha paga, leva;
        public int estoque;
        final int estoqueCheio;

        Oferta(Item paga, int qp, Item leva, int ql, int estoque) {
            this.paga = new Pilha(paga, qp);
            this.leva = new Pilha(leva, ql);
            this.estoque = estoqueCheio = estoque;
        }
    }

    private static final String[] NOMES = {"Seu Tião", "Dona Zefa", "Seu Bené", "Dona Chica", "Seu Quincas", "Dona Lurdes", "Seu Damião", "Dona Nenê"};
    private long semente;
    private List<Oferta> ofertas;
    private int[] vendidos = new int[0];
    private double casaX, casaZ;
    private boolean temCasa;
    private int reposicao;

    public Mascate(Mundo m) {
        super(m, "mascate");
        vidaCheia(20);
        largura = 0.6f;
        altura = 1.85f;
        velocidade = 0.15f;
        semente = sorteio.longo();
    }

    public String nome() {
        return NOMES[(int) (semente >>> 8 & 7)];
    }

    /** Cor da roupa, para cada mascate ser um pouco diferente. */
    public int traje() {
        return (int) (semente >>> 16 & 3);
    }

    public List<Oferta> ofertas() {
        if (ofertas != null) return ofertas;
        Sorteio s = new Sorteio(semente);
        List<Oferta> o = new ArrayList<>();
        Item ouro = Itens.LINGOTE_OURO;
        Object[][] compra = {
            {Itens.ESPIGA, 16}, {Itens.PEIXE, 8}, {Itens.COURO, 6}, {Itens.MANDIOCA, 18}, {Itens.PENA, 8}, {Itens.porChave("cana"), 20}, {Itens.PINHAO, 14},
        };
        int c0 = s.ate(compra.length);
        for (int i = 0; i < 3; i++) {
            Object[] c = compra[(c0 + i * 2) % compra.length];
            o.add(new Oferta((Item) c[0], (int) c[1], ouro, 1, 6));
        }
        Object[][] venda = {
            {2, Itens.SELA, 1}, {3, Itens.BUSSOLA, 1}, {1, Itens.ROJAO, 6}, {2, Itens.GARRAFADA_VENTO, 1}, {2, Itens.GARRAFADA_ARNICA, 1},
            {1, Itens.porChave("lampiao"), 2}, {1, Itens.porChave("azulejo"), 12}, {1, Itens.FRUTA_LOBO, 4}, {4, Itens.BERRANTE, 1}, {1, Itens.FLECHA, 16},
            {2, Itens.MOQUECA, 1}, {1, Itens.RAPADURA, 4},
        };
        int v0 = s.ate(venda.length);
        for (int i = 0; i < 5; i++) {
            Object[] v = venda[(v0 + i * 5) % venda.length];
            o.add(new Oferta(ouro, (int) v[0], (Item) v[1], (int) v[2], 4));
        }
        o.add(new Oferta(Itens.TOPAZIO, 2, Itens.MUIRAQUITA, 1, 1));
        for (int i = 0; i < Math.min(vendidos.length, o.size()); i++) o.get(i).estoque = Math.max(0, o.get(i).estoqueCheio - vendidos[i]);
        ofertas = o;
        return o;
    }

    @Override
    protected void decidir() {
        if (!temCasa) {
            temCasa = true;
            casaX = x;
            casaZ = z;
        }
        if (++reposicao > 12000) {
            reposicao = 0;
            for (Oferta o : ofertas()) o.estoque = o.estoqueCheio;
        }
        Jogador j = jogadorPerto(6);
        if (j != null) {
            parar();
            olharPara(j.x, j.olhos(), j.z, 10);
            return;
        }
        double dx = x - casaX, dz = z - casaZ;
        if (dx * dx + dz * dz > 12 * 12 && !indo) irPara(casaX, y, casaZ, 0.6f);
        vagar(140, 6);
    }

    @Override
    public boolean usar(Jogador j) {
        if (medo > 0) return false;
        mundo.eventos.som("mascate", x, y, z, 0.9f, 1f);
        mundo.eventos.trocar(this);
        return true;
    }

    @Override
    protected String voz() {
        return jogadorPerto(10) != null ? "mascate" : null;
    }

    @Override
    protected String vozDeDor() {
        return "mascate_dor";
    }

    @Override
    public void gravar(DataOutputStream s) throws IOException {
        super.gravar(s);
        s.writeLong(semente);
        List<Oferta> o = ofertas();
        s.writeByte(o.size());
        for (Oferta f : o) s.writeByte(f.estoqueCheio - f.estoque);
        s.writeDouble(casaX);
        s.writeDouble(casaZ);
        s.writeBoolean(temCasa);
    }

    @Override
    public void ler(DataInputStream e) throws IOException {
        super.ler(e);
        semente = e.readLong();
        vendidos = new int[e.readByte()];
        for (int i = 0; i < vendidos.length; i++) vendidos[i] = e.readByte();
        ofertas = null;
        casaX = e.readDouble();
        casaZ = e.readDouble();
        temCasa = e.readBoolean();
    }
}
