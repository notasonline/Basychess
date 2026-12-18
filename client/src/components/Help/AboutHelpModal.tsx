import React from "react";
import {
  AlertCircle,
  BookOpen,
  Bug,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Globe,
  HelpCircle,
  Keyboard,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import type { AppUpdateInfo, AppUpdateProgress } from "@basychess/shared";
import { useI18n } from "../../i18n";

const GITHUB_URL = "https://github.com/notasonline/Basychess";
const RELEASES_URL = `${GITHUB_URL}/releases`;
const ISSUES_URL = `${GITHUB_URL}/issues`;

interface AboutHelpModalProps {
  currentVersion: string;
  updateInfo: AppUpdateInfo | null;
  checkingUpdate: boolean;
  updateError: string | null;
  updateProgress: AppUpdateProgress | null;
  downloadingUpdate: boolean;
  onCheckUpdates: () => void;
  onDownloadAndInstall: () => void;
  onCancelDownload: () => void;
  onOpenExternal: (url: string) => void;
  onOpenShortcuts: () => void;
  onClose: () => void;
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatInstallMode(mode: string | undefined, tr: (pt: string, en: string) => string): string {
  switch (mode) {
    case "win-setup":
      return tr("Windows Instalado", "Windows Installer");
    case "win-portable":
      return tr("Windows Portátil", "Windows Portable");
    case "linux-appimage":
      return "Linux AppImage";
    case "linux-deb":
      return "Linux (.deb)";
    case "dev":
      return tr("Modo Desenvolvimento", "Development Mode");
    default:
      return tr("Navegador / Local", "Browser / Local");
  }
}

export const AboutHelpModal: React.FC<AboutHelpModalProps> = ({
  currentVersion,
  updateInfo,
  checkingUpdate,
  updateError,
  updateProgress,
  downloadingUpdate,
  onCheckUpdates,
  onDownloadAndInstall,
  onCancelDownload,
  onOpenExternal,
  onOpenShortcuts,
  onClose,
}) => {
  const { isEn, tr } = useI18n();

  const effectiveVersion = updateInfo?.currentVersion || currentVersion || "1.4.0";
  const hasUpdate = Boolean(updateInfo?.hasUpdate);
  const formattedDate = updateInfo?.publishedAt
    ? new Date(updateInfo.publishedAt).toLocaleDateString(isEn ? "en-US" : "pt-BR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <HelpCircle size={17} /> {tr("Ajuda, Sobre e Atualizações", "Help, About and Updates")}
          </h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 14 }}>
          {/* Hero Card */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16,
              padding: "16px 18px",
              borderRadius: 12,
              background:
                "linear-gradient(135deg, rgba(139, 109, 247, 0.16) 0%, rgba(34, 197, 94, 0.08) 100%)",
              border: "1px solid color-mix(in srgb, var(--accent) 42%, var(--border-subtle))",
            }}
          >
            <img
              src="/logo-icon.png"
              alt="BasyChess"
              style={{
                width: 60,
                height: 60,
                borderRadius: 14,
                objectFit: "cover",
                boxShadow: "0 8px 20px rgba(0, 0, 0, 0.35)",
                flexShrink: 0,
              }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.02em" }}>
                  Basy<span style={{ color: "var(--accent)" }}>Chess</span>
                </span>
                <span
                  className="mono"
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "rgba(139, 109, 247, 0.22)",
                    color: "#c4b5fd",
                    border: "1px solid rgba(139, 109, 247, 0.4)",
                  }}
                >
                  v{effectiveVersion}
                </span>
                {updateInfo?.installMode && (
                  <span className="pill-tag" style={{ cursor: "default", fontSize: 10.5 }}>
                    {formatInstallMode(updateInfo.installMode, tr)}
                  </span>
                )}
              </div>
              <p
                style={{
                  margin: "5px 0 0",
                  fontSize: 12.5,
                  color: "var(--text-secondary)",
                  lineHeight: 1.45,
                }}
              >
                {tr(
                  "Software desktop gratuito e de código aberto para bases de dados gigantes em C++20, estudos em PGN, relatórios de partida e análise multi-engine UCI.",
                  "Free, open-source desktop chess software with a native C++20 database engine, PGN book studies, game reports, and multi-engine UCI analysis."
                )}
              </p>
            </div>
          </div>

          {/* Official GitHub & Quick Action Links */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: 8,
            }}
          >
            <button
              type="button"
              className="btn"
              style={{
                justifyContent: "flex-start",
                padding: "9px 11px",
                background: "var(--bg-surface)",
                borderColor: "color-mix(in srgb, var(--accent) 45%, var(--border-subtle))",
              }}
              onClick={() => onOpenExternal(GITHUB_URL)}
            >
              <Globe size={15} style={{ color: "var(--accent)", flexShrink: 0 }} />
              <div style={{ textAlign: "left", minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700 }}>{tr("Site no GitHub", "GitHub Website")}</div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis" }}>
                  notasonline/Basychess
                </div>
              </div>
              <ExternalLink size={12} style={{ marginLeft: "auto", color: "var(--text-muted)", flexShrink: 0 }} />
            </button>

            <button
              type="button"
              className="btn"
              style={{ justifyContent: "flex-start", padding: "9px 11px", background: "var(--bg-surface)" }}
              onClick={() => onOpenExternal(RELEASES_URL)}
            >
              <Tag size={15} style={{ color: "#22c55e", flexShrink: 0 }} />
              <div style={{ textAlign: "left", minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700 }}>{tr("Versões (Releases)", "All Releases")}</div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>Windows / Linux</div>
              </div>
              <ExternalLink size={12} style={{ marginLeft: "auto", color: "var(--text-muted)", flexShrink: 0 }} />
            </button>

            <button
              type="button"
              className="btn"
              style={{ justifyContent: "flex-start", padding: "9px 11px", background: "var(--bg-surface)" }}
              onClick={() => onOpenExternal(ISSUES_URL)}
            >
              <Bug size={15} style={{ color: "#f59e0b", flexShrink: 0 }} />
              <div style={{ textAlign: "left", minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700 }}>{tr("Suporte e Bugs", "Support and Bugs")}</div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{tr("Abrir issue", "Open issue")}</div>
              </div>
              <ExternalLink size={12} style={{ marginLeft: "auto", color: "var(--text-muted)", flexShrink: 0 }} />
            </button>

            <button
              type="button"
              className="btn"
              style={{ justifyContent: "flex-start", padding: "9px 11px", background: "var(--bg-surface)" }}
              onClick={() => {
                onClose();
                onOpenShortcuts();
              }}
            >
              <Keyboard size={15} style={{ color: "#38bdf8", flexShrink: 0 }} />
              <div style={{ textAlign: "left", minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700 }}>{tr("Atalhos", "Shortcuts")}</div>
                <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>{tr("Ver e editar", "View and edit")}</div>
              </div>
            </button>
          </div>

          {/* Built-in Software Update Panel */}
          <div
            className="card-panel"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              borderColor: hasUpdate
                ? "rgba(34, 197, 94, 0.55)"
                : "var(--border-subtle)",
              background: hasUpdate
                ? "color-mix(in srgb, #22c55e 7%, var(--bg-elevated))"
                : "var(--bg-elevated)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, fontWeight: 700, fontSize: 13 }}>
                <Sparkles size={15} style={{ color: hasUpdate ? "#22c55e" : "var(--accent)" }} />
                {tr("Atualizações do BasyChess", "BasyChess Updates")}
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onCheckUpdates}
                disabled={checkingUpdate || downloadingUpdate}
              >
                <RefreshCw size={12} className={checkingUpdate ? "spin-icon" : ""} />
                {checkingUpdate
                  ? tr("Verificando...", "Checking...")
                  : tr("Verificar Atualizações", "Check for Updates")}
              </button>
            </div>

            {updateError && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  fontSize: 12,
                  color: "var(--danger)",
                  padding: "7px 9px",
                  borderRadius: 7,
                  background: "var(--danger-soft)",
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                <span>{updateError}</span>
              </div>
            )}

            {!checkingUpdate && !updateError && updateInfo && !hasUpdate && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 12.5,
                  color: "#4ade80",
                  padding: "6px 8px",
                  borderRadius: 7,
                  background: "rgba(34, 197, 94, 0.1)",
                }}
              >
                <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
                <span>
                  {tr(
                    `Você já está usando a versão mais recente (v${effectiveVersion}).`,
                    `You are already on the latest version (v${effectiveVersion}).`
                  )}
                </span>
              </div>
            )}

            {hasUpdate && updateInfo && (
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    {tr("Nova versão disponível:", "New version available:")}{" "}
                    <span className="mono" style={{ color: "#4ade80" }}>
                      v{updateInfo.latestVersion}
                    </span>
                    <span style={{ fontSize: 11.5, fontWeight: 400, color: "var(--text-muted)", marginLeft: 6 }}>
                      ({tr("atual", "current")}: v{effectiveVersion}
                      {formattedDate ? ` · ${formattedDate}` : ""}
                      {updateInfo.assetSizeBytes > 0 ? ` · ${formatMb(updateInfo.assetSizeBytes)}` : ""})
                    </span>
                  </div>
                </div>

                {updateInfo.releaseNotes && (
                  <div
                    style={{
                      maxHeight: 135,
                      overflowY: "auto",
                      padding: "8px 10px",
                      borderRadius: 7,
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-subtle)",
                      fontSize: 11.5,
                      color: "var(--text-secondary)",
                      whiteSpace: "pre-wrap",
                      lineHeight: 1.5,
                    }}
                  >
                    {updateInfo.releaseNotes}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 11,
                    color: "var(--text-muted)",
                  }}
                >
                  <ShieldCheck size={13} style={{ color: "#4ade80", flexShrink: 0 }} />
                  <span>
                    {tr(
                      "Suas bases de dados, engines e configurações são mantidas intactas. O arquivo temporário é apagado automaticamente após a atualização.",
                      "Your databases, engines, and settings remain intact. Temporary files are automatically cleaned up after updating."
                    )}
                  </span>
                </div>

                {downloadingUpdate && updateProgress && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 11.5,
                        color: "var(--text-secondary)",
                      }}
                    >
                      <span>{updateProgress.message}</span>
                      <span className="mono">
                        {updateProgress.percent}%
                        {updateProgress.totalBytes > 0
                          ? ` (${formatMb(updateProgress.downloadedBytes)} / ${formatMb(updateProgress.totalBytes)})`
                          : ""}
                      </span>
                    </div>
                    <div className="progress-bar-track">
                      <div
                        className="progress-bar-fill"
                        style={{ width: `${Math.max(2, updateProgress.percent)}%` }}
                      />
                    </div>
                  </div>
                )}

                {!downloadingUpdate && updateProgress?.stage === "ready" && (
                  <div style={{ fontSize: 12, color: "#4ade80", fontWeight: 600 }}>
                    {updateProgress.message}
                  </div>
                )}

                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {downloadingUpdate ? (
                    <button type="button" className="btn btn-sm btn-danger" onClick={onCancelDownload}>
                      {tr("Cancelar Download", "Cancel Download")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={onDownloadAndInstall}
                    >
                      <Download size={14} />
                      {updateInfo.installMode === "dev" || updateInfo.installMode === "web"
                        ? tr("Baixar no GitHub Releases", "Download from GitHub Releases")
                        : tr(`Atualizar Agora (v${updateInfo.latestVersion})`, `Update Now (v${updateInfo.latestVersion})`)}
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    onClick={() => onOpenExternal(updateInfo.releaseUrl)}
                  >
                    <ExternalLink size={12} /> {tr("Ver no GitHub", "View on GitHub")}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Tips & Highlights */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))",
              gap: 8,
            }}
          >
            <div
              style={{
                padding: "10px 11px",
                borderRadius: 9,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                <Database size={13} style={{ color: "var(--accent)" }} />
                {tr("Motor Nativo C++20", "Native C++20 Engine")}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.4 }}>
                {tr(
                  "Importe milhões de partidas (.bc4), filtre posições no tabuleiro e consulte árvores instantâneas.",
                  "Import millions of games (.bc4), filter board positions, and browse instant opening trees."
                )}
              </div>
            </div>

            <div
              style={{
                padding: "10px 11px",
                borderRadius: 9,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                <Cpu size={13} style={{ color: "#22c55e" }} />
                {tr("Análise Multi-Engine", "Multi-Engine Analysis")}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.4 }}>
                {tr(
                  "Compare 2 engines UCI simultâneas com setas coloridas, opções UCI automáticas e relatório completo.",
                  "Compare 2 simultaneous UCI engines with colored arrows, auto UCI options, and full game reports."
                )}
              </div>
            </div>

            <div
              style={{
                padding: "10px 11px",
                borderRadius: 9,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                <BookOpen size={13} style={{ color: "#f59e0b" }} />
                {tr("Dicas Rápidas", "Quick Tips")}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-secondary)", lineHeight: 1.4 }}>
                {tr(
                  "Aperte C para comentar um lance, ↓ para escolher variantes, F11 para Modo Foco e Ctrl+Z para desfazer.",
                  "Press C to comment a move, ↓ to pick variations, F11 for Focus Mode, and Ctrl+Z to undo."
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: "space-between" }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {tr("Projeto open-source · Gratuito para sempre", "Open-source project · Free forever")}
          </span>
          <button className="btn btn-primary" onClick={onClose}>
            {tr("Fechar", "Close")}
          </button>
        </div>
      </div>
    </div>
  );
};
