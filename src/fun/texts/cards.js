'use strict';

// Original cards of the Lobo Bot. Nothing here comes from another bot or from
// anyone's trademarked characters: wolves, nature, sky, legends from the public
// domain and anime-style archetypes invented for the pack.

// weight = chance in 10 000 of a card of that rarity in a draw.
const RARITIES = Object.freeze([
  { id: 'comum', name: 'Comum', icon: '⚪', weight: 4500 },
  { id: 'incomum', name: 'Incomum', icon: '🟢', weight: 2500 },
  { id: 'raro', name: 'Raro', icon: '🔵', weight: 1300 },
  { id: 'superraro', name: 'Super-raro', icon: '🟣', weight: 800 },
  { id: 'epico', name: 'Épico', icon: '🟠', weight: 450 },
  { id: 'lendario', name: 'Lendário', icon: '🟡', weight: 250 },
  { id: 'mitico', name: 'Mítico', icon: '🔴', weight: 120 },
  { id: 'divino', name: 'Divino', icon: '✨', weight: 50 },
  { id: 'supremo', name: 'Supremo', icon: '👑', weight: 20 },
  { id: 'absoluto', name: 'Absoluto', icon: '🌌', weight: 10 },
]);

const ALBUMS = Object.freeze({
  lobos: { name: 'Lobos do Mundo', emoji: '🐺', prefix: 'lob', about: 'Os lobos e canídeos de todos os cantos do planeta.', theme: 'lobo' },
  matilha: { name: 'A Matilha', emoji: '🫂', prefix: 'mat', about: 'Cada lobo tem seu papel no bando.', theme: 'lobo' },
  floresta: { name: 'Floresta Viva', emoji: '🌲', prefix: 'flo', about: 'O lar da alcateia, da raiz à copa.', theme: 'lobo' },
  ceu: { name: 'Céu da Alcateia', emoji: '🌙', prefix: 'ceu', about: 'Luas, estrelas e fenômenos que os lobos uivam para.', theme: 'lobo' },
  lendas: { name: 'Bestiário Lendário', emoji: '📜', prefix: 'len', about: 'Lobos e criaturas das histórias antigas.', theme: 'lobo' },
  anime: { name: 'Guerreiros do Anime', emoji: '🍙', prefix: 'ani', about: 'Arquétipos de anime criados para o Lobo Bot.', theme: 'anime' },
});

// [rarity, emoji, name, flavor]
const RAW = {
  lobos: [
    ['comum', '🐺', 'Lobo-cinzento', 'O clássico das florestas do norte.'],
    ['comum', '🌲', 'Lobo-ibérico', 'Silencioso nas serras de Portugal e Espanha.'],
    ['comum', '❄️', 'Lobo-da-tundra', 'Faz da neve o seu quintal.'],
    ['comum', '🍂', 'Lobo-do-outono', 'Seu pelo imita as folhas caídas.'],
    ['incomum', '🧊', 'Lobo-do-ártico', 'Pelagem branca para o inverno sem fim.'],
    ['incomum', '🏔️', 'Lobo-das-montanhas', 'Escala o que ninguém escalaria.'],
    ['incomum', '🌵', 'Lobo-do-deserto', 'Aprendeu a viver com pouca água e muita esperteza.'],
    ['raro', '🦊', 'Lobo-guará', 'Pernas de bambu e um cheiro inconfundível do cerrado.'],
    ['raro', '🗻', 'Lobo-do-himalaia', 'Respira o ar mais fino do mundo.'],
    ['raro', '🌾', 'Lobo-das-pradarias', 'Corre onde o horizonte não acaba.'],
    ['superraro', '🌑', 'Lobo-negro', 'Some na noite e reaparece no uivo.'],
    ['superraro', '🤍', 'Lobo-branco', 'Um raro pedaço de lua na terra.'],
    ['epico', '🥈', 'Lobo-de-prata', 'O pelo brilha como moeda ao luar.'],
    ['epico', '🌕', 'Lobo-do-luar', 'Só aparece quando a lua está cheia.'],
    ['lendario', '👑', 'Alfa Ancestral', 'Dizem que todas as matilhas nasceram da dele.'],
    ['mitico', '🔥', 'Lobo-de-fogo', 'Onde pisa, a noite fica quente.'],
    ['divino', '🏛️', 'Loba Capitolina', 'A que acolheu dois irmãos e fundou uma cidade.'],
    ['supremo', '⭐', 'Lobo das Estrelas', 'Seu rastro é uma constelação.'],
  ],
  matilha: [
    ['comum', '🍼', 'Filhote', 'Tropeça nas próprias patas e aprende rápido.'],
    ['comum', '🔭', 'Batedor', 'Vai na frente para avisar do que vem.'],
    ['comum', '👀', 'Vigia', 'Dorme com um olho aberto.'],
    ['comum', '🦴', 'Forrageiro', 'Nunca volta de mãos vazias.'],
    ['incomum', '🌿', 'Curandeiro', 'Conhece cada erva da floresta.'],
    ['incomum', '📯', 'Mensageiro', 'Seu uivo viaja quilômetros.'],
    ['incomum', '🎶', 'Uivador', 'Dá o tom das noites da matilha.'],
    ['raro', '🛡️', 'Guardião', 'Ninguém passa por ele sem permissão.'],
    ['raro', '🕊️', 'Ômega', 'Mantém a paz — e o bom humor — do bando.'],
    ['raro', '👣', 'Rastreador', 'Lê o chão como quem lê um livro.'],
    ['superraro', '🥈', 'Beta', 'A mão direita do alfa e a voz da razão.'],
    ['superraro', '🧭', 'Guia das Migrações', 'Nunca perdeu o caminho de casa.'],
    ['epico', '🥇', 'Alfa', 'Lidera pelo exemplo, não pela força.'],
    ['epico', '📜', 'Ancião', 'Cada cicatriz é uma lição.'],
    ['lendario', '🐺', 'Matilha Unida', 'Juntos, o inverno parece curto.'],
    ['mitico', '🌌', 'Coro da Meia-Noite', 'O uivo de todos num só.'],
    ['supremo', '👁️', 'Olhar da Matilha', 'Vê tudo, protege todos.'],
  ],
  floresta: [
    ['comum', '🌲', 'Pinheiro-sentinela', 'Guarda a clareira há cem anos.'],
    ['comum', '🍄', 'Cogumelo-lunar', 'Brilha fraquinho depois da chuva.'],
    ['comum', '🌫️', 'Névoa da Manhã', 'Esconde a matilha dos curiosos.'],
    ['comum', '🪨', 'Pedra do Uivo', 'Onde o eco demora a voltar.'],
    ['incomum', '💧', 'Riacho Prateado', 'Corre gelado e cheio de histórias.'],
    ['incomum', '🦉', 'Coruja Observadora', 'Conhece os segredos da noite.'],
    ['incomum', '🌧️', 'Chuva de Primavera', 'Faz brotar o que dormia.'],
    ['raro', '🦌', 'Cervo-nobre', 'Respeita o lobo e é respeitado por ele.'],
    ['raro', '🍁', 'Trilha das Folhas', 'Só os mais atentos acham.'],
    ['raro', '🌄', 'Aurora na Clareira', 'O primeiro raio de sol do dia.'],
    ['superraro', '🌳', 'Árvore-mãe', 'Suas raízes ligam toda a floresta.'],
    ['superraro', '❄️', 'Primeira Neve', 'Silêncio branco sobre a mata.'],
    ['epico', '🗝️', 'Clareira Secreta', 'Ninguém sabe como chegar; todos já sonharam com ela.'],
    ['epico', '🌈', 'Arco-íris da Mata', 'Aparece quando o sol e a chuva fazem as pazes.'],
    ['lendario', '🌿', 'Espírito do Bosque', 'A floresta inteira respira junto.'],
    ['mitico', '🌸', 'Floresta Encantada', 'Cada árvore sussurra uma canção.'],
    ['divino', '💚', 'Coração da Floresta', 'Bate devagar e mantém tudo vivo.'],
    ['absoluto', '🌍', 'Mundo Selvagem', 'O lugar de onde todas as florestas vieram.'],
  ],
  ceu: [
    ['comum', '🌑', 'Lua Nova', 'O céu escuro e cheio de promessas.'],
    ['comum', '🌒', 'Lua Crescente', 'Cresce um pouquinho a cada noite.'],
    ['comum', '🌓', 'Quarto Crescente', 'Metade luz, metade mistério.'],
    ['comum', '🌗', 'Quarto Minguante', 'Despede-se devagar.'],
    ['incomum', '🌕', 'Lua Cheia', 'A hora preferida dos uivadores.'],
    ['incomum', '⭐', 'Estrela d’Alva', 'A última a se apagar de manhã.'],
    ['incomum', '☄️', 'Cometa Viajante', 'Passa só uma vez na vida.'],
    ['raro', '🌠', 'Chuva de Meteoros', 'Cem desejos numa só noite.'],
    ['raro', '🌘', 'Lua Minguante', 'Guarda o que a cheia mostrou.'],
    ['raro', '🔭', 'Constelação do Lobo', 'Lupus brilha no céu do sul.'],
    ['superraro', '🌌', 'Via Láctea', 'A estrada que os lobos sonham percorrer.'],
    ['superraro', '🩸', 'Lua de Sangue', 'Vermelha de eclipse, rara de ver.'],
    ['epico', '🌌', 'Aurora Boreal', 'O céu dança em verde e violeta.'],
    ['epico', '💙', 'Lua Azul', 'Uma a cada tantos anos.'],
    ['lendario', '🌑', 'Eclipse Total', 'O dia vira noite e todo lobo uiva.'],
    ['mitico', '💫', 'Supernova', 'Uma estrela que se despede em glória.'],
    ['divino', '🪐', 'Anéis de Saturno', 'Poeira de gelo girando em silêncio.'],
    ['supremo', '🕳️', 'Horizonte do Infinito', 'Nem o uivo escapa de lá.'],
  ],
  lendas: [
    ['comum', '🧣', 'Chapeuzinho da Floresta', 'Aprendeu que a esperteza vale mais que a pressa.'],
    ['comum', '📖', 'Lobo das Fábulas', 'Sempre perde a discussão, mas nunca o apetite.'],
    ['comum', '🌖', 'Uivo Assombrado', 'Ninguém sabe quem uiva — nem por quê.'],
    ['incomum', '🌕', 'Lobisomem de Lua Cheia', 'Ele jura que só é assustador uma noite por mês.'],
    ['incomum', '🦊', 'Raposa de Nove Caudas', 'Esperta como poucas, sábia como nenhuma.'],
    ['incomum', '🐕‍🦺', 'Cão-guardião do Portal', 'Três cabeças, um só dever.'],
    ['raro', '🌅', 'Skoll', 'Persegue o sol pelo céu, segundo as sagas nórdicas.'],
    ['raro', '🌙', 'Hati', 'Corre atrás da lua desde antes dos mapas.'],
    ['raro', '🐺', 'Akela', 'O velho líder da matilha de Seeonee, das histórias da selva.'],
    ['superraro', '⚱️', 'Guardião de Anúbis', 'Conduz os viajantes na travessia.'],
    ['superraro', '🏞️', 'Espírito do Lobo-Branco', 'Dizem que protege os viajantes perdidos.'],
    ['epico', '🗡️', 'Garm', 'O cão do submundo nórdico, de latido lendário.'],
    ['epico', '🔮', 'Lobo Profético', 'Prevê a tempestade antes das nuvens.'],
    ['lendario', '⛓️', 'Fenrir', 'O lobo que quebrou as correntes da mitologia nórdica.'],
    ['mitico', '🌋', 'Cérbero Dourado', 'Guarda o que nem os deuses ousam abrir.'],
    ['divino', '🌟', 'Lobo Celestial', 'Nasceu entre as estrelas, caminha entre os homens.'],
    ['absoluto', '♾️', 'Lenda Viva', 'A história que todas as outras contam.'],
  ],
  anime: [
    ['comum', '🥷', 'Ninja das Sombras', 'Treinou em silêncio até ficar invisível.'],
    ['comum', '🍜', 'Cozinheiro Errante', 'Seu ramen restaura qualquer ânimo.'],
    ['comum', '🎒', 'Aprendiz Aventureiro', 'Todo grande herói começou com uma mochila.'],
    ['comum', '🌸', 'Estudante do Último Banco', 'Sonha com poderes e acorda com sono.'],
    ['incomum', '⚔️', 'Ronin Solitário', 'Sem mestre, sem bandeira, com muita honra.'],
    ['incomum', '🎤', 'Cantora do Festival', 'Sua voz acalma até monstros.'],
    ['incomum', '🧪', 'Alquimista Curiosa', 'Transforma erros em descobertas.'],
    ['raro', '🌙', 'Garota da Lua', 'Luta em nome da noite e de quem ela protege.'],
    ['raro', '🗡️', 'Mestre da Espada', 'Cada golpe é uma frase de poesia.'],
    ['raro', '🛡️', 'Samurai da Matilha', 'Jurou lealdade ao bando, e é só isso que importa.'],
    ['superraro', '⭐', 'Mago Estelar', 'Invoca constelações com um aceno.'],
    ['superraro', '🦊', 'Espírito da Raposa', 'Trapaceiro, protetor e muito simpático.'],
    ['epico', '🌪️', 'Guardião Elemental', 'Vento, fogo, água e terra a seu comando.'],
    ['epico', '🚀', 'Capitã Estelar', 'Leva a tripulação onde ninguém foi.'],
    ['lendario', '🐉', 'Dragão do Vento', 'Voa mais rápido que o som e mais alto que os sonhos.'],
    ['mitico', '🌅', 'Deusa da Aurora', 'Cada amanhecer é um presente seu.'],
    ['divino', '⚡', 'Herói da Tempestade', 'O raio atende pelo nome dele.'],
    ['supremo', '👑', 'Imperador das Sombras', 'Um vilão tão carismático que dá vontade de aplaudir.'],
    ['absoluto', '🌟', 'Protagonista Absoluto', 'A trama inteira gira em torno do seu sorriso.'],
  ],
};

const rarityIndex = Object.freeze(Object.fromEntries(RARITIES.map((rarity, index) => [rarity.id, index])));
const CARDS = [];
for (const [album, rows] of Object.entries(RAW)) {
  rows.forEach(([rarity, emoji, name, flavor], index) => {
    if (rarityIndex[rarity] === undefined) throw Error(`Raridade desconhecida na carta ${name}`);
    CARDS.push(Object.freeze({ id: `${ALBUMS[album].prefix}-${String(index + 1).padStart(2, '0')}`, album, rarity, emoji, name, flavor }));
  });
}
Object.freeze(CARDS);

const BY_ID = Object.freeze(Object.fromEntries(CARDS.map(card => [card.id, card])));

module.exports = { RARITIES, ALBUMS, CARDS, BY_ID, rarityIndex };
