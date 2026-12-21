# Acesso pago: ligação com o Painel Lobo Bot

O **Painel Lobo Bot** (no app Muse) gera chaves de acesso, e o bot confere essas chaves sozinho. O bot não acessa o painel e o painel não acessa o bot. Não há endereço, internet entre os dois nem pagamento dentro do bot. A ligação é **um segredo igual dos dois lados**: o painel assina a chave com ele e o bot confere a assinatura com o mesmo valor.

## Os dois painéis continuam

| | Painel Lobo Bot (Muse) | Painel web do bot (`!painel`) |
|---|---|---|
| Onde fica | no app Muse | no servidor do bot |
| Para que serve | gerar as chaves que você vende | administrar grupos, ativações, economia etc. |
| O que vai no `.env` | `LOBO_ACCESS_SECRET` | `PANEL_PORT`, `PANEL_PUBLIC_URL`, `PANEL_ALLOW_HTTP` |
| Guia | este arquivo | [PAINEL-WEB.md](PAINEL-WEB.md) |

Um não depende do outro e os dois podem ficar ligados ao mesmo tempo. O painel web do bot não mudou nada.

## Como funciona

1. A pessoa paga você, fora do bot.
2. No Painel Lobo Bot você gera uma chave de **7, 30 ou 90 dias**, ou **0 = permanente**.
3. Você manda a chave para a pessoa.
4. A pessoa envia `!resgatar LOBO1....` no privado do bot ou num grupo.
5. O bot confere a chave e libera os comandos pelo tempo do plano. **A validade começa no resgate.**
6. A pessoa consulta o plano com `!meuacesso`.

Regras do resgate:

- Cada chave vale para **uma pessoa só**. Se a mesma pessoa resgatar de novo, não ganha dias; outra pessoa é recusada.
- **Renovar** com uma chave nova soma os dias ao que ainda resta. Se o acesso já venceu, conta a partir do novo resgate.
- A chave precisa ser resgatada em até **30 dias** depois de gerada. Depois disso, o bot recusa e mostra até quando valia.
- O acesso é **da pessoa, não do grupo**. Vale em qualquer conversa, mesmo quando o WhatsApp mostra a pessoa pelo LID em vez do número. Também vale com ou sem o nono dígito.

## Onde colar o segredo na hospedagem (Bronxys)

1. No Painel Lobo Bot, copie o **segredo** configurado lá. Ele precisa ter pelo menos 16 caracteres.
2. No painel da Bronxys, abra o seu servidor e vá em **Arquivos**.
3. Abra o arquivo **`.env`** na pasta do bot. É o mesmo arquivo onde ficam o `BOT_OWNER` e as chaves, na mesma pasta do `package.json`. Se ele não existir, crie um arquivo chamado `.env` nessa pasta.
4. Acrescente a linha abaixo com o **mesmo valor** do painel, sem espaços antes ou depois do `=`:

   ```
   LOBO_ACCESS_SECRET=cole-aqui-o-mesmo-segredo-do-painel
   ```

   Se o segredo tiver `#`, espaço ou aspas, coloque o valor entre aspas simples: `LOBO_ACCESS_SECRET='valor'`. Sem as aspas, o `#` corta o resto do valor.
5. Salve o `.env` e **reinicie o servidor** pelo painel da Bronxys.
6. No console, a tela de início mostra a linha **`🔒 Acesso    ✔ ligado`**.

Exemplo de `.env` com os dois painéis (troque pelos seus valores):

```
# Painel web do próprio bot (!painel) — docs/PAINEL-WEB.md
PANEL_PORT=4104
PANEL_PUBLIC_URL=https://seu-endereco.exemplo
PANEL_ALLOW_HTTP=0

# Acesso pago (Painel Lobo Bot no Muse) — MESMO segredo do painel
LOBO_ACCESS_SECRET=cole-aqui-o-mesmo-segredo-do-painel
```

Cuidados:

- **Nunca** mande o segredo em conversa, print ou grupo, e nunca coloque no GitHub. O bot também não mostra o segredo: nem no `!acessos`, nem no console, nem nos registros. O atualizador do bot preserva o `.env` e a pasta `data/`.
- **Trocar o segredo** invalida todas as chaves que ainda não foram resgatadas. Quem já resgatou continua com acesso até vencer.

## Como testar a ligação com o painel

1. Gere uma chave de 7 dias no Painel Lobo Bot.
2. Do **seu número de dono**, no **privado do bot**, envie `!acessos testar LOBO1....` (a chave inteira). O teste **não gasta** a chave.
   - **`✅ LIGAÇÃO OK`**: o segredo do bot é o mesmo do painel.
   - **"A assinatura não confere"**: os segredos estão diferentes. Copie de novo o valor do painel para o `.env`, salve e reinicie.
3. De **outro número** (que não seja dono), envie `!ping`. A resposta deve ser **`🔒 ACESSO NECESSÁRIO`**.
4. Desse mesmo número, envie `!resgatar LOBO1....`. A resposta deve ser **`✅ ACESSO LIBERADO`**. Depois `!meuacesso` mostra até quando vale, e `!ping` funciona.
5. Resgate a mesma chave de novo (**`ℹ️ CHAVE JÁ RESGATADA`**) e de um terceiro número (**`⛔ CHAVE JÁ USADA`**).
6. Do seu número, `!acessos lista` mostra a pessoa com a validade.

Para conferir o estado a qualquer momento, use `!acessos` no privado. Ele mostra se a barreira está ligada, se o segredo está configurado (sem mostrar o valor) e quantas pessoas estão ativas, vencidas e bloqueadas.

## Comandos

| Comando | Quem usa | O que faz |
|---|---|---|
| `!resgatar SUA-CHAVE` | todos | resgata a chave (atalhos: `!resgate`, `!resgatarchave`) |
| `!meuacesso` | todos | mostra plano, validade e situação (atalho: `!meuplano`) |
| `!menu` / `!criador` | todos | sempre liberados, mesmo sem acesso |
| `!acessos` | dono | estado da barreira, do segredo e totais |
| `!acessos lista [página]` | dono | pessoas com acesso (ativas, vencidas, bloqueadas) |
| `!acessos gerar 7` | dono | gera chave no mesmo formato do painel: 7, 30, 90 ou 0 (permanente) |
| `!acessos testar CHAVE` | dono | confere a chave sem gastar (teste da ligação) |
| `!acessos liberar 5543999999999 7` | dono | libera sem chave: 1 a 3650 dias, ou 0/permanente; soma ao que resta |
| `!acessos bloquear 5543999999999` | dono | bloqueia na hora, mesmo com acesso ativo |
| `!acessos desbloquear 5543999999999` | dono | desfaz o bloqueio; o tempo restante volta |
| `!acessos remover 5543999999999` | dono | tira o acesso (um bloqueio continua) |

O `!acessos` só funciona no **privado** do bot, porque a lista e as chaves têm dados de clientes. No grupo, ele avisa e apaga a mensagem se ela tiver uma chave. O número vai com DDI e DDD, só dígitos. Antes de liberar ou bloquear, o bot confere o número no WhatsApp.

## Quando a barreira liga

| `LOBO_ACCESS_SECRET` | `LOBO_ACCESS_REQUIRED` | Resultado |
|---|---|---|
| vazio ou ausente | (não definido) | **desligada**: tudo funciona como antes |
| menos de 16 caracteres | (não definido) | **desligada**; o console mostra `⚠ segredo curto: desligado` |
| válido (16 ou mais) | (não definido) | **ligada** |
| qualquer valor | `0` | **desligada**, mesmo com segredo |
| vazio ou curto | `1` | **ligada**: só passam dono, ajuda, contato, resgate e quem já tem acesso salvo; novos resgates ficam indisponíveis até o segredo ser configurado |
| válido | `1` | **ligada** |

Com a barreira ligada:

- **Sem acesso ativo**, o comando não roda e a pessoa recebe um aviso com `!resgatar SUA-CHAVE`, `!meuacesso` e `!criador`. O aviso aparece no máximo uma vez a cada 3 minutos por pessoa e conversa, e até 6 por minuto num grupo.
- **Sempre passam:** os donos do bot (`BOT_OWNER`, `BOT_OWNERS`, os cadastrados no `!donos` e o criador), `!menu` (também `!ajuda` e `!help`) e os menus de categoria, `!criador`, `!resgatar` e `!meuacesso`.
- **Ligar e desligar o bot no grupo** (`!boton`, `!botoff`, `!ativacoes bot on/off`) segue as permissões de sempre.
- **Admins do grupo e admins do bot** também precisam de acesso. Só os donos passam sem chave.
- A barreira vale para **comandos**, inclusive comandos de plugins. A **moderação automática** (antilink, antiflood, lista negra, anti-raid etc.) continua para todos. Os outros recursos automáticos que o grupo ligou também continuam como estão, como download automático de links, respostas automáticas e XP.

## Segurança e privacidade

- Ordem da conferência da chave: formato → assinatura (comparação em tempo constante) → conteúdo → data de geração (até 5 minutos no futuro) → prazo de resgate.
- Depois de 5 chaves recusadas em 10 minutos, a mesma pessoa espera antes de tentar de novo.
- O arquivo **`data/access-paid.json`** guarda, por pessoa, o número ou LID, a validade, o último plano e o bloqueio, além dos códigos (`id`) das chaves já resgatadas. **A chave inteira nunca é salva.** O arquivo só pode ser lido pelo próprio servidor (permissão 600). A gravação é segura: grava num temporário, troca de uma vez e guarda uma cópia `.bak`. Se o arquivo estragar, o bot usa a cópia e guarda o arquivo estragado ao lado.
- **Não apague esse arquivo.** Apagar remove todos os acessos, e chaves já resgatadas que ainda estejam no prazo de 30 dias poderiam ser usadas de novo.
- Num grupo, o `!resgatar` responde sem citar a mensagem, para não repetir a chave, e tenta apagar a mensagem com a chave. Apagar só funciona se o bot for admin do grupo. O bot recomenda resgatar no privado.
- Nos registros do bot aparece só um pedaço mascarado do código da chave, nunca a chave.

## Limites conhecidos

- O **bloqueio não pausa** a validade: o tempo continua correndo.
- **Remover** não devolve a chave: ela continua gasta.
- Os donos do bot não podem ser bloqueados.
- Se o **Anti-PV** estiver nos modos 2 ou 3 (`!antipv status`), o privado fica fechado para quem não está na lista. Nesse caso, a pessoa resgata num grupo, ou você libera o número com `!antipv liberar NUMERO`.
- O painel pode gerar chaves de 0 a 3650 dias e o bot aceita todas. O `!acessos gerar` oferece só 7, 30, 90 ou 0.
- As datas aparecem no horário de Brasília.
- Testes: `test/acesso-pago.test.js` usa o código real com um WhatsApp simulado e o relógio controlado. Cobre geração (algoritmo idêntico ao exemplo do painel), resgate, novo resgate, outra pessoa com a mesma chave, chave vencida para resgate, acesso vencido, renovação, bloqueio e desbloqueio, remoção, LID e telefone, nono dígito, arquivo com defeito e a barreira dentro do registro real de comandos. **Nada disso foi testado no WhatsApp real nem no servidor Bronxys.** Faça o teste da seção acima depois de configurar.
