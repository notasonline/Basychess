import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ExternalLink,
  FilePlus2,
  FileText,
  Globe,
  MessageSquare,
  Plus,
  Trash2,
} from "lucide-react";
import type { StudyBookDetail, StudyBookSummary, StudyChapter } from "@basychess/shared";
import { api } from "../../services/api";
import { useI18n } from "../../i18n";

interface StudiesPanelProps {
  activeStudyChapterId: string | null;
  onOpenChapter: (study: StudyBookDetail, chapter: StudyChapter, switchToNotation?: boolean) => void;
  onNotify: (msg: string) => void;
}

async function readFileSmartEncoding(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

export const StudiesPanel: React.FC<StudiesPanelProps> = ({
  activeStudyChapterId,
  onOpenChapter,
  onNotify,
}) => {
  const { tr } = useI18n();
  const [studies, setStudies] = useState<StudyBookSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [openStudy, setOpenStudy] = useState<StudyBookDetail | null>(null);
  const [importMode, setImportMode] = useState<"none" | "pgn" | "lichess">("none");
  const [studyName, setStudyName] = useState("");
  const [pgnDraft, setPgnDraft] = useState("");
  const [lichessUrl, setLichessUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadStudies = async () => {
    setLoading(true);
    try {
      setStudies(await api.listStudies());
    } catch (err: any) {
      onNotify(`${tr("Erro ao carregar estudos", "Error loading studies")}: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStudies();
  }, []);

  const handleOpenStudy = async (id: string) => {
    setBusy(true);
    try {
      const detail = await api.getStudy(id);
      setOpenStudy(detail);
    } catch (err: any) {
      onNotify(`${tr("Erro ao abrir estudo", "Error opening study")}: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await readFileSmartEncoding(file);
    const baseName = file.name.replace(/\.(pgn|txt)$/i, "");
    if (!studyName.trim()) setStudyName(baseName);
    setPgnDraft(text);
    setImportMode("pgn");
    e.target.value = "";
  };

  const handleImportPgn = async () => {
    if (!pgnDraft.trim()) {
      onNotify(tr("Cole ou selecione um arquivo PGN de estudo/livro.", "Paste or select a study/book PGN file."));
      return;
    }
    setBusy(true);
    try {
      const created = await api.importStudyPgn(studyName.trim() || tr("Livro / Estudo PGN", "PGN Book / Study"), pgnDraft);
      setStudyName("");
      setPgnDraft("");
      setImportMode("none");
      await loadStudies();
      setOpenStudy(created);
      onNotify(
        tr(
          `Estudo "${created.name}" importado com ${created.chapterCount} capítulo(s)!`,
          `Study "${created.name}" imported with ${created.chapterCount} chapter(s)!`
        )
      );
    } catch (err: any) {
      onNotify(`${tr("Erro ao importar estudo", "Error importing study")}: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleImportLichess = async () => {
    if (!lichessUrl.trim()) {
      onNotify(tr("Informe a URL ou ID de um estudo público do Lichess.", "Enter the URL or ID of a public Lichess study."));
      return;
    }
    setBusy(true);
    try {
      const created = await api.importLichessStudy(lichessUrl.trim(), studyName.trim() || undefined);
      setStudyName("");
      setLichessUrl("");
      setImportMode("none");
      await loadStudies();
      setOpenStudy(created);
      onNotify(
        tr(
          `Estudo "${created.name}" baixado do Lichess (${created.chapterCount} capítulos)!`,
          `Study "${created.name}" downloaded from Lichess (${created.chapterCount} chapters)!`
        )
      );
    } catch (err: any) {
      onNotify(err.message || tr("Falha ao importar estudo do Lichess.", "Failed to import Lichess study."));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCompleted = async (study: StudyBookDetail, chapter: StudyChapter) => {
    try {
      const updated = await api.updateStudyChapter(study.id, chapter.id, {
        completed: !chapter.completed,
      });
      setOpenStudy(updated);
      setStudies((prev) =>
        prev.map((s) =>
          s.id === updated.id
            ? { ...s, completedCount: updated.completedCount, chapterCount: updated.chapterCount }
            : s
        )
      );
    } catch (err: any) {
      onNotify(`${tr("Erro ao atualizar capítulo", "Error updating chapter")}: ${err.message}`);
    }
  };

  const handleDeleteStudy = async (s: StudyBookSummary) => {
    if (
      !window.confirm(
        tr(
          `Excluir o estudo "${s.name}" (${s.chapterCount} capítulos)?`,
          `Delete study "${s.name}" (${s.chapterCount} chapters)?`
        )
      )
    )
      return;
    await api.deleteStudy(s.id);
    if (openStudy?.id === s.id) setOpenStudy(null);
    await loadStudies();
    onNotify(tr(`Estudo "${s.name}" excluído.`, `Study "${s.name}" deleted.`));
  };

  // Chapter reader view
  if (openStudy) {
    const activeIdx = openStudy.chapters.findIndex((c) => c.id === activeStudyChapterId);
    const pct =
      openStudy.chapterCount > 0
        ? Math.round((openStudy.completedCount / openStudy.chapterCount) * 100)
        : 0;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
              <button className="btn btn-sm btn-ghost" onClick={() => setOpenStudy(null)} title={tr("Voltar para biblioteca de estudos", "Back to study library")}>
                <ArrowLeft size={13} /> {tr("Biblioteca", "Library")}
              </button>
              <strong style={{ fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {openStudy.name}
              </strong>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <button
                className="btn btn-sm"
                disabled={activeIdx <= 0}
                onClick={() => {
                  const prevCh = openStudy.chapters[activeIdx - 1];
                  if (prevCh) onOpenChapter(openStudy, prevCh, false);
                }}
                title={tr("Abrir capítulo anterior", "Open previous chapter")}
              >
                <ChevronLeft size={13} /> {tr("Anterior", "Prev")}
              </button>
              <button
                className="btn btn-sm btn-primary"
                disabled={openStudy.chapters.length === 0 || (activeIdx >= 0 && activeIdx >= openStudy.chapters.length - 1)}
                onClick={() => {
                  const nextIdx = activeIdx < 0 ? 0 : activeIdx + 1;
                  const nextCh = openStudy.chapters[nextIdx];
                  if (nextCh) onOpenChapter(openStudy, nextCh, false);
                }}
                title={tr("Abrir próximo capítulo", "Open next chapter")}
              >
                {tr("Próximo", "Next")} <ChevronRight size={13} />
              </button>
            </div>
          </div>

          {/* Reading progress bar */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "var(--text-secondary)" }}>
            <div style={{ flex: 1, height: 6, borderRadius: 999, background: "var(--bg-app)", overflow: "hidden" }}>
              <div style={{ width: `${pct}%`, height: "100%", background: "var(--accent)", transition: "width 0.2s ease" }} />
            </div>
            <span className="mono" style={{ flexShrink: 0 }}>
              {openStudy.completedCount}/{openStudy.chapterCount} {tr("lidos", "read")} ({pct}%)
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 500, overflow: "auto", paddingRight: 2 }}>
          {openStudy.chapters.map((ch) => {
            const isActive = ch.id === activeStudyChapterId;
            return (
              <div
                key={ch.id}
                onClick={() => onOpenChapter(openStudy, ch, true)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "7px 9px",
                  borderRadius: 8,
                  background: isActive ? "color-mix(in srgb, var(--accent) 14%, var(--bg-surface))" : "var(--bg-surface)",
                  border: `1px solid ${isActive ? "var(--accent)" : "var(--border-subtle)"}`,
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ padding: 2, color: ch.completed ? "#22c55e" : "var(--text-muted)" }}
                    title={ch.completed ? tr("Desmarcar capítulo concluído", "Unmark completed chapter") : tr("Marcar capítulo como concluído", "Mark chapter as completed")}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleToggleCompleted(openStudy, ch);
                    }}
                  >
                    {ch.completed ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                  </button>
                  <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)", minWidth: 22 }}>
                    #{ch.index}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        textDecoration: ch.completed ? "line-through" : "none",
                        opacity: ch.completed ? 0.72 : 1,
                      }}
                    >
                      {ch.title}
                    </div>
                    {ch.subtitle && (
                      <div
                        style={{
                          fontSize: 10.5,
                          color: "var(--text-muted)",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {ch.subtitle}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0, fontSize: 11, color: "var(--text-muted)" }}>
                  {ch.hasComments && (
                    <span title={tr("Capítulo com comentários/anotações", "Chapter with comments/annotations")}>
                      <MessageSquare size={12} style={{ color: "var(--blue)" }} />
                    </span>
                  )}
                  <span className="mono">{Math.ceil(ch.plyCount / 2)} {tr("l.", "m.")}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Library view
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="card-panel" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <BookMarked size={15} style={{ color: "var(--accent)" }} />
          <strong style={{ fontSize: 13 }}>{tr("Estudos e Livros em PGN", "Studies and PGN Books")}</strong>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pgn,.txt"
            style={{ display: "none" }}
            onChange={(e) => void handleFilePick(e)}
          />
          <button
            className="btn btn-sm btn-primary"
            onClick={() => fileInputRef.current?.click()}
            title={tr("Importar livro ou estudo em arquivo PGN mantendo a ordem dos capítulos", "Import PGN book or study keeping original chapter order")}
          >
            <FilePlus2 size={12} /> {tr("Importar PGN", "Import PGN")}
          </button>
          <button
            className={`btn btn-sm ${importMode === "pgn" ? "btn-active" : ""}`}
            onClick={() => setImportMode((m) => (m === "pgn" ? "none" : "pgn"))}
            title={tr("Colar texto PGN de um estudo com um ou vários capítulos", "Paste study PGN text with one or multiple chapters")}
          >
            <FileText size={12} /> {tr("Colar PGN", "Paste PGN")}
          </button>
          <button
            className={`btn btn-sm btn-blue ${importMode === "lichess" ? "btn-active" : ""}`}
            onClick={() => setImportMode((m) => (m === "lichess" ? "none" : "lichess"))}
            title={tr("Importar diretamente qualquer estudo público do Lichess pelo link", "Import any public Lichess Study directly via URL")}
          >
            <Globe size={12} /> {tr("Importar do Lichess", "Import Lichess")}
          </button>
        </div>
      </div>

      {importMode === "pgn" && (
        <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 7, borderColor: "var(--accent)" }}>
          <input
            type="text"
            placeholder={tr("Nome do estudo ou livro (ex: Finais de Torre — Dvoretsky)", "Study or book name (e.g. Rook Endings — Dvoretsky)")}
            value={studyName}
            onChange={(e) => setStudyName(e.target.value)}
          />
          <textarea
            rows={5}
            placeholder={tr("Cole aqui o PGN completo com capítulos, comentários e variantes...", "Paste the full PGN with chapters, comments, and variations...")}
            value={pgnDraft}
            onChange={(e) => setPgnDraft(e.target.value)}
            style={{ fontFamily: "JetBrains Mono, monospace", fontSize: 11.5 }}
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setImportMode("none")}>
              {tr("Cancelar", "Cancel")}
            </button>
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void handleImportPgn()}>
              <Plus size={12} /> {busy ? tr("Importando...", "Importing...") : tr("Salvar Estudo", "Save Study")}
            </button>
          </div>
        </div>
      )}

      {importMode === "lichess" && (
        <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 7, borderColor: "var(--blue)" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-secondary)" }}>
            {tr(
              "Cole o link de qualquer estudo público do Lichess (ex.: https://lichess.org/study/aBcDeFgH). Todos os capítulos, comentários e variantes serão importados na ordem original.",
              "Paste the link of any public Lichess study (e.g., https://lichess.org/study/aBcDeFgH). All chapters, comments, and variations will be imported in original order."
            )}
          </div>
          <input
            type="text"
            placeholder="https://lichess.org/study/XXXXXXXX"
            value={lichessUrl}
            onChange={(e) => setLichessUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleImportLichess();
            }}
          />
          <input
            type="text"
            placeholder={tr("Nome personalizado (opcional)", "Custom name (optional)")}
            value={studyName}
            onChange={(e) => setStudyName(e.target.value)}
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 6 }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setImportMode("none")}>
              {tr("Cancelar", "Cancel")}
            </button>
            <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void handleImportLichess()}>
              <Globe size={12} /> {busy ? tr("Baixando...", "Downloading...") : tr("Importar do Lichess", "Import from Lichess")}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card-panel" style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>
          {tr("Carregando estudos...", "Loading studies...")}
        </div>
      ) : studies.length === 0 ? (
        <div className="card-panel" style={{ textAlign: "center", padding: "28px 16px", color: "var(--text-secondary)" }}>
          <BookMarked size={26} style={{ opacity: 0.45, marginBottom: 6 }} />
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>
            {tr("Nenhum estudo ou livro importado ainda", "No study or book imported yet")}
          </div>
          <div style={{ fontSize: 11.5, maxWidth: 420, margin: "0 auto", lineHeight: 1.5 }}>
            {tr(
              "Importe livros de xadrez em PGN ou cole o link de um estudo público do Lichess. Os capítulos ficam organizados na ordem original, separados das suas MegaBases de partidas.",
              "Import chess books in PGN or paste a public Lichess study link. Chapters stay ordered and cleanly separated from your game databases."
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {studies.map((s) => {
            const pct = s.chapterCount > 0 ? Math.round((s.completedCount / s.chapterCount) * 100) : 0;
            return (
              <div
                key={s.id}
                className="card-panel"
                onClick={() => void handleOpenStudy(s.id)}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  cursor: "pointer",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <strong style={{ fontSize: 13 }}>{s.name}</strong>
                      <span className="pill-tag" style={{ fontSize: 10, padding: "1px 6px" }}>
                        {s.source === "lichess" ? "Lichess Study" : tr("Livro PGN", "PGN Book")}
                      </span>
                    </div>
                    {s.description && (
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                        {s.description}
                      </div>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                    {s.sourceUrl && (
                      <a
                        href={s.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-sm btn-ghost"
                        title={tr("Abrir no Lichess", "Open on Lichess")}
                      >
                        <ExternalLink size={12} />
                      </a>
                    )}
                    <button
                      className="btn btn-sm btn-ghost"
                      style={{ color: "var(--danger)" }}
                      title={tr("Excluir estudo", "Delete study")}
                      onClick={() => void handleDeleteStudy(s)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "var(--text-secondary)" }}>
                  <div style={{ flex: 1, height: 5, borderRadius: 999, background: "var(--bg-app)", overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: "var(--accent)" }} />
                  </div>
                  <span className="mono">
                    {s.completedCount}/{s.chapterCount} {tr("capítulos", "chapters")} ({pct}%)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
