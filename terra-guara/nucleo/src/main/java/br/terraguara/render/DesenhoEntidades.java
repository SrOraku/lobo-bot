package br.terraguara.render;

import static br.terraguara.render.Bichos.CABECA;
import static br.terraguara.render.Bichos.CORPO;
import static br.terraguara.render.Bichos.P1;
import static br.terraguara.render.Bichos.P2;
import static br.terraguara.render.Bichos.P3;
import static br.terraguara.render.Bichos.P4;
import static br.terraguara.render.Bichos.limitar;
import static br.terraguara.render.Bichos.seno;

import br.terraguara.bloco.Blocos;
import br.terraguara.entidade.Arara;
import br.terraguara.entidade.BarrilAceso;
import br.terraguara.entidade.BlocoCaindo;
import br.terraguara.entidade.Boia;
import br.terraguara.entidade.Boitata;
import br.terraguara.entidade.Brasa;
import br.terraguara.entidade.Bufo;
import br.terraguara.entidade.Canoa;
import br.terraguara.entidade.Capivara;
import br.terraguara.entidade.CorpoSeco;
import br.terraguara.entidade.Criatura;
import br.terraguara.entidade.Ema;
import br.terraguara.entidade.Entidade;
import br.terraguara.entidade.Flecha;
import br.terraguara.entidade.Guara;
import br.terraguara.entidade.ItemSolto;
import br.terraguara.entidade.Jogador;
import br.terraguara.entidade.Mapinguari;
import br.terraguara.entidade.Marimbondo;
import br.terraguara.entidade.Mascate;
import br.terraguara.entidade.Rocha;
import br.terraguara.entidade.Rojao;
import br.terraguara.entidade.Tambaqui;
import br.terraguara.entidade.Vivo;
import br.terraguara.item.Item;
import br.terraguara.item.Pilha;
import br.terraguara.mundo.Mundo;
import br.terraguara.util.Mat;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Supplier;

/** Desenha e anima tudo que se move. */
final class DesenhoEntidades {
    private final Renderizador r;
    private final Map<String, Modelo> modelos = new HashMap<>();
    private final float[] corpo = Mat.nova(), tmp = Mat.nova(), mao = Mat.nova();
    private float ceu, fogo, t, parcial;
    private Mundo mundo;
    private Camera cam;
    private double ex, ey, ez;

    DesenhoEntidades(Renderizador r) {
        this.r = r;
    }

    void esquecer() {
        for (Modelo m : modelos.values()) m.esquecer();
    }

    Modelo modelo(String nome, Supplier<Modelo> fazer) {
        Modelo m = modelos.get(nome);
        if (m == null) modelos.put(nome, m = fazer.get());
        return m;
    }

    private float entre(float a, float b) {
        return a + (b - a) * parcial;
    }

    private float angulo(float a, float b) {
        return a + Mat.anguloCurto(b - a) * parcial;
    }

    /** Luz do mundo num ponto, suavizada entre os blocos vizinhos. */
    static void luzEm(Mundo m, double x, double y, double z, float[] saida) {
        double fx = x - 0.5, fy = y - 0.5, fz = z - 0.5;
        int x0 = Mat.piso(fx), y0 = Mat.piso(fy), z0 = Mat.piso(fz);
        float tx = (float) (fx - x0), ty = (float) (fy - y0), tz = (float) (fz - z0), a = 0, b = 0, s = 0;
        for (int k = 0; k < 8; k++) {
            int bx = x0 + (k & 1), by = y0 + (k >> 1 & 1), bz = z0 + (k >> 2);
            if (Blocos.OPACO[m.id(bx, by, bz)]) continue;
            float p = ((k & 1) == 0 ? 1 - tx : tx) * ((k >> 1 & 1) == 0 ? 1 - ty : ty) * ((k >> 2) == 0 ? 1 - tz : tz) + 0.001f;
            a += m.luzCeu(bx, by, bz) * p;
            b += m.luzBloco(bx, by, bz) * p;
            s += p;
        }
        saida[0] = s == 0 ? 0 : a / s / 15;
        saida[1] = s == 0 ? 0 : b / s / 15;
    }

    private final float[] luz = new float[2];

    void desenhar(Mundo m, Camera c, float parcial, float tempo, double alcance, boolean verJogador) {
        mundo = m;
        cam = c;
        this.parcial = parcial;
        t = tempo;
        for (int i = 0; i < m.entidades.size(); i++) {
            Entidade e = m.entidades.get(i);
            if (e.removida || e == m.jogador && !verJogador) continue;
            ex = e.xAntes + (e.x - e.xAntes) * parcial;
            ey = e.yAntes + (e.y - e.yAntes) * parcial;
            ez = e.zAntes + (e.z - e.zAntes) * parcial;
            if (e.montaria != null) {
                Entidade b = e.montaria;
                ex = b.xAntes + (b.x - b.xAntes) * parcial;
                ey = b.yAntes + (b.y - b.yAntes) * parcial + b.assento();
                ez = b.zAntes + (b.z - b.zAntes) * parcial;
            }
            double d = Math.hypot(ex - c.x, ez - c.z), l = Math.max(e.largura, 1.2) + (e instanceof Boitata ? 8 : 0);
            if (d > Math.min(alcance, e instanceof ItemSolto ? 40 : 90)) continue;
            if (!c.enxerga(ex - l, ey - 0.6 - (e instanceof Boitata ? 4 : 0), ez - l, ex + l, ey + e.altura + 0.9 + (e instanceof Boitata ? 4 : 0), ez + l)) continue;
            luzEm(m, ex, ey + Math.min(0.9, e.altura * 0.6), ez, luz);
            ceu = luz[0];
            fogo = e.fogo > 0 ? 1 : luz[1];
            uma(e);
            if (r.sombraRedonda && !(e instanceof BlocoCaindo) && !(e instanceof Flecha)) r.lote.sombra(m, c, ex, ey, ez, Math.max(0.2f, e.largura * 0.62f) * (e instanceof Criatura k ? k.escala() : 1));
        }
    }

    /** O que precisa aparecer por cima da água. */
    void depoisDaAgua(boolean verJogador) {
        if (mundo.jogador != null && mundo.jogador.boia != null && !mundo.jogador.boia.removida) linha(mundo.jogador.boia, verJogador);
    }

    private void base(float giro, float escala) {
        Mat.identidade(corpo);
        Mat.transladar(corpo, (float) (ex - cam.x), (float) (ey - cam.y), (float) (ez - cam.z));
        Mat.girarY(corpo, (float) -Math.toRadians(giro));
        if (escala != 1) Mat.escalar(corpo, escala, escala, escala);
    }

    private void pintar(Modelo m, float sr, float sg, float sb, float sa, float some) {
        m.articular(corpo);
        soltar(m, sr, sg, sb, sa, some);
    }

    private void soltar(Modelo m, float sr, float sg, float sb, float sa, float some) {
        r.gl.activeTexture(0);
        r.gl.bindTexture(Gl.TEXTURE_2D_ARRAY, r.pilhas.coisas);
        Programa p = r.modelo.usar();
        p.f("uLuzAqui", ceu, fogo);
        p.f("uSobre", sr, sg, sb, sa);
        p.f("uSome", some);
        m.desenhar(r.gl, p, r.indices);
    }

    private void uma(Entidade e) {
        if (e instanceof Vivo v) {
            vivo(v);
        } else if (e instanceof ItemSolto i) {
            item(i);
        } else if (e instanceof BlocoCaindo b) {
            Mat.identidade(corpo);
            Mat.transladar(corpo, (float) (ex - cam.x - 0.5), (float) (ey - cam.y), (float) (ez - cam.z - 0.5));
            r.itens.desenharBloco(r, b.estado, corpo, ceu, fogo, 0, 0, 0, 0);
        } else if (e instanceof BarrilAceso b) {
            float f = b.pavio - parcial, inc = f < 12 ? (12 - f) / 12 * 0.18f : 0;
            Mat.identidade(corpo);
            Mat.transladar(corpo, (float) (ex - cam.x), (float) (ey - cam.y), (float) (ez - cam.z));
            Mat.escalar(corpo, 1 + inc, 1 + inc, 1 + inc);
            Mat.transladar(corpo, -0.5f, 0, -0.5f);
            r.itens.desenharBloco(r, Blocos.BARRIL_POLVORA, corpo, ceu, fogo, 1, 1, 1, (int) (f / 5) % 2 == 0 ? 0.6f : 0);
        } else if (e instanceof Canoa c) {
            Modelo m = modelo("canoa", Bichos::canoa).descansar();
            float rem = entre(c.remadaAntes, c.remada);
            m.rz[0] = seno(t * 1.4f) * 1.6f + (c.balanco > 0 ? seno(c.balanco * 1.3f) * c.balanco * 0.8f : 0);
            m.rx[0] = seno(t * 1.1f + 1) * 1.3f;
            m.pose(1, 0, seno(rem) * 32, 16 + (float) Math.cos(rem) * 14);
            m.pose(2, 0, -seno(rem) * 32, -16 - (float) Math.cos(rem) * 14);
            base(angulo(c.giroAntes, c.giro), 1);
            pintar(m, 0, 0, 0, 0, 0);
        } else {
            String n = e instanceof Flecha ? "flecha" : e instanceof Rocha ? "rocha" : e instanceof Brasa ? "brasa" : e instanceof Boia ? "boia" : "rojao";
            Modelo m = modelo(n, switch (n) {
                case "flecha" -> Bichos::flecha;
                case "rocha" -> Bichos::rocha;
                case "brasa" -> Bichos::brasa;
                case "boia" -> Bichos::boia;
                default -> Bichos::rojao;
            }).descansar();
            float giro = angulo(e.giroAntes, e.giro), incl = entre(e.inclinaAntes, e.inclina);
            if (e instanceof Flecha f) {
                m.rx[0] = -incl;
                if (f.tremor > 0) m.rz[0] = seno((f.tremor - parcial) * 3) * f.tremor;
            } else if (e instanceof Rocha) {
                m.rx[0] = -(e.idade + parcial) * 14;
            } else if (e instanceof Brasa) {
                m.pose(0, (e.idade + parcial) * 17, (e.idade + parcial) * 23, 0);
                m.pose(1, (e.idade + parcial) * 31, 0, (e.idade + parcial) * 11);
            } else if (e instanceof Boia b) {
                giro = 0;
                m.dy[0] = seno(t * 3) * 0.5f - (b.fisgada > 0 ? 3 : 0);
            } else if (e instanceof Rojao) {
                m.ry[0] = (e.idade + parcial) * 30;
            }
            base(giro, 1);
            pintar(m, 0, 0, 0, 0, 0);
        }
    }

    /** Linha de pesca, da ponta da vara até a boia, com uma barriga. */
    private void linha(Boia b, boolean verJogador) {
        if (!verJogador) r.mao.pontaDaVara(cam, ponta);
        ex = b.xAntes + (b.x - b.xAntes) * parcial;
        ey = b.yAntes + (b.y - b.yAntes) * parcial;
        ez = b.zAntes + (b.z - b.zAntes) * parcial;
        luzEm(mundo, ex, ey + 0.3, ez, luz);
        ceu = luz[0];
        fogo = luz[1];
        double sx = cam.x + ponta[0], sy = cam.y + ponta[1], sz = cam.z + ponta[2], ax = sx, ay = sy, az = sz;
        for (int k = 1; k <= 16; k++) {
            double q = k / 16.0, bx = sx + (ex - sx) * q, by = sy + (ey + 0.3 - sy) * (q * 0.5 + q * q * 0.5), bz = sz + (ez - sz) * q;
            // Sempre com a mesma grossura na tela, de perto ou de longe.
            double mx = (ax + bx) / 2 - cam.x, my = (ay + by) / 2 - cam.y, mz = (az + bz) / 2 - cam.z;
            r.lote.fita(cam, ax, ay, az, bx, by, bz, (float) Math.sqrt(mx * mx + my * my + mz * mz) * 0.0012f, 0xE6E0D0, 0.85f, ceu, fogo, false);
            ax = bx;
            ay = by;
            az = bz;
        }
    }

    private void item(ItemSolto i) {
        float idade = i.idade + parcial;
        boolean chapa = Itens3D.ehChapa(i.pilha.item);
        float tam = chapa ? 0.46f : 0.27f, sobe = 0.22f + seno(idade * 0.09f) * 0.045f;
        int n = i.pilha.qtd > 24 ? 3 : i.pilha.qtd > 1 ? 2 : 1;
        for (int k = 0; k < n; k++) {
            Mat.identidade(corpo);
            Mat.transladar(corpo, (float) (ex - cam.x), (float) (ey - cam.y + sobe), (float) (ez - cam.z));
            Mat.girarY(corpo, idade * 0.045f);
            Mat.transladar(corpo, k * 0.06f - (n - 1) * 0.03f, k * 0.05f, k * (chapa ? 0.05f : 0.07f));
            Mat.escalar(corpo, tam, tam, tam);
            r.itens.desenhar(r, i.pilha.item, corpo, ceu, fogo);
        }
    }

    private void vivo(Vivo v) {
        float fase = entre(v.passadaAntes, v.passada), forca = entre(v.ritmoAntes, v.ritmo), giroCorpo = angulo(v.giroCorpoAntes, v.giroCorpo);
        float cabGiro = limitar(Mat.anguloCurto(angulo(v.giroAntes, v.giro) - giroCorpo), 70), cabIncl = limitar(entre(v.inclinaAntes, v.inclina), 80);
        float golpe = v.golpe > 0 ? entre(v.golpeAntes, v.golpe) : 0, bate = seno(golpe * 3.14159f);
        float sr = 0.85f, sg = 0.12f, sb = 0.08f, sa = v.dor > 0 || v.morrendo > 0 ? 0.42f : 0, some = 0;
        float escala = v instanceof Criatura c ? c.escala() : 1;
        Modelo m;
        if (v instanceof Capivara c) {
            m = modelo("capivara", Bichos::capivara).descansar();
            Bichos.andarQuatro(m, fase, forca, 48);
            m.pose(CABECA, -cabIncl * 0.6f, -cabGiro * 0.7f, 0);
            m.es[6] = c.selada ? 1 : 0;
            m.es[7] = c.descansando > 0 && c.idade % 1200 > 400 ? 1 : 0;
            if (c.descansando > 0) {
                m.dy[CORPO] = -4.3f;
                m.rx[P1] = m.rx[P2] = 78;
                m.rx[P3] = m.rx[P4] = 74;
                m.rx[CABECA] = 4 + seno(t * 1.2f) * 2;
            } else {
                m.dy[CORPO] = Math.abs(seno(fase)) * forca * 0.6f;
                m.rx[CORPO] = c.noChao ? 0 : limitar((float) -c.vy * 40, 20);
            }
            m.rz[CABECA] = seno(t * 0.7f) * 1.5f;
        } else if (v instanceof Ema c) {
            m = modelo("ema", Bichos::ema).descansar();
            Bichos.andarDuas(m, 2, 3, fase, forca, 52);
            float b = c.bicando > 0 ? Math.min(1, Math.min(c.bicando, 40 - c.bicando) / 8f) : 0;
            m.pose(1, b * -118 + (1 - b) * (-cabIncl * 0.4f + seno(fase * 2) * forca * 7), -cabGiro * 0.8f * (1 - b), 0);
            if (b > 0.9f) m.rx[1] += seno(t * 14) * 7;
            m.rz[4] = -forca * 24;
            m.rz[5] = forca * 24;
            m.dy[CORPO] = Math.abs(seno(fase)) * forca;
            m.rx[CORPO] = -forca * 6;
        } else if (v instanceof Guara c) {
            m = modelo("guara", Bichos::guara).descansar();
            Bichos.andarQuatro(m, fase, forca, 46);
            float uivo = c.uivando > 0 ? Math.min(1, Math.min(c.uivando, 50 - c.uivando) / 8f) : 0;
            if (c.sentado) {
                m.dy[CORPO] = -3.2f;
                m.rx[CORPO] = 30;
                m.rx[P1] = m.rx[P2] = -30;
                m.dy[P1] = m.dy[P2] = 0.4f;
                m.rx[P3] = m.rx[P4] = 58;
                m.dy[P3] = m.dy[P4] = -1.2f;
                m.rx[6] = -30;
            }
            m.pose(CABECA, -cabIncl * 0.7f - (c.sentado ? 30 : 0) + uivo * 48, -cabGiro * 0.8f, 0);
            m.rx[6] += 24 + forca * 26;
            m.rz[6] = seno(t * (c.manso ? 11 : 3)) * (c.manso ? 20 : 7);
            float orelha = seno(t * 0.9f + 2) > 0.96f ? 18 : 0;
            m.rz[7] = 9 + orelha;
            m.rz[8] = -9;
        } else if (v instanceof Arara c) {
            m = modelo("arara" + c.plumagem, () -> Bichos.arara(c.plumagem)).descansar();
            if (c.pousada || c.montaria != null) {
                m.rz[2] = 84;
                m.rz[4] = -84;
                m.rz[3] = 8;
                m.rz[5] = -8;
                m.rx[CORPO] = -14;
                m.pose(CABECA, 10 - cabIncl * 0.5f, -cabGiro + (seno(t * 0.8f) > 0.7f ? 40 : 0), seno(t * 2.2f) > 0.8f ? 16 : 0);
                m.rx[6] = 10;
            } else {
                float a = entre(c.asaAntes, c.asa);
                m.rx[CORPO] = -68;
                m.rx[CABECA] = 60;
                m.rx[6] = -10;
                m.es[7] = 0;
                m.rx[2] = m.rx[4] = 66;
                m.rz[2] = seno(a) * -46;
                m.rz[4] = seno(a) * 46;
                m.rz[3] = seno(a - 0.9f) * -32;
                m.rz[5] = seno(a - 0.9f) * 32;
            }
        } else if (v instanceof Tambaqui c) {
            m = modelo("tambaqui", Bichos::tambaqui).descansar();
            float q = c.naAgua ? t * 9 + c.idade * 0.01f : t * 26;
            m.ry[1] = seno(q) * (18 + forca * 24);
            m.ry[CORPO] = seno(q + 1.6f) * (4 + forca * 7);
            m.rz[2] = -24 + seno(q) * 12;
            m.rz[3] = 24 - seno(q) * 12;
            if (!c.naAgua) m.rz[CORPO] = 90;
            else m.rx[CORPO] = limitar((float) c.vy * 220, 35);
        } else if (v instanceof Mascate c) {
            m = modelo("mascate" + c.traje(), () -> Bichos.mascate(c.traje())).descansar();
            Bichos.andarDuas(m, P3, P4, fase, forca, 44);
            Bichos.andarDuas(m, P2, P1, fase, forca, 30);
            m.rx[P1] += 16;
            m.rx[P2] += 16;
            m.pose(CABECA, -cabIncl, -cabGiro, 0);
            m.rx[CORPO] = -7;
            m.rx[P3] += 7;
            m.rx[P4] += 7;
            m.rz[6] = seno(fase) * forca * 4;
        } else if (v instanceof CorpoSeco c) {
            m = modelo("corpo_seco", Bichos::corpoSeco).descansar();
            Bichos.andarDuas(m, P3, P4, fase, forca, 40);
            m.rx[P1] = (c.alvo != null ? 86 : 14) + seno(t * 2.1f) * 5 + bate * 34;
            m.rx[P2] = (c.alvo != null ? 78 : 10) - seno(t * 2.1f) * 5 + bate * 34;
            m.rz[P1] = -5;
            m.rz[P2] = 5;
            m.pose(CABECA, -cabIncl + 7, -cabGiro, seno(t * 1.3f) * 9);
            m.rx[CORPO] = -9;
            m.rx[P3] += 9;
            m.rx[P4] += 9;
        } else if (v instanceof Boitata b) {
            boitata(b, giroCorpo, cabIncl, sa, some);
            return;
        } else if (v instanceof Bufo c) {
            m = modelo("bufo", Bichos::bufo).descansar();
            float inc = c.inchado(parcial);
            m.es[CORPO] = 1 + inc * 0.5f + (inc > 0 ? seno(t * 45) * 0.025f * inc : 0);
            m.dy[CORPO] = inc * 2;
            m.es[6] = 0.75f + inc * 0.75f + Math.max(0, seno(t * 3.4f)) * 0.2f;
            if (!c.noChao && !c.naAgua) {
                m.rx[P3] = m.rx[P4] = -62;
                m.rx[P1] = m.rx[P2] = 40;
                m.rx[CORPO] = limitar((float) c.vy * 60, 26);
            } else {
                Bichos.andarQuatro(m, fase, forca, 30);
            }
            m.rx[1] = -cabIncl * 0.15f;
            if (inc > 0 && (int) (inc * 14) % 2 == 1) {
                sr = sg = sb = 1;
                sa = 0.55f;
            }
        } else if (v instanceof Marimbondo c) {
            m = modelo("marimbondo", Bichos::marimbondo).descansar();
            float a = t * 70 + c.idade;
            m.rz[3] = -18 + seno(a) * 42;
            m.rz[4] = 18 - seno(a) * 42;
            m.dy[CORPO] = seno(t * 6 + c.idade * 0.02f) * 0.9f;
            m.rx[CORPO] = -10 - forca * 14;
            m.rx[2] = c.alvo != null ? 48 : 22 + seno(t * 3) * 6;
            m.pose(CABECA, -cabIncl * 0.5f, -cabGiro * 0.6f, 0);
            m.rx[5] = 20;
        } else if (v instanceof Mapinguari c) {
            m = modelo("mapinguari", Bichos::mapinguari).descansar();
            mapinguari(m, c, fase, forca, cabGiro, cabIncl);
            if (c.furioso() && sa == 0) {
                sr = 1;
                sg = 0.2f;
                sb = 0.05f;
                sa = 0.10f + 0.08f * seno(t * 9);
            }
        } else if (v instanceof Jogador j) {
            jogador(j, giroCorpo, fase, forca, cabGiro, cabIncl, golpe, sr, sg, sb, sa);
            return;
        } else {
            return;
        }
        if (v instanceof Criatura c && c.filhote > 0) {
            // Filhotes têm a cabeça proporcionalmente maior.
            m.es[CABECA] = 1.35f;
        }
        base(giroCorpo, escala);
        if (v.morrendo > 0) cair(v);
        pintar(m, sr, sg, sb, sa, some);
    }

    private void cair(Vivo v) {
        float q = Math.min(1, (v.morrendo + parcial) / 13f);
        Mat.girarZ(corpo, (float) Math.toRadians(90 * q * (2 - q)));
    }

    private void mapinguari(Modelo m, Mapinguari c, float fase, float forca, float cabGiro, float cabIncl) {
        float q = c.tempoAcao + parcial, resp = seno(t * 1.6f);
        Bichos.andarDuas(m, P3, P4, fase * 0.45f, forca, 38);
        Bichos.andarDuas(m, P2, P1, fase * 0.45f, forca, 30);
        m.rx[CORPO] = -8 + resp * 1.5f;
        m.rx[P1] += 10 + resp * 3;
        m.rx[P2] += 10 + resp * 3;
        m.rz[P1] = -7;
        m.rz[P2] = 7;
        m.pose(CABECA, -cabIncl * 0.6f + 6, -cabGiro * 0.7f, 0);
        switch (c.acao) {
            case Mapinguari.INVESTIR -> {
                float b = Math.min(1, q / 12);
                m.rx[CORPO] = -8 - 34 * b;
                m.rx[P3] += 34 * b;
                m.rx[P4] += 34 * b;
                m.rx[CABECA] += 30 * b;
                if (q < 22) m.dx[CORPO] = seno(q * 2.2f) * 0.8f;
                m.rx[P1] += 40 * b;
                m.rx[P2] += 40 * b;
            }
            case Mapinguari.PISAR -> {
                float b = q < 12 ? q / 12 : c.noChao ? 0 : 1;
                m.rx[P1] = m.rx[P2] = 168 * b;
                m.rx[CORPO] = -8 + 14 * b;
            }
            case Mapinguari.ARREMESSAR -> {
                float ciclo = q < 16 ? q / 16 : 1 - (q - 16) % 10 / 10f;
                m.rx[P2] = 40 + 130 * Math.max(0, ciclo);
                m.rx[CORPO] = -8 + 10 * ciclo;
            }
            case Mapinguari.RUGIR -> {
                float b = Math.min(1, Math.min(q / 8, (42 - q) / 8));
                b = Math.max(0, b);
                m.rx[CABECA] = 34 * b;
                m.rz[P1] = -7 - 52 * b;
                m.rz[P2] = 7 + 52 * b;
                m.rx[CORPO] = -8 + 16 * b;
                m.dx[CABECA] = seno(t * 60) * 0.4f * b;
            }
            default -> { }
        }
    }

    private void boitata(Boitata b, float giro, float incl, float sa, float some) {
        Modelo cab = modelo("boitata_cabeca", Bichos::boitataCabeca).descansar();
        cab.rx[1] = 12 + Math.max(0, seno(t * 5)) * (b.alvo != null ? 26 : 8);
        for (int i = 2; i < cab.pecas; i++) {
            cab.pose(i, seno(t * 13 + i * 1.7f) * 14 + 18, 0, seno(t * 11 + i) * 9);
            cab.es[i] = 0.9f + seno(t * 17 + i * 2.3f) * 0.18f;
        }
        cab.rx[0] = -incl;
        base(giro, 1);
        if (b.morrendo > 0) some = Math.min(1, (b.morrendo + parcial) / 20);
        pintar(cab, 1, 1, 1, sa, some);
        r.ambiente.luzMovel(ex - cam.x, ey - cam.y + 0.4, ez - cam.z, 13);
        Modelo gomo = modelo("boitata_gomo", Bichos::boitataGomo);
        double px = ex, py = ey, pz = ez;
        for (int k = 1; k <= Boitata.GOMOS; k++) {
            int a = Math.min(k * Boitata.PASSO, b.rastro.length / 3 - 2) * 3;
            double x = b.rastro[a + 3] + (b.rastro[a] - b.rastro[a + 3]) * parcial, y = b.rastro[a + 4] + (b.rastro[a + 1] - b.rastro[a + 4]) * parcial, z = b.rastro[a + 5] + (b.rastro[a + 2] - b.rastro[a + 5]) * parcial;
            double dx = px - x, dy = py - y, dz = pz - z, h = Math.sqrt(dx * dx + dz * dz);
            if (h + Math.abs(dy) < 0.02) continue;
            gomo.descansar();
            gomo.rx[0] = (float) Math.toDegrees(Math.atan2(dy, h));
            gomo.rz[0] = seno(t * 4 + k * 0.7f) * 12;
            ex = x;
            ey = y + seno(t * 5 - k * 0.6f) * 0.06;
            ez = z;
            base((float) Math.toDegrees(Math.atan2(dx, -dz)), 1.04f - k * 0.052f);
            pintar(gomo, 1, 1, 1, sa, some);
            px = x;
            py = y;
            pz = z;
        }
    }

    // ------------------------------------------------------------------ jogador

    private void jogador(Jogador j, float giro, float fase, float forca, float cabGiro, float cabIncl, float golpe, float sr, float sg, float sb, float sa) {
        Modelo m = modelo("jogador", Bichos::jogador);
        posar(m, j, fase, forca, cabGiro, cabIncl, golpe);
        base(j.montaria instanceof Canoa || j.montaria instanceof Capivara ? angulo(j.montaria.giroAntes, j.montaria.giro) : giro, 0.94f);
        if (j.dormindo > 0) {
            Mat.identidade(corpo);
            Mat.transladar(corpo, (float) (ex - cam.x), (float) (ey - cam.y + 0.25), (float) (ez - cam.z));
            Mat.girarY(corpo, (float) -Math.toRadians(giro));
            Mat.girarX(corpo, (float) Math.toRadians(90));
            Mat.transladar(corpo, 0, -0.9f, 0);
            Mat.escalar(corpo, 0.94f, 0.94f, 0.94f);
        }
        if (j.morrendo > 0) cair(j);
        pintar(m, sr, sg, sb, sa, 0);
        Pilha p = j.naMao();
        if (p != null && j.dormindo == 0) {
            m.copiarPeca(P2, mao);
            naMao(p.item, j);
        }
    }

    /** Pose do boneco do jogador, também usada no retrato da mochila. */
    void posar(Modelo m, Jogador j, float fase, float forca, float cabGiro, float cabIncl, float golpe) {
        m.descansar();
        m.es[6] = m.es[7] = j.planando ? 1 : 0;
        m.pose(CABECA, -cabIncl, -cabGiro, 0);
        Bichos.andarDuas(m, P3, P4, fase, forca, 50);
        Bichos.andarDuas(m, P2, P1, fase, forca, 40);
        m.rz[P1] = -4 + seno(t * 1.8f) * 1.2f;
        m.rz[P2] = 4 - seno(t * 1.8f) * 1.2f;
        if (j.naMao() != null) m.rx[P2] += 14;
        if (j.montaria != null) {
            m.rx[P3] = m.rx[P4] = 80;
            m.ry[P3] = 16;
            m.ry[P4] = -16;
            m.dy[CORPO] = -9.5f;
            m.rx[P1] = m.rx[P2] = 38;
        } else if (j.planando) {
            m.rx[CORPO] = -76 - cabIncl * 0.4f;
            m.rx[CABECA] = 52;
            m.rx[P3] = m.rx[P4] = -4;
            m.rx[P1] = m.rx[P2] = 0;
            m.rz[P1] = -70;
            m.rz[P2] = 70;
            m.rx[6] = m.rx[7] = 80;
            m.rz[6] = seno(t * 2.2f) * 5;
            m.rz[7] = -seno(t * 2.2f) * 5;
        } else if (j.agachado) {
            m.rx[CORPO] = -24;
            m.dy[CORPO] = -2;
            m.rx[P3] += 24;
            m.rx[P4] += 24;
            m.dz[P3] = m.dz[P4] = 1;
            m.rx[CABECA] += 20;
        } else if (j.naAgua && !j.noChao) {
            m.rx[CORPO] = -forca * 60;
            m.rx[CABECA] += forca * 50;
            m.rx[P1] = 90 + seno(t * 5) * 80 * forca;
            m.rx[P2] = 90 - seno(t * 5) * 80 * forca;
        }
        if (j.usando > 0 && j.emUso != null) {
            if (j.emUso.chave.equals("arco")) {
                m.rx[P1] = m.rx[P2] = 88 - cabIncl;
                m.ry[P2] = -cabGiro + 4;
                m.ry[P1] = -cabGiro - 32;
            } else {
                m.rx[P2] = 74 + seno(t * 22) * 6;
                m.ry[P2] = 26;
            }
        } else if (golpe > 0) {
            float s = seno((float) Math.sqrt(golpe) * 3.14159f);
            m.rx[P2] = 20 + s * 92;
            m.ry[P2] = s * 26;
            m.ry[CORPO] = s * 9;
        }
    }

    /** Ponta da vara no desenho do item, que vai de -0,5 a 0,5. */
    static final float PONTA_X = 0.25f, PONTA_Y = 0.375f;
    private final float[] ponta = new float[3];

    /** Prende o item na mão direita, na matriz guardada em {@code mao}. */
    private void naMao(Item item, Jogador j) {
        Mat.copiar(tmp, mao);
        Mat.transladar(tmp, 0, -9.6f / 16, 0);
        if (Itens3D.ehChapa(item)) {
            Mat.girarY(tmp, (float) Math.toRadians(90));
            Mat.transladar(tmp, 0.30f, 0.16f, 0);
            Mat.girarZ(tmp, (float) Math.toRadians(-6));
            Mat.escalar(tmp, 0.78f, 0.78f, 0.78f);
        } else {
            Mat.transladar(tmp, 0, -0.06f, -0.2f);
            Mat.girarX(tmp, (float) Math.toRadians(12));
            Mat.girarY(tmp, (float) Math.toRadians(45));
            Mat.escalar(tmp, 0.34f, 0.34f, 0.34f);
        }
        r.itens.desenharNaMao(r, item, tmp, ceu, fogo);
        for (int i = 0; i < 3; i++) ponta[i] = tmp[i] * PONTA_X + tmp[4 + i] * PONTA_Y + tmp[12 + i];
    }

    /** Retrato do jogador numa matriz qualquer, para a mochila. */
    void retrato(Jogador j, float[] matriz, float tempo, float olharGiro, float olharIncl) {
        t = tempo;
        parcial = 1;
        ceu = 1;
        fogo = 0;
        Modelo m = modelo("jogador", Bichos::jogador);
        posar(m, j, 0, 0, olharGiro, olharIncl, 0);
        if (j.montaria != null || j.planando) {
            m.descansar();
            m.es[6] = m.es[7] = 0;
        }
        Mat.copiar(corpo, matriz);
        pintar(m, 0, 0, 0, 0, 0);
        if (j.naMao() != null) {
            m.copiarPeca(P2, mao);
            naMao(j.naMao().item, j);
        }
    }
}
