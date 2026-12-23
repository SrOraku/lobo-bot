'use strict';

// Additive integration: never starts a WhatsApp socket or changes legacy data.
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const DIRECT_COMMANDS = Object.freeze([
  'start', 'treino', 'formacao', 'ataque', 'rank', 'clan', 'guerra', 'expedicao', 'oficina', 'mercado', 'evento', 'admin',
  'rp', 'profissoes', 'profissao', 'trabalhar', 'acao', 'carteira', 'transferir',
  'rploja', 'rpcomprar', 'usar', 'inventario', 'familia', 'descansar',
]);
const DISTINCT_ALIASES = Object.freeze({
  perfilalcateia: 'perfil', lojaalcateia: 'loja', compraralcateia: 'comprar',
});

function textReply(sock, ctx, text) {
  return sock.sendMessage(ctx.msg?.key?.remoteJid || ctx.jid, { text }, { quoted: ctx.msg });
}

function getConfig(config, key) {
  return typeof config?.get === 'function' ? config.get(key) : config?.[key];
}

function enabled(value) { return value === true || value === 1 || value === '1'; }

function rewrittenText(value, prefix = '!') {
  let result = String(value);
  // Domain validation messages still contain the default prefix. Keep every
  // displayed command usable, including the three names owned by the old bot.
  const routeNames = new Set([...DIRECT_COMMANDS, ...Object.values(DISTINCT_ALIASES), 'alcateia']);
  const prefixes = [...new Set(['!', prefix])].sort((a, b) => b.length - a.length);
  const choices = prefixes.map(item => item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`(?:${choices.join('|')})([a-z][a-z0-9]*)(?![\\p{L}\\p{N}_])`, 'gu');
  result = result.replace(pattern, (original, command) => {
    if (!routeNames.has(command)) return original;
    const alias = Object.entries(DISTINCT_ALIASES).find(([, target]) => target === command)?.[0];
    return `${prefix}${alias || command}`;
  });
  return result;
}

/** Build trusted addon contexts without importing or running the legacy bot. */
function createAdapter({ modules, db, config, logger = console, startedAt = Date.now(), runInBackground }) {
  return async function adapt(sock, ctx, route) {
    const key = ctx.msg?.key;
    const chatId = key?.remoteJid;
    if (!chatId || chatId === 'status@broadcast' || !key?.id) return null;
    const isGroup = chatId.endsWith('@g.us');
    if (!isGroup && !modules.normalizeJid(chatId)) return null;
    if (String(ctx.body || '').length > 8000) {
      await textReply(sock, ctx, '🐺 Comando longo demais. Use até 8.000 caracteres.');
      return null;
    }
    let metadata = null;
    if (isGroup) {
      try { metadata = await sock.groupMetadata(chatId); }
      catch (error) {
        logger.warn({ error: error.message }, 'Não foi possível verificar o grupo para a alcateia.');
        await textReply(sock, ctx, '🐺 Não consegui verificar as permissões do grupo. Tente novamente.');
        return null;
      }
    }
    const ownerNumber = String(getConfig(config, 'BOT_OWNER') || '').replace(/\D/g, '');
    const identities = new modules.IdentityResolver(sock, `${ownerNumber}@s.whatsapp.net`, metadata);
    const sender = modules.normalizeJid(key.fromMe ? sock.user?.id : isGroup ? key.participant : chatId);
    if (!sender) return null;
    const alternative = key.fromMe ? sock.user?.lid : isGroup ? key.participantAlt : key.remoteJidAlt;
    const actor = await identities.member(sender, alternative);
    if (actor?.phoneNumber) {
      const values=[getConfig(config,'BOT_OWNER'),getConfig(config,'BOT_OWNERS'),...require('../src/utils/owners').ownerNumbers(config)];
      actor.isOwner=actor.isOwner||values.flatMap(value=>String(value||'').split(/[,;\s]+/)).some(number=>/^\+?\d{10,15}$/.test(number)&&number.replace(/^\+/,'')===actor.phoneNumber.split('@')[0]);
    }
    if (!actor?.phoneNumber) {
      await textReply(sock, ctx, '🐺 Não consegui confirmar seu número. Tente novamente no privado do bot.');
      return null;
    }
    if (key.fromMe && !actor.isOwner && !modules.isGameOwner(actor.phoneNumber)) return null;
    const aliases = [...new Set([sender, actor.jid, actor.phoneNumber, ...(actor.aliases || [])].filter(Boolean))];
    if (typeof sock.signalRepository?.lidMapping?.getLIDForPN === 'function') {
      try {
        const reverse = modules.normalizeJid(await sock.signalRepository.lidMapping.getLIDForPN(actor.phoneNumber));
        if (reverse?.endsWith('@lid') && !aliases.includes(reverse)) aliases.push(reverse);
      } catch (error) {
        logger.warn({ error: error.message }, 'Não foi possível verificar os bloqueios do usuário.');
        await textReply(sock, ctx, '🐺 Não consegui verificar suas permissões. Tente novamente em instantes.');
        return null;
      }
    }
    // The normal legacy pipeline checks these flags before calling plugins.
    // Repeat against trusted PN/LID aliases so an identifier change cannot
    // bypass an existing global bot ban or command mute.
    for (const jid of aliases) {
      const user = db.getUser?.(jid);
      if (user && (enabled(user.banned) || enabled(user.muted))) return null;
    }
    const group = isGroup ? db.getGroup?.(chatId) || {} : {};
    const botAdmin = aliases.some(jid => db.isBotAdmin?.(jid));
    if ((group.enabled === false || group.enabled === 0) && !actor.isOwner) return null;
    if ((enabled(group.adminOnly) || enabled(group.admin_only)) && !actor.isOwner && !actor.isAdmin && !botAdmin) {
      await textReply(sock, ctx, '🐺 Neste grupo os comandos estão liberados apenas para administradores.');
      return null;
    }
    const prefix = getConfig(config, 'PREFIX') || ctx.PREFIX || '!';
    const reply = (text, extra = {}) => sock.sendMessage(chatId,
      { text: rewrittenText(text, prefix), ...extra }, { quoted: ctx.msg });
    return {
      sock, msg: ctx.msg, chatId, sender, senderPhone: actor.phoneNumber,
      senderKey: actor.phoneNumber, displayName: ctx.msg.pushName || ctx.pushName || actor.phoneNumber.split('@')[0],
      verifiedAliases: aliases,
      isGroup, metadata, group, isOwner: actor.isOwner, isAdmin: actor.isAdmin,
      startedAt, config: { prefix, ownerNumber, botName: getConfig(config, 'BOT_NAME') || ctx.BOT_NAME || '🌹ᵇᵒᵗঔৣ‌ʟᴏʙᴏ⟠̾♆̶🐺̑',
        botDescription: getConfig(config, 'BOT_DESCRIPTION') || '' },
      command: route.command, args: route.args, argText: route.argText,
      reply, runInBackground,
      resolveMember: jid => identities.member(jid),
      resolveTarget: async () => {
        const mentions = modules.contextOf(ctx.msg).mentionedJid;
        return mentions?.length === 1 ? identities.member(mentions[0]) : null;
      },
    };
  };
}

async function defaultLoadModules(root) {
  const base = path.join(root, 'addons/alcateia/src');
  const imported = await Promise.all([
    'store.js', 'game/service.js', 'game/commands.js', 'identity.js', 'messages.js',
    'game/backup.js', 'game/validation.js', 'game/rate-limit.js', 'game/players.js',
    'game/war.js', 'game/war-messages.js', 'game/clans.js',
  ].map(file => import(pathToFileURL(path.join(base, file)).href)));
  return Object.assign({}, ...imported);
}

function defaultLoadUpstream() {
  const registry = require('../src/core/commandRegistry');
  return {
    registry: registry.registry, register: registry.register,
    db: require('../src/utils/database'), config: require('../src/config'),
    logger: require('../src/config/logger').logger,
  };
}

/** Dependency injection keeps adapter tests independent of SQLite and Baileys. */
// A cada 10 minutos a guerra de cada grupo é posta em dia: ataques do Clã
// Sanguis Noctis que venceram e o fechamento da semana. O que houver para avisar sai
// em uma única mensagem por grupo.
const WAR_TICK_MS = 10 * 60_000;

// Avisos espontâneos só saem onde o bot está ativo; na dúvida, não envia.
function defaultWarAllowed(upstream, chat) {
  try {
    if (require('../src/activations/store').getStore().get(chat).bot === false) return false;
    const group = require('../src/isolation/context').run(chat, () => upstream.db.getGroup?.(chat)) || {};
    return group.enabled !== false && group.enabled !== 0;
  } catch { return false; }
}

function createPlugin({ root = path.join(__dirname, '..'), loadModules = defaultLoadModules,
  loadUpstream = defaultLoadUpstream, now = () => Date.now(), random = Math.random,
  warInterval = WAR_TICK_MS, warAllowed = defaultWarAllowed, licensed = () => require('../src/licensing/paid-access').liberado() } = {}) {
  let initialization;
  const startedAt = now();
  const background = new Set();
  let currentSock = null, warTimer = null, warRunning = false;

  async function warTick() {
    // Sem licença ativa a guerra não avança nem anuncia nada (src/licensing/paid-access.js).
    if (warRunning || !currentSock || !licensed()) return 0;
    warRunning = true;
    let sent = 0;
    try {
      const state = await initialize();
      if (typeof state.modules.advanceWar !== 'function') return 0;
      const prefix = getConfig(state.upstream.config, 'PREFIX') || '!';
      const games = typeof state.store.snapshot === 'function' ? state.store.snapshot().games : state.store.data.games;
      for (const [chat, game] of Object.entries(games || {})) {
        // Só grupos em que alguém já abriu a guerra e que têm alcateias.
        if (!chat.endsWith('@g.us') || !game?.war || !Object.keys(game.clans || {}).length) continue;
        try {
          if (!warAllowed(state.upstream, chat)) continue;
          const events = await state.store.scoped(chat).transactionGame(draft => {
            state.modules.advanceWar(draft, now(), random);
            return state.modules.drainWarOutbox(draft);
          });
          const text = events.length ? state.modules.warAnnouncement(events, prefix) : null;
          const sock = currentSock;
          if (text && sock) { await sock.sendMessage(chat, { text: rewrittenText(text, prefix) }); sent++; }
        } catch (error) {
          state.logger.warn({ error: error.message }, 'Falha ao atualizar a guerra de alcateias de um grupo.');
        }
      }
    } finally { warRunning = false; }
    return sent;
  }

  async function initialize() {
    if (!initialization) initialization = (async () => {
      const [modules, upstream] = await Promise.all([loadModules(root), loadUpstream()]);
      const logger = upstream.logger || console;
      const store = new modules.Store(path.join(root, 'storage/alcateia/database.json'));
      const sqlite=upstream.db?.db?.[Symbol.for('lobo.rawDatabase')];
      if(sqlite) {
        if(!sqlite.prepare('SELECT 1 FROM universal_currency_seed WHERE id=1').get()) {
          const fs=require('node:fs/promises');
          const directory=path.join(root,'storage/alcateia');
          await fs.mkdir(directory,{recursive:true,mode:0o700});
          const destination=path.join(directory,'before-universal.sqlite');
          try {await fs.access(destination);}
          catch(error){if(error.code!=='ENOENT')throw error;await sqlite.backup(destination);await fs.chmod(destination,0o600);}
        }
        require('../src/services/universal-currency').attachUniversalStore(store,upstream.db);
      }
      const backupManager = new modules.BackupManager({ store,
        directory: path.join(root, 'storage/alcateia/backups'), logger, now });
      function runInBackground(task) {
        const job = Promise.resolve().then(task).catch(error => {
          logger.warn({ error: error.message }, 'Falha em uma tarefa de fundo da alcateia.');
        });
        background.add(job);
        job.finally(() => background.delete(job));
        return job;
      }
      const adapter = createAdapter({ modules, ...upstream, logger, startedAt, runInBackground });
      return { modules, upstream, logger, store, backupManager, adapter,
        dedup: new modules.Deduplicator() };
    })().catch(error => { initialization = null; throw error; });
    return initialization;
  }

  async function route(sock, ctx, command, args = ctx.args || []) {
    const state = await initialize();
    const id = `${ctx.msg?.key?.remoteJid}:${ctx.msg?.key?.participant || ''}:${ctx.msg?.key?.id}`;
    if (ctx.msg?.key?.id && !state.dedup.accept(id, now())) return;
    const request = { command, args, argText: args.join(' ') };
    if(!ctx.msg?.key?.remoteJid)return;
    const scopedChat=state.modules.normalizeJid(ctx.msg.key.remoteJid)||ctx.msg.key.remoteJid;
    const scopedStore=state.store.scoped(scopedChat);
    const scopedService=new state.modules.GameService({store:scopedStore,now,rng:random,isOwner:jid=>require('../src/utils/owners').ownerNumbers(state.upstream.config).includes(jid.split('@')[0])});
    const scopedHandler=state.modules.createGameCommandHandler({service:scopedService,backupManager:state.backupManager,logger:state.logger,now});
    const adapted = await state.adapter(sock, ctx, request);
    if (!adapted) return;
    if(state.store.linkWallet&&adapted.senderPhone) {
      const phone=state.modules.canonicalPlayerJid(adapted.senderPhone);
      for(const alias of adapted.verifiedAliases || [adapted.sender])state.store.linkWallet(scopedChat,phone,alias);
      const originalTarget=adapted.resolveTarget;
      adapted.resolveTarget=async(...args)=>{
        const target=await originalTarget(...args);
        if(target?.phoneNumber)for(const alias of [target.jid,...(target.aliases || [])])state.store.linkWallet(scopedChat,state.modules.canonicalPlayerJid(target.phoneNumber),alias);
        return target;
      };
    }
    if (command === 'menu' || (command === 'rp' && (!args.length || args[0]?.toLowerCase() === 'menu'))) {
      try {
        const jid = state.modules.canonicalPlayerJid(adapted.senderPhone);
        const allowance = await scopedStore.transactionGame(game => state.modules.consumeCommand(game, jid, now()));
        if (!allowance.allowed) return adapted.reply(state.modules.ANTI_SPAM_MESSAGE);
        const current = state.upstream.registry.get('menu');
        if (current) return current.handler(sock, {
          ...ctx, command: 'menu', args: [command === 'rp' ? 'rp' : 'alcateia'],
        });
        await adapted.reply(state.modules.gameMenu(adapted.config));
      } catch (error) {
        if (error?.name === 'GameError') await adapted.reply(require('../src/core/response').error('Alcateia', `🐺 ${error.message}`));
        else throw error;
      }
    } else if (state.modules.isGameCommand(command, args)) {
      await scopedHandler(adapted);
    } else {
      await adapted.reply(require('../src/core/response').error('Comando desconhecido', `🐺 Comando da alcateia desconhecido. Use ${adapted.config.prefix}alcateia menu.`));
    }
  }

  function routes() {
    const result = { alcateia: (sock, ctx) => {
      const args = ctx.args || [];
      return route(sock, ctx, args[0]?.toLowerCase() || 'menu', args.slice(1));
    } };
    for (const command of DIRECT_COMMANDS) result[command] = (sock, ctx) => route(sock, ctx, command);
    for (const [alias, command] of Object.entries(DISTINCT_ALIASES)) result[alias] = (sock, ctx) => route(sock, ctx, command);
    return result;
  }

  const plugin = {
    name: 'alcateia-rp', version: '1.0.0',
    description: '100 Lobisomens Estratégia e RP com WOK Coin, preservando o bot legado.',
    commands: routes(),
    async donateWok(request) {
      const state=await initialize();
      return state.store.scoped(request.chat).transactionGame(game=>{
        const {applyDonation,issueError}=require('../src/security/wok-donation');
        const result=applyDonation(game,request,require('../src/utils/owners').ownerNumbers(state.upstream.config),{
          prepareTarget(game,target,at){
            if(game.players[target]?.banned)throw issueError('O destinatário está banido do jogo.');
            if(state.store.linkWallet){
              require('../src/isolation/context').run(request.chat,()=>{
                const api=state.upstream.db;
                const aliases=[...new Set([target,...(request.targetAliases||[])])];
                for(const alias of aliases)if([true,1,'1'].includes(api.getUser(alias)?.banned))throw issueError('O destinatário está banido dos comandos neste chat.');
                for(const alias of aliases)state.store.linkWallet(request.chat,target,alias);
                api.db.prepare('INSERT INTO users(jid,name) VALUES(?,?) ON CONFLICT(jid) DO NOTHING').run(target,request.targetName||target.split('@')[0]);
                game.universalBalances ||= {};
                game.universalBalances[target]=api.getUser(target).gold;
              });
            }
            const player=state.modules.ensurePlayer(game,{jid:target,name:request.targetName||target.split('@')[0]},at);
            if(Object.hasOwn(game.universalBalances||{},target))player.coins=game.universalBalances[target];
            return player;
          },
        });
        if(!result.duplicate&&state.store.linkWallet)state.upstream.db.db.prepare('INSERT INTO security_audit(chat_jid,actor,action,details) VALUES(?,?,?,?)').run(request.chat,request.actor,'wok.issue',JSON.stringify(result));
        return result;
      });
    },
    // ── Painel web (src/web/alcateias.js) ──
    // Leitura: entrega ao painel uma CÓPIA do estado do jogo do grupo (nunca a referência viva) e deixa a montagem da tela com ele.
    // Com o SQLite ligado o estado oficial é o de universal_game_states (o JSON em memória fica velho), por isso usa o mesmo
    // snapshot() do relógio da guerra; sem SQLite (testes) cai no estado em memória.
    async panelRead(chat, project) {
      const state = await initialize();
      const games = typeof state.store.snapshot === 'function' ? state.store.snapshot().games : state.store.data.games;
      if (chat === null) return project(structuredClone(games || {}), state.modules);    // visão geral: todos os grupos
      const game = games && Object.hasOwn(games, chat) ? structuredClone(games[chat]) : null;
      return project(game, state.modules);
    },
    // Administração do jogo: o MESMO GameService.admin do !admin (inclui a conferência de dono e a proteção do desenvolvedor),
    // dentro da transação do grupo. Só as ações sem efeito na moeda: ban, unban e resetcooldown.
    async panelAdmin(chat, { actor, action, number }) {
      if (!['ban', 'unban', 'resetcooldown'].includes(action)) throw new Error('Ação de administração não permitida no painel.');
      const state = await initialize();
      const store = state.store.scoped(chat);
      const owners = require('../src/utils/owners').ownerNumbers(state.upstream.config);
      const service = new state.modules.GameService({ store, now, rng: random, isOwner: jid => owners.includes(String(jid).split('@')[0]) });
      return store.transactionGame(game => {
        const result = service.admin(game, { actor: { jid: actor }, args: [action, number], argText: `${action} ${number}` }, now());
        return { action: result.action, jid: result.player.jid, banned: Boolean(result.player.banned) };
      });
    },
    // Backups do jogo (o mesmo BackupManager do backup automático e do !admin backup). Só lista e cria; não existe restauração.
    async panelBackups() {
      const state = await initialize();
      const fs = require('node:fs/promises');
      const directory = state.backupManager.directory;
      let names = [];
      try { names = (await fs.readdir(directory)).filter(name => /^lobo-game-[\w.-]+\.json$/.test(name)); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      const items = [];
      for (const name of names) {
        try { const info = await fs.stat(path.join(directory, name)); if (info.isFile()) items.push({ name, size: info.size, at: info.mtimeMs }); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      items.sort((a, b) => b.at - a.at || b.name.localeCompare(a.name));
      return { items: items.slice(0, 20), total: items.length, bytes: items.reduce((sum, item) => sum + item.size, 0), everyHours: state.backupManager.intervalMs / 3_600_000 };
    },
    async panelBackup() {
      const state = await initialize();
      return { name: path.basename(await state.backupManager.create()) };
    },
    warTick,
    async onLoad(sock) {
      const state = await initialize();
      // Cada reconexão entrega o socket novo; o relógio da guerra é um só.
      currentSock = sock || null;
      if (!warTimer && warInterval > 0) {
        warTimer = setInterval(() => { warTick().catch(error => state.logger.warn({ error: error.message }, 'Falha no relógio da guerra de alcateias.')); }, warInterval);
        warTimer.unref?.();
      }
      // Registered legacy names always win. A future upstream command can also
      // claim a direct alias; the namespaced !alcateia route remains available.
      plugin.commands = routes();
      for (const command of Object.keys(plugin.commands)) {
        if (state.upstream.registry.has(command)) delete plugin.commands[command];
      }
      state.backupManager.start();
    },
    async onUnload() {
      if (warTimer) { clearInterval(warTimer); warTimer = null; }
      currentSock = null;
      if (initialization) {
        const state = await initialization;
        state.backupManager.stop();
        await state.store.gameQueue;
      }
    },
    async drain() { await Promise.all([...background]); },
  };
  return plugin;
}

module.exports = createPlugin();
module.exports.createPlugin = createPlugin;
module.exports.createAdapter = createAdapter;
