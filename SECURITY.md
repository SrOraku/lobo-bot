# Segurança da instalação

## Correção v1.0.1

Diretórios pessoais anteriormente versionados foram retirados da árvore atual: `.ssh`, `.config`, `.npm`, `.cache`, `.termux`, `.bash_history`, `.gitconfig` e `SpamWa`. Os arquivos locais não são apagados pela retirada do índice. Seus conteúdos não foram inspecionados nesta revisão. A existência de credenciais utilizáveis não foi confirmada; por precaução, credenciais que tenham estado nesses caminhos precisam ser substituídas.

**Esta correção não apaga o histórico Git.** Quem acessa commits antigos ainda pode recuperar arquivos publicados. Tornar o repositório privado ou apagar um arquivo em novo commit não revoga credenciais já copiadas.

## Ações na conta, antes da limpeza do histórico

1. Revogue tokens que tenham estado na configuração do GitHub CLI e gere substitutos apenas quando necessários. Revise tokens pessoais, autorizações de aplicativos e sessões da conta GitHub.
2. Remova chaves SSH expostas das contas GitHub e dos servidores onde estavam autorizadas; gere novas. Não basta mudar a senha da chave privada.
3. Troque outras senhas ou chaves que possam ter aparecido no histórico do terminal ou em configurações publicadas.
4. Ative autenticação de dois fatores e revise o histórico de segurança da conta.

Faça essas ações nas páginas oficiais das respectivas contas. Nunca envie tokens, senhas, chaves privadas ou arquivos de sessão em issues ou no chat.

## Limpeza de histórico — procedimento preparado, não executado

Essa operação reescreve commits e pode afetar todos os colaboradores, branches, tags e instalações com clones antigos. Primeiro coordene uma pausa nos pushes e faça uma cópia privada do repositório, protegida e fora de qualquer pasta publicada. Instale `git-filter-repo` seguindo sua documentação oficial. Em um clone novo destinado somente à limpeza:

```bash
git clone --mirror https://github.com/SrOraku/lobo-bot.git lobo-bot-history-clean.git
cd lobo-bot-history-clean.git
git filter-repo --invert-paths \
  --path .ssh/ --path .config/ --path .npm/ --path .cache/ \
  --path .termux/ --path .bash_history --path .gitconfig --path SpamWa
```

Revise os nomes dos arquivos remanescentes e todas as referências; nomes alternativos e arquivos renomeados também precisam entrar no filtro. Não publique um dump de conteúdo para conferir. O filtro pode remover o remote `origin` como proteção. **O envio forçado do histórico não foi autorizado nem executado nesta revisão**; confirme o impacto antes de publicar branches e tags reescritas. Depois, peça novos clones aos colaboradores e consulte o suporte GitHub sobre referências de pull requests e conteúdo sensível em cache. Clones e forks de terceiros não são eliminados pela reescrita.

## Docker

`.dockerignore` exclui credenciais, Git, sessões, dados, backups e diretórios pessoais do contexto. O contêiner executa como usuário `node` (UID 1000). O Compose lê `.env` em tempo de execução, sem incluí-lo na imagem, conecta Redis pela rede interna e usa `America/Sao_Paulo` para horários locais. Cooldowns baseados em duração não mudam com o fuso.

Os volumes continuam apontando para as pastas existentes, preservando os dados. Antes de iniciar, o administrador do servidor deve garantir que UID 1000 possa escrever em `sessions`, `data`, `storage/alcateia`, `logs`, `plugins` e `updates`. Não use permissões globais `777`. Ajuste propriedade somente dessas pastas da instalação, após backup; não altere a propriedade do sistema inteiro. Imagens e contêineres antigos podem conter arquivos copiados antes desta correção e precisam ser reconstruídos e descartados com cuidado.

## Identidade e atualização

O dono e contato públicos foram mantidos conforme determinação do proprietário do bot. Quem fizer um fork precisa configurar `BOT_OWNER` e revisar `BOT_OWNERS` antes de conectar. Publicar o número de contato não é equivalente a publicar um token; essa configuração concede autoridade na instalação e deve ser compreendida por quem a reutiliza.

O atualizador ainda usa `main`, validando o snapshot e preparando backup antes da troca. Isso não protege contra comprometimento da conta mantenedora. Proteja a conta e as permissões de escrita. Migração para releases assinadas exige definir o processo de publicação e a raiz de confiança; um checksum publicado pela mesma conta, sozinho, não resolve esse risco.

A CI executa testes, sintaxe e diagnóstico em Node 22/24. Verificação de sintaxe não substitui ESLint ou uma auditoria de segurança. A configuração Compose foi validada com o exemplo de ambiente. O build da imagem e a conexão real do WhatsApp não foram executados nesta revisão.

## Auditoria das dependências e exceções aceitas

`npm run security` (executado em toda CI) roda `scripts/check-audit.js`, com o mesmo critério de `npm audit --omit=dev --audit-level=high`: qualquer vulnerabilidade **alta ou crítica** nas dependências de produção reprova. A diferença é que as exceções aceitas ficam no próprio script, documentadas, e são **mostradas em toda execução** — no GitHub Actions também como anotação de aviso —, em vez de silenciadas.

Hoje existem duas exceções:

| Aviso | Pacote | Onde | Versão |
| --- | --- | --- | --- |
| [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) (alta) | `zod` | `node_modules/@imgly/background-removal-node/node_modules/zod` | `3.25.76` |
| [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) (alta) | `parse5` | `node_modules/parse5` | `7.3.0` |

### zod (biblioteca do `!sfundo`)

- **Por que existe:** a biblioteca do `!sfundo` só funciona com o zod 3 (usa `z.function().args()`), e não há zod 3 corrigido para esse aviso. Com o zod 4 a biblioteca nem carrega.
- **Por que o risco é aceito:** nessa biblioteca o zod valida apenas a configuração fixa que o próprio bot passa ao iniciar o recorte, nunca dados enviados por usuários; o esgotamento de memória descrito no aviso depende de validar coleções grandes controladas por um atacante. O restante do projeto continua no zod 4 corrigido.
- **Limites da exceção:** vale só para esse aviso, nesse pacote, nesse caminho e nessa versão. O mesmo aviso em outro lugar (por exemplo, no zod do topo do projeto), outra versão instalada ou qualquer aviso novo no mesmo pacote reprova normalmente. `test/seguranca.test.js` (bloco de security-audit) cobre esses casos e falha se alguém acrescentar outra exceção sem revisar o teste.
- **Quando remover:** assim que `@imgly/background-removal-node` aceitar o zod 4. O script avisa quando a exceção deixa de ser usada.

### parse5 (busca do YouTube)

- **Por que existe:** o `yt-search`, usado na busca do YouTube dos comandos de música e vídeo, depende do `cheerio`, que depende do `parse5` 7. O aviso passou a aparecer no `npm audit` em dezembro de 2026, sem nenhuma mudança nas dependências do bot (a `main` reprovou do mesmo jeito). Só o `parse5` 8.1.1 é corrigido: não existe `parse5` 7 corrigido, o `cheerio` mais novo (1.2.0) exige o `parse5` 7 e o `yt-search` mais novo (2.13.1) usa o `cheerio`. O `npm audit fix` sem `--force` não propõe nenhuma mudança.
- **Por que o risco é aceito:** o defeito é o `parse5` lançar um erro quando o texto traz dois "low surrogates" soltos seguidos (por exemplo U+DC00 U+DC00). No bot, o `parse5` só recebe as páginas do YouTube que o cliente HTTP do `yt-search` (`dasu`) baixa e transforma em texto com os decodificadores `utf8`, `ascii` ou `binary` do Node. Nenhum deles gera surrogate solto (no `utf8`, bytes inválidos viram U+FFFD). Nenhum código do bot chama `cheerio` ou `parse5` direto.
- **Limites da exceção:** vale só para esse aviso, nesse pacote, nesse caminho e nessa versão. Outro `parse5` instalado em outro lugar, outra versão ou um aviso novo reprova normalmente. `test/seguranca.test.js` cobre esses casos. O mesmo arquivo também testa que nenhum código do bot importa `cheerio`/`parse5`, e que uma página com bytes "hostis", partida em dois pedaços, chega ao `cheerio` sem surrogate solto nos três modos do `dasu`. Como controle, confere que o par do aviso derruba mesmo o `parse5` instalado.
- **Por que não trocar a dependência agora:** mudar o `package-lock.json` faria a próxima atualização pelo WhatsApp reinstalar todas as dependências (`npm ci`), que pede muito mais espaço livre (cerca de 768 MiB). É justamente o que falta no servidor hoje. Forçar o `parse5` 8 com `overrides` também mudaria o lockfile, e essa combinação não foi testada com o `cheerio` 1.2.0.
- **Quando remover:** quando o `cheerio` aceitar o `parse5` 8.1.1 ou mais novo, ou quando a busca do YouTube deixar de usar o `cheerio`. O script avisa quando a exceção deixa de ser usada.
