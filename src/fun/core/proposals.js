'use strict';

// Requests that need an answer (!aceitar / !recusar). The interactions own the
// first kinds; other domains (card trades, arena invitations) plug their own
// handlers in here instead of changing the answering commands.
const handlers = new Map();

function register(kind, handler) {
  if (handlers.has(kind)) throw Error('Tipo de pedido já registrado: ' + kind);
  if (typeof handler?.accept !== 'function' || typeof handler?.decline !== 'function') throw Error('Pedido precisa de accept e decline: ' + kind);
  handlers.set(kind, handler);
}
// "arena:velha" is handled by the "arena" handler.
const find = kind => handlers.get(kind) || handlers.get(String(kind).split(':')[0]) || null;

module.exports = { register, find };
