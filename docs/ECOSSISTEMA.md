# Ecossistema integrado — Fases 1 e 2 🌲⚒️🐺

A Fase 2 (encomendas, conquistas, saúde da economia e `!jornada`) está na [seção 10](#10-fase-2--o-que-foi-feito).

A Fase 1 liga sistemas que já existiam e funcionavam isolados: **Floresta Viva**, **genética dos lobos**, **Cidade RP (oficina e profissões)**, **Alcateia Estratégica (batalhas)**, **expedições**, **missões** e **economia WoK coin**. Nada foi recriado: os comandos, itens, ids, saldos, inventários e regras antigas continuam iguais. O que mudou foi o caminho entre eles.

```
Floresta Viva (!cacar !plantar !patrulhar !avistar)
   │  materiais naturais (couro, fibra, resina, prisma, galhada)
   ▼
Armazém da floresta (por jogador e por chat)
   │  chega sozinho na próxima ação da cidade (!rp, !oficina, !usar, !mercado…)
   ▼
Mochila RP ──► Oficina (!oficina) ──► itens de batalha (couraça, garras, unguento, totem)
   │                │                        │
   │                │                        ▼
   │                │               Alcateia: bônus de ataque/defesa, cura, ritual → batalhas e guerra
   │                ▼
   │        suprimentos de expedição (lampião, tala, ração) → Faróis da Matilha
   ▼
Mercado da Matilha (!mercado) ⇄ outros jogadores, em WoK coin, com taxa queimada
   │  encomendas (Fase 2): quem precisa pede, quem fabrica entrega; profissão afim ganha reputação
   ▼
Missões: floresta (diária), oficina (semanal) e expedição (semanal), dentro dos mesmos tetos de sempre
```

## 1. Auditoria — o que foi encontrado

Levantamento feito lendo o código e o inventário de comandos (`node scripts/audit-commands.js`: 259 comandos em 19 categorias depois desta fase; eram 258).

| Achado | Onde | Situação |
|---|---|---|
| **Teto de missões dependia da ordem do resgate.** O resgate recusava a missão inteira se ela passasse do teto do período. Com missões de valores diferentes, quem resgatava na ordem "errada" ficava abaixo do teto e nunca conseguia completá-lo. | `src/missions/service.js` | **Corrigido.** Agora paga só o que falta até o teto. O total máximo é o mesmo de antes: 95 WoK coin e 55 XP por dia, 410 WoK coin e 240 XP por semana, em qualquer ordem. A resposta avisa quando o pagamento foi limitado. |
| A Floresta Viva só pagava moedas, XP e karma. Nada do que acontecia nela servia a outro sistema. | `src/forest/*` | **Integrado** (materiais naturais, seção 2). |
| As marcas raras dos lobos (lunar, heterocromia, estrela) eram só visuais. | `src/lineage/genetics.js` | **Integrado** (habilidades passivas, seção 3). |
| `expedition_complete` estava na lista de eventos de missão, mas nada o registrava. A oficina também não contava para nada. | `src/missions/catalog.js`, addon | **Integrado** (missões, seção 6). |
| Entre jogadores só existia transferência de moedas; itens não circulavam. | addon RP | **Novo mercado** sobre o inventário RP que já existia (seção 5). |

O que **não** foi alterado nesta fase está no roteiro (seção 10), com a indicação de que ainda é plano.

## 2. Materiais da Floresta Viva

Cada ação da floresta pode render um material. A chance vem do estado real da floresta **antes** da ação e da estação. Explorar demais esvazia a própria fonte: caçar derruba as presas, e com presas abaixo de 15% a caça não rende couro.

| Ação | Material | Chance base (multiplicada pelo crescimento da estação) |
|---|---|---|
| `!cacar` | 🟫 Couro curtido | 35% + 50% × presas (nenhuma com presas < 15%) |
| `!plantar` | 🌾 Fibra de salgueiro | 50% + 40% × vegetação |
| `!plantar` | 🟠 Resina de âmbar | 20% + 30% × vegetação |
| `!patrulhar` | 🔷 Prisma de neblina | 15% + 70% × caçadores (patrulhar quando a floresta mais precisa rende mais) |
| `!avistar` | 🦌 Galhada do Cervo Branco | sempre, só para quem avista a lenda |

* Chance máxima de 95%: nada é garantido.
* **Teto diário:** 10 materiais por jogador, por dia e por chat. A galhada não entra no teto (já é única por aparição).
* **Armazém:** até 999 de cada material. O que passar do teto ou do armazém simplesmente não é coletado (a ação e o pagamento da floresta valem normalmente).
* `!floresta` mostra o seu armazém. Cada jogador vê só o próprio.
* **Chegada à mochila:** na próxima ação bem-sucedida da cidade (`!rp`, `!oficina`, `!inventario`, `!usar`, `!mercado`, `!expedicao`…), o armazém entra na mochila RP do autor, na **mesma transação** da ação. A resposta ganha a linha "🌲 Chegaram da Floresta Viva…". Se a ação for recusada, nada sai do armazém. Mochila cheia (999): o excedente fica no armazém.

## 3. Genética → habilidades passivas

O lobo companheiro **ativo** (adulto, alimentado e com vínculo, ou seja, com o talento ativo) usa o traço raro na coleta:

| Traço | Habilidade | Efeito na coleta |
|---|---|---|
| 🌙 Marca Lunar | **Faro Lunar** | na Lua Cheia, +1 unidade quando a coleta rende |
| 👁️ Heterocromia | **Olhar Duplo** | segunda chance de achar cada material |
| ⭐ Estrela na testa | **Estrela-Guia** | +15 pontos de chance |

Todos os lobos, genes, marcas e linhagens existentes foram preservados; a habilidade é calculada a partir da marca que o lobo já tinha. O perfil do lobo (`!companheiro`, `!adotar`) mostra a habilidade.

## 4. Oficina e itens de batalha

As receitas antigas (lampião, tala, ração) continuam iguais. Receitas novas:

| Receita | Materiais | Energia (−2 em profissões afins) | Profissões afins | Uso (`!usar ID`) |
|---|---|---|---|---|
| `couraca` | 2 couro + 1 fibra | 6 | Construção, Rural | +20% de defesa da Alcateia por 1h |
| `garras` | 1 couro + 1 prisma | 6 | Segurança, Tecnologia | +20% de ataque da Alcateia por 1h |
| `unguento` | 2 resina + 2 fibra | 5 | Saúde, Rural | recupera até 20 HP da Alcateia |
| `totem` | 1 galhada + 2 resina + 1 prisma | 8 | Artes, Política | Ritual da Matilha por 90 min |

* Couro e galhada **não** são vendidos na loja: vêm da floresta ou do mercado. Os itens de batalha só saem da oficina.
* Couraça e garras valem o mesmo que Pele de Prata e Fúria Lunar da `!lojaalcateia`. Elas **não** substituem nem prolongam um bônus igual ou maior já ativo: o item é recusado e fica guardado.
* Unguento com HP cheio é recusado e fica guardado. O totem segue a regra do Ritual da Matilha (preserva bônus superiores ativos).
* Equilíbrio do unguento: comprando resina e fibra na loja, ele custa 32 WoK coin por 20 HP (1,6 por HP), o mesmo das Ervas da Floresta (40 por 25 HP). Só sai mais barato para quem coletou os materiais trabalhando na floresta.

## 5. Mercado da Matilha (`!mercado`)

| Comando | O que faz |
|---|---|
| `!mercado [ITEM\|página]` | lista os anúncios ativos (do mais barato), com preço de referência e média das vendas recentes |
| `!mercado vender ITEM QTD PREÇO` | anuncia; os itens saem da mochila e ficam em custódia |
| `!mercado comprar ID [QTD]` | compra tudo ou parte do anúncio |
| `!mercado meus` | seus anúncios, inclusive vencidos |
| `!mercado cancelar ID` | devolve os itens à mochila |

* Moeda única: WoK coin. Sem moeda paralela, sem conversão em dinheiro real, sem apostas.
* Negociáveis: materiais, suprimentos de expedição, itens de batalha, comidas, bebidas e remédios RP. Moradias, veículos, equipamentos, acessórios, presentes e alianças ficam fora.
* Preço por unidade entre 50% e 300% do valor de referência do item.
* **Taxa de 5% (mínimo 1) queimada**: sai de circulação, freando a inflação. O comprador paga o total; o vendedor recebe o total menos a taxa.
* Até 5 anúncios por jogador, até 100 unidades por anúncio, até 60 anúncios por chat. Anúncios duram 72h; depois voltam para a mochila no próximo uso do mercado (se a mochila estiver cheia, esperam).
* Não é possível comprar o próprio anúncio. Jogador banido não compra, não vende e não cancela; comprar de um vendedor banido é recusado.
* Cada chat tem o seu mercado. Mensagens repetidas não repetem compra, venda nem cancelamento.
* Não há missão de mercado, de propósito: isso incentivaria vendas falsas entre amigos.

## 6. Missões

Novas missões, que dão mais caminhos para o **mesmo** teto (95/55 por dia e 410/240 por semana, inalterados):

| Id | Período | Objetivo | Recompensa |
|---|---|---|---|
| `d-floresta` | diária | 2 ações na Floresta Viva | 25 WoK coin, 15 XP |
| `s-oficina` | semanal | fabricar 3 itens na oficina | 80 WoK coin, 50 XP |
| `s-expedicao` | semanal | terminar 1 expedição jogando pelo menos um turno (com ou sem vitória) | 90 WoK coin, 50 XP |

Os eventos são gravados na mesma transação da ação; uma ação recusada não conta.

## 7. Economia — por que isto não infla

* **Nenhuma moeda nova entra pela integração.** Materiais não viram moeda diretamente; a ponte floresta → mochila só move itens.
* Tetos de missão iguais aos anteriores; o pagamento parcial até o teto impede ultrapassá-los.
* O teto diário de moedas da floresta (150) continua valendo.
* O mercado só move moedas entre jogadores e **destrói** 5% de cada venda.
* Itens de batalha substituem compras da loja da Alcateia com valor equivalente, e não acumulam além de um bônus igual ou maior já ativo.
* A ecologia limita a exploração: caçar sem parar derruba as presas, reduz o couro e leva a floresta à fome.

Esses números são de projeto e foram verificados por testes automatizados. Ainda não foram medidos com jogadores reais.

## 8. Preservação e migração

* Migração `031-forest-materials` cria apenas duas tabelas novas (`forest_harvest` e `material_stash`). Nenhuma tabela existente é alterada.
* Itens, ids, preços e tipos antigos não mudaram. Compras e inventários antigos continuam válidos.
* O estado do jogo de cada chat só ganha `rp.market` quando alguém usa o mercado. Os dados de passagem da ponte (`universalStash`/`universalDelivered`) nunca são salvos.
* O jogo da Alcateia sem o adaptador SQLite (modo JSON isolado) continua funcionando; nele simplesmente não há armazém da floresta.

## 9. Segurança e privacidade

* Nenhuma permissão nova: nenhum comando novo é administrativo, e nada muda nas permissões existentes.
* O armazém de cada jogador aparece só para ele. Tudo é isolado por chat.
* SQL sempre parametrizado; a baixa do armazém confere as quantidades e desfaz a ação inteira se algo não bater.

## 10. Fase 2 — o que foi feito

### 10.1 Quatro conquistas que nunca destravavam (correção)

A auditoria da Fase 2 achou quatro conquistas que dependiam de contadores que o bot **nunca calculava**. Ninguém conseguia destravá-las. Agora elas leem registros que o bot já guardava:

| Conquista | Condição | De onde vem o dado |
|---|---|---|
| 🩸 Sobrevivente | vencer uma batalha com 1 a 10 lobos vivos | histórico de batalhas do grupo |
| 🛒 Negociante | 10 compras na loja WoK | registro de moedas do grupo (`Compra: …` para a loja) |
| 🗺️ Explorador | 50 missões resgatadas | resgates de missão do grupo |
| 🛡️ Intocável | ativar 5 escudos de batalha | compras de escudo na loja WoK (a compra já ativa o escudo) |

Quem já cumpria a condição antes desta versão destrava na próxima vez que usar um comando no grupo, e recebe a recompensa **uma única vez** (no máximo 570 WoK coin somando as quatro). Cada grupo conta só o que aconteceu nele.

### 10.2 Conquistas do ecossistema

| Conquista | Condição | Recompensa |
|---|---|---|
| 🌲 Guardião da Floresta | somar 30 de karma na Floresta Viva | 100 WoK coin |
| 🦌 Testemunha da Lenda | avistar o Cervo Branco | 100 WoK coin |
| ⚒️ Mestre Artesão | fabricar 10 itens na oficina | 120 WoK coin |
| 🏮 Guardião do Farol | concluir 3 expedições da matilha | 120 WoK coin |

* Os dados de cada conquista só são lidos enquanto ela ainda está bloqueada; conquistas já obtidas não pesam no comando.
* Não há conquista de mercado, de propósito: ela premiaria vendas falsas entre amigos.

### 10.3 Encomendas entre profissões (`!mercado`)

| Comando | O que faz |
|---|---|
| `!mercado pedidos [ITEM]` | quadro de encomendas abertas (quem paga mais aparece primeiro) e as profissões especialistas de cada receita |
| `!mercado pedir ITEM QTD PREÇO` | encomenda; o valor total sai da sua carteira e fica **guardado** até a entrega |
| `!mercado entregar ID [QTD]` | entrega tudo ou parte; você recebe o valor menos a taxa |
| `!mercado cancelar ID` | cancela a sua encomenda e devolve as moedas guardadas |
| `!mercado meus` | seus anúncios e suas encomendas |

* Mesmas regras do mercado: WoK coin, faixa de 50% a 300% do valor de referência e taxa de 5% (mínimo 1) **queimada** na entrega.
* Até 3 encomendas por jogador e 40 por chat. Duram 72h; vencidas, as moedas voltam no próximo uso do mercado.
* Quem entrega um item de receita da oficina sendo de uma profissão afim (por exemplo, Tecnologia ou Construção para o lampião) ganha **+1 de reputação RP**, no máximo **uma vez a cada 12h**. O intervalo impede que pedir e entregar com outro número vire uma fábrica de reputação barata.
* Não é possível atender a própria encomenda. Jogador banido não pede, não entrega e não cancela; entregar para quem está banido é recusado (as moedas voltam quando vencer).
* A mochila de quem pede precisa ter espaço; se lotar depois, a entrega é recusada sem perder nada.
* Mensagens repetidas não repetem encomenda nem entrega. Consultar o quadro não inscreve ninguém no jogo.
* As moedas guardadas não somem nem são criadas: testes conferem que carteiras + custódia = total anterior − taxa queimada.

### 10.4 Saúde da economia (dono)

* **WhatsApp:** `!saudewok [dias]` (de 1 a 30; padrão 7). Só o dono, só em grupo, só números do grupo.
* **Painel web:** aba **Economia** de cada grupo, com os mesmos números.
* Mostra: moedas em circulação, carteiras, média e **mediana**, **concentração** (quanto os 10% maiores saldos têm), **índice de Gini** (carteiras zeradas contam), variação no período, circulação por dia, **fluxos registrados** (criado pelo sistema, retirado pelo sistema, movido entre jogadores, com as principais origens e destinos), mercado (anúncios, encomendas, custódia, negócios recentes e taxa queimada) e emissões do dono.
* **Pontos de atenção** (sinais, não ações automáticas): concentração ≥ 60% com 5 ou mais carteiras; circulação subindo 25% ou mais no período; criação de 500+ moedas com retirada abaixo de 20% disso; emissões do dono no período.
* **Limites honestos:**
  * A série diária começa no primeiro dia em que o bot roda esta versão (um retrato por grupo por dia, tirado na primeira atividade do dia). Antes disso, não há comparação.
  * Os fluxos cobrem só o que o bot registra no histórico de moedas (diária, loja, missões, conquistas, floresta, batalhas clássicas, transferências…). Ganhos e gastos internos da Alcateia e da Cidade RP mudam o saldo sem passar por esse registro; o painel avisa isso.
  * A taxa queimada do mercado é contada a partir desta versão (a da Fase 1 não é reconstruída).
* **Privacidade:** nenhuma carteira é identificada no painel de saúde; só totais e proporções.

### 10.5 Tela `!jornada` (alias `!trilha`)

Uma tela por jogador que junta o ecossistema: karma e trilhas da floresta, materiais no armazém, habilidade do lobo companheiro, profissão e reputação, mochila RP (com os materiais da floresta), receitas que já dá para fabricar, receitas afins à profissão, expedições concluídas, alcateia, anúncios e encomendas, missões do ecossistema e conquistas do ecossistema. No fim, **um próximo passo** (armazém → missão pronta → encomenda que você já pode atender → fabricar → trilhas livres → cidade → profissão → expedição).

* Só lê: abrir a tela não muda saldo, item nem progresso.
* Cada pessoa vê só os próprios dados.
* `!ecossistema` já era um alias de `!floresta`; por isso o "hub" ganhou o nome `!jornada`.

### 10.6 Preservação e migração (Fase 2)

* Migração `032-economy-daily` cria apenas a tabela `economy_daily`. Nenhuma tabela existente é alterada.
* O mercado de cada chat ganha `orders`, `burned` e `experts` no primeiro uso depois da atualização; anúncios, sequência e histórico da Fase 1 continuam iguais.
* Conquistas não mudaram de id, nome nem recompensa; as quatro corrigidas apenas passaram a funcionar.

### 10.7 Segurança e privacidade (Fase 2)

* Um único comando administrativo novo: `!saudewok`, só para o dono, só leitura e só com números agregados.
* `!jornada` e as encomendas não dão permissão nenhuma sobre outras pessoas.
* SQL sempre parametrizado; o histórico do mercado não guarda quem comprou ou vendeu.

## 11. Roteiro — o que ficou para depois, e por quê

Feitos nesta fase: encomendas entre profissões, painel de saúde econômica, conquistas do ecossistema e a tela do ecossistema (`!jornada`).

1. **Alcateias — alianças e territórios ligados à floresta:** não feito. Mexe na guerra semanal de territórios e precisa de regra própria contra alianças de fachada (proteger territórios combinando com outro clã). Fica para a próxima fase, com testes de guerra.
2. **Grim (fantasma) com itens de batalha:** não feito, de propósito. O Grim vive no combate clássico (`!atacar`), separado da Alcateia, onde os itens de batalha valem. Ligar os dois seria uma conexão artificial. Os itens já contam na guerra de territórios da Alcateia.
3. **Floresta — eventos sazonais:** não feito. As estações já mudam a coleta. Eventos com materiais raros temporários mexem na economia; com o painel de saúde, dá para medir o efeito antes de lançar.

## 12. Testes

* `test/ecosystem-integration.test.js`: coleta pura (ecologia, estações, teto de chance), habilidades passivas, armazém com teto diário e isolamento, missão da floresta, ponte até a mochila em uma transação (sem repetição e sem entrega em ação recusada), mochila cheia, oficina com missão, item de batalha na Alcateia, telas da floresta.
* `addons/alcateia/test/ecosystem.test.js`: catálogo e vitrine, receitas, itens de batalha, mercado (custódia, faixa de preço, taxa queimada, cancelamento, vencimento, limites, banidos), expedição concluída, fabricação com missão, mercado sem repetir mensagens.
* `test/phase1-missions.test.js`: teto exato em qualquer ordem de resgate.
* Fase 2, em `test/ecosystem-integration.test.js`: as quatro conquistas corrigidas e as do ecossistema com dados reais, isolamento por grupo e pagamento único; saúde da economia (retrato diário, mediana, concentração, Gini, variação, fluxos por tipo, mercado, emissões, sinais, nenhuma identidade, isolamento por grupo); `!saudewok` só para o dono; `!jornada` com dados reais do jogo, próximo passo, privacidade e sem mudar saldos.
* Fase 2, em `addons/alcateia/test/ecosystem.test.js`: encomendas (custódia, faixa de preço, entrega parcial, taxa queimada, conservação das moedas, reputação de especialista com intervalo de 12h, limites, cancelamento, vencimento, banidos, mochila cheia, mercado da Fase 1 migrado) e encomenda/entrega repetidas pela mesma mensagem.
* Fase 2, em `test/web-economy.test.js`: o painel web traz a saúde de cada grupo sem números completos.

Os testes simulam o banco e o jogo localmente; **não** foram feitos no WhatsApp real nem na hospedagem Bronxys.
