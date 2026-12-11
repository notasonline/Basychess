import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Flame,
  FolderOpen,
  GraduationCap,
  Lightbulb,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  PieceColor,
  RepertoireCourseSummary,
  RepertoireDrillMode,
  RepertoirePositionProgress,
  TrainingPositionItem,
} from "@basychess/shared";
import { api } from "../../services/api";

export interface ActiveTrainerSession {
  courseId: string | null; // null => quick drill from currently open tab
  courseName: string;
  userColor: PieceColor;
  mode: RepertoireDrillMode;
  maxFullMoves: number;
  allPositions: TrainingPositionItem[];
  queue: TrainingPositionItem[];
  reinforceQueue: TrainingPositionItem[];
  currentIndex: number;
  attemptsOnCurrent: number;
  usedHintOnCurrent: boolean;
  correctCount: number;
  wrongCount: number;
  streak: number;
  bestStreak: number;
  completed: boolean;
  progressMap: Record<string, RepertoirePositionProgress>;
  feedback: {
    type: "info" | "ok" | "err" | "hint" | "learn" | "done";
    text: string;
    comment?: string;
  } | null;
}

interface OpeningTrainerPanelProps {
  courses: RepertoireCourseSummary[];
  loadingCourses: boolean;
  activeSession: ActiveTrainerSession | null;
  activeTabHasMoves: boolean;
  activeTabLabel: string;
  onRefreshCourses: () => Promise<void>;
  onStartCourse: (courseId: string, mode: RepertoireDrillMode, maxFullMoves: number) => Promise<void>;
  onStartQuickCurrentTab: (color: PieceColor, mode: RepertoireDrillMode, maxFullMoves: number) => void;
  onCreateFromCurrentTab: (name: string, color: PieceColor, description: string) => Promise<void>;
  onOpenCourseInEditor: (courseId: string) => Promise<void>;
  onHint: () => void;
  onSkip: () => void;
  onJumpToWeakPosition: (pos: TrainingPositionItem) => void;
  onRestartSession: () => void;
  onEndSession: () => void;
  onNotify: (msg: string) => void;
}

export const OpeningTrainerPanel: React.FC<OpeningTrainerPanelProps> = ({
  courses,
  loadingCourses,
  activeSession,
  activeTabHasMoves,
  activeTabLabel,
  onRefreshCourses,
  onStartCourse,
  onStartQuickCurrentTab,
  onCreateFromCurrentTab,
  onOpenCourseInEditor,
  onHint,
  onSkip,
  onJumpToWeakPosition,
  onRestartSession,
  onEndSession,
  onNotify,
}) => {
  const [colorFilter, setColorFilter] = useState<"all" | "w" | "b">("all");
  const [maxFullMoves, setMaxFullMoves] = useState<number>(0); // 0 = full tree, 6/10/15 micro-learning
  const [quickColor, setQuickColor] = useState<PieceColor>("w");

  // Create/Import modal-like inline card state
  const [showCreateMode, setShowCreateMode] = useState<"none" | "from-tab" | "import-pgn" | "merge">("none");
  const [mergeTargetId, setMergeTargetId] = useState<string>("");
  const [formName, setFormName] = useState("");
  const [formColor, setFormColor] = useState<PieceColor>("w");
  const [formDesc, setFormDesc] = useState("");
  const [formPgn, setFormPgn] = useState("");
  const [busy, setBusy] = useState(false);

  const filteredCourses = useMemo(
    () => courses.filter((c) => colorFilter === "all" || c.color === colorFilter),
    [courses, colorFilter]
  );

  const handleReadPgnFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!formName.trim() && showCreateMode === "import-pgn") {
      setFormName(file.name.replace(/\.pgn$/i, ""));
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFormPgn(String(reader.result || ""));
    };
    reader.readAsText(file);
  };

  const handleSubmitCreate = async () => {
    setBusy(true);
    try {
      if (showCreateMode === "from-tab") {
        if (!formName.trim()) {
          onNotify("Informe um nome para o repertório.");
          return;
        }
        await onCreateFromCurrentTab(formName.trim(), formColor, formDesc.trim());
        setShowCreateMode("none");
        setFormName("");
        setFormDesc("");
      } else if (showCreateMode === "import-pgn") {
        if (!formName.trim() || !formPgn.trim()) {
          onNotify("Informe o nome e selecione ou cole o PGN da abertura.");
          return;
        }
        await api.createRepertoire({
          name: formName.trim(),
          color: formColor,
          description: formDesc.trim(),
          pgnText: formPgn,
          source: "pgn-import",
        });
        await onRefreshCourses();
        onNotify(`Repertório "${formName.trim()}" criado com linhas mescladas!`);
        setShowCreateMode("none");
        setFormName("");
        setFormDesc("");
        setFormPgn("");
      } else if (showCreateMode === "merge" && mergeTargetId) {
        if (!formPgn.trim()) {
          onNotify("Selecione ou cole um PGN para mesclar no repertório.");
          return;
        }
        const res = await api.mergeRepertoirePgn(mergeTargetId, formPgn);
        await onRefreshCourses();
        onNotify(
          `${res.gamesMerged} linha(s) mesclada(s) em "${res.course.name}" (${res.course.positionCount} posições)!`
        );
        setShowCreateMode("none");
        setFormPgn("");
        setMergeTargetId("");
      }
    } catch (err: any) {
      onNotify(`Erro: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  // === ACTIVE TRAINING SESSION VIEW ===
  if (activeSession) {
    const totalAttempts = activeSession.correctCount + activeSession.wrongCount;
    const accPct = totalAttempts > 0 ? Math.round((activeSession.correctCount / totalAttempts) * 100) : 100;
    const doneInQueue = Math.min(activeSession.currentIndex, activeSession.queue.length);
    const totalInQueue = Math.max(1, activeSession.queue.length);
    const sessionPct = activeSession.completed
      ? 100
      : Math.round((doneInQueue / totalInQueue) * 100);
    const currentTarget = activeSession.queue[activeSession.currentIndex] || null;

    const weakPositions = activeSession.allPositions
      .map((pos) => ({ pos, prog: activeSession.progressMap[pos.fenKey] }))
      .filter((x) => x.prog && x.prog.mistakes > 0)
      .sort((a, b) => (b.prog?.mistakes || 0) - (a.prog?.mistakes || 0))
      .slice(0, 8);

    const masteredNow = activeSession.allPositions.filter(
      (pos) => activeSession.progressMap[pos.fenKey]?.status === "mastered"
    ).length;
    const masteryPct =
      activeSession.allPositions.length > 0
        ? Math.round((masteredNow / activeSession.allPositions.length) * 100)
        : 0;

    const modeLabels: Record<RepertoireDrillMode, string> = {
      learn: "Aprender Novas Linhas",
      review: "Revisão Espaçada (SRS)",
      drill: "Praticar Todas as Linhas",
    };

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {/* Active Session Header Card */}
        <div
          className="card-panel"
          style={{
            borderColor: "#8b6df7",
            background: "color-mix(in srgb, #8b6df7 10%, var(--bg-panel))",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <strong style={{ fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <GraduationCap size={16} style={{ color: "#a78bfa" }} />
                {activeSession.courseName}
              </strong>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
                <span className="pill-tag active" style={{ cursor: "default", fontSize: 10.5 }}>
                  {modeLabels[activeSession.mode]}
                </span>
                <span className="pill-tag" style={{ cursor: "default", fontSize: 10.5 }}>
                  {activeSession.userColor === "w" ? "Brancas" : "Pretas"}
                </span>
                {activeSession.maxFullMoves > 0 && (
                  <span className="pill-tag" style={{ cursor: "default", fontSize: 10.5 }}>
                    Até lance {activeSession.maxFullMoves}
                  </span>
                )}
              </div>
            </div>

            <button className="btn btn-sm btn-danger" onClick={onEndSession}>
              <X size={12} /> Encerrar Treino
            </button>
          </div>

          {/* Session Progress Bar */}
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-secondary)" }}>
              <span>
                Progresso da sessão: <strong>{doneInQueue}/{activeSession.queue.length}</strong>
                {activeSession.reinforceQueue.length > 0 && (
                  <span style={{ color: "#fbbf24", marginLeft: 8 }}>
                    · {activeSession.reinforceQueue.length} erro(s) na fila de reforço
                  </span>
                )}
              </span>
              <span className="mono">{sessionPct}%</span>
            </div>
            <div className="progress-bar-track">
              <div className="progress-bar-fill" style={{ width: `${sessionPct}%` }} />
            </div>
          </div>

          {/* KPI Pills */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
            <div className="card-panel" style={{ padding: "6px 8px", textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>PRECISÃO</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 800, color: accPct >= 80 ? "#4ade80" : "#fbbf24" }}>
                {accPct}%
              </div>
            </div>
            <div className="card-panel" style={{ padding: "6px 8px", textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>ACERTOS</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 800, color: "#4ade80" }}>
                {activeSession.correctCount}
              </div>
            </div>
            <div className="card-panel" style={{ padding: "6px 8px", textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>SEQUÊNCIA</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 800, color: "#f97316" }}>
                <Flame size={12} style={{ verticalAlign: "middle", marginRight: 2 }} />
                {activeSession.streak}
              </div>
            </div>
            <div className="card-panel" style={{ padding: "6px 8px", textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>DOMÍNIO</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 800, color: "#a78bfa" }}>
                {masteryPct}%
              </div>
            </div>
          </div>
        </div>

        {/* Live Feedback Banner */}
        {activeSession.feedback && (
          <div
            className="card-panel"
            style={{
              padding: "10px 12px",
              borderColor:
                activeSession.feedback.type === "err"
                  ? "#ef4444"
                  : activeSession.feedback.type === "ok" || activeSession.feedback.type === "done"
                  ? "#22c55e"
                  : activeSession.feedback.type === "hint"
                  ? "#f59e0b"
                  : "#8b6df7",
              background:
                activeSession.feedback.type === "err"
                  ? "rgba(239, 68, 68, 0.14)"
                  : activeSession.feedback.type === "ok" || activeSession.feedback.type === "done"
                  ? "rgba(34, 197, 94, 0.12)"
                  : activeSession.feedback.type === "hint"
                  ? "rgba(245, 158, 11, 0.12)"
                  : "rgba(139, 109, 247, 0.12)",
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
              {activeSession.feedback.type === "err" && <AlertTriangle size={15} style={{ color: "#f87171", flexShrink: 0 }} />}
              {(activeSession.feedback.type === "ok" || activeSession.feedback.type === "done") && (
                <CheckCircle2 size={15} style={{ color: "#4ade80", flexShrink: 0 }} />
              )}
              {activeSession.feedback.type === "hint" && <Lightbulb size={15} style={{ color: "#fbbf24", flexShrink: 0 }} />}
              {activeSession.feedback.type === "learn" && <Sparkles size={15} style={{ color: "#a78bfa", flexShrink: 0 }} />}
              <span>{activeSession.feedback.text}</span>
            </div>
            {activeSession.feedback.comment && (
              <div style={{ marginTop: 5, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.45 }}>
                💬 {activeSession.feedback.comment}
              </div>
            )}
          </div>
        )}

        {/* Current Position Context + Session Controls */}
        {!activeSession.completed && currentTarget ? (
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                SUA VEZ · LANCE {currentTarget.moveNumber}
                {currentTarget.expectedMoves.length > 1 && (
                  <span style={{ fontWeight: 500, color: "var(--text-muted)", marginLeft: 6 }}>
                    ({currentTarget.expectedMoves.length} opções válidas no repertório)
                  </span>
                )}
              </span>
              {currentTarget.pathSans.length > 0 && (
                <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  Último: {currentTarget.pathSans[currentTarget.pathSans.length - 1]}
                </span>
              )}
            </div>

            {currentTarget.parentComment && (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-secondary)",
                  padding: "6px 8px",
                  borderRadius: 6,
                  background: "var(--bg-app)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                📝 {currentTarget.parentComment}
              </div>
            )}

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button className="btn btn-sm btn-primary" onClick={onHint}>
                <Lightbulb size={12} /> Dica (Seta no Tabuleiro)
              </button>
              <button className="btn btn-sm" onClick={onSkip}>
                <SkipForward size={12} /> Pular Posição
              </button>
              <button className="btn btn-sm" onClick={onRestartSession}>
                <RotateCcw size={12} /> Reiniciar Sessão
              </button>
            </div>
          </div>
        ) : (
          <div className="card-panel" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#4ade80" }}>
              Sessão concluída! Melhor sequência: {activeSession.bestStreak} acerto(s) seguido(s).
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-sm btn-primary" onClick={onRestartSession}>
                <RotateCcw size={12} /> Treinar Novamente
              </button>
              <button className="btn btn-sm" onClick={onEndSession}>
                Voltar à Biblioteca
              </button>
            </div>
          </div>
        )}

        {/* Weak Spots Panel */}
        {weakPositions.length > 0 && (
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "#fbbf24", display: "flex", alignItems: "center", gap: 5 }}>
              <Target size={13} /> Pontos Fracos deste Repertório (clique para treinar direto)
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 170, overflowY: "auto" }}>
              {weakPositions.map(({ pos, prog }) => (
                <button
                  key={pos.fenKey}
                  className="btn btn-sm"
                  style={{
                    justifyContent: "space-between",
                    textAlign: "left",
                    padding: "5px 8px",
                  }}
                  onClick={() => onJumpToWeakPosition(pos)}
                >
                  <span className="mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    L{pos.moveNumber}: {pos.pathSans.slice(-6).join(" ") || "Posição inicial"}
                  </span>
                  <span style={{ color: "#f87171", fontWeight: 700, flexShrink: 0, marginLeft: 8 }}>
                    {prog?.mistakes} erro(s)
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // === LIBRARY & COURSE DASHBOARD VIEW ===
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Top Action Header */}
      <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
            <GraduationCap size={16} style={{ color: "#8b6df7" }} />
            Treinador de Aberturas
          </strong>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Profundidade:</span>
            <select
              value={String(maxFullMoves)}
              onChange={(e) => setMaxFullMoves(Number(e.target.value))}
              style={{ fontSize: 11, padding: "2px 6px" }}
              title="Micro-learning: comece dominando os primeiros lances e expanda aos poucos"
            >
              <option value="0">Árvore Completa</option>
              <option value="6">Até lance 6 (Início)</option>
              <option value="10">Até lance 10 (Intermediário)</option>
              <option value="15">Até lance 15 (Profundo)</option>
            </select>
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => {
              setFormName(activeTabLabel !== "Tabuleiro Livre" ? activeTabLabel : "");
              setFormColor("w");
              setFormDesc("");
              setShowCreateMode(showCreateMode === "from-tab" ? "none" : "from-tab");
            }}
            disabled={!activeTabHasMoves}
            title="Salva a partida/estudo aberto na aba atual como um repertório permanente de treino"
          >
            <Plus size={12} /> Salvar Aba Atual como Repertório
          </button>
          <button
            className="btn btn-sm btn-blue"
            onClick={() => {
              setFormName("");
              setFormColor("w");
              setFormDesc("");
              setFormPgn("");
              setShowCreateMode(showCreateMode === "import-pgn" ? "none" : "import-pgn");
            }}
            title="Importa 1 ou várias partidas PGN e mescla automaticamente em uma única árvore de abertura"
          >
            <Upload size={12} /> Importar / Mesclar PGN
          </button>
        </div>

        {/* Quick Practice Current Tab (no save needed) */}
        <div
          style={{
            paddingTop: 7,
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
            <strong>Treino Rápido da Aba Atual:</strong>{" "}
            <span style={{ color: "var(--text-muted)" }}>{activeTabLabel}</span>
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <select
              value={quickColor}
              onChange={(e) => setQuickColor(e.target.value as PieceColor)}
              style={{ fontSize: 11, padding: "2px 6px" }}
            >
              <option value="w">De Brancas</option>
              <option value="b">De Pretas</option>
            </select>
            <button
              className="btn btn-sm"
              disabled={!activeTabHasMoves}
              onClick={() => onStartQuickCurrentTab(quickColor, "drill", maxFullMoves)}
              title="Praticar imediatamente todas as linhas da partida aberta"
            >
              <Play size={11} /> Treinar Agora
            </button>
          </div>
        </div>
      </div>

      {/* Inline Create / Import / Merge Form */}
      {showCreateMode !== "none" && (
        <div
          className="card-panel"
          style={{
            borderColor: "var(--accent)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <strong style={{ fontSize: 12 }}>
              {showCreateMode === "from-tab"
                ? "Salvar Aba Atual na Biblioteca de Aberturas"
                : showCreateMode === "import-pgn"
                ? "Criar Repertório a partir de PGN (mescla várias linhas automaticamente)"
                : "Mesclar mais linhas PGN neste Repertório"}
            </strong>
            <button className="btn btn-icon btn-ghost" onClick={() => setShowCreateMode("none")}>
              <X size={14} />
            </button>
          </div>

          {showCreateMode !== "merge" && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder="Ex: Minha Siciliana Najdorf, Italiana de Brancas..."
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                style={{ flex: 2, minWidth: 180 }}
              />
              <select
                value={formColor}
                onChange={(e) => setFormColor(e.target.value as PieceColor)}
                style={{ width: 130 }}
              >
                <option value="w">Para Brancas</option>
                <option value="b">Para Pretas</option>
              </select>
            </div>
          )}

          {showCreateMode !== "from-tab" && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <label className="btn btn-sm" style={{ cursor: "pointer" }}>
                  <FolderOpen size={12} /> Escolher arquivo .pgn
                  <input
                    type="file"
                    accept=".pgn,.txt"
                    style={{ display: "none" }}
                    onChange={handleReadPgnFile}
                  />
                </label>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  ou cole abaixo 1 ou várias partidas/estudos PGN (todas serão unificadas em 1 árvore!):
                </span>
              </div>
              <textarea
                rows={5}
                value={formPgn}
                onChange={(e) => setFormPgn(e.target.value)}
                placeholder="1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6..."
                style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 11.5 }}
              />
            </>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
            <button className="btn btn-sm" disabled={busy} onClick={() => setShowCreateMode("none")}>
              Cancelar
            </button>
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void handleSubmitCreate()}>
              {busy ? "Processando..." : showCreateMode === "merge" ? "Mesclar Linhas" : "Criar Repertório"}
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <div className="chip-row">
          {(
            [
              ["all", `Todos (${courses.length})`],
              ["w", `Brancas (${courses.filter((c) => c.color === "w").length})`],
              ["b", `Pretas (${courses.filter((c) => c.color === "b").length})`],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              className={`pill-tag ${colorFilter === val ? "active" : ""}`}
              onClick={() => setColorFilter(val)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Saved Opening Courses List */}
      {loadingCourses ? (
        <div className="card-panel" style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>
          Carregando repertórios...
        </div>
      ) : filteredCourses.length === 0 ? (
        <div
          className="card-panel"
          style={{
            textAlign: "center",
            padding: 26,
            color: "var(--text-muted)",
            display: "flex",
            flexDirection: "column",
            gap: 8,
            alignItems: "center",
          }}
        >
          <BookOpen size={26} style={{ opacity: 0.45 }} />
          <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-secondary)" }}>
            Nenhum repertório salvo ainda
          </div>
          <div style={{ fontSize: 11.5, maxWidth: 380, lineHeight: 1.5 }}>
            Importe um arquivo PGN com suas linhas de abertura (ex: arquivos PGN ou estudos do Lichess), ou salve a partida aberta agora para começar a treinar com <strong>Repetição Espaçada (SRS)</strong>!
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          {filteredCourses.map((c) => (
            <div
              key={c.id}
              className="card-panel"
              style={{ display: "flex", flexDirection: "column", gap: 8 }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    <span
                      className="player-dot"
                      style={{ background: c.color === "w" ? "#f8fafc" : "#1e293b" }}
                      title={c.color === "w" ? "Repertório de Brancas" : "Repertório de Pretas"}
                    />
                    <strong style={{ fontSize: 13.5 }}>{c.name}</strong>
                    <span className="pill-tag" style={{ cursor: "default", fontSize: 10.5 }}>
                      {c.lineCount} linha(s) · {c.stats.total} posições
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11 }}>
                    <span style={{ color: "#a78bfa", fontWeight: 600 }}>
                      {c.stats.dueCount} p/ revisar hoje
                    </span>
                    <span style={{ color: "var(--text-muted)" }}>·</span>
                    <span style={{ color: "#4ade80" }}>{c.stats.masteredCount} dominadas</span>
                    <span style={{ color: "var(--text-muted)" }}>·</span>
                    <span style={{ color: "var(--text-secondary)" }}>{c.stats.newCount} novas</span>
                    {c.stats.weakCount > 0 && (
                      <>
                        <span style={{ color: "var(--text-muted)" }}>·</span>
                        <span style={{ color: "#f87171", fontWeight: 600 }}>
                          {c.stats.weakCount} ponto(s) fraco(s)
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <span
                  className="mono"
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: c.stats.masteryPct >= 80 ? "#4ade80" : "#a78bfa",
                  }}
                >
                  {c.stats.masteryPct}%
                </span>
              </div>

              <div className="progress-bar-track">
                <div className="progress-bar-fill" style={{ width: `${c.stats.masteryPct}%` }} />
              </div>

              {/* Start Modes + Management Buttons */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" }}>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => void onStartCourse(c.id, "review", maxFullMoves)}
                    title="Repetição Espaçada (SRS): foca nas posições vencidas hoje e nos seus erros"
                  >
                    <Target size={12} /> Revisar ({c.stats.dueCount})
                  </button>
                  <button
                    className="btn btn-sm btn-blue"
                    onClick={() => void onStartCourse(c.id, "learn", maxFullMoves)}
                    title="Aprender linhas novas passo a passo com seta guia na 1ª vez"
                  >
                    <Sparkles size={12} /> Aprender
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => void onStartCourse(c.id, "drill", maxFullMoves)}
                    title="Praticar todas as linhas do repertório em sequência"
                  >
                    <Play size={11} /> Praticar Tudo
                  </button>
                </div>

                <div style={{ display: "flex", gap: 4 }}>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => {
                      setMergeTargetId(c.id);
                      setFormPgn("");
                      setShowCreateMode("merge");
                    }}
                    title="Mesclar mais linhas PGN dentro deste repertório"
                  >
                    <Plus size={12} /> PGN
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => void onOpenCourseInEditor(c.id)}
                    title="Abrir a árvore completa deste repertório na aba Notação para editar/comentar"
                  >
                    <BookOpen size={12} />
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={async () => {
                      if (!window.confirm(`Zerar todo o progresso de revisão de "${c.name}"?`)) return;
                      await api.resetRepertoireProgress(c.id);
                      await onRefreshCourses();
                      onNotify("Progresso zerado.");
                    }}
                    title="Zerar progresso SRS deste repertório"
                  >
                    <RotateCcw size={12} />
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    style={{ color: "var(--danger)" }}
                    onClick={async () => {
                      if (!window.confirm(`Excluir o repertório "${c.name}" permanentemente?`)) return;
                      await api.deleteRepertoire(c.id);
                      await onRefreshCourses();
                      onNotify("Repertório excluído.");
                    }}
                    title="Excluir repertório"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
