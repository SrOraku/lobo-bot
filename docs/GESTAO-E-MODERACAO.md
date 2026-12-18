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

## Moderação intermediária (Lobo Group)

Lacunas reais que sobraram depois de uma auditoria dos 66 nomes de uma lista de comandos "que faltam": 46 já existiam pelo nome, e os 20 restantes quase todos existem com outro nome ou comportamento. Só entrou o que de fato não existia. Menu **grupo** (e `!baixar` no menu de mídia). Liga e desliga em bloco com `!lobomoderacao on/off` (ligada por padrão; aliases `moderacaoextra`, `silenciogrupo`).

| Comando | Quem usa | O que faz |
|---|---|---|
| `!silenciar @pessoa 15m motivo` (aliases `mutar`, `silencio`) | admins | Silencia por um prazo de **1 min a 7 dias** (padrão 15 min; a unidade é obrigatória: `30m`, `2h`, `1d`). O bot **apaga** as mensagens da pessoa até o prazo acabar. Sem alvo, lista quem está silenciado |
| `!dessilenciar @pessoa` (aliases `desmutar`, `liberarfala`) | admins | Libera na hora |
| `!slowmode 10` / `off` (aliases `modolento`, `lento`) | admins | Intervalo mínimo de **3 s a 1 h** entre mensagens de cada pessoa; mensagem rápida demais é apagada, com aviso no máximo 1 vez por minuto |
| `!admins` (aliases `adms`, `chamaradmins`) | todos | Marca os admins do grupo (espera de 30 s) |
| `!membros` (aliases `totalmembros`, `quantosmembros`) | todos | Contagem de membros, admins e regras ativas |
| `!inativos 30` (aliases `listarinativos`, `semfalar`) | admins | **Só lista** quem está sem falar há X dias (até 365), com números mascarados e sem admins. Para limpar, o `!limparinatividade` (atalho `!limparinativos`) continua sendo o caminho que já existia |
| `!convite` / `!convite revogar` (aliases `linkgrupo`, `linkconvite`) | admins | Manda o link **só no privado do admin**; `revogar` troca o link |
| `!anuncio Título \| Texto` (aliases `comunicadooficial`, `avisooficial`) | admins | Comunicado com moldura; `--todos` avisa todo mundo com menção oculta (até 50) |
| `!apagar` respondendo a uma mensagem (aliases `deletarmsg`, `apagarmsg`) | admins | Apaga **só** a mensagem respondida (e o comando) |
| `!baixar [link] [audio]` (alias `download`) | todos | Descobre a plataforma pelo link e chama o comando de download que já existia (TikTok, Instagram, YouTube…); `audio` pede só o som |

Também entraram os aliases `!video` (→ `!ytmp4`) e `!perguntar` (→ `!pergunta`).

### Garantias de segurança e privacidade

- **Quem nunca é silenciado:** o dono, os admins, quem tem nível de segurança 2 ou mais e o próprio bot. Se a identidade da pessoa não puder ser confirmada (conflito de identificadores), nada é alterado.
- **O bot precisa ser admin** para criar silêncio ou modo lento. Sem isso o comando recusa e não grava regra que não poderia cumprir. Se o bot perder o cargo depois, ele não apaga nada e só registra um aviso no log (no máximo 1 por hora).
- **Cada grupo é independente:** as regras ficam nas tabelas `lobo_silence` e `lobo_slow`, por `chat_jid`. O silêncio de um grupo não vale em outro.
- **Caminho barato:** grupo sem nenhuma regra ativa não faz consulta nenhuma por mensagem além de uma checagem em memória.
- **Auditoria:** silenciar, liberar e mudar o modo lento passam pelo `guardCommand` da LOBO SECURITY e entram na auditoria de segurança.
- **Privacidade:** `!inativos` mostra números mascarados; `!convite` nunca posta o link no grupo.
- **Falha segura:** qualquer erro no gancho de moderação é capturado e a mensagem segue o fluxo normal. O bot não deixa de responder por causa disso.

### O que já existia com outro nome

`!mute`/`!unmute` (só ignoram comandos do bot, sem prazo e sem apagar), `!abrirgrupo`/`!fechargrupo` (sem prazo), `!limparinatividade`, `!voto` (enquete), `!sorteio` (número aleatório), `!sortearmembro`, `!rank` (plugin Alcateia), `!tts`/`!falar`, `!transcrever`, `!pergunta`, `!bemvindo` (alias `boasvindas`), `!despedida`, `!perfil`, `!quiz`, `!forca`, `!velha`, `!anagrama`, `!ppt`, `!dado`, `!moeda`, `!8ball`, `!ship`, `!verdade` e `!desafio`, `!lembrete`, `!sugestao`, `!faq`, `!traduzir`, `!clima`, `!aniversario`, `!gimage`, `!pinterest`, `!letra`, `!play`, `!ytmp3`, `!ytmp4` e os downloads por plataforma.

### O que NÃO foi feito (e por quê)

- **`!fechargp`/`!abrirgp` com tempo:** precisaria de um agendador novo para uma ação que já existe sem prazo (`!fechargrupo` e `!agendargrupo`). Fica para quem decidir o desenho.
- **`!logs`:** já coberto por `!audit`, `!incidentes`, `!alertas`, `!historicoadm` e pelo histórico do painel.
- **`!apagar` em massa:** o bot não guarda histórico de mensagens (privacidade), então não consegue apagar "as últimas N".
- **`!sorteio` com prêmio em WoK Coin:** mexe na economia. Precisa de decisão do dono sobre quem banca o prêmio e qual o limite. Nada foi alterado na economia.
- **`!img`:** conflita com o atalho que já leva ao `!toimg`; `!gimage` e `!pinterest` cobrem a busca de imagem.
- **Reorganizar README em CHANGELOG:** arquivos raiz são gerenciados pelo atualizador; mexer neles tem risco sem ganho para os jogadores.

### Banco

A migração 43 (`moderacao-intermediaria`) é só aditiva: cria `lobo_silence` e `lobo_slow`. Nenhuma tabela existente muda.

### Limites honestos

- Os testes automáticos usam o registro, o banco SQLite e o serviço de segurança reais, com o WhatsApp simulado (`sock` falso). **Nada disso foi testado em um grupo real do WhatsApp nem na Bronxys.**
- Apagar mensagem de outra pessoa depende do WhatsApp aceitar a exclusão pelo bot admin; se recusar, o bot registra no log e segue.
- O modo lento guarda o último horário de cada pessoa em memória; um reinício do bot zera essa contagem (as regras em si ficam no banco).

## Banco

A migração 36 (`gestao_grupo`) é só aditiva e cria quatro tabelas novas: `group_rules`, `admin_actions`, `group_management` e `moderation_signals`. Nenhuma tabela existente muda.
