import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import http from "node:http";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import multer from "multer";
import AdmZip from "adm-zip";
import { WebSocketServer, WebSocket } from "ws";
import {
  AppSettings,
  DEFAULT_APP_SETTINGS,
  DatabaseInfo,
  ENGINE_CATALOG,
  EngineSlot,
  ExplorerResponse,
  GameFilter,
  getOpeningName,
} from "@basychess/shared";
import { CppCoreClient } from "./db/cppCoreClient.js";
import { UciEngineManager } from "./engines/uciManager.js";
import {
  fetchChessComGames,
  fetchLichessGames,
  queryLichessExplorer,
  querySyzygyTablebase,
} from "./importers/onlineImporters.js";
import { PolyglotBookManager } from "./importers/polyglotBook.js";
import {
  cancelPublicDownloadJob,
  cleanupOrphanedPublicDownloads,
  getPublicCatalog,
  getPublicDownloadJob,
  searchPublicBroadcasts,
  startPublicDatabaseDownload,
} from "./importers/publicCatalog.js";
import { RepertoireStore } from "./repertoires/repertoireStore.js";
import { fetchLichessStudyPgn, StudyStore } from "./studies/studyStore.js";
import {
  generateAiCoachChatReply,
  generateAiMoveExplanation,
  getOllamaPullJob,
  inspectOllamaServer,
  listProviderModels,
  startOllamaModelPull,
  testCoachAiConnection,
} from "./coach/coachAiService.js";
import {
  SAMPLE_DATABASE_DESC,
  SAMPLE_DATABASE_NAME,
  SAMPLE_PGN_GAMES,
} from "./seed/sampleGames.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PROJECT_ROOT = path.resolve(__dirname, "..", "..");

export interface ServerStartOptions {
  port?: number;
  dataDir?: string;
  clientDist?: string;
}

export interface RunningBasychessServer {
  server: http.Server;
  port: number;
  close: () => Promise<void>;
}

function fenLinesToPgn(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  return lines
    .map((line, i) => {
      const fen = line.split(";")[0].trim();
      const parts = fen.split(/\s+/);
      const normFen =
        parts.length >= 6
          ? parts.slice(0, 6).join(" ")
          : `${parts.slice(0, 4).join(" ")} 0 1`;
      return `[Event "Posição FEN/EPD #${i + 1}"]\n[Site "BasyChess"]\n[Date "????.??.??"]\n[Round "?"]\n[White "Brancas"]\n[Black "Pretas"]\n[Result "*"]\n[SetUp "1"]\n[FEN "${normFen}"]\n\n*\n`;
    })
    .join("\n");
}

export async function startBasychessServer(
  options: ServerStartOptions = {}
): Promise<RunningBasychessServer> {
  const DATA_DIR = options.dataDir || path.join(DEFAULT_PROJECT_ROOT, "data");
  const CLIENT_DIST = options.clientDist || path.join(DEFAULT_PROJECT_ROOT, "client", "dist");
  const SETTINGS_PATH = path.join(DATA_DIR, "settings.json");

  fs.mkdirSync(DATA_DIR, { recursive: true });
  cleanupOrphanedPublicDownloads(DATA_DIR);

  const cppCore = new CppCoreClient(DATA_DIR);
  if (!cppCore.isAvailable()) {
    throw new Error("Motor nativo C++20 (basychess-core.exe) não encontrado.");
  }

  const engineManager = new UciEngineManager(DATA_DIR);
  const bookManager = new PolyglotBookManager(DATA_DIR);

  const coreInfo = await cppCore.ping();
  console.log(
    `BasyChess Native C++20 Core ready (${coreInfo.engine} v${coreInfo.version}, ${coreInfo.threads} threads)`
  );

  // Seed sample database once on completely fresh install
  const seedMarker = path.join(DATA_DIR, ".seeded_bc4");
  if (!fs.existsSync(seedMarker)) {
    const existing = await cppCore.listDatabases();
    if (existing.length === 0) {
      const created = await cppCore.createDatabase(
        SAMPLE_DATABASE_NAME,
        SAMPLE_DATABASE_DESC,
        "sample"
      );
      await cppCore.importPgnText(created.id, SAMPLE_PGN_GAMES.join("\n\n"));
    }
    fs.writeFileSync(seedMarker, "1", "utf8");
  }

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "64mb" }));

  const tmpUploadDir = path.join(DATA_DIR, "tmp");
  fs.mkdirSync(tmpUploadDir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, tmpUploadDir),
      filename: (_req, file, cb) =>
        cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${path.basename(file.originalname)}`),
    }),
    limits: { fileSize: 4 * 1024 * 1024 * 1024 },
  });

  const bookUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 256 * 1024 * 1024 },
  });

  const activeImportJobs = new Map<string, { canceled: boolean }>();
  const repertoireStore = new RepertoireStore(DATA_DIR);
  const studyStore = new StudyStore(DATA_DIR);

  function readSettings(): AppSettings {
    try {
      if (fs.existsSync(SETTINGS_PATH)) {
        const saved = JSON.parse(fs.readFileSync(SETTINGS_PATH, "utf8"));
        return {
          ...DEFAULT_APP_SETTINGS,
          ...saved,
          reportSettings: {
            ...DEFAULT_APP_SETTINGS.reportSettings,
            ...(saved.reportSettings || {}),
            thresholds: {
              ...DEFAULT_APP_SETTINGS.reportSettings.thresholds,
              ...(saved.reportSettings?.thresholds || {}),
            },
          },
          coachAi: {
            ...(DEFAULT_APP_SETTINGS.coachAi || { provider: "offline", model: "gemini-2.5-flash" }),
            ...(saved.coachAi || {}),
          },
        };
      }
    } catch {}
    return DEFAULT_APP_SETTINGS;
  }

  app.get("/api/engine-status", async (_req, res) => {
    try {
      const info = await cppCore.ping();
      res.json({ available: true, ...info });
    } catch {
      res.json({ available: false, engine: "unavailable", threads: 1 });
    }
  });

  app.get("/api/settings", (_req, res) => {
    res.json(readSettings());
  });

  app.put("/api/settings", (req, res) => {
    const merged = { ...readSettings(), ...req.body };
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(merged, null, 2), "utf8");
    res.json(merged);
  });

  // === Databases CRUD (100% Native C++20 .bc4) ===

  app.get("/api/databases", async (_req, res) => {
    try {
      const list = await cppCore.listDatabases();
      const normalized: DatabaseInfo[] = list.map((d) => ({ ...d, engine: "cpp-bc4" }));
      res.json(normalized);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/databases", async (req, res) => {
    try {
      const { name, description } = req.body || {};
      if (!name || !String(name).trim()) {
        return res.status(400).json({ error: "Nome da base de dados é obrigatório." });
      }
      const created = await cppCore.createDatabase(String(name).trim(), String(description || ""), "local");
      res.status(201).json({ ...created, engine: "cpp-bc4" });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/databases/:id", async (req, res) => {
    try {
      const { name, description } = req.body || {};
      const updated = await cppCore.renameDatabase(req.params.id, String(name || ""), description);
      if (!updated) return res.status(404).json({ error: "Base não encontrada." });
      res.json({ ...updated, engine: "cpp-bc4" });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/databases/:id", async (req, res) => {
    try {
      const ok = await cppCore.deleteDatabase(req.params.id);
      if (!ok) return res.status(404).json({ error: "Base não encontrada." });
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/databases/compact", async (_req, res) => {
    try {
      let sizeBeforeBytes = 0;
      let sizeAfterBytes = 0;
      const dbs = await cppCore.listDatabases();
      for (const db of dbs) {
        const r = await cppCore.compactDatabase(db.id);
        sizeBeforeBytes += r.beforeBytes;
        sizeAfterBytes += r.afterBytes;
      }
      res.json({ sizeBeforeBytes, sizeAfterBytes });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Falha ao compactar bases." });
    }
  });

  app.post("/api/databases/:id/reveal", async (req, res) => {
    try {
      const dbs = await cppCore.listDatabases();
      const found = dbs.find((d) => d.id === req.params.id);
      if (!found) return res.status(404).json({ error: "Base não encontrada." });
      if (process.platform === "win32") {
        execFile("explorer.exe", [`/select,${path.resolve(found.pgnPath)}`], { windowsHide: true });
      }
      res.json({ ok: true, path: found.pgnPath });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Full .basy.zip backup (preserves index, moves, names, tree AND all extras/Game Reports!)
  app.get("/api/databases/:id/backup", async (req, res) => {
    try {
      const dbs = await cppCore.listDatabases();
      const found = dbs.find((d) => d.id === req.params.id);
      if (!found) return res.status(404).json({ error: "Base não encontrada." });
      const dbDir = path.dirname(found.pgnPath);
      if (!fs.existsSync(dbDir)) return res.status(404).json({ error: "Pasta da base não encontrada." });

      const zip = new AdmZip();
      zip.addLocalFolder(dbDir);
      const buf = zip.toBuffer();
      const safeName = found.name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 50) || found.id;
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}.basy.zip"`);
      res.send(buf);
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Falha ao gerar backup .zip." });
    }
  });

  // Restore full .basy.zip backup into a fresh native_dbs/<newId> folder
  app.post("/api/databases/restore-backup", upload.single("file"), async (req, res) => {
    const file = req.file;
    if (!file) return res.status(400).json({ error: "Envie um arquivo .basy.zip." });
    try {
      const zip = new AdmZip(file.path);
      const metaEntry = zip.getEntry("meta.json");
      if (!metaEntry) {
        return res.status(400).json({ error: "Backup inválido: arquivo meta.json não encontrado no .zip." });
      }
      const meta = JSON.parse(metaEntry.getData().toString("utf8"));
      const existing = await cppCore.listDatabases();
      const usedSlots = new Set<number>();
      let maxSlot = 0;
      const nativeRoot = path.join(DATA_DIR, "native_dbs");
      for (const d of existing) {
        try {
          const mp = path.join(path.dirname(d.pgnPath), "meta.json");
          if (fs.existsSync(mp)) {
            const m = JSON.parse(fs.readFileSync(mp, "utf8"));
            if (m.slot) {
              usedSlots.add(Number(m.slot));
              maxSlot = Math.max(maxSlot, Number(m.slot));
            }
          }
        } catch {}
      }

      const newId = `bak_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const targetDir = path.join(nativeRoot, newId);
      fs.mkdirSync(targetDir, { recursive: true });
      zip.extractAllTo(targetDir, true);

      meta.id = newId;
      meta.slot = maxSlot + 1;
      if (existing.some((d) => d.name === meta.name)) {
        meta.name = `${meta.name} (Restaurada)`;
      }
      meta.updatedAt = new Date().toISOString();
      fs.writeFileSync(path.join(targetDir, "meta.json"), JSON.stringify(meta), "utf8");

      const reloaded = await cppCore.reloadDatabases();
      const restored = reloaded.find((d) => d.id === newId);
      res.status(201).json(restored || { id: newId, name: meta.name, gameCount: meta.gameCount || 0 });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao restaurar backup .zip." });
    } finally {
      try { fs.unlinkSync(file.path); } catch {}
    }
  });

  app.post("/api/databases/from-filter", async (req, res) => {
    try {
      const { name, description, filter } = req.body as {
        name: string;
        description?: string;
        filter: GameFilter;
      };
      if (!name || !String(name).trim()) {
        return res.status(400).json({ error: "Informe um nome para a nova base." });
      }
      const result = await cppCore.createFromFilter(
        String(name).trim(),
        String(description || ""),
        filter
      );
      res.status(201).json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao criar base filtrada." });
    }
  });

  app.post("/api/databases/:id/append-from-filter", async (req, res) => {
    try {
      const { filter, skipDuplicates = true } = req.body as {
        filter: GameFilter;
        skipDuplicates?: boolean;
      };
      const result = await cppCore.appendFromFilter(
        req.params.id,
        filter,
        Boolean(skipDuplicates)
      );
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao adicionar partidas filtradas à base." });
    }
  });

  // Native Windows File Picker for large PGN/ZIP/GZ files (zero copy / zero RAM spike)
  app.post("/api/databases/browse-import-file", async (_req, res) => {
    try {
      const picked = await engineManager.openNativeFileDialog(
        "Selecionar Base de Xadrez (PGN, ZIP, GZ, JSON, FEN, EPD)",
        "Bases de Xadrez (*.pgn;*.gz;*.zip;*.json;*.fen;*.epd)|*.pgn;*.gz;*.zip;*.json;*.fen;*.epd|Todos os arquivos (*.*)|*.*"
      );
      if (!picked || !fs.existsSync(picked)) {
        return res.json({ canceled: true });
      }
      const st = fs.statSync(picked);
      res.json({
        canceled: false,
        filePath: picked,
        fileName: path.basename(picked),
        sizeBytes: st.size,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/import-jobs/:jobId/cancel", async (req, res) => {
    const job = activeImportJobs.get(req.params.jobId);
    if (job) job.canceled = true;
    await cppCore.cancel();
    res.json({ ok: true });
  });

  function startStreamingImportJob(
    dbId: string,
    filePath: string,
    options: {
      maxIndexPlies: number;
      deleteTempAfter?: boolean;
      skipDuplicates?: boolean;
      minElo?: number | null;
      minYear?: number | null;
      maxGames?: number | null;
    }
  ): string {
    const jobId = `imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const jobState = { canceled: false };
    activeImportJobs.set(jobId, jobState);

    void (async () => {
      const tempFilesToClean: string[] = [];
      try {
        const lower = filePath.toLowerCase();
        const fileSize = fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
        let pgnToImport = filePath;

        if (lower.endsWith(".fen") || lower.endsWith(".epd")) {
          const text = fs.readFileSync(filePath, "utf8");
          const r = await cppCore.importPgnText(dbId, fenLinesToPgn(text), Math.min(24, options.maxIndexPlies || 22));
          broadcastWs({
            type: "import-progress",
            jobId,
            databaseId: dbId,
            stage: "done",
            done: true,
            canceled: false,
            scanned: r.scanned,
            imported: r.imported,
            skipped: r.skipped,
            errors: r.errors,
            bytesRead: fileSize,
            totalBytes: fileSize,
            percent: 100,
            gamesPerSec: 0,
          });
          return;
        } else if (lower.endsWith(".json")) {
          const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
          const items = Array.isArray(parsed) ? parsed : [parsed];
          const pgns = items.map((i: any) => i.pgn).filter(Boolean).join("\n\n");
          const r = await cppCore.importPgnText(dbId, pgns, Math.min(24, options.maxIndexPlies || 22));
          broadcastWs({
            type: "import-progress",
            jobId,
            databaseId: dbId,
            stage: "done",
            done: true,
            canceled: false,
            scanned: r.scanned,
            imported: r.imported,
            skipped: r.skipped,
            errors: r.errors,
            bytesRead: fileSize,
            totalBytes: fileSize,
            percent: 100,
            gamesPerSec: 0,
          });
          return;
        } else if (lower.endsWith(".gz")) {
          const tmpPgn = path.join(tmpUploadDir, `gunzip_${Date.now()}.pgn`);
          tempFilesToClean.push(tmpPgn);
          await new Promise<void>((resolve, reject) => {
            fs.createReadStream(filePath)
              .pipe(zlib.createGunzip())
              .pipe(fs.createWriteStream(tmpPgn))
              .on("finish", resolve)
              .on("error", reject);
          });
          pgnToImport = tmpPgn;
        } else if (lower.endsWith(".zip")) {
          const tmpPgn = path.join(tmpUploadDir, `unzip_${Date.now()}.pgn`);
          tempFilesToClean.push(tmpPgn);
          const zip = new AdmZip(filePath);
          const ws = fs.createWriteStream(tmpPgn);
          for (const entry of zip.getEntries()) {
            if (!entry.isDirectory && entry.entryName.toLowerCase().endsWith(".pgn")) {
              ws.write(entry.getData());
              ws.write("\n\n");
            }
          }
          await new Promise<void>((resolve) => ws.end(resolve));
          pgnToImport = tmpPgn;
        }

        const result = await cppCore.importPgnFile(
          dbId,
          pgnToImport,
          {
            indexPlies: Math.min(24, Math.max(8, options.maxIndexPlies || 22)),
            minElo: options.minElo,
            minYear: options.minYear,
            maxGames: options.maxGames,
            skipDuplicates: Boolean(options.skipDuplicates),
          },
          (p) => {
            broadcastWs({
              type: "import-progress",
              jobId,
              databaseId: dbId,
              done: false,
              canceled: false,
              ...p,
            });
          }
        );

        broadcastWs({
          type: "import-progress",
          jobId,
          databaseId: dbId,
          stage: result.canceled ? "canceled" : "done",
          done: true,
          ...result,
          bytesRead: fileSize,
          totalBytes: fileSize,
          percent: 100,
        });
      } catch (err: any) {
        broadcastWs({
          type: "import-progress",
          jobId,
          databaseId: dbId,
          stage: "error",
          done: true,
          error: err.message || "Falha ao importar arquivo.",
          scanned: 0,
          imported: 0,
          skipped: 0,
          errors: 1,
          percent: 0,
        });
      } finally {
        activeImportJobs.delete(jobId);
        if (options.deleteTempAfter) {
          try { fs.unlinkSync(filePath); } catch {}
        }
        for (const tf of tempFilesToClean) {
          try { fs.unlinkSync(tf); } catch {}
        }
      }
    })();

    return jobId;
  }

  app.post("/api/databases/:id/import-path", (req, res) => {
    try {
      const {
        filePath,
        maxIndexPlies = 22,
        skipDuplicates = false,
        minElo = null,
        minYear = null,
        maxGames = null,
      } = req.body || {};
      if (!filePath || !fs.existsSync(String(filePath))) {
        return res.status(400).json({ error: "Arquivo não encontrado no disco." });
      }
      const jobId = startStreamingImportJob(req.params.id, String(filePath), {
        maxIndexPlies: Number(maxIndexPlies),
        deleteTempAfter: false,
        skipDuplicates: Boolean(skipDuplicates),
        minElo: minElo ? Number(minElo) : null,
        minYear: minYear ? Number(minYear) : null,
        maxGames: maxGames ? Number(maxGames) : null,
      });
      res.json({ jobId, streaming: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/databases/:id/import-text", async (req, res) => {
    try {
      const { text, format = "pgn" } = req.body || {};
      if (!text || !String(text).trim()) {
        return res.status(400).json({ error: "Conteúdo vazio para importação." });
      }
      const dbId = req.params.id;
      const fmt = String(format).toLowerCase();
      let pgnStr = String(text);

      if (fmt === "fen" || fmt === "epd") {
        pgnStr = fenLinesToPgn(pgnStr);
      } else if (fmt === "json") {
        const parsed = JSON.parse(pgnStr);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        pgnStr = items.map((i: any) => i.pgn).filter(Boolean).join("\n\n");
      }

      const r = await cppCore.importPgnText(dbId, pgnStr);
      res.json(r);
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao importar texto." });
    }
  });

  app.post("/api/databases/:id/import-file", upload.single("file"), (req, res) => {
    try {
      const file = req.file;
      if (!file) return res.status(400).json({ error: "Nenhum arquivo enviado." });
      const maxIndexPlies = req.body?.maxIndexPlies !== undefined ? Number(req.body.maxIndexPlies) : 22;
      const skipDuplicates = req.body?.skipDuplicates === "true";
      const jobId = startStreamingImportJob(req.params.id, file.path, {
        maxIndexPlies,
        deleteTempAfter: true,
        skipDuplicates,
      });
      res.json({ jobId, streaming: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao importar arquivo." });
    }
  });

  app.post("/api/databases/export", async (req, res) => {
    try {
      const { filter, format = "pgn" } = req.body as {
        filter: GameFilter;
        format: "pgn" | "json" | "csv" | "fen";
      };
      const mimeMap: Record<string, string> = {
        pgn: "application/x-chess-pgn; charset=utf-8",
        json: "application/json; charset=utf-8",
        csv: "text/csv; charset=utf-8",
        fen: "text/plain; charset=utf-8",
      };
      res.setHeader("Content-Type", mimeMap[format] || "text/plain; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="basychess-export.${format}"`);

      const tmpOut = path.join(tmpUploadDir, `exp_${Date.now()}.${format}`);
      try {
        await cppCore.exportFiltered(filter, format, tmpOut);
        const stream = fs.createReadStream(tmpOut);
        stream.on("close", () => {
          try { fs.unlinkSync(tmpOut); } catch {}
        });
        stream.pipe(res);
      } catch (err) {
        try { fs.unlinkSync(tmpOut); } catch {}
        throw err;
      }
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // === Games CRUD & Query ===

  app.post("/api/games/query", async (req, res) => {
    try {
      res.json(await cppCore.queryGames(req.body as GameFilter));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/games/:id", async (req, res) => {
    try {
      const game = await cppCore.getGame(Number(req.params.id));
      if (!game) return res.status(404).json({ error: "Partida não encontrada." });
      res.json(game);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/games", async (req, res) => {
    try {
      const { databaseId, pgn, gameId, reportJson, whiteAccuracy, blackAccuracy } = req.body || {};
      if (!databaseId || !pgn) {
        return res.status(400).json({ error: "databaseId e pgn são obrigatórios." });
      }
      const saved = await cppCore.saveGame(
        String(databaseId),
        String(pgn),
        gameId ? Number(gameId) : undefined,
        { reportJson, whiteAccuracy, blackAccuracy }
      );
      res.json(saved);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/games/:id", async (req, res) => {
    try {
      const ok = await cppCore.deleteGame(Number(req.params.id));
      if (!ok) return res.status(404).json({ error: "Partida não encontrada." });
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/games/batch-delete", async (req, res) => {
    try {
      const gameIds = Array.isArray(req.body?.gameIds)
        ? req.body.gameIds.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0)
        : [];
      if (gameIds.length === 0) return res.status(400).json({ error: "Nenhuma partida informada." });
      res.json(await cppCore.deleteGames(gameIds));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/games/restore", async (req, res) => {
    try {
      const gameIds = Array.isArray(req.body?.gameIds)
        ? req.body.gameIds.map((n: any) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0)
        : [];
      if (gameIds.length === 0) return res.status(400).json({ error: "Nenhuma partida informada para restaurar." });
      res.json(await cppCore.restoreGames(gameIds));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/games/:id/copy", async (req, res) => {
    try {
      const { targetDatabaseId } = req.body || {};
      if (!targetDatabaseId) return res.status(400).json({ error: "Base de destino obrigatória." });
      const copied = await cppCore.copyGame(Number(req.params.id), String(targetDatabaseId));
      if (!copied) return res.status(404).json({ error: "Partida não encontrada." });
      res.json(copied);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // === Players ===

  app.get("/api/players", async (req, res) => {
    try {
      const databaseId = String(req.query.databaseId || "__all__");
      const q = String(req.query.q || "");
      const minElo = req.query.minElo ? Number(req.query.minElo) : undefined;
      const titles = req.query.titles ? String(req.query.titles).split(",").filter(Boolean) : undefined;
      res.json(await cppCore.searchPlayers(databaseId, q, minElo, titles, 150));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/players/profile", async (req, res) => {
    try {
      const databaseId = String(req.query.databaseId || "__all__");
      const name = String(req.query.name || "").trim();
      const yearFrom = req.query.yearFrom ? Number(req.query.yearFrom) : undefined;
      if (!name) return res.status(400).json({ error: "Nome do jogador é obrigatório." });
      res.json(await cppCore.playerProfile(databaseId, name, yearFrom));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/players/duplicates", async (req, res) => {
    try {
      const databaseId = String(req.query.databaseId || "__all__");
      const q = String(req.query.q || "");
      const limit = req.query.limit ? Number(req.query.limit) : 80;
      res.json(await cppCore.findDuplicatePlayers(databaseId, q, limit));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/players/rename", async (req, res) => {
    try {
      const { databaseId = "__all__", oldNames, newName, titleMode = "keep", newTitle = "" } = req.body || {};
      if (!Array.isArray(oldNames) || oldNames.length === 0) {
        return res.status(400).json({ error: "Informe pelo menos um nome de jogador para atualizar." });
      }
      if (!newName || !String(newName).trim()) {
        return res.status(400).json({ error: "Informe o novo nome padronizado." });
      }
      const safeTitleMode = titleMode === "set" || titleMode === "clear" ? titleMode : "keep";
      const result = await cppCore.renamePlayers(
        String(databaseId),
        oldNames.map((s: any) => String(s)),
        String(newName).trim(),
        safeTitleMode,
        String(newTitle || "").trim()
      );
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao atualizar nomes dos jogadores." });
    }
  });

  // === Public Chess Databases Catalog & Direct Download ===

  app.get("/api/public-databases/catalog", async (req, res) => {
    try {
      const refresh = req.query.refresh === "true" || req.query.refresh === "1";
      res.json(await getPublicCatalog(refresh));
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Falha ao carregar catálogo de bases públicas." });
    }
  });

  app.get("/api/public-databases/broadcasts/search", async (req, res) => {
    try {
      const q = String(req.query.q || "");
      res.json(await searchPublicBroadcasts(q));
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Falha ao pesquisar torneios." });
    }
  });

  app.post("/api/public-databases/download", (req, res) => {
    try {
      const status = startPublicDatabaseDownload(req.body || {}, DATA_DIR, cppCore);
      res.status(202).json(status);
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao iniciar download da base pública." });
    }
  });

  app.get("/api/public-databases/jobs/:jobId", (req, res) => {
    const job = getPublicDownloadJob(String(req.params.jobId || ""));
    if (!job) return res.status(404).json({ error: "Tarefa de download não encontrada." });
    res.json(job);
  });

  app.post("/api/public-databases/jobs/:jobId/cancel", (req, res) => {
    const ok = cancelPublicDownloadJob(String(req.params.jobId || ""), cppCore);
    res.json({ ok });
  });

  // === Opening Repertoires / SRS Trainer ===

  // === Dedicated Studies & PGN Books ===

  app.get("/api/study-folders", (_req, res) => {
    try {
      res.json(studyStore.listFolders());
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/study-folders", (req, res) => {
    try {
      const { name, color } = req.body || {};
      const created = studyStore.createFolder(String(name || ""), typeof color === "string" ? color : undefined);
      res.status(201).json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.put("/api/study-folders/reorder", (req, res) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
      res.json(studyStore.reorderFolders(orderedIds));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/study-folders/:id", (req, res) => {
    try {
      const updated = studyStore.updateFolder(String(req.params.id || ""), req.body || {});
      if (!updated) return res.status(404).json({ error: "Pasta não encontrada." });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/study-folders/:id", (req, res) => {
    const ok = studyStore.deleteFolder(String(req.params.id || ""));
    res.json({ ok });
  });

  app.get("/api/studies", (_req, res) => {
    try {
      res.json(studyStore.listStudies());
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put("/api/studies/reorder", (req, res) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
      res.json(studyStore.reorderStudies(orderedIds));
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/studies/:id", (req, res) => {
    const study = studyStore.getStudy(String(req.params.id || ""));
    if (!study) return res.status(404).json({ error: "Estudo não encontrado." });
    res.json(study);
  });

  app.patch("/api/studies/:id", (req, res) => {
    try {
      const updated = studyStore.updateStudy(String(req.params.id || ""), req.body || {});
      if (!updated) return res.status(404).json({ error: "Estudo não encontrado." });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/studies/import-pgn", (req, res) => {
    try {
      const { name, pgn, description, folderId } = req.body || {};
      if (!pgn || !String(pgn).trim()) {
        return res.status(400).json({ error: "Envie um texto ou arquivo PGN válido." });
      }
      const created = studyStore.createFromPgn(String(name || "Novo Estudo"), String(pgn), {
        description: String(description || ""),
        source: "pgn",
        folderId: folderId ?? null,
      });
      res.status(201).json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao importar estudo PGN." });
    }
  });

  app.post("/api/studies/import-lichess", async (req, res) => {
    try {
      const { urlOrId, name, folderId } = req.body || {};
      if (!urlOrId || !String(urlOrId).trim()) {
        return res.status(400).json({ error: "Informe a URL ou ID do estudo do Lichess." });
      }
      const fetched = await fetchLichessStudyPgn(String(urlOrId));
      const created = studyStore.createFromPgn(
        name && String(name).trim() ? String(name).trim() : fetched.name,
        fetched.pgn,
        {
          description: `Importado de ${fetched.sourceUrl}`,
          source: "lichess",
          sourceUrl: fetched.sourceUrl,
          folderId: folderId ?? null,
        }
      );
      res.status(201).json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao importar estudo do Lichess." });
    }
  });

  app.patch("/api/studies/:id/chapters/:chapterId", (req, res) => {
    try {
      const updated = studyStore.updateChapter(
        String(req.params.id || ""),
        String(req.params.chapterId || ""),
        req.body || {}
      );
      if (!updated) return res.status(404).json({ error: "Estudo ou capítulo não encontrado." });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/studies/:id", (req, res) => {
    const ok = studyStore.deleteStudy(String(req.params.id || ""));
    res.json({ ok });
  });

  app.get("/api/repertoires", (_req, res) => {
    try {
      res.json(repertoireStore.listCourses());
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/repertoires/:id", (req, res) => {
    try {
      const course = repertoireStore.getCourse(req.params.id);
      if (!course) return res.status(404).json({ error: "Repertório não encontrado." });
      res.json(course);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/repertoires", (req, res) => {
    try {
      const { name, color = "w", description = "", pgnText = "", source = "manual" } = req.body || {};
      const created = repertoireStore.createCourse({
        name: String(name || ""),
        color: color === "b" ? "b" : "w",
        description: String(description || ""),
        pgnText: String(pgnText || ""),
        source: String(source || "manual"),
      });
      res.status(201).json(created);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/repertoires/:id/merge-pgn", (req, res) => {
    try {
      const { pgnText = "" } = req.body || {};
      const result = repertoireStore.mergePgnIntoCourse(req.params.id, String(pgnText));
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.put("/api/repertoires/:id/progress", (req, res) => {
    try {
      const { updates = {} } = req.body || {};
      const course = repertoireStore.updateProgress(req.params.id, updates);
      res.json(course);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/repertoires/:id/reset-progress", (req, res) => {
    try {
      const course = repertoireStore.resetProgress(req.params.id);
      res.json(course);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/repertoires/:id", (req, res) => {
    try {
      const ok = repertoireStore.deleteCourse(req.params.id);
      if (!ok) return res.status(404).json({ error: "Repertório não encontrado." });
      res.json({ ok: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // === Syzygy 7-piece Endgame Tablebase ===

  app.get("/api/tablebase", async (req, res) => {
    try {
      const fen = String(req.query.fen || "").trim();
      if (!fen) return res.status(400).json({ error: "FEN obrigatório." });
      res.json(await querySyzygyTablebase(fen));
    } catch (err: any) {
      res.status(502).json({ error: err.message || "Syzygy Tablebase indisponível." });
    }
  });

  // === Opening Explorer & Polyglot Books ===

  app.get("/api/explorer", async (req, res) => {
    try {
      const fen = String(req.query.fen || "");
      const source = String(req.query.source || "local");
      const databaseId = String(req.query.databaseId || "__all__");
      const bookId = String(req.query.bookId || "");
      const minElo = req.query.minElo ? Number(req.query.minElo) : 0;
      const yearFrom = req.query.yearFrom ? Number(req.query.yearFrom) : 0;
      const yearTo = req.query.yearTo ? Number(req.query.yearTo) : 0;

      if (!fen) return res.status(400).json({ error: "FEN obrigatório." });

      if (source === "polyglot") return res.json(bookManager.queryBook(bookId, fen));
      if (source === "lichess-masters") {
        return res.json(await queryLichessExplorer(fen, "masters", readSettings().lichessToken));
      }
      if (source === "lichess-online") {
        return res.json(await queryLichessExplorer(fen, "lichess", readSettings().lichessToken));
      }

      const r: ExplorerResponse = await cppCore.queryExplorer(databaseId, fen, {
        minElo,
        yearFrom,
        yearTo,
      });
      const openingName = getOpeningName(fen);
      if (openingName) r.opening = { name: openingName };
      res.json(r);
    } catch (err: any) {
      const code = err?.statusCode === 401 ? 401 : err?.statusCode === 429 ? 429 : 502;
      res.status(code).json({
        error: err.message || "Erro no explorador de aberturas.",
        code: err?.code,
      });
    }
  });

  app.get("/api/books", (_req, res) => {
    res.json(bookManager.listBooks());
  });

  app.post("/api/books/upload", bookUpload.single("file"), (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Envie um arquivo .bin Polyglot." });
    res.status(201).json(bookManager.addBookFromBuffer(req.file.originalname, req.file.buffer));
  });

  // === Online Importers ===

  app.post("/api/import/chesscom", async (req, res) => {
    try {
      const { databaseId, createNewDatabase, newDatabaseName, ...params } = req.body || {};
      const pgns = await fetchChessComGames(params);
      if (pgns.length === 0) {
        return res.json({ imported: 0, skipped: 0, errors: 0, fetched: 0, databaseId });
      }
      let targetDbId = databaseId;
      if (createNewDatabase || !targetDbId) {
        const db = await cppCore.createDatabase(
          newDatabaseName || `Chess.com - ${params.username}`,
          `Partidas importadas do Chess.com (${params.username})`,
          "chess.com"
        );
        targetDbId = db.id;
      }
      const result = await cppCore.importPgnText(String(targetDbId), pgns.join("\n\n"));
      res.json({ ...result, fetched: pgns.length, databaseId: targetDbId });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao importar do Chess.com." });
    }
  });

  app.post("/api/import/lichess", async (req, res) => {
    try {
      const { databaseId, createNewDatabase, newDatabaseName, ...params } = req.body || {};
      const pgnText = await fetchLichessGames(params);
      if (!pgnText.trim()) {
        return res.json({ imported: 0, skipped: 0, errors: 0, fetched: 0, databaseId });
      }
      let targetDbId = databaseId;
      if (createNewDatabase || !targetDbId) {
        const db = await cppCore.createDatabase(
          newDatabaseName || `Lichess - ${params.username}`,
          `Partidas importadas do Lichess (${params.username})`,
          "lichess"
        );
        targetDbId = db.id;
      }
      const result = await cppCore.importPgnText(String(targetDbId), pgnText);
      res.json({ ...result, fetched: result.imported + result.skipped, databaseId: targetDbId });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao importar do Lichess." });
    }
  });

  // === Engines ===

  app.get("/api/engines", (_req, res) => {
    res.json({
      installed: engineManager.listEngines(),
      catalog: ENGINE_CATALOG,
      cpuCores: Math.max(1, os.cpus().length),
    });
  });

  app.post("/api/engines/browse", async (_req, res) => {
    try {
      const picked = await engineManager.openNativeFileDialog(
        "Selecionar Engine de Xadrez UCI (.exe)",
        "Engines UCI (*.exe)|*.exe|Todos os arquivos (*.*)|*.*"
      );
      if (!picked) return res.json({ canceled: true });
      const engine = await engineManager.registerLocalEngine(picked);
      res.json({ canceled: false, engine });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao registrar engine." });
    }
  });

  app.post("/api/engines/browse-option-path", async (req, res) => {
    try {
      const mode = req.body?.mode === "folder" ? "folder" : "file";
      const title = String(req.body?.title || (mode === "folder" ? "Selecionar pasta" : "Selecionar arquivo"));
      const picked =
        mode === "folder"
          ? await engineManager.openNativeFolderDialog(title)
          : await engineManager.openNativeFileDialog(title, "Todos os arquivos (*.*)|*.*");
      if (!picked) return res.json({ canceled: true });
      res.json({ canceled: false, path: picked });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao abrir seletor." });
    }
  });

  app.post("/api/engines/add-path", async (req, res) => {
    try {
      const { path: exePath } = req.body || {};
      if (!exePath) return res.status(400).json({ error: "Caminho do executável é obrigatório." });
      const engine = await engineManager.registerLocalEngine(String(exePath));
      res.json({ engine });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/engines/:id/probe", async (req, res) => {
    try {
      const engine = await engineManager.probeAndRefreshEngine(req.params.id);
      res.json({ engine });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao inspecionar opções UCI." });
    }
  });

  app.put("/api/engines/:id/options", (req, res) => {
    try {
      const customUciOptions = req.body?.customUciOptions || {};
      const engine = engineManager.updateEngineCustomOptions(req.params.id, customUciOptions);
      res.json({ engine });
    } catch (err: any) {
      res.status(400).json({ error: err.message || "Falha ao salvar opções UCI." });
    }
  });

  app.post("/api/engines/download/:catalogId", async (req, res) => {
    try {
      const catalogId = req.params.catalogId;
      const engine = await engineManager.downloadCatalogEngine(catalogId, (progress) => {
        broadcastWs({ type: "engine-download-progress", catalogId, ...progress });
      });
      res.json({ engine });
    } catch (err: any) {
      broadcastWs({
        type: "engine-download-progress",
        catalogId: req.params.catalogId,
        stage: "error",
        percent: 0,
        message: err.message || "Erro no download",
      });
      res.status(400).json({ error: err.message || "Erro ao baixar engine." });
    }
  });

  app.delete("/api/engines/:id", (req, res) => {
    res.json({ ok: engineManager.removeEngine(req.params.id) });
  });

  // === Hybrid Move Coach AI (Gemini / OpenAI / Claude / Groq / DeepSeek / Ollama / LM Studio) ===

  // Server-side cache + deduplication + strict 1-at-a-time semaphore so coach probes NEVER spawn parallel Stockfish storms!
  const coachProbeCache = new Map<string, { available: boolean; lines: any[] }>();
  const coachProbeInFlight = new Map<string, Promise<{ available: boolean; lines: any[] }>>();
  let coachProbeLock: Promise<void> = Promise.resolve();

  const runSerializedCoachProbe = <T,>(fn: () => Promise<T>): Promise<T> => {
    const prev = coachProbeLock;
    let release!: () => void;
    coachProbeLock = new Promise<void>((r) => {
      release = r;
    });
    return prev.then(fn).finally(() => release());
  };

  const probeStockfishForCoach = async (
    fen: string,
    multiPv = 2,
    movetimeMs = 380,
    engineId?: string
  ): Promise<{ available: boolean; lines: any[] }> => {
    const safeMultiPv = Math.max(1, Math.min(3, Number(multiPv) || 2));
    const safeMovetime = Math.max(200, Math.min(1800, Number(movetimeMs) || 380));
    const settings = readSettings();
    const targetId = engineId || settings.reportSettings?.engineId || settings.activeEngineId;
    let eng = targetId ? engineManager.getEngine(targetId) : undefined;
    if (!eng || eng.type !== "native-uci") {
      // Fallback to any installed native UCI engine on this computer for ultra-strong tool verification!
      eng = engineManager.listEngines().find((e) => e.type === "native-uci" && e.installed);
    }
    if (!eng || eng.type !== "native-uci") {
      return { available: false, lines: [] };
    }

    const cacheKey = `${eng.id}|${fen}|${safeMultiPv}`;
    const cached = coachProbeCache.get(cacheKey);
    if (cached) return cached;

    const existing = coachProbeInFlight.get(cacheKey);
    if (existing) return existing;

    const engId = eng.id;
    const task = runSerializedCoachProbe(async () => {
      try {
        const batch = await engineManager.analyzePositionsBatch(
          engId,
          [fen],
          {
            depth: 0,
            movetimeMs: safeMovetime,
            multiPv: safeMultiPv,
            threads: Math.min(2, settings.engineThreads || 2),
            hash: Math.min(64, settings.engineHashMb || 64),
          },
          undefined,
          `coach_tool_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
        );
        const result = { available: true, lines: batch[0] || [] };
        if (result.lines.length > 0) {
          if (coachProbeCache.size >= 400) {
            const firstKey = coachProbeCache.keys().next().value;
            if (firstKey) coachProbeCache.delete(firstKey);
          }
          coachProbeCache.set(cacheKey, result);
        }
        return result;
      } catch {
        return { available: false, lines: [] };
      }
    }).finally(() => {
      coachProbeInFlight.delete(cacheKey);
    });

    coachProbeInFlight.set(cacheKey, task);
    return task;
  };

  app.post("/api/coach/explain", async (req, res) => {
    try {
      const { config, dossier, lang } = req.body || {};
      if (!config || !dossier) {
        return res.status(400).json({ error: "Parâmetros inválidos para explicação." });
      }
      const result = await generateAiMoveExplanation(
        config,
        dossier,
        lang === "en" ? "en" : "pt",
        probeStockfishForCoach
      );
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Erro ao consultar IA do Professor." });
    }
  });

  app.post("/api/coach/chat", async (req, res) => {
    try {
      const { config, dossier, history, question, candidateAnalysis, lang } = req.body || {};
      if (!config || !dossier || !question) {
        return res.status(400).json({ error: "Parâmetros inválidos para chat com o Professor." });
      }
      const result = await generateAiCoachChatReply({
        config,
        dossier,
        history: Array.isArray(history) ? history : [],
        question: String(question),
        candidateAnalysis,
        lang: lang === "en" ? "en" : "pt",
        probeStockfish: probeStockfishForCoach,
      });
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Erro no chat com o Professor." });
    }
  });

  app.post("/api/coach/test", async (req, res) => {
    try {
      const { config, lang } = req.body || {};
      if (!config) return res.status(400).json({ error: "Configuração ausente." });
      const result = await testCoachAiConnection(config, lang === "en" ? "en" : "pt");
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ ok: false, latencyMs: 0, error: err?.message || "Falha no teste." });
    }
  });

  app.post("/api/coach/models", async (req, res) => {
    try {
      const { config } = req.body || {};
      if (!config) return res.status(400).json({ error: "Configuração ausente." });
      const result = await listProviderModels(config);
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ ok: false, models: [], error: err?.message || "Falha ao listar modelos." });
    }
  });

  app.get("/api/coach/ollama/status", async (req, res) => {
    const baseUrl = typeof req.query.baseUrl === "string" ? req.query.baseUrl : undefined;
    const status = await inspectOllamaServer(baseUrl);
    res.json(status);
  });

  app.post("/api/coach/ollama/pull", (req, res) => {
    const { baseUrl, model } = req.body || {};
    if (!model || typeof model !== "string") {
      return res.status(400).json({ error: "Informe o nome do modelo Ollama (ex.: qwen2.5:3b)." });
    }
    const job = startOllamaModelPull(baseUrl, model.trim());
    res.json(job);
  });

  app.get("/api/coach/ollama/pull/:jobId", (req, res) => {
    const job = getOllamaPullJob(req.params.jobId);
    if (!job) return res.status(404).json({ error: "Job de download não encontrado." });
    res.json(job);
  });

  app.post("/api/coach/probe-fen", async (req, res) => {
    try {
      const { fen, engineId, movetimeMs, multiPv } = req.body || {};
      if (!fen || typeof fen !== "string") {
        return res.status(400).json({ error: "FEN inválido." });
      }
      const result = await probeStockfishForCoach(
        fen,
        Number(multiPv) || 2,
        Math.max(200, Math.min(2000, Number(movetimeMs) || 420)),
        typeof engineId === "string" ? engineId : undefined
      );
      res.json(result);
    } catch (err: any) {
      res.json({ available: false, lines: [], error: err?.message });
    }
  });

  // === App Version & Update Check (Web / Non-Electron fallback) ===

  app.get("/api/app/update-check", async (_req, res) => {
    try {
      let currentVersion = "1.4.0";
      try {
        const pkgPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "package.json");
        if (fs.existsSync(pkgPath)) {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
          if (pkg?.version) currentVersion = String(pkg.version);
        }
      } catch {}

      const ghRes = await fetch("https://api.github.com/repos/notasonline/Basychess/releases/latest", {
        headers: {
          "User-Agent": `BasyChess/${currentVersion}`,
          Accept: "application/vnd.github+json",
        },
        signal: AbortSignal.timeout(15000),
      });
      if (!ghRes.ok) {
        return res.status(502).json({ error: `GitHub Releases HTTP ${ghRes.status}` });
      }
      const rel = (await ghRes.json()) as any;
      const latestVersion = String(rel.tag_name || "").replace(/^v/i, "") || currentVersion;
      const parseV = (v: string) =>
        v.replace(/^v/i, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
      const a = parseV(latestVersion);
      const b = parseV(currentVersion);
      let hasUpdate = false;
      for (let i = 0; i < 3; i++) {
        if ((a[i] || 0) > (b[i] || 0)) { hasUpdate = true; break; }
        if ((a[i] || 0) < (b[i] || 0)) { hasUpdate = false; break; }
      }
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const winAsset = assets.find((x: any) => /setup.*\.exe$/i.test(x.name)) || assets[0] || null;
      res.json({
        currentVersion,
        latestVersion,
        hasUpdate,
        releaseName: String(rel.name || `BasyChess v${latestVersion}`),
        releaseNotes: String(rel.body || "").trim(),
        publishedAt: String(rel.published_at || ""),
        releaseUrl: String(rel.html_url || "https://github.com/notasonline/Basychess/releases/latest"),
        installMode: "web",
        assetName: winAsset?.name || null,
        assetSizeBytes: Number(winAsset?.size || 0),
        assetDownloadUrl: winAsset?.browser_download_url || null,
        checkedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "Falha ao verificar atualizações." });
    }
  });

  // === Static Client ===

  if (fs.existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/ws")) return next();
      res.sendFile(path.join(CLIENT_DIST, "index.html"));
    });
  }

  // === HTTP + WebSocket ===

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });
  const wsClients = new Set<WebSocket>();

  function broadcastWs(payload: unknown): void {
    const msg = JSON.stringify(payload);
    for (const ws of wsClients) {
      if (ws.readyState === WebSocket.OPEN) ws.send(msg);
    }
  }

  wss.on("connection", (ws) => {
    wsClients.add(ws);

    ws.on("message", async (raw) => {
      try {
        const msg = JSON.parse(raw.toString("utf8"));

        if (msg.type === "uci-start") {
          const slot: EngineSlot = msg.slot === "secondary" ? "secondary" : "primary";
          engineManager.startLiveAnalysis(
            msg.engineId,
            msg.fen,
            {
              threads: msg.threads,
              hash: msg.hash,
              multiPv: msg.multiPv,
              depth: msg.depth,
            },
            (lines) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "uci-lines", slot, fen: msg.fen, lines }));
              }
            },
            slot
          );
        } else if (msg.type === "uci-stop") {
          const slot: EngineSlot | undefined =
            msg.slot === "primary" || msg.slot === "secondary" ? msg.slot : undefined;
          engineManager.stopAnalysis(true, slot);
        } else if (msg.type === "uci-batch-cancel") {
          engineManager.cancelBatchReport(msg.requestId);
        } else if (msg.type === "uci-play-cancel") {
          engineManager.cancelPlayMove(msg.requestId);
        } else if (msg.type === "uci-play-move") {
          const { requestId, engineId, fen, maxStrength, elo, movetimeMs, threads, hash } = msg;
          try {
            const res = await engineManager.playSingleMove(
              engineId,
              fen,
              {
                maxStrength: Boolean(maxStrength),
                elo: Number(elo || 1500),
                movetimeMs: Number(movetimeMs || 650),
                threads: Number(threads || 2),
                hash: Number(hash || 128),
              },
              requestId
            );
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "uci-play-result", requestId, ...res }));
            }
          } catch (err: any) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: "uci-play-error",
                  requestId,
                  error: err.message || "Falha ao calcular lance da engine.",
                })
              );
            }
          }
        } else if (msg.type === "uci-batch-report") {
          const { requestId, engineId, fens, depth, movetimeMs, multiPv, threads, hash } = msg;
          try {
            const allLines = await engineManager.analyzePositionsBatch(
              engineId,
              fens,
              { depth, movetimeMs, multiPv, threads, hash },
              (done, total) => {
                if (ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: "uci-batch-progress", requestId, done, total }));
                }
              },
              requestId
            );
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: "uci-batch-done", requestId, results: allLines }));
            }
          } catch (err: any) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: "uci-batch-error",
                  requestId,
                  error: err.message || "Falha na análise com engine nativa.",
                })
              );
            }
          }
        }
      } catch (err: any) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "error", message: err.message }));
        }
      }
    });

    ws.on("close", () => {
      wsClients.delete(ws);
      if (wsClients.size === 0) engineManager.stopAnalysis();
    });
  });

  const desiredPort = options.port ?? Number(process.env.PORT || 4780);

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(desiredPort, "127.0.0.1", () => {
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : desiredPort;
      console.log(`BasyChess C++20 Server listening on http://127.0.0.1:${actualPort}`);
      resolve({
        server,
        port: actualPort,
        close: async () => {
          engineManager.stopAnalysis();
          await cppCore.close();
          wss.close();
          server.closeAllConnections?.();
          await new Promise<void>((res) => server.close(() => res()));
        },
      });
    });
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  void startBasychessServer();
}
