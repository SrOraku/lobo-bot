'use strict';

// Efeitos locais do estúdio de figurinhas (!figefeito, !figlote) e do estúdio
// multimídia (!fotoefeito, !redimensionar, !moldura, !capa, !avatar, !criargif,
// !compactar, !extrairframe). Tudo roda com sharp e FFmpeg, sem API externa.
// Erros previsíveis têm código EFFECT_* e mensagem pronta para o usuário.
const fs = require('node:fs');
const { KeyedQueue } = require('../core/keyed-queue');

const MAX_PIXELS = 25_000_000;
const STICKER = 512;
const ANIMATED_BUDGET = 800 * 1024;
const MAX_FRAMES = 150;
const FRAME_CHUNK = 25;
const MIN_DELAY = 20;
const FFMPEG_TIMEOUT_MS = 90_000;
const PHOTO_MAX_SIDE = 1600;
const VIDEO_MAX_SECONDS = 180;
const GIF_MAX_SECONDS = 10;
const REVERSE_MAX_SECONDS = 10;

// Uma tarefa pesada por vez no servidor inteiro; até 4 esperando.
const studioQueue = new KeyedQueue({ maxKeys: 1, maxPending: 4 });
const queued = task => studioQueue.run('studio', task).catch(error => {
  if (/Fila ocupada|pendentes/.test(error.message)) fail('EFFECT_BUSY', 'O estúdio está ocupado com outros pedidos. Tente de novo em instantes.');
  throw error;
});

function fail(code, message) { throw Object.assign(new Error(message), { code }); }
const fold = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const sharpLib = () => require('sharp');
// Telas em branco ({ create }) vão como opção única; o resto leva o limite de pixels.
const open = (input, options = {}) => (input?.create ? sharpLib()({ ...input, ...options }) : sharpLib()(input, { limitInputPixels: MAX_PIXELS, ...options }));
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

const COLORS = Object.freeze({
  vermelho: '#ff3b3b', azul: '#3d8bff', verde: '#2fe36d', roxo: '#a855f7', rosa: '#ff5fb7', amarelo: '#ffe03b',
  laranja: '#ff8a1f', ciano: '#22e5ff', dourado: '#ffc83d', lilas: '#c4a1ff', branco: '#ffffff', preto: '#111111',
});
function parseColor(value, fallback) {
  const text = fold(value);
  if (!text) return fallback;
  if (Object.hasOwn(COLORS, text)) return COLORS[text];
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/u.exec(text);
  if (hex) return '#' + (hex[1].length === 3 ? [...hex[1]].map(c => c + c).join('') : hex[1]);
  return fail('EFFECT_COLOR', `Cor desconhecida. Use ${Object.keys(COLORS).join(', ')} ou um código como #ff00aa.`);
}
const rgb = hex => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });

function numberIn(text, fallback, min, max, message) {
  const raw = String(text ?? '').trim().replace(',', '.').replace(/x$/iu, '');
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max) fail('EFFECT_OPTION', message);
  return value;
}

// ── Catálogo de efeitos de figurinha (também valem para fotos no !fotoefeito) ──
const EFFECTS = Object.freeze({
  neon: { emoji: '💡', about: 'brilho neon na cor escolhida', option: '[cor]' },
  contorno: { emoji: '✂️', about: 'borda em volta do desenho', option: '[cor]' },
  pixel: { emoji: '👾', about: 'pixel art', option: '[2 a 32]' },
  blur: { emoji: '🌫️', about: 'desfoque', option: '[1 a 20]' },
  espelho: { emoji: '🪞', about: 'espelha de lado ou de cabeça para baixo', option: '[vertical]' },
  zoom: { emoji: '🔍', about: 'aproxima o centro; sem número, corta as sobras', option: '[1.2 a 4]' },
  colorir: { emoji: '🎨', about: 'pinta numa cor, pb, sepia ou negativo', option: 'cor|pb|sepia|negativo' },
  reverso: { emoji: '⏪', about: 'toca ao contrário', option: '', motion: true },
  velocidade: { emoji: '⏩', about: 'acelera ou desacelera', option: '0.25 a 4 (ex.: 2x)', motion: true },
  qualidade: { emoji: '🧪', about: 'alta, media ou leve (arquivo menor)', option: 'alta|media|leve', sticker: true },
});
const EFFECT_ALIASES = Object.freeze({
  desfocar: 'blur', desfoque: 'blur', contornar: 'contorno', borda: 'contorno', espelhar: 'espelho',
  pixelar: 'pixel', pixelado: 'pixel', reverter: 'reverso', reverse: 'reverso', rapido: 'velocidade',
  lento: 'velocidade', pintar: 'colorir', cor: 'colorir', aproximar: 'zoom', compactar: 'qualidade',
});

function parseEffect(args = []) {
  const [first, ...rest] = (Array.isArray(args) ? args : String(args).split(/\s+/u)).map(String);
  const word = fold(first);
  const id = Object.hasOwn(EFFECTS, word) ? word : EFFECT_ALIASES[word];
  if (!id) fail('EFFECT_UNKNOWN', `Efeito desconhecido. Efeitos: ${Object.keys(EFFECTS).join(', ')}.`);
  const raw = rest.join(' ').trim();
  let option = null;
  if (id === 'neon') option = parseColor(raw, COLORS.ciano);
  else if (id === 'contorno') option = parseColor(raw, COLORS.branco);
  else if (id === 'pixel') option = Math.round(numberIn(raw, 8, 2, 32, 'O tamanho do pixel vai de 2 a 32.'));
  else if (id === 'blur') option = numberIn(raw, 6, 1, 20, 'A força do desfoque vai de 1 a 20.');
  else if (id === 'espelho') option = /^(vertical|cima|baixo|cabeca)/u.test(fold(raw)) ? 'vertical' : 'horizontal';
  else if (id === 'zoom') option = raw ? numberIn(raw, 2, 1.2, 4, 'O zoom vai de 1.2 a 4 (ex.: 2x).') : 'auto';
  else if (id === 'velocidade') option = word === 'lento' ? 0.5 : word === 'rapido' && !raw ? 2 : numberIn(raw, 2, 0.25, 4, 'A velocidade vai de 0.25 a 4 (ex.: 2x ou 0.5).');
  else if (id === 'qualidade') {
    option = { alta: 'alta', media: 'media', normal: 'media', leve: 'leve', baixa: 'leve', pequena: 'leve' }[fold(raw) || 'leve'];
    if (!option) fail('EFFECT_OPTION', 'Use qualidade alta, media ou leve.');
  } else if (id === 'colorir') {
    const tone = fold(raw);
    if (!tone) fail('EFFECT_OPTION', `Diga a cor: ${Object.keys(COLORS).join(', ')}, pb, sepia ou negativo.`);
    option = ['pb', 'cinza', 'pretoebranco', 'preto-e-branco'].includes(tone) ? 'pb' : tone === 'sepia' ? 'sepia' : ['negativo', 'inverter'].includes(tone) ? 'negativo' : parseColor(tone);
  }
  return { id, option };
}
function describeEffect({ id, option }) {
  const extra = typeof option === 'number' ? (id === 'velocidade' || id === 'zoom' ? option + 'x' : String(option)) : option && option !== true && option !== 'auto' && option !== 'horizontal' ? String(option) : '';
  return (id + (extra ? ' ' + extra : '')).trim();
}

// ── Imagem: cada efeito recebe e devolve PNG com transparência, em qualquer tamanho ──
async function size(input) { const meta = await open(input).metadata(); return { width: meta.width, height: meta.height }; }
async function opaque(input) { return (await open(input).stats()).isOpaque; }
// O sharp aplica as operações numa ordem fixa (threshold antes de blur), então cada
// etapa da máscara roda num pipeline separado.
async function alphaMask(input, { grow = 0, soften = 0 } = {}) {
  let mask = open(input).ensureAlpha().extractChannel(3);
  if (grow > 0) {
    const hard = await mask.threshold(8).png().toBuffer();
    mask = open(await open(hard).blur(Math.max(0.3, grow * 0.55)).png().toBuffer()).threshold(12);
  }
  if (soften > 0) mask = open(await mask.png().toBuffer()).blur(soften);
  // Depois de blur/threshold o sharp volta para sRGB (3 canais); a máscara precisa de 1.
  return mask.extractChannel(0).raw().toBuffer({ resolveWithObject: true });
}
async function solidWithAlpha(width, height, color, alpha) {
  return open({ create: { width, height, channels: 3, background: color } }).joinChannel(alpha, { raw: { width, height, channels: 1 } }).png().toBuffer();
}
// Encolhe o desenho e abre margem transparente, para caber a borda ou o brilho.
async function inset(input, margin) {
  const { width, height } = await size(input);
  return open(input).ensureAlpha().resize(Math.max(8, width - 2 * margin), Math.max(8, height - 2 * margin), { fit: 'contain', background: TRANSPARENT })
    .extend({ top: margin, bottom: margin, left: margin, right: margin, background: TRANSPARENT }).png().toBuffer();
}

async function outline(input, color) {
  const { width, height } = await size(input);
  const thickness = Math.max(4, Math.round(Math.min(width, height) * 0.026));
  const inner = await inset(input, thickness);
  const { data } = await alphaMask(inner, { grow: thickness, soften: 0.7 });
  const stroke = await solidWithAlpha(width, height, color, data);
  return open(stroke).composite([{ input: inner }]).png().toBuffer();
}

// Intensidade das bordas (Laplaciano 3x3), calculada aqui: a convolução inteira do
// libvips devolveu valores inconsistentes nos testes (tudo 0, ou tudo 255 com deslocamento).
async function edgeMap(input) {
  const { data, info } = await open(input).removeAlpha().greyscale().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info, edges = Buffer.alloc(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
      const sum = data[i - w - 1] + data[i - w] + data[i - w + 1] + data[i - 1] + data[i + 1] + data[i + w - 1] + data[i + w] + data[i + w + 1];
      edges[i] = Math.min(255, Math.abs(8 * data[i] - sum) * 2);
    }
  }
  return edges;
}

// `photo`: a origem era uma foto sem transparência (mesmo que a figurinha tenha faixas transparentes).
async function neon(input, color, photo) {
  const { width, height } = await size(input);
  const glow = Math.max(6, Math.round(Math.min(width, height) * 0.035));
  if (photo ?? await opaque(input)) {
    // Foto: as bordas do desenho viram traços de luz sobre fundo escuro.
    const edges = await edgeMap(input);
    const lines = await solidWithAlpha(width, height, color, edges);
    const halo = await open(lines).blur(glow * 0.6).png().toBuffer();
    const lit = await open({ create: { width, height, channels: 4, background: { r: 8, g: 8, b: 16, alpha: 1 } } })
      .composite([{ input: halo, blend: 'screen' }, { input: halo, blend: 'screen' }, { input: lines, blend: 'screen' }]).png().toBuffer();
    return open(lit).composite([{ input, blend: 'dest-in' }]).png().toBuffer();
  }
  // Recorte: halo colorido atrás e contorno fino de luz.
  const inner = await inset(input, glow * 2);
  const ring = await solidWithAlpha(width, height, color, (await alphaMask(inner, { grow: Math.round(glow / 2), soften: 0.7 })).data);
  const halo = await open(await solidWithAlpha(width, height, color, (await alphaMask(inner, { grow: glow })).data)).blur(glow).png().toBuffer();
  return open({ create: { width, height, channels: 4, background: TRANSPARENT } })
    .composite([{ input: halo }, { input: halo }, { input: ring }, { input: inner }]).png().toBuffer();
}

async function zoom(input, factor) {
  const { width, height } = await size(input);
  if (factor === 'auto') {
    if (!(await opaque(input))) {
      try {
        const trimmed = await open(input).trim({ threshold: 4 }).png().toBuffer();
        return open(trimmed).resize(width, height, { fit: 'contain', background: TRANSPARENT }).png().toBuffer();
      } catch { /* Nada para cortar: segue com o zoom no centro. */ }
    }
    factor = 1.5;
  }
  const w = Math.max(1, Math.round(width / factor)), h = Math.max(1, Math.round(height / factor));
  return open(input).extract({ left: Math.floor((width - w) / 2), top: Math.floor((height - h) / 2), width: w, height: h })
    .resize(width, height, { fit: 'fill' }).png().toBuffer();
}

async function applyImageEffect(input, effect, { photo } = {}) {
  const { id, option } = effect;
  if (EFFECTS[id]?.motion) fail('EFFECT_MOTION', 'Esse efeito é para figurinhas animadas e vídeos.');
  const image = () => open(input).ensureAlpha();
  if (id === 'espelho') return (option === 'vertical' ? image().flip() : image().flop()).png().toBuffer();
  if (id === 'blur') return image().blur(option).png().toBuffer();
  if (id === 'pixel') {
    const { width, height } = await size(input);
    const small = await image().resize(Math.max(1, Math.round(width / option)), Math.max(1, Math.round(height / option)), { fit: 'fill' }).png().toBuffer();
    return open(small).resize(width, height, { fit: 'fill', kernel: 'nearest' }).png().toBuffer();
  }
  if (id === 'zoom') return zoom(input, option);
  if (id === 'contorno') return outline(input, option);
  if (id === 'neon') return neon(input, option, photo);
  if (id === 'colorir') {
    if (option === 'pb') return image().modulate({ saturation: 0 }).png().toBuffer();
    if (option === 'sepia') return image().recomb([[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]]).png().toBuffer();
    if (option === 'negativo') return image().negate({ alpha: false }).png().toBuffer();
    return image().tint(option).png().toBuffer();
  }
  if (id === 'qualidade') return image().png().toBuffer();
  return fail('EFFECT_UNKNOWN', 'Efeito desconhecido.');
}

// ── Figurinha estática ──
const QUALITY = Object.freeze({ alta: [92, 86, 80, 72, 64, 56, 48, 40], media: [72, 64, 56, 48, 40], leve: [48, 40, 32, 24] });
async function stickerCanvas(input) {
  return open(input).rotate().resize(STICKER, STICKER, { fit: 'contain', background: TRANSPARENT }).png().toBuffer();
}
async function staticSticker(input, effect) {
  const { encodeStaticSticker } = require('./sticker-tools');
  const canvas = await applyImageEffect(await stickerCanvas(input), effect, { photo: await opaque(input) });
  return encodeStaticSticker(canvas, effect.id === 'qualidade' ? { steps: QUALITY[effect.option], maxBytes: effect.option === 'leve' ? 48 * 1024 : undefined } : {});
}

// ── Figurinha animada (WebP com vários quadros) ──
async function decodeFrames(input) {
  const meta = await open(input, { animated: true }).metadata();
  const pages = meta.pages || 1;
  if (pages > MAX_FRAMES) fail('EFFECT_FRAMES', `Esta animação tem ${pages} quadros; o limite é ${MAX_FRAMES}.`);
  const width = meta.width, height = meta.pageHeight || meta.height, frames = [];
  // Em blocos: evita ter a animação inteira descompactada na memória de uma vez.
  for (let page = 0; page < pages; page += FRAME_CHUNK) {
    const count = Math.min(FRAME_CHUNK, pages - page);
    const { data } = await open(input, { page, pages: count }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const bytes = width * height * 4;
    for (let i = 0; i < count; i++) frames.push(await open(data.subarray(i * bytes, (i + 1) * bytes), { raw: { width, height, channels: 4 } }).png().toBuffer());
  }
  const delays = Array.isArray(meta.delay) && meta.delay.length === pages ? meta.delay.map(value => (value > 0 ? value : 100)) : frames.map(() => 100);
  return { frames, delays, width, height };
}
// Depois de acelerar, quadros abaixo de 20 ms seriam tocados devagar pelos aplicativos; junta-se de dois em dois.
function retime(frames, delays, factor) {
  let pairs = frames.map((frame, index) => [frame, delays[index] / factor]);
  while (pairs.length > 2 && pairs.some(([, delay]) => delay < MIN_DELAY)) {
    const merged = [];
    for (let i = 0; i < pairs.length; i += 2) merged.push([pairs[i][0], pairs[i][1] + (pairs[i + 1]?.[1] ?? 0)]);
    pairs = merged;
  }
  return { frames: pairs.map(pair => pair[0]), delays: pairs.map(pair => Math.max(MIN_DELAY, Math.round(pair[1]))) };
}
async function encodeFrames(frames, delays, { start = 60, budget = ANIMATED_BUDGET } = {}) {
  let list = frames, times = delays;
  for (let round = 0; round < 3; round++) {
    for (const quality of [start, start - 15, start - 30].filter(value => value >= 15)) {
      const output = await sharpLib()(list, { join: { animated: true }, limitInputPixels: MAX_PIXELS }).webp({ quality, delay: times, loop: 0, effort: 4 }).toBuffer();
      if (output.length <= budget) return output;
    }
    if (list.length < 4) break;
    ({ frames: list, delays: times } = retime(list, times, 0.5));
    times = times.map(value => Math.round(value / 2) * 2);
  }
  return fail('EFFECT_TOO_HEAVY', 'A animação ficou pesada demais para virar figurinha.');
}
async function animatedSticker(input, effect) {
  // Cortar as sobras quadro a quadro anularia o movimento; na animação o zoom é fixo no centro.
  if (effect.id === 'zoom' && effect.option === 'auto') effect = { ...effect, option: 1.5 };
  let { frames, delays } = await decodeFrames(input);
  if (effect.id === 'reverso') { frames = frames.slice().reverse(); delays = delays.slice().reverse(); }
  else if (effect.id === 'velocidade') ({ frames, delays } = retime(frames, delays, effect.option));
  else if (effect.id !== 'qualidade') {
    const changed = [];
    for (const frame of frames) changed.push(await applyImageEffect(await stickerCanvas(frame), effect));
    frames = changed;
  }
  if (effect.id === 'qualidade' || effect.id === 'reverso' || effect.id === 'velocidade') frames = await Promise.all(frames.map(stickerCanvas));
  return encodeFrames(frames, delays, { start: effect.id === 'qualidade' ? { alta: 75, media: 55, leve: 35 }[effect.option] : 60 });
}

// ── Vídeo: filtros do FFmpeg antes e depois da escala da figurinha ──
function videoFilters({ id, option }) {
  if (id === 'espelho') return { before: option === 'vertical' ? 'vflip' : 'hflip' };
  if (id === 'blur') return { middle: `boxblur=${Math.round(option)}:1` };
  if (id === 'pixel') return { middle: `scale=iw/${option}:ih/${option}:flags=area,scale=iw*${option}:ih*${option}:flags=neighbor` };
  if (id === 'zoom') { const factor = option === 'auto' ? 1.5 : option; return { before: `crop=iw/${factor}:ih/${factor}` }; }
  if (id === 'reverso') return { after: 'reverse', maxSeconds: REVERSE_MAX_SECONDS };
  if (id === 'velocidade') return { before: `setpts=PTS/${option}`, maxSeconds: Math.min(60, 30 * option) };
  if (id === 'qualidade') return { ladderStart: { alta: 0, media: 2, leve: 4 }[option] };
  if (id === 'contorno') return { before: `pad=w=ceil(iw*1.08/2)*2:h=ceil(ih*1.08/2)*2:x=(ow-iw)/2:y=(oh-ih)/2:color=${option.slice(1)}` };
  const mix = color => { const { r, g, b } = rgb(color); return `colorchannelmixer=rr=${(r / 255).toFixed(3)}:rg=0:rb=0:gr=0:gg=${(g / 255).toFixed(3)}:gb=0:br=0:bg=0:bb=${(b / 255).toFixed(3)}`; };
  if (id === 'neon') return { before: `edgedetect=low=0.08:high=0.25:mode=wires,format=rgb24,${mix(option)}` };
  if (id === 'colorir') {
    if (option === 'pb') return { before: 'hue=s=0' };
    if (option === 'sepia') return { before: 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131' };
    if (option === 'negativo') return { before: 'negate' };
    return { before: `hue=s=0,format=rgb24,${mix(option)}` };
  }
  return fail('EFFECT_UNKNOWN', 'Efeito desconhecido.');
}
async function videoSticker(input, output, effect, { seconds } = {}) {
  const { renderStickerVideo, MAX_SECONDS } = require('./sticker-video');
  const { maxSeconds = MAX_SECONDS, ladderStart = 0, ...filters } = videoFilters(effect);
  return renderStickerVideo(input, output, { seconds, maxSeconds, ladderStart, filters });
}

// ── Multimídia ──
function runFfmpeg(input, output, configure, { timeout = FFMPEG_TIMEOUT_MS } = {}) {
  const ffmpeg = require('fluent-ffmpeg');
  ffmpeg.setFfmpegPath(require('@ffmpeg-installer/ffmpeg').path);
  return new Promise((resolve, reject) => {
    const job = configure(ffmpeg(input));
    const timer = setTimeout(() => job.kill('SIGKILL'), timeout);
    job.on('end', () => { clearTimeout(timer); resolve(); })
      .on('error', error => { clearTimeout(timer); reject(Object.assign(new Error('Não consegui processar este vídeo.'), { code: 'EFFECT_FFMPEG', cause: error })); })
      .save(output);
  });
}
async function photo(input) {
  return open(input).rotate().resize(PHOTO_MAX_SIDE, PHOTO_MAX_SIDE, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().png().toBuffer();
}
// Fotos sem transparência saem em JPEG (menor); com transparência, em PNG.
async function deliver(buffer) {
  if (await opaque(buffer)) return { image: await open(buffer).flatten({ background: '#ffffff' }).jpeg({ quality: 90, mozjpeg: true }).toBuffer(), mimetype: 'image/jpeg' };
  return { image: await open(buffer).png({ compressionLevel: 9 }).toBuffer(), mimetype: 'image/png' };
}
async function photoEffect(input, effect) {
  if (EFFECTS[effect.id]?.sticker) fail('EFFECT_OPTION', 'Para foto, use !compactar ou !redimensionar; qualidade é um efeito de figurinha.');
  return deliver(await applyImageEffect(await photo(input), effect));
}

const PRESETS = Object.freeze({ quadrado: [1080, 1080], story: [1080, 1920], status: [1080, 1920], post: [1080, 1350], capa: [1280, 720], banner: [1500, 500], perfil: [640, 640], paisagem: [1920, 1080] });
function parseSize(args = []) {
  const words = args.map(fold), whole = words.includes('inteira') || words.includes('inteiro') || words.includes('semcorte');
  const spec = words.find(word => word && !['inteira', 'inteiro', 'semcorte'].includes(word));
  if (!spec) fail('EFFECT_OPTION', `Diga o tamanho: LARGURAxALTURA, uma porcentagem ou ${Object.keys(PRESETS).join(', ')}.`);
  if (Object.hasOwn(PRESETS, spec)) return { width: PRESETS[spec][0], height: PRESETS[spec][1], whole, label: spec };
  const percent = /^(\d{1,3})%$/u.exec(spec);
  if (percent) { const value = Number(percent[1]); if (value < 10 || value > 400) fail('EFFECT_OPTION', 'A porcentagem vai de 10% a 400%.'); return { scale: value / 100, label: value + '%' }; }
  const dims = /^(\d{2,4})(?:[x×*](\d{2,4}))?$/u.exec(spec);
  if (!dims) fail('EFFECT_OPTION', 'Formato de tamanho inválido. Exemplos: 800x600, 50% ou quadrado.');
  const width = Number(dims[1]), height = dims[2] ? Number(dims[2]) : null;
  if (width < 16 || width > 4096 || (height !== null && (height < 16 || height > 4096))) fail('EFFECT_OPTION', 'Cada lado vai de 16 a 4096 pixels.');
  return { width, height, whole, label: height ? `${width}x${height}` : `${width} de largura` };
}
async function resizeImage(input, args) {
  const spec = parseSize(args), base = await open(input).rotate().ensureAlpha().png().toBuffer(), { width, height } = await size(base);
  if (spec.scale) {
    const w = Math.round(width * spec.scale), h = Math.round(height * spec.scale);
    if (w * h > 16_000_000 || w < 8 || h < 8) fail('EFFECT_OPTION', 'Esse tamanho fica grande ou pequeno demais.');
    return { ...await deliver(await open(base).resize(w, h, { fit: 'fill' }).png().toBuffer()), width: w, height: h, label: spec.label };
  }
  if (!spec.height) {
    const h = Math.max(8, Math.round(height * spec.width / width));
    return { ...await deliver(await open(base).resize(spec.width, h, { fit: 'fill' }).png().toBuffer()), width: spec.width, height: h, label: spec.label };
  }
  let result;
  if (spec.whole) {
    // Foto inteira sobre uma cópia ampliada e desfocada dela mesma (sem barras pretas).
    const backdrop = await open(base).resize(spec.width, spec.height, { fit: 'cover' }).blur(24).modulate({ brightness: 0.7 }).png().toBuffer();
    const front = await open(base).resize(spec.width, spec.height, { fit: 'inside' }).png().toBuffer();
    result = await open(backdrop).composite([{ input: front }]).png().toBuffer();
  } else {
    result = await open(base).resize(spec.width, spec.height, { fit: 'cover', position: 'attention' }).png().toBuffer();
  }
  return { ...await deliver(result), width: spec.width, height: spec.height, label: spec.label };
}

function xml(value) { return String(value).replace(/[<>&"']/gu, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c])); }
function wrap(text, perLine, maxLines) {
  const lines = [];
  let row = '';
  for (const word of String(text).split(/\s+/u).filter(Boolean)) {
    const next = row ? row + ' ' + word : word;
    if ([...next].length > perLine && row) { lines.push(row); row = word; } else row = next;
    if (lines.length === maxLines) break;
  }
  if (row && lines.length < maxLines) lines.push(row);
  return lines.map(line => ([...line].length > perLine ? [...line].slice(0, perLine - 1).join('') + '…' : line));
}

const FRAME_STYLES = Object.freeze(['simples', 'polaroid', 'neon']);
async function frameImage(input, args = []) {
  const words = args.map(String), style = FRAME_STYLES.includes(fold(words[0])) ? fold(words.shift()) : 'simples';
  let color = style === 'polaroid' ? '#ffffff' : style === 'neon' ? COLORS.ciano : COLORS.dourado;
  if (words[0] && (Object.hasOwn(COLORS, fold(words[0])) || /^#?[0-9a-f]{3}([0-9a-f]{3})?$/iu.test(words[0]))) color = parseColor(words.shift());
  const caption = words.join(' ').trim().slice(0, 60);
  const base = await photo(input), { width, height } = await size(base), border = Math.max(12, Math.round(Math.min(width, height) * 0.045));
  if (style === 'polaroid') {
    const bottom = border * 4, framed = await open(await open(base).flatten({ background: '#ffffff' }).png().toBuffer())
      .extend({ top: border, left: border, right: border, bottom, background: color }).png().toBuffer();
    if (!caption) return deliver(framed);
    const total = width + 2 * border, font = Math.round(border * 1.5);
    const svg = `<svg width="${total}" height="${bottom}" xmlns="http://www.w3.org/2000/svg"><text x="50%" y="58%" text-anchor="middle" dominant-baseline="middle" fill="#333333" font-size="${font}" font-family="sans-serif">${xml(caption)}</text></svg>`;
    return deliver(await open(framed).composite([{ input: Buffer.from(svg), left: 0, top: height + border }]).png().toBuffer());
  }
  if (style === 'neon') {
    const pad = border * 2, w = width + 2 * pad, h = height + 2 * pad;
    const glow = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><defs><filter id="g" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${Math.round(border / 2)}"/></filter></defs>`
      + `<rect x="${pad / 2}" y="${pad / 2}" width="${w - pad}" height="${h - pad}" rx="${border}" fill="none" stroke="${color}" stroke-width="${Math.round(border / 2)}" filter="url(#g)"/>`
      + `<rect x="${pad / 2}" y="${pad / 2}" width="${w - pad}" height="${h - pad}" rx="${border}" fill="none" stroke="#ffffff" stroke-width="${Math.max(2, Math.round(border / 6))}"/></svg>`;
    return deliver(await open({ create: { width: w, height: h, channels: 4, background: { r: 10, g: 10, b: 20, alpha: 1 } } })
      .composite([{ input: base, left: pad, top: pad }, { input: Buffer.from(glow), left: 0, top: 0 }]).png().toBuffer());
  }
  const inner = Math.max(2, Math.round(border / 5));
  const framed = await open(base).extend({ top: inner, bottom: inner, left: inner, right: inner, background: '#ffffff' })
    .extend({ top: border, bottom: border, left: border, right: border, background: color }).png().toBuffer();
  return deliver(framed);
}

async function coverImage(input, text) {
  const [title, subtitle = ''] = String(text || '').split('|').map(part => part.trim());
  if (!title) fail('EFFECT_OPTION', 'Escreva o título da capa. Ex.: !capa Noite de jogos | sábado 20h');
  const W = 1280, H = 720;
  const base = await open(input).rotate().resize(W, H, { fit: 'cover', position: 'attention' }).png().toBuffer();
  const lines = wrap(title, 24, 3), size = lines.length > 2 ? 62 : 74, sub = subtitle ? wrap(subtitle, 44, 1)[0] : '';
  const top = H - 70 - (sub ? 56 : 0) - (lines.length - 1) * (size + 8);
  const svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0.35" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.88"/></linearGradient></defs>`
    + `<rect width="${W}" height="${H}" fill="url(#f)"/>`
    + lines.map((line, i) => `<text x="64" y="${top + i * (size + 8)}" fill="#ffffff" font-size="${size}" font-weight="bold" font-family="sans-serif" stroke="#000000" stroke-width="2" paint-order="stroke">${xml(line)}</text>`).join('')
    + (sub ? `<text x="64" y="${H - 58}" fill="${COLORS.dourado}" font-size="38" font-family="sans-serif">${xml(sub)}</text>` : '')
    + `<rect x="64" y="${top - size - 22}" width="120" height="8" rx="4" fill="${COLORS.dourado}"/></svg>`;
  return { image: await open(base).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 90, mozjpeg: true }).toBuffer(), mimetype: 'image/jpeg' };
}

async function avatarImage(input, args = []) {
  const words = args.map(fold), round = words.some(word => ['redondo', 'redonda', 'circulo', 'bola'].includes(word));
  const colorWord = args.find(word => Object.hasOwn(COLORS, fold(word)) || /^#[0-9a-f]{3}([0-9a-f]{3})?$/iu.test(word));
  const S = 640, base = await open(input).rotate().resize(S, S, { fit: 'cover', position: 'attention' }).ensureAlpha().png().toBuffer();
  if (!round) return { image: await open(base).flatten({ background: '#ffffff' }).jpeg({ quality: 92, mozjpeg: true }).toBuffer(), mimetype: 'image/jpeg' };
  const ring = colorWord ? parseColor(colorWord) : null, width = ring ? 22 : 0;
  const mask = Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg"><circle cx="${S / 2}" cy="${S / 2}" r="${S / 2 - width}" fill="#fff"/></svg>`);
  const layers = [{ input: mask, blend: 'dest-in' }];
  if (ring) layers.push({ input: Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg"><circle cx="${S / 2}" cy="${S / 2}" r="${S / 2 - width / 2 - 1}" fill="none" stroke="${ring}" stroke-width="${width}"/></svg>`) });
  return { image: await open(base).composite(layers).png({ compressionLevel: 9 }).toBuffer(), mimetype: 'image/png' };
}

// Vídeo curto (ou figurinha animada já convertida em GIF) vira MP4 em loop, o "GIF" do WhatsApp.
async function videoToGif(input, output, { seconds } = {}) {
  const duration = Math.min(Number(seconds) > 0 ? Number(seconds) : GIF_MAX_SECONDS, GIF_MAX_SECONDS);
  await runFfmpeg(input, output, job => job.inputOptions(['-t', String(duration)]).noAudio().outputOptions([
    '-vf', "fps=15,scale='trunc(min(480,iw)/2)*2':-2:flags=lanczos,format=yuv420p",
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-movflags', '+faststart', '-pix_fmt', 'yuv420p',
  ]).format('mp4'));
  return { seconds: duration, truncated: Number(seconds) > GIF_MAX_SECONDS };
}
async function animatedToGif(input, output) {
  const { frames, delays } = await decodeFrames(input);
  const flat = await Promise.all(frames.map(frame => open(frame).flatten({ background: '#ffffff' }).png().toBuffer()));
  const gif = output + '.gif';
  try {
    fs.writeFileSync(gif, await sharpLib()(flat, { join: { animated: true } }).gif({ delay: delays, loop: 0 }).toBuffer());
    await runFfmpeg(gif, output, job => job.noAudio().outputOptions([
      '-vf', "scale='trunc(min(480,iw)/2)*2':-2:flags=lanczos,format=yuv420p", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26',
      '-movflags', '+faststart', '-pix_fmt', 'yuv420p',
    ]).format('mp4'));
  } finally { fs.rmSync(gif, { force: true }); }
  return { seconds: delays.reduce((sum, value) => sum + value, 0) / 1000, truncated: false };
}

const COMPRESSION = Object.freeze({
  leve: { width: 480, crf: 32, audio: '64k' },
  media: { width: 720, crf: 28, audio: '96k' },
  alta: { width: 720, crf: 24, audio: '128k' },
});
async function compressVideo(input, output, { level = 'media', seconds } = {}) {
  const preset = COMPRESSION[fold(level)] || fail('EFFECT_OPTION', 'Use !compactar leve, media ou alta.');
  if (Number(seconds) > VIDEO_MAX_SECONDS) fail('EFFECT_LONG', `O vídeo pode ter até ${VIDEO_MAX_SECONDS / 60} minutos.`);
  await runFfmpeg(input, output, job => job.inputOptions(['-t', String(VIDEO_MAX_SECONDS)]).outputOptions([
    '-vf', `scale='trunc(min(${preset.width},iw)/2)*2':-2`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(preset.crf),
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', preset.audio, '-movflags', '+faststart',
  ]).format('mp4'), { timeout: 150_000 });
  return { before: fs.statSync(input).size, after: fs.statSync(output).size };
}

function parseSecond(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!text) return null;
  const clock = /^(\d{1,2}):(\d{2})(?:\.(\d+))?$/u.exec(text);
  const seconds = clock ? Number(clock[1]) * 60 + Number(clock[2]) + Number('0.' + (clock[3] || '0')) : Number(text.replace(/s$/iu, ''));
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > VIDEO_MAX_SECONDS * 2) fail('EFFECT_OPTION', 'Diga o segundo do quadro, como 5, 2.5 ou 1:20.');
  return seconds;
}
async function extractFrame(input, output, { second, seconds } = {}) {
  const known = Number(seconds) > 0 ? Number(seconds) : null;
  const at = second ?? (known ? Math.min(1, known / 2) : 0);
  if (known && at >= known) fail('EFFECT_RANGE', `O vídeo tem ${Math.round(known)}s; escolha um segundo menor.`);
  await runFfmpeg(input, output, job => job.inputOptions(['-ss', String(at)]).noAudio().outputOptions(['-frames:v', '1', '-q:v', '2']).format('image2'));
  if (!fs.existsSync(output) || !fs.statSync(output).size) fail('EFFECT_RANGE', 'Não há quadro nesse segundo do vídeo.');
  return { image: fs.readFileSync(output), mimetype: 'image/jpeg', second: at };
}

module.exports = {
  EFFECTS, EFFECT_ALIASES, COLORS, PRESETS, FRAME_STYLES, COMPRESSION, QUALITY, MAX_FRAMES, GIF_MAX_SECONDS, VIDEO_MAX_SECONDS,
  studioQueue, queued, parseColor, parseEffect, describeEffect, parseSize, parseSecond,
  applyImageEffect, staticSticker, animatedSticker, videoSticker, videoFilters, decodeFrames, encodeFrames, retime,
  photoEffect, resizeImage, frameImage, coverImage, avatarImage, videoToGif, animatedToGif, compressVideo, extractFrame,
};
