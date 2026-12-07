'use strict';

// Os 16 jogos da arena. Cada motor é puro: recebe o estado (JSON), o lugar de quem joga e o texto do lance.
const { trivia, mathDuel, emojiDuel, riddleDuel, wordDuel } = require('./race');
const { corridalobos, corridacarros } = require('./corridas');

const ENGINES = Object.freeze([
  require('./velha'), require('./damas'), require('./xadrez'), require('./naval'), require('./ppt'), require('./conecte4'),
  trivia, require('./domino'), require('./uno'), corridalobos, corridacarros, mathDuel, emojiDuel, riddleDuel, wordDuel, require('./memes'),
]);
const BY_ID = Object.freeze(Object.fromEntries(ENGINES.map(engine => [engine.id, engine])));
for (const engine of ENGINES) for (const key of ['id', 'title', 'emoji', 'about', 'usage', 'create', 'view', 'move', 'turn']) if (!engine[key]) throw Error(`Motor ${engine.id} sem ${key}`);

module.exports = { ENGINES, BY_ID };
