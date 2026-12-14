'use strict';
// 🔒 LOBO PERSONAL + LOBO STUDY (seções 9 e 10 do Prompt Supremo).
// Notas, afazeres, hábitos, objetivos, finanças pessoais, flashcards com repetição espaçada e foco/pomodoro.
//  • PRIVADO: só funciona no privado com o bot. Em grupo o comando se recusa e não guarda nada (ninguém vê as notas de outra pessoa).
//  • Chave = a pessoa (número), não o grupo. Cada pessoa só enxerga, exporta e apaga o que é dela.
//  • Finanças são em reais de verdade (centavos) e ficam separadas da WoK Coin: nenhuma conta aqui mexe em saldo de jogo nem faz pagamento.
//  • !meusdados mostra o que existe, exporta em JSON e apaga tudo (com confirmação).
const LIMITS = Object.freeze({ notes: 500, todos: 300, habits: 20, goals: 20, finance: 5000, cards: 2000, text: 1000, short: 60 });
const BOXES = Object.freeze([0, 1, 3, 7, 16, 35]); // dias até a próxima revisão por caixa (Leitner)
const TIME_ZONE = 'America/Sao_Paulo';

const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const ownerOf = sender => String(sender || '').split('@')[0].split(':')[0].replace(/\D/g, '');
function dayOf(ms) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const get = type => parts.find(p => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const brl = cents => (cents < 0 ? '-' : '') + 'R$ ' + (Math.abs(cents) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clean = (value, max = LIMITS.text) => String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f‎‏‪-‮]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);

// "32,50" · "1.500" · "1.234,56" · "R$ 10" → centavos (inteiro) ou null
function parseMoney(input) {
  let s = String(input || '').toLowerCase().replace(/r\$/g, '').replace(/\s+/g, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const value = Number(s);
  if (!Number.isFinite(value) || value <= 0 || value > 99_999_999) return null;
  const cents = Math.round(value * 100);
  return cents >= 1 ? cents : null;
}

// "amanha", "hoje", "25/12", "25/12/2026" → AAAA-MM-DD (ou null se não for uma data)
function parseDue(word, today) {
  const w = fold(word);
  if (w === 'hoje') return today;
  if (w === 'amanha') return addDays(today, 1);
  const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(w);
  if (!m) return null;
  let year = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
  if (year < 100) year += 2000;
  const day = `${year}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
  const check = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== day) return null;
  if (!m[3] && day < today) return `${year + 1}-${day.slice(5)}`;
  return day;
}

function streakOf(days, today) {
  const set = new Set(days);
  let cursor = set.has(today) ? today : addDays(today, -1), n = 0;
  while (set.has(cursor)) { n++; cursor = addDays(cursor, -1); }
  return n;
}

// ── dados ──
function createPersonalStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const count = (table, owner) => sql(`SELECT count(*) n FROM ${table} WHERE owner=?`).get(owner).n;
  const TABLES = ['lobo_notes', 'lobo_todos', 'lobo_habits', 'lobo_goals', 'lobo_finance', 'lobo_cards', 'lobo_memory', 'lobo_prefs'];
  return {
    count,
    // notas
    addNote: (owner, text, tags) => sql('INSERT INTO lobo_notes(owner,text,tags,created_at) VALUES(?,?,?,?)').run(owner, text, tags, now()).lastInsertRowid,
    notes: (owner, limit = 10) => sql('SELECT id,text,tags,pinned FROM lobo_notes WHERE owner=? ORDER BY pinned DESC, id DESC LIMIT ?').all(owner, limit),
    note: (owner, id) => sql('SELECT * FROM lobo_notes WHERE owner=? AND id=?').get(owner, id) || null,
    findNotes: (owner, term) => sql("SELECT id,text,tags FROM lobo_notes WHERE owner=? AND (lower(text) LIKE ? ESCAPE '\\' OR lower(tags) LIKE ? ESCAPE '\\') ORDER BY id DESC LIMIT 10")
      .all(owner, `%${term.replace(/[%_\\]/g, '\\$&')}%`, `%${term.replace(/[%_\\]/g, '\\$&')}%`),
    pinNote: (owner, id) => sql('UPDATE lobo_notes SET pinned=1-pinned WHERE owner=? AND id=?').run(owner, id).changes > 0,
    delNote: (owner, id) => sql('DELETE FROM lobo_notes WHERE owner=? AND id=?').run(owner, id).changes > 0,
    // afazeres
    addTodo: (owner, text, due) => sql('INSERT INTO lobo_todos(owner,text,due_day,created_at) VALUES(?,?,?,?)').run(owner, text, due, now()).lastInsertRowid,
    todos: (owner, all = false) => sql(`SELECT id,text,due_day,done FROM lobo_todos WHERE owner=? ${all ? '' : 'AND done=0'} ORDER BY done, COALESCE(due_day,'9999'), id LIMIT 40`).all(owner),
    doneTodo: (owner, id) => sql('UPDATE lobo_todos SET done=1 WHERE owner=? AND id=?').run(owner, id).changes > 0,
    delTodo: (owner, id) => sql('DELETE FROM lobo_todos WHERE owner=? AND id=?').run(owner, id).changes > 0,
    clearTodos: owner => sql('DELETE FROM lobo_todos WHERE owner=? AND done=1').run(owner).changes,
    // hábitos
    addHabit: (owner, name) => sql('INSERT OR IGNORE INTO lobo_habits(owner,name,created_at) VALUES(?,?,?)').run(owner, name, now()).changes > 0,
    habits: owner => sql('SELECT id,name FROM lobo_habits WHERE owner=? ORDER BY id').all(owner),
    habitLog: id => sql('SELECT day FROM lobo_habit_log WHERE habit_id=? ORDER BY day DESC LIMIT 400').all(id).map(r => r.day),
    checkHabit: (id, day) => sql('INSERT OR IGNORE INTO lobo_habit_log(habit_id,day) VALUES(?,?)').run(id, day).changes > 0,
    delHabit: (owner, id) => sql('DELETE FROM lobo_habits WHERE owner=? AND id=?').run(owner, id).changes > 0,
    // objetivos
    addGoal: (owner, text, target, unit) => sql('INSERT INTO lobo_goals(owner,text,target,unit,created_at) VALUES(?,?,?,?,?)').run(owner, text, target, unit, now()).lastInsertRowid,
    goals: owner => sql('SELECT id,text,target,progress,unit FROM lobo_goals WHERE owner=? ORDER BY id').all(owner),
    goal: (owner, id) => sql('SELECT * FROM lobo_goals WHERE owner=? AND id=?').get(owner, id) || null,
    moveGoal: (owner, id, progress) => sql('UPDATE lobo_goals SET progress=? WHERE owner=? AND id=?').run(progress, owner, id).changes > 0,
    delGoal: (owner, id) => sql('DELETE FROM lobo_goals WHERE owner=? AND id=?').run(owner, id).changes > 0,
    // finanças
    addMoney: (owner, kind, cents, category, note, day) => sql('INSERT INTO lobo_finance(owner,kind,cents,category,note,day,created_at) VALUES(?,?,?,?,?,?,?)').run(owner, kind, cents, category, note, day, now()).lastInsertRowid,
    money: (owner, month) => sql('SELECT id,kind,cents,category,note,day FROM lobo_finance WHERE owner=? AND day LIKE ? ORDER BY day DESC, id DESC LIMIT 15').all(owner, `${month}%`),
    moneyTotals: (owner, month) => sql('SELECT kind, category, sum(cents) cents FROM lobo_finance WHERE owner=? AND day LIKE ? GROUP BY kind, category ORDER BY cents DESC').all(owner, `${month}%`),
    delMoney: (owner, id) => sql('DELETE FROM lobo_finance WHERE owner=? AND id=?').run(owner, id).changes > 0,
    // flashcards
    addCard: (owner, deck, front, back, day) => sql('INSERT INTO lobo_cards(owner,deck,front,back,due_day,created_at) VALUES(?,?,?,?,?,?)').run(owner, deck, front, back, day, now()).lastInsertRowid,
    decks: (owner, day) => sql('SELECT deck, count(*) total, sum(due_day<=?) due FROM lobo_cards WHERE owner=? GROUP BY deck ORDER BY deck').all(day, owner),
    nextCard: (owner, deck, day) => sql(`SELECT id,deck,front FROM lobo_cards WHERE owner=? AND due_day<=? ${deck ? 'AND deck=?' : ''} ORDER BY due_day, id LIMIT 1`).get(...[owner, day, ...(deck ? [deck] : [])]) || null,
    card: (owner, id) => sql('SELECT * FROM lobo_cards WHERE owner=? AND id=?').get(owner, id) || null,
    gradeCard: (owner, id, box, due) => sql('UPDATE lobo_cards SET box=?, due_day=?, reviews=reviews+1 WHERE owner=? AND id=?').run(box, due, owner, id).changes > 0,
    delCard: (owner, id) => sql('DELETE FROM lobo_cards WHERE owner=? AND id=?').run(owner, id).changes > 0,
    // privacidade: o que existe, exportar tudo, apagar tudo (só da própria pessoa)
    summary: owner => Object.fromEntries(TABLES.map(table => [table.replace('lobo_', ''), count(table, owner)])),
    exportAll(owner) {
      const out = { exportadoEm: new Date(now()).toISOString(), aviso: 'Dados pessoais do Lobo Bot. Valores em centavos de reais.' };
      for (const table of TABLES) out[table.replace('lobo_', '')] = sql(`SELECT * FROM ${table} WHERE owner=?`).all(owner).map(({ owner: _o, ...rest }) => rest);
      out.habit_log = sql('SELECT h.name, l.day FROM lobo_habit_log l JOIN lobo_habits h ON h.id=l.habit_id WHERE h.owner=? ORDER BY l.day').all(owner);
      return out;
    },
    eraseAll: owner => raw.transaction(() => { let n = 0; for (const table of TABLES) n += sql(`DELETE FROM ${table} WHERE owner=?`).run(owner).changes; return n; })(),
  };
}

// ── comandos ──
function createPersonalCommands({ store, now = Date.now, execute = (...a) => require('../core/commandRegistry').execute(...a), featureOn = () => true } = {}) {
  const { card, command } = require('../ui/text');
  const reply = (sock, ctx, text, extra = {}) => sock.sendMessage(ctx.jid, { text, ...extra }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const argv = ctx => (ctx.args || []).map(String);
  const rest = ctx => String(ctx.argText ?? argv(ctx).join(' ')).trim();
  const afterWord = ctx => rest(ctx).replace(/^\S+\s*/, '');
  const pending = new Map();
  const trunc = (text, n = 70) => (text.length > n ? text.slice(0, n - 1) + '…' : text);
  const num = word => { const n = Number(String(word || '').replace(/^#/, '')); return Number.isInteger(n) && n > 0 ? n : null; };

  // Dados pessoais só no privado e só com o recurso ligado. Retorna a chave da pessoa ou null (e já respondeu).
  async function gate(sock, ctx) {
    if (ctx.isGroup) { await reply(sock, ctx, `🔒 Isso é *pessoal*: use no privado comigo. Não guardei nada do que você escreveu aqui.`); return null; }
    if (!featureOn()) { await reply(sock, ctx, '⏸️ O Lobo Pessoal está desligado pelo dono do bot.'); return null; }
    const owner = ownerOf(ctx.sender);
    if (!owner) { await reply(sock, ctx, '❌ Não consegui identificar você.'); return null; }
    return owner;
  }
  const help = (sock, ctx, title, lines) => reply(sock, ctx, card(title, lines, { formatNumbers: false }));
  const full = (sock, ctx, what, max) => reply(sock, ctx, `❌ Limite de ${max} ${what}. Apague alguns antes de criar novos.`);

  async function nota(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]);
    if (!args.length || ['lista', 'listar'].includes(action)) {
      const notes = store.notes(owner);
      if (!notes.length) return help(sock, ctx, '📒 SUAS NOTAS', [`Nenhuma nota ainda.`, `${command(p + 'nota add comprar pilhas #casa')}`, `${command(p + 'nota buscar casa')}`]);
      return help(sock, ctx, '📒 SUAS NOTAS', [...notes.map(n => `${n.pinned ? '📌' : '▸'} #${n.id} ${trunc(n.text)}${n.tags ? ' ' + n.tags.split(',').map(t => '#' + t).join(' ') : ''}`), `_${p}nota ver ID • buscar termo • fixar ID • apagar ID_`]);
    }
    if (['ver', 'abrir'].includes(action)) { const n = store.note(owner, num(args[1])); return reply(sock, ctx, n ? `📒 *Nota #${n.id}*\n${n.text}` : '❌ Nota não encontrada.'); }
    if (['buscar', 'procurar'].includes(action)) {
      const term = fold(afterWord(ctx)).replace(/^#/, '');
      if (!term) return reply(sock, ctx, `Use ${command(p + 'nota buscar palavra')}.`);
      const found = store.findNotes(owner, term);
      return reply(sock, ctx, found.length ? `📒 *Achei ${found.length}:*\n${found.map(n => `▸ #${n.id} ${trunc(n.text)}`).join('\n')}` : '📒 Nada encontrado.');
    }
    if (['apagar', 'remover', 'del'].includes(action)) return reply(sock, ctx, store.delNote(owner, num(args[1])) ? '🗑️ Nota apagada.' : '❌ Nota não encontrada.');
    if (['fixar', 'desafixar'].includes(action)) return reply(sock, ctx, store.pinNote(owner, num(args[1])) ? '📌 Pronto.' : '❌ Nota não encontrada.');
    const text = clean(['add', 'nova', 'novo', 'anotar'].includes(action) ? afterWord(ctx) : rest(ctx));
    if (!text) return reply(sock, ctx, `Use ${command(p + 'nota add texto da nota #etiqueta')}.`);
    if (store.count('lobo_notes', owner) >= LIMITS.notes) return full(sock, ctx, 'notas', LIMITS.notes);
    const tags = [...new Set([...text.matchAll(/#([\p{L}\p{N}_]{1,20})/gu)].map(m => fold(m[1])))].slice(0, 5).join(',');
    return reply(sock, ctx, `📒 Anotado: *#${store.addNote(owner, text, tags)}*`);
  }

  async function afazer(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), today = dayOf(now());
    if (!args.length || ['lista', 'listar', 'todos'].includes(action)) {
      const todos = store.todos(owner, action === 'todos');
      if (!todos.length) return help(sock, ctx, '✅ SEUS AFAZERES', ['Tudo em dia!', `${command(p + 'afazer add pagar a luz 25/12')}`]);
      return help(sock, ctx, '✅ SEUS AFAZERES', [...todos.map(t => `${t.done ? '✔️' : '▫️'} #${t.id} ${trunc(t.text)}${t.due_day ? ` _(${t.due_day.slice(8)}/${t.due_day.slice(5, 7)}${!t.done && t.due_day < today ? ' ⚠️ atrasado' : ''})_` : ''}`), `_${p}afazer feito ID • apagar ID • limpar_`]);
    }
    if (['feito', 'ok', 'concluir', 'concluido'].includes(action)) return reply(sock, ctx, store.doneTodo(owner, num(args[1])) ? '✅ Concluído!' : '❌ Afazer não encontrado.');
    if (['apagar', 'remover', 'del'].includes(action)) return reply(sock, ctx, store.delTodo(owner, num(args[1])) ? '🗑️ Apagado.' : '❌ Afazer não encontrado.');
    if (action === 'limpar') return reply(sock, ctx, `🧹 ${store.clearTodos(owner)} concluído(s) removido(s).`);
    let words = ['add', 'novo', 'nova'].includes(action) ? args.slice(1) : args, due = null;
    const last = words[words.length - 1];
    if (last && (due = parseDue(last, today))) words = words.slice(0, -1);
    const text = clean(words.join(' '), 200);
    if (!text) return reply(sock, ctx, `Use ${command(p + 'afazer add comprar pão amanha')} (data opcional: hoje, amanha ou 25/12).`);
    if (store.count('lobo_todos', owner) >= LIMITS.todos) return full(sock, ctx, 'afazeres', LIMITS.todos);
    return reply(sock, ctx, `▫️ Afazer *#${store.addTodo(owner, text, due)}* criado${due ? ` para ${due.slice(8)}/${due.slice(5, 7)}` : ''}.`);
  }

  async function habito(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), today = dayOf(now());
    const find = key => store.habits(owner).find(h => String(h.id) === String(key).replace(/^#/, '') || fold(h.name) === fold(key)) || null;
    if (!args.length || ['lista', 'listar'].includes(action)) {
      const habits = store.habits(owner);
      if (!habits.length) return help(sock, ctx, '🔥 SEUS HÁBITOS', ['Nenhum hábito ainda.', `${command(p + 'habito novo beber água')}`]);
      return help(sock, ctx, '🔥 SEUS HÁBITOS', [...habits.map(h => { const log = store.habitLog(h.id); return `${log.includes(today) ? '✅' : '⬜'} #${h.id} ${h.name} — 🔥 ${streakOf(log, today)} dia(s)`; }), `_${p}habito feito NOME • apagar ID_`]);
    }
    if (['novo', 'criar', 'add'].includes(action)) {
      const name = clean(afterWord(ctx), 40);
      if (!name) return reply(sock, ctx, `Use ${command(p + 'habito novo ler 10 minutos')}.`);
      if (store.habits(owner).length >= LIMITS.habits) return full(sock, ctx, 'hábitos', LIMITS.habits);
      return reply(sock, ctx, store.addHabit(owner, name) ? `🔥 Hábito *${name}* criado. Marque com ${p}habito feito ${name}.` : '❌ Você já tem um hábito com esse nome.');
    }
    if (['feito', 'ok', 'marcar'].includes(action)) {
      const habit = find(afterWord(ctx));
      if (!habit) return reply(sock, ctx, '❌ Hábito não encontrado. Veja a lista com ' + p + 'habito.');
      const fresh = store.checkHabit(habit.id, today);
      return reply(sock, ctx, `${fresh ? '✅' : 'ℹ️'} *${habit.name}* ${fresh ? 'marcado hoje' : 'já estava marcado hoje'} — 🔥 ${streakOf(store.habitLog(habit.id), today)} dia(s) seguidos.`);
    }
    if (['apagar', 'remover', 'del'].includes(action)) return reply(sock, ctx, store.delHabit(owner, num(args[1])) ? '🗑️ Hábito apagado.' : '❌ Hábito não encontrado.');
    return reply(sock, ctx, `Use ${command(p + 'habito')} para ver, ${command(p + 'habito novo NOME')} e ${command(p + 'habito feito NOME')}.`);
  }

  async function objetivo(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]);
    const bar = (a, b) => { const pct = Math.max(0, Math.min(100, Math.round((a / b) * 100))); return `${'▰'.repeat(Math.round(pct / 10))}${'▱'.repeat(10 - Math.round(pct / 10))} ${pct}%`; };
    if (!args.length || ['lista', 'listar'].includes(action)) {
      const goals = store.goals(owner);
      if (!goals.length) return help(sock, ctx, '🎯 SEUS OBJETIVOS', ['Nenhum objetivo ainda.', `${command(p + 'objetivo novo juntar 1000 reais')}`]);
      return help(sock, ctx, '🎯 SEUS OBJETIVOS', [...goals.map(g => `#${g.id} ${trunc(g.text, 50)}\n  ${bar(g.progress, g.target)} (${g.progress}/${g.target} ${g.unit})`), `_${p}objetivo somar ID valor • apagar ID_`]);
    }
    if (['novo', 'criar', 'add'].includes(action)) {
      const m = /^(.*?)(?:\s+(\d+(?:[.,]\d+)?)\s*([^\d\s]{1,12}))?$/s.exec(afterWord(ctx));
      const text = clean(m?.[1], 100);
      if (!text) return reply(sock, ctx, `Use ${command(p + 'objetivo novo ler livros 12 livros')} (meta e unidade são opcionais; sem elas vale 100%).`);
      if (store.goals(owner).length >= LIMITS.goals) return full(sock, ctx, 'objetivos', LIMITS.goals);
      const target = m[2] ? Number(m[2].replace(',', '.')) : 100;
      if (!(target > 0 && target <= 1e9)) return reply(sock, ctx, '❌ A meta precisa ser um número maior que zero.');
      return reply(sock, ctx, `🎯 Objetivo *#${store.addGoal(owner, text, target, m[3] || '%')}* criado.`);
    }
    if (['somar', 'add', 'progresso', 'definir'].includes(action) && args.length >= 3) {
      const goal = store.goal(owner, num(args[1])), value = Number(String(args[2]).replace(',', '.'));
      if (!goal) return reply(sock, ctx, '❌ Objetivo não encontrado.');
      if (!Number.isFinite(value) || Math.abs(value) > 1e9) return reply(sock, ctx, '❌ Valor inválido.');
      const progress = Math.max(0, Math.round((action === 'definir' ? value : goal.progress + value) * 100) / 100);
      store.moveGoal(owner, goal.id, progress);
      return reply(sock, ctx, `🎯 *${trunc(goal.text, 50)}*\n${bar(progress, goal.target)} (${progress}/${goal.target} ${goal.unit})${progress >= goal.target ? '\n🏆 *Objetivo atingido!*' : ''}`);
    }
    if (['apagar', 'remover', 'del'].includes(action)) return reply(sock, ctx, store.delGoal(owner, num(args[1])) ? '🗑️ Objetivo apagado.' : '❌ Objetivo não encontrado.');
    return reply(sock, ctx, `Use ${command(p + 'objetivo')}, ${command(p + 'objetivo novo TEXTO')} ou ${command(p + 'objetivo somar ID valor')}.`);
  }

  async function financas(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), today = dayOf(now());
    const monthOf = word => (/^\d{4}-(0[1-9]|1[0-2])$/.test(word || '') ? word : today.slice(0, 7));
    if (['entrada', 'receita', 'saida', 'gasto', 'despesa'].includes(action)) {
      const cents = parseMoney(args[1]);
      if (!cents) return reply(sock, ctx, `Use ${command(p + 'financas saida 32,50 mercado')} ou ${command(p + 'financas entrada 1500 salario')}.`);
      if (store.count('lobo_finance', owner) >= LIMITS.finance) return full(sock, ctx, 'lançamentos', LIMITS.finance);
      const kind = ['entrada', 'receita'].includes(action) ? 'in' : 'out', category = fold(args[2] || 'geral').slice(0, 20) || 'geral';
      const id = store.addMoney(owner, kind, cents, category, clean(args.slice(3).join(' '), 80), today);
      return reply(sock, ctx, `${kind === 'in' ? '🟢' : '🔴'} *#${id}* ${kind === 'in' ? 'Entrada' : 'Saída'} de *${brl(cents)}* (${category}).\n_Controle pessoal em reais — separado da WoK Coin._`);
    }
    if (['apagar', 'remover', 'del'].includes(action)) return reply(sock, ctx, store.delMoney(owner, num(args[1])) ? '🗑️ Lançamento apagado.' : '❌ Lançamento não encontrado.');
    const month = monthOf(action === 'resumo' || action === 'lista' ? args[1] : args[0]);
    const totals = store.moneyTotals(owner, month);
    const sum = kind => totals.filter(t => t.kind === kind).reduce((a, t) => a + t.cents, 0);
    if (!totals.length) return help(sock, ctx, '💵 FINANÇAS PESSOAIS', [`Sem lançamentos em ${month}.`, `${command(p + 'financas saida 32,50 mercado')}`, `${command(p + 'financas entrada 1500 salario')}`, '_Dinheiro real, só seu. Não é WoK Coin._']);
    const top = totals.filter(t => t.kind === 'out').slice(0, 5).map(t => `▸ ${t.category}: ${brl(t.cents)}`);
    const list = action === 'lista' ? store.money(owner, month).map(e => `${e.kind === 'in' ? '🟢' : '🔴'} #${e.id} ${e.day.slice(8)}/${e.day.slice(5, 7)} ${brl(e.cents)} ${e.category}${e.note ? ' — ' + trunc(e.note, 30) : ''}`) : [];
    return help(sock, ctx, `💵 FINANÇAS ${month}`, [`🟢 Entradas: *${brl(sum('in'))}*`, `🔴 Saídas: *${brl(sum('out'))}*`, `⚖️ Saldo do mês: *${brl(sum('in') - sum('out'))}*`, ...(top.length ? ['*Maiores gastos*', ...top] : []), ...list, '_Dinheiro real, só seu. Não é WoK Coin e nada aqui paga nem recebe._']);
  }

  async function flashcard(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), today = dayOf(now());
    if (!args.length || ['baralhos', 'decks'].includes(action)) {
      const decks = store.decks(owner, today);
      if (!decks.length) return help(sock, ctx, '🃏 FLASHCARDS', [`${command(p + 'fc novo ingles | house | casa')}`, '_baralho | frente | verso_', 'Depois revise com ' + p + 'fc estudar']);
      return help(sock, ctx, '🃏 SEUS BARALHOS', [...decks.map(d => `▸ ${d.deck}: ${d.total} carta(s), *${d.due} para hoje*`), `_${p}fc estudar [baralho]_`]);
    }
    if (['novo', 'nova', 'add'].includes(action)) {
      const [deck, front, back] = afterWord(ctx).split('|').map(part => clean(part, 200));
      if (!deck || !front || !back) return reply(sock, ctx, `Use ${command(p + 'fc novo baralho | frente | verso')}.`);
      if (store.count('lobo_cards', owner) >= LIMITS.cards) return full(sock, ctx, 'cartas', LIMITS.cards);
      return reply(sock, ctx, `🃏 Carta *#${store.addCard(owner, fold(deck).slice(0, 30), front, back, today)}* criada no baralho *${fold(deck).slice(0, 30)}*.`);
    }
    if (['estudar', 'proxima', 'proximo', 'revisar'].includes(action)) {
      const c = store.nextCard(owner, fold(args[1] || ''), today);
      return reply(sock, ctx, c ? `🃏 *${c.deck}* #${c.id}\n\n${c.front}\n\n_Pense na resposta e use ${p}fc virar ${c.id}_` : '🎉 Nada para revisar hoje. Volte amanhã!');
    }
    if (['virar', 'resposta', 'ver'].includes(action)) {
      const c = store.card(owner, num(args[1]));
      return reply(sock, ctx, c ? `🃏 *#${c.id}* ${c.front}\n➡️ *${c.back}*\n\n_Acertou? ${p}fc acertei ${c.id} • Errou? ${p}fc errei ${c.id}_` : '❌ Carta não encontrada.');
    }
    if (['acertei', 'errei'].includes(action)) {
      const c = store.card(owner, num(args[1]));
      if (!c) return reply(sock, ctx, '❌ Carta não encontrada.');
      const box = action === 'acertei' ? Math.min(c.box + 1, BOXES.length - 1) : 0, due = addDays(today, BOXES[box]);
      store.gradeCard(owner, c.id, box, due);
      const next = store.nextCard(owner, c.deck, today);
      return reply(sock, ctx, `${action === 'acertei' ? '✅' : '🔁'} ${action === 'acertei' ? `Caixa ${box}: volta em ${BOXES[box]} dia(s).` : 'Volta amanhã... digo, hoje mesmo na próxima rodada.'}${next ? `\n\n➡️ Próxima: ${p}fc estudar ${c.deck}` : '\n\n🎉 Baralho em dia!'}`);
    }
    if (['apagar', 'remover', 'del'].includes(action)) return reply(sock, ctx, store.delCard(owner, num(args[1])) ? '🗑️ Carta apagada.' : '❌ Carta não encontrada.');
    return reply(sock, ctx, `Use ${command(p + 'fc')} para ver os baralhos.`);
  }

  // !foco usa o !lembrete (agendador central, sobrevive a reinício): dois avisos, fim do foco e fim da pausa.
  async function foco(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), [work = 25, rest_ = 5] = argv(ctx).map(Number);
    if (!(Number.isInteger(work) && work >= 5 && work <= 120 && Number.isInteger(rest_) && rest_ >= 1 && rest_ <= 60))
      return reply(sock, ctx, `🍅 Use ${command(p + 'foco 25 5')} (foco de 5 a 120 min e pausa de 1 a 60 min).`);
    const remind = (minutes, text) => execute('lembrete', sock, { ...ctx, command: 'lembrete', args: [`${minutes}m`, ...text.split(' ')], argText: `${minutes}m ${text}` });
    await remind(work, '🍅 Fim do foco! Faça uma pausa.');
    await remind(work + rest_, '⏰ Pausa acabou. Hora de voltar ao foco!');
    return reply(sock, ctx, `🍅 *Foco de ${work} min* começou. Aviso do fim do foco e depois da pausa de ${rest_} min.`);
  }

  async function planoestudo(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), m = /^(\d{1,2})\s*h?\s+(.+)$/i.exec(rest(ctx));
    const subjects = m ? m[2].split(/[,;]+/).map(s => clean(s, 30)).filter(Boolean).slice(0, 8) : [];
    if (!m || !subjects.length || Number(m[1]) < 1 || Number(m[1]) > 60)
      return reply(sock, ctx, `📚 Use ${command(p + 'planoestudo 10h matemática, inglês, história')} (horas por semana e matérias separadas por vírgula).`);
    const minutes = Number(m[1]) * 60, share = Math.floor(minutes / subjects.length / 15) * 15;
    const days = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
    const lines = subjects.map((s, i) => `▸ *${s}*: ${Math.floor(share / 60)}h${String(share % 60).padStart(2, '0')} • ${days[(i * 2) % 7]}, ${days[(i * 2 + 3) % 7]}`);
    return help(sock, ctx, '📚 PLANO DE ESTUDO', [...lines, `_Sessões de ~25 min com pausa de 5: ${p}foco 25 5_`, '_Plano calculado por divisão simples do tempo; ajuste ao seu ritmo._']);
  }

  async function meusdados(sock, ctx) {
    const owner = await gate(sock, ctx); if (!owner) return;
    const p = pre(ctx), action = fold(argv(ctx)[0]);
    if (action === 'exportar') {
      const data = Buffer.from(JSON.stringify(store.exportAll(owner), null, 2));
      return sock.sendMessage(ctx.jid, { document: data, mimetype: 'application/json', fileName: 'meus-dados-lobo.json', caption: '📦 Seus dados pessoais, só seus.' }, { quoted: ctx.msg });
    }
    if (action === 'apagar') {
      if (fold(argv(ctx)[1]) === 'confirmar' && pending.get(owner) > now()) { pending.delete(owner); return reply(sock, ctx, `🗑️ Pronto: *${store.eraseAll(owner)}* registro(s) pessoais apagados para sempre.`); }
      pending.set(owner, now() + 120_000);
      return reply(sock, ctx, `⚠️ Isso apaga *todas* as suas notas, afazeres, hábitos, objetivos, finanças, cartas, memória e preferências, e não dá para desfazer.\nSe tem certeza, em até 2 minutos: ${command(p + 'meusdados apagar confirmar')}\n_Dica: ${p}meusdados exportar guarda uma cópia antes._`);
    }
    const s = store.summary(owner);
    return help(sock, ctx, '🔐 SEUS DADOS PESSOAIS', [`Notas: ${s.notes} • Afazeres: ${s.todos}`, `Hábitos: ${s.habits} • Objetivos: ${s.goals}`, `Finanças: ${s.finance} • Cartas: ${s.cards}`, `Memória: ${s.memory} • Preferências: ${s.prefs}`, '_Ficam só neste privado: nenhum grupo vê, e nada daqui entra em ranking, WoK Coin ou IA sem você pedir._', `${command(p + 'meusdados exportar')}  ${command(p + 'meusdados apagar')}`]);
  }

  return { nota, afazer, habito, objetivo, financas, flashcard, foco, planoestudo, meusdados };
}

// ── instância do bot ──
let sharedStore = null;
const personalStore = () => sharedStore || (sharedStore = createPersonalStore(require('../utils/database').db));

function registerPersonalCommands(r) {
  const c = createPersonalCommands({ store: personalStore(), featureOn: () => true });
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'pessoal', description, usage, example: usage, handler, cooldown: 1500, ...extra });
  def('nota', 'Bloco de notas privado (só no privado)', '!nota add comprar pilhas #casa', c.nota, { aliases: ['notas', 'anotar', 'bloconotas'] });
  def('afazer', 'Afazeres pessoais com data', '!afazer add pagar a luz 25/12', c.afazer, { aliases: ['afazeres', 'todo', 'minhastarefas'] });
  def('habito', 'Hábitos diários com sequência', '!habito novo beber água', c.habito, { aliases: ['habitos', 'hábito', 'hábitos'] });
  def('objetivo', 'Objetivos pessoais com progresso', '!objetivo novo juntar 1000 reais', c.objetivo, { aliases: ['objetivos', 'minhasmetas'] });
  def('financas', 'Finanças pessoais em reais (separado da WoK Coin)', '!financas saida 32,50 mercado', c.financas, { aliases: ['finanças', 'minhasfinancas', 'gastos'] });
  def('flashcard', 'Cartas de estudo com repetição espaçada', '!fc novo ingles | house | casa', c.flashcard, { aliases: ['fc', 'cartoes', 'cartões', 'estudar'] });
  def('foco', 'Pomodoro: foco e pausa com aviso', '!foco 25 5', c.foco, { aliases: ['pomodoro', 'concentrar'] });
  def('planoestudo', 'Plano semanal de estudo por matéria', '!planoestudo 10h matemática, inglês', c.planoestudo, { aliases: ['planodeestudo', 'planoestudos'] });
  def('meusdados', 'Ver, exportar e apagar seus dados pessoais', '!meusdados exportar', c.meusdados, { aliases: ['privacidade', 'exportardados', 'lgpd'] });
}

module.exports = { LIMITS, BOXES, fold, clean, ownerOf, dayOf, addDays, brl, parseMoney, parseDue, streakOf, createPersonalStore, createPersonalCommands, registerPersonalCommands };
