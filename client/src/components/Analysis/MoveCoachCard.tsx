import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  Bot,
  Compass,
  CornerDownRight,
  EyeOff,
  Loader2,
  MessageCircle,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import {
  CLASSIFICATION_META,
  CoachAiSettings,
  CoachChatMessage,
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
const aiExplanationCache = new Map<string, string>();
const fenProbeCache = new Map<string, EngineLine[]>();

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
}

export const MoveCoachCard: React.FC<MoveCoachCardProps> = ({
  report,
  moveTree,
  currentNode,
  mainLineNodes,
  coachAi,
  reportEngineId,
  compact = false,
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

  // Hybrid AI deep explanation state
  const [aiExplainText, setAiExplainText] = useState<string | null>(null);
  const [aiExplainLoading, setAiExplainLoading] = useState(false);
  const [aiExplainError, setAiExplainError] = useState<string | null>(null);

  // Dynamic interactive chat state
  const [chatOpen, setChatOpen] = useState(false);
  const [liveBoardCoach, setLiveBoardCoach] = useState(true);
  const [chatMessages, setChatMessages] = useState<CoachChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const lastAutoCommentedVarRef = useRef<string | null>(null);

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

  // Automatically probe exploratory variation moves with Stockfish so Coach Tal evaluates them live!
  useEffect(() => {
    if (!nodeRelation || nodeRelation.kind !== "variation-move") {
      setVariationProbe(null);
      return;
    }

    let cancelled = false;
    const nodeId = currentNode.id;
    const parentFen = nodeRelation.parentNode.fen;
    const afterFen = currentNode.fen;

    setVariationProbe({ nodeId, loading: true });

    (async () => {
      // Reuse report eval for parent if parent was on main line, otherwise probe parent too
      let evalBefore: Evaluation | undefined =
        nodeRelation.siblingMainMove?.evalBefore ||
        nodeRelation.parentMainMove?.evalAfter ||
        nodeRelation.parentNode.engineLines?.[0]?.evaluation;
      let bestMoveSan: string | undefined =
        nodeRelation.siblingMainMove?.bestMoveSan ||
        nodeRelation.parentNode.engineLines?.[0]?.moves?.[0]?.san;
      let bestLineSan: string[] | undefined =
        nodeRelation.siblingMainMove?.bestLineSan ||
        nodeRelation.parentNode.engineLines?.[0]?.moves?.slice(0, 6).map((m) => m.san);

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
  }, [nodeRelation, currentNode.id, currentNode.fen, reportEngineId]);

  // Compute rich Offline V2 explanation + verified factual dossier for Hybrid AI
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

      const input = {
        moveInfo: enrichedMoveInfo,
        fenBefore: parentNode.fen,
        fenAfter: currentNode.fen,
        lang,
        openingDisplayName,
      };
      const explanation = explainReportMove(input);
      const dossier = buildCoachDossier(input);

      return {
        kind: "move" as const,
        isVariation: false,
        moveInfo: enrichedMoveInfo,
        parentNode,
        parentNodeId: parentNode.id,
        explanation,
        dossier,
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

    const dossier = buildCoachDossier({
      moveInfo: syntheticMoveInfo,
      fenBefore: parentNode.fen,
      fenAfter: currentNode.fen,
      lang,
    });

    return {
      kind: "move" as const,
      isVariation: true,
      probing: !probeReady,
      moveInfo: syntheticMoveInfo,
      parentNode,
      parentNodeId: parentNode.id,
      explanation,
      dossier,
    };
  }, [nodeRelation, report, currentNode, variationProbe, lang, tr]);

  const explainCacheKey =
    context && context.kind === "move" && !context.probing
      ? `${context.dossier.fenBefore}|${context.dossier.playedSan}|${lang}|${aiConfig.provider}|${aiConfig.model}|${persona.id}`
      : "";

  const requestDeepAiExplanation = useCallback(async () => {
    if (!context || context.kind !== "move" || context.probing || !isAiEnabled) return;
    const key = explainCacheKey;
    const cached = aiExplanationCache.get(key);
    if (cached) {
      setAiExplainText(cached);
      setAiExplainError(null);
      return;
    }
    setAiExplainLoading(true);
    setAiExplainError(null);
    try {
      const res = await api.coachExplainMove(aiConfig, context.dossier, lang);
      aiExplanationCache.set(key, res.text);
      setAiExplainText(res.text);
    } catch (err: any) {
      setAiExplainError(err?.message || tr("Falha ao consultar IA.", "Failed to query AI."));
    } finally {
      setAiExplainLoading(false);
    }
  }, [context, explainCacheKey, isAiEnabled, aiConfig, lang, tr]);

  // Restore cached AI explanation on move change (and auto-trigger only if user enabled autoExplain)
  useEffect(() => {
    setAiExplainError(null);
    if (!explainCacheKey || !isAiEnabled) {
      setAiExplainText(null);
      setAiExplainLoading(false);
      return;
    }
    const cached = aiExplanationCache.get(explainCacheKey);
    if (cached) {
      setAiExplainText(cached);
      setAiExplainLoading(false);
      return;
    }
    setAiExplainText(null);
    if (aiConfig.autoExplain) {
      void requestDeepAiExplanation();
    }
  }, [explainCacheKey, isAiEnabled, aiConfig.autoExplain, requestDeepAiExplanation]);

  // Auto-scroll chat when new messages arrive
  useEffect(() => {
    if (chatOpen && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen, chatBusy]);

  // DYNAMIC LIVE BOARD INTERACTION: When chat is open and user plays a variation move directly on the board,
  // Coach Tal automatically evaluates it and comments dynamically inside the conversation!
  useEffect(() => {
    if (
      !chatOpen ||
      !liveBoardCoach ||
      !context ||
      context.kind !== "move" ||
      !context.isVariation ||
      context.probing
    ) {
      return;
    }
    const varKey = `${currentNode.id}|${context.dossier.evalAfterText}`;
    if (lastAutoCommentedVarRef.current === varKey) return;
    lastAutoCommentedVarRef.current = varKey;

    const playedSan = context.moveInfo.san;
    const moveNum = Math.ceil(context.moveInfo.ply / 2);
    const prefix = `${moveNum}${context.moveInfo.color === "w" ? "." : "..."}${playedSan}`;
    const userPromptText = isEn
      ? `[Played ${prefix} on the board] What do you think of ${playedSan} here?`
      : `[Joguei ${prefix} no tabuleiro] O que você acha de ${playedSan} aqui?`;

    const evalStr = context.dossier.evalAfterText;
    const userMsg: CoachChatMessage = {
      role: "user",
      content: userPromptText,
      candidateMoveSan: playedSan,
      candidateEval: evalStr,
      timestamp: Date.now(),
    };
    setChatMessages((prev) => [...prev, userMsg]);

    if (!isAiEnabled) {
      const exp = context.explanation;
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

    let cancelled = false;
    setChatBusy(true);
    (async () => {
      try {
        const res = await api.coachChat({
          config: aiConfig,
          dossier: context.dossier,
          history: chatMessages.slice(-4),
          question: userPromptText,
          candidateAnalysis: {
            san: playedSan,
            evalBeforeText: context.dossier.evalBeforeText,
            evalAfterText: context.dossier.evalAfterText,
            replyLineText: context.dossier.refutationLineText,
            bestMoveSan: context.dossier.bestMoveSan,
            offlineHeadline: context.explanation.headline,
            offlineSummary: context.explanation.summary,
            offlineDetail: context.explanation.detail,
            sequenceNarrative: context.explanation.sequenceNarrative,
          },
          lang,
        });
        if (!cancelled) {
          setChatMessages((prev) => [
            ...prev,
            { role: "assistant", content: res.reply, timestamp: Date.now() },
          ]);
        }
      } catch (err: any) {
        if (!cancelled) {
          const fallback = `${context.explanation.headline} ${context.explanation.summary}${
            context.explanation.detail ? ` ${context.explanation.detail}` : ""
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
  }, [chatOpen, liveBoardCoach, context, currentNode.id, isAiEnabled, aiConfig, lang, isEn, tr]);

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
          const parts = [
            `${exp.headline} ${exp.summary}`,
            exp.sequenceNarrative,
            exp.positionalNotes?.join(" "),
            exp.detail,
            context.dossier.bestLineText
              ? `${tr("Linha principal do Stockfish:", "Stockfish main line:")} ${context.dossier.bestLineText}.`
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
        const res = await api.coachChat({
          config: aiConfig,
          dossier: context.dossier,
          history: chatMessages.slice(-6),
          question: q,
          candidateAnalysis,
          lang,
        });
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

  return (
    <div
      className={`coach-card ${compact ? "compact" : ""}`}
      style={{
        borderColor: classifMeta ? classifMeta.color : moodStyle.ring,
        background: `linear-gradient(135deg, ${moodStyle.bg} 0%, var(--bg-panel) 62%)`,
      }}
    >
      {/* Selected Chess Legend Coach Avatar (click to switch coach or AI settings) */}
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
          {classifMeta && (
            <img
              src={classifMeta.icon}
              alt={isEn ? classifMeta.labelEn : classifMeta.label}
              className="coach-classif-pip"
              title={isEn ? classifMeta.labelEn : classifMeta.label}
            />
          )}
        </button>
        <span className="coach-name-label" title={persona.name}>{coachShortName}</span>
      </div>

      {/* Speech & Interactive Body */}
      <div className="coach-body">
        <div className="coach-header-row">
          <div className="coach-title-group">
            {movePrefix && (
              <span
                className="coach-move-pill mono"
                style={{
                  borderColor: classifMeta ? classifMeta.color : moodStyle.ring,
                  color: classifMeta ? classifMeta.color : moodStyle.accent,
                }}
              >
                {movePrefix}
              </span>
            )}
            {context.kind === "move" && context.isVariation && (
              <span className="coach-var-pill">
                <Zap size={10} /> {tr("Lance testado", "Tested move")}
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
              <span className="coach-eval-pill mono" title={tr("Avaliação Stockfish", "Stockfish evaluation")}>
                {stringifyEvaluation(context.moveInfo.evalAfter)}
              </span>
            )}
            {context.kind === "move" && context.moveInfo.accuracy !== undefined && (
              <span className="coach-acc-pill mono" title={tr("Precisão do lance", "Move accuracy")}>
                {context.moveInfo.accuracy.toFixed(0)}%
              </span>
            )}
            {onOpenAiSettings && (
              <button
                type="button"
                className={`coach-ai-badge-btn ${isAiEnabled ? "active" : ""}`}
                onClick={onOpenAiSettings}
                title={tr(
                  "Configurar Modo Híbrido do Professor (Gemini, ChatGPT, Claude, Ollama local...)",
                  "Configure Hybrid Coach AI (Gemini, ChatGPT, Claude, local Ollama...)"
                )}
              >
                <Bot size={11} />
                <span>{providerBadgeText}</span>
                <Settings size={10} />
              </button>
            )}
            {onDisableCoach && (
              <button
                type="button"
                className="coach-hide-btn"
                onClick={onDisableCoach}
                title={tr(
                  "Desativar Professor Explicador (reative nas Configurações do Relatório)",
                  "Hide Move Coach (re-enable in Report Settings)"
                )}
              >
                <EyeOff size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Core Offline V2 explanation */}
        <p className="coach-summary">{explanation.summary}</p>
        {explanation.sequenceNarrative && (
          <p className="coach-detail" style={{ color: "var(--text-primary)", opacity: 0.92 }}>
            {explanation.sequenceNarrative}
          </p>
        )}
        {explanation.detail && <p className="coach-detail">{explanation.detail}</p>}

        {/* V2 Strategic / Positional insights */}
        {explanation.positionalNotes && explanation.positionalNotes.length > 0 && (
          <div className="coach-positional-list">
            {explanation.positionalNotes.map((note) => (
              <div key={note} className="coach-positional-item">
                <Compass size={11} style={{ flexShrink: 0, color: "#38bdf8", marginTop: 2 }} />
                <span>{note}</span>
              </div>
            ))}
          </div>
        )}

        {/* Hybrid AI Deep Explanation Box */}
        {context.kind === "move" && !context.probing && isAiEnabled && (
          <>
            {aiExplainLoading && (
              <div className="coach-ai-box loading">
                <Loader2 size={13} className="spin-icon" />
                <span>
                  {tr(
                    `${persona.name} (${providerBadgeText}) está elaborando a análise profunda...`,
                    `${persona.name} (${providerBadgeText}) is crafting the deep analysis...`
                  )}
                </span>
              </div>
            )}
            {aiExplainError && !aiExplainLoading && (
              <div className="coach-ai-box error">
                <span>{aiExplainError}</span>
                {onOpenAiSettings && (
                  <button type="button" className="btn btn-sm" onClick={onOpenAiSettings}>
                    {tr("Configurar IA", "AI Settings")}
                  </button>
                )}
              </div>
            )}
            {aiExplainText && !aiExplainLoading && (
              <div className="coach-ai-box">
                <div className="coach-ai-box-header">
                  <Sparkles size={11} />
                  <span>
                    {tr("Análise Profunda", "Deep Analysis")} · {providerBadgeText} ({aiConfig.model})
                  </span>
                </div>
                <div className="coach-ai-box-text">
                  <CoachFormattedText text={aiExplainText} />
                </div>
              </div>
            )}
          </>
        )}

        {/* Footer: Tags, line previews, Try Best Move, Deep AI Explain, Interactive Chat */}
        <div className="coach-footer-row">
          <div className="coach-tags-row">
            {explanation.tags.map((t) => (
              <span key={t} className="coach-tag">
                <Sparkles size={10} /> {t}
              </span>
            ))}
            {explanation.refutationPreview && (
              <span className="coach-line-pill danger mono" title={tr("Linha de refutação", "Refutation line")}>
                {tr("Refutação:", "Refutation:")} {explanation.refutationPreview}
              </span>
            )}
            {!explanation.refutationPreview && explanation.bestLinePreview && (
              <span className="coach-line-pill mono" title={tr("Melhor continuação", "Best continuation")}>
                {tr("Linha:", "Line:")} {explanation.bestLinePreview}
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {context.kind === "move" && !context.probing && isAiEnabled && !aiExplainText && !aiExplainLoading && (
              <button
                type="button"
                className="coach-action-btn ai"
                onClick={() => void requestDeepAiExplanation()}
                title={tr(
                  "Pedir explicação aprofundada usando o dossiê do Stockfish + IA",
                  "Request deep explanation using Stockfish dossier + AI"
                )}
              >
                <Sparkles size={11} /> {tr("Aprofundar (IA)", "Deep Explain (AI)")}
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
                  title={tr(
                    "Testar o melhor lance no tabuleiro como variante",
                    "Try the best move on the board as a variation"
                  )}
                >
                  <CornerDownRight size={11} />
                  {tr("Testar", "Try")} <strong className="mono">{explanation.bestMoveSan}</strong>
                </button>
              )}

            {context.kind === "move" && (
              <button
                type="button"
                className={`coach-action-btn ${chatOpen ? "active" : ""}`}
                onClick={() => setChatOpen((v) => !v)}
                title={tr(
                  "Conversar com o Professor Tal e testar lances ao vivo no tabuleiro",
                  "Chat with Coach Tal and test moves live on the board"
                )}
              >
                <MessageCircle size={11} />
                {chatOpen ? tr("Fechar chat", "Close chat") : tr("Perguntar", "Ask Coach")}
              </button>
            )}
          </div>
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
