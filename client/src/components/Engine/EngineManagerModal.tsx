import React, { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import type {
  AppSettings,
  EngineCatalogItem,
  EngineInfo,
  UciOptionDescriptor,
} from "@basychess/shared";
import { api } from "../../services/api";
import { NumericInput } from "../Common/NumericInput";
import { useI18n } from "../../i18n";

interface EngineManagerModalProps {
  installed: EngineInfo[];
  catalog: EngineCatalogItem[];
  cpuCores?: number;
  settings: AppSettings;
  downloadStatus: Record<string, { stage: string; percent: number; message: string }>;
  onClose: () => void;
  onRefreshEngines: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onNotify: (msg: string) => void;
}

function isPathLikeOption(name: string): "folder" | "file" | null {
  const lower = name.toLowerCase();
  if (lower.includes("path") || lower.includes("dir") || lower.includes("folder")) {
    return "folder";
  }
  if (lower.includes("file") || lower.includes("book") || lower.includes("weights") || lower.includes("nnue")) {
    return "file";
  }
  return null;
}

export const EngineManagerModal: React.FC<EngineManagerModalProps> = ({
  installed,
  catalog,
  cpuCores,
  settings,
  downloadStatus,
  onClose,
  onRefreshEngines,
  onUpdateSettings,
  onNotify,
}) => {
  const { tr } = useI18n();
  const [manualPath, setManualPath] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [browsing, setBrowsing] = useState(false);

  // Per-engine advanced UCI options editor state
  const [editingEngineId, setEditingEngineId] = useState<string | null>(null);
  const [probingEngineId, setProbingEngineId] = useState<string | null>(null);
  const [savingOptionsId, setSavingOptionsId] = useState<string | null>(null);
  const [draftOptions, setDraftOptions] = useState<Record<string, string | number | boolean>>({});

  const handleBrowsePc = async () => {
    setBrowsing(true);
    try {
      const res = await api.browseLocalEngine();
      if (!res.canceled && res.engine) {
        await onRefreshEngines();
        onUpdateSettings({ activeEngineId: res.engine.id });
        onNotify(
          tr(
            `Engine "${res.engine.name}" importada e ativada!`,
            `Engine "${res.engine.name}" imported and activated!`
          )
        );
      }
    } catch (err: any) {
      onNotify(`${tr("Erro", "Error")}: ${err.message}`);
    } finally {
      setBrowsing(false);
    }
  };

  const handleManualAdd = async () => {
    if (!manualPath.trim()) return;
    setBusyId("manual");
    try {
      const res = await api.addEnginePath(manualPath.trim());
      await onRefreshEngines();
      onUpdateSettings({ activeEngineId: res.engine.id });
      setManualPath("");
      onNotify(
        tr(`Engine "${res.engine.name}" registrada!`, `Engine "${res.engine.name}" registered!`)
      );
    } catch (err: any) {
      onNotify(`${tr("Erro", "Error")}: ${err.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDownload = async (item: EngineCatalogItem) => {
    setBusyId(item.id);
    try {
      const res = await api.downloadCatalogEngine(item.id);
      await onRefreshEngines();
      onUpdateSettings({ activeEngineId: res.engine.id });
      onNotify(
        tr(
          `${res.engine.name} baixada, instalada e ativada!`,
          `${res.engine.name} downloaded, installed, and activated!`
        )
      );
    } catch (err: any) {
      onNotify(
        tr(`Falha ao baixar ${item.name}: ${err.message}`, `Failed to download ${item.name}: ${err.message}`)
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (eng: EngineInfo) => {
    if (
      !window.confirm(
        tr(`Remover engine "${eng.name}" da lista?`, `Remove engine "${eng.name}" from the list?`)
      )
    ) {
      return;
    }
    await api.removeEngine(eng.id);
    await onRefreshEngines();
    if (editingEngineId === eng.id) setEditingEngineId(null);
    const patch: Partial<AppSettings> = {};
    if (settings.activeEngineId === eng.id) {
      patch.activeEngineId = "builtin-stockfish-wasm";
    }
    if (settings.secondaryEngineId === eng.id) {
      patch.secondaryEngineId = "";
      patch.secondaryEngineEnabled = false;
    }
    if (Object.keys(patch).length > 0) onUpdateSettings(patch);
    onNotify(tr(`Engine "${eng.name}" removida.`, `Engine "${eng.name}" removed.`));
  };

  const handleOpenUciOptions = async (eng: EngineInfo) => {
    if (editingEngineId === eng.id) {
      setEditingEngineId(null);
      return;
    }
    setEditingEngineId(eng.id);
    setDraftOptions({ ...(eng.customUciOptions || {}) });

    // Auto-probe legacy registered engines that don't have discovered UCI options yet
    if (!eng.uciOptions || eng.uciOptions.length === 0) {
      setProbingEngineId(eng.id);
      try {
        await api.probeEngineOptions(eng.id);
        await onRefreshEngines();
      } catch (err: any) {
        onNotify(`${tr("Erro ao ler opções UCI", "Error probing UCI options")}: ${err.message}`);
      } finally {
        setProbingEngineId(null);
      }
    }
  };

  const handleReprobeUci = async (eng: EngineInfo) => {
    setProbingEngineId(eng.id);
    try {
      const res = await api.probeEngineOptions(eng.id);
      await onRefreshEngines();
      onNotify(
        tr(
          `${res.engine.uciOptions?.length || 0} opções UCI detectadas em ${eng.name}.`,
          `${res.engine.uciOptions?.length || 0} UCI options detected in ${eng.name}.`
        )
      );
    } catch (err: any) {
      onNotify(`${tr("Erro ao re-escanear UCI", "Error re-probing UCI")}: ${err.message}`);
    } finally {
      setProbingEngineId(null);
    }
  };

  const handleDraftChange = (
    opt: UciOptionDescriptor,
    value: string | number | boolean
  ) => {
    setDraftOptions((prev) => {
      const next = { ...prev };
      const isDefault =
        (opt.defaultValue === undefined && value === "") ||
        value === opt.defaultValue;
      if (isDefault) {
        delete next[opt.name];
      } else {
        next[opt.name] = value;
      }
      return next;
    });
  };

  const handleBrowseOptionPath = async (opt: UciOptionDescriptor, mode: "folder" | "file") => {
    try {
      const res = await api.browseOptionPath(
        mode,
        tr(`Selecionar valor para ${opt.name}`, `Select value for ${opt.name}`)
      );
      if (!res.canceled && res.path) {
        handleDraftChange(opt, res.path);
      }
    } catch {}
  };

  const handleSaveUciOptions = async (eng: EngineInfo) => {
    setSavingOptionsId(eng.id);
    try {
      await api.updateEngineOptions(eng.id, draftOptions);
      await onRefreshEngines();
      const count = Object.keys(draftOptions).length;
      onNotify(
        count > 0
          ? tr(
              `Opções UCI de "${eng.name}" salvas (${count} personalizada(s)).`,
              `UCI options for "${eng.name}" saved (${count} customized).`
            )
          : tr(
              `Opções UCI de "${eng.name}" restauradas para o padrão de fábrica.`,
              `UCI options for "${eng.name}" reset to factory defaults.`
            )
      );
    } catch (err: any) {
      onNotify(`${tr("Erro ao salvar opções", "Error saving options")}: ${err.message}`);
    } finally {
      setSavingOptionsId(null);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 820 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Cpu size={17} /> {tr("Gerenciador de Engines UCI", "UCI Engine Manager")}
          </h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Installed Engines */}
          <div className="card-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <strong>{tr("Engines Instaladas", "Installed Engines")} ({installed.length})</strong>
              <button className="btn btn-sm btn-blue" onClick={handleBrowsePc} disabled={browsing}>
                <FolderOpen size={13} />
                {browsing ? tr("Abrindo seletor...", "Opening picker...") : tr("Selecionar engine no PC", "Select Engine Binary")}
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {installed.map((eng) => {
                const isActive = settings.activeEngineId === eng.id;
                const isSecondary =
                  Boolean(settings.secondaryEngineEnabled) && settings.secondaryEngineId === eng.id;
                const isEditing = editingEngineId === eng.id;
                const customCount = Object.keys(eng.customUciOptions || {}).length;
                const configurableOptions = (eng.uciOptions || []).filter(
                  (o) => o.type !== "button" && o.name.toLowerCase() !== "multipv"
                );

                return (
                  <div
                    key={eng.id}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "var(--bg-surface)",
                      border: `1px solid ${isActive ? "var(--accent)" : isSecondary ? (settings.secondaryEngineArrowColor || "#f59e0b") : "var(--border-subtle)"}`,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          {eng.name}
                          <span className="pill-tag" style={{ cursor: "default" }}>
                            {eng.type === "builtin-wasm" ? tr("Embutida WASM", "Built-in WASM") : tr("Nativa UCI", "Native UCI")}
                          </span>
                          {isActive && (
                            <span style={{ color: "var(--accent)", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                              <CheckCircle2 size={12} /> {tr("Principal", "Primary")}
                            </span>
                          )}
                          {isSecondary && (
                            <span
                              style={{
                                color: settings.secondaryEngineArrowColor || "#f59e0b",
                                fontSize: 11,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 3,
                              }}
                            >
                              <CheckCircle2 size={12} /> {tr("2ª Engine", "2nd Engine")}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {eng.author || "UCI"} {eng.path ? `· ${eng.path}` : tr("· Pronta para uso imediato", "· Ready for instant use")}
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 6, flexShrink: 0, flexWrap: "wrap" }}>
                        {eng.type === "native-uci" && (
                          <button
                            className={`btn btn-sm ${isEditing ? "btn-active" : ""}`}
                            onClick={() => void handleOpenUciOptions(eng)}
                            title={tr("Configurar opções UCI avançadas detectadas no executável", "Configure advanced UCI options detected from this executable")}
                          >
                            <SlidersHorizontal size={12} />
                            {tr("Opções UCI", "UCI Options")}
                            {customCount > 0 ? ` (${customCount})` : ""}
                          </button>
                        )}
                        {!isActive && (
                          <button
                            className="btn btn-sm btn-primary"
                            onClick={() => onUpdateSettings({ activeEngineId: eng.id })}
                          >
                            {tr("Usar", "Use")}
                          </button>
                        )}
                        {eng.type === "native-uci" && (
                          <button className="btn btn-sm btn-danger" onClick={() => handleDelete(eng)}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dynamic Per-Engine UCI Options Inspector & Editor */}
                    {isEditing && eng.type === "native-uci" && (
                      <div
                        style={{
                          borderTop: "1px solid var(--border-subtle)",
                          paddingTop: 10,
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <div>
                            <div style={{ fontSize: 12, fontWeight: 700 }}>
                              {tr("Opções UCI Avançadas de", "Advanced UCI Options for")} {eng.name}
                            </div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                              {tr(
                                "Detectadas automaticamente do executável. Threads e Hash definidos aqui sobrescrevem o padrão global só para esta engine.",
                                "Auto-detected from the executable. Threads and Hash set here override the global defaults for this engine only."
                              )}
                            </div>
                          </div>

                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              className="btn btn-sm btn-ghost"
                              onClick={() => void handleReprobeUci(eng)}
                              disabled={probingEngineId === eng.id}
                              title={tr("Consultar novamente as opções anunciadas pelo executável UCI", "Re-query UCI options announced by this binary")}
                            >
                              <RefreshCw size={12} />
                              {probingEngineId === eng.id ? tr("Lendo...", "Probing...") : tr("Re-escanear", "Re-probe")}
                            </button>
                            <button
                              className="btn btn-sm btn-ghost"
                              onClick={() => setDraftOptions({})}
                              disabled={Object.keys(draftOptions).length === 0}
                              title={tr("Voltar todas as opções desta engine para o padrão de fábrica", "Reset all options for this engine to factory defaults")}
                            >
                              <RotateCcw size={12} />
                              {tr("Padrões", "Reset")}
                            </button>
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={() => void handleSaveUciOptions(eng)}
                              disabled={savingOptionsId === eng.id}
                            >
                              <Save size={12} />
                              {savingOptionsId === eng.id ? tr("Salvando...", "Saving...") : tr("Salvar Opções", "Save Options")}
                            </button>
                          </div>
                        </div>

                        {probingEngineId === eng.id ? (
                          <div style={{ fontSize: 11.5, color: "var(--text-secondary)", padding: "8px 4px" }}>
                            {tr("Consultando protocolo UCI do executável...", "Querying UCI protocol from executable...")}
                          </div>
                        ) : configurableOptions.length === 0 ? (
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)", padding: "6px 4px" }}>
                            {tr(
                              "Nenhuma opção UCI extra encontrada. Clique em Re-escanear para consultar novamente.",
                              "No extra UCI options found. Click Re-probe to query again."
                            )}
                          </div>
                        ) : (
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
                              gap: 8,
                              maxHeight: 270,
                              overflowY: "auto",
                              paddingRight: 4,
                            }}
                          >
                            {configurableOptions.map((opt) => {
                              const hasOverride = Object.prototype.hasOwnProperty.call(draftOptions, opt.name);
                              const currentVal = hasOverride ? draftOptions[opt.name] : opt.defaultValue;
                              const pathMode = opt.type === "string" ? isPathLikeOption(opt.name) : null;

                              return (
                                <div
                                  key={opt.name}
                                  style={{
                                    padding: "7px 9px",
                                    borderRadius: 7,
                                    background: hasOverride
                                      ? "color-mix(in srgb, var(--accent) 9%, var(--bg-elevated))"
                                      : "var(--bg-elevated)",
                                    border: `1px solid ${hasOverride ? "var(--accent)" : "var(--border-subtle)"}`,
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 5,
                                  }}
                                >
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                                    <span style={{ fontSize: 11.5, fontWeight: 700, wordBreak: "break-word" }}>
                                      {opt.name}
                                    </span>
                                    {hasOverride && (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-ghost"
                                        style={{ padding: "1px 4px", fontSize: 10 }}
                                        onClick={() =>
                                          setDraftOptions((prev) => {
                                            const copy = { ...prev };
                                            delete copy[opt.name];
                                            return copy;
                                          })
                                        }
                                        title={tr("Voltar ao padrão", "Reset to default")}
                                      >
                                        <RotateCcw size={10} />
                                      </button>
                                    )}
                                  </div>

                                  {opt.type === "spin" && (
                                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                      <NumericInput
                                        min={opt.min ?? -100000}
                                        max={opt.max ?? 1000000}
                                        value={typeof currentVal === "number" ? currentVal : Number(opt.defaultValue ?? 0)}
                                        onChange={(val) => handleDraftChange(opt, val)}
                                      />
                                      <span style={{ fontSize: 10, color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                                        {opt.min !== undefined && opt.max !== undefined
                                          ? `${opt.min}–${opt.max}`
                                          : ""}
                                      </span>
                                    </div>
                                  )}

                                  {opt.type === "check" && (
                                    <label
                                      style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                        fontSize: 11.5,
                                        cursor: "pointer",
                                      }}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={Boolean(currentVal)}
                                        onChange={(e) => handleDraftChange(opt, e.target.checked)}
                                      />
                                      <span>
                                        {Boolean(currentVal) ? tr("Ativado", "Enabled") : tr("Desativado", "Disabled")}
                                      </span>
                                    </label>
                                  )}

                                  {opt.type === "combo" && (
                                    <select
                                      value={String(currentVal ?? "")}
                                      onChange={(e) => handleDraftChange(opt, e.target.value)}
                                      style={{ fontSize: 11.5, padding: "4px 6px" }}
                                    >
                                      {(opt.vars || []).map((v) => (
                                        <option key={v} value={v}>
                                          {v}
                                        </option>
                                      ))}
                                    </select>
                                  )}

                                  {opt.type === "string" && (
                                    <div style={{ display: "flex", gap: 4 }}>
                                      <input
                                        type="text"
                                        value={String(currentVal ?? "")}
                                        onChange={(e) => handleDraftChange(opt, e.target.value)}
                                        placeholder={String(opt.defaultValue ?? "")}
                                        style={{ flex: 1, minWidth: 0, fontSize: 11.5, padding: "4px 6px" }}
                                      />
                                      {pathMode && (
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-ghost"
                                          style={{ padding: "3px 6px", flexShrink: 0 }}
                                          onClick={() => void handleBrowseOptionPath(opt, pathMode)}
                                          title={
                                            pathMode === "folder"
                                              ? tr("Selecionar pasta", "Select folder")
                                              : tr("Selecionar arquivo", "Select file")
                                          }
                                        >
                                          <FolderOpen size={12} />
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  <div style={{ fontSize: 10, color: "var(--text-muted)" }}>
                                    {tr("Padrão", "Default")}:{" "}
                                    <span className="mono">
                                      {opt.defaultValue === "" || opt.defaultValue === undefined
                                        ? tr("(vazio)", "(empty)")
                                        : String(opt.defaultValue)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Manual path entry */}
            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
              <input
                type="text"
                placeholder={tr(
                  "Ou cole o caminho completo de um binário UCI (ex: C:\\Engines\\stockfish.exe)",
                  "Or paste the full path to a UCI binary (e.g., C:\\Engines\\stockfish.exe)"
                )}
                value={manualPath}
                onChange={(e) => setManualPath(e.target.value)}
                style={{ flex: 1 }}
              />
              <button
                className="btn btn-sm"
                onClick={handleManualAdd}
                disabled={busyId === "manual" || !manualPath.trim()}
              >
                {tr("Adicionar Caminho", "Add Path")}
              </button>
            </div>
          </div>

          {/* UCI Hardware Options */}
          <div className="card-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <strong>{tr("Parâmetros Globais de Análise UCI", "Global UCI Analysis Parameters")}</strong>
              {cpuCores && (
                <span className="pill-tag" style={{ cursor: "default" }}>
                  CPU: {cpuCores} {tr("threads disponíveis", "threads available")}
                </span>
              )}
            </div>
            <div className="form-grid">
              <div className="field-group">
                <label>Threads (CPU)</label>
                <NumericInput
                  min={1}
                  max={32}
                  value={settings.engineThreads}
                  onChange={(engineThreads) => onUpdateSettings({ engineThreads })}
                />
              </div>
              <div className="field-group">
                <label>{tr("Tabela Hash (MB)", "Hash Table (MB)")}</label>
                <NumericInput
                  min={16}
                  max={4096}
                  step={32}
                  value={settings.engineHashMb}
                  onChange={(engineHashMb) => onUpdateSettings({ engineHashMb })}
                />
              </div>
              <div className="field-group">
                <label>{tr("Linhas MultiPV", "MultiPV Lines")}</label>
                <NumericInput
                  min={1}
                  max={5}
                  value={settings.engineMultiPv}
                  onChange={(engineMultiPv) => onUpdateSettings({ engineMultiPv })}
                />
              </div>
              <div className="field-group">
                <label>{tr("Profundidade (0 = Infinita)", "Depth (0 = Infinite)")}</label>
                <NumericInput
                  min={0}
                  max={60}
                  value={settings.engineDepth}
                  onChange={(engineDepth) => onUpdateSettings({ engineDepth })}
                />
              </div>
            </div>
          </div>

          {/* Direct Download Catalog from Official GitHub Releases */}
          <div className="card-panel">
            <strong style={{ display: "block", marginBottom: 4 }}>
              {tr("Baixar Principais Engines Direto pelo Programa (GitHub Releases)", "Download Top Engines Directly (GitHub Releases)")}
            </strong>
            <p style={{ margin: "0 0 10px", fontSize: 11.5, color: "var(--text-secondary)" }}>
              {tr(
                "Baixa automaticamente a versão oficial mais recente, extrai e configura via protocolo UCI.",
                "Automatically downloads the latest official release, extracts, and configures it via UCI."
              )}
            </p>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {catalog.map((item) => {
                const alreadyInstalled = installed.some((e) => e.catalogId === item.id);
                const prog = downloadStatus[item.id];
                const isDownloading = busyId === item.id;

                return (
                  <div
                    key={item.id}
                    style={{
                      padding: "9px 11px",
                      borderRadius: 8,
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
                          {item.name}
                          <span className="pill-tag" style={{ cursor: "default" }}>{item.eloEstimate}</span>
                          <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 500 }}>
                            {item.license}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 2 }}>
                          {item.description}
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        <a
                          href={`https://github.com/${item.repo}/releases`}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm btn-ghost"
                          title={tr("Abrir página oficial no GitHub", "Open official GitHub page")}
                        >
                          <ExternalLink size={13} />
                        </a>
                        <button
                          className={`btn btn-sm ${alreadyInstalled ? "" : "btn-primary"}`}
                          disabled={Boolean(busyId)}
                          onClick={() => handleDownload(item)}
                        >
                          <Download size={13} />
                          {isDownloading
                            ? tr("Baixando...", "Downloading...")
                            : alreadyInstalled
                            ? tr("Atualizar / Baixar", "Update / Download")
                            : tr("Baixar e Instalar", "Download and Install")}
                        </button>
                      </div>
                    </div>

                    {prog && (isDownloading || prog.stage === "error") && (
                      <div>
                        <div style={{ fontSize: 11, color: prog.stage === "error" ? "var(--danger)" : "var(--text-secondary)", marginBottom: 4 }}>
                          {prog.message}
                        </div>
                        {prog.stage !== "error" && (
                          <div className="progress-bar-track">
                            <div className="progress-bar-fill" style={{ width: `${prog.percent}%` }} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            {tr("Concluir", "Done")}
          </button>
        </div>
      </div>
    </div>
  );
};
