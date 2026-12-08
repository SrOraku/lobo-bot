'use strict';

// Auxiliares dos motores de jogo da arena: tudo é puro e o estado é sempre JSON.
const NUM = Object.freeze(['0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣']);
const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
// Erros esperados de jogada (mensagem para o jogador). Outros erros continuam sendo falhas de verdade.
const bad = message => { throw Object.assign(Error(message), { arena: true }); };
const other = seat => 1 - seat;
// Inteiro em [0, n) a partir do sorteio [0,1) injetado.
const int = (rng, n) => Math.min(n - 1, Math.floor(rng() * n));
function shuffle(list, rng) { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = int(rng, i + 1); [out[i], out[j]] = [out[j], out[i]]; } return out; }
const win = (seat, reason) => ({ winner: seat, reason });
const draw = reason => ({ winner: null, reason });

module.exports = { NUM, fold, bad, other, int, shuffle, win, draw };
