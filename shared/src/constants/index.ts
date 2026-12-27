import type {
  AppSettings,
  BoardTheme,
  Classification,
  EngineCatalogItem,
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
  showBestMoveArrow: false,
  showEvalBar: true,
  showEngineEvalIndicators: true,
  showTablebase: false,
  notationFontSize: 13,
  showPlayerBars: true,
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
