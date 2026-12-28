# Licença do bot (Painel Lobo Bot)

Você aluga o bot. Quem aluga cadastra o próprio número como dono (`BOT_OWNER`) e coloca **uma chave, uma vez**. A partir daí o bot funciona **para todo mundo**, em todos os grupos e no privado, até a licença vencer. Membros e admins nunca precisam de chave e nunca veem aviso sobre ela.

Exemplo: João alugou o bot e é o `BOT_OWNER`. João manda `!resgatar CHAVE`. Maria, membro de qualquer grupo com o bot, manda `!menu` ou `!play` e funciona direto.

O bot não acessa o painel e o painel não acessa o bot: não há internet entre os dois nem pagamento dentro do bot. O painel **assina** a chave com uma chave privada, que fica só com você. O bot confere a assinatura com a chave **pública**, que fica no código do bot. O bot nunca gera chaves.

## Situação desta versão (transição)

A chave pública ainda está **vazia** no código (`PUBLIC_KEY` em `src/licensing/paid-access.js`). Enquanto ela estiver vazia, **a trava fica desligada** e o bot funciona normalmente para todos, como antes. A atualização não para ninguém.

Quando a chave pública for colocada no código (numa atualização), a trava liga: **todo bot sem licença ativa para**, até o dono resgatar uma chave. Gere e entregue as chaves dos clientes **antes** de publicar essa atualização.

Nenhuma opção do `.env` liga ou desliga a trava. `LOBO_ACCESS_SECRET` e `LOBO_ACCESS_REQUIRED`, do formato antigo, não têm mais efeito (o console avisa se ainda estiverem no `.env`; pode apagar as linhas).

## Os dois painéis continuam

| | Painel Lobo Bot (Muse) | Painel web do bot (`!painel`) |
|---|---|---|
| Onde fica | no app Muse | no servidor do bot |
| Para que serve | gerar as chaves das licenças | administrar grupos, ativações, economia etc. |
| O que vai no bot | só a chave **pública**, no código | `PANEL_PORT`, `PANEL_PUBLIC_URL`, `PANEL_ALLOW_HTTP` no `.env` |
| Guia | este arquivo | [PAINEL-WEB.md](PAINEL-WEB.md) |

Sem licença ativa, as **ações** do painel web (alterar grupos, respostas, avisos, economia, donos etc.) também param: o painel responde que o bot está sem licença. As telas de consulta continuam abrindo.

## Como funciona

1. O cliente paga você, fora do bot.
2. No Painel Lobo Bot você gera uma chave para o **número do dono** do bot do cliente (o `BOT_OWNER` dele), com **7, 30 ou 90 dias**, ou **0 = permanente**.
3. Você manda a chave para o cliente.
4. O dono manda `!resgatar LOBO2....` no **privado do bot** (também funciona num grupo, mas o privado é mais seguro).
5. O bot libera **na hora, para todos**, sem reiniciar.
6. O dono consulta plano e validade com `!meuacesso`, no privado.

Regras:

- **Só o `BOT_OWNER` ou o criador** resgatam. Se outra pessoa mandar `!resgatar`, o bot não responde e a chave **não é gasta**. Donos extras (`!donos`, `BOT_OWNERS`) contam como membros para a licença.
- A chave precisa ser **do número do dono**: o campo `own` tem que ser o `BOT_OWNER` (com ou sem o nono dígito). Chave de outro número é recusada sem ser gasta.
- **O prazo conta da geração da chave**, não do resgate.
- **Renovar:** uma chave nova soma os dias ao que ainda falta. Se a licença já tinha vencido, a chave nova conta a partir da geração dela. A mesma chave (mesmo `id`) nunca soma duas vezes. Uma chave antiga cujo prazo já passou não acrescenta tempo e é recusada.
- **Permanente** (`days: 0`): não vence; chaves novas depois dela não são usadas.
- **Trocar o `BOT_OWNER` exige chave nova**: as chaves do número anterior não valem para o novo.
- O dono é reconhecido pelo telefone ou pelo LID (quando o WhatsApp mostra o LID em vez do número), com ou sem o nono dígito.

## Sem licença ativa

O bot fica **parado e calado para todos**: comandos, proteções e automações das mensagens, eventos de grupo (boas-vindas, despedidas, avisos), mensagens agendadas e lembretes, rotinas e contagens regressivas, aniversários, abrir/fechar grupo por horário, metas do grupo, eventos, arena, salas coletivas, Gartic, incursões de Vladren, guerra das Alcateias, o aviso de reinício e as ações do painel web.

Nesse estado, o bot só responde ao **`BOT_OWNER`** ou ao **criador**, e só quando um deles manda um **comando**: a resposta é o pedido `🔒 LICENÇA NECESSÁRIA` com `!resgatar SUA-CHAVE` (no máximo um pedido a cada 20 segundos por conversa). `!meuacesso` também funciona para eles.

Com o bot parado, nenhum lembrete sai. Um lembrete de uma vez só espera a licença voltar por até 24 horas e então sai marcado como atrasado (igual a quando o bot fica fora do ar); passado esse prazo, ele é dado como perdido. Mensagens que se repetem (todo dia, toda semana) pulam as vezes em que o bot estava parado.

## Avisos de vencimento

- Faltando **3 dias** e **1 dia**, o console mostra um aviso (uma vez cada).
- O dono recebe `⏳ LICENÇA PERTO DO FIM` **depois de um comando dele no privado** (uma vez por aviso, mesmo depois de reiniciar). O bot **nunca** inicia conversa e nunca avisa em grupo.
- Quando vence, o console mostra `LICENÇA VENCIDA` e o bot para para todos.

## Comandos

| Comando | Quem usa | O que faz |
|---|---|---|
| `!resgatar SUA-CHAVE` | `BOT_OWNER` ou criador | ativa ou renova a licença (atalhos: `!resgate`, `!resgatarchave`) |
| `!meuacesso` | `BOT_OWNER` ou criador | plano, validade, número do dono e quantas chaves foram usadas (atalho: `!meuplano`); no grupo, só indica o privado |

De qualquer outra pessoa, os dois comandos ficam sem resposta. O comando antigo `!acessos` (com `gerar`, `lista` etc.) não existe mais. Não confunda com `!missoes resgatar ID`, das missões, que continua igual.

## Formato da chave (para o Painel Lobo Bot)

```
LOBO2.<payload>.<assinatura>
```

Tudo em **base64url sem padding** (sem `=`).

- `payload` = JSON `{"v":2,"id":"único","own":"número do dono","days":30,"iat":segundos}`
  - `v`: sempre `2`
  - `id`: único por chave, de 6 a 64 caracteres entre `A-Z`, `a-z`, `0-9`, `_` e `-`
  - `own`: número do dono com DDI e DDD, só dígitos (por exemplo `5511999999999`)
  - `days`: `7`, `30`, `90` ou `0` (permanente)
  - `iat`: momento da geração, em segundos (Unix). O bot aceita até 5 minutos no futuro, por diferença de relógio.
- `assinatura` = **Ed25519** do texto `LOBO2.` + `payload` (os dois primeiros trechos da chave, exatamente como aparecem nela).

Exemplo em Node.js, **do lado do painel** (a chave privada nunca vai para o bot nem para o GitHub):

```js
const crypto = require('node:crypto');
// Uma vez só: gerar o par. A privada fica guardada no painel; a pública vai para o código do bot.
// const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
// publicKey.export({ type: 'spki', format: 'pem' })  → chave pública (pode ser publicada)
// privateKey.export({ type: 'pkcs8', format: 'pem' }) → chave privada (segredo do painel)

function gerarChave(privateKeyPem, numeroDoDono, dias) {
  const payload = { v: 2, id: crypto.randomBytes(12).toString('base64url'), own: numeroDoDono, days: dias, iat: Math.floor(Date.now() / 1000) };
  const trecho = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const assinatura = crypto.sign(null, Buffer.from('LOBO2.' + trecho), crypto.createPrivateKey(privateKeyPem)).toString('base64url');
  return `LOBO2.${trecho}.${assinatura}`;
}
```

A chave pública que vai no bot pode estar em PEM (`-----BEGIN PUBLIC KEY-----`), nos 32 bytes da chave em base64, base64url ou hex, na SPKI em base64 ou num JWK. Com dois painéis gerando chaves, coloque uma lista em `PUBLIC_KEY` (`['pública de um', 'pública do outro']`): o bot aceita a assinatura de qualquer um deles. Uma chave pública com defeito deixa o bot **parado** (por segurança) e o console mostra o erro.

## Onde a licença fica guardada

- **`data/licenca.json`**: as chaves resgatadas (assinadas) e quais avisos o dono já recebeu. A assinatura de cada chave é **conferida a cada início**.
- Gravação segura: grava num temporário, troca de uma vez, guarda uma cópia `.bak` e só o próprio servidor lê o arquivo (permissão 600). Se o arquivo estragar, o bot usa a cópia e guarda o estragado ao lado (`.corrupt-...`).
- **Apagar ou editar o arquivo nunca dá mais tempo**: uma chave editada perde a assinatura e é ignorada; repetida, conta uma vez; a data do resgate não entra na conta. Apagar faz o bot parar até o dono resgatar de novo, e resgatar as mesmas chaves dá exatamente o mesmo prazo. Guarde as chaves que você enviou.
- O atualizador do bot preserva a pasta `data/` e o `.env`. A chave inteira nunca aparece no console nem nos registros.
- O arquivo antigo `data/access-paid.json` não é mais lido nem apagado.

## Como testar depois de colocar a chave pública

1. Sem chave resgatada, de um número que **não** é o dono, mande `!ping` num grupo e no privado: o bot **não responde nada**.
2. Do número do dono, mande `!ping`: chega `🔒 LICENÇA NECESSÁRIA`.
3. Do número do dono, no privado do bot, mande `!resgatar LOBO2....`: chega `✅ BOT LIBERADO` com o plano e a validade.
4. Do outro número, `!ping` no grupo e no privado: agora funciona, sem aviso nenhum sobre licença.
5. Do dono, `!meuacesso` no privado mostra a validade. Resgatar a mesma chave de novo mostra `ℹ️ CHAVE JÁ RESGATADA`.

## Limites conhecidos

- A conferência é feita no próprio servidor, sem internet. Quem controla os arquivos do servidor pode alterar o código do bot ou o relógio do servidor; isso nenhuma licença offline impede.
- O bot depende do relógio do servidor: relógio errado muda quando a licença vence.
- Um mesmo bot guarda no máximo 200 chaves.
- As datas aparecem no horário de Brasília.
- Testes: `test/acesso-pago.test.js` usa o código real com um WhatsApp simulado, o relógio controlado e um par de chaves Ed25519 de teste. Cobre a trava desligada, o bot parado (membro sem resposta, dono com o pedido), o resgate pelo dono com membro e admin usando em dois grupos e no privado, tentativa de membro, chave de outro número, falsa, repetida, vencida, renovação, permanente, reinício, arquivo apagado, editado ou com defeito, dono pelo LID e sem o nono dígito, troca do `BOT_OWNER` e os avisos de vencimento. Os testes de cada automação conferem que nada é enviado sem licença. **Nada disso foi testado no WhatsApp real nem no servidor Bronxys.**
