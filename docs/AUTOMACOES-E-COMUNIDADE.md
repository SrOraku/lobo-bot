# 🗓️ Automações e comunidade (Fase F) 🐺

Seções 11 (automações) e 12 (organização comunitária) do LOBO-BOT Evolution.

## Automações (menu grupo)

| Comando | O que faz |
|---|---|
| `!automacoes` | Painel com todas as automações do grupo e onde mudar cada uma |
| `!automacoes pausar` / `retomar` | **Pausa geral** (admins) |
| `!horariosilencio 23:00 07:00` / `off` | Horário em que o Lobo não fala sozinho (admins) |
| `!autoreacao add bom dia ☀️` | O Lobo reage com o emoji quando a palavra aparece (admins; até 20 palavras e 30 reações por hora) |
| `!contagemregressiva 25/12 Natal [diario]` | Contagem regressiva com aviso no dia; com `diario`, também avisa "faltam N dias" às 9h (admins criam, todos veem). Menu lazer |
| `!avisoprogramado` | É o `!agendar` que já existia (mensagens repetidas); só ganhou mais um nome |
| `!agendagrupo` (ou `!agenda`) | Agenda do grupo numa tela só, para os próximos 30 dias. Mostra eventos (com quantos vão), contagens e mensagens programadas, em ordem de data. Também mostra o horário de abrir e fechar (`!agendargrupo`), o horário de silêncio, a pausa e quantos lembretes pessoais existem, sem o texto deles. Todos podem ver |

**O que a pausa e o horário de silêncio calam:**
- Lobo Vivo espontâneo. Se alguém chamar o Lobo diretamente, ele ainda responde.
- Reações automáticas.
- Autorrespostas (`!respostas`).
- Mensagens programadas repetidas: o horário perdido não é reenviado depois.
- Avisos de contagem regressiva: no silêncio, eles esperam e saem depois.
- Parabéns automático de aniversário: espera o fim do silêncio ou da pausa, porque a checagem roda a cada 10 minutos.

**O que nunca para:** comandos, lembretes pessoais (`!lembrete`, `!timer`), lembretes de evento pedidos pelos membros e todas as proteções (antilink, LOBO SECURITY etc.).

## Comunidade (menu lazer)

| Comando | O que faz |
|---|---|
| `!sugestao sua ideia` | Registra a sugestão e o autor já conta como primeiro voto |
| `!sugestao votar N` | Um voto por pessoa |
| `!sugestao` | Lista as sugestões abertas, mais votadas primeiro |
| `!sugestao aprovar` / `recusar` / `feita N` | Revisão pelos admins. O autor é marcado no anúncio |
| `!evento criar 20/12 20:00 Nome \| local` | Cria o evento. Quem cria já está confirmado |
| `!vou N` / `!talvez N` / `!naovou N` | Confirmação de presença (`!confirmarpresenca` também funciona) |
| `!evento` / `!evento N` | Próximos eventos, ou os detalhes de um com a lista de quem vai |
| `!evento cancelar N` | Cancela o evento (quem criou ou admin) |
| `!equipes 2 evento N` | Sorteia equipes só entre os confirmados (`!organizarequipes` também funciona) |
| `!resultado N texto` / `!resultados` | Registra e anuncia o resultado (quem criou ou admin) |

- **Lembrete automático:** 1 hora antes do evento, marcando quem confirmou. Se o evento foi criado com menos de 1 hora de antecedência, não há lembrete.
- **Enquetes:** continuam no `!voto`.
- **Torneios:** continuam no `!torneio`.

## Limites e dados

- **Limites:** 10 contagens, 15 eventos futuros e 40 sugestões abertas por grupo.
- **Datas:** usam o mesmo leitor do `!lembrete`, então valem `25/12`, `25/12 20:00`, `às 18:00` e `2d`.
- **Bot fora do ar:** se ficou desligado por mais de 2 dias, uma contagem não é anunciada atrasada.
- **Limpeza:** eventos somem 120 dias depois de acontecer. Sugestões recusadas ou feitas somem com 180 dias.
- **Banco:** migração 39, só aditiva. Cria sete tabelas novas.
