'use strict';

// Audio (or the soundtrack of a video) as a WhatsApp voice note: mono Opus in OGG.
const fs = require('node:fs');

const MAX_SOUND_SECONDS = 20;

function ffmpegVoice(input, output, { seconds }) {
  const ffmpeg = require('fluent-ffmpeg');
  ffmpeg.setFfmpegPath(require('@ffmpeg-installer/ffmpeg').path);
  return new Promise((resolve, reject) => {
    ffmpeg(input)
      .inputOptions(['-t', String(seconds)])
      .noVideo().audioChannels(1).audioFrequency(48000).audioCodec('libopus').audioBitrate('32k')
      .outputOptions(['-application', 'voip'])
      .format('ogg')
      .on('end', resolve).on('error', reject)
      .save(output);
  });
}

// Duration of an Ogg Opus file from its last page (granule position) minus the pre-skip.
function opusSeconds(buffer) {
  const head = buffer.indexOf('OpusHead');
  const last = buffer.lastIndexOf('OggS');
  if (head < 0 || last < 0 || last + 14 > buffer.length || head + 12 > buffer.length) return null;
  const preSkip = buffer.readUInt16LE(head + 10), granule = buffer.readBigUInt64LE(last + 6);
  if (granule < 0n || granule > 2n ** 53n) return null;
  const seconds = (Number(granule) - preSkip) / 48000;
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 100) / 100 : null;
}

async function toVoiceNote(input, output, { seconds = MAX_SOUND_SECONDS, encoder = ffmpegVoice } = {}) {
  await encoder(input, output, { seconds });
  const audio = fs.readFileSync(output), duration = opusSeconds(audio);
  if (!duration) throw Object.assign(Error('Não consegui ler o áudio convertido.'), { code: 'VOICE_INVALID' });
  return { audio, seconds: duration };
}

module.exports = { MAX_SOUND_SECONDS, opusSeconds, toVoiceNote };
