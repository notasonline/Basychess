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
import { useI18n } from "../../i18n";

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
  const { tr } = useI18n();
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
      learn: tr("Aprender Novas Linhas", "Learn New Lines"),
      review: tr("Revisão Espaçada (SRS)", "Spaced Repetition (SRS)"),
      drill: tr("Praticar Todas as Linhas", "Practice All Lines"),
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
                  {activeSession.userColor === "w" ? tr("Brancas", "White") : tr("Pretas", "Black")}
                </span>
                {activeSession.maxFullMoves > 0 && (
                  <span className="pill-tag" style={{ cursor: "default", fontSize: 10.5 }}>
                    {tr("Até lance", "Up to move")} {activeSession.maxFullMoves}
                  </span>
                )}
              </div>
            </div>

            <button className="btn btn-sm btn-danger" onClick={onEndSession}>
              <X size={12} /> {tr("Encerrar Treino", "End Training")}
            </button>
          </div>

          {/* Session Progress Bar */}
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-secondary)" }}>
              <span>
                {tr("Progresso da sessão:", "Session progress:")} <strong>{doneInQueue}/{activeSession.queue.length}</strong>
                {activeSession.reinforceQueue.length > 0 && (
                  <span style={{ color: "#fbbf24", marginLeft: 8 }}>
                    · {activeSession.reinforceQueue.length} {tr("erro(s) na fila de reforço", "mistake(s) in retry queue")}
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
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{tr("PRECISÃO", "ACCURACY")}</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 800, color: accPct >= 80 ? "#4ade80" : "#fbbf24" }}>
                {accPct}%
              </div>
            </div>
            <div className="card-panel" style={{ padding: "6px 8px", textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{tr("ACERTOS", "CORRECT")}</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 800, color: "#4ade80" }}>
                {activeSession.correctCount}
              </div>
            </div>
            <div className="card-panel" style={{ padding: "6px 8px", textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{tr("SEQUÊNCIA", "STREAK")}</div>
              <div className="mono" style={{ fontSize: 14, fontWeight: 800, color: "#f97316" }}>
                <Flame size={12} style={{ verticalAlign: "middle", marginRight: 2 }} />
                {activeSession.streak}
              </div>
            </div>
            <div className="card-panel" style={{ padding: "6px 8px", textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>{tr("DOMÍNIO", "MASTERY")}</div>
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
                {tr("SUA VEZ · LANCE", "YOUR TURN · MOVE")} {currentTarget.moveNumber}
                {currentTarget.expectedMoves.length > 1 && (
                  <span style={{ fontWeight: 500, color: "var(--text-muted)", marginLeft: 6 }}>
                    ({currentTarget.expectedMoves.length} {tr("opções válidas no repertório", "valid moves in repertoire")})
                  </span>
                )}
              </span>
              {currentTarget.pathSans.length > 0 && (
                <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {tr("Último:", "Last:")} {currentTarget.pathSans[currentTarget.pathSans.length - 1]}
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
                <Lightbulb size={12} /> {tr("Dica (Seta no Tabuleiro)", "Hint (Board Arrow)")}
              </button>
              <button className="btn btn-sm" onClick={onSkip}>
                <SkipForward size={12} /> {tr("Pular Posição", "Skip Position")}
              </button>
              <button className="btn btn-sm" onClick={onRestartSession}>
                <RotateCcw size={12} /> {tr("Reiniciar Sessão", "Restart Session")}
              </button>
            </div>
          </div>
        ) : (
          <div className="card-panel" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#4ade80" }}>
              {tr("Sessão concluída! Melhor sequência:", "Session complete! Best streak:")} {activeSession.bestStreak}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-sm btn-primary" onClick={onRestartSession}>
                <RotateCcw size={12} /> {tr("Treinar Novamente", "Train Again")}
              </button>
              <button className="btn btn-sm" onClick={onEndSession}>
                {tr("Voltar à Biblioteca", "Back to Library")}
              </button>
            </div>
          </div>
        )}

        {/* Weak Spots Panel */}
        {weakPositions.length > 0 && (
          <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "#fbbf24", display: "flex", alignItems: "center", gap: 5 }}>
              <Target size={13} /> {tr("Pontos Fracos deste Repertório (clique para treinar direto)", "Weak Spots in this Repertoire (click to drill)")}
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
                    {tr("L", "M")}{pos.moveNumber}: {pos.pathSans.slice(-6).join(" ") || tr("Posição inicial", "Start position")}
                  </span>
                  <span style={{ color: "#f87171", fontWeight: 700, flexShrink: 0, marginLeft: 8 }}>
                    {prog?.mistakes} {tr("erro(s)", "mistake(s)")}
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
            {tr("Treinador de Aberturas", "Opening Trainer")}
          </strong>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{tr("Profundidade:", "Depth:")}</span>
            <select
              value={String(maxFullMoves)}
              onChange={(e) => setMaxFullMoves(Number(e.target.value))}
              style={{ fontSize: 11, padding: "2px 6px" }}
              title={tr("Micro-learning: comece dominando os primeiros lances e expanda aos poucos", "Micro-learning: master the first moves and gradually expand")}
            >
              <option value="0">{tr("Árvore Completa", "Full Tree")}</option>
              <option value="6">{tr("Até lance 6 (Início)", "Up to move 6 (Intro)")}</option>
              <option value="10">{tr("Até lance 10 (Intermediário)", "Up to move 10 (Mid)")}</option>
              <option value="15">{tr("Até lance 15 (Profundo)", "Up to move 15 (Deep)")}</option>
            </select>
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => {
              setFormName(activeTabLabel !== "Tabuleiro Livre" && activeTabLabel !== "Free Board" ? activeTabLabel : "");
              setFormColor("w");
              setFormDesc("");
              setShowCreateMode(showCreateMode === "from-tab" ? "none" : "from-tab");
            }}
            disabled={!activeTabHasMoves}
            title={tr("Salva a partida/estudo aberto na aba atual como um repertório permanente de treino", "Save the current tab as a permanent training repertoire")}
          >
            <Plus size={12} /> {tr("Salvar Aba Atual como Repertório", "Save Current Tab as Repertoire")}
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
            title={tr("Importa 1 ou várias partidas PGN e mescla automaticamente em uma única árvore de abertura", "Import 1 or more PGNs and merge into a single opening tree")}
          >
            <Upload size={12} /> {tr("Importar / Mesclar PGN", "Import / Merge PGN")}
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
            <strong>{tr("Treino Rápido da Aba Atual:", "Quick Drill Current Tab:")}</strong>{" "}
            <span style={{ color: "var(--text-muted)" }}>{activeTabLabel}</span>
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <select
              value={quickColor}
              onChange={(e) => setQuickColor(e.target.value as PieceColor)}
              style={{ fontSize: 11, padding: "2px 6px" }}
            >
              <option value="w">{tr("De Brancas", "As White")}</option>
              <option value="b">{tr("De Pretas", "As Black")}</option>
            </select>
            <button
              className="btn btn-sm"
              disabled={!activeTabHasMoves}
              onClick={() => onStartQuickCurrentTab(quickColor, "drill", maxFullMoves)}
              title={tr("Praticar imediatamente todas as linhas da partida aberta", "Immediately practice all lines in the active tab")}
            >
              <Play size={11} /> {tr("Treinar Agora", "Train Now")}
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
                ? tr("Salvar Aba Atual na Biblioteca de Aberturas", "Save Current Tab to Opening Library")
                : showCreateMode === "import-pgn"
                ? tr("Criar Repertório a partir de PGN (mescla várias linhas automaticamente)", "Create Repertoire from PGN (auto-merges lines)")
                : tr("Mesclar mais linhas PGN neste Repertório", "Merge more PGN lines into this Repertoire")}
            </strong>
            <button className="btn btn-icon btn-ghost" onClick={() => setShowCreateMode("none")}>
              <X size={14} />
            </button>
          </div>

          {showCreateMode !== "merge" && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="text"
                placeholder={tr("Ex: Minha Siciliana Najdorf, Italiana de Brancas...", "e.g., My Sicilian Najdorf, Italian as White...")}
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                style={{ flex: 2, minWidth: 180 }}
              />
              <select
                value={formColor}
                onChange={(e) => setFormColor(e.target.value as PieceColor)}
                style={{ width: 130 }}
              >
                <option value="w">{tr("Para Brancas", "For White")}</option>
                <option value="b">{tr("Para Pretas", "For Black")}</option>
              </select>
            </div>
          )}

          {showCreateMode !== "from-tab" && (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <label className="btn btn-sm" style={{ cursor: "pointer" }}>
                  <FolderOpen size={12} /> {tr("Escolher arquivo .pgn", "Choose .pgn file")}
                  <input
                    type="file"
                    accept=".pgn,.txt"
                    style={{ display: "none" }}
                    onChange={handleReadPgnFile}
                  />
                </label>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {tr("ou cole abaixo 1 ou várias partidas/estudos PGN (todas serão unificadas em 1 árvore!):", "or paste 1 or multiple PGNs below (merged into 1 tree!):")}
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
              {tr("Cancelar", "Cancel")}
            </button>
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void handleSubmitCreate()}>
              {busy
                ? tr("Processando...", "Processing...")
                : showCreateMode === "merge"
                ? tr("Mesclar Linhas", "Merge Lines")
                : tr("Criar Repertório", "Create Repertoire")}
            </button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <div className="chip-row">
          {(
            [
              ["all", `${tr("Todos", "All")} (${courses.length})`],
              ["w", `${tr("Brancas", "White")} (${courses.filter((c) => c.color === "w").length})`],
              ["b", `${tr("Pretas", "Black")} (${courses.filter((c) => c.color === "b").length})`],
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
          {tr("Carregando repertórios...", "Loading repertoires...")}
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
            {tr("Nenhum repertório salvo ainda", "No saved repertoires yet")}
          </div>
          <div style={{ fontSize: 11.5, maxWidth: 380, lineHeight: 1.5 }}>
            {tr(
              "Importe um arquivo PGN com suas linhas de abertura ou salve a partida aberta agora para começar a treinar com Repetição Espaçada (SRS)!",
              "Import a PGN file with your opening lines or save the current tab to start training with Spaced Repetition (SRS)!"
            )}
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
                      title={c.color === "w" ? tr("Repertório de Brancas", "White Repertoire") : tr("Repertório de Pretas", "Black Repertoire")}
                    />
                    <strong style={{ fontSize: 13.5 }}>{c.name}</strong>
                    <span className="pill-tag" style={{ cursor: "default", fontSize: 10.5 }}>
                      {c.lineCount} {tr("linha(s)", "line(s)")} · {c.stats.total} {tr("posições", "positions")}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11 }}>
                    <span style={{ color: "#a78bfa", fontWeight: 600 }}>
                      {c.stats.dueCount} {tr("p/ revisar hoje", "due today")}
                    </span>
                    <span style={{ color: "var(--text-muted)" }}>·</span>
                    <span style={{ color: "#4ade80" }}>{c.stats.masteredCount} {tr("dominadas", "mastered")}</span>
                    <span style={{ color: "var(--text-muted)" }}>·</span>
                    <span style={{ color: "var(--text-secondary)" }}>{c.stats.newCount} {tr("novas", "new")}</span>
                    {c.stats.weakCount > 0 && (
                      <>
                        <span style={{ color: "var(--text-muted)" }}>·</span>
                        <span style={{ color: "#f87171", fontWeight: 600 }}>
                          {c.stats.weakCount} {tr("ponto(s) fraco(s)", "weak spot(s)")}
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
                    title={tr("Repetição Espaçada (SRS): foca nas posições vencidas hoje e nos seus erros", "Spaced Repetition (SRS): focuses on due positions and mistakes")}
                  >
                    <Target size={12} /> {tr("Revisar", "Review")} ({c.stats.dueCount})
                  </button>
                  <button
                    className="btn btn-sm btn-blue"
                    onClick={() => void onStartCourse(c.id, "learn", maxFullMoves)}
                    title={tr("Aprender linhas novas passo a passo com seta guia na 1ª vez", "Learn new lines step-by-step with guide arrow on first try")}
                  >
                    <Sparkles size={12} /> {tr("Aprender", "Learn")}
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => void onStartCourse(c.id, "drill", maxFullMoves)}
                    title={tr("Praticar todas as linhas do repertório em sequência", "Drill all lines in sequence")}
                  >
                    <Play size={11} /> {tr("Praticar Tudo", "Practice All")}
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
                    title={tr("Mesclar mais linhas PGN dentro deste repertório", "Merge more PGN lines into this repertoire")}
                  >
                    <Plus size={12} /> PGN
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => void onOpenCourseInEditor(c.id)}
                    title={tr("Abrir a árvore completa deste repertório na aba Notação para editar/comentar", "Open full repertoire tree in Analysis tab to edit/comment")}
                  >
                    <BookOpen size={12} />
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={async () => {
                      if (!window.confirm(tr(`Zerar todo o progresso de revisão de "${c.name}"?`, `Reset all review progress for "${c.name}"?`))) return;
                      await api.resetRepertoireProgress(c.id);
                      await onRefreshCourses();
                      onNotify(tr("Progresso zerado.", "Progress reset."));
                    }}
                    title={tr("Zerar progresso SRS deste repertório", "Reset SRS progress")}
                  >
                    <RotateCcw size={12} />
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    style={{ color: "var(--danger)" }}
                    onClick={async () => {
                      if (!window.confirm(tr(`Excluir o repertório "${c.name}" permanentemente?`, `Permanently delete repertoire "${c.name}"?`))) return;
                      await api.deleteRepertoire(c.id);
                      await onRefreshCourses();
                      onNotify(tr("Repertório excluído.", "Repertoire deleted."));
                    }}
                    title={tr("Excluir repertório", "Delete repertoire")}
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
