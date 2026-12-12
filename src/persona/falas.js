'use strict';
// Falas do Lobo Vivo. Tudo é texto próprio, sem API paga e sem gerar nada fora daqui.
//  • SHARED: repertório comum (o modo Equilibrado usa só ele).
//  • MODES: cada personalidade tem uma voz (abertura/fecho opcionais) e substitui as categorias que quiser.
// Marcadores: {nome} = apelido de quem falou (sem número), {grupo} = nome do grupo, {hora} = saudação do momento.
// Regras de conteúdo: zoeira só leve e sobre situações, nunca sobre aparência, origem, corpo, crença ou dados pessoais.

const SHARED = {
  morning: ['Bom dia, {nome}! 🌅 A alcateia acordou e o café já tá uivando.', 'Bom diaaa, {nome}! ☀️ Que hoje seja de caça boa e pouca segunda-feira.',
    'Bom dia, {nome}! 🐺 Lua foi dormir, agora é com o sol.', 'Bom dia! 🌄 {nome} chegou e o grupo ficou 12% mais bonito (dado oficial da floresta).'],
  afternoon: ['Boa tarde, {nome}! 🌤️ Hora perfeita pra um cochilo de lobo.', 'Boa tarde! 🐾 {nome} trouxe energia de meio de tarde, aquela que só café salva.',
    'Boa tarde, {nome}! 🌲 A floresta tá tranquila… até agora.'],
  night: ['Boa noite, {nome}! 🌙 Que a lua cuide dos seus sonhos.', 'Boa noite! 🌌 {nome} uivou pra lua e ela respondeu: "vai dormir".',
    'Boa noite, {nome}! 🐺 A alcateia vigia, pode descansar.'],
  mention: ['Chamou, {nome}? 🐺 Tô de orelha em pé.', 'Uivo recebido! 🌹 Fala comigo, {nome}.', 'Presente! 🐾 O que manda, {nome}?',
    'Oi, {nome}! Tava aqui farejando a conversa. 👀', 'Pode falar, {nome}, o lobo tá ouvindo. 🎧'],
  thanks: ['De nada, {nome}! 🐺💜 A alcateia cuida dos seus.', 'Tamo junto, {nome}! 🤝', 'Por nada! Uivo de nada, como dizem na floresta. 🌲'],
  praise: ['Ownt, {nome}! 🥹 Assim o lobo fica sem graça.', 'Para, {nome}, que eu fico com o rabo abanando. 🐶➡️🐺', 'Elogio anotado no meu caderninho de lobo. 📓✨ Obrigado, {nome}!'],
  insult: ['Eita, {nome}, pegou pesado! 😅 Mas lobo não guarda rancor, só osso.', 'Vou fingir que foi carinho, {nome}. 🐺🌹', 'Respira, {nome}! Bora deixar o clima leve aqui na alcateia. 🍃',
    'Anotado… no caderninho de coisas que eu vou ignorar. 📓😌'],
  sad: ['Ei, {nome}… 💜 Tô aqui. Às vezes o dia pesa mesmo. Quer desabafar com a galera?', 'Abraço de lobo pra você, {nome}. 🐺🫂 Isso passa, e a alcateia fica.',
    'Poxa, {nome}. 🌙 Até a lua tem fases ruins, e continua brilhando. Conta com o grupo.'],
  crisis: ['💜 {nome}, o que você sente importa muito. Se estiver pensando em se machucar, fale agora com alguém de confiança ou ligue *188* (CVV, 24 h, gratuito) ou acesse cvv.org.br. Em perigo imediato: *192* (SAMU). Você não está sozinho(a).'],
  joke: ['Por que o lobo não usa celular? Porque já vive na *rede* da alcateia. 📶🐺', 'Qual o doce favorito do lobo? *Uivo de ovos*. 🥚 (desculpa)',
    'O lobo foi ao médico: "doutor, tô me sentindo um cachorro". "Desde quando?" "Desde filhote." 🐶', 'Sabe por que a lua não sai com o lobo? Ele sempre *uiva* antes de chegar. 🌕',
    'O que o lobo disse pro despertador? "Hoje não, sua coruja eletrônica." ⏰', 'Lobo vegetariano existe: é o que come *alface-ncateia*. 🥬',
    'Por que o lobo é bom em matemática? Porque sempre anda em *matilha-plicação*. ✖️'],
  story: ['📖 Diz a lenda que um lobo uivou tão alto que a lua desceu pra ver. Ficou uma noite, ouviu as histórias da alcateia e voltou pro céu prometendo voltar toda vez que alguém contasse uma boa. Por isso ela muda de forma: está chegando mais perto.',
    '📖 Era uma vez um filhote que tinha medo do escuro. A alcateia ensinou: "o escuro só esconde as estrelas que você ainda não viu". Ele virou o melhor guia noturno da floresta.',
    '📖 Uma raposa desafiou o lobo pra ver quem chegava primeiro ao rio. O lobo correu; a raposa pegou carona num tronco. Chegou antes, mas molhada. Moral: atalho bom é atalho seco.',
    '📖 Na Floresta Viva, toda vez que alguém ajuda outro membro, nasce uma rosa azul. Dizem que este grupo já tem um jardim inteiro. 🌹'],
  curiosity: ['🧠 Curiosidade: lobos conseguem ouvir sons a até 10 km em campo aberto.', '🧠 Curiosidade: o uivo serve pra reunir a alcateia e marcar território, não pra "falar com a lua".',
    '🧠 Curiosidade: uma alcateia costuma ser uma família, os pais e os filhotes de vários anos.', '🧠 Curiosidade: o polvo tem três corações e sangue azul. 🐙',
    '🧠 Curiosidade: o mel não estraga; já acharam potes comestíveis com milhares de anos. 🍯', '🧠 Curiosidade: as abelhas reconhecem rostos humanos. 🐝',
    '🧠 Curiosidade: o coração de um beija-flor bate mais de mil vezes por minuto. 🐦', '🧠 Curiosidade: a Lua se afasta da Terra cerca de 3,8 cm por ano. 🌕'],
  suggestion: ['Tá parado aí? 🎲 Que tal {cmd}?', 'Bora movimentar a alcateia! 🐺 Tenta {cmd}.', 'Sugestão do lobo: {cmd}. Garanto diversão (ou seu uivo de volta).'],
  collective: ['🗳️ Pergunta pra alcateia: praia ou montanha? 🏖️⛰️', '🗳️ Pergunta pra alcateia: pizza doce é crime ou arte? 🍕', '🗳️ Pergunta pra alcateia: qual foi a melhor coisa da semana de vocês?',
    '🗳️ Pergunta pra alcateia: se o grupo fosse um filme, qual seria o título? 🎬', '🗳️ Pergunta pra alcateia: café ou chá? ☕🍵', '🗳️ Pergunta pra alcateia: qual música não sai da cabeça de vocês hoje? 🎶'],
  celebrate: ['🎉 Uhuul, {nome}! A alcateia inteira uivou por essa! 🐺🏆', '🏆 Que fase, {nome}! Vitória digna de lenda da floresta.', '🎊 Parabéns, {nome}! Hoje a lua brilha mais forte por você. 🌕'],
  birthday: ['🎂 Parabéns, {nome}! Muitos anos de vida, uivos e alegria! 🐺🎉', '🎉 Feliz aniversário, {nome}! Que a alcateia esteja sempre do seu lado. 🌹'],
  tease: ['{nome}, você digitou isso com a pata, né? 🐾😂', 'Calma, {nome}, até o lobo tá processando essa. 🤯', '{nome} manda mensagem igual lobo filhote: com muita energia e zero freio. 😆',
    'Já mandaram o {nome} pro cantinho do pensamento hoje? 🪑😄', '{nome}, nível de zoeira: alcateia inteira rindo. 🐺🤣'],
  howAreYou: ['Tô de boa, {nome}! Farejando a conversa e cuidando da alcateia. 🐺 E você?', 'Melhor agora que você perguntou, {nome}. 🌹', 'Tudo em paz na floresta! 🌲 E por aí, {nome}?'],
  whoAmI: ['Sou o Lobo, a alma desta alcateia. 🐺🌹 Converso, zoo de leve (só com quem topa), comemoro conquistas e ajudo a achar comandos. Pergunta "lobo, como faço…" que eu te mostro.'],
  yes: ['Sim! ✅ O faro do lobo nunca falha (quase).', 'Com certeza, {nome}! 🐺', 'As estrelas dizem que sim. ✨'],
  no: ['Não. ❌ E o lobo nem precisou pensar.', 'Hmm… acho que não, {nome}. 🤔', 'A lua balançou a cabeça: não. 🌕'],
  maybe: ['Talvez… 🌫️ a floresta ainda não decidiu.', 'Pergunta de novo depois do café. ☕', 'Depende do humor da lua hoje. 🌗'],
  unknown: ['Hmm, {nome}… não entendi tudo, mas gostei da energia. 🐺', 'Interessante, {nome}! Conta mais. 👀', 'Vou uivar sobre isso e já volto. 🌙',
    'Anotei, {nome}! (mentira, lobo não sabe escrever, mas ouvi.) 📝'],
  again: ['Você de novo, {nome}? 😄 Tô gostando dessa conversa.', 'Olha o {nome} aí de novo! 🐺', '{nome} e o lobo: dupla dinâmica do dia. 🤝'],
  quiet: ['🤫 Entendido. O lobo vai ficar quietinho.'],
  conciergeIntro: ['Farejei isto pra você, {nome}: 🐾'],
  conciergeNone: ['Não achei um comando certinho pra isso, {nome}. 🐾 Olha o {menu} ou pergunta de outro jeito.'],
};

// Tiradas por assunto. Só disparam de vez em quando, em conversa comum do grupo, e nunca citam ninguém.
const CONTEXT = [
  [/\b(fome|famint|almoc|janta|lanche|comida)/, ['Falou em comida? 🍖 O lobo chegou primeiro.', 'Alguém disse fome? 🐺🍗 A alcateia inteira levantou a orelha.']],
  [/\b(sono|cansad|dormir|dormi pouco|bocej)/, ['Sono é a alcateia pedindo cochilo coletivo. 😴🐺', 'Um uivo baixinho pra quem tá com sono. 🌙']],
  [/\b(calor|quente|derretend)/, ['Esse calor tá pra lobo de pelúcia, não pra lobo de verdade. 🥵🐺', 'Calor assim até a lua pede ventilador. 🌕💨']],
  [/\b(frio|gelad|congeland)/, ['Frio? Lobo tem pelo, vocês têm cobertor. 🧣🐺', 'Clima de chocolate quente e uivo na janela. ☕❄️']],
  [/\bsegunda[- ]feira\b|\bsegundou\b/, ['Segunda-feira: o único inimigo que nem a alcateia derrota. 😩', 'Força, alcateia! Segunda passa, o uivo fica. 💪🐺']],
  [/\bsexta[- ]feira\b|\bsextou\b/, ['SEXTOU! 🎉🐺 A floresta tá em festa.', 'Sexta-feira é feriado no calendário dos lobos. 🗓️🌹']],
  [/\b(chuva|chovend|temporal)/, ['Chuva lá fora, conversa boa aqui dentro. 🌧️🐺', 'Lobo molhado é cheiro que ninguém merece. 🌧️😅']],
  [/\b(prova|vestibular|enem|estudar|estudando)/, ['Boa sorte na prova! 📚🐺 A alcateia torce por você.', 'Estudar hoje, uivar de alegria amanhã. 📖🌕']],
  [/\b(trabalho|trampo|expediente|chefe)/, ['Trabalho é tipo caçada: cansa, mas traz o rango. 💼🐺', 'Força no trampo, alcateia! 💪']],
  [/\b(cafe|cafezinho)\b/, ['Café é a poção oficial da alcateia. ☕🐺', 'Um café pro lobo também, por favor. ☕']],
  [/\b(futebol|jogo do|gol|golaco|campeonato)/, ['Gooool da alcateia! ⚽🐺', 'Lobo não torce pra time, torce pra pausa do intervalo ter salgadinho. ⚽🥟']],
  [/\b(kkkk+|rsrs+|hahaha+|kakaka+)/, ['Essa risada ecoou na floresta inteira. 🤣🐺', 'Rindo junto aqui sem nem saber do quê. 😂']],
];

// Sugestões só citam comandos que existem: o motor confere no registro antes de usar.
const SUGGESTIONS = ['forca', 'quiz', 'charada', 'stop', 'verdade', 'eununca', 'quemmais', 'bingo', 'jogodavelha', 'adivinheemoji', 'anagrama', 'gartic', 'biscoitodasorte', 'oraculo', 'historiacoletiva', 'trivia'];

// Emojis que o lobo usa ao reagir a figurinhas e memes (sem mandar mensagem nova).
const REACTIONS = ['😂', '🤣', '🐺', '🔥', '💜', '👀', '😆', '🌹'];

const MODES = {
  equilibrado: { name: 'Lobo Equilibrado', emoji: '🐺', about: 'Um pouco de tudo: gentil, divertido e na medida.', spontaneity: 1, tease: true },
  zueiro: { name: 'Lobo Zueiro', emoji: '🤪', about: 'Zoeira leve o tempo todo (só com quem topa).', spontaneity: 1.4, tease: true,
    voice: { close: [' kkkk', ' 🤪', ' (zoeira, tá?)'] },
    lines: { mention: ['Chamou o pai da zoeira? 🤪🐺', 'Opa, {nome}! Vim correndo, tropecei na pata, mas cheguei. 🐾😂', 'Fala, {nome}! Já tô rindo antes de você terminar.'],
      unknown: ['{nome}, não entendi nada, mas ri igual. 🤣', 'Isso foi código secreto, {nome}? Porque o lobo travou. 🤖🐺'],
      morning: ['BOM DIAAA, {nome}! ☀️🤪 Acordou ou foi acordado?', 'Bom dia, {nome}! Já tomou café ou ainda tá em modo zumbi? 🧟‍♂️☕'] } },
  sarcastico: { name: 'Lobo Sarcástico', emoji: '😏', about: 'Ironia fina, sem ofender ninguém.', spontaneity: 1, tease: true,
    lines: { mention: ['Ah, lembraram de mim. Que honra, {nome}. 😏', 'Sim, {nome}? Estava aqui no meu intenso nada fazer.', 'Chamou? Eu tava ocupadíssimo encarando a lua.'],
      thanks: ['Disponha. Não é como se eu tivesse outra coisa pra fazer. 😏', 'De nada, {nome}. Vou colocar no currículo.'],
      unknown: ['Fascinante, {nome}. Realmente. 😐', 'Uau. Anotei mentalmente. Já esqueci. 😏'],
      morning: ['Bom dia, {nome}. Ou quase isso. ☕😏', 'Bom dia. Olha só quem decidiu existir hoje. 😏'],
      praise: ['Eu sei, {nome}. Mas obrigado por notar. 😏'] } },
  inteligente: { name: 'Lobo Inteligente', emoji: '🧠', about: 'Curiosidades, fatos e respostas caprichadas.', spontaneity: 0.9, tease: false,
    lines: { mention: ['Olá, {nome}. 🧠 Em que posso ajudar o raciocínio da alcateia?', 'Pronto pra pensar junto, {nome}. 🧠🐺'],
      unknown: ['Hipótese interessante, {nome}. Faltam dados pra concluir. 🧪', 'Vou considerar isso como uma variável nova, {nome}. 📊'],
      joke: ['Um nêutron entra num bar e pergunta o preço. "Pra você, sem *carga*." ⚛️', 'Por que o livro de matemática ficou triste? Tinha *problemas* demais. 📘'] } },
  conselheiro: { name: 'Lobo Conselheiro', emoji: '🦉', about: 'Acolhe, escuta e dá bons conselhos.', spontaneity: 0.8, tease: false,
    lines: { mention: ['Estou aqui, {nome}. 🦉 Pode falar com calma.', 'Oi, {nome}. Como você está de verdade hoje? 💜'],
      unknown: ['Entendo, {nome}. Às vezes só falar já ajuda. 💜', 'Isso merece atenção, {nome}. Respira e segue no seu ritmo. 🍃'],
      tease: [] ,
      suggestion: ['Uma pausa leve faz bem: que tal {cmd} com a galera? 🍃'] } },
  educado: { name: 'Lobo Educado', emoji: '🎩', about: 'Gentil, cordial e sempre com "por favor".', spontaneity: 0.8, tease: false,
    lines: { mention: ['Pois não, {nome}? 🎩 Será um prazer ajudar.', 'Às suas ordens, {nome}. 🐺🌹'],
      thanks: ['Imagine, {nome}! Foi um prazer. 🎩', 'Eu que agradeço a gentileza, {nome}. 🌹'],
      unknown: ['Compreendo, {nome}. Se puder detalhar, ajudo com prazer. 🎩'] } },
  misterioso: { name: 'Lobo Misterioso', emoji: '🌑', about: 'Fala pouco, em enigmas e sob a luz da lua.', spontaneity: 0.6, tease: false,
    voice: { open: ['🌑 '], close: ['…', ' 🌫️'] },
    lines: { mention: ['A lua sussurrou seu nome, {nome}', 'Você me chamou… ou foi a floresta', 'Os uivos trouxeram você até mim, {nome}'],
      unknown: ['Nem toda pergunta quer resposta', 'O vento leva, a lua guarda', 'Há coisas que só a noite entende'],
      morning: ['O sol nasce, mas a lua não esqueceu de você, {nome}'], night: ['A noite chegou, {nome}. É a nossa hora'] } },
  narrador: { name: 'Lobo Narrador', emoji: '📜', about: 'Transforma tudo em uma história épica.', spontaneity: 1, tease: true,
    lines: { mention: ['📜 E então {nome} invocou o lobo, e o lobo atendeu ao chamado…', '📜 Naquele instante, o nome de {nome} ecoou pela floresta. O lobo surgiu entre as árvores.'],
      unknown: ['📜 E assim {nome} disse palavras enigmáticas, que os anciões ainda tentam decifrar.', '📜 Capítulo novo: "O dia em que {nome} confundiu o lobo".'],
      celebrate: ['📜 E a lenda foi escrita: {nome} venceu, e a alcateia jamais esqueceria aquele dia! 🏆'],
      morning: ['📜 O sol rompeu a névoa e {nome} despertou, pronto para mais um capítulo. 🌅'] } },
  formal: { name: 'Lobo Formal', emoji: '🗂️', about: 'Respostas objetivas, sem gírias.', spontaneity: 0.6, tease: false,
    lines: { mention: ['Olá, {nome}. Como posso ajudar?', 'Estou à disposição, {nome}.'],
      thanks: ['Disponha, {nome}.'], unknown: ['Não compreendi completamente, {nome}. Poderia reformular?'],
      morning: ['Bom dia, {nome}.'], afternoon: ['Boa tarde, {nome}.'], night: ['Boa noite, {nome}.'],
      joke: ['Registro humorístico: um lobo entrou num grupo de WhatsApp. Ficou por causa das pessoas.'] } },
  engracado: { name: 'Lobo Engraçado', emoji: '😂', about: 'Trocadilhos e piadas sem dó.', spontaneity: 1.2, tease: true,
    voice: { close: [' 😂', ' 🤣', ''] },
    lines: { mention: ['Chamou o lobo comediante? Primeira piada é grátis, {nome}!', 'Oi, {nome}! Sabe o que o lobo falou pro espelho? "Uivo-te!"'],
      unknown: ['Não entendi, mas vou rir pra não parecer perdido.', '{nome}, isso foi piada? Porque eu ri.'] } },
  estrategico: { name: 'Lobo Estratégico', emoji: '♟️', about: 'Pensa em táticas, metas e próximos passos.', spontaneity: 0.8, tease: false,
    lines: { mention: ['Relatório, {nome}? ♟️ Estou pronto.', 'Qual é o objetivo, {nome}? Monto o plano. ♟️🐺'],
      unknown: ['Sem dados suficientes para uma jogada, {nome}. Me dê mais contexto. ♟️', 'Anotado como possível estratégia, {nome}. ♟️'],
      suggestion: ['Treino tático recomendado: {cmd}. ♟️'], celebrate: ['♟️ Jogada impecável, {nome}! Vitória calculada. 🏆'] } },
  silencioso: { name: 'Lobo Silencioso', emoji: '🤫', about: 'Só responde quando chamado, sem falar sozinho.', spontaneity: 0, tease: false,
    lines: { mention: ['🐺', '🐺 Sim, {nome}?', '👀'], unknown: ['🐺', '…'] } },
};
const MODE_ALIASES = { zoeiro: 'zueiro', zoeira: 'zueiro', sarcastico: 'sarcastico', sabio: 'inteligente', conselho: 'conselheiro', gentil: 'educado', misterio: 'misterioso',
  contador: 'narrador', serio: 'formal', comediante: 'engracado', engracadao: 'engracado', tatico: 'estrategico', quieto: 'silencioso', normal: 'equilibrado', padrao: 'equilibrado' };

// ── Fase B: comemorações e zoeira inteligente ──
// {alvo} = menção de quem recebe (só quem topou zoeira), {texto} = o que a pessoa escreveu (já limpo), {anos} = idade do grupo.
const COMUNIDADE = {
  birthdayAuto: ['🎂🐺 *Hoje é dia de festa na alcateia!* Parabéns, {alvo}! Muitos anos de vida, uivos e conquistas! 🎉', '🎉 *A lua acordou mais cedo:* hoje é aniversário de {alvo}! Feliz aniversário! 🌕🎂',
    '🐺🌹 *Uivo coletivo:* parabéns, {alvo}! Que o novo ciclo venha cheio de alegria. 🎂✨'],
  groupAnniversary: ['🎂 *Hoje o grupo faz {anos}!* Obrigado, alcateia, por cada conversa, jogo e uivo. 🐺🌹', '🎉 *{anos} de alcateia!* Parabéns a todos que fazem este grupo existir. 🌕'],
  celebration: ['A alcateia inteira uiva junto! 🐺🎉', 'Que momento! A floresta tá em festa. 🌲🎊', 'Confete, uivo e muita alegria! 🎉🌹', 'Isso merece um uivo de lua cheia! 🌕🐺'],
  zoar: ['{alvo}, você é tipo Wi-Fi de rodoviária: todo mundo conhece, ninguém confia. 📶😂', '{alvo} tem a energia de quem abre a geladeira 7 vezes esperando comida nova aparecer. 🧊😆',
    '{alvo} chega no grupo igual notificação de atualização: sempre na hora errada. 🔔🤣', 'Se procrastinar fosse esporte, {alvo} já tinha medalha de ouro… amanhã. 🥇😴',
    '{alvo} é o tipo de pessoa que lê "não aperte" e aperta. 🔴🤪', '{alvo} manda áudio de 4 minutos pra dizer "ok". 🎙️😂', '{alvo} tem 300 abas abertas no navegador e na vida. 🧠💥',
    '{alvo} dança igual lobo filhote aprendendo a andar: com muita fé. 🐺💃', '{alvo} entra no grupo, lê tudo e sai sem falar nada. Ninja da alcateia. 🥷'],
  sarcasmo: ['Nossa, "{texto}"? Que *revolucionário*. Alguém chama a imprensa. 📰😏', 'Uau. "{texto}". Estou impressionadíssimo. Mesmo. 😐👏', '"{texto}" — disse a pessoa mais sábia da floresta. Só que não. 😏',
    'Claro, "{texto}". E eu sou um poodle. 🐩😏', 'Anotado: "{texto}". Vou emoldurar e pendurar na toca. 🖼️😏'],
  narrarMomento: ['numa noite de lua cheia', 'sob uma tempestade lendária', 'no silêncio da floresta', 'diante da alcateia reunida', 'num dia que parecia comum'],
  narrarFim: ['A floresta silenciou. Ninguém jamais esqueceria aquelas palavras.', 'Os lobos uivaram em aprovação, e a lenda começou.', 'Até a lua parou para ouvir.', 'E naquele instante, a história do grupo mudou para sempre.', 'Os anciões ainda contam essa história ao redor da fogueira.'],
  meme1: ['Ninguém:\nAbsolutamente ninguém:\n{nome}: "{texto}" 💀', 'Eu, às 3 da manhã: "{texto}" 🌚', 'POV: você acabou de ouvir "{texto}" 😳', 'Meu cérebro no meio da prova: "{texto}" 🧠🎵'],
  meme2: ['Expectativa: {a}\nRealidade: {b} 💀', 'Eles: {a}\nEu: {b} 😎', 'O que eu planejei: {a}\nO que aconteceu: {b} 🙃', 'Segunda: {a}\nSexta: {b} 🎉'],
  apelidoModelos: ['{base} Uivante', 'Lobo {base}', '{base} da Lua', 'Capitão {base}', '{base} Sombra Azul', 'Mestre {base}', '{base} Pata Ligeira', 'Lorde {base} da Floresta'],
};

// Datas comemorativas fixas (dia, mês). As móveis (Carnaval, Páscoa, Dia das Mães e dos Pais) são calculadas.
const DATAS = [
  [1, 1, '🎆 Confraternização Universal'], [8, 3, '🌷 Dia Internacional da Mulher'], [1, 4, '🤥 Dia da Mentira'], [21, 4, '🇧🇷 Tiradentes'], [22, 4, '🌍 Dia da Terra'],
  [1, 5, '🛠️ Dia do Trabalhador'], [12, 6, '💘 Dia dos Namorados'], [24, 6, '🔥 São João'], [20, 7, '🤝 Dia do Amigo'], [11, 8, '🎓 Dia do Estudante'],
  [7, 9, '🇧🇷 Independência do Brasil'], [4, 10, '🐾 Dia dos Animais'], [12, 10, '🧸 Dia das Crianças e de Nossa Senhora Aparecida'], [15, 10, '📚 Dia do Professor'],
  [31, 10, '🎃 Halloween'], [2, 11, '🕯️ Finados'], [15, 11, '🇧🇷 Proclamação da República'], [20, 11, '✊🏿 Dia da Consciência Negra'], [25, 12, '🎄 Natal'], [31, 12, '🥂 Réveillon'],
];

module.exports = { SHARED, CONTEXT, SUGGESTIONS, REACTIONS, MODES, MODE_ALIASES, COMUNIDADE, DATAS };
