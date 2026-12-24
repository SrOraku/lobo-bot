package br.terraguara.jogo;

import br.terraguara.mundo.Clima;
import br.terraguara.mundo.Eventos;
import br.terraguara.mundo.GeradorTerra;
import br.terraguara.mundo.Mundo;
import br.terraguara.render.Renderizador;

/** Mundo vivo que aparece atrás do menu: um arraial visto de cima, com a câmera passeando em volta da praça. */
final class Vitrine implements Eventos {
    private static final long SEMENTE = 42;
    private final Jogo jogo;
    private final Mundo mundo;
    private final Carregador carregador;
    private final Renderizador.Cena cena = new Renderizador.Cena();
    private final int[] centro;
    boolean pronta;
    float idade;

    Vitrine(Jogo jogo) {
        this.jogo = jogo;
        Clima c = new Clima();
        c.restante = Integer.MAX_VALUE / 2;
        mundo = new Mundo(SEMENTE, Mundo.TERRA, c);
        mundo.eventos = this;
        mundo.nascemCriaturas = false;
        mundo.tempo = 10900;
        int[] a = mundo.gerador instanceof GeradorTerra t ? t.arraialMaisPerto(0, 0) : null;
        centro = a != null ? a : mundo.gerador.pontoInicial();
        carregador = new Carregador(mundo, null, jogo.obreiros, jogo.threads);
    }

    void tick() {
        if (!pronta) return;
        mundo.tick(4);
        // O sol para no fim da tarde, a hora mais bonita.
        if (mundo.tempo > 11300) mundo.tempo = 11300;
    }

    void quadro(float dt, float parcial, float proporcao) {
        carregador.atualizar(centro[0], centro[2], 5, pronta ? 3_000_000L : 12_000_000L);
        if (!pronta) pronta = carregador.pronto(centro[0], centro[2], 2) >= 1;
        else idade += dt;
        // Vai e vem devagar pelo lado mais aberto da praça, sem passar rente aos telhados.
        double g = Math.toRadians(20 + 42 * Math.sin(idade * 0.045)), raio = 23;
        var cam = cena.camera;
        cam.x = centro[0] - Math.sin(g) * raio;
        cam.z = centro[2] + Math.cos(g) * raio;
        cam.y = centro[1] + 12 + Math.sin(idade * 0.13) * 1.2;
        // O centro da imagem fica à direita do folheto do menu.
        cam.giro = (float) Math.toDegrees(g) - 11 * Math.min(1.2f, proporcao / 2);
        cam.inclina = 20;
        cam.campo = 62;
        cena.mundo = mundo;
        cena.parcial = parcial;
        cena.dt = dt;
        cena.alcance = 5;
        cena.verMao = false;
        cena.mostrarMira = false;
        cena.veu[3] = pronta ? Math.max(0, 1 - idade * 0.9f) : 1;
        cena.veu[0] = 0.953f;
        cena.veu[1] = 0.902f;
        cena.veu[2] = 0.784f;
        if (pronta) jogo.render.desenhar(cena);
    }

    void fechar() {
        carregador.fechar();
        jogo.render.limparMundo();
    }

    @Override
    public void particula(Particula tipo, double x, double y, double z, double vx, double vy, double vz) {
        jogo.render.particulas.emitir(tipo, x, y, z, vx, vy, vz);
    }
}
