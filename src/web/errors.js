'use strict';
// Erro com status HTTP e código estável para a interface; a mensagem já é texto para o dono (sem detalhes internos).
class PanelError extends Error {
  constructor(status, code, message) { super(message); this.name = 'PanelError'; this.status = status; this.code = code; }
}
// Texto seguro para o dono: mensagens de validação passam; falha interna (banco, bug) vira erro genérico (null).
function userMessage(error) {
  if (error instanceof PanelError) return error.message;
  if (!(error instanceof Error) || error instanceof TypeError || error instanceof ReferenceError || error instanceof RangeError) return null;
  if (String(error.code || '').startsWith('SQLITE') || /SQLITE|database|JSON|Configuração de ativação/i.test(error.message)) return null;
  return error.message;
}

module.exports = { PanelError, userMessage };
