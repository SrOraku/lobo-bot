# API Bronxys — integração v1.5.0

## Inicialização sem BOT_OWNER após bash atualizar.sh — correção de 19/11/2026

O inicializador de atualização chamava o supervisor diretamente. Isso ignorava a autorização inicial de licença e o carregamento de `data/bot-owner.json` que já existiam em `npm start`. Sem `BOT_OWNER` no ambiente, o processo WhatsApp rejeitava a configuração e o supervisor tentava iniciá-lo novamente. O comando `bash atualizar.sh` agora usa o mesmo ponto de entrada de `npm start`, com autorização da licença, dono salvo/cadastro inicial e somente depois o supervisor.

`BOT_OWNER` explícito válido continua tendo prioridade. Sem ele, o dono salvo é reutilizado; se não houver nenhum cadastro, o console pede o número com DDI uma vez e salva em `data/bot-owner.json`. A conta conectada não é escolhida automaticamente como dona. Donos adicionais e privilégios do desenvolvedor não foram alterados. Cadastro inválido ou console fechado bloqueiam antes de criar o ciclo de processos.

Também foi corrigido o limite por arquivo do atualizador: as imagens oficiais `bem-vindo.jpg` (2.681.845 bytes) e `despedida.jpg` (2.645.915 bytes) ultrapassavam os 2 MiB permitidos anteriormente. As três mídias atuais aprovadas por nome têm limite de 8 MiB por arquivo; código continua limitado a 2 MiB e o limite total da aplicação continua em 15 MiB. O GIF legado mantém seu limite anterior. A origem oficial, o commit fixado e a verificação dos hashes permanecem obrigatórios. A consulta ao GitHub agora mostra um código seguro da falha no console em vez de apenas “Atualização indisponível”.

Uma instalação com o inicializador antigo precisa receber esta correção uma vez fora do atualizador antigo: com o bot parado, use `git pull --ff-only origin main` se a pasta for um checkout Git. Em instalações por ZIP, extraia o pacote de código corrigido na raiz que contém `package.json`, substituindo os arquivos de código. Preserve `.env`, `data/`, `sessions/`, `storage/` e `updates/`. Depois inicie com `bash atualizar.sh`. Para iniciar a versão local sem consultar o GitHub, `npm start` continua disponível e utiliza o mesmo cadastro de dono.

Os testes executam o inicializador e o ponto de entrada reais em instalações temporárias, substituindo apenas a rede, o instalador e o supervisor WhatsApp. Cobrem cadastro único, reinício com dono salvo, prioridade de ambiente, recusa da licença antes do cadastro, console fechado e preservação de arquivos privados. Outros testes usam as mídias oficiais reais e verificam os hashes e os limites de download. Isso não representa um teste no servidor Bronxys do usuário.

## Painel web (Fases 1 a 6) — configuração

O painel é opcional e só liga com `PANEL_PORT` no `.env`. Defina também `PANEL_PUBLIC_URL` (endereço `https://` que você abre no navegador) e reinicie. No privado, `!painel` entrega um link de uso único (5 minutos); `!painel sair` encerra tudo. Precisa de uma porta liberada na aba Rede/Network da hospedagem e de HTTPS na frente (proxy ou túnel); `PANEL_ALLOW_HTTP=1` existe só para teste. Fase 2: em **Grupos** o dono liga/desliga recursos de um grupo (mesmas regras do `!ativar`, com revisão e confirmação antes de aplicar). Fase 3: no mesmo grupo, abas **Respostas** (autorrespostas), **Avisos** (zerar) e **Proteções** (só leitura da LOBO SECURITY), também com revisão antes de gravar. Fase 4: menu **Economia** (leitura das carteiras de WoK) e emissão de WoK com **código de 6 dígitos enviado ao seu WhatsApp privado** (precisa do bot conectado). Passo a passo, verificação, limitações e o que não foi confirmado na Bronxys: `docs/PAINEL-WEB.md`. 

## Licença do bot (Painel Lobo Bot) — configuração

Não há nada para colocar no `.env`: a licença não depende de nenhuma variável. Nesta versão a chave pública da licença ainda está vazia no código, então a **trava está desligada** e o bot funciona como antes. Quando a trava for ligada (numa atualização), o dono do bot (`BOT_OWNER`) manda `!resgatar CHAVE` no privado do bot, uma vez, e o bot volta a funcionar para todos; `!meuacesso` mostra até quando vale. A licença fica em `data/licenca.json`, que o atualizador preserva. Se o `.env` ainda tiver `LOBO_ACCESS_SECRET` ou `LOBO_ACCESS_REQUIRED`, elas não têm mais efeito e podem ser apagadas. Passo a passo e limites: `docs/ACESSO-PAGO.md`. Nada disso foi testado no servidor Bronxys do usuário.

## Atualização pelo WhatsApp: diagnóstico e commit instalado — 08/12/2026

**`UPDATE_FAILED` na etapa "consulta ao GitHub"?** Os atualizadores anteriores ao commit `43ee925` recusam versões com mais de 500 arquivos. Desde 13/12/2026 a main pode passar de 500 arquivos (o limite do teste subiu para 10.000). O atualizador novo, na main desde 09/12/2026, não tem teto de arquivos; uma instalação que ainda tenha o antigo precisa do passo manual uma única vez. Detalhes, o que foi testado e o plano B sem terminal: `docs/ATUALIZACAO-BRONXYS.md`.

**`UPDATE_FAILED` na etapa "testes críticos"?** A Bronxys instala por Git Clone (há um `.git` na pasta do bot) e um teste meu dependia do git dentro da pasta de preparo: reprovava só lá. Corrigido; basta `!atualizar bot` de novo. Se falhar, abra `updates/last-test-report.json` e me mande. `node scripts/diagnostico-instalacao.js` (campo EXTRA) mostra o diagnóstico completo no console, sem alterar nada. Detalhes: `docs/ATUALIZACAO-BRONXYS.md`.

**Falta espaço em disco?** `!atualizar espaco` mostra o que ocupa a pasta do bot; `!atualizar limpar` mostra o que dá para apagar com segurança (só a prévia) e `!atualizar limpar confirmar` apaga. Sessão, banco, carteira, `.env`, plugins e mídias nunca entram. Ficam os 2 backups de atualização mais novos (`UPDATE_KEEP_BACKUPS`, de 1 a 5) e os logs têm prazo (7 dias) e teto (20 MB). Na Bronxys a pasta pessoal do sistema é a pasta do bot, então o cache do npm (`.npm`) fica ali e conta no plano; o atualizador não o faz mais crescer. O erro "há 97 MB livres e preciso de cerca de 192 MB" em *testes críticos* vinha de um teste que media a pasta temporária do sistema (pequena no Pterodactyl): corrigido. O que dá para apagar à mão e o que foi testado: `docs/ATUALIZACAO-BRONXYS.md`.

`!atualizar status` mostra o commit instalado, o commit em execução e o mais recente do GitHub (a versão do pacote fica sempre em 1.0.0). `!atualizar diagnostico` resume a última tentativa: etapa, testes que reprovaram (arquivo, linha e motivo), tempos e memória. O arquivo completo fica em `updates/last-report.json` e, para os testes, em `updates/last-test-report.json`. O aviso final "ATUALIZAÇÃO ATIVA" só é enviado pelo processo novo, depois do reinício, informando o commit que está de fato rodando. Se o `!atualizar bot` falhar em *testes críticos*, o motivo aparece na própria mensagem (`TESTS_FAILED`, `TESTS_TIMEOUT` ou `TESTS_KILLED`) e nada é aplicado. Para forçar um teste por vez em servidores com pouca memória, defina `LOBO_TEST_CONCURRENCY=1`. Procedimento completo de recuperação: `docs/ATUALIZACAO-BRONXYS.md`.

## Diagnóstico da conexão do WhatsApp

O console diferencia erros de descriptografia de uma mensagem (`WHATSAPP_DECRYPT_FAILED`), sincronização de chaves (`WHATSAPP_KEY_SYNC_FAILED`), confirmação de recebimento (`WHATSAPP_ACK_FAILED`) e conexão (`WHATSAPP_TRANSPORT`). Antes, todos os erros da biblioteca eram exibidos como falha de transporte, inclusive quando a conexão continuava ativa. O código HTTP da desconexão aparece quando foi fornecido pelo WhatsApp; os registros não incluem chaves, conteúdo de mensagens ou dumps de sessão.

Uma mensagem de descriptografia isolada não comprova que o bot desconectou. Em uma queda real, o console informa o encerramento imediatamente, antes de salvar a sessão e preparar a reconexão. Esperas de salvamento/encerramento do socket têm limite de 15 segundos; inicialização anterior dos plugins, de 60 segundos. Se uma dessas etapas ficar presa, o runtime informa um código específico e termina para o supervisor recuperar o processo, evitando permanecer silenciosamente sem reconectar. Uma falha de salvamento nunca libera um novo socket por cima da sessão pendente.

Atualize com o bot parado usando `git pull --ff-only origin main` e inicie com `npm start`. Preserve `sessions/`, `data/`, `storage/` e `.env`. A correção não apaga credenciais nem exige novo pareamento. Para investigar uma nova falha, informe apenas o código específico e se o bot continua respondendo; o código genérico mostrado por versões antigas não permite recuperar a causa original.

Integração modular própria baseada no catálogo CASES.js fornecido pelo usuário. O arquivo de exemplos não é executado nem copiado como um switch inteiro. Sessões, dados, moedas, grupos, jogos e identidade do bot não são alterados.

## Chave embutida (bot 1) — reconhecimento automático, 12/12/2026

O bot agora reconhece sozinho a chave `Lobo_Bot_v1` (identificação **bot 1**), embutida em `src/integrations/bronxys/key.js`. Não é mais preciso mandar `!apibronxys chave` depois de atualizar, reinstalar ou reconectar. Ordem de prioridade: `BRONXYS_API_KEY` no ambiente > `data/bronxys-api-key` salvo > chave embutida. O console mostra `🔑 Bronxys ✔ chave embutida (bot 1)` e o `!apibronxys status` informa a origem "chave embutida (bot 1)". Para trocar a chave, continue usando `!apibronxys chave NOVA_CHAVE` (vale o arquivo salvo) ou a variável de ambiente. `BRONXYS_DISABLE_EMBEDDED_KEY=1` desliga a chave embutida.

**Atenção:** o repositório é público, então a chave embutida fica visível para qualquer pessoa. Se a cota começar a ser gasta por terceiros, gere uma nova chave no painel Bronxys e configure-a pelo ambiente ou pelo arquivo privado.

## Chave sempre funcionando — 15/12/2026

- Se a API recusar (401/403) a chave salva com `!apibronxys chave` ou a do ambiente, o bot passa **sozinho** para a chave embutida `Lobo_Bot_v1` (bot 1) e repete o pedido, sem o play parar. Salvar outra chave com `!apibronxys chave` volta a usá-la.
- Falhas passageiras do servidor Bronxys (erro 5xx, rede oscilando) são tentadas de novo mais duas vezes (1,5 s e 4 s) antes de mostrar erro. Cota/limite (429) não é repetido, para não gastar requisições.
- O cartão "CONEXÃO ESTABELECIDA" não é mais mandado no privado do dono a cada reconexão: aparece no console da hospedagem. `CONNECTION_NOTICE=whatsapp` no `.env` volta ao comportamento antigo.

## Configuração privada

O código público não inclui chave de API. O bot lê `BRONXYS_API_KEY` do ambiente ou, se vazia, o arquivo privado `data/bronxys-api-key`. Esse arquivo é ignorado pelo Git e preservado pelo atualizador. A variável de ambiente tem prioridade.

O arquivo privado é lido automaticamente em cada início, inclusive após reconectar ou trocar a conta do WhatsApp. Configure uma vez e preserve `data/` ao atualizar por Git. Se recebeu um pacote privado de configuração, extraia-o na raiz do bot (junto de `package.json`); ele coloca a chave em `data/bronxys-api-key`. Esse pacote não deve ser publicado. Uma `BRONXYS_API_KEY` preenchida no painel ou `.env` tem prioridade sobre o arquivo; um valor composto somente de espaços é tratado como vazio.

### A chave sumiu depois de atualizar, reinstalar ou reconectar?

O bot não apaga o arquivo da chave: nem a atualização pelo WhatsApp (que protege `data/`), nem a reconexão do WhatsApp mexem em `data/bronxys-api-key`. Se ela some, é porque a **pasta do bot foi recriada** (por exemplo, reinstalar o servidor ou apagar tudo e clonar de novo pelo Git Clone da hospedagem): tudo que fica fora do Git (`data/`, `.env`, `sessions/`) vai junto. Para a chave não depender da pasta, guarde-a **no painel da hospedagem**, que sobrevive a reinstalar:

1. No painel, abra a configuração de inicialização e coloque no campo **EXTRA** exatamente `export BRONXYS_API_KEY=SUA_CHAVE` (um único comando, sem aspas e sem `;`).
2. Reinicie o servidor. O bot lê `BRONXYS_API_KEY` do ambiente antes de olhar o arquivo, então `!apibronxys chave` deixa de ser necessário.

**A chave nunca deve ir para o GitHub:** o repositório é público e qualquer pessoa poderia gastar a sua cota. Por isso ela não vem no código.

Como conferir sem ver a chave: o cabeçalho do console quando o bot fica no ar mostra `🔑 Bronxys ✔ variável de ambiente` (ou `✔ arquivo privado`, ou `✖ não configurada`); `!apibronxys status` informa a origem e, no arquivo privado, quando foi salva; `node scripts/diagnostico-instalacao.js` (campo EXTRA) lista a mesma informação. A forma `export … ` no EXTRA foi simulada numa linha de inicialização igual à da Bronxys (`if [[ ${MODULES} == 1 ]]; then npm i; fi; ${EXTRA}; ${START}`); não foi testada no servidor real.

No privado do bot, um dono cadastrado pode usar:

- `!apibronxys status` — informa se há configuração, sem mostrar a chave nem consumir a API.
- `!apibronxys chave SUA_CHAVE` — salva a chave no armazenamento privado, com permissão 600.

O comando de cadastro não aceita execução em grupo. Não mostra a chave na resposta. O pacote ZIP privado entregue nesta atualização já contém a chave fornecida no arquivo privado; ela não foi incluída no GitHub nem no .env.example.

## Downloads

Com a chave configurada, `!play`, `!play_audio`, `!ytmp3`, `!play_video`, `!playmp4` e `!ytmp4` usam os endpoints Bronxys e enviam arquivos. `!play video pesquisa` continua selecionando vídeo. `!playdoc` envia MP3 como documento.

`!tiktok` e `!ig`/`!instagram` também passam a usar a API quando configurada. `!spotify link` baixa áudio; a pesquisa antiga por nome permanece disponível. Sem chave, os caminhos antigos desses comandos continuam existindo.

Outros comandos do catálogo: `threads`/`thr`, `soundcloud`, `ifunny`, `kwai`, `tiktok_video`, `tiktok_audio`, `face_video`, `face_audio`, `twitter_video`, `twitter_audio`, `insta_audio`, `mediafire` e `aptoide`.

## Pesquisas, utilidades e IA

`tabelacamp` e seus aliases, `gruposwhatsapp`, `grupos`, `aptoide_pesquisa`, `signo`, `moedas`/`cotacao`, `letra` e aliases, `pergunta`/`openai`/`gpt`/`chatgpt`, `esportenoticias` e aliases, `playstore`, `celular`, `amazon`, `pesquisa_yt`/`ytsearch`, `print`/`printdesite`, `gimage`, `pinterest`, `cep`, `metadinha` e `gerarnick`.

`!moeda` mantém a brincadeira antiga; não foi substituído pela cotação. `!cep` consulta os oito dígitos fornecidos, corrigindo o CEP fixo do exemplo.

## Efeitos e uploads

- `!logos efeito texto`: agrupa os efeitos de texto dos endpoints logos, logos_EPH e logos_PHT. Os nomes originais também funcionam como aliases, por exemplo `!neongreen Nome` e `!lobometal Nome`.
- `!montagem efeito`: responda a uma imagem. Os nomes de efeitos do catálogo também funcionam diretamente.
- `attp`, `attp2`, `ttp_white`, `ttp_brat`, `attp_white`, `attp_brat`, `attp_white_video`, `attp_brat_video`.
- `!gerarlink2`/`!imgpralink2`: envia a imagem respondida à API e retorna o link.
- `!transcrever`: envia o áudio/vídeo respondido à API para transcrição.

Uploads, transcrição e montagem enviam a mídia selecionada ao provedor externo. Não há upload automático de mensagens do grupo.

## Limites e segurança

- Origem da API fixa em HTTPS; parâmetros codificados com URLSearchParams.
- URLs públicas verificadas por DNS, com bloqueio de redes privadas/loopback, validação de redirects e lookup fixado aos endereços verificados.
- A chave não é repassada ao Baileys como URL de mídia: o bot baixa o arquivo primeiro.
- Arquivos limitados a 32 MB; uploads limitados a 8 MB; JSON limitado a 2 MB.
- Timeout geral de 180s, requisições até 90s e conversão FFmpeg até 90s.
- Fila por chat com até cinco pendências; limites por comando e custo.
- Áudio é convertido realmente para MP3, inclusive quando o endpoint retorna vídeo; não é só renomeação do arquivo.
- Figurinhas estáticas são convertidas para WebP quando necessário.
- Temporários são removidos em finally; erros de transporte não são logados com URLs ou credenciais.
- Chave não aparece em mensagens de status, confirmações ou resultados de texto. APIs externas continuam sendo serviços confiados pelo usuário.

## Evidência de testes

419 testes aprovados em Node 22 e Node 24; lint, sintaxe e startup aprovados. Novos testes cobrem encoding de chave/query, ausência de chave, 401/429, erros sem vazamento, IPs privados/públicos, redirects, MP3 enviado como bytes, limpeza após falha, CEP informado, wrappers success/data, conflitos de aliases, proteção do comando de configuração e catálogo sem duplicatas.

Testes reais com a chave fornecida: consulta de CEP e endpoint play retornando audio/mpeg (642.710 bytes). O áudio recebido também foi convertido com FFmpeg e entregue a um socket simulado como MP3 (306.495 bytes). Não houve envio para um WhatsApp real neste ambiente.

Os demais endpoints foram integrados a partir dos contratos do CASES.js e testados com respostas controladas quando aplicável; não foram todos consumidos em produção. Disponibilidade, saldo, limites e mudanças de formato dependem da Bronxys. O bot trata respostas inesperadas sem fingir sucesso. Algumas APIs de download podem demorar, estar indisponíveis ou recusar conteúdo privado.

Nenhuma migration de banco ou atualização de dependências foi necessária para esta integração. Atualização pelo GitHub não altera chaves de instalações existentes; configure uma vez pelo comando privado ou pelo ambiente.


## Download automático — v1.5.1

Abra `!ativacoes`, selecione **22 — Download automático de redes sociais** e responda **1** para confirmar ou **2** para cancelar. O número vem do Registry; plugins/alterações futuras podem mudar a listagem, então confira o painel. Também funciona `!autodownload on/off`, `!autodl on/off` ou `!ativar autodownload`. Administradores e donos podem configurar; membros apenas enviam os links.

A opção começa desligada, fica salva no SQLite por grupo e não entra em ativar tudo, porque consome a cota da API. Depende da chave Bronxys; o painel/diagnóstico sinaliza configuração incompleta se a chave estiver ausente.

Redes reconhecidas: Instagram, Facebook, TikTok, Kwai, Threads, X/Twitter, YouTube, Spotify, SoundCloud e iFunny, usando os endpoints já integrados. Isso não significa suporte a toda rede existente: Pinterest, por exemplo, possui pesquisa de imagens nesta API e não foi anunciado como baixador de links.

Ao receber um link público suportado em texto ou legenda, envia mídia pelo mesmo baixador, com fila, timeout, conversão e limpeza já existentes. YouTube é baixado em vídeo por padrão; Spotify e SoundCloud em áudio. Para formatos diferentes, continuam disponíveis os comandos manuais.

Proteções executam antes do automático: link apagado/bloqueado pelo AntiLink não é baixado. Bot pausado, remetente silenciado/banido, mensagens do próprio bot e comandos com prefixo não disparam downloads automáticos. Não há processamento de histórico (o runtime recebe apenas eventos notify).

Limites automáticos: primeiro link suportado por mensagem, intervalo de 30 segundos por usuário e 10 segundos por grupo, deduplicação do ID da mensagem durante 15 minutos e memória limitada. Mensagens limitadas recebem uma orientação para reenviar o link após a espera, no máximo um aviso desse tipo por minuto/grupo; não entram em uma fila para execução posterior. Falhas sem nenhuma mídia entregue permitem repetir o mesmo ID após uma espera curta, respeitando também os intervalos. Carrosséis parcialmente entregues continuam deduplicados para evitar repetir as mídias já enviadas. A função é revalidada ao iniciar um download que aguardava na fila. Uma operação já em andamento pode terminar após desligar a opção.

Sem chave configurada não consome a API nem baixa; agora explica a falta de configuração no grupo, com no máximo um aviso por minuto. Use `!apibronxys status` no privado para conferir. As falhas do provedor são tratadas pelo baixador sem expor a chave. URLs privadas, perfis sem postagem e domínios que apenas imitam uma rede conhecida não são tratados como posts suportados.

Links compartilhados do Instagram (`/share/reel/` e `/share/p/`) e links curtos `spotify.link` são reconhecidos. Asteriscos/sublinhados de formatação ao redor do link e caracteres invisíveis acrescentados pelo WhatsApp são removidos antes da chamada. A disponibilidade desses links depende de o provedor conseguir resolvê-los e de o conteúdo ser público.

O bot reage com ⏳ ao iniciar, ✅ após a mídia ser enviada e ⚠️ quando o download falha. Fotos retornadas por endpoints de vídeo são enviadas como imagens; carrosséis do Instagram respeitam o tipo recebido e o limite de cinco itens. O automático do YouTube usa o link exato, sem uma segunda busca de metadados.

Na correção de novembro de 2026, uma chave configurada no arquivo privado foi aceita pela consulta real de teste e o fluxo automático baixou um vídeo público do YouTube: MP4 de 1.133.426 bytes, H.264/AAC, conferido com FFprobe. O envio usou transporte simulado; não houve acesso ao WhatsApp ou ao servidor da hospedagem. As outras redes e situações de falha foram verificadas com respostas controladas; isso não garante a disponibilidade de todos os endpoints externos.

Testes adicionais: reconhecimento das dez redes, domínios falsos, comandos/privado/silenciados/pausa/chave ausente, deduplicação, limites, isolamento entre grupos, um link por mensagem, confirmação numérica, persistência e ordenação de AntiLink antes do download.


## Diagnóstico de play — v1.5.3

Se aparecer a mensagem antiga “Não foi possível obter a mídia. O serviço pode estar indisponível”, verifique a versão instalada em `!ping` e, como dono, execute `!apibronxys status` no privado. A versão atual informa a origem da configuração (ambiente/arquivo privado), versão instalada e se o play usará a API.

Uma instalação pelo GitHub não recebe a chave privada do ZIP. Cadastre uma vez com `!apibronxys chave SUA_CHAVE` no privado, ou configure BRONXYS_API_KEY. Não é necessário reiniciar após salvar pelo comando. Não é necessário desligar/reconectar a sessão WhatsApp.

`!apibronxys testar` faz uma consulta real de CEP para confirmar autenticação e resposta do provedor. É exclusivo do dono e consome uma requisição. Esse teste não garante que todo conteúdo de todas as redes esteja disponível.

A falha do baixador antigo sem chave agora orienta a configuração em vez de mostrar somente erro genérico. Os testes confirmam que, com chave reconhecida, áudio e vídeo usam a API antes de acessar o cliente antigo. Uma nova consulta real de play por nome retornou MP3 válido durante esta correção; não houve acesso ao servidor Bronxys do usuário para confirmar a configuração local dele.

### Correção 1.5.4 — backup e scripts do npm

O backup não interrompe mais a atualização apenas por encontrar um link simbólico.
Links internos para `sessions`, `auth`, `data`, `storage` ou `.env` são copiados como conteúdo comum. Links externos, quebrados ou cíclicos não são seguidos: ficam registrados no arquivo privado `backup-links.json`, com `complete: false`. Os destinos originais não são alterados. Esse relatório indica um backup parcial; faça backup separado de volumes externos. Falhas reais de leitura/escrita continuam interrompendo a atualização.

O `package.json` autoriza scripts de instalação somente nas versões explicitamente revisadas de SQLite, Sharp, FFmpeg Linux x64, Baileys e protobufjs. Não habilite scripts de todos os pacotes indiscriminadamente. O suporte a `allowScripts` depende da versão do npm da hospedagem.

Se a instalação antiga falha com `BACKUP_SYMLINK`, ela ainda usa o atualizador antigo. Para receber esta correção pela primeira vez, extraia o ZIP novo na raiz do bot, substituindo somente os arquivos do código. Preserve `.env`, `sessions/`, `auth/`, `data/` e `storage/`. Depois use `bash atualizar.sh` com a instalação de módulos habilitada. O ZIP configurado contém uma chave privada de API: não publique nem compartilhe esse pacote.

### Informações das músicas (1.5.5)

`play`, `play_audio`, `play_video`, `ytmp3`, `ytmp4` e `playdoc` enviam o arquivo com um painel separado de título, duração, publicação, canal e descrição fornecida pela fonte. Com Bronxys, a busca de metadados seleciona o vídeo e o mesmo URL é enviado ao baixador. A descrição não é resumida pelo bot: mensagens longas são divididas preservando o texto. Dados ausentes são identificados; uma falha de consulta não impede baixar a mídia. A fonte pode fornecer uma descrição incompleta; o bot não reconstrói trechos ausentes. Não há progresso fictício de 100%.


## Inicialização interrompida por STALE_LOCK — corrigida na v1.8.1

Uma queda durante download, instalação ou validação podia deixar `updates/update.lock` mesmo sem alterações no código ativo. O inicializador antigo bloqueava indefinidamente o próximo início. A nova versão confirma que o processo responsável terminou, arquiva a trava obsoleta e continua automaticamente. PID ativo ou identidade duvidosa continua bloqueando com BUSY; JSON vazio/corrompido gera LOCK_INVALID. Não apague toda a pasta updates.

As travas novas são diretórios não vazios publicados atomicamente com `owner.json`; o arquivo JSON legado continua sendo reconhecido. Identidade do processo no Linux detecta PID reaproveitado. Registros `retired-lock-*` preservam a identificação da trava recuperada e impedem que dois recuperadores removam uma trava recém-criada. Nenhuma credencial é gravada nesses registros.

Se houver `apply-journal.json`, só há restauração sob posse exclusiva da trava. Todos os hashes do backup são conferidos antes de alterar os arquivos; uma versão em teste da aplicação interrompida é cancelada após restaurar. Banco, sessão, .env e configurações privadas não são apagados ou substituídos pela recuperação do código.

**Para instalar a correção:** pare o servidor, envie e extraia o ZIP atualizado na raiz do projeto, substituindo o código, e mantenha `.env`, `sessions/`, `data/`, `storage/` e `updates/` existentes. Confira se `package.json` está na mesma pasta de `atualizar.sh`. Inicie com `bash atualizar.sh`. Se aparecer LOCK_INVALID, preserve a pasta updates para diagnóstico: não exclua backups nem o diário de aplicação.

Os avisos de `npm audit` são separados do erro de trava. Não execute `npm audit fix --force` como tratamento de STALE_LOCK, pois pode trocar dependências incompatíveis.


## Falha no download ou manifesto — v1.8.3

A mensagem UPDATE_FAILED na etapa download não identificava o arquivo e também podia esconder uma divergência de SHA-256 do manifesto, porque a etapa não era atualizada antes da verificação de integridade. A versão nova distingue DOWNLOAD_HASH_MISMATCH, DOWNLOAD_INVALID_BLOB, RELEASE_HASH_MISMATCH e erros de rede/HTTP. updates/last-error.json inclui o caminho gerenciado do arquivo, sem URLs privadas, tokens ou stderr bruto.

Falhas transitórias de rede/HTTP recebem até três tentativas por endpoint, com esperas de 500ms e 1500ms. Se raw.githubusercontent.com continuar falhando, a fonte alternativa é exclusivamente a API de blobs do mesmo repositório oficial, pelo hash imutável do arquivo. Os bytes sempre precisam corresponder ao hash Git esperado e depois ao manifesto SHA-256; o fallback não desliga nenhuma verificação nem aceita URL enviada pelo chat. Erro de permissão 403 não gera loop de tentativas no mesmo endpoint.

A atualização continua em staging até que todas as verificações passem. Se ambos os caminhos falharem, a versão local permanece. Divergência de manifesto significa publicação incompleta/inconsistente: não remova o manifesto para contornar a proteção. O ZIP atualizado substitui o código mantendo .env, sessions/, data/, storage/ e updates/. Depois inicie com bash atualizar.sh. Não houve mudança no banco ou nas sessões nesta correção.


## Console de comandos e conexão — v1.8.5

O console mostra resumos de comandos recebidos: horário, prefixo/comando, grupo (nome disponível no banco ou JID) e usuário. Exemplo: `[09:45:10] 🐺 CMD !menu | Grupo: Alcateia | Usuário: Ana`. Comandos de plugins e pedidos barrados por cooldown/permissões também aparecem; essa linha confirma recebimento, não execução bem-sucedida. Argumentos e conteúdo das conversas não são impressos. Mensagens comuns sem comando não são copiadas ao console. Dumps de sessão, chaves e ruído de bibliotecas continuam ocultos. Erros reais permanecem visíveis; detalhes estruturados ficam nos logs.

LOG_COMMANDS=true é o padrão mesmo em instalações sem a variável. LOG_COMMANDS=false desliga os resumos; não apaga erros nem os avisos de conexão. LOG_LEVEL controla os demais registros. O pareamento inicial continua pedindo explicitamente o número no console, separado do cadastro dos donos.

O Baileys instalado pode completar o pareamento com account+me, sem registered=true. me.id sozinho não basta: requestPairingCode também cria um me provisório. A nova verificação preserva sessões completas e limpa apenas me/pairingCode de uma tentativa incompleta, mantendo as chaves existentes, para que a biblioteca não tente login com identidade provisória. Não remove pastas nem bancos.

Listeners de conexão e credenciais são instalados antes dos awaits de plugins e pareamento. Gravações são serializadas e concluídas antes da reconexão; falha de gravação impede continuar silenciosamente. O código 515 do transporte é exibido como reinício solicitado pelo WhatsApp, seguido de reconexão, em vez de dump JSON. Outros erros continuam visíveis. Uma sessão salva completa não pede outro código; sem pareamento concluído, gerar código continua sendo necessário.

Reconexões têm tentativas limitadas/backoff, evitam callbacks de sockets antigos e aguardam a inicialização anterior dos plugins. Redis/comandos/ativações são inicializados uma vez por runtime. SIGINT/SIGTERM salvam credenciais e impedem reconexão durante encerramento. O supervisor recebe readiness apenas quando a conexão realmente abre.

A configuração não garante autenticar conta desvinculada, revogada ou bloqueada pelo WhatsApp. A validação automatizada usa eventos/credenciais fictícios; não conecta ao WhatsApp real. Menus, mídia principal, jogos, RP e economia não foram modificados por esta edição.


## Atualizar só pelo WhatsApp — v1.8.6

Com o processo iniciado por `npm start` (tudo em minúsculas), `!atualizar bot` consulta a origem oficial, baixa para staging, confere os hashes, executa validações, faz backup, aplica código e solicita ao supervisor o reinício do processo WhatsApp. A sessão, .env, configurações e bancos são reutilizados. Não se apaga data/, storage/ nem sessions/ para instalar atualizações.

O aviso de conclusão é uma tentativa limitada a cinco segundos. Se o envio falhar ou ficar pendente, o reinício ainda é solicitado. A confirmação IPC do pedido também é limitada; backpressure não é confundido com recusa. Quando o pedido não for confirmado, o bot informa que os arquivos já estão atualizados e permite repetir `!atualizar bot` para concluir só o reinício. Não anuncia falha de instalação depois de código aplicado apenas porque uma notificação falhou.

`!atualizar status` mostra se o supervisor está ativo e se há reinício pendente. Em instalações antigas iniciadas diretamente por src/runtime.js, a configuração única é deixar o campo de inicialização da hospedagem como `npm start` e iniciar uma vez. Depois não é necessário entrar no painel a cada atualização. A execução direta sem supervisor não pode prometer reinício automático.

Se a versão estiver nos três minutos de saúde, aguarde conexão estável antes de atualizar novamente. Rede indisponível, publicação com hashes inválidos ou erro real de validação continuam cancelando a aplicação; essa proteção não é burlada. Nesses casos use `!atualizar status` e o diagnóstico em updates/last-error.json. Mudanças no GitHub precisam estar publicadas em main com manifesto atualizado. O bot não pode baixar uma versão que ainda não foi publicada.

A v1.8.6 não modifica menus, capas, jogos, economia, RP, banco ou sessão. Fortalece somente o pedido de atualização/reinício, as respostas e os testes.
