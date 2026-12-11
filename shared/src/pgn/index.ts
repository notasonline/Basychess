import { Chess } from "chess.js";
import type {
  BoardArrow,
  BoardCircle,
  Classification,
  DrawingColor,
  GameHeaders,
  MoveNode,
  PieceColor,
} from "../types/index.js";
import { STARTING_FEN } from "../constants/index.js";

let _nodeIdCounter = 1;
export function createNodeId(): string {
  return `n_${Date.now().toString(36)}_${(_nodeIdCounter++).toString(36)}`;
}

export function normalizeFenKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  // board + side + castling (avoids EP field mismatch between chess.js and external FEN generators)
  return parts.slice(0, 3).join(" ");
}

export function extractPawnStructureKey(fen: string): string {
  const board = fen.trim().split(/\s+/)[0] || "";
  // Keep only pawns (P, p) and replace other pieces with empty counts
  return board
    .split("/")
    .map((rank) => {
      let out = "";
      let empty = 0;
      for (const ch of rank) {
        if (ch >= "1" && ch <= "8") {
          empty += Number(ch);
        } else if (ch === "P" || ch === "p") {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          out += ch;
        } else {
          empty += 1;
        }
      }
      if (empty > 0) out += String(empty);
      return out;
    })
    .join("/");
}

export function extractMaterialKey(fen: string): string {
  const board = fen.trim().split(/\s+/)[0] || "";
  const counts: Record<string, number> = {
    Q: 0, R: 0, B: 0, N: 0, P: 0,
    q: 0, r: 0, b: 0, n: 0, p: 0,
  };
  for (const ch of board) {
    if (ch in counts) counts[ch]++;
  }
  return `W:${counts.Q}Q${counts.R}R${counts.B}B${counts.N}N${counts.P}P|B:${counts.q}Q${counts.r}R${counts.b}B${counts.n}N${counts.p}P`;
}

const VALID_COLORS = new Set<DrawingColor>(["G", "R", "Y", "B"]);
const SQUARE_RE = /^[a-h][1-8]$/;

export interface ParsedCommentMeta {
  cleanComment: string;
  arrows: BoardArrow[];
  circles: BoardCircle[];
  clock?: string;
  classification?: Classification;
}

export function parseCommentMetadata(rawComment: string): ParsedCommentMeta {
  const arrows: BoardArrow[] = [];
  const circles: BoardCircle[] = [];
  let clock: string | undefined;
  let classification: Classification | undefined;

  let text = rawComment;

  // [%cal Ge2e4,Rd1h5]
  text = text.replace(/\[%cal\s+([^\]]+)\]/gi, (_, list: string) => {
    for (const item of list.split(",")) {
      const s = item.trim();
      if (s.length === 5) {
        const color = s[0].toUpperCase() as DrawingColor;
        const from = s.slice(1, 3).toLowerCase();
        const to = s.slice(3, 5).toLowerCase();
        if (VALID_COLORS.has(color) && SQUARE_RE.test(from) && SQUARE_RE.test(to)) {
          arrows.push({ from, to, color });
        }
      } else if (s.length === 4) {
        const from = s.slice(0, 2).toLowerCase();
        const to = s.slice(2, 4).toLowerCase();
        if (SQUARE_RE.test(from) && SQUARE_RE.test(to)) {
          arrows.push({ from, to, color: "G" });
        }
      }
    }
    return "";
  });

  // [%csl Ge4,Rd5]
  text = text.replace(/\[%csl\s+([^\]]+)\]/gi, (_, list: string) => {
    for (const item of list.split(",")) {
      const s = item.trim();
      if (s.length === 3) {
        const color = s[0].toUpperCase() as DrawingColor;
        const square = s.slice(1, 3).toLowerCase();
        if (VALID_COLORS.has(color) && SQUARE_RE.test(square)) {
          circles.push({ square, color });
        }
      } else if (s.length === 2) {
        const square = s.toLowerCase();
        if (SQUARE_RE.test(square)) {
          circles.push({ square, color: "G" });
        }
      }
    }
    return "";
  });

  // [%clk 0:04:32]
  text = text.replace(/\[%clk\s+([^\]]+)\]/gi, (_, val: string) => {
    clock = val.trim();
    return "";
  });

  // [%basy_class brilliant]
  text = text.replace(/\[%basy_class\s+([^\]]+)\]/gi, (_, val: string) => {
    classification = val.trim() as Classification;
    return "";
  });

  // Strip Lichess/Chess.com [%eval ...] from visible comment if needed, keep clean text
  text = text.replace(/\[%eval\s+[^\]]+\]/gi, "");

  return {
    cleanComment: text.replace(/\s{2,}/g, " ").trim(),
    arrows,
    circles,
    clock,
    classification,
  };
}

export function composeCommentWithMeta(node: MoveNode): string {
  const parts: string[] = [];
  if (node.comment && node.comment.trim()) {
    parts.push(node.comment.trim());
  }
  if (node.arrows && node.arrows.length > 0) {
    const cal = node.arrows.map((a) => `${a.color}${a.from}${a.to}`).join(",");
    parts.push(`[%cal ${cal}]`);
  }
  if (node.circles && node.circles.length > 0) {
    const csl = node.circles.map((c) => `${c.color}${c.square}`).join(",");
    parts.push(`[%csl ${csl}]`);
  }
  if (node.clock) {
    parts.push(`[%clk ${node.clock}]`);
  }
  if (node.classification) {
    parts.push(`[%basy_class ${node.classification}]`);
  }
  return parts.join(" ").trim();
}

export function createEmptyHeaders(): GameHeaders {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return {
    Event: "Partida Basychess",
    Site: "Local",
    Date: `${yyyy}.${mm}.${dd}`,
    Round: "?",
    White: "Brancas",
    Black: "Pretas",
    Result: "*",
  };
}

export function createRootNode(fen: string = STARTING_FEN): MoveNode {
  return {
    id: createNodeId(),
    parentId: null,
    ply: 0,
    fen,
    comment: "",
    nags: [],
    arrows: [],
    circles: [],
    children: [],
  };
}

export interface ParsedPgnGame {
  headers: GameHeaders;
  root: MoveNode;
  rawPgn: string;
}

/** Split a multi-game PGN text into individual PGN game strings */
export function splitPgnGames(pgnText: string): string[] {
  const cleaned = pgnText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const games: string[] = [];
  const lines = cleaned.split("\n");

  let currentLines: string[] = [];
  let seenMoves = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const isTag = /^\[[A-Za-z0-9_]+\s+"[^"]*"\]$/.test(trimmed);

    if (isTag && seenMoves && currentLines.length > 0) {
      const chunk = currentLines.join("\n").trim();
      if (chunk) games.push(chunk);
      currentLines = [line];
      seenMoves = false;
    } else {
      if (trimmed && !isTag && !trimmed.startsWith(";")) {
        seenMoves = true;
      }
      currentLines.push(line);
    }
  }

  const last = currentLines.join("\n").trim();
  if (last) games.push(last);
  return games.filter((g) => g.length > 0);
}

type Token =
  | { type: "comment"; value: string }
  | { type: "nag"; value: string }
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "result"; value: string }
  | { type: "movenum"; value: string }
  | { type: "san"; value: string };

const INLINE_NAG_MAP: Record<string, string> = {
  "!!": "$3",
  "??": "$4",
  "!?": "$5",
  "?!": "$6",
  "!": "$1",
  "?": "$2",
};

function tokenizeMoveText(moveText: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = moveText.length;

  while (i < len) {
    const ch = moveText[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Semicolon line comment
    if (ch === ";") {
      const nl = moveText.indexOf("\n", i);
      const end = nl === -1 ? len : nl;
      tokens.push({ type: "comment", value: moveText.slice(i + 1, end).trim() });
      i = end + 1;
      continue;
    }

    // Brace comment { ... }
    if (ch === "{") {
      let depth = 1;
      let j = i + 1;
      while (j < len && depth > 0) {
        if (moveText[j] === "{") depth++;
        else if (moveText[j] === "}") depth--;
        j++;
      }
      tokens.push({ type: "comment", value: moveText.slice(i + 1, j - 1) });
      i = j;
      continue;
    }

    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }

    // NAG $123
    if (ch === "$") {
      let j = i + 1;
      while (j < len && /[0-9]/.test(moveText[j])) j++;
      if (j > i + 1) {
        tokens.push({ type: "nag", value: moveText.slice(i, j) });
      }
      i = j;
      continue;
    }

    // Word token
    let j = i;
    while (j < len && !/[\s{}();]/.test(moveText[j])) j++;
    const word = moveText.slice(i, j);
    i = j;

    if (word === "1-0" || word === "0-1" || word === "1/2-1/2" || word === "*") {
      tokens.push({ type: "result", value: word });
      continue;
    }

    // Pure move number like 1. or 12... or ...
    if (/^\d+\.+$/.test(word) || /^\.+$/.test(word)) {
      tokens.push({ type: "movenum", value: word });
      continue;
    }

    // Move number attached to SAN like 1.e4 or 12...Nf6
    const attached = word.match(/^(\d+\.+)(.+)$/);
    const rawSan = attached ? attached[2] : word;

    // Split inline suffix annotations like e4!?, Nf6!!
    const nagSuffix = rawSan.match(/^(.*?)(!!|\?\?|!\?|\?!|!|\?)$/);
    if (nagSuffix && nagSuffix[1]) {
      tokens.push({ type: "san", value: nagSuffix[1] });
      const code = INLINE_NAG_MAP[nagSuffix[2]];
      if (code) tokens.push({ type: "nag", value: code });
    } else if (rawSan in INLINE_NAG_MAP) {
      tokens.push({ type: "nag", value: INLINE_NAG_MAP[rawSan] });
    } else if (rawSan) {
      tokens.push({ type: "san", value: rawSan });
    }
  }

  return tokens;
}

/** Parse a single PGN string into headers + complete MoveNode tree with variations, NAGs, comments, arrows & circles */
export function parsePgnGame(pgn: string): ParsedPgnGame {
  const headers: GameHeaders = createEmptyHeaders();
  const lines = pgn.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  const moveLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const match = trimmed.match(/^\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]$/);
    if (match) {
      headers[match[1]] = match[2].replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    } else {
      moveLines.push(line);
    }
  }

  const initialFen = headers.FEN && headers.FEN.trim() ? headers.FEN.trim() : STARTING_FEN;
  const root = createRootNode(initialFen);
  const moveText = moveLines.join("\n").trim();

  if (!moveText) {
    return { headers, root, rawPgn: pgn };
  }

  const tokens = tokenizeMoveText(moveText);
  const nodeMap = new Map<string, MoveNode>();
  nodeMap.set(root.id, root);

  // Stack for RAV variations: stores the node we were on BEFORE entering '('
  const stack: MoveNode[] = [];
  let current: MoveNode = root;

  for (const tok of tokens) {
    if (tok.type === "movenum" || tok.type === "result") {
      if (tok.type === "result" && (!headers.Result || headers.Result === "*")) {
        headers.Result = tok.value;
      }
      continue;
    }

    if (tok.type === "comment") {
      const meta = parseCommentMetadata(tok.value);
      if (meta.cleanComment) {
        current.comment = current.comment
          ? `${current.comment} ${meta.cleanComment}`.trim()
          : meta.cleanComment;
      }
      if (meta.arrows.length > 0) current.arrows.push(...meta.arrows);
      if (meta.circles.length > 0) current.circles.push(...meta.circles);
      if (meta.clock) current.clock = meta.clock;
      if (meta.classification) current.classification = meta.classification;
      continue;
    }

    if (tok.type === "nag") {
      if (!current.nags.includes(tok.value)) {
        current.nags.push(tok.value);
      }
      continue;
    }

    if (tok.type === "lparen") {
      // A variation starts as an alternative to `current`, i.e., a sibling of `current` (child of current.parentId)
      stack.push(current);
      if (current.parentId && nodeMap.has(current.parentId)) {
        current = nodeMap.get(current.parentId)!;
      }
      continue;
    }

    if (tok.type === "rparen") {
      const prev = stack.pop();
      if (prev) current = prev;
      continue;
    }

    if (tok.type === "san") {
      // Try to apply move on current.fen
      try {
        const chess = new Chess(current.fen);
        const normalizedSan = tok.value.replace(/0-0-0/g, "O-O-O").replace(/0-0/g, "O-O");
        const moved = chess.move(normalizedSan);
        if (!moved) continue;

        // Reuse existing child if duplicate variation
        const existing = current.children.find((c) => c.san === moved.san);
        if (existing) {
          current = existing;
        } else {
          const newNode: MoveNode = {
            id: createNodeId(),
            parentId: current.id,
            ply: current.ply + 1,
            fen: chess.fen(),
            san: moved.san,
            uci: `${moved.from}${moved.to}${moved.promotion || ""}`,
            from: moved.from,
            to: moved.to,
            color: moved.color as PieceColor,
            comment: "",
            nags: [],
            arrows: [],
            circles: [],
            children: [],
          };
          current.children.push(newNode);
          nodeMap.set(newNode.id, newNode);
          current = newNode;
        }
      } catch {
        // Skip illegal or corrupted move token gracefully
      }
    }
  }

  return { headers, root, rawPgn: pgn };
}

function getMoveNumberFromFen(fen: string): { fullMove: number; turn: PieceColor } {
  const parts = fen.split(" ");
  const turn = (parts[1] === "b" ? "b" : "w") as PieceColor;
  const fullMove = parseInt(parts[5] || "1", 10) || 1;
  return { fullMove, turn };
}

function serializeSubtree(node: MoveNode, forceMoveNumber: boolean): string {
  const parts: string[] = [];

  if (node.children.length === 0) return "";

  const mainChild = node.children[0];
  const variations = node.children.slice(1);

  const { fullMove, turn } = getMoveNumberFromFen(node.fen);

  // Format main child move
  if (turn === "w") {
    parts.push(`${fullMove}. ${mainChild.san}`);
  } else if (forceMoveNumber) {
    parts.push(`${fullMove}... ${mainChild.san}`);
  } else {
    parts.push(`${mainChild.san}`);
  }

  // NAGs
  if (mainChild.nags.length > 0) {
    parts.push(...mainChild.nags);
  }

  // Comment + [%cal]/[%csl]/[%clk]/[%basy_class]
  const composed = composeCommentWithMeta(mainChild);
  if (composed) {
    parts.push(`{${composed}}`);
  }

  // Variations (siblings of mainChild)
  let hadVariations = false;
  for (const v of variations) {
    hadVariations = true;
    const vParts: string[] = [];
    if (turn === "w") {
      vParts.push(`${fullMove}. ${v.san}`);
    } else {
      vParts.push(`${fullMove}... ${v.san}`);
    }
    if (v.nags.length > 0) vParts.push(...v.nags);
    const vComment = composeCommentWithMeta(v);
    if (vComment) vParts.push(`{${vComment}}`);
    const vRest = serializeSubtree(v, Boolean(vComment));
    if (vRest) vParts.push(vRest);
    parts.push(`(${vParts.join(" ")})`);
  }

  const nextForceNumber = hadVariations || Boolean(composed);
  const rest = serializeSubtree(mainChild, nextForceNumber);
  if (rest) parts.push(rest);

  return parts.join(" ");
}

/** Serialize headers + MoveNode tree back into clean, standard-compatible PGN */
export function serializePgnGame(headers: GameHeaders, root: MoveNode): string {
  const standardOrder = [
    "Event",
    "Site",
    "Date",
    "Round",
    "White",
    "Black",
    "Result",
    "WhiteElo",
    "BlackElo",
    "WhiteTitle",
    "BlackTitle",
    "ECO",
    "Opening",
    "TimeControl",
    "Termination",
  ];

  const finalHeaders: Record<string, string> = {};
  for (const key of standardOrder) {
    const val = headers[key];
    if (val !== undefined && val !== "") {
      finalHeaders[key] = val;
    } else if (["Event", "Site", "Date", "Round", "White", "Black", "Result"].includes(key)) {
      finalHeaders[key] = key === "Result" ? "*" : "?";
    }
  }

  for (const [key, val] of Object.entries(headers)) {
    if (!(key in finalHeaders) && val !== undefined && val !== "") {
      finalHeaders[key] = val;
    }
  }

  if (root.fen !== STARTING_FEN) {
    finalHeaders["SetUp"] = "1";
    finalHeaders["FEN"] = root.fen;
  }

  const headerLines = Object.entries(finalHeaders).map(
    ([k, v]) => `[${k} "${String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"]`
  );

  const bodyParts: string[] = [];
  const rootComment = composeCommentWithMeta(root);
  if (rootComment) {
    bodyParts.push(`{${rootComment}}`);
  }
  const moveText = serializeSubtree(root, true);
  if (moveText) bodyParts.push(moveText);
  bodyParts.push(finalHeaders.Result || "*");

  return `${headerLines.join("\n")}\n\n${bodyParts.join(" ")}\n`;
}

// === Tree helper utilities ===

export function cloneMoveTree(node: MoveNode): MoveNode {
  return {
    ...node,
    nags: [...node.nags],
    arrows: node.arrows.map((a) => ({ ...a })),
    circles: node.circles.map((c) => ({ ...c })),
    engineLines: node.engineLines ? node.engineLines.map((l) => ({ ...l, moves: [...l.moves] })) : undefined,
    children: node.children.map(cloneMoveTree),
  };
}

export function findNodeById(root: MoveNode, id: string): MoveNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNodeById(child, id);
    if (found) return found;
  }
  return null;
}

export function getPathToNode(root: MoveNode, targetId: string): MoveNode[] {
  if (root.id === targetId) return [root];
  for (const child of root.children) {
    const sub = getPathToNode(child, targetId);
    if (sub.length > 0) return [root, ...sub];
  }
  return [];
}

export function getMainLineNodes(root: MoveNode): MoveNode[] {
  const list: MoveNode[] = [root];
  let curr = root;
  while (curr.children.length > 0) {
    curr = curr.children[0];
    list.push(curr);
  }
  return list;
}

export function promoteVariationInTree(root: MoveNode, nodeId: string): MoveNode {
  const cloned = cloneMoveTree(root);
  const path = getPathToNode(cloned, nodeId);
  for (let i = 1; i < path.length; i++) {
    const parent = path[i - 1];
    const child = path[i];
    const idx = parent.children.findIndex((c) => c.id === child.id);
    if (idx > 0) {
      parent.children.splice(idx, 1);
      parent.children.unshift(child);
    }
  }
  return cloned;
}

export function deleteNodeFromTree(root: MoveNode, nodeId: string): { tree: MoveNode; fallbackId: string } {
  const cloned = cloneMoveTree(root);
  const path = getPathToNode(cloned, nodeId);
  if (path.length < 2) {
    return { tree: cloned, fallbackId: cloned.id };
  }
  const parent = path[path.length - 2];
  parent.children = parent.children.filter((c) => c.id !== nodeId);
  return { tree: cloned, fallbackId: parent.id };
}

/** Delete the entire side-variation branch containing `nodeId` (walks up to the variation's starting node) */
export function deleteVariationBranchFromTree(
  root: MoveNode,
  nodeId: string
): { tree: MoveNode; fallbackId: string } {
  const cloned = cloneMoveTree(root);
  const path = getPathToNode(cloned, nodeId);
  if (path.length < 2) return { tree: cloned, fallbackId: cloned.id };

  // Find the deepest ancestor in `path` that is a non-main child (index >= 1)
  let branchIdx = -1;
  for (let i = path.length - 1; i >= 1; i--) {
    const parent = path[i - 1];
    const child = path[i];
    const childPos = parent.children.findIndex((c) => c.id === child.id);
    if (childPos >= 1) {
      branchIdx = i;
      break;
    }
  }

  // If on main line, just delete from `nodeId` onwards
  const cutIdx = branchIdx !== -1 ? branchIdx : path.length - 1;
  const parent = path[cutIdx - 1];
  const cutNode = path[cutIdx];
  parent.children = parent.children.filter((c) => c.id !== cutNode.id);
  return { tree: cloned, fallbackId: parent.id };
}

export function isNodeInVariation(root: MoveNode, nodeId: string): boolean {
  const path = getPathToNode(root, nodeId);
  for (let i = 1; i < path.length; i++) {
    const parent = path[i - 1];
    const child = path[i];
    if (parent.children.findIndex((c) => c.id === child.id) >= 1) {
      return true;
    }
  }
  return false;
}
