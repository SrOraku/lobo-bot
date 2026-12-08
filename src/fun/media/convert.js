'use strict';

// Makes any downloaded media something WhatsApp plays: animations become short
// silent MP4 loops, photos stay photos (resized), nothing else gets through.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAX_VIDEO_SECONDS = 8;
const MAX_SIDE = 480;

function ffmpegMp4(input, output) {
  const ffmpeg = require('fluent-ffmpeg');
  ffmpeg.setFfmpegPath(require('@ffmpeg-installer/ffmpeg').path);
  return new Promise((resolve, reject) => {
    ffmpeg(input).inputOptions(['-t', String(MAX_VIDEO_SECONDS)]).noAudio()
      .outputOptions(['-vf', `scale='min(${MAX_SIDE},iw)':-2,format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '29', '-movflags', '+faststart'])
      .format('mp4').on('end', resolve).on('error', reject).save(output);
  });
}

async function toMp4(buffer, { encode = ffmpegMp4, temporaryRoot = os.tmpdir() } = {}) {
  const directory = fs.mkdtempSync(path.join(temporaryRoot, 'lobo-fun-media-'));
  try {
    const input = path.join(directory, 'input'), output = path.join(directory, 'out.mp4');
    fs.writeFileSync(input, buffer);
    await encode(input, output);
    const result = fs.readFileSync(output);
    if (!result.length) throw Object.assign(Error('Conversão vazia.'), { code: 'FUN_MEDIA_CONVERT' });
    return result;
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

// Static pictures: right-side-up, at most 960 px wide, JPEG unless it needs transparency.
async function normalizeImage(buffer) {
  const sharp = require('sharp');
  const base = sharp(buffer, { limitInputPixels: 40_000_000, animated: false }).rotate().resize({ width: 960, withoutEnlargement: true });
  const meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
  return meta.hasAlpha ? { buffer: await base.png().toBuffer(), extension: '.png' } : { buffer: await base.jpeg({ quality: 82 }).toBuffer(), extension: '.jpg' };
}

const ANIMATED = new Set(['image/gif', 'video/mp4', 'video/webm', 'video/ogg', 'application/ogg']);

// → { buffer, extension, kind } ready to be cached and sent.
async function prepare(buffer, contentType, hint, options = {}) {
  if (ANIMATED.has(contentType) || hint === 'video' || hint === 'gif') return { buffer: await toMp4(buffer, options), extension: '.mp4', kind: 'video' };
  const image = await normalizeImage(buffer);
  return { ...image, kind: 'image' };
}

module.exports = { prepare, toMp4, normalizeImage, MAX_VIDEO_SECONDS };
