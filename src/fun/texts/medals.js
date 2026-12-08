'use strict';

const { ALBUMS } = require('./cards');

// Medals are earned automatically from what a member did in the group.
// `need(facts)` receives { stat(metric), cards, topRarity, albums, friends }.
const MEDALS = Object.freeze([
  { id: 'primeira-brincadeira', emoji: '🐾', name: 'Primeira Brincadeira', title: 'Filhote Curioso', about: 'Usar um comando de brincadeira.', need: f => f.stat('participacao') >= 1 },
  { id: 'veterano-da-matilha', emoji: '🎖️', name: 'Veterano da Matilha', title: 'Veterano da Matilha', about: 'Usar 150 comandos de brincadeira.', need: f => f.stat('participacao') >= 150 },
  { id: 'sociavel', emoji: '💞', name: 'Lobo Sociável', title: 'Lobo Sociável', about: 'Enviar 25 interações.', need: f => f.stat('interacoes_enviadas') >= 25 },
  { id: 'queridinho', emoji: '🥰', name: 'Queridinho(a) do Grupo', title: 'Querido da Alcateia', about: 'Receber 25 interações.', need: f => f.stat('interacoes_recebidas') >= 25 },
  { id: 'amigo-do-bando', emoji: '🤝', name: 'Amigo do Bando', title: 'Amigo do Bando', about: 'Ter 5 amizades.', need: f => f.friends >= 5 },
  { id: 'duelista', emoji: '⚔️', name: 'Duelista', title: 'Duelista Honrado', about: 'Participar de 5 duelos.', need: f => f.stat('duelos') >= 5 },
  { id: 'mestre-dos-medidores', emoji: '📊', name: 'Mestre dos Medidores', title: 'Mestre dos Medidores', about: 'Consultar 25 medidores.', need: f => f.stat('medidores_usados') >= 25 },
  { id: 'colecionador', emoji: '🃏', name: 'Colecionador', title: 'Colecionador', about: 'Ter 10 cartas diferentes.', need: f => f.cards >= 10 },
  { id: 'grande-colecionador', emoji: '📚', name: 'Grande Colecionador', title: 'Grande Colecionador', about: 'Ter 40 cartas diferentes.', need: f => f.cards >= 40 },
  { id: 'cacador-de-lendas', emoji: '🟡', name: 'Caçador de Lendas', title: 'Caçador de Lendas', about: 'Tirar uma carta Lendária ou melhor.', need: f => f.topRarity >= 5 },
  { id: 'sortudo-divino', emoji: '✨', name: 'Toque Divino', title: 'Tocado pelos Deuses', about: 'Tirar uma carta Divina ou melhor.', need: f => f.topRarity >= 7 },
  { id: 'estreia-na-arena', emoji: '🏟️', name: 'Estreia na Arena', title: 'Gladiador Novato', about: 'Vencer uma partida da arena.', need: f => f.stat('arena_vitorias') >= 1 },
  { id: 'campeao-da-arena', emoji: '🏅', name: 'Campeão da Arena', title: 'Campeão da Arena', about: 'Vencer 15 partidas da arena.', need: f => f.stat('arena_vitorias') >= 15 },
  { id: 'cerebro', emoji: '🧠', name: 'Cérebro da Alcateia', title: 'Cérebro da Alcateia', about: 'Vencer 10 minijogos.', need: f => f.stat('minijogos_vitorias') >= 10 },
  { id: 'festeiro', emoji: '🎉', name: 'Festeiro', title: 'Alma da Festa', about: 'Participar de 5 brincadeiras coletivas.', need: f => f.stat('coletivas_jogadas') >= 5 },
  { id: 'eventos-1', emoji: '🗓️', name: 'Presença nos Eventos', title: 'Presença Garantida', about: 'Participar de 3 eventos da alcateia.', need: f => f.stat('eventos_participados') >= 3 },
  ...Object.entries(ALBUMS).map(([id, album]) => ({
    id: `album-${id}`, emoji: album.emoji, name: `Álbum completo: ${album.name}`, title: `Mestre de ${album.name}`, about: `Completar o álbum ${album.name}.`,
    need: f => f.albums.includes(id),
  })),
]);

// Trophies are given by events and championships (placement), not by counters.
const TROPHIES = Object.freeze([
  { id: 'campeao-do-dia', emoji: '🥇', name: 'Campeão do Dia', title: 'Campeão do Dia', about: 'Venceu o desafio do dia.' },
  { id: 'campeao-da-semana', emoji: '🏆', name: 'Campeão da Semana', title: 'Campeão da Semana', about: 'Venceu o desafio semanal.' },
  { id: 'campeao-do-torneio', emoji: '🏆', name: 'Campeão do Torneio', title: 'Campeão do Torneio', about: 'Venceu um torneio da alcateia.' },
  { id: 'campeao-lendario', emoji: '🐺', name: 'Campeão Lendário', title: 'Lenda da Alcateia', about: 'Venceu o torneio lendário.' },
  { id: 'campeao-da-temporada', emoji: '👑', name: 'Campeão da Temporada', title: 'Rei da Temporada', about: 'Terminou a temporada em primeiro lugar.' },
  { id: 'vice-da-temporada', emoji: '🥈', name: 'Vice da Temporada', title: 'Vice-campeão', about: 'Terminou a temporada em segundo lugar.' },
  { id: 'terceiro-da-temporada', emoji: '🥉', name: 'Pódio da Temporada', title: 'No Pódio', about: 'Terminou a temporada em terceiro lugar.' },
  { id: 'olimpico', emoji: '🏅', name: 'Medalha Olímpica', title: 'Olímpico da Alcateia', about: 'Subiu ao pódio nas olimpíadas.' },
  { id: 'missao-cumprida', emoji: '🎯', name: 'Missão Cumprida', title: 'Missão Cumprida', about: 'Ajudou o grupo a cumprir uma missão coletiva.' },
  { id: 'impostor-mestre', emoji: '🕵️', name: 'Mestre do Disfarce', title: 'Mestre do Disfarce', about: 'Venceu como impostor.' },
  { id: 'detetive-mestre', emoji: '🔎', name: 'Detetive Mestre', title: 'Detetive Mestre', about: 'Desvendou o mistério.' },
  { id: 'fuga-perfeita', emoji: '🗝️', name: 'Fuga Perfeita', title: 'Mestre da Fuga', about: 'Escapou da sala secreta.' },
  { id: 'campeao-do-evento', emoji: '🐺', name: 'Campeão do Evento', title: 'Campeão do Evento', about: 'Venceu um evento da alcateia.' },
  { id: 'campeao-do-festival', emoji: '🎪', name: 'Rei do Festival', title: 'Rei do Festival', about: 'Venceu o festival da alcateia.' },
  { id: 'campeao-do-campeonato', emoji: '🏟️', name: 'Campeão do Campeonato', title: 'Campeão da Liga', about: 'Venceu o campeonato da alcateia.' },
  { id: 'bingo-da-alcateia', emoji: '🎱', name: 'Bingo da Alcateia', title: 'Bingo!', about: 'Completou a cartela do bingo.' },
]);

const ALL = Object.freeze([...MEDALS.map(item => ({ ...item, kind: 'medalha' })), ...TROPHIES.map(item => ({ ...item, kind: 'trofeu' }))]);
const BY_ID = Object.freeze(Object.fromEntries(ALL.map(item => [item.id, item])));

module.exports = { MEDALS, TROPHIES, ALL, BY_ID };
