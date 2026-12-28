# BasyChess v1.7.0 — Motor Anti-Alucinação em 5 Camadas + Setas Táticas do Professor / 5-Layer Anti-Hallucination Engine + Coach Board Arrows

---

## 🇧🇷 Português

Esta atualização transforma o **Professor IA do BasyChess** em um treinador realmente confiável, combinando o rigor factual do **Stockfish** e do **`chess.js`** com a didática das IAs (Gemini, OpenAI, Claude, Groq, DeepSeek, Ollama e LM Studio) — além de desenhar **setas e círculos táticos validados geometricamente** diretamente no tabuleiro.

### 🛡️ Arquitetura Anti-Alucinação em 5 Camadas
Para eliminar erros clássicos de LLMs no xadrez (inventar peças inexistentes, sugerir lances ilegais ou "ver" táticas que não existem na posição), toda explicação e resposta de chat agora passa por 5 camadas integradas:

1. **Camada 1 — Filme Passo a Passo das Variantes (`simulatePvMovie`)**
   - Antes mesmo de consultar a IA, o BasyChess simula lance a lance em `chess.js` a melhor linha do Stockfish e a refutação do erro, descrevendo explicitamente qual peça sai de qual casa, o que captura, se dá xeque/mate e o balanço material exato. A IA não precisa "adivinhar" o tabuleiro mentalmente.
2. **Camada 2 — Raio-X Geométrico do Tabuleiro + Ameaça de Lance Nulo (`buildBoardXRay`)**
   - Gera um mapa estruturado e determinístico da posição real: peças penduradas, quem ataca e quem defende cada peça, cravadas, estrutura de peões, segurança dos reis e a ameaça tática imediata via *null-move* (o que o adversário faria se jogasse de novo).
3. **Camada 3 — Prompt Estrito de Ancoragem Factual + Baixa Temperatura (`0.18`)**
   - A IA recebe uma lista branca de lances verificados, o Raio-X completo e os filmes das linhas, operando em temperatura reduzida (`0.18`) para priorizar precisão enxadrística sem perder o tom didático do grande mestre escolhido.
4. **Camada 4 — Verificador Factual Pós-Geração com Autocorreção Silenciosa (`verifyCoachResponseFacts`)**
   - Depois que a IA escreve a resposta, um auditor determinístico em `chess.js` varre o texto verificando se cada peça citada realmente existe na casa informada e se os lances mencionados são legais. Se detectar qualquer contradição factual, dispara **1 reescrita silenciosa corretiva** antes de exibir o texto ao usuário.
5. **Camada 5 — Tool Calling Nativo com Motor Local (Stockfish + `chess.js`)**
   - O Professor IA pode chamar ferramentas reais durante o raciocínio em múltiplos provedores (Gemini, OpenAI, Claude, Groq, DeepSeek, Ollama e LM Studio, com *fallback* automático para modelos locais sem suporte a tools):
     - `simular_sequencia` — testa uma sequência de lances em `chess.js` e retorna o filme exato;
     - `raio_x_posicao` — inspeciona ataques, defesas e peças soltas em qualquer posição simulada;
     - `avaliar_posicao_stockfish` — consulta o Stockfish local instalado no BasyChess;
     - `avaliar_lance_alternativo` — avalia lances candidatos ("e se eu jogasse X?") com cálculo real.

### ↗️ Setas e Círculos Táticos do Professor no Tabuleiro
- **Visualização tática automática:** o Professor destaca ideias, ameaças, melhores lances e refutações com setas (verde, amarela, vermelha) e círculos diretamente no tabuleiro — tanto no modo Offline quanto no modo IA e no chat dinâmico.
- **Validador Geométrico de Setas (`validateCoachVisuals`):** todas as setas emitidas pela IA passam por verificação geométrica real no `chess.js` (origem com peça real, movimento compatível com a peça e trajetória livre de bloqueios). Qualquer seta impossível é bloqueada automaticamente, com *fallback* instantâneo para as setas exatas do motor.
- **Controle discreto (`↗`):** botão dedicado no card do Professor para ativar/desativar as setas quando quiser. As marcações do Professor são temporárias e nunca poluem nem alteram o seu PGN.
- **Selo de verificação:** o card exibe `✓ Verificado` / `✓ Verificado · Stockfish` indicando que a explicação passou pelas camadas de validação factual.

---

## 🇺🇸 English

This release upgrades the **BasyChess AI Coach** into a grounded, trustworthy chess trainer by combining deterministic **Stockfish** and **`chess.js`** verification with LLM clarity (Gemini, OpenAI, Claude, Groq, DeepSeek, Ollama, and LM Studio) — plus **geometrically validated tactical arrows and circles** drawn directly on the board.

### 🛡️ 5-Layer Anti-Hallucination Architecture
To eliminate classic LLM chess hallucinations (phantom pieces, illegal moves, or invented tactics), every AI explanation and chat reply now passes through 5 integrated layers:

1. **Layer 1 — Step-by-Step PV Line Movies (`simulatePvMovie`)**
   - Before calling the LLM, BasyChess pre-simulates both Stockfish's best line and the refutation move-by-move in `chess.js`, narrating exact piece movements, captures, checks/mates, and material swings so the model never has to hallucinate board states.
2. **Layer 2 — Geometric Board X-Ray + Null-Move Threat Scan (`buildBoardXRay`)**
   - Computes a deterministic tactical snapshot of the position: hanging pieces, exact attackers/defenders, pins, king safety, pawn structure, and immediate null-move threats.
3. **Layer 3 — Strict Grounding Prompt + Low Temperature (`0.18`)**
   - Grounds the model with the verified Board X-Ray, PV movies, and an allowed-moves whitelist at low temperature (`0.18`) to maximize chess accuracy while keeping explanations clear and engaging.
4. **Layer 4 — Post-Generation Fact-Checker with Silent Self-Correction (`verifyCoachResponseFacts`)**
   - Audits generated explanations against `chess.js` to catch nonexistent pieces on cited squares or illegal move claims. If an error is found, BasyChess automatically runs **1 silent self-correction pass** before displaying the answer.
5. **Layer 5 — Native Multi-Provider Tool Calling (Stockfish + `chess.js`)**
   - Enables the AI Coach to invoke real chess tools on demand across Gemini, OpenAI, Claude, Groq, DeepSeek, Ollama, and LM Studio (with automatic fallback for local models without tool support):
     - `simular_sequencia` — simulates any move sequence in `chess.js`;
     - `raio_x_posicao` — runs a full tactical X-Ray on any simulated position;
     - `avaliar_posicao_stockfish` — evaluates positions live using your local Stockfish engine;
     - `avaliar_lance_alternativo` — tests alternative candidate moves with real engine calculation.

### ↗️ Coach Tactical Board Arrows & Circles
- **Automatic visual coaching:** highlights best moves, follow-up threats, refutations, and target squares directly on the board across Offline V2, Deep AI explanations, and interactive chat.
- **Geometric Arrow Validator (`validateCoachVisuals`):** every AI-emitted arrow is strictly verified against real `chess.js` piece placement, piece movement geometry, and ray obstructions. Impossible arrows are automatically rejected with instant fallback to exact deterministic engine arrows.
- **One-click toggle (`↗`):** turn Coach arrows on or off anytime right from the Coach card. Coach arrows are temporary visual overlays and never modify your PGN annotations.
- **Verification badge:** displays `✓ Verified` / `✓ Verified · Stockfish` so you know the explanation passed factual validation.

---

### 📦 Downloads
- **Windows Installer:** `BasyChess-Setup-1.7.0.exe`
- **Windows Portable:** `BasyChess-1.7.0-Portable.exe`
- **Linux AppImage:** `BasyChess-1.7.0-Linux.AppImage`
- **Linux Debian/Ubuntu:** `BasyChess-1.7.0-Linux.deb`
