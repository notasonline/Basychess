import React from "react";
import { Check, Cpu, Eraser, Filter, RotateCcw, Trash2 } from "lucide-react";
import { useI18n } from "../../i18n";

export type SetupTool =
  | "wK" | "wQ" | "wR" | "wB" | "wN" | "wP"
  | "bK" | "bQ" | "bR" | "bB" | "bN" | "bP"
  | "erase";

const WHITE_PIECES: SetupTool[] = ["wK", "wQ", "wR", "wB", "wN", "wP"];
const BLACK_PIECES: SetupTool[] = ["bK", "bQ", "bR", "bB", "bN", "bP"];

interface PositionSetupBarProps {
  fen: string;
  pieceSetId: string;
  selectedTool: SetupTool;
  onSelectTool: (tool: SetupTool) => void;
  onChangeFen: (fen: string) => void;
  onFinishPlay: () => void;
  onFilterByPosition: () => void;
  onAnalyzePosition: () => void;
  onCancel: () => void;
}

export function validateSetupFen(fen: string, isEn = false): { valid: boolean; reason?: string } {
  const board = fen.split(" ")[0] || "";
  const wKings = (board.match(/K/g) || []).length;
  const bKings = (board.match(/k/g) || []).length;
  if (wKings !== 1)
    return {
      valid: false,
      reason: isEn ? "Position must have exactly 1 White King." : "A posição precisa ter exatamente 1 Rei Branco.",
    };
  if (bKings !== 1)
    return {
      valid: false,
      reason: isEn ? "Position must have exactly 1 Black King." : "A posição precisa ter exatamente 1 Rei Preto.",
    };
  return { valid: true };
}

export function applyPieceToFen(fen: string, square: string, tool: SetupTool): string {
  const parts = fen.trim().split(/\s+/);
  const boardPart = parts[0] || "8/8/8/8/8/8/8/8";
  const turn = parts[1] || "w";
  const castling = parts[2] || "-";

  const ranks = boardPart.split("/");
  const grid: string[][] = ranks.map((r) => {
    const row: string[] = [];
    for (const ch of r) {
      if (ch >= "1" && ch <= "8") {
        for (let i = 0; i < Number(ch); i++) row.push("");
      } else {
        row.push(ch);
      }
    }
    while (row.length < 8) row.push("");
    return row;
  });

  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = 8 - parseInt(square[1], 10);
  if (fileIdx < 0 || fileIdx > 7 || rankIdx < 0 || rankIdx > 7) return fen;

  if (tool === "erase") {
    grid[rankIdx][fileIdx] = "";
  } else {
    const ch = tool[0] === "w" ? tool[1].toUpperCase() : tool[1].toLowerCase();
    // Toggle off if clicking same piece
    grid[rankIdx][fileIdx] = grid[rankIdx][fileIdx] === ch ? "" : ch;
  }

  const newBoard = grid
    .map((row) => {
      let out = "";
      let empty = 0;
      for (const cell of row) {
        if (!cell) empty++;
        else {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          out += cell;
        }
      }
      if (empty > 0) out += String(empty);
      return out;
    })
    .join("/");

  return `${newBoard} ${turn} ${castling} - 0 1`;
}

export const PositionSetupBar: React.FC<PositionSetupBarProps> = ({
  fen,
  pieceSetId,
  selectedTool,
  onSelectTool,
  onChangeFen,
  onFinishPlay,
  onFilterByPosition,
  onAnalyzePosition,
  onCancel,
}) => {
  const { isEn, tr } = useI18n();
  const parts = fen.trim().split(/\s+/);
  const turn = parts[1] === "b" ? "b" : "w";
  const castling = parts[2] || "-";
  const validation = validateSetupFen(fen, isEn);

  const setTurn = (t: "w" | "b") => {
    const p = [...parts];
    p[1] = t;
    p[3] = "-";
    onChangeFen(p.slice(0, 6).join(" "));
  };

  const toggleCastle = (flag: "K" | "Q" | "k" | "q") => {
    const set = new Set(castling === "-" ? [] : castling.split(""));
    if (set.has(flag)) set.delete(flag);
    else set.add(flag);
    const ordered = ["K", "Q", "k", "q"].filter((c) => set.has(c)).join("") || "-";
    const p = [...parts];
    p[2] = ordered;
    onChangeFen(p.slice(0, 6).join(" "));
  };

  return (
    <div
      className="card-panel"
      style={{
        borderColor: "var(--accent)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <strong style={{ fontSize: 12.5, color: "var(--accent)" }}>
          {tr("Editor de Posição (Tabuleiro Livre)", "Position Editor (Free Board)")}
        </strong>
        <div style={{ display: "flex", gap: 4 }}>
          <button
            className="btn btn-sm"
            onClick={() => onChangeFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")}
            title={tr("Restaurar posição inicial", "Reset to starting position")}
          >
            <RotateCcw size={12} /> {tr("Inicial", "Start")}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => onChangeFen("8/8/8/8/8/8/8/8 w - - 0 1")}
            title={tr("Remover todas as peças do tabuleiro", "Clear all pieces from board")}
          >
            <Trash2 size={12} /> {tr("Limpar", "Clear")}
          </button>
        </div>
      </div>

      {/* Piece Palette */}
      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          {WHITE_PIECES.map((tool) => (
            <button
              key={tool}
              className={`btn btn-icon ${selectedTool === tool ? "btn-active" : ""}`}
              style={{ width: 36, height: 36, padding: 3 }}
              onClick={() => onSelectTool(tool)}
              title={`${tr("Colocar", "Place")} ${tool}`}
            >
              <img src={`/pieces/${pieceSetId}/${tool}.svg`} alt={tool} style={{ width: "100%", height: "100%" }} />
            </button>
          ))}
          <button
            className={`btn btn-sm ${selectedTool === "erase" ? "btn-danger" : ""}`}
            onClick={() => onSelectTool("erase")}
            title={tr("Clique ou arraste nas casas para apagar peças", "Click squares to erase pieces")}
            style={{ marginLeft: "auto" }}
          >
            <Eraser size={13} /> {tr("Borracha", "Eraser")}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          {BLACK_PIECES.map((tool) => (
            <button
              key={tool}
              className={`btn btn-icon ${selectedTool === tool ? "btn-active" : ""}`}
              style={{ width: 36, height: 36, padding: 3 }}
              onClick={() => onSelectTool(tool)}
              title={`${tr("Colocar", "Place")} ${tool}`}
            >
              <img src={`/pieces/${pieceSetId}/${tool}.svg`} alt={tool} style={{ width: "100%", height: "100%" }} />
            </button>
          ))}
        </div>
      </div>

      {/* Turn + Castling */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
        <div className="chip-row">
          <button className={`pill-tag ${turn === "w" ? "active" : ""}`} onClick={() => setTurn("w")}>
            {tr("Brancas jogam", "White to move")}
          </button>
          <button className={`pill-tag ${turn === "b" ? "active" : ""}`} onClick={() => setTurn("b")}>
            {tr("Pretas jogam", "Black to move")}
          </button>
        </div>

        <div className="chip-row">
          {(
            [
              ["K", isEn ? "W O-O" : "B O-O"],
              ["Q", isEn ? "W O-O-O" : "B O-O-O"],
              ["k", isEn ? "B O-O" : "P O-O"],
              ["q", isEn ? "B O-O-O" : "P O-O-O"],
            ] as const
          ).map(([flag, label]) => (
            <button
              key={flag}
              className={`pill-tag ${castling.includes(flag) ? "active" : ""}`}
              onClick={() => toggleCastle(flag)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!validation.valid && (
        <div style={{ fontSize: 11.5, color: "var(--amber)", fontWeight: 600 }}>
          ⚠ {validation.reason}
        </div>
      )}

      {/* Actions */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          <button
            className="btn btn-sm btn-primary"
            disabled={!validation.valid}
            onClick={onFinishPlay}
          >
            <Check size={13} /> {tr("Concluir e Jogar", "Finish & Play")}
          </button>
          <button
            className="btn btn-sm btn-blue"
            disabled={!validation.valid}
            onClick={onFilterByPosition}
          >
            <Filter size={13} /> {tr("Filtrar Base", "Filter DB")}
          </button>
          <button
            className="btn btn-sm"
            disabled={!validation.valid}
            onClick={onAnalyzePosition}
          >
            <Cpu size={13} /> {tr("Analisar Engine", "Analyze Engine")}
          </button>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={onCancel}>
          {tr("Cancelar", "Cancel")}
        </button>
      </div>
    </div>
  );
};
