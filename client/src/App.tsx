import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Chess } from "chess.js";
import {
  BarChart3,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Circle,
  CloudDownload,
  Copy,
  Cpu,
  Database,
  Download,
  Eraser,
  Eye,
  Filter,
  GitBranch,
  Globe,
  GraduationCap,
  Grid,
  GripHorizontal,
  HelpCircle,
  Keyboard,
  Languages,
  Link2,
  Link2Off,
  ListTree,
  Maximize2,
  Minimize2,
  Minus,
  Moon,
  Palette,
  PanelBottom,
  PanelRight,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
  Sun,
  Swords,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  AppSettings,
  AppUpdateInfo,
  AppUpdateProgress,
  BoardArrow,
  BoardCircle,
  BoardFeedbackOverlay,
  CLASSIFICATION_META,
  Classification,
  CoachBoardVisuals,
  DEFAULT_APP_SETTINGS,
  DatabaseInfo,
  DrawingColor,
  EngineCatalogItem,
  EngineInfo,
  EngineLine,
  GameFilter,
  GameHeaders,
  GameReport,
  MoveNode,
  PaginatedGames,
  PieceColor,
  RepertoireCourseSummary,
  RepertoireDrillMode,
  ReportSettings,
  STARTING_FEN,
  StudyBookDetail,
  StudyChapter,
  TrainingPositionItem,
  buildGameReport,
  classifyMoveNode,
  cloneMoveTree,
  createEmptyHeaders,
  createNodeId,
  createRootNode,
  deleteNodeFromTree,
  deleteVariationBranchFromTree,
  extractTrainingPositions,
  findNodeById,
  getCoachPersona,
  getMainLineNodes,
  getOpeningName,
  getPathToNode,
  parsePgnGame,
  promoteVariationInTree,
  serializePgnGame,
  splitPgnGames,
  updatePositionSrs,
} from "@basychess/shared";
import { api, getWsUrl } from "./services/api";
import { liveMoveClassifierEngine, wasmEngine } from "./services/wasmEngine";
import { playErrorSound, playMoveSound, playSuccessChime } from "./services/sound";
import { EvalBar } from "./components/Board/EvalBar";
import { ChessBoard } from "./components/Board/ChessBoard";
import { MaterialStrip, computeMaterialImbalance } from "./components/Board/MaterialStrip";
import {
  PositionSetupBar,
  SetupTool,
  applyPieceToFen,
} from "./components/Board/PositionSetupBar";
import { NotationPanel } from "./components/Notation/NotationPanel";
import { EngineStrip } from "./components/Engine/EngineStrip";
import { EngineManagerModal } from "./components/Engine/EngineManagerModal";
import { OpeningExplorerPanel } from "./components/Explorer/OpeningExplorerPanel";
import { GameReportPanel } from "./components/Analysis/GameReportPanel";
import { MoveCoachCard } from "./components/Analysis/MoveCoachCard";
import { CoachAiSettingsModal } from "./components/Analysis/CoachAiSettingsModal";
import { TablebaseCard } from "./components/Analysis/TablebaseCard";
import {
  PlayVsEngineState,
  TimeControlPreset,
  TrainingModeBar,
  formatChessClock,
} from "./components/Analysis/TrainingModeBar";
import {
  ActiveTrainerSession,
  OpeningTrainerPanel,
} from "./components/Trainer/OpeningTrainerPanel";
import { DatabasePanel, PlayersPanel } from "./components/Database/DatabasePanel";
import { DatabaseManagerModal } from "./components/Database/DatabaseManagerModal";
import { PublicDatabasesModal } from "./components/Database/PublicDatabasesModal";
import { StudiesPanel } from "./components/Studies/StudiesPanel";
import {
  ImportExportModal,
  ImportJobProgress,
  OnlineImportModal,
} from "./components/ImportExport/ImportModals";
import { DesignSettingsModal } from "./components/Settings/DesignSettingsModal";
import { ShortcutsModal } from "./components/Settings/ShortcutsModal";
import { AboutHelpModal } from "./components/Help/AboutHelpModal";
import { matchesShortcut, resolveShortcuts } from "./services/shortcuts";
import { I18nProvider } from "./i18n";

declare global {
  interface Window {
    basychessDesktop?: {
      isElectron: boolean;
      setLanguage?: (lang: "pt" | "en") => void;
      onMenuAction: (cb: (action: string) => void) => () => void;
      getAppInfo?: () => Promise<{
        version: string;
        installMode: string;
        platform: string;
        githubUrl: string;
        releasesUrl: string;
      }>;
      checkForUpdates?: () => Promise<AppUpdateInfo>;
      downloadAndInstallUpdate?: (payload: {
        downloadUrl: string | null;
        assetName: string | null;
        releaseUrl: string;
      }) => Promise<{ ok: boolean; mode?: string; canceled?: boolean }>;
      cancelUpdateDownload?: () => Promise<{ ok: boolean }>;
      openExternal?: (url: string) => Promise<{ ok: boolean }>;
      onUpdateProgress?: (cb: (progress: AppUpdateProgress) => void) => () => void;
    };
  }
}

type RightTab = "notation" | "explorer" | "report" | "database" | "players" | "studies" | "trainer";

interface TreeSnapshot {
  moveTree: MoveNode;
  currentNodeId: string;
}

interface GameTabState {
  tabId: string;
  isFreeBoard: boolean;
  gameId: number | null;
  databaseId: string;
  headers: GameHeaders;
  moveTree: MoveNode;
  currentNodeId: string;
  undoStack: TreeSnapshot[];
  redoStack: TreeSnapshot[];
  dirty: boolean;
  flipped: boolean;
  report: GameReport | null;
  draftArrows: BoardArrow[];
  draftCircles: BoardCircle[];
  setupMode: boolean;
  setupFen: string;
}

const DISTINCT_ENGINE_COLOR_PALETTE = [
  "#06b6d4", // Cyan
  "#f59e0b", // Amber
  "#ec4899", // Magenta
  "#10b981", // Emerald
  "#a855f7", // Purple
  "#ef4444", // Red
  "#1d74e8", // Blue
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || "").replace("#", "").trim();
  if (clean.length !== 6) return [29, 116, 232];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function colorDistance(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

/** Ensures 2nd engine arrow color is clearly distinct from Primary unless user explicitly picked another distinct color */
function pickDistinctArrowColor(primaryHex: string, currentSecondaryHex?: string): string {
  const pri = primaryHex || "#1d74e8";
  if (currentSecondaryHex && colorDistance(pri, currentSecondaryHex) >= 120) {
    return currentSecondaryHex;
  }
  let best = DISTINCT_ENGINE_COLOR_PALETTE[0];
  let bestDist = -1;
  for (const hex of DISTINCT_ENGINE_COLOR_PALETTE) {
    const d = colorDistance(pri, hex);
    if (d > bestDist) {
      bestDist = d;
      best = hex;
    }
  }
  return best;
}

function getVariationMovePrefix(parentFen: string): string {
  const parts = (parentFen || "").split(" ");
  const isWhite = parts[1] !== "b";
  const num = parseInt(parts[5] || "1", 10) || 1;
  return isWhite ? `${num}.` : `${num}...`;
}

function buildVariationPreview(node: MoveNode, maxExtra = 4): string {
  const parts: string[] = [];
  let curr: MoveNode | undefined = node.children[0];
  for (let i = 0; i < maxExtra && curr; i++) {
    if (curr.san) parts.push(curr.san);
    curr = curr.children[0];
  }
  return parts.join(" ");
}

const DEFAULT_FILTER: GameFilter = {
  databaseId: "__all__",
  boardFilterMode: "none",
  eloMatchMode: "both",
  titleMatchMode: "either",
  sortBy: "date",
  sortDir: "desc",
  page: 1,
  pageSize: 50,
};

let _tabSeq = 1;
function createFreeGameTab(fen = STARTING_FEN, databaseId = ""): GameTabState {
  const root = createRootNode(fen);
  const headers = createEmptyHeaders();
  headers.White = "Brancas";
  headers.Black = "Pretas";
  headers.Event = "Tabuleiro Livre";
  return {
    tabId: `tab_${Date.now().toString(36)}_${_tabSeq++}`,
    isFreeBoard: true,
    gameId: null,
    databaseId,
    headers,
    moveTree: root,
    currentNodeId: root.id,
    undoStack: [],
    redoStack: [],
    dirty: false,
    flipped: false,
    report: null,
    draftArrows: [],
    draftCircles: [],
    setupMode: false,
    setupFen: fen,
  };
}

function getTabLabel(tab: GameTabState, isEn = false): string {
  if (tab.setupMode) return isEn ? "Position Setup" : "Montar Posição";
  if (tab.isFreeBoard && !tab.gameId && tab.headers.White === "Brancas" && tab.headers.Black === "Pretas") {
    return isEn ? "Free Board" : "Tabuleiro Livre";
  }
  const w = tab.headers.White || "?";
  const b = tab.headers.Black || "?";
  return `${w} vs ${b}`;
}

export const App: React.FC = () => {
  // === Settings & Focus/Distraction Modes ===
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [rightTab, setRightTab] = useState<RightTab>("notation");
  const [zenMode, setZenMode] = useState(false);
  const [zenSplitPct, setZenSplitPct] = useState(50);
  const [hideRightPanel, setHideRightPanel] = useState(false);
  const [showViewMenu, setShowViewMenu] = useState(false);
  const [showImportMenu, setShowImportMenu] = useState(false);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [resizingSplit, setResizingSplit] = useState(false);
  const [draggingControls, setDraggingControls] = useState(false);
  const [dropTarget, setDropTarget] = useState<"below-board" | "right-bottom" | null>(null);
  const controlsWrapRef = useRef<HTMLDivElement | null>(null);

  // === Databases & Games ===
  const [databases, setDatabases] = useState<DatabaseInfo[]>([]);
  const [activeDatabaseId, setActiveDatabaseId] = useState<string>("__all__");
  const [filter, setFilter] = useState<GameFilter>(DEFAULT_FILTER);
  const [gamesData, setGamesData] = useState<PaginatedGames>({
    games: [],
    total: 0,
    page: 1,
    pageSize: 50,
  });
  const [loadingGames, setLoadingGames] = useState(false);

  // === Multi-Tab Games State ===
  const [gameTabs, setGameTabs] = useState<GameTabState[]>(() => [createFreeGameTab()]);
  const [activeGameTabId, setActiveGameTabId] = useState<string>(() => gameTabs[0].tabId);
  const [setupTool, setSetupTool] = useState<SetupTool>("wQ");

  const activeTab = useMemo(
    () => gameTabs.find((t) => t.tabId === activeGameTabId) || gameTabs[0],
    [gameTabs, activeGameTabId]
  );
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const updateActiveTab = useCallback(
    (updater: (tab: GameTabState) => GameTabState) => {
      setGameTabs((prev) =>
        prev.map((t) => (t.tabId === activeTab.tabId ? updater(t) : t))
      );
    },
    [activeTab.tabId]
  );

  const currentNode = useMemo(
    () => findNodeById(activeTab.moveTree, activeTab.currentNodeId) || activeTab.moveTree,
    [activeTab.moveTree, activeTab.currentNodeId]
  );

  const activeMainLineNodes = useMemo(
    () => getMainLineNodes(activeTab.moveTree),
    [activeTab.moveTree]
  );

  const activeBoardFen = activeTab.setupMode ? activeTab.setupFen : currentNode.fen;

  // === Engines & Live Analysis (Primary + Optional Secondary Comparison Engine) ===
  const [installedEngines, setInstalledEngines] = useState<EngineInfo[]>([]);
  const [engineCatalog, setEngineCatalog] = useState<EngineCatalogItem[]>([]);
  const [cpuCores, setCpuCores] = useState<number>(4);
  const [engineRunning, setEngineRunning] = useState(false);
  const [liveLines, setLiveLines] = useState<EngineLine[]>([]);
  const [secondaryEngineRunning, setSecondaryEngineRunning] = useState(false);
  const [secondaryLiveLines, setSecondaryLiveLines] = useState<EngineLine[]>([]);
  const [draggedAnalysisBlock, setDraggedAnalysisBlock] = useState<"engine" | "notation" | null>(null);
  const [dropOverAnalysisBlock, setDropOverAnalysisBlock] = useState<"engine" | "notation" | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<
    Record<string, { stage: string; percent: number; message: string }>
  >({});
  const [importProgress, setImportProgress] = useState<ImportJobProgress | null>(null);

  // === Game Report ===
  const [analyzingReport, setAnalyzingReport] = useState(false);
  const [evaluatingLiveMove, setEvaluatingLiveMove] = useState(false);
  const [reportProgress, setReportProgress] = useState({ done: 0, total: 0 });
  const liveEvalAbortRef = useRef<AbortController | null>(null);
  const reportAbortRef = useRef<AbortController | null>(null);
  const activeBatchRequestIdRef = useRef<string | null>(null);
  const lastWheelRef = useRef<number>(0);
  const wsBatchResolversRef = useRef<
    Map<string, { resolve: (r: EngineLine[][]) => void; reject: (e: Error) => void }>
  >(new Map());
  const wsPlayResolversRef = useRef<
    Map<string, { resolve: (r: { uci: string; engineName: string; effectiveLabel: string }) => void; reject: (e: Error) => void }>
  >(new Map());
  const activePlayReqIdRef = useRef<string | null>(null);

  // === Interactive Training Modes (Play vs Engine w/ Elo/Max + Clocks + Premove + LotusChess Opening Trainer) ===
  const [playState, setPlayState] = useState<PlayVsEngineState>({
    active: false,
    userColor: "w",
    engineId: "builtin-stockfish-wasm",
    maxStrength: false,
    elo: 1600,
    movetimeMs: 650,
    timeControlId: "5+0",
    baseSec: 300,
    incSec: 0,
    whiteTimeMs: 300_000,
    blackTimeMs: 300_000,
    clockStarted: false,
    gameOver: false,
    premoveEnabled: true,
    thinking: false,
    statusText: undefined,
  });
  const [queuedPremove, setQueuedPremove] = useState<{
    from: string;
    to: string;
    promotion?: string;
  } | null>(null);
  const playThinkingRef = useRef(false);

  const [repertoires, setRepertoires] = useState<RepertoireCourseSummary[]>([]);
  const [loadingRepertoires, setLoadingRepertoires] = useState(false);
  const [trainerSession, setTrainerSession] = useState<ActiveTrainerSession | null>(null);
  const [trainerGuideArrows, setTrainerGuideArrows] = useState<BoardArrow[]>([]);
  const [trainerGuideCircles, setTrainerGuideCircles] = useState<BoardCircle[]>([]);
  const [coachVisuals, setCoachVisuals] = useState<CoachBoardVisuals>({ arrows: [], circles: [] });
  const handleUpdateCoachVisuals = useCallback((next: CoachBoardVisuals) => {
    const safeNext: CoachBoardVisuals = {
      arrows: next?.arrows || [],
      circles: next?.circles || [],
    };
    setCoachVisuals((prev) => {
      if (
        prev.arrows.length === safeNext.arrows.length &&
        prev.circles.length === safeNext.circles.length &&
        prev.arrows.every(
          (a, i) =>
            a.from === safeNext.arrows[i].from &&
            a.to === safeNext.arrows[i].to &&
            a.color === safeNext.arrows[i].color
        ) &&
        prev.circles.every(
          (c, i) =>
            c.square === safeNext.circles[i].square &&
            c.color === safeNext.circles[i].color
        )
      ) {
        return prev;
      }
      return safeNext;
    });
  }, []);
  const [boardFeedback, setBoardFeedback] = useState<BoardFeedbackOverlay | null>(null);
  const [variationChoiceNodeId, setVariationChoiceNodeId] = useState<string | null>(null);
  const [variationPickerIdx, setVariationPickerIdx] = useState<number>(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trainerNavTimerRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // === Modals & Toast ===
  const [showImportModal, setShowImportModal] = useState(false);
  const [showPublicCatalogModal, setShowPublicCatalogModal] = useState(false);
  const [showOnlineModal, setShowOnlineModal] = useState(false);
  const [showEngineModal, setShowEngineModal] = useState(false);
  const [showDesignModal, setShowDesignModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showCoachAiModal, setShowCoachAiModal] = useState(false);
  const [appVersion, setAppVersion] = useState("1.4.0");
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateProgress, setUpdateProgress] = useState<AppUpdateProgress | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const notifiedUpdateVersionRef = useRef<string | null>(null);
  const [showDbManagerModal, setShowDbManagerModal] = useState(false);
  const [openCommentRequest, setOpenCommentRequest] = useState<{
    seq: number;
    nodeId: string;
  } | null>(null);
  const [deletedGamesUndoStack, setDeletedGamesUndoStack] = useState<number[][]>([]);
  const [pendingReportGameId, setPendingReportGameId] = useState<number | null>(null);
  const [activeStudySession, setActiveStudySession] = useState<{
    study: StudyBookDetail;
    chapterId: string;
    tabId: string;
  } | null>(null);
  const activeStudyChapterId = activeStudySession?.chapterId || null;

  // Sync UI language with Electron native OS menu
  const appLang: "pt" | "en" = settings.language === "en" ? "en" : "pt";
  const isEn = appLang === "en";
  const tr = useCallback((pt: string, en: string) => (appLang === "en" ? en : pt), [appLang]);

  useEffect(() => {
    window.basychessDesktop?.setLanguage?.(appLang);
    document.documentElement.lang = appLang === "en" ? "en" : "pt-BR";
  }, [appLang]);

  // Clear any pending comment-dialog shortcut whenever switching tabs or games
  useEffect(() => {
    setOpenCommentRequest(null);
  }, [rightTab, activeGameTabId]);
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3800);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", settings.uiTheme);
  }, [settings.uiTheme]);

  // === Initial Data Load ===
  const refreshDatabases = useCallback(async () => {
    const list = await api.listDatabases();
    setDatabases(list);
    setActiveDatabaseId((prev) => {
      if (list.length === 0) return "__all__";
      if (prev === "__all__") return prev;
      if (!list.some((d) => d.id === prev)) return list[0].id;
      return prev;
    });
    return list;
  }, []);

  const refreshEngines = useCallback(async () => {
    const data = await api.listEngines();
    setInstalledEngines(data.installed);
    setEngineCatalog(data.catalog);
    if (typeof data.cpuCores === "number" && data.cpuCores > 0) {
      setCpuCores(data.cpuCores);
    }
  }, []);

  const refreshRepertoires = useCallback(async () => {
    setLoadingRepertoires(true);
    try {
      const list = await api.listRepertoires();
      setRepertoires(list);
    } catch {
    } finally {
      setLoadingRepertoires(false);
    }
  }, []);

  useEffect(() => {
    api.getSettings().then((s) => {
      const normalizedSecColor = pickDistinctArrowColor(
        s.engineArrowColor || "#1d74e8",
        s.secondaryEngineArrowColor
      );
      const merged =
        normalizedSecColor !== s.secondaryEngineArrowColor
          ? { ...s, secondaryEngineArrowColor: normalizedSecColor }
          : s;
      setSettings(merged);
      setPlayState((p) => ({ ...p, engineId: merged.activeEngineId || "builtin-stockfish-wasm" }));
    }).catch(() => {});
    refreshEngines().catch(() => {});
    refreshRepertoires().catch(() => {});
    refreshDatabases()
      .then((list) => {
        if (list.length > 0) {
          setActiveDatabaseId(list[0].id);
          setFilter((f) => ({ ...f, databaseId: list[0].id }));
        }
      })
      .catch(() => {});
  }, [refreshDatabases, refreshEngines, refreshRepertoires]);

  // === WebSocket Setup ===
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout>;

    const connect = () => {
      if (closed) return;
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "uci-lines") {
            if (msg.slot === "secondary") {
              setSecondaryLiveLines(msg.lines || []);
            } else {
              setLiveLines(msg.lines || []);
            }
          } else if (msg.type === "engine-download-progress") {
            setDownloadStatus((prev) => ({
              ...prev,
              [msg.catalogId]: {
                stage: msg.stage,
                percent: msg.percent,
                message: msg.message,
              },
            }));
          } else if (msg.type === "import-progress") {
            setImportProgress(msg as ImportJobProgress);
          } else if (msg.type === "uci-batch-progress") {
            setReportProgress({ done: msg.done, total: msg.total });
          } else if (msg.type === "uci-batch-done") {
            const p = wsBatchResolversRef.current.get(msg.requestId);
            if (p) {
              wsBatchResolversRef.current.delete(msg.requestId);
              p.resolve(msg.results);
            }
          } else if (msg.type === "uci-batch-error") {
            const p = wsBatchResolversRef.current.get(msg.requestId);
            if (p) {
              wsBatchResolversRef.current.delete(msg.requestId);
              p.reject(new Error(msg.error));
            }
          } else if (msg.type === "uci-play-result") {
            const p = wsPlayResolversRef.current.get(msg.requestId);
            if (p) {
              wsPlayResolversRef.current.delete(msg.requestId);
              p.resolve({
                uci: msg.uci,
                engineName: msg.engineName,
                effectiveLabel: msg.effectiveLabel,
              });
            }
          } else if (msg.type === "uci-play-error") {
            const p = wsPlayResolversRef.current.get(msg.requestId);
            if (p) {
              wsPlayResolversRef.current.delete(msg.requestId);
              p.reject(new Error(msg.error));
            }
          }
        } catch {}
      };

      ws.onclose = () => {
        if (!closed) reconnectTimer = setTimeout(connect, 2000);
      };
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      // If primary arrow color changed (or 2nd engine was just enabled) without an explicit secondary color override,
      // automatically guarantee the 2nd engine arrow color is visually distinct from primary and persist it!
      if (
        (patch.engineArrowColor !== undefined || patch.secondaryEngineEnabled === true) &&
        patch.secondaryEngineArrowColor === undefined
      ) {
        next.secondaryEngineArrowColor = pickDistinctArrowColor(
          next.engineArrowColor || "#1d74e8",
          next.secondaryEngineArrowColor
        );
      }
      api.saveSettings(next).catch(() => {});
      return next;
    });
  }, []);

  const updateReportSettings = useCallback((patch: Partial<ReportSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        reportSettings: {
          ...prev.reportSettings,
          ...patch,
          thresholds: {
            ...prev.reportSettings.thresholds,
            ...(patch.thresholds || {}),
          },
        },
      };
      api.saveSettings(next).catch(() => {});
      return next;
    });
  }, []);

  // === Resizable Board Splitter ===
  const handleStartSplitDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    setResizingSplit(true);
    const startX = e.clientX;
    const startWidth = settings.boardWidthPx || 500;

    const onMove = (ev: PointerEvent) => {
      const next = Math.max(360, Math.min(860, Math.round(startWidth + (ev.clientX - startX))));
      setSettings((prev) => ({ ...prev, boardWidthPx: next }));
    };
    const onUp = (ev: PointerEvent) => {
      setResizingSplit(false);
      const finalW = Math.max(360, Math.min(860, Math.round(startWidth + (ev.clientX - startX))));
      updateSettings({ boardWidthPx: finalW });
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleStartZenSplitDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    setResizingSplit(true);
    const onMove = (ev: PointerEvent) => {
      const pct = Math.max(36, Math.min(68, Math.round((ev.clientX / window.innerWidth) * 100)));
      setZenSplitPct(pct);
    };
    const onUp = () => {
      setResizingSplit(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // === Query Games ===
  const fetchFilteredGames = useCallback(
    async (f: GameFilter, boardFen: string) => {
      setLoadingGames(true);
      try {
        const effective: GameFilter = {
          ...f,
          databaseId: activeDatabaseId,
          boardFen: f.boardFilterMode && f.boardFilterMode !== "none" ? boardFen : undefined,
        };
        const res = await api.queryGames(effective);
        setGamesData(res);
      } catch (err: any) {
        notify(`Erro ao filtrar base: ${err.message}`);
      } finally {
        setLoadingGames(false);
      }
    },
    [activeDatabaseId, notify]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchFilteredGames(filter, activeBoardFen);
    }, 100);
    return () => clearTimeout(t);
  }, [
    filter,
    activeDatabaseId,
    filter.boardFilterMode && filter.boardFilterMode !== "none" ? activeBoardFen : "",
    fetchFilteredGames,
  ]);

  // === Real-time Engine Evaluation (Primary Slot) ===
  useEffect(() => {
    const activeEng = installedEngines.find((e) => e.id === settings.activeEngineId);
    const isNative = activeEng?.type === "native-uci";
    const secEng = installedEngines.find((e) => e.id === settings.secondaryEngineId);
    const secUsingWasm =
      Boolean(settings.secondaryEngineEnabled) &&
      secondaryEngineRunning &&
      secEng?.type !== "native-uci";

    if (!engineRunning || activeTab.setupMode) {
      if (!secUsingWasm) wasmEngine.stop();
      setLiveLines([]);
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "uci-stop", slot: "primary" }));
      }
      return;
    }

    setLiveLines([]);
    const bothNativeRunning =
      isNative &&
      Boolean(settings.secondaryEngineEnabled) &&
      secondaryEngineRunning &&
      secEng?.type === "native-uci";
    const effectiveThreads = bothNativeRunning
      ? Math.max(1, Math.min(settings.engineThreads, Math.floor(cpuCores / 2)))
      : settings.engineThreads;

    if (isNative) {
      if (!secUsingWasm) wasmEngine.stop();
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "uci-start",
            slot: "primary",
            engineId: activeEng.id,
            fen: currentNode.fen,
            threads: effectiveThreads,
            hash: settings.engineHashMb,
            multiPv: settings.engineMultiPv,
            depth: settings.engineDepth,
          })
        );
      }
    } else {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "uci-stop", slot: "primary" }));
      }
      void wasmEngine.startLive(
        currentNode.fen,
        {
          multiPv: settings.engineMultiPv,
          depth: settings.engineDepth,
          hashMb: settings.engineHashMb,
        },
        (lines) => setLiveLines(lines)
      );
    }
  }, [
    engineRunning,
    secondaryEngineRunning,
    settings.secondaryEngineEnabled,
    settings.secondaryEngineId,
    activeTab.setupMode,
    currentNode.fen,
    settings.activeEngineId,
    settings.engineMultiPv,
    settings.engineDepth,
    settings.engineThreads,
    settings.engineHashMb,
    cpuCores,
    installedEngines,
  ]);

  // === Real-time Engine Evaluation (Secondary Comparison Slot) ===
  useEffect(() => {
    const primaryEng = installedEngines.find((e) => e.id === settings.activeEngineId);
    const primaryUsingWasm = engineRunning && primaryEng?.type !== "native-uci";

    if (!settings.secondaryEngineEnabled || !secondaryEngineRunning || activeTab.setupMode) {
      setSecondaryLiveLines([]);
      if (!primaryUsingWasm) {
        const secEngNow = installedEngines.find((e) => e.id === settings.secondaryEngineId);
        if (secEngNow?.type !== "native-uci") wasmEngine.stop();
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "uci-stop", slot: "secondary" }));
      }
      return;
    }

    const effectiveSecId =
      settings.secondaryEngineId && installedEngines.some((e) => e.id === settings.secondaryEngineId)
        ? settings.secondaryEngineId
        : installedEngines.find((e) => e.id !== settings.activeEngineId)?.id ||
          installedEngines[0]?.id ||
          "builtin-stockfish-wasm";

    const secEng = installedEngines.find((e) => e.id === effectiveSecId);
    const isNative = secEng?.type === "native-uci";
    const secMultiPv = Math.max(1, Math.min(3, settings.secondaryEngineMultiPv || 2));

    setSecondaryLiveLines([]);

    if (isNative) {
      const bothNativeRunning = engineRunning && primaryEng?.type === "native-uci";
      const effectiveThreads = bothNativeRunning
        ? Math.max(1, Math.min(settings.engineThreads, Math.floor(cpuCores / 2)))
        : settings.engineThreads;

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: "uci-start",
            slot: "secondary",
            engineId: secEng.id,
            fen: currentNode.fen,
            threads: effectiveThreads,
            hash: settings.engineHashMb,
            multiPv: secMultiPv,
            depth: settings.engineDepth,
          })
        );
      }
    } else {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "uci-stop", slot: "secondary" }));
      }
      if (primaryUsingWasm) {
        notify(
          tr(
            "A engine WASM embutida suporta apenas 1 instância por vez. Selecione uma engine nativa UCI (ex.: Stockfish, Patricia) em um dos slots.",
            "The built-in WASM engine supports 1 instance at a time. Select a native UCI engine (e.g. Stockfish, Patricia) in one of the slots."
          )
        );
        setSecondaryEngineRunning(false);
        return;
      }
      void wasmEngine.startLive(
        currentNode.fen,
        {
          multiPv: secMultiPv,
          depth: settings.engineDepth,
          hashMb: settings.engineHashMb,
        },
        (lines) => setSecondaryLiveLines(lines)
      );
    }
  }, [
    settings.secondaryEngineEnabled,
    secondaryEngineRunning,
    settings.secondaryEngineId,
    settings.secondaryEngineMultiPv,
    engineRunning,
    settings.activeEngineId,
    activeTab.setupMode,
    currentNode.fen,
    settings.engineDepth,
    settings.engineThreads,
    settings.engineHashMb,
    cpuCores,
    installedEngines,
    notify,
    tr,
  ]);

  // === Multi-Tab Operations ===
  const openFreeBoardTab = useCallback(
    (fen = STARTING_FEN, enterSetup = false) => {
      const dbId = activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || "";
      const newTab = createFreeGameTab(fen, dbId);
      if (enterSetup) {
        newTab.setupMode = true;
        newTab.setupFen = fen;
      }
      setGameTabs((prev) => [...prev, newTab]);
      setActiveGameTabId(newTab.tabId);
      setHideRightPanel(false);
    },
    [activeDatabaseId, databases]
  );

  const openGameInTab = useCallback(
    async (gameId: number, replaceEmptyInitial = false) => {
      // If game is already open in a tab, switch directly to it!
      const alreadyOpen = gameTabs.find((t) => t.gameId === gameId);
      if (alreadyOpen) {
        setActiveGameTabId(alreadyOpen.tabId);
        return;
      }

      try {
        const game = await api.getGame(gameId);
        const parsed = parsePgnGame(game.pgn);
        let parsedReport: GameReport | null = null;
        if (game.reportJson) {
          try {
            parsedReport = JSON.parse(game.reportJson) as GameReport;
            const chain = getMainLineNodes(parsed.root);
            for (const rm of parsedReport.moves) {
              const node = chain[rm.ply];
              if (node) {
                if (rm.classification) node.classification = rm.classification;
                if (rm.accuracy !== undefined) node.accuracy = rm.accuracy;
              }
            }
          } catch {}
        }

        const newTab: GameTabState = {
          tabId: `tab_${Date.now().toString(36)}_${_tabSeq++}`,
          isFreeBoard: false,
          gameId: game.id,
          databaseId: game.databaseId,
          headers: parsed.headers,
          moveTree: parsed.root,
          currentNodeId: parsed.root.id,
          undoStack: [],
          redoStack: [],
          dirty: false,
          flipped: false,
          report: parsedReport,
          draftArrows: [],
          draftCircles: [],
          setupMode: false,
          setupFen: parsed.root.fen,
        };

        setGameTabs((prev) => {
          // Replace pristine untouched single Tabuleiro Livre on first open
          if (
            replaceEmptyInitial &&
            prev.length === 1 &&
            prev[0].isFreeBoard &&
            !prev[0].dirty &&
            prev[0].moveTree.children.length === 0
          ) {
            return [newTab];
          }
          return [...prev, newTab];
        });
        setActiveGameTabId(newTab.tabId);
      } catch (err: any) {
        notify(`Erro ao abrir partida: ${err.message}`);
      }
    },
    [gameTabs, notify]
  );

  const closeGameTab = useCallback(
    (tabId: string) => {
      const target = gameTabs.find((t) => t.tabId === tabId);
      if (!target) return;
      if (target.dirty && !window.confirm(`A aba "${getTabLabel(target)}" tem alterações não salvas. Fechar mesmo assim?`)) {
        return;
      }

      setGameTabs((prev) => {
        const remaining = prev.filter((t) => t.tabId !== tabId);
        if (remaining.length === 0) {
          const fallback = createFreeGameTab(
            STARTING_FEN,
            activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || ""
          );
          setActiveGameTabId(fallback.tabId);
          return [fallback];
        }
        if (activeGameTabId === tabId) {
          const closedIdx = prev.findIndex((t) => t.tabId === tabId);
          const nextTab = remaining[Math.max(0, closedIdx - 1)] || remaining[0];
          setActiveGameTabId(nextTab.tabId);
        }
        return remaining;
      });
    },
    [gameTabs, activeGameTabId, activeDatabaseId, databases]
  );

  // Always start cleanly on Tabuleiro Livre (no auto-opening a database game on launch)

  // === Undo / Redo Stack ===
  const pushUndoSnapshot = (tab: GameTabState): TreeSnapshot[] => {
    const snap: TreeSnapshot = {
      moveTree: cloneMoveTree(tab.moveTree),
      currentNodeId: tab.currentNodeId,
    };
    return [...tab.undoStack.slice(-59), snap];
  };

  const handleUndo = useCallback(() => {
    if (activeTab.undoStack.length === 0) return;
    updateActiveTab((t) => {
      if (t.undoStack.length === 0) return t;
      const prevSnap = t.undoStack[t.undoStack.length - 1];
      const currSnap: TreeSnapshot = {
        moveTree: cloneMoveTree(t.moveTree),
        currentNodeId: t.currentNodeId,
      };
      return {
        ...t,
        moveTree: prevSnap.moveTree,
        currentNodeId: prevSnap.currentNodeId,
        undoStack: t.undoStack.slice(0, -1),
        redoStack: [...t.redoStack.slice(-59), currSnap],
        dirty: true,
        draftArrows: [],
        draftCircles: [],
      };
    });
    notify("Desfeito (Ctrl+Z)");
  }, [activeTab.undoStack.length, updateActiveTab, notify]);

  const handleRedo = useCallback(() => {
    if (activeTab.redoStack.length === 0) return;
    updateActiveTab((t) => {
      if (t.redoStack.length === 0) return t;
      const nextSnap = t.redoStack[t.redoStack.length - 1];
      const currSnap: TreeSnapshot = {
        moveTree: cloneMoveTree(t.moveTree),
        currentNodeId: t.currentNodeId,
      };
      return {
        ...t,
        moveTree: nextSnap.moveTree,
        currentNodeId: nextSnap.currentNodeId,
        redoStack: t.redoStack.slice(0, -1),
        undoStack: [...t.undoStack.slice(-59), currSnap],
        dirty: true,
        draftArrows: [],
        draftCircles: [],
      };
    });
    notify("Refeito (Ctrl+Y)");
  }, [activeTab.redoStack.length, updateActiveTab, notify]);

  // === Real-Time Live Move Classification when Game Already Has a Report ===
  const evaluateVariationMoveLive = useCallback(
    async (tabId: string, parentNode: MoveNode, childNode: MoveNode) => {
      // Cancel any previous in-flight single-move eval
      liveEvalAbortRef.current?.abort();
      const abort = new AbortController();
      liveEvalAbortRef.current = abort;
      setEvaluatingLiveMove(true);

      try {
        const rs = settings.reportSettings;
        const needParentEval = !parentNode.engineLines || parentNode.engineLines.length === 0;
        const fensToEval = needParentEval ? [parentNode.fen, childNode.fen] : [childNode.fen];

        const evalResults = await liveMoveClassifierEngine.evaluateBatch(
          fensToEval,
          {
            depth: Math.min(13, Math.max(10, rs.depth)),
            movetimeMs: Math.min(350, rs.movetimeMs),
            mode: "depth",
            multiPv: Math.max(2, rs.multiPv),
          },
          () => {},
          abort.signal
        );

        if (abort.signal.aborted) return;

        const parentLines = needParentEval ? evalResults[0] : parentNode.engineLines!;
        const childLines = needParentEval ? evalResults[1] : evalResults[0];

        const parentCopy: MoveNode = { ...parentNode, engineLines: parentLines };
        const childCopy: MoveNode = { ...childNode, engineLines: childLines };
        const { classification, accuracy } = classifyMoveNode(parentCopy, childCopy, rs);

        setGameTabs((prev) =>
          prev.map((tab) => {
            if (tab.tabId !== tabId) return tab;
            const cloned = cloneMoveTree(tab.moveTree);
            const pNode = findNodeById(cloned, parentNode.id);
            const cNode = findNodeById(cloned, childNode.id);
            if (pNode && needParentEval) pNode.engineLines = parentLines;
            if (cNode) {
              cNode.engineLines = childLines;
              if (classification) cNode.classification = classification;
              if (accuracy !== undefined) cNode.accuracy = accuracy;
            }
            return { ...tab, moveTree: cloned };
          })
        );
      } catch {
        // Ignore canceled evaluations
      } finally {
        if (liveEvalAbortRef.current === abort) {
          setEvaluatingLiveMove(false);
        }
      }
    },
    [settings.reportSettings]
  );

  // === Board Visual Feedback (Wrong / Correct flash) & Trainer Navigation Helpers ===
  const triggerBoardFeedback = useCallback(
    (type: "wrong" | "correct", from: string, to: string) => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setBoardFeedback({ id, type, from, to });
      feedbackTimerRef.current = setTimeout(
        () => {
          setBoardFeedback((curr) => (curr && curr.id === id ? null : curr));
        },
        type === "wrong" ? 950 : 520
      );
    },
    []
  );

  const clearTrainerTimers = useCallback(() => {
    trainerNavTimerRef.current.forEach((t) => clearTimeout(t));
    trainerNavTimerRef.current = [];
  }, []);

  const presentTrainerTarget = useCallback(
    (
      target: TrainingPositionItem,
      mode: RepertoireDrillMode,
      progressMap: Record<string, any>,
      currentBoardNodeId: string,
      targetTabId?: string
    ) => {
      clearTrainerTimers();
      setTrainerGuideArrows([]);
      setTrainerGuideCircles([]);

      const applyNode = (nodeId: string, soundSan?: string) => {
        setGameTabs((prev) =>
          prev.map((t) =>
            t.tabId === (targetTabId || activeTab.tabId)
              ? { ...t, currentNodeId: nodeId, draftArrows: [], draftCircles: [] }
              : t
          )
        );
        if (soundSan) playMoveSound(soundSan, settings.enableSounds);
      };

      const maybeShowLearnGuide = () => {
        const isBrandNew = !progressMap[target.fenKey] || progressMap[target.fenKey].status === "new";
        if (mode === "learn" && isBrandNew && target.expectedMoves[0]) {
          const best = target.expectedMoves[0];
          setTrainerGuideArrows([{ from: best.from, to: best.to, color: "G" }]);
          setTrainerGuideCircles([{ square: best.from, color: "Y" }]);
          setTrainerSession((s) =>
            s
              ? {
                  ...s,
                  feedback: {
                    type: "learn",
                    text: `Nova linha! Jogue ${best.san} (${best.from.toUpperCase()}→${best.to.toUpperCase()}) para memorizar.`,
                    comment: best.comment || target.parentComment || undefined,
                  },
                }
              : s
          );
        }
      };

      const parentId =
        target.pathNodeIds.length >= 2
          ? target.pathNodeIds[target.pathNodeIds.length - 2]
          : null;
      const lastOppSan = target.pathSans[target.pathSans.length - 1];

      if (parentId && currentBoardNodeId === parentId) {
        // Natural move-by-move flow: opponent smoothly plays their reply!
        const t1 = setTimeout(() => {
          applyNode(target.nodeId, lastOppSan);
          maybeShowLearnGuide();
        }, 320);
        trainerNavTimerRef.current.push(t1);
      } else if (parentId) {
        // Jumping to another branch or a reinforcement position: show 1 ply before, then animate opponent's move!
        applyNode(parentId);
        const t1 = setTimeout(() => {
          applyNode(target.nodeId, lastOppSan);
          maybeShowLearnGuide();
        }, 340);
        trainerNavTimerRef.current.push(t1);
      } else {
        applyNode(target.nodeId);
        maybeShowLearnGuide();
      }
    },
    [activeTab.tabId, clearTrainerTimers, settings.enableSounds]
  );

  // === Playing Moves & Tree Navigation ===
  const playMoveOnBoard = useCallback(
    (from: string, to: string, promotion?: string, bypassPlayGuard = false): boolean => {
      if (activeTab.setupMode) return false;
      try {
        const chess = new Chess(currentNode.fen);
        const turnBefore = chess.turn();

        if (playState.active && !bypassPlayGuard && (playState.gameOver || playState.thinking || turnBefore !== playState.userColor)) {
          return false;
        }

        // Intercept moves when LotusChess Opening Trainer session is active!
        if (trainerSession && !trainerSession.completed) {
          const currentTarget = trainerSession.queue[trainerSession.currentIndex];
          if (!currentTarget) return false;
          if (turnBefore !== trainerSession.userColor) return false;

          const moved = chess.move({ from, to, promotion });
          if (!moved) return false;

          const matched = currentTarget.expectedMoves.find(
            (m) => m.from === moved.from && m.to === moved.to && m.san === moved.san
          );

          if (matched) {
            clearTrainerTimers();
            setTrainerGuideArrows([]);
            setTrainerGuideCircles([]);
            updateActiveTab((t) => ({
              ...t,
              currentNodeId: matched.childId,
              draftArrows: [],
              draftCircles: [],
            }));
            playMoveSound(matched.san, settings.enableSounds);
            triggerBoardFeedback("correct", moved.from, moved.to);

            const outcome: "correct" | "hint" =
              trainerSession.usedHintOnCurrent || trainerSession.attemptsOnCurrent > 0
                ? "hint"
                : "correct";
            const updatedProg = updatePositionSrs(
              trainerSession.progressMap[currentTarget.fenKey],
              currentTarget.fenKey,
              outcome
            );
            const nextProgressMap = {
              ...trainerSession.progressMap,
              [currentTarget.fenKey]: updatedProg,
            };

            if (trainerSession.courseId) {
              void api
                .updateRepertoireProgress(trainerSession.courseId, {
                  [currentTarget.fenKey]: updatedProg,
                })
                .then(() => refreshRepertoires())
                .catch(() => {});
            }

            const nextStreak = trainerSession.streak + 1;
            const nextBestStreak = Math.max(trainerSession.bestStreak, nextStreak);

            // Advance queue (if end of main queue and errors exist in reinforceQueue, loop them back!)
            let nextQueue = trainerSession.queue;
            let nextReinforce = trainerSession.reinforceQueue;
            let nextIndex = trainerSession.currentIndex + 1;
            let completed = false;

            if (nextIndex >= nextQueue.length) {
              if (nextReinforce.length > 0) {
                nextQueue = [...nextQueue, ...nextReinforce];
                nextReinforce = [];
              } else {
                completed = true;
              }
            }

            if (completed) {
              playSuccessChime(settings.enableSounds);
              setTrainerSession((s) =>
                s
                  ? {
                      ...s,
                      correctCount: s.correctCount + 1,
                      streak: nextStreak,
                      bestStreak: nextBestStreak,
                      currentIndex: nextQueue.length,
                      completed: true,
                      progressMap: nextProgressMap,
                      feedback: {
                        type: "done",
                        text: `Parabéns! Você completou todas as posições desta sessão (${matched.san})!`,
                        comment: matched.comment || undefined,
                      },
                    }
                  : s
              );
            } else {
              const nextTarget = nextQueue[nextIndex];
              setTrainerSession((s) =>
                s
                  ? {
                      ...s,
                      queue: nextQueue,
                      reinforceQueue: nextReinforce,
                      currentIndex: nextIndex,
                      attemptsOnCurrent: 0,
                      usedHintOnCurrent: false,
                      correctCount: s.correctCount + 1,
                      streak: nextStreak,
                      bestStreak: nextBestStreak,
                      progressMap: nextProgressMap,
                      feedback: {
                        type: "ok",
                        text: `Correto! "${matched.san}" está no seu repertório.`,
                        comment: matched.comment || undefined,
                      },
                    }
                  : s
              );
              presentTrainerTarget(
                nextTarget,
                trainerSession.mode,
                nextProgressMap,
                matched.childId
              );
            }
            return true;
          } else {
            // WRONG MOVE: red visual board alert + shake + error sound!
            playErrorSound(settings.enableSounds);
            triggerBoardFeedback("wrong", moved.from, moved.to);

            const nextAttempts = trainerSession.attemptsOnCurrent + 1;
            const updatedProg = updatePositionSrs(
              trainerSession.progressMap[currentTarget.fenKey],
              currentTarget.fenKey,
              "wrong"
            );
            const nextProgressMap = {
              ...trainerSession.progressMap,
              [currentTarget.fenKey]: updatedProg,
            };

            if (trainerSession.courseId && nextAttempts === 1) {
              void api
                .updateRepertoireProgress(trainerSession.courseId, {
                  [currentTarget.fenKey]: updatedProg,
                })
                .then(() => refreshRepertoires())
                .catch(() => {});
            }

            const alreadyInReinforce = trainerSession.reinforceQueue.some(
              (p) => p.fenKey === currentTarget.fenKey
            );
            const nextReinforce = alreadyInReinforce
              ? trainerSession.reinforceQueue
              : [...trainerSession.reinforceQueue, currentTarget];

            const best = currentTarget.expectedMoves[0];
            if (nextAttempts >= 2 && best) {
              // 2nd mistake: reveal green arrow + yellow circle + comment on the board!
              setTrainerGuideArrows([{ from: best.from, to: best.to, color: "G" }]);
              setTrainerGuideCircles([{ square: best.from, color: "Y" }]);
              setTrainerSession((s) =>
                s
                  ? {
                      ...s,
                      wrongCount: s.wrongCount + 1,
                      streak: 0,
                      attemptsOnCurrent: nextAttempts,
                      usedHintOnCurrent: true,
                      reinforceQueue: nextReinforce,
                      progressMap: nextProgressMap,
                      feedback: {
                        type: "err",
                        text: `"${moved.san}" está errado! O lance do repertório é ${best.san} (veja a seta verde no tabuleiro).`,
                        comment: best.comment || currentTarget.parentComment || undefined,
                      },
                    }
                  : s
              );
            } else {
              // 1st mistake: alert on board and let user try again actively!
              setTrainerSession((s) =>
                s
                  ? {
                      ...s,
                      wrongCount: s.wrongCount + 1,
                      streak: 0,
                      attemptsOnCurrent: nextAttempts,
                      reinforceQueue: nextReinforce,
                      progressMap: nextProgressMap,
                      feedback: {
                        type: "err",
                        text: `"${moved.san}" não está no seu repertório! Tente novamente (no 2º erro a resposta será mostrada).`,
                      },
                    }
                  : s
              );
            }
            return false;
          }
        }

        const moved = chess.move({ from, to, promotion });
        if (!moved) return false;

        const applyClockAfterMove = () => {
          if (!playState.active || playState.gameOver) return;
          const incMs = playState.baseSec > 0 ? playState.incSec * 1000 : 0;
          const isOver = chess.isGameOver();
          let resultTag: string | null = null;
          let statusMsg: string | undefined;
          if (isOver) {
            if (chess.isCheckmate()) {
              resultTag = turnBefore === "w" ? "1-0" : "0-1";
              statusMsg =
                turnBefore === playState.userColor
                  ? `Xeque-mate! Você venceu a engine (${resultTag})!`
                  : `Xeque-mate! A engine venceu (${resultTag}).`;
            } else {
              resultTag = "1/2-1/2";
              statusMsg = chess.isStalemate()
                ? "Empate por afogamento (1/2-1/2)."
                : "Empate técnico (1/2-1/2).";
            }
          }
          setPlayState((s) => ({
            ...s,
            clockStarted: s.baseSec > 0 ? true : s.clockStarted,
            whiteTimeMs: turnBefore === "w" && incMs > 0 ? s.whiteTimeMs + incMs : s.whiteTimeMs,
            blackTimeMs: turnBefore === "b" && incMs > 0 ? s.blackTimeMs + incMs : s.blackTimeMs,
            gameOver: isOver ? true : s.gameOver,
            statusText: statusMsg ?? s.statusText,
          }));
          if (resultTag) {
            setQueuedPremove(null);
            updateActiveTab((t) => ({
              ...t,
              headers: { ...t.headers, Result: resultTag! },
            }));
          }
        };

        const existing = currentNode.children.find(
          (c) => c.from === moved.from && c.to === moved.to && c.san === moved.san
        );
        if (existing) {
          updateActiveTab((t) => ({
            ...t,
            currentNodeId: existing.id,
            draftArrows: [],
            draftCircles: [],
          }));
          playMoveSound(existing.san, settings.enableSounds);
          applyClockAfterMove();
          // If game has a report and this existing variation move isn't classified yet, classify it live!
          if (activeTab.report && !existing.classification && !playState.active) {
            void evaluateVariationMoveLive(activeTab.tabId, currentNode, existing);
          }
          return true;
        }

        const cloned = cloneMoveTree(activeTab.moveTree);
        const target = findNodeById(cloned, currentNode.id);
        if (!target) return false;

        const newNode: MoveNode = {
          id: createNodeId(),
          parentId: target.id,
          ply: target.ply + 1,
          fen: chess.fen(),
          san: moved.san,
          uci: `${moved.from}${moved.to}${moved.promotion || ""}`,
          from: moved.from,
          to: moved.to,
          color: moved.color,
          comment: "",
          nags: [],
          arrows: [],
          circles: [],
          opening: getOpeningName(chess.fen()),
          children: [],
        };

        target.children.push(newNode);
        updateActiveTab((t) => ({
          ...t,
          undoStack: pushUndoSnapshot(t),
          redoStack: [],
          moveTree: cloned,
          currentNodeId: newNode.id,
          dirty: true,
          draftArrows: [],
          draftCircles: [],
        }));
        playMoveSound(moved.san, settings.enableSounds);
        applyClockAfterMove();

        // Live move classification whenever game has an active report!
        if (activeTab.report && !playState.active) {
          void evaluateVariationMoveLive(activeTab.tabId, target, newNode);
        }
        return true;
      } catch {
        return false;
      }
    },
    [
      activeTab.setupMode,
      activeTab.moveTree,
      activeTab.report,
      activeTab.tabId,
      currentNode,
      trainerSession,
      playState.active,
      playState.gameOver,
      playState.thinking,
      playState.userColor,
      playState.baseSec,
      playState.incSec,
      settings.enableSounds,
      updateActiveTab,
      evaluateVariationMoveLive,
      clearTrainerTimers,
      triggerBoardFeedback,
      presentTrainerTarget,
      refreshRepertoires,
    ]
  );

  // === Insert Live MultiPV Engine Line as Variation (up to 6 plies) ===
  const handleInsertEngineLine = useCallback(
    (uciMoves: string[], evalLabel: string) => {
      if (activeTab.setupMode || !uciMoves.length) return;
      const cloned = cloneMoveTree(activeTab.moveTree);
      const foundCursor = findNodeById(cloned, currentNode.id);
      if (!foundCursor) return;
      let cursor: MoveNode = foundCursor;

      const chess = new Chess(cursor.fen);
      let insertedAny = false;
      let firstInserted: MoveNode | null = null;

      for (const uci of uciMoves.slice(0, 6)) {
        if (!uci || uci.length < 4) break;
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promotion = uci.length > 4 ? uci[4] : undefined;
        let moved;
        try {
          moved = chess.move({ from, to, promotion });
        } catch {
          break;
        }
        if (!moved) break;

        const existing: MoveNode | undefined = cursor.children.find(
          (c) => c.from === moved.from && c.to === moved.to && c.san === moved.san
        );
        if (existing) {
          cursor = existing;
          continue;
        }

        const nextNode: MoveNode = {
          id: createNodeId(),
          parentId: cursor.id,
          ply: cursor.ply + 1,
          fen: chess.fen(),
          san: moved.san,
          uci: `${moved.from}${moved.to}${moved.promotion || ""}`,
          from: moved.from,
          to: moved.to,
          color: moved.color,
          comment: "",
          nags: [],
          arrows: [],
          circles: [],
          opening: getOpeningName(chess.fen()),
          children: [],
        };
        if (!firstInserted) firstInserted = nextNode;
        cursor.children.push(nextNode);
        cursor = nextNode;
        insertedAny = true;
      }

      if (!insertedAny) {
        notify("Esta linha da engine já existe na notação.");
        return;
      }
      if (firstInserted && evalLabel && !firstInserted.comment) {
        firstInserted.comment = `Engine ${evalLabel}`;
      }

      updateActiveTab((t) => ({
        ...t,
        undoStack: pushUndoSnapshot(t),
        redoStack: [],
        moveTree: cloned,
        dirty: true,
      }));
      notify("Linha da engine inserida como variante (Ctrl+Z para desfazer)!");
    },
    [activeTab.setupMode, activeTab.moveTree, currentNode.id, updateActiveTab, notify]
  );

  const handleTryCoachBestMove = useCallback(
    (parentNodeId: string, bestUci: string) => {
      if (activeTab.setupMode || !bestUci || bestUci.length < 4) return;
      const cloned = cloneMoveTree(activeTab.moveTree);
      const parent = findNodeById(cloned, parentNodeId);
      if (!parent) return;

      const from = bestUci.slice(0, 2);
      const to = bestUci.slice(2, 4);
      const promotion = bestUci.length > 4 ? bestUci[4] : undefined;

      let moved;
      const chess = new Chess(parent.fen);
      try {
        moved = chess.move({ from, to, promotion });
      } catch {
        return;
      }
      if (!moved) return;

      const existing = parent.children.find(
        (c) => c.from === moved.from && c.to === moved.to && c.san === moved.san
      );
      if (existing) {
        playMoveSound(existing.san || "move", settings.enableSounds);
        updateActiveTab((t) => ({
          ...t,
          currentNodeId: existing.id,
          draftArrows: [],
          draftCircles: [],
        }));
        return;
      }

      const nextNode: MoveNode = {
        id: createNodeId(),
        parentId: parent.id,
        ply: parent.ply + 1,
        fen: chess.fen(),
        san: moved.san,
        uci: `${moved.from}${moved.to}${moved.promotion || ""}`,
        from: moved.from,
        to: moved.to,
        color: moved.color,
        comment: "",
        nags: [],
        arrows: [],
        circles: [],
        opening: getOpeningName(chess.fen()),
        children: [],
      };
      parent.children.push(nextNode);
      playMoveSound(moved.san, settings.enableSounds);
      updateActiveTab((t) => ({
        ...t,
        undoStack: pushUndoSnapshot(t),
        redoStack: [],
        moveTree: cloned,
        currentNodeId: nextNode.id,
        draftArrows: [],
        draftCircles: [],
        dirty: true,
      }));
    },
    [activeTab.setupMode, activeTab.moveTree, settings.enableSounds, updateActiveTab]
  );

  const playSanMove = useCallback(
    (san: string) => {
      if (activeTab.setupMode) return;
      try {
        const chess = new Chess(currentNode.fen);
        const moved = chess.move(san);
        if (moved) playMoveOnBoard(moved.from, moved.to, moved.promotion);
      } catch {}
    },
    [activeTab.setupMode, currentNode.fen, playMoveOnBoard]
  );

  const playUciMove = useCallback(
    (uci: string) => {
      if (uci.length < 4) return;
      playMoveOnBoard(uci.slice(0, 2), uci.slice(2, 4), uci.length > 4 ? uci[4] : undefined);
    },
    [playMoveOnBoard]
  );

  // === Play vs Engine (Engine + Elo / True Max Strength) ===
  const cancelActivePlayMove = useCallback(() => {
    const reqId = activePlayReqIdRef.current;
    if (reqId) {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "uci-play-cancel", requestId: reqId }));
      }
      wsPlayResolversRef.current.delete(reqId);
      activePlayReqIdRef.current = null;
    }
    liveMoveClassifierEngine.stop();
  }, []);

  const togglePlayVsEngine = () => {
    if (playState.active) {
      cancelActivePlayMove();
      setQueuedPremove(null);
      setPlayState((s) => ({ ...s, active: false, thinking: false, statusText: undefined }));
      return;
    }
    setEngineRunning(false);
    setSecondaryEngineRunning(false);
    clearTrainerTimers();
    setTrainerSession(null);
    setTrainerGuideArrows([]);
    setTrainerGuideCircles([]);
    setQueuedPremove(null);

    const turn = new Chess(currentNode.fen).turn();
    const engId = installedEngines.some((e) => e.id === playState.engineId)
      ? playState.engineId
      : settings.activeEngineId || "builtin-stockfish-wasm";
    const engObj = installedEngines.find((e) => e.id === engId);
    const engLabel = `${engObj?.name || "Stockfish"} (${playState.maxStrength ? "MAX" : `${playState.elo}`})`;

    setPlayState((s) => ({
      ...s,
      active: true,
      userColor: turn,
      engineId: engId,
      whiteTimeMs: s.baseSec * 1000,
      blackTimeMs: s.baseSec * 1000,
      clockStarted: false,
      gameOver: false,
      thinking: false,
      statusText: undefined,
    }));
    updateActiveTab((t) => ({
      ...t,
      setupMode: false,
      flipped: turn === "b",
      headers: {
        ...t.headers,
        Event: "Partida vs Engine",
        White: turn === "w" ? "Você" : engLabel,
        Black: turn === "b" ? "Você" : engLabel,
        TimeControl: playState.baseSec > 0 ? `${playState.baseSec}+${playState.incSec}` : "-",
        Result: "*",
      },
    }));
    notify("Partida vs Engine iniciada! Configure engine, ELO, relógio e Pré-Move.");
  };

  const handleSelectTimeControl = (tc: TimeControlPreset) => {
    cancelActivePlayMove();
    setQueuedPremove(null);
    setPlayState((s) => ({
      ...s,
      timeControlId: tc.id,
      baseSec: tc.baseSec,
      incSec: tc.incSec,
      whiteTimeMs: tc.baseSec * 1000,
      blackTimeMs: tc.baseSec * 1000,
      clockStarted: false,
      gameOver: false,
      thinking: false,
      statusText: undefined,
    }));
    updateActiveTab((t) => ({
      ...t,
      headers: {
        ...t.headers,
        TimeControl: tc.baseSec > 0 ? `${tc.baseSec}+${tc.incSec}` : "-",
      },
    }));
  };

  const handleStartNewPlayGame = () => {
    cancelActivePlayMove();
    setQueuedPremove(null);
    const engObj = installedEngines.find((e) => e.id === playState.engineId);
    const engLabel = `${engObj?.name || "Stockfish"} (${playState.maxStrength ? "MAX" : `${playState.elo}`})`;
    const freshRoot = createRootNode(STARTING_FEN);
    updateActiveTab((t) => ({
      ...t,
      isFreeBoard: true,
      gameId: null,
      setupMode: false,
      moveTree: freshRoot,
      currentNodeId: freshRoot.id,
      undoStack: [],
      redoStack: [],
      report: null,
      dirty: false,
      flipped: playState.userColor === "b",
      draftArrows: [],
      draftCircles: [],
      headers: {
        ...createEmptyHeaders(),
        Event: "Partida vs Engine",
        White: playState.userColor === "w" ? "Você" : engLabel,
        Black: playState.userColor === "b" ? "Você" : engLabel,
        TimeControl: playState.baseSec > 0 ? `${playState.baseSec}+${playState.incSec}` : "-",
        Result: "*",
      },
    }));
    setPlayState((s) => ({
      ...s,
      whiteTimeMs: s.baseSec * 1000,
      blackTimeMs: s.baseSec * 1000,
      clockStarted: false,
      gameOver: false,
      thinking: false,
      statusText: undefined,
    }));
    notify("Nova partida iniciada com relógio zerado!");
  };

  const handleResignPlayGame = () => {
    cancelActivePlayMove();
    setQueuedPremove(null);
    const resTag = playState.userColor === "w" ? "0-1" : "1-0";
    setPlayState((s) => ({
      ...s,
      gameOver: true,
      thinking: false,
      statusText: `Você abandonou a partida (${resTag}).`,
    }));
    updateActiveTab((t) => ({
      ...t,
      headers: { ...t.headers, Result: resTag },
    }));
    playMoveSound("#", settings.enableSounds);
  };

  // High-precision 100ms Chess Clock ticker for timed Play vs Engine games
  useEffect(() => {
    if (
      !playState.active ||
      playState.baseSec <= 0 ||
      !playState.clockStarted ||
      playState.gameOver ||
      activeTab.setupMode
    ) {
      return;
    }

    let sideToMove: "w" | "b" = "w";
    try {
      sideToMove = new Chess(currentNode.fen).turn();
    } catch {
      return;
    }

    let lastTs = Date.now();
    const interval = setInterval(() => {
      const now = Date.now();
      const dt = now - lastTs;
      lastTs = now;
      if (dt <= 0) return;

      let flaggedSide: "w" | "b" | null = null;
      setPlayState((s) => {
        if (!s.active || s.gameOver || !s.clockStarted) return s;
        if (sideToMove === "w") {
          const nextW = Math.max(0, s.whiteTimeMs - dt);
          if (nextW <= 0) {
            flaggedSide = "w";
            return {
              ...s,
              whiteTimeMs: 0,
              gameOver: true,
              thinking: false,
              statusText: "Tempo esgotado! Pretas venceram por tempo (0-1).",
            };
          }
          return { ...s, whiteTimeMs: nextW };
        } else {
          const nextB = Math.max(0, s.blackTimeMs - dt);
          if (nextB <= 0) {
            flaggedSide = "b";
            return {
              ...s,
              blackTimeMs: 0,
              gameOver: true,
              thinking: false,
              statusText: "Tempo esgotado! Brancas venceram por tempo (1-0).",
            };
          }
          return { ...s, blackTimeMs: nextB };
        }
      });

      if (flaggedSide) {
        cancelActivePlayMove();
        setQueuedPremove(null);
        const resTag = flaggedSide === "w" ? "0-1" : "1-0";
        updateActiveTab((t) => ({
          ...t,
          headers: { ...t.headers, Result: resTag },
        }));
        playMoveSound("#", settings.enableSounds);
      }
    }, 100);

    return () => clearInterval(interval);
  }, [
    playState.active,
    playState.baseSec,
    playState.clockStarted,
    playState.gameOver,
    activeTab.setupMode,
    currentNode.fen,
    cancelActivePlayMove,
    updateActiveTab,
    settings.enableSounds,
  ]);

  // Execute queued Pre-Move immediately when it becomes the user's turn!
  useEffect(() => {
    if (
      !playState.active ||
      playState.gameOver ||
      !playState.premoveEnabled ||
      !queuedPremove ||
      activeTab.setupMode
    ) {
      return;
    }

    let turn: "w" | "b" = "w";
    try {
      turn = new Chess(currentNode.fen).turn();
    } catch {
      return;
    }
    if (turn !== playState.userColor) return;

    const pm = queuedPremove;
    const t = setTimeout(() => {
      setQueuedPremove(null);
      playMoveOnBoard(pm.from, pm.to, pm.promotion);
    }, 35);
    return () => clearTimeout(t);
  }, [
    playState.active,
    playState.gameOver,
    playState.premoveEnabled,
    playState.userColor,
    queuedPremove,
    activeTab.setupMode,
    currentNode.fen,
    playMoveOnBoard,
  ]);

  // Auto-play calibrated engine response when Play vs Engine is active
  useEffect(() => {
    if (!playState.active || playState.gameOver || activeTab.setupMode) return;
    let chess: Chess;
    try {
      chess = new Chess(currentNode.fen);
    } catch {
      return;
    }

    if (chess.isGameOver()) {
      const msg = chess.isCheckmate()
        ? chess.turn() === playState.userColor
          ? "Xeque-mate! A engine venceu."
          : "Xeque-mate! Você venceu a engine!"
        : chess.isStalemate()
        ? "Empate por afogamento."
        : "Empate técnico.";
      setPlayState((s) => ({ ...s, gameOver: true, thinking: false, statusText: msg }));
      return;
    }

    if (chess.turn() === playState.userColor) {
      setPlayState((s) => (s.thinking ? { ...s, thinking: false } : s));
      return;
    }

    if (playThinkingRef.current) return;
    playThinkingRef.current = true;
    let cancelled = false;
    const abortCtrl = new AbortController();
    setPlayState((s) => ({
      ...s,
      thinking: true,
      clockStarted: s.baseSec > 0 ? true : s.clockStarted,
      statusText: undefined,
    }));

    const engineLeftMs =
      chess.turn() === "w" ? playState.whiteTimeMs : playState.blackTimeMs;
    const effectiveMovetimeMs =
      playState.baseSec > 0
        ? Math.max(
            120,
            Math.min(
              playState.movetimeMs,
              Math.floor(engineLeftMs * 0.14 + playState.incSec * 450)
            )
          )
        : playState.movetimeMs;

    const chosenEng =
      installedEngines.find((e) => e.id === playState.engineId) ||
      installedEngines[0];
    const useNative =
      chosenEng?.type === "native-uci" && wsRef.current?.readyState === WebSocket.OPEN;

    const timer = setTimeout(async () => {
      try {
        let bestUci = "";
        if (useNative && chosenEng) {
          const reqId = `play_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
          activePlayReqIdRef.current = reqId;
          const res = await new Promise<{ uci: string; engineName: string; effectiveLabel: string }>(
            (resolve, reject) => {
              wsPlayResolversRef.current.set(reqId, { resolve, reject });
              wsRef.current!.send(
                JSON.stringify({
                  type: "uci-play-move",
                  requestId: reqId,
                  engineId: chosenEng.id,
                  fen: currentNode.fen,
                  maxStrength: playState.maxStrength,
                  elo: playState.elo,
                  movetimeMs: effectiveMovetimeMs,
                  threads: Math.max(1, Math.min(4, settings.engineThreads)),
                  hash: Math.min(256, settings.engineHashMb),
                })
              );
            }
          );
          if (activePlayReqIdRef.current === reqId) activePlayReqIdRef.current = null;
          bestUci = res.uci || "";
        } else {
          bestUci = await liveMoveClassifierEngine.playSingleMove(
            currentNode.fen,
            {
              maxStrength: playState.maxStrength,
              elo: playState.elo,
              movetimeMs: effectiveMovetimeMs,
            },
            abortCtrl.signal
          );
        }

        if (!cancelled && bestUci && bestUci.length >= 4) {
          playMoveOnBoard(
            bestUci.slice(0, 2),
            bestUci.slice(2, 4),
            bestUci.length > 4 ? bestUci[4] : undefined,
            true
          );
        }
      } catch {
        // Ignore cancellation
      } finally {
        playThinkingRef.current = false;
        if (!cancelled) {
          setPlayState((s) => ({ ...s, thinking: false }));
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      abortCtrl.abort();
      cancelActivePlayMove();
      playThinkingRef.current = false;
    };
  }, [
    playState.active,
    playState.gameOver,
    playState.userColor,
    playState.engineId,
    playState.maxStrength,
    playState.elo,
    playState.movetimeMs,
    playState.baseSec,
    playState.incSec,
    activeTab.setupMode,
    currentNode.fen,
    installedEngines,
    settings.engineThreads,
    settings.engineHashMb,
    playMoveOnBoard,
    cancelActivePlayMove,
  ]);

  // === LotusChess-Style Opening Trainer Session Controllers ===
  const buildSessionQueue = (
    positions: TrainingPositionItem[],
    progressMap: Record<string, any>,
    mode: RepertoireDrillMode
  ): TrainingPositionItem[] => {
    const now = Date.now();
    if (mode === "drill") {
      return [...positions];
    }
    if (mode === "learn") {
      // Micro-learning: shallowest new/learning positions first!
      const notMastered = positions.filter((p) => progressMap[p.fenKey]?.status !== "mastered");
      const base = notMastered.length > 0 ? notMastered : positions;
      return [...base].sort((a, b) => {
        const aNew = !progressMap[a.fenKey] || progressMap[a.fenKey].status === "new" ? 0 : 1;
        const bNew = !progressMap[b.fenKey] || progressMap[b.fenKey].status === "new" ? 0 : 1;
        if (aNew !== bNew) return aNew - bNew;
        return a.ply - b.ply;
      });
    }
    // mode === "review" (SRS): due & weak positions first!
    const due = positions.filter((p) => {
      const pr = progressMap[p.fenKey];
      if (!pr || pr.status === "new") return true;
      const dueMs = pr.dueAt ? Date.parse(pr.dueAt) : 0;
      return !dueMs || dueMs <= now;
    });
    const base = due.length > 0 ? due : positions;
    return [...base].sort((a, b) => {
      const pa = progressMap[a.fenKey];
      const pb = progressMap[b.fenKey];
      const ma = pa?.mistakes || 0;
      const mb = pb?.mistakes || 0;
      if (ma !== mb) return mb - ma; // Weakest positions first!
      return a.ply - b.ply;
    });
  };

  const launchTrainerSession = useCallback(
    (params: {
      courseId: string | null;
      courseName: string;
      userColor: PieceColor;
      mode: RepertoireDrillMode;
      maxFullMoves: number;
      moveTree: MoveNode;
      progressMap: Record<string, any>;
      targetTabId?: string;
    }) => {
      const positions = extractTrainingPositions(
        params.moveTree,
        params.userColor,
        params.maxFullMoves
      );
      if (positions.length === 0) {
        notify(
          `Nenhuma posição encontrada para ${params.userColor === "w" ? "Brancas" : "Pretas"} neste repertório.`
        );
        return;
      }

      cancelActivePlayMove();
      setEngineRunning(false);
      setSecondaryEngineRunning(false);
      setPlayState((s) => ({ ...s, active: false, thinking: false, statusText: undefined }));
      setHideRightPanel(false);
      setZenMode(false);
      setRightTab("trainer");

      const queue = buildSessionQueue(positions, params.progressMap, params.mode);
      const firstTarget = queue[0];
      const tabIdToUse = params.targetTabId || activeTab.tabId;

      setGameTabs((prev) =>
        prev.map((t) =>
          t.tabId === tabIdToUse
            ? {
                ...t,
                setupMode: false,
                flipped: params.userColor === "b",
                currentNodeId: t.moveTree.id,
                draftArrows: [],
                draftCircles: [],
              }
            : t
        )
      );

      setTrainerSession({
        courseId: params.courseId,
        courseName: params.courseName,
        userColor: params.userColor,
        mode: params.mode,
        maxFullMoves: params.maxFullMoves,
        allPositions: positions,
        queue,
        reinforceQueue: [],
        currentIndex: 0,
        attemptsOnCurrent: 0,
        usedHintOnCurrent: false,
        correctCount: 0,
        wrongCount: 0,
        streak: 0,
        bestStreak: 0,
        completed: false,
        progressMap: params.progressMap,
        feedback: {
          type: "info",
          text: `Treino iniciado (${queue.length} posição(ões)). Jogue o lance do seu repertório!`,
        },
      });

      presentTrainerTarget(
        firstTarget,
        params.mode,
        params.progressMap,
        params.moveTree.id,
        tabIdToUse
      );
    },
    [activeTab.tabId, cancelActivePlayMove, notify, presentTrainerTarget]
  );

  const handleStartCourse = async (
    courseId: string,
    mode: RepertoireDrillMode,
    maxFullMoves: number
  ) => {
    try {
      const full = await api.getRepertoire(courseId);
      const parsed = parsePgnGame(full.pgn);
      const newTab: GameTabState = {
        tabId: `tab_rep_${Date.now().toString(36)}`,
        isFreeBoard: true,
        gameId: null,
        databaseId: "",
        headers: {
          ...parsed.headers,
          Event: full.name,
          White: full.color === "w" ? `${full.name} (Brancas)` : "Oponente",
          Black: full.color === "b" ? `${full.name} (Pretas)` : "Oponente",
        },
        moveTree: parsed.root,
        currentNodeId: parsed.root.id,
        undoStack: [],
        redoStack: [],
        dirty: false,
        flipped: full.color === "b",
        report: null,
        draftArrows: [],
        draftCircles: [],
        setupMode: false,
        setupFen: parsed.root.fen,
      };
      setGameTabs((prev) => [...prev, newTab]);
      setActiveGameTabId(newTab.tabId);

      launchTrainerSession({
        courseId: full.id,
        courseName: full.name,
        userColor: full.color,
        mode,
        maxFullMoves,
        moveTree: parsed.root,
        progressMap: full.progress || {},
        targetTabId: newTab.tabId,
      });
    } catch (err: any) {
      notify(`Erro ao abrir repertório: ${err.message}`);
    }
  };

  const handleStartQuickCurrentTab = (
    color: PieceColor,
    mode: RepertoireDrillMode,
    maxFullMoves: number
  ) => {
    launchTrainerSession({
      courseId: null,
      courseName: getTabLabel(activeTab),
      userColor: color,
      mode,
      maxFullMoves,
      moveTree: activeTab.moveTree,
      progressMap: {},
      targetTabId: activeTab.tabId,
    });
  };

  const handleCreateCourseFromCurrentTab = async (
    name: string,
    color: PieceColor,
    description: string
  ) => {
    const pgnText = serializePgnGame(activeTab.headers, activeTab.moveTree);
    await api.createRepertoire({
      name,
      color,
      description,
      pgnText,
      source: "tab",
    });
    await refreshRepertoires();
    notify(`Repertório "${name}" salvo na biblioteca de aberturas!`);
  };

  const handleOpenCourseInEditor = async (courseId: string) => {
    try {
      const full = await api.getRepertoire(courseId);
      const parsed = parsePgnGame(full.pgn);
      const newTab: GameTabState = {
        tabId: `tab_repedit_${Date.now().toString(36)}`,
        isFreeBoard: true,
        gameId: null,
        databaseId: activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || "",
        headers: { ...parsed.headers, Event: full.name },
        moveTree: parsed.root,
        currentNodeId: parsed.root.id,
        undoStack: [],
        redoStack: [],
        dirty: false,
        flipped: full.color === "b",
        report: null,
        draftArrows: [],
        draftCircles: [],
        setupMode: false,
        setupFen: parsed.root.fen,
      };
      setGameTabs((prev) => [...prev, newTab]);
      setActiveGameTabId(newTab.tabId);
      setRightTab("notation");
      notify(`Árvore completa de "${full.name}" aberta para edição!`);
    } catch (err: any) {
      notify(`Erro ao abrir repertório: ${err.message}`);
    }
  };

  const handleHintTrainer = () => {
    if (!trainerSession || trainerSession.completed) return;
    const target = trainerSession.queue[trainerSession.currentIndex];
    const best = target?.expectedMoves[0];
    if (!best) return;
    setTrainerGuideArrows([{ from: best.from, to: best.to, color: "G" }]);
    setTrainerGuideCircles([{ square: best.from, color: "Y" }]);
    setTrainerSession((s) =>
      s
        ? {
            ...s,
            usedHintOnCurrent: true,
            streak: 0,
            feedback: {
              type: "hint",
              text: `Dica: jogue ${best.san} (${best.from.toUpperCase()}→${best.to.toUpperCase()}).`,
              comment: best.comment || target.parentComment || undefined,
            },
          }
        : s
    );
  };

  const handleSkipTrainer = () => {
    if (!trainerSession || trainerSession.completed) return;
    clearTrainerTimers();
    setTrainerGuideArrows([]);
    setTrainerGuideCircles([]);
    const nextIdx = trainerSession.currentIndex + 1;
    if (nextIdx >= trainerSession.queue.length) {
      setTrainerSession((s) =>
        s
          ? {
              ...s,
              completed: true,
              feedback: { type: "done", text: "Fim da fila de posições desta sessão." },
            }
          : s
      );
      return;
    }
    const nextTarget = trainerSession.queue[nextIdx];
    setTrainerSession((s) =>
      s
        ? {
            ...s,
            currentIndex: nextIdx,
            attemptsOnCurrent: 0,
            usedHintOnCurrent: false,
            feedback: { type: "info", text: "Posição pulada — próxima posição carregada." },
          }
        : s
    );
    presentTrainerTarget(nextTarget, trainerSession.mode, trainerSession.progressMap, currentNode.id);
  };

  const handleJumpToWeakPosition = (pos: TrainingPositionItem) => {
    if (!trainerSession) return;
    clearTrainerTimers();
    setTrainerGuideArrows([]);
    setTrainerGuideCircles([]);
    // Put this weak position right at the front of the active queue so user practices it immediately!
    const nextQueue = [pos, ...trainerSession.queue.filter((q) => q.fenKey !== pos.fenKey)];
    setTrainerSession((s) =>
      s
        ? {
            ...s,
            queue: nextQueue,
            currentIndex: 0,
            completed: false,
            attemptsOnCurrent: 0,
            usedHintOnCurrent: false,
            feedback: {
              type: "info",
              text: `Praticando ponto fraco (Lance ${pos.moveNumber})!`,
            },
          }
        : s
    );
    presentTrainerTarget(pos, trainerSession.mode, trainerSession.progressMap, currentNode.id);
  };

  const handleRestartTrainer = () => {
    if (!trainerSession) return;
    launchTrainerSession({
      courseId: trainerSession.courseId,
      courseName: trainerSession.courseName,
      userColor: trainerSession.userColor,
      mode: trainerSession.mode,
      maxFullMoves: trainerSession.maxFullMoves,
      moveTree: activeTab.moveTree,
      progressMap: trainerSession.progressMap,
      targetTabId: activeTab.tabId,
    });
  };

  const handleEndTrainer = () => {
    clearTrainerTimers();
    setTrainerSession(null);
    setTrainerGuideArrows([]);
    setTrainerGuideCircles([]);
    setBoardFeedback(null);
    void refreshRepertoires();
  };

  const goFirst = useCallback(() => {
    setVariationChoiceNodeId(null);
    const tabNow = activeTabRef.current;
    if (tabNow.currentNodeId !== tabNow.moveTree.id) {
      playMoveSound("move", settings.enableSounds);
    }
    updateActiveTab((t) => ({ ...t, currentNodeId: t.moveTree.id, draftArrows: [], draftCircles: [] }));
  }, [settings.enableSounds, updateActiveTab]);

  const goPrev = useCallback(() => {
    setVariationChoiceNodeId(null);
    const tabNow = activeTabRef.current;
    const cur = findNodeById(tabNow.moveTree, tabNow.currentNodeId);
    if (!cur || !cur.parentId) return;
    const parentId = cur.parentId;
    playMoveSound(cur.san || "move", settings.enableSounds);
    updateActiveTab((t) => ({
      ...t,
      currentNodeId: parentId,
      draftArrows: [],
      draftCircles: [],
    }));
  }, [settings.enableSounds, updateActiveTab]);

  // Automatically close variation picker when moving to a different position or tab
  useEffect(() => {
    if (variationChoiceNodeId && variationChoiceNodeId !== currentNode.id) {
      setVariationChoiceNodeId(null);
    }
  }, [currentNode.id, activeTab.tabId, variationChoiceNodeId]);

  const activeVariationNode = useMemo(() => {
    if (!variationChoiceNodeId) return null;
    const found = findNodeById(activeTab.moveTree, variationChoiceNodeId);
    return found && found.children.length > 1 ? found : null;
  }, [variationChoiceNodeId, activeTab.moveTree]);

  // Clamp picker index ONLY if children shrink (NEVER reset on live-evaluation moveTree clones!)
  useEffect(() => {
    if (!activeVariationNode) return;
    if (variationPickerIdx >= activeVariationNode.children.length) {
      setVariationPickerIdx(0);
    }
  }, [activeVariationNode, variationPickerIdx]);

  const handleChooseVariation = useCallback(
    (childId: string) => {
      const target = findNodeById(activeTabRef.current.moveTree, childId);
      setVariationChoiceNodeId(null);
      if (!target) return;
      updateActiveTab((t) => ({
        ...t,
        currentNodeId: target.id,
        draftArrows: [],
        draftCircles: [],
      }));
      playMoveSound(target.san, settings.enableSounds);
    },
    [settings.enableSounds, updateActiveTab]
  );

  const goNext = useCallback(() => {
    const tabNow = activeTabRef.current;
    const cur = findNodeById(tabNow.moveTree, tabNow.currentNodeId);
    if (!cur || cur.children.length === 0) return;

    // Always open the floating Variation Picker whenever a branch has 2+ continuations
    // (works equally for PGN variations, Studies, and newly simulated moves on ANY tab!)
    if (cur.children.length > 1 && variationChoiceNodeId !== cur.id) {
      setVariationPickerIdx(0);
      setVariationChoiceNodeId(cur.id);
      return;
    }

    const next = cur.children[0];
    setVariationChoiceNodeId(null);
    updateActiveTab((t) => ({
      ...t,
      currentNodeId: next.id,
      draftArrows: [],
      draftCircles: [],
    }));
    playMoveSound(next.san || "move", settings.enableSounds);
  }, [variationChoiceNodeId, settings.enableSounds, updateActiveTab]);

  const goLast = useCallback(() => {
    setVariationChoiceNodeId(null);
    const tabNow = activeTabRef.current;
    let curr = findNodeById(tabNow.moveTree, tabNow.currentNodeId) || tabNow.moveTree;
    const startId = curr.id;
    while (curr.children.length > 0) curr = curr.children[0];
    if (curr.id !== startId) {
      playMoveSound(curr.san || "move", settings.enableSounds);
    }
    const lastId = curr.id;
    updateActiveTab((t) => ({ ...t, currentNodeId: lastId, draftArrows: [], draftCircles: [] }));
  }, [settings.enableSounds, updateActiveTab]);

  const jumpToPly = useCallback(
    (ply: number) => {
      const chain = getMainLineNodes(activeTabRef.current.moveTree);
      const target = chain[ply];
      if (target) {
        if (target.id !== activeTabRef.current.currentNodeId) {
          playMoveSound(target.san || "move", settings.enableSounds);
        }
        updateActiveTab((t) => ({ ...t, currentNodeId: target.id, draftArrows: [], draftCircles: [] }));
      }
    },
    [settings.enableSounds, updateActiveTab]
  );

  // Keyboard shortcuts effect is mounted right below handleSaveGame so all actions are initialized!

  // === Position Setup Mode Handlers ===
  const enterSetupMode = () => {
    updateActiveTab((t) => ({
      ...t,
      setupMode: true,
      setupFen: currentNode.fen,
    }));
  };

  const applySetupFenToTab = (fen: string) => {
    const freshRoot = createRootNode(fen);
    updateActiveTab((t) => ({
      ...t,
      setupMode: false,
      setupFen: fen,
      isFreeBoard: true,
      gameId: null,
      moveTree: freshRoot,
      currentNodeId: freshRoot.id,
      report: null,
      dirty: true,
      draftArrows: [],
      draftCircles: [],
    }));
  };

  // === Node Annotations (with Undo support) ===
  const mutateNodeById = useCallback(
    (nodeId: string, mutator: (node: MoveNode) => void, recordUndo = true) => {
      const cloned = cloneMoveTree(activeTab.moveTree);
      const target = findNodeById(cloned, nodeId);
      if (!target) return;
      mutator(target);
      updateActiveTab((t) => ({
        ...t,
        undoStack: recordUndo ? pushUndoSnapshot(t) : t.undoStack,
        redoStack: recordUndo ? [] : t.redoStack,
        moveTree: cloned,
        dirty: true,
      }));
    },
    [activeTab.moveTree, updateActiveTab]
  );

  const mutateCurrentNode = useCallback(
    (mutator: (node: MoveNode) => void, recordUndo = true) => {
      mutateNodeById(currentNode.id, mutator, recordUndo);
    },
    [currentNode.id, mutateNodeById]
  );

  const handleToggleArrow = useCallback(
    (arrow: BoardArrow) => {
      const same = (a: BoardArrow) => a.from === arrow.from && a.to === arrow.to && a.color === arrow.color;
      if (settings.bindDrawingsToComments) {
        mutateCurrentNode((n) => {
          const exists = n.arrows.some(same);
          n.arrows = exists
            ? n.arrows.filter((a) => !same(a))
            : [...n.arrows.filter((a) => !(a.from === arrow.from && a.to === arrow.to)), arrow];
        });
      } else {
        updateActiveTab((t) => {
          const exists = t.draftArrows.some(same);
          return {
            ...t,
            draftArrows: exists
              ? t.draftArrows.filter((a) => !same(a))
              : [...t.draftArrows.filter((a) => !(a.from === arrow.from && a.to === arrow.to)), arrow],
          };
        });
      }
    },
    [settings.bindDrawingsToComments, mutateCurrentNode, updateActiveTab]
  );

  const handleToggleCircle = useCallback(
    (circle: BoardCircle) => {
      const same = (c: BoardCircle) => c.square === circle.square && c.color === circle.color;
      if (settings.bindDrawingsToComments) {
        mutateCurrentNode((n) => {
          const exists = n.circles.some(same);
          n.circles = exists
            ? n.circles.filter((c) => !same(c))
            : [...n.circles.filter((c) => c.square !== circle.square), circle];
        });
      } else {
        updateActiveTab((t) => {
          const exists = t.draftCircles.some(same);
          return {
            ...t,
            draftCircles: exists
              ? t.draftCircles.filter((c) => !same(c))
              : [...t.draftCircles.filter((c) => c.square !== circle.square), circle],
          };
        });
      }
    },
    [settings.bindDrawingsToComments, mutateCurrentNode, updateActiveTab]
  );

  const clearAllDrawingsHere = () => {
    updateActiveTab((t) => ({ ...t, draftArrows: [], draftCircles: [] }));
    if (currentNode.arrows.length > 0 || currentNode.circles.length > 0) {
      mutateCurrentNode((n) => {
        n.arrows = [];
        n.circles = [];
      });
    }
  };

  // === Save Game ===
  const handleSaveGame = useCallback(
    async (targetDbId?: string, saveAsNew = false, reportOverride?: GameReport | null) => {
      const dbId =
        targetDbId && targetDbId !== "__all__"
          ? targetDbId
          : activeTab.databaseId || (activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id);

      if (!dbId) {
        notify("Crie uma base de dados primeiro no Gerenciador de Bases.");
        setShowDbManagerModal(true);
        return;
      }

      try {
        const pgn = serializePgnGame(activeTab.headers, activeTab.moveTree);
        const rep = reportOverride !== undefined ? reportOverride : activeTab.report;
        const saved = await api.saveGame({
          databaseId: dbId,
          pgn,
          gameId: saveAsNew ? undefined : activeTab.gameId ?? undefined,
          reportJson: rep ? JSON.stringify(rep) : undefined,
          whiteAccuracy: rep ? rep.whiteAccuracy : undefined,
          blackAccuracy: rep ? rep.blackAccuracy : undefined,
        });

        updateActiveTab((t) => ({
          ...t,
          isFreeBoard: false,
          gameId: saved.id,
          databaseId: saved.databaseId,
          dirty: false,
        }));
        await refreshDatabases();
        await fetchFilteredGames(filter, activeBoardFen);
        notify(saveAsNew ? "Partida adicionada à base selecionada!" : "Partida salva na base C++20 (.bc4)!");
      } catch (err: any) {
        notify(`Erro ao salvar partida: ${err.message}`);
      }
    },
    [activeTab, activeDatabaseId, databases, updateActiveTab, refreshDatabases, fetchFilteredGames, filter, activeBoardFen, notify]
  );

  const handleDeleteGamesBatch = useCallback(
    async (ids: number[]) => {
      if (ids.length === 0) return;
      try {
        const res = await api.deleteGames(ids);
        if (res.deletedIds && res.deletedIds.length > 0) {
          setDeletedGamesUndoStack((prev) => [...prev.slice(-19), res.deletedIds]);
          const delSet = new Set(res.deletedIds);
          setGameTabs((prev) =>
            prev.map((t) => (t.gameId && delSet.has(t.gameId) ? { ...t, gameId: null, dirty: true } : t))
          );
          await refreshDatabases();
          await fetchFilteredGames(filter, activeBoardFen);
          notify(
            res.deleted === 1
              ? "Partida excluída. Pressione Ctrl+Z na Base de Dados para desfazer."
              : `${res.deleted} partidas excluídas. Pressione Ctrl+Z na Base de Dados para desfazer.`
          );
        }
      } catch (err: any) {
        notify(`Erro ao excluir partida(s): ${err.message}`);
      }
    },
    [refreshDatabases, fetchFilteredGames, filter, activeBoardFen, notify]
  );

  const handleUndoDeleteGames = useCallback(async () => {
    if (deletedGamesUndoStack.length === 0) return;
    const lastBatch = deletedGamesUndoStack[deletedGamesUndoStack.length - 1];
    try {
      const res = await api.restoreGames(lastBatch);
      setDeletedGamesUndoStack((prev) => prev.slice(0, -1));
      await refreshDatabases();
      await fetchFilteredGames(filter, activeBoardFen);
      notify(
        res.restored === 1
          ? "Exclusão desfeita: 1 partida restaurada!"
          : `Exclusão desfeita: ${res.restored} partidas restauradas!`
      );
    } catch (err: any) {
      notify(`Erro ao desfazer exclusão: ${err.message}`);
    }
  }, [deletedGamesUndoStack, refreshDatabases, fetchFilteredGames, filter, activeBoardFen, notify]);

  const effectiveShortcuts = useMemo(
    () => resolveShortcuts(settings.shortcuts),
    [settings.shortcuts]
  );

  // Configurable Global Keyboard Shortcuts (paused when typing in inputs or recording in ShortcutsModal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showShortcutsModal || showCoachAiModal) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      // Single-source-of-truth keyboard handling for the Floating Variation Picker
      // (intercepted BEFORE global shortcuts so ArrowDown/ArrowUp can NEVER leak to goLast/goFirst!)
      if (activeVariationNode && activeVariationNode.children.length > 1) {
        const choices = activeVariationNode.children;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setVariationPickerIdx((i) => (i + 1) % choices.length);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setVariationPickerIdx((i) => (i - 1 + choices.length) % choices.length);
          return;
        }
        if (e.key === "Enter" || e.key === "ArrowRight") {
          e.preventDefault();
          const chosen = choices[variationPickerIdx] || choices[0];
          if (chosen) handleChooseVariation(chosen.id);
          return;
        }
        if (e.key === "Escape" || e.key === "ArrowLeft") {
          e.preventDefault();
          setVariationChoiceNodeId(null);
          return;
        }
        if (e.key >= "1" && e.key <= "9" && !e.ctrlKey && !e.altKey && !e.metaKey) {
          const idx = parseInt(e.key, 10) - 1;
          if (idx >= 0 && idx < choices.length) {
            e.preventDefault();
            handleChooseVariation(choices[idx].id);
            return;
          }
        }
      }

      if (e.key === "Escape" && zenMode) {
        e.preventDefault();
        setZenMode(false);
        return;
      }

      if (matchesShortcut(e, effectiveShortcuts.undo)) {
        e.preventDefault();
        if (!zenMode && rightTab === "database" && deletedGamesUndoStack.length > 0) {
          void handleUndoDeleteGames();
        } else {
          handleUndo();
        }
      } else if (
        matchesShortcut(e, effectiveShortcuts.redo) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "z")
      ) {
        e.preventDefault();
        handleRedo();
      } else if (matchesShortcut(e, effectiveShortcuts.saveGame)) {
        e.preventDefault();
        void handleSaveGame();
      } else if (matchesShortcut(e, effectiveShortcuts.newFreeTab)) {
        e.preventDefault();
        openFreeBoardTab();
      } else if (matchesShortcut(e, effectiveShortcuts.setupPosition)) {
        e.preventDefault();
        if (activeTab.setupMode) {
          updateActiveTab((t) => ({ ...t, setupMode: false }));
        } else {
          enterSetupMode();
        }
      } else if (matchesShortcut(e, effectiveShortcuts.commentMove)) {
        if (activeTab.setupMode || (trainerSession && !trainerSession.completed)) return;
        e.preventDefault();
        if (!zenMode) {
          setHideRightPanel(false);
          if (rightTab !== "notation") setRightTab("notation");
        }
        setOpenCommentRequest({ seq: Date.now(), nodeId: currentNode.id });
      } else if (matchesShortcut(e, effectiveShortcuts.prevMove)) {
        e.preventDefault();
        goPrev();
      } else if (matchesShortcut(e, effectiveShortcuts.nextMove)) {
        e.preventDefault();
        goNext();
      } else if (
        matchesShortcut(e, effectiveShortcuts.firstMove) ||
        (effectiveShortcuts.firstMove === "Home" && e.key === "ArrowUp" && !e.ctrlKey && !e.altKey)
      ) {
        e.preventDefault();
        goFirst();
      } else if (
        matchesShortcut(e, effectiveShortcuts.lastMove) ||
        (effectiveShortcuts.lastMove === "End" && e.key === "ArrowDown" && !e.ctrlKey && !e.altKey)
      ) {
        e.preventDefault();
        // Smart ArrowDown on a branch: open Variation Picker pre-highlighting the 1st variation instead of jumping to end of game!
        if (e.key === "ArrowDown") {
          const tabNow = activeTabRef.current;
          const cur = findNodeById(tabNow.moveTree, tabNow.currentNodeId);
          if (cur && cur.children.length > 1) {
            setVariationPickerIdx(1);
            setVariationChoiceNodeId(cur.id);
            return;
          }
        }
        goLast();
      } else if (matchesShortcut(e, effectiveShortcuts.toggleEngine)) {
        if (activeTab.setupMode || playState.active || trainerSession) return;
        e.preventDefault();
        setEngineRunning((v) => !v);
      } else if (matchesShortcut(e, effectiveShortcuts.flipBoard)) {
        e.preventDefault();
        updateActiveTab((t) => ({ ...t, flipped: !t.flipped }));
      } else if (matchesShortcut(e, effectiveShortcuts.toggleZenMode)) {
        e.preventDefault();
        setZenMode((v) => !v);
      } else if (matchesShortcut(e, effectiveShortcuts.openTrainer)) {
        e.preventDefault();
        setHideRightPanel(false);
        setZenMode(false);
        setRightTab("trainer");
        void refreshRepertoires();
      } else if (matchesShortcut(e, effectiveShortcuts.togglePlayVsEngine)) {
        e.preventDefault();
        togglePlayVsEngine();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    showShortcutsModal,
    showCoachAiModal,
    activeVariationNode,
    variationPickerIdx,
    handleChooseVariation,
    effectiveShortcuts,
    zenMode,
    rightTab,
    currentNode.id,
    activeTab.setupMode,
    playState.active,
    trainerSession,
    handleUndo,
    handleUndoDeleteGames,
    deletedGamesUndoStack.length,
    handleRedo,
    handleSaveGame,
    openFreeBoardTab,
    enterSetupMode,
    goPrev,
    goNext,
    goFirst,
    goLast,
    updateActiveTab,
    refreshRepertoires,
    togglePlayVsEngine,
  ]);

  // === App Updates & External Links ===
  const handleOpenExternalUrl = useCallback((url: string) => {
    if (window.basychessDesktop?.openExternal) {
      void window.basychessDesktop.openExternal(url);
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }, []);

  const handleCheckUpdates = useCallback(
    async (silent = false) => {
      setCheckingUpdate(true);
      setUpdateError(null);
      try {
        const info = window.basychessDesktop?.checkForUpdates
          ? await window.basychessDesktop.checkForUpdates()
          : await api.checkAppUpdates();
        setUpdateInfo(info);
        if (info.currentVersion) setAppVersion(info.currentVersion);
        if (info.hasUpdate && notifiedUpdateVersionRef.current !== info.latestVersion) {
          notifiedUpdateVersionRef.current = info.latestVersion;
          notify(
            tr(
              `Nova versão v${info.latestVersion} disponível! Clique no aviso verde no topo para atualizar.`,
              `New version v${info.latestVersion} available! Click the green badge in the top bar to update.`
            )
          );
        } else if (!silent && !info.hasUpdate) {
          notify(
            tr(
              `Você já está na versão mais recente (v${info.currentVersion}).`,
              `You are already on the latest version (v${info.currentVersion}).`
            )
          );
        }
      } catch (err: any) {
        if (!silent) {
          setUpdateError(
            err?.message || tr("Não foi possível verificar atualizações no GitHub.", "Could not check GitHub for updates.")
          );
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [notify, tr]
  );

  const handleDownloadAndInstallUpdate = useCallback(async () => {
    if (!updateInfo) return;
    if (!window.basychessDesktop?.downloadAndInstallUpdate) {
      handleOpenExternalUrl(updateInfo.releaseUrl);
      return;
    }
    setDownloadingUpdate(true);
    setUpdateError(null);
    setUpdateProgress({
      stage: "downloading",
      percent: 1,
      downloadedBytes: 0,
      totalBytes: updateInfo.assetSizeBytes || 0,
      message: tr("Iniciando download...", "Starting download..."),
    });
    try {
      const res = await window.basychessDesktop.downloadAndInstallUpdate({
        downloadUrl: updateInfo.assetDownloadUrl,
        assetName: updateInfo.assetName,
        releaseUrl: updateInfo.releaseUrl,
      });
      if (res?.mode === "external" || res?.mode === "linux-deb" || res?.canceled) {
        setDownloadingUpdate(false);
      }
    } catch (err: any) {
      setDownloadingUpdate(false);
      setUpdateError(err?.message || tr("Falha ao baixar atualização.", "Failed to download update."));
    }
  }, [updateInfo, handleOpenExternalUrl, tr]);

  const handleCancelUpdateDownload = useCallback(() => {
    void window.basychessDesktop?.cancelUpdateDownload?.();
    setDownloadingUpdate(false);
  }, []);

  // Load current version & run silent startup update check once
  useEffect(() => {
    if (window.basychessDesktop?.getAppInfo) {
      window.basychessDesktop
        .getAppInfo()
        .then((info) => {
          if (info?.version) setAppVersion(info.version);
        })
        .catch(() => {});
    }
    const unsubProg = window.basychessDesktop?.onUpdateProgress?.((prog) => {
      setUpdateProgress(prog);
      if (prog.stage === "error" || prog.stage === "canceled" || prog.stage === "ready") {
        setDownloadingUpdate(false);
        if (prog.stage === "error") setUpdateError(prog.message);
      }
    });
    const timer = window.setTimeout(() => {
      void handleCheckUpdates(true);
    }, 3500);
    return () => {
      window.clearTimeout(timer);
      unsubProg?.();
    };
  }, [handleCheckUpdates]);

  // === Electron Native Desktop Menu Actions ===
  useEffect(() => {
    if (!window.basychessDesktop?.onMenuAction) return;
    return window.basychessDesktop.onMenuAction((action) => {
      if (action === "new-free-tab") openFreeBoardTab();
      else if (action === "setup-position") enterSetupMode();
      else if (action === "toggle-zen") setZenMode((v) => !v);
      else if (action === "toggle-right-panel") setHideRightPanel((v) => !v);
      else if (action === "open-db-manager") setShowDbManagerModal(true);
      else if (action === "open-public-catalog") setShowPublicCatalogModal(true);
      else if (action === "open-import") setShowImportModal(true);
      else if (action === "open-online") setShowOnlineModal(true);
      else if (action === "open-engines") setShowEngineModal(true);
      else if (action === "open-design") setShowDesignModal(true);
      else if (action === "open-help") setShowHelpModal(true);
      else if (action === "open-updates") {
        setShowHelpModal(true);
        void handleCheckUpdates(false);
      }
      else if (action === "save-game") void handleSaveGame();
      else if (action === "toggle-theme") {
        updateSettings({ uiTheme: settings.uiTheme === "dark" ? "light" : "dark" });
      }
    });
  }, [openFreeBoardTab, handleSaveGame, handleCheckUpdates, updateSettings, settings.uiTheme]);

  // === Full Game Report (ZERO auto arrows!) ===
  const handleRunGameReport = async () => {
    const chain = getMainLineNodes(activeTab.moveTree);
    if (chain.length < 2) {
      notify("A partida precisa ter pelo menos 1 lance para gerar relatório.");
      return;
    }

    setEngineRunning(false);
    setSecondaryEngineRunning(false);
    setAnalyzingReport(true);
    setReportProgress({ done: 0, total: chain.length });

    const abort = new AbortController();
    reportAbortRef.current = abort;

    try {
      const fens = chain.map((n) => n.fen);
      const rs = settings.reportSettings;
      const chosenEng = installedEngines.find((e) => e.id === rs.engineId);
      const isNative = chosenEng?.type === "native-uci";

      let evaluated: EngineLine[][];

      if (isNative && wsRef.current?.readyState === WebSocket.OPEN) {
        const requestId = `rep_${Date.now()}`;
        activeBatchRequestIdRef.current = requestId;
        evaluated = await new Promise<EngineLine[][]>((resolve, reject) => {
          wsBatchResolversRef.current.set(requestId, { resolve, reject });
          wsRef.current!.send(
            JSON.stringify({
              type: "uci-batch-report",
              requestId,
              engineId: chosenEng.id,
              fens,
              depth: rs.mode === "depth" ? rs.depth : 0,
              movetimeMs: rs.mode === "movetime" ? rs.movetimeMs : 0,
              multiPv: rs.multiPv,
              threads: settings.engineThreads,
              hash: settings.engineHashMb,
            })
          );
        });
      } else {
        evaluated = await wasmEngine.evaluateBatch(
          fens,
          {
            depth: rs.depth,
            movetimeMs: rs.movetimeMs,
            mode: rs.mode,
            multiPv: rs.multiPv,
          },
          (done, total) => setReportProgress({ done, total }),
          abort.signal
        );
      }

      const cloned = cloneMoveTree(activeTab.moveTree);
      const clonedChain = getMainLineNodes(cloned);
      for (let i = 0; i < clonedChain.length; i++) {
        clonedChain[i].engineLines = evaluated[i] || [];
      }

      const generated = buildGameReport(
        cloned,
        rs,
        chosenEng?.name || "Stockfish 17 Lite (Embutido)",
        {
          white: activeTab.headers.WhiteElo ? Number(activeTab.headers.WhiteElo) : undefined,
          black: activeTab.headers.BlackElo ? Number(activeTab.headers.BlackElo) : undefined,
        }
      );

      updateActiveTab((t) => ({
        ...t,
        moveTree: cloned,
        report: generated,
        dirty: true,
      }));
      notify(`Relatório pronto! Precisão: Brancas ${generated.whiteAccuracy}% · Pretas ${generated.blackAccuracy}%`);
    } catch (err: any) {
      if (err?.message !== "Análise cancelada.") {
        notify(`Erro no relatório: ${err.message}`);
      } else {
        notify("Análise de relatório cancelada.");
      }
    } finally {
      setAnalyzingReport(false);
      reportAbortRef.current = null;
      activeBatchRequestIdRef.current = null;
    }
  };

  const handleCancelReport = () => {
    reportAbortRef.current?.abort();
    wasmEngine.stop();
    const reqId = activeBatchRequestIdRef.current;
    if (reqId) {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "uci-batch-cancel", requestId: reqId }));
      }
      const pending = wsBatchResolversRef.current.get(reqId);
      if (pending) {
        wsBatchResolversRef.current.delete(reqId);
        pending.reject(new Error("Análise cancelada."));
      }
      activeBatchRequestIdRef.current = null;
    }
    setAnalyzingReport(false);
  };

  // Auto-start game report when triggered from Database right-click menu ("Gerar relatório da partida")
  useEffect(() => {
    if (pendingReportGameId === null) return;
    if (activeTab.gameId === pendingReportGameId && !analyzingReport) {
      setPendingReportGameId(null);
      void handleRunGameReport();
    }
  }, [pendingReportGameId, activeTab.gameId, analyzingReport]);

  // Eval for EvalBar (Primary engine takes priority; falls back to Secondary if only 2nd engine is running)
  const displayEval = useMemo(() => {
    if (engineRunning && liveLines[0]?.evaluation) {
      return liveLines[0].evaluation;
    }
    if (
      settings.secondaryEngineEnabled &&
      secondaryEngineRunning &&
      secondaryLiveLines[0]?.evaluation
    ) {
      return secondaryLiveLines[0].evaluation;
    }
    if (currentNode.engineLines?.[0]?.evaluation) {
      return currentNode.engineLines[0].evaluation;
    }
    const rm = activeTab.report?.moves.find((m) => m.ply === currentNode.ply);
    return rm?.evalAfter || null;
  }, [
    engineRunning,
    liveLines,
    settings.secondaryEngineEnabled,
    secondaryEngineRunning,
    secondaryLiveLines,
    currentNode,
    activeTab.report,
  ]);

  // MultiPV engine arrows ONLY show when LIVE engine(s) are actively running AND user opted in — NEVER from Game Report!
  // When both Primary & Secondary engines agree on the exact same move, draw them side-by-side (parallel offset) so both colors stay visible!
  const engineArrows = useMemo(() => {
    if (!settings.showBestMoveArrow || activeTab.setupMode) return [];
    const primaryArrows: Array<{ from: string; to: string; rank: number; color: string; slot: "primary"; offsetPx?: number }> = [];
    const secondaryArrows: Array<{ from: string; to: string; rank: number; color: string; slot: "secondary"; offsetPx?: number }> = [];

    if (engineRunning && settings.showPrimaryEngineArrows !== false) {
      const seen = new Set<string>();
      const sorted = [...liveLines].sort((a, b) => a.id - b.id).slice(0, settings.engineMultiPv);
      for (let idx = 0; idx < sorted.length; idx++) {
        const uci = sorted[idx]?.moves[0]?.uci;
        if (!uci || uci.length < 4) continue;
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const key = `${from}-${to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        primaryArrows.push({
          from,
          to,
          rank: idx + 1,
          color: settings.engineArrowColor || "#1d74e8",
          slot: "primary",
        });
      }
    }

    if (
      settings.secondaryEngineEnabled &&
      secondaryEngineRunning &&
      settings.showSecondaryEngineArrows !== false
    ) {
      const seen = new Set<string>();
      const secLimit = Math.max(1, Math.min(3, settings.secondaryEngineMultiPv || 2));
      const sorted = [...secondaryLiveLines].sort((a, b) => a.id - b.id).slice(0, secLimit);
      for (let idx = 0; idx < sorted.length; idx++) {
        const uci = sorted[idx]?.moves[0]?.uci;
        if (!uci || uci.length < 4) continue;
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const key = `${from}-${to}`;
        if (seen.has(key)) continue;
        seen.add(key);
        secondaryArrows.push({
          from,
          to,
          rank: idx + 1,
          color: pickDistinctArrowColor(
            settings.engineArrowColor || "#1d74e8",
            settings.secondaryEngineArrowColor
          ),
          slot: "secondary",
        });
      }
    }

    if (primaryArrows.length > 0 && secondaryArrows.length > 0) {
      const secKeys = new Set(secondaryArrows.map((a) => `${a.from}-${a.to}`));
      const priKeys = new Set(primaryArrows.map((a) => `${a.from}-${a.to}`));
      for (const a of primaryArrows) {
        if (secKeys.has(`${a.from}-${a.to}`)) a.offsetPx = -8.5;
      }
      for (const a of secondaryArrows) {
        if (priKeys.has(`${a.from}-${a.to}`)) a.offsetPx = 8.5;
      }
    }

    return [...secondaryArrows, ...primaryArrows];
  }, [
    engineRunning,
    secondaryEngineRunning,
    settings.secondaryEngineEnabled,
    settings.showBestMoveArrow,
    settings.showPrimaryEngineArrows,
    settings.showSecondaryEngineArrows,
    settings.engineMultiPv,
    settings.secondaryEngineMultiPv,
    settings.engineArrowColor,
    settings.secondaryEngineArrowColor,
    activeTab.setupMode,
    liveLines,
    secondaryLiveLines,
  ]);

  const activeCoachVisuals = useMemo(() => {
    if (
      activeTab.setupMode ||
      !activeTab.report ||
      settings.showMoveCoach === false ||
      settings.showCoachArrows === false ||
      playState.active ||
      Boolean(trainerSession)
    ) {
      return { arrows: [] as BoardArrow[], circles: [] as BoardCircle[] };
    }
    return coachVisuals;
  }, [
    activeTab.setupMode,
    activeTab.report,
    settings.showMoveCoach,
    settings.showCoachArrows,
    playState.active,
    trainerSession,
    coachVisuals,
  ]);

  const visibleArrows = useMemo(
    () =>
      activeTab.setupMode
        ? []
        : [...currentNode.arrows, ...activeTab.draftArrows, ...trainerGuideArrows, ...activeCoachVisuals.arrows],
    [activeTab.setupMode, currentNode.arrows, activeTab.draftArrows, trainerGuideArrows, activeCoachVisuals.arrows]
  );
  const visibleCircles = useMemo(
    () =>
      activeTab.setupMode
        ? []
        : [...currentNode.circles, ...activeTab.draftCircles, ...trainerGuideCircles, ...activeCoachVisuals.circles],
    [activeTab.setupMode, currentNode.circles, activeTab.draftCircles, trainerGuideCircles, activeCoachVisuals.circles]
  );

  const material = useMemo(
    () => computeMaterialImbalance(activeBoardFen),
    [activeBoardFen]
  );

  const topIsWhite = activeTab.flipped;
  const localizeDefaultSide = (name?: string) => {
    if (!isEn) return name;
    if (name === "Brancas") return "White";
    if (name === "Pretas") return "Black";
    return name;
  };
  const topPlayer = {
    name: localizeDefaultSide(topIsWhite ? activeTab.headers.White : activeTab.headers.Black),
    elo: topIsWhite ? activeTab.headers.WhiteElo : activeTab.headers.BlackElo,
    title: topIsWhite ? activeTab.headers.WhiteTitle : activeTab.headers.BlackTitle,
    acc: topIsWhite ? activeTab.report?.whiteAccuracy : activeTab.report?.blackAccuracy,
    color: topIsWhite ? "#f8fafc" : "#1e293b",
    materialPieces: topIsWhite ? material.whitePieces : material.blackPieces,
    materialAdvantage: topIsWhite ? material.whiteAdvantage : material.blackAdvantage,
  };
  const bottomPlayer = {
    name: localizeDefaultSide(topIsWhite ? activeTab.headers.Black : activeTab.headers.White),
    elo: topIsWhite ? activeTab.headers.BlackElo : activeTab.headers.WhiteElo,
    title: topIsWhite ? activeTab.headers.BlackTitle : activeTab.headers.WhiteTitle,
    acc: topIsWhite ? activeTab.report?.blackAccuracy : activeTab.report?.whiteAccuracy,
    color: topIsWhite ? "#1e293b" : "#f8fafc",
    materialPieces: topIsWhite ? material.blackPieces : material.whitePieces,
    materialAdvantage: topIsWhite ? material.blackAdvantage : material.whiteAdvantage,
  };

  const openStudyChapter = useCallback(
    (study: StudyBookDetail, chapter: StudyChapter, switchToNotation = true) => {
      try {
        const parsed = parsePgnGame(chapter.pgn);
        const headers: GameHeaders = {
          ...parsed.headers,
          Event: `${study.name} — #${chapter.index}: ${chapter.title}`,
        };
        const tabNow = activeTabRef.current;
        const reuseCurrentTab =
          (tabNow.isFreeBoard &&
            tabNow.gameId === null &&
            tabNow.moveTree.children.length === 0 &&
            !tabNow.dirty) ||
          (activeStudySession !== null && activeStudySession.tabId === tabNow.tabId);

        let targetTabId = tabNow.tabId;
        if (reuseCurrentTab) {
          updateActiveTab((t) => ({
            ...t,
            gameId: null,
            isFreeBoard: false,
            headers,
            moveTree: parsed.root,
            currentNodeId: parsed.root.id,
            report: null,
            dirty: false,
            setupMode: false,
            setupFen: parsed.root.fen,
            draftArrows: [],
            draftCircles: [],
            undoStack: [],
            redoStack: [],
          }));
        } else {
          const newTab: GameTabState = {
            tabId: `tab_${Date.now().toString(36)}_${_tabSeq++}`,
            isFreeBoard: false,
            gameId: null,
            databaseId: activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || "",
            headers,
            moveTree: parsed.root,
            currentNodeId: parsed.root.id,
            undoStack: [],
            redoStack: [],
            dirty: false,
            flipped: false,
            report: null,
            draftArrows: [],
            draftCircles: [],
            setupMode: false,
            setupFen: parsed.root.fen,
          };
          targetTabId = newTab.tabId;
          setGameTabs((prev) => [...prev, newTab]);
          setActiveGameTabId(newTab.tabId);
        }

        setActiveStudySession({ study, chapterId: chapter.id, tabId: targetTabId });
        if (switchToNotation && !zenMode) setRightTab("notation");
        notify(`${tr("Capítulo", "Chapter")} #${chapter.index}: ${chapter.title}`);
      } catch {
        notify(tr("Falha ao carregar o PGN deste capítulo.", "Failed to load PGN for this chapter."));
      }
    },
    [activeStudySession, activeDatabaseId, databases, zenMode, updateActiveTab, notify, tr]
  );

  const toggleActiveStudyChapterCompleted = useCallback(async () => {
    if (!activeStudySession) return;
    const ch = activeStudySession.study.chapters.find((c) => c.id === activeStudySession.chapterId);
    if (!ch) return;
    try {
      const updated = await api.updateStudyChapter(activeStudySession.study.id, ch.id, {
        completed: !ch.completed,
      });
      setActiveStudySession((prev) => (prev ? { ...prev, study: updated } : null));
    } catch (err: any) {
      notify(`${tr("Erro ao atualizar capítulo", "Error updating chapter")}: ${err.message}`);
    }
  }, [activeStudySession, notify, tr]);

  const handlePasteFen = () => {
    const input = window.prompt("Cole a string FEN para carregar no tabuleiro:", activeBoardFen);
    if (!input) return;
    try {
      new Chess(input.trim());
      applySetupFenToTab(input.trim());
      notify("Posição FEN carregada!");
    } catch {
      notify("FEN inválida.");
    }
  };

  const handleCopyFen = () => {
    void navigator.clipboard?.writeText(activeBoardFen);
    notify("FEN copiada para a área de transferência!");
  };

  const handleCopyPgn = useCallback(() => {
    const pgn = serializePgnGame(activeTab.headers, activeTab.moveTree);
    void navigator.clipboard?.writeText(pgn);
    notify("PGN completo (com anotações e variantes) copiado!");
  }, [activeTab.headers, activeTab.moveTree, notify]);

  const loadPastedPgnOrFen = useCallback(
    (rawText: string) => {
      const trimmed = (rawText || "").trim();
      if (!trimmed) {
        notify("Área de transferência vazia.");
        return false;
      }

      // 1) Detect single-line FEN first
      if (!trimmed.includes("\n") && trimmed.split("/").length === 8) {
        try {
          new Chess(trimmed);
          applySetupFenToTab(trimmed);
          notify("Posição FEN colada no tabuleiro!");
          return true;
        } catch {
          // Not a valid FEN, fall through to PGN parser
        }
      }

      // 2) Parse as PGN (preserves comments, variations, NAGs, arrows & circles)
      try {
        const games = splitPgnGames(trimmed);
        const firstPgn = games[0] || trimmed;
        const parsed = parsePgnGame(firstPgn);
        const mainLen = getMainLineNodes(parsed.root).length - 1;
        const hasAnyContent =
          mainLen > 0 ||
          Boolean(parsed.root.comment) ||
          parsed.root.arrows.length > 0 ||
          parsed.root.circles.length > 0 ||
          Boolean(parsed.headers.FEN);
        if (!hasAnyContent) {
          notify("Texto colado não parece ser um PGN ou FEN válido.");
          return false;
        }

        const isBlankFreeTab =
          activeTab.isFreeBoard &&
          activeTab.gameId === null &&
          activeTab.moveTree.children.length === 0 &&
          !activeTab.moveTree.comment &&
          !activeTab.dirty;

        if (isBlankFreeTab) {
          updateActiveTab((t) => ({
            ...t,
            headers: parsed.headers,
            moveTree: parsed.root,
            currentNodeId: parsed.root.id,
            report: null,
            dirty: true,
            setupMode: false,
            setupFen: parsed.root.fen,
            draftArrows: [],
            draftCircles: [],
          }));
        } else {
          const newTab: GameTabState = {
            tabId: `tab_${Date.now().toString(36)}_${_tabSeq++}`,
            databaseId: activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || "",
            gameId: null,
            isFreeBoard: false,
            headers: parsed.headers,
            moveTree: parsed.root,
            currentNodeId: parsed.root.id,
            report: null,
            flipped: false,
            dirty: true,
            setupMode: false,
            setupFen: parsed.root.fen,
            draftArrows: [],
            draftCircles: [],
            undoStack: [],
            redoStack: [],
          };
          setGameTabs((prev) => [...prev, newTab]);
          setActiveGameTabId(newTab.tabId);
        }

        if (!zenMode) setRightTab("notation");
        notify(
          games.length > 1
            ? `PGN colado (${mainLen} lances da 1ª de ${games.length} partidas — comentários e variantes preservados)!`
            : `PGN colado (${mainLen} ${mainLen === 1 ? "lance" : "lances"} — comentários e variantes preservados)!`
        );
        return true;
      } catch {
        notify("Não foi possível interpretar o PGN colado.");
        return false;
      }
    },
    [activeTab, activeDatabaseId, databases, zenMode, updateActiveTab, notify]
  );

  const handlePastePgnButton = useCallback(async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt && txt.trim()) {
        loadPastedPgnOrFen(txt);
        return;
      }
    } catch {
      // Fallback prompt if clipboard API blocked
    }
    const manual = window.prompt("Cole o PGN anotado ou FEN:");
    if (manual) loadPastedPgnOrFen(manual);
  }, [loadPastedPgnOrFen]);

  // Global fast Ctrl+C (copy annotated PGN) and Ctrl+V (paste PGN/FEN) when not typing in an input
  useEffect(() => {
    const onGlobalPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (showImportModal || showOnlineModal || showPublicCatalogModal || showShortcutsModal || showHelpModal || showCoachAiModal || showDesignModal || showEngineModal || showDbManagerModal) {
        return;
      }
      const text = e.clipboardData?.getData("text/plain") || "";
      if (!text.trim()) return;
      e.preventDefault();
      loadPastedPgnOrFen(text);
    };

    const onGlobalCopyKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "c") return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const sel = window.getSelection?.()?.toString() || "";
      if (sel.trim().length > 0) return; // Respect user's explicit text selection!
      if (showImportModal || showOnlineModal || showPublicCatalogModal || showShortcutsModal || showHelpModal || showCoachAiModal || showDesignModal || showEngineModal || showDbManagerModal) {
        return;
      }
      e.preventDefault();
      handleCopyPgn();
    };

    window.addEventListener("paste", onGlobalPaste);
    window.addEventListener("keydown", onGlobalCopyKey);
    return () => {
      window.removeEventListener("paste", onGlobalPaste);
      window.removeEventListener("keydown", onGlobalCopyKey);
    };
  }, [
    loadPastedPgnOrFen,
    handleCopyPgn,
    showImportModal,
    showOnlineModal,
    showPublicCatalogModal,
    showShortcutsModal,
    showHelpModal,
    showCoachAiModal,
    showDesignModal,
    showEngineModal,
    showDbManagerModal,
  ]);

  const activeDbObj = databases.find((d) => d.id === activeDatabaseId);
  const isBoardOnlyCentered = hideRightPanel && !zenMode;
  const isZenTrainerContext = zenMode && (Boolean(trainerSession) || rightTab === "trainer");
  const isZenPlayContext = zenMode && playState.active && !isZenTrainerContext;
  const effectiveRightTab: RightTab = zenMode
    ? isZenTrainerContext
      ? "trainer"
      : "notation"
    : rightTab;
  const controlsDockedRight =
    !isBoardOnlyCentered && !zenMode && settings.boardControlsDock === "right-bottom";
  const effectiveBoardColumnWidth = isBoardOnlyCentered
    ? Math.min(820, Math.max(settings.boardWidthPx || 560, 620))
    : settings.boardWidthPx || 500;

  const setControlsDock = useCallback(
    (dock: "below-board" | "right-bottom") => {
      updateSettings({ boardControlsDock: dock });
      notify(
        dock === "right-bottom"
          ? "Painel de controles encaixado abaixo do painel lateral direito!"
          : "Painel de controles movido de volta abaixo do tabuleiro!"
      );
    },
    [updateSettings, notify]
  );

  // Reusable dockable controls panel (can sit below the board OR docked under the right studio panel!)
  // NOTE: `draggable` is strictly on `.dock-drag-handle` so sliders/inputs inside the panel NEVER conflict!
  const boardControlsPanelNode = (
    <div
      ref={controlsWrapRef}
      className={`dockable-controls-wrap ${draggingControls ? "is-dragging" : ""}`}
    >
      {!isBoardOnlyCentered && !zenMode && (
        <div
          className="dock-drag-handle"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData("text/plain", "basy-board-controls");
            e.dataTransfer.effectAllowed = "move";
            if (controlsWrapRef.current) {
              try {
                e.dataTransfer.setDragImage(controlsWrapRef.current, 28, 16);
              } catch {}
            }
            setDraggingControls(true);
          }}
          onDragEnd={() => {
            setDraggingControls(false);
            setDropTarget(null);
          }}
          title={
            controlsDockedRight
              ? tr(
                  "Segure esta barra e arraste de volta para baixo do tabuleiro (ou clique no botão à direita)",
                  "Drag this bar back below the board (or click the button on the right)"
                )
              : tr(
                  "Segure esta barra e arraste para o painel lateral direito para ver os dois ao mesmo tempo",
                  "Drag this bar to the right side panel to view both at the same time"
                )
          }
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <GripHorizontal size={13} style={{ color: "#8b6df7" }} />
            <span>
              {controlsDockedRight
                ? tr("Controles do Tabuleiro (arraste p/ baixo do tabuleiro)", "Board Controls (drag below board)")
                : tr("Controles do Tabuleiro (arraste p/ painel direito)", "Board Controls (drag to right panel)")}
            </span>
          </span>
          <button
            className="btn btn-sm btn-ghost"
            style={{ padding: "1px 6px", fontSize: 10.5 }}
            onClick={(e) => {
              e.stopPropagation();
              setControlsDock(controlsDockedRight ? "below-board" : "right-bottom");
            }}
            title={
              controlsDockedRight
                ? tr("Mover de volta abaixo do tabuleiro", "Move back below the board")
                : tr("Encaixar abaixo do painel lateral direito", "Dock below the right side panel")
            }
          >
            {controlsDockedRight ? <PanelBottom size={11} /> : <PanelRight size={11} />}
            {controlsDockedRight ? tr("Abaixo do tabuleiro", "Below board") : tr("À direita", "Dock right")}
          </button>
        </div>
      )}

      {activeTab.setupMode ? (
        <PositionSetupBar
          fen={activeTab.setupFen}
          pieceSetId={settings.pieceSetId}
          selectedTool={setupTool}
          onSelectTool={setSetupTool}
          onChangeFen={(newFen) => updateActiveTab((t) => ({ ...t, setupFen: newFen }))}
          onFinishPlay={() => {
            applySetupFenToTab(activeTab.setupFen);
            notify("Posição montada pronta para jogar!");
          }}
          onFilterByPosition={() => {
            const fenToFilter = activeTab.setupFen;
            applySetupFenToTab(fenToFilter);
            setFilter((f) => ({ ...f, boardFilterMode: "exact", page: 1 }));
            setHideRightPanel(false);
            setZenMode(false);
            setRightTab("database");
            notify("Filtrando base de dados pela posição montada!");
          }}
          onAnalyzePosition={() => {
            applySetupFenToTab(activeTab.setupFen);
            setEngineRunning(true);
            setHideRightPanel(false);
            setRightTab("notation");
          }}
          onCancel={() => updateActiveTab((t) => ({ ...t, setupMode: false }))}
        />
      ) : (
        <>
          <TrainingModeBar
            playState={playState}
            engines={installedEngines}
            hasPremoveQueued={Boolean(queuedPremove)}
            onUpdatePlay={(patch) => {
              setPlayState((s) => ({ ...s, ...patch }));
              if (patch.userColor) {
                setQueuedPremove(null);
                updateActiveTab((t) => ({ ...t, flipped: patch.userColor === "b" }));
              }
              if (patch.premoveEnabled === false) {
                setQueuedPremove(null);
              }
            }}
            onSelectTimeControl={handleSelectTimeControl}
            onNewGame={handleStartNewPlayGame}
            onResign={handleResignPlayGame}
            onStopPlay={() => {
              cancelActivePlayMove();
              setQueuedPremove(null);
              setPlayState((s) => ({
                ...s,
                active: false,
                thinking: false,
                clockStarted: false,
                gameOver: false,
                statusText: undefined,
              }));
            }}
          />

          <div className="board-controls-bar">
            <div className="board-controls-row">
              <div style={{ display: "flex", gap: 4 }}>
                <button
                  type="button"
                  className="btn btn-icon"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    goFirst();
                  }}
                  title={tr("Início (Home)", "Start (Home)")}
                >
                  <ChevronFirst size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    goPrev();
                  }}
                  title={tr("Voltar lance (← ou Roda do Mouse)", "Previous move (← or Mouse Wheel)")}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    goNext();
                  }}
                  title={tr("Avançar lance (→ ou Roda do Mouse)", "Next move (→ or Mouse Wheel)")}
                >
                  <ChevronRight size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    goLast();
                  }}
                  title={tr("Final (End)", "End (End)")}
                >
                  <ChevronLast size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    updateActiveTab((t) => ({ ...t, flipped: !t.flipped }));
                  }}
                  title={tr("Inverter tabuleiro (F)", "Flip board (F)")}
                >
                  <RefreshCw size={14} />
                </button>
              </div>

              {!zenMode && (
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  <button
                    className={`btn btn-sm ${playState.active ? "btn-active" : ""}`}
                    onClick={togglePlayVsEngine}
                    title={tr("Jogar contra a engine escolhida no nível de ELO desejado (ou Força Máxima)", "Play against selected engine at chosen ELO (or Max Strength)")}
                  >
                    <Swords size={12} /> vs Engine
                  </button>
                  <button
                    className={`btn btn-sm ${
                      filter.boardFilterMode && filter.boardFilterMode !== "none" ? "btn-active" : ""
                    }`}
                    onClick={() => {
                      const nextMode =
                        filter.boardFilterMode && filter.boardFilterMode !== "none" ? "none" : "exact";
                      setFilter((f) => ({ ...f, boardFilterMode: nextMode, page: 1 }));
                      if (nextMode === "exact") {
                        setHideRightPanel(false);
                        setRightTab("database");
                        notify(tr("Filtro por posição exata do tabuleiro ativado!", "Exact board position filter enabled!"));
                      }
                    }}
                    title={tr("Filtrar a base de dados pela posição atual no tabuleiro", "Filter database by current board position")}
                  >
                    <Filter size={13} />
                    {filter.boardFilterMode && filter.boardFilterMode !== "none"
                      ? tr("Posição Filtrada", "Position Filtered")
                      : tr("Filtrar Posição", "Filter Position")}
                  </button>
                  {settings.showBoardExtras && (
                    <>
                      <button className="btn btn-sm" onClick={handleCopyPgn} title={tr("Copiar PGN completo anotado (Ctrl+C)", "Copy full annotated PGN (Ctrl+C)")}>
                        <Copy size={12} /> PGN
                      </button>
                      <button className="btn btn-sm" onClick={() => void handlePastePgnButton()} title={tr("Colar PGN anotado ou FEN da área de transferência (Ctrl+V)", "Paste annotated PGN or FEN from clipboard (Ctrl+V)")}>
                        {tr("Colar PGN", "Paste PGN")}
                      </button>
                      <button className="btn btn-sm" onClick={handleCopyFen} title={tr("Copiar FEN atual", "Copy current FEN")}>
                        <Copy size={12} /> FEN
                      </button>
                      <button className="btn btn-sm" onClick={handlePasteFen} title={tr("Colar posição FEN", "Paste FEN position")}>
                        {tr("Colar FEN", "Paste FEN")}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Arrows & Circular Markings Controls */}
            {settings.showBoardExtras && !zenMode && (
              <div
                className="board-controls-row"
                style={{ paddingTop: 5, borderTop: "1px solid var(--border-subtle)" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {tr("Botão direito: seta / círculo", "Right-click: arrow / circle")}
                  </span>
                  {(
                    [
                      ["G", "#22c55e"],
                      ["R", "#ef4444"],
                      ["Y", "#f59e0b"],
                      ["B", "#3b82f6"],
                    ] as Array<[DrawingColor, string]>
                  ).map(([code, hex]) => (
                    <button
                      key={code}
                      className={`color-dot-btn ${settings.defaultArrowColor === code ? "active" : ""}`}
                      style={{ background: hex }}
                      onClick={() => updateSettings({ defaultArrowColor: code })}
                      title={`${tr("Cor das setas/círculos", "Arrow/circle color")}: ${code}`}
                    />
                  ))}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <button
                    className={`btn btn-sm ${settings.bindDrawingsToComments ? "btn-active" : ""}`}
                    onClick={() =>
                      updateSettings({ bindDrawingsToComments: !settings.bindDrawingsToComments })
                    }
                    title={tr(
                      "Define se setas e círculos desenhados ficam salvos no comentário PGN deste lance ou são apenas rascunho visual",
                      "Controls whether drawn arrows and circles are saved in the PGN comment or kept as temporary visual drafts"
                    )}
                  >
                    {settings.bindDrawingsToComments ? <Link2 size={12} /> : <Link2Off size={12} />}
                    {settings.bindDrawingsToComments
                      ? tr("Vinculado ao PGN", "Linked to PGN")
                      : tr("Rascunho Visual", "Visual Draft")}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={clearAllDrawingsHere}
                    disabled={visibleArrows.length === 0 && visibleCircles.length === 0}
                    title={tr("Apagar todas as setas e círculos desta posição", "Clear all arrows and circles on this position")}
                  >
                    <Eraser size={12} /> {tr("Limpar", "Clear")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );

  return (
    <I18nProvider lang={appLang}>
    <div
      className="app-shell"
      onClick={() => {
        if (showViewMenu) setShowViewMenu(false);
        if (showImportMenu) setShowImportMenu(false);
        if (showLangMenu) setShowLangMenu(false);
      }}
    >
      {/* Top Command Bar (hidden in Zen Mode) */}
      {!zenMode && (
        <header className="topbar">
          <div className="topbar-left">
            <div className="brand">
              <img src="/logo-icon.png" alt="BasyChess" className="brand-logo-img" />
              <span className="brand-wordmark">
                Basy<span className="accent-chess">Chess</span>
              </span>
            </div>

            <button
              className="btn btn-sm topbar-db-btn"
              onClick={() => setShowDbManagerModal(true)}
              title={`${tr("Gerenciar bases de dados — Atual", "Manage databases — Active")}: ${activeDbObj ? activeDbObj.name : tr("Todas", "All")}`}
              style={{ background: "var(--bg-elevated)" }}
            >
              <Database size={13} style={{ color: "#8b6df7", flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                {activeDbObj ? activeDbObj.name : tr("Todas as Bases", "All Databases")}
              </span>
            </button>
          </div>

          <div className="topbar-actions">
            <button
              className="btn btn-sm"
              onClick={() => openFreeBoardTab()}
              title={tr("Abrir nova aba em modo Tabuleiro Livre (Ctrl+T)", "Open new Free Board tab (Ctrl+T)")}
            >
              <Plus size={13} /> {tr("Livre", "Free")}
            </button>
            <button
              className={`btn btn-sm ${activeTab.setupMode ? "btn-active" : ""}`}
              onClick={() =>
                activeTab.setupMode
                  ? updateActiveTab((t) => ({ ...t, setupMode: false }))
                  : enterSetupMode()
              }
              title={tr("Montar posição personalizada no tabuleiro (Ctrl+E)", "Setup custom board position (Ctrl+E)")}
            >
              <Grid size={13} /> {tr("Montar", "Setup")}
            </button>
            <button
              className={`btn btn-sm ${rightTab === "trainer" || trainerSession ? "btn-active" : ""}`}
              onClick={() => {
                setHideRightPanel(false);
                setZenMode(false);
                setRightTab("trainer");
                void refreshRepertoires();
              }}
              title={tr("Treinar Aberturas e Linhas com Repetição Espaçada (SRS)", "Train Openings and Lines with Spaced Repetition (SRS)")}
            >
              <GraduationCap size={13} /> {tr("Treinar Aberturas", "Opening Trainer")}
              {repertoires.reduce((acc, r) => acc + r.stats.dueCount, 0) > 0 && (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    padding: "0 5px",
                    borderRadius: 999,
                    background: "#8b6df7",
                    color: "#fff",
                  }}
                >
                  {repertoires.reduce((acc, r) => acc + r.stats.dueCount, 0)}
                </span>
              )}
            </button>

            {/* Clean Import Dropdown (prevents button overflow on 1280/1366px screens) */}
            <div className="popover-anchor" onClick={(e) => e.stopPropagation()}>
              <button
                className="btn btn-sm btn-blue"
                onClick={() => {
                  setShowImportMenu((v) => !v);
                  setShowViewMenu(false);
                  setShowLangMenu(false);
                }}
                title={tr("Importar arquivos PGN/MegaBase, exportar ou conectar Chess.com/Lichess", "Import PGN/MegaBase files, download public DBs, or connect Chess.com/Lichess")}
              >
                <Upload size={13} /> {tr("Importar ▾", "Import ▾")}
              </button>

              {showImportMenu && (
                <div className="view-popover" style={{ width: 255 }}>
                  <button
                    className="btn btn-sm btn-primary"
                    style={{ justifyContent: "flex-start" }}
                    onClick={() => {
                      setShowImportMenu(false);
                      setShowImportModal(true);
                    }}
                  >
                    <Upload size={13} /> {tr("Arquivo / MegaBase / Exportar", "File / MegaBase / Export")}
                  </button>
                  <button
                    className="btn btn-sm btn-blue"
                    style={{ justifyContent: "flex-start" }}
                    onClick={() => {
                      setShowImportMenu(false);
                      setShowPublicCatalogModal(true);
                    }}
                  >
                    <CloudDownload size={13} /> {tr("Baixar Bases Públicas", "Download Public Databases")}
                  </button>
                  <button
                    className="btn btn-sm btn-blue"
                    style={{ justifyContent: "flex-start" }}
                    onClick={() => {
                      setShowImportMenu(false);
                      setShowOnlineModal(true);
                    }}
                  >
                    <Globe size={13} /> {tr("Importar Chess.com / Lichess", "Import Chess.com / Lichess")}
                  </button>
                  <button
                    className="btn btn-sm"
                    style={{ justifyContent: "flex-start" }}
                    onClick={() => {
                      setShowImportMenu(false);
                      setShowDbManagerModal(true);
                    }}
                  >
                    <Database size={13} /> {tr("Gerenciar / Excluir Bases", "Manage / Delete Databases")}
                  </button>
                </div>
              )}
            </div>

            <button className="btn btn-sm" onClick={() => setShowEngineModal(true)} title={tr("Gerenciar e baixar engines UCI", "Manage and download UCI engines")}>
              <Cpu size={13} /> Engines
            </button>
            <button className="btn btn-sm" onClick={() => setShowDesignModal(true)} title={tr("Temas de tabuleiro e peças", "Board and piece themes")}>
              <Palette size={13} /> Design
            </button>
            <button
              className="btn btn-sm"
              onClick={() => setShowShortcutsModal(true)}
              title={tr("Visualizar e configurar todos os atalhos de teclado", "View and customize keyboard shortcuts")}
            >
              <Keyboard size={13} /> {tr("Atalhos", "Shortcuts")}
            </button>

            {/* Language Selector Dropdown (Idioma / Language) */}
            <div className="popover-anchor" onClick={(e) => e.stopPropagation()}>
              <button
                className={`btn btn-sm ${showLangMenu ? "btn-active" : ""}`}
                onClick={() => {
                  setShowLangMenu((v) => !v);
                  setShowViewMenu(false);
                  setShowImportMenu(false);
                }}
                title={tr("Selecionar idioma da interface e das aberturas", "Select UI and opening dictionary language")}
              >
                <Languages size={13} /> {tr("Idioma ▾", "Language ▾")}
              </button>

              {showLangMenu && (
                <div className="view-popover" style={{ width: 195 }}>
                  <button
                    className={`btn btn-sm ${appLang === "pt" ? "btn-active" : "btn-ghost"}`}
                    style={{ justifyContent: "space-between" }}
                    onClick={() => {
                      setShowLangMenu(false);
                      if (appLang !== "pt") {
                        void updateSettings({ language: "pt" });
                        notify("Idioma alterado para Português (Brasil)");
                      }
                    }}
                  >
                    <span>Português (Brasil)</span>
                    {appLang === "pt" && <Check size={13} />}
                  </button>
                  <button
                    className={`btn btn-sm ${appLang === "en" ? "btn-active" : "btn-ghost"}`}
                    style={{ justifyContent: "space-between" }}
                    onClick={() => {
                      setShowLangMenu(false);
                      if (appLang !== "en") {
                        void updateSettings({ language: "en" });
                        notify("Language switched to English");
                      }
                    }}
                  >
                    <span>English</span>
                    {appLang === "en" && <Check size={13} />}
                  </button>
                </div>
              )}
            </div>

            {/* View / Focus / Distraction Options Popover */}
            <div className="popover-anchor" onClick={(e) => e.stopPropagation()}>
              <button
                className={`btn btn-sm ${hideRightPanel ? "btn-active" : ""}`}
                onClick={() => {
                  setShowViewMenu((v) => !v);
                  setShowImportMenu(false);
                  setShowLangMenu(false);
                }}
                title={tr("Aumentar tabuleiro e minimizar distrações", "Resize board and minimize distractions")}
              >
                <Eye size={13} /> {tr("Visualizar ▾", "View ▾")}
              </button>

              {showViewMenu && (
                <div className="view-popover">
                  <div style={{ fontWeight: 700, fontSize: 12, color: "var(--text-secondary)" }}>
                    {tr("Tamanho do Tabuleiro e Foco", "Board Size and Focus")}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                    <span style={{ fontSize: 12 }}>
                      {tr("Largura", "Width")}: {settings.boardWidthPx || 500}px
                    </span>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          updateSettings({ boardWidthPx: Math.max(360, (settings.boardWidthPx || 500) - 45) })
                        }
                      >
                        <Minus size={12} />
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => updateSettings({ boardWidthPx: 500 })}
                      >
                        {tr("Padrão", "Default")}
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() =>
                          updateSettings({ boardWidthPx: Math.min(860, (settings.boardWidthPx || 500) + 45) })
                        }
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>

                  <button
                    className={`btn btn-sm ${hideRightPanel ? "btn-active" : ""}`}
                    onClick={() => setHideRightPanel((v) => !v)}
                  >
                    {hideRightPanel ? <PanelRightOpen size={13} /> : <PanelRightClose size={13} />}
                    {hideRightPanel
                      ? tr("Mostrar Painel Lateral", "Show Side Panel")
                      : tr("Recolher Painel (Tabuleiro Grande)", "Collapse Panel (Large Board)")}
                  </button>

                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      setShowViewMenu(false);
                      setZenMode(true);
                    }}
                  >
                    <Maximize2 size={13} /> {tr("Modo Foco / Zen (Atalho Z)", "Focus / Zen Mode (Key Z)")}
                  </button>

                  <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)" }}>
                      {tr("MINIMIZAR DISTRAÇÕES E PREFERÊNCIAS", "DISTRACTIONS AND PREFERENCES")}
                    </div>
                    {(
                      [
                        ["enableSounds", tr("Sons das Peças (Jogadas e Navegação)", "Piece Sounds (Moves and Navigation)")],
                        ["showTablebase", tr("Syzygy Tablebase (Finais ≤ 7 peças)", "Syzygy Tablebase (Endgames ≤ 7 pieces)")],
                        ["showEvalBar", tr("Barrinha de Avaliação", "Evaluation Bar")],
                        ["showPlayerBars", tr("Nomes e Elo dos Jogadores", "Player Names and Elo")],
                        ["showBoardExtras", tr("Controles Extras (Setas / FEN)", "Extra Controls (Arrows / FEN)")],
                        ["showGameTabs", tr("Barra de Abas de Partidas", "Game Tabs Bar")],
                        ["showCoordinates", tr("Coordenadas do Tabuleiro", "Board Coordinates")],
                      ] as Array<[keyof AppSettings, string]>
                    ).map(([key, label]) => (
                      <label key={key} className="view-toggle-row">
                        <span>{label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean(settings[key])}
                          onChange={(e) => updateSettings({ [key]: e.target.checked })}
                        />
                      </label>
                    ))}
                    <label className="view-toggle-row">
                      <span>{tr("Controles abaixo do Painel Direito", "Controls below Right Panel")}</span>
                      <input
                        type="checkbox"
                        checked={settings.boardControlsDock === "right-bottom"}
                        onChange={(e) =>
                          setControlsDock(e.target.checked ? "right-bottom" : "below-board")
                        }
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {updateInfo?.hasUpdate && (
              <button
                type="button"
                className="update-notify-pill"
                onClick={() => setShowHelpModal(true)}
                title={tr(
                  `Nova versão v${updateInfo.latestVersion} disponível! Clique para atualizar.`,
                  `New version v${updateInfo.latestVersion} available! Click to update.`
                )}
              >
                <Download size={12} />
                {tr(`Atualizar v${updateInfo.latestVersion}`, `Update v${updateInfo.latestVersion}`)}
              </button>
            )}

            <button
              className="btn btn-icon"
              onClick={() => setZenMode(true)}
              title={tr("Modo Foco sem distrações (Z)", "Distraction-free Focus Mode (Z)")}
            >
              <Maximize2 size={14} />
            </button>

            <button
              className="btn btn-icon"
              onClick={() =>
                updateSettings({ uiTheme: settings.uiTheme === "dark" ? "light" : "dark" })
              }
              title={
                settings.uiTheme === "dark"
                  ? tr("Mudar para Modo Claro", "Switch to Light Mode")
                  : tr("Mudar para Modo Escuro", "Switch to Dark Mode")
              }
            >
              {settings.uiTheme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              className="btn btn-icon"
              onClick={() => setShowHelpModal(true)}
              title={tr("Ajuda, Sobre o BasyChess e Atualizações", "Help, About BasyChess and Updates")}
            >
              <HelpCircle size={15} />
            </button>
          </div>
        </header>
      )}

      {/* Multi-Game Tabs Bar (hidden in Zen Mode or if toggled off) */}
      {!zenMode && settings.showGameTabs && (
        <div className="game-tabs-bar">
          {gameTabs.map((tab) => {
            const isActive = tab.tabId === activeTab.tabId;
            return (
              <div
                key={tab.tabId}
                className={`game-tab ${isActive ? "active" : ""}`}
                onClick={() => setActiveGameTabId(tab.tabId)}
                title={getTabLabel(tab, isEn)}
              >
                <span className="game-tab-title">
                  {getTabLabel(tab, isEn)}
                  {tab.dirty ? " *" : ""}
                </span>
                <button
                  className="game-tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeGameTab(tab.tabId);
                  }}
                  title={tr("Fechar aba", "Close tab")}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
          <button
            className="game-tab-add"
            onClick={() => openFreeBoardTab()}
            title={tr("Nova aba (Tabuleiro Livre)", "New tab (Free Board)")}
          >
            <Plus size={12} /> {tr("Nova Aba", "New Tab")}
          </button>
        </div>
      )}

      {/* Main Resizable Workspace (Normal, Board-Only Centered, or Smart 50/50 Focus Split) */}
      <main
        className={`main-workspace-flex ${
          zenMode ? "zen-split-mode" : isBoardOnlyCentered ? "centered-board" : ""
        }`}
      >
        {/* Left Board Column */}
        <section
          className="left-board-resizable"
          style={
            zenMode
              ? {
                  width: `calc(${zenSplitPct}% - 6px)`,
                  maxWidth: `calc(${zenSplitPct}% - 6px)`,
                }
              : {
                  width: isBoardOnlyCentered
                    ? `min(92vw, ${effectiveBoardColumnWidth}px)`
                    : `${effectiveBoardColumnWidth}px`,
                  maxWidth: isBoardOnlyCentered ? "92vh" : "68vw",
                }
          }
          onDragOver={(e) => {
            if (!draggingControls || !controlsDockedRight) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (dropTarget !== "below-board") setDropTarget("below-board");
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              if (dropTarget === "below-board") setDropTarget(null);
            }
          }}
          onDrop={(e) => {
            if (!draggingControls || !controlsDockedRight) return;
            e.preventDefault();
            setDraggingControls(false);
            setDropTarget(null);
            setControlsDock("below-board");
          }}
        >
          <div
            className={
              zenMode
                ? `zen-board-frame ${
                    settings.showEvalBar && !activeTab.setupMode && !isZenTrainerContext && !isZenPlayContext
                      ? "with-eval"
                      : ""
                  }`
                : undefined
            }
            style={zenMode ? undefined : { display: "flex", flexDirection: "column", gap: 7, width: "100%" }}
          >
          {/* Top Player Bar (visible in normal mode AND Focus Mode, with real Chess Clock when timed Play vs Engine is active!) */}
          {(settings.showPlayerBars || (playState.active && playState.baseSec > 0)) && !isZenTrainerContext && !activeTab.setupMode && (
            <div className="player-bar">
              <div className="player-identity">
                <span className="player-dot" style={{ background: topPlayer.color }} />
                {topPlayer.title && <span className={`title-badge ${topPlayer.title}`}>{topPlayer.title}</span>}
                <strong>{topPlayer.name || "?"}</strong>
                {topPlayer.elo && <span className="elo-pill">({topPlayer.elo})</span>}
                {settings.showMaterialCount !== false && (
                  <MaterialStrip
                    pieces={topPlayer.materialPieces}
                    advantage={topPlayer.materialAdvantage}
                  />
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {topPlayer.acc !== undefined && (
                  <span className="acc-pill">{topPlayer.acc.toFixed(1)}%</span>
                )}
                {playState.active && playState.baseSec > 0 && (() => {
                  const side: "w" | "b" = topIsWhite ? "w" : "b";
                  const ms = side === "w" ? playState.whiteTimeMs : playState.blackTimeMs;
                  const turnNow = currentNode.fen.trim().split(/\s+/)[1] === "b" ? "b" : "w";
                  const isActiveClock = playState.clockStarted && !playState.gameOver && turnNow === side;
                  return (
                    <span
                      className={`chess-clock ${isActiveClock ? "active" : ""} ${ms < 15000 ? "low-time" : ""}`}
                    >
                      {formatChessClock(ms)}
                    </span>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Eval Bar + Interactive Chessboard (Optional Mouse Wheel steps moves!) */}
          <div
            className="board-stage"
            onWheel={(e) => {
              if (settings.enableBoardWheelNavigation === false) return;
              if (activeTab.setupMode || (trainerSession && !trainerSession.completed)) return;
              const now = Date.now();
              if (now - lastWheelRef.current < 55) return;
              if (Math.abs(e.deltaY) < 4) return;
              lastWheelRef.current = now;
              if (e.deltaY > 0) goNext();
              else goPrev();
            }}
          >
            {settings.showEvalBar && !activeTab.setupMode && !isZenTrainerContext && !isZenPlayContext && (
              <EvalBar evaluation={displayEval} flipped={activeTab.flipped} />
            )}
            <ChessBoard
              fen={activeBoardFen}
              flipped={activeTab.flipped}
              boardThemeId={settings.boardThemeId}
              pieceSetId={settings.pieceSetId}
              showCoordinates={settings.showCoordinates}
              showLegalMoves={settings.showLegalMoves}
              showLastMove={settings.showLastMove}
              showClassificationBadge={settings.showClassificationBadges}
              lastMove={
                !activeTab.setupMode && currentNode.from && currentNode.to
                  ? { from: currentNode.from, to: currentNode.to }
                  : null
              }
              classification={activeTab.setupMode ? undefined : currentNode.classification}
              arrows={visibleArrows}
              circles={visibleCircles}
              engineArrows={isZenTrainerContext || isZenPlayContext ? [] : engineArrows}
              engineArrowColor={settings.engineArrowColor || "#1d74e8"}
              feedbackOverlay={boardFeedback}
              premoveEnabled={playState.active && !playState.gameOver && playState.premoveEnabled}
              premoveColor={playState.userColor}
              premove={queuedPremove}
              onSetPremove={setQueuedPremove}
              animationMs={settings.animationMs ?? 150}
              defaultArrowColor={settings.defaultArrowColor}
              setupMode={activeTab.setupMode}
              onSetupSquareClick={(sq) =>
                updateActiveTab((t) => ({
                  ...t,
                  setupFen: applyPieceToFen(t.setupFen, sq, setupTool),
                }))
              }
              onMove={playMoveOnBoard}
              onToggleArrow={handleToggleArrow}
              onToggleCircle={handleToggleCircle}
              onClearDraftDrawings={() => {
                if (activeTab.draftArrows.length > 0 || activeTab.draftCircles.length > 0) {
                  updateActiveTab((t) => ({ ...t, draftArrows: [], draftCircles: [] }));
                }
              }}
            />
          </div>

          {/* Bottom Player Bar (visible in normal mode AND Focus Mode; integrates compact nav buttons in Focus Mode!) */}
          {(settings.showPlayerBars || (playState.active && playState.baseSec > 0) || zenMode) && !isZenTrainerContext && !activeTab.setupMode && (
            <div className="player-bar">
              <div className="player-identity">
                {settings.showPlayerBars && (
                  <>
                    <span className="player-dot" style={{ background: bottomPlayer.color }} />
                    {bottomPlayer.title && <span className={`title-badge ${bottomPlayer.title}`}>{bottomPlayer.title}</span>}
                    <strong>{bottomPlayer.name || "?"}</strong>
                    {bottomPlayer.elo && <span className="elo-pill">({bottomPlayer.elo})</span>}
                    {settings.showMaterialCount !== false && (
                      <MaterialStrip
                        pieces={bottomPlayer.materialPieces}
                        advantage={bottomPlayer.materialAdvantage}
                      />
                    )}
                  </>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {zenMode && !isZenPlayContext && (
                  <div className="zen-nav-inline">
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        goFirst();
                      }}
                      title="Início"
                    >
                      <ChevronFirst size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        goPrev();
                      }}
                      title="Voltar lance"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        goNext();
                      }}
                      title="Avançar lance"
                    >
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        goLast();
                      }}
                      title="Final"
                    >
                      <ChevronLast size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon btn-ghost"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        updateActiveTab((t) => ({ ...t, flipped: !t.flipped }));
                      }}
                      title="Inverter tabuleiro"
                    >
                      <RefreshCw size={12} />
                    </button>
                  </div>
                )}
                {bottomPlayer.acc !== undefined && (
                  <span className="acc-pill">{bottomPlayer.acc.toFixed(1)}%</span>
                )}
                {playState.active && playState.baseSec > 0 && (() => {
                  const side: "w" | "b" = topIsWhite ? "b" : "w";
                  const ms = side === "w" ? playState.whiteTimeMs : playState.blackTimeMs;
                  const turnNow = currentNode.fen.trim().split(/\s+/)[1] === "b" ? "b" : "w";
                  const isActiveClock = playState.clockStarted && !playState.gameOver && turnNow === side;
                  return (
                    <span
                      className={`chess-clock ${isActiveClock ? "active" : ""} ${ms < 15000 ? "low-time" : ""}`}
                    >
                      {formatChessClock(ms)}
                    </span>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Dockable Board Controls Panel (hidden in Focus Mode since nav buttons sit cleanly in the bottom bar!) */}
          {!zenMode && (
            !controlsDockedRight ? (
              boardControlsPanelNode
            ) : draggingControls ? (
              <div
                className={`dock-drop-zone ${dropTarget === "below-board" ? "active-over" : ""}`}
              >
                <PanelBottom size={15} /> {tr("Solte aqui para voltar o painel abaixo do tabuleiro", "Drop here to move panel below the board")}
              </div>
            ) : null
          )}
          </div>
        </section>

        {/* Draggable Split Handle + Right Studio Panel (Resizable in BOTH Normal and Focus Mode!) */}
        {!isBoardOnlyCentered && (
          <>
            <div
              className={`split-resizer ${resizingSplit ? "dragging" : ""}`}
              onPointerDown={zenMode ? handleStartZenSplitDrag : handleStartSplitDrag}
              title="Arraste para aumentar ou diminuir o tamanho do tabuleiro"
            />

            <section
              className="right-studio-flex"
              onDragOver={(e) => {
                if (zenMode || !draggingControls || controlsDockedRight) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dropTarget !== "right-bottom") setDropTarget("right-bottom");
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  if (dropTarget === "right-bottom") setDropTarget(null);
                }
              }}
              onDrop={(e) => {
                if (zenMode || !draggingControls || controlsDockedRight) return;
                e.preventDefault();
                setDraggingControls(false);
                setDropTarget(null);
                setControlsDock("right-bottom");
              }}
            >
              <div className="right-studio-main">
                {zenMode ? (
                  <div className="zen-panel-header">
                    <strong style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {isZenTrainerContext ? (
                        <>
                          <GraduationCap size={15} style={{ color: "#8b6df7" }} /> {tr("Modo Foco — Treino de Aberturas", "Focus Mode — Opening Trainer")}
                        </>
                      ) : isZenPlayContext ? (
                        <>
                          <Swords size={15} style={{ color: "#8b6df7" }} /> {tr("Modo Foco — Partida contra Engine", "Focus Mode — Play vs Engine")}
                        </>
                      ) : (
                        <>
                          <ListTree size={15} style={{ color: "#8b6df7" }} /> {tr("Modo Foco — Análise", "Focus Mode — Analysis")}
                        </>
                      )}
                    </strong>
                    <button
                      className="btn btn-sm btn-primary"
                      onClick={() => setZenMode(false)}
                      title={tr("Sair do Modo Foco (Esc ou Z)", "Exit Focus Mode (Esc or Z)")}
                    >
                      <Minimize2 size={13} /> {tr("Sair do Modo Foco (Esc)", "Exit Focus Mode (Esc)")}
                    </button>
                  </div>
                ) : (
                  <nav
                    className="studio-tabs"
                    onWheel={(e) => {
                      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                        e.currentTarget.scrollLeft += e.deltaY;
                      }
                    }}
                  >
                    <button
                      className={`studio-tab ${rightTab === "notation" ? "active" : ""}`}
                      onClick={() => setRightTab("notation")}
                    >
                      <ListTree size={14} /> {tr("Análise", "Analysis")}
                    </button>
                    <button
                      className={`studio-tab ${rightTab === "explorer" ? "active" : ""}`}
                      onClick={() => setRightTab("explorer")}
                    >
                      <BookOpen size={14} /> {tr("Árvore de Aberturas", "Opening Tree")}
                    </button>
                    <button
                      className={`studio-tab ${rightTab === "report" ? "active" : ""}`}
                      onClick={() => setRightTab("report")}
                    >
                      <BarChart3 size={14} /> {tr("Relatório da Partida", "Game Report")}
                    </button>
                    <button
                      className={`studio-tab ${rightTab === "database" ? "active" : ""}`}
                      onClick={() => setRightTab("database")}
                    >
                      <Database size={14} /> {tr("Base de Dados", "Database")} ({gamesData.total})
                    </button>
                    <button
                      className={`studio-tab ${rightTab === "players" ? "active" : ""}`}
                      onClick={() => setRightTab("players")}
                    >
                      <Users size={14} /> {tr("Jogadores", "Players")}
                    </button>
                    <button
                      className={`studio-tab ${rightTab === "studies" ? "active" : ""}`}
                      onClick={() => setRightTab("studies")}
                    >
                      <BookMarked size={14} /> {tr("Estudos", "Studies")}
                    </button>
                  </nav>
                )}

              <div className="studio-tab-body">
                {effectiveRightTab === "notation" && (
                  <>
                    {isZenPlayContext && (
                      <TrainingModeBar
                        playState={playState}
                        engines={installedEngines}
                        hasPremoveQueued={Boolean(queuedPremove)}
                        onUpdatePlay={(patch) => {
                          setPlayState((s) => ({ ...s, ...patch }));
                          if (patch.userColor) {
                            setQueuedPremove(null);
                            updateActiveTab((t) => ({ ...t, flipped: patch.userColor === "b" }));
                          }
                          if (patch.premoveEnabled === false) {
                            setQueuedPremove(null);
                          }
                        }}
                        onSelectTimeControl={handleSelectTimeControl}
                        onNewGame={handleStartNewPlayGame}
                        onResign={handleResignPlayGame}
                        onStopPlay={() => {
                          cancelActivePlayMove();
                          setQueuedPremove(null);
                          setPlayState((s) => ({
                            ...s,
                            active: false,
                            thinking: false,
                            clockStarted: false,
                            gameOver: false,
                            statusText: undefined,
                          }));
                        }}
                      />
                    )}

                    {(() => {
                      const isNotationTop = settings.analysisLayoutOrder === "notation-top";
                      const swapAnalysisOrder = () => {
                        const nextOrder = isNotationTop ? "engine-top" : "notation-top";
                        updateSettings({ analysisLayoutOrder: nextOrder });
                      };
                      const startBlockDrag = (block: "engine" | "notation") => (e: React.DragEvent) => {
                        e.dataTransfer.effectAllowed = "move";
                        try {
                          e.dataTransfer.setData("text/plain", `basy-analysis:${block}`);
                        } catch {}
                        setDraggedAnalysisBlock(block);
                      };
                      const endBlockDrag = () => {
                        setDraggedAnalysisBlock(null);
                        setDropOverAnalysisBlock(null);
                      };
                      const handleBlockDragOver = (target: "engine" | "notation") => (e: React.DragEvent) => {
                        if (!draggedAnalysisBlock || draggedAnalysisBlock === target) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dropOverAnalysisBlock !== target) setDropOverAnalysisBlock(target);
                      };
                      const handleBlockDragLeave = (target: "engine" | "notation") => () => {
                        if (dropOverAnalysisBlock === target) setDropOverAnalysisBlock(null);
                      };
                      const handleBlockDrop = (target: "engine" | "notation") => (e: React.DragEvent) => {
                        e.preventDefault();
                        if (draggedAnalysisBlock && draggedAnalysisBlock !== target) {
                          swapAnalysisOrder();
                        }
                        setDraggedAnalysisBlock(null);
                        setDropOverAnalysisBlock(null);
                      };

                      const engineNode = !isZenPlayContext ? (
                        <EngineStrip
                          running={engineRunning}
                          fen={activeBoardFen}
                          engines={installedEngines}
                          activeEngineId={settings.activeEngineId}
                          lines={liveLines}
                          multiPv={settings.engineMultiPv}
                          primaryArrowColor={settings.engineArrowColor || "#1d74e8"}
                          onChangePrimaryArrowColor={(color) =>
                            updateSettings({ engineArrowColor: color })
                          }
                          showPrimaryArrows={settings.showBestMoveArrow && settings.showPrimaryEngineArrows !== false}
                          onTogglePrimaryArrows={() => {
                            if (!settings.showBestMoveArrow) {
                              updateSettings({ showBestMoveArrow: true, showPrimaryEngineArrows: true });
                            } else {
                              updateSettings({
                                showPrimaryEngineArrows: settings.showPrimaryEngineArrows === false,
                              });
                            }
                          }}
                          pinned={settings.pinEnginePanel !== false}
                          pinPosition={isNotationTop ? "bottom" : "top"}
                          onTogglePinned={() =>
                            updateSettings({ pinEnginePanel: settings.pinEnginePanel === false })
                          }
                          onSwapAnalysisOrder={swapAnalysisOrder}
                          onDragHandleStart={startBlockDrag("engine")}
                          onDragHandleEnd={endBlockDrag}
                          isDragging={draggedAnalysisBlock === "engine"}
                          isDropTarget={dropOverAnalysisBlock === "engine"}
                          onCardDragOver={handleBlockDragOver("engine")}
                          onCardDragLeave={handleBlockDragLeave("engine")}
                          onCardDrop={handleBlockDrop("engine")}
                          showEvalIndicators={settings.showEngineEvalIndicators !== false}
                          onToggleEvalIndicators={() =>
                            updateSettings({
                              showEngineEvalIndicators: settings.showEngineEvalIndicators === false,
                            })
                          }
                          showTablebase={Boolean(settings.showTablebase)}
                          onToggleTablebase={() =>
                            updateSettings({
                              showTablebase: !settings.showTablebase,
                            })
                          }
                          onToggleRunning={() => setEngineRunning((v) => !v)}
                          onSelectEngine={(id) => updateSettings({ activeEngineId: id })}
                          onChangeMultiPv={(v) => updateSettings({ engineMultiPv: v })}
                          onOpenManager={() => setShowEngineModal(true)}
                          onPlayUciMove={playUciMove}
                          onInsertEngineLine={handleInsertEngineLine}
                          secondaryEnabled={Boolean(settings.secondaryEngineEnabled)}
                          secondaryRunning={secondaryEngineRunning}
                          secondaryEngineId={
                            settings.secondaryEngineId &&
                            installedEngines.some((e) => e.id === settings.secondaryEngineId)
                              ? settings.secondaryEngineId
                              : installedEngines.find((e) => e.id !== settings.activeEngineId)?.id ||
                                installedEngines[0]?.id ||
                                "builtin-stockfish-wasm"
                          }
                          secondaryLines={secondaryLiveLines}
                          secondaryMultiPv={settings.secondaryEngineMultiPv || 2}
                          secondaryArrowColor={pickDistinctArrowColor(
                            settings.engineArrowColor || "#1d74e8",
                            settings.secondaryEngineArrowColor
                          )}
                          showSecondaryArrows={settings.showBestMoveArrow && settings.showSecondaryEngineArrows !== false}
                          onToggleSecondaryEnabled={() => {
                            if (settings.secondaryEngineEnabled) {
                              setSecondaryEngineRunning(false);
                              updateSettings({ secondaryEngineEnabled: false });
                            } else {
                              const fallbackSecId =
                                settings.secondaryEngineId &&
                                installedEngines.some((e) => e.id === settings.secondaryEngineId)
                                  ? settings.secondaryEngineId
                                  : installedEngines.find((e) => e.id !== settings.activeEngineId)?.id ||
                                    installedEngines[0]?.id ||
                                    "builtin-stockfish-wasm";
                              const distinctColor = pickDistinctArrowColor(
                                settings.engineArrowColor || "#1d74e8",
                                settings.secondaryEngineArrowColor
                              );
                              updateSettings({
                                secondaryEngineEnabled: true,
                                secondaryEngineId: fallbackSecId,
                                secondaryEngineArrowColor: distinctColor,
                                showBestMoveArrow: true,
                                showSecondaryEngineArrows: true,
                              });
                            }
                          }}
                          onToggleSecondaryRunning={() => setSecondaryEngineRunning((v) => !v)}
                          onSelectSecondaryEngine={(id) => updateSettings({ secondaryEngineId: id })}
                          onChangeSecondaryMultiPv={(v) => updateSettings({ secondaryEngineMultiPv: v })}
                          onChangeSecondaryArrowColor={(color) =>
                            updateSettings({ secondaryEngineArrowColor: color })
                          }
                          onToggleSecondaryArrows={() => {
                            if (!settings.showBestMoveArrow) {
                              updateSettings({ showBestMoveArrow: true, showSecondaryEngineArrows: true });
                            } else {
                              updateSettings({
                                showSecondaryEngineArrows: settings.showSecondaryEngineArrows === false,
                              });
                            }
                          }}
                        />
                      ) : null;

                      const tablebaseNode =
                        settings.showTablebase && !activeTab.setupMode && !isZenPlayContext ? (
                          <TablebaseCard fen={activeBoardFen} onPlayUciMove={playUciMove} />
                        ) : null;

                      const studyBarNode =
                        activeStudySession && activeStudySession.tabId === activeTab.tabId && !isZenPlayContext ? (() => {
                          const study = activeStudySession.study;
                          const chapters = study.chapters;
                          const idx = chapters.findIndex((c) => c.id === activeStudySession.chapterId);
                          const currCh = idx >= 0 ? chapters[idx] : null;
                          return (
                            <div
                              className="card-panel"
                              style={{
                                padding: "6px 9px",
                                borderColor: "color-mix(in srgb, var(--accent) 55%, var(--border-subtle))",
                                background: "color-mix(in srgb, var(--accent) 7%, var(--bg-surface))",
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                flexWrap: "wrap",
                              }}
                            >
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 5,
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  color: "var(--accent)",
                                  maxWidth: 165,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                                title={study.name}
                              >
                                <BookMarked size={13} style={{ flexShrink: 0 }} />
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{study.name}</span>
                              </span>

                              <div style={{ display: "flex", alignItems: "center", gap: 4, flex: 1, minWidth: 180 }}>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-icon"
                                  style={{ width: 26, height: 26, padding: 0 }}
                                  disabled={idx <= 0}
                                  onClick={() => {
                                    if (idx > 0) openStudyChapter(study, chapters[idx - 1], false);
                                  }}
                                  title={tr("Capítulo anterior", "Previous chapter")}
                                >
                                  <ChevronLeft size={14} />
                                </button>

                                <select
                                  value={activeStudySession.chapterId}
                                  onChange={(e) => {
                                    const target = chapters.find((c) => c.id === e.target.value);
                                    if (target) openStudyChapter(study, target, false);
                                  }}
                                  style={{ flex: 1, minWidth: 110, fontSize: 11.5, padding: "3px 6px", fontWeight: 600 }}
                                  title={tr("Escolher capítulo do estudo", "Select study chapter")}
                                >
                                  {chapters.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.completed ? "✓ " : ""}#{c.index} · {c.title}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type="button"
                                  className="btn btn-sm btn-icon"
                                  style={{ width: 26, height: 26, padding: 0 }}
                                  disabled={idx < 0 || idx >= chapters.length - 1}
                                  onClick={() => {
                                    if (idx >= 0 && idx < chapters.length - 1) {
                                      openStudyChapter(study, chapters[idx + 1], false);
                                    }
                                  }}
                                  title={tr("Próximo capítulo", "Next chapter")}
                                >
                                  <ChevronRight size={14} />
                                </button>
                              </div>

                              {currCh && (
                                <button
                                  type="button"
                                  className={`btn btn-sm ${currCh.completed ? "btn-active" : "btn-ghost"}`}
                                  style={{ padding: "2px 7px", fontSize: 11 }}
                                  onClick={() => void toggleActiveStudyChapterCompleted()}
                                  title={
                                    currCh.completed
                                      ? tr("Desmarcar capítulo concluído", "Unmark completed chapter")
                                      : tr("Marcar capítulo como concluído", "Mark chapter as completed")
                                  }
                                >
                                  {currCh.completed ? <CheckCircle2 size={12} /> : <Circle size={12} />}
                                  {currCh.completed ? tr("Lido", "Read") : tr("Marcar lido", "Mark read")}
                                </button>
                              )}

                              <button
                                type="button"
                                className="btn btn-sm btn-ghost"
                                style={{ padding: "2px 5px" }}
                                onClick={() => setActiveStudySession(null)}
                                title={tr("Ocultar barra de estudo", "Hide study bar")}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          );
                        })() : null;

                      const notationNode = (
                        <div
                          className={`analysis-block-wrapper ${draggedAnalysisBlock === "notation" ? "is-dragging" : ""} ${dropOverAnalysisBlock === "notation" ? "drop-over" : ""}`.trim()}
                          style={{ gap: 10 }}
                          onDragOver={handleBlockDragOver("notation")}
                          onDragLeave={handleBlockDragLeave("notation")}
                          onDrop={handleBlockDrop("notation")}
                        >
                          {studyBarNode}
                          {activeTab.report &&
                            settings.showMoveCoach !== false &&
                            !activeTab.setupMode &&
                            !isZenPlayContext && (
                              <MoveCoachCard
                                report={activeTab.report}
                                moveTree={activeTab.moveTree}
                                currentNode={currentNode}
                                mainLineNodes={activeMainLineNodes}
                                coachAi={settings.coachAi}
                                reportEngineId={settings.reportSettings.engineId}
                                compact
                                fontSize={settings.coachFontSize || 14}
                                showCoachArrows={settings.showCoachArrows !== false}
                                onChangeFontSize={(sz) => void updateSettings({ coachFontSize: sz })}
                                onToggleCoachArrows={(enabled) => void updateSettings({ showCoachArrows: enabled })}
                                onUpdateCoachVisuals={handleUpdateCoachVisuals}
                                onTryBestMove={handleTryCoachBestMove}
                                onOpenAiSettings={() => setShowCoachAiModal(true)}
                                onDisableCoach={() => void updateSettings({ showMoveCoach: false })}
                              />
                            )}
                          <NotationPanel
                            root={activeTab.moveTree}
                            currentNode={currentNode}
                            headers={activeTab.headers}
                            databases={databases}
                            activeDatabaseId={
                              activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || ""
                            }
                            activeGameId={activeTab.gameId}
                            dirty={activeTab.dirty}
                            canUndo={activeTab.undoStack.length > 0}
                            canRedo={activeTab.redoStack.length > 0}
                            evaluatingLiveMove={evaluatingLiveMove}
                            openCommentRequest={openCommentRequest}
                            onConsumeCommentRequest={() => setOpenCommentRequest(null)}
                            onUndo={handleUndo}
                            onRedo={handleRedo}
                            onSelectNode={(id) => {
                              const target = findNodeById(activeTabRef.current.moveTree, id);
                              if (target && id !== activeTabRef.current.currentNodeId) {
                                playMoveSound(target.san || "move", settings.enableSounds);
                              }
                              updateActiveTab((t) => ({
                                ...t,
                                currentNodeId: id,
                                draftArrows: [],
                                draftCircles: [],
                              }));
                            }}
                            onPromoteVariation={(id) =>
                              updateActiveTab((t) => ({
                                ...t,
                                undoStack: pushUndoSnapshot(t),
                                redoStack: [],
                                moveTree: promoteVariationInTree(t.moveTree, id),
                                dirty: true,
                              }))
                            }
                            onDeleteNode={(id) => {
                              const { tree, fallbackId } = deleteNodeFromTree(activeTab.moveTree, id);
                              updateActiveTab((t) => ({
                                ...t,
                                undoStack: pushUndoSnapshot(t),
                                redoStack: [],
                                moveTree: tree,
                                currentNodeId: fallbackId,
                                dirty: true,
                              }));
                            }}
                            onDeleteVariation={(id) => {
                              const { tree, fallbackId } = deleteVariationBranchFromTree(
                                activeTab.moveTree,
                                id
                              );
                              updateActiveTab((t) => ({
                                ...t,
                                undoStack: pushUndoSnapshot(t),
                                redoStack: [],
                                moveTree: tree,
                                currentNodeId: fallbackId,
                                dirty: true,
                              }));
                            }}
                            onClearNodeAnnotations={(id) =>
                              mutateNodeById(id, (n) => {
                                n.comment = "";
                                n.nags = [];
                                n.classification = undefined;
                                n.arrows = [];
                                n.circles = [];
                              })
                            }
                            onToggleNag={(code, targetId) =>
                              mutateNodeById(targetId || currentNode.id, (n) => {
                                n.nags = n.nags.includes(code)
                                  ? n.nags.filter((c) => c !== code)
                                  : [...n.nags, code];
                              })
                            }
                            onSetClassification={(c: Classification | undefined) =>
                              mutateCurrentNode((n) => {
                                n.classification = c;
                              })
                            }
                            onUpdateComment={(text, targetId, recordUndo) =>
                              mutateNodeById(
                                targetId || currentNode.id,
                                (n) => {
                                  n.comment = text;
                                },
                                Boolean(recordUndo)
                              )
                            }
                            onUpdateHeaders={(patch) =>
                              updateActiveTab((t) => ({
                                ...t,
                                headers: { ...t.headers, ...patch },
                                dirty: true,
                              }))
                            }
                            onSaveGame={(dbId, asNew) => void handleSaveGame(dbId, asNew)}
                            onNotify={notify}
                            fontSize={settings.notationFontSize || 13}
                            onChangeFontSize={(sz) => void updateSettings({ notationFontSize: sz })}
                            onDragHandleStart={!isZenPlayContext ? startBlockDrag("notation") : undefined}
                            onDragHandleEnd={endBlockDrag}
                            onSwapAnalysisOrder={!isZenPlayContext ? swapAnalysisOrder : undefined}
                          />
                        </div>
                      );

                      return isNotationTop ? (
                        <>
                          {notationNode}
                          {tablebaseNode}
                          {engineNode}
                        </>
                      ) : (
                        <>
                          {engineNode}
                          {tablebaseNode}
                          {notationNode}
                        </>
                      );
                    })()}
                  </>
                )}

                {effectiveRightTab === "explorer" && (
                  <>
                    {settings.showTablebase && !activeTab.setupMode && (
                      <TablebaseCard fen={activeBoardFen} onPlayUciMove={playUciMove} />
                    )}
                    <OpeningExplorerPanel
                      fen={activeBoardFen}
                      pathFens={getPathToNode(activeTab.moveTree, currentNode.id).map((n) => n.fen)}
                      databases={databases}
                      activeDatabaseId={activeDatabaseId}
                      lichessToken={settings.lichessToken}
                      onSaveLichessToken={async (token) => {
                        await updateSettings({ lichessToken: token });
                      }}
                      onSelectDatabase={(dbId) => {
                        setActiveDatabaseId(dbId);
                        setFilter((f) => ({ ...f, databaseId: dbId, page: 1 }));
                      }}
                      onPlaySanMove={playSanMove}
                      onOpenGame={(id) => {
                        void openGameInTab(id);
                        setRightTab("notation");
                      }}
                      onFilterInDatabase={() => {
                        setFilter((f) => ({
                          ...f,
                          databaseId: activeDatabaseId,
                          boardFilterMode: "exact",
                          page: 1,
                        }));
                        setRightTab("database");
                      }}
                      onNotify={notify}
                    />
                  </>
                )}

                {effectiveRightTab === "report" && (
                  <GameReportPanel
                    report={activeTab.report}
                    moveTree={activeTab.moveTree}
                    headers={activeTab.headers}
                    currentNode={currentNode}
                    mainLineNodes={activeMainLineNodes}
                    boardThemeId={settings.boardThemeId}
                    pieceSetId={settings.pieceSetId}
                    flipped={activeTab.flipped}
                    engines={installedEngines}
                    reportSettings={settings.reportSettings}
                    showMoveCoach={settings.showMoveCoach !== false}
                    showCoachArrows={settings.showCoachArrows !== false}
                    coachAi={settings.coachAi}
                    coachFontSize={settings.coachFontSize || 14}
                    analyzing={analyzingReport}
                    progress={reportProgress}
                    onRunReport={() => void handleRunGameReport()}
                    onCancelReport={handleCancelReport}
                    onUpdateReportSettings={updateReportSettings}
                    onToggleMoveCoach={(enabled) => void updateSettings({ showMoveCoach: enabled })}
                    onToggleCoachArrows={(enabled) => void updateSettings({ showCoachArrows: enabled })}
                    onUpdateCoachVisuals={handleUpdateCoachVisuals}
                    onChangeCoachFontSize={(sz) => void updateSettings({ coachFontSize: sz })}
                    onOpenCoachAiSettings={() => setShowCoachAiModal(true)}
                    onTryBestMove={handleTryCoachBestMove}
                    onJumpToPly={jumpToPly}
                    onSaveReportToGame={() =>
                      void handleSaveGame(activeTab.databaseId || activeDatabaseId, false, activeTab.report)
                    }
                  />
                )}

                {effectiveRightTab === "database" && (
                  <DatabasePanel
                    databases={databases}
                    activeDatabaseId={activeDatabaseId}
                    activeGameId={activeTab.gameId}
                    currentBoardFen={activeBoardFen}
                    filter={filter}
                    gamesData={gamesData}
                    loading={loadingGames}
                    onSelectDatabase={(dbId) => {
                      setActiveDatabaseId(dbId);
                      setFilter((f) => ({ ...f, databaseId: dbId, page: 1 }));
                    }}
                    onRefreshDatabases={async () => {
                      await refreshDatabases();
                    }}
                    onUpdateFilter={(patch) => setFilter((f) => ({ ...f, ...patch }))}
                    onResetFilter={() =>
                      setFilter({ ...DEFAULT_FILTER, databaseId: activeDatabaseId })
                    }
                    onOpenGame={(id) => {
                      void openGameInTab(id);
                      setRightTab("notation");
                    }}
                    onOpenGameInNewTab={(id) => {
                      void openGameInTab(id, false);
                      setRightTab("notation");
                    }}
                    onRunReportForGame={(id) => {
                      setPendingReportGameId(id);
                      void openGameInTab(id, false);
                      setRightTab("report");
                    }}
                    onDeleteGame={async (id) => {
                      await handleDeleteGamesBatch([id]);
                    }}
                    onDeleteGamesBatch={handleDeleteGamesBatch}
                    canUndoDelete={deletedGamesUndoStack.length > 0}
                    lastDeletedCount={
                      deletedGamesUndoStack.length > 0
                        ? deletedGamesUndoStack[deletedGamesUndoStack.length - 1].length
                        : 0
                    }
                    onUndoDeleteGames={handleUndoDeleteGames}
                    onCopyGameToDb={async (id, targetDb) => {
                      await api.copyGame(id, targetDb);
                      await refreshDatabases();
                      notify("Partida copiada para a base de destino!");
                    }}
                    onOpenImportModal={() => setShowImportModal(true)}
                    onOpenPublicCatalog={() => setShowPublicCatalogModal(true)}
                    onOpenDbManager={() => setShowDbManagerModal(true)}
                    onNotify={notify}
                  />
                )}

                {effectiveRightTab === "players" && (
                  <PlayersPanel
                    activeDatabaseId={activeDatabaseId}
                    activeDatabaseLabel={activeDbObj ? activeDbObj.name : tr("Todas as Bases", "All Databases")}
                    onSelectPlayer={(name) => {
                      setFilter({
                        ...DEFAULT_FILTER,
                        databaseId: activeDatabaseId,
                        player: name,
                      });
                      setRightTab("database");
                    }}
                    onApplyDossierFilter={(patch, label) => {
                      setFilter({
                        ...DEFAULT_FILTER,
                        databaseId: activeDatabaseId,
                        ...patch,
                        page: 1,
                      });
                      setRightTab("database");
                      if (label) notify(`Filtro aplicado: ${label}`);
                    }}
                    onOpenGame={(id) => {
                      void openGameInTab(id);
                      setRightTab("notation");
                    }}
                    onPlayersNormalized={(oldNames, res) => {
                      const oldSet = new Set(oldNames);
                      setGameTabs((prev) =>
                        prev.map((tab) => {
                          let changed = false;
                          const nextHeaders = { ...tab.headers };
                          if (oldSet.has(nextHeaders.White) || nextHeaders.White === res.newName) {
                            if (oldSet.has(nextHeaders.White)) {
                              nextHeaders.White = res.newName;
                              changed = true;
                            }
                            if (res.newTitle !== undefined) {
                              nextHeaders.WhiteTitle = res.newTitle || undefined;
                              changed = true;
                            }
                          }
                          if (oldSet.has(nextHeaders.Black) || nextHeaders.Black === res.newName) {
                            if (oldSet.has(nextHeaders.Black)) {
                              nextHeaders.Black = res.newName;
                              changed = true;
                            }
                            if (res.newTitle !== undefined) {
                              nextHeaders.BlackTitle = res.newTitle || undefined;
                              changed = true;
                            }
                          }
                          return changed ? { ...tab, headers: nextHeaders } : tab;
                        })
                      );
                      void fetchFilteredGames(filter, activeBoardFen);
                    }}
                    onNotify={notify}
                  />
                )}

                {effectiveRightTab === "studies" && (
                  <StudiesPanel
                    activeStudyChapterId={activeStudyChapterId}
                    onOpenChapter={(study, chapter, switchToNotation = true) =>
                      openStudyChapter(study, chapter, switchToNotation)
                    }
                    onStudyUpdated={(updatedStudy) => {
                      setActiveStudySession((prev) =>
                        prev && prev.study.id === updatedStudy.id
                          ? { ...prev, study: updatedStudy }
                          : prev
                      );
                    }}
                    onNotify={notify}
                  />
                )}

                {effectiveRightTab === "trainer" && (
                  <OpeningTrainerPanel
                    courses={repertoires}
                    loadingCourses={loadingRepertoires}
                    activeSession={trainerSession}
                    activeTabHasMoves={activeTab.moveTree.children.length > 0}
                    activeTabLabel={getTabLabel(activeTab, isEn)}
                    onRefreshCourses={refreshRepertoires}
                    onStartCourse={handleStartCourse}
                    onStartQuickCurrentTab={handleStartQuickCurrentTab}
                    onCreateFromCurrentTab={handleCreateCourseFromCurrentTab}
                    onOpenCourseInEditor={handleOpenCourseInEditor}
                    onHint={handleHintTrainer}
                    onSkip={handleSkipTrainer}
                    onJumpToWeakPosition={handleJumpToWeakPosition}
                    onRestartSession={handleRestartTrainer}
                    onEndSession={handleEndTrainer}
                    onNotify={notify}
                  />
                )}
              </div>
              </div>

              {/* Bottom Dock inside Right Studio Panel (see Main Panel + Controls simultaneously!) */}
              {controlsDockedRight ? (
                <div className="right-studio-dock-bottom">{boardControlsPanelNode}</div>
              ) : draggingControls ? (
                <div className="right-studio-dock-bottom">
                  <div
                    className={`dock-drop-zone ${dropTarget === "right-bottom" ? "active-over" : ""}`}
                  >
                    <PanelRight size={15} /> {tr("Solte aqui para encaixar abaixo do painel lateral direito", "Drop here to dock below the right side panel")}
                  </div>
                </div>
              ) : null}
            </section>
          </>
        )}
      </main>

      {/* Modals */}
      {showDbManagerModal && (
        <DatabaseManagerModal
          databases={databases}
          activeDatabaseId={activeDatabaseId}
          onSelectDatabase={(id) => {
            setActiveDatabaseId(id);
            setFilter((f) => ({ ...f, databaseId: id, page: 1 }));
          }}
          onRefresh={async () => {
            await refreshDatabases();
            await fetchFilteredGames(filter, activeBoardFen);
          }}
          onClose={() => setShowDbManagerModal(false)}
          onNotify={notify}
        />
      )}

      {showPublicCatalogModal && (
        <PublicDatabasesModal
          databases={databases}
          activeDatabaseId={activeDatabaseId}
          onClose={() => setShowPublicCatalogModal(false)}
          onRefreshDatabases={async () => {
            await refreshDatabases();
          }}
          onSelectDatabase={(dbId) => {
            setActiveDatabaseId(dbId);
            const nextFilter = { ...filter, databaseId: dbId, page: 1 };
            setFilter(nextFilter);
            void fetchFilteredGames(nextFilter, activeBoardFen);
            setRightTab("database");
          }}
          onOpenImportModal={() => setShowImportModal(true)}
          onNotify={notify}
        />
      )}

      {showImportModal && (
        <ImportExportModal
          databases={databases}
          activeDatabaseId={activeDatabaseId}
          currentFilter={{
            ...filter,
            databaseId: activeDatabaseId,
            boardFen: filter.boardFilterMode && filter.boardFilterMode !== "none" ? activeBoardFen : undefined,
          }}
          importProgress={importProgress}
          onClearImportProgress={() => setImportProgress(null)}
          onClose={() => setShowImportModal(false)}
          onImported={async (dbId, openGameId) => {
            await refreshDatabases();
            setActiveDatabaseId(dbId);
            const nextFilter = { ...filter, databaseId: dbId, page: 1 };
            setFilter(nextFilter);
            await fetchFilteredGames(nextFilter, activeBoardFen);
            if (openGameId) {
              await openGameInTab(openGameId);
              setRightTab("notation");
            } else {
              setRightTab("database");
            }
          }}
          onNotify={notify}
        />
      )}

      {showOnlineModal && (
        <OnlineImportModal
          databases={databases}
          activeDatabaseId={activeDatabaseId}
          onClose={() => setShowOnlineModal(false)}
          onImported={async (dbId) => {
            await refreshDatabases();
            setActiveDatabaseId(dbId);
            const nextFilter = { ...filter, databaseId: dbId, page: 1 };
            setFilter(nextFilter);
            await fetchFilteredGames(nextFilter, activeBoardFen);
            setRightTab("database");
          }}
          onNotify={notify}
        />
      )}

      {showEngineModal && (
        <EngineManagerModal
          installed={installedEngines}
          catalog={engineCatalog}
          cpuCores={cpuCores}
          settings={settings}
          downloadStatus={downloadStatus}
          onClose={() => setShowEngineModal(false)}
          onRefreshEngines={refreshEngines}
          onUpdateSettings={updateSettings}
          onNotify={notify}
        />
      )}

      {showDesignModal && (
        <DesignSettingsModal
          settings={settings}
          onUpdate={updateSettings}
          onClose={() => setShowDesignModal(false)}
        />
      )}

      {showCoachAiModal && (
        <CoachAiSettingsModal
          coachAi={settings.coachAi || { provider: "offline", model: "gemini-3.5-flash-lite", baseUrl: "http://127.0.0.1:11434", autoExplain: false, personaId: "tal" }}
          onSave={(nextCoachAi) => {
            void updateSettings({ coachAi: nextCoachAi, showMoveCoach: true });
            const chosen = getCoachPersona(nextCoachAi.personaId);
            notify(
              nextCoachAi.provider === "offline"
                ? tr(`${chosen.name} configurado no Modo Offline V2.`, `${chosen.name} set to Offline V2 Mode.`)
                : tr(
                    `${chosen.name} Híbrido salvo (${nextCoachAi.provider} · ${nextCoachAi.model})!`,
                    `Hybrid ${chosen.name} saved (${nextCoachAi.provider} · ${nextCoachAi.model})!`
                  )
            );
          }}
          onOpenExternal={handleOpenExternalUrl}
          onClose={() => setShowCoachAiModal(false)}
        />
      )}

      {showHelpModal && (
        <AboutHelpModal
          currentVersion={appVersion}
          updateInfo={updateInfo}
          checkingUpdate={checkingUpdate}
          updateError={updateError}
          updateProgress={updateProgress}
          downloadingUpdate={downloadingUpdate}
          onCheckUpdates={() => void handleCheckUpdates(false)}
          onDownloadAndInstall={() => void handleDownloadAndInstallUpdate()}
          onCancelDownload={handleCancelUpdateDownload}
          onOpenExternal={handleOpenExternalUrl}
          onOpenShortcuts={() => setShowShortcutsModal(true)}
          onClose={() => setShowHelpModal(false)}
        />
      )}

      {showShortcutsModal && (
        <ShortcutsModal
          shortcuts={settings.shortcuts}
          enableBoardWheelNavigation={settings.enableBoardWheelNavigation !== false}
          onToggleBoardWheelNavigation={(enabled) =>
            void updateSettings({ enableBoardWheelNavigation: enabled })
          }
          onSave={(nextShortcuts) => {
            updateSettings({ shortcuts: nextShortcuts });
            notify("Atalhos de teclado salvos!");
          }}
          onClose={() => setShowShortcutsModal(false)}
        />
      )}

      {activeVariationNode &&
        activeVariationNode.children.length > 1 &&
        createPortal(
          <div
            className="variation-picker-card"
            role="dialog"
            aria-label={tr("Escolher continuação", "Choose continuation")}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <strong style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5, color: "#a78bfa" }}>
                <GitBranch size={13} /> {tr("Escolher continuação", "Choose continuation")}
              </strong>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 10, color: "var(--text-muted)" }}>↑↓ Enter/→ · 1–9 · Esc</span>
                <button
                  type="button"
                  className="btn btn-icon btn-ghost"
                  style={{ width: 22, height: 22, padding: 2 }}
                  onClick={() => setVariationChoiceNodeId(null)}
                  title={tr("Fechar (Esc)", "Close (Esc)")}
                >
                  <X size={12} />
                </button>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {activeVariationNode.children.map((ch, idx) => {
                const cMeta = ch.classification ? CLASSIFICATION_META[ch.classification] : null;
                const prefix = getVariationMovePrefix(activeVariationNode.fen);
                const preview = buildVariationPreview(ch, 4);
                const selected = idx === variationPickerIdx;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    className={`variation-picker-item ${selected ? "selected" : ""}`}
                    onMouseEnter={() => setVariationPickerIdx(idx)}
                    onClick={() => handleChooseVariation(ch.id)}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: "1px 5px",
                          borderRadius: 4,
                          background: idx === 0 ? "rgba(34, 197, 94, 0.2)" : "rgba(139, 109, 247, 0.2)",
                          color: idx === 0 ? "#4ade80" : "#c4b5fd",
                          flexShrink: 0,
                        }}
                      >
                        {idx + 1}
                      </span>
                      <span className="mono" style={{ fontWeight: 700, fontSize: 12.5, flexShrink: 0 }}>
                        {prefix} {ch.san}
                      </span>
                      {cMeta && <img src={cMeta.icon} alt="" style={{ width: 13, height: 13, flexShrink: 0 }} />}
                      {preview && (
                        <span
                          className="mono"
                          style={{
                            fontSize: 11,
                            color: "var(--text-muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {preview}
                        </span>
                      )}
                    </div>
                    <span
                      style={{
                        fontSize: 10.5,
                        color: idx === 0 ? "#4ade80" : "var(--text-muted)",
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      {idx === 0 ? tr("Principal", "Mainline") : `${tr("Variante", "Variation")} ${idx}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
    </I18nProvider>
  );
};
