import React, { useMemo } from "react";

type PieceKind = "q" | "r" | "b" | "n" | "p";

const PIECE_VALUES: Record<PieceKind, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

const ORDER: PieceKind[] = ["q", "r", "b", "n", "p"];

export interface MaterialImbalance {
  whitePieces: PieceKind[];
  blackPieces: PieceKind[];
  whiteAdvantage: number;
  blackAdvantage: number;
}

/**
 * Computes Lichess-style NET material imbalance directly from a FEN string (< 0.02 ms).
 * Only pieces where one side holds a net surplus are returned (zero clutter when balanced).
 */
export function computeMaterialImbalance(fen: string): MaterialImbalance {
  const boardPart = (fen || "").trim().split(/\s+/)[0] || "";
  const w: Record<PieceKind, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const b: Record<PieceKind, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (let i = 0; i < boardPart.length; i++) {
    const ch = boardPart[i];
    if (ch === "Q") w.q++;
    else if (ch === "R") w.r++;
    else if (ch === "B") w.b++;
    else if (ch === "N") w.n++;
    else if (ch === "P") w.p++;
    else if (ch === "q") b.q++;
    else if (ch === "r") b.r++;
    else if (ch === "b") b.b++;
    else if (ch === "n") b.n++;
    else if (ch === "p") b.p++;
  }

  const whitePieces: PieceKind[] = [];
  const blackPieces: PieceKind[] = [];
  let scoreDiff = 0;

  for (const kind of ORDER) {
    const diff = w[kind] - b[kind];
    scoreDiff += diff * PIECE_VALUES[kind];
    if (diff > 0) {
      for (let i = 0; i < diff; i++) whitePieces.push(kind);
    } else if (diff < 0) {
      for (let i = 0; i < -diff; i++) blackPieces.push(kind);
    }
  }

  return {
    whitePieces,
    blackPieces,
    whiteAdvantage: scoreDiff > 0 ? scoreDiff : 0,
    blackAdvantage: scoreDiff < 0 ? -scoreDiff : 0,
  };
}

/** Crisp monochrome chess piece silhouettes (works cleanly on both Dark and Light player bars!) */
const MiniPieceSvg: React.FC<{ kind: PieceKind }> = ({ kind }) => {
  switch (kind) {
    case "q":
      return (
        <svg viewBox="0 0 24 24" className="material-piece-svg" aria-hidden="true">
          <path
            fill="currentColor"
            d="M4 18h16v2H4v-2zm1-2L3 7l4.5 3.5L12 5l4.5 5.5L21 7l-2 9H5zm7-13a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM3 4.5a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6zm18 0a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6z"
          />
        </svg>
      );
    case "r":
      return (
        <svg viewBox="0 0 24 24" className="material-piece-svg" aria-hidden="true">
          <path
            fill="currentColor"
            d="M5 18h14v2H5v-2zm1.5-2 1-7h9l1 7h-11zM6 4h2.5v2h2V4h3v2h2V4H18v4H6V4z"
          />
        </svg>
      );
    case "b":
      return (
        <svg viewBox="0 0 24 24" className="material-piece-svg" aria-hidden="true">
          <path
            fill="currentColor"
            d="M6 18h12v2H6v-2zm6-14a2 2 0 0 1 1.4 3.42C15.55 8.6 17 11.15 17 14c0 1.25-.45 2.3-1.2 3H8.2C7.45 16.3 7 15.25 7 14c0-2.85 1.45-5.4 3.6-6.58A2 2 0 0 1 12 4zm-.75 5.2v2.05H9.2v1.5h2.05v2.05h1.5v-2.05h2.05v-1.5h-2.05V9.2h-1.5z"
          />
        </svg>
      );
    case "n":
      return (
        <svg viewBox="0 0 24 24" className="material-piece-svg" aria-hidden="true">
          <path
            fill="currentColor"
            d="M5 18h14v2H5v-2zm2-1c0-3.2 2.2-5.1 3.7-6.2-.9.1-2 .4-3 .9l-1.5-1.4C7 8.4 8.3 6.2 10.6 5.2L10 3.5c2.2.2 3.8 1.1 4.8 2.2 2.4 1.3 3.7 4 3.7 7.8 0 1.3-.3 2.5-.8 3.5H7z"
          />
        </svg>
      );
    case "p":
      return (
        <svg viewBox="0 0 24 24" className="material-piece-svg" aria-hidden="true">
          <path
            fill="currentColor"
            d="M6 18h12v2H6v-2zm2.2-1c.5-2.6 1.5-4.4 2.5-5.4a3 3 0 1 1 2.6 0c1 1 2 2.8 2.5 5.4H8.2z"
          />
        </svg>
      );
  }
};

interface MaterialStripProps {
  pieces: PieceKind[];
  advantage: number;
}

export const MaterialStrip: React.FC<MaterialStripProps> = ({ pieces, advantage }) => {
  const grouped = useMemo(() => {
    const groups: Array<{ kind: PieceKind; count: number }> = [];
    for (const kind of ORDER) {
      const count = pieces.filter((p) => p === kind).length;
      if (count > 0) groups.push({ kind, count });
    }
    return groups;
  }, [pieces]);

  if (grouped.length === 0 && advantage <= 0) return null;

  return (
    <span className="material-strip" aria-label={advantage > 0 ? `+${advantage}` : undefined}>
      {grouped.map((g) => (
        <span key={g.kind} className="material-piece-group">
          {Array.from({ length: g.count }).map((_, i) => (
            <MiniPieceSvg key={i} kind={g.kind} />
          ))}
        </span>
      ))}
      {advantage > 0 && <span className="material-score mono">+{advantage}</span>}
    </span>
  );
};
