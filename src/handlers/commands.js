'use strict';
const { register } = require('../core/commandRegistry');
const { LEVELS }   = require('../middlewares/permissions');
const wolf  = require('../commands/wolf');
const mod   = require('../commands/moderation');
const gold  = require('../commands/gold');
const stats = require('../commands/stats');
const media = require('../commands/media');
const stick = require('../commands/stickers');
const fun   = require('../commands/fun');
const admin = require('../commands/admin');
const menu  = require('../commands/menu');
const updater = require('../commands/update');

let commandsLoaded=false;
function loadAllCommands() {
  if(commandsLoaded) return;
  const r = (def) => register(def);

  r({name:'ativacoes',activationControl:true,aliases:['ativações'],description:'Painel de setores e permissões do grupo',category:'adm',usage:'!ativacoes [setor modo]',handler:require('../commands/activations').activations,groupOnly:true});

  for (const [name, mode, description] of [
    ['boton', 'on', 'Ligar o bot neste grupo'],
    ['botoff', 'off', 'Pausar o bot neste grupo'],
  ]) {
    r({ name, description, category: 'dono', minLevel: LEVELS.OWNER, groupOnly: true,
      activationControl: true, concurrency: 'chat',
      handler: require('../commands/activations').createActivationHandler({ botMode: mode }) });
  }

  r({name:'atalhos',description:'Versões curtas dos comandos, sem trocar os originais',category:'info',handler:require('../commands/shortcuts').shortcuts});

  // Menu
  r({name:'menu',    aliases:['ajuda','help'], description:'Menu principal',     category:'geral',  usage:'!menu [categoria]', example:'!menu gold', handler:menu.menu});

  for (const category of Object.keys(require('../menus/catalog').CATEGORIES)) {
    if (['rp','alcateia','gartic','conquistas','floresta','linhagem'].includes(category)) continue; // rotas próprias (plugin ou painel)
    if (require('../core/commandRegistry').registry.has(category)) continue;
    r({name:category, menuShortcut:true, category:'geral', description:'Abrir menu '+category, handler:(sock,ctx)=>menu.menu(sock,{...ctx,args:[category]})});
  }

  // 100 Lobisomens
  r({name:'estrategia',aliases:['strategy'],  description:'Ver estratégia',      category:'lobo',   usage:'!estrategia',                            example:'!estrategia',                 handler:wolf.verEstrategia});
  r({name:'mudar',                             description:'Mudar estratégia',   category:'lobo',   usage:'!mudar estrategia ataque:X defesa:Y contra:Z', example:'!mudar estrategia ataque:40 defesa:35 contra:25', handler:wolf.mudarEstrategia});
  r({name:'atacar',                            description:'Atacar guerreiro (marque, responda ou envie o número)',   category:'lobo',   usage:'!atacar @usuário',                       example:'!atacar @membro',             handler:wolf.atacar,    groupOnly:true});
  r({name:'lobos',   aliases:['matilha'],      description:'Ver sua matilha',    category:'lobo',   usage:'!lobos',                                 example:'!lobos',                      handler:async(sock,ctx)=>{await wolf.meusLobos(sock,ctx);if(ctx.command==='matilha')return require('../commands/expansion').handler('atividadegrupo')(sock,ctx);}});
  r({name:'ranklobos',                         description:'Ranking batalhas',   category:'lobo',   usage:'!ranklobos',                             example:'!ranklobos',                  handler:wolf.rankLobos});
  r({name:'curarlobos',aliases:['curar'],      description:'Curar lobos (200💰)',category:'lobo',   usage:'!curarlobos',                            example:'!curarlobos',                 handler:wolf.curarLobos});
  r({name:'resetarlobos',                      description:'Resetar lobos',      category:'lobo',   usage:'!resetarlobos [@usuário]',               example:'!resetarlobos',               handler:wolf.resetarLobos, minLevel:LEVELS.BOT_ADMIN});
  r({name:'infolobos',aliases:['lobosinfo'],   description:'Guia do jogo',       category:'lobo',   usage:'!infolobos',                             example:'!infolobos',                  handler:wolf.infoJogo});
  r({name:'lua',     aliases:['faselua','faseluar','lunafase'], description:'Fase lunar atual e efeitos na batalha', category:'lobo', usage:'!lua', example:'!lua', handler:wolf.fasesDaLua});
  r({name:'fantasma',aliases:['grim','vladren','vampiro'],description:'Vladren Noctis, Soberano da Noite Eterna (NPC do bot): status e incursões (!vampiro mostra a ficha)',category:'lobo',usage:'!fantasma [on|off] | !vampiro',example:'!vampiro',handler:require('../commands/ghost').fantasma,groupOnly:true});

  // Gold
  r({name:'gold',aliases:['wok','wokcoin','saldo','carteira'],description:'Ver saldo de WoK coin',           category:'gold',   usage:'!gold [@usuário]',                       example:'!gold',                       handler:gold.verGold});
  r({name:'enviargold',aliases:['pay','pagar','enviarwok'],description:'Transferir WoK coin',    category:'gold',   usage:'!enviargold @usuário [valor]',            example:'!enviargold @amigo 100',      handler:gold.enviarGold});
  r({name:'rankgold', aliases:['topgold','rankwok'],     description:'Top mais ricos',     category:'gold',   usage:'!rankgold',                              example:'!rankgold',                   handler:gold.rankGold});
  r({name:'daily',    aliases:['diario'],      description:'Recompensa diária',  category:'gold',   usage:'!daily',                                 example:'!daily',                      handler:gold.daily});
  r({name:'loja',     aliases:['shop'],        description:'Loja da matilha',    category:'gold',   usage:'!loja',                                  example:'!loja',                       handler:gold.loja});
  r({name:'comprar',  aliases:['buy'],         description:'Comprar item',       category:'gold',   usage:'!comprar [ID]',                           example:'!comprar 2',                  handler:gold.comprar});
  r({name:'premiun',  aliases:['premium'],     description:'Info premium',       category:'gold',   usage:'!premiun',                               example:'!premiun',                    handler:gold.premiumInfo});

  r({name:'titulos',description:'Seus títulos adquiridos',category:'gold',handler:gold.titulos});
  r({name:'titulo',description:'Equipar um título adquirido',category:'gold',usage:'!titulo usar ID',handler:gold.titulo});

  // Stats
  r({name:'level',    aliases:['lvl','xp'],    description:'Ver nível e XP',     category:'stats',  usage:'!level [@usuário]',                      example:'!level',                      handler:stats.verLevel});
  r({name:'perfil',   aliases:['profile'],     description:'Ficha completa',     category:'stats',  usage:'!perfil [@usuário]',                     example:'!perfil',                     handler:stats.perfil});
  r({name:'ranking',  aliases:['top'],         description:'Ranking geral',      category:'stats',  usage:'!ranking',                               example:'!ranking',                    handler:stats.rankGeral});
  r({name:'estatisticas',aliases:['stats'],    description:'Stats do grupo',     category:'stats',  usage:'!stats',                                 example:'!stats',                      handler:stats.estatisticasGrupo, groupOnly:true});

  // Moderação
  r({name:'ban',                               description:'Remover do grupo e bloquear comandos',       category:'mod',    usage:'!ban @usuário',                          example:'!ban @membro',                handler:mod.ban,              minLevel:LEVELS.GROUP_ADMIN, groupOnly:true, requiresBotAdmin:true});
  r({name:'unban',                             description:'Liberar comandos neste grupo',           category:'mod',    usage:'!unban @usuário',                        example:'!unban @membro',              handler:mod.unban,            minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'mute',                              description:'Silenciar',          category:'mod',    usage:'!mute @usuário',                         example:'!mute @membro',               handler:mod.mute,             minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'unmute',                            description:'Desmutar',           category:'mod',    usage:'!unmute @usuário',                       example:'!unmute @membro',             handler:mod.unmute,           minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'kick',     aliases:['remover'],     description:'Remover do grupo',   category:'mod',    usage:'!kick @usuário',                         example:'!kick @membro',               handler:mod.kick,             minLevel:LEVELS.GROUP_ADMIN, groupOnly:true, requiresBotAdmin:true});
  r({name:'add',                               description:'Adicionar ao grupo', category:'mod',    usage:'!add [número]',                          example:'!add 5543999999999',           handler:mod.add,              minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'promover', aliases:['promote'],     description:'Tornar admin',       category:'mod',    usage:'!promover @usuário',                     example:'!promover @membro',           handler:mod.promover,         minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'rebaixar', aliases:['demote'],      description:'Remover admin',      category:'mod',    usage:'!rebaixar @usuário',                     example:'!rebaixar @membro',           handler:mod.rebaixar,         minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'abrirgrupo',aliases:['abrir'],      description:'Abrir grupo',        category:'mod',    usage:'!abrirgrupo',                            example:'!abrirgrupo',                 handler:mod.abrirGrupo,       minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'fechargrupo',aliases:['fechar'],    description:'Fechar grupo',       category:'mod',    usage:'!fechargrupo',                           example:'!fechargrupo',                handler:mod.fecharGrupo,      minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'antilink',                          description:'Toggle anti-link',   category:'mod',    usage:'!antilink [modo]',                       example:'!antilink delete',            handler:mod.toggleAntilink,   minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'antifake',                          description:'Toggle anti-fake',   category:'mod',    usage:'!antifake',                              example:'!antifake',                   handler:mod.toggleAntifake,   minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'anticontato',                       description:'Toggle anti-contato',category:'mod',    usage:'!anticontato',                           example:'!anticontato',                handler:mod.toggleAnticontato,minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'antimarcacao',                      description:'Anti-marcação',      category:'mod',    usage:'!antimarcacao',                          example:'!antimarcacao',               handler:mod.toggleAntitag,    minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'antiinatividade',                   description:'Anti-inatividade',   category:'mod',    usage:'!antiinatividade [dias]',                example:'!antiinatividade 7',          handler:mod.toggleAntiInatividade,minLevel:LEVELS.GROUP_ADMIN,groupOnly:true});
  r({name:'limparinatividade',                 description:'Remover inativos',   category:'mod',    usage:'!limparinatividade',                     example:'!limparinatividade',          handler:mod.limparInatividade,minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});
  r({name:'marcartodos',aliases:['todos','all'],description:'Marcar todos',      category:'mod',    usage:'!marcartodos [msg]',                     example:'!marcartodos Atenção!',       handler:mod.marcarTodos,      minLevel:LEVELS.GROUP_ADMIN, groupOnly:true});

  // Mídia
  r({name:'play',                              description:'Baixar MP3; use play video para MP4',       category:'midia',  usage:'!play [audio|video] nome/url',                      example:'!play Shape of You',          handler:media.play});
  r({name:'ytmp3',    aliases:['playmp3','play_audio'],     description:'Baixar MP3',          category:'midia',  usage:'!ytmp3 [nome/url]',                     example:'!ytmp3 Bohemian Rhapsody',    handler:media.playMp3});
  r({name:'ytmp4',    aliases:['playmp4','play_video','video'],     description:'Baixar MP4',          category:'midia',  usage:'!ytmp4 [nome/url]',                     example:'!ytmp4 tutorial Node.js',     handler:media.playMp4});
  r({name:'tiktok',   aliases:['tk'],          description:'Baixar TikTok',       category:'midia',  usage:'!tiktok [url]',                         example:'!tiktok https://vm.tiktok.com/...',handler:media.tiktok});
  r({name:'ig',       aliases:['instagram'],   description:'Baixar Instagram',    category:'midia',  usage:'!ig [url]',                             example:'!ig https://www.instagram.com/p/...', handler:media.instagram});
  r({name:'spotify',  aliases:['spot'],        description:'Buscar Spotify',      category:'midia',  usage:'!spotify [nome]',                       example:'!spotify Blinding Lights',    handler:media.spotify});

  // Figurinhas
  r({name:'sticker',  aliases:['s'],           description:'Criar figurinha',     category:'midia',  usage:'!sticker [pacote | autor]',              example:'!sticker',                    handler:stick.criarSticker});
  r({name:'stickeranim',aliases:['sanim'],     description:'Sticker animado',     category:'midia',  usage:'!stickeranim',                          example:'!stickeranim',                handler:stick.criarStickerAnimado});
  r({name:'toimg',    aliases:['stickertoimg'],description:'Sticker → imagem',    category:'midia',  usage:'!toimg',                                example:'!toimg',                      handler:stick.stickerParaImagem});

  // Diversão
  r({name:'dado',     aliases:['dice'],        description:'Rolar dado',          category:'fun',    usage:'!dado [faces]',                         example:'!dado 20',                    handler:fun.dado});
  r({name:'moeda',    aliases:['coin','flip'],  description:'Cara ou coroa',       category:'fun',    usage:'!moeda',                                example:'!moeda',                      handler:fun.moeda});
  r({name:'8ball',    aliases:['bola8'],        description:'Bola mágica',         category:'fun',    usage:'!8ball [pergunta]',                     example:'!8ball Vou ganhar?',           handler:fun.bola8});
  r({name:'piada',    aliases:['joke'],         description:'Piada do lobo',       category:'fun',    usage:'!piada',                                example:'!piada',                      handler:fun.piada});
  r({name:'fato',     aliases:['fact'],         description:'Fato sobre lobos',    category:'fun',    usage:'!fato',                                 example:'!fato',                       handler:fun.fato});
  r({name:'sorteio',  aliases:['sortear'],      description:'Sortear número',      category:'fun',    usage:'!sorteio [min] [max]',                  example:'!sorteio 1 100',              handler:fun.sorteio});
  r({name:'azar',     aliases:['sorte'],        description:'Sorte do dia',        category:'fun',    usage:'!azar',                                 example:'!azar',                       handler:fun.azar});
  r({name:'escolher', aliases:['choose'],       description:'Escolha aleatória',   category:'fun',    usage:'!escolher op1, op2',                    example:'!escolher pizza, hamburguer', handler:fun.escolher});
  r({name:'ship',                               description:'Compatibilidade',     category:'fun',    usage:'!ship @p1 @p2',                         example:'!ship @joao @maria',          handler:fun.ship});
  r({name:'akinator',                           description:'Akinator dos lobos',  category:'fun',    usage:'!akinator',                             example:'!akinator',                   handler:fun.akinator});

  const arcade = require('../commands/arcade');
  for (const [name, description, usage] of [
    ['quiz','Quiz com 20 perguntas, rodadas de cinco e explicações','[1/2/3/4|status|parar]'],
    ['forca','Descubra palavras com pistas; seis erros por partida','[letra|status|parar]'],
    ['adivinhar','Encontre o número de 1 a 100 em sete tentativas','[número|status|parar]'],
    ['aventura','Trilhas da Lua: aventura com escolhas e oito finais','[1/2/3|status|parar]'],
    ['placarjogos','Top 10 e conquistas dos minijogos deste chat',''],
  ]) r({name,description,category:'jogos',usage:'!'+name+(usage?' '+usage:''),handler:arcade.createArcadeCommand(name)});

  // Admin do bot
  // O handler confirma PN/LID do dono pelo Baileys; nunca usa senderNumber como autorização.
  r({name:'atualizar', description:'Atualizar bot e Baileys (dono)', category:'admin', usage:'!atualizar [status|diagnostico|espaco|limpar|bot|baileys]', example:'!atualizar status', handler:updater.update});
  // Painel web: só dono, só no privado (o handler também confere o dono pelo WhatsApp e recusa grupos).
  r({name:'painel', aliases:['panel'], description:'Link temporário do painel web (dono, no privado)', category:'dono', usage:'!painel [sessoes|status|sair]', example:'!painel', handler:require('../commands/panel').painel, minLevel:LEVELS.OWNER});
  r({name:'addadmin',   aliases:['botadmin'],   description:'Add admin do bot',    category:'admin',  usage:'!addadmin @usuário',                    example:'!addadmin @pessoa',           handler:admin.addAdmin,    minLevel:LEVELS.OWNER});
  r({name:'removeadmin',                        description:'Remover admin do bot',category:'admin',  usage:'!removeadmin @usuário',                 example:'!removeadmin @pessoa',        handler:admin.removeAdmin, minLevel:LEVELS.OWNER});
  r({name:'broadcast',   aliases:['bc'],        description:'Broadcast para todos',category:'admin',  usage:'!broadcast [msg]',                      example:'!broadcast Olá matilha!',     handler:admin.broadcast,   minLevel:LEVELS.OWNER});
  r({name:'agendarmensagem',aliases:['agendar','avisoprogramado'],description:'Mensagem repetida que sobrevive a reinícios',category:'admin',usage:'!agendarmensagem diario 08:00 msg',example:'!agendarmensagem segunda 20:00 Reunião da matilha!', handler:admin.agendarMensagem, minLevel:LEVELS.BOT_ADMIN});
  const schedule = require('../commands/schedule');
  r({name:'lembrete',aliases:['lembrar'],description:'Lembrete para daqui a pouco ou para uma data',category:'util',usage:'!lembrete 30m texto | 25/12 08:00 texto',example:'!lembrete 30m beber água',handler:schedule.lembrete});
  r({name:'agendamentos',description:'Lembretes e mensagens agendadas deste chat',category:'util',usage:'!agendamentos',handler:schedule.agendamentos});
  r({name:'desagendar',description:'Cancelar um lembrete ou mensagem agendada',category:'util',usage:'!desagendar número',example:'!desagendar 3',handler:schedule.desagendar});
  r({name:'autoreply',  aliases:['addreply'],   description:'Adicionar auto-reply',category:'admin',  usage:'!autoreply gatilho | resposta',          example:'!autoreply oi | Olá! 🐺',    handler:admin.addAutoReply,   minLevel:LEVELS.GROUP_ADMIN});
  r({name:'removeautoreply',                    description:'Remover auto-reply',  category:'admin',  usage:'!removeautoreply [ID]',                  example:'!removeautoreply 3',          handler:admin.removeAutoReply,minLevel:LEVELS.GROUP_ADMIN});
  r({name:'ping',                               description:'Latência do bot',     category:'admin',  usage:'!ping',                                 example:'!ping',                       handler:admin.ping});
  r({name:'uptime',                             description:'Tempo online',        category:'admin',  usage:'!uptime',                               example:'!uptime',                     handler:admin.uptime});
  r({name:'plugins',                            description:'Listar plugins',      category:'admin',  usage:'!plugins',                              example:'!plugins',                    handler:admin.plugins});
  const warningCommands = require('../commands/warnings');
  // !desadvertir fica no !menu seguranca, junto do !limiteadv: o !menu adm já está no limite de tamanho.
  for (const [name, aliases, action, description, category = 'adm'] of [
    ['advertir',['adv','warn'],'add','Advertir participante; remove no limite do grupo'],
    ['advertencias',['avisos'],'status','Consultar advertências do participante neste grupo'],
    ['desadvertir',['unwarn','tiraradv'],'remove','Tirar uma advertência do participante','seguranca'],
    ['resetadvertencias',['resetadv'],'reset','Zerar advertências do participante neste grupo'],
  ]) r({name,aliases,description,category,groupOnly:true,minLevel:LEVELS.USER,usage:'!'+name+' @usuário',handler:warningCommands.createWarningCommand(action)});
  require('../persona/lobo-vivo').registerCommands(r);
  require('../persona/concierge-acoes').register(r); // Fase H: !confirmar / !cancelar das ações pedidas ao Lobo
  require('../persona/comunidade').registerCommunityCommands(r);
  require('../moderation/gestao').registerGestaoCommands(r);
  require('../stats/grupo').registerStatsCommands(r);
  require('../tools/ferramentas').registerToolCommands(r);
  require('../lobo/personal').registerPersonalCommands(r); // Lobo Personal + Study (seções 9 e 10): privado, por pessoa
  require('../lobo/community').registerCommunityHub(r); // Lobo Comunidade + Rede (seções 3 e 4): por grupo
  require('../lobo/business').registerBusinessCommands(r); // Lobo Negócios (seção 11): sem pagamento real
  require('../lobo/office').registerOfficeCommands(r); // Lobo Office + Creative (seções 5 e 13): sem serviço externo
  require('../lobo/search').registerSearchCommands(r); // Lobo Search + Alert + Protect (seções 7, 12 e 8): fontes públicas, anti-repetição, análise de link
  require('../lobo/intelligence').registerIntelligenceCommands(r); // Lobo Intelligence (seção 6): memória voluntária, persona, base, tokens
  require('../licensing/paid-access').registerAccessCommands(r); // Licença do bot (Painel Lobo Bot): !resgatar e !meuacesso, só do dono (chave LOBO2)
  require('../lobo/grupo').registerGrupoCommands(r); // Lobo Group: silêncio com prazo, modo lento, admins, membros, inativos, convite, anúncio, apagar, baixar
  require('../lobo/ux').registerUxCommands(r); // Lobo UX (seção 16): buscar comando, "você quis dizer", favoritos, histórico opcional
  require('../automation/rotinas').registerRoutineCommands(r);
  r({name:'setores',description:'Catálogo informativo dos setores e permissões',category:'info',menuShortcut:true,handler:require('../commands/sectors').sectors});
  r({name:'criador',aliases:['desenvolvedor','criadorbot'],description:'Quem criou o bot, contato e código-fonte',category:'info',usage:'!criador',handler:require('../commands/creator').creator});
  r({name:'donos',description:'Cadastrar e consultar donos autorizados',category:'dono',minLevel:LEVELS.OWNER,usage:'!donos [lista|adicionar número|remover número]',handler:require('../commands/owners').owners});
  r({name:'fotomenu',description:'Definir foto ou GIF da capa dos menus',category:'dono',minLevel:LEVELS.OWNER,usage:'!fotomenu [ver|padrao|remover]',handler:require('../commands/menu-photo').menuPhoto});
  r({name:'doarwok',aliases:['doacaowok'],description:'Doar WoK coin com autorização e histórico',category:'dono',minLevel:LEVELS.OWNER,usage:'!doarwok @usuário quantidade',handler:require('../commands/wok-donation').donate});
  r({name:'addwok',description:'Criar WoK coin para você ou um participante sem debitar o dono',category:'dono',minLevel:LEVELS.OWNER,ownerOnly:true,usage:'!addwok quantidade [@usuário]',handler:require('../commands/wok-donation').addWok});
  r({name:'adm',replaceMenu:true,description:'Permissões e proteção das informações do grupo',category:'adm',usage:'!adm perm [on|off|permitir @usuário|revogar @usuário]',handler:require('../commands/group-permissions').groupPermissions});
  const activation = require('../commands/activations');
  r({name:'ativar',activationControl:true,description:'Ativar recurso do grupo',category:'adm',groupOnly:true,usage:'!ativar recurso',handler:activation.createActivationHandler({forcedAction:'enable'})});
  r({name:'desativar',activationControl:true,description:'Desativar recurso do grupo',category:'adm',groupOnly:true,usage:'!desativar recurso',handler:activation.createActivationHandler({forcedAction:'disable'})});
  const commands = require('../core/commandRegistry').registry;
  const { FEATURE_CATEGORY } = require('../fun/catalog');
  for (const feature of require('../activations/registry').list()) {
    if (feature.source==='sector') continue;
    const existing=commands.get(feature.id);
    if (existing && !['antilink','antifake','anticontato','antimarcacao','antiinatividade'].includes(feature.id)) continue;
    r({...existing,replace:true,name:feature.id,activationControl:true,aliases:[...new Set([...(existing?.aliases||[]),...feature.aliases.filter(alias=>!commands.has(alias))])],description:feature.description,category:FEATURE_CATEGORY[feature.id]||feature.menu||'adm',groupOnly:true,minLevel:LEVELS.USER,usage:'!'+feature.id+(require('../activations/message-rules').MODE_FEATURES.includes(feature.id)?' on/off/delete/warn/kick':' on/off'),handler:activation.createActivationHandler({featureId:feature.id})});
  }
  require('../integrations/bronxys/register').registerBronxys(r,commands);
  require('../commands/expansion').register(r);
  require('../commands/automation').register(r,commands);
  require('../commands/security').register(r,commands);
  require('../commands/local-media').register(r,commands);
  require('../commands/wolf-strategies').register(r,commands);
  require('../commands/missions').register(r,commands);
  require('../commands/quiz-expanded').register(r,commands);
  require('../commands/arcade-expanded').register(r,commands);
  require('../commands/forest').register(r);
  require('../commands/lineage').register(r);
  require('../commands/ecosystem').register(r);
  require('../security/blacklist').register(r);
  require('../moderation/rules').register(r);
  require('../commands/sticker-studio').register(r);
  require('../commands/media-studio').register(r);
  // Fase H: IA com modos, contexto e limite diário (aprimora o !pergunta e o !transcrever da API) e voz local.
  require('../assistant/assistente').register(r,require('../core/commandRegistry').registry);
  require('../fun/catalog').register(r);
  commandsLoaded=true;

}

module.exports = { loadAllCommands };
