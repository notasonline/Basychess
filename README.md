# ♟️ BasyChess

**Software desktop gratuito e moderno de base de dados, repertório e análise de xadrez em português.**

Construído com uma arquitetura híbrida de alta performance (**Motor Nativo C++20 `.bc4`** + **Interface React/Electron**), o BasyChess foi criado para lidar com MegaBases de milhões de partidas sem travar, reunindo estudo de aberturas, análise com engines UCI, dossiê de jogadores e treinamento em um único aplicativo.

---

## ⬇️ Download (Windows 64-bit)

Acesse a aba **[Releases](../../releases)** aqui no GitHub e escolha o formato que preferir:

- **`BasyChess-1.1.0-Portable.exe`** (~112 MB) — Arquivo único portátil (não precisa instalar; basta baixar e abrir).
- **`BasyChess-Setup-1.1.0.exe`** (~123 MB) — Instalador tradicional com atalhos na Área de Trabalho e Menu Iniciar.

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
