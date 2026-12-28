'use strict';
const { card, DIVIDER } = require('../ui/text');
function caption(title, content) {
  const lines = String(content).split('\n').map(line => {
    if (/[─━═╔╚╭╰]/u.test(line) && !/[\p{L}\p{N}]/u.test(line)) return DIVIDER;
    return line;
  }).filter(line => line.trim());
  const compact = lines.filter((line, index) => line !== DIVIDER || index > 0 && lines[index - 1] !== DIVIDER);
  if (compact.at(-1) === DIVIDER) compact.pop();
  return card(title, compact, { formatNumbers: false, tip: '🌹 _A alcateia continua sob a mesma lua._ 🐺' });
}

// Bem-vindo padrão, para qualquer grupo: apresentação curta (sem Orixás) e aviso de privacidade.
const WELCOME = caption('BEM-VINDO À ALCATEIA', `🌙 𝐎𝐥𝐚́, #numerodele#!
𓆩 🐺 #nomedogp# 🐺 𓆪

────── 𓆩🌹𓆪 ──────

🌹 Seja bem-vindo(a)! Que bom ter você com a gente.
Para a alcateia te conhecer, faça sua apresentação:

📝 𝐍𝐎𝐌𝐄 / 𝐀𝐏𝐄𝐋𝐈𝐃𝐎:
🎂 𝐈𝐃𝐀𝐃𝐄:
📍 𝐂𝐈𝐃𝐀𝐃𝐄 / 𝐄𝐒𝐓𝐀𝐃𝐎:
♈ 𝐒𝐈𝐆𝐍𝐎:
❤️ 𝐄𝐒𝐓𝐀𝐃𝐎 𝐂𝐈𝐕𝐈𝐋:
🎮 𝐎 𝐐𝐔𝐄 𝐂𝐔𝐑𝐓𝐄:
🐺 𝐎 𝐐𝐔𝐄 𝐁𝐔𝐒𝐂𝐀 𝐀𝐐𝐔𝐈:
📸 E mande uma foto sua, se quiser.

────── 𓆩🐺𓆪 ──────

🤝 𝐑𝐄𝐒𝐏𝐄𝐈𝐓𝐎 𝐀𝐂𝐈𝐌𝐀 𝐃𝐄 𝐓𝐔𝐃𝐎
Cada lobo tem sua história e seu caminho.
🛡️ Não compartilhe endereço, documentos nem outros dados pessoais.

────── 🌹🐺🌹 ──────

🌙 𝐀𝐆𝐎𝐑𝐀 𝐕𝐎𝐂𝐄̂ 𝐄𝐒𝐓𝐀́ 𝐒𝐎𝐁 𝐀 𝐍𝐎𝐒𝐒𝐀 𝐋𝐔𝐀 🐺`);

// Quando um admin (ou o próprio bot) remove alguém. Quem sai sozinho continua recebendo a despedida (GOODBYE).
const REMOVED = caption('REMOVIDO DA ALCATEIA', `🚫 #numerodele# foi removido(a) do grupo.

────── 𓆩🐺𓆪 ──────

🌹 As regras da alcateia valem para todos.
🐺 O respeito mantém a matilha unida.

────── 🌹🐺🌹 ──────

🌙 𝐀 𝐌𝐀𝐓𝐈𝐋𝐇𝐀 𝐒𝐄𝐆𝐔𝐄 𝐅𝐎𝐑𝐓𝐄 🐺`);

const GOODBYE = caption('SAÍDA DA ALCATEIA', `╔══════🌹◥◣🐺◢◤🌹══════╗

    𝐔𝐌 𝐋𝐎𝐁𝐎 𝐒𝐀𝐈𝐔 𝐃𝐀
         𝐀𝐋𝐂𝐀𝐓𝐄𝐈𝐀 🐺

╚══════🐺◥◣🌹◢◤🐺══════╝

🌹𝕹ã𝖔 𝖒𝖊𝖝𝖆 𝖈𝖔𝖒 𝖚𝖒 𝖑𝖔𝖇𝖔 𝖆𝖘𝖘𝖎𝖒 𝖓ã𝖔 𝖕𝖊𝖗𝖆 𝖓𝖔𝖘𝖘𝖆 𝖎𝖗á🐺

☾ ──────── 𓆩🐺𓆪 ──────── ☾

🚪🐺 𝐌𝐄𝐍𝐎𝐒 𝐔𝐌 𝐋𝐎𝐁𝐎 𝐍𝐀 𝐀𝐋𝐂𝐀𝐓𝐄𝐈𝐀...

O guerreiro olhou em volta, percebeu que os lobos daqui são do Missão e pensou:

“É... acho que entrei na floresta errada.” 😂🐺

━━━━━━━━━━━━━━━━━━━━

Enquanto isso, os lobos ômega já começaram:

🇧🇷 Bolsonarista ômega:
“ISSO AÍ É COISA DA ESQUERDA!”

⭐ Petista ômega:
“CERTEZA QUE FOI A DIREITA!”

🐺 Os lobos do Missão:

“MEU FILHO, ELE SÓ SAIU DO GRUPO.” 😂🌹

━━━━━━━━━━━━━━━━━━━━

𓆩🐺🌹𓆪 𝐀𝐓𝐄𝐍𝐂̧𝐀̃𝐎, 𝐀𝐋𝐂𝐀𝐓𝐄𝐈𝐀:

Aqui os lobos são do Missão. 🐺

Não adianta chegar:

🇧🇷 uivando “MITO!” de um lado...

⭐ uivando “LULA!” do outro...

e achar que a lua vai escolher candidato. 😂🌙

Enquanto bolsonarista e petista ômega brigam para saber qual político é o alfa...

os lobos daqui estão só assistindo:

🍿🐺 “OLHA OS ÔMEGA BRIGANDO DE NOVO.”

━━━━━━━━━━━━━━━━━━━━

🌹 𝐑𝐄𝐆𝐑𝐀 𝐃𝐀 𝐅𝐋𝐎𝐑𝐄𝐒𝐓𝐀:

🐺 Lobo forte:
entra, conversa, brinca e respeita.

🐺 Lobo do Missão:
já conhece a alcateia. 😎

🐺 Lobo ômega político:
entra no grupo e em cinco minutos já quer transformar até figurinha de bom-dia em debate eleitoral. 😂

━━━━━━━━━━━━━━━━━━━━

🚪 Ao lobo que saiu:

Boa caminhada pela floresta. 🌙🌹

Talvez um dia ele volte...

ou talvez tenha percebido cedo demais que entrou numa alcateia cheia dos lobos do Missão. 😂🐺

╭──────── ⋅🌹🐺⋅ ────────╮

𝐁𝐎𝐋𝐒𝐎𝐍𝐀𝐑𝐈𝐒𝐓𝐀 𝐎̂𝐌𝐄𝐆𝐀:
“CULPA DO LULA!”

𝐏𝐄𝐓𝐈𝐒𝐓𝐀 𝐎̂𝐌𝐄𝐆𝐀:
“CULPA DO BOLSONARO!”

𝐋𝐎𝐁𝐎𝐒 𝐃𝐎 𝐌𝐈𝐒𝐒𝐀̃𝐎:
“KKKKKKKKKKKKKK 🐺🌹”

╰──────── ⋅🐺🌹⋅ ────────╯

🌹◥◣━━━━━━━━━━🐺━━━━━━━━━━◢◤🌹
𝐀 𝐀𝐋𝐂𝐀𝐓𝐄𝐈𝐀 𝐂𝐎𝐍𝐓𝐈𝐍𝐔𝐀
🌹◢◤━━━━━━━━━━🌙━━━━━━━━━━◥◣🌹`);
function welcomeCaption(number, groupName) {
  const values = {'#numerodele#':'@'+String(number), '#nomedogp#':String(groupName)};
  return WELCOME.replace(/#numerodele#|#nomedogp#/g, token => values[token]);
}
function removedCaption(number) {
  const mention = '@' + String(number);
  return REMOVED.replace(/#numerodele#/g, () => mention);
}
module.exports = { WELCOME, GOODBYE, REMOVED, welcomeCaption, removedCaption };
