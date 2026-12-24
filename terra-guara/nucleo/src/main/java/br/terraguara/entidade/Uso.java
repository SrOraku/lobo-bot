package br.terraguara.entidade;

import br.terraguara.bloco.Blocos;
import br.terraguara.item.Ferramenta;
import br.terraguara.item.Item;
import br.terraguara.item.Itens;
import br.terraguara.item.Pilha;
import br.terraguara.item.Receitas;
import br.terraguara.mundo.Colocacao;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.GeradorEncante;
import br.terraguara.mundo.Mundo;
import br.terraguara.mundo.Regras;
import br.terraguara.util.Dir;

/** O que acontece quando o jogador usa a mão ou um item. */
final class Uso {
    private static final Mira LIQUIDOS = new Mira();

    private Uso() {}

    static boolean usar(Jogador j, Mira m, boolean repetindo) {
        Pilha p = j.naMao();
        if (m.tipo == Mira.ENTIDADE) {
            if (repetindo) return false;
            if (m.entidade.usar(j)) return true;
        }
        if (m.tipo == Mira.BLOCO && !(j.agachado && p != null) && !repetindo && interagir(j, m, p)) return true;
        if (p == null) {
            if (!repetindo && j.montaria != null && m.tipo == Mira.NADA && j.agachado) {
                j.desmontar();
                return true;
            }
            return false;
        }
        return item(j, m, p, repetindo);
    }

    // ------------------------------------------------------------------ blocos que respondem ao toque

    private static boolean acende(Pilha p) {
        return p != null && (p.item == Itens.BINGA || p.item == Itens.BRASA || p.item.idBloco() == Blocos.TOCHA);
    }

    private static boolean interagir(Jogador j, Mira a, Pilha p) {
        Mundo m = j.mundo;
        int x = a.x, y = a.y, z = a.z, e = m.estado(x, y, z), id = e & 255;
        switch (id) {
            case Blocos.BANCADA -> m.eventos.abrir("bancada", x, y, z);
            case Blocos.FORNO -> m.eventos.abrir("forno", x, y, z);
            case Blocos.BAU -> {
                m.eventos.som("bau", x + 0.5, y + 0.5, z + 0.5, 0.8f, 1f);
                m.eventos.abrir("bau", x, y, z);
            }
            case Blocos.PORTA -> Regras.moverPorta(m, x, y, z);
            case Blocos.ALCAPAO -> {
                m.definir(x, y, z, e ^ 4 << 8);
                m.eventos.som("porta", x + 0.5, y + 0.5, z + 0.5, 0.8f, 1.15f);
            }
            case Blocos.ALAVANCA, Blocos.BOTAO -> Regras.acionar(m, x, y, z);
            case Blocos.TAMBOR -> Regras.tocarTambor(m, x, y, z, true);
            case Blocos.REDE -> j.deitar(x, y, z);
            case Blocos.LOBEIRA -> {
                return Regras.colherLobeira(m, x, y, z);
            }
            case Blocos.FOGUEIRA -> {
                return fogueira(j, m, x, y, z, e, p);
            }
            case Blocos.BARRIL_POLVORA -> {
                if (!acende(p)) return false;
                if (p.item == Itens.BINGA) j.gastarFerramenta(1);
                m.eventos.som("binga", x + 0.5, y + 0.5, z + 0.5, 1f, 1f);
                Regras.acenderBarril(m, x, y, z);
            }
            case Blocos.ALTAR -> altar(j, m, p);
            default -> {
                return false;
            }
        }
        return true;
    }

    /** Acende, apaga ou assa um espeto na fogueira. */
    private static boolean fogueira(Jogador j, Mundo m, int x, int y, int z, int e, Pilha p) {
        boolean apagada = (e >> 8 & 1) != 0;
        if (p == null) return false;
        if (apagada) {
            if (!acende(p)) return false;
            if (p.item == Itens.BINGA) j.gastarFerramenta(1);
            m.definir(x, y, z, Blocos.FOGUEIRA);
            m.eventos.som("binga", x + 0.5, y + 0.5, z + 0.5, 1f, 1f);
            return true;
        }
        if (p.item == Itens.BALDE_AGUA) {
            m.definir(x, y, z, Blocos.estado(Blocos.FOGUEIRA, 1));
            m.eventos.som("chiado", x + 0.5, y + 0.5, z + 0.5, 1f, 1f);
            if (!j.criativo) j.inv.por(j.vaga, new Pilha(Itens.BALDE, 1));
            return true;
        }
        Item pronto = Receitas.assado(p.item);
        if (pronto == null || pronto.fome == 0) return false;
        j.gastarNaMao(1);
        j.recolherOuSoltar(new Pilha(pronto, 1));
        j.esperar(14);
        m.eventos.som("chiado", x + 0.5, y + 0.5, z + 0.5, 0.8f, 1.4f);
        for (int i = 0; i < 5; i++) m.eventos.particula(Eventos.Particula.FUMACA, x + 0.5, y + 0.7, z + 0.5, 0, 0.05, 0);
        return true;
    }

    private static void altar(Jogador j, Mundo m, Pilha p) {
        if (m.dimensao != Mundo.ENCANTE) return;
        if (m.contarPerto(0, GeradorEncante.ARENA_Y, 0, 90, "mapinguari") > 0) {
            m.eventos.aviso("O guardião já despertou.");
            return;
        }
        if (p == null || p.item != Itens.BRASA) {
            m.eventos.aviso("O altar espera uma oferenda de fogo: uma Brasa de Boitatá.");
            return;
        }
        j.gastarNaMao(1);
        double a = Math.toRadians(j.giro);
        Criatura c = Fabrica.criar("mapinguari", m);
        c.posicionar(Math.sin(a) * 13, GeradorEncante.ARENA_Y + 1, -Math.cos(a) * 13);
        c.giro = c.giroAntes = j.giro + 180;
        m.entrar(c);
        m.eventos.som("explosao", c.x, c.y, c.z, 2f, 0.6f);
        m.eventos.tremor(1f);
        m.eventos.aviso("O Mapinguari despertou!");
        for (int i = 0; i < 70; i++) {
            m.eventos.particula(Eventos.Particula.ENCANTO, c.x + m.sorteio.normal() * 2, c.y + m.sorteio.real() * 3, c.z + m.sorteio.normal() * 2, 0, 0.08, 0);
        }
    }

    // ------------------------------------------------------------------ itens

    private static boolean item(Jogador j, Mira a, Pilha p, boolean repetindo) {
        Mundo m = j.mundo;
        Item i = p.item;
        boolean noBloco = a.tipo == Mira.BLOCO;
        if (noBloco && i == Itens.ESPIGA && plantar(j, a, Blocos.MILHO)) return true;
        if (noBloco && i == Itens.MANDIOCA && plantar(j, a, Blocos.MANDIOCA)) return true;
        if (i.ehBloco()) {
            if (i.idBloco() == Blocos.VITORIA_REGIA && naAgua(j)) {
                return colocado(j, Colocacao.colocar(m, LIQUIDOS.x, LIQUIDOS.y + 1, LIQUIDOS.z, Dir.CIMA, 0, j.giro, j.inclina, i.bloco));
            }
            if (!noBloco) return false;
            return colocado(j, Colocacao.colocar(m, a.x, a.y, a.z, a.face, Colocacao.fracao(a.py), j.giro, j.inclina, i.bloco));
        }
        if (i.fome > 0 || i.bebida) {
            if (j.fome >= 20 && !j.criativo && !i.bebida && i.efeito == null) return false;
            j.comecarUso(i);
            return true;
        }
        if (i == Itens.ARCO) {
            if (repetindo) return false;
            if (!j.criativo && j.inv.contar(Itens.FLECHA) == 0) {
                m.eventos.aviso("Faltam flechas.");
                return false;
            }
            j.comecarUso(i);
            m.eventos.som("arco_puxa", j.x, j.y + 1.4, j.z, 0.6f, 1f);
            return true;
        }
        if (repetindo && i != Itens.ADUBO) return false;
        if (i.parteArmadura >= 0) return vestir(j, p);
        if (i.ferramenta == Ferramenta.ENXADA) return noBloco && arar(j, a);
        if (i == Itens.ADUBO) {
            if (!noBloco || !Regras.adubar(m, a.x, a.y, a.z)) return false;
            j.gastarNaMao(1);
            return true;
        }
        if (i == Itens.BALDE) return encher(j);
        if (i == Itens.BALDE_AGUA || i == Itens.BALDE_LAVA) return noBloco && despejar(j, a, i == Itens.BALDE_AGUA ? Blocos.AGUA : Blocos.LAVA);
        if (i == Itens.VARA) return pescar(j);
        if (i == Itens.CANOA) return lancarCanoa(j, a);
        if (i == Itens.ROJAO) return soltarRojao(j, a);
        if (i == Itens.BERRANTE) return berrar(j);
        if (i == Itens.BUSSOLA) {
            j.rumoDaBussola = (j.rumoDaBussola + 1) % 3;
            m.eventos.aviso("Bússola: " + new String[] {"sua rede", "arraial mais próximo", "ponto de partida"}[j.rumoDaBussola]);
            m.eventos.som("clique", j.x, j.y + 1, j.z, 0.5f, 1.4f);
            return true;
        }
        if (i == Itens.MUIRAQUITA) {
            if (naAgua(j) && Regras.abrirPortal(m, LIQUIDOS.x, LIQUIDOS.y, LIQUIDOS.z)) return true;
            m.eventos.aviso("Use num poço de água 3x3 cercado por blocos de ametista.");
            return true;
        }
        if (i.criatura != null) return chamar(j, a, i.criatura);
        return false;
    }

    private static boolean colocado(Jogador j, boolean ok) {
        if (!ok) return false;
        j.gastarNaMao(1);
        j.blocosColocados++;
        return true;
    }

    /** Procura água ou magma na direção do olhar; o resultado fica em {@link #LIQUIDOS}. */
    private static boolean mirarLiquido(Jogador j) {
        double g = Math.toRadians(j.miraGiro()), i = Math.toRadians(j.miraInclina());
        LIQUIDOS.lancar(j.mundo, j.x, j.olhos(), j.z, Math.sin(g) * Math.cos(i), -Math.sin(i), -Math.cos(g) * Math.cos(i), j.alcance() + 0.6, true, j);
        return LIQUIDOS.tipo == Mira.BLOCO;
    }

    private static boolean naAgua(Jogador j) {
        return mirarLiquido(j) && j.mundo.estado(LIQUIDOS.x, LIQUIDOS.y, LIQUIDOS.z) == Blocos.AGUA;
    }

    private static boolean plantar(Jogador j, Mira a, int cultura) {
        Mundo m = j.mundo;
        if (a.face != Dir.CIMA || m.id(a.x, a.y, a.z) != Blocos.TERRA_ARADA || m.id(a.x, a.y + 1, a.z) != 0) return false;
        m.definir(a.x, a.y + 1, a.z, cultura);
        m.eventos.som("coloca_folha", a.x + 0.5, a.y + 1, a.z + 0.5, 0.8f, 1f);
        j.gastarNaMao(1);
        return true;
    }

    private static boolean arar(Jogador j, Mira a) {
        Mundo m = j.mundo;
        int id = m.id(a.x, a.y, a.z);
        if (id != Blocos.GRAMA && id != Blocos.TERRA && id != Blocos.TERRA_SECA && id != Blocos.SERRAPILHEIRA || a.face == Dir.BAIXO) return false;
        int cima = m.id(a.x, a.y + 1, a.z);
        if (cima != 0 && !Blocos.de(cima).substituivel || Blocos.AGUADO[cima]) return false;
        if (cima != 0) m.quebrar(a.x, a.y + 1, a.z, null, true);
        m.definir(a.x, a.y, a.z, Blocos.TERRA_ARADA);
        m.eventos.som("quebra_terra", a.x + 0.5, a.y + 1, a.z + 0.5, 0.8f, 1f);
        j.gastarFerramenta(1);
        return true;
    }

    private static boolean encher(Jogador j) {
        Mundo m = j.mundo;
        if (!mirarLiquido(j)) return false;
        int e = m.estado(LIQUIDOS.x, LIQUIDOS.y, LIQUIDOS.z);
        if (e != Blocos.AGUA && e != Blocos.LAVA) return false;
        m.definir(LIQUIDOS.x, LIQUIDOS.y, LIQUIDOS.z, 0);
        m.eventos.som(e == Blocos.AGUA ? "balde" : "balde_lava", j.x, j.y + 1, j.z, 0.9f, 1f);
        if (j.criativo) return true;
        j.inv.consumir(j.vaga, 1);
        Pilha cheio = new Pilha(e == Blocos.AGUA ? Itens.BALDE_AGUA : Itens.BALDE_LAVA, 1);
        if (j.naMao() == null) j.inv.por(j.vaga, cheio);
        else j.recolherOuSoltar(cheio);
        return true;
    }

    private static boolean despejar(Jogador j, Mira a, int liquido) {
        Mundo m = j.mundo;
        int x = a.x, y = a.y, z = a.z;
        if (!m.bloco(x, y, z).substituivel) {
            x += Dir.X[a.face];
            y += Dir.Y[a.face];
            z += Dir.Z[a.face];
        }
        int dentro = m.id(x, y, z);
        if (y < 1 || y > 126 || dentro != 0 && !Blocos.de(dentro).substituivel) return false;
        if (dentro != 0 && !Blocos.AGUADO[dentro] && dentro != Blocos.LAVA) m.quebrar(x, y, z, null, true);
        m.definir(x, y, z, liquido);
        m.eventos.som(liquido == Blocos.AGUA ? "balde" : "balde_lava", x + 0.5, y + 0.5, z + 0.5, 0.9f, 0.85f);
        if (!j.criativo) j.inv.por(j.vaga, new Pilha(Itens.BALDE, 1));
        return true;
    }

    private static boolean vestir(Jogador j, Pilha p) {
        int v = Jogador.BOLSA + p.item.parteArmadura;
        Pilha antes = j.inv.em(v);
        j.inv.por(v, p);
        j.inv.por(j.vaga, antes);
        j.mundo.eventos.som("couro", j.x, j.y + 1, j.z, 0.9f, 1f);
        return true;
    }

    private static boolean pescar(Jogador j) {
        if (j.boia != null && !j.boia.removida) {
            boolean peixe = j.boia.fisgada > 0;
            j.boia.recolher(j);
            j.mundo.eventos.som("vara_puxa", j.x, j.y + 1.4, j.z, 0.7f, 1f);
            if (peixe) j.gastarFerramenta(1);
            return true;
        }
        Boia b = new Boia(j.mundo);
        b.lancar(j, j.miraGiro(), j.miraInclina() - 8, 0.95, 0.01);
        j.mundo.entrar(b);
        j.boia = b;
        j.mundo.eventos.som("vara_lanca", j.x, j.y + 1.4, j.z, 0.7f, 1f);
        return true;
    }

    private static boolean lancarCanoa(Jogador j, Mira a) {
        Canoa c = new Canoa(j.mundo);
        if (naAgua(j)) c.posicionar(LIQUIDOS.px, LIQUIDOS.y + 0.9, LIQUIDOS.pz);
        else if (a.tipo == Mira.BLOCO && a.face == Dir.CIMA) c.posicionar(a.px, a.py + 0.05, a.pz);
        else return false;
        c.giro = c.giroAntes = j.giro;
        if (!c.cabe(c.x, c.y, c.z)) return false;
        j.mundo.entrar(c);
        j.mundo.eventos.som("coloca_madeira", c.x, c.y, c.z, 1f, 0.8f);
        j.gastarNaMao(1);
        return true;
    }

    private static boolean soltarRojao(Jogador j, Mira a) {
        j.gastarNaMao(1);
        if (j.planando) {
            j.impulso();
            j.mundo.eventos.som("rojao_sobe", j.x, j.y, j.z, 1f, 1.2f);
            for (int i = 0; i < 10; i++) j.mundo.eventos.particula(Eventos.Particula.FAISCA, j.x, j.y, j.z, -j.vx * 0.3, -0.02, -j.vz * 0.3);
            return true;
        }
        Rojao r = new Rojao(j.mundo);
        double g = Math.toRadians(j.miraGiro());
        if (a.tipo == Mira.BLOCO) r.posicionar(a.px + Dir.X[a.face] * 0.2, a.py + 0.15, a.pz + Dir.Z[a.face] * 0.2);
        else {
            // Solto da mão, sobe para a frente e estoura onde dá para ver.
            r.posicionar(j.x + Math.sin(g) * 0.8, j.olhos(), j.z - Math.cos(g) * 0.8);
            r.vx = Math.sin(g) * 0.42;
            r.vz = -Math.cos(g) * 0.42;
        }
        j.mundo.entrar(r);
        return true;
    }

    private static boolean berrar(Jogador j) {
        Mundo m = j.mundo;
        m.eventos.som("berrante", j.x, j.y + 1.5, j.z, 3f, 1f);
        int n = 0;
        for (Entidade e : m.entidades) {
            if (!(e instanceof Guara g) || !g.manso || g.sentado || !g.vivo()) continue;
            g.irAoDono(j);
            n++;
        }
        m.eventos.aviso(n == 0 ? "O berrante ecoa pelos campos." : n == 1 ? "Seu guará atendeu ao chamado." : "Seus " + n + " guarás atenderam ao chamado.");
        j.esperar(40);
        return true;
    }

    private static boolean chamar(Jogador j, Mira a, String tipo) {
        if (a.tipo != Mira.BLOCO) return false;
        Criatura c = Fabrica.criar(tipo, j.mundo);
        c.posicionar(a.x + Dir.X[a.face] + 0.5, a.y + Dir.Y[a.face] + (tipo.equals("boitata") ? 2 : 0), a.z + Dir.Z[a.face] + 0.5);
        c.giro = c.giroAntes = j.giro + 180;
        j.mundo.entrar(c);
        j.gastarNaMao(1);
        j.mundo.eventos.som("apito", j.x, j.y + 1.5, j.z, 0.8f, 1f);
        return true;
    }

    static void atirar(Jogador j, int ticks) {
        float t = Math.min(1, ticks / 20f), forca = (t * t + t * 2) / 3;
        if (forca < 0.12f) return;
        if (!j.criativo && j.inv.tirar(Itens.FLECHA, 1) == 0) return;
        Flecha f = new Flecha(j.mundo);
        f.dano = 2 + forca * 7 + (forca >= 1 ? 1 : 0);
        f.recuperavel = !j.criativo;
        f.lancar(j, j.miraGiro(), j.miraInclina(), forca * 2.7, 0.006);
        j.mundo.entrar(f);
        j.gastarFerramenta(1);
        j.golpe = 0;
        j.mundo.eventos.som("arco_solta", j.x, j.y + 1.4, j.z, 1f, 0.8f + forca * 0.4f);
    }
}
