import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUpDown,
  CornerDownRight,
  Cpu,
  Crown,
  Eye,
  EyeOff,
  GitCompareArrows,
  GripVertical,
  HelpCircle,
  Pause,
  Pin,
  PinOff,
  Play,
  Settings2,
  X,
} from "lucide-react";
import { EngineInfo, EngineLine, Evaluation, stringifyEvaluation } from "@basychess/shared";
import { useI18n } from "../../i18n";

const ARROW_COLOR_PRESETS = [
  "#1d74e8", // Blue
  "#16a34a", // Green
  "#f59e0b", // Amber/Orange
  "#06b6d4", // Cyan
  "#ec4899", // Magenta/Pink
  "#a855f7", // Purple
  "#ef4444", // Red
];

interface EngineStripProps {
  running: boolean;
  fen?: string;
  engines: EngineInfo[];
  activeEngineId: string;
  lines: EngineLine[];
  multiPv: number;
  primaryArrowColor?: string;
  onChangePrimaryArrowColor?: (color: string) => void;
  showPrimaryArrows?: boolean;
  onTogglePrimaryArrows?: () => void;
  pinned?: boolean;
  pinPosition?: "top" | "bottom";
  onTogglePinned?: () => void;
  onSwapAnalysisOrder?: () => void;
  onDragHandleStart?: (e: React.DragEvent) => void;
  onDragHandleEnd?: () => void;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onCardDragOver?: (e: React.DragEvent) => void;
  onCardDragLeave?: (e: React.DragEvent) => void;
  onCardDrop?: (e: React.DragEvent) => void;
  showEvalIndicators: boolean;
  onToggleEvalIndicators: () => void;
  showTablebase: boolean;
  onToggleTablebase: () => void;
  onToggleRunning: () => void;
  onSelectEngine: (id: string) => void;
  onChangeMultiPv: (v: number) => void;
  onOpenManager: () => void;
  onPlayUciMove: (uci: string) => void;
  onInsertEngineLine?: (uciMoves: string[], evalLabel: string) => void;

  // Simultaneous Secondary Comparison Engine
  secondaryEnabled?: boolean;
  secondaryRunning?: boolean;
  secondaryEngineId?: string;
  secondaryLines?: EngineLine[];
  secondaryMultiPv?: number;
  secondaryArrowColor?: string;
  showSecondaryArrows?: boolean;
  onToggleSecondaryEnabled?: () => void;
  onToggleSecondaryRunning?: () => void;
  onSelectSecondaryEngine?: (id: string) => void;
  onChangeSecondaryMultiPv?: (v: number) => void;
  onChangeSecondaryArrowColor?: (color: string) => void;
  onToggleSecondaryArrows?: () => void;
}

type EvalTier = "equal" | "advantage" | "winning";

interface PositionStatus {
  tier: EvalTier;
  label: string;
  detail: string;
}

function getTurnFromFen(fen?: string): "w" | "b" {
  if (!fen) return "w";
  const parts = fen.trim().split(/\s+/);
  return parts[1] === "b" ? "b" : "w";
}

/** Convert an evaluation (White perspective) into centipawns from the side-to-move's perspective */
function evalToMoverCp(ev: Evaluation, turn: "w" | "b"): number {
  const sign = turn === "w" ? 1 : -1;
  if (ev.type === "mate") {
    const whiteMate =
      ev.value > 0
        ? 10000 - Math.min(99, Math.abs(ev.value)) * 10
        : -10000 + Math.min(99, Math.abs(ev.value)) * 10;
    return whiteMate * sign;
  }
  return ev.value * sign;
}

/**
 * Unified evaluation classification used BOTH for the top diagnosis pill
 * and for each MultiPV line's colored dot (1 color = 1 meaning everywhere!):
 *  - Azul (< 0.40)        : Igualdade
 *  - Roxo (0.40 – 1.99)   : Vantagem
 *  - Vermelho (>= 2.00/M) : Posição ganha / Mate
 */
function classifyPositionStatus(ev: Evaluation, isEn = false): PositionStatus {
  if (ev.type === "mate") {
    const side = ev.value > 0 ? (isEn ? "White" : "Brancas") : (isEn ? "Black" : "Pretas");
    const plies = Math.abs(ev.value);
    return {
      tier: "winning",
      label: `Mate · ${side}`,
      detail: isEn
        ? `Winning — mate in ${plies} for ${side}`
        : `Posição ganha — mate em ${plies} para as ${side}`,
    };
  }
  const pawns = Math.abs(ev.value) / 100;
  const side = ev.value >= 0 ? (isEn ? "White" : "Brancas") : (isEn ? "Black" : "Pretas");

  if (pawns >= 2.0) {
    return {
      tier: "winning",
      label: isEn ? `${side} winning` : `${side} ganhas`,
      detail: isEn
        ? `Winning for ${side} (${stringifyEvaluation(ev, true, 2)})`
        : `Posição ganha para as ${side} (${stringifyEvaluation(ev, true, 2)})`,
    };
  }
  if (pawns >= 0.4) {
    const strength =
      pawns >= 1.1
        ? isEn ? "Clear advantage" : "Clara vantagem"
        : isEn ? "Advantage" : "Vantagem";
    return {
      tier: "advantage",
      label: `${strength} · ${side}`,
      detail: isEn
        ? `${strength} for ${side} (${stringifyEvaluation(ev, true, 2)})`
        : `${strength} para as ${side} (${stringifyEvaluation(ev, true, 2)})`,
    };
  }
  return {
    tier: "equal",
    label: isEn ? "Equal" : "Igualdade",
    detail: isEn
      ? `Balanced position (${stringifyEvaluation(ev, true, 2)})`
      : `Posição equilibrada (${stringifyEvaluation(ev, true, 2)})`,
  };
}

/** Tooltip for a candidate line's unified dot (resulting state + drop vs 1st line) */
function buildLineDotTooltip(line: EngineLine, bestLine: EngineLine, idx: number, turn: "w" | "b", isEn = false): string {
  const st = classifyPositionStatus(line.evaluation, isEn);
  if (idx === 0) return `${isEn ? "1st line" : "1ª linha"} · ${st.detail}`;
  const bestCp = evalToMoverCp(bestLine.evaluation, turn);
  const currCp = evalToMoverCp(line.evaluation, turn);
  const lossPawns = Math.max(0, (bestCp - currCp) / 100);
  if (lossPawns >= 20) {
    return isEn
      ? `${st.detail} (misses or allows mate vs 1st line)`
      : `${st.detail} (desperdiça ou permite mate em relação à 1ª linha)`;
  }
  if (lossPawns >= 0.05) {
    return isEn
      ? `${st.detail} (-${lossPawns.toFixed(2)} vs 1st line)`
      : `${st.detail} (-${lossPawns.toFixed(2)} em relação à 1ª linha)`;
  }
  return isEn ? `${st.detail} (same level as 1st line)` : `${st.detail} (mesmo nível da 1ª linha)`;
}

/** Detect forced "Only Move" (Lance Único) when MultiPV >= 2 and 2nd best drops sharply */
function detectOnlyMove(lines: EngineLine[], turn: "w" | "b", isEn = false): { isOnlyMove: boolean; gapPawns: number; reason: string } {
  if (lines.length < 2) return { isOnlyMove: false, gapPawns: 0, reason: "" };
  const best = lines[0];
  const second = lines[1];
  if ((best.depth || 0) < 8) return { isOnlyMove: false, gapPawns: 0, reason: "" };

  const bestCp = evalToMoverCp(best.evaluation, turn);
  const secondCp = evalToMoverCp(second.evaluation, turn);
  const gapPawns = (bestCp - secondCp) / 100;

  if (bestCp <= -250) return { isOnlyMove: false, gapPawns, reason: "" };

  const bestIsWinningMate = best.evaluation.type === "mate" && bestCp > 0;
  const secondIsWinningMate = second.evaluation.type === "mate" && secondCp > 0;
  const secondGetsMated = second.evaluation.type === "mate" && secondCp < 0;

  if (bestIsWinningMate && !secondIsWinningMate) {
    return {
      isOnlyMove: true,
      gapPawns,
      reason: isEn
        ? "Only Move! Only this move forces mate — all other options miss it."
        : "Lance Único! Apenas este lance força o mate — todas as outras opções desperdiçam.",
    };
  }
  if (secondGetsMated && bestCp > -250) {
    return {
      isOnlyMove: true,
      gapPawns,
      reason: isEn
        ? "Only Move! The only move that avoids immediate checkmate."
        : "Lance Único! É a única jogada que evita levar mate imediato.",
    };
  }
  if (gapPawns >= 1.5) {
    return {
      isOnlyMove: true,
      gapPawns,
      reason: isEn
        ? `Only Move! Only this move works — the 2nd best option drops ${gapPawns.toFixed(2)} pawns.`
        : `Lance Único! Só esta jogada funciona — a 2ª melhor opção perde ${gapPawns.toFixed(2)} peões.`,
    };
  }
  return { isOnlyMove: false, gapPawns, reason: "" };
}

export const EngineStrip: React.FC<EngineStripProps> = ({
  running,
  fen,
  engines,
  activeEngineId,
  lines,
  multiPv,
  primaryArrowColor = "#1d74e8",
  onChangePrimaryArrowColor,
  showPrimaryArrows = true,
  onTogglePrimaryArrows,
  pinned = true,
  pinPosition = "top",
  onTogglePinned,
  onSwapAnalysisOrder,
  onDragHandleStart,
  onDragHandleEnd,
  isDragging = false,
  isDropTarget = false,
  onCardDragOver,
  onCardDragLeave,
  onCardDrop,
  showEvalIndicators,
  onToggleEvalIndicators,
  showTablebase,
  onToggleTablebase,
  onToggleRunning,
  onSelectEngine,
  onChangeMultiPv,
  onOpenManager,
  onPlayUciMove,
  onInsertEngineLine,
  secondaryEnabled = false,
  secondaryRunning = false,
  secondaryEngineId = "",
  secondaryLines = [],
  secondaryMultiPv = 2,
  secondaryArrowColor = "#f59e0b",
  showSecondaryArrows = true,
  onToggleSecondaryEnabled,
  onToggleSecondaryRunning,
  onSelectSecondaryEngine,
  onChangeSecondaryMultiPv,
  onChangeSecondaryArrowColor,
  onToggleSecondaryArrows,
}) => {
  const { isEn, tr } = useI18n();
  const [showLegend, setShowLegend] = useState(false);
  const [showPriColorPicker, setShowPriColorPicker] = useState(false);
  const [showSecColorPicker, setShowSecColorPicker] = useState(false);
  const legendRef = useRef<HTMLDivElement | null>(null);
  const priColorRef = useRef<HTMLDivElement | null>(null);
  const secColorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showLegend && !showPriColorPicker && !showSecColorPicker) return;
    const onDocDown = (e: MouseEvent) => {
      if (showLegend && legendRef.current && !legendRef.current.contains(e.target as Node)) {
        setShowLegend(false);
      }
      if (showPriColorPicker && priColorRef.current && !priColorRef.current.contains(e.target as Node)) {
        setShowPriColorPicker(false);
      }
      if (showSecColorPicker && secColorRef.current && !secColorRef.current.contains(e.target as Node)) {
        setShowSecColorPicker(false);
      }
    };
    window.addEventListener("mousedown", onDocDown);
    return () => window.removeEventListener("mousedown", onDocDown);
  }, [showLegend, showPriColorPicker, showSecColorPicker]);

  const topLine = lines[0];
  const secTopLine = secondaryLines[0];
  const turn = getTurnFromFen(fen);
  const status = running && topLine ? classifyPositionStatus(topLine.evaluation, isEn) : null;
  const onlyMove =
    running && showEvalIndicators && lines.length >= 2
      ? detectOnlyMove(lines, turn, isEn)
      : { isOnlyMove: false, gapPawns: 0, reason: "" };

  const formatNps = (nps?: number) =>
    nps
      ? nps >= 1_000_000
        ? `${(nps / 1_000_000).toFixed(1)}M n/s`
        : `${Math.round(nps / 1000)}k n/s`
      : "";

  const npsText = formatNps(topLine?.nps);
  const secNpsText = formatNps(secTopLine?.nps);

  const pinClass = pinned ? (pinPosition === "bottom" ? "pinned-bottom" : "pinned-top") : "";
  const dndClass = `${isDragging ? "is-dragging" : ""} ${isDropTarget ? "drop-over" : ""}`.trim();

  return (
    <div
      className={`engine-card ${pinClass} ${dndClass}`.trim()}
      onDragOver={onCardDragOver}
      onDragLeave={onCardDragLeave}
      onDrop={onCardDrop}
    >
      {/* Row 1: Primary Engine Controls — ALWAYS a single clean horizontal line */}
      <div className="engine-header-row">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flex: "1 1 auto",
            minWidth: 0,
            flexWrap: "nowrap",
          }}
        >
          {onDragHandleStart && (
            <span
              className="analysis-drag-handle"
              draggable
              onDragStart={onDragHandleStart}
              onDragEnd={onDragHandleEnd}
              onDoubleClick={onSwapAnalysisOrder}
              title={tr(
                "Arraste para trocar Engine e Lances de lugar (duplo clique inverte)",
                "Drag to swap Engine and Moves order (double-click to toggle)"
              )}
            >
              <GripVertical size={13} />
            </span>
          )}

          <button
            className={`btn btn-sm ${running ? "btn-primary" : ""}`}
            style={{ flexShrink: 0, whiteSpace: "nowrap" }}
            onClick={onToggleRunning}
            title={
              running
                ? tr("Pausar análise em tempo real", "Pause live engine analysis")
                : tr("Iniciar análise em tempo real", "Start live engine analysis")
            }
          >
            {running ? <Pause size={13} /> : <Play size={13} />}
            {running ? tr("Engine Ativa", "Engine Active") : tr("Analisar", "Analyze")}
          </button>

          <select
            value={activeEngineId}
            onChange={(e) => onSelectEngine(e.target.value)}
            style={{ flex: "1 1 90px", minWidth: 80, maxWidth: 210, padding: "4px 7px", fontSize: 11.5 }}
            title={tr("Selecionar engine principal", "Select primary engine")}
          >
            {engines.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>

          <select
            value={multiPv}
            onChange={(e) => onChangeMultiPv(Number(e.target.value))}
            style={{ padding: "4px 6px", fontSize: 11.5, flexShrink: 0 }}
            title={tr("Número de linhas (MultiPV)", "Number of lines (MultiPV)")}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? tr("linha", "line") : tr("linhas", "lines")}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {running && topLine && !showEvalIndicators && (
            <span className="mono" style={{ fontSize: 11, color: "var(--text-secondary)", marginRight: 2, whiteSpace: "nowrap" }}>
              d{topLine.depth}
              {npsText ? ` · ${npsText}` : ""}
            </span>
          )}

          {/* Primary arrow color dot + visibility toggle when comparing 2 engines */}
          {secondaryEnabled && (
            <div ref={priColorRef} style={{ position: "relative" }}>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                style={{ padding: "3px 5px" }}
                onClick={() => setShowPriColorPicker((v) => !v)}
                title={tr("Cor das setas da Engine Principal", "Primary Engine arrow color")}
              >
                <span
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: "50%",
                    background: primaryArrowColor,
                    border: "1px solid rgba(255,255,255,0.45)",
                    display: "inline-block",
                    opacity: showPrimaryArrows ? 1 : 0.35,
                  }}
                />
              </button>
              {showPriColorPicker && (
                <div
                  style={{
                    position: "absolute",
                    right: 0,
                    top: "calc(100% + 4px)",
                    zIndex: 60,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: 8,
                    padding: 8,
                    boxShadow: "var(--shadow-lg)",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  {ARROW_COLOR_PRESETS.map((hex) => (
                    <button
                      key={`pri-${hex}`}
                      type="button"
                      onClick={() => {
                        onChangePrimaryArrowColor?.(hex);
                        setShowPriColorPicker(false);
                      }}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: "50%",
                        background: hex,
                        border:
                          primaryArrowColor.toLowerCase() === hex.toLowerCase()
                            ? "2px solid var(--text-primary)"
                            : "1px solid rgba(255,255,255,0.3)",
                        cursor: "pointer",
                        padding: 0,
                      }}
                      title={hex}
                    />
                  ))}
                  <input
                    type="color"
                    value={primaryArrowColor}
                    onChange={(e) => onChangePrimaryArrowColor?.(e.target.value)}
                    style={{ width: 22, height: 22, padding: 0, border: "none", background: "transparent", cursor: "pointer" }}
                    title={tr("Escolher cor personalizada", "Pick custom color")}
                  />
                </div>
              )}
            </div>
          )}

          {secondaryEnabled && onTogglePrimaryArrows && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ padding: "3px 5px" }}
              onClick={onTogglePrimaryArrows}
              title={
                showPrimaryArrows
                  ? tr("Ocultar setas da Engine Principal", "Hide Primary Engine arrows")
                  : tr("Mostrar setas da Engine Principal", "Show Primary Engine arrows")
              }
            >
              {showPrimaryArrows ? <Eye size={12} /> : <EyeOff size={12} />}
            </button>
          )}

          {/* Discreet colorless Pin button (ON by default) */}
          {onTogglePinned && (
            <button
              type="button"
              className={`engine-pin-btn ${pinned ? "pinned" : ""}`}
              onClick={onTogglePinned}
              title={
                pinned
                  ? tr("Engine fixada (clique para desafixar e rolar junto com os lances)", "Engine pinned (click to unpin and scroll with moves)")
                  : tr("Engine desafixada (clique para fixar na tela)", "Engine unpinned (click to pin in view)")
              }
            >
              {pinned ? <Pin size={13} /> : <PinOff size={13} />}
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Clean aligned Analysis Tools Bar */}
      <div className="engine-tools-row">
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn btn-sm ${showTablebase ? "btn-active" : "btn-ghost"}`}
            style={{ padding: "3px 7px", fontSize: 11 }}
            onClick={onToggleTablebase}
            title={
              showTablebase
                ? tr("Ocultar Syzygy Tablebase (evita spoiler ao estudar finais)", "Hide Syzygy Tablebase (avoids spoilers when studying endgames)")
                : tr("Ativar Syzygy Tablebase para finais com ≤ 7 peças", "Enable Syzygy Tablebase for endgames with ≤ 7 pieces")
            }
          >
            <Crown size={12} />
            Tablebase
          </button>

          <button
            type="button"
            className={`btn btn-sm ${showEvalIndicators ? "btn-active" : "btn-ghost"}`}
            style={{ padding: "3px 7px", fontSize: 11 }}
            onClick={onToggleEvalIndicators}
            title={
              showEvalIndicators
                ? tr("Ocultar indicadores visuais (selo de estado, bolinhas nas linhas e selo 1)", "Hide visual indicators (status badge, line dots, and badge 1)")
                : tr("Mostrar indicadores visuais (selo de estado, bolinhas nas linhas e selo 1)", "Show visual indicators (status badge, line dots, and badge 1)")
            }
          >
            {showEvalIndicators ? <Eye size={12} /> : <EyeOff size={12} />}
            {tr("Cores", "Colors")}
          </button>

          <div ref={legendRef} style={{ position: "relative" }}>
            <button
              type="button"
              className={`btn btn-sm btn-ghost ${showLegend ? "btn-active" : ""}`}
              style={{ padding: "3px 6px" }}
              onClick={() => setShowLegend((v) => !v)}
              title={tr("Legenda das cores de avaliação e do selo de Lance Único", "Evaluation colors and Only-Move badge legend")}
            >
              <HelpCircle size={13} />
            </button>

            {showLegend && (
              <div className="engine-legend-popover" style={{ left: 0, right: "auto" }}>
                <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 7, color: "var(--text-primary)" }}>
                  {tr("Legenda da Avaliação em Tempo Real", "Live Evaluation Legend")}
                </div>

                <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-muted)", marginBottom: 4 }}>
                  {tr("CORES DO SELO E DAS BOLINHAS DAS LINHAS", "STATUS BADGE AND LINE DOT COLORS")}
                </div>
                <div className="engine-legend-list">
                  <div className="engine-legend-item">
                    <span className="engine-line-dot tier-equal" />
                    <span>
                      <strong>{tr("Azul", "Blue")}</strong> — {tr("Igualdade", "Equal")} (<span className="mono">-0.39</span> {tr("a", "to")} <span className="mono">+0.39</span>)
                    </span>
                  </div>
                  <div className="engine-legend-item">
                    <span className="engine-line-dot tier-advantage" />
                    <span>
                      <strong>{tr("Roxo", "Purple")}</strong> — {tr("Vantagem", "Advantage")} (<span className="mono">0.40</span> {tr("a", "to")} <span className="mono">1.99</span>)
                    </span>
                  </div>
                  <div className="engine-legend-item">
                    <span className="engine-line-dot tier-winning" />
                    <span>
                      <strong>{tr("Vermelho", "Red")}</strong> — {tr("Posição ganha", "Winning")} (<span className="mono">≥ 2.00</span> {tr("ou Mate", "or Mate")})
                    </span>
                  </div>
                </div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 5, lineHeight: 1.35 }}>
                  {tr(
                    "A bolinha ao lado de cada linha mostra o estado da posição que aquele lance produz.",
                    "The dot next to each line shows the resulting position state produced by that move."
                  )}
                </div>

                <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-muted)", margin: "9px 0 4px" }}>
                  {tr("LANCE ÚNICO (POSIÇÃO CRÍTICA)", "ONLY MOVE (CRITICAL POSITION)")}
                </div>
                <div className="engine-legend-item">
                  <span className="engine-only-move-badge sm" aria-hidden="true">1</span>
                  <span>
                    <strong>{tr("Selo 1", "Badge 1")}</strong> —{" "}
                    {tr(
                      "Apenas o 1º lance mantém ou ganha a posição; a 2ª melhor opção cai ≥ 1,50 peões (ou perde o mate).",
                      "Only the 1st move holds or wins; the 2nd best alternative drops ≥ 1.50 pawns (or misses mate)."
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>

          {onToggleSecondaryEnabled && (
            <button
              type="button"
              className={`btn btn-sm ${secondaryEnabled ? "btn-active" : "btn-ghost"}`}
              style={{ padding: "3px 7px", fontSize: 11 }}
              onClick={onToggleSecondaryEnabled}
              title={
                secondaryEnabled
                  ? tr("Fechar 2ª Engine de Comparação", "Close 2nd Comparison Engine")
                  : tr("Comparar com uma 2ª Engine simultânea (com cor de seta diferente)", "Compare with a 2nd simultaneous engine (with distinct arrow color)")
              }
            >
              <GitCompareArrows size={12} />
              {tr("Comparar", "Compare")}
            </button>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          {onSwapAnalysisOrder && (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              style={{ padding: "3px 6px", fontSize: 11 }}
              onClick={onSwapAnalysisOrder}
              title={
                pinPosition === "top"
                  ? tr("Mover painel da Engine para baixo dos Lances", "Move Engine panel below Moves")
                  : tr("Mover painel da Engine para cima dos Lances", "Move Engine panel above Moves")
              }
            >
              <ArrowUpDown size={12} />
            </button>
          )}

          <button
            className="btn btn-sm"
            style={{ padding: "3px 8px", fontSize: 11 }}
            onClick={onOpenManager}
            title={tr("Baixar ou importar engines UCI", "Download or import UCI engines")}
          >
            <Settings2 size={12} /> Engines
          </button>
        </div>
      </div>

      {/* Dedicated Non-Overlapping Status & Depth Strip (toggleable via Cores) */}
      {running && topLine && status && showEvalIndicators && (
        <div className="engine-status-bar">
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
            <span className={`engine-status-pill tier-${status.tier}`} title={status.detail}>
              <span className={`engine-status-dot tier-${status.tier}`} />
              {status.label}
            </span>
            {onlyMove.isOnlyMove && (
              <span className="engine-only-move-pill" title={onlyMove.reason}>
                <span className="engine-only-move-badge sm" aria-hidden="true">1</span>
                {tr("Lance Único", "Only Move")}
              </span>
            )}
          </div>
          <span className="mono" style={{ fontSize: 11, color: "var(--text-secondary)", flexShrink: 0 }}>
            d{topLine.depth}
            {npsText ? ` · ${npsText}` : ""}
          </span>
        </div>
      )}

      {running ? (
        lines.length === 0 ? (
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", padding: "3px 4px" }}>
            {tr("Calculando posição...", "Calculating position...")}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {lines.slice(0, multiPv).map((line, lineIdx) => {
              const whiteBetter = line.evaluation.value >= 0;
              const lineStatus = classifyPositionStatus(line.evaluation, isEn);
              const showOnlyBadge = showEvalIndicators && lineIdx === 0 && onlyMove.isOnlyMove;

              return (
                <div
                  key={line.id}
                  className={`engine-line-row ${showOnlyBadge ? "only-move-row" : ""}`}
                >
                  {showEvalIndicators && (
                    showOnlyBadge ? (
                      <span
                        className="engine-only-move-badge"
                        title={onlyMove.reason}
                        aria-label={tr("Lance Único", "Only Move")}
                      >
                        1
                      </span>
                    ) : (
                      <span
                        className={`engine-line-dot tier-${lineStatus.tier}`}
                        title={topLine ? buildLineDotTooltip(line, topLine, lineIdx, turn, isEn) : lineStatus.detail}
                      />
                    )
                  )}

                  <span className={`engine-eval-chip ${whiteBetter ? "white" : "black"}`}>
                    {stringifyEvaluation(line.evaluation, true, 2)}
                  </span>

                  <div
                    className="mono"
                    style={{
                      display: "flex",
                      gap: 6,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      flex: 1,
                    }}
                  >
                    {line.moves.map((m, idx) => (
                      <span
                        key={`${line.id}-${idx}`}
                        onClick={idx === 0 ? () => onPlayUciMove(m.uci) : undefined}
                        style={{
                          cursor: idx === 0 ? "pointer" : "default",
                          fontWeight: idx === 0 ? 700 : 400,
                          color: idx === 0 ? "var(--accent)" : "var(--text-primary)",
                        }}
                        title={idx === 0 ? tr("Clique para jogar este lance", "Click to play this move") : undefined}
                      >
                        {m.san}
                      </span>
                    ))}
                  </div>
                  {onInsertEngineLine && line.moves.length > 0 && (
                    <button
                      className="btn btn-sm btn-ghost"
                      style={{ padding: "1px 5px", fontSize: 10.5, flexShrink: 0 }}
                      onClick={() =>
                        onInsertEngineLine(
                          line.moves.slice(0, 6).map((m) => m.uci),
                          `${stringifyEvaluation(line.evaluation, true, 2)} (d${line.depth})`
                        )
                      }
                      title={tr("Inserir os próximos lances desta linha como variante na notação", "Insert next moves of this line as a variation in the notation")}
                    >
                      <CornerDownRight size={11} /> {tr("Inserir", "Insert")}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 11.5,
            color: "var(--text-muted)",
          }}
        >
          <Cpu size={13} />{" "}
          {isEn ? (
            <>
              Click <strong>Analyze</strong> to enable real-time evaluation and the eval bar.
            </>
          ) : (
            <>
              Clique em <strong>Analisar</strong> para ativar a avaliação em tempo real e a barrinha lateral.
            </>
          )}
        </div>
      )}

      {/* Simultaneous 2nd Comparison Engine Panel */}
      {secondaryEnabled && (
        <div
          style={{
            marginTop: 6,
            paddingTop: 7,
            paddingLeft: 8,
            borderTop: "1px solid var(--border-subtle)",
            borderLeft: `3px solid ${secondaryArrowColor}`,
            borderRadius: "0 6px 6px 0",
            display: "flex",
            flexDirection: "column",
            gap: 5,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 5,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 5, flex: "1 1 180px", minWidth: 0, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn btn-sm ${secondaryRunning ? "btn-primary" : ""}`}
                style={{
                  padding: "3px 8px",
                  fontSize: 11,
                  ...(secondaryRunning
                    ? { background: secondaryArrowColor, borderColor: secondaryArrowColor, color: "#0f172a" }
                    : {}),
                }}
                onClick={onToggleSecondaryRunning}
                title={
                  secondaryRunning
                    ? tr("Pausar 2ª engine", "Pause 2nd engine")
                    : tr("Iniciar 2ª engine em paralelo", "Start 2nd engine in parallel")
                }
              >
                {secondaryRunning ? <Pause size={12} /> : <Play size={12} />}
                {secondaryRunning ? tr("2ª Ativa", "2nd Active") : tr("2ª Engine", "2nd Engine")}
              </button>

              <select
                value={secondaryEngineId}
                onChange={(e) => onSelectSecondaryEngine?.(e.target.value)}
                style={{ flex: "1 1 100px", minWidth: 95, maxWidth: 195, padding: "3px 6px", fontSize: 11 }}
                title={tr("Selecionar 2ª engine de comparação", "Select 2nd comparison engine")}
              >
                {engines.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>

              <select
                value={secondaryMultiPv}
                onChange={(e) => onChangeSecondaryMultiPv?.(Number(e.target.value))}
                style={{ padding: "3px 5px", fontSize: 11, flexShrink: 0 }}
                title={tr("Linhas da 2ª engine (MultiPV)", "2nd engine lines (MultiPV)")}
              >
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? tr("linha", "line") : tr("linhas", "lines")}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
              {secondaryRunning && secTopLine && (
                <span className="mono" style={{ fontSize: 10.5, color: "var(--text-secondary)", marginRight: 2 }}>
                  d{secTopLine.depth}
                  {secNpsText ? ` · ${secNpsText}` : ""}
                </span>
              )}

              {/* Arrow color swatch picker */}
              <div ref={secColorRef} style={{ position: "relative" }}>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "3px 5px" }}
                  onClick={() => setShowSecColorPicker((v) => !v)}
                  title={tr("Cor das setas da 2ª engine", "2nd engine arrow color")}
                >
                  <span
                    style={{
                      width: 11,
                      height: 11,
                      borderRadius: "50%",
                      background: secondaryArrowColor,
                      border: "1px solid rgba(255,255,255,0.45)",
                      display: "inline-block",
                    }}
                  />
                </button>
                {showSecColorPicker && (
                  <div
                    style={{
                      position: "absolute",
                      right: 0,
                      top: "calc(100% + 4px)",
                      zIndex: 60,
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: 8,
                      padding: 8,
                      boxShadow: "var(--shadow-lg)",
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    {ARROW_COLOR_PRESETS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => {
                          onChangeSecondaryArrowColor?.(hex);
                          setShowSecColorPicker(false);
                        }}
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: "50%",
                          background: hex,
                          border:
                            secondaryArrowColor.toLowerCase() === hex.toLowerCase()
                              ? "2px solid var(--text-primary)"
                              : "1px solid rgba(255,255,255,0.3)",
                          cursor: "pointer",
                          padding: 0,
                        }}
                        title={hex}
                      />
                    ))}
                    <input
                      type="color"
                      value={secondaryArrowColor}
                      onChange={(e) => onChangeSecondaryArrowColor?.(e.target.value)}
                      style={{ width: 22, height: 22, padding: 0, border: "none", background: "transparent", cursor: "pointer" }}
                      title={tr("Escolher cor personalizada", "Pick custom color")}
                    />
                  </div>
                )}
              </div>

              {onToggleSecondaryArrows && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "3px 5px" }}
                  onClick={onToggleSecondaryArrows}
                  title={
                    showSecondaryArrows
                      ? tr("Ocultar setas da 2ª engine", "Hide 2nd engine arrows")
                      : tr("Mostrar setas da 2ª engine", "Show 2nd engine arrows")
                  }
                >
                  {showSecondaryArrows ? <Eye size={12} /> : <EyeOff size={12} />}
                </button>
              )}

              {onToggleSecondaryEnabled && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "2px 4px" }}
                  onClick={onToggleSecondaryEnabled}
                  title={tr("Fechar 2ª engine", "Close 2nd engine")}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {secondaryRunning ? (
            secondaryLines.length === 0 ? (
              <div style={{ fontSize: 11, color: "var(--text-muted)", padding: "2px 4px" }}>
                {tr("Calculando na 2ª engine...", "Calculating on 2nd engine...")}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                {secondaryLines.slice(0, secondaryMultiPv).map((line, lineIdx) => {
                  const whiteBetter = line.evaluation.value >= 0;
                  const lineStatus = classifyPositionStatus(line.evaluation, isEn);
                  return (
                    <div key={`sec-${line.id}`} className="engine-line-row">
                      {showEvalIndicators && (
                        <span
                          className={`engine-line-dot tier-${lineStatus.tier}`}
                          title={secTopLine ? buildLineDotTooltip(line, secTopLine, lineIdx, turn, isEn) : lineStatus.detail}
                        />
                      )}
                      <span
                        className={`engine-eval-chip ${whiteBetter ? "white" : "black"}`}
                        style={{ boxShadow: `inset 2px 0 0 ${secondaryArrowColor}` }}
                      >
                        {stringifyEvaluation(line.evaluation, true, 2)}
                      </span>
                      <div
                        className="mono"
                        style={{
                          display: "flex",
                          gap: 6,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          flex: 1,
                        }}
                      >
                        {line.moves.map((m, idx) => (
                          <span
                            key={`sec-${line.id}-${idx}`}
                            onClick={idx === 0 ? () => onPlayUciMove(m.uci) : undefined}
                            style={{
                              cursor: idx === 0 ? "pointer" : "default",
                              fontWeight: idx === 0 ? 700 : 400,
                              color: idx === 0 ? secondaryArrowColor : "var(--text-primary)",
                            }}
                            title={idx === 0 ? tr("Clique para jogar este lance", "Click to play this move") : undefined}
                          >
                            {m.san}
                          </span>
                        ))}
                      </div>
                      {onInsertEngineLine && line.moves.length > 0 && (
                        <button
                          className="btn btn-sm btn-ghost"
                          style={{ padding: "1px 5px", fontSize: 10.5, flexShrink: 0 }}
                          onClick={() =>
                            onInsertEngineLine(
                              line.moves.slice(0, 6).map((m) => m.uci),
                              `${line.engineName ? `${line.engineName} ` : ""}${stringifyEvaluation(line.evaluation, true, 2)} (d${line.depth})`
                            )
                          }
                          title={tr("Inserir esta linha como variante na notação", "Insert this line as a variation in the notation")}
                        >
                          <CornerDownRight size={11} /> {tr("Inserir", "Insert")}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div style={{ fontSize: 11, color: "var(--text-muted)", paddingLeft: 2 }}>
              {tr(
                "Clique em 2ª Engine para rodar em paralelo e comparar setas no tabuleiro.",
                "Click 2nd Engine to run in parallel and compare arrows on the board."
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
