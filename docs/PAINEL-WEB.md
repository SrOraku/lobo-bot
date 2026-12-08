# Painel web do Lobo Bot — Fase 1

Painel administrativo aberto no navegador (celular ou computador), só para donos. A **Fase 1 é somente leitura**: mostra o estado do bot e gerencia os próprios acessos. Nenhuma configuração, economia, grupo ou permissão do bot é alterada por ele.

## O que existe e o que ainda não existe

| Disponível na Fase 1 | Ainda NÃO existe (aparece como "em breve" no painel) |
| --- | --- |
| Login por link temporário enviado no privado (`!painel`) | Gerenciar grupos |
| Dashboard: conexão, versão/commit, tempo ligado, grupos registrados, usuários, ativos em 24 h, banco, memória e CPU (gráfico de 30 min), licença | Central de ativações |
| Atividade recente de ativações (lida do registro que o bot já mantém) | Economia (WoK, investimentos) |
| Sessões abertas e encerramento individual | Alcateias, clãs e territórios |
| Auditoria das ações do painel | Administração (donos, permissões, backups) |
| | Estatísticas de comandos (o bot ainda não guarda essa contagem) |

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

Não apaga nem reinicia banco, sessões do WhatsApp, saldos, investimentos, profissões, famílias, clãs, territórios, lobisomens, experiência, inventários, configurações, permissões, donos, histórico, backups, `.env` ou credenciais. O único dado que ele escreve é o registro de auditoria dele mesmo (`security_audit`, ações `panel.*`). Não cria banco nem tabela nova. Não exibe senha, token, chave de licença nem número completo de ninguém.

## Limitações conhecidas da Fase 1

- As sessões ficam na memória: reiniciar o bot (inclusive por `!atualizar`) desconecta o painel; é só pedir outro link.
- O texto do link continua no histórico do chat privado até você apagá-lo; ele já não vale depois de usado ou de 5 minutos.
- Só donos. Admins de grupo ainda não têm acesso.
- Sem confirmação extra por código no WhatsApp: desnecessária enquanto o painel é só leitura; será proposta antes de qualquer operação sensível.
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
