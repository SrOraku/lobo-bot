'use strict';
// Ecossistema universal (Lobo Personal, Study, Community, Business, Network, Intelligence, Workflow, Alert). Só tabelas novas.
//  • Pessoais (lobo_notes … lobo_prefs): chave = a pessoa (owner), nunca o grupo. Privadas: só aparecem no privado de quem as criou.
//  • De grupo (lobo_tickets … lobo_alert_log): chave = chat_jid. Um grupo nunca lê as linhas de outro.
//  • lobo_net_links: ligação entre dois grupos; só vale depois de um admin de cada lado aceitar.
// Dinheiro aqui é sempre em centavos de uma conta REAL escolhida pela pessoa; não toca na WoK Coin nem em pagamento algum.
module.exports = {
  version: 42,
  name: 'ecossistema',
  up: `
    CREATE TABLE IF NOT EXISTS lobo_notes(
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, text TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '',
      pinned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_notes_owner ON lobo_notes(owner, id);
    CREATE TABLE IF NOT EXISTS lobo_todos(
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, text TEXT NOT NULL, due_day TEXT,
      done INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_todos_owner ON lobo_todos(owner, done, id);
    CREATE TABLE IF NOT EXISTS lobo_habits(
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL,
      UNIQUE(owner, name)
    );
    CREATE TABLE IF NOT EXISTS lobo_habit_log(
      habit_id INTEGER NOT NULL REFERENCES lobo_habits(id) ON DELETE CASCADE, day TEXT NOT NULL, PRIMARY KEY(habit_id, day)
    );
    CREATE TABLE IF NOT EXISTS lobo_goals(
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, text TEXT NOT NULL, target REAL NOT NULL DEFAULT 100,
      progress REAL NOT NULL DEFAULT 0, unit TEXT NOT NULL DEFAULT '%', created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_goals_owner ON lobo_goals(owner, id);
    CREATE TABLE IF NOT EXISTS lobo_finance(
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('in','out')),
      cents INTEGER NOT NULL CHECK(cents > 0), category TEXT NOT NULL DEFAULT 'geral', note TEXT NOT NULL DEFAULT '',
      day TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_finance_owner ON lobo_finance(owner, day);
    CREATE TABLE IF NOT EXISTS lobo_cards(
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, deck TEXT NOT NULL, front TEXT NOT NULL, back TEXT NOT NULL,
      box INTEGER NOT NULL DEFAULT 0, due_day TEXT NOT NULL, reviews INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_cards_due ON lobo_cards(owner, deck, due_day);
    CREATE TABLE IF NOT EXISTS lobo_memory(
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_memory_owner ON lobo_memory(owner, id);
    CREATE TABLE IF NOT EXISTS lobo_prefs(
      owner TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(owner, key)
    );

    CREATE TABLE IF NOT EXISTS lobo_tickets(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, opener TEXT NOT NULL, subject TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'aberto', assignee TEXT, created_at INTEGER NOT NULL, closed_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS lobo_tickets_chat ON lobo_tickets(chat_jid, status, id);
    CREATE TABLE IF NOT EXISTS lobo_ticket_notes(
      id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER NOT NULL REFERENCES lobo_tickets(id) ON DELETE CASCADE,
      author TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS lobo_reports(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, reporter TEXT NOT NULL, target TEXT, reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'novo', created_at INTEGER NOT NULL, handled_by TEXT
    );
    CREATE INDEX IF NOT EXISTS lobo_reports_chat ON lobo_reports(chat_jid, status, id);
    CREATE TABLE IF NOT EXISTS lobo_faq(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL,
      created_by TEXT, hits INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_faq_chat ON lobo_faq(chat_jid, id);
    CREATE TABLE IF NOT EXISTS lobo_docs(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '', created_by TEXT, created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_docs_chat ON lobo_docs(chat_jid, id);
    CREATE TABLE IF NOT EXISTS lobo_dir(
      chat_jid TEXT NOT NULL, user_jid TEXT NOT NULL, about TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY(chat_jid, user_jid)
    );
    CREATE TABLE IF NOT EXISTS lobo_catalog(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, name TEXT NOT NULL, cents INTEGER NOT NULL CHECK(cents >= 0),
      stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0), active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL,
      UNIQUE(chat_jid, name)
    );
    CREATE TABLE IF NOT EXISTS lobo_orders(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, buyer TEXT NOT NULL, items TEXT NOT NULL, cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'novo', note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_orders_chat ON lobo_orders(chat_jid, status, id);
    CREATE TABLE IF NOT EXISTS lobo_queue(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, user_jid TEXT NOT NULL, topic TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'espera', created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_queue_chat ON lobo_queue(chat_jid, status, id);
    CREATE TABLE IF NOT EXISTS lobo_net_links(
      chat_a TEXT NOT NULL, chat_b TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pendente', requested_by TEXT NOT NULL,
      approved_by TEXT, created_at INTEGER NOT NULL, PRIMARY KEY(chat_a, chat_b)
    );
    CREATE TABLE IF NOT EXISTS lobo_persona(
      chat_jid TEXT PRIMARY KEY, name TEXT NOT NULL, style TEXT NOT NULL, updated_by TEXT, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS lobo_workflows(
      id INTEGER PRIMARY KEY AUTOINCREMENT, chat_jid TEXT NOT NULL, name TEXT NOT NULL, trigger_kind TEXT NOT NULL, trigger_arg TEXT NOT NULL,
      action_kind TEXT NOT NULL, action_arg TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, created_by TEXT,
      runs INTEGER NOT NULL DEFAULT 0, last_run INTEGER, created_at INTEGER NOT NULL, UNIQUE(chat_jid, name)
    );
    CREATE TABLE IF NOT EXISTS lobo_alert_log(
      scope TEXT NOT NULL, key TEXT NOT NULL, digest TEXT NOT NULL, last_at INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY(scope, key)
    );
    CREATE TABLE IF NOT EXISTS lobo_usage(
      scope TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(scope, day, kind)
    );
    CREATE TABLE IF NOT EXISTS lobo_audit(
      id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '',
      at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS lobo_audit_scope ON lobo_audit(scope, id);
  `,
};
