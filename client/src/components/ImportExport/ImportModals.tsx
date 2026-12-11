import React, { useEffect, useState } from "react";
import { Download, FileText, FolderOpen, Globe, Square, Upload, X } from "lucide-react";
import type { DatabaseInfo, GameFilter } from "@basychess/shared";
import { api } from "../../services/api";

export interface ImportJobProgress {
  jobId: string;
  databaseId: string;
  stage: string;
  done: boolean;
  canceled?: boolean;
  error?: string;
  scanned?: number;
  imported: number;
  skipped: number;
  errors: number;
  bytesRead?: number;
  totalBytes?: number;
  percent: number;
  gamesPerSec?: number;
}

// === Multi-Format Database & Single Game Import / Export Modal ===

interface ImportExportModalProps {
  databases: DatabaseInfo[];
  activeDatabaseId: string;
  currentFilter: GameFilter;
  importProgress: ImportJobProgress | null;
  onClearImportProgress: () => void;
  onClose: () => void;
  onImported: (databaseId: string, openGameId?: number) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  databases,
  activeDatabaseId,
  currentFilter,
  importProgress,
  onClearImportProgress,
  onClose,
  onImported,
  onNotify,
}) => {
  const defaultDb = activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || "";
  const [tab, setTab] = useState<"file" | "paste" | "export">("file");
  const [targetDbId, setTargetDbId] = useState(defaultDb);
  const [createNew, setCreateNew] = useState(databases.length === 0);
  const [newName, setNewName] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [maxIndexPlies, setMaxIndexPlies] = useState<number>(20);
  const [preMinElo, setPreMinElo] = useState<string>("");
  const [preMinYear, setPreMinYear] = useState<string>("");
  const [preMaxGames, setPreMaxGames] = useState<string>("");
  const [pasteText, setPasteText] = useState("");
  const [pasteFormat, setPasteFormat] = useState<"pgn" | "fen" | "json">("pgn");
  const [openImmediately, setOpenImmediately] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [nativeFile, setNativeFile] = useState<{
    filePath: string;
    fileName: string;
    sizeBytes: number;
  } | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // React to streaming import completion over WebSocket
  useEffect(() => {
    if (!activeJobId || !importProgress || importProgress.jobId !== activeJobId) return;
    if (importProgress.done) {
      setBusy(false);
      setActiveJobId(null);
      if (importProgress.error) {
        onNotify(`Erro na importação: ${importProgress.error}`);
      } else if (importProgress.canceled) {
        onNotify(
          `Importação interrompida: ${importProgress.imported.toLocaleString("pt-BR")} partidas já salvas.`
        );
        void onImported(importProgress.databaseId);
      } else {
        onNotify(
          `Importação concluída: ${importProgress.imported.toLocaleString("pt-BR")} partida(s) importadas (${importProgress.skipped.toLocaleString("pt-BR")} duplicadas ignoradas).`
        );
        void onImported(importProgress.databaseId).then(() => {
          onClearImportProgress();
          onClose();
        });
      }
    }
  }, [activeJobId, importProgress, onImported, onNotify, onClose, onClearImportProgress]);

  const resolveTargetDb = async (): Promise<string> => {
    if (createNew) {
      if (!newName.trim()) throw new Error("Informe o nome da nova base.");
      const created = await api.createDatabase(newName.trim(), "Base importada");
      return created.id;
    }
    if (!targetDbId) throw new Error("Selecione uma base de destino ou crie uma nova.");
    return targetDbId;
  };

  const handleBrowseNative = async () => {
    try {
      const res = await api.browseImportFile();
      if (!res.canceled && res.filePath && res.fileName) {
        const sizeBytes = res.sizeBytes || 0;
        setNativeFile({
          filePath: res.filePath,
          fileName: res.fileName,
          sizeBytes,
        });
        setSelectedFile(null);
        // Auto-select pre-aggregated Opening Tree + 2-byte moves_blob mode for multi-GB files!
        if (sizeBytes >= 20 * 1024 * 1024) {
          setMaxIndexPlies(20);
        }
        if (createNew && !newName.trim()) {
          setNewName(res.fileName.replace(/\.(pgn|gz|zip|json|fen|epd)+$/gi, ""));
        }
      }
    } catch (err: any) {
      onNotify(`Erro ao abrir seletor: ${err.message}`);
    }
  };

  const handleFileImport = async () => {
    if (!nativeFile && !selectedFile) return;
    if (selectedFile && selectedFile.size > 150 * 1024 * 1024) {
      onNotify("Para arquivos maiores que 150 MB (ex: 5 GB), clique no botão azul 'Selecionar Arquivo no PC' para ler direto do disco sem copiar!");
      return;
    }
    setBusy(true);
    onClearImportProgress();
    try {
      const dbId = await resolveTargetDb();
      const res = nativeFile
        ? await api.importPathStreaming(dbId, nativeFile.filePath, {
            skipDuplicates,
            maxIndexPlies,
            megaBaseMode: nativeFile.sizeBytes >= 20 * 1024 * 1024,
            minElo: preMinElo ? Number(preMinElo) : null,
            minYear: preMinYear ? Number(preMinYear) : null,
            maxGames: preMaxGames ? Number(preMaxGames) : null,
          })
        : await api.importFile(dbId, selectedFile!, skipDuplicates, maxIndexPlies);
      setActiveJobId(res.jobId);
    } catch (err: any) {
      setBusy(false);
      onNotify(`Erro na importação: ${err.message}`);
    }
  };

  const handleCancelJob = async () => {
    if (activeJobId) {
      await api.cancelImportJob(activeJobId);
    }
  };

  const handlePasteImport = async () => {
    if (!pasteText.trim()) return;
    setBusy(true);
    try {
      const dbId = await resolveTargetDb();
      const res = await api.importText(dbId, pasteText, pasteFormat, skipDuplicates);
      onNotify(`Importado: ${res.imported} partida(s).`);
      const firstId = openImmediately && res.gameIds?.length ? res.gameIds[0] : undefined;
      await onImported(dbId, firstId);
      onClose();
    } catch (err: any) {
      onNotify(`Erro na importação: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async (fmt: "pgn" | "json" | "csv" | "fen") => {
    setBusy(true);
    try {
      await api.exportGames(currentFilter, fmt);
      onNotify(`Base exportada em formato .${fmt.toUpperCase()}!`);
    } catch (err: any) {
      onNotify(`Erro ao exportar: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  };

  const isMegaFile = Boolean(nativeFile && nativeFile.sizeBytes >= 20 * 1024 * 1024);

  const currentJobProg =
    activeJobId && importProgress && importProgress.jobId === activeJobId ? importProgress : null;

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <FileText size={17} /> Importar e Exportar Bases
          </h3>
          <button className="btn btn-icon btn-ghost" disabled={busy} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="chip-row">
            <button className={`btn btn-sm ${tab === "file" ? "btn-active" : ""}`} disabled={busy} onClick={() => setTab("file")}>
              <Upload size={13} /> Importar Arquivo (Suporta Bases Gigantes!)
            </button>
            <button className={`btn btn-sm ${tab === "paste" ? "btn-active" : ""}`} disabled={busy} onClick={() => setTab("paste")}>
              <FileText size={13} /> Colar Partida Única (PGN / FEN)
            </button>
            <button className={`btn btn-sm ${tab === "export" ? "btn-active" : ""}`} disabled={busy} onClick={() => setTab("export")}>
              <Download size={13} /> Exportar Base
            </button>
          </div>

          {tab !== "export" && (
            <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input
                    type="radio"
                    checked={!createNew}
                    disabled={busy || databases.length === 0}
                    onChange={() => setCreateNew(false)}
                  />
                  Adicionar a uma base existente
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input type="radio" checked={createNew} disabled={busy} onChange={() => setCreateNew(true)} />
                  Criar nova base de dados
                </label>
              </div>

              {!createNew ? (
                <select value={targetDbId} disabled={busy} onChange={(e) => setTargetDbId(e.target.value)}>
                  {databases.map((db) => (
                    <option key={db.id} value={db.id}>
                      {db.name} ({db.gameCount.toLocaleString("pt-BR")} partidas)
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  disabled={busy}
                  placeholder="Nome da nova base..."
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
              )}

              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-secondary)" }}>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                  />
                  Ignorar partidas duplicadas
                </label>

                {tab === "file" && (
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-secondary)" }}>
                    Índice de posições:
                    <select
                      disabled={busy}
                      value={maxIndexPlies}
                      onChange={(e) => setMaxIndexPlies(Number(e.target.value))}
                      style={{ padding: "3px 6px", fontSize: 11.5 }}
                    >
                      <option value={20}>Árvore Pré-Agregada + BLOB 2 bytes (10 lances — Recomendado p/ 5 GB)</option>
                      <option value={16}>Árvore Pré-Agregada Rápida (8 lances — MegaBases)</option>
                      <option value={30}>Árvore Profunda (15 lances)</option>
                      <option value={0}>Ultra-Rápido — Só Cabeçalhos (sem Árvore)</option>
                    </select>
                  </label>
                )}
              </div>

              {tab === "file" && nativeFile && (
                <div
                  style={{
                    borderTop: "1px solid var(--border-subtle)",
                    paddingTop: 8,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary)" }}>
                    PRÉ-FILTROS OPCIONAIS NA IMPORTAÇÃO (acelera muito em bases de 5 GB!)
                  </div>
                  <div className="form-grid">
                    <div className="field-group">
                      <label>Elo Mínimo (ex: 2200)</label>
                      <input
                        type="number"
                        disabled={busy}
                        placeholder="Todos"
                        value={preMinElo}
                        onChange={(e) => setPreMinElo(e.target.value)}
                      />
                    </div>
                    <div className="field-group">
                      <label>Ano Mínimo (ex: 2015)</label>
                      <input
                        type="number"
                        disabled={busy}
                        placeholder="Todos"
                        value={preMinYear}
                        onChange={(e) => setPreMinYear(e.target.value)}
                      />
                    </div>
                    <div className="field-group">
                      <label>Máx. de Partidas (ex: 100000)</label>
                      <input
                        type="number"
                        disabled={busy}
                        placeholder="Todas"
                        value={preMaxGames}
                        onChange={(e) => setPreMaxGames(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "file" && (
            <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                Leitura em <strong>streaming direto do disco</strong> (sem limite de tamanho): aceita{" "}
                <strong>.pgn</strong>, <strong>.pgn.gz</strong>, <strong>.zip</strong>,{" "}
                <strong>.json</strong>, <strong>.fen</strong> e <strong>.epd</strong>.
              </div>

              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <button className="btn btn-blue" disabled={busy} onClick={handleBrowseNative}>
                  <FolderOpen size={14} /> Selecionar Arquivo no PC (Recomendado p/ Bases Grandes)
                </button>
                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>ou</span>
                <input
                  type="file"
                  disabled={busy}
                  accept=".pgn,.gz,.zip,.json,.fen,.epd,.txt"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setSelectedFile(f);
                    setNativeFile(null);
                    if (f && createNew && !newName.trim()) {
                      setNewName(f.name.replace(/\.(pgn|gz|zip|json|fen|epd)+$/gi, ""));
                    }
                  }}
                />
              </div>

              {nativeFile && (
                <div style={{ fontSize: 12, color: "var(--accent)", display: "flex", flexDirection: "column", gap: 3 }}>
                  <div>
                    Arquivo direto do disco: <strong>{nativeFile.fileName}</strong> ({formatSize(nativeFile.sizeBytes)})
                  </div>
                  {isMegaFile && (
                    <div style={{ fontSize: 11.5, color: "var(--blue)" }}>
                      ⚡ Modo MegaBase Zero-Cópia ativado: indexa direto no arquivo original sem duplicar {formatSize(nativeFile.sizeBytes)} no disco!
                    </div>
                  )}
                </div>
              )}
              {selectedFile && (
                <div style={{ fontSize: 12, color: "var(--accent)" }}>
                  Selecionado: <strong>{selectedFile.name}</strong> ({formatSize(selectedFile.size)})
                </div>
              )}

              {busy && (
                <div
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, flexWrap: "wrap", gap: 6 }}>
                    <strong>
                      {currentJobProg?.stage === "indexing"
                        ? "Indexando árvore de aberturas no motor C++20 (quase pronto)..."
                        : `Importando em streaming... ${currentJobProg ? `${currentJobProg.percent}%` : ""}`}
                    </strong>
                    {currentJobProg && (
                      <span className="mono" style={{ color: "var(--accent)" }}>
                        {currentJobProg.totalBytes && currentJobProg.bytesRead
                          ? `${formatSize(currentJobProg.bytesRead)} / ${formatSize(currentJobProg.totalBytes)} · `
                          : ""}
                        {currentJobProg.imported.toLocaleString("pt-BR")} importadas
                        {currentJobProg.scanned && currentJobProg.scanned > currentJobProg.imported
                          ? ` (de ${currentJobProg.scanned.toLocaleString("pt-BR")} lidas)`
                          : ""}
                        {currentJobProg.gamesPerSec ? ` · ${currentJobProg.gamesPerSec.toLocaleString("pt-BR")}/s` : ""}
                      </span>
                    )}
                  </div>
                  <div className="progress-bar-track">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${currentJobProg?.percent ?? 8}%` }}
                    />
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button className="btn btn-sm btn-danger" onClick={handleCancelJob}>
                      <Square size={12} /> Parar Importação (mantém o que já foi importado)
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "paste" && (
            <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div className="chip-row">
                  {(["pgn", "fen", "json"] as const).map((f) => (
                    <button
                      key={f}
                      className={`pill-tag ${pasteFormat === f ? "active" : ""}`}
                      onClick={() => setPasteFormat(f)}
                    >
                      {f.toUpperCase()}
                    </button>
                  ))}
                </div>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                  <input
                    type="checkbox"
                    checked={openImmediately}
                    onChange={(e) => setOpenImmediately(e.target.checked)}
                  />
                  Abrir no tabuleiro após importar
                </label>
              </div>
              <textarea
                rows={9}
                className="mono"
                placeholder={
                  pasteFormat === "pgn"
                    ? "Cole aqui o PGN completo (uma ou várias partidas)..."
                    : pasteFormat === "fen"
                    ? "Cole uma ou mais posições FEN (uma por linha)..."
                    : "Cole o JSON BasyChess..."
                }
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
            </div>
          )}

          {tab === "export" && (
            <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                Exporta todas as partidas da base/filtro atualmente ativos preservando comentários,
                variações, símbolos NAG e marcações de setas/círculos.
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button className="btn btn-primary" disabled={busy} onClick={() => handleExport("pgn")}>
                  <Download size={14} /> Exportar PGN (Formato Principal)
                </button>
                <button className="btn" disabled={busy} onClick={() => handleExport("json")}>
                  <Download size={14} /> Exportar JSON Estruturado
                </button>
                <button className="btn" disabled={busy} onClick={() => handleExport("csv")}>
                  <Download size={14} /> Exportar Planilha CSV
                </button>
                <button className="btn" disabled={busy} onClick={() => handleExport("fen")}>
                  <Download size={14} /> Exportar Posições Finais (FEN)
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn" disabled={busy} onClick={onClose}>Fechar</button>
          {tab === "file" && (
            <button
              className="btn btn-primary"
              disabled={(!nativeFile && !selectedFile) || busy}
              onClick={handleFileImport}
            >
              {busy ? "Importando..." : "Iniciar Importação"}
            </button>
          )}
          {tab === "paste" && (
            <button className="btn btn-primary" disabled={!pasteText.trim() || busy} onClick={handlePasteImport}>
              {busy ? "Importando..." : "Adicionar à Base"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// === Chess.com & Lichess Importer Modal ===

interface OnlineImportModalProps {
  databases: DatabaseInfo[];
  activeDatabaseId: string;
  onClose: () => void;
  onImported: (databaseId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const OnlineImportModal: React.FC<OnlineImportModalProps> = ({
  databases,
  activeDatabaseId,
  onClose,
  onImported,
  onNotify,
}) => {
  const [platform, setPlatform] = useState<"chesscom" | "lichess">("chesscom");
  const [username, setUsername] = useState("");
  const [datePreset, setDatePreset] = useState<"all" | "7d" | "30d" | "90d" | "year" | "custom">("30d");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [timeClasses, setTimeClasses] = useState<string[]>(["blitz", "rapid", "classical"]);
  const [ratedOnly, setRatedOnly] = useState(false);
  const [color, setColor] = useState<"all" | "white" | "black">("all");
  const [maxGames, setMaxGames] = useState(100);
  const [token, setToken] = useState("");
  const [createNew, setCreateNew] = useState(true);
  const [targetDbId, setTargetDbId] = useState(
    activeDatabaseId !== "__all__" ? activeDatabaseId : databases[0]?.id || ""
  );
  const [newDbName, setNewDbName] = useState("");
  const [busy, setBusy] = useState(false);

  const computeDates = (): { from?: string; to?: string } => {
    if (datePreset === "all") return {};
    if (datePreset === "custom") return { from: dateFrom || undefined, to: dateTo || undefined };
    const now = new Date();
    const start = new Date(now);
    if (datePreset === "7d") start.setDate(now.getDate() - 7);
    if (datePreset === "30d") start.setDate(now.getDate() - 30);
    if (datePreset === "90d") start.setDate(now.getDate() - 90);
    if (datePreset === "year") start.setMonth(0, 1);
    return {
      from: start.toISOString().slice(0, 10),
      to: now.toISOString().slice(0, 10),
    };
  };

  const toggleTime = (tc: string) => {
    setTimeClasses((prev) => (prev.includes(tc) ? prev.filter((x) => x !== tc) : [...prev, tc]));
  };

  const handleImport = async () => {
    if (!username.trim()) {
      onNotify("Informe o nome de usuário.");
      return;
    }
    setBusy(true);
    try {
      const { from, to } = computeDates();
      const payload = {
        username: username.trim(),
        dateFrom: from,
        dateTo: to,
        ratedOnly,
        color,
        maxGames,
        createNewDatabase: createNew,
        databaseId: createNew ? undefined : targetDbId,
        newDatabaseName: newDbName.trim() || undefined,
      };

      const res =
        platform === "chesscom"
          ? await api.importChessCom({ ...payload, timeClasses })
          : await api.importLichess({ ...payload, perfTypes: timeClasses, token: token || undefined });

      onNotify(
        `Importação ${platform === "chesscom" ? "Chess.com" : "Lichess"}: ${res.imported} novas partidas (${res.skipped} duplicadas).`
      );
      if (res.databaseId) {
        await onImported(res.databaseId);
      }
      onClose();
    } catch (err: any) {
      onNotify(`Erro na importação: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const tcOptions =
    platform === "chesscom"
      ? ["bullet", "blitz", "rapid", "daily"]
      : ["bullet", "blitz", "rapid", "classical", "correspondence"];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Globe size={17} /> Importar Partidas do Chess.com / Lichess
          </h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="chip-row">
            <button
              className={`btn ${platform === "chesscom" ? "btn-primary" : ""}`}
              onClick={() => setPlatform("chesscom")}
            >
              Chess.com
            </button>
            <button
              className={`btn ${platform === "lichess" ? "btn-primary" : ""}`}
              onClick={() => setPlatform("lichess")}
            >
              Lichess.org
            </button>
          </div>

          <div className="form-grid">
            <div className="field-group">
              <label>Usuário ({platform === "chesscom" ? "Chess.com" : "Lichess"})</label>
              <input
                type="text"
                placeholder={platform === "chesscom" ? "Ex: Hikaru, MagnusCarlsen..." : "Ex: DrNykterstein..."}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label>Máximo de Partidas</label>
              <input
                type="number"
                min={1}
                max={2000}
                value={maxGames}
                onChange={(e) => setMaxGames(Math.max(1, Number(e.target.value) || 100))}
              />
            </div>
            <div className="field-group">
              <label>Cor</label>
              <select value={color} onChange={(e) => setColor(e.target.value as any)}>
                <option value="all">Ambas (Brancas e Pretas)</option>
                <option value="white">Apenas Brancas</option>
                <option value="black">Apenas Pretas</option>
              </select>
            </div>
          </div>

          {/* Date Filter */}
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 12 }}>Período / Datas</strong>
            <div className="chip-row">
              {(
                [
                  ["all", "Todas as Partidas"],
                  ["7d", "Últimos 7 dias"],
                  ["30d", "Últimos 30 dias"],
                  ["90d", "Últimos 3 meses"],
                  ["year", "Este Ano"],
                  ["custom", "Personalizado (De/Até)"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  className={`pill-tag ${datePreset === key ? "active" : ""}`}
                  onClick={() => setDatePreset(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {datePreset === "custom" && (
              <div className="form-grid">
                <div className="field-group">
                  <label>Data Inicial</label>
                  <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                </div>
                <div className="field-group">
                  <label>Data Final</label>
                  <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                </div>
              </div>
            )}
          </div>

          {/* Time Controls & Rated */}
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 12 }}>Ritmo de Jogo</strong>
            <div className="chip-row">
              {tcOptions.map((tc) => (
                <button
                  key={tc}
                  className={`pill-tag ${timeClasses.includes(tc) ? "active" : ""}`}
                  onClick={() => toggleTime(tc)}
                >
                  {tc}
                </button>
              ))}
            </div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
              <input
                type="checkbox"
                checked={ratedOnly}
                onChange={(e) => setRatedOnly(e.target.checked)}
              />
              Somente partidas ranqueadas (Rated)
            </label>
            {platform === "lichess" && (
              <div className="field-group">
                <label>Token API Lichess (opcional — para downloads mais rápidos ou partidas privadas)</label>
                <input
                  type="password"
                  placeholder="lip_..."
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </div>
            )}
          </div>

          {/* Target Database */}
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 12 }}>Base de Dados de Destino</strong>
            <div style={{ display: "flex", gap: 12 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                <input type="radio" checked={createNew} onChange={() => setCreateNew(true)} />
                Criar nova base
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                <input type="radio" checked={!createNew} onChange={() => setCreateNew(false)} />
                Adicionar a base existente
              </label>
            </div>
            {createNew ? (
              <input
                type="text"
                placeholder={`Nome padrão: ${platform === "chesscom" ? "Chess.com" : "Lichess"} - ${username || "usuario"}`}
                value={newDbName}
                onChange={(e) => setNewDbName(e.target.value)}
              />
            ) : (
              <select value={targetDbId} onChange={(e) => setTargetDbId(e.target.value)}>
                {databases.map((db) => (
                  <option key={db.id} value={db.id}>
                    {db.name} ({db.gameCount} partidas)
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy || !username.trim()} onClick={handleImport}>
            <Download size={14} /> {busy ? "Baixando partidas..." : "Importar Partidas"}
          </button>
        </div>
      </div>
    </div>
  );
};
