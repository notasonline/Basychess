import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  splitPgnGames,
  type StudyBookDetail,
  type StudyBookSummary,
  type StudyChapter,
  type StudyFolder,
} from "@basychess/shared";

interface StudyStoreFile {
  version: 1;
  folders: StudyFolder[];
  studies: StudyBookDetail[];
}

function extractTag(pgn: string, tagName: string): string {
  const re = new RegExp(`\\[${tagName}\\s+"([^"]*)"\\]`, "i");
  const m = pgn.match(re);
  return m ? m[1].trim() : "";
}

function estimatePlies(pgn: string): number {
  const body = pgn
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\$\d+/g, " ")
    .replace(/\d+\.+/g, " ")
    .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, " ")
    .trim();
  if (!body) return 0;
  return body.split(/\s+/).filter((tok) => /^[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?[+#]?$|^O-O(-O)?[+#]?$/.test(tok)).length;
}

function buildChaptersFromPgn(pgnText: string): StudyChapter[] {
  const chunks = splitPgnGames(pgnText);
  const chapters: StudyChapter[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const raw = chunks[i].trim();
    if (!raw) continue;
    const chapterName = extractTag(raw, "ChapterName");
    const event = extractTag(raw, "Event");
    const white = extractTag(raw, "White");
    const black = extractTag(raw, "Black");
    const opening = extractTag(raw, "Opening");
    const eco = extractTag(raw, "ECO");

    let title = chapterName;
    if (!title && event && event !== "?") {
      // Lichess study format often puts "Study Name: Chapter Title" in Event
      const colonIdx = event.indexOf(":");
      title = colonIdx > 0 && colonIdx < event.length - 2 ? event.slice(colonIdx + 1).trim() : event;
    }
    if (!title && white && white !== "?") {
      title = black && black !== "?" ? `${white} vs ${black}` : white;
    }
    if (!title) title = `Capítulo ${chapters.length + 1}`;

    const subParts: string[] = [];
    if (eco && eco !== "?") subParts.push(eco);
    if (opening && opening !== "?") subParts.push(opening);
    if (white && white !== "?" && black && black !== "?" && !title.includes(white)) {
      subParts.push(`${white} vs ${black}`);
    }

    chapters.push({
      id: `ch_${Date.now().toString(36)}_${i}_${crypto.randomBytes(2).toString("hex")}`,
      index: chapters.length + 1,
      title,
      subtitle: subParts.join(" · ") || undefined,
      pgn: raw,
      hasComments: raw.includes("{") && raw.includes("}"),
      plyCount: estimatePlies(raw),
      completed: false,
    });
  }
  return chapters;
}

export class StudyStore {
  private readonly filePath: string;
  private data: StudyStoreFile;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, "studies.json");
    this.data = this.load();
  }

  private load(): StudyStoreFile {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        if (parsed && Array.isArray(parsed.studies)) {
          return {
            version: 1,
            folders: Array.isArray(parsed.folders) ? parsed.folders : [],
            studies: parsed.studies,
          };
        }
      }
    } catch {
      // ignore corrupted file
    }
    return { version: 1, folders: [], studies: [] };
  }

  private save(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), "utf8");
  }

  private toSummary(s: StudyBookDetail): StudyBookSummary {
    return {
      id: s.id,
      name: s.name,
      description: s.description,
      folderId: s.folderId ?? null,
      source: s.source,
      sourceUrl: s.sourceUrl,
      chapterCount: s.chapters.length,
      completedCount: s.chapters.filter((c) => c.completed).length,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }

  public listStudies(): StudyBookSummary[] {
    return this.data.studies.map((s) => this.toSummary(s));
  }

  public listFolders(): StudyFolder[] {
    return [...this.data.folders];
  }

  public createFolder(name: string, color?: string): StudyFolder {
    const clean = name.trim();
    if (!clean) throw new Error("Informe o nome da pasta.");
    const now = new Date().toISOString();
    const folder: StudyFolder = {
      id: `fld_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
      name: clean,
      color: color || undefined,
      createdAt: now,
      updatedAt: now,
    };
    this.data.folders.push(folder);
    this.save();
    return folder;
  }

  public updateFolder(folderId: string, patch: { name?: string; color?: string }): StudyFolder | null {
    const folder = this.data.folders.find((f) => f.id === folderId);
    if (!folder) return null;
    if (typeof patch.name === "string" && patch.name.trim()) {
      folder.name = patch.name.trim();
    }
    if (typeof patch.color === "string") {
      folder.color = patch.color || undefined;
    }
    folder.updatedAt = new Date().toISOString();
    this.save();
    return folder;
  }

  public deleteFolder(folderId: string): boolean {
    const before = this.data.folders.length;
    this.data.folders = this.data.folders.filter((f) => f.id !== folderId);
    if (this.data.folders.length === before) return false;
    // Never delete studies inside the folder — simply move them back to root ("Sem pasta")
    for (const s of this.data.studies) {
      if (s.folderId === folderId) {
        s.folderId = null;
      }
    }
    this.save();
    return true;
  }

  public reorderFolders(orderedIds: string[]): StudyFolder[] {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return this.listFolders();
    }
    const map = new Map(this.data.folders.map((f) => [f.id, f]));
    const reordered: StudyFolder[] = [];
    const seen = new Set<string>();
    for (const id of orderedIds) {
      const item = map.get(id);
      if (item && !seen.has(id)) {
        reordered.push(item);
        seen.add(id);
      }
    }
    for (const item of this.data.folders) {
      if (!seen.has(item.id)) reordered.push(item);
    }
    this.data.folders = reordered;
    this.save();
    return this.listFolders();
  }

  public getStudy(id: string): StudyBookDetail | null {
    const found = this.data.studies.find((s) => s.id === id);
    if (!found) return null;
    return {
      ...found,
      chapterCount: found.chapters.length,
      completedCount: found.chapters.filter((c) => c.completed).length,
    };
  }

  public createFromPgn(
    name: string,
    pgnText: string,
    options: { description?: string; source?: "pgn" | "lichess" | "manual"; sourceUrl?: string; folderId?: string | null } = {}
  ): StudyBookDetail {
    const chapters = buildChaptersFromPgn(pgnText);
    if (chapters.length === 0) {
      throw new Error("Nenhum capítulo ou posição PGN válido foi encontrado.");
    }
    const now = new Date().toISOString();
    const validFolderId =
      options.folderId && this.data.folders.some((f) => f.id === options.folderId)
        ? options.folderId
        : null;
    const study: StudyBookDetail = {
      id: `std_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
      name: name.trim() || "Novo Estudo",
      description: (options.description || "").trim(),
      folderId: validFolderId,
      source: options.source || "pgn",
      sourceUrl: options.sourceUrl,
      chapterCount: chapters.length,
      completedCount: 0,
      createdAt: now,
      updatedAt: now,
      chapters,
    };
    this.data.studies.unshift(study);
    this.save();
    return study;
  }

  public updateStudy(
    studyId: string,
    patch: { name?: string; description?: string; folderId?: string | null }
  ): StudyBookDetail | null {
    const study = this.data.studies.find((s) => s.id === studyId);
    if (!study) return null;
    if (typeof patch.name === "string" && patch.name.trim()) {
      study.name = patch.name.trim();
    }
    if (typeof patch.description === "string") {
      study.description = patch.description.trim();
    }
    if (patch.folderId !== undefined) {
      if (patch.folderId === null || patch.folderId === "") {
        study.folderId = null;
      } else if (this.data.folders.some((f) => f.id === patch.folderId)) {
        study.folderId = patch.folderId;
      }
    }
    study.updatedAt = new Date().toISOString();
    this.save();
    return this.getStudy(studyId);
  }

  public reorderStudies(orderedIds: string[]): StudyBookSummary[] {
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return this.listStudies();
    }
    const map = new Map(this.data.studies.map((s) => [s.id, s]));
    const reordered: StudyBookDetail[] = [];
    const seen = new Set<string>();
    for (const id of orderedIds) {
      const item = map.get(id);
      if (item && !seen.has(id)) {
        reordered.push(item);
        seen.add(id);
      }
    }
    for (const item of this.data.studies) {
      if (!seen.has(item.id)) reordered.push(item);
    }
    this.data.studies = reordered;
    this.save();
    return this.listStudies();
  }

  public updateChapter(
    studyId: string,
    chapterId: string,
    patch: { completed?: boolean; pgn?: string; title?: string }
  ): StudyBookDetail | null {
    const study = this.data.studies.find((s) => s.id === studyId);
    if (!study) return null;
    const ch = study.chapters.find((c) => c.id === chapterId);
    if (!ch) return null;

    if (typeof patch.completed === "boolean") ch.completed = patch.completed;
    if (typeof patch.title === "string" && patch.title.trim()) ch.title = patch.title.trim();
    if (typeof patch.pgn === "string" && patch.pgn.trim()) {
      ch.pgn = patch.pgn.trim();
      ch.hasComments = ch.pgn.includes("{") && ch.pgn.includes("}");
      ch.plyCount = estimatePlies(ch.pgn);
    }

    study.completedCount = study.chapters.filter((c) => c.completed).length;
    study.updatedAt = new Date().toISOString();
    this.save();
    return study;
  }

  public deleteStudy(studyId: string): boolean {
    const before = this.data.studies.length;
    this.data.studies = this.data.studies.filter((s) => s.id !== studyId);
    if (this.data.studies.length !== before) {
      this.save();
      return true;
    }
    return false;
  }
}

export async function fetchLichessStudyPgn(urlOrId: string): Promise<{ studyId: string; name: string; pgn: string; sourceUrl: string }> {
  const clean = urlOrId.trim();
  const match = clean.match(/lichess\.org\/study\/([a-zA-Z0-9]{8})/i) || clean.match(/^([a-zA-Z0-9]{8})$/);
  if (!match) {
    throw new Error("Informe uma URL válida de Estudo público do Lichess (ex: https://lichess.org/study/XXXXXXXX) ou o ID de 8 caracteres.");
  }
  const studyId = match[1];
  const sourceUrl = `https://lichess.org/study/${studyId}`;
  const res = await fetch(`https://lichess.org/api/study/${studyId}.pgn?comments=true&variations=true&clocks=false`, {
    headers: { "User-Agent": "BasyChess/1.2", Accept: "application/x-chess-pgn, text/plain" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    if (res.status === 404 || res.status === 403) {
      throw new Error("Estudo não encontrado ou privado no Lichess. Verifique se o estudo é público.");
    }
    throw new Error(`Falha ao baixar estudo do Lichess (HTTP ${res.status}).`);
  }
  const pgn = await res.text();
  if (!pgn.trim()) throw new Error("O estudo do Lichess retornou PGN vazio.");

  // Infer study name from first [Event "Study Name: Chapter"]
  const evMatch = pgn.match(/\[Event\s+"([^"]+)"\]/);
  let name = `Estudo Lichess (${studyId})`;
  if (evMatch && evMatch[1]) {
    const ev = evMatch[1].trim();
    const colon = ev.indexOf(":");
    name = colon > 0 ? ev.slice(0, colon).trim() : ev;
  }
  return { studyId, name, pgn, sourceUrl };
}
