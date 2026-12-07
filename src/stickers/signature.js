'use strict';

// Pure helpers for the text printed on stickers (pack name and author).
// Values that come from people (group subject, push name) are cleaned before
// they are inserted; the template itself is trusted text typed by an admin.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/gu;
// Bidi overrides/marks can fake what a name says; they are never needed in a name.
const BIDI = /[‎‏؜‪-‮⁦-⁩]/gu;
const TOKEN = /#(nomegp|nomedele|nomebot|dono|data)#|\{(nome|grupo|bot|dono|data)\}/giu;
const KEYS = Object.freeze({ nomegp: 'grupo', nomedele: 'nome', nomebot: 'bot' });
const VALUE_LIMITS = Object.freeze({ grupo: 40, nome: 30, bot: 40, dono: 40, data: 10 });
const MAX_LINES = 4;
const TEMPLATE_LIMIT = 200;

const DEFAULT_AUTO_PACK = '#nomegp#\nsolicitado por #nomedele#';
const DEFAULT_AUTO_AUTHOR = 'by: #dono#';
const PLACEHOLDERS = Object.freeze([
  ['#nomegp#', 'nome do grupo onde a figurinha foi feita'],
  ['#nomedele#', 'nome de quem pediu a figurinha'],
  ['#nomebot#', 'nome do bot'],
  ['#dono#', 'nome do desenvolvedor'],
  ['#data#', 'data de hoje'],
]);

function plain(value, limit) {
  const text = String(value ?? '').replace(CONTROL, ' ').replace(BIDI, '').replace(/\s+/gu, ' ').trim();
  return Array.from(text).slice(0, limit).join('').trim();
}

// "\n" typed as two characters becomes a line break, because chat messages
// reach commands already split into words.
function renderSignature(template, values = {}) {
  const text = String(template ?? '').replace(/\\n/gu, '\n');
  const filled = text.replace(TOKEN, (_, hash, brace) => {
    const name = String(hash ?? brace).toLowerCase(), key = KEYS[name] ?? name;
    return plain(values[key], VALUE_LIMITS[key]);
  });
  return filled.split(/\r?\n/u).map(line => line.replace(CONTROL, '').replace(/[ \t\u00a0]+/gu, ' ').trim())
    .filter(Boolean).slice(0, MAX_LINES).join('\n');
}

function validateTemplate(value) {
  const text = String(value ?? '').replace(/\r\n?/gu, '\n').replace(/\\n/gu, '\n').replace(CONTROL, '').trim();
  if (!text) throw Object.assign(Error('Informe o texto do modelo.'), { code: 'STICKER_TEMPLATE' });
  if (Array.from(text).length > TEMPLATE_LIMIT) throw Object.assign(Error(`O modelo pode ter no máximo ${TEMPLATE_LIMIT} caracteres.`), { code: 'STICKER_TEMPLATE' });
  const sample = renderSignature(text, { grupo: 'Grupo', nome: 'Nome', bot: 'Bot', dono: 'Dono', data: '01/01/2026' });
  if (!sample) throw Object.assign(Error('O modelo ficaria vazio na figurinha.'), { code: 'STICKER_TEMPLATE' });
  return text;
}

// "AUTOR|NOME" as typed after !roubar. One part alone is the author.
function parseSignature(text) {
  const value = String(text ?? '').trim();
  if (!value) return null;
  const cut = value.indexOf('|');
  if (cut < 0) return { author: value, name: undefined };
  return { author: value.slice(0, cut).trim() || undefined, name: value.slice(cut + 1).trim() || undefined };
}

module.exports = {
  CONTROL, DEFAULT_AUTO_PACK, DEFAULT_AUTO_AUTHOR, PLACEHOLDERS, TEMPLATE_LIMIT,
  plain, renderSignature, validateTemplate, parseSignature,
};
