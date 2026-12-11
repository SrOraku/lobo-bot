# Ecossistema integrado — Fase 1 🌲⚒️🐺

Esta fase liga sistemas que já existiam e funcionavam isolados: **Floresta Viva**, **genética dos lobos**, **Cidade RP (oficina e profissões)**, **Alcateia Estratégica (batalhas)**, **expedições**, **missões** e **economia WoK coin**. Nada foi recriado: os comandos, itens, ids, saldos, inventários e regras antigas continuam iguais. O que mudou foi o caminho entre eles.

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
   │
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

## 10. Roteiro — planejado, **ainda não implementado**

Itens analisados nesta fase, mas não feitos. Cada um precisa de uma rodada própria com testes:

1. **Alcateias:** alianças e diplomacia entre clãs; territórios ligados à saúde da floresta do chat.
2. **Grim (fantasma):** usar os itens de batalha no confronto com o fantasma, sem vantagem abusiva e preservando os controles administrativos.
3. **Profissões:** encomendas entre profissões (por exemplo, Saúde encomenda unguento a quem é Rural).
4. **Floresta:** eventos sazonais com materiais raros temporários.
5. **Economia:** painel de saúde econômica para o dono (moeda criada × destruída por dia).
6. **Minijogos e conquistas:** conquistas para marcos do ecossistema (primeira galhada, primeiro totem).
7. **Menus:** uma tela "Ecossistema" ligando floresta, oficina, mercado e missões.

## 11. Testes

* `test/ecosystem-integration.test.js`: coleta pura (ecologia, estações, teto de chance), habilidades passivas, armazém com teto diário e isolamento, missão da floresta, ponte até a mochila em uma transação (sem repetição e sem entrega em ação recusada), mochila cheia, oficina com missão, item de batalha na Alcateia, telas da floresta.
* `addons/alcateia/test/ecosystem.test.js`: catálogo e vitrine, receitas, itens de batalha, mercado (custódia, faixa de preço, taxa queimada, cancelamento, vencimento, limites, banidos), expedição concluída, fabricação com missão, mercado sem repetir mensagens.
* `test/phase1-missions.test.js`: teto exato em qualquer ordem de resgate.

Os testes simulam o banco e o jogo localmente; **não** foram feitos no WhatsApp real nem na hospedagem Bronxys.
