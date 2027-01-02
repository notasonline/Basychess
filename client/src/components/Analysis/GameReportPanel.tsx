import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Bot,
  Crown,
  Play,
  Save,
  Settings,
  Sparkles,
  Square,
  Swords,
} from "lucide-react";
import {
  BOARD_THEMES,
  CLASSIFICATION_META,
  CLASSIFICATION_ORDER,
  Classification,
  CoachAiSettings,
  CoachBoardVisuals,
  EngineInfo,
  Evaluation,
  GameHeaders,
  GamePhaseKey,
  GamePhaseSideStats,
  GameReport,
  GameReportMoveSummary,
  MoveNode,
  ReportSettings,
  computeGamePhases,
  stringifyEvaluation,
} from "@basychess/shared";
import { NumericInput } from "../Common/NumericInput";
import { MoveCoachCard } from "./MoveCoachCard";
import { useI18n } from "../../i18n";

interface GameReportPanelProps {
  report: GameReport | null;
  moveTree: MoveNode;
  headers: GameHeaders;
  currentNode: MoveNode;
  mainLineNodes: MoveNode[];
  boardThemeId: string;
  pieceSetId: string;
  flipped: boolean;
  engines: EngineInfo[];
  reportSettings: ReportSettings;
  showMoveCoach: boolean;
  showCoachArrows?: boolean;
  coachAi?: CoachAiSettings;
  coachFontSize?: number;
  analyzing: boolean;
  progress: { done: number; total: number };
  onRunReport: () => void;
  onCancelReport: () => void;
  onUpdateReportSettings: (patch: Partial<ReportSettings>) => void;
  onToggleMoveCoach: (enabled: boolean) => void;
  onToggleCoachArrows?: (enabled: boolean) => void;
  onUpdateCoachVisuals?: (visuals: CoachBoardVisuals) => void;
  onChangeCoachFontSize?: (size: number) => void;
  onOpenCoachAiSettings?: () => void;
  onTryBestMove?: (parentNodeId: string, bestUci: string) => void;
  onJumpToPly: (ply: number) => void;
  onSaveReportToGame: () => void;
}

const MINI_FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const MINI_RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

function parseFenPieces(fen: string): Map<string, string> {
  const map = new Map<string, string>();
  const boardPart = (fen || "").trim().split(/\s+/)[0] || "";
  const ranks = boardPart.split("/");
  for (let r = 0; r < 8 && r < ranks.length; r++) {
    let f = 0;
    for (const ch of ranks[r]) {
      if (ch >= "1" && ch <= "8") {
        f += Number(ch);
      } else if (f < 8) {
        const color = ch === ch.toUpperCase() ? "w" : "b";
        map.set(`${MINI_FILES[f]}${8 - r}`, `${color}${ch.toUpperCase()}`);
        f++;
      }
    }
  }
  return map;
}

const MiniPreviewBoard: React.FC<{
  fen: string;
  from?: string;
  to?: string;
  boardThemeId: string;
  pieceSetId: string;
  flipped: boolean;
}> = ({ fen, from, to, boardThemeId, pieceSetId, flipped }) => {
  const theme = useMemo(
    () => BOARD_THEMES.find((t) => t.id === boardThemeId) || BOARD_THEMES[0],
    [boardThemeId]
  );
  const pieces = useMemo(() => parseFenPieces(fen), [fen]);
  const ranks = flipped ? [...MINI_RANKS].reverse() : MINI_RANKS;
  const files = flipped ? [...MINI_FILES].reverse() : MINI_FILES;

  return (
    <div
      style={{
        width: 136,
        height: 136,
        display: "grid",
        gridTemplateColumns: "repeat(8, 1fr)",
        gridTemplateRows: "repeat(8, 1fr)",
        borderRadius: 4,
        overflow: "hidden",
        border: "1px solid rgba(255,255,255,0.14)",
      }}
    >
      {ranks.map((rank) =>
        files.map((file) => {
          const sq = `${file}${rank}`;
          const fNum = MINI_FILES.indexOf(file);
          const rNum = parseInt(rank, 10);
          const isLight = (fNum + rNum) % 2 === 0;
          const isHighlight = sq === from || sq === to;
          const bg = isHighlight
            ? isLight
              ? theme.highlightLight
              : theme.highlightDark
            : isLight
            ? theme.light
            : theme.dark;
          const code = pieces.get(sq);
          return (
            <div
              key={sq}
              style={{
                backgroundColor: bg,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {code && (
                <img
                  src={`/pieces/${pieceSetId}/${code}.svg`}
                  alt=""
                  draggable={false}
                  style={{ width: "90%", height: "90%", display: "block" }}
                />
              )}
            </div>
          );
        })
      )}
    </div>
  );
};

function evalToGraphY(ev?: Evaluation): number {
  if (!ev) return 50;
  if (ev.type === "mate") {
    return ev.value > 0 ? 5 : ev.value < 0 ? 95 : 50;
  }
  const cp = Math.max(-800, Math.min(800, ev.value));
  const norm = 50 - (cp / 800) * 45;
  return Math.max(5, Math.min(95, norm));
}

export const GameReportPanel: React.FC<GameReportPanelProps> = ({
  report,
  moveTree,
  headers,
  currentNode,
  mainLineNodes,
  boardThemeId,
  pieceSetId,
  flipped,
  engines,
  reportSettings,
  showMoveCoach,
  showCoachArrows,
  coachAi,
  coachFontSize,
  analyzing,
  progress,
  onRunReport,
  onCancelReport,
  onUpdateReportSettings,
  onToggleMoveCoach,
  onToggleCoachArrows,
  onUpdateCoachVisuals,
  onChangeCoachFontSize,
  onOpenCoachAiSettings,
  onTryBestMove,
  onJumpToPly,
  onSaveReportToGame,
}) => {
  const { isEn, tr } = useI18n();
  const [showConfig, setShowConfig] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [activeCycle, setActiveCycle] = useState<{
    cls: Classification;
    side: "all" | "w" | "b";
    idx: number;
  } | null>(null);
  const graphWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setActiveCycle(null);
  }, [report?.generatedAt]);

  const movesByClass = useMemo(() => {
    const map: Record<
      Classification,
      { all: GameReportMoveSummary[]; w: GameReportMoveSummary[]; b: GameReportMoveSummary[] }
    > = {} as any;
    for (const cls of CLASSIFICATION_ORDER) {
      map[cls] = { all: [], w: [], b: [] };
    }
    if (report) {
      for (const m of report.moves) {
        if (!m.classification || !map[m.classification]) continue;
        map[m.classification].all.push(m);
        if (m.color === "w") map[m.classification].w.push(m);
        else map[m.classification].b.push(m);
      }
    }
    return map;
  }, [report]);

  const formatMoveShort = (m: GameReportMoveSummary) => {
    const num = Math.ceil(m.ply / 2);
    return `${num}${m.color === "w" ? "." : "..."}${m.san}`;
  };

  const buildMovesTooltip = (list: GameReportMoveSummary[]) => {
    if (list.length === 0) return undefined;
    const preview = list.slice(0, 6).map(formatMoveShort).join(", ");
    const suffix = list.length > 6 ? ` (+${list.length - 6})` : "";
    return `${tr("Clique para navegar", "Click to cycle")}: ${preview}${suffix}`;
  };

  const handleCycleClassification = (cls: Classification, side: "all" | "w" | "b") => {
    const list = movesByClass[cls]?.[side] || [];
    if (list.length === 0) return;

    let nextIdx = 0;
    if (activeCycle && activeCycle.cls === cls && activeCycle.side === side) {
      nextIdx = (activeCycle.idx + 1) % list.length;
    } else {
      const currMatch = list.findIndex((m) => m.ply === currentNode.ply);
      nextIdx = currMatch >= 0 ? (currMatch + 1) % list.length : 0;
    }

    setActiveCycle({ cls, side, idx: nextIdx });
    onJumpToPly(list[nextIdx].ply);
  };

  const nodeByPly = useMemo(() => {
    const map = new Map<number, MoveNode>();
    for (const n of mainLineNodes) map.set(n.ply, n);
    return map;
  }, [mainLineNodes]);

  const phaseSummary = useMemo(() => {
    if (!report) return null;
    if (report.phases) return report.phases;
    return computeGamePhases(
      mainLineNodes.map((n) => n.fen),
      report.moves
    );
  }, [report, mainLineNodes]);

  const buildPhaseSideTooltip = (side: GamePhaseSideStats) => {
    if (side.moveCount === 0 || side.accuracy === null) {
      return tr("Fase não atingida", "Phase not reached");
    }
    const badgeMeta = side.badge ? CLASSIFICATION_META[side.badge] : null;
    const badgeLabel = badgeMeta
      ? isEn
        ? badgeMeta.labelEn
        : badgeMeta.label
      : "";
    const parts: string[] = [
      `${side.moveCount} ${side.moveCount === 1 ? tr("lance", "move") : tr("lances", "moves")}`,
    ];
    if (side.inaccuracies > 0) {
      parts.push(`${side.inaccuracies} ${tr("imprec.", "inacc.")}`);
    }
    if (side.mistakes > 0) {
      parts.push(`${side.mistakes} ${side.mistakes === 1 ? tr("erro", "mistake") : tr("erros", "mistakes")}`);
    }
    if (side.misses > 0) {
      parts.push(`${side.misses} ${side.misses === 1 ? tr("chance perd.", "miss") : tr("chances perd.", "misses")}`);
    }
    if (side.blunders > 0) {
      parts.push(`${side.blunders} ${side.blunders === 1 ? "blunder" : "blunders"}`);
    }
    return `${badgeLabel ? `${badgeLabel} · ` : ""}${side.accuracy.toFixed(1)}% (${parts.join(" · ")})`;
  };

  const selectedMoveInfo = report?.moves.find((m) => m.ply === currentNode.ply);
  const selectedMeta = selectedMoveInfo?.classification
    ? CLASSIFICATION_META[selectedMoveInfo.classification]
    : null;

  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Action Header */}
      <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {analyzing ? (
              <button className="btn btn-danger" onClick={onCancelReport}>
                <Square size={13} /> {tr("Cancelar", "Cancel")} ({pct}%)
              </button>
            ) : (
              <button className="btn btn-primary" onClick={onRunReport}>
                <Play size={13} /> {report ? tr("Reanalisar Partida", "Re-analyze Game") : tr("Gerar Relatório Completo", "Generate Full Report")}
              </button>
            )}

            <button
              className={`btn btn-sm ${showConfig ? "btn-active" : ""}`}
              onClick={() => setShowConfig((v) => !v)}
            >
              <Settings size={13} /> {tr("Configurar Análise", "Analysis Settings")}
            </button>

            {report && !analyzing && !showMoveCoach && (
              <button
                className="btn btn-sm"
                onClick={() => onToggleMoveCoach(true)}
                title={tr("Reativar explicações do Professor", "Re-enable Coach move explanations")}
              >
                <Sparkles size={13} /> {tr("Ativar Professor", "Enable Coach")}
              </button>
            )}
          </div>

          {report && !analyzing && (
            <button className="btn btn-sm btn-blue" onClick={onSaveReportToGame}>
              <Save size={13} /> {tr("Salvar Relatório na Partida", "Save Report to Game")}
            </button>
          )}
        </div>

        {analyzing && (
          <div>
            <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginBottom: 4 }}>
              {tr("Analisando lance", "Analyzing move")} {progress.done} {tr("de", "of")} {progress.total} ({pct}%)...
            </div>
            <div className="progress-bar-track">
              <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {/* Configurable Report Settings */}
        {showConfig && (
          <div
            style={{
              marginTop: 4,
              padding: 10,
              borderRadius: 8,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div className="form-grid">
              <div className="field-group">
                <label>{tr("Engine do Relatório", "Report Engine")}</label>
                <select
                  value={reportSettings.engineId}
                  onChange={(e) => onUpdateReportSettings({ engineId: e.target.value })}
                >
                  {engines.map((e) => (
                    <option key={e.id} value={e.id}>{e.name}</option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label>{tr("Modo de Busca", "Search Mode")}</label>
                <select
                  value={reportSettings.mode}
                  onChange={(e) => onUpdateReportSettings({ mode: e.target.value as "depth" | "movetime" })}
                >
                  <option value="depth">{tr("Por Profundidade (Depth)", "By Depth")}</option>
                  <option value="movetime">{tr("Por Tempo/Lance (ms)", "By Time/Move (ms)")}</option>
                </select>
              </div>
              {reportSettings.mode === "depth" ? (
                <div className="field-group">
                  <label>{tr("Profundidade", "Depth")} ({reportSettings.depth})</label>
                  <NumericInput
                    min={6}
                    max={30}
                    value={reportSettings.depth}
                    onChange={(depth) => onUpdateReportSettings({ depth })}
                    title={tr("Profundidade de busca (6 a 30)", "Search depth (6 to 30)")}
                  />
                </div>
              ) : (
                <div className="field-group">
                  <label>{tr("Tempo por lance (ms)", "Time per move (ms)")}</label>
                  <NumericInput
                    min={100}
                    max={10000}
                    step={100}
                    value={reportSettings.movetimeMs}
                    onChange={(movetimeMs) => onUpdateReportSettings({ movetimeMs })}
                  />
                </div>
              )}
              <div className="field-group">
                <label>{tr("MultiPV (2+ p/ Crítico/Brilhante)", "MultiPV (2+ for Great/Brilliant)")}</label>
                <select
                  value={reportSettings.multiPv}
                  onChange={(e) => onUpdateReportSettings({ multiPv: Number(e.target.value) })}
                >
                  <option value={1}>{tr("1 linha (mais rápido)", "1 line (fastest)")}</option>
                  <option value={2}>{tr("2 linhas (recomendado)", "2 lines (recommended)")}</option>
                  <option value={3}>{tr("3 linhas (alta precisão)", "3 lines (high accuracy)")}</option>
                  <option value={4}>{tr("4 linhas (aprofundado)", "4 lines (deep)")}</option>
                  <option value={5}>{tr("5 linhas (máximo MultiPV)", "5 lines (max MultiPV)")}</option>
                </select>
              </div>
            </div>

            <div className="chip-row">
              <label className={`pill-tag ${reportSettings.includeBrilliant ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={reportSettings.includeBrilliant}
                  onChange={(e) => onUpdateReportSettings({ includeBrilliant: e.target.checked })}
                  style={{ display: "none" }}
                />
                {tr("Detectar Brilhantes (!!)", "Detect Brilliant (!!)")}
              </label>
              <label className={`pill-tag ${reportSettings.includeCritical ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={reportSettings.includeCritical}
                  onChange={(e) => onUpdateReportSettings({ includeCritical: e.target.checked })}
                  style={{ display: "none" }}
                />
                {tr("Detectar Grandes Lances (!)", "Detect Great Moves (!)")}
              </label>
              <label className={`pill-tag ${reportSettings.includeRisky !== false ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={reportSettings.includeRisky !== false}
                  onChange={(e) => onUpdateReportSettings({ includeRisky: e.target.checked })}
                  style={{ display: "none" }}
                />
                {tr("Detectar Interessantes (!?)", "Detect Interesting (!?)")}
              </label>
              <label className={`pill-tag ${reportSettings.includeMiss !== false ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={reportSettings.includeMiss !== false}
                  onChange={(e) => onUpdateReportSettings({ includeMiss: e.target.checked })}
                  style={{ display: "none" }}
                />
                {tr("Detectar Chances Perdidas (✕)", "Detect Misses (✕)")}
              </label>
              <label className={`pill-tag ${reportSettings.includeTheory ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={reportSettings.includeTheory}
                  onChange={(e) => onUpdateReportSettings({ includeTheory: e.target.checked })}
                  style={{ display: "none" }}
                />
                {tr("Classificar Livro / Teoria", "Classify Book / Theory")}
              </label>
              <label className={`pill-tag ${reportSettings.annotatePgnNags ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={reportSettings.annotatePgnNags}
                  onChange={(e) => onUpdateReportSettings({ annotatePgnNags: e.target.checked })}
                  style={{ display: "none" }}
                />
                {tr("Gravar NAGs no PGN", "Write NAGs to PGN")}
              </label>
              <label className={`pill-tag ${reportSettings.annotatePgnComments ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={reportSettings.annotatePgnComments}
                  onChange={(e) => onUpdateReportSettings({ annotatePgnComments: e.target.checked })}
                  style={{ display: "none" }}
                />
                {tr("Adicionar Comentário nos Erros", "Add Comments on Mistakes")}
              </label>
              <label className={`pill-tag ${showMoveCoach ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={showMoveCoach}
                  onChange={(e) => onToggleMoveCoach(e.target.checked)}
                  style={{ display: "none" }}
                />
                {tr("Professor Explicador", "Move Explainer Coach")}
              </label>
              {onOpenCoachAiSettings && (
                <button
                  type="button"
                  className="btn btn-sm btn-blue"
                  onClick={onOpenCoachAiSettings}
                >
                  <Bot size={12} /> {tr("Escolher Professor e IA (Híbrido)", "Choose Coach and AI (Hybrid)")}
                </button>
              )}
            </div>

            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-muted)", marginBottom: 4 }}>
                {tr("LIMIARES DE PERDA DE PONTOS ESPERADOS (AJUSTE FINO)", "EXPECTED POINTS LOSS THRESHOLDS (FINE TUNING)")}
              </div>
              <div className="form-grid">
                {(
                  [
                    ["inaccuracy", tr("Imprecisão (?!)", "Inaccuracy (?!)"), 0.12],
                    ["mistake", tr("Erro (?)", "Mistake (?)"), 0.22],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="field-group">
                    <label>{label}</label>
                    <NumericInput
                      step={0.01}
                      min={0.02}
                      max={0.5}
                      integer={false}
                      value={reportSettings.thresholds[key]}
                      onChange={(val) =>
                        onUpdateReportSettings({
                          thresholds: {
                            ...reportSettings.thresholds,
                            [key]: val,
                          },
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {!report ? (
        <div
          className="card-panel"
          style={{
            textAlign: "center",
            padding: "32px 16px",
            color: "var(--text-secondary)",
          }}
        >
          <Sparkles size={28} style={{ color: "var(--accent)", marginBottom: 8 }} />
          <div style={{ fontWeight: 700, fontSize: 14, color: "var(--text-primary)", marginBottom: 4 }}>
            {tr("Relatório Completo de Partida", "Full Game Report")}
          </div>
          <p style={{ margin: 0, maxWidth: 440, marginInline: "auto", fontSize: 12 }}>
            {tr(
              "Classifica cada lance em Brilhante, Crítico, Melhor, Excelente, Bom, Teoria, Imprecisão, Erro e Blunder — calcula a precisão (%) de ambos jogadores, rating estimado e gráfico interativo.",
              "Classifies every move into Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, and Blunder — computes accuracy (%) for both players, estimated Elo, and an interactive chart."
            )}
          </p>
        </div>
      ) : (
        <>
          {/* Accuracy Summary Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div className="card-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>{tr("BRANCAS", "WHITE")}</div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{headers.White}</div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                  {tr("Elo estimado:", "Estimated Elo:")} <strong className="mono">{report.estimatedElo.white}</strong>
                </div>
              </div>
              <div
                className="mono"
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  padding: "6px 11px",
                  borderRadius: 9,
                  background: "#f1f5f9",
                  color: "#0f172a",
                }}
              >
                {report.whiteAccuracy.toFixed(1)}%
              </div>
            </div>

            <div className="card-panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>{tr("PRETAS", "BLACK")}</div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{headers.Black}</div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                  {tr("Elo estimado:", "Estimated Elo:")} <strong className="mono">{report.estimatedElo.black}</strong>
                </div>
              </div>
              <div
                className="mono"
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  padding: "6px 11px",
                  borderRadius: 9,
                  background: "#1e293b",
                  color: "#f8fafc",
                  border: "1px solid var(--border-strong)",
                }}
              >
                {report.blackAccuracy.toFixed(1)}%
              </div>
            </div>
          </div>

          {/* Coach Tal Move Explainer (or compact fallback when Coach is disabled) */}
          {showMoveCoach ? (
            <MoveCoachCard
              report={report}
              moveTree={moveTree}
              currentNode={currentNode}
              mainLineNodes={mainLineNodes}
              coachAi={coachAi}
              reportEngineId={reportSettings.engineId}
              fontSize={coachFontSize}
              showCoachArrows={showCoachArrows}
              onChangeFontSize={onChangeCoachFontSize}
              onToggleCoachArrows={onToggleCoachArrows}
              onUpdateCoachVisuals={onUpdateCoachVisuals}
              onTryBestMove={onTryBestMove}
              onOpenAiSettings={onOpenCoachAiSettings}
              onDisableCoach={() => onToggleMoveCoach(false)}
            />
          ) : (
            selectedMoveInfo &&
            selectedMeta && (
              <div
                className="card-panel"
                style={{
                  borderColor: selectedMeta.color,
                  background: selectedMeta.bg,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <img src={selectedMeta.icon} alt="" style={{ width: 32, height: 32 }} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 13.5, color: selectedMeta.color }}>
                      {selectedMoveInfo.san} — {isEn ? selectedMeta.labelEn : selectedMeta.label}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--text-primary)" }}>
                      {selectedMoveInfo.bestMoveSan && selectedMoveInfo.bestMoveSan !== selectedMoveInfo.san
                        ? `${tr("Melhor lance era", "Best move was")} ${selectedMoveInfo.bestMoveSan}`
                        : tr("Lance ideal na posição", "Ideal move in this position")}
                      {selectedMoveInfo.evalAfter
                        ? ` · ${tr("Avaliação", "Eval")}: ${stringifyEvaluation(selectedMoveInfo.evalAfter)}`
                        : ""}
                      {selectedMoveInfo.accuracy !== undefined
                        ? ` · ${tr("Precisão", "Accuracy")}: ${selectedMoveInfo.accuracy.toFixed(1)}%`
                        : ""}
                    </div>
                  </div>
                </div>
              </div>
            )
          )}

          {/* Interactive Evaluation Graph (100% full-width edge-to-edge + hover dot + semi-transparent mini-board) */}
          <div className="card-panel" style={{ overflow: "visible" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5 }}>
                <BarChart3 size={13} /> {tr("Gráfico de Avaliação (passe o mouse ou clique em um lance)", "Evaluation Graph (hover or click any move)")}
              </span>
              <span className="mono" style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                {report.engineName} · depth {report.depth}
              </span>
            </div>

            {report.moves.length > 0 && (() => {
              const count = report.moves.length;
              const pts = report.moves.map((m, idx) => {
                const pctX = count === 1 ? 50 : (idx / (count - 1)) * 100;
                const svgX = (pctX / 100) * 600;
                const y = evalToGraphY(m.evalAfter);
                return { idx, pctX, svgX, y, m };
              });
              const poly = `0,100 ${pts.map((p) => `${p.svgX},${p.y}`).join(" ")} 600,100`;
              const line = pts.map((p) => `${p.svgX},${p.y}`).join(" ");
              const hoveredPt = hoveredIdx !== null && pts[hoveredIdx] ? pts[hoveredIdx] : null;
              const hoveredNode = hoveredPt ? nodeByPly.get(hoveredPt.m.ply) : undefined;
              const hoveredMoveNum = hoveredPt ? Math.ceil(hoveredPt.m.ply / 2) : 1;
              const hoveredLabel = hoveredPt
                ? `${hoveredMoveNum}${hoveredPt.m.color === "w" ? "." : "..."} ${hoveredPt.m.san}`
                : "";
              const hoveredEvalText = hoveredPt?.m.evalAfter
                ? stringifyEvaluation(hoveredPt.m.evalAfter)
                : "";
              const clampedTooltipPct = hoveredPt
                ? Math.max(14, Math.min(86, hoveredPt.pctX))
                : 50;

              const midIdx =
                phaseSummary?.middlegameStartPly !== null &&
                phaseSummary?.middlegameStartPly !== undefined
                  ? pts.findIndex((p) => p.m.ply === phaseSummary.middlegameStartPly)
                  : -1;
              const endIdx =
                phaseSummary?.endgameStartPly !== null &&
                phaseSummary?.endgameStartPly !== undefined
                  ? pts.findIndex((p) => p.m.ply === phaseSummary.endgameStartPly)
                  : -1;
              const midPct = midIdx > 0 ? pts[midIdx].pctX : null;
              const endPct = endIdx > 0 ? pts[endIdx].pctX : null;

              const phaseGraphSegments: Array<{
                key: GamePhaseKey;
                label: string;
                startPct: number;
                endPct: number;
              }> = [];
              if (phaseSummary && count >= 4) {
                const op = phaseSummary.phases.opening;
                const mid = phaseSummary.phases.middlegame;
                const end = phaseSummary.phases.endgame;
                if (op.startPly !== null) {
                  phaseGraphSegments.push({
                    key: "opening",
                    label: tr("Abertura", "Opening"),
                    startPct: 0,
                    endPct: midPct ?? endPct ?? 100,
                  });
                }
                if (mid.startPly !== null) {
                  phaseGraphSegments.push({
                    key: "middlegame",
                    label: tr("Meio-jogo", "Middlegame"),
                    startPct: midPct ?? 0,
                    endPct: endPct ?? 100,
                  });
                }
                if (end.startPly !== null) {
                  phaseGraphSegments.push({
                    key: "endgame",
                    label: tr("Final", "Endgame"),
                    startPct: endPct ?? 0,
                    endPct: 100,
                  });
                }
              }

              const resolveIndexFromMouse = (e: React.MouseEvent<HTMLDivElement>) => {
                const el = graphWrapRef.current;
                if (!el) return null;
                const rect = el.getBoundingClientRect();
                if (rect.width <= 0) return null;
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                return Math.round(ratio * (count - 1));
              };

              return (
                <div
                  ref={graphWrapRef}
                  onMouseMove={(e) => {
                    const idx = resolveIndexFromMouse(e);
                    if (idx !== null) setHoveredIdx(idx);
                  }}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={(e) => {
                    const idx = resolveIndexFromMouse(e);
                    if (idx !== null && pts[idx]) onJumpToPly(pts[idx].m.ply);
                  }}
                  style={{
                    position: "relative",
                    width: "100%",
                    height: 112,
                    background: "#1c222c",
                    borderRadius: 7,
                    border: "1px solid var(--border-subtle)",
                    cursor: "pointer",
                    userSelect: "none",
                  }}
                >
                  {/* Full-bleed SVG curve & advantage fill (zero empty side borders!) */}
                  <svg
                    viewBox="0 0 600 100"
                    preserveAspectRatio="none"
                    style={{
                      display: "block",
                      width: "100%",
                      height: "100%",
                      borderRadius: 6,
                    }}
                  >
                    <polygon points={poly} fill="rgba(241, 245, 249, 0.88)" />
                    <line
                      x1={0}
                      y1={50}
                      x2={600}
                      y2={50}
                      stroke="rgba(148, 163, 184, 0.35)"
                      strokeDasharray="4 4"
                      vectorEffect="non-scaling-stroke"
                    />
                    <polyline
                      points={line}
                      fill="none"
                      stroke="#22c55e"
                      strokeWidth={2}
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>

                  {/* Crisp non-distorted HTML overlay for vertical lines & circular dots */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      pointerEvents: "none",
                      overflow: "hidden",
                      borderRadius: 6,
                    }}
                  >
                    {/* Subtle Lichess-style vertical phase dividers (Opening | Middlegame | Endgame) */}
                    {midPct !== null && (
                      <div
                        style={{
                          position: "absolute",
                          left: `${midPct}%`,
                          top: 0,
                          bottom: 0,
                          borderLeft: "1px dashed rgba(203, 213, 225, 0.45)",
                          transform: "translateX(-0.5px)",
                        }}
                      />
                    )}
                    {endPct !== null && (
                      <div
                        style={{
                          position: "absolute",
                          left: `${endPct}%`,
                          top: 0,
                          bottom: 0,
                          borderLeft: "1px dashed rgba(203, 213, 225, 0.45)",
                          transform: "translateX(-0.5px)",
                        }}
                      />
                    )}
                    {phaseGraphSegments.map((seg) => {
                      const widthPct = seg.endPct - seg.startPct;
                      const minWidthPct =
                        seg.key === "endgame" ? 5 : seg.key === "opening" ? 8 : 10;
                      if (widthPct < minWidthPct) return null;
                      const centerPct = Math.max(
                        4,
                        Math.min(96, (seg.startPct + seg.endPct) / 2)
                      );
                      return (
                        <span
                          key={seg.key}
                          className="report-graph-phase-tag"
                          style={{ left: `${centerPct}%` }}
                        >
                          {seg.label}
                        </span>
                      );
                    })}

                    {/* Key classification & current move markers */}
                    {pts.map((p) => {
                      const isCurr = p.m.ply === currentNode.ply;
                      const cMeta = p.m.classification ? CLASSIFICATION_META[p.m.classification] : null;
                      const highlightDot =
                        isCurr ||
                        p.m.classification === "brilliant" ||
                        p.m.classification === "risky" ||
                        p.m.classification === "miss" ||
                        p.m.classification === "blunder" ||
                        p.m.classification === "mistake";
                      if (!isCurr && !highlightDot) return null;
                      const dotSize = isCurr ? 9 : 7;
                      return (
                        <React.Fragment key={p.m.ply}>
                          {isCurr && (
                            <div
                              style={{
                                position: "absolute",
                                left: `${p.pctX}%`,
                                top: 0,
                                bottom: 0,
                                width: 1.5,
                                background: "#38bdf8",
                                transform: "translateX(-50%)",
                              }}
                            />
                          )}
                          <div
                            style={{
                              position: "absolute",
                              left: `${p.pctX}%`,
                              top: `${p.y}%`,
                              width: dotSize,
                              height: dotSize,
                              borderRadius: "50%",
                              background: cMeta?.color || "#38bdf8",
                              border: "1.5px solid #0f172a",
                              transform: "translate(-50%, -50%)",
                              boxSizing: "border-box",
                            }}
                          />
                        </React.Fragment>
                      );
                    })}

                    {/* Hover vertical guide + move dot on ANY hovered move */}
                    {hoveredPt && (
                      <>
                        <div
                          style={{
                            position: "absolute",
                            left: `${hoveredPt.pctX}%`,
                            top: 0,
                            bottom: 0,
                            width: 1,
                            background: "rgba(255, 255, 255, 0.45)",
                            transform: "translateX(-50%)",
                          }}
                        />
                        <div
                          style={{
                            position: "absolute",
                            left: `${hoveredPt.pctX}%`,
                            top: `${hoveredPt.y}%`,
                            width: 11,
                            height: 11,
                            borderRadius: "50%",
                            background: "#ffffff",
                            border: "2px solid #0f172a",
                            boxShadow: "0 0 0 2px rgba(56, 189, 248, 0.75)",
                            transform: "translate(-50%, -50%)",
                            boxSizing: "border-box",
                          }}
                        />
                      </>
                    )}
                  </div>

                  {/* Discreet semi-transparent floating mini-board on hover */}
                  {hoveredPt && hoveredNode && (
                    <div
                      style={{
                        position: "absolute",
                        left: `${clampedTooltipPct}%`,
                        bottom: "calc(100% + 8px)",
                        transform: "translateX(-50%)",
                        pointerEvents: "none",
                        zIndex: 50,
                        background: "rgba(15, 20, 29, 0.84)",
                        backdropFilter: "blur(6px)",
                        border: "1px solid rgba(255, 255, 255, 0.16)",
                        borderRadius: 8,
                        padding: 6,
                        boxShadow: "0 10px 26px rgba(0, 0, 0, 0.48)",
                        opacity: 0.9,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <div
                        className="mono"
                        style={{
                          width: "100%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          fontSize: 11,
                          fontWeight: 700,
                          color: "#f8fafc",
                        }}
                      >
                        <span>{hoveredLabel}</span>
                        <span style={{ color: "#38bdf8" }}>{hoveredEvalText}</span>
                      </div>
                      <MiniPreviewBoard
                        fen={hoveredNode.fen}
                        from={hoveredNode.from}
                        to={hoveredNode.to}
                        boardThemeId={boardThemeId}
                        pieceSetId={pieceSetId}
                        flipped={flipped}
                      />
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Phase Performance Breakdown (Opening / Middlegame / Endgame) */}
          {phaseSummary && (
            <div style={{ border: "1px solid var(--border-subtle)", borderRadius: 9, overflow: "hidden" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{tr("Desempenho por Fase", "Phase Performance")}</th>
                    <th style={{ textAlign: "center" }}>{tr("Brancas", "White")}</th>
                    <th style={{ textAlign: "center" }}>{tr("Pretas", "Black")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      {
                        key: "opening" as GamePhaseKey,
                        label: tr("Abertura", "Opening"),
                        Icon: BookOpen,
                        iconColor: "#d9a066",
                      },
                      {
                        key: "middlegame" as GamePhaseKey,
                        label: tr("Meio-jogo", "Middlegame"),
                        Icon: Swords,
                        iconColor: "#60a5fa",
                      },
                      {
                        key: "endgame" as GamePhaseKey,
                        label: tr("Final", "Endgame"),
                        Icon: Crown,
                        iconColor: "#f59e0b",
                      },
                    ] as const
                  ).map(({ key, label, Icon, iconColor }) => {
                    const item = phaseSummary.phases[key];
                    const reached = item.startPly !== null && item.endPly !== null;
                    const isCurrentPhase =
                      reached &&
                      currentNode.ply >= item.startPly! &&
                      currentNode.ply <= item.endPly!;
                    const moveRangeText =
                      item.startMoveNum !== null && item.endMoveNum !== null
                        ? item.startMoveNum === item.endMoveNum
                          ? `${item.startMoveNum}`
                          : `${item.startMoveNum}–${item.endMoveNum}`
                        : null;

                    const renderSideCell = (side: GamePhaseSideStats) => {
                      if (side.moveCount === 0 || side.accuracy === null) {
                        return (
                          <span
                            style={{ color: "var(--text-muted)", fontSize: 12 }}
                            title={tr("Fase não atingida", "Phase not reached")}
                          >
                            —
                          </span>
                        );
                      }
                      const badgeMeta = side.badge
                        ? CLASSIFICATION_META[side.badge]
                        : null;
                      const pillStyle = {
                        "--phase-badge-color": badgeMeta?.color || "var(--accent)",
                      } as React.CSSProperties;
                      return (
                        <span
                          className="report-phase-pill"
                          style={pillStyle}
                          title={buildPhaseSideTooltip(side)}
                        >
                          {badgeMeta && (
                            <img
                              src={badgeMeta.icon}
                              alt=""
                              style={{ width: 17, height: 17, flexShrink: 0 }}
                            />
                          )}
                          <span style={{ color: badgeMeta?.color || "var(--text-primary)" }}>
                            {side.accuracy.toFixed(1)}%
                          </span>
                        </span>
                      );
                    };

                    return (
                      <tr
                        key={key}
                        className={`report-phase-row ${reached ? "clickable" : ""} ${isCurrentPhase ? "active" : ""}`}
                        onClick={
                          reached && item.startPly !== null
                            ? () => onJumpToPly(item.startPly!)
                            : undefined
                        }
                        title={
                          reached && moveRangeText
                            ? tr(
                                `Ir para o início da fase (${label}: lances ${moveRangeText})`,
                                `Jump to start of phase (${label}: moves ${moveRangeText})`
                              )
                            : tr("Esta partida não chegou a esta fase", "This game did not reach this phase")
                        }
                      >
                        <td>
                          <div className="report-phase-label" style={{ opacity: reached ? 1 : 0.55 }}>
                            <Icon size={15} style={{ color: iconColor, flexShrink: 0 }} />
                            <span>{label}</span>
                            {moveRangeText && (
                              <span className="report-phase-range">{moveRangeText}</span>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: "center" }}>{renderSideCell(item.white)}</td>
                        <td style={{ textAlign: "center" }}>{renderSideCell(item.black)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Classification Breakdown Table */}
          <div style={{ border: "1px solid var(--border-subtle)", borderRadius: 9, overflow: "hidden" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{tr("Classificação", "Classification")}</th>
                  <th style={{ textAlign: "center" }}>{tr("Brancas", "White")}</th>
                  <th style={{ textAlign: "center" }}>{tr("Pretas", "Black")}</th>
                </tr>
              </thead>
              <tbody>
                {CLASSIFICATION_ORDER.map((c) => {
                  const meta = CLASSIFICATION_META[c];
                  const bucket = movesByClass[c];
                  const allList = bucket?.all || [];
                  const wList = bucket?.w || [];
                  const bList = bucket?.b || [];
                  const wCount = report.counts.white[c] || 0;
                  const bCount = report.counts.black[c] || 0;

                  const isAllActive =
                    activeCycle?.cls === c &&
                    activeCycle.side === "all" &&
                    allList[activeCycle.idx]?.ply === currentNode.ply;
                  const isWActive =
                    activeCycle?.cls === c &&
                    activeCycle.side === "w" &&
                    wList[activeCycle.idx]?.ply === currentNode.ply;
                  const isBActive =
                    activeCycle?.cls === c &&
                    activeCycle.side === "b" &&
                    bList[activeCycle.idx]?.ply === currentNode.ply;

                  const cssColor = { "--cls-color": meta.color } as React.CSSProperties;

                  return (
                    <tr key={c} style={{ cursor: "default" }}>
                      <td style={cssColor}>
                        <div
                          className={`report-class-inner ${allList.length > 0 ? "clickable" : ""}`}
                          onClick={
                            allList.length > 0
                              ? () => handleCycleClassification(c, "all")
                              : undefined
                          }
                          title={buildMovesTooltip(allList)}
                        >
                          <img src={meta.icon} alt="" style={{ width: 18, height: 18, flexShrink: 0 }} />
                          <span style={{ color: meta.color }}>
                            {isEn ? meta.labelEn : meta.label}
                          </span>
                          {isAllActive && allList.length > 1 && activeCycle && (
                            <span className="report-cycle-tag">
                              {activeCycle.idx + 1}/{allList.length}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="mono" style={{ textAlign: "center", ...cssColor }}>
                        {wCount > 0 && wList.length > 0 ? (
                          <button
                            type="button"
                            className={`report-count-btn ${isWActive ? "active" : ""}`}
                            style={cssColor}
                            onClick={() => handleCycleClassification(c, "w")}
                            title={buildMovesTooltip(wList)}
                          >
                            <span>{wCount}</span>
                            {isWActive && wList.length > 1 && activeCycle && (
                              <span style={{ fontSize: 10, color: meta.color }}>
                                {activeCycle.idx + 1}/{wList.length}
                              </span>
                            )}
                          </button>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>{wCount}</span>
                        )}
                      </td>
                      <td className="mono" style={{ textAlign: "center", ...cssColor }}>
                        {bCount > 0 && bList.length > 0 ? (
                          <button
                            type="button"
                            className={`report-count-btn ${isBActive ? "active" : ""}`}
                            style={cssColor}
                            onClick={() => handleCycleClassification(c, "b")}
                            title={buildMovesTooltip(bList)}
                          >
                            <span>{bCount}</span>
                            {isBActive && bList.length > 1 && activeCycle && (
                              <span style={{ fontSize: 10, color: meta.color }}>
                                {activeCycle.idx + 1}/{bList.length}
                              </span>
                            )}
                          </button>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>{bCount}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
