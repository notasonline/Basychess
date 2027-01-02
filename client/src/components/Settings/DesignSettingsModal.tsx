import React from "react";
import { Moon, Palette, Sun, Volume2, X } from "lucide-react";
import { AppSettings, BOARD_THEMES, DrawingColor, PIECE_SETS } from "@basychess/shared";
import { useI18n } from "../../i18n";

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
  const { tr } = useI18n();
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 800 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Palette size={17} /> {tr("Aparência, Tabuleiros e Peças (Lichess / Chess.com)", "Appearance, Boards and Pieces (Lichess / Chess.com)")}
          </h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Dark / Light Mode */}
          <div className="card-panel" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <strong>{tr("Tema da Interface", "Interface Theme")}</strong>
              <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
                {tr(
                  "Alterne entre Modo Escuro profissional e Modo Claro de alta legibilidade.",
                  "Switch between professional Dark Mode and high-contrast Light Mode."
                )}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                className={`btn ${settings.uiTheme === "dark" ? "btn-primary" : ""}`}
                onClick={() => onUpdate({ uiTheme: "dark" })}
              >
                <Moon size={14} /> {tr("Escuro", "Dark")}
              </button>
              <button
                className={`btn ${settings.uiTheme === "light" ? "btn-primary" : ""}`}
                onClick={() => onUpdate({ uiTheme: "light" })}
              >
                <Sun size={14} /> {tr("Claro", "Light")}
              </button>
            </div>
          </div>

          {/* Board Themes Grid */}
          <div className="card-panel">
            <strong style={{ display: "block", marginBottom: 8 }}>{tr("Estilo do Tabuleiro", "Board Style")}</strong>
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
              {tr("Conjunto de Peças Modernas (SVG do GitHub / Lichess)", "Modern Piece Sets (GitHub / Lichess SVGs)")}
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
            <strong>{tr("Preferências do Tabuleiro e Marcações", "Board Preferences and Markings")}</strong>
            <div className="chip-row">
              {(
                [
                  ["showCoordinates", tr("Mostrar Coordenadas (a-h / 1-8)", "Show Coordinates (a-h / 1-8)")],
                  ["showLegalMoves", tr("Sugerir Casas Legais ao Clicar na Peça (Bolinhas)", "Show Legal Move Hints on Piece Click (Dots)")],
                  ["showLastMove", tr("Destacar Último Lance", "Highlight Last Move")],
                  ["showClassificationBadges", tr("Exibir Selos de Classificação no Tabuleiro", "Show Classification Badges on Board")],
                  ["showMoveCoach", tr("Professor Explicador no Relatório", "Move Explainer Coach in Game Report")],
                  ["showBestMoveArrow", tr("Seta do Melhor Lance (somente Engine ao vivo)", "Best Move Arrow (live engine only)")],
                  ["showEvalBar", tr("Exibir Barrinha de Avaliação", "Show Evaluation Bar")],
                  ["showTablebase", tr("Ativar Syzygy Tablebase (≤ 7 peças)", "Enable Syzygy Tablebase (≤ 7 pieces)")],
                  ["showPlayerBars", tr("Exibir Barras de Jogadores / Elo", "Show Player / Elo Bars")],
                  ["showMaterialCount", tr("Exibir Contagem de Material no Tabuleiro", "Show Material Count on Board")],
                  ["enableBoardWheelNavigation", tr("Passar Lances com a Rodinha do Mouse", "Scroll Mouse Wheel on Board to Step Moves")],
                  ["showBoardExtras", tr("Exibir Controles Extras (Setas/FEN)", "Show Extra Controls (Arrows/FEN)")],
                  ["showGameTabs", tr("Exibir Barra de Abas de Partidas", "Show Game Tabs Bar")],
                  ["enableSounds", tr("Sons das Peças (Jogadas e Navegação)", "Piece Sounds (Moves and Navigation)")],
                  ["bindDrawingsToComments", tr("Vincular Setas/Círculos ao Comentário PGN", "Bind Arrows/Circles to PGN Comment")],
                ] as Array<[keyof AppSettings, string]>
              ).map(([key, label]) => {
                const isChecked =
                  key === "showMoveCoach" ||
                  key === "showMaterialCount" ||
                  key === "enableBoardWheelNavigation"
                    ? settings[key] !== false
                    : Boolean(settings[key]);
                return (
                <label key={key} className={`pill-tag ${isChecked ? "active" : ""}`}>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={(e) => onUpdate({ [key]: e.target.checked })}
                    style={{ display: "none" }}
                  />
                  {key === "enableSounds" && <Volume2 size={12} />}
                  {label}
                </label>
                );
              })}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {tr("Cor padrão das setas/círculos manuais:", "Default manual arrow/circle color:")}
              </span>
              {(
                [
                  ["G", "#15803d", tr("Verde Esmeralda", "Emerald Green")],
                  ["R", "#dc2626", tr("Vermelho", "Red")],
                  ["Y", "#e59400", tr("Dourado", "Gold")],
                  ["B", "#1d74e8", tr("Azul Cobalto", "Cobalt Blue")],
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
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {tr("Cor das setas da Engine ao vivo:", "Live engine arrow color:")}
              </span>
              {(
                [
                  ["#1d74e8", tr("Azul Cobalto", "Cobalt Blue")],
                  ["#15803d", tr("Verde Esmeralda", "Emerald Green")],
                  ["#0891b2", tr("Ciano", "Cyan")],
                  ["#7c3aed", tr("Roxo", "Purple")],
                  ["#d97706", tr("Dourado", "Gold")],
                  ["#dc2626", tr("Vermelho", "Red")],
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
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {tr("Suavidade da animação das peças:", "Piece animation smoothness:")}
              </span>
              {(
                [
                  [0, tr("Desligada", "Off")],
                  [110, tr("Rápida (110ms)", "Fast (110ms)")],
                  [150, tr("Suave Lichess (150ms)", "Smooth Lichess (150ms)")],
                  [220, tr("Clássica (220ms)", "Classic (220ms)")],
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
            {tr("Pronto", "Done")}
          </button>
        </div>
      </div>
    </div>
  );
};
