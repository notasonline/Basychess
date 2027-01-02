import {
  Classification,
  GamePhaseBreakdownItem,
  GamePhaseKey,
  GamePhaseSideStats,
  GamePhaseSummary,
  GameReportMoveSummary,
} from "../types/index.js";

/**
 * 8x8 occupancy grid parsed directly from a FEN string (rank 0 = rank 1, rank 7 = rank 8).
 * Cell values: 0 = empty, 1 = white piece, -1 = black piece.
 */
interface ParsedBoardMetrics {
  majorsAndMinors: number;
  whiteBackrankCount: number;
  blackBackrankCount: number;
  mixedness: number;
}

function mixednessBlockScore(y: number, white: number, black: number): number {
  // y is 1..7 (1 = ranks 1-2, 7 = ranks 7-8). Fully color-symmetric (Lichess scalachess Divider heuristic).
  if (white === 0 && black === 0) return 0;
  if (white === 1 && black === 0) return y > 2 ? 1 + (y - 2) : 0;
  if (white === 2 && black === 0) return y > 2 ? 2 + (y - 2) : 0;
  if (white === 3 && black === 0) return y > 1 ? 3 + (y - 1) : 0;
  if (white === 4 && black === 0) return y > 1 ? 3 + (y - 1) : 0;

  if (white === 0 && black === 1) return y < 6 ? 1 + (6 - y) : 0;
  if (white === 0 && black === 2) return y < 6 ? 2 + (6 - y) : 0;
  if (white === 0 && black === 3) return y < 7 ? 3 + (7 - y) : 0;
  if (white === 0 && black === 4) return y < 7 ? 3 + (7 - y) : 0;

  if (white === 1 && black === 1) return 5 + Math.abs(4 - y);
  if (white === 2 && black === 1) return 4 + y;
  if (white === 3 && black === 1) return 5 + y;
  if (white === 1 && black === 2) return 4 + (8 - y);
  if (white === 1 && black === 3) return 5 + (8 - y);
  if (white === 2 && black === 2) return 7;
  return 0;
}

/**
 * Computes Lichess Divider positional metrics from a FEN string in O(64).
 */
export function analyzeFenPhaseMetrics(fen: string): ParsedBoardMetrics {
  const boardPart = (fen || "").trim().split(/\s+/)[0] || "";
  const ranks = boardPart.split("/");
  // grid[rankIdx][fileIdx], rankIdx 0 = rank 1 (bottom), rankIdx 7 = rank 8 (top)
  const grid: Int8Array[] = Array.from({ length: 8 }, () => new Int8Array(8));

  let majorsAndMinors = 0;
  let whiteBackrankCount = 0;
  let blackBackrankCount = 0;

  for (let r = 0; r < 8 && r < ranks.length; r++) {
    const rankIdx = 7 - r;
    let fileIdx = 0;
    for (const ch of ranks[r]) {
      if (ch >= "1" && ch <= "8") {
        fileIdx += ch.charCodeAt(0) - 48;
      } else if (fileIdx < 8) {
        const isWhite = ch >= "A" && ch <= "Z";
        const lower = ch.toLowerCase();
        grid[rankIdx][fileIdx] = isWhite ? 1 : -1;

        if (lower === "q" || lower === "r" || lower === "b" || lower === "n") {
          majorsAndMinors++;
        }
        if (rankIdx === 0 && isWhite) whiteBackrankCount++;
        if (rankIdx === 7 && !isWhite) blackBackrankCount++;
        fileIdx++;
      }
    }
  }

  let mixedness = 0;
  for (let rankIdx = 0; rankIdx < 7; rankIdx++) {
    const y = rankIdx + 1; // 1..7
    const rowA = grid[rankIdx];
    const rowB = grid[rankIdx + 1];
    for (let fileIdx = 0; fileIdx < 7; fileIdx++) {
      let w = 0;
      let b = 0;
      const c1 = rowA[fileIdx];
      const c2 = rowA[fileIdx + 1];
      const c3 = rowB[fileIdx];
      const c4 = rowB[fileIdx + 1];
      if (c1 === 1) w++;
      else if (c1 === -1) b++;
      if (c2 === 1) w++;
      else if (c2 === -1) b++;
      if (c3 === 1) w++;
      else if (c3 === -1) b++;
      if (c4 === 1) w++;
      else if (c4 === -1) b++;

      if (w > 0 || b > 0) {
        mixedness += mixednessBlockScore(y, w, b);
      }
    }
  }

  return {
    majorsAndMinors,
    whiteBackrankCount,
    blackBackrankCount,
    mixedness,
  };
}

function selectPhaseBadge(
  phase: GamePhaseKey,
  moves: GameReportMoveSummary[],
  accuracy: number | null,
  mistakes: number,
  misses: number,
  blunders: number
): Classification | null {
  if (moves.length === 0 || accuracy === null) return null;

  if (
    phase === "opening" &&
    accuracy >= 95 &&
    moves.every((m) => m.classification === "theory")
  ) {
    return "theory";
  }

  if (accuracy >= 92 && blunders === 0 && mistakes === 0 && misses === 0) {
    return "best";
  }
  if (accuracy >= 82 && blunders === 0) {
    return "excellent";
  }
  if (accuracy >= 70) {
    return "okay";
  }
  if (accuracy >= 55) {
    return "inaccuracy";
  }
  if (accuracy >= 40) {
    return "mistake";
  }
  return "blunder";
}

function summarizeSidePhase(
  phase: GamePhaseKey,
  sideMoves: GameReportMoveSummary[]
): GamePhaseSideStats {
  if (sideMoves.length === 0) {
    return {
      accuracy: null,
      moveCount: 0,
      badge: null,
      inaccuracies: 0,
      mistakes: 0,
      misses: 0,
      blunders: 0,
    };
  }

  let accSum = 0;
  let accCount = 0;
  let inaccuracies = 0;
  let mistakes = 0;
  let misses = 0;
  let blunders = 0;

  for (const m of sideMoves) {
    if (typeof m.accuracy === "number" && Number.isFinite(m.accuracy)) {
      accSum += m.accuracy;
      accCount++;
    }
    if (m.classification === "inaccuracy") inaccuracies++;
    else if (m.classification === "mistake") mistakes++;
    else if (m.classification === "miss") misses++;
    else if (m.classification === "blunder") blunders++;
  }

  const accuracy =
    accCount > 0 ? Number((accSum / accCount).toFixed(1)) : null;

  return {
    accuracy,
    moveCount: sideMoves.length,
    badge: selectPhaseBadge(
      phase,
      sideMoves,
      accuracy,
      mistakes,
      misses,
      blunders
    ),
    inaccuracies,
    mistakes,
    misses,
    blunders,
  };
}

function buildPhaseBreakdown(
  phase: GamePhaseKey,
  phaseMoves: GameReportMoveSummary[]
): GamePhaseBreakdownItem {
  if (phaseMoves.length === 0) {
    return {
      phase,
      startPly: null,
      endPly: null,
      startMoveNum: null,
      endMoveNum: null,
      white: summarizeSidePhase(phase, []),
      black: summarizeSidePhase(phase, []),
    };
  }

  const startPly = phaseMoves[0].ply;
  const endPly = phaseMoves[phaseMoves.length - 1].ply;
  const whiteMoves = phaseMoves.filter((m) => m.color === "w");
  const blackMoves = phaseMoves.filter((m) => m.color === "b");

  return {
    phase,
    startPly,
    endPly,
    startMoveNum: Math.max(1, Math.ceil(startPly / 2)),
    endMoveNum: Math.max(1, Math.ceil(endPly / 2)),
    white: summarizeSidePhase(phase, whiteMoves),
    black: summarizeSidePhase(phase, blackMoves),
  };
}

/**
 * Segments a game into Opening, Middlegame, and Endgame using the Lichess
 * `scalachess` Divider heuristic (major/minor count, back-rank sparseness,
 * 2x2 mixedness score) enhanced with ECO theory continuity, and computes
 * per-phase accuracy and performance badges for both White and Black.
 *
 * @param fens Main-line FENs from ply 0 (root) through the final ply (length = moves.length + 1),
 *             or per-move FENs if root FEN is omitted.
 * @param moves Report move summaries for the main line.
 */
export function computeGamePhases(
  fens: string[],
  moves: GameReportMoveSummary[]
): GamePhaseSummary {
  if (!moves || moves.length === 0) {
    return {
      middlegameStartPly: null,
      endgameStartPly: null,
      phases: {
        opening: buildPhaseBreakdown("opening", []),
        middlegame: buildPhaseBreakdown("middlegame", []),
        endgame: buildPhaseBreakdown("endgame", []),
      },
    };
  }

  // Align each move i with the board position right BEFORE move i is played.
  // When fens = mainLineNodes.map(n => n.fen), fens[0] is root (before moves[0]),
  // fens[i] is before moves[i], and fens[i + 1] is after moves[i].
  const hasRootFen = fens.length >= moves.length + 1;

  let middlegameStartIdx: number | null = null;
  let endgameStartIdx: number | null = null;

  for (let i = 0; i < moves.length; i++) {
    const fenBefore = hasRootFen ? fens[i] : fens[Math.max(0, i - 1)] || fens[i];
    if (!fenBefore) continue;

    const metrics = analyzeFenPhaseMetrics(fenBefore);
    const move = moves[i];

    // 1. Endgame trigger: <= 6 major + minor pieces remaining on the board.
    if (endgameStartIdx === null && metrics.majorsAndMinors <= 6) {
      endgameStartIdx = i;
      break;
    }

    // 2. Middlegame trigger: Lichess Divider rules + ECO theory continuity guard.
    if (middlegameStartIdx === null) {
      const isDeepTheory =
        move.classification === "theory" && metrics.majorsAndMinors > 10;
      const backrankSparse =
        metrics.whiteBackrankCount < 4 || metrics.blackBackrankCount < 4;

      if (
        !isDeepTheory &&
        (metrics.majorsAndMinors <= 10 ||
          backrankSparse ||
          metrics.mixedness >= 150)
      ) {
        middlegameStartIdx = i;
      }
    }
  }

  // If the game jumped straight into an endgame before middlegame began,
  // middlegame has 0 moves.
  if (
    endgameStartIdx !== null &&
    middlegameStartIdx !== null &&
    middlegameStartIdx >= endgameStartIdx
  ) {
    middlegameStartIdx = null;
  }

  const openingMoves: GameReportMoveSummary[] = [];
  const middlegameMoves: GameReportMoveSummary[] = [];
  const endgameMoves: GameReportMoveSummary[] = [];

  for (let i = 0; i < moves.length; i++) {
    if (endgameStartIdx !== null && i >= endgameStartIdx) {
      endgameMoves.push(moves[i]);
    } else if (middlegameStartIdx !== null && i >= middlegameStartIdx) {
      middlegameMoves.push(moves[i]);
    } else {
      openingMoves.push(moves[i]);
    }
  }

  return {
    middlegameStartPly:
      middlegameStartIdx !== null ? moves[middlegameStartIdx].ply : null,
    endgameStartPly:
      endgameStartIdx !== null ? moves[endgameStartIdx].ply : null,
    phases: {
      opening: buildPhaseBreakdown("opening", openingMoves),
      middlegame: buildPhaseBreakdown("middlegame", middlegameMoves),
      endgame: buildPhaseBreakdown("endgame", endgameMoves),
    },
  };
}
