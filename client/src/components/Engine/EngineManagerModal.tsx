import React, { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  Trash2,
  X,
} from "lucide-react";
import type { AppSettings, EngineCatalogItem, EngineInfo } from "@basychess/shared";
import { api } from "../../services/api";
import { NumericInput } from "../Common/NumericInput";
import { useI18n } from "../../i18n";

interface EngineManagerModalProps {
  installed: EngineInfo[];
  catalog: EngineCatalogItem[];
  settings: AppSettings;
  downloadStatus: Record<string, { stage: string; percent: number; message: string }>;
  onClose: () => void;
  onRefreshEngines: () => Promise<void>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onNotify: (msg: string) => void;
}

export const EngineManagerModal: React.FC<EngineManagerModalProps> = ({
  installed,
  catalog,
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

  const handleBrowsePc = async () => {
    setBrowsing(true);
    try {
      const res = await api.browseLocalEngine();
      if (!res.canceled && res.engine) {
        await onRefreshEngines();
        onUpdateSettings({ activeEngineId: res.engine.id });
        onNotify(`Engine "${res.engine.name}" importada e ativada!`);
      }
    } catch (err: any) {
      onNotify(`Erro: ${err.message}`);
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
      onNotify(`Engine "${res.engine.name}" registrada!`);
    } catch (err: any) {
      onNotify(`Erro: ${err.message}`);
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
      onNotify(`${res.engine.name} baixada, instalada e ativada!`);
    } catch (err: any) {
      onNotify(`Falha ao baixar ${item.name}: ${err.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (eng: EngineInfo) => {
    if (!window.confirm(`Remover engine "${eng.name}" da lista?`)) return;
    await api.removeEngine(eng.id);
    await onRefreshEngines();
    if (settings.activeEngineId === eng.id) {
      onUpdateSettings({ activeEngineId: "builtin-stockfish-wasm" });
    }
    onNotify(`Engine "${eng.name}" removida.`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 780 }} onClick={(e) => e.stopPropagation()}>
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
                return (
                  <div
                    key={eng.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "var(--bg-surface)",
                      border: `1px solid ${isActive ? "var(--accent)" : "var(--border-subtle)"}`,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                        {eng.name}
                        <span className="pill-tag" style={{ cursor: "default" }}>
                          {eng.type === "builtin-wasm" ? tr("Embutida WASM", "Built-in WASM") : tr("Nativa UCI", "Native UCI")}
                        </span>
                        {isActive && (
                          <span style={{ color: "var(--accent)", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}>
                            <CheckCircle2 size={12} /> {tr("Ativa", "Active")}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {eng.author || "UCI"} {eng.path ? `· ${eng.path}` : tr("· Pronta para uso imediato no navegador", "· Ready for instant use")}
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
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
            <strong style={{ display: "block", marginBottom: 8 }}>{tr("Parâmetros de Análise UCI", "UCI Analysis Parameters")}</strong>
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
                            : tr("Baixar e Instalar", "Download & Install")}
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
