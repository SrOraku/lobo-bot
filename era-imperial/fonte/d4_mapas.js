/* ===== Os 30 mapas ===== */
const MAPAS = [];
const MAPA = {};
function M(id, nome, forma, bioma, p, raros, regras, dest, txt) {
  const m = Object.assign({ id, num: MAPAS.length + 1, nome, forma, bioma, agua: 0.2, montanha: 0.2, floresta: 0.4, arvore: 1, ouro: 1, pedra: 1, ferro: 1, caca: 1, frutas: 1, peixe: 1, ondula: 1 }, p, { raros, regras, dest, txt });
  MAPAS.push(m); MAPA[id] = m;
}
/* arvore: 1 carvalho, 2 pinheiro, 3 araucária, 4 palmeira, 5 mata tropical, 6 acácia */
M('planicie', 'Planície dos Oito Reis', 'aberto', 'temperado', { floresta: 0.35, montanha: 0.12, agua: 0.1 }, ['cavalos'], [], 'Tudo equilibrado, cavalos', 'Aberto e rápido, bom para aprender');
M('araucarias', 'Mata das Araucárias', 'aberto', 'araucaria', { floresta: 0.62, arvore: 3, frutas: 1.5, montanha: 0.2 }, ['erva_mate'], ['geada', 'neblina_manha'], 'Pinhão, madeira nobre, erva-mate', 'Geada mata roça no inverno e neblina cobre a manhã');
M('pantanal', 'Pantanal das Cheias', 'cheias', 'pantanal', { agua: 0.42, floresta: 0.35, arvore: 5, caca: 2, peixe: 1.6, montanha: 0.04 }, ['especiarias'], ['cheia_ciclica'], 'Peixe, gado, caça', 'A água sobe e desce a cada 4 min e muda os caminhos');
M('grande_rio', 'Grande Rio', 'rio', 'amazonia', { floresta: 0.85, arvore: 5, frutas: 1.6, montanha: 0.03, ouro: 1.1 }, ['especiarias', 'incenso'], ['pepitas'], 'Madeira densa, frutas, ouro de rio', 'Floresta fechada: o rio é a estrada principal');
M('sertao', 'Sertão Rachado', 'pocos', 'sertao', { agua: 0, floresta: 0.18, arvore: 6, pedra: 1.6, caca: 0.7 }, ['sal'], ['pocos'], 'Gado, sal, pedra', 'Água só em 6 poços. Sem poço, a roça para');
M('canions', 'Cânions Vermelhos', 'canions', 'canion', { floresta: 0.15, arvore: 6, montanha: 0.5, ferro: 1.8 }, ['obsidiana'], ['pontes'], 'Ferro, obsidiana', 'Pontes de pedra que podem ser derrubadas');
M('baleias', 'Arquipélago das Baleias', 'ilhas', 'tropical', { floresta: 0.4, arvore: 4, peixe: 2.2, montanha: 0.12 }, ['ambar'], ['baleias'], 'Peixe, âmbar', 'Cada reino numa ilha. Baleia rende muito e afunda canoa');
M('fiordes', 'Fiordes de Gelo', 'fiordes', 'gelo', { floresta: 0.5, arvore: 2, ferro: 1.6, peixe: 1.8, montanha: 0.4 }, ['betume'], ['vento_forte'], 'Ferro, madeira, peixe', 'Vento muda a velocidade dos navios');
M('caravanas', 'Deserto das Caravanas', 'deserto', 'deserto', { agua: 0.02, floresta: 0.12, arvore: 4, ouro: 1.5, montanha: 0.12 }, ['incenso', 'sal'], ['tempestade_areia', 'dunas'], 'Incenso, sal, ouro', 'Tempestade de areia apaga a visão por 40 s');
M('delta', 'Delta das Mil Bocas', 'delta', 'delta', { floresta: 0.3, arvore: 4, peixe: 1.8, montanha: 0.02 }, ['seda'], ['fertil', 'pontes'], 'Roça fértil, peixe', 'Canais por todo lado. Quem tem ponte manda');
M('estepe', 'Estepe Sem Fim', 'aberto', 'estepe', { floresta: 0.08, arvore: 1, caca: 2.4, montanha: 0.08, agua: 0.05 }, ['cavalos'], ['migracao'], 'Cavalos, caça', 'Quase sem madeira. Migração enorme de animais');
M('passo', 'Passo da Montanha', 'passos', 'alpino', { floresta: 0.45, arvore: 2, montanha: 0.6, ferro: 1.6 }, ['jade'], ['avalanche'], 'Ferro, jade', 'Só 3 passagens. Avalanche fecha uma delas');
M('cratera', 'Cratera Adormecida', 'cratera', 'vulcanico', { floresta: 0.35, arvore: 5, ferro: 1.7, montanha: 0.3 }, ['obsidiana', 'agua_termal'], ['vulcao'], 'Obsidiana, água termal, ferro', 'O vulcão avisa e depois entra em erupção. A cinza fertiliza o solo');
M('lago_gelo', 'Lago Congelado', 'lago', 'gelo', { floresta: 0.45, arvore: 2, peixe: 1.8, montanha: 0.15 }, ['ambar'], ['lago_gelo'], 'Peixe, âmbar', 'No inverno o lago vira chão e pode quebrar com peso');
M('rainha', 'Ilha da Rainha', 'ilha_central', 'tropical', { floresta: 0.4, arvore: 4, montanha: 0.15, peixe: 1.4 }, ['seda'], ['ilha_reliquias'], 'Relíquias, seda', 'Uma ilha central guarda 4 das 7 relíquias');
M('muralha_velha', 'Muralha Esquecida', 'muralha', 'temperado', { floresta: 0.4, arvore: 1, pedra: 1.3 }, ['jade'], ['muralha_antiga'], 'Pedra pronta', 'Uma muralha antiga corta o mapa e pode ser consertada');
M('savana', 'Savana das Migrações', 'aberto', 'savana', { floresta: 0.2, arvore: 6, caca: 2.2, montanha: 0.1, agua: 0.12 }, ['marfim'], ['manada'], 'Marfim, gado, caça', 'Manadas atravessam o mapa e derrubam paliçada');
M('floresta', 'Floresta Fechada', 'floresta', 'temperado', { floresta: 1.0, arvore: 1, frutas: 1.6, montanha: 0.08 }, ['incenso'], [], 'Madeira, frutas', 'Tudo é mata. Cada reino abre o próprio caminho');
M('naufragios', 'Costa dos Naufrágios', 'costa', 'tropical', { floresta: 0.35, arvore: 4, ouro: 1.4 }, ['betume'], ['mare'], 'Ouro, betume', 'A maré baixa revela navios com tesouro');
M('tres_rios', 'Três Rios', 'tres_rios', 'temperado', { floresta: 0.35, arvore: 1, peixe: 1.4 }, ['purpura'], ['fertil', 'barragens'], 'Roça fértil, púrpura', 'Barragens podem secar ou inundar o vizinho');
M('oasis', 'Oásis Único', 'oasis', 'deserto', { floresta: 0.08, arvore: 4, montanha: 0.12, frutas: 1.2 }, ['incenso'], ['dunas'], 'Tâmaras, incenso', 'Um só oásis no centro para todos');
M('partida', 'Terra Partida', 'rachaduras', 'canion', { floresta: 0.25, arvore: 6, montanha: 0.3, ferro: 1.8 }, ['meteorito'], ['fendas'], 'Ferro, meteorito', 'Terremotos abrem fendas e criam atalhos');
M('nuvens', 'Planalto das Nuvens', 'planalto', 'alpino', { floresta: 0.35, arvore: 2, montanha: 0.35, pedra: 1.5 }, ['jade', 'erva_mate'], ['neblina_baixa'], 'Jade, chá, pedra', 'Neblina baixa: quem está no alto vê mais longe');
M('ruinas', 'Cidade em Ruínas', 'cidade', 'ruinas', { floresta: 0.25, arvore: 1, pedra: 1.4, montanha: 0.05 }, ['salitre'], ['bairros'], 'Pedra, relíquias', 'Todos começam em bairros de uma metrópole abandonada');
M('estreito', 'Estreito dos Canhões', 'estreito', 'temperado', { floresta: 0.35, arvore: 1, peixe: 1.4 }, ['salitre', 'especiarias'], ['pedagio'], 'Salitre, especiarias', 'Quem domina o estreito cobra pedágio dos navios');
M('templos', 'Selva dos Templos', 'floresta', 'amazonia', { floresta: 0.75, arvore: 5, frutas: 1.6, montanha: 0.1 }, ['jade'], ['templos'], 'Jade, frutas, relíquias', 'Templos com armadilhas e recompensas');
M('tundra', 'Tundra do Marfim', 'aberto', 'tundra', { floresta: 0.18, arvore: 2, caca: 1.3, frutas: 0.4, peixe: 1.5, agua: 0.18 }, ['marfim', 'ambar'], ['frio'], 'Marfim, peles, peixe', 'Comida rara. Fogueira evita perda de PV no frio');
M('salar', 'Salar Branco', 'aberto', 'salar', { floresta: 0.1, arvore: 6, agua: 0.03, montanha: 0.12 }, ['sal', 'ambar'], ['visao_sal'], 'Sal, âmbar', 'Visão +50% e quase nenhum esconderijo');
M('arrozais', 'Arrozais em Degraus', 'terracos', 'arrozal', { floresta: 0.35, arvore: 5, peixe: 1.3 }, ['seda'], ['alagado_lento'], 'Arroz, seda, peixe', 'Terraços alagados deixam soldado lento e aldeão rápido');
M('aleatorio', 'Mundo Aleatório', 'aleatorio', 'temperado', {}, [], [], 'Sorteado', 'Controles para água, montanha, floresta, riqueza e perigo');

/* Biomas: cores do chão. [claro, escuro] por tipo de terreno */
const BIOMAS = {
  temperado: { grama: ['#8fbf4a', '#6fa03a'], seco: ['#c2a868', '#a98d51'], areia: ['#e8d59a', '#d6bd78'], rocha: ['#9a938a', '#746d66'], agua: ['#3f9ec4', '#2a7ba6'], raso: ['#6fc3cf', '#54b0c2'] },
  araucaria: { grama: ['#7fae52', '#5c8c40'], seco: ['#b49a63', '#96804e'], areia: ['#dccb95', '#c6b27a'], rocha: ['#8f8a83', '#6b6661'], agua: ['#3c8fae', '#2a6f8e'], raso: ['#69b1bd', '#4d9dad'] },
  pantanal: { grama: ['#9fbf55', '#7d9f45'], seco: ['#bda76a', '#9d8a52'], areia: ['#ddcb90', '#c8b478'], rocha: ['#958c7e', '#70685c'], agua: ['#4a93a0', '#357884'], raso: ['#7ab8b0', '#62a59f'] },
  amazonia: { grama: ['#6fae4a', '#4a8a38'], seco: ['#a88b55', '#8a6f42'], areia: ['#dcc48a', '#c4a96e'], rocha: ['#827c74', '#625c56'], agua: ['#8a7a4a', '#6b5d38'], raso: ['#a8965e', '#94834f'] },
  sertao: { grama: ['#d3b06a', '#bb9450'], seco: ['#cf9a5c', '#b57f45'], areia: ['#e8cd92', '#d8b876'], rocha: ['#a68972', '#7f6654'], agua: ['#4a9aa8', '#357e8c'], raso: ['#7fc0bd', '#64adac'] },
  canion: { grama: ['#d08a55', '#b86f40'], seco: ['#c97547', '#a95b36'], areia: ['#e8b57c', '#d59c62'], rocha: ['#b35f3c', '#8a4329'], agua: ['#3f94a0', '#2c7682'], raso: ['#73b7b4', '#58a3a2'] },
  tropical: { grama: ['#86c456', '#5fa045'], seco: ['#c9a867', '#ab8a4e'], areia: ['#f4e2ae', '#e6cd8c'], rocha: ['#8e8880', '#69635d'], agua: ['#1fa0c4', '#1379a6'], raso: ['#62d3d2', '#43bfc6'] },
  gelo: { grama: ['#dfe9ee', '#bccfd8'], seco: ['#b8c0bd', '#98a29f'], areia: ['#d8d8cc', '#c2c2b4'], rocha: ['#7f8890', '#5c656d'], agua: ['#2f6f94', '#215474'], raso: ['#6ea9c2', '#5494b0'] },
  deserto: { grama: ['#ecc986', '#dbb068'], seco: ['#e2b872', '#cb9c56'], areia: ['#f3dba2', '#e6c684'], rocha: ['#b78c66', '#926a4a'], agua: ['#2fa0ae', '#1f8090'], raso: ['#74cdc9', '#57bab8'] },
  delta: { grama: ['#9cc750', '#76a53d'], seco: ['#a98755', '#8a6b40'], areia: ['#e6d394', '#d2bb76'], rocha: ['#938b80', '#6f675d'], agua: ['#3f94a4', '#2c7786'], raso: ['#78bfb5', '#5caba4'] },
  estepe: { grama: ['#c9c065', '#aba04d'], seco: ['#cbb06c', '#b19553'], areia: ['#e6d59c', '#d3be7e'], rocha: ['#a0937e', '#7a6f5d'], agua: ['#4a98b4', '#357a95'], raso: ['#7fc0c8', '#65adb8'] },
  alpino: { grama: ['#93b86a', '#6d9750'], seco: ['#a99b7c', '#8a7d61'], areia: ['#cfc6a8', '#b8ae8e'], rocha: ['#8c9096', '#646970'], agua: ['#3f8fb8', '#2b7199'], raso: ['#74b7cb', '#59a4bb'] },
  vulcanico: { grama: ['#7e9a48', '#5e7a38'], seco: ['#7a6458', '#5c4a42'], areia: ['#5b5350', '#464040'], rocha: ['#5a5054', '#3d3539'], agua: ['#2f8ea0', '#216f80'], raso: ['#66b5b0', '#4da19e'] },
  savana: { grama: ['#d8b957', '#bd9a43'], seco: ['#cf9d56', '#b48242'], areia: ['#ecd594', '#dabd76'], rocha: ['#a8856a', '#82634d'], agua: ['#4b9cae', '#367d90'], raso: ['#80c2bf', '#66b0ad'] },
  ruinas: { grama: ['#93a866', '#74894f'], seco: ['#b9ad93', '#9a8f77'], areia: ['#d9cfb2', '#c4b896'], rocha: ['#9b958a', '#75706a'], agua: ['#48889a', '#346c7e'], raso: ['#7eb2b6', '#649fa5'] },
  tundra: { grama: ['#c3c9ae', '#a3aa90'], seco: ['#b0a68c', '#948a70'], areia: ['#d4cfb8', '#bfb99f'], rocha: ['#878a8c', '#62666a'], agua: ['#3d7894', '#2b5c77'], raso: ['#76a6b8', '#5d92a6'] },
  salar: { grama: ['#f2f0ea', '#dcd9d2'], seco: ['#e3dccb', '#cdc4af'], areia: ['#f7f1e2', '#e6dcc6'], rocha: ['#b09a8c', '#8a7568'], agua: ['#7fc4cf', '#5fabb9'], raso: ['#b5e2e2', '#9bd3d5'] },
  arrozal: { grama: ['#8cc653', '#66a53f'], seco: ['#b0935a', '#927744'], areia: ['#e0cb8e', '#cbb372'], rocha: ['#8b8a78', '#67675a'], agua: ['#4795a8', '#33778a'], raso: ['#8fcfbf', '#74bdae'] },
};
const ARVORES = ['', 'Carvalho', 'Pinheiro', 'Araucária', 'Palmeira', 'Mata tropical', 'Acácia'];
/* Objetos de recurso sobre o terreno (camada obj) */
const OBJ = { NADA: 0, ARV1: 1, ARV2: 2, ARV3: 3, ARV4: 4, ARV5: 5, ARV6: 6, FRUTA: 7, PEDRA: 8, OURO: 9, FERRO: 10, RUINA: 11, PEIXE: 12, BALEIA: 13, PEPITA: 14, MEL: 15, ARMAS: 16, TESOURO: 17, TRONCO: 18, PONTE_CAIDA: 19, NAUFRAGIO: 20 };
const OBJ_RES = { 1: 'madeira', 2: 'madeira', 3: 'madeira', 4: 'madeira', 5: 'madeira', 6: 'madeira', 7: 'comida', 8: 'pedra', 9: 'ouro', 10: 'ferro', 11: 'pedra', 12: 'comida', 13: 'comida', 14: 'ouro', 15: 'comida', 16: 'ferro', 20: 'ouro' };
const OBJ_NOME = { 1: 'Carvalho', 2: 'Pinheiro', 3: 'Araucária', 4: 'Palmeira', 5: 'Mata tropical', 6: 'Acácia', 7: 'Frutas', 8: 'Pedra', 9: 'Ouro', 10: 'Ferro', 11: 'Ruína', 12: 'Cardume', 13: 'Baleia', 14: 'Pepitas de rio', 15: 'Colmeia', 16: 'Armas caídas', 17: 'Tesouro', 20: 'Naufrágio' };
const TER = { GRAMA: 0, SECO: 1, AREIA: 2, ROCHA: 3, RASO: 4, FUNDO: 5, ALAGADO: 6, GELO: 7, PONTE: 8, LAVA: 9, FENDA: 10, NEVE: 11, CINZA: 12, PISO: 13 };
const TER_NOME = ['Pasto', 'Terra seca', 'Areia', 'Montanha', 'Água rasa', 'Água funda', 'Alagado', 'Gelo', 'Ponte', 'Lava', 'Fenda', 'Neve', 'Solo de cinza', 'Calçada antiga'];
