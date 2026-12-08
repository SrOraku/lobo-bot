'use strict';

// Conteúdo das brincadeiras de festa. Tudo é leve: nada que humilhe, exponha dados ou exija algo arriscado.
const TRUTHS = Object.freeze([
  'Qual foi a coisa mais engraçada que já aconteceu com você num grupo?', 'Qual música você ouve escondido porque tem vergonha de gostar?', 'Qual é o seu maior medo bobo?',
  'Qual foi o apelido mais estranho que você já teve?', 'Qual é o filme que você já viu mais de cinco vezes?', 'Qual foi o último vídeo que te fez rir alto?',
  'Se pudesse ter um superpoder por um dia, qual seria e o que faria?', 'Qual é a comida que você finge que gosta, mas odeia?', 'Qual foi a maior mentirinha inocente que você já contou?',
  'Qual é o app do celular que você mais usa sem querer admitir?', 'Qual foi o momento mais constrangedor da escola?', 'Qual é o seu talento mais inútil?',
  'Qual personagem de desenho você era na infância?', 'Qual foi o presente mais esquisito que você já ganhou?', 'Se você virasse lobo por uma noite, onde uivaria?',
  'Qual é o seu hábito mais estranho antes de dormir?', 'Qual é a sua maior mania de organização (ou desorganização)?', 'Qual foi a última coisa que você pesquisou na internet?',
  'Qual seria o seu nome de super-herói?', 'Que lugar do mundo você mais quer conhecer e por quê?', 'Qual é a coisa mais corajosa que você já fez?',
  'Qual palavra você sempre escreve errado?', 'Qual é o seu doce favorito de todos os tempos?', 'Você prefere acordar cedo ou dormir tarde? Por quê?',
  'Qual foi o melhor conselho que você já recebeu?', 'Qual foi a última vez que você dançou sozinho(a)?', 'Qual é a sua opinião impopular sobre comida?',
  'Qual jogo marcou a sua infância?', 'Qual é a sua lembrança favorita de férias?', 'Se ganhasse um dia livre agora, o que faria?',
  'Qual é a série que você recomendaria para todo mundo aqui?', 'Qual é a sua maior vergonha de karaokê?', 'O que você faria se fosse invisível por uma hora?',
  'Qual foi a maior bobagem pela qual você já brigou?', 'Qual é o seu cheiro favorito?', 'Qual é a coisa mais antiga que você ainda guarda?',
  'Qual foi o sonho mais maluco que você lembra?', 'Qual é a sua gíria preferida?', 'Qual foi a maior bagunça que você já fez na cozinha?',
  'Se tivesse um bicho de estimação mágico, qual seria?', 'Qual é o seu maior orgulho pequeno do dia a dia?', 'Que matéria da escola você mais odiava?',
  'Qual foi a última vez que você chorou de rir?', 'Qual é a sua fantasia de Halloween favorita?', 'Qual é o seu lanche perfeito de madrugada?',
  'Qual é a sua maior teimosia?', 'O que você gostaria que todo mundo soubesse sobre você?', 'Qual foi a coisa mais legal que alguém já fez por você?',
  'Qual é o seu lugar favorito para pensar na vida?', 'Que talento você gostaria de ter de repente?', 'Qual foi a sua primeira ideia de profissão quando criança?',
  'Qual é o emoji que você mais usa?', 'Qual é o hábito de outras pessoas que mais te irrita (sem citar nomes)?', 'Qual lenda ou história de lobo você acha mais incrível?',
  'Qual foi a maior distração que você já teve no meio de uma conversa?', 'Qual é o seu truque para acordar de manhã?', 'Qual é a coisa mais fofa que você já viu?',
  'Qual música você colocaria na trilha da sua vida?', 'Qual foi a última vez que você aprendeu algo novo?',
]);

const DARES = Object.freeze([
  'Mande um áudio de 10 segundos imitando um lobo uivando.', 'Escreva uma frase só com emojis e deixe a galera adivinhar.', 'Mande uma figurinha que descreva o seu dia.',
  'Faça um poema de duas linhas sobre o grupo.', 'Conte uma piada ruim (a pior que souber).', 'Mande um áudio cantando o refrão de uma música sem dizer qual é.',
  'Descreva o grupo usando só três palavras.', 'Mude a sua foto de perfil para um animal por 10 minutos (se quiser).', 'Escreva seu nome de trás para frente e use como apelido por hoje.',
  'Mande a foto de algo azul que esteja perto de você.', 'Invente um slogan para o bot em 10 segundos.', 'Conte um fato curioso que a maioria não sabe.',
  'Fale por uma mensagem inteira sem usar a letra "a".', 'Mande um áudio dizendo um trava-língua três vezes.', 'Escolha alguém e faça um elogio sincero e criativo.',
  'Invente uma receita maluca com três ingredientes aleatórios.', 'Mande uma foto do seu lanche favorito (ou descreva se não tiver).', 'Escreva uma mini-história de três frases sobre um lobo.',
  'Mande um áudio fazendo a sua melhor voz de narrador de documentário.', 'Escolha um filme e resuma em um único emoji.', 'Mande um GIF que combine com o seu humor agora.',
  'Diga três coisas pelas quais você é grato(a) hoje.', 'Faça uma pergunta curiosa para o grupo e responda você mesmo(a) depois.', 'Mande um "bom dia" do jeito mais dramático que conseguir.',
  'Descreva o seu dia como se fosse um jogo de RPG.', 'Invente um nome de banda para o grupo.', 'Faça uma mensagem só com rimas.',
  'Conte qual é o seu "superpoder" no dia a dia.', 'Compartilhe uma música que combine com uma noite de lua cheia.', 'Escreva o que o seu pet (ou um pet imaginário) diria hoje.',
  'Mande um áudio de 5 segundos rindo da forma mais contagiante possível.', 'Desenhe algo simples com emojis (uma casa, uma árvore...).', 'Invente uma lei engraçada para o grupo.',
  'Dê uma nota de 0 a 10 para o dia de hoje e justifique em uma frase.', 'Mande uma foto do céu agora (ou descreva o que vê pela janela).', 'Escreva uma mensagem de incentivo para o próximo da lista.',
  'Fale uma palavra que comece com cada letra do seu nome.', 'Conte o melhor momento da sua semana.', 'Imite o jeito de falar de um personagem e deixe adivinharem.',
  'Mande um áudio contando até 10 em outro idioma (ou inventado).', 'Crie um apelido carinhoso para um membro do grupo (que aceite!).', 'Escreva a previsão do tempo mais absurda que conseguir.',
  'Conte uma habilidade que você gostaria de aprender este ano.', 'Mande uma figurinha de lobo (ou de qualquer animal) e explique por quê.', 'Escreva um anúncio de venda de um objeto qualquer da sua casa.',
  'Elogie a última mensagem enviada no grupo.', 'Invente uma palavra nova e dê o significado.', 'Mande um áudio dizendo "Auuuuu!" com a maior animação possível.',
  'Faça uma lista com seus 3 lanches favoritos, do melhor para o pior.', 'Escreva uma frase motivacional como se fosse um treinador de futebol.', 'Conte o que você faria com um milhão de ... figurinhas.',
  'Recomende um jogo, série ou música para o grupo.', 'Descreva a sua comida favorita sem dizer o nome dela.', 'Faça uma pergunta do tipo "você prefere?" para o grupo.',
  'Escreva um pedido de desculpas dramático para um objeto inocente.', 'Conte uma curiosidade sobre algum animal.', 'Mande uma mensagem em letras maiúsculas e minúsculas alternadas.',
  'Diga o que o grupo precisa neste momento (café, risada, silêncio...).',
]);

const NUNCA = Object.freeze([
  'Eu nunca dormi no ônibus e passei do ponto.', 'Eu nunca esqueci o celular em algum lugar.', 'Eu nunca mandei mensagem para a pessoa errada.', 'Eu nunca comi pizza com ketchup.',
  'Eu nunca fiquei acordado(a) a noite toda jogando.', 'Eu nunca cantei no chuveiro.', 'Eu nunca me perdi numa cidade nova.', 'Eu nunca chorei vendo um desenho.',
  'Eu nunca fingi que entendi uma piada.', 'Eu nunca falei sozinho(a) em voz alta.', 'Eu nunca assisti a uma série inteira em um fim de semana.', 'Eu nunca atrasei para um compromisso importante.',
  'Eu nunca dei risada numa hora errada.', 'Eu nunca derrubei comida na roupa nova.', 'Eu nunca li as instruções antes de montar algo.', 'Eu nunca usei o celular escondido na aula.',
  'Eu nunca me escondi para comer o último pedaço de algo.', 'Eu nunca fui dormir com o tênis calçado.', 'Eu nunca inventei uma desculpa para não sair de casa.', 'Eu nunca viajei de avião.',
  'Eu nunca cheguei cedo demais num lugar.', 'Eu nunca perdi uma partida de propósito.', 'Eu nunca guardei um segredo de aniversário até o fim.', 'Eu nunca tomei sorvete no inverno.',
  'Eu nunca pesquisei meu próprio nome na internet.', 'Eu nunca dancei no meio da rua.', 'Eu nunca tive um sonho em que podia voar.', 'Eu nunca esqueci o aniversário de alguém querido.',
  'Eu nunca usei um apelido ridículo num jogo online.', 'Eu nunca comi doce antes do almoço.', 'Eu nunca falei "tô chegando" ainda em casa.', 'Eu nunca quebrei algo e escondi.',
  'Eu nunca li um livro inteiro de uma vez.', 'Eu nunca recebi um presente que não gostei e sorri mesmo assim.', 'Eu nunca vi um nascer do sol de propósito.', 'Eu nunca soltei pipa.',
  'Eu nunca fiquei sem bateria na hora mais importante.', 'Eu nunca tomei banho de chuva.', 'Eu nunca falei "já vou" e demorei uma hora.', 'Eu nunca bati um recorde em algum jogo.',
  'Eu nunca me emocionei com uma música.', 'Eu nunca dormi durante um filme.', 'Eu nunca virei a noite estudando.', 'Eu nunca ganhei um sorteio.',
  'Eu nunca escrevi uma carta à mão.', 'Eu nunca disse "tô de dieta" e comi logo depois.', 'Eu nunca fiz uma maratona de filmes.', 'Eu nunca andei de bicicleta sem as mãos.',
  'Eu nunca me escondi de alguém só para pregar um susto.', 'Eu nunca falei "boa noite" e fiquei mais duas horas no celular.', 'Eu nunca criei um grupo só para uma ocasião e esqueci dele.',
  'Eu nunca ouvi a mesma música dez vezes seguidas.', 'Eu nunca me enrolei ao contar uma história.', 'Eu nunca ri até chorar com uma figurinha.', 'Eu nunca apostei corrida com um amigo.',
  'Eu nunca sonhei em ser youtuber.', 'Eu nunca uivei para a lua.', 'Eu nunca procurei óculos que estavam na minha cabeça.', 'Eu nunca falei com um animal como se ele entendesse.',
]);

const QUEMMAIS = Object.freeze([
  'dormir no ônibus e passar do ponto', 'esquecer onde deixou o celular', 'chegar atrasado(a) a um encontro', 'rir na hora mais séria', 'virar a noite jogando',
  'ganhar um sorteio', 'fazer amizade com um lobo de verdade', 'ficar famoso(a) na internet', 'cozinhar algo que dá errado', 'responder mensagem só no dia seguinte',
  'ser o(a) mais bagunceiro(a) do grupo', 'sobreviver numa ilha deserta', 'ganhar uma maratona de jogos', 'dar o melhor conselho', 'contar a história mais engraçada',
  'virar um(a) campeão(ã) de xadrez', 'guardar um segredo até o fim', 'esquecer a data de um aniversário', 'adotar mais um bichinho de estimação', 'acordar mais cedo no fim de semana',
  'ser o(a) mais competitivo(a) nos jogos', 'viajar o mundo todo', 'mandar áudios de cinco minutos', 'chorar assistindo a um filme', 'ter um talento escondido',
  'inventar uma gíria nova', 'entrar numa fria e sair rindo', 'perder uma discussão sobre futebol', 'comer o último pedaço de pizza', 'ficar sem bateria na hora errada',
  'virar o(a) líder da alcateia', 'ser o(a) melhor detetive', 'ser o(a) impostor(a) mais convincente', 'dançar no meio da rua', 'esquecer a senha do próprio celular',
  'dormir durante um filme', 'cantar no karaokê com toda a emoção', 'falar sozinho(a) em voz alta', 'inventar uma desculpa criativa', 'rir da própria piada',
  'ganhar no jogo da velha', 'ter o melhor gosto musical', 'ser o(a) mais organizado(a)', 'ter a risada mais contagiante', 'ser o(a) mais curioso(a)',
  'dar bom dia com mais animação', 'ficar de olho no grupo o tempo todo', 'sumir do chat e voltar com 300 mensagens', 'fazer uma pergunta que ninguém sabe responder', 'virar lenda da alcateia',
]);

// Pistas de "quem sou eu": reaproveita os bancos do arcade (personagens, animes e filmes), que já têm três pistas cada.
const CHARACTERS = () => ({
  personagem: require('../../games/banks/personagens'),
  anime: require('../../games/banks/anime'),
  filme: require('../../games/banks/filmes'),
});

module.exports = { TRUTHS, DARES, NUNCA, QUEMMAIS, CHARACTERS };

// ── Dedução social e cooperação ──
const IMPOSTOR_CATEGORIES = Object.freeze([
  { name: 'Animais', words: ['leão', 'golfinho', 'coruja', 'tartaruga', 'lobo', 'girafa', 'pinguim', 'cavalo', 'abelha', 'raposa'] },
  { name: 'Comidas', words: ['pizza', 'brigadeiro', 'lasanha', 'sushi', 'pipoca', 'feijoada', 'sorvete', 'tapioca', 'hambúrguer', 'pastel'] },
  { name: 'Lugares', words: ['praia', 'biblioteca', 'aeroporto', 'hospital', 'cinema', 'montanha', 'floresta', 'museu', 'estádio', 'circo'] },
  { name: 'Profissões', words: ['médico', 'professor', 'bombeiro', 'cantor', 'padeiro', 'astronauta', 'jardineiro', 'piloto', 'detetive', 'cozinheiro'] },
  { name: 'Objetos', words: ['guarda-chuva', 'violão', 'óculos', 'relógio', 'bicicleta', 'mochila', 'espelho', 'lanterna', 'chave', 'travesseiro'] },
  { name: 'Esportes', words: ['futebol', 'natação', 'vôlei', 'skate', 'xadrez', 'boxe', 'surfe', 'ciclismo', 'basquete', 'judô'] },
  { name: 'Natureza', words: ['vulcão', 'cachoeira', 'arco-íris', 'deserto', 'tempestade', 'cometa', 'oceano', 'neve', 'trovão', 'aurora'] },
  { name: 'Filmes e fantasia', words: ['dragão', 'castelo', 'varinha', 'fantasma', 'vampiro', 'sereia', 'robô', 'pirata', 'tesouro', 'bruxa'] },
]);
const SUSPECTS = Object.freeze(['Dona Lobélia', 'Barão Uivo', 'Chef Presas', 'Professora Garra', 'Capitão Focinho', 'Dr. Rabo-de-Raposa', 'Sra. Pelagem', 'Mestre Matilha', 'Tio Ululante', 'Lady Lua']);
const WEAPONS = Object.freeze(['Candelabro', 'Corda', 'Chave inglesa', 'Vaso antigo', 'Adaga de prata', 'Tesoura', 'Livro pesado', 'Pá de jardim', 'Maçã envenenada', 'Estatueta']);
const PLACES = Object.freeze(['Biblioteca', 'Cozinha', 'Jardim', 'Sótão', 'Adega', 'Torre do relógio', 'Estufa', 'Salão de festas', 'Porão', 'Observatório']);
const STORY_STARTS = Object.freeze([
  'Numa noite de lua cheia, um lobo curioso encontrou um mapa antigo.', 'Quando o relógio da torre parou, toda a alcateia percebeu que algo estranho acontecia.',
  'Era uma vez uma floresta onde as árvores sussurravam segredos.', 'O bot acordou de manhã e descobriu que todas as figurinhas tinham sumido.',
  'Ninguém imaginava que a velha cabana escondia um portal para outro mundo.', 'No dia em que o grupo ganhou um tesouro, começou a maior confusão da história.',
  'Um uivo distante anunciou a chegada de um visitante misterioso.', 'A alcateia decidiu fazer uma viagem, mas o mapa estava de cabeça para baixo.',
  'Havia um castelo no alto da montanha e uma chave perdida no fundo do lago.', 'Tudo começou quando alguém clicou no botão que dizia "não aperte".',
]);
const PHRASES = Object.freeze([
  'O lobo uivou para a lua enquanto comia pipoca', 'A raposa pulou a cerca para salvar o bolo de aniversário', 'Três gatos dançaram samba na chuva de verão',
  'O pirata escondeu o tesouro debaixo da cama da vovó', 'A tartaruga ganhou a corrida de patinete', 'O dragão cozinhou macarrão para toda a vila',
  'Uma baleia voou de balão até a cidade vizinha', 'O astronauta esqueceu o lanche na lua', 'A coruja ensinou matemática para os pinguins',
  'O robô aprendeu a tocar violão e fez um show', 'A princesa trocou a coroa por um skate', 'O cachorro dirigiu o ônibus da escola em silêncio',
  'Os morcegos abriram uma sorveteria na caverna', 'O mágico transformou a chuva em confete', 'A girafa precisou de uma escada para tomar banho',
  'O fantasma ficou com medo do próprio reflexo', 'A abelha rainha organizou um baile de máscaras', 'O urso preguiçoso ganhou a maratona por engano',
  'Um tubarão vegetariano abriu uma loja de saladas', 'O sapo cantor lotou o teatro da lagoa', 'A bruxa perdeu a vassoura e foi de bicicleta',
  'O bombeiro salvou o bolo que estava pegando fogo', 'O vento levou o chapéu do rei até a montanha', 'A alcateia fez um piquenique debaixo da lua cheia',
]);
const CIPHER_WORDS = Object.freeze(['lobo', 'floresta', 'matilha', 'uivo', 'lua', 'aurora', 'tesouro', 'caverna', 'segredo', 'montanha', 'estrela', 'aventura', 'raposa', 'coruja', 'castelo']);

module.exports = { ...module.exports, IMPOSTOR_CATEGORIES, SUSPECTS, WEAPONS, PLACES, STORY_STARTS, PHRASES, CIPHER_WORDS };
