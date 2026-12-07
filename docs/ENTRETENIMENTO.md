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
| `!conselhobiblico` | `!conselho` `!versiculo` | Receber um conselho bíblico (paráfrase com referência) | referência |
| `!ceu` | `!ceudehoje` | Brincadeira temática: o céu de hoje | referência |
| `!inferno` | `!infernodehoje` | Brincadeira temática: pequenos pecados fictícios | referência |
| `!perfilfake` | `!perfilfalso` | Gerar um perfil claramente fictício e humorístico | expansão |

## 💞 INTERAÇÕES — `!menuinteracoes`

Beijo, abraço, namoro, amizade, duelo e mais. Interruptor: `!interacoes on/off` • categoria do menu: `social`.

| Comando | Apelidos | O que faz | Origem |
|---|---|---|---|
| `!beijo` | `!beijar` | Enviar um beijo virtual (a pessoa precisa aceitar) | referência |
| `!abraco` | `!abracar` | Enviar um abraço virtual | referência |
| `!casal` | `!compatibilidade` | Compatibilidade fictícia entre vocês | referência |
| `!casamento` | `!casar` | Pedido de casamento fictício (a pessoa aceita) | referência |
| `!elogio` | `!elogiar` | Enviar um elogio aleatório | referência |
| `!namorar` | `!namoro` | Pedido de namoro fictício (a pessoa aceita) | expansão |
| `!amizade` | `!amigo` | Pedido de amizade (a pessoa aceita) | expansão |
| `!presente` | `!presentear` | Dar um presente virtual | referência |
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
| `!aceitar` | — | Aceitar o pedido mais recente que você recebeu | expansão |
| `!recusar` | — | Recusar o pedido mais recente que você recebeu | expansão |
| `!relacionamento` | `!vinculos` | Ver namoro, casamento e amizades de alguém | expansão |
| `!terminar` | `!divorcio` | Terminar um namoro/casamento fictício ou um vínculo | expansão |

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

_Ainda sem comandos nesta versão._

## 🏆 EVENTOS DA ALCATEIA — `!menueventos`

Desafios, temporada, hall da fama e calendário. Interruptor: `!eventosalcateia on/off` • categoria do menu: `liga`.

_Ainda sem comandos nesta versão._

## Mídias

Cada comando visual escolhe uma mídia de um **grupo** temático de lobo: `uivo`, `matilha`, `carinho`, `filhotes`, `dormindo`, `olhar`, `neve`, `corrida`, `retrato`, e também `gato`, `cachorro`, `paisagem` e `arte`. As fontes, em ordem:

1. **Semente curada** (`src/fun/media/wolf-media.json`): imagens de lobo da Wikimedia Commons com autor, licença (CC0, domínio público, CC BY ou CC BY-SA) e página de origem. O crédito segue na legenda. Itens por grupo hoje: uivo 14, retrato 9, olhar 6, filhotes 7, neve 4, matilha 7, carinho 2, dormindo 1, corrida 1.
2. **Links do dono** (`!midiasocial adicionar GRUPO URL [crédito]`): só `https`, endereço público, tamanho e tipo checados no download. Use apenas mídia sua ou com licença que permita o uso.
3. **Arquivos locais** em `src/assets/social/<grupo>/` (`.mp4`, `.webm`, `.gif`, `.jpg`, `.png`, `.webp`).
4. **Provedor de GIFs de anime** opcional (nekos.best) só para `!gifanime` e `!memeanime`, desligável com `FUN_ANIME_GIFS=off`.

Vídeos e GIFs passam por conversão para MP4 curto (até 8 s, 480 px) e ficam em cache em disco (`data/fun-media-cache`). Se nenhuma mídia estiver disponível ou o download falhar, o comando responde só com texto, sem erro. `FUN_MEDIA=off` desliga toda mídia.

Nenhuma mídia da referência foi reaproveitada.
