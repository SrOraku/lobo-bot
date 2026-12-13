# ⚙️ Automações e organização comunitária (Fase F) 🐺

Seções 11 e 12 do LOBO-BOT Evolution. Os comandos ficam no menu **grupo** (`!menu grupo`), e tudo vale só para o grupo onde foi usado.

Nada aqui é um sistema paralelo:

- Avisos, contagens e lembretes de evento são itens do **mesmo agendador central** do `!lembrete` e do `!agendar`. Por isso sobrevivem a reinícios, aparecem no `!agendamentos` e são cancelados com `!desagendar número`.
- A autoreação é um **tipo novo de regra do `!respostas`**. Usa a mesma tabela, o mesmo intervalo entre usos e a mesma ativação AutoResposta.
- Os times entre os confirmados de um evento usam o **`!equipes` da Fase E**.
- As ações de admin aparecem no **`!historicoadm` da Fase C**.

## Automações (seção 11)

| Comando | Quem | O que faz |
|---|---|---|
| `!avisoprogramado 25/12 20:00 Feliz Natal!` | admins | Aviso no grupo numa data e hora. Também aceita `às 18:00 texto` e `2h texto`. Com `segunda 20:00 texto` ou `diario 08:00 texto`, repete (igual ao `!agendar`). Sem texto, mostra os avisos do grupo |
| `!contagemregressiva 25/12 Natal` | admins criam, todos veem | Todo dia às 09:00 (Brasília) o Lobo avisa quanto falta. No dia, comemora e encerra sozinho. Sem texto, mostra as contagens |
| `!horariosilencio 23:00 07:00` | admins mudam, todos veem | Horário diário em que nada sai sozinho no grupo (veja abaixo). `off` remove |
| `!autoreacao add bom dia \| 🌞` | admins | O bot reage com o emoji quando a mensagem contém o gatilho. Também `del N`, `on N` e `off N`. Sem texto, lista |
| `!automacoes` | todos veem | Situação de tudo o que é automático no grupo |
| `!automacoes pausar [2h]` / `retomar` | admins | **Pausa geral** das automações. Sem tempo, fica pausada até alguém retomar; com tempo (m, h ou d), por até 30 dias |
| `!agendagrupo` | todos | Agenda do grupo numa tela só: eventos, avisos, contagens e mensagens repetidas dos próximos 30 dias. Também mostra o horário de abrir e fechar, o horário de silêncio, a pausa e quantos lembretes pessoais existem (sem o texto deles) |

### O que o silêncio e a pausa param

- **Param** o que o bot manda sozinho: mensagens repetidas, avisos programados, contagens, lembretes de evento, autorespostas, autoreações, parabéns automático e falas espontâneas do Lobo Vivo.
- **Não param:**
  - comandos;
  - respostas a quem chama o bot ("lobo, …");
  - lembretes pessoais (`!lembrete`);
  - a agenda de abrir e fechar (`!agendargrupo`);
  - a moderação, porque segurança nunca pausa.
- **O que sai uma vez só** (aviso programado, lembrete de evento) e cai no silêncio sai quando o silêncio acaba. O mesmo vale para uma pausa com prazo, se isso não passar de 24 horas do horário marcado. Numa pausa sem prazo, esse item é descartado.
- **O que repete** (mensagem repetida, contagem) pula aquele horário e volta no próximo.
- **O parabéns automático** espera o fim do silêncio, porque a checagem roda a cada 10 minutos.

### Limites

- **Agendador:** até 30 itens ativos por grupo (soma tudo). Uma mensagem repetida sai no máximo uma vez a cada 10 minutos. O limite de 5 lembretes por pessoa não conta avisos de admin.
- **Contagem:** a data vai de amanhã até um ano à frente. O título tem até 80 caracteres.
- **Autoreação:**
  - até 20 por grupo;
  - um emoji por regra, porque o WhatsApp só aceita um por reação;
  - gatilho de pelo menos 2 letras;
  - no máximo uma reação por mensagem, e cada regra espera 10 segundos antes de reagir de novo.
- **Autoreação e AutoResposta:** a autoreação só funciona com a ativação **AutoResposta** ligada (`!ativar autoresposta`), igual às autorespostas. O `!autoreacao` avisa quando ela está desligada.

## Organização comunitária (seção 12)

| Comando | Quem | O que faz |
|---|---|---|
| `!evento criar 20/12 19:00 Churrasco \| Casa da Ana \| 30` | admins | Marca um evento. O local e as vagas são opcionais. Uma hora antes sai um lembrete no grupo, marcando quem confirmou |
| `!evento` / `!evento 3` | todos | Lista dos eventos / detalhes e confirmados do evento 3 |
| `!evento cancelar 3` | admins | Cancela, avisa quem tinha confirmado e tira o lembrete do agendador |
| `!confirmarpresenca [3]` | todos | Confirma presença. Sem número, vale quando só há um evento aberto. Também `!confirmar` e `!vou` |
| `!desconfirmar [3]` | todos | Retira a presença (também `!naovou`) |
| `!organizarequipes evento 3 2` | todos | Sorteia 2 times entre os confirmados do evento 3. É o `!equipes`, com sorteio seguro |
| `!resultado 3 Lobos 3 x 1 Raposas` | admins | Registra o resultado e encerra o evento. Sem texto, mostra os últimos resultados |
| `!sugestao torneio de gartic no sábado` | todos | Manda uma sugestão para o grupo **sem o seu nome** |
| `!ideias` | todos | Sugestões abertas, das mais apoiadas para as menos. Também `apoiar N` (um apoio por pessoa, não vale a própria), `retirar N` (só a sua, enquanto aberta) e as listas `aceitas`, `feitas` e `recusadas` |
| `!ideias aceitar 2` / `recusar 2` / `feita 2` / `reabrir 2` | admins | Respondem às sugestões |

### Privacidade e limites

- **Sugestões:** o grupo não vê quem sugeriu nem quem apoiou. O bot guarda o autor só para dois fins: o limite (3 sugestões abertas por pessoa e 50 por grupo) e deixar a pessoa retirar a própria sugestão.
- **Confirmação de presença:** é voluntária. Quem confirma aparece na lista do evento e é marcado no lembrete.
- **Limites:** até 20 eventos abertos por grupo. As vagas vão de 2 a 500.
- **O que não existe:** não há `!resultado` de enquete. O `!voto` usa a enquete nativa do WhatsApp, cujo resultado aparece no próprio WhatsApp. O bot não lê os votos e não inventa contagem.

## Banco

A migração 39 só acrescenta:

- uma coluna opcional `variant` em `schedules` (os itens antigos ficam como estavam);
- as tabelas `automation_settings`, `community_events`, `event_attendance`, `group_suggestions` e `suggestion_support`.

## Testes

- **Onde estão:** em `test/scheduler.test.js` (bloco "Fase F") e em `test/fun-interactions-expansion.test.js` (Lobo Vivo em silêncio).
- **O que cobrem:**
  - silêncio que atravessa a meia-noite;
  - aviso adiado e repetição pulada;
  - pausa sem prazo;
  - lembrete pessoal e conversa privada nunca param;
  - contagem até o dia, e contagem com o bot desligado no dia;
  - autoreação com um emoji só, uma reação por mensagem e regra de outro grupo ignorada;
  - permissões de admin;
  - eventos com vagas, lembrete marcando os confirmados, times, resultado e cancelamento;
  - sugestões anônimas e isolamento entre grupos.
- **Ambiente:** os testes usam um banco em memória com as migrações reais e um WhatsApp simulado. **Não foram feitos no WhatsApp real nem na hospedagem Bronxys.**
