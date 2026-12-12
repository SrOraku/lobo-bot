# Entretenimento do Lobo Bot

Sistema social e de brincadeiras do grupo: interações, medidores, rankings, sorte e previsões, multimídia, cartas, jogos individuais, arena entre membros, brincadeiras coletivas e eventos da alcateia. **Tudo é diversão: não há aposta, cassino nem dinheiro real.** A WoK coin continua sem valor real e os dados ficam separados por grupo.

## Como funciona

- **Um catálogo só** (`src/fun/catalog.js`): cada domínio descreve seus comandos como dados e o catálogo os registra uma vez, cria o interruptor da categoria (`!<categoria> on/off`) e gera todos os menus. Nenhum comando é declarado duas vezes e a colisão de nomes ou apelidos falha na inicialização.
- **Identificação por JID/LID** (não só pelo telefone): marcação real, resposta a uma mensagem, número de quem já é conhecido do grupo, `eu` ou `aleatorio`. Telefone e LID da mesma pessoa compartilham a mesma identidade (carteira unificada).
- **Consentimento**: interações românticas (`namorar`, `casamento`, `casal`) pedem aceitação de quem recebe (`!aceitar`/`!recusar`, 5 min de validade). Quem não quer participar usa `!bloquearinteracoes`; rankings aleatórios e sorteios só incluem quem entrou com `!permitirinteracoes`.
- **Anti-spam e anti-assédio**: intervalo configurável por grupo (`!cooldownsocial`, 0 a 300 s), limite de rajada, limite de alvos repetidos, pausa de 30 min após recusa, no máximo 6 pedidos por hora e 3 pendentes por pessoa, máximo de 12 menções por mensagem, recusa automática de alvo que seja o próprio bot.
- **Administração por categoria**: `!brincadeiras`, `!interacoes`, `!medidores`, `!rankings` e as demais ligam ou desligam cada parte separadamente (também pelo `!ativar`/`!desativar`).
- **Menus** gerados do catálogo, com o prefixo configurado e a identidade visual do Lobo Negro: `!menusocial` (central) e um menu por categoria.

## Origem dos comandos

A referência funcional foi o ESDEATH-RUST, distribuído como binário compilado. Só foi possível confirmar **pelo nome** os comandos que aparecem nos arquivos de dados dele; a tabela marca esses como **referência** e todo o resto como **expansão** (implementação própria do Lobo Bot, não verificada contra a referência).

## 🎲 BRINCADEIRAS — `!menubrincadeiras`

Utilidades, sorteios e configuração das brincadeiras. Interruptor: `!brincadeiras on/off` • categoria do menu: `lazer`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!permitirinteracoes` | `!participar` | Entrar nas brincadeiras e rankings (admins liberam outros) | expansão |
| `!bloquearinteracoes` | `!naoparticipar` | Sair das brincadeiras (admins pausam outros) | expansão |
| `!cooldownsocial` | `!intervalosocial` | Ver ou mudar o intervalo entre brincadeiras (admin) | expansão |
| `!frase` | `!fraselobo` | Enviar uma frase aleatória da matilha | referência |
| `!sortearmembro` | `!sortearpessoa` | Sortear um participante elegível do grupo | referência |
| `!detector` | `!detectorverdade` | Detector de verdades de brincadeira (texto ou resposta) | referência |
| `!voto` | `!enquete` `!votacao` | Criar uma votação: !voto Pergunta \| opção 1 \| opção 2 | referência |
| `!apelidofun` | `!meuapelido` `!apelido` | Escolher (ou sortear) o seu apelido divertido no grupo | Fase B |
| `!conselhobiblico` | `!conselho` `!versiculo` | Receber um conselho bíblico (paráfrase com referência) | referência |
| `!ceu` | `!ceudehoje` | Brincadeira temática: o céu de hoje | referência |
| `!inferno` | `!infernodehoje` | Brincadeira temática: pequenos pecados fictícios | referência |
| `!perfilfake` | `!perfilfalso` | Gerar um perfil claramente fictício e humorístico | expansão |

## 💞 INTERAÇÕES — `!menuinteracoes`

Beijo, abraço, namoro, amizade, duelo e mais. Interruptor: `!interacoes on/off` • categoria do menu: `social`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!beijo` | `!beijar` `!bejo` `!beijinho` | Enviar um beijo virtual (a pessoa precisa aceitar) | referência |
| `!abraco` | `!abracar` `!abracinho` | Enviar um abraço virtual | referência |
| `!casal` | `!compatibilidade` | Compatibilidade fictícia entre vocês | referência |
| `!casamento` | `!casar` | Pedido de casamento fictício (a pessoa aceita) | referência |
| `!elogio` | `!elogiar` | Enviar um elogio aleatório | referência |
| `!namorar` | `!namoro` | Pedido de namoro fictício (a pessoa aceita) | expansão |
| `!amizade` | `!amigo` | Pedido de amizade (a pessoa aceita) | expansão |
| `!presente` | `!presentear` `!mimo` | Dar um presente virtual | referência |
| `!carinho` | `!carinhos` | Enviar uma mensagem carinhosa | expansão |
| `!dancar` | `!danca` | Convidar para uma dança | expansão |
| `!aplaudir` | `!palmas` `!aplauso` | Aplaudir um participante | expansão |
| `!cumprimentar` | `!cumprimento` | Cumprimentar um participante | expansão |
| `!cafune` | — | Fazer um cafuné virtual | expansão |
| `!comemorar` | `!festejar` | Comemorar com outro participante | expansão |
| `!cosquinha` | `!cocegas` | Fazer cócegas virtuais | expansão |
| `!cutucar` | `!cutucada` | Cutucar um participante | expansão |
| `!assustar` | `!susto` | Dar um susto fictício | expansão |
| `!imitar` | `!imitacao` | Imitar um participante de forma divertida | expansão |
| `!proteger` | `!protecao` | Oferecer proteção simbólica | expansão |
| `!desafiar` | `!desafio1x1` | Enviar um desafio (a pessoa aceita) | expansão |
| `!perdoar` | `!perdao` | Perdoar um participante | expansão |
| `!desculpas` | `!desculpa` | Pedir desculpas | expansão |
| `!saudade` | `!saudades` | Demonstrar saudade | referência |
| `!parabenizar` | `!parabens` | Parabenizar um participante | referência |
| `!coroar` | `!coroacao` | Coroar um participante | expansão |
| `!reverencia` | `!reverenciar` | Fazer uma reverência | expansão |
| `!duelo` | `!duelar` | Duelo fictício de lobos (a pessoa aceita) | expansão |
| `!abracocoletivo` | `!abracogeral` | Enviar um abraço virtual ao grupo todo | expansão |
| `!amizadeeterna` | `!pactoeterno` | Certificado fictício de amizade eterna (a pessoa aceita) | expansão |
| `!chute` | `!chutar` `!chutinho` | Chute de desenho animado, de pantufa (zoeira consensual) | expansão 2 |
| `!bater` | `!bonk` `!pancadinha` | Bonk de espuma caricato (zoeira consensual) | expansão 2 |
| `!tapinha` | `!tapa` `!tapinhas` | Tapinha de pelúcia (zoeira consensual) | expansão 2 |
| `!empurrar` | `!empurrao` | Empurrãozinho num monte de folhas (zoeira consensual) | expansão 2 |
| `!travesseirada` | `!travesseiro` | Travesseirada relâmpago (zoeira consensual) | expansão 2 |
| `!jogartorta` | `!tortada` | Jogar uma torta de palhaço (zoeira consensual) | expansão 2 |
| `!jogaragua` | `!molhar` `!jogaraguinha` | Molhar com pistolinha ou balão de água (zoeira consensual) | expansão 2 |
| `!bolaneve` | `!boladeneve` | Bola de neve fofinha (zoeira consensual) | expansão 2 |
| `!abracoforte` | `!abracodeurso` `!abracao` | Abraço de urso bem apertado (zoeira consensual) | expansão 2 |
| `!guerradetravesseiros` | `!guerradetravesseiro` `!guerratravesseiro` | Batalha de travesseiros em rodadas (a pessoa aceita) | expansão 2 |
| `!guerradeneve` | `!guerradebolasdeneve` | Guerra de bolas de neve em rodadas (a pessoa aceita) | expansão 2 |
| `!oferecerrosa` | `!darrosa` `!umarosa` | Oferecer uma rosa vermelha | expansão 2 |
| `!consolar` | `!consolo` `!acalentar` | Consolar alguém com palavras de matilha | expansão 2 |
| `!apertarmao` | `!apertodemao` `!apertodepata` | Aperto de mão (ou de pata) | expansão 2 |
| `!segurarmao` | `!darmao` `!maosdadas` | Passear de mãos dadas (a pessoa aceita) | expansão 2 |
| `!focinhada` | `!boop` `!focinho` | Boop no focinho, saudação de lobo | expansão 2 |
| `!mandarbeijo` | `!beijonoar` `!beijoaereo` | Mandar um beijo no ar, sem contato | expansão 2 |
| `!highfive` | `!bateaqui` `!tocaaqui` | Toca aqui! High five | expansão 2 |
| `!oferecercha` | `!chazinho` `!oferecerchocolate` | Oferecer chá ou chocolate quente | expansão 2 |
| `!cobertor` | `!cobrir` `!aquecer` | Cobrir alguém com um cobertor quentinho | expansão 2 |
| `!ninar` | `!canticodeninar` | Cantar uma canção de ninar | expansão 2 |
| `!animar` | `!animo` `!incentivar` | Dar ânimo e incentivo | expansão 2 |
| `!surpreender` | `!surpresinha` `!fazersurpresa` | Preparar uma surpresa | expansão 2 |
| `!brindar` | `!brinde` `!tintim` | Fazer um brinde | expansão 2 |
| `!serenata` | `!cantarpara` | Fazer uma serenata | expansão 2 |
| `!uivarjunto` | `!uivoemdupla` | Uivar em dueto para a lua | expansão 2 |
| `!dedicarlua` | `!luaparavoce` | Dedicar a lua cheia a alguém | expansão 2 |
| `!confete` | `!jogarconfete` | Jogar confete em alguém | expansão 2 |
| `!piscar` | `!piscadinha` | Dar uma piscadinha | expansão 2 |
| `!encarar` | `!olhardesafio` | Duelo de olhares cômico | expansão 2 |
| `!pegapega` | `!pique` `!tacomvoce` | Brincar de pega-pega: tá com você! | expansão 2 |
| `!cartinha` | `!bilhete` | Deixar uma cartinha carinhosa | expansão 2 |
| `!zoar` | `!zoeirinha` `!zoarcom` | Zoeira leve de situação, nunca pessoal (zoeira consensual) | Fase B |
| `!trollagem` | `!trollar` `!pegadinha` | Pegadinha inofensiva e virtual (zoeira consensual) | Fase B |
| `!aceitar` | — | Aceitar o pedido mais recente que você recebeu | expansão |
| `!recusar` | — | Recusar o pedido mais recente que você recebeu | expansão |
| `!relacionamento` | `!vinculos` | Ver namoro, casamento e amizades de alguém | expansão |
| `!terminar` | `!divorcio` | Terminar um namoro/casamento fictício ou um vínculo | expansão |

### Expansão 2 das interações

- **Zoeira caricata consensual** (`chute`, `bater`, `tapinha`, `empurrar`, `travesseirada`, `jogartorta`, `jogaragua`, `bolaneve`, `abracoforte`, `cosquinha`): tudo de desenho animado, sem violência gráfica. Acontece na hora só com quem entrou nas brincadeiras (`!permitirinteracoes`); para os demais vira um pedido que a pessoa aceita com `!aceitar`. A mesma pessoa recebe no máximo 3 zoeiras do mesmo autor a cada 10 minutos.
- **Zoeira de situação (Fase B)** (`zoar`, `trollagem`): brinca com situações do dia a dia ("mandar kkk sem rir", um patinho de borracha na mochila), nunca com aparência, corpo, origem, crença ou outra característica da pessoa. Segue a mesma regra da zoeira caricata: na hora só com quem entrou nas brincadeiras; para os outros vira pedido de `!aceitar`/`!recusar`.
- **Batalhas em rodadas** (`guerradetravesseiros`, `guerradeneve`): sempre com aceitação, placar fictício.
- **Nomes com espaço e acento** funcionam: `!abraço forte`, `!jogar torta`, `!guerra de travesseiros`, `!apertar mão`, `!oferecer rosa`, `!dançar`, `!cafuné`.
- **Mídia, sem custo**: primeiro a mídia própria do comando (`src/assets/social/<comando>/` ou `!midiasocial adicionar <comando> URL`), depois um GIF dos provedores públicos gratuitos nekos.best/waifu.pics (estante de 1 h, no máximo 20 consultas por minuto, pausa automática em falha; desligue com `FUN_ANIME_GIFS=off`), depois as fotos de lobo licenciadas e, por fim, só o texto. Nenhuma interação gasta WoK Coins nem usa IA.
- **Painel**: `require("src/fun/domains/interactions").panelSchema()` descreve cada interação (modo, consentimento, mídia, seção); o painel pode registrar `fun.services.interactionPolicy(chat, tipo)` para desligar comandos por grupo.

## 📊 MEDIDORES — `!menumedidores`

Porcentagens fictícias e divertidas sobre você e a galera. Interruptor: `!medidores on/off` • categoria do menu: `medidor`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!sigma` | `!sigmometro` | Seu nível de lobo sigma | referência |
| `!gadometro` | `!gado` `!gadômetro` | Quanto de gado você tem hoje (brincadeira!) | referência |
| `!inteligente` | `!inteligencia` | Seu nível de inteligência (fictício) | referência |
| `!sortudo` | `!sortometro` | Sua sorte do dia | referência |
| `!chance` | `!chances` | Chance de algo acontecer: !chance @quem de ganhar o dia | referência |
| `!dogolpe` | `!golpe` `!golpemestre` | Seu golpe de mestre em jogos e pegadinhas (só de brincadeira) | referência |
| `!otaku` | `!otakometro` | Seu nível de fã de anime | expansão |
| `!nerd` | `!nerdometro` | Seu nível nerd | expansão |
| `!preguicoso` | `!preguica` `!preguiçoso` | Seu nível de preguiça | expansão |
| `!engracado` | `!engraçado` `!graca` | Seu nível de graça | expansão |
| `!dramatico` | `!drama` `!dramático` | Seu nível de drama | expansão |
| `!misterioso` | `!misterio` | Seu nível de mistério | expansão |
| `!carismatico` | `!carisma` `!carismático` | Seu nível de carisma | expansão |
| `!famoso` | `!fama` | Seu nível de fama | expansão |
| `!caotico` | `!caos` `!caótico` `!caosometro` | Seu nível de caos | expansão |
| `!lendario` | `!lendário` `!nivellendario` | Seu nível lendário | expansão |
| `!poderoso` | `!poder` | Seu nível de poder | expansão |
| `!criativo` | `!criatividade` | Seu nível de criatividade | expansão |
| `!atrasado` | `!atraso` | Seu nível de atraso (de brincadeira!) | expansão |
| `!dorminhoco` | `!sono` `!dormir` | Seu nível de sono | expansão |
| `!tagarela` | `!falador` | Seu nível de tagarelice | expansão |
| `!gamer` | `!jogador` | Seu nível gamer | expansão |
| `!animado` | `!animacao` | Seu nível de animação | expansão |
| `!lobometro` | `!lobômetro` `!lobo` | Quanto de lobo existe em você | referência |
| `!sincerometro` | `!sinceridade` | Seu nível de sinceridade | expansão |
| `!pacienciometro` | `!paciencia` | Seu nível de paciência | expansão |
| `!fofurometro` | — | Seu nível de fofura | expansão |
| `!coragem` | `!corajoso` | Seu nível de coragem | expansão |
| `!lealdade` | `!leal` | Seu nível de lealdade | expansão |
| `!humor` | `!bomhumor` | Seu humor de hoje | expansão |
| `!energia` | `!energizado` | Seu nível de energia | expansão |
| `!sabedoria` | `!sabio` | Seu nível de sabedoria | expansão |
| `!respeito` | `!respeitometro` | Seu nível de respeito | expansão |
| `!popularidade` | `!popular` | Seu nível de popularidade | expansão |
| `!memoria` | `!memorometro` | Seu nível de memória (com @alguém; sem marcação é o minijogo) | expansão |
| `!competitividade` | `!competitivo` | Seu nível de competitividade | expansão |
| `!pontualidade` | `!pontual` | Seu nível de pontualidade | expansão |
| `!protagonista` | `!protagonismo` | Sua energia de protagonista | expansão |
| `!vilao` | `!vilão` | Seu lado vilão (só de brincadeira) | expansão |
| `!aura` | `!auras` | Seus pontos de aura | expansão |
| `!nivelanime` | `!animelevel` | Seu nível de personagem de anime | expansão |
| `!niveldeus` | `!divino` | Seu nível divino na mitologia da matilha (fictício) | expansão |
| `!sortedomomento` | `!sortemomento` | Sua sorte AGORA (muda a cada 3 horas) | expansão |

## 🏅 RANKINGS — `!menurankings`

Rankings de brincadeira e de estatísticas reais. Interruptor: `!rankings on/off` • categoria do menu: `classificacao`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!rankotaku` | — | Ranking de brincadeira: otakômetro | expansão |
| `!ranksigma` | — | Ranking de brincadeira: sigmômetro | expansão |
| `!rankgado` | — | Ranking de brincadeira: gadômetro | expansão |
| `!ranksorte` | — | Ranking de brincadeira: sortômetro | expansão |
| `!rankinteligente` | — | Ranking de brincadeira: inteligênciômetro | expansão |
| `!ranknerd` | — | Ranking de brincadeira: nerdômetro | expansão |
| `!rankgamer` | — | Ranking de brincadeira: gamerômetro | expansão |
| `!rankengracado` | — | Ranking de brincadeira: engraçômetro | expansão |
| `!rankpreguicoso` | — | Ranking de brincadeira: preguiçômetro | expansão |
| `!rankdramatico` | — | Ranking de brincadeira: dramômetro | expansão |
| `!ranklendario` | `!ranklendarios` | Ranking de brincadeira: nível lendário | expansão |
| `!rankcaotico` | `!rankcaos` | Ranking de brincadeira: caosômetro | expansão |
| `!rankfamoso` | — | Ranking de brincadeira: famosômetro | expansão |
| `!rankcriativo` | — | Ranking de brincadeira: criativômetro | expansão |
| `!ranktagarela` | — | Ranking de brincadeira: tagarelômetro | expansão |
| `!rankdorminhoco` | — | Ranking de brincadeira: sonômetro | expansão |
| `!rankprotagonistas` | `!rankprotagonista` | Ranking de brincadeira: protagonistômetro | expansão |
| `!rankviloes` | `!rankvilao` | Ranking de brincadeira: vilãometro | expansão |
| `!rankaura` | — | Ranking de brincadeira: aurômetro | expansão |
| `!rankcoragem` | — | Ranking de brincadeira: coragem | expansão |
| `!ranklealdade` | — | Ranking de brincadeira: lealdade | expansão |
| `!rankcarisma` | `!rankcarismatico` | Ranking de brincadeira: carismômetro | expansão |
| `!rankenergia` | — | Ranking de brincadeira: energômetro | expansão |
| `!rankmemes` | — | Ranking de brincadeira: memômetro | expansão |
| `!rankrespeito` | — | Ranking de brincadeira: respeitômetro | expansão |
| `!ranksabedoria` | — | Ranking de brincadeira: sabedoria | expansão |
| `!rankpontualidade` | — | Ranking de brincadeira: pontualômetro | expansão |
| `!ranklobometro` | `!rankloboninterior` | Ranking de brincadeira: lobômetro | expansão |
| `!rankamizade` | `!rankamigos` | Ranking real: amizades aceitas no grupo (!amizade e !amizadeeterna). | expansão |
| `!rankparticipacao` | `!rankmensagens` | Ranking real: mensagens enviadas neste grupo. | expansão |
| `!rankvitorias` | — | Ranking real: vitórias nos minijogos, duelos e arena do grupo. | expansão |
| `!rankconquistas` | — | Ranking real: conquistas desbloqueadas pelo sistema de progressão. | expansão |
| `!rankcompetitivo` | — | Ranking real: pontos de arena (vitória = 3), duelos (2) e minijogos (1). | expansão |
| `!topgp` | `!topgrupo` | Os campeões do dia no grupo: categorias de brincadeira e participação real | referência |

## 🔮 SORTE & PREVISÕES — `!menuprevisoes`

Sorte do dia, oráculo, destino, nomes e títulos. Interruptor: `!previsoes on/off` • categoria do menu: `fortuna`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!sortehoje` | `!sortedodia` | Revelar a sorte do dia de alguém | expansão |
| `!biscoitodasorte` | `!biscoito` | Quebrar um biscoito e ler a mensagem | referência |
| `!futuro` | `!previsaofutura` | Gerar uma previsão fictícia | expansão |
| `!profecia` | `!profeta` | Criar uma profecia divertida | expansão |
| `!superpoder` | `!poderes` | Sortear um poder sobrenatural | expansão |
| `!elemento` | `!elementos` | Sortear uma afinidade elemental | expansão |
| `!classe` | `!classerpg` | Sortear uma classe de RPG | expansão |
| `!animal` | `!animalsimbolico` | Sortear um animal simbólico | referência |
| `!espiritolobo` | `!lobo-espirito` `!lobospirito` | Sortear um tipo de lobo espiritual | expansão |
| `!reencarnacao` | `!vidapassada` | Sortear uma identidade fictícia de outra vida | expansão |
| `!universoparalelo` | `!paralelo` | Gerar uma versão alternativa do participante | expansão |
| `!nomeanime` | `!nomedeanime` | Gerar um nome de personagem de anime (original) | expansão |
| `!nomelobo` | `!nomedolobo` | Gerar um nome personalizado de lobo | expansão |
| `!titulo` | — | Conceder um título fictício (use "titulo usar ID" para o título da loja) | referência |
| `!destino` | `!meudestino` | Sortear um destino imaginário | expansão |
| `!oraculo` | `!bolacristal` | Fazer uma pergunta e receber uma resposta simbólica | expansão |

## 🎞️ ENTRETENIMENTO — `!menumultimidia`

Memes, GIFs de lobo, fofura, curiosidades e mais. Interruptor: `!multimidia on/off` • categoria do menu: `entretenimento`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!meme` | — | Meme aleatório com imagem temática | expansão |
| `!memegato` | — | Meme de gato | expansão |
| `!memecachorro` | — | Meme de cachorro | expansão |
| `!memelobo` | — | Meme de lobo | expansão |
| `!memeanime` | — | Meme com reação de anime | expansão |
| `!trocadilho` | — | Um trocadilho para rir (ou gemer) | expansão |
| `!curiosidade` | `!curiosidades` | Uma curiosidade sobre lobos e o mundo | expansão |
| `!fatoaleatorio` | `!fatorandom` | Um fato aleatório sobre qualquer assunto | expansão |
| `!motivacao` | `!motivar` | Uma frase de motivação | expansão |
| `!giflobo` | `!gifdelobo` | Mídia animada de lobo (GIF/vídeo curto) | expansão |
| `!gifanime` | — | GIF de anime (provedor externo opcional) | expansão |
| `!gifengracado` | `!gifengraçado` | Animação engraçada de bichinhos | expansão |
| `!fofura` | `!fofo` | Uma dose de fofura | referência |
| `!paisagem` | `!paisagens` | Uma paisagem bonita | expansão |
| `!artealeatoria` | `!arte` | Uma obra de arte de domínio público | expansão |
| `!figurinhaaleatoria` | `!figaleatoria` | Uma figurinha aleatória feita de uma imagem licenciada | expansão |
| `!midiasocial` | `!midiasfun` | Dono: listar, adicionar e remover links de mídia | expansão |
| `!narrar` | `!narrador` `!narracao` | O narrador dramatiza a frase ou a mensagem respondida | Fase B |
| `!memecontexto` | `!memedocontexto` `!memeassunto` | Meme em texto sobre o assunto da mensagem respondida | Fase B |

## 🃏 CARTAS & COLEÇÕES — `!menucolecoes`

Cartas de 10 raridades, álbuns, trocas e medalhas. Interruptor: `!colecoes on/off` • categoria do menu: `baralho`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!colecao` | `!minhacolecao` `!collection` | Seu progresso de cartas, álbuns e fichas | expansão |
| `!cartas` | `!abrircartas` `!pacote` | Abrir o pacote grátis do dia (ou com fichas) | expansão |
| `!cartalobo` | `!cartadelobo` | Sortear 1 carta de lobo, floresta, céu ou lenda (1 ficha) | expansão |
| `!cartaanime` | `!cartadeanime` | Sortear 1 carta de guerreiro de anime (1 ficha) | expansão |
| `!minhascartas` | `!inventariocartas` `!cartasinventario` | Listar as cartas que você tem | expansão |
| `!trocarcartas` | `!trocarcarta` | Propor uma troca de cartas (a pessoa aceita) | expansão |
| `!albuns` | — | Progresso dos álbuns e lista de cada álbum | expansão |
| `!raridades` | `!raridade` | As 10 raridades, suas chances e seu progresso | expansão |
| `!medalhas` | `!medalha` | Medalhas conquistadas jogando e participando | expansão |
| `!trofeus` | — | Troféus de eventos e campeonatos (!trofeus diversao) | expansão |
| `!conquistas` | — | Medalhas e troféus da diversão (!conquistas diversao) | expansão |
| `!exibirtitulo` | `!titulosdiversao` `!meustitulos` | Escolher o título que aparece no seu perfil | expansão |
| `!perfildiversao` | `!perfilfun` `!perfilsocial` | Seu perfil de diversão: vínculos, cartas, medalhas e jogos | expansão |
| `!estatisticasjogos` | `!statsjogos` `!estatisticasfun` | Estatísticas dos seus jogos e eventos | expansão |

## 🧩 MINIJOGOS — `!menuminijogos`

Charadas, lógica, sudoku, labirinto e mais. Interruptor: `!minijogos on/off` • categoria do menu: `jogos`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!termo` | `!palavrasecreta` | Descubra a palavra secreta de 5 letras | expansão |
| `!adivinheemoji` | `!emojis` | Interprete sequências de emojis | expansão |
| `!adivinheanime` | — | Descubra o anime por pistas originais | expansão |
| `!adivinhefilme` | — | Descubra o filme por pistas originais | expansão |
| `!adivinhepersonagem` | — | Descubra o personagem por pistas originais | expansão |
| `!charada` | `!charadas` | Resolva cinco charadas populares | expansão |
| `!logica` | `!raciocinio` | Descubra o próximo número da sequência | expansão |
| `!labirinto` | `!maze` | Encontre a saída do labirinto | expansão |
| `!sudoku` | — | Preencha a grade sem repetir números | expansão |
| `!verdadeirooufalso` | `!vouf` `!verdadeirofalso` `!vof` | Responda se cada afirmação é verdadeira ou falsa | expansão |

## ⚔️ ARENA MULTIPLAYER — `!menuarena`

Partidas entre membros com convite, turnos e placar. Interruptor: `!multiplayer on/off` • categoria do menu: `arenas`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!jogodavelha` | — | Três em linha no tabuleiro 3×3 | expansão |
| `!damas` | — | Damas brasileiras: captura obrigatória e dama voadora | expansão |
| `!xadrez` | — | Xadrez completo com todas as regras (lances em coordenadas) | expansão |
| `!batalhanaval` | — | Frota secreta 8×8: 5 navios (4, 3, 3, 2 e 2 casas) | expansão |
| `!pedrapapeltesoura` | — | Melhor de três, com escolhas secretas no privado | expansão |
| `!conecte4` | `!connect4` `!ligue4` `!conectequatro` | Ligue quatro peças em linha, coluna ou diagonal | expansão |
| `!trivia` | — | Quem responder certo primeiro marca o ponto | expansão |
| `!domino` | — | Dois jogadores, 28 peças e mão secreta (!mao) | expansão |
| `!uno` | — | Cartas coloridas para dois, com mão secreta (!mao) | expansão |
| `!corridalobos` | `!corridadelobos` | Duas alcateias disputam quem chega primeiro à toca | expansão |
| `!corridacarros` | `!corridadecarros` | Gerencie nitro e motor para cruzar a linha primeiro | expansão |
| `!duelomatematico` | — | Resolva a conta antes do adversário | expansão |
| `!duelodeemojis` | — | Descubra primeiro o que os emojis representam | expansão |
| `!duelodecharadas` | — | Resolva a charada antes do adversário | expansão |
| `!duelodepalavras` | — | Desembaralhe a palavra primeiro | expansão |
| `!batalhadememes` | — | Cada lobo escreve uma legenda e o grupo vota | expansão |
| `!desistir` | `!abandonarpartida` | Desistir da sua partida atual | expansão |
| `!mao` | `!minhamao` `!maosecreta` | Receber no privado sua mão ou frota secreta | expansão |
| `!partida` | `!mesa` `!partidaatual` | Ver a mesa da sua partida ou as partidas do grupo | expansão |
| `!partidas` | `!historicopartidas` `!minhaspartidas` | Histórico das partidas da arena | expansão |
| `!placararena` | `!rankarena` `!placarpartidas` | Placar da arena (vitórias, empates e derrotas) | expansão |

## 🎉 BRINCADEIRAS COLETIVAS — `!menucoletivas`

Jogos para o grupo todo: verdade, lobisomem, bingo.... Interruptor: `!coletivas on/off` • categoria do menu: `festa`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!verdade` | — | Uma pergunta sincera para você ou para quem você marcar | expansão |
| `!desafio` | — | Uma missão divertida e segura para você ou para quem você marcar | expansão |
| `!eununca` | `!eununcafiz` | Todos respondem se já fizeram ou nunca fizeram | expansão |
| `!quemmais` | `!quemehmais` `!maisprovavel` | Votação divertida: quem do grupo é mais provável de... | expansão |
| `!quemsoueu` | — | Descubra o personagem, anime ou filme com poucas pistas | expansão |
| `!impostor` | — | Todos recebem a palavra secreta, menos o impostor: descubra quem é | expansão |
| `!lobisomem` | — | A vila contra os lobisomens: noites secretas, dias de votação | expansão |
| `!batataquente` | `!batata` | Passe a batata antes que ela exploda: o último de pé vence | expansão |
| `!detetive` | — | Quem fez o quê, onde? Descarte pistas e acuse o culpado | expansão |
| `!telefone` | `!telefonesemfio` | Frase vira emojis, emojis viram frase... e no fim a risada | expansão |
| `!historiacoletiva` | — | Cada um escreve uma frase e a história nasce — depois todos votam na melhor | expansão |
| `!escape` | — | Todo o grupo resolve 4 enigmas em 10 minutos para escapar da sala | expansão |
| `!stop` | `!adedonha` | Uma letra, quatro categorias: respostas únicas valem 10, repetidas 5 | expansão |
| `!quizgrupo` | `!quizdogrupo` | 8 perguntas de múltipla escolha: quem acerta primeiro leva os pontos | expansão |
| `!enigma` | — | Charadas com dicas progressivas: quanto menos dicas, mais pontos | expansão |
| `!cacatesouro` | `!tesouro` | Cavem o mapa 5×5 seguindo as pistas de quente e frio | expansão |
| `!bingo` | — | Bingo recreativo (sem apostas): cartela 5×5, sorteio automático e grito de bingo | expansão |
| `!olimpiadas` | `!olimpiada` | Quatro provas relâmpago (matemática, palavras, emojis e digitação) com quadro de medalhas | expansão |
| `!torneio` | — | Mata-mata de 4 a 8 jogadores com duelos relâmpago | expansão |
| `!sessao` | `!jogoatual` `!salacoletiva` | Ver (ou cancelar) a brincadeira coletiva do grupo, histórico e placar | expansão |

## 🏆 EVENTOS DA ALCATEIA — `!menueventos`

Desafios, temporada, hall da fama, calendário e aniversários. Interruptor: `!eventosalcateia on/off` • categoria do menu: `liga`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!torneiolendario` | `!torneiodalenda` | O grande mata-mata da alcateia: até 16 jogadores, semifinais e final melhor de 3 | expansão |
| `!eventolobo` | `!eventodolobo` | Eventos temáticos de admin com pontos reais e pódio (!eventolobo regras) | expansão |
| `!festivalalcateia` | `!festival` | Festival de vários dias em que tudo vale ponto | expansão |
| `!campeonatolobo` | `!ligalobo` | Campeonato da arena: vitória 3, empate 1, derrota 0 | expansão |
| `!desafiododia` | `!desafiodiario` | O desafio de hoje, seu progresso e quem já cumpriu | expansão |
| `!desafiosemanal` | `!desafiodasemana` | O desafio da semana, seu progresso e quem já cumpriu | expansão |
| `!missaocoletiva` | `!missaodogrupo` | Missão da semana: o grupo inteiro soma para bater a meta | expansão |
| `!temporada` | — | Classificação da temporada do mês e pódio da anterior | expansão |
| `!placar` | — | Placar geral: temporada, eventos, coletivas e arena | expansão |
| `!halldafama` | `!salaodafama` | Campeões de eventos, temporadas e torneios | expansão |
| `!recordesalcateia` | `!recordesdaalcateia` | Recordes reais da alcateia em jogos e eventos | expansão |
| `!premiacao` | — | Últimos campeões e premiações virtuais (admins entregam) | expansão |
| `!calendarioeventos` | `!agendaeventos` | Eventos ativos, agendados e os que acontecem sempre (e os aniversários dos próximos 7 dias) | expansão |
| `!aniversario` | `!niver` `!meuaniversario` | Cadastrar o seu aniversário (só dia e mês) e ganhar parabéns no dia | Fase B |
| `!aniversariantes` | `!aniversarios` `!nivers` | Aniversariantes de hoje, dos próximos 30 dias ou de um mês | Fase B |
| `!aniversariogrupo` | `!nivergrupo` `!idadegrupo` | Quando o grupo nasceu, a idade e o próximo aniversário | Fase B |
| `!cartaoaniversario` | `!cartaoniver` `!cartaoparabens` | Cartão de aniversário em imagem, feito na hora | Fase B |

## Como funcionam as brincadeiras coletivas

- **Uma sala pesada por grupo** (impostor, lobisomem, torneio, quiz, bingo...) e uma sala por vez de cada brincadeira leve (verdade, desafio, eu nunca, quem é mais). Quem abre uma sala não consegue abrir mais de 4 em 30 minutos, e `!sessao cancelar` (autor ou admin) libera o grupo.
- **Salas com lobby** (`entrar`, `sair`, `iniciar`): impostor, lobisomem, telefone sem fio, história coletiva, torneio e torneio lendário. As demais são abertas: quem responder já participa.
- **Papéis secretos por mensagem privada** (impostor, lobisomem, telefone sem fio): se o WhatsApp não entregar o privado de alguém, o grupo é avisado para mandar uma mensagem ao bot e pedir o papel de novo.
- **Prazos e persistência**: cada fase tem relógio; o estado fica no SQLite (`fun_sessions`) e sobrevive a reinício do bot. Fases vencidas são encerradas por um varredor de 10 s e também no primeiro comando seguinte do grupo.
- **Sem spam**: erros, votos e respostas de baixo valor viram só uma reação do WhatsApp; menções de texto livre são removidas; quem responde errado não gera mensagem.
- **Estatísticas e troféus**: `coletivas_jogadas`, `coletivas_vitorias` e `coletiva_<jogo>_vitorias` por grupo, além de troféus (detetive, fuga perfeita, bingo, torneio, olimpíadas...). `!sessao historico` e `!sessao placar` mostram o que aconteceu.
- **Sem aposta**: bingo, torneios e todo o resto valem só pontos, estatísticas e troféus virtuais.

## Como funcionam os eventos da alcateia

- **Automáticos** (criados sozinhos, uma vez por período, se a categoria `eventosalcateia` estiver ligada): desafio do dia, desafio semanal, missão coletiva da semana e temporada do mês. Os anúncios saem em **uma** mensagem só, na primeira atividade do dia ou da semana, e no fim.
- **Iniciados por admins**: `!eventolobo` (predefinições `duelos`, `mentes`, `festa`, `social`), `!festivalalcateia` e `!campeonatolobo` (vitória 3, empate 1, derrota 0) e `!torneiolendario`. Dá para `agendar` com data e hora de Brasília, `encerrar` antes do prazo e `cancelar`. Um evento de cada tipo por vez, no máximo 4 por semana por grupo, de 1 hora a 14 dias.
- **Pontos vêm de ações reais** (vitórias e partidas da arena, minijogos, brincadeiras coletivas, interações, torneios...), com **limite diário por tipo de ação e por pessoa**, então repetir comandos à toa não rende nada.
- **Recompensas só virtuais**: troféus exclusivos (Campeão do Dia/Semana/Evento/Festival/Campeonato/Temporada, Missão Cumprida, Campeão Lendário), fichas de carta e vaga no hall da fama. Nada mexe em moedas, economia, RPG ou Guerra entre Alcateias.
- **Temporada**: pódio com mínimo de 10 pontos; ao virar o mês, abre outra e a anterior fica em `!temporada anterior` e no `!halldafama`.
- **Premiação manual** (`!premiacao dar ficha|trofeu @pessoa`): só admins, no máximo 3 fichas por vez e apenas troféus de evento; tudo fica registrado no histórico.

## Como funcionam os aniversários (Fase B)

- **Cadastro voluntário**: cada pessoa cadastra só o próprio aniversário (`!aniversario 25/12` ou `!aniversario 25 de dezembro`). O ano nunca é guardado; se alguém digitar, ele é ignorado. Vale só no grupo onde foi feito.
- **Apagar**: `!aniversario remover` apaga o seu. Admins podem apagar o de outra pessoa (`!aniversario remover @pessoa`), mas ninguém cadastra a data de outro.
- **Parabéns automáticos**: uma rotina diária do agendador central, às 9h de Brasília. Sai uma mensagem por grupo, marcando quem faz aniversário e ainda está no grupo. Cada pessoa recebe no máximo uma vez por ano, mesmo com reinícios. Se o bot estava desligado ou sem conexão às 9h, a mensagem sai quando ele conectar (até as 22h do mesmo dia). Se o envio falhar, nada fica marcado e a próxima tentativa manda.
- **Chaves**: os parabéns automáticos vêm ligados e os admins desligam com `!aniversario auto off`. O aviso do aniversário do grupo (data de criação informada pelo WhatsApp) vem desligado e liga com `!aniversariogrupo auto on`. Nada sai com `!eventosalcateia off`, com as brincadeiras desligadas ou com o bot pausado no grupo.
- **29 de fevereiro**: comemorado em 28/02 nos anos que não são bissextos.
- **Cartão**: `!cartaoaniversario [@pessoa]` desenha a imagem no próprio servidor (sharp), sem API. O nome vem do apelido escolhido pela pessoa (`!apelidofun`) ou do nome de quem pediu. A legenda leva o texto completo. Não foi conferido na Bronxys: se o servidor não tiver fontes instaladas, a imagem pode sair sem as letras, mas o texto da legenda continua.

## Apelido, narrador e meme do contexto (Fase B)

- **`!apelidofun`**: só a própria pessoa escolhe o seu (2 a 24 caracteres). Ficam de fora links, marcações, números de telefone e palavrões, tanto os de uma lista básica quanto os que os admins cadastraram no `!palavrao`. `sortear` gera um apelido de lobo; `lista` mostra os do grupo; `remover` apaga. O apelido aparece no cartão, nos parabéns e no narrador.
- **`!narrar`** e **`!memecontexto`**: trabalham só com o texto escrito no comando ou com a mensagem respondida. Nenhum texto de conversa fica guardado. Se a mensagem respondida for de alguém que saiu das brincadeiras (`!bloquearinteracoes`), o comando recusa. O meme do contexto reconhece assuntos comuns (sono, fome, trabalho, estudo, dinheiro, futebol, amor, internet, jogos, clima, grupo quieto, segunda-feira). Fora deles, usa formatos clássicos com a frase.
- **`!piada`** e **`!parabenizar`** já existiam e continuam iguais.

## Mídias

Cada comando visual escolhe uma mídia de um **grupo** temático de lobo: `uivo`, `matilha`, `carinho`, `filhotes`, `dormindo`, `olhar`, `neve`, `corrida`, `retrato`, e também `gato`, `cachorro`, `paisagem` e `arte`. As fontes, em ordem:

1. **Semente curada** (`src/fun/media/wolf-media.json`): imagens de lobo da Wikimedia Commons com autor, licença (CC0, domínio público, CC BY ou CC BY-SA) e página de origem. O crédito segue na legenda. Itens por grupo hoje: uivo 14, retrato 9, olhar 6, filhotes 7, neve 4, matilha 7, carinho 2, dormindo 1, corrida 1.
2. **Links do dono** (`!midiasocial adicionar GRUPO URL [crédito]`): só `https`, endereço público, tamanho e tipo checados no download. Use apenas mídia sua ou com licença que permita o uso.
3. **Arquivos locais** em `src/assets/social/<grupo>/` (`.mp4`, `.webm`, `.gif`, `.jpg`, `.png`, `.webp`).
4. **Provedor de GIFs de anime** opcional (nekos.best) só para `!gifanime` e `!memeanime`, desligável com `FUN_ANIME_GIFS=off`.

Vídeos e GIFs passam por conversão para MP4 curto (até 8 s, 480 px) e ficam em cache em disco (`data/fun-media-cache`). Se nenhuma mídia estiver disponível ou o download falhar, o comando responde só com texto, sem erro. `FUN_MEDIA=off` desliga toda mídia.

Nenhuma mídia da referência foi reaproveitada.
