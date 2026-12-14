'use strict';
// 🗂️ LOBO OFFICE + CREATIVE (seções 5 e 13 do Prompt Supremo). Tudo roda no próprio servidor, sem serviço externo.
//  • ZIP: lista e lê um arquivo de texto de dentro, SEM extrair para o disco. Defesas: só lê o diretório central, limites de entradas, razão de compressão e saída
//    (anti zip bomb), recusa ZIP64/cifrado, e avisa caminhos perigosos (../ e absolutos).
//  • PDF (pdf-lib): info, juntar, dividir, girar, criar a partir de texto e "comprimir" (só reorganiza o arquivo; não recomprime imagens, e o resultado mostra o tamanho real).
//  • QR: lê QR de uma imagem (jsqr); o texto lido é mostrado, nunca aberto. Código de barras: EAN-13 e Code 39.
//  • DOCX/XLSX: cria arquivos mínimos no formato OOXML e lê docx/xlsx/pptx/txt/csv.
//  • Criativo (sharp): marca d'água, banner, nitidez e ampliação (Lanczos; NÃO é IA).
// NÃO existem aqui, de propósito: OCR, PDF→imagem, imagem por IA e legendas automáticas — dependem de motor externo (tesseract/poppler/IA) que não está instalado.
const zlib = require('node:zlib');
const { fold, clean } = require('./personal');

// Só mensagens deste tipo (escritas para a pessoa) chegam ao WhatsApp; qualquer outro erro vira um aviso genérico e vai para o log.
class UserError extends Error {}

const LIMITS = Object.freeze({
  file: 16 * 1024 * 1024, zipEntries: 1000, zipDeclared: 500 * 1024 * 1024, zipRatio: 200, readOut: 256 * 1024, pdfPages: 200, pdfStaged: 5, stagedTotal: 32 * 1024 * 1024,
  stageTtl: 10 * 60_000, textOut: 3500, image: 25_000_000,
});

// ── ZIP (leitor seguro + escritor) ──
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buffer) { let c = 0xffffffff; for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const unsafeName = name => /(^|[\\/])\.\.([\\/]|$)/.test(name) || /^([\\/]|[a-zA-Z]:)/.test(name) || name.includes('\0');

function readZip(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new UserError('Esse arquivo não parece um ZIP.');
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65535); i--) if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new UserError('Esse arquivo não parece um ZIP (ou está corrompido).');
  const total = buffer.readUInt16LE(eocd + 10), cdSize = buffer.readUInt32LE(eocd + 12), cdOffset = buffer.readUInt32LE(eocd + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new UserError('ZIP64 (arquivos enormes) não é aceito por segurança.');
  if (total > LIMITS.zipEntries) throw new UserError(`ZIP com entradas demais (${total}; o limite é ${LIMITS.zipEntries}).`);
  if (cdOffset + cdSize > buffer.length) throw new UserError('ZIP corrompido (diretório fora do arquivo).');
  const entries = []; let pos = cdOffset, declared = 0;
  for (let n = 0; n < total; n++) {
    if (pos + 46 > buffer.length || buffer.readUInt32LE(pos) !== 0x02014b50) throw new UserError('ZIP corrompido (diretório inválido).');
    const flags = buffer.readUInt16LE(pos + 8), method = buffer.readUInt16LE(pos + 10), crc = buffer.readUInt32LE(pos + 16), comp = buffer.readUInt32LE(pos + 20), size = buffer.readUInt32LE(pos + 24);
    const nameLen = buffer.readUInt16LE(pos + 28), extraLen = buffer.readUInt16LE(pos + 30), commentLen = buffer.readUInt16LE(pos + 32), offset = buffer.readUInt32LE(pos + 42);
    const name = buffer.toString(flags & 0x800 ? 'utf8' : 'latin1', pos + 46, pos + 46 + nameLen);
    declared += size;
    entries.push({ name, method, crc, comp, size, offset, encrypted: !!(flags & 1), dir: name.endsWith('/'), unsafe: unsafeName(name), suspicious: comp > 0 ? size / comp > LIMITS.zipRatio : size > 1024 });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  if (declared > LIMITS.zipDeclared) throw new UserError(`O conteúdo descompactado declarado (${Math.round(declared / 1048576)} MB) passa do limite de ${LIMITS.zipDeclared / 1048576} MB: possível zip bomb. Não abri.`);
  return { entries, declared };
}

function zipEntryData(buffer, entry, maxBytes = LIMITS.readOut) {
  if (entry.dir) throw new UserError('Isso é uma pasta.');
  if (entry.encrypted) throw new UserError('Arquivo protegido por senha: não consigo ler.');
  if (entry.unsafe) throw new UserError('Caminho perigoso dentro do ZIP; recusei ler.');
  if (entry.size > maxBytes) throw new UserError(`Arquivo grande demais para ler aqui (${entry.size} bytes; o limite é ${maxBytes}).`);
  if (entry.offset + 30 > buffer.length || buffer.readUInt32LE(entry.offset) !== 0x04034b50) throw new UserError('ZIP corrompido (entrada inválida).');
  const start = entry.offset + 30 + buffer.readUInt16LE(entry.offset + 26) + buffer.readUInt16LE(entry.offset + 28);
  if (start + entry.comp > buffer.length) throw new UserError('ZIP corrompido (dados cortados).');
  const raw = buffer.subarray(start, start + entry.comp);
  let data;
  if (entry.method === 0) data = Buffer.from(raw);
  else if (entry.method === 8) { try { data = zlib.inflateRawSync(raw, { maxOutputLength: maxBytes }); } catch { throw new UserError('Não consegui descompactar com segurança (dados inválidos ou grandes demais).'); } }
  else throw new UserError('Método de compressão não suportado.');
  if (data.length !== entry.size || crc32(data) !== entry.crc) throw new UserError('ZIP corrompido (conferência de integridade falhou).');
  return data;
}

function writeZip(files) {
  const locals = [], central = []; let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8'), body = Buffer.isBuffer(data) ? data : Buffer.from(data), packed = zlib.deflateRawSync(body, { level: 9 }), useDeflate = packed.length < body.length;
    const payload = useDeflate ? packed : body, crc = crc32(body);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(0, 10); local.writeUInt16LE(0x21, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(payload.length, 18); local.writeUInt32LE(body.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, payload);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x800, 8); entry.writeUInt16LE(useDeflate ? 8 : 0, 10);
    entry.writeUInt16LE(0, 12); entry.writeUInt16LE(0x21, 14); entry.writeUInt32LE(crc, 16); entry.writeUInt32LE(payload.length, 20); entry.writeUInt32LE(body.length, 24); entry.writeUInt16LE(nameBuf.length, 28); entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBuf);
    offset += 30 + nameBuf.length + payload.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

// ── DOCX / XLSX (criar e ler) ──
const esc = value => String(value).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
function makeDocx(text) {
  const paragraphs = String(text).split(/\r?\n/).slice(0, 2000).map(line => {
    const heading = /^#\s+(.*)$/.exec(line);
    const run = heading ? `<w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t xml:space="preserve">${esc(heading[1])}</w:t></w:r>` : `<w:r><w:t xml:space="preserve">${esc(line)}</w:t></w:r>`;
    return `<w:p>${run}</w:p>`;
  }).join('');
  return writeZip([
    { name: '[Content_Types].xml', data: XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
    { name: '_rels/.rels', data: XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
    { name: 'word/document.xml', data: XML + `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>` },
  ]);
}
const colName = index => { let n = index + 1, s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
function parseTable(text) {
  const lines = String(text).split(/\r?\n/).filter(l => l.trim()).slice(0, 1000);
  const sep = ['\t', ';', '|', ','].find(s => lines.some(l => l.includes(s))) || ';';
  return lines.map(line => line.split(sep).slice(0, 50).map(cell => cell.trim()));
}
function makeXlsx(rows) {
  const sheet = rows.map((cells, r) => `<row r="${r + 1}">${cells.map((cell, c) => {
    const ref = `${colName(c)}${r + 1}`, num = /^-?\d+(?:[.,]\d+)?$/.test(cell) && cell.length < 16 ? Number(cell.replace(',', '.')) : null;
    // texto sempre como string literal (inlineStr): "=1+1" aparece como texto e nunca vira fórmula
    return num !== null ? `<c r="${ref}"><v>${num}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(cell)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return writeZip([
    { name: '[Content_Types].xml', data: XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>' },
    { name: '_rels/.rels', data: XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: XML + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Planilha1" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: XML + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: 'xl/worksheets/sheet1.xml', data: XML + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheet}</sheetData></worksheet>` },
  ]);
}
const unxml = value => value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function readOffice(buffer, name = '') {
  const lower = name.toLowerCase();
  if (!/\.(docx|xlsx|pptx)$/.test(lower) && buffer.readUInt16LE(0) !== 0x4b50) return buffer.toString('utf8');
  const { entries } = readZip(buffer), get = n => { const e = entries.find(x => x.name === n); return e ? zipEntryData(buffer, e, LIMITS.readOut * 4).toString('utf8') : null; };
  const docx = get('word/document.xml');
  if (docx) return unxml(docx.replace(/<\/w:p>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, ''));
  const wb = get('xl/workbook.xml');
  if (wb) {
    const shared = [...(get('xl/sharedStrings.xml') || '').matchAll(/<si>(.*?)<\/si>/gs)].map(m => unxml(m[1].replace(/<[^>]+>/g, '')));
    const sheet = get('xl/worksheets/sheet1.xml') || '';
    return [...sheet.matchAll(/<row[^>]*>(.*?)<\/row>/gs)].map(row => [...row[1].matchAll(/<c([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].map(c => {
      const type = /t="(\w+)"/.exec(c[1])?.[1], inline = /<t[^>]*>(.*?)<\/t>/s.exec(c[2] || ''), v = /<v>(.*?)<\/v>/s.exec(c[2] || '');
      return type === 's' && v ? shared[Number(v[1])] ?? '' : inline ? unxml(inline[1]) : v ? unxml(v[1]) : '';
    }).join(' ; ')).join('\n');
  }
  const slides = entries.filter(e => /^ppt\/slides\/slide\d+\.xml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  if (slides.length) return slides.map((s, i) => `— Slide ${i + 1} —\n` + unxml(zipEntryData(buffer, s, LIMITS.readOut).toString('utf8').replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, ''))).join('\n');
  throw new UserError('Não reconheci o conteúdo desse arquivo (aceito docx, xlsx, pptx, txt e csv).');
}

// ── PDF ──
async function pdfLib() { return require('pdf-lib'); }
function parseRange(spec, max) {
  const pages = new Set();
  for (const part of String(spec || '').split(',')) {
    const m = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    if (!m) throw new UserError('Intervalo inválido. Use algo como 1-3 ou 1,4,6-8.');
    const a = Number(m[1]), b = Number(m[2] || m[1]);
    if (a < 1 || b < a || b > max) throw new UserError(`As páginas vão de 1 a ${max}.`);
    for (let i = a; i <= b; i++) pages.add(i - 1);
  }
  return [...pages];
}
async function loadPdf(buffer) {
  const { PDFDocument } = await pdfLib();
  if (buffer.length > LIMITS.file) throw new UserError('PDF grande demais (limite de 16 MB).');
  if (buffer.subarray(0, 5).toString() !== '%PDF-') throw new UserError('Esse arquivo não é um PDF.');
  let doc, pages;
  try { doc = await PDFDocument.load(buffer, { ignoreEncryption: false, updateMetadata: false, throwOnInvalidObject: true }); pages = doc.getPageCount(); }
  catch (error) { throw new UserError(/encrypt/i.test(error.message) ? 'PDF protegido por senha: não consigo abrir.' : 'Não consegui ler esse PDF (corrompido ou fora do padrão).'); }
  if (pages > LIMITS.pdfPages) throw new UserError(`PDF com páginas demais (${pages}; o limite é ${LIMITS.pdfPages}).`);
  return doc;
}
async function pdfInfo(buffer) { const doc = await loadPdf(buffer); return { pages: doc.getPageCount(), bytes: buffer.length, title: doc.getTitle() || null, author: doc.getAuthor() || null }; }
async function pdfMerge(buffers) {
  const { PDFDocument } = await pdfLib(), out = await PDFDocument.create(); let pages = 0;
  for (const buffer of buffers) { const doc = await loadPdf(buffer); pages += doc.getPageCount(); if (pages > LIMITS.pdfPages) throw new UserError(`O PDF final passaria de ${LIMITS.pdfPages} páginas.`); for (const page of await out.copyPages(doc, doc.getPageIndices())) out.addPage(page); }
  return { bytes: Buffer.from(await out.save()), pages };
}
async function pdfSplit(buffer, spec) {
  const { PDFDocument } = await pdfLib(), doc = await loadPdf(buffer), indexes = parseRange(spec, doc.getPageCount()), out = await PDFDocument.create();
  for (const page of await out.copyPages(doc, indexes)) out.addPage(page);
  return { bytes: Buffer.from(await out.save()), pages: indexes.length };
}
async function pdfRotate(buffer, degrees) {
  if (![90, 180, 270].includes(degrees)) throw new UserError('Gire em 90, 180 ou 270 graus.');
  const { degrees: deg } = await pdfLib(), doc = await loadPdf(buffer);
  for (const page of doc.getPages()) page.setRotation(deg((page.getRotation().angle + degrees) % 360));
  return { bytes: Buffer.from(await doc.save()), pages: doc.getPageCount() };
}
async function pdfCompress(buffer) { const doc = await loadPdf(buffer); const bytes = Buffer.from(await doc.save({ useObjectStreams: true })); return { bytes, before: buffer.length, after: bytes.length, pages: doc.getPageCount() }; }
async function pdfFromText(text) {
  const { PDFDocument, StandardFonts, rgb } = await pdfLib(), doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ok = new Map(), safe = ch => { if (!ok.has(ch)) { try { font.encodeText(ch); ok.set(ch, ch); } catch { ok.set(ch, '?'); } } return ok.get(ch); };
  const size = 11, lead = 15, margin = 56, width = 595 - margin * 2;
  let page = doc.addPage([595, 842]), y = 842 - margin;
  const put = (line, f = font, s = size) => { if (y < margin) { page = doc.addPage([595, 842]); y = 842 - margin; } page.drawText(line, { x: margin, y, size: s, font: f, color: rgb(0.05, 0.05, 0.05) }); y -= s === size ? lead : s + 8; };
  for (const raw of String(text).split(/\r?\n/).slice(0, 3000)) {
    const heading = /^#\s+(.*)$/.exec(raw), line = [...(heading ? heading[1] : raw)].map(safe).join(''), f = heading ? bold : font, s = heading ? 16 : size;
    let current = '';
    for (const word of line.split(/\s+/)) {
      const next = current ? current + ' ' + word : word;
      if (f.widthOfTextAtSize(next, s) > width && current) { put(current, f, s); current = word; } else current = next;
    }
    put(current, f, s);
    if (doc.getPageCount() > LIMITS.pdfPages) throw new UserError('O texto passaria do limite de páginas.');
  }
  doc.setTitle('Documento do Lobo Bot'); doc.setProducer('Lobo Bot');
  return { bytes: Buffer.from(await doc.save()), pages: doc.getPageCount() };
}

// ── QR (ler) e código de barras (criar) ──
async function readQr(imageBuffer) {
  const sharp = require('sharp'), jsQR = require('jsqr');
  for (const width of [1000, 600, 1600]) {
    const { data, info } = await sharp(imageBuffer, { limitInputPixels: LIMITS.image }).rotate().resize({ width, withoutEnlargement: width !== 1600 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const found = jsQR(new Uint8ClampedArray(data), info.width, info.height, { inversionAttempts: 'attemptBoth' });
    if (found?.data) return found.data;
  }
  return null;
}
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const flip = bits => [...bits].map(b => (b === '1' ? '0' : '1')).join('');
const eanCheck = digits12 => (10 - ([...digits12].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10;
function eanBits(input) {
  const digits = String(input).replace(/\s+/g, '');
  if (!/^\d{12,13}$/.test(digits)) throw new UserError('EAN-13 precisa de 12 ou 13 números.');
  const check = eanCheck(digits.slice(0, 12));
  if (digits.length === 13 && Number(digits[12]) !== check) throw new UserError(`Dígito verificador errado: o último número deveria ser ${check}.`);
  const full = digits.slice(0, 12) + check, parity = EAN_PARITY[Number(full[0])];
  let bits = '101';
  for (let i = 1; i <= 6; i++) { const l = EAN_L[Number(full[i])]; bits += parity[i - 1] === 'L' ? l : [...flip(l)].reverse().join(''); }
  bits += '01010';
  for (let i = 7; i <= 12; i++) bits += flip(EAN_L[Number(full[i])]);
  return { bits: bits + '101', label: full };
}
const C39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn', A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn', K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn', U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', $: 'nwnwnwnnn', '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn' };
function code39Bits(input) {
  const text = String(input).toUpperCase();
  if (!/^[0-9A-Z\-. $/+%]{1,30}$/.test(text)) throw new UserError('Code 39 aceita letras sem acento, números e - . espaço $ / + % (até 30 caracteres).');
  let bits = '';
  for (const ch of `*${text}*`) { [...C39[ch]].forEach((w, i) => { bits += (i % 2 === 0 ? '1' : '0').repeat(w === 'w' ? 3 : 1); }); bits += '0'; }
  return { bits: bits.slice(0, -1), label: text };
}
async function barcodePng(input) {
  const sharp = require('sharp'), value = String(input).trim();
  const { bits, label } = /^\d{12,13}$/.test(value.replace(/\s+/g, '')) ? eanBits(value) : code39Bits(value);
  const module_ = 3, quiet = 36, width = bits.length * module_ + quiet * 2, height = 220;
  const bars = []; let run = 0;
  for (let i = 0; i <= bits.length; i++) { if (bits[i] === '1') run++; else { if (run) bars.push(`<rect x="${quiet + (i - run) * module_}" y="20" width="${run * module_}" height="150" fill="#000"/>`); run = 0; } }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#fff"/>${bars.join('')}<text x="${width / 2}" y="200" font-family="monospace" font-size="22" text-anchor="middle" fill="#000">${esc(label)}</text></svg>`;
  return { png: await sharp(Buffer.from(svg)).png().toBuffer(), label, kind: /^\d{12,13}$/.test(value.replace(/\s+/g, '')) ? 'EAN-13' : 'Code 39', bits };
}

// ── criativo (sharp) ──
async function watermark(buffer, text) {
  const sharp = require('sharp'), image = sharp(buffer, { limitInputPixels: LIMITS.image }).rotate(), meta = await image.metadata();
  const w = Math.min(meta.width || 1000, 2000), base = await image.resize({ width: w, withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const size = Math.max(18, Math.round(base.info.width / 22)), label = esc(clean(text, 40));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${base.info.width}" height="${base.info.height}"><text x="${base.info.width - size}" y="${base.info.height - size}" font-family="sans-serif" font-size="${size}" font-weight="bold" text-anchor="end" fill="#ffffff" fill-opacity="0.75" stroke="#000000" stroke-opacity="0.45" stroke-width="${Math.max(1, size / 14)}">${label}</text></svg>`;
  return sharp(base.data).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 88 }).toBuffer();
}
async function banner(text) {
  const sharp = require('sharp'), lines = clean(text, 80).split(/\s*\|\s*/).slice(0, 2).map(esc), main = lines[0] || '', sub = lines[1] || '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050805"/><stop offset="1" stop-color="#0d2415"/></linearGradient></defs><rect width="1200" height="400" fill="url(#g)"/><rect x="14" y="14" width="1172" height="372" rx="22" fill="none" stroke="#39ff14" stroke-opacity="0.7" stroke-width="3"/><text x="600" y="${sub ? 200 : 225}" font-family="sans-serif" font-size="${main.length > 24 ? 64 : 90}" font-weight="bold" text-anchor="middle" fill="#39ff14">${main}</text>${sub ? `<text x="600" y="290" font-family="sans-serif" font-size="42" text-anchor="middle" fill="#d6ffd0">${sub}</text>` : ''}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
async function sharpen(buffer) { const sharp = require('sharp'); return sharp(buffer, { limitInputPixels: LIMITS.image }).rotate().median(3).sharpen({ sigma: 1.2, m1: 1, m2: 2 }).jpeg({ quality: 92 }).toBuffer(); }
async function enlarge(buffer) {
  const sharp = require('sharp'), meta = await sharp(buffer, { limitInputPixels: LIMITS.image }).metadata();
  const factor = Math.min(2, 2400 / Math.max(meta.width || 1, meta.height || 1));
  if (factor < 1.05) throw new UserError('Essa imagem já é grande; não ampliei.');
  return sharp(buffer, { limitInputPixels: LIMITS.image }).rotate().resize({ width: Math.round(meta.width * factor), kernel: 'lanczos3' }).sharpen({ sigma: 0.8 }).jpeg({ quality: 92 }).toBuffer();
}
async function collage(buffers) {
  const sharp = require('sharp'), n = buffers.length, cols = n <= 2 ? n : 2, rows = Math.ceil(n / cols), cell = 600;
  const tiles = await Promise.all(buffers.map(b => sharp(b, { limitInputPixels: LIMITS.image }).rotate().resize(cell, cell, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer()));
  return sharp({ create: { width: cols * cell + (cols + 1) * 8, height: rows * cell + (rows + 1) * 8, channels: 3, background: '#0a0f0a' } })
    .composite(tiles.map((input, i) => ({ input, left: 8 + (i % cols) * (cell + 8), top: 8 + Math.floor(i / cols) * (cell + 8) }))).jpeg({ quality: 88 }).toBuffer();
}

// ── comandos ──
function createOfficeCommands({ read, now = Date.now, queue, featureOn = () => true } = {}) {
  const { card, command } = require('../ui/text');
  const reply = (sock, ctx, text) => sock.sendMessage(ctx.jid, { text }, { quoted: ctx.msg });
  const pre = ctx => ctx.PREFIX || '!';
  const argv = ctx => (ctx.args || []).map(String);
  const rest = ctx => String(ctx.argText ?? argv(ctx).join(' ')).trim();
  const afterWord = ctx => rest(ctx).replace(/^\S+\s*/, '');
  const staged = new Map(); // `${tipo}|${pessoa}` → { items: [{buffer,name}], expires }
  const kb = n => `${Math.max(1, Math.round(n / 1024))} KB`;
  const sendDoc = (sock, ctx, buffer, fileName, mimetype, caption) => sock.sendMessage(ctx.jid, { document: buffer, mimetype, fileName, caption }, { quoted: ctx.msg });
  const guard = fn => async (sock, ctx) => {
    if (ctx.isGroup && !featureOn(ctx.jid, 'loboescritorio')) return reply(sock, ctx, `⏸️ O Lobo Office está desligado neste grupo. Admin: ${pre(ctx)}loboescritorio on`);
    try { return await queue.run('office', () => fn(sock, ctx)); }
    catch (error) {
      if (error instanceof UserError || /^(Responda|Limite|Fila ocupada|Muitos comandos)/.test(String(error?.message))) return reply(sock, ctx, `❌ ${error.message}`);
      try { require('../config/logger').logger.error({ component: 'office', code: error?.code, name: error?.name }, 'Lobo Office: falha inesperada'); } catch { /* sem logger */ }
      return reply(sock, ctx, '❌ Não consegui concluir com esse arquivo agora. Confira se ele não está corrompido e tente de novo.');
    }
  };
  const sweep = () => { for (const [key, v] of staged) if (v.expires <= now()) staged.delete(key); };
  const stageOf = (kind, ctx) => { sweep(); const key = `${kind}|${ctx.jid}|${ctx.sender}`; if (!staged.has(key)) staged.set(key, { items: [], expires: now() + LIMITS.stageTtl }); const s = staged.get(key); s.expires = now() + LIMITS.stageTtl; return { key, ...s, s }; };
  const total = items => items.reduce((a, i) => a + i.buffer.length, 0);
  const docName = ctx => { try { return String(read.source(ctx).message?.documentMessage?.fileName || ''); } catch { return ''; } };
  const getFile = (ctx, kind) => read.receive(ctx, kind);

  const pdf = guard(async (sock, ctx) => {
    const p = pre(ctx), args = argv(ctx), action = fold(args[0]);
    if (['criar', 'novo', 'texto'].includes(action)) {
      const text = afterWord(ctx).slice(0, 20000);
      if (!text.trim()) return reply(sock, ctx, `Use ${command(p + 'pdf criar texto do documento')} (linha começando com "# " vira título).`);
      const out = await pdfFromText(text);
      return sendDoc(sock, ctx, out.bytes, 'documento.pdf', 'application/pdf', `📄 PDF criado: ${out.pages} página(s), ${kb(out.bytes.length)}.`);
    }
    if (['add', 'adicionar'].includes(action)) {
      const buffer = await getFile(ctx, 'document'), s = stageOf('pdf', ctx);
      await pdfInfo(buffer);
      if (s.items.length >= LIMITS.pdfStaged) throw new UserError(`No máximo ${LIMITS.pdfStaged} PDFs por junção.`);
      if (total(s.items) + buffer.length > LIMITS.stagedTotal) throw new UserError('Os PDFs guardados passariam de 32 MB no total.');
      s.items.push({ buffer }); return reply(sock, ctx, `📎 PDF ${s.items.length} guardado por 10 min. Mande ${command(p + 'pdf juntar')} quando tiver todos.`);
    }
    if (['juntar', 'merge', 'unir'].includes(action)) {
      const s = stageOf('pdf', ctx);
      if (s.items.length < 2) throw new UserError(`Guarde ao menos 2 PDFs primeiro: responda a cada PDF com ${p}pdf add.`);
      const out = await pdfMerge(s.items.map(i => i.buffer)); staged.delete(s.key);
      return sendDoc(sock, ctx, out.bytes, 'juntado.pdf', 'application/pdf', `📄 ${s.items.length} PDFs juntados: ${out.pages} página(s), ${kb(out.bytes.length)}.`);
    }
    if (['limpar', 'cancelar'].includes(action)) { staged.delete(stageOf('pdf', ctx).key); return reply(sock, ctx, '🧹 PDFs guardados descartados.'); }
    const buffer = await getFile(ctx, 'document').catch(() => { throw new UserError(`Responda a um PDF com ${p}pdf info, dividir 1-3, girar 90 ou comprimir.`); });
    if (['dividir', 'split', 'extrair'].includes(action)) { const out = await pdfSplit(buffer, args.slice(1).join('')); return sendDoc(sock, ctx, out.bytes, 'paginas.pdf', 'application/pdf', `✂️ ${out.pages} página(s) extraída(s).`); }
    if (['girar', 'rotacionar'].includes(action)) { const out = await pdfRotate(buffer, Number(args[1] || 90)); return sendDoc(sock, ctx, out.bytes, 'girado.pdf', 'application/pdf', `🔄 ${out.pages} página(s) giradas.`); }
    if (['comprimir', 'otimizar'].includes(action)) {
      const out = await pdfCompress(buffer);
      return sendDoc(sock, ctx, out.bytes, 'otimizado.pdf', 'application/pdf', `🗜️ ${kb(out.before)} → ${kb(out.after)}${out.after >= out.before ? ' (sem ganho: o arquivo já estava enxuto; não recomprimo imagens)' : ''}.`);
    }
    const info = await pdfInfo(buffer);
    return reply(sock, ctx, card('📄 PDF', [`Páginas: *${info.pages}*`, `Tamanho: *${kb(info.bytes)}*`, ...(info.title ? [`Título: ${clean(info.title, 60)}`] : []), `_${p}pdf dividir 1-3 • girar 90 • comprimir • add + juntar • criar texto_`], { formatNumbers: false }));
  });

  const zip = guard(async (sock, ctx) => {
    const p = pre(ctx), args = argv(ctx), buffer = await getFile(ctx, 'document').catch(() => { throw new UserError(`Responda a um arquivo ZIP com ${p}zip (lista) ou ${p}zip ver N.`); });
    if (buffer.length > LIMITS.file) throw new UserError('ZIP grande demais (limite de 16 MB).');
    const { entries, declared } = readZip(buffer);
    if (fold(args[0]) === 'ver') {
      const entry = entries[Number(args[1]) - 1];
      if (!entry) throw new UserError('Número inválido. Veja a lista com ' + p + 'zip.');
      const text = zipEntryData(buffer, entry).toString('utf8').replace(/\u0000/g, '');
      return reply(sock, ctx, `📦 *${clean(entry.name, 80)}*\n${text.slice(0, LIMITS.textOut)}${text.length > LIMITS.textOut ? '\n…' : ''}`);
    }
    const bad = entries.filter(e => e.unsafe).length, sus = entries.filter(e => e.suspicious).length;
    return reply(sock, ctx, card('📦 CONTEÚDO DO ZIP', [`${entries.length} item(ns) • ${Math.round(declared / 1024)} KB descompactado`, ...entries.slice(0, 30).map((e, i) => `${i + 1}. ${e.dir ? '📁' : '📄'} ${clean(e.name, 50)}${e.unsafe ? ' ⚠️caminho perigoso' : ''}${e.encrypted ? ' 🔒' : ''}`), ...(entries.length > 30 ? [`… e mais ${entries.length - 30}`] : []),
      ...(bad ? [`⚠️ ${bad} item(ns) com caminho perigoso (../ ou absoluto): *não extraia* esse ZIP em lugar nenhum.`] : []), ...(sus ? [`⚠️ ${sus} item(ns) com compressão suspeita (possível zip bomb).`] : []), `_Nada foi extraído para o disco. ${p}zip ver N lê um texto pequeno._`], { formatNumbers: false }));
  });

  const lerqr = guard(async (sock, ctx) => {
    const buffer = await getFile(ctx, 'image').catch(() => { throw new UserError(`Responda a uma imagem com o QR code usando ${pre(ctx)}lerqr.`); });
    const text = await readQr(buffer);
    if (!text) throw new UserError('Não encontrei um QR code legível nessa imagem. Tente uma foto mais nítida e de frente.');
    const shown = clean(text, 500), link = /^https?:\/\//i.test(shown);
    return reply(sock, ctx, `🔳 *QR lido:*\n${shown}${link ? '\n\n⚠️ _É um link. Eu não abri: confira o endereço antes de tocar._' : ''}`);
  });

  const codigobarras = guard(async (sock, ctx) => {
    const text = rest(ctx);
    if (!text) return reply(sock, ctx, `📊 Use ${command(pre(ctx) + 'codigobarras 7891234567895')} (EAN-13: 12 ou 13 números) ou ${command(pre(ctx) + 'codigobarras PEDIDO-123')} (Code 39).`);
    const out = await barcodePng(text);
    return sock.sendMessage(ctx.jid, { image: out.png, caption: `📊 *${out.kind}:* ${out.label}\n_Gerado conforme a especificação; confira com um leitor antes de imprimir em escala._` }, { quoted: ctx.msg });
  });

  const docx = guard(async (sock, ctx) => {
    const text = rest(ctx).slice(0, 30000);
    if (!text) return reply(sock, ctx, `Use ${command(pre(ctx) + 'docx # Título\\nTexto do documento')} (linha com "# " vira título).`);
    const bytes = makeDocx(text);
    return sendDoc(sock, ctx, bytes, 'documento.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', `📝 Documento Word criado (${kb(bytes.length)}).`);
  });
  const xlsx = guard(async (sock, ctx) => {
    const rows = parseTable(rest(ctx).slice(0, 30000));
    if (!rows.length) return reply(sock, ctx, `Use ${command(pre(ctx) + 'xlsx Nome;Valor\\nPão;5,50')} (separe colunas por ; , | ou tab e linhas por quebra de linha).`);
    const bytes = makeXlsx(rows);
    return sendDoc(sock, ctx, bytes, 'planilha.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `📊 Planilha criada: ${rows.length} linha(s) (${kb(bytes.length)}). Textos ficam como texto, nunca como fórmula.`);
  });
  const lerdoc = guard(async (sock, ctx) => {
    const buffer = await getFile(ctx, 'document').catch(() => { throw new UserError(`Responda a um docx, xlsx, pptx, txt ou csv com ${pre(ctx)}lerdoc.`); });
    if (buffer.length > LIMITS.file) throw new UserError('Arquivo grande demais (limite de 16 MB).');
    const text = readOffice(buffer, docName(ctx)).replace(/\u0000/g, '').trim();
    if (!text) throw new UserError('Não achei texto nesse arquivo.');
    await reply(sock, ctx, `📖 *Texto do arquivo:*\n${text.slice(0, LIMITS.textOut)}${text.length > LIMITS.textOut ? '\n…' : ''}`);
    if (text.length > LIMITS.textOut) await sendDoc(sock, ctx, Buffer.from(text.slice(0, 200_000)), 'texto.txt', 'text/plain', '📎 Texto completo (até 200 mil caracteres).');
  });

  const image = (name, fn, caption) => guard(async (sock, ctx) => {
    const buffer = await getFile(ctx, 'image').catch(() => { throw new UserError(`Responda a uma imagem com ${pre(ctx)}${name}.`); });
    return sock.sendMessage(ctx.jid, { image: await fn(buffer, rest(ctx)), caption }, { quoted: ctx.msg });
  });
  const marcadagua = image('marcadagua texto', (buffer, text) => { if (!clean(text, 40)) throw new UserError('Responda a uma imagem com !marcadagua seu texto.'); return watermark(buffer, text); }, '🖼️ Marca d\'água aplicada.');
  const nitidez = image('nitidez', buffer => sharpen(buffer), '✨ Ruído reduzido e nitidez aumentada (filtro, não IA).');
  const ampliar = image('ampliar', buffer => enlarge(buffer), '🔎 Imagem ampliada (Lanczos; não é IA, não inventa detalhes).');
  const bannerCmd = guard(async (sock, ctx) => {
    const text = rest(ctx);
    if (!text) return reply(sock, ctx, `Use ${command(pre(ctx) + 'banner Título | subtítulo')}.`);
    return sock.sendMessage(ctx.jid, { image: await banner(text), caption: '🎨 Banner pronto.' }, { quoted: ctx.msg });
  });
  const colagem = guard(async (sock, ctx) => {
    const p = pre(ctx), action = fold(argv(ctx)[0]), s = stageOf('img', ctx);
    if (['limpar', 'cancelar'].includes(action)) { staged.delete(s.key); return reply(sock, ctx, '🧹 Imagens guardadas descartadas.'); }
    if (action === 'add' || action === 'adicionar') {
      const buffer = await getFile(ctx, 'image');
      if (s.items.length >= 4) throw new UserError('No máximo 4 imagens na colagem.');
      if (total(s.items) + buffer.length > LIMITS.stagedTotal) throw new UserError('As imagens guardadas passariam de 32 MB.');
      s.items.push({ buffer }); return reply(sock, ctx, `🖼️ Imagem ${s.items.length}/4 guardada por 10 min. ${command(p + 'colagem')} monta; ${command(p + 'colagem add')} guarda outra.`);
    }
    if (s.items.length < 2) throw new UserError(`Guarde de 2 a 4 imagens: responda a cada uma com ${p}colagem add e depois mande ${p}colagem.`);
    const out = await collage(s.items.map(i => i.buffer)); staged.delete(s.key);
    return sock.sendMessage(ctx.jid, { image: out, caption: `🧩 Colagem com ${s.items.length} imagens.` }, { quoted: ctx.msg });
  });

  return { pdf, zip, lerqr, codigobarras, docx, xlsx, lerdoc, marcadagua, nitidez, ampliar, banner: bannerCmd, colagem };
}

function registerOfficeCommands(r) {
  const { KeyedQueue } = require('../core/keyed-queue');
  const c = createOfficeCommands({ read: require('../commands/local-media'), queue: new KeyedQueue({ maxKeys: 1, maxPending: 4 }), featureOn: (chat, id) => require('./community').featureOn(chat, id) });
  const def = (name, description, usage, handler, extra = {}) => r({ name, category: 'escritorio', description, usage, example: usage, handler, cooldown: 4000, ...extra });
  def('pdf', 'PDF: info, juntar, dividir, girar, comprimir, criar', '!pdf dividir 1-3 (respondendo a um PDF)', c.pdf, { aliases: ['pdfs', 'docpdf'] });
  def('zip', 'Ver o conteúdo de um ZIP sem extrair (anti zip bomb)', '!zip (respondendo a um ZIP)', c.zip, { aliases: ['zipinfo', 'listarzip', 'abrirzip'] });
  def('lerqr', 'Ler um QR code de uma imagem', '!lerqr (respondendo a uma imagem)', c.lerqr, { aliases: ['qrler', 'lerqrcode', 'escanearqr'] });
  def('codigobarras', 'Gerar código de barras EAN-13 ou Code 39', '!codigobarras 7891234567895', c.codigobarras, { aliases: ['barcode', 'ean13', 'codbarras'] });
  def('docx', 'Criar documento Word a partir de texto', '!docx # Título\\nTexto', c.docx, { aliases: ['word', 'criardoc'] });
  def('xlsx', 'Criar planilha a partir de uma tabela de texto', '!xlsx Nome;Valor\\nPão;5,50', c.xlsx, { aliases: ['planilha', 'excel', 'criarplanilha'] });
  def('lerdoc', 'Ler o texto de docx, xlsx, pptx, txt ou csv', '!lerdoc (respondendo ao arquivo)', c.lerdoc, { aliases: ['lerarquivo', 'extrairtexto'] });
  def('marcadagua', 'Colocar marca d\'água numa imagem', '!marcadagua @meunome (respondendo a uma imagem)', c.marcadagua, { aliases: ['watermark', 'marcadágua'] });
  def('nitidez', 'Reduzir ruído e aumentar nitidez', '!nitidez (respondendo a uma imagem)', c.nitidez, { aliases: ['melhorarfoto', 'denoise'] });
  def('ampliar', 'Ampliar imagem em até 2x (sem IA)', '!ampliar (respondendo a uma imagem)', c.ampliar, { aliases: ['upscale', 'aumentarfoto'] });
  def('banner', 'Gerar banner com texto (preto e verde neon)', '!banner Título | subtítulo', c.banner, { aliases: ['capatexto', 'bannertexto'] });
  def('colagem', 'Montar colagem de 2 a 4 imagens', '!colagem add (em cada imagem) e depois !colagem', c.colagem, { aliases: ['collage', 'juntarfotos'] });
}

module.exports = { LIMITS, UserError, crc32, readZip, zipEntryData, writeZip, makeDocx, makeXlsx, parseTable, readOffice, parseRange, pdfInfo, pdfMerge, pdfSplit, pdfRotate, pdfCompress, pdfFromText, readQr, eanBits, eanCheck, code39Bits, C39, barcodePng, watermark, banner, sharpen, enlarge, collage, createOfficeCommands, registerOfficeCommands };
