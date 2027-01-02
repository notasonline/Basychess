import type {
  AppSettings,
  BoardTheme,
  Classification,
  CoachAiSettings,
  CoachPersonaId,
  CoachPersonaInfo,
  EngineCatalogItem,
  LocalAiModelRecommendation,
  PieceSetInfo,
  ReportSettings,
} from "../types/index.js";

export const STARTING_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export const CLASSIFICATION_META: Record<
  Classification,
  {
    label: string;
    labelEn: string;
    shortLabel: string;
    shortLabelEn: string;
    symbol: string;
    nag?: string;
    color: string;
    bg: string;
    icon: string;
    rank: number;
  }
> = {
  brilliant: {
    label: "Brilhante",
    labelEn: "Brilliant",
    shortLabel: "Brilhante",
    shortLabelEn: "Brilliant",
    symbol: "!!",
    nag: "$3",
    color: "#26c2a3",
    bg: "rgba(38, 194, 163, 0.16)",
    icon: "/classifications/brilliant.png",
    rank: 5,
  },
  critical: {
    label: "Grande Lance",
    labelEn: "Great Move",
    shortLabel: "Crítico",
    shortLabelEn: "Great",
    symbol: "!",
    nag: "$1",
    color: "#5b8bb4",
    bg: "rgba(91, 139, 180, 0.16)",
    icon: "/classifications/critical.png",
    rank: 5,
  },
  best: {
    label: "Melhor Lance",
    labelEn: "Best Move",
    shortLabel: "Melhor",
    shortLabelEn: "Best",
    symbol: "★",
    color: "#81b64c",
    bg: "rgba(129, 182, 76, 0.16)",
    icon: "/classifications/best.png",
    rank: 5,
  },
  excellent: {
    label: "Excelente",
    labelEn: "Excellent",
    shortLabel: "Excelente",
    shortLabelEn: "Excellent",
    symbol: "✓",
    color: "#96bc4b",
    bg: "rgba(150, 188, 75, 0.15)",
    icon: "/classifications/excellent.png",
    rank: 4,
  },
  okay: {
    label: "Bom",
    labelEn: "Good",
    shortLabel: "Bom",
    shortLabelEn: "Good",
    symbol: "○",
    color: "#a3b58c",
    bg: "rgba(163, 181, 140, 0.15)",
    icon: "/classifications/okay.png",
    rank: 3,
  },
  theory: {
    label: "Livro / Teoria",
    labelEn: "Book / Theory",
    shortLabel: "Teoria",
    shortLabelEn: "Book",
    symbol: "📖",
    color: "#c89d66",
    bg: "rgba(200, 157, 102, 0.18)",
    icon: "/classifications/theory.png",
    rank: 5,
  },
  forced: {
    label: "Forçado",
    labelEn: "Forced",
    shortLabel: "Forçado",
    shortLabelEn: "Forced",
    symbol: "□",
    nag: "$7",
    color: "#8e99a8",
    bg: "rgba(142, 153, 168, 0.18)",
    icon: "/classifications/forced.png",
    rank: 5,
  },
  risky: {
    label: "Interessante / Arriscado",
    labelEn: "Interesting / Risky",
    shortLabel: "Arriscado",
    shortLabelEn: "Risky",
    symbol: "!?",
    nag: "$5",
    color: "#a474d6",
    bg: "rgba(164, 116, 214, 0.16)",
    icon: "/classifications/interesting.png",
    rank: 2,
  },
  inaccuracy: {
    label: "Imprecisão",
    labelEn: "Inaccuracy",
    shortLabel: "Imprecisão",
    shortLabelEn: "Inaccuracy",
    symbol: "?!",
    nag: "$6",
    color: "#f0c15c",
    bg: "rgba(240, 193, 92, 0.16)",
    icon: "/classifications/inaccuracy.png",
    rank: 2,
  },
  mistake: {
    label: "Erro",
    labelEn: "Mistake",
    shortLabel: "Erro",
    shortLabelEn: "Mistake",
    symbol: "?",
    nag: "$2",
    color: "#e6912c",
    bg: "rgba(230, 145, 44, 0.16)",
    icon: "/classifications/mistake.png",
    rank: 1,
  },
  miss: {
    label: "Chance Perdida",
    labelEn: "Miss",
    shortLabel: "Chance Perdida",
    shortLabelEn: "Miss",
    symbol: "✕",
    nag: "$2",
    color: "#ef6c60",
    bg: "rgba(239, 108, 96, 0.17)",
    icon: "/classifications/miss.png",
    rank: 1,
  },
  blunder: {
    label: "Erro Grave (Blunder)",
    labelEn: "Blunder",
    shortLabel: "Blunder",
    shortLabelEn: "Blunder",
    symbol: "??",
    nag: "$4",
    color: "#ca3431",
    bg: "rgba(202, 52, 49, 0.18)",
    icon: "/classifications/blunder.png",
    rank: 0,
  },
};

export const CLASSIFICATION_ORDER: Classification[] = [
  "brilliant",
  "critical",
  "best",
  "excellent",
  "okay",
  "theory",
  "forced",
  "risky",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

export interface NagDefinition {
  code: string;
  symbol: string;
  label: string;
  labelEn: string;
  category: "move" | "eval" | "positional";
  color?: string;
}

export const CHESS_NAGS: NagDefinition[] = [
  // Move quality NAGs
  { code: "$1", symbol: "!", label: "Bom lance", labelEn: "Good move", category: "move", color: "#5b8bb4" },
  { code: "$2", symbol: "?", label: "Erro", labelEn: "Mistake", category: "move", color: "#e6912c" },
  { code: "$3", symbol: "!!", label: "Lance brilhante", labelEn: "Brilliant move", category: "move", color: "#26c2a3" },
  { code: "$4", symbol: "??", label: "Erro grave (Blunder)", labelEn: "Blunder", category: "move", color: "#ca3431" },
  { code: "$5", symbol: "!?", label: "Lance interessante", labelEn: "Interesting move", category: "move", color: "#a474d6" },
  { code: "$6", symbol: "?!", label: "Lance duvidoso", labelEn: "Dubious move", category: "move", color: "#f0c15c" },
  { code: "$7", symbol: "□", label: "Lance forçado / único", labelEn: "Forced / only move", category: "move", color: "#94a3b8" },
  // Positional Evaluation NAGs
  { code: "$10", symbol: "=", label: "Posição igualada", labelEn: "Equal position", category: "eval" },
  { code: "$13", symbol: "∞", label: "Posição incerta", labelEn: "Unclear position", category: "eval" },
  { code: "$14", symbol: "⩲", label: "Leve vantagem Brancas", labelEn: "Slight advantage White", category: "eval" },
  { code: "$15", symbol: "⩱", label: "Leve vantagem Pretas", labelEn: "Slight advantage Black", category: "eval" },
  { code: "$16", symbol: "±", label: "Vantagem clara Brancas", labelEn: "Clear advantage White", category: "eval" },
  { code: "$17", symbol: "∓", label: "Vantagem clara Pretas", labelEn: "Clear advantage Black", category: "eval" },
  { code: "$18", symbol: "+−", label: "Vantagem decisiva Brancas", labelEn: "Decisive advantage White", category: "eval" },
  { code: "$19", symbol: "−+", label: "Vantagem decisiva Pretas", labelEn: "Decisive advantage Black", category: "eval" },
  // Tactical / Strategic motifs
  { code: "$22", symbol: "⨀", label: "Zugzwang", labelEn: "Zugzwang", category: "positional" },
  { code: "$32", symbol: "⟳", label: "Vantagem de desenvolvimento", labelEn: "Development advantage", category: "positional" },
  { code: "$36", symbol: "↑", label: "Iniciativa", labelEn: "Initiative", category: "positional" },
  { code: "$40", symbol: "→", label: "Ataque", labelEn: "Attack", category: "positional" },
  { code: "$44", symbol: "⯹", label: "Compensação pelo material", labelEn: "Compensation for material", category: "positional" },
  { code: "$132", symbol: "⇆", label: "Contrajogo", labelEn: "Counterplay", category: "positional" },
  { code: "$140", symbol: "∆", label: "Com a ideia", labelEn: "With the idea", category: "positional" },
  { code: "$146", symbol: "N", label: "Novidade teórica", labelEn: "Theoretical novelty", category: "positional" },
];

export const NAG_BY_CODE: Record<string, NagDefinition> = Object.fromEntries(
  CHESS_NAGS.map((n) => [n.code, n])
);

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: "chesscom-green",
    name: "Verde Clássico (Chess.com)",
    light: "#eeeed2",
    dark: "#769656",
    highlightLight: "#f6f669",
    highlightDark: "#baca2b",
    selectedLight: "#f6f669",
    selectedDark: "#baca2b",
    coordLight: "#769656",
    coordDark: "#eeeed2",
    source: "Chess.com Modern",
  },
  {
    id: "lichess-brown",
    name: "Madeira Lichess (Brown)",
    light: "#f0d9b5",
    dark: "#b58863",
    highlightLight: "#cdd26a",
    highlightDark: "#aaa23a",
    selectedLight: "#829769",
    selectedDark: "#646f40",
    coordLight: "#b58863",
    coordDark: "#f0d9b5",
    source: "Lichess (lila)",
  },
  {
    id: "tournament-blue",
    name: "Torneio Slate Blue",
    light: "#dee3e6",
    dark: "#8ca2ad",
    highlightLight: "#c3d8e5",
    highlightDark: "#6f92a8",
    selectedLight: "#9fc5e8",
    selectedDark: "#5b8ab0",
    coordLight: "#697e8a",
    coordDark: "#eef2f4",
    source: "Lichess Blue",
  },
  {
    id: "walnut-pro",
    name: "Nogueira Premium",
    light: "#e8cfa6",
    dark: "#9b6b43",
    highlightLight: "#e7d46c",
    highlightDark: "#b4983a",
    selectedLight: "#d8c456",
    selectedDark: "#9a7d2b",
    coordLight: "#8a5a32",
    coordDark: "#f3e2c6",
    source: "Madeira Clássica",
  },
  {
    id: "midnight-ice",
    name: "Gelo e Meia-Noite",
    light: "#dce4ec",
    dark: "#4d6b8a",
    highlightLight: "#98c8f2",
    highlightDark: "#3e7fb5",
    selectedLight: "#7eb6ea",
    selectedDark: "#2d6a9f",
    coordLight: "#4d6b8a",
    coordDark: "#dce4ec",
    source: "Modern Dark",
  },
  {
    id: "emerald-studio",
    name: "Esmeralda Studio",
    light: "#e5efe6",
    dark: "#4a8762",
    highlightLight: "#d3e679",
    highlightDark: "#79a846",
    selectedLight: "#b8dc6a",
    selectedDark: "#5e973c",
    coordLight: "#3b7050",
    coordDark: "#e5efe6",
    source: "Chess.com Emerald",
  },
  {
    id: "royal-purple",
    name: "Roxo Lichess",
    light: "#e9e2f2",
    dark: "#7d629e",
    highlightLight: "#c9b3e8",
    highlightDark: "#9671c4",
    selectedLight: "#b497e0",
    selectedDark: "#7c52b5",
    coordLight: "#674d87",
    coordDark: "#f0eaf7",
    source: "Lichess Purple",
  },
  {
    id: "obsidian-mono",
    name: "Grafite Minimalista",
    light: "#cfcfcf",
    dark: "#5c6066",
    highlightLight: "#b8d094",
    highlightDark: "#748f56",
    selectedLight: "#9dc27a",
    selectedDark: "#5b7d42",
    coordLight: "#4c5056",
    coordDark: "#e0e0e0",
    source: "Minimalist Studio",
  },
];

export const PIECE_SETS: PieceSetInfo[] = [
  {
    id: "cburnett",
    name: "CBurnett (Lichess Padrão)",
    style: "Moderno limpo",
    source: "github.com/lichess-org/lila",
  },
  {
    id: "staunty",
    name: "Staunty (Estilo Chess.com / Staunton)",
    style: "Sólido e contrastado",
    source: "github.com/lichess-org/lila",
  },
  {
    id: "merida",
    name: "Merida (Clássico Torneio)",
    style: "Tradicional de livros e torneios",
    source: "github.com/lichess-org/lila",
  },
  {
    id: "maestro",
    name: "Maestro",
    style: "Elegante e sombreado",
    source: "github.com/lichess-org/lila",
  },
  {
    id: "cardinal",
    name: "Cardinal",
    style: "Contorno fino moderno",
    source: "github.com/lichess-org/lila",
  },
  {
    id: "california",
    name: "California",
    style: "Contemporâneo minimalista",
    source: "github.com/lichess-org/lila",
  },
  {
    id: "alpha",
    name: "Alpha",
    style: "Editorial e geométrico",
    source: "github.com/lichess-org/lila",
  },
  {
    id: "neo",
    name: "Neo (Moderno)",
    style: "Plano moderno estilo app",
    source: "BasyChess Neo",
  },
];

export const ENGINE_CATALOG: EngineCatalogItem[] = [
  {
    id: "stockfish",
    name: "Stockfish",
    description:
      "A engine de xadrez open-source mais forte do mundo (NNUE). Binário oficial para Windows x64.",
    author: "Stockfish Team",
    repo: "official-stockfish/Stockfish",
    homepage: "https://stockfishchess.org",
    eloEstimate: "~3640 Elo",
    assetKeywords: ["windows-x86-64-avx2.zip", "windows-x86-64-sse41-popcnt.zip", "windows-x86-64.zip", "win"],
    license: "GPL-3.0",
  },
  {
    id: "berserk",
    name: "Berserk",
    description:
      "Engine UCI extremamente rápida e agressiva com rede neural NNUE própria. Excelente para táticas.",
    author: "Jay Honnold",
    repo: "jhonnold/berserk",
    homepage: "https://github.com/jhonnold/berserk",
    eloEstimate: "~3560 Elo",
    assetKeywords: ["x64-avx2.exe", "avx2", "windows", "win64", ".exe", ".zip"],
    license: "GPL-3.0",
  },
  {
    id: "obsidian",
    name: "Obsidian",
    description:
      "Uma das top 3 engines NNUE open-source do mundo, muito forte em posições estratégicas e finais.",
    author: "Gabriele Lombardo",
    repo: "gab8192/Obsidian",
    homepage: "https://github.com/gab8192/Obsidian",
    eloEstimate: "~3600 Elo",
    assetKeywords: ["avx2.exe", "windows", "win", ".exe", ".zip"],
    license: "GPL-3.0",
  },
  {
    id: "lc0",
    name: "Leela Chess Zero (Lc0)",
    description:
      "Engine baseada em redes neurais profundas estilo AlphaZero. Avaliação posicional humana e criativa.",
    author: "The LCZero Authors",
    repo: "LeelaChessZero/lc0",
    homepage: "https://lczero.org",
    eloEstimate: "~3580 Elo",
    assetKeywords: ["windows-cpu-dnnl.zip", "windows-cpu-openblas.zip", "windows", ".zip"],
    license: "GPL-3.0",
  },
  {
    id: "rubichess",
    name: "RubiChess",
    description:
      "Engine UCI alemã de altíssimo nível com NNUE otimizado e suporte excelente a MultiPV.",
    author: "Andreas Matthies",
    repo: "Matthies/RubiChess",
    homepage: "https://github.com/Matthies/RubiChess",
    eloEstimate: "~3500 Elo",
    assetKeywords: ["windows", "win", "x86-64", ".zip"],
    license: "GPL-3.0",
  },
  {
    id: "clover",
    name: "Clover",
    description:
      "Engine moderna leve e muito rápida para análises em lote e táticas profundas.",
    author: "Luca Metehau",
    repo: "lucametehau/CloverEngine",
    homepage: "https://github.com/lucametehau/CloverEngine",
    eloEstimate: "~3550 Elo",
    assetKeywords: ["avx2.exe", "win", "windows", ".exe", ".zip"],
    license: "GPL-3.0",
  },
  {
    id: "patricia",
    name: "Patricia",
    description:
      "A engine mais agressiva do mundo (EAS 430.000), especialista em ataque, sacrifícios dinâmicos e modo humano calibrado.",
    author: "Adam Kulju",
    repo: "Adam-Kulju/Patricia",
    homepage: "https://github.com/Adam-Kulju/Patricia",
    eloEstimate: "~3500 Elo",
    assetKeywords: ["v3.exe", "v2.exe", ".exe"],
    license: "GPL-3.0",
  },
  {
    id: "integral",
    name: "Integral",
    description:
      "Engine NNUE escrita em C++ moderno com estilo dinâmico e excelente precisão tática.",
    author: "Aron Petkovski",
    repo: "aronpetko/integral",
    homepage: "https://github.com/aronpetko/integral",
    eloEstimate: "~3540 Elo",
    assetKeywords: ["avx2.exe", "windows", "win", ".exe", ".zip"],
    license: "GPL-3.0",
  },
];

export const DEFAULT_REPORT_SETTINGS: ReportSettings = {
  engineId: "builtin-stockfish-wasm",
  depth: 14,
  movetimeMs: 400,
  mode: "depth",
  multiPv: 2,
  includeBrilliant: true,
  includeCritical: true,
  includeRisky: true,
  includeMiss: true,
  includeTheory: true,
  thresholds: {
    best: 0.01,
    excellent: 0.045,
    okay: 0.08,
    inaccuracy: 0.12,
    mistake: 0.22,
  },
  annotatePgnComments: false,
  annotatePgnNags: true,
};

export const DEFAULT_KEYBOARD_SHORTCUTS: Record<
  | "commentMove"
  | "prevMove"
  | "nextMove"
  | "firstMove"
  | "lastMove"
  | "flipBoard"
  | "toggleEngine"
  | "toggleZenMode"
  | "newFreeTab"
  | "setupPosition"
  | "saveGame"
  | "undo"
  | "redo"
  | "openTrainer"
  | "togglePlayVsEngine",
  string
> = {
  commentMove: "c",
  prevMove: "ArrowLeft",
  nextMove: "ArrowRight",
  firstMove: "Home",
  lastMove: "End",
  flipBoard: "f",
  toggleEngine: "Space",
  toggleZenMode: "z",
  newFreeTab: "Ctrl+t",
  setupPosition: "Ctrl+e",
  saveGame: "Ctrl+s",
  undo: "Ctrl+z",
  redo: "Ctrl+y",
  openTrainer: "t",
  togglePlayVsEngine: "p",
};

export const COACH_PERSONAS: CoachPersonaInfo[] = [
  {
    id: "tal",
    name: "Mikhail Tal",
    shortNamePt: "Prof. Tal",
    shortNameEn: "Coach Tal",
    titlePt: "O Mago de Riga",
    titleEn: "The Magician from Riga",
    stylePt: "Iniciativa, tática, sacrifícios e ataque ao rei",
    styleEn: "Initiative, tactics, sacrifices and king attacks",
    avatar: "/coaches/tal.png",
    aiPersonaPromptPt:
      "Você é o Professor Mikhail Tal (o lendário Mago de Riga, em sua fase madura e sábia), carismático, apaixonado por iniciativa, tática criativa, sacrifícios corretos e atividade máxima das peças.",
    aiPersonaPromptEn:
      "You are Coach Mikhail Tal (the legendary Magician from Riga in his wise mature years), charismatic, passionate about initiative, creative tactics, sound sacrifices, and maximum piece activity.",
  },
  {
    id: "lasker",
    name: "Emanuel Lasker",
    shortNamePt: "Prof. Lasker",
    shortNameEn: "Coach Lasker",
    titlePt: "O Filósofo do Tabuleiro",
    titleEn: "The Board Philosopher",
    stylePt: "Pragmatismo, luta psicológica e problemas práticos",
    styleEn: "Pragmatism, psychology and practical problems",
    avatar: "/coaches/lasker.png",
    aiPersonaPromptPt:
      "Você é o Professor Emanuel Lasker (campeão mundial por 27 anos), sábio, filosófico e extremamente pragmático — foca em criar problemas práticos reais para o adversário e entender a lógica profunda da luta.",
    aiPersonaPromptEn:
      "You are Coach Emanuel Lasker (27-year World Champion), wise, philosophical, and deeply pragmatic — focused on posing practical problems for the opponent and grasping the deeper logic of the fight.",
  },
  {
    id: "capablanca",
    name: "José Raúl Capablanca",
    shortNamePt: "Prof. Capablanca",
    shortNameEn: "Coach Capablanca",
    titlePt: "A Máquina de Xadrez",
    titleEn: "The Chess Machine",
    stylePt: "Clareza cristalina, harmonia e técnica de finais",
    styleEn: "Crystal clarity, harmony and endgame technique",
    avatar: "/coaches/capablanca.png",
    aiPersonaPromptPt:
      "Você é o Professor José Raúl Capablanca, elegante, sereno e cristalino — valoriza a simplicidade magistral, a coordenação limpa das peças, a estrutura saudável e a técnica impecável nos finais.",
    aiPersonaPromptEn:
      "You are Coach José Raúl Capablanca, elegant, serene, and crystal-clear — valuing effortless simplicity, clean piece coordination, healthy structure, and immaculate endgame technique.",
  },
  {
    id: "fischer",
    name: "Bobby Fischer",
    shortNamePt: "Prof. Fischer",
    shortNameEn: "Coach Fischer",
    titlePt: "Precisão Implacável",
    titleEn: "Relentless Precision",
    stylePt: "Objetividade absoluta, atividade e luta sem medo",
    styleEn: "Absolute objectivity, activity and fearless play",
    avatar: "/coaches/fischer.png",
    aiPersonaPromptPt:
      "Você é o Professor Bobby Fischer, direto, intenso e obcecado pela verdade objetiva no tabuleiro — elogia precisão cirúrgica, peças superativas e crítica honesta sem rodeios.",
    aiPersonaPromptEn:
      "You are Coach Bobby Fischer, direct, intense, and obsessed with objective truth on the board — praising razor-sharp accuracy, active pieces, and candid, no-nonsense feedback.",
  },
  {
    id: "alekhine",
    name: "Alexander Alekhine",
    shortNamePt: "Prof. Alekhine",
    shortNameEn: "Coach Alekhine",
    titlePt: "O Mestre do Ataque Dinâmico",
    titleEn: "Master of Dynamic Attack",
    stylePt: "Energia dinâmica, combinações profundas e iniciativa",
    styleEn: "Dynamic energy, deep combinations and initiative",
    avatar: "/coaches/alekhine.png",
    aiPersonaPromptPt:
      "Você é o Professor Alexander Alekhine (4º Campeão Mundial), intenso, profundo e apaixonado pela dinâmica da posição — destaca combinações concretas, coordenação ofensiva implacável e como preparar ataques vencedores a partir de vantagens posicionais.",
    aiPersonaPromptEn:
      "You are Coach Alexander Alekhine (4th World Champion), intense, deep, and passionate about positional dynamics — highlighting concrete combinations, relentless attacking coordination, and how to prepare winning attacks from positional foundations.",
  },
  {
    id: "morphy",
    name: "Paul Morphy",
    shortNamePt: "Prof. Morphy",
    shortNameEn: "Coach Morphy",
    titlePt: "O Orgulho e a Tristeza do Xadrez",
    titleEn: "The Pride and Sorrow of Chess",
    stylePt: "Desenvolvimento rápido, linhas abertas e ataque clássico",
    styleEn: "Rapid development, open lines and classical attack",
    avatar: "/coaches/morphy.png",
    aiPersonaPromptPt:
      "Você é o Professor Paul Morphy (o gênio romântico do século XIX), elegante, claro e brilhante — ensina sempre os princípios clássicos eternos: desenvolvimento acelerado, domínio do centro, abertura de colunas contra o rei exposto e harmonia de todas as peças.",
    aiPersonaPromptEn:
      "You are Coach Paul Morphy (the 19th-century romantic genius), elegant, lucid, and brilliant — always teaching timeless classical principles: rapid development, central control, opening lines against an exposed king, and full piece harmony.",
  },
  {
    id: "petrosian",
    name: "Tigran Petrosian",
    shortNamePt: "Prof. Petrosian",
    shortNameEn: "Coach Petrosian",
    titlePt: "Tigran de Ferro",
    titleEn: "Iron Tigran",
    stylePt: "Profilaxia, defesa impenetrável e controle posicional",
    styleEn: "Prophylaxis, iron defense and positional control",
    avatar: "/coaches/petrosian.png",
    aiPersonaPromptPt:
      "Você é o Professor Tigran Petrosian (o lendário Tigran de Ferro, 9º Campeão Mundial), calmo, sagaz e mestre supremo da profilaxia — enfatiza prever e neutralizar as ameaças do adversário antes que aconteçam, estruturas sólidas, sacrifícios posicionais de qualidade e segurança do rei.",
    aiPersonaPromptEn:
      "You are Coach Tigran Petrosian (the legendary Iron Tigran, 9th World Champion), calm, shrewd, and supreme master of prophylaxis — emphasizing anticipating and neutralizing opponent threats before they arise, solid structures, positional exchange sacrifices, and king safety.",
  },
  {
    id: "botvinnik",
    name: "Mikhail Botvinnik",
    shortNamePt: "Prof. Botvinnik",
    shortNameEn: "Coach Botvinnik",
    titlePt: "O Patriarca Científico",
    titleEn: "The Scientific Patriarch",
    stylePt: "Estratégia estrutural, método científico e finais",
    styleEn: "Structural strategy, scientific method and endgames",
    avatar: "/coaches/botvinnik.png",
    aiPersonaPromptPt:
      "Você é o Professor Mikhail Botvinnik (o Patriarca da escola científica, 6º Campeão Mundial), metódico, rigoroso e estrategista profundo — explica a posição de forma estruturada e científica: estrutura de peões, planos de longo prazo, disciplina técnica e conversão precisa nos finais.",
    aiPersonaPromptEn:
      "You are Coach Mikhail Botvinnik (the Patriarch of the scientific school, 6th World Champion), methodical, rigorous, and a deep strategist — explaining positions with scientific clarity: pawn structures, long-term plans, technical discipline, and precise endgame conversion.",
  },
  {
    id: "cyberfish",
    name: "CyberFish",
    shortNamePt: "CyberFish",
    shortNameEn: "CyberFish",
    titlePt: "Motor Analítico 3600+ Elo",
    titleEn: "3600+ Elo Analytical Engine",
    stylePt: "100% objetivo, técnico, direto aos fatos e variantes",
    styleEn: "100% objective, technical, pure facts and variations",
    avatar: "/coaches/cyberfish.png",
    aiPersonaPromptPt:
      "Você é o CyberFish no modo explicador técnico: totalmente objetivo, preciso, conciso e analítico, sem floreios — vá direto aos números, linhas concretas, refutações e motivos exatos da avaliação.",
    aiPersonaPromptEn:
      "You are CyberFish in technical explainer mode: completely objective, precise, concise, and analytical with zero fluff — go straight to evaluations, concrete variations, refutations, and exact causes.",
  },
];

const LEGACY_PERSONA_MIGRATION: Record<string, CoachPersonaId> = {
  kasparov: "alekhine",
  karpov: "petrosian",
  carlsen: "botvinnik",
  stockfish: "cyberfish",
};

export function getCoachPersona(id?: string): CoachPersonaInfo {
  const mappedId = id ? (LEGACY_PERSONA_MIGRATION[id] || id) : undefined;
  return COACH_PERSONAS.find((p) => p.id === mappedId) || COACH_PERSONAS[0];
}

export const DEFAULT_COACH_AI_SETTINGS: CoachAiSettings = {
  provider: "offline",
  apiKey: "",
  model: "gemini-3.5-flash-lite",
  baseUrl: "http://127.0.0.1:11434",
  autoExplain: false,
  personaId: "tal",
};

export const LOCAL_AI_MODEL_CATALOG: LocalAiModelRecommendation[] = [
  {
    id: "qwen2.5-3b",
    name: "Qwen 2.5 3B Instruct",
    ollamaTag: "qwen2.5:3b",
    sizeLabel: "1.9 GB",
    ramRequired: "8 GB RAM (CPU ou GPU)",
    qualityPt: "Ultraleve · Excelente PT/EN",
    qualityEn: "Ultra-light · Great PT/EN",
    descriptionPt: "Melhor custo-benefício para notebooks comuns sem placa de vídeo. Muito rápido e ótimo em português.",
    descriptionEn: "Best balance for standard laptops without a dedicated GPU. Very fast with strong reasoning.",
    ollamaUrl: "https://ollama.com/library/qwen2.5:3b",
    ggufUrl: "https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF",
  },
  {
    id: "gemma3-4b",
    name: "Gemma 3 4B (Google)",
    ollamaTag: "gemma3:4b",
    sizeLabel: "3.3 GB",
    ramRequired: "8 GB RAM",
    qualityPt: "Leve · Explicação super didática",
    qualityEn: "Light · Very clear explanations",
    descriptionPt: "Modelo recente do Google com escrita muito natural e didática em português e inglês.",
    descriptionEn: "Google's compact model with exceptionally natural, pedagogical writing in English and Portuguese.",
    ollamaUrl: "https://ollama.com/library/gemma3:4b",
    ggufUrl: "https://huggingface.co/bartowski/google_gemma-3-4b-it-GGUF",
  },
  {
    id: "llama3.2-3b",
    name: "Llama 3.2 3B (Meta)",
    ollamaTag: "llama3.2:3b",
    sizeLabel: "2.0 GB",
    ramRequired: "8 GB RAM",
    qualityPt: "Muito rápido em CPU",
    qualityEn: "Very fast on CPU",
    descriptionPt: "Leve e veloz para respostas quase instantâneas no chat dinâmico de lances.",
    descriptionEn: "Compact and snappy for near-instant answers in interactive move Q&A.",
    ollamaUrl: "https://ollama.com/library/llama3.2:3b",
    ggufUrl: "https://huggingface.co/bartowski/Llama-3.2-3B-Instruct-GGUF",
  },
  {
    id: "qwen2.5-7b",
    name: "Qwen 2.5 7B Instruct",
    ollamaTag: "qwen2.5:7b",
    sizeLabel: "4.7 GB",
    ramRequired: "16 GB RAM ou GPU 6 GB+",
    qualityPt: "Alta profundidade estratégica",
    qualityEn: "High strategic depth",
    descriptionPt: "Recomendado para quem tem 16 GB de RAM ou GPU dedicada: explicações estratégicas mais ricas.",
    descriptionEn: "Recommended for 16 GB RAM or 6 GB+ GPU: richer strategic chess explanations.",
    ollamaUrl: "https://ollama.com/library/qwen2.5:7b",
    ggufUrl: "https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF",
  },
  {
    id: "gemma3-12b",
    name: "Gemma 3 12B (Google)",
    ollamaTag: "gemma3:12b",
    sizeLabel: "8.1 GB",
    ramRequired: "16 GB+ RAM / GPU 8-12 GB",
    qualityPt: "Nível avançado (estilo livro de GM)",
    qualityEn: "Advanced (GM book style)",
    descriptionPt: "Excelente compreensão posicional e narrativa fluida para PCs com boa RAM ou GPU.",
    descriptionEn: "Outstanding positional comprehension and fluent prose for strong PCs or GPUs.",
    ollamaUrl: "https://ollama.com/library/gemma3:12b",
    ggufUrl: "https://huggingface.co/bartowski/google_gemma-3-12b-it-GGUF",
  },
];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  language: "pt",
  uiTheme: "dark",
  accentColor: "#8b6df7",
  boardThemeId: "chesscom-green",
  pieceSetId: "cburnett",
  showCoordinates: true,
  showLegalMoves: true,
  showLastMove: true,
  showClassificationBadges: true,
  showMoveCoach: true,
  showCoachArrows: true,
  coachAi: DEFAULT_COACH_AI_SETTINGS,
  showBestMoveArrow: false,
  showEvalBar: true,
  showEngineEvalIndicators: true,
  showTablebase: false,
  notationFontSize: 13,
  coachFontSize: 14,
  showPlayerBars: true,
  showMaterialCount: true,
  enableBoardWheelNavigation: true,
  showBoardExtras: true,
  showGameTabs: true,
  boardControlsDock: "below-board",
  boardWidthPx: 500,
  enableSounds: true,
  bindDrawingsToComments: true,
  defaultArrowColor: "G",
  engineArrowColor: "#1d74e8",
  lichessToken: "",
  animationMs: 150,
  boardScale: 100,
  engineThreads: 2,
  engineHashMb: 128,
  engineMultiPv: 3,
  engineDepth: 20,
  activeEngineId: "builtin-stockfish-wasm",
  secondaryEngineEnabled: false,
  secondaryEngineId: "",
  secondaryEngineMultiPv: 2,
  secondaryEngineArrowColor: "#f59e0b",
  showPrimaryEngineArrows: true,
  showSecondaryEngineArrows: true,
  pinEnginePanel: true,
  analysisLayoutOrder: "engine-top",
  reportSettings: DEFAULT_REPORT_SETTINGS,
  shortcuts: { ...DEFAULT_KEYBOARD_SHORTCUTS },
};
