'use strict';

// Comparação de respostas digitadas: sem acento, sem caixa, sem espaços nem pontuação.
const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const same = (input, answers) => { const wanted = fold(input); return Boolean(wanted) && answers.some(answer => fold(answer) === wanted); };

module.exports = { fold, same };
