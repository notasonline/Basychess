import React from "react";
import type { Evaluation } from "@basychess/shared";

interface EvalBarProps {
  evaluation?: Evaluation | null;
  flipped: boolean;
}

function evalToWhitePercent(ev?: Evaluation | null): number {
  if (!ev) return 50;
  if (ev.type === "mate") {
    if (ev.value === 0) return 50;
    return ev.value > 0 ? 100 : 0;
  }
  // Smooth logistic curve matching Lichess/Chess.com eval bar
  const clamped = Math.max(-1000, Math.min(1000, ev.value));
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
  return Math.max(4, Math.min(96, pct));
}

function formatShortEval(ev?: Evaluation | null): string {
  if (!ev) return "0.0";
  if (ev.type === "mate") {
    return `M${Math.abs(ev.value)}`;
  }
  const abs = Math.abs(ev.value / 100);
  return abs >= 10 ? abs.toFixed(0) : abs.toFixed(1);
}

export const EvalBar: React.FC<EvalBarProps> = ({ evaluation, flipped }) => {
  const whitePct = evalToWhitePercent(evaluation);
  const whiteWinning = !evaluation || evaluation.value >= 0;
  const label = formatShortEval(evaluation);

  // When not flipped, White is at the bottom; when flipped, White is at the top.
  const fillStyle: React.CSSProperties = flipped
    ? { top: 0, height: `${whitePct}%` }
    : { bottom: 0, height: `${whitePct}%` };

  const labelAtBottom = flipped ? !whiteWinning : whiteWinning;

  return (
    <div className="eval-bar" title={evaluation ? `Avaliação: ${label}` : "Avaliação da engine"}>
      <div className="eval-bar-fill" style={fillStyle} />
      <div
        className="eval-bar-label"
        style={{
          bottom: labelAtBottom ? 4 : "auto",
          top: labelAtBottom ? "auto" : 4,
          color: whiteWinning ? "#111827" : "#f8fafc",
        }}
      >
        {label}
      </div>
    </div>
  );
};
