/* ===== Era Imperial — tabelas básicas: recursos, eras, unidades, edifícios ===== */
const RES = ['comida', 'madeira', 'pedra', 'ouro', 'ferro', 'fe', 'prestigio'];
const RES_NOME = { comida: 'Comida', madeira: 'Madeira', pedra: 'Pedra', ouro: 'Ouro', ferro: 'Ferro', fe: 'Fé', prestigio: 'Prestígio' };
const RES_DE = { comida: 'de comida', madeira: 'de madeira', pedra: 'de pedra', ouro: 'de ouro', ferro: 'de ferro', fe: 'de Fé', prestigio: 'de Prestígio' };
const COLETA_BASE = { comida: 0.40, madeira: 0.38, pedra: 0.33, ouro: 0.35, ferro: 0.30 };
const TPS = 10;
const NEUTRO = 8, BANDIDO = 9;

const ERAS = [
  { id: 1, nome: 'Fogueira', num: 'I', custo: {}, tempo: 0, txt: 'Aldeões, batedor, clava, paliçada e pesca' },
  { id: 2, nome: 'Bronze', num: 'II', custo: { comida: 400 }, tempo: 60, txt: 'Quartel completo, arco, mercado, torre e barcos' },
  { id: 3, nome: 'Ferro', num: 'III', custo: { comida: 700, ouro: 250 }, tempo: 80, txt: 'Cavalaria, muralha de pedra, cerco, templo e unidade única' },
  { id: 4, nome: 'Coroas', num: 'IV', custo: { comida: 1000, ouro: 600, ferro: 200 }, tempo: 100, txt: 'Castelo, unidade única de elite, espiões e frota pesada' },
  { id: 5, nome: 'Pólvora', num: 'V', custo: { comida: 1400, ouro: 1000, ferro: 400 }, tempo: 120, txt: 'Canhões, mosquetes e Maravilha' },
];

const DURACOES = {
  rapida: { nome: 'Rápida', min: 10, coleta: 3.4, treino: 0.42, custo: 0.85, obra: 0.40, vitoria: 0.5, ano: 5 },
  padrao: { nome: 'Padrão', min: 25, coleta: 1.9, treino: 1.0, custo: 1.0, obra: 1.0, vitoria: 1.0, ano: 12 },
  epica: { nome: 'Épica', min: 60, coleta: 1.4, treino: 1.25, custo: 1.15, obra: 1.2, vitoria: 1.0, ano: 16 },
};
const TAMANHOS = { pequeno: { nome: 'Pequeno', n: 96 }, medio: { nome: 'Médio', n: 128 }, grande: { nome: 'Grande', n: 160 }, gigante: { nome: 'Gigante', n: 200 } };
const DIFICULDADES = {
  aprendiz: { nome: 'Aprendiz', txt: 'Demora a reagir e ataca pouco', reacao: 5.0, aldeoes: 0.55, forca: 1.7, micro: 0, frentes: 1, espioes: 0, ritmo: 0.45, adapta: 0 },
  senhor: { nome: 'Senhor', txt: 'Economia boa, ataques simples', reacao: 2.0, aldeoes: 0.78, forca: 1.35, micro: 0, frentes: 1, espioes: 0, ritmo: 0.75, adapta: 0 },
  rei: { nome: 'Rei', txt: 'Usa contra-unidades, flanco e cerco combinado', reacao: 1.0, aldeoes: 0.92, forca: 1.15, micro: 1, frentes: 1, espioes: 0, ritmo: 1, adapta: 1 },
  imperador: { nome: 'Imperador', txt: 'Ataca em 2 frentes, corta rotas, usa espiões', reacao: 0.5, aldeoes: 1.0, forca: 1.05, micro: 1, frentes: 2, espioes: 1, ritmo: 1, adapta: 1 },
  lenda: { nome: 'Lenda', txt: 'Reação máxima e adapta a estratégia ao seu estilo', reacao: 0.25, aldeoes: 1.08, forca: 1.0, micro: 2, frentes: 2, espioes: 1, ritmo: 1, adapta: 2 },
};

/* Mini-linguagem de efeitos: "alvo.atributo*1.15 alvo.atributo+2 !regra=1 alvo.atributo*1.1@era3" -> objetos {alvo,atributo,op,valor} */
function E(txt) {
  const out = [];
  for (const p of String(txt || '').trim().split(/\s+/)) {
    if (!p) continue;
    let m;
    if ((m = /^!([a-z_0-9]+)(?:=(-?[\d.]+))?$/.exec(p))) { out.push({ alvo: 'todas', regra: m[1], valor: m[2] === undefined ? 1 : +m[2] }); continue; }
    m = /^([a-z_0-9]+)\.([a-z_]+)([*+])(-?[\d.]+)(?:@era(\d))?$/.exec(p);
    if (!m) throw new Error('Efeito inválido: ' + p);
    const e = { alvo: m[1], atributo: m[2], op: m[3] === '*' ? 'mult' : 'soma', valor: +m[4] };
    if (m[5]) e.era = +m[5];
    out.push(e);
  }
  return out;
}

/* ---------------- UNIDADES ---------------- */
const UNIDADES = {};
function defU(id, nome, era, pv, ataque, armadura, alcance, velocidade, custo, tags, extra) {
  UNIDADES[id] = Object.assign({ id, nome, era, pv, ataque, armadura, alcance, velocidade, custo, tags: tags.split(' '), treino: 22, pop: 1, visao: 7, cadencia: 1.5, poderes: {}, txt: '' }, extra || {});
}
defU('aldeao', 'Aldeão', 1, 30, 3, 0, 1, 1.0, { comida: 50 }, 'aldeao civil', { treino: 17, edif: 'centro', visao: 6, txt: 'Coleta, planta, constrói e conserta. Cada um tem nome, ofício e experiência.' });
defU('batedor', 'Batedor', 1, 55, 4, 0, 1, 1.8, { comida: 70 }, 'batedor montado leve tropa', { treino: 18, edif: 'centro', visao: 11, txt: 'Enxerga longe e corre muito. Serve para explorar, não para guerrear.' });
defU('clava', 'Clava', 1, 45, 5, 0, 1, 1.0, { comida: 45 }, 'infantaria leve corpo tropa', { treino: 16, edif: 'quartel', txt: 'O primeiro soldado. Barato e corajoso.' });
defU('lanceiro', 'Lanceiro', 2, 55, 5, 1, 1, 1.0, { comida: 40, madeira: 25 }, 'infantaria lanca corpo tropa', { treino: 19, edif: 'quartel', txt: 'Causa 2,5x em cavalaria.' });
defU('arqueiro', 'Arqueiro', 2, 35, 5, 0, 5, 1.0, { madeira: 30, ouro: 40 }, 'arqueiro distancia leve tropa', { treino: 22, edif: 'campo_tiro', visao: 8, proj: 'flecha', cadencia: 1.8, txt: 'Causa 1,3x em infantaria lenta.' });
defU('escaramucador', 'Escaramuçador', 2, 35, 3, 1, 4, 1.1, { comida: 30, madeira: 35 }, 'escaramucador distancia leve tropa', { treino: 19, edif: 'campo_tiro', visao: 8, proj: 'dardo', cadencia: 1.8, txt: 'Causa 2x em arqueiro.' });
defU('espadachim', 'Espadachim', 2, 65, 8, 2, 1, 0.95, { comida: 55, ouro: 25 }, 'infantaria espada corpo lenta tropa', { treino: 21, edif: 'quartel', txt: 'Causa 1,4x em lanceiro.' });
defU('cavalaria_leve', 'Cavalaria leve', 3, 75, 7, 1, 1, 1.7, { comida: 85 }, 'cavalaria cav_leve montado corpo leve tropa', { treino: 24, edif: 'estabulo', visao: 9, txt: 'Rápida. Causa 1,5x em arqueiro, cerco e sacerdote.' });
defU('cavaleiro', 'Cavaleiro', 3, 110, 11, 3, 1, 1.5, { comida: 70, ouro: 75 }, 'cavalaria cav_pesada montado corpo pesada tropa', { treino: 28, edif: 'estabulo', visao: 8, txt: 'Forte e veloz. Tema os lanceiros.' });
defU('arqueiro_cavalo', 'Arqueiro a cavalo', 3, 60, 6, 1, 4, 1.6, { madeira: 45, ouro: 70 }, 'cavalaria arq_cavalo distancia montado leve tropa', { treino: 28, edif: 'estabulo', visao: 8, proj: 'flecha', cadencia: 1.9, txt: 'Atira e muda de lugar antes da resposta.' });
defU('sacerdote', 'Sacerdote', 3, 35, 0, 0, 6, 0.8, { ouro: 100, fe: 20 }, 'sacerdote civil religioso', { treino: 32, edif: 'templo', visao: 8, txt: 'Cura, anima, converte inimigos e carrega relíquias.' });
defU('espiao', 'Espião', 4, 40, 6, 0, 1, 1.3, { ouro: 120 }, 'espiao leve', { treino: 28, edif: 'taverna', visao: 9, poderes: { oculto: 2.2 }, txt: 'Invisível até chegar perto. Sabota, suborna porteiros e rouba segredos.' });
defU('mosqueteiro', 'Mosqueteiro', 5, 50, 18, 0, 6, 0.95, { comida: 50, ouro: 60, ferro: 10 }, 'polvora distancia tropa', { treino: 27, edif: 'campo_tiro', visao: 8, proj: 'bala', cadencia: 3.0, txt: 'Ignora metade da armadura, mas não atira sob chuva.' });
defU('ariete', 'Aríete', 3, 180, 40, 4, 1, 0.5, { madeira: 160, ouro: 75 }, 'cerco ariete corpo', { treino: 36, edif: 'oficina', so_edificio: 1, cadencia: 2.6, txt: 'Só bate em edifício. Aguenta flechas.' });
defU('catapulta', 'Catapulta', 3, 60, 45, 0, 8, 0.5, { madeira: 160, ouro: 135 }, 'cerco distancia maquina', { treino: 42, edif: 'oficina', visao: 9, proj: 'pedra', cadencia: 5.0, area: 1.3, txt: 'Dano em área. 4x em edifício, fraca contra quem se espalha.' });
defU('torre_cerco', 'Torre de cerco', 4, 220, 0, 3, 1, 0.6, { madeira: 200, ferro: 60 }, 'cerco torre_movel', { treino: 40, edif: 'oficina', txt: 'Encosta na muralha e abre passagem por cima para a infantaria.' });
defU('canhao', 'Canhão', 5, 80, 70, 1, 10, 0.45, { ouro: 220, ferro: 120 }, 'cerco polvora distancia maquina', { treino: 48, edif: 'oficina', visao: 11, pop: 2, proj: 'bala_canhao', cadencia: 5.5, area: 1.2, txt: 'A resposta final para qualquer muralha.' });
defU('canoa_guerra', 'Canoa de guerra', 2, 90, 6, 1, 5, 1.5, { madeira: 90, ouro: 30 }, 'navio canoa distancia', { treino: 26, edif: 'estaleiro', visao: 9, dom: 'agua', proj: 'flecha', cadencia: 1.9, txt: 'Barco rápido de arqueiros.' });
defU('navio_abordagem', 'Navio de abordagem', 3, 160, 12, 3, 1, 1.4, { madeira: 140, ouro: 60 }, 'navio corpo', { treino: 32, edif: 'estaleiro', visao: 8, dom: 'agua', txt: 'Encosta e luta no convés inimigo.' });
defU('navio_fogo', 'Navio de fogo', 3, 110, 25, 1, 2, 1.6, { madeira: 100, ouro: 60 }, 'navio distancia', { treino: 30, edif: 'estaleiro', visao: 8, dom: 'agua', proj: 'fogo', cadencia: 1.6, txt: 'Queima frotas de perto.' });
defU('galeao', 'Galeão', 5, 320, 35, 4, 8, 1.1, { madeira: 300, ouro: 200, ferro: 80 }, 'navio navio_pesado polvora distancia', { treino: 55, edif: 'estaleiro', visao: 10, dom: 'agua', pop: 2, proj: 'bala_canhao', cadencia: 3.8, area: 0.8, txt: 'Castelo flutuante. Bombardeia a costa.' });
defU('elefante', 'Elefante de Combate', 3, 280, 16, 3, 1, 0.8, { comida: 140, ouro: 90 }, 'cavalaria elefante montado corpo pesada tropa', { treino: 40, edif: 'estabulo', pop: 2, cadencia: 2.0, area: 0.9, txt: 'Pisa em tudo. Só alguns povos sabem treinar.' });
defU('barco_pesca', 'Barco de pesca', 1, 45, 0, 0, 1, 1.3, { madeira: 60 }, 'navio civil pesqueiro', { treino: 22, edif: 'porto', visao: 7, dom: 'agua', txt: 'Pesca em mar, rio e lago.' });
defU('caravana', 'Caravana', 2, 70, 0, 0, 1, 1.2, { madeira: 80, ouro: 30 }, 'civil comercio montado', { treino: 24, edif: 'mercado', visao: 6, txt: 'Vai e volta entre mercados. Quanto mais longe, mais ouro.' });
defU('mercante', 'Navio mercante', 2, 110, 0, 1, 1, 1.4, { madeira: 100, ouro: 40 }, 'navio civil comercio', { treino: 26, edif: 'porto', visao: 7, dom: 'agua', txt: 'Comércio pelo mar entre portos.' });
/* Unidades especiais, fora da fila comum */
defU('rei', 'Rei', 1, 220, 14, 3, 1, 1.15, {}, 'rei heroi corpo', { especial: 1, pop: 0, visao: 9, cadencia: 1.3, txt: 'Anima quem luta por perto. Se cair, o reino treme.' });
defU('general', 'General', 2, 170, 13, 3, 1, 1.35, {}, 'general heroi montado corpo', { especial: 1, pop: 0, visao: 9, cadencia: 1.3, txt: 'Comanda o exército. Se sobreviver a você, volta mais forte.' });
defU('heroi', 'Herói', 2, 190, 16, 3, 1, 1.3, {}, 'heroi corpo', { especial: 1, pop: 0, visao: 9, cadencia: 1.2, txt: 'Contratado na taverna com Prestígio.' });
defU('bandido', 'Bandido', 1, 42, 5, 0, 1, 1.05, {}, 'infantaria leve corpo tropa bandido', { especial: 1, pop: 0, txt: 'Nasce onde há fome e pobreza.' });
/* Fauna */
defU('cervo', 'Cervo', 1, 14, 0, 0, 1, 1.7, {}, 'fauna caca', { especial: 1, pop: 0, visao: 4, carne: 140 });
defU('capivara', 'Capivara', 1, 16, 0, 0, 1, 1.2, {}, 'fauna caca', { especial: 1, pop: 0, visao: 4, carne: 120 });
defU('boi', 'Gado', 1, 24, 0, 0, 1, 0.7, {}, 'fauna gado', { especial: 1, pop: 0, visao: 3, carne: 180 });
defU('lobo', 'Lobo', 1, 26, 4, 0, 1, 1.5, {}, 'fauna fera', { especial: 1, pop: 0, visao: 6, carne: 40 });
defU('urso', 'Urso', 1, 90, 9, 1, 1, 1.1, {}, 'fauna fera', { especial: 1, pop: 0, visao: 4, carne: 200 });
defU('mamute', 'Manada', 1, 160, 12, 1, 1, 1.0, {}, 'fauna caca manada', { especial: 1, pop: 0, visao: 4, carne: 320 });

/* Vantagens entre unidades: lidas pela conta de dano */
const VANTAGENS = [
  { de: 'lanca', em: 'cavalaria', mult: 2.5 }, { de: 'lanca', em: 'general', mult: 1.4 },
  { de: 'cavalaria', em: 'arqueiro', mult: 1.5 }, { de: 'cavalaria', em: 'cerco', mult: 1.5 }, { de: 'cavalaria', em: 'sacerdote', mult: 1.5 },
  { de: 'arqueiro', em: 'lenta', mult: 1.3 }, { de: 'escaramucador', em: 'arqueiro', mult: 2.0 },
  { de: 'espada', em: 'lanca', mult: 1.4 },
];

const NIVEIS_XP = [
  { nome: 'Recruta', xp: 0, bonus: 1.0 }, { nome: 'Soldado', xp: 60, bonus: 1.07 },
  { nome: 'Veterano', xp: 180, bonus: 1.15 }, { nome: 'Lenda', xp: 420, bonus: 1.25 },
];

const FORMACOES = {
  linha: { nome: 'Linha', dano: 1.0, vel: 1.0, def: 0, flanco: 1, txt: 'Equilibrada' },
  coluna: { nome: 'Coluna', dano: 0.9, vel: 1.15, def: 0, flanco: 1.2, txt: 'Marcha rápida, luta pior' },
  cunha: { nome: 'Cunha', dano: 1.15, vel: 1.05, def: -1, flanco: 1.1, txt: 'Mais dano, menos defesa' },
  quadrado: { nome: 'Quadrado', dano: 0.9, vel: 0.75, def: 1, flanco: 0, txt: 'Não sofre flanco' },
  escudos: { nome: 'Parede de escudos', dano: 0.8, vel: 0.65, def: 2, flanco: 1, proj: 0.6, txt: 'Flechas causam 40% menos' },
  espalhada: { nome: 'Espalhada', dano: 0.95, vel: 1.0, def: 0, flanco: 1, area: 0.5, txt: 'Metade do dano de cerco' },
  meialua: { nome: 'Meia-lua', dano: 1.08, vel: 0.95, def: 0, flanco: 1, cerca: 1, txt: 'Envolve o inimigo e pega o flanco' },
};

/* ---------------- EDIFÍCIOS ---------------- */
const EDIFICIOS = {};
function defE(id, nome, era, tam, pv, custo, tempo, cat, props, txt) {
  EDIFICIOS[id] = Object.assign({ id, nome, era, tam, pv, custo, tempo, cat, txt, armadura: 1, madeira: 1, visao: 7 }, props || {});
}
defE('centro', 'Centro da cidade', 1, 4, 2600, { madeira: 300, pedra: 200 }, 90, 'economia', { deposito: ['comida', 'madeira', 'pedra', 'ouro', 'ferro'], pop: 10, treina: ['aldeao', 'batedor'], abriga: 15, tiro: { ataque: 6, alcance: 6, cad: 2 }, visao: 10, madeira: 0, tomavel: 1, cultura: 11 }, 'Coração do reino: treina aldeões, guarda recursos e abriga o povo.');
defE('casa', 'Casa', 1, 2, 220, { madeira: 50 }, 16, 'economia', { pop: 8 }, 'Dá lugar para mais 8 pessoas.');
defE('roca', 'Roça', 1, 3, 90, { madeira: 60 }, 14, 'economia', { roca: 1, passavel: 1 }, 'Produz comida. O solo cansa e precisa de descanso.');
defE('curral', 'Curral', 2, 3, 240, { madeira: 90 }, 22, 'economia', { gera: { comida: 0.28 }, curral: 1 }, 'Gado manso dá comida sem parar e aduba as roças vizinhas.');
defE('celeiro', 'Celeiro', 1, 2, 300, { madeira: 80 }, 18, 'economia', { deposito: ['comida'], semEstrago: 1, pesq: 'terra' }, 'Depósito de comida. Protege o estoque de estragar.');
defE('serraria', 'Serraria', 1, 2, 260, { madeira: 70 }, 16, 'economia', { deposito: ['madeira'] }, 'Depósito de madeira perto da floresta.');
defE('pedreira', 'Pedreira', 1, 2, 280, { madeira: 80 }, 16, 'economia', { deposito: ['pedra'] }, 'Depósito de pedra.');
defE('mina', 'Mina', 1, 2, 280, { madeira: 80 }, 16, 'economia', { deposito: ['ouro', 'ferro', 'pedra'] }, 'Depósito de ouro, ferro e pedra. Aprofunde para render mais, com risco de desabar.');
defE('porto', 'Porto pesqueiro', 1, 3, 400, { madeira: 120 }, 26, 'economia', { deposito: ['comida', 'madeira', 'pedra', 'ouro', 'ferro'], treina: ['barco_pesca', 'mercante'], costa: 1, porto: 1, pesq: 'mar' }, 'Barcos de pesca, comércio pelo mar e jangadas para a tropa atravessar.');
defE('mercado', 'Mercado', 2, 3, 760, { madeira: 150 }, 30, 'economia', { treina: ['caravana'], mercado: 1, tomavel: 1 }, 'Compra e vende pelo preço do mapa inteiro. Treina caravanas.');
defE('posto', 'Posto', 1, 2, 320, { madeira: 60, pedra: 20 }, 16, 'economia', { posto: 1, visao: 9 }, 'Controla um recurso raro vizinho.');
defE('quartel', 'Quartel', 1, 3, 900, { madeira: 130 }, 28, 'exercito', { treina: ['clava', 'lanceiro', 'espadachim'], abriga: 10, tomavel: 1 }, 'Treina infantaria.');
defE('campo_tiro', 'Campo de tiro', 2, 3, 800, { madeira: 140 }, 28, 'exercito', { treina: ['arqueiro', 'escaramucador', 'mosqueteiro'] }, 'Treina quem luta de longe.');
defE('estabulo', 'Estábulo', 3, 3, 850, { madeira: 160 }, 30, 'exercito', { treina: ['cavalaria_leve', 'cavaleiro', 'arqueiro_cavalo', 'elefante'] }, 'Treina cavalaria.');
defE('oficina', 'Oficina de cerco', 3, 3, 800, { madeira: 200 }, 34, 'exercito', { treina: ['ariete', 'catapulta', 'torre_cerco', 'canhao'] }, 'Constrói máquinas de cerco.');
defE('estaleiro', 'Estaleiro', 2, 3, 850, { madeira: 150 }, 30, 'exercito', { treina: ['canoa_guerra', 'navio_abordagem', 'navio_fogo', 'galeao'], costa: 1, porto: 1, pesq: 'mar' }, 'Constrói a frota de guerra.');
defE('ferraria', 'Ferraria', 2, 2, 400, { madeira: 120, pedra: 30 }, 26, 'exercito', { pesq: 'aco' }, 'Melhora armas e armaduras a cada era.');
defE('castelo', 'Castelo', 4, 4, 4800, { pedra: 550, ferro: 80 }, 100, 'exercito', { treina: ['*unica'], abriga: 25, tiro: { ataque: 14, alcance: 8, cad: 1.4 }, visao: 12, madeira: 0, tomavel: 1, pop: 10, armadura: 4, cultura: 9 }, 'Fortaleza. Treina a unidade única de elite.');
defE('templo', 'Templo', 3, 3, 900, { madeira: 100, pedra: 80 }, 36, 'povo', { treina: ['sacerdote'], gera: { fe: 0.35 }, cura: { r: 5, v: 1 }, pesq: 'fe', reliquias: 1, madeira: 0, tomavel: 1, felicidade: 6, cultura: 6 }, 'Gera Fé, cura quem está perto e guarda relíquias.');
defE('praca', 'Praça', 2, 3, 200, { madeira: 60, pedra: 60 }, 24, 'povo', { felicidade: 8, festa: 1, madeira: 0, cultura: 4 }, 'Lugar de festa. Deixa o povo feliz.');
defE('biblioteca', 'Biblioteca', 2, 2, 380, { madeira: 120, ouro: 40 }, 30, 'povo', { pesq: 'saber', saber: 0.1, tomavel: 1, cultura: 4 }, 'Pesquisa o ramo Saber e acelera todas as pesquisas.');
defE('hospital', 'Hospital', 3, 3, 380, { madeira: 120, pedra: 60 }, 30, 'povo', { cura: { r: 9, v: 2.2 }, felicidade: 4 }, 'Cura feridos num raio grande.');
defE('taverna', 'Taverna', 2, 2, 320, { madeira: 110, ouro: 30 }, 26, 'povo', { taverna: 1, treina: ['espiao'], felicidade: 4 }, 'Contrata heróis, espiões e vende boatos. Alguns são mentira.');
defE('embaixada', 'Embaixada', 2, 2, 340, { madeira: 100, ouro: 60 }, 26, 'povo', { embaixada: 1, cultura: 4 }, 'Tratados custam menos e a opinião dos outros sobe devagar.');
defE('poco', 'Poço', 1, 1, 200, { pedra: 30 }, 10, 'povo', { poco: 1, madeira: 0 }, 'Apaga fogo por perto e rega roças em terra seca.');
defE('palicada', 'Paliçada', 1, 1, 260, { madeira: 6 }, 4, 'defesa', { muro: 1, visao: 2 }, 'Cerca de madeira. Desenhe com o dedo.');
defE('muralha', 'Muralha', 3, 1, 1200, { pedra: 9 }, 7, 'defesa', { muro: 2, madeira: 0, visao: 3, armadura: 4, abriga: 1 }, 'Muro de pedra. Arqueiros sobem nela.');
defE('portao', 'Portão', 1, 1, 800, { madeira: 20 }, 6, 'defesa', { muro: 1, portao: 1, visao: 4, armadura: 3 }, 'Toque num muro para virar portão. Abre só para você e aliados.');
defE('torre', 'Torre', 2, 1, 1000, { madeira: 60, pedra: 70 }, 30, 'defesa', { tiro: { ataque: 7, alcance: 7, cad: 1.8 }, abriga: 5, visao: 11, madeira: 0, armadura: 3, sinal: 1 }, 'Atira sozinha e enxerga longe.');
defE('fosso', 'Fosso', 2, 1, 999, { comida: 6 }, 6, 'defesa', { fosso: 1, passavel: 1, madeira: 0, freia: 0.4 }, 'Vala que atrasa quem tenta cruzar.');
defE('armadilha', 'Armadilha', 1, 1, 60, { madeira: 25 }, 6, 'defesa', { armadilha: 45, passavel: 1, oculto: 1, visao: 1 }, 'Escondida do inimigo. Dispara uma vez e fere em área.');
defE('farol', 'Farol de sinal', 2, 1, 300, { madeira: 40, pedra: 30 }, 14, 'defesa', { sinal: 2, visao: 13, madeira: 0 }, 'Acende fumaça em cadeia para avisar invasão.');
defE('maravilha', 'Maravilha', 5, 5, 6000, { madeira: 900, pedra: 900, ouro: 900 }, 200, 'final', { maravilha: 1, madeira: 0, visao: 14, armadura: 3, cultura: 14, felicidade: 10 }, 'Proteja por 5 minutos e vença a partida.');

const CATEGORIAS = { economia: 'Economia', exercito: 'Exército', povo: 'Povo e saber', defesa: 'Defesa', final: 'Final' };

/* ---------------- FAMÍLIAS CULTURAIS ---------------- */
const FAMILIAS = {
  americas: { nome: 'Américas', escala: [0, 3, 5, 7, 10], timbre: 'flauta', bpm: 84, tambor: 'fundo' },
  europa: { nome: 'Europa', escala: [0, 2, 3, 5, 7, 9, 10], timbre: 'alaude', bpm: 92, tambor: 'caixa' },
  mediterraneo: { nome: 'Mediterrâneo Antigo', escala: [0, 1, 4, 5, 7, 8, 10], timbre: 'lira', bpm: 88, tambor: 'moldura' },
  oriente: { nome: 'Oriente Médio e Estepes', escala: [0, 1, 4, 5, 7, 8, 11], timbre: 'palheta', bpm: 98, tambor: 'darbuka' },
  africa: { nome: 'África', escala: [0, 2, 4, 7, 9], timbre: 'lamela', bpm: 108, tambor: 'conversa' },
  asia: { nome: 'Ásia e Oceania', escala: [0, 2, 5, 7, 9], timbre: 'corda', bpm: 80, tambor: 'grande' },
};

/* ---------------- RECURSOS RAROS ---------------- */
const RAROS = {
  sal: { nome: 'Sal', cor: '#f4f6f7', txt: 'A comida estocada não estraga no inverno', ef: E('!sal') },
  cavalos: { nome: 'Cavalos selvagens', cor: '#a0673a', txt: 'Cavalaria treina 25% mais rápido', ef: E('cavalaria.treino*0.75') },
  especiarias: { nome: 'Especiarias', cor: '#d9641e', txt: '+20% de lucro no comércio', ef: E('reino.comercio*1.2') },
  seda: { nome: 'Seda', cor: '#c77dd6', txt: 'Tratados custam metade do Prestígio', ef: E('reino.custo_tratado*0.5') },
  salitre: { nome: 'Salitre', cor: '#d8d2b0', txt: 'Pólvora custa 20% menos ferro', ef: E('polvora.custo_ferro*0.8') },
  obsidiana: { nome: 'Obsidiana', cor: '#2b2440', txt: 'Infantaria leve ganha +2 de ataque', ef: E('infantaria_leve.ataque+2') },
  jade: { nome: 'Jade', cor: '#39b27a', txt: '+1 de Fé a cada 3 s', ef: E('!fe_passiva=0.333') },
  ambar: { nome: 'Âmbar', cor: '#f0a020', txt: 'Tecnologias custam 10% menos ouro', ef: E('pesquisa.custo_ouro*0.9') },
  erva_mate: { nome: 'Erva-mate', cor: '#5f8f2f', txt: 'Aldeões trabalham 10% mais rápido', ef: E('coleta.rendimento*1.1') },
  incenso: { nome: 'Incenso', cor: '#c9a27a', txt: 'Templos curam o dobro', ef: E('templo.cura*2') },
  marfim: { nome: 'Marfim', cor: '#fff3d6', txt: 'Libera 3 elefantes mercenários', ef: E('!elefantes_mercenarios=3') },
  purpura: { nome: 'Púrpura', cor: '#7d1f6b', txt: 'O rei ganha +25% no raio de moral', ef: E('!raio_rei=1.25') },
  betume: { nome: 'Betume', cor: '#3a2d28', txt: 'Torres e navios lançam fogo', ef: E('!betume') },
  agua_termal: { nome: 'Água termal', cor: '#7fd6e8', txt: 'Feridos perto do posto curam 3 PV/s', ef: E('!termal=3') },
  meteorito: { nome: 'Meteorito', cor: '#8a7fb0', txt: 'Uma arma lendária para um herói', ef: E('!arma_lendaria') },
};

/* ---------------- PERSONALIDADES ---------------- */
const TRACOS = {
  conquistador: { nome: 'Conquistador', txt: 'Ataca cedo e respeita quem resiste', atacar: 1.5, crescer: 0.9, defender: 0.8, comerciar: 0.7, maravilha: 0.6, exercito: 1.25, paz: 0.5 },
  mercador: { nome: 'Mercador', txt: 'Compra a paz e sabota pelo preço do mercado', atacar: 0.7, crescer: 1.1, comerciar: 2.0, sabotar: 1.4, paz: 1.6, exercito: 0.85 },
  construtor: { nome: 'Construtor', txt: 'Muralhas altas, corre para a Maravilha', atacar: 0.65, defender: 1.4, maravilha: 2.2, paz: 1.3, muros: 2, exercito: 0.9 },
  devoto: { nome: 'Devoto', txt: 'Converte vilas e odeia quem queima templo', atacar: 0.8, fe: 2.4, paz: 1.1 },
  traicoeiro: { nome: 'Traiçoeiro', txt: 'Assina tratado e quebra na melhor hora', atacar: 1.1, sabotar: 1.8, paz: 1.4, trai: 1 },
  honrado: { nome: 'Honrado', txt: 'Nunca trai e se une contra traidores', atacar: 0.9, defender: 1.2, paz: 1.2, trai: -1 },
  paranoico: { nome: 'Paranoico', txt: 'Muitas torres e espiões, desconfia de presente', atacar: 0.7, defender: 1.8, sabotar: 1.3, paz: 0.6, muros: 2, torres: 2 },
  vingativo: { nome: 'Vingativo', txt: 'Persegue quem o atacou até o fim', atacar: 1.2, paz: 0.5, vinga: 1 },
  sabio: { nome: 'Sábio', txt: 'Pesquisa rápido e evita guerra longa', atacar: 0.75, crescer: 1.3, pesquisa: 1.8, paz: 1.4, maravilha: 1.3 },
  oportunista: { nome: 'Oportunista', txt: 'Ataca quem já está apanhando', atacar: 1.15, oportuno: 1, paz: 0.9 },
  festeiro: { nome: 'Festeiro', txt: 'Povo feliz, muita comida gasta, exército caro', atacar: 0.85, festa: 2, crescer: 1.1, exercito: 0.85, paz: 1.2 },
  sonhador: { nome: 'Sonhador', txt: 'Faz planos estranhos e às vezes geniais', atacar: 1.0, maravilha: 1.5, sorte: 1, reliquias: 1.8 },
};

const FELIC = [[75, 'Povo radiante'], [50, 'Povo contente'], [25, 'Povo inquieto'], [0, 'Povo em revolta']];
const IMPOSTOS = [
  { nome: 'Nenhum', ouro: 0, fel: 12 }, { nome: 'Leve', ouro: 0.010, fel: 0 }, { nome: 'Pesado', ouro: 0.022, fel: -14 }, { nome: 'Esmagador', ouro: 0.040, fel: -32 },
];
const ESTACOES = ['Primavera', 'Verão', 'Outono', 'Inverno'];
const EVENTOS_RAROS = {
  eclipse: 'Eclipse: o dia vira noite por 40 s e a moral de todos cai',
  cometa: 'Cometa: templos geram o dobro de Fé por 2 min',
  peste: 'Peste: aldeões adoecem nas cidades sem hospital',
  terremoto: 'Terremoto: edifícios perdem PV e a terra se abre',
  fartura: 'Ano de fartura: coleta de comida +50% por 3 min',
  gafanhotos: 'Gafanhotos: roças são devoradas',
  aurora: 'Aurora: a noite clareia e o povo se alegra',
};

const VITORIAS = {
  conquista: { nome: 'Conquista', txt: 'Destruir ou tomar todos os centros da cidade inimigos' },
  maravilha: { nome: 'Maravilha', txt: 'Construir a Maravilha e protegê-la por 5 min' },
  reliquias: { nome: 'Relíquias', txt: 'Guardar 5 das 7 relíquias por 4 min' },
  rotas: { nome: 'Rotas', txt: 'Controlar 70% dos mercados do mapa por 4 min' },
  fe: { nome: 'Fé', txt: 'Converter 3 cidades inimigas ou juntar 3.000 de Fé' },
  regicidio: { nome: 'Regicídio', txt: 'Matar os reis inimigos. O rei anda no mapa' },
  prestigio: { nome: 'Prestígio', txt: 'Maior pontuação quando o tempo acabar' },
};

const REGRAS_EXTRAS = {
  regicidio: { nome: 'Regicídio', txt: 'Rei morto, reino derrotado' },
  sem_muralhas: { nome: 'Sem muralhas', txt: 'Ninguém ergue muro, portão ou paliçada' },
  so_infantaria: { nome: 'Só infantaria', txt: 'Sem cavalaria, navio de guerra ou pólvora' },
  inverno_eterno: { nome: 'Inverno eterno', txt: 'A roça só rende um terço e o frio não passa' },
  nevoa_total: { nome: 'Névoa total', txt: 'O que sai da vista volta a ficar escuro' },
  tregua: { nome: 'Trégua de 5 minutos', txt: 'Ninguém pode atacar nos primeiros 5 min' },
  civs_secretas: { nome: 'Civilizações secretas', txt: 'Ninguém sabe quem é quem até se encontrar' },
};
