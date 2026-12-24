package br.terraguara.tela;

import br.terraguara.item.Inventario;
import br.terraguara.item.Pilha;
import java.util.function.Predicate;

/**
 * Mexe com pilhas de itens. Com o dedo: tocar pega e tocar de novo larga, arrastar leva direto, segurar divide.
 * Com o mouse é igual, e o botão direito pega metade ou larga um.
 */
final class Vagas {
    /** Identifica o espaço que está sendo tocado. */
    record Arrasto(Inventario inv, int vaga) {}

    interface Mover {
        void mover(Inventario inv, int vaga);
    }

    static final Predicate<Pilha> TUDO = p -> true, NADA = p -> false;

    /** O que está na ponta do dedo. */
    Pilha mao;
    private Inventario deInv;
    private int deVaga;
    private float mx, my, repete;
    private boolean arrastando, longo;
    private Ui.Dedo dedo;
    /** Tocar manda a pilha direto para o outro lado. */
    boolean rapido;
    private String nome;
    private float nomeX, nomeY;

    void comecar(Ui u) {
        nome = null;
        if (!u.toque) {
            mx = u.mx;
            my = u.my;
        }
    }

    /** Desenha um espaço e trata os toques nele. */
    void vaga(Ui u, float x, float y, float t, Inventario inv, int i, Predicate<Pilha> aceita, Mover mover, boolean marcada) {
        Pilha p = inv.em(i);
        Ui.Dedo d = u.pegar(new Arrasto(inv, i), x, y, t, t);
        boolean dentro = d != null && Ui.dentro(d.x, d.y, x, y, t, t), sobre = u.sobre(x, y, t, t);
        boolean alvo = arrastando && dedo != null && Ui.dentro(dedo.x, dedo.y, x, y, t, t), origem = mao != null && deInv == inv && deVaga == i;
        int fundo = marcada ? 0xFFF7DE9A : Pincel.PAPEL2;
        if (origem) fundo = 0xFFF2C95A;
        else if (dentro || sobre || alvo) fundo = 0xFFFFF6DC;
        u.p.papel(x + 0.8f, y + 0.8f, t - 1.6f, t - 1.6f, 4, fundo, marcada ? Pincel.URUCUM : 0xB01E1A17, marcada ? 1.7f : 1);
        float m = t * 0.11f;
        u.p.pilha(p, x + m, y + m, t - m * 2);
        if (p != null && (sobre || dentro && d.tempo > 0.2f) && mao == null) {
            nome = descrever(p);
            nomeX = x + t + 4;
            nomeY = y - 4;
        }
        if (d != null) tratar(u, d, dentro, inv, i, p, aceita, mover);
        if (alvo && dedo.acabou && mao != null) {
            por(inv, i, aceita, false);
            arrastando = false;
            dedo = null;
        }
    }

    static String descrever(Pilha p) {
        StringBuilder s = new StringBuilder(p.item.nome);
        if (p.item.dano > 1.5f) s.append("\nDano ").append(numero(p.item.dano));
        if (p.item.fome > 0) s.append("\nRecupera ").append(numero(p.item.fome / 2f)).append(" de fome");
        if (p.item.protecao > 0) s.append("\nProteção ").append(p.item.protecao);
        if (p.item.durabilidade > 0) s.append("\nUso ").append(p.item.durabilidade - p.desgaste).append(" de ").append(p.item.durabilidade);
        if (!p.item.dica.isEmpty()) s.append('\n').append(p.item.dica);
        return s.toString();
    }

    private static String numero(float v) {
        return v == (int) v ? Integer.toString((int) v) : String.format(java.util.Locale.forLanguageTag("pt-BR"), "%.1f", v);
    }

    private void tratar(Ui u, Ui.Dedo d, boolean dentro, Inventario inv, int i, Pilha p, Predicate<Pilha> aceita, Mover mover) {
        mx = d.x;
        my = d.y;
        if (d.comecou) {
            longo = false;
            repete = 0;
        }
        boolean direito = d.botao == 1;
        if (mao == null) {
            if (p == null) return;
            if (d.andou && !d.acabou) {
                pegar(inv, i, direito ? (p.qtd + 1) / 2 : p.qtd);
                arrastando = true;
                dedo = d;
            } else if (u.toque && d.tempo > 0.36f && !longo && p.qtd > 1) {
                longo = true;
                pegar(inv, i, (p.qtd + 1) / 2);
                arrastando = true;
                dedo = d;
                u.vibra.run();
            } else if (d.acabou && !d.cancelado && dentro) {
                if (rapido && mover != null) mover.mover(inv, i);
                else pegar(inv, i, direito ? (p.qtd + 1) / 2 : p.qtd);
                u.clique.run();
            }
            return;
        }
        if (arrastando) return;
        if (u.toque && d.tempo > 0.36f && !d.acabou) {
            // Segurar com algo na mão vai largando um por um.
            longo = true;
            repete -= u.dt;
            if (repete <= 0) {
                repete = 0.17f;
                por(inv, i, aceita, true);
                u.vibra.run();
            }
        } else if (d.acabou && !longo && !d.cancelado && dentro) {
            por(inv, i, aceita, direito);
            u.clique.run();
        }
    }

    private void pegar(Inventario inv, int i, int qtd) {
        Pilha p = inv.em(i);
        mao = p.copia(Math.min(qtd, p.qtd));
        deInv = inv;
        deVaga = i;
        inv.consumir(i, mao.qtd);
    }

    /** Larga o que está na mão num espaço: completa, soma ou troca de lugar. */
    private void por(Inventario inv, int i, Predicate<Pilha> aceita, boolean um) {
        Pilha p = inv.em(i);
        if (!aceita.test(mao)) {
            // Espaço só de saída: junta na mão se for a mesma coisa.
            if (p != null && p.combina(mao) && mao.qtd + p.qtd <= mao.item.maximo) {
                mao.qtd += p.qtd;
                inv.por(i, null);
            }
            return;
        }
        int limite = inv.vagas.length == 40 && i >= 36 ? 1 : mao.item.maximo;
        if (p == null) {
            int n = Math.min(um ? 1 : mao.qtd, limite);
            inv.por(i, mao.copia(n));
            mao.qtd -= n;
        } else if (p.combina(mao)) {
            int n = Math.min(um ? 1 : mao.qtd, limite - p.qtd);
            if (n > 0) {
                p.qtd += n;
                mao.qtd -= n;
            }
        } else if (!um && mao.qtd <= limite) {
            inv.por(i, mao);
            mao = p;
            deInv = null;
        }
        if (mao.qtd <= 0) mao = null;
    }

    /** Fecha o quadro: desenha a pilha na mão e resolve o que foi largado fora. {@code fora}: recebe o que sai da janela. */
    void terminar(Ui u, float px, float py, float pl, float pa, java.util.function.Consumer<Pilha> fora) {
        if (dedo != null) {
            mx = dedo.x;
            my = dedo.y;
            if (dedo.acabou) {
                if (mao != null) {
                    if (Ui.dentro(dedo.x, dedo.y, px, py, pl, pa)) devolver();
                    else fora.accept(largarTudo());
                }
                arrastando = false;
                dedo = null;
            }
        } else if (mao != null) {
            for (Ui.Dedo d : u.dedos) {
                if (d.acabou && !d.cancelado && d.dono == null && !Ui.dentro(d.x, d.y, px, py, pl, pa)) {
                    if (d.botao == 1 && mao.qtd > 1) {
                        fora.accept(mao.copia(1));
                        mao.qtd--;
                    } else {
                        fora.accept(largarTudo());
                    }
                    break;
                }
            }
        }
        if (mao != null) {
            float t = 34;
            u.p.pilha(mao, mx - t / 2, my - (u.toque ? t * 1.25f : t / 2), t);
        } else if (nome != null) {
            u.dica(nome, nomeX, nomeY);
        }
    }

    private Pilha largarTudo() {
        Pilha p = mao;
        mao = null;
        return p;
    }

    private void devolver() {
        if (deInv != null) {
            Pilha o = deInv.em(deVaga);
            if (o == null) {
                deInv.por(deVaga, mao);
                mao = null;
                return;
            }
            if (o.combina(mao)) {
                int n = Math.min(o.item.maximo - o.qtd, mao.qtd);
                o.qtd += n;
                mao.qtd -= n;
                if (mao.qtd <= 0) mao = null;
            }
        }
    }

    /** Ao fechar a janela, devolve o que sobrou. */
    Pilha encerrar() {
        if (mao != null) devolver();
        return largarTudo();
    }
}
