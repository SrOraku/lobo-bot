'use strict';

// Central catalog of the entertainment system. Domains describe their commands
// as data; this module registers them once, creates the category switches and
// generates every menu from the same list, so nothing is declared twice.
const { command } = require('../ui/text');

// group -> where it lives in the main menu (category), which switch controls it and its menu command.
const GROUPS = Object.freeze({
  brincadeiras: { category: 'lazer', feature: 'brincadeiras', emoji: '🎲', title: 'BRINCADEIRAS', menu: 'menubrincadeiras', about: 'Utilidades, sorteios e configuração das brincadeiras' },
  interacoes: { category: 'social', feature: 'interacoes', emoji: '💞', title: 'INTERAÇÕES', menu: 'menuinteracoes', about: 'Beijo, abraço, namoro, amizade, duelo e mais' },
  medidores: { category: 'medidor', feature: 'medidores', emoji: '📊', title: 'MEDIDORES', menu: 'menumedidores', about: 'Porcentagens fictícias e divertidas sobre você e a galera' },
  rankings: { category: 'classificacao', feature: 'rankings', emoji: '🏅', title: 'RANKINGS', menu: 'menurankings', about: 'Rankings de brincadeira e de estatísticas reais' },
  previsoes: { category: 'fortuna', feature: 'previsoes', emoji: '🔮', title: 'SORTE & PREVISÕES', menu: 'menuprevisoes', about: 'Sorte do dia, oráculo, destino, nomes e títulos' },
  multimidia: { category: 'entretenimento', feature: 'multimidia', emoji: '🎞️', title: 'ENTRETENIMENTO', menu: 'menumultimidia', about: 'Memes, GIFs de lobo, fofura, curiosidades e mais' },
  colecoes: { category: 'baralho', feature: 'colecoes', emoji: '🃏', title: 'CARTAS & COLEÇÕES', menu: 'menucolecoes', about: 'Cartas de 10 raridades, álbuns, trocas e medalhas' },
  minijogos: { category: 'jogos', feature: 'minijogos', emoji: '🧩', title: 'MINIJOGOS', menu: 'menuminijogos', about: 'Charadas, lógica, sudoku, labirinto e mais',
    existing: ['forca', 'quiz', 'anagrama', 'matematica', 'memoria', 'adivinhar', 'cacapalavras', '2048', 'reacao', 'digitacao'] },
  arena: { category: 'arenas', feature: 'multiplayer', emoji: '⚔️', title: 'ARENA MULTIPLAYER', menu: 'menuarena', about: 'Partidas entre membros com convite, turnos e placar' },
  coletivas: { category: 'festa', feature: 'coletivas', emoji: '🎉', title: 'BRINCADEIRAS COLETIVAS', menu: 'menucoletivas', about: 'Jogos para o grupo todo: verdade, lobisomem, bingo...',
    existing: ['gartic'] },
  eventos: { category: 'liga', feature: 'eventosalcateia', emoji: '🏆', title: 'EVENTOS DA ALCATEIA', menu: 'menueventos', about: 'Desafios, temporada, hall da fama, calendário e aniversários' },
});
const HUB = Object.freeze({ name: 'menusocial', category: 'lazer' });
const SECTION_TITLES = () => require('./texts/interactions').SECTIONS;
const EXISTING = 'existing';

// Domains are listed here as they are implemented.
const DOMAINS = [
  require('./domains/interactions'),
  require('./domains/meters'),
  require('./domains/rankings'),
  require('./domains/oracle'),
  require('./domains/utilities'),
  require('./domains/multimedia'),
  require('./domains/collections'),
  require('./domains/minigames'),
  require('./domains/arena'),
  require('./domains/collective'),
  require('./domains/events'),
  require('./domains/community'),
];

let cache = null;
function definitions() {
  if (cache) return cache;
  const all = DOMAINS.flatMap(domain => domain.definitions());
  const seen = new Set();
  for (const def of all) {
    if (!GROUPS[def.group]) throw Error('Grupo de entretenimento desconhecido: ' + def.group);
    for (const name of [def.name, ...(def.aliases || [])]) {
      if (seen.has(name)) throw Error('Comando de entretenimento duplicado: ' + name);
      seen.add(name);
    }
  }
  cache = Object.freeze(all);
  return cache;
}

const lineOf = (def, prefix) => {
  const usage = (def.usage || '!' + def.name).replace(/^!\S+/u, () => prefix + def.name);
  return `${def.emoji ? def.emoji + ' ' : ''}${command(usage)} — ${def.description}`;
};

function renderMenu(fun, group) {
  const info = GROUPS[group], prefix = fun.prefix();
  const list = definitions().filter(def => def.group === group && !def.hidden);
  const compact = list.length > 24;
  const rowsOf = defs => defs.reduce((rows, def, index) => { if (index % 3 === 0) rows.push([]); rows.at(-1).push(`${def.emoji || '▫️'} ${command(prefix + def.name)}`); return rows; }, []).map(row => row.join(' • '));
  // Groups whose commands carry a `section` (the interactions) are shown in themed blocks.
  const sectioned = compact && list.some(def => def.section);
  const blocks = sectioned ? [...list.reduce((map, def) => map.set(def.section || '', [...(map.get(def.section || '') || []), def]), new Map())]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : 0))
    .map(([section, defs]) => `*${(SECTION_TITLES()[section] || '⚙️ PEDIDOS & AJUSTES')}*\n${rowsOf(defs).join('\n')}`) : null;
  const lines = compact ? rowsOf(list) : list.map(def => lineOf(def, prefix));
  const extra = (info.existing || []).filter(name => require('../core/commandRegistry').registry.has(name)).map(name => `✅ ${command(prefix + name)} _(já existente)_`);
  return {
    title: `${info.emoji} ${info.title}`,
    sections: [
      `_${info.about}._\n${list.length ? `📦 *${list.length} comandos*` : ''}${compact ? ' — use ' + command(prefix + '<nome> @usuário') : ''}`,
      ...(blocks || [lines.join('\n')]),
      ...(extra.length ? [extra.join('\n')] : []),
      `> 🔧 _Admins ligam ou desligam esta categoria com_ ${command(prefix + info.feature + ' on/off')}.\n> 🐺 ${command(prefix + HUB.name)} _mostra todos os menus._`,
    ],
  };
}

function renderHub(fun) {
  const prefix = fun.prefix();
  const rows = Object.entries(GROUPS).map(([group, info]) => `${info.emoji} ${command(prefix + info.menu)} — ${info.about} • ${definitions().filter(def => def.group === group).length}`);
  return { title: '🐺 CENTRAL SOCIAL DO LOBO', sections: ['_Interações, medidores, sorte, cartas, jogos e eventos para toda a matilha._', rows.join('\n'), `> 💡 ${command(prefix + 'permitirinteracoes')} _entra nas brincadeiras e rankings._ ${command(prefix + 'bloquearinteracoes')} _sai._`] };
}

function menuDefinitions() {
  const defs = Object.entries(GROUPS).map(([group, info]) => ({
    name: info.menu, aliases: [], group: 'menus', description: `Menu: ${info.title.toLowerCase()}`, usage: '!' + info.menu, cooldown: 0, hidden: true,
    run: (fun, sock, ctx) => fun.say(sock, ctx, renderMenu(fun, group)),
  }));
  defs.push({ name: HUB.name, aliases: [], group: 'menus', description: 'Todos os menus de entretenimento', usage: '!' + HUB.name, cooldown: 0, hidden: true, run: (fun, sock, ctx) => fun.say(sock, ctx, renderHub(fun)) });
  return defs;
}

// Extra names for commands that already exist (no second handler is created).
const ALIASES = Object.freeze({ escolher: ['decidir'], ppt: ['ppp'], adivinhar: ['adivinhanumero'], reacao: ['reflexo'], digitacao: ['digitar'] });
function addAliases(r) {
  const registry = require('../core/commandRegistry').registry;
  for (const [name, extra] of Object.entries(ALIASES)) {
    const previous = registry.get(name);
    if (!previous) continue;
    const free = extra.filter(alias => !registry.has(alias));
    if (free.length) r({ ...previous, replace: true, aliases: [...new Set([...(previous.aliases || []), ...free])] });
  }
}

let shared = null;
function sharedFun() {
  if (!shared) shared = require('./core/runtime').createFun({ media: ({ store }) => require('./media').createDefaultMedia({ store }) });
  return shared;
}

// `r` is the command registry's register(); `fun` can be injected by tests.
function register(r, fun) {
  addAliases(r);
  const get = () => fun || sharedFun();
  const existing = require('../core/commandRegistry').registry;
  for (const def of [...definitions(), ...menuDefinitions()]) {
    const category = def.group === 'menus' ? HUB.category : GROUPS[def.group].category;
    // Some names already belong to an older command (ex.: !memoria, o minijogo): the old handler keeps answering unless this one applies.
    const previous = def.extend && existing.get(def.name);
    if (previous) {
      r({ ...previous, replace: true, handler: (sock, ctx) => (def.extend(ctx) ? get().wrap(def)(sock, ctx) : previous.handler(sock, ctx)) });
      continue;
    }
    r({
      name: def.name, aliases: def.aliases || [], description: def.description, usage: def.usage || '!' + def.name, example: def.example, category,
      groupOnly: def.groupOnly ?? false, ownerOnly: Boolean(def.ownerOnly), cooldown: 1, rateLimit: { max: 30, window: 60_000 }, concurrency: 'chat',
      handler: (sock, ctx) => get().wrap(def)(sock, ctx),
    });
  }
}

// Feature id -> menu category: each entertainment toggle is listed with its own category, not in the crowded admin menu.
const FEATURE_CATEGORY = Object.freeze(Object.fromEntries(Object.values(GROUPS).map(info => [info.feature, info.category])));

module.exports = { GROUPS, FEATURE_CATEGORY, HUB, EXISTING, definitions, menuDefinitions, renderMenu, renderHub, register, sharedFun };
