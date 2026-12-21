'use strict';
// ============================================================
// 🌹ᵇᵒᵗঔৣ‌ʟᴏʙᴏ⟠̾♆̶ᚠ̴🐺̑⟟̾ — LOGGER ESTRUTURADO
// ============================================================

const path = require('path');
const fs   = require('fs');

const LOG_DIR  = path.join(__dirname, '../../logs');
fs.mkdirSync(LOG_DIR, { recursive: true });
// Disco cheio por log velho derruba atualização e banco. Na partida e a cada virada do dia saem os diários com mais de
// 7 dias e, se o conjunto passar de 20 MB, os mais antigos; o error.log grande é girado.
const { pruneLogs, rotatingLog } = require('../utils/safe-os');
try { pruneLogs(LOG_DIR); } catch { /* o log nunca impede o bot de iniciar */ }

const { logger, logCommand, logConnection, baileysLogger } = require('../utils/activity-logger').createActivityLogger({
  level: process.env.LOG_LEVEL || 'info',
  commands: () => !['false', '0'].includes(String(process.env.LOG_COMMANDS || 'true').toLowerCase()),
  prefix: () => require('./index').get('PREFIX'),
  // logs/lobo-AAAA-MM-DD.log, um por dia, girado acima de 5 MB; logs/error.log também girado acima de 5 MB.
  file: rotatingLog(LOG_DIR),
  errorFile: rotatingLog(LOG_DIR, { daily: false, base: 'error' }),
});

function logError(context, err, extra = {}) {
  logger.error({ context, error: { message: err?.message, stack: err?.stack, code: err?.code }, ...extra },
    `🐺 Erro em [${context}]`);
}

function logBattle(attacker, defender, result) {
  logger.info({ type: 'battle', attacker, defender, result },
    `⚔️ Batalha: ${attacker} vs ${defender} → ${result}`);
}

module.exports = { logger, logError, logCommand, logBattle, logConnection, baileysLogger };
