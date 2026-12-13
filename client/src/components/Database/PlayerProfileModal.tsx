import React, { useEffect, useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Filter,
  Layers,
  List,
  Target,
  TrendingUp,
  Trophy,
  User,
  X,
} from "lucide-react";
import {
  formatOpeningDisplay,
  type GameFilter,
  type PlayerOpeningStat,
  type PlayerProfile,
} from "@basychess/shared";
import { api } from "../../services/api";
import { useI18n } from "../../i18n";

interface PlayerProfileModalProps {
  databaseId: string;
  playerName: string;
  onClose: () => void;
  onOpenGame: (gameId: number) => void;
  onFilterPlayerGames: (name: string) => void;
  onApplyDossierFilter?: (patch: Partial<GameFilter>, label?: string) => void;
}

interface EnrichedOpening extends PlayerOpeningStat {
  displayEco: string;
  family: string;
  displayName: string;
  moves: string;
  scorePct: number;
  sharePct: number;
}

interface FamilyGroup {
  family: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  scorePct: number;
  sharePct: number;
  ecos: string[];
  items: EnrichedOpening[];
  representativeMoves: string;
}

function buildEnriched(
  items: PlayerOpeningStat[],
  totalSideGames: number,
  lang: "pt" | "en"
): EnrichedOpening[] {
  const denom = Math.max(1, totalSideGames);
  return items.map((o) => {
    const info = formatOpeningDisplay(o.eco, o.name, lang);
    const tot = Math.max(1, o.games);
    return {
      ...o,
      displayEco: info.eco,
      family: info.family,
      displayName: info.name,
      moves: info.moves,
      scorePct: Math.round(((o.wins + 0.5 * o.draws) / tot) * 100),
      sharePct: Math.round((o.games / denom) * 100),
    };
  });
}

function groupByFamily(enriched: EnrichedOpening[], totalSideGames: number): FamilyGroup[] {
  const map = new Map<string, FamilyGroup>();
  const denom = Math.max(1, totalSideGames);

  for (const item of enriched) {
    let g = map.get(item.family);
    if (!g) {
      g = {
        family: item.family,
        games: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        scorePct: 0,
        sharePct: 0,
        ecos: [],
        items: [],
        representativeMoves: item.moves,
      };
      map.set(item.family, g);
    }
    g.games += item.games;
    g.wins += item.wins;
    g.draws += item.draws;
    g.losses += item.losses;
    if (item.eco && !g.ecos.includes(item.eco)) g.ecos.push(item.eco);
    g.items.push(item);
    if (!g.representativeMoves && item.moves) g.representativeMoves = item.moves;
  }

  const list = Array.from(map.values()).map((g) => {
    const tot = Math.max(1, g.games);
    g.scorePct = Math.round(((g.wins + 0.5 * g.draws) / tot) * 100);
    g.sharePct = Math.round((g.games / denom) * 100);
    g.items.sort((a, b) => b.games - a.games);
    g.ecos.sort();
    // Pick the shortest moves string from the most-played or root ECO in this family
    const shortestMoves = g.items
      .filter((x) => x.moves)
      .sort((a, b) => a.moves.length - b.moves.length)[0]?.moves;
    if (shortestMoves) g.representativeMoves = shortestMoves;
    return g;
  });

  list.sort((a, b) => b.games - a.games);
  return list;
}

/**
 * Classic White / Gray / Black result bar (universal chess convention):
 * - White segment = White wins
 * - Gray segment  = Draws
 * - Black segment = Black wins
 */
const ClassicWdlBar: React.FC<{
  side: "white" | "black";
  wins: number;
  draws: number;
  losses: number;
  height?: number;
}> = ({ side, wins, draws, losses, height = 7 }) => {
  const whiteWins = side === "white" ? wins : losses;
  const blackWins = side === "white" ? losses : wins;
  const tot = Math.max(1, whiteWins + draws + blackWins);
  const wPct = Math.round((whiteWins / tot) * 100);
  const dPct = Math.round((draws / tot) * 100);
  const bPct = Math.max(0, 100 - wPct - dPct);

  const tooltip =
    `Resultado das partidas: Brancas ${whiteWins} (${wPct}%) · Empates ${draws} (${dPct}%) · Pretas ${blackWins} (${bPct}%)\n` +
    `Desempenho do jogador: ${wins}V · ${draws}E · ${losses}D`;

  return (
    <div className="wdl-bar" style={{ height }} title={tooltip}>
      {wPct > 0 && <div className="wdl-w" style={{ width: `${wPct}%` }} />}
      {dPct > 0 && <div className="wdl-d" style={{ width: `${dPct}%` }} />}
      {bPct > 0 && <div className="wdl-b" style={{ width: `${bPct}%` }} />}
    </div>
  );
};

interface RepertoireCardProps {
  side: "white" | "black";
  title: string;
  totalSideGames: number;
  items: PlayerOpeningStat[];
  viewMode: "family" | "eco";
  onClickFilterOpening: (ecos: string[], label: string) => void;
}

const RepertoireCard: React.FC<RepertoireCardProps> = ({
  side,
  title,
  totalSideGames,
  items,
  viewMode,
  onClickFilterOpening,
}) => {
  const { lang, tr } = useI18n();
  const [expandedFamilies, setExpandedFamilies] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState(false);

  const enriched = useMemo(() => buildEnriched(items, totalSideGames, lang), [items, totalSideGames, lang]);
  const families = useMemo(() => groupByFamily(enriched, totalSideGames), [enriched, totalSideGames]);

  // Strongest & Weakest opening family (needs meaningful sample size)
  const { strongest, weakest } = useMemo(() => {
    const minSample = totalSideGames >= 60 ? 5 : totalSideGames >= 15 ? 3 : 2;
    const eligible = families.filter((f) => f.games >= minSample);
    if (eligible.length < 2) return { strongest: null, weakest: null };
    const byScore = [...eligible].sort((a, b) =>
      b.scorePct !== a.scorePct ? b.scorePct - a.scorePct : b.games - a.games
    );
    const best = byScore[0];
    const worst = byScore[byScore.length - 1];
    if (best.family === worst.family) return { strongest: best, weakest: null };
    return { strongest: best, weakest: worst };
  }, [families, totalSideGames]);

  const toggleFamily = (fam: string) => {
    setExpandedFamilies((prev) => ({ ...prev, [fam]: !prev[fam] }));
  };

  const visibleFamilies = showAll ? families : families.slice(0, 7);
  const visibleEcos = showAll ? enriched : enriched.slice(0, 9);
  const totalCount = viewMode === "family" ? families.length : enriched.length;
  const shownCount = viewMode === "family" ? visibleFamilies.length : visibleEcos.length;

  return (
    <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <strong style={{ fontSize: 12.5 }}>{title}</strong>
        <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
          {totalSideGames.toLocaleString("pt-BR")} {totalSideGames === 1 ? "partida" : "partidas"}
        </span>
      </div>

      {/* Automatic Strongest / Weakest Highlights */}
      {(strongest || weakest) && (
        <div style={{ display: "grid", gridTemplateColumns: strongest && weakest ? "1fr 1fr" : "1fr", gap: 6 }}>
          {strongest && (
            <button
              type="button"
              onClick={() => onClickFilterOpening(strongest.ecos, `${strongest.family} (${side === "white" ? "Brancas" : "Pretas"})`)}
              title="Clique para filtrar na Base as partidas desta abertura (melhor aproveitamento)"
              style={{
                textAlign: "left",
                padding: "6px 8px",
                borderRadius: 7,
                background: "rgba(56, 189, 248, 0.08)",
                border: "1px solid rgba(56, 189, 248, 0.28)",
                cursor: "pointer",
                color: "inherit",
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, color: "#38bdf8", display: "flex", alignItems: "center", gap: 4 }}>
                <Trophy size={10} /> {tr("PONTO FORTE", "STRENGTH")}
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>
                {strongest.family}
              </div>
              <div className="mono" style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                <strong>{strongest.scorePct}% pts</strong> · {strongest.games} jogos
              </div>
            </button>
          )}
          {weakest && (
            <button
              type="button"
              onClick={() => onClickFilterOpening(weakest.ecos, `${weakest.family} (${side === "white" ? "Brancas" : "Pretas"})`)}
              title="Clique para filtrar na Base as partidas desta abertura (menor aproveitamento — alvo de preparação)"
              style={{
                textAlign: "left",
                padding: "6px 8px",
                borderRadius: 7,
                background: "rgba(244, 63, 94, 0.08)",
                border: "1px solid rgba(244, 63, 94, 0.28)",
                cursor: "pointer",
                color: "inherit",
              }}
            >
              <div style={{ fontSize: 10, fontWeight: 700, color: "#fb7185", display: "flex", alignItems: "center", gap: 4 }}>
                <Target size={10} /> {tr("PONTO FRACO", "WEAKNESS")}
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 1 }}>
                {weakest.family}
              </div>
              <div className="mono" style={{ fontSize: 10.5, color: "var(--text-secondary)" }}>
                <strong>{weakest.scorePct}% pts</strong> · {weakest.games} jogos
              </div>
            </button>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <span style={{ fontSize: 11.5, color: "var(--text-muted)", padding: "8px 0" }}>
          Sem partidas com código ECO registrado neste período.
        </span>
      ) : viewMode === "family" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {visibleFamilies.map((fam) => {
            const isExpanded = !!expandedFamilies[fam.family];
            const hasMultiple = fam.items.length > 1;
            const ecoRange =
              fam.ecos.length === 1
                ? fam.ecos[0]
                : fam.ecos.length > 1
                ? `${fam.ecos[0]}–${fam.ecos[fam.ecos.length - 1]}`
                : "—";

            return (
              <div
                key={fam.family}
                style={{
                  borderRadius: 7,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-surface)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    padding: "7px 8px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 4, minWidth: 0, flex: 1 }}>
                      {hasMultiple ? (
                        <button
                          type="button"
                          onClick={() => toggleFamily(fam.family)}
                          title={isExpanded ? "Recolher variantes" : `Ver ${fam.items.length} variantes desta abertura`}
                          style={{
                            background: "transparent",
                            border: "none",
                            padding: "1px 2px",
                            color: "var(--text-secondary)",
                            cursor: "pointer",
                            flexShrink: 0,
                            marginTop: 1,
                          }}
                        >
                          {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </button>
                      ) : (
                        <span style={{ width: 15, flexShrink: 0 }} />
                      )}
                      <div
                        style={{ minWidth: 0, flex: 1, cursor: "pointer" }}
                        onClick={() =>
                          onClickFilterOpening(
                            fam.ecos,
                            `${fam.family} (${side === "white" ? "Brancas" : "Pretas"})`
                          )
                        }
                        title={`Clique para filtrar as ${fam.games} partidas de ${fam.family} na Base`}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)" }}>
                            {fam.family}
                          </span>
                          <span
                            className="mono"
                            style={{
                              fontSize: 10,
                              padding: "0 5px",
                              borderRadius: 4,
                              background: "var(--bg-panel)",
                              border: "1px solid var(--border-subtle)",
                              color: "var(--accent)",
                              fontWeight: 700,
                            }}
                          >
                            {ecoRange}
                          </span>
                          {hasMultiple && (
                            <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                              ({fam.items.length} var.)
                            </span>
                          )}
                        </div>
                        {fam.representativeMoves && (
                          <div
                            className="mono"
                            style={{
                              fontSize: 10.5,
                              color: "var(--text-muted)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              marginTop: 1,
                            }}
                          >
                            {fam.representativeMoves}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ padding: "2px 5px", fontSize: 10.5, flexShrink: 0 }}
                      onClick={() =>
                        onClickFilterOpening(
                          fam.ecos,
                          `${fam.family} (${side === "white" ? "Brancas" : "Pretas"})`
                        )
                      }
                      title="Ver partidas desta família na Base"
                    >
                      <ExternalLink size={11} />
                    </button>
                  </div>

                  <ClassicWdlBar side={side} wins={fam.wins} draws={fam.draws} losses={fam.losses} height={7} />

                  <div
                    className="mono"
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontSize: 10.5,
                      color: "var(--text-secondary)",
                      gap: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    <span>
                      <strong>{fam.games.toLocaleString("pt-BR")}</strong>{" "}
                      {fam.games === 1 ? "jogo" : "jogos"} ({fam.sharePct}% do repertório)
                    </span>
                    <span>
                      {fam.wins}V · {fam.draws}E · {fam.losses}D ·{" "}
                      <strong style={{ color: "var(--text-primary)" }}>{fam.scorePct}% pts</strong>
                    </span>
                  </div>
                </div>

                {/* Expandable Sub-ECO variations */}
                {isExpanded && hasMultiple && (
                  <div
                    style={{
                      borderTop: "1px solid var(--border-subtle)",
                      background: "var(--bg-panel)",
                      padding: "6px 8px 6px 22px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    {fam.items.slice(0, 12).map((sub) => (
                      <div
                        key={sub.eco}
                        onClick={() =>
                          onClickFilterOpening(
                            [sub.eco],
                            `${sub.displayEco} ${sub.displayName} (${side === "white" ? "Brancas" : "Pretas"})`
                          )
                        }
                        title={`Clique para filtrar as ${sub.games} partidas de ${sub.displayEco} na Base`}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 3,
                          cursor: "pointer",
                          padding: "4px 6px",
                          borderRadius: 5,
                          background: "var(--bg-surface)",
                          border: "1px solid var(--border-subtle)",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 6, fontSize: 11 }}>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <strong className="mono" style={{ color: "var(--accent)", marginRight: 5 }}>
                              {sub.displayEco}
                            </strong>
                            {sub.displayName}
                          </span>
                          <span className="mono" style={{ flexShrink: 0, color: "var(--text-secondary)" }}>
                            {sub.games} · <strong>{sub.scorePct}%</strong>
                          </span>
                        </div>
                        {sub.moves && (
                          <div
                            className="mono"
                            style={{
                              fontSize: 10,
                              color: "var(--text-muted)",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {sub.moves}
                          </div>
                        )}
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <div style={{ flex: 1 }}>
                            <ClassicWdlBar side={side} wins={sub.wins} draws={sub.draws} losses={sub.losses} height={5} />
                          </div>
                          <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)", flexShrink: 0 }}>
                            {sub.wins}V · {sub.draws}E · {sub.losses}D
                          </span>
                        </div>
                      </div>
                    ))}
                    {fam.items.length > 12 && (
                      <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                        + {fam.items.length - 12} variantes adicionais incluídas ao clicar na família acima.
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Detailed ECO code view */
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {visibleEcos.map((o, idx) => (
            <div
              key={`${o.eco}-${idx}`}
              onClick={() =>
                onClickFilterOpening(
                  [o.eco],
                  `${o.displayEco} ${o.displayName} (${side === "white" ? "Brancas" : "Pretas"})`
                )
              }
              title={`Clique para filtrar as ${o.games} partidas de ${o.displayEco} na Base`}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 3,
                padding: "7px 8px",
                borderRadius: 7,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                cursor: "pointer",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, fontSize: 11.5 }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <strong className="mono" style={{ color: "var(--accent)", marginRight: 6 }}>
                    {o.displayEco}
                  </strong>
                  <strong>{o.displayName}</strong>
                </span>
                <ExternalLink size={11} style={{ flexShrink: 0, color: "var(--text-muted)" }} />
              </div>
              {o.moves && (
                <div
                  className="mono"
                  style={{
                    fontSize: 10.5,
                    color: "var(--text-muted)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {o.moves}
                </div>
              )}
              <ClassicWdlBar side={side} wins={o.wins} draws={o.draws} losses={o.losses} height={6} />
              <div
                className="mono"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 10.5,
                  color: "var(--text-secondary)",
                }}
              >
                <span>
                  <strong>{o.games.toLocaleString("pt-BR")}</strong> {o.games === 1 ? "jogo" : "jogos"} ({o.sharePct}%)
                </span>
                <span>
                  {o.wins}V · {o.draws}E · {o.losses}D · <strong style={{ color: "var(--text-primary)" }}>{o.scorePct}% pts</strong>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {totalCount > shownCount && (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => setShowAll(true)}
          style={{ alignSelf: "center", fontSize: 11 }}
        >
          Mostrar todas ({totalCount})
        </button>
      )}
      {showAll && totalCount > 7 && (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => setShowAll(false)}
          style={{ alignSelf: "center", fontSize: 11 }}
        >
          Mostrar menos
        </button>
      )}
    </div>
  );
};

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  databaseId,
  playerName,
  onClose,
  onOpenGame,
  onFilterPlayerGames,
  onApplyDossierFilter,
}) => {
  const { isEn, tr } = useI18n();
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"family" | "eco">("family");
  const [yearFrom, setYearFrom] = useState<number>(0);
  const [customYearDraft, setCustomYearDraft] = useState<string>("");

  const currentYear = new Date().getFullYear();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getPlayerProfile(databaseId, playerName, yearFrom > 0 ? yearFrom : undefined)
      .then((res) => {
        if (!cancelled) setProfile(res);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err.message || "Falha ao carregar perfil do jogador.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [databaseId, playerName, yearFrom]);

  const scorePct =
    profile && profile.games > 0
      ? (((profile.wins + 0.5 * profile.draws) / profile.games) * 100).toFixed(1)
      : "0.0";

  const triggerFilter = (patch: Partial<GameFilter>, label?: string) => {
    if (onApplyDossierFilter) {
      onApplyDossierFilter(
        {
          ...patch,
          ...(yearFrom > 0 ? { yearFrom } : {}),
        },
        label
      );
    } else {
      onFilterPlayerGames(playerName);
    }
    onClose();
  };

  const handleFilterOpening = (side: "white" | "black", ecos: string[], label: string) => {
    const cleanEcos = ecos.filter((e) => e && e !== "?" && e !== "—");
    const patch: Partial<GameFilter> =
      side === "white"
        ? { white: playerName, ignoreColor: false }
        : { black: playerName, ignoreColor: false };
    if (cleanEcos.length === 1) {
      patch.ecoFrom = cleanEcos[0];
      patch.ecoTo = cleanEcos[0];
    } else if (cleanEcos.length > 1) {
      patch.ecoCodes = cleanEcos;
    }
    triggerFilter(patch, label);
  };

  const handleFilterOpponent = (oppName: string) => {
    triggerFilter(
      {
        white: playerName,
        black: oppName,
        ignoreColor: true,
      },
      `Confronto: ${playerName} vs ${oppName}`
    );
  };

  const whiteScorePct =
    profile && profile.whiteStats.games > 0
      ? Math.round(((profile.whiteStats.wins + 0.5 * profile.whiteStats.draws) / profile.whiteStats.games) * 100)
      : 0;
  const blackScorePct =
    profile && profile.blackStats.games > 0
      ? Math.round(((profile.blackStats.wins + 0.5 * profile.blackStats.draws) / profile.blackStats.games) * 100)
      : 0;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 960 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <User size={17} />
            {profile?.title && <span className={`title-badge ${profile.title}`}>{profile.title}</span>}
            {tr("Dossiê do Jogador:", "Player Dossier:")} {playerName}
          </h3>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => triggerFilter({ player: playerName }, `${tr("Todas as partidas de", "All games of")} ${playerName}`)}
            >
              <Filter size={13} /> {tr("Ver Todas as Partidas na Base", "View All Games in DB")}
            </button>
            <button className="btn btn-icon btn-ghost" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Period Filter Bar */}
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
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Calendar size={13} style={{ color: "var(--accent)" }} /> {tr("Período:", "Period:")}
              </span>
              {[
                { label: tr("Carreira toda", "Full career"), yr: 0 },
                { label: `${tr("Últimos 5 anos", "Last 5 years")} (${currentYear - 5}+)`, yr: currentYear - 5 },
                { label: `${tr("Últimos 2 anos", "Last 2 years")} (${currentYear - 2}+)`, yr: currentYear - 2 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  className={`pill-tag ${yearFrom === opt.yr ? "active" : ""}`}
                  onClick={() => {
                    setYearFrom(opt.yr);
                    setCustomYearDraft(opt.yr > 0 ? String(opt.yr) : "");
                  }}
                >
                  {opt.label}
                </button>
              ))}
              <div style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 4 }}>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{tr("Desde:", "From:")}</span>
                <input
                  type="number"
                  placeholder={tr("Ano", "Year")}
                  value={customYearDraft}
                  onChange={(e) => setCustomYearDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const n = Number(customYearDraft);
                      setYearFrom(Number.isFinite(n) && n >= 1800 ? Math.floor(n) : 0);
                    }
                  }}
                  onBlur={() => {
                    const n = Number(customYearDraft);
                    setYearFrom(Number.isFinite(n) && n >= 1800 ? Math.floor(n) : 0);
                  }}
                  style={{ width: 68, padding: "2px 6px", fontSize: 11.5 }}
                />
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === "family" ? "btn-active" : ""}`}
                onClick={() => setViewMode("family")}
                title={tr("Agrupar aberturas por família (ex: Defesa Siciliana) com variantes expansíveis", "Group openings by family with expandable variations")}
              >
                <Layers size={12} /> {tr("Por Família", "By Family")}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === "eco" ? "btn-active" : ""}`}
                onClick={() => setViewMode("eco")}
                title={tr("Listar cada código ECO individualmente", "List each ECO code individually")}
              >
                <List size={12} /> {tr("Por Código ECO", "By ECO Code")}
              </button>
            </div>
          </div>

          {loading ? (
            <div className="card-panel" style={{ textAlign: "center", padding: 32, color: "var(--text-muted)" }}>
              {tr("Analisando todas as partidas de", "Analyzing all games of")} <strong>{playerName}</strong> {tr("no motor C++20...", "in C++20 core...")}
            </div>
          ) : error || !profile ? (
            <div className="card-panel" style={{ color: "var(--danger)" }}>
              {error || tr("Nenhum dado encontrado.", "No data found.")}
            </div>
          ) : (
            <>
              {/* KPI Summary Row */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 8 }}>
                <div className="card-panel">
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 700 }}>{tr("PARTIDAS ANALISADAS", "GAMES ANALYZED")}</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 800 }}>
                    {profile.games.toLocaleString(isEn ? "en-US" : "pt-BR")}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                    {profile.firstYear || "—"} – {profile.lastYear || "—"}
                  </div>
                </div>

                <div className="card-panel">
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 700 }}>{tr("APROVEITAMENTO GERAL", "OVERALL SCORE")}</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 800, color: "#4ade80" }}>
                    {scorePct}%
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: 11, color: "var(--text-secondary)" }}
                    title={tr("Vitórias · Empates · Derrotas", "Wins · Draws · Losses")}
                  >
                    {profile.wins.toLocaleString(isEn ? "en-US" : "pt-BR")}{tr("V", "W")} · {profile.draws.toLocaleString(isEn ? "en-US" : "pt-BR")}{tr("E", "D")} ·{" "}
                    {profile.losses.toLocaleString(isEn ? "en-US" : "pt-BR")}{tr("D", "L")}
                  </div>
                </div>

                <div className="card-panel">
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 700 }}>{tr("ELO PICO / MÉDIO", "PEAK / AVG ELO")}</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 800, color: "var(--accent)" }}>
                    {profile.maxElo || "—"}
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                    {tr("Médio:", "Avg:")} {profile.avgElo || "—"}
                  </div>
                </div>

                <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 700 }}>{tr("DESEMPENHO POR COR", "SCORE BY COLOR")}</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <div className="mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700 }}>
                      <span>♔ {tr("Brancas", "White")} ({profile.whiteStats.games})</span>
                      <span>{whiteScorePct}% pts</span>
                    </div>
                    <ClassicWdlBar
                      side="white"
                      wins={profile.whiteStats.wins}
                      draws={profile.whiteStats.draws}
                      losses={profile.whiteStats.losses}
                      height={5}
                    />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <div className="mono" style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, fontWeight: 700 }}>
                      <span>♚ {tr("Pretas", "Black")} ({profile.blackStats.games})</span>
                      <span>{blackScorePct}% pts</span>
                    </div>
                    <ClassicWdlBar
                      side="black"
                      wins={profile.blackStats.wins}
                      draws={profile.blackStats.draws}
                      losses={profile.blackStats.losses}
                      height={5}
                    />
                  </div>
                </div>
              </div>

              {/* Elo Evolution Graph with Visible Axis Labels */}
              {profile.eloHistory.length >= 2 && (() => {
                const hist = profile.eloHistory;
                const elos = hist.map((h) => h.avgElo);
                const rawMin = Math.min(...elos);
                const rawMax = Math.max(...elos);
                const minE = rawMin - 40;
                const maxE = rawMax + 40;
                const span = Math.max(1, maxE - minE);
                const pts = hist.map((h, i) => {
                  const xPct = (i / (hist.length - 1)) * 100;
                  const yPct = 90 - ((h.avgElo - minE) / span) * 78;
                  return { xPct, yPct, h };
                });
                const poly = `0,100 ${pts.map((p) => `${p.xPct * 6},${p.yPct}`).join(" ")} 600,100`;
                const line = pts.map((p) => `${p.xPct * 6},${p.yPct}`).join(" ");
                const hov = hoverIdx !== null && pts[hoverIdx] ? pts[hoverIdx] : null;
                const midIdx = Math.floor(hist.length / 2);

                return (
                  <div className="card-panel">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
                      <strong style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <TrendingUp size={14} /> {tr("Evolução de Elo por Ano", "Elo History by Year")} ({hist[0].year} – {hist[hist.length - 1].year})
                      </strong>
                      {hov ? (
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--accent)", fontWeight: 700 }}>
                          {hov.h.year}: {tr("Médio", "Avg")} {hov.h.avgElo} · {tr("Pico", "Peak")} {hov.h.maxElo} ({hov.h.games} {tr("jogos", "games")})
                        </span>
                      ) : (
                        <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          {tr("Mín", "Min")}: {rawMin} · {tr("Máx", "Max")}: {rawMax} ({tr("passe o mouse para detalhes", "hover for details")})
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "stretch" }}>
                      {/* Visible Y-axis labels */}
                      <div
                        className="mono"
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          fontSize: 10,
                          color: "var(--text-muted)",
                          padding: "3px 0",
                          textAlign: "right",
                          minWidth: 34,
                        }}
                      >
                        <span>{rawMax}</span>
                        <span>{Math.round((rawMax + rawMin) / 2)}</span>
                        <span>{rawMin}</span>
                      </div>

                      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3 }}>
                        <div
                          style={{
                            position: "relative",
                            width: "100%",
                            height: 96,
                            background: "#161b24",
                            borderRadius: 7,
                            border: "1px solid var(--border-subtle)",
                            overflow: "hidden",
                          }}
                          onMouseMove={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                            setHoverIdx(Math.round(ratio * (hist.length - 1)));
                          }}
                          onMouseLeave={() => setHoverIdx(null)}
                        >
                          <svg viewBox="0 0 600 100" preserveAspectRatio="none" style={{ width: "100%", height: "100%", display: "block" }}>
                            <line x1="0" y1="50" x2="600" y2="50" stroke="rgba(255,255,255,0.06)" strokeDasharray="4 4" />
                            <polygon points={poly} fill="rgba(139, 109, 247, 0.22)" />
                            <polyline points={line} fill="none" stroke="#8b6df7" strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
                          </svg>
                          {hov && (
                            <div
                              style={{
                                position: "absolute",
                                left: `${hov.xPct}%`,
                                top: `${hov.yPct}%`,
                                width: 10,
                                height: 10,
                                borderRadius: "50%",
                                background: "#fff",
                                border: "2px solid #8b6df7",
                                transform: "translate(-50%, -50%)",
                                pointerEvents: "none",
                              }}
                            />
                          )}
                        </div>
                        {/* Visible X-axis year labels */}
                        <div
                          className="mono"
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 10,
                            color: "var(--text-muted)",
                            padding: "0 2px",
                          }}
                        >
                          <span>{hist[0].year}</span>
                          {hist.length >= 4 && <span>{hist[midIdx].year}</span>}
                          <span>{hist[hist.length - 1].year}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Repertoire Legend + Tip */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  padding: "2px 4px",
                  fontSize: 11,
                  color: "var(--text-secondary)",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                  <BookOpen size={13} style={{ color: "var(--accent)" }} />
                  {tr("Repertório de Aberturas (clique em qualquer abertura para filtrar as partidas na Base)", "Opening Repertoire (click any opening to filter games in DB)")}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 10.5 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: "#e5e7eb", border: "1px solid #9ca3af", display: "inline-block" }} />
                    {tr("Brancas vencem", "White wins")}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: "#7b8494", display: "inline-block" }} />
                    {tr("Empates", "Draws")}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 2, background: "#1f242d", border: "1px solid #4b5563", display: "inline-block" }} />
                    {tr("Pretas vencem", "Black wins")}
                  </span>
                </span>
              </div>

              {/* White & Black Openings Repertoire */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "start" }}>
                <RepertoireCard
                  side="white"
                  title={tr("♔ Repertório de Brancas", "♔ White Repertoire")}
                  totalSideGames={profile.whiteStats.games}
                  items={profile.whiteOpenings}
                  viewMode={viewMode}
                  onClickFilterOpening={(ecos, label) => handleFilterOpening("white", ecos, label)}
                />
                <RepertoireCard
                  side="black"
                  title={tr("♚ Repertório de Pretas", "♚ Black Repertoire")}
                  totalSideGames={profile.blackStats.games}
                  items={profile.blackOpenings}
                  viewMode={viewMode}
                  onClickFilterOpening={(ecos, label) => handleFilterOpening("black", ecos, label)}
                />
              </div>

              {/* Opponents & Best Wins */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <strong style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Award size={13} /> {tr("Principais Adversários (clique para ver confronto)", "Top Opponents (click for head-to-head)")}
                  </strong>
                  {profile.topOpponents.length === 0 ? (
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{tr("Sem adversários registrados.", "No opponents recorded.")}</span>
                  ) : (
                    profile.topOpponents.map((opp) => {
                      const oppScore =
                        opp.games > 0 ? Math.round(((opp.wins + 0.5 * opp.draws) / opp.games) * 100) : 0;
                      return (
                        <div
                          key={opp.name}
                          onClick={() => handleFilterOpponent(opp.name)}
                          title={`${tr("Clique para filtrar todas as partidas entre", "Click to filter all games between")} ${playerName} ${tr("e", "and")} ${opp.name}`}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            fontSize: 11.5,
                            padding: "5px 7px",
                            borderRadius: 6,
                            background: "var(--bg-surface)",
                            border: "1px solid var(--border-subtle)",
                            cursor: "pointer",
                            gap: 8,
                          }}
                        >
                          <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {opp.name}
                          </span>
                          <span className="mono" style={{ color: "var(--text-secondary)", flexShrink: 0, fontSize: 11 }}>
                            {opp.games} ({opp.wins}{tr("V", "W")} · {opp.draws}{tr("E", "D")} · {opp.losses}{tr("D", "L")} ·{" "}
                            <strong style={{ color: "var(--text-primary)" }}>{oppScore}%</strong>)
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <strong style={{ fontSize: 12, display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Trophy size={13} /> {tr("Melhores Vitórias (clique para abrir)", "Best Wins (click to open)")}
                  </strong>
                  {profile.bestWins.length === 0 ? (
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{tr("Nenhuma vitória com Elo registrado.", "No rated wins recorded.")}</span>
                  ) : (
                    profile.bestWins.map((g) => (
                      <div
                        key={g.id}
                        onClick={() => {
                          onOpenGame(g.id);
                          onClose();
                        }}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 6,
                          padding: "5px 7px",
                          borderRadius: 6,
                          background: "var(--bg-surface)",
                          border: "1px solid var(--border-subtle)",
                          cursor: "pointer",
                          fontSize: 11.5,
                        }}
                      >
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <strong>{g.white}</strong> ({g.whiteElo || "?"}) — <strong>{g.black}</strong> ({g.blackElo || "?"})
                        </span>
                        <span className="mono" style={{ flexShrink: 0, color: "var(--text-muted)" }}>
                          {g.result} · {g.year || ""}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
