import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  ExternalLink,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  GripVertical,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type {
  StudyBookDetail,
  StudyBookSummary,
  StudyChapter,
  StudyFolder,
} from "@basychess/shared";
import { api } from "../../services/api";
import { useI18n } from "../../i18n";

interface StudiesPanelProps {
  activeStudyChapterId: string | null;
  onOpenChapter: (study: StudyBookDetail, chapter: StudyChapter, switchToNotation?: boolean) => void;
  onStudyUpdated?: (study: StudyBookDetail) => void;
  onNotify: (msg: string) => void;
}

const FOLDER_COLOR_PALETTE: Array<{ hex: string; labelPt: string; labelEn: string }> = [
  { hex: "#22c55e", labelPt: "Esmeralda", labelEn: "Emerald" },
  { hex: "#3b82f6", labelPt: "Azul", labelEn: "Blue" },
  { hex: "#8b6df7", labelPt: "Roxo", labelEn: "Purple" },
  { hex: "#f59e0b", labelPt: "Dourado", labelEn: "Amber" },
  { hex: "#06b6d4", labelPt: "Turquesa", labelEn: "Cyan" },
  { hex: "#ec4899", labelPt: "Magenta", labelEn: "Pink" },
  { hex: "#ef4444", labelPt: "Vermelho", labelEn: "Red" },
  { hex: "#94a3b8", labelPt: "Neutro", labelEn: "Slate" },
];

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
  onStudyUpdated,
  onNotify,
}) => {
  const { tr } = useI18n();
  const [studies, setStudies] = useState<StudyBookSummary[]>([]);
  const [folders, setFolders] = useState<StudyFolder[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({
    __unfiled__: true,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [openStudy, setOpenStudy] = useState<StudyBookDetail | null>(null);
  const [importMode, setImportMode] = useState<"none" | "pgn" | "lichess">("none");
  const [importFolderId, setImportFolderId] = useState<string>("");
  const [studyName, setStudyName] = useState("");
  const [pgnDraft, setPgnDraft] = useState("");
  const [lichessUrl, setLichessUrl] = useState("");
  const [busy, setBusy] = useState(false);

  // Clean Folder Create / Edit Dialog state (name + color picker)
  const [folderDialog, setFolderDialog] = useState<{
    mode: "create" | "edit";
    folderId?: string;
    name: string;
    color: string;
  } | null>(null);

  // Study inline title/description editing (both library card and inside open study)
  const [editingStudyId, setEditingStudyId] = useState<string | null>(null);
  const [editingStudyTitle, setEditingStudyTitle] = useState("");
  const [editingStudyDesc, setEditingStudyDesc] = useState("");

  // Chapter inline title editing inside open study
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editingChapterTitle, setEditingChapterTitle] = useState("");

  // Drag-and-drop state for reordering studies, moving studies into folders, and reordering folders
  const [draggedStudyId, setDraggedStudyId] = useState<string | null>(null);
  const [dropOverStudyId, setDropOverStudyId] = useState<string | null>(null);
  const [dropOverFolderId, setDropOverFolderId] = useState<string | null>(null);
  const [draggedFolderId, setDraggedFolderId] = useState<string | null>(null);
  const [dropReorderFolderId, setDropReorderFolderId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadLibrary = async () => {
    setLoading(true);
    try {
      const [studyList, folderList] = await Promise.all([
        api.listStudies(),
        api.listStudyFolders(),
      ]);
      setStudies(studyList);
      setFolders(folderList);
    } catch (err: any) {
      onNotify(`${tr("Erro ao carregar estudos", "Error loading studies")}: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLibrary();
  }, []);

  const folderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of folders) map.set(f.id, f.name);
    return map;
  }, [folders]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = (s: StudyBookSummary) => {
    if (!normalizedQuery) return true;
    const fName = s.folderId ? folderNameById.get(s.folderId) || "" : "";
    return `${s.name} ${s.description || ""} ${fName}`.toLowerCase().includes(normalizedQuery);
  };

  const studiesByFolder = useMemo(() => {
    const map = new Map<string, StudyBookSummary[]>();
    for (const f of folders) map.set(f.id, []);
    const unfiled: StudyBookSummary[] = [];

    for (const s of studies) {
      if (!matchesSearch(s)) continue;
      if (s.folderId && map.has(s.folderId)) {
        map.get(s.folderId)!.push(s);
      } else {
        unfiled.push(s);
      }
    }
    return { map, unfiled };
  }, [studies, folders, normalizedQuery, folderNameById]);

  const toggleFolder = (key: string) => {
    setExpandedFolders((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isFolderExpanded = (key: string) => {
    if (normalizedQuery) return true;
    return Boolean(expandedFolders[key]);
  };

  const handleOpenStudy = async (id: string) => {
    setBusy(true);
    try {
      const detail = await api.getStudy(id);
      setOpenStudy(detail);
      setEditingStudyId(null);
      setEditingChapterId(null);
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
      const targetFolder = importFolderId || null;
      const created = await api.importStudyPgn(
        studyName.trim() || tr("Livro / Estudo PGN", "PGN Book / Study"),
        pgnDraft,
        "",
        targetFolder
      );
      setStudyName("");
      setPgnDraft("");
      setImportMode("none");
      if (targetFolder) {
        setExpandedFolders((prev) => ({ ...prev, [targetFolder]: true }));
      }
      await loadLibrary();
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
      const targetFolder = importFolderId || null;
      const created = await api.importLichessStudy(
        lichessUrl.trim(),
        studyName.trim() || undefined,
        targetFolder
      );
      setStudyName("");
      setLichessUrl("");
      setImportMode("none");
      if (targetFolder) {
        setExpandedFolders((prev) => ({ ...prev, [targetFolder]: true }));
      }
      await loadLibrary();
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

  const handleSubmitFolderDialog = async () => {
    if (!folderDialog) return;
    const clean = folderDialog.name.trim();
    if (!clean) {
      onNotify(tr("Informe o nome da pasta.", "Enter a folder name."));
      return;
    }
    try {
      if (folderDialog.mode === "create") {
        const created = await api.createStudyFolder(clean, folderDialog.color);
        setFolders((prev) => [...prev, created]);
        setExpandedFolders((prev) => ({ ...prev, [created.id]: true }));
        onNotify(tr(`Pasta "${created.name}" criada!`, `Folder "${created.name}" created!`));
      } else if (folderDialog.folderId) {
        const updated = await api.updateStudyFolder(folderDialog.folderId, {
          name: clean,
          color: folderDialog.color,
        });
        setFolders((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
        onNotify(tr(`Pasta "${updated.name}" atualizada!`, `Folder "${updated.name}" updated!`));
      }
      setFolderDialog(null);
    } catch (err: any) {
      onNotify(err.message || tr("Erro ao salvar pasta.", "Error saving folder."));
    }
  };

  const handleDeleteFolder = async (folder: StudyFolder) => {
    if (
      !window.confirm(
        tr(
          `Excluir a pasta "${folder.name}"?\nOs estudos dentro dela NÃO serão apagados — eles voltam para "Sem pasta".`,
          `Delete folder "${folder.name}"?\nStudies inside will NOT be deleted — they will move back to "No folder".`
        )
      )
    ) {
      return;
    }
    try {
      await api.deleteStudyFolder(folder.id);
      setFolders((prev) => prev.filter((f) => f.id !== folder.id));
      setStudies((prev) => prev.map((s) => (s.folderId === folder.id ? { ...s, folderId: null } : s)));
      if (importFolderId === folder.id) setImportFolderId("");
      onNotify(tr(`Pasta "${folder.name}" excluída.`, `Folder "${folder.name}" deleted.`));
    } catch (err: any) {
      onNotify(err.message || tr("Erro ao excluir pasta.", "Error deleting folder."));
    }
  };

  const persistFolderOrder = async (nextFolders: StudyFolder[]) => {
    setFolders(nextFolders);
    try {
      const saved = await api.reorderStudyFolders(nextFolders.map((f) => f.id));
      setFolders(saved);
    } catch (err: any) {
      onNotify(err.message || tr("Erro ao reordenar pastas.", "Error reordering folders."));
      void loadLibrary();
    }
  };

  const handleShiftFolder = (folderId: string, direction: -1 | 1) => {
    const idx = folders.findIndex((f) => f.id === folderId);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= folders.length) return;
    const next = [...folders];
    const tmp = next[idx];
    next[idx] = next[swapIdx];
    next[swapIdx] = tmp;
    void persistFolderOrder(next);
  };

  const handleDropFolderOnFolder = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    const fromIdx = folders.findIndex((f) => f.id === sourceId);
    const toIdx = folders.findIndex((f) => f.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...folders];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    void persistFolderOrder(next);
  };

  const startEditStudy = (s: { id: string; name: string; description: string }) => {
    setEditingStudyId(s.id);
    setEditingStudyTitle(s.name);
    setEditingStudyDesc(s.description || "");
  };

  const handleSaveStudyEdit = async (studyId: string) => {
    const cleanTitle = editingStudyTitle.trim();
    if (!cleanTitle) {
      onNotify(tr("O título do estudo não pode ficar vazio.", "Study title cannot be empty."));
      return;
    }
    try {
      const updated = await api.updateStudy(studyId, {
        name: cleanTitle,
        description: editingStudyDesc.trim(),
      });
      setStudies((prev) =>
        prev.map((s) =>
          s.id === studyId
            ? { ...s, name: updated.name, description: updated.description, folderId: updated.folderId }
            : s
        )
      );
      if (openStudy?.id === studyId) {
        setOpenStudy(updated);
      }
      onStudyUpdated?.(updated);
      setEditingStudyId(null);
      onNotify(tr("Estudo atualizado!", "Study updated!"));
    } catch (err: any) {
      onNotify(`${tr("Erro ao salvar estudo", "Error saving study")}: ${err.message}`);
    }
  };

  const handleMoveStudyToFolder = async (studyId: string, folderId: string | null) => {
    try {
      const updated = await api.updateStudy(studyId, { folderId });
      setStudies((prev) =>
        prev.map((s) => (s.id === studyId ? { ...s, folderId: updated.folderId ?? null } : s))
      );
      if (openStudy?.id === studyId) {
        setOpenStudy(updated);
      }
      if (folderId) {
        setExpandedFolders((prev) => ({ ...prev, [folderId]: true }));
      } else {
        setExpandedFolders((prev) => ({ ...prev, __unfiled__: true }));
      }
      onStudyUpdated?.(updated);
      const targetName = folderId
        ? folderNameById.get(folderId) || tr("pasta", "folder")
        : tr("Sem pasta", "No folder");
      onNotify(tr(`"${updated.name}" movido para "${targetName}".`, `"${updated.name}" moved to "${targetName}".`));
    } catch (err: any) {
      onNotify(err.message || tr("Erro ao mover estudo.", "Error moving study."));
    }
  };

  const persistOrder = async (nextStudies: StudyBookSummary[]) => {
    setStudies(nextStudies);
    try {
      const saved = await api.reorderStudies(nextStudies.map((s) => s.id));
      setStudies(saved);
    } catch (err: any) {
      onNotify(err.message || tr("Erro ao reordenar estudos.", "Error reordering studies."));
      void loadLibrary();
    }
  };

  const handleShiftStudyInList = (
    list: StudyBookSummary[],
    studyId: string,
    direction: -1 | 1
  ) => {
    const idx = list.findIndex((s) => s.id === studyId);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;
    const targetId = list[swapIdx].id;

    const fullIdxA = studies.findIndex((s) => s.id === studyId);
    const fullIdxB = studies.findIndex((s) => s.id === targetId);
    if (fullIdxA < 0 || fullIdxB < 0) return;
    const next = [...studies];
    const tmp = next[fullIdxA];
    next[fullIdxA] = next[fullIdxB];
    next[fullIdxB] = tmp;
    void persistOrder(next);
  };

  const handleDropStudyOnStudy = async (sourceId: string, target: StudyBookSummary) => {
    if (!sourceId || !target.id || sourceId === target.id) return;
    const source = studies.find((s) => s.id === sourceId);
    if (!source) return;

    const targetFolder = target.folderId ?? null;
    if ((source.folderId ?? null) !== targetFolder) {
      await handleMoveStudyToFolder(sourceId, targetFolder);
    }

    const fromIdx = studies.findIndex((s) => s.id === sourceId);
    const toIdx = studies.findIndex((s) => s.id === target.id);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...studies].map((s) =>
      s.id === sourceId ? { ...s, folderId: targetFolder } : s
    );
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    void persistOrder(next);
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
      onStudyUpdated?.(updated);
    } catch (err: any) {
      onNotify(`${tr("Erro ao atualizar capítulo", "Error updating chapter")}: ${err.message}`);
    }
  };

  const handleSaveChapterTitle = async (study: StudyBookDetail, chapterId: string) => {
    const clean = editingChapterTitle.trim();
    if (!clean) {
      setEditingChapterId(null);
      return;
    }
    try {
      const updated = await api.updateStudyChapter(study.id, chapterId, { title: clean });
      setOpenStudy(updated);
      onStudyUpdated?.(updated);
      setEditingChapterId(null);
      onNotify(tr("Título do capítulo atualizado!", "Chapter title updated!"));
    } catch (err: any) {
      onNotify(`${tr("Erro ao renomear capítulo", "Error renaming chapter")}: ${err.message}`);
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
    await loadLibrary();
    onNotify(tr(`Estudo "${s.name}" excluído.`, `Study "${s.name}" deleted.`));
  };

  // Reusable Study Card Renderer
  const renderStudyCard = (s: StudyBookSummary, list: StudyBookSummary[], idx: number) => {
    const pct = s.chapterCount > 0 ? Math.round((s.completedCount / s.chapterCount) * 100) : 0;
    const isEditing = editingStudyId === s.id;
    const isDragging = draggedStudyId === s.id;
    const isDropOver = dropOverStudyId === s.id && draggedStudyId && draggedStudyId !== s.id;

    return (
      <div
        key={s.id}
        className="card-panel"
        draggable={!isEditing}
        onDragStart={(e) => {
          if (isEditing) return;
          e.stopPropagation();
          setDraggedFolderId(null);
          setDraggedStudyId(s.id);
          e.dataTransfer.effectAllowed = "move";
          try {
            e.dataTransfer.setData("text/plain", `study:${s.id}`);
          } catch {}
        }}
        onDragOver={(e) => {
          if (!draggedStudyId || draggedStudyId === s.id) return;
          e.preventDefault();
          e.stopPropagation();
          setDropOverStudyId(s.id);
        }}
        onDragLeave={() => setDropOverStudyId((cur) => (cur === s.id ? null : cur))}
        onDrop={(e) => {
          if (!draggedStudyId || draggedStudyId === s.id) return;
          e.preventDefault();
          e.stopPropagation();
          void handleDropStudyOnStudy(draggedStudyId, s);
          setDraggedStudyId(null);
          setDropOverStudyId(null);
          setDropOverFolderId(null);
        }}
        onDragEnd={() => {
          setDraggedStudyId(null);
          setDropOverStudyId(null);
          setDropOverFolderId(null);
        }}
        onClick={() => {
          if (!isEditing) void handleOpenStudy(s.id);
        }}
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          padding: "8px 10px",
          cursor: isEditing ? "default" : "pointer",
          opacity: isDragging ? 0.45 : 1,
          borderColor: isDropOver ? "var(--accent)" : undefined,
          boxShadow: isDropOver ? "0 0 0 1px var(--accent)" : undefined,
          transition: "opacity 0.14s ease, border-color 0.14s ease",
        }}
      >
        {isEditing ? (
          <div
            style={{ display: "flex", flexDirection: "column", gap: 6 }}
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="text"
              value={editingStudyTitle}
              autoFocus
              placeholder={tr("Título do estudo...", "Study title...")}
              onChange={(e) => setEditingStudyTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleSaveStudyEdit(s.id);
                if (e.key === "Escape") setEditingStudyId(null);
              }}
              style={{ fontSize: 12.5, fontWeight: 600 }}
            />
            <input
              type="text"
              value={editingStudyDesc}
              placeholder={tr("Descrição curta (opcional)...", "Short description (optional)...")}
              onChange={(e) => setEditingStudyDesc(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleSaveStudyEdit(s.id);
                if (e.key === "Escape") setEditingStudyId(null);
              }}
              style={{ fontSize: 11.5 }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 5 }}>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setEditingStudyId(null)}
              >
                <X size={12} /> {tr("Cancelar", "Cancel")}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void handleSaveStudyEdit(s.id)}
              >
                <Check size={12} /> {tr("Salvar", "Save")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 7, minWidth: 0, flex: 1 }}>
                <span
                  title={tr("Arraste para reordenar ou mover para uma pasta", "Drag to reorder or move into a folder")}
                  style={{
                    color: "var(--text-muted)",
                    cursor: "grab",
                    paddingTop: 2,
                    flexShrink: 0,
                  }}
                >
                  <GripVertical size={13} />
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 12.8 }}>{s.name}</strong>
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
              </div>

              <div
                style={{ display: "flex", alignItems: "center", gap: 3, flexShrink: 0 }}
                onClick={(e) => e.stopPropagation()}
              >
                {folders.length > 0 && (
                  <select
                    value={s.folderId || ""}
                    onChange={(e) => void handleMoveStudyToFolder(s.id, e.target.value || null)}
                    title={tr("Mover estudo para pasta", "Move study to folder")}
                    style={{ fontSize: 10.5, padding: "2px 5px", maxWidth: 108 }}
                  >
                    <option value="">{tr("Sem pasta", "No folder")}</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "2px 4px" }}
                  disabled={idx === 0}
                  title={tr("Mover para cima", "Move up")}
                  onClick={() => handleShiftStudyInList(list, s.id, -1)}
                >
                  <ArrowUp size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "2px 4px" }}
                  disabled={idx === list.length - 1}
                  title={tr("Mover para baixo", "Move down")}
                  onClick={() => handleShiftStudyInList(list, s.id, 1)}
                >
                  <ArrowDown size={12} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "2px 5px" }}
                  title={tr("Editar título e descrição", "Edit title and description")}
                  onClick={() => startEditStudy(s)}
                >
                  <Pencil size={12} />
                </button>
                {s.sourceUrl && (
                  <a
                    href={s.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-ghost"
                    style={{ padding: "2px 5px" }}
                    title={tr("Abrir no Lichess", "Open on Lichess")}
                  >
                    <ExternalLink size={12} />
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  style={{ padding: "2px 5px", color: "var(--danger)" }}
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
          </>
        )}
      </div>
    );
  };

  // === Chapter Reader View ===
  if (openStudy) {
    const activeIdx = openStudy.chapters.findIndex((c) => c.id === activeStudyChapterId);
    const pct =
      openStudy.chapterCount > 0
        ? Math.round((openStudy.completedCount / openStudy.chapterCount) * 100)
        : 0;
    const isEditingThisStudy = editingStudyId === openStudy.id;

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="card-panel" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  setOpenStudy(null);
                  setEditingStudyId(null);
                  setEditingChapterId(null);
                }}
                title={tr("Voltar para biblioteca de estudos", "Back to study library")}
              >
                <ArrowLeft size={13} /> {tr("Biblioteca", "Library")}
              </button>

              {isEditingThisStudy ? (
                <div style={{ display: "flex", alignItems: "center", gap: 4, flex: 1, minWidth: 160 }}>
                  <input
                    type="text"
                    value={editingStudyTitle}
                    autoFocus
                    onChange={(e) => setEditingStudyTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleSaveStudyEdit(openStudy.id);
                      if (e.key === "Escape") setEditingStudyId(null);
                    }}
                    style={{ flex: 1, padding: "4px 7px", fontSize: 12.5 }}
                  />
                  <button
                    className="btn btn-sm btn-primary"
                    style={{ padding: "4px 7px" }}
                    onClick={() => void handleSaveStudyEdit(openStudy.id)}
                    title={tr("Salvar título", "Save title")}
                  >
                    <Check size={13} />
                  </button>
                  <button
                    className="btn btn-sm btn-ghost"
                    style={{ padding: "4px 6px" }}
                    onClick={() => setEditingStudyId(null)}
                    title={tr("Cancelar", "Cancel")}
                  >
                    <X size={13} />
                  </button>
                </div>
              ) : (
                <>
                  <strong style={{ fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {openStudy.name}
                  </strong>
                  <button
                    className="btn btn-sm btn-ghost"
                    style={{ padding: "2px 5px", color: "var(--text-muted)" }}
                    onClick={() => startEditStudy(openStudy)}
                    title={tr("Editar título do estudo", "Edit study title")}
                  >
                    <Pencil size={12} />
                  </button>
                </>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              {folders.length > 0 && (
                <select
                  value={openStudy.folderId || ""}
                  onChange={(e) => void handleMoveStudyToFolder(openStudy.id, e.target.value || null)}
                  title={tr("Pasta do estudo", "Study folder")}
                  style={{ fontSize: 11, padding: "3px 6px", maxWidth: 130 }}
                >
                  <option value="">{tr("Sem pasta", "No folder")}</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              )}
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
            const isEditingCh = editingChapterId === ch.id;
            return (
              <div
                key={ch.id}
                onClick={() => {
                  if (!isEditingCh) onOpenChapter(openStudy, ch, true);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "7px 9px",
                  borderRadius: 8,
                  background: isActive ? "color-mix(in srgb, var(--accent) 14%, var(--bg-surface))" : "var(--bg-surface)",
                  border: `1px solid ${isActive ? "var(--accent)" : "var(--border-subtle)"}`,
                  cursor: isEditingCh ? "default" : "pointer",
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

                  {isEditingCh ? (
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 4, flex: 1, minWidth: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={editingChapterTitle}
                        autoFocus
                        onChange={(e) => setEditingChapterTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleSaveChapterTitle(openStudy, ch.id);
                          if (e.key === "Escape") setEditingChapterId(null);
                        }}
                        style={{ flex: 1, padding: "3px 6px", fontSize: 12 }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        style={{ padding: "3px 6px" }}
                        onClick={() => void handleSaveChapterTitle(openStudy, ch.id)}
                        title={tr("Salvar título do capítulo", "Save chapter title")}
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        style={{ padding: "3px 5px" }}
                        onClick={() => setEditingChapterId(null)}
                        title={tr("Cancelar", "Cancel")}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ) : (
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
                  )}
                </div>

                {!isEditingCh && (
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0, fontSize: 11, color: "var(--text-muted)" }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ padding: "2px 4px", color: "var(--text-muted)" }}
                      title={tr("Editar título do capítulo", "Rename chapter")}
                      onClick={() => {
                        setEditingChapterId(ch.id);
                        setEditingChapterTitle(ch.title);
                      }}
                    >
                      <Pencil size={11} />
                    </button>
                    {ch.hasComments && (
                      <span title={tr("Capítulo com comentários/anotações", "Chapter with comments/annotations")}>
                        <MessageSquare size={12} style={{ color: "var(--blue)" }} />
                      </span>
                    )}
                    <span className="mono">{Math.ceil(ch.plyCount / 2)} {tr("l.", "m.")}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // === Vertical Tree / Expandable Folders Library View ===
  const totalVisibleMatches =
    studiesByFolder.unfiled.length +
    Array.from(studiesByFolder.map.values()).reduce((acc, arr) => acc + arr.length, 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      {/* Top Toolbar */}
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

      {/* Compact Search + New Folder Button */}
      <div className="card-panel" style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 9px", flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: 160 }}>
          <Search
            size={12}
            style={{
              position: "absolute",
              left: 8,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-muted)",
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr("Buscar estudo ou pasta...", "Search studies or folders...")}
            style={{ width: "100%", padding: "4px 26px 4px 26px", fontSize: 11.5 }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              style={{
                position: "absolute",
                right: 6,
                top: "50%",
                transform: "translateY(-50%)",
                background: "none",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
                padding: 2,
              }}
            >
              <X size={11} />
            </button>
          )}
        </div>

        <button
          type="button"
          className="btn btn-sm"
          style={{ padding: "4px 9px", fontSize: 11.5, color: "var(--accent)" }}
          onClick={() =>
            setFolderDialog({
              mode: "create",
              name: "",
              color: FOLDER_COLOR_PALETTE[folders.length % FOLDER_COLOR_PALETTE.length].hex,
            })
          }
          title={tr("Criar nova pasta com nome e cor personalizados", "Create a new folder with custom name and color")}
        >
          <FolderPlus size={13} /> {tr("Nova Pasta", "New Folder")}
        </button>
      </div>

      {/* Import PGN Form */}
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {folders.length > 0 ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5 }}>
                <span style={{ color: "var(--text-muted)" }}>{tr("Pasta:", "Folder:")}</span>
                <select
                  value={importFolderId}
                  onChange={(e) => setImportFolderId(e.target.value)}
                  style={{ fontSize: 11.5, padding: "3px 7px" }}
                >
                  <option value="">{tr("Sem pasta", "No folder")}</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span />
            )}
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-sm btn-ghost" onClick={() => setImportMode("none")}>
                {tr("Cancelar", "Cancel")}
              </button>
              <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void handleImportPgn()}>
                <Plus size={12} /> {busy ? tr("Importando...", "Importing...") : tr("Salvar Estudo", "Save Study")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import Lichess Form */}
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {folders.length > 0 ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5 }}>
                <span style={{ color: "var(--text-muted)" }}>{tr("Pasta:", "Folder:")}</span>
                <select
                  value={importFolderId}
                  onChange={(e) => setImportFolderId(e.target.value)}
                  style={{ fontSize: 11.5, padding: "3px 7px" }}
                >
                  <option value="">{tr("Sem pasta", "No folder")}</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <span />
            )}
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn btn-sm btn-ghost" onClick={() => setImportMode("none")}>
                {tr("Cancelar", "Cancel")}
              </button>
              <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void handleImportLichess()}>
                <Globe size={12} /> {busy ? tr("Baixando...", "Downloading...") : tr("Importar do Lichess", "Import from Lichess")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Vertical Expandable Folder + Study List */}
      {loading ? (
        <div className="card-panel" style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>
          {tr("Carregando estudos...", "Loading studies...")}
        </div>
      ) : studies.length === 0 && folders.length === 0 ? (
        <div className="card-panel" style={{ textAlign: "center", padding: "28px 16px", color: "var(--text-secondary)" }}>
          <BookMarked size={26} style={{ opacity: 0.45, marginBottom: 6 }} />
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>
            {tr("Nenhum estudo ou livro importado ainda", "No study or book imported yet")}
          </div>
          <div style={{ fontSize: 11.5, maxWidth: 420, margin: "0 auto", lineHeight: 1.5 }}>
            {tr(
              "Importe livros de xadrez em PGN ou cole o link de um estudo público do Lichess. Crie pastas coloridas expansíveis, renomeie estudos ou capítulos e reordene tudo como quiser.",
              "Import chess books in PGN or paste a public Lichess study link. Create colorful expandable folders, rename studies or chapters, and reorder everything freely."
            )}
          </div>
        </div>
      ) : normalizedQuery && totalVisibleMatches === 0 ? (
        <div className="card-panel" style={{ textAlign: "center", padding: "22px 14px", color: "var(--text-muted)", fontSize: 12 }}>
          {tr("Nenhum estudo encontrado para essa busca.", "No studies found matching that search.")}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {/* 1. Vertical Expandable & Reorderable Folders */}
          {folders.map((folder, fIdx) => {
            const folderStudies = studiesByFolder.map.get(folder.id) || [];
            if (normalizedQuery && folderStudies.length === 0) return null;
            const expanded = isFolderExpanded(folder.id);
            const folderColor = folder.color || "#22c55e";
            const isStudyDropTarget = dropOverFolderId === folder.id && Boolean(draggedStudyId);
            const isFolderReorderTarget =
              dropReorderFolderId === folder.id && Boolean(draggedFolderId) && draggedFolderId !== folder.id;
            const isDraggingThisFolder = draggedFolderId === folder.id;

            return (
              <div
                key={folder.id}
                draggable
                onDragStart={(e) => {
                  if (draggedStudyId) return;
                  setDraggedFolderId(folder.id);
                  e.dataTransfer.effectAllowed = "move";
                  try {
                    e.dataTransfer.setData("text/plain", `folder:${folder.id}`);
                  } catch {}
                }}
                onDragOver={(e) => {
                  if (draggedStudyId) {
                    e.preventDefault();
                    setDropOverFolderId(folder.id);
                  } else if (draggedFolderId && draggedFolderId !== folder.id) {
                    e.preventDefault();
                    setDropReorderFolderId(folder.id);
                  }
                }}
                onDragLeave={() => {
                  setDropOverFolderId((cur) => (cur === folder.id ? null : cur));
                  setDropReorderFolderId((cur) => (cur === folder.id ? null : cur));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedStudyId) {
                    void handleMoveStudyToFolder(draggedStudyId, folder.id);
                  } else if (draggedFolderId && draggedFolderId !== folder.id) {
                    handleDropFolderOnFolder(draggedFolderId, folder.id);
                  }
                  setDraggedStudyId(null);
                  setDraggedFolderId(null);
                  setDropOverFolderId(null);
                  setDropOverStudyId(null);
                  setDropReorderFolderId(null);
                }}
                onDragEnd={() => {
                  setDraggedFolderId(null);
                  setDropReorderFolderId(null);
                }}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  borderRadius: 10,
                  border: `1px solid ${
                    isStudyDropTarget || isFolderReorderTarget
                      ? folderColor
                      : `color-mix(in srgb, ${folderColor} 28%, var(--border-subtle))`
                  }`,
                  boxShadow: isFolderReorderTarget ? `0 0 0 1px ${folderColor}` : undefined,
                  background: isStudyDropTarget
                    ? `color-mix(in srgb, ${folderColor} 14%, var(--bg-surface))`
                    : "color-mix(in srgb, var(--bg-surface) 74%, var(--bg-app))",
                  padding: "6px 8px",
                  opacity: isDraggingThisFolder ? 0.45 : 1,
                  transition: "border-color 0.14s ease, background 0.14s ease, opacity 0.14s ease",
                }}
              >
                {/* Folder Header Row */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "2px 2px",
                    cursor: "pointer",
                  }}
                  onClick={() => toggleFolder(folder.id)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                    <span
                      title={tr("Arraste para reordenar a pasta", "Drag to reorder folder")}
                      style={{ color: "var(--text-muted)", cursor: "grab", display: "inline-flex", flexShrink: 0 }}
                    >
                      <GripVertical size={13} />
                    </span>
                    <span style={{ color: "var(--text-muted)", display: "inline-flex", flexShrink: 0 }}>
                      {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </span>
                    {expanded ? (
                      <FolderOpen size={16} style={{ color: folderColor, flexShrink: 0 }} />
                    ) : (
                      <Folder size={16} style={{ color: folderColor, flexShrink: 0 }} />
                    )}

                    <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                      <strong
                        style={{
                          fontSize: 12.8,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {folder.name}
                      </strong>
                      <span
                        className="pill-tag"
                        style={{
                          fontSize: 10.5,
                          padding: "0px 6px",
                          color: "var(--text-secondary)",
                          borderColor: `color-mix(in srgb, ${folderColor} 35%, var(--border-subtle))`,
                        }}
                      >
                        {folderStudies.length} {folderStudies.length === 1 ? tr("estudo", "study") : tr("estudos", "studies")}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ padding: "2px 4px", color: "var(--text-muted)" }}
                      disabled={fIdx === 0}
                      title={tr("Mover pasta para cima", "Move folder up")}
                      onClick={() => handleShiftFolder(folder.id, -1)}
                    >
                      <ArrowUp size={11.5} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ padding: "2px 4px", color: "var(--text-muted)" }}
                      disabled={fIdx === folders.length - 1}
                      title={tr("Mover pasta para baixo", "Move folder down")}
                      onClick={() => handleShiftFolder(folder.id, 1)}
                    >
                      <ArrowDown size={11.5} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ padding: "2px 5px", color: "var(--text-muted)" }}
                      title={tr("Editar nome e cor da pasta", "Edit folder name and color")}
                      onClick={() =>
                        setFolderDialog({
                          mode: "edit",
                          folderId: folder.id,
                          name: folder.name,
                          color: folderColor,
                        })
                      }
                    >
                      <Pencil size={11.5} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ padding: "2px 5px", color: "var(--danger)" }}
                      title={tr("Excluir pasta (os estudos não são apagados)", "Delete folder (studies are kept)")}
                      onClick={() => void handleDeleteFolder(folder)}
                    >
                      <Trash2 size={11.5} />
                    </button>
                  </div>
                </div>

                {/* Expanded Folder Contents */}
                {expanded && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      marginLeft: 14,
                      paddingLeft: 10,
                      borderLeft: `2px solid color-mix(in srgb, ${folderColor} 55%, var(--border-subtle))`,
                    }}
                  >
                    {folderStudies.length === 0 ? (
                      <div
                        style={{
                          fontSize: 11.5,
                          color: "var(--text-muted)",
                          padding: "8px 6px",
                          fontStyle: "italic",
                        }}
                      >
                        {tr(
                          "Pasta vazia — arraste um estudo para cá ou use o seletor de pasta do estudo.",
                          "Empty folder — drag a study here or use a study's folder selector."
                        )}
                      </div>
                    ) : (
                      folderStudies.map((s, idx) => renderStudyCard(s, folderStudies, idx))
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* 2. Unfiled Studies */}
          {folders.length > 0 ? (
            (studiesByFolder.unfiled.length > 0 || draggedStudyId) && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  borderRadius: 10,
                  border: `1px solid ${dropOverFolderId === "__unfiled__" ? "var(--accent)" : "var(--border-subtle)"}`,
                  background:
                    dropOverFolderId === "__unfiled__"
                      ? "color-mix(in srgb, var(--accent) 12%, var(--bg-surface))"
                      : "transparent",
                  padding: "6px 8px",
                }}
                onDragOver={(e) => {
                  if (!draggedStudyId) return;
                  e.preventDefault();
                  setDropOverFolderId("__unfiled__");
                }}
                onDragLeave={() => setDropOverFolderId((cur) => (cur === "__unfiled__" ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedStudyId) void handleMoveStudyToFolder(draggedStudyId, null);
                  setDraggedStudyId(null);
                  setDropOverFolderId(null);
                  setDropOverStudyId(null);
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    cursor: "pointer",
                    padding: "2px 2px",
                  }}
                  onClick={() => toggleFolder("__unfiled__")}
                >
                  <span style={{ color: "var(--text-muted)", display: "inline-flex" }}>
                    {isFolderExpanded("__unfiled__") ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </span>
                  <BookMarked size={14} style={{ color: "var(--text-muted)" }} />
                  <strong style={{ fontSize: 12.2, color: "var(--text-secondary)" }}>
                    {tr("Sem pasta", "Unfiled")}
                  </strong>
                  <span className="pill-tag" style={{ fontSize: 10.5, padding: "0px 6px", color: "var(--text-muted)" }}>
                    {studiesByFolder.unfiled.length}
                  </span>
                </div>

                {isFolderExpanded("__unfiled__") && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginLeft: 8, paddingLeft: 8 }}>
                    {studiesByFolder.unfiled.length === 0 ? (
                      <div style={{ fontSize: 11, color: "var(--text-muted)", padding: "6px 4px", fontStyle: "italic" }}>
                        {tr("Solte aqui para remover o estudo de uma pasta.", "Drop here to move a study out of a folder.")}
                      </div>
                    ) : (
                      studiesByFolder.unfiled.map((s, idx) =>
                        renderStudyCard(s, studiesByFolder.unfiled, idx)
                      )
                    )}
                  </div>
                )}
              </div>
            )
          ) : (
            studiesByFolder.unfiled.map((s, idx) =>
              renderStudyCard(s, studiesByFolder.unfiled, idx)
            )
          )}
        </div>
      )}

      {/* Clean Modal Dialog for Creating / Editing a Folder (Name + Color) */}
      {folderDialog && (
        <div
          className="modal-backdrop"
          onClick={() => setFolderDialog(null)}
          style={{ zIndex: 120 }}
        >
          <div
            className="modal-card"
            style={{ width: "min(400px, 92vw)", padding: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Folder size={17} style={{ color: folderDialog.color }} />
                <strong>
                  {folderDialog.mode === "create"
                    ? tr("Nova Pasta de Estudos", "New Study Folder")
                    : tr("Editar Pasta de Estudos", "Edit Study Folder")}
                </strong>
              </div>
              <button
                type="button"
                className="btn btn-icon btn-ghost"
                onClick={() => setFolderDialog(null)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                  {tr("Nome da pasta", "Folder name")}
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder={tr("Ex.: Aberturas de Brancas, Finais, Tática...", "e.g., White Openings, Endings, Tactics...")}
                  value={folderDialog.name}
                  onChange={(e) =>
                    setFolderDialog((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSubmitFolderDialog();
                    if (e.key === "Escape") setFolderDialog(null);
                  }}
                  style={{ fontSize: 13, padding: "7px 10px" }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-secondary)" }}>
                  {tr("Cor da pasta", "Folder color")}
                </label>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {FOLDER_COLOR_PALETTE.map((c) => {
                    const selected = folderDialog.color.toLowerCase() === c.hex.toLowerCase();
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        title={tr(c.labelPt, c.labelEn)}
                        onClick={() =>
                          setFolderDialog((prev) => (prev ? { ...prev, color: c.hex } : prev))
                        }
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 9,
                          background: c.hex,
                          border: selected ? "2.5px solid #ffffff" : "2px solid transparent",
                          boxShadow: selected ? `0 0 0 2px ${c.hex}` : "none",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#0b1220",
                          transition: "transform 0.12s ease",
                          transform: selected ? "scale(1.08)" : "scale(1)",
                        }}
                      >
                        {selected && <Check size={14} strokeWidth={3} />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Preview Row */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 10px",
                  borderRadius: 9,
                  border: `1px solid color-mix(in srgb, ${folderDialog.color} 45%, var(--border-subtle))`,
                  background: `color-mix(in srgb, ${folderDialog.color} 10%, var(--bg-surface))`,
                }}
              >
                <FolderOpen size={16} style={{ color: folderDialog.color }} />
                <strong style={{ fontSize: 12.5 }}>
                  {folderDialog.name.trim() || tr("Prévia da pasta", "Folder preview")}
                </strong>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setFolderDialog(null)}
                >
                  {tr("Cancelar", "Cancel")}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!folderDialog.name.trim()}
                  onClick={() => void handleSubmitFolderDialog()}
                >
                  <Check size={13} />
                  {folderDialog.mode === "create"
                    ? tr("Criar Pasta", "Create Folder")
                    : tr("Salvar Alterações", "Save Changes")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
