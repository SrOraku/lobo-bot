# 🐺 Lobo Vivo: a personalidade do bot

O Lobo Vivo transforma o bot num personagem que conversa, cumprimenta, comemora e às vezes fala sozinho, sempre com limite de frequência.

- Tudo usa falas próprias: **nenhuma API paga** e **nenhum custo em WoK coin**.
- Vem **desligado** em todos os grupos. Quem liga são os admins, pela central de ativações já existente.

## Como ligar

| Comando | Quem | O que faz |
|---|---|---|
| `!lobovivo` | todos | Painel: estado, personalidade, intensidade e chaves |
| `!lobovivo on` / `off` | admins | Liga ou desliga (é a ativação `lobovivo`, também em `!ativacoes`) |
| `!personalidade` | todos | Lista as 12 personalidades |
| `!personalidade zueiro` (ou o número) | admins | Troca a personalidade |
| `!intensidade 1-5` | admins | 1 é discreto, 5 é muito falante |
| `!humordolobo` | todos | Como o Lobo está agora. O `!humor` continua sendo o humorômetro |
| `!conversar <texto>` | todos | Conversa direta, mesmo com o Lobo Vivo desligado |
| `!lobofalar` | todos | Solta uma curiosidade, história, piada ou pergunta pro grupo |
| `!lobofalar on` / `off` | admins | Deixa ou não o Lobo falar sozinho |
| `!loboresponder on` / `off` | admins | Responder quando marcado ou chamado |
| `!loboreagir on` / `off` | admins | Reagir com emoji a figurinhas |
| `!zoeira on` / `off` | cada membro | Libera ou bloqueia a zoeira do Lobo **com você** |
| `!zoeira grupo on` / `off` | admins | Zoeira do Lobo no grupo inteiro |
| `!lobomemoria` | todos | O que o Lobo lembra (só contagens) |
| `!lobomemoria esquecer` | todos | Apaga a sua memória recente |
| `!lobomemoria esquecer tudo` | admins | Apaga a memória do grupo |
| `!lobosilencio [minutos]` / `off` | admins | Silêncio temporário, de 1 a 1440 min (padrão: 60) |

## O que ele faz com o Lobo Vivo ligado

### Responde quando chamado
O Lobo responde quando:
- é marcado, pelo JID ou pelo LID;
- alguém responde uma mensagem dele;
- a mensagem começa com "lobo, …".

Ele entende:
- **guia de comandos**:
  - "lobo, como faço uma figurinha?" ou "lobo, quais jogos posso jogar?" mostram até três comandos reais do bot;
  - entende mais jeitos de pedir (Fase B): aniversário/niver, apelido, zoar, pegadinha, meme, link, palavrão, advertência, lembrete, cartas, loja, perfil, clã, boas-vindas, enquete e sorteio;
  - quando a pergunta cita um setor ("lobo, o que tem de jogos?", "menu de economia"), também aponta o menu certo, como `!menu jogos`. O setor do dono nunca aparece;
  - comandos de moderação vêm marcados com 🛡️ _(ação de admin)_. Quem decide se a pessoa pode usar é a checagem de permissão do próprio comando;
  - nunca executa nada e nunca mostra comandos do dono. Executar ações de admin a partir de uma frase, com confirmação, ficou para a Fase H (veja [EVOLUCAO-ROADMAP.md](EVOLUCAO-ROADMAP.md));
- **conversa**: piada, história, curiosidade, conselho quando alguém está triste, "tudo bem?", "quem é você?", perguntas de sim ou não;
- **elogio e xingamento**: responde no bom humor;
- **segurança**: frases de crise sempre recebem acolhimento e o CVV **188**, em qualquer personalidade.

### Fala sozinho, com limite
- **Bom dia, boa tarde e boa noite**: uma resposta por pessoa em cada período do dia, com teto por hora no grupo.
- **Aniversário**: quem diz "hoje é meu aniversário" recebe parabéns uma vez por dia. Quando a pessoa conversa com o Lobo sobre o aniversário, ele lembra que dá para cadastrar a data com `!aniversario DD/MM` (Fase B, guia em [ENTRETENIMENTO.md](ENTRETENIMENTO.md)). Os parabéns automáticos do dia vêm desse cadastro, não do Lobo Vivo.
- **Tiradas sobre o assunto**: comida, sono, calor, frio, segunda, sexta, chuva, prova, trabalho, café, futebol e risadas. Nunca citam ninguém.
- **Fala espontânea**: depois de bastante conversa e um intervalo mínimo, o Lobo manda uma curiosidade, uma pergunta pro grupo, uma sugestão de brincadeira real, uma história ou uma piada.
- **Figurinhas**: às vezes reage com um emoji, sem mandar mensagem nova.
- **Comemorações**: o aviso de level up e o de conquista ganham uma frase da personalidade. Não há mensagem extra.

### Limites por intensidade

| Intensidade | Respostas por 10 min | Falas sozinho por hora | Intervalo entre falas longas |
|---|---|---|---|
| 1 | 4 | 1 | 90 min |
| 2 | 6 | 2 | 60 min |
| 3 (padrão) | 8 | 3 | 40 min |
| 4 | 10 | 4 | 25 min |
| 5 | 12 | 6 | 15 min |

- **Por pessoa**: 8 segundos entre chamados e no máximo 5 a cada 5 minutos. Além disso o Lobo fica quieto, sem avisar, para não virar spam.
- **Lobo Silencioso**: só responde quando chamado.

## Personalidades
Equilibrado (padrão), Zueiro, Sarcástico, Inteligente, Conselheiro, Educado, Misterioso, Narrador, Formal, Engraçado, Estratégico e Silencioso.

As personalidades que zoam são Equilibrado, Zueiro, Sarcástico, Narrador e Engraçado.

## Privacidade e respeito
- **Nenhum texto de mensagem é salvo.** O banco guarda só a configuração do grupo, três contadores e a lista de quem pediu `!zoeira off`.
- A memória de conversa, usada para reconhecer continuidade ("você de novo?"), fica na RAM e some em 30 minutos.
- **Zoeira** é sempre leve e sobre situações, nunca sobre aparência, origem, corpo, crença ou dados pessoais. Ela segue três regras:
  - quem chamou o Lobo só é zoado se pedir ("me zoa") e não tiver `!zoeira off`;
  - sem ser chamado, o Lobo só zoa quem participa das brincadeiras (`!permitirinteracoes`) e não pediu para ficar de fora;
  - em `!zoeira grupo off`, ninguém é zoado.
- O Lobo nunca menciona números de telefone e usa só o apelido do WhatsApp.

## Técnico
- **Código**:
  - `src/persona/lobo-vivo.js`: motor, banco e comandos;
  - `src/persona/falas.js`: falas.
- **Migração 34** (`lobo_vivo`), só aditiva:
  - `lobo_vivo_settings`: uma linha por grupo;
  - `lobo_vivo_optout`.
- **Ativação**: `lobovivo` na central (`src/activations/registry.js`), desligada por padrão e fora das ativações em massa.
- **Fluxo**: `src/handlers/message.js` chama o Lobo Vivo só para mensagens de grupo sem prefixo, depois da proteção, do XP, do download automático, da autoresposta e do Gartic. Uma falha dele nunca derruba o fluxo.
- **Testes**: `test/lobo-vivo.test.js`.
