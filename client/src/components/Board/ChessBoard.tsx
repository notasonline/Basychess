import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Chess, Square } from "chess.js";
import {
  BOARD_THEMES,
  BoardArrow,
  BoardCircle,
  BoardFeedbackOverlay,
  CLASSIFICATION_META,
  Classification,
  DrawingColor,
  EngineArrow,
} from "@basychess/shared";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

const COLOR_HEX: Record<DrawingColor, string> = {
  G: "#15803d", // Rich Lichess emerald green
  R: "#dc2626", // Crisp tournament vermilion red
  Y: "#e59400", // Classic Chess.com golden amber
  B: "#1d74e8", // Deep cobalt blue
};

export interface ChessBoardProps {
  fen: string;
  flipped: boolean;
  boardThemeId: string;
  pieceSetId: string;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  showLastMove: boolean;
  showClassificationBadge: boolean;
  lastMove?: { from?: string; to?: string } | null;
  classification?: Classification;
  arrows: BoardArrow[];
  circles: BoardCircle[];
  engineArrows?: EngineArrow[];
  engineArrowColor?: string;
  feedbackOverlay?: BoardFeedbackOverlay | null;
  premoveEnabled?: boolean;
  premoveColor?: "w" | "b";
  premove?: { from: string; to: string; promotion?: string } | null;
  onSetPremove?: (pm: { from: string; to: string; promotion?: string } | null) => void;
  animationMs?: number;
  defaultArrowColor: DrawingColor;
  setupMode?: boolean;
  onSetupSquareClick?: (square: string) => void;
  onMove: (from: string, to: string, promotion?: string) => boolean;
  onToggleArrow: (arrow: BoardArrow) => void;
  onToggleCircle: (circle: BoardCircle) => void;
  onClearDraftDrawings?: () => void;
}

function squareToCoords(sq: string, flipped: boolean): { x: number; y: number } {
  const fileIdx = sq.charCodeAt(0) - 97; // 0..7
  const rankIdx = 8 - parseInt(sq[1], 10); // 0..7 (8 is 0)
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

function pieceCode(color: "w" | "b", type: string): string {
  return `${color}${type.toUpperCase()}`;
}

/** Standard Lichess/Chess.com geometric premove targets for a piece */
function computePremoveTargets(fromSq: string, color: "w" | "b", type: string): Set<string> {
  const out = new Set<string>();
  const f = fromSq.charCodeAt(0) - 97; // 0..7
  const r = parseInt(fromSq[1], 10) - 1; // 0..7
  const add = (nf: number, nr: number) => {
    if (nf >= 0 && nf <= 7 && nr >= 0 && nr <= 7 && !(nf === f && nr === r)) {
      out.add(`${FILES[nf]}${nr + 1}`);
    }
  };
  const addRays = (dirs: Array<[number, number]>) => {
    for (const [df, dr] of dirs) {
      let nf = f + df;
      let nr = r + dr;
      while (nf >= 0 && nf <= 7 && nr >= 0 && nr <= 7) {
        out.add(`${FILES[nf]}${nr + 1}`);
        nf += df;
        nr += dr;
      }
    }
  };

  if (type === "p") {
    const dir = color === "w" ? 1 : -1;
    add(f, r + dir);
    add(f - 1, r + dir);
    add(f + 1, r + dir);
    if ((color === "w" && r === 1) || (color === "b" && r === 6)) {
      add(f, r + 2 * dir);
    }
  } else if (type === "n") {
    for (const [df, dr] of [
      [1, 2], [2, 1], [2, -1], [1, -2],
      [-1, -2], [-2, -1], [-2, 1], [-1, 2],
    ]) {
      add(f + df, r + dr);
    }
  } else if (type === "b") {
    addRays([[1, 1], [1, -1], [-1, 1], [-1, -1]]);
  } else if (type === "r") {
    addRays([[1, 0], [-1, 0], [0, 1], [0, -1]]);
  } else if (type === "q") {
    addRays([[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]]);
  } else if (type === "k") {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df || dr) add(f + df, r + dr);
      }
    }
    // Castling premoves
    if (color === "w" && fromSq === "e1") {
      out.add("g1");
      out.add("c1");
    } else if (color === "b" && fromSq === "e8") {
      out.add("g8");
      out.add("c8");
    }
  }
  return out;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  flipped,
  boardThemeId,
  pieceSetId,
  showCoordinates,
  showLegalMoves,
  showLastMove,
  showClassificationBadge,
  lastMove,
  classification,
  arrows,
  circles,
  engineArrows = [],
  engineArrowColor = "#1d74e8",
  feedbackOverlay = null,
  premoveEnabled = false,
  premoveColor,
  premove = null,
  onSetPremove,
  animationMs = 150,
  defaultArrowColor,
  setupMode = false,
  onSetupSquareClick,
  onMove,
  onToggleArrow,
  onToggleCircle,
  onClearDraftDrawings,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const pieceRefs = useRef<Map<string, HTMLImageElement>>(new Map());
  const prevBoardRef = useRef<{
    fen: string;
    flipped: boolean;
    pieces: Map<string, { color: "w" | "b"; type: string }>;
  } | null>(null);
  const justDraggedDropRef = useRef(false);
  const animTimersRef = useRef<number[]>([]);
  const [selectedSq, setSelectedSq] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{
    from: string;
    piece: string;
    x: number;
    y: number;
  } | null>(null);
  const [rightDragStart, setRightDragStart] = useState<{
    sq: string;
    color: DrawingColor;
    currentSq: string;
  } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
    color: "w" | "b";
  } | null>(null);

  // Auto-clear selected square, drag state, and pending promotion whenever position or setup mode changes
  useEffect(() => {
    setSelectedSq(null);
    setDragging(null);
    setPendingPromotion(null);
  }, [fen, setupMode]);

  // Allow Escape key to cancel promotion cleanly before any other shortcut
  useEffect(() => {
    if (!pendingPromotion) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setPendingPromotion(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [pendingPromotion]);

  const theme = useMemo(
    () => BOARD_THEMES.find((t) => t.id === boardThemeId) || BOARD_THEMES[0],
    [boardThemeId]
  );

  // Raw FEN piece map so Setup Board renders even empty/partial boards without chess.js rejecting missing kings
  const fenPieceMap = useMemo(() => {
    const map = new Map<string, { color: "w" | "b"; type: string }>();
    const boardPart = (fen || "").trim().split(/\s+/)[0] || "";
    const ranks = boardPart.split("/");
    for (let r = 0; r < 8 && r < ranks.length; r++) {
      let f = 0;
      for (const ch of ranks[r]) {
        if (ch >= "1" && ch <= "8") {
          f += Number(ch);
        } else if (f < 8) {
          const isWhite = ch === ch.toUpperCase();
          map.set(`${FILES[f]}${8 - r}`, {
            color: isWhite ? "w" : "b",
            type: ch.toLowerCase(),
          });
          f++;
        }
      }
    }
    return map;
  }, [fen]);

  // Smooth GPU-accelerated FLIP piece animation (Lichess / Chess.com style)
  useLayoutEffect(() => {
    const prev = prevBoardRef.current;
    prevBoardRef.current = { fen, flipped, pieces: fenPieceMap };

    const skipDrag = justDraggedDropRef.current;
    justDraggedDropRef.current = false;

    // Clear any lingering animation timers
    for (const tid of animTimersRef.current) window.clearTimeout(tid);
    animTimersRef.current = [];

    if (!prev || prev.fen === fen || prev.flipped !== flipped || setupMode || skipDrag || animationMs <= 0) {
      return;
    }

    const boardEl = boardRef.current;
    if (!boardEl) return;
    const sqPx = boardEl.clientWidth / 8;
    if (sqPx <= 0) return;

    // Diff previous and current piece maps to detect moved piece(s) (1 for normal move, 2 for castling)
    const removed: Array<{ sq: string; color: "w" | "b"; type: string; used: boolean }> = [];
    const added: Array<{ sq: string; color: "w" | "b"; type: string }> = [];

    for (const [sq, p] of prev.pieces) {
      const cur = fenPieceMap.get(sq);
      if (!cur || cur.color !== p.color || cur.type !== p.type) {
        removed.push({ sq, color: p.color, type: p.type, used: false });
      }
    }
    for (const [sq, p] of fenPieceMap) {
      const old = prev.pieces.get(sq);
      if (!old || old.color !== p.color || old.type !== p.type) {
        added.push({ sq, color: p.color, type: p.type });
      }
    }

    // If > 2 pieces appeared/changed (e.g., opening a different game or jumping many plies), skip animation
    if (added.length === 0 || added.length > 2 || removed.length > 3) return;

    const transitions: Array<{ from: string; to: string }> = [];
    for (const a of added) {
      // 1. Prefer exact lastMove match if present
      let match =
        lastMove?.to === a.sq && lastMove.from
          ? removed.find((r) => !r.used && r.sq === lastMove.from && r.color === a.color)
          : undefined;
      // 2. Same color + same piece type (closest square if multiple)
      if (!match) {
        match = removed.find((r) => !r.used && r.color === a.color && r.type === a.type);
      }
      // 3. Promotion match: pawn on rank 7/2 promoted to Q/R/B/N on rank 8/1
      if (!match) {
        match = removed.find(
          (r) =>
            !r.used &&
            r.color === a.color &&
            (r.type === "p" || a.type === "p") &&
            Math.abs(r.sq.charCodeAt(0) - a.sq.charCodeAt(0)) <= 1
        );
      }
      if (match) {
        match.used = true;
        transitions.push({ from: match.sq, to: a.sq });
      }
    }

    if (transitions.length === 0) return;

    const sqToColRow = (sq: string) => {
      const f = sq.charCodeAt(0) - 97;
      const r = 8 - parseInt(sq[1], 10);
      return {
        col: flipped ? 7 - f : f,
        row: flipped ? 7 - r : r,
      };
    };

    const animatedImgs: HTMLImageElement[] = [];
    for (const tr of transitions) {
      const img = pieceRefs.current.get(tr.to);
      if (!img) continue;
      const fromPos = sqToColRow(tr.from);
      const toPos = sqToColRow(tr.to);
      const dx = (fromPos.col - toPos.col) * sqPx;
      const dy = (fromPos.row - toPos.row) * sqPx;
      img.style.transition = "none";
      img.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      img.style.position = "relative";
      img.style.zIndex = "12";
      animatedImgs.push(img);
    }

    if (animatedImgs.length === 0) return;

    // Force a single synchronous reflow so initial offset paints at frame 0, then glide smoothly!
    void boardEl.offsetWidth;

    const easing = "cubic-bezier(0.2, 0.85, 0.25, 1)";
    for (const img of animatedImgs) {
      img.style.transition = `transform ${animationMs}ms ${easing}`;
      img.style.transform = "translate3d(0, 0, 0)";
    }

    const tid = window.setTimeout(() => {
      for (const img of animatedImgs) {
        img.style.transition = "";
        img.style.transform = "";
        img.style.zIndex = "";
      }
    }, animationMs + 35);
    animTimersRef.current.push(tid);
  }, [fen, flipped, fenPieceMap, lastMove, setupMode, animationMs]);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);

  const isPremoveTurn = Boolean(
    !setupMode && premoveEnabled && premoveColor && chess && chess.turn() !== premoveColor
  );

  const legalTargets = useMemo(() => {
    if (setupMode || !selectedSq || !chess) return new Map<string, boolean>();
    const map = new Map<string, boolean>();
    if (isPremoveTurn) {
      const p = chess.get(selectedSq as Square);
      if (p && p.color === premoveColor) {
        for (const t of computePremoveTargets(selectedSq, p.color, p.type)) {
          map.set(t, false);
        }
      }
      return map;
    }
    try {
      const moves = chess.moves({ square: selectedSq as Square, verbose: true });
      for (const m of moves) {
        map.set(m.to, Boolean(m.captured));
      }
    } catch {}
    return map;
  }, [chess, selectedSq, setupMode, isPremoveTurn, premoveColor]);

  const checkedKingSq = useMemo(() => {
    if (setupMode || !chess || !chess.inCheck()) return null;
    const turn = chess.turn();
    for (const row of chess.board()) {
      for (const cell of row) {
        if (cell && cell.type === "k" && cell.color === turn) {
          return cell.square;
        }
      }
    }
    return null;
  }, [chess, setupMode]);

  const getSquareAtPoint = (clientX: number, clientY: number): string | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) return null;
    const col = Math.floor((relX / rect.width) * 8);
    const row = Math.floor((relY / rect.height) * 8);
    const fileIdx = flipped ? 7 - col : col;
    const rankIdx = flipped ? 7 - row : row;
    return `${FILES[fileIdx]}${RANKS[rankIdx]}`;
  };

  const resolveDrawColor = (e: React.PointerEvent | React.MouseEvent): DrawingColor => {
    if (e.shiftKey) return "R";
    if (e.altKey) return "B";
    if (e.ctrlKey) return "Y";
    return defaultArrowColor;
  };

  const attemptMove = (from: string, to: string) => {
    if (setupMode || !chess || from === to) return false;
    const piece = chess.get(from as Square);
    if (!piece) return false;

    // Queue a Pre-Move while waiting for the engine's reply!
    if (isPremoveTurn && piece.color === premoveColor) {
      const validTargets = computePremoveTargets(from, piece.color, piece.type);
      if (!validTargets.has(to)) {
        setSelectedSq(null);
        return false;
      }
      const isPromo =
        piece.type === "p" &&
        ((piece.color === "w" && to[1] === "8") || (piece.color === "b" && to[1] === "1"));
      onSetPremove?.({ from, to, promotion: isPromo ? "q" : undefined });
      setSelectedSq(null);
      return true;
    }

    const isPromo =
      piece.type === "p" &&
      ((piece.color === "w" && to[1] === "8") || (piece.color === "b" && to[1] === "1"));

    if (isPromo) {
      // Check legality before showing promotion picker
      const legal = chess
        .moves({ square: from as Square, verbose: true })
        .some((m) => m.to === to);
      if (legal) {
        justDraggedDropRef.current = false;
        setDragging(null);
        setRightDragStart(null);
        setSelectedSq(null);
        setPendingPromotion({ from, to, color: piece.color });
        return true;
      }
      return false;
    }

    const ok = onMove(from, to);
    setSelectedSq(null);
    return ok;
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (pendingPromotion) return;
    const sq = getSquareAtPoint(e.clientX, e.clientY);
    if (!sq) return;

    if (setupMode) {
      if (e.button === 0) {
        onSetupSquareClick?.(sq);
      }
      return;
    }

    // Right click => cancel premove if queued, otherwise draw arrows & circular markings
    if (e.button === 2) {
      e.preventDefault();
      if (premove) {
        onSetPremove?.(null);
        setSelectedSq(null);
        return;
      }
      const color = resolveDrawColor(e);
      setRightDragStart({ sq, color, currentSq: sq });
      return;
    }

    if (e.button !== 0 || !chess) return;

    onClearDraftDrawings?.();

    const piece = chess.get(sq as Square);
    const turn = chess.turn();
    const movableColor = isPremoveTurn ? premoveColor : turn;

    // If clicking a legal (or premove) target from already-selected piece
    if (selectedSq && legalTargets.has(sq)) {
      attemptMove(selectedSq, sq);
      return;
    }

    // Select own piece & start dragging (works for normal turn AND premove turn!)
    if (piece && piece.color === movableColor) {
      setSelectedSq(sq);
      setDragging({
        from: sq,
        piece: pieceCode(piece.color, piece.type),
        x: e.clientX,
        y: e.clientY,
      });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } else {
      if (premove) onSetPremove?.(null);
      setSelectedSq(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (pendingPromotion) return;
    if (dragging) {
      setDragging((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
    }
    if (rightDragStart) {
      const sq = getSquareAtPoint(e.clientX, e.clientY);
      if (sq && sq !== rightDragStart.currentSq) {
        setRightDragStart((prev) => (prev ? { ...prev, currentSq: sq } : null));
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (pendingPromotion) {
      setDragging(null);
      setRightDragStart(null);
      return;
    }
    if (e.button === 2 && rightDragStart) {
      const endSq = getSquareAtPoint(e.clientX, e.clientY) || rightDragStart.currentSq;
      if (endSq === rightDragStart.sq) {
        onToggleCircle({ square: endSq, color: rightDragStart.color });
      } else {
        onToggleArrow({
          from: rightDragStart.sq,
          to: endSq,
          color: rightDragStart.color,
        });
      }
      setRightDragStart(null);
      return;
    }

    if (dragging) {
      const dropSq = getSquareAtPoint(e.clientX, e.clientY);
      if (dropSq && dropSq !== dragging.from) {
        justDraggedDropRef.current = true;
        const ok = attemptMove(dragging.from, dropSq);
        if (!ok) justDraggedDropRef.current = false;
      }
      setDragging(null);
    }
  };

  const orderedRanks = flipped ? [...RANKS].reverse() : RANKS;
  const orderedFiles = flipped ? [...FILES].reverse() : FILES;

  const renderArrowPath = (
    from: string,
    to: string,
    color: string,
    key: string,
    opacity = 0.86,
    scale = 1,
    withShadow = true,
    lateralOffsetPx = 0
  ) => {
    const a = squareToCoords(from, flipped);
    const b = squareToCoords(to, flipped);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 10) return null;

    const ux = dx / len;
    const uy = dy / len;
    const px = -uy;
    const py = ux;

    const ax = a.x + px * lateralOffsetPx;
    const ay = a.y + py * lateralOffsetPx;
    const bx = b.x + px * lateralOffsetPx;
    const by = b.y + py * lateralOffsetPx;

    const headLen = 33 * scale;
    const headWidth = 28 * scale;
    const shaftWidth = 11.5 * scale;
    const halfShaft = shaftWidth / 2;
    const halfHead = headWidth / 2;

    const startX = ax + ux * 20;
    const startY = ay + uy * 20;
    const endX = bx - ux * 11;
    const endY = by - uy * 11;
    const baseX = endX - ux * headLen;
    const baseY = endY - uy * headLen;

    // Sleek Lichess/Chess.com arrow with rounded tail cap + subtle contrast outline
    const sLx = startX + px * halfShaft;
    const sLy = startY + py * halfShaft;
    const sRx = startX - px * halfShaft;
    const sRy = startY - py * halfShaft;

    const d = [
      `M ${sLx} ${sLy}`,
      `L ${baseX + px * halfShaft} ${baseY + py * halfShaft}`,
      `L ${baseX + px * halfHead} ${baseY + py * halfHead}`,
      `L ${endX} ${endY}`,
      `L ${baseX - px * halfHead} ${baseY - py * halfHead}`,
      `L ${baseX - px * halfShaft} ${baseY - py * halfShaft}`,
      `L ${sRx} ${sRy}`,
      `A ${halfShaft} ${halfShaft} 0 0 1 ${sLx} ${sLy}`,
      "Z",
    ].join(" ");

    return (
      <path
        key={key}
        d={d}
        fill={color}
        opacity={opacity}
        stroke="rgba(15, 23, 42, 0.34)"
        strokeWidth={1.8 * scale}
        strokeLinejoin="round"
        filter={withShadow ? "url(#basy-arrow-shadow)" : undefined}
      />
    );
  };

  // Visual hierarchy for live MultiPV engine arrows (1 = primary strongest, 2..5 progressively softer)
  const ENGINE_ARROW_TIERS: Array<{ opacity: number; scale: number }> = [
    { opacity: 0.88, scale: 1.04 }, // #1 best move
    { opacity: 0.58, scale: 0.88 }, // #2
    { opacity: 0.40, scale: 0.78 }, // #3
    { opacity: 0.28, scale: 0.70 }, // #4
    { opacity: 0.18, scale: 0.64 }, // #5
  ];

  const classifMeta = classification ? CLASSIFICATION_META[classification] : null;

  return (
    <div
      ref={boardRef}
      className="board-wrapper"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
    >
      <div className="board-grid">
        {orderedRanks.map((rank, rIdx) =>
          orderedFiles.map((file, fIdx) => {
            const sq = `${file}${rank}` as Square;
            const fileNum = FILES.indexOf(file);
            const rankNum = parseInt(rank, 10);
            const isLight = (fileNum + rankNum) % 2 === 0;
            const isSelected = selectedSq === sq;
            const isLastMove =
              showLastMove && lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isCheck = checkedKingSq === sq;

            const isPremoveSq =
              Boolean(premove && (premove.from === sq || premove.to === sq));
            let bg = isLight ? theme.light : theme.dark;
            if (isLastMove) bg = isLight ? theme.highlightLight : theme.highlightDark;
            if (isSelected) bg = isLight ? theme.selectedLight : theme.selectedDark;
            if (isPremoveSq) bg = isLight ? "rgba(239, 68, 68, 0.42)" : "rgba(185, 28, 28, 0.56)";

            const piece = fenPieceMap.get(sq);
            const isBeingDragged = dragging?.from === sq;
            const isLegal = !setupMode && showLegalMoves && legalTargets.has(sq);
            const isLegalCapture = isLegal && legalTargets.get(sq);
            const showBadgeHere =
              !setupMode && showClassificationBadge && classifMeta && lastMove?.to === sq;

            return (
              <div
                key={sq}
                className="board-square"
                style={{
                  backgroundColor: bg,
                  boxShadow: isCheck
                    ? "inset 0 0 18px 6px rgba(239, 68, 68, 0.85)"
                    : undefined,
                }}
              >
                {showCoordinates && fIdx === 0 && (
                  <span
                    className="board-coord-rank"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {rank}
                  </span>
                )}
                {showCoordinates && rIdx === 7 && (
                  <span
                    className="board-coord-file"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {file}
                  </span>
                )}

                {piece && (
                  <img
                    ref={(el) => {
                      if (el) pieceRefs.current.set(sq, el);
                      else pieceRefs.current.delete(sq);
                    }}
                    className="board-piece"
                    src={`/pieces/${pieceSetId}/${pieceCode(piece.color, piece.type)}.svg`}
                    alt={pieceCode(piece.color, piece.type)}
                    draggable={false}
                    style={{ opacity: isBeingDragged ? 0.25 : 1 }}
                  />
                )}

                {isLegal && !isLegalCapture && (
                  <div className={isPremoveTurn ? "premove-dot" : "legal-dot"} />
                )}
                {isLegalCapture && <div className="legal-capture-ring" />}

                {showBadgeHere && classifMeta && (
                  <img
                    src={classifMeta.icon}
                    alt={classifMeta.label}
                    className="square-classif-badge"
                    title={classifMeta.label}
                  />
                )}

                {feedbackOverlay && feedbackOverlay.to === sq && (
                  <>
                    <div
                      key={`fb-pulse-${feedbackOverlay.id}`}
                      className={
                        feedbackOverlay.type === "wrong"
                          ? "board-feedback-pulse-wrong"
                          : "board-feedback-pulse-correct"
                      }
                    />
                    <div
                      key={`fb-badge-${feedbackOverlay.id}`}
                      className={`square-feedback-badge ${feedbackOverlay.type}`}
                      title={
                        feedbackOverlay.type === "wrong"
                          ? "Lance fora do repertório!"
                          : "Lance correto!"
                      }
                    >
                      {feedbackOverlay.type === "wrong" ? "✕" : "✓"}
                    </div>
                  </>
                )}

                {feedbackOverlay && feedbackOverlay.type === "wrong" && feedbackOverlay.from === sq && (
                  <div
                    key={`fb-from-${feedbackOverlay.id}`}
                    className="board-feedback-from-wrong"
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* SVG Overlay: MultiPV engine arrows (hierarchical opacity), User arrows & circular highlights */}
      <svg className="board-overlay-svg" viewBox="0 0 800 800">
        <defs>
          <filter id="basy-arrow-shadow" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="2" stdDeviation="2.4" floodColor="#000000" floodOpacity="0.34" />
          </filter>
        </defs>
        {[...engineArrows]
          .sort((a, b) => b.rank - a.rank)
          .map((ea) => {
            const tier = ENGINE_ARROW_TIERS[Math.max(0, Math.min(ENGINE_ARROW_TIERS.length - 1, ea.rank - 1))];
            const isParallel = Boolean(ea.offsetPx);
            const effScale = isParallel ? tier.scale * 0.86 : tier.scale;
            return renderArrowPath(
              ea.from,
              ea.to,
              ea.color || engineArrowColor,
              `engine-arrow-${ea.slot || "primary"}-${ea.rank}-${ea.from}-${ea.to}`,
              tier.opacity,
              effScale,
              ea.rank <= 2,
              ea.offsetPx || 0
            );
          })}

        {circles.map((c, idx) => {
          const pos = squareToCoords(c.square, flipped);
          return (
            <circle
              key={`c-${c.square}-${c.color}-${idx}`}
              cx={pos.x}
              cy={pos.y}
              r={43}
              fill="none"
              stroke={COLOR_HEX[c.color]}
              strokeWidth={8.5}
              opacity={0.86}
              filter="url(#basy-arrow-shadow)"
            />
          );
        })}

        {arrows.map((a, idx) =>
          renderArrowPath(a.from, a.to, COLOR_HEX[a.color], `a-${a.from}-${a.to}-${idx}`)
        )}

        {/* Visual red arrow flash for wrong move in Opening Trainer */}
        {feedbackOverlay &&
          feedbackOverlay.type === "wrong" &&
          feedbackOverlay.from &&
          feedbackOverlay.to &&
          renderArrowPath(
            feedbackOverlay.from,
            feedbackOverlay.to,
            "#ef4444",
            `fb-wrong-arrow-${feedbackOverlay.id}`,
            0.78,
            0.96,
            true
          )}

        {/* Live preview while dragging right mouse button */}
        {rightDragStart && rightDragStart.currentSq !== rightDragStart.sq &&
          renderArrowPath(
            rightDragStart.sq,
            rightDragStart.currentSq,
            COLOR_HEX[rightDragStart.color],
            "preview-arrow",
            0.6
          )}
        {rightDragStart && rightDragStart.currentSq === rightDragStart.sq && (() => {
          const pos = squareToCoords(rightDragStart.sq, flipped);
          return (
            <circle
              cx={pos.x}
              cy={pos.y}
              r={43}
              fill="none"
              stroke={COLOR_HEX[rightDragStart.color]}
              strokeWidth={8}
              opacity={0.6}
            />
          );
        })()}
      </svg>

      {/* Dragging ghost piece */}
      {dragging && (
        <img
          src={`/pieces/${pieceSetId}/${dragging.piece}.svg`}
          alt=""
          style={{
            position: "fixed",
            left: dragging.x,
            top: dragging.y,
            width: 64,
            height: 64,
            transform: "translate(-50%, -50%)",
            pointerEvents: "none",
            zIndex: 999,
            filter: "drop-shadow(0 6px 10px rgba(0,0,0,0.45))",
          }}
        />
      )}

      {/* Promotion Picker Overlay (Lichess / Chess.com style anchored column, fully event-isolated) */}
      {pendingPromotion && (() => {
        const promoFileIdx = pendingPromotion.to.charCodeAt(0) - 97;
        const promoRankIdx = 8 - parseInt(pendingPromotion.to[1], 10);
        const promoCol = flipped ? 7 - promoFileIdx : promoFileIdx;
        const promoRow = flipped ? 7 - promoRankIdx : promoRankIdx;
        const opensDown = promoRow <= 3;

        const commitPromotion = (p: "q" | "r" | "b" | "n") => {
          const { from, to } = pendingPromotion;
          setPendingPromotion(null);
          onMove(from, to, p);
        };

        return (
          <div
            className="promotion-overlay"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setPendingPromotion(null);
            }}
            onPointerMove={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setPendingPromotion(null);
            }}
          >
            <div
              className={`promotion-column ${opensDown ? "opens-down" : "opens-up"}`}
              style={{
                left: `${promoCol * 12.5}%`,
                ...(opensDown ? { top: 0 } : { bottom: 0 }),
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.button === 2) {
                  e.preventDefault();
                  setPendingPromotion(null);
                }
              }}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              {(["q", "r", "b", "n"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className="promotion-piece-btn"
                  aria-label={p === "q" ? "Queen" : p === "r" ? "Rook" : p === "b" ? "Bishop" : "Knight"}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (e.button === 0) {
                      commitPromotion(p);
                    } else if (e.button === 2) {
                      setPendingPromotion(null);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      commitPromotion(p);
                    }
                  }}
                >
                  <img
                    src={`/pieces/${pieceSetId}/${pieceCode(pendingPromotion.color, p)}.svg`}
                    alt={p}
                    draggable={false}
                  />
                </button>
              ))}
              <button
                type="button"
                className="promotion-cancel-btn"
                aria-label="Cancel promotion"
                title="Esc"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setPendingPromotion(null);
                }}
              >
                ✕
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
