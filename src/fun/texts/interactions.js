'use strict';

// Content of the interactions. {a} = who acts, {b} = the target.
// mode: instant (sent right away) | consent (the target must accept) | group (no target).
// pools: media pools to draw from (see src/fun/media/pools.js).
const INTERACTIONS = Object.freeze({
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
});

module.exports = { INTERACTIONS };
