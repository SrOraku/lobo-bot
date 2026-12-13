'use strict';
// 🧰 Fase E do LOBO-BOT Evolution: ferramentas úteis (seção 10).
//
// Tudo roda localmente e sem custo, menos o !clima, que usa a Open-Meteo (gratuita, sem chave, com cache e limite diário).
//  • !calcular: interpretador próprio de expressões (nunca usa eval);
//  • !converter: comprimento, massa, temperatura, volume, tempo, velocidade, área e dados;
//  • !qrcode: imagem gerada no servidor com o codificador que já vem no bot (qrcode-terminal) e o sharp;
//  • !equipes: sorteio justo (crypto) de times;  • !cronometro: em memória, por pessoa e grupo;
//  • !timer: atalho para o !lembrete, que já é o agendador central (não cria um segundo sistema);
//  • !lista/!checklist: listas do grupo no banco (migração 38);  • !calendario: mês com as datas comemorativas da Fase B.
// Não entram nesta fase: ler QR de imagem (precisaria de biblioteca nova) e tradução/OCR/resumo (têm custo; ficam para a Fase H).
const { randomInt } = require('node:crypto');

const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const TIME_ZONE = 'America/Sao_Paulo';
const fmt = (n, digits = 10) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: digits });

// ── calculadora ──
function calculate(input) {
  let s = String(input || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!s) throw Error('Escreva uma conta.');
  if (s.length > 200) throw Error('Conta longa demais (até 200 caracteres).');
  s = s.replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/\*\*/g, '^').replace(/√/g, 'raiz');
  // "1.234,56" → 1234.56; "2,5" → 2.5
  s = s.replace(/\d{1,3}(?:\.\d{3})+,\d+/g, m => m.replace(/\./g, '').replace(',', '.')).replace(/(\d),(\d)/g, '$1.$2');
  // "15% de 200" → (15/100*200)
  s = s.replace(/(\d+(?:\.\d+)?)\s*%\s*(?:de|of)\s*/g, '($1/100)*');
  const tokens = s.match(/\d+(?:\.\d+)?|[a-z]+|[-+*/^()%]|\S/g) || [];
  let i = 0;
  const peek = () => tokens[i], next = () => tokens[i++];
  const FUNCS = { raiz: Math.sqrt, sqrt: Math.sqrt, abs: Math.abs, arredondar: Math.round, round: Math.round, log: Math.log10, ln: Math.log,
    sen: x => Math.sin(x * Math.PI / 180), sin: x => Math.sin(x * Math.PI / 180), cos: x => Math.cos(x * Math.PI / 180), tan: x => Math.tan(x * Math.PI / 180) };
  const CONSTS = { pi: Math.PI, e: Math.E };
  function primary() {
    const t = next();
    if (t === undefined) throw Error('A conta terminou no meio.');
    if (/^\d/.test(t)) return Number(t);
    if (t === '(') { const v = expr(); if (next() !== ')') throw Error('Falta fechar um parêntese.'); return v; }
    if (Object.hasOwn(FUNCS, t)) {
      if (peek() === '(') { next(); const v = expr(); if (next() !== ')') throw Error('Falta fechar um parêntese.'); return FUNCS[t](v); }
      return FUNCS[t](unary());
    }
    if (Object.hasOwn(CONSTS, t)) return CONSTS[t];
    throw Error(`Não entendi "${t}".`);
  }
  function postfix() { let v = primary(); while (peek() === '%') { next(); v /= 100; } return v; }
  function power() { const base = postfix(); if (peek() === '^') { next(); return base ** unary(); } return base; }
  function unary() { if (peek() === '-') { next(); return -unary(); } if (peek() === '+') { next(); return unary(); } return power(); }
  function term() {
    let v = unary();
    for (;;) {
      if (peek() === '*') { next(); v *= unary(); }
      else if (peek() === '/') { next(); const d = unary(); if (d === 0) throw Error('Divisão por zero.'); v /= d; }
      else if (peek() === 'mod') { next(); v %= unary(); }
      else return v;
    }
  }
  function expr() { let v = term(); while (peek() === '+' || peek() === '-') v = next() === '+' ? v + term() : v - term(); return v; }
  const value = expr();
  if (i < tokens.length) throw Error(`Não entendi "${tokens[i]}".`);
  if (!Number.isFinite(value)) throw Error('O resultado não é um número finito.');
  return Math.abs(value) < 1e-12 ? 0 : Number(value.toPrecision(12));
}

// ── conversor ──
const UNITS = {};
const unit = (kind, factor, ...names) => { for (const name of names) UNITS[name] = { kind, factor, label: names[0] }; };
unit('comprimento', 0.001, 'mm', 'milimetro', 'milimetros'); unit('comprimento', 0.01, 'cm', 'centimetro', 'centimetros'); unit('comprimento', 1, 'm', 'metro', 'metros');
unit('comprimento', 1000, 'km', 'quilometro', 'quilometros'); unit('comprimento', 0.0254, 'pol', 'in', 'polegada', 'polegadas'); unit('comprimento', 0.3048, 'pe', 'ft', 'pes', 'pé', 'pés');
unit('comprimento', 0.9144, 'jarda', 'yd', 'jardas'); unit('comprimento', 1609.344, 'milha', 'mi', 'milhas');
unit('massa', 0.001, 'mg', 'miligrama', 'miligramas'); unit('massa', 1, 'g', 'grama', 'gramas'); unit('massa', 1000, 'kg', 'quilo', 'quilos', 'quilograma', 'quilogramas');
unit('massa', 1e6, 't', 'tonelada', 'toneladas'); unit('massa', 453.59237, 'lb', 'libra', 'libras'); unit('massa', 28.349523125, 'oz', 'onca', 'oncas');
unit('volume', 0.001, 'ml', 'mililitro', 'mililitros'); unit('volume', 1, 'l', 'litro', 'litros'); unit('volume', 1000, 'm3', 'metrocubico');
unit('volume', 3.785411784, 'gal', 'galao', 'galoes'); unit('volume', 0.24, 'xicara', 'xicaras'); unit('volume', 0.015, 'colher', 'colheres', 'colherdesopa');
unit('tempo', 1, 's', 'seg', 'segundo', 'segundos'); unit('tempo', 60, 'min', 'minuto', 'minutos'); unit('tempo', 3600, 'h', 'hora', 'horas');
unit('tempo', 86400, 'dia', 'dias', 'd'); unit('tempo', 604800, 'semana', 'semanas'); unit('tempo', 31557600, 'ano', 'anos');
unit('velocidade', 1 / 3.6, 'km/h', 'kmh', 'kph'); unit('velocidade', 1, 'm/s', 'ms'); unit('velocidade', 0.44704, 'mph'); unit('velocidade', 0.514444, 'nó', 'no', 'nos', 'kn');
unit('área', 1, 'm2', 'metroquadrado'); unit('área', 1e4, 'ha', 'hectare', 'hectares'); unit('área', 1e6, 'km2'); unit('área', 24200, 'alqueire', 'alqueires');
unit('dados', 1, 'b', 'byte', 'bytes'); unit('dados', 1024, 'kb'); unit('dados', 1024 ** 2, 'mb'); unit('dados', 1024 ** 3, 'gb'); unit('dados', 1024 ** 4, 'tb');
const TEMPS = { c: 'c', celsius: 'c', '°c': 'c', f: 'f', fahrenheit: 'f', '°f': 'f', k: 'k', kelvin: 'k' };
function convert(value, from, to) {
  const a = fold(from).replace(/²/g, '2').replace(/³/g, '3'), b = fold(to).replace(/²/g, '2').replace(/³/g, '3');
  if (!Number.isFinite(value)) throw Error('Informe um número.');
  if (TEMPS[a] && TEMPS[b]) {
    const c = { c: value, f: (value - 32) * 5 / 9, k: value - 273.15 }[TEMPS[a]];
    if (c < -273.15) throw Error('Abaixo do zero absoluto.');
    return { value: { c, f: c * 9 / 5 + 32, k: c + 273.15 }[TEMPS[b]], kind: 'temperatura', from: '°' + TEMPS[a].toUpperCase(), to: '°' + TEMPS[b].toUpperCase() };
  }
  const x = UNITS[a], y = UNITS[b];
  if (!x || !y) throw Error(`Unidade desconhecida: ${!x ? from : to}.`);
  if (x.kind !== y.kind) throw Error(`Não dá para converter ${x.kind} em ${y.kind}.`);
  return { value: value * x.factor / y.factor, kind: x.kind, from: x.label, to: y.label };
}

// ── QR code ──
function qrMatrix(text) {
  const QRCode = require('qrcode-terminal/vendor/QRCode'), Level = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');
  const qr = new QRCode(-1, Level.M);
  qr.addData(Buffer.from(String(text), 'utf8').toString('latin1')); // bytes UTF-8, que os leitores reconhecem
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}
async function qrImage(text, size = 600) {
  const matrix = qrMatrix(text), n = matrix.length, margin = 4, total = n + margin * 2;
  let rects = '';
  matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) rects += `<rect x="${c + margin}" y="${r + margin}" width="1" height="1"/>`; }));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
  return require('sharp')(Buffer.from(svg)).png().toBuffer();
}

// ── equipes ──
function shuffle(list, random = randomInt) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = random(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
function splitTeams(people, count, random) {
  const teams = Array.from({ length: count }, () => []);
  shuffle(people, random).forEach((person, i) => teams[i % count].push(person));
  return teams;
}

// ── calendário ──
function calendarMonth(year, month, today = null) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay(), days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = [...Array(first).fill('   '), ...Array.from({ length: days }, (_, i) => (today === i + 1 ? '*' : ' ') + String(i + 1).padStart(2, ' '))];
  const rows = ['Dom Seg Ter Qua Qui Sex Sáb'];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7).map(c => c.padStart(3, ' ')).join(' '));
  return rows;
}
const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTH_LABELS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const brtNow = ms => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms).filter(x => x.type !== 'literal').map(x => [x.type, Number(x.value)])); return p; };

// ── clima (Open-Meteo, gratuita e sem chave) ──
const WEATHER = { 0: ['☀️', 'céu limpo'], 1: ['🌤️', 'poucas nuvens'], 2: ['⛅', 'parcialmente nublado'], 3: ['☁️', 'nublado'], 45: ['🌫️', 'neblina'], 48: ['🌫️', 'neblina com geada'],
  51: ['🌦️', 'garoa fraca'], 53: ['🌦️', 'garoa'], 55: ['🌧️', 'garoa forte'], 56: ['🌧️', 'garoa congelante'], 57: ['🌧️', 'garoa congelante'], 61: ['🌦️', 'chuva fraca'], 63: ['🌧️', 'chuva'], 65: ['🌧️', 'chuva forte'],
  66: ['🌧️', 'chuva congelante'], 67: ['🌧️', 'chuva congelante'], 71: ['🌨️', 'neve fraca'], 73: ['🌨️', 'neve'], 75: ['❄️', 'neve forte'], 77: ['🌨️', 'grãos de neve'],
  80: ['🌦️', 'pancadas de chuva'], 81: ['🌧️', 'pancadas de chuva'], 82: ['⛈️', 'pancadas fortes'], 85: ['🌨️', 'pancadas de neve'], 86: ['🌨️', 'pancadas de neve'], 95: ['⛈️', 'trovoadas'], 96: ['⛈️', 'trovoadas com granizo'], 99: ['⛈️', 'trovoadas com granizo'] };
function createWeather({ fetch: request = (...a) => globalThis.fetch(...a), now = Date.now, ttl = 15 * 60_000, dailyLimit = 60 } = {}) {
  const cache = new Map(), usage = new Map();
  async function json(url) {
    const res = await request(url, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'lobo-bot' } });
    if (!res.ok) throw Object.assign(Error('Serviço de clima indisponível agora.'), { code: 'WEATHER_HTTP_' + res.status });
    return res.json();
  }
  return {
    async lookup(city, chat = 'pv') {
      const key = fold(city);
      const hit = cache.get(key);
      if (hit && hit.at > now() - ttl) return { ...hit.data, cached: true };
      const day = new Date(now()).toISOString().slice(0, 10), used = usage.get(chat + day) || 0;
      if (used >= dailyLimit) throw Object.assign(Error(`Limite de ${dailyLimit} consultas de clima por dia neste chat. Tente amanhã.`), { code: 'WEATHER_LIMIT' });
      usage.set(chat + day, used + 1);
      if (usage.size > 1000) usage.delete(usage.keys().next().value);
      const geo = await json(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=pt&format=json`);
      const places = geo.results || [];
      const place = places.find(p => p.country_code === 'BR' && fold(p.name) === key) || places.find(p => fold(p.name) === key) || places[0];
      if (!place) throw Object.assign(Error('Cidade não encontrada. Confira o nome.'), { code: 'WEATHER_NOT_FOUND' });
      const f = await json(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`);
      const data = { place: [place.name, place.admin1, place.country].filter(Boolean).join(', '), current: f.current, daily: f.daily };
      cache.set(key, { at: now(), data });
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      return data;
    },
  };
}

// ── listas ──
function createListStore(db, { now = Date.now } = {}) {
  const raw = db?.[Symbol.for('lobo.rawDatabase')] || db;
  const sql = text => raw.prepare(text);
  const list = (chat, name) => sql('SELECT * FROM tool_lists WHERE chat_jid=? AND name=?').get(chat, name) || null;
  return {
    list,
    lists: chat => sql('SELECT l.name, l.created_by, (SELECT count(*) FROM tool_list_items i WHERE i.list_id=l.id) AS total, (SELECT count(*) FROM tool_list_items i WHERE i.list_id=l.id AND i.done=1) AS done FROM tool_lists l WHERE l.chat_jid=? ORDER BY l.name').all(chat),
    create: (chat, name, by) => { sql('INSERT OR IGNORE INTO tool_lists(chat_jid,name,created_by,created_at) VALUES(?,?,?,?)').run(chat, name, by || null, now()); return list(chat, name); },
    items: id => sql('SELECT id,text,done FROM tool_list_items WHERE list_id=? ORDER BY id').all(id),
    add: (id, text, by) => sql('INSERT INTO tool_list_items(list_id,text,added_by,at) VALUES(?,?,?,?)').run(id, text, by || null, now()),
    mark: (itemId, done) => sql('UPDATE tool_list_items SET done=? WHERE id=?').run(done ? 1 : 0, itemId).changes > 0,
    remove: itemId => sql('DELETE FROM tool_list_items WHERE id=?').run(itemId).changes > 0,
    clearDone: id => sql('DELETE FROM tool_list_items WHERE list_id=? AND done=1').run(id).changes,
    drop: id => raw.transaction(() => { sql('DELETE FROM tool_list_items WHERE list_id=?').run(id); sql('DELETE FROM tool_lists WHERE id=?').run(id); })(),
  };
}
const LIMITS = { lists: 15, items: 50, text: 200, name: 20 };

// ── comandos ──
function createToolCommands({ lists, weather, now = Date.now, execute = (...a) => require('../core/commandRegistry').execute(...a), random = randomInt,
  attendance = () => require('../persona/comunidade').organizationStore() } = {}) {
  const { card, command } = require('../ui/text');
  const { LEVELS } = require('../middlewares/permissions');
  const reply = (sock, ctx, text, extra = {}) => sock.sendMessage(ctx.jid, { text, ...extra }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const argText = ctx => String(ctx.argText ?? (ctx.args || []).join(' ')).trim();
  const timers = new Map();

  async function calcular(sock, ctx) {
    const input = argText(ctx);
    if (!input) return reply(sock, ctx, card('🧮 CALCULADORA', [`${command(pre(ctx) + 'calcular (2+3)*4')}`, `${command(pre(ctx) + 'calcular 15% de 230')}`, `${command(pre(ctx) + 'calcular raiz(144) + 2^10')}`,
      '_Operações: + − × ÷ ^ %, parênteses, mod, raiz, abs, arredondar, log, ln, sen/cos/tan (graus), pi e e._'], { formatNumbers: false }));
    try { return reply(sock, ctx, `🧮 *${input.slice(0, 120)}*\n= *${fmt(calculate(input))}*`); }
    catch (error) { return reply(sock, ctx, `❌ ${error.message}`); }
  }

  async function converter(sock, ctx) {
    const m = /^(-?[\d.,]+)\s*([^\s]+)\s+(?:(?:em|para|pra|->|→|to)\s+)?([^\s]+)$/i.exec(argText(ctx));
    if (!m) return reply(sock, ctx, card('📐 CONVERSOR', [`${command(pre(ctx) + 'converter 10 km milhas')}`, `${command(pre(ctx) + 'converter 30 c f')}`, `${command(pre(ctx) + 'converter 2,5 kg em lb')}`,
      '_Comprimento, massa, temperatura, volume, tempo, velocidade, área e dados. Para moedas, use !moedas._'], { formatNumbers: false }));
    try {
      const value = Number(m[1].replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
      const out = convert(value, m[2], m[3]);
      return reply(sock, ctx, `📐 *${fmt(value)} ${out.from}* = *${fmt(out.value, 6)} ${out.to}*\n_${out.kind}_`);
    } catch (error) { return reply(sock, ctx, `❌ ${error.message}`); }
  }

  async function qrcode(sock, ctx) {
    const text = argText(ctx);
    if (!text) return reply(sock, ctx, `🔳 Use ${command(pre(ctx) + 'qrcode texto ou link')} (até 500 caracteres).`);
    if (text.length > 500) return reply(sock, ctx, '❌ Texto longo demais para um QR legível (até 500 caracteres).');
    try { return sock.sendMessage(ctx.jid, { image: await qrImage(text), caption: `🔳 *QR code pronto.*\n_${text.length > 80 ? text.slice(0, 80) + '…' : text}_` }, { quoted: ctx.msg }); }
    catch { return reply(sock, ctx, '❌ Não consegui gerar o QR code agora.'); }
  }

  async function equipes(sock, ctx) {
    let args = ctx.args || [], fromEvent = null;
    // Fase F (!organizarequipes): "evento N [times]" sorteia entre quem confirmou presença no evento N deste grupo.
    if (fold(args[0]) === 'evento') {
      const id = Number(String(args[1] || '').replace(/^#/, ''));
      let event = null;
      try { event = Number.isSafeInteger(id) && id > 0 ? attendance().event(ctx.jid, id) : null; } catch { /* sem eventos */ }
      if (!event) return reply(sock, ctx, `❌ Não achei esse evento neste grupo. Veja os números com ${command(pre(ctx) + 'evento')}.`);
      fromEvent = attendance().attendees(ctx.jid, id).map(jid => ({ jid }));
      args = [args[2] || '2'];
    }
    const count = Number.parseInt(args[0], 10);
    if (!Number.isInteger(count) || count < 2 || count > 20)
      return reply(sock, ctx, card('👥 SORTEAR EQUIPES', [`${command(pre(ctx) + 'equipes 2 Ana, Bia, Caio, Duda')}`, `${command(pre(ctx) + 'equipes 3 @fulano @ciclano @beltrano')}`, `${command(pre(ctx) + 'equipes 4')} _(sorteia o grupo todo)_`, `${command(pre(ctx) + 'organizarequipes evento 3 2')} _(entre os confirmados do evento 3)_`,
        '_De 2 a 20 equipes. O sorteio usa números aleatórios seguros._'], { formatNumbers: false }));
    const mentioned = ctx.msg?.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    let people = fromEvent || mentioned.map(jid => ({ jid }));
    if (!people.length && !fromEvent) people = argText(ctx).replace(/^\s*\d+\s*/, '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).slice(0, 200).map(name => ({ name: name.slice(0, 40) }));
    if (!people.length && !fromEvent && ctx.isGroup) {
      try {
        const bot = String(sock.user?.id || '').split(':')[0].split('@')[0];
        people = (await sock.groupMetadata(ctx.jid)).participants.map(p => p.id).filter(id => id.split('@')[0] !== bot).slice(0, 256).map(jid => ({ jid }));
      } catch { /* sem metadados */ }
    }
    if (people.length < count) return reply(sock, ctx, `❌ Preciso de pelo menos ${count} pessoas para ${count} equipes${fromEvent ? ` (o evento tem ${fromEvent.length} confirmada(s))` : ''}.`);
    const teams = splitTeams(people, count, random);
    const show = p => (p.jid ? '@' + p.jid.split('@')[0] : p.name);
    const icons = ['🔴', '🔵', '🟢', '🟡', '🟣', '🟠', '⚪', '⚫', '🟤'];
    return reply(sock, ctx, card('👥 EQUIPES SORTEADAS', teams.map((team, i) => `${icons[i % icons.length]} *Equipe ${i + 1}* (${team.length})\n${team.map(p => '   ▸ ' + show(p)).join('\n')}`),
      { tip: `_${people.length} pessoa(s) em ${count} equipes._`, formatNumbers: false }), { mentions: people.filter(p => p.jid).map(p => p.jid) });
  }

  async function cronometro(sock, ctx) {
    const key = ctx.jid + '|' + ctx.sender, action = fold((ctx.args || [])[0]), started = timers.get(key);
    for (const [k, at] of timers) if (at < now() - 86_400_000) timers.delete(k); // nada fica preso na memória
    const elapsed = ms => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':') + ',' + String(Math.floor(ms % 1000 / 100)); };
    if (['parar', 'stop', 'fim', 'zerar'].includes(action)) {
      if (!started) return reply(sock, ctx, `⏱️ Nenhum cronômetro seu rodando. Use ${command(pre(ctx) + 'cronometro iniciar')}.`);
      timers.delete(key);
      return reply(sock, ctx, `⏱️ *Cronômetro parado:* \`${elapsed(now() - started)}\``);
    }
    if (['iniciar', 'start', 'comecar', 'reiniciar'].includes(action) || !started) {
      timers.set(key, now());
      return reply(sock, ctx, `⏱️ *Cronômetro iniciado.*\n_Veja com ${pre(ctx)}cronometro e pare com ${pre(ctx)}cronometro parar._`);
    }
    return reply(sock, ctx, `⏱️ *Rodando:* \`${elapsed(now() - started)}\`\n_${pre(ctx)}cronometro parar encerra._`);
  }

  // !timer usa o !lembrete (agendador central, sobrevive a reinícios); aqui só se monta o aviso.
  async function timer(sock, ctx) {
    const input = argText(ctx), m = /^((?:\d+\s*(?:d|h|m|min)\s*)+)(.*)$/i.exec(input);
    if (!m) return reply(sock, ctx, `⏲️ Use ${command(pre(ctx) + 'timer 10m')} ou ${command(pre(ctx) + 'timer 1h30m tirar o bolo')}.\n_m = minutos, h = horas, d = dias._`);
    const duration = m[1].replace(/\s+/g, '').replace(/min/gi, 'm'), label = m[2].trim();
    const text = `⏲️ Tempo esgotado (${duration})!${label ? ' ' + label : ''}`;
    return execute('lembrete', sock, { ...ctx, command: 'lembrete', args: [duration, ...text.split(' ')], argText: `${duration} ${text}` });
  }

  async function lista(sock, ctx) {
    const args = ctx.args || [], p = pre(ctx), store = lists();
    const usage = [`${command(p + 'lista compras add pão')}`, `${command(p + 'lista compras')} _(ver)_`, `${command(p + 'lista compras feito 1')} • ${command(p + 'lista compras desfazer 1')}`,
      `${command(p + 'lista compras remover 2')} • ${command(p + 'lista compras limpar')} _(tira os feitos)_`, `${command(p + 'lista compras apagar')} _(quem criou ou admin)_`];
    if (!args.length) {
      const all = store.lists(ctx.jid);
      return reply(sock, ctx, card('📋 LISTAS DO GRUPO', [...(all.length ? all.map(l => `▸ *${l.name}* — ${l.done}/${l.total} feitos`) : ['_Nenhuma lista ainda._']), '╠ ✦ *COMO USAR*', ...usage], { formatNumbers: false }));
    }
    const name = fold(args[0]).replace(/[^a-z0-9_-]/g, '').slice(0, LIMITS.name);
    if (!name) return reply(sock, ctx, '❌ Nome de lista inválido (use letras e números).');
    const action = fold(args[1]), rest = args.slice(2).join(' ').trim();
    let current = store.list(ctx.jid, name);
    const show = () => {
      const items = store.items(current.id);
      return reply(sock, ctx, card(`📋 ${name.toUpperCase()}`, items.length ? items.map((it, i) => `${it.done ? '✅' : '⬜'} *${i + 1}.* ${it.done ? '~' + it.text + '~' : it.text}`) : ['_Lista vazia._'],
        { tip: `_${items.filter(i => i.done).length}/${items.length} feitos • ${p}lista ${name} add item_`, formatNumbers: false }));
    };
    if (!action) return current ? show() : reply(sock, ctx, `📋 A lista *${name}* não existe. Crie adicionando um item: ${command(p + 'lista ' + name + ' add item')}`);
    if (['add', 'adicionar', '+', 'incluir'].includes(action)) {
      const texts = rest.split(/\s*[;\n]\s*/).map(t => t.replace(/[*_~`]/g, '').trim().slice(0, LIMITS.text)).filter(Boolean);
      if (!texts.length) return reply(sock, ctx, `✍️ Diga o item: ${command(p + 'lista ' + name + ' add pão; leite')}`);
      if (!current && store.lists(ctx.jid).length >= LIMITS.lists) return reply(sock, ctx, `❌ Limite de ${LIMITS.lists} listas por grupo. Apague uma antes.`);
      current = current || store.create(ctx.jid, name, ctx.sender);
      const room = LIMITS.items - store.items(current.id).length;
      if (room <= 0) return reply(sock, ctx, `❌ A lista já tem ${LIMITS.items} itens. Use ${p}lista ${name} limpar.`);
      for (const text of texts.slice(0, room)) store.add(current.id, text, ctx.sender);
      return show();
    }
    if (!current) return reply(sock, ctx, `📋 A lista *${name}* não existe.`);
    const items = store.items(current.id), item = items[Number.parseInt(rest, 10) - 1];
    if (['feito', 'ok', 'concluir', 'marcar', 'x'].includes(action)) { if (!item) return reply(sock, ctx, '❌ Número de item inválido.'); store.mark(item.id, true); return show(); }
    if (['desfazer', 'desmarcar'].includes(action)) { if (!item) return reply(sock, ctx, '❌ Número de item inválido.'); store.mark(item.id, false); return show(); }
    if (['remover', 'tirar', 'del', '-'].includes(action)) { if (!item) return reply(sock, ctx, '❌ Número de item inválido.'); store.remove(item.id); return show(); }
    if (['limpar'].includes(action)) { const n = store.clearDone(current.id); await reply(sock, ctx, `🧹 ${n} item(ns) feito(s) removido(s).`); return null; }
    if (['apagar', 'excluir', 'deletar'].includes(action)) {
      if (current.created_by !== ctx.sender && (ctx.senderLevel ?? 0) < LEVELS.GROUP_ADMIN) return reply(sock, ctx, '❌ Só quem criou a lista ou um admin pode apagá-la.');
      store.drop(current.id);
      return reply(sock, ctx, `🗑️ Lista *${name}* apagada.`);
    }
    return reply(sock, ctx, card('📋 LISTA', usage, { formatNumbers: false }));
  }

  async function calendario(sock, ctx) {
    const today = brtNow(now()), args = (ctx.args || []).map(fold);
    let month = today.month, year = today.year;
    for (const arg of args) {
      const byName = MONTHS.findIndex(m => m.startsWith(arg.slice(0, 3)) && arg.length >= 3);
      if (byName >= 0) month = byName + 1;
      else if (/^\d{4}$/.test(arg)) year = Number(arg);
      else if (/^\d{1,2}$/.test(arg) && Number(arg) >= 1 && Number(arg) <= 12) month = Number(arg);
      else if (/^\d{1,2}\/\d{4}$/.test(arg)) [month, year] = arg.split('/').map(Number);
    }
    if (year < 1900 || year > 2200 || month < 1 || month > 12) return reply(sock, ctx, '❌ Use um mês de 1 a 12 e um ano entre 1900 e 2200.');
    const grid = calendarMonth(year, month, year === today.year && month === today.month ? today.day : null);
    let dates = [];
    try { dates = require('../persona/comunidade').commemorativeDates(year).filter(([, m]) => m === month); } catch { /* sem datas */ }
    return reply(sock, ctx, card(`📅 ${MONTH_LABELS[month - 1].toUpperCase()} ${year}`, [...grid.map((line, i) => '  ' + (i === 0 ? '```' : '') + line + (i === grid.length - 1 ? '```' : '')), ...(dates.length ? ['╠ ✦ *DATAS*', ...dates.map(([d, , n]) => `▸ ${String(d).padStart(2, '0')} — ${n}`)] : [])],
      { tip: `_* marca hoje. ${pre(ctx)}calendario março 2027 mostra outro mês._`, formatNumbers: false }));
  }

  async function clima(sock, ctx) {
    const city = argText(ctx).replace(/[^\p{L}\p{N}\s,.'-]/gu, '').slice(0, 60).trim();
    if (!city) return reply(sock, ctx, `🌦️ Use ${command(pre(ctx) + 'clima São Paulo')}.`);
    try {
      const { place, current, daily } = await weather().lookup(city, ctx.jid);
      const [icon, label] = WEATHER[current.weather_code] || ['🌡️', 'tempo variável'];
      const days = (daily?.time || []).map((day, i) => { const [ic, lb] = WEATHER[daily.weather_code[i]] || ['🌡️', '']; return `▸ ${i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : day.slice(8, 10) + '/' + day.slice(5, 7)}: ${ic} ${Math.round(daily.temperature_2m_min[i])}° / ${Math.round(daily.temperature_2m_max[i])}° • 💧 ${daily.precipitation_probability_max?.[i] ?? '?'}%${lb ? ' • ' + lb : ''}`; });
      return reply(sock, ctx, card(`${icon} CLIMA AGORA`, [`📍 *${place}*`, `🌡️ *${Math.round(current.temperature_2m)}°C* (sensação ${Math.round(current.apparent_temperature)}°C) • ${label}`,
        `💧 *Umidade:* ${current.relative_humidity_2m}% • 💨 *Vento:* ${Math.round(current.wind_speed_10m)} km/h${current.precipitation ? ` • 🌧️ ${current.precipitation} mm` : ''}`, '╠ ✦ *PRÓXIMOS DIAS*', ...days],
        { tip: '_Dados: Open-Meteo (gratuito, atualizado a cada 15 minutos aqui)._', formatNumbers: false }));
    } catch (error) {
      return reply(sock, ctx, `❌ ${['WEATHER_NOT_FOUND', 'WEATHER_LIMIT'].includes(error.code) ? error.message : 'O serviço de clima não respondeu agora. Tente de novo em instantes.'}`);
    }
  }

  return { calcular, converter, qrcode, equipes, cronometro, timer, lista, calendario, clima };
}

// ── instância do bot ──
let sharedLists = null, sharedWeather = null;
const listStore = () => sharedLists || (sharedLists = createListStore(require('../utils/database').db));
const weatherService = () => sharedWeather || (sharedWeather = createWeather());

function registerToolCommands(r) {
  const c = createToolCommands({ lists: listStore, weather: weatherService });
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'ferramentas', description, usage, example: usage, handler, ...extra });
  def('calcular', 'Calculadora (sem eval): + − × ÷ ^ %, raiz, log…', '!calcular (2+3)*4', c.calcular, { aliases: ['calc', 'conta'] });
  def('converter', 'Converter unidades: km, kg, °C, litros, horas, GB…', '!converter 10 km milhas', c.converter, { aliases: ['conv', 'conversor'] });
  def('qrcode', 'Gerar QR code de um texto ou link', '!qrcode https://exemplo.com', c.qrcode, { aliases: ['qr', 'gerarqr'], cooldown: 5000 });
  def('equipes', 'Sortear equipes (nomes, marcados, o grupo todo ou os confirmados de um evento)', '!equipes 2 Ana, Bia, Caio, Duda', c.equipes, { aliases: ['times', 'sortearequipes', 'organizarequipes'] });
  def('cronometro', 'Cronômetro pessoal', '!cronometro [iniciar|parar]', c.cronometro, { aliases: ['cronômetro', 'stopwatch'] });
  def('timer', 'Timer que avisa quando o tempo acabar (usa o !lembrete)', '!timer 10m [texto]', c.timer, { aliases: ['temporizador'] });
  def('lista', 'Listas e checklists do grupo', '!lista compras add pão', c.lista, { aliases: ['checklist', 'listas', 'tarefas'], groupOnly: true });
  def('calendario', 'Calendário do mês com datas comemorativas', '!calendario [mês] [ano]', c.calendario, { aliases: ['calendário'] });
  def('clima', 'Clima agora e nos próximos dias (Open-Meteo)', '!clima São Paulo', c.clima, { aliases: ['tempo', 'previsaodotempo'], cooldown: 10000 });
}

module.exports = { calculate, convert, qrMatrix, qrImage, splitTeams, shuffle, calendarMonth, createWeather, createListStore, createToolCommands, registerToolCommands, WEATHER, LIMITS };
