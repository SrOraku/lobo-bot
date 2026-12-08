'use strict';

// Conteúdo dos eventos da alcateia: o que vale ponto, metas dos desafios e missões, predefinições de eventos.
// Tudo é virtual: pontos, fichas de carta e troféus. Nada aqui mexe com economia, RPG ou dinheiro.
const W = (w, cap) => Object.freeze({ w, cap });

const KINDS = Object.freeze({
  desafiododia: { title: 'Desafio do Dia', emoji: '🎯', auto: true },
  desafiosemanal: { title: 'Desafio Semanal', emoji: '📅', auto: true },
  missao: { title: 'Missão Coletiva', emoji: '🤝', auto: true },
  temporada: { title: 'Temporada', emoji: '👑', auto: true },
  evento: { title: 'Evento Lobo', emoji: '🐺', auto: false },
  festival: { title: 'Festival da Alcateia', emoji: '🎪', auto: false },
  campeonato: { title: 'Campeonato Lobo', emoji: '🏟️', auto: false },
});

// Predefinições que o admin escolhe: cada uma diz quais ações valem pontos, quanto e o limite diário por pessoa.
const PRESETS = Object.freeze({
  duelos: { kind: 'evento', emoji: '⚔️', title: 'Semana dos Duelos', about: 'Vitórias na arena e nos duelos valem mais.', weights: { arena_vitorias: W(5, 10), arena_partidas: W(1, 15), duelos_vitorias: W(3, 10) } },
  mentes: { kind: 'evento', emoji: '🧠', title: 'Mentes Brilhantes', about: 'Quiz, enigmas e minijogos de raciocínio.', weights: { minijogos_vitorias: W(4, 15), minijogos_partidas: W(1, 15), coletiva_quizgrupo_vitorias: W(6, 5), coletiva_enigma_vitorias: W(6, 5) } },
  festa: { kind: 'evento', emoji: '🎉', title: 'Festa da Alcateia', about: 'Brincadeiras coletivas: jogar e vencer.', weights: { coletivas_jogadas: W(2, 15), coletivas_vitorias: W(5, 10) } },
  social: { kind: 'evento', emoji: '💞', title: 'Alcateia Unida', about: 'Interações, amizades e trocas de cartas.', weights: { interacoes_enviadas: W(1, 12), amizades: W(6, 3), trocas: W(3, 5) } },
  tudo: { kind: 'festival', emoji: '🎪', title: 'Festival da Alcateia', about: 'Tudo vale ponto: arena, minijogos, brincadeiras, interações e torneios.', weights: { arena_vitorias: W(3, 10), arena_partidas: W(1, 10), minijogos_vitorias: W(3, 10), coletivas_jogadas: W(1, 10), coletivas_vitorias: W(4, 10), interacoes_enviadas: W(1, 10), torneios_vencidos: W(15, 3), bingos: W(8, 3) } },
  liga: { kind: 'campeonato', emoji: '🏟️', title: 'Campeonato Lobo', about: 'Liga da arena: vitória 3 pontos, empate 1, derrota 0.', weights: { arena_vitorias: W(3, 12), arena_empates: W(1, 12) } },
});

// A temporada soma um pouco de tudo, com limite diário por tipo para ninguém ganhar na base do spam.
const SEASON_WEIGHTS = Object.freeze({
  arena_vitorias: W(4, 10), arena_partidas: W(1, 10), coletivas_vitorias: W(4, 10), coletivas_jogadas: W(1, 10), minijogos_vitorias: W(3, 10),
  interacoes_enviadas: W(1, 10), torneios_vencidos: W(15, 3), eventos_vitorias: W(10, 2), eventos_participados: W(2, 3),
});

const DAILY_GOALS = Object.freeze([
  { metric: 'coletivas_jogadas', target: 3, text: 'Participe de 3 brincadeiras coletivas' },
  { metric: 'coletivas_vitorias', target: 1, text: 'Vença 1 brincadeira coletiva' },
  { metric: 'minijogos_vitorias', target: 2, text: 'Vença 2 minijogos' },
  { metric: 'minijogos_partidas', target: 3, text: 'Jogue 3 minijogos' },
  { metric: 'arena_partidas', target: 2, text: 'Jogue 2 partidas na arena' },
  { metric: 'arena_vitorias', target: 1, text: 'Vença 1 partida na arena' },
  { metric: 'interacoes_enviadas', target: 3, text: 'Envie 3 interações para a galera' },
  { metric: 'medidores_usados', target: 3, text: 'Use 3 medidores' },
]);
const WEEKLY_GOALS = Object.freeze([
  { metric: 'coletivas_vitorias', target: 4, text: 'Vença 4 brincadeiras coletivas' },
  { metric: 'coletivas_jogadas', target: 10, text: 'Participe de 10 brincadeiras coletivas' },
  { metric: 'minijogos_vitorias', target: 8, text: 'Vença 8 minijogos' },
  { metric: 'arena_vitorias', target: 5, text: 'Vença 5 partidas na arena' },
  { metric: 'arena_partidas', target: 8, text: 'Jogue 8 partidas na arena' },
  { metric: 'interacoes_enviadas', target: 15, text: 'Envie 15 interações para a galera' },
]);
const MISSIONS = Object.freeze([
  { metric: 'coletivas_jogadas', per: 2, text: 'Juntos, joguem {n} brincadeiras coletivas' },
  { metric: 'arena_partidas', per: 2, text: 'Juntos, disputem {n} partidas na arena' },
  { metric: 'minijogos_partidas', per: 2, text: 'Juntos, joguem {n} minijogos' },
  { metric: 'interacoes_enviadas', per: 3, text: 'Juntos, enviem {n} interações carinhosas' },
]);

// O que cada tipo de evento entrega a quem sobe no pódio: troféus e fichas de carta (sempre virtuais).
const PODIUM = Object.freeze({
  evento: { trophies: ['campeao-do-evento'], tokens: [3, 2, 1] },
  festival: { trophies: ['campeao-do-festival'], tokens: [5, 3, 2] },
  campeonato: { trophies: ['campeao-do-campeonato'], tokens: [3, 2, 1] },
  temporada: { trophies: ['campeao-da-temporada', 'vice-da-temporada', 'terceiro-da-temporada'], tokens: [5, 3, 2] },
});
const GOAL_REWARDS = Object.freeze({ desafiododia: { tokens: 1, trophy: 'campeao-do-dia' }, desafiosemanal: { tokens: 3, trophy: 'campeao-da-semana' }, missao: { tokens: 2, trophy: 'missao-cumprida' } });
// Troféus que o admin pode entregar à mão pelo !premiacao (sempre registrados no histórico).
const MANUAL_TROPHIES = Object.freeze(['campeao-do-evento', 'campeao-do-festival', 'campeao-do-campeonato', 'missao-cumprida']);

const RECORD_METRICS = Object.freeze([
  ['arena_vitorias', '⚔️ Vitórias na arena'], ['coletivas_vitorias', '🎉 Vitórias em brincadeiras coletivas'], ['minijogos_vitorias', '🧩 Vitórias em minijogos'],
  ['torneios_vencidos', '🏆 Torneios vencidos'], ['bingos', '🎱 Bingos'], ['tesouros_achados', '💎 Tesouros encontrados'], ['interacoes_enviadas', '💞 Interações enviadas'],
]);

module.exports = { W, KINDS, PRESETS, SEASON_WEIGHTS, DAILY_GOALS, WEEKLY_GOALS, MISSIONS, PODIUM, GOAL_REWARDS, MANUAL_TROPHIES, RECORD_METRICS };
