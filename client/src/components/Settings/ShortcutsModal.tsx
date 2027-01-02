import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Keyboard, RotateCcw, X } from "lucide-react";
import {
  DEFAULT_KEYBOARD_SHORTCUTS,
  KeyboardShortcuts,
  ShortcutAction,
} from "@basychess/shared";
import {
  SHORTCUT_META_LIST,
  eventToShortcut,
  formatShortcutLabel,
  resolveShortcuts,
} from "../../services/shortcuts";
import { useI18n } from "../../i18n";

interface ShortcutsModalProps {
  shortcuts?: Partial<KeyboardShortcuts>;
  enableBoardWheelNavigation?: boolean;
  onToggleBoardWheelNavigation?: (enabled: boolean) => void;
  onSave: (next: KeyboardShortcuts) => void;
  onClose: () => void;
}

const GROUPS: Array<{ key: "Navegação e Tabuleiro" | "Anotação e Edição" | "Engine e Treino"; labelEn: string }> = [
  { key: "Navegação e Tabuleiro", labelEn: "Navigation and Board" },
  { key: "Anotação e Edição", labelEn: "Annotation and Editing" },
  { key: "Engine e Treino", labelEn: "Engine and Training" },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  shortcuts,
  enableBoardWheelNavigation = true,
  onToggleBoardWheelNavigation,
  onSave,
  onClose,
}) => {
  const { isEn, tr } = useI18n();
  const resolved = useMemo(() => resolveShortcuts(shortcuts), [shortcuts]);
  const [recordingAction, setRecordingAction] = useState<ShortcutAction | null>(null);

  // Detect duplicate bindings so user gets instant feedback
  const duplicateKeys = useMemo(() => {
    const counts = new Map<string, number>();
    Object.values(resolved).forEach((v) => {
      if (!v) return;
      const k = v.toLowerCase();
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    const dups = new Set<string>();
    counts.forEach((cnt, k) => {
      if (cnt > 1) dups.add(k);
    });
    return dups;
  }, [resolved]);

  useEffect(() => {
    if (!recordingAction) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecordingAction(null);
        return;
      }
      const combo = eventToShortcut(e);
      if (!combo) return;
      onSave({
        ...resolved,
        [recordingAction]: combo,
      });
      setRecordingAction(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recordingAction, resolved, onSave]);

  useEffect(() => {
    if (recordingAction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [recordingAction, onClose]);

  return (
    <div className="modal-backdrop" onClick={() => !recordingAction && onClose()}>
      <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <Keyboard size={17} style={{ color: "#8b6df7" }} />
            {tr("Atalhos de Teclado", "Keyboard Shortcuts")}
          </h3>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              className="btn btn-sm"
              onClick={() => {
                setRecordingAction(null);
                onSave({ ...DEFAULT_KEYBOARD_SHORTCUTS });
              }}
              title={tr("Voltar todos os atalhos para a configuração padrão", "Reset all shortcuts to defaults")}
            >
              <RotateCcw size={12} /> {tr("Restaurar Padrões", "Reset Defaults")}
            </button>
            <button className="btn btn-icon btn-ghost" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            {isEn ? (
              <>Click any key below to customize the shortcut. Press <strong>Esc</strong> to cancel recording.</>
            ) : (
              <>Clique em qualquer tecla abaixo para personalizar o atalho. Pressione <strong>Esc</strong> para cancelar a gravação.</>
            )}
          </div>

          {duplicateKeys.size > 0 && (
            <div
              className="card-panel"
              style={{
                borderColor: "#f59e0b",
                background: "rgba(245, 158, 11, 0.12)",
                fontSize: 11.5,
                color: "#fbbf24",
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 10px",
              }}
            >
              <AlertTriangle size={14} />{" "}
              {tr(
                "Existem atalhos duplicados destacados em amarelo. Ajuste um deles para evitar conflitos.",
                "Duplicate shortcuts are highlighted in yellow. Change one to avoid conflicts."
              )}
            </div>
          )}

          {GROUPS.map((group) => {
            const items = SHORTCUT_META_LIST.filter((m) => m.group === group.key);
            return (
              <div key={group.key} className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {isEn ? group.labelEn : group.key}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {items.map((item) => {
                    const binding = resolved[item.action];
                    const isRec = recordingAction === item.action;
                    const isDup = Boolean(binding && duplicateKeys.has(binding.toLowerCase()));
                    return (
                      <div
                        key={item.action}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: "5px 6px",
                          borderRadius: 7,
                          background: isRec ? "rgba(139, 109, 247, 0.14)" : "transparent",
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{isEn ? item.labelEn : item.label}</div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{isEn ? item.descriptionEn : item.description}</div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                          <button
                            className={`btn btn-sm ${isRec ? "btn-primary" : ""}`}
                            onClick={() => setRecordingAction(isRec ? null : item.action)}
                            style={{
                              minWidth: 118,
                              justifyContent: "center",
                              fontFamily: isRec ? "inherit" : '"JetBrains Mono", monospace',
                              fontWeight: 700,
                              borderColor: isDup && !isRec ? "#f59e0b" : undefined,
                              color: isDup && !isRec ? "#fbbf24" : undefined,
                            }}
                            title={tr("Clique e pressione a nova tecla desejada", "Click and press the desired key")}
                          >
                            {isRec ? tr("Pressione tecla...", "Press key...") : formatShortcutLabel(binding)}
                          </button>

                          {binding !== DEFAULT_KEYBOARD_SHORTCUTS[item.action] && (
                            <button
                              className="btn btn-icon btn-ghost"
                              style={{ width: 26, height: 26, padding: 3 }}
                              onClick={() =>
                                onSave({
                                  ...resolved,
                                  [item.action]: DEFAULT_KEYBOARD_SHORTCUTS[item.action],
                                })
                              }
                              title={`${tr("Voltar padrão", "Reset default")} (${formatShortcutLabel(DEFAULT_KEYBOARD_SHORTCUTS[item.action])})`}
                            >
                              <RotateCcw size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Fixed contextual shortcuts reference */}
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
              {tr("Atalhos Contextuais (Fixos)", "Contextual Shortcuts (Fixed)")}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <strong>{tr("Roda do mouse", "Mouse wheel")}</strong> — {tr("Avançar / voltar lances no tabuleiro", "Step forward / back on board")}
                {onToggleBoardWheelNavigation && (
                  <label
                    className={`pill-tag ${enableBoardWheelNavigation ? "active" : ""}`}
                    style={{ fontSize: 10.5, padding: "1px 7px", cursor: "pointer" }}
                  >
                    <input
                      type="checkbox"
                      checked={enableBoardWheelNavigation}
                      onChange={(e) => onToggleBoardWheelNavigation(e.target.checked)}
                      style={{ display: "none" }}
                    />
                    {enableBoardWheelNavigation ? tr("Ativado", "On") : tr("Desativado", "Off")}
                  </label>
                )}
              </div>
              <div><strong>{tr("Botão direito (tabuleiro)", "Right-click (board)")}</strong> — {tr("Desenhar seta ou círculo", "Draw arrow or circle")}</div>
              <div><strong>↑ / ↓ / Enter / 1–9</strong> — {tr("Escolher variante no seletor", "Pick variation in chooser")}</div>
              <div><strong>Ctrl + Enter</strong> — {tr("Manter comentário na caixa rápida", "Save comment in quick dialog")}</div>
              <div><strong>Esc</strong> — {tr("Fechar diálogos ou sair do Modo Foco", "Close dialogs or exit Focus Mode")}</div>
              <div><strong>{tr("Botão direito (lance)", "Right-click (move)")}</strong> — {tr("Menu de edição do lance", "Move edit context menu")}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
