import React from "react";
import { Moon, Palette, Sun, Volume2, X } from "lucide-react";
import { AppSettings, BOARD_THEMES, DrawingColor, PIECE_SETS } from "@basychess/shared";

interface DesignSettingsModalProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
}

export const DesignSettingsModal: React.FC<DesignSettingsModalProps> = ({
  settings,
  onUpdate,
  onClose,
}) => {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 800 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Palette size={17} /> Aparência, Tabuleiros e Peças (Lichess / Chess.com)
          </h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Dark / Light Mode */}
          <div className="card-panel" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <strong>Tema da Interface</strong>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                Alterne entre Modo Escuro profissional e Modo Claro de alta legibilidade.
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                className={`btn ${settings.uiTheme === "dark" ? "btn-primary" : ""}`}
                onClick={() => onUpdate({ uiTheme: "dark" })}
              >
                <Moon size={14} /> Escuro
              </button>
              <button
                className={`btn ${settings.uiTheme === "light" ? "btn-primary" : ""}`}
                onClick={() => onUpdate({ uiTheme: "light" })}
              >
                <Sun size={14} /> Claro
              </button>
            </div>
          </div>

          {/* Board Themes Grid */}
          <div className="card-panel">
            <strong style={{ display: "block", marginBottom: 8 }}>Estilo do Tabuleiro</strong>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(165px, 1fr))", gap: 8 }}>
              {BOARD_THEMES.map((t) => {
                const active = settings.boardThemeId === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => onUpdate({ boardThemeId: t.id })}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: 8,
                      borderRadius: 9,
                      background: "var(--bg-surface)",
                      border: `2px solid ${active ? "var(--accent)" : "var(--border-subtle)"}`,
                      color: "var(--text-primary)",
                      textAlign: "left",
                    }}
                  >
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 5,
                        overflow: "hidden",
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gridTemplateRows: "1fr 1fr",
                        flexShrink: 0,
                        border: "1px solid var(--border-strong)",
                      }}
                    >
                      <div style={{ background: t.light }} />
                      <div style={{ background: t.dark }} />
                      <div style={{ background: t.dark }} />
                      <div style={{ background: t.light }} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 12 }}>{t.name}</div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{t.source}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Piece Sets Grid (GitHub lichess-org/lila SVG sets) */}
          <div className="card-panel">
            <strong style={{ display: "block", marginBottom: 8 }}>
              Conjunto de Peças Modernas (SVG do GitHub / Lichess)
            </strong>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))", gap: 8 }}>
              {PIECE_SETS.map((ps) => {
                const active = settings.pieceSetId === ps.id;
                return (
                  <button
                    key={ps.id}
                    onClick={() => onUpdate({ pieceSetId: ps.id })}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      padding: 9,
                      borderRadius: 9,
                      background: "var(--bg-surface)",
                      border: `2px solid ${active ? "var(--accent)" : "var(--border-subtle)"}`,
                      color: "var(--text-primary)",
                      textAlign: "left",
                    }}
                  >
                    <div style={{ display: "flex", gap: 4, justifyContent: "center", padding: "4px 0" }}>
                      {["wK", "wQ", "wN", "bR", "bB"].map((code) => (
                        <img
                          key={code}
                          src={`/pieces/${ps.id}/${code}.svg`}
                          alt={code}
                          style={{ width: 28, height: 28 }}
                        />
                      ))}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 12 }}>{ps.name}</div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{ps.style}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Board Behavior & Drawings */}
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong>Preferências do Tabuleiro e Marcações</strong>
            <div className="chip-row">
              {(
                [
                  ["showCoordinates", "Mostrar Coordenadas (a-h / 1-8)"],
                  ["showLegalMoves", "Destacar Casas Legais"],
                  ["showLastMove", "Destacar Último Lance"],
                  ["showClassificationBadges", "Exibir Selos de Classificação no Tabuleiro"],
                  ["showBestMoveArrow", "Seta do Melhor Lance (somente Engine ao vivo)"],
                  ["showEvalBar", "Exibir Barrinha de Avaliação"],
                  ["showPlayerBars", "Exibir Barras de Jogadores / Elo"],
                  ["showBoardExtras", "Exibir Controles Extras (Setas/FEN)"],
                  ["showGameTabs", "Exibir Barra de Abas de Partidas"],
                  ["enableSounds", "Sons das Peças"],
                  ["bindDrawingsToComments", "Vincular Setas/Círculos ao Comentário PGN"],
                ] as Array<[keyof AppSettings, string]>
              ).map(([key, label]) => (
                <label key={key} className={`pill-tag ${settings[key] ? "active" : ""}`}>
                  <input
                    type="checkbox"
                    checked={Boolean(settings[key])}
                    onChange={(e) => onUpdate({ [key]: e.target.checked })}
                    style={{ display: "none" }}
                  />
                  {key === "enableSounds" && <Volume2 size={12} />}
                  {label}
                </label>
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Cor padrão das setas/círculos manuais:</span>
              {(
                [
                  ["G", "#15803d", "Verde Esmeralda"],
                  ["R", "#dc2626", "Vermelho"],
                  ["Y", "#e59400", "Dourado"],
                  ["B", "#1d74e8", "Azul Cobalto"],
                ] as Array<[DrawingColor, string, string]>
              ).map(([code, hex, label]) => (
                <button
                  key={code}
                  className={`btn btn-sm ${settings.defaultArrowColor === code ? "btn-active" : ""}`}
                  onClick={() => onUpdate({ defaultArrowColor: code })}
                >
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: hex, display: "inline-block" }} />
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Cor das setas da Engine ao vivo:</span>
              {(
                [
                  ["#1d74e8", "Azul Cobalto"],
                  ["#15803d", "Verde Esmeralda"],
                  ["#0891b2", "Ciano"],
                  ["#7c3aed", "Roxo"],
                  ["#d97706", "Dourado"],
                  ["#dc2626", "Vermelho"],
                ] as Array<[string, string]>
              ).map(([hex, label]) => (
                <button
                  key={hex}
                  className={`btn btn-sm ${(settings.engineArrowColor || "#1d74e8") === hex ? "btn-active" : ""}`}
                  onClick={() => onUpdate({ engineArrowColor: hex })}
                >
                  <span style={{ width: 10, height: 10, borderRadius: "50%", background: hex, display: "inline-block" }} />
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>Suavidade da animação das peças:</span>
              {(
                [
                  [0, "Desligada"],
                  [110, "Rápida (110ms)"],
                  [150, "Suave Lichess (150ms)"],
                  [220, "Clássica (220ms)"],
                ] as Array<[number, string]>
              ).map(([ms, label]) => (
                <button
                  key={ms}
                  className={`btn btn-sm ${(settings.animationMs ?? 150) === ms ? "btn-active" : ""}`}
                  onClick={() => onUpdate({ animationMs: ms })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            Pronto
          </button>
        </div>
      </div>
    </div>
  );
};
