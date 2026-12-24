# Terra Guará

Jogo de blocos em 3D para **celular Android**, escrito do zero em **Java**, sem motor de jogo e sem nenhuma biblioteca.

O jeito de jogar é o dos jogos de cubinhos: cavar, juntar, fabricar, construir, plantar, sobreviver à noite. O resto é próprio: um Brasil inventado, com cerrado, caatinga, lençóis e pantanal, lobo-guará de companheiro, capivara de montaria, assombrações do folclore e cara de literatura de cordel. Todas as texturas, criaturas, sons e músicas são criadas por código; não há arquivo de imagem nem de som dentro do jogo.

![Terra Guará](imagens/jogo.jpg)

## Instalar no celular

Precisa de Android 8 ou mais novo.

1. Com o arquivo `TerraGuara.apk` no celular, toque nele. (Para gerar o arquivo, veja [Compilar](#compilar).)
2. O Android vai avisar que não pode instalar aplicativos dessa origem. Toque em **Configurações**, ligue **Permitir desta fonte** e volte.
3. Se o Play Protect disser que não conhece o aplicativo, toque em **Mais detalhes** e **Instalar assim mesmo**. O aviso aparece porque o jogo não veio da loja.
4. Abra o **Terra Guará** e toque em **Começar**.

O jogo não pede permissão nenhuma e não usa internet. Os mundos ficam só no celular.

**Trocar de celular ou de versão sem perder os mundos:** no menu, em **Mundos**, toque em **Guardar cópia** e escolha onde salvar. Depois, no jogo novo, toque em **Trazer cópia**.

## Controles

| O que fazer | Como |
| --- | --- |
| Andar | Apoie o dedo do lado esquerdo e arraste |
| Correr | Empurre até o fim, ou toque no botão de correr para deixar ligado |
| Olhar em volta | Arraste o dedo do lado direito |
| Usar ou colocar bloco | Toque rápido no lugar que quiser |
| Quebrar bloco | Segure o dedo em cima dele |
| Bater | Toque na criatura |
| Pular | Botão da seta para cima |
| Agachar | Botão da seta para baixo: não cai da beirada e desmonta |
| Voar (modo criativo) | Botão da asa, ou dois toques em pular. Pular sobe, agachar desce |
| Planar | Com a asa de arara na barra, toque em pular no ar. Soltar um rojão dá impulso |
| Nadar | Pular sobe, agachar desce. Correndo, vai para onde você olha |
| Comer, atirar com arco, pescar | Botão redondo com o desenho do item (segure para puxar o arco) |
| Montar, remar, conversar com o mascate | Toque na capivara selada, na canoa ou no mascate |
| Escolher item | Toque na barra de baixo |
| Bolsa e receitas | Botão da mochila |
| Dividir uma pilha | Segure o dedo sobre ela na bolsa |
| Largar no chão | Arraste o item para fora da janela |
| Câmera, comandos e pausa | Botões do canto de cima, à direita |

Em **Opções** dá para trocar para mira no centro com botões, controles de canhoto, tamanho da interface, sensibilidade, vibração, qualidade do desenho e alcance da visão. Se o celular não der conta, o jogo se alivia sozinho.

## O que tem no jogo

**Mundo.** Infinito, dividido em pedaços de 16 × 128 × 16, criado a partir de uma semente: dez regiões (mar, praia, cerrado, mata, araucárias, caatinga, lençóis, pantanal, chapada e serra), rios, cavernas, minérios, cinco tipos de árvore, arraiais, ruínas com cripta, lapas com pintura rupestre e geodos de ametista. 117 blocos e 232 itens.

**Física.** Andar, correr, pular, agachar, nadar, voar, planar, escalar. Colisão por caixas, dano de queda, água e magma que escorrem, areia e pedra solta que caem, explosões.

**Sobrevivência.** Vida, fome, fôlego, armaduras, dia e noite, chuva e temporal, plantação, pesca, criação de animais, forno, rede para dormir e marcar onde renascer. 131 receitas de fabricar e 16 de forno. Cada bloco tem seu tempo de quebra e sua ferramenta certa, de madeira a topázio.

**Sistemas grandes.**

- *Circuitos:* fio de cobre, alavanca, botão, placa de pressão, inversor, lâmpada, tambor de notas, empurrador, portas e pólvora. Dá para montar portas lógicas e relógios.
- *Outra dimensão:* o Encante, com ilhas flutuantes, gravidade leve e o Mapinguari, que é o chefe do jogo.
- *Criaturas com vontade própria:* lobo-guará que se conquista e defende você, capivara que vira montaria, arara, ema, tambaqui, mascate que troca mercadorias, e os perigos: Corpo-Seco, Boitatá, Bufo e Marimbondo.
- *Causos:* 21 conquistas que servem de guia do que fazer.
- *Som:* efeitos com posição no espaço e música composta na hora, conforme o lugar.

**Modos.** Sobrevivência e criativo, com quatro dificuldades. Comandos (botão do balão): `/ajuda`, `/dia`, `/noite`, `/tempo`, `/ciclo`, `/limpar`, `/chuva`, `/temporal`, `/arco`, `/raio`, `/dar`, `/chamar`, `/espantar`, `/ir`, `/curar`, `/semente`, `/modo` e `/dificuldade`.

## O que já foi testado

- 48 testes automáticos das regras do jogo, todos passando.
- Em Android 11 emulado: abrir, criar mundo, andar, correr, voar, colocar e quebrar blocos, bolsa, pausa, sair e continuar de onde parou.
- Três jogadores automáticos mexendo ao acaso por dez minutos cada um, numa bancada de testes fora do Android, sem nenhuma queda.

Ainda **não** foi testado:

- Num celular de verdade, então o desempenho real não foi medido.
- **Guardar cópia** e **Trazer cópia** com o seletor de arquivos do Android. A leitura e a escrita da cópia têm testes automáticos.

## Compilar

| | |
| --- | --- |
| JDK | 17 ou mais novo. O código usa Java 17; esta versão foi compilada e testada com o OpenJDK 21.0.13.1 |
| Android SDK | plataforma 35 e build-tools 35.0.0 |
| Gradle | 8.14.3, baixado sozinho pelo `gradlew` (plugin Android 8.7.3) |

Com o JDK instalado e `ANDROID_HOME` apontando para o Android SDK, dentro desta pasta:

```sh
./gradlew :nucleo:test              # testes
./gradlew :android:assembleRelease  # gera o aplicativo
adb install -r android/build/outputs/apk/release/TerraGuara-release.apk
```

O APK sai assinado com a chave de desenvolvimento da máquina que compilou, o que basta para instalar direto no celular. Para publicar numa loja, troque `signingConfig` em `android/build.gradle` por uma chave sua, guardada **fora** do repositório. O Android só atualiza um aplicativo por cima do outro quando os dois têm a mesma chave; se a chave mudar, é preciso desinstalar antes, e por isso existe o **Guardar cópia**.

## Como o código está dividido

São dois módulos. `nucleo` é o jogo inteiro em Java puro, sem depender do Android: conversa com o aparelho por duas interfaces, `Plataforma` e `Gl`. `android` é a casca fina que as implementa.

```
terra-guara/
├── build.gradle  settings.gradle  gradle.properties  gradlew  gradlew.bat  gradle/wrapper/
├── nucleo/
│   ├── build.gradle
│   └── src/
│       ├── main/java/br/terraguara/
│       │   ├── bloco/     tipos de bloco, formatos e materiais
│       │   │   Bloco  Blocos  Camada  Forma  Formas  Material
│       │   ├── mundo/     chunks, geração, luz, fluidos, circuitos, regras, clima, gravação e cópia
│       │   │   Agenda  Arvores  Bioma  Causo  Chunk  Circuitos  Clima  Colocacao  Copia  EntidadeBloco
│       │   │   Estruturas  Eventos  Explosao  Fluidos  Gerador  GeradorEncante  GeradorTerra  LeitorBlocos
│       │   │   Luz  Mundo  Nascedouro  Quedas  Regras  Salvamento
│       │   ├── entidade/  jogador, física dos corpos, criaturas e projéteis
│       │   │   Arara  BarrilAceso  BlocoCaindo  Boia  Boitata  Brasa  Bufo  Caminho  Canoa  Capivara
│       │   │   CorpoSeco  Criatura  Ema  Entidade  Fabrica  Flecha  Guara  ItemSolto  Jogador  Mapinguari
│       │   │   Marimbondo  Mascate  Mira  Projetil  Rocha  Rojao  Tambaqui  Uso  Vivo
│       │   ├── item/      itens, ferramentas, inventário e receitas
│       │   │   Efeito  Ferramenta  Inventario  Item  Itens  Pilha  Receitas
│       │   ├── render/    malhas, sombras, céu, água, bonecos, partículas e texturas pintadas por código
│       │   │   Ambiente  Bichos  Camera  Construtor  DesenhoBlocos  DesenhoEntidades  DesenhoItens  Fatia
│       │   │   Gl  Itens3D  LoteMundo  Mao  Modelo  Particulas  Pilhas  Programa  Quadro  Renderizador
│       │   │   SecaoMalha  Sombreadores  Terreno  Texturas
│       │   ├── som/       mesa de som, sons sintetizados e música
│       │   │   Audio  Musica  Onda  Sons
│       │   ├── tela/      interface de toque, menus, bolsa, letras e ícones
│       │   │   AjudaTela  BolsaTela  CausosTela  ComandosTela  ConfirmaTela  Fonte  Hud  InicioTela
│       │   │   MorteTela  MundosTela  NovoMundoTela  OpcoesTela  PausaTela  Pincel  RegrasTela  Tela
│       │   │   TextoTela  TrocaTela  Ui  Vagas
│       │   ├── jogo/      o laço do jogo, a partida aberta, opções e comandos
│       │   │   Alivio  Carregador  Comandos  Jogo  Opcoes  Partida  Plataforma  Teclas  Vitrine
│       │   └── util/      matemática, ruído, sorteio e caixas de colisão
│       │       Caixas  Dir  Mat  Ruido  Sorteio
│       └── test/java/br/terraguara/
│           CopiaTest  ItensTest  MovimentoTest  MundoDeTeste  MundoTest  RegrasTest
│           jogo/AlivioTest  jogo/OpcoesTest  som/SonsTest
└── android/
    ├── build.gradle  regras.pro
    └── src/main/
        ├── AndroidManifest.xml
        ├── java/br/terraguara/android/
        │   GlAndroid  Principal  SaidaDeSom  Vista
        └── res/   ícone, textos, tema e regras de cópia de segurança
```

Alguns caminhos do código:

- **Desenho do terreno.** `Terreno` anda de seção em seção (16³) a partir da câmera, só por onde dá para enxergar, e pede as malhas a outras threads. `Construtor` descarta toda face encostada em bloco opaco e guarda cada vértice em 16 bytes.
- **Tempo.** A simulação roda a 20 passos por segundo, separada do desenho, que interpola entre um passo e outro. Só a thread do jogo altera o mundo; gerar, montar malhas e gravar acontecem em outras.
- **Gravação.** Só os pedaços modificados vão para o disco. Cada arquivo é escrito ao lado e trocado no fim, para uma queda no meio não estragar o mundo.
