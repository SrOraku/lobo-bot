'use strict';
// Erro com status HTTP e código estável para a interface; a mensagem já é texto para o dono (sem detalhes internos).
class PanelError extends Error {
  constructor(status, code, message) { super(message); this.name = 'PanelError'; this.status = status; this.code = code; }
}
module.exports = { PanelError };
