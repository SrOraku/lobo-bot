# Painel web do Lobo Bot — Fases 1 e 2

Painel administrativo aberto no navegador (celular ou computador), só para donos.

- **Fase 1 (somente leitura):** estado do bot e gestão dos próprios acessos.
- **Fase 2 (Grupos e Central de ativações):** além de ler, o dono pode alterar **as ativações de um grupo** — e somente isso. Economia, alcateias, permissões, donos, backups e demais dados continuam fora do alcance do painel.

## O que existe e o que ainda não existe

| Disponível agora | Ainda NÃO existe (aparece como "em breve" no painel) |
| --- | --- |
| Login por link temporário enviado no privado (`!painel`) | Economia (WoK, investimentos) |
| Dashboard: conexão, versão/commit, tempo ligado, grupos registrados, usuários, ativos em 24 h, banco, memória e CPU (gráfico de 30 min), licença | Alcateias, clãs e territórios |
| Atividade recente de ativações, com a origem da mudança (painel ou WhatsApp) | Administração (donos, permissões, backups) |
| Sessões abertas e encerramento individual | Estatísticas de comandos (o bot ainda não guarda essa contagem) |
| Auditoria das ações do painel | |
| **Grupos:** lista com busca (bot ligado/pausado, recursos ligados, ativos em 24 h, última atividade) | |
| **Central de ativações por grupo:** todos os recursos por categoria, ligar/desligar, opções (modo do AntiLink, dias de inatividade), liga/desliga do bot no grupo, histórico do grupo | |

## Central de ativações (Fase 2)

**Mesmas regras do WhatsApp.** O painel não tem regra própria: ele chama o mesmo gerenciador de ativações do `!ativar`/`!desativar` (`src/activations/manager.js`) e o mesmo repositório (`group_activations`). Dependências (desligar `xp` desliga `level`), incompatibilidades, exigência de bot admin e valores válidos das opções são decididos por esse gerenciador. Uma mudança feita no painel vale no WhatsApp na hora, e vice-versa; não existe segundo banco nem cópia da configuração.

**Fluxo em duas etapas, com confirmação.**
1. Você marca o que quer mudar. Nada é aplicado ainda (a barra mostra "N alterações pendentes").
2. **Revisar e aplicar** faz uma *simulação* com o próprio gerenciador, sem gravar nada, e mostra a lista exata: cada recurso (inclusive os desligados/ligados **em cascata**), opções, bot e avisos (por exemplo, modo "remover membro").
3. **Confirmar e aplicar** grava. A confirmação vale **90 segundos**, é de **uso único**, pertence à sessão e ao dono que fez a revisão e é recusada se o grupo mudou depois da revisão (por exemplo, alguém mexeu pelo WhatsApp): nesse caso nada é aplicado e a tela pede para revisar de novo.

**Auditoria.** Cada mudança gera: (a) as linhas normais de `activation_audit` (as mesmas do WhatsApp), com o ator terminando em `#painel` para distinguir a origem; (b) uma linha `panel.group_change` em `security_audit`. Recusas ficam como `panel.group_change_refused`. O histórico do grupo no painel mostra o número mascarado e a origem.

**Só leitura no painel (de propósito).** Os recursos da categoria **LOBO SECURITY** aparecem, mas travados: eles dependem do contexto ao vivo do grupo (permissões atuais e administradores) que o painel não tem. Altere-os pelo WhatsApp (`!ativacoes`). O painel mostra isso em vez de fingir que funciona.

**Isolamento.** O grupo precisa ser um JID `...@g.us` já conhecido pelo bot; um grupo desconhecido é recusado sem criar linha alguma. Cada pedido altera um único grupo (no máximo 20 recursos) e o grupo vem do servidor, nunca do token de confirmação.

**Admin do bot.** O painel consulta o WhatsApp (com limite de tempo e cache de 60 s) para dizer se o bot é administrador do grupo. Se não conseguir saber, mostra "não consegui confirmar" — nunca assume "sim".

## Como o acesso funciona

1. O dono envia `!painel` **no privado** do bot (em grupo o bot recusa e não mostra link).
2. O bot confere se é dono cadastrado e envia duas mensagens: as instruções e, separado, o link.
3. O link vale **5 minutos** e funciona **uma única vez**. Pedir outro link invalida o anterior.
4. O navegador troca o link por uma sessão (cookie `HttpOnly`, `SameSite=Strict`; `Secure` com HTTPS). A sessão cai após **30 min parada** ou **8 h no total**.
5. `!painel sair` encerra todas as sessões e links pendentes. `!painel sessoes` lista. `!painel status` mostra a configuração.

Segurança aplicada (todas com teste automatizado em `test/web-panel*.test.js`): token aleatório de 256 bits guardado só como hash; uso único; expiração; sessão presa ao navegador que entrou; dono conferido de novo a cada requisição (remover o dono derruba o acesso na hora); proteção CSRF (token + cabeçalho `Origin`); verificação de `Host`; limite de tentativas por IP e por sessão; corpo de requisição limitado a 4 KB; cabeçalhos de segurança e CSP sem script/estilo embutido; rotas fixas (nenhum arquivo é lido a partir da URL); erros genéricos sem detalhe interno; auditoria sem token, cookie ou IP completo.

## Configuração (Bronxys / Pterodactyl, sem terminal)

O painel **só liga** se `PANEL_PORT` estiver definido. Sem isso o bot funciona exatamente como antes.

Onde definir: no gerenciador de **Arquivos** do servidor, edite o arquivo `.env` (o mesmo onde ficam `BOT_OWNER` e as chaves) e acrescente:

```
PANEL_PORT=25570
PANEL_PUBLIC_URL=https://painel.seudominio.com
```

| Variável | Obrigatória | O que faz |
| --- | --- | --- |
| `PANEL_PORT` | sim | Porta em que o painel escuta. Precisa ser uma porta que a hospedagem liberou para o seu servidor (aba **Rede / Network** do servidor). |
| `PANEL_PUBLIC_URL` | sim | Endereço que o dono abre no navegador, **sem caminho** (`https://painel.exemplo.com`). Precisa ser `https://`. É dele que o bot monta o link. |
| `PANEL_HOST` | não | Interface de escuta (padrão `0.0.0.0`). Use `127.0.0.1` se houver um proxy na mesma máquina. |
| `PANEL_TRUST_PROXY` | não | `1` só se um proxy reverso seu estiver na frente: passa a confiar em `X-Forwarded-For`/`X-Forwarded-Host`. Nunca use sem proxy. |
| `PANEL_ALLOW_HTTP` | não | `1` permite `http://` **apenas para teste**. O tráfego (inclusive o link) não é criptografado, os prazos ficam menores (link 2 min, sessão ociosa 10 min, máximo 30 min), o painel mostra faixa vermelha e o console avisa. Não use em rede pública. |

Depois de salvar o `.env`, reinicie o servidor pelo painel da Bronxys.

### O que eu NÃO consegui confirmar

- Se a sua hospedagem libera **porta extra** de entrada (precisa aparecer na aba Rede/Network). Se não aparecer, peça ao suporte da Bronxys.
- Como obter **HTTPS**. O bot não encerra TLS sozinho nesta fase: é preciso um proxy ou túnel na frente (por exemplo Cloudflare Tunnel, Caddy ou Nginx) apontando para a porta do painel. Se a Bronxys não oferecer isso, use o modo de teste `PANEL_ALLOW_HTTP=1` só para conhecer o painel.
- Custos: o painel em si não tem custo. Porta extra, domínio ou túnel dependem da hospedagem — confirme com ela.

### Teste de alcance da porta (opcional, antes de configurar o painel)

O bot já tem um endpoint de saúde que só liga quando existe a variável `PORT`. Para saber se a porta chega de fora: defina `PORT=<a porta liberada>` no `.env`, reinicie e abra `http://IP-DO-SERVIDOR:porta/healthz`. Se mostrar `{"status":"ok"}`, a porta funciona. Depois **remova `PORT`** (não use o mesmo número em `PORT` e `PANEL_PORT`: o segundo não conseguiria abrir a porta).

### Como verificar que deu certo

1. No console aparece: `Painel web ouvindo na porta ...` (e, no modo de teste, o aviso de HTTP).
2. Abrir `PANEL_PUBLIC_URL` no navegador mostra a tela **Painel protegido**.
3. No privado do bot, `!painel` entrega o link; abrir leva ao dashboard.
4. `!painel sair` encerra o acesso; recarregar volta à tela protegida.

Se `!painel` responder "PAINEL WEB DESLIGADO", a mensagem lista exatamente o que falta definir.

## Atualização do bot

A versão com o painel tem mais de 500 arquivos gerenciados. O atualizador atual (a partir do commit `43ee925`) aceita até 2000; os anteriores recusavam mais de 500 e simplesmente **não instalam nada** (o bot segue como está). Antes de atualizar, confira com `!atualizar status` que o commit instalado é `43ee925` ou mais novo. A interface do painel fica em arquivos `.txt` dentro de `src/web/ui/` porque o atualizador só instala certas extensões; não renomeie esses arquivos.

## O que o painel nunca faz

Não apaga nem reinicia banco, sessões do WhatsApp, saldos, investimentos, profissões, famílias, clãs, territórios, lobisomens, experiência, inventários, configurações, permissões, donos, histórico, backups, `.env` ou credenciais. Os únicos dados que ele escreve são: (1) as ativações do grupo escolhido, pelo gerenciador oficial (`group_activations`, `activation_audit` e o espelho nas colunas legadas de `groups` que o próprio gerenciador já mantém) e (2) o registro de auditoria dele mesmo (`security_audit`, ações `panel.*`). Não cria banco nem tabela nova. Não exibe senha, token, chave de licença nem número completo de ninguém.

## Limitações conhecidas

- As sessões ficam na memória: reiniciar o bot (inclusive por `!atualizar`) desconecta o painel; é só pedir outro link.
- O texto do link continua no histórico do chat privado até você apagá-lo; ele já não vale depois de usado ou de 5 minutos.
- Só donos. Admins de grupo ainda não têm acesso (decisão padrão desta fase: reduz o risco; pode ser reavaliada).
- A confirmação das mudanças é feita dentro do painel (duas etapas). **Não** há código de confirmação enviado ao WhatsApp.
- Recursos da LOBO SECURITY só mudam pelo WhatsApp.
- Não há "ativar tudo" em massa nem edição de vários grupos de uma vez: um grupo por vez.
- Os testes automatizados usam o gerenciador e o banco reais do bot em memória, e as telas foram conferidas em navegador real com dados fictícios. **Não foi testado com um grupo real do WhatsApp conectado**: a consulta "o bot é admin" depende da conexão ao vivo e só foi exercitada com um simulador.
- Nenhuma auditoria de segurança independente foi feita; os testes são os do projeto.

## Resolução de problemas

| Sintoma | Causa provável |
| --- | --- |
| `!painel` diz "PAINEL WEB DESLIGADO" | `PANEL_PORT` ou `PANEL_PUBLIC_URL` ausentes/inválidos; a mensagem diz qual. |
| Console: `EADDRINUSE` | A porta já está em uso (talvez `PORT` igual a `PANEL_PORT`). O bot continua normalmente, sem painel. |
| Navegador não abre o endereço | Porta não liberada na hospedagem ou proxy/túnel não configurado. |
| "Link não aceito" | Link já usado, expirado (5 min) ou substituído por outro pedido. |
| "Sessão encerrada" | 30 min parada, 8 h de uso, `!painel sair` ou o bot reiniciou. |
| Erro 421 | O endereço aberto não é o de `PANEL_PUBLIC_URL`. |
