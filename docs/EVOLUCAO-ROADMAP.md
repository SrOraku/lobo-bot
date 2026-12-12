# 🌹 LOBO-BOT Evolution: auditoria e plano por fases 🐺

Este documento segue o pedido "LOBO-BOT EVOLUTION" (17 seções).

- A auditoria foi feita no registro real de comandos: 524 comandos, 944 nomes e apelidos.
- A diretriz 17 manda aprimorar antes de criar. Por isso, cada seção abaixo separa o que **já existe**, o que **falta** e como vai ser feito.
- Nada é anunciado como pronto sem estar funcionando e testado.

## Situação por seção

| # | Seção | Já existe (reaproveitar) | Falta | Fase |
|---|---|---|---|---|
| 01 | Lobo Vivo | — | — | ✅ **A (entregue)** |
| 02 | Gerenciamento | `!abrirgrupo`, `!fechargrupo`, `!agendar`, `!advertir`/`!advertencias`, `!limiteadv` (2 a 10), `!desadvertir`, `!linkpermitido` (lista de links liberados), `!ativacoes`, painel web (`!painel`), `!audit`/`!snapshot` (LOBO SECURITY) | `!regras`/`!setregras`, `!historicoadm`, `!relatoriogrupo`, `!diagnosticogrupo` (permissões reais do bot), `!emergencia`, expiração de advertências, `!agendargrupo` | C |
| 03 | Moderação contextual | antispam, antiflood, antilink (3 tipos), antimarcação, LOBO SECURITY | Camada de sinais: conflito, golpe, assédio. Alertas só para admins, explicação do motivo e revisão humana antes de punição grave. Modos 1 a 4 | C |
| 04 | Estúdio de figurinhas | `!s`/`!sticker`, `!sanim`, `!sfundo` (recorte, contorno), `!attp`/`!ttp`, `!qc`, `!roubar`, `!toimg`, `!figsom`, autofigurinha | Efeitos locais (FFmpeg/sharp, sem API): neon, contorno, pixel, blur, espelho, reverso, velocidade, zoom, colorir, qualidade, pacote, lote | G |
| 05 | Biblioteca de figurinhas | `!figaleatoria`, `!legendafig` | Coleções pessoais e do grupo, favoritos, busca, etiquetas, ranking, duplicatas por hash. Só guarda com pedido explícito, com limite de espaço | G |
| 06 | Zoeira inteligente | — | — | ✅ **B (entregue)** |
| 07 | Aniversários | — | — | ✅ **B (entregue)** |
| 08 | Inteligência do grupo | `!atividadegrupo`, `!topgp`, `!estatisticasjogos`, retrato diário da economia | Contadores agregados por hora e por comando (sem conteúdo): `!statsgrupo`, `!horariosgrupo`, `!topcomandos`, `!resumodia`, `!resumosemana`, `!crescimento`, `!metasgrupo` | D |
| 09 | Voz e áudio | `!efeito` (voz local), `!tomp3`, `!transcrever` (API Bronxys) | TTS (`!falar`, `!voz`, `!setvoz`), que depende de motor licenciado (local ou API com custo controlado). Também velocidade, limpeza de ruído (FFmpeg) e resumo/tradução de transcrição | H |
| 10 | Ferramentas | `!lembrete`, `!agendamentos`/`!desagendar`, `!moedas` (cotação), `!sorteio`, `!sortearmembro`, `!cep`, `!signo` | Locais e grátis: `!calcular`, `!converter`, `!qrcode`/`!lerqr`, `!equipes`, `!cronometro`/`!timer`, `!checklist`, `!lista`, `!calendario`. Com API gratuita: `!clima` (Open-Meteo, sem chave). Com custo: `!traduzir`, `!corrigir`, `!resumir`, `!ocr`, `!pdf` (avaliar caso a caso) | E |
| 11 | Automações | agendador central, `!agendar`, `!respostas` (autoresposta com mídia), figurinhas de som | `!avisoprogramado`, `!contagemregressiva`, `!horariosilencio`, `!autoreacao`, `!agendagrupo`, pausa geral de automações | F |
| 12 | Organização comunitária | `!voto` (`!enquete`/`!votacao`), `!eventolobo`, `!calendarioeventos`, `!torneio` | `!sugestao`/`!ideias`, `!evento` com `!confirmarpresenca`, `!organizarequipes`, `!resultado` | F |
| 13 | Estúdio multimídia | `!montagem`, `!logos`, `!metadinha`, `!sfundo` (remove fundo) | Redimensionar, moldura, neon, criar GIF, capa, avatar, compactar vídeo, extrair frame (FFmpeg/sharp) | G |
| 14 | Assistente de IA | `!pergunta` (API Bronxys), `!transcrever` | Modos (professor, programador…), contexto curto e opcional, `!limparcontexto`, limite de uso por grupo e dia (custo) e fontes quando houver pesquisa | H |
| 15 | Lobo Concierge | **Fase B**: sinônimos novos, resposta por setor (`!menu …`) e aviso 🛡️ em comando de admin; nunca executa nada | Executar ações de admin a partir de uma frase, com confirmação e verificação de permissão | H |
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

## Fase B: entregue nesta etapa

Guias: [ENTRETENIMENTO.md](ENTRETENIMENTO.md) (aniversários, apelido, narrador, meme, zoeira) e [LOBO-VIVO.md](LOBO-VIVO.md) (concierge).

- **Aniversários (07)**:
  - `!aniversario DD/MM`: cadastro voluntário, só dia e mês. O ano é ignorado e nunca guardado. Cada pessoa cadastra só o próprio; admins podem apagar o de outra pessoa.
  - `!aniversariantes [mês]`: hoje, próximos 30 dias ou um mês. O `!calendarioeventos` mostra os dos próximos 7 dias.
  - Parabéns automáticos pelo agendador central (uma rotina diária, sem temporizador paralelo):
    - às 9h de Brasília, uma mensagem por grupo, no máximo uma vez por pessoa por ano;
    - com o bot desligado às 9h, sai quando ele conectar (até as 22h); se o envio falhar, tenta de novo em 10 minutos;
    - quem saiu do grupo não é marcado;
    - admins desligam com `!aniversario auto off`.
  - `!aniversariogrupo`: data de criação informada pelo WhatsApp, idade e próximo aniversário. O aviso automático no dia vem desligado (`!aniversariogrupo auto on`).
  - `!cartaoaniversario [@pessoa]`: imagem PNG desenhada no próprio servidor (sharp), sem API.
- **Zoeira (06)**:
  - `!zoar` e `!trollagem`: interações de zoeira com consentimento, como as outras. Brincam com situações, nunca com a pessoa.
  - `!apelidofun`: voluntário; recusa links, marcações, telefones e palavrões, inclusive os do `!palavrao` do grupo.
  - `!narrar` e `!memecontexto`: usam só o texto escrito ou a mensagem respondida. Nenhuma conversa é guardada.
  - `!piada` e `!parabenizar` já existiam e foram mantidos.
- **Concierge (15, parte B)**: mais sinônimos, resposta por setor e aviso 🛡️ nos comandos de admin.
- **Banco**: uma migração só aditiva (v35: `member_birthdays`, `birthday_greetings`, `birthday_settings`, `fun_nicknames`).
- **Limite de arquivos**: os 2 arquivos novos (migração e domínio) foram compensados juntando 2 testes pequenos do atualizador em `test/atualizador-pequeno.test.js`, com o mesmo conteúdo e os mesmos testes.

**Ficou para a Fase H:** executar ações de admin a partir de uma frase ("lobo, fecha o grupo"), com confirmação. Por palavra-chave, uma frase mal entendida viraria uma ação real no grupo. Isso pede o mesmo cuidado da Fase H (assistente com contexto). Até lá, o concierge só mostra o comando certo e marca os de admin.

## Regras para as próximas fases

- **Limite de 500 arquivos**: atualizadores antigos da hospedagem (anteriores a 43ee925) recusam versões com mais de 500 arquivos gerenciados. Hoje são **500**: 499 no manifesto mais o próprio `manifest.json`. Não cabe mais nenhum arquivo novo sem juntar outros.
  - Cada fase precisa agrupar código em menos arquivos, ou o limite do atualizador precisa estar instalado em todos os servidores antes de passar disso.
  - A pasta `docs/` não conta.
- **Custo de API**: tudo que for possível roda localmente (FFmpeg, sharp e falas próprias).
  - O que depende de API (TTS, tradução, IA, OCR) entra com limite diário por grupo e chave configurada pelo dono.
  - Sem chave, aparece "indisponível"; nunca é simulado.
- **Privacidade**: estatísticas só agregadas; mídia só com pedido explícito; datas de aniversário só por cadastro voluntário, sem ano.
- **Permissões reais do WhatsApp**: o bot não finge poderes que a plataforma não dá. Punição grave por interpretação de contexto sempre passa por revisão humana.
- **Banco e testes**: migrações só aditivas; testes automatizados em cada fase; `npm test` e `npm run test:staged` aprovados antes de qualquer publicação.
- **Versão**: continua 1.0.0, identificada por commit.
