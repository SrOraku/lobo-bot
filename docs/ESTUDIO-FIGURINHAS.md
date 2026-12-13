# ✨ Estúdio e biblioteca de figurinhas, estúdio multimídia (Fase G) 🐺

Seções 04 (estúdio de figurinhas), 05 (biblioteca de figurinhas) e 13 (estúdio multimídia) do LOBO-BOT Evolution.

- Tudo roda no próprio servidor, com **sharp** e **FFmpeg**, que já vinham instalados com o bot: sem API externa, sem chave e sem custo.
- Para não travar o servidor, o estúdio faz **uma tarefa pesada por vez**, com até 4 pedidos esperando. Se a fila encher, o bot pede para tentar de novo em instantes.
- O que já existia continua igual: `!s`, `!sanim`, `!sfundo`, `!attp`, `!qc`, `!roubar`, `!toimg`, `!figsom`, `!legendafig`, `!figaleatoria`, `!montagem`, `!logos`, `!metadinha` e Auto Figurinha.

## Efeitos de figurinha (menu figurinhas)

Responda a uma foto, vídeo ou figurinha com `!figefeito EFEITO`, ou mande a foto com o comando na legenda.

| Efeito | O que faz | Foto | Figurinha animada / vídeo |
|---|---|---|---|
| `neon [cor]` | Em foto: traços de luz nas bordas sobre fundo escuro. Em recorte: brilho em volta do desenho | ✅ | ✅ |
| `contorno [cor]` | Borda em volta do desenho, branca por padrão (em foto, uma moldura) | ✅ | ✅ |
| `pixel [2 a 32]` | Pixel art | ✅ | ✅ |
| `blur [1 a 20]` | Desfoque | ✅ | ✅ |
| `espelho [vertical]` | Espelha de lado (ou de cabeça para baixo) | ✅ | ✅ |
| `zoom [1.2 a 4]` | Aproxima o centro. Sem número, numa figurinha recortada, corta as sobras transparentes | ✅ | ✅ (zoom fixo no centro) |
| `colorir COR \| pb \| sepia \| negativo` | Pinta numa cor ou muda o tom | ✅ | ✅ |
| `reverso` | Toca ao contrário (vídeo: até 10 s) | — | ✅ |
| `velocidade 0.25 a 4` (ou `rapido`, `lento`) | Acelera ou desacelera | — | ✅ |
| `qualidade alta \| media \| leve` | Refaz a figurinha mais leve (arquivo menor) ou na qualidade máxima que cabe | ✅ | ✅ |

- **Cores:** vermelho, azul, verde, roxo, rosa, amarelo, laranja, ciano, dourado, lilás, branco, preto ou um código como `#ff00aa`.
- **Limites:** vídeo de até 60 s (a figurinha usa até 30 s); figurinha animada de até 150 quadros. A figurinha final respeita o mesmo limite de tamanho do `!s`.
- **Assinatura:** a mesma do `!s`, ou seja, a legenda do grupo (`!legendafig`) ou o padrão do bot.

### Lote (`!figlote`)

| Comando | O que faz |
|---|---|
| `!figlote` | Por 3 minutos, as próximas 10 fotos ou vídeos (até 30 s) **de quem pediu** viram figurinhas |
| `!figlote neon` | O mesmo, com um efeito em todas |
| `!figlote status` / `parar` | Mostra quantas faltam / encerra |

- Funciona no grupo e no privado, mesmo com a Auto Figurinha desligada.
- Só vale para quem abriu o lote: fotos de outras pessoas não entram.
- Foto com comando na legenda (ex.: `!s`) fica para o comando.
- Ao completar as 10, o bot avisa e fecha o lote. Se o tempo acabar antes, o lote fecha sem aviso.

## Biblioteca de figurinhas (menu figurinhas)

**Nada é guardado sem pedido.** Cada figurinha guardada fica presa ao chat onde foi guardada.

| Comando | O que faz |
|---|---|
| `!guardarfig [COLEÇÃO] [#etiquetas]` | Responda a uma figurinha: guarda na **sua** coleção (só você vê) |
| `!guardarfig grupo [COLEÇÃO] [#etiquetas]` | Guarda na **coleção do grupo** (todos do grupo podem reenviar) |
| `!figbib` | Resumo: espaço usado, favoritos e coleções |
| `!figbib N` | Envia a figurinha número N |
| `!figbib ver [grupo\|pessoal] [COLEÇÃO] [página]` | Lista com números, coleção, etiquetas e usos |
| `!figbib buscar TERMO` | Busca nas etiquetas e nos nomes das coleções |
| `!figbib favoritar N` / `desfavoritar N` / `favoritos` | Seus favoritos |
| `!figbib etiquetar N #tag...` / `mover N COLEÇÃO` | Organizar |
| `!figbib ranking` | As figurinhas mais usadas da coleção do grupo |
| `!figbib pacote COLEÇÃO` | Envia até 10 figurinhas da coleção, assinadas com o nome dela |
| `!figbib aleatoria [grupo\|pessoal]` | Uma figurinha sorteada |
| `!figbib remover N` | Remove |
| `!figbib apagartudo confirmar` | Apaga toda a **sua** coleção neste chat, e seus favoritos |

- **Duplicatas:** a mesma figurinha (mesmo arquivo, identificado pelo SHA-256) não entra duas vezes na mesma coleção. O bot avisa o número da que já existe, e nem baixa de novo.
- **Limites:** cada pessoa tem 60 figurinhas ou 6 MB por chat. O grupo tem 300 figurinhas ou 30 MB. Cada figurinha pode ter até 1 MB.
- **Quem mexe:**
  - na coleção pessoal, só o dono;
  - na coleção do grupo, quem guardou ou um administrador (remover, etiquetar e mover).
- **Privacidade:**
  - a coleção pessoal não aparece para ninguém, nem para os admins;
  - outro grupo nunca vê as figurinhas deste;
  - as listas não mostram quem guardou cada figurinha.
- **Central de ativações:** `!figbibgrupo off` faz só os administradores guardarem na coleção do grupo (padrão: ligado). A coleção pessoal funciona sempre. O liga/desliga aparece no `!menu figurinhas`.

## Estúdio multimídia (menu mídia)

Responda à mídia com o comando. Nos comandos de foto, a palavra `arquivo` envia como documento, sem a compressão do WhatsApp.

| Comando | O que faz |
|---|---|
| `!fotoefeito EFEITO [opção]` | Os mesmos efeitos de imagem do `!figefeito` (neon, contorno, pixel, blur, espelho, zoom, colorir), devolvendo uma foto |
| `!redimensionar 800x600 \| 50% \| 1080 \| quadrado \| story \| post \| capa \| banner \| perfil \| paisagem` | Muda o tamanho. Com medida exata, corta o excesso pelo ponto de interesse; com `inteira`, mantém a foto toda sobre uma cópia desfocada dela |
| `!moldura [simples\|polaroid\|neon] [cor] [legenda]` | Moldura. A polaroid aceita uma legenda embaixo |
| `!capa TÍTULO \| subtítulo` | Capa 1280x720 com título e subtítulo sobre a foto |
| `!avatar [redondo] [cor]` | Foto de perfil 640x640 centrada no ponto de interesse; redonda com aro opcional |
| `!criargif` | Vídeo ou figurinha animada vira GIF do WhatsApp (MP4 em loop, até 10 s, sem som) |
| `!compactar [leve\|media\|alta]` | Diminui o vídeo (até 3 minutos). Se não ficar menor, o bot avisa e não reenvia |
| `!extrairframe [segundo]` | Foto de um momento do vídeo (ex.: `5`, `2.5`, `1:20`) |

- O nome `!frame` também funciona para extrair um quadro; `!thumb` e `!thumbnail`, para a capa.
- A foto é reduzida para no máximo 1600 px antes de editar.
- As fotos saem em JPEG. Se a foto tiver transparência, sai em PNG.

## Banco e arquivos

- **Migração 40** (`040-biblioteca-figurinhas.js`), só aditiva:
  - `sticker_library`, com a figurinha, o hash, a coleção, as etiquetas e os usos, presa ao chat;
  - `sticker_favorites`.
- **Código novo:** `src/media/effects.js` (efeitos e multimídia), `src/stickers/library.js` (biblioteca) e `src/commands/media-studio.js` (comandos de mídia).
  - `!figefeito`, `!figlote`, `!guardarfig` e `!figbib` entraram no `src/commands/sticker-studio.js`, que já existia.
- **Código existente aprimorado, não duplicado:**
  - `renderStickerVideo` (do `!s`) aceita filtros e um degrau inicial de qualidade;
  - `encodeStaticSticker` aceita uma escada de qualidade;
  - a automação de figurinhas ganhou o modo lote.
- **Limite de 500 arquivos:** quatro testes pequenos foram juntados em outros do mesmo tema. Com isso, o total continua em 500 (499 arquivos + manifesto).

## Testes

Estão em `test/sticker-studio.test.js` e usam o sharp e o FFmpeg de verdade:

- cada efeito em foto, recorte, figurinha animada e vídeo;
- a ordem dos filtros do FFmpeg;
- redimensionar, moldura, capa, avatar, GIF, compactação e quadro;
- a biblioteca (duplicatas, isolamento entre grupos e entre pessoas, permissões, limites de quantidade, espaço e tamanho, favoritos, ranking, pacote e apagar tudo);
- os comandos pelo WhatsApp com download simulado;
- o lote (só de quem pediu, limite, privado, expiração).

**Não testado:** nada disso foi testado num WhatsApp real nem no servidor Bronxys. Em especial:

- o tempo de processamento num servidor pequeno;
- as fontes do sistema usadas no texto da capa e da polaroid. Se o servidor não tiver nenhuma fonte instalada, o texto pode não aparecer. É o mesmo caso do `!qc`, que já existia.
