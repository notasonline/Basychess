import { Chess, Move, PieceSymbol, Square } from "chess.js";
import {
  AppLanguage,
  Classification,
  Evaluation,
  GameReport,
  GameReportMoveSummary,
  MoveCoachExplanation,
  MoveCoachMood,
  PieceColor,
} from "../types/index.js";
import { stringifyEvaluation } from "./index.js";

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
const EXTENDED_CENTER = new Set(["c3", "d3", "e3", "f3", "c4", "d4", "e4", "f4", "c5", "d5", "e5", "f5", "c6", "d6", "e6", "f6"]);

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

/**
 * Returns every piece of `byColor` currently attacking `targetSq` (pseudo-legal geometric attack).
 */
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
  const knightSteps = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [df, dr] of knightSteps) {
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
  const orthoDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [df, dr] of orthoDirs) {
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
  const diagDirs = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const [df, dr] of diagDirs) {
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

/**
 * Returns all enemy pieces geometrically attacked by the single piece sitting at `fromSq`.
 */
function getEnemyTargetsAttackedByPiece(chess: Chess, fromSq: Square): BoardPiece[] {
  const piece = chess.get(fromSq);
  if (!piece) return [];
  const enemy = oppositeColor(piece.color);
  const { f, r } = sqToCoords(fromSq);
  const targets: BoardPiece[] = [];

  const pushIfEnemy = (sq: Square | null) => {
    if (!sq) return;
    const p = chess.get(sq);
    if (p && p.color === enemy) {
      targets.push({ square: sq, type: p.type, color: enemy });
    }
  };

  if (piece.type === "p") {
    const dir = piece.color === "w" ? 1 : -1;
    pushIfEnemy(coordsToSq(f - 1, r + dir));
    pushIfEnemy(coordsToSq(f + 1, r + dir));
  } else if (piece.type === "n") {
    for (const [df, dr] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
      pushIfEnemy(coordsToSq(f + df, r + dr));
    }
  } else if (piece.type === "k") {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df !== 0 || dr !== 0) pushIfEnemy(coordsToSq(f + df, r + dr));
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
        const p = chess.get(sq);
        if (p) {
          if (p.color === enemy) targets.push({ square: sq, type: p.type, color: enemy });
          break;
        }
        cf += df;
        cr += dr;
      }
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

  // Filter to meaningful targets: King, higher-value piece, or undefended non-pawn piece
  const strongTargets = rawTargets.filter((t) => {
    if (t.type === "k") return true;
    if (t.type === "p") return false;
    const tVal = PIECE_VALUES[t.type];
    if (tVal > moverVal + 0.1) return true;
    const defenders = getAttackersOf(chessAfter, t.square, enemy);
    return defenders.length === 0 || (piece.type === "p" && tVal >= 3);
  });

  if (strongTargets.length >= 2) {
    // Sort most valuable first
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
    // Must be a NEW attack unlocked because `fromSq` vacated the ray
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

function findEnemyKingSquare(chess: Chess, enemyColor: PieceColor): Square | null {
  for (const p of getAllPieces(chess)) {
    if (p.color === enemyColor && p.type === "k") return p.square;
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
  castled: "kingside" | "queenside" | null;
  isDevelopment: boolean;
  controlsCenter: boolean;
  rookOnOpenFile: "open" | "semi-open" | null;
  rookOnSeventh: boolean;
  createdPassedPawn: boolean;
  advancedPassedPawn: boolean;
  wonBishopPair: boolean;
  doubledEnemyPawns: boolean;
  queenTrade: boolean;
  activatedKingEndgame: boolean;
  leftMovedPieceHanging: boolean;
  newHangingPieces: BoardPiece[];
  netMaterialDeltaAfter2Plies: number;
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
  const enemyKingSq = findEnemyKingSquare(chessAfter, enemy);
  const kingAttackers = enemyKingSq ? getAttackersOf(chessAfter, enemyKingSq, mover) : [];
  const isDoubleCheck = isCheck && kingAttackers.length >= 2;

  const fork = detectFork(chessAfter, played.to, mover);
  const pinOrSkewer = detectPinOrSkewer(chessAfter, played.to, mover);
  const discovered = detectDiscoveredAttack(chessBefore, chessAfter, played.from, played.to, mover);

  // Free capture check: captured piece had no defenders (or was worth more than mover) and mover is not immediately lost for worse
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

  // Saved piece check: piece on `from` was hanging/vulnerable before and is now safe
  const wasVulnerableBefore = isPieceVulnerable(chessBefore, played.from, mover);
  const isVulnerableAfter = isPieceVulnerable(chessAfter, played.to, mover);
  const savedPiece = wasVulnerableBefore && !isVulnerableAfter && played.piece !== "p";

  // Castling
  const castled: "kingside" | "queenside" | null =
    played.flags.includes("k") ? "kingside" : played.flags.includes("q") ? "queenside" : null;

  // Opening development
  const homeRank = mover === "w" ? "1" : "8";
  const isDevelopment =
    phase === "opening" &&
    (played.piece === "n" || played.piece === "b") &&
    played.from[1] === homeRank &&
    played.to[1] !== homeRank;

  // Center control
  const controlsCenter =
    CENTER_SQUARES.has(played.to) ||
    (played.piece === "p" &&
      phase === "opening" &&
      (played.to === "c4" || played.to === "c5" || played.to === "f4" || played.to === "f5"));

  // Rook activity
  const toCoords = sqToCoords(played.to);
  const fromCoords = sqToCoords(played.from);
  let rookOnOpenFile: "open" | "semi-open" | null = null;
  if (played.piece === "r" && toCoords.f !== fromCoords.f) {
    const st = getFileStatus(chessAfter, toCoords.f, mover);
    if (st === "open" || st === "semi-open") rookOnOpenFile = st;
  }
  const seventhRank = mover === "w" ? "7" : "2";
  const rookOnSeventh = played.piece === "r" && played.to[1] === seventhRank && played.from[1] !== seventhRank;

  // Passed pawn
  const passedAfter = played.piece === "p" && !promotedTo && isPassedPawn(chessAfter, played.to, mover);
  const passedBefore = played.piece === "p" && isPassedPawn(chessBefore, played.from, mover);
  const createdPassedPawn = passedAfter && !passedBefore;
  const advancedPassedPawn = passedAfter && passedBefore && (mover === "w" ? toCoords.r >= 4 : toCoords.r <= 3);

  // Bishop pair gained
  const enemyBishopsBefore = getAllPieces(chessBefore).filter((p) => p.color === enemy && p.type === "b").length;
  const ownBishopsAfter = getAllPieces(chessAfter).filter((p) => p.color === mover && p.type === "b").length;
  const wonBishopPair = played.captured === "b" && enemyBishopsBefore === 2 && ownBishopsAfter === 2;

  // Doubled enemy pawns
  const doubledEnemyPawns =
    played.captured !== undefined &&
    countDoubledPawns(chessAfter, enemy) > countDoubledPawns(chessBefore, enemy);

  // Queen trade
  const queenTrade = played.piece === "q" && played.captured === "q";

  // Endgame king activation
  const activatedKingEndgame =
    phase === "endgame" &&
    played.piece === "k" &&
    EXTENDED_CENTER.has(played.to) &&
    !EXTENDED_CENTER.has(played.from);

  // Hanging pieces left behind by this move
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

  // Simulate short PV to detect concrete material gain/loss
  let netMaterialDeltaAfter2Plies = 0;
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
      netMaterialDeltaAfter2Plies = Number((endDiff - startDiff).toFixed(1));
    } catch {}
  }

  return {
    move: played,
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
    castled,
    isDevelopment,
    controlsCenter,
    rookOnOpenFile,
    rookOnSeventh,
    createdPassedPawn,
    advancedPassedPawn,
    wonBishopPair,
    doubledEnemyPawns,
    queenTrade,
    activatedKingEndgame,
    leftMovedPieceHanging,
    newHangingPieces,
    netMaterialDeltaAfter2Plies,
  };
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
  if (snap.castled) add("Segurança do Rei", "King Safety");
  if (snap.rookOnSeventh) add("Torre na 7ª", "Rook on 7th");
  else if (snap.rookOnOpenFile === "open") add("Coluna Aberta", "Open File");
  if (snap.createdPassedPawn || snap.advancedPassedPawn) add("Peão Passado", "Passed Pawn");
  if (snap.isDevelopment) add("Desenvolvimento", "Development");
  if (snap.controlsCenter) add("Centro", "Center Control");
  if (snap.savedPiece) add("Defesa", "Defense");
  if (snap.wonBishopPair) add("Par de Bispos", "Bishop Pair");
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
 * Deterministic, hallucination-free tactical and positional move explainer
 * backed by chess.js verification + Stockfish GameReport evaluations & PVs.
 */
export function explainReportMove(input: ExplainMoveInput): MoveCoachExplanation {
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

  // Analyze opponent's best refutation/reply right after this move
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
        ? `Even at material cost, the calculation completely justifies it (${evalAfterStr}).`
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

    // Case A: Allowed forced mate
    if (mateAfter?.kind === "losing" && mateBefore?.kind !== "losing") {
      headline = isEn ? "Blunder — walks into forced mate!" : "Erro grave — permite mate forçado!";
      summary = isEn
        ? `${san} allows a forced checkmate in ${mateAfter.moves} moves${replyFirst ? ` starting with ${replyFirst}` : ""}.`
        : `${san} permite ao adversário um xeque-mate forçado em ${mateAfter.moves} lances${replyFirst ? ` começando com ${replyFirst}` : ""}.`;
    }
    // Case B: Opponent reply has a concrete tactic (fork, pin, skewer, discovered, free piece)
    else if (replySnap && (replySnap.fork || replySnap.pinOrSkewer || replySnap.discovered || replySnap.capturedFreePiece || replySnap.wonExchange || replySnap.isMate)) {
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
    }
    // Case C: Moved piece or allied piece was left hanging
    else if (playedSnap && playedSnap.newHangingPieces.length > 0) {
      const hung = playedSnap.newHangingPieces.sort((a, b) => PIECE_VALUES[b.type] - PIECE_VALUES[a.type])[0];
      headline = isEn ? "Hangs a piece!" : "Peça deixada sem defesa!";
      summary = isEn
        ? `${san} leaves ${pieceOnSquareLabel(hung.type, hung.square, lang)} vulnerable to capture${replyFirst ? ` (${replyFirst})` : ""}.`
        : `${san} deixa ${pieceOnSquareLabel(hung.type, hung.square, lang)} vulnerável a captura${replyFirst ? ` (${replyFirst})` : ""}.`;
    }
    // Case D: General evaluation collapse
    else {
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
  };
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
        ? `Step through the moves with the arrow keys or click the table below — watch closely for the ${totalBlunders} critical blunder${totalBlunders > 1 ? "s" : ""}.`
        : `Avance os lances com as setas ou clique na tabela do relatório — fique de olho ${totalBlunders > 1 ? `nos ${totalBlunders} erros graves` : "no erro grave"} da partida.`
      : isEn
        ? "Clean game with zero blunders! Step through the moves to inspect each key idea."
        : "Partida limpa, sem erros graves! Navegue pelos lances para ver a explicação de cada ideia.";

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
