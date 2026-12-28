# BasyChess v1.7.1 — Hotfix de Desempenho e Estabilidade (Sem Loops após Relatório) / Performance & Stability Hotfix

---

## 🇧🇷 Português

Correção crítica de desempenho e estabilidade para o **Professor IA + Setas Táticas** introduzidos na v1.7.0, eliminando travamentos e reavaliações em loop ao navegar lances, testar variantes e escrever comentários após gerar o Relatório da Partida.

### ⚡ O que foi corrigido
- **Fim do loop infinito de renderização após o Relatório:**
  - `activeMainLineNodes` e `I18nProvider` agora são devidamente memoizados, evitando recriação de referências a cada render.
  - `handleUpdateCoachVisuals` compara as setas e círculos por conteúdo antes de atualizar o estado do tabuleiro, eliminando re-renderizações em cascata.
- **Fim dos loops de avaliação de variantes e chamadas duplicadas de IA:**
  - Os efeitos de avaliação ao vivo de variantes (`variationProbe`) e chat dinâmico agora dependem apenas de chaves primitivas (`id`, `fen`, `parentFen`), impedindo o reinício do Stockfish ao comentar lances ou alternar abas.
  - Trava de requisição em voo (`inFlightExplainKeyRef` e `fenProbeInFlight`) para nunca disparar chamadas simultâneas duplicadas para o mesmo lance.
- **Cálculo sob demanda (*lazy*) do Dossiê / Raio-X:**
  - `buildCoachDossier` (Raio-X geométrico + Filmes das Variantes da arquitetura de 5 camadas) agora roda com cache e sob demanda — apenas ao consultar a IA ou abrir o chat — deixando a navegação e os comentários instantâneos.
- **Cache e Semáforo do Stockfish no Servidor:**
  - Adicionado cache em memória (até 400 posições) e semáforo serializado (**máximo 1 processo Stockfish temporário por vez**) nas sondagens do Professor, eliminando gargalos de CPU/RAM.

---

## 🇺🇸 English

Critical performance and stability hotfix for the **v1.7.0 AI Coach + Board Arrows**, eliminating UI lag and repeated evaluation loops when navigating moves, exploring variations, or adding comments after generating a Game Report.

### ⚡ What was fixed
- **Eliminated infinite render loop after Game Reports:**
  - Memoized `activeMainLineNodes` and `I18nProvider` so reference identities stay stable across renders.
  - `handleUpdateCoachVisuals` now performs content-level comparison on arrows/circles before updating state, preventing cascading re-renders.
- **Stopped repeated variation probes & duplicate AI requests:**
  - Variation probing (`variationProbe`) and live board chat effects now depend strictly on primitive position keys (`id`, `fen`, `parentFen`), preventing Stockfish restarts while commenting.
  - Added in-flight deduplication guards (`inFlightExplainKeyRef` and `fenProbeInFlight`) so duplicate concurrent AI or Stockfish requests are never fired for the same move.
- **On-demand (lazy) Dossier / Board X-Ray computation:**
  - `buildCoachDossier` (5-layer Board X-Ray + PV Movies) is now lazily computed and cached only when requesting AI explanations or chatting, keeping move navigation and commenting instant.
- **Server-side Stockfish Probe Cache & Semaphore:**
  - Added a 400-FEN server cache and serialized semaphore (**at most 1 temporary native Stockfish probe process at a time**) to prevent CPU/RAM spikes.

---

### 📦 Downloads
- **Windows Installer:** `BasyChess-Setup-1.7.1.exe`
- **Windows Portable:** `BasyChess-1.7.1-Portable.exe`
- **Linux AppImage:** `BasyChess-1.7.1-Linux.AppImage`
- **Linux Debian/Ubuntu:** `BasyChess-1.7.1-Linux.deb`
