'use strict';

// Animated sticker from a video of up to 30 seconds.
// The WebP must stay small enough for WhatsApp, so quality steps down a ladder.
// A short probe estimates the cost of the whole clip first: a heavy 30 s video
// is then encoded once at the right step instead of once per step.
const fs = require('node:fs');

const MAX_SECONDS = 30;
const BUDGET_BYTES = 800 * 1024;
const PROBE_SECONDS = 4;
const PROBE_MARGIN = 0.9;
const LADDER = Object.freeze([
  { fps: 15, size: 512, quality: 60 },
  { fps: 12, size: 512, quality: 50 },
  { fps: 10, size: 448, quality: 40 },
  { fps: 8, size: 384, quality: 32 },
  { fps: 6, size: 320, quality: 24 },
  { fps: 5, size: 256, quality: 18 },
].map(Object.freeze));

// `filters` (opcional, efeitos do !figefeito): `before` roda no vídeo original, `middle`
// depois da escala e `after` já no quadro final de 512 (ex.: reverse, com pouca memória).
function chain({ fps, size }, { before, middle, after } = {}) {
  return [before, `fps=${fps}`, `scale=${size}:${size}:force_original_aspect_ratio=decrease`, middle, `pad=${size}:${size}:-1:-1:color=0x00000000`, after].filter(Boolean).join(',');
}

function ffmpegEncoder(input, output, { fps, size, quality, seconds, filters }) {
  const ffmpeg = require('fluent-ffmpeg');
  ffmpeg.setFfmpegPath(require('@ffmpeg-installer/ffmpeg').path);
  return new Promise((resolve, reject) => {
    ffmpeg(input)
      .inputOptions(['-t', String(seconds)])
      .outputOptions([
        '-vf', chain({ fps, size }, filters),
        '-loop', '0', '-an', '-vsync', '0', '-quality', String(quality), '-compression_level', '4', '-preset', 'default',
      ])
      .toFormat('webp')
      .on('end', resolve).on('error', reject)
      .save(output);
  });
}

async function renderStickerVideo(input, output, { seconds, maxSeconds = MAX_SECONDS, budget = BUDGET_BYTES, encoder = ffmpegEncoder, ladder = LADDER, filters, ladderStart = 0 } = {}) {
  const known = Number.isFinite(seconds) && seconds > 0;
  const duration = Math.min(known ? seconds : maxSeconds, maxSeconds);
  const extra = filters ? { filters } : {};
  let index = Math.min(Math.max(0, ladderStart), ladder.length - 1);
  if (duration > PROBE_SECONDS) {
    const probe = output + '.probe.webp';
    try {
      for (; index < ladder.length - 1; index++) {
        await encoder(input, probe, { ...ladder[index], seconds: PROBE_SECONDS, ...extra });
        if (fs.statSync(probe).size * (duration / PROBE_SECONDS) <= budget * PROBE_MARGIN) break;
      }
    } finally { fs.rmSync(probe, { force: true }); }
  }
  for (; index < ladder.length; index++) {
    await encoder(input, output, { ...ladder[index], seconds: duration, ...extra });
    const bytes = fs.statSync(output).size;
    if (bytes <= budget) return { bytes, step: ladder[index], seconds: duration, truncated: known && seconds > maxSeconds };
  }
  throw Object.assign(Error('Vídeo pesado demais para virar figurinha; use um trecho menor.'), { code: 'STICKER_TOO_HEAVY' });
}

module.exports = { MAX_SECONDS, BUDGET_BYTES, PROBE_SECONDS, LADDER, renderStickerVideo, chain };
