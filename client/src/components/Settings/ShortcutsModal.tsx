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

interface ShortcutsModalProps {
  shortcuts?: Partial<KeyboardShortcuts>;
  onSave: (next: KeyboardShortcuts) => void;
  onClose: () => void;
}

const GROUPS: Array<"Navegação e Tabuleiro" | "Anotação e Edição" | "Engine e Treino"> = [
  "Navegação e Tabuleiro",
  "Anotação e Edição",
  "Engine e Treino",
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  shortcuts,
  onSave,
  onClose,
}) => {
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
            Atalhos de Teclado
          </h3>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              className="btn btn-sm"
              onClick={() => {
                setRecordingAction(null);
                onSave({ ...DEFAULT_KEYBOARD_SHORTCUTS });
              }}
              title="Voltar todos os atalhos para a configuração padrão"
            >
              <RotateCcw size={12} /> Restaurar Padrões
            </button>
            <button className="btn btn-icon btn-ghost" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            Clique em qualquer tecla abaixo para personalizar o atalho. Pressione <strong>Esc</strong> para cancelar a gravação.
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
              <AlertTriangle size={14} /> Existem atalhos duplicados destacados em amarelo. Ajuste um deles para evitar conflitos.
            </div>
          )}

          {GROUPS.map((group) => {
            const items = SHORTCUT_META_LIST.filter((m) => m.group === group);
            return (
              <div key={group} className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {group}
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
                          <div style={{ fontSize: 12.5, fontWeight: 600 }}>{item.label}</div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{item.description}</div>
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
                            title="Clique e pressione a nova tecla desejada"
                          >
                            {isRec ? "Pressione tecla..." : formatShortcutLabel(binding)}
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
                              title={`Voltar padrão (${formatShortcutLabel(DEFAULT_KEYBOARD_SHORTCUTS[item.action])})`}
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
              Atalhos Contextuais (Fixos)
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 11.5, color: "var(--text-secondary)" }}>
              <div><strong>Roda do mouse</strong> — Avançar / voltar lances no tabuleiro</div>
              <div><strong>Botão direito (tabuleiro)</strong> — Desenhar seta ou círculo</div>
              <div><strong>↑ / ↓ / Enter / 1–9</strong> — Escolher variante no seletor</div>
              <div><strong>Ctrl + Enter</strong> — Manter comentário na caixa rápida</div>
              <div><strong>Esc</strong> — Fechar diálogos ou sair do Modo Foco</div>
              <div><strong>Botão direito (lance)</strong> — Menu de edição do lance</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
