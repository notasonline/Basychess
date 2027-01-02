(() => {
  const REPO = "notasonline/Basychess";
  const FALLBACK_VERSION = "v1.8.1";
  const FALLBACK_CLEAN = "1.8.1";

  /**
   * Release History displayed in the #changelog section.
   * Add new releases at the TOP of this array on every future update!
   */
  const CHANGELOG_ENTRIES = [
    {
      version: "v1.8.1",
      datePt: "Janeiro de 2027",
      dateEn: "January 2027",
      latest: true,
      titlePt: "Desempenho por Fase no Relatório (Abertura, Meio-jogo e Final) e Sugestões Opcionais no Tabuleiro",
      titleEn: "Per-Phase Game Report Performance (Opening, Middlegame, Endgame) and Optional Legal Move Hints",
      summaryPt:
        "O Relatório da Partida agora avalia dinamicamente o desempenho de Brancas e Pretas em cada fase do jogo com ícones, precisão (%) e divisores no gráfico de avaliação — além de melhorias na usabilidade do tabuleiro.",
      summaryEn:
        "Game Reports now dynamically evaluate White and Black performance across Opening, Middlegame, and Endgame with accuracy %, badges, and evaluation graph dividers — plus cleaner board selection controls.",
      itemsPt: [
        "<strong>Desempenho por Fase (Abertura, Meio-jogo e Final):</strong> segmentação 100% dinâmica baseada na posição real do tabuleiro (heurística Divider do Lichess + continuidade de teoria ECO), com card clicável exibindo precisão (%), ícones de classificação e intervalo de lances para Brancas e Pretas.",
        "<strong>Divisores discretos no Gráfico de Avaliação:</strong> linhas tracejadas verticais com marcação sutil de Abertura, Meio-jogo e Final direto sobre a curva do gráfico, compatível inclusive com relatórios já salvos na base.",
        "<strong>Tabuleiro mais limpo e configurável:</strong> corrigida a seleção presa ao navegar entre lances ou trocar de partida e aprimorada a opção de ativar/desativar as bolinhas de sugestão de casas legais nas configurações.",
      ],
      itemsEn: [
        "<strong>Per-Phase Performance (Opening, Middlegame, Endgame):</strong> 100% dynamic phase detection from real board positions (Lichess Divider heuristic + ECO theory continuity), featuring a clickable card with accuracy %, performance icons, and move ranges for both sides.",
        "<strong>Discreet Evaluation Graph phase dividers:</strong> subtle vertical dashed lines and clean Opening, Middlegame, and Endgame labels directly on the chart — working retroactively on previously saved reports too.",
        "<strong>Cleaner, toggleable board hints:</strong> fixed leftover piece-selection dots when stepping through moves or switching games, and clarified the setting to toggle legal-move destination dots on or off.",
      ],
    },
    {
      version: "v1.8.0",
      datePt: "Janeiro de 2027",
      dateEn: "January 2027",
      latest: false,
      titlePt: "Biblioteca de Estudos com Pastas, Contagem de Material, Títulos em Lote e Controle do Mouse",
      titleEn: "Study Folders & Renaming, Board Material Counter, Bulk Player Titles and Mouse Wheel Toggle",
      summaryPt:
        "Atualização guiada diretamente pelo feedback da comunidade, trazendo organização completa na biblioteca de estudos, contagem visual de material no tabuleiro, atribuição de títulos de jogadores no motor C++20 e maior controle de navegação.",
      summaryEn:
        "Community-driven update introducing full Study Library organization with folders and renaming, Lichess-style net material counting on the board, bulk player title editing in the C++20 core, and configurable mouse-wheel navigation.",
      itemsPt: [
        "<strong>Biblioteca de Estudos completa:</strong> crie pastas coloridas expansíveis em árvore vertical (com caixa de diálogo para nome e cor), reordene pastas e estudos arrastando ou com botões ↑/↓, edite títulos e descrições de estudos já importados, renomeie cada capítulo individualmente e use a busca rápida.",
        "<strong>Contagem de material no tabuleiro (estilo Lichess):</strong> diferença líquida limpa de peças e saldo (+N) exibidos diretamente na barra de cada jogador em todos os modos (Análise, Jogar vs Engine, Estudos e Modo Foco), com opção de ativar/desativar nas configurações.",
        "<strong>Atribuir e editar títulos de jogadores na Base C++20:</strong> agora é possível definir ou remover títulos (GM, IM, FM, CM, NM, WGM, WIM, WFM, WCM) em todas as partidas de um jogador diretamente no modal de Editar/Padronizar Jogador, mesmo sem alterar o nome.",
        "<strong>Rolagem do mouse opcional no tabuleiro:</strong> nova configuração em Design e no modal de Atalhos para ativar ou desativar o avanço/recuo de lances pela rodinha do mouse sobre o tabuleiro.",
      ],
      itemsEn: [
        "<strong>Complete Studies Library:</strong> create colorful collapsible folders in a vertical tree (with a clean name + color dialog), reorder both folders and studies via drag-and-drop or ↑/↓ buttons, edit study titles and descriptions after import, rename individual chapters, and search quickly.",
        "<strong>Clean board material counter (Lichess style):</strong> compact net piece surplus icons and +N balance integrated cleanly into the player bars across Analysis, Play vs Engine, Studies, and Focus Mode, with a toggle in Board Preferences.",
        "<strong>Bulk player title editing in C++20 (.bc4):</strong> assign or clear player titles (GM, IM, FM, CM, NM, WGM, WIM, WFM, WCM) across all matching games right inside the Edit/Normalize Player modal — even while keeping the same player name.",
        "<strong>Optional mouse-wheel board navigation:</strong> new setting in Design Preferences and the Shortcuts modal to toggle stepping through moves when scrolling the mouse wheel over the chessboard.",
      ],
    },
  ];

  const SHOWCASE_ITEMS = [
    {
      src: "screenshots/analysis.png",
      titlePt: "Análise Profissional com Multi-PV e Setas Coloridas",
      descPt:
        "Avalie qualquer posição em tempo real com Stockfish embutido ou qualquer engine UCI nativa (incluindo duas engines simultâneas com cores de seta distintas), barra de avaliação, indicadores de qualidade e variantes aninhadas.",
      titleEn: "Pro Multi-PV Analysis with Ranked Board Arrows",
      descEn:
        "Analyze any position live with built-in Stockfish or any local UCI engine (including two simultaneous engines with distinct arrow colors), eval bar, color-coded position indicators, and nested variations.",
    },
    {
      src: "screenshots/coach.png",
      titlePt: "Professor Híbrido + Setas Táticas Validadas no Tabuleiro",
      descPt:
        "Ao revisar os lances do relatório, o Professor explica a ideia tática ou o motivo exato do erro e desenha setas verdes e vermelhas verificadas geometricamente no chess.js — com modo Offline V2 instantâneo ou IA em 5 camadas.",
      titleEn: "Hybrid Coach + Geometrically Validated Board Arrows",
      descEn:
        "While reviewing report moves, the Coach explains the exact tactical motif or mistake and draws chess.js-verified green and red arrows directly on the board — in instant Offline V2 mode or 5-layer AI mode.",
    },
    {
      src: "screenshots/report.png",
      titlePt: "Relatório Completo da Partida com Precisão e Gráfico Interativo",
      descPt:
        "Descubra a precisão (%) e o Elo estimado de Brancas e Pretas, navegue pelo gráfico de avaliação com mini-tabuleiro ao passar o mouse e clique em qualquer classificação (Brilhante, Grande Lance, Chance Perdida, Blunder) para saltar direto ao lance.",
      titleEn: "Full Game Report with Accuracy and Interactive Eval Graph",
      descEn:
        "See White and Black accuracy %, estimated Elo, interactive eval graph with mini-board hover preview, and a clickable classification table (Brilliant, Great, Miss, Blunder) to cycle straight through key moments.",
    },
    {
      src: "screenshots/database.png",
      titlePt: "Base de Dados Nativa em C++20 com Filtros BasyChess",
      descPt:
        "Gerencie milhões de partidas com velocidade instantânea no formato .bc4. Filtre por jogador, Elo mínimo, títulos (GM/IM), abertura/ECO, posição exata no tabuleiro ou importe bases públicas de Grandes Mestres em um clique.",
      titleEn: "Native C++20 Database Engine with BasyChess Filters",
      descEn:
        "Manage millions of games instantaneously in compact .bc4 format. Filter by player, Elo rating, title (GM/IM), ECO opening, exact board position, or download curated Grandmaster databases directly inside the app.",
    },
    {
      src: "screenshots/openings.png",
      titlePt: "Árvore de Aberturas com Livro ECO (12.000+ Linhas)",
      descPt:
        "Explore estatísticas de Brancas, Empates e Pretas direto da sua base local, Lichess Mestres, Lichess 2000+ ou livros Polyglot (.bin), com identificação automática da abertura, performance de Elo e partidas de referência.",
      titleEn: "Opening Tree with Full 12,000+ Line ECO Book",
      descEn:
        "Explore White/Draw/Black win bars from your local database, Lichess Masters, Lichess 2000+, or Polyglot (.bin) books with automatic opening detection, performance ratings, and instant reference games.",
    },
    {
      src: "screenshots/personas.png",
      titlePt: "Seletor de 9 Professores Históricos e Motores de IA",
      descPt:
        "Escolha entre 9 personalidades (Tal, Lasker, Capablanca, Fischer, Alekhine, Paul Morphy, Petrosian, Botvinnik e CyberFish) e alterne livremente entre Offline V2, Gemini, ChatGPT, Claude, Groq, DeepSeek ou Ollama 100% local.",
      titleEn: "9 Historical Legends Coach Picker and AI Providers",
      descEn:
        "Choose from 9 coaches (Tal, Lasker, Capablanca, Fischer, Alekhine, Paul Morphy, Petrosian, Botvinnik, and CyberFish) and switch seamlessly between Offline V2, Gemini, ChatGPT, Claude, Groq, DeepSeek, or 100% local Ollama.",
    },
  ];

  const TRANSLATIONS = {
    pt: {
      "nav.showcase": "Capturas",
      "nav.coach": "Professor IA",
      "nav.features": "Recursos",
      "nav.changelog": "Novidades",
      "nav.download": "Download",
      "nav.downloadBtn": "Baixar Grátis",
      "changelog.eyebrow": "HISTÓRICO DE ATUALIZAÇÕES",
      "changelog.title": "Novidades de cada versão",
      "changelog.subtitle":
        "O BasyChess evolui constantemente com feedback real de jogadores e treinadores. Acompanhe o que há de novo em cada lançamento.",
      "changelog.viewRelease": "Ver Release no GitHub →",
      "hero.badgeText": "100% Gratuito, Offline e Open-Source",
      "hero.title":
        'Sua central profissional de <span class="gradient-text">base de dados, análise e treino de xadrez</span>',
      "hero.subtitle":
        "Motor nativo em C++20 para milhões de partidas, análise simultânea com múltiplas engines UCI, relatórios completos de precisão e um Professor IA blindado por 5 camadas anti-alucinação — tudo rodando localmente no Windows e no Linux.",
      "hero.downloadWindows": "Baixar para Windows",
      "hero.downloadLinux": "Baixar para Linux",
      "hero.allPlatforms": "Windows Portátil e Linux",
      "hero.viewGithub": "Código no GitHub →",
      "hero.stat1": "Bases milionárias (.bc4)",
      "hero.stat2": "Linhas de aberturas ECO",
      "hero.stat3Val": "5 Camadas",
      "hero.stat3": "Professor IA anti-alucinação",
      "hero.stat4": "100% local e gratuito",
      "hero.windowTitle": "BasyChess — Análise Multi-PV + Stockfish",
      "coach.offlinePill": "Offline V2 (Grátis)",
      "showcase.eyebrow": "PRINTS REAIS DO APLICATIVO",
      "showcase.title": "Veja o BasyChess em ação em cada módulo",
      "showcase.subtitle":
        "Todas as capturas abaixo são telas reais do aplicativo rodando localmente. Clique em cada aba para explorar ou clique na imagem para abrir em tela cheia.",
      "showcase.zoomHint": "Clique para ampliar",
      "showcase.fullscreen": "Tela Cheia",
      "tabs.analysis": "Análise e Engines",
      "tabs.coach": "Professor IA e Setas",
      "tabs.report": "Relatório Completo",
      "tabs.database": "Base de Dados C++20",
      "tabs.openings": "Árvore de Aberturas",
      "tabs.personas": "9 Professores",
      "coach.eyebrow": "EXCLUSIVO NO BASYCHESS",
      "coach.title": "Professor Híbrido em 5 Camadas Anti-Alucinação",
      "coach.subtitle":
        "Esqueça IAs que inventam peças ou sugerem lances ilegais. O Professor do BasyChess combina o rigor matemático do Stockfish e do chess.js com explicações humanas didáticas — no modo Offline V2 gratuito ou conectado à sua IA favorita (incluindo Ollama 100% local).",
      "layers.l1Title": "Filme Passo a Passo das Variantes",
      "layers.l1Desc":
        "Antes de consultar a IA, o motor pré-simula lance a lance a melhor linha do Stockfish e a refutação do erro, narrando capturas, xeques e trocas materiais reais.",
      "layers.l2Title": "Raio-X Geométrico + Lance Nulo",
      "layers.l2Desc":
        "Mapeia peças soltas, atacantes e defensores, cravadas ativas, cor matemática das casas dos bispos, segurança dos reis e ameaças imediatas via null-move.",
      "layers.l3Title": "Ancoragem Factual + Temp. 0.18",
      "layers.l3Desc":
        "O modelo recebe lista branca de lances verificados e o dossiê completo em temperatura baixa para priorizar precisão enxadrística com clareza didática.",
      "layers.l4Title": "Verificador Factual Pós-Geração",
      "layers.l4Desc":
        "Audita cada peça citada, cor de casa de bispo, legalidade de lances e sinais de xeque (+) e mate (#). Se detectar qualquer erro, executa autocorreção silenciosa.",
      "layers.l5Title": "Tool Calling com Stockfish + Validador Geométrico de Setas",
      "layers.l5Desc":
        "A IA chama ferramentas reais durante o raciocínio (simular sequências, consultar Stockfish local e avaliar lances alternativos do chat) e cada seta desenhada no tabuleiro é validada geometricamente no chess.js.",
      "coach.providersLabel": "Motores compatíveis:",
      "coach.personasTitle": "Escolha entre 9 Professores: Lendas Históricas e CyberFish",
      "coach.personasSubtitle":
        "Cada professor traz retrato exclusivo, nome e estilo didático próprio nas explicações com IA — além de chat interativo em tempo real enquanto você testa variantes no tabuleiro.",
      "personas.talRole": "O Mago de Riga",
      "personas.talStyle": "Iniciativa, tática criativa, sacrifícios e ataque ao rei.",
      "personas.laskerRole": "O Filósofo do Tabuleiro",
      "personas.laskerStyle": "Pragmatismo, luta psicológica e problemas práticos.",
      "personas.capaRole": "A Máquina de Xadrez",
      "personas.capaStyle": "Clareza cristalina, harmonia e técnica de finais.",
      "personas.fischerRole": "Precisão Implacável",
      "personas.fischerStyle": "Objetividade absoluta, atividade e luta sem medo.",
      "personas.alekhineRole": "O Mestre do Ataque Dinâmico",
      "personas.alekhineStyle": "Energia dinâmica, combinações profundas e iniciativa.",
      "personas.morphyRole": "O Orgulho e a Tristeza do Xadrez",
      "personas.morphyStyle": "Desenvolvimento rápido, linhas abertas e ataque clássico.",
      "personas.petrosianRole": "Tigran de Ferro",
      "personas.petrosianStyle": "Profilaxia, defesa impenetrável e controle posicional.",
      "personas.botvinnikRole": "O Patriarca Científico",
      "personas.botvinnikStyle": "Estratégia estrutural, método científico e finais.",
      "personas.cyberRole": "Motor Analítico 3600+ Elo",
      "personas.cyberStyle": "100% objetivo, técnico, direto aos fatos e variantes.",
      "features.eyebrow": "ECOSSISTEMA COMPLETO",
      "features.title": "Tudo o que um jogador sério precisa em um único app",
      "features.subtitle":
        "Projetado para substituir a necessidade de alternar entre vários sites e softwares pagos — rápido, leve e 100% local.",
      "feat.dbTitle": "Motor C++20 para Milhões de Partidas",
      "feat.dbDesc":
        "Armazenamento binário ultrarrápido (.bc4) capaz de indexar bases multi-GB com busca por posição exata, estrutura de peões, jogadores, Elo, títulos (GM/IM/FM), ano e código ECO.",
      "feat.engineTitle": "Multi-PV e Duas Engines Simultâneas",
      "feat.engineDesc":
        "Rode o Stockfish embutido, baixe novas engines direto do app ou adicione qualquer executável UCI (Stockfish, Patricia, etc.) com configuração de opções UCI, comparação simultânea e setas de cores distintas.",
      "feat.reportTitle": "Relatório Completo da Partida",
      "feat.reportDesc":
        "Precisão % geral e por fase (Abertura, Meio-jogo e Final com ícones), Elo estimado, gráfico interativo com divisores de fase e mini-tabuleiro ao passar o mouse, e tabela clicável de lances (Brilhante !!, Grande Lance !, Chance Perdida ×, Blunder ??).",
      "feat.treeTitle": "Árvore de Aberturas e Livro ECO (12k+)",
      "feat.treeDesc":
        "Explore estatísticas de vitória/empate/derrota da sua base local, Lichess Mestres, Lichess 2000+ ou livros Polyglot (.bin), com identificação automática de mais de 12.000 linhas de aberturas.",
      "feat.dossierTitle": "Dossiê e Edição de Jogadores com Títulos",
      "feat.dossierDesc":
        "Analise o repertório de qualquer jogador de Brancas e Pretas, padronize grafias duplicadas e atribua ou edite títulos (GM, IM, FM, CM, NM, WGM/WIM/WFM/WCM) em lote diretamente no motor C++20.",
      "feat.notationTitle": "Notação Profissional e Contagem de Material",
      "feat.notationDesc":
        "Variantes aninhadas indentadas, seletor interativo em bifurcações, contagem limpa de material (diferença líquida + saldo no tabuleiro), comentários rápidos (c), NAGs, setas, Ctrl+Z e Ctrl+C/Ctrl+V de PGN.",
      "feat.studiesTitle": "Estudos, Pastas e Livros PGN",
      "feat.studiesDesc":
        "Importe livros em PGN ou estudos do Lichess, organize tudo em pastas personalizadas, edite títulos de estudos e capítulos, reordene arrastando ou com botões, troque capítulos na Análise e ajuste a fonte (A- / A+).",
      "feat.trainerTitle": "Treinador de Aberturas e Repertórios",
      "feat.trainerDesc":
        "Monte e pratique suas próprias linhas de abertura no modo treino interativo, com alertas visuais de erro, dicas sob demanda e revisão focada nas variantes onde você mais erra.",
      "feat.playTitle": "Jogar contra a Engine + Tablebase Syzygy",
      "feat.playDesc":
        "Jogue partidas de treino contra qualquer engine instalada com Elo personalizado ou força máxima, relógios e pré-lances. Ative a Tablebase Syzygy por caixa de seleção para não dar spoiler nos finais.",
      "feat.importTitle": "Importação Direta e Bases Públicas",
      "feat.importDesc":
        "Importe suas partidas do Chess.com e Lichess com filtros de data e ritmo, ou baixe bases públicas curadas de Grandes Mestres e Campeões Mundiais diretamente dentro do BasyChess.",
      "feat.uiTitle": "Modo Foco e Interface Personalizável",
      "feat.uiDesc":
        "Modo Foco com tabuleiro ampliado, múltiplas abas, blocos arrastáveis na análise, temas claro/escuro, contagem de material, sugestão de casas legais (bolinhas) e rolagem pelo mouse opcionais, sons e atalhos configuráveis.",
      "feat.updateTitle": "Bilíngue (PT/EN) e Atualizador Integrado",
      "feat.updateDesc":
        "Interface e dicionário de aberturas completos em Português e Inglês, além de verificador e instalador de atualizações direto do GitHub Releases integrado dentro do próprio aplicativo.",
      "download.eyebrow": "DOWNLOAD DIRETO",
      "download.title": "Baixe o BasyChess gratuitamente",
      "download.subtitle":
        "Links diretos sempre sincronizados com a versão mais recente publicada no GitHub Releases. Sem anúncios, sem assinatura e 100% offline.",
      "download.recommended": "Recomendado",
      "download.noInstall": "Sem instalação",
      "download.universal": "Universal",
      "download.nativePkg": "Pacote Nativo",
      "download.winSetupTitle": "Instalador Windows",
      "download.winSetupDesc":
        "Instalação tradicional com atalhos no Menu Iniciar e Área de Trabalho, suporte ao atualizador automático e desinstalador limpo.",
      "download.winPortableTitle": "Windows Portátil",
      "download.winPortableDesc":
        "Arquivo executável único — basta baixar e abrir direto, sem precisar instalar nem de permissão de administrador.",
      "download.linuxAppImageDesc":
        "Funciona na maioria das distribuições Linux modernas (Ubuntu, Fedora, Arch, Mint, Pop!_OS). Dê permissão de execução e abra.",
      "download.linuxDebDesc":
        "Pacote nativo para Ubuntu, Debian, Linux Mint e derivados — integra-se ao menu de aplicativos do sistema.",
      "download.btnWinSetup": "Baixar Instalador (.exe)",
      "download.btnWinPortable": "Baixar Portátil (.exe)",
      "download.btnLinuxAppImage": "Baixar AppImage",
      "download.btnLinuxDeb": "Baixar Pacote (.deb)",
      "download.releaseBoxTitle": "Código aberto, auditável e atualizado continuamente no GitHub",
      "download.releaseBoxDesc":
        "Acompanhe o histórico completo de versões, notas de atualização, código-fonte em C++20/TypeScript ou abra uma issue para sugerir melhorias.",
      "download.allReleases": "Ver todos os Releases",
      "download.openGithub": "Abrir Repositório no GitHub",
      "footer.tagline": "Software desktop gratuito e open-source para análise e estudo de xadrez.",
      "footer.issues": "Sugestões e Bugs",
    },
    en: {
      "nav.showcase": "Screenshots",
      "nav.coach": "AI Coach",
      "nav.features": "Features",
      "nav.changelog": "Changelog",
      "nav.download": "Download",
      "nav.downloadBtn": "Download Free",
      "changelog.eyebrow": "RELEASE HISTORY",
      "changelog.title": "What's new in each version",
      "changelog.subtitle":
        "BasyChess evolves continuously with real feedback from tournament players and coaches. Follow every release highlight below.",
      "changelog.viewRelease": "View GitHub Release →",
      "hero.badgeText": "100% Free, Offline and Open-Source",
      "hero.title":
        'Your modern desktop hub for <span class="gradient-text">chess databases, analysis and training</span>',
      "hero.subtitle":
        "Native C++20 database engine built for millions of games, simultaneous dual UCI engine analysis, full accuracy Game Reports, and a 5-Layer Anti-Hallucination AI Coach — running 100% locally on Windows and Linux.",
      "hero.downloadWindows": "Download for Windows",
      "hero.downloadLinux": "Download for Linux",
      "hero.allPlatforms": "Windows Portable and Linux",
      "hero.viewGithub": "View on GitHub →",
      "hero.stat1": "Million-game DBs (.bc4)",
      "hero.stat2": "ECO opening lines",
      "hero.stat3Val": "5 Layers",
      "hero.stat3": "Anti-hallucination AI Coach",
      "hero.stat4": "100% local and free",
      "hero.windowTitle": "BasyChess — Multi-PV Analysis + Stockfish",
      "coach.offlinePill": "Offline V2 (Free)",
      "showcase.eyebrow": "REAL APP SCREENSHOTS",
      "showcase.title": "See BasyChess in action across every module",
      "showcase.subtitle":
        "Every screenshot below is captured directly from the live desktop app. Switch tabs to explore or click any image to inspect full screen.",
      "showcase.zoomHint": "Click to zoom",
      "showcase.fullscreen": "Full Screen",
      "tabs.analysis": "Analysis and Engines",
      "tabs.coach": "AI Coach and Arrows",
      "tabs.report": "Full Game Report",
      "tabs.database": "C++20 Database",
      "tabs.openings": "Opening Tree",
      "tabs.personas": "9 Coaches",
      "coach.eyebrow": "BUILT FOR REAL CHESS TRUTH",
      "coach.title": "5-Layer Anti-Hallucination Hybrid Coach",
      "coach.subtitle":
        "No more LLMs inventing phantom pieces or illegal moves. BasyChess combines deterministic Stockfish and chess.js verification with crystal-clear human coaching — free Offline V2 or your favorite AI provider (including 100% local Ollama).",
      "layers.l1Title": "Step-by-Step PV Line Movies",
      "layers.l1Desc":
        "Before calling the AI, BasyChess simulates Stockfish's best line and refutation move by move in chess.js, narrating exact captures, checks, and material swings.",
      "layers.l2Title": "Geometric Board X-Ray + Null-Move",
      "layers.l2Desc":
        "Maps hanging pieces, exact attackers and defenders, active pins, mathematical bishop square colors, king safety, and immediate null-move threats.",
      "layers.l3Title": "Strict Grounding + Low Temp 0.18",
      "layers.l3Desc":
        "Grounds the model with a verified move whitelist and structured board dossier at low temperature to maximize chess accuracy without losing didactic warmth.",
      "layers.l4Title": "Post-Generation Fact-Checker",
      "layers.l4Desc":
        "Audits cited pieces, bishop square colors, move legality, and check (+)/mate (#) claims. Whenever an error is caught, it runs a silent self-correction pass.",
      "layers.l5Title": "Native Stockfish Tool Calling + Geometric Arrow Validator",
      "layers.l5Desc":
        "The AI invokes live tools mid-reasoning (simulate variations, query local Stockfish, evaluate student candidate moves) and every board arrow is geometrically validated in chess.js.",
      "coach.providersLabel": "Supported engines:",
      "coach.personasTitle": "Choose from 9 Coaches: Historical Legends and CyberFish",
      "coach.personasSubtitle":
        "Each coach comes with a custom portrait, name, and distinct coaching personality — plus live interactive board chat while you test variations directly on the chessboard.",
      "personas.talRole": "The Magician from Riga",
      "personas.talStyle": "Initiative, creative tactics, sacrifices, and king attacks.",
      "personas.laskerRole": "The Board Philosopher",
      "personas.laskerStyle": "Pragmatism, psychology, and tough practical problems.",
      "personas.capaRole": "The Chess Machine",
      "personas.capaStyle": "Crystal clarity, piece harmony, and endgame technique.",
      "personas.fischerRole": "Relentless Precision",
      "personas.fischerStyle": "Absolute objectivity, maximum activity, and fearless play.",
      "personas.alekhineRole": "Master of Dynamic Attack",
      "personas.alekhineStyle": "Dynamic energy, deep combinations, and initiative.",
      "personas.morphyRole": "The Pride and Sorrow of Chess",
      "personas.morphyStyle": "Rapid development, open lines, and classical attacks.",
      "personas.petrosianRole": "Iron Tigran",
      "personas.petrosianStyle": "Prophylaxis, impenetrable defense, and positional control.",
      "personas.botvinnikRole": "The Scientific Patriarch",
      "personas.botvinnikStyle": "Structural strategy, scientific method, and endgames.",
      "personas.cyberRole": "3600+ Elo Analytical Engine",
      "personas.cyberStyle": "100% objective, technical, straight to variations and facts.",
      "features.eyebrow": "COMPLETE ECOSYSTEM",
      "features.title": "Everything a serious chess player needs in one app",
      "features.subtitle":
        "Built to replace juggling multiple websites and expensive desktop software — fast, lightweight, and 100% local.",
      "feat.dbTitle": "Native C++20 Million-Game Engine",
      "feat.dbDesc":
        "Ultra-fast binary database format (.bc4) built for multi-GB collections with exact position search, pawn structure search, and filters by player, Elo, title (GM/IM/FM), year, and ECO.",
      "feat.engineTitle": "Multi-PV and Dual Simultaneous Engines",
      "feat.engineDesc":
        "Use built-in Stockfish, download top engines inside the app, or load any local UCI executable with custom UCI options, simultaneous side-by-side comparison, and distinct arrow colors.",
      "feat.reportTitle": "Full Game Report and Move Classification",
      "feat.reportDesc":
        "Overall and per-phase accuracy % (Opening, Middlegame, and Endgame with icons), estimated Elo, interactive eval graph with phase dividers and mini-board hover preview, and clickable move table (Brilliant !!, Great !, Miss ×, Blunder ??).",
      "feat.treeTitle": "Opening Tree and Full ECO Book (12k+)",
      "feat.treeDesc":
        "Inspect Win/Draw/Loss bars from your local database, Lichess Masters, Lichess 2000+, or Polyglot (.bin) books with automatic detection across 12,000+ opening lines.",
      "feat.dossierTitle": "Player Dossiers and Bulk Title Editing",
      "feat.dossierDesc":
        "Inspect any player's White and Black repertoire, merge duplicate spellings, and assign or edit FIDE/national titles (GM, IM, FM, CM, NM, WGM/WIM/WFM/WCM) in bulk right inside the C++20 engine.",
      "feat.notationTitle": "Pro Notation and Net Material Counter",
      "feat.notationDesc":
        "Indented nested variations, interactive variation chooser, clean Lichess-style net material counter on the board, quick comment dialog (c), NAG symbols, board arrows/circles, Ctrl+Z undo, and Ctrl+C/Ctrl+V PGN.",
      "feat.studiesTitle": "Studies, Custom Folders and PGN Books",
      "feat.studiesDesc":
        "Import PGN books or Lichess studies, organize them into custom folders, rename studies and chapters, reorder by drag-and-drop or buttons, switch chapters inside Analysis, and scale comment font size (A- / A+).",
      "feat.trainerTitle": "Opening and Repertoire Trainer",
      "feat.trainerDesc":
        "Build and drill your own opening lines interactively with instant mistake alerts, visual hints, and focused practice on tricky variations.",
      "feat.playTitle": "Play vs Engine + On-Demand Syzygy Tablebase",
      "feat.playDesc":
        "Play training games against any installed engine with custom Elo or max strength, clocks, and premoves. Toggle Syzygy endgame tablebases on demand so you never spoil endgame study.",
      "feat.importTitle": "Direct Imports and Public GM Databases",
      "feat.importDesc":
        "Import your Chess.com and Lichess games with date/time-control filters, or download curated Grandmaster and World Champion public databases right from the app.",
      "feat.uiTitle": "Focus Mode and Customizable Workspace",
      "feat.uiDesc":
        "Distraction-free Focus Mode with enlarged board, multi-tab workspace, draggable analysis blocks, Dark/Light themes, toggleable material count, legal-move dots and mouse-wheel navigation, sound effects, and custom shortcuts.",
      "feat.updateTitle": "Bilingual (EN/PT) and In-App Updater",
      "feat.updateDesc":
        "Complete English and Portuguese interface and opening dictionary, plus built-in GitHub Releases update checker and one-click updater inside the app.",
      "download.eyebrow": "DIRECT DOWNLOAD",
      "download.title": "Download BasyChess for free",
      "download.subtitle":
        "Direct links automatically synced with the latest GitHub Release. No ads, no subscriptions, and 100% offline.",
      "download.recommended": "Recommended",
      "download.noInstall": "No install",
      "download.universal": "Universal",
      "download.nativePkg": "Native Package",
      "download.winSetupTitle": "Windows Installer",
      "download.winSetupDesc":
        "Standard desktop installer with Start Menu and Desktop shortcuts, automatic in-app updater support, and clean uninstaller.",
      "download.winPortableTitle": "Windows Portable",
      "download.winPortableDesc":
        "Single standalone executable — download and run immediately without installation or admin privileges.",
      "download.linuxAppImageDesc":
        "Works across most modern Linux distros (Ubuntu, Fedora, Arch, Mint, Pop!_OS). Mark executable and launch.",
      "download.linuxDebDesc":
        "Native Debian package for Ubuntu, Debian, Linux Mint, and derivatives with full desktop menu integration.",
      "download.btnWinSetup": "Download Installer (.exe)",
      "download.btnWinPortable": "Download Portable (.exe)",
      "download.btnLinuxAppImage": "Download AppImage",
      "download.btnLinuxDeb": "Download Package (.deb)",
      "download.releaseBoxTitle": "Open-source, transparent, and actively maintained on GitHub",
      "download.releaseBoxDesc":
        "Browse the full release history, C++20/TypeScript source code, or open an issue to report bugs and request features.",
      "download.allReleases": "Browse All Releases",
      "download.openGithub": "Open GitHub Repository",
      "footer.tagline": "Free and open-source desktop software for chess analysis and study.",
      "footer.issues": "Bugs and Feedback",
    },
  };

  let currentLang = (navigator.language || "").toLowerCase().startsWith("pt") ? "pt" : "en";
  let currentTab = 0;
  let currentLightboxIndex = 0;
  let latestTag = FALLBACK_VERSION;
  let detectedAssets = {
    winSetup: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/BasyChess-Setup-${FALLBACK_CLEAN}.exe`,
    winPortable: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/BasyChess-${FALLBACK_CLEAN}-Portable.exe`,
    linuxAppImage: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/BasyChess-${FALLBACK_CLEAN}-Linux.AppImage`,
    linuxDeb: `https://github.com/${REPO}/releases/download/${FALLBACK_VERSION}/BasyChess-${FALLBACK_CLEAN}-Linux.deb`,
  };

  const isLinuxUser = /linux/i.test(navigator.userAgent) && !/android/i.test(navigator.userAgent);

  function formatMb(bytes) {
    if (!bytes || bytes <= 0) return "";
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function updateHeroDownloadButton() {
    const heroBtn = document.getElementById("hero-primary-download");
    const heroLabel = document.getElementById("hero-download-label");
    if (!heroBtn || !heroLabel) return;
    if (isLinuxUser) {
      heroBtn.href = detectedAssets.linuxAppImage;
      heroLabel.textContent = `${TRANSLATIONS[currentLang]["hero.downloadLinux"]} (${latestTag})`;
    } else {
      heroBtn.href = detectedAssets.winSetup;
      heroLabel.textContent = `${TRANSLATIONS[currentLang]["hero.downloadWindows"]} (${latestTag})`;
    }
  }

  function renderShowcase(idx) {
    currentTab = (idx + SHOWCASE_ITEMS.length) % SHOWCASE_ITEMS.length;
    const item = SHOWCASE_ITEMS[currentTab];
    const img = document.getElementById("showcase-img");
    const title = document.getElementById("showcase-caption-title");
    const desc = document.getElementById("showcase-caption-desc");
    if (img) {
      img.src = item.src;
      img.alt = currentLang === "en" ? item.titleEn : item.titlePt;
    }
    if (title) title.textContent = currentLang === "en" ? item.titleEn : item.titlePt;
    if (desc) desc.textContent = currentLang === "en" ? item.descEn : item.descPt;

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      const active = Number(btn.getAttribute("data-tab")) === currentTab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll(".thumb-card").forEach((card) => {
      card.classList.toggle("active", Number(card.getAttribute("data-tab")) === currentTab);
    });
  }

  function renderChangelog() {
    const container = document.getElementById("changelog-list");
    if (!container) return;
    const isEn = currentLang === "en";
    const viewLabel = TRANSLATIONS[currentLang]["changelog.viewRelease"];
    container.innerHTML = CHANGELOG_ENTRIES.map((entry) => {
      const title = isEn ? entry.titleEn : entry.titlePt;
      const date = isEn ? entry.dateEn : entry.datePt;
      const summary = isEn ? entry.summaryEn : entry.summaryPt;
      const items = isEn ? entry.itemsEn : entry.itemsPt;
      return `
        <article class="changelog-card ${entry.latest ? "latest" : ""}">
          <div class="changelog-head">
            <div class="changelog-title-group">
              <span class="changelog-ver">${entry.version}</span>
              <h3>${title}</h3>
            </div>
            <div style="display:flex;align-items:center;gap:12px;">
              <span class="changelog-date">${date}</span>
              <a href="https://github.com/${REPO}/releases/tag/${entry.version}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">${viewLabel}</a>
            </div>
          </div>
          <p class="changelog-summary">${summary}</p>
          <ul class="changelog-bullets">
            ${items.map((li) => `<li>${li}</li>`).join("")}
          </ul>
        </article>
      `;
    }).join("");
  }

  function applyLanguage(lang) {
    currentLang = lang === "en" ? "en" : "pt";
    document.documentElement.lang = currentLang === "en" ? "en" : "pt-BR";
    document.title =
      currentLang === "en"
        ? "BasyChess — Free Chess Database, Multi-Engine Analysis and AI Coach"
        : "BasyChess — Base de Dados, Análise Multi-Engine e Professor IA de Xadrez";
    const dict = TRANSLATIONS[currentLang];
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (!key || !(key in dict)) return;
      if (key === "hero.title") {
        el.innerHTML = dict[key];
      } else {
        el.textContent = dict[key];
      }
    });
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-lang") === currentLang);
    });
    renderShowcase(currentTab);
    renderChangelog();
    updateHeroDownloadButton();
    if (!document.getElementById("lightbox").hidden) {
      renderLightbox(currentLightboxIndex);
    }
  }

  function renderLightbox(idx) {
    currentLightboxIndex = (idx + SHOWCASE_ITEMS.length) % SHOWCASE_ITEMS.length;
    const item = SHOWCASE_ITEMS[currentLightboxIndex];
    const lbImg = document.getElementById("lightbox-img");
    const lbTitle = document.getElementById("lightbox-title");
    const lbDesc = document.getElementById("lightbox-desc");
    if (lbImg) {
      lbImg.src = item.src;
      lbImg.alt = currentLang === "en" ? item.titleEn : item.titlePt;
    }
    if (lbTitle) lbTitle.textContent = currentLang === "en" ? item.titleEn : item.titlePt;
    if (lbDesc) lbDesc.textContent = currentLang === "en" ? item.descEn : item.descPt;
  }

  function openLightbox(idx) {
    renderLightbox(idx);
    const lb = document.getElementById("lightbox");
    lb.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeLightbox() {
    const lb = document.getElementById("lightbox");
    lb.hidden = true;
    document.body.style.overflow = "";
  }

  // Wire tabs & thumbnails
  document.querySelectorAll("[data-tab]").forEach((el) => {
    el.addEventListener("click", () => {
      renderShowcase(Number(el.getAttribute("data-tab")));
    });
  });

  // Wire language toggle
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyLanguage(btn.getAttribute("data-lang")));
  });

  // Wire lightbox triggers
  document.querySelectorAll("[data-lightbox-index]").forEach((btn) => {
    btn.addEventListener("click", () => openLightbox(Number(btn.getAttribute("data-lightbox-index"))));
  });
  document.getElementById("showcase-img-btn")?.addEventListener("click", () => openLightbox(currentTab));
  document.getElementById("showcase-expand-btn")?.addEventListener("click", () => openLightbox(currentTab));
  document.getElementById("lightbox-close")?.addEventListener("click", closeLightbox);
  document.getElementById("lightbox-backdrop")?.addEventListener("click", closeLightbox);
  document.getElementById("lightbox-prev")?.addEventListener("click", () => renderLightbox(currentLightboxIndex - 1));
  document.getElementById("lightbox-next")?.addEventListener("click", () => renderLightbox(currentLightboxIndex + 1));

  document.addEventListener("keydown", (e) => {
    const lb = document.getElementById("lightbox");
    if (!lb || lb.hidden) return;
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") renderLightbox(currentLightboxIndex - 1);
    if (e.key === "ArrowRight") renderLightbox(currentLightboxIndex + 1);
  });

  function compareSemver(a, b) {
    const pa = String(a || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b || "").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  // Live GitHub Releases API sync so download links ALWAYS point to the newest version (never downgrading below FALLBACK_VERSION)!
  async function syncLatestRelease() {
    try {
      const [relRes, repoRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { cache: "no-store" }),
        fetch(`https://api.github.com/repos/${REPO}`, { cache: "no-store" }),
      ]);

      if (repoRes.ok) {
        const repoData = await repoRes.json();
        const starsEl = document.getElementById("gh-stars");
        if (starsEl && typeof repoData.stargazers_count === "number" && repoData.stargazers_count > 0) {
          starsEl.textContent = `★ ${repoData.stargazers_count}`;
          starsEl.hidden = false;
        }
      }

      if (!relRes.ok) return;
      const rel = await relRes.json();
      if (!rel || !rel.tag_name) return;
      if (compareSemver(rel.tag_name, FALLBACK_VERSION) < 0) return;

      latestTag = rel.tag_name;
      const pill = document.getElementById("latest-version-pill");
      if (pill) pill.textContent = latestTag;

      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const findAsset = (rx) => assets.find((a) => rx.test(a.name));

      const winSetup = findAsset(/Setup.*\.exe$/i);
      const winPortable = findAsset(/Portable.*\.exe$/i);
      const linuxAppImage = findAsset(/\.AppImage$/i);
      const linuxDeb = findAsset(/\.deb$/i);

      if (winSetup) {
        detectedAssets.winSetup = winSetup.browser_download_url;
        const a = document.getElementById("dl-win-setup");
        const m = document.getElementById("meta-win-setup");
        const s = document.getElementById("size-win-setup");
        if (a) a.href = winSetup.browser_download_url;
        if (m) m.textContent = winSetup.name;
        if (s) s.textContent = formatMb(winSetup.size);
      }
      if (winPortable) {
        detectedAssets.winPortable = winPortable.browser_download_url;
        const a = document.getElementById("dl-win-portable");
        const m = document.getElementById("meta-win-portable");
        const s = document.getElementById("size-win-portable");
        if (a) a.href = winPortable.browser_download_url;
        if (m) m.textContent = winPortable.name;
        if (s) s.textContent = formatMb(winPortable.size);
      }
      if (linuxAppImage) {
        detectedAssets.linuxAppImage = linuxAppImage.browser_download_url;
        const a = document.getElementById("dl-linux-appimage");
        const m = document.getElementById("meta-linux-appimage");
        const s = document.getElementById("size-linux-appimage");
        if (a) a.href = linuxAppImage.browser_download_url;
        if (m) m.textContent = linuxAppImage.name;
        if (s) s.textContent = formatMb(linuxAppImage.size);
      }
      if (linuxDeb) {
        detectedAssets.linuxDeb = linuxDeb.browser_download_url;
        const a = document.getElementById("dl-linux-deb");
        const m = document.getElementById("meta-linux-deb");
        const s = document.getElementById("size-linux-deb");
        if (a) a.href = linuxDeb.browser_download_url;
        if (m) m.textContent = linuxDeb.name;
        if (s) s.textContent = formatMb(linuxDeb.size);
      }

      updateHeroDownloadButton();
    } catch {
      // Silently keep exact v1.8.1 fallback links
    }
  }

  applyLanguage(currentLang);
  void syncLatestRelease();
})();
