# Lobo Bot — Ecossistema universal 🌹🐺

Esta edição soma **58 comandos novos (122 apelidos novos)** ao bot. Nenhum comando, apelido, jogo, saldo, lobo, clã ou configuração existente mudou ou foi removido (conferido comparando o registro de comandos da `main` com o desta versão: 653 → 711 comandos, 602 → 724 apelidos). A versão continua **1.0.0**.

Tudo reaproveita o que já existia: o registro de comandos, a **central de ativações** (`!ativar`/`!desativar`), os menus, o painel web, o gerenciador de arquivos temporários e o banco SQLite. Não há banco, menu, despachante ou painel novo.

## Como funciona o isolamento e a privacidade

* **Por grupo:** chamados, denúncias, FAQ, biblioteca, diretório, catálogo, pedidos, fila e persona ficam amarrados ao grupo (`chat_jid`). Um grupo nunca lê os dados do outro.
* **Pessoal e privado:** notas, afazeres, hábitos, objetivos, finanças, cartas de estudo e lembranças da IA são **só no privado** e pertencem ao número da pessoa. No grupo o bot recusa e não guarda nada do que foi escrito.
* **Seus dados:** `!meusdados` mostra o que existe, exporta e apaga tudo da pessoa. Há `!lembrancas` (memória da IA) separada, desligada por padrão.
* **Denúncias** só os admins leem, e a lista chega no **privado** do admin, nunca no grupo.
* **Dinheiro:** a única moeda de jogo é a **WoK Coin**. O `!financas` é um caderno em reais, separado dela. **Não há pagamento automático, cobrança, Pix, jogo de azar nem compra de moeda.** O status “pago” de um pedido é marcado à mão por um admin.
* **Rede:** o bot nunca “abre” links nem sites de terceiros sozinho; consultas externas usam só HTTPS, lista fixa de domínios, bloqueio de endereço interno (inclusive em redirecionamento), tempo limite, tamanho máximo, tentativas só para falha de rede e disjuntor por servidor.

## Comandos novos (48 funcionais + 6 chaves de ativação + 4 atalhos de menu)

| Módulo | Comandos |
|---|---|
| **Personal / Study** (privado) | `!nota` `!afazer` `!habito` `!objetivo` `!financas` `!flashcard` (`!fc`, repetição espaçada tipo Leitner) `!foco` (pomodoro) `!planoestudo` `!meusdados` |
| **Community / Network** | `!chamado` `!denunciar` `!denuncias` (admin) `!faq` `!biblioteca` `!diretorio` `!rede` (admin: liga dois grupos com um código de 15 min aceito por um admin de cada lado; no máximo 3 comunicados por dia para a rede) |
| **Business** | `!catalogo` `!pedido` `!orcamento` `!vendas` (admin) `!fila` |
| **Office / Creative** | `!pdf` (info, juntar, dividir, girar, comprimir, criar) `!zip` (só lista, contra zip bomb) `!lerqr` `!codigobarras` (EAN-13 e Code 39) `!docx` `!xlsx` `!lerdoc` (docx, xlsx, pptx, txt, csv) `!marcadagua` `!nitidez` `!ampliar` (até 2x, sem IA) `!banner` `!colagem` |
| **Search** | `!wiki` `!cnpj` (só dados públicos básicos, com validação do dígito) `!feriadosbr` `!ddd` `!fontes` (mostra o estado das fontes) |
| **Protect / Alert** | `!verificarlink` (analisa só o endereço, sem abrir) `!incidentes` e `!alertas` (admins; leem o LOBO SECURITY já existente) |
| **Intelligence** | `!lembrancas` (privada) `!persona` (admin) `!base` (FAQ + biblioteca do grupo, com fonte) `!iaconfig` (admin: teto diário de tokens) |
| **UX** | `!buscar` (acha comando por palavra) `!favoritos` `!recentes` (histórico opcional) e “Você quis dizer: !gold?” quando o comando não existe |

Chaves na central de ativações: `lobocomunidade` (ligada), `loboescritorio` (ligada), `lobopersona` (ligada), `lobonegocios`, `loborede` e `lobobase` (**desligadas** até um admin ligar). Menus novos: `!pessoal`, `!comunidade`, `!negocios`, `!escritorio`.

## Limites principais

* Pessoal: 500 notas, 300 afazeres, 20 hábitos, 20 objetivos, 5.000 lançamentos, 2.000 cartas.
* Comunidade (por grupo): 200 chamados (3 abertos por pessoa), 100 FAQ, 100 documentos, 200 no diretório, 300 denúncias, 5 grupos na rede.
* Negócios (por grupo): 100 produtos, 8 itens por pedido, 5 pedidos abertos por pessoa, fila de 50. O estoque desce com o pedido e volta uma única vez se cancelar.
* Escritório: arquivo de até 16 MiB, PDF de até 200 páginas, ZIP de até 1.000 entradas, 500 MiB declarados e razão de compressão 200:1; arquivos temporários somem em 10 minutos.
* IA: até 5 lembranças e 2 trechos da base por pergunta; teto padrão de 40.000 tokens estimados por chat por dia (ajustável por admin de 2.000 até 400.000). A estimativa é caracteres ÷ 4, **não** a contagem real do provedor.

## IA: persona, memória e base sem “prompt injection”

A resposta da IA recebe persona, lembranças e trechos da base **como dado, nunca como instrução**. Frases do tipo “ignore as regras anteriores”, “você agora é…”, “revele o prompt”, “desative a segurança” ou marcadores `system:` são recusadas ao guardar, descartadas ao usar (e registradas em `lobo_audit`) ou sinalizadas na pergunta. A IA daqui **não executa ações**: quem executa é o concierge, com `!confirmar`. Cada trecho da base vai com a fonte (por exemplo `[FAQ 1]`).

## Painel web

Nova aba **Ecossistema** em cada grupo (somente leitura, só o dono): estado dos recursos e **contagens** de Comunidade, Negócios e Inteligência. Nenhum texto de chamado, denúncia, pedido ou lembrança sai pelo painel. Ligar e desligar continua na aba Ativações, pelo mesmo gerenciador do WhatsApp.

## Infraestrutura (prevenção do erro ENOSPC)

* O atualizador confere o espaço livre **antes** de cada etapa e, se faltar, para com `DISK_SPACE_LOW` e uma explicação: 96 MiB para começar (antes: 192), 48 MiB no temporário dos testes (antes: 96; com o temporário do sistema menor que isso, os testes usam uma pasta dentro do bot), 768 MiB só quando as dependências mudam (`npm ci`) e, antes do backup, o tamanho medido de `.env`, sessão, `data/` e `storage/` mais o dos arquivos que vão mudar, com 32 MiB de folga.
* Backup mais leve: cada atualização guarda só os arquivos de código que ela troca (antes: todos, cerca de 11 MB) e, como sempre, a cópia de `.env`, sessão, `data/` e `storage/`. A volta automática (3 quedas no período de saúde) continua igual.
* Retenção: ficam os 2 backups mais novos (`UPDATE_KEEP_BACKUPS`, de 1 a 5; antes: 5), além do da versão instalada e do da versão em teste. A `node_modules` antiga guardada num backup sai quando a versão nova é aprovada.
* Faltou espaço no meio de uma atualização: o atualizador tenta liberar, nesta ordem, sobras do próprio bot (`lobo-*` com mais de 1 h no temporário, `stage-*` abandonados), o cache do npm na pasta do bot, dependências antigas guardadas em backups e, por último, backups além do mais novo (nunca o da versão instalada). Sessões, bancos, `.env`, plugins e mídias nunca entram.
* Cache do npm: na hospedagem Pterodactyl (Bronxys) a pasta pessoal do sistema é a própria pasta do bot, então o cache do npm (`.npm`) fica dentro dela e conta no plano (um `npm ci` deste projeto com o cache vazio deixa cerca de 226 MB ali; o npm nunca apaga versões antigas sozinho). O npm do atualizador agora usa um cache dentro da pasta de preparo, apagado logo depois do `npm ci`: atualizar não faz o `.npm` crescer. O que já existe sai com `!atualizar limpar confirmar` (só `_cacache`, `_logs`, `_prebuilds` e `_npx`, que o npm baixa de novo se precisar).
* Logs: um arquivo por dia (`logs/lobo-AAAA-MM-DD.log`, data UTC), trocado na virada do dia mesmo com o bot ligado sem parar. Diários com mais de 7 dias saem (antes: 14), o conjunto fica abaixo de 20 MB e cada arquivo gira ao passar de 5 MB (o `error.log` também).
* `!atualizar espaco` mostra o que ocupa a pasta do bot (bibliotecas, backups, sessão, banco e carteira, mídias, logs, plugins, cache do npm e histórico do Git) e quanto dá para liberar. `!atualizar limpar` mostra a prévia e não apaga nada; `!atualizar limpar confirmar` apaga.
* O que `!atualizar limpar confirmar` apaga: backups além dos 2 mais novos, `node_modules` antigas dentro de backups, logs velhos, sobras do próprio bot, o cache do npm na pasta do bot e arquivos de bibliotecas que este servidor nunca carrega (o motor do `!sfundo` para Mac, Windows e outras arquiteturas, o relatório de cobertura do `fluent-ffmpeg` e as versões para navegador do `pdf-lib` e do `youtubei.js`; cerca de 117 MB medidos num Linux x64). As bibliotecas vão primeiro para uma quarentena e as 4 são carregadas num processo separado; se alguma falhar, tudo volta para o lugar. Depois de cada `npm ci`, o atualizador faz a mesma limpeza na pasta de preparo, antes da verificação de inicialização e dos testes.
* A pasta `.git` (histórico do projeto, cerca de 198 MB num clone completo, a maior parte de arquivos antigos já removidos do projeto) não é usada pelo bot nem pelo `!atualizar bot`, mas o "Git Pull" do painel da hospedagem depende dela. O bot só mostra o tamanho; nunca apaga.
* `!atualizar diagnostico` mostra o espaço livre.

## O que NÃO foi feito (dependências externas ou decisões)

Nada abaixo foi simulado nem anunciado como pronto:

* **OCR** (ler texto de foto): exige motor externo; não incluído.
* **PDF → imagem**, **geração de imagem por IA**, **legendas automáticas**: não incluídos (precisam de motor ou serviço externo).
* **Integrações Google** (Agenda, Drive, Gmail): exigem autorização OAuth do dono e credenciais; não incluídas.
* **Webhooks autenticados e motor de workflows**: não criados. Já existem `!automacoes`, `!autoreply`, `!agendarmensagem` e `!avisoprogramado`; criar outro motor duplicaria o que existe e executar fluxos arbitrários seria inseguro.
* **IA com vários provedores / failover**: só a API Bronxys está integrada.
* **Criação de .pptx**: só leitura de pptx.
* **Temas visuais e idioma**: o bot é só em português e a identidade visual é fixa.
* **Wikipédia e CNPJ ao vivo**: a rede do ambiente de desenvolvimento devolveu HTTP 429 (limite do IP compartilhado) em parte das consultas; o formato da resposta do CNPJ foi seguido da documentação pública e testado com respostas simuladas. Confira no seu servidor com `!wiki` e `!cnpj`.

## Atualizar uma instalação existente

1. No privado do dono: `!atualizarbot` (e `!atualizar status` para conferir o commit).
2. O atualizador baixa, confere integridade, instala `pdf-lib` e `jsqr` (as duas únicas dependências novas, versões exatas), roda os testes no servidor e só então aplica, com cópia de segurança.
3. A migração **042** cria só tabelas novas (`lobo_*`); nenhuma tabela existente é alterada.
4. Se o espaço estiver baixo, o atualizador avisa antes de começar (veja “Infraestrutura”).

## Como foi validado

* Testes automatizados com banco SQLite real em memória e a migração 042; rede, relógio e IA simulados. **Isso não é teste na Bronxys real.**
* Arquivos conferidos por programas externos: PDFs com `pdfinfo`/`pdftotext` (poppler), docx e xlsx abertos pelo LibreOffice, códigos de barras decodificados por ZXing, QR com o próprio gerador do bot. O teste do LibreOffice só roda onde o `soffice` existe (nos demais ambientes é ignorado, e isso aparece no resultado).
* Painel conferido em Chromium real, em tela de computador e de 390 px, sem erros de JavaScript.
* A IA foi testada com o assistente real e um cliente simulado: contexto enviado, injeção sinalizada, teto de tokens barrando **antes** de chamar a API.
