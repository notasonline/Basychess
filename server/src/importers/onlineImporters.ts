import {
  ExplorerMove,
  ExplorerResponse,
  TablebaseResponse,
  getOpeningName,
} from "@basychess/shared";

export interface ChessComImportParams {
  username: string;
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string;   // YYYY-MM-DD
  timeClasses?: string[]; // bullet, blitz, rapid, daily
  ratedOnly?: boolean;
  color?: "all" | "white" | "black";
  maxGames?: number;
}

export interface LichessImportParams {
  username: string;
  dateFrom?: string;
  dateTo?: string;
  perfTypes?: string[]; // bullet, blitz, rapid, classical, correspondence
  ratedOnly?: boolean;
  color?: "all" | "white" | "black";
  maxGames?: number;
  token?: string;
}

function parseDateBound(d?: string, endOfDay = false): number | null {
  if (!d) return null;
  const dt = new Date(endOfDay ? `${d}T23:59:59Z` : `${d}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) ? null : dt.getTime();
}

export async function fetchChessComGames(params: ChessComImportParams): Promise<string[]> {
  const user = params.username.trim().toLowerCase();
  if (!user) throw new Error("Informe o nome de usuário do Chess.com.");

  const archivesRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`,
    {
      headers: { "User-Agent": "Basychess/1.0 (local chess database)" },
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!archivesRes.ok) {
    throw new Error(
      archivesRes.status === 404
        ? `Usuário "${params.username}" não encontrado no Chess.com.`
        : `Erro na API do Chess.com (${archivesRes.status}).`
    );
  }

  const { archives = [] } = (await archivesRes.json()) as { archives: string[] };
  const fromMs = parseDateBound(params.dateFrom, false);
  const toMs = parseDateBound(params.dateTo, true);
  const maxGames = params.maxGames && params.maxGames > 0 ? params.maxGames : 500;

  // Filter monthly archive URLs (.../YYYY/MM) newest first
  const matchingArchives = archives
    .filter((url) => {
      const m = url.match(/\/(\d{4})\/(\d{2})$/);
      if (!m) return true;
      const y = parseInt(m[1], 10);
      const mo = parseInt(m[2], 10);
      const monthStart = Date.UTC(y, mo - 1, 1);
      const monthEnd = Date.UTC(y, mo, 0, 23, 59, 59);
      if (fromMs && monthEnd < fromMs) return false;
      if (toMs && monthStart > toMs) return false;
      return true;
    })
    .reverse();

  const pgns: string[] = [];
  const timeSet =
    params.timeClasses && params.timeClasses.length > 0
      ? new Set(params.timeClasses.map((t) => t.toLowerCase()))
      : null;

  for (const archiveUrl of matchingArchives) {
    if (pgns.length >= maxGames) break;
    const res = await fetch(archiveUrl, {
      headers: { "User-Agent": "Basychess/1.0" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) continue;
    const data = (await res.json()) as { games?: any[] };
    const games = (data.games || []).reverse();

    for (const g of games) {
      if (pgns.length >= maxGames) break;
      if (!g.pgn) continue;
      if (g.rules && g.rules !== "chess") continue;
      if (params.ratedOnly && !g.rated) continue;
      if (timeSet && g.time_class && !timeSet.has(String(g.time_class).toLowerCase())) continue;

      const endTimeMs = g.end_time ? g.end_time * 1000 : null;
      if (endTimeMs) {
        if (fromMs && endTimeMs < fromMs) continue;
        if (toMs && endTimeMs > toMs) continue;
      }

      if (params.color === "white" && String(g.white?.username || "").toLowerCase() !== user) continue;
      if (params.color === "black" && String(g.black?.username || "").toLowerCase() !== user) continue;

      pgns.push(g.pgn);
    }
  }

  return pgns;
}

export async function fetchLichessGames(params: LichessImportParams): Promise<string> {
  const user = params.username.trim();
  if (!user) throw new Error("Informe o nome de usuário do Lichess.");

  const url = new URL(`https://lichess.org/api/games/user/${encodeURIComponent(user)}`);
  url.searchParams.set("opening", "true");
  url.searchParams.set("clocks", "true");
  url.searchParams.set("evals", "true");
  url.searchParams.set("tags", "true");
  url.searchParams.set("perfType", params.perfTypes?.length ? params.perfTypes.join(",") : "bullet,blitz,rapid,classical,correspondence");

  const fromMs = parseDateBound(params.dateFrom, false);
  const toMs = parseDateBound(params.dateTo, true);
  if (fromMs) url.searchParams.set("since", String(fromMs));
  if (toMs) url.searchParams.set("until", String(toMs));
  if (params.ratedOnly) url.searchParams.set("rated", "true");
  if (params.color && params.color !== "all") url.searchParams.set("color", params.color);
  if (params.maxGames && params.maxGames > 0) url.searchParams.set("max", String(params.maxGames));

  const headers: Record<string, string> = {
    Accept: "application/x-chess-pgn",
    "User-Agent": "Basychess/1.0",
  };
  if (params.token && params.token.trim()) {
    headers.Authorization = `Bearer ${params.token.trim()}`;
  }

  const res = await fetch(url.toString(), {
    headers,
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    throw new Error(
      res.status === 404
        ? `Usuário "${user}" não encontrado no Lichess.`
        : `Erro na API do Lichess (${res.status}).`
    );
  }

  return await res.text();
}

// === Lichess Opening Explorer Proxy with small LRU cache ===

const explorerCache = new Map<string, { ts: number; data: ExplorerResponse }>();

export async function queryLichessExplorer(
  fen: string,
  mode: "masters" | "lichess",
  token?: string
): Promise<ExplorerResponse> {
  const cleanToken = token?.trim() || "";
  const cacheKey = `${mode}:${cleanToken ? "auth" : "anon"}:${fen}`;
  const cached = explorerCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
    return cached.data;
  }

  const endpoint =
    mode === "masters"
      ? `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}&topGames=8`
      : `https://explorer.lichess.ovh/lichess?variant=standard&fen=${encodeURIComponent(fen)}&ratings=2000,2200,2500&speeds=blitz,rapid,classical&topGames=6`;

  const headers: Record<string, string> = {
    "User-Agent": "BasyChess/2.0",
    Accept: "application/json",
  };
  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
  }

  const res = await fetch(endpoint, {
    headers,
    signal: AbortSignal.timeout(12000),
  });

  if (res.status === 401) {
    const err: any = new Error(
      cleanToken
        ? "Token do Lichess inválido ou expirado (401). Gere um novo token gratuito no Lichess."
        : "LICHESS_TOKEN_REQUIRED: O Lichess agora exige um token pessoal gratuito para consultar a base Lichess 2000+."
    );
    err.statusCode = 401;
    err.code = "LICHESS_TOKEN_REQUIRED";
    throw err;
  }
  if (res.status === 429) {
    const err: any = new Error("Limite temporário do Lichess Explorer atingido (429). Aguarde alguns segundos.");
    err.statusCode = 429;
    throw err;
  }
  if (!res.ok) {
    throw new Error(`Lichess Explorer indisponível (${res.status})`);
  }

  const raw = (await res.json()) as any;
  const moves: ExplorerMove[] = (raw.moves || []).map((m: any) => ({
    san: m.san,
    uci: m.uci,
    games: Number(m.white || 0) + Number(m.draws || 0) + Number(m.black || 0),
    whiteWins: Number(m.white || 0),
    draws: Number(m.draws || 0),
    blackWins: Number(m.black || 0),
    avgElo: m.averageRating ?? null,
    lastYear: null,
  }));

  const whiteWins = Number(raw.white || 0);
  const draws = Number(raw.draws || 0);
  const blackWins = Number(raw.black || 0);
  const openingName = raw.opening?.name || getOpeningName(fen);

  const response: ExplorerResponse = {
    source: mode === "masters" ? "lichess-masters" : "lichess-online",
    fen,
    opening: openingName ? { eco: raw.opening?.eco, name: openingName } : undefined,
    totalGames: whiteWins + draws + blackWins,
    whiteWins,
    draws,
    blackWins,
    moves,
  };

  if (explorerCache.size > 300) {
    const firstKey = explorerCache.keys().next().value;
    if (firstKey) explorerCache.delete(firstKey);
  }
  explorerCache.set(cacheKey, { ts: Date.now(), data: response });
  return response;
}

// === Syzygy 7-piece Endgame Tablebase Proxy (free Lichess API, 0 MB disk) ===

const tablebaseCache = new Map<string, { ts: number; data: TablebaseResponse }>();

export async function querySyzygyTablebase(fen: string): Promise<TablebaseResponse> {
  const cached = tablebaseCache.get(fen);
  if (cached && Date.now() - cached.ts < 10 * 60 * 1000) {
    return cached.data;
  }

  const endpoint = `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`;
  const res = await fetch(endpoint, {
    headers: { "User-Agent": "BasyChess/2.0", Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error(`Syzygy Tablebase indisponível (${res.status})`);
  }
  const raw = (await res.json()) as any;
  const data: TablebaseResponse = {
    fen,
    category: String(raw.category || "unknown"),
    dtz: raw.dtz ?? null,
    dtm: raw.dtm ?? null,
    checkmate: Boolean(raw.checkmate),
    stalemate: Boolean(raw.stalemate),
    insufficientMaterial: Boolean(raw.insufficient_material),
    moves: (raw.moves || []).slice(0, 12).map((m: any) => ({
      san: m.san,
      uci: m.uci,
      category: String(m.category || "unknown"),
      dtz: m.dtz ?? null,
      dtm: m.dtm ?? null,
      checkmate: Boolean(m.checkmate),
      stalemate: Boolean(m.stalemate),
      zeroing: Boolean(m.zeroing),
    })),
  };

  if (tablebaseCache.size > 200) {
    const first = tablebaseCache.keys().next().value;
    if (first) tablebaseCache.delete(first);
  }
  tablebaseCache.set(fen, { ts: Date.now(), data });
  return data;
}
