import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  GitMerge,
  Loader2,
  Pencil,
  Search,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import type { PlayerDuplicateGroup, PlayerRenameResult } from "@basychess/shared";
import { api } from "../../services/api";

export interface SelectedPlayerSeed {
  name: string;
  games?: number;
}

interface PlayerNormalizeModalProps {
  databaseId: string;
  databaseLabel: string;
  initialMode: "manual" | "auto";
  initialSelected?: SelectedPlayerSeed[];
  initialSearchQuery?: string;
  onClose: () => void;
  onRenamed: (oldNames: string[], result: PlayerRenameResult) => void;
  onNotify: (msg: string) => void;
}

function swapCommaFormat(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return trimmed;
  if (trimmed.includes(",")) {
    const [last, ...rest] = trimmed.split(",").map((s) => s.trim()).filter(Boolean);
    if (last && rest.length > 0) return `${rest.join(" ")} ${last}`;
    return trimmed;
  }
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const last = parts[parts.length - 1];
    const first = parts.slice(0, -1).join(" ");
    return `${last}, ${first}`;
  }
  return trimmed;
}

export const PlayerNormalizeModal: React.FC<PlayerNormalizeModalProps> = ({
  databaseId,
  databaseLabel,
  initialMode,
  initialSelected = [],
  initialSearchQuery = "",
  onClose,
  onRenamed,
  onNotify,
}) => {
  const [tab, setTab] = useState<"manual" | "auto">(initialMode);

  // Manual rename/merge state
  const [sourceItems, setSourceItems] = useState<SelectedPlayerSeed[]>(() => {
    const seen = new Set<string>();
    return initialSelected.filter((item) => {
      if (!item.name || seen.has(item.name)) return false;
      seen.add(item.name);
      return true;
    });
  });
  const [newName, setNewName] = useState<string>(() => {
    if (initialSelected.length === 0) return "";
    const sorted = [...initialSelected].sort((a, b) => (b.games || 0) - (a.games || 0));
    return sorted[0]?.name || "";
  });
  const [addSearch, setAddSearch] = useState("");
  const [addSuggestions, setAddSuggestions] = useState<SelectedPlayerSeed[]>([]);
  const [busyManual, setBusyManual] = useState(false);

  // Auto duplicates state
  const [dupQuery, setDupQuery] = useState(initialSearchQuery);
  const [dupGroups, setDupGroups] = useState<PlayerDuplicateGroup[]>([]);
  const [dupTargets, setDupTargets] = useState<Record<number, string>>({});
  const [loadingDups, setLoadingDups] = useState(false);
  const [mergingGroupIdx, setMergingGroupIdx] = useState<number | null>(null);
  const [batchMerging, setBatchMerging] = useState(false);

  // Search suggestions to add extra variants in Manual mode
  useEffect(() => {
    if (tab !== "manual" || addSearch.trim().length < 2) {
      setAddSuggestions([]);
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      api
        .searchPlayers({ databaseId, q: addSearch.trim() })
        .then((res) => {
          if (cancelled) return;
          const existing = new Set(sourceItems.map((s) => s.name));
          setAddSuggestions(
            res
              .filter((p) => !existing.has(p.name))
              .slice(0, 8)
              .map((p) => ({ name: p.name, games: p.games }))
          );
        })
        .catch(() => {});
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [tab, addSearch, databaseId, sourceItems]);

  // Load duplicate suggestions in Auto mode
  const loadDuplicates = useCallback(
    async (qStr: string) => {
      setLoadingDups(true);
      try {
        const res = await api.findDuplicatePlayers(databaseId, qStr.trim(), 100);
        setDupGroups(res);
        const map: Record<number, string> = {};
        res.forEach((g, idx) => {
          map[idx] = g.suggestedName;
        });
        setDupTargets(map);
      } catch (err: any) {
        onNotify(`Erro ao buscar duplicados: ${err.message}`);
      } finally {
        setLoadingDups(false);
      }
    },
    [databaseId, onNotify]
  );

  useEffect(() => {
    if (tab !== "auto") return;
    const t = setTimeout(() => {
      void loadDuplicates(dupQuery);
    }, 180);
    return () => clearTimeout(t);
  }, [tab, dupQuery, loadDuplicates]);

  const handleApplyManual = async () => {
    const cleaned = newName.trim();
    if (!cleaned || sourceItems.length === 0) return;
    const oldNames = sourceItems.map((s) => s.name);
    if (oldNames.length === 1 && oldNames[0] === cleaned) {
      onNotify("O novo nome é idêntico ao nome atual.");
      return;
    }
    setBusyManual(true);
    try {
      const res = await api.renamePlayers(databaseId, oldNames, cleaned);
      onRenamed(oldNames, res);
      onNotify(
        `Nomes padronizados para "${res.newName}" (${res.updatedGames.toLocaleString("pt-BR")} partida(s) atualizada(s))!`
      );
      onClose();
    } catch (err: any) {
      onNotify(`Erro ao renomear jogador: ${err.message}`);
    } finally {
      setBusyManual(false);
    }
  };

  const handleMergeGroup = async (idx: number) => {
    const grp = dupGroups[idx];
    if (!grp) return;
    const target = (dupTargets[idx] || grp.suggestedName).trim();
    if (!target) return;
    setMergingGroupIdx(idx);
    try {
      const oldNames = grp.variants.map((v) => v.name);
      const res = await api.renamePlayers(databaseId, oldNames, target);
      onRenamed(oldNames, res);
      setDupGroups((prev) => prev.filter((_, i) => i !== idx));
      setDupTargets((prev) => {
        const next: Record<number, string> = {};
        Object.keys(prev).forEach((k) => {
          const n = Number(k);
          if (n < idx) next[n] = prev[n];
          else if (n > idx) next[n - 1] = prev[n];
        });
        return next;
      });
      onNotify(
        `Mesclado para "${res.newName}" (${res.updatedGames.toLocaleString("pt-BR")} partida(s))!`
      );
    } catch (err: any) {
      onNotify(`Erro ao mesclar: ${err.message}`);
    } finally {
      setMergingGroupIdx(null);
    }
  };

  const handleMergeAllExact = async () => {
    const exactIndices = dupGroups
      .map((g, i) => ({ g, i }))
      .filter(({ g }) => g.reason === "Formato / Pontuação");
    if (exactIndices.length === 0) return;
    if (
      !window.confirm(
        `Mesclar automaticamente ${exactIndices.length} grupo(s) de duplicados exatos (mesmo nome com ordem/pontuação diferente)?`
      )
    ) {
      return;
    }
    setBatchMerging(true);
    let totalGames = 0;
    let totalGroups = 0;
    try {
      for (const { g, i } of exactIndices) {
        const target = (dupTargets[i] || g.suggestedName).trim();
        if (!target) continue;
        const oldNames = g.variants.map((v) => v.name);
        const res = await api.renamePlayers(databaseId, oldNames, target);
        onRenamed(oldNames, res);
        totalGames += res.updatedGames;
        totalGroups += 1;
      }
      onNotify(
        `${totalGroups} grupo(s) unificados (${totalGames.toLocaleString("pt-BR")} partida(s) atualizada(s))!`
      );
      await loadDuplicates(dupQuery);
    } catch (err: any) {
      onNotify(`Erro na mesclagem em lote: ${err.message}`);
    } finally {
      setBatchMerging(false);
    }
  };

  const exactCount = dupGroups.filter((g) => g.reason === "Formato / Pontuação").length;

  return (
    <div className="modal-backdrop" onClick={() => !busyManual && !batchMerging && onClose()}>
      <div className="modal-card" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            <GitMerge size={17} style={{ color: "var(--accent)" }} />
            Padronizar Nomes de Jogadores
          </h3>
          <button
            className="btn btn-icon btn-ghost"
            disabled={busyManual || batchMerging}
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div className="chip-row">
              <button
                className={`btn btn-sm ${tab === "manual" ? "btn-active" : ""}`}
                onClick={() => setTab("manual")}
              >
                <Pencil size={13} /> Renomear / Mesclar Manual
              </button>
              <button
                className={`btn btn-sm ${tab === "auto" ? "btn-active" : ""}`}
                onClick={() => setTab("auto")}
              >
                <Sparkles size={13} /> Detectar Duplicados Automáticos
              </button>
            </div>
            <span className="pill-tag" style={{ cursor: "default", fontSize: 11 }}>
              Escopo: {databaseLabel}
            </span>
          </div>

          {tab === "manual" ? (
            <>
              <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                  1. NOMES DE ORIGEM QUE SERÃO UNIFICADOS ({sourceItems.length})
                </div>

                {sourceItems.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Pesquise abaixo para adicionar um ou mais nomes de jogadores que deseja renomear ou mesclar.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {sourceItems.map((item) => (
                      <span
                        key={item.name}
                        className="pill-tag active"
                        style={{ padding: "4px 9px", fontSize: 12, cursor: "default" }}
                      >
                        <strong>{item.name}</strong>
                        {item.games !== undefined && (
                          <span style={{ opacity: 0.75, fontSize: 10.5 }}>
                            ({item.games.toLocaleString("pt-BR")})
                          </span>
                        )}
                        <button
                          onClick={() =>
                            setSourceItems((prev) => prev.filter((x) => x.name !== item.name))
                          }
                          style={{
                            border: "none",
                            background: "transparent",
                            color: "inherit",
                            padding: 0,
                            marginLeft: 2,
                            cursor: "pointer",
                            display: "inline-flex",
                          }}
                          title="Remover da lista"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Search to add more variant spellings */}
                <div style={{ position: "relative" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <Search size={13} style={{ color: "var(--text-muted)" }} />
                    <input
                      type="text"
                      placeholder="Adicionar outro nome/grafia da base para mesclar junto..."
                      value={addSearch}
                      onChange={(e) => setAddSearch(e.target.value)}
                      style={{ flex: 1 }}
                    />
                  </div>
                  {addSuggestions.length > 0 && (
                    <div
                      style={{
                        marginTop: 5,
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 5,
                        padding: 6,
                        borderRadius: 7,
                        background: "var(--bg-app)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      {addSuggestions.map((s) => (
                        <button
                          key={s.name}
                          className="btn btn-sm"
                          style={{ fontSize: 11.5 }}
                          onClick={() => {
                            setSourceItems((prev) => [...prev, s]);
                            if (!newName.trim()) setNewName(s.name);
                            setAddSearch("");
                          }}
                        >
                          + {s.name} ({s.games?.toLocaleString("pt-BR")})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                    2. NOVO NOME PADRONIZADO (CANÔNICO)
                  </span>
                  <button
                    className="btn btn-sm"
                    disabled={!newName.trim()}
                    onClick={() => setNewName((v) => swapCommaFormat(v))}
                    title='Alternar entre "Nome Sobrenome" e "Sobrenome, Nome" (padrão FIDE)'
                  >
                    <Wand2 size={12} /> Alternar "Sobrenome, Nome"
                  </button>
                </div>

                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder='Ex: Carlsen, Magnus ou Tal, Mikhail'
                  style={{ fontSize: 13.5, fontWeight: 600 }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !busyManual) void handleApplyManual();
                  }}
                />

                {sourceItems.length > 1 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Usar um dos existentes:</span>
                    {sourceItems.map((s) => (
                      <button
                        key={s.name}
                        className={`pill-tag ${newName === s.name ? "active" : ""}`}
                        onClick={() => setNewName(s.name)}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                )}

                <div style={{ fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
                  Todas as partidas de Brancas e Pretas com os nomes listados acima serão atualizadas instantaneamente no motor C++20 (<code>names.bc4</code> + <code>index.bc4</code>). Se o novo nome já existir na base, as estatísticas serão unificadas automaticamente.
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="btn" disabled={busyManual} onClick={onClose}>
                  Cancelar
                </button>
                <button
                  className="btn btn-primary"
                  disabled={busyManual || sourceItems.length === 0 || !newName.trim()}
                  onClick={() => void handleApplyManual()}
                >
                  {busyManual ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                  {sourceItems.length > 1 ? "Mesclar e Padronizar" : "Atualizar Nome na Base"}
                </button>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="text"
                  placeholder="Filtrar sugestões por sobrenome/nome (ou deixe vazio para ver todos)..."
                  value={dupQuery}
                  onChange={(e) => setDupQuery(e.target.value)}
                  style={{ flex: 1, minWidth: 200 }}
                />
                {exactCount > 1 && (
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={batchMerging || loadingDups}
                    onClick={() => void handleMergeAllExact()}
                    title='Mescla todos os grupos do tipo "Formato / Pontuação" (ex: "Magnus Carlsen" ↔ "Carlsen, Magnus")'
                  >
                    {batchMerging ? <Loader2 size={13} className="spin" /> : <GitMerge size={13} />}
                    Mesclar {exactCount} Exatos
                  </button>
                )}
              </div>

              <div
                style={{
                  maxHeight: 380,
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  paddingRight: 2,
                }}
              >
                {loadingDups ? (
                  <div style={{ padding: 28, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
                    <Loader2 size={18} style={{ verticalAlign: "middle", marginRight: 6 }} />
                    Analisando grafias duplicadas na base C++20...
                  </div>
                ) : dupGroups.length === 0 ? (
                  <div style={{ padding: 28, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
                    Nenhum duplicado automático encontrado{dupQuery.trim() ? ` para "${dupQuery}"` : ""}. Você ainda pode usar a aba <strong>Renomear / Mesclar Manual</strong> para unificar qualquer grafia específica.
                  </div>
                ) : (
                  dupGroups.map((grp, idx) => (
                    <div
                      key={`${grp.suggestedName}-${idx}`}
                      className="card-panel"
                      style={{ display: "flex", flexDirection: "column", gap: 7, padding: "9px 11px" }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
                          <span
                            className="pill-tag"
                            style={{
                              cursor: "default",
                              fontSize: 10.5,
                              borderColor:
                                grp.reason === "Formato / Pontuação"
                                  ? "rgba(34, 197, 94, 0.45)"
                                  : "rgba(245, 158, 11, 0.45)",
                              color: grp.reason === "Formato / Pontuação" ? "#4ade80" : "#fbbf24",
                            }}
                          >
                            {grp.reason}
                          </span>
                          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            {grp.totalGames.toLocaleString("pt-BR")} partidas no total
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                        {grp.variants.map((v) => (
                          <button
                            key={v.name}
                            className={`pill-tag ${(dupTargets[idx] || grp.suggestedName) === v.name ? "active" : ""}`}
                            onClick={() => setDupTargets((prev) => ({ ...prev, [idx]: v.name }))}
                            title="Clique para usar esta grafia como nome final"
                          >
                            {v.name}{" "}
                            <span style={{ opacity: 0.72 }}>({v.games.toLocaleString("pt-BR")})</span>
                          </button>
                        ))}
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <ArrowRight size={13} style={{ color: "var(--accent)", flexShrink: 0 }} />
                        <input
                          type="text"
                          value={dupTargets[idx] ?? grp.suggestedName}
                          onChange={(e) =>
                            setDupTargets((prev) => ({ ...prev, [idx]: e.target.value }))
                          }
                          style={{ flex: 1, fontSize: 12, padding: "4px 8px" }}
                        />
                        <button
                          className="btn btn-sm btn-primary"
                          disabled={mergingGroupIdx === idx || batchMerging}
                          onClick={() => void handleMergeGroup(idx)}
                        >
                          {mergingGroupIdx === idx ? (
                            <Loader2 size={12} className="spin" />
                          ) : (
                            <GitMerge size={12} />
                          )}
                          Mesclar
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
