package br.terraguara.render;

import br.terraguara.util.Mat;

/** Os bonecos de todas as criaturas e do jogador. */
final class Bichos {
    // Peças que todo quadrúpede e bípede tem, sempre nos mesmos números.
    static final int CORPO = 0, CABECA = 1, P1 = 2, P2 = 3, P3 = 4, P4 = 5;

    private Bichos() {}

    private static void olhos(Modelo m, int peca, float x, float y, float z, float l, float a, int cor) {
        m.pele("liso").cor(0xF6F0E2).par(peca, x, y, z, l, a, l);
        m.cor(cor).par(peca, x + 0.12f, y, z - 0.12f, l * 0.72f, a * 0.8f, l);
    }

    static Modelo capivara() {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 8, 0);
        m.pele("pelo").cor(0xA06E40).fofa(corpo, -5.5f, -3.5f, -8, 11, 10, 17, 1.4f);
        m.cor(0x86592F).caixa(corpo, -4, 6.2f, -6, 8, 0.8f, 13).cor(0xB88454).caixa(corpo, -4, -3.9f, -5.5f, 8, 1, 12);
        int cab = m.peca(corpo, 0, 4, -7);
        m.cor(0x9A683A).fofa(cab, -3.5f, -3, -8, 7, 7, 9, 0.8f);
        m.cor(0x744B2A).fofa(cab, -3, -3.2f, -10, 6, 5.6f, 4, 0.7f).cor(0x3A241A).caixa(cab, -2, 0.8f, -10.3f, 4, 1.4f, 0.6f);
        m.cor(0x5A3A24).caixa(cab, -1.6f, -1.9f, -10.2f, 3.2f, 0.4f, 0.4f);
        m.cor(0x6B4526).par(cab, 2.0f, 3.6f, -1.6f, 1.8f, 1.8f, 1.2f);
        m.pele("liso").cor(0x18120E).par(cab, 3.05f, 1.6f, -5.4f, 0.7f, 1.3f, 1.6f).cor(0xF6F0E2).par(cab, 3.4f, 2.4f, -5.2f, 0.45f, 0.45f, 0.5f);
        for (int i = 0; i < 4; i++) {
            int p = m.peca(corpo, (i & 1) == 0 ? -3.4f : 3.4f, -3, i < 2 ? -5 : 6);
            m.pele("pelo").cor(0x7E5430).caixa(p, -1.6f, -5, -1.6f, 3.2f, 5.5f, 3.4f).cor(0x3E2A1C).caixa(p, -1.7f, -5, -2.1f, 3.4f, 1.2f, 4);
        }
        int sela = m.peca(corpo, 0, 6.6f, 0);
        m.pele("tecido").cor(0xC8402B).caixa(sela, -6, -0.2f, -4, 12, 0.6f, 8).cor(0xF2B632).caixa(sela, -6.1f, -4, -4, 0.7f, 4, 8).caixa(sela, 5.4f, -4, -4, 0.7f, 4, 8);
        m.pele("couro_liso").cor(0x8A4522).fofa(sela, -3.4f, 0.3f, -3.4f, 6.8f, 1.8f, 7, 0.5f).cor(0x6E3418).caixa(sela, -2.6f, 1.5f, 2.6f, 5.2f, 1.6f, 1.4f).caixa(sela, -1, 1.5f, -3.8f, 2, 1.8f, 1.2f);
        m.pele("liso").cor(0xC9CDD2).par(sela, 6, -5.2f, -0.8f, 0.5f, 1.6f, 1.6f);
        int fruta = m.peca(cab, 0, 4, -3.4f);
        m.pele("couro_liso").cor(0xE8A030).fofa(fruta, -1.7f, 0, -1.7f, 3.4f, 3.2f, 3.4f, 0.6f).pele("liso").cor(0x5E7A3A).caixa(fruta, -1, 3.1f, -1, 2, 0.4f, 2).caixa(fruta, -0.3f, 3.2f, -0.3f, 0.6f, 1.2f, 0.6f);
        return m;
    }

    static Modelo ema() {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 15, 0);
        m.pele("pena").cor(0x9A8E7E).fofa(corpo, -4.5f, -3, -6, 9, 8, 13, 1.6f).cor(0x6E6458).fofa(corpo, -4, -1.5f, 5, 8, 6, 4.5f, 1.2f).cor(0xD8CFBE).caixa(corpo, -3, -3.6f, -4, 6, 1, 9);
        int pesc = m.peca(corpo, 0, 3, -5.4f);
        m.pele("pelo").cor(0xA99C8A).caixa(pesc, -1.3f, -1, -1.6f, 2.6f, 11, 2.6f).cor(0x3A322A).caixa(pesc, -1.6f, -1.4f, -1.9f, 3.2f, 3, 3.2f);
        m.cor(0xA99C8A).fofa(pesc, -1.9f, 9, -3, 3.8f, 3.4f, 4.6f, 0.5f).cor(0x3A322A).caixa(pesc, -1.2f, 12, -2, 2.4f, 0.6f, 3);
        m.pele("liso").cor(0xC9A86A).caixa(pesc, -1.2f, 9.6f, -5.8f, 2.4f, 1.2f, 3).cor(0x8A7040).caixa(pesc, -1.1f, 9.3f, -5.2f, 2.2f, 0.4f, 2.4f);
        olhos(m, pesc, 1.5f, 10.5f, -2.2f, 0.8f, 0.9f, 0x2A1810);
        for (int i = 0; i < 2; i++) {
            int p = m.peca(corpo, i == 0 ? -2.4f : 2.4f, -2, 0.5f);
            m.pele("pena").cor(0xB4A898).fofa(p, -1.6f, -4, -1.8f, 3.2f, 5, 3.8f, 0.5f).pele("escama").cor(0x8E8266).caixa(p, -0.7f, -13, -0.6f, 1.4f, 9.5f, 1.4f);
            m.caixa(p, -1.6f, -13, -3, 1, 0.8f, 3.4f).caixa(p, -0.5f, -13, -3.6f, 1, 0.8f, 4).caixa(p, 0.6f, -13, -3, 1, 0.8f, 3.4f);
        }
        for (int i = 0; i < 2; i++) {
            float s = i == 0 ? -1 : 1;
            int a = m.peca(corpo, 4.4f * s, 3, -3);
            m.pele("pena_longa").cor(0x857868).caixa(a, i == 0 ? -0.9f : 0, -5, -1, 0.9f, 6, 10).cor(0xCFC4B0).caixa(a, i == 0 ? -0.7f : 0, -6, 4, 0.7f, 5, 6);
        }
        return m;
    }

    static Modelo guara() {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 13, 0);
        m.pele("pelo").cor(0xCC6228).fofa(corpo, -2.8f, -2.6f, -6, 5.6f, 6, 12.5f, 0.8f).cor(0xE08A4A).caixa(corpo, -2, -3, -4.5f, 4, 1, 9.5f);
        m.pele("pelo_longo").cor(0x241A18).fofa(corpo, -1.7f, 2.2f, -6.6f, 3.4f, 2.4f, 8, 0.5f);
        int cab = m.peca(corpo, 0, 3.4f, -6);
        m.pele("pelo").cor(0xC45C26).fofa(cab, -1.9f, -2.4f, -2.6f, 3.8f, 5, 4, 0.5f).cor(0xD06A30).fofa(cab, -2.4f, 1.6f, -5.4f, 4.8f, 4.2f, 5, 0.6f);
        m.cor(0xF4E6D2).caixa(cab, -1.6f, -0.8f, -3.2f, 3.2f, 3, 1.4f).cor(0xB4501E).caixa(cab, -1.2f, 2, -8.8f, 2.4f, 1.9f, 4).cor(0x201614).caixa(cab, -1.25f, 1.7f, -9.2f, 2.5f, 1.2f, 3).caixa(cab, -0.7f, 3, -9.5f, 1.4f, 0.9f, 1);
        m.pele("liso").cor(0x1A1210).par(cab, 1.6f, 3.4f, -5.7f, 0.9f, 0.9f, 0.7f).cor(0xF7C84A).par(cab, 1.75f, 3.7f, -5.85f, 0.4f, 0.5f, 0.5f);
        for (int i = 0; i < 4; i++) {
            int p = m.peca(corpo, (i & 1) == 0 ? -1.7f : 1.7f, -2, i < 2 ? -4.4f : 5);
            m.pele("pelo").cor(0xBE5824).caixa(p, -1, -3.4f, -1.2f, 2, 4, 2.6f).cor(0x1E1614).caixa(p, -0.75f, -11, -0.8f, 1.5f, 8, 1.6f).caixa(p, -0.95f, -11, -1.6f, 1.9f, 1, 2.6f);
        }
        int rabo = m.peca(corpo, 0, 2, 6);
        m.pele("pelo_longo").cor(0xCC6228).fofa(rabo, -1.1f, -5, -0.6f, 2.2f, 6, 2.2f, 0.3f).cor(0xF8F0E2).fofa(rabo, -1.3f, -8.4f, -0.8f, 2.6f, 4, 2.6f, 0.4f);
        for (int i = 0; i < 2; i++) {
            int o = m.peca(cab, i == 0 ? -1.7f : 1.7f, 5.2f, -2.2f);
            m.pele("pelo").cor(0xB9521F).caixa(o, -1.3f, 0, -0.5f, 2.6f, 3.4f, 1).caixa(o, -0.8f, 3.2f, -0.4f, 1.6f, 1.3f, 0.8f).cor(0xF4E6D2).caixa(o, -0.7f, 0.4f, -0.75f, 1.4f, 2.8f, 0.4f);
        }
        return m;
    }

    static Modelo arara(int plumagem) {
        int[] c = plumagem == 1 ? new int[] {0x1F6FD0, 0xF7C02E, 0x1A5AB0, 0x2E9A4A} : plumagem == 0 ? new int[] {0xD42A1E, 0xD42A1E, 0x1F5FC0, 0xF7C02E} : new int[] {0x2238A8, 0x2A46C0, 0x1A2C8A, 0x2238A8};
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 4, 0);
        m.pele("pena").cor(c[0]).fofa(corpo, -2, -1.6f, -1.8f, 4, 7, 4, 0.6f).cor(c[1]).caixa(corpo, -1.5f, -1.2f, -2.1f, 3, 5.6f, 1);
        int cab = m.peca(corpo, 0, 5.4f, -0.4f);
        m.cor(c[0]).fofa(cab, -1.8f, -0.6f, -2, 3.6f, 3.6f, 3.8f, 0.5f);
        m.pele("liso").cor(plumagem == 2 ? 0xF7C02E : 0xF6F0E2).par(cab, 1.5f, 0.2f, -1.8f, 0.45f, 1.8f, 1.8f);
        m.cor(0x18120E).par(cab, 1.75f, 1.0f, -1.3f, 0.35f, 0.7f, 0.7f).cor(0x231D1C).caixa(cab, -0.8f, 0.4f, -3.6f, 1.6f, 1.9f, 1.9f).caixa(cab, -0.55f, -0.9f, -3.7f, 1.1f, 1.6f, 1).cor(0x3A3230).caixa(cab, -0.6f, -0.4f, -2.8f, 1.2f, 0.9f, 1);
        for (int i = 0; i < 2; i++) {
            float s = i == 0 ? -1 : 1;
            int a = m.peca(corpo, 1.9f * s, 4.4f, 0);
            float x = i == 0 ? -4.5f : 0;
            m.pele("pena_longa").cor(c[0]).caixa(a, x, -0.35f, -1.6f, 4.5f, 0.7f, 4).cor(c[3]).caixa(a, x, -0.3f, 1.8f, 4.5f, 0.6f, 1.6f);
            int b = m.peca(a, 4.4f * s, 0, 0);
            m.cor(c[2]).caixa(b, i == 0 ? -5 : 0, -0.25f, -1.2f, 5, 0.5f, 4.2f).cor(0x1A2440).caixa(b, i == 0 ? -5.4f : 0.4f, -0.2f, 2.6f, 5, 0.4f, 1);
        }
        int rabo = m.peca(corpo, 0, -1, 1.4f);
        m.cor(c[0]).caixa(rabo, -1.1f, -5, -0.4f, 2.2f, 5.6f, 0.8f).cor(c[2]).caixa(rabo, -0.7f, -10, -0.3f, 1.4f, 6, 0.6f);
        int pes = m.peca(corpo, 0, -1.5f, -0.4f);
        m.pele("escama").cor(0x3A3230).par(pes, 0.4f, -2.4f, -0.8f, 0.9f, 2.6f, 1.6f);
        return m;
    }

    static Modelo tambaqui() {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 3.5f, 0);
        m.pele("escama").cor(0x4A5A48).fofa(corpo, -1.6f, -0.5f, -5, 3.2f, 4, 9, 0.7f).cor(0xA39C7C).fofa(corpo, -1.4f, -3, -4.4f, 2.8f, 3.4f, 7.6f, 0.6f);
        m.pele("couro_liso").cor(0x3C4A3C).fofa(corpo, -1.4f, -1.6f, -7, 2.8f, 3.6f, 3, 0.5f).cor(0x2E382E).caixa(corpo, -0.3f, 3.2f, -2, 0.6f, 2, 4.5f).caixa(corpo, -0.3f, -4.2f, 0.5f, 0.6f, 1.6f, 2.6f);
        olhos(m, corpo, 1.2f, 0.2f, -5.8f, 0.7f, 0.9f, 0x120E0A);
        int rabo = m.peca(corpo, 0, 0.6f, 3.8f);
        m.pele("escama").cor(0x4A5A48).caixa(rabo, -0.8f, -1, -0.4f, 1.6f, 2.2f, 2).pele("pena_longa").cor(0x2E382E).caixa(rabo, -0.25f, -2.4f, 1.4f, 0.5f, 5, 2.6f);
        for (int i = 0; i < 2; i++) {
            int n = m.peca(corpo, i == 0 ? -1.5f : 1.5f, -1.4f, -3);
            m.cor(0x5A4A36).caixa(n, i == 0 ? -0.3f : 0, -0.9f, 0, 0.3f, 1.4f, 2.6f);
        }
        return m;
    }

    /** Boneco de duas pernas: cabeça, dois braços e duas pernas nas peças 1 a 5. */
    private static Modelo gente(int pele, int camisa, int calca, int sapato, String tecido, float largBraco) {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 12, 0);
        m.pele(tecido).cor(camisa).fofa(corpo, -4, 0, -2.1f, 8, 11.5f, 4.2f, 0.4f).cor(calca).caixa(corpo, -3.8f, -0.4f, -2, 7.6f, 1.6f, 4);
        int cab = m.peca(corpo, 0, 11.6f, 0);
        m.pele("liso").cor(pele).caixa(cab, -1.4f, -0.4f, -1.3f, 2.8f, 1.2f, 2.6f).fofa(cab, -3.6f, 0.4f, -3.6f, 7.2f, 7.4f, 7.2f, 0.5f);
        for (int i = 0; i < 2; i++) {
            int b = m.peca(corpo, i == 0 ? -5.2f : 5.2f, 10.4f, 0);
            float w = largBraco;
            m.pele(tecido).cor(camisa).caixa(b, -w / 2, -4.6f, -w / 2, w, 5.8f, w).pele("liso").cor(pele).caixa(b, -w / 2 + 0.15f, -10.6f, -w / 2 + 0.15f, w - 0.3f, 6.2f, w - 0.3f);
        }
        for (int i = 0; i < 2; i++) {
            int p = m.peca(corpo, i == 0 ? -1.95f : 1.95f, 0, 0);
            m.pele("tecido").cor(calca).caixa(p, -1.8f, -9.4f, -1.9f, 3.6f, 9.6f, 3.8f).pele("couro_liso").cor(sapato).caixa(p, -1.95f, -12, -2.5f, 3.9f, 3, 4.6f);
        }
        return m;
    }

    private static void rosto(Modelo m, int cabelo, int olho) {
        m.pele("liso").cor(0xF8F2E6).par(CABECA, 0.9f, 3.9f, -3.75f, 1.6f, 1.2f, 0.4f).cor(olho).par(CABECA, 0.95f, 3.9f, -3.9f, 0.9f, 1.2f, 0.4f);
        m.cor(cabelo).par(CABECA, 0.8f, 5.5f, -3.85f, 1.9f, 0.5f, 0.5f);
    }

    /** O jogador: camisa azul com colete, lenço vermelho e chapéu de palha. */
    static Modelo jogador() {
        Modelo m = gente(0xB9794E, 0x2A5C8A, 0x6E5A40, 0x4A2E1C, "tecido", 3.6f);
        rosto(m, 0x2A1A12, 0x3A2214);
        m.pele("liso").cor(0xA5683F).caixa(CABECA, -0.6f, 2.6f, -4.1f, 1.2f, 1.6f, 0.7f).cor(0x7A3A2A).caixa(CABECA, -1.2f, 1.5f, -3.8f, 2.4f, 0.4f, 0.4f);
        m.pele("pelo").cor(0x2A1A12).caixa(CABECA, -3.8f, 4.4f, -1.4f, 7.6f, 3.2f, 5.2f).caixa(CABECA, -3.7f, 1.6f, 1.4f, 7.4f, 4, 2.4f);
        m.pele("palha").cor(0xE6C470).caixa(CABECA, -7, 6.6f, -7, 14, 0.8f, 14).fofa(CABECA, -3.9f, 7, -3.9f, 7.8f, 3.6f, 7.8f, 0.6f).pele("tecido").cor(0xC8402B).caixa(CABECA, -4.05f, 7.4f, -4.05f, 8.1f, 1.1f, 8.1f);
        m.pele("couro_liso").cor(0x8A5228).caixa(CORPO, -4.25f, 1.4f, -2.35f, 2.6f, 9.6f, 4.7f).caixa(CORPO, 1.65f, 1.4f, -2.35f, 2.6f, 9.6f, 4.7f).cor(0x4A2E1C).caixa(CORPO, -4.15f, 0.8f, -2.3f, 8.3f, 1.2f, 4.6f);
        m.pele("liso").cor(0xE0B040).caixa(CORPO, -0.8f, 0.7f, -2.6f, 1.6f, 1.4f, 0.5f).pele("tecido").cor(0xC8402B).caixa(CORPO, -2.4f, 10, -2.6f, 4.8f, 1.8f, 5.2f).caixa(CORPO, -1.2f, 8, -2.7f, 2.4f, 2.4f, 0.6f);
        // Asas de arara, que só aparecem ao planar.
        int[] penas = {0xD42A1E, 0xF7C02E, 0x2E9A4A, 0x1F5FC0};
        for (int i = 0; i < 2; i++) {
            int a = m.peca(CORPO, i == 0 ? -2 : 2, 10, 2.4f);
            for (int k = 0; k < 4; k++) m.pele("pena_longa").cor(penas[k]).caixa(a, i == 0 ? -20 + k * 2.5f : 0, -0.4f + k * 0.12f, k * 3.2f - 1, 20 - k * 2.5f, 0.5f, 3.4f);
        }
        return m;
    }

    static Modelo mascate(int traje) {
        int[][] t = {{0xC8402B, 0xF2B632}, {0x2E7D3A, 0xF3E6C8}, {0x6A3496, 0xF2B632}, {0xE0782A, 0x2A5C8A}};
        Modelo m = gente(0x9A6240, t[traje][0], 0x4A4038, 0x3A2417, "tecido", 3.6f);
        rosto(m, 0x8A8078, 0x2A1810);
        m.pele("pelo").cor(0x9A9088).caixa(CABECA, -2.4f, 1.7f, -4.1f, 4.8f, 1.2f, 1).caixa(CABECA, -2.8f, 1, -4, 1, 1.4f, 0.8f).caixa(CABECA, 1.8f, 1, -4, 1, 1.4f, 0.8f).caixa(CABECA, -3.7f, 3, 0.6f, 7.4f, 4, 3.2f);
        m.pele("liso").cor(0x86522F).caixa(CABECA, -0.8f, 2.6f, -4.5f, 1.6f, 1.8f, 1);
        m.pele("couro_liso").cor(0x6B4024).caixa(CABECA, -6, 6.5f, -6, 12, 0.8f, 12).fofa(CABECA, -3.8f, 7, -3.8f, 7.6f, 3.2f, 7.6f, 0.5f).pele("tecido").cor(t[traje][1]).caixa(CABECA, -3.95f, 7.3f, -3.95f, 7.9f, 1, 7.9f);
        m.pele("retalho").cor(0xFFFFFF).caixa(CORPO, -4.3f, 0.6f, -2.5f, 2.8f, 10.6f, 5).caixa(CORPO, 1.5f, 0.6f, -2.5f, 2.8f, 10.6f, 5).pele("tecido").cor(t[traje][1]).caixa(CORPO, -4.2f, 0, -2.4f, 8.4f, 1.6f, 4.8f);
        int carga = m.peca(CORPO, 0, 6, 2.2f);
        m.pele("madeira").cor(0x9A6A3C).caixa(carga, -6, -5, 0, 12, 12, 5.6f).cor(0x6B4524).caixa(carga, -6.3f, -5.3f, -0.2f, 12.6f, 1, 6).caixa(carga, -6.3f, 1, -0.2f, 12.6f, 0.8f, 6).caixa(carga, -6.3f, 6.6f, -0.2f, 12.6f, 0.8f, 6);
        m.pele("tecido").cor(0xF3E6C8).fofa(carga, -5, 7.2f, 0.4f, 10, 4, 4.8f, 0.7f).cor(0xC8402B).caixa(carga, -5.4f, 8.8f, 0.6f, 10.8f, 0.7f, 4.6f);
        m.pele("liso").cor(0xD9793A).fofa(carga, 5.8f, -3, 1.4f, 3, 4, 3, 0.4f).cor(0x3A3A42).caixa(carga, 6.6f, 0.8f, 2.4f, 0.8f, 2, 0.8f).aceso(0xFFC350).fofa(carga, -8.2f, -2.6f, 1.6f, 2.4f, 3.2f, 2.4f, 0.4f).cor(0x3A3A42).caixa(carga, -8.4f, 0.6f, 1.4f, 2.8f, 0.6f, 2.8f)
                .caixa(carga, -8.4f, -3, 1.4f, 2.8f, 0.6f, 2.8f);
        return m;
    }

    static Modelo corpoSeco() {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 13, 0);
        m.pele("osso_seco").cor(0x8E7E62).fofa(corpo, -3.2f, 4, -1.7f, 6.4f, 7.6f, 3.4f, 0.4f).cor(0x6E6048).caixa(corpo, -2, 0, -1.2f, 4, 5, 2.4f).cor(0x9A8A6C).caixa(corpo, -2.9f, -0.6f, -1.6f, 5.8f, 1.8f, 3.2f);
        for (int i = 0; i < 3; i++) m.cor(0xB4A484).caixa(corpo, -2.9f, 5.2f + i * 1.9f, -1.95f, 5.8f, 0.7f, 0.5f);
        int cab = m.peca(corpo, 0, 11.6f, -0.4f);
        m.cor(0x9A8A6C).caixa(cab, -1, -0.6f, -0.9f, 2, 1.4f, 1.8f).fofa(cab, -3, 0.6f, -3.4f, 6, 6.8f, 6.2f, 0.6f).cor(0x1A1410).par(cab, 0.7f, 3.4f, -3.6f, 1.9f, 1.7f, 0.5f).caixa(cab, -1.5f, 0.9f, -3.5f, 3, 1.5f, 0.4f).caixa(cab, -0.4f, 2.7f, -3.6f, 0.8f, 0.7f, 0.4f);
        m.pele("liso").aceso(0xD8F28A).par(cab, 1.3f, 3.9f, -3.8f, 0.7f, 0.7f, 0.4f).cor(0xE4D8B8);
        for (int i = 0; i < 4; i++) m.caixa(cab, -1.3f + i * 0.7f, 1.9f, -3.6f, 0.4f, 0.6f, 0.3f);
        m.pele("palha").cor(0x5E5038).caixa(cab, -3.3f, 5.8f, -2.4f, 6.6f, 1.8f, 5.8f).caixa(cab, -3.4f, 1, 1.4f, 1, 5.4f, 1.6f).caixa(cab, 2.4f, 0, 1.6f, 1, 6.4f, 1.4f).caixa(cab, -1.8f, 0.4f, 2.5f, 3.4f, 6, 0.6f);
        for (int i = 0; i < 2; i++) {
            int b = m.peca(corpo, i == 0 ? -4.1f : 4.1f, 10.6f, 0);
            m.pele("osso_seco").cor(0x857558).caixa(b, -0.9f, -7, -0.9f, 1.8f, 8, 1.8f).cor(0x9A8A6C).caixa(b, -0.75f, -13, -0.75f, 1.5f, 6.4f, 1.5f).cor(0x3A2E20).caixa(b, -0.9f, -15.2f, -0.9f, 0.5f, 2.6f, 0.5f).caixa(b, -0.2f, -15.6f, -0.9f, 0.5f, 3, 0.5f)
                    .caixa(b, 0.5f, -15.2f, -0.9f, 0.5f, 2.6f, 0.5f);
        }
        for (int i = 0; i < 2; i++) {
            int p = m.peca(corpo, i == 0 ? -1.7f : 1.7f, 0, 0);
            m.cor(0x857558).caixa(p, -1, -7, -1, 2, 7.4f, 2).cor(0x9A8A6C).caixa(p, -0.8f, -13, -0.8f, 1.6f, 6.4f, 1.6f).cor(0x6E6048).caixa(p, -1.1f, -13, -2.4f, 2.2f, 1, 3.6f);
        }
        m.pele("tecido").cor(0x5A5648).caixa(corpo, -3.1f, -3.4f, -1.9f, 6.2f, 3.6f, 0.4f).caixa(corpo, -3.1f, -4.4f, 1.5f, 6.2f, 4.6f, 0.4f);
        return m;
    }

    static Modelo boitataCabeca() {
        Modelo m = new Modelo();
        int cab = m.peca(-1, 0, 5, 0);
        m.pele("escama").aceso(0xF2701D).fofa(cab, -4.4f, -2.4f, -6, 8.8f, 5.6f, 11, 1).aceso(0xFFB23A).fofa(cab, -3.2f, -2.8f, -9, 6.4f, 4, 4, 0.6f).aceso(0xFFE27A).caixa(cab, -3.4f, -3, -5, 6.8f, 0.8f, 8);
        m.pele("liso").aceso(0xFFFBE0).par(cab, 2.4f, 1, -6.4f, 2.4f, 2.8f, 2.4f).cor(0x1A0A06).par(cab, 3.1f, 1.2f, -6.7f, 0.8f, 2.4f, 0.6f).cor(0x3A0E06).par(cab, 1, -0.4f, -9.2f, 0.8f, 0.6f, 0.4f);
        int maxi = m.peca(cab, 0, -2.2f, 1);
        m.pele("escama").aceso(0xD9480F).caixa(maxi, -3, -1.6f, -9.6f, 6, 1.4f, 10).pele("liso").aceso(0xFFF6D8).par(maxi, 1.8f, -0.4f, -9.2f, 0.7f, 1.8f, 0.7f);
        for (int i = 0; i < 5; i++) {
            int c = m.peca(cab, (i - 2) * 1.7f, 3, 1 + Math.abs(i - 2) * 0.8f);
            m.pele("chama").aceso(i % 2 == 0 ? 0xFFC93C : 0xF7931E).caixa(c, -0.8f, 0, -0.8f, 1.6f, 4.4f - Math.abs(i - 2) * 0.6f, 1.6f).aceso(0xFFF0A8).caixa(c, -0.4f, 3, -0.4f, 0.8f, 3, 0.8f);
        }
        return m;
    }

    static Modelo boitataGomo() {
        Modelo m = new Modelo();
        int g = m.peca(-1, 0, 5, 0);
        m.pele("escama").aceso(0xE8581A).fofa(g, -3.4f, -3, -3.6f, 6.8f, 6, 7.2f, 0.9f).aceso(0xFFD86A).caixa(g, -2.2f, -3.3f, -3, 4.4f, 0.8f, 6);
        m.pele("chama").aceso(0xFFB23A).caixa(g, -0.7f, 2.8f, -2.4f, 1.4f, 2.6f, 1.6f).aceso(0xFFC93C).caixa(g, -0.7f, 2.8f, 0.8f, 1.4f, 2, 1.6f);
        m.pele("liso").aceso(0xFFF6C8).par(g, 3.2f, -0.6f, -0.9f, 0.5f, 1.8f, 1.8f).cor(0x3A0E06).par(g, 3.55f, -0.2f, -0.4f, 0.3f, 1, 0.8f);
        return m;
    }

    static Modelo bufo() {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 5, 0);
        m.pele("verruga").cor(0x7F9A3C).fofa(corpo, -6, -4, -5.5f, 12, 8.4f, 11.5f, 1.5f).cor(0xD9CF8A).fofa(corpo, -5.2f, -4.3f, -5.9f, 10.4f, 5, 9, 1);
        m.pele("liso").cor(0x3E2A1A).caixa(corpo, -4.4f, 0.5f, -6, 8.8f, 0.6f, 0.5f);
        int cab = m.peca(corpo, 0, 3.4f, -3);
        m.pele("verruga").cor(0x6E8A32).par(cab, 2, -0.4f, -2, 3.4f, 3.4f, 3.4f).pele("liso").cor(0xF2B632).par(cab, 2.3f, 0.3f, -2.3f, 2.8f, 2.2f, 0.5f).cor(0x16110C).par(cab, 2.5f, 1.1f, -2.5f, 2.4f, 0.7f, 0.5f);
        for (int i = 0; i < 2; i++) {
            int p = m.peca(corpo, i == 0 ? -5 : 5, -2, -3.6f);
            m.pele("verruga").cor(0x7F9A3C).caixa(p, -1.2f, -3, -1.2f, 2.4f, 4, 2.4f).caixa(p, -2, -3, -3, 4, 0.8f, 3.4f);
        }
        for (int i = 0; i < 2; i++) {
            int p = m.peca(corpo, i == 0 ? -5.4f : 5.4f, -1.6f, 3.6f);
            m.cor(0x6E8A32).fofa(p, -2, -2.6f, -3, 4, 4.6f, 6, 0.8f).cor(0x5E7828).caixa(p, -2.4f, -3.4f, -4.6f, 4.8f, 0.9f, 5);
        }
        int papo = m.peca(corpo, 0, -1.5f, -5);
        m.pele("liso").cor(0xF2E08A).fofa(papo, -3.4f, -2.6f, -2.6f, 6.8f, 5, 4, 1);
        return m;
    }

    static Modelo marimbondo() {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 6, 0);
        m.pele("casca").cor(0x2E2016).fofa(corpo, -2, -1.6f, -2.4f, 4, 4, 4.8f, 0.6f).pele("pelo").cor(0xE0A020).caixa(corpo, -1.5f, 1.8f, -1.8f, 3, 0.9f, 3.4f);
        int cab = m.peca(corpo, 0, 0.6f, -2.4f);
        m.pele("casca").cor(0xE0A020).fofa(cab, -1.7f, -1.6f, -2.6f, 3.4f, 3.2f, 2.8f, 0.4f).pele("liso").cor(0x7A1E14).par(cab, 1.1f, -0.4f, -2.8f, 1, 2, 1.6f).cor(0x1E1510).par(cab, 0.5f, 1.4f, -4.6f, 0.35f, 0.35f, 2.8f).par(cab, 0.4f, -2, -3.2f, 0.6f, 0.9f, 1);
        int abd = m.peca(corpo, 0, 0, 2.4f);
        m.pele("listra").cor(0xF2B01E).fofa(abd, -1.9f, -2, 0.4f, 3.8f, 3.8f, 5.6f, 0.6f).fofa(abd, -1.2f, -1.4f, 5.4f, 2.4f, 2.6f, 2.2f, 0.4f).pele("liso").cor(0x16100C).caixa(abd, -0.25f, -0.6f, 7.4f, 0.5f, 0.5f, 2.2f);
        for (int i = 0; i < 2; i++) {
            int a = m.peca(corpo, i == 0 ? -0.8f : 0.8f, 2.6f, -0.4f);
            m.pele("pena_longa").cor(0xF0E2BE).caixa(a, i == 0 ? -7 : 0, 0, -1, 7, 0.25f, 2.6f).caixa(a, i == 0 ? -5 : 0, 0, 1.6f, 5, 0.25f, 1.8f);
        }
        int pernas = m.peca(corpo, 0, -1.4f, 0);
        for (int k = 0; k < 3; k++) m.pele("casca").cor(0x3A2818).par(pernas, 0.9f, -2.8f, -1.6f + k * 1.5f, 0.4f, 3, 0.4f);
        return m;
    }

    /** Preguiça gigante de um olho só, com uma boca na barriga. */
    static Modelo mapinguari() {
        Modelo m = new Modelo();
        int corpo = m.peca(-1, 0, 22, 0);
        m.pele("pelo_longo").cor(0x7E2F18).fofa(corpo, -11, -3, -7.5f, 22, 23, 15, 2.4f).cor(0x5E2010).fofa(corpo, -9, 14, 2, 18, 9, 8, 2);
        m.pele("couro_liso").cor(0x8E5A40).fofa(corpo, -6.6f, 1.5f, -8.6f, 13.2f, 9.5f, 3, 1.2f).pele("liso").cor(0x2A0A08).caixa(corpo, -5.4f, 3.4f, -8.95f, 10.8f, 5.6f, 0.6f);
        m.cor(0xF6EED8);
        for (int k = 0; k < 6; k++) m.caixa(corpo, -5 + k * 1.75f, 7.3f, -9.3f, 1.1f, 1.8f, 0.7f).caixa(corpo, -4.4f + k * 1.6f, 3.2f, -9.3f, 1.1f, 1.6f, 0.7f);
        m.cor(0xC43A44).caixa(corpo, -2, 3.4f, -9.4f, 4, 1.6f, 1.4f);
        int cab = m.peca(corpo, 0, 19, -5);
        m.pele("pelo_longo").cor(0x6E2814).fofa(cab, -5.4f, -1, -7, 10.8f, 11, 10, 1.5f).cor(0x8E3A1E).fofa(cab, -3.4f, -1.6f, -9.6f, 6.8f, 5, 4, 0.8f).pele("liso").cor(0x1E1210).caixa(cab, -1.6f, 1.8f, -10, 3.2f, 1.4f, 0.7f);
        m.aceso(0xFFF2C0).fofa(cab, -2.6f, 4, -8, 5.2f, 4.6f, 1.6f, 0.4f).aceso(0xE0381E).caixa(cab, -1.5f, 4.8f, -8.35f, 3, 3, 0.6f).cor(0x160806).caixa(cab, -0.5f, 4.6f, -8.55f, 1, 3.4f, 0.5f);
        m.pele("couro_liso").cor(0x5E3A2A).par(cab, 5, 4.5f, -3, 1.6f, 3, 2.4f);
        for (int i = 0; i < 2; i++) {
            int b = m.peca(corpo, i == 0 ? -12 : 12, 16, -1);
            m.pele("pelo_longo").cor(0x74290F).fofa(b, -3.4f, -14, -3.6f, 6.8f, 17, 7.2f, 1.2f).cor(0x5E2010).fofa(b, -3, -27, -3.4f, 6, 14, 6.6f, 1);
            m.pele("casca").cor(0xE8DCC0);
            for (int k = 0; k < 3; k++) m.caixa(b, -2.6f + k * 1.9f, -32, -3.6f, 1.2f, 5.6f, 1.6f);
        }
        for (int i = 0; i < 2; i++) {
            int p = m.peca(corpo, i == 0 ? -5.6f : 5.6f, -1, 1);
            m.pele("pelo_longo").cor(0x6E2814).fofa(p, -4, -15, -4.4f, 8, 17, 9, 1.4f).cor(0x4A1A0C).fofa(p, -4.4f, -21, -7, 8.8f, 7, 11, 1).pele("casca").cor(0xE8DCC0);
            for (int k = 0; k < 3; k++) m.caixa(p, -3.4f + k * 2.7f, -21, -8.6f, 1.4f, 1.6f, 2.4f);
        }
        return m;
    }

    static Modelo canoa() {
        Modelo m = new Modelo();
        int c = m.peca(-1, 0, 1, 0);
        m.pele("madeira").cor(0x93492A).caixa(c, -7, 0, -13, 14, 1.4f, 26).cor(0xA8562F).caixa(c, -8.4f, 0.8f, -12, 1.6f, 6, 24).caixa(c, 6.8f, 0.8f, -12, 1.6f, 6, 24);
        m.cor(0x9A4E2B).caixa(c, -5.6f, 0.8f, -16, 11.2f, 6.6f, 4).caixa(c, -5.6f, 0.8f, 12, 11.2f, 6.6f, 4).caixa(c, -3, 1.6f, -19, 6, 7, 3.4f).caixa(c, -3, 1.6f, 15.6f, 6, 7, 3.4f);
        m.pele("tecido").cor(0xF2B632).caixa(c, -8.7f, 4.6f, -12, 0.4f, 1, 24).caixa(c, 8.3f, 4.6f, -12, 0.4f, 1, 24).cor(0xF3E6C8).caixa(c, -3.2f, 4.2f, -19.3f, 6.4f, 1.4f, 0.5f);
        m.pele("madeira").cor(0xC59F67).caixa(c, -7, 3.6f, 2, 14, 1, 4).caixa(c, -7, 3.6f, -8, 14, 1, 3.4f);
        for (int i = 0; i < 2; i++) {
            int r = m.peca(c, i == 0 ? -8 : 8, 7, 0);
            float x = i == 0 ? -13 : -3;
            m.cor(0xB98E58).caixa(r, x, -0.5f, -0.5f, 16, 1, 1).cor(0xD0A870).caixa(r, i == 0 ? -17 : 13, -0.9f, -1.8f, 5, 0.8f, 3.6f);
        }
        return m;
    }

    static Modelo rocha() {
        Modelo m = new Modelo();
        int c = m.peca(-1, 0, 7, 0);
        m.pele("couro_liso").cor(0x6E6B72).fofa(c, -7, -7, -7, 14, 14, 14, 2.4f);
        return m;
    }

    static Modelo brasa() {
        Modelo m = new Modelo();
        int c = m.peca(-1, 0, 3.5f, 0);
        m.pele("chama").aceso(0xF2701D).fofa(c, -3.4f, -3.4f, -3.4f, 6.8f, 6.8f, 6.8f, 0.9f);
        int d = m.peca(c, 0, 0, 0);
        m.aceso(0xFFD04F).fofa(d, -2.6f, -2.6f, -4.2f, 5.2f, 5.2f, 8.4f, 0.8f);
        return m;
    }

    static Modelo flecha() {
        Modelo m = new Modelo();
        int c = m.peca(-1, 0, 2, 0);
        m.pele("madeira").cor(0xC59F67).caixa(c, -0.35f, -0.35f, -6, 0.7f, 0.7f, 12).pele("liso").cor(0xC9CDD2).caixa(c, -0.8f, -0.8f, -8, 1.6f, 1.6f, 2.2f).caixa(c, -0.4f, -0.4f, -9, 0.8f, 0.8f, 1.2f);
        m.pele("pena_longa").cor(0xC8402B).caixa(c, -1.6f, -0.12f, 3.4f, 3.2f, 0.24f, 3).cor(0xF3E6C8).caixa(c, -0.12f, -1.6f, 3.4f, 0.24f, 3.2f, 3);
        return m;
    }

    static Modelo boia() {
        Modelo m = new Modelo();
        int c = m.peca(-1, 0, 1.6f, 0);
        m.pele("liso").cor(0xD9362B).fofa(c, -1.4f, 0, -1.4f, 2.8f, 1.6f, 2.8f, 0.3f).cor(0xF6F0E2).fofa(c, -1.4f, -1.6f, -1.4f, 2.8f, 1.7f, 2.8f, 0.3f).cor(0x3A2A1E).caixa(c, -0.25f, 1.5f, -0.25f, 0.5f, 1.8f, 0.5f);
        return m;
    }

    static Modelo rojao() {
        Modelo m = new Modelo();
        int c = m.peca(-1, 0, 4, 0);
        m.pele("tecido").cor(0xC8402B).caixa(c, -1.1f, -1, -1.1f, 2.2f, 5, 2.2f).cor(0xF3E6C8).caixa(c, -1.15f, 1, -1.15f, 2.3f, 0.9f, 2.3f).cor(0xF2B632).caixa(c, -0.8f, 4, -0.8f, 1.6f, 1.3f, 1.6f).caixa(c, -0.4f, 5.2f, -0.4f, 0.8f, 0.9f, 0.8f);
        m.pele("madeira").cor(0xD9B46A).caixa(c, 0.6f, -7, 0.6f, 0.5f, 10, 0.5f);
        return m;
    }

    /** Braço da visão em primeira pessoa. */
    static Modelo braco() {
        Modelo m = new Modelo();
        int b = m.peca(-1, 0, 0, 0);
        // Antebraço e punho fechado, com os dedos dobrados e o polegar por cima.
        m.pele("couro_liso").cor(0xC98A5E).caixa(b, -1.55f, -1.5f, -3.8f, 3.1f, 3.0f, 5).cor(0xD0936A).caixa(b, -1.85f, -1.45f, -7, 3.7f, 2.9f, 3.6f);
        for (int i = 0; i < 4; i++) m.cor(i % 2 == 0 ? 0xDA9F77 : 0xCF9168).caixa(b, -1.8f + i * 0.92f, 0.55f, -7.35f, 0.84f, 1.1f, 1.5f);
        m.cor(0xDA9F77).caixa(b, -2.4f, -0.2f, -6.7f, 0.75f, 1.15f, 2.7f);
        m.pele("tecido").cor(0x2A5C8A).caixa(b, -1.95f, -1.95f, 0.6f, 3.9f, 3.9f, 12).cor(0xF3E6C8).caixa(b, -2.05f, -2.05f, 0, 4.1f, 4.1f, 0.9f);
        return m;
    }

    // ------------------------------------------------------------------ passos

    static float seno(float v) {
        return (float) Math.sin(v);
    }

    /** Trote de quatro patas: diagonais juntas. */
    static void andarQuatro(Modelo m, float fase, float forca, float graus) {
        float a = seno(fase) * forca * graus;
        m.rx[P1] = a;
        m.rx[P2] = -a;
        m.rx[P3] = -a;
        m.rx[P4] = a;
    }

    static void andarDuas(Modelo m, int esq, int dir, float fase, float forca, float graus) {
        float a = seno(fase) * forca * graus;
        m.rx[esq] = a;
        m.rx[dir] = -a;
    }

    static float limitar(float v, float l) {
        return Mat.limitar(v, -l, l);
    }
}
