import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  Bot,
  CheckCircle2,
  Compass,
  CornerDownRight,
  EyeOff,
  Loader2,
  MessageCircle,
  MoveUpRight,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  CLASSIFICATION_META,
  CoachAiSettings,
  CoachBoardVisuals,
  CoachChatMessage,
  CoachPositionDossier,
  DEFAULT_COACH_AI_SETTINGS,
  EngineLine,
  Evaluation,
  GameReport,
  GameReportMoveSummary,
  MoveCoachExplanation,
  MoveCoachMood,
  MoveNode,
  buildCoachDossier,
  explainCandidateMoveOffline,
  explainGameReportOverview,
  explainReportMove,
  extractMentionedMoveFromQuestion,
  findNodeById,
  getCoachPersona,
  localizeOpeningName,
  simulatePvMovie,
  stringifyEvaluation,
} from "@basychess/shared";
import { api } from "../../services/api";
import { coachProbeEngine } from "../../services/wasmEngine";
import { useI18n } from "../../i18n";

interface MoveCoachCardProps {
  report: GameReport;
  moveTree: MoveNode;
  currentNode: MoveNode;
  mainLineNodes: MoveNode[];
  coachAi?: CoachAiSettings;
  reportEngineId?: string;
  compact?: boolean;
  fontSize?: number;
  showCoachArrows?: boolean;
  onChangeFontSize?: (size: number) => void;
  onToggleCoachArrows?: (enabled: boolean) => void;
  onUpdateCoachVisuals?: (visuals: CoachBoardVisuals) => void;
  onTryBestMove?: (parentNodeId: string, bestUci: string) => void;
  onOpenAiSettings?: () => void;
  onDisableCoach?: () => void;
}

const MOOD_COLORS: Record<MoveCoachMood, { ring: string; accent: string; bg: string }> = {
  brilliant: {
    ring: "#26c2a3",
    accent: "#2dd4bf",
    bg: "rgba(38, 194, 163, 0.10)",
  },
  great: {
    ring: "#5b8bb4",
    accent: "#60a5fa",
    bg: "rgba(91, 139, 180, 0.11)",
  },
  positive: {
    ring: "#22c55e",
    accent: "#4ade80",
    bg: "rgba(34, 197, 94, 0.09)",
  },
  neutral: {
    ring: "#64748b",
    accent: "#94a3b8",
    bg: "rgba(148, 163, 184, 0.08)",
  },
  warning: {
    ring: "#eab308",
    accent: "#facc15",
    bg: "rgba(234, 179, 8, 0.10)",
  },
  danger: {
    ring: "#ef4444",
    accent: "#f87171",
    bg: "rgba(239, 68, 68, 0.11)",
  },
};

const PROVIDER_SHORT_LABELS: Record<string, string> = {
  offline: "Offline V2",
  gemini: "Gemini",
  openai: "ChatGPT",
  anthropic: "Claude",
  groq: "Groq",
  deepseek: "DeepSeek",
  ollama: "Ollama Local",
  lmstudio: "LM Studio",
  custom: "Custom IA",
};

// Module-level caches so navigating back and forth never wastes API calls or Stockfish probes
interface CachedAiExplain {
  text: string;
  visuals: CoachBoardVisuals;
  toolsUsed: string[];
  factCorrected: boolean;
}
const aiExplanationCache = new Map<string, CachedAiExplain>();
const fenProbeCache = new Map<string, EngineLine[]>();
const fenProbeInFlight = new Map<string, Promise<EngineLine[]>>();

/**
 * Safe, lightweight React Markdown renderer for Coach Tal AI responses.
 * Renders **bold**, *italic*, `inline code / moves`, headings, bullet lists, and paragraphs cleanly.
 */
function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: `code`, **bold**, __bold__, or *italic*
  const tokenRegex = /(`[^`]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={`m-${keyIdx++}`} className="coach-inline-code mono">
          {token.slice(1, -1)}
        </code>
      );
    } else if ((token.startsWith("**") && token.endsWith("**")) || (token.startsWith("__") && token.endsWith("__"))) {
      nodes.push(
        <strong key={`m-${keyIdx++}`} className="coach-md-strong">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(<em key={`m-${keyIdx++}`}>{token.slice(1, -1)}</em>);
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

const CoachFormattedText: React.FC<{ text: string }> = ({ text }) => {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);

  return (
    <div className="coach-md-root">
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        const isBulletList = lines.length > 0 && lines.every((l) => /^([-*•]|\d+\.)\s+/.test(l));

        if (isBulletList) {
          return (
            <ul key={bIdx} className="coach-md-list">
              {lines.map((l, lIdx) => (
                <li key={lIdx}>{renderInlineMarkdown(l.replace(/^([-*•]|\d+\.)\s+/, ""))}</li>
              ))}
            </ul>
          );
        }

        return (
          <p key={bIdx} className="coach-md-p">
            {lines.map((line, lIdx) => {
              const headingClean = line.replace(/^#{1,4}\s+/, "");
              const isHeading = headingClean !== line;
              return (
                <React.Fragment key={lIdx}>
                  {lIdx > 0 && <br />}
                  {isHeading ? (
                    <strong className="coach-md-strong">{renderInlineMarkdown(headingClean)}</strong>
                  ) : (
                    renderInlineMarkdown(line)
                  )}
                </React.Fragment>
              );
            })}
          </p>
        );
      })}
    </div>
  );
};

async function quickProbePosition(fen: string, engineId?: string): Promise<EngineLine[]> {
  const cached = fenProbeCache.get(fen);
  if (cached) return cached;

  const existingPromise = fenProbeInFlight.get(fen);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    // 1. Try native UCI engine via server if available (~350-450ms, 3500+ Elo)
    try {
      const serverRes = await api.coachProbeFen(fen, engineId, 420, 2);
      if (serverRes.available && serverRes.lines.length > 0) {
        fenProbeCache.set(fen, serverRes.lines);
        return serverRes.lines;
      }
    } catch {}

    // 2. Fallback to dedicated built-in Stockfish 17 Lite WASM worker (never interrupts live analysis)
    try {
      const batch = await coachProbeEngine.evaluateBatch(
        [fen],
        {
          mode: "movetime",
          movetimeMs: 420,
          depth: 14,
          multiPv: 2,
        },
        () => {}
      );
      const lines = batch[0] || [];
      if (lines.length > 0) fenProbeCache.set(fen, lines);
      return lines;
    } catch {
      return [];
    }
  })().finally(() => {
    fenProbeInFlight.delete(fen);
  });

  fenProbeInFlight.set(fen, task);
  return task;
}

export const MoveCoachCard: React.FC<MoveCoachCardProps> = ({
  report,
  moveTree,
  currentNode,
  mainLineNodes,
  coachAi,
  reportEngineId,
  compact = false,
  fontSize = 14,
  showCoachArrows = true,
  onChangeFontSize,
  onToggleCoachArrows,
  onUpdateCoachVisuals,
  onTryBestMove,
  onOpenAiSettings,
  onDisableCoach,
}) => {
  const { lang, isEn, tr } = useI18n();
  const aiConfig: CoachAiSettings = useMemo(
    () => ({ ...DEFAULT_COACH_AI_SETTINGS, ...(coachAi || {}) }),
    [coachAi]
  );
  const persona = useMemo(() => getCoachPersona(aiConfig.personaId), [aiConfig.personaId]);
  const coachShortName = isEn ? persona.shortNameEn : persona.shortNamePt;
  const isAiEnabled = aiConfig.provider !== "offline";

  // Live Stockfish probe result for exploratory variation moves (moves played on the board off the main report line)
  const [variationProbe, setVariationProbe] = useState<{
    nodeId: string;
    loading: boolean;
    evalBefore?: Evaluation;
    evalAfter?: Evaluation;
    bestMoveSan?: string;
    bestLineSan?: string[];
    replyLineSan?: string[];
  } | null>(null);

  // Hybrid AI deep explanation state (with verified board visuals & tool audit)
  const [aiExplainResult, setAiExplainResult] = useState<CachedAiExplain | null>(null);
  const [aiExplainLoading, setAiExplainLoading] = useState(false);
  const [aiExplainError, setAiExplainError] = useState<string | null>(null);
  const [chatVisualsOverride, setChatVisualsOverride] = useState<CoachBoardVisuals | null>(null);
  const aiExplainText = aiExplainResult?.text || null;

  // Dynamic interactive chat state
  const [chatOpen, setChatOpen] = useState(false);
  const [liveBoardCoach, setLiveBoardCoach] = useState(true);
  const [chatMessages, setChatMessages] = useState<CoachChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const lastAutoCommentedVarRef = useRef<string | null>(null);
  const inFlightExplainKeyRef = useRef<string | null>(null);
  const activeExplainKeyRef = useRef<string>("");
  const dossierCacheRef = useRef<{ key: string; value: CoachPositionDossier } | null>(null);

  // Resolve whether currentNode is: (a) ply 0 overview, (b) main-line report move, or (c) user-played variation move
  const nodeRelation = useMemo(() => {
    const mainIdx = mainLineNodes.findIndex((n) => n.id === currentNode.id);
    if (mainIdx === 0) {
      return { kind: "overview" as const };
    }
    if (mainIdx > 0) {
      const rawMoveInfo = report.moves.find((m) => m.ply === currentNode.ply);
      const parentNode = mainLineNodes[mainIdx - 1];
      if (rawMoveInfo && parentNode) {
        return { kind: "report-move" as const, rawMoveInfo, parentNode };
      }
    }
    // User played an exploratory variation move inside a game that has a Report!
    if (currentNode.parentId && currentNode.san) {
      const parentNode = findNodeById(moveTree, currentNode.parentId);
      if (parentNode) {
        const parentMainMove = report.moves.find((m) => m.ply === parentNode.ply);
        const siblingMainMove = report.moves.find((m) => m.ply === currentNode.ply);
        return {
          kind: "variation-move" as const,
          parentNode,
          parentMainMove,
          siblingMainMove,
        };
      }
    }
    return null;
  }, [report, moveTree, currentNode, mainLineNodes]);

  const nodeRelationRef = useRef(nodeRelation);
  nodeRelationRef.current = nodeRelation;

  const nodeRelationKind = nodeRelation?.kind || "none";
  const variationParentFen =
    nodeRelation && nodeRelation.kind === "variation-move" ? nodeRelation.parentNode.fen : "";

  // Automatically probe exploratory variation moves with Stockfish so Coach evaluates them live!
  // Depends strictly on primitive position keys so editing comments / re-renders never loop or re-trigger Stockfish.
  useEffect(() => {
    if (nodeRelationKind !== "variation-move" || !variationParentFen) {
      setVariationProbe((prev) => (prev === null ? prev : null));
      return;
    }

    const rel = nodeRelationRef.current;
    if (!rel || rel.kind !== "variation-move") return;

    let cancelled = false;
    const nodeId = currentNode.id;
    const parentFen = variationParentFen;
    const afterFen = currentNode.fen;

    setVariationProbe((prev) =>
      prev && prev.nodeId === nodeId && prev.loading ? prev : { nodeId, loading: true }
    );

    (async () => {
      // Reuse report eval for parent if parent was on main line, otherwise probe parent too
      let evalBefore: Evaluation | undefined =
        rel.siblingMainMove?.evalBefore ||
        rel.parentMainMove?.evalAfter ||
        rel.parentNode.engineLines?.[0]?.evaluation;
      let bestMoveSan: string | undefined =
        rel.siblingMainMove?.bestMoveSan ||
        rel.parentNode.engineLines?.[0]?.moves?.[0]?.san;
      let bestLineSan: string[] | undefined =
        rel.siblingMainMove?.bestLineSan ||
        rel.parentNode.engineLines?.[0]?.moves?.slice(0, 6).map((m) => m.san);

      if (!evalBefore || !bestMoveSan) {
        const parentLines = await quickProbePosition(parentFen, reportEngineId);
        if (cancelled) return;
        const pTop = parentLines[0];
        if (pTop) {
          evalBefore = pTop.evaluation;
          bestMoveSan = pTop.moves?.[0]?.san;
          bestLineSan = pTop.moves?.slice(0, 6).map((m) => m.san);
        }
      }

      const afterLines = await quickProbePosition(afterFen, reportEngineId);
      if (cancelled) return;
      const cTop = afterLines[0];

      setVariationProbe({
        nodeId,
        loading: false,
        evalBefore,
        evalAfter: cTop?.evaluation,
        bestMoveSan,
        bestLineSan,
        replyLineSan: cTop?.moves?.slice(0, 6).map((m) => m.san),
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [nodeRelationKind, currentNode.id, currentNode.fen, variationParentFen, reportEngineId]);

  // Compute lightweight Offline V2 explanation on move change (buildCoachDossier with X-Ray/PV movies is computed LAZILY on demand for AI/chat!)
  const context = useMemo(() => {
    if (!nodeRelation) return null;

    if (nodeRelation.kind === "overview") {
      return {
        kind: "overview" as const,
        explanation: explainGameReportOverview(report, lang),
      };
    }

    if (nodeRelation.kind === "report-move") {
      const { rawMoveInfo, parentNode } = nodeRelation;
      const enrichedMoveInfo: GameReportMoveSummary = { ...rawMoveInfo };
      if (!enrichedMoveInfo.bestLineSan && parentNode.engineLines?.length) {
        const pTop = parentNode.engineLines.find((l) => l.id === 1) || parentNode.engineLines[0];
        if (pTop?.moves?.length) {
          enrichedMoveInfo.bestLineSan = pTop.moves.slice(0, 6).map((m) => m.san).filter(Boolean);
          enrichedMoveInfo.bestLineUci = pTop.moves.slice(0, 6).map((m) => m.uci).filter(Boolean);
        }
        const pSecond = parentNode.engineLines.find((l) => l.id === 2);
        if (pSecond && !enrichedMoveInfo.secondBestEval) {
          enrichedMoveInfo.secondBestEval = pSecond.evaluation;
        }
      }
      if (!enrichedMoveInfo.replyLineSan && currentNode.engineLines?.length) {
        const cTop = currentNode.engineLines.find((l) => l.id === 1) || currentNode.engineLines[0];
        if (cTop?.moves?.length) {
          enrichedMoveInfo.replyLineSan = cTop.moves.slice(0, 6).map((m) => m.san).filter(Boolean);
          enrichedMoveInfo.replyLineUci = cTop.moves.slice(0, 6).map((m) => m.uci).filter(Boolean);
        }
      }

      const openingDisplayName = enrichedMoveInfo.opening
        ? localizeOpeningName(enrichedMoveInfo.opening, lang)
        : undefined;

      const dossierInput = {
        moveInfo: enrichedMoveInfo,
        fenBefore: parentNode.fen,
        fenAfter: currentNode.fen,
        lang,
        openingDisplayName,
      };
      const explanation = explainReportMove(dossierInput);

      return {
        kind: "move" as const,
        isVariation: false,
        probing: false,
        fenBefore: parentNode.fen,
        fenAfter: currentNode.fen,
        playedSan: enrichedMoveInfo.san,
        evalAfterText: enrichedMoveInfo.evalAfter ? stringifyEvaluation(enrichedMoveInfo.evalAfter) : "",
        moveInfo: enrichedMoveInfo,
        parentNode,
        parentNodeId: parentNode.id,
        explanation,
        dossierInput,
      };
    }

    // Variation move played dynamically by user on the board
    const { parentNode } = nodeRelation;
    const probeReady = variationProbe && variationProbe.nodeId === currentNode.id && !variationProbe.loading;
    const moverColor = currentNode.color || (currentNode.ply % 2 === 1 ? "w" : "b");

    const explanation: MoveCoachExplanation = probeReady
      ? explainCandidateMoveOffline({
          fenBefore: parentNode.fen,
          candidateSan: currentNode.san || "",
          ply: currentNode.ply,
          evalBefore: variationProbe.evalBefore,
          evalAfterCandidate: variationProbe.evalAfter,
          replyLineSan: variationProbe.replyLineSan,
          bestMoveSan: variationProbe.bestMoveSan,
          bestLineSan: variationProbe.bestLineSan,
          lang,
        })
      : {
          headline: tr(`Calculando ${currentNode.san} no Stockfish...`, `Evaluating ${currentNode.san} with Stockfish...`),
          summary: tr(
            "Verificando a avaliação real e a melhor resposta adversária para o lance que você testou no tabuleiro.",
            "Checking the real evaluation and best opponent reply for the move you just tried on the board."
          ),
          tags: [tr("Variante", "Variation")],
          mood: "neutral",
        };

    const syntheticMoveInfo: GameReportMoveSummary = {
      ply: currentNode.ply,
      san: currentNode.san || "",
      color: moverColor,
      evalBefore: probeReady ? variationProbe.evalBefore : undefined,
      evalAfter: probeReady ? variationProbe.evalAfter : undefined,
      bestMoveSan: probeReady ? variationProbe.bestMoveSan : undefined,
      bestLineSan: probeReady ? variationProbe.bestLineSan : undefined,
      replyLineSan: probeReady ? variationProbe.replyLineSan : undefined,
    };

    const dossierInput = {
      moveInfo: syntheticMoveInfo,
      fenBefore: parentNode.fen,
      fenAfter: currentNode.fen,
      lang,
    };

    return {
      kind: "move" as const,
      isVariation: true,
      probing: !probeReady,
      fenBefore: parentNode.fen,
      fenAfter: currentNode.fen,
      playedSan: syntheticMoveInfo.san,
      evalAfterText: syntheticMoveInfo.evalAfter ? stringifyEvaluation(syntheticMoveInfo.evalAfter) : "",
      moveInfo: syntheticMoveInfo,
      parentNode,
      parentNodeId: parentNode.id,
      explanation,
      dossierInput,
    };
  }, [nodeRelation, report, currentNode, variationProbe, lang, tr]);

  const contextRef = useRef(context);
  contextRef.current = context;

  // Lazy-build & cache the heavy factual dossier (Board X-Ray + PV Movies) ONLY when AI or Chat actually needs it!
  const getMoveDossier = useCallback((): CoachPositionDossier | null => {
    const ctx = contextRef.current;
    if (!ctx || ctx.kind !== "move") return null;
    const key = `${ctx.fenBefore}|${ctx.fenAfter}|${ctx.playedSan}|${ctx.evalAfterText}|${ctx.probing}|${lang}`;
    if (dossierCacheRef.current && dossierCacheRef.current.key === key) {
      return dossierCacheRef.current.value;
    }
    const built = buildCoachDossier(ctx.dossierInput);
    dossierCacheRef.current = { key, value: built };
    return built;
  }, [lang]);

  const explainCacheKey =
    context && context.kind === "move" && !context.probing
      ? `${context.fenBefore}|${context.playedSan}|${lang}|${aiConfig.provider}|${aiConfig.model}|${persona.id}`
      : "";
  activeExplainKeyRef.current = explainCacheKey;

  const requestDeepAiExplanation = useCallback(async () => {
    const ctx = contextRef.current;
    if (!ctx || ctx.kind !== "move" || ctx.probing || !isAiEnabled) return;
    const key = activeExplainKeyRef.current;
    if (!key) return;
    const cached = aiExplanationCache.get(key);
    if (cached) {
      setAiExplainResult(cached);
      setAiExplainError(null);
      return;
    }
    // Strict in-flight guard: never fire duplicate parallel AI/Stockfish calls for the same move!
    if (inFlightExplainKeyRef.current === key) return;
    const dossier = getMoveDossier();
    if (!dossier) return;

    inFlightExplainKeyRef.current = key;
    setAiExplainLoading(true);
    setAiExplainError(null);
    try {
      const res = await api.coachExplainMove(aiConfig, dossier, lang);
      const entry: CachedAiExplain = {
        text: res.text,
        visuals: res.visuals || { arrows: [], circles: [] },
        toolsUsed: res.toolsUsed || [],
        factCorrected: Boolean(res.factCorrected),
      };
      aiExplanationCache.set(key, entry);
      if (activeExplainKeyRef.current === key) {
        setAiExplainResult(entry);
      }
    } catch (err: any) {
      if (activeExplainKeyRef.current === key) {
        setAiExplainError(err?.message || tr("Falha ao consultar IA.", "Failed to query AI."));
      }
    } finally {
      if (inFlightExplainKeyRef.current === key) {
        inFlightExplainKeyRef.current = null;
      }
      if (activeExplainKeyRef.current === key) {
        setAiExplainLoading(false);
      }
    }
  }, [isAiEnabled, aiConfig, lang, tr, getMoveDossier]);

  const requestDeepAiExplanationRef = useRef(requestDeepAiExplanation);
  requestDeepAiExplanationRef.current = requestDeepAiExplanation;

  // Restore cached AI explanation on move change (and auto-trigger AT MOST ONCE per move if user enabled autoExplain)
  useEffect(() => {
    setAiExplainError(null);
    setChatVisualsOverride(null);
    if (!explainCacheKey || !isAiEnabled) {
      setAiExplainResult(null);
      setAiExplainLoading(false);
      return;
    }
    const cached = aiExplanationCache.get(explainCacheKey);
    if (cached) {
      setAiExplainResult(cached);
      setAiExplainLoading(false);
      return;
    }
    setAiExplainResult(null);
    if (aiConfig.autoExplain) {
      void requestDeepAiExplanationRef.current();
    }
  }, [explainCacheKey, isAiEnabled, aiConfig.autoExplain]);

  // Publish active Coach board arrows & circles to the chessboard (priority: latest chat arrows > AI deep arrows > Offline V2 verified arrows)
  useEffect(() => {
    if (!onUpdateCoachVisuals) return;
    if (!showCoachArrows || !context || context.kind !== "move") {
      onUpdateCoachVisuals({ arrows: [], circles: [] });
      return;
    }
    const offlineVisuals = context.explanation.visuals || { arrows: [], circles: [] };
    const hasChatMarks =
      chatVisualsOverride &&
      (chatVisualsOverride.arrows.length > 0 || chatVisualsOverride.circles.length > 0);
    const aiVisuals = aiExplainResult?.visuals;
    const hasValidAiArrows = Boolean(aiVisuals && aiVisuals.arrows.length > 0);
    const hasOnlyAiCircles = Boolean(aiVisuals && aiVisuals.arrows.length === 0 && aiVisuals.circles.length > 0);
    const activeVisuals: CoachBoardVisuals = hasChatMarks
      ? chatVisualsOverride!
      : hasValidAiArrows
        ? aiVisuals!
        : offlineVisuals.arrows.length > 0
          ? offlineVisuals
          : hasOnlyAiCircles
            ? aiVisuals!
            : offlineVisuals;
    onUpdateCoachVisuals(activeVisuals);
  }, [showCoachArrows, context, aiExplainResult, chatVisualsOverride, onUpdateCoachVisuals]);

  // Clear coach visuals cleanly on unmount
  useEffect(() => {
    return () => {
      onUpdateCoachVisuals?.({ arrows: [], circles: [] });
    };
  }, [onUpdateCoachVisuals]);

  // Auto-scroll chat when new messages arrive
  useEffect(() => {
    if (chatOpen && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen, chatBusy]);

  // DYNAMIC LIVE BOARD INTERACTION: When chat is open and user plays a variation move directly on the board,
  // Coach automatically evaluates it and comments dynamically inside the conversation!
  const ctxKind = context?.kind || "none";
  const ctxIsVariation = Boolean(context && context.kind === "move" && context.isVariation);
  const ctxProbing = Boolean(context && context.kind === "move" && context.probing);
  const ctxEvalAfterText = context && context.kind === "move" ? context.evalAfterText : "";

  useEffect(() => {
    if (
      !chatOpen ||
      !liveBoardCoach ||
      ctxKind !== "move" ||
      !ctxIsVariation ||
      ctxProbing
    ) {
      return;
    }
    const ctx = contextRef.current;
    if (!ctx || ctx.kind !== "move") return;

    const varKey = `${currentNode.id}|${ctxEvalAfterText}`;
    if (lastAutoCommentedVarRef.current === varKey) return;
    lastAutoCommentedVarRef.current = varKey;

    const playedSan = ctx.moveInfo.san;
    const moveNum = Math.ceil(ctx.moveInfo.ply / 2);
    const prefix = `${moveNum}${ctx.moveInfo.color === "w" ? "." : "..."}${playedSan}`;
    const userPromptText = isEn
      ? `[Played ${prefix} on the board] What do you think of ${playedSan} here?`
      : `[Joguei ${prefix} no tabuleiro] O que você acha de ${playedSan} aqui?`;

    const evalStr = ctxEvalAfterText;
    const userMsg: CoachChatMessage = {
      role: "user",
      content: userPromptText,
      candidateMoveSan: playedSan,
      candidateEval: evalStr,
      timestamp: Date.now(),
    };
    setChatMessages((prev) => [...prev, userMsg]);

    if (!isAiEnabled) {
      const exp = ctx.explanation;
      const offlineReply = [
        `${exp.headline} ${exp.summary}`,
        exp.sequenceNarrative,
        exp.detail,
      ]
        .filter(Boolean)
        .join(" ");
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: offlineReply, timestamp: Date.now() },
      ]);
      return;
    }

    const dossier = getMoveDossier();
    if (!dossier) return;

    let cancelled = false;
    setChatBusy(true);
    (async () => {
      try {
        const res = await api.coachChat({
          config: aiConfig,
          dossier,
          history: chatMessages.slice(-4),
          question: userPromptText,
          candidateAnalysis: {
            san: playedSan,
            evalBeforeText: dossier.evalBeforeText,
            evalAfterText: dossier.evalAfterText,
            replyLineText: dossier.refutationLineText,
            bestMoveSan: dossier.bestMoveSan,
            offlineHeadline: ctx.explanation.headline,
            offlineSummary: ctx.explanation.summary,
            offlineDetail: ctx.explanation.detail,
            sequenceNarrative: ctx.explanation.sequenceNarrative,
          },
          lang,
        });
        if (!cancelled) {
          if (res.visuals && (res.visuals.arrows.length > 0 || res.visuals.circles.length > 0)) {
            setChatVisualsOverride(res.visuals);
          }
          setChatMessages((prev) => [
            ...prev,
            { role: "assistant", content: res.reply, timestamp: Date.now() },
          ]);
        }
      } catch (err: any) {
        if (!cancelled) {
          const fallback = `${ctx.explanation.headline} ${ctx.explanation.summary}${
            ctx.explanation.detail ? ` ${ctx.explanation.detail}` : ""
          }`;
          setChatMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: `${fallback} (${tr("IA indisponível:", "AI unavailable:")} ${err?.message || "erro"})`,
              timestamp: Date.now(),
            },
          ]);
        }
      } finally {
        if (!cancelled) setChatBusy(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [chatOpen, liveBoardCoach, ctxKind, ctxIsVariation, ctxProbing, ctxEvalAfterText, currentNode.id, isAiEnabled, aiConfig, lang, isEn, tr, getMoveDossier]);

  // Handle user typing or clicking a quick question in Coach Tal Chat
  const handleSendChatQuestion = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? chatInput).trim();
    if (!q || chatBusy || !context || context.kind !== "move" || context.probing) return;
    if (!rawQuestion) setChatInput("");

    // Check if the user mentioned a specific alternative move (e.g. "E se eu jogasse Cxe5?" or "Why not Bf4?")
    // Check both before the played move (parentNode.fen) and after it (currentNode.fen)
    const mentionedBefore = extractMentionedMoveFromQuestion(context.parentNode.fen, q);
    const mentionedAfter = !mentionedBefore
      ? extractMentionedMoveFromQuestion(currentNode.fen, q)
      : null;
    const candidateBaseFen = mentionedBefore
      ? context.parentNode.fen
      : mentionedAfter
        ? currentNode.fen
        : null;
    const candidateMove = mentionedBefore || mentionedAfter;
    const candidatePly = mentionedBefore ? context.moveInfo.ply : context.moveInfo.ply + 1;

    const userMsg: CoachChatMessage = {
      role: "user",
      content: q,
      candidateMoveSan: candidateMove?.san,
      timestamp: Date.now(),
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setChatBusy(true);

    try {
      let candidateAnalysis:
        | {
            san: string;
            evalBeforeText: string;
            evalAfterText: string;
            replyLineText?: string;
            bestMoveSan?: string;
            offlineHeadline: string;
            offlineSummary: string;
            offlineDetail?: string;
            sequenceNarrative?: string;
            afterFen?: string;
            replyMovie?: string[];
          }
        | undefined;

      // If a concrete legal move was mentioned, run Stockfish live on that move BEFORE answering!
      if (candidateMove && candidateBaseFen) {
        const sim = new Chess(candidateBaseFen);
        sim.move({
          from: candidateMove.from,
          to: candidateMove.to,
          promotion: candidateMove.promotion,
        });
        const afterFen = sim.fen();
        const evalBeforeCand: Evaluation | undefined = mentionedBefore
          ? context.moveInfo.evalBefore
          : context.moveInfo.evalAfter;
        const bestBeforeCand: string | undefined = mentionedBefore
          ? context.moveInfo.bestMoveSan
          : context.moveInfo.replyLineSan?.[0];

        const probedLines = await quickProbePosition(afterFen, reportEngineId);
        const topAfter = probedLines[0];
        const replyLineSan = topAfter?.moves?.slice(0, 6).map((m) => m.san);

        const candOffline = explainCandidateMoveOffline({
          fenBefore: candidateBaseFen,
          candidateSan: candidateMove.san,
          ply: candidatePly,
          evalBefore: evalBeforeCand,
          evalAfterCandidate: topAfter?.evaluation,
          replyLineSan,
          bestMoveSan: bestBeforeCand,
          bestLineSan: mentionedBefore ? context.moveInfo.bestLineSan : context.moveInfo.replyLineSan,
          lang,
        });

        candidateAnalysis = {
          san: candidateMove.san,
          evalBeforeText: evalBeforeCand ? stringifyEvaluation(evalBeforeCand) : "N/A",
          evalAfterText: topAfter?.evaluation ? stringifyEvaluation(topAfter.evaluation) : "N/A",
          replyLineText: candOffline.refutationPreview || replyLineSan?.slice(0, 4).join(" "),
          bestMoveSan: bestBeforeCand,
          offlineHeadline: candOffline.headline,
          offlineSummary: candOffline.summary,
          offlineDetail: candOffline.detail,
          sequenceNarrative: candOffline.sequenceNarrative,
          afterFen,
          replyMovie: simulatePvMovie(afterFen, replyLineSan, candidatePly + 1, lang).steps,
        };
      }

      if (!isAiEnabled) {
        // Offline V2 smart answer using live Stockfish verification
        let replyText = "";
        if (candidateAnalysis) {
          replyText = [
            `${candidateAnalysis.san} (${candidateAnalysis.evalBeforeText} → ${candidateAnalysis.evalAfterText}): ${candidateAnalysis.offlineHeadline} ${candidateAnalysis.offlineSummary}`,
            candidateAnalysis.sequenceNarrative,
            candidateAnalysis.offlineDetail,
          ]
            .filter(Boolean)
            .join(" ");
        } else {
          const exp = context.explanation;
          const dossier = getMoveDossier();
          const parts = [
            `${exp.headline} ${exp.summary}`,
            exp.sequenceNarrative,
            exp.positionalNotes?.join(" "),
            exp.detail,
            dossier?.bestLineText
              ? `${tr("Linha principal do Stockfish:", "Stockfish main line:")} ${dossier.bestLineText}.`
              : undefined,
          ].filter(Boolean);
          replyText =
            parts.join(" ") +
            " " +
            tr(
              "(Dica: conecte Gemini grátis, Claude, ChatGPT ou Ollama no botão de IA acima para conversar livremente em detalhes, ou jogue qualquer lance no tabuleiro para eu calcular na hora!)",
              "(Tip: connect free Gemini, Claude, ChatGPT, or local Ollama via the AI button above for full conversational coaching, or play any move on the board for live analysis!)"
            );
        }
        setChatMessages((prev) => [
          ...prev,
          { role: "assistant", content: replyText, timestamp: Date.now() },
        ]);
      } else {
        const dossier = getMoveDossier();
        if (!dossier) return;
        const res = await api.coachChat({
          config: aiConfig,
          dossier,
          history: chatMessages.slice(-6),
          question: q,
          candidateAnalysis,
          lang,
        });
        if (res.visuals && (res.visuals.arrows.length > 0 || res.visuals.circles.length > 0)) {
          setChatVisualsOverride(res.visuals);
        }
        setChatMessages((prev) => [
          ...prev,
          { role: "assistant", content: res.reply, timestamp: Date.now() },
        ]);
      }
    } catch (err: any) {
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `${tr("Não consegui consultar a IA:", "Could not reach AI:")} ${err?.message || "erro"}. ${tr("Verifique a chave/conexão em Configurar IA.", "Check your key/connection in AI Settings.")}`,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setChatBusy(false);
    }
  };

  if (!context) return null;

  const { explanation } = context;
  const moodStyle = MOOD_COLORS[explanation.mood];
  const classifMeta =
    context.kind === "move" && !context.isVariation && context.moveInfo.classification
      ? CLASSIFICATION_META[context.moveInfo.classification]
      : null;

  const movePrefix =
    context.kind === "move"
      ? `${Math.ceil(context.moveInfo.ply / 2)}${context.moveInfo.color === "w" ? "." : "..."} ${context.moveInfo.san}`
      : null;

  const providerBadgeText = isAiEnabled
    ? PROVIDER_SHORT_LABELS[aiConfig.provider] || aiConfig.provider
    : "Offline V2";

  const isErrorLike =
    context.kind === "move" &&
    (context.moveInfo.classification === "blunder" ||
      context.moveInfo.classification === "mistake" ||
      context.moveInfo.classification === "inaccuracy" ||
      context.moveInfo.classification === "miss");

  const clampedFontSize = Math.max(12, Math.min(18, Math.round(fontSize || 14)));
  const cardFontStyle = { "--coach-font-size": `${clampedFontSize}px` } as React.CSSProperties;

  return (
    <div
      className={`coach-card ${compact ? "compact" : ""}`}
      style={{
        ...cardFontStyle,
        borderColor: classifMeta ? classifMeta.color : moodStyle.ring,
        background: `linear-gradient(135deg, ${moodStyle.bg} 0%, var(--bg-panel) 58%)`,
      }}
    >
      {/* Large, unobstructed Chess Legend Portrait (click to switch coach or AI settings) */}
      <div className="coach-avatar-col">
        <button
          type="button"
          className="coach-avatar-ring coach-avatar-btn"
          style={{ borderColor: classifMeta ? classifMeta.color : moodStyle.ring }}
          onClick={onOpenAiSettings}
          title={`${persona.name} — ${isEn ? persona.titleEn : persona.titlePt} (${tr("clique para trocar de professor ou configurar IA", "click to switch coach or AI settings")})`}
        >
          <img
            src={persona.avatar}
            alt={persona.name}
            draggable={false}
          />
        </button>
        <span className="coach-name-label" title={persona.name}>
          {coachShortName}
        </span>
        {onOpenAiSettings && (
          <button
            type="button"
            className={`coach-mode-sublabel ${isAiEnabled ? "ai-on" : ""}`}
            onClick={onOpenAiSettings}
            title={tr("Configurar professor e IA", "Configure coach and AI")}
          >
            {providerBadgeText}
          </button>
        )}
      </div>

      {/* Clean Speech Bubble Body */}
      <div className="coach-body">
        <div className="coach-header-row">
          <div className="coach-title-group">
            {classifMeta && (
              <img
                src={classifMeta.icon}
                alt={isEn ? classifMeta.labelEn : classifMeta.label}
                className="coach-title-icon"
                title={isEn ? classifMeta.labelEn : classifMeta.label}
              />
            )}
            {movePrefix && (
              <span
                className="coach-move-inline mono"
                style={{ color: classifMeta ? classifMeta.color : moodStyle.accent }}
              >
                {movePrefix}
              </span>
            )}
            {context.kind === "move" && context.isVariation && (
              <span className="coach-var-pill">
                <Zap size={10} /> {tr("Testado", "Tested")}
              </span>
            )}
            <span
              className="coach-headline"
              style={{ color: classifMeta ? classifMeta.color : moodStyle.accent }}
            >
              {explanation.headline}
            </span>
          </div>

          <div className="coach-meta-right">
            {context.kind === "move" && context.moveInfo.evalAfter && (
              <span className="coach-eval-text mono" title={tr("Avaliação Stockfish", "Stockfish evaluation")}>
                {stringifyEvaluation(context.moveInfo.evalAfter)}
              </span>
            )}
            {onChangeFontSize && (
              <div className="coach-font-controls" title={tr("Tamanho da fonte", "Font size")}>
                <button
                  type="button"
                  className="coach-icon-ghost"
                  disabled={clampedFontSize <= 12}
                  onClick={() => onChangeFontSize(Math.max(12, clampedFontSize - 1))}
                  aria-label="Decrease coach font size"
                >
                  A-
                </button>
                <button
                  type="button"
                  className="coach-icon-ghost"
                  disabled={clampedFontSize >= 18}
                  onClick={() => onChangeFontSize(Math.min(18, clampedFontSize + 1))}
                  aria-label="Increase coach font size"
                >
                  A+
                </button>
              </div>
            )}
            {onToggleCoachArrows && (
              <button
                type="button"
                className={`coach-icon-ghost ${showCoachArrows ? "active-accent" : ""}`}
                onClick={() => onToggleCoachArrows(!showCoachArrows)}
                title={
                  showCoachArrows
                    ? tr("Setas do Professor ativadas (clique para ocultar)", "Coach arrows ON (click to hide)")
                    : tr("Setas do Professor ocultas (clique para exibir no tabuleiro)", "Coach arrows OFF (click to show on board)")
                }
              >
                <MoveUpRight size={13} />
              </button>
            )}
            {onOpenAiSettings && (
              <button
                type="button"
                className="coach-icon-ghost"
                onClick={onOpenAiSettings}
                title={tr("Escolher Professor e IA", "Choose Coach and AI")}
              >
                <Settings size={13} />
              </button>
            )}
            {onDisableCoach && (
              <button
                type="button"
                className="coach-icon-ghost"
                onClick={onDisableCoach}
                title={tr(
                  "Ocultar Professor (reative nas Configurações do Relatório)",
                  "Hide Coach (re-enable in Report Settings)"
                )}
              >
                <EyeOff size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Speech Content: When Deep AI text is ready, it replaces the short offline text cleanly inside the same bubble */}
        {context.kind === "move" && !context.probing && isAiEnabled && aiExplainLoading ? (
          <div className="coach-ai-loading-inline">
            <Loader2 size={14} className="spin-icon" />
            <span>
              {tr(
                `${persona.name} está analisando a posição...`,
                `${persona.name} is analyzing the position...`
              )}
            </span>
          </div>
        ) : context.kind === "move" && !context.probing && isAiEnabled && aiExplainText ? (
          <div className="coach-speech-text">
            <CoachFormattedText text={aiExplainText} />
          </div>
        ) : (
          <div className="coach-speech-text">
            <p className="coach-summary">{explanation.summary}</p>
            {explanation.sequenceNarrative && (
              <p className="coach-detail">{explanation.sequenceNarrative}</p>
            )}
            {explanation.detail && <p className="coach-detail">{explanation.detail}</p>}
            {!compact && explanation.positionalNotes && explanation.positionalNotes.length > 0 && (
              <div className="coach-positional-list">
                {explanation.positionalNotes.slice(0, 1).map((note) => (
                  <div key={note} className="coach-positional-item">
                    <Compass size={12} style={{ flexShrink: 0, color: "#38bdf8", marginTop: 3 }} />
                    <span>{note}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {context.kind === "move" && !context.probing && isAiEnabled && aiExplainError && !aiExplainLoading && (
          <div className="coach-ai-box error">
            <span>{aiExplainError}</span>
            {onToggleCoachArrows && (
              <button
                type="button"
                className={`coach-icon-ghost ${showCoachArrows ? "active-accent" : ""}`}
                onClick={() => onToggleCoachArrows(!showCoachArrows)}
                title={
                  showCoachArrows
                    ? tr("Setas do Professor ativadas (clique para ocultar)", "Coach arrows ON (click to hide)")
                    : tr("Setas do Professor ocultas (clique para exibir no tabuleiro)", "Coach arrows OFF (click to show on board)")
                }
              >
                <MoveUpRight size={13} />
              </button>
            )}
            {onOpenAiSettings && (
              <button type="button" className="btn btn-sm" onClick={onOpenAiSettings}>
                {tr("Configurar IA", "AI Settings")}
              </button>
            )}
          </div>
        )}

        {/* Clean Action Footer (max 2-3 focused buttons, zero pill clutter) */}
        <div className="coach-footer-row">
          <div className="coach-actions-row">
            {context.kind === "move" && !context.probing && isAiEnabled && !aiExplainText && !aiExplainLoading && (
              <button
                type="button"
                className="coach-action-btn ai"
                onClick={() => void requestDeepAiExplanation()}
                title={tr(
                  "Pedir explicação aprofundada com IA ancorada no Stockfish",
                  "Request deep AI explanation anchored on Stockfish"
                )}
              >
                <Sparkles size={12} /> {tr("Aprofundar (IA)", "Deep Explain")}
              </button>
            )}

            {context.kind === "move" &&
              explanation.bestMoveSan &&
              explanation.bestMoveUci &&
              onTryBestMove && (
                <button
                  type="button"
                  className="coach-try-btn"
                  onClick={() => onTryBestMove(context.parentNodeId, explanation.bestMoveUci!)}
                  title={
                    explanation.bestLinePreview
                      ? `${tr("Melhor linha:", "Best line:")} ${explanation.bestLinePreview}`
                      : tr("Testar o melhor lance no tabuleiro", "Try the best move on the board")
                  }
                >
                  <CornerDownRight size={12} />
                  {tr("Testar", "Try")} <strong className="mono">{explanation.bestMoveSan}</strong>
                </button>
              )}

            {context.kind === "move" && (
              <button
                type="button"
                className={`coach-action-btn ${chatOpen ? "active" : ""}`}
                onClick={() => setChatOpen((v) => !v)}
                title={tr(
                  "Conversar com o Professor e testar lances ao vivo no tabuleiro",
                  "Chat with Coach and test moves live on the board"
                )}
              >
                <MessageCircle size={12} />
                {chatOpen ? tr("Fechar chat", "Close chat") : tr("Perguntar", "Ask")}
              </button>
            )}
          </div>

          {context.kind === "move" && !context.probing && isAiEnabled && aiExplainText && (
            <span
              className="coach-ai-footnote"
              title={
                aiExplainResult?.toolsUsed?.length
                  ? `${tr("Ferramentas verificadas:", "Verified tools:")} ${aiExplainResult.toolsUsed.join(", ")}`
                  : tr("Validado pelo Fact-Checker no tabuleiro real", "Validated by chess.js Fact-Checker")
              }
            >
              <CheckCircle2 size={11} style={{ color: "#22c55e" }} />
              {aiExplainResult?.toolsUsed?.length
                ? tr("Verificado · Stockfish", "Verified · Stockfish")
                : tr("Verificado", "Verified")}
              {" · "}
              <Bot size={11} /> {providerBadgeText}
            </span>
          )}
        </div>

        {/* Dynamic Interactive Chat Drawer */}
        {chatOpen && context.kind === "move" && (
          <div className="coach-chat-drawer">
            <div className="coach-chat-topbar">
              <label className="coach-live-toggle" title={tr("Avaliar automaticamente qualquer variante que você jogar no tabuleiro", "Automatically analyze any variation you play on the board")}>
                <input
                  type="checkbox"
                  checked={liveBoardCoach}
                  onChange={(e) => setLiveBoardCoach(e.target.checked)}
                />
                <span>
                  {tr("Analisar lances jogados no tabuleiro ao vivo", "Auto-comment moves played on board")}
                </span>
              </label>
              {chatMessages.length > 0 && (
                <button
                  type="button"
                  className="coach-hide-btn"
                  onClick={() => setChatMessages([])}
                  title={tr("Limpar conversa", "Clear chat")}
                >
                  <Trash2 size={11} />
                </button>
              )}
            </div>

            {/* Quick contextual prompts */}
            <div className="coach-quick-chips">
              <button
                type="button"
                className="coach-quick-chip"
                disabled={chatBusy}
                onClick={() =>
                  void handleSendChatQuestion(
                    tr("Qual é o plano estratégico principal nesta posição?", "What is the main strategic plan in this position?")
                  )
                }
              >
                {tr("Qual é o plano aqui?", "What's the plan?")}
              </button>
              {isErrorLike && context.moveInfo.bestMoveSan && (
                <button
                  type="button"
                  className="coach-quick-chip"
                  disabled={chatBusy}
                  onClick={() =>
                    void handleSendChatQuestion(
                      tr(
                        `Por que ${context.moveInfo.san} foi problemático e por que ${context.moveInfo.bestMoveSan} era melhor?`,
                        `Why was ${context.moveInfo.san} problematic and why was ${context.moveInfo.bestMoveSan} better?`
                      )
                    )
                  }
                >
                  {tr(`Por que ${context.moveInfo.bestMoveSan}?`, `Why ${context.moveInfo.bestMoveSan}?`)}
                </button>
              )}
              <button
                type="button"
                className="coach-quick-chip"
                disabled={chatBusy}
                onClick={() =>
                  void handleSendChatQuestion(
                    tr("Quais são as principais ameaças táticas agora?", "What are the key tactical threats right now?")
                  )
                }
              >
                {tr("Quais as ameaças?", "Key threats?")}
              </button>
            </div>

            {/* Messages list */}
            {chatMessages.length > 0 ? (
              <div ref={chatScrollRef} className="coach-chat-messages">
                {chatMessages.map((msg, idx) => (
                  <div key={idx} className={`coach-chat-bubble ${msg.role}`}>
                    <div className="coach-chat-bubble-meta">
                      {msg.role === "assistant" ? coachShortName : tr("Você", "You")}
                      {msg.candidateMoveSan && (
                        <span className="mono" style={{ marginLeft: 6, color: "#38bdf8" }}>
                          {msg.candidateMoveSan}
                          {msg.candidateEval ? ` (${msg.candidateEval})` : ""}
                        </span>
                      )}
                    </div>
                    <div className="coach-chat-bubble-body">
                      <CoachFormattedText text={msg.content} />
                    </div>
                  </div>
                ))}
                {chatBusy && (
                  <div className="coach-chat-bubble assistant">
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
                      <Loader2 size={12} className="spin-icon" />
                      {tr("Calculando no Stockfish e preparando resposta...", "Calculating with Stockfish & preparing reply...")}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="coach-chat-hint">
                {tr(
                  "Pergunte sobre qualquer plano ou lance (ex.: 'e se eu jogasse Cxe5?') ou faça um lance diretamente no tabuleiro para eu avaliar na hora!",
                  "Ask about any plan or move (e.g. 'what about Nxe5?') or play a move directly on the board for live evaluation!"
                )}
              </div>
            )}

            {/* Chat Input */}
            <form
              className="coach-chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendChatQuestion();
              }}
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={tr(
                  `Pergunte a ${persona.name} (ex.: 'Por que não Bf4?') ou jogue no tabuleiro...`,
                  `Ask ${persona.name} (e.g. 'Why not Bf4?') or play on the board...`
                )}
                disabled={chatBusy}
              />
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={chatBusy || !chatInput.trim()}
              >
                {chatBusy ? <Loader2 size={12} className="spin-icon" /> : <Send size={12} />}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
