# 🎂 Comemorações e 😂 zoeira inteligente (Fase B)

Esta fase cobre as seções 06 (Zoeira inteligente) e 07 (Aniversários e comemorações) do pedido "LOBO-BOT Evolution", além de melhorias no guia de comandos do Lobo Vivo (seção 15).

- Não usa API paga nem gasta WoK coin.
- O cartão de aniversário é uma imagem gerada no próprio servidor.

## Aniversários

| Comando | Quem | O que faz |
|---|---|---|
| `!aniversario 25/12` | cada membro | Cadastra o próprio aniversário. Aceita `25/12`, `25-12` ou `25 de dezembro` |
| `!aniversario` / `!aniversario remover` | cada membro | Mostra ou apaga o cadastro |
| `!aniversariantes [mês]` | todos | Aniversariantes do mês, com 🎉 para quem faz hoje |
| `!cartaoaniversario [@pessoa]` | todos | Cartão em imagem (neon, lua e estrelas) |
| `!aniversarioauto` | todos | Mostra o estado do parabéns automático e o horário |
| `!aniversarioauto on` / `off` / `hora 9` | admins | Liga, desliga ou muda o horário (Brasília) |
| `!aniversariogrupo` | todos | Data de criação do grupo (informada pelo WhatsApp) e idade dele |
| `!aniversariogrupo on` / `off` | admins | Aviso no aniversário do grupo (vem desligado) |
| `!datascomemorativas [mês]` | todos | Datas do Brasil no mês, mais quantos aniversários há no grupo |
| `!comemoracao <motivo> [@pessoas]` | todos | Anúncio festivo do grupo |

### Regras dos aniversários
- **Voluntário:**
  - só entra quem cadastra a própria data;
  - só se guarda dia e mês; se a pessoa digitar o ano, ele é ignorado e ela é avisada;
  - o banco não tem coluna de ano.
- **Por grupo:** o cadastro vale só no grupo onde foi feito.
- **Parabéns automático:**
  - liga e desliga pela ativação `aniversarioauto`, que vem ligada e só atinge quem se cadastrou;
  - o bot confere a cada 10 minutos;
  - no dia e a partir do horário do grupo (padrão: 9h de Brasília), manda **uma** mensagem marcando todos os aniversariantes do dia;
  - é no máximo uma vez por pessoa por ano;
  - se o bot estava desligado no grupo, sai quando ele religa, ainda no mesmo dia.
- **29 de fevereiro:** comemorado em 28/02 nos anos não bissextos.
- **Datas móveis:** Carnaval, Sexta-feira Santa, Páscoa, Dia das Mães e Dia dos Pais são calculados para o ano atual.

## Zoeira inteligente

| Comando | O que faz |
|---|---|
| `!zoar @pessoa` (`!trollagem`) | Zoeira leve. Só com quem participa das brincadeiras (`!permitirinteracoes`) e não usou `!zoeira off`. Zoar a si mesmo sempre vale. Até 3 a cada 10 min |
| `!sarcasmo <texto>` | Resposta sarcástica, sem ofensa (ou responda uma mensagem) |
| `!narrar <texto>` | Narração épica da frase (ou responda uma mensagem) |
| `!memecontexto <texto>` | Meme em texto. Com `a \| b`, vira "Expectativa e realidade", "Eles e eu"… |
| `!apelidofun` | Sugere apelidos divertidos para você |
| `!apelidofun definir <apelido>` / `remover` | Escolhe o seu apelido; o Lobo Vivo passa a te chamar assim neste grupo |

### Limpeza e regras da zoeira
- **Textos limpos:** os textos digitados perdem menções, links e formatação antes de virar resposta.
- **Apelidos:** cada pessoa só escolhe o próprio. Apelidos com palavras ofensivas ou números longos são recusados.
- **Comandos antigos mantidos:** `!piada`, `!elogiar`, `!comemorar` e `!parabenizar` (`!parabens`) continuam sendo os mesmos. Nada foi duplicado.

## Guia de comandos do Lobo Vivo
"lobo, como faço para cadastrar meu aniversário?", "lobo, como zoar alguém?" e parecidos agora encontram os comandos novos.

Quando alguém diz que é aniversário, o Lobo também sugere o cadastro.

Se a pergunta cita um setor ("lobo, o que tem de jogos?"), o Lobo também aponta o menu certo, como `!menu jogos`. Comandos de moderação vêm marcados com 🛡️ _(ação de admin)_. Detalhes em [LOBO-VIVO.md](LOBO-VIVO.md).

## Técnico
- **Código:**
  - `src/persona/comunidade.js`: banco, parabéns automáticos, cartão e comandos;
  - `src/persona/falas.js`: textos.
- **Migração 35** (`comemoracoes`), só aditiva. Tabelas:
  - `lobo_birthdays`;
  - `lobo_birthday_sent`;
  - `lobo_celebrations`;
  - `lobo_nicknames`.
- **Início:** o `src/runtime.js` liga as comemorações junto com o agendador. Falha nelas nunca derruba o bot.
- **Testes:** ficam no fim de `test/fun-interactions-expansion.test.js`, no mesmo arquivo do Lobo Vivo, para respeitar o limite de 500 arquivos do atualizador antigo. Para abrir espaço, `test/supervisor.test.js` foi para dentro de `test/nucleo.test.js`, sem alteração.
