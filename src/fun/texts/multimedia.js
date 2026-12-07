'use strict';

// Captions and text fallbacks for the multimedia commands (used when no media is available).
const MEDIA_TEXT = Object.freeze({
  meme: ['Eu planejando acordar cedo vs. eu apertando "soneca" pela quinta vez. 🐺', 'Quando alguém diz "só 5 minutinhos" e a matilha já sabe que serão 50. ⏰', 'Eu: "vou comer só um biscoito". Os biscoitos: "interessante..." 🍪', 'Segunda-feira chegando e eu tentando fingir que não vi. 🙈', 'Quando o Wi-Fi cai bem na parte mais importante. 📶', 'Meu plano de hoje: sobreviver com dignidade e um café. ☕'],
  memegato: ['Quando o gato derruba o copo olhando nos seus olhos: "e daí?" 🐱', 'Gato às 3 da manhã: "hora de correr pela casa inteira!" 🌙', 'Ele não está dormindo, está só "recarregando a energia do mal". 😼', 'O dono: "sai da cama!" O gato: "quem vai me obrigar?" 🛏️'],
  memecachorro: ['Cachorro quando ouve a palavra "passeio": modo foguete ativado. 🐶', 'Quando você chega em casa e o cachorro te recebe como se você voltasse da guerra. 🐕', 'Ele sabe que você está comendo mesmo do outro lado da casa. 🍗', 'Cachorro: "só olhei". Meu sanduíche: "sumi". 🥪'],
  memelobo: ['Lobo-alfa às 7h da manhã: "ainda não, deixa eu uivar um pouquinho mais para a lua". 🐺', 'Quando a matilha decide sair e você ainda está procurando as chaves. 🔑', 'Meu espírito animal hoje: um lobo preguiçoso sob a lua. 🌙', 'Lobo solitário? Só até alguém abrir um pacote de biscoito. 🍪', 'O líder da matilha falou "vamos rápido" e todo mundo parou para fotografar a lua. 📸'],
  memeanime: ['Eu quando prometo "só mais um episódio": já é 4 da manhã. 🍙', 'Meu poder secreto: transformar soneca em ataque final. ⚡', 'Quando o personagem principal tem 2 minutos de fala e 20 de flashback. 🎬', 'Treinando meu grito de ataque no banho. 🚿'],
  motivacao: [],
  fallbackMedia: {
    giflobo: ['🐺 _Imagine um lobo sobre uma colina, uivando para uma lua enorme enquanto a neblina dança em volta..._', '🌕 _Uma matilha corre pela floresta nevada, silenciosa, sob as estrelas..._', '🐾 _Um filhote de lobo tropeça nas próprias patas e faz todo mundo rir..._'],
    gifanime: ['🎌 _Sem GIF de anime agora — imagine o personagem erguendo o punho e gritando "NUNCA DESISTO!" com o vento nos cabelos..._'],
    gifengracado: ['😂 _Imagine um filhote fazendo a maior pose dramática antes de tropeçar no próprio rabo..._'],
    fofura: ['🧸 _Um filhote de lobo dormindo em cima do sapato do dono. Fofura nível máximo._', '🐾 _Um gatinho tentando uivar como lobo e saindo um "miau" desafinado._'],
    paisagem: ['🏞️ _Uma floresta ao amanhecer, com neblina nas copas e um rio prateado ao fundo..._', '🏔️ _Montanhas nevadas sob a lua cheia, e um uivo distante ecoando no vale..._', '🌌 _Um céu cheio de estrelas sobre um lago calmo, sem uma ruga na água..._'],
    artealeatoria: ['🎨 _Uma pintura imaginária: uma matilha sob a lua, em tons de azul e prata, com pinceladas suaves._', '🖼️ _Um quadro de paisagem nevada, com um lobo solitário no centro e o céu em aquarela._'],
  },
});

module.exports = { MEDIA_TEXT };
