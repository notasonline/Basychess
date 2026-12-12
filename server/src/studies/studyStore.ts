import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  splitPgnGames,
  type StudyBookDetail,
  type StudyBookSummary,
  type StudyChapter,
} from "@basychess/shared";

interface StudyStoreFile {
  version: 1;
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
          return { version: 1, studies: parsed.studies };
        }
      }
    } catch {
      // ignore corrupted file
    }
    return { version: 1, studies: [] };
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
    options: { description?: string; source?: "pgn" | "lichess" | "manual"; sourceUrl?: string } = {}
  ): StudyBookDetail {
    const chapters = buildChaptersFromPgn(pgnText);
    if (chapters.length === 0) {
      throw new Error("Nenhum capítulo ou posição PGN válido foi encontrado.");
    }
    const now = new Date().toISOString();
    const study: StudyBookDetail = {
      id: `std_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
      name: name.trim() || "Novo Estudo",
      description: (options.description || "").trim(),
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
