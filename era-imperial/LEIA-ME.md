# Era Imperial

Jogo de estratégia em tempo real para Android, feito para funcionar sem internet: 60 povos, 30 mapas gerados na hora e partidas contra reinos do computador.

## Instalar o APK

1. No GitHub, abra **Actions** e depois **Era Imperial APK**.
2. Abra a execução mais recente e baixe **era-imperial-apk**.
3. Descompacte e toque no arquivo `EraImperial-…apk` no celular.
4. Se o Android pedir, permita instalar apps desta fonte.
5. Abra o jogo e toque em **Jogar agora**.

## Gerar no computador

Precisa de Node 22, Java 21 e Android SDK.

```
npm ci
npm run apk
```

Para testar no navegador, rode `npm run montar` e abra `www/index.html`.

## Como o código está dividido

| Arquivos em `fonte/` | O que fazem |
| --- | --- |
| `d*.js` | Tabelas: povos, unidades, prédios, tecnologias, mapas e textos |
| `s*.js` | Simulação: 10 passos por segundo, mesma semente dá a mesma partida |
| `v*.js` | Retratos dos reis e do povo |
| `g*.js` | Desenho de gente, prédios, chão e câmera, tudo feito por código |
| `u*.js` e `jogo.html` | Som, toque, painéis e menus |

`npm test` roda os testes da simulação.
