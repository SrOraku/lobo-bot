'use strict';

// Registro das brincadeiras coletivas: cada arquivo exporta uma lista de motores com o mesmo contrato.
const ENGINES = [
  ...require('./party'),
  ...require('./social'),
  ...require('./mystery'),
  ...require('./rounds'),
  ...require('./tournament'),
].filter(Boolean);

const BY_ID = Object.freeze(Object.fromEntries(ENGINES.map(engine => [engine.id, engine])));
if (Object.keys(BY_ID).length !== ENGINES.length) throw Error('Brincadeira coletiva duplicada.');

module.exports = { ENGINES, BY_ID };
