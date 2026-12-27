import { Chess } from "chess.js";
import type { EngineLine, EngineMove, Evaluation } from "@basychess/shared";

function uciToSanList(fen: string, uciMoves: string[]): EngineMove[] {
  const out: EngineMove[] = [];
  let board: Chess;
  try {
    board = new Chess(fen);
  } catch {
    return out;
  }
  for (const uci of uciMoves.slice(0, 12)) {
    if (uci.length < 4) break;
    try {
      const moved = board.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!moved) break;
      out.push({ uci, san: moved.san });
    } catch {
      break;
    }
  }
  return out;
}

function parseInfo(line: string, fen: string, engineName: string): EngineLine | null {
  if (!line.startsWith("info ") || !line.includes(" score ") || !line.includes(" pv ")) {
    return null;
  }
  const depthM = line.match(/\bdepth\s+(\d+)/);
  const selM = line.match(/\bseldepth\s+(\d+)/);
  const mpvM = line.match(/\bmultipv\s+(\d+)/);
  const nodesM = line.match(/\bnodes\s+(\d+)/);
  const npsM = line.match(/\bnps\s+(\d+)/);
  const scoreM = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
  const pvIdx = line.indexOf(" pv ");
  if (!scoreM || pvIdx === -1) return null;

  const turn = fen.split(" ")[1] === "b" ? "b" : "w";
  const sign = turn === "w" ? 1 : -1;
  const evaluation: Evaluation = {
    type: scoreM[1] === "mate" ? "mate" : "centipawn",
    value: parseInt(scoreM[2], 10) * sign,
  };

  const uciMoves = line.slice(pvIdx + 4).trim().split(/\s+/).filter(Boolean);
  const moves = uciToSanList(fen, uciMoves);
  if (moves.length === 0) return null;

  return {
    id: mpvM ? parseInt(mpvM[1], 10) : 1,
    depth: depthM ? parseInt(depthM[1], 10) : 1,
    seldepth: selM ? parseInt(selM[1], 10) : undefined,
    nodes: nodesM ? parseInt(nodesM[1], 10) : undefined,
    nps: npsM ? parseInt(npsM[1], 10) : undefined,
    evaluation,
    moves,
    engineName,
  };
}

/** Browser-side Stockfish 17 Lite WASM WebWorker driver (zero-setup built-in engine) */
export class WasmStockfishDriver {
  private worker: Worker | null = null;
  private ready = false;
  private readyResolvers: Array<() => void> = [];
  private activeFen = "";
  private lineMap = new Map<number, EngineLine>();
  private onLines: ((lines: EngineLine[]) => void) | null = null;
  private onBestMove: ((lines: EngineLine[]) => void) | null = null;
  private readonly engineName = "Stockfish 17 Lite (Embutido)";

  private ensureWorker(): Promise<void> {
    if (this.worker && this.ready) return Promise.resolve();
    if (!this.worker) {
      this.worker = new Worker("/engines/stockfish-17-lite-single.js");
      this.worker.onmessage = (ev: MessageEvent) => {
        const text = typeof ev.data === "string" ? ev.data : String(ev.data || "");
        for (const line of text.split(/\r?\n/)) {
          if (line.trim() === "uciok") {
            this.worker?.postMessage("isready");
          } else if (line.trim() === "readyok") {
            this.ready = true;
            const list = this.readyResolvers.splice(0);
            list.forEach((fn) => fn());
          } else if (this.activeFen && line.startsWith("info ")) {
            const parsed = parseInfo(line, this.activeFen, this.engineName);
            if (parsed) {
              this.lineMap.set(parsed.id, parsed);
              const sorted = Array.from(this.lineMap.values()).sort((a, b) => a.id - b.id);
              this.onLines?.(sorted);
            }
          } else if (line.startsWith("bestmove ") && this.onBestMove) {
            const fn = this.onBestMove;
            this.onBestMove = null;
            const sorted = Array.from(this.lineMap.values()).sort((a, b) => a.id - b.id);
            fn(sorted);
          }
        }
      };
      this.worker.postMessage("uci");
    }

    return new Promise<void>((resolve) => {
      if (this.ready) return resolve();
      this.readyResolvers.push(resolve);
    });
  }

  public async startLive(
    fen: string,
    options: { multiPv: number; depth: number; hashMb: number },
    callback: (lines: EngineLine[]) => void
  ): Promise<void> {
    await this.ensureWorker();
    this.onBestMove = null;
    this.onLines = callback;
    this.activeFen = fen;
    this.lineMap.clear();

    this.worker!.postMessage("stop");
    this.worker!.postMessage(`setoption name Hash value ${Math.min(128, Math.max(16, options.hashMb))}`);
    this.worker!.postMessage(`setoption name MultiPV value ${Math.min(5, Math.max(1, options.multiPv))}`);
    this.worker!.postMessage(`position fen ${fen}`);
    this.worker!.postMessage(options.depth > 0 ? `go depth ${options.depth}` : "go infinite");
  }

  public stop(): void {
    this.onLines = null;
    this.onBestMove = null;
    if (this.worker) {
      this.worker.postMessage("stop");
    }
  }

  public async evaluateBatch(
    fens: string[],
    options: { depth: number; movetimeMs: number; mode: "depth" | "movetime"; multiPv: number },
    onProgress: (done: number, total: number) => void,
    signal?: AbortSignal
  ): Promise<EngineLine[][]> {
    await this.ensureWorker();
    this.stop();

    this.worker!.postMessage("ucinewgame");
    this.worker!.postMessage(`setoption name MultiPV value ${Math.min(5, Math.max(1, options.multiPv))}`);
    const results: EngineLine[][] = new Array(fens.length);
    let completed = 0;

    // Reverse-order traversal (last ply -> first ply) reuses Stockfish's Hash table across consecutive plies!
    for (let i = fens.length - 1; i >= 0; i--) {
      if (signal?.aborted) throw new Error("Análise cancelada.");

      const fen = fens[i];
      // Terminal check
      try {
        const c = new Chess(fen);
        if (c.isCheckmate()) {
          results[i] = [
            {
              id: 1,
              depth: 0,
              evaluation: { type: "mate", value: 0 },
              moves: [],
              engineName: this.engineName,
            },
          ];
          completed++;
          onProgress(completed, fens.length);
          continue;
        }
        if (c.isDraw() || c.isStalemate()) {
          results[i] = [
            {
              id: 1,
              depth: 0,
              evaluation: { type: "centipawn", value: 0 },
              moves: [],
              engineName: this.engineName,
            },
          ];
          completed++;
          onProgress(completed, fens.length);
          continue;
        }
      } catch {}

      this.activeFen = fen;
      this.lineMap.clear();

      const lines = await new Promise<EngineLine[]>((resolve, reject) => {
        if (signal?.aborted) return reject(new Error("Análise cancelada."));
        const onAbort = () => {
          this.stop();
          reject(new Error("Análise cancelada."));
        };
        signal?.addEventListener("abort", onAbort, { once: true });

        this.onBestMove = (res) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(res);
        };
        this.worker!.postMessage(`position fen ${fen}`);
        if (options.mode === "movetime") {
          this.worker!.postMessage(`go movetime ${Math.max(100, options.movetimeMs)}`);
        } else {
          this.worker!.postMessage(`go depth ${Math.max(6, Math.min(30, options.depth))}`);
        }
      });

      results[i] = lines;
      completed++;
      onProgress(completed, fens.length);
    }

    return results;
  }

  /** Play a single calibrated move using built-in Stockfish 17 Lite WASM (supports UCI_LimitStrength/UCI_Elo, sub-1320 humanlike MultiPV, and true uncapped Max Strength) */
  public async playSingleMove(
    fen: string,
    options: { maxStrength: boolean; elo: number; movetimeMs?: number },
    signal?: AbortSignal
  ): Promise<string> {
    await this.ensureWorker();
    this.onLines = null;
    this.activeFen = fen;
    this.lineMap.clear();

    const targetElo = Math.max(600, Math.min(3500, Math.round(options.elo || 1500)));
    const movetimeMs = Math.max(200, Math.min(4000, options.movetimeMs || 600));

    this.worker!.postMessage("stop");
    this.worker!.postMessage("setoption name Hash value 32");

    let useSubEloProb = false;
    let goCmd = `go movetime ${movetimeMs}`;

    if (options.maxStrength) {
      this.worker!.postMessage("setoption name UCI_LimitStrength value false");
      this.worker!.postMessage("setoption name Skill Level value 20");
      this.worker!.postMessage("setoption name MultiPV value 1");
      goCmd = `go movetime ${Math.max(550, movetimeMs)}`;
    } else if (targetElo >= 1320) {
      const clamped = Math.min(3190, targetElo);
      this.worker!.postMessage("setoption name UCI_LimitStrength value true");
      this.worker!.postMessage(`setoption name UCI_Elo value ${clamped}`);
      this.worker!.postMessage("setoption name MultiPV value 1");
      goCmd = `go movetime ${Math.max(250, Math.min(850, movetimeMs))}`;
    } else {
      useSubEloProb = true;
      const lvl = targetElo <= 750 ? 0 : targetElo <= 950 ? 1 : targetElo <= 1150 ? 2 : 4;
      this.worker!.postMessage("setoption name UCI_LimitStrength value false");
      this.worker!.postMessage(`setoption name Skill Level value ${lvl}`);
      this.worker!.postMessage("setoption name MultiPV value 4");
      const d = targetElo <= 750 ? 2 : targetElo <= 1000 ? 4 : 5;
      goCmd = `go depth ${d}`;
    }

    const lines = await new Promise<EngineLine[]>((resolve, reject) => {
      if (signal?.aborted) return reject(new Error("Jogada cancelada."));
      const onAbort = () => {
        this.stop();
        reject(new Error("Jogada cancelada."));
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.onBestMove = (res) => {
        signal?.removeEventListener("abort", onAbort);
        resolve(res);
      };
      this.worker!.postMessage(`position fen ${fen}`);
      this.worker!.postMessage(goCmd);
    });

    // Reset strength limiter cleanly after playing
    this.worker?.postMessage("setoption name UCI_LimitStrength value false");
    this.worker?.postMessage("setoption name Skill Level value 20");

    if (!lines.length) return "";
    if (useSubEloProb && lines.length > 1) {
      const sorted = [...lines].sort((a, b) => a.id - b.id).filter((l) => l.moves[0]?.uci);
      if (sorted.length > 1) {
        const weights =
          targetElo <= 800
            ? [0.34, 0.30, 0.22, 0.14]
            : targetElo <= 1050
            ? [0.52, 0.26, 0.14, 0.08]
            : [0.72, 0.18, 0.07, 0.03];
        const wSlice = weights.slice(0, sorted.length);
        const sum = wSlice.reduce((a, b) => a + b, 0);
        let r = Math.random() * sum;
        for (let i = 0; i < sorted.length; i++) {
          r -= wSlice[i];
          if (r <= 0) return sorted[i].moves[0].uci;
        }
      }
    }
    return lines[0]?.moves?.[0]?.uci || "";
  }

  public terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
  }
}

export const wasmEngine = new WasmStockfishDriver();
/** Dedicated lazy WASM driver for real-time move classification on new variation moves without interrupting live analysis */
export const liveMoveClassifierEngine = new WasmStockfishDriver();
/** Dedicated lazy WASM driver for dynamic Coach Tal candidate-move probing */
export const coachProbeEngine = new WasmStockfishDriver();
