import React, { useMemo } from "react";
import { CornerDownRight, EyeOff, Sparkles } from "lucide-react";
import {
  CLASSIFICATION_META,
  GameReport,
  GameReportMoveSummary,
  MoveCoachMood,
  MoveNode,
  explainGameReportOverview,
  explainReportMove,
  localizeOpeningName,
  stringifyEvaluation,
} from "@basychess/shared";
import { useI18n } from "../../i18n";

interface MoveCoachCardProps {
  report: GameReport;
  currentNode: MoveNode;
  mainLineNodes: MoveNode[];
  compact?: boolean;
  onTryBestMove?: (parentNodeId: string, bestUci: string) => void;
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

export const MoveCoachCard: React.FC<MoveCoachCardProps> = ({
  report,
  currentNode,
  mainLineNodes,
  compact = false,
  onTryBestMove,
  onDisableCoach,
}) => {
  const { lang, isEn, tr } = useI18n();

  const context = useMemo(() => {
    // Only display coach for main-line positions covered by the report (or ply 0 overview)
    const mainIdx = mainLineNodes.findIndex((n) => n.id === currentNode.id);
    if (mainIdx < 0) return null;

    if (mainIdx === 0) {
      return {
        kind: "overview" as const,
        explanation: explainGameReportOverview(report, lang),
      };
    }

    const rawMoveInfo = report.moves.find((m) => m.ply === currentNode.ply);
    if (!rawMoveInfo) return null;

    const parentNode = mainLineNodes[mainIdx - 1];
    if (!parentNode) return null;

    // Backfill PV lines from in-memory engineLines if report was loaded from an older version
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

    const explanation = explainReportMove({
      moveInfo: enrichedMoveInfo,
      fenBefore: parentNode.fen,
      fenAfter: currentNode.fen,
      lang,
      openingDisplayName,
    });

    return {
      kind: "move" as const,
      moveInfo: enrichedMoveInfo,
      parentNodeId: parentNode.id,
      explanation,
    };
  }, [report, currentNode, mainLineNodes, lang]);

  if (!context) return null;

  const { explanation } = context;
  const moodStyle = MOOD_COLORS[explanation.mood];
  const classifMeta =
    context.kind === "move" && context.moveInfo.classification
      ? CLASSIFICATION_META[context.moveInfo.classification]
      : null;

  const movePrefix =
    context.kind === "move"
      ? `${Math.ceil(context.moveInfo.ply / 2)}${context.moveInfo.color === "w" ? "." : "..."} ${context.moveInfo.san}`
      : null;

  return (
    <div
      className={`coach-card ${compact ? "compact" : ""}`}
      style={{
        borderColor: classifMeta ? classifMeta.color : moodStyle.ring,
        background: `linear-gradient(135deg, ${moodStyle.bg} 0%, var(--bg-panel) 62%)`,
      }}
    >
      {/* Coach Avatar (inspired by Mikhail Tal) */}
      <div className="coach-avatar-col">
        <div
          className="coach-avatar-ring"
          style={{ borderColor: classifMeta ? classifMeta.color : moodStyle.ring }}
          title={tr("Professor Tal — Explicador de Lances", "Coach Tal — Move Explainer")}
        >
          <img
            src="/coach-tal.png"
            alt={tr("Professor Tal", "Coach Tal")}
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
        </div>
        <span className="coach-name-label">{tr("Prof. Tal", "Coach Tal")}</span>
      </div>

      {/* Speech Content */}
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
            <span
              className="coach-headline"
              style={{ color: classifMeta ? classifMeta.color : moodStyle.accent }}
            >
              {explanation.headline}
            </span>
          </div>

          <div className="coach-meta-right">
            {context.kind === "move" && context.moveInfo.evalAfter && (
              <span className="coach-eval-pill mono" title={tr("Avaliação após o lance", "Evaluation after move")}>
                {stringifyEvaluation(context.moveInfo.evalAfter)}
              </span>
            )}
            {context.kind === "move" && context.moveInfo.accuracy !== undefined && (
              <span className="coach-acc-pill mono" title={tr("Precisão do lance", "Move accuracy")}>
                {context.moveInfo.accuracy.toFixed(0)}%
              </span>
            )}
            {onDisableCoach && (
              <button
                type="button"
                className="coach-hide-btn"
                onClick={onDisableCoach}
                title={tr(
                  "Desativar Professor Explicador (você pode reativar nas Configurações do Relatório)",
                  "Hide Move Coach (re-enable anytime in Report Settings)"
                )}
              >
                <EyeOff size={12} />
              </button>
            )}
          </div>
        </div>

        <p className="coach-summary">{explanation.summary}</p>
        {explanation.detail && <p className="coach-detail">{explanation.detail}</p>}

        {/* Tactical tags + concrete line preview + Try Best Move button */}
        {(explanation.tags.length > 0 ||
          explanation.refutationPreview ||
          explanation.bestLinePreview ||
          (context.kind === "move" && explanation.bestMoveSan && explanation.bestMoveUci && onTryBestMove)) && (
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
          </div>
        )}
      </div>
    </div>
  );
};
