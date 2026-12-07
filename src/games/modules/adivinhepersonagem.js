'use strict';
module.exports = require('../clue-game').createClueGame({ id: 'adivinhepersonagem', title: '🎭 ADIVINHE O PERSONAGEM', description: 'Descubra o personagem por pistas originais', noun: 'personagem', bank: require('../banks/personagens') });
