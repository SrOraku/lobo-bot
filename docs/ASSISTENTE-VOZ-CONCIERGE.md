# 🤖 Assistente, voz e concierge com ações (Fase H)

A Fase H aprimora o que já existia, sem criar um sistema paralelo:

- o `!pergunta` (Groq ou API Bronxys) e o `!transcrever` da API Bronxys;
- o `!efeito` local;
- o concierge do Lobo Vivo.

Tudo que depende de API mostra "indisponível" quando a chave não está configurada. Nada é simulado.

## 1. Áudio local (`!efeito`)

Responda a um áudio:

| Comando | O que faz |
|---|---|
| `!efeito rapido` | 1,5× mais rápido |
| `!efeito velocidade 1.25` | qualquer velocidade de 0,5× a 2× (aceita `1,25` ou `1.25x`) |
| `!efeito limpar` | limpeza de ruído: corta graves e agudos fora da voz e reduz o chiado (filtro `afftdn` do FFmpeg) |
| `!efeito estourado`, `esquilo`, `grave`, `lento` | continuam iguais |

- Roda no FFmpeg do próprio bot. Não usa API e não tem custo.
- Só aceita filtros fixos: nada que a pessoa digita vai direto para o FFmpeg.
- **Medição no teste:**
  - Num trecho só de chiado branco, o volume médio caiu de cerca de −31 dB para −46 dB.
  - Funciona bem com chiado constante.
  - Não remove vento forte, música ou conversa de fundo.

## 2. Voz do Lobo (`!falar`, `!voz`, `!setvoz`)

- `!falar Bom dia, alcateia!` manda um áudio de voz. Também funciona respondendo a uma mensagem com `!falar`. O limite é de 300 caracteres.
- `!voz` mostra se o motor de voz está disponível, a voz do chat e as opções.
- `!setvoz feminina` troca a voz do chat (só admins; no privado, só o dono). As vozes são: padrão, masculina, feminina, grave, aguda, robô e sussurro.

**Motor de voz:** é o espeak-ng, um programa livre que roda no próprio servidor, sem API e sem custo.

- O bot procura o `espeak-ng` (ou `espeak`) no servidor.
- Se não encontrar, responde **"Voz indisponível"**. Não existe voz falsa nem gravação pronta.
- Em hospedagens como a Bronxys (Pterodactyl), o espeak-ng normalmente **não vem instalado**. Instalar depende de a hospedagem permitir; muitas não permitem.
- A voz é robótica, típica do espeak-ng. Vozes naturais exigiriam um serviço pago, que não foi escolhido.

## 3. IA (`!pergunta` e atalhos)

| Comando | O que faz |
|---|---|
| `!pergunta texto` | pergunta à IA, no seu modo atual |
| `!pergunta professor: texto` | usa um modo só nesta pergunta (os dois-pontos evitam confundir com o texto) |
| `!modoia [modo]` | lista ou escolhe o seu modo neste chat |
| `!resumir`, `!traduzir`, `!corrigir` | atalhos para os modos resumo, tradutor e corretor; aceitam texto ou a mensagem respondida |
| `!contextoia on/off` | liga ou desliga o contexto curto (só seu) |
| `!limparcontexto` | apaga o contexto guardado |
| `!limiteia` | uso de hoje e limites de IA e voz |
| `!transcrever resumo` / `!transcrever traduzir` | transcreve o áudio respondido e resume ou traduz pela IA. A transcrição usa o mesmo serviço do `!transcrever`: AssemblyAI, se o dono configurou essa chave, senão a API Bronxys |

Os modos são: geral, professor, programador, resumo, tradutor, corretor, criativo e curto.

O `!transcrever` sem opção continua exatamente como antes.

**Quem responde:**

- **Groq**, se houver `GROQ_API_KEY` no `.env`. Crie a chave em https://console.groq.com/keys, coloque no `.env` e reinicie o bot.
- **API Bronxys**, se não houver chave da Groq ou se a Groq falhar (limite do dia, chave recusada, demora). A mesma pergunta vai para ela, sem gastar outro uso do limite.
- O fim de cada resposta diz quem respondeu. O `!limiteia` mostra a ordem.
- O modelo padrão é `openai/gpt-oss-120b`. Para trocar, use `GROQ_MODEL` no `.env`.
- O plano gratuito da Groq tem limite por dia **para o bot inteiro**, somando todos os grupos. O limite por chat, abaixo, continua valendo.
- Vão para o serviço que responde: a pergunta, a mensagem respondida e, se estiverem ligados, o contexto, as lembranças, a persona e a base do grupo. O bot não envia o número de quem perguntou.
- A chave só fica no `.env`. Não existe comando para enviá-la pelo WhatsApp, e ela é apagada dos registros.

**Limite diário (custo):**

- O padrão é 30 usos de IA e 40 de voz por chat, por dia. Zera à meia-noite (horário de Brasília).
- Admins do grupo mudam: `!limiteia 50` ou `!limiteia voz 20`. Com `0`, desliga. O máximo é 500.
- No privado, só o dono do bot muda o limite.
- O uso é reservado antes de chamar a API. Volta só quando a API nem chegou a ser chamada (chave ausente ou mídia errada).

**Contexto curto:**

- É opcional, de cada pessoa e de cada chat.
- Guarda as 3 últimas perguntas e respostas, cortadas em 280 caracteres, por até 30 minutos.
- Fica só na memória: some quando o bot reinicia e nunca vai para o banco.

**Honestidade da resposta:**

- Cada resposta termina avisando que foi gerada por IA, que pode errar e que não pesquisa na web nem cita fontes.
- A API não devolve fontes, então o bot não inventa nenhuma.
- A chave da API é apagada de qualquer texto antes de enviar.

**Sem nenhuma chave:** aparece "IA indisponível". O dono coloca a `GROQ_API_KEY` no `.env` ou usa `!apibronxys` no privado.

## 4. Concierge com ações (`lobo, …` + `!confirmar`)

Com o Lobo Vivo ligado, um admin pode pedir em linguagem natural: "lobo, fecha o grupo". Também funciona com `!conversar fecha o grupo`.

1. O Lobo entende o pedido e **propõe**: "Confirma? Vou fechar o grupo com !fechargrupo".
2. **Quem pediu** confirma com `!confirmar` em até 60 segundos. Para desistir, use `!cancelar`.
3. O comando roda pelo mesmo caminho de quando é digitado, com as mesmas checagens: permissão, central de ativações e LOBO SECURITY. O que você não pode fazer digitando, também não pode pedindo ao Lobo.

**Ações aceitas** (todas reversíveis e sem alvo pessoal):

- abrir e fechar o grupo;
- ligar e desligar o AntiLink, o AntiFlood e o AntiSpam;
- pausar e retomar as automações;
- ligar e desligar o modo de emergência.

**Nunca vira ação:**

- banir, remover, advertir, promover ou rebaixar alguém: punição continua sendo decisão humana, pelo comando direto;
- frases com negação ("não fecha o grupo");
- perguntas de como fazer ("como fecho o grupo?"): essas continuam mostrando o comando certo;
- duas ações na mesma frase (o Lobo pede uma por vez);
- pedidos com horário ("fecha às 22h", "amanhã"): o Lobo indica o `!agendargrupo`.

**Outras regras:**

- Quem não é admin recebe "só administradores podem pedir ações ao Lobo", e nada fica pendente.
- O pedido pendente fica só na memória, vale uma vez e expira em 60 s.

## 5. Banco e privacidade

A migração 41 é só aditiva. Ela guarda:

- limites e voz por chat (`assistant_groups`);
- contagem de uso por dia (`assistant_usage`), sem nenhum texto;
- o modo de IA de cada pessoa (`assistant_prefs`).

Perguntas, respostas, textos falados e o contexto **não** vão para o banco.

## 6. O que foi testado e o que não foi

**Testado** em `test/assistente-concierge.test.js` (19 testes):

- **FFmpeg real:**
  - a velocidade 2× deixa um áudio de 2 s com cerca de 1 s;
  - a velocidade 0,5× deixa com cerca de 4 s;
  - a limpeza tira pelo menos 10 dB do chiado.
- **espeak-ng real:** as 7 vozes geram áudio Opus válido, e a pasta temporária é apagada. O teste é pulado se o motor não estiver instalado, como no CI do GitHub.
- **Limites:** reserva, desligar com 0, devolução, virada do dia em Brasília e isolamento entre chats.
- **Contexto:** desligado por padrão, de cada pessoa, 3 trocas, 30 minutos, apagar.
- **IA:**
  - sem chave aparece "indisponível";
  - modos, mensagem respondida e chave protegida;
  - acima do limite, a API não é chamada.
  - Groq: pedido enviado, erros sem vazar a chave e troca para a API Bronxys.
  - As APIs foram **simuladas**.
- **Concierge:**
  - frases aceitas e recusadas;
  - só admin recebe a proposta;
  - outra pessoa não confirma, e confirmar duas vezes não repete;
  - cancelar e expirar.
- **Registro de comandos real:** o comando confirmado pula só o anti-flood de 1,5 s; permissão e ativação continuam valendo.

**Não testado:**

- WhatsApp real e servidor Bronxys real.
- A Groq real, com chave de verdade.
- A resposta real da API Bronxys de IA: o formato exato não está documentado, e o bot procura o texto nos campos comuns do JSON.
- O espeak-ng na hospedagem, onde ele provavelmente não está instalado.
