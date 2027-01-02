import { Chess, KING, KNIGHT, Move, PAWN, PieceSymbol, QUEEN, ROOK, Square } from "chess.js";
import openingsData from "../resources/openings.json" with { type: "json" };
import type {
  Classification,
  EngineLine,
  Evaluation,
  GameReport,
  GameReportMoveSummary,
  MoveNode,
  PieceColor,
  ReportSettings,
  ReportThresholds,
} from "../types/index.js";
import { CLASSIFICATION_META, DEFAULT_REPORT_SETTINGS } from "../constants/index.js";
import { getMainLineNodes } from "../pgn/index.js";
import { computeGamePhases } from "./gamePhases.js";

const openingsMap = openingsData as Record<string, string>;

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: Infinity,
};

interface BoardPiece {
  square: Square;
  type: PieceSymbol;
  color: PieceColor;
}

interface RawMove {
  piece: PieceSymbol;
  color: PieceColor;
  from: Square;
  to: Square;
}

export function flipColor(color: PieceColor): PieceColor {
  return color === "w" ? "b" : "w";
}

export function getOpeningName(fen: string): string | undefined {
  const boardPart = fen.trim().split(/\s+/)[0];
  if (!boardPart) return undefined;
  return openingsMap[boardPart];
}

export function setFenTurn(fen: string, color: PieceColor): string {
  const parts = fen.split(" ");
  if (parts[1] !== color) {
    parts[3] = "-";
  }
  parts[1] = color;
  return parts.join(" ");
}

export function getCaptureSquare(move: Move): Square {
  if (move.isEnPassant()) {
    return (move.to[0] + move.from[1]) as Square;
  }
  return move.to;
}

export function getSubjectiveEvaluation(
  evaluation: Evaluation,
  color: PieceColor
): Evaluation {
  return {
    type: evaluation.type,
    value: evaluation.value * (color === "w" ? 1 : -1),
  };
}

export function stringifyEvaluation(
  evaluation: Evaluation,
  forceSign = true,
  precision = 2
): string {
  if (evaluation.type === "centipawn") {
    const val = (evaluation.value / 100).toFixed(precision);
    if (forceSign && evaluation.value > 0) return `+${val}`;
    return val;
  }
  if (!forceSign) return `M${Math.abs(evaluation.value)}`;
  if (evaluation.value > 0) return `+M${evaluation.value}`;
  if (evaluation.value < 0) return `-M${Math.abs(evaluation.value)}`;
  return "M0";
}

/** Expected points (0..1) from White's perspective using WintrChess logistic curve */
export function getExpectedPoints(
  evaluation: Evaluation,
  moveColour: PieceColor,
  centipawnGradient = 0.0035
): number {
  if (evaluation.type === "mate") {
    if (evaluation.value === 0) {
      return Number(moveColour === "w");
    }
    return Number(evaluation.value > 0);
  }
  return 1 / (1 + Math.exp(-centipawnGradient * evaluation.value));
}

export function getExpectedPointsLoss(
  previousEvaluation: Evaluation,
  currentEvaluation: Evaluation,
  moveColour: PieceColor
): number {
  const prevPts = getExpectedPoints(previousEvaluation, flipColor(moveColour));
  const currPts = getExpectedPoints(currentEvaluation, moveColour);
  return Math.max(0, (prevPts - currPts) * (moveColour === "w" ? 1 : -1));
}

/** Expected points (0..1) from the perspective of `color` (1 = winning, 0.5 = equal, 0 = losing) */
function getMoverExpectedPoints(evaluation: Evaluation, color: PieceColor): number {
  const whitePts = getExpectedPoints(evaluation, color);
  return color === "w" ? whitePts : 1 - whitePts;
}

export function getMoveAccuracy(
  previousEvaluation: Evaluation,
  currentEvaluation: Evaluation,
  moveColour: PieceColor
): number {
  const pointLoss = getExpectedPointsLoss(
    previousEvaluation,
    currentEvaluation,
    moveColour
  );
  const raw = 103.16 * Math.exp(-4 * pointLoss) - 3.17;
  return Math.max(0, Math.min(100, raw));
}

// === Tactical safety & danger levels (ported from WintrChess) ===

function toRawMove(move: Move): RawMove {
  return {
    piece: move.piece,
    color: move.color as PieceColor,
    from: move.from,
    to: move.to,
  };
}

function rawMoveKey(m: RawMove): string {
  return `${m.color}:${m.piece}:${m.from}-${m.to}`;
}

function getBoardPieces(board: Chess): BoardPiece[] {
  const out: BoardPiece[] = [];
  for (const row of board.board()) {
    for (const sq of row) {
      if (sq) {
        out.push({
          square: sq.square,
          type: sq.type,
          color: sq.color as PieceColor,
        });
      }
    }
  }
  return out;
}

function directAttackingMoves(board: Chess, piece: BoardPiece): RawMove[] {
  let attackerBoard: Chess;
  try {
    attackerBoard = new Chess(setFenTurn(board.fen(), flipColor(piece.color)));
  } catch {
    return [];
  }

  const attackingMoves: RawMove[] = attackerBoard
    .moves({ verbose: true })
    .filter((m) => getCaptureSquare(m) === piece.square)
    .map(toRawMove);

  const kingAttackerSquare = attackerBoard
    .attackers(piece.square)
    .find((sq) => attackerBoard.get(sq)?.type === KING);

  if (kingAttackerSquare && !attackingMoves.some((a) => a.piece === KING)) {
    attackingMoves.push({
      piece: KING,
      color: flipColor(piece.color),
      from: kingAttackerSquare,
      to: piece.square,
    });
  }

  return attackingMoves;
}

function getAttackingMoves(
  board: Chess,
  piece: BoardPiece,
  transitive = true
): RawMove[] {
  const attackingMoves = directAttackingMoves(board, piece);
  if (!transitive) return attackingMoves;

  const frontier = attackingMoves.map((m) => ({
    directFen: board.fen(),
    square: m.from,
    type: m.piece,
  }));

  let guard = 0;
  while (frontier.length > 0 && guard++ < 16) {
    const item = frontier.pop();
    if (!item || item.type === KING) continue;

    let tBoard: Chess;
    try {
      tBoard = new Chess(item.directFen);
    } catch {
      continue;
    }

    const oldKeys = new Set(
      directAttackingMoves(tBoard, piece)
        .filter((m) => m.from !== item.square)
        .map(rawMoveKey)
    );
    tBoard.remove(item.square);
    const newDirect = directAttackingMoves(tBoard, piece);
    const revealed = newDirect.filter((m) => !oldKeys.has(rawMoveKey(m)));

    for (const rev of revealed) {
      attackingMoves.push(rev);
      frontier.push({
        directFen: tBoard.fen(),
        square: rev.from,
        type: rev.piece,
      });
    }
  }

  return attackingMoves;
}

function getDefendingMoves(
  board: Chess,
  piece: BoardPiece,
  transitive = true
): RawMove[] {
  let defenderBoard: Chess;
  try {
    defenderBoard = new Chess(board.fen());
  } catch {
    return [];
  }

  const attackingMoves = getAttackingMoves(defenderBoard, piece, false);

  let smallest: RawMove[] | undefined;
  for (const atk of attackingMoves) {
    try {
      const capBoard = new Chess(
        setFenTurn(defenderBoard.fen(), flipColor(piece.color))
      );
      capBoard.move({ from: atk.from, to: atk.to, promotion: "q" });
      const recapturers = getAttackingMoves(
        capBoard,
        { type: atk.piece, color: atk.color, square: atk.to },
        transitive
      );
      if (!smallest || recapturers.length < smallest.length) {
        smallest = recapturers;
      }
    } catch {
      // ignore illegal recapture sim
    }
  }

  if (!smallest) {
    const flipped: BoardPiece = {
      type: piece.type,
      color: flipColor(piece.color),
      square: piece.square,
    };
    defenderBoard.put(flipped, piece.square);
    return getAttackingMoves(defenderBoard, flipped, transitive);
  }

  return smallest;
}

function isPieceSafe(board: Chess, piece: BoardPiece, playedMove?: Move): boolean {
  const directAttackers = getAttackingMoves(board, piece, false);
  const attackers = getAttackingMoves(board, piece);
  const defenders = getDefendingMoves(board, piece);

  // Favorable exchange sacrifice
  if (
    playedMove?.captured &&
    piece.type === ROOK &&
    PIECE_VALUES[playedMove.captured] === PIECE_VALUES[KNIGHT] &&
    attackers.length === 1 &&
    defenders.length > 0 &&
    PIECE_VALUES[attackers[0].piece] === PIECE_VALUES[KNIGHT]
  ) {
    return true;
  }

  if (directAttackers.some((a) => PIECE_VALUES[a.piece] < PIECE_VALUES[piece.type])) {
    return false;
  }

  if (attackers.length <= defenders.length) return true;

  const lowestDirect = directAttackers.reduce<RawMove | null>(
    (min, curr) => (!min || PIECE_VALUES[curr.piece] < PIECE_VALUES[min.piece] ? curr : min),
    null
  );
  if (!lowestDirect) return true;

  if (
    PIECE_VALUES[piece.type] < PIECE_VALUES[lowestDirect.piece] &&
    defenders.some((d) => PIECE_VALUES[d.piece] < PIECE_VALUES[lowestDirect.piece])
  ) {
    return true;
  }

  if (defenders.some((d) => d.piece === PAWN)) return true;
  return false;
}

function getUnsafePieces(board: Chess, color: PieceColor, playedMove?: Move): BoardPiece[] {
  const capturedVal = playedMove?.captured ? PIECE_VALUES[playedMove.captured] : 0;
  return getBoardPieces(board).filter(
    (p) =>
      p.color === color &&
      p.type !== PAWN &&
      p.type !== KING &&
      PIECE_VALUES[p.type] > capturedVal &&
      !isPieceSafe(board, p, playedMove)
  );
}

function relativeUnsafePieceAttacks(
  board: Chess,
  threatened: BoardPiece,
  color: PieceColor,
  playedMove?: Move
): RawMove[] {
  return getUnsafePieces(board, color, playedMove)
    .filter(
      (u) =>
        u.square !== threatened.square &&
        PIECE_VALUES[u.type] >= PIECE_VALUES[threatened.type]
    )
    .flatMap((u) => getAttackingMoves(board, u, false));
}

function moveCreatesGreaterThreat(
  board: Chess,
  threatened: BoardPiece,
  actingMove: RawMove
): boolean {
  let actionBoard: Chess;
  try {
    actionBoard = new Chess(board.fen());
  } catch {
    return false;
  }
  const prevKeys = new Set(
    relativeUnsafePieceAttacks(actionBoard, threatened, actingMove.color).map(rawMoveKey)
  );
  let baked: Move;
  try {
    baked = actionBoard.move({ from: actingMove.from, to: actingMove.to, promotion: "q" });
  } catch {
    return false;
  }
  const after = relativeUnsafePieceAttacks(actionBoard, threatened, actingMove.color, baked);
  if (after.some((m) => !prevKeys.has(rawMoveKey(m)))) return true;

  return (
    PIECE_VALUES[threatened.type] < PIECE_VALUES[QUEEN] &&
    actionBoard.moves().some((san) => san.includes("#"))
  );
}

function moveLeavesGreaterThreat(
  board: Chess,
  threatened: BoardPiece,
  actingMove: RawMove
): boolean {
  let actionBoard: Chess;
  try {
    actionBoard = new Chess(board.fen());
    actionBoard.move({ from: actingMove.from, to: actingMove.to, promotion: "q" });
  } catch {
    return false;
  }
  const rel = relativeUnsafePieceAttacks(actionBoard, threatened, actingMove.color);
  if (rel.length > 0) return true;
  return (
    PIECE_VALUES[threatened.type] < PIECE_VALUES[QUEEN] &&
    actionBoard.moves().some((san) => san.includes("#"))
  );
}

function isPieceTrapped(board: Chess, piece: BoardPiece, dangerLevels = true): boolean {
  let calibrated: Chess;
  try {
    calibrated = new Chess(setFenTurn(board.fen(), piece.color));
  } catch {
    return false;
  }
  if (isPieceSafe(calibrated, piece)) return false;

  const pieceMoves = calibrated.moves({ square: piece.square, verbose: true });
  const allUnsafe = pieceMoves.every((m) => {
    if (m.captured === KING) return false;
    try {
      const esc = new Chess(calibrated.fen());
      if (dangerLevels && moveCreatesGreaterThreat(esc, piece, toRawMove(m))) return true;
      const done = esc.move(m);
      return !isPieceSafe(esc, { ...piece, square: done.to }, done);
    } catch {
      return true;
    }
  });
  return allUnsafe;
}

// === Core WintrChess Move Classification ===

interface ExtractedNode {
  board: Chess;
  topLine: EngineLine;
  topMove?: Move;
  secondTopLine?: EngineLine;
  secondSubjectiveEval?: Evaluation;
  evaluation: Evaluation;
  subjectiveEvaluation: Evaluation;
  playedMove?: Move;
}

function safeMove(fen: string, san: string): Move | undefined {
  try {
    return new Chess(fen).move(san);
  } catch {
    return undefined;
  }
}

function getLineByRank(lines: EngineLine[] | undefined, rank: number): EngineLine | undefined {
  if (!lines || lines.length === 0) return undefined;
  const exact = lines.find((l) => l.id === rank);
  if (exact) return exact;
  return rank === 1 ? lines[0] : lines[rank - 1];
}

function extractNode(node: MoveNode, parent?: MoveNode): ExtractedNode | null {
  const topLine = getLineByRank(node.engineLines, 1);
  if (!topLine) return null;

  const topMoveSan = topLine.moves[0]?.san;
  const topMove = topMoveSan ? safeMove(node.fen, topMoveSan) : undefined;
  const playedMove = parent && node.san ? safeMove(parent.fen, node.san) : undefined;
  const colour: PieceColor = (playedMove?.color as PieceColor) || "w";

  const secondTopLine = getLineByRank(node.engineLines, 2);
  const secondSan = secondTopLine?.moves[0]?.san;
  const secondMove = secondSan ? safeMove(node.fen, secondSan) : undefined;
  const secondSubjectiveEval =
    secondTopLine && secondMove
      ? getSubjectiveEvaluation(secondTopLine.evaluation, secondMove.color as PieceColor)
      : undefined;

  return {
    board: new Chess(node.fen),
    topLine,
    topMove,
    secondTopLine,
    secondSubjectiveEval,
    evaluation: topLine.evaluation,
    subjectiveEvaluation: getSubjectiveEvaluation(topLine.evaluation, colour),
    playedMove,
  };
}

function isMoveCriticalCandidate(prev: ExtractedNode, curr: ExtractedNode): boolean {
  const secondEval = prev.secondSubjectiveEval;
  if (secondEval) {
    if (secondEval.type === "centipawn" && secondEval.value >= 700) return false;
  } else {
    if (curr.evaluation.type === "centipawn" && curr.subjectiveEvaluation.value >= 700) {
      return false;
    }
  }
  if (curr.subjectiveEvaluation.value < 0) return false;
  if (curr.playedMove?.promotion === QUEEN) return false;
  if (prev.board.isCheck()) return false;
  return true;
}

function considerCritical(prev: ExtractedNode, curr: ExtractedNode): boolean {
  if (!curr.playedMove || !isMoveCriticalCandidate(prev, curr)) return false;
  if (curr.subjectiveEvaluation.type === "mate" && curr.subjectiveEvaluation.value > 0) {
    return false;
  }
  if (curr.playedMove.captured) {
    const safe = isPieceSafe(prev.board, {
      color: flipColor(curr.playedMove.color as PieceColor),
      square: getCaptureSquare(curr.playedMove),
      type: curr.playedMove.captured,
    });
    if (!safe) return false;
  }
  if (!prev.secondTopLine?.evaluation) return false;
  const secondLoss = getExpectedPointsLoss(
    prev.evaluation,
    prev.secondTopLine.evaluation,
    curr.playedMove.color as PieceColor
  );
  return secondLoss >= 0.1;
}

function considerBrilliant(prev: ExtractedNode, curr: ExtractedNode): boolean {
  if (!curr.playedMove || !isMoveCriticalCandidate(prev, curr)) return false;
  if (curr.playedMove.promotion) return false;

  const color = curr.playedMove.color as PieceColor;
  const prevUnsafe = getUnsafePieces(prev.board, color);
  const currUnsafe = getUnsafePieces(curr.board, color, curr.playedMove);

  if (!curr.board.isCheck() && currUnsafe.length < prevUnsafe.length) return false;

  const dangerProtected = currUnsafe.every((u) => {
    const attacks = getAttackingMoves(curr.board, u, false);
    return attacks.length > 0 && attacks.every((atk) => moveLeavesGreaterThreat(curr.board, u, atk));
  });
  if (dangerProtected) return false;

  const prevTrapped = prevUnsafe.filter((u) => isPieceTrapped(prev.board, u));
  const currTrapped = currUnsafe.filter((u) => isPieceTrapped(curr.board, u));
  const movedPieceTrapped = prevTrapped.some((t) => t.square === curr.playedMove!.from);

  if (
    currTrapped.length === currUnsafe.length ||
    movedPieceTrapped ||
    currTrapped.length < prevTrapped.length
  ) {
    return false;
  }

  return currUnsafe.length > 0;
}

/**
 * Detect Interesting / Risky (`!?`, NAG `$5`) moves:
 * Suboptimal objectively (excellent/okay/inaccuracy, never a mistake/blunder) yet still playable (eval >= -1.50),
 * triggered by EITHER:
 *  1) Speculative sacrifice / exposed piece (leaves a piece en prise seeking dynamic compensation), OR
 *  2) Sharp practical trap (forcing/active move where opponent's 2nd best reply drops >= 0.14 expected points).
 */
function considerRisky(
  prev: ExtractedNode,
  curr: ExtractedNode,
  baseClass: Classification,
  pointLoss: number,
  thresholds: ReportThresholds
): boolean {
  if (!curr.playedMove) return false;
  if (baseClass !== "excellent" && baseClass !== "okay" && baseClass !== "inaccuracy") {
    return false;
  }
  if (pointLoss < 0.015 || pointLoss >= thresholds.mistake) return false;
  if (curr.playedMove.promotion === QUEEN) return false;
  if (prev.board.isCheck()) return false;

  const color = curr.playedMove.color as PieceColor;
  const prevSubj = getSubjectiveEvaluation(prev.evaluation, color);
  const currSubj = curr.subjectiveEvaluation;

  // Must not already be trivially won before (+6.00 / mate) and must remain playable after (>= -1.50, not getting mated)
  if (prevSubj.type === "mate" && prevSubj.value > 0) return false;
  if (prevSubj.type === "centipawn" && prevSubj.value >= 600) return false;
  if (currSubj.type === "mate" && currSubj.value < 0) return false;
  if (currSubj.type === "centipawn" && currSubj.value < -150) return false;

  // Pattern 1: Speculative sacrifice / leaving a non-pawn piece tactically unsafe with dynamic compensation
  if (!curr.playedMove.promotion) {
    const prevUnsafe = getUnsafePieces(prev.board, color);
    const currUnsafe = getUnsafePieces(curr.board, color, curr.playedMove);
    const hasNewUnsafe =
      currUnsafe.length > 0 && (curr.board.isCheck() || currUnsafe.length >= prevUnsafe.length);
    if (hasNewUnsafe) {
      const dangerProtected = currUnsafe.every((u) => {
        const attacks = getAttackingMoves(curr.board, u, false);
        return attacks.length > 0 && attacks.every((atk) => moveLeavesGreaterThreat(curr.board, u, atk));
      });
      if (!dangerProtected) {
        const prevTrapped = prevUnsafe.filter((u) => isPieceTrapped(prev.board, u));
        const currTrapped = currUnsafe.filter((u) => isPieceTrapped(curr.board, u));
        const movedPieceTrapped = prevTrapped.some((t) => t.square === curr.playedMove!.from);
        if (
          currTrapped.length !== currUnsafe.length &&
          !movedPieceTrapped &&
          currTrapped.length >= prevTrapped.length
        ) {
          return true;
        }
      }
    }
  }

  // Pattern 2: Sharp trap / narrow refutation (opponent's 2nd best reply collapses by >= 0.14 expected pts)
  if (
    (baseClass === "okay" || baseClass === "inaccuracy") &&
    pointLoss >= 0.03 &&
    curr.secondTopLine?.evaluation
  ) {
    const oppColor = flipColor(color);
    const oppSecondLoss = getExpectedPointsLoss(
      curr.evaluation,
      curr.secondTopLine.evaluation,
      oppColor
    );
    if (oppSecondLoss >= 0.14) {
      const targetRank = parseInt(curr.playedMove.to[1], 10);
      const entersEnemyHalf =
        (color === "w" && targetRank >= 5) || (color === "b" && targetRank <= 4);
      const enemyUnsafeBefore = getUnsafePieces(prev.board, oppColor).length;
      const enemyUnsafeAfter = getUnsafePieces(curr.board, oppColor).length;
      const isSharpForcing =
        curr.board.isCheck() ||
        Boolean(curr.playedMove.captured) ||
        entersEnemyHalf ||
        enemyUnsafeAfter > enemyUnsafeBefore;
      if (isSharpForcing) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Detect Missed Win / Missed Tactical Opportunity (`miss`, icon `✕`):
 * Player had a clear winning or punishing opportunity before moving, failed to capitalize
 * (slipping back into equality/unclear play instead of hanging a completely lost blunder).
 */
function considerMiss(
  prev: ExtractedNode,
  curr: ExtractedNode,
  baseClass: Classification,
  pointLoss: number,
  thresholds: ReportThresholds,
  prevMoveClass?: Classification
): boolean {
  if (!curr.playedMove) return false;
  const color = curr.playedMove.color as PieceColor;
  const prevSubj = getSubjectiveEvaluation(prev.evaluation, color);
  const currSubj = curr.subjectiveEvaluation;

  // If the mover blundered into getting checkmated or a completely lost position (worse than ~-2.40), keep it as Blunder!
  if (currSubj.type === "mate" && currSubj.value < 0) return false;
  const prevMoverPts = getMoverExpectedPoints(prev.evaluation, color);
  const currMoverPts = getMoverExpectedPoints(curr.evaluation, color);
  if (currMoverPts < 0.3) return false;

  // Case A: Missed a forced checkmate and dropped below +4.00 (no longer forced mate)
  if (
    prevSubj.type === "mate" &&
    prevSubj.value > 0 &&
    currSubj.type === "centipawn" &&
    currSubj.value < 400
  ) {
    return baseClass === "inaccuracy" || baseClass === "mistake" || baseClass === "blunder";
  }

  // Case B: Missed a clear winning/punishing shot (e.g., right after opponent blunder/mistake or >= +2.70 advantage)
  if (baseClass !== "mistake" && baseClass !== "blunder") return false;
  if (pointLoss < Math.max(0.18, thresholds.inaccuracy)) return false;

  const opponentJustErred =
    prevMoveClass === "mistake" || prevMoveClass === "blunder" || prevMoveClass === "miss";
  const hadClearOpportunity =
    prevMoverPts >= 0.72 || (opponentJustErred && prevMoverPts >= 0.65);
  if (!hadClearOpportunity) return false;

  // Must actually drop out of a clear winning advantage (down to <= ~+1.40)
  if (currMoverPts > 0.62) return false;

  // If MultiPV >= 2 is available, confirm there was a concrete tactical punishment (or a steep >= 0.22 point drop)
  if (prev.secondTopLine?.evaluation) {
    const secondLoss = getExpectedPointsLoss(
      prev.evaluation,
      prev.secondTopLine.evaluation,
      color
    );
    if (secondLoss < 0.08 && pointLoss < 0.22) {
      return false;
    }
  }

  return true;
}

function pointLossClassify(
  prev: ExtractedNode,
  curr: ExtractedNode,
  thresholds: ReportThresholds
): Classification {
  const color = (curr.playedMove?.color as PieceColor) || "w";
  const prevSubj = prev.evaluation.value * (color === "w" ? 1 : -1);
  const currSubj = curr.subjectiveEvaluation.value;

  if (prev.evaluation.type === "mate" && curr.evaluation.type === "mate") {
    if (prevSubj > 0 && currSubj < 0) {
      return currSubj < -3 ? "mistake" : "blunder";
    }
    const mateLoss = (curr.evaluation.value - prev.evaluation.value) * (color === "w" ? 1 : -1);
    if (mateLoss < 0 || (mateLoss === 0 && currSubj < 0)) return "best";
    if (mateLoss < 2) return "excellent";
    if (mateLoss < 7) return "okay";
    return "inaccuracy";
  }

  if (prev.evaluation.type === "mate" && curr.evaluation.type === "centipawn") {
    if (currSubj >= 800) return "excellent";
    if (currSubj >= 400) return "okay";
    if (currSubj >= 200) return "inaccuracy";
    if (currSubj >= 0) return "mistake";
    return "blunder";
  }

  if (prev.evaluation.type === "centipawn" && curr.evaluation.type === "mate") {
    if (currSubj > 0) return "best";
    if (currSubj >= -2) return "blunder";
    if (currSubj >= -5) return "mistake";
    return "inaccuracy";
  }

  const loss = getExpectedPointsLoss(prev.evaluation, curr.evaluation, color);
  if (loss < thresholds.best) return "best";
  if (loss < thresholds.excellent) return "excellent";
  if (loss < thresholds.okay) return "okay";
  if (loss < thresholds.inaccuracy) return "inaccuracy";
  if (loss < thresholds.mistake) return "mistake";
  return "blunder";
}

export function classifyMoveNode(
  parentNode: MoveNode,
  currentNode: MoveNode,
  settings: Partial<ReportSettings> = {},
  prevMoveClass?: Classification
): { classification?: Classification; accuracy?: number; pointLoss?: number } {
  const opts: ReportSettings = {
    ...DEFAULT_REPORT_SETTINGS,
    ...settings,
    thresholds: {
      ...DEFAULT_REPORT_SETTINGS.thresholds,
      ...(settings.thresholds || {}),
    },
  };

  const prev = extractNode(parentNode);
  const curr = extractNode(currentNode, parentNode);
  if (!prev || !curr || !curr.playedMove) {
    return {};
  }

  const color = curr.playedMove.color as PieceColor;
  const pointLoss = getExpectedPointsLoss(prev.evaluation, curr.evaluation, color);
  const accuracy = getMoveAccuracy(prev.evaluation, curr.evaluation, color);

  // 1. Forced move
  if (prev.board.moves().length <= 1) {
    return { classification: "forced", accuracy: 100, pointLoss: 0 };
  }

  // 2. Theory / Book
  const openingName = getOpeningName(currentNode.fen);
  if (opts.includeTheory && openingName && currentNode.ply <= 24) {
    return { classification: "theory", accuracy: Math.max(accuracy, 95), pointLoss };
  }

  // 3. Checkmate
  if (curr.board.isCheckmate()) {
    return { classification: "best", accuracy: 100, pointLoss: 0 };
  }

  const topMovePlayed = prev.topMove?.san === curr.playedMove.san;
  let classification: Classification = topMovePlayed
    ? "best"
    : pointLossClassify(prev, curr, opts.thresholds);

  if (opts.includeCritical && topMovePlayed && considerCritical(prev, curr)) {
    classification = "critical";
  }

  if (
    opts.includeBrilliant &&
    CLASSIFICATION_META[classification].rank >= CLASSIFICATION_META.best.rank &&
    considerBrilliant(prev, curr)
  ) {
    classification = "brilliant";
  }

  if (
    opts.includeRisky !== false &&
    considerRisky(prev, curr, classification, pointLoss, opts.thresholds)
  ) {
    classification = "risky";
  }

  if (
    opts.includeMiss !== false &&
    considerMiss(prev, curr, classification, pointLoss, opts.thresholds, prevMoveClass)
  ) {
    classification = "miss";
  }

  return { classification, accuracy, pointLoss };
}

function emptyCounts(): Record<Classification, number> {
  return {
    brilliant: 0,
    critical: 0,
    best: 0,
    excellent: 0,
    okay: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
    theory: 0,
    forced: 0,
    risky: 0,
  };
}

function estimatePerformanceElo(accuracy: number, baseElo?: number): number {
  // Smooth mapping from accuracy (0-100) to estimated Elo (400-3100)
  const clamped = Math.max(10, Math.min(99.8, accuracy));
  const raw = Math.round(450 + Math.pow(clamped / 100, 2.35) * 2550);
  if (baseElo && baseElo > 400 && baseElo < 3200) {
    return Math.round(raw * 0.7 + baseElo * 0.3);
  }
  return raw;
}

export function buildGameReport(
  root: MoveNode,
  settings: Partial<ReportSettings> = {},
  engineName = "Stockfish",
  baseElos?: { white?: number; black?: number }
): GameReport {
  const opts: ReportSettings = {
    ...DEFAULT_REPORT_SETTINGS,
    ...settings,
    thresholds: {
      ...DEFAULT_REPORT_SETTINGS.thresholds,
      ...(settings.thresholds || {}),
    },
  };

  const chain = getMainLineNodes(root);
  const counts = { white: emptyCounts(), black: emptyCounts() };
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];
  const moves: GameReportMoveSummary[] = [];

  let prevMoveClass: Classification | undefined;
  for (let i = 1; i < chain.length; i++) {
    const parent = chain[i - 1];
    const node = chain[i];
    const opening = getOpeningName(node.fen);
    if (opening) node.opening = opening;

    const { classification, accuracy, pointLoss } = classifyMoveNode(
      parent,
      node,
      opts,
      prevMoveClass
    );
    prevMoveClass = classification;
    if (classification) {
      node.classification = classification;
      if (opts.annotatePgnNags) {
        const nag = CLASSIFICATION_META[classification].nag;
        if (nag && !node.nags.includes(nag)) {
          node.nags.push(nag);
        }
      }
    }
    if (accuracy !== undefined) {
      node.accuracy = accuracy;
    }

    const color: PieceColor = node.color || (node.ply % 2 === 1 ? "w" : "b");
    if (classification) {
      if (color === "w") counts.white[classification]++;
      else counts.black[classification]++;
    }
    if (accuracy !== undefined) {
      if (color === "w") whiteAccs.push(accuracy);
      else blackAccs.push(accuracy);
    }

    const parentTop = getLineByRank(parent.engineLines, 1);
    const parentSecond = getLineByRank(parent.engineLines, 2);
    const currTop = getLineByRank(node.engineLines, 1);

    if (
      opts.annotatePgnComments &&
      classification &&
      (classification === "blunder" ||
        classification === "mistake" ||
        classification === "miss" ||
        classification === "inaccuracy") &&
      parentTop?.moves[0]?.san &&
      parentTop.moves[0].san !== node.san
    ) {
      const note = `${CLASSIFICATION_META[classification].label}: melhor era ${parentTop.moves[0].san} (${stringifyEvaluation(parentTop.evaluation)})`;
      if (!node.comment.includes(note)) {
        node.comment = node.comment ? `${node.comment} | ${note}` : note;
      }
    }

    moves.push({
      ply: node.ply,
      san: node.san || "",
      color,
      classification,
      accuracy,
      evalBefore: parentTop?.evaluation,
      evalAfter: currTop?.evaluation,
      bestMoveSan: parentTop?.moves[0]?.san,
      bestMoveUci: parentTop?.moves[0]?.uci,
      bestLineSan: parentTop?.moves.slice(0, 6).map((m) => m.san).filter(Boolean),
      bestLineUci: parentTop?.moves.slice(0, 6).map((m) => m.uci).filter(Boolean),
      replyLineSan: currTop?.moves.slice(0, 6).map((m) => m.san).filter(Boolean),
      replyLineUci: currTop?.moves.slice(0, 6).map((m) => m.uci).filter(Boolean),
      secondBestEval: parentSecond?.evaluation,
      pointLoss,
      opening,
    });
  }

  const avg = (arr: number[]) =>
    arr.length > 0 ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : 0;

  const whiteAccuracy = avg(whiteAccs);
  const blackAccuracy = avg(blackAccs);
  const phases = computeGamePhases(
    chain.map((n) => n.fen),
    moves
  );

  return {
    whiteAccuracy,
    blackAccuracy,
    estimatedElo: {
      white: estimatePerformanceElo(whiteAccuracy, baseElos?.white),
      black: estimatePerformanceElo(blackAccuracy, baseElos?.black),
    },
    counts,
    moves,
    phases,
    engineName,
    depth: opts.depth,
    generatedAt: new Date().toISOString(),
  };
}
