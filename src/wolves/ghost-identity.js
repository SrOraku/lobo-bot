'use strict';
// Identidade do jogador-fantasma do bot (sem acesso a banco, para poder ser usada em qualquer consulta).
// O número tem 14 noves: nenhum país usa o código +999, então nunca é uma pessoa real.
const JID = '99999999999999@s.whatsapp.net';
// Vladren Noctis (antes: "Grim", "👻 Lobo Fantasma"): vampiro ancestral, NPC antagonista autônomo e líder do Clã Sanguis
// Noctis. Não é jogador humano nem fantasma; é controlado só pelo sistema do bot. O que o identifica no banco e nos
// comandos continua igual: o JID abaixo, o comando !fantasma e os apelidos antigos. Só nome, título e emoji mudaram.
const NICK = 'Vladren Noctis';
const EMOJI = '🦇';
const TITLE_TEXT = 'Soberano da Noite Eterna';
const CLAN = 'Clã Sanguis Noctis';
const TITLE = EMOJI + ' ' + TITLE_TEXT;
// Valores gravados no banco antes da reformulação: usados só para renomear a linha do fantasma (ver ghost.js).
const LEGACY = Object.freeze({ nick: 'Grim', title: '👻 Lobo Fantasma' });
const STRATEGY = Object.freeze({ attack: 40, defense: 30, counter: 30 });
const REBORN_WOLVES = 40;
const RAID_EVERY_MS = 5 * 60 * 1000;
// O fantasma nunca leva nem dá muito dinheiro: o prêmio contra ele é um agrado, não uma fonte de renda.
const PRIZE = Object.freeze({ min: 10, spread: 15 });

const fold = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Apelidos antigos continuam valendo (!perfil grim, !atacar grim): quem já usa não precisa aprender de novo.
const ALIASES = new Set(['vladren', 'vladren noctis', 'grim', 'lob', 'fantasma', 'lobo fantasma', 'lobofantasma', 'fenrir', 'sombra', JID.split('@')[0]]);

const isGhost = jid => typeof jid === 'string' && jid.replace(/:\d+@/, '@').replace(/@c\.us$/, '@s.whatsapp.net') === JID;
const matchNick = text => ALIASES.has(fold(text));

module.exports = { JID, NICK, EMOJI, TITLE, TITLE_TEXT, CLAN, LEGACY, STRATEGY, REBORN_WOLVES, RAID_EVERY_MS, PRIZE, isGhost, matchNick, fold };
