'use strict';

const { createHash, randomInt } = require('node:crypto');

// Real randomness for sorteios.
const secure = () => randomInt(1_000_000) / 1_000_000;

// Deterministic stream: the same seed always yields the same numbers, so a
// meter shows the same result for the same person during the whole day.
function seeded(seed) {
  let counter = 0, block = Buffer.alloc(0), cursor = 0;
  return () => {
    if (cursor + 4 > block.length) { block = createHash('sha256').update(String(seed) + '|' + counter++).digest(); cursor = 0; }
    const value = block.readUInt32BE(cursor);
    cursor += 4;
    return value / 4_294_967_296;
  };
}

const pick = (list, rng = secure) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
function shuffle(list, rng = secure) {
  const copy = [...list];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(rng() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}
const between = (low, high, rng = secure) => low + Math.floor(rng() * (high - low + 1));

module.exports = { secure, seeded, pick, shuffle, between };
