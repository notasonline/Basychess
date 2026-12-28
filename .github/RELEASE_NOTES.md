# BasyChess v1.7.2 — Lendas Históricas + CyberFish & Blindagem Extra Anti-Alucinação / Historical Legends + CyberFish & Extra Anti-Hallucination Guards

---

## 🇧🇷 Português

Esta atualização traz **4 novos professores históricos clássicos** (mais o **CyberFish**) e reforça ainda mais as camadas anti-alucinação e de setas táticas do Professor IA.

### ♟️ Novo Elenco de 9 Professores (Lendas Históricas + CyberFish)
Para manter um catálogo 100% clássico, cultural e livre de uso de imagem de jogadores vivos ou marcas de terceiros, atualizamos o seletor de professores para um grid **3×3** com **9 personalidades**:
- **Novos retratos exclusivos no estilo BasyChess:**
  - **Alexander Alekhine** (*O Mestre do Ataque Dinâmico*)
  - **Paul Morphy** (*O Orgulho e a Tristeza do Xadrez*)
  - **Tigran Petrosian** (*Tigran de Ferro — Mestre da Profilaxia*)
  - **Mikhail Botvinnik** (*O Patriarca Científico*)
- **CyberFish** (*Motor Analítico 3600+ Elo* — novo nome e identidade própria para o modo puramente técnico).
- **Lendas mantidas:** **Mikhail Tal**, **Emanuel Lasker**, **José Raúl Capablanca** e **Bobby Fischer**.
- Migração automática e transparente para quem utilizava algum dos professores anteriores.

### 🛡️ 3 Novas Blindagens no Motor Anti-Alucinação e nas Setas
- **Cor matemática das casas dos bispos (Camadas 2 e 4):**
  - O Raio-X agora informa explicitamente a cor real das casas de cada bispo (ex.: *bispo branco de casas claras em `a4`*, *casas escuras em `e3`*).
  - O Verificador Factual (Camada 4) valida matematicamente `(coluna + fileira) % 2` e corrige silenciosamente qualquer inversão de cor de casa dita pela IA.
- **Validação estrita de xeque (`+`) e mate (`#`) (Camada 4):**
  - Se a IA escrever `+` ou `#` em um lance que não dá xeque/mate real (por exemplo, quando há uma peça bloqueando a diagonal), a Camada 4 detecta o xeque fantasma e aciona a autocorreção antes de exibir a resposta.
- **Setas mais limpas no tabuleiro e no Chat:**
  - Bloqueio matemático de setas apontando sobre peças da própria cor (ex.: `Qd2→Ne2`).
  - Ao perguntar sobre um lance alternativo no Chat (*"Por que não Bxc6?"*), caso a IA não emita setas válidas, o motor desenha automaticamente as setas exatas do lance candidato e da refutação adversária via `chess.js`.

---

## 🇺🇸 English

This release introduces **4 classic historical chess legends** (plus **CyberFish**) and hardens the AI Coach's anti-hallucination engine and tactical board arrows.

### ♟️ New 9-Coach Roster (Historical Legends + CyberFish)
To keep the coach lineup 100% classic and free of living-player likeness or third-party brand concerns, the Coach Picker has been updated to a clean **3×3** grid featuring **9 personalities**:
- **4 new custom BasyChess-style portraits:**
  - **Alexander Alekhine** (*Master of Dynamic Attack*)
  - **Paul Morphy** (*The Pride and Sorrow of Chess*)
  - **Tigran Petrosian** (*Iron Tigran — Master of Prophylaxis*)
  - **Mikhail Botvinnik** (*The Scientific Patriarch*)
- **CyberFish** (*3600+ Elo Analytical Engine* — clean custom identity for pure technical engine mode).
- **Continuing legends:** **Mikhail Tal**, **Emanuel Lasker**, **José Raúl Capablanca**, and **Bobby Fischer**.
- Seamless automatic migration for existing user preferences.

### 🛡️ 3 New Anti-Hallucination & Board Arrow Guards
- **Mathematical bishop square-color grounding (Layers 2 and 4):**
  - The Board X-Ray now explicitly states each bishop's exact square color (e.g., *white light-squared bishop on `a4`*, *dark-squared on `e3`*).
  - The Layer 4 Fact-Checker validates bishop square-color claims mathematically via `(file + rank) % 2` and silently self-corrects any mismatch.
- **Strict check (`+`) and checkmate (`#`) validation (Layer 4):**
  - Catches phantom checks/mates (e.g., writing `Bxc6+` when a piece blocks the diagonal) and triggers automatic self-correction before displaying the reply.
- **Cleaner board & chat candidate arrows:**
  - Blocks geometrically invalid arrows targeting squares occupied by friendly pieces (e.g., `Qd2→Ne2`).
  - When asking about an alternative move in Coach Chat (e.g., *"Why not Bxc6?"*), automatically falls back to exact `chess.js` arrows for the candidate move and opponent's reply if the LLM omits valid arrows.

---

### 📦 Downloads
- **Windows Installer:** `BasyChess-Setup-1.7.2.exe`
- **Windows Portable:** `BasyChess-1.7.2-Portable.exe`
- **Linux AppImage:** `BasyChess-1.7.2-Linux.AppImage`
- **Linux Debian/Ubuntu:** `BasyChess-1.7.2-Linux.deb`
