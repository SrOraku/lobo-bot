'use strict';
// Leitura dos diretórios "casa" e temporário do sistema sem nunca lançar erro.
//
// os.homedir() lança ERR_SYSTEM_ERROR (uv_os_homedir ENOENT) quando HOME não está definido e o usuário do processo
// não tem entrada no /etc/passwd, o que acontece em contêineres iniciados com um uid numérico (hospedagens como a
// Bronxys/Pterodactyl). Estas funções só servem para esconder caminhos em mensagens; uma mensagem de falha nunca
// pode virar outra falha por causa disso (foi o que escondeu o motivo dos "testes críticos" reprovados).
const os = require('node:os');

function safe(read) {
  try { const value = read(); return typeof value === 'string' ? value : ''; } catch { return ''; }
}

const homeDir = () => safe(() => os.homedir());
const tempDir = () => safe(() => os.tmpdir());

// Pares [caminho, substituto] que valem a pena esconder: vazios e "/" são ignorados (trocar "/" estragaria o texto inteiro).
function privatePaths(root) {
  return [[root, '<raiz>'], [homeDir(), '~'], [tempDir(), '<tmp>']].filter(([from]) => typeof from === 'string' && from.length > 1);
}

module.exports = { homeDir, tempDir, privatePaths };
