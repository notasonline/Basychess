import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  Check,
  Cpu,
  Database,
  Download,
  Edit3,
  FolderOpen,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { DatabaseInfo } from "@basychess/shared";
import { api } from "../../services/api";
import { useI18n } from "../../i18n";

interface DatabaseManagerModalProps {
  databases: DatabaseInfo[];
  activeDatabaseId: string;
  onSelectDatabase: (id: string) => void;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const DatabaseManagerModal: React.FC<DatabaseManagerModalProps> = ({
  databases,
  activeDatabaseId,
  onSelectDatabase,
  onRefresh,
  onClose,
  onNotify,
}) => {
  const { isEn, tr } = useI18n();
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [compacting, setCompacting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const [engineStatus, setEngineStatus] = useState<{ available: boolean; engine: string; threads: number } | null>(null);

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoring(true);
    try {
      const restored = await api.restoreDatabaseBackup(file);
      await onRefresh();
      onSelectDatabase(restored.id);
      onNotify(`Backup "${restored.name}" restaurado com todos os relatórios e comentários!`);
    } catch (err: any) {
      onNotify(`Erro ao restaurar backup: ${err.message}`);
    } finally {
      setRestoring(false);
      e.target.value = "";
    }
  };

  useEffect(() => {
    api.getEngineStatus().then(setEngineStatus).catch(() => {});
  }, []);

  const handleCompact = async () => {
    setCompacting(true);
    try {
      const res = await api.compactDatabaseStorage();
      const beforeMb = (res.sizeBeforeBytes / 1048576).toFixed(1);
      const afterMb = (res.sizeAfterBytes / 1048576).toFixed(1);
      await onRefresh();
      onNotify(`Bases C++20 compactadas: ${beforeMb} MB → ${afterMb} MB!`);
    } catch (err: any) {
      onNotify(`Erro ao compactar: ${err.message}`);
    } finally {
      setCompacting(false);
    }
  };

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const created = await api.createDatabase(newName.trim(), newDesc.trim());
      await onRefresh();
      onSelectDatabase(created.id);
      setNewName("");
      setNewDesc("");
      onNotify(`Base "${created.name}" criada!`);
    } catch (err: any) {
      onNotify(`Erro: ${err.message}`);
    }
  };

  const handleRename = async (id: string) => {
    if (!editName.trim()) return;
    try {
      await api.renameDatabase(id, editName.trim(), editDesc.trim());
      await onRefresh();
      setEditingId(null);
      onNotify("Base atualizada!");
    } catch (err: any) {
      onNotify(`Erro: ${err.message}`);
    }
  };

  const handleDelete = async (db: DatabaseInfo) => {
    if (
      !window.confirm(
        `Excluir permanentemente a base "${db.name}" (${db.gameCount.toLocaleString()} partidas)?\nOs arquivos desta base serão removidos do disco.`
      )
    ) {
      return;
    }
    try {
      await api.deleteDatabase(db.id);
      await onRefresh();
      onNotify(`Base "${db.name}" excluída.`);
    } catch (err: any) {
      onNotify(`Erro ao excluir base: ${err.message}`);
    }
  };

  const handleReveal = async (db: DatabaseInfo) => {
    try {
      await api.revealDatabase(db.id);
    } catch (err: any) {
      onNotify(`Erro ao abrir pasta: ${err.message}`);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 800 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Database size={17} /> {tr("Gerenciador de Bases de Dados", "Database Manager")}
            {engineStatus?.available && (
              <span
                className="pill-tag"
                style={{
                  background: "color-mix(in srgb, var(--accent) 18%, transparent)",
                  color: "var(--accent)",
                  borderColor: "var(--accent)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                }}
              >
                <Cpu size={12} /> {tr("Motor Nativo C++20", "Native C++20 Core")} ({engineStatus.threads} threads)
              </span>
            )}
          </h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Create new DB */}
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <strong style={{ fontSize: 12.5 }}>
              {tr("Criar Nova Base de Dados (C++20 .bc4)", "Create New Database (C++20 .bc4)")}
            </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder={tr(
                  "Nome da base (ex: MegaBase, Meu Repertório, Torneios 2026)",
                  "Database name (e.g., MegaBase, My Repertoire, Tournaments 2026)"
                )}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                style={{ flex: 2, minWidth: 180 }}
              />
              <input
                type="text"
                placeholder={tr("Descrição (opcional)", "Description (optional)")}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                style={{ flex: 2, minWidth: 160 }}
              />
              <button className="btn btn-primary" onClick={handleCreate} disabled={!newName.trim()}>
                <Plus size={14} /> {tr("Criar Base", "Create DB")}
              </button>
            </div>
          </div>

          {/* Databases List */}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {databases.length === 0 ? (
              <div className="card-panel" style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>
                {tr(
                  "Nenhuma base de dados cadastrada. Crie uma nova base acima ou importe um arquivo PGN.",
                  "No databases yet. Create one above or import a PGN file."
                )}
              </div>
            ) : (
              databases.map((db) => {
                const isActive = db.id === activeDatabaseId;
                const isEditing = editingId === db.id;
                const sizeLabel = formatBytes(db.sizeBytes);

                return (
                  <div
                    key={db.id}
                    className="card-panel"
                    style={{
                      borderColor: isActive ? "var(--accent)" : "var(--border-subtle)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    {isEditing ? (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          style={{ flex: 2 }}
                        />
                        <input
                          type="text"
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          placeholder={tr("Descrição", "Description")}
                          style={{ flex: 2 }}
                        />
                        <button className="btn btn-sm btn-primary" onClick={() => handleRename(db.id)}>
                          <Check size={13} /> {tr("Salvar", "Save")}
                        </button>
                        <button className="btn btn-sm" onClick={() => setEditingId(null)}>
                          {tr("Cancelar", "Cancel")}
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 13.5, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                            {db.name}
                            <span className="pill-tag" style={{ cursor: "default" }}>
                              {db.gameCount.toLocaleString(isEn ? "en-US" : "pt-BR")}{" "}
                              {db.gameCount === 1 ? tr("partida", "game") : tr("partidas", "games")}
                            </span>
                            <span
                              className="pill-tag"
                              style={{
                                cursor: "default",
                                fontSize: 10.5,
                                color: "#4ade80",
                                borderColor: "rgba(74,222,128,0.4)",
                              }}
                            >
                              ⚡ C++20 (.bc4)
                            </span>
                            {sizeLabel && (
                              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                                {sizeLabel}
                              </span>
                            )}
                            {isActive && (
                              <span style={{ fontSize: 11, color: "var(--accent)", fontWeight: 700 }}>
                                ● {tr("Ativa", "Active")}
                              </span>
                            )}
                          </div>
                          {db.description && (
                            <div style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 2 }}>
                              {db.description}
                            </div>
                          )}
                          <div className="mono" style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 3 }}>
                            {db.pgnPath}
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: 5, flexShrink: 0, flexWrap: "wrap" }}>
                          {!isActive && (
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={() => {
                                onSelectDatabase(db.id);
                                onClose();
                              }}
                            >
                              {tr("Abrir", "Open")}
                            </button>
                          )}
                          <button
                            className="btn btn-sm"
                            title={tr("Renomear base", "Rename database")}
                            onClick={() => {
                              setEditingId(db.id);
                              setEditName(db.name);
                              setEditDesc(db.description);
                            }}
                          >
                            <Edit3 size={12} />
                          </button>
                          <button
                            className="btn btn-sm"
                            title={tr("Exportar PGN completo desta base", "Export full PGN of this database")}
                            onClick={() => api.exportGames({ databaseId: db.id }, "pgn")}
                          >
                            <Download size={12} /> PGN
                          </button>
                          <button
                            className="btn btn-sm"
                            title={tr(
                              "Backup completo (.basy.zip) preservando relatórios, gráficos, comentários e variantes",
                              "Full backup (.basy.zip) preserving reports, charts, comments, and variations"
                            )}
                            onClick={() =>
                              api.downloadDatabaseBackup(db.id, db.name).catch((e) => onNotify(e.message))
                            }
                          >
                            <Archive size={12} /> Backup
                          </button>
                          <button
                            className="btn btn-sm"
                            title={tr("Mostrar pasta da base no gerenciador de arquivos", "Reveal database folder")}
                            onClick={() => handleReveal(db)}
                          >
                            <FolderOpen size={12} />
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            title={tr("Excluir esta base de dados permanentemente", "Permanently delete this database")}
                            onClick={() => handleDelete(db)}
                          >
                            <Trash2 size={12} /> {tr("Excluir", "Delete")}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button
              className="btn btn-sm"
              disabled={compacting}
              onClick={handleCompact}
              title={tr(
                "Remove registros marcados como excluídos nas bases .bc4 para recuperar espaço no disco",
                "Remove deleted records from .bc4 databases to reclaim disk space"
              )}
            >
              {compacting ? tr("Compactando disco...", "Compacting disk...") : tr("Compactar Espaço em Disco", "Compact Disk Space")}
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".zip"
              style={{ display: "none" }}
              onChange={handleRestoreBackup}
            />
            <button
              className="btn btn-sm"
              disabled={restoring}
              onClick={() => backupInputRef.current?.click()}
              title={tr(
                "Restaurar uma base salva em formato .basy.zip (com relatórios e gráficos inclusos)",
                "Restore a database saved as .basy.zip (including reports and charts)"
              )}
            >
              <Upload size={12} /> {restoring ? tr("Restaurando...", "Restoring...") : tr("Restaurar Backup (.zip)", "Restore Backup (.zip)")}
            </button>
          </div>
          <button className="btn btn-primary" onClick={onClose}>
            {tr("Fechar", "Close")}
          </button>
        </div>
      </div>
    </div>
  );
};
