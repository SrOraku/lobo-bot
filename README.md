> **Mídia local:** `!sfundo [sticker|png|contorno|blur|cor]` (recorte de precisão: figurinha + PNG transparente), `!toimg`, `!tomp3`, `!qc`, `!efeito` e `!hidetag` integrados aos menus. Toda figurinha leva pacote e autor de verdade (`STICKER_PACK`/`STICKER_AUTHOR` ou `!s pacote | autor`). [Dependências, modos, remoção local sem Python e limites](src/ui/MIDIA-LOCAL.md).
>
> **Estúdio de figurinhas:** `!s` aceita vídeo de até 30 s (a qualidade desce sozinha para caber no WhatsApp); `!roubar AUTOR|NOME` (respondendo a uma figurinha) reassina sem recomprimir; `!legendafig` define a legenda do grupo com `#nomegp#`, `#nomedele#`, `#nomebot#`, `#dono#` e `#data#`; `!ativar autofigurinha` cria figurinhas automáticas; `!figsom` vincula figurinhas a sons curtos (até 20 s, 25 por grupo).

> **Entretenimento:** interações com aceitação (`!beijo`, `!abraco`, `!namorar`, `!duelo`...), medidores fictícios (`!sigma`, `!lobometro`, `!aura`...), rankings de zoeira só com quem participa e rankings de estatísticas reais, sorte e previsões (`!oraculo`, `!destino`), memes e mídias de lobo com crédito e licença, tudo com `!menusocial`. Sem aposta e sem dinheiro real; cada categoria liga e desliga separada (`!brincadeiras on/off`...). `!atacar` também aceita quem for marcado, resposta a uma mensagem ou o número. [Lista completa, consentimento, limites e mídias](docs/ENTRETENIMENTO.md).
>
> **LOBO-BOT v1.0.0:** a versão oficial permanece fixa em `1.0.0`; as atualizações são identificadas pelo commit e pela integridade dos arquivos, sem depender de aumentar esse número.

> **Visual simétrico 🌹 & 🐺:** menus, HUDs e mensagens usam molduras de até 26 colunas, valores monoespaçados, saudação por horário e reações temáticas. No painel, escolha `!ativacoes função` e responda `1` para SIM/confirmar ou `2` para NÃO/cancelar. As compatibilidades anteriores permanecem. Veja [o padrão visual, os limites e como continuar em outra conta do ChatGPT](src/ui/README.md).

> **Entrada automática e emissão:** comandos pessoais de lobos/RP criam o perfil no primeiro uso, sem exigir `!start`/`!rp iniciar`. Donos cadastrados podem usar `!addwok quantidade` (própria carteira) ou `!addwok quantidade @participante` para emitir WoK coin sem debitar o próprio saldo.

> **Atualização pelo WhatsApp — v1.8.6:** `!atualizar bot` aplica os arquivos e pede reinício mesmo se o aviso no WhatsApp falhar. Um reinício pendente pode ser concluído repetindo o comando, sem reinstalação ou exclusão de dados.

> **Console e conexão — v1.8.5:** comandos dos grupos voltam a aparecer no console, com status ONLINE e reconexão após pareamento. Suas alterações de menus e mídias foram preservadas.

> **Correção v1.8.3:** download de atualizações com retentativas limitadas, fallback oficial por blob e diagnóstico por arquivo; divergência de manifesto é informada como falha de integridade.

> **Lista negra (`!ln`):** `!ln @pessoa`, `!ln 55DDDNÚMERO` ou `!ln` respondendo a uma mensagem bane a pessoa dos comandos, remove do grupo e remove de novo, sozinho, se ela voltar (sem boas-vindas nem bônus). `!ln lista` mostra os números parcialmente ocultos; `!ln remover N` libera. Só administradores; dono do bot, criador do grupo e o próprio bot são protegidos. Cada grupo tem a sua lista. Detalhes: [LOBO SECURITY](src/security/groups/README.md#lista-negra-ln).

> **Moderação (Fase 4):** `!linkpermitido add youtube.com` libera um domínio no AntiLink; `!antipalavrao on` + `!palavrao add palavra` apaga palavrões da lista do grupo (também `on warn` / `on kick`); `!limiteadv 3` muda quantas advertências removem (padrão 5); `!desadvertir @pessoa` tira uma; `!antiraid on` fecha o grupo quando entram 6 pessoas em menos de 1 minuto e avisa os admins, sem remover ninguém. Detalhes: [ATIVACOES.md](ATIVACOES.md#regras-de-moderação-configuráveis-fase-4).

> **Correção v1.8.2:** `!ban` remove o participante do grupo e mantém o bloqueio interno somente após confirmação do WhatsApp. `!kick` continua removendo sem bloquear comandos.

> **Correção v1.8.1:** recuperação automática de travas de atualização abandonadas, sem apagar sessão ou banco.

> **v1.8.0 — LOBO SECURITY:** [proteções por grupo, confiança, auditoria, snapshots e limites reais](src/security/groups/README.md). Jogos, RP e economia permanecem intactos.

> **Expansão v1.7.0:** [auditoria, comandos, migrations, compatibilidade e limites](EXPANSAO.md). WoK coin permanece a moeda única por chat.

> **Atualização v1.6.0:** no Lobo Bot integrado, Gold e WOK Coin foram unificados como **WoK coin**. Os saldos antigos são somados uma única vez, na proporção 1:1, por jogador e chat. Economia, RP e Alcateia usam a mesma carteira SQLite. Os comandos antigos continuam válidos; `!carteira`, `!saldo` e `!wok` consultam o saldo universal. Referências históricas abaixo à separação das moedas descrevem versões anteriores. O addon executado isoladamente continua usando seu armazenamento JSON.

# 🌹ᵇᵒᵗঔৣ‌ʟᴏʙᴏ⟠̾♆̶🐺̑

🌹𝕹ã𝖔 𝖒𝖊𝖝𝖆 𝖈𝖔𝖒 𝖚𝖒 𝖑𝖔𝖇𝖔 𝖆𝖘𝖘𝖎𝖒 𝖓ã𝖔 𝖕𝖊𝖗𝖆 𝖓𝖔𝖘𝖘𝖆 𝖎𝖗á🐺

## Faróis da Matilha 🌹🐺

Duas a cinco pessoas restauram um farol em um grupo. Use `!expedicao criar estrategista` e compartilhe o ID mostrado. Cada colega entra com `!expedicao entrar ID guardiao`. Também há os papéis explorador e curandeiro. O líder usa `!expedicao iniciar`. Os papéis podem se repetir. Um grupo mantém uma equipe por vez.

São 3 a 5 etapas sorteadas entre seis locais. Na sua vez, veja `!expedicao explorar` para comparar o resultado exato das três escolhas com sua profissão de campo e relíquias. `!expedicao status` mostra o código da etapa. Use `!expedicao escolher CODIGO sinalizar`, `atravessar` ou `acampar`. Ao sinalizar, a equipe ganha luz e perde vigor. A travessia gasta provisões. Acampar recupera vigor e provisões. O local indica qual decisão custa vigor extra. O objetivo é terminar a última etapa com luz suficiente e pelo menos 1 de vigor.

* **Cidade RP.** Em `!rploja oficina` há prisma, resina, fibra e suprimentos prontos. `!oficina receitas` mostra insumos e o custo de energia já ajustado à profissão. Para fabricar um lampião, use `!rpcomprar prisma`, `!rpcomprar resina` e `!oficina fabricar lampiao`. Na sua vez, `!expedicao escolher CODIGO sinalizar lampiao` consome o lampião e rende 2 de luz adicional. A tala serve no acampamento e a ração reforça a travessia. Os mesmos materiais também vêm da Floresta Viva, junto com couro e a galhada do Cervo Branco, que viram itens de batalha na oficina (veja o ecossistema integrado abaixo).
* **Alcateia Estratégica.** Em `!lojaalcateia 2` o astrolábio acrescenta luz ao sinal, o trenó poupa provisões ao atravessar e a tenda melhora o acampamento. `!compraralcateia 13`, `14` ou `15` compra a relíquia permanente da respectiva ação. `!expedicao inventario` mostra suas relíquias, consumíveis e recorde.
* **Lobos clássicos.** Em `!loja protecao`, `!comprar 17` recupera até 15 lobos por 45 WoK coin. `!comprar 18` reúne metade dos ausentes, arredondada para cima, por 95. Ambas as opções preservam a formação e só cobram se houver lobos para recuperar.
* **Equipe e recompensa.** Após 5 minutos outro integrante pode assumir a vez. A chamada expira em 30 minutos e a partida em 2 horas. `!expedicao sair` libera a vaga. A vitória rende 40 WoK coin mais 10 por turno pessoal, com teto de 80 e intervalo de 24 horas por participante e conversa. É preciso ter jogado pelo menos uma vez e ainda estar na equipe.
* **Conferência dos dados.** Na pasta do bot, `npm run verificar:dados` abre o SQLite existente para leitura. Para verificar uma cópia, use `npm run verificar:dados -- /caminho/backup.sqlite`. O relatório mostra totais e verifica integridade SQLite, referências, migrações, carteiras, partições e estoques RP. Uma divergência resulta em código de saída 1. O verificador não grava correções automáticas. Use um backup consistente do SQLite para verificar outra máquina.
* **Atualização.** Com o bot parado, faça backup dos seus dados, sessão e configuração. Em checkout Git na branch principal, use `git pull --ff-only origin main` e `npm start`. A migração 22 acrescenta os recibos de mensagens para compras e ações de jogo. O progresso novo usa o estado existente de cada chat. Para recuperar a instalação, restaure em conjunto o código e o backup correspondente com o bot parado.


## Ecossistema integrado 🌲⚒️

A Floresta Viva, a genética dos lobos, a oficina da Cidade RP, as batalhas da Alcateia, as expedições e as missões agora trabalham juntas:

* `!cacar`, `!plantar`, `!patrulhar` e `!avistar` podem render **materiais naturais** (couro, fibra, resina, prisma e a galhada do Cervo Branco), conforme o estado real da floresta e a estação. Teto de 10 por dia; caçar demais esvazia as presas e o couro.
* O traço raro do lobo companheiro vira **habilidade de coleta** (Faro Lunar, Olhar Duplo, Estrela-Guia).
* Os materiais chegam sozinhos à mochila RP na próxima ação da cidade. Na `!oficina`, viram **couraça, garras, unguento e totem**, usados com `!usar` na Alcateia.
* `!mercado` permite **comprar e vender itens entre jogadores** em WoK coin, com custódia dos itens, faixa de preço e taxa de 5% queimada (contra a inflação).
* Novas missões de floresta, oficina e expedição, dentro dos mesmos tetos diários e semanais. O resgate agora paga até o teto em qualquer ordem.
* **Fase 2:** encomendas no `!mercado` (`pedir`, `pedidos`, `entregar`), com as moedas guardadas até a entrega e reputação para a profissão afim; `!jornada` mostra o caminho de cada jogador e o próximo passo; quatro conquistas que nunca destravavam agora funcionam, e há quatro conquistas do ecossistema; o dono acompanha a saúde da economia com `!saudewok` e na aba Economia do painel web.

* **Fase 3:** alianças entre alcateias (`!clan alianca`): aliados não se atacam na guerra e reforçam os territórios um do outro; romper dá 2 h de trégua e 24 h de espera. A saúde da Floresta Viva muda a força do Clã Sanguis Noctis (floresta saudável o enfraquece). Cada estação tem um festival na floresta (Noite dos Vaga-lumes, Revoada Dourada, Aurora Gélida, Florada da Lua) que rende mais um material, dentro do teto diário.

Nada foi apagado ou reiniciado: saldos, itens, inventários e lobos continuam iguais. Regras, números, equilíbrio econômico, testes e o roteiro das próximas fases: [docs/ECOSSISTEMA.md](docs/ECOSSISTEMA.md).

## Ecossistema universal 🌹🐺

58 comandos novos (menus `!pessoal`, `!comunidade`, `!negocios`, `!escritorio`; busca com `!buscar`): bloco de notas, afazeres, hábitos, estudo e finanças pessoais (só no privado), chamados, denúncias, FAQ, biblioteca e rede entre grupos, catálogo, pedidos e fila (sem pagamento automático), PDF, ZIP seguro, QR, código de barras, docx/xlsx, consultas públicas (Wikipédia, CNPJ, feriados, DDD), análise de link, memória voluntária e persona da IA, e uma aba **Ecossistema** no painel web. Nada existente foi alterado; saldos, jogos e a identidade visual seguem iguais. Limites, privacidade, validação e o que **não** foi feito (OCR, Google, webhooks): `docs/ECOSSISTEMA-UNIVERSAL.md`.

## Licença do bot (Painel Lobo Bot) 🔑

Uma licença por instalação. Quem aluga o bot cadastra o próprio número como dono (`BOT_OWNER`) e manda `!resgatar CHAVE` **uma vez**; a partir daí o bot funciona para todos, em todos os grupos e no privado, até vencer. Membros e admins nunca precisam de chave. Sem licença ativa o bot fica parado e calado, e só responde ao dono ou ao criador pedindo a chave. A chave `LOBO2` é assinada (Ed25519) no Painel Lobo Bot; no bot fica só a chave pública. **Nesta versão a chave pública está vazia, então a trava está desligada e nada muda.** `LOBO_ACCESS_SECRET`, `LOBO_ACCESS_REQUIRED` e o antigo `!acessos` não existem mais. Regras, formato da chave e limites: [docs/ACESSO-PAGO.md](docs/ACESSO-PAGO.md).

## Inicialização com atualização

No painel Bronxys, você pode usar **`bash atualizar.sh`** como comando de inicialização, na raiz que contém package.json. Ele verifica a versão oficial, usa staging/validação/backup do atualizador existente e inicia o supervisor com a sessão e os dados atuais. Se já estiver atualizado, inicia diretamente; se a rede falhar antes da aplicação, inicia a versão local preservada. Travas de processos comprovadamente encerrados são recuperadas automaticamente. Se houver aplicação interrompida, o backup é validado e restaurado antes de iniciar. Uma atualização ativa, trava inválida ou falha de restauração continua impedindo iniciar por segurança. `npm start` continua disponível para iniciar sem a verificação remota.

## API Bronxys

Downloads, pesquisas, IA e efeitos do catálogo fornecido foram integrados. Consulte [configuração privada, comandos e limites](BRONXYS.md). Nenhuma chave é publicada no GitHub.

## Edição atual

A versão oficial é definida em [package.json](package.json) e exibida dinamicamente por `!ping`. Consulte [a modernização e seus limites](MODERNIZACAO.md).

## Expansão dos jogos — Fase 1

Formações nomeadas dos 100 lobos, simulação pela fórmula existente, missões diárias/semanais, quiz por categoria e torneios, forca cooperativa, nova campanha de aventura, evolução do Gartic e históricos pessoais. Consulte o [guia e relatório técnico da Fase 1](docs/EXPANSAO-FASE1.md) para comandos, limites, migrations, validação e atualização segura. O relatório distingue os componentes já testados da validação consolidada da fase e das funcionalidades previstas para as próximas fases.

Novos sistemas: `!donos`, capa de foto/GIF por `!fotomenu`, emissão autorizada de moedas por `!doarwok` e controle de informações de grupo por `!adm perm`. Consulte [comandos, limites e funcionamento](MENUS.md). O antirroubo depende de privilégios e eventos do WhatsApp; não garante impedir tomada de grupos.

## Atualização automática — v1.2.0

`!setores` é informativo; categorias não podem mais ser desativadas. As proteções de grupo continuam em `!ativacoes`. O inicializador `node src/index.js` permite que `!atualizar bot` aplique arquivos e reinicie o processo WhatsApp automaticamente, reutilizando a sessão. A primeira instalação desta edição requer um reinício pelo painel. Atualizações só de código reutilizam dependências após verificação; bloqueios da hospedagem continuam sendo informados com segurança.

## Segurança — v1.0.1

Diretórios pessoais foram retirados da árvore atual e bloqueados no Git e no contexto Docker. Isso **não remove os commits antigos nem revoga credenciais**. Consulte [as ações necessárias na conta e a limpeza de histórico](SECURITY.md). Docker agora executa sem root; revise as permissões dos volumes antes de atualizar. A CI verifica Node 22 e 24.

## Jogos da edição v1

A numeração pública foi ajustada para a série v1, mantendo todas as melhorias e os dados das edições anteriores. `!ping` exibe a versão atual do pacote.

O menu Jogos ganhou `!quiz`, `!forca`, `!adivinhar`, `!aventura` e `!placarjogos`. Partidas persistentes, conquistas e ranking são separados por chat. O Akinator agora utiliza respostas para filtrar 18 personagens em vez de sortear uma hipótese. O evento lunar ganhou cenas de exploração. Pontos dos minijogos não alteram Gold ou WOK Coin. Consulte [regras e comandos](MENUS.md).

## Progresso independente por grupo

Perfis, Gold, WOK Coin, níveis, rankings, lobos, RP, clãs, famílias e cooldowns agora são separados por chat. O progresso anterior é copiado como ponto de partida de cada grupo uma única vez, conforme autorizado; mudanças seguintes não atravessam os grupos. O privado também é independente. Veja [migração e funcionamento do isolamento](ISOLAMENTO.md).

## Menus organizados

`!menu` mostra o usuário e 15 categorias; os dados técnicos ficam em `!ping`. Use `!menu jogos`, `!menu alcateia`, `!menu midia`, `!menu adm`, `!menu dono`, `!menu util`, `!menu figurinhas`, `!menu pesquisa`, `!menu ia`, `!menu diversao`, `!menu grupo`, `!menu info`, `!menu ferramentas`, `!menu rp` ou `!menu economia`. Os nomes das categorias também funcionam como atalhos; as rotas antigas de RP e alcateia continuam disponíveis. `!play nome/link` envia MP3 diretamente; `!play video nome/link` envia MP4. Os demais comandos de áudio/vídeo são `!play_audio nome/link` e `!play_video nome/link`, preservando `!ytmp3` e `!ytmp4`. Veja a [auditoria, classificação e validação dos menus](MENUS.md).

## Atualização por comando

Somente o dono configurado pode usar `!atualizar status`, `!atualizar bot` e `!atualizar baileys` (respeitando o prefixo configurado). O primeiro mostra versões; o segundo busca este repositório em `main`; o terceiro verifica a versão mais recente publicada pelo projeto oficial WhiskeySockets/Baileys. A versão atual é `7.0.0-rc14`.

`!atualizar espaco` mostra o que ocupa a pasta do bot. `!atualizar limpar` mostra o que dá para apagar com segurança (backups antigos além dos 2 mais novos, logs velhos, cache do npm, sobras do bot e arquivos de bibliotecas que o servidor nunca usa) e `!atualizar limpar confirmar` apaga. Sessão, banco, carteira, `.env`, plugins e mídias nunca entram.

A atualização prepara e verifica os arquivos antes de substituir o código, mantém backup em `updates/` e preserva `.env`, sessões e dados dos jogos. Funciona também em instalações por ZIP. Após concluir, **reinicie pelo painel** para carregar a atualização. O Node é atualizado pelo painel do servidor, com mínimo **22.12**. Para receber estes comandos pela primeira vez, instale esta versão via GitHub ou ZIP.

## 👑 Dono do bot e criador

- **Dono desta instalação:** no 1º início, se `BOT_OWNER` estiver vazio, o console pergunta o número do dono (DDI + DDD + número, só dígitos) e salva em `data/bot-owner.json` (privado), reutilizado nos próximos inícios. `BOT_OWNER` preenchido no painel ou no `.env` tem prioridade sobre o arquivo. Para trocar o dono, apague `data/bot-owner.json` e reinicie (ou altere `BOT_OWNER`). Donos adicionais ficam em `BOT_OWNERS` ou são cadastrados pelo `!donos`.
- **Dono absoluto:** o criador do Lobo-bot (veja `!criador`) é dono em qualquer instalação, além do dono configurado: tem acesso aos comandos de dono, aos jogos, ao `!atualizar` e é dono global na segurança dos grupos — nenhum admin consegue banir, silenciar, advertir, remover ou rebaixar o criador. Ele nunca vira o dono principal sozinho: o principal continua sendo o `BOT_OWNER`. O `!donos` pode ser gerenciado pelo principal ou pelo criador; o criador não precisa ser cadastrado e não pode ser removido.
- **Contato do criador:** somente pelo comando `!criador` (e na lista do `!donos`, que só os donos veem). O número não aparece nos menus.

## RP e WOK Coin

> **Guerra de Alcateias:** `!guerra` abre a disputa semanal de territórios entre os clãs do grupo, com o Clã Sanguis Noctis (liderado por Vladren Noctis e controlado pelo bot) atacando todos os dias e prêmio em WoK coin para as três melhores. [Regras](addons/alcateia/JOGO.md#guerra-de-alcateias).

O bot existente continua com seus comandos, sessão e banco de dados. O plugin adiciona **64 profissões, família, 19 itens e uma carteira WOK Coin compartilhada entre o novo RP e o novo 100 Lobisomens Estratégia**. Os duelos foram retirados; o ataque direto continua.

Identidade padrão: **🌹ᵇᵒᵗঔৣ‌ʟᴏʙᴏ⟠̾♆̶🐺̑**. Desenvolvedor: **🌹♆̽Ø᩺Ɍͬ₳Ꮶび᭄🐺**. Contato do criador: comando `!criador`. Em instalações com `.env` existente, confira `BOT_NAME`, `DEVELOPER_NAME` e `BOT_OWNER`. Os pacotes de download usam a pasta `Lobo-bot-v1`.

```text
!rp iniciar
!rp perfil
!profissoes
!carteira
!alcateia menu
```

Aguarde pelo menos 1 segundo entre comandos dos jogos. `!loja`, `!rploja` e `!lojaalcateia` usam a carteira compartilhada de WoK coin deste chat; outros grupos e o privado têm saldos independentes. Os comandos antigos `!perfil`, `!loja` e `!comprar` são preservados. Use `!perfilalcateia` e `!compraralcateia 1` para a Alcateia.

As lojas agora têm **16 itens da Matilha, 12 da Alcateia e 50 do RP**, mantendo os IDs e preços antigos. Há curas de HP, novos boosts e títulos, alimentos e presentes, equipamentos de profissão e upgrades de moradia/veículo. `!rploja equipamentos` mostra ferramentas para equipar com `!usar ITEM`; `!descansar` recupera energia e saúde RP na própria moradia. Veja [o guia das lojas e seus efeitos](addons/alcateia/LOJAS.md).

Leia [a integração e atualização](addons/alcateia/INTEGRACAO.md), [as profissões e famílias RP](addons/alcateia/RP.md) e [as regras da alcateia](addons/alcateia/JOGO.md). O nome técnico do pacote é `lobo-bot`; o nome exibido mantém os símbolos. Para personalizar uma instalação com `.env` já existente, confira `BOT_NAME` e `BOT_DESCRIPTION`; a atualização preserva esses valores configurados.

Verificação local, sem conectar ao WhatsApp:

```bash
npm test
npm run check:startup
```

Use Node.js 22.12 ou superior (validado no Node 22.23.3). Se o painel executar diretamente `node src/index.js` sem dependências instaladas, o bot instala os pacotes de produção antes de iniciar. A primeira instalação usa o `package-lock.json` do projeto e pode levar alguns minutos; os próximos inícios reutilizam os pacotes presentes.

O comando `check:startup` verifica as dependências reais, as APIs do Baileys, SQLite em memória, imagens e FFmpeg, sem conectar ao WhatsApp nem alterar a sessão ou o banco do bot.

> Bot WhatsApp multifuncional com **100 Lobisomens** + **LOBO-BOT V3**
> Construído com Node.js + Baileys Multi-Device

**Dev:** 🌹♆̽Ø᩺Ɍͬ₳Ꮶび᭄🐺

**Contato:** comando `!criador`

---

## ⚡ Instalação Rápida

```bash
# 1. Entrar na pasta
cd Lobo-bot-v1

# 2. Instalar dependências
npm ci

# 3. Configurar
cp .env.example .env
nano .env        # coloque SEU número em BOT_OWNER (ou deixe vazio: o 1º início pergunta)

# 4. Iniciar
npm start
```

---

## 📱 Termux (Android)

```bash
pkg update && pkg upgrade -y
pkg install -y nodejs git python make clang

cd ~ && unzip Lobo-bot-v1.zip && cd Lobo-bot-v1
npm ci
cp .env.example .env && nano .env

# Rodar em background com tmux
pkg install tmux
tmux new -s lobo
npm start
# Sair sem fechar: Ctrl+B, D
# Voltar: tmux attach -t lobo
```

---

## 🖥️ PM2 (Produção)

```bash
npm install -g pm2
pm2 start ecosystem.config.js
pm2 save && pm2 startup
pm2 logs lobo-bot
```

---

## 🐳 Docker

```bash
cp .env.example .env && nano .env
docker-compose up -d
docker-compose logs -f lobo-bot
```

---

## 🗂️ Estrutura

```
lobo-bot/
├── src/
│   ├── index.js               # Entrada principal
│   ├── config/
│   │   ├── index.js           # Validação de config
│   │   ├── logger.js          # Logger estruturado
│   │   └── migrations.js      # Migrations do banco
│   ├── core/
│   │   ├── commandRegistry.js # Registry central de comandos
│   │   ├── eventBus.js        # Barramento de eventos
│   │   ├── pluginLoader.js    # Carregador de plugins
│   │   └── response.js        # Respostas padronizadas
│   ├── middlewares/
│   │   ├── permissions.js     # Níveis de permissão
│   │   └── rateLimit.js       # Anti-flood
│   ├── services/
│   │   └── index.js           # Lógica de negócio
│   ├── commands/              # Módulos de comandos
│   ├── handlers/              # Handlers de eventos
│   └── utils/                 # Utilitários
├── plugins/                   # Plugins dinâmicos
├── data/lobo.db               # SQLite (auto-criado)
├── sessions/                  # Sessão WhatsApp
├── logs/                      # Logs estruturados
├── .env                       # Configurações
├── Dockerfile
├── docker-compose.yml
└── ecosystem.config.js        # PM2
```

---

## 🔌 Criar um Plugin

Crie um arquivo em `plugins/meu-plugin.js`:

```js
module.exports = {
  name: 'meu-plugin',
  version: '1.0.0',
  description: 'Meu plugin personalizado',
  commands: {
    'meucomando': async (sock, ctx) => {
      await sock.sendMessage(ctx.jid, { text: 'Olá do plugin! 🐺' }, { quoted: ctx.msg });
    },
  },
  onLoad: async (sock) => { console.log('Plugin carregado!'); },
};
```

---

## 🐺 100 Lobisomens — Comandos

| Comando | Descrição |
|---------|-----------|
| `!e 100 0 0` | **Atalho para distribuir os 100 lobos**, só com os números, na ordem *ataque, defesa, contra-ataque* (a soma tem de dar 100). `!estrategia 40 30 30` faz o mesmo; `!e` sem números mostra a estratégia atual |
| `!mudar estrategia ataque:X defesa:Y contra:Z` | Mesma coisa com os nomes escritos (continua valendo) |
| `!atacar @usuário` | Batalha! Sem marcar ninguém, você enfrenta o vampiro **Vladren Noctis** |
| `!lobos` | Ver sua matilha |
| `!curarlobos` ou `!c` | Curar (200 Gold) |
| `!ranklobos` | Ranking |
| `!infolobos` | Guia completo |
| `!vampiro` | **Ficha de Vladren Noctis**, o Soberano da Noite Eterna, NPC do bot: nick, título, clã, incursões, batalhas, lobos vivos e atributos neste grupo. Marcar alguém não troca a ficha |
| `!fantasma [on/off]` | Apresenta **Vladren Noctis** e deixa admins ligarem/desligarem as incursões (`!vampiro on/off` faz o mesmo). O nome do comando continua `!fantasma`; `!vladren` e `!grim` também funcionam |
| `!perfil vladren` | A mesma ficha do `!vampiro` (`!perfil grim` continua valendo; `!perfil <nick>` também acha qualquer jogador) |

> 🦇 **Vladren Noctis**, o Soberano da Noite Eterna, é um vampiro ancestral e NPC antagonista autônomo do bot, líder do Clã Sanguis Noctis. Não é jogador humano nem pertence a ninguém. Ele ataca alguém ativo do grupo a cada 5 minutos, é o alvo padrão do `!atacar` sem marcação e **não aparece em nenhum ranking**. Perder para Vladren custa 5% do saldo do jogador, arredondados para cima, até 50 WoK Coins. Nos duelos entre jogadores, a derrota custa metade do prêmio da vitória, limitada ao saldo disponível. A regra vale tanto no ataque quanto na defesa. O escudo econômico protege a carteira e o empate preserva os saldos. Cada grupo tem a sua própria ficha de Vladren. _(Ele se chamava Grim: a reformulação mudou só nome, título e textos, nunca as mecânicas, os atributos nem os dados guardados.)_

---

## 🛡️ Níveis de Permissão

| Nível | Nome | Acesso |
|-------|------|--------|
| 0 | 🐾 Membro | Comandos básicos |
| 1 | 🌙 Admin do Grupo | Moderação |
| 2 | 🐺 Admin do Bot | Recursos avançados |
| 3 | 👑 Dono da Matilha | Tudo |

---

## ❗ Erros Comuns

| Erro | Solução |
|------|---------|
| `better-sqlite3` falha | `npm install --build-from-source better-sqlite3` |
| `sharp` falha | Reinstale com `npm ci --include=optional` |
| Sem permissão `/sdcard` | `termux-setup-storage` |
| Node anterior a 22.12 | Configure Node.js 22 atualizado no painel |
| Sessão expirada | Delete `sessions/` e reinicie |

---

_Fiel como o lobo • Bela como a rosa • Estratégico como o alfa_ 🌹🐺
**🌹ᵇᵒᵗঔৣ‌ʟᴏʙᴏ⟠̾♆̶🐺̑ sempre ao seu lado!**

## Ativações por grupo — 3.5.0

Use `!ativacoes` dentro do grupo para consultar os setores. O dono pode usar `!ativacoes midia off`, `!ativacoes jogos membros`, `!ativacoes rp adm` ou `!ativacoes bot off/on`. Para autorizar os administradores daquele grupo a configurar um setor: `!ativacoes delegar midia on` (revogar com `off`). Cada grupo mantém sua própria configuração após reiniciar.

O dono permanece em `BOT_OWNER`; donos adicionais podem ser configurados em `BOT_OWNERS`, com números completos separados por vírgula. O número conectado não vira dono automaticamente. Se ele estiver na lista de donos, seus próprios comandos também são aceitos, sem processar as respostas normais do bot em loop. Administradores comuns não se tornam donos nem podem delegar controles, alterar o setor Dono ou conceder poderes administrativos a membros. Ligar um setor mantém as permissões, registros, saldos e cooldowns originais. Os administradores fixos dos jogos são preservados.

Pausar o bot pelo painel de ativações bloqueia comandos de função para outros usuários naquele grupo; a navegação e o próprio painel continuam disponíveis para recuperação. A pausa não remove o bot, não fecha o grupo e não desliga as proteções automáticas de moderação nem os eventos de entrada/saída.

## Ativações centralizadas — 3.6.0

`!ativacoes status`, `!ativar recurso`, `!desativar recurso`, `!ativar tudo` e `!desativar tudo` usam o mesmo registro de 32 recursos por grupo. ON/OFF e 1/0 também são aceitos nos comandos de proteção e boas-vindas. Estados antigos são migrados para o SQLite existente, com cache e auditoria transacional. Veja [recursos, permissões, migração e limites da referência](ATIVACOES.md).
