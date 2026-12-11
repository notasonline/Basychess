import type {
  MoveNode,
  PieceColor,
  RepertoirePositionProgress,
} from "../types/index.js";
import { STARTING_FEN } from "../constants/index.js";
import {
  cloneMoveTree,
  createEmptyHeaders,
  createNodeId,
  createRootNode,
  normalizeFenKey,
  parsePgnGame,
  serializePgnGame,
  splitPgnGames,
} from "../pgn/index.js";

export interface TrainingPositionItem {
  fenKey: string;
  fen: string;
  nodeId: string;
  ply: number;
  moveNumber: number;
  pathNodeIds: string[];
  pathSans: string[];
  expectedMoves: Array<{
    san: string;
    uci: string;
    from: string;
    to: string;
    comment: string;
    childId: string;
  }>;
  parentComment: string;
}

function mergeChildSubtree(targetParent: MoveNode, sourceNode: MoveNode): void {
  for (const srcChild of sourceNode.children) {
    let dstChild = targetParent.children.find(
      (c) =>
        (srcChild.uci && c.uci === srcChild.uci) ||
        (srcChild.san && c.san === srcChild.san)
    );
    if (!dstChild) {
      dstChild = cloneMoveTree(srcChild);
      dstChild.parentId = targetParent.id;
      dstChild.ply = targetParent.ply + 1;
      targetParent.children.push(dstChild);
    } else {
      if (srcChild.comment && !dstChild.comment) {
        dstChild.comment = srcChild.comment;
      } else if (
        srcChild.comment &&
        dstChild.comment &&
        !dstChild.comment.includes(srcChild.comment)
      ) {
        dstChild.comment = `${dstChild.comment} | ${srcChild.comment}`;
      }
      if (srcChild.nags?.length) {
        for (const nag of srcChild.nags) {
          if (!dstChild.nags.includes(nag)) dstChild.nags.push(nag);
        }
      }
      if (srcChild.arrows?.length) {
        for (const arr of srcChild.arrows) {
          if (!dstChild.arrows.some((a) => a.from === arr.from && a.to === arr.to)) {
            dstChild.arrows.push(arr);
          }
        }
      }
      mergeChildSubtree(dstChild, srcChild);
    }
  }
}

/** Merge 1 or more PGN strings (each possibly containing multiple games & variations) into ONE deduplicated opening tree */
export function mergePgnTextsIntoTree(
  pgnTexts: string[],
  baseRoot?: MoveNode
): { root: MoveNode; gamesMerged: number } {
  let root: MoveNode = baseRoot ? cloneMoveTree(baseRoot) : createRootNode(STARTING_FEN);
  let hasRootContent = Boolean(baseRoot && baseRoot.children.length > 0);
  let gamesMerged = 0;

  for (const rawText of pgnTexts) {
    const trimmed = (rawText || "").trim();
    if (!trimmed) continue;
    const chunks = splitPgnGames(trimmed);
    const list = chunks.length > 0 ? chunks : [trimmed];
    for (const chunk of list) {
      try {
        const parsed = parsePgnGame(chunk);
        if (!parsed.root.children.length) continue;
        if (!hasRootContent) {
          root = parsed.root;
          hasRootContent = true;
        } else if (normalizeFenKey(parsed.root.fen) === normalizeFenKey(root.fen)) {
          mergeChildSubtree(root, parsed.root);
        } else {
          // If a custom starting FEN differs and root is empty, replace; otherwise skip mismatched custom FEN
          continue;
        }
        gamesMerged++;
      } catch {
        // Ignore unparseable chunk
      }
    }
  }

  // Re-assign unique node IDs cleanly if needed to guarantee zero collisions
  const seenIds = new Set<string>();
  const fixIds = (node: MoveNode, parentId: string | null, ply: number) => {
    if (!node.id || seenIds.has(node.id)) {
      node.id = createNodeId();
    }
    seenIds.add(node.id);
    node.parentId = parentId;
    node.ply = ply;
    for (const ch of node.children) fixIds(ch, node.id, ply + 1);
  };
  fixIds(root, null, 0);

  return { root, gamesMerged };
}

export function serializeRepertoireTreeToPgn(name: string, color: PieceColor, root: MoveNode): string {
  const headers = createEmptyHeaders();
  headers.Event = name || "Repertório de Abertura";
  headers.White = color === "w" ? "Você (Repertório)" : "Oponente";
  headers.Black = color === "b" ? "Você (Repertório)" : "Oponente";
  headers.Result = "*";
  if (normalizeFenKey(root.fen) !== normalizeFenKey(STARTING_FEN)) {
    headers.SetUp = "1";
    headers.FEN = root.fen;
  }
  return serializePgnGame(headers, root);
}

/** Count distinct root-to-leaf lines in a move tree */
export function countTreeLines(root: MoveNode): number {
  if (!root.children.length) return 0;
  let leaves = 0;
  const walk = (n: MoveNode) => {
    if (!n.children.length) {
      leaves++;
      return;
    }
    for (const c of n.children) walk(c);
  };
  walk(root);
  return leaves;
}

/** Extract all user decision points in an opening tree (optionally capped by maxFullMoves, e.g. 6, 10, 15) */
export function extractTrainingPositions(
  root: MoveNode,
  userColor: PieceColor,
  maxFullMoves = 0
): TrainingPositionItem[] {
  const maxPly = maxFullMoves > 0 ? maxFullMoves * 2 : 9999;
  const items: TrainingPositionItem[] = [];
  const seenFenKeys = new Set<string>();

  const walk = (node: MoveNode, pathIds: string[], pathSans: string[]) => {
    if (!node.children.length || node.ply >= maxPly) return;
    const turn: PieceColor = node.fen.trim().split(/\s+/)[1] === "b" ? "b" : "w";

    if (turn === userColor) {
      const fenKey = normalizeFenKey(node.fen);
      if (!seenFenKeys.has(fenKey)) {
        seenFenKeys.add(fenKey);
        items.push({
          fenKey,
          fen: node.fen,
          nodeId: node.id,
          ply: node.ply,
          moveNumber: Math.floor(node.ply / 2) + 1,
          pathNodeIds: pathIds,
          pathSans,
          expectedMoves: node.children
            .filter((ch) => Boolean(ch.san && ch.from && ch.to))
            .map((ch) => ({
              san: ch.san || "",
              uci: ch.uci || "",
              from: ch.from || "",
              to: ch.to || "",
              comment: ch.comment || "",
              childId: ch.id,
            })),
          parentComment: node.comment || "",
        });
      }
    }

    for (const ch of node.children) {
      walk(ch, [...pathIds, ch.id], [...pathSans, ch.san || ""]);
    }
  };

  walk(root, [root.id], []);
  return items;
}

/** LotusChess / SM-2 inspired Spaced Repetition update for a single opening position */
export function updatePositionSrs(
  prev: RepertoirePositionProgress | undefined,
  fenKey: string,
  outcome: "correct" | "hint" | "wrong",
  nowMs = Date.now()
): RepertoirePositionProgress {
  const base: RepertoirePositionProgress = prev
    ? { ...prev }
    : {
        fenKey,
        status: "new",
        streak: 0,
        attempts: 0,
        mistakes: 0,
        intervalHours: 0,
        ease: 2.3,
      };

  const nowIso = new Date(nowMs).toISOString();
  base.attempts += 1;
  base.lastPracticedAt = nowIso;

  if (outcome === "wrong") {
    base.mistakes += 1;
    base.streak = 0;
    base.status = "learning";
    base.intervalHours = 0;
    base.ease = Math.max(1.4, Number((base.ease - 0.2).toFixed(2)));
    base.dueAt = nowIso; // Due immediately for reinforcement!
    return base;
  }

  if (outcome === "hint") {
    base.streak = Math.min(1, base.streak);
    base.status = "learning";
    base.intervalHours = 4;
    base.dueAt = new Date(nowMs + 4 * 3600 * 1000).toISOString();
    return base;
  }

  // outcome === "correct"
  base.streak += 1;
  if (base.streak === 1) {
    base.intervalHours = 8;
  } else if (base.streak === 2) {
    base.intervalHours = 24;
  } else if (base.streak === 3) {
    base.intervalHours = 72;
  } else {
    base.intervalHours = Math.min(24 * 45, Math.round(Math.max(24, base.intervalHours) * base.ease));
  }
  base.ease = Math.min(2.8, Number((base.ease + 0.08).toFixed(2)));
  base.status = base.streak >= 3 ? "mastered" : "learning";
  base.dueAt = new Date(nowMs + base.intervalHours * 3600 * 1000).toISOString();
  return base;
}

export function computeRepertoireStats(
  positions: TrainingPositionItem[],
  progressMap: Record<string, RepertoirePositionProgress>,
  nowMs = Date.now()
) {
  let newCount = 0;
  let learningCount = 0;
  let masteredCount = 0;
  let dueCount = 0;
  let weakCount = 0;

  for (const pos of positions) {
    const p = progressMap[pos.fenKey];
    if (!p || p.status === "new") {
      newCount++;
      dueCount++;
    } else {
      if (p.status === "mastered") masteredCount++;
      else learningCount++;

      const dueMs = p.dueAt ? Date.parse(p.dueAt) : 0;
      if (!dueMs || dueMs <= nowMs) dueCount++;
      if (p.mistakes > 0 && p.streak < 2) weakCount++;
    }
  }

  const total = positions.length;
  const masteryPct = total > 0 ? Math.round((masteredCount / total) * 100) : 0;
  return {
    total,
    newCount,
    learningCount,
    masteredCount,
    dueCount,
    weakCount,
    masteryPct,
  };
}
