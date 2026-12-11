import React, { useEffect, useRef, useState } from "react";
import { CornerDownRight, Cpu, Eye, EyeOff, HelpCircle, Pause, Play, Settings2 } from "lucide-react";
import { EngineInfo, EngineLine, Evaluation, stringifyEvaluation } from "@basychess/shared";

interface EngineStripProps {
  running: boolean;
  fen?: string;
  engines: EngineInfo[];
  activeEngineId: string;
  lines: EngineLine[];
  multiPv: number;
  showEvalIndicators: boolean;
  onToggleEvalIndicators: () => void;
  onToggleRunning: () => void;
  onSelectEngine: (id: string) => void;
  onChangeMultiPv: (v: number) => void;
  onOpenManager: () => void;
  onPlayUciMove: (uci: string) => void;
  onInsertEngineLine?: (uciMoves: string[], evalLabel: string) => void;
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
function classifyPositionStatus(ev: Evaluation): PositionStatus {
  if (ev.type === "mate") {
    const side = ev.value > 0 ? "Brancas" : "Pretas";
    const plies = Math.abs(ev.value);
    return {
      tier: "winning",
      label: `Mate · ${side}`,
      detail: `Posição ganha — mate em ${plies} para as ${side}`,
    };
  }
  const pawns = Math.abs(ev.value) / 100;
  const side = ev.value >= 0 ? "Brancas" : "Pretas";

  if (pawns >= 2.0) {
    return {
      tier: "winning",
      label: `${side} ganhas`,
      detail: `Posição ganha para as ${side} (${stringifyEvaluation(ev, true, 2)})`,
    };
  }
  if (pawns >= 0.4) {
    const strength = pawns >= 1.1 ? "Clara vantagem" : "Vantagem";
    return {
      tier: "advantage",
      label: `${strength} · ${side}`,
      detail: `${strength} para as ${side} (${stringifyEvaluation(ev, true, 2)})`,
    };
  }
  return {
    tier: "equal",
    label: "Igualdade",
    detail: `Posição equilibrada (${stringifyEvaluation(ev, true, 2)})`,
  };
}

/** Tooltip for a candidate line's unified dot (resulting state + drop vs 1st line) */
function buildLineDotTooltip(line: EngineLine, bestLine: EngineLine, idx: number, turn: "w" | "b"): string {
  const st = classifyPositionStatus(line.evaluation);
  if (idx === 0) return `1ª linha · ${st.detail}`;
  const bestCp = evalToMoverCp(bestLine.evaluation, turn);
  const currCp = evalToMoverCp(line.evaluation, turn);
  const lossPawns = Math.max(0, (bestCp - currCp) / 100);
  if (lossPawns >= 20) {
    return `${st.detail} (desperdiça ou permite mate em relação à 1ª linha)`;
  }
  if (lossPawns >= 0.05) {
    return `${st.detail} (-${lossPawns.toFixed(2)} em relação à 1ª linha)`;
  }
  return `${st.detail} (mesmo nível da 1ª linha)`;
}

/** Detect forced "Only Move" (Lance Único) when MultiPV >= 2 and 2nd best drops sharply */
function detectOnlyMove(lines: EngineLine[], turn: "w" | "b"): { isOnlyMove: boolean; gapPawns: number; reason: string } {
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
      reason: "Lance Único! Apenas este lance força o mate — todas as outras opções desperdiçam.",
    };
  }
  if (secondGetsMated && bestCp > -250) {
    return {
      isOnlyMove: true,
      gapPawns,
      reason: "Lance Único! É a única jogada que evita levar mate imediato.",
    };
  }
  if (gapPawns >= 1.5) {
    return {
      isOnlyMove: true,
      gapPawns,
      reason: `Lance Único! Só esta jogada funciona — a 2ª melhor opção perde ${gapPawns.toFixed(2)} peões.`,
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
  showEvalIndicators,
  onToggleEvalIndicators,
  onToggleRunning,
  onSelectEngine,
  onChangeMultiPv,
  onOpenManager,
  onPlayUciMove,
  onInsertEngineLine,
}) => {
  const [showLegend, setShowLegend] = useState(false);
  const legendRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showLegend) return;
    const onDocDown = (e: MouseEvent) => {
      if (legendRef.current && !legendRef.current.contains(e.target as Node)) {
        setShowLegend(false);
      }
    };
    window.addEventListener("mousedown", onDocDown);
    return () => window.removeEventListener("mousedown", onDocDown);
  }, [showLegend]);

  const topLine = lines[0];
  const turn = getTurnFromFen(fen);
  const status = running && topLine ? classifyPositionStatus(topLine.evaluation) : null;
  const onlyMove =
    running && showEvalIndicators && lines.length >= 2
      ? detectOnlyMove(lines, turn)
      : { isOnlyMove: false, gapPawns: 0, reason: "" };

  const npsText = topLine?.nps
    ? topLine.nps >= 1_000_000
      ? `${(topLine.nps / 1_000_000).toFixed(1)}M n/s`
      : `${Math.round(topLine.nps / 1000)}k n/s`
    : "";

  return (
    <div className="engine-card" style={{ position: "relative" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, flex: "1 1 200px", minWidth: 0, flexWrap: "wrap" }}>
          <button
            className={`btn btn-sm ${running ? "btn-primary" : ""}`}
            onClick={onToggleRunning}
            title={running ? "Pausar análise em tempo real" : "Iniciar análise em tempo real"}
          >
            {running ? <Pause size={13} /> : <Play size={13} />}
            {running ? "Engine Ativa" : "Analisar"}
          </button>

          <select
            value={activeEngineId}
            onChange={(e) => onSelectEngine(e.target.value)}
            style={{ flex: "1 1 110px", minWidth: 100, maxWidth: 210, padding: "4px 7px", fontSize: 11.5 }}
            title="Selecionar engine ativa"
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
            title="Número de linhas (MultiPV)"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "linha" : "linhas"}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
          {running && topLine && !showEvalIndicators && (
            <span className="mono" style={{ fontSize: 11, color: "var(--text-secondary)", marginRight: 2 }}>
              d{topLine.depth}
              {npsText ? ` · ${npsText}` : ""}
            </span>
          )}

          <button
            type="button"
            className={`btn btn-sm ${showEvalIndicators ? "btn-active" : "btn-ghost"}`}
            style={{ padding: "3px 7px", fontSize: 11 }}
            onClick={onToggleEvalIndicators}
            title={
              showEvalIndicators
                ? "Ocultar indicadores visuais (selo de estado, bolinhas nas linhas e selo 1)"
                : "Mostrar indicadores visuais (selo de estado, bolinhas nas linhas e selo 1)"
            }
          >
            {showEvalIndicators ? <Eye size={12} /> : <EyeOff size={12} />}
            Cores
          </button>

          <div ref={legendRef} style={{ position: "relative" }}>
            <button
              type="button"
              className={`btn btn-sm btn-ghost ${showLegend ? "btn-active" : ""}`}
              style={{ padding: "3px 6px" }}
              onClick={() => setShowLegend((v) => !v)}
              title="Legenda das cores de avaliação e do selo de Lance Único"
            >
              <HelpCircle size={13} />
            </button>

            {showLegend && (
              <div className="engine-legend-popover">
                <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 7, color: "var(--text-primary)" }}>
                  Legenda da Avaliação em Tempo Real
                </div>

                <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-muted)", marginBottom: 4 }}>
                  CORES DO SELO E DAS BOLINHAS DAS LINHAS
                </div>
                <div className="engine-legend-list">
                  <div className="engine-legend-item">
                    <span className="engine-line-dot tier-equal" />
                    <span>
                      <strong>Azul</strong> — Igualdade (<span className="mono">-0,39</span> a <span className="mono">+0,39</span>)
                    </span>
                  </div>
                  <div className="engine-legend-item">
                    <span className="engine-line-dot tier-advantage" />
                    <span>
                      <strong>Roxo</strong> — Vantagem (<span className="mono">0,40</span> a <span className="mono">1,99</span>)
                    </span>
                  </div>
                  <div className="engine-legend-item">
                    <span className="engine-line-dot tier-winning" />
                    <span>
                      <strong>Vermelho</strong> — Posição ganha (<span className="mono">≥ 2,00</span> ou Mate)
                    </span>
                  </div>
                </div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 5, lineHeight: 1.35 }}>
                  A bolinha ao lado de cada linha mostra o estado da posição que aquele lance produz.
                </div>

                <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-muted)", margin: "9px 0 4px" }}>
                  LANCE ÚNICO (POSIÇÃO CRÍTICA)
                </div>
                <div className="engine-legend-item">
                  <span className="engine-only-move-badge sm" aria-hidden="true">1</span>
                  <span>
                    <strong>Selo 1</strong> — Apenas o 1º lance mantém ou ganha a posição; a 2ª melhor opção cai{" "}
                    <span className="mono">≥ 1,50</span> peões (ou perde o mate).
                  </span>
                </div>
              </div>
            )}
          </div>

          <button className="btn btn-sm" onClick={onOpenManager} title="Baixar ou importar engines UCI">
            <Settings2 size={13} /> Engines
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
                Lance Único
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
            Calculando posição...
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {lines.slice(0, multiPv).map((line, lineIdx) => {
              const whiteBetter = line.evaluation.value >= 0;
              const lineStatus = classifyPositionStatus(line.evaluation);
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
                        aria-label="Lance Único"
                      >
                        1
                      </span>
                    ) : (
                      <span
                        className={`engine-line-dot tier-${lineStatus.tier}`}
                        title={topLine ? buildLineDotTooltip(line, topLine, lineIdx, turn) : lineStatus.detail}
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
                        title={idx === 0 ? "Clique para jogar este lance" : undefined}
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
                      title="Inserir os próximos lances desta linha como variante na notação"
                    >
                      <CornerDownRight size={11} /> Inserir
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
          <Cpu size={13} /> Clique em <strong>Analisar</strong> para ativar a avaliação em tempo real e a barrinha lateral.
        </div>
      )}
    </div>
  );
};
