'use strict';
// 🏘️ LOBO COMMUNITY + LOBO NETWORK (seções 3 e 4 do Prompt Supremo).
// Chamados, denúncias, FAQ, biblioteca de documentos, diretório voluntário e rede de grupos ligados.
//  • Tudo é por grupo (chat_jid): um grupo nunca lê, lista nem altera as linhas de outro.
//  • Chamados, FAQ, biblioteca e diretório: membros usam, só admins administram. Denúncias: qualquer membro envia; só admins leem, e a lista vai para o PRIVADO do admin.
//  • Diretório: só entra quem escreve o próprio cartão e sai quando quiser; nada é lido de mensagens.
//  • Rede: dois grupos só se ligam depois que um admin de CADA lado agiu (convite com código de 15 min + aceite no outro grupo).
//    Nada é compartilhado sem essa ligação; qualquer lado desliga. Comunicado entre grupos: admin, até 3 por dia por grupo, com a origem à vista.
const { fold, clean, dayOf } = require('./personal');
const LIMITS = Object.freeze({ tickets: 200, openPerUser: 3, faq: 100, docs: 100, dir: 200, reports: 300, links: 5, announcements: 3, textMax: 1500, invite: 15 * 60_000 });
const TICKET_STATES = Object.freeze({ aberto: '🟢', andamento: '🟡', fechado: '⚫' });
const trunc = (value, n = 80) => (String(value).length > n ? String(value).slice(0, n - 1) + '…' : String(value));
const words = value => fold(value).split(/[^a-z0-9]+/).filter(w => w.length > 2);
const num = word => { const n = Number(String(word || '').replace(/^#/, '')); return Number.isInteger(n) && n > 0 ? n : null; };

function createCommunityStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const count = (table, chat) => sql(`SELECT count(*) n FROM ${table} WHERE chat_jid=?`).get(chat).n;
  return {
    count,
    // chamados
    openTicket: (chat, opener, subject) => sql('INSERT INTO lobo_tickets(chat_jid,opener,subject,created_at) VALUES(?,?,?,?)').run(chat, opener, subject, now()).lastInsertRowid,
    openCount: (chat, opener) => sql("SELECT count(*) n FROM lobo_tickets WHERE chat_jid=? AND opener=? AND status<>'fechado'").get(chat, opener).n,
    tickets: (chat, { opener, all = false } = {}) => sql(`SELECT id,opener,subject,status,assignee FROM lobo_tickets WHERE chat_jid=? ${all ? '' : "AND status<>'fechado'"} ${opener ? 'AND opener=?' : ''} ORDER BY id DESC LIMIT 15`).all(...[chat, ...(opener ? [opener] : [])]),
    ticket: (chat, id) => sql('SELECT * FROM lobo_tickets WHERE chat_jid=? AND id=?').get(chat, id) || null,
    ticketNotes: id => sql('SELECT author,text,at FROM lobo_ticket_notes WHERE ticket_id=? ORDER BY id LIMIT 20').all(id),
    noteTicket: (id, author, text) => sql('INSERT INTO lobo_ticket_notes(ticket_id,author,text,at) VALUES(?,?,?,?)').run(id, author, text, now()).changes,
    setTicket: (chat, id, status, assignee) => sql('UPDATE lobo_tickets SET status=?, assignee=COALESCE(?,assignee), closed_at=? WHERE chat_jid=? AND id=?').run(status, assignee || null, status === 'fechado' ? now() : null, chat, id).changes > 0,
    // denúncias
    addReport: (chat, reporter, target, reason) => sql('INSERT INTO lobo_reports(chat_jid,reporter,target,reason,created_at) VALUES(?,?,?,?,?)').run(chat, reporter, target, reason, now()).lastInsertRowid,
    reports: (chat, all = false) => sql(`SELECT id,reporter,target,reason,status FROM lobo_reports WHERE chat_jid=? ${all ? '' : "AND status='novo'"} ORDER BY id DESC LIMIT 15`).all(chat),
    handleReport: (chat, id, by) => sql("UPDATE lobo_reports SET status='resolvida', handled_by=? WHERE chat_jid=? AND id=? AND status='novo'").run(by, chat, id).changes > 0,
    // FAQ e biblioteca
    addFaq: (chat, question, answer, by) => sql('INSERT INTO lobo_faq(chat_jid,question,answer,created_by,created_at) VALUES(?,?,?,?,?)').run(chat, question, answer, by, now()).lastInsertRowid,
    faqs: chat => sql('SELECT id,question,answer,hits FROM lobo_faq WHERE chat_jid=? ORDER BY id').all(chat),
    hitFaq: (chat, id) => sql('UPDATE lobo_faq SET hits=hits+1 WHERE chat_jid=? AND id=?').run(chat, id),
    delFaq: (chat, id) => sql('DELETE FROM lobo_faq WHERE chat_jid=? AND id=?').run(chat, id).changes > 0,
    addDoc: (chat, title, body, tags, by) => sql('INSERT INTO lobo_docs(chat_jid,title,body,tags,created_by,created_at) VALUES(?,?,?,?,?,?)').run(chat, title, body, tags, by, now()).lastInsertRowid,
    docs: chat => sql('SELECT id,title,body,tags FROM lobo_docs WHERE chat_jid=? ORDER BY id').all(chat),
    doc: (chat, id) => sql('SELECT * FROM lobo_docs WHERE chat_jid=? AND id=?').get(chat, id) || null,
    delDoc: (chat, id) => sql('DELETE FROM lobo_docs WHERE chat_jid=? AND id=?').run(chat, id).changes > 0,
    // diretório voluntário
    setCard: (chat, user, about) => sql('INSERT INTO lobo_dir(chat_jid,user_jid,about,updated_at) VALUES(?,?,?,?) ON CONFLICT(chat_jid,user_jid) DO UPDATE SET about=excluded.about, updated_at=excluded.updated_at').run(chat, user, about, now()),
    dropCard: (chat, user) => sql('DELETE FROM lobo_dir WHERE chat_jid=? AND user_jid=?').run(chat, user).changes > 0,
    cards: chat => sql('SELECT user_jid,about FROM lobo_dir WHERE chat_jid=? ORDER BY updated_at DESC LIMIT 200').all(chat),
    // rede
    link: (a, b) => sql("SELECT * FROM lobo_net_links WHERE ((chat_a=? AND chat_b=?) OR (chat_a=? AND chat_b=?)) AND status='ativo'").get(a, b, b, a) || null,
    links: chat => sql("SELECT CASE WHEN chat_a=? THEN chat_b ELSE chat_a END AS other, created_at FROM lobo_net_links WHERE (chat_a=? OR chat_b=?) AND status='ativo' ORDER BY created_at").all(chat, chat, chat),
    connect: (a, b, by1, by2) => sql("INSERT OR REPLACE INTO lobo_net_links(chat_a,chat_b,status,requested_by,approved_by,created_at) VALUES(?,?, 'ativo',?,?,?)").run(a, b, by1, by2, now()),
    unlink: (a, b) => sql('DELETE FROM lobo_net_links WHERE (chat_a=? AND chat_b=?) OR (chat_a=? AND chat_b=?)').run(a, b, b, a).changes > 0,
    // auditoria e limite diário (ações sensíveis)
    audit: (scope, actor, action, detail = '') => sql('INSERT INTO lobo_audit(scope,actor,action,detail,at) VALUES(?,?,?,?,?)').run(scope, actor, action, String(detail).slice(0, 200), now()),
    usedToday: (scope, kind) => sql('SELECT used FROM lobo_usage WHERE scope=? AND day=? AND kind=?').get(scope, dayOf(now()), kind)?.used || 0,
    useToday: (scope, kind) => sql('INSERT INTO lobo_usage(scope,day,kind,used) VALUES(?,?,?,1) ON CONFLICT(scope,day,kind) DO UPDATE SET used=used+1').run(scope, dayOf(now()), kind),
    // busca simples e local por palavras (FAQ + biblioteca); sem IA, sem rede
    search(chat, query, limit = 5) {
      const terms = [...new Set(words(query))];
      if (!terms.length) return [];
      const score = (hay, extra = '') => { const h = new Set(words(hay + ' ' + extra)); return terms.reduce((a, t) => a + (h.has(t) ? 2 : [...h].some(w => w.startsWith(t) || t.startsWith(w)) ? 1 : 0), 0); };
      return [
        ...this.faqs(chat).map(f => ({ kind: 'faq', id: f.id, title: f.question, body: f.answer, score: score(f.question, f.answer) + 1 })),
        ...this.docs(chat).map(d => ({ kind: 'doc', id: d.id, title: d.title, body: d.body, score: score(d.title, d.body + ' ' + d.tags) })),
      ].filter(item => item.score >= Math.min(2, terms.length * 2)).sort((a, b) => b.score - a.score).slice(0, limit);
    },
  };
}

function createCommunityCommands({ store, featureOn = () => true, now = Date.now, random = () => require('node:crypto').randomBytes(3).toString('hex').toUpperCase() } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const reply = (sock, ctx, text, mentions = []) => sock.sendMessage(ctx.jid, { text, ...(mentions.length ? { mentions } : {}) }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const argv = ctx => (ctx.args || []).map(String);
  const rest = ctx => String(ctx.argText ?? argv(ctx).join(' ')).trim();
  const afterWord = ctx => rest(ctx).replace(/^\S+\s*/, '');
  const isAdmin = ctx => (ctx.senderLevel ?? 0) >= LEVELS.GROUP_ADMIN;
  const who = jid => '@' + String(jid).split('@')[0].split(':')[0];
  const help = (sock, ctx, title, lines, mentions = []) => reply(sock, ctx, card(title, lines, { formatNumbers: false }), mentions);
  const adminOnly = (sock, ctx) => reply(sock, ctx, '❌ *Ação inválida!* _Só administradores do grupo podem fazer isso._');
  const invites = new Map(); // código → { chat, by, expires }

  // chamados já estão no grupo; a recusa é sempre a mesma mensagem curta
  async function gate(sock, ctx) {
    if (!ctx.isGroup) { await reply(sock, ctx, '👥 Isto funciona só dentro de grupos.'); return false; }
    if (!featureOn(ctx.jid, 'lobocomunidade')) { await reply(sock, ctx, `⏸️ O Lobo Comunidade está desligado neste grupo. Admin: ${pre(ctx)}lobocomunidade on`); return false; }
    return true;
  }

  async function chamado(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), chat = ctx.jid, admin = isAdmin(ctx);
    if (!args.length || ['lista', 'listar', 'todos'].includes(action)) {
      const rows = store.tickets(chat, { opener: admin ? null : ctx.sender, all: action === 'todos' });
      if (!rows.length) return help(sock, ctx, '🎫 CHAMADOS', ['Nenhum chamado em aberto.', `${command(p + 'chamado abrir preciso de ajuda com...')}`]);
      return help(sock, ctx, '🎫 CHAMADOS', [...rows.map(t => `${TICKET_STATES[t.status] || '▫️'} #${t.id} ${trunc(t.subject, 50)}${admin ? ` — ${who(t.opener)}` : ''}`), `_${p}chamado ver ID • nota ID texto • fechar ID${admin ? ' • assumir ID' : ''}_`], admin ? rows.map(t => t.opener) : []);
    }
    if (['abrir', 'novo', 'criar'].includes(action)) {
      const subject = clean(afterWord(ctx), 200);
      if (subject.length < 5) return reply(sock, ctx, `Descreva o chamado: ${command(p + 'chamado abrir texto do pedido')} (mínimo 5 letras).`);
      if (store.openCount(chat, ctx.sender) >= LIMITS.openPerUser) return reply(sock, ctx, `❌ Você já tem ${LIMITS.openPerUser} chamados abertos. Feche algum antes.`);
      if (store.count('lobo_tickets', chat) >= LIMITS.tickets) return reply(sock, ctx, '❌ O grupo atingiu o limite de chamados. Um admin precisa limpar os antigos.');
      return reply(sock, ctx, `🎫 Chamado *#${store.openTicket(chat, ctx.sender, subject)}* aberto. Os admins foram avisados pela lista (${p}chamado).`);
    }
    const t = store.ticket(chat, num(args[1]));
    if (!t) return reply(sock, ctx, '❌ Chamado não encontrado neste grupo.');
    const mine = t.opener === ctx.sender;
    if (!admin && !mine) return reply(sock, ctx, '❌ Esse chamado é de outra pessoa.');
    if (['ver', 'abrir2', 'detalhe'].includes(action)) {
      const notes = store.ticketNotes(t.id);
      return help(sock, ctx, `🎫 CHAMADO #${t.id}`, [`${TICKET_STATES[t.status] || ''} *${t.status}* • de ${who(t.opener)}`, t.subject, ...notes.map(n => `▸ ${who(n.author)}: ${trunc(n.text, 100)}`)], [t.opener, ...notes.map(n => n.author)]);
    }
    if (['nota', 'responder'].includes(action)) {
      const text = clean(args.slice(2).join(' '), 300);
      if (!text) return reply(sock, ctx, `Use ${command(p + 'chamado nota ' + t.id + ' texto')}.`);
      if (t.status === 'fechado') return reply(sock, ctx, '❌ Chamado já fechado.');
      store.noteTicket(t.id, ctx.sender, text);
      return reply(sock, ctx, `📝 Nota adicionada ao chamado *#${t.id}*.`, [t.opener]);
    }
    if (['assumir', 'andamento'].includes(action)) { if (!admin) return adminOnly(sock, ctx); store.setTicket(chat, t.id, 'andamento', ctx.sender); return reply(sock, ctx, `🟡 Chamado *#${t.id}* em andamento com ${who(ctx.sender)}.`, [ctx.sender, t.opener]); }
    if (['fechar', 'encerrar', 'resolver'].includes(action)) { store.setTicket(chat, t.id, 'fechado'); return reply(sock, ctx, `⚫ Chamado *#${t.id}* fechado.`, [t.opener]); }
    return reply(sock, ctx, `Use ${command(p + 'chamado')}, ${command(p + 'chamado abrir texto')}, ${command(p + 'chamado ver ID')}.`);
  }

  async function denunciar(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    const mentioned = ctx.msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    const reason = clean(rest(ctx).replace(/@\d{5,20}/g, ''), 300);
    if (reason.length < 5) return reply(sock, ctx, `Use ${command(pre(ctx) + 'denunciar @pessoa motivo')}. Só os admins leem, no privado deles.\n_Para sigilo total, apague sua mensagem do comando depois._`);
    if (store.count('lobo_reports', ctx.jid) >= LIMITS.reports) return reply(sock, ctx, '❌ Há denúncias demais sem tratar neste grupo. Avise um admin.');
    const id = store.addReport(ctx.jid, ctx.sender, mentioned[0] || null, reason);
    return reply(sock, ctx, `📨 Denúncia *#${id}* recebida. Só os admins podem ler. Obrigado por cuidar do grupo.`);
  }

  async function denuncias(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    if (!isAdmin(ctx)) return adminOnly(sock, ctx);
    const args = argv(ctx), action = fold(args[0]);
    if (['resolver', 'fechar', 'tratada'].includes(action)) return reply(sock, ctx, store.handleReport(ctx.jid, num(args[1]), ctx.sender) ? `✅ Denúncia *#${num(args[1])}* marcada como resolvida.` : '❌ Denúncia não encontrada ou já resolvida.');
    const rows = store.reports(ctx.jid, action === 'todas');
    if (!rows.length) return reply(sock, ctx, '📭 Nenhuma denúncia pendente.');
    // quem denunciou aparece só no PRIVADO do admin, nunca no grupo
    const body = card('🚨 DENÚNCIAS', [...rows.map(r => `#${r.id} ${r.status === 'novo' ? '🆕' : '✅'} de ${who(r.reporter)}${r.target ? ` contra ${who(r.target)}` : ''}\n  ${trunc(r.reason, 120)}`), `_${pre(ctx)}denuncias resolver ID_`], { formatNumbers: false });
    await sock.sendMessage(ctx.sender, { text: body, mentions: rows.flatMap(r => [r.reporter, r.target].filter(Boolean)) });
    return reply(sock, ctx, `📬 Enviei ${rows.length} denúncia(s) no seu privado.`);
  }

  async function faq(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), chat = ctx.jid;
    if (['add', 'novo', 'adicionar'].includes(action)) {
      if (!isAdmin(ctx)) return adminOnly(sock, ctx);
      const [question, answer] = afterWord(ctx).split('|').map(part => clean(part, 600));
      if (!question || !answer) return reply(sock, ctx, `Use ${command(p + 'faq add Pergunta | Resposta')}.`);
      if (store.count('lobo_faq', chat) >= LIMITS.faq) return reply(sock, ctx, `❌ Limite de ${LIMITS.faq} perguntas.`);
      return reply(sock, ctx, `❓ Pergunta *#${store.addFaq(chat, question, answer, ctx.sender)}* adicionada.`);
    }
    if (['apagar', 'remover', 'del'].includes(action)) { if (!isAdmin(ctx)) return adminOnly(sock, ctx); return reply(sock, ctx, store.delFaq(chat, num(args[1])) ? '🗑️ Pergunta apagada.' : '❌ Pergunta não encontrada.'); }
    if (!args.length) {
      const rows = store.faqs(chat);
      return help(sock, ctx, '❓ PERGUNTAS FREQUENTES', rows.length ? [...rows.slice(0, 20).map(f => `▸ #${f.id} ${trunc(f.question, 60)}`), `_${p}faq palavra-chave para ver a resposta_`] : ['Ainda não há perguntas.', isAdmin(ctx) ? `${command(p + 'faq add Horário? | Das 8h às 18h')}` : 'Peça a um admin para cadastrar.']);
    }
    const byId = num(args[0]) ? store.faqs(chat).find(f => f.id === num(args[0])) : null;
    const best = byId ? { kind: 'faq', ...byId, title: byId.question, body: byId.answer } : store.search(chat, rest(ctx), 1).find(item => item.kind === 'faq');
    if (!best) return reply(sock, ctx, `🔎 Não achei no FAQ. Tente outras palavras ou use ${command(p + 'biblioteca buscar ' + rest(ctx).slice(0, 30))}.`);
    store.hitFaq(chat, best.id);
    return reply(sock, ctx, `❓ *${best.title}*\n${best.body}`);
  }

  async function biblioteca(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), chat = ctx.jid;
    if (['add', 'novo', 'adicionar'].includes(action)) {
      if (!isAdmin(ctx)) return adminOnly(sock, ctx);
      const [title, body] = afterWord(ctx).split('|').map(part => clean(part, LIMITS.textMax));
      if (!title || !body) return reply(sock, ctx, `Use ${command(p + 'biblioteca add Título | texto do documento #etiqueta')}.`);
      if (store.count('lobo_docs', chat) >= LIMITS.docs) return reply(sock, ctx, `❌ Limite de ${LIMITS.docs} documentos.`);
      const tags = [...new Set([...body.matchAll(/#([\p{L}\p{N}_]{1,20})/gu)].map(m => fold(m[1])))].slice(0, 5).join(',');
      return reply(sock, ctx, `📚 Documento *#${store.addDoc(chat, title.slice(0, 80), body, tags, ctx.sender)}* guardado.`);
    }
    if (['apagar', 'remover', 'del'].includes(action)) { if (!isAdmin(ctx)) return adminOnly(sock, ctx); return reply(sock, ctx, store.delDoc(chat, num(args[1])) ? '🗑️ Documento apagado.' : '❌ Documento não encontrado.'); }
    if (['ver', 'abrir'].includes(action)) { const d = store.doc(chat, num(args[1])); return reply(sock, ctx, d ? `📚 *${d.title}*\n${d.body}` : '❌ Documento não encontrado.'); }
    if (['buscar', 'procurar'].includes(action)) {
      const found = store.search(chat, afterWord(ctx), 5);
      return reply(sock, ctx, found.length ? `📚 *Achei:*\n${found.map(f => `▸ ${f.kind === 'faq' ? '❓' : '📚'} #${f.id} ${trunc(f.title, 50)} — ${trunc(f.body, 70)}`).join('\n')}` : '📚 Nada encontrado.');
    }
    const docs = store.docs(chat);
    return help(sock, ctx, '📚 BIBLIOTECA DO GRUPO', docs.length ? [...docs.slice(0, 25).map(d => `▸ #${d.id} ${trunc(d.title, 60)}`), `_${p}biblioteca ver ID • buscar termo_`] : ['Ainda não há documentos.', isAdmin(ctx) ? `${command(p + 'biblioteca add Regras | texto')}` : 'Peça a um admin para cadastrar.']);
  }

  async function diretorio(sock, ctx) {
    if (!(await gate(sock, ctx))) return;
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), chat = ctx.jid;
    if (['eu', 'entrar', 'cadastrar', 'apresentar'].includes(action)) {
      const about = clean(afterWord(ctx).replace(/https?:\/\/\S+/g, '[link removido]'), 160);
      if (about.length < 5) return reply(sock, ctx, `Use ${command(p + 'diretorio eu Sou designer, falo inglês')}. Entra só quem escreve; saia com ${p}diretorio sair.`);
      if (store.count('lobo_dir', chat) >= LIMITS.dir && !store.cards(chat).some(c => c.user_jid === ctx.sender)) return reply(sock, ctx, '❌ O diretório do grupo está cheio.');
      store.setCard(chat, ctx.sender, about);
      return reply(sock, ctx, `📇 Seu cartão no diretório foi salvo. Sai quando quiser: ${command(p + 'diretorio sair')}.`);
    }
    if (['sair', 'remover', 'apagar'].includes(action)) return reply(sock, ctx, store.dropCard(chat, ctx.sender) ? '📇 Você saiu do diretório e seu cartão foi apagado.' : 'ℹ️ Você não estava no diretório.');
    const term = fold(['buscar', 'procurar'].includes(action) ? afterWord(ctx) : '');
    const cards = store.cards(chat).filter(c => !term || fold(c.about).includes(term)).slice(0, 15);
    return help(sock, ctx, '📇 DIRETÓRIO DO GRUPO', cards.length ? [...cards.map(c => `▸ ${who(c.user_jid)} — ${trunc(c.about, 90)}`), '_Só quem escolheu aparecer está aqui._'] : ['Ninguém no diretório ainda.', `${command(p + 'diretorio eu Sou ... e posso ajudar com ...')}`], cards.map(c => c.user_jid));
  }

  // ── rede de grupos ──
  async function rede(sock, ctx) {
    if (!ctx.isGroup) return reply(sock, ctx, '👥 A rede é entre grupos: use dentro de um grupo.');
    if (!featureOn(ctx.jid, 'loborede')) return reply(sock, ctx, `⏸️ A rede de grupos está desligada aqui. Admin: ${pre(ctx)}loborede on`);
    if (!isAdmin(ctx)) return adminOnly(sock, ctx);
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]), chat = ctx.jid;
    const nameOf = async jid => { try { return String((await sock.groupMetadata(jid)).subject || 'grupo').slice(0, 40); } catch { return 'grupo'; } };
    for (const [code, v] of invites) if (v.expires <= now()) invites.delete(code);
    if (['convidar', 'convite'].includes(action)) {
      if (store.links(chat).length >= LIMITS.links) return reply(sock, ctx, `❌ Este grupo já tem ${LIMITS.links} ligações.`);
      const code = random();
      invites.set(code, { chat, by: ctx.sender, expires: now() + LIMITS.invite });
      return reply(sock, ctx, `🔗 *Convite de rede criado.*\nUm admin do outro grupo precisa digitar lá, em até 15 min:\n${command(p + 'rede aceitar ' + code)}\n_Só liga os dois grupos depois disso. Você pode desligar quando quiser._`);
    }
    if (['aceitar', 'entrar'].includes(action)) {
      const invite = invites.get(String(args[1] || '').toUpperCase());
      if (!invite || invite.expires <= now()) return reply(sock, ctx, '❌ Código inválido ou vencido.');
      if (invite.chat === chat) return reply(sock, ctx, '❌ O convite precisa ser aceito por *outro* grupo.');
      if (store.link(chat, invite.chat)) { invites.delete(String(args[1]).toUpperCase()); return reply(sock, ctx, 'ℹ️ Os grupos já estão ligados.'); }
      if (store.links(chat).length >= LIMITS.links || store.links(invite.chat).length >= LIMITS.links) return reply(sock, ctx, `❌ Um dos grupos já tem ${LIMITS.links} ligações.`);
      invites.delete(String(args[1]).toUpperCase());
      store.connect(invite.chat, chat, invite.by, ctx.sender);
      store.audit(chat, ctx.sender, 'rede.ligar', invite.chat);
      const other = await nameOf(invite.chat);
      await sock.sendMessage(invite.chat, { text: `🔗 O grupo *${await nameOf(chat)}* aceitou a ligação de rede.` }).catch(() => {});
      return reply(sock, ctx, `🔗 *Grupos ligados:* este e *${other}*.\n_Nada é compartilhado sozinho: só ${p}rede comunicado, quando um admin pedir._`);
    }
    if (['desligar', 'sair', 'remover'].includes(action)) {
      const links = store.links(chat), target = links[(num(args[1]) || 1) - 1];
      if (!target) return reply(sock, ctx, '❌ Ligação não encontrada. Veja a lista com ' + p + 'rede.');
      store.unlink(chat, target.other); store.audit(chat, ctx.sender, 'rede.desligar', target.other);
      await sock.sendMessage(target.other, { text: `🔌 O grupo *${await nameOf(chat)}* desligou a ligação de rede.` }).catch(() => {});
      return reply(sock, ctx, '🔌 Ligação desligada.');
    }
    if (['comunicado', 'aviso'].includes(action)) {
      const message = clean(afterWord(ctx), 500);
      if (message.length < 5) return reply(sock, ctx, `Use ${command(p + 'rede comunicado texto')}.`);
      const links = store.links(chat);
      if (!links.length) return reply(sock, ctx, '❌ Este grupo não está ligado a nenhum outro.');
      if (store.usedToday(chat, 'rede.comunicado') >= LIMITS.announcements) return reply(sock, ctx, `❌ Limite de ${LIMITS.announcements} comunicados por dia para a rede.`);
      store.useToday(chat, 'rede.comunicado'); store.audit(chat, ctx.sender, 'rede.comunicado', message);
      const origin = await nameOf(chat); let sent = 0;
      for (const link of links) { try { await sock.sendMessage(link.other, { text: `📣 *Comunicado da rede — ${origin}*\n${message}\n\n_Enviado por um admin do grupo de origem. Para desligar: ${p}rede desligar_` }); sent++; } catch { /* grupo inalcançável */ } }
      return reply(sock, ctx, `📣 Comunicado enviado a ${sent} de ${links.length} grupo(s) ligado(s).`);
    }
    if (['comparar', 'comparativo'].includes(action)) {
      const rows = [chat, ...store.links(chat).map(l => l.other)];
      const lines = [];
      for (const jid of rows) lines.push(`▸ *${jid === chat ? 'Este grupo' : await nameOf(jid)}*: FAQ ${store.count('lobo_faq', jid)} • Docs ${store.count('lobo_docs', jid)} • Chamados abertos ${store.tickets(jid).length}`);
      return help(sock, ctx, '📊 REDE: COMPARATIVO', [...lines, '_Só contagens do Lobo Comunidade, entre grupos ligados. Nenhuma mensagem é lida._']);
    }
    const links = store.links(chat);
    const lines = [];
    for (const [i, link] of links.entries()) lines.push(`▸ ${i + 1}. ${await nameOf(link.other)}`);
    return help(sock, ctx, '🔗 REDE DE GRUPOS', links.length ? [...lines, `_${p}rede comunicado texto • comparar • desligar N_`] : ['Este grupo não está ligado a outros.', `${command(p + 'rede convidar')}`, '_Os dois grupos precisam concordar: um admin de cada lado._']);
  }

  return { chamado, denunciar, denuncias, faq, biblioteca, diretorio, rede };
}

let sharedStore = null;
const communityStore = () => sharedStore || (sharedStore = createCommunityStore(require('../utils/database').db));
const featureOn = (chat, id) => { try { return require('../activations/manager').manager.isEnabled(chat, id); } catch { return true; } };

function registerCommunityHub(r) {
  const c = createCommunityCommands({ store: communityStore(), featureOn });
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'comunidade', description, usage, example: usage, handler, cooldown: 1500, ...extra });
  def('chamado', 'Chamados de suporte do grupo', '!chamado abrir preciso de ajuda', c.chamado, { aliases: ['ticket', 'suporte', 'chamados'], groupOnly: true });
  def('denunciar', 'Denúncia que só os admins leem', '!denunciar @pessoa motivo', c.denunciar, { aliases: ['reportar', 'denuncia'], groupOnly: true });
  def('denuncias', 'Admins: ver e resolver denúncias (no privado)', '!denuncias [resolver ID]', c.denuncias, { aliases: ['denúncias', 'verdenuncias'], groupOnly: true, minLevel: 1 });
  def('faq', 'Perguntas frequentes do grupo', '!faq horário', c.faq, { aliases: ['perguntasfrequentes', 'duvidas'], groupOnly: true });
  def('biblioteca', 'Biblioteca de documentos do grupo', '!biblioteca buscar regras', c.biblioteca, { aliases: ['docs', 'documentos', 'wikigrupo'], groupOnly: true });
  def('diretorio', 'Diretório voluntário de membros', '!diretorio eu Sou designer', c.diretorio, { aliases: ['diretório', 'quemequem'], groupOnly: true });
  def('rede', 'Rede de grupos ligados (admins)', '!rede convidar', c.rede, { aliases: ['redegrupos', 'network'], groupOnly: true, minLevel: 1 });
}

module.exports = { LIMITS, createCommunityStore, createCommunityCommands, registerCommunityHub, communityStore, featureOn };
