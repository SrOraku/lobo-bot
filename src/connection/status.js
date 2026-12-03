'use strict';
let latest;
module.exports = {
  record(code) {
    latest = `${new Date().toISOString()} • ${String(code || 'CONEXAO_ENCERRADA').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`;
  },
  last: () => latest,
};
