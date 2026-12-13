# 🌹 LOBO-BOT Evolution: auditoria e plano por fases 🐺

Este documento segue o pedido "LOBO-BOT EVOLUTION" (17 seções).

- A auditoria foi feita no registro real de comandos: 524 comandos, 944 nomes e apelidos.
- A diretriz 17 manda aprimorar antes de criar. Por isso, cada seção abaixo separa o que **já existe**, o que **falta** e como vai ser feito.
- Nada é anunciado como pronto sem estar funcionando e testado.

## Situação por seção

| # | Seção | Já existe (reaproveitar) | Falta | Fase |
|---|---|---|---|---|
| 01 | Lobo Vivo | — | — | ✅ **A (entregue)** |
| 02 | Gerenciamento ✅ C | `!abrirgrupo`, `!fechargrupo`, `!agendar`, `!advertir`/`!advertencias` (5 advertências), `!ativacoes`, painel web (`!painel`), `!audit`/`!snapshot` (LOBO SECURITY) | `!regras`/`!setregras`, `!historicoadm`, `!relatoriogrupo`, `!diagnosticogrupo` (permissões reais do bot), `!listabranca` de links, `!emergencia`, expiração de advertências, `!agendargrupo` | C |
| 03 | Moderação contextual ✅ C | antispam, antiflood, antilink (3 tipos), antimarcação, LOBO SECURITY | Camada de sinais: conflito, golpe, assédio. Alertas só para admins, explicação do motivo e revisão humana antes de punição grave. Modos 1 a 4 | C |
| 04 | Estúdio de figurinhas ✅ G | `!s`/`!sticker`, `!sanim`, `!sfundo` (recorte, contorno), `!attp`/`!ttp`, `!qc`, `!roubar`, `!toimg`, `!figsom`, autofigurinha | Efeitos locais (FFmpeg/sharp, sem API): neon, contorno, pixel, blur, espelho, reverso, velocidade, zoom, colorir, qualidade, pacote, lote | G |
| 05 | Biblioteca de figurinhas ✅ G | `!figaleatoria`, `!legendafig` | Coleções pessoais e do grupo, favoritos, busca, etiquetas, ranking, duplicatas por hash. Só guarda com pedido explícito, com limite de espaço | G |
| 06 | Zoeira inteligente ✅ B | `!elogiar`, `!comemorar`, interações com consentimento (`!permitirinteracoes`), medidores. **Lobo Vivo**: tiradas por assunto, `!zoeira on/off` por pessoa | `!zoar`/`!trollagem` (com consentimento), `!piada`, `!narrar`, `!apelidofun` (voluntário), `!parabenizar`, `!memecontexto` | B |
| 07 | Aniversários ✅ B | **Lobo Vivo**: parabéns quando alguém diz "hoje é meu aniversário" | Cadastro voluntário de dia e mês (sem ano), `!aniversariantes`, parabéns automático no dia via agendador central, `!cartaoaniversario` (imagem local), `!aniversariogrupo` | B |
| 08 | Inteligência do grupo ✅ D | `!atividadegrupo`, `!topgp`, `!estatisticasjogos`, retrato diário da economia | Contadores agregados por hora e por comando (sem conteúdo): `!statsgrupo`, `!horariosgrupo`, `!topcomandos`, `!resumodia`, `!resumosemana`, `!crescimento`, `!metasgrupo` | D |
| 09 | Voz e áudio ✅ H | `!efeito` (voz local), `!tomp3`, `!transcrever` (API Bronxys) | TTS (`!falar`, `!voz`, `!setvoz`), que depende de motor licenciado (local ou API com custo controlado). Também velocidade, limpeza de ruído (FFmpeg) e resumo/tradução de transcrição | H |
| 10 | Ferramentas ✅ E | `!lembrete`, `!agendamentos`/`!desagendar`, `!moedas` (cotação), `!sorteio`, `!sortearmembro`, `!cep`, `!signo` | Locais e grátis: `!calcular`, `!converter`, `!qrcode`/`!lerqr`, `!equipes`, `!cronometro`/`!timer`, `!checklist`, `!lista`, `!calendario`. Com API gratuita: `!clima` (Open-Meteo, sem chave). Com custo: `!traduzir`, `!corrigir`, `!resumir`, `!ocr`, `!pdf` (avaliar caso a caso) | E |
| 11 | Automações ✅ F | agendador central, `!agendar`, `!respostas` (autoresposta com mídia), figurinhas de som | `!avisoprogramado`, `!contagemregressiva`, `!horariosilencio`, `!autoreacao`, `!agendagrupo`, pausa geral de automações | F |
| 12 | Organização comunitária ✅ F | `!voto` (`!enquete`/`!votacao`), `!eventolobo`, `!calendarioeventos`, `!torneio` | `!sugestao`/`!ideias`, `!evento` com `!confirmarpresenca`, `!organizarequipes`, `!resultado` | F |
| 13 | Estúdio multimídia ✅ G | `!montagem`, `!logos`, `!metadinha`, `!sfundo` (remove fundo) | Redimensionar, moldura, neon, criar GIF, capa, avatar, compactar vídeo, extrair frame (FFmpeg/sharp) | G |
| 14 | Assistente de IA ✅ H | `!pergunta` (API Bronxys), `!transcrever` | Modos (professor, programador…), contexto curto e opcional, `!limparcontexto`, limite de uso por grupo e dia (custo) e fontes quando houver pesquisa | H |
| 15 | Lobo Concierge ✅ B, H | **Lobo Vivo**: "lobo, como faço…?" mostra comandos reais, sem executar. **Fase B**: sinônimos novos, resposta por setor (`!menu …`) e aviso 🛡️ em comando de admin | Executar ações de admin a partir de uma frase, com confirmação e verificação de permissão | H |
| 16 | Central de personalização | `!ativacoes` e painel web: setores, ativações por grupo. **Lobo Vivo** já usa essa central | Cada fase acrescenta suas chaves na mesma central, sem sistema paralelo | todas |
| 17 | Diretrizes | — | Seguidas em cada fase (abaixo) | — |

## Fase A: entregue nesta etapa

Guia completo em [LOBO-VIVO.md](LOBO-VIVO.md).

- **Personalidades**: 12 modos, intensidade de 1 a 5 e humor do momento.
- **Conversa**: responde quando marcado, quando respondem uma mensagem dele ou quando a frase começa com "lobo, …".
- **Saudações**: bom dia, boa tarde e boa noite, com limite.
- **Falas próprias**: tiradas por assunto, curiosidades, histórias, piadas, perguntas pro grupo e sugestões de brincadeiras reais.
- **Comemorações e reações**: emoji em figurinhas; comemoração dentro dos avisos já existentes de level up e conquista; parabéns de aniversário.
- **Concierge básico**: mostra comandos reais e nunca executa nada.
- **Respeito**: `!zoeira off` por pessoa e por grupo; zoeira espontânea só com participantes das brincadeiras; CVV 188 em sinais de crise.
- **Silêncio e memória**: silêncio temporário e memória só de contagens. O texto das mensagens nunca é salvo.
- **Ativação**: desligado por padrão, liga pela central de ativações.
- **Custo e banco**: nenhuma API paga, nenhum custo em WoK coin, uma migração só aditiva (v34).

**Comandos com nome trocado:** o `!humor` já era o humorômetro, então o humor do Lobo ficou em `!humordolobo`. Os comandos antigos não mudaram.

## Fase B: entregue

Guia completo em [COMEMORACOES-E-ZOEIRA.md](COMEMORACOES-E-ZOEIRA.md).

- **Aniversários:** cadastro voluntário (só dia e mês), lista do mês e cartão em imagem gerado no servidor.
- **Parabéns automático:** uma vez por ano, no horário do grupo; liga e desliga pela ativação `aniversarioauto`.
- **Grupo e calendário:** aniversário do grupo (opcional) e datas comemorativas com as datas móveis calculadas.
- **Zoeira:** `!zoar` só com consentimento, `!sarcasmo`, `!narrar`, `!memecontexto`, `!comemoracao` e `!apelidofun`.
- **Lobo Vivo:** usa o apelido escolhido pela pessoa e o guia de comandos encontra tudo isso.
- **Concierge (seção 15, parte B):** mais sinônimos; quando a pergunta cita um setor, aponta o `!menu` certo (nunca o do dono); comandos de moderação aparecem com 🛡️ _(ação de admin)_. Continua sem executar nada.
  - Ficou para a Fase H: executar uma ação de admin a partir de uma frase ("lobo, fecha o grupo"), com confirmação. Por palavra-chave, uma frase mal entendida viraria uma ação real no grupo. Até lá, o concierge só mostra o comando certo.
- **Banco:** migração 35, só aditiva.

## Fase C: entregue

Guia completo em [GESTAO-E-MODERACAO.md](GESTAO-E-MODERACAO.md).

- **Gestão:**
  - `!regras` e `!setregras`, `!historicoadm`, `!relatoriogrupo`, `!diagnosticogrupo`, `!permissoes`, `!configgrupo`;
  - `!emergencia`, que restaura o estado anterior;
  - `!agendargrupo` e `!expiraradv`;
  - `!listabranca`, um atalho para `!linkpermitido`.
- **Moderação contextual:** modos 1 a 4, com alertas no privado dos admins e o motivo explicado. Punição só com revisão humana (`!revisarpunicao`). No modo 4, só golpe objetivo é apagado.
- **Banco:** migração 36, só aditiva.
- **Arquivos:** são exatamente 500 arquivos gerenciados, o limite dos atualizadores antigos.

## Fase D: entregue

Guia completo em [ESTATISTICAS-GRUPO.md](ESTATISTICAS-GRUPO.md).

- **Comandos:** `!statsgrupo`, `!horariosgrupo`, `!topcomandos`, `!resumodia`, `!resumosemana`, `!crescimento` e `!metasgrupo`.
- **Privacidade:** só números somados. Membros ativos ficam como código embaralhado, e o bot nunca guarda o texto.
- **Ativação:** liga e desliga em `statsgrupo`, na central de ativações.
- **Banco:** migração 37, só aditiva.
- **Arquivos:** dois testes pequenos entraram em `nucleo.test.js`, e o total continua em 500.

## Fase E: entregue

Guia completo em [FERRAMENTAS.md](FERRAMENTAS.md).

- **Comandos:** `!calcular` (sem `eval`), `!converter`, `!qrcode`, `!equipes`, `!cronometro`, `!timer` (usa o `!lembrete`), `!lista` / `!checklist`, `!calendario` e `!clima` (Open-Meteo, gratuita, com cache e limite diário).
- **Ficou de fora:** `!lerqr` precisa de biblioteca nova. Tradução, OCR e resumo têm custo e ficam para a Fase H.
- **Banco:** migração 38, só aditiva.
- **Arquivos:** mais dois testes pequenos entraram em `nucleo.test.js`, e o total continua em 500.

## Fase F: entregue

Guia completo em [AUTOMACOES-E-COMUNIDADE.md](AUTOMACOES-E-COMUNIDADE.md).

- **Automações:** `!automacoes` (painel e pausa geral), `!horariosilencio`, `!autoreacao` e `!contagemregressiva`. `!avisoprogramado` é o `!agendar` que já existia. `!agendagrupo` é a agenda do grupo numa tela só (eventos, contagens, mensagens programadas e horários) e é diferente do `!agendargrupo` da Fase C, que abre e fecha o grupo. A pausa e o silêncio também seguram o parabéns automático.
- **O que a pausa e o silêncio calam:** Lobo Vivo espontâneo, reações, autorrespostas, mensagens programadas repetidas e avisos de contagem. Comandos, lembretes e proteções nunca param.
- **Comunidade:**
  - `!sugestao`, com voto único por pessoa e revisão dos admins;
  - `!evento`, com `!vou` / `!talvez` / `!naovou` e lembrete 1 hora antes;
  - `!equipes N evento X` e `!organizarequipes`, que reaproveitam o `!equipes`;
  - `!resultado`.
- **Banco:** migração 39, só aditiva.
- **Arquivos:** mais dois testes pequenos entraram em `nucleo.test.js`, e o total continua em 500.

## Fase G: entregue

Guia completo em [ESTUDIO-FIGURINHAS.md](ESTUDIO-FIGURINHAS.md). Tudo roda localmente (sharp e FFmpeg): sem API, sem chave, sem custo, uma tarefa pesada por vez.

- **Estúdio de figurinhas:** `!figefeito` com neon, contorno, pixel, blur, espelho, zoom, colorir, reverso, velocidade e qualidade, em foto, figurinha (estática ou animada) e vídeo. `!figlote` (lote) transforma as próximas fotos e vídeos de quem pediu, com efeito opcional, também no privado. O "pacote" é o `!figbib pacote`.
- **Biblioteca de figurinhas:** `!guardarfig` (só com pedido) e `!figbib`, com coleção pessoal e do grupo, favoritos, busca por etiqueta e coleção, ranking de uso, pacote, sorteio e apagar a própria coleção.
  - Duplicata barrada pelo SHA-256.
  - Limites: 60 figurinhas ou 6 MB por pessoa, 300 ou 30 MB por grupo e 1 MB por figurinha.
  - Tudo preso ao chat.
  - Central de ativações: `!figbibgrupo`.
- **Estúdio multimídia:** `!fotoefeito` (neon e os outros efeitos de imagem), `!redimensionar`, `!moldura` (simples, polaroid, neon), `!capa`, `!avatar`, `!criargif`, `!compactar` e `!extrairframe`.
- **Aprimorado, sem duplicar:** o `renderStickerVideo` do `!s` aceita filtros e degrau inicial; o `encodeStaticSticker` aceita escada de qualidade; a automação de figurinhas ganhou o lote.
- **Banco:** migração 40, só aditiva.
- **Arquivos:** 4 novos e 4 testes pequenos juntados em outros do mesmo tema. O total continua em 500.
- **Não testado** em WhatsApp real nem na Bronxys, em especial o tempo de processamento num servidor pequeno e as fontes do texto da capa e da polaroid.

## Fase H: entregue

Guia completo em [ASSISTENTE-VOZ-CONCIERGE.md](ASSISTENTE-VOZ-CONCIERGE.md).

- **Voz e áudio (09):**
  - O `!efeito` ganhou `rapido`, `limpar` (limpeza de ruído) e `velocidade 0.5` a `2`. Roda local, no FFmpeg.
  - `!falar`, `!voz` e `!setvoz` usam um motor de voz local (espeak-ng), sem custo. Sem o motor instalado no servidor, aparece "indisponível".
  - `!transcrever resumo` e `!transcrever traduzir` passam a transcrição pela IA.
- **Assistente de IA (14):** o `!pergunta` da API Bronxys ganhou:
  - 8 modos (`!modoia`, ou `!pergunta professor: …` só para uma pergunta);
  - contexto curto e opcional (`!contextoia`, `!limparcontexto`), só na memória, 3 trocas, 30 minutos;
  - limite diário por chat (`!limiteia`: 30 por padrão; admins mudam; 0 desliga);
  - os atalhos `!resumir`, `!traduzir` e `!corrigir`.
  - Sem chave, aparece "indisponível". A API não pesquisa na web nem devolve fontes, e a resposta diz isso.
- **Concierge com ações (15):** "lobo, fecha o grupo" vira uma proposta, e só roda depois do `!confirmar` de quem pediu, em até 60 s.
  - Só administradores recebem a proposta.
  - Lista fechada: abrir e fechar o grupo; AntiLink, AntiFlood e AntiSpam; pausar e retomar as automações; modo de emergência.
  - Nada de banir, remover, advertir ou promover: punição continua sendo decisão humana, pelo comando direto.
  - A execução passa pelo mesmo caminho de um comando digitado: permissão, ativações e LOBO SECURITY continuam valendo.
- **Ficou de fora:**
  - OCR: o catálogo da API usado pelo bot não tem esse serviço.
  - Fontes nas respostas: a API de IA não pesquisa na web, então não há fonte para mostrar, e o bot não inventa.
- **Banco:** migração 41, só aditiva. Guarda só contagens, limites, a voz do chat e o modo de cada pessoa; nenhuma pergunta ou resposta.
- **Arquivos:** 4 novos e 4 testes pequenos juntados em outros do mesmo tema. O total continua em 500.
- **Não testado** em WhatsApp real nem na Bronxys:
  - A resposta real da API de IA não foi vista; o bot procura o texto nos campos comuns do JSON.
  - A voz foi testada com espeak-ng instalado na máquina de teste. Na hospedagem, ele provavelmente não vem instalado.

## Regras para as próximas fases

- **Limite de 500 arquivos**: atualizadores antigos da hospedagem (anteriores a 43ee925) recusam versões com mais de 500 arquivos gerenciados. Depois da Fase H continuam **500**, ou seja, não sobra espaço. A partir daqui, ou o servidor já tem o atualizador novo (sem esse limite), ou cada arquivo novo precisa vir junto com uma consolidação.
  - Cada fase precisa agrupar código em menos arquivos, ou o limite do atualizador precisa estar instalado em todos os servidores antes de passar disso.
  - A pasta `docs/` não conta.
- **Custo de API**: tudo que for possível roda localmente (FFmpeg, sharp e falas próprias).
  - O que depende de API (TTS, tradução, IA, OCR) entra com limite diário por grupo e chave configurada pelo dono.
  - Sem chave, aparece "indisponível"; nunca é simulado.
- **Privacidade**: estatísticas só agregadas; mídia só com pedido explícito; datas de aniversário só por cadastro voluntário, sem ano.
- **Permissões reais do WhatsApp**: o bot não finge poderes que a plataforma não dá. Punição grave por interpretação de contexto sempre passa por revisão humana.
- **Banco e testes**: migrações só aditivas; testes automatizados em cada fase; `npm test` e `npm run test:staged` aprovados antes de qualquer publicação.
- **Versão**: continua 1.0.0, identificada por commit.
