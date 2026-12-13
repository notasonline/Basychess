import React, { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Database,
  ExternalLink,
  Filter,
  Globe,
  KeyRound,
  List,
  Upload,
} from "lucide-react";
import type { DatabaseInfo, ExplorerResponse, GameSummary } from "@basychess/shared";
import { api } from "../../services/api";
import {
  DetectedOpening,
  detectDeepestOpening,
  lookupOpeningByFen,
  preloadOpeningBook,
} from "../../services/openingBook";
import { useI18n } from "../../i18n";

interface OpeningExplorerPanelProps {
  fen: string;
  pathFens?: string[];
  databases: DatabaseInfo[];
  activeDatabaseId: string;
  lichessToken?: string;
  onSaveLichessToken: (token: string) => Promise<void>;
  onSelectDatabase: (dbId: string) => void;
  onPlaySanMove: (san: string) => void;
  onOpenGame: (gameId: number) => void;
  onFilterInDatabase: () => void;
  onNotify: (msg: string) => void;
}

type ExplorerSource = "local" | "polyglot" | "lichess-masters" | "lichess-online";
type RefSortBy = "whiteElo" | "date";

const AUTO_PAGINATE_THRESHOLD = 5000;

export const OpeningExplorerPanel: React.FC<OpeningExplorerPanelProps> = ({
  fen,
  pathFens,
  databases,
  activeDatabaseId,
  lichessToken,
  onSaveLichessToken,
  onSelectDatabase,
  onPlaySanMove,
  onOpenGame,
  onFilterInDatabase,
  onNotify,
}) => {
  const { lang, tr } = useI18n();
  const [source, setSource] = useState<ExplorerSource>("local");
  const [bookReady, setBookReady] = useState(false);
  const [books, setBooks] = useState<Array<{ id: string; name: string; sizeBytes: number }>>([]);
  const [selectedBookId, setSelectedBookId] = useState<string>("");
  const [data, setData] = useState<ExplorerResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsLichessToken, setNeedsLichessToken] = useState(false);
  const [showTokenBox, setShowTokenBox] = useState(false);
  const [tokenDraft, setTokenDraft] = useState(lichessToken || "");
  const [retryTick, setRetryTick] = useState(0);
  const [treeMinElo, setTreeMinElo] = useState<number>(0);
  const [treeYearFrom, setTreeYearFrom] = useState<number>(0);
  const bookInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTokenDraft(lichessToken || "");
  }, [lichessToken]);

  useEffect(() => {
    let alive = true;
    void preloadOpeningBook().then(() => {
      if (alive) setBookReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Detect current position's opening using the complete 15,540-position JeffML/eco.json book (EN/PT bilingual!)
  const detectedOpening = useMemo<{ eco?: string; name: string } | null>(() => {
    if (bookReady) {
      const fens = pathFens && pathFens.length > 0 ? pathFens : [fen];
      const hit = detectDeepestOpening(fens, lang) || lookupOpeningByFen(fen, lang);
      if (hit) return { eco: hit.eco, name: hit.name };
    }
    if (data?.opening?.name) {
      return { eco: data.opening.eco, name: data.opening.name };
    }
    return null;
  }, [bookReady, pathFens, fen, data?.opening, lang]);

  // For each candidate move in the tree, detect which named opening / subvariation it enters!
  const moveOpenings = useMemo<Record<string, { eco: string; shortLabel: string; fullName: string }>>(() => {
    const out: Record<string, { eco: string; shortLabel: string; fullName: string }> = {};
    if (!bookReady || !data?.moves || data.moves.length === 0) return out;
    const currentName = (detectedOpening?.name || "").trim();
    let chess: Chess;
    try {
      chess = new Chess(fen);
    } catch {
      return out;
    }
    for (const m of data.moves) {
      try {
        const played = chess.move(m.san);
        if (!played) continue;
        const hit: DetectedOpening | null = lookupOpeningByFen(chess.fen(), lang);
        chess.undo();
        if (!hit) continue;
        if (hit.name === currentName) continue;
        let shortLabel = hit.name;
        if (currentName && hit.name.startsWith(currentName)) {
          const rest = hit.name.slice(currentName.length).replace(/^[\s:,—-]+/, "").trim();
          if (rest) shortLabel = rest;
        }
        out[`${m.san}-${m.uci}`] = {
          eco: hit.eco,
          shortLabel,
          fullName: hit.name,
        };
      } catch {
        // Ignore illegal/unparseable moves from mismatched books
      }
    }
    return out;
  }, [bookReady, data?.moves, fen, detectedOpening?.name, lang]);

  // Paginated reference games state
  const [refExpanded, setRefExpanded] = useState(false);
  const [refSortBy, setRefSortBy] = useState<RefSortBy>("whiteElo");
  const [refPageSize, setRefPageSize] = useState<number>(50);
  const [refPage, setRefPage] = useState<number>(1);
  const [refGames, setRefGames] = useState<GameSummary[]>([]);
  const [refTotal, setRefTotal] = useState<number>(0);
  const [refLoading, setRefLoading] = useState(false);
  const refListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.listBooks().then((list) => {
      setBooks(list);
      if (list.length > 0 && !selectedBookId) setSelectedBookId(list[0].id);
    }).catch(() => {});
  }, []);

  // Reset pagination when board position, DB, filters, or source changes
  useEffect(() => {
    setRefExpanded(false);
    setRefPage(1);
    setRefGames([]);
    setRefTotal(0);
  }, [fen, activeDatabaseId, source, treeMinElo, treeYearFrom]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNeedsLichessToken(false);
    const timer = setTimeout(() => {
      api
        .queryExplorer({
          fen,
          source,
          databaseId: activeDatabaseId,
          bookId: selectedBookId,
          minElo: source === "local" && treeMinElo > 0 ? treeMinElo : undefined,
          yearFrom: source === "local" && treeYearFrom > 0 ? treeYearFrom : undefined,
        })
        .then((res) => {
          if (cancelled) return;
          setData(res);
          // Automatically paginate when position has <= 5,000 games (instant in C++20!)
          if (source === "local" && res.totalGames > 0 && res.totalGames <= AUTO_PAGINATE_THRESHOLD) {
            setRefExpanded(true);
          }
        })
        .catch((err: any) => {
          if (cancelled) return;
          const msg = String(err?.message || "Falha ao carregar árvore de aberturas.");
          if (msg.includes("LICHESS_TOKEN_REQUIRED") || msg.includes("401")) {
            setNeedsLichessToken(true);
            setShowTokenBox(true);
            setData(null);
            setError(msg.replace("LICHESS_TOKEN_REQUIRED:", "").trim());
          } else {
            setError(msg);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, source.startsWith("lichess") ? 220 : 40);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fen, source, activeDatabaseId, selectedBookId, retryTick, treeMinElo, treeYearFrom]);

  // Fetch paginated games from C++20 engine when expanded
  useEffect(() => {
    if (source !== "local" || !refExpanded) return;
    let cancelled = false;
    setRefLoading(true);
    api
      .queryGames({
        databaseId: activeDatabaseId,
        boardFilterMode: "exact",
        boardFen: fen,
        minElo: treeMinElo > 0 ? treeMinElo : null,
        yearFrom: treeYearFrom > 0 ? treeYearFrom : null,
        sortBy: refSortBy,
        sortDir: "desc",
        page: refPage,
        pageSize: refPageSize,
      })
      .then((res) => {
        if (cancelled) return;
        setRefGames(res.games);
        setRefTotal(res.total);
        if (refListRef.current) refListRef.current.scrollTop = 0;
      })
      .catch((err: any) => {
        if (!cancelled) onNotify(`Erro ao paginar partidas da posição: ${err.message}`);
      })
      .finally(() => {
        if (!cancelled) setRefLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [source, refExpanded, activeDatabaseId, fen, refSortBy, refPage, refPageSize]);

  const handleBookUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const info = await api.uploadBook(file);
      const list = await api.listBooks();
      setBooks(list);
      setSelectedBookId(info.id);
      setSource("polyglot");
      onNotify(`Livro Polyglot "${info.name}.bin" carregado!`);
    } catch (err: any) {
      onNotify(`Erro ao carregar livro .bin: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  };

  const displayedGames: GameSummary[] = refExpanded
    ? refGames
    : data?.topGames || [];
  const totalMatches = refExpanded ? refTotal : data?.totalGames || displayedGames.length;
  const totalPages = Math.max(1, Math.ceil(totalMatches / refPageSize));
  const rangeStart = totalMatches === 0 ? 0 : (refPage - 1) * refPageSize + 1;
  const rangeEnd = Math.min(totalMatches, refPage * refPageSize);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Source Selector */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
        <div className="chip-row">
          <button
            className={`btn btn-sm ${source === "local" ? "btn-active" : ""}`}
            onClick={() => setSource("local")}
          >
            <Database size={13} /> {tr("Base Local", "Local DB")}
          </button>
          <button
            className={`btn btn-sm ${source === "lichess-masters" ? "btn-active" : ""}`}
            onClick={() => setSource("lichess-masters")}
          >
            <Globe size={13} /> {tr("Lichess Mestres", "Lichess Masters")}
          </button>
          <button
            className={`btn btn-sm ${source === "lichess-online" ? "btn-active" : ""}`}
            onClick={() => setSource("lichess-online")}
          >
            <Globe size={13} /> Lichess 2000+
          </button>
          <button
            className={`btn btn-sm ${source === "polyglot" ? "btn-active" : ""}`}
            onClick={() => setSource("polyglot")}
          >
            <BookOpen size={13} /> {tr("Livro Polyglot (.bin)", "Polyglot Book (.bin)")}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          {source.startsWith("lichess") && (
            <button
              className={`btn btn-sm ${showTokenBox ? "btn-active" : ""}`}
              onClick={() => setShowTokenBox((v) => !v)}
              title={tr("Configurar token pessoal gratuito da API do Lichess", "Configure free personal Lichess API token")}
            >
              <KeyRound size={13} /> {lichessToken ? "Token OK" : tr("Token Lichess", "Lichess Token")}
            </button>
          )}
          <input
            ref={bookInputRef}
            type="file"
            accept=".bin"
            style={{ display: "none" }}
            onChange={handleBookUpload}
          />
          <button className="btn btn-sm" onClick={() => bookInputRef.current?.click()}>
            <Upload size={13} /> {tr("Importar Livro .bin", "Import .bin Book")}
          </button>
        </div>
      </div>

      {source.startsWith("lichess") && (showTokenBox || needsLichessToken) && (
        <div
          className="card-panel"
          style={{
            borderColor: needsLichessToken ? "var(--warning)" : "var(--border-strong)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <KeyRound size={14} /> {tr("Token Pessoal do Lichess (Gratuito)", "Personal Lichess Token (Free)")}
            </span>
            <a
              href="https://lichess.org/account/oauth/token/create?description=BasyChess"
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
              style={{ textDecoration: "none" }}
            >
              <ExternalLink size={12} /> {tr("Gerar Token no Lichess", "Create Lichess Token")}
            </a>
          </div>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
            {tr(
              "O Lichess exige um token pessoal gratuito para consultar a base Lichess 2000+ (não precisa marcar nenhuma permissão extra — basta gerar o token, copiar o código lip_... e colar abaixo). A base Lichess Mestres funciona sem token.",
              "Lichess requires a free personal token for the Lichess 2000+ explorer (no extra scopes needed — just create a token, copy the lip_... code, and paste it below). Lichess Masters works without a token."
            )}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              type="password"
              placeholder={tr("Cole aqui seu token do Lichess (ex: lip_xxxxxxxxxxxx)", "Paste your Lichess token here (e.g., lip_xxxxxxxxxxxx)")}
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              style={{ flex: 1 }}
            />
            <button
              className="btn btn-sm btn-primary"
              onClick={async () => {
                await onSaveLichessToken(tokenDraft.trim());
                setNeedsLichessToken(false);
                setShowTokenBox(false);
                setRetryTick((t) => t + 1);
                onNotify(
                  tokenDraft.trim()
                    ? tr("Token do Lichess salvo! Consultando Explorer...", "Lichess token saved! Querying Explorer...")
                    : tr("Token do Lichess removido.", "Lichess token removed.")
                );
              }}
            >
              {tr("Salvar e Consultar", "Save and Query")}
            </button>
          </div>
        </div>
      )}

      {source === "local" && (
        <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Database size={14} style={{ color: "#8b6df7", flexShrink: 0 }} />
            <span style={{ fontSize: 12, color: "var(--text-secondary)", whiteSpace: "nowrap" }}>
              {tr("Base da Árvore:", "Tree Database:")}
            </span>
            <select
              value={activeDatabaseId}
              onChange={(e) => onSelectDatabase(e.target.value)}
              style={{ flex: 1, fontWeight: 600 }}
            >
              <option value="__all__">{tr("Todas as Bases de Dados (Combinadas)", "All Databases (Combined)")}</option>
              {databases.map((db) => (
                <option key={db.id} value={db.id}>
                  {db.name} ({db.gameCount.toLocaleString(lang === "en" ? "en-US" : "pt-BR")} {tr("partidas", "games")})
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11 }}>
            <span style={{ color: "var(--text-muted)", fontWeight: 600 }}>Elo:</span>
            {[0, 2000, 2200, 2400, 2600].map((elo) => (
              <button
                key={elo}
                className={`pill-tag ${treeMinElo === elo ? "active" : ""}`}
                style={{ fontSize: 10.5, padding: "2px 7px" }}
                onClick={() => setTreeMinElo(elo)}
              >
                {elo === 0 ? tr("Todos", "All") : `${elo}+`}
              </button>
            ))}
            <span style={{ color: "var(--text-muted)", fontWeight: 600, marginLeft: 4 }}>{tr("Ano:", "Year:")}</span>
            {[0, 2000, 2015, 2020].map((yr) => (
              <button
                key={yr}
                className={`pill-tag ${treeYearFrom === yr ? "active" : ""}`}
                style={{ fontSize: 10.5, padding: "2px 7px" }}
                onClick={() => setTreeYearFrom(yr)}
              >
                {yr === 0 ? tr("Todos", "All") : `${yr}+`}
              </button>
            ))}
          </div>
        </div>
      )}

      {source === "polyglot" && (
        <div className="card-panel" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{tr("Livro ativo:", "Active book:")}</span>
          {books.length === 0 ? (
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {tr('Nenhum livro Polyglot (.bin) importado ainda. Clique em "Importar Livro .bin".', 'No Polyglot (.bin) book imported yet. Click "Import .bin Book".')}
            </span>
          ) : (
            <select
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              style={{ flex: 1 }}
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}.bin ({(b.sizeBytes / 1048576).toFixed(2)} MB)
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Opening Banner */}
      <div
        className="card-panel"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>
            {tr("ABERTURA DETECTADA", "DETECTED OPENING")}
          </div>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>
            {detectedOpening?.eco ? (
              <span className="mono" style={{ color: "var(--accent)", marginRight: 6 }}>
                {detectedOpening.eco}
              </span>
            ) : null}
            {detectedOpening?.name || tr("Posição inicial / fora da teoria registrada", "Starting position / out of book")}
          </div>
        </div>
        <div className="mono" style={{ fontSize: 11.5, color: "var(--text-secondary)", flexShrink: 0 }}>
          {loading ? tr("Atualizando...", "Updating...") : `${data?.totalGames?.toLocaleString(lang === "en" ? "en-US" : "pt-BR") || 0} ${tr("partidas", "games")}`}
        </div>
      </div>

      {error && (
        <div className="card-panel" style={{ borderColor: "var(--danger)", color: "var(--danger)" }}>
          {error}
        </div>
      )}

      {/* Move Tree Table */}
      <div style={{ border: "1px solid var(--border-subtle)", borderRadius: 9, overflow: "hidden" }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>{tr("Lance", "Move")}</th>
              <th>{source === "polyglot" ? tr("Peso %", "Weight %") : tr("Partidas", "Games")}</th>
              {source !== "polyglot" && <th>{tr("Brancas / Empate / Pretas", "White / Draw / Black")}</th>}
              {source !== "polyglot" && <th>{tr("Elo Médio", "Avg Elo")}</th>}
              {source === "local" && <th title={tr("Rating de Performance FIDE deste lance", "FIDE Performance rating for this move")}>Perf.</th>}
              {source === "local" && <th>{tr("Ano", "Year")}</th>}
            </tr>
          </thead>
          <tbody>
            {!data || data.moves.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", color: "var(--text-muted)", padding: 18 }}>
                  {loading
                    ? tr("Carregando árvore de movimentos...", "Loading move tree...")
                    : tr("Nenhum lance encontrado para esta posição na fonte selecionada.", "No moves found for this position in the selected source.")}
                </td>
              </tr>
            ) : (
              data.moves.map((m) => {
                const total = Math.max(1, m.games);
                const wPct = Math.round((m.whiteWins / total) * 100);
                const dPct = Math.round((m.draws / total) * 100);
                const bPct = Math.max(0, 100 - wPct - dPct);

                const moveOp = moveOpenings[`${m.san}-${m.uci}`];

                return (
                  <tr key={`${m.san}-${m.uci}`} onClick={() => onPlaySanMove(m.san)}>
                    <td style={{ maxWidth: 195 }}>
                      <div className="mono" style={{ fontWeight: 700, color: "var(--accent)", fontSize: 13 }}>
                        {m.san}
                      </div>
                      {moveOp && (
                        <div
                          title={`${moveOp.eco} · ${moveOp.fullName}`}
                          style={{
                            fontSize: 10.5,
                            color: "var(--text-muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            lineHeight: 1.25,
                            marginTop: 1,
                          }}
                        >
                          <span className="mono" style={{ color: "var(--text-secondary)", fontWeight: 600 }}>
                            {moveOp.eco}
                          </span>{" "}
                          · {moveOp.shortLabel}
                        </div>
                      )}
                    </td>
                    <td className="mono">
                      {source === "polyglot"
                        ? `${m.weight ?? 0}%`
                        : m.games.toLocaleString("pt-BR")}
                    </td>
                    {source !== "polyglot" && (
                      <td>
                        <div className="wdl-bar" title={`Brancas ${wPct}% · Empate ${dPct}% · Pretas ${bPct}%`}>
                          {wPct > 0 && <div className="wdl-w" style={{ width: `${wPct}%` }}>{wPct >= 14 ? `${wPct}%` : ""}</div>}
                          {dPct > 0 && <div className="wdl-d" style={{ width: `${dPct}%` }}>{dPct >= 14 ? `${dPct}%` : ""}</div>}
                          {bPct > 0 && <div className="wdl-b" style={{ width: `${bPct}%` }}>{bPct >= 14 ? `${bPct}%` : ""}</div>}
                        </div>
                      </td>
                    )}
                    {source !== "polyglot" && (
                      <td className="mono" style={{ color: "var(--text-secondary)" }}>
                        {m.avgElo || "—"}
                      </td>
                    )}
                    {source === "local" && (
                      <td
                        className="mono"
                        style={{
                          fontWeight: 700,
                          color:
                            m.perfElo && m.avgElo && m.perfElo >= m.avgElo + 30
                              ? "#4ade80"
                              : m.perfElo && m.avgElo && m.perfElo <= m.avgElo - 30
                              ? "#f87171"
                              : "var(--text-secondary)",
                        }}
                      >
                        {m.perfElo || "—"}
                      </td>
                    )}
                    {source === "local" && (
                      <td className="mono" style={{ color: "var(--text-secondary)" }}>
                        {m.lastYear || "—"}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Reference Games in Current Position (Scrollable + Paginated + Filter in DB) */}
      {source === "local" && (displayedGames.length > 0 || refLoading || (data && data.totalGames > 0)) && (
        <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {/* Header + Controls */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                {tr("PARTIDAS DE REFERÊNCIA NESTA POSIÇÃO", "REFERENCE GAMES IN THIS POSITION")}
              </span>
              <span className="pill-tag" style={{ cursor: "default", fontSize: 10.5 }}>
                {refExpanded
                  ? `${rangeStart.toLocaleString(lang === "en" ? "en-US" : "pt-BR")}–${rangeEnd.toLocaleString(lang === "en" ? "en-US" : "pt-BR")} ${tr("de", "of")} ${totalMatches.toLocaleString(lang === "en" ? "en-US" : "pt-BR")}`
                  : `Top ${displayedGames.length} ${tr("de", "of")} ${(data?.totalGames || displayedGames.length).toLocaleString(lang === "en" ? "en-US" : "pt-BR")}`}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              <select
                value={refSortBy}
                onChange={(e) => {
                  setRefSortBy(e.target.value as RefSortBy);
                  setRefPage(1);
                  setRefExpanded(true);
                }}
                style={{ fontSize: 11, padding: "3px 6px" }}
                title={tr("Ordenar partidas de referência", "Sort reference games")}
              >
                <option value="whiteElo">{tr("Maior Elo", "Highest Elo")}</option>
                <option value="date">{tr("Mais recentes", "Most recent")}</option>
              </select>

              <select
                value={refPageSize}
                onChange={(e) => {
                  setRefPageSize(Number(e.target.value));
                  setRefPage(1);
                  setRefExpanded(true);
                }}
                style={{ fontSize: 11, padding: "3px 6px" }}
                title={tr("Partidas por página", "Games per page")}
              >
                <option value={25}>25 / {tr("pág", "pg")}</option>
                <option value={50}>50 / {tr("pág", "pg")}</option>
                <option value={100}>100 / {tr("pág", "pg")}</option>
              </select>

              <button
                className="btn btn-sm"
                onClick={onFilterInDatabase}
                title={tr("Abrir todas as partidas desta posição na aba Base de Dados", "Open all games of this position in the Database tab")}
              >
                <Filter size={12} /> {tr("Filtrar na Base", "Filter in DB")}
              </button>
            </div>
          </div>

          {/* Expand button for huge opening positions (> 5,000 games) */}
          {!refExpanded && (data?.totalGames || 0) > displayedGames.length && (
            <button
              className="btn btn-sm btn-primary"
              style={{ alignSelf: "flex-start" }}
              onClick={() => {
                setRefPage(1);
                setRefExpanded(true);
              }}
            >
              <List size={12} /> {tr("Carregar lista completa paginada", "Load full paginated list")} ({(data?.totalGames || 0).toLocaleString(lang === "en" ? "en-US" : "pt-BR")} {tr("partidas", "games")})
            </button>
          )}

          {/* Scrollable Games List */}
          <div
            ref={refListRef}
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              maxHeight: 340,
              overflowY: "auto",
              paddingRight: 2,
            }}
          >
            {refLoading ? (
              <div style={{ textAlign: "center", padding: 18, fontSize: 12, color: "var(--text-muted)" }}>
                {tr("Buscando partidas desta posição no motor C++20...", "Fetching games for this position in C++20 core...")}
              </div>
            ) : displayedGames.length === 0 ? (
              <div style={{ textAlign: "center", padding: 14, fontSize: 12, color: "var(--text-muted)" }}>
                {tr("Nenhuma partida encontrada nesta página.", "No games found on this page.")}
              </div>
            ) : (
              displayedGames.map((g) => (
                <div
                  key={g.id}
                  onClick={() => onOpenGame(g.id)}
                  title={`${g.event || ""}${g.site ? ` · ${g.site}` : ""}${g.eco ? ` (${g.eco})` : ""} — ${tr("Clique para abrir", "Click to open")}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "6px 8px",
                    borderRadius: 6,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  <div style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {g.whiteTitle && <span className={`title-badge ${g.whiteTitle}`} style={{ marginRight: 4 }}>{g.whiteTitle}</span>}
                    <strong>{g.white}</strong>{" "}
                    <span className="elo-pill">{g.whiteElo ? `(${g.whiteElo})` : ""}</span>
                    {" — "}
                    {g.blackTitle && <span className={`title-badge ${g.blackTitle}`} style={{ marginRight: 4 }}>{g.blackTitle}</span>}
                    <strong>{g.black}</strong>{" "}
                    <span className="elo-pill">{g.blackElo ? `(${g.blackElo})` : ""}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    {g.eco && (
                      <span className="mono" style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                        {g.eco}
                      </span>
                    )}
                    <span className="mono" style={{ fontWeight: 700 }}>{g.result}</span>
                    <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {g.year || ""}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Pagination Bar */}
          {refExpanded && totalPages > 1 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                paddingTop: 6,
                borderTop: "1px solid var(--border-subtle)",
                fontSize: 11.5,
              }}
            >
              <span className="mono" style={{ color: "var(--text-muted)" }}>
                {tr("Página", "Page")} {refPage.toLocaleString(lang === "en" ? "en-US" : "pt-BR")} {tr("de", "of")} {totalPages.toLocaleString(lang === "en" ? "en-US" : "pt-BR")}
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  className="btn btn-sm btn-icon"
                  disabled={refPage <= 1 || refLoading}
                  onClick={() => setRefPage(1)}
                  title={tr("Primeira página", "First page")}
                >
                  <ChevronsLeft size={13} />
                </button>
                <button
                  className="btn btn-sm"
                  disabled={refPage <= 1 || refLoading}
                  onClick={() => setRefPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={13} /> {tr("Anterior", "Prev")}
                </button>
                <button
                  className="btn btn-sm"
                  disabled={refPage >= totalPages || refLoading}
                  onClick={() => setRefPage((p) => Math.min(totalPages, p + 1))}
                >
                  {tr("Próxima", "Next")} <ChevronRight size={13} />
                </button>
                <button
                  className="btn btn-sm btn-icon"
                  disabled={refPage >= totalPages || refLoading}
                  onClick={() => setRefPage(totalPages)}
                  title={tr("Última página", "Last page")}
                >
                  <ChevronsRight size={13} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
