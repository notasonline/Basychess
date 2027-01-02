export type PieceColor = "w" | "b";

export type Classification =
  | "brilliant"
  | "critical"
  | "best"
  | "excellent"
  | "okay"
  | "inaccuracy"
  | "mistake"
  | "miss"
  | "blunder"
  | "theory"
  | "forced"
  | "risky";

export interface Evaluation {
  type: "centipawn" | "mate";
  /** Always from White's perspective (positive = White better, negative = Black better). */
  value: number;
}

export interface EngineMove {
  uci: string;
  san: string;
}

export interface EngineLine {
  id: number; // MultiPV rank (1, 2, 3...)
  depth: number;
  seldepth?: number;
  nodes?: number;
  nps?: number;
  evaluation: Evaluation;
  moves: EngineMove[];
  engineName?: string;
}

export type DrawingColor = "G" | "R" | "Y" | "B";

export interface BoardArrow {
  from: string;
  to: string;
  color: DrawingColor;
}

export interface BoardCircle {
  square: string;
  color: DrawingColor;
}

export type EngineSlot = "primary" | "secondary";

export type UciOptionType = "check" | "spin" | "combo" | "button" | "string";

export interface UciOptionDescriptor {
  name: string;
  type: UciOptionType;
  defaultValue?: string | number | boolean;
  min?: number;
  max?: number;
  vars?: string[];
}

export interface EngineArrow {
  from: string;
  to: string;
  /** 1 = primary best line, 2 = second line, ..., 5 = fifth line */
  rank: number;
  /** Optional custom arrow color (used for secondary comparison engine) */
  color?: string;
  /** Optional engine slot identifier */
  slot?: EngineSlot;
  /** Optional lateral offset in SVG viewBox units when two engines recommend the same move */
  offsetPx?: number;
}

export interface MoveNode {
  id: string;
  parentId: string | null;
  ply: number;
  fen: string;
  san?: string;
  uci?: string;
  from?: string;
  to?: string;
  color?: PieceColor;
  /** Visible human text comment (stripped of [%cal]/[%csl]/[%clk]/[%eval]/[%basy_class]) */
  comment: string;
  /** Standard PGN NAG codes e.g. ["$1", "$14"] */
  nags: string[];
  /** Board arrows bound to this position/comment */
  arrows: BoardArrow[];
  /** Board circular highlights bound to this position/comment */
  circles: BoardCircle[];
  /** Optional clock string e.g. "0:04:32" */
  clock?: string;
  /** Move classification (from automatic game report or manual user annotation) */
  classification?: Classification;
  /** Opening name detected at this position */
  opening?: string;
  /** Move accuracy 0-100 */
  accuracy?: number;
  /** Engine lines evaluated at this position */
  engineLines?: EngineLine[];
  /** Children: index 0 is main line continuation, index >= 1 are variations */
  children: MoveNode[];
}

export interface GameHeaders {
  Event: string;
  Site: string;
  Date: string;
  Round: string;
  White: string;
  Black: string;
  Result: string;
  WhiteElo?: string;
  BlackElo?: string;
  WhiteTitle?: string;
  BlackTitle?: string;
  ECO?: string;
  Opening?: string;
  TimeControl?: string;
  Termination?: string;
  FEN?: string;
  SetUp?: string;
  Link?: string;
  [key: string]: string | undefined;
}

export interface DatabaseInfo {
  id: string;
  name: string;
  description: string;
  pgnPath: string;
  gameCount: number;
  createdAt: string;
  updatedAt: string;
  source?: string;
  engine?: "cpp-bc4" | "sqlite-legacy";
  sizeBytes?: number;
}

export interface GameSummary {
  id: number;
  databaseId: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  whiteTitle: string;
  blackTitle: string;
  result: string;
  date: string;
  year: number | null;
  event: string;
  site: string;
  round: string;
  eco: string;
  opening: string;
  plyCount: number;
  hasComments: boolean;
  hasAnalysis: boolean;
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
}

export interface FullGame extends GameSummary {
  pgn: string;
  headers: GameHeaders;
  initialFen: string;
  reportJson?: string | null;
}

export type BoardFilterMode = "none" | "exact" | "pawns" | "material";

export interface GameFilter {
  databaseId: string;
  search?: string;
  white?: string;
  black?: string;
  player?: string; // Either side
  ignoreColor?: boolean;
  minElo?: number | null;
  maxElo?: number | null;
  eloMatchMode?: "both" | "either" | "average";
  titles?: string[]; // e.g. ["GM"], ["GM","IM"]
  titleMatchMode?: "both" | "either";
  yearFrom?: number | null;
  yearTo?: number | null;
  results?: string[]; // ["1-0", "0-1", "1/2-1/2", "*"]
  ecoFrom?: string;
  ecoTo?: string;
  ecoCodes?: string[];
  opening?: string;
  event?: string;
  site?: string;
  minMoves?: number | null;
  maxMoves?: number | null;
  onlyCommented?: boolean;
  onlyAnalyzed?: boolean;
  boardFilterMode?: BoardFilterMode;
  boardFen?: string;
  sortBy?: "date" | "white" | "black" | "whiteElo" | "blackElo" | "eco" | "plyCount" | "id";
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

export interface PaginatedGames {
  games: GameSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PlayerSummary {
  name: string;
  title: string;
  games: number;
  maxElo: number | null;
  avgElo: number | null;
  wins: number;
  draws: number;
  losses: number;
  lastYear: number | null;
}

export interface ExplorerMove {
  san: string;
  uci: string;
  games: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
  avgElo: number | null;
  perfElo?: number | null;
  lastYear: number | null;
  weight?: number; // For Polyglot .bin books
}

export interface PlayerOpeningStat {
  eco: string;
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface PlayerProfile {
  name: string;
  title: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  whiteStats: { games: number; wins: number; draws: number; losses: number };
  blackStats: { games: number; wins: number; draws: number; losses: number };
  maxElo: number | null;
  avgElo: number | null;
  firstYear: number | null;
  lastYear: number | null;
  eloHistory: Array<{ year: number; avgElo: number; maxElo: number; games: number }>;
  whiteOpenings: PlayerOpeningStat[];
  blackOpenings: PlayerOpeningStat[];
  topOpponents: Array<{ name: string; games: number; wins: number; draws: number; losses: number }>;
  bestWins: GameSummary[];
}

export interface PlayerDuplicateGroup {
  suggestedName: string;
  reason: string;
  totalGames: number;
  variants: Array<{ name: string; games: number }>;
}

export type PlayerTitleMode = "keep" | "set" | "clear";

export interface PlayerRenameResult {
  newName: string;
  newTitle?: string;
  updatedGames: number;
  mergedNames: number;
  databasesUpdated: number;
}

export interface PublicCatalogLegend {
  id: string;
  name: string;
  title: string;
  era: string;
  sizeKb: number;
  url: string;
  description: string;
}

export interface PublicCatalogLichessEliteMonth {
  month: string; // YYYY-MM
  fileName: string;
  url: string;
}

export interface PublicCatalogBroadcast {
  id: string;
  name: string;
  description?: string;
  ongoing: boolean;
  url: string;
  pgnUrl: string;
  dates?: string;
}

export interface PublicCatalogExternalMegaBase {
  id: string;
  name: string;
  gamesLabel: string;
  sizeLabel: string;
  description: string;
  url: string;
}

export interface PublicCatalogResponse {
  twic: {
    latestIssue: number;
    recentIssues: number[];
    sourceUrl: string;
  };
  legends: PublicCatalogLegend[];
  lichessEliteMonths: PublicCatalogLichessEliteMonth[];
  broadcasts: PublicCatalogBroadcast[];
  externalMegaBases: PublicCatalogExternalMegaBase[];
}

export type PublicDownloadSourceType = "twic" | "legend" | "lichess-elite" | "broadcast";

export interface PublicDownloadRequest {
  sourceType: PublicDownloadSourceType;
  label: string;
  targetMode: "new" | "existing";
  targetDatabaseId?: string;
  newDatabaseName?: string;
  skipDuplicates?: boolean;
  // Source-specific parameters
  twicIssues?: number[];
  legendId?: string;
  lichessEliteMonth?: string;
  broadcastId?: string;
}

export interface PublicDownloadJobStatus {
  jobId: string;
  sourceType: PublicDownloadSourceType;
  label: string;
  status: "downloading" | "extracting" | "importing" | "done" | "error" | "cancelled";
  stageText: string;
  currentStep: number;
  totalSteps: number;
  downloadedBytes: number;
  totalBytes: number;
  importedGames: number;
  skippedDuplicates: number;
  databaseId?: string;
  databaseName?: string;
  error?: string;
}

export interface StudyChapter {
  id: string;
  index: number;
  title: string;
  subtitle?: string;
  pgn: string;
  hasComments: boolean;
  plyCount: number;
  completed: boolean;
}

export interface StudyFolder {
  id: string;
  name: string;
  color?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudyBookSummary {
  id: string;
  name: string;
  description: string;
  folderId?: string | null;
  source: "pgn" | "lichess" | "manual";
  sourceUrl?: string;
  chapterCount: number;
  completedCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudyBookDetail extends StudyBookSummary {
  chapters: StudyChapter[];
}

export interface TablebaseMove {
  san: string;
  uci: string;
  category: string;
  dtz: number | null;
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
  zeroing: boolean;
}

export interface TablebaseResponse {
  fen: string;
  category: string; // win, maybe-win, cursed-win, draw, blessed-loss, maybe-loss, loss
  dtz: number | null;
  dtm: number | null;
  checkmate: boolean;
  stalemate: boolean;
  insufficientMaterial: boolean;
  moves: TablebaseMove[];
}

export interface ExplorerResponse {
  source: "local" | "polyglot" | "lichess-masters" | "lichess-online";
  fen: string;
  opening?: { eco?: string; name: string };
  totalGames: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
  moves: ExplorerMove[];
  topGames?: GameSummary[];
  bookName?: string;
}

export interface EngineInfo {
  id: string;
  name: string;
  author?: string;
  type: "builtin-wasm" | "native-uci";
  path?: string;
  version?: string;
  installed: boolean;
  catalogId?: string;
  options?: {
    threads: number;
    hash: number;
    multiPv: number;
  };
  /** Dynamically discovered UCI options announced by the engine binary */
  uciOptions?: UciOptionDescriptor[];
  /** User-saved UCI option overrides for this specific engine */
  customUciOptions?: Record<string, string | number | boolean>;
}

export interface EngineCatalogItem {
  id: string;
  name: string;
  description: string;
  author: string;
  repo: string; // GitHub owner/repo
  homepage: string;
  eloEstimate: string;
  assetKeywords: string[]; // Preferred Windows asset matching substrings
  license: string;
}

export interface ReportThresholds {
  best: number;       // default 0.01
  excellent: number;  // default 0.045
  okay: number;       // default 0.08
  inaccuracy: number; // default 0.12
  mistake: number;    // default 0.22
  // >= mistake => blunder
}

export interface ReportSettings {
  engineId: string;
  depth: number;
  movetimeMs: number;
  mode: "depth" | "movetime";
  multiPv: number;
  includeBrilliant: boolean;
  includeCritical: boolean;
  includeRisky?: boolean;
  includeMiss?: boolean;
  includeTheory: boolean;
  thresholds: ReportThresholds;
  annotatePgnComments: boolean;
  annotatePgnNags: boolean;
}

export interface GameReportMoveSummary {
  ply: number;
  san: string;
  color: PieceColor;
  classification?: Classification;
  accuracy?: number;
  evalBefore?: Evaluation;
  evalAfter?: Evaluation;
  bestMoveSan?: string;
  bestMoveUci?: string;
  bestLineSan?: string[];
  bestLineUci?: string[];
  replyLineSan?: string[];
  replyLineUci?: string[];
  secondBestEval?: Evaluation;
  pointLoss?: number;
  opening?: string;
}

export type MoveCoachMood =
  | "brilliant"
  | "great"
  | "positive"
  | "neutral"
  | "warning"
  | "danger";

export interface CoachBoardVisuals {
  arrows: BoardArrow[];
  circles: BoardCircle[];
}

export interface MoveCoachExplanation {
  headline: string;
  summary: string;
  detail?: string;
  tags: string[];
  mood: MoveCoachMood;
  bestMoveSan?: string;
  bestMoveUci?: string;
  bestLinePreview?: string;
  refutationPreview?: string;
  positionalNotes?: string[];
  sequenceNarrative?: string;
  visuals?: CoachBoardVisuals;
}

export type CoachAiProvider =
  | "offline"
  | "gemini"
  | "openai"
  | "anthropic"
  | "groq"
  | "deepseek"
  | "ollama"
  | "lmstudio"
  | "custom";

export type CoachPersonaId =
  | "tal"
  | "lasker"
  | "capablanca"
  | "fischer"
  | "alekhine"
  | "morphy"
  | "petrosian"
  | "botvinnik"
  | "cyberfish";

export interface CoachPersonaInfo {
  id: CoachPersonaId;
  name: string;
  shortNamePt: string;
  shortNameEn: string;
  titlePt: string;
  titleEn: string;
  stylePt: string;
  styleEn: string;
  avatar: string;
  aiPersonaPromptPt: string;
  aiPersonaPromptEn: string;
}

export interface CoachAiSettings {
  provider: CoachAiProvider;
  apiKey?: string;
  model: string;
  baseUrl?: string;
  autoExplain?: boolean;
  personaId?: CoachPersonaId;
}

export interface CoachChatMessage {
  role: "user" | "assistant";
  content: string;
  candidateMoveSan?: string;
  candidateEval?: string;
  timestamp?: number;
}

export interface LocalAiModelRecommendation {
  id: string;
  name: string;
  ollamaTag: string;
  sizeLabel: string;
  ramRequired: string;
  qualityPt: string;
  qualityEn: string;
  descriptionPt: string;
  descriptionEn: string;
  ollamaUrl: string;
  ggufUrl: string;
}

export interface CoachPositionDossier {
  fenBefore: string;
  fenAfter: string;
  ply: number;
  moveNumber: number;
  sideToMoveBefore: PieceColor;
  playedSan: string;
  classification?: Classification;
  accuracy?: number;
  opening?: string;
  phase: "opening" | "middlegame" | "endgame";
  evalBeforeText: string;
  evalAfterText: string;
  bestMoveSan?: string;
  bestLineText?: string;
  refutationLineText?: string;
  materialSummary: string;
  pieceMapSummary: string;
  detectedTactics: string[];
  detectedPositional: string[];
  offlineHeadline: string;
  offlineSummary: string;
  offlineDetail?: string;
  sequenceNarrative?: string;
  /** Layer 1: Step-by-step pre-simulated movie of the best continuation (chess.js verified) */
  bestLineMovie?: string[];
  /** Layer 1: Step-by-step pre-simulated movie of the opponent's refutation/reply (chess.js verified) */
  refutationMovie?: string[];
  /** Layer 2: Exact geometric X-Ray of attacks, defenses, pins, king safety & pawn structure */
  boardXRay?: string[];
  /** Layer 2: Immediate concrete threat if side-to-move were skipped (null-move threat scan) */
  immediateThreats?: string[];
  /** Validated legal moves & PV moves whitelist for the Layer 4 Fact-Checker */
  allowedMovesWhitelist?: string[];
}

export type GamePhaseKey = "opening" | "middlegame" | "endgame";

export interface GamePhaseSideStats {
  accuracy: number | null;
  moveCount: number;
  badge: Classification | null;
  inaccuracies: number;
  mistakes: number;
  misses: number;
  blunders: number;
}

export interface GamePhaseBreakdownItem {
  phase: GamePhaseKey;
  startPly: number | null;
  endPly: number | null;
  startMoveNum: number | null;
  endMoveNum: number | null;
  white: GamePhaseSideStats;
  black: GamePhaseSideStats;
}

export interface GamePhaseSummary {
  middlegameStartPly: number | null;
  endgameStartPly: number | null;
  phases: {
    opening: GamePhaseBreakdownItem;
    middlegame: GamePhaseBreakdownItem;
    endgame: GamePhaseBreakdownItem;
  };
}

export interface GameReport {
  whiteAccuracy: number;
  blackAccuracy: number;
  estimatedElo: {
    white: number;
    black: number;
  };
  counts: {
    white: Record<Classification, number>;
    black: Record<Classification, number>;
  };
  moves: GameReportMoveSummary[];
  phases?: GamePhaseSummary;
  engineName: string;
  depth: number;
  generatedAt: string;
}

export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
  highlightLight: string;
  highlightDark: string;
  selectedLight: string;
  selectedDark: string;
  coordLight: string;
  coordDark: string;
  source: string;
}

export interface PieceSetInfo {
  id: string;
  name: string;
  style: string;
  source: string;
}

export type ShortcutAction =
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
  | "togglePlayVsEngine";

export type KeyboardShortcuts = Record<ShortcutAction, string>;

export type AppLanguage = "pt" | "en";

export interface AppSettings {
  language?: AppLanguage;
  uiTheme: "dark" | "light";
  accentColor: string;
  boardThemeId: string;
  pieceSetId: string;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  showLastMove: boolean;
  showClassificationBadges: boolean;
  showMoveCoach?: boolean;
  showCoachArrows?: boolean;
  coachAi?: CoachAiSettings;
  showBestMoveArrow: boolean;
  showEvalBar: boolean;
  showEngineEvalIndicators?: boolean;
  showTablebase?: boolean;
  notationFontSize?: number;
  coachFontSize?: number;
  showPlayerBars: boolean;
  showMaterialCount?: boolean;
  enableBoardWheelNavigation?: boolean;
  showBoardExtras: boolean;
  showGameTabs: boolean;
  boardControlsDock?: "below-board" | "right-bottom";
  boardWidthPx: number;
  enableSounds: boolean;
  bindDrawingsToComments: boolean;
  defaultArrowColor: DrawingColor;
  engineArrowColor: string;
  lichessToken?: string;
  animationMs: number;
  boardScale: number;
  engineThreads: number;
  engineHashMb: number;
  engineMultiPv: number;
  engineDepth: number;
  activeEngineId: string;
  secondaryEngineEnabled?: boolean;
  secondaryEngineId?: string;
  secondaryEngineMultiPv?: number;
  secondaryEngineArrowColor?: string;
  showPrimaryEngineArrows?: boolean;
  showSecondaryEngineArrows?: boolean;
  pinEnginePanel?: boolean;
  analysisLayoutOrder?: "engine-top" | "notation-top";
  reportSettings: ReportSettings;
  shortcuts?: KeyboardShortcuts;
}

export interface BoardFeedbackOverlay {
  id: number;
  type: "wrong" | "correct";
  from: string;
  to: string;
}

export interface PlayEngineRequestOptions {
  engineId: string;
  maxStrength: boolean;
  elo: number;
  movetimeMs: number;
  threads?: number;
  hash?: number;
}

export type RepertoireDrillMode = "learn" | "review" | "drill";

export interface RepertoirePositionProgress {
  fenKey: string;
  status: "new" | "learning" | "mastered";
  streak: number;
  attempts: number;
  mistakes: number;
  intervalHours: number;
  ease: number;
  lastPracticedAt?: string;
  dueAt?: string;
}

export interface RepertoireCourseMeta {
  id: string;
  name: string;
  color: PieceColor;
  description: string;
  source?: string;
  lineCount: number;
  positionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RepertoireCourseSummary extends RepertoireCourseMeta {
  stats: {
    total: number;
    newCount: number;
    learningCount: number;
    masteredCount: number;
    dueCount: number;
    weakCount: number;
    masteryPct: number;
  };
}

export interface RepertoireCourseFull extends RepertoireCourseSummary {
  pgn: string;
  progress: Record<string, RepertoirePositionProgress>;
}

export type AppInstallMode =
  | "win-setup"
  | "win-portable"
  | "linux-appimage"
  | "linux-deb"
  | "dev"
  | "web";

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  releaseUrl: string;
  installMode: AppInstallMode;
  assetName: string | null;
  assetSizeBytes: number;
  assetDownloadUrl: string | null;
  checkedAt: string;
}

export interface AppUpdateProgress {
  stage: "downloading" | "installing" | "ready" | "canceled" | "error";
  percent: number;
  downloadedBytes: number;
  totalBytes: number;
  message: string;
}
