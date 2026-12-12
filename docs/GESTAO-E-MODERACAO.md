# 🛡️ Gestão do grupo e moderação contextual (Fase C) 🐺

Seções 02 (gerenciamento inteligente) e 03 (moderação contextual) do LOBO-BOT Evolution.
Tudo fica no menu **grupo** e reaproveita o que já existe: LOBO SECURITY, `!advertir`, `!linkpermitido` e a central de ativações.

## Comandos

| Comando | Quem usa | O que faz |
|---|---|---|
| `!regras` | todos | Mostra as regras escritas pelos admins |
| `!setregras regra 1 \| regra 2` | admins | Salva as regras (até 1500 caracteres). `!regras limpar` apaga |
| `!historicoadm [@pessoa]` | admins | Últimos 30 dias: ações dos admins, LOBO SECURITY, ativações, advertências, promoções, rebaixamentos e remoções |
| `!relatoriogrupo [dias]` | admins | Números agregados: membros, quem falou, advertências, sinais de moderação (1 a 30 dias) |
| `!diagnosticogrupo` | admins | O bot é admin? O grupo está fechado? Quais ativações não funcionam e por quê |
| `!permissoes` | todos | O que você pode fazer neste grupo |
| `!emergencia on [motivo]` / `off` | admins | Fecha o grupo e liga AntiFlood, AntiSpam e AntiLink; o `off` devolve tudo como estava antes |
| `!agendargrupo abrir 08:00 fechar 23:00` / `off` | admins | Abre e fecha o grupo todo dia (horário de Brasília) |
| `!moderacao [1-4\|off]` | admins | Liga a moderação contextual (desligada por padrão) |
| `!revisarpunicao` | admins | Lista os sinais pendentes; `aprovar N [motivo]` aplica advertência pelo `!advertir`; `ignorar N` marca falso positivo |
| `!expiraradv [dias\|off]` | admins | Advertências zeram depois de N dias sem nova advertência |
| `!configgrupo` | todos | Resumo de todas as configurações do grupo |
| `!listabranca` | admins | Atalho para o `!linkpermitido` (links liberados do AntiLink) |

## Moderação contextual

São regras locais, sem API paga e sem custo, que procuram:

- **Golpe:** pedido de código de verificação, promessa de dinheiro ou prêmio (com ou sem link), pedido de Pix com urgência.
- **Ameaça:** frases de ameaça.
- **Assédio:** conteúdo sexual dirigido a alguém (marcação ou resposta).
- **Conflito:** xingamento. É mais grave quando é dirigido a alguém e sobe para gravidade 3 se acontecer três vezes em 10 minutos.
  - Com risada e sem marcar ninguém, conta como brincadeira e não gera sinal.
- **Insistência:** seis marcações ou respostas para a mesma pessoa em 10 minutos.
- **Repetição:** o mesmo texto quatro vezes em 5 minutos.

| Modo | Comportamento |
|---|---|
| 1 | Só registra para revisão |
| 2 | Também avisa os admins **no privado** (até 3 alertas a cada 10 minutos por grupo) |
| 3 | O alerta também traz uma sugestão proporcional de ação |
| 4 | Também apaga mensagens com sinal **objetivo** de golpe (pedido de código, ou dinheiro/prêmio junto com link) e avisa o grupo de forma neutra |

- **Ninguém é punido automaticamente.** Advertência só depois de um admin aprovar em `!revisarpunicao`. A aprovação passa pelo `!advertir` real, com as mesmas permissões, o mesmo limite e a mesma remoção no limite.
- **Falsos positivos:** depois de dois "ignorar" do mesmo tipo para a mesma pessoa, ela deixa de gerar alerta por 30 dias. O sinal continua registrado.
- **Privacidade:** o trecho da mensagem fica guardado só 7 dias. O sinal é apagado com 30 dias e o histórico administrativo com 180.

## Limites honestos

- Abrir e fechar o grupo, apagar mensagens e remover pessoas exige o bot como **administrador**. O `!diagnosticogrupo` mostra o que está faltando.
- Abrir e fechar passam pelo caminho oficial da LOBO SECURITY, por isso o Anti-Roubo não desfaz a mudança.
- A agenda só age até 10 minutos depois do horário. Se o bot estava fora do ar, ele não abre nem fecha o grupo horas depois. Com emergência ativa, a agenda fica pausada.
- Regras locais não entendem ironia como uma pessoa entende. Por isso existe a revisão humana.

## Banco

A migração 36 (`gestao_grupo`) é só aditiva e cria quatro tabelas novas: `group_rules`, `admin_actions`, `group_management` e `moderation_signals`. Nenhuma tabela existente muda.
