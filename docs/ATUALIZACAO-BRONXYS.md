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

## Falhou na "consulta ao GitHub" com `UPDATE_FAILED` (limite de 500 arquivos do atualizador antigo)

**Sintoma:** `!atualizar bot` responde "ATUALIZAÇÃO NÃO CONCLUÍDA — Etapa: consulta ao GitHub. Código: UPDATE_FAILED". Nada é baixado nem trocado; o bot segue como estava.

**Causa (confirmada rodando o código real do atualizador antigo):** atualizadores anteriores ao commit `43ee925` recusam qualquer versão com **mais de 500 arquivos gerenciados**. O painel web levou a main a 526 (525 no manifesto). Eles lançam "Manifesto de atualização inválido", sem código, e a mensagem só dizia "Não consegui concluir esta etapa".

**Versão de transição (a correção):** a main passou a ter **485 arquivos gerenciados**, dentro do limite do atualizador antigo, e continua com tudo: o painel das seis fases, todos os comandos e todos os testes. Nenhum teste foi removido. 53 arquivos de teste pequenos foram juntados em 12 (cada original virou um bloco com o mesmo conteúdo e a mesma ordem; o nome de cada teste não mudou). Então **o `!atualizar bot` volta a funcionar nas instalações antigas, sem terminal e sem reinstalar**:

1. Envie `!atualizar bot`. O atualizador antigo baixa a versão de transição, confere o hash de cada arquivo e o manifesto, roda os testes e só então troca os arquivos (com backup do código e dos dados).
2. Depois que o bot reiniciar, a instalação já tem o **atualizador novo, sem teto de arquivos**. Envie `!atualizar status` e confira que o **commit instalado** é igual ao **commit em execução**; `!atualizar diagnostico` passa a existir.
3. Dali em diante o `!atualizar bot` aceita qualquer quantidade de arquivos.

**Enquanto houver instalação com atualizador antigo, a main precisa ficar com no máximo 500 arquivos gerenciados e 15 MiB** (o atualizador antigo consulta sempre a main). Um teste (`transição: a main continua dentro do limite do atualizador antigo`) falha se alguém passar disso. Quando todas as instalações tiverem rodado `!atualizar bot` uma vez a partir desta versão, apague esse teste: a trava deixa de ser necessária.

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
