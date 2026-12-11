import fs from "node:fs";
import path from "node:path";
import { Chess } from "chess.js";
import { ExplorerMove, ExplorerResponse, getOpeningName } from "@basychess/shared";
import { POLYGLOT_RANDOM_ARRAY } from "./polyglotKeys.js";

const PIECE_INDEX: Record<string, number> = {
  p: 0, P: 1,
  n: 2, N: 3,
  b: 4, B: 5,
  r: 6, R: 7,
  q: 8, Q: 9,
  k: 10, K: 11,
};

const PROMO_CHARS = ["", "n", "b", "r", "q"];

export function computePolyglotHash(fen: string): bigint {
  const parts = fen.trim().split(/\s+/);
  const boardStr = parts[0] || "";
  const turn = parts[1] || "w";
  const castling = parts[2] || "-";
  const ep = parts[3] || "-";

  let hash = 0n;
  const ranks = boardStr.split("/");

  for (let rIdx = 0; rIdx < 8; rIdx++) {
    const rank = 7 - rIdx; // 7 down to 0
    let file = 0;
    for (const ch of ranks[rIdx] || "") {
      if (ch >= "1" && ch <= "8") {
        file += Number(ch);
      } else if (ch in PIECE_INDEX) {
        const piece = PIECE_INDEX[ch];
        const idx = 64 * piece + 8 * rank + file;
        hash ^= POLYGLOT_RANDOM_ARRAY[idx];
        file++;
      }
    }
  }

  // Castling rights: offsets 768..771 (K, Q, k, q)
  if (castling.includes("K")) hash ^= POLYGLOT_RANDOM_ARRAY[768];
  if (castling.includes("Q")) hash ^= POLYGLOT_RANDOM_ARRAY[769];
  if (castling.includes("k")) hash ^= POLYGLOT_RANDOM_ARRAY[770];
  if (castling.includes("q")) hash ^= POLYGLOT_RANDOM_ARRAY[771];

  // En passant: Polyglot only hashes EP file if an opposing pawn can actually capture EP
  if (ep !== "-" && ep.length === 2) {
    const epFile = ep.charCodeAt(0) - 97;
    const epRank = parseInt(ep[1], 10);
    if (epFile >= 0 && epFile < 8) {
      try {
        const board = new Chess(fen);
        const pawnRank = turn === "w" ? epRank - 1 : epRank + 1;
        const canCapture = [-1, 1].some((df) => {
          const f = epFile + df;
          if (f < 0 || f > 7) return false;
          const sq = `${String.fromCharCode(97 + f)}${pawnRank}` as any;
          const p = board.get(sq);
          return p && p.type === "p" && p.color === turn;
        });
        if (canCapture) {
          hash ^= POLYGLOT_RANDOM_ARRAY[772 + epFile];
        }
      } catch {}
    }
  }

  // Turn: offset 780 if white to move
  if (turn === "w") {
    hash ^= POLYGLOT_RANDOM_ARRAY[780];
  }

  return hash;
}

function decodePolyglotMove(rawMove: number, fen: string): { uci: string; san: string } | null {
  const toFile = rawMove & 0x7;
  const toRank = (rawMove >> 3) & 0x7;
  const fromFile = (rawMove >> 6) & 0x7;
  const fromRank = (rawMove >> 9) & 0x7;
  const promo = (rawMove >> 12) & 0x7;

  const from = `${String.fromCharCode(97 + fromFile)}${fromRank + 1}`;
  let to = `${String.fromCharCode(97 + toFile)}${toRank + 1}`;

  // Polyglot encodes castling as king-to-rook (e1h1 -> e1g1, e1a1 -> e1c1, e8h8 -> e8g8, e8a8 -> e8c8)
  const castlingFix: Record<string, string> = {
    e1h1: "g1",
    e1a1: "c1",
    e8h8: "g8",
    e8a8: "c8",
  };
  const board = new Chess(fen);
  const piece = board.get(from as any);
  if (piece?.type === "k" && castlingFix[`${from}${to}`]) {
    to = castlingFix[`${from}${to}`];
  }

  const promotion = PROMO_CHARS[promo] || undefined;
  try {
    const m = board.move({ from, to, promotion });
    if (!m) return null;
    return { uci: `${from}${to}${promotion || ""}`, san: m.san };
  } catch {
    return null;
  }
}

export interface BookInfo {
  id: string;
  name: string;
  path: string;
  sizeBytes: number;
}

export class PolyglotBookManager {
  public readonly booksDir: string;

  constructor(dataDir: string) {
    this.booksDir = path.join(dataDir, "books");
    fs.mkdirSync(this.booksDir, { recursive: true });
  }

  public listBooks(): BookInfo[] {
    if (!fs.existsSync(this.booksDir)) return [];
    return fs
      .readdirSync(this.booksDir)
      .filter((f) => f.toLowerCase().endsWith(".bin"))
      .map((f) => {
        const full = path.join(this.booksDir, f);
        const st = fs.statSync(full);
        return {
          id: f,
          name: f.replace(/\.bin$/i, ""),
          path: full,
          sizeBytes: st.size,
        };
      });
  }

  public addBookFromBuffer(filename: string, buf: Buffer): BookInfo {
    const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, "_");
    const finalName = safeName.toLowerCase().endsWith(".bin") ? safeName : `${safeName}.bin`;
    const full = path.join(this.booksDir, finalName);
    fs.writeFileSync(full, buf);
    return {
      id: finalName,
      name: finalName.replace(/\.bin$/i, ""),
      path: full,
      sizeBytes: buf.length,
    };
  }

  public queryBook(bookId: string, fen: string): ExplorerResponse {
    const books = this.listBooks();
    const book = books.find((b) => b.id === bookId) || books[0];
    const openingName = getOpeningName(fen);

    if (!book || !fs.existsSync(book.path)) {
      return {
        source: "polyglot",
        fen,
        opening: openingName ? { name: openingName } : undefined,
        totalGames: 0,
        whiteWins: 0,
        draws: 0,
        blackWins: 0,
        moves: [],
        bookName: undefined,
      };
    }

    const targetKey = computePolyglotHash(fen);
    const buf = fs.readFileSync(book.path);
    const entryCount = Math.floor(buf.length / 16);

    // Binary search first entry with key >= targetKey
    let lo = 0;
    let hi = entryCount - 1;
    let firstIdx = -1;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const key = buf.readBigUInt64BE(mid * 16);
      if (key === targetKey) {
        firstIdx = mid;
        hi = mid - 1;
      } else if (key < targetKey) {
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    const moves: ExplorerMove[] = [];
    if (firstIdx !== -1) {
      let totalWeight = 0;
      const rawEntries: Array<{ move: number; weight: number }> = [];
      for (let i = firstIdx; i < entryCount; i++) {
        const key = buf.readBigUInt64BE(i * 16);
        if (key !== targetKey) break;
        const move = buf.readUInt16BE(i * 16 + 8);
        const weight = buf.readUInt16BE(i * 16 + 10);
        rawEntries.push({ move, weight });
        totalWeight += weight;
      }

      rawEntries.sort((a, b) => b.weight - a.weight);
      for (const e of rawEntries) {
        const decoded = decodePolyglotMove(e.move, fen);
        if (!decoded) continue;
        moves.push({
          san: decoded.san,
          uci: decoded.uci,
          games: e.weight,
          whiteWins: Math.round(e.weight * 0.38),
          draws: Math.round(e.weight * 0.34),
          blackWins: Math.max(0, e.weight - Math.round(e.weight * 0.72)),
          avgElo: null,
          lastYear: null,
          weight: totalWeight > 0 ? Number(((e.weight / totalWeight) * 100).toFixed(1)) : 0,
        });
      }
    }

    return {
      source: "polyglot",
      fen,
      opening: openingName ? { name: openingName } : undefined,
      totalGames: moves.reduce((s, m) => s + m.games, 0),
      whiteWins: 0,
      draws: 0,
      blackWins: 0,
      moves,
      bookName: book.name,
    };
  }
}
