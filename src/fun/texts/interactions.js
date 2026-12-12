'use strict';

// Content of the interactions. {a} = who acts, {b} = the target.
// mode: instant (sent right away) | consent (the target must accept) | group (no target).
// mode: playful = cartoon "physical" fun (kick, pillow, pie...): instant for whoever joined the games
//       with !permitirinteracoes, otherwise it becomes a request the target must !aceitar.
// pools: media pools to draw from (see src/fun/media/pools.js); a pool named after the command
//        (src/assets/social/<comando>/ or !midiasocial adicionar <comando> URL) always comes first.
// anime: action of the optional free GIF providers (see src/fun/media/anime.js).
// section: where the command appears in !menuinteracoes.
const BASE = {
  // ── clássicas ──
  beijo: {
    emoji: '😘', title: 'BEIJO', mode: 'consent', relation: null, pools: ['carinho', 'filhotes'], aliases: ['beijar'],
    ask: ['{a} quer dar um beijinho em {b}! 😘', '{a} chegou perto de {b} com um sorriso de lobo apaixonado... 💋', 'A lua testemunha: {a} pede um beijo a {b}! 🌙'],
    done: ['{a} deu um beijo carinhoso em {b}! 💋', 'Sob a lua, {a} e {b} trocaram um beijo de matilha! 🌕💞', '{b} aceitou: o beijo de {a} foi registrado pela alcateia! 😘', 'Os lobos uivaram de emoção: {a} beijou {b}! 🐺💋'],
    declined: ['{b} preferiu não aceitar o beijo de {a}. Respeito é a lei da matilha! 🐺', '{b} deu um "agora não" ao beijo de {a}. Sem climão, lobo(a)! 🌙'],
    self: ['{a} mandou um beijo para o espelho. Narcisismo lunar! 🪞💋'],
  },
  abraco: {
    emoji: '🤗', title: 'ABRAÇO', mode: 'instant', pools: ['carinho', 'matilha'], aliases: ['abracar'],
    done: ['{a} deu um abraço apertado em {b}! 🤗', '{a} envolveu {b} num abraço de matilha! 🐺💞', 'Abraço de urso... ops, de lobo! {a} abraçou {b}! 🫂', '{a} abraçou {b} e o grupo ficou mais quentinho. 🔥', 'Um abraço lunar de {a} para {b}! 🌙🤗'],
    self: ['{a} abraçou a si mesmo. Autocuidado é importante! 🫂'],
  },
  casal: {
    emoji: '💞', title: 'COMPATIBILIDADE', mode: 'compat', pools: ['carinho'], aliases: ['compatibilidade'],
    tiers: ['Os astros pedem calma. 🌫️', 'Amizade com potencial de plot twist. 🌙', 'Tem química lunar rolando! ✨', 'Dupla que a matilha adoraria ver junta! 💞', 'Quase um casal de alcateia! 🐺💕', 'Alma gêmea de lobo! Uivo em dueto garantido! 🌕💘'],
    self: ['{a} é o(a) maior amor da própria vida! 💖'],
  },
  casamento: {
    emoji: '💍', title: 'CASAMENTO', mode: 'consent', relation: 'casamento', pools: ['carinho', 'matilha'], aliases: ['casar'],
    ask: ['{a} está de joelhos pedindo {b} em casamento (de brincadeira)! 💍', 'A alcateia parou: {a} fez o pedido a {b}! 💒', '{a} escreveu o pedido no luar: "{b}, quer se casar comigo?" 🌙💍'],
    done: ['{b} disse SIM! {a} e {b} agora são oficialmente casados (na brincadeira)! 💒🎉', 'Vivas à matilha! {a} 💍 {b} — casamento celebrado sob a lua cheia! 🌕', 'O uivo do casamento ecoou: {a} e {b} se casaram! 🐺💞'],
    declined: ['{b} recusou o pedido de casamento de {a}. Mas a floresta continua linda! 🍂', '{b} não aceitou o casamento com {a}. Coração de lobo se recupera! 💔🐺'],
    self: ['{a} tentou casar consigo mesmo. A cerimônia foi curta! 💍'],
  },
  elogio: {
    emoji: '🌟', title: 'ELOGIO', mode: 'instant', pools: ['matilha', 'retrato'], aliases: ['elogiar'],
    lines: ['{b}, você tem a força de um lobo-alfa e o coração de um filhote! 🐺', '{b} ilumina o grupo como a lua cheia ilumina a floresta! 🌕', '{b} é daquelas pessoas que a matilha agradece por ter! 💛', 'Quando {b} fala, até os lobos fazem silêncio para ouvir. 🌙', '{b} é prova de que gentileza também é superpoder! ✨', 'Se coragem fosse pelagem, {b} seria o lobo mais peludo! 🐾', 'A alcateia fica melhor com {b} por perto! 🧡', '{b} tem um brilho que nem a neblina apaga! 🌟'],
    done: ['{a} elogiou {b}: {line}'],
    self: ['{a} se elogiou: "eu sou incrível!". E é mesmo! 🌟'],
  },
  namorar: {
    emoji: '💘', title: 'NAMORO', mode: 'consent', relation: 'namoro', pools: ['carinho', 'filhotes'], aliases: ['namoro'],
    ask: ['{a} quer namorar {b} (de brincadeira)! 💘', '{a} entregou uma flor a {b} e perguntou: "quer namorar comigo?" 🌹', '{a} uivou baixinho para {b}: "topa um namoro?" 🌙💘'],
    done: ['{b} aceitou! {a} e {b} agora namoram (na brincadeira)! 💑🌹', 'A matilha comemora: {a} 💘 {b} — casal oficial do grupo! 🐺', '{a} e {b} começaram um namoro lunar! 🌙💞'],
    declined: ['{b} recusou o namoro com {a}. Seguimos amigos da matilha! 🐺', '{b} disse "melhor não" para {a}. Sem mágoas, lobo(a)! 🍃'],
    self: ['{a} namora a si mesmo(a). Relação sólida! 💘'],
  },
  amizade: {
    emoji: '🤝', title: 'AMIZADE', mode: 'consent', relation: 'amizade', pools: ['matilha', 'filhotes'], aliases: ['amigo'],
    ask: ['{a} quer ser amigo(a) de {b}! 🤝', '{a} estendeu a pata: "{b}, vamos ser amigos?" 🐾', 'Pedido de amizade de matilha: {a} → {b}! 🐺'],
    done: ['{a} e {b} agora são amigos! A matilha cresceu! 🤝🐺', 'Pacto de amizade selado entre {a} e {b}! 🐾✨', '{b} aceitou a amizade de {a}! Lealdade de lobo! 💛'],
    declined: ['{b} ainda não quer a amizade de {a}. Quem sabe mais tarde! 🌙', '{b} recusou o pedido de {a}. A trilha é longa! 🍂'],
    self: ['{a} é o(a) melhor amigo(a) de si mesmo(a)! 🤝'],
  },
  presente: {
    emoji: '🎁', title: 'PRESENTE', mode: 'instant', pools: ['filhotes', 'matilha'], aliases: ['presentear'],
    gifts: ['uma lua de cristal 🌙', 'um osso dourado 🦴', 'um cobertor de pelúcia 🧸', 'uma rosa da floresta 🌹', 'um colar de estrelas ✨', 'uma caixa de uivos felizes 📦', 'um pergaminho de sorte 📜', 'um biscoito de matilha 🍪', 'uma pena de coruja 🪶', 'um cesto de frutas do bosque 🍓'],
    done: ['{a} presenteou {b} com {gift}! 🎁', '{a} deixou {gift} na toca de {b}! 🐺🎁', 'Presente de lobo: {a} deu {gift} a {b}! 💝'],
    self: ['{a} presenteou a si mesmo com {gift}. Merecido! 🎁'],
  },
  carinho: {
    emoji: '🥰', title: 'CARINHO', mode: 'instant', pools: ['carinho', 'filhotes'], aliases: ['carinhos'],
    done: ['{a} fez um carinho gostoso em {b}! 🥰', '{a} passou a pata com cuidado em {b}. Que fofura! 🐾💞', '{b} recebeu o carinho mais macio do grupo, cortesia de {a}! 🥰', '{a} enviou um carinho de lobo para {b}: sem pressa, sem pressão. 🌙'],
    self: ['{a} fez carinho em si mesmo. Cuidado é amor! 🥰'],
  },
  dancar: {
    emoji: '💃', title: 'DANÇA', mode: 'consent', pools: ['matilha', 'corrida'], aliases: ['danca'],
    ask: ['{a} convidou {b} para dançar sob a lua! 💃🌙', '{a} estendeu a pata: "{b}, aceita esta dança?" 🕺', 'Roda de matilha: {a} chama {b} para o baile! 🐺🎶'],
    done: ['{a} e {b} dançaram até a lua ficar tonta! 💃🕺🌕', 'Pista liberada! {a} e {b} rodopiaram pela floresta! 🎶🐺', '{a} e {b} formaram a dupla mais animada da alcateia! ✨'],
    declined: ['{b} está sem pique para dançar com {a} agora. Fica para a próxima! 🎶', '{b} recusou a dança de {a}. O som continua tocando! 🎵'],
    self: ['{a} dançou sozinho(a) sob a lua. Que performance! 🌙💃'],
  },
  aplaudir: {
    emoji: '👏', title: 'APLAUSOS', mode: 'instant', pools: ['matilha', 'corrida'], aliases: ['palmas', 'aplauso'],
    done: ['{a} aplaudiu {b} de pé! 👏👏👏', 'Salva de palmas para {b}, cortesia de {a}! 👏🐺', '{a} bateu palmas para {b}: a floresta inteira ouviu! 👏🌲', 'Ovação lunar! {a} aplaude {b}! 👏🌕'],
    self: ['{a} aplaudiu a si mesmo. Autoestima em alta! 👏'],
  },
  cumprimentar: {
    emoji: '👋', title: 'CUMPRIMENTO', mode: 'instant', pools: ['matilha', 'retrato'], aliases: ['cumprimento'],
    done: ['{a} cumprimentou {b} com um uivo amistoso! 👋🐺', '{a} acenou para {b}: "e aí, lobo(a)!" 👋', '{a} deu um toque de patas em {b}! 🐾🤝', 'Bom te ver por aqui, {b}! — {a} 🌙👋'],
    self: ['{a} cumprimentou o próprio reflexo. Educação em dia! 👋'],
  },
  cafune: {
    emoji: '😌', title: 'CAFUNÉ', mode: 'instant', pools: ['carinho', 'filhotes'], aliases: [],
    done: ['{a} fez um cafuné caprichado em {b}! 😌', '{b} fechou os olhos com o cafuné de {a}. Paz de lobo! 🌙', '{a} coçou atrás da orelha de {b}. Perna balançando! 🐾😌', 'Cafuné nível filhote de lobo: {a} → {b}! 💤'],
    self: ['{a} fez cafuné em si mesmo. Ficou relaxado! 😌'],
  },
  comemorar: {
    emoji: '🎉', title: 'COMEMORAÇÃO', mode: 'instant', pools: ['matilha', 'corrida'], aliases: ['festejar'],
    done: ['{a} comemorou com {b}! Confete na floresta! 🎉🐺', '{a} e {b} fizeram a festa da alcateia! 🥳', 'Uivo coletivo! {a} comemora com {b}! 🎊🌕', '{a} levantou {b} no ar. Vitória merece festa! 🎉'],
    self: ['{a} comemorou sozinho(a). Qualquer conquista vale festa! 🎉'],
  },
  // ── expansão ──
  cosquinha: {
    emoji: '🤭', title: 'COSQUINHA', mode: 'instant', pools: ['filhotes', 'carinho'], aliases: ['cocegas'],
    done: ['{a} fez cosquinha em {b}! A risada ecoou pela floresta! 🤭', '{b} se contorceu de rir com as cócegas de {a}! 😂🐺', '{a} atacou {b} com cosquinhas de pata! 🐾🤭'],
    self: ['{a} tentou fazer cosquinha em si mesmo. Não funciona, né? 🤔'],
  },
  cutucar: {
    emoji: '👉', title: 'CUTUCADA', mode: 'instant', pools: ['olhar', 'filhotes'], aliases: ['cutucada'],
    done: ['{a} cutucou {b}: "ei, tá aí?" 👉🐺', '{a} deu um cutucão de pata em {b}! 🐾', '{b}, {a} está te cutucando! Responde o lobo! 👀'],
    self: ['{a} cutucou a si mesmo. Ai! 😅'],
  },
  assustar: {
    emoji: '👻', title: 'SUSTO', mode: 'instant', pools: ['uivo', 'olhar'], aliases: ['susto'],
    done: ['BUUU! {a} deu um susto em {b}! 👻 (foi só de brincadeira)', '{a} apareceu atrás de {b} com um uivo: AUUUU! 🐺😱', '{b} pulou três metros com o susto de {a}! 🙀', 'Um vulto na neblina... era {a} assustando {b}! 🌫️👻'],
    self: ['{a} se assustou com o próprio uivo. 🐺😨'],
  },
  imitar: {
    emoji: '🎭', title: 'IMITAÇÃO', mode: 'instant', pools: ['olhar', 'filhotes'], aliases: ['imitacao'],
    done: ['{a} imitou {b} com perfeição: nariz erguido e uivo estilo {b}! 🎭', '{a} tentou imitar {b}. A matilha riu muito! 😂', '{a} fez o "jeitinho" de {b}. Sucesso de público! 🎭🐺', 'Imitação do dia: {a} como {b}! 👏'],
    self: ['{a} imitou a si mesmo. Cópia fiel! 🪞'],
  },
  proteger: {
    emoji: '🛡️', title: 'PROTEÇÃO', mode: 'instant', pools: ['matilha', 'neve'], aliases: ['protecao'],
    done: ['{a} se colocou na frente de {b}: "ninguém encosta em você!" 🛡️🐺', '{a} ergueu um escudo de luar para proteger {b}! 🌙🛡️', 'Lobo guardião {a} vigia {b} esta noite! 🐺✨', '{a} jurou proteger {b} com a força da matilha! 💪'],
    self: ['{a} ergueu um escudo em volta de si. Segurança em primeiro lugar! 🛡️'],
  },
  desafiar: {
    emoji: '⚔️', title: 'DESAFIO', mode: 'consent', pools: ['corrida', 'matilha'], aliases: ['desafio1x1'],
    ask: ['{a} desafiou {b}! Aceita o desafio? ⚔️', '{a} lançou a luva: "{b}, quer encarar?" 🧤', 'Desafio na área: {a} → {b}! 🐺⚔️'],
    tasks: ['quem faz o uivo mais longo no áudio', 'quem escreve a frase mais criativa sobre a lua', 'quem manda o melhor emoji de lobo', 'quem conta a melhor piada em uma frase', 'quem faz a pose mais dramática (descrita em texto)', 'quem inventa o nome mais engraçado para um filhote de lobo'],
    done: ['{b} aceitou! Desafio entre {a} e {b}: {task}! ⚔️', 'Valendo honra de matilha — {a} × {b}: {task}! 🏁'],
    declined: ['{b} não quis encarar o desafio de {a} agora. Sem problemas! 🍃', '{b} recusou o desafio. Fica para outra lua! 🌙'],
    self: ['{a} se desafiou a ser melhor do que ontem. Aceito! 💪'],
  },
  perdoar: {
    emoji: '🕊️', title: 'PERDÃO', mode: 'instant', pools: ['carinho', 'neve'], aliases: ['perdao'],
    done: ['{a} perdoou {b}. A paz voltou à floresta! 🕊️', '{a} soltou a mágoa e perdoou {b}. Maturidade de lobo-alfa! 🌿', 'Perdão concedido: {a} → {b}. Bola pra frente! 🐺💛'],
    self: ['{a} perdoou a si mesmo. Cada dia é uma nova trilha! 🕊️'],
  },
  desculpas: {
    emoji: '🙏', title: 'PEDIDO DE DESCULPAS', mode: 'instant', pools: ['filhotes', 'olhar'], aliases: ['desculpa'],
    done: ['{a} pediu desculpas a {b} com olhinhos de filhote! 🥺🙏', '{a} abaixou as orelhas: "{b}, me desculpa?" 🐺', '{a} trouxe um osso de paz para {b}! 🦴🙏', '"Foi mal, {b}!" — {a}, sinceramente arrependido(a). 🌙'],
    self: ['{a} pediu desculpas a si mesmo. Autoperdão! 🙏'],
  },
  saudade: {
    emoji: '🥹', title: 'SAUDADE', mode: 'instant', pools: ['uivo', 'neve'], aliases: ['saudades'],
    done: ['{a} uivou de saudade de {b}! 🌕🥹', '{a} está com saudade de {b}. Volta pra matilha! 💞', 'A lua lembrou {a} de {b}... saudade batendo! 🌙', '{a} deixou um recado na neblina: "tô com saudade, {b}". 🥹'],
    self: ['{a} sentiu saudade de si mesmo(a). Hora de um autocarinho! 💞'],
  },
  parabenizar: {
    emoji: '🎂', title: 'PARABÉNS', mode: 'instant', pools: ['matilha', 'filhotes'], aliases: ['parabens'],
    done: ['{a} parabenizou {b}! A matilha canta junto! 🎂🎉', 'Parabéns, {b}! — {a} e toda a alcateia! 🥳🐺', '{a} soprou uma vela de lua para {b}! 🎂🌙', 'Que seus uivos sejam sempre felizes, {b}! Parabéns de {a}! 🎊'],
    self: ['{a} se deu parabéns. Merece! 🎂'],
  },
  coroar: {
    emoji: '👑', title: 'COROAÇÃO', mode: 'instant', pools: ['uivo', 'matilha'], aliases: ['coroacao'],
    titles: ['Alfa da Lua', 'Rei(Rainha) da Matilha', 'Guardião(ã) da Floresta', 'Uivador(a) Supremo(a)', 'Lenda do Luar', 'Soberano(a) das Neves'],
    done: ['{a} coroou {b} como {title}! 👑🐺', 'Por decreto de {a}, {b} é agora {title}! 👑✨', 'A matilha se curvou: {b}, {title}! Coroado(a) por {a}! 🌕👑'],
    self: ['{a} se autocoroou. Realeza é atitude! 👑'],
  },
  reverencia: {
    emoji: '🙇', title: 'REVERÊNCIA', mode: 'instant', pools: ['matilha', 'uivo'], aliases: ['reverenciar'],
    done: ['{a} fez uma reverência a {b}! 🙇🐺', '{a} baixou a cabeça em respeito a {b}. Honra de matilha! 🌙', 'Reverência solene: {a} → {b}! ✨🙇', '{a} curvou-se diante de {b}. A alcateia aprova! 👏'],
    self: ['{a} reverenciou a própria jornada. Respeito! 🙇'],
  },
  duelo: {
    emoji: '🤺', title: 'DUELO DE LOBOS', mode: 'consent', pools: ['corrida', 'uivo'], aliases: ['duelar'],
    ask: ['{a} chamou {b} para um duelo de lobos (de brincadeira)! 🤺', '{a} desembainhou as garras: "{b}, topa um duelo?" ⚔️', 'Arena aberta! {a} desafia {b} para um duelo fictício! 🐺'],
    declined: ['{b} guardou as garras: nada de duelo com {a} hoje. 🍃', '{b} recusou o duelo de {a}. A paz venceu! 🕊️'],
    self: ['{a} duelou contra a própria sombra. Empate técnico! 🌑'],
  },
  abracocoletivo: {
    emoji: '🫂', title: 'ABRAÇO COLETIVO', mode: 'group', pools: ['matilha', 'carinho'], aliases: ['abracogeral'],
    done: ['{a} mandou um abraço coletivo para a matilha inteira! 🫂🐺', '{a} abriu os braços para o grupo todo: abraço em massa! 🤗🌕', 'Aviso da alcateia: {a} está distribuindo abraços para todo mundo! 💞'],
  },
  amizadeeterna: {
    emoji: '📜', title: 'AMIZADE ETERNA', mode: 'consent', relation: 'amizade_eterna', pools: ['matilha', 'neve'], aliases: ['pactoeterno'],
    ask: ['{a} quer selar uma amizade ETERNA com {b}! 📜', '{a} escreveu um certificado para {b}: "amigos para sempre?" 🐺', 'Pacto de lobos: {a} propõe amizade eterna a {b}! 🌕'],
    done: ['Certificado emitido! {a} e {b} agora têm amizade eterna! 📜✨', '{b} assinou o pacto! {a} e {b}: amigos para sempre (na brincadeira)! 🐺💛'],
    declined: ['{b} ainda não quer selar uma amizade eterna com {a}. Tudo bem! 🍃', '{b} recusou o pacto de {a}. Amizade comum continua valendo! 🤝'],
    self: ['{a} firmou amizade eterna consigo mesmo. Certificado nº 1! 📜'],
  },
};

// ── expansão 2: zoeira caricata, carinho, celebração e alma de lobo ──
// Tudo virtual e de desenho animado: ninguém se machuca, ninguém fica sujo de verdade.
const EXPANSION = {
  // zoeira caricata (modo playful: precisa de quem participa das brincadeiras ou do !aceitar)
  chute: {
    emoji: '🦶', title: 'CHUTE DE DESENHO', mode: 'playful', pools: ['corrida', 'filhotes'], aliases: ['chutar', 'chutinho'],
    sfx: ['💥 *POF!*', '🌀 *FIUUUN!*', '⭐ *PLIM-PLIM!*', '🎈 *BOING!*', '🥁 *TUM-TSS!*'],
    ask: ['{a} quer dar um chute de desenho animado em {b}. Topa a zoeira? 🦶', '{a} está ensaiando um chutinho de pantufa em {b}! Liberado? 🧦', '{a} chama {b} para uma cena de desenho: um chute de mentirinha! 🎬'],
    done: ['{a} deu um chutinho de pantufa em {b}, que saiu rodopiando feito pião! 🦶🌀', '{a} chutou {b} para a órbita da lua... e {b} voltou de paraquedas de pétalas! 🌙🪂', 'Chute estilo desenho! {b} voou até a outra margem do rio e voltou surfando numa folha! 🍃', '{a} aplicou o lendário chute-de-algodão em {b}. Dano: zero. Drama: máximo! 🎭', '{b} levou um chute de mentirinha de {a} e saiu quicando igual bola de borracha! 🎈', '{a} chutou {b} tão de leve que até a coruja aplaudiu a técnica! 🦉👏'],
    declined: ['{b} recusou o chute de desenho de {a}. Pantufa guardada! 🧦', '{b} passou a vez na zoeira de {a}. Respeito é lei da matilha! 🐺'],
    self: ['{a} tentou chutar o próprio rabo e ficou girando em círculos. Clássico de lobo! 🌀'],
  },
  bater: {
    emoji: '🧽', title: 'BONK DE ESPUMA', mode: 'playful', pools: ['filhotes', 'olhar'], aliases: ['bonk', 'pancadinha'],
    items: ['um jornal de espuma 📰', 'uma baguete de pelúcia 🥖', 'um martelo inflável 🔨', 'um peixe de borracha 🐟', 'uma almofada de lua 🌙', 'um macarrão de piscina 🟢'],
    sfx: ['🔔 *BONK!*', '🧽 *FOFS!*', '🎺 *PÓIN!*', '✨ *PLAFT (de mentirinha)!*'],
    ask: ['{a} quer dar um bonk de brincadeira em {b} com {item}. Aceita a zoeira? 🔨', '{a} está segurando {item} e olhando para {b}... Liberado? 👀'],
    done: ['{a} deu um BONK caricato em {b} com {item}! Só saíram estrelinhas e risadas! ✨', '{b} levou um bonk de {item}, cortesia de {a}. Efeito colateral: crise de riso! 😂', '{a} acertou {b} com {item}. A matilha deu nota 10 para a cena! 🎬', 'Bonk certeiro! {a} usou {item} em {b}, que respondeu com um uivo dramático! 🐺🎭', '{a} bateu de leve em {b} com {item}. Nenhum lobo foi ferido nesta gravação! 🎥'],
    declined: ['{b} não quis entrar na zoeira de {a}. {a} guardou a arma de espuma! 🧽', '{b} recusou o bonk de {a}. Paz na floresta! 🕊️'],
    self: ['{a} deu um bonk na própria testa: "como eu não pensei nisso antes?!" 🤦'],
  },
  tapinha: {
    emoji: '🫳', title: 'TAPINHA', mode: 'playful', pools: ['filhotes', 'matilha'], aliases: ['tapa', 'tapinhas'],
    sfx: ['🫳 *PAT-PAT!*', '💨 *FFFT!*', '🍃 *tic!*'],
    ask: ['{a} quer dar um tapinha de brincadeira em {b}. Topa? 🫳', '{a} preparou a patinha para um tapinha amistoso em {b}! Liberado? 🐾'],
    done: ['{a} deu um tapinha de luva de pelúcia em {b}! 🧤😆', '{a} mandou um tapinha nas costas de {b}: "isso aí, lobo(a)!" 🫳🐺', 'Tapinha de desenho! {b} girou três vezes e fez pose de herói! 🦸', '{a} deu um tapinha tão leve em {b} que pareceu carinho disfarçado! 🥰', '{b} recebeu um tapinha de {a} e respondeu com um olhar dramático de novela! 🎭'],
    declined: ['{b} dispensou o tapinha de {a}. Tudo certo! 🍃', '{b} não quis o tapinha. A matilha respeita! 🐺'],
    self: ['{a} deu um tapinha no próprio ombro: "mandou bem!" 🫳'],
  },
  empurrar: {
    emoji: '🫸', title: 'EMPURRÃOZINHO', mode: 'playful', pools: ['corrida', 'neve'], aliases: ['empurrao'],
    places: ['num monte de folhas secas 🍂', 'numa piscina de bolinhas 🟢', 'num colchão de neve fofa ❄️', 'num palheiro macio 🌾', 'numa nuvem de algodão ☁️', 'num tapete de pétalas de rosa 🌹'],
    sfx: ['💨 *VUSH!*', '🍂 *FLOFT!*', '☁️ *PUFF!*'],
    ask: ['{a} quer dar um empurrãozinho de desenho em {b}. Aceita? 🫸', '{a} quer jogar {b} num monte de folhas (de mentira)! Topa? 🍂'],
    done: ['{a} deu um empurrãozinho em {b}, que caiu {place}! 🫸', 'Empurrão de comédia! {b} escorregou e pousou {place}. Ileso(a) e rindo! 😂', '{a} empurrou {b} de leve e {b} rolou até parar {place}! 🌀', '{b} levou um empurrão cênico de {a} e aterrissou {place}. Pose de cinema! 🎬'],
    declined: ['{b} preferiu ficar firme no lugar. Empurrão cancelado! 🧍', '{b} recusou o empurrãozinho de {a}. Sem problemas! 🐺'],
    self: ['{a} empurrou a si mesmo para fora da zona de conforto. Crescimento! 🌱'],
  },
  travesseirada: {
    emoji: '🪶', title: 'TRAVESSEIRADA', mode: 'playful', pools: ['filhotes', 'dormindo'], aliases: ['travesseiro'],
    sfx: ['🪶 *FUMP!*', '☁️ *POOF!*', '🪶🪶🪶 *penas para todo lado!*'],
    ask: ['{a} está com um travesseiro na mão e olhando para {b}... Topa a travesseirada? 🛏️', '{a} desafia {b} para uma travesseirada relâmpago! Aceita? 🪶'],
    done: ['{a} acertou uma travesseirada em {b}! Choveram penas pela toca! 🪶', 'FUMP! {b} levou uma travesseirada de {a} e ficou com uma pena no nariz! 🤧', '{a} girou o travesseiro como um campeão e acertou {b} de leve! 🏆🛏️', 'A travesseirada de {a} deixou {b} com o pelo todo arrepiado. Hora da revanche? 😆', '{a} e o travesseiro venceram {b} por pontos. Ninguém se machucou, só o travesseiro! 🪶'],
    declined: ['{b} abraçou o travesseiro e recusou a briga de {a}. Hora da soneca! 😴', '{b} não quis travesseirada agora. A trégua venceu! 🕊️'],
    self: ['{a} se acertou com o próprio travesseiro ao tentar se espreguiçar. Acontece! 🛏️'],
  },
  jogartorta: {
    emoji: '🥧', title: 'TORTADA', mode: 'playful', pools: ['filhotes', 'olhar'], aliases: ['tortada'],
    flavors: ['de chantilly 🍦', 'de morango 🍓', 'de chocolate 🍫', 'de limão verde-neon 🟢', 'de frutas vermelhas 🍒', 'de marshmallow lunar 🌙'],
    sfx: ['🥧 *SPLAT!*', '🍦 *SPLOOSH!*', '🎂 *FLOP!*'],
    ask: ['{a} está equilibrando uma torta {flavor} e mirando em {b}. Topa a tortada? 🥧', '{a} quer acertar {b} com uma torta de palhaço! Aceita? 🤡'],
    done: ['SPLAT! {a} acertou uma torta {flavor} bem no focinho de {b}! 🥧😂', '{b} levou uma tortada {flavor} de {a} e lambeu o bigode: aprovado! 😋', '{a} arremessou a torta {flavor}... e {b} pegou no ar e comeu! Plot twist! 🍰', 'Tortada de circo! {b} ficou com cara de bolo {flavor}, cortesia de {a}! 🎪', '{a} errou a mira, a torta {flavor} deu a volta na floresta e acertou {b} pelas costas! 🪃🥧'],
    declined: ['{b} desviou da torta antes de ela ser jogada. Reflexos de lobo! 🐺', '{b} recusou a tortada e pediu a torta para comer. Justo! 🍰'],
    self: ['{a} tentou equilibrar a torta e ela caiu na própria cara. Comédia pura! 🥧🤡'],
  },
  jogaragua: {
    emoji: '💦', title: 'GUERRA DE ÁGUA', mode: 'playful', pools: ['neve', 'paisagem'], aliases: ['molhar', 'jogaraguinha'],
    items: ['uma pistolinha de água 🔫💧', 'um balde de água de riacho 🪣', 'um balão de água 🎈', 'um borrifador de plantas 🌿', 'uma onda de lago 🌊'],
    sfx: ['💦 *SPLASH!*', '🌊 *CHUÁ!*', '💧 *PLIC-PLOC!*'],
    ask: ['{a} encheu {item} e está olhando para {b}. Topa um banho de brincadeira? 💦', '{a} quer refrescar {b} com {item}! Aceita? 🌊'],
    done: ['SPLASH! {a} molhou {b} com {item}! Refrescante! 💦', '{a} acertou {b} com {item} e {b} se sacudiu igual lobo molhado! 🐺💧', '{b} levou um banho de {item}, cortesia de {a}. Hora de tomar sol na pedra! ☀️', '{a} mirou {item} em {b}, mas o vento devolveu metade. Os dois saíram molhados! 😂', 'Calor na floresta? Não mais: {a} refrescou {b} com {item}! 🌊'],
    declined: ['{b} abriu um guarda-chuva e recusou o banho de {a}! ☂️', '{b} não quer se molhar agora. Água guardada! 💧'],
    self: ['{a} se molhou sozinho(a) tentando encher o balão de água. 💦😅'],
  },
  bolaneve: {
    emoji: '☃️', title: 'BOLA DE NEVE', mode: 'playful', pools: ['neve'], aliases: ['boladeneve'],
    sfx: ['❄️ *PUF!*', '☃️ *FLOFT!*', '🌨️ *SHHHK!*'],
    ask: ['{a} está moldando uma bola de neve e olhando para {b}. Topa? ☃️', '{a} chama {b} para uma bolada de neve fofinha! Aceita? ❄️'],
    done: ['{a} acertou uma bola de neve fofinha em {b}! ❄️😆', '{b} levou uma bolada de neve de {a} e virou um boneco de neve por 3 segundos! ☃️', '{a} jogou a bola de neve, {b} desviou e ela acertou um pinheiro. Avalanche de risadas! 🌲', 'Bola de neve lunar! {a} acertou {b}, que agora tem um chapéu de gelo! 🎩❄️'],
    declined: ['{b} se escondeu atrás de um pinheiro e recusou a bolada de {a}. 🌲', '{b} recusou a bola de neve. Chocolate quente em vez disso? ☕'],
    self: ['{a} jogou uma bola de neve para cima e ela caiu na própria cabeça. ❄️🤭'],
  },
  abracoforte: {
    emoji: '🐻', title: 'ABRAÇO FORTE', mode: 'playful', pools: ['carinho', 'matilha'], aliases: ['abracodeurso', 'abracao'],
    sfx: ['🫂 *SQUEEZE!*', '💞 *aperto de matilha!*', '🐾 *crec-crec (só as costas estalando)!*'],
    ask: ['{a} abriu os braços para um abraço BEM apertado em {b}. Aceita? 🐻', '{a} quer dar um abraço de urso em {b}! Topa? 🫂'],
    done: ['{a} deu um abraço de urso em {b}! Até a lua ficou com inveja! 🐻🌕', '{a} apertou {b} num abraço tão forte que o mundo parou por 3 segundos! 🫂', 'Abraço nível alcateia: {a} levantou {b} do chão e girou! 🌀💞', '{b} recebeu o abraço mais apertado da floresta, cortesia de {a}! 🐺🫂', '{a} abraçou {b} com força de lobo-alfa e carinho de filhote! 💚'],
    declined: ['{b} prefere um abraço mais leve agora. Tudo bem! 🤗', '{b} recusou o abraço forte de {a}. Um aceno também vale! 👋'],
    self: ['{a} deu um abraço forte em si mesmo(a). Autocuidado nível máximo! 🫂'],
  },
  // batalhas (sempre com aceitação; narração em rodadas)
  guerradetravesseiros: {
    emoji: '🛏️', title: 'GUERRA DE TRAVESSEIROS', mode: 'consent', pools: ['filhotes', 'dormindo'], aliases: ['guerradetravesseiro', 'guerratravesseiro'],
    battle: { unit: '🪶 Fôlego', stat: 'guerras_travesseiro', moves: ['uma travesseirada giratória', 'um ataque de almofada surpresa', 'uma chuva de penas', 'um golpe de fronha voadora', 'uma emboscada atrás do sofá', 'o lendário travesseiro duplo'] },
    ask: ['{a} declarou GUERRA DE TRAVESSEIROS contra {b}! Aceita a batalha? 🛏️🪶', '{a} montou um forte de almofadas e desafia {b}! Topa? 🏰', 'Alerta na toca: {a} quer uma guerra de travesseiros com {b}! 🪶'],
    declined: ['{b} recusou a guerra de travesseiros e foi tirar uma soneca. 😴', '{b} levantou a bandeira branca (uma fronha). Sem guerra hoje! 🏳️'],
    self: ['{a} lutou contra o próprio travesseiro... e perdeu. 🛏️😵'],
  },
  guerradeneve: {
    emoji: '❄️', title: 'GUERRA DE NEVE', mode: 'consent', pools: ['neve'], aliases: ['guerradebolasdeneve'],
    battle: { unit: '❄️ Calor', stat: 'guerras_neve', moves: ['uma bola de neve curva', 'uma rajada tripla', 'uma bola gigante rolando', 'um ataque surpresa do forte de gelo', 'uma bolinha teleguiada', 'uma avalanche de mentirinha'] },
    ask: ['{a} construiu um forte de neve e desafia {b} para uma guerra de bolas de neve! ❄️', '{a} quer uma guerra de neve com {b}! Aceita? ☃️'],
    declined: ['{b} preferiu ficar no quentinho perto da fogueira. 🔥', '{b} recusou a guerra de neve de {a}. Chocolate quente para todos! ☕'],
    self: ['{a} fez uma guerra de neve contra um boneco de neve. O boneco venceu. ☃️'],
  },
  // carinho e gentileza
  oferecerrosa: {
    emoji: '🌹', title: 'ROSA VERMELHA', mode: 'instant', pools: ['carinho', 'arte'], aliases: ['darrosa', 'umarosa'],
    lines: ['Uma rosa para quem deixa a floresta mais bonita.', 'Que esta rosa lembre: a matilha gosta de você.', 'Vermelha como a lua de sangue, delicada como você.', 'Colhida no jardim secreto da toca sombria.', 'Rosas não uivam, mas falam muito.'],
    done: ['{a} ofereceu uma rosa vermelha a {b}. 🌹 _{line}_', '{a} colocou uma rosa na orelha de {b} sob a luz da lua. 🌹🌙 _{line}_', 'Entrega especial do jardim sombrio da matilha: uma rosa de {a} para {b}! 🌹🐺 _{line}_', '{a} deixou uma rosa com brilho verde-neon na toca de {b}. 🌹💚 _{line}_'],
    self: ['{a} comprou uma rosa para si mesmo(a). Amor-próprio floresce! 🌹'],
  },
  consolar: {
    emoji: '🫶', title: 'CONSOLO', mode: 'instant', pools: ['carinho', 'filhotes'], aliases: ['consolo', 'acalentar'],
    lines: ['Depois da noite mais escura, a lua sempre volta.', 'Você não está sozinho(a): a matilha está aqui.', 'Respira fundo. Um passo de cada vez na trilha.', 'Até o lobo mais forte descansa a cabeça às vezes.', 'Tempestade passa; a floresta continua de pé.'],
    done: ['{a} sentou ao lado de {b} e disse: "{line}" 🫶', '{a} enrolou {b} num cobertor e sussurrou: "{line}" 🌙', '{a} ofereceu o ombro a {b}: "{line}" 🐺💚', '{a} uivou baixinho para {b}: "{line}" 🌕'],
    self: ['{a} se consolou: "vai ficar tudo bem". E vai! 🫶'],
  },
  apertarmao: {
    emoji: '🤝', title: 'APERTO DE MÃO', mode: 'instant', pools: ['matilha', 'retrato'], aliases: ['apertodemao', 'apertodepata'],
    done: ['{a} apertou a mão (pata) de {b} com firmeza de lobo! 🤝🐾', 'Aperto de mão oficial entre {a} e {b}. Negócio fechado! 📜🤝', '{a} e {b} fizeram o aperto de mão secreto da matilha! ✋🤚🐺', '{a} estendeu a pata e {b} retribuiu. Respeito mútuo! 🤝', '{a} cumprimentou {b} com um aperto de mão cerimonial sob a lua! 🌙🤝'],
    self: ['{a} apertou a própria mão. Acordo consigo mesmo(a) firmado! 🤝'],
  },
  segurarmao: {
    emoji: '🫱', title: 'DE MÃOS DADAS', mode: 'consent', pools: ['carinho', 'paisagem'], aliases: ['darmao', 'maosdadas'],
    ask: ['{a} estendeu a mão para {b}: "vamos passear sob a lua?" 🫱🌙', '{a} quer andar de mãos dadas com {b} pela floresta! Aceita? 🌲'],
    done: ['{a} e {b} andaram de mãos dadas pela trilha das rosas! 🌹🫱🫲', 'Sob a lua cheia, {a} e {b} seguiram de mãos dadas. 🌕💚', '{a} e {b} cruzaram a floresta de mãos dadas, e até os vagalumes acenderam! ✨'],
    declined: ['{b} preferiu não dar as mãos agora. Tudo bem! 🍃', '{b} recusou o passeio de mãos dadas com {a}. Respeito sempre! 🐺'],
    self: ['{a} juntou as próprias mãos e fez um coração. 🫶'],
  },
  focinhada: {
    emoji: '🐽', title: 'FOCINHADA', mode: 'instant', pools: ['filhotes', 'olhar'], aliases: ['boop', 'focinho'],
    done: ['{a} deu um *boop* no focinho de {b}! 🐾👃', 'BOOP! {a} encostou o focinho no focinho de {b}. Saudação oficial de lobo! 🐺', '{a} fez um boop surpresa em {b}, que espirrou de fofura! 🤧💚', '{b} recebeu uma focinhada carinhosa de {a}! 🐽✨', '{a} cheirou {b} e aprovou: "cheiro de matilha!" 🐺👃'],
    self: ['{a} tentou fazer boop no próprio focinho e ficou vesgo(a). 😵'],
  },
  mandarbeijo: {
    emoji: '😙', title: 'BEIJO NO AR', mode: 'instant', pools: ['carinho', 'retrato'], aliases: ['beijonoar', 'beijoaereo'],
    done: ['{a} mandou um beijo no ar para {b}! 😙💨💋', '{a} soprou um beijo que atravessou a floresta até {b}! 🍃💋', 'Um beijinho voador de {a} pousou perto de {b}, sem encostar! 😘✈️', '{a} mandou um beijo-estrela para {b}: brilha no céu, não encosta em ninguém! ⭐'],
    self: ['{a} mandou um beijo para o espelho. Correspondido! 😙🪞'],
  },
  highfive: {
    emoji: '🙌', title: 'TOCA AQUI', mode: 'instant', pools: ['matilha', 'corrida'], aliases: ['bateaqui', 'tocaaqui'],
    done: ['{a} e {b} bateram as patas no ar: TOCA AQUI! 🙌', 'High five lendário entre {a} e {b}! O estalo ecoou na floresta! 🐾✋', '{a} levantou a pata e {b} acertou em cheio! Dupla imbatível! 🙌🐺', '{a} tentou um high five, {b} errou, os dois riram e tentaram de novo. Acertaram! 😂🙌'],
    self: ['{a} bateu as próprias mãos. Palmas solitárias, mas sinceras! 👏'],
  },
  oferecercha: {
    emoji: '🍵', title: 'CHÁ DA TOCA', mode: 'instant', pools: ['paisagem', 'dormindo'], aliases: ['chazinho', 'oferecerchocolate'],
    drinks: ['chá de camomila 🌼', 'chocolate quente com marshmallow 🍫', 'chá de hortelã verde-neon 🟢', 'chá de frutas vermelhas 🍒', 'leite morno com mel 🍯', 'chá de rosas 🌹'],
    done: ['{a} serviu {drink} para {b} na toca, perto da lareira. ☕🔥', '{a} ofereceu {drink} a {b}: "pra aquecer o coração". 💚', '{b} ganhou {drink} de {a} e uma manta para acompanhar! 🧣', 'Pausa na floresta: {a} e {b} tomaram {drink} olhando a lua. 🌙🍵'],
    self: ['{a} preparou {drink} para si mesmo(a). Autocuidado! 🍵'],
  },
  cobertor: {
    emoji: '🧣', title: 'COBERTOR', mode: 'instant', pools: ['dormindo', 'carinho'], aliases: ['cobrir', 'aquecer'],
    done: ['{a} cobriu {b} com um cobertor de pelúcia preto bordado com luas! 🧣🌙', '{a} enrolou {b} como um burrito de cobertor. Quentinho! 🌯💚', '{b} estava com frio e {a} trouxe o cobertor mais fofo da toca! 🧸', '{a} jogou um cobertor quentinho sobre {b}. Hora da soneca! 😴'],
    self: ['{a} virou um casulo de cobertor. Ninguém tira! 🐛🧣'],
  },
  ninar: {
    emoji: '🌙', title: 'CANÇÃO DE NINAR', mode: 'instant', pools: ['dormindo', 'uivo'], aliases: ['canticodeninar'],
    lines: ['dorme, lobinho, que a lua vigia', 'as estrelas contam ovelhas por você', 'a floresta canta baixinho só para você', 'amanhã tem mais trilha, agora é sonhar'],
    done: ['{a} cantou para {b}: 🎶 _{line}_ 🌙', '{a} ninou {b} com um uivo baixinho: 🎶 _{line}_ 😴', '{b} pegou no sono com a canção de {a}: 🎶 _{line}_ 💤'],
    self: ['{a} cantou para si mesmo(a) e dormiu no segundo verso. 💤'],
  },
  animar: {
    emoji: '💪', title: 'ÂNIMO', mode: 'instant', pools: ['corrida', 'uivo'], aliases: ['animo', 'incentivar'],
    lines: ['você é mais forte do que imagina!', 'a matilha acredita em você!', 'cada passo conta, continua!', 'hoje é dia de uivar alto!', 'nenhuma tempestade dura para sempre!'],
    done: ['{a} deu um gás em {b}: "{line}" 💪🐺', '{a} gritou da colina para {b}: "{line}" 📣', '{a} acendeu uma tocha verde-neon por {b}: "{line}" 🔦💚', 'Torcida organizada de {a} para {b}: "{line}" 🎉'],
    self: ['{a} olhou no espelho e disse: "vai dar certo!" 💪'],
  },
  // celebração e diversão
  surpreender: {
    emoji: '🎁', title: 'SURPRESA', mode: 'instant', pools: ['filhotes', 'matilha'], aliases: ['surpresinha', 'fazersurpresa'],
    surprises: ['uma caixa que solta borboletas 🦋', 'uma chuva de confete verde-neon 🎊', 'um bolo com uma lua de açúcar 🎂', 'um coral de corujas cantando 🦉🎶', 'um buquê de rosas vermelhas 🌹', 'um filhote de lobo de pelúcia 🧸', 'fogos de artifício em formato de lobo 🎆'],
    done: ['SURPRESA! {a} preparou {surprise} para {b}! 🎉', '{a} vendou os olhos de {b} e revelou {surprise}! 😲✨', '{b} abriu a porta da toca e deu de cara com {surprise}, cortesia de {a}! 🎁', '{a} pulou de trás de um arbusto com {surprise} para {b}! 🌲🎊'],
    self: ['{a} se surpreendeu consigo mesmo(a). Talento escondido! 😲'],
  },
  brindar: {
    emoji: '🥂', title: 'BRINDE', mode: 'instant', pools: ['matilha', 'paisagem'], aliases: ['brinde', 'tintim'],
    toasts: ['à lua cheia', 'à matilha', 'às rosas vermelhas', 'aos bons tempos', 'a mais uma noite de uivos', 'à amizade sem fim'],
    done: ['{a} e {b} brindaram {toast}! Tim-tim! 🥂', '{a} ergueu o copo de suco de amora para {b}: "{toast}!" 🍇🥂', 'Brinde sob o luar: {a} e {b}, {toast}! 🌕🥂', '{a} brindou com {b} {toast}, e a matilha uivou junto! 🐺🎶'],
    self: ['{a} brindou consigo mesmo(a): "a mim!" 🥂'],
  },
  serenata: {
    emoji: '🎻', title: 'SERENATA', mode: 'instant', pools: ['uivo', 'carinho'], aliases: ['cantarpara'],
    songs: ['"Uivo ao Luar" 🌕', '"Rosas Negras da Floresta" 🌹', '"Lobo Apaixonado" 🐺', '"Neon na Neblina" 💚', '"Balada da Matilha" 🎶'],
    done: ['{a} fez uma serenata para {b} tocando {song} no violino! 🎻', '{a} cantou {song} na janela de {b}, acompanhado(a) por grilos! 🦗🎶', 'Show exclusivo: {a} dedicou {song} a {b}! 🎤✨', '{a} uivou {song} para {b}. Os vizinhos pediram bis! 👏'],
    self: ['{a} cantou {song} no chuveiro. Plateia: o sabonete. 🧼🎤'],
  },
  uivarjunto: {
    emoji: '🐺', title: 'UIVO EM DUETO', mode: 'instant', pools: ['uivo'], aliases: ['uivoemdupla'],
    done: ['{a} e {b} uivaram juntos para a lua: AUUUUUU! 🌕🐺🐺', 'Dueto de lobos! {a} começou o uivo e {b} completou a harmonia! 🎶', '{a} chamou {b} para o topo da colina e os dois uivaram até as estrelas! ✨', 'A floresta inteira ouviu o uivo em dupla de {a} e {b}! 🌲🐺'],
    self: ['{a} uivou sozinho(a), mas o eco respondeu. Dueto com o eco! 🏔️'],
  },
  dedicarlua: {
    emoji: '🌕', title: 'LUA DEDICADA', mode: 'instant', pools: ['uivo', 'paisagem'], aliases: ['luaparavoce'],
    done: ['{a} dedicou a lua cheia desta noite a {b}! 🌕💚', '{a} escreveu o nome de {b} nas estrelas ao lado da lua! ✨🌙', 'Por decreto de {a}, a lua de hoje brilha só para {b}! 🌕🐺', '{a} pediu para a lua iluminar o caminho de {b}. Pedido aceito! 🌙'],
    self: ['{a} reservou a lua para si. Noite de autoamor! 🌕'],
  },
  confete: {
    emoji: '🎊', title: 'CONFETE', mode: 'instant', pools: ['matilha', 'corrida'], aliases: ['jogarconfete'],
    done: ['{a} jogou confete verde-neon em {b}! 🎊💚', '{b} ficou coberto(a) de confete, cortesia de {a}! 🎉', '{a} soltou um canhão de confete em homenagem a {b}! 🎊🐺', 'Chuva de serpentina! {a} celebrou {b} com confete e uivos! 🌕🎉'],
    self: ['{a} jogou confete para cima e ele caiu todo em si. Festa garantida! 🎊'],
  },
  piscar: {
    emoji: '😉', title: 'PISCADINHA', mode: 'instant', pools: ['olhar', 'retrato'], aliases: ['piscadinha'],
    done: ['{a} deu uma piscadinha para {b}. 😉', '{a} piscou para {b} com olhos verde-neon de lobo! 😉💚', '{b} recebeu uma piscadinha misteriosa de {a}... 👀', '{a} piscou para {b}: "você sabe do que eu tô falando". 😏'],
    self: ['{a} piscou para o espelho. O espelho piscou de volta! 😉'],
  },
  encarar: {
    emoji: '👁️', title: 'ENCARADA', mode: 'instant', pools: ['olhar'], aliases: ['olhardesafio'],
    done: ['{a} encarou {b} sem piscar por 10 segundos... e riu primeiro! 😂👁️', 'Duelo de olhares: {a} × {b}! Quem piscou foi a coruja! 🦉', '{a} lançou o olhar de lobo-alfa para {b}. {b} respondeu com olhar de filhote. Empate! 🐺', '{a} ficou encarando {b} até {b} mandar um emoji. Vitória de {a}! 👀'],
    self: ['{a} encarou o próprio reflexo e piscou primeiro. Derrota interna! 🪞'],
  },
  // Fase B: zoeira de situação e pegadinha do bem. Sempre sobre situações do dia a dia, nunca sobre aparência,
  // corpo, origem, crença ou qualquer característica da pessoa; e, como as outras de zoeira, só com quem topa.
  zoar: {
    emoji: '🤪', title: 'ZOEIRA LEVE', mode: 'playful', pools: ['olhar', 'filhotes'], aliases: ['zoeirinha', 'zoarcom'],
    items: ['mandar "kkk" sem rir', 'dizer "tô chegando" ainda de pijama', 'deixar o grupo no visualizado', 'ouvir a mesma música 40 vezes seguidas', 'pedir "só mais 5 minutinhos" ao despertador',
      'mandar áudio de 6 minutos', 'esquecer a senha do Wi-Fi da própria casa', 'jogar partida às 3h da manhã', 'perder no jogo e culpar o lag', 'abrir a geladeira esperando comida nova aparecer'],
    sfx: ['🥁 *TUM-TSS!*', '📣 *UHHH!*', '😂 *KKKKK!*', '🎺 *FOM-FOM!*'],
    ask: ['{a} quer fazer uma zoeira leve com {b}. Topa? 🤪', '{a} preparou uma piadinha de situação para {b}! Liberado? 😏', '{a} está com uma zoeira do bem engatilhada para {b}. Aceita? 🎯'],
    done: ['{a} zoou {b}: "flagrado(a) tentando {item}!" 🥁😂', 'Plantão da zoeira: {b} foi visto(a) {item}. Fonte: {a}. 📰🤣', '{a} contou para a matilha que {b} é campeão(ã) mundial em {item}! 🏆😂',
      '{a} criou o troféu "{item}" e entregou para {b}. Discurso, discurso! 🎤', 'Investigação de {a} concluída: {b} foi pego(a) {item}. Caso encerrado! 🕵️😆'],
    declined: ['{b} passou a vez na zoeira de {a}. Fica para a próxima! 🍃', '{b} preferiu ficar fora da zoeira agora. Respeito é lei da matilha! 🐺'],
    self: ['{a} se zoou sozinho(a): "eu sou o(a) rei/rainha de mandar kkk sem rir". Autoconhecimento! 🤪'],
  },
  trollagem: {
    emoji: '🃏', title: 'TROLLAGEM DO BEM', mode: 'playful', pools: ['olhar', 'filhotes'], aliases: ['trollar', 'pegadinha'],
    items: ['um uivo de lobo no lugar do despertador ⏰🐺', 'um patinho de borracha dentro da mochila 🦆', 'uma almofada de pum de mentirinha 💨', 'adesivos de estrelinha na capinha do celular ⭐',
      'uma caixa de presente cheia de confete 🎁🎊', 'o controle remoto escondido dentro da geladeira (de mentira) 🧊📺', 'um bilhete "você foi trollado(a)" dentro do sapato 👟'],
    sfx: ['🃏 *PEGADINHA!*', '🎊 *POF!*', '😈 *HEHEHE!*'],
    ask: ['{a} quer aplicar uma trollagem do bem em {b}. Topa a pegadinha? 🃏', '{a} está planejando uma pegadinha inofensiva para {b}! Liberado? 😈'],
    done: ['🃏 Pegadinha! {a} deixou {item} para {b}. A matilha não aguentou de rir! 😂', '{b} caiu na trollagem de {a}: {item}! Depois todo mundo se abraçou. 🤗',
      'Trollagem do bem: {a} preparou {item}, e {b} entrou na brincadeira com estilo! 🎬', 'Câmera escondida! {a} armou {item} e {b} deu a melhor reação do ano! 📹😆'],
    declined: ['{b} percebeu a pegadinha de longe e recusou. Esperto(a)! 🦊', '{b} passou a vez na trollagem de {a}. Sem pegadinha hoje! 🐺'],
    self: ['{a} tentou trollar a si mesmo(a) e caiu na própria pegadinha. Clássico! 🤡'],
  },
  pegapega: {
    emoji: '🏃', title: 'PEGA-PEGA', mode: 'instant', pools: ['corrida', 'filhotes'], aliases: ['pique', 'tacomvoce'],
    done: ['{a} tocou {b}: "TÁ COM VOCÊ!" e saiu correndo! 🏃💨', 'Pega-pega na floresta! {a} pegou {b}, agora {b} que corre atrás! 🌲🏃', '{a} pegou {b} de surpresa e sumiu na neblina. Tá com você! 🌫️', '{b}, você foi pego(a) por {a}! Conta até 10 e corre! 🔟🐺'],
    self: ['{a} brincou de pega-pega sozinho(a) e ganhou. E perdeu. 🌀'],
  },
  cartinha: {
    emoji: '💌', title: 'CARTINHA', mode: 'instant', pools: ['carinho', 'arte'], aliases: ['bilhete'],
    lines: ['obrigado(a) por fazer parte da matilha', 'você deixa o grupo mais leve', 'a lua fica mais bonita com você por perto', 'conte comigo em qualquer trilha', 'seu uivo faz falta quando você some'],
    done: ['{a} deixou uma cartinha para {b}: 💌 _"{line}"_', 'Correio da coruja! {b} recebeu um bilhete de {a}: _"{line}"_ 🦉💌', '{a} selou com cera verde-neon uma carta para {b}: _"{line}"_ 🟢✉️', 'Entre pétalas de rosa, {b} achou um bilhete de {a}: _"{line}"_ 🌹'],
    self: ['{a} escreveu uma carta para o eu do futuro. Abrir daqui a 1 ano! 💌'],
  },
};

// Menu section and free GIF action of every interaction (existing ones included).
const SECTIONS = Object.freeze({
  carinho: '💚 CARINHO & AFETO', zoeira: '🤪 ZOEIRA CARICATA', festa: '🎉 CELEBRAÇÃO & DIVERSÃO', lobo: '🐺 ALMA DE LOBO', vinculos: '💞 PEDIDOS & VÍNCULOS',
});
const META = Object.freeze({
  beijo: { section: 'vinculos', anime: 'kiss', aliases: ['beijar', 'bejo', 'beijinho'] }, abraco: { section: 'carinho', anime: 'hug', aliases: ['abracar', 'abracinho'] },
  casal: { section: 'vinculos' }, casamento: { section: 'vinculos' }, elogio: { section: 'carinho', anime: 'thumbsup' }, namorar: { section: 'vinculos', anime: 'blush' },
  amizade: { section: 'vinculos', anime: 'highfive' }, presente: { section: 'carinho', anime: 'happy', aliases: ['presentear', 'mimo'] }, carinho: { section: 'carinho', anime: 'cuddle' },
  dancar: { section: 'festa', anime: 'dance' }, aplaudir: { section: 'festa', anime: 'thumbsup' }, cumprimentar: { section: 'lobo', anime: 'wave' }, cafune: { section: 'carinho', anime: 'pat' },
  comemorar: { section: 'festa', anime: 'happy' }, cutucar: { section: 'zoeira', anime: 'poke' }, assustar: { section: 'zoeira', anime: 'smug' },
  cosquinha: { section: 'zoeira', anime: 'tickle', mode: 'playful', sfx: ['🤭 *hihihi!*', '🪶 *cosquinha de pena!*'],
    ask: ['{a} está com as patinhas prontas para fazer cosquinha em {b}. Topa? 🤭', '{a} quer atacar {b} com cosquinhas! Liberado? 🐾'],
    declined: ['{b} recusou as cosquinhas de {a}. Sem cócegas hoje! 🍃', '{b} cruzou os braços: nada de cosquinha agora. Respeito! 🐺'] },
  imitar: { section: 'zoeira', anime: 'smug' }, proteger: { section: 'carinho', anime: 'hug' }, desafiar: { section: 'vinculos' }, perdoar: { section: 'carinho', anime: 'hug' },
  desculpas: { section: 'carinho', anime: 'pout' }, saudade: { section: 'carinho', anime: 'cuddle' }, parabenizar: { section: 'festa', anime: 'happy' },
  coroar: { section: 'festa', anime: 'smug' }, reverencia: { section: 'lobo', anime: 'nod' }, duelo: { section: 'vinculos' }, abracocoletivo: { section: 'carinho', anime: 'hug' },
  amizadeeterna: { section: 'vinculos' },
  chute: { section: 'zoeira', anime: 'kick' }, bater: { section: 'zoeira', anime: 'bonk' }, tapinha: { section: 'zoeira', anime: 'slap' }, empurrar: { section: 'zoeira', anime: 'yeet' },
  travesseirada: { section: 'zoeira', anime: 'bonk' }, jogartorta: { section: 'zoeira' }, jogaragua: { section: 'zoeira' }, bolaneve: { section: 'zoeira' },
  abracoforte: { section: 'carinho', anime: 'glomp' }, guerradetravesseiros: { section: 'zoeira', anime: 'bonk' }, guerradeneve: { section: 'zoeira' },
  oferecerrosa: { section: 'carinho', anime: 'blush' }, consolar: { section: 'carinho', anime: 'pat' }, apertarmao: { section: 'lobo', anime: 'handshake' },
  segurarmao: { section: 'vinculos', anime: 'handhold' }, focinhada: { section: 'lobo', anime: 'poke' }, mandarbeijo: { section: 'carinho', anime: 'wink' },
  highfive: { section: 'festa', anime: 'highfive' }, oferecercha: { section: 'carinho', anime: 'feed' }, cobertor: { section: 'carinho', anime: 'cuddle' },
  ninar: { section: 'carinho', anime: 'sleep' }, animar: { section: 'festa', anime: 'thumbsup' }, surpreender: { section: 'festa', anime: 'happy' },
  brindar: { section: 'festa', anime: 'happy' }, serenata: { section: 'lobo', anime: 'blush' }, uivarjunto: { section: 'lobo' }, dedicarlua: { section: 'lobo' },
  confete: { section: 'festa', anime: 'happy' }, piscar: { section: 'zoeira', anime: 'wink' }, encarar: { section: 'zoeira', anime: 'stare' },
  pegapega: { section: 'festa', anime: 'run' }, cartinha: { section: 'carinho', anime: 'blush' },
  zoar: { section: 'zoeira', anime: 'laugh' }, trollagem: { section: 'zoeira', anime: 'smug' },
});

const INTERACTIONS = Object.freeze(Object.fromEntries(Object.entries({ ...BASE, ...EXPANSION })
  .map(([kind, spec]) => [kind, Object.freeze({ ...spec, ...(META[kind] || {}) })])));

module.exports = { INTERACTIONS, SECTIONS };
