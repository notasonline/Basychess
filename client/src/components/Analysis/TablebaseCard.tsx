import React, { useEffect, useState } from "react";
import { Crown } from "lucide-react";
import type { TablebaseResponse } from "@basychess/shared";
import { api } from "../../services/api";
import { useI18n } from "../../i18n";

interface TablebaseCardProps {
  fen: string;
  onPlayUciMove: (uci: string) => void;
}

export function countFenPieces(fen: string): number {
  const boardPart = (fen || "").trim().split(/\s+/)[0] || "";
  let count = 0;
  for (const ch of boardPart) {
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z")) count++;
  }
  return count;
}

function categoryLabel(cat: string, turnIsWhite: boolean, isEn: boolean): { text: string; color: string } {
  switch (cat) {
    case "win":
    case "maybe-win":
      return {
        text: turnIsWhite
          ? isEn ? "White Wins" : "Vitória das Brancas"
          : isEn ? "Black Wins" : "Vitória das Pretas",
        color: "#4ade80",
      };
    case "cursed-win":
      return {
        text: isEn ? "Win (50-move rule → Draw)" : "Vitória (Regra dos 50 lances → Empate)",
        color: "#fbbf24",
      };
    case "draw":
      return { text: isEn ? "Theoretical Draw" : "Empate Teórico Exato", color: "#94a3b8" };
    case "blessed-loss":
      return {
        text: isEn ? "Loss saved by 50-move rule" : "Derrota salva pela Regra dos 50 lances",
        color: "#fbbf24",
      };
    case "loss":
    case "maybe-loss":
      return {
        text: turnIsWhite
          ? isEn ? "Black Wins" : "Vitória das Pretas"
          : isEn ? "White Wins" : "Vitória das Brancas",
        color: "#f87171",
      };
    default:
      return { text: cat, color: "var(--text-secondary)" };
  }
}

function moveOutcomeTag(cat: string, isEn: boolean): { label: string; color: string } {
  // In Lichess tablebase API, each move's `category` is from the OPPONENT's perspective after the move!
  // So opponent `loss` = WINNING move for side to move; opponent `win` = LOSING move!
  switch (cat) {
    case "loss":
    case "maybe-loss":
      return { label: isEn ? "Wins" : "Ganha", color: "#4ade80" };
    case "blessed-loss":
      return { label: isEn ? "Wins (50m)" : "Ganha (50m)", color: "#a3e635" };
    case "draw":
      return { label: isEn ? "Draws" : "Empata", color: "#94a3b8" };
    case "cursed-win":
      return { label: isEn ? "Draws (50m)" : "Empata (50m)", color: "#fbbf24" };
    case "win":
    case "maybe-win":
      return { label: isEn ? "Loses" : "Perde", color: "#f87171" };
    default:
      return { label: cat, color: "var(--text-muted)" };
  }
}

export const TablebaseCard: React.FC<TablebaseCardProps> = ({ fen, onPlayUciMove }) => {
  const { isEn, tr } = useI18n();
  const pieceCount = countFenPieces(fen);
  const [data, setData] = useState<TablebaseResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (pieceCount < 2 || pieceCount > 7) {
      setData(null);
      setErr(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setErr(null);
    const timer = setTimeout(() => {
      api
        .queryTablebase(fen)
        .then((res) => {
          if (!cancelled) setData(res);
        })
        .catch((e: any) => {
          if (!cancelled) setErr(e.message || tr("Tablebase indisponível.", "Tablebase unavailable."));
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fen, pieceCount]);

  if (pieceCount < 2 || pieceCount > 7) return null;

  const turnIsWhite = fen.split(/\s+/)[1] !== "b";
  const verdict = data ? categoryLabel(data.category, turnIsWhite, isEn) : null;

  return (
    <div
      className="card-panel"
      style={{
        borderColor: "rgba(139, 109, 247, 0.45)",
        display: "flex",
        flexDirection: "column",
        gap: 6,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 5, color: "var(--accent)" }}>
          <Crown size={13} /> Syzygy Tablebase ({pieceCount} {tr("peças", "pieces")})
        </span>
        {loading ? (
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{tr("Consultando...", "Querying...")}</span>
        ) : verdict ? (
          <span className="mono" style={{ fontSize: 11.5, fontWeight: 700, color: verdict.color }}>
            {verdict.text}
            {data?.dtm !== null && data?.dtm !== undefined ? ` · DTM ${Math.abs(data.dtm)}` : ""}
            {data?.dtz !== null && data?.dtz !== undefined ? ` · DTZ ${Math.abs(data.dtz)}` : ""}
          </span>
        ) : null}
      </div>

      {err && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{err}</div>}

      {data && data.moves.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
          {data.moves.slice(0, 8).map((m) => {
            const tag = moveOutcomeTag(m.category, isEn);
            return (
              <button
                key={m.uci}
                className="btn btn-sm"
                onClick={() => onPlayUciMove(m.uci)}
                title={`${tr("Jogar", "Play")} ${m.san} (${tag.label}${m.dtz !== null ? `, DTZ ${Math.abs(m.dtz)}` : ""})`}
                style={{ padding: "3px 8px", fontSize: 11.5 }}
              >
                <strong className="mono">{m.san}</strong>
                <span style={{ color: tag.color, fontSize: 10.5, fontWeight: 700 }}>
                  {tag.label}
                  {m.dtz !== null && m.dtz !== 0 ? ` ${Math.abs(m.dtz)}` : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
