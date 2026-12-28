package br.terraguara.render;

import br.terraguara.entidade.Jogador;
import br.terraguara.item.Item;
import br.terraguara.item.Pilha;
import br.terraguara.util.Mat;

/** O que o jogador vê de si mesmo em primeira pessoa: o braço ou o item, com os gestos de andar, bater, comer e puxar o arco. */
final class Mao {
    private final float[] vp = Mat.nova(), volta = Mat.nova(), local = Mat.nova(), junta = Mat.nova();
    private Item mostrado;
    private float subida, atrasoGiro, atrasoIncl;
    private final float[] luz = new float[2];
    /** Ponta da vara de pescar, em relação aos olhos: direita, cima e trás. */
    private final float[] ponta = {0.5f, 0, -0.9f};

    void desenhar(Renderizador r, Jogador j, Camera cam, float proporcao, float parcial, float dt) {
        Pilha p = j.naMao();
        Item item = p == null ? null : p.item;
        if (item != mostrado) {
            subida -= dt * 6;
            if (subida <= 0) {
                subida = 0;
                mostrado = item;
            }
        } else {
            subida = Math.min(1, subida + dt * 6);
        }
        atrasoGiro += Mat.anguloCurto(cam.giro - atrasoGiro) * Math.min(1, dt * 11);
        atrasoIncl += (cam.inclina - atrasoIncl) * Math.min(1, dt * 11);
        if (j.usando > 0 && j.emUso != null && j.emUso.chave.equals("asa_arara")) return;

        DesenhoEntidades.luzEm(j.mundo, cam.x, cam.y, cam.z, luz);
        float ceu = luz[0], fogo = j.fogo > 0 ? 1 : luz[1];
        // O braço é desenhado no espaço do mundo, para receber a mesma luz que o resto.
        float campo = 58;
        Mat.perspectiva(vp, campo, proporcao, 0.03f, 12);
        Mat.multiplicar(junta, vp, cam.vista);
        for (Programa s : new Programa[] {r.modelo, r.soltoSolido, r.soltoRecorte}) {
            s.usar();
            s.matriz("uVP", junta);
        }
        Mat.identidade(volta);
        for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) volta[a * 4 + b] = cam.vista[b * 4 + a];

        float fase = j.passadaAntes + (j.passada - j.passadaAntes) * parcial, forca = j.ritmoAntes + (j.ritmo - j.ritmoAntes) * parcial;
        if (!j.noChao || j.montaria != null) forca *= 0.2f;
        float golpe = j.golpe > 0 ? j.golpeAntes + (j.golpe - j.golpeAntes) * parcial : 0;
        float bate = (float) Math.sin(Math.sqrt(golpe) * Math.PI), gira = (float) Math.sin(golpe * golpe * Math.PI);
        float lado = proporcao < 1 ? 0.42f : 0.60f, baixa = (1 - subida) * 0.65f;
        float bx = (float) Math.sin(fase * 0.5f) * forca * 0.030f, by = -Math.abs((float) Math.cos(fase * 0.5f)) * forca * 0.034f;
        float sx = Mat.limitar(Mat.anguloCurto(atrasoGiro - cam.giro) * 0.0035f, -0.09f, 0.09f), sy = Mat.limitar((cam.inclina - atrasoIncl) * 0.0035f, -0.09f, 0.09f);

        Mat.identidade(local);
        Mat.transladar(local, bx + sx, by + sy - baixa, 0);
        if (mostrado == null) {
            Mat.transladar(local, lado * 0.98f - bate * 0.36f, -0.46f + bate * 0.22f, -0.78f - bate * 0.26f);
            Mat.girarY(local, (float) Math.toRadians(34 + bate * 26));
            Mat.girarX(local, (float) Math.toRadians(30 + gira * 24));
            Mat.girarZ(local, (float) Math.toRadians(-38 - gira * 24));
            Mat.escalar(local, 0.86f, 0.86f, 0.86f);
            Modelo b = r.entidades.modelo("braco", Bichos::braco).descansar();
            Mat.multiplicar(junta, volta, local);
            b.articular(junta);
            r.gl.activeTexture(0);
            r.gl.bindTexture(Gl.TEXTURE_2D_ARRAY, r.pilhas.coisas);
            Programa s = r.modelo.usar();
            s.f("uLuzAqui", ceu, fogo);
            s.f("uSobre", 0, 0, 0, 0);
            s.f("uSome", 0);
            b.desenhar(r.gl, s, r.indices);
            return;
        }
        boolean chapa = Itens3D.ehChapa(mostrado);
        float usa = j.usando > 0 && j.emUso == mostrado ? Math.min(1, (j.usando + parcial) / 6f) : 0;
        boolean arco = mostrado.chave.equals("arco"), vara = mostrado.chave.equals("vara_pesca");
        if (usa > 0 && !arco) {
            // Leva à boca e mastiga.
            float m = (float) Math.abs(Math.sin((j.usando + parcial) * 0.8f)) * 0.035f;
            Mat.transladar(local, Mat.misturar(lado, 0.10f, usa), Mat.misturar(-0.40f, -0.24f, usa) - m, Mat.misturar(-0.80f, -0.52f, usa));
            Mat.girarY(local, (float) Math.toRadians(Mat.misturar(-82, -20, usa)));
            Mat.girarX(local, (float) Math.toRadians(20 * usa));
            Mat.girarZ(local, (float) Math.toRadians(Mat.misturar(20, 60, usa)));
        } else {
            Mat.transladar(local, lado - bate * 0.42f, (chapa ? -0.36f : -0.46f) + (float) Math.sin(Math.sqrt(golpe) * Math.PI * 2) * 0.17f, (chapa ? -0.80f : -0.86f) - (float) Math.sin(golpe * Math.PI) * 0.18f);
            if (chapa) {
                if (arco && usa > 0) {
                    float q = j.puxada(), tr = q > 0.9f ? (float) Math.sin(r.ambiente.tempo * 55) * 0.004f : 0;
                    Mat.transladar(local, -0.30f * usa + tr, 0.10f * usa + tr, 0.16f * q);
                }
                Mat.girarY(local, (float) Math.toRadians(-78 - bate * 18));
                Mat.girarZ(local, (float) Math.toRadians((vara ? 30 : 18) + bate * 74));
                Mat.girarX(local, (float) Math.toRadians(-gira * 16));
            } else {
                Mat.girarX(local, (float) Math.toRadians(8 - bate * 62));
                Mat.girarY(local, (float) Math.toRadians(44 - gira * 20));
            }
        }
        float tam = chapa ? 0.66f : 0.36f;
        Mat.escalar(local, tam, tam, tam);
        Mat.multiplicar(junta, volta, local);
        r.itens.desenharNaMao(r, mostrado, junta, ceu, fogo);
        if (vara) {
            // A mão usa outro campo de visão: corrige para o ponto cair no mesmo lugar da tela quando desenhado junto com o mundo.
            float k = (float) (Math.tan(Math.toRadians(cam.campo / 2)) / Math.tan(Math.toRadians(campo / 2)));
            for (int i = 0; i < 3; i++) ponta[i] = (local[i] * DesenhoEntidades.PONTA_X + local[4 + i] * DesenhoEntidades.PONTA_Y + local[12 + i]) * (i < 2 ? k : 1);
        }
    }

    /** Onde está a ponta da vara, em relação à câmera e nos eixos do mundo. */
    void pontaDaVara(Camera cam, float[] saida) {
        for (int i = 0; i < 3; i++) saida[i] = cam.direita[i] * ponta[0] + cam.cima[i] * ponta[1] - cam.frente[i] * ponta[2];
    }
}
