'use strict';
function inspect(message) {
  let current = message || {},
    viewOnce = false;
  for (let i = 0; i < 5; i++) {
    const wrap =
      current.ephemeralMessage ||
      current.viewOnceMessage ||
      current.viewOnceMessageV2 ||
      current.viewOnceMessageV2Extension ||
      current.documentWithCaptionMessage;
    if (!wrap?.message) break;
    if (current.viewOnceMessage || current.viewOnceMessageV2 || current.viewOnceMessageV2Extension)
      viewOnce = true;
    current = wrap.message;
  }
  const type = Object.keys(current)[0];
  const body =
    current.conversation ||
    current.extendedTextMessage?.text ||
    current.imageMessage?.caption ||
    current.videoMessage?.caption ||
    '';
  const context = current[type]?.contextInfo || {};
  return { message: current, type, body, viewOnce, mentions: context.mentionedJid || [] };
}
const LINK_SOURCE = '(?:https?:\\/\\/|www\\.|(?<![\\w@.-])(?:[a-z0-9-]+\\.)+(?:com|net|org|br|io|gg|me|ly|co|app|dev|tv|xyz|site)\\b)[^\\s]*';
const links = new RegExp(LINK_SOURCE, 'i');
const invitations = /chat\.whatsapp\.com\/[A-Za-z0-9]+/i;
// Recursos com ação configurável (apagar, advertir ou remover).
const MODE_FEATURES = Object.freeze(['antilink', 'antilinkgrupo', 'antilinkexterno', 'antipalavrao']);

/** Domínio digitado por um administrador → forma guardada ("youtube.com"), ou null se inválido. */
function domainOf(value) {
  const host = String(value || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').split(/[/?#:\s]/)[0].replace(/^www\./, '').replace(/\.+$/, '');
  return /^(?=.{3,80}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host) ? host : null;
}
/** Tira do texto os links de domínios liberados no grupo (o domínio ou um subdomínio dele). */
function stripAllowed(body, allow = []) {
  const allowed = (Array.isArray(allow) ? allow : []).map(domainOf).filter(Boolean);
  if (!allowed.length) return String(body || '');
  return String(body || '').replace(new RegExp(LINK_SOURCE, 'gi'), link => {
    const host = String(link).toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[/?#:]/)[0].replace(/[.,;!)\]]+$/, '');
    // Só libera um endereço que seja um domínio limpo: "golpe.com\.youtube.com" ou "youtube.com@golpe.com" abrem outro
    // site no navegador e continuam bloqueados.
    if (domainOf(host) !== host) return link;
    return allowed.some(domain => host === domain || host.endsWith('.' + domain)) ? ' ' : link;
  });
}

// AntiPalavrão: compara palavras inteiras depois de tirar acentos e maiúsculas e de trocar números por letras (p0rr4).
// Uma letra esticada (poooorra) conta; uma letra a mais ou a menos não (carro não vira caro). Letras soltas em
// sequência (p o r r a) também são conferidas.
const LEET = Object.freeze({ 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's' });
const words = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[0134578@$]/g, char => LEET[char]).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
function runs(word) {
  const out = [];
  for (const char of word) { const last = out[out.length - 1]; if (last && last[0] === char) last[1]++; else out.push([char, 1]); }
  return out;
}
// A letra repetida no texto vale se tem a mesma quantidade da palavra ou se foi esticada (3 ou mais).
const sameRun = (text, word) => text[0] === word[0] && (text[1] === word[1] || (text[1] >= 3 && text[1] > word[1]));
function runsMatch(text, word, inside = false) {
  for (let start = 0; start + word.length <= text.length; start++) {
    if (!inside && (start > 0 || text.length !== word.length)) return false;
    if (word.every((run, index) => sameRun(text[start + index], run))) return true;
  }
  return false;
}
function foldText(value) { return words(value).join(' '); }
function hasBadWord(body, list = []) {
  const entries = (Array.isArray(list) ? list : []).map(words).filter(entry => entry.length).map(entry => entry.map(runs));
  if (!entries.length) return false;
  const tokens = words(body), encoded = tokens.map(runs);
  const spaced = [];
  for (let index = 0; index < tokens.length;) {
    let end = index;
    while (end < tokens.length && tokens[end].length === 1) end++;
    if (end - index >= 3) spaced.push(runs(tokens.slice(index, end).join('')));
    index = Math.max(end, index + 1);
  }
  return entries.some(entry => encoded.some((_, at) => entry.every((word, offset) => encoded[at + offset] && runsMatch(encoded[at + offset], word)))
    || (entry.length === 1 && spaced.some(text => runsMatch(text, entry[0], true))));
}

function matchingFeatures(data, body, enabled, { allow = [], words = [] } = {}) {
  const matches = [];
  const add = (id, test) => {
    if (test && enabled(id)) matches.push(id);
  };
  // Links de domínios liberados pelo grupo não contam para o AntiLink geral nem para o externo.
  const visible = stripAllowed(body, allow);
  add('antilink', links.test(visible));
  add('antilinkgrupo', invitations.test(body));
  add('antilinkexterno', links.test(String(visible).replace(/(?:https?:\/\/)?chat\.whatsapp\.com\/[A-Za-z0-9]+[^\s]*/gi, '')));
  add('antipalavrao', enabled('antipalavrao') && hasBadWord(body, words));
  add('anticontato', ['contactMessage', 'contactsArrayMessage'].includes(data.type));
  add('antimarcacao', data.mentions.length > 5);
  add('antiviewonce', data.viewOnce);
  for (const [id, types] of Object.entries({
    antilocalizacao: ['locationMessage', 'liveLocationMessage'],
    antidocumento: ['documentMessage'],
    antiaudio: ['audioMessage'],
    antivideo: ['videoMessage'],
    antiimagem: ['imageMessage'],
    antisticker: ['stickerMessage'],
  }))
    add(id, types.includes(data.type));
  return matches;
}
function createMessageTracker({ now = Date.now, maxEntries = 10000 } = {}) {
  const entries = new Map();
  return (jid, sender, body) => {
    body = body ? require('node:crypto').createHash('sha256').update(String(body)).digest('hex') : '';
    const key = jid + ':' + sender,
      time = now();
    let state = entries.get(key);
    if (!state || time - state.start > 10000)
      state = { start: time, count: 0, text: '', repeated: 0 };
    state.count++;
    state.repeated = body && body === state.text ? state.repeated + 1 : 1;
    state.text = body;
    entries.delete(key);
    entries.set(key, state);
    if (entries.size > maxEntries) entries.delete(entries.keys().next().value);
    return { flood: state.count > 8, repeated: !!body && state.repeated >= 3 };
  };
}
module.exports = { inspect, matchingFeatures, createMessageTracker, MODE_FEATURES, domainOf, stripAllowed, foldText, hasBadWord };
