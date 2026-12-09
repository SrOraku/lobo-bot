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
- O limite de 500 arquivos e 15 MiB do atualizador antigo subiu para 2000 arquivos e 96 MiB.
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

**Causa:** atualizadores instalados antes do commit `43ee925` recusam qualquer versão com **mais de 500 arquivos gerenciados**. O projeto passou desse número quando o painel web entrou (a main tem hoje mais de 520). Esses atualizadores lançam "Manifesto de atualização inválido" sem código, e a mensagem só dizia "Não consegui concluir esta etapa". Confirme com `!atualizar status`: se o **commit instalado** for mais antigo que `43ee925`, é este caso. (Reproduzido em teste: o código antigo aceita 499 arquivos e recusa 525; com o limite em 2000 aceita os dois.)

**Como destravar sem terminal** (o atualizador antigo não consegue instalar a versão que o corrige, então a edição é manual e acontece uma vez só):
1. No gerenciador de **Arquivos** da hospedagem, abra `src/updater/source.js`.
2. Procure `files.length > 500`. São **3 ocorrências**: troque o `500` por `2000` nas três (não mexa em outros números `500` do arquivo).
3. Salve e **reinicie o servidor** pelo painel da hospedagem: o bot guarda o código antigo na memória, então só a edição não basta.
4. Envie `!atualizar bot`. A atualização traz o atualizador novo, que já tem o limite de 2000 e mostra o motivo real das falhas.

Alternativa: o caminho do ZIP da seção anterior ("recuperação segura") também resolve, porque troca os arquivos do atualizador junto com o resto.

**O que mudou para esse tipo de falha não se repetir às cegas:**
- Erro sem código conhecido agora mostra `Detalhe: …` na mensagem do `!atualizar bot`, em `!atualizar diagnostico` e na tela Administração do painel. O detalhe é a primeira linha da mensagem do erro, filtrada (sem caminhos do servidor nem segredos, até 200 caracteres); nunca vem de stderr/stdout nem dos testes críticos.
- Passar do limite de arquivos tem código próprio, `MANIFEST_TOO_LARGE`, com a explicação.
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
