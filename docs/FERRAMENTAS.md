# 🧰 Ferramentas (Fase E) 🐺

Seção 10 do LOBO-BOT Evolution. Os comandos ficam no menu **ferramentas**. Tudo roda no próprio servidor e sem custo, exceto o `!clima`, que usa um serviço gratuito.

| Comando | O que faz |
|---|---|
| `!calcular (2+3)*4` | Calculadora: + − × ÷ ^ %, parênteses, `15% de 230`, `mod`, raiz, abs, arredondar, log, ln, sen/cos/tan (graus), pi, e. Aceita vírgula decimal (`1.234,5`) |
| `!converter 10 km milhas` | Comprimento, massa, temperatura, volume (inclui xícara e colher), tempo, velocidade, área (inclui alqueire) e dados. Moedas continuam no `!moedas` |
| `!qrcode texto ou link` | Gera a imagem do QR code (até 500 caracteres, com acentos) |
| `!equipes 2 Ana, Bia, Caio` | Sorteia equipes com nomes, com marcados ou com o grupo todo (o bot fica de fora). De 2 a 20 equipes |
| `!cronometro` / `parar` | Cronômetro pessoal, separado por pessoa e por grupo |
| `!timer 10m [texto]` | Avisa quando o tempo acabar |
| `!lista compras add pão; leite` | Listas e checklists do grupo: `feito N`, `desfazer N`, `remover N`, `limpar` (tira os feitos), `apagar` (quem criou ou admin). Também `!checklist` |
| `!calendario [mês] [ano]` | Calendário do mês com hoje marcado e as datas comemorativas da Fase B |
| `!clima cidade` | Tempo agora e nos próximos 3 dias |

## Como funciona

- **Calculadora segura:** um interpretador próprio. Nunca executa código (`eval`).
- **Timer:** usa o `!lembrete` que já existe, então não há um segundo agendador. Ele sobrevive a reinícios do bot.
- **Cronômetro:** fica só na memória. Se o bot reiniciar, ele zera, e depois de 24 horas é descartado.
- **Listas:** até 15 por grupo, 50 itens por lista e 200 caracteres por item. Ficam no banco (migração 38, só aditiva).
- **Clima:** dados da [Open-Meteo](https://open-meteo.com/), gratuita e sem chave.
  - O resultado fica guardado 15 minutos por cidade.
  - O limite é de 60 consultas por dia em cada chat.
  - Se o serviço falhar, o bot avisa que não respondeu e não inventa dados.

## O que ficou de fora (e por quê)

- **Ler QR code de uma imagem (`!lerqr`):** precisaria de uma biblioteca nova instalada na hospedagem. Fica para quando der para instalar dependências com segurança.
- **`!traduzir`, `!corrigir`, `!resumir`, `!ocr` e `!pdf`:** dependem de serviços com custo. Ficam para a Fase H, junto com a decisão sobre chave de API e limite de gastos.
