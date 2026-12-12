# 📈 Estatísticas do grupo (Fase D) 🐺

Seção 08 (inteligência do grupo) do LOBO-BOT Evolution. Os comandos ficam no menu **stats**, ao lado do `!estatisticas`, que continua igual.

## Comandos

| Comando | O que mostra |
|---|---|
| `!statsgrupo [dias]` | Mensagens, membros ativos, comandos, horário e dia de pico, entradas e saídas. Compara com o mesmo número de dias anteriores (padrão 7, até 90) |
| `!horariosgrupo [dias]` | Movimento em blocos de 3 horas e por dia da semana, com o pico e o horário mais calmo |
| `!topcomandos [dias]` | Os 10 comandos mais usados no grupo |
| `!resumodia` | O dia de hoje comparado com ontem, com o progresso das metas |
| `!resumosemana` | Os últimos 7 dias comparados com os 7 anteriores |
| `!crescimento [dias]` | Entradas, saídas, saldo e média de ativos por dia (padrão 30, até 120) |
| `!metasgrupo` | Progresso das metas da semana. Admins: `!metasgrupo mensagens 2000`, `ativos 30`, `entradas 10`, `comandos 300`, `off` |

- Qualquer membro consulta. Só admins definem metas.
- A semana vai de segunda a domingo.
- Quando uma meta é batida, o Lobo avisa o grupo uma vez naquela semana.

## Privacidade e desempenho

- **Nada de conteúdo:** o Lobo conta mensagens e comandos, mas não guarda o texto.
- **Membros ativos:** cada membro vira um código embaralhado (hash) por grupo e dia. O bot sabe *quantos* falaram, mas não consegue listar *quem* falou.
- **Retenção:** os contadores ficam 120 dias. Os códigos de membros ativos ficam 35 dias.
- **Ligar e desligar:** pela central de ativações (`!ativacoes`, "Estatísticas do grupo"). Vem ligado. Desligado, o grupo deixa de ser contado e os comandos avisam que estão desligados.
- **Leve:** as contagens ficam em memória e vão ao banco uma vez por minuto, numa só transação, e também no desligamento. Nenhuma mensagem espera o banco.
- **Começa do zero:** os números contam a partir desta versão. Não há histórico anterior para recuperar.

## Banco

A migração 37 (`estatisticas_grupo`) é só aditiva e cria cinco tabelas novas: `group_stats_hourly`, `group_stats_active`, `group_stats_commands`, `group_stats_flow` e `group_goals`.
