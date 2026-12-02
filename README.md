# Akasha System

Sistema que refatora e unifica os projetos listados abaixo em uma nova estrutura, com cadastro e armazenamento de dados de usuários. Esses dados são reutilizados em todos os projetos reunidos, garantindo acesso rápido e prático a eles, e cada pontuação gera um log no console do servidor e do navegador.

Projetos reunidos no Akasha System:

- **Jogo da Memória:** dividido entre os temas Jujutsu Kaisen, anime de Gege Akutami, e Detona Ralph, filme clássico da Disney, com quatro dificuldades.
- **Jogo de Reação - Detona Ralph:** acerte o Ralph em 90 segundos sem machucar os outros personagens.
- **Akasha RPG:** simulação de RPG inspirada em D&D, atualmente limitada à criação parcial de ficha e às partidas rankeadas.

## Sumário

- [Projetos de origem](#projetos-de-origem)
- [Tecnologias](#tecnologias)
- [Desenvolvimento](#desenvolvimento)
- [Estrutura](#estrutura)
- [API](#api)
- [Como rodar](#como-rodar)
- [Fluxo](#fluxo)
- [Logs de pontuação](#logs-de-pontuação)
- [Pontuação da Memória](#pontuação-da-memória)
- [Memória: erros e dificuldades](#memória-erros-e-dificuldades)
- [Regras do simulador de RPG Akasha](#regras-do-simulador-de-rpg-akasha)
  - [Atributos (4d6)](#atributos-4d6)
  - [Vida](#vida)
  - [Rankeada](#rankeada)
  - [Dano das habilidades](#dano-das-habilidades)
  - [XP e ranks](#xp-e-ranks)

## Projetos de origem

1. **Akasha System (CLI):** https://github.com/GabrielConstantine/AkashaSystem
2. **Jogo da Memória - Jujutsu Kaisen:** https://github.com/GabrielConstantine/Jogo-da-Memoria
3. **Jogo de Reação - Detona Ralph Game:** https://github.com/GabrielConstantine/DetonaRalph-Game

## Tecnologias

Sem dependências externas: apenas Node.js 18+, HTML5, CSS e JavaScript.

## Desenvolvimento

A refatoração foi feita em conjunto com o Claude, combinando a capacidade dele de análise, processamento e desenvolvimento para agilizar o projeto, e foi depois revisada, ajustada e guiada pelo autor.

## Estrutura

```
server.js          servidor HTTP, rotas e API
src/               logger, dice, ranks, rpg, memory, ralph, store
public/js/memory-rules.js   regras puras da memória (baralho, erro, troca), usadas no navegador e nos testes
data/              classes.json (habilidades, dano, atributo) e users.json (gerado em execução)
public/            páginas, css, js, imagens e sons
test/              testes com node:test
```

## API

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/register`, `/api/login`, `/api/logout` | Sessão por cookie HttpOnly (login com `username` e `password`) |
| GET | `/api/me`, `/api/classes`, `/api/memory/themes` | Dados do usuário e catálogos |
| POST | `/api/scores/memory`, `/api/scores/ralph` | Registra a partida e loga a pontuação |
| GET | `/api/rpg/sheet` | Ficha: atributos, vida, iniciativa, habilidades |
| POST | `/api/rpg/ranked-match`, `/api/rpg/reset` | Rankeada e reinício da ficha (rola atributos novos) |

Senhas são guardadas com `scrypt` e salt. Os dados ficam em `data/*.json`, ignorados pelo Git.

## Como rodar

```bash
node server.js
```

- Abra em `http://localhost:3000`
- Outra porta: `PORT=8080 node server.js`
- Testes: `npm test`

## Fluxo

1. **Cadastro:** criação da conta ao preencher os campos nome do herói, idade, nome de usuário, classe do herói e senha. O nome do herói deve ter de 4 a 40 caracteres, a idade mínima é 8 anos e o nome de usuário deve ter de 3 a 25 letras, números ou `_`, não diferencia maiúsculas de minúsculas e é único.
2. **Acesso:** realizado automaticamente após o cadastro ou manualmente em **Entrar**, informando o nome de usuário e a senha de uma conta já cadastrada.
3. **Hub** (`/hub`): exibição dos 3 projetos unificados e do recorde do usuário em cada um.
4. **Memória** (`/memory`): primeiro projeto disponível. Leva o usuário à escolha do tema e da dificuldade para uma partida de 10 pares e, ao final, mostra a tela de resultado com nota, tempo, jogadas, acertos, erros, precisão, melhor sequência, tempo por par e histórico do usuário no tema.
5. **Detona Ralph** (`/ralph`): segundo projeto disponível. Leva o usuário a um teste de reação em que se deve acertar o Ralph o máximo de vezes possível em 90 segundos.
6. **RPG** (`/rpg`): terceiro projeto disponível. Leva o usuário a um simulador parcial de D&D, que replica algumas das regras do jogo até certo ponto. Oferece a ficha do herói com atributos, vida, iniciativa e habilidades da classe, além de partidas rankeadas, ainda limitadas e simplificadas.

## Logs de pontuação

O projeto gera logs tanto no terminal onde o servidor roda quanto no navegador (`console.log` + `console.table`).

- No log do terminal:

```
00:02:11 MEMORY   Gabriel @gabriel (Mago, 25 anos) | tema=Jujutsu Kaisen | pontos=1158 | nota=S | tempo=9s | jogadas=11 | erros=1 | precisão=91% | sequência=10 | NOVO RECORDE
00:02:24 RALPH    Gabriel @gabriel (Mago, 25 anos) | pontos=12 | acertos=12 | erros=3 | felix=0 | precisão=80% | sequência=12 | fim=vidas
00:02:24 RPG      Gabriel @gabriel (Mago, 25 anos) | rankeada #1 | Fireball | d20=11+2=13 vs CD 13 | VITÓRIA dano=30 | iniciativa=9 | xp=200 | vida máx=32 | rank herói=Ferro
```

## Pontuação da Memória

`points = 1000 + bestStreak*20 - mistakes*15 - seconds*3` (derrota por limite de erros vale 0). A dificuldade não altera a fórmula. Nota: S ≥ 1000, A ≥ 850, B ≥ 650, C ≥ 400, D abaixo disso. O cliente envia só os dados brutos; o servidor valida e calcula.

## Memória: erros e dificuldades

**Quando conta erro.** Uma jogada sem par só é erro se uma das cartas viradas pertence a um par que já tinha as duas cartas reveladas em jogadas anteriores. Virar o Gojo e depois outra carta qualquer, sem ter visto o outro Gojo, não é erro (a jogada só soma em "Jogadas"). A regra fica em `public/js/memory-rules.js` (`SeenCards` e `isMistake`), sem DOM, e é testada no Node.

| Dificuldade | Regra |
|---|---|
| Fácil | Pares em blocos de 4 cartas seguidas (as duas cartas ficam a no máximo 3 posições uma da outra) |
| Normal | Tabuleiro embaralhado; as cartas ainda fechadas trocam de lugar a cada 35 s |
| Difícil | As cartas ainda fechadas trocam de lugar a cada 20 s (20 s, 40 s, 60 s... desde a primeira carta virada) |
| Impossível | Troca a cada 10 s; ao chegar a 15 erros a partida é encerrada à força (derrota: 0 pontos, nota F) |

Na troca de posições: todas as cartas ainda fechadas mudam de lugar (nenhuma fica parada; algoritmo de Sattolo), as já encontradas não se movem, a carta pendente da jogada volta a ficar fechada, o que o jogador tinha visto deixa de valer (o erro só volta quando as duas cartas de um par forem reveladas de novo) e, com só 1 par restante, não há troca. As regras de dificuldade ficam em `src/memory.js` (`DIFFICULTIES`) e o cliente as recebe por `/api/memory/themes`. Recorde e histórico são separados por tema e dificuldade; partidas antigas valem como "normal".

## Regras do simulador de RPG Akasha

A classe e o nome de usuário vêm do cadastro, e a ficha é persistida por usuário.

### Atributos (4d6)

Ao criar o personagem (e ao reiniciar a ficha) são rolados os 6 atributos de D&D (`strength`, `dexterity`, `constitution`, `intelligence`, `wisdom`, `charisma`). Cada um é a soma de 4d6 (4 a 24). O modificador segue a tabela de D&D: `floor((valor - 10) / 2)`, então 10 = +0, 14 = +2, 20 = +5, 8 = -1. A função está em `src/dice.js` (`rollAttributes`).

### Vida

`vida máxima = (30 + mod CON) + índiceDoRank * (15 + mod CON)`, com o índice do rank de herói (Ferro = 0, Bronze = 1...). Cada parcela tem mínimo de 1, para que um modificador de CON muito baixo nunca zere a vida.

### Rankeada

1. Sorteia uma habilidade da classe (`data/classes.json`).
2. Rola `d20 + modificador` do atributo da habilidade contra a Classe de Dificuldade (CD) dela. A CD vem da chance base: `CD = round(21 - chance * 20)` (40% = CD 13, 90% = CD 3).
3. Habilidades **físicas** usam o modificador de **Destreza**; as mágicas usam o atributo definido na própria habilidade (Inteligência para o Mago, Carisma para o Bruxo).
4. A vitória causa o `damage` da habilidade. Também é rolada a **iniciativa**: `d20 + mod DES`.

### Dano das habilidades

O dano mínimo é 10 (habilidades com chance base de 80% ou mais) e sobe quanto mais difícil é acertar: 65-70% = 15, 60% = 20, 50% = 25, 40% = 30. Os valores ficam no campo `damage` de cada habilidade em `data/classes.json`, e um teste garante que a regra se mantém.

### XP e ranks

- `rankedScore = vitórias - derrotas/2` e `xp = rankedScore * 200` (mínimo 0).
- Ranking de partida: Ferro ≤10, Bronze ≤20, Prata ≤50, Ouro ≤70, Platina ≤80, Diamante ≤90, Lendário ≤100, Imortal >100.
- Ranking de herói (por XP): Ferro ≤500, Bronze ≤1000, Prata ≤2500, Ouro ≤4000, Platina ≤7000, Diamante ≤10000, Ascendente ≤12000, Imortal ≤15000, Radiante >15000.
