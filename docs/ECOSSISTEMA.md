# Ecossistema integrado — Fases 1, 2 e 3 🌲⚒️🐺

A Fase 2 (encomendas, conquistas, saúde da economia e `!jornada`) está na [seção 10](#10-fase-2--o-que-foi-feito). A Fase 3 (alianças entre alcateias, floresta na guerra e festivais da estação) está na [seção 11](#11-fase-3--o-que-foi-feito).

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

## 11. Fase 3 — o que foi feito

### 11.1 Alianças entre alcateias (`!clan alianca`)

| Comando | Quem | O que faz |
|---|---|---|
| `!clan alianca` | qualquer membro | mostra a aliança, as propostas recebidas e enviadas, a trégua e a espera |
| `!clan alianca propor Nome` | líder | propõe aliança a outro clã do grupo (vale 24 h) |
| `!clan alianca aceitar Nome` | líder | aceita a proposta; se os dois propuseram um ao outro, a aliança se forma na hora |
| `!clan alianca recusar Nome` | líder | recusa a proposta |
| `!clan alianca romper` | líder de qualquer lado | desfaz a aliança |

Regras:

* Uma aliança por clã. Cada clã envia uma proposta por vez (a nova substitui a anterior) e recebe no máximo 5 pendentes.
* Na guerra, aliados **não atacam** os territórios um do outro e **podem reforçá-los** (`!guerra defender N`). Os pontos do reforço vão para quem reforçou, como num reforço comum.
* Contra alianças de fachada (combinar para proteger territórios e trocar de lado): ao romper, há **2 h de trégua** entre os dois (nenhum ataca o outro) e **24 h de espera** para os dois formarem uma nova aliança.
* O placar e o prêmio semanal continuam **separados por clã**, pela colocação de cada um. A aliança não mexe em WoK coin.
* Se um dos clãs é desfeito (o último membro sai), a aliança, as propostas e a trégua com ele acabam.
* O mapa (`!guerra`) mostra 🤝 nos territórios aliados; o perfil do clã mostra o aliado; `!guerra regras` explica tudo.

### 11.2 A Floresta Viva na guerra

O Clã Sanguis Noctis (o clã do bot, liderado por Vladren Noctis) se alimenta da floresta doente. Na hora de atacar, a força dele é multiplicada pela saúde da Floresta Viva do mesmo grupo:

| Saúde da floresta | Força do Clã Sanguis Noctis |
|---|---|
| 85 ou mais | 15% mais fraco |
| 70 a 84 | normal |
| 50 a 69 | 10% mais forte |
| abaixo de 50 | 25% mais forte |
| grupo sem floresta | normal |

Os limites de força de sempre continuam valendo (mínimo 6, máximo 45). A saúde é **só lida** (calculada para o instante atual, sem gravar nada na floresta) e aparece no mapa da guerra. Cuidar da floresta passa a proteger os territórios, sem moedas novas.

### 11.3 Festivais da estação (Floresta Viva)

Cada estação tem um festival, que acontece **uma vez por estação a cada ano**. Ele começa a partir do 7º dia da estação, quando a ecologia chega ao ponto e a saúde da floresta está em 60 ou mais. Dura 48 h e entra na crônica (início e fim). Se a floresta não chega ao ponto, o festival daquela estação não vem.

| Estação | Festival | Quando começa | Efeito |
|---|---|---|---|
| ☀️ Verão | ✨ Noite dos Vaga-lumes | vegetação ≥ 60% | `!plantar`: +25% de chance de resina |
| 🍂 Outono | 🍁 Revoada Dourada | presas ≥ 45% e sem fome | `!cacar`: +20% de chance de couro |
| ❄️ Inverno | 🌌 Aurora Gélida | caçadores ≤ 40% | `!patrulhar`: +30% de chance de prisma |
| 🌸 Primavera | 🌼 Florada da Lua | vegetação ≥ 50% | `!plantar`: +20% de chance de fibra |

* A primeira ação festejada de cada lobo durante o festival garante 1 do material.
* Tudo continua dentro do **teto diário de 10 materiais** e do teto de chance de 95%. WoK coin não muda: a recompensa em moedas da ação é a mesma.
* O painel `!floresta` mostra o festival em curso (e quanto falta) ou o festival que ainda pode vir e o que falta para ele. `!jornada` mostra o festival e o sugere como próximo passo.

### 11.4 Preservação e migração (Fase 3)

* Nenhuma migração para as alianças nem para os festivais: os campos novos ficam no estado que já existia (clãs no estado do jogo de cada grupo; festival no estado da floresta). Estados antigos são lidos como "sem aliança" e "sem festival".
* Comandos, aliases, saldos, clãs, territórios e placares existentes não mudaram.

### 11.5 Segurança e privacidade (Fase 3)

* Só o líder de cada clã decide sobre alianças; a aliança não dá poder sobre o outro clã.
* A saúde da floresta entra na guerra só para leitura e é apagada do estado antes de salvar o jogo.

## 12. Roteiro — o que ficou para depois, e por quê

Feito na Fase 2: encomendas entre profissões, painel de saúde econômica, conquistas do ecossistema e a tela do ecossistema (`!jornada`). Feito na Fase 3: alianças entre alcateias, a floresta na guerra e os festivais da estação.

1. **Vladren Noctis (NPC, antes Grim) com itens de batalha:** não feito, de propósito. Vladren vive no combate clássico (`!atacar`), separado do jogo das Alcateias, onde os itens de batalha valem. Na narrativa ele lidera o Clã Sanguis Noctis, mas ligar as duas mecânicas seria uma conexão artificial e mudaria o equilíbrio do combate. Os itens já contam na guerra de territórios das Alcateias.
2. **Acompanhar os festivais pelo painel de saúde:** feito na Fase 4. O `!saudewok` agora mostra os materiais colhidos no período, o ritmo de colheita dentro e fora dos festivais (por dia) e o preço médio de cada material no mercado comparado ao período anterior. Dois sinais novos: colheita do festival acima de 3× a normal (com volume real) e preço de um material caindo 40% ou mais (com pelo menos 3 negócios em cada período). Se a resina ou o couro inflarem, o bônus do festival pode ser reduzido em `src/forest/model.js` sem mudar mais nada. Os números da primeira temporada ainda não existem: só aparecem quando os grupos jogarem.

## 13. Testes

* `test/ecosystem-integration.test.js`: coleta pura (ecologia, estações, teto de chance), habilidades passivas, armazém com teto diário e isolamento, missão da floresta, ponte até a mochila em uma transação (sem repetição e sem entrega em ação recusada), mochila cheia, oficina com missão, item de batalha na Alcateia, telas da floresta.
* `addons/alcateia/test/ecosystem.test.js`: catálogo e vitrine, receitas, itens de batalha, mercado (custódia, faixa de preço, taxa queimada, cancelamento, vencimento, limites, banidos), expedição concluída, fabricação com missão, mercado sem repetir mensagens.
* `test/phase1-missions.test.js`: teto exato em qualquer ordem de resgate.
* Fase 2, em `test/ecosystem-integration.test.js`: as quatro conquistas corrigidas e as do ecossistema com dados reais, isolamento por grupo e pagamento único; saúde da economia (retrato diário, mediana, concentração, Gini, variação, fluxos por tipo, mercado, emissões, sinais, nenhuma identidade, isolamento por grupo); `!saudewok` só para o dono; `!jornada` com dados reais do jogo, próximo passo, privacidade e sem mudar saldos.
* Fase 2, em `addons/alcateia/test/ecosystem.test.js`: encomendas (custódia, faixa de preço, entrega parcial, taxa queimada, conservação das moedas, reputação de especialista com intervalo de 12h, limites, cancelamento, vencimento, banidos, mochila cheia, mercado da Fase 1 migrado) e encomenda/entrega repetidas pela mesma mensagem.
* Fase 2, em `test/web-economy.test.js`: o painel web traz a saúde de cada grupo sem números completos.
* Fase 3, em `addons/alcateia/test/game-clans.test.js`: só o líder propõe e aceita; pacto recíproco; uma aliança por vez; proposta que expira, recusa, substituição e proposta mútua; aliados não se atacam e se reforçam (pontos para quem reforçou); romper dá trégua e espera; aliança some quando o clã é desfeito; `!clan alianca` pelo serviço e pelas mensagens; nenhuma moeda muda.
* Fase 3, em `test/ecosystem-integration.test.js`: festival (7º dia, ponto ecológico, uma vez por estação, 48 h, verão que atravessa o ano, estado inválido); bônus só no material festejado e teto de chance; presente na primeira ação de cada lobo dentro do teto diário; painel, crônica e `!jornada` (sem gravar nada); a floresta do chat chega à guerra e muda a força do Clã Sanguis Noctis sem ser gravada no jogo.

* Fase 4, em `test/ecosystem-integration.test.js`: materiais colhidos por item, festival da crônica e o atual do estado da floresta, ritmo por dia dentro e fora da festa (a galhada não conta), preço médio dos materiais no período e no anterior, sinais, nenhum jogador identificado e isolamento por grupo.
* Fase 4, em `test/ativacoes.test.js` (bloco da Fase 4): links liberados (subdomínio, domínio parecido, vários links), AntiPalavrão (acentos, números, letras esticadas e separadas, sem falso positivo), `!linkpermitido`/`!palavrao`/`!limiteadv` só para administradores e com o Anti-Roubo, histórico e isolamento; advertência por palavrão e link no limite do grupo; `!desadvertir`; Anti-Raid (limite, adicionados por admin, calma, bot sem cargo, falha ao avisar) e o fluxo real pelo `handleMessage` e pelas entradas no grupo.

Os testes simulam o banco e o jogo localmente; **não** foram feitos no WhatsApp real nem na hospedagem Bronxys.
