'use strict';
// Identidade do jogador-fantasma do bot (sem acesso a banco, para poder ser usada em qualquer consulta).
// O número tem 14 noves: nenhum país usa o código +999, então nunca é uma pessoa real.
const JID = '99999999999999@s.whatsapp.net';
const NICK = 'Grim';
const TITLE = '👻 Lobo Fantasma';
const STRATEGY = Object.freeze({ attack: 40, defense: 30, counter: 30 });
const REBORN_WOLVES = 40;
const RAID_EVERY_MS = 5 * 60 * 1000;
// O fantasma nunca leva nem dá muito dinheiro: o prêmio contra ele é um agrado, não uma fonte de renda.
const PRIZE = Object.freeze({ min: 10, spread: 15 });

const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ALIASES = new Set(['grim', 'lob', 'fantasma', 'lobo fantasma', 'lobofantasma', 'fenrir', 'sombra', JID.split('@')[0]]);

const isGhost = jid => typeof jid === 'string' && jid.replace(/:\d+@/, '@').replace(/@c\.us$/, '@s.whatsapp.net') === JID;
const matchNick = text => ALIASES.has(fold(text));

module.exports = { JID, NICK, TITLE, STRATEGY, REBORN_WOLVES, RAID_EVERY_MS, PRIZE, isGhost, matchNick, fold };
