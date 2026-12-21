# Atualização pelo WhatsApp na Bronxys — causa, correção e recuperação

Este guia vale para quem usa o painel Pterodactyl (sem terminal). Tudo que está aqui **preserva** banco, sessões do WhatsApp, `.env`, saldos de WoK, investimentos, profissões, famílias, clãs, territórios, lobisomens, XP, inventários, configurações, permissões, donos, histórico e backups.

## O que aconteceu em 07/12/2026

`!atualizar bot` terminava com **ATUALIZAÇÃO NÃO CONCLUÍDA — Etapa: testes críticos — Código: UPDATE_FAILED**.

- O atualizador baixa a versão nova para uma pasta de preparo (`updates/stage-*`) e roda `npm test` **só com os arquivos que ele instala**. A pasta `docs/` e a `.github/` não são instaladas.
- O teste `test/fun-docs.test.js` lia `docs/ENTRETENIMENTO.md`. Fora do repositório o arquivo não existe, o teste reprovava e a versão nova não era aplicada (os arquivos antigos ficavam intactos, como deve ser). No computador e no GitHub Actions o arquivo existe, por isso lá tudo passava.
- Corrigido na main (PR #26): sem `docs/` o teste se ignora; no CI (`CI=true`) ele continua obrigatório.
- A falha de **auditoria** do GitHub (execução 47842283500) era outra coisa, sem relação com a atualização: avisos novos de segurança em `ws` (GHSA-37g9-w4hg-h9qr) e `minimatch` (GHSA-cf2h-pxjq-68xw). Corrigido com `ws 8.23.1` e `minimatch 11.0.12`. A auditoria roda no CI e passa.
- A versão do pacote é sempre `1.0.0`: ela **não** mostra qual código está instalado. Use o **commit**.

## O que mudou no atualizador

- `npm test` agora é o executor `scripts/run-tests.js`: ajusta quantos testes rodam em paralelo à memória do servidor, dá aos testes só o ambiente do CI (sem seus segredos), tem prazo de 9 minutos e grava `updates/last-test-report.json` com os testes reprovados, o código de saída, o sinal e a suspeita de falta de memória.
- Cada tentativa grava `updates/last-report.json` (etapas, tempos, commit, testes) e uma linha em `updates/history.jsonl` (últimas 50).
- Os erros mostram o teste exato: `Primeiro erro: test/arquivo.test.js:12 › nome do teste — motivo`. Códigos novos: `TESTS_FAILED`, `TESTS_TIMEOUT` e `TESTS_KILLED` (provável falta de memória).
- `!atualizar diagnostico` mostra tudo isso no WhatsApp. `!atualizar status` agora mostra **commit instalado**, **commit em execução** e o **commit do GitHub**.
- O processo que instala diz só "ATUALIZAÇÃO INSTALADA". Quem diz **"ATUALIZAÇÃO ATIVA"** (com o commit) é o processo novo, depois de reiniciar. Se a verificação de saúde reverter a versão, a mensagem é "NÃO ATIVADA".
- O atualizador novo **não tem teto de quantidade de arquivos** (o antigo recusava mais de 500). Continuam valendo o hash SHA-1 de cada arquivo, o manifesto SHA-256, o tamanho máximo de cada arquivo (2 MiB; as mídias oficiais têm limite próprio) e 96 MiB no total (o antigo: 15 MiB).
- O CI roda `npm run test:staged`: copia só os arquivos que o atualizador instala e roda os testes ali — o mesmo cenário do servidor.

## Como instalar a correção na Bronxys

**Caminho normal (nenhum arquivo manual):** mande `!atualizar bot`. A main já contém a correção do teste que travava a instalação, então o atualizador que já está instalado consegue baixar e aplicar. Depois que o bot voltar, envie `!atualizar status` e confira se o **commit instalado** é igual ao **commit em execução**.

Se aparecer erro, envie `!atualizar diagnostico` e me mande o resultado.

**Se o `!atualizar bot` continuar falhando (recuperação segura, sem apagar nada):**

1. No painel, pare o servidor.
2. Em **Arquivos**, **não mexa** em: `.env`, `data/`, `sessions/`, `auth/`, `storage/`, `backups/`, `updates/`, `node_modules/`.
3. Baixe o ZIP da main (https://github.com/SrOraku/lobo-bot/archive/refs/heads/main.zip), envie para a raiz do bot e use **Descompactar**. O conteúdo vem dentro de uma pasta `lobo-bot-main/`.
4. Mova de dentro de `lobo-bot-main/` para a raiz (substituindo): `src/`, `scripts/`, `plugins/`, `addons/`, `test/` e os arquivos soltos (`package.json`, `package-lock.json`, `manifest.json`, `.version`, `atualizar.sh`, `*.md`). **Não** mova nada com os nomes protegidos do passo 2.
5. Troque o comando de inicialização para `bash atualizar.sh` (ele confere/instala as dependências antes de iniciar, mantendo a mesma entrada do `npm start`) ou deixe `npm start`, tudo em minúsculas, com a opção de instalar módulos ligada.
6. Inicie o servidor e envie `!atualizar status`.
7. Apague o ZIP e a pasta `lobo-bot-main/` depois de conferir.

## Falhou em "testes críticos" com `UPDATE_FAILED` na Bronxys (causa: a instalação é uma cópia git)

**Sintoma:** depois de passar da consulta ao GitHub (seção seguinte), `!atualizar bot` responde "ATUALIZAÇÃO NÃO CONCLUÍDA — Etapa: testes críticos. Código: UPDATE_FAILED. Não consegui concluir esta etapa". Nada é aplicado; o bot segue como estava.

**Causa raiz (reproduzida com o atualizador antigo real, o commit `194a126`):** a Bronxys instala o bot por **Git Clone**, então a pasta do bot tem um `.git`. O atualizador monta a pasta de preparo (`updates/stage-*`) **dentro** dessa pasta e roda `npm test` ali. Um teste de trava que eu tinha acrescentado chamava `git ls-files`; dentro da pasta de preparo o git achava o `.git` da instalação, respondia **0 arquivos**, e o teste reprovava com `a lista tem de existir (0)`. No GitHub Actions e nos meus testes não existe `.git` acima da pasta de preparo, por isso nunca tinha falhado. Era **1 teste em 1575**; o resto passava (inclusive no Node 24.18.0 com as dependências de produção). O atualizador antigo não diz qual teste caiu, por isso a mensagem era genérica.

**Correção:** o teste agora lê o `manifest.json` (sem git) e existe um teste de regressão que roda a conferência dentro de uma cópia git. O `npm run test:staged` do CI agora também monta `updates/stage-ci` dentro de uma cópia git, para qualquer diferença desse tipo aparecer no CI antes de chegar à hospedagem. Como o atualizador roda os testes **da versão nova**, basta atualizar: o teste corrigido já vem na própria atualização.

**Como atualizar pelo celular (nada de terminal, nada é apagado):**
1. Se você editou `src/updater/source.js` (trocou 500 por 2000), **não precisa desfazer**: o atualizador substitui esse arquivo.
2. Envie `!atualizar bot` no privado.
3. Quando o bot reiniciar, envie `!atualizar status`. Agora ele mostra o **commit instalado**, o **commit em execução** e o do **GitHub**, e `!atualizar diagnostico` existe.
4. Se falhar de novo, **abra no gerenciador de Arquivos `updates/last-test-report.json`** e me mande o conteúdo (só tem nomes de testes, memória e versão do Node; sem senhas, sessão ou dados). Também sirvo-me de `updates/last-error.json`.

**Não use o "Git Pull" da hospedagem para isto.** Como o atualizador já trocou arquivos, o git vê alterações locais e pode recusar o pull (por causa dessas alterações). Não use `git reset --hard` nem `git clean`. A atualização pelo WhatsApp não depende do git.

**Diagnóstico completo no console (somente leitura):** depois de atualizar, no painel da hospedagem coloque no campo **EXTRA** da inicialização `node scripts/diagnostico-instalacao.js` e reinicie o servidor (se não houver EXTRA, use `node scripts/diagnostico-instalacao.js; ` antes do comando que já está em START). O console mostra: versão e commit instalados, se o atualizador é o novo, se a instalação é cópia git, memória e CPU, arquivos que não conferem com o `manifest.json` e resíduos de versões anteriores, se `better-sqlite3`/`sharp` carregam, se as pastas de dados existem (só a existência) e **a última falha, com os testes que reprovaram**. Ele não altera, não move e não apaga nada, não lê o `.env`, as sessões nem o banco, e não impede o bot de iniciar. Depois de ler, volte o campo EXTRA ao que era.

**O que foi e o que não foi testado:** reproduzi a falha e a correção com o código real do atualizador antigo (`194a126`), numa instalação git com o limite 500→2000 editado à mão, banco SQLite com saldo, sessão e `.env`: com a main anterior dá exatamente a sua mensagem; com a correção, 485 de 485 arquivos idênticos, dados intactos, atualizador novo instalado. Também rodei a suíte inteira no Node 24.18.0 com `npm ci --omit=dev` e `.git` acima da pasta de preparo (1574 ok, 0 falhas). **Nada disso foi executado na Bronxys real.**

## Falhou em "testes críticos" com `TESTS_FAILED` só em `test-runner-stdout.test.js` (11/12/2026)

**Sintoma:** `!atualizar diagnostico` mostra `TESTS_FAILED` com 1576 testes ok e 1 falha: `test/test-runner-stdout.test.js › executor: aponta o teste que falhou, o motivo e o arquivo que nem carregou — Cannot read properties of undefined (reading 'name')`. Nada foi aplicado.

**Causa raiz (reproduzida):** o executor de testes (`scripts/run-tests.js`) esconde caminhos da máquina nas mensagens chamando `os.homedir()`. Quando o servidor não tem `HOME` e o usuário do processo não tem entrada no `/etc/passwd` (contêiner iniciado com um uid numérico), `os.homedir()` **lança** `ERR_SYSTEM_ERROR (uv_os_homedir ENOENT)`. O teste em questão roda o executor num ambiente reduzido (só `PATH`, de propósito, para provar que segredos não chegam aos testes), então lá `os.homedir()` lançava; o relatório saía sem o teste que reprovou e a verificação acusava o erro acima. O mesmo `os.homedir()` sem proteção existia em `safeText()` (a mensagem de falha do próprio atualizador) e no diagnóstico da instalação: numa hospedagem assim, a explicação de uma falha viraria outra falha.

**Correção:** um único ajudante (`src/utils/safe-os.js`) lê o diretório do usuário e o temporário sem nunca lançar erro, ignora vazio e `/` (trocar `/` estragaria o texto inteiro) e é usado nos três lugares. Há testes de regressão que reproduzem o erro em qualquer máquina, inclusive uma execução aninhada do executor com `os.homedir()` quebrado.

**O que foi e o que não foi testado:** reproduzi a falha com o Node 24.18.0 exato do seu relatório, rodando como um usuário sem entrada no passwd e sem `HOME`: antes da correção o teste reprovava com a mesma mensagem; depois, os 14 testes do arquivo passam. Desfazendo só a correção, os 3 testes novos reprovam. **Não** rodei na Bronxys: a causa na sua hospedagem é a explicação que melhor combina com o sintoma (reproduzi o efeito, não vi o `/etc/passwd` do seu servidor).

## Falhou na "consulta ao GitHub" com `UPDATE_FAILED` (limite de 500 arquivos do atualizador antigo)
(limite de 500 arquivos do atualizador antigo)

**Sintoma:** `!atualizar bot` responde "ATUALIZAÇÃO NÃO CONCLUÍDA — Etapa: consulta ao GitHub. Código: UPDATE_FAILED". Nada é baixado nem trocado; o bot segue como estava.

**Causa (confirmada rodando o código real do atualizador antigo):** atualizadores anteriores ao commit `43ee925` recusam qualquer versão com **mais de 500 arquivos gerenciados**. O painel web levou a main a 526 (525 no manifesto). Eles lançam "Manifesto de atualização inválido", sem código, e a mensagem só dizia "Não consegui concluir esta etapa".

**Versão de transição (a correção):** a main passou a ter **485 arquivos gerenciados**, dentro do limite do atualizador antigo, e continua com tudo: o painel das seis fases, todos os comandos e todos os testes. Nenhum teste foi removido. 53 arquivos de teste pequenos foram juntados em 12 (cada original virou um bloco com o mesmo conteúdo e a mesma ordem; o nome de cada teste não mudou). Então **o `!atualizar bot` volta a funcionar nas instalações antigas, sem terminal e sem reinstalar**:

1. Envie `!atualizar bot`. O atualizador antigo baixa a versão de transição, confere o hash de cada arquivo e o manifesto, roda os testes e só então troca os arquivos (com backup do código e dos dados).
2. Depois que o bot reiniciar, a instalação já tem o **atualizador novo, sem teto de arquivos**. Envie `!atualizar status` e confira que o **commit instalado** é igual ao **commit em execução**; `!atualizar diagnostico` passa a existir.
3. Dali em diante o `!atualizar bot` aceita qualquer quantidade de arquivos.

**Limite de arquivos da main: 10.000** (trocado de 500 a pedido do dono, em 13/12/2026). O atualizador novo não tem teto de quantidade; uma instalação que ainda tenha o atualizador antigo (anterior a `43ee925`) recusa a main quando ela passar de 500 arquivos gerenciados e precisa do passo manual acima uma única vez. O limite de 15 MiB continua no teste `transição: a main continua dentro do limite de arquivos`.

**O que foi testado, e o que não foi:**
- O código real de três atualizadores antigos (commits `7462adf`, `ebe8d4b` e `ec37093`) foi executado contra a versão de transição: a consulta passa e cada arquivo é baixado e conferido pelo hash.
- Uma atualização completa, com o atualizador antigo `UpdateService` de verdade, partindo de uma instalação do commit antigo com banco SQLite, sessão, `.env` e dados da alcateia: arquivos finais idênticos aos da versão (byte a byte), dados protegidos intactos, backup criado. Com testes reprovados ou arquivo adulterado, a atualização é recusada e o código antigo permanece.
- **Não foi testado no servidor da Bronxys**, nem com o WhatsApp real. Não dá para saber de qual commit a sua instalação parte; veja `updates/state.json` (campo `sha`) ou `!atualizar status`.
- Atualizadores **anteriores ao commit `ec37093` (19/11/2026)** também recusam arquivo com mais de 2 MiB, e as duas imagens de boas-vindas e despedida têm 2,6 MiB. Nesses, depois de passar da consulta, a falha passa a ser na etapa "download dos arquivos" (`Arquivo da atualização excede o limite`); para eles vale o plano B abaixo (ZIP). Pelo histórico desta instalação (a atualização de 07/12 chegou à etapa de testes, o que exige baixar essas imagens), a sua deve ser mais nova que isso, mas isso é dedução, não confirmação.
- O `ec37093` faz 62 consultas ao GitHub (o limite sem token é 60 por hora): se aparecer limite de consultas, tente de novo depois de uma hora. Os commits `ebe8d4b` e `7462adf` fazem 2.
- Instalações montadas por ZIP (sem `updates/state.json`) mantêm também os 53 arquivos de teste antigos depois da atualização, porque o atualizador só apaga o que ele mesmo instalou antes. Eles continuam passando; só duplicam testes.

**Se mesmo assim a atualização travar** (instalação muito antiga, ou outro erro), o plano B continua sem terminal:
1. No gerenciador de **Arquivos**, abra `src/updater/source.js`.
2. Procure `files.length > 500`. São **3 ocorrências**: troque o `500` por `100000` nas três (não mexa em outros números `500` do arquivo).
3. Salve e **reinicie o servidor** pelo painel da hospedagem: o bot guarda o código antigo na memória, então só a edição não basta.
4. Envie `!atualizar bot`.

Ou use o ZIP, como na seção "recuperação segura" acima: ele troca os arquivos do atualizador junto com o resto.

**O que mudou para esse tipo de falha não se repetir às cegas:**
- Erro sem código conhecido mostra `Detalhe: …` na mensagem do `!atualizar bot`, em `!atualizar diagnostico` e na tela Administração do painel. O detalhe é a primeira linha da mensagem do erro, filtrada (sem caminhos do servidor nem segredos, até 200 caracteres); nunca vem de stderr/stdout nem dos testes críticos.
- Isso só vale depois que o servidor estiver com o atualizador novo.

## Falhou com "Falta espaço em disco … há 97 MB livres e preciso de cerca de 192 MB"

**Sintoma:** `!atualizar bot` respondeu "ATUALIZAÇÃO NÃO CONCLUÍDA — Etapa: testes críticos. Código: TESTS_FAILED", com o primeiro erro em `test/update-service.test.js:58` dizendo "Falta espaço em disco … há 97 MB livres e preciso de cerca de 192 MB". Nada foi aplicado.

**Causa:** quem reprovou foi um **teste**, não a checagem do atualizador. Os testes do atualizador montam uma instalação de mentira na pasta temporária do sistema, e esse teste media o espaço livre de verdade dela. No Pterodactyl a pasta temporária costuma ser uma área pequena, na memória (100 MB por padrão): 97 MB livres, abaixo dos 192 MB que a checagem pedia. A checagem do próprio atualizador, na pasta do bot, tinha passado; se não tivesse, o erro seria `DISK_SPACE_LOW` antes de baixar. Dentro do contêiner o sistema informa o espaço livre do disco da máquina, não o do seu plano: o limite do plano só aparece no painel.

**Correção:**
- PR #60: os testes do atualizador não dependem mais do espaço livre do servidor.
- Depois: atualizador mais leve e limpeza automática (veja "Infraestrutura" em `docs/ECOSSISTEMA-UNIVERSAL.md`). Ele pede 96 MiB para começar e 48 MiB no temporário, o backup guarda só os arquivos que mudam, ficam os 2 backups mais novos, os logs têm prazo e teto, o npm do atualizador usa um cache próprio que não fica, e há `!atualizar espaco` e `!atualizar limpar`.

**Como atualizar pelo celular:**
1. Envie `!atualizar bot` no privado. O atualizador instalado roda os testes **da versão nova**, que já vêm corrigidos. Nesta primeira vez ainda vale a checagem dele (192 MiB livres na pasta do bot), que passou na última tentativa.
2. Quando o bot voltar, envie `!atualizar espaco` para ver o que ocupa a pasta.
3. Envie `!atualizar limpar` para ver a prévia (não apaga nada) e, se concordar, `!atualizar limpar confirmar`. Três minutos depois de a versão nova ficar estável, os backups além dos 2 mais novos e as `node_modules` antigas guardadas neles já saem sozinhos.

**Se essa primeira atualização parar em `DISK_SPACE_LOW` (antes de baixar):** o atualizador antigo ainda não tem o `!atualizar limpar`. Pelo gerenciador de arquivos do painel, sem nenhuma atualização em andamento, dá para apagar sem risco para sessão, banco, carteira, `.env` e plugins:
- a pasta `.npm` (cache do npm; o npm baixa de novo o que precisar);
- dentro de `updates/`, as pastas `stage-…` (sobras de tentativas) e as `backup-…` antigas. Fique com a mais recente (o número logo depois de `backup-` é a hora em que foi criada: a última da lista em ordem alfabética é a mais nova) e com a que aparece no campo `"backup"` de `updates/state.json`. Se existir `updates/pending-release.json` ou `updates/apply-journal.json`, não apague backup nenhum;
- em `logs/`, os `lobo-AAAA-MM-DD.log` de dias antigos e os arquivos terminados em `.log.1`.

Não apague `sessions/`, `auth/`, `data/`, `storage/`, `plugins/`, `.env`, `node_modules/` nem os arquivos `updates/state.json`, `pending-release.json` e `apply-journal.json`. A pasta `.git` não é usada pelo bot, mas o "Git Pull" do painel depende dela: apagar é decisão sua.

**O que foi e o que não foi testado:** a suíte inteira passou aqui com o espaço livre simulado em 97 MB e também com uma pasta temporária real de 100 MB com 97 MB livres. A limpeza das bibliotecas foi feita de verdade numa instalação Linux x64 com Node 22 (117 MB liberados); depois dela, a verificação de inicialização, a remoção de fundo do `!sfundo` (modelos small e medium) e a suíte inteira passaram. Um `npm ci` deste projeto com o cache vazio deixou 226 MB no cache do npm. **Nada disso foi executado na Bronxys real**: quanto será liberado aí, só o `!atualizar espaco` vai mostrar.

## Se os testes reprovarem por falta de memória

O executor escolhe sozinho quantos testes rodam juntos pela memória livre. Para forçar um por vez, crie no painel a variável de ambiente `LOBO_TEST_CONCURRENCY=1`. O resumo `🧠 Suspeita de falta de memória` e o código `TESTS_KILLED` indicam esse caso.

## Onde olhar

| O quê | Onde |
|---|---|
| Última tentativa (etapas, tempos, commit, testes) | `updates/last-report.json` |
| Testes da última execução (reprovados, saída, memória) | `updates/last-test-report.json` |
| Último erro | `updates/last-error.json` |
| Histórico (50 últimas) | `updates/history.jsonl` |
| Versão revertida pela verificação de saúde | `updates/rollback.json`, `updates/bad-releases.json` |
| Backup antes de cada aplicação | `updates/backup-*` |

Nenhum desses arquivos tem senhas, chaves nem caminhos do servidor (o campo `detail` do relatório é a primeira linha da mensagem do erro, já filtrada).
