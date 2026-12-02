# Akasha System

Sistema que refatorou e unificou os projetos listados abaixo em uma nova estrutura, contando com cadastro e armazenamento de dados de usuários. Esses dados são reutilizados em todos os projetos consolidados, garantindo acesso rápido e prático a eles, e cada pontuação gera log no console do servidor e do navegador.

Projetos reunidos no Akasha System:

- **Jogo da Memória:** dividido entre os temas Jujutsu Kaisen, anime de Gege Akutami, e Detona Ralph, filme clássico da Disney, com quatro dificuldades.
- **Jogo de Reação - Detona Ralph:** acerte o Ralph em 90 segundos sem machucar os outros personagens.
- **Akasha RPG:** simulação de RPG inspirada em D&D, atualmente limitada à criação parcial de ficha e às partidas rankeadas.

## Projetos de origem

1. **Akasha System (CLI):** https://github.com/GabrielConstantine/AkashaSystem
2. **Jogo da Memória - Jujutsu Kaisen:** https://github.com/GabrielConstantine/Jogo-da-Memoria
3. **Jogo de Reação - Detona Ralph Game:** https://github.com/GabrielConstantine/DetonaRalph-Game

## Tecnologias

Sem dependências externas: apenas Node.js 18+, HTML5, CSS e JavaScript.

## Desenvolvimento

A refatoração foi feita em conjunto com o Claude, combinando sua capacidade de análise, processamento e desenvolvimento para agilizar o projeto, sendo então revisada, ajustada e guiada posteriormente pelo autor.

## Como rodar

```bash
node server.js
```

Abra `http://localhost:3000`. Outra porta: `PORT=8080 node server.js`. Testes: `npm test`.

## Fluxo

1. **Cadastro** (nome do herói, idade, nome de usuário, classe, senha) ou **Entrar** com nome de usuário e senha em `/`. O nome do herói tem de 4 a 40 caracteres, a idade mínima é 8 anos (sem limite máximo) e o nome de usuário tem de 3 a 25 letras, números ou `_`, não diferencia maiúsculas e é único.
2. **Hub** (`/hub`) com os 3 projetos e o recorde de cada um.
3. **Memória** (`/memory`): escolha do tema e da dificuldade, partida de 10 pares, e ao final a tela de resultado com nota, tempo, jogadas, acertos, erros, precisão, melhor sequência, tempo por par e histórico do usuário no tema.
4. **RPG** (`/rpg`): ficha do herói com atributos, vida, iniciativa, habilidades da classe e partidas rankeadas.
5. **Detona Ralph** (`/ralph`): 90 segundos para acertar o Ralph.

## Logs de pontuação

No terminal onde o servidor roda:

```
00:02:11 MEMORY   Gabriel @gabriel (Mago, 25 anos) | tema=Jujutsu Kaisen | pontos=1158 | nota=S | tempo=9s | jogadas=11 | erros=1 | precisão=91% | sequência=10 | NOVO RECORDE
00:02:24 RALPH    Gabriel @gabriel (Mago, 25 anos) | pontos=12 | acertos=12 | erros=3 | felix=0 | precisão=80% | sequência=12 | fim=vidas
00:02:24 RPG      Gabriel @gabriel (Mago, 25 anos) | rankeada #1 | Fireball | d20=11+2=13 vs CD 13 | VITÓRIA dano=30 | iniciativa=9 | xp=200 | vida máx=32 | rank herói=Ferro
```

O navegador também registra cada resultado (`console.log` + `console.table`).

## Pontuação da Memória

`points = 1000 + bestStreak*20 - mistakes*15 - seconds*3` (derrota por limite de erros vale 0). A dificuldade não altera a fórmula. Nota: S ≥ 1000, A ≥ 850, B ≥ 650, C ≥ 400, D abaixo disso. O cliente envia só os dados brutos; o servidor valida e calcula.

## Memória: erros e dificuldades

**Quando conta erro.** Uma jogada sem par só é erro se uma das cartas viradas pertence a um par que já tinha as duas cartas reveladas em jogadas anteriores. Virar o Gojo e depois outra carta qualquer, sem ter visto o outro Gojo, não é erro (a jogada só soma em "Jogadas"). A regra mora em `public/js/memory-rules.js` (`SeenCards` e `isMistake`), sem DOM, e é testada no Node.

| Dificuldade | Regra |
|---|---|
| Fácil | pares em blocos de 4 cartas seguidas (as duas cartas ficam a no máximo 3 posições) |
| Normal | tabuleiro embaralhado; as cartas ainda fechadas trocam de lugar a cada 35 s |
| Difícil | as cartas ainda fechadas trocam de lugar a cada 20 s (20 s, 40 s, 60 s... desde a primeira carta virada) |
| Impossível | troca a cada 10 s; ao chegar a 15 erros a partida é encerrada à força (derrota: 0 pontos, nota F) |

Na troca de posições: todas as cartas ainda fechadas mudam de lugar (nenhuma fica parada; algoritmo de Sattolo), as já encontradas não se movem, a carta pendente da jogada volta a ficar fechada, o que o jogador tinha visto deixa de valer (o erro só volta quando as duas cartas de um par forem reveladas de novo) e, com só 1 par restante, não há troca. As regras de dificuldade ficam em `src/memory.js` (`DIFFICULTIES`) e o cliente as recebe por `/api/memory/themes`. Recorde e histórico são separados por tema e dificuldade; partidas antigas valem como "normal".

## RPG: regras (0.3)

A classe e o nome de usuário vêm do cadastro e a ficha é persistida por usuário.

### Atributos (4d6)

Ao criar o personagem (e ao reiniciar a ficha) são rolados os 6 atributos de D&D (`strength`, `dexterity`, `constitution`, `intelligence`, `wisdom`, `charisma`). Cada um é a soma de 4d6 (4 a 24). O modificador segue a tabela de D&D: `floor((valor - 10) / 2)`, então 10 = +0, 14 = +2, 20 = +5, 8 = -1. A função está em `src/dice.js` (`rollAttributes`).

### Vida

`vida máxima = (30 + mod CON) + índiceDoRank * (15 + mod CON)`, com o índice do rank de herói (Ferro = 0, Bronze = 1...). Cada parcela tem mínimo de 1, para que um CON muito baixo nunca zere a vida.

### Rankeada

1. Sorteia uma habilidade da classe (`data/classes.json`).
2. Rola `d20 + modificador` do atributo da habilidade contra a Classe de Dificuldade (CD) dela. A CD vem da chance base: `CD = round(21 - chance * 20)` (40% = CD 13, 90% = CD 3).
3. Habilidades **físicas** usam o modificador de **Destreza**; as mágicas usam o atributo definido na própria habilidade (Inteligência para o Mago, Carisma para o Bruxo).
4. Vitória causa o `damage` da habilidade. Também é rolada a **iniciativa**: `d20 + mod DES`.

### Dano das habilidades

O dano mínimo é 10 (habilidades com chance base de 80% ou mais) e sobe quanto mais difícil é acertar: 65-70% = 15, 60% = 20, 50% = 25, 40% = 30. Os valores ficam no campo `damage` de cada habilidade em `data/classes.json` e um teste garante que a regra se mantém.

### XP e ranks

- `rankedScore = vitórias - derrotas/2` e `xp = rankedScore * 200` (mínimo 0).
- Ranking de partida: Ferro ≤10, Bronze ≤20, Prata ≤50, Ouro ≤70, Platina ≤80, Diamante ≤90, Lendário ≤100, Imortal >100.
- Ranking de herói (por XP): Ferro ≤500, Bronze ≤1000, Prata ≤2500, Ouro ≤4000, Platina ≤7000, Diamante ≤10000, Ascendente ≤12000, Imortal ≤15000, Radiante >15000.

### Próximos passos sugeridos

1. Combates por turnos contra inimigos, usando a vida, o dano e a iniciativa que já existem na ficha.
2. Evolução de nível com o XP.
3. Inventário e loot ao vencer.
4. Ranking entre jogadores (`GET /api/ranking`).
5. Trocar o JSON por SQLite quando houver mais de um servidor.

## Correções no Detona Ralph

- A troca de personagens agora acelera de fato aos 50 segundos (o `setInterval` original nunca mudava de velocidade).
- Após cada clique os personagens se reembaralham, evitando clicar várias vezes no Ralph parado.
- Os listeners de clique não se acumulam a cada nova partida, e o fim de jogo não dispara `alert` duplicado.
- Resultado com estatísticas e histórico, salvo no usuário.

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
| POST | `/api/scores/memory`, `/api/scores/ralph` | Registra partida e loga a pontuação |
| GET | `/api/rpg/sheet` | Ficha: atributos, vida, iniciativa, habilidades |
| POST | `/api/rpg/ranked-match`, `/api/rpg/reset` | Rankeada e reinício da ficha (rola atributos novos) |

Senhas são guardadas com `scrypt` e salt. Dados ficam em `data/*.json`, ignorados pelo Git.

## Publicar no GitHub

O projeto precisa de Node.js em execução, então o GitHub Pages sozinho não serve. Suba o repositório normalmente (`git init`, `git add .`, `git push`) e rode em Render, Railway, Fly.io ou uma VPS com `npm start`. A variável `PORT` já é respeitada. Em hospedagens com disco efêmero, os JSON em `data/` são perdidos a cada deploy.

Imagens dos personagens pertencem aos respectivos detentores (Jujutsu Kaisen e Disney) e são usadas aqui apenas de forma ilustrativa.

## Convenções de código

A estrutura do código é toda em inglês: variáveis, funções, campos JSON, rotas da API e das páginas, nomes de arquivos e pastas, ids, atributos `data-*`, classes e variáveis CSS (em `kebab-case`, como `rpg-result`). O conteúdo é em português: textos exibidos ao usuário, mensagens de erro, comentários, nomes de classes de personagem, habilidades e ranks. Quando um texto em português precisa de uma chave em inglês, usa-se um mapa, por exemplo `ATTRIBUTE_LABELS` em `public/js/rpg.js`.

O CSS segue o formato: um seletor por bloco, uma declaração por linha, indentação de 4 espaços e `@media` com as regras aninhadas e indentadas.

## Migração

Contas criadas antes desta versão usavam e-mail e nomes de campo em português, e por isso não são compatíveis. Apague `data/users.json` e `data/sessions.json` e cadastre de novo.

## Responsividade e capas

Grade do hub fluida (`auto-fit`), capas com `object-fit: cover` preenchendo todo o card sem ultrapassá-lo, fonte fluida, `dvh` no lugar de `vh`, barra superior adaptada ao celular e tabuleiro de 10 colunas em celular deitado.
