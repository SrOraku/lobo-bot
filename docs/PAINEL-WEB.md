# Painel web do Lobo Bot — Fases 1 a 6

Painel administrativo aberto no navegador (celular ou computador), só para donos.

- **Fase 1 (somente leitura):** estado do bot e gestão dos próprios acessos.
- **Fase 2 (Grupos e Central de ativações):** além de ler, o dono pode alterar **as ativações de um grupo** — e somente isso. Economia, alcateias, permissões, donos, backups e demais dados continuam fora do alcance do painel.
- **Fase 3 (Respostas automáticas, avisos e proteções do grupo):** dentro do mesmo grupo, o dono gerencia as autorrespostas, zera avisos de membros e **lê** a situação da LOBO SECURITY. Continua sem tocar em alcateias, permissões, donos e backups.
- **Fase 4 (Economia):** leitura das carteiras de WoK coin (resumo geral e por grupo) e **uma** escrita: emitir WoK coin para um jogador, pelo mesmo caminho do `!doarwok`, com confirmação por **código de 6 dígitos enviado ao seu WhatsApp privado**.
- **Fase 5 (Alcateias, clãs e territórios):** leitura do jogo da alcateia de cada grupo (clãs, jogadores, guerra e mapa de territórios, placar e batalhas) e **uma** escrita: banir, desbanir e zerar esperas de um jogador do jogo, pelo mesmo `GameService.admin` do `!admin`.
- **Fase 6 (Administração):** donos (listar, cadastrar e remover, com código no WhatsApp), diagnóstico da atualização (**somente leitura**) e backups do jogo da alcateia (listar e criar). Fecha com testes de carga.

## O que existe e o que ainda não existe

| Disponível agora | Ainda NÃO existe (aparece como "em breve" no painel) |
| --- | --- |
| Login por link temporário enviado no privado (`!painel`) | Investimentos, profissões, lojas e inventários |
| Dashboard: conexão, versão/commit, tempo ligado, grupos registrados, usuários, ativos em 24 h, banco, memória e CPU (gráfico de 30 min), licença | Alcateias: criar/dissolver clã, mover território ou líder (o jogo só permite ao próprio jogador/líder) |
| Atividade recente de ativações, com a origem da mudança (painel ou WhatsApp) | Restaurar backup, aplicar atualização, permissões por comando e editar o `.env` (ficam fora do painel de propósito) |
| Sessões abertas e encerramento individual | Estatísticas de comandos (o bot ainda não guarda essa contagem) |
| Auditoria das ações do painel | |
| **Grupos:** lista com busca (bot ligado/pausado, recursos ligados, ativos em 24 h, última atividade) | |
| **Central de ativações por grupo:** todos os recursos por categoria, ligar/desligar, opções (modo do AntiLink, dias de inatividade), liga/desliga do bot no grupo, histórico do grupo | |
| **Respostas (por grupo):** autorrespostas do grupo e globais (adicionar texto, ligar/desligar, apagar) e respostas simples antigas (adicionar/apagar) | |
| **Avisos (por grupo):** membros com avisos (número mascarado) e "zerar avisos" | |
| **Proteções (por grupo, só leitura):** nível da LOBO SECURITY, limites, admins de confiança, último incidente e auditoria recente | |
| **Alcateias:** visão geral por grupo; em cada grupo a aba **Alcateias** com clãs (líder, membros, vitórias/derrotas, cofre, títulos de guerra), mapa dos 7 territórios (dono e defesa), placar e semanas fechadas da guerra, ranking de jogadores, banidos do jogo e últimas batalhas; **banir, desbanir e zerar esperas** de um jogador | |
| **Economia:** WoK coin em circulação por grupo, ranking, jogadores (nível, vitórias/derrotas, situação), emissões recentes, movimentos de carteira e transações de ouro; **emitir WoK coin** com código no WhatsApp | |
| **Administração:** donos com função (criador, principal, ambiente, cadastrado), **cadastrar e remover donos** com código no WhatsApp; diagnóstico da última atualização (somente leitura); lista de backups do jogo e **criar backup agora** | |

## Central de ativações (Fase 2)

**Mesmas regras do WhatsApp.** O painel não tem regra própria: ele chama o mesmo gerenciador de ativações do `!ativar`/`!desativar` (`src/activations/manager.js`) e o mesmo repositório (`group_activations`). Dependências (desligar `xp` desliga `level`), incompatibilidades, exigência de bot admin e valores válidos das opções são decididos por esse gerenciador. Uma mudança feita no painel vale no WhatsApp na hora, e vice-versa; não existe segundo banco nem cópia da configuração.

**Fluxo em duas etapas, com confirmação.**
1. Você marca o que quer mudar. Nada é aplicado ainda (a barra mostra "N alterações pendentes").
2. **Revisar e aplicar** faz uma *simulação* com o próprio gerenciador, sem gravar nada, e mostra a lista exata: cada recurso (inclusive os desligados/ligados **em cascata**), opções, bot e avisos (por exemplo, modo "remover membro").
3. **Confirmar e aplicar** grava. A confirmação vale **90 segundos**, é de **uso único**, pertence à sessão e ao dono que fez a revisão e é recusada se o grupo mudou depois da revisão (por exemplo, alguém mexeu pelo WhatsApp): nesse caso nada é aplicado e a tela pede para revisar de novo.

**Auditoria.** Cada mudança gera: (a) as linhas normais de `activation_audit` (as mesmas do WhatsApp), com o ator terminando em `#painel` para distinguir a origem; (b) uma linha `panel.group_change` em `security_audit`. Recusas ficam como `panel.group_change_refused`. O histórico do grupo no painel mostra o número mascarado e a origem.

**Só leitura no painel (de propósito).** Os recursos da categoria **LOBO SECURITY** aparecem, mas travados: eles dependem do contexto ao vivo do grupo (permissões atuais e administradores) que o painel não tem. Altere-os pelo WhatsApp (`!ativacoes`). O painel mostra isso em vez de fingir que funciona.

**Isolamento.** O grupo precisa ser um JID `...@g.us` já conhecido pelo bot; um grupo desconhecido é recusado sem criar linha alguma. Cada pedido altera um único grupo (no máximo 20 recursos) e o grupo vem do servidor, nunca do token de confirmação.

**Admin do bot.** O painel consulta o WhatsApp (com limite de tempo e cache de 60 s) para dizer se o bot é administrador do grupo. Se não conseguir saber, mostra "não consegui confirmar" — nunca assume "sim".

## Respostas automáticas, avisos e proteções (Fase 3)

Cada grupo ganhou abas: **Ativações**, **Respostas**, **Avisos** e **Proteções**. O rascunho da aba Ativações continua guardado se você trocar de aba.

**Mesmos serviços do WhatsApp, nenhuma regra nova.**
- *Autorrespostas* (tabela `smart_responses`): adicionar, ligar/desligar e apagar passam por `automation/responses` — a mesma validação do `!autoresposta` (modo de comparação, gatilho de até 100 caracteres, resposta de até 1500, intervalo de 1 s a 24 h, chance de 1 a 100%, regex só com padrões simples). O motor só lê as 100 primeiras regras de cada escopo; por isso o painel recusa a 101ª em vez de criar uma regra que nunca responderia. Regras **globais** (`*`) valem em todos os grupos e a revisão avisa isso. Regras de **áudio, imagem, vídeo ou figurinha** aparecem só como tipo (sem nome de arquivo) e são cadastradas pelo WhatsApp, respondendo à mídia.
- *Respostas simples antigas* (`auto_replies`): adicionar e apagar com as mesmas instruções SQL de `utils/database`. Essa tabela é **particionada por grupo** (isolamento por chat), então o painel grava dentro do contexto do grupo escolhido; a tabela antiga solta não é tocada. Respostas globais antigas aparecem, mas só se apagam pelo WhatsApp.
- *Avisos* (`group_warnings`): "zerar" usa `moderation/warnings.reset` e deixa um evento `RESET` em `group_warning_events` com o ator terminando em `#painel`. O membro é identificado por um código opaco gerado a partir do grupo e do número, e o número só aparece mascarado; um código de um grupo não vale em outro.
- *Proteções*: **somente leitura** (`security/groups/store`). Não existe rota nem ação de escrita para a LOBO SECURITY no painel; mudar nível, admins de confiança ou proteções continua sendo pelo WhatsApp.

**Toda gravação é em duas etapas** (`src/web/actions.js`): `POST /api/actions/preview` valida e mostra exatamente o que vai acontecer, **sem gravar**; `POST /api/actions/apply` grava. A confirmação vale 90 s, é de uso único, presa à sessão e ao dono, e é recusada se as regras (ou o total de avisos) mudaram depois da revisão — nada é aplicado e a tela pede nova revisão. As mensagens de erro de validação do serviço chegam ao dono; falhas internas viram erro genérico (o detalhe vai só para o log, sem dados pessoais). Auditoria: `panel.action` (área, ação, grupo, id, gatilho truncado) e `panel.action_refused`.

**Operações críticas.** A mesma estrutura aceita domínios marcados como críticos: a revisão envia um código de 6 dígitos ao WhatsApp privado do dono e o painel só aplica com ele (3 erros bloqueiam; o código não volta na resposta do painel nem vai para o log). Nenhuma operação da Fase 3 é crítica; o primeiro uso real é a emissão de WoK (Fase 4, abaixo).

**Boas-vindas.** Ligar/desligar a mensagem de boas-vindas do grupo já está na aba Ativações (`bemvindo`). O texto personalizado de boas-vindas só existe no módulo de Alcateias e será tratado junto dele; o painel não finge ter um editor de texto que o bot não tenha.

## Economia (Fase 4)

**O que se vê.** Em **Economia** (menu) o total de WoK coin em circulação e as carteiras por grupo; em cada grupo, a aba **Economia**: saldo total, número de carteiras, saldo médio e maior, ranking (top 20, com % do total, nível, vitórias/derrotas e situação banido/silenciado/premium), emissões de WoK recentes, movimentos de carteira (`universal_currency_audit`) e transações de ouro (`gold_transactions`). O saldo vem de `universal_wallets`, a mesma carteira que os comandos usam; perfil e transações vêm das tabelas particionadas por grupo, lidas dentro do contexto do grupo escolhido (um grupo nunca enxerga o perfil de outro). Números aparecem mascarados e cada jogador é identificado por um código opaco (grupo + carteira).

**Emitir WoK coin (operação crítica).** O botão **Emitir WoK** fica em cada linha do ranking e segue este caminho:
1. Você informa a quantidade (1 a 1.000.000, o mesmo limite do `!doarwok`). O painel valida e mostra o resumo (destinatário mascarado, quantidade, saldo antes → depois) **sem emitir nada**.
2. Nesse momento o bot envia **um código de 6 dígitos ao seu WhatsApp privado**, junto de um resumo do que está sendo confirmado. O código não aparece no navegador, não vai para o log e vale por 90 s, uma única vez, para aquela revisão e aquela sessão.
3. Você digita o código no painel. Código errado 3 vezes bloqueia a revisão (é preciso revisar de novo para receber outro código).
4. Só então o painel chama `plugins/alcateia-rp.donateWok`, que aplica `security/wok-donation.applyDonation`: confere se quem emite é dono cadastrado, o limite por operação, o saldo seguro, banimento do destinatário e idempotência (a emissão usa um identificador `panel:<uuid>`), tudo dentro da fila de transações do jogo e da carteira unificada. O registro `wok.issue` em `security_audit` é o mesmo da emissão pelo WhatsApp; o painel soma `panel.action` (área `economia`).
5. Se o saldo do jogador mudou entre a revisão e a confirmação, nada é emitido e a tela pede nova revisão.

**Se o WhatsApp estiver desconectado ou não aceitar a mensagem do código, a operação nem começa** (erro "não consegui enviar o código"). Sem código, o painel não emite.

**O que o painel recusa nesta tela.** Carteira que só tem o identificador interno do WhatsApp (`@lid`, sem número verificado) e jogador banido: a emissão fica pelo WhatsApp (`!doarwok`), que confirma a identidade do participante com o grupo ao vivo. O painel emite para a carteira que **já existe** naquele grupo e **não confirma se a pessoa ainda está no grupo**.

**Gestão de jogadores.** O painel mostra a situação (nível, vitórias/derrotas, banido/silenciado/premium), mas **banir, silenciar e remover continuam pelo WhatsApp**: removem a pessoa do grupo ao vivo e dependem das permissões do bot, que o painel não tem.

## Alcateias, clãs e territórios (Fase 5)

**De onde vêm os dados.** Do próprio jogo da alcateia, pelo plugin (`plugins/alcateia-rp`): o painel recebe uma **cópia** do estado do grupo e monta a tela. Não abre o arquivo `storage/alcateia/database.json` nem a tabela do jogo no SQLite. Com o SQLite ligado (o normal em produção) o estado oficial é o de `universal_game_states`, e o saldo dos jogadores vem das carteiras universais; por isso a leitura usa o mesmo `snapshot()` do relógio da guerra, e não o arquivo em memória (que fica desatualizado).

**O que se vê.** Menu **Alcateias**: quantos grupos têm jogo, jogadores e clãs, com um resumo por grupo. Em cada grupo, a aba **Alcateias**: jogadores, clãs, batalhas e banidos; as alcateias (líder, membros com número mascarado, vitórias/derrotas, cofre, títulos e pódios de guerra); o **mapa de territórios** (dono, defesa de 0 a 100) e o placar da semana (com o Clã Sanguis Noctis), as últimas semanas fechadas e se os avisos automáticos estão ligados; o ranking dos 20 melhores jogadores; os banidos do jogo e as últimas 10 batalhas. A guerra só aparece depois que alguém usa `!guerra` no grupo. Números aparecem mascarados e cada jogador tem um identificador opaco.

**O que dá para fazer (e só isso).** Em cada jogador: **Banir**, **Desbanir** e **Zerar esperas** (treino, batalha, evento, trabalho e prisão de RP). O painel chama `GameService.admin` (o mesmo código do `!admin ban`, `!admin unban` e `!admin resetcooldown`) dentro da transação do grupo, então valem as mesmas regras: só dono cadastrado e o número do desenvolvedor não pode ser banido. Passa pela revisão em duas etapas de sempre (resumo → confirmar, 90 s, uso único, preso à sessão) e é recusada se o jogador mudou depois da revisão. Banir cancela os convites de RP pendentes e não mexe em saldo, lobos nem clã. Moedas e lobos **não** são alterados aqui (a emissão de WoK fica na aba Economia).

**O que não tem botão, de propósito.** Criar, dissolver, expulsar, mudar líder e tomar território: o jogo só permite essas ações ao próprio jogador/líder, dentro da partida, e não existe operação de administração para isso. O painel não inventa um caminho paralelo e não mostra botão que não teria serviço oficial por trás. Avisos automáticos da guerra continuam por `!guerra avisos on/off`.

## Administração (Fase 6)

Menu **Administração**. Três blocos, cada um pelo caminho oficial do bot.

**Donos.** Mostra quem tem autoridade de dono, sempre com número mascarado e a função: **Criador** (dono absoluto, número fixo do projeto), **Dono principal** (o primeiro de `BOT_OWNER`), **Dono do ambiente** (`BOT_OWNERS`) e **Cadastrado** (os que entram por `!donos` ou por aqui). Os cadastrados são guardados no mesmo lugar e pelo mesmo `createSettings` do `!donos` (`settings.set('owners', ...)`), que já grava `security_audit`; não existe lista paralela, então cadastrar pelo painel vale no WhatsApp na hora e vice-versa. As regras são as do `!donos`:
- só o **criador ou o dono principal** cadastram e removem (um dono comum vê a lista, sem botões);
- o criador, o dono principal e os do ambiente **não podem ser removidos** (os do ambiente só saindo de `BOT_OWNERS` na instalação);
- no máximo **20** cadastrados; número inválido (10 a 15 dígitos), já dono ou o do criador é recusado com a explicação.

**É uma operação crítica**: revisão (resumo com o número mascarado e o aviso do que o número passa a poder fazer) → **código de 6 dígitos enviado ao seu WhatsApp privado** → você digita o código → só então grava. O código vale 90 s, é de uso único e preso à sua sessão; 3 erros bloqueiam a revisão. Sem WhatsApp conectado a operação nem começa. Remover derruba o acesso ao painel daquele número **na hora** (o dono é conferido a cada requisição). Ninguém consegue remover o criador nem o dono principal, e dono cadastrado comum não vê botões de cadastro/remoção.

**Atualização (somente leitura).** Mostra versão, Node, Baileys, commit instalado, em execução e o mais novo no GitHub (consulta com cache de 1 min e limite de 6 s; se o GitHub não responder, o campo aparece como "—", nunca um valor inventado) e o relatório da última tentativa: etapa, código, motivo, testes que falharam (até 10) e se houve volta à versão anterior. Vem do `UpdateService.diagnostic()`, o mesmo do `!atualizar diagnostico`; o painel só repassa campos escolhidos (commits com 7 caracteres, textos curtos), sem caminhos do servidor nem credenciais. **Aplicar a atualização continua só pelo WhatsApp (`!atualizar bot`)**, porque ela troca os arquivos e reinicia o bot, o que derrubaria o próprio painel no meio da operação.

**Backups do jogo da alcateia.** Lista os 20 mais recentes (nome, tamanho, data), o total e o espaço usado, e **Criar backup agora** chama o mesmo `BackupManager` do backup automático (a cada 6 h) e do `!admin backup`. Há um intervalo mínimo de 30 s entre dois backups manuais (429 `muito_cedo`); uma falha ao gravar (disco cheio, por exemplo) aparece como erro genérico e o detalhe vai para o log, não para a tela. O painel **não baixa nem abre** o conteúdo dos arquivos (têm todos os jogadores do bot).

**O que o backup cobre e o que não cobre.** É uma cópia do **jogo da alcateia** (grupos, jogadores, clãs, rp e o estado por grupo, com o saldo vindo das carteiras universais no momento da cópia), gravada em `storage/alcateia/backups` com permissão restrita. **Não** é um backup do banco SQLite inteiro (ativações, auditoria, mensagens, licença, sessão do WhatsApp). O atualizador, por conta própria, copia as pastas protegidas (`data`, `storage`, `sessions`, `auth` e o `.env`) antes de cada atualização, para a sua recuperação; o painel não lista nem restaura essas cópias.

**Por que não há botão "Restaurar".** O bot não tem uma rotina de restauração e eu não consegui comprovar uma segura. Com o SQLite ligado (o normal), o estado oficial do jogo fica em `universal_game_states` e `universal_wallets`; copiar o arquivo do backup por cima de `storage/alcateia/database.json` **não** troca esse estado (o bot continua usando o SQLite). Um botão que fingisse restaurar seria uma funcionalidade fictícia, então não existe. Se precisar voltar atrás, guarde os arquivos de `storage/alcateia/backups` e peça a quem mantém o bot para montar a restauração a partir deles com o jogo parado.

### Testes de carga (o que foi medido e o que não foi)

`test/web-load.test.js` sobe o servidor real e um SQLite real com **200 grupos, 20 000 carteiras e 600 perfis** no grupo mais cheio e verifica:
- 120 leituras simultâneas em 5 sessões (o máximo por dono) sobre dashboard, grupos, economia e detalhes: todas 200, JSON íntegro, banco `ok` no `integrity_check`. Neste contêiner de teste o tempo total foi de cerca de 0,4 s por rodada (p95 por pedido ≈ 0,4 s, com os 120 pedidos disparados ao mesmo tempo); **são números do ambiente de teste, não da Bronxys**.
- o limite de 120 pedidos/min por sessão: o excesso recebe 429 com `Retry-After`, outra sessão segue sendo atendida e, passada a janela, a sessão volta;
- 60 tentativas simultâneas de login com token inválido: nenhuma aceita, 429 por IP, sem 5xx, e a sessão que já existia continua válida;
- enxurrada de 40 revisões de emissão: no máximo 20 pendentes aceitas, o resto 429, **nenhum saldo muda** e só as aceitas enviam código;
- 12 aplicações simultâneas do mesmo token de confirmação: **uma** emissão, saldo +1 vez (duas camadas protegem: token consumido antes de executar e impressão digital do saldo);
- a 6ª sessão de um dono derruba a mais antiga (401, nunca 5xx).

Não foi medido: desempenho com muitos usuários (o painel é para poucos donos), com um banco de produção real, com a rede da hospedagem ou com o WhatsApp conectado.

## Como o acesso funciona

1. O dono envia `!painel` **no privado** do bot (em grupo o bot recusa e não mostra link).
2. O bot confere se é dono cadastrado e envia duas mensagens: as instruções e, separado, o link.
3. O link vale **5 minutos** e funciona **uma única vez**. Pedir outro link invalida o anterior.
4. O navegador troca o link por uma sessão (cookie `HttpOnly`, `SameSite=Strict`; `Secure` com HTTPS). A sessão cai após **30 min parada** ou **8 h no total**.
5. `!painel sair` encerra todas as sessões e links pendentes. `!painel sessoes` lista. `!painel status` mostra a configuração.

Segurança aplicada (todas com teste automatizado em `test/web-panel*.test.js`): token aleatório de 256 bits guardado só como hash; uso único; expiração; sessão presa ao navegador que entrou; dono conferido de novo a cada requisição (remover o dono derruba o acesso na hora); proteção CSRF (token + cabeçalho `Origin`); verificação de `Host`; limite de tentativas por IP e por sessão; corpo de requisição limitado a 4 KB; cabeçalhos de segurança e CSP sem script/estilo embutido; rotas fixas (nenhum arquivo é lido a partir da URL); erros genéricos sem detalhe interno; auditoria sem token, cookie ou IP completo.

## Configuração (Bronxys / Pterodactyl, sem terminal)

O painel **só liga** se `PANEL_PORT` estiver definido. Sem isso o bot funciona exatamente como antes.

Onde definir: no gerenciador de **Arquivos** do servidor, edite o arquivo `.env` (o mesmo onde ficam `BOT_OWNER` e as chaves) e acrescente:

```
PANEL_PORT=25570
PANEL_PUBLIC_URL=https://painel.seudominio.com
```

| Variável | Obrigatória | O que faz |
| --- | --- | --- |
| `PANEL_PORT` | sim | Porta em que o painel escuta. Precisa ser uma porta que a hospedagem liberou para o seu servidor (aba **Rede / Network** do servidor). |
| `PANEL_PUBLIC_URL` | sim | Endereço que o dono abre no navegador, **sem caminho** (`https://painel.exemplo.com`). Precisa ser `https://`. É dele que o bot monta o link. |
| `PANEL_HOST` | não | Interface de escuta (padrão `0.0.0.0`). Use `127.0.0.1` se houver um proxy na mesma máquina. |
| `PANEL_TRUST_PROXY` | não | `1` só se um proxy reverso seu estiver na frente: passa a confiar em `X-Forwarded-For`/`X-Forwarded-Host`. Nunca use sem proxy. |
| `PANEL_ALLOW_HTTP` | não | `1` permite `http://` **apenas para teste**. O tráfego (inclusive o link) não é criptografado, os prazos ficam menores (link 2 min, sessão ociosa 10 min, máximo 30 min), o painel mostra faixa vermelha e o console avisa. Não use em rede pública. |

Depois de salvar o `.env`, reinicie o servidor pelo painel da Bronxys.

### O que eu NÃO consegui confirmar

- Se a sua hospedagem libera **porta extra** de entrada (precisa aparecer na aba Rede/Network). Se não aparecer, peça ao suporte da Bronxys.
- Como obter **HTTPS**. O bot não encerra TLS sozinho nesta fase: é preciso um proxy ou túnel na frente (por exemplo Cloudflare Tunnel, Caddy ou Nginx) apontando para a porta do painel. Se a Bronxys não oferecer isso, use o modo de teste `PANEL_ALLOW_HTTP=1` só para conhecer o painel.
- Custos: o painel em si não tem custo. Porta extra, domínio ou túnel dependem da hospedagem — confirme com ela.

### Teste de alcance da porta (opcional, antes de configurar o painel)

O bot já tem um endpoint de saúde que só liga quando existe a variável `PORT`. Para saber se a porta chega de fora: defina `PORT=<a porta liberada>` no `.env`, reinicie e abra `http://IP-DO-SERVIDOR:porta/healthz`. Se mostrar `{"status":"ok"}`, a porta funciona. Depois **remova `PORT`** (não use o mesmo número em `PORT` e `PANEL_PORT`: o segundo não conseguiria abrir a porta).

### Como verificar que deu certo

1. No console aparece: `Painel web ouvindo na porta ...` (e, no modo de teste, o aviso de HTTP).
2. Abrir `PANEL_PUBLIC_URL` no navegador mostra a tela **Painel protegido**.
3. No privado do bot, `!painel` entrega o link; abrir leva ao dashboard.
4. `!painel sair` encerra o acesso; recarregar volta à tela protegida.

Se `!painel` responder "PAINEL WEB DESLIGADO", a mensagem lista exatamente o que falta definir.

## Atualização do bot

Os atualizadores antigos (anteriores ao commit `43ee925`) recusam versões com mais de 500 arquivos gerenciados. A main foi mantida com 485 arquivos, dentro desse limite, para que `!atualizar bot` funcione também nessas instalações e traga o atualizador novo, que não tem teto de arquivos. Se `!atualizar bot` já falhou com `UPDATE_FAILED` na etapa "consulta ao GitHub", é este limite: veja `docs/ATUALIZACAO-BRONXYS.md`. A interface do painel fica em arquivos `.txt` dentro de `src/web/ui/` porque o atualizador só instala certas extensões; não renomeie esses arquivos.

## O que o painel nunca faz

Não apaga nem reinicia banco, sessões do WhatsApp, saldos, investimentos, profissões, famílias, clãs, territórios, lobisomens, experiência, inventários, configurações, permissões, donos, histórico, backups, `.env` ou credenciais. Os únicos dados que ele escreve são: (1) as ativações do grupo escolhido, pelo gerenciador oficial (`group_activations`, `activation_audit` e o espelho nas colunas legadas de `groups` que o próprio gerenciador já mantém); (2) as autorrespostas e respostas simples do grupo escolhido (`smart_responses`, `auto_replies`), pelos serviços do bot; (3) o zerar de avisos (`group_warnings` e o evento em `group_warning_events`), pelo serviço de moderação; (4) a emissão de WoK coin, **somente** por `donateWok` do jogo (nunca por SQL nos saldos), com código no WhatsApp; (5) o ban, o desban e o zerar de esperas de um jogador, **somente** por `GameService.admin` na transação do grupo; (6) o cadastro e a remoção de donos, **somente** por `createSettings` (`owners`), com código no WhatsApp; (7) um arquivo de backup novo do jogo da alcateia, pelo `BackupManager` (nunca apaga nem sobrescreve backups); e (8) o registro de auditoria dele mesmo (`security_audit`, ações `panel.*`). Não cria banco nem tabela nova. Não exibe senha, token, chave de licença nem número completo de ninguém.

## Limitações conhecidas

- As sessões ficam na memória: reiniciar o bot (inclusive por `!atualizar`) desconecta o painel; é só pedir outro link.
- O texto do link continua no histórico do chat privado até você apagá-lo; ele já não vale depois de usado ou de 5 minutos.
- Só donos. Admins de grupo ainda não têm acesso (decisão padrão desta fase: reduz o risco; pode ser reavaliada).
- A confirmação das mudanças é feita dentro do painel (duas etapas); a **emissão de WoK** e o **cadastro/remoção de donos** exigem também o código enviado ao WhatsApp.
- A emissão de WoK **não foi exercitada com um WhatsApp real conectado nem com o jogo real**: os testes usam a regra real `applyDonation`, o banco real e um socket simulado. Teste com uma quantia pequena num grupo seu antes de confiar.
- Cada pedido ao painel tem no máximo 4 KB: uma resposta com textos muito longos e com muitos acentos/emojis pode ser recusada por tamanho (a tela mostra o aviso).
- Só texto pode ser cadastrado como autoresposta pelo painel; mídia continua pelo WhatsApp. Editar uma regra existente não é possível: apague e crie outra.
- Avisos só podem ser **zerados** (não há "dar aviso" pelo painel).
- Recursos da LOBO SECURITY só mudam pelo WhatsApp.
- Licença do bot (Painel Lobo Bot): sem licença ativa, todas as **ações** do painel (revisar e aplicar mudanças em grupos, respostas, avisos, economia, alcateias e administração) são recusadas com a mensagem de que o bot está sem licença; nada é gravado e nenhum código é enviado ao WhatsApp. As telas de consulta continuam abrindo. Enquanto a chave pública da licença estiver vazia no código, nada disso muda. Detalhes: [ACESSO-PAGO.md](ACESSO-PAGO.md).
- Não há "ativar tudo" em massa nem edição de vários grupos de uma vez: um grupo por vez.
- Os testes automatizados usam o gerenciador, os serviços de respostas/avisos/segurança e o banco escopado (particionado por grupo) reais do bot em memória, e as telas foram conferidas em navegador real com dados fictícios. **Não foi testado com um grupo real do WhatsApp conectado**: a consulta "o bot é admin" depende da conexão ao vivo e só foi exercitada com um simulador.
- Alcateias: a leitura com SQLite percorre o estado de todos os grupos a cada pedido (cópia em memória); é aceitável para uma pessoa usando o painel, mas cresce com o número de grupos com jogo. Ban/desban/zerar esperas foram testados com o plugin e o `GameService` reais (arquivo e SQLite com carteira universal), **não** com um grupo real do WhatsApp.
- Alcateias: nome e número de quem aparece vêm do cadastro do jogo; um jogador que mudou de número aparece como outro perfil.
- Administração: cadastro e remoção de donos, e a criação de backup, foram testados com o armazenamento (`createSettings`), a biblioteca de donos e o `BackupManager` reais, **não** com um WhatsApp conectado (o código é enviado por um socket simulado nos testes). O diagnóstico de atualização usa o `UpdateService` real sobre uma pasta temporária.
- Administração: **não há restauração** de backup (nem pelo painel nem por rotina do bot) e a atualização só é aplicada pelo WhatsApp. Backups cobrem só o jogo da alcateia, não o banco inteiro.
- Estatísticas de uso por comando não existem porque o bot não guarda essa contagem; o painel não mostra números inventados no lugar.
- Lojas, inventários, profissões, minijogos e permissões por comando não têm módulo no painel: nenhuma dessas áreas aparece com botão que não funcione.
- Nenhuma auditoria de segurança independente foi feita; os testes são os do projeto.

## Resolução de problemas

| Sintoma | Causa provável |
| --- | --- |
| `!painel` diz "PAINEL WEB DESLIGADO" | `PANEL_PORT` ou `PANEL_PUBLIC_URL` ausentes/inválidos; a mensagem diz qual. |
| Console: `EADDRINUSE` | A porta já está em uso (talvez `PORT` igual a `PANEL_PORT`). O bot continua normalmente, sem painel. |
| Navegador não abre o endereço | Porta não liberada na hospedagem ou proxy/túnel não configurado. |
| "Link não aceito" | Link já usado, expirado (5 min) ou substituído por outro pedido. |
| "Sessão encerrada" | 30 min parada, 8 h de uso, `!painel sair` ou o bot reiniciou. |
| Erro 421 | O endereço aberto não é o de `PANEL_PUBLIC_URL`. |
