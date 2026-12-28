import { Chess, Move, PieceSymbol, Square } from "chess.js";
import {
  AppLanguage,
  Classification,
  CoachPositionDossier,
  Evaluation,
  GameReport,
  GameReportMoveSummary,
  MoveCoachExplanation,
  MoveCoachMood,
  PieceColor,
} from "../types/index.js";
import { stringifyEvaluation } from "./index.js";
import { buildBoardXRay, buildCoachVisuals, simulatePvMovie } from "./coachGrounding.js";

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3.15,
  r: 5,
  q: 9,
  k: 100,
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const CENTER_SQUARES = new Set(["d4", "e4", "d5", "e5"]);
const EXTENDED_CENTER = new Set([
  "c3", "d3", "e3", "f3",
  "c4", "d4", "e4", "f4",
  "c5", "d5", "e5", "f5",
  "c6", "d6", "e6", "f6",
]);

function oppositeColor(c: PieceColor): PieceColor {
  return c === "w" ? "b" : "w";
}

function pieceName(type: PieceSymbol, lang: AppLanguage, withDefiniteArticle = false): string {
  if (lang === "en") {
    const names: Record<PieceSymbol, string> = {
      p: "pawn",
      n: "knight",
      b: "bishop",
      r: "rook",
      q: "queen",
      k: "king",
    };
    return withDefiniteArticle ? `the ${names[type]}` : names[type];
  }
  const namesPt: Record<PieceSymbol, { bare: string; art: string }> = {
    p: { bare: "peão", art: "o peão" },
    n: { bare: "cavalo", art: "o cavalo" },
    b: { bare: "bispo", art: "o bispo" },
    r: { bare: "torre", art: "a torre" },
    q: { bare: "dama", art: "a dama" },
    k: { bare: "rei", art: "o rei" },
  };
  return withDefiniteArticle ? namesPt[type].art : namesPt[type].bare;
}

function pieceOnSquareLabel(type: PieceSymbol, sq: string, lang: AppLanguage, withArticle = true): string {
  const name = pieceName(type, lang, withArticle);
  return lang === "en" ? `${name} on ${sq}` : `${name} em ${sq}`;
}

function inPieceOnSquarePt(type: PieceSymbol, sq: string): string {
  const isFem = type === "q" || type === "r";
  const bare = pieceName(type, "pt", false);
  return `${isFem ? "na" : "no"} ${bare} em ${sq}`;
}

function sideName(color: PieceColor, lang: AppLanguage): string {
  if (lang === "en") return color === "w" ? "White" : "Black";
  return color === "w" ? "as Brancas" : "as Pretas";
}

function evalForMoverCp(ev: Evaluation | undefined, mover: PieceColor): number | null {
  if (!ev) return null;
  const sign = mover === "w" ? 1 : -1;
  if (ev.type === "mate") {
    const v = ev.value * sign;
    return v > 0 ? 10000 - Math.min(99, Math.abs(v)) * 10 : -10000 + Math.min(99, Math.abs(v)) * 10;
  }
  return ev.value * sign;
}

function formatMateInfo(ev: Evaluation | undefined, mover: PieceColor): { kind: "winning" | "losing"; moves: number } | null {
  if (!ev || ev.type !== "mate" || ev.value === 0) return null;
  const signed = mover === "w" ? ev.value : -ev.value;
  return {
    kind: signed > 0 ? "winning" : "losing",
    moves: Math.abs(signed),
  };
}

function sqToCoords(sq: string): { f: number; r: number } {
  return {
    f: sq.charCodeAt(0) - 97, // 0..7
    r: parseInt(sq[1], 10) - 1, // 0..7 (rank 1 = 0, rank 8 = 7)
  };
}

function coordsToSq(f: number, r: number): Square | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}` as Square;
}

function squareColorParity(sq: Square): number {
  const { f, r } = sqToCoords(sq);
  return (f + r) % 2;
}

interface BoardPiece {
  square: Square;
  type: PieceSymbol;
  color: PieceColor;
}

function getAllPieces(chess: Chess): BoardPiece[] {
  const result: BoardPiece[] = [];
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (cell) {
        result.push({
          square: cell.square,
          type: cell.type,
          color: cell.color,
        });
      }
    }
  }
  return result;
}

function getAttackersOf(chess: Chess, targetSq: Square, byColor: PieceColor): BoardPiece[] {
  const { f: tf, r: tr } = sqToCoords(targetSq);
  const attackers: BoardPiece[] = [];

  // 1. Pawns
  const pawnOriginRank = byColor === "w" ? tr - 1 : tr + 1;
  for (const df of [-1, 1]) {
    const sq = coordsToSq(tf + df, pawnOriginRank);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === "p") {
      attackers.push({ square: sq, type: "p", color: byColor });
    }
  }

  // 2. Knights
  for (const [df, dr] of [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ]) {
    const sq = coordsToSq(tf + df, tr + dr);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === "n") {
      attackers.push({ square: sq, type: "n", color: byColor });
    }
  }

  // 3. King
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const sq = coordsToSq(tf + df, tr + dr);
      if (!sq) continue;
      const p = chess.get(sq);
      if (p && p.color === byColor && p.type === "k") {
        attackers.push({ square: sq, type: "k", color: byColor });
      }
    }
  }

  // 4. Sliding orthogonal (Rook / Queen)
  for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let cf = tf + df;
    let cr = tr + dr;
    while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
      const sq = coordsToSq(cf, cr)!;
      const p = chess.get(sq);
      if (p) {
        if (p.color === byColor && (p.type === "r" || p.type === "q")) {
          attackers.push({ square: sq, type: p.type, color: byColor });
        }
        break;
      }
      cf += df;
      cr += dr;
    }
  }

  // 5. Sliding diagonal (Bishop / Queen)
  for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let cf = tf + df;
    let cr = tr + dr;
    while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
      const sq = coordsToSq(cf, cr)!;
      const p = chess.get(sq);
      if (p) {
        if (p.color === byColor && (p.type === "b" || p.type === "q")) {
          attackers.push({ square: sq, type: p.type, color: byColor });
        }
        break;
      }
      cf += df;
      cr += dr;
    }
  }

  return attackers;
}

function getSquaresControlledByPiece(chess: Chess, fromSq: Square): Square[] {
  const piece = chess.get(fromSq);
  if (!piece) return [];
  const { f, r } = sqToCoords(fromSq);
  const squares: Square[] = [];

  if (piece.type === "p") {
    const dir = piece.color === "w" ? 1 : -1;
    for (const df of [-1, 1]) {
      const sq = coordsToSq(f + df, r + dir);
      if (sq) squares.push(sq);
    }
  } else if (piece.type === "n") {
    for (const [df, dr] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
      const sq = coordsToSq(f + df, r + dr);
      if (sq) squares.push(sq);
    }
  } else if (piece.type === "k") {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        const sq = coordsToSq(f + df, r + dr);
        if (sq) squares.push(sq);
      }
    }
  } else {
    const dirs: Array<[number, number]> = [];
    if (piece.type === "r" || piece.type === "q") dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    if (piece.type === "b" || piece.type === "q") dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    for (const [df, dr] of dirs) {
      let cf = f + df;
      let cr = r + dr;
      while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
        const sq = coordsToSq(cf, cr)!;
        squares.push(sq);
        if (chess.get(sq)) break;
        cf += df;
        cr += dr;
      }
    }
  }
  return squares;
}

function getEnemyTargetsAttackedByPiece(chess: Chess, fromSq: Square): BoardPiece[] {
  const piece = chess.get(fromSq);
  if (!piece) return [];
  const enemy = oppositeColor(piece.color);
  const targets: BoardPiece[] = [];
  for (const sq of getSquaresControlledByPiece(chess, fromSq)) {
    const p = chess.get(sq);
    if (p && p.color === enemy) {
      targets.push({ square: sq, type: p.type, color: enemy });
    }
  }
  return targets;
}

function isPieceVulnerable(chess: Chess, sq: Square, owner: PieceColor): boolean {
  const piece = chess.get(sq);
  if (!piece || piece.color !== owner || piece.type === "k") return false;
  const enemy = oppositeColor(owner);
  const attackers = getAttackersOf(chess, sq, enemy);
  if (attackers.length === 0) return false;
  const defenders = getAttackersOf(chess, sq, owner);
  if (defenders.length === 0) return true;
  const lowestAttacker = Math.min(...attackers.map((a) => PIECE_VALUES[a.type]));
  return lowestAttacker + 0.1 < PIECE_VALUES[piece.type];
}

function detectFork(chessAfter: Chess, movedSq: Square, moverColor: PieceColor): BoardPiece[] | null {
  const piece = chessAfter.get(movedSq);
  if (!piece || piece.color !== moverColor) return null;
  const moverVal = PIECE_VALUES[piece.type];
  const enemy = oppositeColor(moverColor);
  const rawTargets = getEnemyTargetsAttackedByPiece(chessAfter, movedSq);

  const strongTargets = rawTargets.filter((t) => {
    if (t.type === "k") return true;
    if (t.type === "p") return false;
    const tVal = PIECE_VALUES[t.type];
    if (tVal > moverVal + 0.1) return true;
    const defenders = getAttackersOf(chessAfter, t.square, enemy);
    return defenders.length === 0 || (piece.type === "p" && tVal >= 3);
  });

  if (strongTargets.length >= 2) {
    strongTargets.sort((a, b) => PIECE_VALUES[b.type] - PIECE_VALUES[a.type]);
    return strongTargets.slice(0, 2);
  }
  return null;
}

interface LineTactic {
  kind: "pin-absolute" | "pin-relative" | "skewer";
  front: BoardPiece;
  back: BoardPiece;
}

function detectPinOrSkewer(chessAfter: Chess, movedSq: Square, moverColor: PieceColor): LineTactic | null {
  const piece = chessAfter.get(movedSq);
  if (!piece || piece.color !== moverColor) return null;
  if (piece.type !== "b" && piece.type !== "r" && piece.type !== "q") return null;

  const enemy = oppositeColor(moverColor);
  const { f, r } = sqToCoords(movedSq);
  const dirs: Array<[number, number]> = [];
  if (piece.type === "r" || piece.type === "q") dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  if (piece.type === "b" || piece.type === "q") dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);

  let best: LineTactic | null = null;

  for (const [df, dr] of dirs) {
    let cf = f + df;
    let cr = r + dr;
    let first: BoardPiece | null = null;
    while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
      const sq = coordsToSq(cf, cr)!;
      const p = chessAfter.get(sq);
      if (p) {
        if (!first) {
          if (p.color !== enemy) break;
          first = { square: sq, type: p.type, color: enemy };
        } else {
          if (p.color === enemy) {
            const back: BoardPiece = { square: sq, type: p.type, color: enemy };
            if (back.type === "k" && first.type !== "k") {
              return { kind: "pin-absolute", front: first, back };
            }
            if (
              (first.type === "k" || first.type === "q") &&
              back.type !== "p" &&
              PIECE_VALUES[first.type] > PIECE_VALUES[back.type] + 1
            ) {
              best = { kind: "skewer", front: first, back };
            } else if (
              first.type !== "p" &&
              back.type !== "p" &&
              PIECE_VALUES[back.type] > PIECE_VALUES[first.type] + 1 &&
              PIECE_VALUES[piece.type] <= PIECE_VALUES[back.type]
            ) {
              if (!best) best = { kind: "pin-relative", front: first, back };
            }
          }
          break;
        }
      }
      cf += df;
      cr += dr;
    }
  }

  return best;
}

interface DiscoveredTactic {
  isCheck: boolean;
  revealer: BoardPiece;
  target: BoardPiece;
}

function detectDiscoveredAttack(
  chessBefore: Chess,
  chessAfter: Chess,
  fromSq: Square,
  toSq: Square,
  moverColor: PieceColor
): DiscoveredTactic | null {
  const enemy = oppositeColor(moverColor);
  const sliders = getAllPieces(chessAfter).filter(
    (p) =>
      p.color === moverColor &&
      p.square !== toSq &&
      (p.type === "b" || p.type === "r" || p.type === "q")
  );

  for (const slider of sliders) {
    const afterTargets = getEnemyTargetsAttackedByPiece(chessAfter, slider.square);
    if (afterTargets.length === 0) continue;
    const beforeTargets = new Set(
      getEnemyTargetsAttackedByPiece(chessBefore, slider.square).map((t) => t.square)
    );
    for (const t of afterTargets) {
      if (beforeTargets.has(t.square)) continue;
      if (t.type === "k") {
        return { isCheck: true, revealer: slider, target: t };
      }
      if (
        (t.type === "q" || t.type === "r" || (t.type !== "p" && isPieceVulnerable(chessAfter, t.square, enemy))) &&
        slider.square !== fromSq
      ) {
        return { isCheck: false, revealer: slider, target: t };
      }
    }
  }
  return null;
}

function findKingSquare(chess: Chess, color: PieceColor): Square | null {
  for (const p of getAllPieces(chess)) {
    if (p.color === color && p.type === "k") return p.square;
  }
  return null;
}

function isPassedPawn(chess: Chess, sq: Square, color: PieceColor): boolean {
  const p = chess.get(sq);
  if (!p || p.type !== "p" || p.color !== color) return false;
  const { f, r } = sqToCoords(sq);
  const enemy = oppositeColor(color);
  const dir = color === "w" ? 1 : -1;
  for (let cr = r + dir; cr >= 0 && cr <= 7; cr += dir) {
    for (const df of [-1, 0, 1]) {
      const checkSq = coordsToSq(f + df, cr);
      if (!checkSq) continue;
      const cell = chess.get(checkSq);
      if (cell && cell.color === enemy && cell.type === "p") return false;
    }
  }
  return true;
}

/**
 * V2 Strategic detector: Outpost (knight or bishop in enemy territory protected by own pawn,
 * with NO enemy pawns on adjacent files capable of kicking it away).
 */
function isOutpost(chess: Chess, sq: Square, color: PieceColor): boolean {
  const p = chess.get(sq);
  if (!p || p.color !== color || (p.type !== "n" && p.type !== "b")) return false;
  const { f, r } = sqToCoords(sq);
  // Rank 4..6 for White (index 3..5), Rank 5..3 for Black (index 4..2)
  const inEnemyHalf = color === "w" ? r >= 3 && r <= 5 : r <= 4 && r >= 2;
  if (!inEnemyHalf) return false;
  // Must be defended by an own pawn
  const pawnBackRank = color === "w" ? r - 1 : r + 1;
  let pawnDefended = false;
  for (const df of [-1, 1]) {
    const s = coordsToSq(f + df, pawnBackRank);
    if (!s) continue;
    const cell = chess.get(s);
    if (cell && cell.color === color && cell.type === "p") pawnDefended = true;
  }
  if (!pawnDefended) return false;
  // No enemy pawns ahead on adjacent files
  const enemy = oppositeColor(color);
  const dir = color === "w" ? 1 : -1;
  for (let cr = r + dir; cr >= 0 && cr <= 7; cr += dir) {
    for (const df of [-1, 1]) {
      const s = coordsToSq(f + df, cr);
      if (!s) continue;
      const cell = chess.get(s);
      if (cell && cell.color === enemy && cell.type === "p") return false;
    }
  }
  return true;
}

/**
 * V2 Strategic detector: Connected rooks on back rank.
 */
function areRooksConnected(chess: Chess, color: PieceColor): boolean {
  const backRankIdx = color === "w" ? 0 : 7;
  const rooks = getAllPieces(chess).filter(
    (p) => p.color === color && p.type === "r" && sqToCoords(p.square).r === backRankIdx
  );
  if (rooks.length < 2) return false;
  const f1 = sqToCoords(rooks[0].square).f;
  const f2 = sqToCoords(rooks[1].square).f;
  const lo = Math.min(f1, f2);
  const hi = Math.max(f1, f2);
  for (let f = lo + 1; f < hi; f++) {
    if (chess.get(coordsToSq(f, backRankIdx)!)) return false;
  }
  return true;
}

/**
 * V2 Strategic detector: Doubled rooks on same file or Queen+Bishop/Rook battery.
 */
function detectBattery(chess: Chess, toSq: Square, color: PieceColor): "doubled-rooks" | "queen-rook" | "queen-bishop" | null {
  const piece = chess.get(toSq);
  if (!piece || piece.color !== color) return null;
  if (piece.type !== "r" && piece.type !== "q" && piece.type !== "b") return null;
  const { f, r } = sqToCoords(toSq);

  if (piece.type === "r" || piece.type === "q") {
    for (const [df, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      let cf = f + df;
      let cr = r + dr;
      while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
        const cell = chess.get(coordsToSq(cf, cr)!);
        if (cell) {
          if (cell.color === color) {
            if (piece.type === "r" && cell.type === "r") return "doubled-rooks";
            if ((piece.type === "q" && cell.type === "r") || (piece.type === "r" && cell.type === "q")) {
              return "queen-rook";
            }
          }
          break;
        }
        cf += df;
        cr += dr;
      }
    }
  }
  if (piece.type === "b" || piece.type === "q") {
    for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      let cf = f + df;
      let cr = r + dr;
      while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
        const cell = chess.get(coordsToSq(cf, cr)!);
        if (cell) {
          if (cell.color === color && ((piece.type === "q" && cell.type === "b") || (piece.type === "b" && cell.type === "q"))) {
            return "queen-bishop";
          }
          break;
        }
        cf += df;
        cr += dr;
      }
    }
  }
  return null;
}

/**
 * V2 Strategic detector: King luft / prophylaxis against back-rank mate (h3/g3 or h6/g6).
 */
function isKingLuftMove(chessBefore: Chess, chessAfter: Chess, moved: Move): boolean {
  if (moved.piece !== "p" || moved.captured) return false;
  const color = moved.color;
  const enemy = oppositeColor(color);
  // Enemy must have a heavy piece (rook or queen)
  const enemyHasHeavy = getAllPieces(chessAfter).some(
    (p) => p.color === enemy && (p.type === "r" || p.type === "q")
  );
  if (!enemyHasHeavy) return false;

  const kingSq = findKingSquare(chessAfter, color);
  if (!kingSq) return false;
  const k = sqToCoords(kingSq);
  const backRank = color === "w" ? 0 : 7;
  if (k.r !== backRank) return false;
  // Castled kingside (f/g/h) or queenside (a/b/c)
  const pawnFrom = sqToCoords(moved.from);
  const pawnTo = sqToCoords(moved.to);
  const oneStep = Math.abs(pawnTo.r - pawnFrom.r) === 1;
  if (!oneStep) return false;
  if (Math.abs(pawnFrom.f - k.f) > 1) return false;

  // Before the move, all 3 squares directly in front of the king had own pawns blocking escape
  const shieldRank = color === "w" ? 1 : 6;
  let blockedBefore = 0;
  let checkedCount = 0;
  for (const df of [-1, 0, 1]) {
    const s = coordsToSq(k.f + df, shieldRank);
    if (!s) continue;
    checkedCount++;
    const p = chessBefore.get(s);
    if (p && p.color === color && p.type === "p") blockedBefore++;
  }
  return checkedCount >= 2 && blockedBefore === checkedCount;
}

/**
 * V2 Strategic detector: Pawn shield strength around castled king (0..3 pawns).
 */
function countKingShieldPawns(chess: Chess, color: PieceColor): number | null {
  const kingSq = findKingSquare(chess, color);
  if (!kingSq) return null;
  const k = sqToCoords(kingSq);
  const backRank = color === "w" ? 0 : 7;
  if (k.r !== backRank) return null;
  if (k.f >= 3 && k.f <= 4) return null; // Not castled
  const shieldRank1 = color === "w" ? 1 : 6;
  const shieldRank2 = color === "w" ? 2 : 5;
  let score = 0;
  for (const df of [-1, 0, 1]) {
    const s1 = coordsToSq(k.f + df, shieldRank1);
    const s2 = coordsToSq(k.f + df, shieldRank2);
    const p1 = s1 ? chess.get(s1) : null;
    const p2 = s2 ? chess.get(s2) : null;
    if (p1 && p1.color === color && p1.type === "p") score += 1;
    else if (p2 && p2.color === color && p2.type === "p") score += 0.6;
  }
  return score;
}

function countIsolatedPawns(chess: Chess, color: PieceColor): number {
  const pawnFiles = new Set<number>();
  const pawns = getAllPieces(chess).filter((p) => p.color === color && p.type === "p");
  for (const p of pawns) pawnFiles.add(sqToCoords(p.square).f);
  let isolated = 0;
  for (const p of pawns) {
    const f = sqToCoords(p.square).f;
    if (!pawnFiles.has(f - 1) && !pawnFiles.has(f + 1)) isolated++;
  }
  return isolated;
}

function getFileStatus(chess: Chess, fileIdx: number, color: PieceColor): "open" | "semi-open" | "closed" {
  let ownPawns = 0;
  let enemyPawns = 0;
  const enemy = oppositeColor(color);
  for (let r = 0; r < 8; r++) {
    const sq = coordsToSq(fileIdx, r)!;
    const p = chess.get(sq);
    if (p && p.type === "p") {
      if (p.color === color) ownPawns++;
      else if (p.color === enemy) enemyPawns++;
    }
  }
  if (ownPawns === 0 && enemyPawns === 0) return "open";
  if (ownPawns === 0 && enemyPawns > 0) return "semi-open";
  return "closed";
}

function getNonPawnMaterial(chess: Chess, color: PieceColor): number {
  let sum = 0;
  for (const p of getAllPieces(chess)) {
    if (p.color === color && p.type !== "p" && p.type !== "k") {
      sum += PIECE_VALUES[p.type];
    }
  }
  return sum;
}

function getTotalMaterial(chess: Chess, color: PieceColor): number {
  let sum = 0;
  for (const p of getAllPieces(chess)) {
    if (p.color === color && p.type !== "k") {
      sum += PIECE_VALUES[p.type];
    }
  }
  return sum;
}

function detectGamePhase(chess: Chess, ply: number): "opening" | "middlegame" | "endgame" {
  const pieces = getAllPieces(chess);
  const queens = pieces.filter((p) => p.type === "q").length;
  const wMat = getNonPawnMaterial(chess, "w");
  const bMat = getNonPawnMaterial(chess, "b");
  if ((queens === 0 && wMat <= 13 && bMat <= 13) || (wMat <= 10 && bMat <= 10)) {
    return "endgame";
  }
  if (ply <= 18 && wMat >= 24 && bMat >= 24) {
    return "opening";
  }
  return "middlegame";
}

function detectEndgameType(chess: Chess): "opposite-bishops" | "rook-endgame" | "pawn-endgame" | null {
  const pieces = getAllPieces(chess).filter((p) => p.type !== "k" && p.type !== "p");
  if (pieces.length === 0) return "pawn-endgame";
  if (pieces.every((p) => p.type === "r")) return "rook-endgame";
  const wBishops = pieces.filter((p) => p.color === "w" && p.type === "b");
  const bBishops = pieces.filter((p) => p.color === "b" && p.type === "b");
  if (
    pieces.length === 2 &&
    wBishops.length === 1 &&
    bBishops.length === 1 &&
    squareColorParity(wBishops[0].square) !== squareColorParity(bBishops[0].square)
  ) {
    return "opposite-bishops";
  }
  return null;
}

function countDoubledPawns(chess: Chess, color: PieceColor): number {
  let doubled = 0;
  for (let f = 0; f < 8; f++) {
    let count = 0;
    for (let r = 0; r < 8; r++) {
      const p = chess.get(coordsToSq(f, r)!);
      if (p && p.color === color && p.type === "p") count++;
    }
    if (count > 1) doubled += count - 1;
  }
  return doubled;
}

function tryPlayMove(chess: Chess, sanOrUci: string): Move | null {
  try {
    const copy = new Chess(chess.fen());
    const m = copy.move(sanOrUci);
    if (m) return m;
  } catch {}
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(sanOrUci)) {
    try {
      const copy = new Chess(chess.fen());
      const m = copy.move({
        from: sanOrUci.slice(0, 2) as Square,
        to: sanOrUci.slice(2, 4) as Square,
        promotion: sanOrUci[4]?.toLowerCase() as PieceSymbol | undefined,
      });
      if (m) return m;
    } catch {}
  }
  return null;
}

interface MoveTacticalSnapshot {
  move: Move;
  phase: "opening" | "middlegame" | "endgame";
  isMate: boolean;
  isCheck: boolean;
  isDoubleCheck: boolean;
  fork: BoardPiece[] | null;
  pinOrSkewer: LineTactic | null;
  discovered: DiscoveredTactic | null;
  capturedFreePiece: BoardPiece | null;
  wonExchange: boolean;
  promotedTo: PieceSymbol | null;
  savedPiece: boolean;
  defendedAlly: BoardPiece | null;
  castled: "kingside" | "queenside" | null;
  isDevelopment: boolean;
  controlsCenter: boolean;
  rookOnOpenFile: "open" | "semi-open" | null;
  rookOnSeventh: boolean;
  connectedRooks: boolean;
  battery: "doubled-rooks" | "queen-rook" | "queen-bishop" | null;
  outpost: boolean;
  kingLuft: boolean;
  damagedEnemyKingShield: boolean;
  damagedOwnKingShield: boolean;
  isolatedEnemyPawn: boolean;
  mobilityDelta: number;
  endgameType: "opposite-bishops" | "rook-endgame" | "pawn-endgame" | null;
  createdPassedPawn: boolean;
  advancedPassedPawn: boolean;
  wonBishopPair: boolean;
  doubledEnemyPawns: boolean;
  queenTrade: boolean;
  activatedKingEndgame: boolean;
  leftMovedPieceHanging: boolean;
  newHangingPieces: BoardPiece[];
  netMaterialDeltaAfterPv: number;
}

function inspectMove(
  fenBefore: string,
  moveSpec: string,
  ply: number,
  followUpLine?: string[]
): MoveTacticalSnapshot | null {
  let chessBefore: Chess;
  try {
    chessBefore = new Chess(fenBefore);
  } catch {
    return null;
  }

  const played = tryPlayMove(chessBefore, moveSpec);
  if (!played) return null;

  const chessAfter = new Chess(fenBefore);
  chessAfter.move({
    from: played.from,
    to: played.to,
    promotion: played.promotion,
  });

  const mover = played.color;
  const enemy = oppositeColor(mover);
  const phase = detectGamePhase(chessAfter, ply);

  const isMate = chessAfter.isCheckmate();
  const isCheck = chessAfter.inCheck();
  const enemyKingSq = findKingSquare(chessAfter, enemy);
  const kingAttackers = enemyKingSq ? getAttackersOf(chessAfter, enemyKingSq, mover) : [];
  const isDoubleCheck = isCheck && kingAttackers.length >= 2;

  const fork = detectFork(chessAfter, played.to, mover);
  const pinOrSkewer = detectPinOrSkewer(chessAfter, played.to, mover);
  const discovered = detectDiscoveredAttack(chessBefore, chessAfter, played.from, played.to, mover);

  let capturedFreePiece: BoardPiece | null = null;
  let wonExchange = false;
  if (played.captured) {
    const capVal = PIECE_VALUES[played.captured];
    const moverVal = PIECE_VALUES[played.piece];
    const enemyDefendersAfter = getAttackersOf(chessAfter, played.to, enemy);
    if (enemyDefendersAfter.length === 0 && played.captured !== "p") {
      capturedFreePiece = { square: played.to, type: played.captured, color: enemy };
    } else if (capVal >= moverVal + 1.5) {
      wonExchange = true;
    }
  }

  const promotedTo = played.promotion || null;

  // Saved moved piece
  const wasVulnerableBefore = isPieceVulnerable(chessBefore, played.from, mover);
  const isVulnerableAfter = isPieceVulnerable(chessAfter, played.to, mover);
  const savedPiece = wasVulnerableBefore && !isVulnerableAfter && played.piece !== "p";

  // V2: Defended an allied non-pawn piece that was vulnerable before and is safe now
  let defendedAlly: BoardPiece | null = null;
  const controlledAfter = new Set(getSquaresControlledByPiece(chessAfter, played.to));
  for (const ally of getAllPieces(chessBefore)) {
    if (ally.color !== mover || ally.type === "k" || ally.type === "p" || ally.square === played.from) continue;
    if (isPieceVulnerable(chessBefore, ally.square, mover) && !isPieceVulnerable(chessAfter, ally.square, mover)) {
      if (controlledAfter.has(ally.square) || chessAfter.get(ally.square)) {
        defendedAlly = ally;
        break;
      }
    }
  }

  const castled: "kingside" | "queenside" | null =
    played.flags.includes("k") ? "kingside" : played.flags.includes("q") ? "queenside" : null;

  const homeRank = mover === "w" ? "1" : "8";
  const isDevelopment =
    phase === "opening" &&
    (played.piece === "n" || played.piece === "b") &&
    played.from[1] === homeRank &&
    played.to[1] !== homeRank;

  const controlsCenter =
    CENTER_SQUARES.has(played.to) ||
    (played.piece === "p" &&
      phase === "opening" &&
      (played.to === "c4" || played.to === "c5" || played.to === "f4" || played.to === "f5"));

  const toCoords = sqToCoords(played.to);
  const fromCoords = sqToCoords(played.from);
  let rookOnOpenFile: "open" | "semi-open" | null = null;
  if (played.piece === "r" && toCoords.f !== fromCoords.f) {
    const st = getFileStatus(chessAfter, toCoords.f, mover);
    if (st === "open" || st === "semi-open") rookOnOpenFile = st;
  }
  const seventhRank = mover === "w" ? "7" : "2";
  const rookOnSeventh = played.piece === "r" && played.to[1] === seventhRank && played.from[1] !== seventhRank;

  // V2 Strategic checks
  const connectedRooks = !areRooksConnected(chessBefore, mover) && areRooksConnected(chessAfter, mover) && !castled;
  const battery = detectBattery(chessAfter, played.to, mover);
  const outpost = !isOutpost(chessBefore, played.from, mover) && isOutpost(chessAfter, played.to, mover);
  const kingLuft = isKingLuftMove(chessBefore, chessAfter, played);

  const enemyShieldBefore = countKingShieldPawns(chessBefore, enemy);
  const enemyShieldAfter = countKingShieldPawns(chessAfter, enemy);
  const damagedEnemyKingShield =
    enemyShieldBefore !== null && enemyShieldAfter !== null && enemyShieldAfter <= enemyShieldBefore - 0.8;

  const ownShieldBefore = countKingShieldPawns(chessBefore, mover);
  const ownShieldAfter = countKingShieldPawns(chessAfter, mover);
  const damagedOwnKingShield =
    !kingLuft &&
    ownShieldBefore !== null &&
    ownShieldAfter !== null &&
    ownShieldAfter <= ownShieldBefore - 0.8;

  const isolatedEnemyPawn =
    played.captured !== undefined &&
    countIsolatedPawns(chessAfter, enemy) > countIsolatedPawns(chessBefore, enemy);

  const mobBefore = getSquaresControlledByPiece(chessBefore, played.from).length;
  const mobAfter = getSquaresControlledByPiece(chessAfter, played.to).length;
  const mobilityDelta = played.piece !== "p" && played.piece !== "k" ? mobAfter - mobBefore : 0;

  const endgameType = phase === "endgame" ? detectEndgameType(chessAfter) : null;

  const passedAfter = played.piece === "p" && !promotedTo && isPassedPawn(chessAfter, played.to, mover);
  const passedBefore = played.piece === "p" && isPassedPawn(chessBefore, played.from, mover);
  const createdPassedPawn = passedAfter && !passedBefore;
  const advancedPassedPawn = passedAfter && passedBefore && (mover === "w" ? toCoords.r >= 4 : toCoords.r <= 3);

  const enemyBishopsBefore = getAllPieces(chessBefore).filter((p) => p.color === enemy && p.type === "b").length;
  const ownBishopsAfter = getAllPieces(chessAfter).filter((p) => p.color === mover && p.type === "b").length;
  const wonBishopPair = played.captured === "b" && enemyBishopsBefore === 2 && ownBishopsAfter === 2;

  const doubledEnemyPawns =
    played.captured !== undefined &&
    countDoubledPawns(chessAfter, enemy) > countDoubledPawns(chessBefore, enemy);

  const queenTrade = played.piece === "q" && played.captured === "q";

  const activatedKingEndgame =
    phase === "endgame" &&
    played.piece === "k" &&
    EXTENDED_CENTER.has(played.to) &&
    !EXTENDED_CENTER.has(played.from);

  const hangingBefore = new Set(
    getAllPieces(chessBefore)
      .filter((p) => p.color === mover && p.type !== "p" && p.type !== "k" && isPieceVulnerable(chessBefore, p.square, mover))
      .map((p) => p.square)
  );
  const leftMovedPieceHanging = isVulnerableAfter && played.piece !== "p";
  const newHangingPieces = getAllPieces(chessAfter).filter(
    (p) =>
      p.color === mover &&
      p.type !== "p" &&
      p.type !== "k" &&
      isPieceVulnerable(chessAfter, p.square, mover) &&
      (p.square === played.to || !hangingBefore.has(p.square))
  );

  let netMaterialDeltaAfterPv = 0;
  if (followUpLine && followUpLine.length > 0) {
    try {
      const sim = new Chess(chessAfter.fen());
      const startDiff = getTotalMaterial(chessBefore, mover) - getTotalMaterial(chessBefore, enemy);
      const steps = Math.min(followUpLine.length, 4);
      for (let i = 0; i < steps; i++) {
        const res = tryPlayMove(sim, followUpLine[i]);
        if (!res) break;
        sim.move({ from: res.from, to: res.to, promotion: res.promotion });
      }
      const endDiff = getTotalMaterial(sim, mover) - getTotalMaterial(sim, enemy);
      netMaterialDeltaAfterPv = Number((endDiff - startDiff).toFixed(1));
    } catch {}
  }

  return {
    move: played,
    phase,
    isMate,
    isCheck,
    isDoubleCheck,
    fork,
    pinOrSkewer,
    discovered,
    capturedFreePiece,
    wonExchange,
    promotedTo,
    savedPiece,
    defendedAlly,
    castled,
    isDevelopment,
    controlsCenter,
    rookOnOpenFile,
    rookOnSeventh,
    connectedRooks,
    battery,
    outpost,
    kingLuft,
    damagedEnemyKingShield,
    damagedOwnKingShield,
    isolatedEnemyPawn,
    mobilityDelta,
    endgameType,
    createdPassedPawn,
    advancedPassedPawn,
    wonBishopPair,
    doubledEnemyPawns,
    queenTrade,
    activatedKingEndgame,
    leftMovedPieceHanging,
    newHangingPieces,
    netMaterialDeltaAfterPv,
  };
}

/**
 * V2 Multi-move narrative generator: walks up to 4 plies of a PV line and explains the concrete
 * cause-and-effect sequence (captures, forks, forced mate, net material swing).
 */
function buildSequenceNarrative(
  startFen: string,
  lineSan: string[] | undefined,
  perspectiveColor: PieceColor,
  lang: AppLanguage,
  isRefutation: boolean
): string | undefined {
  if (!lineSan || lineSan.length < 2) return undefined;
  let sim: Chess;
  try {
    sim = new Chess(startFen);
  } catch {
    return undefined;
  }

  const enemy = oppositeColor(perspectiveColor);
  const startMat = getTotalMaterial(sim, perspectiveColor) - getTotalMaterial(sim, enemy);
  const playedMoves: Move[] = [];
  let mateReachedBy: PieceColor | null = null;
  let capturedPiecesByFirstSide: PieceSymbol[] = [];
  const firstMover = sim.turn();

  for (let i = 0; i < Math.min(lineSan.length, 4); i++) {
    const m = tryPlayMove(sim, lineSan[i]);
    if (!m) break;
    sim.move({ from: m.from, to: m.to, promotion: m.promotion });
    playedMoves.push(m);
    if (m.captured && m.color === firstMover && m.captured !== "p") {
      capturedPiecesByFirstSide.push(m.captured);
    }
    if (sim.isCheckmate()) {
      mateReachedBy = m.color;
      break;
    }
  }

  if (playedMoves.length < 2) return undefined;
  const endMat = getTotalMaterial(sim, perspectiveColor) - getTotalMaterial(sim, enemy);
  const matDelta = Number((endMat - startMat).toFixed(1));
  const seqStr = playedMoves.map((m) => m.san).join(" ");

  if (mateReachedBy) {
    return lang === "en"
      ? `The forcing line ${seqStr} culminates in checkmate.`
      : `A sequência forçada ${seqStr} culmina em xeque-mate.`;
  }

  if (isRefutation && matDelta <= -1.5) {
    const lossPts = Math.abs(Math.round(matDelta));
    const majorCap = capturedPiecesByFirstSide.sort((a, b) => PIECE_VALUES[b] - PIECE_VALUES[a])[0];
    if (majorCap && lossPts >= 2) {
      return lang === "en"
        ? `Following ${seqStr}, the opponent wins ${pieceName(majorCap, "en", true)} (net ~${lossPts} points of material).`
        : `Na sequência ${seqStr}, o adversário ganha ${pieceName(majorCap, "pt", true)} (prejuízo líquido de ~${lossPts} pontos de material).`;
    }
    return lang === "en"
      ? `After ${seqStr}, you come out down ~${lossPts} points of material.`
      : `Após ${seqStr}, você sai com cerca de ${lossPts} pontos a menos de material.`;
  }

  if (!isRefutation && matDelta >= 1.5) {
    const gainPts = Math.round(matDelta);
    return lang === "en"
      ? `The continuation ${seqStr} nets roughly +${gainPts} points of material.`
      : `A continuação ${seqStr} garante um ganho líquido de aproximadamente +${gainPts} pontos de material.`;
  }

  return undefined;
}

function collectPositionalNotes(snap: MoveTacticalSnapshot | null, lang: AppLanguage, excludeErrorMove: boolean): string[] {
  if (!snap || excludeErrorMove) return [];
  const notes: string[] = [];
  const add = (pt: string, en: string) => {
    const text = lang === "en" ? en : pt;
    if (!notes.includes(text) && notes.length < 2) notes.push(text);
  };

  if (snap.outpost) {
    add(
      `Instala um posto avançado sólido em ${snap.move.to} sem peões inimigos para expulsá-lo.`,
      `Establishes a strong outpost on ${snap.move.to} that enemy pawns cannot challenge.`
    );
  }
  if (snap.damagedEnemyKingShield) {
    add(
      "Danifica o escudo de peões do rei adversário, abrindo linhas de ataque.",
      "Damages the opponent's king pawn shield, opening attacking lines."
    );
  }
  if (snap.defendedAlly) {
    add(
      `Protege ${pieceOnSquareLabel(snap.defendedAlly.type, snap.defendedAlly.square, "pt")} que estava sob ameaça.`,
      `Defends ${pieceOnSquareLabel(snap.defendedAlly.type, snap.defendedAlly.square, "en")} which was under threat.`
    );
  }
  if (snap.battery === "doubled-rooks") {
    add(
      `Dobra as torres na coluna ${snap.move.to[0]}, multiplicando a pressão.`,
      `Doubles rooks on the ${snap.move.to[0]}-file to maximize pressure.`
    );
  } else if (snap.battery === "queen-bishop") {
    add(
      "Forma uma bateria de Dama e Bispo mirando diretamente o campo adversário.",
      "Forms a Queen-and-Bishop battery aimed at the opponent's camp."
    );
  } else if (snap.battery === "queen-rook") {
    add(
      `Alinha Dama e Torre em bateria pesada na coluna ${snap.move.to[0]}.`,
      `Aligns Queen and Rook into a heavy battery on the ${snap.move.to[0]}-file.`
    );
  }
  if (snap.connectedRooks) {
    add(
      "Conecta as torres na primeira fileira, completando o desenvolvimento.",
      "Connects the rooks on the back rank, completing development."
    );
  }
  if (snap.kingLuft) {
    add(
      "Cria um respiro (luft) para o rei, prevenindo temas de mate na última fileira.",
      "Creates luft (breathing room) for the king against back-rank mate threats."
    );
  }
  if (snap.isolatedEnemyPawn) {
    add(
      "Cria uma fraqueza estrutural deixando um peão adversário isolado.",
      "Creates a structural weakness by isolating an enemy pawn."
    );
  }
  if (snap.doubledEnemyPawns) {
    add(
      "Enfraquece a estrutura rival dobrando seus peões.",
      "Damages the opponent's pawn structure by doubling their pawns."
    );
  }
  if (snap.mobilityDelta >= 4 && !snap.isDevelopment) {
    add(
      `Ativa fortemente ${pieceName(snap.move.piece, "pt", true)}, ganhando +${snap.mobilityDelta} casas de alcance.`,
      `Significantly activates ${pieceName(snap.move.piece, "en", true)}, gaining +${snap.mobilityDelta} squares of scope.`
    );
  }
  if (snap.endgameType === "opposite-bishops") {
    add(
      "Final de bispos de cores opostas — forte tendência de bloqueio e recursos defensivos.",
      "Opposite-colored bishops endgame — strong drawing and blockade tendencies."
    );
  } else if (snap.endgameType === "rook-endgame" && snap.rookOnOpenFile) {
    add(
      "Em finais de torres, atividade da torre na coluna aberta é o fator decisivo.",
      "In rook endgames, rook activity on open files is paramount."
    );
  }

  return notes;
}

function describeTacticBrief(snap: MoveTacticalSnapshot, lang: AppLanguage): string | null {
  const san = snap.move.san;
  if (snap.isMate) {
    return lang === "en" ? `delivers checkmate with ${san}` : `aplica xeque-mate com ${san}`;
  }
  if (snap.isDoubleCheck) {
    return lang === "en" ? `delivers a devastating double check with ${san}` : `aplica um xeque duplo devastador com ${san}`;
  }
  if (snap.discovered?.isCheck) {
    return lang === "en"
      ? `unleashes a discovered check from ${pieceOnSquareLabel(snap.discovered.revealer.type, snap.discovered.revealer.square, lang)}`
      : `libera um xeque descoberto com ${pieceOnSquareLabel(snap.discovered.revealer.type, snap.discovered.revealer.square, lang)}`;
  }
  if (snap.fork) {
    const [t1, t2] = snap.fork;
    return lang === "en"
      ? `forks ${pieceOnSquareLabel(t1.type, t1.square, lang)} and ${pieceOnSquareLabel(t2.type, t2.square, lang)}`
      : `aplica um garfo ${inPieceOnSquarePt(t1.type, t1.square)} e ${inPieceOnSquarePt(t2.type, t2.square)}`;
  }
  if (snap.pinOrSkewer) {
    const { kind, front, back } = snap.pinOrSkewer;
    if (kind === "pin-absolute") {
      return lang === "en"
        ? `pins ${pieceOnSquareLabel(front.type, front.square, lang)} directly to the king`
        : `crava ${pieceOnSquareLabel(front.type, front.square, lang)} diretamente contra o rei`;
    }
    if (kind === "pin-relative") {
      return lang === "en"
        ? `pins ${pieceOnSquareLabel(front.type, front.square, lang)} against ${pieceOnSquareLabel(back.type, back.square, lang)}`
        : `crava ${pieceOnSquareLabel(front.type, front.square, lang)} contra ${pieceOnSquareLabel(back.type, back.square, lang)}`;
    }
    return lang === "en"
      ? `skewers ${pieceOnSquareLabel(front.type, front.square, lang)} with ${pieceOnSquareLabel(back.type, back.square, lang)} behind it`
      : `aplica um espeto ${inPieceOnSquarePt(front.type, front.square)} com ${pieceOnSquareLabel(back.type, back.square, lang)} atrás`;
  }
  if (snap.discovered) {
    return lang === "en"
      ? `creates a discovered attack on ${pieceOnSquareLabel(snap.discovered.target.type, snap.discovered.target.square, lang)}`
      : `cria um ataque descoberto contra ${pieceOnSquareLabel(snap.discovered.target.type, snap.discovered.target.square, lang)}`;
  }
  if (snap.promotedTo) {
    return lang === "en"
      ? `promotes the pawn to a ${pieceName(snap.promotedTo, lang)}`
      : `promove o peão a ${pieceName(snap.promotedTo, lang)}`;
  }
  if (snap.capturedFreePiece) {
    return lang === "en"
      ? `wins the undefended ${pieceName(snap.capturedFreePiece.type, lang)} on ${snap.capturedFreePiece.square}`
      : `captura ${pieceOnSquareLabel(snap.capturedFreePiece.type, snap.capturedFreePiece.square, lang)} sem defesa`;
  }
  if (snap.wonExchange) {
    return lang === "en"
      ? `wins material by capturing ${pieceOnSquareLabel(snap.move.captured!, snap.move.to, lang)}`
      : `ganha material capturando ${pieceOnSquareLabel(snap.move.captured!, snap.move.to, lang)}`;
  }
  if (snap.outpost) {
    return lang === "en"
      ? `plants ${pieceName(snap.move.piece, lang, true)} on a permanent outpost on ${snap.move.to}`
      : `instala ${pieceName(snap.move.piece, lang, true)} em um posto avançado permanente em ${snap.move.to}`;
  }
  if (snap.damagedEnemyKingShield) {
    return lang === "en"
      ? "shatters the opponent's king pawn shelter to open attacking lines"
      : "quebra o escudo de peões do rei adversário abrindo linhas de ataque";
  }
  if (snap.castled === "kingside") {
    return lang === "en" ? "tucks the king to safety with kingside castling" : "protege o rei com o roque curto e conecta as torres";
  }
  if (snap.castled === "queenside") {
    return lang === "en" ? "castles queenside and activates the rook on the d-file" : "faz o roque grande e ativa a torre na coluna d";
  }
  if (snap.rookOnSeventh) {
    return lang === "en" ? "invades the 7th rank with the rook" : "invade a 7ª fileira com a torre";
  }
  if (snap.rookOnOpenFile === "open") {
    return lang === "en"
      ? `seizes the open ${snap.move.to[0]}-file with the rook`
      : `domina a coluna aberta ${snap.move.to[0]} com a torre`;
  }
  if (snap.rookOnOpenFile === "semi-open") {
    return lang === "en"
      ? `aligns the rook on the semi-open ${snap.move.to[0]}-file`
      : `posiciona a torre na coluna semiaberta ${snap.move.to[0]}`;
  }
  if (snap.createdPassedPawn) {
    return lang === "en"
      ? `creates a dangerous passed pawn on ${snap.move.to}`
      : `cria um peão passado perigoso em ${snap.move.to}`;
  }
  if (snap.advancedPassedPawn) {
    return lang === "en"
      ? `pushes the passed pawn forward to ${snap.move.to}`
      : `avança o peão passado para ${snap.move.to}`;
  }
  if (snap.savedPiece) {
    return lang === "en"
      ? `rescues ${pieceName(snap.move.piece, lang, true)} from danger`
      : `salva ${pieceName(snap.move.piece, lang, true)} que estava sob ataque`;
  }
  if (snap.defendedAlly) {
    return lang === "en"
      ? `defends ${pieceOnSquareLabel(snap.defendedAlly.type, snap.defendedAlly.square, lang)} against capture`
      : `defende ${pieceOnSquareLabel(snap.defendedAlly.type, snap.defendedAlly.square, lang)} que estava sob ataque`;
  }
  if (snap.kingLuft) {
    return lang === "en"
      ? "creates an escape square (luft) for the king against back-rank threats"
      : "abre um respiro (luft) para o rei evitar ameaças de mate na última fileira";
  }
  if (snap.battery === "doubled-rooks") {
    return lang === "en"
      ? `doubles rooks on the ${snap.move.to[0]}-file`
      : `dobra as torres na coluna ${snap.move.to[0]}`;
  }
  if (snap.isDevelopment) {
    return lang === "en"
      ? `develops ${pieceName(snap.move.piece, lang, true)} actively to ${snap.move.to}`
      : `desenvolve ${pieceName(snap.move.piece, lang, true)} de forma ativa para ${snap.move.to}`;
  }
  if (snap.controlsCenter) {
    return lang === "en"
      ? `fights for control of the center on ${snap.move.to}`
      : `disputa o controle do centro em ${snap.move.to}`;
  }
  if (snap.activatedKingEndgame) {
    return lang === "en"
      ? "centralizes the king for the endgame"
      : "centraliza o rei para assumir papel ativo no final";
  }
  if (snap.wonBishopPair) {
    return lang === "en" ? "secures the bishop pair" : "garante o par de bispos";
  }
  if (snap.queenTrade) {
    return lang === "en" ? "simplifies by trading queens" : "simplifica a posição trocando as damas";
  }
  if (snap.connectedRooks) {
    return lang === "en" ? "connects the rooks on the back rank" : "conecta as torres na primeira fileira";
  }
  if (snap.mobilityDelta >= 4) {
    return lang === "en"
      ? `reactivates ${pieceName(snap.move.piece, lang, true)} toward a much more active square on ${snap.move.to}`
      : `reativa ${pieceName(snap.move.piece, lang, true)} para uma casa muito mais ativa em ${snap.move.to}`;
  }
  return null;
}

function collectTags(snap: MoveTacticalSnapshot | null, cls: Classification | undefined, lang: AppLanguage): string[] {
  const tags: string[] = [];
  const add = (pt: string, en: string) => {
    const label = lang === "en" ? en : pt;
    if (!tags.includes(label) && tags.length < 3) tags.push(label);
  };

  if (cls === "theory") add("Teoria", "Opening Theory");
  if (cls === "brilliant") add("Sacrifício / Brilhante", "Brilliant Tactic");
  if (cls === "critical") add("Lance Único", "Only Move");
  if (cls === "miss") add("Chance Perdida", "Missed Win");

  if (!snap) return tags;
  if (snap.isMate) add("Xeque-Mate", "Checkmate");
  if (snap.isDoubleCheck) add("Xeque Duplo", "Double Check");
  if (snap.discovered?.isCheck) add("Xeque Descoberto", "Discovered Check");
  else if (snap.discovered) add("Ataque Descoberto", "Discovered Attack");
  if (snap.fork) add("Garfo", "Fork");
  if (snap.pinOrSkewer?.kind === "skewer") add("Espeto", "Skewer");
  else if (snap.pinOrSkewer) add("Cravada", "Pin");
  if (snap.promotedTo) add("Promoção", "Promotion");
  if (snap.capturedFreePiece || snap.wonExchange) add("Ganho de Material", "Material Gain");
  if (snap.outpost) add("Posto Avançado", "Outpost");
  if (snap.damagedEnemyKingShield) add("Ataque ao Rei", "Kingside Attack");
  if (snap.castled) add("Segurança do Rei", "King Safety");
  if (snap.kingLuft) add("Profilaxia", "Prophylaxis");
  if (snap.rookOnSeventh) add("Torre na 7ª", "Rook on 7th");
  else if (snap.battery === "doubled-rooks") add("Torres Dobradas", "Doubled Rooks");
  else if (snap.rookOnOpenFile === "open") add("Coluna Aberta", "Open File");
  if (snap.createdPassedPawn || snap.advancedPassedPawn) add("Peão Passado", "Passed Pawn");
  if (snap.isDevelopment) add("Desenvolvimento", "Development");
  if (snap.controlsCenter) add("Centro", "Center Control");
  if (snap.savedPiece || snap.defendedAlly) add("Defesa", "Defense");
  if (snap.wonBishopPair) add("Par de Bispos", "Bishop Pair");
  if (snap.isolatedEnemyPawn || snap.doubledEnemyPawns) add("Estrutura", "Pawn Structure");
  if (snap.activatedKingEndgame) add("Rei Ativo", "Active King");
  if (snap.isCheck && !snap.isMate && !snap.isDoubleCheck) add("Xeque", "Check");
  return tags;
}

function moodForClassification(cls?: Classification): MoveCoachMood {
  switch (cls) {
    case "brilliant":
      return "brilliant";
    case "critical":
      return "great";
    case "best":
    case "excellent":
      return "positive";
    case "okay":
    case "theory":
    case "forced":
    case "risky":
      return "neutral";
    case "inaccuracy":
    case "miss":
      return "warning";
    case "mistake":
    case "blunder":
      return "danger";
    default:
      return "neutral";
  }
}

function formatLinePreview(moves: string[] | undefined, startPly: number, startsWithWhite: boolean): string | undefined {
  if (!moves || moves.length === 0) return undefined;
  const parts: string[] = [];
  let ply = startPly;
  let isWhite = startsWithWhite;
  for (let i = 0; i < Math.min(moves.length, 4); i++) {
    const moveNum = Math.ceil(ply / 2);
    if (isWhite) {
      parts.push(`${moveNum}.${moves[i]}`);
    } else if (i === 0) {
      parts.push(`${moveNum}...${moves[i]}`);
    } else {
      parts.push(moves[i]);
    }
    ply++;
    isWhite = !isWhite;
  }
  return parts.join(" ");
}

export interface ExplainMoveInput {
  moveInfo: GameReportMoveSummary;
  fenBefore: string;
  fenAfter: string;
  lang: AppLanguage;
  openingDisplayName?: string;
}

/**
 * V2 Deterministic, hallucination-free tactical and positional move explainer
 * backed by chess.js verification + Stockfish GameReport evaluations & PVs.
 */
export function explainReportMove(input: ExplainMoveInput): MoveCoachExplanation {
  const base = explainReportMoveCore(input);
  const { moveInfo, fenBefore, fenAfter } = input;
  const playedSnap = inspectMove(fenBefore, moveInfo.san, moveInfo.ply, moveInfo.replyLineSan);
  const visuals = buildCoachVisuals({
    fenBefore,
    fenAfter,
    playedSan: moveInfo.san,
    classification: moveInfo.classification,
    bestMoveSan: moveInfo.bestMoveSan,
    bestMoveUci: moveInfo.bestMoveUci,
    bestLineSan: moveInfo.bestLineSan,
    replyFirstUci: moveInfo.replyLineUci?.[0],
    replyFirstSan: moveInfo.replyLineSan?.[0],
    forkTargets: playedSnap?.fork?.map((t) => t.square),
    pinFrontSq: playedSnap?.pinOrSkewer?.front.square,
    pinBackSq: playedSnap?.pinOrSkewer?.back.square,
    isOutpost: playedSnap?.outpost,
  });
  return { ...base, visuals };
}

function explainReportMoveCore(input: ExplainMoveInput): MoveCoachExplanation {
  const { moveInfo, fenBefore, fenAfter, lang, openingDisplayName } = input;
  const isEn = lang === "en";
  const cls = moveInfo.classification;
  const san = moveInfo.san;
  const mover = moveInfo.color;
  const bestSan = moveInfo.bestMoveSan;
  const bestUci = moveInfo.bestMoveUci;
  const playedBest = !bestSan || bestSan === san;

  const playedSnap = inspectMove(fenBefore, san, moveInfo.ply, moveInfo.replyLineSan);
  const bestSnap =
    !playedBest && (bestSan || bestUci)
      ? inspectMove(fenBefore, bestSan || bestUci!, moveInfo.ply, moveInfo.bestLineSan?.slice(1))
      : null;

  const replyFirst = moveInfo.replyLineSan?.[0] || moveInfo.replyLineUci?.[0];
  const replySnap = replyFirst
    ? inspectMove(fenAfter, replyFirst, moveInfo.ply + 1, moveInfo.replyLineSan?.slice(1))
    : null;

  const cpBefore = evalForMoverCp(moveInfo.evalBefore, mover);
  const cpAfter = evalForMoverCp(moveInfo.evalAfter, mover);
  const mateBefore = formatMateInfo(moveInfo.evalBefore, mover);
  const mateAfter = formatMateInfo(moveInfo.evalAfter, mover);
  const evalAfterStr = moveInfo.evalAfter ? stringifyEvaluation(moveInfo.evalAfter) : "";
  const evalBeforeStr = moveInfo.evalBefore ? stringifyEvaluation(moveInfo.evalBefore) : "";

  const tags = collectTags(playedSnap, cls, lang);
  const mood = moodForClassification(cls);
  const bestLinePreview = !playedBest
    ? formatLinePreview(moveInfo.bestLineSan, moveInfo.ply, mover === "w")
    : undefined;
  const refutationPreview =
    cls === "blunder" || cls === "mistake" || cls === "inaccuracy"
      ? formatLinePreview(moveInfo.replyLineSan, moveInfo.ply + 1, mover !== "w")
      : undefined;

  const playedBrief = playedSnap ? describeTacticBrief(playedSnap, lang) : null;
  const bestBrief = bestSnap ? describeTacticBrief(bestSnap, lang) : null;
  const replyBrief = replySnap ? describeTacticBrief(replySnap, lang) : null;

  const isErrorClass = cls === "blunder" || cls === "mistake" || cls === "inaccuracy";
  const positionalNotes = collectPositionalNotes(playedSnap, lang, isErrorClass);
  const sequenceNarrative = isErrorClass
    ? buildSequenceNarrative(fenAfter, moveInfo.replyLineSan, mover, lang, true)
    : !playedBest && cls === "miss"
      ? buildSequenceNarrative(fenBefore, moveInfo.bestLineSan, mover, lang, false)
      : buildSequenceNarrative(fenAfter, moveInfo.replyLineSan, mover, lang, false);

  // === 1. CHECKMATE ===
  if (playedSnap?.isMate) {
    return {
      headline: isEn ? "Checkmate!" : "Xeque-mate!",
      summary: isEn
        ? `${san} ends the game immediately with checkmate for ${sideName(mover, lang)}.`
        : `${san} encerra a partida imediatamente com xeque-mate para ${sideName(mover, lang)}!`,
      tags: isEn ? ["Checkmate"] : ["Xeque-Mate"],
      mood: "brilliant",
    };
  }

  // === 2. BOOK / THEORY ===
  if (cls === "theory") {
    const opName = openingDisplayName || moveInfo.opening;
    return {
      headline: isEn ? "Solid opening theory" : "Lance teórico conhecido",
      summary: opName
        ? isEn
          ? `${san} follows established theory in the ${opName}${playedBrief ? ` and ${playedBrief}` : ""}.`
          : `${san} segue a teoria estabelecida na ${opName}${playedBrief ? ` e ${playedBrief}` : ""}.`
        : isEn
          ? `${san} is a standard book move${playedBrief ? ` that ${playedBrief}` : " keeping a healthy opening setup"}.`
          : `${san} é um lance clássico de livro${playedBrief ? ` que ${playedBrief}` : ", mantendo um desenvolvimento sólido na abertura"}.`,
      detail: evalAfterStr
        ? isEn
          ? `Position remains balanced (${evalAfterStr}).`
          : `A posição segue equilibrada (${evalAfterStr}).`
        : undefined,
      tags,
      mood: "neutral",
      positionalNotes,
    };
  }

  // === 3. FORCED ===
  if (cls === "forced") {
    return {
      headline: isEn ? "Forced move" : "Lance forçado",
      summary: isEn
        ? `${san} was the only legal response available in this position.`
        : `${san} era a única resposta legal disponível nesta posição.`,
      detail: evalAfterStr
        ? isEn
          ? `Evaluation stands at ${evalAfterStr}.`
          : `Avaliação atual: ${evalAfterStr}.`
        : undefined,
      tags: isEn ? ["Forced"] : ["Forçado"],
      mood: "neutral",
    };
  }

  // === 4. BRILLIANT (!!) ===
  if (cls === "brilliant") {
    const isSac = Boolean(playedSnap?.leftMovedPieceHanging || (playedSnap && playedSnap.newHangingPieces.length > 0));
    const sacrificePart = isSac
      ? isEn
        ? `a bold sacrifice that puts ${pieceName(playedSnap!.move.piece, lang, true)} on the line to seize the initiative`
        : `um sacrifício ousado que oferece ${pieceName(playedSnap!.move.piece, lang, true)} para tomar a iniciativa`
      : playedBrief
        ? playedBrief
        : isEn
          ? "an extraordinary tactical resource that transforms the position"
          : "um recurso tático extraordinário que transforma a posição";

    let detail: string | undefined;
    if (mateAfter?.kind === "winning") {
      detail = isEn
        ? `Forces checkmate in ${mateAfter.moves} moves!`
        : `Força xeque-mate em ${mateAfter.moves} lances!`;
    } else if (evalAfterStr) {
      detail = isEn
        ? `Even at material cost, concrete calculation completely justifies it (${evalAfterStr}).`
        : `O cálculo tático justifica completamente a ousadia — avaliação em ${evalAfterStr}.`;
    }

    return {
      headline: isEn ? "Brilliant move! Pure magic on the board" : "Lance brilhante! Pura magia no tabuleiro",
      summary: isEn
        ? `${san} is ${sacrificePart}${playedBrief && isSac ? ` and ${playedBrief}` : ""}.`
        : `${san} é ${sacrificePart}${playedBrief && isSac ? ` e ${playedBrief}` : ""}.`,
      detail,
      tags,
      mood: "brilliant",
      positionalNotes,
      sequenceNarrative,
    };
  }

  // === 5. GREAT / CRITICAL (!) ===
  if (cls === "critical") {
    const secondDiffNote =
      moveInfo.secondBestEval && evalAfterStr
        ? isEn
          ? `Any alternative dropped sharply (2nd best was ${stringifyEvaluation(moveInfo.secondBestEval)} vs ${evalAfterStr}).`
          : `Qualquer outra opção piorava bastante a posição (2ª melhor era ${stringifyEvaluation(moveInfo.secondBestEval)} contra ${evalAfterStr}).`
        : evalAfterStr
          ? isEn
            ? `Maintains full control of the critical moment (${evalAfterStr}).`
            : `Mantém total controle no momento crítico da partida (${evalAfterStr}).`
          : undefined;

    return {
      headline: isEn ? "Great move! The only winning/saving idea" : "Grande lance! A jogada única na posição",
      summary: playedBrief
        ? isEn
          ? `${san} finds the critical resource: it ${playedBrief}.`
          : `${san} encontra o recurso crítico exato: ${playedBrief}.`
        : isEn
          ? `${san} is the single accurate move that holds or turns the position.`
          : `${san} é o único lance preciso capaz de sustentar ou decidir a posição neste momento.`,
      detail: secondDiffNote,
      tags,
      mood: "great",
      positionalNotes,
      sequenceNarrative,
    };
  }

  // === 6. INTERESTING / RISKY (!?) ===
  if (cls === "risky") {
    return {
      headline: isEn ? "Interesting and enterprising!" : "Lance interessante e combativo!",
      summary: playedBrief
        ? isEn
          ? `${san} takes a sharp, practical route: it ${playedBrief} to create complications.`
          : `${san} escolhe um caminho agudo e prático: ${playedBrief} para criar complicações.`
        : isEn
          ? `${san} injects real tension into the game, posing practical problems for the opponent.`
          : `${san} injeta tensão prática na partida, criando problemas reais para o adversário resolver no tabuleiro.`,
      detail:
        !playedBest && bestSan
          ? isEn
            ? `Objectively, ${bestSan} was slightly cleaner${bestBrief ? ` (${bestBrief})` : ""}, but ${san} keeps full fighting chances (${evalAfterStr}).`
            : `Objetivamente, ${bestSan} era um pouco mais seguro${bestBrief ? ` (${bestBrief})` : ""}, mas ${san} mantém ótimas chances práticas (${evalAfterStr}).`
          : undefined,
      tags: tags.length > 0 ? tags : isEn ? ["Enterprising", "Complications"] : ["Combatividade", "Complicações"],
      mood: "neutral",
      bestMoveSan: !playedBest ? bestSan : undefined,
      bestMoveUci: !playedBest ? bestUci : undefined,
      bestLinePreview,
      positionalNotes,
    };
  }

  // === 7. MISS (✕) ===
  if (cls === "miss") {
    let missReason = bestBrief
      ? isEn
        ? `${bestSan} was decisive because it ${bestBrief}.`
        : `${bestSan} era decisivo porque ${bestBrief}.`
      : bestSan
        ? isEn
          ? `${bestSan} kept a much stronger advantage.`
          : `${bestSan} mantinha uma vantagem muito mais clara.`
        : isEn
          ? "There was a much stronger continuation available."
          : "Havia uma continuação muito mais forte disponível.";

    if (mateBefore?.kind === "winning") {
      missReason = isEn
        ? `${bestSan || "The best line"} started a forced mate in ${mateBefore.moves} moves!`
        : `${bestSan || "A melhor linha"} iniciava um mate forçado em ${mateBefore.moves} lances!`;
    }

    return {
      headline: isEn ? "Missed golden opportunity!" : "Chance de ouro desperdiçada!",
      summary: isEn
        ? `${san} lets the opponent off the hook (eval shifted from ${evalBeforeStr || "?"} to ${evalAfterStr || "?"}).`
        : `${san} deixa escapar uma chance importante (a avaliação caiu de ${evalBeforeStr || "?"} para ${evalAfterStr || "?"}).`,
      detail: missReason,
      tags,
      mood: "warning",
      bestMoveSan: bestSan,
      bestMoveUci: bestUci,
      bestLinePreview,
      sequenceNarrative,
    };
  }

  // === 8. BLUNDER (??) & MISTAKE (?) ===
  if (cls === "blunder" || cls === "mistake") {
    const isBlunder = cls === "blunder";
    let headline = isBlunder
      ? isEn
        ? "Critical blunder!"
        : "Erro grave na posição!"
      : isEn
        ? "Costly mistake"
        : "Erro importante";

    let summary = "";

    if (mateAfter?.kind === "losing" && mateBefore?.kind !== "losing") {
      headline = isEn ? "Blunder — walks into forced mate!" : "Erro grave — permite mate forçado!";
      summary = isEn
        ? `${san} allows a forced checkmate in ${mateAfter.moves} moves${replyFirst ? ` starting with ${replyFirst}` : ""}.`
        : `${san} permite ao adversário um xeque-mate forçado em ${mateAfter.moves} lances${replyFirst ? ` começando com ${replyFirst}` : ""}.`;
    } else if (
      replySnap &&
      (replySnap.fork ||
        replySnap.pinOrSkewer ||
        replySnap.discovered ||
        replySnap.capturedFreePiece ||
        replySnap.wonExchange ||
        replySnap.isMate)
    ) {
      if (replySnap.fork) {
        headline = isEn ? "Walks into a tactical fork!" : "Cai em um garfo tático!";
      } else if (replySnap.capturedFreePiece) {
        headline = isEn ? "Leaves a piece undefended!" : "Deixa uma peça pendurada!";
      } else if (replySnap.pinOrSkewer) {
        headline = isEn ? "Allows a decisive pin/skewer!" : "Permite cravada ou espeto decisivo!";
      }
      summary = isEn
        ? `${san} is punished by ${replySnap.move.san}, which ${replyBrief}.`
        : `${san} é punido por ${replySnap.move.san}, que ${replyBrief}.`;
    } else if (playedSnap && playedSnap.newHangingPieces.length > 0) {
      const hung = playedSnap.newHangingPieces.sort((a, b) => PIECE_VALUES[b.type] - PIECE_VALUES[a.type])[0];
      headline = isEn ? "Hangs a piece!" : "Peça deixada sem defesa!";
      summary = isEn
        ? `${san} leaves ${pieceOnSquareLabel(hung.type, hung.square, lang)} vulnerable to capture${replyFirst ? ` (${replyFirst})` : ""}.`
        : `${san} deixa ${pieceOnSquareLabel(hung.type, hung.square, lang)} vulnerável a captura${replyFirst ? ` (${replyFirst})` : ""}.`;
    } else if (playedSnap?.damagedOwnKingShield) {
      headline = isEn ? "Weakens king safety!" : "Expõe perigosamente o próprio rei!";
      summary = isEn
        ? `${san} weakens your castled king's pawn shelter (${evalBeforeStr || "?"} → ${evalAfterStr || "?"})${replyFirst ? `, allowing ${replyFirst}` : ""}.`
        : `${san} enfraquece a proteção de peões do seu rei (${evalBeforeStr || "?"} → ${evalAfterStr || "?"})${replyFirst ? `, permitindo ${replyFirst}` : ""}.`;
    } else {
      const lostWinning = cpBefore !== null && cpBefore >= 200 && cpAfter !== null && cpAfter < 60;
      const turnedLost = cpBefore !== null && cpBefore >= -70 && cpAfter !== null && cpAfter <= -220;
      if (lostWinning) {
        summary = isEn
          ? `${san} throws away a winning advantage (${evalBeforeStr} → ${evalAfterStr})${replyFirst ? `, allowing ${replyFirst}` : ""}.`
          : `${san} desperdiça uma vantagem ganha (${evalBeforeStr} → ${evalAfterStr})${replyFirst ? `, permitindo ${replyFirst}` : ""}.`;
      } else if (turnedLost) {
        summary = isEn
          ? `${san} hands over a decisive edge to the opponent (${evalBeforeStr} → ${evalAfterStr})${replyFirst ? `, refuted by ${replyFirst}` : ""}.`
          : `${san} entrega vantagem decisiva ao adversário (${evalBeforeStr} → ${evalAfterStr})${replyFirst ? `, refutado por ${replyFirst}` : ""}.`;
      } else {
        summary = isEn
          ? `${san} significantly worsens the position (${evalBeforeStr || "?"} → ${evalAfterStr || "?"})${replyFirst ? `, giving the opponent ${replyFirst}` : ""}.`
          : `${san} piora significativamente a posição (${evalBeforeStr || "?"} → ${evalAfterStr || "?"})${replyFirst ? `, dando ao adversário ${replyFirst}` : ""}.`;
      }
    }

    let detail: string | undefined;
    if (bestSan && !playedBest) {
      detail = bestBrief
        ? isEn
          ? `Better was ${bestSan}, which ${bestBrief}.`
          : `Melhor era ${bestSan}, que ${bestBrief}.`
        : isEn
          ? `The recommended move was ${bestSan} to keep the position under control.`
          : `O lance recomendado era ${bestSan} para manter a posição sob controle.`;
    }

    const errTags: string[] = [];
    if (mateAfter?.kind === "losing" && mateBefore?.kind !== "losing") {
      errTags.push(isEn ? "Allows Mate" : "Permite Mate");
    }
    if (playedSnap && playedSnap.newHangingPieces.length > 0) {
      errTags.push(isEn ? "Hanging Piece" : "Peça Pendurada");
    }
    if (playedSnap?.damagedOwnKingShield) {
      errTags.push(isEn ? "Weakened King" : "Rei Exposto");
    }
    if (replySnap?.fork) {
      errTags.push(isEn ? "Allows Fork" : "Permite Garfo");
    } else if (replySnap?.pinOrSkewer) {
      errTags.push(isEn ? "Allows Pin/Skewer" : "Permite Cravada");
    } else if (replySnap?.discovered) {
      errTags.push(isEn ? "Discovered Attack" : "Ataque Descoberto");
    }
    if (errTags.length === 0) {
      errTags.push(isBlunder ? (isEn ? "Blunder" : "Erro Grave") : (isEn ? "Mistake" : "Erro"));
    }

    return {
      headline,
      summary,
      detail,
      tags: errTags.slice(0, 3),
      mood: "danger",
      bestMoveSan: !playedBest ? bestSan : undefined,
      bestMoveUci: !playedBest ? bestUci : undefined,
      bestLinePreview,
      refutationPreview,
      sequenceNarrative,
    };
  }

  // === 9. INACCURACY (?!) ===
  if (cls === "inaccuracy") {
    let summary = isEn
      ? `${san} is a slight inaccuracy (${evalBeforeStr || "?"} → ${evalAfterStr || "?"})`
      : `${san} é uma leve imprecisão (${evalBeforeStr || "?"} → ${evalAfterStr || "?"})`;
    if (replySnap && replyBrief) {
      summary += isEn
        ? `, giving the opponent counterplay with ${replySnap.move.san} (${replyBrief}).`
        : `, permitindo contrajogo com ${replySnap.move.san} (${replyBrief}).`;
    } else if (replyFirst) {
      summary += isEn ? `, letting the opponent answer with ${replyFirst}.` : `, deixando o adversário responder com ${replyFirst}.`;
    } else {
      summary += ".";
    }

    const detail =
      bestSan && !playedBest
        ? bestBrief
          ? isEn
            ? `More accurate was ${bestSan}, which ${bestBrief}.`
            : `Mais preciso era ${bestSan}, que ${bestBrief}.`
          : isEn
            ? `More accurate was ${bestSan}, keeping tighter control of the position.`
            : `Mais preciso era ${bestSan}, mantendo maior controle sobre a posição.`
        : undefined;

    return {
      headline: isEn ? "Small inaccuracy" : "Leve imprecisão",
      summary,
      detail,
      tags,
      mood: "warning",
      bestMoveSan: !playedBest ? bestSan : undefined,
      bestMoveUci: !playedBest ? bestUci : undefined,
      bestLinePreview,
      refutationPreview,
      sequenceNarrative,
    };
  }

  // === 10. BEST / EXCELLENT / GOOD (OKAY) ===
  const isBest = cls === "best";
  const isExcellent = cls === "excellent";

  let headline = isBest
    ? isEn
      ? "Best move in the position!"
      : "Melhor lance da posição!"
    : isExcellent
      ? isEn
        ? "Excellent move!"
        : "Lance excelente!"
      : isEn
        ? "Solid, playable move"
        : "Bom lance";

  if (mateAfter?.kind === "winning") {
    headline = isEn ? `Forced mate in ${mateAfter.moves}!` : `Mate forçado em ${mateAfter.moves}!`;
  } else if (playedSnap?.fork) {
    headline = isEn ? "Sharp tactical fork!" : "Garfo tático certeiro!";
  } else if (playedSnap?.discovered?.isCheck) {
    headline = isEn ? "Strong discovered check!" : "Forte xeque descoberto!";
  } else if (playedSnap?.pinOrSkewer) {
    headline =
      playedSnap.pinOrSkewer.kind === "skewer"
        ? isEn
          ? "Clean skewer!"
          : "Espeto preciso!"
        : isEn
          ? "Strong tactical pin!"
          : "Cravada muito forte!";
  } else if (playedSnap?.outpost) {
    headline = isEn ? "Dominant outpost!" : "Posto avançado dominante!";
  } else if (playedSnap?.damagedEnemyKingShield) {
    headline = isEn ? "Cracks open the enemy king!" : "Abre o roque adversário!";
  }

  let summary = "";
  if (mateAfter?.kind === "winning") {
    summary = isEn
      ? `${san} keeps the winning mating net tight — forced checkmate in ${mateAfter.moves} moves.`
      : `${san} mantém a rede de mate fechada — xeque-mate forçado em ${mateAfter.moves} lances.`;
  } else if (playedBrief) {
    summary = isEn
      ? `${san} ${playedBrief}${evalAfterStr ? ` (${evalAfterStr})` : ""}.`
      : `${san} ${playedBrief}${evalAfterStr ? ` (${evalAfterStr})` : ""}.`;
  } else if (isBest) {
    summary = isEn
      ? `${san} is the engine's top choice, maximizing piece coordination and keeping full control (${evalAfterStr || "="}).`
      : `${san} é a escolha principal da engine, maximizando a coordenação das peças e o controle da posição (${evalAfterStr || "="}).`;
  } else if (isExcellent) {
    summary = isEn
      ? `${san} keeps virtually the full evaluation (${evalAfterStr || "="}) with healthy piece activity.`
      : `${san} mantém praticamente toda a avaliação (${evalAfterStr || "="}) com excelente atividade das peças.`;
  } else {
    summary = isEn
      ? `${san} is a sensible move that keeps the game well within reach (${evalAfterStr || "="}).`
      : `${san} é um lance sólido e jogável que mantém a partida sob controle (${evalAfterStr || "="}).`;
  }

  let detail: string | undefined;
  if (!playedBest && bestSan && !isBest) {
    detail = bestBrief
      ? isEn
        ? `Alternative top option: ${bestSan} (${bestBrief}).`
        : `Alternativa principal: ${bestSan} (${bestBrief}).`
      : isEn
        ? `The engine slightly preferred ${bestSan}.`
        : `A engine tinha leve preferência por ${bestSan}.`;
  }

  return {
    headline,
    summary,
    detail,
    tags,
    mood,
    bestMoveSan: !playedBest && !isBest ? bestSan : undefined,
    bestMoveUci: !playedBest && !isBest ? bestUci : undefined,
    bestLinePreview: !playedBest && !isBest ? bestLinePreview : undefined,
    positionalNotes,
    sequenceNarrative,
  };
}

/**
 * Formats an exact, human-readable piece map of a FEN so LLMs never hallucinate piece squares.
 */
function buildPieceMapSummary(chess: Chess, lang: AppLanguage): string {
  const order: PieceSymbol[] = ["k", "q", "r", "b", "n", "p"];
  const formatSide = (c: PieceColor) => {
    const pieces = getAllPieces(chess).filter((p) => p.color === c);
    const groups: string[] = [];
    for (const t of order) {
      const sqs = pieces.filter((p) => p.type === t).map((p) => p.square);
      if (sqs.length > 0) {
        const label = pieceName(t, lang, false);
        groups.push(`${label}: ${sqs.join(", ")}`);
      }
    }
    return groups.join("; ");
  };
  return lang === "en"
    ? `White [${formatSide("w")}] | Black [${formatSide("b")}]`
    : `Brancas [${formatSide("w")}] | Pretas [${formatSide("b")}]`;
}

/**
 * Builds a complete, Stockfish + chess.js verified factual dossier for the Hybrid AI Coach.
 * Feeding this structured dossier into Gemini / OpenAI / Claude / Ollama eliminates chess hallucinations.
 */
export function buildCoachDossier(input: ExplainMoveInput): CoachPositionDossier {
  const offline = explainReportMove(input);
  const { moveInfo, fenBefore, fenAfter, lang, openingDisplayName } = input;
  let chessAfter: Chess;
  try {
    chessAfter = new Chess(fenAfter);
  } catch {
    chessAfter = new Chess();
  }

  const phase = detectGamePhase(chessAfter, moveInfo.ply);
  const wMat = Math.round(getTotalMaterial(chessAfter, "w"));
  const bMat = Math.round(getTotalMaterial(chessAfter, "b"));
  const diff = wMat - bMat;
  const materialSummary =
    diff === 0
      ? lang === "en"
        ? `Equal material (${wMat} vs ${bMat})`
        : `Material igualado (${wMat} vs ${bMat})`
      : diff > 0
        ? lang === "en"
          ? `White up +${diff} (${wMat} vs ${bMat})`
          : `Brancas com +${diff} de material (${wMat} vs ${bMat})`
        : lang === "en"
          ? `Black up +${Math.abs(diff)} (${wMat} vs ${bMat})`
          : `Pretas com +${Math.abs(diff)} de material (${wMat} vs ${bMat})`;

  // Layer 1: Step-by-step pre-simulated PV movies (best line + opponent refutation)
  const bestLineMovieRes = simulatePvMovie(fenBefore, moveInfo.bestLineSan, moveInfo.ply, lang);
  const refutationMovieRes = simulatePvMovie(fenAfter, moveInfo.replyLineSan, moveInfo.ply + 1, lang);

  // Layer 2: Exact geometric X-Ray & Null-Move Threat scan
  const { xray, immediateThreats } = buildBoardXRay(fenAfter, lang);

  const allowedMovesWhitelist = Array.from(
    new Set([
      moveInfo.san,
      ...(moveInfo.bestMoveSan ? [moveInfo.bestMoveSan] : []),
      ...bestLineMovieRes.legalSans,
      ...refutationMovieRes.legalSans,
    ].filter(Boolean))
  );

  return {
    fenBefore,
    fenAfter,
    ply: moveInfo.ply,
    moveNumber: Math.ceil(moveInfo.ply / 2),
    sideToMoveBefore: moveInfo.color,
    playedSan: moveInfo.san,
    classification: moveInfo.classification,
    accuracy: moveInfo.accuracy,
    opening: openingDisplayName || moveInfo.opening,
    phase,
    evalBeforeText: moveInfo.evalBefore ? stringifyEvaluation(moveInfo.evalBefore) : "N/A",
    evalAfterText: moveInfo.evalAfter ? stringifyEvaluation(moveInfo.evalAfter) : "N/A",
    bestMoveSan: moveInfo.bestMoveSan,
    bestLineText: formatLinePreview(moveInfo.bestLineSan, moveInfo.ply, moveInfo.color === "w"),
    refutationLineText: formatLinePreview(moveInfo.replyLineSan, moveInfo.ply + 1, moveInfo.color !== "w"),
    materialSummary,
    pieceMapSummary: buildPieceMapSummary(chessAfter, lang),
    detectedTactics: offline.tags,
    detectedPositional: offline.positionalNotes || [],
    offlineHeadline: offline.headline,
    offlineSummary: offline.summary,
    offlineDetail: offline.detail,
    sequenceNarrative: offline.sequenceNarrative,
    bestLineMovie: bestLineMovieRes.steps,
    refutationMovie: refutationMovieRes.steps,
    boardXRay: xray,
    immediateThreats,
    allowedMovesWhitelist,
  };
}

/**
 * Extracts a legal chess move mentioned inside a natural-language user question
 * (supports both standard English SAN like Nf3/Qxh7+ and Portuguese piece initials C/D/T/B/R).
 */
export function extractMentionedMoveFromQuestion(fen: string, question: string): Move | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }
  const legal = chess.moves({ verbose: true });
  if (legal.length === 0) return null;

  // Map Portuguese piece letters (C=N, D=Q, T=R, B=B, R=K) to standard SAN when preceding square/capture
  const tokens = question
    .replace(/[?!,;:"'()]/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && t.length <= 8);

  const normalizeClean = (s: string) => s.replace(/[+#]+$/g, "");

  for (const raw of tokens) {
    // 1. Exact SAN match (case-sensitive first, e.g. Nf3, O-O, e4, Bxh7+)
    const exact = legal.find((m) => normalizeClean(m.san) === normalizeClean(raw));
    if (exact) return exact;

    // 2. Castling shortcuts (0-0 / 0-0-0 / roque)
    if (raw === "0-0" || raw.toLowerCase() === "o-o") {
      const m = legal.find((x) => x.san === "O-O");
      if (m) return m;
    }
    if (raw === "0-0-0" || raw.toLowerCase() === "o-o-o") {
      const m = legal.find((x) => x.san === "O-O-O");
      if (m) return m;
    }

    // 3. Portuguese piece initials: C->N, D->Q, T->R, R->K (only when followed by x or file a-h or rank 1-8)
    const ptMap: Record<string, string> = { C: "N", D: "Q", T: "R", R: "K", B: "B" };
    if (ptMap[raw[0]] && /^[a-h1-8x]/.test(raw.slice(1))) {
      const converted = ptMap[raw[0]] + raw.slice(1);
      const ptMatch = legal.find((m) => normalizeClean(m.san) === normalizeClean(converted));
      if (ptMatch) return ptMatch;
    }

    // 4. UCI coordinate match (e.g., e2e4, g1f3)
    if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(raw)) {
      const low = raw.toLowerCase();
      const uciMatch = legal.find(
        (m) => `${m.from}${m.to}${m.promotion || ""}` === low
      );
      if (uciMatch) return uciMatch;
    }
  }
  return null;
}

/**
 * Dynamic offline explanation when a user plays or asks about an alternative candidate move
 * on the board (evaluated live via Stockfish in ~0.3-0.5s).
 */
export function explainCandidateMoveOffline(params: {
  fenBefore: string;
  candidateSan: string;
  ply: number;
  evalBefore?: Evaluation;
  evalAfterCandidate?: Evaluation;
  replyLineSan?: string[];
  bestMoveSan?: string;
  bestLineSan?: string[];
  lang: AppLanguage;
}): MoveCoachExplanation {
  const {
    fenBefore,
    candidateSan,
    ply,
    evalBefore,
    evalAfterCandidate,
    replyLineSan,
    bestMoveSan,
    bestLineSan,
    lang,
  } = params;

  let chessAfter: Chess;
  let mover: PieceColor = "w";
  try {
    const c = new Chess(fenBefore);
    mover = c.turn();
    const m = tryPlayMove(c, candidateSan);
    if (!m) {
      return {
        headline: lang === "en" ? "Move analysis" : "Análise do lance",
        summary: lang === "en" ? `Could not validate ${candidateSan} in this position.` : `Não foi possível validar ${candidateSan} nesta posição.`,
        tags: [],
        mood: "neutral",
      };
    }
    c.move({ from: m.from, to: m.to, promotion: m.promotion });
    chessAfter = c;
  } catch {
    return {
      headline: lang === "en" ? "Move analysis" : "Análise do lance",
      summary: candidateSan,
      tags: [],
      mood: "neutral",
    };
  }

  const cpBefore = evalForMoverCp(evalBefore, mover);
  const cpAfter = evalForMoverCp(evalAfterCandidate, mover);
  const deltaCp = cpBefore !== null && cpAfter !== null ? cpAfter - cpBefore : 0;

  let derivedClass: Classification = "okay";
  if (bestMoveSan && candidateSan === bestMoveSan) {
    derivedClass = "best";
  } else if (deltaCp <= -240) {
    derivedClass = "blunder";
  } else if (deltaCp <= -125) {
    derivedClass = "mistake";
  } else if (deltaCp <= -60) {
    derivedClass = "inaccuracy";
  } else if (deltaCp >= -25) {
    derivedClass = "excellent";
  }

  const moveInfo: GameReportMoveSummary = {
    ply,
    san: candidateSan,
    color: mover,
    classification: derivedClass,
    evalBefore,
    evalAfter: evalAfterCandidate,
    bestMoveSan,
    bestLineSan,
    replyLineSan,
  };

  return explainReportMove({
    moveInfo,
    fenBefore,
    fenAfter: chessAfter.fen(),
    lang,
  });
}

/**
 * Friendly Coach Tal overview shown on ply 0 (starting position) once a Game Report exists.
 */
export function explainGameReportOverview(report: GameReport, lang: AppLanguage): MoveCoachExplanation {
  const isEn = lang === "en";
  const totalBrilliants = (report.counts.white.brilliant || 0) + (report.counts.black.brilliant || 0);
  const totalBlunders = (report.counts.white.blunder || 0) + (report.counts.black.blunder || 0);
  const wAcc = report.whiteAccuracy.toFixed(1);
  const bAcc = report.blackAccuracy.toFixed(1);

  let headline = isEn ? "Report ready! Let's review the game" : "Relatório pronto! Vamos revisar a partida";
  if (totalBrilliants > 0) {
    headline = isEn
      ? `Report ready — ${totalBrilliants} brilliant move${totalBrilliants > 1 ? "s" : ""} found!`
      : `Relatório pronto — ${totalBrilliants} lance${totalBrilliants > 1 ? "s brilhantes" : " brilhante"} nesta partida!`;
  }

  const summary = isEn
    ? `White played at ${wAcc}% accuracy (est. ${report.estimatedElo.white} Elo) and Black at ${bAcc}% (est. ${report.estimatedElo.black} Elo).`
    : `As Brancas jogaram com ${wAcc}% de precisão (Elo est. ${report.estimatedElo.white}) e as Pretas com ${bAcc}% (Elo est. ${report.estimatedElo.black}).`;

  const detail =
    totalBlunders > 0
      ? isEn
        ? `Step through the moves or ask me about any alternative move directly on the board — watch closely for the ${totalBlunders} critical blunder${totalBlunders > 1 ? "s" : ""}.`
        : `Navegue pelos lances ou jogue variantes no tabuleiro para conversar comigo — fique de olho ${totalBlunders > 1 ? `nos ${totalBlunders} erros graves` : "no erro grave"} da partida.`
      : isEn
        ? "Clean game with zero blunders! Step through the moves or ask me about any position."
        : "Partida limpa, sem erros graves! Navegue pelos lances ou pergunte sobre qualquer posição ou variante.";

  const tags: string[] = [];
  if (totalBrilliants > 0) tags.push(isEn ? `${totalBrilliants} Brilliant` : `${totalBrilliants} Brilhante${totalBrilliants > 1 ? "s" : ""}`);
  if (totalBlunders > 0) tags.push(isEn ? `${totalBlunders} Blunder${totalBlunders > 1 ? "s" : ""}` : `${totalBlunders} Erro${totalBlunders > 1 ? "s" : ""} Grave${totalBlunders > 1 ? "s" : ""}`);
  if (tags.length === 0) tags.push(isEn ? "High Precision" : "Alta Precisão");

  return {
    headline,
    summary,
    detail,
    tags,
    mood: totalBrilliants > 0 ? "brilliant" : "positive",
  };
}
