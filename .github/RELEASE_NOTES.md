# BasyChess v1.8.0 — Biblioteca de Estudos com Pastas Coloridas, Contagem de Material, Títulos em Lote e Controle do Mouse / Colorful Study Folders, Board Material Counter, Bulk Player Titles & Mouse Wheel Toggle

---

## 🇧🇷 Português

Atualização guiada diretamente pelo feedback da comunidade, trazendo organização profissional na biblioteca de estudos, contagem limpa de material no tabuleiro, edição de títulos de jogadores no motor C++20 e maior controle de navegação.

### 📚 Biblioteca de Estudos Completa (Pastas Coloridas, Renomeação e Reordenação)
- **Pastas expansíveis em árvore vertical:** crie pastas clicando em **+ Nova Pasta** através de uma caixa de diálogo dedicada para escolher **nome** e **cor** (8 cores com prévia ao vivo). Clique em qualquer pasta para expandir ou recolher seus estudos.
- **Reordenação completa de pastas e estudos:** reordene tanto as pastas quanto os estudos arrastando pela alça (*drag-and-drop*) ou usando os botões `↑` / `↓`. Você também pode arrastar qualquer estudo diretamente para cima de uma pasta para movê-lo (ou para *Sem pasta*).
- **Editar títulos depois de importar:** renomeie o título e a descrição de qualquer estudo já importado (incluindo estudos do Lichess) e **renomeie individualmente cada capítulo** dentro do estudo (com sincronização imediata na barra de capítulos da aba Análise).
- **Exclusão segura e busca rápida:** excluir uma pasta nunca apaga os estudos dentro dela (eles voltam para *Sem pasta*), e a barra de busca expande automaticamente as pastas com resultados.

### ♟️ Contagem de Material no Tabuleiro (Estilo Lichess — Diferença Líquida)
- Exibe de forma limpa e discreta apenas a **diferença líquida de peças** (silhuetas SVG compactas) + saldo **`+N`** diretamente na barra de cada jogador — sem criar barras extras nem reduzir o tamanho do tabuleiro.
- Funciona automaticamente em todos os modos (**Análise, Jogar contra Engine, Relatório, Estudos e Modo Foco**) e acompanha a rotação do tabuleiro.
- Pode ser ativada ou desativada em **Design → Preferências do Tabuleiro**.

### 🏆 Editar Jogadores Atribuindo Títulos na Base C++20 (`.bc4`)
- O modal **Editar / Padronizar Jogador** agora permite atribuir, alterar ou remover títulos (`GM`, `IM`, `FM`, `CM`, `NM`, `WGM`, `WIM`, `WFM`, `WCM` ou *Sem título*) em **todas as partidas** de um jogador diretamente no motor nativo C++20 (`index.bc4` + tags PGN), inclusive mantendo o mesmo nome.
- Os títulos atualizados passam a refletir imediatamente na Base de Dados, nos Filtros BasyChess (`Só GM`, `GM/IM`), na aba Jogadores e nas barras do tabuleiro.

### 🖱️ Rolagem com a Rodinha do Mouse Opcional no Tabuleiro
- Nova opção **“Passar Lances com a Rodinha do Mouse”** (ativada por padrão), configurável tanto em **Design** quanto diretamente no modal de **Atalhos** — ideal para quem usa touchpad sensível ou prefere navegar apenas pelo teclado.

### 🌐 Página Web Oficial Atualizada
- Site oficial em `https://notasonline.github.io/Basychess/` atualizado com as descrições das novas funcionalidades e uma nova seção bilíngue de **Histórico de Versões (Changelog)**.

---

## 🇺🇸 English

Community-driven update introducing full Study Library organization with colorful collapsible folders, Lichess-style net material counting on the board, bulk player title editing in the C++20 database core, and configurable mouse-wheel navigation.

### 📚 Complete Studies Library (Colorful Folders, Renaming & Reordering)
- **Vertical expandable folder tree:** create custom folders via a clean dialog choosing both **name** and **color** (8 curated colors with live preview). Click any folder row to expand or collapse its studies.
- **Full folder & study reordering:** reorder both folders and studies via drag-and-drop handles or `↑` / `↓` buttons, and drag any study directly onto a folder to move it (or onto *Unfiled*).
- **Post-import editing:** edit the title and description of any imported study (including Lichess studies) and **rename individual chapters** inside any study (instantly synced with the Analysis tab's chapter bar).
- **Safe deletion & quick search:** deleting a folder never deletes its studies (they safely move back to *Unfiled*), and searching automatically expands matching folders.

### ♟️ Clean Net Material Counter on the Board (Lichess Style)
- Shows only the **net piece surplus** (crisp compact SVG silhouettes) plus the **`+N`** advantage directly inside each player bar — zero extra vertical clutter across **Analysis, Play vs Engine, Game Reports, Studies, and Focus Mode**.
- Automatically flips with the board and can be toggled anytime in **Design → Board Preferences**.

### 🏆 Bulk Player Title Assignment in the C++20 Core (`.bc4`)
- The **Edit / Normalize Player** modal now lets you assign, update, or clear player titles (`GM`, `IM`, `FM`, `CM`, `NM`, `WGM`, `WIM`, `WFM`, `WCM`, or *No title*) across **all matching games** in milliseconds inside the native C++20 engine (`index.bc4` + PGN headers) — even while keeping the player's name unchanged.

### 🖱️ Optional Mouse-Wheel Board Navigation
- Added a **“Scroll Mouse Wheel on Board to Step Moves”** toggle (enabled by default) available in both **Design Preferences** and the **Shortcuts** modal.

### 🌐 Updated Official Website
- Updated `https://notasonline.github.io/Basychess/` with the new features and a new bilingual **Release Changelog** section.

---

### 📦 Downloads
- **Windows Installer:** `BasyChess-Setup-1.8.0.exe`
- **Windows Portable:** `BasyChess-1.8.0-Portable.exe`
- **Linux AppImage:** `BasyChess-1.8.0-Linux.AppImage`
- **Linux Debian/Ubuntu:** `BasyChess-1.8.0-Linux.deb`
