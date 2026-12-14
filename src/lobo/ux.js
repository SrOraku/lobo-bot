'use strict';
// Lobo UX (§16): busca de comandos, "você quis dizer…", favoritos e histórico opcional.
//  • Reaproveita o registro de comandos (listAll) e a tabela lobo_prefs; não cria banco, menu nem despachante novo.
//  • Só mostra comandos que a PESSOA pode usar (permissão mínima) e nunca os marcados como ocultos.
//  • Favoritos: guardam só o NOME do comando (até 10). O histórico é DESLIGADO por padrão, só no privado, guarda só nomes (sem argumentos).
//  • NÃO feito: temas visuais e tradução de idioma. O bot é só em português e a identidade visual é fixa; trocar isso exigiria reescrever todos os textos.
const { fold, clean, ownerOf } = require('./personal');

const LIMITS = Object.freeze({ favorites: 10, history: 10, results: 8, suggestions: 3, query: 60 });

// distância de edição com transposição (typos como "gold"→"glod" custam 1)
function distance(a, b) {
  const x = String(a), y = String(b), d = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)]);
  for (let j = 1; j <= y.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= x.length; i += 1) for (let j = 1; j <= y.length; j += 1) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[x.length][y.length];
}

const usableBy = (cmd, level) => !cmd.hidden && !cmd.menuShortcut && (cmd.minLevel || 0) <= (level || 0);

// nomes e apelidos parecidos com o que a pessoa digitou (já filtrados por permissão); devolve o nome principal, sem repetir
function didYouMean(word, commands, { level = 0, max = LIMITS.suggestions } = {}) {
  const typed = fold(word).replace(/[^a-z0-9]/g, '');
  if (typed.length < 2) return [];
  const tolerance = typed.length <= 4 ? 1 : 2, scored = new Map();
  for (const cmd of commands) {
    if (!usableBy(cmd, level)) continue;
    for (const name of [cmd.name, ...(cmd.aliases || [])]) {
      const n = fold(name).replace(/[^a-z0-9]/g, '');
      if (!n || n === typed) continue;
      const near = distance(typed, n) <= tolerance, prefix = typed.length >= 3 && (n.startsWith(typed) || typed.startsWith(n) && n.length >= 4);
      if (!near && !prefix) continue;
      const score = distance(typed, n) + (prefix && !near ? 1.5 : 0);
      if (!scored.has(cmd.name) || scored.get(cmd.name) > score) scored.set(cmd.name, score);
    }
  }
  return [...scored].sort((a, b) => a[1] - b[1] || a[0].length - b[0].length || a[0].localeCompare(b[0])).slice(0, max).map(([name]) => name);
}

// busca por nome, apelido, descrição e uso; todas as palavras precisam aparecer
function searchCommands(query, commands, { level = 0, max = LIMITS.results } = {}) {
  const words = fold(query).split(/\s+/).filter(Boolean).slice(0, 5);
  if (!words.length) return [];
  const hits = [];
  for (const cmd of commands) {
    if (!usableBy(cmd, level)) continue;
    const name = fold(cmd.name), aliases = (cmd.aliases || []).map(fold), text = fold(`${cmd.description || ''} ${cmd.usage || ''}`);
    let total = 0;
    for (const w of words) {
      let s = 0;
      if (name === w) s = 100; else if (aliases.includes(w)) s = 90; else if (name.startsWith(w)) s = 70; else if (aliases.some(a => a.startsWith(w))) s = 60;
      else if (name.includes(w)) s = 50; else if (aliases.some(a => a.includes(w))) s = 40; else if (text.includes(w)) s = 20;
      if (!s) { total = 0; break; }
      total += s;
    }
    if (total) hits.push([cmd, total]);
  }
  return hits.sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name)).slice(0, max).map(([cmd]) => cmd);
}

function createUxStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const pref = (owner, key) => sql('SELECT value FROM lobo_prefs WHERE owner=? AND key=?').get(owner, key)?.value ?? null;
  const setPref = (owner, key, value) => sql('INSERT INTO lobo_prefs(owner,key,value,updated_at) VALUES(?,?,?,?) ON CONFLICT(owner,key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at').run(owner, key, String(value), now());
  const list = (owner, key) => { try { const v = JSON.parse(pref(owner, key) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 30) : []; } catch { return []; } };
  return {
    favorites: owner => list(owner, 'ux.fav'),
    setFavorites: (owner, names) => setPref(owner, 'ux.fav', JSON.stringify(names.slice(0, LIMITS.favorites))),
    history: owner => list(owner, 'ux.hist'),
    setHistory: (owner, names) => setPref(owner, 'ux.hist', JSON.stringify(names.slice(0, LIMITS.history))),
    historyOn: owner => pref(owner, 'ux.histon') === '1',
    setHistoryOn: (owner, on) => setPref(owner, 'ux.histon', on ? '1' : '0'),
    optedIn: () => sql("SELECT owner FROM lobo_prefs WHERE key='ux.histon' AND value='1'").all().map(row => row.owner),
    forget: owner => sql("DELETE FROM lobo_prefs WHERE owner=? AND key IN ('ux.hist','ux.histon')").run(owner).changes,
  };
}

// registro do histórico: só quem ligou; o conjunto fica em memória para não consultar o banco a cada comando
function createRecorder(store) {
  let on = null;
  const loaded = () => on || (on = new Set(store.optedIn()));
  return {
    enable: owner => { loaded().add(owner); },
    disable: owner => { loaded().delete(owner); },
    record(sender, name) {
      const owner = ownerOf(sender);
      if (!owner || !loaded().has(owner)) return false;
      const rest = store.history(owner).filter(item => item !== name);
      store.setHistory(owner, [name, ...rest]);
      return true;
    },
  };
}

function createUxCommands({ store, recorder, commands, run = null } = {}) {
  const { card, command } = require('../ui/text');
  const reply = (sock, ctx, text) => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const argv = ctx => (ctx.args || []).map(String);
  const rest = ctx => String(ctx.argText ?? argv(ctx).join(' ')).trim();
  const level = ctx => ctx.senderLevel ?? 0;
  const find = (word, ctx) => { const w = fold(word).replace(/^[!/.#]+/, ''); return commands().find(c => usableBy(c, level(ctx)) && (fold(c.name) === w || (c.aliases || []).some(a => fold(a) === w))) || null; };
  const line = (ctx, c) => `▸ ${command(pre(ctx) + c.name)} — _${clean(c.description || '', 70)}_`;

  async function buscar(sock, ctx) {
    const query = clean(rest(ctx), LIMITS.query), p = pre(ctx);
    if (!query) return reply(sock, ctx, card('BUSCAR COMANDO', [`Use ${command(p + 'buscar sticker')} ou ${command(p + 'buscar baixar video')}.`, '_Procura em nomes, apelidos e descrições dos comandos que você pode usar._'], { formatNumbers: false }));
    const found = searchCommands(query, commands(), { level: level(ctx) });
    if (found.length) return reply(sock, ctx, card(`BUSCA: ${query}`, [...found.map(c => line(ctx, c)), `💡 _Ver o uso:_ ${command(p + 'menu')}`], { formatNumbers: false }));
    const near = didYouMean(query.split(/\s+/)[0], commands(), { level: level(ctx) });
    return reply(sock, ctx, card('NADA ENCONTRADO', [`Não achei comandos para “${query}”.`, ...(near.length ? [`Você quis dizer: ${near.map(n => command(p + n)).join(' • ')}?`] : [`Veja as categorias em ${command(p + 'menu')}.`])], { formatNumbers: false }));
  }

  async function favoritos(sock, ctx) {
    const owner = ownerOf(ctx.sender), p = pre(ctx), args = argv(ctx), action = fold(args[0]), favs = store.favorites(owner);
    if (['add', 'novo', 'adicionar'].includes(action)) {
      const target = find(args[1], ctx);
      if (!target) return reply(sock, ctx, `❌ Não encontrei esse comando para você. Procure com ${command(p + 'buscar ...')}.`);
      if (['favoritos', 'recentes'].includes(target.name)) return reply(sock, ctx, '❌ Esse comando não pode ser favoritado.');
      if (favs.includes(target.name)) return reply(sock, ctx, `⭐ ${command(p + target.name)} já está nos favoritos.`);
      if (favs.length >= LIMITS.favorites) return reply(sock, ctx, `❌ Limite de ${LIMITS.favorites} favoritos. Remova algum com ${command(p + 'favoritos del 1')}.`);
      store.setFavorites(owner, [...favs, target.name]);
      return reply(sock, ctx, `⭐ ${command(p + target.name)} guardado. Chame com ${command(p + 'favoritos ' + (favs.length + 1))}.`);
    }
    if (['del', 'remover', 'tirar'].includes(action)) {
      const n = Number(args[1]), name = Number.isInteger(n) ? favs[n - 1] : find(args[1], ctx)?.name;
      if (!name || !favs.includes(name)) return reply(sock, ctx, '❌ Não achei esse favorito. Veja a lista com ' + command(p + 'favoritos'));
      store.setFavorites(owner, favs.filter(item => item !== name));
      return reply(sock, ctx, `🗑️ ${command(p + name)} saiu dos favoritos.`);
    }
    if (['limpar', 'apagar'].includes(action)) { store.setFavorites(owner, []); return reply(sock, ctx, '🗑️ Favoritos apagados.'); }
    if (/^\d+$/.test(action || '')) {
      const name = favs[Number(action) - 1];
      if (!name) return reply(sock, ctx, `❌ Não existe o favorito ${action}. Veja a lista com ${command(p + 'favoritos')}.`);
      const target = find(name, ctx);
      if (!target) return reply(sock, ctx, `❌ ${command(p + name)} não está mais disponível para você.`);
      if (!run) return reply(sock, ctx, `Envie ${command(p + target.name)}.`);
      return run(target.name, sock, { ...ctx, args: [], argText: '' });
    }
    if (!favs.length) return reply(sock, ctx, card('FAVORITOS', [`Você ainda não tem favoritos.`, `Guarde com ${command(p + 'favoritos add daily')}.`], { formatNumbers: false }));
    const lines = favs.map((name, i) => { const c = find(name, ctx); return c ? `${i + 1}. ${command(p + c.name)} — _${clean(c.description || '', 60)}_` : `${i + 1}. ${name} _(indisponível)_`; });
    return reply(sock, ctx, card('FAVORITOS', [...lines, `💡 ${command(p + 'favoritos 1')} executa o primeiro • ${command(p + 'favoritos add comando')} • ${command(p + 'favoritos del 1')}`], { formatNumbers: false }));
  }

  async function recentes(sock, ctx) {
    const p = pre(ctx);
    if (ctx.isGroup) return reply(sock, ctx, '🔒 O histórico é privado: use no privado comigo.');
    const owner = ownerOf(ctx.sender), action = fold(argv(ctx)[0]);
    if (['on', 'ligar'].includes(action)) { store.setHistoryOn(owner, true); recorder.enable(owner); return reply(sock, ctx, `🕘 Histórico ligado. Guardo só o nome dos últimos ${LIMITS.history} comandos (sem o que você escreve), só para você. Desligue com ${command(p + 'recentes off')}.`); }
    if (['off', 'desligar'].includes(action)) { store.setHistoryOn(owner, false); recorder.disable(owner); return reply(sock, ctx, '🕘 Histórico desligado. O que já estava guardado continua até você apagar com ' + command(p + 'recentes limpar') + '.'); }
    if (['limpar', 'apagar'].includes(action)) { store.forget(owner); recorder.disable(owner); return reply(sock, ctx, '🗑️ Histórico apagado e desligado.'); }
    if (!store.historyOn(owner)) return reply(sock, ctx, card('RECENTES', [`O histórico está *desligado* (nada é guardado).`, `Para ligar: ${command(p + 'recentes on')}`], { formatNumbers: false }));
    const names = store.history(owner).map(name => find(name, ctx)).filter(Boolean);
    if (!names.length) return reply(sock, ctx, card('RECENTES', ['Ainda não há comandos no histórico.'], { formatNumbers: false }));
    return reply(sock, ctx, card('RECENTES', [...names.map(c => line(ctx, c)), `💡 ${command(p + 'recentes limpar')} apaga tudo.`], { formatNumbers: false }));
  }

  return { buscar, favoritos, recentes };
}

let shared = null;
function instances() {
  if (shared) return shared;
  const { db } = require('../utils/database'), registry = require('../core/commandRegistry');
  const store = createUxStore(db), recorder = createRecorder(store);
  shared = { store, recorder, commands: () => registry.listAll() };
  return shared;
}

// chamado pelo despachante: sugestões para um comando que não existe (usa o mesmo registro)
const suggest = (word, level = 0) => { try { return didYouMean(word, instances().commands(), { level }); } catch { return []; } };
const record = (sender, name) => { try { return name === 'recentes' ? false : instances().recorder.record(sender, name); } catch { return false; } };

function registerUxCommands(r) {
  const I = instances(), c = createUxCommands({ ...I, run: (name, sock, ctx) => require('../core/commandRegistry').execute(name, sock, ctx, { chained: true }) });
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'info', description, usage, example: usage, handler, cooldown: 1500, ...extra });
  def('buscar', 'Procurar um comando por palavra (nome, apelido ou descrição)', '!buscar baixar video', c.buscar, { aliases: ['procurar', 'achar', 'buscarcomando'] });
  def('favoritos', 'Seus comandos favoritos (guarde e chame por número)', '!favoritos add daily', c.favoritos, { aliases: ['favs', 'favorito'] });
  def('recentes', 'Histórico dos seus últimos comandos (opcional, só no privado)', '!recentes on', c.recentes, { aliases: ['historicocomandos', 'ultimoscomandos'] });
}

module.exports = { LIMITS, distance, didYouMean, searchCommands, createUxStore, createRecorder, createUxCommands, registerUxCommands, instances, suggest, record };
