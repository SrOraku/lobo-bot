'use strict';
const { CATEGORIES } = require('../menus/catalog');
const features = new Map(),
  aliases = new Map();
function registerFeature(feature) {
  if (
    !/^[a-z][a-z0-9_-]*$/.test(feature.id) ||
    features.has(feature.id) ||
    typeof feature.handler !== 'function'
  )
    throw Error('Registro de ativação inválido/duplicado.');
  const item = Object.freeze({
    aliases: [],
    default: false,
    adminOnly: true,
    botAdminRequired: false,
    bulkSafe: false,
    groupOnly: true,
    dependencies: [],
    incompatibilities: [],
    ...feature,
  });
  const keys = [item.id, ...item.aliases].map(alias => String(alias).trim().toLowerCase());
  if (new Set(keys).size !== keys.length || keys.some(key => !key || aliases.has(key)))
    throw Error('Alias duplicado de ativação.');
  // Validate the complete registration before mutating either index.
  for (const key of keys) aliases.set(key, item.id);
  features.set(item.id, item);
  return item;
}
function feature(name) {
  return features.get(
    aliases.get(
      String(name || '')
        .trim()
        .toLowerCase(),
    ),
  );
}
function list() {
  return [...features.values()];
}
function add(id, name, category, handler, options = {}) {
  return registerFeature({ id, name, description: name, category, handler, ...options });
}
const protection = (...args) => require('../handlers/protection').handleProtection(...args);
for (const [id, name, column, aka] of [
  ['antilink', 'AntiLink geral', 'antilink', ['anti-link', 'antilinkgeral']],
  ['antifake', 'AntiFake brasileiro', 'antifake', []],
  ['anticontato', 'AntiContato', 'anticontact', ['anticontact']],
  ['antimarcacao', 'AntiMarcação excessiva', 'antitag', ['antitag']],
])
  add(id, name, 'moderação', protection, {
    legacyColumn: column,
    aliases: aka,
    botAdminRequired: true,
  });
for (const [id, name, aka] of [
  ['antilinkgrupo', 'AntiLink de grupos WhatsApp', ['anticonvite', 'antilinkwhatsapp']],
  ['antilinkexterno', 'AntiLink externo', []],
  ['antispam', 'AntiMensagem repetida', ['antirepeticao']],
  ['antiflood', 'AntiFlood de mensagens', []],
  ['antilocalizacao', 'AntiLocalização', []],
  ['antidocumento', 'AntiDocumento', []],
  ['antiaudio', 'AntiÁudio', []],
  ['antivideo', 'AntiVídeo', []],
  ['antiimagem', 'AntiImagem', []],
  ['antisticker', 'AntiFigurinha', ['antifigurinha']],
  ['antiviewonce', 'AntiViewOnce', []],
  ['antipalavrao', 'AntiPalavrão', ['antipalavra', 'antipalavroes']],
])
  add(id, name, 'moderação', protection, { aliases: aka, botAdminRequired: true, ...(id === 'antipalavrao' ? { menu: 'seguranca' } : {}) });
add(
  'antiraid',
  'Anti-Raid',
  'moderação',
  (...a) => require('../handlers/groupEvents').handleGroupParticipantsUpdate(...a),
  { aliases: ['anti-raid'], botAdminRequired: true, menu: 'seguranca',
    description: 'Muitas entradas em pouco tempo fecham o grupo para só administradores falarem e avisam os admins.' },
);
add(
  'antiinatividade',
  'Limpeza manual de inativos',
  'moderação',
  (...a) => require('../commands/moderation').limparInatividade(...a),
  {
    legacyColumn: 'antiinactivity',
    botAdminRequired: true,
    description: 'Habilita a limpeza por comando; não expulsa pessoas em segundo plano.',
  },
);
add(
  'bemvindo',
  'Bem-vindo com imagem',
  'grupo',
  (...a) => require('../handlers/groupEvents').handleGroupParticipantsUpdate(...a),
  { aliases: ['welcome', 'bem-vindo','boasvindas','boas-vindas'], legacyColumn: 'welcome', default: true, bulkSafe: true },
);
add(
  'despedida',
  'Despedida',
  'grupo',
  (...a) => require('../handlers/groupEvents').handleGroupParticipantsUpdate(...a),
  { aliases: ['goodbye', 'bye'], legacyColumn: 'goodbye', default: true, bulkSafe: true },
);
add(
  'autoresposta',
  'AutoResposta',
  'grupo',
  (...a) => require('../handlers/autoReply').handleAutoReply(...a),
  { aliases: ['autoreply'], legacyColumn: 'auto_reply', default: true, bulkSafe: true },
);
add('xp', 'Ganho de XP', 'sistemas', (...a) => require('../handlers/xp').handleXP(...a), {
  default: true,
  bulkSafe: true,
});
add('level', 'Aviso de nível', 'sistemas', (...a) => require('../handlers/xp').handleXP(...a), {
  legacyColumn: 'level_up_msg',
  default: true,
  bulkSafe: true,
  dependencies: ['xp'],
});
add('autodownload', 'Download automático de redes sociais', 'sistemas',
  (...args) => require('../handlers/autoDownload').handleAutoDownload(...args), {
    default: false, bulkSafe: false, aliases: ['autodl', 'autobaixar'],
    description: 'Baixa links públicos das redes suportadas pela API Bronxys.',
    isConfigured: () => !!require('../integrations/bronxys/key').getKey(),
  });
add('autofigurinha', 'Auto Figurinha', 'sistemas',
  (...args) => require('../handlers/sticker-automation').handleStickerAutomation(...args), {
    default: false, bulkSafe: false, aliases: ['autofig', 'autosticker'],
    description: 'Toda foto ou vídeo de até 30 s vira figurinha com o nome do grupo e de quem enviou.',
  });
for (const [id, name, description] of [
  ['brincadeiras', 'Brincadeiras', 'Liga ou desliga todas as brincadeiras: interações, medidores, rankings, sorteios, jogos sociais e cartas.'],
  ['interacoes', 'Interações entre membros', 'Beijo, abraço, namoro, amizade, duelo e outras interações com marcação.'],
  ['medidores', 'Medidores divertidos', 'Porcentagens fictícias como sigmômetro, lobômetro e fofurômetro.'],
  ['rankings', 'Rankings divertidos', 'Rankings de brincadeira (por participação voluntária) e de estatísticas reais.'],
  ['previsoes', 'Sorte e previsões', 'Sorte do dia, oráculo, profecias, destino, nomes e títulos fictícios.'],
  ['minijogos', 'Minijogos sociais', 'Charadas, lógica, sudoku, labirinto, emojis e outros minijogos.'],
  ['multiplayer', 'Arena multiplayer', 'Partidas entre membros com convite, turnos, desistência e placar.'],
  ['coletivas', 'Brincadeiras coletivas', 'Jogos para o grupo todo: verdade, lobisomem, bingo, torneio e mais.'],
  ['multimidia', 'Entretenimento multimídia', 'Memes, GIFs de lobo, fofura, curiosidades e figurinhas aleatórias.'],
  ['colecoes', 'Coleções de cartas', 'Cartas de 10 raridades, álbuns, trocas e medalhas conquistadas jogando.'],
  ['eventosalcateia', 'Eventos da alcateia', 'Desafios do dia, temporadas, hall da fama e calendário de eventos.'],
]) add(id, name, 'sistemas', async () => false, { default: true, bulkSafe: true, description });
add('lobomoderacao', 'Lobo Moderação', 'sistemas', async () => false, {
  default: true, bulkSafe: false, aliases: ['moderacaoextra', 'silenciogrupo'], menu: 'grupo',
  description: 'Silêncio com prazo e modo lento (o bot apaga as mensagens enquanto a regra vale), além de !admins, !membros, !inativos, !convite, !anuncio e !apagar.',
});
add('lobocomunidade', 'Lobo Comunidade', 'sistemas', async () => false, {
  default: true, bulkSafe: true, aliases: ['comunidadegrupo', 'chamadosgrupo'], menu: 'comunidade',
  description: 'Chamados, denúncias para admins, FAQ, biblioteca de documentos e diretório voluntário do grupo (!chamado, !faq, !biblioteca).',
});
add('lobonegocios', 'Lobo Negócios', 'sistemas', async () => false, {
  default: false, bulkSafe: false, aliases: ['negociosgrupo', 'lojagrupo'], menu: 'negocios',
  description: 'Catálogo, estoque, pedidos, orçamento, vendas e fila de atendimento. O bot não processa pagamentos (!catalogo, !pedido).',
});
add('loborede', 'Rede de grupos', 'sistemas', async () => false, {
  default: false, bulkSafe: false, aliases: ['redegrupo', 'networkgrupo'], menu: 'comunidade',
  description: 'Liga este grupo a outros só com o aceite de um admin de cada lado; comunicados e comparativos entre grupos ligados (!rede).',
});
add('loboescritorio', 'Lobo Office', 'sistemas', async () => false, {
  default: true, bulkSafe: true, aliases: ['officegrupo', 'escritoriogrupo'], menu: 'escritorio',
  description: 'PDF, ZIP seguro, leitura de QR, código de barras, docx/xlsx e ferramentas de imagem (!pdf, !zip, !lerqr, !docx, !banner).',
});
add('lobopersona', 'Persona da IA do grupo', 'sistemas', async () => false, {
  default: true, bulkSafe: true, aliases: ['personagrupo'], menu: 'ia',
  description: 'Admins definem o tom das respostas da IA neste grupo (!persona). Nunca muda regras de segurança.',
});
add('lobobase', 'Base de conhecimento do grupo', 'sistemas', async () => false, {
  default: false, bulkSafe: false, aliases: ['basegrupo', 'conhecimentogrupo'], menu: 'ia',
  description: 'Liga o !base (busca no FAQ e na biblioteca, com fonte) e deixa a IA usar esse material como informação (!base, !iaconfig).',
});
add('lobovivo', 'Lobo Vivo (personalidade)', 'sistemas', async () => false, {
  default: false, bulkSafe: false, aliases: ['personalidadelobo', 'lobo-vivo'],
  description: 'O bot conversa quando chamado, dá bom dia, comemora e fala sozinho com frequência limitada (!lobovivo).',
});
add('aniversarioauto', 'Parabéns automático de aniversário', 'sistemas', async () => false, {
  default: true, bulkSafe: true, aliases: ['aniversarios', 'parabensauto'],
  description: 'No dia do aniversário de quem se cadastrou (!aniversario), o Lobo dá parabéns uma vez por ano.',
});
add('statsgrupo', 'Estatísticas do grupo', 'sistemas', async () => false, {
  default: true, bulkSafe: true, aliases: ['estatisticasdogrupo', 'contadores'],
  description: 'Conta mensagens, comandos, horários e entradas/saídas só como números somados, sem guardar conteúdo (!statsgrupo).',
});
add('figurinhasom', 'Figurinhas de som', 'sistemas',
  (...args) => require('../handlers/sticker-automation').handleStickerAutomation(...args), {
    default: true, bulkSafe: true,
    description: 'Toca o som vinculado quando alguém envia uma figurinha cadastrada em !figsom.',
  });
add('figbibgrupo', 'Coleção de figurinhas do grupo', 'sistemas', async () => false, {
  default: true, bulkSafe: true, aliases: ['bibliotecagrupo', 'colecaogrupo'], menu: 'figurinhas',
  description: 'Membros guardam figurinhas na coleção do grupo (!guardarfig grupo). Desligado, só administradores guardam nela.',
});
for (const id of [
  'jogos',
  'alcateia',
  'rp',
  'economia',
  'midia',
  'figurinhas',
  'pesquisa',
  'diversao',
  'grupo',
  'info',
  'util',
])
  add(id, CATEGORIES[id], 'setores', (...a) => require('../core/commandRegistry').execute(...a), {
    source: 'sector',
    default: true,
    bulkSafe: true,
    permission: 'delegated',
  });
for(const[id,name]of [['antiroubo','Anti-Roubo administrativo'],['antipromote','Anti-Promote'],['antidemote','Anti-Demote'],['antimasskick','Anti-remoção em massa'],['antimasspromote','Anti-promoção em massa'],['lockname','Nome protegido'],['lockdesc','Descrição protegida'],['lockpic','Foto protegida'],['antiedit','Anti-Edit'],['somenteadmins','Comandos somente para admins']])add(id,name,'LOBO SECURITY',(...args)=>require('../security/groups/service').security().engine.process(...args),{security:true,default:false,bulkSafe:false});
module.exports = { registerFeature, feature, list };
