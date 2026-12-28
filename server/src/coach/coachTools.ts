import { Chess, PieceSymbol, Square } from "chess.js";
import {
  AppLanguage,
  EngineLine,
  buildBoardXRay,
  simulatePvMovie,
  stringifyEvaluation,
} from "@basychess/shared";

export type StockfishProbeFn = (
  fen: string,
  multiPv?: number,
  movetimeMs?: number
) => Promise<{ available: boolean; lines: EngineLine[] }>;

export interface CoachToolExecutionTracker {
  toolsCalled: string[];
  visitedFens: string[];
  allowedSans: string[];
}

export interface CoachToolSpec {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, any>;
    required: string[];
  };
}

/**
 * 4 grounded chess tools available to the Hybrid AI Coach across Gemini, OpenAI, Claude, Groq, DeepSeek & Ollama.
 */
export const COACH_TOOL_SPECS: CoachToolSpec[] = [
  {
    name: "simular_sequencia",
    description:
      "Simulates a sequence of chess moves (SAN or UCI) on the real board using chess.js. Returns legality of every move, captures, checks, material swing, and the resulting position X-Ray. ALWAYS use this before describing any variation not already in the dossier.",
    parameters: {
      type: "object",
      properties: {
        fen: { type: "string", description: "Starting FEN of the position." },
        moves: {
          type: "array",
          items: { type: "string" },
          description: "Ordered list of up to 8 moves in standard SAN (e.g. ['Bf4', 'e5', 'Bg3']) or UCI.",
        },
      },
      required: ["fen", "moves"],
    },
  },
  {
    name: "raio_x_posicao",
    description:
      "Computes the exact geometric X-Ray of a FEN: hanging/attacked pieces, defender counts, active pins, king safety, open files, passed pawns, and immediate null-move threats.",
    parameters: {
      type: "object",
      properties: {
        fen: { type: "string", description: "FEN of the position to inspect." },
      },
      required: ["fen"],
    },
  },
  {
    name: "avaliar_posicao_stockfish",
    description:
      "Runs Stockfish on the given FEN and returns up to 3 top principal variations with evaluations and pre-simulated step-by-step descriptions.",
    parameters: {
      type: "object",
      properties: {
        fen: { type: "string", description: "FEN of the position to evaluate with Stockfish." },
        multipv: { type: "integer", description: "Number of top lines (1 to 3, default 2)." },
      },
      required: ["fen"],
    },
  },
  {
    name: "avaliar_lance_alternativo",
    description:
      "Tests a specific candidate move (e.g. a natural alternative or student question) on the board and evaluates the resulting position with Stockfish + X-Ray to reveal the exact refutation or advantage.",
    parameters: {
      type: "object",
      properties: {
        fen: { type: "string", description: "FEN BEFORE the candidate move is played." },
        move: { type: "string", description: "Candidate move in SAN (e.g. 'Bf4', 'O-O') or UCI." },
      },
      required: ["fen", "move"],
    },
  },
];

function tryMove(chess: Chess, spec: string) {
  const clean = String(spec || "").trim();
  try {
    const m = chess.move(clean);
    if (m) return m;
  } catch {}
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(clean)) {
    try {
      const m = chess.move({
        from: clean.slice(0, 2) as Square,
        to: clean.slice(2, 4) as Square,
        promotion: clean[4]?.toLowerCase() as PieceSymbol | undefined,
      });
      if (m) return m;
    } catch {}
  }
  return null;
}

export async function executeCoachTool(
  name: string,
  args: Record<string, any>,
  lang: AppLanguage,
  tracker: CoachToolExecutionTracker,
  probeStockfish?: StockfishProbeFn
): Promise<string> {
  tracker.toolsCalled.push(name);

  try {
    if (name === "simular_sequencia") {
      const fen = String(args?.fen || "").trim();
      const rawMoves = Array.isArray(args?.moves) ? args.moves.map(String).slice(0, 8) : [];
      let chess: Chess;
      try {
        chess = new Chess(fen);
      } catch {
        return JSON.stringify({ ok: false, error: "FEN inválido." });
      }

      const applied: string[] = [];
      let illegalAt: string | null = null;
      for (const mv of rawMoves) {
        const res = tryMove(chess, mv);
        if (!res) {
          illegalAt = mv;
          break;
        }
        applied.push(res.san);
        tracker.allowedSans.push(res.san);
        tracker.visitedFens.push(chess.fen());
      }

      const movie = simulatePvMovie(fen, applied, 1, lang);
      const endXray = buildBoardXRay(chess.fen(), lang);
      tracker.visitedFens.push(...movie.visitedFens);
      tracker.allowedSans.push(...movie.legalSans);

      return JSON.stringify({
        ok: illegalAt === null,
        appliedMoves: applied,
        illegalMove: illegalAt,
        steps: movie.steps,
        endFen: chess.fen(),
        endXRay: endXray.xray,
        immediateThreats: endXray.immediateThreats,
      });
    }

    if (name === "raio_x_posicao") {
      const fen = String(args?.fen || "").trim();
      let chess: Chess;
      try {
        chess = new Chess(fen);
      } catch {
        return JSON.stringify({ ok: false, error: "FEN inválido." });
      }
      tracker.visitedFens.push(fen);
      const { xray, immediateThreats } = buildBoardXRay(fen, lang);
      const legalMoves = chess.moves().slice(0, 40);
      tracker.allowedSans.push(...legalMoves);
      return JSON.stringify({
        ok: true,
        fen,
        turn: chess.turn() === "w" ? "White" : "Black",
        inCheck: chess.inCheck(),
        xray,
        immediateThreats,
        legalMovesSample: legalMoves.slice(0, 20),
      });
    }

    if (name === "avaliar_posicao_stockfish") {
      const fen = String(args?.fen || "").trim();
      const multipv = Math.max(1, Math.min(3, Number(args?.multipv) || 2));
      let chess: Chess;
      try {
        chess = new Chess(fen);
      } catch {
        return JSON.stringify({ ok: false, error: "FEN inválido." });
      }
      tracker.visitedFens.push(fen);
      const { xray, immediateThreats } = buildBoardXRay(fen, lang);

      if (!probeStockfish) {
        return JSON.stringify({
          ok: true,
          engineAvailable: false,
          note: "Native Stockfish probe unavailable; use board X-Ray facts only.",
          xray,
          immediateThreats,
        });
      }

      const probe = await probeStockfish(fen, multipv, 380);
      if (!probe.available || probe.lines.length === 0) {
        return JSON.stringify({
          ok: true,
          engineAvailable: false,
          xray,
          immediateThreats,
        });
      }

      const formattedLines = probe.lines.slice(0, multipv).map((l) => {
        const sans = l.moves.slice(0, 5).map((m) => m.san);
        const movie = simulatePvMovie(fen, sans, 1, lang);
        tracker.visitedFens.push(...movie.visitedFens);
        tracker.allowedSans.push(...movie.legalSans);
        return {
          rank: l.id,
          eval: stringifyEvaluation(l.evaluation),
          depth: l.depth,
          moves: sans.join(" "),
          movie: movie.steps,
        };
      });

      return JSON.stringify({
        ok: true,
        engineAvailable: true,
        lines: formattedLines,
        xray,
        immediateThreats,
      });
    }

    if (name === "avaliar_lance_alternativo") {
      const fen = String(args?.fen || "").trim();
      const moveSpec = String(args?.move || "").trim();
      let chess: Chess;
      try {
        chess = new Chess(fen);
      } catch {
        return JSON.stringify({ ok: false, error: "FEN inválido." });
      }
      const moved = tryMove(chess, moveSpec);
      if (!moved) {
        return JSON.stringify({
          ok: false,
          error: `O lance "${moveSpec}" é ILEGAL nesta posição.`,
          legalMovesSample: chess.moves().slice(0, 20),
        });
      }

      const afterFen = chess.fen();
      tracker.visitedFens.push(fen, afterFen);
      tracker.allowedSans.push(moved.san);
      const { xray, immediateThreats } = buildBoardXRay(afterFen, lang);

      let engineReply: any = null;
      if (probeStockfish) {
        const probe = await probeStockfish(afterFen, 2, 380);
        if (probe.available && probe.lines.length > 0) {
          const top = probe.lines[0];
          const sans = top.moves.slice(0, 5).map((m) => m.san);
          const movie = simulatePvMovie(afterFen, sans, 2, lang);
          tracker.visitedFens.push(...movie.visitedFens);
          tracker.allowedSans.push(...movie.legalSans);
          engineReply = {
            evalAfterMove: stringifyEvaluation(top.evaluation),
            depth: top.depth,
            bestOpponentReply: sans.join(" "),
            replyMovie: movie.steps,
          };
        }
      }

      return JSON.stringify({
        ok: true,
        testedMove: moved.san,
        from: moved.from,
        to: moved.to,
        captured: moved.captured || null,
        afterFen,
        inCheckAfter: chess.inCheck(),
        isCheckmateAfter: chess.isCheckmate(),
        engineReply,
        afterXRay: xray,
        immediateThreats,
      });
    }

    return JSON.stringify({ ok: false, error: `Ferramenta desconhecida: ${name}` });
  } catch (err: any) {
    return JSON.stringify({ ok: false, error: err?.message || "Erro ao executar ferramenta." });
  }
}
