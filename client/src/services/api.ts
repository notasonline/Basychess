import type {
  AppLanguage,
  AppSettings,
  AppUpdateInfo,
  CoachAiSettings,
  CoachBoardVisuals,
  CoachChatMessage,
  CoachPositionDossier,
  DatabaseInfo,
  EngineCatalogItem,
  EngineInfo,
  EngineLine,
  ExplorerResponse,
  FullGame,
  GameFilter,
  PaginatedGames,
  PlayerDuplicateGroup,
  PlayerProfile,
  PlayerRenameResult,
  PlayerSummary,
  PlayerTitleMode,
  PublicCatalogBroadcast,
  PublicCatalogResponse,
  PublicDownloadJobStatus,
  PublicDownloadRequest,
  RepertoireCourseFull,
  RepertoireCourseSummary,
  RepertoirePositionProgress,
  StudyBookDetail,
  StudyBookSummary,
  StudyFolder,
  TablebaseResponse,
} from "@basychess/shared";

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `Erro HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {}
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Settings
  getSettings: () => req<AppSettings>("/api/settings"),
  saveSettings: (s: Partial<AppSettings>) =>
    req<AppSettings>("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(s),
    }),

  // Databases
  listDatabases: () => req<DatabaseInfo[]>("/api/databases"),
  createDatabase: (name: string, description = "") =>
    req<DatabaseInfo>("/api/databases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    }),
  renameDatabase: (id: string, name: string, description?: string) =>
    req<DatabaseInfo>(`/api/databases/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    }),
  deleteDatabase: (id: string) =>
    req<{ ok: boolean }>(`/api/databases/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  revealDatabase: (id: string) =>
    req<{ ok: boolean; path: string }>(`/api/databases/${encodeURIComponent(id)}/reveal`, {
      method: "POST",
    }),
  downloadDatabaseBackup: async (id: string, name: string) => {
    const res = await fetch(`/api/databases/${encodeURIComponent(id)}/backup`);
    if (!res.ok) throw new Error("Falha ao gerar backup .basy.zip.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safe = name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 50) || id;
    a.href = url;
    a.download = `${safe}.basy.zip`;
    a.click();
    URL.revokeObjectURL(url);
  },
  restoreDatabaseBackup: async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return req<DatabaseInfo>("/api/databases/restore-backup", {
      method: "POST",
      body: fd,
    });
  },
  compactDatabaseStorage: () =>
    req<{ sizeBeforeBytes: number; sizeAfterBytes: number }>("/api/databases/compact", {
      method: "POST",
    }),
  migrateDatabaseToCpp: (id: string) =>
    req<{ jobId: string; newDatabaseId: string; streaming: boolean }>(
      `/api/databases/${encodeURIComponent(id)}/migrate-to-cpp`,
      { method: "POST" }
    ),
  getEngineStatus: () =>
    req<{ available: boolean; engine: string; version?: string; threads: number }>("/api/engine-status"),
  createDatabaseFromFilter: (name: string, description: string, filter: GameFilter) =>
    req<{ database: DatabaseInfo; copied: number }>("/api/databases/from-filter", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description, filter }),
    }),
  appendFilteredToDatabase: (targetDatabaseId: string, filter: GameFilter, skipDuplicates = true) =>
    req<{ database: DatabaseInfo; added: number; skipped: number }>(
      `/api/databases/${encodeURIComponent(targetDatabaseId)}/append-from-filter`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filter, skipDuplicates }),
      }
    ),
  browseImportFile: () =>
    req<{ canceled: boolean; filePath?: string; fileName?: string; sizeBytes?: number }>(
      "/api/databases/browse-import-file",
      { method: "POST" }
    ),
  importPathStreaming: (
    databaseId: string,
    filePath: string,
    options: {
      skipDuplicates?: boolean;
      maxIndexPlies?: number;
      megaBaseMode?: boolean;
      minElo?: number | null;
      minYear?: number | null;
      maxGames?: number | null;
    } = {}
  ) =>
    req<{ jobId: string; streaming: boolean }>(
      `/api/databases/${encodeURIComponent(databaseId)}/import-path`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filePath, ...options }),
      }
    ),
  cancelImportJob: (jobId: string) =>
    req<{ ok: boolean }>(`/api/import-jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: "POST",
    }),

  // Import / Export
  importText: (databaseId: string, text: string, format = "pgn", skipDuplicates = true) =>
    req<{ imported: number; skipped: number; errors: number; gameIds?: number[] }>(
      `/api/databases/${encodeURIComponent(databaseId)}/import-text`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, format, skipDuplicates }),
      }
    ),
  importFile: async (
    databaseId: string,
    file: File,
    skipDuplicates = true,
    maxIndexPlies = 60
  ) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("skipDuplicates", String(skipDuplicates));
    fd.append("maxIndexPlies", String(maxIndexPlies));
    return req<{ jobId: string; streaming: boolean }>(
      `/api/databases/${encodeURIComponent(databaseId)}/import-file`,
      { method: "POST", body: fd }
    );
  },
  exportGames: async (filter: GameFilter, format: "pgn" | "json" | "csv" | "fen") => {
    const res = await fetch("/api/databases/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filter, format }),
    });
    if (!res.ok) throw new Error("Falha ao exportar base.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `basychess-export.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  },

  // Games
  queryGames: (filter: GameFilter) =>
    req<PaginatedGames>("/api/games/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(filter),
    }),
  getGame: (id: number) => req<FullGame>(`/api/games/${id}`),
  saveGame: (payload: {
    databaseId: string;
    pgn: string;
    gameId?: number;
    reportJson?: string | null;
    whiteAccuracy?: number | null;
    blackAccuracy?: number | null;
  }) =>
    req<FullGame>("/api/games", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  deleteGame: (id: number) =>
    req<{ ok: boolean }>(`/api/games/${id}`, { method: "DELETE" }),
  deleteGames: (gameIds: number[]) =>
    req<{ deleted: number; deletedIds: number[] }>("/api/games/batch-delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameIds }),
    }),
  restoreGames: (gameIds: number[]) =>
    req<{ restored: number; restoredIds: number[] }>("/api/games/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameIds }),
    }),
  copyGame: (id: number, targetDatabaseId: string) =>
    req<FullGame>(`/api/games/${id}/copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetDatabaseId }),
    }),

  // Players
  searchPlayers: (params: {
    databaseId: string;
    q?: string;
    minElo?: number;
    titles?: string[];
  }) => {
    const qs = new URLSearchParams({ databaseId: params.databaseId });
    if (params.q) qs.set("q", params.q);
    if (params.minElo) qs.set("minElo", String(params.minElo));
    if (params.titles?.length) qs.set("titles", params.titles.join(","));
    return req<PlayerSummary[]>(`/api/players?${qs.toString()}`);
  },
  getPlayerProfile: (databaseId: string, name: string, yearFrom?: number) => {
    const qs = new URLSearchParams({ databaseId, name });
    if (yearFrom && yearFrom > 0) qs.set("yearFrom", String(yearFrom));
    return req<PlayerProfile>(`/api/players/profile?${qs.toString()}`);
  },
  findDuplicatePlayers: (databaseId: string, q = "", limit = 80) => {
    const qs = new URLSearchParams({ databaseId, limit: String(limit) });
    if (q) qs.set("q", q);
    return req<PlayerDuplicateGroup[]>(`/api/players/duplicates?${qs.toString()}`);
  },
  renamePlayers: (
    databaseId: string,
    oldNames: string[],
    newName: string,
    titleMode: PlayerTitleMode = "keep",
    newTitle = ""
  ) =>
    req<PlayerRenameResult>("/api/players/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ databaseId, oldNames, newName, titleMode, newTitle }),
    }),

  // Syzygy 7-piece Tablebase
  queryTablebase: (fen: string) =>
    req<TablebaseResponse>(`/api/tablebase?fen=${encodeURIComponent(fen)}`),

  // Opening Repertoires & SRS Trainer
  listRepertoires: () => req<RepertoireCourseSummary[]>("/api/repertoires"),
  getRepertoire: (id: string) =>
    req<RepertoireCourseFull>(`/api/repertoires/${encodeURIComponent(id)}`),
  createRepertoire: (payload: {
    name: string;
    color: "w" | "b";
    description?: string;
    pgnText: string;
    source?: string;
  }) =>
    req<RepertoireCourseFull>("/api/repertoires", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  mergeRepertoirePgn: (id: string, pgnText: string) =>
    req<{ course: RepertoireCourseFull; gamesMerged: number }>(
      `/api/repertoires/${encodeURIComponent(id)}/merge-pgn`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pgnText }),
      }
    ),
  updateRepertoireProgress: (
    id: string,
    updates: Record<string, RepertoirePositionProgress>
  ) =>
    req<RepertoireCourseFull>(`/api/repertoires/${encodeURIComponent(id)}/progress`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updates }),
    }),
  resetRepertoireProgress: (id: string) =>
    req<RepertoireCourseFull>(`/api/repertoires/${encodeURIComponent(id)}/reset-progress`, {
      method: "POST",
    }),
  deleteRepertoire: (id: string) =>
    req<{ ok: boolean }>(`/api/repertoires/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // Explorer & Books
  queryExplorer: (params: {
    fen: string;
    source: "local" | "polyglot" | "lichess-masters" | "lichess-online";
    databaseId?: string;
    bookId?: string;
    minElo?: number;
    yearFrom?: number;
    yearTo?: number;
  }) => {
    const qs = new URLSearchParams({ fen: params.fen, source: params.source });
    if (params.databaseId) qs.set("databaseId", params.databaseId);
    if (params.bookId) qs.set("bookId", params.bookId);
    if (params.minElo) qs.set("minElo", String(params.minElo));
    if (params.yearFrom) qs.set("yearFrom", String(params.yearFrom));
    if (params.yearTo) qs.set("yearTo", String(params.yearTo));
    return req<ExplorerResponse>(`/api/explorer?${qs.toString()}`);
  },
  listBooks: () => req<Array<{ id: string; name: string; sizeBytes: number }>>("/api/books"),
  uploadBook: async (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return req<{ id: string; name: string; sizeBytes: number }>("/api/books/upload", {
      method: "POST",
      body: fd,
    });
  },

  // Online Importers
  importChessCom: (body: any) =>
    req<{ imported: number; skipped: number; fetched: number; databaseId: string }>(
      "/api/import/chesscom",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    ),
  importLichess: (body: any) =>
    req<{ imported: number; skipped: number; fetched: number; databaseId: string }>(
      "/api/import/lichess",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    ),

  // Public Databases Catalog
  getPublicDatabasesCatalog: (refresh = false) =>
    req<PublicCatalogResponse>(`/api/public-databases/catalog${refresh ? "?refresh=1" : ""}`),
  searchPublicBroadcasts: (q: string) =>
    req<PublicCatalogBroadcast[]>(`/api/public-databases/broadcasts/search?q=${encodeURIComponent(q)}`),
  startPublicDatabaseDownload: (body: PublicDownloadRequest) =>
    req<PublicDownloadJobStatus>("/api/public-databases/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  getPublicDownloadJob: (jobId: string) =>
    req<PublicDownloadJobStatus>(`/api/public-databases/jobs/${encodeURIComponent(jobId)}`),
  cancelPublicDownloadJob: (jobId: string) =>
    req<{ ok: boolean }>(`/api/public-databases/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: "POST",
    }),

  // Dedicated Studies & PGN Books + Folders
  listStudyFolders: () => req<StudyFolder[]>("/api/study-folders"),
  createStudyFolder: (name: string, color?: string) =>
    req<StudyFolder>("/api/study-folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color }),
    }),
  updateStudyFolder: (id: string, patch: { name?: string; color?: string }) =>
    req<StudyFolder>(`/api/study-folders/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),
  deleteStudyFolder: (id: string) =>
    req<{ ok: boolean }>(`/api/study-folders/${encodeURIComponent(id)}`, { method: "DELETE" }),
  reorderStudyFolders: (orderedIds: string[]) =>
    req<StudyFolder[]>("/api/study-folders/reorder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds }),
    }),
  listStudies: () => req<StudyBookSummary[]>("/api/studies"),
  getStudy: (id: string) => req<StudyBookDetail>(`/api/studies/${encodeURIComponent(id)}`),
  updateStudy: (id: string, patch: { name?: string; description?: string; folderId?: string | null }) =>
    req<StudyBookDetail>(`/api/studies/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),
  reorderStudies: (orderedIds: string[]) =>
    req<StudyBookSummary[]>("/api/studies/reorder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds }),
    }),
  importStudyPgn: (name: string, pgn: string, description = "", folderId?: string | null) =>
    req<StudyBookDetail>("/api/studies/import-pgn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, pgn, description, folderId: folderId ?? null }),
    }),
  importLichessStudy: (urlOrId: string, name?: string, folderId?: string | null) =>
    req<StudyBookDetail>("/api/studies/import-lichess", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ urlOrId, name, folderId: folderId ?? null }),
    }),
  updateStudyChapter: (
    studyId: string,
    chapterId: string,
    patch: { completed?: boolean; pgn?: string; title?: string }
  ) =>
    req<StudyBookDetail>(
      `/api/studies/${encodeURIComponent(studyId)}/chapters/${encodeURIComponent(chapterId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }
    ),
  deleteStudy: (id: string) =>
    req<{ ok: boolean }>(`/api/studies/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Engines
  listEngines: () =>
    req<{ installed: EngineInfo[]; catalog: EngineCatalogItem[]; cpuCores?: number }>("/api/engines"),
  browseLocalEngine: () =>
    req<{ canceled: boolean; engine?: EngineInfo }>("/api/engines/browse", {
      method: "POST",
    }),
  browseOptionPath: (mode: "file" | "folder", title?: string) =>
    req<{ canceled: boolean; path?: string }>("/api/engines/browse-option-path", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, title }),
    }),
  addEnginePath: (path: string) =>
    req<{ engine: EngineInfo }>("/api/engines/add-path", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    }),
  probeEngineOptions: (id: string) =>
    req<{ engine: EngineInfo }>(`/api/engines/${encodeURIComponent(id)}/probe`, {
      method: "POST",
    }),
  updateEngineOptions: (
    id: string,
    customUciOptions: Record<string, string | number | boolean>
  ) =>
    req<{ engine: EngineInfo }>(`/api/engines/${encodeURIComponent(id)}/options`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customUciOptions }),
    }),
  downloadCatalogEngine: (catalogId: string) =>
    req<{ engine: EngineInfo }>(`/api/engines/download/${encodeURIComponent(catalogId)}`, {
      method: "POST",
    }),
  removeEngine: (id: string) =>
    req<{ ok: boolean }>(`/api/engines/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  // App Updates (fallback when running in browser mode)
  checkAppUpdates: () => req<AppUpdateInfo>("/api/app/update-check"),

  // Hybrid Coach AI (Professor)
  coachExplainMove: (config: CoachAiSettings, dossier: CoachPositionDossier, lang: AppLanguage) =>
    req<{
      text: string;
      visuals: CoachBoardVisuals;
      toolsUsed: string[];
      factChecked: boolean;
      factCorrected: boolean;
      provider: string;
      model: string;
    }>("/api/coach/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config, dossier, lang }),
    }),
  coachChat: (payload: {
    config: CoachAiSettings;
    dossier: CoachPositionDossier;
    history: CoachChatMessage[];
    question: string;
    candidateAnalysis?: {
      san: string;
      evalBeforeText: string;
      evalAfterText: string;
      replyLineText?: string;
      bestMoveSan?: string;
      offlineHeadline: string;
      offlineSummary: string;
      offlineDetail?: string;
      sequenceNarrative?: string;
      afterFen?: string;
      replyMovie?: string[];
    };
    lang: AppLanguage;
  }) =>
    req<{
      reply: string;
      visuals: CoachBoardVisuals;
      toolsUsed: string[];
      factChecked: boolean;
      factCorrected: boolean;
      provider: string;
      model: string;
    }>("/api/coach/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),
  coachTestConnection: (config: CoachAiSettings, lang: AppLanguage) =>
    req<{ ok: boolean; latencyMs: number; sample?: string; error?: string }>("/api/coach/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config, lang }),
    }),
  coachListModels: (config: CoachAiSettings) =>
    req<{ ok: boolean; models: Array<{ id: string; label: string }>; error?: string }>("/api/coach/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config }),
    }),
  coachOllamaStatus: (baseUrl?: string) =>
    req<{
      running: boolean;
      baseUrl: string;
      models: Array<{ name: string; sizeBytes: number; modifiedAt?: string }>;
      error?: string;
    }>(`/api/coach/ollama/status${baseUrl ? `?baseUrl=${encodeURIComponent(baseUrl)}` : ""}`),
  coachOllamaPull: (baseUrl: string | undefined, model: string) =>
    req<{
      jobId: string;
      model: string;
      status: string;
      percent: number;
      completedBytes: number;
      totalBytes: number;
      done: boolean;
      error?: string;
    }>("/api/coach/ollama/pull", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl, model }),
    }),
  coachOllamaPullStatus: (jobId: string) =>
    req<{
      jobId: string;
      model: string;
      status: string;
      percent: number;
      completedBytes: number;
      totalBytes: number;
      done: boolean;
      error?: string;
    }>(`/api/coach/ollama/pull/${encodeURIComponent(jobId)}`),
  coachProbeFen: (fen: string, engineId?: string, movetimeMs = 420, multiPv = 2) =>
    req<{ available: boolean; lines: EngineLine[]; error?: string }>("/api/coach/probe-fen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fen, engineId, movetimeMs, multiPv }),
    }),
};

export function getWsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws`;
}
