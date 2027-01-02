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
import type { PlayerDuplicateGroup, PlayerRenameResult, PlayerTitleMode } from "@basychess/shared";
import { api } from "../../services/api";
import { useI18n } from "../../i18n";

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
  const { isEn, tr } = useI18n();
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
  const [titleChoice, setTitleChoice] = useState<string>("__keep__");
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
    const titleMode: PlayerTitleMode =
      titleChoice === "__keep__" ? "keep" : titleChoice === "__clear__" ? "clear" : "set";
    const newTitle = titleMode === "set" ? titleChoice : "";

    if (oldNames.length === 1 && oldNames[0] === cleaned && titleMode === "keep") {
      onNotify(
        tr(
          "Altere o nome ou escolha um título para atualizar o jogador.",
          "Change the name or select a title to update the player."
        )
      );
      return;
    }
    setBusyManual(true);
    try {
      const res = await api.renamePlayers(databaseId, oldNames, cleaned, titleMode, newTitle);
      onRenamed(oldNames, res);
      const titleSuffix =
        titleMode === "set"
          ? ` [${newTitle}]`
          : titleMode === "clear"
            ? tr(" (título removido)", " (title cleared)")
            : "";
      onNotify(
        tr(
          `Jogador atualizado para "${res.newName}"${titleSuffix} (${res.updatedGames.toLocaleString("pt-BR")} partida(s) atualizada(s))!`,
          `Player updated to "${res.newName}"${titleSuffix} (${res.updatedGames.toLocaleString("en-US")} game(s) updated)!`
        )
      );
      onClose();
    } catch (err: any) {
      onNotify(`${tr("Erro ao atualizar jogador", "Error updating player")}: ${err.message}`);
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
            {tr("Padronizar Nomes de Jogadores", "Normalize Player Names")}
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
                <Pencil size={13} /> {tr("Renomear / Mesclar Manual", "Manual Rename / Merge")}
              </button>
              <button
                className={`btn btn-sm ${tab === "auto" ? "btn-active" : ""}`}
                onClick={() => setTab("auto")}
              >
                <Sparkles size={13} /> {tr("Detectar Duplicados Automáticos", "Auto-Detect Duplicates")}
              </button>
            </div>
            <span className="pill-tag" style={{ cursor: "default", fontSize: 11 }}>
              {tr("Escopo:", "Scope:")} {databaseLabel}
            </span>
          </div>

          {tab === "manual" ? (
            <>
              <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                  {tr("1. NOMES DE ORIGEM QUE SERÃO UNIFICADOS", "1. SOURCE NAMES TO BE MERGED")} ({sourceItems.length})
                </div>

                {sourceItems.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {tr(
                      "Pesquise abaixo para adicionar um ou mais nomes de jogadores que deseja renomear ou mesclar.",
                      "Search below to add one or more player names you want to rename or merge."
                    )}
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
                            ({item.games.toLocaleString(isEn ? "en-US" : "pt-BR")})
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
                          title={tr("Remover da lista", "Remove from list")}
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
                      placeholder={tr("Adicionar outro nome/grafia da base para mesclar junto...", "Add another spelling from database to merge...")}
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
                          + {s.name} ({s.games?.toLocaleString(isEn ? "en-US" : "pt-BR")})
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                    {tr("2. NOVO NOME PADRONIZADO (CANÔNICO)", "2. NEW CANONICAL PLAYER NAME")}
                  </span>
                  <button
                    className="btn btn-sm"
                    disabled={!newName.trim()}
                    onClick={() => setNewName((v) => swapCommaFormat(v))}
                    title={tr('Alternar entre "Nome Sobrenome" e "Sobrenome, Nome" (padrão FIDE)', 'Swap between "First Last" and "Last, First" (FIDE format)')}
                  >
                    <Wand2 size={12} /> {tr('Alternar "Sobrenome, Nome"', 'Swap "Last, First"')}
                  </button>
                </div>

                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder='Ex: Carlsen, Magnus · Tal, Mikhail'
                  style={{ fontSize: 13.5, fontWeight: 600 }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !busyManual) void handleApplyManual();
                  }}
                />

                {sourceItems.length > 1 && (
                  <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {tr("Usar um dos existentes:", "Use existing spelling:")}
                    </span>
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

                {/* Player Title Assignment (GM / IM / FM / CM / NM / WGM / WIM / WFM / WCM) */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                    {tr("3. TÍTULO DO JOGADOR (OPCIONAL — APLICA EM TODAS AS PARTIDAS)", "3. PLAYER TITLE (OPTIONAL — APPLIES ACROSS ALL GAMES)")}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                    {[
                      { value: "__keep__", label: tr("Manter atual", "Keep current") },
                      { value: "__clear__", label: tr("Sem título", "No title") },
                      { value: "GM", label: "GM" },
                      { value: "IM", label: "IM" },
                      { value: "FM", label: "FM" },
                      { value: "CM", label: "CM" },
                      { value: "NM", label: "NM" },
                      { value: "WGM", label: "WGM" },
                      { value: "WIM", label: "WIM" },
                      { value: "WFM", label: "WFM" },
                      { value: "WCM", label: "WCM" },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`pill-tag ${titleChoice === opt.value ? "active" : ""}`}
                        style={{
                          fontSize: 11,
                          padding: "3px 8px",
                          fontWeight: opt.value.startsWith("__") ? 600 : 800,
                        }}
                        onClick={() => setTitleChoice(opt.value)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.45 }}>
                  {tr(
                    "Todas as partidas de Brancas e Pretas com os nomes listados acima serão atualizadas instantaneamente no motor C++20 (names.bc4 + index.bc4), incluindo o título escolhido. Você pode atribuir/alterar o título mesmo mantendo o nome igual.",
                    "All White and Black games matching the names above will be updated instantly in the C++20 core (names.bc4 + index.bc4), including the selected title. You can assign or change a title even while keeping the same name."
                  )}
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="btn" disabled={busyManual} onClick={onClose}>
                  {tr("Cancelar", "Cancel")}
                </button>
                <button
                  className="btn btn-primary"
                  disabled={busyManual || sourceItems.length === 0 || !newName.trim()}
                  onClick={() => void handleApplyManual()}
                >
                  {busyManual ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
                  {sourceItems.length > 1
                    ? tr("Mesclar e Atualizar", "Merge and Update")
                    : tr("Atualizar Jogador na Base", "Update Player in DB")}
                </button>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  type="text"
                  placeholder={tr(
                    "Filtrar sugestões por sobrenome/nome (ou deixe vazio para ver todos)...",
                    "Filter suggestions by name (or leave empty to show all)..."
                  )}
                  value={dupQuery}
                  onChange={(e) => setDupQuery(e.target.value)}
                  style={{ flex: 1, minWidth: 200 }}
                />
                {exactCount > 1 && (
                  <button
                    className="btn btn-sm btn-primary"
                    disabled={batchMerging || loadingDups}
                    onClick={() => void handleMergeAllExact()}
                    title={tr('Mescla todos os grupos do tipo "Formato / Pontuação"', 'Merge all exact format/punctuation duplicate groups')}
                  >
                    {batchMerging ? <Loader2 size={13} className="spin" /> : <GitMerge size={13} />}
                    {tr("Mesclar", "Merge")} {exactCount} {tr("Exatos", "Exact")}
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
                    {tr("Analisando grafias duplicadas na base C++20...", "Scanning duplicate player spellings in C++20 core...")}
                  </div>
                ) : dupGroups.length === 0 ? (
                  <div style={{ padding: 28, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
                    {tr(
                      `Nenhum duplicado automático encontrado${dupQuery.trim() ? ` para "${dupQuery}"` : ""}. Você ainda pode usar a aba Renomear / Mesclar Manual para unificar qualquer grafia específica.`,
                      `No automatic duplicates found${dupQuery.trim() ? ` for "${dupQuery}"` : ""}. You can still use the Manual Rename / Merge tab to unify any spelling.`
                    )}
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
                            {grp.totalGames.toLocaleString(isEn ? "en-US" : "pt-BR")} {tr("partidas no total", "total games")}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                        {grp.variants.map((v) => (
                          <button
                            key={v.name}
                            className={`pill-tag ${(dupTargets[idx] || grp.suggestedName) === v.name ? "active" : ""}`}
                            onClick={() => setDupTargets((prev) => ({ ...prev, [idx]: v.name }))}
                            title={tr("Clique para usar esta grafia como nome final", "Click to use this spelling as final name")}
                          >
                            {v.name}{" "}
                            <span style={{ opacity: 0.72 }}>({v.games.toLocaleString(isEn ? "en-US" : "pt-BR")})</span>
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
                          {tr("Mesclar", "Merge")}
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
