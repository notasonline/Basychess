import { Chess, Move, PieceSymbol, Square } from "chess.js";
import {
  AppLanguage,
  BoardArrow,
  BoardCircle,
  Classification,
  CoachBoardVisuals,
  DrawingColor,
  PieceColor,
} from "../types/index.js";

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3.15,
  r: 5,
  q: 9,
  k: 100,
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];

function opp(c: PieceColor): PieceColor {
  return c === "w" ? "b" : "w";
}

function sqToCoords(sq: string): { f: number; r: number } {
  return { f: sq.charCodeAt(0) - 97, r: parseInt(sq[1], 10) - 1 };
}

function coordsToSq(f: number, r: number): Square | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}` as Square;
}

/** Exact mathematical chessboard square color: a1 (0+0=0) is dark, a4 (0+3=3) is light. */
export function getSquareColor(sq: Square): "light" | "dark" {
  const { f, r } = sqToCoords(sq);
  return (f + r) % 2 === 1 ? "light" : "dark";
}

function pieceWord(type: PieceSymbol, lang: AppLanguage): string {
  if (lang === "en") {
    return { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" }[type];
  }
  return { p: "peão", n: "cavalo", b: "bispo", r: "torre", q: "dama", k: "rei" }[type];
}

function colorAdj(color: PieceColor, type: PieceSymbol, lang: AppLanguage): string {
  if (lang === "en") return color === "w" ? "White" : "Black";
  const fem = type === "q" || type === "r";
  if (color === "w") return fem ? "branca" : "branco";
  return fem ? "preta" : "preto";
}

function fullPieceLabel(type: PieceSymbol, color: PieceColor, sq: string, lang: AppLanguage): string {
  if (lang === "en") return `${colorAdj(color, type, "en")} ${pieceWord(type, "en")} on ${sq}`;
  return `${pieceWord(type, "pt")} ${colorAdj(color, type, "pt")} em ${sq}`;
}

interface SimplePiece {
  square: Square;
  type: PieceSymbol;
  color: PieceColor;
}

function allPieces(chess: Chess): SimplePiece[] {
  const out: SimplePiece[] = [];
  const b = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = b[r][f];
      if (cell) out.push({ square: cell.square, type: cell.type, color: cell.color });
    }
  }
  return out;
}

function getAttackers(chess: Chess, targetSq: Square, byColor: PieceColor): SimplePiece[] {
  const { f: tf, r: tr } = sqToCoords(targetSq);
  const res: SimplePiece[] = [];

  const pRank = byColor === "w" ? tr - 1 : tr + 1;
  for (const df of [-1, 1]) {
    const sq = coordsToSq(tf + df, pRank);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === "p") res.push({ square: sq, type: "p", color: byColor });
  }
  for (const [df, dr] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
    const sq = coordsToSq(tf + df, tr + dr);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === "n") res.push({ square: sq, type: "n", color: byColor });
  }
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const sq = coordsToSq(tf + df, tr + dr);
      if (!sq) continue;
      const p = chess.get(sq);
      if (p && p.color === byColor && p.type === "k") res.push({ square: sq, type: "k", color: byColor });
    }
  }
  for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let cf = tf + df, cr = tr + dr;
    while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
      const sq = coordsToSq(cf, cr)!;
      const p = chess.get(sq);
      if (p) {
        if (p.color === byColor && (p.type === "r" || p.type === "q")) res.push({ square: sq, type: p.type, color: byColor });
        break;
      }
      cf += df; cr += dr;
    }
  }
  for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let cf = tf + df, cr = tr + dr;
    while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
      const sq = coordsToSq(cf, cr)!;
      const p = chess.get(sq);
      if (p) {
        if (p.color === byColor && (p.type === "b" || p.type === "q")) res.push({ square: sq, type: p.type, color: byColor });
        break;
      }
      cf += df; cr += dr;
    }
  }
  return res;
}

function getPieceTargets(chess: Chess, sq: Square): SimplePiece[] {
  const piece = chess.get(sq);
  if (!piece) return [];
  const enemy = opp(piece.color);
  const { f, r } = sqToCoords(sq);
  const targets: SimplePiece[] = [];
  const push = (tSq: Square | null) => {
    if (!tSq) return;
    const p = chess.get(tSq);
    if (p && p.color === enemy) targets.push({ square: tSq, type: p.type, color: enemy });
  };
  if (piece.type === "p") {
    const dir = piece.color === "w" ? 1 : -1;
    push(coordsToSq(f - 1, r + dir));
    push(coordsToSq(f + 1, r + dir));
  } else if (piece.type === "n") {
    for (const [df, dr] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) push(coordsToSq(f + df, r + dr));
  } else if (piece.type === "k") {
    for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) if (df || dr) push(coordsToSq(f + df, r + dr));
  } else {
    const dirs: Array<[number, number]> = [];
    if (piece.type === "r" || piece.type === "q") dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    if (piece.type === "b" || piece.type === "q") dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    for (const [df, dr] of dirs) {
      let cf = f + df, cr = r + dr;
      while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
        const s = coordsToSq(cf, cr)!;
        const p = chess.get(s);
        if (p) {
          if (p.color === enemy) targets.push({ square: s, type: p.type, color: enemy });
          break;
        }
        cf += df; cr += dr;
      }
    }
  }
  return targets;
}

function tryPlay(chess: Chess, spec: string): Move | null {
  try {
    const m = chess.move(spec);
    if (m) return m;
  } catch {}
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(spec)) {
    try {
      const m = chess.move({
        from: spec.slice(0, 2) as Square,
        to: spec.slice(2, 4) as Square,
        promotion: spec[4]?.toLowerCase() as PieceSymbol | undefined,
      });
      if (m) return m;
    } catch {}
  }
  return null;
}

function materialTotal(chess: Chess, color: PieceColor): number {
  let s = 0;
  for (const p of allPieces(chess)) {
    if (p.color === color && p.type !== "k") s += PIECE_VALUES[p.type];
  }
  return s;
}

/**
 * LAYER 1: Pre-simulates a move sequence step-by-step in chess.js so the LLM NEVER has to
 * simulate future boards in its head.
 */
export function simulatePvMovie(
  startFen: string,
  moves: string[] | undefined,
  startPly: number,
  lang: AppLanguage
): { steps: string[]; visitedFens: string[]; legalSans: string[]; endFen: string } {
  const isEn = lang === "en";
  if (!moves || moves.length === 0) {
    return { steps: [], visitedFens: [startFen], legalSans: [], endFen: startFen };
  }

  let sim: Chess;
  try {
    sim = new Chess(startFen);
  } catch {
    return { steps: [], visitedFens: [], legalSans: [], endFen: startFen };
  }

  const startWhiteMat = materialTotal(sim, "w");
  const startBlackMat = materialTotal(sim, "b");
  const startDiff = startWhiteMat - startBlackMat;

  const steps: string[] = [];
  const visitedFens: string[] = [startFen];
  const legalSans: string[] = [];
  let ply = startPly;

  for (const rawMove of moves.slice(0, 6)) {
    const moverColor = sim.turn();
    const m = tryPlay(sim, rawMove);
    if (!m) break;
    legalSans.push(m.san);
    visitedFens.push(sim.fen());

    const moveNum = Math.ceil(ply / 2);
    const label = `${moveNum}${moverColor === "w" ? "." : "..."}${m.san}`;
    const pName = fullPieceLabel(m.piece, moverColor, m.from, lang);

    const clauses: string[] = [];
    if (m.flags.includes("k")) {
      clauses.push(isEn ? `${moverColor === "w" ? "White" : "Black"} castles kingside` : `${moverColor === "w" ? "Brancas" : "Pretas"} fazem roque curto`);
    } else if (m.flags.includes("q")) {
      clauses.push(isEn ? `${moverColor === "w" ? "White" : "Black"} castles queenside` : `${moverColor === "w" ? "Brancas" : "Pretas"} fazem roque grande`);
    } else if (m.captured) {
      const capWord = fullPieceLabel(m.captured, opp(moverColor), m.to, lang);
      clauses.push(
        isEn
          ? `${pName} captures ${capWord}`
          : `${pName} captura ${capWord}`
      );
    } else {
      clauses.push(isEn ? `${pName} moves to ${m.to}` : `${pName} vai para ${m.to}`);
    }

    if (m.promotion) {
      clauses.push(isEn ? `promotes to ${pieceWord(m.promotion, "en")}` : `promove a ${pieceWord(m.promotion, "pt")}`);
    }
    if (sim.isCheckmate()) {
      clauses.push(isEn ? "CHECKMATE!" : "XEQUE-MATE!");
    } else if (sim.inCheck()) {
      clauses.push(isEn ? "gives check" : "dá xeque");
    }

    // Mention high-value enemy pieces attacked by the moved piece
    const newTargets = getPieceTargets(sim, m.to).filter(
      (t) => t.type !== "p" && t.type !== "k"
    );
    if (newTargets.length >= 2) {
      const list = newTargets
        .slice(0, 2)
        .map((t) => `${pieceWord(t.type, lang)} ${t.square}`)
        .join(isEn ? " & " : " e ");
      clauses.push(isEn ? `attacks ${list}` : `ataca ${list}`);
    } else if (newTargets.length === 1 && PIECE_VALUES[newTargets[0].type] >= 5) {
      clauses.push(
        isEn
          ? `threatens ${pieceWord(newTargets[0].type, "en")} on ${newTargets[0].square}`
          : `ameaça ${pieceWord(newTargets[0].type, "pt")} em ${newTargets[0].square}`
      );
    }

    steps.push(`${label}: ${clauses.join("; ")}.`);
    ply++;
    if (sim.isCheckmate()) break;
  }

  if (steps.length > 0) {
    const endDiff = materialTotal(sim, "w") - materialTotal(sim, "b");
    const swing = Math.round(endDiff - startDiff);
    if (swing !== 0) {
      const winner = swing > 0 ? (isEn ? "White" : "Brancas") : (isEn ? "Black" : "Pretas");
      steps.push(
        isEn
          ? `Verified outcome after sequence: ${winner} gain +${Math.abs(swing)} points of material.`
          : `Saldo verificado ao fim da sequência: ${winner} ganham +${Math.abs(swing)} pontos de material.`
      );
    }
  }

  return { steps, visitedFens, legalSans, endFen: sim.fen() };
}

/**
 * LAYER 2: Exact geometric X-Ray of the board (attacks, defenses, hanging pieces, active pins,
 * king safety, open files, passed pawns, and immediate null-move threats).
 */
export function buildBoardXRay(
  fen: string,
  lang: AppLanguage
): { xray: string[]; immediateThreats: string[] } {
  const isEn = lang === "en";
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return { xray: [], immediateThreats: [] };
  }

  const xray: string[] = [];
  const pieces = allPieces(chess);

  // 1. Pieces currently under attack (who attacks, how many defend, hanging/vulnerable flag)
  const attackLines: string[] = [];
  for (const p of pieces) {
    if (p.type === "k" || p.type === "p") continue;
    const attackers = getAttackers(chess, p.square, opp(p.color));
    if (attackers.length === 0) continue;
    const defenders = getAttackers(chess, p.square, p.color);
    const minAtt = Math.min(...attackers.map((a) => PIECE_VALUES[a.type]));
    const isUndefended = defenders.length === 0;
    const isLowerAttacker = minAtt + 0.1 < PIECE_VALUES[p.type];
    const isOutnumbered = attackers.length > defenders.length;

    if (isUndefended || isLowerAttacker || isOutnumbered) {
      const attStr = attackers.slice(0, 2).map((a) => `${pieceWord(a.type, lang)} ${a.square}`).join(", ");
      const defStr =
        defenders.length === 0
          ? isEn
            ? "UNDEFENDED"
            : "SEM DEFESA"
          : isEn
            ? `defended by ${defenders.length}`
            : `defendido por ${defenders.length}`;
      const status = isUndefended
        ? isEn ? "HANGING" : "PENDURADA"
        : isLowerAttacker
          ? isEn ? "attacked by lesser piece" : "atacada por peça menor"
          : isEn ? "outnumbered" : "mais atacantes que defensores";
      attackLines.push(
        `${fullPieceLabel(p.type, p.color, p.square, lang)}: ${isEn ? "attacked by" : "atacado por"} ${attStr} (${defStr} — ${status})`
      );
    }
  }
  if (attackLines.length > 0) {
    xray.push(
      `${isEn ? "Vulnerable/attacked pieces" : "Peças atacadas ou vulneráveis"}: ${attackLines.slice(0, 4).join(" | ")}`
    );
  } else {
    xray.push(
      isEn ? "Vulnerable/attacked pieces: none hanging immediately." : "Peças atacadas ou vulneráveis: nenhuma peça pendurada imediatamente."
    );
  }

  // 2. Active pins on the board (geometric ray scan for all sliding pieces)
  const pins: string[] = [];
  for (const slider of pieces) {
    if (slider.type !== "b" && slider.type !== "r" && slider.type !== "q") continue;
    const enemy = opp(slider.color);
    const { f, r } = sqToCoords(slider.square);
    const dirs: Array<[number, number]> = [];
    if (slider.type === "r" || slider.type === "q") dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    if (slider.type === "b" || slider.type === "q") dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    for (const [df, dr] of dirs) {
      let cf = f + df, cr = r + dr;
      let first: SimplePiece | null = null;
      while (cf >= 0 && cf <= 7 && cr >= 0 && cr <= 7) {
        const s = coordsToSq(cf, cr)!;
        const cell = chess.get(s);
        if (cell) {
          if (!first) {
            if (cell.color !== enemy) break;
            first = { square: s, type: cell.type, color: enemy };
          } else {
            if (cell.color === enemy && (cell.type === "k" || (first.type !== "p" && PIECE_VALUES[cell.type] > PIECE_VALUES[first.type] + 1))) {
              pins.push(
                isEn
                  ? `${fullPieceLabel(first.type, enemy, first.square, "en")} is pinned by ${pieceWord(slider.type, "en")} ${slider.square} to ${pieceWord(cell.type, "en")} ${s}`
                  : `${fullPieceLabel(first.type, enemy, first.square, "pt")} está cravado por ${pieceWord(slider.type, "pt")} ${slider.square} contra ${pieceWord(cell.type, "pt")} ${s}`
              );
            }
            break;
          }
        }
        cf += df; cr += dr;
      }
    }
  }
  if (pins.length > 0) {
    xray.push(`${isEn ? "Active pins" : "Cravadas ativas"}: ${pins.slice(0, 3).join(" | ")}`);
  }

  // 3. King safety status
  const kingStatus = (c: PieceColor) => {
    const k = pieces.find((p) => p.color === c && p.type === "k");
    if (!k) return "";
    const { f, r } = sqToCoords(k.square);
    const homeR = c === "w" ? 0 : 7;
    const isCastled = r === homeR && (f >= 6 || f <= 2);
    const inCenter = r === homeR && (f === 3 || f === 4);
    const side = c === "w" ? (isEn ? "White king" : "Rei branco") : (isEn ? "Black king" : "Rei preto");
    if (isCastled) return `${side} ${k.square} (${isEn ? "castled" : "roque feito"})`;
    if (inCenter) return `${side} ${k.square} (${isEn ? "still in center" : "ainda no centro"})`;
    return `${side} ${k.square}`;
  };
  xray.push(`${isEn ? "Kings" : "Reis"}: ${kingStatus("w")} · ${kingStatus("b")}`);

  // 3b. Explicit bishop square-color roster (prevents LLMs from ever calling a4 a "dark-squared" bishop!)
  const bishops = pieces.filter((p) => p.type === "b");
  if (bishops.length > 0) {
    const bishopList = bishops.map((b) => {
      const sqCol = getSquareColor(b.square);
      if (isEn) {
        const side = b.color === "w" ? "white" : "black";
        const colName = sqCol === "light" ? "light-squared" : "dark-squared";
        return `${side} ${colName} bishop on ${b.square}`;
      }
      const side = b.color === "w" ? "branco" : "preto";
      const colName = sqCol === "light" ? "casas claras" : "casas escuras";
      return `bispo ${side} de ${colName} em ${b.square}`;
    });
    xray.push(`${isEn ? "Bishops" : "Bispos"}: ${bishopList.join(", ")}`);
  }

  // 4. Open files & passed pawns
  const openFiles: string[] = [];
  for (let f = 0; f < 8; f++) {
    let hasP = false;
    for (let r = 0; r < 8; r++) {
      const p = chess.get(coordsToSq(f, r)!);
      if (p && p.type === "p") { hasP = true; break; }
    }
    if (!hasP) openFiles.push(FILES[f]);
  }
  const passed: string[] = [];
  for (const p of pieces) {
    if (p.type !== "p") continue;
    const { f, r } = sqToCoords(p.square);
    const dir = p.color === "w" ? 1 : -1;
    let isPass = true;
    for (let cr = r + dir; cr >= 0 && cr <= 7 && isPass; cr += dir) {
      for (const df of [-1, 0, 1]) {
        const s = coordsToSq(f + df, cr);
        if (!s) continue;
        const c = chess.get(s);
        if (c && c.color === opp(p.color) && c.type === "p") { isPass = false; break; }
      }
    }
    if (isPass) passed.push(`${fullPieceLabel("p", p.color, p.square, lang)}`);
  }
  const structParts: string[] = [];
  if (openFiles.length > 0 && openFiles.length <= 4) {
    structParts.push(`${isEn ? "Open files" : "Colunas abertas"}: ${openFiles.join(", ")}`);
  }
  if (passed.length > 0) {
    structParts.push(`${isEn ? "Passed pawns" : "Peões passados"}: ${passed.slice(0, 3).join(", ")}`);
  }
  if (structParts.length > 0) xray.push(structParts.join(" | "));

  // 5. Null-move concrete threat check: if the side that JUST moved could move again immediately,
  // what concrete threat (mate in 1 or winning capture) would they execute?
  const immediateThreats: string[] = [];
  if (!chess.inCheck()) {
    const parts = fen.split(/\s+/);
    if (parts.length >= 4) {
      const flippedTurn = parts[1] === "w" ? "b" : "w";
      const nullFen = `${parts[0]} ${flippedTurn} ${parts[2]} - 0 1`;
      try {
        const nullChess = new Chess(nullFen);
        const nullMoves = nullChess.moves({ verbose: true });
        for (const nm of nullMoves) {
          const copy = new Chess(nullFen);
          copy.move(nm);
          if (copy.isCheckmate()) {
            immediateThreats.push(
              isEn
                ? `Immediate mate-in-1 threat: ${nm.san}!`
                : `Ameaça imediata de mate em 1: ${nm.san}!`
            );
            break;
          }
        }
        if (immediateThreats.length === 0) {
          // Highest-value winning capture if ignored
          let bestGain = 0;
          let bestThreat: Move | null = null;
          for (const nm of nullMoves) {
            if (!nm.captured) continue;
            const copy = new Chess(nullFen);
            copy.move(nm);
            const capVal = PIECE_VALUES[nm.captured];
            const recaps = getAttackers(copy, nm.to, opp(nm.color));
            const netGain = recaps.length === 0 ? capVal : capVal - PIECE_VALUES[nm.piece];
            if (netGain >= 1.5 && netGain > bestGain) {
              bestGain = netGain;
              bestThreat = nm;
            }
          }
          if (bestThreat && bestThreat.captured) {
            immediateThreats.push(
              isEn
                ? `If ignored, threatens ${bestThreat.san} (winning ${pieceWord(bestThreat.captured, "en")} on ${bestThreat.to}).`
                : `Se ignorado, ameaça ${bestThreat.san} (ganhando ${pieceWord(bestThreat.captured, "pt")} em ${bestThreat.to}).`
            );
          }
        }
      } catch {}
    }
  }

  return { xray, immediateThreats };
}

/**
 * Checks whether an arrow `from -> to` represents a real chess move or an UNOBSTRUCTED geometric
 * attack/ray by the piece standing on `from` in the given board state.
 * Completely blocks hallucinated arrows like `c8->b2` (wrong diagonal) or `a1->a8` (blocked by pawns).
 */
function isGeometricallyValidArrowOnBoard(chess: Chess, from: Square, to: Square): boolean {
  if (from === to) return false;
  const piece = chess.get(from);
  if (!piece) return false;

  // NEVER allow an arrow pointing onto a square occupied by a piece of the SAME color (e.g. Qd2 -> Ne2)
  const destPiece = chess.get(to);
  if (destPiece && destPiece.color === piece.color) return false;

  // 1. Exact legal move check (handles castling, en passant, pinned moves, pawn pushes)
  try {
    const legalMoves = chess.moves({ square: from, verbose: true });
    if (legalMoves.some((m) => m.to === to)) return true;
  } catch {}

  // 2. Unobstructed geometric attack / defense ray (for pointing out attacks, pins, defenses, control)
  const { f: f1, r: r1 } = sqToCoords(from);
  const { f: f2, r: r2 } = sqToCoords(to);
  const df = f2 - f1;
  const dr = r2 - r1;
  const adf = Math.abs(df);
  const adr = Math.abs(dr);

  if (piece.type === "n") {
    return (adf === 2 && adr === 1) || (adf === 1 && adr === 2);
  }
  if (piece.type === "k") {
    return adf <= 1 && adr <= 1;
  }
  if (piece.type === "p") {
    const dir = piece.color === "w" ? 1 : -1;
    // Pawn attack diagonal or 1-2 square forward push if unobstructed
    if (adf === 1 && dr === dir) return true;
    if (df === 0 && dr === dir && !chess.get(to)) return true;
    return false;
  }

  const isOrtho = df === 0 || dr === 0;
  const isDiag = adf === adr;
  if (piece.type === "r" && !isOrtho) return false;
  if (piece.type === "b" && !isDiag) return false;
  if (piece.type === "q" && !isOrtho && !isDiag) return false;

  // Verify the ray between `from` and `to` is UNOBSTRUCTED (allow at most 1 intermediate enemy piece ONLY for pins/skewers)
  const stepF = Math.sign(df);
  const stepR = Math.sign(dr);
  let cf = f1 + stepF;
  let cr = r1 + stepR;
  let blockers = 0;
  let ownBlockers = 0;
  while (cf !== f2 || cr !== r2) {
    const mid = chess.get(coordsToSq(cf, cr)!);
    if (mid) {
      blockers++;
      if (mid.color === piece.color) ownBlockers++;
    }
    cf += stepF;
    cr += stepR;
  }
  // Never allow arrows slicing through own pieces or through 2+ pieces!
  if (ownBlockers > 0 || blockers > 1) return false;
  // If 1 enemy blocker is in between, only valid if `to` has a high-value enemy piece (pin/skewer ray)
  if (blockers === 1) {
    const endPiece = chess.get(to);
    if (!endPiece || endPiece.color === piece.color || PIECE_VALUES[endPiece.type] < 5) {
      return false;
    }
  }
  return true;
}

/**
 * Strictly validates every arrow and circle emitted by the AI against real chess.js board states
 * (fenBefore, fenAfter, and verified PV states). Any geometrically impossible or blocked arrow is dropped.
 */
export function validateCoachVisuals(
  visuals: CoachBoardVisuals,
  fenBefore: string,
  fenAfter: string,
  extraVisitedFens: string[] = []
): CoachBoardVisuals {
  const fens = Array.from(new Set([fenBefore, fenAfter, ...extraVisitedFens].filter(Boolean)));
  const boards: Chess[] = [];
  for (const f of fens) {
    try {
      boards.push(new Chess(f));
    } catch {}
  }
  if (boards.length === 0) return { arrows: [], circles: [] };

  const validArrows: BoardArrow[] = [];
  for (const a of visuals.arrows || []) {
    const from = a.from?.toLowerCase() as Square;
    const to = a.to?.toLowerCase() as Square;
    if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to) || from === to) continue;
    const ok = boards.some((b) => isGeometricallyValidArrowOnBoard(b, from, to));
    if (ok && !validArrows.some((x) => x.from === from && x.to === to)) {
      validArrows.push({ from, to, color: a.color });
    }
  }

  const validCircles: BoardCircle[] = [];
  for (const c of visuals.circles || []) {
    const sq = c.square?.toLowerCase() as Square;
    if (!/^[a-h][1-8]$/.test(sq)) continue;
    // Accept circle if a piece exists on `sq` in any verified board OR it's the destination of a valid arrow
    const hasPieceOrTarget =
      validArrows.some((a) => a.to === sq || a.from === sq) ||
      boards.some((b) => Boolean(b.get(sq)));
    if (hasPieceOrTarget && !validCircles.some((x) => x.square === sq)) {
      validCircles.push({ square: sq, color: c.color });
    }
  }

  return {
    arrows: validArrows.slice(0, 3),
    circles: validCircles.slice(0, 3),
  };
}

/**
 * Generates clean, 100% chess.js-verified Coach board arrows & circles illustrating the tactical/strategic point.
 */
export function buildCoachVisuals(params: {
  fenBefore: string;
  fenAfter: string;
  playedSan: string;
  classification?: Classification;
  bestMoveSan?: string;
  bestMoveUci?: string;
  bestLineSan?: string[];
  replyFirstUci?: string;
  replyFirstSan?: string;
  forkTargets?: Square[];
  pinFrontSq?: Square;
  pinBackSq?: Square;
  isOutpost?: boolean;
}): CoachBoardVisuals {
  const arrows: BoardArrow[] = [];
  const circles: BoardCircle[] = [];
  const addArrow = (from: string, to: string, color: DrawingColor) => {
    if (!from || !to || from === to) return;
    if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) return;
    if (!arrows.some((a) => a.from === from && a.to === to)) {
      arrows.push({ from, to, color });
    }
  };
  const addCircle = (square: string, color: DrawingColor) => {
    if (!/^[a-h][1-8]$/.test(square)) return;
    if (!circles.some((c) => c.square === square)) {
      circles.push({ square, color });
    }
  };

  let playedMove: Move | null = null;
  try {
    const c = new Chess(params.fenBefore);
    playedMove = tryPlay(c, params.playedSan);
  } catch {}

  const isBad =
    params.classification === "blunder" ||
    params.classification === "mistake" ||
    params.classification === "inaccuracy" ||
    params.classification === "miss";

  // 1. On mistakes/blunders/misses: show GREEN exact best move + tactical follow-up (or RED refutation)!
  if (isBad) {
    let bestMoved: Move | null = null;
    try {
      const cBefore = new Chess(params.fenBefore);
      if (params.bestMoveUci && params.bestMoveUci.length >= 4) {
        bestMoved = tryPlay(cBefore, params.bestMoveUci);
      } else if (params.bestMoveSan) {
        bestMoved = tryPlay(cBefore, params.bestMoveSan);
      }
      if (bestMoved) {
        addArrow(bestMoved.from, bestMoved.to, "G");
        // Highlight key high-value target threatened by the missed best move (e.g. Bxb2 attacking Ra1!)
        const targetsAfterBest = getPieceTargets(cBefore, bestMoved.to)
          .filter((t) => PIECE_VALUES[t.type] >= 5 && t.type !== "k")
          .sort((a, b) => PIECE_VALUES[b.type] - PIECE_VALUES[a.type]);
        if (targetsAfterBest.length > 0 && params.classification === "miss") {
          addArrow(bestMoved.to, targetsAfterBest[0].square, "Y");
          addCircle(targetsAfterBest[0].square, "R");
        }
      }
    } catch {}

    // On blunder/mistake/inaccuracy, show RED opponent refutation (from exact chess.js move on fenAfter)
    if (params.classification !== "miss") {
      try {
        const cAfter = new Chess(params.fenAfter);
        const rm = params.replyFirstUci
          ? tryPlay(cAfter, params.replyFirstUci)
          : params.replyFirstSan
            ? tryPlay(cAfter, params.replyFirstSan)
            : null;
        if (rm) addArrow(rm.from, rm.to, "R");
      } catch {}
    }
    return { arrows: arrows.slice(0, 3), circles: circles.slice(0, 3) };
  }

  // 2. Tactical motifs on good/brilliant moves
  if (playedMove) {
    if (params.forkTargets && params.forkTargets.length >= 2) {
      addArrow(playedMove.to, params.forkTargets[0], "Y");
      addArrow(playedMove.to, params.forkTargets[1], "Y");
      addCircle(params.forkTargets[0], "R");
      addCircle(params.forkTargets[1], "R");
    } else if (params.pinFrontSq && params.pinBackSq) {
      addArrow(playedMove.to, params.pinBackSq, "Y");
      addCircle(params.pinFrontSq, "R");
    } else if (params.isOutpost) {
      addCircle(playedMove.to, "G");
    } else if (params.classification === "brilliant" || params.classification === "critical") {
      addArrow(playedMove.from, playedMove.to, "B");
      addCircle(playedMove.to, "G");
    }
  }

  return { arrows: arrows.slice(0, 3), circles: circles.slice(0, 3) };
}

/**
 * Extracts validated visual marks emitted by the AI Coach (e.g. `[BOARD: arrow e4f6 green, circle f7 red]`)
 * and strips the control tag cleanly from the visible text.
 */
export function parseAndStripBoardMarks(rawText: string): {
  cleanText: string;
  visuals: CoachBoardVisuals;
} {
  const arrows: BoardArrow[] = [];
  const circles: BoardCircle[] = [];

  const colorMap = (c?: string): DrawingColor => {
    const low = (c || "").toLowerCase();
    if (low === "red" || low === "vermelho" || low === "r") return "R";
    if (low === "yellow" || low === "amarelo" || low === "gold" || low === "y") return "Y";
    if (low === "blue" || low === "azul" || low === "b") return "B";
    return "G";
  };

  let clean = rawText;

  // Match `[BOARD: ...]` blocks (case-insensitive)
  clean = clean.replace(/\[\s*BOARD\s*:([^\]]+)\]/gi, (_full, inner: string) => {
    const tokens = inner.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
    for (const tok of tokens) {
      const aMatch = tok.match(/^(?:arrow|seta)\s+([a-h][1-8])\s*-?\s*([a-h][1-8])(?:\s+([a-z]+))?$/i);
      if (aMatch) {
        const from = aMatch[1].toLowerCase();
        const to = aMatch[2].toLowerCase();
        if (from !== to && !arrows.some((a) => a.from === from && a.to === to)) {
          arrows.push({ from, to, color: colorMap(aMatch[3]) });
        }
        continue;
      }
      const cMatch = tok.match(/^(?:circle|circulo|círculo|square|casa)\s+([a-h][1-8])(?:\s+([a-z]+))?$/i);
      if (cMatch) {
        const sq = cMatch[1].toLowerCase();
        if (!circles.some((c) => c.square === sq)) {
          circles.push({ square: sq, color: colorMap(cMatch[2]) });
        }
      }
    }
    return "";
  });

  // Also strip any stray standalone `[arrow e2e4 green]` / `[circle f7 red]` tags just in case
  clean = clean.replace(/\[\s*(?:arrow|seta)\s+([a-h][1-8])([a-h][1-8])(?:\s+([a-z]+))?\s*\]/gi, (_f, a, b, col) => {
    const from = a.toLowerCase();
    const to = b.toLowerCase();
    if (from !== to && !arrows.some((x) => x.from === from && x.to === to)) {
      arrows.push({ from, to, color: colorMap(col) });
    }
    return "";
  });
  clean = clean.replace(/\[\s*(?:circle|circulo|círculo)\s+([a-h][1-8])(?:\s+([a-z]+))?\s*\]/gi, (_f, sq, col) => {
    const s = sq.toLowerCase();
    if (!circles.some((x) => x.square === s)) {
      circles.push({ square: s, color: colorMap(col) });
    }
    return "";
  });

  return {
    cleanText: clean.replace(/\n{3,}/g, "\n\n").trim(),
    visuals: {
      arrows: arrows.slice(0, 4),
      circles: circles.slice(0, 4),
    },
  };
}

/**
 * LAYER 4: Post-generation Fact-Checker (< 2ms in chess.js).
 * Catches concrete hallucinations:
 * 1. Claiming a specific piece sits on a square where that piece NEVER existed in any verified board state.
 * 2. Citing an impossible/ghost piece-move SAN that isn't legal in before/after states or verified PVs/tool runs.
 */
export function verifyCoachResponseFacts(params: {
  text: string;
  fenBefore: string;
  fenAfter: string;
  extraVisitedFens?: string[];
  extraAllowedSans?: string[];
  lang: AppLanguage;
}): { ok: boolean; errors: string[] } {
  const { text, fenBefore, fenAfter, extraVisitedFens = [], extraAllowedSans = [], lang } = params;
  const isEn = lang === "en";
  const errors: string[] = [];

  const fens = Array.from(new Set([fenBefore, fenAfter, ...extraVisitedFens].filter(Boolean)));
  const boards: Chess[] = [];
  for (const f of fens) {
    try {
      boards.push(new Chess(f));
    } catch {}
  }
  if (boards.length === 0) return { ok: true, errors: [] };

  // Build union of all (pieceType, square) pairs that genuinely exist in ANY verified board state
  const seenPieceSquares = new Set<string>();
  const legalSanSet = new Set<string>();
  const legalCheckSanSet = new Set<string>();
  const legalMateSanSet = new Set<string>();
  const cleanSan = (s: string) => s.replace(/[+#!?]+$/g, "");

  for (const b of boards) {
    for (const p of allPieces(b)) {
      seenPieceSquares.add(`${p.type}@${p.square}`);
    }
    try {
      for (const m of b.moves({ verbose: true })) {
        const norm = cleanSan(m.san);
        legalSanSet.add(norm);
        if (m.san.endsWith("+") || m.san.endsWith("#")) legalCheckSanSet.add(norm);
        if (m.san.endsWith("#")) legalMateSanSet.add(norm);
      }
    } catch {}
  }
  for (const s of extraAllowedSans) {
    if (!s) continue;
    const norm = cleanSan(s);
    legalSanSet.add(norm);
    if (s.endsWith("+") || s.endsWith("#")) legalCheckSanSet.add(norm);
    if (s.endsWith("#")) legalMateSanSet.add(norm);
  }

  // 1. Check explicit "piece on square" claims in PT and EN
  const pieceWordToType: Record<string, PieceSymbol> = {
    peão: "p", peao: "p", pawn: "p",
    cavalo: "n", knight: "n",
    bispo: "b", bishop: "b",
    torre: "r", rook: "r",
    dama: "q", rainha: "q", queen: "q",
    rei: "k", king: "k",
  };
  const claimRegex = /\b(pe[aã]o|cavalo|bispo|torre|dama|rainha|rei|pawn|knight|bishop|rook|queen|king)(?:\s+(?:branc[oa]|pret[oa]|advers[aá]ri[oa]|aliad[oa]|white|black|enemy))?\s+(?:em|on|at)\s+([a-h][1-8])\b/gi;
  let cm: RegExpExecArray | null;
  const reportedPieceClaims = new Set<string>();
  while ((cm = claimRegex.exec(text)) !== null) {
    const rawWord = cm[1].toLowerCase();
    const sq = cm[2].toLowerCase() as Square;
    const expectedType = pieceWordToType[rawWord];
    if (!expectedType) continue;
    const key = `${expectedType}@${sq}`;
    if (!seenPieceSquares.has(key) && !reportedPieceClaims.has(key)) {
      // Check what is actually on `sq` in fenAfter
      const actual = boards[1]?.get(sq) || boards[0]?.get(sq);
      const actualDesc = actual
        ? fullPieceLabel(actual.type, actual.color, sq, lang)
        : isEn ? `empty square ${sq}` : `casa vazia (${sq})`;
      reportedPieceClaims.add(key);
      errors.push(
        isEn
          ? `You mentioned "${cm[0]}", but there is no ${pieceWord(expectedType, "en")} on ${sq} in the verified positions (currently ${actualDesc}).`
          : `Você afirmou "${cm[0]}", mas não há ${pieceWord(expectedType, "pt")} em ${sq} em nenhuma posição verificada (atualmente em ${sq} há: ${actualDesc}).`
      );
    }
  }

  // 1b. Check mathematical square-color claims for bishops (catches "bispo de casas pretas em a4" when a4 is LIGHT!)
  const bishopColorPatterns: Array<{ rx: RegExp; colorIdx: number; sqIdx: number }> = [
    {
      // PT: "bispo [branco/preto] de/das casas claras/escuras/pretas/brancas em a4"
      rx: /\bbispo(?:\s+(?:branco|preto|aliado|advers[aá]rio))?\s+(?:de|das)\s+casas\s+(claras|brancas|escuras|pretas|negras)\s+(?:em|de)\s+([a-h][1-8])\b/gi,
      colorIdx: 1,
      sqIdx: 2,
    },
    {
      // PT: "bispo [branco/preto] em a4 (de casas escuras)"
      rx: /\bbispo(?:\s+(?:branco|preto))?\s+(?:em|de)\s+([a-h][1-8])\s*(?:\(|,|\s)*(?:de|das)\s+casas\s+(claras|brancas|escuras|pretas|negras)\b/gi,
      colorIdx: 2,
      sqIdx: 1,
    },
    {
      // EN: "dark-squared bishop on a4" / "light squared bishop at e3"
      rx: /\b(light|white|dark|black)[-\s]squared\s+bishop\s+(?:on|at)\s+([a-h][1-8])\b/gi,
      colorIdx: 1,
      sqIdx: 2,
    },
    {
      // EN: "bishop on a4 (dark-squared)"
      rx: /\bbishop\s+(?:on|at)\s+([a-h][1-8])\s*(?:\(|,|\s)*(?:is\s+(?:a\s+)?)?(light|white|dark|black)[-\s]squared\b/gi,
      colorIdx: 2,
      sqIdx: 1,
    },
  ];
  const reportedBishopColor = new Set<string>();
  for (const pat of bishopColorPatterns) {
    let bm: RegExpExecArray | null;
    while ((bm = pat.rx.exec(text)) !== null) {
      const claimedWord = bm[pat.colorIdx].toLowerCase();
      const sq = bm[pat.sqIdx].toLowerCase() as Square;
      const claimedCol: "light" | "dark" =
        claimedWord === "claras" || claimedWord === "brancas" || claimedWord === "light" || claimedWord === "white"
          ? "light"
          : "dark";
      const actualCol = getSquareColor(sq);
      if (claimedCol !== actualCol && !reportedBishopColor.has(sq)) {
        reportedBishopColor.add(sq);
        const actualLabelPt = actualCol === "light" ? "CASAS CLARAS" : "CASAS ESCURAS";
        const actualLabelEn = actualCol === "light" ? "LIGHT-squared" : "DARK-squared";
        errors.push(
          isEn
            ? `You called the bishop on ${sq} "${bm[0]}", but ${sq} is mathematically a ${actualLabelEn} square!`
            : `Você descreveu "${bm[0]}", mas a casa ${sq} é matematicamente de ${actualLabelPt}, não ${claimedWord}!`
        );
      }
    }
  }

  // 2. Check explicit piece-move SANs (e.g. Nf6, Qxh7+, Rxe4, Bg5) — including STRICT + (check) and # (mate) checks!
  const sanRegex = /(?:^|[\s(`*_—–-])(?:\d+\.{1,3}\s*)?([KQRBN][a-h]?[1-8]?x?[a-h][1-8][+#]?)(?=$|[\s.,;:!?`*_)\]])/g;
  let sm: RegExpExecArray | null;
  const reportedSans = new Set<string>();
  while ((sm = sanRegex.exec(text)) !== null) {
    const rawSan = sm[1];
    const norm = cleanSan(rawSan);
    if (!legalSanSet.has(norm) && !reportedSans.has(norm)) {
      reportedSans.add(norm);
      errors.push(
        isEn
          ? `You cited the move "${rawSan}", which is NOT legal in the verified positions or PV lines.`
          : `Você citou o lance "${rawSan}", que NÃO é legal nas posições ou linhas verificadas.`
      );
    } else if (rawSan.endsWith("#") && !legalMateSanSet.has(norm) && !reportedSans.has(`${norm}#`)) {
      reportedSans.add(`${norm}#`);
      errors.push(
        isEn
          ? `You wrote "${rawSan}" with '#' (checkmate), but ${norm} is NOT checkmate in the verified positions.`
          : `Você escreveu "${rawSan}" com '#' (xeque-mate), mas ${norm} NÃO é xeque-mate nas posições verificadas.`
      );
    } else if (rawSan.endsWith("+") && !legalCheckSanSet.has(norm) && !reportedSans.has(`${norm}+`)) {
      reportedSans.add(`${norm}+`);
      errors.push(
        isEn
          ? `You wrote "${rawSan}" with '+' (check), but ${norm} does NOT give check in the verified positions (remove the '+').`
          : `Você escreveu "${rawSan}" com '+' indicando xeque, mas ${norm} NÃO dá xeque nas posições verificadas (remova o '+').`
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors: errors.slice(0, 4),
  };
}
