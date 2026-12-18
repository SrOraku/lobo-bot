'use strict';
const CATEGORIES = Object.freeze({
  jogos: '🎮 JOGOS',
  alcateia: '🐺 100 LOBISOMENS',
  floresta: '🌲 FLORESTA VIVA',
  linhagem: '🧬 LINHAGEM',
  midia: '🎬 MÍDIA & DOWNLOADS',
  adm: '🛡️ ADMINISTRAÇÃO',
  seguranca: '🛡️ LOBO SECURITY',
  dono: '👑 DONO',
  util: '🧰 UTILIDADES',
  figurinhas: '✨ FIGURINHAS MÍSTICAS',
  pesquisa: '🔎 PESQUISAS',
  ia: '🧠 INTELIGÊNCIA ARTIFICIAL',
  diversao: '🎭 DIVERSÃO & INTERAÇÃO',
  grupo: '👥 GRUPO',
  info: '📡 INFORMAÇÕES',
  ferramentas: '⚙️ FERRAMENTAS',
  pessoal: '📒 LOBO PESSOAL & ESTUDO',
  comunidade: '🏘️ LOBO COMUNIDADE',
  negocios: '🏪 LOBO NEGÓCIOS',
  escritorio: '🗂️ LOBO OFFICE & CRIAÇÃO',
  rp: '🏙️ ROLEPLAY',
  economia: '💰 ECONOMIA',
  trabalho: '💼 TRABALHO',
  conquistas: '🏆 CONQUISTAS',
  gartic: '🎨 GARTIC',
  social: '💞 INTERAÇÕES SOCIAIS',
  lazer: '🎲 BRINCADEIRAS & LAZER',
  medidor: '📊 MEDIDORES',
  classificacao: '🏅 RANKINGS DIVERTIDOS',
  fortuna: '🔮 SORTE & PREVISÕES',
  baralho: '🃏 CARTAS & COLEÇÕES',
  arenas: '⚔️ ARENA MULTIPLAYER',
  festa: '🎉 BRINCADEIRAS COLETIVAS',
  entretenimento: '🎞️ ENTRETENIMENTO',
  liga: '🏆 EVENTOS DA ALCATEIA',
});
const CATEGORY_ALIASES = {
  gold: 'economia',
  wok: 'economia',
  wokcoin: 'economia',
  lobo: 'alcateia',
  stats: 'rp',
  mod: 'adm',
  geral: 'info',
  lobos: 'alcateia',
  moderacao: 'adm',
  media: 'midia',
  fun: 'diversao',
  interacoes: 'social',
  interacao: 'social',
  brincadeiras: 'lazer',
  medidores: 'medidor',
  rankings: 'classificacao',
  previsoes: 'fortuna',
  sorteios: 'fortuna',
  colecoes: 'baralho',
  cartas: 'baralho',
  arena: 'arenas',
  multiplayer: 'arenas',
  coletivas: 'festa',
  multimidia: 'entretenimento',
  eventosalcateia: 'liga',
};
const GROUPS = {
  alcateia: 'estrategia mudar atacar lobos ranklobos curarlobos infolobos fantasma',
  adm: 'ativacoes ban unban mute unmute kick add promover rebaixar abrirgrupo fechargrupo antilink antifake anticontato antimarcacao antiinatividade limparinatividade marcartodos resetarlobos agendarmensagem autoreply removeautoreply',
  economia: 'gold enviargold rankgold daily loja comprar premiun',
  rp: 'level perfil ranking',
  grupo: 'estatisticas silenciar dessilenciar slowmode inativos convite anuncio apagar',
  pesquisa: 'spotify',
  midia: 'play ytmp3 ytmp4 tiktok ig',
  figurinhas: 'sticker stickeranim toimg',
  diversao: 'dado moeda 8ball piada fato sorteio azar escolher ship',
  jogos: 'akinator',
  dono: 'atualizar painel addadmin removeadmin broadcast',
  info: 'ping uptime plugins',
  comunidade: 'denuncias rede lobocomunidade loborede',
  negocios: 'vendas lobonegocios',
  ia: 'iaconfig', // admin da IA fica no menu da IA, não no !menu adm (que já está no limite de tamanho)
};
const ADDON = {
  alcateia: ['alcateia', 'menu / start / treino / ataque…', 'Central de comandos da alcateia'],
  start: ['alcateia', '', 'Cadastro manual opcional; entrada automática'],
  perfilalcateia: ['alcateia', '', 'Perfil dos lobisomens'],
  treino: ['alcateia', '', 'Treinar; intervalo de 1 hora'],
  formacao: ['alcateia', 'A/D/C quantidade', 'Distribuir lobisomens'],
  ataque: ['alcateia', '@jogador', 'Batalha imediata'],
  rank: ['alcateia', '', 'Top 10'],
  lojaalcateia: ['alcateia', '', 'Loja de boosts • WoK coin'],
  compraralcateia: ['alcateia', 'ID', 'Comprar cura, boost ou treino'],
  clan: ['alcateia', 'criar Nome | entrar Nome | perfil | sair | expulsar @ | lider @', 'Clãs e liderança'],
  expedicao: ['alcateia', 'criar | entrar | status | escolher', 'Faróis da Matilha • exploração cooperativa para 2 a 5'],
  oficina: ['rp', 'receitas | fabricar ID', 'Transformar insumos da cidade e da Floresta Viva em suprimentos e itens de batalha'],
  mercado: ['rp', '[ITEM] | vender ITEM QTD PREÇO | comprar ID | pedidos | pedir ITEM QTD PREÇO | entregar ID | meus | cancelar ID', 'Mercado e encomendas entre jogadores; itens e moedas em custódia, taxa queimada'],
  guerra: ['alcateia', 'atacar N | defender N | placar | regras', 'Guerra semanal de alcateias por territórios; prêmio em WoK coin'],
  evento: ['alcateia', '', 'Evento lunar diário'],
  admin: [
    'dono',
    'status | addmoedas | removemoedas | ban | unban | backup | broadcast | resetcooldown | sethp | addlobos',
    'Administração dos jogos; donos do jogo',
  ],
  rp: ['rp', 'perfil | menu | iniciar', 'Personagem automático; início manual opcional'],
  profissoes: ['rp', '[categoria] [página]', 'Catálogo de 64 profissões'],
  profissao: ['rp', 'ID/nome', 'Escolher carreira'],
  trabalhar: ['rp', '', 'Trabalhar e ganhar WoK coin'],
  acao: ['rp', '[@jogador]', 'Exercer profissão'],
  carteira: ['economia', '', 'Saldo universal de WoK coin'],
  transferir: ['economia', '@jogador quantidade', 'Transferir WoK coin'],
  rploja: ['economia', '[categoria] [página]', 'Loja RP; alimentos, equipamentos, casas e veículos'],
  rpcomprar: ['economia', 'ITEM [quantidade]', 'Comprar na loja RP'],
  usar: ['rp', 'ITEM [@destinatário]', 'Usar item ou entregar presente'],
  inventario: ['rp', '[página]', 'Pertences RP e equipamento ativo'],
  descansar: ['rp', '', 'Descansar e recuperar forças na própria moradia'],
  familia: [
    'rp',
    'criar | convidar | casar | aceitar | recusar | perfil | sair | divorciar | depositar | retirar',
    'Família, casamento e tesouro',
  ],
  olamundo: ['util', '', 'Saudação do plugin'],
};
const DETAILS = {
  admin: [
    'status',
    'addmoedas NUMERO quantidade',
    'removemoedas NUMERO quantidade',
    'ban NUMERO',
    'unban NUMERO',
    'backup',
    'broadcast mensagem',
    'resetcooldown NUMERO',
    'sethp NUMERO 0–100',
    'addlobos NUMERO quantidade',
  ],
  familia: [
    'criar Nome',
    'perfil',
    'convidar @jogador parente/filho/irmao',
    'casar @jogador',
    'aceitar ID',
    'recusar ID',
    'sair',
    'divorciar',
    'depositar quantidade',
    'retirar quantidade',
  ],
  clan: ['criar Nome', 'entrar Nome', 'perfil', 'sair', 'expulsar @membro', 'lider @membro'],
  guerra: ['mapa', 'atacar N', 'defender N', 'placar', 'regras', 'avisos on/off'],
  rp: ['iniciar', 'perfil', 'menu'],
};
function categoryOf(command) {
  if (command.minLevel === 3) return 'dono';
  for (const [category, names] of Object.entries(GROUPS))
    if (names.split(' ').includes(command.name)) return category;
  // Comandos de administrador ficam no !menu adm; os que declaram LOBO SECURITY ficam no !menu seguranca.
  if (command.minLevel > 0) return String(command.category || '').toLowerCase() === 'seguranca' ? 'seguranca' : 'adm';
  const declared = String(command.category || '').toLowerCase();
  const category = CATEGORY_ALIASES[declared] || declared;
  return CATEGORIES[category] ? category : 'util';
}
function buildCatalog(commands, pluginCommands = {}) {
  const catalog = commands
    .filter((c) => !c.menuShortcut && c.name !== 'menu')
    .map((c) => ({
      ...c,
      category: categoryOf(c),
      source: 'core',
      status: 'registrado',
      permission:
        c.name === 'atualizar' || c.minLevel === 3 && c.activationControl
          ? 'dono (identidade verificada)'
          : c.activationControl ? 'dono/admin do grupo; controle delegado' : ['usuário', 'admin do grupo', 'admin do bot', 'dono'][c.minLevel || 0],
    }));
  const occupied = new Set(commands.flatMap((c) => [c.name, ...(c.aliases || [])]));
  for (const name of Object.keys(pluginCommands)) {
    if (occupied.has(name)) continue;
    const [category, args, description] = ADDON[name] || ['util', '', 'Comando de plugin'];
    catalog.push({
      name,
      category,
      description,
      details: DETAILS[name],
      usage: `!${name}${DETAILS[name] ? '' : args ? ' ' + args : ''}`,
      aliases: [],
      minLevel: 0,
      groupOnly: false,
      source: name === 'olamundo' ? 'plugin exemplo' : 'plugin alcateia/RP',
      status: 'carregado',
      permission: name === 'admin' ? 'donos do jogo' : 'usuário; regras do jogo',
    });
  }
  return catalog;
}
module.exports = { CATEGORIES, CATEGORY_ALIASES, ADDON, buildCatalog, categoryOf };
