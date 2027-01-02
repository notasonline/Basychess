## 🇧🇷 Novidades da versão v1.8.1

### 📊 Desempenho por Fase no Relatório da Partida (Abertura, Meio-jogo e Final)
- **Segmentação 100% dinâmica (sem números fixos de lances):** identifica automaticamente onde cada fase começa e termina analisando o tabuleiro real em cada posição (heurística `Divider` do Lichess — peças maiores/menores, desenvolvimento da retaguarda e índice de mistura 2×2 — combinada com continuidade de teoria ECO).
- **Card clicável "Desempenho por Fase":** exibe a precisão (%), o intervalo de lances e o ícone de desempenho (Teoria, Melhor, Excelente, Bom, Imprecisão, Erro ou Blunder) separadamente para **Brancas** e **Pretas** em cada fase — com destaque automático na fase atual e navegação em 1 clique para o início da fase no tabuleiro.
- **Divisores discretos no Gráfico de Avaliação:** linhas tracejadas verticais com rótulos sutis (**Abertura**, **Meio-jogo**, **Final**) mostrando visualmente a transição entre fases diretamente sobre a curva de avaliação.
- **Compatibilidade retroativa:** funciona imediatamente tanto em relatórios novos quanto em relatórios já salvos na sua base, sem precisar reanalisar partidas antigas.

### ♟️ Tabuleiro e Configurações
- **Correção da seleção presa no tabuleiro:** corrigido o problema em que a última casa clicada (como `e2`) continuava exibindo bolinhas de sugestão de lance mesmo após avançar/recuar lances ou abrir outra partida.
- **Sugestão de casas legais opcional:** opção destacada nas **Preferências de Design** (*Sugerir Casas Legais ao Clicar na Peça (Bolinhas)*) para ativar ou desativar facilmente os marcadores visuais de lances legais.

---

## 🇺🇸 What's New in v1.8.1

### 📊 Per-Phase Game Report Performance (Opening, Middlegame, and Endgame)
- **100% dynamic phase detection (zero hardcoded move counts):** automatically detects where each phase begins and ends by analyzing real board positions using the Lichess `Divider` heuristic (major/minor count, back-rank development, and 2×2 board mixedness) enhanced with ECO theory continuity.
- **Clickable "Phase Performance" breakdown card:** displays accuracy %, move range, and performance badge (Book/Theory, Best, Excellent, Good, Inaccuracy, Mistake, or Blunder) separately for **White** and **Black** across Opening, Middlegame, and Endgame — highlighting the active phase and jumping to its first move on click.
- **Discreet phase dividers on the Evaluation Graph:** subtle dashed vertical markers and clean watermark labels (**Opening**, **Middlegame**, **Endgame**) right on the evaluation chart.
- **Retroactive support:** works seamlessly on both newly generated reports and already-saved game reports without needing re-analysis.

### ♟️ Chessboard & Preferences
- **Fixed stuck piece-selection dots:** cleared active square selection whenever the board position changes, preventing leftover legal-move dots (e.g. on `e2`) when stepping through moves or switching games.
- **Toggleable legal-move hints:** clearer setting in **Design Preferences** (*Show Legal Move Hints on Piece Click (Dots)*) to enable or disable legal-move destination dots anytime.

---

### 📦 Downloads
- **Windows Installer:** `BasyChess-Setup-1.8.1.exe`
- **Windows Portable:** `BasyChess-1.8.1-Portable.exe`
- **Linux AppImage:** `BasyChess-1.8.1-Linux.AppImage`
- **Linux Debian/Ubuntu:** `BasyChess-1.8.1-Linux.deb`
