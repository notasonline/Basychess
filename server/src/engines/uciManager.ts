import fs from "node:fs";
import path from "node:path";
import { ChildProcessWithoutNullStreams, spawn, execFile } from "node:child_process";
import AdmZip from "adm-zip";
import { Chess } from "chess.js";
import {
  ENGINE_CATALOG,
  EngineCatalogItem,
  EngineInfo,
  EngineLine,
  EngineMove,
  Evaluation,
} from "@basychess/shared";

const BUILTIN_ENGINE: EngineInfo = {
  id: "builtin-stockfish-wasm",
  name: "Stockfish 17 Lite (Embutido)",
  author: "Stockfish Team",
  type: "builtin-wasm",
  version: "17-lite",
  installed: true,
  options: { threads: 1, hash: 64, multiPv: 3 },
};

export interface UciAnalyzeOptions {
  threads?: number;
  hash?: number;
  multiPv?: number;
  depth?: number;
  movetimeMs?: number;
}

export function uciPvToSan(fen: string, uciMoves: string[]): EngineMove[] {
  const out: EngineMove[] = [];
  let board: Chess;
  try {
    board = new Chess(fen);
  } catch {
    return out;
  }

  for (const uci of uciMoves.slice(0, 12)) {
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const moved = board.move({ from, to, promotion });
      if (!moved) break;
      out.push({ uci, san: moved.san });
    } catch {
      break;
    }
  }
  return out;
}

export function parseUciInfoLine(
  line: string,
  fen: string,
  engineName: string
): EngineLine | null {
  if (!line.startsWith("info ") || !line.includes(" score ") || !line.includes(" pv ")) {
    return null;
  }

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const seldepthMatch = line.match(/\bseldepth\s+(\d+)/);
  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const nodesMatch = line.match(/\bnodes\s+(\d+)/);
  const npsMatch = line.match(/\bnps\s+(\d+)/);
  const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
  const pvIndex = line.indexOf(" pv ");

  if (!scoreMatch || pvIndex === -1) return null;

  const turn = fen.split(" ")[1] === "b" ? "b" : "w";
  const sign = turn === "w" ? 1 : -1;
  const rawVal = parseInt(scoreMatch[2], 10);

  const evaluation: Evaluation = {
    type: scoreMatch[1] === "mate" ? "mate" : "centipawn",
    value: rawVal * sign,
  };

  const uciMoves = line.slice(pvIndex + 4).trim().split(/\s+/).filter(Boolean);
  const moves = uciPvToSan(fen, uciMoves);
  if (moves.length === 0) return null;

  return {
    id: multipvMatch ? parseInt(multipvMatch[1], 10) : 1,
    depth: depthMatch ? parseInt(depthMatch[1], 10) : 1,
    seldepth: seldepthMatch ? parseInt(seldepthMatch[1], 10) : undefined,
    nodes: nodesMatch ? parseInt(nodesMatch[1], 10) : undefined,
    nps: npsMatch ? parseInt(npsMatch[1], 10) : undefined,
    evaluation,
    moves,
    engineName,
  };
}

export class UciEngineManager {
  public readonly enginesDir: string;
  private readonly registryPath: string;
  private engines: EngineInfo[] = [];

  // Active live-analysis process
  private activeProc: ChildProcessWithoutNullStreams | null = null;
  private activeEngineId: string | null = null;
  private activeFen: string | null = null;
  private activeReady = false;
  private activeThreads = 0;
  private activeHash = 0;
  private activeMultiPv = 0;
  private pendingSearch: {
    fen: string;
    threads: number;
    hash: number;
    multiPv: number;
    depth: number;
  } | null = null;
  private activeLines: Map<number, EngineLine> = new Map();
  private lineCallback: ((lines: EngineLine[]) => void) | null = null;
  private activeBatches = new Map<string, { canceled: boolean; proc: ChildProcessWithoutNullStreams | null; reject?: (e: Error) => void }>();

  constructor(dataDir: string) {
    this.enginesDir = path.join(dataDir, "engines");
    fs.mkdirSync(this.enginesDir, { recursive: true });
    this.registryPath = path.join(this.enginesDir, "engines.json");
    this.loadRegistry();
  }

  private loadRegistry(): void {
    try {
      if (fs.existsSync(this.registryPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.registryPath, "utf8")) as EngineInfo[];
        this.engines = parsed.filter((e) => e.type === "native-uci" && e.path && fs.existsSync(e.path));
      }
    } catch {
      this.engines = [];
    }
  }

  private saveRegistry(): void {
    fs.writeFileSync(this.registryPath, JSON.stringify(this.engines, null, 2), "utf8");
  }

  public listEngines(): EngineInfo[] {
    this.engines = this.engines.filter((e) => e.path && fs.existsSync(e.path));
    return [BUILTIN_ENGINE, ...this.engines];
  }

  public getEngine(id: string): EngineInfo | undefined {
    return this.listEngines().find((e) => e.id === id);
  }

  public removeEngine(id: string): boolean {
    if (id === BUILTIN_ENGINE.id) return false;
    if (this.activeEngineId === id) this.stopAnalysis();
    const before = this.engines.length;
    this.engines = this.engines.filter((e) => e.id !== id);
    this.saveRegistry();
    return this.engines.length < before;
  }

  /** Probe a local UCI executable to read its name & author */
  public async probeUciEngine(exePath: string): Promise<{ name: string; author: string }> {
    return new Promise((resolve, reject) => {
      if (!fs.existsSync(exePath)) {
        return reject(new Error(`Arquivo não encontrado: ${exePath}`));
      }
      let name = path.basename(exePath, path.extname(exePath));
      let author = "Desconhecido";
      let done = false;

      const proc = spawn(exePath, [], {
        cwd: path.dirname(exePath),
        windowsHide: true,
      });
      proc.stdin.on("error", () => {});

      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          try { proc.kill(); } catch {}
          resolve({ name, author });
        }
      }, 4500);

      proc.on("error", (err) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(new Error(`Falha ao iniciar engine UCI: ${err.message}`));
        }
      });

      let buf = "";
      proc.stdout.on("data", (chunk: Buffer) => {
        buf += chunk.toString("utf8");
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() || "";
        for (const l of lines) {
          if (l.startsWith("id name ")) name = l.slice(8).trim();
          if (l.startsWith("id author ")) author = l.slice(10).trim();
          if (l.trim() === "uciok") {
            if (!done) {
              done = true;
              clearTimeout(timer);
              try {
                proc.stdin.write("quit\n");
                proc.kill();
              } catch {}
              resolve({ name, author });
            }
          }
        }
      });

      try {
        proc.stdin.write("uci\n");
      } catch (e: any) {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(e);
        }
      }
    });
  }

  public async registerLocalEngine(
    exePath: string,
    catalogId?: string,
    version?: string
  ): Promise<EngineInfo> {
    const resolved = path.resolve(exePath);
    const existing = this.engines.find((e) => e.path && path.resolve(e.path) === resolved);
    if (existing) return existing;

    const probed = await this.probeUciEngine(resolved);
    const info: EngineInfo = {
      id: `uci-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: probed.name,
      author: probed.author,
      type: "native-uci",
      path: resolved,
      version,
      installed: true,
      catalogId,
      options: { threads: 2, hash: 128, multiPv: 3 },
    };
    this.engines.push(info);
    this.saveRegistry();
    return info;
  }

  /** Native OpenFileDialog (PowerShell on Windows, zenity on Linux) */
  public async openNativeFileDialog(
    title: string,
    filter: string
  ): Promise<string | null> {
    if (process.platform !== "win32") {
      return new Promise((resolve) => {
        execFile("zenity", ["--file-selection", `--title=${title}`], (err, stdout) => {
          if (err) return resolve(null);
          const selected = stdout.trim();
          resolve(selected || null);
        });
      });
    }
    return new Promise((resolve) => {
      const safeTitle = title.replace(/'/g, "''");
      const safeFilter = filter.replace(/'/g, "''");
      const ps = `
        Add-Type -AssemblyName System.Windows.Forms
        $f = New-Object System.Windows.Forms.OpenFileDialog
        $f.Title = '${safeTitle}'
        $f.Filter = '${safeFilter}'
        $f.RestoreDirectory = $true
        $owner = New-Object System.Windows.Forms.Form
        $owner.TopMost = $true
        if ($f.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
          Write-Output $f.FileName
        }
      `;
      execFile(
        "powershell.exe",
        ["-NoProfile", "-STA", "-Command", ps],
        { windowsHide: true },
        (err, stdout) => {
          if (err) return resolve(null);
          const selected = stdout.trim();
          resolve(selected || null);
        }
      );
    });
  }

  /** Download an official chess engine directly from GitHub Releases */
  public async downloadCatalogEngine(
    catalogId: string,
    onProgress?: (status: { stage: string; percent: number; message: string }) => void
  ): Promise<EngineInfo> {
    const item = ENGINE_CATALOG.find((c) => c.id === catalogId);
    if (!item) throw new Error(`Engine não encontrada no catálogo: ${catalogId}`);

    onProgress?.({ stage: "fetch-release", percent: 5, message: `Consultando GitHub Releases de ${item.name}...` });

    const releaseRes = await fetch(`https://api.github.com/repos/${item.repo}/releases/latest`, {
      headers: { "User-Agent": "Basychess/1.0", Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(20000),
    });

    if (!releaseRes.ok) {
      throw new Error(`Falha ao consultar releases do GitHub (${releaseRes.status})`);
    }
    const release = (await releaseRes.json()) as {
      tag_name: string;
      assets: Array<{ name: string; browser_download_url: string; size: number }>;
    };

    const chosenAsset = this.pickBestWindowsAsset(item, release.assets || []);
    if (!chosenAsset) {
      throw new Error(
        `Nenhum binário Windows compatível encontrado na release ${release.tag_name} de ${item.name}.`
      );
    }

    onProgress?.({
      stage: "downloading",
      percent: 12,
      message: `Baixando ${chosenAsset.name} (${(chosenAsset.size / 1048576).toFixed(1)} MB)...`,
    });

    const targetDir = path.join(this.enginesDir, `${item.id}-${release.tag_name.replace(/[^a-zA-Z0-9._-]/g, "_")}`);
    fs.mkdirSync(targetDir, { recursive: true });
    const downloadPath = path.join(targetDir, chosenAsset.name);

    const dlRes = await fetch(chosenAsset.browser_download_url, {
      headers: { "User-Agent": "Basychess/1.0" },
      redirect: "follow",
    });
    if (!dlRes.ok || !dlRes.body) {
      throw new Error(`Erro ao baixar arquivo (${dlRes.status})`);
    }

    const totalBytes = Number(dlRes.headers.get("content-length") || chosenAsset.size || 0);
    const reader = dlRes.body.getReader();
    const fileStream = fs.createWriteStream(downloadPath);
    let received = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          fileStream.write(Buffer.from(value));
          received += value.byteLength;
          const pct = totalBytes > 0 ? Math.min(82, 12 + Math.round((received / totalBytes) * 70)) : 50;
          onProgress?.({
            stage: "downloading",
            percent: pct,
            message: `Baixando ${chosenAsset.name} (${(received / 1048576).toFixed(1)} MB)...`,
          });
        }
      }
    } finally {
      fileStream.end();
      await new Promise<void>((r) => fileStream.on("finish", () => r()));
    }

    let exePath = downloadPath;

    if (chosenAsset.name.toLowerCase().endsWith(".zip")) {
      onProgress?.({ stage: "extracting", percent: 86, message: "Extraindo binário da engine..." });
      const zip = new AdmZip(downloadPath);
      zip.extractAllTo(targetDir, true);
      const foundExe = this.findExecutableInDir(targetDir);
      if (!foundExe) {
        throw new Error("Arquivo .zip extraído, mas nenhum executável da engine foi encontrado.");
      }
      exePath = foundExe;
      try { fs.unlinkSync(downloadPath); } catch {}
    } else if (process.platform !== "win32" && (chosenAsset.name.toLowerCase().endsWith(".tar") || chosenAsset.name.toLowerCase().endsWith(".tar.gz") || chosenAsset.name.toLowerCase().endsWith(".tgz"))) {
      onProgress?.({ stage: "extracting", percent: 86, message: "Extraindo binário Linux da engine..." });
      await new Promise<void>((resolve, reject) => {
        execFile("tar", ["-xf", downloadPath, "-C", targetDir], (err) => (err ? reject(err) : resolve()));
      });
      const foundExe = this.findExecutableInDir(targetDir);
      if (!foundExe) {
        throw new Error("Arquivo .tar extraído, mas nenhum binário executável foi encontrado.");
      }
      exePath = foundExe;
      try { fs.unlinkSync(downloadPath); } catch {}
    }

    if (process.platform !== "win32") {
      try { fs.chmodSync(exePath, 0o755); } catch {}
    }

    onProgress?.({ stage: "verifying", percent: 94, message: "Verificando protocolo UCI..." });
    const registered = await this.registerLocalEngine(exePath, item.id, release.tag_name);
    onProgress?.({ stage: "done", percent: 100, message: `${registered.name} pronta para uso!` });
    return registered;
  }

  private pickBestWindowsAsset(
    item: EngineCatalogItem,
    assets: Array<{ name: string; browser_download_url: string; size: number }>
  ) {
    if (process.platform !== "win32") {
      const linuxCandidates = assets.filter((a) => {
        const n = a.name.toLowerCase();
        if (n.includes("windows") || n.includes("win64") || n.includes("macos") || n.includes("darwin") || n.includes("android") || n.includes("arm") || n.endsWith(".exe")) {
          return false;
        }
        return n.includes("linux") || n.includes("ubuntu") || n.endsWith(".tar") || n.endsWith(".tar.gz") || n.endsWith(".zip");
      });
      const avx = linuxCandidates.find((a) => a.name.toLowerCase().includes("avx2"));
      const x64 = linuxCandidates.find((a) => a.name.toLowerCase().includes("x86-64") || a.name.toLowerCase().includes("x64"));
      return avx || x64 || linuxCandidates[0] || null;
    }

    const winCandidates = assets.filter((a) => {
      const n = a.name.toLowerCase();
      if (n.includes("linux") || n.includes("macos") || n.includes("darwin") || n.includes("android") || n.includes("ubuntu") || n.includes("arm") || n.includes("tar.gz")) {
        return false;
      }
      return n.endsWith(".exe") || n.endsWith(".zip");
    });

    for (const kw of item.assetKeywords) {
      const match = winCandidates.find((a) => a.name.toLowerCase().includes(kw.toLowerCase()));
      if (match) return match;
    }
    return winCandidates[0] || null;
  }

  private findExecutableInDir(dir: string): string | null {
    const found: string[] = [];
    const isWin = process.platform === "win32";
    const walk = (d: string) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (isWin) {
          if (entry.name.toLowerCase().endsWith(".exe")) found.push(full);
        } else {
          const lower = entry.name.toLowerCase();
          if (!lower.endsWith(".txt") && !lower.endsWith(".md") && !lower.endsWith(".nnue") && !lower.endsWith(".zip") && !lower.endsWith(".tar") && !lower.endsWith(".gz") && !lower.endsWith(".json")) {
            const st = fs.statSync(full);
            if (st.size > 100_000) found.push(full);
          }
        }
      }
    };
    walk(dir);
    if (found.length === 0) return null;
    found.sort((a, b) => {
      const aAvx = a.toLowerCase().includes("avx2") ? 1 : 0;
      const bAvx = b.toLowerCase().includes("avx2") ? 1 : 0;
      if (aAvx !== bAvx) return bAvx - aAvx;
      return fs.statSync(b).size - fs.statSync(a).size;
    });
    return found[0];
  }

  // === Real-time Continuous UCI Analysis ===

  private dispatchLiveSearch(proc: ChildProcessWithoutNullStreams): void {
    const req = this.pendingSearch;
    if (!req || this.activeProc !== proc || proc.killed || !proc.stdin.writable || proc.stdin.destroyed) {
      return;
    }
    this.pendingSearch = null;
    this.activeFen = req.fen;
    this.activeLines.clear();

    const stdin = proc.stdin;
    try {
      stdin.write("stop\n");
      if (this.activeThreads !== req.threads) {
        stdin.write(`setoption name Threads value ${req.threads}\n`);
        this.activeThreads = req.threads;
      }
      if (this.activeHash !== req.hash) {
        stdin.write(`setoption name Hash value ${req.hash}\n`);
        this.activeHash = req.hash;
      }
      if (this.activeMultiPv !== req.multiPv) {
        stdin.write(`setoption name MultiPV value ${req.multiPv}\n`);
        this.activeMultiPv = req.multiPv;
      }
      stdin.write(`position fen ${req.fen}\n`);
      if (req.depth > 0) {
        stdin.write(`go depth ${req.depth}\n`);
      } else {
        stdin.write("go infinite\n");
      }
    } catch {}
  }

  public startLiveAnalysis(
    engineId: string,
    fen: string,
    options: UciAnalyzeOptions,
    onUpdate: (lines: EngineLine[]) => void
  ): void {
    const engine = this.getEngine(engineId);
    if (!engine || engine.type !== "native-uci" || !engine.path) {
      throw new Error("Engine nativa UCI não selecionada ou inválida.");
    }

    const threads = Math.max(1, Math.min(32, options.threads || 2));
    const hash = Math.max(16, Math.min(4096, options.hash || 128));
    const multiPv = Math.max(1, Math.min(5, options.multiPv || 3));
    const depth = options.depth && options.depth > 0 ? options.depth : 0;

    const needsRestart =
      !this.activeProc ||
      this.activeEngineId !== engineId ||
      this.activeProc.killed ||
      this.activeProc.exitCode !== null;

    if (needsRestart) {
      // Stop any previous engine FIRST so stopAnalysis() never wipes our new activeFen/pendingSearch!
      this.stopAnalysis(false);
      this.lineCallback = onUpdate;
      this.activeFen = fen;
      this.activeLines.clear();
      this.activeReady = false;
      this.activeThreads = 0;
      this.activeHash = 0;
      this.activeMultiPv = 0;
      this.pendingSearch = { fen, threads, hash, multiPv, depth };

      const proc = spawn(engine.path, [], {
        cwd: path.dirname(engine.path),
        windowsHide: true,
      });
      proc.stdin.on("error", () => {});
      proc.on("error", () => {
        if (this.activeProc === proc) {
          this.activeProc = null;
          this.activeEngineId = null;
          this.activeReady = false;
        }
      });
      this.activeProc = proc;
      this.activeEngineId = engineId;

      let buf = "";
      proc.stdout.on("data", (chunk: Buffer) => {
        if (this.activeProc !== proc) return;
        buf += chunk.toString("utf8");
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() || "";
        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (trimmed === "uciok") {
            // Apply initial options right after uciok, then wait for readyok (NNUE load complete)
            const req = this.pendingSearch;
            const initThreads = req?.threads ?? threads;
            const initHash = req?.hash ?? hash;
            const initMultiPv = req?.multiPv ?? multiPv;
            try {
              if (proc.stdin.writable && !proc.stdin.destroyed) {
                proc.stdin.write(`setoption name Threads value ${initThreads}\n`);
                proc.stdin.write(`setoption name Hash value ${initHash}\n`);
                proc.stdin.write(`setoption name MultiPV value ${initMultiPv}\n`);
                this.activeThreads = initThreads;
                this.activeHash = initHash;
                this.activeMultiPv = initMultiPv;
                proc.stdin.write("isready\n");
              }
            } catch {}
            continue;
          }
          if (trimmed === "readyok") {
            this.activeReady = true;
            if (this.pendingSearch) {
              this.dispatchLiveSearch(proc);
            }
            continue;
          }
          if (!this.activeFen) continue;
          const parsed = parseUciInfoLine(rawLine, this.activeFen, engine.name);
          if (parsed) {
            this.activeLines.set(parsed.id, parsed);
            const sorted = Array.from(this.activeLines.values()).sort((a, b) => a.id - b.id);
            this.lineCallback?.(sorted);
          }
        }
      });

      proc.on("exit", () => {
        if (this.activeProc === proc) {
          this.activeProc = null;
          this.activeEngineId = null;
          this.activeReady = false;
        }
      });

      try {
        proc.stdin.write("uci\n");
      } catch {}
      return;
    }

    // Engine already running: update callback & either dispatch immediately or queue until readyok
    this.lineCallback = onUpdate;
    this.pendingSearch = { fen, threads, hash, multiPv, depth };
    if (this.activeReady && this.activeProc) {
      this.dispatchLiveSearch(this.activeProc);
    } else {
      this.activeFen = fen;
      this.activeLines.clear();
    }
  }

  public stopAnalysis(clearCallback = true): void {
    if (clearCallback) this.lineCallback = null;
    this.activeFen = null;
    this.activeReady = false;
    this.activeThreads = 0;
    this.activeHash = 0;
    this.activeMultiPv = 0;
    this.pendingSearch = null;
    this.activeLines.clear();
    const proc = this.activeProc;
    this.activeProc = null;
    this.activeEngineId = null;
    if (proc) {
      try {
        proc.stdin.on("error", () => {});
        if (proc.stdin.writable && !proc.stdin.destroyed) {
          proc.stdin.write("stop\n");
          proc.stdin.write("quit\n");
          proc.stdin.end();
        }
      } catch {}
      setTimeout(() => {
        try {
          if (!proc.killed && proc.exitCode === null) proc.kill();
        } catch {}
      }, 150);
    }
  }

  public cancelBatchReport(requestId?: string): void {
    const targets = requestId
      ? (this.activeBatches.has(requestId) ? [[requestId, this.activeBatches.get(requestId)!] as const] : [])
      : Array.from(this.activeBatches.entries());
    for (const [id, b] of targets) {
      b.canceled = true;
      if (b.proc) {
        const proc = b.proc;
        try {
          proc.stdin.on("error", () => {});
          if (proc.stdin.writable && !proc.stdin.destroyed) {
            proc.stdin.write("stop\n");
            proc.stdin.write("quit\n");
            proc.stdin.end();
          }
        } catch {}
        setTimeout(() => {
          try {
            if (!proc.killed && proc.exitCode === null) proc.kill();
          } catch {}
        }, 120);
      }
      b.reject?.(new Error("Análise cancelada."));
      this.activeBatches.delete(id);
    }
  }

  /** Batch-analyze an array of FENs in REVERSE order (reusing hash table like En Croissant!) */
  public async analyzePositionsBatch(
    engineId: string,
    fens: string[],
    options: UciAnalyzeOptions,
    onProgress?: (index: number, total: number, lines: EngineLine[]) => void,
    requestId?: string
  ): Promise<EngineLine[][]> {
    const engine = this.getEngine(engineId);
    if (!engine || engine.type !== "native-uci" || !engine.path) {
      throw new Error("Engine nativa UCI não encontrada.");
    }

    const proc = spawn(engine.path, [], {
      cwd: path.dirname(engine.path),
      windowsHide: true,
    });
    proc.stdin.on("error", () => {});
    proc.on("error", () => {});

    const batchKey = requestId || `batch_${Date.now()}`;
    const batchState: { canceled: boolean; proc: ChildProcessWithoutNullStreams | null; reject?: (e: Error) => void } = {
      canceled: false,
      proc,
    };
    this.activeBatches.set(batchKey, batchState);

    const threads = Math.max(1, Math.min(16, options.threads || 2));
    const hash = Math.max(16, Math.min(2048, options.hash || 128));
    const multiPv = Math.max(1, Math.min(5, options.multiPv || 2));
    const depth = options.depth || 14;
    const movetimeMs = options.movetimeMs || 0;

    let buf = "";
    let currentFen = "";
    let currentMap = new Map<number, EngineLine>();
    let resolveStep: ((lines: EngineLine[]) => void) | null = null;
    let resolveReady: (() => void) | null = null;

    proc.stdout.on("data", (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || "";
      for (const l of lines) {
        if (l.trim() === "readyok" && resolveReady) {
          const fn = resolveReady;
          resolveReady = null;
          fn();
        }
        if (currentFen) {
          const parsed = parseUciInfoLine(l, currentFen, engine.name);
          if (parsed) currentMap.set(parsed.id, parsed);
        }
        if (l.startsWith("bestmove ") && resolveStep) {
          const fn = resolveStep;
          resolveStep = null;
          const sorted = Array.from(currentMap.values()).sort((a, b) => a.id - b.id);
          fn(sorted);
        }
      }
    });

    const waitReady = () =>
      new Promise<void>((res, rej) => {
        if (batchState.canceled) return rej(new Error("Análise cancelada."));
        resolveReady = res;
        batchState.reject = rej;
        proc.stdin.write("isready\n");
      });

    const results: EngineLine[][] = new Array(fens.length);
    let completed = 0;
    try {
      proc.stdin.write("uci\n");
      proc.stdin.write(`setoption name Threads value ${threads}\n`);
      proc.stdin.write(`setoption name Hash value ${hash}\n`);
      proc.stdin.write(`setoption name MultiPV value ${multiPv}\n`);
      proc.stdin.write("ucinewgame\n");
      await waitReady();

      // Reverse-order traversal (last ply -> first ply) keeps engine Hash warm across consecutive plies!
      for (let i = fens.length - 1; i >= 0; i--) {
        if (batchState.canceled) throw new Error("Análise cancelada.");
        currentFen = fens[i];
        currentMap = new Map();

        let isTerminal = false;
        try {
          const c = new Chess(currentFen);
          if (c.isCheckmate()) {
            const mateLine: EngineLine = {
              id: 1,
              depth: 0,
              evaluation: { type: "mate", value: 0 },
              moves: [],
              engineName: engine.name,
            };
            results[i] = [mateLine];
            completed++;
            onProgress?.(completed, fens.length, [mateLine]);
            isTerminal = true;
          } else if (c.isDraw() || c.isStalemate()) {
            const drawLine: EngineLine = {
              id: 1,
              depth: 0,
              evaluation: { type: "centipawn", value: 0 },
              moves: [],
              engineName: engine.name,
            };
            results[i] = [drawLine];
            completed++;
            onProgress?.(completed, fens.length, [drawLine]);
            isTerminal = true;
          }
        } catch {}

        if (isTerminal) continue;

        const lines = await new Promise<EngineLine[]>((res, rej) => {
          if (batchState.canceled) return rej(new Error("Análise cancelada."));
          resolveStep = res;
          batchState.reject = rej;
          proc.stdin.write(`position fen ${currentFen}\n`);
          if (movetimeMs > 0) {
            proc.stdin.write(`go movetime ${movetimeMs}\n`);
          } else {
            proc.stdin.write(`go depth ${depth}\n`);
          }
        });

        results[i] = lines;
        completed++;
        onProgress?.(completed, fens.length, lines);
      }
    } finally {
      this.activeBatches.delete(batchKey);
      try {
        if (proc.stdin.writable && !proc.stdin.destroyed) {
          proc.stdin.write("stop\n");
          proc.stdin.write("quit\n");
          proc.stdin.end();
        }
      } catch {}
      setTimeout(() => {
        try {
          if (!proc.killed && proc.exitCode === null) proc.kill();
        } catch {}
      }, 150);
    }

    return results;
  }

  public cancelPlayMove(requestId?: string): void {
    if (requestId) {
      const b = this.activeBatches.get(requestId);
      if (b) {
        b.canceled = true;
        try {
          if (b.proc && !b.proc.killed && b.proc.exitCode === null) {
            if (b.proc.stdin.writable && !b.proc.stdin.destroyed) {
              b.proc.stdin.write("stop\nquit\n");
            }
            b.proc.kill();
          }
        } catch {}
        b.reject?.(new Error("Jogada cancelada."));
        this.activeBatches.delete(requestId);
      }
      return;
    }
  }

  /** Play a single calibrated move for Play vs Engine mode (supports UCI_LimitStrength/UCI_Elo, sub-1320 humanlike MultiPV, and true uncapped Max Strength) */
  public async playSingleMove(
    engineId: string,
    fen: string,
    options: {
      maxStrength: boolean;
      elo: number;
      movetimeMs?: number;
      threads?: number;
      hash?: number;
    },
    requestId?: string
  ): Promise<{ uci: string; engineName: string; effectiveLabel: string }> {
    const engine = this.getEngine(engineId);
    if (!engine || engine.type !== "native-uci" || !engine.path) {
      throw new Error("Engine nativa UCI não encontrada.");
    }

    const threads = Math.max(1, Math.min(4, options.threads || 2));
    const hash = Math.max(16, Math.min(512, options.hash || 128));
    const movetimeMs = Math.max(180, Math.min(5000, options.movetimeMs || 650));
    const targetElo = Math.max(600, Math.min(3500, Math.round(options.elo || 1500)));

    const proc = spawn(engine.path, [], {
      cwd: path.dirname(engine.path),
      windowsHide: true,
    });
    proc.stdin.on("error", () => {});

    const key = requestId || `play_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const state: { canceled: boolean; proc: ChildProcessWithoutNullStreams | null; reject?: (e: Error) => void } = {
      canceled: false,
      proc,
    };
    this.activeBatches.set(key, state);

    let hasLimitStrength = false;
    let hasUciElo = false;
    let uciEloMin = 1320;
    let uciEloMax = 3190;
    let hasSkillLevel = false;
    let skillMin = 0;
    let skillMax = 20;

    let resolveUciOk: (() => void) | null = null;
    let resolveReady: (() => void) | null = null;
    let resolveMove: ((bestUci: string) => void) | null = null;
    const pvMap = new Map<number, EngineLine>();
    let buffer = "";

    proc.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";

      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;

        if (line.startsWith("option name ")) {
          const lower = line.toLowerCase();
          if (lower.includes("option name uci_limitstrength")) {
            hasLimitStrength = true;
          } else if (lower.includes("option name uci_elo")) {
            hasUciElo = true;
            const minM = line.match(/\bmin\s+(\d+)/i);
            const maxM = line.match(/\bmax\s+(\d+)/i);
            if (minM) uciEloMin = parseInt(minM[1], 10);
            if (maxM) uciEloMax = parseInt(maxM[1], 10);
          } else if (lower.includes("option name skill level")) {
            hasSkillLevel = true;
            const minM = line.match(/\bmin\s+(-?\d+)/i);
            const maxM = line.match(/\bmax\s+(\d+)/i);
            if (minM) skillMin = parseInt(minM[1], 10);
            if (maxM) skillMax = parseInt(maxM[1], 10);
          }
        } else if (line === "uciok" && resolveUciOk) {
          const fn = resolveUciOk;
          resolveUciOk = null;
          fn();
        } else if (line === "readyok" && resolveReady) {
          const fn = resolveReady;
          resolveReady = null;
          fn();
        } else if (line.startsWith("info ")) {
          const parsed = parseUciInfoLine(line, fen, engine.name);
          if (parsed) pvMap.set(parsed.id, parsed);
        } else if (line.startsWith("bestmove ") && resolveMove) {
          const best = line.split(/\s+/)[1] || "";
          const fn = resolveMove;
          resolveMove = null;
          fn(best);
        }
      }
    });

    try {
      await new Promise<void>((res, rej) => {
        const to = setTimeout(() => rej(new Error("Engine UCI demorou demais para iniciar.")), 6000);
        resolveUciOk = () => { clearTimeout(to); res(); };
        state.reject = (e) => { clearTimeout(to); rej(e); };
        proc.stdin.write("uci\n");
      });
      if (state.canceled) throw new Error("Jogada cancelada.");

      proc.stdin.write(`setoption name Threads value ${threads}\n`);
      proc.stdin.write(`setoption name Hash value ${hash}\n`);

      let useSubEloProb = false;
      let goCmd = `go movetime ${movetimeMs}`;
      let effectiveLabel = "Força Máxima";

      if (options.maxStrength) {
        if (hasLimitStrength) proc.stdin.write("setoption name UCI_LimitStrength value false\n");
        if (hasSkillLevel) proc.stdin.write(`setoption name Skill Level value ${skillMax}\n`);
        proc.stdin.write("setoption name MultiPV value 1\n");
        goCmd = `go movetime ${Math.max(500, movetimeMs)}`;
        effectiveLabel = "Força Máxima";
      } else if (hasLimitStrength && hasUciElo && targetElo >= uciEloMin) {
        const clamped = Math.min(uciEloMax, Math.max(uciEloMin, targetElo));
        proc.stdin.write("setoption name UCI_LimitStrength value true\n");
        proc.stdin.write(`setoption name UCI_Elo value ${clamped}\n`);
        proc.stdin.write("setoption name MultiPV value 1\n");
        goCmd = `go movetime ${Math.max(260, Math.min(900, movetimeMs))}`;
        effectiveLabel = `${clamped} Elo`;
      } else {
        // Sub-1320 Elo OR engine without UCI_Elo -> human-like Skill Level + probabilistic MultiPV!
        if (hasLimitStrength) proc.stdin.write("setoption name UCI_LimitStrength value false\n");
        if (hasSkillLevel) {
          const frac = Math.max(0, Math.min(1, (targetElo - 600) / 2200));
          const lvl = Math.round(skillMin + frac * (skillMax - skillMin));
          proc.stdin.write(`setoption name Skill Level value ${lvl}\n`);
        }
        if (targetElo < 1500) {
          useSubEloProb = true;
          proc.stdin.write("setoption name MultiPV value 4\n");
          const d = targetElo <= 750 ? 2 : targetElo <= 1000 ? 4 : targetElo <= 1250 ? 5 : 7;
          goCmd = `go depth ${d}`;
        } else {
          proc.stdin.write("setoption name MultiPV value 1\n");
          const d = targetElo <= 1800 ? 8 : targetElo <= 2200 ? 11 : 14;
          goCmd = `go depth ${d}`;
        }
        effectiveLabel = `~${targetElo} Elo`;
      }

      await new Promise<void>((res, rej) => {
        const to = setTimeout(() => rej(new Error("Engine UCI não respondeu isready.")), 6000);
        resolveReady = () => { clearTimeout(to); res(); };
        state.reject = (e) => { clearTimeout(to); rej(e); };
        proc.stdin.write("isready\n");
      });
      if (state.canceled) throw new Error("Jogada cancelada.");

      const bestFromEngine = await new Promise<string>((res, rej) => {
        const to = setTimeout(() => {
          try { proc.stdin.write("stop\n"); } catch {}
          rej(new Error("Tempo esgotado aguardando lance da engine."));
        }, Math.max(10000, movetimeMs + 6000));
        resolveMove = (u) => { clearTimeout(to); res(u); };
        state.reject = (e) => { clearTimeout(to); rej(e); };
        proc.stdin.write(`position fen ${fen}\n`);
        proc.stdin.write(`${goCmd}\n`);
      });

      let chosenUci = bestFromEngine;
      if (useSubEloProb && pvMap.size > 1) {
        const sorted = Array.from(pvMap.values())
          .sort((a, b) => a.id - b.id)
          .filter((l) => l.moves[0]?.uci);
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
            if (r <= 0) {
              chosenUci = sorted[i].moves[0].uci;
              break;
            }
          }
        }
      }

      return { uci: chosenUci, engineName: engine.name, effectiveLabel };
    } finally {
      this.activeBatches.delete(key);
      try {
        if (proc.stdin.writable && !proc.stdin.destroyed) {
          proc.stdin.write("stop\nquit\n");
          proc.stdin.end();
        }
      } catch {}
      setTimeout(() => {
        try {
          if (!proc.killed && proc.exitCode === null) proc.kill();
        } catch {}
      }, 150);
    }
  }
}
