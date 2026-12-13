import React from "react";
import { Bot, Clock, Cpu, Flag, Flame, RotateCcw, Swords, X, Zap } from "lucide-react";
import type { EngineInfo } from "@basychess/shared";
import { useI18n } from "../../i18n";

export interface TimeControlPreset {
  id: string;
  label: string;
  labelEn?: string;
  baseSec: number;
  incSec: number;
}

export const TIME_CONTROL_PRESETS: TimeControlPreset[] = [
  { id: "none", label: "Sem relógio", labelEn: "No clock", baseSec: 0, incSec: 0 },
  { id: "1+0", label: "1+0 · Bullet", baseSec: 60, incSec: 0 },
  { id: "2+1", label: "2+1 · Bullet", baseSec: 120, incSec: 1 },
  { id: "3+0", label: "3+0 · Blitz", baseSec: 180, incSec: 0 },
  { id: "3+2", label: "3+2 · Blitz", baseSec: 180, incSec: 2 },
  { id: "5+0", label: "5+0 · Blitz", baseSec: 300, incSec: 0 },
  { id: "5+3", label: "5+3 · Blitz", baseSec: 300, incSec: 3 },
  { id: "10+0", label: "10+0 · Rápida", labelEn: "10+0 · Rapid", baseSec: 600, incSec: 0 },
  { id: "10+5", label: "10+5 · Rápida", labelEn: "10+5 · Rapid", baseSec: 600, incSec: 5 },
  { id: "15+10", label: "15+10 · Rápida", labelEn: "15+10 · Rapid", baseSec: 900, incSec: 10 },
  { id: "30+0", label: "30+0 · Clássica", labelEn: "30+0 · Classical", baseSec: 1800, incSec: 0 },
];

export interface PlayVsEngineState {
  active: boolean;
  userColor: "w" | "b";
  engineId: string;
  maxStrength: boolean;
  elo: number;
  movetimeMs: number;
  timeControlId: string;
  baseSec: number;
  incSec: number;
  whiteTimeMs: number;
  blackTimeMs: number;
  clockStarted: boolean;
  gameOver: boolean;
  premoveEnabled: boolean;
  thinking: boolean;
  statusText?: string;
}

export function formatChessClock(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = clamped / 1000;
  if (totalSec < 20) {
    const whole = Math.floor(totalSec);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:${String(whole).padStart(2, "0")}.${tenths}`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const ELO_PRESETS: Array<{ label: string; labelEn: string; elo: number; max?: boolean }> = [
  { label: "800 · Iniciante", labelEn: "800 · Beginner", elo: 800 },
  { label: "1200 · Casual", labelEn: "1200 · Casual", elo: 1200 },
  { label: "1600 · Clube", labelEn: "1600 · Club", elo: 1600 },
  { label: "2000 · Forte", labelEn: "2000 · Strong", elo: 2000 },
  { label: "2400 · Mestre", labelEn: "2400 · Master", elo: 2400 },
  { label: "2800 · GM", labelEn: "2800 · GM", elo: 2800 },
  { label: "Força Máxima", labelEn: "Max Strength", elo: 3190, max: true },
];

interface TrainingModeBarProps {
  playState: PlayVsEngineState;
  engines: EngineInfo[];
  hasPremoveQueued: boolean;
  onUpdatePlay: (patch: Partial<PlayVsEngineState>) => void;
  onSelectTimeControl: (tc: TimeControlPreset) => void;
  onNewGame: () => void;
  onResign: () => void;
  onStopPlay: () => void;
}

export const TrainingModeBar: React.FC<TrainingModeBarProps> = ({
  playState,
  engines,
  hasPremoveQueued,
  onUpdatePlay,
  onSelectTimeControl,
  onNewGame,
  onResign,
  onStopPlay,
}) => {
  const { isEn, tr } = useI18n();
  if (!playState.active) return null;

  const selectedEngine = engines.find((e) => e.id === playState.engineId) || engines[0];

  return (
    <div
      className="card-panel"
      style={{
        borderColor: "var(--accent)",
        background: "color-mix(in srgb, var(--accent) 10%, var(--bg-panel))",
        display: "flex",
        flexDirection: "column",
        gap: 7,
        padding: "8px 10px",
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          flexWrap: "wrap",
        }}
      >
        <strong
          style={{
            fontSize: 12,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            color: "var(--accent)",
          }}
        >
          <Swords size={14} /> {tr("Jogar vs Engine", "Play vs Engine")}
          <span className="pill-tag active" style={{ cursor: "default", fontSize: 10.5 }}>
            {playState.maxStrength ? (
              <>
                <Flame size={10} /> {tr("Força Máxima", "Max Strength")}
              </>
            ) : (
              `${playState.elo} Elo`
            )}
          </span>
          {playState.thinking && (
            <span style={{ fontSize: 11, fontWeight: 500, color: "var(--text-secondary)" }}>
              · <Bot size={12} style={{ verticalAlign: "middle" }} /> {tr("Pensando...", "Thinking...")}
            </span>
          )}
          {hasPremoveQueued && (
            <span
              className="pill-tag"
              style={{
                cursor: "default",
                fontSize: 10,
                borderColor: "rgba(239, 68, 68, 0.5)",
                color: "#f87171",
              }}
            >
              {tr("Pré-move pronto (botão dir. cancela)", "Premove queued (right-click to cancel)")}
            </span>
          )}
        </strong>

        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
          <select
            value={playState.userColor}
            onChange={(e) => onUpdatePlay({ userColor: e.target.value as "w" | "b" })}
            style={{ fontSize: 11, padding: "2px 6px" }}
            title={tr("Escolha com qual cor você joga", "Choose which side you play")}
          >
            <option value="w">{tr("Você: Brancas", "You: White")}</option>
            <option value="b">{tr("Você: Pretas", "You: Black")}</option>
          </select>
          <button
            className="btn btn-sm"
            onClick={onNewGame}
            title={tr("Iniciar nova partida real do lance 1 com relógio zerado", "Start a fresh game from move 1 with reset clock")}
          >
            <RotateCcw size={11} /> {tr("Nova", "New")}
          </button>
          {!playState.gameOver && (
            <button
              className="btn btn-sm"
              onClick={onResign}
              title={tr("Abandonar partida atual", "Resign current game")}
            >
              <Flag size={11} /> {tr("Desistir", "Resign")}
            </button>
          )}
          <button
            className="btn btn-sm btn-danger"
            onClick={onStopPlay}
            title={tr("Sair do modo Jogar vs Engine", "Exit Play vs Engine mode")}
          >
            <X size={12} /> {tr("Sair", "Exit")}
          </button>
        </div>
      </div>

      {/* Engine + Strength + Time Control Row */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          flexWrap: "wrap",
          paddingTop: 4,
          borderTop: "1px solid var(--border-subtle)",
        }}
      >
        <span
          style={{
            fontSize: 11,
            color: "var(--text-muted)",
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Cpu size={12} />
        </span>
        <select
          value={selectedEngine?.id || playState.engineId}
          onChange={(e) => onUpdatePlay({ engineId: e.target.value })}
          style={{ fontSize: 11.5, padding: "2px 7px", maxWidth: 185 }}
          title={tr("Escolha qual engine instalada irá jogar contra você", "Choose which installed engine plays against you")}
        >
          {engines.map((eng) => (
            <option key={eng.id} value={eng.id}>
              {eng.name}
            </option>
          ))}
        </select>

        <select
          value={playState.maxStrength ? "max" : String(playState.elo)}
          onChange={(e) => {
            if (e.target.value === "max") {
              onUpdatePlay({ maxStrength: true });
            } else {
              onUpdatePlay({ maxStrength: false, elo: Number(e.target.value) });
            }
          }}
          style={{ fontSize: 11.5, padding: "2px 7px" }}
          title={tr("Selecione um nível rápido de ELO ou Força Máxima real da engine", "Select quick ELO preset or Max Strength")}
        >
          {!playState.maxStrength && !ELO_PRESETS.some((p) => !p.max && p.elo === playState.elo) && (
            <option value={String(playState.elo)}>
              {tr("Personalizado", "Custom")} ({playState.elo} Elo)
            </option>
          )}
          {ELO_PRESETS.map((p) => (
            <option key={p.label} value={p.max ? "max" : String(p.elo)}>
              {isEn ? p.labelEn : p.label}
            </option>
          ))}
        </select>

        <span
          style={{
            fontSize: 11,
            color: "var(--text-muted)",
            display: "inline-flex",
            alignItems: "center",
            gap: 3,
          }}
          title={tr("Ritmo de tempo da partida (Relógio real)", "Game time control (real clock)")}
        >
          <Clock size={12} />
        </span>
        <select
          value={playState.timeControlId}
          onChange={(e) => {
            const found = TIME_CONTROL_PRESETS.find((t) => t.id === e.target.value);
            if (found) onSelectTimeControl(found);
          }}
          style={{ fontSize: 11.5, padding: "2px 7px" }}
          title={tr("Escolha o ritmo de tempo da partida", "Choose game time control")}
        >
          {TIME_CONTROL_PRESETS.map((tc) => (
            <option key={tc.id} value={tc.id}>
              {isEn && tc.labelEn ? tc.labelEn : tc.label}
            </option>
          ))}
        </select>

        <button
          className={`pill-tag ${playState.premoveEnabled ? "active" : ""}`}
          onClick={() => onUpdatePlay({ premoveEnabled: !playState.premoveEnabled })}
          title={tr("Permite antecipar seu próximo lance enquanto a engine está pensando (botão direito cancela)", "Allow queueing your next move while the engine thinks (right-click cancels)")}
        >
          <Zap size={10} /> {tr("Pré-Move", "Premove")} {playState.premoveEnabled ? "ON" : "OFF"}
        </button>
      </div>

      {/* Interactive ELO Slider (600..3190) + Força Máxima toggle */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <label
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            fontSize: 11,
            color: "var(--text-secondary)",
            flex: 1,
            minWidth: 185,
          }}
        >
          <span style={{ whiteSpace: "nowrap", fontWeight: 600 }}>ELO:</span>
          <input
            type="range"
            min={600}
            max={3190}
            step={25}
            disabled={playState.maxStrength}
            value={playState.elo}
            onChange={(e) => onUpdatePlay({ maxStrength: false, elo: Number(e.target.value) })}
            style={{
              flex: 1,
              accentColor: "var(--accent)",
              cursor: playState.maxStrength ? "not-allowed" : "pointer",
            }}
          />
          <span
            className="mono"
            style={{
              minWidth: 44,
              textAlign: "right",
              fontWeight: 700,
              color: playState.maxStrength ? "var(--text-muted)" : "var(--text-primary)",
            }}
          >
            {playState.maxStrength ? "MAX" : playState.elo}
          </span>
        </label>

        <button
          className={`pill-tag ${playState.maxStrength ? "active" : ""}`}
          onClick={() => onUpdatePlay({ maxStrength: !playState.maxStrength })}
          title={tr("Ativa a força máxima real da engine sem nenhum limitador de ELO", "Enable full engine strength without ELO limit")}
        >
          <Flame size={11} /> {tr("Força Máxima", "Max Strength")}
        </button>
      </div>

      {playState.statusText && (
        <div style={{ fontSize: 12, fontWeight: 700, color: "#4ade80" }}>
          {playState.statusText}
        </div>
      )}
    </div>
  );
};
