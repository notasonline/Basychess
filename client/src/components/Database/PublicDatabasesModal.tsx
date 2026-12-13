import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  CloudDownload,
  Crown,
  Database,
  ExternalLink,
  Globe,
  HardDrive,
  Loader2,
  Newspaper,
  RefreshCw,
  Search,
  Trophy,
  Upload,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import type {
  DatabaseInfo,
  PublicCatalogBroadcast,
  PublicCatalogResponse,
  PublicDownloadJobStatus,
  PublicDownloadRequest,
} from "@basychess/shared";
import { api } from "../../services/api";
import { useI18n } from "../../i18n";

interface PublicDatabasesModalProps {
  databases: DatabaseInfo[];
  activeDatabaseId: string;
  onClose: () => void;
  onRefreshDatabases: () => Promise<void>;
  onSelectDatabase: (dbId: string) => void;
  onOpenImportModal: () => void;
  onNotify: (msg: string) => void;
}

type CatalogTab = "twic" | "legends" | "elite" | "broadcasts" | "external";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function formatMonthLabel(ym: string, isEn: boolean): string {
  const [y, m] = ym.split("-");
  const names = isEn
    ? ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    : ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${names[idx]}/${y}` : ym;
}

export const PublicDatabasesModal: React.FC<PublicDatabasesModalProps> = ({
  databases,
  activeDatabaseId,
  onClose,
  onRefreshDatabases,
  onSelectDatabase,
  onOpenImportModal,
  onNotify,
}) => {
  const { isEn, tr } = useI18n();
  const [tab, setTab] = useState<CatalogTab>("twic");
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Target destination settings
  const [targetMode, setTargetMode] = useState<"new" | "existing">("new");
  const [targetDatabaseId, setTargetDatabaseId] = useState<string>(
    activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || ""
  );
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  // TWIC custom range
  const [twicFrom, setTwicFrom] = useState<string>("");
  const [twicTo, setTwicTo] = useState<string>("");

  // Legends search
  const [legendQuery, setLegendQuery] = useState("");

  // Lichess Elite year filter
  const [eliteYear, setEliteYear] = useState<string>("all");

  // Broadcasts search
  const [broadcastQuery, setBroadcastQuery] = useState("");
  const [broadcastResults, setBroadcastResults] = useState<PublicCatalogBroadcast[] | null>(null);
  const [searchingBroadcasts, setSearchingBroadcasts] = useState(false);

  // Active download job
  const [activeJob, setActiveJob] = useState<PublicDownloadJobStatus | null>(null);
  const pollRef = useRef<number | null>(null);

  const loadCatalog = async (refresh = false) => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const res = await api.getPublicDatabasesCatalog(refresh);
      setCatalog(res);
      setTwicTo(String(res.twic.latestIssue));
      setTwicFrom(String(Math.max(920, res.twic.latestIssue - 3)));
    } catch (err: any) {
      setCatalogError(err.message || "Não foi possível carregar o catálogo público.");
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    void loadCatalog(false);
    return () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    };
  }, []);

  const isJobRunning =
    activeJob !== null &&
    (activeJob.status === "downloading" ||
      activeJob.status === "extracting" ||
      activeJob.status === "importing");

  const startDownload = async (req: Omit<PublicDownloadRequest, "targetMode" | "targetDatabaseId" | "skipDuplicates">) => {
    if (isJobRunning) return;
    if (targetMode === "existing" && !targetDatabaseId) {
      onNotify("Selecione uma base de destino existente ou mude para 'Criar nova base'.");
      return;
    }
    try {
      const started = await api.startPublicDatabaseDownload({
        ...req,
        targetMode,
        targetDatabaseId: targetMode === "existing" ? targetDatabaseId : undefined,
        skipDuplicates,
      });
      setActiveJob(started);

      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        try {
          const st = await api.getPublicDownloadJob(started.jobId);
          setActiveJob(st);
          if (st.status === "done" || st.status === "error" || st.status === "cancelled") {
            if (pollRef.current !== null) {
              window.clearInterval(pollRef.current);
              pollRef.current = null;
            }
            if (st.status === "done") {
              await onRefreshDatabases();
              if (st.databaseId) onSelectDatabase(st.databaseId);
              onNotify(st.stageText);
            }
          }
        } catch {
          if (pollRef.current !== null) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
        }
      }, 450);
    } catch (err: any) {
      onNotify(`Erro ao iniciar download: ${err.message}`);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob) return;
    try {
      await api.cancelPublicDownloadJob(activeJob.jobId);
    } catch {}
  };

  const handleTwicCustomDownload = () => {
    const a = Math.floor(Number(twicFrom));
    const b = Math.floor(Number(twicTo));
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 920 || b < 920) {
      onNotify("Informe números de edição TWIC válidos (ex: 1670 até 1674).");
      return;
    }
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    if (hi - lo + 1 > 25) {
      onNotify("Baixe no máximo 25 semanas do TWIC por vez para manter a estabilidade.");
      return;
    }
    const issues = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    void startDownload({
      sourceType: "twic",
      label: lo === hi ? `TWIC #${lo}` : `TWIC #${lo}–${hi}`,
      twicIssues: issues,
    });
  };

  const handleSearchBroadcasts = async () => {
    setSearchingBroadcasts(true);
    try {
      const res = await api.searchPublicBroadcasts(broadcastQuery);
      setBroadcastResults(res);
    } catch (err: any) {
      onNotify(`Erro ao pesquisar torneios: ${err.message}`);
    } finally {
      setSearchingBroadcasts(false);
    }
  };

  const filteredLegends = useMemo(() => {
    const list = catalog?.legends || [];
    const q = legendQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.title.toLowerCase().includes(q) ||
        l.description.toLowerCase().includes(q)
    );
  }, [catalog?.legends, legendQuery]);

  const eliteYears = useMemo(() => {
    const months = catalog?.lichessEliteMonths || [];
    const yrs = Array.from(new Set(months.map((m) => m.month.slice(0, 4)))).sort((a, b) => b.localeCompare(a));
    return yrs;
  }, [catalog?.lichessEliteMonths]);

  const filteredEliteMonths = useMemo(() => {
    const months = catalog?.lichessEliteMonths || [];
    if (eliteYear === "all") return months;
    return months.filter((m) => m.month.startsWith(eliteYear));
  }, [catalog?.lichessEliteMonths, eliteYear]);

  const shownBroadcasts = broadcastResults !== null ? broadcastResults : catalog?.broadcasts || [];

  const dlPct =
    activeJob && activeJob.status === "downloading" && activeJob.totalBytes > 0
      ? Math.min(100, Math.round((activeJob.downloadedBytes / activeJob.totalBytes) * 100))
      : null;

  return (
    <div className="modal-backdrop" onClick={() => !isJobRunning && onClose()}>
      <div className="modal-card" style={{ maxWidth: 920 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CloudDownload size={17} style={{ color: "var(--accent)" }} />
            {tr("Catálogo de Bases Públicas de Xadrez", "Public Chess Databases Catalog")}
          </h3>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              className="btn btn-sm btn-ghost"
              disabled={loadingCatalog || isJobRunning}
              onClick={() => void loadCatalog(true)}
              title={tr("Atualizar lista de edições TWIC, Lichess Elite e Torneios", "Refresh TWIC issues, Lichess Elite, and Broadcasts")}
            >
              <RefreshCw size={12} /> {tr("Atualizar", "Refresh")}
            </button>
            <button
              className="btn btn-icon btn-ghost"
              onClick={() => {
                if (isJobRunning) {
                  onNotify(tr("Aguarde ou cancele o download em andamento antes de fechar.", "Wait or cancel the active download before closing."));
                  return;
                }
                onClose();
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Tabs Bar */}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn-sm ${tab === "twic" ? "btn-primary" : ""}`}
              onClick={() => setTab("twic")}
            >
              <Newspaper size={13} /> {tr("TWIC Semanal (OTB)", "Weekly TWIC (OTB)")}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === "legends" ? "btn-primary" : ""}`}
              onClick={() => setTab("legends")}
            >
              <Crown size={13} /> {tr("Lendas e Campeões", "Legends & Champions")}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === "elite" ? "btn-primary" : ""}`}
              onClick={() => setTab("elite")}
            >
              <Zap size={13} /> Lichess Elite (2500+)
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === "broadcasts" ? "btn-primary" : ""}`}
              onClick={() => setTab("broadcasts")}
            >
              <Trophy size={13} /> {tr("Torneios Recentes", "Recent Tournaments")}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${tab === "external" ? "btn-primary" : ""}`}
              onClick={() => setTab("external")}
            >
              <HardDrive size={13} /> {tr("MegaBases Externas", "External MegaBases")}
            </button>
          </div>

          {/* Destination Bar (for tabs 1-4) */}
          {tab !== "external" && (
            <div
              className="card-panel"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "wrap",
                padding: "7px 10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <Database size={13} style={{ color: "var(--accent)" }} />
                <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                  {tr("Destino:", "Target:")}
                </span>
                <button
                  type="button"
                  className={`pill-tag ${targetMode === "new" ? "active" : ""}`}
                  disabled={isJobRunning}
                  onClick={() => setTargetMode("new")}
                >
                  {tr("Criar nova base", "Create new DB")}
                </button>
                <button
                  type="button"
                  className={`pill-tag ${targetMode === "existing" ? "active" : ""}`}
                  disabled={isJobRunning || databases.length === 0}
                  onClick={() => {
                    setTargetMode("existing");
                    if (!targetDatabaseId && databases[0]) setTargetDatabaseId(databases[0].id);
                  }}
                >
                  {tr("Adicionar a base existente", "Append to existing DB")}
                </button>
                {targetMode === "existing" && databases.length > 0 && (
                  <select
                    value={targetDatabaseId}
                    disabled={isJobRunning}
                    onChange={(e) => setTargetDatabaseId(e.target.value)}
                    style={{ maxWidth: 260, fontSize: 11.5, padding: "3px 7px" }}
                  >
                    {databases.map((db) => (
                      <option key={db.id} value={db.id}>
                        {db.name} ({db.gameCount.toLocaleString(isEn ? "en-US" : "pt-BR")})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <label
                className={`pill-tag ${skipDuplicates ? "active" : ""}`}
                style={{ fontSize: 11, cursor: "pointer" }}
                title={tr("Evita duplicar partidas já existentes na base de destino", "Avoid duplicating games already present in destination DB")}
              >
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  disabled={isJobRunning}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  style={{ marginRight: 5 }}
                />
                {tr("Ignorar duplicadas", "Skip duplicates")}
              </label>
            </div>
          )}

          {/* Live Progress Banner */}
          {activeJob && (
            <div
              className="card-panel"
              style={{
                borderColor:
                  activeJob.status === "error"
                    ? "var(--danger)"
                    : activeJob.status === "done"
                    ? "#22c55e"
                    : "var(--accent)",
                background:
                  activeJob.status === "done"
                    ? "rgba(34, 197, 94, 0.08)"
                    : activeJob.status === "error"
                    ? "rgba(239, 68, 68, 0.08)"
                    : "color-mix(in srgb, var(--accent) 10%, var(--bg-surface))",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 700 }}>
                  {isJobRunning && <Loader2 size={14} className="spin" style={{ color: "var(--accent)" }} />}
                  {activeJob.status === "done" && <CheckCircle2 size={15} style={{ color: "#22c55e" }} />}
                  {(activeJob.status === "error" || activeJob.status === "cancelled") && (
                    <XCircle size={15} style={{ color: "var(--danger)" }} />
                  )}
                  <span>{activeJob.stageText}</span>
                </div>

                {isJobRunning ? (
                  <button className="btn btn-sm btn-danger" onClick={handleCancelJob}>
                    {tr("Cancelar", "Cancel")}
                  </button>
                ) : (
                  <button className="btn btn-sm btn-ghost" onClick={() => setActiveJob(null)}>
                    {tr("Fechar aviso", "Dismiss")}
                  </button>
                )}
              </div>

              {isJobRunning && (
                <>
                  <div
                    style={{
                      width: "100%",
                      height: 7,
                      borderRadius: 999,
                      background: "var(--bg-app)",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width:
                          activeJob.status === "downloading" && dlPct !== null
                            ? `${dlPct}%`
                            : activeJob.status === "extracting"
                            ? "60%"
                            : "85%",
                        background: "var(--accent)",
                        transition: "width 0.25s ease",
                      }}
                    />
                  </div>
                  <div
                    className="mono"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 11,
                      color: "var(--text-secondary)",
                    }}
                  >
                    <span>
                      {activeJob.status === "downloading"
                        ? activeJob.totalBytes > 0
                          ? `${formatBytes(activeJob.downloadedBytes)} / ${formatBytes(activeJob.totalBytes)} (${dlPct}%)`
                          : `${formatBytes(activeJob.downloadedBytes)} ${tr("baixados", "downloaded")}`
                        : activeJob.status === "extracting"
                        ? tr("Descompactando PGN temporário...", "Extracting temporary PGN...")
                        : `${tr("Partidas importadas:", "Games imported:")} ${activeJob.importedGames.toLocaleString(isEn ? "en-US" : "pt-BR")}`}
                    </span>
                    <span>
                      {tr("Etapa", "Step")} {activeJob.currentStep}/{activeJob.totalSteps} · {tr("temporários serão apagados ao fim", "temp files auto-deleted at end")}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Main Tab Content */}
          {loadingCatalog && !catalog ? (
            <div className="card-panel" style={{ textAlign: "center", padding: 32, color: "var(--text-muted)" }}>
              {tr("Consultando edições mais recentes (TWIC, Lichess Elite e Torneios Oficiais)...", "Fetching latest issues (TWIC, Lichess Elite, and Official Broadcasts)...")}
            </div>
          ) : catalogError && !catalog ? (
            <div className="card-panel" style={{ color: "var(--danger)" }}>
              {catalogError}
            </div>
          ) : (
            <>
              {/* TAB 1: TWIC */}
              {tab === "twic" && catalog && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div className="card-panel" style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                    <strong>The Week in Chess (TWIC)</strong>{" "}
                    {tr(
                      "reúne toda semana os principais torneios presenciais (OTB) do mundo (~2.500 a 4.000 partidas por semana). Ideal para manter sua MegaBase sempre atualizada!",
                      "collects the world's top over-the-board (OTB) tournaments every week (~2,500–4,000 games/week). Ideal for keeping your MegaBase up to date!"
                    )}
                    <div style={{ marginTop: 4, fontSize: 11.5 }}>
                      {tr("Edição mais recente detectada:", "Latest detected issue:")}{" "}
                      <strong className="mono" style={{ color: "var(--accent)" }}>
                        TWIC #{catalog.twic.latestIssue}
                      </strong>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                    {[
                      {
                        title: tr("Última Semana", "Latest Week"),
                        subtitle: tr(
                          `Edição #${catalog.twic.latestIssue} (~3 mil partidas · ~2,5 MB)`,
                          `Issue #${catalog.twic.latestIssue} (~3k games · ~2.5 MB)`
                        ),
                        issues: [catalog.twic.latestIssue],
                        label: `TWIC #${catalog.twic.latestIssue}`,
                      },
                      {
                        title: tr("Últimas 4 Semanas (1 mês)", "Last 4 Weeks (1 month)"),
                        subtitle: tr(
                          `Edições #${catalog.twic.latestIssue - 3} a #${catalog.twic.latestIssue} (~12 mil partidas · ~10 MB)`,
                          `Issues #${catalog.twic.latestIssue - 3} to #${catalog.twic.latestIssue} (~12k games · ~10 MB)`
                        ),
                        issues: Array.from({ length: 4 }, (_, i) => catalog.twic.latestIssue - 3 + i),
                        label: `TWIC #${catalog.twic.latestIssue - 3}–${catalog.twic.latestIssue}`,
                      },
                      {
                        title: tr("Últimas 12 Semanas (Trimestre)", "Last 12 Weeks (Quarter)"),
                        subtitle: tr(
                          `Edições #${catalog.twic.latestIssue - 11} a #${catalog.twic.latestIssue} (~35 mil partidas · ~30 MB)`,
                          `Issues #${catalog.twic.latestIssue - 11} to #${catalog.twic.latestIssue} (~35k games · ~30 MB)`
                        ),
                        issues: Array.from({ length: 12 }, (_, i) => catalog.twic.latestIssue - 11 + i),
                        label: `TWIC #${catalog.twic.latestIssue - 11}–${catalog.twic.latestIssue}`,
                      },
                    ].map((preset) => (
                      <div
                        key={preset.title}
                        className="card-panel"
                        style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 8 }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{preset.title}</div>
                          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 3 }}>
                            {preset.subtitle}
                          </div>
                        </div>
                        <button
                          className="btn btn-sm btn-primary"
                          disabled={isJobRunning}
                          onClick={() =>
                            void startDownload({
                              sourceType: "twic",
                              label: preset.label,
                              twicIssues: preset.issues,
                            })
                          }
                        >
                          <CloudDownload size={13} /> {tr("Baixar e Importar", "Download & Import")}
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Custom TWIC Range */}
                  <div
                    className="card-panel"
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
                      <strong>{tr("Intervalo personalizado:", "Custom range:")}</strong>
                      <span>{tr("De #", "From #")}</span>
                      <input
                        type="number"
                        value={twicFrom}
                        onChange={(e) => setTwicFrom(e.target.value)}
                        style={{ width: 78 }}
                      />
                      <span>{tr("até #", "to #")}</span>
                      <input
                        type="number"
                        value={twicTo}
                        onChange={(e) => setTwicTo(e.target.value)}
                        style={{ width: 78 }}
                      />
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {tr("(máx. 25 semanas por vez)", "(max 25 weeks at once)")}
                      </span>
                    </div>
                    <button
                      className="btn btn-sm"
                      disabled={isJobRunning}
                      onClick={handleTwicCustomDownload}
                    >
                      <CloudDownload size={13} /> {tr("Baixar Intervalo", "Download Range")}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: LEGENDS & WORLD CHAMPIONS */}
              {tab === "legends" && catalog && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Search size={14} style={{ color: "var(--text-muted)" }} />
                    <input
                      type="text"
                      placeholder={tr("Buscar campeão ou lenda (ex: Carlsen, Tal, Fischer, Kasparov, Gukesh)...", "Search champion or legend (e.g., Carlsen, Tal, Fischer, Kasparov)...")}
                      value={legendQuery}
                      onChange={(e) => setLegendQuery(e.target.value)}
                      style={{ flex: 1 }}
                    />
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {filteredLegends.length} {tr("coleções verificadas (PGN Mentor)", "verified collections (PGN Mentor)")}
                    </span>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(265px, 1fr))",
                      gap: 8,
                      maxHeight: 380,
                      overflow: "auto",
                      paddingRight: 2,
                    }}
                  >
                    {filteredLegends.map((leg) => (
                      <div
                        key={leg.id}
                        className="card-panel"
                        style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 6 }}
                      >
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                            <strong style={{ fontSize: 12.5 }}>{leg.name}</strong>
                            <span className="mono" style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                              {leg.sizeKb >= 1024 ? `${(leg.sizeKb / 1024).toFixed(1)} MB` : `${leg.sizeKb} KB`}
                            </span>
                          </div>
                          <div style={{ fontSize: 11, color: "var(--accent)", fontWeight: 600 }}>
                            {leg.title} · {leg.era}
                          </div>
                          <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 3, lineHeight: 1.35 }}>
                            {leg.description}
                          </div>
                        </div>

                        <button
                          className="btn btn-sm btn-primary"
                          disabled={isJobRunning}
                          onClick={() =>
                            void startDownload({
                              sourceType: "legend",
                              label: leg.name,
                              legendId: leg.id,
                            })
                          }
                        >
                          <CloudDownload size={12} /> {tr("Baixar Coleção", "Download Collection")}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 3: LICHESS ELITE */}
              {tab === "elite" && catalog && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="card-panel" style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                    <strong>Lichess Elite Database</strong> (<code>database.nikonoel.fr</code>){" "}
                    {tr(
                      "contém partidas avaliadas de jogadores 2500+ contra 2300+ (sem bullet). Cada mês traz entre 100 mil e 300 mil partidas de alto nível (~25–60 MB compactado).",
                      "contains rated games from 2500+ vs 2300+ players (no bullet). Each month includes 100k–300k high-level games (~25–60 MB compressed)."
                    )}
                  </div>

                  {catalog.lichessEliteMonths.length === 0 ? (
                    <div className="card-panel" style={{ color: "var(--text-muted)", fontSize: 12 }}>
                      {tr("Não foi possível obter a lista de meses no momento. Clique em Atualizar para tentar novamente.", "Could not fetch month list right now. Click Refresh to try again.")}
                    </div>
                  ) : (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11.5, color: "var(--text-muted)", fontWeight: 600 }}>{tr("Ano:", "Year:")}</span>
                        <button
                          type="button"
                          className={`pill-tag ${eliteYear === "all" ? "active" : ""}`}
                          onClick={() => setEliteYear("all")}
                        >
                          {tr("Todos", "All")} ({catalog.lichessEliteMonths.length})
                        </button>
                        {eliteYears.map((yr) => (
                          <button
                            key={yr}
                            type="button"
                            className={`pill-tag ${eliteYear === yr ? "active" : ""}`}
                            onClick={() => setEliteYear(yr)}
                          >
                            {yr}
                          </button>
                        ))}
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fill, minmax(195px, 1fr))",
                          gap: 7,
                          maxHeight: 340,
                          overflow: "auto",
                          paddingRight: 2,
                        }}
                      >
                        {filteredEliteMonths.map((m) => (
                          <div
                            key={m.month}
                            className="card-panel"
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 6,
                              padding: "7px 9px",
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 12.5 }}>{formatMonthLabel(m.month, isEn)}</div>
                              <div className="mono" style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                                {m.month}
                              </div>
                            </div>
                            <button
                              className="btn btn-sm btn-primary"
                              disabled={isJobRunning}
                              onClick={() =>
                                void startDownload({
                                  sourceType: "lichess-elite",
                                  label: `Lichess Elite ${m.month}`,
                                  lichessEliteMonth: m.month,
                                })
                              }
                            >
                              <CloudDownload size={12} /> {tr("Baixar", "Download")}
                            </button>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 4: RECENT OTB TOURNAMENTS (BROADCASTS) */}
              {tab === "broadcasts" && catalog && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <Search size={14} style={{ color: "var(--text-muted)" }} />
                    <input
                      type="text"
                      placeholder={tr("Pesquisar torneio OTB (ex: Tata Steel, Candidates, FIDE, World, Brasil)...", "Search OTB tournament (e.g., Tata Steel, Candidates, FIDE, World)...")}
                      value={broadcastQuery}
                      onChange={(e) => setBroadcastQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleSearchBroadcasts();
                      }}
                      style={{ flex: 1 }}
                    />
                    <button
                      className="btn btn-sm btn-primary"
                      disabled={searchingBroadcasts}
                      onClick={() => void handleSearchBroadcasts()}
                    >
                      {searchingBroadcasts ? tr("Buscando...", "Searching...") : tr("Buscar", "Search")}
                    </button>
                    {broadcastResults !== null && (
                      <button
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          setBroadcastQuery("");
                          setBroadcastResults(null);
                        }}
                      >
                        {tr("Recentes", "Recent")}
                      </button>
                    )}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 7,
                      maxHeight: 365,
                      overflow: "auto",
                      paddingRight: 2,
                    }}
                  >
                    {shownBroadcasts.length === 0 ? (
                      <div className="card-panel" style={{ textAlign: "center", color: "var(--text-muted)", padding: 20 }}>
                        {tr("Nenhum torneio encontrado.", "No tournaments found.")}
                      </div>
                    ) : (
                      shownBroadcasts.map((b) => (
                        <div
                          key={b.id}
                          className="card-panel"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            padding: "8px 10px",
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              {b.ongoing && (
                                <span
                                  style={{
                                    fontSize: 9.5,
                                    fontWeight: 800,
                                    padding: "1px 6px",
                                    borderRadius: 999,
                                    background: "rgba(244, 63, 94, 0.18)",
                                    color: "#fb7185",
                                    border: "1px solid rgba(244, 63, 94, 0.45)",
                                  }}
                                >
                                  {tr("AO VIVO", "LIVE")}
                                </span>
                              )}
                              <strong style={{ fontSize: 12.5 }}>{b.name}</strong>
                              {b.dates && (
                                <span className="mono" style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                                  {b.dates}
                                </span>
                              )}
                            </div>
                            {b.description && (
                              <div
                                style={{
                                  fontSize: 11,
                                  color: "var(--text-secondary)",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  marginTop: 2,
                                }}
                              >
                                {b.description}
                              </div>
                            )}
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                            <a
                              href={b.url}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-ghost"
                              style={{ textDecoration: "none" }}
                              title={tr("Ver página do torneio no navegador", "Open tournament page in browser")}
                            >
                              <Globe size={12} />
                            </a>
                            <button
                              className="btn btn-sm btn-primary"
                              disabled={isJobRunning}
                              onClick={() =>
                                void startDownload({
                                  sourceType: "broadcast",
                                  label: b.name,
                                  broadcastId: b.id,
                                })
                              }
                            >
                              <CloudDownload size={12} /> {tr("Baixar PGN", "Download PGN")}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: EXTERNAL MEGABASES (GUIDED) */}
              {tab === "external" && catalog && (
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  <div className="card-panel" style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                    {tr(
                      "MegaBases com milhões de partidas (vários GB) ficam hospedadas em servidores externos (Google Drive / SourceForge). Baixe o arquivo .pgn ou .zip no site oficial abaixo e importe direto no nosso motor C++20!",
                      "Multi-million game MegaBases (several GB) are hosted on external mirrors (Google Drive / SourceForge). Download the .pgn or .zip file below and import directly into our C++20 core!"
                    )}
                  </div>

                  {catalog.externalMegaBases.map((mb) => (
                    <div
                      key={mb.id}
                      className="card-panel"
                      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}
                    >
                      <div style={{ flex: 1, minWidth: 240 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong style={{ fontSize: 13 }}>{mb.name}</strong>
                          <span className="pill-tag active" style={{ fontSize: 10.5 }}>
                            {mb.gamesLabel}
                          </span>
                          <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            {mb.sizeLabel}
                          </span>
                        </div>
                        <p style={{ margin: "5px 0 0", fontSize: 11.5, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                          {mb.description}
                        </p>
                      </div>

                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        <a
                          href={mb.url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm btn-primary"
                          style={{ textDecoration: "none" }}
                        >
                          <ExternalLink size={12} /> {tr("Abrir Site Oficial", "Open Official Site")}
                        </a>
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            onClose();
                            onOpenImportModal();
                          }}
                        >
                          <Upload size={12} /> {tr("Já baixei → Importar", "Already downloaded → Import")}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
