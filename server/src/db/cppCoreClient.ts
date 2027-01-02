import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  DatabaseInfo,
  ExplorerResponse,
  FullGame,
  GameFilter,
  PaginatedGames,
  PlayerDuplicateGroup,
  PlayerProfile,
  PlayerRenameResult,
  PlayerSummary,
} from "@basychess/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface CppImportProgress {
  stage: "importing" | "indexing" | "done" | "error" | "canceled";
  scanned: number;
  imported: number;
  skipped?: number;
  errors?: number;
  bytesRead?: number;
  totalBytes?: number;
  percent: number;
  gamesPerSec: number;
}

interface PendingReq {
  resolve: (val: any) => void;
  reject: (err: Error) => void;
  onProgress?: (p: CppImportProgress) => void;
}

export function resolveCppCoreBinaryPath(): string | null {
  const binName = process.platform === "win32" ? "basychess-core.exe" : "basychess-core";
  const candidates = [
    path.resolve(__dirname, "..", "..", "bin", binName),
    path.resolve(__dirname, "..", "..", "..", "server", "bin", binName),
    path.resolve(process.cwd(), "server", "bin", binName),
  ];
  for (const raw of candidates) {
    const unpacked = raw.includes("app.asar") && !raw.includes("app.asar.unpacked")
      ? raw.replace("app.asar", "app.asar.unpacked")
      : raw;
    if (fs.existsSync(unpacked)) return unpacked;
    if (fs.existsSync(raw)) return raw;
  }
  return null;
}

export class CppCoreClient {
  private readonly dataDir: string;
  private readonly binPath: string | null;
  private proc: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingReq>();
  private reqSeq = 0;
  private closed = false;
  public engineInfo: { engine: string; version: string; threads: number } | null = null;

  constructor(dataDir: string) {
    this.dataDir = dataDir;
    this.binPath = resolveCppCoreBinaryPath();
  }

  public isAvailable(): boolean {
    return this.binPath !== null;
  }

  private ensureStarted(): Promise<void> {
    if (this.closed) return Promise.reject(new Error("CppCoreClient is closed"));
    if (!this.binPath) return Promise.reject(new Error("basychess-core.exe not found"));
    if (this.proc && !this.proc.killed && this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let resolvedReady = false;
      const child = spawn(this.binPath!, ["--data-dir", this.dataDir], {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
      this.proc = child;

      const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
      rl.on("line", (line) => {
        if (!line.trim()) return;
        let msg: any;
        try {
          msg = JSON.parse(line);
        } catch {
          return;
        }
        if (msg.event === "ready") {
          this.engineInfo = {
            engine: msg.engine || "basychess-core-cpp",
            version: msg.version || "2.0.0",
            threads: msg.threads || 1,
          };
          if (!resolvedReady) {
            resolvedReady = true;
            resolve();
          }
          return;
        }
        if (msg.event === "progress" && msg.reqId) {
          const p = this.pending.get(String(msg.reqId));
          if (p?.onProgress) {
            p.onProgress({
              stage: msg.stage || "importing",
              scanned: Number(msg.scanned || 0),
              imported: Number(msg.imported || 0),
              skipped: Number(msg.skipped || 0),
              errors: Number(msg.errors || 0),
              bytesRead: Number(msg.bytesRead || 0),
              totalBytes: Number(msg.totalBytes || 0),
              percent: Number(msg.percent || 0),
              gamesPerSec: Number(msg.gamesPerSec || 0),
            });
          }
          return;
        }
        if (msg.reqId) {
          const id = String(msg.reqId);
          const p = this.pending.get(id);
          if (p) {
            this.pending.delete(id);
            if (msg.ok) p.resolve(msg.data);
            else p.reject(new Error(msg.error || "C++ core error"));
          }
        }
      });

      child.stderr.on("data", (chunk) => {
        const text = chunk.toString("utf8").trim();
        if (text) console.error("[basychess-core]", text);
      });

      child.on("error", (err) => {
        if (!resolvedReady) {
          resolvedReady = true;
          reject(err);
        }
        this.failAllPending(err);
        this.proc = null;
        this.readyPromise = null;
      });

      child.on("exit", (code) => {
        const err = new Error(`basychess-core exited with code ${code}`);
        if (!resolvedReady) {
          resolvedReady = true;
          reject(err);
        }
        this.failAllPending(err);
        this.proc = null;
        this.readyPromise = null;
      });
    });

    return this.readyPromise;
  }

  private failAllPending(err: Error): void {
    for (const [, p] of this.pending) {
      p.reject(err);
    }
    this.pending.clear();
  }

  public async request<T = any>(
    cmd: string,
    payload: Record<string, any> = {},
    onProgress?: (p: CppImportProgress) => void
  ): Promise<T> {
    await this.ensureStarted();
    const reqId = `r${++this.reqSeq}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(reqId, { resolve, reject, onProgress });
      const line = JSON.stringify({ cmd, reqId, ...payload }) + "\n";
      if (!this.proc || !this.proc.stdin.writable) {
        this.pending.delete(reqId);
        reject(new Error("C++ core stdin not writable"));
        return;
      }
      this.proc.stdin.write(line, "utf8");
    });
  }

  public async ping(): Promise<{ engine: string; version: string; threads: number }> {
    return this.request("ping");
  }

  public async listDatabases(): Promise<(DatabaseInfo & { engine?: string; sizeBytes?: number })[]> {
    return this.request("list_databases");
  }

  public async createDatabase(
    name: string,
    description = "",
    source = "local",
    id?: string
  ): Promise<DatabaseInfo & { engine?: string; sizeBytes?: number }> {
    return this.request("create_database", { name, description, source, ...(id ? { id } : {}) });
  }

  public async renameDatabase(id: string, name: string, description?: string): Promise<DatabaseInfo | null> {
    const payload: Record<string, any> = { id, name };
    if (description !== undefined) payload.description = description;
    return this.request("rename_database", payload);
  }

  public async deleteDatabase(id: string): Promise<boolean> {
    return this.request("delete_database", { id });
  }

  public async importPgnFile(
    databaseId: string,
    filePath: string,
    options: {
      indexPlies?: number;
      minElo?: number | null;
      minYear?: number | null;
      maxGames?: number | null;
      skipDuplicates?: boolean;
    } = {},
    onProgress?: (p: CppImportProgress) => void
  ): Promise<{
    scanned: number;
    imported: number;
    skipped: number;
    errors: number;
    canceled: boolean;
    elapsedSec: number;
    gamesPerSec: number;
  }> {
    return this.request(
      "import_pgn",
      {
        databaseId,
        filePath,
        indexPlies: options.indexPlies ?? 22,
        minElo: options.minElo || 0,
        minYear: options.minYear || 0,
        maxGames: options.maxGames || 0,
        skipDuplicates: Boolean(options.skipDuplicates),
      },
      onProgress
    );
  }

  public async importPgnText(
    databaseId: string,
    text: string,
    indexPlies = 22
  ): Promise<{ scanned: number; imported: number; skipped: number; errors: number }> {
    return this.request("import_pgn_text", { databaseId, text, indexPlies });
  }

  public async importBinaryU16Dump(
    databaseId: string,
    filePath: string,
    indexPlies = 22,
    onProgress?: (p: CppImportProgress) => void
  ): Promise<{ imported: number; elapsedSec: number; gamesPerSec: number; sizeBytes: number }> {
    return this.request("import_u16_dump", { databaseId, filePath, indexPlies }, onProgress);
  }

  public async cancel(): Promise<void> {
    if (!this.proc || this.proc.killed) return;
    try {
      await this.request("cancel");
    } catch {}
  }

  public async queryGames(filter: GameFilter): Promise<PaginatedGames> {
    return this.request("query_games", { filter });
  }

  public async getGame(gameId: number): Promise<FullGame | null> {
    return this.request("get_game", { gameId });
  }

  public async saveGame(
    databaseId: string,
    pgn: string,
    gameId?: number,
    extra?: { reportJson?: string | null; whiteAccuracy?: number | null; blackAccuracy?: number | null }
  ): Promise<FullGame | null> {
    return this.request("save_game", {
      databaseId,
      pgn,
      gameId: gameId || 0,
      reportJson: extra?.reportJson ?? null,
      whiteAccuracy: extra?.whiteAccuracy ?? null,
      blackAccuracy: extra?.blackAccuracy ?? null,
    });
  }

  public async deleteGame(gameId: number): Promise<boolean> {
    return this.request("delete_game", { gameId });
  }

  public async deleteGames(gameIds: number[]): Promise<{ deleted: number; deletedIds: number[] }> {
    return this.request("delete_games", { gameIds });
  }

  public async restoreGames(gameIds: number[]): Promise<{ restored: number; restoredIds: number[] }> {
    return this.request("restore_games", { gameIds });
  }

  public async copyGame(gameId: number, targetDatabaseId: string): Promise<FullGame | null> {
    return this.request("copy_game", { gameId, targetDatabaseId });
  }

  public async queryExplorer(
    databaseId: string,
    fen: string,
    filters?: { minElo?: number; yearFrom?: number; yearTo?: number }
  ): Promise<ExplorerResponse> {
    return this.request("query_explorer", {
      databaseId,
      fen,
      minElo: filters?.minElo || 0,
      yearFrom: filters?.yearFrom || 0,
      yearTo: filters?.yearTo || 0,
    });
  }

  public async searchPlayers(
    databaseId: string,
    q: string,
    minElo?: number,
    titles?: string[],
    limit = 150
  ): Promise<PlayerSummary[]> {
    return this.request("search_players", {
      databaseId,
      q,
      minElo: minElo || 0,
      titles: titles || [],
      limit,
    });
  }

  public async playerProfile(databaseId: string, name: string, yearFrom?: number): Promise<PlayerProfile> {
    return this.request("player_profile", { databaseId, name, yearFrom: yearFrom || 0 });
  }

  public async renamePlayers(
    databaseId: string,
    oldNames: string[],
    newName: string,
    titleMode: "keep" | "set" | "clear" = "keep",
    newTitle = ""
  ): Promise<PlayerRenameResult> {
    return this.request("rename_players", { databaseId, oldNames, newName, titleMode, newTitle });
  }

  public async findDuplicatePlayers(
    databaseId: string,
    q = "",
    limit = 80
  ): Promise<PlayerDuplicateGroup[]> {
    return this.request("find_duplicate_players", { databaseId, q, limit });
  }

  public async reloadDatabases(): Promise<(DatabaseInfo & { engine?: string; sizeBytes?: number })[]> {
    return this.request("reload_databases");
  }

  public async createFromFilter(
    name: string,
    description: string,
    filter: GameFilter
  ): Promise<{ database: DatabaseInfo; copied: number }> {
    return this.request("create_from_filter", { name, description, filter });
  }

  public async appendFromFilter(
    targetDatabaseId: string,
    filter: GameFilter,
    skipDuplicates = true
  ): Promise<{ database: DatabaseInfo; added: number; skipped: number }> {
    return this.request("append_from_filter", { targetDatabaseId, filter, skipDuplicates });
  }

  public async exportFiltered(
    filter: GameFilter,
    format: "pgn" | "json" | "csv" | "fen",
    outPath: string
  ): Promise<{ exported: number }> {
    return this.request("export_filtered", { filter, format, outPath });
  }

  public async compactDatabase(databaseId: string): Promise<{ beforeBytes: number; afterBytes: number; freedBytes: number }> {
    return this.request("compact_database", { databaseId });
  }

  public async close(): Promise<void> {
    this.closed = true;
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin.write(JSON.stringify({ cmd: "quit" }) + "\n");
      } catch {}
      setTimeout(() => {
        try { this.proc?.kill(); } catch {}
      }, 300);
    }
  }
}
