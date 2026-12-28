package br.terraguara.mundo;

import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.Criatura;
import br.terraguara.entidade.Fabrica;
import br.terraguara.item.Inventario;
import br.terraguara.item.Item;
import br.terraguara.item.Pilha;
import br.terraguara.item.Receitas;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/** Dados extras de blocos que guardam coisas ou trabalham sozinhos. */
public abstract class EntidadeBloco {
    public int x, y, z;

    /** Devolve true se algo que precisa ser salvo mudou. */
    public boolean tick(Mundo m) {
        return false;
    }

    public Inventario inventario() {
        return null;
    }

    abstract int tipo();

    abstract void gravar(DataOutputStream s) throws IOException;

    abstract void ler(DataInputStream e) throws IOException;

    static EntidadeBloco porTipo(int tipo) {
        return switch (tipo) {
            case 1 -> new Bau();
            case 2 -> new Forno();
            case 3 -> new Ninho();
            default -> null;
        };
    }

    static EntidadeBloco paraBloco(int id) {
        return switch (id) {
            case Blocos.BAU -> new Bau();
            case Blocos.FORNO -> new Forno();
            case Blocos.NINHO -> new Ninho();
            default -> null;
        };
    }

    public static final class Bau extends EntidadeBloco {
        public final Inventario inv = new Inventario(27);

        @Override
        public Inventario inventario() {
            return inv;
        }

        @Override
        int tipo() {
            return 1;
        }

        @Override
        void gravar(DataOutputStream s) throws IOException {
            inv.gravar(s);
        }

        @Override
        void ler(DataInputStream e) throws IOException {
            inv.ler(e);
        }
    }

    /** Vagas: 0 entrada, 1 combustível, 2 saída. */
    public static final class Forno extends EntidadeBloco {
        public static final int TEMPO = 160;
        public final Inventario inv = new Inventario(3);
        public int queimando, queimaTotal, progresso;

        @Override
        public Inventario inventario() {
            return inv;
        }

        @Override
        public boolean tick(Mundo m) {
            boolean aceso = queimando > 0, mudou = false;
            if (queimando > 0) {
                queimando--;
                mudou = true;
            }
            Pilha entrada = inv.em(0), saida = inv.em(2);
            Item vira = entrada == null ? null : Receitas.assado(entrada.item);
            boolean pode = vira != null && (saida == null || saida.item == vira && saida.qtd < vira.maximo);
            Pilha lenha = inv.em(1);
            if (pode && queimando == 0 && lenha != null && lenha.item.combustivel > 0) {
                queimando = queimaTotal = lenha.item.combustivel;
                Item balde = lenha.item == br.terraguara.item.Itens.BALDE_LAVA ? br.terraguara.item.Itens.BALDE : null;
                inv.consumir(1, 1);
                if (balde != null) inv.por(1, new Pilha(balde, 1));
                mudou = true;
            }
            if (pode && queimando > 0) {
                mudou = true;
                if (++progresso >= TEMPO) {
                    progresso = 0;
                    inv.consumir(0, 1);
                    if (saida == null) inv.por(2, new Pilha(vira, 1));
                    else saida.qtd++;
                }
            } else if (progresso > 0) {
                progresso = Math.max(0, progresso - 2);
                mudou = true;
            }
            boolean agora = queimando > 0;
            if (aceso != agora) {
                int v = Blocos.variacao(m.estado(x, y, z)) & 3;
                m.definir(x, y, z, Blocos.estado(Blocos.FORNO, agora ? v | 4 : v));
            }
            if (agora && m.sorteio.chance(0.08f)) {
                m.eventos.particula(Eventos.Particula.FUMACA, x + 0.5, y + 1.05, z + 0.5, 0, 0.03, 0);
                if (m.sorteio.chance(0.3f)) m.eventos.som("fogo", x + 0.5, y + 0.5, z + 0.5, 0.5f, 1f);
            }
            return mudou;
        }

        @Override
        int tipo() {
            return 2;
        }

        @Override
        void gravar(DataOutputStream s) throws IOException {
            inv.gravar(s);
            s.writeInt(queimando);
            s.writeInt(queimaTotal);
            s.writeInt(progresso);
        }

        @Override
        void ler(DataInputStream e) throws IOException {
            inv.ler(e);
            queimando = e.readInt();
            queimaTotal = e.readInt();
            progresso = e.readInt();
        }
    }

    /** Ninho de Breu: de tempos em tempos chama criaturas hostis enquanto houver jogador por perto e escuridão. */
    public static final class Ninho extends EntidadeBloco {
        public String criatura = "corpo_seco";
        private int espera = 60;

        @Override
        public boolean tick(Mundo m) {
            if (m.jogador == null || m.jogador.distancia2(x + 0.5, y + 0.5, z + 0.5) > 14 * 14) return false;
            if (m.sorteio.chance(0.25f)) {
                m.eventos.particula(Eventos.Particula.FUMACA, x + m.sorteio.real(), y + m.sorteio.real(), z + m.sorteio.real(), 0, 0.02, 0);
            }
            if (--espera > 0) return false;
            espera = 140 + m.sorteio.ate(160);
            if (m.dificuldade == 0 || m.contarPerto(x, y, z, 9, criatura) >= 5) return false;
            for (int t = 0; t < 10; t++) {
                int px = x + m.sorteio.entre(-3, 3), py = y + m.sorteio.entre(-1, 1), pz = z + m.sorteio.entre(-3, 3);
                if (!m.cabeEmPe(px, py, pz) || m.luzTotal(px, py, pz) > 9) continue;
                Criatura c = Fabrica.criar(criatura, m);
                c.posicionar(px + 0.5, py, pz + 0.5);
                m.entrar(c);
                m.eventos.som("breu", px, py, pz, 0.7f, 1f);
                break;
            }
            return false;
        }

        @Override
        int tipo() {
            return 3;
        }

        @Override
        void gravar(DataOutputStream s) throws IOException {
            s.writeUTF(criatura);
            s.writeInt(espera);
        }

        @Override
        void ler(DataInputStream e) throws IOException {
            criatura = e.readUTF();
            espera = e.readInt();
        }
    }
}
