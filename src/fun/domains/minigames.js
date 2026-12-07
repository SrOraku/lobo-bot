'use strict';

// Minijogos individuais novos. O motor (sessões salvas, pontos, histórico, missões) é o
// arcade do bot; aqui eles ganham o interruptor "minijogos", o menu e as estatísticas.
const registry = require('../../games/registry');

const EMOJI = Object.freeze({
  termo: '🔤', adivinheemoji: '😀', adivinheanime: '🍥', adivinhefilme: '🎬', adivinhepersonagem: '🎭', charada: '🧩',
  logica: '🧠', labirinto: '🧭', sudoku: '🔢', verdadeirooufalso: '✅',
});
const HOW = Object.freeze({
  termo: '!termo iniciar [facil|normal|dificil] • depois !termo PALAVRA',
  adivinheemoji: '!adivinheemoji • depois !adivinheemoji RESPOSTA',
  adivinheanime: '!adivinheanime • depois !adivinheanime NOME',
  adivinhefilme: '!adivinhefilme • depois !adivinhefilme NOME',
  adivinhepersonagem: '!adivinhepersonagem • depois !adivinhepersonagem NOME',
  charada: '!charada • depois !charada RESPOSTA',
  logica: '!logica iniciar [facil|normal|dificil] • depois !logica NÚMERO',
  labirinto: '!labirinto iniciar [facil|normal|dificil] • depois !labirinto direita 3 baixo',
  sudoku: '!sudoku iniciar [facil|normal|dificil] • depois !sudoku A1 5',
  verdadeirooufalso: '!verdadeirooufalso • depois !verdadeirooufalso v ou f',
});

// Termina um jogo? Então a partida entra nas estatísticas do grupo (o resultado já foi gravado pelo arcade).
function play(id) {
  return async (fun, sock, ctx, me) => {
    const { createArcadeCommand } = require('../../commands/arcade');
    const { createArcade } = require('../../games/service');
    const repository = createArcade(fun.api.db, { now: fun.now, pick: limit => Math.floor(fun.random() * limit) });
    await createArcadeCommand(id, { repository })(sock, ctx);
    const row = fun.raw.prepare('SELECT won FROM phase1_arcade_results WHERE chat_jid=? AND event_id=?').get(ctx.jid, ctx.msg?.key?.id);
    if (!row) return;
    fun.store.bump(ctx.jid, me.key, 'minijogos_partidas');
    if (row.won) fun.store.bump(ctx.jid, me.key, 'minijogos_vitorias');
  };
}

function definitions() {
  return Object.keys(EMOJI).filter(id => registry.has(id)).map(id => {
    const game = registry.get(id);
    return { group: 'minijogos', feature: 'minijogos', name: id, aliases: game.aliases || [], emoji: EMOJI[id], description: game.description, usage: HOW[id].split(' • ')[0], groupOnly: true, cooldown: 0, run: play(id) };
  });
}

module.exports = { definitions, EMOJI, HOW };
