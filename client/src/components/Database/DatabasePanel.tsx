import React, { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Copy,
  Database,
  Download,
  ExternalLink,
  Filter,
  FolderPlus,
  GitMerge,
  MessageSquare,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Users,
} from "lucide-react";
import type {
  BoardFilterMode,
  DatabaseInfo,
  GameFilter,
  GameSummary,
  PaginatedGames,
  PlayerRenameResult,
  PlayerSummary,
} from "@basychess/shared";
import { api } from "../../services/api";
import { PlayerProfileModal } from "./PlayerProfileModal";
import { PlayerNormalizeModal, SelectedPlayerSeed } from "./PlayerNormalizeModal";
import { PublicDatabasesModal } from "./PublicDatabasesModal";
import { useI18n } from "../../i18n";

const ALL_TITLES = ["GM", "IM", "FM", "CM", "WGM", "WIM", "WFM", "NM"];
const ALL_RESULTS = ["1-0", "0-1", "1/2-1/2", "*"];

interface DatabasePanelProps {
  databases: DatabaseInfo[];
  activeDatabaseId: string;
  activeGameId: number | null;
  currentBoardFen: string;
  filter: GameFilter;
  gamesData: PaginatedGames;
  loading: boolean;
  onSelectDatabase: (dbId: string) => void;
  onRefreshDatabases: () => Promise<void>;
  onUpdateFilter: (patch: Partial<GameFilter>) => void;
  onResetFilter: () => void;
  onOpenGame: (gameId: number) => void;
  onOpenGameInNewTab?: (gameId: number) => void;
  onRunReportForGame?: (gameId: number) => void;
  onDeleteGame: (gameId: number) => Promise<void>;
  onDeleteGamesBatch?: (gameIds: number[]) => Promise<void>;
  canUndoDelete?: boolean;
  lastDeletedCount?: number;
  onUndoDeleteGames?: () => Promise<void>;
  onCopyGameToDb: (gameId: number, targetDbId: string) => Promise<void>;
  onOpenImportModal: () => void;
  onOpenPublicCatalog?: () => void;
  onOpenDbManager: () => void;
  onNotify: (msg: string) => void;
}

export const DatabasePanel: React.FC<DatabasePanelProps> = ({
  databases,
  activeDatabaseId,
  activeGameId,
  currentBoardFen,
  filter,
  gamesData,
  loading,
  onSelectDatabase,
  onRefreshDatabases,
  onUpdateFilter,
  onResetFilter,
  onOpenGame,
  onOpenGameInNewTab,
  onRunReportForGame,
  onDeleteGame,
  onDeleteGamesBatch,
  canUndoDelete = false,
  lastDeletedCount = 0,
  onUndoDeleteGames,
  onCopyGameToDb,
  onOpenImportModal,
  onOpenPublicCatalog,
  onOpenDbManager,
  onNotify,
}) => {
  const { tr } = useI18n();
  const [showFilters, setShowFilters] = useState(false);
  const [showPublicCatalog, setShowPublicCatalog] = useState(false);
  const [creatingDb, setCreatingDb] = useState(false);
  const [newDbName, setNewDbName] = useState("");
  const [newDbDesc, setNewDbDesc] = useState("");
  const [copyingGameId, setCopyingGameId] = useState<number | null>(null);
  const [copyTargetDb, setCopyTargetDb] = useState<string>(databases[0]?.id || "");
  const [savingFiltered, setSavingFiltered] = useState(false);
  const [filteredDbName, setFilteredDbName] = useState("");
  const [appendingFiltered, setAppendingFiltered] = useState(false);
  const [appendTargetDb, setAppendTargetDb] = useState<string>("");
  const [appendSkipDuplicates, setAppendSkipDuplicates] = useState(true);
  const [busyFilterCopy, setBusyFilterCopy] = useState(false);
  const [selectedGameIds, setSelectedGameIds] = useState<number[]>([]);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; game: GameSummary } | null>(null);

  useEffect(() => {
    setSelectedGameIds([]);
  }, [activeDatabaseId, gamesData.page]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCtxMenu(null);
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [ctxMenu]);

  const toggleSelectGame = (id: number) => {
    setSelectedGameIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const allPageSelected =
    gamesData.games.length > 0 && gamesData.games.every((g) => selectedGameIds.includes(g.id));

  const toggleSelectAllPage = () => {
    if (allPageSelected) {
      const pageSet = new Set(gamesData.games.map((g) => g.id));
      setSelectedGameIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedGameIds((prev) => {
        const s = new Set(prev);
        for (const g of gamesData.games) s.add(g.id);
        return Array.from(s);
      });
    }
  };

  const handleBatchDeleteSelected = async () => {
    if (selectedGameIds.length === 0) return;
    if (
      selectedGameIds.length > 20 &&
      !window.confirm(`Excluir ${selectedGameIds.length} partidas selecionadas? (Você poderá desfazer com Ctrl+Z)`)
    ) {
      return;
    }
    const ids = [...selectedGameIds];
    setSelectedGameIds([]);
    if (onDeleteGamesBatch) {
      await onDeleteGamesBatch(ids);
    } else {
      for (const id of ids) await onDeleteGame(id);
    }
  };

  const handleCopyGamePgn = async (gameId: number) => {
    try {
      const full = await api.getGame(gameId);
      if (full?.pgn) {
        await navigator.clipboard.writeText(full.pgn);
        onNotify("PGN da partida copiado para a área de transferência!");
      }
    } catch (err: any) {
      onNotify(`Erro ao copiar PGN: ${err.message}`);
    }
  };

  const appendEligibleDbs = databases.filter((d) =>
    activeDatabaseId === "__all__" ? true : d.id !== activeDatabaseId
  );

  const handleAppendFilteredToDb = async () => {
    const targetId = appendTargetDb || appendEligibleDbs[0]?.id;
    if (!targetId) {
      onNotify("Crie ou selecione outra base de destino primeiro.");
      return;
    }
    if (
      gamesData.total > 50000 &&
      !window.confirm(
        `Você está prestes a adicionar ${gamesData.total.toLocaleString("pt-BR")} partidas filtradas a esta base. Deseja continuar?`
      )
    ) {
      return;
    }
    setBusyFilterCopy(true);
    try {
      const effectiveFilter: GameFilter = {
        ...filter,
        databaseId: activeDatabaseId,
        boardFen:
          filter.boardFilterMode && filter.boardFilterMode !== "none"
            ? currentBoardFen
            : undefined,
      };
      const res = await api.appendFilteredToDatabase(targetId, effectiveFilter, appendSkipDuplicates);
      await onRefreshDatabases();
      setAppendingFiltered(false);
      onNotify(
        `${res.added.toLocaleString("pt-BR")} partida(s) adicionada(s) em "${res.database.name}"` +
          (res.skipped > 0 ? ` (${res.skipped.toLocaleString("pt-BR")} duplicadas ignoradas).` : "!")
      );
    } catch (err: any) {
      onNotify(`Erro ao adicionar partidas filtradas: ${err.message}`);
    } finally {
      setBusyFilterCopy(false);
    }
  };

  const handleSaveFilteredAsNewDb = async () => {
    if (!filteredDbName.trim()) return;
    setBusyFilterCopy(true);
    try {
      const effectiveFilter: GameFilter = {
        ...filter,
        databaseId: activeDatabaseId,
        boardFen:
          filter.boardFilterMode && filter.boardFilterMode !== "none"
            ? currentBoardFen
            : undefined,
      };
      const res = await api.createDatabaseFromFilter(
        filteredDbName.trim(),
        `Criada a partir de filtro (${gamesData.total} partidas)`,
        effectiveFilter
      );
      await onRefreshDatabases();
      onSelectDatabase(res.database.id);
      setFilteredDbName("");
      setSavingFiltered(false);
      onNotify(
        `Nova base "${res.database.name}" criada com ${res.copied.toLocaleString("pt-BR")} partida(s) filtrada(s)!`
      );
    } catch (err: any) {
      onNotify(`Erro ao criar base filtrada: ${err.message}`);
    } finally {
      setBusyFilterCopy(false);
    }
  };

  const handleCreateDb = async () => {
    if (!newDbName.trim()) return;
    try {
      const created = await api.createDatabase(newDbName.trim(), newDbDesc.trim());
      await onRefreshDatabases();
      onSelectDatabase(created.id);
      setNewDbName("");
      setNewDbDesc("");
      setCreatingDb(false);
      onNotify(`Base de dados "${created.name}" criada!`);
    } catch (err: any) {
      onNotify(`Erro: ${err.message}`);
    }
  };

  const handleDeleteDb = async () => {
    if (activeDatabaseId === "__all__") return;
    const db = databases.find((d) => d.id === activeDatabaseId);
    if (!db) return;
    if (!window.confirm(`Excluir permanentemente a base "${db.name}" (${db.gameCount} partidas)?`)) return;
    await api.deleteDatabase(db.id);
    await onRefreshDatabases();
    onNotify(`Base "${db.name}" excluída.`);
  };

  const toggleTitle = (t: string) => {
    const curr = filter.titles || [];
    const next = curr.includes(t) ? curr.filter((x) => x !== t) : [...curr, t];
    onUpdateFilter({ titles: next, page: 1 });
  };

  const toggleResult = (r: string) => {
    const curr = filter.results || [];
    const next = curr.includes(r) ? curr.filter((x) => x !== r) : [...curr, r];
    onUpdateFilter({ results: next, page: 1 });
  };

  const totalPages = Math.max(1, Math.ceil(gamesData.total / (filter.pageSize || 50)));

  const handleSort = (col: GameFilter["sortBy"]) => {
    if (filter.sortBy === col) {
      onUpdateFilter({ sortDir: filter.sortDir === "asc" ? "desc" : "asc" });
    } else {
      onUpdateFilter({ sortBy: col, sortDir: "desc" });
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Database Selector & Actions */}
      <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <Database size={15} style={{ color: "var(--accent)" }} />
          <select
            value={activeDatabaseId}
            onChange={(e) => onSelectDatabase(e.target.value)}
            style={{ flex: 1, minWidth: 180, fontWeight: 600 }}
          >
            <option value="__all__">Todas as Bases de Dados</option>
            {databases.map((db) => (
              <option key={db.id} value={db.id}>
                {db.name} ({db.gameCount} partidas)
              </option>
            ))}
          </select>

          <button className="btn btn-sm" onClick={() => setCreatingDb((v) => !v)} title={tr("Criar nova base PGN", "Create new PGN database")}>
            <FolderPlus size={13} /> {tr("Nova Base", "New DB")}
          </button>
          <button className="btn btn-sm" onClick={onOpenDbManager} title={tr("Gerenciar, renomear ou excluir bases de dados", "Manage, rename, or delete databases")}>
            <Database size={13} /> {tr("Gerenciar", "Manage")}
          </button>
          <button className="btn btn-sm btn-primary" onClick={onOpenImportModal} title={tr("Importar PGN/ZIP/JSON/FEN ou Partida Única", "Import PGN/ZIP/JSON/FEN or Single Game")}>
            <Upload size={13} /> {tr("Importar", "Import")}
          </button>
          <button
            className="btn btn-sm btn-blue"
            onClick={() => (onOpenPublicCatalog ? onOpenPublicCatalog() : setShowPublicCatalog(true))}
            title={tr("Baixar bases públicas famosas direto no BasyChess (TWIC, Campeões Mundiais, Lichess Elite, Torneios OTB)", "Download famous public chess databases directly (TWIC, World Champions, Lichess Elite, OTB Tournaments)")}
          >
            <CloudDownload size={13} /> {tr("Baixar Bases", "Download DBs")}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => api.exportGames({ ...filter, boardFen: currentBoardFen }, "pgn")}
            title={tr("Exportar partidas filtradas em PGN", "Export filtered games as PGN")}
          >
            <Download size={13} /> {tr("Exportar PGN", "Export PGN")}
          </button>
          {activeDatabaseId !== "__all__" && (
            <button className="btn btn-sm btn-danger" onClick={handleDeleteDb} title="Excluir base selecionada">
              <Trash2 size={13} /> Excluir Base
            </button>
          )}
        </div>

        {creatingDb && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 4 }}>
            <input
              type="text"
              placeholder="Nome da nova base (ex: Meu Repertório, Torneios 2026)"
              value={newDbName}
              onChange={(e) => setNewDbName(e.target.value)}
              style={{ flex: 2, minWidth: 180 }}
            />
            <input
              type="text"
              placeholder="Descrição (opcional)"
              value={newDbDesc}
              onChange={(e) => setNewDbDesc(e.target.value)}
              style={{ flex: 2, minWidth: 150 }}
            />
            <button className="btn btn-sm btn-primary" onClick={handleCreateDb}>
              <Plus size={13} /> Criar
            </button>
          </div>
        )}
      </div>

      {/* BasyChess Advanced Filter Panel */}
      <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {(() => {
              const activeCount = [
                filter.search,
                filter.player,
                filter.white,
                filter.black,
                filter.opening,
                filter.ecoFrom || filter.ecoTo || (filter.ecoCodes && filter.ecoCodes.length > 0),
                filter.event,
                filter.site,
                filter.minElo || filter.maxElo,
                filter.yearFrom || filter.yearTo,
                filter.titles && filter.titles.length > 0,
                filter.results && filter.results.length > 0,
                filter.minMoves || filter.maxMoves,
                filter.onlyCommented,
                filter.onlyAnalyzed,
                filter.boardFilterMode && filter.boardFilterMode !== "none",
              ].filter(Boolean).length;
              return (
                <button
                  className={`btn btn-sm ${showFilters ? "btn-active" : ""}`}
                  onClick={() => setShowFilters((v) => !v)}
                  title="Abrir ou recolher o painel de filtros avançados do BasyChess"
                >
                  <Filter size={13} /> {tr("Filtros BasyChess", "BasyChess Filters")}
                  {activeCount > 0 && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: "0 5px",
                        borderRadius: 999,
                        background: "var(--accent)",
                        color: "#fff",
                        marginLeft: 2,
                      }}
                    >
                      {activeCount}
                    </span>
                  )}
                </button>
              );
            })()}
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              <strong className="mono" style={{ color: "var(--text-primary)" }}>{gamesData.total}</strong>{" "}
              {gamesData.total === 1 ? "partida encontrada" : "partidas encontradas"}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
            <button
              className="btn btn-sm btn-blue"
              disabled={gamesData.total === 0}
              onClick={() => {
                setSavingFiltered((v) => !v);
                setAppendingFiltered(false);
              }}
              title="Criar uma nova base de dados contendo exatamente as partidas filtradas acima"
            >
              <FolderPlus size={12} /> Nova Base c/ Filtrados ({gamesData.total.toLocaleString("pt-BR")})
            </button>
            <button
              className="btn btn-sm btn-primary"
              disabled={gamesData.total === 0 || appendEligibleDbs.length === 0}
              onClick={() => {
                setAppendingFiltered((v) => !v);
                setSavingFiltered(false);
                if (!appendTargetDb || !appendEligibleDbs.some((d) => d.id === appendTargetDb)) {
                  setAppendTargetDb(appendEligibleDbs[0]?.id || "");
                }
              }}
              title="Adicionar todas as partidas filtradas a uma base de dados já existente"
            >
              <Plus size={12} /> Adicionar a Base
            </button>
            <button className="btn btn-sm btn-ghost" onClick={onResetFilter} title="Limpar todos os filtros">
              <RotateCcw size={12} /> Limpar Filtros
            </button>
          </div>
        </div>

        {filter.ecoCodes && filter.ecoCodes.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              padding: "5px 9px",
              borderRadius: 7,
              background: "color-mix(in srgb, var(--accent) 12%, var(--bg-surface))",
              border: "1px solid var(--accent)",
              fontSize: 11.5,
            }}
          >
            <span>
              <strong>Filtro de Abertura (Dossiê):</strong>{" "}
              <span className="mono">
                {filter.ecoCodes.length <= 6
                  ? filter.ecoCodes.join(", ")
                  : `${filter.ecoCodes[0]}–${filter.ecoCodes[filter.ecoCodes.length - 1]} (${filter.ecoCodes.length} códigos ECO)`}
              </span>
            </span>
            <button
              className="btn btn-sm btn-ghost"
              style={{ padding: "1px 6px", fontSize: 11 }}
              onClick={() => onUpdateFilter({ ecoCodes: undefined, page: 1 })}
              title="Remover filtro de códigos ECO"
            >
              Remover
            </button>
          </div>
        )}

        {appendingFiltered && (
          <div
            style={{
              display: "flex",
              gap: 6,
              alignItems: "center",
              flexWrap: "wrap",
              padding: "7px 9px",
              borderRadius: 8,
              background: "var(--bg-surface)",
              border: "1px solid var(--accent)",
            }}
          >
            <span style={{ fontSize: 11.5, fontWeight: 600 }}>
              Adicionar {gamesData.total.toLocaleString("pt-BR")} partidas filtradas em:
            </span>
            <select
              value={appendTargetDb || appendEligibleDbs[0]?.id || ""}
              onChange={(e) => setAppendTargetDb(e.target.value)}
              style={{ flex: 1, minWidth: 180 }}
            >
              {appendEligibleDbs.map((db) => (
                <option key={db.id} value={db.id}>
                  {db.name} ({db.gameCount.toLocaleString("pt-BR")} partidas)
                </option>
              ))}
            </select>
            <label
              className={`pill-tag ${appendSkipDuplicates ? "active" : ""}`}
              style={{ fontSize: 11 }}
              title="Evita adicionar partidas que já existem na base de destino"
            >
              <input
                type="checkbox"
                checked={appendSkipDuplicates}
                onChange={(e) => setAppendSkipDuplicates(e.target.checked)}
                style={{ display: "none" }}
              />
              Ignorar duplicadas
            </label>
            <button
              className="btn btn-sm btn-primary"
              disabled={busyFilterCopy || appendEligibleDbs.length === 0}
              onClick={handleAppendFilteredToDb}
            >
              {busyFilterCopy ? "Adicionando..." : "Adicionar"}
            </button>
            <button className="btn btn-sm" onClick={() => setAppendingFiltered(false)}>
              Cancelar
            </button>
          </div>
        )}

        {savingFiltered && (
          <div
            style={{
              display: "flex",
              gap: 6,
              alignItems: "center",
              flexWrap: "wrap",
              padding: "7px 9px",
              borderRadius: 8,
              background: "var(--bg-surface)",
              border: "1px solid var(--blue)",
            }}
          >
            <span style={{ fontSize: 11.5, fontWeight: 600 }}>
              Salvar {gamesData.total.toLocaleString("pt-BR")} partidas filtradas em nova base:
            </span>
            <input
              type="text"
              placeholder="Nome da nova base (ex: Partidas GM 2600+ Siciliana)"
              value={filteredDbName}
              onChange={(e) => setFilteredDbName(e.target.value)}
              style={{ flex: 1, minWidth: 190 }}
            />
            <button
              className="btn btn-sm btn-primary"
              disabled={!filteredDbName.trim() || busyFilterCopy}
              onClick={handleSaveFilteredAsNewDb}
            >
              {busyFilterCopy ? "Criando..." : "Criar Base"}
            </button>
            <button className="btn btn-sm" onClick={() => setSavingFiltered(false)}>
              Cancelar
            </button>
          </div>
        )}

        {/* Quick Search + Quick Rating / Title Presets */}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 180 }}>
            <Search
              size={13}
              style={{
                position: "absolute",
                left: 9,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--text-muted)",
              }}
            />
            <input
              type="text"
              placeholder="Busca rápida: jogador, abertura, ECO ou torneio..."
              value={filter.search || ""}
              onChange={(e) => onUpdateFilter({ search: e.target.value, page: 1 })}
              style={{ width: "100%", paddingLeft: 28 }}
            />
          </div>

          <div className="chip-row">
            {[2000, 2200, 2400, 2600].map((elo) => {
              const active = filter.minElo === elo;
              return (
                <button
                  key={elo}
                  className={`pill-tag ${active ? "active" : ""}`}
                  onClick={() => onUpdateFilter({ minElo: active ? null : elo, page: 1 })}
                >
                  {elo}+
                </button>
              );
            })}
            <button
              className={`pill-tag ${
                filter.titles?.length === 1 && filter.titles[0] === "GM" ? "active" : ""
              }`}
              onClick={() =>
                onUpdateFilter({
                  titles:
                    filter.titles?.length === 1 && filter.titles[0] === "GM" ? [] : ["GM"],
                  page: 1,
                })
              }
            >
              Só GM
            </button>
            <button
              className={`pill-tag ${
                filter.titles?.length === 2 &&
                filter.titles.includes("GM") &&
                filter.titles.includes("IM")
                  ? "active"
                  : ""
              }`}
              onClick={() =>
                onUpdateFilter({
                  titles:
                    filter.titles?.length === 2 && filter.titles.includes("GM") ? [] : ["GM", "IM"],
                  page: 1,
                })
              }
            >
              GM / IM
            </button>
          </div>
        </div>

        {showFilters && (
          <div style={{ display: "flex", flexDirection: "column", gap: 9, paddingTop: 4, borderTop: "1px solid var(--border-subtle)" }}>
            {/* Board Position Filter */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                Filtro pelo Tabuleiro Atual:
              </span>
              <div className="chip-row">
                {(
                  [
                    ["none", "Desligado"],
                    ["exact", "Posição Exata"],
                    ["pawns", "Estrutura de Peões"],
                    ["material", "Material Exato"],
                  ] as Array<[BoardFilterMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    className={`pill-tag ${(filter.boardFilterMode || "none") === mode ? "active" : ""}`}
                    onClick={() => onUpdateFilter({ boardFilterMode: mode, page: 1 })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Players, Rating, Years, ECO, Event */}
            <div className="form-grid">
              <div className="field-group">
                <label>Jogador de Brancas</label>
                <input
                  type="text"
                  placeholder="Ex: Silva, Carlsen..."
                  value={filter.white || ""}
                  onChange={(e) => onUpdateFilter({ white: e.target.value, page: 1 })}
                />
              </div>
              <div className="field-group">
                <label>Jogador de Pretas</label>
                <input
                  type="text"
                  placeholder="Ex: Kovacs, Nakamura..."
                  value={filter.black || ""}
                  onChange={(e) => onUpdateFilter({ black: e.target.value, page: 1 })}
                />
              </div>
              <div className="field-group">
                <label>Elo Mínimo</label>
                <input
                  type="number"
                  placeholder="Ex: 2000"
                  value={filter.minElo ?? ""}
                  onChange={(e) =>
                    onUpdateFilter({
                      minElo: e.target.value ? Number(e.target.value) : null,
                      page: 1,
                    })
                  }
                />
              </div>
              <div className="field-group">
                <label>Elo Máximo</label>
                <input
                  type="number"
                  placeholder="Ex: 2900"
                  value={filter.maxElo ?? ""}
                  onChange={(e) =>
                    onUpdateFilter({
                      maxElo: e.target.value ? Number(e.target.value) : null,
                      page: 1,
                    })
                  }
                />
              </div>
              <div className="field-group">
                <label>Critério de Elo</label>
                <select
                  value={filter.eloMatchMode || "both"}
                  onChange={(e) =>
                    onUpdateFilter({ eloMatchMode: e.target.value as any, page: 1 })
                  }
                >
                  <option value="both">Ambos os jogadores</option>
                  <option value="either">Pelo menos um</option>
                  <option value="average">Média da partida</option>
                </select>
              </div>
              <div className="field-group">
                <label>Ano (De)</label>
                <input
                  type="number"
                  placeholder="Ex: 2020"
                  value={filter.yearFrom ?? ""}
                  onChange={(e) =>
                    onUpdateFilter({
                      yearFrom: e.target.value ? Number(e.target.value) : null,
                      page: 1,
                    })
                  }
                />
              </div>
              <div className="field-group">
                <label>Ano (Até)</label>
                <input
                  type="number"
                  placeholder="Ex: 2026"
                  value={filter.yearTo ?? ""}
                  onChange={(e) =>
                    onUpdateFilter({
                      yearTo: e.target.value ? Number(e.target.value) : null,
                      page: 1,
                    })
                  }
                />
              </div>
              <div className="field-group">
                <label>ECO (De / Até)</label>
                <div style={{ display: "flex", gap: 4 }}>
                  <input
                    type="text"
                    placeholder="B20"
                    value={filter.ecoFrom || ""}
                    onChange={(e) => onUpdateFilter({ ecoFrom: e.target.value, page: 1 })}
                    style={{ width: "50%" }}
                  />
                  <input
                    type="text"
                    placeholder="B99"
                    value={filter.ecoTo || ""}
                    onChange={(e) => onUpdateFilter({ ecoTo: e.target.value, page: 1 })}
                    style={{ width: "50%" }}
                  />
                </div>
              </div>
              <div className="field-group">
                <label>Abertura / Evento</label>
                <input
                  type="text"
                  placeholder="Ex: Sicilian, Torneio..."
                  value={filter.opening || ""}
                  onChange={(e) => onUpdateFilter({ opening: e.target.value, page: 1 })}
                />
              </div>
              <div className="field-group">
                <label>Mínimo de Lances</label>
                <input
                  type="number"
                  placeholder="Ex: 20"
                  value={filter.minMoves ?? ""}
                  onChange={(e) =>
                    onUpdateFilter({
                      minMoves: e.target.value ? Number(e.target.value) : null,
                      page: 1,
                    })
                  }
                />
              </div>
            </div>

            {/* Titles + Results + Extra Flags */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
              <div className="chip-row" style={{ alignItems: "center" }}>
                <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Títulos:</span>
                {ALL_TITLES.map((t) => (
                  <button
                    key={t}
                    className={`pill-tag ${(filter.titles || []).includes(t) ? "active" : ""}`}
                    onClick={() => toggleTitle(t)}
                  >
                    {t}
                  </button>
                ))}
                <select
                  value={filter.titleMatchMode || "either"}
                  onChange={(e) => onUpdateFilter({ titleMatchMode: e.target.value as any, page: 1 })}
                  style={{ padding: "2px 6px", fontSize: 11 }}
                >
                  <option value="either">Pelo menos 1</option>
                  <option value="both">Ambos</option>
                </select>
              </div>

              <div className="chip-row" style={{ alignItems: "center" }}>
                <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>Resultado:</span>
                {ALL_RESULTS.map((r) => (
                  <button
                    key={r}
                    className={`pill-tag ${(filter.results || []).includes(r) ? "active" : ""}`}
                    onClick={() => toggleResult(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="chip-row">
              <label className={`pill-tag ${filter.ignoreColor ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={Boolean(filter.ignoreColor)}
                  onChange={(e) => onUpdateFilter({ ignoreColor: e.target.checked, page: 1 })}
                  style={{ display: "none" }}
                />
                Ignorar cor (Brancas/Pretas)
              </label>
              <label className={`pill-tag ${filter.onlyCommented ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={Boolean(filter.onlyCommented)}
                  onChange={(e) => onUpdateFilter({ onlyCommented: e.target.checked, page: 1 })}
                  style={{ display: "none" }}
                />
                Somente Comentadas
              </label>
              <label className={`pill-tag ${filter.onlyAnalyzed ? "active" : ""}`}>
                <input
                  type="checkbox"
                  checked={Boolean(filter.onlyAnalyzed)}
                  onChange={(e) => onUpdateFilter({ onlyAnalyzed: e.target.checked, page: 1 })}
                  style={{ display: "none" }}
                />
                Somente com Relatório
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Selection Bulk Bar & Undo Delete Banner */}
      {(selectedGameIds.length > 0 || (canUndoDelete && onUndoDeleteGames)) && (
        <div
          className="card-panel"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
            padding: "6px 10px",
            borderColor: selectedGameIds.length > 0 ? "var(--danger)" : "var(--accent)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
            {selectedGameIds.length > 0 && (
              <>
                <strong>{selectedGameIds.length} partida(s) selecionada(s)</strong>
                <button className="btn btn-sm btn-danger" onClick={() => void handleBatchDeleteSelected()}>
                  <Trash2 size={12} /> Excluir Selecionadas
                </button>
                <button className="btn btn-sm btn-ghost" onClick={() => setSelectedGameIds([])}>
                  Limpar seleção
                </button>
              </>
            )}
          </div>
          {canUndoDelete && onUndoDeleteGames && (
            <button
              className="btn btn-sm btn-primary"
              onClick={() => void onUndoDeleteGames()}
              title="Restaurar as últimas partidas excluídas (Ctrl+Z)"
            >
              <Undo2 size={12} /> Desfazer exclusão
              {lastDeletedCount > 0 ? ` (${lastDeletedCount})` : ""} · Ctrl+Z
            </button>
          )}
        </div>
      )}

      {/* Games Table */}
      <div style={{ border: "1px solid var(--border-subtle)", borderRadius: 9, overflow: "auto", maxHeight: 420 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: 28, textAlign: "center" }} title="Selecionar todas as partidas desta página">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleSelectAllPage}
                />
              </th>
              <th onClick={() => handleSort("white")} style={{ cursor: "pointer" }}>Brancas</th>
              <th onClick={() => handleSort("whiteElo")} style={{ cursor: "pointer" }}>Elo</th>
              <th onClick={() => handleSort("black")} style={{ cursor: "pointer" }}>Pretas</th>
              <th onClick={() => handleSort("blackElo")} style={{ cursor: "pointer" }}>Elo</th>
              <th>Res.</th>
              <th onClick={() => handleSort("eco")} style={{ cursor: "pointer" }}>ECO / Abertura</th>
              <th onClick={() => handleSort("date")} style={{ cursor: "pointer" }}>Data</th>
              <th onClick={() => handleSort("plyCount")} style={{ cursor: "pointer" }}>Lances</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={10} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                  Filtrando base de dados...
                </td>
              </tr>
            ) : gamesData.games.length === 0 ? (
              <tr>
                <td colSpan={10} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                  Nenhuma partida corresponde aos filtros atuais.
                </td>
              </tr>
            ) : (
              gamesData.games.map((g: GameSummary) => {
                const isSelected = selectedGameIds.includes(g.id);
                return (
                <tr
                  key={g.id}
                  className={g.id === activeGameId ? "selected-row" : ""}
                  onClick={() => onOpenGame(g.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCtxMenu({
                      x: Math.min(e.clientX, window.innerWidth - 230),
                      y: Math.min(e.clientY, window.innerHeight - 240),
                      game: g,
                    });
                  }}
                  title="Clique para abrir · Botão direito para mais ações (relatório, copiar PGN, excluir)"
                >
                  <td
                    style={{ width: 28, textAlign: "center" }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectGame(g.id)}
                    />
                  </td>
                  <td>
                    {g.whiteTitle && <span className={`title-badge ${g.whiteTitle}`} style={{ marginRight: 4 }}>{g.whiteTitle}</span>}
                    <strong>{g.white}</strong>
                  </td>
                  <td className="mono">{g.whiteElo ?? "—"}</td>
                  <td>
                    {g.blackTitle && <span className={`title-badge ${g.blackTitle}`} style={{ marginRight: 4 }}>{g.blackTitle}</span>}
                    <strong>{g.black}</strong>
                  </td>
                  <td className="mono">{g.blackElo ?? "—"}</td>
                  <td className="mono" style={{ fontWeight: 700 }}>{g.result}</td>
                  <td style={{ maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {g.eco && <strong className="mono" style={{ marginRight: 5, color: "var(--accent)" }}>{g.eco}</strong>}
                    <span style={{ color: "var(--text-secondary)" }}>{g.opening || g.event}</span>
                  </td>
                  <td className="mono" style={{ color: "var(--text-secondary)" }}>{g.date}</td>
                  <td className="mono" style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                    {Math.ceil(g.plyCount / 2)}
                    {g.hasComments && <MessageSquare size={11} style={{ marginLeft: 4, color: "var(--blue)" }} />}
                    {g.hasAnalysis && (
                      <span
                        title={
                          g.whiteAccuracy !== null && g.blackAccuracy !== null
                            ? `Precisão: Brancas ${Number(g.whiteAccuracy).toFixed(1)}% · Pretas ${Number(g.blackAccuracy).toFixed(1)}%`
                            : "Partida analisada"
                        }
                        style={{ marginLeft: 4, color: "var(--accent)", fontSize: 10.5, fontWeight: 700 }}
                      >
                        <Sparkles size={11} style={{ verticalAlign: "middle", marginRight: 2 }} />
                        {g.whiteAccuracy !== null && g.blackAccuracy !== null
                          ? `${Math.round(Number(g.whiteAccuracy))}/${Math.round(Number(g.blackAccuracy))}%`
                          : ""}
                      </span>
                    )}
                  </td>
                  <td onClick={(e) => e.stopPropagation()} style={{ whiteSpace: "nowrap" }}>
                    <button
                      className="btn btn-sm btn-ghost"
                      title="Copiar partida para outra base"
                      onClick={() => {
                        setCopyingGameId(copyingGameId === g.id ? null : g.id);
                        setCopyTargetDb(databases.find((d) => d.id !== g.databaseId)?.id || databases[0]?.id || "");
                      }}
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      className="btn btn-sm btn-ghost"
                      style={{ color: "var(--danger)" }}
                      title="Excluir partida (pode desfazer com Ctrl+Z)"
                      onClick={() => onDeleteGame(g.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Right-Click Context Menu for Database Game Row */}
      {ctxMenu && (
        <div
          className="move-ctx-menu"
          style={{ left: ctxMenu.x, top: ctxMenu.y, minWidth: 215 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            style={{
              padding: "4px 8px 6px",
              borderBottom: "1px solid var(--border-subtle)",
              fontSize: 11,
              fontWeight: 700,
              color: "var(--text-secondary)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {ctxMenu.game.white} vs {ctxMenu.game.black}
          </div>
          <button
            className="move-ctx-item"
            onClick={() => {
              const id = ctxMenu.game.id;
              setCtxMenu(null);
              onOpenGame(id);
            }}
          >
            <ExternalLink size={12} /> Abrir partida
          </button>
          {onOpenGameInNewTab && (
            <button
              className="move-ctx-item"
              onClick={() => {
                const id = ctxMenu.game.id;
                setCtxMenu(null);
                onOpenGameInNewTab(id);
              }}
            >
              <Plus size={12} /> Abrir em nova aba
            </button>
          )}
          {onRunReportForGame && (
            <button
              className="move-ctx-item"
              onClick={() => {
                const id = ctxMenu.game.id;
                setCtxMenu(null);
                onRunReportForGame(id);
              }}
            >
              <Sparkles size={12} style={{ color: "var(--accent)" }} /> Gerar relatório da partida
            </button>
          )}
          <button
            className="move-ctx-item"
            onClick={() => {
              const id = ctxMenu.game.id;
              setCtxMenu(null);
              void handleCopyGamePgn(id);
            }}
          >
            <Copy size={12} /> Copiar PGN da partida
          </button>
          <button
            className="move-ctx-item"
            onClick={() => {
              const g = ctxMenu.game;
              setCtxMenu(null);
              setCopyingGameId(g.id);
              setCopyTargetDb(databases.find((d) => d.id !== g.databaseId)?.id || databases[0]?.id || "");
            }}
          >
            <FolderPlus size={12} /> Copiar para outra base...
          </button>
          <div style={{ borderTop: "1px solid var(--border-subtle)", margin: "4px 0" }} />
          {selectedGameIds.length > 1 && selectedGameIds.includes(ctxMenu.game.id) ? (
            <button
              className="move-ctx-item danger"
              onClick={() => {
                setCtxMenu(null);
                void handleBatchDeleteSelected();
              }}
            >
              <Trash2 size={12} /> Excluir {selectedGameIds.length} selecionadas
            </button>
          ) : (
            <button
              className="move-ctx-item danger"
              onClick={() => {
                const id = ctxMenu.game.id;
                setCtxMenu(null);
                void onDeleteGame(id);
              }}
            >
              <Trash2 size={12} /> Excluir partida (Ctrl+Z desfaz)
            </button>
          )}
        </div>
      )}

      {/* Inline Copy-to-DB bar */}
      {copyingGameId !== null && (
        <div className="card-panel" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12 }}>Copiar partida #{copyingGameId} para a base:</span>
          <select value={copyTargetDb} onChange={(e) => setCopyTargetDb(e.target.value)} style={{ flex: 1 }}>
            {databases.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <button
            className="btn btn-sm btn-primary"
            onClick={async () => {
              await onCopyGameToDb(copyingGameId, copyTargetDb);
              setCopyingGameId(null);
            }}
          >
            Copiar
          </button>
          <button className="btn btn-sm" onClick={() => setCopyingGameId(null)}>Cancelar</button>
        </div>
      )}

      {showPublicCatalog && (
        <PublicDatabasesModal
          databases={databases}
          activeDatabaseId={activeDatabaseId}
          onClose={() => setShowPublicCatalog(false)}
          onRefreshDatabases={onRefreshDatabases}
          onSelectDatabase={onSelectDatabase}
          onOpenImportModal={onOpenImportModal}
          onNotify={onNotify}
        />
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
            Página {filter.page || 1} de {totalPages}
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-sm"
              disabled={(filter.page || 1) <= 1}
              onClick={() => onUpdateFilter({ page: (filter.page || 1) - 1 })}
            >
              <ChevronLeft size={13} /> Anterior
            </button>
            <button
              className="btn btn-sm"
              disabled={(filter.page || 1) >= totalPages}
              onClick={() => onUpdateFilter({ page: (filter.page || 1) + 1 })}
            >
              Próxima <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// === Dedicated Player Search Directory ===

interface PlayersPanelProps {
  activeDatabaseId: string;
  activeDatabaseLabel: string;
  onSelectPlayer: (name: string) => void;
  onApplyDossierFilter?: (patch: Partial<GameFilter>, label?: string) => void;
  onOpenGame: (gameId: number) => void;
  onPlayersNormalized?: (oldNames: string[], result: PlayerRenameResult) => void;
  onNotify: (msg: string) => void;
}

export const PlayersPanel: React.FC<PlayersPanelProps> = ({
  activeDatabaseId,
  activeDatabaseLabel,
  onSelectPlayer,
  onApplyDossierFilter,
  onOpenGame,
  onPlayersNormalized,
  onNotify,
}) => {
  const [query, setQuery] = useState("");
  const [minElo, setMinElo] = useState<string>("");
  const [onlyGm, setOnlyGm] = useState(false);
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [dossierPlayer, setDossierPlayer] = useState<string | null>(null);
  const [selectedMap, setSelectedMap] = useState<Record<string, number>>({});
  const [normalizeModal, setNormalizeModal] = useState<{
    mode: "manual" | "auto";
    seeds: SelectedPlayerSeed[];
  } | null>(null);

  useEffect(() => {
    setSelectedMap({});
  }, [activeDatabaseId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      api
        .searchPlayers({
          databaseId: activeDatabaseId,
          q: query,
          minElo: minElo ? Number(minElo) : undefined,
          titles: onlyGm ? ["GM"] : undefined,
        })
        .then((res) => {
          if (!cancelled) setPlayers(res);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [activeDatabaseId, query, minElo, onlyGm, reloadTick]);

  const selectedEntries: SelectedPlayerSeed[] = Object.entries(selectedMap).map(
    ([name, games]) => ({ name, games })
  );

  const toggleSelect = (p: PlayerSummary) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[p.name] !== undefined) delete next[p.name];
      else next[p.name] = p.games;
      return next;
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="card-panel" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <Users size={15} style={{ color: "var(--accent)" }} />
        <input
          type="text"
          placeholder="Pesquisar jogador pelo nome..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ flex: 2, minWidth: 160 }}
        />
        <input
          type="number"
          placeholder="Elo mín. (ex: 2000)"
          value={minElo}
          onChange={(e) => setMinElo(e.target.value)}
          style={{ width: 128 }}
        />
        <button
          className={`pill-tag ${onlyGm ? "active" : ""}`}
          onClick={() => setOnlyGm((v) => !v)}
        >
          Só GM
        </button>
        <button
          className="btn btn-sm btn-blue"
          onClick={() => setNormalizeModal({ mode: "auto", seeds: selectedEntries })}
          title="Detectar nomes duplicados automaticamente ou renomear/mesclar jogadores na base"
        >
          <GitMerge size={12} /> Normalizar Nomes
        </button>
      </div>

      {selectedEntries.length > 0 && (
        <div
          className="card-panel"
          style={{
            borderColor: "var(--accent)",
            background: "color-mix(in srgb, var(--accent) 10%, var(--bg-panel))",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
            padding: "7px 10px",
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 600 }}>
            {selectedEntries.length} jogador(es) selecionado(s) para unificar/renomear
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => setNormalizeModal({ mode: "manual", seeds: selectedEntries })}
            >
              <GitMerge size={12} />{" "}
              {selectedEntries.length > 1 ? "Mesclar Selecionados" : "Renomear Selecionado"}
            </button>
            <button className="btn btn-sm" onClick={() => setSelectedMap({})}>
              Limpar
            </button>
          </div>
        </div>
      )}

      <div style={{ border: "1px solid var(--border-subtle)", borderRadius: 9, overflow: "auto", maxHeight: 500 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: 28, textAlign: "center" }} title="Selecione múltiplos jogadores para mesclar grafias diferentes">
                ✓
              </th>
              <th>Jogador</th>
              <th>Partidas</th>
              <th>Elo Máx.</th>
              <th>Elo Médio</th>
              <th>Desempenho (V / E / D)</th>
              <th>Último Ano</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                  Carregando jogadores...
                </td>
              </tr>
            ) : players.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                  Nenhum jogador encontrado.
                </td>
              </tr>
            ) : (
              players.map((p) => {
                const tot = Math.max(1, p.wins + p.draws + p.losses);
                const wPct = Math.round((p.wins / tot) * 100);
                const dPct = Math.round((p.draws / tot) * 100);
                const lPct = Math.max(0, 100 - wPct - dPct);
                const isChecked = selectedMap[p.name] !== undefined;

                return (
                  <tr
                    key={p.name}
                    onClick={() => setDossierPlayer(p.name)}
                    title="Clique para abrir o Dossiê Completo do Jogador (Elo, Aberturas, Adversários, Melhores Vitórias)"
                  >
                    <td
                      onClick={(e) => e.stopPropagation()}
                      style={{ textAlign: "center", width: 28 }}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleSelect(p)}
                        title="Marcar para mesclar ou renomear"
                      />
                    </td>
                    <td>
                      {p.title && <span className={`title-badge ${p.title}`} style={{ marginRight: 5 }}>{p.title}</span>}
                      <strong>{p.name}</strong>
                    </td>
                    <td className="mono">{p.games.toLocaleString("pt-BR")}</td>
                    <td className="mono" style={{ fontWeight: 700 }}>{p.maxElo ?? "—"}</td>
                    <td className="mono" style={{ color: "var(--text-secondary)" }}>{p.avgElo ?? "—"}</td>
                    <td>
                      <div className="wdl-bar" title={`Vitórias ${p.wins} · Empates ${p.draws} · Derrotas ${p.losses}`}>
                        {wPct > 0 && <div className="wdl-w" style={{ width: `${wPct}%`, background: "#22c55e", color: "#fff" }}>{wPct >= 16 ? `${wPct}%` : ""}</div>}
                        {dPct > 0 && <div className="wdl-d" style={{ width: `${dPct}%` }}>{dPct >= 16 ? `${dPct}%` : ""}</div>}
                        {lPct > 0 && <div className="wdl-b" style={{ width: `${lPct}%`, background: "#ef4444" }}>{lPct >= 16 ? `${lPct}%` : ""}</div>}
                      </div>
                    </td>
                    <td className="mono" style={{ color: "var(--text-secondary)" }}>{p.lastYear ?? "—"}</td>
                    <td onClick={(e) => e.stopPropagation()} style={{ whiteSpace: "nowrap" }}>
                      <button
                        className="btn btn-sm"
                        style={{ padding: "2px 7px", fontSize: 11 }}
                        onClick={() => setDossierPlayer(p.name)}
                        title="Abrir dossiê de estatísticas e repertório"
                      >
                        Dossiê
                      </button>
                      <button
                        className="btn btn-sm btn-ghost"
                        style={{ padding: "2px 6px", fontSize: 11, marginLeft: 2 }}
                        onClick={() =>
                          setNormalizeModal({
                            mode: "manual",
                            seeds: [{ name: p.name, games: p.games }],
                          })
                        }
                        title="Renomear ou mesclar este jogador na base"
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        className="btn btn-sm btn-ghost"
                        style={{ padding: "2px 6px", fontSize: 11, marginLeft: 2 }}
                        onClick={() => onSelectPlayer(p.name)}
                        title="Filtrar partidas deste jogador na Base"
                      >
                        <Filter size={11} />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {dossierPlayer && (
        <PlayerProfileModal
          databaseId={activeDatabaseId}
          playerName={dossierPlayer}
          onClose={() => setDossierPlayer(null)}
          onOpenGame={onOpenGame}
          onFilterPlayerGames={onSelectPlayer}
          onApplyDossierFilter={onApplyDossierFilter}
        />
      )}

      {normalizeModal && (
        <PlayerNormalizeModal
          databaseId={activeDatabaseId}
          databaseLabel={activeDatabaseLabel}
          initialMode={normalizeModal.mode}
          initialSelected={normalizeModal.seeds}
          initialSearchQuery={query}
          onClose={() => setNormalizeModal(null)}
          onRenamed={(oldNames, result) => {
            setSelectedMap((prev) => {
              const next = { ...prev };
              for (const nm of oldNames) delete next[nm];
              return next;
            });
            setReloadTick((t) => t + 1);
            onPlayersNormalized?.(oldNames, result);
          }}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
