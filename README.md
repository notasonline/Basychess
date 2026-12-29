# ♟️ BasyChess

**Software desktop gratuito e moderno de base de dados, repertório e análise de xadrez em português e inglês.**

Construído com uma arquitetura híbrida de alta performance (**Motor Nativo C++20 `.bc4`** + **Interface React/Electron**), o BasyChess foi criado para lidar com MegaBases de milhões de partidas sem travar, reunindo estudo de aberturas, análise com engines UCI, dossiê de jogadores e treinamento em um único aplicativo.

Página Inicial
<img width="1361" height="721" alt="image" src="https://github.com/user-attachments/assets/0095bbb6-e68b-4ce6-931c-c8e7c851d754" />

Base de dados
<img width="1361" height="720" alt="image" src="https://github.com/user-attachments/assets/f4c584f3-1db3-4753-a2b7-f5fd271f88be" />
(você pode baixar direto pelo programa ou importar suas próprias bases do computador)

Jogadores (Dá para ver os jogadores da base de dados, filtrar, corrigir/mesclar/unificar nomes (que as vezes vem errado quando baixa várias bases), ver um dossiê completo do jogador (aberturas que mais joga (clicável levando ao filtro das partidas daquele jogador com aquela abertura), evolução e muito mais...)
<img width="1365" height="721" alt="image" src="https://github.com/user-attachments/assets/53ded1cc-f74a-4c7b-8dbf-7350cfc206e0" />
<img width="1365" height="721" alt="image" src="https://github.com/user-attachments/assets/f6ee4fcf-17ed-4582-b8b6-1021602a5fb8" />

Relatório de partidas com engines nativas (stockfish 17 embutido) ou com engines que você baixar ou do seu próprio computador. 
<img width="1360" height="581" alt="image" src="https://github.com/user-attachments/assets/d34a33b3-cd6f-4599-9206-026763f7c71e" />
<img width="1358" height="584" alt="image" src="https://github.com/user-attachments/assets/359a176d-0f1a-4ff9-866f-7241ff7f6a29" />
<img width="1080" height="529" alt="image" src="https://github.com/user-attachments/assets/d5e189cf-a6ec-4774-8a77-76e5eff445b8" />
<img width="1080" height="495" alt="image" src="https://github.com/user-attachments/assets/76b8ac61-2308-4a0a-bce6-3d8bee6349d3" />



Árvore de aberturas (de acordo com sua base, lichess mestres, lichess explorer ou livro de sua preferência (bin)
<img width="1361" height="625" alt="image" src="https://github.com/user-attachments/assets/80183806-9387-4891-881a-745e7a9de29a" />

Possibilidade de treinar aberturas de acordo com estudos em PGN e com repetição espaçada
Possibilidade de jogar contra a engine

Gerenciamento de base de dados: criação de base de dados a partir dos filtros de uma base maior para estudos específicos de abertura, meio jogo, finais, etc...

Tem muito mais coisas legais como possibilidade de comentar as partidas,  baixar base de dados a partir do próprio programa, mudar o design de acordo com sua preferência, importar partidas suas do lichess/chess.com,... 

---

## ⬇️ Download (Windows e Linux 64-bit)

Acesse a aba **[Releases](../../releases)** aqui no GitHub e escolha o formato que preferir:

- **`BasyChess-1.2.0-Portable.exe`** (~112 MB) — Windows portátil (arquivo único, não precisa instalar).
- **`BasyChess-Setup-1.2.0.exe`** (~123 MB) — Windows instalador tradicional com atalhos.
- **`BasyChess-1.2.0-Linux.AppImage`** / **`BasyChess-1.2.0-Linux.deb`** — Versões nativas Linux 64-bit (geradas automaticamente via GitHub Actions).

> **Aviso do Windows SmartScreen:** por ser um projeto independente sem assinatura comercial, o Windows pode exibir *"O Windows protegeu o computador"* na primeira execução. Clique em **Mais informações** → **Executar assim mesmo**.

---

## ✨ Principais Recursos

### ⚡ Motor Nativo C++20 (`.bc4`) para MegaBases
- Importação multi-thread ultrarrápida de arquivos `.pgn` e `.zip` (testado com bases de 5,5 milhões de partidas OTB).
- Compactação binária otimizada (4× a 5× menor que o PGN original) com índice mapeado em memória e prevenção de duplicatas.
- **Filtros BasyChess:** busca por posição exata do tabuleiro, estrutura de peões, material exato, jogador (Brancas/Pretas/Ignorar cor), Elo, títulos FIDE, ano, código ECO, abertura, evento, partidas comentadas ou analisadas.
- Criação de novas bases a partir de resultados filtrados, adição a bases existentes, backup completo em `.basy.zip` e ferramenta de **Normalização / Mesclagem de Nomes de Jogadores**.

### 🌐 Catálogo de Bases Públicas Integrado
Baixe e importe em 1 clique diretamente dentro do BasyChess (com limpeza automática de arquivos temporários):
- **The Week in Chess (TWIC):** edições semanais de torneios presenciais (OTB).
- **Lendas e Campeões Mundiais:** 31 coleções clássicas (Carlsen, Gukesh, Ding, Kasparov, Fischer, Tal, Karpov, Capablanca, Alekhine, Botvinnik, Anand, Kramnik, Morphy, Polgar, entre outros).
- **Lichess Elite (2500+):** arquivos mensais de partidas avaliadas de alto nível (sem bullet).
- **Torneios OTB Recentes:** download direto via API pública de Broadcasts do Lichess.
- **Importação pessoal:** conecte contas do Chess.com e Lichess ou importe arquivos PGN, ZIP, FEN e JSON do computador.

### 📖 Árvore de Aberturas e Base Completa de 15.500+ Posições
- Base completa de classificações ECO (`A00`–`E99`) com **15.540 posições nomeadas** (via `JeffML/eco.json`), identificando aberturas e subvariantes em tempo real tanto na notação quanto na Árvore de Aberturas — 100% offline.
- Suporte a **Base Local**, **Livros Polyglot (`.bin`)**, **Lichess Mestres** e **Lichess 2000+**, com filtros de Elo/Ano, performance FIDE (`Perf.`) e partidas de referência.

### 🎯 Dossiê Completo do Jogador
- Evolução histórica de Elo por ano, aproveitamento geral e desempenho separado de Brancas e Pretas.
- Repertório de aberturas agrupado **Por Família** (com subvariantes expansíveis e lances típicos) ou **Por Código ECO**, com filtro de período, detecção automática de **Ponto Forte** e **Ponto Fraco** e cliques diretos para filtrar partidas ou confrontos na Base.

### 🧠 Análise com Engine, Relatório Completo e Finais Syzygy
- **Stockfish 17 Lite (WASM)** já embutido + gerenciador para baixar engines UCI nativas oficiais (Stockfish, Berserk, Obsidian, Lc0, RubiChess, Clover, Integral) ou selecionar qualquer `.exe` no PC.
- **Avaliação em tempo real:** barra lateral, múltiplas linhas (`MultiPV`), setas hierárquicas no tabuleiro, diagnóstico visual configurável (`Azul` Igualdade, `Roxo` Vantagem, `Vermelho` Posição Ganha `≥ 2,00`), selo **`①` Lance Único** e consulta automática à **Tablebase Syzygy (7 peças)**.
- **Relatório completo da partida:** classificação lance a lance (Brilhante, Crítico, Melhor, Excelente, Bom, Teoria, Imprecisão, Erro e Blunder), precisão (%), rating estimado e gráfico interativo com mini-tabuleiro ao passar o mouse.

### 🎓 Estudo, Anotação e Treinamento
- **Notação em 2 colunas com variantes indentadas**, seletor de variantes por teclado, comentários rápidos (`C` ou botão direito), símbolos de xadrez (NAGs), setas e marcações circulares, desfazer/refazer (`Ctrl+Z` / `Ctrl+Y`).
- **Treinador de Aberturas (SRS):** importe repertórios em PGN e treine com repetição espaçada (SM-2), alertas visuais de erro e fila de reforço.
- **Jogar contra Engine:** escolha engine, nível de Elo ou Força Máxima, controle de tempo com relógio digital e pré-move.
- **Modo Foco**, múltiplas abas, tabuleiro livre, editor de posição, modo Claro/Escuro, temas de tabuleiros, conjuntos de peças SVG e atalhos totalmente configuráveis.

---

## 🛠️ Compilando a partir do Código-Fonte

### Pré-requisitos
- **Node.js 20+**
- **Compilador C++20** (`g++` com suporte a `-std=c++20` — ex.: `w64devkit` ou MinGW-w64 no Windows)

### Passos
```bash
# 1. Instalar dependências
npm install

# 2. Compilar o motor nativo C++20
npm run build:cpp

# 3. Compilar pacotes (shared, server, client)
npm run build

# 4. Rodar em modo desktop (Electron)
npm run desktop

# 5. Gerar executáveis Windows (Portátil + Instalador NSIS)
npm run build:dist
```

---

## 📄 Licença

Distribuído sob a licença **MIT**. Veja o arquivo [LICENSE](LICENSE) para mais detalhes.
